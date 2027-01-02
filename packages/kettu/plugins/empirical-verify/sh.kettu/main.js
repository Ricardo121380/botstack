// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack · Empirical Verify & p95 Gate (botstack-empirical-verify v1.1.0)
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
    /\b(?:benchmark|p95|release|sign[ -]?off|verify|acceptance|blind review|evaluation|eval|statechart|bug[ -]duty)\b|验收|发版|盲审|盲评|性能测试|压测|基准测试|状态机验证/i

  const MERMAID_SAFE_ID_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

  /**
   * Deterministic finite-state-machine verifier & Mermaid `stateDiagram-v2` compiler (poteto's `/statechart`).
   * Checks reachability from `initial`, deadlock / livelock traps unable to reach `terminal` states,
   * nondeterministic duplicate transitions, invariant violations, and emits shortest counterexample traces.
   * @param {{
   *   name?: string,
   *   initial: string,
   *   terminal?: string[],
   *   transitions: Array<{ from: string, event: string, to: string, guard?: string }>,
   *   forbiddenStates?: string[]
   * }} model
   */
  function auditStatechart(model) {
    if (!model || typeof model !== 'object' || Array.isArray(model)) {
      throw new Error('Provide a statechart model object')
    }
    const initial = typeof model.initial === 'string' ? model.initial.trim() : ''
    if (!initial || initial.length > 80) throw new Error('Provide initial state name (1-80 chars)')
    if (!Array.isArray(model.transitions) || model.transitions.length === 0 || model.transitions.length > 256) {
      throw new Error('Provide 1-256 state transitions')
    }
    const terminalSet = new Set(
      Array.isArray(model.terminal)
        ? model.terminal.map((s) => String(s || '').trim()).filter(Boolean)
        : [],
    )
    const forbiddenSet = new Set(
      Array.isArray(model.forbiddenStates)
        ? model.forbiddenStates.map((s) => String(s || '').trim()).filter(Boolean)
        : [],
    )

    /** @type {Set<string>} */
    const allStates = new Set([initial, ...terminalSet])
    /** @type {Map<string, Array<{ event: string, to: string, guard: string }>>} */
    const outgoing = new Map()
    /** @type {Map<string, string[]>} */
    const reverseAdj = new Map()
    /** @type {Map<string, Set<string>>} */
    const determinismCheck = new Map()
    /** @type {string[]} */
    const nondeterministic = []

    for (let i = 0; i < model.transitions.length; i++) {
      const t = model.transitions[i]
      if (!t || typeof t !== 'object') throw new Error('Invalid transition at index ' + i)
      const from = String(t.from || '').trim()
      const to = String(t.to || '').trim()
      const event = String(t.event || '').trim()
      const guard = typeof t.guard === 'string' ? t.guard.trim() : ''
      if (!from || !to || !event) {
        throw new Error('Transition ' + i + ' requires non-empty from, event, and to')
      }
      allStates.add(from)
      allStates.add(to)
      let outList = outgoing.get(from)
      if (!outList) {
        outList = []
        outgoing.set(from, outList)
      }
      outList.push({ event, to, guard })

      let revList = reverseAdj.get(to)
      if (!revList) {
        revList = []
        reverseAdj.set(to, revList)
      }
      revList.push(from)

      const detKey = from + '\0' + event + '\0' + guard
      let targets = determinismCheck.get(detKey)
      if (!targets) {
        targets = new Set()
        determinismCheck.set(detKey, targets)
      }
      targets.add(to)
      if (targets.size === 2) {
        nondeterministic.push(from + ' --[' + event + (guard ? ' (' + guard + ')' : '') + ']--> ' + [...targets].join(' | '))
      }
    }

    // 1. Forward BFS from initial to record shortest paths & reachability
    /** @type {Map<string, string[]>} */
    const shortestTrace = new Map([[initial, [initial]]])
    const queue = [initial]
    for (let q = 0; q < queue.length; q++) {
      const cur = queue[q]
      const trace = shortestTrace.get(cur) || [cur]
      const edges = outgoing.get(cur) || []
      for (let e = 0; e < edges.length; e++) {
        const ed = edges[e]
        if (!shortestTrace.has(ed.to)) {
          shortestTrace.set(ed.to, [...trace, '--(' + ed.event + ')--> ' + ed.to])
          queue.push(ed.to)
        }
      }
    }

    /** @type {string[]} */
    const unreachableStates = []
    for (const st of allStates) {
      if (!shortestTrace.has(st)) unreachableStates.push(st)
    }

    // 2. Deadlock & livelock check (reverse BFS from terminal states when declared; otherwise sink non-terminal states)
    /** @type {Set<string>} */
    const canTerminate = new Set()
    if (terminalSet.size > 0) {
      const revQueue = [...terminalSet]
      for (const t of revQueue) canTerminate.add(t)
      for (let q = 0; q < revQueue.length; q++) {
        const cur = revQueue[q]
        const preds = reverseAdj.get(cur) || []
        for (let p = 0; p < preds.length; p++) {
          const pred = preds[p]
          if (!canTerminate.has(pred)) {
            canTerminate.add(pred)
            revQueue.push(pred)
          }
        }
      }
    }

    /** @type {Array<{ state: string, kind: 'deadlock' | 'livelock-trap' | 'forbidden-reached', shortestPath: string }>} */
    const violations = []
    for (const [st, trace] of shortestTrace.entries()) {
      const pathStr = trace.join(' ')
      if (forbiddenSet.has(st)) {
        violations.push({ state: st, kind: 'forbidden-reached', shortestPath: pathStr })
      }
      if (terminalSet.has(st)) continue
      const outEdges = outgoing.get(st) || []
      if (outEdges.length === 0) {
        violations.push({ state: st, kind: 'deadlock', shortestPath: pathStr })
      } else if (terminalSet.size > 0 && !canTerminate.has(st)) {
        violations.push({ state: st, kind: 'livelock-trap', shortestPath: pathStr })
      }
    }

    // 3. Compile Mermaid stateDiagram-v2
    /** @type {Map<string, string>} */
    const idMap = new Map()
    let aliasIdx = 0
    const mermaidLines = ['stateDiagram-v2']
    for (const st of allStates) {
      if (MERMAID_SAFE_ID_RE.test(st)) {
        idMap.set(st, st)
      } else {
        const alias = 'S' + ++aliasIdx
        idMap.set(st, alias)
        mermaidLines.push('  state "' + st.replace(/"/g, "'") + '" as ' + alias)
      }
    }
    mermaidLines.push('  [*] --> ' + idMap.get(initial))
    for (let i = 0; i < model.transitions.length; i++) {
      const t = model.transitions[i]
      const fId = idMap.get(String(t.from).trim())
      const tId = idMap.get(String(t.to).trim())
      const label = (String(t.event).trim() + (t.guard ? ' [' + String(t.guard).trim() + ']' : '')).replace(/:/g, ';')
      mermaidLines.push('  ' + fId + ' --> ' + tId + ' : ' + label)
    }
    for (const term of terminalSet) {
      if (idMap.has(term)) mermaidLines.push('  ' + idMap.get(term) + ' --> [*]')
    }

    const ok =
      unreachableStates.length === 0 &&
      nondeterministic.length === 0 &&
      violations.length === 0
    return {
      origin: 'poteto/pstack (/statechart & /create-formal-verification-skill)',
      name: model.name || 'state-machine',
      ok,
      verdict: ok ? 'sound' : 'counterexample-found',
      stateCount: allStates.size,
      transitionCount: model.transitions.length,
      unreachableStates,
      nondeterministic,
      violations,
      mermaid: mermaidLines.join('\n'),
    }
  }


  let verifyCalls = 0
  let benchCalls = 0

  async function syncSettings() {
    const [enabled, sessionScope, attachVerifyChecklist, requireNegativeControl] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'attachVerifyChecklist'),
      kettu.call('settings.get', 'requireNegativeControl'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      attachVerifyChecklist: attachVerifyChecklist !== false,
      requireNegativeControl: requireNegativeControl !== false,
    }
  }

  /** @param {unknown} raw @returns {any[]} */
  function parseJsonArray(raw) {
    if (Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON array string')
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Expected a JSON array')
    return parsed
  }

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { session, text } = payload
    const cfg = await syncSettings()
    if (
      !cfg.enabled ||
      !cfg.attachVerifyChecklist ||
      !matchesSessionScope(session?.origin, cfg.sessionScope)
    ) {
      return
    }
    const probeText = (typeof text === 'string' ? text : '') + '\n' + (session?.title || '')
    if (!VERIFY_TURN_TRIGGER_RE.test(probeText)) return
    return {
      attach: [
        {
          title: 'pstack · empirical-verify',
          text:
            '[BotStack · poteto/empirical-verify] Separate build vs runtime proof; pin probe digest; include 1 failing negative control; freeze >=20 paired samples before p95 claims (never use partial p95).',
        },
      ],
    }
  })

  exports.verify_empirically = async (
    /** @type {{ mapJson: string | unknown[], claim?: string }} */ args,
  ) => {
    const cfg = await syncSettings()
    const rows = parseJsonArray(args?.mapJson)
    const out = verifyEmpirically(rows, args?.claim, cfg.requireNegativeControl)
    verifyCalls++
    await kettu.call('status.set', 'verify: ' + verifyCalls + ' checks · last=' + out.verdict)
    return out
  }

  exports.check_benchmark = async (
    /** @type {{ baselineJson: string | (number|null)[], candidateJson: string | (number|null)[], attempts: number, reductionPct: number, mode?: 'cold' | 'warm' }} */ args,
  ) => {
    const baseline = parseJsonArray(args?.baselineJson)
    const candidate = parseJsonArray(args?.candidateJson)
    const out = checkBenchmark({
      attempts: args?.attempts,
      reductionPct: args?.reductionPct,
      mode: args?.mode || 'warm',
      baseline,
      candidate,
    })
    benchCalls++
    await kettu.call(
      'status.set',
      'bench: ' + benchCalls + ' gates · ' + out.verdict + (out.speedupFactor ? ' (' + out.speedupFactor + 'x)' : ''),
    )
    return out
  }

  /** @param {unknown} raw @returns {any} */
  function parseJsonObj(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON object string')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object')
    }
    return parsed
  }

  exports.check_judge_family = async (
    /** @type {{ authorModel: string, judgeModel: string }} */ args,
  ) => compareFamilies(args?.authorModel || '', args?.judgeModel || '')

  exports.audit_statechart = async (
    /** @type {{ modelJson: string | Record<string, any> }} */ args,
  ) => auditStatechart(parseJsonObj(args?.modelJson))

  exports.verifyEvidence = async (/** @type {{ rows: unknown[], claim?: string }} */ args) => {
    const cfg = await syncSettings()
    return verifyEmpirically(parseJsonArray(args?.rows), args?.claim, cfg.requireNegativeControl)
  }

  exports.checkBenchmark = async (
    /** @type {{ attempts: number, reductionPct: number, mode?: 'cold' | 'warm', baseline: (number|null)[], candidate: (number|null)[] }} */ args,
  ) => checkBenchmark(args)

  exports.compareFamilies = async (
    /** @type {{ authorModel: string, judgeModel: string }} */ args,
  ) => compareFamilies(args?.authorModel || '', args?.judgeModel || '')

  exports.auditStatechart = (/** @type {Record<string, any>} */ args) =>
    auditStatechart(parseJsonObj(args?.modelJson ?? args))

  exports.lineage = () => ({
    module: 'botstack-empirical-verify',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['empirical-verify'],
  })
})()
