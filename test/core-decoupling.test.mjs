import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { digest, dirs, regular, within } from '../src/fs.ts'
import * as local from '../src/local.ts'
import { anchor, replayHistory } from '../src/history-replay.ts'
import { canonical, loadPolicyStrict, policyHash } from '../src/policy.ts'
import { readEpisode, registeredPolicyRoot } from '../src/episode.ts'
import { delivery, boundDelivery } from '../src/delivery.ts'
import { coreProfiles, resolveProfile, serverProfile } from '../src/profiles.ts'
import {
  applyProjectSync,
  buildSourceChunks,
  loadManifest,
  memoryStoreDir,
  planProjectSync,
  registerProject,
  revokeMemory,
  submitProposal,
  approveProposal,
} from '../src/memory-store.ts'
import { projectContext } from '../src/memory-context.ts'
import { createMcpServer } from '../src/mcp-server.ts'

const mcpEntry = fileURLToPath(new URL('../src/mcp.ts', import.meta.url))
const block = (e) => '```json <!-- episode-event -->\n' + JSON.stringify(e) + '\n```\n'

test('fs helpers are pure, handle ..-prefixed names safely, and stay re-exported from local', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-fs-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const dotdotFile = join(dir, '..notes.txt')
  writeFileSync(dotdotFile, 'hello')
  assert.equal(within(dir, dotdotFile), true)
  assert.equal(within(dir, dir), false)
  assert.equal(regular(dotdotFile), 'hello')
  assert.equal(dirs(dir).some((d) => d.name === '..notes.txt'), true)
  assert.equal(dirs(join(dir, 'missing')).length, 0)
  assert.equal(local.digest, digest)
  assert.equal(local.dirs, dirs)
  assert.equal(local.regular, regular)
  assert.equal(local.within, within)
})

test('history-replay validates anchors, replays split/archiveReuse, and integrates with episode and memory-store', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-replay-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const rows = ['D01', 'D02', 'D01', 'D03', 'D04'].map((decisionId, i) => ({
    eventId: 'e' + (i + 1),
    rev: i + 1,
    kind: 'decision',
    decisionId,
    rawOwnerQuote: '原话 ' + i,
    derivedRule: 'rule' + i,
    supersedes: [[], ['D01'], [], [], ['D02,D03']][i],
  }))
  const ref = (e) => ({ rev: e.rev, sha256: anchor(e) })
  assert.equal(
    anchor(rows[0]),
    digest(
      canonical([
        rows[0].rev,
        rows[0].eventId,
        rows[0].decisionId,
        rows[0].supersedes,
        rows[0].rawOwnerQuote,
        rows[0].derivedRule,
      ]),
    ),
  )
  const marker = {
    kind: 'checkpoint',
    rev: 6,
    expectedRev: 5,
    eventId: 'fix',
    decisionRepair: {
      version: 1,
      operations: [
        { kind: 'archiveReuse', target: ref(rows[2]), closedBy: ref(rows[3]) },
        { kind: 'split', target: ref(rows[4]) },
      ],
    },
  }
  const events = [...rows, marker]
  const replayed = replayHistory(events)
  assert.equal(rows[2].decisionId, 'D01')
  assert.equal(replayed[2].decisionId, 'D01-r3')
  assert.deepEqual(replayed[3].supersedes, ['D01-r3'])
  assert.deepEqual(replayed[4].supersedes, ['D02', 'D03'])

  const tampered = structuredClone(events)
  tampered[2].rawOwnerQuote = 'tampered'
  assert.throws(() => replayHistory(tampered), /Invalid decision correction/)

  const epDir = join(dir, 'historical')
  mkdirSync(join(epDir, 'plan'), { recursive: true })
  const policy = { bannedModels: ['bad-model'] }
  const pHash = policyHash(policy).short
  writeFileSync(
    join(epDir, 'plan', 'STATE.json'),
    JSON.stringify({
      rev: 6,
      policyHash: pHash,
      activeDecisions: [{ id: 'D04', rawOwnerQuote: '原话 4' }],
      revokedDecisionIds: ['D01', 'D01-r3', 'D02', 'D03'],
    }),
  )
  writeFileSync(join(epDir, 'plan', 'DECISIONS.md'), events.map(block).join('\n'))
  assert.equal(readEpisode(epDir).consistent, true)

  const memDir = join(dir, 'mem')
  const reg = registerProject(memDir, {
    workspacePath: epDir,
    label: 'historical',
    approvedSources: ['plan/DECISIONS.md'],
  })
  assert.deepEqual(
    buildSourceChunks(reg, policy).chunks.map((c) => c.decisionIds),
    [['D04']],
  )

  writeFileSync(join(epDir, 'plan', 'DECISIONS.md'), tampered.map(block).join('\n'))
  assert.equal(readEpisode(epDir).consistent, false)
  assert.throws(() => buildSourceChunks(reg, policy), /Reconcile episode/)
})

test('loadPolicyStrict and explicit registeredPolicyRoot enforce workspace boundaries', (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-policy-')))
  const outside = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-outside-')))
  t.after(() => {
    rmSync(work, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })
  const polPath = join(work, 'policy.json')
  const outPath = join(outside, 'policy.json')
  writeFileSync(polPath, JSON.stringify({ bannedModels: ['legacy-x'] }))
  writeFileSync(outPath, JSON.stringify({ bannedModels: ['other'] }))

  assert.deepEqual(loadPolicyStrict(work, polPath), { bannedModels: ['legacy-x'] })
  assert.throws(() => loadPolicyStrict('relative', polPath), /Explicit workspace policy required/)
  assert.throws(() => loadPolicyStrict(work, 'policy.json'), /Explicit workspace policy required/)
  assert.throws(() => loadPolicyStrict(work, outPath), /Explicit workspace policy required/)

  const list = [{ path: work, hostId: 'local' }]
  assert.equal(registeredPolicyRoot(polPath, list, { workspace: work, policyPath: polPath }), work)
  assert.equal(registeredPolicyRoot(polPath, list, { workspace: work, policyPath: outPath }), undefined)
  assert.equal(registeredPolicyRoot(polPath, list, { workspace: undefined, policyPath: polPath }), undefined)
  assert.equal(registeredPolicyRoot(outPath, list, { workspace: work, policyPath: outPath }), undefined)
})

test('delivery and boundDelivery parameterize hostLabel while defaulting to Orca', () => {
  const pin = 'a'.repeat(64)
  const base = {
    role: 'judge',
    revision: 2,
    policyHash: pin.slice(0, 12),
    change: 'Review export',
    scope: 'Final cut',
    locks: 'Timing',
    evidence: 'Frame report',
    stop: 'Evidence missing',
  }
  const orcaOut = delivery({ ...base, state: 'ep/plan/STATE.json' })
  assert.match(orcaOut.text, /orca orchestration reply once/)
  const kettuOut = delivery({ ...base, state: 'ep/plan/STATE.json' }, { hostLabel: 'Kettu' })
  assert.match(kettuOut.text, /Return one result to the original Kettu task\. No additional sends\./)
  assert.doesNotMatch(kettuOut.text, /\borca\b/i)

  const boundKettu = boundDelivery(base, 'ep', 2, pin, 'b'.repeat(64), { hostLabel: 'Kettu' })
  assert.match(boundKettu.text, /original Kettu task/)
  assert.doesNotMatch(boundKettu.text, /\borca\b/i)
})

test('coreProfiles and resolveProfile enforce strict explicit profile selection', () => {
  assert.deepEqual(Object.keys(coreProfiles).sort(), [
    'coordination',
    'evidence',
    'publishing',
    'research',
    'verification',
    'writing',
  ])
  for (const name of Object.keys(coreProfiles)) {
    assert.equal(resolveProfile(['--profile=' + name], { profiles: coreProfiles }), name)
  }
  for (const bad of [[], ['--planning-only'], ['--profile=full'], ['--profile=planning'], ['--profile=writing', '--profile=evidence']]) {
    assert.throws(() => resolveProfile(bad, { profiles: coreProfiles }))
  }
  assert.equal(serverProfile([]), 'full')
  assert.equal(serverProfile(['--planning-only']), 'planning')
})

test('memory-store skips tombstoned docs and namespaces decision tombstones per project', async (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-mem-ns-')))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const memDir = join(work, 'mem')
  const policy = { bannedModels: [] }
  const pHash = policyHash(policy).full

  const makeProj = (name, revokedIds) => {
    const dir = join(work, name)
    mkdirSync(join(dir, 'plan'), { recursive: true })
    const ev1 = {
      eventId: 'e1',
      rev: 1,
      expectedRev: 0,
      kind: 'decision',
      decisionId: 'D1',
      policyHash: pHash,
      rawOwnerQuote: 'Quote for ' + name,
      derivedRule: 'Rule for ' + name,
    }
    const ev2 = {
      eventId: 'e2',
      rev: 2,
      expectedRev: 1,
      kind: 'decision',
      decisionId: 'D2',
      supersedes: revokedIds,
      policyHash: pHash,
      rawOwnerQuote: 'Second quote ' + name,
      derivedRule: 'Second rule ' + name,
    }
    const events = revokedIds.length ? [ev1, ev2] : [ev1]
    writeFileSync(join(dir, 'plan', 'DECISIONS.md'), events.map(block).join('\n'))
    writeFileSync(
      join(dir, 'plan', 'STATE.json'),
      JSON.stringify({
        rev: events.length,
        policyHash: pHash,
        activeDecisions: revokedIds.length ? [ev2] : [ev1],
        revokedDecisionIds: revokedIds,
      }),
    )
    writeFileSync(join(dir, 'rules.md'), 'Confirmed rule for ' + name)
    return registerProject(memDir, {
      workspacePath: dir,
      label: name,
      approvedSources: ['plan/STATE.json', 'plan/DECISIONS.md', 'rules.md'],
    })
  }

  const hits = []
  const hs = {
    async retain(_bank, items) {
      for (const i of items) hits.push({ document_id: i.document_id, text: i.content })
      return { ok: true, status: 200 }
    },
    async stats() {
      return { ok: true, status: 200, failedOperations: 0, totalDocuments: hits.length }
    },
    async recall() {
      return { ok: true, status: 200, results: [...hits].reverse() }
    },
    async deleteDocument() {
      return { ok: true, status: 200, deleted: false }
    },
  }

  const projA = makeProj('alpha', ['D1'])
  const projB = makeProj('beta', [])
  await applyProjectSync(memDir, projA.projectId, policy, hs)
  await applyProjectSync(memDir, projB.projectId, policy, hs)

  // Decision tombstone recorded by applyProjectSync is namespaced to projA only
  const manifest = loadManifest(memDir)
  assert.ok(manifest.tombstones.decisions.includes(projA.projectId + ':D1'))
  assert.equal(manifest.tombstones.decisions.includes('D1'), false)

  // projB's active D1 decision is NOT suppressed by projA's revoked D1
  const propB = submitProposal(memDir, {
    projectId: projB.projectId,
    authorRole: 'writer',
    sourceRev: 1,
    decisionId: 'D1',
    summary: 'Confirmed note for beta D1',
    evidenceRef: 'rules.md',
  })
  const appB = await approveProposal(memDir, propB.proposalId, hs)
  const ctxB = await projectContext({
    projectDir: 'beta',
    intent: 'lookup',
    query: 'beta D1',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client: hs,
  })
  assert.ok(ctxB.snippets.some((s) => s.documentId === appB.documentId))

  // Tombstoned document is never revived by planProjectSync
  const rulesBlock = Object.values(loadManifest(memDir).blocks).find(
    (b) => b.projectId === projB.projectId && b.relPath === 'rules.md',
  )
  await revokeMemory(memDir, { kind: 'document', id: rulesBlock.documentId }, hs)
  assert.equal(planProjectSync(memDir, projB.projectId, policy).toRetain.length, 0)

  // Namespaced revokeMemory targets only the matching project's decision
  const revNs = await revokeMemory(memDir, { kind: 'decision', id: projB.projectId + ':D1' }, hs)
  assert.ok(revNs.affectedDocuments >= 1)
  const prevEnv = process.env.BOTSTACK_MEMORY_DIR
  delete process.env.BOTSTACK_MEMORY_DIR
  t.after(() => {
    if (prevEnv !== undefined) process.env.BOTSTACK_MEMORY_DIR = prevEnv
    else delete process.env.BOTSTACK_MEMORY_DIR
  })
  assert.equal(memoryStoreDir({ data: work }), join(work, 'botstack-memory'))
  process.env.BOTSTACK_MEMORY_DIR = memDir
  assert.equal(memoryStoreDir(), memDir)
})

test('createMcpServer enforces forbidInlinePolicy, hostLabel, metering callbacks and coreProfiles', async (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-mcp-srv-')))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const polPath = join(work, 'policy.json')
  const memDir = join(work, 'mem')
  mkdirSync(memDir)
  const policy = { bannedModels: ['forbidden-x'] }
  writeFileSync(polPath, JSON.stringify(policy))
  const plan = join(work, 'ep', 'plan')
  mkdirSync(plan, { recursive: true })
  const pHash = policyHash(policy).short
  const ev = { eventId: 'e1', rev: 1, kind: 'decision', decisionId: 'D1', policyHash: pHash }
  writeFileSync(join(plan, 'DECISIONS.md'), block(ev))
  writeFileSync(
    join(plan, 'STATE.json'),
    JSON.stringify({ rev: 1, policyHash: pHash, activeDecisions: [ev], revokedDecisionIds: [] }),
  )

  const events = []
  const srv = createMcpServer({
    version: '0.2.0',
    profile: 'coordination',
    allowedProfiles: coreProfiles,
    hostLabel: 'Kettu',
    forbidInlinePolicy: true,
    resolveEnv: () => ({ workspace: work, policyPath: polPath, memoryDir: memDir }),
    loadPolicy: (ws, pp) => loadPolicyStrict(ws, pp ?? ''),
    inbox: () => ({ needs: 0, pending: 0, items: [], missing: [] }),
    onList: (p) => events.push(['list', p]),
    onCall: (p, n) => events.push(['call', p, n]),
    onError: (p, n, ok) => events.push(['err', p, n, ok]),
  })

  const input = new PassThrough()
  const output = new PassThrough()
  let out = ''
  output.on('data', (c) => (out += c.toString('utf8')))

  const running = srv.start(input, output)
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'policy_check', arguments: { text: 'forbidden-x', policy: {} } },
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'checkpoint_propose',
        arguments: {
          projectDir: 'ep',
          handoff: {
            revision: 1,
            policyHash: pHash,
            role: 'audio',
            change: 'Check mix',
            scope: 'Read only',
            locks: 'Master',
            evidence: 'Offsets',
            stop: 'Missing input',
          },
        },
      },
    },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'bot_fleet_ops', arguments: {} } },
  ]
  input.end(msgs.map((m) => JSON.stringify(m)).join('\n') + '\n')
  await running

  const replies = out
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l).result)
  assert.equal(replies[0].serverInfo.version, '0.2.0')
  assert.equal(replies[1].tools.length, coreProfiles.coordination.length)
  assert.equal(replies[2].isError, true)
  const draft = JSON.parse(replies[3].content[0].text)
  assert.match(draft.text, /original Kettu task/)
  assert.equal(replies[4].isError, true)
  assert.deepEqual(events, [
    ['list', 'coordination'],
    ['err', 'coordination', 'policy_check', true],
    ['call', 'coordination', 'checkpoint_propose'],
    ['err', 'coordination', 'invalid', false],
  ])
})

test('MCP audit_bot_prose scopes policy conflicts via policyForBot', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-audit-scope-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const botsDir = join(dir, '.orca', 'bots')
  for (const [id, name] of [
    ['managed-id', 'ManagedBot'],
    ['other-id', 'OtherBot'],
  ]) {
    const home = join(botsDir, id)
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, 'bot.json'), JSON.stringify({ id, name }))
    writeFileSync(join(home, 'SOUL.md'), 'role')
    writeFileSync(join(home, 'MEMORY.md'), 'Default model: banned-legacy\nDefault effort: max\n')
  }
  const polPath = join(dir, 'policy.json')
  writeFileSync(
    polPath,
    JSON.stringify({
      bots: { lead: { id: 'managed-id', role: 'coordinator' } },
      bannedModels: ['banned-legacy'],
      bannedEfforts: ['max'],
    }),
  )
  const aliasOf = (id) => 'bot-' + digest(id).slice(0, 12)
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'audit_bot_prose', arguments: { bot: aliasOf('managed-id') } },
    },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'audit_bot_prose', arguments: { bot: aliasOf('other-id') } },
    },
  ]
  const res = spawnSync(process.execPath, [mcpEntry], {
    cwd: dir,
    env: {
      ...process.env,
      HOME: dir,
      BOTSTACK_WORKSPACE: dir,
      BOTSTACK_POLICY_PATH: polPath,
    },
    input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n',
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(res.status, 0, res.stderr)
  const [, managedRes, otherRes] = res.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l).result)
  const managed = JSON.parse(managedRes.content[0].text)
  const other = JSON.parse(otherRes.content[0].text)
  assert.equal(managed.conflicts, 2)
  assert.equal(managed.freshness, 'conflict')
  assert.equal(other.conflicts, 0)
  assert.equal(other.freshness, 'unknown')
})
