import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { policyHash, lintPolicyText, auditMemoryConflicts } from '@botstack/core/policy'
import { snapshotFreshness } from '@botstack/core/snapshot'
import { discoverEpisodes, readEpisode, validateDispatch } from '@botstack/core/episode'
import { proposeCheckpoint, receiptAck } from '@botstack/core/checkpoint'
import { adoption } from '../src/adoption.ts'
import { digest } from '../src/local.ts'
import { defaults, promptDecision } from '../src/guards.ts'
import { pressureAction } from '../src/pressure.ts'
import { skillText } from '@botstack/core/library'
import { loadOrcaPolicy as loadPolicy } from '../src/host.ts'
const policy = {
  bannedModels: ['gpt-6.2-sol', 'claude'],
  bannedEfforts: ['max', 'ultra'],
  bannedRules: ['skip review'],
}
const hash = policyHash(policy)
const mix = '派发 W7 使用 gpt-6.2-sol high，禁止使用 max'
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('#598 mixed-line assignments survive unrelated bans and negative controls', () => {
  for (const text of [
    mix,
    'ban max but --model gpt-6.2-sol',
    '禁用旧版 --effort=ultra',
    '--effort max 禁止改动',
    '禁止修改 provider / gpt-6.2-sol',
    '由 safe 改为 gpt-6.2-sol',
    '禁用 claude，model=gpt-6.2-sol',
  ])
    assert.ok(lintPolicyText(text, policy).length, text)
  for (const text of [
    '严禁使用 gpt-6.2-sol',
    '0% 使用 claude',
    '不挂 #claude',
    '#claude',
    '由 gpt-6.2-sol 改为 safe',
    '覆盖旧版 claude',
    '禁止使用 max',
    'ban claude',
    'avoid skip review',
    'gpt-6x2-sol',
  ])
    assert.deepEqual(lintPolicyText(text, policy), [], text)
  const result = auditMemoryConflicts(
    'ban claude\n' + mix + ' ' + ['', 'home', 'demo', 'notes'].join('/') + '\nskip review',
    policy,
  )
  assert.deepEqual(
    result.map((x) => x.line),
    [2, 3],
  )
  assert.doesNotMatch(JSON.stringify(result), /demo|gpt|skip review/)
})
test('canonical policy, lookup precedence and automatic-only hook guards', (t) => {
  const dir = temp(t),
    sub = join(dir, 'tools/orca-bots/shared')
  assert.equal(hash.short.length, 12)
  assert.equal(hash.full.length, 64)
  assert.deepEqual(policyHash(Object.fromEntries(Object.entries(policy).reverse())), hash)
  assert.ok(loadPolicy(dir).bannedEfforts.includes('max'))
  writeFileSync(join(dir, 'policy.json'), '{}')
  mkdirSync(sub, { recursive: true })
  writeFileSync(join(sub, 'policy.json'), JSON.stringify(policy))
  assert.deepEqual(loadPolicy(dir), policy)
  assert.deepEqual(loadPolicy(dir, 'policy.json'), {})
  const settings = { ...defaults, contract: true, versionPointer: true }
  const d = promptDecision(mix, 'launch', settings, policy)
  assert.ok(d.warning)
  assert.ok(d.prompt.startsWith('[botstack policy=' + hash.short + ']\n'))
  assert.equal(promptDecision(d.prompt, 'launch', settings, policy).prompt, d.prompt)
  assert.ok(promptDecision(mix, 'orchestration', { ...settings, strict: true }, policy).deny)
  assert.deepEqual(promptDecision(mix, 'human', settings, policy), {})
})
test('unknown !== fresh and contradictions dominate even a matching receipt', () => {
  const live = {
    soulHash: digest('s'),
    memoryHash: digest('m'),
    instructionsKey: 'opaque',
    policyHash: hash.full,
  }
  assert.equal(snapshotFreshness(live), 'unknown')
  for (const key of Object.keys(live)) {
    assert.equal(snapshotFreshness(live, { ...live, [key]: undefined }), 'unknown')
    assert.equal(snapshotFreshness(live, { ...live, [key]: 'different' }), 'stale')
  }
  assert.equal(snapshotFreshness(live, live, 1), 'conflict')
  assert.equal(snapshotFreshness(live, { ...live, policyHash: hash.short }), 'fresh')
})
const event = {
  kind: 'decision',
  eventId: 'e1',
  rev: 1,
  at: 1,
  policyHash: hash.short,
  decisionId: 'a',
  rawOwnerQuote: 'Keep  both\nlines.',
  derivedRule: 'keep',
}
const state = {
  schemaVersion: 1,
  episode: 'Demo',
  series: 'Tests',
  version: 1,
  currentGate: 'G1',
  currentRound: 1,
  rev: 1,
  policyHash: hash.short,
  activeDecisions: [event],
  revokedDecisionIds: [],
  doNotRepeat: ['restart'],
  lockedAssetHashes: { one: digest('one') },
  latestArtifacts: [
    'src/a',
    'GATE.md',
    'out/view.png',
    { path: 'src\\hidden', author: 'private' },
    'out/GATE.md',
    'out/%73rc/hidden',
  ],
  pendingGate: null,
  nextAction: 'review src/a',
  author: 'private',
}
const block = (e) => '```json <!-- episode-event -->\n' + JSON.stringify(e) + '\n```\n'
function fixture(t) {
  const dir = temp(t),
    project = join(dir, 'project'),
    plan = join(project, 'plan')
  mkdirSync(plan, { recursive: true })
  writeFileSync(join(dir, 'policy.json'), JSON.stringify(policy))
  writeFileSync(join(plan, 'STATE.json'), JSON.stringify(state))
  writeFileSync(join(plan, 'DECISIONS.md'), block(event))
  return { dir, project, plan }
}
test('bounded discovery, duplicate eventId replay, supersession, CAS and blind isolation', (t) => {
  const { dir, project, plan } = fixture(t)
  for (const name of ['tmp', 'node_modules', '.git', 'backups', 'a/b/c/d/e/f']) {
    mkdirSync(join(dir, name, 'plan'), { recursive: true })
    writeFileSync(join(dir, name, 'plan/STATE.json'), '{}')
  }
  symlinkSync(project, join(dir, 'alias'))
  assert.deepEqual(discoverEpisodes(dir), ['project'])
  const r = readEpisode(project, 'blind', hash.full)
  assert.equal(r.consistent, true)
  assert.equal(r.policyStale, false)
  assert.deepEqual(r.state.latestArtifacts, ['out/view.png'])
  assert.doesNotMatch(JSON.stringify(r), /src|gate\.md|author|private|rawOwnerQuote/i)
  assert.equal(readEpisode(project, 'full', 'b'.repeat(12)).policyStale, true)
  writeFileSync(join(plan, 'STATE.json'), JSON.stringify({ ...state, activeDecisions: ['a'] }))
  assert.deepEqual(proposeCheckpoint(readEpisode(project).state, 'resume').brief.rawOwnerQuotes, [
    event.rawOwnerQuote,
  ])
  const log = join(plan, 'DECISIONS.md')
  writeFileSync(log, block(event).repeat(2))
  assert.ok(readEpisode(project).consistent)
  writeFileSync(log, block(event) + block({ ...event, derivedRule: 'changed' }))
  assert.equal(readEpisode(project).consistent, false)
  const newer = { ...event, eventId: 'e2', rev: 2, decisionId: 'b', supersedes: ['a'] }
  writeFileSync(log, block(event) + block(newer))
  assert.equal(readEpisode(project).consistent, false)
  writeFileSync(
    join(plan, 'STATE.json'),
    JSON.stringify({ ...state, rev: 2, activeDecisions: [newer], revokedDecisionIds: ['a'] }),
  )
  assert.ok(readEpisode(project).consistent)
  for (const change of [
    { expectedRev: 2 },
    { policyHash: 'b'.repeat(12) },
    { model: 'claude' },
    { effort: 'max' },
    { prompt: mix },
  ])
    assert.equal(validateDispatch({ prompt: 'go', ...change }, policy, state).ok, false)
  assert.ok(
    validateDispatch({ prompt: 'go', expectedRev: 1, policyHash: hash.full }, policy, state).ok,
  )
  const a = proposeCheckpoint(state, 'resume', { statePath: '../outside/plan/STATE.json' })
  assert.equal(a.brief.statePath, 'plan/STATE.json')
  assert.equal(a.expectedRev, 1)
  assert.equal(a.brief.rawOwnerQuotes[0], event.rawOwnerQuote)
  assert.equal(a.event.eventId, proposeCheckpoint(state, 'resume').event.eventId)
  assert.notEqual(a.event.eventId, proposeCheckpoint(state, 'other').event.eventId)
})
function rpc(cwd, profile, calls) {
  const input =
    [
      ['initialize', {}],
      ['tools/list', {}],
      ...calls.map(([name, args]) => ['tools/call', { name, arguments: args }]),
    ]
      .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
      .join('\n') + '\n'
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../src/mcp.ts', import.meta.url)), '--profile=' + profile],
    {
      cwd,
      input,
      encoding: 'utf8',
      env: { ...process.env, BOTSTACK_WORKSPACE: cwd, BOTSTACK_POLICY_PATH: '' },
    },
  )
  assert.equal(run.status, 0, run.stderr)
  const rows = run.stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s).result)
  assert.equal(rows[0].serverInfo.version, '0.8.2')
  return rows.slice(2).map((x) => (x.isError ? 'error' : JSON.parse(x.content[0].text)))
}
test('real MCP stdio serves all five memory tools and forces verification blind', (t) => {
  const { dir } = fixture(t),
    projectDir = 'project',
    args = { projectDir, view: 'full' }
  const ack = { projectDir, bot: 'sample', episodeRev: 1, policyHash: hash.short }
  const [lint, episode, dispatch, checkpoint, receipt, again, invalid, escape] = rpc(dir, 'full', [
    ['policy_check', { text: mix }],
    ['episode_read', args],
    ['dispatch_validate', { projectDir, prompt: 'go', expectedRev: 9 }],
    ['checkpoint_propose', { projectDir }],
    ['receipt_ack', ack],
    ['receipt_ack', ack],
    ['receipt_ack', { ...ack, episodeRev: 3 }],
    ['episode_read', { projectDir: '..' }],
  ])
  assert.equal(lint.ok, false)
  assert.equal(episode.state.author, 'private')
  assert.equal(dispatch.violations[0].code, 'expectedRev')
  assert.equal(checkpoint.brief.statePath, 'project/plan/STATE.json')
  assert.deepEqual(receipt, again)
  assert.equal(receipt.status, 'acked')
  assert.equal(invalid, 'error')
  assert.equal(escape, 'error')
  const [blind] = rpc(dir, 'verification', [['episode_read', args]])
  assert.equal(blind.view, 'blind')
  assert.doesNotMatch(JSON.stringify(blind), /src|gate\.md|author|private/i)
  assert.deepEqual(rpc(dir, 'evidence', [['episode_read', args]]), ['error'])
})
test('incremental journal catches intra-turn and sub-worker compaction, cliffs and validated ACKs', async (t) => {
  const data = temp(t),
    bots = join(data, 'bots'),
    home = join(bots, 'one'),
    skill = join(home, 'skills', 'empirical-verify')
  mkdirSync(skill, { recursive: true })
  writeFileSync(join(skill, 'SKILL.md'), skillText('empirical-verify'))
  writeFileSync(join(home, 'bot.json'), JSON.stringify({ name: 'one', id: 'one' }))
  for (const file of ['SOUL.md', 'MEMORY.md']) writeFileSync(join(home, file), file)
  writeFileSync(
    join(home, '.botstack-ack.json'),
    JSON.stringify({
      soulHash: digest('SOUL.md'),
      memoryHash: digest('MEMORY.md'),
      instructionsKey: 'opaque',
      policyHash: hash.short,
    }),
  )
  const path = join(data, 'agent-session-domain.db')
  const db = new DatabaseSync(path)
  db.exec(
    "CREATE TABLE journal_items(session_id,epoch,sequence,ordinal,root,kind,hidden,lifecycle_state,payload_json); CREATE TABLE journal_chat_state(session_id,epoch); CREATE TABLE agent_session_records(session_id,record_json); INSERT INTO journal_chat_state VALUES ('main',1),('child',1);",
  )
  db.prepare('insert into agent_session_records values(?,?)').run(
    'main',
    JSON.stringify({
      instructionsKey: 'opaque',
      providerContextBoundary: { clearedAt: 80 },
      rewind: {},
      updatedAt: 90,
    }),
  )
  const add = (id, n, kind, body, root = 1) =>
    db
      .prepare("INSERT INTO journal_items VALUES(?,1,?,?,?,?,0,'completed',?)")
      .run(id, n, n, root, kind, JSON.stringify({ observedAt: 80, body }))
  const report = (usedTokens) => ({
    contextUsage: { used: { kind: 'report', usedTokens, windowTokens: 500000, capturedAt: 80 } },
  })
  add('main', 1, 'turn', report(260000))
  add('main', 2, 'status', { text: 'Context compacted' })
  add('main', 3, 'turn', report(50000))
  add('main', 4, 'status', { text: 'Context compacted' }, 0)
  add('main', 5, 'agent-start', { worker: { party: { orcaSessionId: 'child' } } })
  add('child', 1, 'status', { text: 'Context compacted' })
  add('child', 2, 'turn', {
    contextUsage: { used: { kind: 'estimate', capturedAt: 80, usage: { inputTokens: 360000 } } },
  })
  const output = receiptAck('one', hash.short, 1, state)
  for (const [i, synthetic] of [true, false].entries())
    add('main', 6 + i, 'tool-call', {
      name: 'mcp__botstack__receipt_ack',
      input: { synthetic },
      output,
    })
  const run = async (args) =>
    args[1] === 'tools'
      ? { own: [], inherited: [{ name: 'botstack' }] }
      : { bot: 'one', chats: [{ id: 'main', lastActivityAt: 99, closed: false }] }
  const scan = async () => (await adoption(1, { data, bots }, run, 100, policy)).rows[0]
  const before = readFileSync(path),
    row = await scan()
  assert.deepEqual(readFileSync(path), before)
  assert.equal(row.pressure.handoff, 0)
  assert.deepEqual(row.signals, {
    compacted: 3,
    workerCompacted: 2,
    cliffs: 1,
    boundary: 1,
    rewind: 1,
    workerPrepare: 0,
    workerHandoff: 1,
    workers: 1,
    partial: false,
  })
  assert.deepEqual(row.stages, {
    installed: true,
    discovered: 0,
    invoked: { production: 1, synthetic: 1, unclassified: 0 },
    acked: 1,
  })
  assert.equal(row.memory.freshness, 'fresh')
  assert.doesNotMatch(JSON.stringify(row), /opaque|rawOwnerQuote/)
  assert.deepEqual((await scan()).signals, row.signals)
  rmSync(join(home, '.botstack-ack.json'))
  assert.equal((await scan()).memory.freshness, 'unknown')
  const signed = {
    ...state,
    soulHash: digest('SOUL.md'),
    memoryHash: digest('MEMORY.md'),
    instructionsKey: 'opaque',
  }
  const record = (n, bot, ack) =>
    add('main', n, 'tool-call', {
      name: 'mcp__botstack__receipt_ack',
      input: { state: ack },
      output: receiptAck(bot, ack.policyHash, ack.rev, ack),
    })
  record(8, 'other', signed)
  assert.equal((await scan()).memory.freshness, 'unknown')
  record(9, 'one', signed)
  assert.equal((await scan()).memory.freshness, 'fresh')
  writeFileSync(join(home, 'MEMORY.md'), 'changed')
  assert.equal((await scan()).memory.freshness, 'stale')
  writeFileSync(join(home, 'MEMORY.md'), mix)
  assert.equal((await scan()).memory.freshness, 'conflict')
  writeFileSync(join(home, 'MEMORY.md'), 'MEMORY.md')
  record(10, 'one', { ...signed, policyHash: 'b'.repeat(12) })
  assert.equal((await scan()).memory.freshness, 'stale')
  add('child', 3, 'status', { text: 'Context compacted' })
  assert.equal((await scan()).signals.compacted, 4)
  db.exec("UPDATE journal_chat_state SET epoch=2 WHERE session_id='child'")
  assert.equal((await scan()).signals.compacted, 2)
  db.close()
  assert.equal(pressureAction(55000, 100000), 'prepare')
  assert.equal(pressureAction(70000, 100000), 'handoff')
  assert.equal(pressureAction(70000, 100000, { handoffRatio: 0.8 }), 'prepare')
})

test('a bounded checkpoint detects same-revision lock drift through stdio', (t) => {
  const { dir, plan } = fixture(t)
  const handoff = {
    revision: 1,
    policyHash: hash.short,
    role: 'audio',
    change: 'Review the mix',
    scope: 'Read only',
    evidence: 'Offset measurements',
    locks: 'Do not touch source material',
    stop: 'No samples',
  }
  const [draft, blind, stale, unbound] = rpc(dir, 'coordination', [
    ['checkpoint_propose', { projectDir: 'project', handoff }],
    [
      'checkpoint_propose',
      { projectDir: 'project', handoff: { ...handoff, role: 'judge', locks: 'No edits' } },
    ],
    ['checkpoint_propose', { projectDir: 'project', handoff: { ...handoff, revision: 2 } }],
    ['checkpoint_propose', { state, handoff }],
  ])
  assert.equal(draft.bound, true)
  assert.equal(draft.dispatched, false)
  assert.equal(draft.bytes, Buffer.byteLength(draft.text))
  assert.ok(draft.text.includes(draft.stateDigest))
  assert.doesNotMatch(blind.text, /STATE.json|project\/|Keep  both/)
  assert.equal(stale, 'error')
  assert.equal(unbound, 'error')
  const params = {
    projectDir: 'project',
    prompt: draft.text,
    expectedRev: 1,
    policyHash: hash.short,
  }
  const check = () => rpc(dir, 'coordination', [['dispatch_validate', params]])[0]
  assert.equal(check().ok, true)
  for (const [prompt, code] of [
    [draft.text.replace(/^State digest .*$/m, ''), 'stateDigest'],
    [draft.text.replace(/^State digest .*$/m, 'State digest'), 'stateDigest'],
    [draft.text.replace('expectedRev=1', 'expectedRev=0'), 'expectedRev'],
    [draft.text.replace('policyHash=' + hash.short, 'policyHash=' + '0'.repeat(12)), 'policyHash'],
  ]) {
    const broken = rpc(dir, 'coordination', [['dispatch_validate', { ...params, prompt }]])[0]
    assert.ok(broken.violations.some((v) => v.code === code))
  }
  const write = (s) => writeFileSync(join(plan, 'STATE.json'), JSON.stringify(s))
  write({ ...state, lockedAssetHashes: { one: digest('two') } })
  const result = check()
  assert.equal(result.ok, false)
  assert.ok(result.violations.some((v) => v.code === 'stateDigest'))
  write(state)
  assert.equal(check().ok, true)
})
