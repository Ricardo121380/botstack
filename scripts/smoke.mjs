import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const server = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url))).contributes
  .mcpServers[0]
const child = spawn(server.command, server.args, {
  cwd: tmpdir(),
  stdio: ['pipe', 'pipe', 'inherit'],
  timeout: 60000,
})
const exit = once(child, 'exit')
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
let id = 0
async function rpc(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
  const r = JSON.parse((await lines.next()).value)
  assert.equal(r.id, id)
  assert.ok(!r.error && !r.result.isError)
  return r.result
}
async function call(name, args = {}) {
  const r = JSON.parse((await rpc('tools/call', { name, arguments: args })).content[0].text)
  console.log(name, 'ok')
  return r
}
try {
  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '1' },
  })
  assert.equal(init.serverInfo.version, '0.6.0')
  console.log(init.serverInfo, init.protocolVersion)
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  const { tools } = await rpc('tools/list', {})
  assert.equal(tools.length, 13)
  console.log('tools', tools.length)
  assert.equal((await call('pstack_route', { goal: 'fix latency' })).playbook, 'perf-issue')
  assert.equal((await call('reframe_and_sharpen', { goal: 'inspect a bot' })).executed, false)
  assert.equal((await call('verify_empirically', { map: [] })).complete, false)
  const series = {
    device: 'sample',
    endpoint: 'interactive',
    mode: 'cold',
    unit: 'ms',
    statistic: 'p95',
    samples: Array(50).fill(2500),
  }
  const bench = await call('check_benchmark', {
    attempts: 50,
    reductionPct: 20,
    baseline: series,
    candidate: { ...series, samples: Array(20).fill(2100) },
  })
  assert.equal(bench.verdict, 'unverified')
  assert.equal(bench.target, 2000)
  const plan = await call('coordinate_work', {
    goal: 'Implement two components',
    shards: [
      { id: 'a', scope: 'app/a', task: 'Build view' },
      { id: 'b', scope: 'app/b', task: 'Build data' },
    ],
  })
  assert.equal(plan.parallel, true)
  assert.equal(plan.dispatched, false)
  const f = await call('bot_fleet_ops'),
    k = await call('bot_ketchup')
  const local = f.fleet.filter((b) => !b.paired)
  assert.ok(local.length > 0)
  const a = await call('audit_bot_prose', { bot: local[0].bot })
  assert.ok(a.bytes > 0)
  assert.equal(a.bytes, local[0].bytes)
  console.log({
    local: local.length,
    paired: f.fleet.length - local.length,
    bytes: local.reduce((n, b) => n + b.bytes, 0),
    routines: f.routines.length,
    needs: k.needs,
    items: k.items.length,
    missing: k.missing,
  })
} finally {
  child.stdin.end()
}
assert.equal((await exit)[0], 0)
