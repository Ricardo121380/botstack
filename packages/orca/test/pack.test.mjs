import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { digest, dirs, regular, within } from '@botstack/core/fs'
import * as local from '../src/local.ts'
import { pack } from '../scripts/pack.mjs'

const mcpEntry = fileURLToPath(new URL('../src/mcp.ts', import.meta.url))

test('local re-exports pure fs helpers from @botstack/core/fs', () => {
  assert.equal(local.digest, digest)
  assert.equal(local.dirs, dirs)
  assert.equal(local.regular, regular)
  assert.equal(local.within, within)
})

test('MCP audit_bot_prose scopes policy conflicts via policyForBot', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-audit-scope-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const botsDir = join(dir, '.orca', 'bots')
  for (const [id, name] of [
    ['managed-id', 'ManagedBot'],
    ['other-id', 'OtherBot'],
  ]) {
    const home = join(botsDir, id)
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, 'bot.json'), JSON.stringify({ id, name }))
    writeFileSync(join(home, 'SOUL.md'), 'role')
    writeFileSync(join(home, 'MEMORY.md'), 'Default model: banned-legacy\nDefault effort: max\n')
  }
  const polPath = join(dir, 'policy.json')
  writeFileSync(
    polPath,
    JSON.stringify({
      bots: { lead: { id: 'managed-id', role: 'coordinator' } },
      bannedModels: ['banned-legacy'],
      bannedEfforts: ['max'],
    }),
  )
  const aliasOf = (id) => 'bot-' + digest(id).slice(0, 12)
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'audit_bot_prose', arguments: { bot: aliasOf('managed-id') } },
    },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'audit_bot_prose', arguments: { bot: aliasOf('other-id') } },
    },
  ]
  const res = spawnSync(process.execPath, [mcpEntry], {
    cwd: dir,
    env: {
      ...process.env,
      HOME: dir,
      BOTSTACK_WORKSPACE: dir,
      BOTSTACK_POLICY_PATH: polPath,
    },
    input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n',
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(res.status, 0, res.stderr)
  const [, managedRes, otherRes] = res.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l).result)
  const managed = JSON.parse(managedRes.content[0].text)
  const other = JSON.parse(otherRes.content[0].text)
  assert.equal(managed.conflicts, 2)
  assert.equal(managed.freshness, 'conflict')
  assert.equal(other.conflicts, 0)
  assert.equal(other.freshness, 'unknown')
})

test('pack.mjs creates a standalone zero-workspace Orca plugin whose src/mcp.ts serves 14 tools', (t) => {
  const dest = mkdtempSync(join(tmpdir(), 'botstack-orca-pack-'))
  t.after(() => rmSync(dest, { recursive: true, force: true }))
  const info = pack(dest)
  assert.ok(info.orcaFiles >= 14)
  assert.ok(info.coreFiles >= 20)
  assert.ok(existsSync(join(dest, 'orca-plugin.json')))
  assert.ok(existsSync(join(dest, 'icon.png')))
  assert.ok(existsSync(join(dest, 'package.json')))
  assert.ok(existsSync(join(dest, 'src', 'worker.ts')))
  assert.ok(existsSync(join(dest, 'src', 'panel.tsx')))
  assert.ok(existsSync(join(dest, 'src', 'mcp.ts')))

  const srcEntries = readdirSync(join(dest, 'src'))
  assert.equal(
    srcEntries.some((f) => /\.test\.tsx?$|\.check\.ts$/.test(f)),
    false,
  )

  for (const dir of [join(dest, 'src'), join(dest, 'src', 'core')]) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const content = readFileSync(join(dir, entry.name), 'utf8')
      assert.doesNotMatch(content, /@botstack\/(?:core|orca)\b/, entry.name)
    }
  }

  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'pstack_route', arguments: { goal: 'fix latency' } },
    },
  ]
  const res = spawnSync(process.execPath, [join(dest, 'src', 'mcp.ts')], {
    cwd: tmpdir(),
    input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n',
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(res.status, 0, res.stderr)
  const [init, list, callRes] = res.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l).result)
  assert.equal(init.serverInfo.version, '0.8.2')
  assert.equal(list.tools.length, 14)
  assert.equal(JSON.parse(callRes.content[0].text).playbook, 'perf-issue')
})
