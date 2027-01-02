import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNovelTurnInput, runPairedBenchmark } from '../src/benchmark.mjs'
import { fastHash, toolSignature } from '../src/engine.mjs'

test('modular Kettu sandbox suite achieves >= 100x paired p95 speedup over v0.2.0 architecture (threshold-met)', async () => {
  const report = await runPairedBenchmark({ attempts: 24 })

  // 1. Fixed-horizon @botstack/core benchmark() gate (`reductionPct: 99` => >= 100x p95 speedup)
  assert.equal(
    report.endToEnd.verdict,
    'threshold-met',
    `Benchmark gate failed: ${JSON.stringify(report.endToEnd)}`,
  )
  assert.deepEqual(report.endToEnd.problems, [])
  assert.ok(
    report.endToEnd.speedupFactor >= 100,
    `Expected >= 100x end-to-end p95 speedup, observed ${report.endToEnd.speedupFactor}x (baseline=${report.endToEnd.baselineP95Ms}ms, candidate=${report.endToEnd.candidateP95Ms}ms)`,
  )

  // 2. Pure in-process multi-turn algorithmic hot path (zero subprocesses in either arm) is also dramatically faster
  assert.equal(report.inProcessMultiTurn.checksumGuard, true)
  assert.ok(
    report.inProcessMultiTurn.speedupFactor >= 25,
    `Expected strong in-process algorithmic speedup, observed ${report.inProcessMultiTurn.speedupFactor}x`,
  )

  // 3. Verify zero cross-turn static-input or hash-collision cache hits across warmup + E2E + 200-turn inputs
  const tags = [
    ...Array.from({ length: 5 }, (_, w) => `sandbox-warmup-${w}`),
    ...Array.from({ length: 24 }, (_, i) => `e2e-${i}`),
    ...Array.from({ length: 10 }, (_, w) => `jit-warm-${w}`),
    ...Array.from({ length: 200 }, (_, i) => `hot-turn-${i}`),
  ]
  const seenGoals = new Set()
  const seenCommands = new Set()
  const seenProses = new Set()
  const seenProseHashes = new Set()
  const seenToolSigs = new Set()
  for (const tag of tags) {
    const inp = buildNovelTurnInput(tag)
    seenGoals.add(inp.goal)
    seenCommands.add(inp.command)
    seenProses.add(inp.prose)
    seenProseHashes.add(fastHash(inp.prose))
    seenToolSigs.add(
      toolSignature({
        tool: 'write',
        kind: 'edit',
        command: inp.toolPayload.fileText,
        paths: inp.toolPayload.paths,
      }),
    )
  }
  assert.equal(seenGoals.size, tags.length)
  assert.equal(seenCommands.size, tags.length)
  assert.equal(seenProses.size, tags.length)
  assert.equal(seenProseHashes.size, tags.length)
  assert.equal(seenToolSigs.size, tags.length)
})
