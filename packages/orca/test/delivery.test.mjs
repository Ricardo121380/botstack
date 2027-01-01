import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { route, contractFor, goalLimit } from '@botstack/core/workflow'
import { policyHash } from '@botstack/core/policy'
import { readEpisode, projectPath, validateDispatch } from '@botstack/core/episode'
import { promptDecision, defaults } from '../src/guards.ts'
import { loadOrcaPolicy, orcaDelivery, registeredOrcaPolicyRoot } from '../src/host.ts'

const pin = 'a'.repeat(64),
  other = 'c'.repeat(64)

test('production routes match specific intent without adding generic tools', () => {
  for (const [q, desk, book] of [
    ['Rewrite one line of dialogue', 'coordinator', 'story-edit'],
    ['改一句旁白，保持含蓄', 'coordinator', 'story-edit'],
    ['Finish the screenplay', 'writer', 'story-edit'],
    ['独立审读整集剧本', 'writer', 'story-edit'],
    ['Storyboard a reverse angle', 'artist', 'shot-continuity'],
    ['展台反打，注意过轴与角色一致性', 'artist', 'shot-continuity'],
    ['Move sound five frames after the cut', 'audio', 'sound-sync'],
    ['对白延迟几帧，如何修复', 'audio', 'sound-sync'],
    ['验收成片，检查抽样是否足够', 'judge', 'media-review'],
    ['Review the final cut', 'judge', 'media-review'],
    ['书面授权是否允许投放', 'publishing', 'release-review'],
    ['Confirm written clearance', 'publishing', 'release-review'],
    ['验证来源与混杂因素', 'research', 'research'],
    ['Coordinate parallel fixes to dialogue and the reverse angle', 'coordinator', 'swarm'],
  ]) {
    const p = route(q)
    assert.equal(p.desk, desk, q)
    assert.equal(p.playbook, book, q)
    if (!['swarm', 'research'].includes(book)) assert.deepEqual(p.suggestedTools, [])
  }
  const s = { ...defaults, contract: true }
  const q = '只读复核母带，避免修改'
  const x = promptDecision(q, 'orchestration', s)
  assert.match(x.prompt, /Read only/)
  assert.ok(x.prompt.endsWith(q))
  assert.deepEqual(promptDecision(q, 'driving', s), {})
  assert.deepEqual(promptDecision(x.prompt, 'launch', s), {})
  assert.match(contractFor('反打镜头' + '.'.repeat(4200)), /shot-continuity/)
  assert.equal(route('x'.repeat(goalLimit)).playbook, 'feature')
  assert.throws(() => route('x'.repeat(goalLimit + 1)))
  assert.match(contractFor('仅验收成片'), /Freeze the existing probes|Verify only/)
  assert.equal(route('git checkout is slow').playbook, 'perf-issue')
})

test('episode errors are actionable and path-free across real stdio', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'episode-scope-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const path = join(work, 'a')
  mkdirSync(path)
  symlinkSync(path, join(work, 'alias'), 'dir')
  const boot = () =>
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18' },
    })
  const ask = (projectDir) =>
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'episode_read', arguments: { projectDir } },
    })
  function rpc(dirs) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../src/mcp.ts', import.meta.url)), '--profile=verification'],
      {
        cwd: work,
        env: { ...process.env, BOTSTACK_WORKSPACE: work, BOTSTACK_POLICY_PATH: '' },
        encoding: 'utf8',
        input: [boot(), ...dirs.map(ask)].join('\n') + '\n',
      },
    )
    assert.equal(result.status, 0)
    assert.ok(!result.stdout.includes(work))
    return result.stdout
      .trim()
      .split('\n')
      .slice(1)
      .map((line) => {
        const r = JSON.parse(line).result
        assert.equal(r.isError, true)
        return JSON.parse(r.content[0].text).code
      })
  }
  assert.deepEqual(rpc(['..', '../missing', 'absent', 'alias', 'a']), [
    'OUTSIDE_WORKSPACE',
    'OUTSIDE_WORKSPACE',
    'PROJECT_MISSING',
    'OUTSIDE_WORKSPACE',
    'PLAN_MISSING',
  ])
  mkdirSync(join(path, 'plan'))
  assert.deepEqual(rpc(['a']), ['STATE_MISSING'])
  const f = join(path, 'plan', 'STATE.json')
  writeFileSync(f, '{invalid')
  assert.deepEqual(rpc(['a']), ['STATE_INVALID'])
  const policy = loadOrcaPolicy(work),
    h = policyHash(policy).full
  const state = { rev: 0, policyHash: h, recordedPolicyHash: other, policyStale: true }
  writeFileSync(f, JSON.stringify(state))
  const r = readEpisode(projectPath(work, 'a'), 'compact', h)
  assert.equal(r.policyStale, true)
  assert.equal(r.consistent, false)
  assert.equal(r.issue, 'PROJECTION_MISMATCH')
  assert.equal(validateDispatch({ prompt: 'Check' }, policy, r.state).ok, false)
})

test('shared project scans require one registered local root and a canonical policy', (t) => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'botstack-registered-')))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const common = join(base, 'tools/orca-bots/shared')
  mkdirSync(common, { recursive: true })
  const policy = join(common, 'policy.json')
  writeFileSync(policy, '{}')
  const local = { path: base, hostId: 'local' }
  assert.equal(registeredOrcaPolicyRoot(policy, [local]), base)
  assert.equal(registeredOrcaPolicyRoot(policy, [local, local]), undefined)
  assert.equal(registeredOrcaPolicyRoot(policy, [{ path: base, hostId: 'ssh:other' }]), undefined)
  assert.equal(registeredOrcaPolicyRoot(policy, []), undefined)
  assert.equal(registeredOrcaPolicyRoot('policy.json', [local]), undefined)
  const alias = join(base, 'policy.json')
  symlinkSync(policy, alias)
  assert.equal(registeredOrcaPolicyRoot(alias, [local]), undefined)

  const judge = orcaDelivery({
    role: 'judge',
    revision: 2,
    state: 'demo/plan/STATE.json',
    policyHash: pin.slice(0, 12),
    change: 'Offer a subtitle option',
    scope: 'One phrase',
    locks: 'Keep the draft unchanged',
    evidence: 'Timecode and reading',
    stop: 'Any lost intent',
  })
  assert.match(judge.text, /orca orchestration reply once/)
})
