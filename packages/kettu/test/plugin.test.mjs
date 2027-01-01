import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { loadPlugin } from '@kettuai/plugin-api/testing'

const root = path.resolve(import.meta.dirname, '..')
function instance(t, state = 'off', verdict = 'ready', failure = false) {
  const dir = mkdtempSync(path.join(root, '.test-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  mkdirSync(path.join(dir, 'sh.kettu'))
  copyFileSync(path.join(root, 'plugin.json'), path.join(dir, 'plugin.json'))
  const file = 'sh.kettu/main.js'
  const site = { project: '/example', jobs: [{ id: 'test', bot: 'owner', check: 'bgm' }] }
  writeFileSync(
    path.join(dir, file),
    readFileSync(path.join(root, file), 'utf8')
      .replace(/\/\* LOCAL_SITE \*\/.*/m, JSON.stringify(site)),
  )
  return loadPlugin(dir, {
    workspace: { routines: [{ id: 'test', botId: 'owner', state, name: 'Check' }] },
    processRun: () => ({ stdout: verdict }),
    toolsCall: () => ({ failed: failure }),
  })
}
test('unconfigured host runs no commands', async () => {
  const h = loadPlugin(root)
  await h.emit('background.wake', {})
  assert.equal(h.commands.length, 0)
  assert.equal((await h.hook('view.data', { locale: 'zh-CN' })).rows[0].title, '团队概览')
  assert.equal((await h.hook('action.run', {})).open.view, 'overview')
  await h.hook('action.run', { action: 'open' })
  assert.equal(h.opened.at(-1).view, 'desk')
})
for (const [state, value, calls] of [
  ['off', 'ready', 1],
  ['off', 'skip', 0],
  ['on', 'ready', 0],
  ['paused', 'ready', 0],
  ['off', 'unexpected', 0],
]) {
  test(state + ' ' + value, async (t) => {
    const h = instance(t, state, value)
    await h.emit('background.wake', {})
    assert.equal(h.toolCalls.length, calls)
    if (calls)
      assert.deepEqual([h.toolCalls[0].name, h.toolCalls[0].input.routine], ['run_routine', 'test'])
    if (state !== 'off') assert.equal(h.commands.length, 0)
  })
}
test('a rejected run is visible', async (t) => {
  const h = instance(t, 'off', 'ready', true)
  await h.emit('background.wake', {})
  assert.equal(h.storage.get('last.bgm').status, 'blocked')
})
