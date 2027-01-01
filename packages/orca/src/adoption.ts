import { pressureAction, pressureScanner, type emptyPressure } from './pressure.ts'
import { canonical, matchesHash, policyForBot, policyHash, type Policy } from '@botstack/core/policy'
import { inspectMemory, type Fingerprint } from '@botstack/core/snapshot'
import { readiness } from './readiness.ts'
import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import { cli, digest, homes, roots, regular, type Roots, type Runner } from './local.ts'
import { skills } from '@botstack/core/library'
import { toolProfiles } from '@botstack/core/profiles'
import { loadOrcaPolicy } from './host.ts'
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
  synthetic?: number
  receipt?: string
  ackState?: string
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
    const direct =
      String(e.name).match(/^mcp__botstack(?:_[a-f0-9]{8})?__([a-z_]+)$/i) ??
      String(e.name).match(/^botstack(?:_[a-f0-9]{8})?\/([a-z_]+)$/i)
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
function reading(
  turn: Turn | undefined,
  since: number,
  now: number,
  thresholds?: Policy['contextThresholds'],
) {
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
  const action = pressureAction(tokens, window, thresholds)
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
  thresholds?: Policy['contextThresholds'],
) {
  let measured = 0,
    prepare = 0,
    handoff = 0
  for (const [i, turn] of latest.entries()) {
    const sample = reading(turn, since, now, thresholds)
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
  snapshots?: {
    open: number
    matched: number
    stale: number
    unknown: number
    staleSoul: number
    staleMemory: number
  }
  workers?: { usage: ReturnType<typeof summarize>; sessions: number; partial: boolean }
  signals?: ReturnType<typeof emptyPressure>
  memory?: ReturnType<typeof inspectMemory>
  stages?: {
    installed: boolean | null
    discovered: number
    invoked: { production: number; synthetic: number; unclassified: number }
    acked: number
  }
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
  SELECT ji.ordinal, ji.payload_json, ji.lifecycle_state,ji.root
  FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
  WHERE ji.session_id=? AND ji.kind='tool-call' AND ji.hidden=0
  AND (ji.payload_json LIKE '%botstack%' OR ji.payload_json LIKE '%SKILL.md%' OR instr(ji.payload_json,char(92)||'u')>0)
  ORDER BY ji.ordinal DESC LIMIT ?
), fields AS (
 SELECT CASE WHEN json_valid(payload_json) THEN payload_json END AS doc,lifecycle_state,root FROM recent
)
SELECT root, json_extract(doc,'$.observedAt') AS at, json_extract(doc,'$.body.name') AS name,
 coalesce(json_extract(doc,'$.body.state'),lifecycle_state) AS state,
 json_extract(doc,'$.body.input.ServerName') AS server,
 json_extract(doc,'$.body.input.ToolName') AS tool,
 coalesce(json_extract(doc,'$.body.input.file_path'),json_extract(doc,'$.body.input.Path'),json_extract(doc,'$.body.input.path'),json_extract(doc,'$.body.input.AbsolutePath')) AS path,
 coalesce(json_extract(doc,'$.body.input.synthetic'),json_extract(doc,'$.body.input.Arguments.synthetic'),json_extract(doc,'$.body.synthetic')) AS synthetic,
 CASE WHEN json_extract(doc,'$.body.name') LIKE '%receipt_ack' OR json_extract(doc,'$.body.input.ToolName')='receipt_ack' THEN substr(json_extract(doc,'$.body.output'),1,4096) END AS receipt,
 CASE WHEN json_extract(doc,'$.body.name') LIKE '%receipt_ack' OR json_extract(doc,'$.body.input.ToolName')='receipt_ack' THEN substr(coalesce(json_extract(doc,'$.body.input.state'),json_extract(doc,'$.body.input.Arguments.state')),1,16384) END AS ackState,
 coalesce(json_extract(doc,'$.body.isError'),0) AS error
FROM fields`
function confirmed(e: UsageEvent, id: string, name: string) {
  if (
    !e.receipt ||
    e.error ||
    e.state !== 'completed' ||
    e.synthetic ||
    !summarize([e], e.at, e.at).counts.receipt_ack
  )
    return false
  try {
    const wrapper = JSON.parse(e.receipt)
    let output = wrapper
    if (typeof wrapper?.head === 'string') {
      if (wrapper.truncated !== false || wrapper.digest !== digest(wrapper.head)) return false
      output = JSON.parse(wrapper.head)
    }
    const value = output.content?.[0]?.text ?? output[0]?.text ?? output
    const { bot, policyHash, episodeRev, stateDigest, ackDigest, status } =
      typeof value === 'string' ? JSON.parse(value) : value
    if (
      status !== 'acked' ||
      ![id, name, 'bot-' + digest(id).slice(0, 12)].includes(bot) ||
      !Number.isSafeInteger(episodeRev) ||
      episodeRev < 0 ||
      !/^([a-f0-9]{12}|[a-f0-9]{64})$/.test(policyHash) ||
      !/^[a-f0-9]{64}$/.test(stateDigest) ||
      digest(canonical({ bot, policyHash, episodeRev, stateDigest })) !== ackDigest
    )
      return false
    const state = e.ackState ? JSON.parse(e.ackState) : undefined
    if (
      state &&
      (digest(canonical(state)) !== stateDigest ||
        state.rev !== episodeRev ||
        typeof state.policyHash !== 'string' ||
        !(matchesHash(state.policyHash, policyHash) || matchesHash(policyHash, state.policyHash)))
    )
      return false
    return {
      policyHash,
      soulHash: state?.soulHash,
      memoryHash: state?.memoryHash,
      instructionsKey: state?.instructionsKey,
    }
  } catch {
    return false
  }
}
const maxChats = 2048
const maxMatches = 50000
// Bot snapshot hashes are evidence of what the host recorded for that chat. They are
// distinct from explicit policy receipts. Missing native keys never imply freshness.
function fileHash(dir: string, name: string) {
  try {
    return digest(regular(join(dir, name)))
  } catch {
    return undefined
  }
}
export async function adoption(
  days: WindowDays,
  root: Roots = roots(),
  run: Runner = cli,
  now = Date.now(),
  policy: Policy = loadOrcaPolicy(),
  onInstructions?: (id: string, key: string | undefined, ack?: Fingerprint) => void,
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
              c.lastActivityAt >= since,
          )
          .sort((x, y) => y.lastActivityAt - x.lastActivityAt)
        const ids = [...new Set(recent.map((c) => c.id))]
        row.skipped =
          chats.filter((c) => !c?.id || !Number.isFinite(c.lastActivityAt)).length +
          Math.max(0, ids.length - maxChats)
        const open = new Map<string, number>()
        for (const c of recent)
          if (c.closed === false && !open.has(c.id)) open.set(c.id, c.lastActivityAt)
        selected.set(b.id, { history: ids.slice(0, maxChats), open })
        for (const id of new Set(chats.map((c) => c?.id).filter(Boolean))) {
          if (owners.has(id) && owners.get(id) !== b.id) duplicates.add(id)
          owners.set(id, b.id)
        }
      } catch {}
    }
  }
  const [setup] = await Promise.all([
    readiness(root, run, AbortSignal.timeout(4000)),
    Promise.all(Array.from({ length: 3 }, collect)),
  ])
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath, { readOnly: true })
    try {
      db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=50')
      const scan = pressureScanner(db, dbPath, since, now, policy.contextThresholds)
      const stmt = db.prepare(sql),
        context = db.prepare(contextSql),
        exists = db.prepare(
          'SELECT 1 FROM journal_chat_state WHERE session_id=? AND epoch IS NOT NULL',
        )
      const snap = db
        .prepare("select 1 from sqlite_schema where name='agent_session_records'")
        .get()
        ? db.prepare(`SELECT json_extract(record_json,'$.botContextKeys.soul') as soul,
             json_extract(record_json,'$.botContextKeys.memory') as memory
          FROM agent_session_records WHERE session_id=? AND json_valid(record_json)`)
        : undefined
      const children =
        db.prepare(`SELECT DISTINCT lower(json_extract(ji.payload_json,'$.body.worker.party.orcaSessionId')) child
        FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
        WHERE ji.session_id=? AND ji.kind='agent-start' AND ji.hidden=0 AND json_valid(ji.payload_json)
        AND json_extract(ji.payload_json,'$.observedAt')<=? LIMIT 2049`)
      const listed = new Set(owners.keys())
      const childOwners = new Map<string, Set<string>>()
      const childGroups = new Map<string, string[]>()
      const limited = new Set<string>()
      for (const [bid, group] of selected) {
        const work: string[] = [],
          seen = new Set<string>(),
          queue = group.history.filter((id) => !duplicates.has(id))
        for (let at = 0; at < queue.length; at++) {
          const id = queue[at]
          if (at % 16 === 15) await new Promise<void>((r) => setImmediate(r))
          const links = children.all(id, now)
          if (links.length > 2048) limited.add(bid)
          for (const link of links) {
            const c =
              typeof link.child === 'string' ? link.child.replace(/^orca_session_id:/, '') : ''
            if (!c || seen.has(c) || listed.has(c) || c === id) continue
            if (seen.size >= 4096) {
              limited.add(bid)
              break
            }
            const ownerList = childOwners.get(c) ?? new Set<string>()
            ownerList.add(bid)
            childOwners.set(c, ownerList)
            seen.add(c)
            queue.push(c)
            work.push(c)
          }
        }
        childGroups.set(bid, work)
      }
      for (const row of rows) {
        const group = selected.get(row.id)
        if (!group) continue
        const ids = group.history
        const excluded = new Set([
          ...duplicates,
          ...[...owners.keys()].filter((id) => owners.get(id) !== row.id),
        ])
        const { result, instructionsKey } = scan(ids.slice(0, 128), excluded)
        if (ids.length > 128) result.partial = true
        row.signals = result
        const owner = bots.find((b) => b.id === row.id)!
        const events: UsageEvent[] = []
        const turns: Turn[] = []
        const newest = new Map<string, Turn | undefined>()
        const workers: UsageEvent[] = []
        const snapshots = {
          open: group.open.size,
          matched: 0,
          stale: 0,
          unknown: group.open.size,
          staleSoul: 0,
          staleMemory: 0,
        }
        const soul = fileHash(owner.dir, 'SOUL.md'),
          memory = fileHash(owner.dir, 'MEMORY.md')
        const workerCounts = { sessions: 0, partial: limited.has(row.id) }
        let budget = maxMatches,
          childBudget = maxMatches
        function collectTools(id: string, child: boolean) {
          const available = child ? childBudget : budget
          if (available <= 0) {
            if (child) workerCounts.partial = true
            else row.skipped++
            return
          }
          const items = stmt.all(id, available + 1) as unknown as (UsageEvent & { root: number })[]
          if (items.length > available) {
            if (child) workerCounts.partial = true
            else row.skipped++
          }
          if (child) childBudget -= items.length
          else budget -= items.length
          for (const item of items.slice(0, available)) {
            if (typeof item.name !== 'string' || !Number.isSafeInteger(item.at)) {
              if (child) workerCounts.partial = true
              else row.skipped++
              continue
            }
            if (item.at < since || item.at > now) continue
            if (child || item.root !== 1) workers.push(item)
            else events.push(item)
          }
        }
        for (const id of ids) {
          if (duplicates.has(id) || !exists.get(id)) {
            row.skipped++
            continue
          }
          if (newest.size % 8 === 7) await new Promise<void>((resolve) => setImmediate(resolve))
          const samples = context.all(id, 32) as unknown as Turn[]
          turns.push(...samples)
          newest.set(id, samples[0])
          row.chats++
          collectTools(id, false)
          if (group.open.has(id) && snap && soul && memory) {
            const fp = snap.get(id)
            if (
              typeof fp?.soul === 'string' &&
              typeof fp.memory === 'string' &&
              [fp.soul, fp.memory].every((x) => /^[a-f0-9]{64}$/.test(x))
            ) {
              snapshots.unknown--
              if (fp.soul === soul && fp.memory === memory) snapshots.matched++
              else {
                snapshots.stale++
                if (fp.soul !== soul) snapshots.staleSoul++
                if (fp.memory !== memory) snapshots.staleMemory++
              }
            }
          }
        }
        row.snapshots = snapshots
        for (const id of childGroups.get(row.id) ?? []) {
          if (childOwners.get(id)?.size !== 1 || !exists.get(id)) {
            workerCounts.partial = true
            continue
          }
          if (++workerCounts.sessions % 10 === 0) await new Promise<void>((r) => setImmediate(r))
          collectTools(id, true)
        }
        row.workers = { ...workerCounts, usage: summarize(workers, since, now) }
        row.context = contextEstimates(turns, since, now)
        row.reportedContext = contextEstimates(turns, since, now, 'report')
        // The tool budget must not hide older open conversations. Only fetch their last row.
        const open = [...group.open.keys()]
        for (const id of open.slice(0, maxChats)) {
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
          policy.contextThresholds,
        )
        row.attention = attention.sort((a, b) =>
          a.action === b.action ? b.tokens - a.tokens : a.action === 'handoff' ? -1 : 1,
        )
        row.status = row.skipped ? 'partial' : 'ok'
        if (ids.length && !row.chats) row.status = 'unavailable'
        if (row.status !== 'unavailable') {
          row.usage = summarize(events, since, now)
          const installed = setup.find((b) => b.id === row.id)
          const production = summarize(
            events.filter((e) => e.synthetic === 0),
            since,
            now,
          ).calls
          const synthetic = summarize(
            events.filter((e) => e.synthetic === 1),
            since,
            now,
          ).calls
          const hash = policyHash(policy).full
          const receipts = events
            .filter((e) => e.at >= since && e.at <= now && e.receipt)
            .sort((a, b) => b.at - a.at)
            .flatMap((e) => {
              const ack = confirmed(e, row.id, owner.name)
              return ack ? [ack] : []
            })
          onInstructions?.(row.id, instructionsKey, receipts[0])
          row.memory = inspectMemory(
            owner.dir,
            policyForBot(policy, row.id),
            instructionsKey,
            receipts[0],
          )
          row.stages = {
            installed:
              !installed || ['unknown', 'unverified'].includes(installed.state)
                ? null
                : installed.matched.length > 0 && ['own', 'inherited'].includes(installed.state),
            discovered: row.usage.schemaReads,
            invoked: {
              production,
              synthetic,
              unclassified: row.usage.calls - production - synthetic,
            },
            acked: receipts.filter((r) => matchesHash(r.policyHash, hash)).length,
          }
        }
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
