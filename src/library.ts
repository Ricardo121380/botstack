export const skills = {
  'poteto-bot-core': [
    'Scope a task and pass a verifiable contract to workers.',
    'For a nontrivial task, use pstack_route with the original goal if available. Restate the outcome and scope. Use coordinate_work for independent shards only when delegation is authorized. Give each worker the same constraints, one isolated target, and a stop condition. Keep writes isolated, retain the chosen provider and reject repeated non-progress. Report actual evidence and unresolved decisions.',
  ],
  'reframe-sharpen': [
    'Clarify an ambiguous request without execution.',
    'Use reframe_and_sharpen if available. Identify two competing interpretations and the evidence separating them. Map a domain term to the original wording. Return one deeper prompt with an objective check and unchanged authority.',
  ],
  'empirical-verify': [
    'Exercise a feature and expose vacuous checks.',
    'Use verify_empirically when available. Map feature to path, driver, expected result, artifact and named failing control. Preserve the probe digest and demonstrate pass, assertion failure and restoration. Separate build, runtime, deployment and acceptance. Launch, check readiness, drive, preserve evidence, clean up and document helpers. Reject zero observations.',
  ],
  'prose-diet': [
    'Audit instructions before retaining more text.',
    'Count UTF-8 bytes. Move enforceable rules into tests or guards. Keep high-impact exceptions pending blinded trials. Preview every edit. Use bot memory forget for retired facts.',
  ],
  'ketchup-brief': [
    'Summarize decisions since the last handoff.',
    'Lead with blocked decisions, owner, consequence, recommended action and source. Separate open questions from active work. Batch healthy progress. Mark inaccessible sources.',
  ],
  'samwise-gardener': [
    'Maintain a repository and bot context under review.',
    'Read only. Find repeated failure patterns, stale instructions and missing checks. Propose one structural fix per pattern with a negative control, expected savings and rollback. Never prune automatically.',
  ],
}
export const templates = {
  samwise:
    'Inspect repository drift and bot prose read-only. Propose structural fixes and reversible trials. Ask before changes.',
  verifier:
    'Independently grade anonymized artifacts using objective probes and negative controls. Flag shared model families and missing evidence.',
  ketchup:
    'Summarize blocked decisions, overnight stop conditions, evidence and owners. Batch healthy progress and never send externally without approval.',
}
export const roles = ['coordinator', 'deep', 'parallel', 'judge']
export type Action = {
  kind: 'policy' | 'attach' | 'detach' | 'sync' | 'rollback' | 'forget' | 'offer' | 'bot' | 'routine'
  target: string
  value: string
}
export type Preview = { ticket: string; diff: string }
export function skillText(key: string) {
  if (!Object.hasOwn(skills, key)) throw Error('Unknown skill')
  const [desc, body] = skills[key as keyof typeof skills]
  return ['---', 'name: ' + key, 'description: ' + desc, '---', '', body, ''].join('\n')
}
