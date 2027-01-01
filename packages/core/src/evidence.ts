export const stages = ['build', 'runtime', 'deployment', 'acceptance'] as const
export type Stage = (typeof stages)[number]
export const checks = ['feature', 'path', 'drive', 'expected', 'evidence', 'negative'] as const
export const questions = [
  'What limits doubling?',
  'Were both tuned for production?',
  'Any physical bound violated?',
  'Any failed fast paths?',
  'Alternating replicates and spread?',
  'End-to-end impact?',
  'Did the work actually execute?',
]
export const sha = /^[a-f0-9]{64}$/
export function label(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    v.trim().length > 0 &&
    v.length <= 2048 &&
    !/^(?:n\/?a|tbd|todo|unknown|none|-+)$/i.test(v.trim())
  )
}
export function verify(map: unknown, claim: string = 'runtime') {
  if (!stages.includes(claim as Stage)) throw Error('Unknown claim')
  const rows = Array.isArray(map) ? map : []
  if (rows.length > 64) throw Error('Limit evidence to 64 features')
  const gaps = rows
    .map((r, i) => ({ row: i + 1, missing: checks.filter((k) => !label(r?.[k])) }))
    .filter((r) => r.missing.length)
  const complete = rows.length > 0 && !gaps.length
  const problems: string[] = [],
    used = new Set<string>()
  if (!complete) problems.push('Feature Map incomplete')
  for (const [i, r] of rows.entries()) {
    const v = r?.observation
    const issue = (s: string) => problems.push('Row ' + (i + 1) + ' · ' + s)
    if (!v) {
      issue('Missing run')
      continue
    }
    if (v.stage !== claim) issue('Stage mismatch')
    if (v.feature !== r.feature || v.path !== r.path) issue('Observation belongs to a different target')
    if (!Number.isSafeInteger(v.checks) || v.checks < 1) issue('No observations')
    if (v.exit !== 0 || v.restoredExit !== 0) issue('Run or restoration failed')
    if (v.negativeExit !== 1 || v.failure !== 'ERR_ASSERTION' || v.control !== r.negative)
      issue('Negative control did not fail as specified')
    if (typeof v.testBefore !== 'string' || !sha.test(v.testBefore) || v.testBefore !== v.testAfter)
      issue('Probe fingerprint changed or absent')
    if (
      typeof v.artifact !== 'string' ||
      !sha.test(v.artifact) ||
      v.artifact !== r.evidence ||
      used.has(v.artifact)
    )
      issue('Missing, reused or inconsistent artifact')
    used.add(v.artifact)
    if (!label(v.actual) || v.actual !== r.expected) issue('Observed result differs from expectation')
  }
  return {
    claim,
    complete,
    rows: rows.length,
    gaps,
    fields: checks,
    questions,
    stages: ['Launch', 'Doctor', 'Drive', 'Evidence', 'Cleanup', 'Helpers'],
    problems,
    controls: ['Reject zero observations', 'Require the named failure', 'Restore and rerun'],
    verdict: !problems.length
      ? 'evidence-consistent'
      : rows.some((r) => r?.observation)
        ? 'blocked'
        : 'unverified',
    executed: false,
  }
}
