import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { route, playbooks, principles, sharpen } from '@botstack/core/workflow'
import { defaults, monitor, promptDecision } from '../src/guards.ts'
import { coordinate } from '@botstack/core/team'
import { verify } from '@botstack/core/evidence'
const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const sha = (s) => createHash('sha256').update(s).digest('hex')
const cases = {
  'story-edit': ['改对白的潜台词', 'rewrite dialogue'],
  'shot-continuity': ['重做反打', 'reverse shot'],
  'sound-sync': ['口型错位', 'dialogue delayed by two frames'],
  'media-review': ['成片签收', 'review a final cut'],
  'release-review': ['发布前复核书面授权', 'check written clearance'],
  'bug-fix': ['修复列表崩溃', 'fix broken list'],
  'perf-issue': ['加载性能优化', 'slow query'],
  feature: ['新增导出功能', 'implement export'],
  refactoring: ['重构状态机', 'refactor transitions'],
  research: ['检索一手资料', 'research primary sources'],
  eval: ['跨厂商盲评', 'blind review'],
  swarm: ['多 Agent 分片', 'parallel writers'],
  'autonomous-run': ['过夜运行', 'overnight maintenance'],
  'prose-diet': ['记忆治理', 'memory audit'],
}
test('fourteen bilingual playbooks cover all 24 principles without universal injection', () => {
  const rules = new Set()
  assert.equal(playbooks.length, 14)
  for (const [book, goals] of Object.entries(cases))
    for (const goal of goals) {
      const plan = route(goal)
      assert.equal(plan.playbook, book)
      assert.ok(plan.principles.length <= 4)
      assert.ok(sharpen(goal).prompt.includes(plan.evidence))
      plan.principles.forEach((p) => rules.add(p))
    }
  assert.equal(rules.size, 24)
  assert.deepEqual(rules, new Set(Object.values(principles).map((x) => x[0])))
  assert.equal(route('fix crash', 'research').source, 'explicit')
  assert.throws(() => route('hello', 'constructor'))
  assert.equal(route('hello').source, 'fallback')
  assert.throws(() => route(' '))
})
test('contracts preserve original text and read-only authority across automatic launches', () => {
  const prompt = '只读检索，先不要修改任何文件'
  const cfg = { ...defaults, contract: true }
  const d = promptDecision(prompt, 'orchestration', cfg)
  assert.match(d.prompt, /Read only/)
  assert.ok(d.prompt.endsWith(prompt))
  assert.deepEqual(promptDecision(d.prompt, 'launch', cfg), {})
  assert.deepEqual(promptDecision(prompt, 'driving', cfg), {})
  assert.deepEqual(promptDecision(prompt, 'launch', defaults), {})
  assert.deepEqual(promptDecision(' ', 'launch', cfg), {})
  assert.ok(promptDecision('x'.repeat(64000), 'launch', cfg).prompt.length < 64500)
})
test('verification protection expires and is isolated per terminal', () => {
  const m = monitor(),
    e = {
      agent: 'claude',
      workspaceId: null,
      terminalId: 'a',
      tool: 'Edit',
      input: { file_path: 'src/a.test.ts' },
    }
  m.verification('a', true, 10)
  assert.ok(m.before(e, defaults, 12).deny)
  assert.deepEqual(m.before({ ...e, terminalId: 'b' }, defaults, 13), {})
  assert.deepEqual(m.before(e, defaults, 1800011), {})
})
const row = (key = 'a') => {
  const artifact = sha('run' + key),
    pin = sha('pin')
  return {
    feature: key,
    path: 'view',
    drive: 'launch',
    expected: 'visible',
    negative: 'missing input',
    evidence: artifact,
    observation: {
      feature: key,
      path: 'view',
      stage: 'runtime',
      checks: 1,
      exit: 0,
      restoredExit: 0,
      negativeExit: 1,
      failure: 'ERR_ASSERTION',
      control: 'missing input',
      testBefore: pin,
      testAfter: pin,
      artifact,
      actual: 'visible',
    },
  }
}
test('evidence rejects changed probes, wrong stages, fast errors and reused receipts', () => {
  assert.equal(verify([row()]).verdict, 'evidence-consistent')
  assert.equal(verify([row()], 'acceptance').verdict, 'blocked')
  assert.equal(verify([row(), row()]).verdict, 'blocked')
  for (const patch of [
    { stage: 'build' },
    { control: 'other' },
    { feature: 'other' },
    { exit: 1 },
    { restoredExit: 1 },
    { failure: 'timeout' },
    { negativeExit: 0 },
    { actual: 'hidden' },
    { checks: 0 },
    { testAfter: sha('different') },
    { artifact: 'unverified' },
  ]) {
    const sample = row()
    Object.assign(sample.observation, patch)
    assert.equal(verify([sample]).verdict, 'blocked', JSON.stringify(patch))
  }
})
const a = { id: 'one', task: 'View', scope: 'src/view', model: 'codex' }
const b = { id: 'two', task: 'Store', scope: 'src/store', model: 'gpt-6' }
const base = {
  goal: 'Build views',
  shards: [a, b],
  constraints: ['Keep APIs stable'],
  judge: 'gemini',
}
test('parallel planning respects scope, graph, fan-out and read-only constraints', () => {
  const p = coordinate(base)
  assert.deepEqual(p.waves, [['one', 'two']])
  assert.match(p.briefs[1].brief, /Keep APIs stable/)
  assert.equal(p.dispatched, false)
  for (const change of [{ scope: 'SRC/VIEW/detail' }, { after: ['one'] }]) {
    assert.equal(coordinate({ ...base, shards: [a, { ...b, ...change }] }).parallel, false)
  }
  assert.equal(coordinate({ ...base, limit: 1 }).parallel, false)
  assert.equal(coordinate({ ...base, constraints: ['只读'] }).briefs[0].role, 'reviewer')
  assert.throws(() => coordinate({ ...base, shards: [a, a] }))
  assert.throws(() =>
    coordinate({
      ...base,
      shards: [
        { ...a, after: ['two'] },
        { ...b, after: ['one'] },
      ],
    }),
  )
  assert.throws(() => coordinate({ ...base, shards: [{ ...a, scope: '../x' }] }))
  assert.equal(
    coordinate({ ...base, results: [{ id: 'one', status: 'working', progress: ['x', 'x', 'x'] }] })
      .status,
    'blocked',
  )
})
test('independent review requires fresh integrated evidence and a separate judge', () => {
  const complete = {
    ...base,
    results: [
      { id: 'one', status: 'done', map: [row()] },
      { id: 'two', status: 'done', map: [row('b')] },
    ],
    integrated: [row('all')],
    review: {
      model: 'gemini',
      decision: 'pass',
      blind: true,
      reversed: true,
      artifact: sha('judge'),
    },
  }
  assert.equal(coordinate(complete).status, 'evidence-consistent')
  assert.equal(coordinate({ ...complete, judge: 'gpt-6' }).status, 'judge-required')
  assert.equal(coordinate({ ...complete, judge: 'alias' }).status, 'judge-required')
  assert.equal(coordinate({ ...complete, integrated: [row()] }).status, 'integration-required')
  assert.equal(coordinate({ ...complete, review: undefined }).status, 'blind-review-required')
  assert.equal(
    coordinate({ ...complete, review: { ...complete.review, decision: 'revise' } }).status,
    'revise',
  )
  assert.equal(
    coordinate({ ...complete, results: [{ id: 'one', status: 'done' }] }).status,
    'blocked',
  )
})
test('local proof runner captures a real pass, assertion failure and restoration', (t) => {
  const runner = file('../../../scripts/prove.mjs'),
    probe = file('../../../scripts/route-probe.mjs')
  const args = [runner, probe, sha(readFileSync(probe)), 'Route Chinese performance issue']
  const capture = mkdtempSync(join(tmpdir(), 'bs-logs-'))
  t.after(() => rmSync(capture, { recursive: true, force: true }))
  const output = join(capture, 'trial')
  const data = JSON.parse(execFileSync(process.execPath, [...args, output]))
  assert.deepEqual(JSON.parse(readFileSync(join(output, 'receipt.json'))), data)
  for (const [i, n] of ['before', 'negative', 'restored'].entries())
    assert.equal(sha(readFileSync(join(output, n + '.tap'))), data.traces[i].sha256)
  assert.notEqual(spawnSync(process.execPath, [...args, output]).status, 0)
  assert.deepEqual(
    data.traces.map((x) => x.exit),
    [0, 1, 0],
  )
  assert.equal(verify(data.map).verdict, 'evidence-consistent')
  assert.notEqual(spawnSync(process.execPath, [runner, probe, sha('wrong'), args[3]]).status, 0)
  const tmp = mkdtempSync(join(tmpdir(), 'bs-proof-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const f = join(tmp, 'probe.mjs')
  for (const source of [
    "import test from 'node:test';test.skip('probe',()=>{})",
    "import test from 'node:test';test('probe',()=>{if(process.env.BOTSTACK_NEGATIVE==='1')throw Error('crash')})",
  ]) {
    writeFileSync(f, source)
    const r = spawnSync(process.execPath, [runner, f, sha(source), 'probe'])
    assert.equal(r.status, 1)
    assert.match(String(r.stderr), /Missing named result/)
  }
})
test('stdio exposes the same assessment and planning results as the pure API', () => {
  const input = [
    ['initialize', {}],
    ['tools/list', {}],
    ['tools/call', { name: 'coordinate_work', arguments: base }],
    ['tools/call', { name: 'verify_empirically', arguments: { map: [row()] } }],
    ['tools/call', { name: 'coordinate_work', arguments: { ...base, shards: [] } }],
    ['tools/call', { name: 'pstack_route', arguments: { goal: 'build', playbook: 'eval' } }],
  ]
  const output = execFileSync(process.execPath, [file('../src/mcp.ts')], {
    input:
      input
        .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
        .join('\n') + '\n',
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x).result)
  assert.equal(output[0].serverInfo.version, '0.8.2')
  assert.equal(output[1].tools.length, 14)
  assert.deepEqual(JSON.parse(output[2].content[0].text), coordinate(base))
  assert.equal(JSON.parse(output[3].content[0].text).verdict, 'evidence-consistent')
  assert.equal(output[4].isError, true)
  assert.equal(JSON.parse(output[5].content[0].text).playbook, 'eval')
})

test('compound prompts preserve bounded coordination and stop conditions', () => {
  const request = promptDecision('并行修复崩溃并过夜运行', 'launch', {
    ...defaults,
    contract: true,
  })
  assert.match(request.prompt, /Only delegate if authorized/)
  assert.match(request.prompt, /Stop repeated non-progress/)
  assert.ok(request.prompt.length < 520)
  assert.equal(
    route('仅验证修复是否生效').steps.some((s) => s.includes('Repair')),
    false,
  )
  assert.throws(() => route('a', ['bug-fix']))
  const noProgress = coordinate({
    ...base,
    results: [{ id: 'one', status: 'working', progress: ['same', 'same', 'same'] }],
  })
  assert.deepEqual(noProgress.stop, ['one'])
  assert.deepEqual(noProgress.next, ['two'])
  const start = coordinate({ ...base, shards: [a, { ...b, after: ['one'] }] })
  assert.deepEqual(start.next, ['one'])
  assert.equal(
    coordinate({
      ...base,
      shards: [
        { ...a, task: '只读检索' },
        { ...b, scope: 'src/view', readOnly: true },
      ],
    }).parallel,
    true,
  )
})
