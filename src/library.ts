export const skills = {
  'delivery-lead': [
    'Coordinate a production revision. 统筹改版、合并同轮待决项、短交接。',
    'Handle a small copy option inline. Delegate only a new deliverable or independent check. Send revision, state pointer, policy hash, allowed delta, locks, evidence and stop condition. Split picture and sound if independent. Assign one writer per output. Recheck the integrated export with an independent reviewer. Return a single decision card per owner, revision and gate. Never merge approvals between gates. Escalate conflicting instructions or two unchanged failures. Never authorize publication.',
  ],
  'story-edit': [
    'Dialogue, subtext, scene options and independent story reads. 对白、潜台词与独立审读。',
    'For a small change, supply the line and one filmable beat inline. Keep the character’s private intention distinct from their words. Honor locked facts, voice, length and forbidden wording. When requested, vary the dramatic mechanism across alternatives. Name the visible cue that changes interpretation. Leave formal copy to its assigned writer. A reviewer must not grade their own draft.',
  ],
  'shot-continuity': [
    'Shot continuity, staging and reverse angles. 景别、反打与镜头连续性。',
    'Track blocking in world space, anatomical sides, eyelines, light and travel across both cameras. Plan an establishing view, a motivated transition and a matching reverse. Recompose asymmetric subjects. Check actual sampled frames on each side of every cut and in motion. Report the revision, affected frames, unresolved risks and evidence. Zero samples or missing angles cannot pass. Keep approval independent.',
  ],
  'sound-sync': [
    'Picture edits and sound alignment. 声画同步、剪点与底声。',
    'Pin fps and time origin. At each visible transient compute the cumulative signed insertions and removals before its original frame. Convert only after adding offsets. Bridge room tone and protect words and tails. Verify before and after each cut plus the end on the actual export. A known wrong offset must fail. Report measured deltas or mark them unknown. Loudness alone cannot confirm sync.',
  ],
  'independent-review': [
    'Independent artifact review and sign-off. 成片盲审、抽样与退回。',
    'Require the intended revision and artifact digest. Reject stale probes or zero observations. Check mechanical evidence first, including a named failing control. Blind review sees the final artifact and agreed rubric, never source or author opinions. State the specific cut, measurable defect, smallest correction and retest. Separate technical review from owner authorization. Report repeated non-progress to the coordinator.',
  ],
  'release-review': [
    'Release readiness and decision batching. 授权、交付与同轮选项。',
    'Require written scope and real end-to-end access evidence. Keep drafts internal until explicit approval. Group choices only for the same owner, stage and revision. Give a recommendation per choice, evidence, responsible party, blocker and next safe action. Preserve separate authorization steps. A review cannot post, schedule, sign or grant permission.',
  ],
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
  lead: ['delivery-lead'],
  writing: ['story-edit'],
  picture: ['shot-continuity'],
  sound: ['sound-sync'],
  review: ['independent-review'],
  release: ['ketchup-brief', 'release-review'],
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
    | 'memory_sync'
    | 'memory_approve'
    | 'memory_reject'
    | 'memory_revoke'
  target: string
  value: string
}
export type Preview = { ticket: string; diff: string }
export function skillText(key: string) {
  if (!Object.hasOwn(skills, key)) throw Error('Unknown skill')
  const [desc, body] = skills[key as keyof typeof skills]
  return ['---', 'name: ' + key, 'description: ' + desc, '---', '', body, ''].join('\n')
}
