import { compare } from './core.ts'
import { route } from './workflow.ts'
import { label, verify, sha } from './evidence.ts'
export type Shard = {
  id: string
  task: string
  scope: string
  after?: string[]
  readOnly?: boolean
  model?: string
}
type Result = {
  id: string
  status: 'done' | 'blocked' | 'working'
  map?: unknown[]
  progress?: string[]
  reason?: string
}
export type Team = {
  goal: string
  shards: Shard[]
  constraints?: string[]
  results?: Result[]
  judge?: string
  limit?: number
  integrated?: unknown[]
  review?: {
    model: string
    decision: 'pass' | 'revise'
    blind: boolean
    reversed: boolean
    artifact: string
  }
}
const identifier = /^[a-z0-9][a-z0-9_-]{0,39}$/i
const overlap = (a: string, b: string) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
function normalize(scope: string) {
  if (
    !label(scope) ||
    scope.length > 160 ||
    scope.includes('\\') ||
    scope.includes(':') ||
    scope
      .split('/')
      .some((x) => !x || x.trim() !== x || x === '.' || x === '..' || /[?*\0]/.test(x))
  )
    throw Error('Use an explicit relative scope')
  return scope.normalize('NFC').toLowerCase()
}
export function coordinate(input: Team) {
  const {
    goal,
    shards,
    constraints = [],
    results = [],
    judge,
    limit = 3,
    integrated,
    review,
  } = input
  if (
    !label(goal) ||
    !Array.isArray(shards) ||
    !shards.length ||
    shards.length > 16 ||
    !Array.isArray(constraints) ||
    constraints.length > 8 ||
    !constraints.every((x) => label(x) && x.length <= 240) ||
    !Array.isArray(results) ||
    results.length > shards.length ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 8 ||
    (judge !== undefined && !label(judge))
  )
    throw Error('Invalid team input')
  const ids = new Set<string>(),
    scopes = new Map<string, string>()
  const plan = route(goal),
    readonly = plan.scope === 'read-only' || constraints.some((c) => route(c).scope === 'read-only')
  for (const s of shards) {
    if (
      !s ||
      typeof s.id !== 'string' ||
      !identifier.test(s.id) ||
      ids.has(s.id) ||
      !label(s.task) ||
      s.task.length > 500 ||
      (s.model !== undefined && !label(s.model)) ||
      (s.readOnly !== undefined && typeof s.readOnly !== 'boolean') ||
      (s.after !== undefined &&
        (!Array.isArray(s.after) || s.after.some((k) => typeof k !== 'string')))
    )
      throw Error('Invalid or duplicate shard')
    ids.add(s.id)
    scopes.set(s.id, normalize(s.scope))
  }
  const writes = (s: Shard) => !readonly && !s.readOnly && route(s.task).scope !== 'read-only'
  const writers = new Set(shards.filter(writes).map((s) => s.id))
  const done = new Set<string>(),
    waves: string[][] = []
  while (done.size < ids.size) {
    const wave: string[] = []
    for (const s of shards) {
      if (done.has(s.id) || s.after?.some((id) => !done.has(id))) continue
      if (
        wave.some(
          (id) =>
            (writers.has(id) || writers.has(s.id)) && overlap(scopes.get(id)!, scopes.get(s.id)!),
        )
      )
        continue
      wave.push(s.id)
      if (wave.length === limit) break
    }
    if (!wave.length) throw Error('Missing dependency or cycle')
    waves.push(wave)
    wave.forEach((id) => done.add(id))
  }
  const reports = new Map<string, Result>()
  for (const r of results) {
    if (
      !r ||
      !ids.has(r.id) ||
      reports.has(r.id) ||
      !['working', 'blocked', 'done'].includes(r.status) ||
      (r.progress !== undefined &&
        (!Array.isArray(r.progress) ||
          r.progress.length > 30 ||
          !r.progress.every((p) => label(p) && p.length <= 128)))
    )
      throw Error('Invalid report')
    reports.set(r.id, r)
  }
  const blocked: string[] = [],
    pending: string[] = [],
    accepted: string[] = [],
    warnings: string[] = [],
    evidence = new Set<string>()
  const briefs = shards.map((s) => {
    const family = compare(s.model ?? '', judge ?? '')
    if (family !== 'different families') warnings.push(s.id + ' · ' + family)
    const canWrite = writers.has(s.id)
    return {
      id: s.id,
      playbook: route(s.task).playbook,
      role: canWrite ? 'implementer' : 'reviewer',
      isolation: canWrite ? 'separate checkout · ' + s.id : 'read-only',
      family,
      brief: [
        'Goal: ' + goal,
        'Assignment: ' + s.task,
        'Scope: ' + s.scope + (canWrite ? ' · isolated changes only' : ' · no writes'),
        ...constraints,
        'Retain authority limits. Submit evidence and stop on repeated non-progress.',
      ].join('\n'),
    }
  })
  for (const id of waves.flat()) {
    const s = shards.find((x) => x.id === id)!,
      r = reports.get(id)
    const tail = r?.progress?.slice(-3) ?? []
    if (s.after?.some((k) => !accepted.includes(k))) {
      pending.push(id + ' · dependencies')
      continue
    }
    if (r?.status === 'blocked') {
      blocked.push(id + ' · ' + (label(r.reason) ? r.reason : 'needs intervention'))
      continue
    }
    if (tail.length === 3 && new Set(tail).size === 1) {
      blocked.push(id + ' · stop, no progress')
      continue
    }
    if (r?.status !== 'done') {
      pending.push(id)
      continue
    }
    const checked = verify(r.map)
    if (checked.problems.length) {
      blocked.push(id + ' · ' + checked.problems[0])
      continue
    }
    const fingerprints = (r.map as { evidence: string }[]).map((x) => x.evidence)
    if (fingerprints.some((h) => evidence.has(h))) {
      blocked.push(id + ' · artifact reused')
      continue
    }
    fingerprints.forEach((h) => evidence.add(h))
    accepted.push(id)
  }
  const merge = verify(integrated)
  const independent = warnings.length === 0
  const fresh =
    Array.isArray(integrated) &&
    integrated.length > 0 &&
    integrated.every((x) => !!x && !evidence.has((x as { evidence?: string })?.evidence ?? ''))
  const ready = accepted.length === shards.length
  const reviewed = !!(
    review &&
    review.model === judge &&
    review.decision === 'pass' &&
    review.blind === true &&
    review.reversed === true &&
    typeof review.artifact === 'string' &&
    sha.test(review.artifact) &&
    !evidence.has(review.artifact) &&
    Array.isArray(integrated) &&
    !integrated.some((r) => (r as { evidence?: string })?.evidence === review.artifact)
  )
  const nextWave = waves.find((w) => w.some((id) => !accepted.includes(id))) ?? []
  const next = nextWave.filter((id) => !accepted.includes(id) && !reports.has(id))
  const stop = blocked.map((note) => note.split(' · ')[0])
  const status = blocked.length
    ? 'blocked'
    : !ready
      ? 'pending'
      : !independent
        ? 'judge-required'
        : merge.problems.length || !fresh
          ? 'integration-required'
          : review?.decision === 'revise'
            ? 'revise'
            : !reviewed
              ? 'blind-review-required'
              : 'evidence-consistent'
  return {
    status,
    waves,
    next,
    stop,
    parallel: waves.some((w) => w.length > 1),
    briefs,
    accepted,
    blocked,
    pending,
    warnings,
    independent,
    reviewed,
    review: {
      role: 'independent verifier',
      instructions:
        'Replay the frozen probes. Compare anonymized artifacts in reversed order. Record gaps.',
      judge:
        'Use an authorized different-family model. Withhold author names, branch labels and worker notes.',
    },
    integration: ready ? { problems: merge.problems, fresh } : null,
    handoff: [
      'Assign one integrator per shared path. Keep parallel writes isolated.',
      'Replay the original target and failure budget independently on the integrated result.',
      'Stop on regression or three unchanged progress reports. Restore the last known good version.',
    ],
    dispatched: false,
  }
}
