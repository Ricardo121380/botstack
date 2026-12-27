import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  lanes,
  directory,
  batchDecisions,
  routeDecisionReply,
  returnNote,
} from '../src/delivery.ts'
import { checkedPolicy } from '../src/policy.ts'
import { promptDecision, defaults, monitor, inspectInlineDispatch } from '../src/guards.ts'
import { flow, precheckSavings } from '../src/operations.ts'
import { preflight, passed } from '../src/preflight.ts'

const shaA = 'a'.repeat(64)
const shaB = 'b'.repeat(64)

test('strict single front desk folds publishing and research into specialist lane by default', () => {
  assert.equal(lanes.coordinator, 'front')
  assert.equal(lanes.publishing, 'specialist')
  assert.equal(lanes.research, 'specialist')
  const bots = {
    coord: { id: 'c', role: 'coordinator' },
    pub: { id: 'p', role: 'publishing' },
    res: { id: 'r', role: 'research' },
    judge: { id: 'j', role: 'judge' },
  }
  const defaultMap = directory({ bots }, ['c', 'p', 'r', 'j'])
  assert.deepEqual(
    defaultMap.filter((x) => x.lane === 'front').map((x) => x.id),
    ['c'],
  )
  assert.equal(defaultMap.find((x) => x.id === 'p')?.lane, 'specialist')
  assert.equal(defaultMap.find((x) => x.id === 'r')?.lane, 'specialist')

  // Optional policy override when explicitly configured
  const custom = checkedPolicy({ bots, frontDesks: ['coordinator', 'publishing'] })
  assert.deepEqual(
    directory(custom, ['c', 'p', 'r', 'j'])
      .filter((x) => x.lane === 'front')
      .map((x) => x.id)
      .sort(),
    ['c', 'p'],
  )
  assert.throws(() => checkedPolicy({ frontDesks: [] }))
  assert.throws(() => checkedPolicy({ frontDesks: ['unknown'] }))
  assert.throws(() => checkedPolicy({ handoffBudgetBytes: 200 }))
  assert.throws(() => checkedPolicy({ handoffBudgetBytes: 9000 }))
})

test('publishing and research return structured wake-capable receipts and catch policy hash drift', () => {
  for (const role of ['publishing', 'research']) {
    const ok = returnNote({
      role,
      project: 'demo-ep',
      task: 'g2-prep',
      policyHash: shaA.slice(0, 12),
      expectedPolicyHash: shaA,
      decisionId: 'D12',
      receiptId: 'rcpt-1',
      deliveryMode: 'handoff',
      wakeCoordinator: true,
      revision: 4,
      expectedRevision: 4,
      artifact: shaA,
      expectedArtifact: shaA,
      status: 'checked',
      change: 'Prepared copy deck',
      observed: 2,
      evidence: 'Two verified variants',
      blocker: null,
      next: 'Coordinator review',
    })
    assert.equal(ok.verdict, 'reported')
    assert.equal(ok.wakeMode, 'handoff')
    assert.equal(ok.wakeRequired, true)
    assert.ok(ok.text.includes('policyHash=' + shaA.slice(0, 12)))
    assert.ok(ok.bytes <= 1600)
  }

  const drift = returnNote({
    role: 'research',
    policyHash: shaB.slice(0, 12),
    expectedPolicyHash: shaA,
    revision: 4,
    expectedRevision: 4,
    artifact: shaA,
    expectedArtifact: shaA,
    status: 'checked',
    change: 'Checked references',
    observed: 3,
    evidence: 'Primary sources matched',
    blocker: null,
    next: 'Update brief',
  })
  assert.equal(drift.verdict, 'blocked')
  assert.match(drift.text, /Policy hash mismatch/)

  // status mode never wakes in Orca and is rejected
  assert.throws(() =>
    returnNote({
      role: 'audio',
      deliveryMode: 'status',
      revision: 1,
      expectedRevision: 1,
      artifact: shaA,
      expectedArtifact: shaA,
      status: 'checked',
      change: 'Test',
      observed: 1,
      evidence: 'Done',
      blocker: null,
      next: 'Review',
    }),
  )
})

test('duplicate ordinary choices deduplicate across specialists while approvals never merge', () => {
  const base = {
    project: 'ep-one',
    owner: 'owner-1',
    gate: 'G2',
    revision: 5,
    task: 'scene-3',
    kind: 'choice',
    decisionId: 'D-bg-tone',
    question: 'Choose evening lighting tone?',
    recommendation: 'Warm dusk',
  }
  const batches = batchDecisions([
    { ...base, sourceRole: 'artist' },
    { ...base, sourceRole: 'audio', question: '  choose  evening lighting tone? ' },
    { ...base, sourceRole: 'writer', recommendation: 'Cool twilight' },
    { ...base, kind: 'approval', question: 'Approve release?', recommendation: 'Hold' },
    { ...base, kind: 'approval', question: 'Approve release?', recommendation: 'Hold' },
  ])
  assert.equal(batches.length, 3)
  const choiceBatch = batches.find((b) => b.kind === 'choice')
  assert.equal(choiceBatch.choices.length, 1)
  assert.equal(choiceBatch.duplicatesMerged, 2)
  assert.deepEqual(choiceBatch.choices[0].sources, ['artist', 'audio', 'writer'])
  assert.equal(choiceBatch.choices[0].conflict, true)
  assert.deepEqual(choiceBatch.choices[0].alternatives, ['Warm dusk', 'Cool twilight'])
  assert.equal(batches.filter((b) => b.kind === 'approval').length, 2)
})

test('approvals cannot be batch routed and ordinary replies bind revision, policy and background targets', () => {
  const base = {
    project: 'ep-one',
    owner: 'owner-1',
    gate: 'G2',
    revision: 5,
    expectedRevision: 5,
    policyHash: shaA.slice(0, 12),
    expectedPolicyHash: shaA,
    kind: 'choice',
    decisions: [{ decisionId: 'D-bg-tone', chosen: 'Warm dusk', targets: ['artist', 'audio'] }],
  }
  const routed = routeDecisionReply(base)
  assert.equal(routed.verdict, 'ready-to-route')
  assert.equal(routed.routes.length, 2)
  assert.equal(routed.readbackRequired, true)
  assert.equal(routed.approved || routed.executed || routed.dispatched, false)

  // Stale revision or policyHash blocks routing
  const staleRev = routeDecisionReply({ ...base, expectedRevision: 6 })
  assert.equal(staleRev.verdict, 'blocked')
  assert.deepEqual(staleRev.routes, [])
  const stalePol = routeDecisionReply({ ...base, expectedPolicyHash: shaB })
  assert.equal(stalePol.verdict, 'blocked')

  // Approvals are hard-rejected
  assert.throws(() => routeDecisionReply({ ...base, kind: 'approval' }), /Approvals/)
  // Front-desk coordinator cannot be a background fan-out target
  assert.throws(() =>
    routeDecisionReply({
      ...base,
      decisions: [{ decisionId: 'D1', chosen: 'A', targets: ['coordinator'] }],
    }),
  )
  // Preflight integration
  const pf = preflight('route_decision_reply', base)
  assert.equal(passed(pf.verdict), true)
  assert.equal(pf.modelCalls, 0)
})

test('handoff guard flags oversized orchestration prompts without truncation', () => {
  const constraints = 'NEVER edit locked master; keep independent approval separate.'
  const big = 'x'.repeat(1700) + '\n' + constraints
  const warn = promptDecision(big, 'orchestration', { ...defaults, handoffGuard: true }, {})
  assert.match(warn.warning, /1600 B/)
  assert.equal(warn.oversized.bytes, Buffer.byteLength(big))
  assert.equal(warn.deny, undefined)
  // Prompt is never silently truncated
  assert.equal(warn.prompt, undefined)

  const strict = promptDecision(
    big,
    'orchestration',
    { ...defaults, handoffGuard: true, strict: true },
    {},
  )
  assert.match(strict.deny, /1600 B/)

  // Human driving prompts are never touched
  assert.deepEqual(
    promptDecision(big, 'driving', { ...defaults, handoffGuard: true, strict: true }, {}),
    {},
  )
})

test('handoff guard flags oversized launch prompts and inline CLI dispatches without truncation', () => {
  const constraints = 'NEVER touch locked master; preserve independent blind review.'
  const big = '汉'.repeat(560) + '\n' + constraints // 1680+ UTF-8 bytes
  const warn = promptDecision(
    big,
    'launch',
    { ...defaults, handoffGuard: true, contract: true },
    {},
  )
  assert.match(warn.warning, /Launch prompt exceeds 1600 B/)
  assert.equal(warn.oversized.bytes, Buffer.byteLength(big))
  assert.equal(warn.oversized.kind, 'launch')
  assert.equal(warn.deny, undefined)
  // Full prompt and constraints preserved without silent truncation
  assert.ok(warn.prompt.endsWith(big))
  assert.ok(warn.prompt.includes(constraints))

  const strict = promptDecision(
    big,
    'launch',
    { ...defaults, handoffGuard: true, strict: true },
    {},
  )
  assert.match(strict.deny, /1600 B/)
  assert.equal(strict.oversized.kind, 'launch')

  // Custom policy handoffBudgetBytes is honored for launch prompts too
  const medium = 'a'.repeat(950)
  assert.ok(
    promptDecision(medium, 'launch', { ...defaults, handoffGuard: true }, { handoffBudgetBytes: 900 })
      .oversized,
  )
  assert.equal(
    promptDecision('a'.repeat(850), 'launch', { ...defaults, handoffGuard: true }, { handoffBudgetBytes: 900 })
      .oversized,
    undefined,
  )

  // Inline CLI inspection parses quoted/chained orca commands without false positives
  const launchCmd = `cd /tmp && "/Applications/Orca.app/Contents/Resources/bin/orca" agent launch --agent codex --prompt '${big}'`
  const mailCmd = `orca orchestration send --to bot:abc --type handoff --body="${big}"`
  const fileCmd = `orca orchestration send --to bot:abc --type handoff --body-file /tmp/note.md`
  const echoCmd = `echo "orca agent launch --prompt '${big}'"`
  assert.equal(inspectInlineDispatch(launchCmd)?.kind, 'launch')
  assert.equal(inspectInlineDispatch(launchCmd)?.bytes, Buffer.byteLength(big))
  assert.equal(inspectInlineDispatch(mailCmd)?.kind, 'orchestration')
  assert.equal(inspectInlineDispatch(fileCmd), undefined)
  assert.equal(inspectInlineDispatch(echoCmd), undefined)

  // monitor().before warns on oversized inline dispatches in default mode and denies in strict mode (blocking agents)
  const m = monitor()
  const baseEv = {
    agent: 'claude',
    terminalId: 't1',
    workspaceId: 'w1',
    tool: 'Bash',
    input: { command: launchCmd },
  }
  const w1 = m.before(baseEv, { ...defaults, handoffGuard: true }, 1000)
  assert.match(w1.warning, /Inline launch dispatch \(--prompt\) exceeds 1600 B/)
  assert.equal(w1.deny, undefined)
  assert.equal(m.stats.oversizedHandoffs, 1)
  assert.equal(m.stats.oversizedLaunches, 1)

  const denied = m.before(
    { ...baseEv, input: { command: mailCmd } },
    { ...defaults, handoffGuard: true, strict: true },
    2000,
  )
  assert.match(denied.deny, /Inline orchestration dispatch \(--body\) exceeds 1600 B/)
  assert.equal(m.stats.oversizedHandoffs, 2)
  assert.equal(m.stats.oversizedLaunches, 1)

  // Observe-only agent records wouldBlock instead of deny
  const obs = m.before(
    { ...baseEv, agent: 'codex', input: { command: launchCmd } },
    { ...defaults, handoffGuard: true, strict: true },
    3000,
  )
  assert.equal(obs.deny, undefined)
  assert.match(obs.warning, /observe only/)
  assert.equal(m.stats.wouldBlock, 1)

  // Short inline dispatch passes cleanly
  assert.deepEqual(
    m.before(
      { ...baseEv, input: { command: `orca agent launch --agent codex --prompt 'pointer+delta'` } },
      { ...defaults, handoffGuard: true, strict: true },
      4000,
    ),
    {},
  )
})

test('flow measures UTF-8 handoff bytes, active coordinator wake-ups and receiver extra file reads', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'botstack-flow-v08-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const botsDir = join(dir, 'bots'),
    dataDir = join(dir, 'data')
  mkdirSync(botsDir, { recursive: true })
  mkdirSync(dataDir, { recursive: true })
  for (const [id, name] of [
    ['coord', 'Lead'],
    ['spec', 'Artist'],
  ]) {
    mkdirSync(join(botsDir, id))
    writeFileSync(join(botsDir, id, 'bot.json'), JSON.stringify({ id, name }))
  }
  const now = Date.parse('2026-06-10T12:00:00Z')
  const mail = new DatabaseSync(join(dataDir, 'orchestration.db'))
  mail.exec(`CREATE TABLE bot_requests(message_id,from_bot_id,to_bot_id,purpose,root_key,created_at);
    CREATE TABLE messages(id,body);
    CREATE TABLE bot_request_outcomes(message_id,outcome,recorded_at);
    INSERT INTO messages VALUES (1, '${'汉'.repeat(600)}'), (2, 'short handoff');
    INSERT INTO bot_requests VALUES
      (1, 'coord', 'spec', 'handoff', 'r1', '2026-06-10 10:00:00'),
      (2, 'spec', 'coord', 'handoff', 'r1', '2026-06-10 10:05:00'),
      (3, 'spec', 'coord', 'question', 'r2', '2026-06-10 10:10:00');
    INSERT INTO bot_request_outcomes VALUES
      (1, 'answered', '2026-06-10 10:04:00'),
      (2, 'answered', '2026-06-10 10:05:30');`)
  mail.close()

  const sess = new DatabaseSync(join(dataDir, 'agent-session-domain.db'))
  sess.exec(`CREATE TABLE journal_items(session_id,epoch,ordinal INTEGER,kind,hidden,root,lifecycle_state,payload_json);
    CREATE TABLE journal_chat_state(session_id,epoch);
    INSERT INTO journal_chat_state VALUES ('sub-1', 1), ('sub-2', 1);`)
  const ins = sess.prepare(
    "INSERT INTO journal_items VALUES (?,1,?,'tool-call',0,0,'completed',?)",
  )
  ins.run('sub-1', 1, JSON.stringify({ observedAt: now - 5000, body: { name: 'read_file', isError: 0 } }))
  ins.run('sub-1', 2, JSON.stringify({ observedAt: now - 4000, body: { name: 'read_file', isError: 0 } }))
  ins.run('sub-2', 1, JSON.stringify({ observedAt: now - 3000, body: { name: 'Read', isError: 0 } }))
  sess.close()

  const policy = {
    bots: {
      lead: { id: 'coord', role: 'coordinator' },
      artist: { id: 'spec', role: 'artist' },
    },
  }
  const rep = await flow(1, { bots: botsDir, data: dataDir }, now, policy)
  assert.equal(rep.over1600, 1) // 600 * 3 = 1800 UTF-8 bytes > 1600
  assert.equal(rep.p95Bytes, 1800)
  assert.equal(rep.wakeup.coverage, 'observed')
  assert.equal(rep.wakeup.backgroundReturns, 2)
  assert.equal(rep.wakeup.coordinatorWoken, 1)
  assert.equal(rep.wakeup.unawakened, 1) // question at 10:10 > 15m old with no answer
  assert.equal(rep.wakeup.medianWakeSeconds, 30)
  assert.equal(rep.receiverReads.coverage, 'observed')
  assert.equal(rep.receiverReads.sessions, 2)
  assert.equal(rep.receiverReads.totalReads, 3)
})

test('precheckSavings reports honest skip rates and null when baseline usage is unknown', () => {
  const unknown = precheckSavings({
    runs: 5,
    known: 0,
    costed: 0,
    estimatedUsd: 0,
    tokens: 0,
    cacheRead: 0,
    skipped: 4,
    failed: 0,
    partial: true,
    groups: [],
  })
  assert.equal(unknown.skipRate, 80)
  assert.equal(unknown.estimatedSavedTokens, null)

  const measured = precheckSavings({
    runs: 10,
    known: 2,
    costed: 2,
    estimatedUsd: 0.2,
    tokens: 20000,
    cacheRead: 5000,
    skipped: 8,
    failed: 0,
    partial: false,
    groups: [
      {
        owner: 'j',
        workspace: 'w1',
        runs: 10,
        known: 2,
        costed: 2,
        estimatedUsd: 0.2,
        tokens: 20000,
        cacheRead: 5000,
        skipped: 8,
        failed: 0,
      },
    ],
  })
  assert.equal(measured.skipRate, 80)
  assert.equal(measured.estimatedSavedTokens, 80000)
})
