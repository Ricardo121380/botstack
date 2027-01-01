import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { policyHash } from '@botstack/core/policy'
import { createHindsightClient, validateEndpoint } from '@botstack/core/hindsight'
import {
  registerProject,
  planProjectSync,
  applyProjectSync,
  submitProposal,
  approveProposal,
  rejectProposal,
  revokeMemory,
  loadManifest,
  memorySummary,
} from '@botstack/core/memory-store'
import { projectContext } from '@botstack/core/memory-context'
import { controller } from '../src/actions.ts'

const mcpEntry = fileURLToPath(new URL('../src/mcp.ts', import.meta.url))
const block = (e) => '```json <!-- episode-event -->\n' + JSON.stringify(e) + '\n```\n'

async function startMockHindsight(apiKey) {
  const banks = new Map()
  const state = {
    retainCalls: 0,
    recallCalls: 0,
    deleteCalls: 0,
    deleteMode: 'ok', // 'ok' | 'unsupported' | 'offline'
    recallInjectExtra: [],
    offline: false,
  }
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      if (state.offline) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: 'unavailable' }))
        return
      }
      if (req.headers.authorization !== 'Bearer ' + apiKey) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: 'denied' }))
        return
      }
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname === '/health' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: 'healthy' }))
        return
      }
      const m = url.pathname.match(/^\/v1\/default\/banks\/([^/]+)\/(.+)$/)
      if (!m) {
        res.writeHead(404)
        res.end('{}')
        return
      }
      const [, bank, tail] = m
      const docs = banks.get(bank) ?? new Map()
      banks.set(bank, docs)

      if (tail === 'stats' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            bank_id: bank,
            total_documents: docs.size,
            total_nodes: docs.size,
            pending_operations: 0,
            failed_operations: 0,
          }),
        )
        return
      }
      if (tail === 'memories' && req.method === 'POST') {
        state.retainCalls++
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        for (const item of body.items) {
          if (
            item.metadata &&
            Object.values(item.metadata).some((v) => typeof v !== 'string')
          ) {
            res.writeHead(422, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ detail: 'metadata values must be strings' }))
            return
          }
          docs.set(item.document_id, item)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, items_count: body.items.length }))
        return
      }
      if (tail === 'memories/recall' && req.method === 'POST') {
        state.recallCalls++
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const reqTags = body.tags ?? []
        const results = [...state.recallInjectExtra]
        for (const item of docs.values()) {
          if (
            body.tags_match === 'all_strict' &&
            reqTags.some((t) => !(item.tags ?? []).includes(t))
          )
            continue
          results.push({
            id: item.document_id,
            document_id: item.document_id,
            text: item.content,
            tags: item.tags,
            metadata: item.metadata,
          })
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ results }))
        return
      }
      const delMatch = tail.match(/^documents\/(.+)$/)
      if (delMatch && req.method === 'DELETE') {
        state.deleteCalls++
        if (state.deleteMode === 'unsupported') {
          res.writeHead(405, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ status: 'denied' }))
          return
        }
        if (state.deleteMode === 'offline') {
          res.writeHead(503)
          res.end('{}')
          return
        }
        const docId = decodeURIComponent(delMatch[1])
        const existed = docs.delete(docId)
        res.writeHead(existed ? 200 : 404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ deleted: existed }))
        return
      }
      res.writeHead(405)
      res.end('{}')
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    state,
    banks,
    close: () => new Promise((r) => server.close(r)),
  }
}

function makeEpisode(base, rel, policy, opts = {}) {
  const dir = join(base, rel)
  const plan = join(dir, 'plan')
  mkdirSync(plan, { recursive: true })
  const hash = policyHash(policy).full
  const events = opts.events ?? [
    {
      eventId: 'ev-1',
      rev: 1,
      expectedRev: 0,
      kind: 'decision',
      decisionId: 'D1',
      policyHash: hash,
      rawOwnerQuote: 'Keep opening dialogue concise.',
      derivedRule: 'Opening stays under 20 seconds.',
      doNotRepeat: ['Avoid slow fade'],
    },
    {
      eventId: 'ev-2',
      rev: 2,
      expectedRev: 1,
      kind: 'decision',
      decisionId: 'D2',
      policyHash: hash,
      rawOwnerQuote: 'Use warm dusk lighting.',
      derivedRule: 'Key light warm amber.',
      doNotRepeat: [],
    },
  ]
  const active = opts.activeDecisions ?? [
    {
      decisionId: 'D1',
      rawOwnerQuote: 'Keep opening dialogue concise.',
      derivedRule: 'Opening stays under 20 seconds.',
      doNotRepeat: ['Avoid slow fade'],
    },
    {
      decisionId: 'D2',
      rawOwnerQuote: 'Use warm dusk lighting.',
      derivedRule: 'Key light warm amber.',
      doNotRepeat: [],
    },
  ]
  writeFileSync(join(plan, 'DECISIONS.md'), events.map(block).join('\n'))
  writeFileSync(
    join(plan, 'STATE.json'),
    JSON.stringify({
      schemaVersion: 1,
      episode: opts.name ?? 'Episode Alpha',
      currentGate: 'G2',
      nextAction: 'Prepare animation boards',
      rev: opts.rev ?? 2,
      policyHash: hash,
      activeDecisions: active,
      revokedDecisionIds: opts.revokedDecisionIds ?? [],
    }),
  )
  writeFileSync(
    join(plan, 'script.md'),
    opts.script ?? '# Scene 1\nLantern light falls across the stone courtyard.\n\n## Beat 2\nFootsteps stop at the wooden gate.',
  )
  return dir
}

test('Hindsight endpoint validator blocks non-loopback HTTP and mTLS non-HTTPS', () => {
  assert.throws(() =>
    validateEndpoint({ mode: 'local', baseUrl: 'http://192.168.1.5:18888', keyFile: '/tmp/k' }),
  )
  assert.throws(() =>
    validateEndpoint({
      mode: 'mtls',
      baseUrl: 'http://100.64.0.2:18988',
      caFile: '/tmp/a',
      certFile: '/tmp/b',
      keyFile: '/tmp/c',
    }),
  )
  assert.ok(
    validateEndpoint({ mode: 'local', baseUrl: 'http://127.0.0.1:18888', keyFile: '/tmp/k' }),
  )
})

test('incremental sync, projection guard, proposal queue, revocation, isolation and budget cap', async (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-mem-int-')))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const memDir = join(work, 'mem-store')
  const keyFile = join(work, 'api.key')
  writeFileSync(keyFile, 'test-local-token', { mode: 0o600 })
  const mock = await startMockHindsight('test-local-token')
  t.after(() => mock.close())

  const policy = { bannedModels: [], bannedEfforts: ['max'] }
  const epA = makeEpisode(work, 'proj-a', policy, { name: 'Alpha' })
  const epB = makeEpisode(work, 'proj-b', policy, {
    name: 'Beta',
    script: '# Beta Secret\nCompletely separate project storyline.',
  })
  const endpoint = { mode: 'local', baseUrl: mock.baseUrl, keyFile }
  const client = createHindsightClient(endpoint)

  // 1. Register two projects into separate banks
  const projA = registerProject(memDir, {
    workspacePath: epA,
    label: 'Alpha Project',
    approvedSources: ['plan/STATE.json', 'plan/DECISIONS.md', 'plan/script.md'],
    endpoint,
  })
  const projB = registerProject(memDir, {
    workspacePath: epB,
    label: 'Beta Project',
    approvedSources: ['plan/STATE.json', 'plan/script.md'],
    endpoint,
  })
  assert.notEqual(projA.bankId, projB.bankId)

  // 2. First sync retains confirmed chunks; second sync skips unchanged blocks (0 retain calls)
  const sync1 = await applyProjectSync(memDir, projA.projectId, policy, client)
  assert.equal(sync1.readbackOk, true)
  assert.ok(sync1.retained >= 5)
  const callsAfterSync1 = mock.state.retainCalls
  const sync2 = await applyProjectSync(memDir, projA.projectId, policy, client)
  assert.equal(sync2.retained, 0)
  assert.equal(sync2.unchanged, sync1.retained)
  assert.equal(mock.state.retainCalls, callsAfterSync1)

  // Edit script.md -> only that block is replaced and old block deleted remotely
  writeFileSync(
    join(epA, 'plan/script.md'),
    '# Scene 1\nRain strikes the stone courtyard under indigo clouds.',
  )
  const sync3 = await applyProjectSync(memDir, projA.projectId, policy, client)
  assert.equal(sync3.retained, 1)
  assert.equal(sync3.deleted, 2) // old 2 sections removed/replaced

  // Sync Project B as well
  await applyProjectSync(memDir, projB.projectId, policy, client)

  // 3. Negative control: unconfirmed Bot proposal NEVER enters Hindsight until approved
  const retainsBeforeProp = mock.state.retainCalls
  const prop = submitProposal(memDir, {
    projectId: projA.projectId,
    authorRole: 'writer',
    sourceRev: 2,
    summary: 'UNCONFIRMED_DRAFT_MARKER should stay in proposal queue only',
    evidenceRef: 'draft/notes.md',
  })
  assert.equal(prop.status, 'pending')
  assert.equal(mock.state.retainCalls, retainsBeforeProp)
  const ctxBeforeApprove = await projectContext({
    projectDir: 'proj-a',
    intent: 'lookup',
    query: 'UNCONFIRMED_DRAFT_MARKER',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.doesNotMatch(JSON.stringify(ctxBeforeApprove), /UNCONFIRMED_DRAFT_MARKER/)

  // Approve proposal via explicit owner confirmation controller
  const approved = await approveProposal(memDir, prop.proposalId, client)
  assert.equal(approved.status, 'approved')
  const prop2 = submitProposal(memDir, {
    projectId: projA.projectId,
    authorRole: 'artist',
    sourceRev: 2,
    summary: 'Rejected proposal marker',
    evidenceRef: 'draft/2.md',
  })
  assert.equal(rejectProposal(memDir, prop2.proposalId).status, 'rejected')

  // 4. Negative control: cross-project contamination blocked by local manifest binding
  // Include BOTH a foreign-bank block AND a same-bank foreign-project block to prove projectId check independently
  const projBDoc = Object.values(loadManifest(memDir).blocks).find(
    (b) => b.projectId === projB.projectId && b.status === 'active',
  )
  const mSameBank = loadManifest(memDir)
  mSameBank.blocks['same-bank-foreign-doc'] = {
    blockId: 'foreign:same-bank',
    projectId: projB.projectId,
    bankId: projA.bankId,
    documentId: 'same-bank-foreign-doc',
    relPath: 'plan/script.md',
    sourceRev: 2,
    contentHash: 'f'.repeat(64),
    kind: 'confirmed_source',
    indexedAt: Date.now(),
    status: 'active',
  }
  const { saveManifest } = await import('@botstack/core/memory-store')
  saveManifest(memDir, mSameBank)
  mock.state.recallInjectExtra = [
    {
      document_id: projBDoc.documentId,
      text: 'FOREIGN_BETA_LEAK_MARKER',
      tags: ['project:' + projA.projectId, 'status:confirmed'],
    },
    {
      document_id: 'same-bank-foreign-doc',
      text: 'SAME_BANK_FOREIGN_LEAK_MARKER',
      tags: ['project:' + projA.projectId, 'status:confirmed'],
    },
    {
      document_id: 'forged-unregistered-doc',
      text: 'UNREGISTERED_LEAK_MARKER',
      tags: ['project:' + projA.projectId, 'status:confirmed'],
    },
  ]
  const crossCheck = await projectContext({
    projectDir: 'proj-a',
    intent: 'resume',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.equal(crossCheck.coverage, 'full')
  assert.doesNotMatch(
    JSON.stringify(crossCheck),
    /FOREIGN_BETA_LEAK_MARKER|SAME_BANK_FOREIGN_LEAK_MARKER|UNREGISTERED_LEAK_MARKER/,
  )
  mock.state.recallInjectExtra = []

  // 5. Negative control: blind review profiles are hard-isolated with 0 Hindsight calls
  const recallsBeforeBlind = mock.state.recallCalls
  for (const blindProfile of ['verification', 'evidence']) {
    await assert.rejects(
      projectContext({
        projectDir: 'proj-a',
        intent: 'resume',
        profile: blindProfile,
        workspace: work,
        policy,
        memoryDir: memDir,
        client,
      }),
      /Historical project memory is disabled/,
    )
  }
  assert.equal(mock.state.recallCalls, recallsBeforeBlind)

  // 6. Negative control: revoked decision is suppressed at 0ms even if remote returns it + pending_remote_cleanup when unsupported
  const d2Block = Object.values(loadManifest(memDir).blocks).find(
    (b) => b.projectId === projA.projectId && b.decisionIds?.includes('D2') && b.status === 'active',
  )
  mock.state.deleteMode = 'unsupported'
  const revOffline = await revokeMemory(memDir, { kind: 'decision', id: 'D2' }, client)
  assert.equal(revOffline.tombstonedLocally, true)
  assert.equal(revOffline.status, 'tombstoned_pending_remote_cleanup')
  assert.ok(revOffline.pendingRemoteCleanup >= 1)
  // Even if remote still sends back the old D2 doc, local tombstone blocks it immediately!
  mock.state.recallInjectExtra = [{ document_id: d2Block.documentId, text: 'REVOKED_D2_LEAK' }]
  const afterRevoke = await projectContext({
    projectDir: 'proj-a',
    intent: 'lookup',
    query: 'warm dusk lighting',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.doesNotMatch(JSON.stringify(afterRevoke), /REVOKED_D2_LEAK|warm dusk/)
  mock.state.recallInjectExtra = []
  mock.state.deleteMode = 'ok'

  // Also prove document tombstone blocks recall even if block.status were still active
  const activeForTomb = Object.values(loadManifest(memDir).blocks).find(
    (b) => b.projectId === projA.projectId && b.status === 'active' && !b.decisionIds?.length,
  )
  const mTomb = loadManifest(memDir)
  mTomb.tombstones.documents.push(activeForTomb.documentId)
  saveManifest(memDir, mTomb)
  mock.state.recallInjectExtra = [{ document_id: activeForTomb.documentId, text: 'TOMB_ONLY_LEAK' }]
  const afterTomb = await projectContext({
    projectDir: 'proj-a',
    intent: 'lookup',
    query: 'courtyard',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.doesNotMatch(JSON.stringify(afterTomb), /TOMB_ONLY_LEAK/)
  // Restore clean manifest entry for subsequent snippet cap test
  mTomb.tombstones.documents = mTomb.tombstones.documents.filter((x) => x !== activeForTomb.documentId)
  saveManifest(memDir, mTomb)
  mock.state.recallInjectExtra = []

  // Real remote delete succeeds when endpoint supports DELETE
  const revProp = await revokeMemory(memDir, { kind: 'proposal', id: prop.proposalId }, client)
  assert.equal(revProp.status, 'revoked')
  assert.equal(revProp.remoteDeleted, 1)

  // 7. Budget enforcement: <= 3 snippets (even for tiny chunks) AND <= 600 memory / <= 1200 total tokens
  const mCap = loadManifest(memDir)
  const tinyDocs = []
  for (let i = 0; i < 4; i++) {
    const id = `${projA.projectId}__tiny_${i}`
    mCap.blocks[id] = {
      blockId: `${projA.projectId}:tiny#${i}`,
      projectId: projA.projectId,
      bankId: projA.bankId,
      documentId: id,
      relPath: 'plan/script.md',
      sourceRev: 2,
      contentHash: String(i).repeat(64),
      kind: 'confirmed_source',
      indexedAt: Date.now(),
      status: 'active',
    }
    tinyDocs.push({ document_id: id, text: `Short note ${i}` })
  }
  saveManifest(memDir, mCap)
  mock.state.recallInjectExtra = tinyDocs
  const tinyCapped = await projectContext({
    projectDir: 'proj-a',
    intent: 'resume',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.equal(tinyCapped.snippets.length, 3)
  assert.equal(tinyCapped.budget.truncated, true)

  const activeDocs = Object.values(loadManifest(memDir).blocks).filter(
    (b) => b.projectId === projA.projectId && b.status === 'active',
  )
  mock.state.recallInjectExtra = activeDocs.map((b, i) => ({
    document_id: b.documentId,
    text: `Chunk ${i}: ` + 'detail '.repeat(350),
  }))
  const capped = await projectContext({
    projectDir: 'proj-a',
    intent: 'resume',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.ok(capped.snippets.length <= 3)
  assert.ok(capped.budget.memoryTokens <= 600)
  assert.ok(capped.budget.usedTokens <= 1200)
  assert.equal(capped.budget.truncated, true)
  mock.state.recallInjectExtra = []

  // 8. Negative control: Hindsight offline degrades gracefully to state_only without throwing
  mock.state.offline = true
  const degraded = await projectContext({
    projectDir: 'proj-a',
    intent: 'resume',
    profile: 'coordination',
    workspace: work,
    policy,
    memoryDir: memDir,
    client,
  })
  assert.equal(degraded.coverage, 'state_only')
  assert.equal(degraded.degraded, true)
  assert.equal(degraded.memoryUnavailable, true)
  assert.deepEqual(degraded.snippets, [])
  assert.equal(degraded.state.rev, 2)
  mock.state.offline = false

  // 9. Negative control: unconfirmed DECISIONS.md tamper triggers PROJECTION_MISMATCH refusal
  writeFileSync(
    join(epA, 'plan/DECISIONS.md'),
    block({ eventId: 'tamper', rev: 99, kind: 'decision', decisionId: 'D99', policyHash: policyHash(policy).full }),
  )
  assert.throws(() => planProjectSync(memDir, projA.projectId, policy), /Reconcile episode/)
  assert.ok(memorySummary(memDir).configured)
})

test('real stdio MCP enforces project_context role boundaries and rejects forged parameters', async (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-mcp-mem-')))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const memDir = join(work, 'mem-store')
  const keyFile = join(work, 'api.key')
  writeFileSync(keyFile, 'mcp-secret-key', { mode: 0o600 })
  const mock = await startMockHindsight('mcp-secret-key')
  t.after(() => mock.close())

  const policy = { bannedModels: [], bannedEfforts: ['max', 'ultra'] }
  const ep = makeEpisode(work, 'ep1', policy, { name: 'Studio Pilot' })
  const endpoint = { mode: 'local', baseUrl: mock.baseUrl, keyFile }
  const proj = registerProject(memDir, {
    workspacePath: ep,
    label: 'Pilot',
    approvedSources: ['plan/STATE.json', 'plan/script.md'],
    endpoint,
  })
  await applyProjectSync(memDir, proj.projectId, policy, createHindsightClient(endpoint))

  async function rpc(profileFlag, calls) {
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      ...calls.map((c, i) => ({ jsonrpc: '2.0', id: i + 3, method: 'tools/call', params: c })),
    ]
    const child = spawn(process.execPath, [mcpEntry, profileFlag], {
      cwd: work,
      env: {
        ...process.env,
        BOTSTACK_WORKSPACE: work,
        BOTSTACK_POLICY_PATH: '',
        BOTSTACK_MEMORY_DIR: memDir,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = '',
      stderr = ''
    child.stdout.on('data', (d) => (stdout += d.toString('utf8')))
    child.stderr.on('data', (d) => (stderr += d.toString('utf8')))
    child.stdin.end(msgs.map((m) => JSON.stringify(m)).join('\n') + '\n')
    const status = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill()
        reject(Error('MCP stdio timeout'))
      }, 10000)
      child.on('exit', (code) => {
        clearTimeout(timer)
        resolve(code)
      })
      child.on('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })
    assert.equal(status, 0, stderr)
    return stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l).result)
  }

  // Coordination profile sees and calls project_context cleanly
  const coord = await rpc('--profile=coordination', [
    { name: 'project_context', arguments: { projectDir: 'ep1', intent: 'resume' } },
    {
      name: 'project_context',
      arguments: { projectDir: 'ep1', intent: 'resume', bankId: 'evil-bank' },
    },
  ])
  assert.ok(coord[1].tools.some((x) => x.name === 'project_context'))
  const okRes = JSON.parse(coord[2].content[0].text)
  assert.equal(okRes.coverage, 'full')
  assert.ok(okRes.snippets.length >= 1)
  assert.ok(okRes.budget.usedTokens <= 1200)
  // Forged bankId parameter is rejected by additionalProperties: false
  assert.equal(coord[3].isError, true)

  // Verification profile NEVER sees or executes project_context
  const judge = await rpc('--profile=verification', [
    { name: 'project_context', arguments: { projectDir: 'ep1', intent: 'resume' } },
  ])
  assert.equal(
    judge[1].tools.some((x) => x.name === 'project_context'),
    false,
  )
  assert.equal(judge[2].isError, true)
})

test('actions controller gates memory sync, proposal approval and revocation behind 60s ticket', async (t) => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-act-mem-')))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const dataDir = join(work, 'data')
  const memDir = join(dataDir, 'botstack-memory')
  const prevEnv = process.env.BOTSTACK_MEMORY_DIR
  delete process.env.BOTSTACK_MEMORY_DIR
  t.after(() => {
    if (prevEnv !== undefined) process.env.BOTSTACK_MEMORY_DIR = prevEnv
  })
  const keyFile = join(work, 'api.key')
  writeFileSync(keyFile, 'act-key', { mode: 0o600 })
  const mock = await startMockHindsight('act-key')
  t.after(() => mock.close())

  const policy = { bannedModels: [], bannedEfforts: ['max'] }
  const ep = makeEpisode(work, 'ep-act', policy)
  const proj = registerProject(memDir, {
    workspacePath: ep,
    label: 'Action Pilot',
    approvedSources: ['plan/STATE.json', 'plan/script.md'],
    endpoint: { mode: 'local', baseUrl: mock.baseUrl, keyFile },
  })
  const prop = submitProposal(memDir, {
    projectId: proj.projectId,
    authorRole: 'writer',
    sourceRev: 2,
    summary: 'Approved via controller ticket',
    evidenceRef: 'plan/script.md',
  })
  const c = controller(
    { bots: join(work, 'bots'), data: dataDir },
    async () => ({}),
    () => '{}',
    undefined,
    () => policy,
  )
  const pSync = await c.preview({ kind: 'memory_sync', target: proj.projectId, value: '' })
  assert.match(pSync.diff, /Project memory sync/)
  assert.equal(mock.state.retainCalls, 0)
  await c.confirm(pSync.ticket)
  assert.ok(mock.state.retainCalls >= 1)

  const pApprove = await c.preview({ kind: 'memory_approve', target: prop.proposalId, value: '' })
  assert.match(pApprove.diff, /Approve & index proposal/)
  await c.confirm(pApprove.ticket)

  const pRevoke = await c.preview({
    kind: 'memory_revoke',
    target: 'proposal',
    value: prop.proposalId,
  })
  assert.match(pRevoke.diff, /Revoke project memory/)
  await c.confirm(pRevoke.ticket)
  assert.ok(mock.state.deleteCalls >= 1)
})
