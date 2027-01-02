// Pure ES2022 Bot Optimization Engine for Kettu Sandbox Plugins.
// Zero Node.js, zero DOM, zero external runtime dependencies.
// Grounded in poteto (Lily Scott / @potetotes · 土豆姐)'s pstack & X Bot prompt methodology.

// @section:lineage
const POTETO_LINEAGE = Object.freeze({
  author: 'poteto (Lily Scott / @potetotes · 土豆姐)',
  methodology: 'pstack 24 engineering principles + X (@potetotes) Bot prompt architecture',
  pillars: Object.freeze({
    'pstack-router':
      'cursor/plugins/pstack (24 principle leaves, selective mode playbooks, reframe-and-sharpen)',
    'context-guard':
      'pstack Guard the Context Window + X (@potetotes) single-front-desk ketchup brief & <=1,600B delta handoffs',
    'execution-guard':
      'pstack Encode Lessons in Structure, Boundary Discipline, Separate Before Serializing Shared State + poteto/noodle',
    'prose-diet':
      'pstack no-prose ablation skill + poteto/brainmaxxing (reflect capture vs meditate pruning, 32 KiB prose budget)',
    'empirical-verify':
      'pstack Prove It Works, Explain the Number, benchmark-checklist + poteto/verification-skill-example (negative controls & fixed-horizon p95)',
  }),
})
// @endsection:lineage

// @section:primitives
/**
 * Exact zero-allocation UTF-8 byte counter for pure ES2022 sandboxes (matches Buffer.byteLength).
 * @param {string} s
 * @returns {number}
 */
function utf8Bytes(s) {
  let bytes = 0
  for (let i = 0, len = s.length; i < len; i++) {
    const code = s.charCodeAt(i)
    if (code < 0x80) {
      bytes += 1
    } else if (code < 0x800) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = s.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
  }
  return bytes
}

/**
 * Fast dual-32-bit FNV-1a / Murmur-mixed non-cryptographic fingerprint.
 * Hashes every UTF-16 code unit (zero interior dead zones) for all strings up to 16,384 chars
 * (covering 100% of pstackRoute goals and normal shell commands), and hashes head (32),
 * tail (32), plus 16 strided 4-char windows (128 code units total) on >16 KiB payloads.
 * @param {string} s
 * @returns {string}
 */
function fastHash(s) {
  const len = s.length
  let h1 = 0x811c9dc5 ^ len
  let h2 = 0x9e3779b9 ^ len
  if (len <= 16384) {
    let i = 0
    const end4 = len - 3
    for (; i < end4; i += 4) {
      const w0 = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16)
      const w1 = s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 16)
      h1 = Math.imul(h1 ^ w0, 0x01000193)
      h2 = Math.imul(h2 ^ w1, 0x85ebca6b)
      h1 = Math.imul(h1 ^ (w1 >>> 11), 0x01000193)
      h2 = Math.imul(h2 ^ (w0 >>> 7), 0xc2b2ae35)
    }
    for (; i < len; i++) {
      const c = s.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 0x01000193)
      h2 = Math.imul(h2 ^ ((c << 5) | (c >>> 11)), 0x85ebca6b)
    }
  } else {
    for (let i = 0; i < 32; i += 2) {
      const a = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16)
      const z = s.charCodeAt(len - 32 + i) | (s.charCodeAt(len - 31 + i) << 16)
      h1 = Math.imul(h1 ^ a, 0x01000193)
      h1 = Math.imul(h1 ^ z, 0x01000193)
      h2 = Math.imul(h2 ^ ((a << 3) ^ z), 0x85ebca6b)
    }
    const span = len - 68
    const useShift = span <= 0x7ffffff
    for (let k = 0; k < 16; k++) {
      const base = 32 + (useShift ? (k * span) >>> 4 : Math.floor((k * span) / 16))
      const w0 = s.charCodeAt(base) | (s.charCodeAt(base + 1) << 16)
      const w1 = s.charCodeAt(base + 2) | (s.charCodeAt(base + 3) << 16)
      h1 = Math.imul(h1 ^ w0, 0x01000193)
      h2 = Math.imul(h2 ^ w1, 0xc2b2ae35)
    }
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b)
  h2 = Math.imul(h2 ^ (h2 >>> 13), 0xc2b2ae35)
  return (h1 >>> 0) + ':' + (h2 >>> 0)
}

/**
 * Fast O(1) bounded Map cache lookup (zero V8 OrderedHashMap delete/reinsert churn on hit).
 * @template V
 * @param {Map<string, V>} map
 * @param {string} key
 * @returns {V | undefined}
 */
function lruGet(map, key) {
  return map.get(key)
}

/**
 * @template V
 * @param {Map<string, V>} map
 * @param {string} key
 * @param {V} val
 * @param {number} cap
 */
function lruSet(map, key, val, cap) {
  if (!map.has(key) && map.size >= cap) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
  map.set(key, val)
}

/**
 * Checks whether a Kettu session origin is covered by the user's configured sessionScope.
 * @param {string | undefined} origin
 * @param {string} scope
 * @returns {boolean}
 */
function matchesSessionScope(origin, scope) {
  if (scope === 'all_sessions') return true
  if (!origin) return false
  if (scope === 'bots_only') return origin === 'bot_main' || origin === 'bot_work'
  return (
    origin === 'bot_main' ||
    origin === 'bot_work' ||
    origin === 'task' ||
    origin === 'routine' ||
    origin === 'subagent'
  )
}

const SECRET_LEAK_RE =
  /(?:\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w.-]{12,}|-----BEGIN (?:\w+ )?PRIVATE KEY-----|(?:api[_-]?key|password|secret|token)["']?\s*[:=]\s*["']?[a-z0-9+_./=-]{12,}|bearer\s+[\w.-]{12,}|AKIA[A-Z0-9]{16})/i

const PRIVATE_PATH_RE = /(?:\/(?:Users|home)\/[^/\s]+|[a-z]:\\Users\\[^\\\s]+)/i

const VERIFY_ONLY_RE =
  /(?:\bverify[ -]only\b|\bverification[ -]only\b|\[verify\]|仅验证|只做验证|仅验收|测试只读)/i
// @endsection:primitives

// @section:pstack
/**
 * Poteto's 24 pstack engineering principles (selective attachment: never broadcast the full set).
 * @type {Readonly<Record<string, readonly [string, string]>>}
 */
const PSTACK_PRINCIPLES = Object.freeze({
  premise: ['Attack the Premise', 'After two failed approaches, test their shared assumption.'],
  boundary: ['Boundary Discipline', 'Validate external data where it enters.'],
  lever: ['Build the Lever', 'Make repeated work a rerunnable check.'],
  structure: ['Encode Lessons in Structure', 'Move recurring corrections into a guard.'],
  alternatives: ['Exhaust the Design Space', 'Compare alternatives against one acceptance criterion.'],
  experience: ['Experience First', 'Exercise the user-visible path.'],
  number: ['Explain the Number', 'State the threshold and noise floor before measurement.'],
  root: ['Fix Root Causes', 'Find the first incorrect transition.'],
  foundation: ['Foundational Thinking', 'Choose data shapes before control flow.'],
  context: ['Guard the Context Window', 'Share only evidence needed by the next role.'],
  lazy: ['Laziness Protocol', 'Keep each decision in one place.'],
  idempotent: ['Make Operations Idempotent', 'A retry must converge without duplicate effects.'],
  migrate: ['Migrate Callers Then Delete Legacy APIs', 'Switch consumers before removing a contract.'],
  load: ['Minimize Reader Load', 'Reduce the steps needed to understand behavior.'],
  domain: ['Model the Domain', 'Represent valid states explicitly.'],
  unblock: ['Never Block on the Human', 'Continue independent authorized tasks while blocked.'],
  outcome: ['Outcome-Oriented Execution', 'Name the verifiable end state.'],
  prove: ['Prove It Works', 'Read back the actual outcome.'],
  redesign: ['Redesign from First Principles', 'Compare with a design built around this requirement.'],
  isolate: ['Separate Before Serializing Shared State', 'Isolate writers before scheduling them.'],
  units: ['Sequence Verifiable Units', 'Verify each dependency before proceeding.'],
  subtract: ['Subtract Before You Add', 'Remove redundant work before tuning it.'],
  behavior: ['Test Behavior, Not Implementation', 'Probe externally observable behavior.'],
  types: ['Type System Discipline', 'Encode impossible combinations out of the API.'],
})

/**
 * 14 bilingual mode playbooks distilled from poteto's pstack & X Bot orchestration prompts.
 * @type {Readonly<Record<string, { match: RegExp, steps: readonly string[], rules: readonly string[], terms: readonly string[], proof: string, skills: readonly string[] }>>}
 */
const PSTACK_BOOKS = Object.freeze({
  'prose-diet': {
    match:
      /no.prose|memory (?:audit|prun|hygiene)|audit (?:bot )?prose|prose (?:bloat|diet|budget)|ablation|brainmaxxing|(?:audit|prun|slim|trim).{0,24}(?:(?:SOUL|MEMORY|AGENTS|ROLE)\.md|prose|directives|instructions)|(?:SOUL|MEMORY|AGENTS|ROLE)\.md.{0,24}(?:audit|prun|slim|bloat|diet|瘦身|清理|修剪|审计)|记忆.{0,6}(?:瘦身|治理|清理|审计|修剪)|消融|提示词瘦身/i,
    steps: [
      'Inventory UTF-8 bytes and duplicates',
      'Move mechanical rules into hooks/guards',
      'Compare full vs minimal arms blindly',
      'Never auto-delete judgment exceptions',
    ],
    rules: ['structure', 'context', 'lazy'],
    terms: ['context budget (32 KiB)', 'blinded ablation', 'reflect vs meditate'],
    proof: 'Byte audit, structural guard migration, and preserved high-impact judgment',
    skills: ['no-prose-diet'],
  },
  'media-review': {
    match:
      /(?:验收|盲审|复审|复核|质量检查|核对|检验|签收|检查|审查).{0,20}(?:成片|终剪|样片|剪辑版|粗剪|母带|视频交付|交付物)|(?:成片|终剪|样片|粗剪|母带).{0,20}(?:验收|盲审|复审|复核|质量检查|核对|签收|审查|放行)|(?:review|inspect|approve|check).{0,26}(?:final cut|picture lock|video export|screening copy|artifact|deliverable|export)|(?:final cut|video export).{0,24}(?:review|approval|qc)/i,
    steps: [
      'Pin revision and artifact digest',
      'Run deterministic probes with a failing control',
      'Keep blind review isolated from author notes',
      'Report concrete defects before owner sign-off',
    ],
    rules: ['behavior', 'prove', 'boundary'],
    terms: ['artifact digest', 'blind review', 'named failing control'],
    proof: 'Pinned artifact, failing control check, and independent defect list',
    skills: ['empirical-verify'],
  },
  'sound-sync': {
    match:
      /声画|音画|音轨|声轨|混音|底声|底噪|音效|口型|口形|对嘴|响度|(?:画内音|关门声|门铃声|对白|声音|配音).{0,25}(?:帧|对齐|延迟|提前|错位|剪点)|lip[ -]?sync|room tone|foley|(?:audio|sound|dialogue).{0,32}(?:frames?|sync|out of time|drift|lag|delay)|waveform onset/i,
    steps: [
      'Pin fps and time origin',
      'Accumulate signed frame offsets',
      'Protect room tone and tails',
      'Measure pre-cut, post-cut, and end transients',
    ],
    rules: ['number', 'root', 'experience'],
    terms: ['frame offset', 'transient onset', 'misaligned control'],
    proof: 'Measured offsets across cuts and end export with a misaligned control',
    skills: ['empirical-verify'],
  },
  'shot-continuity': {
    match:
      /分镜|反打|轴线|转场|摇镜|景别|镜头连续|镜头衔接|运镜|关键帧|视线方向|角色一致性|(?:服装|人物|画面).{0,16}(?:连贯|一致|穿帮|连续)|reverse (?:angle|shot)|eyeline|storyboard|shot continuity|camera axis|screen direction/i,
    steps: [
      'Lock world-space positions and light',
      'Stage camera axis and motivated cut',
      'Check sampled frames on both sides of cut',
    ],
    rules: ['domain', 'experience', 'prove'],
    terms: ['world-space blocking', 'screen direction', 'eyeline match'],
    proof: 'Sampled frames across cut transitions without axis inversion',
    skills: ['empirical-verify'],
  },
  'story-edit': {
    match:
      /对白|潜台词|台词|旁白|情节|剧本|叙事|剧作|人物动机|故事大纲|dialogue|screenplay|subtext|story beat|voice[ -]?over|character arc/i,
    steps: [
      'Separate character intention from spoken line',
      'Honor locked facts and voice limits',
      'Supply concrete cue inline for small edits',
    ],
    rules: ['subtract', 'alternatives', 'experience'],
    terms: ['subtext', 'locked constraints', 'observable cue'],
    proof: 'Requested copy honoring voice/length bounds without self-grading',
    skills: ['reframe-sharpen'],
  },
  'release-review': {
    match:
      /书面授权|投放许可|(?:发布|上架|投放|预告).{0,18}(?:授权|物料|标题|封面|许可|签字)|(?:封面|标题|海报).{0,20}(?:投放|发布|许可|授权)|publishing rights|written clearance|release sign[ -]?off|campaign launch/i,
    steps: [
      'Verify written scope and real access path',
      'Batch ordinary choices at same revision',
      'Never merge or auto-grant human approvals',
    ],
    rules: ['boundary', 'unblock', 'lazy'],
    terms: ['explicit owner approval', 'choice batching', 'draft isolation'],
    proof: 'Verified scope, separated approval items, and zero unapproved sends',
    skills: ['ketchup-handoff'],
  },
  eval: {
    match: /\beval(?:uation|uate)?\b|cross.judge|blind (?:review|grading)|评测|盲评|盲审|跨厂商/i,
    steps: [
      'Freeze rubric and probes',
      'Anonymize artifacts',
      'Reverse presentation order',
      'Verify judge model-family independence',
    ],
    rules: ['number', 'boundary', 'behavior'],
    terms: ['counterbalancing', 'different model family', 'negative control'],
    proof: 'Paired blind grades, failing control, and independent judge family',
    skills: ['empirical-verify'],
  },
  'perf-issue': {
    match:
      /latency|slow|speed|benchmark|throughput|p95|cold[ -]start|100x|冷启动|性能|延迟|加速|吞吐|变慢|卡顿|耗时/i,
    steps: [
      'Freeze paired baseline',
      'Trace the limiting path',
      'Subtract redundant work',
      'Verify fixed-horizon p95 speedup',
    ],
    rules: ['number', 'subtract', 'prove'],
    terms: ['critical path', 'nearest-rank p95', 'cold vs warm runs'],
    proof: 'Paired sample count (>=20), p95 comparison, and zero error increase',
    skills: ['empirical-verify'],
  },
  research: {
    match:
      /research|investigat|primary source|causal (?:claim|effect)|confound(?:er|ing)|source independence|替代解释|混杂因素|信源|逐字引用|引用自|因果|对照实验|低成本实验|调(?:研|查)|检索|取证|查证|一手|研究/i,
    steps: [
      'Frame two competing explanations',
      'Read primary sources directly',
      'Check dates and contradictions',
      'Separate measured facts from inference',
    ],
    rules: ['boundary', 'alternatives', 'context'],
    terms: ['primary provenance', 'counterevidence', 'measured vs inferred'],
    proof: 'Primary citations, timestamps, explicit uncertainties, and falsifiers',
    skills: ['reframe-sharpen'],
  },
  refactoring: {
    match: /refactor|migrat|restructure|modular|重构|迁移|拆分|模块化/i,
    steps: [
      'Pin observable behavior',
      'Map callers and boundaries',
      'Migrate in reversible slices',
      'Delete obsolete surface after switch',
    ],
    rules: ['migrate', 'load', 'redesign', 'types'],
    terms: ['characterization test', 'observational equivalence', 'least-privilege boundary'],
    proof: 'Verified behavior across migrated callers and clean boundary tests',
    skills: ['pstack-principles', 'empirical-verify'],
  },
  'bug-fix': {
    match: /\b(?:bug|regression|crash|broken|error|fix|fails?)\b|报错|崩溃|修复|故障|回归|异常/i,
    steps: [
      'Reproduce on unchanged inputs',
      'Locate first faulty transition',
      'Repair root cause',
      'Fail before and pass after',
    ],
    rules: ['root', 'premise', 'behavior'],
    terms: ['minimal reproducer', 'regression oracle', 'first bad transition'],
    proof: 'Same failing fixture before and passing after repair',
    skills: ['empirical-verify'],
  },
  swarm: {
    match:
      /multi.agent|parallel|swarm|多\s*(?:agent|智能体|代理|bot)|并行|分片|协同|多人|任务拆分|交接|派单|handoff|assign (?:roles|work)/i,
    steps: [
      'Isolate write scopes before dispatch',
      'Send <=1,600 B delta handoffs only',
      'Batch progress at one front desk',
      'Recheck integrated output independently',
    ],
    rules: ['isolate', 'units', 'context', 'lever'],
    terms: ['disjoint write set', '1,600B delta handoff', 'ketchup front-desk brief'],
    proof: 'Zero overlapping writers, bounded handoff bytes, and integrated verification',
    skills: ['ketchup-handoff', 'poteto-execution-discipline'],
  },
  'autonomous-run': {
    match: /overnight|autonomous|until .{0,30}pass|routine|cron|过夜|通宵|长期自治|持续运行|无人值守|定时/i,
    steps: [
      'Freeze authority and stop conditions',
      'Checkpoint measurable progress',
      'Abort repeated non-progress loops',
      'Lead ketchup brief with blocked decisions',
    ],
    rules: ['idempotent', 'unblock', 'outcome'],
    terms: ['idempotent retry', 'loop breaker', 'ketchup decision brief'],
    proof: 'Bounded retries, verified end state, and separated human approvals',
    skills: ['ketchup-handoff', 'poteto-execution-discipline'],
  },
  feature: {
    match: /feature|implement|build|add|create|功能|实现|开发|新增|构建/i,
    steps: [
      'Define observable acceptance contract',
      'Choose data shapes before control flow',
      'Deliver a vertical verifiable slice',
      'Exercise the real user/caller path',
    ],
    rules: ['foundation', 'domain', 'experience', 'prove'],
    terms: ['data invariants', 'vertical slice', 'negative control'],
    proof: 'Working caller path plus a failing negative control',
    skills: ['pstack-principles', 'empirical-verify'],
  },
})

const ASSIGNED_ROLE_BOOKS = Object.freeze({
  coordinator: 'swarm',
  writer: 'story-edit',
  artist: 'shot-continuity',
  audio: 'sound-sync',
  judge: 'media-review',
  publishing: 'release-review',
  research: 'research',
})
const ROLE_TAG_RE =
  /^\s*(?:#+\s*)?(?:\[([a-z]+)\]|(?:role|desk|assignee|角色)\s*[:=：]\s*([a-z]+)\b)/i

const PSTACK_PLAYBOOK_LIST = /** @type {readonly string[]} */ (
  Object.freeze(Object.keys(PSTACK_BOOKS))
)
const INSPECTION_RE =
  /read[ -]?only|do not (?:edit|modify|change)|inspect only|plan only|只做规划|仅分析|只分析|不改文件|只读|不要(?:改|动|执行|操作)|仅(?:审查|检查|调(?:研|查))|先给.{0,4}方案/i
const GATED_EFFECT_RE =
  /deploy|publish|migration|delete|发版|上线|release|生产|删除|迁移|发布|部署/i
const TRIVIAL_CHAT_RE = /^(?:hi|hello|hey|thanks|thank you|ok|okay|yes|no|你好|谢谢|收到|好的|嗯|在吗)[!！.。?？\s]*$/i
const GOAL_LIMIT = 16384

/** @type {Map<string, { goal: string, override: string, mode: string, ro: boolean, value: any }>} */
const ROUTE_CACHE = new Map()
const ROUTE_CACHE_CAP = 256

/**
 * Routes a prompt/goal through poteto's 14 pstack playbooks with O(1) collision-safe LRU memoization.
 * @param {string} goal
 * @param {string} [override]
 * @param {boolean} [preserveReadOnly]
 */
function pstackRoute(goal, override, preserveReadOnly = true) {
  if (typeof goal !== 'string' || !goal.trim() || goal.length > GOAL_LIMIT) {
    throw new Error('Provide a goal of 1-16384 characters')
  }
  const cleanOverride = override === undefined || override === '' ? '' : String(override)
  if (cleanOverride && !Object.hasOwn(PSTACK_BOOKS, cleanOverride)) {
    throw new Error('Unknown playbook: ' + cleanOverride)
  }
  const key = (preserveReadOnly ? '1:' : '0:') + cleanOverride + ':' + goal.length + ':' + fastHash(goal)
  const hit = lruGet(ROUTE_CACHE, key)
  if (
    hit &&
    hit.goal === goal &&
    hit.override === cleanOverride &&
    hit.ro === preserveReadOnly
  ) {
    return hit.value
  }

  /** @type {string[]} */
  const matches = []
  for (let i = 0; i < PSTACK_PLAYBOOK_LIST.length; i++) {
    const k = PSTACK_PLAYBOOK_LIST[i]
    if (PSTACK_BOOKS[k].match.test(goal)) matches.push(k)
  }
  let assignedPlaybook = ''
  if (!cleanOverride) {
    const nl = goal.indexOf('\n')
    const firstLine = (nl >= 0 ? goal.slice(0, nl) : goal).trimStart().slice(0, 220)
    const tag = ROLE_TAG_RE.exec(firstLine)
    const roleName = (tag?.[1] || tag?.[2] || '').toLowerCase()
    if (roleName && Object.hasOwn(ASSIGNED_ROLE_BOOKS, roleName)) {
      assignedPlaybook =
        ASSIGNED_ROLE_BOOKS[/** @type {keyof typeof ASSIGNED_ROLE_BOOKS} */ (roleName)]
      if (!matches.includes(assignedPlaybook)) matches.unshift(assignedPlaybook)
    }
  }
  const playbook = cleanOverride || assignedPlaybook || matches[0] || 'feature'
  const book = PSTACK_BOOKS[playbook]
  const readOnly = preserveReadOnly && INSPECTION_RE.test(goal)
  const verifyOnly = preserveReadOnly && VERIFY_ONLY_RE.test(goal)
  const gated = playbook === 'release-review' || GATED_EFFECT_RE.test(goal)
  const scope = readOnly ? 'read-only' : verifyOnly ? 'verify-only' : gated ? 'review-external-effects' : 'preserve-scope'
  const steps = readOnly
    ? ['Inspect permitted inputs only', 'Identify a falsifier', 'Report findings without editing files']
    : verifyOnly
      ? ['Freeze existing probes', 'Run checks without weakening tests', 'Report measured observations and limits']
      : !matches.length && !cleanOverride
        ? ['State observable target', 'Preserve constraints and verify outcome']
        : [...book.steps]
  const evidence = readOnly
    ? 'Primary observations, limits, and proposed reproduction (zero mutations)'
    : verifyOnly
      ? 'Unmodified probe results, negative control, and explicit unverified edges'
      : book.proof

  const principles = book.rules.map((r) => PSTACK_PRINCIPLES[r][0])
  const guidance = book.rules.map((r) => PSTACK_PRINCIPLES[r][1])
  const value = {
    origin: 'poteto/pstack',
    playbook,
    tier: gated ? 'high' : playbook === 'feature' ? 'standard' : 'investigate',
    scope,
    source: cleanOverride ? 'explicit' : assignedPlaybook ? 'assigned' : matches.length ? 'matched' : 'fallback',
    secondary: matches.filter((k) => k !== playbook),
    principles,
    guidance,
    steps,
    evidence,
    skills: [...book.skills],
  }
  lruSet(
    ROUTE_CACHE,
    key,
    { goal, override: cleanOverride, mode: 'route', ro: preserveReadOnly, value },
    ROUTE_CACHE_CAP,
  )
  return value
}

/**
 * Reframes and sharpens an ambiguous goal using poteto's pstack domain vocabulary and falsifier prompt.
 * @param {string} goal
 * @param {string} [override]
 * @param {boolean} [preserveReadOnly]
 */
function pstackSharpen(goal, override, preserveReadOnly = true) {
  const plan = pstackRoute(goal, override, preserveReadOnly)
  const domain = PSTACK_BOOKS[plan.playbook].terms.join(', ')
  return {
    origin: 'poteto/pstack (reframe-and-sharpen)',
    playbook: plan.playbook,
    domain,
    principles: plan.principles,
    prompt: [
      goal.trim(),
      'Authority & scope: ' + plan.scope + ' (' + plan.principles.join(' · ') + ').',
      'Focus vocabulary: ' + domain + '.',
      'Execution path: ' + plan.steps.join(' -> ') + '.',
      'Acceptance proof: ' + plan.evidence + '. State what observation would falsify your conclusion.',
    ].join('\n'),
    executed: false,
  }
}

/** @type {Map<string, { playbook: string, scope: string, bytes: number, header: string, principles: string[] } | null>} */
const BRIEF_LEAN_RO_CACHE = new Map()
/** @type {Map<string, { playbook: string, scope: string, bytes: number, header: string, principles: string[] } | null>} */
const BRIEF_OTHER_CACHE = new Map()
const BRIEF_CACHE_CAP = 256

/**
 * Precomputed immutable contract templates keyed by `${playbook}|${mode}|${scope}|${isFallback ? 1 : 0}`
 * so uncached `pstackBrief` turns perform zero string concatenations or UTF-8 byte rescans.
 * @type {Map<string, { playbook: string, scope: string, bytes: number, header: string, principles: string[] }>}
 */
const BRIEF_TEMPLATES = (() => {
  const map = new Map()
  const modes = /** @type {const} */ (['lean', 'standard'])
  const scopes = /** @type {const} */ ([
    'read-only',
    'verify-only',
    'review-external-effects',
    'preserve-scope',
  ])
  for (let i = 0; i < PSTACK_PLAYBOOK_LIST.length; i++) {
    const playbook = PSTACK_PLAYBOOK_LIST[i]
    const book = PSTACK_BOOKS[playbook]
    const principles = /** @type {string[]} */ (
      Object.freeze(book.rules.map((r) => PSTACK_PRINCIPLES[r][0]))
    )
    const fallbacks = playbook === 'feature' ? [false, true] : [false]
    for (const isFallback of fallbacks) {
      for (const effScope of scopes) {
        const effSteps =
          effScope === 'read-only'
            ? ['Inspect permitted inputs only', 'Identify a falsifier', 'Report findings without editing files']
            : effScope === 'verify-only'
              ? ['Freeze existing probes', 'Run checks without weakening tests', 'Report measured observations and limits']
              : isFallback
                ? ['State observable target', 'Preserve constraints and verify outcome']
                : [...book.steps]
        const effEvidence =
          effScope === 'read-only'
            ? 'Primary observations, limits, and proposed reproduction (zero mutations)'
            : effScope === 'verify-only'
              ? 'Unmodified probe results, negative control, and explicit unverified edges'
              : book.proof
        const tag =
          effScope === 'read-only'
            ? 'READ-ONLY (no file/state edits)'
            : effScope === 'verify-only'
              ? 'VERIFY-ONLY (do not weaken tests)'
              : effScope === 'review-external-effects'
                ? 'GATED (confirm before external effects)'
                : 'preserve scope'
        for (const mode of modes) {
          let header
          if (mode === 'lean') {
            header =
              '[BotStack · poteto/pstack:' +
              playbook +
              '] ' +
              tag +
              ' | Principles: ' +
              principles.slice(0, 3).join(', ') +
              ' | Proof: ' +
              effEvidence +
              '.'
            if (utf8Bytes(header) > 240) {
              header =
                '[BotStack · poteto/pstack:' +
                playbook +
                '] ' +
                tag +
                ' | ' +
                principles.slice(0, 2).join(', ') +
                '.'
            }
          } else {
            header =
              '[BotStack · poteto/pstack:' +
              playbook +
              '] ' +
              tag +
              '\nPrinciples: ' +
              principles.join(' · ') +
              '\nSteps: ' +
              effSteps.join(' -> ') +
              '\nProof: ' +
              effEvidence +
              '.'
            if (utf8Bytes(header) > 384) {
              header =
                '[BotStack · poteto/pstack:' +
                playbook +
                '] ' +
                tag +
                ' | ' +
                principles.join(' · ') +
                ' | ' +
                effSteps.slice(0, 3).join(' -> ') +
                '.'
            }
          }
          map.set(
            playbook + '|' + mode + '|' + effScope + '|' + (isFallback ? '1' : '0'),
            Object.freeze({
              playbook,
              scope: effScope,
              bytes: utf8Bytes(header),
              header,
              principles,
            }),
          )
        }
      }
    }
  }
  return map
})()

/**
 * Compiles a bounded <=240B (lean) or <=384B (standard) pstack attachment header for session.beforeSend.
 * Returns null if the message already has a BotStack header or is trivial conversational filler.
 * @param {string} rawText
 * @param {'lean' | 'standard'} [mode]
 * @param {boolean} [preserveReadOnly]
 * @returns {{ playbook: string, scope: string, bytes: number, header: string, principles: string[] } | null}
 */
function pstackBrief(rawText, mode = 'lean', preserveReadOnly = true) {
  if (typeof rawText !== 'string') return null
  const effMode = mode === 'standard' ? 'standard' : 'lean'
  const useFastMap = effMode === 'lean' && preserveReadOnly
  const cacheable = rawText.length <= 512
  if (cacheable) {
    if (useFastMap) {
      const hit = BRIEF_LEAN_RO_CACHE.get(rawText)
      if (hit !== undefined) return hit
    } else {
      const otherKey = (effMode === 'standard' ? 'S' : 'L') + (preserveReadOnly ? '1:' : '0:') + rawText
      const hit = BRIEF_OTHER_CACHE.get(otherKey)
      if (hit !== undefined) return hit
    }
  }
  const storeBrief = (/** @type {{ playbook: string, scope: string, bytes: number, header: string, principles: string[] } | null} */ val) => {
    if (cacheable) {
      if (useFastMap) {
        if (BRIEF_LEAN_RO_CACHE.size >= BRIEF_CACHE_CAP) {
          const oldest = BRIEF_LEAN_RO_CACHE.keys().next().value
          if (oldest !== undefined) BRIEF_LEAN_RO_CACHE.delete(oldest)
        }
        BRIEF_LEAN_RO_CACHE.set(rawText, val)
      } else {
        const otherKey = (effMode === 'standard' ? 'S' : 'L') + (preserveReadOnly ? '1:' : '0:') + rawText
        if (BRIEF_OTHER_CACHE.size >= BRIEF_CACHE_CAP) {
          const oldest = BRIEF_OTHER_CACHE.keys().next().value
          if (oldest !== undefined) BRIEF_OTHER_CACHE.delete(oldest)
        }
        BRIEF_OTHER_CACHE.set(otherKey, val)
      }
    }
    return val
  }
  const trimmed = rawText.trim()
  if (!trimmed || trimmed.startsWith('[BotStack')) {
    return storeBrief(null)
  }
  if (effMode === 'lean' && trimmed.length <= 24 && TRIVIAL_CHAT_RE.test(trimmed)) {
    return storeBrief(null)
  }
  const isLong = trimmed.length > GOAL_LIMIT
  const scoped = !isLong
    ? trimmed
    : trimmed.slice(0, GOAL_LIMIT - 4097) + ' ' + trimmed.slice(-4096)

  // Fast first-match playbook classification (skips unused secondary playbook array & double hashing)
  let assignedPlaybook = ''
  const c0 = scoped.charCodeAt(0)
  if (
    c0 === 35 || // #
    c0 === 91 || // [
    (c0 | 32) === 114 || // r / R (role)
    (c0 | 32) === 100 || // d / D (desk)
    (c0 | 32) === 97 || // a / A (assignee)
    c0 === 0x89d2 // 角
  ) {
    const nl = scoped.indexOf('\n')
    const firstLine = (nl >= 0 ? scoped.slice(0, nl) : scoped).slice(0, 220)
    const tag = ROLE_TAG_RE.exec(firstLine)
    const roleName = (tag?.[1] || tag?.[2] || '').toLowerCase()
    if (roleName && Object.hasOwn(ASSIGNED_ROLE_BOOKS, roleName)) {
      assignedPlaybook =
        ASSIGNED_ROLE_BOOKS[/** @type {keyof typeof ASSIGNED_ROLE_BOOKS} */ (roleName)]
    }
  }

  let matchedPlaybook = assignedPlaybook
  if (!matchedPlaybook) {
    for (let i = 0; i < PSTACK_PLAYBOOK_LIST.length; i++) {
      const k = PSTACK_PLAYBOOK_LIST[i]
      if (PSTACK_BOOKS[k].match.test(scoped)) {
        matchedPlaybook = k
        break
      }
    }
  }
  const isFallback = !matchedPlaybook
  const playbook = matchedPlaybook || 'feature'
  const probeTarget = isLong ? trimmed : scoped
  const readOnly = preserveReadOnly && INSPECTION_RE.test(probeTarget)
  const verifyOnly = !readOnly && preserveReadOnly && VERIFY_ONLY_RE.test(probeTarget)
  const gated =
    !readOnly && !verifyOnly && (playbook === 'release-review' || GATED_EFFECT_RE.test(probeTarget))
  const effScope = readOnly
    ? 'read-only'
    : verifyOnly
      ? 'verify-only'
      : gated
        ? 'review-external-effects'
        : 'preserve-scope'
  const result =
    BRIEF_TEMPLATES.get(
      playbook + '|' + effMode + '|' + effScope + '|' + (isFallback ? '1' : '0'),
    ) ?? null
  return storeBrief(result)
}
// @endsection:pstack

// @section:context
const EXEMPT_MEDIA_RE =
  /(?:publish\/[^\s'"]*\/(?:candidates|covers)\/|cover_(?:4x3|16x9|3x4)_|assets\/brand\/|[\\/]library[\\/])/i
const DIRECT_IMAGE_TOOL_RE = /(?:view_image|read_file|view_file|open_image|read_media)/i
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp)$/i
const SHELL_TOOL_RE = /bash|shell|exec|terminal|command/i

const NON_DISPATCH_BIN_RE =
  /^(?:gh|glab|hub|tea|git|curl|wget|http|xh|jq|mocha|vitest|jest|pytest)(?:\.exe)?$/i
const AGENT_DISPATCH_BIN_RE =
  /^(?:kettu|orca(?:-dev|-ide)?|claude(?:-code)?|codex|gemini|pi|rex|agent|bot|botstack|\$(?:\{)?(?:orca|orca_cli_command|kettu)(?:\})?)(?:\.exe)?$/i
const DISPATCH_SUBCMD_RE =
  /^(?:dispatch|handoff|orchestration|send|reply|delegate|spawn|launch|subagent|task-create|task-update|worktree)$/i

/**
 * Inspects shell CLI dispatches for oversized inline --prompt / --body / --spec handoffs.
 * Excludes VCS/HTTP tools (such as `gh pr create --body`) so normal PR/issue creation never false-positives.
 * @param {string} cmd
 * @returns {{ flag: string, bytes: number } | null}
 */
function inspectInlineDispatch(cmd) {
  if (!cmd || (cmd.indexOf('--prompt') < 0 && cmd.indexOf('--body') < 0 && cmd.indexOf('--spec') < 0)) {
    return null
  }
  /** @type {{ flag: string, bytes: number } | null} */
  let best = null
  const flags = ['--prompt', '--body', '--spec']
  for (const seg of tokenizeShell(cmd)) {
    let i = 0
    while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
    if (i >= seg.length) continue
    while (i < seg.length && /^(?:env|command|nohup|time)$/.test(seg[i])) {
      i++
      while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
    }
    if (i >= seg.length) continue
    const rawBin = seg[i]
    const slash = Math.max(rawBin.lastIndexOf('/'), rawBin.lastIndexOf('\\'))
    const bin = (slash >= 0 ? rawBin.slice(slash + 1) : rawBin).toLowerCase()
    if (NON_DISPATCH_BIN_RE.test(bin)) continue
    const isAgentCmd =
      AGENT_DISPATCH_BIN_RE.test(bin) ||
      (i + 1 < seg.length && DISPATCH_SUBCMD_RE.test(seg[i + 1])) ||
      (i + 2 < seg.length && DISPATCH_SUBCMD_RE.test(seg[i + 2]))
    for (let j = i + 1; j < seg.length; j++) {
      const arg = seg[j]
      let flag = ''
      let val = ''
      let matched = false
      if (arg === '--prompt' || (isAgentCmd && (arg === '--body' || arg === '--spec'))) {
        if (j + 1 < seg.length) {
          flag = arg
          val = seg[++j]
          matched = true
        }
      } else {
        for (let f = 0; f < flags.length; f++) {
          if (!isAgentCmd && flags[f] !== '--prompt') continue
          const prefix = flags[f] + '='
          if (arg.startsWith(prefix)) {
            flag = flags[f]
            val = arg.slice(prefix.length)
            matched = true
            break
          }
        }
      }
      if (!matched) continue
      const bytes = utf8Bytes(val)
      if (!best || bytes > best.bytes) best = { flag, bytes }
    }
  }
  return best
}

/**
 * Detects lossless PNG reads and multimodal image bursts that trigger >150k TTFT cache cliffs.
 * @param {string} tool
 * @param {string} kind
 * @param {string | null} command
 * @param {readonly string[]} paths
 * @returns {{ kind: 'png' | 'image', count: number, reason?: string } | null}
 */
function inspectMediaBloat(tool, kind, command, paths) {
  const cmd = command || ''
  if (cmd && /\bALLOW_REVIEW_(?:PNG|MEDIA)=1\b/.test(cmd)) return null
  if (paths && paths.length > 0 && (kind === 'read' || DIRECT_IMAGE_TOOL_RE.test(tool))) {
    let imgCount = 0
    let nonExemptPng = false
    for (let i = 0; i < paths.length; i++) {
      const p = paths[i]
      if (!p || !IMAGE_EXT_RE.test(p)) continue
      imgCount++
      if (/\.png$/i.test(p) && !EXEMPT_MEDIA_RE.test(p)) nonExemptPng = true
    }
    if (nonExemptPng) {
      return {
        kind: 'png',
        count: imgCount,
        reason:
          '[BotStack · Guard the Context Window] Lossless .png read detected. Convert review screenshots to compressed JPEG/WebP (<=1600px) or delegate bulk visual QA to a subagent returning text.',
      }
    }
    if (imgCount > 0) return { kind: 'image', count: imgCount }
  }
  if (cmd && (kind === 'execute' || SHELL_TOOL_RE.test(tool))) {
    if (cmd.indexOf('make_review_img') >= 0) return null
    if (cmd.indexOf('view_image') < 0 && cmd.indexOf('data:image/') < 0) return null
    const direct = (cmd.match(/\bview_image\s*\(|data:image\/(?:png|jpe?g|webp)/gi) || []).length
    if (direct === 0) return null
    const hasPng =
      /data:image\/png/i.test(cmd) || (/\.png\b/i.test(cmd) && !EXEMPT_MEDIA_RE.test(cmd))
    if (hasPng) {
      return {
        kind: 'png',
        count: direct,
        reason:
          '[BotStack · Guard the Context Window] Inline lossless PNG inspection detected. Pack to compressed JPEG (<=1600px) to avoid prompt-cache TTFT cliffs.',
      }
    }
    return { kind: 'image', count: direct }
  }
  return null
}

/**
 * Builds poteto's ketchup front-desk handoff checkpoint advisory when context pressure spikes.
 * @param {'prepare' | 'handoff' | 'cliff'} level
 * @param {number} tokens
 * @param {number} budgetBytes
 * @returns {string}
 */
function buildKetchupAdvisory(level, tokens, budgetBytes) {
  const k = Math.round(tokens / 1000) + 'k'
  if (level === 'cliff') {
    return (
      '[BotStack · poteto/ketchup] Compaction drop detected (post-cliff ' +
      k +
      ' tokens). Verify locked constraints before continuing, and summarize open blockers in <=' +
      budgetBytes +
      ' B (Decision, Owner, Evidence Gap, Next Safe Action).'
    )
  }
  if (level === 'handoff') {
    return (
      '[BotStack · poteto/ketchup] Context reached ' +
      k +
      ' tokens (handoff threshold). Finish current atomic check and emit a <=' +
      budgetBytes +
      ' B delta handoff: Goal | Locks | Verified Evidence | Open Risk | Next Probe | Stop Condition.'
    )
  }
  return (
    '[BotStack · poteto/ketchup] Context at ' +
    k +
    ' tokens (prepare threshold). Avoid bulk file/image dumps; prepare a <=' +
    budgetBytes +
    ' B checkpoint after this step.'
  )
}
// @endsection:context

// @section:shellwrite
/**
 * Linear O(N) shell tokenizer without backtracking regexes.
 * @param {string} cmd
 * @returns {string[][]}
 */
function tokenizeShell(cmd) {
  /** @type {string[][]} */
  const segments = []
  /** @type {string[]} */
  let cur = []
  let tok = ''
  let hasTok = false
  let quote = ''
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
  for (let i = 0, len = cmd.length; i < len; i++) {
    const ch = cmd[i]
    if (quote === "'") {
      if (ch === "'") quote = ''
      else tok += ch
      continue
    }
    if (quote === '"') {
      if (ch === '"') quote = ''
      else if (ch === '\\' && i + 1 < len && '"\\$`\n'.includes(cmd[i + 1])) tok += cmd[++i]
      else tok += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      hasTok = true
      continue
    }
    if (ch === '\\' && i + 1 < len) {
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
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      pushTok()
      continue
    }
    tok += ch
    hasTok = true
  }
  pushSeg()
  return segments
}

/**
 * Quote-aware O(N) detector for shell redirections and file-mutating commands targeting paths
 * matched by `targetRe`. Ignores fd duplications (`2>&1`), `/dev/null`, quoted arrows (`"a -> b"`),
 * redirects to unrelated files (`git diff AGENTS.md > /tmp/out.patch`), and backup reads (`cp MEMORY.md /tmp/bak`).
 * @param {string} cmd
 * @param {RegExp} targetRe
 * @returns {{ kind: 'overwrite' | 'append' | 'edit', target: string } | null}
 */
function inspectShellPathWrites(cmd, targetRe) {
  if (!cmd) return null
  // 1. Scan unquoted redirection operators (`>`, `>|`, `&>`, `>>`, `&>>`) and extract target token
  let quote = ''
  const len = cmd.length
  for (let i = 0; i < len; i++) {
    const ch = cmd[i]
    if (quote === "'") {
      if (ch === "'") quote = ''
      continue
    }
    if (quote === '"') {
      if (ch === '"') quote = ''
      else if (ch === '\\' && i + 1 < len) i++
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      continue
    }
    if (ch === '\\' && i + 1 < len) {
      i++
      continue
    }
    if (ch === '#') {
      // Unquoted shell comment runs to end of line
      while (i < len && cmd[i] !== '\n') i++
      continue
    }
    if (ch !== '>') continue
    const prev = i > 0 ? cmd[i - 1] : ''
    // Skip `->` or `=>` unquoted tokens when part of an expression/flag
    if (prev === '-' || prev === '=') continue
    let isAppend = false
    let cursor = i + 1
    if (cursor < len && cmd[cursor] === '>') {
      isAppend = true
      cursor++
    } else if (cursor < len && cmd[cursor] === '|') {
      cursor++
    } else if (cursor < len && cmd[cursor] === '&') {
      // `2>&1` or `>&2` fd duplication (or `>& file` in bash when not digits/-)
      let fdEnd = cursor + 1
      if (fdEnd < len && cmd[fdEnd] === '-') {
        i = fdEnd
        continue
      }
      while (fdEnd < len && cmd.charCodeAt(fdEnd) >= 48 && cmd.charCodeAt(fdEnd) <= 57) fdEnd++
      if (fdEnd > cursor + 1 && (fdEnd >= len || /[\s;|&)]/.test(cmd[fdEnd]))) {
        i = fdEnd - 1
        continue
      }
      cursor++
    }
    while (cursor < len && (cmd[cursor] === ' ' || cmd[cursor] === '\t')) cursor++
    if (cursor >= len) break
    let target = ''
    let tQuote = ''
    while (cursor < len) {
      const tc = cmd[cursor]
      if (tQuote === "'") {
        if (tc === "'") tQuote = ''
        else target += tc
        cursor++
        continue
      }
      if (tQuote === '"') {
        if (tc === '"') tQuote = ''
        else if (tc === '\\' && cursor + 1 < len) target += cmd[++cursor]
        else target += tc
        cursor++
        continue
      }
      if (tc === "'" || tc === '"') {
        tQuote = tc
        cursor++
        continue
      }
      if (tc === '\\' && cursor + 1 < len) {
        target += cmd[++cursor]
        cursor++
        continue
      }
      if (tc === ' ' || tc === '\t' || tc === '\r' || tc === '\n' || tc === ';' || tc === '|' || tc === '&' || tc === ')' || tc === '>') {
        break
      }
      target += tc
      cursor++
    }
    i = cursor - 1
    if (!target || target === '/dev/null' || target === 'nul') continue
    if (targetRe.test(target)) {
      return { kind: isAppend ? 'append' : 'overwrite', target }
    }
  }

  // 2. Scan mutating shell utilities per command segment (`rm`, `unlink`, `truncate`, `tee`, `sed -i`, `perl -pi`, `mv`, `cp`)
  let appendHit = /** @type {{ kind: 'overwrite' | 'append' | 'edit', target: string } | null} */ (null)
  const segments = cmd.indexOf('\n') >= 0 || /;|&&|\||["'\\]|\b(?:rm|unlink|truncate|tee|sed|perl|ruby|mv|cp|install)\b/.test(cmd)
    ? tokenizeShell(cmd)
    : []
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s]
    let i = 0
    while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) i++
    while (i < seg.length && /^(?:sudo|env|command|nohup|xargs)$/.test(seg[i])) {
      i++
      while (i < seg.length && (seg[i].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i]))) i++
    }
    if (i >= seg.length) continue
    const rawBin = seg[i]
    const slash = Math.max(rawBin.lastIndexOf('/'), rawBin.lastIndexOf('\\'))
    const bin = (slash >= 0 ? rawBin.slice(slash + 1) : rawBin).toLowerCase()
    const rest = seg.slice(i + 1)

    if (bin === 'rm' || bin === 'unlink' || bin === 'truncate') {
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j]
        if (a === '-s' || a === '--size' || a === '-r' && bin === 'truncate') {
          if (bin === 'truncate') j++
          continue
        }
        if (a.startsWith('-') && a !== '--') continue
        if (a !== '--' && targetRe.test(a)) return { kind: 'overwrite', target: a }
      }
    } else if (bin === 'tee') {
      let isAppend = false
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j]
        if (a === '-a' || a === '--append' || /^-[A-Za-z]*a/.test(a)) {
          isAppend = true
          continue
        }
        if (a.startsWith('-')) continue
        if (targetRe.test(a)) {
          if (!isAppend) return { kind: 'overwrite', target: a }
          appendHit = { kind: 'append', target: a }
        }
      }
    } else if (bin === 'sed') {
      let inPlace = false
      let explicitScript = false
      /** @type {string[]} */
      const positional = []
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j]
        if (a === '-i') {
          inPlace = true
          if (j + 1 < rest.length && rest[j + 1] === '') j++
          continue
        }
        if (a === '--in-place' || a.startsWith('--in-place=') || /^-[A-Za-z]*i/.test(a)) {
          inPlace = true
          continue
        }
        if (a === '-e' || a === '--expression' || a === '-f' || a === '--file') {
          explicitScript = true
          j++
          continue
        }
        if (a.startsWith('--expression=') || a.startsWith('--file=')) {
          explicitScript = true
          continue
        }
        if (a.startsWith('-') && a !== '--') continue
        if (a !== '--') positional.push(a)
      }
      if (inPlace) {
        const targets = explicitScript ? positional : positional.slice(1)
        for (let j = 0; j < targets.length; j++) {
          if (targetRe.test(targets[j])) return { kind: 'edit', target: targets[j] }
        }
      }
    } else if (bin === 'perl' || bin === 'ruby') {
      let inPlace = false
      for (let j = 0; j < rest.length; j++) {
        if (/^-[A-Za-z]*i/.test(rest[j])) inPlace = true
      }
      if (inPlace) {
        for (let j = 0; j < rest.length; j++) {
          const a = rest[j]
          if (a === '-e' || a === '-E') {
            j++
            continue
          }
          if (a.startsWith('-')) continue
          if (targetRe.test(a)) return { kind: 'edit', target: a }
        }
      }
    } else if (bin === 'mv') {
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j]
        if (a === '-t' || a === '--target-directory') {
          j++
          if (j < rest.length && targetRe.test(rest[j])) return { kind: 'overwrite', target: rest[j] }
          continue
        }
        if (a.startsWith('-') && a !== '--') continue
        if (a !== '--' && targetRe.test(a)) return { kind: 'overwrite', target: a }
      }
    } else if (bin === 'cp' || bin === 'install') {
      /** @type {string[]} */
      const positional = []
      let targetDir = ''
      for (let j = 0; j < rest.length; j++) {
        const a = rest[j]
        if (a === '-t' || a === '--target-directory') {
          targetDir = rest[++j] || ''
          continue
        }
        if (a.startsWith('--target-directory=')) {
          targetDir = a.slice('--target-directory='.length)
          continue
        }
        if (a.startsWith('-') && a !== '--') continue
        if (a !== '--') positional.push(a)
      }
      const dest = targetDir || (positional.length >= 2 ? positional[positional.length - 1] : '')
      if (dest && targetRe.test(dest)) return { kind: 'overwrite', target: dest }
    }
  }
  return appendHit
}
// @endsection:shellwrite

// @section:execution
const DESTRUCTIVE_CMD_RE =
  /\b(?:rm\s+(?:-[A-Za-z]*r[A-Za-z]*\s+(?:-[A-Za-z]+\s+)*|--recursive\s+(?:--\S+\s+|-[A-Za-z]+\s+)*|-[A-Za-z]*f[A-Za-z]*\s+-[A-Za-z]*r[A-Za-z]*\s+)(?:--no-preserve-root\s+)?(?:\/\*?|~(?:\/\*?)?|\$(?:HOME|\{HOME\})(?:\/\*?)?)(?:\s|[;|&]|$)|git\s+(?:reset\s+--hard|clean\s+-[A-Za-z]*f)|git\s+push\b[^\n;|&]*(?:\s(?:--force(?:-with-lease)?|-f)(?:\s|$)|\s\+[A-Za-z0-9_./-]+)|mkfs(?:\.\w+)?\s)/i
const TEST_FILE_RE =
  /(?:\btests?[\\/]|__tests__|[.](?:spec|test)[.][a-z0-9]+$|(?:^|[\\/])test_[^\\/]+\.py$|_test\.(?:py|go|rs)$)/i
const SHELL_WRITE_RE = /(?:>>?|sed\s+-i|perl\s+-pi|\b(?:rm|mv|cp|tee|truncate)\s)/
const EDIT_TOOL_RE = /edit|write|patch|delete|replace|create_file/i

/**
 * Escapes regex metacharacters.
 * @param {string} s
 * @returns {string}
 */
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Parses a comma- or newline-separated user setting into unique trimmed tokens.
 * @param {string} raw
 * @returns {string[]}
 */
function parseRuleList(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return []
  const seen = new Set()
  const out = []
  const parts = raw.split(/[,\r\n]+/)
  for (let i = 0; i < parts.length && out.length < 128; i++) {
    const item = parts[i].trim()
    if (item && item.length <= 128 && !seen.has(item.toLowerCase())) {
      seen.add(item.toLowerCase())
      out.push(item)
    }
  }
  return out
}

/**
 * O(1) char-code check matching `[\w.#-]` without regex lookbehinds,
 * ensuring 100% QuickJS / JavaScriptCore / V8 ES2022 compatibility.
 * @param {number} c
 * @returns {boolean}
 */
function isPolicyPrevTokenChar(c) {
  return (
    (c >= 48 && c <= 57) || // 0-9
    (c >= 65 && c <= 90) || // A-Z
    (c >= 97 && c <= 122) || // a-z
    c === 95 || // _
    c === 46 || // .
    c === 35 || // #
    c === 45 // -
  )
}

/**
 * Pre-compiles bannedModels, bannedEfforts, and bannedRules into a single-pass fast-reject DFA
 * plus lookbehind-free category matchers. Compiled once per settings change instead of per call.
 * @param {string} rawModels
 * @param {string} rawEfforts
 * @param {string} rawRules
 */
function compilePolicy(rawModels, rawEfforts, rawRules) {
  const models = parseRuleList(rawModels)
  const efforts = parseRuleList(rawEfforts)
  const rules = parseRuleList(rawRules)
  const all = [...models, ...efforts, ...rules].sort((a, b) => b.length - a.length)
  if (!all.length) {
    return {
      empty: true,
      fastRe: /** @type {RegExp | null} */ (null),
      categories: /** @type {readonly { code: string, re: RegExp }[]} */ ([]),
    }
  }
  const fastRe = new RegExp('(?:' + all.map(escapeRegex).join('|') + ')', 'i')
  /** @type {{ code: string, re: RegExp }[]} */
  const categories = []
  for (const [code, list] of /** @type {const} */ ([
    ['model', models],
    ['effort', efforts],
    ['rule', rules],
  ])) {
    if (list.length) {
      const ordered = [...list].sort((a, b) => b.length - a.length)
      categories.push({
        code,
        re: new RegExp('(?:' + ordered.map(escapeRegex).join('|') + ')(?![\\w-]|\\.\\w)', 'gi'),
      })
    }
  }
  return { empty: false, fastRe, categories }
}

const EXPLICIT_ASSIGN_BEFORE_RE =
  /(?:使用|启用|选择|派发|改为|切换为|指派|\buse|\bassign|\b(?:model|effort)\s*=)\s*[`'"]?$/i
const BANNED_LIST_BEFORE_RE =
  /(?:常规禁|禁用|严禁|禁止使用|禁用模型|\bbanned)(?:[\s`'"：:]*[a-zA-Z0-9_.-]+[\s`'"]*(?:、|,\s*|\s+or\s+))*[\s`'"：:]*$/i
const OLD_MODEL_AFTER_RE =
  /^[\s`'"]*(?:(?:已|现已)?(?:淘汰|撤销|禁用|废弃|停用)|(?:切换|迁移|升级|更换)(?:为|到|至)|\b(?:retired|deprecated|banned|disabled)\b)/i
const NEGATION_BEFORE_RE =
  /(?:禁止|禁用|严禁|不得|不用|不要|不可|不挂|停用|撤销|废弃|覆盖旧版|0\s*%|\b(?:ban(?:ned)?|never|avoid|not|disable[d]?|obsolete|revoke[d]?|replace)\b)\s*(?:(?:再|使用|启用|选择|指定|挂|模型|use|using|model|effort|of|the)\s*)*[:：=\s"'`]*$/i
const DEPRECATED_AFTER_RE =
  /^[\s`'"]*(?:(?:low|medium|high|xhigh|max|ultra)\s*)?(?:改为|改用|转为|→|->|已废弃|已撤销|已淘汰|retired|deprecated|banned|disabled)/i
const EFFORT_CONTEXT_RE =
  /(?:--effort\b|effort|推理|强度|使用|指定|设为|改为|\b[\w.-]+-\w+)\s*[:：=\s"'`]*$/i

/**
 * Lints text/command against a pre-compiled policy automaton.
 * Clean inputs exit in one C-level RegExp scan (~300ns) with zero line splitting or allocations.
 * @param {string} text
 * @param {ReturnType<typeof compilePolicy>} compiled
 * @returns {{ line: number, code: string, match: string }[]}
 */
function lintWithCompiledPolicy(text, compiled) {
  if (!text || compiled.empty || !compiled.fastRe || !compiled.fastRe.test(text)) return []
  /** @type {{ line: number, code: string, match: string }[]} */
  const violations = []
  const lines = text.split(/\r?\n/)
  for (let c = 0; c < compiled.categories.length; c++) {
    const { code, re } = compiled.categories[c]
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      re.lastIndex = 0
      let m
      while ((m = re.exec(line)) !== null) {
        const idx = m.index
        if (idx > 0 && isPolicyPrevTokenChar(line.charCodeAt(idx - 1))) {
          re.lastIndex = idx + 1
          continue
        }
        const before =
          line
            .slice(Math.max(0, idx - 192), idx)
            .split(/[,，;；。!?！？|]|\b(?:but|then|instead)\b|但是|改为|改用|转为/i)
            .at(-1) || ''
        const after = line.slice(idx + m[0].length, idx + m[0].length + 96)
        const explicitFlag = /--(?:model|effort)(?:\s*=\s*|\s+)["'`]?$/i.test(before)
        const explicitAssign = explicitFlag || EXPLICIT_ASSIGN_BEFORE_RE.test(before)
        const oldModel =
          code === 'model' &&
          ((!explicitAssign && OLD_MODEL_AFTER_RE.test(after)) || BANNED_LIST_BEFORE_RE.test(before))
        if (
          !explicitFlag &&
          (oldModel ||
            NEGATION_BEFORE_RE.test(before) ||
            (!explicitAssign && DEPRECATED_AFTER_RE.test(after)))
        ) {
          continue
        }
        if (code === 'effort' && !explicitFlag) {
          if (/^\s*\(/.test(after)) continue
          const bareLine = line.trim().toLowerCase() === m[0].toLowerCase()
          if (!bareLine && !EFFORT_CONTEXT_RE.test(before)) continue
        }
        violations.push({ line: i + 1, code, match: m[0] })
        break
      }
    }
  }
  return violations.sort((a, b) => a.line - b.line)
}

let lastSigTool = ''
let lastSigKind = ''
let lastSigCmd = ''
let lastSigPaths = ''
let lastSigOut = ''

/**
 * Computes O(1) bounded tool-call signature for sliding-window loop breaking.
 * @param {{ tool: string, kind?: string, command?: string | null, paths?: readonly string[] }} req
 * @returns {string}
 */
function toolSignature(req) {
  const cmd = req.command || ''
  const kind = req.kind || ''
  const p0 = req.paths && req.paths.length === 1 ? req.paths[0] : req.paths && req.paths.length ? req.paths.join('\0') : ''
  if (req.tool === lastSigTool && kind === lastSigKind && cmd === lastSigCmd && p0 === lastSigPaths) {
    return lastSigOut
  }
  const out = req.tool + '|' + kind + '|' + fastHash(cmd) + '|' + (p0.length <= 64 ? p0 : fastHash(p0))
  lastSigTool = req.tool
  lastSigKind = kind
  lastSigCmd = cmd
  lastSigPaths = p0
  lastSigOut = out
  return out
}
// @endsection:execution

// @section:prose
const EXPIRY_RE = /(?:expires?|until|截至|过期)\s*[:：]?\s*(\d{4}-\d\d-\d\d)/
/** @type {readonly (readonly [string, boolean])[]} */
const DIRECTIVE_PREFIXES = Object.freeze([
  ['never ', true],
  ['must not ', true],
  ['do not ', true],
  ["don't ", true],
  ['must ', false],
  ['always ', false],
  ['禁止', true],
  ['不得', true],
  ['严禁', true],
  ['必须', false],
  ['务必', false],
])

const NON_ASCII_RE = /[^\x00-\x7f]/
const TOKEN_ASSIGN_PRE_RE = /^token["']?\s*[:=]/

/**
 * SIMD `indexOf` necessary-condition prefilter for `SECRET_LEAK_RE` on lowercased documents.
 * Avoids running backtracking NFA regexes across prose that merely mentions "150k-token" or "cache key".
 * @param {string} lowerDoc
 * @returns {boolean}
 */
function mayContainSecret(lowerDoc) {
  if (
    lowerDoc.indexOf('sk-') >= 0 ||
    lowerDoc.indexOf('akia') >= 0 ||
    lowerDoc.indexOf('private key') >= 0 ||
    lowerDoc.indexOf('secret') >= 0 ||
    lowerDoc.indexOf('password') >= 0 ||
    lowerDoc.indexOf('api') >= 0 ||
    lowerDoc.indexOf('xox') >= 0 ||
    lowerDoc.indexOf('bearer ') >= 0 ||
    lowerDoc.indexOf('bearer\t') >= 0 ||
    (lowerDoc.indexOf('_') >= 0 &&
      (lowerDoc.indexOf('ghp_') >= 0 ||
        lowerDoc.indexOf('gho_') >= 0 ||
        lowerDoc.indexOf('ghu_') >= 0 ||
        lowerDoc.indexOf('ghs_') >= 0 ||
        lowerDoc.indexOf('ghr_') >= 0 ||
        lowerDoc.indexOf('github_pat_') >= 0))
  ) {
    return true
  }
  let ti = lowerDoc.indexOf('token')
  while (ti >= 0) {
    if (TOKEN_ASSIGN_PRE_RE.test(lowerDoc.slice(ti, ti + 12))) return true
    ti = lowerDoc.indexOf('token', ti + 5)
  }
  return false
}

/**
 * Strips balanced leading Markdown emphasis/code markers (`**Must not** `, `__Do not__ `,
 * `**禁止**运行`, `` `never` ``, or whole-line `**Never skip tests**`) without lookbehinds.
 * @param {string} s
 * @param {boolean} nonAscii
 * @returns {string}
 */
function stripInlineEmphasis(s, nonAscii) {
  let out = s.replace(/^([*`_]{1,3})([a-zA-Z']+(?:\s+[a-zA-Z']+)?)(\1)(?=\s)/, '$2')
  if (nonAscii && out === s) {
    out = s.replace(/^([*`_]{1,3})([\u4e00-\u9fff]{2,4})(\1)/, '$2')
  }
  if (out === s) {
    out = s.replace(/^([*`_]{1,3})([^*`_]+)\1$/, '$2')
  }
  return out
}

const PROSE_RING_CAP = 8
/** @type {Array<{ len: number, mid: number, text: string, name: string, budget: number, day: number, value: any } | null>} */
const PROSE_RING = [null, null, null, null, null, null, null, null]
/** @type {Map<string, boolean>} */
const PROSE_SEEN = new Map()
let proseRingCursor = 0
let mruProseText = ''
let mruProseName = ''
let mruProseBudget = -1
let mruProseDay = -1
/** @type {any} */
let mruProseValue = null

/**
 * Fast char-code pre-filtered No-Prose / Brainmaxxing auditor for bot SOUL.md, MEMORY.md, AGENTS.md.
 * Embodies poteto's pstack `no-prose` & `brainmaxxing` (reflect vs meditate): identifies leaks,
 * private paths, expired rules, duplicates, opposite-polarity conflicts, and mechanical rules
 * convertible to guards, without ever auto-deleting judgment memories.
 * @param {string} text
 * @param {string} [name]
 * @param {number} [budgetBytes]
 * @param {number} [now]
 */
function proseDietAudit(text, name = 'MEMORY.md', budgetBytes = 32768, now = Date.now()) {
  if (typeof text !== 'string') throw new Error('Expected markdown text string')
  const day = Math.floor(now / 86400000)
  if (
    mruProseValue !== null &&
    text === mruProseText &&
    name === mruProseName &&
    budgetBytes === mruProseBudget &&
    day === mruProseDay
  ) {
    return mruProseValue
  }
  const len = text.length
  const mid = len > 0 ? text.charCodeAt(len >>> 1) : 0
  for (let r = 0; r < PROSE_RING_CAP; r++) {
    const slot = PROSE_RING[r]
    if (
      slot !== null &&
      slot.len === len &&
      slot.mid === mid &&
      slot.budget === budgetBytes &&
      slot.day === day &&
      slot.name === name &&
      slot.text === text
    ) {
      mruProseText = text
      mruProseName = name
      mruProseBudget = budgetBytes
      mruProseDay = day
      mruProseValue = slot.value
      return slot.value
    }
  }

  const nonAscii = NON_ASCII_RE.test(text)
  const bytes = nonAscii ? utf8Bytes(text) : len
  const lowerDoc = text.toLowerCase()
  const docHasSecret =
    len >= 14 && mayContainSecret(lowerDoc) && SECRET_LEAK_RE.test(text)
  const docHasPath =
    (lowerDoc.indexOf('/users/') >= 0 ||
      lowerDoc.indexOf('/home/') >= 0 ||
      lowerDoc.indexOf(':\\users\\') >= 0) &&
    PRIVATE_PATH_RE.test(text)
  const docHasExpiry =
    text.indexOf('-') >= 0 &&
    (lowerDoc.indexOf('until') >= 0 ||
      lowerDoc.indexOf('expire') >= 0 ||
      (nonAscii && (text.indexOf('截至') >= 0 || text.indexOf('过期') >= 0))) &&
    EXPIRY_RE.test(lowerDoc)

  const seen = PROSE_SEEN
  seen.clear()
  const counts = {
    duplicate: 0,
    conflict: 0,
    expired: 0,
    secret: 0,
    path: 0,
    mechanical: 0,
    judgment: 0,
  }
  /** @type {string[]} */
  const findings = []
  /**
   * @param {keyof typeof counts} key
   * @param {number} ln
   * @param {string} action
   */
  const flag = (key, ln, action) => {
    counts[key]++
    if (findings.length < 24) findings.push(name + ' L' + ln + ' · ' + action)
  }
  let start = 0
  let lineNo = 0

  while (start <= len) {
    let end = text.indexOf('\n', start)
    if (end < 0) end = len
    const rawEnd = end > start && text.charCodeAt(end - 1) === 13 ? end - 1 : end
    const lineStart = start
    lineNo++
    start = end + 1

    // Fast strip leading markdown bullets, headings, numbered lists (`1. ` / `2) `), and checkboxes (`[ ]` / `[x]`) without regex
    let p = lineStart
    let isHeading = false
    while (p < rawEnd) {
      const ch = text.charCodeAt(p)
      if (ch === 35) {
        isHeading = true
        p++
      } else if (ch === 32 || ch === 9 || ch === 62 || ch === 45) {
        p++
      } else if (ch === 42 && p + 1 < rawEnd && (text.charCodeAt(p + 1) === 32 || text.charCodeAt(p + 1) === 9)) {
        p += 2
      } else if (ch >= 48 && ch <= 57) {
        let qn = p + 1
        while (qn < rawEnd && text.charCodeAt(qn) >= 48 && text.charCodeAt(qn) <= 57) qn++
        if (qn < rawEnd && (text.charCodeAt(qn) === 46 || text.charCodeAt(qn) === 41) && qn + 1 < rawEnd && (text.charCodeAt(qn + 1) === 32 || text.charCodeAt(qn + 1) === 9)) {
          p = qn + 2
        } else {
          break
        }
      } else if (
        ch === 91 &&
        p + 3 < rawEnd &&
        (text.charCodeAt(p + 1) === 32 || text.charCodeAt(p + 1) === 120 || text.charCodeAt(p + 1) === 88) &&
        text.charCodeAt(p + 2) === 93 &&
        (text.charCodeAt(p + 3) === 32 || text.charCodeAt(p + 3) === 9)
      ) {
        p += 4
      } else {
        break
      }
    }
    let q = rawEnd
    while (q > p && text.charCodeAt(q - 1) <= 32) q--
    if (p >= q) continue

    if (docHasSecret && rawEnd - lineStart >= 14) {
      const raw = text.slice(lineStart, rawEnd)
      if (SECRET_LEAK_RE.test(raw)) {
        flag('secret', lineNo, 'Redact credential and rotate if genuine')
        continue
      }
    }

    if (docHasPath) {
      const raw = text.slice(lineStart, rawEnd)
      if (PRIVATE_PATH_RE.test(raw)) {
        flag('path', lineNo, 'Replace machine-private path with workspace variable')
      }
    }

    let lower
    if (!nonAscii) {
      lower = lowerDoc.slice(p, q)
      const firstCh = lower.charCodeAt(0)
      if (firstCh === 42 || firstCh === 96 || firstCh === 95) {
        lower = stripInlineEmphasis(lower, false)
      }
    } else {
      let trimmed = text.slice(p, q)
      const firstCh = trimmed.charCodeAt(0)
      if (firstCh === 42 || firstCh === 96 || firstCh === 95) {
        trimmed = stripInlineEmphasis(trimmed, true)
      }
      lower = trimmed.toLowerCase()
    }

    let isExpired = false
    if (docHasExpiry && lower.indexOf('-') >= 0) {
      const exp = EXPIRY_RE.exec(lower)
      if (exp && Date.parse(exp[1] + 'T23:59:59Z') < now) {
        isExpired = true
        flag('expired', lineNo, 'Review expired temporary directive (' + exp[1] + ')')
      }
    }

    // First-char dispatched prefix scan for directive polarity
    let prefLen = 0
    let isNeg = false
    const lc0 = lower.charCodeAt(0)
    if (lc0 === 110) {
      if (lower.startsWith('never ')) {
        prefLen = 6
        isNeg = true
      }
    } else if (lc0 === 109) {
      if (lower.startsWith('must not ')) {
        prefLen = 9
        isNeg = true
      } else if (lower.startsWith('must ')) {
        prefLen = 5
      }
    } else if (lc0 === 100) {
      if (lower.startsWith('do not ')) {
        prefLen = 7
        isNeg = true
      } else if (lower.startsWith("don't ")) {
        prefLen = 6
        isNeg = true
      }
    } else if (lc0 === 97) {
      if (lower.startsWith('always ')) {
        prefLen = 7
      }
    } else if (lc0 >= 0x4e00) {
      if (lower.startsWith('禁止') || lower.startsWith('不得') || lower.startsWith('严禁')) {
        prefLen = 2
        isNeg = true
      } else if (lower.startsWith('必须') || lower.startsWith('务必')) {
        prefLen = 2
      }
    }

    const coreKey = prefLen > 0 ? lower.slice(prefLen).trim() : lower
    if (coreKey.length >= 4) {
      const prev = seen.get(coreKey)
      if (prev !== undefined) {
        if (prev === isNeg) flag('duplicate', lineNo, 'Duplicate directive; keep decision in one place')
        else flag('conflict', lineNo, 'Conflicting polarity (MUST vs NEVER); reconcile directive')
      } else {
        seen.set(coreKey, isNeg)
      }
    }

    if (prefLen > 0) {
      counts.mechanical++
      if (findings.length < 24) {
        const hint =
          lower.indexOf('poll') >= 0 || lower.indexOf('schedule') >= 0 || (nonAscii && (lower.indexOf('定时') >= 0 || lower.indexOf('轮询') >= 0))
            ? 'Gate schedule with deterministic precheck'
            : lower.indexOf('test') >= 0 || lower.indexOf('assert') >= 0 || (nonAscii && (lower.indexOf('测试') >= 0 || lower.indexOf('验证') >= 0))
              ? 'Encode into automated negative-control test'
              : 'Move mechanical rule into execution-guard hook'
        findings.push(name + ' L' + lineNo + ' · ' + hint)
      }
    } else if (!isHeading && !isExpired) {
      counts.judgment++
    }
  }

  const over = bytes > budgetBytes
  let score = 100
  if (over) score -= 20
  if (counts.secret > 0) score -= 35
  if (counts.conflict > 0) score -= Math.min(25, counts.conflict * 10)
  if (counts.duplicate > 0) score -= Math.min(15, counts.duplicate * 3)
  if (counts.expired > 0) score -= Math.min(10, counts.expired * 5)
  if (counts.path > 0) score -= Math.min(10, counts.path * 5)
  score = Math.max(0, score)

  const value = {
    origin: 'poteto/pstack (no-prose) + poteto/brainmaxxing',
    name,
    bytes,
    budgetBytes,
    over,
    utilizationPct: Math.round((bytes / budgetBytes) * 1000) / 10,
    score,
    autoDelete: false,
    counts,
    findings,
    guidance:
      'Encode mechanical rules into structural hooks/tests; retain high-impact judgment notes unless blinded ablation proves >=2pt gain.',
  }
  seen.clear()
  PROSE_RING[proseRingCursor] = { len, mid, text, name, budget: budgetBytes, day, value }
  proseRingCursor = (proseRingCursor + 1) & 7
  mruProseText = text
  mruProseName = name
  mruProseBudget = budgetBytes
  mruProseDay = day
  mruProseValue = value
  return value
}

const BOT_PROSE_FILE_RE = /(?:^|[\\/])(?:SOUL|MEMORY|ROLE|AGENTS|CLAUDE|SKILL)\.md$/i
// @endsection:prose

// @section:verify
const STAGES = Object.freeze(['compile', 'unit', 'smoke', 'integration', 'production'])
const STAGE_ALIASES = Object.freeze({
  compile: 'compile',
  build: 'compile',
  unit: 'unit',
  smoke: 'smoke',
  runtime: 'smoke',
  integration: 'integration',
  deployment: 'integration',
  production: 'production',
  acceptance: 'production',
})
const ALL_STAGE_INPUTS = Object.freeze(Object.keys(STAGE_ALIASES))
const PLACEHOLDER_EVIDENCE_RE = /^(?:n\/?a|tbd|todo|unknown|none|null|false|skip(?:ped)?|-+)$/i

/**
 * Resolves a verification stage name (including @botstack/core `build`/`runtime`/`deployment`/`acceptance` aliases)
 * to its canonical index in `STAGES`, or `-1` if unrecognized.
 * @param {string} raw
 * @returns {number}
 */
function resolveStageIndex(raw) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key || !Object.hasOwn(STAGE_ALIASES, key)) return -1
  return STAGES.indexOf(STAGE_ALIASES[/** @type {keyof typeof STAGE_ALIASES} */ (key)])
}

/**
 * @param {unknown} v
 * @returns {v is string}
 */
function isConcreteLabel(v) {
  if (typeof v !== 'string') return false
  const t = v.trim()
  return t.length > 0 && t.length <= 2048 && !PLACEHOLDER_EVIDENCE_RE.test(t)
}

/**
 * Verifies empirical evidence map against poteto's Prove It Works & negative-control discipline.
 * @param {unknown[]} rows
 * @param {string} [claim]
 * @param {boolean} [requireNegativeControl]
 */
function verifyEmpirically(rows, claim, requireNegativeControl = true) {
  if (!Array.isArray(rows)) throw new Error('Expected an array of evidence rows')
  if (rows.length > 64) throw new Error('Limit evidence map to 64 rows')
  /** @type {string[]} */
  const gaps = []
  if (rows.length === 0) {
    gaps.push('Empty evidence map: zero probes cannot establish verification')
  }
  const claimIdx = claim ? resolveStageIndex(claim) : -1
  if (claim !== undefined && claim !== '' && claimIdx < 0) {
    throw new Error('Unknown verification stage: ' + claim)
  }
  let highestStage = -1
  let hasNegativeControl = false

  for (let i = 0; i < rows.length; i++) {
    const rawRow = rows[i]
    if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
      gaps.push('row-' + (i + 1) + ': expected an evidence object')
      continue
    }
    const r = /** @type {Record<string, any>} */ (rawRow)
    const label = String(r.feature || 'row-' + (i + 1))
    const stIdx = resolveStageIndex(String(r.stage ?? r.observation?.stage ?? ''))
    if (stIdx < 0) {
      gaps.push(label + ': invalid or missing stage')
      continue
    }
    if (stIdx > highestStage) highestStage = stIdx
    const checkCmd = r.check ?? r.drive
    if (!isConcreteLabel(checkCmd)) {
      gaps.push(label + ': missing concrete probe/check command')
    }
    if (r.observed === false) {
      gaps.push(label + ': submitted result was not directly observed')
    }
    const passed =
      r.result === 'pass' ||
      r.result === true ||
      r.result === 'ok' ||
      (r.observation && r.observation.exit === 0 && r.observation.restoredExit === 0)
    if (!passed) {
      gaps.push(label + ': probe did not pass (' + String(r.result ?? 'missing') + ')')
    }
    const beforeHash = r.testBefore ?? r.observation?.testBefore
    const afterHash = r.testAfter ?? r.observation?.testAfter
    if (beforeHash && afterHash && beforeHash !== afterHash) {
      gaps.push(label + ': probe digest changed between baseline and verification (test tampering)')
    }
    const neg = r.negativeControl ?? r.negative ?? r.observation?.control
    if (neg === true || isConcreteLabel(neg)) {
      hasNegativeControl = true
    } else if (typeof neg === 'string' && neg.trim() && PLACEHOLDER_EVIDENCE_RE.test(neg.trim())) {
      gaps.push(label + ': placeholder negativeControl "' + neg.trim() + '" is not a failing control')
    }
  }

  if (claimIdx >= 0 && highestStage < claimIdx) {
    gaps.push(
      'Claimed stage "' +
        claim +
        '" exceeds highest observed probe stage "' +
        (highestStage >= 0 ? STAGES[highestStage] : 'none') +
        '"',
    )
  }
  if (requireNegativeControl && rows.length > 0 && !hasNegativeControl && (claimIdx >= 2 || highestStage >= 2)) {
    gaps.push('Missing named failing negative control (show fail -> fix -> pass)')
  }

  return {
    origin: 'poteto/pstack (Prove It Works) + poteto/verification-skill-example',
    ok: rows.length > 0 && gaps.length === 0,
    verdict: rows.length > 0 && gaps.length === 0 ? 'verified' : 'incomplete',
    highestStage: highestStage >= 0 ? STAGES[highestStage] : null,
    claimedStage: claim || null,
    hasNegativeControl,
    checkedRows: rows.length,
    gaps,
  }
}

/**
 * Nearest-rank p95 computation matching @botstack/core/src/benchmark.ts.
 * @param {number[]} values
 * @returns {number | null}
 */
function nearest95(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.ceil((95 * sorted.length) / 100) - 1]
}

/**
 * Fixed-horizon paired p95 benchmark gate (poteto's pstack `benchmark-checklist`).
 * `null` denotes a failed attempt (never a fast 0ms run). Partial runs remain `unverified`.
 * @param {{ attempts: number, reductionPct: number, mode?: 'cold' | 'warm', baseline: (number | null)[], candidate: (number | null)[] }} input
 */
function checkBenchmark(input) {
  const { attempts, reductionPct, baseline, candidate } = input || {}
  if (
    !Number.isInteger(attempts) ||
    attempts < 20 ||
    attempts > 10000 ||
    typeof reductionPct !== 'number' ||
    !Number.isFinite(reductionPct) ||
    reductionPct < 0 ||
    reductionPct >= 100
  ) {
    throw new Error('Freeze 20-10000 attempts per arm and a reductionPct in [0, 100)')
  }
  if (input?.mode !== undefined && input.mode !== 'cold' && input.mode !== 'warm') {
    throw new Error('mode must be "cold" or "warm"')
  }
  if (!Array.isArray(baseline) || !Array.isArray(candidate)) {
    throw new Error('Supply baseline and candidate sample arrays')
  }
  /** @param {(number | null)[]} arr */
  const summarize = (arr) => {
    if (arr.length > 10000) {
      throw new Error('Samples must be positive finite durations or null for failed attempts')
    }
    /** @type {number[]} */
    const ok = []
    for (let i = 0; i < arr.length; i++) {
      if (!(i in arr)) {
        throw new Error('Samples must not contain sparse array holes')
      }
      const x = arr[i]
      if (x === null) continue
      if (typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e12) {
        ok.push(x)
      } else {
        throw new Error('Samples must be positive finite durations or null for failed attempts')
      }
    }
    return {
      attempts: arr.length,
      failures: arr.length - ok.length,
      successes: ok.length,
      p95: nearest95(ok),
    }
  }
  const b = summarize(baseline)
  const c = summarize(candidate)
  /** @type {string[]} */
  const problems = []
  if (b.attempts !== attempts) problems.push('Baseline sample count does not match frozen attempts')
  if (c.attempts !== attempts) problems.push('Candidate sample count incomplete; never decide on partial p95')
  if (!b.successes || !c.successes) problems.push('Zero successful runs in one or both arms')
  const comparable = b.attempts === attempts && c.attempts <= attempts && b.p95 !== null
  const failed = comparable && c.failures > b.failures
  if (failed) problems.push('Candidate failure count increased')

  const target = b.p95 === null ? null : (b.p95 * (100 - reductionPct)) / 100
  const full = b.attempts === attempts && c.attempts === attempts && b.p95 !== null && c.p95 !== null
  const missed = full && target !== null && c.p95 !== null && c.p95 > target
  if (missed) problems.push('Candidate p95 (' + c.p95 + ' ms) exceeds target (' + target + ' ms)')

  const verdict =
    b.attempts > attempts ||
    c.attempts > attempts ||
    failed ||
    missed ||
    (b.attempts === attempts && !b.successes) ||
    (c.attempts === attempts && !c.successes)
      ? 'blocked'
      : !full
        ? 'unverified'
        : 'threshold-met'

  const speedupFactor =
    b.p95 !== null && c.p95 !== null && c.p95 > 0 ? Math.round((b.p95 / c.p95) * 100) / 100 : null

  return {
    origin: 'poteto/pstack (Explain the Number & benchmark-checklist)',
    verdict,
    mode: input.mode || 'warm',
    attempts,
    reductionPct,
    baseline: b,
    candidate: c,
    targetMs: target,
    speedupFactor,
    problems,
  }
}

/**
 * Classifies model provider family to enforce independent cross-family blind evaluation.
 * @param {string} [model]
 * @returns {string}
 */
function modelFamily(model = '') {
  const m = String(model).toLowerCase()
  if (/claude|opus|sonnet|haiku|fable|anthropic/.test(m)) return 'Anthropic'
  if (/gpt|codex|openai|\bo[134]\b/.test(m)) return 'OpenAI'
  if (/gemini|google/.test(m)) return 'Google'
  if (/grok|xai/.test(m)) return 'xAI'
  if (/deepseek/.test(m)) return 'DeepSeek'
  if (/qwen|tongyi/.test(m)) return 'Qwen'
  if (/llama|meta/.test(m)) return 'Meta'
  if (/mistral|codestral/.test(m)) return 'Mistral'
  return 'unknown'
}

/**
 * @param {string} authorModel
 * @param {string} judgeModel
 */
function compareFamilies(authorModel, judgeModel) {
  const authorFamily = modelFamily(authorModel)
  const judgeFamily = modelFamily(judgeModel)
  const independent =
    authorFamily !== 'unknown' && judgeFamily !== 'unknown' && authorFamily !== judgeFamily
  return {
    authorFamily,
    judgeFamily,
    relation:
      authorFamily === 'unknown' || judgeFamily === 'unknown'
        ? 'unverified'
        : independent
          ? 'different families'
          : 'same family',
    independent,
  }
}

const VERIFY_TURN_TRIGGER_RE =
  /\b(?:benchmark|p95|release|sign[ -]?off|verify|acceptance|blind review|eval(?:uation)?)\b|验收|发版|盲审|盲评|性能测试|压测|基准测试/i
// @endsection:verify

export {
  POTETO_LINEAGE,
  utf8Bytes,
  fastHash,
  lruGet,
  lruSet,
  matchesSessionScope,
  SECRET_LEAK_RE,
  PRIVATE_PATH_RE,
  VERIFY_ONLY_RE,
  PSTACK_PRINCIPLES,
  PSTACK_BOOKS,
  PSTACK_PLAYBOOK_LIST,
  pstackRoute,
  pstackSharpen,
  pstackBrief,
  tokenizeShell,
  inspectInlineDispatch,
  inspectMediaBloat,
  buildKetchupAdvisory,
  inspectShellPathWrites,
  DESTRUCTIVE_CMD_RE,
  TEST_FILE_RE,
  SHELL_WRITE_RE,
  EDIT_TOOL_RE,
  parseRuleList,
  compilePolicy,
  lintWithCompiledPolicy,
  toolSignature,
  proseDietAudit,
  BOT_PROSE_FILE_RE,
  STAGES,
  ALL_STAGE_INPUTS,
  verifyEmpirically,
  nearest95,
  checkBenchmark,
  modelFamily,
  compareFamilies,
  VERIFY_TURN_TRIGGER_RE,
}
