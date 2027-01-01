import type { DatabaseSync } from 'node:sqlite'
import type { Policy } from '@botstack/core/policy'
type Thresholds = Policy['contextThresholds']
export function pressureAction(tokens: number, window?: number, t: Thresholds = {}) {
  const limit = (cap: number, ratio: number) =>
    window && Number.isSafeInteger(window) && window > 0
      ? Math.min(cap, Math.ceil(window * ratio - 1e-9))
      : cap
  return tokens >= limit(t.handoff ?? t.handoffTokens ?? 350000, t.handoffRatio ?? 0.7)
    ? 'handoff'
    : tokens >= limit(t.prepare ?? t.prepareTokens ?? 250000, t.prepareRatio ?? 0.55)
      ? 'prepare'
      : null
}
type Sample = {
  seq: number
  ord: number
  at: number
  worker: string
  child?: string
  tokens?: number
  window?: number
  marker?: 'compacted' | 'boundary' | 'rewind'
}
type Cursor = { seq: number; items: Sample[]; partial: boolean }
const cache = new Map<string, Cursor>()
const positive = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n > 0
export function emptyPressure() {
  return {
    compacted: 0,
    workerCompacted: 0,
    cliffs: 0,
    boundary: 0,
    rewind: 0,
    workerPrepare: 0,
    workerHandoff: 0,
    workers: 0,
    partial: false,
  }
}
// Store a bounded projection only. Refresh the last sequence (several items may share it).
export function pressureScanner(
  db: DatabaseSync,
  source: string,
  since: number,
  now: number,
  t?: Thresholds,
) {
  const columns = db
    .prepare('pragma table_info(journal_items)')
    .all()
    .map((c) => c.name)
  const seq = columns.includes('sequence') ? 'sequence' : 'ordinal'
  const worker = columns.includes('producer_agent_id')
    ? "coalesce(producer_agent_id,'worker')"
    : "'worker'"
  const hasRecords = db
    .prepare("SELECT 1 FROM sqlite_schema WHERE name='agent_session_records'")
    .get()
  const metadata = hasRecords
    ? db.prepare(`SELECT json_extract(record_json,'$.instructionsKey') AS ik,
  json_extract(record_json,'$.providerContextBoundary.clearedAt') as cleared,
  json_type(record_json,'$.rewind')='object' as rewound,json_extract(record_json,'$.updatedAt') as updated
  FROM agent_session_records WHERE session_id=? AND json_valid(record_json)`)
    : undefined
  const epoch = db.prepare('SELECT epoch FROM journal_chat_state WHERE session_id=?')
  const rows = db.prepare(`WITH recent AS (
    SELECT ${seq} AS seq,ordinal AS ord, CASE WHEN root=1 THEN '' ELSE ${worker} END AS worker,kind,
    CASE WHEN json_valid(payload_json) THEN payload_json END AS doc FROM journal_items
    WHERE session_id=? AND epoch=? AND ${seq}>=? AND hidden=0 AND kind IN ('turn','status','agent-start','providerContextBoundary','rewind','context-compacted','contextUsage','message')
    ORDER BY ${seq} DESC,ordinal DESC LIMIT 513)
    SELECT seq,ord,worker,kind,json_extract(doc,'$.observedAt') AS at,
    json_extract(doc,'$.body.contextUsage') AS usage,
    CASE WHEN kind='agent-start' THEN json_extract(doc,'$.body.worker.party.orcaSessionId') END AS child,
    CASE WHEN lower(trim(json_extract(doc,'$.body.text')))='context compacted' OR kind='context-compacted' THEN 'compacted'
    WHEN kind='providerContextBoundary' OR json_extract(doc,'$.body.kind')='providerContextBoundary' OR json_type(doc,'$.body.providerContextBoundary')='object' THEN 'boundary'
    WHEN kind='rewind' OR json_extract(doc,'$.body.kind')='rewind' OR json_type(doc,'$.body.rewind')='object' THEN 'rewind' END AS marker
    FROM recent ORDER BY seq DESC,ord DESC`)
  return function scan(roots: string[], skip: Set<string>) {
    const result = emptyPressure(),
      queue = roots.map((id) => ({ id, child: false })),
      seen = new Set<string>()
    let instructionsKey: string | undefined
    while (queue.length && seen.size < 128) {
      const { id, child } = queue.shift()!
      if (seen.has(id) || skip.has(id)) continue
      seen.add(id)
      const e = epoch.get(id)?.epoch
      if (e == null) {
        result.partial = true
        continue
      }
      const meta = metadata?.get(id)
      if (id === roots[0] && typeof meta?.ik === 'string') instructionsKey = meta.ik
      const valid = (n: unknown) => positive(n) && n >= since && n <= now
      if (valid(meta?.cleared)) result.boundary++
      if (meta?.rewound && valid(meta.updated)) result.rewind++
      const key = JSON.stringify([source, id, e])
      const prior = seq === 'sequence' ? cache.get(key) : undefined
      const batch = rows.all(id, e, prior?.seq ?? -1)
      const changed = new Set(batch.map((x) => x.ord))
      const items = prior?.items.filter((x) => x.seq < prior.seq && !changed.has(x.ord)) ?? []
      for (const r of batch.slice(0, 512).reverse()) {
        const sample = r as unknown as Sample
        const x: Sample = {
          seq: sample.seq,
          ord: sample.ord,
          worker: sample.worker,
          at: sample.at,
          marker: sample.marker,
        }
        if (typeof r.child === 'string') x.child = r.child.replace(/^orca_session_id:/, '')
        if (typeof r.usage === 'string') {
          try {
            const context = JSON.parse(r.usage),
              u = context.used
            x.at = u.capturedAt ?? x.at
            if (u.kind === 'report') {
              x.tokens = u.usedTokens
              x.window = u.windowTokens
            } else if (u.kind === 'estimate') {
              const parts = [
                u.usage.inputTokens,
                u.usage.cacheReadInputTokens ?? 0,
                u.usage.cacheCreationInputTokens ?? 0,
              ]
              if (parts.every((n) => n === 0 || positive(n)))
                x.tokens = parts.reduce((a, b) => a + b, 0)
              x.window = context.window?.tokens
            }
          } catch {}
        }
        items.push(x)
      }
      const cursor = {
        seq: items.at(-1)?.seq ?? -1,
        partial: !!prior?.partial || batch.length > 512 || items.length > 512,
        items: items.slice(-512),
      }
      if (seq === 'sequence') {
        cache.set(key, cursor)
        if (cache.size > 512) cache.delete(cache.keys().next().value!)
      }
      result.partial ||= cursor.partial
      const latest = new Map<string, Sample>()
      if (child) result.workers++
      for (const item of [...cursor.items].sort((a, b) => a.ord - b.ord)) {
        if (item.child) queue.push({ id: item.child, child: true })
        if (!valid(item.at)) continue
        if (item.marker) {
          result[item.marker]++
          if (item.marker === 'compacted' && (item.worker || child)) result.workerCompacted++
        }
        if (!positive(item.tokens)) continue
        const before = latest.get(item.worker)?.tokens
        if (before && before > 150000 && item.tokens < before * 0.6) result.cliffs++
        latest.set(item.worker, item)
      }
      for (const [worker, item] of latest)
        if (worker || child) {
          const action = pressureAction(item.tokens!, item.window, t)
          if (action === 'handoff') result.workerHandoff++
          if (action === 'prepare') result.workerPrepare++
        }
    }
    result.partial ||= queue.length > 0
    return { result, instructionsKey }
  }
}
