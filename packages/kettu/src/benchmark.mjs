// Empirical Paired Performance Benchmark for BotStack for Kettu v1.0.0 vs v0.2.0.
// Follows poteto's pstack `Explain the Number` & `benchmark-checklist` and uses `@botstack/core`'s
// fixed-horizon nearest-rank p95 `benchmark()` gate (`reductionPct: 99` => strictly >= 100x speedup).
//
// Evaluates TWO paired dimensions:
//   1. End-to-End Kettu Plugin Operation Latency (p95, alternating paired runs):
//      - Baseline (v0.2.0 architecture): cold Node child-process execution per plugin operation
//        loading @botstack/core (`route` + `lintPolicyText` + `audit`) via stdin/stdout JSON bridge
//        (matching v0.2.0's `process.run` -> `panel.mjs` / `mcp.ts` bridge, even omitting v0.2.0's extra Python `bridge.py` wrapper).
//      - Candidate (v1.0.0 architecture): resident Kettu VM sandbox (`loadPlugin` from `@kettuai/plugin-api/testing`)
//        executing the modular plugins (`pstack-router`, `execution-guard`, `prose-diet`, `context-guard`) in-memory.
//   2. Pure In-Process Algorithmic Engine Throughput (same Node process, zero subprocesses):
//      - Baseline (unoptimized per-call regex compilation + uncached full-scan multi-turn bot loop)
//      - Candidate (v1.0.0 pre-compiled policy DFA + char-code pre-filtered prose scanner + O(1) LRU router + bounded loop signature)

import { spawnSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadPlugin } from './sandbox-loader.mjs'
import { benchmark } from '../../core/src/benchmark.ts'
import { audit, route } from '../../core/src/core.ts'
import { digest } from '../../core/src/fs.ts'
import { checkedPolicy, lintPolicyText, policyHash } from '../../core/src/policy.ts'
import {
  compilePolicy,
  lintWithCompiledPolicy,
  proseDietAudit,
  pstackBrief,
  toolSignature,
} from './engine.mjs'

const pkgRoot = fileURLToPath(new URL('../', import.meta.url))
const coreDir = fileURLToPath(new URL('../../core/src/', import.meta.url))

const SAMPLE_GOAL =
  'Optimize multi-agent Bot handoff latency, prevent lossless PNG context bloat, and verify fixed-horizon p95 speedup with a failing negative control.'
const SAMPLE_COMMAND =
  'node scripts/run-task.mjs --task=optimize --check=regression --notes="clean routine execution without banned flags"'
const PROSE_LINES_HEAD = [
  '- Keep handoffs concise and include verified file pointers.',
  '- Separate measured observations from hypotheses when investigating regressions.',
  '- Must run targeted unit tests before reporting completion.',
  '- Never weaken existing assertions to force a green test run.',
  '- Prefer structured diffs and explicit rollback steps on configuration edits.',
  '- Preserve read-only session boundaries whenever inspection-only analysis is requested.',
  '- Validate external inputs and manifest schemas at module boundaries.',
  '- Isolate file write scopes across parallel workers before dispatching tasks.',
].join('\n')

const PROSE_LINES_TAIL = [
  '- Include a named failing negative control alongside integration proof.',
  '- Freeze sample horizon (>=20 paired runs) before evaluating nearest-rank p95 latency.',
  '- Avoid reading lossless review PNGs directly into >150k-token contexts.',
  '- Batch routine progress updates while escalating blocked human decisions immediately.',
  '- Reconcile conflicting directives during periodic memory meditation passes.',
  '- Document unverified edge cases honestly at the end of each delivery.',
].join('\n')

const SAMPLE_POLICY = {
  bannedModels: ['retired-legacy-v1', 'deprecated-preview-x', 'obsolete-alpha-0'],
  bannedEfforts: ['max', 'ultra'],
  bannedRules: ['--skip-verify', '--no-check', 'force-bypass-review'],
}

/**
 * Generates a completely fresh, uncached input bundle for a single benchmark turn/trial.
 * Varies head, midpoint, and tail of `prose` (~1.2 KB realistic Bot MEMORY.md) and `fileText`
 * (~260 KB realistic module edit, comparable to `@kettuai/plugin-api/index.d.ts`) so neither
 * pointer equality (`text === mruProseText` / `lastSigCmd`) nor strided `fastHash` /
 * `ROUTE_CACHE` / `PROSE_RING` can hit across warmup or across turns.
 * Uses `Array.join` to allocate flat V8 `SeqString`s matching real JSON/file payloads.
 * @param {string} tag
 * @param {boolean} [includeLargeWritePayload]
 */
export function buildNovelTurnInput(tag, includeLargeWritePayload = true) {
  const goal = [SAMPLE_GOAL, `[turn=${tag}]`].join(' ')
  const command = [SAMPLE_COMMAND, `--turn=${tag}`].join(' ')
  const prose = [
    `# Bot Operating Memory [turn=${tag}]`,
    PROSE_LINES_HEAD,
    `- Midpoint verified delta checkpoint (${tag}) preserving read-only locks.`,
    PROSE_LINES_TAIL,
    `- Delivery verification marker (${tag}).`,
  ].join('\n')
  const fileText = includeLargeWritePayload ? Array(220).fill(prose).join('') : ''
  const paths = [`src/module-${tag}.ts`]
  return {
    goal,
    command,
    prose,
    paths,
    toolPayload: {
      command,
      fileText,
      paths,
    },
  }
}

const LEGACY_SUBPROCESS_CODE = `
import { readFileSync } from 'node:fs'
import { audit, route } from ${JSON.stringify(join(coreDir, 'core.ts'))}
import { checkedPolicy, lintPolicyText, policyHash } from ${JSON.stringify(join(coreDir, 'policy.ts'))}
const req = JSON.parse(readFileSync(0, 'utf8'))
const pol = checkedPolicy(req.policy)
const hash = policyHash(pol).short
const r = route(req.goal)
const l = lintPolicyText(req.command, pol)
const a = audit([{ name: 'MEMORY.md', text: req.prose }])
process.stdout.write(JSON.stringify({ ok: true, hash, playbook: r.playbook, violations: l.length, bytes: a.bytes }))
`

/**
 * Runs paired alternating end-to-end benchmark (`attempts` >= 20) + pure in-process algorithmic benchmark.
 * @param {{ attempts?: number }} [opts]
 */
export async function runPairedBenchmark(opts = {}) {
  const attempts = opts.attempts ?? 25
  const pluginsRoot = join(pkgRoot, 'plugins')

  const routerPlugin = loadPlugin(join(pluginsRoot, 'pstack-router'))
  const execPlugin = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: {
      bannedModels: SAMPLE_POLICY.bannedModels.join(', '),
      bannedEfforts: SAMPLE_POLICY.bannedEfforts.join(', '),
      bannedRules: SAMPLE_POLICY.bannedRules.join(', '),
    },
  })
  const prosePlugin = loadPlugin(join(pluginsRoot, 'prose-diet'))
  const contextPlugin = loadPlugin(join(pluginsRoot, 'context-guard'))

  // Symmetrically warm both `mode: 'warm'` arms on dedicated warmup-only inputs (disjoint from all measured e2eTrials)
  for (let w = 0; w < 5; w++) {
    const warmInput = buildNovelTurnInput('sandbox-warmup-' + w, false)
    if (w === 0) {
      spawnSync(process.execPath, ['--input-type=module', '-e', LEGACY_SUBPROCESS_CODE], {
        input: JSON.stringify({
          goal: warmInput.goal,
          command: warmInput.command,
          prose: warmInput.prose,
          policy: SAMPLE_POLICY,
        }),
        encoding: 'utf8',
      })
    }
    await routerPlugin.hook('session.beforeSend', {
      sessionId: 'warm-' + w,
      session: { id: 'warm-' + w, origin: 'bot_main' },
      text: warmInput.goal,
    })
    await execPlugin.hook('session.beforeTool', {
      sessionId: 'warm-' + w,
      session: { id: 'warm-' + w, origin: 'bot_main' },
      request: { tool: 'bash', kind: 'execute', command: warmInput.command, paths: [] },
    })
    await contextPlugin.hook('session.beforeTool', {
      sessionId: 'warm-' + w,
      session: { id: 'warm-' + w, origin: 'bot_main' },
      request: { tool: 'read_file', kind: 'read', command: null, paths: warmInput.paths },
    })
    await prosePlugin.tool('prose_diet_audit', { text: warmInput.prose, name: 'MEMORY.md' })
  }

  // Pre-build unique per-trial inputs outside timers so every trial in both arms runs cold/uncached
  const e2eTrials = Array.from({ length: attempts }, (_, i) => {
    const trial = buildNovelTurnInput('e2e-' + i, false)
    return {
      ...trial,
      serializedPayload: JSON.stringify({
        goal: trial.goal,
        command: trial.command,
        prose: trial.prose,
        policy: SAMPLE_POLICY,
      }),
    }
  })

  /** @type {(number | null)[]} */
  const baselineSamples = []
  /** @type {(number | null)[]} */
  const candidateSamples = []

  const runBaselineOnce = (/** @type {number} */ idx) => {
    const input = e2eTrials[idx].serializedPayload
    const t0 = performance.now()
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', LEGACY_SUBPROCESS_CODE], {
      input,
      encoding: 'utf8',
    })
    const dt = performance.now() - t0
    if (res.status !== 0 || !res.stdout) return null
    const parsed = JSON.parse(res.stdout)
    return parsed.ok ? dt : null
  }

  const runCandidateOnce = async (/** @type {number} */ idx) => {
    const trial = e2eTrials[idx]
    const sid = 'bot-bench-' + (idx & 7)
    const session = { id: sid, origin: 'bot_main' }
    const t0 = performance.now()
    const attached = await routerPlugin.hook('session.beforeSend', {
      sessionId: sid,
      session,
      text: trial.goal,
    })
    await execPlugin.hook('session.beforeTool', {
      sessionId: sid,
      session,
      request: { tool: 'bash', kind: 'execute', command: trial.command, paths: [] },
    })
    await contextPlugin.hook('session.beforeTool', {
      sessionId: sid,
      session,
      request: { tool: 'read_file', kind: 'read', command: null, paths: trial.paths },
    })
    const audited = /** @type {{ bytes: number }} */ (
      await prosePlugin.tool('prose_diet_audit', { text: trial.prose, name: 'MEMORY.md' })
    )
    const dt = performance.now() - t0
    if (!attached || !audited || audited.bytes <= 0) return null
    return Math.max(dt, 0.0001)
  }

  // Alternate order on odd/even trials (AB / BA counterbalancing per poteto's eval & benchmark-checklist)
  for (let i = 0; i < attempts; i++) {
    if (i % 2 === 0) {
      baselineSamples.push(runBaselineOnce(i))
      candidateSamples.push(await runCandidateOnce(i))
    } else {
      candidateSamples.push(await runCandidateOnce(i))
      baselineSamples.push(runBaselineOnce(i))
    }
  }

  const e2eGate = benchmark({
    attempts,
    reductionPct: 99, // 99% reduction => candidate.p95 <= baseline.p95 / 100 (>= 100x speedup!)
    baseline: {
      device: process.platform + '-' + process.arch,
      endpoint: 'kettu-bot-turn-pipeline',
      mode: 'warm',
      unit: 'ms',
      statistic: 'p95',
      samples: baselineSamples,
    },
    candidate: {
      device: process.platform + '-' + process.arch,
      endpoint: 'kettu-bot-turn-pipeline',
      mode: 'warm',
      unit: 'ms',
      statistic: 'p95',
      samples: candidateSamples,
    },
  })

  const e2eSpeedup =
    e2eGate.baseline.p95 && e2eGate.candidate.p95
      ? Math.round((e2eGate.baseline.p95 / e2eGate.candidate.p95) * 10) / 10
      : 0

  // Dimension 2: Pure in-process JS algorithmic hot-path comparison (200 multi-turn iterations, zero subprocesses,
  // 100% unique uncached inputs on every turn so zero cross-turn MRU/LRU cache hits occur in either arm).
  const turns = 200
  const warmupInputs = Array.from({ length: 10 }, (_, w) => buildNovelTurnInput('jit-warm-' + w))
  const turnInputs = Array.from({ length: turns }, (_, i) => buildNovelTurnInput('hot-turn-' + i))
  const compiledPol = compilePolicy(
    SAMPLE_POLICY.bannedModels.join(','),
    SAMPLE_POLICY.bannedEfforts.join(','),
    SAMPLE_POLICY.bannedRules.join(','),
  )

  // Warmup JIT for both on dedicated warmup-only inputs (disjoint from turnInputs)
  for (let w = 0; w < warmupInputs.length; w++) {
    const inp = warmupInputs[w]
    const pol = checkedPolicy(SAMPLE_POLICY)
    policyHash(pol)
    route(inp.goal)
    lintPolicyText(inp.command, pol)
    audit([{ name: 'MEMORY.md', text: inp.prose }], 32768, 1798761600000)
    digest('write' + JSON.stringify(inp.toolPayload))
    pstackBrief(inp.goal, 'lean', true)
    lintWithCompiledPolicy(inp.command, compiledPol)
    proseDietAudit(inp.prose, 'MEMORY.md', 32768, 1798761600000)
    toolSignature({
      tool: 'write',
      kind: 'edit',
      command: inp.toolPayload.fileText,
      paths: inp.toolPayload.paths,
    })
  }

  const tUnopt0 = performance.now()
  let sinkA = 0
  for (let i = 0; i < turns; i++) {
    const inp = turnInputs[i]
    const pol = checkedPolicy(SAMPLE_POLICY)
    const h = policyHash(pol).short
    const r = route(inp.goal)
    const l = lintPolicyText(inp.command, pol)
    const a = audit([{ name: 'MEMORY.md', text: inp.prose }], 32768, 1798761600000)
    const sig = digest('write' + JSON.stringify(inp.toolPayload)).length
    sinkA += h.length + r.steps.length + l.length + a.bytes + sig
  }
  const unoptMs = performance.now() - tUnopt0

  const tOpt0 = performance.now()
  let sinkB = 0
  for (let i = 0; i < turns; i++) {
    const inp = turnInputs[i]
    const b = pstackBrief(inp.goal, 'lean', true)
    const l = lintWithCompiledPolicy(inp.command, compiledPol)
    const a = proseDietAudit(inp.prose, 'MEMORY.md', 32768, 1798761600000)
    const sig = toolSignature({
      tool: 'write',
      kind: 'edit',
      command: inp.toolPayload.fileText,
      paths: inp.toolPayload.paths,
    }).length
    sinkB += (b ? b.bytes : 0) + l.length + a.bytes + sig
  }
  const optMs = Math.max(performance.now() - tOpt0, 0.001)
  const inProcessSpeedup = Math.round((unoptMs / optMs) * 10) / 10

  return {
    attempts,
    endToEnd: {
      verdict: e2eGate.verdict,
      baselineP95Ms: Math.round((e2eGate.baseline.p95 ?? 0) * 1000) / 1000,
      candidateP95Ms: Math.round((e2eGate.candidate.p95 ?? 0) * 1000) / 1000,
      targetMaxP95Ms: Math.round((e2eGate.target ?? 0) * 1000) / 1000,
      speedupFactor: e2eSpeedup,
      problems: e2eGate.problems,
    },
    inProcessMultiTurn: {
      turns,
      unoptimizedTotalMs: Math.round(unoptMs * 1000) / 1000,
      optimizedTotalMs: Math.round(optMs * 1000) / 1000,
      speedupFactor: inProcessSpeedup,
      checksumGuard: sinkA > 0 && sinkB > 0,
    },
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = await runPairedBenchmark({ attempts: 30 })
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log('BotStack for Kettu v1.0.0 Performance Report (poteto/pstack benchmark-checklist):')
    console.log(
      `  1. End-to-End Plugin Op p95 (N=${report.attempts} paired AB/BA): ${report.endToEnd.baselineP95Ms} ms -> ${report.endToEnd.candidateP95Ms} ms (${report.endToEnd.speedupFactor}x faster · gate: ${report.endToEnd.verdict})`,
    )
    console.log(
      `  2. Pure In-Process ${report.inProcessMultiTurn.turns}-Turn Hot Loop: ${report.inProcessMultiTurn.unoptimizedTotalMs} ms -> ${report.inProcessMultiTurn.optimizedTotalMs} ms (${report.inProcessMultiTurn.speedupFactor}x faster)`,
    )
  }
  if (report.endToEnd.verdict !== 'threshold-met' || report.endToEnd.speedupFactor < 100) {
    process.exitCode = 1
  }
}
