import { contractFor, prefix } from './workflow.ts'
import { brief } from './brief.ts'
import { digest } from './local.ts'
import { leak, limit } from './core.ts'
import { lintPolicyText, policyHash, type Policy } from './policy.ts'
export const defaults = {
  policyPath: '',
  policyGuard: true,
  handoffGuard: true,
  versionPointer: false,
  promptGuard: true,
  contract: false,
  leanAdvice: false,
  blockedText: '',
  launchTrace: false,
  toolBefore: true,
  protectVerification: true,
  toolAfter: true,
  protectTests: false,
  destructive: true,
  saveGuard: true,
  strict: false,
  loopLimit: 5,
  byteLimit: limit,
  profiles: '{}',
}
export type Settings = typeof defaults
export function promptDecision(prompt: string, kind: string, s: Settings, policy: Policy = {}) {
  const automatic = ['launch', 'orchestration'].includes(kind) && !!prompt.trim()
  const policyConflict =
    automatic && s.policyGuard && lintPolicyText(prompt, policy).length
      ? 'Model or effort conflicts with policy'
      : undefined
  const budget = policy.handoffBudgetBytes ?? 1600
  const bytes = kind === 'orchestration' && s.handoffGuard ? Buffer.byteLength(prompt) : 0
  const oversized =
    kind === 'orchestration' && s.handoffGuard && bytes > budget
      ? { bytes, limit: budget }
      : undefined
  const warning =
    policyConflict ??
    (oversized
      ? 'Handoff exceeds ' + budget + ' B (' + bytes + ' B). Shorten without dropping constraints.'
      : undefined)
  if (warning && s.strict) return { deny: warning, ...(oversized ? { oversized } : {}) }
  const clean =
    automatic && s.versionPointer
      ? prompt.replace(/^\[botstack policy=[a-f0-9]{12}\]\n/, '')
      : prompt
  const d = contractDecision(clean, kind, s)
  if (d.deny) return d
  const pointer =
    automatic && s.versionPointer ? '[botstack policy=' + policyHash(policy).short + ']\n' : ''
  return {
    ...d,
    ...(warning ? { warning } : {}),
    ...(oversized ? { oversized } : {}),
    ...(pointer ? { prompt: pointer + (d.prompt ?? clean) } : {}),
  }
}
function contractDecision(prompt: string, kind: string, s: Settings) {
  if (!s.promptGuard) return {}
  const patterns = s.blockedText
    .split('\n')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 32)
  if (patterns.length) {
    const lower = prompt.toLowerCase()
    if (patterns.some((x) => lower.includes(x))) return { deny: 'Blocked by local prompt policy' }
  }
  if (
    s.contract &&
    ['launch', 'orchestration'].includes(kind) &&
    prompt.trim() &&
    !prompt.trimStart().startsWith(prefix + ' ')
  ) {
    if (s.leanAdvice || /^\[brief\]\s/i.test(prompt)) {
      const b = brief(prompt)
      return {
        prompt: b.header + prompt,
        lean: b.mode === 'lean',
        avoided: b.standardBytes - b.bytes,
      }
    }
    return { prompt: contractFor(prompt) + prompt }
  }
  return {}
}
export function saveDecision(path: string, text: string, s: Settings) {
  if (!s.saveGuard || !/(?:^|[\\/])(?:SOUL|MEMORY|AGENTS)\.md$/i.test(path)) return {}
  if (leak.test(text)) return { deny: 'Possible credential. Remove it before saving.' }
  const seen = new Set<string>()
  const warning =
    Buffer.byteLength(text) > s.byteLimit
      ? 'Prose budget exceeded'
      : text.split(/\r?\n/).some((l) => {
            const key = l.trim().toLowerCase()
            if (key.length < 8) return false
            if (seen.has(key)) return true
            seen.add(key)
            return false
          })
        ? 'Duplicate line'
        : ''
  return s.strict && warning ? { deny: warning } : { warning }
}
export function monitor() {
  const recent = new Map<string, { key: string; count: number; at: number }>()
  const protectedTerminals = new Map<string, number>()
  function verification(id: string, active: boolean, now = Date.now()) {
    if (active) protectedTerminals.set(id, now + 30 * 60 * 1000)
    else protectedTerminals.delete(id)
    if (protectedTerminals.size > 256)
      protectedTerminals.delete(protectedTerminals.keys().next().value!)
  }
  const stats = {
    contracts: 0,
    lean: 0,
    avoided: 0,
    traces: 0,
    before: 0,
    after: 0,
    loops: 0,
    blocks: 0,
    warnings: 0,
    oversizedHandoffs: 0,
    wouldBlock: 0,
    last: '',
  }
  function before(
    e: {
      agent: string
      terminalId?: string
      workspaceId: string | null
      tool: string
      input: unknown
    },
    s: Settings,
    now = Date.now(),
  ) {
    if (!s.toolBefore) return {}
    if (e.terminalId && (protectedTerminals.get(e.terminalId) ?? 0) <= now)
      protectedTerminals.delete(e.terminalId)
    stats.before++
    const raw = JSON.stringify(e.input) ?? '',
      key = digest(e.tool + raw),
      id = e.agent + ':' + (e.terminalId || e.workspaceId || '')
    const prev = recent.get(id)
    const count = prev?.key === key && now - prev.at < 30000 ? prev.count + 1 : 1
    recent.set(id, { key, count, at: now })
    if (recent.size > 256) recent.delete(recent.keys().next().value!)
    let problem = ''
    if (count >= s.loopLimit) {
      stats.loops++
      stats.last = 'Repeated tool call'
      if (s.strict) problem = stats.last
    }
    const input = e.input as Record<string, unknown> | null
    const cmd = String(input?.command ?? '')
    const path = String(input?.file_path ?? input?.path ?? input?.filePath ?? '')
    const shell = /bash|shell|exec|terminal/i.test(e.tool)
    if (
      s.destructive &&
      shell &&
      /\b(?:rm\s+-[rf]*r[rf]*\s+\/(?:\s|$)|git\s+(?:reset\s+--hard|clean\s+-\w*f)|git\s+push\s+--force(?:\s|$))/i.test(
        cmd,
      )
    )
      problem = 'Destructive command'
    if (
      (s.protectTests ||
        (s.protectVerification && !!e.terminalId && protectedTerminals.has(e.terminalId))) &&
      (/edit|write|patch|delete/i.test(e.tool) ||
        (shell && /(?:>|sed\s+-i|rm |mv |cp |tee )/.test(cmd))) &&
      /(?:\btests?[\\/]|__tests__|[.](?:spec|test)[.])/i.test(shell ? cmd : path || raw)
    )
      problem = 'Test files are protected'
    if (problem) {
      if (/^(claude|claude-code)$/i.test(e.agent)) return { deny: problem }
      stats.wouldBlock++
      stats.last = problem + ' · observe only'
    }
    return {}
  }
  return { stats, before, verification }
}
