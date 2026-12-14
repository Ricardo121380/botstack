import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { demo, empty } from './fixtures'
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
