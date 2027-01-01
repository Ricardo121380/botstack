import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const tmp = mkdtempSync(join(tmpdir(), 'botstack-mutants-'))
try {
  for (const dir of ['src', 'test', 'scripts']) cpSync(dir, join(tmp, dir), { recursive: true })
  for (const [name, file, pattern, replacement, suite = 'core'] of [
    [
      'copy checks each variant against caller limits',
      'review.ts',
      /const beatsOk = list\(v\.beats, spec\.beats\)/,
      'const beatsOk = true',
      'delivery',
    ],
    [
      'clearance requires both owners and an independent approval field',
      'review.ts',
      /!meaningful\(proof\.owner\)/,
      'false',
      'delivery',
    ],
    [
      'small copy respects output-only constraints without assigning a skill',
      'workflow.ts',
      /skills:\s*uncertain\s*\|\|\s*inline/,
      'skills: uncertain',
      'delivery',
    ],
    [
      'specialist returns distinguish a proposal from a measured check',
      'delivery.ts',
      /x\.status\s*===\s*'checked'\s*&&\s*!x\.observed/,
      'false',
      'delivery',
    ],
    [
      'a bounded checkpoint detects same-revision lock drift',
      'episode.ts',
      /pins\.some\(\s*\(?p\)?\s*=>\s*p\s*!==\s*expected\)/,
      'false',
      'memory',
    ],
    [
      'measured frames bind both file digests',
      'measurements.ts',
      /a\.artifact\s*!==\s*b\.artifactAfter/,
      'false',
      'delivery',
    ],
    ['no samples cannot pass screening', 'media.ts', /p\.checks\s*===\s*0/, 'false', 'delivery'],
    ['formal copy stays with its writer', 'delivery.ts', /!major\s*\?/, 'true ?', 'delivery'],
    [
      'missing usage never counts as savings',
      'outcomes.ts',
      /row\.quality\s*<\s*peer\.quality/,
      'false',
      'delivery',
    ],
    [
      'approvals never merge',
      'delivery.ts',
      /row\.kind\s*===\s*'approval'\s*\?\s*i\s*:\s*null/,
      'null',
      'delivery',
    ],
    [
      'unknown !== fresh',
      'snapshot.ts',
      /if \(!ack\) return 'unknown'/,
      "if (!ack) return 'fresh'",
      'memory',
    ],
    [
      'real MCP stdio serves all five memory tools',
      'mcp-server.ts',
      /profile === 'verification'/,
      'false',
      'memory',
    ],
    [
      'incremental journal catches intra-turn',
      'pressure.ts',
      /AND hidden=0 AND kind IN/,
      'AND hidden=0 AND root=1 AND kind IN',
      'memory',
    ],
    [
      'no call cannot qualify a new tool',
      'rollout.ts',
      /if \(!after.calls\)/,
      'if (false)',
      'roles',
    ],
    [
      'restricted profiles enforce discovery and dispatch together',
      'mcp-server.ts',
      /allowed\.includes\(t\.name\)/,
      'true',
      'roles',
    ],
    ['handoffs require every field', 'handoff.ts', /bytes > checkpointLimit/, 'false', 'roles'],
    [
      'budget stops before the next request at the exact cap',
      'budget.ts',
      /total >= cap/,
      'total > cap',
      'budget',
    ],
    [
      'a frozen turn reserve stops a request',
      'budget.ts',
      /if \(cap - total < reserve\)/,
      'if (false)',
      'budget',
    ],
    [
      'single-task loss blocks a cheap arm even with a high aggregate',
      'budget.ts',
      /p.lean > thresholds.maxTaskLoss/,
      'p.lean > 100',
      'budget',
    ],
    [
      'partial p95 is inconclusive',
      'benchmark.ts',
      /candidate.attempts === attempts && candidate.p95/,
      'candidate.attempts <= attempts && candidate.p95',
      'adoption',
    ],
    [
      'quality rejects same-family or repeated judge sessions',
      'quality.ts',
      /a.session === b.session/,
      'false',
      'adoption',
    ],
    [
      'reads are not executions',
      'adoption.ts',
      /if \(!tool \|\| !tools.includes\(tool\)\) continue/,
      'if (!tool || !tools.includes(tool) || e.state === "failed") continue',
      'adoption',
    ],
    ['credential negative control', 'guards.ts', /if\s*\(leak.test\(text\)\)/, 'if (false)'],
    [
      'empty-map negative control',
      'evidence.ts',
      /rows.length\s*>\s*0\s*&&\s*!gaps.length/,
      '!gaps.length',
    ],
    [
      'evidence rejects changed probes',
      'evidence.ts',
      /v.testBefore\s*!==\s*v.testAfter/,
      'false',
      'workflow',
    ],
    [
      'independent review requires fresh integrated evidence',
      'team.ts',
      /warnings.length\s*===\s*0/,
      'true',
      'workflow',
    ],
    [
      'approvals cannot be batch routed',
      'delivery.ts',
      /if\s*\(input\.kind\s*===\s*'approval'\)/,
      'if (false)',
      'v08-single-front-desk',
    ],
    [
      'handoff guard flags oversized orchestration prompts without truncation',
      'guards.ts',
      /bytes\s*>\s*budget/,
      'false',
      'v08-single-front-desk',
    ],
    [
      'handoff guard flags oversized launch prompts and inline CLI dispatches without truncation',
      'guards.ts',
      /const guardKind = \['launch', 'orchestration'\]\.includes\(kind\)/,
      "const guardKind = kind === 'orchestration'",
      'v08-single-front-desk',
    ],
    [
      'handoff guard flags oversized launch prompts and inline CLI dispatches without truncation',
      'guards.ts',
      /if\s*\(inline && inline\.bytes > budget\)/,
      'if (false)',
      'v08-single-front-desk',
    ],
    [
      'handoff guard covers orchestration task-create and file-backed spec payloads',
      'guards.ts',
      /'task-create', 'task-update', /,
      '',
      'v08-single-front-desk',
    ],
    [
      'media guard catches lossless review PNGs and high-volume image bursts',
      'guards.ts',
      /if\s*\(s\.mediaGuard\)/,
      'if (false)',
      'v08-single-front-desk',
    ],
    [
      'policyForBot scopes memory conflict linting to managed policy bots only',
      'policy.ts',
      /return managed \? policy : \{ bannedModels: \[\], bannedEfforts: \[\], bannedRules: \[\] \}/,
      'return policy',
      'v08-single-front-desk',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'memory-context.ts',
      /params\.profile\s*===\s*'verification'\s*\|\|\s*params\.profile\s*===\s*'evidence'/,
      'false',
      'v08-memory-integration',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'memory-context.ts',
      /tombDocs\.has\(docId\)/,
      'false',
      'v08-memory-integration',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'memory-context.ts',
      /block\.projectId\s*!==\s*project\.projectId/,
      'false',
      'v08-memory-integration',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'memory-context.ts',
      /snippets\.length\s*>=\s*MAX_MEMORY_SNIPPETS/,
      'false',
      'v08-memory-integration',
    ],
  ]) {
    const path = join(tmp, 'src', file),
      clean = readFileSync(path, 'utf8'),
      bad = clean.replace(pattern, replacement)
    assert.notEqual(clean, bad)
    function check() {
      return spawnSync(
        process.execPath,
        [
          '--test',
          '--test-reporter=tap',
          '--test-name-pattern=' + name,
          'test/' + suite + '.test.mjs',
        ],
        { cwd: tmp, encoding: 'utf8' },
      )
    }
    const before = check()
    assert.equal(before.status, 0, before.stdout)
    writeFileSync(path, bad)
    const red = check()
    assert.equal(red.status, 1, red.stdout)
    assert.match(red.stdout, new RegExp('not ok [0-9]+ - ' + name))
    assert.match(red.stdout, /ERR_ASSERTION/)
    writeFileSync(path, clean)
    const restored = check()
    assert.equal(restored.status, 0, restored.stdout)
    console.log(name, [before.status, red.status, restored.status].join(' -> '), 'ERR_ASSERTION')
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
