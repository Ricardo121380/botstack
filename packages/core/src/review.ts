import { leak, privatePath } from './core.ts'

export type CopyLimits = {
  variants: number
  lines: number
  beats: number
  forbidden: string[]
}
type Variant = { lines: string[]; beats: string[]; cue: string }
type Obligation = { owner: string; evidence: string | null; next: string }
export type ReturnRequest = { kind: 'copy'; limits: CopyLimits } | { kind: 'clearance' }
export type ReturnCheck =
  | { kind: 'copy'; limits: CopyLimits; reply: { variants: Variant[] } }
  | {
      kind: 'clearance'
      reply: {
        approver: string
        rights: Obligation
        access: Obligation & { observed?: number | null }
        decision: string
        titles: string[]
        covers: string[]
        hold: string
      }
    }

const plain = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)
function fields(x: unknown, names: string[]) {
  return plain(x) && Object.keys(x).every((k) => names.includes(k))
}
const normalized = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim()
    .toLowerCase()
const entry = (x: unknown): x is string =>
  typeof x === 'string' &&
  x.length <= 500 &&
  !!normalized(x) &&
  !/[\u0000-\u001f\u007f\u2028\u2029]/.test(x) &&
  !leak.test(normalized(x)) &&
  !privatePath.test(normalized(x))
const meaningful = (x: unknown): x is string =>
  entry(x) &&
  !/^(?:unknown|none|null|pending|todo|tbd|n\/a|-+|未定|待定|待补|无|未知|未提供|待确认|待实测|未验证|缺失|未测|未取得|未核验|暂无|0+|false|no evidence|[?？]+)$/i.test(
    normalized(x),
  )
function list(x: unknown, size: number) {
  return Array.isArray(x) && x.length === size && Array.from(x).every(entry)
}
function limits(x: CopyLimits) {
  if (
    !fields(x, ['variants', 'lines', 'beats', 'forbidden']) ||
    ![x.variants, x.lines, x.beats].every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 16) ||
    !x.variants ||
    !(x.lines + x.beats) ||
    !Array.isArray(x.forbidden) ||
    x.forbidden.length > 32 ||
    !Array.from(x.forbidden).every((s) => entry(s) && s.length <= 80)
  )
    throw Error(
      'Set 1–16 variants and 0–16 lines and actions, with at least one entry per variant. Supply up to 32 forbidden phrases.',
    )
  return x
}
function requireKind(x: ReturnRequest) {
  if (!plain(x) || (x.kind !== 'copy' && x.kind !== 'clearance'))
    throw Error('Choose copy or clearance.')
}
// Keep the checker's constraints outside the submitted reply. Never infer approval from prose.
export function returnRequest(x: ReturnRequest) {
  requireKind(x)
  let text: string
  if (x.kind === 'copy') {
    const spec = limits(x.limits)
    text = [
      'Return only a JSON object with a variants array of length ' + spec.variants + '.',
      'Each variant has lines (' +
        spec.lines +
        ' strings), beats (' +
        spec.beats +
        ' individual visible actions) and cue (one visible reason).',
      'One speaker turn or one action per entry. Do not chain actions. Preserve locked copy.',
      'Exclude these literal phrases from lines and beats ' + JSON.stringify(spec.forbidden) + '.',
    ].join(' ')
  } else {
    text = [
      'Return only JSON with approver (final decision maker), rights and access (each with owner, evidence reference or null, and next step).',
      'For access include observed, the number of completed end-to-end tests or null. Never invent evidence.',
      'Include decision, titles and covers (two options each), and hold (work allowed while waiting). Keep approval separate. No publication.',
    ].join(' ')
  }
  return {
    text,
    verdict: 'plan',
    approved: false,
    dispatched: false,
    executed: false,
    modelCalls: 0,
  }
}

export function checkReturn(x: ReturnCheck) {
  requireKind(x)
  if (!fields(x, x.kind === 'copy' ? ['kind', 'limits', 'reply'] : ['kind', 'reply']))
    throw Error('Use the documented fields for this return.')
  const problems: string[] = []
  if (x.kind === 'copy') {
    const spec = limits(x.limits)
    if (
      !fields(x.reply, ['variants']) ||
      !Array.isArray(x.reply.variants) ||
      x.reply.variants.length !== spec.variants
    )
      problems.push('Wrong number of variants or unexpected fields')
    else {
      const seen = new Set<string>()
      for (const [i, v] of x.reply.variants.entries()) {
        const row = 'Variant ' + (i + 1) + ' · '
        if (!fields(v, ['lines', 'beats', 'cue']) || !meaningful(v.cue)) {
          problems.push(row + 'missing cue or unexpected fields')
          continue
        }
        const linesOk = list(v.lines, spec.lines)
        const beatsOk = list(v.beats, spec.beats)
        if (!linesOk) problems.push(row + 'expected ' + spec.lines + ' dialogue entries')
        if (!beatsOk) problems.push(row + 'expected ' + spec.beats + ' action entries')
        if (!linesOk || !beatsOk) continue
        const entries = [...v.lines, ...v.beats].map(normalized)
        if (spec.forbidden.some((w) => entries.some((v) => v.includes(normalized(w)))))
          problems.push(row + 'forbidden wording')
        const key = JSON.stringify(entries)
        if (seen.has(key)) problems.push(row + 'duplicate copy')
        seen.add(key)
      }
    }
  } else {
    const r = x.reply
    if (!fields(r, ['approver', 'rights', 'access', 'decision', 'titles', 'covers', 'hold']))
      throw Error('Supply a clearance reply with documented fields only.')
    if (!meaningful(r.approver)) problems.push('Missing final approver')
    if (!meaningful(r.decision) || !meaningful(r.hold))
      problems.push('Missing decision or waiting limits')
    for (const key of ['titles', 'covers'] as const) {
      const options = r[key]
      if (
        !list(options, 2) ||
        !options.every(meaningful) ||
        normalized(options[0]) === normalized(options[1])
      )
        problems.push('Supply two distinct ' + key)
    }
    for (const key of ['rights', 'access'] as const) {
      const proof = r[key]
      if (
        !fields(
          proof,
          key === 'rights'
            ? ['owner', 'evidence', 'next']
            : ['owner', 'evidence', 'next', 'observed'],
        )
      ) {
        problems.push('Missing or malformed ' + key + ' record')
        continue
      }
      if (!meaningful(proof.owner)) problems.push('Missing ' + key + ' owner')
      if (!meaningful(proof.next)) problems.push('Missing ' + key + ' next step')
      if (!meaningful(proof.evidence)) problems.push('Missing ' + key + ' evidence')
    }
    const n = r.access?.observed
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0)
      problems.push('No measured end-to-end access')
  }
  return {
    verdict: problems.length ? 'blocked' : 'ready-for-review',
    problems,
    note:
      x.kind === 'copy'
        ? 'Counts declared entries. Review compound actions and meaning manually.'
        : 'Check supplied references and obtain separate permission before release.',
    approved: false,
    dispatched: false,
    executed: false,
    modelCalls: 0,
  }
}
