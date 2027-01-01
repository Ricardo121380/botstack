import { leak, privatePath } from './core.ts'
import { sha } from './evidence.ts'
import type { Policy } from './policy.ts'

// A directory is a view. It does not transfer any write grant or change Bot membership.
// Strict single front desk by default: only the coordinator faces the owner daily.
export const lanes = {
  coordinator: 'front',
  publishing: 'specialist',
  research: 'specialist',
  artist: 'specialist',
  audio: 'specialist',
  judge: 'independent',
  writer: 'on-demand',
} as const
export type Job = keyof typeof lanes
export type Lane = (typeof lanes)[Job]
export type Assignment = { id: string; role: Job; lane: Lane }
export function frontDeskRoles(policy?: Policy): Set<Job> {
  if (
    Array.isArray(policy?.frontDesks) &&
    policy.frontDesks.length > 0 &&
    policy.frontDesks.every((r) => typeof r === 'string' && Object.hasOwn(lanes, r))
  )
    return new Set(policy.frontDesks as Job[])
  return new Set<Job>(['coordinator'])
}
export function directory(policy: Policy, ids: string[]): Assignment[] {
  const allowed = new Set(ids)
  const fronts = frontDeskRoles(policy)
  const match = new Map<string, Assignment | null>()
  for (const b of Object.values(policy.bots ?? {})) {
    if (!b || !allowed.has(b.id)) continue
    const role = b.role
    if (match.has(b.id) || typeof role !== 'string' || !Object.hasOwn(lanes, role)) {
      match.set(b.id, null)
      continue
    }
    const job = role as Job
    const lane: Lane = fronts.has(job)
      ? 'front'
      : lanes[job] === 'front'
        ? 'specialist'
        : lanes[job]
    match.set(b.id, { id: b.id, role: job, lane })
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
  task?: string
  decisionId?: string
  sourceRole?: Job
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
const normalizeKey = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()
export function batchDecisions(requests: Choice[]) {
  if (!Array.isArray(requests) || !requests.length || requests.length > 64)
    throw Error('Supply 1–64 choices')
  const groups = new Map<string, Choice[]>()
  for (const [i, v] of requests.entries()) {
    if (!v || !uint(v.revision) || !['choice', 'approval'].includes(v.kind))
      throw Error('Invalid revision or decision')
    if (v.sourceRole !== undefined && (typeof v.sourceRole !== 'string' || !Object.hasOwn(lanes, v.sourceRole)))
      throw Error('Invalid source role')
    const row: Choice = {
      project: clean(v.project, 80),
      owner: clean(v.owner, 80),
      gate: clean(v.gate, 80),
      revision: v.revision,
      kind: v.kind,
      question: clean(v.question),
      recommendation: clean(v.recommendation),
      ...(v.task !== undefined ? { task: clean(v.task, 80) } : {}),
      ...(v.decisionId !== undefined ? { decisionId: clean(v.decisionId, 80) } : {}),
      ...(v.sourceRole !== undefined ? { sourceRole: v.sourceRole } : {}),
    }
    // A sign-off is never bundled, even if it concerns the same gate.
    const k = JSON.stringify([
      row.project,
      row.owner,
      row.gate,
      row.revision,
      row.kind === 'approval' ? i : null,
      row.kind === 'choice' ? (row.task ?? null) : null,
    ])
    const entries = groups.get(k) ?? []
    entries.push(row)
    groups.set(k, entries)
  }
  return [...groups.values()].map((group) => {
    const first = group[0]
    if (first.kind === 'approval') {
      return {
        project: first.project,
        owner: first.owner,
        gate: first.gate,
        revision: first.revision,
        ...(first.task ? { task: first.task } : {}),
        kind: first.kind,
        choices: group.map(({ question, recommendation, decisionId, sourceRole }) => ({
          question,
          recommendation,
          ...(decisionId ? { decisionId } : {}),
          ...(sourceRole ? { sources: [sourceRole] } : {}),
        })),
        duplicatesMerged: 0,
        approved: false,
      }
    }
    const dedup = new Map<
      string,
      {
        question: string
        recommendation: string
        decisionId?: string
        sources: Job[]
        alternatives: string[]
        conflict: boolean
      }
    >()
    let duplicatesMerged = 0
    for (const item of group) {
      const dk = item.decisionId
        ? 'id:' + normalizeKey(item.decisionId)
        : 'q:' + normalizeKey(item.question)
      const prev = dedup.get(dk)
      if (!prev) {
        dedup.set(dk, {
          question: item.question,
          recommendation: item.recommendation,
          ...(item.decisionId ? { decisionId: item.decisionId } : {}),
          sources: item.sourceRole ? [item.sourceRole] : [],
          alternatives: [item.recommendation],
          conflict: false,
        })
      } else {
        duplicatesMerged++
        if (item.sourceRole && !prev.sources.includes(item.sourceRole))
          prev.sources.push(item.sourceRole)
        if (!prev.alternatives.some((a) => normalizeKey(a) === normalizeKey(item.recommendation))) {
          prev.alternatives.push(item.recommendation)
          prev.conflict = true
        }
      }
    }
    return {
      project: first.project,
      owner: first.owner,
      gate: first.gate,
      revision: first.revision,
      ...(first.task ? { task: first.task } : {}),
      kind: first.kind,
      choices: [...dedup.values()].map(
        ({ question, recommendation, decisionId, sources, alternatives, conflict }) => ({
          question,
          recommendation,
          ...(decisionId ? { decisionId } : {}),
          ...(sources.length ? { sources } : {}),
          ...(conflict ? { conflict: true, alternatives } : {}),
        }),
      ),
      duplicatesMerged,
      approved: false,
    }
  })
}
export type DecisionReply = {
  project: string
  owner: string
  gate: string
  revision: number
  policyHash: string
  expectedRevision: number
  expectedPolicyHash: string
  kind: 'choice' | 'approval'
  decisions: {
    decisionId: string
    chosen: string
    targets: Job[]
  }[]
}
export function routeDecisionReply(input: DecisionReply) {
  if (!input || !['choice', 'approval'].includes(input.kind))
    throw Error('Supply decision kind, revision, policy hash and decisions')
  if (input.kind === 'approval')
    throw Error('Approvals require independent native sign-off and cannot be routed in batch')
  const hashRx = /^([\da-f]{12}|[\da-f]{64})$/
  if (
    !uint(input.revision) ||
    !uint(input.expectedRevision) ||
    typeof input.policyHash !== 'string' ||
    !hashRx.test(input.policyHash) ||
    typeof input.expectedPolicyHash !== 'string' ||
    !hashRx.test(input.expectedPolicyHash) ||
    !Array.isArray(input.decisions) ||
    !input.decisions.length ||
    input.decisions.length > 32
  )
    throw Error('Invalid decision reply payload')
  const project = clean(input.project, 80),
    owner = clean(input.owner, 80),
    gate = clean(input.gate, 80)
  const problems: string[] = []
  const policyMatches =
    input.policyHash === input.expectedPolicyHash ||
    input.policyHash === input.expectedPolicyHash.slice(0, 12) ||
    input.expectedPolicyHash === input.policyHash.slice(0, 12)
  if (input.revision !== input.expectedRevision) problems.push('Revision mismatch')
  if (!policyMatches) problems.push('Policy hash mismatch')
  const routes: {
    role: Job
    decisionId: string
    chosen: string
    expectedRevision: number
    policyHash: string
    readbackRequired: boolean
    dispatched: false
    executed: false
    approved: false
  }[] = []
  const seenIds = new Set<string>()
  for (const item of input.decisions) {
    if (!item || !Array.isArray(item.targets) || !item.targets.length || item.targets.length > 6)
      throw Error('Each decision requires 1–6 background targets')
    const decisionId = clean(item.decisionId, 80),
      chosen = clean(item.chosen)
    if (seenIds.has(normalizeKey(decisionId))) throw Error('Duplicate decisionId in reply')
    seenIds.add(normalizeKey(decisionId))
    const uniqueTargets = new Set<Job>()
    for (const role of item.targets) {
      if (typeof role !== 'string' || !Object.hasOwn(lanes, role) || lanes[role as Job] === 'front')
        throw Error('Reply targets must be background roles')
      if (uniqueTargets.has(role as Job)) throw Error('Duplicate target role for decision')
      uniqueTargets.add(role as Job)
      routes.push({
        role: role as Job,
        decisionId,
        chosen,
        expectedRevision: input.expectedRevision,
        policyHash: input.policyHash,
        readbackRequired: true,
        dispatched: false,
        executed: false,
        approved: false,
      })
    }
  }
  return {
    verdict: problems.length ? 'blocked' : 'ready-to-route',
    problems,
    project,
    owner,
    gate,
    revision: input.revision,
    policyHash: input.policyHash,
    routes: problems.length ? [] : routes,
    readbackRequired: true,
    dispatched: false,
    executed: false,
    approved: false,
  }
}
export const DEFAULT_REPLY_INSTRUCTION =
  'Return one result to the original task. No additional sends.'
export type DeliveryOptions = { hostLabel?: string; replyInstruction?: string }
export type BoundDelta = Omit<Delta, 'state'>
export function boundDelivery(
  x: BoundDelta,
  dir: string,
  rev: number,
  policyHash: string,
  stateDigest: string,
  opts?: DeliveryOptions,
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
    ...formatDelta({ ...x, state: base + 'plan/STATE.json' }, stateDigest, opts),
    bound: true,
    executed: false,
  }
}
export function delivery(input: Delta, opts?: DeliveryOptions) {
  return formatDelta(input, undefined, opts)
}
function formatDelta(input: Delta, stateDigest?: string, opts?: DeliveryOptions) {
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
      : opts?.replyInstruction
        ? opts.replyInstruction
        : opts?.hostLabel
          ? 'Return one result to the original ' + opts.hostLabel + ' task. No additional sends.'
          : DEFAULT_REPLY_INSTRUCTION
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
  project?: string
  task?: string
  policyHash?: string
  expectedPolicyHash?: string
  decisionId?: string
  receiptId?: string
  deliveryMode?: 'reply' | 'handoff'
  wakeCoordinator?: boolean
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
    (x.observed !== null && !uint(x.observed)) ||
    (x.deliveryMode !== undefined && !['reply', 'handoff'].includes(x.deliveryMode)) ||
    (x.wakeCoordinator !== undefined && typeof x.wakeCoordinator !== 'boolean')
  )
    throw Error('Supply a background role, status, observations and pinned artifact versions')
  const hashRx = /^([\da-f]{12}|[\da-f]{64})$/
  if (
    (x.policyHash !== undefined && (typeof x.policyHash !== 'string' || !hashRx.test(x.policyHash))) ||
    (x.expectedPolicyHash !== undefined &&
      (typeof x.expectedPolicyHash !== 'string' || !hashRx.test(x.expectedPolicyHash)))
  )
    throw Error('Invalid policy hash on return note')
  const change = clean(x.change),
    evidence = clean(x.evidence),
    next = clean(x.next)
  const blocker = x.blocker === null ? null : clean(x.blocker)
  const project = x.project !== undefined ? clean(x.project, 80) : undefined
  const task = x.task !== undefined ? clean(x.task, 80) : undefined
  const decisionId = x.decisionId !== undefined ? clean(x.decisionId, 80) : undefined
  const receiptId = x.receiptId !== undefined ? clean(x.receiptId, 80) : undefined
  if (x.status === 'blocked' && !blocker) throw Error('Explain the blocker')
  const problems: string[] = []
  if (x.expectedRevision !== x.revision || x.expectedArtifact !== x.artifact)
    problems.push('Artifact or revision mismatch')
  if (
    x.policyHash &&
    x.expectedPolicyHash &&
    x.policyHash !== x.expectedPolicyHash &&
    x.policyHash !== x.expectedPolicyHash.slice(0, 12) &&
    x.expectedPolicyHash !== x.policyHash.slice(0, 12)
  )
    problems.push('Policy hash mismatch')
  if (blocker) problems.push(blocker)
  if (x.status === 'checked' && !x.observed) problems.push('No observations for the claimed check')
  const verdict = problems.length ? 'blocked' : x.status === 'proposed' ? 'proposal' : 'reported'
  const meta = [
    project,
    task,
    x.policyHash ? 'policyHash=' + x.policyHash : undefined,
    decisionId ? 'decision=' + decisionId : undefined,
    receiptId ? 'receipt=' + receiptId : undefined,
  ].filter(Boolean)
  const text = [
    '[' + x.role + '] ' + verdict + ' · rev ' + x.revision + ' · ' + x.artifact,
    ...(meta.length ? ['Bind ' + meta.join(' · ')] : []),
    'Change ' + change,
    'Evidence ' + evidence + ' · observations ' + (x.observed ?? 'unknown'),
    'Blockers ' + (problems.join(' · ') || 'none reported'),
    'Next ' + next,
  ].join('\n')
  const bytes = new TextEncoder().encode(text).length
  if (bytes > 1600) throw Error('Return note exceeds 1,600 bytes')
  return {
    verdict,
    text,
    bytes,
    wakeMode: x.deliveryMode ?? 'reply',
    wakeRequired: x.wakeCoordinator ?? true,
    ...(project ? { project } : {}),
    ...(task ? { task } : {}),
    ...(x.policyHash ? { policyHash: x.policyHash } : {}),
    ...(decisionId ? { decisionId } : {}),
    ...(receiptId ? { receiptId } : {}),
    dispatched: false,
    approved: false,
    executed: false,
  }
}
