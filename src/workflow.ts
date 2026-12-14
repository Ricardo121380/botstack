// Each rule is attached to the work that needs it. Never broadcast the whole library.
export const principles = {
  premise: ['Attack the Premise', 'After two failed approaches, test their shared assumption.'],
  boundary: ['Boundary Discipline', 'Validate external data where it enters.'],
  lever: ['Build the Lever', 'Make repeated work a rerunnable check.'],
  structure: ['Encode Lessons in Structure', 'Move recurring corrections into a guard.'],
  alternatives: [
    'Exhaust the Design Space',
    'Compare alternatives against one acceptance criterion.',
  ],
  experience: ['Experience First', 'Exercise the user-visible path.'],
  number: ['Explain the Number', 'State the threshold and noise floor before measurement.'],
  root: ['Fix Root Causes', 'Find the first incorrect transition.'],
  foundation: ['Foundational Thinking', 'Choose data shapes before control flow.'],
  context: ['Guard the Context Window', 'Share only evidence needed by the next role.'],
  lazy: ['Laziness Protocol', 'Keep each decision in one place.'],
  idempotent: ['Make Operations Idempotent', 'A retry must converge without duplicate effects.'],
  migrate: [
    'Migrate Callers Then Delete Legacy APIs',
    'Switch consumers before removing a contract.',
  ],
  load: ['Minimize Reader Load', 'Reduce the steps needed to understand behavior.'],
  domain: ['Model the Domain', 'Represent valid states explicitly.'],
  unblock: ['Never Block on the Human', 'Continue independent authorized tasks while blocked.'],
  outcome: ['Outcome-Oriented Execution', 'Name the verifiable end state.'],
  prove: ['Prove It Works', 'Read back the actual outcome.'],
  redesign: [
    'Redesign from First Principles',
    'Compare with a design built around this requirement.',
  ],
  isolate: ['Separate Before Serializing Shared State', 'Isolate writers before scheduling them.'],
  units: ['Sequence Verifiable Units', 'Verify each dependency before proceeding.'],
  subtract: ['Subtract Before You Add', 'Remove redundant work before tuning it.'],
  behavior: ['Test Behavior, Not Implementation', 'Probe externally observable behavior.'],
  types: ['Type System Discipline', 'Encode impossible combinations out of the API.'],
} as const
type Rule = keyof typeof principles
type Book = {
  match: RegExp
  steps: string[]
  rules: Rule[]
  terms: string[]
  proof: string
  skills: string[]
}
const books = {
  'prose-diet': {
    match:
      /no.prose|memory (?:audit|prun|hygiene)|audit (?:bot )?prose|ablation|记忆.{0,6}(瘦身|治理|清理|审计|修剪)|消融|提示词瘦身/i,
    steps: [
      'Inventory bytes and duplicates',
      'Move enforceable rules into checks',
      'Blind full, domain and minimal arms',
      'Review before pruning',
    ],
    rules: ['structure', 'context', 'lazy'],
    terms: ['context budget', 'blinded ablation', 'median gain'],
    proof: 'Frozen threshold, independent scores and leak-free transcripts',
    skills: ['prose-diet', 'samwise-gardener'],
  },
  eval: {
    match: /\beval(?:uation|uate)?\b|cross.judge|blind (?:review|grading)|评测|盲评|盲审|跨厂商/i,
    steps: [
      'Freeze rubric and probes',
      'Anonymize artifacts',
      'Reverse presentation order',
      'Check judge independence',
    ],
    rules: ['number', 'boundary', 'behavior'],
    terms: ['counterbalancing', 'inter-rater agreement', 'position bias'],
    proof: 'Paired grades, probe results and family check',
    skills: ['empirical-verify'],
  },
  'perf-issue': {
    match:
      /latency|slow|speed|benchmark|throughput|p95|cold[ -]start|冷启动|性能|延迟|加速|吞吐|变慢|卡顿|耗时/i,
    steps: [
      'Freeze paired baseline',
      'Trace the limiting path',
      'Change one variable',
      'Alternate comparable runs and report spread',
    ],
    rules: ['number', 'subtract', 'prove'],
    terms: ['critical path', 'tail latency (p95)', 'cold vs warm runs'],
    proof: 'Paired trace, sample count, median, range and error counts',
    skills: ['empirical-verify'],
  },
  'bug-fix': {
    match: /\b(?:bug|regression|crash|broken|error|fix|fails?)\b|报错|崩溃|修复|故障|回归|异常/i,
    steps: [
      'Reproduce on unchanged inputs',
      'Locate the first faulty transition',
      'Repair the cause',
      'Fail before and pass after',
    ],
    rules: ['root', 'premise', 'behavior'],
    terms: ['minimal reproducer', 'regression oracle', 'state transition'],
    proof: 'Same failing fixture before and after repair',
    skills: ['empirical-verify'],
  },
  refactoring: {
    match: /refactor|migrat|restructure|重构|迁移|拆分模块/i,
    steps: [
      'Pin observable behavior',
      'Map consumers',
      'Migrate in reversible slices',
      'Compare before and after',
    ],
    rules: ['migrate', 'load', 'redesign', 'types'],
    terms: ['characterization test', 'observational equivalence', 'compatibility boundary'],
    proof: 'Identical public outputs on frozen inputs and updated caller inventory',
    skills: ['empirical-verify'],
  },
  research: {
    match: /research|investigat|primary source|调(?:研|查)|检索|取证|查证|一手|研究/i,
    steps: [
      'Frame competing explanations',
      'Read primary sources',
      'Check dates and contradictions',
      'Separate measured facts from inference',
    ],
    rules: ['boundary', 'alternatives', 'context'],
    terms: ['provenance', 'counterevidence', 'external validity'],
    proof: 'Traceable primary sources, dates, uncertainties and falsifiers',
    skills: ['reframe-sharpen'],
  },
  swarm: {
    match:
      /multi.agent|parallel|swarm|多\s*(?:agent|智能体|代理)|并行|分片|协同|多人|任务拆分|交接/i,
    steps: [
      'Check dependencies and shared writes',
      'Assign isolated scopes',
      'Collect worker evidence',
      'Integrate and recheck',
    ],
    rules: ['isolate', 'units', 'lever'],
    terms: ['dependency graph', 'write set', 'integration barrier'],
    proof: 'Per-shard results, conflicts and an integrated check',
    skills: ['poteto-bot-core', 'ketchup-brief'],
  },
  'autonomous-run': {
    match: /overnight|autonomous|until .{0,30}pass|过夜|通宵|长期自治|持续运行|无人值守/i,
    steps: [
      'Freeze authority and stop conditions',
      'Checkpoint measurable progress',
      'Stop repeated no-progress attempts',
      'Summarize blockers and handoff',
    ],
    rules: ['idempotent', 'unblock', 'outcome'],
    terms: ['idempotent dispatch', 'progress fingerprint', 'exit criterion'],
    proof: 'Checkpoint log, verified end state and outstanding approvals',
    skills: ['ketchup-brief'],
  },
  feature: {
    match: /feature|implement|build|功能|实现|开发|新增/i,
    steps: [
      'Define acceptance behavior',
      'Model data and invalid states',
      'Deliver a vertical slice',
      'Drive the user path',
    ],
    rules: ['foundation', 'domain', 'experience', 'prove'],
    terms: ['observable contract', 'invariants', 'counterexamples'],
    proof: 'A user-facing result and its failing control',
    skills: ['poteto-bot-core', 'empirical-verify'],
  },
} satisfies Record<string, Book>
export type Playbook = keyof typeof books
export const playbooks = Object.keys(books) as Playbook[]
export const verificationOnly =
  /(?:\bverify[ -]only\b|\bverification[ -]only\b|\[verify\]|仅验证|只做验证|仅验收|测试只读)/i
const inspection =
  /read[ -]?only|do not (?:edit|modify|change)|inspect only|plan only|只做规划|仅分析|只分析|不改文件|只读|不要(?:改|动|执行|操作)|仅(?:审查|检查|调(?:研|查))|先给.{0,4}方案/i
export function route(goal: string, override?: string) {
  if (typeof goal !== 'string' || !goal.trim() || goal.length > 4000)
    throw Error('Provide a goal of 1–4000 characters')
  if (override !== undefined && (typeof override !== 'string' || !Object.hasOwn(books, override)))
    throw Error('Unknown playbook')
  const matches = playbooks.filter((k) => books[k].match.test(goal))
  const playbook = (override as Playbook | undefined) ?? matches[0] ?? 'feature'
  const book: Book = books[playbook]
  const readOnly = inspection.test(goal)
  const verifyOnly = verificationOnly.test(goal)
  const gated = /deploy|publish|migration|delete|发版|上线|release|生产|删除|迁移|发布|部署/i.test(
    goal,
  )
  const scope = readOnly ? 'read-only' : gated ? 'review external effects' : 'preserve scope'
  const steps = readOnly
    ? [
        'Inspect permitted inputs',
        'Identify a falsifier',
        'Report findings and proposed changes only',
      ]
    : verifyOnly
      ? [
          'Freeze the existing probes',
          'Run authorized checks without editing tests',
          'Report observations and limits',
        ]
      : !matches.length && !override
        ? ['Identify the requested outcome', 'Respect constraints and verify the response']
        : book.steps
  const evidence = readOnly
    ? 'Existing evidence, limits and proposed reproduction'
    : verifyOnly
      ? 'Unmodified probe results and limits'
      : !matches.length && !override
        ? 'Observable outcome or clearly stated uncertainty'
        : book.proof
  return {
    goal,
    playbook,
    tier: gated ? 'high' : playbook === 'feature' ? 'standard' : 'investigate',
    scope,
    steps,
    evidence,
    source: override ? 'explicit' : matches.length ? 'matched' : 'fallback',
    secondary: matches.filter((k) => k !== playbook),
    principles: book.rules.map((k) => principles[k][0]),
    guidance: book.rules.map((k) => principles[k][1]),
    skills: [...new Set([...book.skills, ...(gated ? ['empirical-verify'] : [])])],
    suggestedTools: [
      ...(playbook === 'perf-issue' ? ['check_benchmark'] : []),
      ...(matches.includes('swarm') || playbook === 'swarm' ? ['coordinate_work'] : []),
      ...(gated || verifyOnly || /验收|测试|regression|acceptance/i.test(goal)
        ? ['verify_empirically']
        : []),
    ],
  }
}
export function sharpen(goal: string, override?: string) {
  const plan = route(goal, override),
    domain = books[plan.playbook].terms.join(', ')
  return {
    domain,
    playbook: plan.playbook,
    prompt: [
      goal,
      'Preserve the original authority and constraints (' + plan.scope + ').',
      'Inspect primary inputs using ' + domain + '.',
      plan.steps.join(' → ') + '.',
      'Return ' + plan.evidence + '. State which observation would change your conclusion.',
    ].join('\n'),
    executed: false,
  }
}
export const prefix = '[BotStack]'
export function contractFor(prompt: string) {
  const scoped = prompt.length <= 4000 ? prompt : prompt.slice(0, 2999) + ' ' + prompt.slice(-1000)
  const tag = inspection.test(prompt)
    ? 'Read only. '
    : verificationOnly.test(prompt)
      ? 'Verify only. '
      : ''
  const p = route((tag + scoped.trim()).slice(0, 4000) || 'Review goal')
  const rule =
    p.scope === 'read-only'
      ? 'Read only. No edits or state changes.'
      : p.scope === 'review external effects'
        ? 'Check authorization before external effects.'
        : 'Preserve scope.'
  return (
    [
      prefix,
      (p.source === 'fallback' ? 'task' : p.playbook) + ' · ' + rule,
      'State the goal first. Pass constraints to workers.',
      p.steps.join(' → ') + '.',
      ...(p.secondary.includes('swarm')
        ? ['Only delegate if authorized. Isolate writers and recheck integration.']
        : []),
      ...(p.secondary.includes('autonomous-run')
        ? ['Stop repeated non-progress and report blockers.']
        : []),
      p.scope === 'read-only'
        ? 'Cite evidence and limits.'
        : 'Prove empirically with a failing control where applicable.',
      ...(p.suggestedTools.length
        ? [
            'When applicable and available, check with ' +
              p.suggestedTools.join(', ') +
              '. Never fabricate missing inputs.',
          ]
        : []),
      'Keep the report concise.',
    ].join(' ') + '\n'
  )
}
