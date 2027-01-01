import { lstatSync, opendirSync, realpathSync } from 'node:fs'
import { join, resolve, relative, sep, isAbsolute, dirname, basename } from 'node:path'
import { digest, regular, within } from './fs.ts'
import { replayHistory } from './history-replay.ts'
import { leak, privatePath } from './core.ts'
import { canonical, lintPolicyText, matchesHash, policyHash, type Policy } from './policy.ts'

export type Episode = Record<string, unknown> & {
  rev: number
  policyHash: string
  activeDecisions?: unknown
}
type View = 'compact' | 'full' | 'blind'
const tips = {
  WORKSPACE: 'Select the configured workspace before reading a project.',
  OUTSIDE_WORKSPACE:
    'Use a project under the configured workspace. Check the MCP launch directory.',
  PROJECT_MISSING: 'Use the project directory relative to the configured workspace.',
  PLAN_MISSING: 'Use the parent of the plan directory.',
  STATE_MISSING: 'Wait for plan/STATE.json. An empty project has no readable state.',
  STALE: 'Refresh the state revision and policy before drafting a handoff.',
  STATE_INVALID: 'Inspect the local state format, revision and policy hash.',
  PROJECTION_MISMATCH: 'Reconcile the decision log and state before proceeding.',
  BLIND_ISOLATED: 'Historical project memory is disabled for blind review profiles.',
} as const
export class EpisodeError extends Error {
  readonly code: keyof typeof tips
  constructor(code: keyof typeof tips) {
    super(tips[code])
    this.code = code
  }
}
export function projectPath(workspace: string, dir: string) {
  let base: string
  try {
    base = realpathSync(workspace)
  } catch {
    throw new EpisodeError('WORKSPACE')
  }
  const path = resolve(workspace, dir)
  const rel = relative(resolve(workspace), path)
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
    throw new EpisodeError('OUTSIDE_WORKSPACE')
  let current = base
  for (const part of rel.split(sep).filter(Boolean)) {
    current = join(current, part)
    const meta = lstatSync(current, { throwIfNoEntry: false })
    if (meta?.isSymbolicLink()) throw new EpisodeError('OUTSIDE_WORKSPACE')
    if (!meta?.isDirectory()) throw new EpisodeError('PROJECT_MISSING')
  }
  if (current !== base && !within(base, current)) throw new EpisodeError('OUTSIDE_WORKSPACE')
  return current
}
// A user-selected registered local workspace. Never take this path from panel input.
export function registeredPolicyRoot(
  file: string,
  list: { path: string; hostId?: string | null }[],
  opts?: { workspace?: string; policyPath?: string; nestedPolicySuffix?: string },
) {
  if (!file || !isAbsolute(file) || basename(file) !== 'policy.json') return
  let root: string
  if (opts && ('workspace' in opts || 'policyPath' in opts)) {
    if (!opts.workspace || !isAbsolute(opts.workspace) || file !== opts.policyPath) return
    root = opts.workspace
  } else {
    const suffix = opts?.nestedPolicySuffix?.replaceAll('\\', '/')
    if (suffix && file.replaceAll('\\', '/').endsWith(suffix)) {
      root = file.slice(0, -suffix.length) || dirname(file)
    } else {
      root = dirname(file)
    }
  }
  if (root === dirname(root)) return
  const matches = list.filter((x) => (!x.hostId || x.hostId === 'local') && x.path === root)
  if (matches.length !== 1) return
  try {
    if (
      realpathSync(root) !== root ||
      realpathSync(file) !== file ||
      !lstatSync(file).isFile() ||
      !within(root, file)
    )
      return
    return root
  } catch {
    return
  }
}
export function discoverEpisodes(workspace: string) {
  const found: string[] = [],
    queue = [{ path: workspace, depth: 0 }]
  let budget = 5000
  while (queue.length && budget > 0 && found.length < 32) {
    const { path, depth } = queue.shift()!
    try {
      if (
        lstatSync(join(path, 'plan'), { throwIfNoEntry: false })?.isDirectory() &&
        lstatSync(join(path, 'plan', 'STATE.json'), { throwIfNoEntry: false })?.isFile()
      )
        found.push(relative(workspace, path) || '.')
      if (depth >= 5) continue
      const dir = opendirSync(path)
      try {
        while (budget-- > 0 && queue.length < 1000) {
          const e = dir.readSync()
          if (!e) break
          if (
            e.isDirectory() &&
            !e.name.startsWith('.') &&
            !['node_modules', 'backups', 'tmp', 'plan'].includes(e.name)
          )
            queue.push({ path: join(path, e.name), depth: depth + 1 })
        }
      } finally {
        dir.closeSync()
      }
    } catch {}
  }
  return found.sort()
}
export function sanitized(value: unknown): unknown {
  if (typeof value === 'string')
    return leak.test(value) || privatePath.test(value) ? '[redacted]' : value
  if (Array.isArray(value)) return value.map(sanitized)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !leak.test(key) &&
            !privatePath.test(key) &&
            !/(?:password|secret|api[_-]?key|access[_-]?token|credential)/i.test(key),
        )
        .map(([k, v]) => [k, sanitized(v)]),
    )
  return value
}
export function episodeState(value: unknown): Episode {
  const s = value as Episode
  if (
    !s ||
    !Number.isSafeInteger(s.rev) ||
    s.rev < 0 ||
    typeof s.policyHash !== 'string' ||
    !s.policyHash.trim()
  )
    throw Error('Invalid episode')
  return s
}
export type DecisionEntry = Record<string, unknown> & {
  decisionId: string
  rawOwnerQuote?: string
  derivedRule?: string
  doNotRepeat?: string[]
}
export function decisions(s: Episode): DecisionEntry[] {
  const d = s.activeDecisions ?? []
  return Array.isArray(d)
    ? d.map((x) => {
        if (typeof x === 'string') return { decisionId: x }
        const rec = x as Record<string, unknown>
        return { ...rec, decisionId: String(rec.decisionId ?? rec.id ?? '') }
      })
    : Object.entries(d).map(([decisionId, v]) => ({
        ...(v as Record<string, unknown>),
        decisionId,
      }))
}
function projection(s: Episode, md: string, active: Map<string, Record<string, unknown>>) {
  const seen = new Map<string, string>(),
    revoked = new Set<string>()
  let rev = 0,
    hash = ''
  const blocks = [...md.matchAll(/^```json\s*<!--\s*episode-event\s*-->\s*\n([\s\S]*?)^```\s*$/gm)]
  if (blocks.length !== (md.match(/<!--\s*episode-event\s*-->/g) ?? []).length) return false
  for (const e of replayHistory(blocks.map((block) => JSON.parse(block[1])))) {
    if (typeof e.eventId !== 'string' || !e.eventId || typeof e.kind !== 'string') return false
    const content = canonical(e)
    if (seen.has(e.eventId)) {
      if (seen.get(e.eventId) !== content) return false
      continue
    }
    seen.set(e.eventId, content)
    if (e.rev !== rev + 1 || (e.expectedRev !== undefined && e.expectedRev !== rev)) return false
    rev = e.rev
    if (e.policyHash) hash = e.policyHash
    const removes = Array.isArray(e.supersedes)
      ? [...e.supersedes]
      : e.supersedes
        ? [e.supersedes]
        : []
    if (/revok|revocation/i.test(e.kind)) removes.push(e.decisionId)
    else if (e.decisionId) {
      if (active.has(e.decisionId) || revoked.has(e.decisionId)) return false
      active.set(e.decisionId, e)
    }
    for (const id of removes) {
      active.delete(id)
      revoked.add(id)
    }
  }
  const entries = decisions(s)
  return (
    rev === s.rev &&
    (!hash || hash === s.policyHash) &&
    entries.length === active.size &&
    new Set(entries.map((d) => d.decisionId)).size === active.size &&
    entries.every((d) => {
      const event = active.get(d.decisionId)
      return (
        event &&
        ['rawOwnerQuote', 'derivedRule', 'doNotRepeat'].every(
          (k) => !(k in d) || canonical(event[k]) === canonical(d[k]),
        )
      )
    }) &&
    (!s.revokedDecisionIds ||
      canonical([...(s.revokedDecisionIds as string[])].sort()) === canonical([...revoked].sort()))
  )
}
// Only review metadata and simple public artifact references cross the blind boundary.
// Never recursively forward arbitrary keys, event text, decision notes or author metadata.
function blind(s: Episode) {
  const out: Record<string, unknown> = {}
  const visible = (v: unknown) =>
    typeof v === 'string' &&
    /^[\p{L}\p{N}_. -]{1,100}$/u.test(v) &&
    !/gate\.md|author|internal|private|^owner$|^source$|^src$/i.test(v)
  for (const k of [
    'schemaVersion',
    'episode',
    'series',
    'version',
    'currentGate',
    'currentRound',
    'rev',
    'policyHash',
  ])
    if (typeof s[k] === 'number' || visible(s[k])) out[k] = s[k]
  const artifacts = s.latestArtifacts
  out.latestArtifacts = (
    Array.isArray(artifacts)
      ? artifacts
      : Object.entries(artifacts ?? {})
          .filter(([k]) => !/author|internal|source|src|gate|private|owner/i.test(k))
          .map(([, v]) => v)
  )
    .map((a) => (typeof a === 'string' ? a : a?.path))
    .filter(
      (p) =>
        typeof p === 'string' &&
        /\.(?:mp4|m4v|mov|webm|mkv|png|jpe?g|webp|gif|wav|mp3|m4a|ogg|flac)$/i.test(p) &&
        p.split('/').every((part: string) => visible(part) && !/^\.{1,2}$|src$/i.test(part)),
    )
  return out
}
export function readEpisode(
  projectDir: string,
  view: View = 'compact',
  currentPolicyHash?: string,
) {
  const plan = join(projectDir, 'plan')
  if (!lstatSync(plan, { throwIfNoEntry: false })?.isDirectory())
    throw new EpisodeError('PLAN_MISSING')
  const stateFile = join(plan, 'STATE.json')
  if (!lstatSync(stateFile, { throwIfNoEntry: false })?.isFile())
    throw new EpisodeError('STATE_MISSING')
  let s: Episode
  try {
    s = episodeState(JSON.parse(regular(stateFile)))
  } catch {
    throw new EpisodeError('STATE_INVALID')
  }
  const active = new Map<string, Record<string, unknown>>()
  let consistent = false
  try {
    consistent = projection(s, regular(join(plan, 'DECISIONS.md')), active)
  } catch {}
  const policyStale =
    s.policyStale === true ||
    (typeof s.recordedPolicyHash === 'string' &&
      !!s.recordedPolicyHash &&
      !matchesHash(s.recordedPolicyHash, s.policyHash))
      ? true
      : currentPolicyHash
        ? !(
            matchesHash(s.policyHash, currentPolicyHash) ||
            matchesHash(currentPolicyHash, s.policyHash)
          )
        : null
  const compact = Object.fromEntries(
    [
      'schemaVersion',
      'episode',
      'series',
      'version',
      'currentGate',
      'currentRound',
      'rev',
      'policyHash',
      'recordedPolicyHash',
      'policyStale',
      'activeDecisions',
      'revokedDecisionIds',
      'doNotRepeat',
      'lockedAssetHashes',
      'latestArtifacts',
      'pendingGate',
      'nextAction',
    ]
      .filter((k) => k in s)
      .map((k) => [k, s[k]]),
  )
  if (consistent && view === 'compact') {
    compact.activeDecisions = decisions(s).map((d) => {
      const e = active.get(d.decisionId)!
      return {
        ...d,
        rawOwnerQuote: e.rawOwnerQuote,
        derivedRule: e.derivedRule,
        doNotRepeat: e.doNotRepeat,
      }
    })
  }
  const state = sanitized(view === 'blind' ? blind(s) : view === 'full' ? s : compact) as Episode
  return {
    view,
    state,
    consistent,
    policyStale,
    ...(!consistent ? { issue: 'PROJECTION_MISMATCH' } : {}),
  }
}
type Dispatch = {
  prompt: string
  model?: string
  effort?: string
  role?: string
  expectedRev?: number
  policyHash?: string
  stateDigest?: string
}
export function validateDispatch(input: Dispatch, policy: Policy, state?: Episode) {
  const hash = policyHash(policy)
  const violations = lintPolicyText(input.prompt, policy)
  for (const field of ['model', 'effort'] as const)
    if (input[field]) {
      violations.push(...lintPolicyText('--' + field + ' ' + input[field], policy))
    }
  const pins = [...input.prompt.matchAll(/^[ \t]*state digest\b([^\n]*)$/gim)].map((m) =>
    m[1].trim(),
  )
  const refs = [
    ...input.prompt.matchAll(
      /^(?:[^\n]*?plan\/STATE\.json|Blind package only) · expectedRev=([^\n ]+) · policyHash=([^\n ]+)[ \t]*\r?$/gm,
    ),
  ]
  for (const [, rev, version] of refs) {
    if (!state || String(state.rev) !== rev) violations.push({ line: 0, code: 'expectedRev' })
    if (!matchesHash(version, hash.full)) violations.push({ line: 0, code: 'policyHash' })
  }
  if (refs.length && !pins.length && input.stateDigest === undefined)
    violations.push({ line: 0, code: 'stateDigest' })
  if (input.stateDigest !== undefined) pins.push(input.stateDigest)
  if (pins.length) {
    const expected = state && digest(canonical(state))
    if (!expected || pins.some((p) => p !== expected))
      violations.push({ line: 0, code: 'stateDigest' })
  }
  if (input.expectedRev !== undefined && input.expectedRev !== state?.rev)
    violations.push({ line: 0, code: 'expectedRev' })
  if (
    state?.policyStale === true ||
    (!!state?.recordedPolicyHash && !matchesHash(state.recordedPolicyHash, hash.full)) ||
    [input.policyHash, state?.policyHash].some((v) => v !== undefined && !matchesHash(v, hash.full))
  )
    violations.push({ line: 0, code: 'policyHash' })
  return { ok: !violations.length, policyHash: hash.short, violations }
}
