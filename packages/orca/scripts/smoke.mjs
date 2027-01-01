import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { pack } from './pack.mjs'

const manifest = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
const server = manifest.contributes.mcpServers[0]
const forceLive = process.argv.includes('--live')

function hasLivePlugin() {
  try {
    const raw = execFileSync(
      process.env.ORCA_CLI_COMMAND || 'orca',
      ['plugin', 'list', '--environment', 'local', '--json'],
      { timeout: 8000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
    const parsed = JSON.parse(raw)
    const plugins = parsed?.result?.plugins
    if (!Array.isArray(plugins)) return false
    return (
      plugins.filter(
        (p) =>
          ['local.botstack', '129812278.botstack', 'ricardo121380.botstack'].includes(
            String(p.pluginKey).toLowerCase(),
          ) &&
          ['running', 'idle'].includes(p.status) &&
          p.repository === manifest.repository,
      ).length === 1
    )
  } catch {
    return false
  }
}

let fixtureDir
let env = { ...process.env }
let mode = 'live'
if (!forceLive && !process.env.ORCA_CLI_COMMAND && !hasLivePlugin()) {
  mode = 'standalone-fixture'
  fixtureDir = mkdtempSync(join(tmpdir(), 'botstack-smoke-'))
  const dataRoot =
    process.platform === 'darwin'
      ? join(fixtureDir, 'Library', 'Application Support', 'orca')
      : join(fixtureDir, 'orca')
  const key = '129812278.botstack'
  const hash = '1'.repeat(64)
  const pluginDir = join(dataRoot, 'plugins', key, hash)
  pack(pluginDir)
  const botDir = join(fixtureDir, '.orca', 'bots', 'smoke-bot')
  mkdirSync(botDir, { recursive: true })
  writeFileSync(
    join(botDir, 'bot.json'),
    JSON.stringify({ id: 'smoke-bot', name: 'SmokeBot', agent: 'codex' }),
  )
  writeFileSync(join(botDir, 'SOUL.md'), 'Smoke test soul guidance.\n')
  writeFileSync(join(botDir, 'MEMORY.md'), 'Smoke test memory note.\n')
  const mockCli = join(fixtureDir, 'mock-orca')
  const pluginResp = {
    ok: true,
    result: {
      plugins: [
        {
          pluginKey: key,
          status: 'running',
          source: { contentHash: hash },
          repository: manifest.repository,
        },
      ],
    },
  }
  const botsResp = {
    ok: true,
    result: { bots: [{ id: 'smoke-bot', name: 'SmokeBot', agent: 'codex' }] },
  }
  const emptyResp = { ok: true, result: { automations: [], asks: [], servers: [], rows: [] } }
  writeFileSync(
    mockCli,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === 'plugin' && args[1] === 'list') console.log(${JSON.stringify(JSON.stringify(pluginResp))});
else if (args[0] === 'bot' && args[1] === 'list') console.log(${JSON.stringify(JSON.stringify(botsResp))});
else console.log(${JSON.stringify(JSON.stringify(emptyResp))});
`,
    { mode: 0o700 },
  )
  env = {
    ...process.env,
    HOME: fixtureDir,
    XDG_CONFIG_HOME: fixtureDir,
    ORCA_CLI_COMMAND: mockCli,
  }
}

const child = spawn(server.command, server.args, {
  cwd: tmpdir(),
  env,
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
  assert.equal(init.serverInfo.version, '0.8.2')
  console.log(init.serverInfo, init.protocolVersion, 'mode=' + mode)
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  const { tools } = await rpc('tools/list', {})
  assert.equal(tools.length, 14)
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
    mode,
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
  if (fixtureDir) rmSync(fixtureDir, { recursive: true, force: true })
}
assert.equal((await exit)[0], 0)
