// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · pstack Router (botstack-pstack-router v1.0.0)
// Lineage: poteto (Lily Scott / @potetotes · 土豆姐)'s pstack & X Bot prompt architecture.
// Headless Kettu Bot optimization module — zero custom UI, zero external MCP, pure sandbox ES2022.

;(function () {
  'use strict'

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

  exports.pstack_route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.reframe_and_sharpen = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.sharpen = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.brief = async (/** @type {{ text: string, mode?: 'lean' | 'standard' }} */ args) => {
    const cfg = await syncSettings()
    return pstackBrief(args?.text, args?.mode || cfg.briefMode, cfg.preserveReadOnly)
  }

  exports.lineage = () => ({
    module: 'botstack-pstack-router',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['pstack-router'],
  })
})()
