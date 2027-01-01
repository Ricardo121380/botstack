import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brief, byteCeiling } from '@botstack/core/brief'
import { contractFor } from '@botstack/core/workflow'
import { promptDecision, defaults } from '../src/guards.ts'
import { digest } from '../src/local.ts'
import { budget, variants, nextTurn } from '@botstack/core/budget'
import { recordBudget, ledger } from '@botstack/core/ledger'
import { summarize, contextEstimates } from '../src/adoption.ts'
const scriptPath = (name) => fileURLToPath(new URL('../../../scripts/' + name, import.meta.url))

function fixture() {
  const runs = Array.from({ length: 6 }, (_, i) =>
    variants.map((arm, j) => {
      const id = 'fixture-' + i + '-' + j
      return {
        task: 'case-' + i,
        arm,
        id,
        artifact: digest(id),
        tokens: [100, 120, 150][j],
        schemas: j === 2 ? 1 : 0,
        reads: 0,
        calls: 0,
      }
    }),
  ).flat()
  return {
    protocol: digest('holdout'),
    author: 'gemini',
    runs,
    order: runs.map((r) => r.id),
    rounds: [0, 1].map((i) => ({
      model: 'claude',
      session: 'judge-' + i,
      grades: (i ? [...runs].reverse() : runs).map(({ id, artifact }) => ({
        id,
        artifact,
        marks: Array(5).fill(true),
      })),
    })),
  }
}
test('lean advice preserves authority, byte ceiling, original content and repeat safety', () => {
  const prompt = '仅分析这些迁移取舍，先给建议。\n\t结构 Ω  \n'
  const b = brief(prompt)
  assert.equal(b.mode, 'lean')
  assert.equal(Buffer.byteLength(b.header), b.bytes)
  assert.ok(b.bytes <= byteCeiling && b.bytes < b.standardBytes)
  const cfg = { ...defaults, contract: true, leanAdvice: true }
  assert.equal(promptDecision(prompt, 'launch', cfg).prompt, b.header + prompt)
  assert.deepEqual(promptDecision(b.header + prompt, 'orchestration', cfg), {})
  assert.deepEqual(promptDecision(prompt, 'driving', cfg), {})
  assert.deepEqual(promptDecision(prompt, 'launch', defaults), {})
  assert.ok(promptDecision(prompt, 'launch', { ...cfg, blockedText: 'Ω' }).deny)
  assert.equal(
    promptDecision(prompt, 'launch', { ...cfg, leanAdvice: false }).prompt,
    contractFor(prompt) + prompt,
  )
  assert.ok(promptDecision('[brief] ' + prompt, 'launch', { ...cfg, leanAdvice: false }).lean)
  for (const v of [
    'fix latency',
    '仅分析并调用工具',
    '仅分析并实测',
    '仅分析并使用 check_benchmark',
    '仅验证回归',
    'analysis only use MCP',
    'plan only ' + 'x'.repeat(4096),
  ]) {
    assert.equal(brief(v).mode, 'standard')
    assert.equal(brief(v).header, contractFor(v))
  }
  const run = (args, input) =>
    spawnSync(process.execPath, [scriptPath('brief.mjs'), ...args], { input, encoding: 'utf8' })
  assert.equal(run([], prompt).stdout, b.header + prompt)
  assert.equal(run([], b.header + prompt).stdout, b.header + prompt)
  const stats = run(['--stats'], prompt)
  assert.deepEqual(JSON.parse(stats.stdout), {
    mode: 'lean',
    bytes: b.bytes,
    standardBytes: b.standardBytes,
  })
  assert.equal(run([], ' ').status, 1)
})
test('budget stops before the next request at the exact cap', () => {
  assert.equal(nextTurn([40, 59], 100), 1)
  assert.throws(() => nextTurn([40, 60], 100), /Budget reached/)
  assert.throws(() => nextTurn([130], 100), /Budget reached/)
  for (const v of [null, 0, -3, NaN, 1.5, Infinity])
    assert.throws(() => nextTurn([v], 100), /usage/)
  assert.throws(() => nextTurn([], 0))
})
test('a frozen turn reserve stops a request before the cumulative cap', () => {
  assert.equal(nextTurn([40, 30], 100, 30), 30)
  assert.throws(() => nextTurn([40, 31], 100, 30), /turn reserve/)
  assert.throws(() => nextTurn([null], 100, 30), /usage/)
  for (const reserve of [-1, null, 1.2, Infinity, 101])
    assert.throws(() => nextTurn([], 100, reserve), /reserve/)
})
test('budget retains exact boundaries and unknown usage cannot pass', () => {
  const t = fixture()
  assert.equal(budget(t).decision, 'candidate')
  assert.equal(budget(t).saving, 20)
  t.runs[1].tokens++
  assert.ok(budget(t).reasons.includes('Under 20% savings'))
  t.runs[1].tokens = 120
  t.runs[0].tokens = 1
  t.runs[3].tokens = 79
  assert.equal(budget(t).decision, 'candidate')
  t.runs[3].tokens--
  assert.ok(budget(t).reasons.includes('Over 1.5× baseline'))
  for (const i of [0, 1, 2]) {
    const x = fixture()
    x.runs[i].tokens = null
    assert.equal(budget(x).saving, null)
    assert.equal(budget(x).decision, 'review')
  }
})
test('single-task loss blocks a cheap arm even with a high aggregate', () => {
  const t = fixture()
  for (const r of t.rounds) r.grades.find((g) => g.id === t.runs[1].id).marks[0] = false
  for (const i of [3, 6, 9, 12, 15])
    for (const r of t.rounds) r.grades.find((g) => g.id === t.runs[i].id).marks[1] = false
  assert.deepEqual(budget(t).reasons, ['Single-task regression'])
})
test('holdout excludes missing pairs, lookups, forged artifacts and correlated judges', () => {
  for (const change of [
    (t) => t.runs[1].schemas++,
    (t) => t.runs[1].reads++,
    (t) => t.runs[1].calls++,
    (t) => (t.runs[2].schemas = -1),
    (t) => (t.runs[2].arm = 'invalid'),
    (t) => t.runs.pop(),
    (t) => t.rounds[1].grades.reverse(),
    (t) => (t.rounds[0].grades[1].artifact = digest('other')),
    (t) => (t.rounds[0].grades[0].marks[1] = 'true'),
    (t) => (t.author = 'claude'),
    (t) => (t.rounds[1].session = 'judge-0'),
    (t) => {
      t.runs.splice(0, 3)
      t.order.splice(0, 3)
      t.rounds[0].grades.splice(0, 3)
      t.rounds[1].grades.splice(-3)
    },
  ]) {
    const t = fixture()
    change(t)
    assert.throws(() => budget(t))
  }
})
test('budget receipts omit raw identities and reject replays or corrupt files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cost-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const row = { at: Date.now(), suite: digest('example'), trial: fixture() }
  row.trial.runs[2].reply = 'hidden-data'
  assert.equal(ledger(dir).latest, null)
  recordBudget(row, dir)
  assert.throws(() => recordBudget(row, dir))
  assert.equal(ledger(dir).latest.saving, 20)
  const folder = join(dir, 'botstack-budget')
  const file = join(folder, readdirSync(folder)[0])
  assert.doesNotMatch(readFileSync(file, 'utf8'), /case-0|judge-0|hidden-data|fixture-0/)
  writeFileSync(file, '{}')
  assert.deepEqual(ledger(dir), { ignored: 1, latest: null })
})
test('context estimates exclude unknown and stale samples, schema reads stay separate', () => {
  const v = { kind: 'estimate', at: 90, input: 1000 }
  assert.equal(contextEstimates([], 50, 100), null)
  assert.deepEqual(
    contextEstimates(
      [
        v,
        { ...v, input: 1250 },
        { ...v, input: 0 },
        { ...v, kind: 'actual' },
        { ...v, at: 0 },
        { ...v, at: 110 },
      ],
      50,
      100,
    ),
    { samples: 2, median: 1000, peak: 1250 },
  )
  const read = {
    at: 80,
    name: 'read_file',
    state: 'completed',
    path: 'mcp/botstack_abcdef12/check_benchmark.json',
  }
  const x = summarize(
    [
      read,
      { ...read, state: 'failed' },
      { ...read, path: 'mcp/other/check_benchmark.json' },
      { ...read, path: 'mcp/botstack/wrong.json' },
    ],
    50,
    100,
  )
  assert.equal(x.schemaReads, 1)
  assert.equal(x.calls, 0)
  assert.equal(x.totalReads, 0)
})
test('holdout registration is offline, bound to exact inputs and needs an explicit cap', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'registration-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'records')
  const cli = (...args) =>
    spawnSync(process.execPath, [scriptPath('trial.mjs'), '--holdout', ...args], {
      encoding: 'utf8',
    })
  assert.equal(cli('register', dir, 'gemini', 'claude', 'medium').status, 1)
  const pin = cli('register', dir, 'gemini', 'claude', 'medium', '1200000')
  assert.equal(pin.status, 0, pin.stderr)
  const protocol = readFileSync(join(dir, 'protocol.json'))
  assert.equal(digest(protocol), pin.stdout.trim())
  assert.equal(JSON.parse(protocol).runs.length, 18)
  assert.equal(JSON.parse(protocol).reserve, 0)
  const guarded = join(root, 'guarded')
  const register = (...options) =>
    cli('register', guarded, 'gemini', 'claude', 'medium', '1200000', ...options)
  for (const invalid of ['-1', '1.1', '1200001', '', 'NaN'])
    assert.equal(register(invalid).status, 1)
  assert.equal(register('100000', '1').status, 1)
  const frozen = register('100000')
  assert.equal(frozen.status, 0)
  const frozenPath = join(guarded, 'protocol.json')
  const p = JSON.parse(readFileSync(frozenPath))
  assert.equal(p.reserve, 100000)
  p.reserve = 0
  writeFileSync(frozenPath, JSON.stringify(p))
  assert.match(cli('run', guarded, frozen.stdout.trim()).stderr, /Registration changed/)
  assert.match(cli('run', dir, pin.stdout.trim()).stderr, /live mode required/)
  assert.match(cli('score', dir, 'other').stderr, /Registration changed/)
})

test('zero-model preflight rejects empty evidence, preserves failures and omits repeated briefs', () => {
  const run = (name, payload) =>
    spawnSync(process.execPath, [scriptPath('check.mjs'), name], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      env: { PATH: '' },
    })
  const empty = run('verify_empirically', { map: [] })
  assert.equal(empty.status, 2)
  assert.equal(JSON.parse(empty.stdout).verdict, 'unverified')
  const series = {
    mode: 'cold',
    endpoint: 'interactive',
    device: 'test',
    statistic: 'p95',
    unit: 'ms',
    samples: Array(50).fill(2500),
  }
  const check = (values) =>
    run('check_benchmark', {
      baseline: series,
      attempts: 50,
      reductionPct: 20,
      candidate: { ...series, samples: values },
    })
  const valid = check(Array(50).fill(2000))
  assert.equal(valid.status, 0)
  assert.equal(JSON.parse(valid.stdout).modelCalls, 0)
  assert.equal(JSON.parse(valid.stdout).executed, false)
  assert.equal(check(Array(49).fill(1900)).status, 2)
  assert.equal(JSON.parse(check([...Array(49).fill(1900), null]).stdout).verdict, 'blocked')
  const plan = run('coordinate_work', {
    goal: 'private-draft',
    shards: [
      { id: 'one', task: 'hidden-task', scope: 'core' },
      { id: 'two', task: 'second', scope: 'core/ui' },
    ],
    results: [{ id: 'one', status: 'blocked', reason: 'hidden-comment' }],
  })
  assert.equal(plan.status, 2)
  assert.doesNotMatch(plan.stdout, /private-draft|hidden|briefs/)
  assert.deepEqual(JSON.parse(plan.stdout).stop, ['one'])
  assert.deepEqual(JSON.parse(plan.stdout).waves, [['one'], ['two']])
  assert.equal(run('unknown', {}).status, 1)
  assert.equal(run('verify_empirically', { map: 'hidden-data' }).status, 1)
})
