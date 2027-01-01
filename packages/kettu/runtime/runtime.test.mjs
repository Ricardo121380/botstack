import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import { build } from './build.mjs'

const root = mkdtempSync(join(import.meta.dirname, '.runtime-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const bundle = build(join(root, 'bundle'))
const workspace = join(root, 'workspace')
const policyPath = join(workspace, 'policy.json')
const memoryDir = join(root, 'memory')
for (const path of [workspace, memoryDir]) mkdirSync(path)
const policy = { bannedModels: ['forbidden-model'] }
const write = (p, x) => writeFileSync(p, JSON.stringify(x))
write(policyPath, policy)
const env = {
  BOTSTACK_MEMORY_DIR: memoryDir,
  BOTSTACK_WORKSPACE: workspace,
  BOTSTACK_POLICY_PATH: policyPath,
}
const mcp = join(bundle, 'src/mcp.ts')
const sync = join(bundle, 'sync.mjs')
const selection = {
  coordination: 8,
  publishing: 3,
  evidence: 2,
  verification: 4,
  writing: 3,
  research: 3,
}
function request(profile, ...calls) {
  const messages = [
    ['initialize', {}],
    ['tools/list', {}],
    ...calls.map(([name, args = {}]) => ['tools/call', { name, arguments: args }]),
  ]
  const input =
    messages
      .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', method, params, id }))
      .join('\n') + '\n'
  const r = spawnSync(process.execPath, [mcp, '--profile=' + profile], {
    cwd: root,
    env,
    input,
    encoding: 'utf8',
  })
  assert.equal(r.status, 0, r.stderr)
  const [init, list, ...rest] = r.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l).result)
  assert.equal(init.serverInfo.version, '0.2.0')
  return {
    names: list.tools.map((t) => t.name),
    answers: rest.map((r) => (r.isError ? 'denied' : JSON.parse(r.content[0].text))),
  }
}
test('runtime closure loads without a checkout, package dependencies or host CLI', async () => {
  for (const file of readdirSync(join(bundle, 'src'))) {
    const path = join(bundle, 'src', file)
    assert.doesNotMatch(readFileSync(path, 'utf8'), /\borca\b|node:sqlite|child_process/i)
    if (path !== mcp) await import(path)
  }
  assert.throws(() => build(bundle))
})
test('role manifests and dispatch enforce the same allowlists', () => {
  for (const [profile, n] of Object.entries(selection)) {
    const blind = profile === 'evidence' || profile === 'verification'
    const { names, answers } = request(
      profile,
      ['bot_fleet_ops'],
      ['project_context', { projectDir: workspace, intent: 'resume' }],
      ['policy_check', { text: 'forbidden-model' }],
    )
    assert.equal(names.length, n)
    assert.equal(names.includes('project_context'), !blind)
    assert.equal(answers[0], 'denied')
    if (blind) assert.equal(answers[1], 'denied')
    else assert.equal(answers[1].reason, 'unregistered')
    if (names.includes('policy_check')) assert.equal(answers[2].ok, false)
  }
})
test('no full, fallback or implicit environment', () => {
  for (const args of [
    [],
    ['--profile=full'],
    ['--profile=planning'],
    ['--planning-only'],
    ['--profile=writing', '--profile=verification'],
  ])
    assert.notEqual(spawnSync(process.execPath, [mcp, ...args], { env, input: '' }).status, 0)
  for (const name of Object.keys(env))
    assert.notEqual(
      spawnSync(process.execPath, [mcp, '--profile=writing'], {
        env: { ...env, [name]: '' },
        input: '',
      }).status,
      0,
    )
})
test('anonymous inbox excludes unrecognized fields, and reports missing, stale or invalid separately', () => {
  const file = join(memoryDir, 'kettu-inbox.json')
  const read = () => request('publishing', ['bot_ketchup']).answers[0]
  assert.deepEqual(read().missing, ['kettu-inbox:missing'])
  const item = { owner: 'anon', number: '1', status: 'waiting', at: Date.now() }
  const data = { at: Date.now(), needs: 1, pending: 1, items: [{ ...item, title: 'omit' }] }
  write(file, data)
  assert.deepEqual(read().items, [item])
  write(file, { ...data, at: Date.now() - 400000 })
  assert.deepEqual(read().missing, ['kettu-inbox:stale'])
  write(file, { ...data, items: [null] })
  assert.deepEqual(read().missing, ['kettu-inbox:invalid'])
})
test('sync rejects empty batches and preserves the last full summary', async (t) => {
  const summaryFile = join(memoryDir, 'last-autosync.json')
  const dry = spawnSync(process.execPath, [sync, '--dry-run', '--json'], { env })
  assert.equal(dry.status, 1)
  assert.equal(existsSync(summaryFile), false)
  const server = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify(
          req.method === 'GET' ? { total_documents: 1, failed_operations: 0 } : { success: true },
        ),
      )
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const { registerProject } = await import(join(bundle, 'src/memory-store.ts'))
  const keyFile = join(root, 'fake-identity')
  writeFileSync(keyFile, 'synthetic')
  const project = join(workspace, 'work')
  mkdirSync(project)
  writeFileSync(join(project, 'plan.md'), 'A synthetic planning note about the studio test.')
  const entry = registerProject(memoryDir, {
    workspacePath: project,
    label: 'work',
    approvedSources: ['plan.md'],
    endpoint: { mode: 'local', keyFile, baseUrl: 'http://127.0.0.1:' + server.address().port },
  })
  async function run(...args) {
    const child = spawn(process.execPath, [sync, '--json', ...args], { env })
    let out = '',
      err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    const [rc] = await once(child, 'close')
    assert.equal(rc, 0, err + out)
    return JSON.parse(out)
  }
  const trial = await run('--dry-run')
  assert.equal(trial.results[0].toRetain, 1)
  assert.equal(existsSync(summaryFile), false)
  const batch = await run()
  assert.equal(batch.totalRetained, 1)
  const before = readFileSync(summaryFile, 'utf8')
  for (const filter of [entry.projectId, project, 'work']) {
    const single = await run('--project', filter)
    assert.equal(single.totalUnchanged, 1)
    assert.equal(readFileSync(summaryFile, 'utf8'), before)
  }
  for (const args of [
    ['--project', 'unknown'],
    ['--project', ''],
    ['--project', 'work', '--project', 'other'],
    ['--project'],
    ['--all'],
  ]) {
    assert.equal(spawnSync(process.execPath, [sync, ...args], { env }).status, 1)
    assert.equal(readFileSync(summaryFile, 'utf8'), before)
  }
})
test('review stays blind with an explicit full request, and the new handoff targets a Kettu task', async () => {
  const plan = join(workspace, 'review-fixture', 'plan')
  mkdirSync(plan, { recursive: true })
  write(join(plan, 'STATE.json'), {
    rev: 2,
    policyHash: '1'.repeat(12),
    latestArtifacts: ['approved.mp4', 'src/private.ts'],
    nextAction: 'do not disclose',
  })
  const [review, override] = request(
    'verification',
    ['episode_read', { projectDir: 'review-fixture', view: 'full' }],
    ['policy_check', { text: 'forbidden-model', policy: {} }],
  ).answers
  assert.equal(review.view, 'blind')
  assert.deepEqual(review.state.latestArtifacts, ['approved.mp4'])
  assert.doesNotMatch(JSON.stringify(review), /do not disclose|private\.ts/)
  assert.equal(override, 'denied')
  const { delivery } = await import(join(bundle, 'src/delivery.ts'))
  const reply = delivery(
    {
      role: 'judge',
      revision: 2,
      state: 'review-fixture/plan/STATE.json',
      policyHash: '1'.repeat(12),
      change: 'Review export',
      scope: 'Final cut',
      locks: 'Timing',
      evidence: 'Frame report',
      stop: 'Evidence missing',
    },
    { hostLabel: 'Kettu' },
  )
  assert.match(reply.text, /original Kettu task/)
  assert.equal(reply.bytes, Buffer.byteLength(reply.text))
  assert.equal(reply.dispatched, false)
})

test('profile counters exclude arbitrary tool names and user content', async () => {
  const { activity } = await import(join(bundle, 'src/local.ts'))
  const old = activity(memoryDir).find((v) => v.profile === 'writing')
  request('writing', ['unrecognized_tool_name'], ['pstack_route', { goal: 'private synthetic job' }])
  const next = activity(memoryDir).find((v) => v.profile === 'writing')
  assert.equal(next.lists, (old?.lists ?? 0) + 1)
  assert.equal(next.calls, (old?.calls ?? 0) + 2)
  assert.equal(next.failures, (old?.failures ?? 0) + 1)
  const text = readdirSync(memoryDir)
    .filter((f) => f.endsWith('.log'))
    .map((f) => readFileSync(join(memoryDir, f), 'utf8'))
    .join('')
  assert.doesNotMatch(text, /unrecognized_tool_name|synthetic job/)
  assert.deepEqual(activity(memoryDir, Date.now() + 8 * 86400000), [])
})

test('approval, withdrawal and failed cleanup never revive or cross-link project memories', async () => {
  const store = await import(join(bundle, 'src/memory-store.ts'))
  const { projectContext } = await import(join(bundle, 'src/memory-context.ts'))
  const dir = join(root, 'decision-registry')
  mkdirSync(dir)
  const projects = ['one', 'two'].map((name) => {
    const path = join(workspace, name)
    mkdirSync(path)
    writeFileSync(join(path, 'rules.md'), 'Synthetic rule for ' + name)
    return store.registerProject(dir, {
      workspacePath: path,
      label: name,
      approvedSources: ['rules.md'],
    })
  })
  const hits = []
  const hs = {
    async retain(bank, items) {
      for (const i of items) hits.push({ document_id: i.document_id, text: i.content })
      return { ok: true }
    },
    async stats() {
      return { ok: true, failedOperations: 0 }
    },
    async recall() {
      return { ok: true, results: hits }
    },
    async deleteDocument() {
      return { deleted: false }
    },
  }
  const recall = async (p) =>
    (
      await projectContext({
        workspace,
        policy,
        profile: 'coordination',
        intent: 'resume',
        projectDir: p.workspacePath,
        memoryDir: dir,
        client: hs,
      })
    ).snippets.map((s) => s.documentId)
  for (const p of projects) {
    await store.applyProjectSync(dir, p.projectId, policy, hs)
    const pending = store.submitProposal(dir, {
      projectId: p.projectId,
      sourceRev: 0,
      authorRole: 'owner',
      decisionId: 'D-1',
      summary: 'Confirmed note for ' + p.label,
      evidenceRef: 'rules.md',
    })
    assert.equal((await recall(p)).length, 1)
    const approved = await store.approveProposal(dir, pending.proposalId, hs)
    assert.ok((await recall(p)).includes(approved.documentId))
  }
  const [a, b] = projects
  const manifest = store.loadManifest(dir)
  manifest.tombstones.decisions.push(a.projectId + ':D-1')
  store.saveManifest(dir, manifest)
  const only = await recall(a)
  assert.equal(only.length, 1)
  assert.equal((await recall(b)).length, 2)
  const withdrawn = await store.revokeMemory(dir, { kind: 'document', id: only[0] }, hs)
  assert.equal(withdrawn.pendingRemoteCleanup, 1)
  assert.deepEqual(await recall(a), [])
  assert.equal(store.planProjectSync(dir, a.projectId, policy).toRetain.length, 0)
  assert.equal((await recall(b)).length, 2)
})

test('legacy corrections require exact anchors, preserve owner quotes and stay consistent across readers', async () => {
  const { replayHistory } = await import(join(bundle, 'src/history.ts'))
  const { readEpisode } = await import(join(bundle, 'src/episode.ts'))
  const { canonical } = await import(join(bundle, 'src/policy.ts'))
  const { digest } = await import(join(bundle, 'src/local.ts'))
  const { buildSourceChunks, registerProject } = await import(join(bundle, 'src/memory-store.ts'))
  const { execFileSync } = await import('node:child_process')
  const rows = ['D01', 'D02', 'D01', 'D03', 'D04'].map((decisionId, i) => ({
    eventId: 'e' + (i + 1),
    rev: i + 1,
    kind: 'decision',
    decisionId,
    rawOwnerQuote: '原话 ' + i,
    derivedRule: 'rule' + i,
    supersedes: [[], ['D01'], [], [], ['D02,D03']][i],
  }))
  const ref = (e) => ({
    rev: e.rev,
    sha256: digest(
      canonical([e.rev, e.eventId, e.decisionId, e.supersedes, e.rawOwnerQuote, e.derivedRule]),
    ),
  })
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
  const python = execFileSync(
    'python3',
    [
      '-B',
      '-c',
      "import json,sys,runpy;print(json.dumps(runpy.run_path(sys.argv[1])['replay_history'](json.load(sys.stdin))))",
      join(import.meta.dirname, '../host/history.py'),
    ],
    { input: JSON.stringify(events) },
  )
  assert.deepEqual(replayHistory(events), JSON.parse(python))
  assert.equal(rows[2].decisionId, 'D01')
  const path = join(workspace, 'historical')
  mkdirSync(join(path, 'plan'), { recursive: true })
  const state = {
    rev: 6,
    policyHash: '1'.repeat(12),
    activeDecisions: [{ id: 'D04', rawOwnerQuote: '原话 4' }],
    revokedDecisionIds: ['D01', 'D01-r3', 'D02', 'D03'],
  }
  write(join(path, 'plan/STATE.json'), state)
  const log = (list) =>
    writeFileSync(
      join(path, 'plan/DECISIONS.md'),
      list.map((e) => '```json <!-- episode-event -->\n' + JSON.stringify(e) + '\n```\n').join('\n'),
    )
  log(events)
  assert.equal(readEpisode(path).consistent, true)
  const reg = registerProject(memoryDir, {
    workspacePath: path,
    label: 'historical',
    approvedSources: ['plan/DECISIONS.md'],
  })
  const chunks = buildSourceChunks(reg, policy).chunks
  assert.deepEqual(
    chunks.map((x) => x.decisionIds),
    [['D04']],
  )
  const bad = structuredClone(events)
  bad[2].rawOwnerQuote = 'changed'
  log(bad)
  assert.equal(readEpisode(path).consistent, false)
  assert.throws(() => buildSourceChunks(reg, policy))
  log(rows)
  write(join(path, 'plan/STATE.json'), { ...state, rev: 5 })
  assert.equal(readEpisode(path).consistent, false)
})
