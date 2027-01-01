import { lstatSync } from 'node:fs'
import { contractFor, prefix } from '@botstack/core/workflow'
import { brief } from '@botstack/core/brief'
import { digest } from '@botstack/core/fs'
import { leak, limit } from '@botstack/core/core'
import { lintPolicyText, policyHash, type Policy } from '@botstack/core/policy'
export const defaults = {
  policyPath: '',
  policyGuard: true,
  handoffGuard: true,
  mediaGuard: true,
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
function tokenizeShell(cmd: string): string[][] {
  const segments: string[][] = []
  let cur: string[] = []
  let tok = ''
  let hasTok = false
  let quote: "'" | '"' | '' = ''
  const pushTok = () => {
    if (hasTok) {
      cur.push(tok)
      tok = ''
      hasTok = false
    }
  }
  const pushSeg = () => {
    pushTok()
    if (cur.length) {
      segments.push(cur)
      cur = []
    }
  }
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i]
    if (quote === "'") {
      if (ch === "'") quote = ''
      else tok += ch
      continue
    }
    if (quote === '"') {
      if (ch === '"') quote = ''
      else if (ch === '\\' && i + 1 < cmd.length && '"\\$`\n'.includes(cmd[i + 1])) {
        tok += cmd[++i]
      } else tok += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      hasTok = true
      continue
    }
    if (ch === '\\' && i + 1 < cmd.length) {
      tok += cmd[++i]
      hasTok = true
      continue
    }
    if (ch === '\n' || ch === ';' || ch === '|') {
      if (ch === '|' && cmd[i + 1] === '|') i++
      pushSeg()
      continue
    }
    if (ch === '&' && cmd[i + 1] === '&') {
      i++
      pushSeg()
      continue
    }
    if (/\s/.test(ch)) {
      pushTok()
      continue
    }
    tok += ch
    hasTok = true
  }
  pushSeg()
  return segments
}
export type DispatchFlag = '--prompt' | '--body' | '--spec' | '--spec-file' | '--body-file'
export function regularFileBytes(file: string): number | undefined {
  if (!file || /[\u0000\r\n]/.test(file)) return undefined
  try {
    const st = lstatSync(file)
    return st.isFile() && !st.isSymbolicLink() ? st.size : undefined
  } catch {
    return undefined
  }
}
export function inspectInlineDispatch(
  cmd: string,
  fileBytes?: (file: string) => number | undefined,
):
  | { kind: 'launch' | 'orchestration'; flag: DispatchFlag; bytes: number }
  | undefined {
  let best:
    | { kind: 'launch' | 'orchestration'; flag: DispatchFlag; bytes: number }
    | undefined
  for (const seg of tokenizeShell(cmd)) {
    let i = 0
    while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
    if (i + 2 >= seg.length) continue
    const bin = (seg[i].split(/[\\/]/).at(-1) ?? '').toLowerCase()
    if (
      !/^(?:orca(?:\.exe)?|orca-dev|orca-ide|\$(?:\{)?(?:orca|orca_cli_command)(?:\})?)$/.test(bin)
    )
      continue
    const sub = seg[i + 1],
      act = seg[i + 2]
    let kind: 'launch' | 'orchestration' | undefined
    if (
      sub === 'orchestration' &&
      ['send', 'reply', 'handoff', 'task-create', 'task-update', 'dispatch'].includes(act)
    )
      kind = 'orchestration'
    else if ((sub === 'agent' && act === 'launch') || (sub === 'worktree' && act === 'create'))
      kind = 'launch'
    if (!kind) continue
    for (let j = i + 3; j < seg.length; j++) {
      const arg = seg[j]
      let flag: DispatchFlag | undefined
      let val: string | undefined
      if (
        arg === '--prompt' ||
        arg === '--body' ||
        arg === '--spec' ||
        arg === '--spec-file' ||
        arg === '--body-file'
      ) {
        flag = arg
        if (j + 1 < seg.length) val = seg[++j]
      } else {
        for (const f of ['--prompt', '--body', '--spec', '--spec-file', '--body-file'] as const) {
          if (arg.startsWith(f + '=')) {
            flag = f
            val = arg.slice(f.length + 1)
            break
          }
        }
      }
      if (!flag || val === undefined) continue
      const isFileFlag = flag === '--spec-file' || flag === '--body-file'
      const bytes = isFileFlag ? fileBytes?.(val) : Buffer.byteLength(val)
      if (typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0) {
        if (!best || bytes > best.bytes) best = { kind, flag, bytes }
      }
    }
  }
  return best
}
const EXEMPT_MEDIA_RE =
  /(?:publish\/[^\s'"]*\/(?:candidates|covers)\/|cover_(?:4x3|16x9|3x4)_|assets\/brand\/|[\\/]library[\\/])/i
const DIRECT_IMAGE_TOOL_RE = /(?:view_image|read_file|view_file)/i
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp)$/i
export function inspectMediaBloat(
  tool: string,
  cmd: string,
  path: string,
): { kind: 'png' | 'image'; count: number; reason?: string } | undefined {
  if (/\bALLOW_REVIEW_(?:PNG|MEDIA)=1\b/.test(cmd)) return undefined
  if (DIRECT_IMAGE_TOOL_RE.test(tool) && path && IMAGE_EXT_RE.test(path)) {
    if (/\.png$/i.test(path) && !EXEMPT_MEDIA_RE.test(path)) {
      return {
        kind: 'png',
        count: 1,
        reason:
          'Lossless review PNG in tool input. Pack to compressed JPEG (<=1600px) before viewing.',
      }
    }
    return { kind: 'image', count: 1 }
  }
  if (/bash|shell|exec|terminal/i.test(tool) && cmd) {
    if (/make_review_img\.py/.test(cmd)) return undefined
    const hasView =
      /\bview_image\s*\(|data:image\/|\bimage\s*\(\s*(?:await\s+)?tools\.view_image|\bimage\s*\(\s*['"]data:image\//i.test(
        cmd,
      )
    if (!hasView) return undefined
    const directCalls = (
      cmd.match(/\bview_image\s*\(|data:image\/(?:png|jpe?g|webp)/gi) ?? []
    ).length
    let loopCount = 0
    for (const m of cmd.matchAll(
      /\[\s*(?:['"][^'"]+['"]|\d+)(?:\s*,\s*(?:['"][^'"]+['"]|\d+)){2,}\s*\]/g,
    )) {
      loopCount += m[0].split(',').length
    }
    const count = Math.max(1, directCalls, loopCount)
    const hasPng =
      /data:image\/png/i.test(cmd) ||
      (/(?:\bview_image\s*\(|\bimage\s*\()/.test(cmd) &&
        /\.png\b/i.test(cmd) &&
        !EXEMPT_MEDIA_RE.test(cmd))
    if (hasPng) {
      return {
        kind: 'png',
        count,
        reason:
          'Lossless review PNG inlined via exec/view_image. Pack to compressed JPEG (<=1600px) before viewing.',
      }
    }
    return { kind: 'image', count }
  }
  return undefined
}
export function promptDecision(prompt: string, kind: string, s: Settings, policy: Policy = {}) {
  const automatic = ['launch', 'orchestration'].includes(kind) && !!prompt.trim()
  const policyConflict =
    automatic && s.policyGuard && lintPolicyText(prompt, policy).length
      ? 'Model or effort conflicts with policy'
      : undefined
  const budget = policy.handoffBudgetBytes ?? 1600
  const guardKind = ['launch', 'orchestration'].includes(kind)
  const bytes = guardKind && s.handoffGuard && prompt.trim() ? Buffer.byteLength(prompt) : 0
  const oversized =
    guardKind && s.handoffGuard && bytes > budget
      ? { bytes, limit: budget, kind: kind as 'launch' | 'orchestration' }
      : undefined
  const warning =
    policyConflict ??
    (oversized
      ? (kind === 'launch' ? 'Launch' : 'Handoff') +
        ' prompt exceeds ' +
        budget +
        ' B (' +
        bytes +
        ' B). Shorten without dropping constraints.'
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
  const recentMedia = new Map<string, { count: number; at: number }>()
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
    oversizedLaunches: 0,
    mediaWarnings: 0,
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
    policy: Policy = {},
  ): {
    deny?: string
    warning?: string
    oversized?: {
      bytes: number
      limit: number
      kind: 'launch' | 'orchestration'
      flag: DispatchFlag
    }
  } {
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
    const cmd = String(input?.command ?? input?.cmd ?? input?.input ?? '')
    const path = String(input?.file_path ?? input?.path ?? input?.filePath ?? input?.Path ?? '')
    const shell = /bash|shell|exec|terminal/i.test(e.tool)
    const budget = policy.handoffBudgetBytes ?? 1600
    const inline =
      s.handoffGuard && shell && cmd ? inspectInlineDispatch(cmd, regularFileBytes) : undefined
    let inlineWarning = ''
    let inlineOversized:
      | {
          bytes: number
          limit: number
          kind: 'launch' | 'orchestration'
          flag: DispatchFlag
        }
      | undefined
    if (inline && inline.bytes > budget) {
      stats.oversizedHandoffs++
      if (inline.kind === 'launch') stats.oversizedLaunches++
      inlineOversized = {
        bytes: inline.bytes,
        limit: budget,
        kind: inline.kind,
        flag: inline.flag,
      }
      inlineWarning =
        'Inline ' +
        inline.kind +
        ' dispatch (' +
        inline.flag +
        ') exceeds ' +
        budget +
        ' B (' +
        inline.bytes +
        ' B). Shorten without dropping constraints.'
      stats.warnings++
      stats.last = inlineWarning
      if (s.strict) problem = inlineWarning
    }
    let mediaWarning = ''
    if (s.mediaGuard) {
      const media = inspectMediaBloat(e.tool, cmd, path)
      if (media?.kind === 'png' && media.reason) {
        mediaWarning = media.reason
      } else if (media?.kind === 'image' && media.count > 0) {
        const prevM = recentMedia.get(id)
        const totalMedia =
          prevM && now - prevM.at < 10 * 60 * 1000 ? prevM.count + media.count : media.count
        recentMedia.set(id, { count: totalMedia, at: now })
        if (recentMedia.size > 256) recentMedia.delete(recentMedia.keys().next().value!)
        if (media.count >= 5 || totalMedia >= 6) {
          mediaWarning =
            'High-volume image inspection burst (' +
            totalMedia +
            ' images). Pack into a compressed JPEG contact sheet (<=1600px) or delegate bulk QA to a read-only subagent.'
        }
      }
      if (mediaWarning) {
        stats.mediaWarnings++
        stats.warnings++
        stats.last = mediaWarning
        if (s.strict && !problem) problem = mediaWarning
      }
    }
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
    const warningText = inlineWarning || mediaWarning
    if (problem) {
      if (/^(claude|claude-code)$/i.test(e.agent))
        return { deny: problem, ...(inlineOversized ? { oversized: inlineOversized } : {}) }
      stats.wouldBlock++
      stats.last = problem + ' · observe only'
      if (inlineOversized || mediaWarning)
        return { warning: stats.last, ...(inlineOversized ? { oversized: inlineOversized } : {}) }
    }
    if (warningText)
      return { warning: warningText, ...(inlineOversized ? { oversized: inlineOversized } : {}) }
    return {}
  }
  return { stats, before, verification }
}
