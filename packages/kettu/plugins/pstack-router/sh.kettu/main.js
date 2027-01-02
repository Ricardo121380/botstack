// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · pstack Router (botstack-pstack-router v1.1.0)
// Lineage: poteto (Lauren Tan / @poteto · 土豆姐)'s pstack & X Bot prompt architecture.
// Headless Kettu Bot optimization module — zero custom UI, zero external MCP, pure sandbox ES2022.

;(function () {
  'use strict'

  const POTETO_LINEAGE = Object.freeze({
    author: 'poteto (Lauren Tan / @poteto · 土豆姐)',
    methodology:
      'pstack 24 engineering principles + Dec 2026 3 elemental meta-skills + X (@poteto) Bot prompt architecture',
    pillars: Object.freeze({
      'pstack-router':
        'cursor/plugins/pstack (24 principle leaves, 20 playbooks, full /reframe & /sharpen, /in-your-own-words, /swarm coordinate_work) + X (@poteto) Dec 2026 /design-principles & /project-goals',
      'context-guard':
        'pstack Guard the Context Window + X (@poteto) single-front-desk ketchup / bro catch-up brief, session-pickup & <=1,600B delta handoffs',
      'execution-guard':
        'pstack Encode Lessons in Structure, Boundary Discipline, Separate Before Serializing Shared State + X (@poteto) "shift left" & /correct 4-rung enforcement',
      'prose-diet':
        'pstack no-prose ablation, /no-comments (Comment Sicko), /unslop + poteto/brainmaxxing (reflect capture vs meditate pruning, 32 KiB prose budget)',
      'empirical-verify':
        'pstack Prove It Works, Explain the Number, benchmark-checklist, /statechart + X (@poteto) Dec 2026 /empirical-research & poteto/verification-skill-example',
    }),
  })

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
   * 20 bilingual mode playbooks distilled from poteto's pstack & X (@poteto) Bot prompts (through Dec 2026).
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
      match: /\b(?:evaluation|evaluate|eval)\b|cross.judge|blind (?:review|grading)|评测|盲评|盲审|跨厂商/i,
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
    hillclimb: {
      match:
        /\bhill[ -]?climb(?:ing)?\b|scientific loop|爬山(?:优化|循环)|单指标(?:循环|逼近|迭代)/i,
      steps: [
        'Pin one scalar metric and frozen baseline',
        'Test one falsifiable hypothesis per iteration',
        'Measure paired before/after on unchanged harness',
        'Commit accepted win atomically or revert loss',
      ],
      rules: ['number', 'premise', 'units', 'prove'],
      terms: ['scalar objective', 'atomic win-or-revert', 'limiter shift'],
      proof: 'Monotonic commit ledger with paired measurements and reverted non-wins',
      skills: ['empirical-verify', 'project-goals', 'empirical-research'],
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
    'intent-alignment': {
      match:
        /\/(?:in-your-own-words|bro)\b|\bin your own words\b|\brestate my goals?\b|ask me (?:one question|questions one) at a time|\breverse interview\b|用你自己的话复述|复述(?:一下|一遍)?我的(?:真实)?目标|一次(?:只)?问我一个问题|反向采访|说人话/i,
      steps: [
        'Restate goal and problem in plain human words (/bro)',
        'Ask one high-leverage boundary question at a time',
        'Walk through 2-3 concrete examples before automating',
        'Hold all file edits until intent is confirmed',
      ],
      rules: ['load', 'boundary', 'outcome'],
      terms: ['plain-language playback', 'single-question interview', 'decision boundary'],
      proof: 'Jargon-free goal playback and explicit human confirmation before edits',
      skills: ['intent-alignment', 'project-goals'],
    },
    'shift-left': {
      match:
        /\bshift[ -]left\b|\/correct\b|\/no-comments\b|repeat(?:ed|ing)? (?:mistake|correction|agent error)s?|fix the environment|workaround comments?|反复(?:犯错|纠正|出错)|老犯同(?:一|个)错|环境加固|左移|清理(?:无用)?注释/i,
      steps: [
        'Mine recurring mistake class or workaround weed',
        'Eliminate in data structures or types first',
        'Encode lint, hook, or behavior test',
        'Prove check fails on past bad case before adding prose',
      ],
      rules: ['structure', 'types', 'root', 'subtract'],
      terms: ['shift-left ladder', 'historical bad-case replay', 'zero excuse comments'],
      proof: 'Deterministic check failing on historical mistake class with zero prose bloat',
      skills: ['poteto-execution-discipline', 'no-comments-unslop'],
    },
    'formal-statechart': {
      match:
        /\/statechart\b|\b(?:statechart|tla\+?|lean\s*4|kani|model[ -]check(?:er|ing)?|formal(?:ly)? (?:verify|prove|verification)|property[ -]based test(?:ing)?)\b|状态图|状态机建模|形式化(?:验证|证明)|属性测试/i,
      steps: [
        'Extract finite states, events, and invariants',
        'Check reachability, liveness, and deadlock freedom',
        'Render Mermaid stateDiagram marking shortest counterexample',
        'Replay counterexample trace against real implementation',
      ],
      rules: ['domain', 'types', 'idempotent', 'prove'],
      terms: ['liveness & deadlock freedom', 'linearizability', 'shortest counterexample'],
      proof: 'Verified statechart, counterexample trace check, and real-code replay',
      skills: ['empirical-verify', 'empirical-research'],
    },
    'max-entropy-prototype': {
      match:
        /\b(?:max[ -]entropy|embrace the slop|speedpaint(?:ing)?|throwaway prototypes?|\/arena\b|competing prototypes?|rageprompt(?:ing)?)\b|(?:[3-9]|five|three)\s+(?:rough\s+|divergent\s+|throwaway\s+)?prototypes|最大熵|速涂|拥抱垃圾|反套路原型|同题赛马|暴走提示词/i,
      steps: [
        'List 10 cliché defaults and ban all of them',
        'Build 3-5 maximally divergent rough prototypes behind one switcher',
        'Harvest high-signal mechanics across variants',
        'Verify refined winner against acceptance criteria',
      ],
      rules: ['alternatives', 'experience', 'subtract', 'prove'],
      terms: ['maximum-entropy exploration', 'anti-cliché banlist', 'arena synthesis'],
      proof: '10-cliché banlist, switchable divergent prototypes, and verified synthesis',
      skills: ['reframe-sharpen', 'pstack-principles'],
    },
    'code-archaeology': {
      match:
        /\/(?:how|why|teach|blast-radius)\b|\bblast[ -]radius\b|\bwalk me through\b|爆炸半径|影响面分析|怎么工作的|为什么这么设计|代码走读/i,
      steps: [
        'Trace live data shapes and call-site control flow (/how)',
        'Cite commit/PR record vs marked inference (/why)',
        'Prove blast-radius safety invariant by running code',
        'Weave progressive diagram explanation (/teach)',
      ],
      rules: ['load', 'root', 'behavior', 'prove'],
      terms: ['call-site trace', 'provenance vs inference', 'proven safety invariant'],
      proof: 'Code/commit citations, explicit unknowns, and executed blast-radius check',
      skills: ['intent-alignment', 'pstack-principles'],
    },
    research: {
      match:
        /\/empirical-research\b|research|investigat|primary source|causal (?:claim|effect)|confound(?:er|ing)|source independence|替代解释|混杂因素|信源|逐字引用|引用自|因果|对照实验|低成本实验|调(?:研|查)|检索|取证|查证|一手|研究/i,
      steps: [
        'Frame two competing explanations',
        'Read primary sources directly',
        'Check dates and contradictions',
        'Separate measured facts from inference',
      ],
      rules: ['boundary', 'alternatives', 'context'],
      terms: ['primary provenance', 'counterevidence', 'measured vs inferred'],
      proof: 'Primary citations, timestamps, explicit uncertainties, and falsifiers',
      skills: ['reframe-sharpen', 'empirical-research'],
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
      match: /\b(?:bug(?:[ -]duty)?|regression|crash|broken|error|fix|fails?)\b|报错|崩溃|修复|故障|回归|异常/i,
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
        /multi.agent|parallel|swarm|session[ -]pickup|pause[ -]safely|多\s*(?:agent|智能体|代理|bot)|并行|分片|协同|多人|任务拆分|交接|派单|接手会话|安全挂起|handoff|assign (?:roles|work)/i,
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
      skills: ['ketchup-handoff', 'poteto-execution-discipline', 'project-goals'],
    },
    feature: {
      match: /\/project-goals\b|\/architect\b|feature|implement|build|add|create|功能|实现|开发|新增|构建|项目目标/i,
      steps: [
        'Define observable acceptance contract',
        'Choose data shapes before control flow',
        'Deliver a vertical verifiable slice',
        'Exercise the real user/caller path',
      ],
      rules: ['foundation', 'domain', 'experience', 'prove'],
      terms: ['data invariants', 'vertical slice', 'negative control'],
      proof: 'Working caller path plus a failing negative control',
      skills: ['pstack-principles', 'project-goals', 'empirical-verify'],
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
    /read[ -]?only|do not (?:edit|modify|change)|inspect only|plan only|\/(?:in-your-own-words|how|why|teach|blast-radius|bro)\b|\bin your own words\b|\breverse interview\b|ask me (?:one question|questions one) at a time|只做规划|仅分析|只分析|不改文件|只读|不要(?:改|动|执行|操作)|仅(?:审查|检查|调(?:研|查))|先给.{0,4}方案|用你自己的话复述|复述(?:一下|一遍)?我的(?:真实)?目标|一次(?:只)?问我一个问题|反向采访/i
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

  const REFRAME_LEXICON = Object.freeze({
    ux: Object.freeze([
      ['perceived latency', 'Instant visual response before background work finishes'],
      ['optimistic UI', 'Apply state change immediately and roll back cleanly on error'],
      ['progressive disclosure', 'Surface primary controls first; defer secondary complexity'],
      ['information scent', 'Cues letting users predict what lies behind an action'],
      ['graceful degradation', 'Preserve core utility when dependencies fail or stall'],
      ['coyote time', 'Brief forgiveness window accepting input right after state exit'],
      ['hitstop & impact frame', 'Tactile micro-pause confirming high-impact state change'],
      ['diegetic UI', 'Embed status feedback inside the domain object itself'],
    ]),
    systems: Object.freeze([
      ['liveness', 'Guarantee every pending operation eventually completes or fails cleanly'],
      ['deadlock freedom', 'No reachable state cycle blocks all forward progress'],
      ['linearizability', 'Concurrent operations appear atomic in real-time order'],
      ['vacuously true', 'False-green check caused by an empty input set or skipped probe'],
      ['shift left', 'Move defect capture from prose/review upstream into types, lints, or tests'],
      ['idempotent convergence', 'Repeated retries yield the exact same state without duplicates'],
      ['observational equivalence', 'Identical externally visible outputs across all frozen inputs'],
      ['disjoint write set', 'Partition mutable files so parallel workers never collide'],
    ]),
  })

  const REFRAME_ANALOGIES = Object.freeze({
    default: Object.freeze([
      {
        field: 'Industrial manufacturing (Andy Grove breakfast factory)',
        mapping: 'Throughput is governed by the limiting verification step; catch defects at the lowest-value stage.',
        breaksAt: 'Software specs evolve during discovery, whereas physical assembly lines build fixed SKUs.',
      },
      {
        field: 'Distributed database consensus & write-ahead logs',
        mapping: 'Isolate writers before serializing shared state and carry compact delta checkpoints.',
        breaksAt: 'LLM context compaction is lossy, so locked invariants must be re-verified after cliffs.',
      },
    ]),
    creative: Object.freeze([
      {
        field: 'Concept-art speedpainting (maximum-entropy thumbnails)',
        mapping: 'Ban the 10 most common clichés and sketch 5 divergent rough silhouettes before rendering detail.',
        breaksAt: 'Interactive software still needs one runnable switcher and behavioral verification on the winner.',
      },
      {
        field: 'Film editing & room-tone continuity',
        mapping: 'Separate subtext from dialogue and check real frame/transient boundaries across every cut.',
        breaksAt: 'Style preferences remain human taste decisions that automated probes cannot sign off.',
      },
    ]),
  })

  const REFRAME_MODES = Object.freeze([
    'sharpen',
    'delusional-100x',
    'max-entropy',
    'in-your-own-words',
    'reverse-interview',
  ])

  /**
   * Reframes and sharpens an ambiguous goal using poteto's full `/reframe` + `/sharpen` + Dec 2026 prompt modes.
   * @param {string} goal
   * @param {string} [override]
   * @param {boolean} [preserveReadOnly]
   * @param {string} [mode]
   */
  function pstackSharpen(goal, override, preserveReadOnly = true, mode = 'sharpen') {
    const effMode = mode === undefined || mode === '' ? 'sharpen' : String(mode)
    if (!REFRAME_MODES.includes(effMode)) {
      throw new Error('Unknown sharpen mode: ' + effMode)
    }
    const plan = pstackRoute(goal, override, preserveReadOnly)
    const baseTerms = PSTACK_BOOKS[plan.playbook].terms
    const isUxOrCreative =
      plan.playbook === 'max-entropy-prototype' ||
      plan.playbook === 'story-edit' ||
      plan.playbook === 'shot-continuity' ||
      /\b(?:ui|ux|design|layout|animation|interaction|game|prototype|界面|交互|设计|动画|体验|原型)\b/i.test(goal)
    const lexBank = isUxOrCreative ? REFRAME_LEXICON.ux : REFRAME_LEXICON.systems
    const expertTerms = [
      ...baseTerms.map((t) => ({ term: t, why: 'Core ' + plan.playbook + ' invariant' })),
      ...lexBank.slice(0, 6).map(([term, why]) => ({ term, why })),
    ]
    const domain = baseTerms.join(', ')
    const candidateProblems = [
      {
        problem: 'Primary (' + plan.playbook + '): ' + plan.steps[0],
        distinguishingSignal: 'Observable gap sits on ' + baseTerms[0],
      },
      {
        problem: 'Upstream boundary / premise mismatch rather than local symptom',
        distinguishingSignal: 'Two local patches fail the same gate or need workaround comments',
      },
    ]
    const analogies = isUxOrCreative ? REFRAME_ANALOGIES.creative : REFRAME_ANALOGIES.default

    let modeDirective = ''
    if (effMode === 'delusional-100x') {
      modeDirective =
        '100x Stretch Target (poteto delusional prompt): Aim for a 100x improvement or 50% complexity deletion rather than an incremental tweak. Guardrails: (1) commit paired baseline measurement first; (2) treat all existing tests as read-only; (3) report true physical/architectural limits honestly instead of fabricating numbers.'
    } else if (effMode === 'max-entropy') {
      modeDirective =
        'Max-Entropy Exploration (poteto Embrace the Slop): List the 10 most common cliché approaches and ban all of them. Build 5 maximally divergent rough throwaway prototypes behind one live switcher, harvest the best mechanics, then verify the refined winner.'
    } else if (effMode === 'in-your-own-words') {
      modeDirective =
        'Intent Playback (/in-your-own-words + /bro): Do NOT edit any files yet. Restate in plain, jargon-free human words what my true goal is, what core problem is being solved, and what trade-offs remain open.'
    } else if (effMode === 'reverse-interview') {
      modeDirective =
        'Reverse Interview: Do NOT automate or edit code yet. Ask me one high-leverage question at a time to uncover decision criteria, raw inputs, verification checks, and escalation boundaries; walk through 2-3 concrete examples first.'
    } else {
      modeDirective =
        'Sharpen 4-Check (/sharpen deeper-not-bigger): (1) Include what a top expert does unasked; (2) start from primary raw artifacts; (3) use deterministic tools/probes; (4) settle empirical forks via quick experiments while leaving product taste to the human.'
    }

    return {
      origin: 'poteto/pstack (/reframe + /sharpen) + X (@poteto) Dec 2026 lexicon',
      mode: effMode,
      playbook: plan.playbook,
      domain,
      principles: plan.principles,
      candidateProblems,
      expertTerms,
      analogies,
      prompt: [
        goal.trim(),
        'Authority & scope: ' + plan.scope + ' (' + plan.principles.join(' · ') + ').',
        'Focus vocabulary: ' +
          expertTerms
            .slice(0, 8)
            .map((e) => e.term)
            .join(', ') +
          '.',
        modeDirective,
        'Execution path: ' + plan.steps.join(' -> ') + '.',
        'Acceptance proof: ' + plan.evidence + '. State what observation would falsify your conclusion.',
      ].join('\n'),
      executed: false,
    }
  }

  const VAGUE_METRIC_RE =
    /^(?:fast(?:er)?|good|better|clean(?:er)?|nice|robust|scalable|seamless|improve[d]?|optimize[d]?|high[ -]?quality|尽量|更好|更快|更稳|优化(?:一下)?|提升质量|合理|流畅)$/i
  const QUANTIFIED_TARGET_RE =
    /(?:\d|<=|>=|<|>|%|ms\b|ns\b|us\b|s\b|kb\b|kib\b|mb\b|mib\b|gb\b|bytes?\b|zero\b|0\b|pass\b|100%|p95\b|p99\b|无|零)/i

  /**
   * Evaluates project & subsystem success criteria per poteto's Dec 28, 2026 `/project-goals` + `/design-principles`
   * elemental meta-skills so Bots can make autonomous trade-off decisions without constant human micromanagement.
   * @param {{
   *   projectGoal: string,
   *   designPrinciples?: string[],
   *   subsystems: Array<{ name: string, metric?: string, target?: string, probe?: string, nonGoal?: string }>,
   *   proposal?: string
   * }} spec
   */
  function evaluateProjectGoals(spec) {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new Error('Provide a project goals specification object')
    }
    const projectGoal = typeof spec.projectGoal === 'string' ? spec.projectGoal.trim() : ''
    if (!projectGoal || projectGoal.length > 4096) {
      throw new Error('Provide projectGoal of 1-4096 characters')
    }
    if (!Array.isArray(spec.subsystems) || spec.subsystems.length === 0 || spec.subsystems.length > 32) {
      throw new Error('Provide 1-32 subsystem goal entries')
    }
    const priorityOrder = Array.isArray(spec.designPrinciples)
      ? spec.designPrinciples
          .map((p) => String(p || '').trim())
          .filter((p) => p.length > 0 && p.length <= 160)
          .slice(0, 12)
      : []

    /** @type {string[]} */
    const vagueGoals = []
    /** @type {string[]} */
    const missingProbes = []
    /** @type {string[]} */
    const subsystemSummaries = []

    for (let i = 0; i < spec.subsystems.length; i++) {
      const sub = spec.subsystems[i]
      if (!sub || typeof sub !== 'object') {
        vagueGoals.push('subsystem-' + (i + 1) + ': invalid entry')
        continue
      }
      const name = String(sub.name || 'subsystem-' + (i + 1)).trim()
      const metric = String(sub.metric || '').trim()
      const target = String(sub.target || '').trim()
      const probe = String(sub.probe || '').trim()
      if (!metric || VAGUE_METRIC_RE.test(metric)) {
        vagueGoals.push(name + ': vague or missing metric ("' + (metric || 'empty') + '")')
      }
      if (!target || VAGUE_METRIC_RE.test(target) || !QUANTIFIED_TARGET_RE.test(target)) {
        vagueGoals.push(name + ': target lacks numeric threshold or hard invariant ("' + (target || 'empty') + '")')
      }
      if (!probe || /^(?:n\/?a|tbd|todo|none|manual|-+)$/i.test(probe)) {
        missingProbes.push(name + ': missing executable verification probe (vacuously-true risk)')
      }
      if (subsystemSummaries.length < 6) {
        subsystemSummaries.push(name + ':' + (metric || '?') + ' ' + (target || '?'))
      }
    }

    /** @type {string[]} */
    const gaps = [...vagueGoals, ...missingProbes]
    if (priorityOrder.length < 2) {
      gaps.push('Define >=2 ordered designPrinciples (e.g. ["correctness > latency", "zero-UI > convenience"]) to resolve trade-offs autonomously')
    }

    const ok = gaps.length === 0
    const contractLines = [
      '[BotStack · poteto/project-goals] ' + projectGoal.slice(0, 140),
      'Priority: ' + (priorityOrder.length ? priorityOrder.slice(0, 4).join(' > ') : 'unspecified'),
      'Targets: ' + subsystemSummaries.join(' | '),
    ]
    if (typeof spec.proposal === 'string' && spec.proposal.trim()) {
      contractLines.push('Evaluate proposal empirically against above targets: ' + spec.proposal.trim().slice(0, 120))
    }
    const decisionContract = contractLines.join('\n')

    return {
      origin: 'poteto X (@poteto, 2026-12-28) 3 elemental meta-skills (/design-principles + /project-goals + /empirical-research)',
      ok,
      verdict: ok ? 'autonomous-ready' : 'needs-quantification',
      checkedSubsystems: spec.subsystems.length,
      priorityOrder,
      vagueGoals,
      missingProbes,
      gaps,
      contractBytes: utf8Bytes(decisionContract),
      decisionContract,
    }
  }

  const SHARD_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/i

  /**
   * Normalizes a relative workspace scope path for disjoint-write-set checking (`/swarm`).
   * @param {string} raw
   * @returns {string}
   */
  function normalizeShardScope(raw) {
    const s = String(raw || '')
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\.\/+/, '')
      .replace(/\/+/g, '/')
      .replace(/\/$/, '')
    if (!s || s.startsWith('/') || /^[a-z]:/i.test(s) || s.split('/').includes('..')) {
      throw new Error('Shard scope must be a clean relative workspace path: ' + raw)
    }
    return s.normalize('NFKC').toLowerCase()
  }

  /**
   * Checks whether two normalized relative paths overlap (same path or parent/child).
   * @param {string} a
   * @param {string} b
   * @returns {boolean}
   */
  function scopesOverlap(a, b) {
    return a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
  }

  /**
   * Pure-ES2022 sandbox port of BotStack's `/swarm` `coordinate_work` planner:
   * isolates overlapping file writers into sequential waves, enforces <=1,600 B shard briefs,
   * flags 3x repeated progress fingerprints (`stop`), and checks cross-family judge independence.
   * @param {{
   *   goal: string,
   *   constraints?: string[],
   *   limit?: number,
   *   judge?: string,
   *   shards: Array<{ id: string, task: string, scope: string, after?: string[], readOnly?: boolean, model?: string }>,
   *   results?: Array<{ id: string, status: 'working' | 'blocked' | 'done', fingerprints?: string[] }>
   * }} input
   */
  function coordinateWork(input) {
    if (!input || typeof input !== 'object') throw new Error('Provide a coordination plan object')
    const goal = typeof input.goal === 'string' ? input.goal.trim() : ''
    if (!goal || goal.length > 4096) throw new Error('Provide a goal of 1-4096 characters')
    if (!Array.isArray(input.shards) || input.shards.length === 0 || input.shards.length > 24) {
      throw new Error('Provide 1-24 shards')
    }
    const concurrencyLimit =
      typeof input.limit === 'number' && Number.isInteger(input.limit) && input.limit >= 1 && input.limit <= 24
        ? input.limit
        : 4

    /** @type {Map<string, { id: string, task: string, scope: string, normScope: string, after: string[], readOnly: boolean, model: string }>} */
    const byId = new Map()
    for (let i = 0; i < input.shards.length; i++) {
      const raw = input.shards[i]
      if (!raw || typeof raw !== 'object') throw new Error('Invalid shard at index ' + i)
      const id = String(raw.id || '').trim()
      if (!SHARD_ID_RE.test(id)) throw new Error('Invalid shard id: ' + id)
      if (byId.has(id)) throw new Error('Duplicate shard id: ' + id)
      const task = String(raw.task || '').trim()
      if (!task) throw new Error('Shard ' + id + ' missing task')
      const normScope = normalizeShardScope(raw.scope)
      const after = Array.isArray(raw.after) ? raw.after.map((d) => String(d).trim()).filter(Boolean) : []
      byId.set(id, {
        id,
        task,
        scope: String(raw.scope).trim(),
        normScope,
        after,
        readOnly: raw.readOnly === true,
        model: String(raw.model || '').trim(),
      })
    }

    for (const shard of byId.values()) {
      for (const dep of shard.after) {
        if (!byId.has(dep) || dep === shard.id) {
          throw new Error('Shard ' + shard.id + ' references unknown or self dependency: ' + dep)
        }
      }
    }

    /** @type {string[][]} */
    const waves = []
    /** @type {Set<string>} */
    const scheduled = new Set()
    /** @type {string[]} */
    const writeConflictsSeparated = []

    while (scheduled.size < byId.size) {
      /** @type {typeof byId extends Map<any, infer V> ? V[] : never} */
      const ready = []
      for (const shard of byId.values()) {
        if (scheduled.has(shard.id)) continue
        if (shard.after.every((dep) => scheduled.has(dep))) ready.push(shard)
      }
      if (!ready.length) throw new Error('Dependency cycle detected across shards')

      /** @type {typeof ready} */
      const wave = []
      for (let i = 0; i < ready.length && wave.length < concurrencyLimit; i++) {
        const cand = ready[i]
        let conflict = false
        for (let j = 0; j < wave.length; j++) {
          const peer = wave[j]
          if ((!cand.readOnly || !peer.readOnly) && scopesOverlap(cand.normScope, peer.normScope)) {
            conflict = true
            writeConflictsSeparated.push(cand.id + '<->' + peer.id + ' (' + cand.scope + ')')
            break
          }
        }
        if (!conflict) wave.push(cand)
      }
      const waveIds = wave.map((w) => w.id)
      for (const id of waveIds) scheduled.add(id)
      waves.push(waveIds)
    }

    const constraintsLine =
      Array.isArray(input.constraints) && input.constraints.length
        ? input.constraints.slice(0, 6).join('; ')
        : 'Preserve existing tests and boundaries'

    /** @type {Record<string, { bytes: number, withinBudget: boolean, text: string }>} */
    const briefs = {}
    for (const shard of byId.values()) {
      const text = [
        '[BotStack · poteto/swarm:' + shard.id + '] ' + (shard.readOnly ? 'READ-ONLY' : 'WRITE-SCOPE: ' + shard.scope),
        'Goal: ' + goal.slice(0, 220),
        'Task: ' + shard.task.slice(0, 320),
        'Locks: ' + constraintsLine.slice(0, 260),
        'Stop: 2 identical non-progress attempts or out-of-scope write required.',
      ].join('\n')
      const bytes = utf8Bytes(text)
      briefs[shard.id] = { bytes, withinBudget: bytes <= 1600, text }
    }

    /** @type {string[]} */
    const stop = []
    /** @type {Set<string>} */
    const doneIds = new Set()
    if (Array.isArray(input.results)) {
      for (const r of input.results) {
        if (!r || typeof r !== 'object' || !byId.has(r.id)) continue
        if (r.status === 'done') doneIds.add(r.id)
        if (Array.isArray(r.fingerprints) && r.fingerprints.length >= 3) {
          const counts = new Map()
          for (const fp of r.fingerprints) {
            const k = String(fp)
            const nextCount = (counts.get(k) || 0) + 1
            counts.set(k, nextCount)
            if (nextCount >= 3) {
              stop.push(r.id)
              break
            }
          }
        }
      }
    }

    let nextWave = /** @type {string[]} */ ([])
    for (let w = 0; w < waves.length; w++) {
      const pending = waves[w].filter((id) => !doneIds.has(id) && !stop.includes(id))
      if (pending.length) {
        nextWave = pending
        break
      }
    }

    /** @type {string[]} */
    const judgeWarnings = []
    if (typeof input.judge === 'string' && input.judge.trim()) {
      const jFam = shardModelFamily(input.judge)
      if (jFam === 'unknown') {
        judgeWarnings.push('Judge model family is unknown; use a verified cross-family reviewer')
      } else {
        for (const shard of byId.values()) {
          if (!shard.readOnly && shard.model) {
            const aFam = shardModelFamily(shard.model)
            if (aFam === jFam) {
              judgeWarnings.push('Judge (' + input.judge + ') shares family ' + jFam + ' with writer shard "' + shard.id + '"')
            }
          }
        }
      }
    }

    return {
      origin: 'poteto/pstack (/swarm & Separate Before Serializing Shared State)',
      waves,
      writeConflictsSeparated,
      next: nextWave,
      stop,
      judgeWarnings,
      briefs,
    }
  }

  /**
   * Lightweight provider family helper inside `@section:pstack` so `pstack-router` remains standalone.
   * @param {string} model
   * @returns {string}
   */
  function shardModelFamily(model) {
    const m = String(model || '').toLowerCase()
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


  let routedCount = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, briefMode, preserveReadOnly] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'briefMode'),
      kettu.call('settings.get', 'preserveReadOnly'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      briefMode: /** @type {'lean' | 'standard'} */ (briefMode === 'standard' ? 'standard' : 'lean'),
      preserveReadOnly: preserveReadOnly !== false,
    }
  }

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { session, text } = payload
    const candidate = typeof text === 'string' && text.trim() ? text : session?.title || ''
    if (!candidate) return
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return
    }
    const compiled = pstackBrief(candidate, cfg.briefMode, cfg.preserveReadOnly)
    if (!compiled) return
    routedCount++
    const now = Date.now()
    if (routedCount === 1 || now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'pstack: ' + routedCount + ' routed · last=' + compiled.playbook + ' (' + compiled.bytes + 'B)',
      )
    }
    return {
      attach: [
        {
          title: 'pstack · ' + compiled.playbook,
          text: compiled.header,
        },
      ],
    }
  })

  /** @param {unknown} raw @returns {any} */
  function parseJsonObject(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON object string')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object')
    }
    return parsed
  }

  exports.pstack_route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.reframe_and_sharpen = async (
    /** @type {{ goal: string, playbook?: string, mode?: 'sharpen' | 'delusional-100x' | 'max-entropy' | 'in-your-own-words' | 'reverse-interview' }} */ args,
  ) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly, args?.mode)
  }

  exports.evaluate_project_goals = async (/** @type {{ specJson: string | Record<string, any> }} */ args) =>
    evaluateProjectGoals(parseJsonObject(args?.specJson))

  exports.coordinate_work = async (/** @type {{ planJson: string | Record<string, any> }} */ args) =>
    coordinateWork(parseJsonObject(args?.planJson))

  exports.route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.sharpen = async (
    /** @type {{ goal: string, playbook?: string, mode?: 'sharpen' | 'delusional-100x' | 'max-entropy' | 'in-your-own-words' | 'reverse-interview' }} */ args,
  ) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly, args?.mode)
  }

  exports.brief = async (/** @type {{ text: string, mode?: 'lean' | 'standard' }} */ args) => {
    const cfg = await syncSettings()
    return pstackBrief(args?.text, args?.mode || cfg.briefMode, cfg.preserveReadOnly)
  }

  exports.evaluateGoals = (/** @type {Record<string, any>} */ args) =>
    evaluateProjectGoals(parseJsonObject(args?.specJson ?? args))

  exports.coordinateWork = (/** @type {Record<string, any>} */ args) =>
    coordinateWork(parseJsonObject(args?.planJson ?? args))

  exports.lineage = () => ({
    module: 'botstack-pstack-router',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['pstack-router'],
  })
})()
