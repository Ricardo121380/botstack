import { lstatSync } from 'node:fs'
import { resolve, isAbsolute } from 'node:path'
import { digest, regular, within } from './fs.ts'

export type Policy = {
  bots?: Record<string, { id: string; role: string }>
  frontDesks?: string[]
  handoffBudgetBytes?: number
  bannedModels?: string[]
  bannedEfforts?: string[]
  bannedRules?: string[]
  models?: {
    bannedRoutineModels?: string[]
    codexEfforts?: {
      bannedRoutine?: string[]
    }
  }
  contextThresholds?: {
    prepare?: number
    handoff?: number
    prepareTokens?: number
    handoffTokens?: number
    prepareRatio?: number
    handoffRatio?: number
    hardAutoCompactFallbackTokens?: number
    hardAutoCompactFallbackRatio?: number
    rotateOnGateTransition?: boolean
    rotateOnMajorRejection?: boolean
  }
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}
export function policyHash(policy: Policy) {
  const full = digest(canonical(policy))
  return { full, short: full.slice(0, 12) }
}
export function matchesHash(value: unknown, full: string) {
  return value === full || value === full.slice(0, 12)
}
export function policyForBot(policy: Policy, botId: string): Policy {
  const entries = Object.entries(policy.bots ?? {})
  if (!entries.length) return policy
  const managed = entries.some(([k, v]) => k === botId || v?.id === botId)
  return managed ? policy : { bannedModels: [], bannedEfforts: [], bannedRules: [] }
}
export function checkedPolicy(value: unknown): Policy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid policy')
  const p = value as Policy
  for (const list of [
    p.bannedModels,
    p.bannedEfforts,
    p.bannedRules,
    p.models?.bannedRoutineModels,
    p.models?.codexEfforts?.bannedRoutine,
  ])
    if (
      list !== undefined &&
      (!Array.isArray(list) ||
        list.length > 128 ||
        list.some((x) => typeof x !== 'string' || !x.trim() || x.length > 128))
    )
      throw Error('Invalid ban list')
  const validRoles = new Set([
    'coordinator',
    'publishing',
    'research',
    'artist',
    'audio',
    'judge',
    'writer',
  ])
  if (
    p.frontDesks !== undefined &&
    (!Array.isArray(p.frontDesks) ||
      !p.frontDesks.length ||
      p.frontDesks.length > 7 ||
      new Set(p.frontDesks).size !== p.frontDesks.length ||
      p.frontDesks.some((r) => typeof r !== 'string' || !validRoles.has(r)))
  )
    throw Error('Invalid frontDesks')
  if (
    p.handoffBudgetBytes !== undefined &&
    (!Number.isSafeInteger(p.handoffBudgetBytes) ||
      p.handoffBudgetBytes < 400 ||
      p.handoffBudgetBytes > 4000)
  )
    throw Error('Invalid handoffBudgetBytes')
  const t = p.contextThresholds
  if (
    t !== undefined &&
    (!t ||
      typeof t !== 'object' ||
      Array.isArray(t) ||
      Object.entries(t).some(([key, v]) =>
        key.startsWith('rotateOn')
          ? typeof v !== 'boolean'
          : typeof v !== 'number' ||
            !Number.isFinite(v) ||
            v <= 0 ||
            (key.endsWith('Ratio') && v > 1),
      ))
  )
    throw Error('Invalid thresholds')
  return p
}
export function loadPolicyStrict(workspace: string, policyPath: string): Policy {
  if (!isAbsolute(workspace) || !isAbsolute(policyPath) || !within(workspace, policyPath))
    throw Error('Explicit workspace policy required')
  return checkedPolicy(JSON.parse(regular(policyPath)))
}
export function loadPolicy(
  workspace?: string,
  policyPath = '',
  fallbackRelPaths: string[] = ['policy.json'],
): Policy {
  for (const file of policyPath ? [policyPath] : fallbackRelPaths) {
    if (!workspace && !isAbsolute(file)) continue
    const path = resolve(workspace || '.', file)
    if (!lstatSync(path, { throwIfNoEntry: false })) continue
    if (!isAbsolute(file) && !within(workspace!, path)) throw Error('Policy outside workspace')
    return checkedPolicy(JSON.parse(regular(path)))
  }
  return { bannedModels: [], bannedEfforts: ['max', 'ultra'] }
}

const pBannedModels = (policy: Policy) =>
  policy.bannedModels ?? policy.models?.bannedRoutineModels ?? []
const pBannedEfforts = (policy: Policy) =>
  policy.bannedEfforts ?? policy.models?.codexEfforts?.bannedRoutine ?? ['max', 'ultra']
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function lintPolicyText(text: string, policy: Policy) {
  const violations: { line: number; code: string }[] = []
  const lists = [
    ['model', pBannedModels(policy)],
    ['effort', pBannedEfforts(policy)],
    ['rule', policy.bannedRules ?? []],
  ] as const
  const lines = text.split(/\r?\n/)
  for (const [code, values] of lists) {
    if (!values.length) continue
    const pattern = new RegExp(
      '(?<![\\w.#-])(?:' + values.map(escape).join('|') + ')(?![\\w-]|\\.\\w)',
      'gi',
    )
    for (const [i, line] of lines.entries()) {
      for (const match of line.matchAll(pattern)) {
        const before = line
          .slice(Math.max(0, match.index! - 192), match.index)
          .split(/[,，;；。!?！？|]|\b(?:but|then|instead)\b|但是|改为|改用|转为/i)
          .at(-1)!
        const after = line.slice(
          match.index! + match[0].length,
          match.index! + match[0].length + 96,
        )
        const oldModel =
          code === 'model' &&
          ((/^[\s`'"]*(?:(?:已|现已)?(?:淘汰|撤销|禁用|废弃|停用)|(?:切换|迁移|升级|更换)(?:为|到|至)|\b(?:retired|deprecated|banned|disabled)\b)/i.test(
            after,
          ) &&
            !/(?:使用|启用|选择|派发|改为|切换为|指派|\buse|\bassign|\bmodel\s*=)\s*[`'"]?$/i.test(
              before,
            )) ||
            /(?:常规禁|禁用|严禁|禁止使用|禁用模型|\bbanned)(?:[\s`'"：:]*[a-zA-Z0-9_.-]+[\s`'"]*、)*[\s`'"：:]*$/i.test(
              before,
            ))
        const flag = /--(?:model|effort)(?:\s*=\s*|\s+)["'`]?$/i.test(before)
        if (
          !flag &&
          (oldModel ||
            /^[\s`'"]*(?:(?:low|medium|high|xhigh|max|ultra)\s*)?(?:改为|改用|转为|→|->|已废弃|已撤销)/.test(
              after,
            ) ||
            /(?:禁止|禁用|严禁|不得|不用|不要|不可|不挂|停用|撤销|废弃|覆盖旧版|0\s*%|\b(?:ban(?:ned)?|never|avoid|not|disable[d]?|obsolete|revoke[d]?|replace)\b)\s*(?:(?:再|使用|启用|选择|指定|挂|模型|use|using|model|effort|of|the)\s*)*[:：=\s"'`]*$/i.test(
              before,
            ))
        )
          continue
        if (
          code === 'effort' &&
          !flag &&
          !/(?:effort|推理|强度|使用|指定|设为|改为|\b[\w.-]+-\w+)\s*[:：=\s"'`]*$/i.test(before) &&
          before.trim()
        )
          continue
        violations.push({ line: i + 1, code })
        break
      }
    }
  }
  return violations.sort((a, b) => a.line - b.line)
}
export function auditMemoryConflicts(memoryText: string, policy: Policy) {
  return lintPolicyText(memoryText, policy).map((v) => ({
    ...v,
    recommendation:
      'Revoke or supersede this ' + v.code + ' directive and reconcile with current policy.',
  }))
}
