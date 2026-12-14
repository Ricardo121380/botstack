export const skills = {
  'poteto-bot-core': [
    'Complex planning, handoffs and parallel changes. 复杂任务规划、多人拆分、协作交接。',
    'For a handoff, prefer one coordinate_work call if listed. For ambiguous work use pstack_route instead. Read the chosen schema first. Sanitize inputs. If absent, reason locally. Freeze baseline and noise. Give shared files one named integrator, other writers isolated scopes, and a merge order. State original targets again in independent replay, with one variable changed per run. Define a measurable stop and reversible fallback. Preserve constraints. No dispatch without authority.',
  ],
  'reframe-sharpen': [
    'Clarify research questions and competing claims. 研究问题、证据冲突与需求澄清。',
    'Use reframe_and_sharpen on a sanitized research goal when available. Distinguish primary observations, inference and uncertainty. Respect source and access constraints. Identify two competing interpretations and the evidence separating them. Map a domain term to the original wording. Return one deeper prompt with an objective check and unchanged authority.',
  ],
  'empirical-verify': [
    'Acceptance, release sign-off, empty tests or performance metrics. 验收、能否发版、零样本、性能门槛与 p95。',
    'For timings choose check_benchmark if available. Otherwise, for evidence audits use verify_empirically if listed. Read that schema first. One check usually suffices. Without tools reason locally. Never invent samples, runs or hashes. Freeze device, endpoint, unit, mode and count. Track failures. Never reject on partial p95. Separate build, runtime, deployment and acceptance. Reject zero checks. Pin the probe. Show pass, named assertion failure and restored pass. Approval is separate.',
  ],
  'prose-diet': [
    'Audit instructions before retaining more text.',
    'Count UTF-8 bytes. Move enforceable rules into tests or guards. Keep high-impact exceptions pending blinded trials. Preview every edit. Use bot memory forget for retired facts.',
  ],
  'ketchup-brief': [
    'Summarize blocked decisions, approvals and handoffs. 决策简报、审批阻塞与换班交接。',
    'Lead with the decision, owner, evidence gap and next safe action. For live inbox requests only, use bot_ketchup when available. Keep hypothetical cases offline. Separate independent work from blocked work. For a long thread carry just the goal, permissions, checked artifact, unresolved risk, next probe and stop condition. Recheck authority before acting.',
  ],
  'samwise-gardener': [
    'Maintain a repository and bot context under review.',
    'Read only. Find repeated failure patterns, stale instructions and missing checks. Propose one structural fix per pattern with a negative control, expected savings and rollback. Never prune automatically.',
  ],
}
export const kits = {
  engineering: ['poteto-bot-core', 'empirical-verify'],
  research: ['reframe-sharpen', 'empirical-verify'],
  coordination: ['poteto-bot-core', 'ketchup-brief'],
  verification: ['empirical-verify', 'poteto-bot-core'],
  publishing: ['ketchup-brief', 'empirical-verify'],
  evidence: ['empirical-verify'],
  maintenance: ['samwise-gardener', 'prose-diet'],
} as const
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
  kind:
    | 'policy'
    | 'attach'
    | 'detach'
    | 'sync'
    | 'rollback'
    | 'forget'
    | 'offer'
    | 'bot'
    | 'routine'
  target: string
  value: string
}
export type Preview = { ticket: string; diff: string }
export function skillText(key: string) {
  if (!Object.hasOwn(skills, key)) throw Error('Unknown skill')
  const [desc, body] = skills[key as keyof typeof skills]
  return ['---', 'name: ' + key, 'description: ' + desc, '---', '', body, ''].join('\n')
}
