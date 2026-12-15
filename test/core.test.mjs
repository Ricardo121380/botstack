import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { controller } from '../src/actions.ts'
import { audit, diagnose, compare, verify, sharpen, route } from '../src/core.ts'
import { inventory, dbRows, snapshot, linkedFile } from '../src/local.ts'
import { saveDecision, defaults, monitor, promptDecision } from '../src/guards.ts'
import { skills, skillText } from '../src/library.ts'
const at = (path) => fileURLToPath(new URL(path, import.meta.url))
function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), 'bs-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const root = { bots: join(tmp, 'bots'), data: join(tmp, 'data') },
    dir = join(root.bots, 'local-folder')
  mkdirSync(dir, { recursive: true })
  mkdirSync(root.data)
  writeFileSync(join(dir, 'bot.json'), JSON.stringify({ id: 'b', name: 'Example', agent: 'codex' }))
  writeFileSync(join(dir, 'MEMORY.md'), 'Keep one\nForget this\n')
  writeFileSync(join(dir, 'SOUL.md'), 'Routine checks')
  const calls = []
  const run = async (argv) => {
    calls.push(argv)
    if (argv.join(' ') === 'automations list')
      return {
        automations: [{ id: 'a', bot: { botId: 'b' }, enabled: true, rrule: 'daily', name: 'CI watch' }],
      }
    if (argv.join(' ') === 'bot list')
      return {
        bots: [
          { id: 'b', name: 'Example', agent: 'codex' },
          { id: 'p', name: 'Paired', agent: 'claude', server: { name: 'remote' } },
        ],
      }
    return {}
  }
  const control = controller(root, run, () =>
    JSON.stringify({ deep: { model: 'model-one', effort: 'high' } }),
  )
  return { tmp, root, dir, calls, control, run }
}
test('credential negative control', () => {
  assert.equal(
    saveDecision('SOUL.md', 'token=' + 'a'.repeat(25), defaults).deny?.startsWith('Possible'),
    true,
  )
  assert.deepEqual(saveDecision('notes.md', 'token=' + 'a'.repeat(25), defaults), {})
  assert.ok(saveDecision('AGENTS.md', 'abcdefgh\nabcdefgh', { ...defaults, strict: true }).deny)
})
test('empty-map negative control', () => {
  assert.equal(verify([]).complete, false)
  assert.equal(verify([{}]).complete, false)
  assert.equal(
    verify([Object.fromEntries(verify([]).fields.map((k) => [k, 'observed']))]).complete,
    true,
  )
})
test('UTF-8 accounting, duplicates, conflicts, expiry and mechanical rules', () => {
  const x = audit(
    [{ name: 'x', text: '必须推送修改\n禁止推送修改\n禁止推送修改\nexpires 2020-02-01' }],
    3,
  )
  assert.equal(audit([{ name: 'x', text: '目标' }]).bytes, 6)
  assert.deepEqual(
    [x.over, x.counts.duplicate, x.counts.conflict, x.counts.expired, x.counts.mechanical],
    [true, 1, 1, 1, 3],
  )
  assert.equal(sharpen('bot scheduling').executed, false)
  assert.equal(route('slow search').playbook, 'perf-issue')
})
test('routine migration is constrained by advertised events and actual prechecks', () => {
  const r = {
    id: 'a',
    name: 'CI watch',
    enabled: true,
    rrule: 'daily',
    bot: { botId: 'b', agentSetup: { launch: { model: 'opus' } } },
  }
  const d = diagnose(r, { github: ['ci_failed'] }, false)
  assert.ok(d.plans.some((x) => x.includes('github.ci_failed')))
  assert.ok(d.flags.includes('review model cost') && d.flags.includes('ungated'))
  assert.ok(!diagnose({ ...r, precheck: { command: 'probe' } }, {}, null).flags.includes('ungated'))
  assert.ok(!diagnose({ ...r, on: [{}] }, {}, true).schedule)
  assert.ok(!diagnose({ ...r, once: {} }, {}, true).schedule)
  assert.equal(compare('opus', 'fable'), 'same family')
  assert.equal(compare('codex', 'gemini'), 'different families')
  assert.equal(compare('custom', 'gemini'), 'unverified')
})
test('policy toggles, literal prompts and session-scoped repeats', () => {
  const s = { ...defaults, blockedText: '[forbidden]', strict: true, loopLimit: 2 }
  assert.ok(promptDecision('[forbidden]', 'launch', s).deny)
  assert.deepEqual(promptDecision('allowed', 'launch', s), {})
  const g = monitor(),
    e = { agent: 'claude', terminalId: 'x', workspaceId: null, tool: 'Read', input: {} }
  assert.deepEqual(g.before(e, s, 0), {})
  assert.ok(g.before(e, s, 10).deny)
  assert.deepEqual(g.before({ ...e, terminalId: 'y' }, s, 20), {})
  assert.deepEqual(g.before(e, s, 40000), {})
  assert.ok(g.before({ ...e, tool: 'Bash', input: { command: 'git reset --hard' } }, s).deny)
  assert.deepEqual(
    g.before({ ...e, agent: 'codex', tool: 'Bash', input: { command: 'git reset --hard' } }, s),
    {},
  )
  assert.equal(g.stats.wouldBlock, 1)
})
test('read-only DB rejects mutation; partial data remains unknown', async (t) => {
  const { root, run, dir } = fixture(t)
  const p = join(root.data, 'bot-items.sqlite'),
    db = new DatabaseSync(p)
  db.exec(
    "CREATE TABLE items(uid,number,owner_bot_id,chat_id,title,done_means,status,last_activity_at,question_event); INSERT INTO items VALUES('u',1,'b','c','Ready','Accept','needs_you',1,4); CREATE TABLE item_links(kind,ref,item_uid); INSERT INTO item_links VALUES('file','SOUL.md','u'); CREATE TABLE item_events(id,data); INSERT INTO item_events VALUES(4,json_object('text','Proceed?'))",
  )
  db.close()
  await assert.rejects(dbRows(p, 'DELETE FROM items'), /readonly/i)
  symlinkSync(join(dir, 'SOUL.md'), join(dir, 'memory'))
  assert.equal(inventory(dir).files.length, 2)
  const s = await snapshot(root, run)
  assert.deepEqual(s.inbox[0].refs, ['SOUL.md'])
  assert.equal(s.inbox[0].decision, 'Proceed?')
  assert.equal(linkedFile(dir, '../other'), undefined)
  assert.equal(s.needs, 1)
  assert.equal(s.inbox[0].name, 'Example')
  assert.equal(s.fleet[1].prose, null)
  assert.ok(s.missing.includes('bot-work'))
})
test('six skill previews are inert, one-use and reversible', async (t) => {
  const { dir, control } = fixture(t)
  for (const key of Object.keys(skills)) {
    const a = { kind: 'sync', target: 'b', value: key },
      path = join(dir, 'skills', key, 'SKILL.md')
    const p = await control.preview(a)
    assert.ok(p.diff.includes('absent'))
    assert.ok(!existsSync(path))
    await control.confirm(p.ticket)
    assert.equal(readFileSync(path, 'utf8'), skillText(key))
    await assert.rejects(control.confirm(p.ticket), /expired/)
    await control.confirm((await control.preview({ ...a, kind: 'rollback' })).ticket)
    assert.equal(existsSync(path), false)
  }
})
test('restore existing skill, refuse stale previews, traversal and links', async (t) => {
  const { dir, control, tmp } = fixture(t),
    a = { kind: 'sync', target: 'b', value: 'prose-diet' }
  const folder = join(dir, 'skills', a.value),
    p = join(folder, 'SKILL.md')
  mkdirSync(folder, { recursive: true })
  writeFileSync(p, 'existing')
  const stale = await control.preview(a)
  writeFileSync(p, 'newer')
  await assert.rejects(control.confirm(stale.ticket), /changed/)
  await control.confirm((await control.preview(a)).ticket)
  await control.confirm((await control.preview({ ...a, kind: 'rollback' })).ticket)
  assert.equal(readFileSync(p, 'utf8'), 'newer')
  await assert.rejects(control.preview({ ...a, value: '../bad' }))
  symlinkSync(tmp, join(dir, 'skills', 'empirical-verify'))
  await assert.rejects(control.preview({ ...a, value: 'empirical-verify' }))
})
test('mock writes use exact argv, retain native approval, never edit memory', async (t) => {
  const { control, calls, dir } = fixture(t)
  for (const [kind, target, value] of [
    ['forget', 'b', 'Forget this'],
    ['bot', 'b', 'deep'],
    ['routine', 'a', 'deep'],
    ['offer', 'samwise', ''],
  ]) {
    const n = calls.length,
      p = await control.preview({ kind, target, value })
    assert.ok(calls.slice(n).every((c) => c.join(' ') === 'automations list'))
    await control.confirm(p.ticket)
  }
  assert.deepEqual(calls[0], ['bot', 'memory', 'forget', '--bot', 'Example', '--fact', 'Forget this'])
  assert.deepEqual(calls[1], [
    'bot',
    'set',
    '--bot',
    'Example',
    '--model',
    'model-one',
    '--effort',
    'high',
  ])
  assert.deepEqual(calls.at(-2), [
    'automations',
    'edit',
    'a',
    '--model',
    'model-one',
    '--effort',
    'high',
  ])
  assert.deepEqual(calls.at(-1).slice(0, 3), ['bot', 'create', '--offer'])
  assert.equal(readFileSync(join(dir, 'MEMORY.md'), 'utf8'), 'Keep one\nForget this\n')
  await assert.rejects(control.preview({ kind: 'forget', target: 'b', value: 'Missing' }))
})
test('isolated MCP process rejects malformed input and runs three tools', () => {
  const messages = [
    ['initialize', {}],
    ['tools/list', {}],
    ['tools/call', { name: 'pstack_route', arguments: { goal: 'fix bug' } }],
    ['tools/call', { name: 'verify_empirically', arguments: { map: [] } }],
    ['tools/call', { name: 'reframe_and_sharpen', arguments: { goal: 'bot' } }],
    ['tools/call', { name: 'other' }],
  ]
  const input =
    'bad\n' +
    messages
      .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', method, id, params }))
      .join('\n') +
    '\n'
  const lines = execFileSync(process.execPath, [at('../src/mcp.ts')], { input, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.equal(lines[0].error.code, -32700)
  assert.equal(lines[2].result.tools.length, 13)
  assert.equal(JSON.parse(lines[3].result.content[0].text).playbook, 'bug-fix')
  assert.equal(JSON.parse(lines[4].result.content[0].text).complete, false)
  assert.equal(JSON.parse(lines[5].result.content[0].text).executed, false)
  assert.equal(lines[6].result.isError, true)
})
test('blind replicates freeze a rule and reject contaminated scores', (t) => {
  const { tmp } = fixture(t),
    base = join(tmp, 'base'),
    out = join(tmp, 'runs'),
    script = at('../scripts/ablate.mjs')
  mkdirSync(base)
  const inputs = ['brief', 'full', 'domain', 'core'].map((v) => {
    const p = join(tmp, v)
    writeFileSync(p, v)
    return p
  })
  const { commitment } = JSON.parse(
    execFileSync(process.execPath, [script, 'generate', out, base, ...inputs]),
  )
  const order = JSON.parse(readFileSync(join(out, 'private.json'))).order
  assert.equal(new Set(order.map((x) => x.id)).size, 9)
  const scores = Object.fromEntries(
    order.map(({ id, arm }) => [id, { score: [91, 90, 88][arm], leakFree: true, probesPassed: true }]),
  )
  const path = join(tmp, 'scores'),
    args = [script, 'score', out, commitment, path]
  writeFileSync(path, JSON.stringify(scores))
  assert.equal(JSON.parse(execFileSync(process.execPath, args)).recommendation, 'domain')
  scores[order[0].id].leakFree = false
  writeFileSync(path, JSON.stringify(scores))
  assert.notEqual(spawnSync(process.execPath, args).status, 0)
})

test('installed launcher resolves pinned package outside cwd with a mock local CLI', async (t) => {
  const { tmp } = fixture(t)
  const { cpSync } = await import('node:fs')
  const root =
    process.platform === 'darwin'
      ? join(tmp, 'Library', 'Application Support', 'orca')
      : join(tmp, 'orca')
  const plugin = JSON.parse(readFileSync(at('../orca-plugin.json')))
  const key = '129812278.botstack',
    hash = '1'.repeat(64)
  const dir = join(root, 'plugins', key, hash)
  mkdirSync(dir, { recursive: true })
  cpSync(at('../src'), join(dir, 'src'), { recursive: true })
  cpSync(at('../package.json'), join(dir, 'package.json'))
  const mock = join(tmp, 'mock-orca')
  const response = {
    result: {
      plugins: [
        {
          pluginKey: key,
          status: 'running',
          source: { contentHash: hash },
          repository: plugin.repository,
        },
      ],
    },
  }
  writeFileSync(
    mock,
    '#!/usr/bin/env node\nconsole.log(' + JSON.stringify(JSON.stringify(response)) + ')\n',
    { mode: 0o700 },
  )
  const server = plugin.contributes.mcpServers[0]
  const out = execFileSync(process.execPath, server.args, {
    cwd: tmp,
    env: { PATH: process.env.PATH, HOME: tmp, XDG_CONFIG_HOME: tmp, ORCA_CLI_COMMAND: mock },
    input: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n',
    encoding: 'utf8',
  })
  assert.equal(JSON.parse(out).result.serverInfo.name, 'botstack')
})

test('policy changes and bot-specific MCP attachment use one-time change-bound previews', async (t) => {
  const { root } = fixture(t)
  let current = false,
    own = [],
    inherited = []
  const applied = []
  const policy = {
    get: async () => current,
    set: async (k, v) => {
      applied.push(k)
      current = v
    },
  }
  const run = async (argv) => {
    if (argv[2] === 'add') {
      applied.push('attach')
      own = [{ name: 'botstack', detail: argv[3].replaceAll('"', ''), remote: false }]
    }
    if (argv[2] === 'rm') {
      applied.push('detach')
      own = []
    }
    return { own, inherited, hostMcpServers: false, problems: {} }
  }
  const c = controller(root, run, () => '{}', policy)
  const p = await c.preview({ kind: 'policy', target: 'contract', value: 'true' })
  assert.equal(current, false)
  await c.confirm(p.ticket)
  assert.equal(current, true)
  await assert.rejects(c.preview({ kind: 'policy', target: 'profiles', value: 'true' }))
  const attach = { kind: 'attach', target: 'b', value: '' }
  const stale = await c.preview(attach)
  assert.equal(own.length, 0)
  inherited = [{ name: 'botstack' }]
  await assert.rejects(c.confirm(stale.ticket))
  inherited = []
  await c.confirm((await c.preview(attach)).ticket)
  assert.equal(own.length, 1)
  assert.match(own[0].detail, /mcp\.ts$/)
  await assert.rejects(c.preview(attach))
  const detach = { ...attach, kind: 'detach' }
  const previous = own
  own = [{ name: 'botstack', detail: 'unrelated' }]
  await assert.rejects(c.preview(detach))
  own = previous
  await c.confirm((await c.preview(detach)).ticket)
  assert.deepEqual(applied, ['contract', 'attach', 'detach'])
})
