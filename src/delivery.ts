import { leak, privatePath } from './core.ts'
import { sha } from './evidence.ts'
import type { Policy } from './policy.ts'

// A directory is a view. It does not transfer any write grant or change Orca membership.
export const lanes = {
  coordinator: 'front',
  publishing: 'front',
  research: 'front',
  artist: 'specialist',
  audio: 'specialist',
  judge: 'independent',
  writer: 'on-demand',
} as const
export type Job = keyof typeof lanes
export type Assignment = { id: string; role: Job; lane: (typeof lanes)[Job] }
export function directory(policy: Policy, ids: string[]): Assignment[] {
  const allowed = new Set(ids)
  const match = new Map<string, Assignment | null>()
  for (const b of Object.values(policy.bots ?? {})) {
    if (!b || !allowed.has(b.id)) continue
    const role = b.role
    if (match.has(b.id) || typeof role !== 'string' || !Object.hasOwn(lanes, role)) {
      match.set(b.id, null)
      continue
    }
    const job = role as Job
    match.set(b.id, { id: b.id, role: job, lane: lanes[job] })
  }
  return [...match.values()].filter((x): x is Assignment => x != null)
}
export type Choice = {
  owner: string
  gate: string
  revision: number
  question: string
  recommendation: string
  kind: 'choice' | 'approval'
  project: string
}
export type Delta = {
  revision: number
  policyHash: string
  state: string
  change: string
  scope: string
  locks: string
  evidence: string
  stop: string
  role: Job
  formal?: boolean
  complex?: boolean
  prior?: string[]
  fingerprint?: string
}
const uint = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const clean = (v: string, limit = 240) => {
  if (
    typeof v !== 'string' ||
    !v.trim() ||
    /^(?:todo|tbd|unknown|n\/a|-+)$/i.test(v.trim()) ||
    v.length > limit ||
    /[\u0000-\u001f\u007f]/.test(v) ||
    leak.test(v) ||
    privatePath.test(v)
  )
    throw Error('Use a short single line without credentials or private paths')
  return v.trim()
}
export function batchDecisions(requests: Choice[]) {
  if (!Array.isArray(requests) || !requests.length || requests.length > 64)
    throw Error('Supply 1–64 choices')
  const groups = new Map<string, Choice[]>()
  for (const [i, v] of requests.entries()) {
    if (!v || !uint(v.revision) || !['choice', 'approval'].includes(v.kind))
      throw Error('Invalid revision or decision')
    const row: Choice = {
      project: clean(v.project, 80),
      owner: clean(v.owner, 80),
      gate: clean(v.gate, 80),
      revision: v.revision,
      kind: v.kind,
      question: clean(v.question),
      recommendation: clean(v.recommendation),
    }
    // A sign-off is never bundled, even if it concerns the same gate.
    const k = JSON.stringify([
      row.project,
      row.owner,
      row.gate,
      row.revision,
      row.kind === 'approval' ? i : null,
    ])
    const entries = groups.get(k) ?? []
    entries.push(row)
    groups.set(k, entries)
  }
  return [...groups.values()].map((group) => ({
    project: group[0].project,
    owner: group[0].owner,
    gate: group[0].gate,
    revision: group[0].revision,
    kind: group[0].kind,
    choices: group.map(({ question, recommendation }) => ({ question, recommendation })),
    approved: false,
  }))
}
export type BoundDelta = Omit<Delta, 'state'>
export function boundDelivery(
  x: BoundDelta,
  dir: string,
  rev: number,
  policyHash: string,
  stateDigest: string,
) {
  if (
    !x ||
    x.revision !== rev ||
    typeof stateDigest !== 'string' ||
    !sha.test(stateDigest) ||
    typeof x.policyHash !== 'string' ||
    (x.policyHash !== policyHash && x.policyHash !== policyHash.slice(0, 12))
  )
    throw Error('Refresh state and policy before drafting')
  const allowed = [
    'revision',
    'policyHash',
    'change',
    'scope',
    'locks',
    'evidence',
    'stop',
    'role',
    'formal',
    'complex',
    'prior',
    'fingerprint',
  ]
  if (Object.keys(x).some((k) => !allowed.includes(k)))
    throw Error('Use only documented handoff fields')
  const base = dir === '' || dir === '.' ? '' : dir.replaceAll('\\', '/') + '/'
  return {
    ...formatDelta({ ...x, state: base + 'plan/STATE.json' }, stateDigest),
    bound: true,
    executed: false,
  }
}
export function delivery(input: Delta) {
  return formatDelta(input)
}
function formatDelta(input: Delta, stateDigest?: string) {
  if (
    !input ||
    typeof input.role !== 'string' ||
    !Object.hasOwn(lanes, input.role) ||
    !uint(input.revision) ||
    typeof input.policyHash !== 'string' ||
    !/^([\da-f]{12}|[\da-f]{64})$/.test(input.policyHash)
  )
    throw Error('Supply role, revision and policy hash')
  const state = clean(input.state, 220)
  if (
    !/^(?:[\p{L}\p{N}._ -]+\/)*plan\/STATE\.json$/u.test(state) ||
    state.split('/').some((part) => /^(?:\.|\.\.)$/.test(part.trim()))
  )
    throw Error('Use a workspace-relative STATE.json pointer')
  const change = clean(input.change, 500),
    scope = clean(input.scope),
    locks = clean(input.locks),
    evidence = clean(input.evidence),
    stop = clean(input.stop)
  const prior = input.prior ?? []
  if (
    !Array.isArray(prior) ||
    prior.length > 100 ||
    !prior.every((x) => typeof x === 'string' && sha.test(x)) ||
    ((prior.length || input.fingerprint !== undefined) &&
      (typeof input.fingerprint !== 'string' || !sha.test(input.fingerprint))) ||
    [input.formal, input.complex].some((q) => q !== undefined && typeof q !== 'boolean')
  )
    throw Error('Invalid work history')
  const halted =
    prior.length >= 2 && prior.at(-2) === input.fingerprint && prior.at(-1) === input.fingerprint
  const major =
    input.formal ||
    input.complex ||
    /独立审读|正式落稿|全剧|整集|定稿|独立创作|full (?:script|draft)|formal (?:copy|rewrite)|independent (?:read|review)|screenplay/i.test(
      change,
    )
  const role = input.role === 'writer' && !major ? 'coordinator' : input.role
  const lane = lanes[role]
  if (
    role === 'judge' &&
    /(?:^|[^a-z0-9])(?:src|source)(?:\b|[/\\])|author[- _]?(?:notes?|name)|源码|源文件|作者(?:自述|姓名)|工程文件/i.test(
      [state, change, scope, locks, evidence, stop].join(' '),
    )
  )
    throw Error('Remove source and author notes from blind review')
  const detail =
    role === 'judge'
      ? 'Blind export only. No author notes or source.'
      : role === 'coordinator' && input.role === 'writer'
        ? 'Inline proposal only. Keep locked copy untouched.'
        : 'Return changes and evidence to the coordinator.'
  const pointer = role === 'judge' ? 'Blind package only' : state
  const reply =
    role === 'coordinator'
      ? 'Return options to the requester.'
      : 'If this is an Orca request with Reply, use its orca orchestration reply once to that request only. No additional sends.'
  const text = halted
    ? 'Stop. Two unchanged attempts. Review assumptions and authority.'
    : [
        '[' + role + '] ' + change,
        pointer + ' · expectedRev=' + input.revision + ' · policyHash=' + input.policyHash,
        ...(stateDigest
          ? [
              'State digest ' + stateDigest,
              ...(role === 'judge'
                ? []
                : ['Recheck state, decisions and locked assets. Stop on drift.']),
            ]
          : []),
        'Scope ' + scope,
        'Locks ' + locks,
        'Proof ' + evidence,
        'Stop ' + stop,
        detail,
        ...(role === 'coordinator'
          ? []
          : [
              'Reply with revision, artifact hash, change, observations, evidence, blockers and next step.',
            ]),
        reply,
      ].join('\n')
  const bytes = new TextEncoder().encode(text).length
  if (bytes > 1600)
    throw Error('Handoff exceeds 1,600 bytes. Shorten the fields without dropping a constraint.')
  return {
    role,
    lane,
    bytes,
    action: halted ? 'escalate' : role === 'coordinator' ? 'inline' : 'handoff',
    text,
    ...(stateDigest ? { stateDigest } : {}),
    dispatched: false,
    approved: false,
  }
}

// A return receipt is evidence for the coordinator. It never signs an export or sends a reply.
export type ReturnNote = {
  role: Job
  revision: number
  artifact: string
  expectedRevision: number
  expectedArtifact: string
  status: 'checked' | 'proposed' | 'blocked'
  change: string
  observed: number | null
  evidence: string
  blocker: string | null
  next: string
}
export function returnNote(x: ReturnNote) {
  if (
    !x ||
    typeof x.role !== 'string' ||
    !Object.hasOwn(lanes, x.role) ||
    lanes[x.role] === 'front' ||
    !uint(x.revision) ||
    !uint(x.expectedRevision) ||
    !['checked', 'proposed', 'blocked'].includes(x.status) ||
    typeof x.artifact !== 'string' ||
    !sha.test(x.artifact) ||
    typeof x.expectedArtifact !== 'string' ||
    !sha.test(x.expectedArtifact) ||
    (x.observed !== null && !uint(x.observed))
  )
    throw Error('Supply a background role, status, observations and pinned artifact versions')
  const change = clean(x.change),
    evidence = clean(x.evidence),
    next = clean(x.next)
  const blocker = x.blocker === null ? null : clean(x.blocker)
  if (x.status === 'blocked' && !blocker) throw Error('Explain the blocker')
  const problems: string[] = []
  if (x.expectedRevision !== x.revision || x.expectedArtifact !== x.artifact)
    problems.push('Artifact or revision mismatch')
  if (blocker) problems.push(blocker)
  if (x.status === 'checked' && !x.observed) problems.push('No observations for the claimed check')
  const verdict = problems.length ? 'blocked' : x.status === 'proposed' ? 'proposal' : 'reported'
  const text = [
    '[' + x.role + '] ' + verdict + ' · rev ' + x.revision + ' · ' + x.artifact,
    'Change ' + change,
    'Evidence ' + evidence + ' · observations ' + (x.observed ?? 'unknown'),
    'Blockers ' + (problems.join(' · ') || 'none reported'),
    'Next ' + next,
  ].join('\n')
  const bytes = new TextEncoder().encode(text).length
  if (bytes > 1600) throw Error('Return note exceeds 1,600 bytes')
  return { verdict, text, bytes, dispatched: false, approved: false, executed: false }
}
