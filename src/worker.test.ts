import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as worker from './worker'
import { audit, compare, diagnose, route, sharpen, verify } from './core'
import { defaults, monitor } from './guards'
test('real worker chain allows clean saves, blocks leak, protects tests and passes normal reads', async () => {
  const w = await mountWorker(worker, {
    host: mockHost({
      settings: {
        contract: true,
        protectTests: true,
        launchTrace: true,
        blockedText: 'blocked fixture',
      },
    }),
  })
  try {
    const save = { workspaceId: null, path: 'SOUL.md', text: 'Simple guidance' }
    assert.equal((await w.hooks.fire('editor.save.before', save)).kind, 'continue')
    assert.equal(
      (await w.hooks.fire('editor.save.before', { ...save, text: 'token=' + 'x'.repeat(24) })).kind,
      'deny',
    )
    const t = {
      agent: 'claude',
      workspaceId: null,
      tool: 'Edit',
      input: { file_path: 'tests/sample.ts' },
    }
    assert.equal((await w.hooks.fire('agent.tool.before', t)).kind, 'deny')
    assert.equal((await w.hooks.fire('agent.tool.before', { ...t, tool: 'Read' })).kind, 'continue')
    assert.equal((await w.hooks.fire('agent.tool.after', t)).kind, 'continue')
    const p = { agent: 'codex', terminalId: 'demo', inputKind: 'launch' as const, prompt: 'Ship' }
    const d = await w.hooks.fire('agent.prompt.before', p)
    assert.ok(d.kind === 'continue' && d.event.prompt.startsWith('[BotStack]'))
    assert.equal(
      (await w.hooks.fire('agent.prompt.before', { ...p, prompt: 'blocked fixture' })).kind,
      'deny',
    )
    const launch = await w.hooks.fire('agent.launch.before', {
      agent: 'codex',
      command: 'codex',
      workspaceId: null,
      workspaceKind: null,
      env: {},
    })
    assert.ok(launch.kind === 'continue' && launch.event.env.BOTSTACK_TRACE)
    assert.deepEqual(w.refusals, [])
  } finally {
    await w.deactivate()
  }
})
test('core tools require evidence and avoid self judging', () => {
  assert.equal(route('fix bug').playbook, 'bug-fix')
  assert.equal(sharpen('improve latency').executed, false)
  assert.equal(verify([]).complete, false)
  assert.equal(compare('claude-opus', 'fable'), 'same family')
  assert.equal(audit([{ name: 'x', text: '必须检查文件\n禁止检查文件' }]).counts.conflict, 1)
  assert.equal(
    diagnose({ id: '1', name: 'CI check', enabled: true, on: [{}] }, {}, false).schedule,
    false,
  )
  const m = monitor()
  const event = { agent: 'codex', workspaceId: null, tool: 'Read', input: {} }
  for (let i = 0; i < 5; i++) m.before(event, defaults)
  assert.equal(m.stats.loops, 1)
})

test('strict policy refuses repeat, observe-only input never blocks', async () => {
  const w = await mountWorker(worker, { host: mockHost({ settings: { strict: true, loopLimit: 2 } }) })
  try {
    const t = { agent: 'claude', workspaceId: null, terminalId: 'fake', tool: 'Read', input: {} }
    assert.equal((await w.hooks.fire('agent.tool.before', t)).kind, 'continue')
    assert.equal((await w.hooks.fire('agent.tool.before', t)).kind, 'deny')
    assert.equal(
      (
        await w.hooks.fire('agent.tool.before', {
          ...t,
          agent: 'codex',
          tool: 'Bash',
          input: { command: 'git reset --hard' },
        })
      ).kind,
      'continue',
    )
  } finally {
    await w.deactivate()
  }
})
