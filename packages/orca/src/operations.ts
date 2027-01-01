import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { cli, digest, homes, roots, type Roots, type Runner } from './local.ts'
import { directory } from '@botstack/core/delivery'
import type { Policy } from '@botstack/core/policy'
import type { WindowDays } from './adoption.ts'

export type RoleActivity = {
  id: string
  answers: number
  decisions: number
  deliveries: number
  handoffs: number
  received: number
  missing: number
  overdue: number
  medianSeconds?: number | null
}
const metrics = (id: string): RoleActivity => ({
  id,
  answers: 0,
  decisions: 0,
  deliveries: 0,
  handoffs: 0,
  received: 0,
  missing: 0,
  overdue: 0,
})
export type Flow = {
  days: WindowDays
  at: number
  members: RoleActivity[]
  chains: number
  handoffs: number
  retained: number
  medianChars: number | null
  medianBytes?: number | null
  p95Bytes?: number | null
  over1600?: number
  long: number
  repeat: number
  pending: number
  unanswered: number
  replySeconds: number | null
  decisions: number
  answers: number
  finished: number
  missing: string[]
  workload?: Workload
  wakeup?: {
    backgroundReturns: number
    coordinatorWoken: number
    unawakened: number
    medianWakeSeconds: number | null
    coverage: 'observed' | 'no-front-desk' | 'unavailable'
  }
  receiverReads?: {
    sessions: number
    totalReads: number
    medianPerSession: number | null
    partial: boolean
    coverage: 'observed' | 'unavailable'
  }
  questions?: number
  batched?: number
  unmeasuredAsks?: number
  answeredCards?: number
  reopened?: number
  longest?: { roleId: string; seconds: number }
}
const median = (list: number[]) => {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b),
    i = Math.floor(s.length / 2)
  return Math.round((s[i] + s[s.length - 1 - i]) / 2)
}
const p95 = (list: number[]) => {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b)
  return Math.round(s[Math.ceil(0.95 * s.length) - 1])
}
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ')
const ms = (s: unknown) => (typeof s === 'string' ? Date.parse(s.replace(' ', 'T') + 'Z') : NaN)
async function query<T>(file: string, get: (db: DatabaseSync) => T) {
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) throw Error('Store missing')
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=100')
    return get(db)
  } finally {
    db.close()
  }
}
export function roleMap(policy: Policy, root: Roots = roots()) {
  return directory(
    policy,
    homes(root).map((x) => x.id),
  )
}
// Derive the one current local Home chat on the worker. No arbitrary session IDs.
export async function openDesk(
  bot: string,
  policy: Policy,
  root = roots(),
  run: Runner = cli,
  valid = () => true,
) {
  const list = homes(root),
    match = list.filter((b) => b.id === bot)
  const name = match[0]?.name
  if (
    !name ||
    name.startsWith('-') ||
    match.length !== 1 ||
    list.filter((b) => b.name === name).length !== 1 ||
    !directory(policy, [bot]).some((a) => a.lane === 'front')
  )
    throw Error('Refresh the front desk')
  const x = await run(['bot', 'chats', '--bot', name, '--all'])
  const entries =
    x.bot === name && Array.isArray(x.chats)
      ? x.chats.filter((ch: { home?: boolean }) => ch?.home === true)
      : []
  const home = entries[0]
  if (
    entries.length !== 1 ||
    home.closed !== false ||
    typeof home.id !== 'string' ||
    !/^[-a-z0-9:._]{1,150}$/i.test(home.id) ||
    home.id.startsWith('-') ||
    !valid()
  )
    throw Error('Refresh the front desk')
  await run(['bot', 'chats', 'open', home.id, '--bot', name, '--focus'])
  return { opened: true }
}
// Only the aggregate projection leaves the worker. Neither questions nor mail bodies cross the bridge.
export async function flow(
  days: WindowDays,
  root = roots(),
  now = Date.now(),
  policy?: Policy,
): Promise<Flow> {
  if (![1, 7, 30].includes(days)) throw Error('Use 1, 7 or 30 days')
  const since = now - days * 86400000
  const group = new Map(homes(root).map((x) => [x.id, metrics(x.id)]))
  const summary: Flow = {
    days,
    at: now,
    members: [...group.values()],
    chains: 0,
    handoffs: 0,
    retained: 0,
    medianChars: null,
    medianBytes: null,
    p95Bytes: null,
    over1600: 0,
    long: 0,
    repeat: 0,
    pending: 0,
    unanswered: 0,
    replySeconds: null,
    decisions: 0,
    answers: 0,
    finished: 0,
    missing: [],
  }
  const ids = [...group.keys()]
  if (!ids.length) return summary
  const marks = ids.map(() => '?').join(',')
  const frontIds = new Set(
    policy ? directory(policy, ids).filter((a) => a.lane === 'front').map((a) => a.id) : [],
  )
  try {
    const rows = await query(join(root.data, 'orchestration.db'), (db) =>
      db
        .prepare(
          `
  SELECT b.from_bot_id sender,b.to_bot_id target,b.purpose,b.root_key chain,b.created_at sent,
     length(m.body) chars, length(cast(m.body as blob)) bytes, x.outcome, x.recorded_at answered
  FROM bot_requests b LEFT JOIN messages m ON m.id=b.message_id
  LEFT JOIN bot_request_outcomes x ON x.message_id=b.message_id
  WHERE b.purpose IN ('handoff','question') AND b.from_bot_id<>b.to_bot_id
    AND b.from_bot_id IN (${marks}) AND b.to_bot_id IN (${marks})
    AND b.created_at>=? AND b.created_at<? ORDER BY b.created_at LIMIT 50001`,
        )
        .all(...ids, ...ids, utc(since), utc(now)),
    )
    if (rows.length > 50000) summary.missing.push('Handoff limit')
    const latency = new Map<string, number[]>()
    const sizes: number[] = [],
      byteSizes: number[] = [],
      waits: number[] = [],
      wakeWaits: number[] = [],
      chains = new Set<string>(),
      previous = new Map<string, number>()
    let backgroundReturns = 0,
      coordinatorWoken = 0,
      unawakened = 0
    for (const r of rows.slice(0, 50000)) {
      const sender = String(r.sender),
        target = String(r.target),
        sent = ms(r.sent),
        answered = ms(r.answered)
      if (frontIds.size > 0 && frontIds.has(target) && !frontIds.has(sender)) {
        backgroundReturns++
        if (r.outcome === 'answered' && answered >= sent && answered < now) {
          coordinatorWoken++
          wakeWaits.push((answered - sent) / 1000)
        } else if (r.outcome === 'unanswered' || now - sent >= 900000) {
          unawakened++
        }
      }
      if (r.purpose !== 'handoff') continue
      const a = group.get(sender)!,
        b = group.get(target)!
      a.handoffs++
      b.received++
      summary.handoffs++
      if (typeof r.chain === 'string' && r.chain) {
        chains.add(r.chain)
        const key = JSON.stringify([r.chain, a.id, b.id]),
          last = previous.get(key)
        if (last !== undefined && sent >= last && sent - last <= 120000) summary.repeat++
        previous.set(key, sent)
      }
      if (typeof r.chars === 'number' && r.chars > 0) {
        sizes.push(r.chars)
        if (r.chars > 4000) summary.long++
      }
      if (typeof r.bytes === 'number' && r.bytes > 0) {
        byteSizes.push(r.bytes)
        if (r.bytes > 1600) summary.over1600 = (summary.over1600 ?? 0) + 1
      }
      if (r.outcome === 'unanswered' && answered >= sent && answered < now) {
        summary.unanswered++
        b.missing++
      } else if (r.outcome === 'answered' && answered >= sent && answered < now) {
        const seconds = (answered - sent) / 1000
        waits.push(seconds)
        const l = latency.get(b.id) ?? []
        l.push(seconds)
        latency.set(b.id, l)
        if (!summary.longest || seconds > summary.longest.seconds)
          summary.longest = { roleId: b.id, seconds }
      } else {
        summary.pending++
        if (now - sent >= 3600000) b.overdue++
      }
    }
    for (const m of group.values()) m.medianSeconds = median(latency.get(m.id) ?? [])
    summary.chains = chains.size
    summary.retained = sizes.length
    summary.medianChars = median(sizes)
    summary.medianBytes = median(byteSizes)
    summary.p95Bytes = p95(byteSizes)
    summary.replySeconds = median(waits)
    summary.wakeup = {
      backgroundReturns,
      coordinatorWoken,
      unawakened,
      medianWakeSeconds: median(wakeWaits),
      coverage: frontIds.size > 0 ? 'observed' : 'no-front-desk',
    }
  } catch {
    summary.missing.push('Handoff journal')
    summary.wakeup = {
      backgroundReturns: 0,
      coordinatorWoken: 0,
      unawakened: 0,
      medianWakeSeconds: null,
      coverage: 'unavailable',
    }
  }
  try {
    const rows = await query(join(root.data, 'bot-items.sqlite'), (db) =>
      db
        .prepare(
          `
  SELECT i.owner_bot_id owner,
    SUM(CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='bot'
        AND json_type(e.data,'$.ask')='object' THEN 1 ELSE 0 END) asks,
    SUM(CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='bot'
        AND json_type(e.data,'$.ask.questions')='array'
        THEN json_array_length(e.data,'$.ask.questions') ELSE 0 END) questions,
    SUM(CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='bot'
        AND json_array_length(e.data,'$.ask.questions')>1 THEN 1 ELSE 0 END) batched,
    SUM(CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='bot'
        AND json_type(e.data,'$.ask')='object'
        AND coalesce(json_array_length(e.data,'$.ask.questions'),0)=0 THEN 1 ELSE 0 END) unknownSize,
    COUNT(DISTINCT CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='owner'
        AND json_type(e.data,'$.answers')='text' AND json_type(e.data,'$.requestId')='text' THEN json_extract(e.data,'$.requestId') END) answers,
    COUNT(DISTINCT CASE WHEN e.kind='commented' AND json_extract(e.actor,'$.kind')='owner'
        AND json_type(e.data,'$.answers')='text' AND json_type(e.data,'$.requestId')='text' THEN i.uid END) answeredCards,
    SUM(CASE WHEN e.kind='status' AND json_extract(e.data,'$.from')='done' AND json_extract(e.data,'$.to')='working' THEN 1 ELSE 0 END) reopened,
    COUNT(DISTINCT CASE WHEN e.kind='status' AND json_extract(e.data,'$.to')='done' THEN i.uid END) finished
  FROM item_events e JOIN items i ON i.uid=e.item_uid WHERE i.owner_bot_id IN (${marks}) AND e.created_at>=? AND e.created_at<? GROUP BY 1`,
        )
        .all(...ids, since, now),
    )
    summary.questions = 0
    summary.batched = 0
    summary.unmeasuredAsks = 0
    summary.answeredCards = 0
    summary.reopened = 0
    for (const row of rows) {
      summary.questions += Number(row.questions)
      summary.batched += Number(row.batched)
      summary.unmeasuredAsks += Number(row.unknownSize)
      summary.answeredCards += Number(row.answeredCards)
      summary.reopened += Number(row.reopened)
      const a = group.get(String(row.owner))!
      a.decisions = Number(row.asks)
      a.answers = Number(row.answers)
      a.deliveries = Number(row.finished)
      summary.decisions += a.decisions
      summary.answers += a.answers
      summary.finished += a.deliveries
    }
  } catch {
    summary.missing.push('Item history')
  }
  try {
    summary.workload = await cardWork(root, ids, since, now)
  } catch {
    summary.missing.push('Dispatch links')
  }
  summary.receiverReads = await measureReceiverReads(root, since, now)
  return summary
}
async function measureReceiverReads(
  root: Roots,
  since: number,
  now: number,
): Promise<NonNullable<Flow['receiverReads']>> {
  try {
    const rows = await query(join(root.data, 'agent-session-domain.db'), (db) =>
      db
        .prepare(
          `SELECT ji.session_id sid, COUNT(*) reads
           FROM journal_items ji JOIN journal_chat_state js USING(session_id,epoch)
           WHERE ji.kind='tool-call' AND ji.hidden=0 AND ji.root=0 AND json_valid(ji.payload_json)
             AND coalesce(json_extract(ji.payload_json,'$.observedAt'),0)>=?
             AND coalesce(json_extract(ji.payload_json,'$.observedAt'),0)<?
             AND lower(coalesce(json_extract(ji.payload_json,'$.body.name'),'')) IN ('read_file','read','view_file')
             AND coalesce(json_extract(ji.payload_json,'$.body.isError'),0)=0
           GROUP BY ji.session_id LIMIT 501`,
        )
        .all(since, now),
    )
    const partial = rows.length > 500
    const counts = rows.slice(0, 500).map((r) => Number(r.reads ?? 0))
    return {
      sessions: counts.length,
      totalReads: counts.reduce((a, b) => a + b, 0),
      medianPerSession: median(counts),
      partial,
      coverage: 'observed',
    }
  } catch {
    return {
      sessions: 0,
      totalReads: 0,
      medianPerSession: null,
      partial: false,
      coverage: 'unavailable',
    }
  }
}
export function precheckSavings(r: RunCosts) {
  const skipRate = r.runs > 0 ? Math.round((1000 * r.skipped) / r.runs) / 10 : null
  let saved = 0,
    measuredGroups = 0
  for (const g of r.groups ?? []) {
    if (g.skipped > 0 && g.known > 0 && g.tokens > 0) {
      measuredGroups++
      saved += Math.round((g.tokens / g.known) * g.skipped)
    }
  }
  return {
    skipRate,
    estimatedSavedTokens: measuredGroups > 0 ? saved : null,
    measuredGroups,
  }
}
type CardWork = {
  number: number
  owner: string
  replies: number
  linked: number
  matched: number
  failed: number
  retries: number
  pending: number
  completed: number
}
type Workload = Omit<CardWork, 'owner' | 'number' | 'replies'> & {
  cards: number
  partial: boolean
  review: CardWork[]
}
async function cardWork(root: Roots, ids: string[], since: number, now: number): Promise<Workload> {
  const rows = await query(join(root.data, 'bot-items.sqlite'), (db) =>
    db
      .prepare(
        `WITH asked AS (
  SELECT item_uid,COUNT(DISTINCT json_extract(data,'$.requestId')) n FROM item_events
  WHERE created_at>=? AND created_at<? AND kind='commented' AND json_extract(actor,'$.kind')='owner'
   AND json_type(data,'$.answers')='text' GROUP BY item_uid
 )
 SELECT i.number,i.owner_bot_id owner,l.ref,asked.n replies
 FROM item_links l JOIN items i ON i.uid=l.item_uid
 JOIN item_events e ON e.id=l.added_event AND e.item_uid=i.uid LEFT JOIN asked ON asked.item_uid=i.uid
 WHERE l.kind='dispatch' AND i.owner_bot_id IN (${ids.map(() => '?').join(',')})
   AND e.created_at>=? AND e.created_at<? ORDER BY e.created_at DESC LIMIT 50001`,
      )
      .all(since, now, ...ids, since, now),
  )
  const zero = () => ({ linked: 0, matched: 0, failed: 0, retries: 0, pending: 0, completed: 0 })
  const out: Workload = { ...zero(), cards: 0, partial: rows.length > 50000, review: [] }
  const cards = new Map<string, CardWork>(),
    links = new Map<string, CardWork | null>()
  for (const r of rows.slice(0, 50000)) {
    if (
      typeof r.ref !== 'string' ||
      !r.ref ||
      typeof r.number !== 'number' ||
      !Number.isSafeInteger(r.number) ||
      typeof r.owner !== 'string'
    ) {
      out.partial = true
      continue
    }
    const key = JSON.stringify([r.owner, r.number])
    const card = cards.get(key) ?? {
      ...zero(),
      owner: r.owner,
      number: r.number,
      replies: Number(r.replies ?? 0),
    }
    cards.set(key, card)
    const prev = links.get(r.ref)
    if (prev !== undefined && prev !== card) {
      links.set(r.ref, null)
      out.partial = true
    } else links.set(r.ref, card)
  }
  const entries = [...links.keys()]
  for (let i = 0; i < entries.length; i += 300) {
    const batch = entries.slice(i, i + 300)
    const receipts = await query(join(root.data, 'orchestration.db'), (db) =>
      db
        .prepare(
          `SELECT id,status,completed_at,
       retry_of_dispatch_id IS NOT NULL retry FROM dispatch_contexts WHERE id IN (${batch.map(() => '?').join(',')})`,
        )
        .all(...batch),
    )
    const indexed = new Map(receipts.map((r) => [r.id, r]))
    for (const key of batch) {
      const c = links.get(key)
      if (!c) continue
      c.linked++
      out.linked++
      const r = indexed.get(key)
      if (!r) continue
      c.matched++
      out.matched++
      if (r.retry) {
        c.retries++
        out.retries++
      }
      const t = Date.parse(String(r.completed_at))
      if (!Number.isFinite(t) || t >= now) {
        c.pending++
        out.pending++
        continue
      }
      if (r.status === 'failed') {
        c.failed++
        out.failed++
      } else if (r.status === 'completed') {
        c.completed++
        out.completed++
      } else out.partial = true
    }
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
  out.partial ||= out.matched !== out.linked
  out.cards = cards.size
  out.review = [...cards.values()]
    .sort(
      (a, b) =>
        b.retries - a.retries ||
        b.failed - a.failed ||
        b.replies - a.replies ||
        b.linked - a.linked,
    )
    .slice(0, 8)
  return out
}
type CostRow = {
  runs: number
  known: number
  costed: number
  estimatedUsd: number
  tokens: number
  cacheRead: number
  skipped: number
  failed: number
}
export type RunCosts = CostRow & {
  partial: boolean
  groups?: (CostRow & { owner: string; workspace: string })[]
}
const natural = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0
// Runs have their own usage receipts. Conversation context snapshots are never added to them.
export async function runCosts(
  days: WindowDays,
  root = roots(),
  run: Runner = cli,
  now = Date.now(),
): Promise<RunCosts> {
  if (![1, 7, 30].includes(days)) throw Error('Use 1, 7 or 30 days')
  const blank = (): CostRow => ({
    runs: 0,
    known: 0,
    costed: 0,
    estimatedUsd: 0,
    tokens: 0,
    cacheRead: 0,
    skipped: 0,
    failed: 0,
  })
  const t: RunCosts = { ...blank(), partial: false }
  const groups = new Map<string, CostRow & { owner: string; workspace: string }>()
  const local = new Set(homes(root).map((x) => x.id))
  const list = (await run(['automations', 'list'])).automations
  if (!Array.isArray(list)) throw Error('Automation list unavailable')
  const current = new Map<string, string>()
  const uncertain = new Set<string>()
  for (const x of list) {
    if (!local.has(x?.bot?.botId)) continue
    if (typeof x.id !== 'string' || !x.id || x.id.startsWith('-')) {
      t.partial = true
      continue
    }
    if (current.has(x.id) && current.get(x.id) !== x.bot.botId) {
      uncertain.add(x.id)
      t.partial = true
    } else current.set(x.id, x.bot.botId)
  }
  const ids = [...current.keys()]
  const seen = new Set<string>()
  let next = 0
  async function collect() {
    while (next < ids.length) {
      const id = ids[next++]
      try {
        if (typeof id !== 'string' || !id || id.startsWith('-')) throw Error()
        let cursor: string | undefined
        const pages = new Set<string>()
        do {
          const rows = await run([
            'automations',
            'runs',
            '--id',
            id,
            '--limit',
            '100',
            ...(cursor ? ['--cursor', cursor] : []),
          ])
          if (!Array.isArray(rows.runs)) throw Error()
          for (const x of rows.runs) {
            if (
              x.automationId !== id ||
              !natural(x.createdAt) ||
              typeof x.id !== 'string' ||
              !x.id
            ) {
              t.partial = true
              continue
            }
            const unique = JSON.stringify([id, x.id])
            if (x.createdAt < now - days * 86400000 || x.createdAt >= now || seen.has(unique))
              continue
            seen.add(unique)
            const owner = uncertain.has(id) ? '' : current.get(id)!
            const workspace =
              typeof x.workspaceId === 'string' && x.workspaceId
                ? digest(x.workspaceId).slice(0, 12)
                : ''
            const key = JSON.stringify([workspace, owner])
            const group = groups.get(key) ?? { owner, workspace, ...blank() }
            groups.set(key, group)
            for (const row of [t, group]) {
              row.runs++
              if (x.status === 'skipped_precheck') row.skipped++
              if (x.status === 'dispatch_failed') row.failed++
              const v = x.usage
              if (v?.status !== 'known' || !natural(v.totalTokens)) continue
              if (!natural(row.tokens + v.totalTokens)) {
                t.partial = true
                continue
              }
              row.known++
              row.tokens += v.totalTokens
              if (natural(v.cacheReadTokens) && natural(row.cacheRead + v.cacheReadTokens))
                row.cacheRead += v.cacheReadTokens
              if (
                typeof v.estimatedCostUsd === 'number' &&
                Number.isFinite(v.estimatedCostUsd) &&
                v.estimatedCostUsd >= 0 &&
                Number.isFinite(1e4 * (row.estimatedUsd + v.estimatedCostUsd))
              ) {
                row.estimatedUsd += v.estimatedCostUsd
                row.costed++
              }
            }
          }
          // The CLI returns run history newest first.
          if (
            rows.nextCursor == null ||
            rows.runs.some(
              (r: { createdAt: number }) =>
                natural(r.createdAt) && r.createdAt < now - days * 86400000,
            )
          )
            break
          if (pages.has(String(rows.nextCursor)) || pages.size >= 99) throw Error()
          pages.add(String(rows.nextCursor))
          cursor = String(rows.nextCursor)
        } while (cursor)
      } catch {
        t.partial = true
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, collect))
  t.groups = [...groups.values()]
    .map((r) => ({ ...r, estimatedUsd: Math.round(r.estimatedUsd * 10000) / 10000 }))
    .sort(
      (a, b) =>
        b.tokens - a.tokens ||
        b.runs - a.runs ||
        a.workspace.localeCompare(b.workspace) ||
        a.owner.localeCompare(b.owner),
    )
  t.estimatedUsd = Math.round(t.estimatedUsd * 10000) / 10000
  return t
}
