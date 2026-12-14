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
      'budget stops before the next request at the exact cap',
      'budget.ts',
      /total >= cap/,
      'total > cap',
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
