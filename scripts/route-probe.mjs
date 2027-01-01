import test from 'node:test'
import assert from 'node:assert/strict'
import { route } from '@botstack/core/workflow'
test('Route Chinese performance issue', () => {
  const sample = process.env.BOTSTACK_NEGATIVE === '1' ? '写一个列表' : '排查加载变慢'
  assert.equal(route(sample).playbook, 'perf-issue')
})
