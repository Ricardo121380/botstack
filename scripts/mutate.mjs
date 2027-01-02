import {
  mkdtempSync,
  mkdirSync,
  cpSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

const tmp = mkdtempSync(join(tmpdir(), 'botstack-mutants-'))
try {
  for (const dir of ['packages', 'scripts', 'test'])
    cpSync(dir, join(tmp, dir), { recursive: true })
  cpSync('package.json', join(tmp, 'package.json'))
  mkdirSync(join(tmp, 'node_modules', '@botstack'), { recursive: true })
  symlinkSync(
    join(tmp, 'packages', 'core'),
    join(tmp, 'node_modules', '@botstack', 'core'),
    'dir',
  )
  symlinkSync(
    join(tmp, 'packages', 'orca'),
    join(tmp, 'node_modules', '@botstack', 'orca'),
    'dir',
  )

  for (const [name, file, pattern, replacement, testFile = 'packages/orca/test/core.test.mjs'] of [
    [
      'copy checks each variant against caller limits',
      'packages/core/src/review.ts',
      /const beatsOk = list\(v\.beats, spec\.beats\)/,
      'const beatsOk = true',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'clearance requires both owners and an independent approval field',
      'packages/core/src/review.ts',
      /!meaningful\(proof\.owner\)/,
      'false',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'small copy respects output-only constraints without assigning a skill',
      'packages/core/src/workflow.ts',
      /skills:\s*uncertain\s*\|\|\s*inline/,
      'skills: uncertain',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'specialist returns distinguish a proposal from a measured check',
      'packages/core/src/delivery.ts',
      /x\.status\s*===\s*'checked'\s*&&\s*!x\.observed/,
      'false',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'a bounded checkpoint detects same-revision lock drift',
      'packages/core/src/episode.ts',
      /pins\.some\(\s*\(?p\)?\s*=>\s*p\s*!==\s*expected\)/,
      'false',
      'packages/orca/test/memory.test.mjs',
    ],
    [
      'measured frames bind both file digests',
      'packages/core/src/measurements.ts',
      /a\.artifact\s*!==\s*b\.artifactAfter/,
      'false',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'no samples cannot pass screening',
      'packages/core/src/media.ts',
      /p\.checks\s*===\s*0/,
      'false',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'formal copy stays with its writer',
      'packages/core/src/delivery.ts',
      /!major\s*\?/,
      'true ?',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'missing usage never counts as savings',
      'packages/core/src/outcomes.ts',
      /row\.quality\s*<\s*peer\.quality/,
      'false',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'approvals never merge',
      'packages/core/src/delivery.ts',
      /row\.kind\s*===\s*'approval'\s*\?\s*i\s*:\s*null/,
      'null',
      'packages/core/test/delivery.test.mjs',
    ],
    [
      'unknown !== fresh',
      'packages/core/src/snapshot.ts',
      /if \(!ack\) return 'unknown'/,
      "if (!ack) return 'fresh'",
      'packages/orca/test/memory.test.mjs',
    ],
    [
      'real MCP stdio serves all five memory tools',
      'packages/core/src/mcp-server.ts',
      /profile === 'verification'/,
      'false',
      'packages/orca/test/memory.test.mjs',
    ],
    [
      'incremental journal catches intra-turn',
      'packages/orca/src/pressure.ts',
      /AND hidden=0 AND kind IN/,
      'AND hidden=0 AND root=1 AND kind IN',
      'packages/orca/test/memory.test.mjs',
    ],
    [
      'no call cannot qualify a new tool',
      'packages/core/src/rollout.ts',
      /if \(!after.calls\)/,
      'if (false)',
      'packages/orca/test/roles.test.mjs',
    ],
    [
      'restricted profiles enforce discovery and dispatch together',
      'packages/core/src/mcp-server.ts',
      /allowed\.includes\(t\.name\)/,
      'true',
      'packages/orca/test/roles.test.mjs',
    ],
    [
      'handoffs require every field',
      'packages/core/src/handoff.ts',
      /bytes > checkpointLimit/,
      'false',
      'packages/orca/test/roles.test.mjs',
    ],
    [
      'budget stops before the next request at the exact cap',
      'packages/core/src/budget.ts',
      /total >= cap/,
      'total > cap',
      'packages/orca/test/budget.test.mjs',
    ],
    [
      'a frozen turn reserve stops a request',
      'packages/core/src/budget.ts',
      /if \(cap - total < reserve\)/,
      'if (false)',
      'packages/orca/test/budget.test.mjs',
    ],
    [
      'single-task loss blocks a cheap arm even with a high aggregate',
      'packages/core/src/budget.ts',
      /p.lean > thresholds.maxTaskLoss/,
      'p.lean > 100',
      'packages/orca/test/budget.test.mjs',
    ],
    [
      'partial p95 is inconclusive',
      'packages/core/src/benchmark.ts',
      /candidate.attempts === attempts && candidate.p95/,
      'candidate.attempts <= attempts && candidate.p95',
      'packages/orca/test/adoption.test.mjs',
    ],
    [
      'quality rejects same-family or repeated judge sessions',
      'packages/core/src/quality.ts',
      /a.session === b.session/,
      'false',
      'packages/orca/test/adoption.test.mjs',
    ],
    [
      'reads are not executions',
      'packages/orca/src/adoption.ts',
      /if \(!tool \|\| !tools.includes\(tool\)\) continue/,
      'if (!tool || !tools.includes(tool) || e.state === "failed") continue',
      'packages/orca/test/adoption.test.mjs',
    ],
    [
      'credential negative control',
      'packages/orca/src/guards.ts',
      /if\s*\(leak.test\(text\)\)/,
      'if (false)',
    ],
    [
      'empty-map negative control',
      'packages/core/src/evidence.ts',
      /rows.length\s*>\s*0\s*&&\s*!gaps.length/,
      '!gaps.length',
    ],
    [
      'evidence rejects changed probes',
      'packages/core/src/evidence.ts',
      /v.testBefore\s*!==\s*v.testAfter/,
      'false',
      'packages/orca/test/workflow.test.mjs',
    ],
    [
      'independent review requires fresh integrated evidence',
      'packages/core/src/team.ts',
      /warnings.length\s*===\s*0/,
      'true',
      'packages/orca/test/workflow.test.mjs',
    ],
    [
      'approvals cannot be batch routed',
      'packages/core/src/delivery.ts',
      /if\s*\(input\.kind\s*===\s*'approval'\)/,
      'if (false)',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'handoff guard flags oversized orchestration prompts without truncation',
      'packages/orca/src/guards.ts',
      /bytes\s*>\s*budget/,
      'false',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'handoff guard flags oversized launch prompts and inline CLI dispatches without truncation',
      'packages/orca/src/guards.ts',
      /const guardKind = \['launch', 'orchestration'\]\.includes\(kind\)/,
      "const guardKind = kind === 'orchestration'",
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'handoff guard flags oversized launch prompts and inline CLI dispatches without truncation',
      'packages/orca/src/guards.ts',
      /if\s*\(inline && inline\.bytes > budget\)/,
      'if (false)',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'handoff guard covers orchestration task-create and file-backed spec payloads',
      'packages/orca/src/guards.ts',
      /'task-create', 'task-update', /,
      '',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'media guard catches lossless review PNGs and high-volume image bursts',
      'packages/orca/src/guards.ts',
      /if\s*\(s\.mediaGuard\)/,
      'if (false)',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'policyForBot scopes memory conflict linting to managed policy bots only',
      'packages/core/src/policy.ts',
      /return managed \? policy : \{ bannedModels: \[\], bannedEfforts: \[\], bannedRules: \[\] \}/,
      'return policy',
      'packages/orca/test/v08-single-front-desk.test.mjs',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'packages/core/src/memory-context.ts',
      /params\.profile\s*===\s*'verification'\s*\|\|\s*params\.profile\s*===\s*'evidence'/,
      'false',
      'packages/orca/test/v08-memory-integration.test.mjs',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'packages/core/src/memory-context.ts',
      /tombDocs\.has\(docId\)/,
      'false',
      'packages/orca/test/v08-memory-integration.test.mjs',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'packages/core/src/memory-context.ts',
      /block\.projectId\s*!==\s*project\.projectId/,
      'false',
      'packages/orca/test/v08-memory-integration.test.mjs',
    ],
    [
      'incremental sync, projection guard, proposal queue, revocation, isolation and budget cap',
      'packages/core/src/memory-context.ts',
      /snippets\.length\s*>=\s*MAX_MEMORY_SNIPPETS/,
      'false',
      'packages/orca/test/v08-memory-integration.test.mjs',
    ],
    [
      'execution-guard works standalone',
      'packages/kettu/plugins/execution-guard/sh.kettu/main.js',
      /if\s*\(cfg\.blockSecrets && cmd\.length >= 14 && SECRET_LEAK_RE\.test\(cmd\)\)/,
      'if (false)',
      'packages/kettu/test/modular-suite.test.mjs',
    ],
    [
      'destructive command guard, non-execute loop-breaker specificity',
      'packages/kettu/plugins/execution-guard/sh.kettu/main.js',
      /if\s*\(cfg\.blockDestructive && cmd && DESTRUCTIVE_CMD_RE\.test\(cmd\)\)/,
      'if (false)',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'checkBenchmark enforces fixed-horizon p95 rules',
      'packages/kettu/src/engine.mjs',
      /const full = b\.attempts === attempts && c\.attempts === attempts && b\.p95 !== null && c\.p95 !== null/,
      'const full = c.attempts <= attempts && b.p95 !== null && c.p95 !== null',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'compiled policy linter matches @botstack/core',
      'packages/kettu/src/engine.mjs',
      /if \(!bareLine && !EFFORT_CONTEXT_RE\.test\(before\)\) continue/,
      'if (false) continue',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'context-guard ignores gh pr create --body',
      'packages/kettu/src/engine.mjs',
      /\(isAgentCmd && \(arg === '--body' \|\| arg === '--spec'\)\)/,
      "(arg === '--body' || arg === '--spec')",
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'execution-guard preserves',
      'packages/kettu/plugins/execution-guard/sh.kettu/main.js',
      /const hasInlineTitleDetail = \/\\s\/\.test\(tool\.trim\(\)\)/,
      'const hasInlineTitleDetail = /s/.test(tool.trim())',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'execution-guard preserves',
      'packages/kettu/src/build.mjs',
      /!isStepAligned\(s\.default - base, s\.step\)/,
      'false',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'execution-guard exact command check prevents false loop denials',
      'packages/kettu/plugins/execution-guard/sh.kettu/main.js',
      /prev\.cmd === cmd/,
      'true',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'execution-guard exact command check prevents false loop denials',
      'packages/kettu/src/engine.mjs',
      /stripInlineEmphasis\(lower, false\)/,
      'lower',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'evaluateProjectGoals rejects vague unquantified targets',
      'packages/kettu/src/engine.mjs',
      /!QUANTIFIED_TARGET_RE\.test\(target\)/,
      'false',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'coordinateWork rejects path traversal/cycles',
      'packages/kettu/src/engine.mjs',
      /\(!cand\.readOnly \|\| !peer\.readOnly\) && scopesOverlap\(cand\.normScope, peer\.normScope\)/,
      'false',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'codeCommentAudit, inspectSuppressionWrite, and auditStatechart enforce negative controls',
      'packages/kettu/src/engine.mjs',
      /if \(!cmd \|\| !SHELL_WRITE_RE\.test\(cmd\)\) return null/,
      'if (!cmd) return null',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
    [
      'codeCommentAudit, inspectSuppressionWrite, and auditStatechart enforce negative controls',
      'packages/kettu/src/engine.mjs',
      /if \(outEdges\.length === 0\)/,
      'if (false)',
      'packages/kettu/test/edge-cases.test.mjs',
    ],
  ]) {
    const path = join(tmp, file),
      clean = readFileSync(path, 'utf8'),
      bad = clean.replace(pattern, replacement)
    assert.notEqual(clean, bad, 'Pattern did not match: ' + file + ' ' + pattern)
    function check() {
      return spawnSync(
        process.execPath,
        ['--test', '--test-reporter=tap', '--test-name-pattern=' + name, testFile],
        { cwd: tmp, encoding: 'utf8' },
      )
    }
    const before = check()
    assert.equal(before.status, 0, before.stdout + before.stderr)
    writeFileSync(path, bad)
    const red = check()
    assert.equal(red.status, 1, red.stdout + red.stderr)
    assert.match(red.stdout, new RegExp('not ok [0-9]+ - ' + name))
    assert.match(red.stdout, /ERR_ASSERTION/)
    writeFileSync(path, clean)
    const restored = check()
    assert.equal(restored.status, 0, restored.stdout + restored.stderr)
    console.log(name, [before.status, red.status, restored.status].join(' -> '), 'ERR_ASSERTION')
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
