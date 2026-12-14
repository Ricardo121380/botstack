import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import { cli, homes, roots, type Roots, type Runner } from './local.ts'
import { skills } from './library.ts'
export const tools = [
  'pstack_route',
  'reframe_and_sharpen',
  'verify_empirically',
  'check_benchmark',
  'coordinate_work',
  'audit_bot_prose',
  'bot_ketchup',
  'bot_fleet_ops',
]
export type WindowDays = 1 | 7 | 30
export type UsageEvent = {
  name: string
  server?: string
  tool?: string
  path?: string
  state: string
  at: number
  error?: number
}
export function summarize(events: UsageEvent[], since: number, now: number) {
  const counts: Record<string, number> = {},
    reads: Record<string, number> = {}
  let schemaReads = 0,
    success = 0,
    failed = 0,
    pending = 0,
    last = 0
  for (const e of events) {
    if (!Number.isSafeInteger(e.at) || e.at < since || e.at > now) continue
    const path = typeof e.path === 'string' ? e.path.replaceAll('\\', '/') : ''
    const key = path.match(/(?:^|\/)skills\/([^/]+)\/SKILL\.md$/)?.[1]
    if (
      key &&
      Object.hasOwn(skills, key) &&
      /^(?:read_file|Read|view_file|read)$/i.test(e.name) &&
      e.state === 'completed' &&
      !e.error
    )
      reads[key] = (reads[key] ?? 0) + 1
    const schema = path.match(/(?:^|\/)mcp\/botstack(?:_[a-f0-9]{8})?\/([a-z_]+)\.json$/i)?.[1]
    if (
      schema &&
      tools.includes(schema) &&
      /^(?:read_file|Read|view_file|read)$/i.test(e.name) &&
      e.state === 'completed' &&
      !e.error
    )
      schemaReads++
    const direct = String(e.name).match(/^mcp__botstack(?:_[a-f0-9]{8})?__([a-z_]+)$/i)
    const tool =
      direct?.[1] ??
      (e.name === 'execute' && /^botstack(?:_[a-f0-9]{8})?$/.test(e.server ?? '')
        ? e.tool
        : undefined)
    if (!tool || !tools.includes(tool)) continue
    last = Math.max(last, e.at)
    counts[tool] = (counts[tool] ?? 0) + 1
    if (e.error || ['failed', 'cancelled', 'canceled', 'denied', 'error'].includes(e.state))
      failed++
    else if (e.state === 'completed') success++
    else pending++
  }
  const finished = success + failed
  return {
    reads,
    counts,
    schemaReads,
    totalReads: Object.values(reads).reduce((x, y) => x + y, 0),
    success,
    failed,
    pending,
    calls: finished + pending,
    last: last || null,
    failureRate: finished ? Math.round((1000 * failed) / finished) / 10 : null,
  }
}
type Turn = { at: number; kind: string; input: number }
export function contextEstimates(items: Turn[], since: number, now: number) {
  // A context snapshot can include earlier turns. Never add snapshots together as spend.
  const valid = items.filter(
    (x) =>
      Number.isSafeInteger(x.at) &&
      x.at >= since &&
      x.at <= now &&
      x.kind === 'estimate' &&
      Number.isSafeInteger(x.input) &&
      x.input > 0,
  )
  if (!valid.length) return null
  const sorted = valid.map((x) => x.input).sort((a, b) => a - b)
  return {
    samples: sorted.length,
    median: sorted[Math.ceil(sorted.length / 2) - 1],
    peak: sorted.at(-1)!,
  }
}
type Row = {
  context?: ReturnType<typeof contextEstimates>
  id: string
  status: 'ok' | 'partial' | 'unavailable'
  chats: number
  skipped: number
  usage: ReturnType<typeof summarize> | null
}
export type Adoption = { days: WindowDays; at: number; rows: Row[]; offline: boolean }
type Chat = { id: string; lastActivityAt: number }
// Project only recognized tool metadata. No prompts, outputs, CLI command text or message bodies leave the adapter.
const contextSql = `WITH recent AS (
  SELECT CASE WHEN json_valid(ji.payload_json) THEN ji.payload_json END AS doc
  FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
  WHERE ji.session_id=? AND ji.kind='turn' AND ji.hidden=0 AND ji.root=1 AND ji.lifecycle_state='completed'
  ORDER BY ji.ordinal DESC LIMIT 32
)
SELECT json_extract(doc,'$.body.contextUsage.used.capturedAt') AS at,
json_extract(doc,'$.body.contextUsage.used.kind') AS kind,
json_extract(doc,'$.body.contextUsage.used.usage.inputTokens') AS input FROM recent`
const sql = `WITH recent AS (
  SELECT ji.ordinal, ji.payload_json, ji.lifecycle_state
  FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
  WHERE ji.session_id=? AND ji.kind='tool-call' AND ji.hidden=0 AND ji.root=1
  ORDER BY ji.ordinal DESC LIMIT ?
), fields AS (
 SELECT CASE WHEN json_valid(payload_json) THEN payload_json END AS doc,lifecycle_state FROM recent
)
SELECT json_extract(doc,'$.observedAt') AS at, json_extract(doc,'$.body.name') AS name,
 coalesce(json_extract(doc,'$.body.state'),lifecycle_state) AS state,
 json_extract(doc,'$.body.input.ServerName') AS server,
 json_extract(doc,'$.body.input.ToolName') AS tool,
 coalesce(json_extract(doc,'$.body.input.file_path'),json_extract(doc,'$.body.input.Path'),json_extract(doc,'$.body.input.path'),json_extract(doc,'$.body.input.AbsolutePath')) AS path,
 coalesce(json_extract(doc,'$.body.isError'),0) AS error
FROM fields`
export async function adoption(
  days: WindowDays,
  root: Roots = roots(),
  run: Runner = cli,
  now = Date.now(),
): Promise<Adoption> {
  if (![1, 7, 30].includes(days)) throw Error('Use 1, 7 or 30 days')
  const bots = homes(root),
    since = now - days * 86400000
  const rows: Row[] = bots.map((b) => ({
    id: b.id,
    status: 'unavailable',
    chats: 0,
    skipped: 0,
    usage: null,
  }))
  const dbPath = join(root.data, 'agent-session-domain.db')
  const unavailable = { days, at: now, rows, offline: true }
  const selected = new Map<string, string[]>(),
    owners = new Map<string, string>()
  const duplicates = new Set<string>()
  try {
    if (!lstatSync(dbPath, { throwIfNoEntry: false })?.isFile()) return unavailable
  } catch {
    return unavailable
  }
  let next = 0
  async function collect() {
    while (next < bots.length) {
      const i = next++,
        b = bots[i],
        row = rows[i]
      if (b.name.startsWith('-') || bots.filter((x) => x.name === b.name).length !== 1) continue
      try {
        const data = await run(['bot', 'chats', '--bot', b.name, '--all'])
        if (data.bot !== b.name || !Array.isArray(data.chats)) continue
        const chats: Chat[] = data.chats
        const recent = chats
          .filter(
            (c) =>
              typeof c?.id === 'string' &&
              c.id &&
              Number.isFinite(c.lastActivityAt) &&
              c.lastActivityAt >= since,
          )
          .sort((x, y) => y.lastActivityAt - x.lastActivityAt)
        const ids = [...new Set(recent.map((c) => c.id))]
        row.skipped =
          chats.filter((c) => !c?.id || !Number.isFinite(c.lastActivityAt)).length +
          Math.max(0, ids.length - 64)
        selected.set(b.id, ids.slice(0, 64))
        for (const id of ids) {
          if (owners.has(id) && owners.get(id) !== b.id) duplicates.add(id)
          owners.set(id, b.id)
        }
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: 3 }, collect))
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath, { readOnly: true })
    try {
      db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=50')
      const stmt = db.prepare(sql),
        context = db.prepare(contextSql),
        exists = db.prepare(
          'SELECT 1 FROM journal_chat_state WHERE session_id=? AND epoch IS NOT NULL',
        )
      for (const row of rows) {
        const ids = selected.get(row.id)
        if (!ids) continue
        const events: UsageEvent[] = []
        const turns: Turn[] = []
        let budget = 3000
        for (const id of ids) {
          if (duplicates.has(id) || budget <= 0 || !exists.get(id)) {
            row.skipped++
            continue
          }
          if (row.chats % 8 === 7) await new Promise<void>((resolve) => setImmediate(resolve))
          const cap = Math.min(budget, 500)
          const items = stmt.all(id, cap + 1) as unknown as UsageEvent[]
          if (items.length > cap) row.skipped++
          turns.push(...(context.all(id) as unknown as Turn[]))
          row.chats++
          budget -= Math.min(cap, items.length)
          for (const item of items.slice(0, cap)) {
            if (typeof item.name !== 'string' || !Number.isSafeInteger(item.at)) row.skipped++
            else events.push(item)
          }
        }
        row.context = contextEstimates(turns, since, now)
        row.status = row.skipped ? 'partial' : 'ok'
        if (ids.length && !row.chats) row.status = 'unavailable'
        if (row.status !== 'unavailable') row.usage = summarize(events, since, now)
        await new Promise<void>((resolve) => setImmediate(resolve))
      }
      return { days, at: now, rows, offline: false }
    } finally {
      db.close()
    }
  } catch {
    return { ...unavailable, rows: rows.map((r) => ({ ...r, status: 'unavailable', usage: null })) }
  }
}
