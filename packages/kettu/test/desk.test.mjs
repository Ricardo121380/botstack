import assert from 'node:assert/strict'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  cpSync,
  rmSync,
  mkdirSync,
  copyFileSync,
} from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { loadPlugin } from '@kettuai/plugin-api/testing'
import { build } from '../runtime/build.mjs'
const root = mkdtempSync(join(import.meta.dirname, '.desk-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const pack = build(join(root, 'runtime'))
copyFileSync(new URL('../host/panel.mjs', import.meta.url), join(pack, 'panel.mjs'))
const policy = join(root, 'policy.json'),
  mem = join(root, 'memory')
const write = (path, obj) => writeFileSync(path, JSON.stringify(obj))
mkdirSync(mem)
write(policy, { bots: { Example: { role: 'writer', id: 'sample' } }, workers: {} })
write(join(root, 'routes.json'), { routes: {} })
write(join(mem, 'roles.json'), {
  example: { role: 'writer', profile: 'writing', skills: [] },
  judge: { role: 'judge', profile: 'verification', skills: [] },
})
write(join(mem, 'registry.json'), { schemaVersion: 1, projects: {} })
const env = { BOTSTACK_WORKSPACE: root, BOTSTACK_POLICY_PATH: policy, BOTSTACK_MEMORY_DIR: mem }
const { policyHash } = await import(join(pack, 'src/policy.ts'))
const hash = policyHash(JSON.parse(readFileSync(policy))).full
const plan = join(root, 'demo/projects/clip/v1/plan')
mkdirSync(plan, { recursive: true })
write(join(plan, 'STATE.json'), { rev: 0, policyHash: hash, activeDecisions: [], episode: 'Example' })
writeFileSync(join(plan, 'DECISIONS.md'), '')
function run(op, args = {}) {
  const result = spawnSync(process.execPath, [join(pack, 'panel.mjs')], {
    env,
    input: JSON.stringify({ op, args }),
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}
const id = run('dashboard').data.projects[0].id
const details = () => run('project', { id }).data
const update = (op, fields) => run(op, { id, stamp: details().stamp, confirmed: true, ...fields })
test('board rejects stale stamps, unconfirmed writes, invalid bindings and blind leaks', () => {
  const b = details()
  assert.equal(b.consistent, true)
  assert.equal(b.policyStale, false)
  assert.equal(
    run('register', { id, stamp: b.stamp, sources: b.candidates }).error,
    'CONFIRMATION_REQUIRED',
  )
  assert.equal(update('register', { sources: ['../outside.md'] }).error, 'INVALID_SOURCE')
  assert.equal(update('register', { sources: b.candidates }).ok, true)
  assert.equal(run('preview', { id, stamp: b.stamp }).error, 'STALE')
  assert.equal(update('sync', { planId: 'old' }).error, 'STALE')
  assert.equal(update('checkpoint', {}).data.expectedRev, 0)
  assert.equal(
    update('dispatch', { bot: 'example', text: 'Draft the alternative', bindings: ['botstack_full'] })
      .error,
    'BINDING_UNVERIFIED',
  )
  assert.equal(
    update('dispatch', {
      bot: 'example',
      text: 'Draft the alternative',
      bindings: ['botstack_writing'],
    }).ok,
    true,
  )
  assert.equal(
    update('dispatch', {
      bot: 'judge',
      text: 'review src/example.tsx',
      bindings: ['botstack_verification'],
    }).error,
    'BLIND_ISOLATED',
  )
})
test('panel enforces project scope, pending lifecycle and pause', () => {
  const v = update('propose', { summary: 'Synthetic note', evidenceRef: 'test.md' })
  assert.equal(v.ok, true)
  assert.equal(update('reject', { proposalId: v.data.proposalId }).ok, true)
  assert.equal(update('approve', { proposalId: v.data.proposalId }).ok, false)
  assert.equal(update('revoke', { documentId: 'other' }).error, 'INVALID_TARGET')
  assert.equal(update('pause', {}).data.status, 'paused')
  assert.equal(update('resume', {}).data.status, 'active')
  assert.equal(run('project', { id: '../../other' }).error, 'UNKNOWN_PROJECT')
})
test('real bridge data in fake Kettu is frame-scoped and excludes unrelated roles', async () => {
  const folder = join(root, 'plugin')
  const src = join(import.meta.dirname, '..')
  cpSync(join(src, 'sh.kettu'), join(folder, 'sh.kettu'), { recursive: true })
  copyFileSync(join(src, 'plugin.json'), join(folder, 'plugin.json'))
  const file = join(folder, 'sh.kettu/main.js')
  const site = { project: root, ids: ['example'], jobs: [{ id: 'r1', bot: 'example', check: 'bgm' }] }
  writeFileSync(
    file,
    readFileSync(file, 'utf8').replace(/\/\* LOCAL_SITE \*\/.*/m, JSON.stringify(site)),
  )
  const h = loadPlugin(folder, {
    workspace: {
      bots: [
        {
          id: 'example',
          name: 'Example',
          sessionId: 'team',
          state: 'idle',
          working: 0,
          needsUser: 0,
        },
        { id: 'other', name: 'Unrelated' },
      ],
      routines: [{ id: 'r1', name: 'Sample', projectKey: 'p', state: 'off', botId: 'example' }],
      mcpServers: [{ name: 'botstack_writing', enabled: true }],
      workflows: [
        {
          id: 'w1',
          source: 'plugin',
          name: 'BotStack · sample',
          approval: 'approved',
          usable: true,
          enabled: true,
        },
        {
          id: 'w2',
          source: 'user',
          name: 'BotStack · sample',
          approval: 'approved',
          usable: true,
          enabled: true,
        },
      ],
    },
    toolsCall: ({ name }) =>
      name === 'get_bot'
        ? { data: { bot: { id: 'example', ownTools: [{ kind: 'mcp', name: 'botstack_writing' }] } } }
        : name === 'handoff_to_bot'
          ? { data: { requestId: 'synthetic', botSessionId: 'mock-session' } }
          : { failed: true },
    processRun: ({ input }) => {
      const { op, args } = JSON.parse(input)
      return { stdout: JSON.stringify(run(op, args)) }
    },
  })
  const send = async (op, args = {}) => {
    await h.emit('ui.message', { frame: 'f', view: 'desk', message: { id: '1', op, args } })
    assert.equal(h.posted.at(-1)?.frame, 'f')
    return h.posted.at(-1).message
  }
  const data = await send('dashboard')
  assert.equal(data.ok, true, JSON.stringify(data))
  assert.equal(data.data.bots.length, 1)
  assert.equal(data.data.bots[0].issues.length, 0)
  assert.equal((await send('dispatch', { bot: 'example' })).error, 'CONFIRMATION_REQUIRED')
  assert.equal((await send('session', { session: 'other' })).ok, false)
  assert.equal((await send('inbox')).ok, false)
  assert.equal((await send('project', { id })).data.state.rev, 0)
  assert.equal((await send('workflow', { workflow: 'w1' })).ok, true)
  assert.equal((await send('workflow', { workflow: 'w2' })).ok, false)
  for (const key of ['unrelated', 'team']) {
    await h.emit('session.turnEnded', {
      session: { id: key, origin: 'bot_main' },
      usage: { peakContextTokens: 350001 },
    })
  }
  const measured = (await send('dashboard')).data.context
  assert.deepEqual(
    measured.map((r) => [r.id, r.action]),
    [['team', 'handoff']],
  )
  const sent = await send('dispatch', {
    bot: 'example',
    confirmed: true,
    id,
    stamp: details().stamp,
    text: 'Private synthetic assignment',
  })
  assert.equal(sent.data?.submitted, true, JSON.stringify(sent))
  const history = (await send('dashboard')).data.handoffs
  assert.equal(history[0].requestId, 'synthetic')
  assert.doesNotMatch(JSON.stringify(history), /Private synthetic assignment/)
})
