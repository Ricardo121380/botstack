import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as worker from './worker'
import { audit, compare, diagnose, route, sharpen, verify } from '@botstack/core/core'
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
  const w = await mountWorker(worker, {
    host: mockHost({ settings: { strict: true, loopLimit: 2 } }),
  })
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

test('worker confirms policy settings, generates contracts and scopes test protection', async () => {
  const host = mockHost({ settings: { contract: false, protectVerification: true } })
  const w = await mountWorker(worker, { host })
  try {
    const p = await w.request('preview', { kind: 'policy', target: 'contract', value: 'true' })
    assert.equal(host.data().settings.contract, false)
    await w.request('confirm', { ticket: p.ticket })
    assert.equal((await w.request('policy')).contract, true)
    const event = {
      agent: 'claude',
      terminalId: 'validation',
      inputKind: 'orchestration' as const,
      prompt: '仅验证加载变慢',
    }
    const d = await w.hooks.fire('agent.prompt.before', event)
    assert.ok(d.kind === 'continue' && d.event.prompt.includes('perf-issue'))
    const edit = {
      agent: 'claude',
      terminalId: 'validation',
      workspaceId: null,
      tool: 'Edit',
      input: { file_path: 'tests/api.ts' },
    }
    assert.equal((await w.hooks.fire('agent.tool.before', edit)).kind, 'deny')
    assert.equal(
      (await w.hooks.fire('agent.tool.before', { ...edit, terminalId: 'development' })).kind,
      'continue',
    )
    await w.hooks.fire('agent.prompt.before', { ...event, prompt: 'Implement the change' })
    assert.equal((await w.hooks.fire('agent.tool.before', edit)).kind, 'continue')
    const plan = await w.request('workflow', { goal: '只读查证最新机制' })
    assert.equal(plan.plan.scope, 'read-only')
    assert.equal((await w.request('evidence', { map: [] })).verdict, 'unverified')
    const team = await w.request('team', {
      goal: 'compare',
      shards: [{ id: 'one', task: 'Inspect', scope: 'src', readOnly: true }],
    })
    assert.equal(team.dispatched, false)
    assert.deepEqual(w.refusals, [])
  } finally {
    await w.deactivate()
  }
})

test('worker refuses invalid history window and premature performance rejection', async () => {
  const w = await mountWorker(worker, { host: mockHost({}) })
  try {
    const series = {
      device: 'demo',
      endpoint: 'interactive',
      statistic: 'p95' as const,
      unit: 'ms' as const,
      mode: 'cold' as const,
      samples: Array(50).fill(2500),
    }
    const r = await w.request('benchmark', {
      attempts: 50,
      reductionPct: 20,
      baseline: series,
      candidate: { ...series, samples: Array(20).fill(2100) },
    })
    assert.equal(r.verdict, 'unverified')
    assert.equal(r.remaining, 30)
    let refused = false
    try {
      await w.request('adoption', { days: 4 as 7 })
    } catch {
      refused = true
    }
    assert.ok(refused)
  } finally {
    await w.deactivate()
  }
})

test('lean preview matches enabled hooks, leaves personal prompts alone and honors guard precedence', async () => {
  const host = mockHost({ settings: { contract: true, blockedText: 'deny-phrase' } })
  const w = await mountWorker(worker, { host })
  try {
    const goal = '仅分析以下字段迁移方案'
    const preview = await w.request('brief', { goal })
    assert.equal(preview.mode, 'lean')
    assert.ok(preview.bytes < preview.standardBytes)
    const e = {
      agent: 'claude',
      terminalId: 'budget-demo',
      inputKind: 'launch' as const,
      prompt: goal,
    }
    const before = await w.hooks.fire('agent.prompt.before', e)
    assert.ok(before.kind === 'continue' && before.event.prompt !== preview.header + goal)
    const p = await w.request('preview', { kind: 'policy', target: 'leanAdvice', value: 'true' })
    assert.equal((await w.request('policy')).leanAdvice, false)
    await w.request('confirm', { ticket: p.ticket })
    const enabled = await w.hooks.fire('agent.prompt.before', e)
    assert.ok(enabled.kind === 'continue' && enabled.event.prompt === preview.header + goal)
    const own = await w.hooks.fire('agent.prompt.before', { ...e, inputKind: 'driving' })
    assert.ok(own.kind === 'continue' && own.event.prompt === goal)
    assert.equal(
      (await w.hooks.fire('agent.prompt.before', { ...e, prompt: goal + ' deny-phrase' })).kind,
      'deny',
    )
  } finally {
    await w.deactivate()
  }
})
test('strict policy guards automatic effort flags and prefixes clean prompts once', async () => {
  const w = await mountWorker(worker, {
    host: mockHost({ settings: { strict: true, versionPointer: true } }),
  })
  try {
    const p = {
      agent: 'codex',
      terminalId: 'fixture',
      inputKind: 'launch' as const,
      prompt: '--effort ultra, ban max',
    }
    assert.equal((await w.hooks.fire('agent.prompt.before', p)).kind, 'deny')
    const d = await w.hooks.fire('agent.prompt.before', { ...p, prompt: 'Review chapter' })
    assert.ok(
      d.kind === 'continue' &&
        /^\[botstack policy=[a-f0-9]{12}\]\nReview chapter$/.test(d.event.prompt),
    )
  } finally {
    await w.deactivate()
  }
})

test('production requests return role, coverage gaps and timing without dispatch', async () => {
  const w = await mountWorker(worker, { host: mockHost({ settings: { contract: true } }) })
  try {
    const v = await w.request('workflow', { goal: 'Review the final cut' })
    assert.equal(v.plan.desk, 'judge')
    const limits = { variants: 1, lines: 1, beats: 1, forbidden: [] }
    const plan = await w.request('returnRequest', { kind: 'copy', limits })
    assert.ok(plan.text.includes('variants'))
    assert.equal(plan.dispatched, false)
    const bad = await w.request('checkReturn', { kind: 'copy', limits, reply: { variants: [] } })
    assert.equal(bad.verdict, 'blocked')
    const ok = await w.request('checkReturn', {
      kind: 'copy',
      limits,
      reply: { variants: [{ lines: ['Yes.'], beats: ['Nod.'], cue: 'Smile.' }] },
    })
    assert.equal(ok.verdict, 'ready-for-review')
    assert.equal(ok.approved, false)
    const p = await w.request('draftDelivery', {
      role: 'writer',
      state: 'demo/plan/STATE.json',
      policyHash: 'd'.repeat(12),
      revision: 1,
      change: 'Draft two lines',
      scope: 'Read only',
      locks: 'Credits',
      evidence: 'Alternate readings',
      stop: 'Meaning changes',
    })
    assert.equal(p.action, 'inline')
    assert.equal(p.bound, false)
    assert.equal(p.dispatched, false)
    const x = await w.request('retime', {
      fps: 25,
      anchors: [100, 130],
      edits: [{ frame: 101, delta: 3 }],
    })
    assert.equal(x.anchors[1].target, 133)
    const y = await w.request('screenExport', {
      author: 'creator',
      reviewer: 'judge',
      blind: true,
      required: ['sync'],
      revision: 1,
      probes: [],
      artifact: 'a'.repeat(64),
    })
    assert.equal(y.verdict, 'unverified')
    const choice = {
      owner: 'editor',
      project: 'draft',
      gate: 'story',
      revision: 5,
      kind: 'approval' as const,
      question: 'Ready?',
      recommendation: 'Hold',
    }
    assert.equal((await w.request('batchDecisions', { choices: [choice, choice] })).length, 2)
    const event = await w.hooks.fire('agent.prompt.before', {
      agent: 'codex',
      prompt: '只读检查声画对齐',
      terminalId: 'fixture',
      inputKind: 'orchestration',
    })
    assert.ok(
      event.kind === 'continue' &&
        event.event.prompt.includes('sound-sync') &&
        event.event.prompt.endsWith('只读检查声画对齐'),
    )
    assert.deepEqual(w.refusals, [])
  } finally {
    await w.deactivate()
  }
})

test('handoffGuard warns on oversized launch prompts and inline CLI dispatches in worker hooks without truncation', async () => {
  const big = 'y'.repeat(1700) + '\nNEVER drop acceptance criteria.'
  const wWarn = await mountWorker(worker, {
    host: mockHost({ settings: { handoffGuard: true, strict: false, contract: true } }),
  })
  try {
    const launchRes = await wWarn.hooks.fire('agent.prompt.before', {
      agent: 'codex',
      terminalId: 'launch-warn',
      inputKind: 'launch',
      prompt: big,
    })
    assert.ok(launchRes.kind === 'continue' && launchRes.event.prompt.endsWith(big))
    const toolRes = await wWarn.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'launch-warn',
      workspaceId: null,
      tool: 'Bash',
      input: { command: `orca orchestration send --to bot:abc --type handoff --body '${big}'` },
    })
    assert.equal(toolRes.kind, 'continue')
    const board = await wWarn.request('fleet')
    assert.equal(board.stats.oversizedHandoffs, 2)
    assert.equal(board.stats.oversizedLaunches, 1)
    assert.ok(Number(board.stats.warnings) >= 2)
  } finally {
    await wWarn.deactivate()
  }

  const wStrict = await mountWorker(worker, {
    host: mockHost({ settings: { handoffGuard: true, strict: true } }),
  })
  try {
    const deniedLaunch = await wStrict.hooks.fire('agent.prompt.before', {
      agent: 'codex',
      terminalId: 'launch-strict',
      inputKind: 'launch',
      prompt: big,
    })
    assert.equal(deniedLaunch.kind, 'deny')
    const deniedTool = await wStrict.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'launch-strict',
      workspaceId: null,
      tool: 'Bash',
      input: { command: `orca agent launch --agent codex --prompt '${big}'` },
    })
    assert.equal(deniedTool.kind, 'deny')
    const drivingOk = await wStrict.hooks.fire('agent.prompt.before', {
      agent: 'codex',
      terminalId: 'launch-strict',
      inputKind: 'driving',
      prompt: big,
    })
    assert.equal(drivingOk.kind, 'continue')
  } finally {
    await wStrict.deactivate()
  }
})

test('mediaGuard and task-create spec guard fire in worker agent.tool.before hook', async () => {
  const big = 'z'.repeat(1700)
  const wWarn = await mountWorker(worker, {
    host: mockHost({ settings: { handoffGuard: true, mediaGuard: true, strict: false } }),
  })
  try {
    const r1 = await wWarn.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'media-warn',
      workspaceId: null,
      tool: 'read_file',
      input: { Path: '/tmp/review_shot.png' },
    })
    assert.equal(r1.kind, 'continue')
    const r2 = await wWarn.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'media-warn',
      workspaceId: null,
      tool: 'Bash',
      input: { command: `orca orchestration task-create --title Demo --spec '${big}'` },
    })
    assert.equal(r2.kind, 'continue')
    const board = await wWarn.request('fleet')
    assert.equal(board.stats.mediaWarnings, 1)
    assert.equal(board.stats.oversizedHandoffs, 1)
  } finally {
    await wWarn.deactivate()
  }

  const wStrict = await mountWorker(worker, {
    host: mockHost({ settings: { handoffGuard: true, mediaGuard: true, strict: true } }),
  })
  try {
    const deniedPng = await wStrict.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'media-strict',
      workspaceId: null,
      tool: 'read_file',
      input: { Path: '/tmp/review_shot.png' },
    })
    assert.equal(deniedPng.kind, 'deny')
    const deniedSpec = await wStrict.hooks.fire('agent.tool.before', {
      agent: 'claude',
      terminalId: 'media-strict',
      workspaceId: null,
      tool: 'Bash',
      input: { command: `orca orchestration task-create --title Demo --spec '${big}'` },
    })
    assert.equal(deniedSpec.kind, 'deny')
  } finally {
    await wStrict.deactivate()
  }
})
