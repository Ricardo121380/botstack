import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import {
  demo,
  empty,
  sampleUsage,
  sampleFlow,
  sampleQuality,
  sampleBudget,
  sampleSetup,
} from './fixtures'
import { residentAudit } from '@botstack/core/resident'
import { audit } from '@botstack/core/core'
import { fields } from '@botstack/core/handoff'
import { checkReturn, returnRequest } from '@botstack/core/review'
test('Setup presents verified registrations separately from calls and excludes remote bots', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: { fleet: demo(), adoption: sampleUsage(), readiness: sampleSetup() },
    }),
  })
  try {
    await view.press({ text: 'Adoption' })
    await view.press({ text: 'Setup' })
    assert.ok(view.find({ text: /2 of 3 with a matching MCP/ }))
    assert.ok(view.find({ text: /Review local differences/ }))
    assert.ok(view.find({ text: /MCP · research · 3 tools/ }))
    assert.equal(view.find({ text: 'Delta' }), null)
    assert.equal(view.find({ text: /completed · 1 failed/ }), null)
    await view.press({ text: 'Usage' })
    assert.ok(view.find({ text: 'Tool activity' }))
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('Manage chooses limited MCP scope and requires a separate confirmation', async () => {
  const board = demo()
  board.fleet[0].prose = {
    ...audit([]),
    resident: residentAudit([]),
    backups: 0,
    skills: 0,
    skipped: 0,
  }
  let writes = 0
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: board,
        preview: (a) => {
          assert.deepEqual(a, { kind: 'attach', target: '0', value: 'publishing' })
          return { ticket: 't', diff: 'Scoped registration' }
        },
        confirm: () => {
          writes++
          return { message: 'ok' }
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Manage' })
    assert.ok(view.find({ text: /verify_empirically · policy_check/ }))
    await view.select({ label: 'MCP profile' }, 'publishing')
    assert.ok(view.find({ text: /Includes local inbox/ }))
    await view.press({ text: 'Preview MCP' })
    assert.ok(view.find({ text: 'Review change' }))
    await view.press({ text: 'Cancel' })
    assert.equal(writes, 0)
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('handoff starts blank, stays local and clears on demand', async () => {
  const view = await mount(panel, {
    host: mockHost({ requests: { fleet: demo(), adoption: sampleUsage() } }),
  })
  try {
    await view.press({ text: 'Adoption' })
    await view.press({ text: 'Draft handoff' })
    await view.press({ text: 'Preview handoff' })
    assert.ok(view.find({ text: /Complete all five fields/ }))
    for (const [key, label] of Object.entries(fields)) await view.type({ label }, 'Sample ' + key)
    await view.press({ text: 'Preview handoff' })
    const note = view.find({ type: 'CodeView' })
    assert.ok(String(note?.props.code).includes('Sample proof'))
    await view.press({ text: 'Clear draft' })
    assert.equal(view.find({ type: 'CodeView' }), null)
    assert.equal(view.find({ label: fields.goal })?.props.value, '')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('filters decisions and switches to fleet', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { fleet: demo() } }) })
  assert.ok(view.find({ text: 'Approve the release candidate' }))
  await view.type({ label: 'Filter' }, 'Beacon')
  assert.ok(view.find({ text: 'Choose a retry budget' }))
  assert.equal(view.find({ text: 'Approve the release candidate' }), null)
  await view.press({ text: 'Fleet' })
  assert.ok(view.find({ text: 'Delta' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
test('unavailable store is distinct from zero decisions', async () => {
  const view = await mount(panel, {
    host: mockHost({ requests: { fleet: { ...empty(), needs: null, missing: ['bot-items'] } } }),
  })
  assert.ok(view.find({ text: /Item store unavailable/ }))
  await view.unmount()
})
test('offer cancellation never dispatches confirm', async () => {
  let calls = 0
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: empty(),
        preview: { ticket: 'sample', diff: 'offer only' },
        confirm: () => {
          calls++
          return { message: 'done' }
        },
      },
    }),
  })
  await view.press({ text: 'Manage' })
  await view.press({ text: 'samwise' })
  await view.press({ text: 'Cancel' })
  assert.equal(calls, 0)
  await view.press({ text: 'verifier' })
  await view.press({ text: 'Confirm' })
  assert.equal(calls, 1)
  await view.unmount()
})

test('empty routing state and health actions do not fabricate approval', async () => {
  const view = await mount(panel, {
    host: mockHost({ requests: { fleet: demo(), health: { text: 'Preview only' } } }),
  })
  await view.press({ text: 'Routines' })
  assert.ok(view.find({ text: /Nothing to show/ }))
  await view.press({ text: 'Manage' })
  await view.press({ text: 'Inspect hooks, MCP and cleanup' })
  assert.ok(view.find({ text: 'Dismiss' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('Plan routes a bilingual goal and rejects malformed evidence', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { fleet: demo() } }) })
  try {
    await view.press({ text: 'Plan' })
    await view.type({ label: 'Goal' }, '修复崩溃')
    assert.ok(view.find({ text: 'bug-fix' }))
    await view.select({ label: 'Playbook' }, 'research')
    assert.ok(view.find({ text: 'research' }))
    await view.press({ text: 'Evidence' })
    await view.type({ label: 'Request JSON' }, 'broken')
    await view.press({ text: 'Check evidence' })
    assert.ok(view.find({ text: /Enter valid JSON/ }))
    await view.press({ text: 'Team' })
    assert.ok(view.find({ text: 'Plan and review' }))
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('Adoption separates observed usage, partial coverage, tools and blind history', async () => {
  let opened = 0
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        adoption: sampleUsage(),
        quality: sampleQuality(),
        openContextChat: () => {
          opened++
          return { opened: true }
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Adoption' })
    assert.ok(view.find({ text: /2 of 3 reporting bots/ }))
    assert.ok(view.find({ text: 'Partial' }))
    assert.ok(view.find({ text: /Reported context/ }))
    assert.ok(view.find({ text: /4 of 5 open chats measured/ }))
    assert.ok(view.find({ text: /1 handoff · 1 prepare/ }))
    assert.ok(view.find({ text: /pressure unknown/ }))
    assert.equal(opened, 0)
    await view.toggle({ type: 'Collapsible', label: 'Review open chats' })
    const buttons = view.findAll({ text: 'Open chat' })
    assert.equal(buttons.length, 2)
    await view.press(buttons[0])
    assert.equal(opened, 1)
    await view.type({ label: 'Find activity' }, 'check_benchmark')
    assert.ok(view.find({ text: 'Atlas' }))
    assert.equal(view.find({ text: 'Beacon' }), null)
    assert.equal(view.find({ text: /Reported context/ }), null)
    await view.press({ text: 'Quality' })
    assert.ok(view.find({ text: 'Blind review' }))
    assert.ok(view.find({ text: /Token cost exceeds budget/ }))
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('Unavailable journal never displays zero as a successful measurement', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: { fleet: demo(), adoption: { ...sampleUsage(), offline: true, rows: [] } },
    }),
  })
  try {
    await view.press({ text: 'Adoption' })
    assert.ok(view.find({ text: /Session store unavailable/ }))
    assert.ok(view.find({ text: 'Retry' }))
    assert.equal(view.find({ text: /reporting bots used/ }), null)
  } finally {
    await view.unmount()
  }
})
test('p95 example is explicit and malformed JSON is rejected without a call', async () => {
  const v = await mount(panel, { host: mockHost({ requests: { fleet: demo() } }) })
  try {
    await v.press({ text: 'Plan' })
    await v.press({ text: 'p95' })
    await v.press({ text: 'Use a partial run' })
    await v.type({ label: 'Request JSON' }, 'bad')
    await v.press({ text: 'Compare p95' })
    assert.ok(v.find({ text: /Enter valid JSON/ }))
  } finally {
    await v.unmount()
  }
})

test('Budget separates a blinded result from measured files and context estimates', async () => {
  const v = await mount(panel, {
    host: mockHost({
      requests: { fleet: demo(), adoption: sampleUsage(), budget: sampleBudget() },
    }),
  })
  try {
    await v.press({ text: 'Adoption' })
    assert.ok(v.find({ text: /Estimated input context/ }))
    await v.press({ text: 'Budget' })
    assert.ok(v.find({ text: 'Token budget' }))
    assert.ok(v.find({ text: /46.1% fewer tokens/ }))
    assert.ok(v.find({ text: 'Single-task regression' }))
    assert.ok(v.find({ text: 'Local prose' }))
    assert.deepEqual(v.errors, [])
  } finally {
    await v.unmount()
  }
})
test('Budget never reports savings with no trustworthy receipt', async () => {
  const v = await mount(panel, {
    host: mockHost({
      requests: { fleet: demo(), adoption: sampleUsage(), budget: { ignored: 1, latest: null } },
    }),
  })
  try {
    await v.press({ text: 'Adoption' })
    await v.press({ text: 'Budget' })
    assert.ok(v.find({ text: /invalid receipts skipped/ }))
    assert.ok(v.find({ text: /No budget trial recorded/ }))
    assert.equal(v.find({ text: /tokens vs full/ }), null)
    assert.deepEqual(v.errors, [])
  } finally {
    await v.unmount()
  }
})
test('Plan only computes lean preview on explicit request', async () => {
  let calls = 0
  const v = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        brief: () => {
          calls++
          return { mode: 'lean', header: 'Read only. ', bytes: 11, standardBytes: 261 }
        },
      },
    }),
  })
  try {
    await v.press({ text: 'Plan' })
    await v.type({ label: 'Goal' }, 'Analysis only. Compare these records.')
    assert.equal(calls, 0)
    await v.press({ text: 'Preview lean advice' })
    assert.equal(calls, 1)
    assert.deepEqual(v.errors, [])
  } finally {
    await v.unmount()
  }
})
test('Fleet reports memory conflicts and Plan previews one verified episode', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        episodeBrief: ({ id }) => {
          assert.equal(id, 'sample')
          return { text: 'plan/STATE.json · rev 3' }
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Fleet' })
    assert.ok(view.find({ text: /MEMORY.md 1 conflicts/ }))
    await view.press({ text: 'Plan' })
    await view.toggle({ type: 'Collapsible', label: 'Episode blackboards · 1' })
    await view.press({ text: 'Preview episode handoff' })
    assert.ok(String(view.find({ type: 'CodeView' })?.props.code).includes('plan/STATE.json'))
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('front desk keeps specialist decisions and reveals folded work in searches', async () => {
  const fleet = demo()
  fleet.inbox[1].owner = '2'
  fleet.inbox[3].owner = '2'
  const visits: unknown[] = []
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet,
        open: (r) => {
          visits.push(r)
          return { opened: true }
        },
      },
    }),
  })
  try {
    assert.ok(view.find({ text: 'Front desk' }))
    assert.deepEqual(visits, [])
    await view.press({ type: 'Button', text: 'Atlas' })
    assert.deepEqual(visits, [{ kind: 'desk', id: '0' }])
    assert.equal(view.find({ type: 'Button', text: 'Cedar' }), null)
    assert.ok(view.find({ text: 'Choose a retry budget' }))
    assert.ok(view.find({ text: 'Design review' }))
    assert.equal(view.find({ text: 'Rebuild the search index' }), null)
    await view.press({ text: 'Show 1 more' })
    assert.ok(view.find({ text: 'Rebuild the search index' }))
    await view.press({ text: 'Focus' })
    await view.type({ label: 'Filter' }, 'search index')
    assert.ok(view.find({ text: 'Rebuild the search index' }))
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('flow panel labels missing receipts without hiding replies', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        adoption: sampleUsage(),
        flow: sampleFlow(),
        runCosts: {
          runs: 5,
          known: 0,
          costed: 0,
          estimatedUsd: 0,
          tokens: 0,
          cacheRead: 0,
          skipped: 4,
          failed: 1,
          partial: true,
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Adoption' })
    await view.press({ text: 'Flow' })
    assert.ok(view.find({ text: /7 owner replies/ }))
    assert.ok(view.find({ text: /14 recorded questions · 3 multi-question asks/ }))
    await view.toggle({ type: 'Collapsible', label: 'Activity by bot' })
    assert.ok(view.find({ text: /1 unanswered · 0 over/ }))
    await view.press({ text: 'Read runs' })
    assert.ok(view.find({ text: /Token count unknown/ }))
    assert.ok(view.find({ text: /Cost unknown/ }))
    assert.equal(view.find({ text: /\$0\.0000/ }), null)
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('retiming and short handoffs remain preview actions', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        draftDelivery: () => ({
          lane: 'front',
          approved: false,
          dispatched: false,
          role: 'coordinator',
          bytes: 20,
          action: 'inline',
          text: 'Read the fixed line.',
          bound: false,
          executed: false,
        }),
        returnRequest,
        checkReturn,
        draftReport: () => ({
          text: 'Evidence observations 0',
          verdict: 'blocked',
          bytes: 23,
          wakeMode: 'reply' as const,
          wakeRequired: true,
          approved: false,
          executed: false,
          dispatched: false,
        }),
        batchDecisions: () => [
          {
            owner: 'reviewer',
            kind: 'approval' as const,
            project: 'sample',
            gate: 'export',
            revision: 2,
            choices: [{ question: 'Send?', recommendation: 'Hold' }],
            duplicatesMerged: 0,
            approved: false,
          },
        ],
        screenExport: () => ({
          consistent: false,
          executed: false,
          verdict: 'unverified',
          missing: ['timing'],
          problems: [],
          approved: false,
        }),
        checkMedia: () => ({
          executed: false,
          verdict: 'blocked',
          samples: 0,
          problems: ['Insufficient or impossible sample count'],
          approved: false,
        }),
        retime: () => ({
          anchors: [{ frame: 30, delta: 5, milliseconds: 200, target: 35, deleted: false }],
          observations: 0,
          approved: false,
        }),
      },
    }),
  })
  try {
    await view.press({ text: 'Plan' })
    await view.press({ text: 'Timing' })
    await view.press({ text: 'Load example' })
    await view.press({ text: 'Check Timing' })
    assert.ok(String(view.find({ type: 'CodeView' })?.props.code).includes('35'))
    await view.press({ text: 'Delta' })
    assert.equal(view.find({ type: 'CodeView' }), null)
    assert.equal(view.find({ label: 'Request JSON' })?.props.value, '')
    for (const [name, status] of [
      ['Delta', 'Unverified draft'],
      ['Choices', 'Separate approval required'],
      ['Report', 'Evidence observations 0'],
      ['Screening', 'Missing probe · timing'],
      ['Media', 'blocked · 0 frames sampled'],
    ]) {
      if (name !== 'Delta') await view.press({ text: name })
      await view.press({ text: 'Load example' })
      await view.press({ text: 'Check ' + name })
      assert.ok(String(view.find({ type: 'CodeView' })?.props.code).includes(status))
      if (name === 'Report') {
        for (const [label, token, expected] of [
          ['Copy limits', 'variants', 'ready-for-review'],
          ['Release brief', 'approver', 'Missing rights evidence'],
        ]) {
          await view.press({ text: label })
          assert.equal(view.find({ type: 'CodeView' }), null)
          await view.press({ text: 'Draft instructions' })
          assert.ok(String(view.find({ type: 'CodeView' })?.props.code).includes(token))
          assert.equal(view.find({ label: 'Bot reply JSON' })?.props.value, '')
          await view.press({ text: 'Try example' })
          await view.press({ text: 'Check Report' })
          const code = String(view.find({ type: 'CodeView' })?.props.code)
          assert.ok(code.includes(expected))
          assert.ok(code.includes('No approval granted'))
          if (label === 'Copy limits') {
            await view.type({ label: 'Forbidden phrases' }, 'nearly')
            assert.equal(view.find({ type: 'CodeView' }), null)
            await view.press({ text: 'Check Report' })
            assert.ok(
              String(view.find({ type: 'CodeView' })?.props.code).includes('forbidden wording'),
            )
          }
          await view.press({ text: 'Clear reply' })
          assert.equal(view.find({ label: 'Bot reply JSON' })?.props.value, '')
          assert.equal(view.find({ type: 'CodeView' }), null)
        }
      }
    }
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
test('the checked episode form keeps a writer assignment explicit and invalidates changed output', async () => {
  let calls = 0
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: demo(),
        draftDelivery: (payload) => {
          assert.ok('episodeId' in payload)
          if (!('episodeId' in payload)) throw Error('unbound')
          assert.equal(payload.episodeId, 'sample')
          assert.equal(payload.draft.revision, 3)
          assert.equal(payload.draft.role, 'writer')
          assert.equal(payload.draft.formal, true)
          assert.equal(payload.draft.scope, 'Draft')
          calls++
          return {
            text: 'Pinned brief',
            bytes: 12,
            lane: 'on-demand',
            action: 'handoff',
            role: 'writer',
            dispatched: false,
            approved: false,
            executed: false,
            bound: true,
          }
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Plan' })
    await view.toggle({ type: 'Collapsible', label: 'Episode blackboards · 1' })
    await view.press({ text: 'Draft from this revision' })
    assert.ok(view.find({ text: 'Preview delta' })?.props.disabled)
    await view.select({ label: 'Requested role' }, 'writer')
    await view.toggle({ type: 'Checkbox', label: 'Formal, complex or independent assignment' })
    for (const [label, value] of [
      ['What changes?', 'New scene'],
      ['Where may work happen?', 'Draft'],
      ['What stays locked?', 'Credits'],
      ['Evidence to return', 'First page'],
      ['When to stop', 'No authority'],
    ])
      await view.type({ label }, value)
    await view.press({ text: 'Preview delta' })
    assert.equal(calls, 1)
    assert.ok(String(view.find({ type: 'CodeView' })?.props.code).includes('Pinned brief'))
    await view.type({ label: 'What changes?' }, 'Other change')
    assert.equal(view.find({ type: 'CodeView' }), null)
    await view.press({ text: 'Discard' })
    assert.equal(view.find({ label: 'What changes?' }), null)
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('switching to a registered policy workspace is explicit and reversible', async () => {
  const inputs: boolean[] = []
  let state = false
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: () => ({
          ...demo(),
          sharedAvailable: true,
          sharedSelected: state,
          episodes: state ? demo().episodes : [],
        }),
        sharedEpisodes: ({ enabled }) => {
          inputs.push(enabled)
          state = enabled
          return { enabled }
        },
      },
    }),
  })
  try {
    await view.press({ text: 'Plan' })
    assert.deepEqual(inputs, [])
    await view.press({ text: 'Read shared projects' })
    assert.ok(view.find({ text: 'Policy workspace' }))
    await view.toggle({ type: 'Collapsible', label: 'Episode blackboards · 1' })
    await view.press({ text: 'Draft from this revision' })
    assert.ok(view.find({ label: 'What changes?' }))
    await view.press({ text: 'Use current workspace' })
    assert.equal(view.find({ label: 'What changes?' }), null)
    assert.deepEqual(inputs, [true, false])
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('Plan previews bounded resume context and Manage gates memory proposals and revocations behind confirm', async () => {
  const board = {
    ...demo(),
    memoryMeta: {
      configured: true,
      endpointMode: 'local' as const,
      projects: [
        {
          projectId: 'proj_demo123456',
          label: 'Demo Episode',
          bankId: 'botstack-proj-demo123456',
          status: 'active' as const,
          sources: 3,
          activeBlocks: 4,
          pendingCleanup: 0,
          pendingProposals: 1,
        },
      ],
      totals: {
        activeBlocks: 4,
        revokedBlocks: 0,
        pendingCleanup: 0,
        pendingProposals: 1,
        tombstones: 0,
      },
      pendingProposalList: [
        {
          proposalId: 'prop_abc123456789',
          projectId: 'proj_demo123456',
          authorRole: 'writer',
          sourceRev: 3,
          summary: 'Keep sunset palette for opening cut',
          evidenceRef: 'plan/DECISIONS.md#D3',
          createdAt: Date.now() - 60000,
        },
      ],
    },
  }
  const previews: unknown[] = []
  let confirmed = 0
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        fleet: board,
        resumeProject: ({ id }) => {
          assert.equal(id, 'sample')
          return {
            projectId: 'proj_demo123456',
            intent: 'resume' as const,
            coverage: 'full' as const,
            degraded: false,
            memoryUnavailable: false,
            state: {
              episode: 'Demo',
              rev: 3,
              policyHash: 'a'.repeat(12),
              currentGate: 'G3',
              nextAction: 'Prepare render',
              activeDecisionIds: ['D1', 'D2'],
              consistent: true,
              policyStale: false,
            },
            snippets: [
              {
                documentId: 'doc_1',
                relPath: 'plan/STATE.json',
                sourceRev: 3,
                contentHash: 'b'.repeat(64),
                kind: 'confirmed_source' as const,
                text: 'Locked opening palette.',
                tokens: 12,
              },
            ],
            budget: {
              maxTokens: 1200,
              memoryMaxTokens: 600,
              usedTokens: 64,
              memoryTokens: 12,
              snippetCount: 1,
              truncated: false,
            },
            dispatched: false as const,
            approved: false as const,
          }
        },
        preview: (a) => {
          previews.push(a)
          return { ticket: 'mem-ticket', diff: 'Preview memory action' }
        },
        confirm: () => {
          confirmed++
          return { message: 'Memory action applied' }
        },
      },
    }),
  })
  try {
    assert.ok(view.find({ text: /1 memory proposal in Manage/ }))
    await view.press({ text: 'Plan' })
    await view.toggle({ type: 'Collapsible', label: 'Episode blackboards · 1' })
    await view.press({ text: 'Resume project' })
    const code = String(view.find({ type: 'CodeView' })?.props.code)
    assert.ok(code.includes('coverage=full'))
    assert.ok(code.includes('64/1200 tokens'))
    assert.ok(code.includes('Locked opening palette.'))
    await view.press({ text: 'Manage' })
    assert.ok(view.find({ text: /4 active blocks/ }))
    await view.press({ text: 'Preview approve' })
    assert.deepEqual(previews[0], {
      kind: 'memory_approve',
      target: 'prop_abc123456789',
      value: '',
    })
    assert.equal(confirmed, 0)
    await view.press({ text: 'Cancel' })
    assert.equal(confirmed, 0)
    await view.type({ label: 'Target ID' }, 'D2')
    await view.press({ text: 'Preview revoke' })
    assert.deepEqual(previews[1], { kind: 'memory_revoke', target: 'decision', value: 'D2' })
    await view.press({ text: 'Confirm' })
    assert.equal(confirmed, 1)
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
