import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import { cli, digest, homes, roots, type Roots, type Runner } from './local.ts'
import { skills } from './library.ts'
import { toolProfiles } from './profiles.ts'
export const tools = toolProfiles.full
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
type Turn = {
  at: number
  kind: string
  input?: number
  read?: number
  created?: number
  reported?: number
  window?: number
}
const positive = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n > 0

// Combine input fields within a single response only. Later turns can include the earlier ones.
function reading(turn: Turn | undefined, since: number, now: number) {
  if (!turn || !positive(turn.at) || turn.at < since || turn.at > now) return null
  const { kind, input, read = 0, created = 0, reported, window } = turn
  if (kind !== 'estimate' && kind !== 'report') return null
  let tokens = reported
  if (kind === 'estimate') {
    if (input === undefined || ![input, read, created].every((n) => n === 0 || positive(n)))
      return null
    tokens = input + read + created
  }
  if (!positive(tokens)) return null
  const handoff = tokens >= 450_000 || (positive(window) && tokens >= window * 0.9)
  const action = handoff ? 'handoff' : tokens >= 300_000 ? 'prepare' : null
  return { tokens, action, kind, at: turn.at } as const
}

export function contextEstimates(
  items: Turn[],
  since: number,
  now: number,
  kind: 'estimate' | 'report' = 'estimate',
) {
  const sorted = items
    .flatMap((x) => {
      const value = x.kind === kind && reading(x, since, now)
      return value ? [value.tokens] : []
    })
    .sort((a, b) => a - b)
  if (!sorted.length) return null
  return {
    samples: sorted.length,
    median: sorted[Math.ceil(sorted.length / 2) - 1],
    peak: sorted.at(-1)!,
  }
}

// Each entry is the newest completed root turn of a different open chat.
// Never promote a historical peak to an active warning after a reset or an unknown reading.
type Attention = {
  ref: string
  action: 'prepare' | 'handoff'
  tokens: number
  at: number
  kind: 'report' | 'estimate'
}
export function contextPressure(
  latest: (Turn | undefined)[],
  since: number,
  now: number,
  onAlert?: (index: number, alert: Omit<Attention, 'ref'>) => void,
) {
  let measured = 0,
    prepare = 0,
    handoff = 0
  for (const [i, turn] of latest.entries()) {
    const sample = reading(turn, since, now)
    if (!sample) continue
    measured++
    if (!sample.action) continue
    if (sample.action === 'handoff') handoff++
    else prepare++
    onAlert?.(i, { ...sample, action: sample.action })
  }
  return { open: latest.length, measured, prepare, handoff }
}
type Row = {
  context?: ReturnType<typeof contextEstimates>
  reportedContext?: ReturnType<typeof contextEstimates>
  pressure?: ReturnType<typeof contextPressure>
  attention?: Attention[]
  id: string
  status: 'ok' | 'partial' | 'unavailable'
  chats: number
  skipped: number
  usage: ReturnType<typeof summarize> | null
}
export type Adoption = { days: WindowDays; at: number; rows: Row[]; offline: boolean }
type Chat = { id: string; lastActivityAt: number; closed?: boolean }
// Never send the panel a chat ID or accept an arbitrary CLI target from it.
const chatRef = (bot: string, chat: string, at: number) => digest(JSON.stringify([bot, chat, at]))

export async function openContextChat(
  bot: string,
  ref: string,
  root: Roots = roots(),
  run: Runner = cli,
) {
  const local = homes(root)
  const owners = local.filter((b) => b.id === bot)
  const name = owners[0]?.name
  if (
    !name ||
    name.startsWith('-') ||
    owners.length !== 1 ||
    local.filter((b) => b.name === name).length !== 1
  )
    throw Error('Local bot unavailable')
  const data = await run(['bot', 'chats', '--bot', name, '--all'])
  const matches: Chat[] =
    data.bot === name && Array.isArray(data.chats)
      ? data.chats.filter(
          (c: Chat) =>
            c?.closed === false &&
            typeof c.id === 'string' &&
            c.id &&
            !c.id.startsWith('-') &&
            positive(c.lastActivityAt) &&
            chatRef(bot, c.id, c.lastActivityAt) === ref,
        )
      : []
  if (matches.length !== 1) throw Error('Chat changed. Refresh Usage and try again.')
  await run(['bot', 'chats', 'open', matches[0].id, '--bot', name, '--focus'])
  return { opened: true }
}
// Restrict the projection to numeric counters. SQLite otherwise decodes a JSON boolean as 0 or 1.
const counter = (field: string) =>
  `CASE WHEN json_type(doc,'$.body.contextUsage.${field}')='integer'
   THEN json_extract(doc,'$.body.contextUsage.${field}') END`
const contextSql = `WITH recent AS (
  SELECT ji.ordinal, CASE WHEN json_valid(ji.payload_json) THEN ji.payload_json END AS doc
  FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
  WHERE ji.session_id=? AND ji.kind='turn' AND ji.hidden=0 AND ji.root=1 AND ji.lifecycle_state='completed'
  ORDER BY ji.ordinal DESC LIMIT ?
)
SELECT ${counter('used.capturedAt')} AS at,
json_extract(doc,'$.body.contextUsage.used.kind') AS kind,
${counter('used.usage.inputTokens')} AS input,
${counter('used.usage.cacheReadInputTokens')} AS read,
${counter('used.usage.cacheCreationInputTokens')} AS created,
${counter('used.usedTokens')} AS reported,
CASE json_extract(doc,'$.body.contextUsage.used.kind')
  WHEN 'report' THEN ${counter('used.windowTokens')}
  WHEN 'estimate' THEN ${counter('window.tokens')}
END AS window FROM recent ORDER BY ordinal DESC`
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
  const selected = new Map<string, { history: string[]; open: Map<string, number> }>(),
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
              c.lastActivityAt >= since &&
              c.lastActivityAt <= now,
          )
          .sort((x, y) => y.lastActivityAt - x.lastActivityAt)
        const ids = [...new Set(recent.map((c) => c.id))]
        row.skipped =
          chats.filter((c) => !c?.id || !Number.isFinite(c.lastActivityAt)).length +
          Math.max(0, ids.length - 64)
        const open = new Map<string, number>()
        for (const c of recent)
          if (c.closed === false && !open.has(c.id)) open.set(c.id, c.lastActivityAt)
        selected.set(b.id, { history: ids.slice(0, 64), open })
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
        const group = selected.get(row.id)
        if (!group) continue
        const ids = group.history
        const events: UsageEvent[] = []
        const turns: Turn[] = []
        const newest = new Map<string, Turn | undefined>()
        let budget = 3000
        for (const id of ids) {
          if (duplicates.has(id) || !exists.get(id)) {
            row.skipped++
            continue
          }
          if (newest.size % 8 === 7) await new Promise<void>((resolve) => setImmediate(resolve))
          const samples = context.all(id, 32) as unknown as Turn[]
          turns.push(...samples)
          newest.set(id, samples[0])
          if (budget <= 0) {
            row.skipped++
            continue
          }
          const cap = Math.min(budget, 500)
          const items = stmt.all(id, cap + 1) as unknown as UsageEvent[]
          if (items.length > cap) row.skipped++
          row.chats++
          budget -= Math.min(cap, items.length)
          for (const item of items.slice(0, cap)) {
            if (typeof item.name !== 'string' || !Number.isSafeInteger(item.at)) row.skipped++
            else events.push(item)
          }
        }
        row.context = contextEstimates(turns, since, now)
        row.reportedContext = contextEstimates(turns, since, now, 'report')
        // The tool budget must not hide older open conversations. Only fetch their last row.
        const open = [...group.open.keys()]
        for (const id of open.slice(0, 256)) {
          if (newest.has(id) || duplicates.has(id)) continue
          if (newest.size % 16 === 15) await new Promise<void>((resolve) => setImmediate(resolve))
          newest.set(id, context.get(id, 1) as Turn | undefined)
        }
        const attention: Attention[] = []
        row.pressure = contextPressure(
          open.map((id) => newest.get(id)),
          since,
          now,
          (i, alert) => {
            const id = open[i]
            attention.push({ ...alert, ref: chatRef(row.id, id, group.open.get(id)!) })
          },
        )
        row.attention = attention.sort((a, b) =>
          a.action === b.action ? b.tokens - a.tokens : a.action === 'handoff' ? -1 : 1,
        )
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
