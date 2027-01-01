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
  'media-review': {
    match:
      /(?:验收|盲审|复审|复核|质量检查|核对|检验|签收|检查|审查).{0,20}(?:成片|终剪|样片|剪辑版|粗剪|母带|视频交付)|(?:成片|终剪|样片|粗剪|母带).{0,20}(?:验收|盲审|复审|复核|质量检查|核对|签收|审查|放行)|(?:review|inspect|approve|check).{0,26}(?:final cut|picture lock|video export|screening copy)|(?:final cut|video export).{0,24}(?:review|approval|qc)/i,
    steps: [
      'Pin revision and final artifact digest',
      'Run technical probes with a failing control',
      'Blind a separate reviewer to sources and opinions',
      'Return exact defects before owner sign-off',
    ],
    rules: ['behavior', 'prove', 'boundary'],
    terms: ['cut list', 'sampling coverage', 'blind artifact review'],
    proof: 'Pinned export, nonempty coverage and a separate review with timecodes',
    skills: ['independent-review'],
  },
  'sound-sync': {
    match:
      /声画|音画|音轨|声轨|混音|底声|底噪|音效|口型|口形|对嘴|响度|(?:画内音|关门声|门铃声|对白|声音|配音).{0,25}(?:帧|对齐|延迟|提前|错位|剪点)|lip[ -]?sync|room tone|foley|(?:audio|sound|dialogue).{0,32}(?:frames?|sync|out of time|drift|lag|delay)|waveform onset/i,
    steps: [
      'Pin fps and the reference timeline',
      'Accumulate signed edits in original frames',
      'Protect room tone and dialogue tails',
      'Measure transients across cuts and at the end',
    ],
    rules: ['number', 'root', 'experience'],
    terms: ['frame offset', 'transient', 'room tone'],
    proof: 'Actual pre-cut, post-cut and end offsets on the export, with a misaligned control',
    skills: ['sound-sync'],
  },
  'shot-continuity': {
    match:
      /分镜|反打|轴线|转场|摇镜|景别|镜头连续|镜头衔接|运镜|关键帧|视线方向|角色一致性|(?:服装|人物|画面).{0,16}(?:连贯|一致|穿帮|连续)|reverse (?:angle|shot)|eyeline|storyboard|shot continuity|camera axis|screen direction/i,
    steps: [
      'Lock anatomy, world positions and light',
      'Stage the camera axis and transition',
      'Recompose asymmetric subjects without mirroring',
      'Check frames on both sides of the cut',
    ],
    rules: ['domain', 'experience', 'prove'],
    terms: ['blocking', 'screen direction', 'eyeline match'],
    proof: 'Observed frames for each camera and the transition with the same world-space anchors',
    skills: ['shot-continuity'],
  },
  'story-edit': {
    match:
      /对白|潜台词|台词|旁白|情节|剧本|叙事|剧作|人物动机|故事大纲|dialogue|screenplay|subtext|story beat|voice[ -]?over|character arc/i,
    steps: [
      'Identify intention and locked facts',
      'Offer a line and a filmable cue',
      'Keep small options inline and preserve the assigned writer for formal changes',
    ],
    rules: ['subtract', 'alternatives', 'experience'],
    terms: ['subtext', 'dramatic beat', 'point of view'],
    proof: 'A concrete cue that supports or overturns the intended interpretation',
    skills: ['story-edit'],
  },
  'release-review': {
    match:
      /书面授权|投放许可|(?:发布|上架|投放|预告).{0,18}(?:授权|物料|标题|封面|许可|签字)|(?:封面|标题|海报).{0,20}(?:投放|发布|许可|授权)|publishing rights|written clearance|campaign launch/i,
    steps: [
      'Check written rights and the real entry path',
      'Batch choices at the same gate and revision',
      'Keep drafts internal until explicitly approved',
    ],
    rules: ['boundary', 'unblock', 'lazy'],
    terms: ['rights scope', 'preview', 'owner decision'],
    proof: 'Written scope, an actual access test and separate permission to publish',
    skills: ['release-review'],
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
    match:
      /research|investigat|primary source|causal (?:claim|effect)|confound(?:er|ing)|source independence|替代解释|混杂因素|信源|逐字引用|引用自|因果|对照实验|低成本实验|调(?:研|查)|检索|取证|查证|一手|研究/i,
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
      /multi.agent|parallel|swarm|多\s*(?:agent|智能体|代理)|并行|分片|协同|多人|任务拆分|交接|派单|handoff|assign (?:roles|work)/i,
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
export const goalLimit = 16384
const production = new Set<Playbook>([
  'story-edit',
  'shot-continuity',
  'sound-sync',
  'media-review',
  'release-review',
])
// Small, self-contained copy has no implicit research or evidence task.
const boundedCopy = (goal: string) =>
  goal.length <= 900 &&
  /一句|[一二两三四1-4]行|短句|短对白|各一句|局部改写|改写.{0,7}(?:对白|旁白|台词)|(?:one|two|three|four|a|single|short|[1-4])[ -](?:lines?|dialogue|voice[ -]?over)|\bline of dialogue\b/i.test(
    goal,
  ) &&
  !/\b(?:skill|tool|MCP|pstack|BotStack|proof|source|verify|review|check|file|script|publish|full|approval|write to)\b|工具|技能|实测|评审|核对|复核|独立|写入|落稿|审批|发布|交接|派单|并行|解释原因|说明依据|分析原因|检查|文件|原稿|STATE\.json|expectedRev|policyHash/i.test(
    goal,
  )
function deskFor(book: Playbook, goal: string) {
  switch (book) {
    case 'shot-continuity':
      return 'artist'
    case 'sound-sync':
      return 'audio'
    case 'media-review':
      return 'judge'
    case 'release-review':
      return 'publishing'
    case 'research':
      return 'research'
    case 'swarm':
      return 'coordinator'
    case 'story-edit':
      return /正式稿|独立审读|长篇|定稿|全剧|整集|全本|正式落稿|编写剧本|剧本创作|screenplay|formal copy|independent (?:read|review)|full (?:draft|script)/i.test(
        goal,
      )
        ? 'writer'
        : 'coordinator'
  }
}

// A long assignment can include policy, past failures and deliverables for several desks.
// Only an explicit role or a narrow heading may select a desk for those messages.
const assignedBooks = {
  coordinator: 'swarm',
  writer: 'story-edit',
  artist: 'shot-continuity',
  audio: 'sound-sync',
  judge: 'media-review',
  publishing: 'release-review',
  research: 'research',
} as const
export type Desk = keyof typeof assignedBooks
export const desks = Object.keys(assignedBooks) as Desk[]
const headingRules: [Desk, RegExp][] = [
  ['judge', /(?:\bblind\b|\bqc\b|\bquality control\b|盲审|盲评|独立终审|终审)/i],
  [
    'artist',
    /\b(?:visual|render|renderer|storyboard|artwork|animator|keyframes?)\b|主视觉|图层|分镜|动效|渲染|画稿|重画|反打|立绘/i,
  ],
  ['audio', /\b(?:audio|sound|bgm|tts|sfx|foley|music)\b|配音|音效|混音|分轨|声轨|音轨|修音/i],
  ['publishing', /\b(?:publicity|publishing|promotion)\b|封面|发稿|投放|发行物料/i],
  ['writer', /\b(?:story|scriptwriter|screenplay|dialogue)\b|剧本|剧作|选题|台词|改词/i],
  ['research', /\bresearch\b|资料检索|独立信源|交叉查证/i],
  ['coordinator', /\b(?:coordination|coordinator)\b|统筹排期|任务拆分|并行分派/i],
]
function assignment(goal: string) {
  const first = goal.trimStart().split(/\r?\n/, 1)[0].slice(0, 220)
  const tag = first.match(
    /^\s*(?:#+\s*)?(?:\[([a-z]+)\]|(?:role|desk|assignee|角色)\s*[:=：]\s*([a-z]+)\b)/i,
  )
  const name = (tag?.[1] ?? tag?.[2])?.toLowerCase()
  if (name && Object.hasOwn(assignedBooks, name))
    return { desk: name as Desk, source: 'assigned' as const }
  if (
    goal.length < 512 ||
    !(
      /STATE\.json|expectedRev|policyHash/i.test(goal) ||
      (/^\s*(?:#+\s+|\[|【|\*\*)/.test(first) && goal.includes('\n'))
    )
  )
    return
  const options = headingRules.filter(([, rx]) => rx.test(first))
  // A blind review remains a review even when its topic is sound or picture.
  if (
    options.length === 1 ||
    (options[0]?.[0] === 'judge' &&
      /\bblind\s*(?:review|quality|qc|judge)\b|盲审|盲评|终审/i.test(first) &&
      !/(?:prepare|supply|submit|送交|待|提交).{0,7}(?:blind|盲审)/i.test(first))
  )
    return { desk: options[0][0], source: 'heading' as const }
  return { desk: undefined, source: 'ambiguous' as const }
}
export function route(goal: string, override?: string) {
  if (typeof goal !== 'string' || !goal.trim() || goal.length > goalLimit)
    throw Error('Provide a goal of 1–16384 characters')
  if (override !== undefined && (typeof override !== 'string' || !Object.hasOwn(books, override)))
    throw Error('Unknown playbook')
  const handoff = override ? undefined : assignment(goal)
  const matches = playbooks.filter((k) => books[k].match.test(goal))
  const craft = matches.find((k) => production.has(k))
  const coordination =
    craft &&
    matches.includes('swarm') &&
    /并行|协同|交接|派单|任务拆分|parallel|handoff|assign (?:roles|work)/i.test(goal)
  const playbook =
    (override as Playbook | undefined) ??
    (handoff
      ? handoff.desk
        ? assignedBooks[handoff.desk]
        : 'feature'
      : coordination
        ? 'swarm'
        : matches[0]) ??
    'feature'
  if (handoff?.desk && !matches.includes(playbook)) matches.unshift(playbook)
  const uncertain = handoff?.source === 'ambiguous'
  const creative = production.has(playbook)
  const desk = handoff ? handoff.desk : deskFor(playbook, goal)
  const productionTeam = playbook === 'swarm' && craft !== undefined
  const book: Book = books[playbook]
  const readOnly = inspection.test(goal)
  const verifyOnly = verificationOnly.test(goal)
  const gated =
    playbook === 'release-review' ||
    /deploy|publish|migration|delete|发版|上线|release|生产|删除|迁移|发布|部署/i.test(goal)
  const scope = readOnly ? 'read-only' : gated ? 'review external effects' : 'preserve scope'
  const inline =
    playbook === 'story-edit' &&
    desk === 'coordinator' &&
    !gated &&
    !verifyOnly &&
    !handoff &&
    boundedCopy(goal)
  const steps = inline
    ? ['Keep the exact format, voice and exclusions', 'Draft only the requested material inline']
    : uncertain
      ? [
          'Preserve the assigned recipient and constraints',
          'Resolve ambiguous scope before touching shared output',
          'Report only changes, evidence and remaining decisions',
        ]
      : readOnly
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
  const evidence = inline
    ? 'Only the requested copy, with the requested beat if any'
    : uncertain
      ? 'Current revision, locks, permitted scope and observed results'
      : readOnly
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
    source: override ? 'explicit' : (handoff?.source ?? (matches.length ? 'matched' : 'fallback')),
    secondary: matches.filter((k) => k !== playbook),
    principles: book.rules.map((k) => principles[k][0]),
    guidance: book.rules.map((k) => principles[k][1]),
    ...(desk ? { desk } : {}),
    ...(inline ? { inline: true } : {}),
    skills:
      uncertain || inline
        ? []
        : productionTeam
          ? ['delivery-lead']
          : [...new Set([...book.skills, ...(gated && !creative ? ['empirical-verify'] : [])])],
    suggestedTools:
      creative || uncertain
        ? []
        : [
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
      ...(plan.inline ? [] : ['Inspect primary inputs using ' + domain + '.']),
      plan.steps.join(' → ') + '.',
      plan.inline
        ? plan.evidence + '.'
        : 'Return ' + plan.evidence + '. State which observation would change your conclusion.',
    ].join('\n'),
    executed: false,
  }
}
export const prefix = '[BotStack]'
export function contractFor(prompt: string) {
  const scoped =
    prompt.length <= goalLimit
      ? prompt
      : prompt.slice(0, goalLimit - 4097) + ' ' + prompt.slice(-4096)
  const tag = inspection.test(prompt)
    ? 'Read only. '
    : verificationOnly.test(prompt)
      ? 'Verify only. '
      : ''
  const p = route(scoped.trim() || 'Review goal')
  if (p.inline && prompt.length <= 900)
    return (
      prefix +
      ' story-edit ' +
      tag +
      'Draft inline. Skip optional lookups. Preserve limits. Output only the requested material.\n'
    )
  if (p.source === 'ambiguous')
    return (
      [
        prefix,
        tag || 'Preserve approvals.',
        'Keep the assigned role, revision and locks. Return changes, evidence and blockers to the requester.',
      ].join(' ') + '\n'
    )
  if (
    p.playbook === 'swarm' &&
    ((p.desk === 'coordinator' && p.source === 'assigned') ||
      p.secondary.some((k) => production.has(k)))
  ) {
    return (
      [
        prefix,
        'coordinator',
        p.scope === 'read-only' ? 'Read only.' : tag || 'Preserve scope and approvals.',
        'Draft small changes inline. Isolate authorized work. Share only deltas, locks and proof. Blind review after integration.',
      ].join(' ') + '\n'
    )
  }
  if (production.has(p.playbook)) {
    const boundary =
      p.scope === 'read-only' || tag === 'Read only. '
        ? 'Read only.'
        : tag || 'Preserve scope and approval gates.'
    return [prefix, p.playbook, boundary, p.steps[0] + '.', p.evidence + '.'].join(' ') + '\n'
  }
  if (tag && prompt.length > goalLimit)
    return prefix + ' ' + tag + 'Respect all original constraints. Report evidence and limits.\n'
  const rule =
    p.scope === 'read-only' || tag === 'Read only. '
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
