import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { flow, runCosts } from '../src/operations.ts'
import { adoption, summarize } from '../src/adoption.ts'
import { digest } from '../src/local.ts'
import { readiness } from '../src/readiness.ts'
function platform(t, ids = ['a', 'b']) {
  const data = mkdtempSync(join(tmpdir(), 'botstack-flow-')),
    bots = join(data, 'bots')
  t.after(() => rmSync(data, { recursive: true, force: true }))
  for (const id of ids) {
    const dir = join(bots, id)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'bot.json'), JSON.stringify({ id, name: id }))
    for (const file of ['SOUL.md', 'MEMORY.md']) writeFileSync(join(dir, file), file)
  }
  return { data, bots }
}
const now = Date.parse('2026-01-10T00:00:00Z')
test('usage bounds tool checks without turning an incomplete inventory into absence', async (t) => {
  const root = platform(t, ['alpha', 'beta', 'gamma', 'delta', 'epsilon'])
  const controller = new AbortController()
  let starts = 0
  const limited = await readiness(
    root,
    async (argv, signal) => {
      assert.equal(argv[1], 'tools')
      assert.equal(signal, controller.signal)
      starts++
      // The outstanding lookups finish after expiry and must not be trusted.
      if (starts === 1) return { own: [], inherited: [{ name: 'botstack' }] }
      await Promise.resolve()
      controller.abort()
      return { own: [], inherited: [], hostMcpServers: false }
    },
    controller.signal,
  )
  assert.equal(starts, 4)
  assert.equal(limited.filter((x) => x.state === 'unknown').length, 4)
  assert.equal(limited.filter((x) => x.state === 'inherited').length, 1)
  const fresh = await readiness(root, async (argv, signal) => {
    assert.equal(signal, undefined)
    return { own: [], inherited: [], hostMcpServers: false }
  })
  assert.deepEqual(
    fresh.map((x) => x.state),
    Array(5).fill('unlisted'),
  )
})

test('local flow preserves missing bodies, owner reply IDs and unanswered outcomes', async (t) => {
  const root = platform(t)
  const mail = join(root.data, 'orchestration.db'),
    card = join(root.data, 'bot-items.sqlite')
  const old = await flow(1, root, now)
  assert.deepEqual(old.missing, ['Handoff journal', 'Item history', 'Dispatch links'])
  const j = new DatabaseSync(mail),
    p = new DatabaseSync(card)
  j.exec(`CREATE TABLE bot_requests(message_id,from_bot_id,to_bot_id,purpose,root_key,created_at);
   CREATE TABLE dispatch_contexts(id,status,completed_at,retry_of_dispatch_id);
   INSERT INTO dispatch_contexts VALUES ('d1','failed','2026-01-09T02:12:31.000Z',NULL),('d2','completed','2026-01-09T02:13:00.000Z','d1'),('d3','completed','2026-01-10T01:05:00.000Z',NULL);
   CREATE TABLE messages(id,body); CREATE TABLE bot_request_outcomes(message_id,outcome,recorded_at);
   INSERT INTO messages VALUES(1,'private text'),(2,'abcd');
   INSERT INTO bot_requests VALUES
     (1,'a','b','handoff','r','2026-01-09 04:00:00'),
     (2,'a','b','handoff','r','2026-01-09 04:01:00'),
     (3,'b','a','handoff','r','2026-01-09 05:01:00'),
     (4,'b','a','handoff','s','2026-01-09 23:59:00'),
     (5,'a','a','handoff','r','2026-01-09 05:01:00'),
     (6,'a','c','handoff','r','2026-01-09 05:01:00'),
     (7,'a','b','handoff','r','2026-01-10 00:00:00'),
     (8,'a','b','question','r','2026-01-09 05:01:00');
   INSERT INTO bot_request_outcomes VALUES(1,'answered','2026-01-09 04:02:00'),(2,'unanswered','2026-01-09 04:10:00'),(4,'answered','2026-01-10 00:00:02');`)
  j.close()
  p.exec(
    "CREATE TABLE items(uid,owner_bot_id,number);CREATE TABLE item_events(item_uid,actor,data,kind,created_at,id INTEGER PRIMARY KEY); CREATE TABLE item_links(ref,kind,item_uid,added_event); INSERT INTO items VALUES(1,'a',39); INSERT INTO item_links VALUES ('d1','dispatch',1,1),('d2','dispatch',1,2),('d3','dispatch',1,3),('d4','dispatch',1,4)",
  )
  const add = (who, what, at = now - 10) =>
    p
      .prepare('INSERT INTO item_events VALUES(?,?,?,?,?,null)')
      .run(
        1,
        JSON.stringify({ kind: who }),
        JSON.stringify(what),
        what.to ? 'status' : 'commented',
        at,
      )
  add('bot', { ask: { question: 'private marker' } })
  for (let i = 0; i < 2; i++) {
    add('owner', { answers: 'private response', requestId: 'shared' })
    add('bot', { to: 'done' })
  }
  add('owner', { answers: 'later', requestId: 'other' }, now)
  add('bot', { ask: { questions: ['one', 'two', 'three'] } })
  add('bot', { ask: { questions: ['single'] } })
  add('bot', { ask: { questions: [] } })
  add('bot', { ask: { questions: ['excluded', 'also excluded'] } }, now)
  add('owner', { ask: { questions: ['ignored', 'ignored'] } })
  p.close()
  const before = [readFileSync(mail), readFileSync(card)]
  const v = await flow(1, root, now)
  assert.deepEqual(v.missing, [])
  assert.equal(v.handoffs, 4)
  assert.equal(v.chains, 2)
  assert.equal(v.unanswered, 1)
  assert.equal(v.pending, 2)
  assert.equal(v.members.find((m) => m.id === 'a').overdue, 1)
  assert.equal(v.members.find((m) => m.id === 'b').missing, 1)
  assert.equal(v.replySeconds, 120)
  assert.equal(v.repeat, 1)
  assert.equal(v.medianChars, 8)
  assert.equal(v.retained, 2)
  assert.equal(v.answeredCards, 1)
  assert.equal(v.longest.seconds, 120)
  assert.equal(v.workload.retries, 1)
  assert.equal(v.workload.failed, 1)
  assert.equal(v.workload.matched, 3)
  assert.equal(v.workload.linked, 4)
  assert.equal(v.workload.pending, 1)
  assert.equal(v.workload.review[0].number, 39)
  assert.equal(v.answers, 1)
  assert.equal(v.decisions, 4)
  assert.equal(v.questions, 4)
  assert.equal(v.batched, 1)
  assert.equal(v.unmeasuredAsks, 2)
  assert.equal(v.finished, 1)
  assert.doesNotMatch(JSON.stringify(v), /private|shared|abcd/)
  assert.deepEqual([readFileSync(mail), readFileSync(card)], before)
  await assert.rejects(flow(2, root, now))
})
test('run receipts keep skips, overlap, unknown costs and a broken cursor explicit', async (t) => {
  const root = platform(t)
  const item = {
    id: 'r1',
    automationId: 'x',
    workspaceId: 'scope-demo',
    createdAt: now - 10,
    status: 'ok',
    usage: { status: 'known', totalTokens: 123, cacheReadTokens: 45, estimatedCostUsd: 0.321 },
  }
  const run = async (args) => {
    if (args[1] === 'list')
      return {
        automations: [
          { id: 'x', bot: { botId: 'a' } },
          { id: 'ignored', bot: { botId: 'c' } },
          { id: 'x', bot: { botId: 'a' } },
        ],
      }
    assert.equal(args[3], 'x')
    if (!args.includes('--cursor'))
      return {
        runs: [item, { ...item, id: 'skip', status: 'skipped_precheck', usage: null }],
        nextCursor: 'next',
      }
    return {
      runs: [
        item,
        { ...item, id: 'dispatched', status: 'dispatch_failed', usage: { status: 'unknown' } },
        { ...item, id: 'outside', createdAt: now },
      ],
    }
  }
  const totals = await runCosts(7, root, run, now)
  const { groups, ...v } = totals
  assert.equal(groups.length, 1)
  assert.equal(groups[0].owner, 'a')
  assert.equal(groups[0].workspace, digest('scope-demo').slice(0, 12))
  assert.doesNotMatch(JSON.stringify(totals), /scope-demo/)
  assert.equal(groups[0].tokens, 123)
  assert.deepEqual(v, {
    runs: 3,
    known: 1,
    costed: 1,
    estimatedUsd: 0.321,
    tokens: 123,
    cacheRead: 45,
    skipped: 1,
    failed: 1,
    partial: false,
  })
  const broken = await runCosts(
    7,
    root,
    async (args) => (args[1] === 'list' ? run(args) : { runs: [item], nextCursor: 'same' }),
    now,
  )
  assert.equal(broken.partial, true)
  assert.equal(broken.runs, 1)
  assert.equal(broken.tokens, 123)
  await assert.rejects(runCosts(99, root, run, now))
})
test('native slash calls and linked failures stay distinct past chat and row limits', async (t) => {
  const root = platform(t),
    file = join(root.data, 'agent-session-domain.db'),
    db = new DatabaseSync(file)
  db.exec(`CREATE TABLE journal_items(session_id,epoch,ordinal INTEGER,kind,hidden,root,lifecycle_state,payload_json);
   CREATE TABLE journal_chat_state(session_id,epoch); CREATE TABLE agent_session_records(session_id,record_json);
   CREATE INDEX local_session ON journal_items(session_id,epoch,ordinal);BEGIN`)
  const groups = { a: [], b: [] }
  const addChat = (bot, id, at = now - 1) => {
    if (bot) groups[bot].push({ id, lastActivityAt: at, closed: false })
    db.prepare('INSERT INTO journal_chat_state VALUES(?,1)').run(id)
  }
  const store = db.prepare('INSERT INTO journal_items VALUES(?,1,?,?,?,?,?,?)')
  let ord = 0
  const item = (id, body, at = now - 10, main = 1, kind = 'tool-call', hidden = 0) =>
    store.run(
      id,
      ++ord,
      kind,
      hidden,
      main,
      body.state ?? 'completed',
      JSON.stringify({ body, observedAt: at }),
    )
  const child = (owner, id) =>
    item(
      owner,
      { worker: { party: { orcaSessionId: 'orca_session_id:' + id } } },
      now - 500,
      1,
      'agent-start',
    )
  const call = { name: 'botstack/policy_check' }
  for (let k = 0; k < 70; k++) addChat('a', 'chat' + k)
  addChat('a', 'prior', now - 60)
  addChat('b', 'other', now + 10)
  for (const id of ['linked', 'shared', 'next']) addChat(null, id)
  item('prior', call)
  item('prior', call, now + 10)
  item('prior', call, now - 1, 1, 'tool-call', 1)
  for (let i = 0; i < 3500; i++) item('prior', { name: 'fixture' })
  item('other', call)
  child('prior', 'linked')
  child('prior', 'linked')
  child('linked', 'prior')
  child('prior', 'other')
  child('prior', 'shared')
  child('other', 'shared')
  child('linked', 'next')
  item('linked', { name: 'botstack/episode_read', isError: true })
  item('prior', { name: 'botstack/episode_read', state: 'failed' }, now - 99, 0)
  item('shared', call)
  item('next', { name: 'Read', input: { file_path: 'skills/story-edit/SKILL.md' } })
  for (const [id, soul] of [
    ['prior', 'SOUL.md'],
    ['other', 'changed'],
  ])
    db.prepare('INSERT INTO agent_session_records VALUES(?,?)').run(
      id,
      JSON.stringify({ botContextKeys: { soul: digest(soul), memory: digest('MEMORY.md') } }),
    )
  db.exec('COMMIT')
  db.close()
  const signals = new Set()
  const run = async (args, signal) => {
    const bot = args[args.indexOf('--bot') + 1]
    if (args[1] === 'chats') {
      assert.equal(signal, undefined)
      return { bot, chats: groups[bot] }
    }
    signals.add(signal)
    return { own: [], inherited: [], hostMcpServers: false }
  }
  const snap = await adoption(1, root, run, now)
  assert.equal(signals.size, 1)
  assert.ok([...signals][0] instanceof AbortSignal)
  assert.equal(snap.offline, false)
  const [a, b] = ['a', 'b'].map((k) => snap.rows.find((r) => r.id === k))
  assert.equal(a.status, 'ok')
  assert.equal(a.chats, 71)
  assert.equal(a.usage.counts.policy_check, 1)
  assert.equal(a.usage.failed, 0)
  assert.equal(b.usage.counts.policy_check, 1)
  assert.equal(a.workers.usage.failed, 2)
  assert.equal(a.workers.usage.counts.episode_read, 2)
  assert.equal(a.workers.usage.calls, 2)
  assert.equal(a.workers.usage.reads['story-edit'], 1)
  assert.equal(a.workers.sessions, 2)
  assert.equal(a.workers.partial, true)
  assert.equal(b.workers.partial, true)
  assert.equal(a.snapshots.matched, 1)
  assert.equal(a.snapshots.unknown, 70)
  assert.equal(b.snapshots.staleSoul, 1)
  assert.equal(b.snapshots.staleMemory, 0)
  assert.doesNotMatch(JSON.stringify(snap), /chat10|private|orca_session_id|SKILL.md|prior/)
  const direct = summarize(
    [
      'botstack/verify_empirically',
      'botstack_1234abcd/policy_check',
      'notbotstack/policy_check',
      'botstack/unlisted',
    ].map((name) => ({ name, state: 'completed', at: now })),
    now - 1,
    now,
  )
  assert.equal(direct.success, 2)
})

test('only an active home of a mapped local front desk can open', async (t) => {
  const { openDesk } = await import('../src/operations.ts')
  const root = platform(t),
    calls = []
  const policy = { bots: { a: { id: 'a', role: 'coordinator' }, b: { id: 'b', role: 'judge' } } }
  const home = { home: true, id: 'active-chat', closed: false },
    x = { bot: 'a', chats: [home] }
  const fake = async (args) => {
    calls.push(args)
    return x
  }
  await assert.rejects(openDesk('b', policy, root, fake))
  await assert.rejects(openDesk('a', {}, root, fake))
  assert.equal(calls.length, 0)
  await assert.rejects(openDesk('a', policy, root, fake, () => false))
  for (const list of [
    [],
    [home, home],
    [{ ...home, closed: true }],
    [{ ...home, id: '--help' }],
    [{ ...home, home: false }],
  ]) {
    x.chats = list
    await assert.rejects(openDesk('a', policy, root, fake))
  }
  assert.equal(
    calls.some((a) => a.includes('open')),
    false,
  )
  x.chats = [home]
  await openDesk('a', policy, root, fake)
  assert.deepEqual(calls.at(-1), ['bot', 'chats', 'open', 'active-chat', '--bot', 'a', '--focus'])
})
