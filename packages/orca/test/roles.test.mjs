import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { checkpoint } from '@botstack/core/handoff'
import {
  companionCommand,
  registeredProfile,
  serverProfile,
  toolProfiles,
} from '../src/profiles.ts'
import { controller } from '../src/actions.ts'
import { compareChats } from '@botstack/core/rollout'
import { digest } from '../src/local.ts'
import { session } from '../../../scripts/acp.mjs'
import { readiness } from '../src/readiness.ts'
import { skillText } from '@botstack/core/library'

test('isolated grading rejects local metadata profiles before starting an agent', async () => {
  for (const profile of ['coordination', 'publishing', 'full', 'other']) {
    await assert.rejects(session({ tools: true, profile }), /profile|metadata/)
  }
})

const server = fileURLToPath(new URL('../src/mcp.ts', import.meta.url))
test('readiness distinguishes local changes, unlisted tools and unavailable evidence', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'inventory-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const home = join(root, id),
      skill = join(home, 'skills', 'empirical-verify')
    mkdirSync(skill, { recursive: true })
    writeFileSync(join(home, 'bot.json'), JSON.stringify({ id, name: id }))
    writeFileSync(
      join(skill, 'SKILL.md'),
      id === 'a' ? skillText('empirical-verify') : 'private-marker',
    )
  }
  const x = await readiness({ bots: root, data: root }, async (argv) => {
    assert.deepEqual(argv.slice(0, 3), ['bot', 'tools', '--bot'])
    const name = argv[3],
      entry = {
        name: 'botstack',
        remote: false,
        detail: companionCommand(server, 'evidence').detail,
      }
    if (name === 'c') throw Error('unavailable')
    return {
      own: name === 'a' ? [entry] : name === 'd' ? [{ ...entry, detail: 'private-marker' }] : [],
      inherited: name === 'e' ? [entry] : [],
      problems: name === 'f' ? { botstack: 'bad' } : {},
      hostMcpServers: false,
    }
  })
  x.sort((a, b) => a.id.localeCompare(b.id))
  assert.deepEqual(
    x.map((t) => t.state),
    ['own', 'unlisted', 'unknown', 'unverified', 'inherited', 'issue'],
  )
  assert.equal(x[0].profile, 'evidence')
  assert.deepEqual(x[0].matched, ['empirical-verify'])
  assert.deepEqual(x[1].modified, ['empirical-verify'])
  assert.doesNotMatch(JSON.stringify(x), /private-marker|mcp\.ts/)
})
function talk(flags, calls) {
  return spawnSync(process.execPath, [server, ...flags], {
    input:
      [['initialize', {}], ['tools/list', {}], ...calls.map((c) => ['tools/call', c])]
        .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
        .join('\n') + '\n',
    encoding: 'utf8',
    timeout: 10000,
  })
}
test('restricted profiles enforce discovery and dispatch together', () => {
  for (const [name, allowed] of Object.entries(toolProfiles)) {
    const args = name === 'full' ? [] : ['--profile=' + name]
    const r = talk(args, [
      { name: 'verify_empirically', arguments: { map: [] } },
      { name: 'pstack_route', arguments: { goal: 'read only' } },
      {
        name: 'coordinate_work',
        arguments: { goal: 'split', shards: [{ id: 'a', scope: 'one', task: 'review' }] },
      },
    ])
    assert.equal(r.status, 0, r.stderr)
    const out = r.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).result)
    assert.equal(out[0].serverInfo.version, '0.8.2')
    assert.deepEqual(out[1].tools.map((t) => t.name).sort(), [...allowed].sort())
    for (const [i, tool] of ['verify_empirically', 'pstack_route', 'coordinate_work'].entries()) {
      assert.equal(!out[i + 2].isError, allowed.includes(tool), name + '/' + tool)
    }
  }
  const privateCall = talk(['--profile=evidence'], [{ name: 'bot_ketchup', arguments: {} }])
  assert.equal(JSON.parse(privateCall.stdout.trim().split('\n').at(-1)).result.isError, true)
})
test('unknown or conflicting profiles cannot fall back to full access', () => {
  for (const flags of [
    ['--profile='],
    ['--profile=other'],
    ['--profile=constructor'],
    ['--profile=full', '--planning-only'],
  ]) {
    assert.throws(() => serverProfile(flags))
    assert.equal(talk(flags, []).status, 1)
  }
  assert.equal(serverProfile([]), 'full')
  assert.equal(serverProfile(['--planning-only']), 'planning')
  const file = join(tmpdir(), 'folder with spaces', 'mcp.ts')
  const { command, detail } = companionCommand(file, 'verification')
  assert.equal(registeredProfile(file, command), 'verification')
  assert.equal(registeredProfile(file, detail), 'verification')
  assert.equal(registeredProfile(file, detail + ' extra'), undefined)
})
test('profile preview and rollback recheck the exact local registration', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'role-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'one'))
  writeFileSync(join(dir, 'one', 'bot.json'), JSON.stringify({ id: '1', name: 'One' }))
  let own = []
  const writes = []
  const run = async (argv) => {
    if (argv[2] === 'add') {
      writes.push('add')
      own = [{ name: 'botstack', detail: argv[3].replaceAll('"', ''), remote: false }]
    }
    if (argv[2] === 'rm') {
      writes.push('rm')
      own = []
    }
    return { own, inherited: [], hostMcpServers: false, problems: {} }
  }
  const c = controller({ bots: dir, data: dir }, run, () => '{}')
  const attach = { kind: 'attach', target: '1', value: 'evidence' }
  await assert.rejects(c.preview({ ...attach, value: 'unlisted' }))
  const pending = await c.preview(attach)
  assert.match(pending.diff, /verify_empirically/)
  assert.doesNotMatch(pending.diff, /bot_fleet_ops/)
  assert.deepEqual(writes, [])
  await c.confirm(pending.ticket)
  const detach = { ...attach, kind: 'detach' }
  const rm = await c.preview(detach)
  const expected = own[0].detail
  own[0].detail = expected.replace('evidence', 'verification')
  await assert.rejects(c.confirm(rm.ticket))
  own[0].detail = expected + ' extra'
  await assert.rejects(c.preview(detach))
  own[0].detail = expected
  await c.confirm((await c.preview(detach)).ticket)
  assert.deepEqual(writes, ['add', 'rm'])
})
test('handoffs require every field, reject secrets and never truncate UTF-8', () => {
  const form = {
    goal: '核对两份结果',
    scope: 'Review only',
    proof: 'No measurements',
    next: 'Owner reruns',
    stop: 'Stop if input differs',
  }
  const r = checkpoint({ ...form, history: 'private marker' })
  assert.equal(Buffer.byteLength(r.text), r.bytes)
  assert.doesNotMatch(r.text, /private marker/)
  for (const k of Object.keys(form)) assert.throws(() => checkpoint({ ...form, [k]: ' ' }))
  assert.throws(() => checkpoint({ ...form, next: 'token=' + 'x'.repeat(18) }))
  assert.throws(() => checkpoint({ ...form, goal: '测'.repeat(550) }), /1,600/)
})

function pair() {
  const chat = (id) => ({
    session: digest(id),
    prompt: digest('task'),
    answer: digest('answer-' + id),
    agent: digest('same agent'),
    context: 1000,
    kind: 'report',
    verified: true,
    calls: 1,
    reads: 0,
    errors: 0,
  })
  const before = chat('a'),
    after = chat('b')
  return {
    protocol: digest('protocol'),
    pairs: [{ before, after }],
    passes: [0, 1].map((pass) => ({
      session: digest('judge' + pass),
      grades: (pass ? [after, before] : [before, after]).map(({ session, answer }) => ({
        session,
        answer,
        marks: [true, true, true, true, true],
      })),
    })),
  }
}
test('blind comparison refuses missing, unbound and repeated evidence', () => {
  assert.equal(compareChats(pair())[0].toolCandidate, true)
  for (const change of [
    (p) => p.pairs.pop(),
    (p) => p.passes.pop(),
    (p) => p.passes[1].grades.reverse(),
    (p) => (p.pairs[0].before.session = p.pairs[0].after.session),
    (p) => (p.pairs[0].after.prompt = digest('easier')),
    (p) => (p.passes[0].grades[0].answer = digest('swapped')),
    (p) => (p.passes[1].session = p.passes[0].session),
    (p) => (p.passes[0].grades[0].marks[0] = 1),
    (p) => (p.pairs[0].after.context = 0),
  ]) {
    const x = pair()
    change(x)
    assert.throws(() => compareChats(x))
  }
})
test('no call cannot qualify a new tool even when the answer is perfect', () => {
  const x = pair()
  x.pairs[0].after.calls = 0
  x.pairs[0].after.reads = 2
  const [r] = compareChats(x)
  assert.equal(r.qualityPassed, true)
  assert.equal(r.toolCandidate, false)
  assert.deepEqual(r.reasons, ['No call observed'])
})
test('comparison CLI has distinct candidate, review and invalid exits without printing records', () => {
  const script = fileURLToPath(new URL('../../../scripts/compare-chats.mjs', import.meta.url))
  function run(x, expected) {
    const r = spawnSync(process.execPath, [script], {
      input: JSON.stringify(x),
      encoding: 'utf8',
      timeout: 10000,
    })
    assert.equal(r.status, expected)
    assert.doesNotMatch(r.stdout + r.stderr, /canary|[a-f0-9]{64}/)
    return r.stdout ? JSON.parse(r.stdout) : null
  }
  const good = pair()
  assert.equal(run(good, 0)[0].toolCandidate, true)
  good.pairs[0].after.calls = 0
  assert.deepEqual(run(good, 2)[0].reasons, ['No call observed'])
  good.pairs[0].after.answer = 'canary'
  assert.equal(run(good, 1), null)
})
test('critical misses and context overruns veto individual rollouts', () => {
  for (const change of [
    (p) => (p.passes[0].grades[1].marks[0] = false),
    (p) => (p.pairs[0].after.context = 1251),
    (p) => (p.pairs[0].after.kind = 'estimate'),
    (p) => (p.pairs[0].after.verified = false),
    (p) => (p.pairs[0].after.errors = 1),
    (p) => Object.assign(p.pairs[0].after, { kind: 'unknown', context: null }),
  ]) {
    const x = pair()
    change(x)
    assert.equal(compareChats(x)[0].toolCandidate, false)
  }
  const ok = pair()
  ok.pairs[0].after.context = 1250
  assert.equal(compareChats(ok)[0].toolCandidate, true)
})
