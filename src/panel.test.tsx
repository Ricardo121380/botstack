import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { demo, empty, sampleUsage, sampleQuality } from './fixtures'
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
  const view = await mount(panel, {
    host: mockHost({
      requests: { fleet: demo(), adoption: sampleUsage(), quality: sampleQuality() },
    }),
  })
  try {
    await view.press({ text: 'Adoption' })
    assert.ok(view.find({ text: /2 of 3 reporting bots/ }))
    assert.ok(view.find({ text: 'Partial' }))
    await view.type({ label: 'Find activity' }, 'check_benchmark')
    assert.ok(view.find({ text: 'Atlas' }))
    assert.equal(view.find({ text: 'Beacon' }), null)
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
