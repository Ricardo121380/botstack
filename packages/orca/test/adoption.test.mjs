import { parseGrades } from '../../../scripts/grades.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  summarize,
  adoption,
  contextEstimates,
  contextPressure,
  openContextChat,
} from '../src/adoption.ts'
import { record, history } from '@botstack/core/quality-history'
import { assess, arms } from '@botstack/core/quality'
import { benchmark } from '@botstack/core/benchmark'
import { route } from '@botstack/core/workflow'
import { kits, skillText } from '@botstack/core/library'
import { digest } from '../src/local.ts'
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'observe-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const series = {
  device: 'sample',
  mode: 'cold',
  statistic: 'p95',
  unit: 'ms',
  endpoint: 'interactive',
  samples: Array(50).fill(2500),
}
const bench = (samples, patch = {}) =>
  benchmark({
    attempts: 50,
    reductionPct: 20,
    baseline: series,
    candidate: { ...series, samples, ...patch },
  })
test('partial p95 is inconclusive even when it exceeds the target', () => {
  const partial = [...Array(18).fill(1900), 2100, 2100]
  const r = bench(partial)
  assert.equal(r.target, 2000)
  assert.equal(r.verdict, 'unverified')
  assert.equal(r.candidate.p95, 2100)
  assert.equal(r.remaining, 30)
  const full = bench([...partial, ...Array(30).fill(1900)])
  assert.equal(full.candidate.p95, 1900)
  assert.equal(full.verdict, 'threshold-met')
  assert.equal(bench(Array(50).fill(2000)).verdict, 'threshold-met')
  assert.equal(bench(Array(50).fill(2001)).verdict, 'blocked')
})
test('benchmark rejects incomparable inputs, false speedups and malformed samples', () => {
  assert.equal(bench([]).verdict, 'unverified')
  assert.equal(bench([null]).verdict, 'blocked')
  assert.equal(bench(Array(51).fill(1200)).verdict, 'blocked')
  for (const change of [
    { device: 'other' },
    { mode: 'warm' },
    { endpoint: 'paint' },
    { unit: 's' },
  ])
    assert.equal(bench(Array(50).fill(10), change).verdict, 'blocked')
  for (const value of [NaN, -1, 0, undefined, Infinity, '0', false])
    assert.throws(() => bench([value]))
  assert.throws(() => bench([], { statistic: 'mean' }))
  assert.throws(() =>
    benchmark({ attempts: 5, reductionPct: 20, baseline: series, candidate: series }),
  )
})
test('reads are not executions and a rejection is not a transport failure', () => {
  const e = {
    at: 5,
    state: 'completed',
    name: 'execute',
    server: 'botstack_123456ab',
    tool: 'verify_empirically',
  }
  const read = {
    at: 5,
    name: 'read_file',
    path: 'skills/empirical-verify/SKILL.md',
    state: 'completed',
  }
  const x = summarize(
    [
      e,
      { ...e, state: 'failed' },
      { ...e, state: 'running' },
      { ...e, server: 'other' },
      { ...e, server: 'botstack_duplicate' },
      { ...e, at: 18 },
      { ...e, at: 2 },
      read,
      { ...read, state: 'failed' },
      { ...read, path: 'mcp/botstack/pstack_route.json' },
      { ...read, path: 'skills/unrelated/SKILL.md' },
      { name: 'mcp__botstack__pstack_route', state: 'completed', at: 7 },
    ],
    3,
    10,
  )
  assert.equal(x.calls, 4)
  assert.equal(x.totalReads, 1)
  assert.equal(x.pending, 1)
  assert.equal(x.success, 2)
  assert.equal(x.failed, 1)
  assert.equal(x.failureRate, 33.3)
  assert.equal(x.last, 7)
  assert.equal(summarize([], 0, 100).failureRate, null)
})
test('journal reads only the selected live epochs and distinguishes loss from zero', async (t) => {
  const root = { data: temp(t), bots: temp(t) },
    path = join(root.data, 'agent-session-domain.db')
  for (const name of ['One', 'Two', 'Three']) {
    const dir = join(root.bots, name)
    mkdirSync(dir)
    writeFileSync(join(dir, 'bot.json'), JSON.stringify({ id: name, name, agent: 'test' }))
  }
  const run = async (argv) => {
    assert.deepEqual(argv.slice(0, 3), ['bot', 'chats', '--bot'])
    const bot = argv[3]
    if (bot === 'Two') throw Error('offline')
    return {
      bot,
      chats:
        bot === 'Three'
          ? []
          : [
              { id: 'a', lastActivityAt: 100 },
              { id: 'missing', lastActivityAt: 100 },
            ],
    }
  }
  assert.equal((await adoption(7, root, run, 100)).offline, true)
  const db = new DatabaseSync(path)
  db.exec(
    "CREATE TABLE journal_items (session_id TEXT,epoch TEXT,ordinal INTEGER,kind TEXT,hidden INTEGER,root INTEGER,lifecycle_state TEXT,payload_json TEXT); CREATE TABLE journal_chat_state(session_id TEXT,epoch TEXT); INSERT INTO journal_chat_state VALUES('a','current')",
  )
  const insert = db.prepare('INSERT INTO journal_items VALUES (?,?,1,?, ?,1,?,?)')
  const payload = JSON.stringify({
    observedAt: 80,
    body: {
      name: 'execute',
      input: {
        ServerName: 'botstack',
        ToolName: 'check_benchmark',
        Arguments: { goal: 'hidden-data' },
      },
      output: 'hidden-output',
    },
  })
  for (const [id, epoch, kind, hidden] of [
    ['a', 'current', 'tool-call', 0],
    ['a', 'past', 'tool-call', 0],
    ['a', 'current', 'message', 0],
    ['secret', 'current', 'tool-call', 0],
    ['a', 'current', 'tool-call', 1],
  ])
    insert.run(id, epoch, kind, hidden, 'completed', payload)
  db.close()
  const before = readFileSync(path),
    r = await adoption(7, root, run, 100)
  assert.deepEqual(readFileSync(path), before)
  assert.equal(r.offline, false)
  assert.equal(r.rows.find((b) => b.id === 'One').usage.calls, 1)
  assert.equal(r.rows.find((b) => b.id === 'One').status, 'partial')
  assert.equal(r.rows.find((b) => b.id === 'Three').usage.calls, 0)
  assert.equal(r.rows.find((b) => b.id === 'Two').usage, null)
  assert.doesNotMatch(JSON.stringify(r), /hidden-|secret/)
  await assert.rejects(adoption(2, root, run, 100))
})
test('estimates include cache fields, reports stay separate, and pressure has inclusive boundaries', () => {
  const estimate = { at: 80, kind: 'estimate', input: 200000, read: 85000, created: 15000 }
  const report = { at: 90, kind: 'report', input: 1, reported: 90000, window: 100000 }
  const rows = [estimate, report, { ...report, reported: 0 }, { ...estimate, read: -1 }]
  assert.deepEqual(contextEstimates(rows, 50, 100), { samples: 1, median: 300000, peak: 300000 })
  assert.deepEqual(contextEstimates(rows, 50, 100, 'report'), {
    samples: 1,
    median: 90000,
    peak: 90000,
  })
  const measure = (turn) => contextPressure([turn], 50, 100)
  assert.equal(measure({ ...estimate, input: 149999 }).prepare, 0)
  assert.equal(measure(estimate).prepare, 1)
  assert.equal(measure({ ...estimate, input: 249999 }).handoff, 0)
  assert.equal(measure({ ...estimate, input: 250000 }).handoff, 1)
  assert.equal(measure({ ...report, reported: 69999 }).handoff, 0)
  assert.equal(measure(report).handoff, 1)
  assert.equal(measure({ ...report, window: 0 }).handoff, 0)
  assert.deepEqual(contextPressure(rows, 50, 100), { open: 4, measured: 2, prepare: 1, handoff: 1 })
  for (const bad of [
    undefined,
    { ...report, at: 101 },
    { ...report, at: 49 },
    { ...estimate, kind: 'unknown' },
    { ...estimate, input: Number.MAX_SAFE_INTEGER },
    { ...estimate, read: null },
    { ...report, reported: '450000' },
    { ...report, reported: true },
    { ...report, reported: -5 },
  ])
    assert.deepEqual(measure(bad), { open: 1, measured: 0, prepare: 0, handoff: 0 })
})

test('handoffs use the newest open turn, independent of closed history, old peaks and tool sample caps', async (t) => {
  const root = { data: temp(t), bots: temp(t) }
  const dir = join(root.bots, 'single')
  mkdirSync(dir)
  writeFileSync(join(dir, 'bot.json'), JSON.stringify({ id: 'one', name: 'One', agent: 'fixture' }))
  const path = join(root.data, 'agent-session-domain.db')
  const db = new DatabaseSync(path)
  db.exec(
    'CREATE TABLE journal_items (session_id TEXT,epoch TEXT,ordinal INTEGER,kind TEXT,hidden INTEGER,root INTEGER,lifecycle_state TEXT,payload_json TEXT); CREATE TABLE journal_chat_state(session_id TEXT,epoch TEXT)',
  )
  const chats = []
  const add = (id, closed, turns) => {
    chats.push({ id, closed, lastActivityAt: 100, title: 'private title' })
    db.prepare("INSERT INTO journal_chat_state VALUES(?,'current')").run(id)
    const stmt = db.prepare(
      "INSERT INTO journal_items VALUES (?,'current',?,'turn',0,1,'completed',?)",
    )
    for (const [i, used] of turns.entries()) {
      const body = { contextUsage: { used, window: { tokens: 1000000 } }, text: 'private-marker' }
      stmt.run(id, i, used === null ? 'invalid' : JSON.stringify({ body }))
    }
  }
  const report = (usedTokens) => ({
    kind: 'report',
    capturedAt: 88,
    usedTokens,
    windowTokens: 100000,
  })
  const estimate = {
    kind: 'estimate',
    capturedAt: 80,
    usage: { inputTokens: 50, cacheReadInputTokens: 400000, cacheCreationInputTokens: 50000 },
  }
  add('closed-private', true, [report(800000)])
  add('dropped-private', false, [estimate, report(5)])
  add('reset-private', false, [estimate, { kind: 'unknown', capturedAt: 89 }])
  add('malformed-private', false, [estimate, null])
  add('bad-number-private', false, [report(true)])
  add('open-private', false, [report(90000)])
  for (let i = 0; i < 58; i++) add('prior-' + i, true, [report(1)])
  add('outside-history-private', false, [estimate])
  db.close()
  const run = async () => ({ bot: 'One', chats })
  const before = readFileSync(path)
  const result = await adoption(7, root, run, 100)
  const row = result.rows[0]
  assert.equal(row.reportedContext.peak, 800000)
  assert.equal(row.context.peak, 450050)
  assert.equal(row.chats, 65)
  assert.equal(row.status, 'ok')
  assert.deepEqual(row.pressure, { open: 6, measured: 3, prepare: 0, handoff: 2 })
  assert.deepEqual(
    row.attention.map((x) => [x.action, x.tokens, x.kind]),
    [
      ['handoff', 450050, 'estimate'],
      ['handoff', 90000, 'report'],
    ],
  )
  const opened = []
  const navigation = async (args) => {
    if (args[2] === 'open') {
      opened.push(args)
      return {}
    }
    return { bot: 'One', chats }
  }
  const ref = row.attention[1].ref
  await openContextChat('one', ref, root, navigation)
  assert.deepEqual(opened, [['bot', 'chats', 'open', 'open-private', '--bot', 'One', '--focus']])
  await assert.rejects(openContextChat('one', 'open-private', root, navigation))
  await assert.rejects(openContextChat('unknown', ref, root, navigation))
  const target = chats.find((c) => c.id === 'open-private')
  target.closed = true
  await assert.rejects(openContextChat('one', ref, root, navigation))
  target.closed = false
  target.lastActivityAt++
  await assert.rejects(openContextChat('one', ref, root, navigation))
  assert.equal(opened.length, 1)
  assert.deepEqual(readFileSync(path), before)
  assert.doesNotMatch(JSON.stringify(result), /private/)
})

const fixture = () => {
  const runs = arms.flatMap((arm) =>
    ['a', 'b', 'c'].map((task) => ({
      id: task + arm,
      arm,
      task,
      artifact: digest(task + arm),
      tokens: 100,
      calls: arm === 'companion' ? 1 : 0,
      reads: arm === 'baseline' ? 0 : 1,
    })),
  )
  const grades = runs.map(({ id, artifact, arm }) => ({
    id,
    artifact,
    marks: [true, true, true, true, arm === 'companion'],
  }))
  return {
    protocol: digest('registered'),
    author: 'gemini',
    order: runs.map((r) => r.id),
    runs,
    rounds: [
      { model: 'claude', session: 'private-1', grades: structuredClone(grades) },
      { model: 'claude', session: 'private-2', grades: structuredClone(grades).reverse() },
    ],
  }
}
test('quality rejects same-family or repeated judge sessions, swapped grades and contaminated arms', () => {
  assert.equal(assess(fixture()).decision, 'candidate')
  for (const mutate of [
    (t) => t.rounds.forEach((r) => (r.model = 'google')),
    (t) => (t.rounds[1].session = t.rounds[0].session),
    (t) => t.rounds[1].grades.reverse(),
    (t) => (t.rounds[1].grades[0].artifact = digest('different')),
    (t) => (t.runs[0].calls = 1),
    (t) => (t.runs[1].reads = 1),
    (t) => (t.runs[1].task = 'a'),
    (t) => t.rounds[1].grades.pop(),
    (t) => (t.rounds[0].grades[0].marks[0] = 1),
    (t) => (t.order[0] = t.order[1]),
    (t) => t.runs.pop(),
  ]) {
    const v = fixture()
    mutate(v)
    assert.throws(() => assess(v))
  }
})
test('quality gate counts cost, disagreement and missing evidence', () => {
  const t = fixture()
  t.runs.at(-1).tokens = 1000
  assert.equal(assess(t).decision, 'review')
  t.runs.at(-1).tokens = null
  assert.equal(assess(t).results[2].tokens, null)
  t.runs.slice(-3).forEach((r) => (r.calls = 0))
  t.rounds[1].grades.slice(0, 3).forEach((g) => g.marks.fill(false))
  assert.ok(assess(t).reasons.length >= 3)
})
test('quality history validates receipts, preserves anonymity and alerts on regression', (t) => {
  const dir = temp(t),
    a = { trial: fixture(), at: Date.now() - 10000, suite: digest('suite') }
  record(a, dir)
  assert.throws(() => record(a, dir))
  const b = structuredClone(a)
  b.trial.protocol = digest('next')
  b.at += 1000
  b.trial.rounds.forEach((r) => r.grades.forEach((g) => (g.marks[1] = false)))
  record(b, dir)
  const folder = join(dir, 'botstack-quality')
  for (const f of readdirSync(folder))
    assert.doesNotMatch(readFileSync(join(folder, f), 'utf8'), /private-|acompanion|ask_cookie/)
  writeFileSync(join(folder, 'broken.json'), '{}')
  const h = history(dir)
  assert.equal(h.entries.length, 2)
  assert.equal(h.delta, -20)
  assert.equal(h.regression, true)
  assert.equal(h.ignored, 1)
})
test('planning-only MCP cannot reach fleet or inbox and returns real percentiles', () => {
  const messages = [
    ['initialize', {}],
    ['tools/list', {}],
    ['tools/call', { name: 'bot_fleet_ops', arguments: {} }],
    [
      'tools/call',
      {
        name: 'check_benchmark',
        arguments: { baseline: series, candidate: series, attempts: 50, reductionPct: 20 },
      },
    ],
  ]
  const r = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../src/mcp.ts', import.meta.url)), '--planning-only'],
    {
      encoding: 'utf8',
      input:
        messages
          .map(([method, params], id) => JSON.stringify({ id, method, params, jsonrpc: '2.0' }))
          .join('\n') + '\n',
    },
  )
  assert.equal(r.status, 0)
  const result = r.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.equal(result[1].tools.length, 9)
  assert.equal(result[2].isError, true)
  assert.equal(JSON.parse(result[3].content[0].text).verdict, 'blocked')
})
test('role kits stay compact and high-risk goals surface the right checks', () => {
  for (const names of Object.values(kits))
    for (const key of names) assert.ok(Buffer.byteLength(skillText(key)) <= 900)
  const r = route('只分析冷启动 p95，能否发版')
  assert.equal(r.scope, 'read-only')
  assert.equal(r.playbook, 'perf-issue')
  assert.deepEqual(r.suggestedTools, ['check_benchmark', 'verify_empirically'])
  assert.deepEqual(route('hello').suggestedTools, [])
})
test('registration is offline, immutable and cannot call a model by default', (t) => {
  const output = join(temp(t), 'trial'),
    script = fileURLToPath(new URL('../../../scripts/trial.mjs', import.meta.url))
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
  assert.notEqual(run('register', output, 'gemini', 'google', 'medium').status, 0)
  const r = run('register', output, 'gemini', 'claude', 'medium')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout.trim(), /^[a-f0-9]{64}$/)
  assert.match(run('run', output, r.stdout.trim()).stderr, /live mode required/)
  writeFileSync(join(output, 'protocol.json'), '{}')
  assert.match(run('score', output, r.stdout.trim()).stderr, /Registration changed/)
})
test('judge array and NDJSON are equivalent and incomplete rows never pass', () => {
  const rows = [0, 1, 2].map((index) => ({ index, marks: [true, false, false, true, true] }))
  const lines = rows.map((r) => JSON.stringify(r)).join('\n')
  assert.deepEqual(parseGrades(lines, 3), parseGrades(JSON.stringify(rows), 3))
  const block = '```json\n' + JSON.stringify(rows) + '\n```'
  assert.deepEqual(parseGrades('Review complete.\n' + block, 3), rows)
  assert.throws(() => parseGrades(block + '\n' + block, 3))
  assert.throws(() => parseGrades('[]\n' + block, 3))
  assert.throws(() => parseGrades(block + '\nMore rows', 3))
  assert.throws(() => parseGrades(lines, 4))
  assert.throws(() => parseGrades(JSON.stringify(rows.reverse()), 3))
  assert.throws(() => parseGrades('{"index":0,"marks":[1,0,0,0,1]}', 1))
  assert.throws(() => parseGrades('Comment\n' + lines, 3))
})

test('published marks reproduce both reviews without model calls', () => {
  const r = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../../../scripts/replay.mjs', import.meta.url))],
    { encoding: 'utf8' },
  )
  assert.equal(r.status, 0, r.stderr)
  const [a, b] = r.stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.deepEqual(
    a.results.map((x) => x.mean),
    [80, 90, 83.3],
  )
  assert.deepEqual(
    b.results.map((x) => x.mean),
    [83.3, 76.7, 100],
  )
  assert.equal(b.results[2].used, 3)
  assert.equal(b.results[2].orderGap, 0)
  assert.equal(b.decision, 'review')
  assert.deepEqual(b.reasons, ['Token cost exceeds budget'])
})

test('registered offline score binds every anonymized answer to both orders', (t) => {
  const out = join(temp(t), 'private')
  const path = fileURLToPath(new URL('../../../scripts/trial.mjs', import.meta.url))
  const run = (...args) => spawnSync(process.execPath, [path, ...args], { encoding: 'utf8' })
  const init = run('register', out, 'gemini', 'claude', 'medium')
  assert.equal(init.status, 0, init.stderr)
  const pin = init.stdout.trim()
  const file = (k) => join(out, k + '.json')
  const put = (k, obj) => writeFileSync(file(k), JSON.stringify(obj))
  const protocol = JSON.parse(readFileSync(file('protocol')))
  const cases = JSON.parse(readFileSync(new URL('../../../scripts/cases.json', import.meta.url)))
  const answers = new Map()
  for (const { id, task, arm } of protocol.runs) {
    const c = cases.find((c) => c.key === task)
    const answer = 'Evidence ' + digest(id).slice(0, 12)
    put(id, {
      model: 'gemini',
      effort: 'medium',
      session: id,
      tokens: 123,
      reply: answer,
      events: arm === 'companion' ? [{ tool: 'check_benchmark', status: 'completed' }] : [],
    })
    answers.set(id, { question: c.task, criteria: c.rubric, answer })
  }
  for (let pass = 0; pass < 2; pass++) {
    const order = pass ? [...protocol.order].reverse() : protocol.order
    const input = digest(JSON.stringify(order.map((id, index) => ({ index, ...answers.get(id) }))))
    const rows = order.map((id, index) => ({ index, marks: [true, true, false, true, true] }))
    const reply = pass ? rows.map((v) => JSON.stringify(v)).join('\n') : JSON.stringify(rows)
    put('judge-' + pass, {
      model: 'claude',
      effort: 'medium',
      session: 'fresh-' + pass,
      input,
      events: [],
      reply,
    })
  }
  const result = run('score', out, pin)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout.trim().split('\n').at(-1)).decision, 'review')
  const id = protocol.runs[0].id
  const original = JSON.parse(readFileSync(file(id)))
  put(id, { ...original, reply: 'edited after grading' })
  assert.match(run('score', out, pin).stderr, /Judgment mismatch/)
  put(id, { ...original, session: 'fresh-0' })
  assert.match(run('score', out, pin).stderr, /reused ACP session/)
})
