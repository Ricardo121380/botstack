import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { lstatSync, readFileSync } from 'node:fs'

export type HindsightEndpoint =
  | { mode: 'local'; baseUrl: string; keyFile: string }
  | { mode: 'mtls'; baseUrl: string; caFile: string; certFile: string; keyFile: string }

export type RetainItem = {
  content: string
  document_id: string
  tags?: string[]
  context?: string
  metadata?: Record<string, string>
}

export type RecallRequest = {
  query: string
  max_tokens?: number
  budget?: 'low' | 'mid'
  tags?: string[]
  tags_match?: 'all_strict' | 'any_strict'
}

export type RecallHit = {
  id?: string
  document_id?: string
  text: string
  tags?: string[]
  metadata?: Record<string, unknown>
  score?: number
}

export type HindsightClient = {
  health(): Promise<{ ok: boolean; status: 'ready' | 'offline' | 'denied' | 'invalid' }>
  stats(bankId: string): Promise<{
    ok: boolean
    status: 'ok' | 'offline' | 'denied' | 'invalid'
    totalDocuments?: number
    totalNodes?: number
    pendingOperations?: number
    failedOperations?: number
  }>
  retain(
    bankId: string,
    items: RetainItem[],
  ): Promise<{ ok: boolean; status: 'ok' | 'offline' | 'denied' | 'invalid' }>
  recall(
    bankId: string,
    req: RecallRequest,
  ): Promise<{
    ok: boolean
    status: 'ok' | 'offline' | 'denied' | 'invalid'
    results: RecallHit[]
  }>
  deleteDocument(
    bankId: string,
    documentId: string,
  ): Promise<{
    ok: boolean
    deleted: boolean
    status: 'deleted' | 'not_found' | 'unsupported' | 'offline' | 'denied' | 'invalid'
  }>
}

export const BANK_ID_RE = /^[a-z0-9][a-z0-9_-]{1,62}$/
export const DOC_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,155}$/
export const TAG_RE = /^[^\u0000-\u001f\u007f]{1,90}$/

function readPrivateFile(path: string, maxBytes = 65536): Buffer {
  const st = lstatSync(path)
  if (st.isSymbolicLink() || !st.isFile() || st.size === 0 || st.size > maxBytes)
    throw Error('Invalid local credential file')
  return readFileSync(path)
}

export function validateEndpoint(ep: HindsightEndpoint): URL {
  if (!ep || (ep.mode !== 'local' && ep.mode !== 'mtls') || typeof ep.baseUrl !== 'string')
    throw Error('Invalid Hindsight endpoint configuration')
  const url = new URL(ep.baseUrl)
  if (ep.mode === 'local') {
    if (
      url.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    )
      throw Error('Local Hindsight endpoint must use loopback HTTP')
  } else {
    if (url.protocol !== 'https:') throw Error('mTLS Hindsight endpoint must use HTTPS')
  }
  return url
}

function assertBank(bankId: string) {
  if (typeof bankId !== 'string' || !BANK_ID_RE.test(bankId)) throw Error('Invalid bank identifier')
}

function assertDoc(documentId: string) {
  if (typeof documentId !== 'string' || !DOC_ID_RE.test(documentId))
    throw Error('Invalid document identifier')
}

type RawResponse = { status: number; body: string }

function sendRequest(
  endpoint: HindsightEndpoint,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  payload?: unknown,
  timeoutMs = 15000,
): Promise<RawResponse> {
  const base = validateEndpoint(endpoint)
  const target = new URL(path, base)
  const body = payload === undefined ? undefined : JSON.stringify(payload)
  if (body && Buffer.byteLength(body, 'utf8') > 96 * 1024)
    return Promise.reject(Error('Hindsight payload exceeds 96 KiB limit'))

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    headers['Content-Length'] = String(Buffer.byteLength(body, 'utf8'))
  }

  let tlsOpts: Record<string, unknown> = {}
  if (endpoint.mode === 'local') {
    const token = readPrivateFile(endpoint.keyFile, 4096).toString('utf8').trim()
    if (!token) return Promise.reject(Error('Empty local API key'))
    headers.Authorization = 'Bearer ' + token
  } else {
    tlsOpts = {
      ca: readPrivateFile(endpoint.caFile),
      cert: readPrivateFile(endpoint.certFile),
      key: readPrivateFile(endpoint.keyFile),
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    }
  }

  return new Promise((resolve, reject) => {
    const fn = endpoint.mode === 'local' ? httpRequest : httpsRequest
    const req = fn(
      target,
      { method, headers, timeout: timeoutMs, agent: false, ...tlsOpts },
      (res) => {
        const chunks: Buffer[] = []
        let bytes = 0
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length
          if (bytes > 512 * 1024) {
            req.destroy(Error('Response too large'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        })
      },
    )
    req.on('timeout', () => req.destroy(Error('Request timeout')))
    req.on('error', () => reject(Error('Hindsight unreachable')))
    if (body !== undefined) req.write(body)
    req.end()
  })
}

function parseJson(raw: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export function createHindsightClient(
  endpoint: HindsightEndpoint,
  opts: { timeoutMs?: number } = {},
): HindsightClient {
  const timeout = opts.timeoutMs ?? 45000
  return {
    async health() {
      try {
        const path = endpoint.mode === 'mtls' ? '/health/ready' : '/health'
        const res = await sendRequest(endpoint, 'GET', path, undefined, Math.min(timeout, 5000))
        if (res.status === 200) return { ok: true, status: 'ready' }
        if (res.status === 401 || res.status === 403) return { ok: false, status: 'denied' }
        return { ok: false, status: 'offline' }
      } catch {
        return { ok: false, status: 'offline' }
      }
    },
    async stats(bankId) {
      assertBank(bankId)
      try {
        const res = await sendRequest(
          endpoint,
          'GET',
          '/v1/default/banks/' + bankId + '/stats',
          undefined,
          timeout,
        )
        if (res.status === 401 || res.status === 403) return { ok: false, status: 'denied' }
        if (res.status !== 200) return { ok: false, status: 'offline' }
        const doc = parseJson(res.body)
        if (!doc) return { ok: false, status: 'invalid' }
        return {
          ok: true,
          status: 'ok',
          totalDocuments:
            typeof doc.total_documents === 'number' ? doc.total_documents : undefined,
          totalNodes: typeof doc.total_nodes === 'number' ? doc.total_nodes : undefined,
          pendingOperations:
            typeof doc.pending_operations === 'number' ? doc.pending_operations : undefined,
          failedOperations:
            typeof doc.failed_operations === 'number' ? doc.failed_operations : undefined,
        }
      } catch {
        return { ok: false, status: 'offline' }
      }
    },
    async retain(bankId, items) {
      assertBank(bankId)
      if (!Array.isArray(items) || !items.length || items.length > 12)
        throw Error('Retain accepts 1–12 items')
      const cleaned = items.map((item) => {
        if (
          !item ||
          typeof item.content !== 'string' ||
          !item.content.trim() ||
          item.content.length > 12000
        )
          throw Error('Invalid retain item content')
        assertDoc(item.document_id)
        const tags = item.tags ?? []
        if (
          !Array.isArray(tags) ||
          tags.length > 16 ||
          tags.some((t) => typeof t !== 'string' || !TAG_RE.test(t))
        )
          throw Error('Invalid retain item tags')
        const metadata = item.metadata
          ? Object.fromEntries(
              Object.entries(item.metadata).map(([k, v]) => [k, String(v)]),
            )
          : undefined
        return {
          content: item.content,
          document_id: item.document_id,
          ...(tags.length ? { tags } : {}),
          ...(item.context ? { context: item.context.slice(0, 240) } : {}),
          ...(metadata ? { metadata } : {}),
        }
      })
      try {
        const res = await sendRequest(
          endpoint,
          'POST',
          '/v1/default/banks/' + bankId + '/memories',
          { items: cleaned, async: false },
          Math.max(timeout, 30000),
        )
        if (res.status === 200) return { ok: true, status: 'ok' }
        if (res.status === 401 || res.status === 403) return { ok: false, status: 'denied' }
        if (res.status >= 400 && res.status < 500) return { ok: false, status: 'invalid' }
        return { ok: false, status: 'offline' }
      } catch {
        return { ok: false, status: 'offline' }
      }
    },
    async recall(bankId, req) {
      assertBank(bankId)
      if (!req || typeof req.query !== 'string' || !req.query.trim() || req.query.length > 2048)
        throw Error('Invalid recall query')
      const maxTokens = req.max_tokens ?? 512
      if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 2048)
        throw Error('Invalid recall token limit')
      const budget = req.budget ?? 'low'
      if (budget !== 'low' && budget !== 'mid') throw Error('Invalid recall budget')
      const tags = req.tags ?? []
      if (
        !Array.isArray(tags) ||
        tags.length > 16 ||
        tags.some((t) => typeof t !== 'string' || !TAG_RE.test(t))
      )
        throw Error('Invalid recall tags')
      const body: Record<string, unknown> = {
        query: req.query.trim(),
        max_tokens: maxTokens,
        budget,
      }
      if (tags.length) {
        body.tags = tags
        body.tags_match = req.tags_match ?? 'all_strict'
      }
      try {
        const res = await sendRequest(
          endpoint,
          'POST',
          '/v1/default/banks/' + bankId + '/memories/recall',
          body,
          timeout,
        )
        if (res.status === 401 || res.status === 403)
          return { ok: false, status: 'denied', results: [] }
        if (res.status !== 200) return { ok: false, status: 'offline', results: [] }
        const doc = parseJson(res.body)
        if (!doc || !Array.isArray(doc.results))
          return { ok: false, status: 'invalid', results: [] }
        const results: RecallHit[] = []
        for (const r of doc.results) {
          if (!r || typeof r !== 'object') continue
          const rec = r as Record<string, unknown>
          const text = typeof rec.text === 'string' ? rec.text : ''
          if (!text.trim()) continue
          results.push({
            id: typeof rec.id === 'string' ? rec.id : undefined,
            document_id: typeof rec.document_id === 'string' ? rec.document_id : undefined,
            text,
            tags: Array.isArray(rec.tags)
              ? rec.tags.filter((t): t is string => typeof t === 'string')
              : undefined,
            metadata:
              rec.metadata && typeof rec.metadata === 'object' && !Array.isArray(rec.metadata)
                ? (rec.metadata as Record<string, unknown>)
                : undefined,
            score: typeof rec.score === 'number' ? rec.score : undefined,
          })
        }
        return { ok: true, status: 'ok', results }
      } catch {
        return { ok: false, status: 'offline', results: [] }
      }
    },
    async deleteDocument(bankId, documentId) {
      assertBank(bankId)
      assertDoc(documentId)
      try {
        const res = await sendRequest(
          endpoint,
          'DELETE',
          '/v1/default/banks/' + bankId + '/documents/' + encodeURIComponent(documentId),
          undefined,
          timeout,
        )
        if (res.status === 200 || res.status === 204)
          return { ok: true, deleted: true, status: 'deleted' }
        if (res.status === 404) return { ok: true, deleted: true, status: 'not_found' }
        if (res.status === 405) return { ok: false, deleted: false, status: 'unsupported' }
        if (res.status === 401 || res.status === 403)
          return { ok: false, deleted: false, status: 'denied' }
        if (res.status >= 400 && res.status < 500)
          return { ok: false, deleted: false, status: 'invalid' }
        return { ok: false, deleted: false, status: 'offline' }
      } catch {
        return { ok: false, deleted: false, status: 'offline' }
      }
    },
  }
}
