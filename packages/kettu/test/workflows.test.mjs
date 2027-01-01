import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

const dir = new URL('../sh.kettu/workflows/', import.meta.url)
const routes = ['lab', 'manual', 'novel', 'pixel']
const terminal = new Set(['done', 'dropped'])

// Check the small subset used by these templates without a YAML package. Match whole
// blocks, including their indentation, so unknown fields and extra routes fail closed.
function load(route) {
  const file = readFileSync(new URL('bs-' + route + '.yaml', dir), 'utf8').replaceAll('\r\n', '\n')
  assert.ok(Buffer.byteLength(file) <= 256 * 1024)
  const [header, ...blocks] = file.trimEnd().split(/\n  - id: /)
  assert.match(header, /^format: 2\nname: BotStack · .+\nshort_name: .{1,32}\ndescription: .+\nwhen: .+\nlimits:\n  send_back: 3\nsteps:$/)
  assert.ok(blocks.length > 0 && blocks.length <= 30)
  const steps = new Map()
  for (const block of blocks) {
    const match = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\n    name: (.{1,80})\n    mode: (input|auto)\n    prompt: \|\n((?:      .+\n)+?)(?:    (input|options): (.+)\n)?    (next: .+|branches:\n[\s\S]+)$/.exec(block.trimEnd())
    assert.ok(match, route + ' invalid step ' + block.split('\n')[0])
    const [, id, name, mode, prompt, configKey, config, routing] = match
    assert.ok(id.length <= 40 && !steps.has(id) && !terminal.has(id))
    assert.ok(prompt.trim().length > 0 && prompt.length <= 20000)
    const edges = new Map()
    if (routing.startsWith('next: ')) {
      edges.set('next', routing.slice(6))
    } else {
      for (const branch of routing.slice('branches:'.length).split('\n      - label: ').slice(1)) {
        const [, label, type, target] = /^(.{1,60})\n        (to|end): ([a-z0-9-]+)$/.exec(branch)
        assert.equal(type === 'end', terminal.has(target))
        assert.ok(!edges.has(label))
        edges.set(label, target)
      }
      assert.equal(routing, 'branches:' + Array.from(edges, ([label, to]) =>
        '\n      - label: ' + label + '\n        ' + (terminal.has(to) ? 'end: ' : 'to: ') + to).join(''))
    }
    assert.ok(edges.size > 0 && edges.size <= 8)
    const options = config ? JSON.parse(config) : {}
    if (mode === 'input') {
      assert.equal(configKey, 'input')
      assert.deepEqual(options, { required: true, choices: [...edges.keys()] })
    } else if (config) {
      assert.equal(configKey, 'options')
      assert.deepEqual(Object.keys(options), ['review_of'])
      for (const prior of options.review_of) assert.equal(steps.get(prior)?.mode, 'auto')
    }
    steps.set(id, { name, mode, prompt, edges, reviews: options.review_of ?? [] })
  }
  return { steps, file }
}

function reachable(steps, start, skip) {
  const seen = new Set([start])
  for (const id of seen) {
    if (terminal.has(id) || id === skip) continue
    assert.ok(steps.has(id), 'unknown step ' + id)
    for (const to of steps.get(id).edges.values()) seen.add(to)
  }
  return seen
}

// Removing an approval must cut every route to the protected operation, including
// rework paths. Checking only the preferred path would miss shortcuts.
function requires(steps, target, ...approvals) {
  for (const id of approvals) {
    assert.ok(steps.has(target))
    assert.equal(steps.get(id)?.mode, 'input')
    assert.ok(!reachable(steps, 'scope', id).has(target), target + ' bypasses ' + id)
  }
}

function evidence(steps, id, ...tokens) {
  for (const text of tokens) assert.ok(steps.get(id).prompt.includes(text), id + ' needs ' + text)
}

test('plugin contains exactly the four BotStack routes', () => {
  assert.deepEqual(readdirSync(dir).sort(), routes.map(id => 'bs-' + id + '.yaml'))
})

for (const route of routes) {
  test(route + ' has a bounded format-2 graph and isolated, authorized handoffs', () => {
    const { steps, file } = load(route)
    assert.equal(steps.keys().next().value, 'scope')
    assert.equal(steps.get('scope').mode, 'input')
    assert.deepEqual(reachable(steps, 'scope'), new Set([...steps.keys(), ...terminal]))
    assert.doesNotMatch(file.replaceAll('tools/orca-bots/', ''), /orca|send_bot_channel_message|switch_session_agent|full-access/i)
    assert.match(file, /start_session/)
    for (const [id, step] of steps) {
      assert.ok(reachable(steps, id).has('done'), id + ' cannot finish')
      if (step.mode !== 'auto') continue
      evidence(steps, id, '仅协调', '禁止代做、代签、外发或发布', 'tools/orca-bots/shared/policy.json',
        '禁改模型、路由和 effort', '本轮用户授权', '禁用旧命令', 'handoff_to_bot', 'waiting_for_user')
      if (step.name.includes('草稿')) evidence(steps, id, 'W10d 上传岗位禁用', '不上传、不外发、不发布')
    }
  })
}

test('novel assigns all 24 workers to their own Bots and protects the episode ledger', () => {
  const { steps, file } = load('novel')
  const owners = {
    audio: ['W1', 'W5a', 'W5b', 'W7'],
    writer: ['W2a', 'W2b', 'W2c', 'W3', 'W4'],
    artist: ['W5c', 'W6a', 'W6b', 'W6c'],
    qa: ['W8a', 'W8b', 'W9'],
    promo: ['W10a', 'W10b', 'W10c', 'W10d'],
    research: ['W11a', 'W11b', 'W11c', 'W11d'],
  }
  assert.deepEqual(new Set(file.match(/@\w+/g)), new Set(['@producer', ...Object.keys(owners).map(bot => '@' + bot)]))
  assert.deepEqual(new Set(file.match(/\bW\d+[a-z]?\b/g)), new Set(Object.values(owners).flat()))
  for (const [bot, workers] of Object.entries(owners)) {
    for (const worker of workers) {
      const assignment = new RegExp('@' + bot + '[^@\\n]*?\\b' + worker + '\\b')
      assert.match(file, assignment)
    }
  }
  evidence(steps, 'pitch', '仅 @producer', 'GATE.md', '用户原话', 'plan/DECISIONS.md', 'plan/STATE.json',
    'episode_state.py', '--expected-rev', 'policyHash', '下游签字')
})

test('novel cannot skip user approvals, motion tests, set review, dual review or archive', () => {
  const { steps } = load('novel')
  requires(steps, 'animatic', 'pitch-choice', 'script-choice', 'listen')
  requires(steps, 'samples', 'story-choice', 'look-choice')
  requires(steps, 'master', 'sample-choice')
  requires(steps, 'archive', 'accept')
  requires(steps, 'draft', 'accept', 'draft-choice')
  for (const id of ['motion', 'set', 'samples', 'sample-review', 'verify', 'watch', 'audit', 'archive']) {
    assert.ok(!reachable(steps, 'scope', id).has('done'), 'bypassed ' + id)
  }
  evidence(steps, 'animatic', 'G0c-Flow 试听签字', 'animatic')
  evidence(steps, 'samples', 'G2a', 'MotionReel.mp4', 'RigCore', '3600 帧', 'G2b', '1/z', '独立评审', '3–5 段', '抽条')
  evidence(steps, 'master', 'G3 用户原话签字', 'G3 光场', '母带瞬态', 'ROOM', '串行占用 GPU')
  evidence(steps, 'archive', 'G5 用户原话签字', '仅 @qa', 'W9', '脚本通过', '独立双盲通过', '容器回读')
  assert.equal(steps.get('accept').edges.get('退回合成'), 'master')
  assert.equal(steps.get('draft-choice').edges.get('仅完成封卷'), 'done')
  assert.equal(steps.get('draft-check').edges.get('返修草稿'), 'draft')
})

test('blind sessions receive only anonymous media in isolation and require two reports', () => {
  for (const [route, source, watch, audit] of [['novel', 'master', 'watch', 'audit'], ['pixel', 'cut', 'listen-blind', 'challenge']]) {
    const { steps } = load(route)
    for (const id of [watch, audit]) {
      evidence(steps, id, '只读盲审', '匿名', '禁读源码', '作者说明', '记忆')
      assert.ok(steps.get(id).reviews.includes(source))
      assert.ok(!reachable(steps, 'scope', id).has('accept'))
    }
    evidence(steps, watch, 'W8b')
    evidence(steps, audit, 'W8a', 'W8b 报告')
    assert.ok(steps.get(audit).reviews.includes(watch))
  }
})

test('pixel preserves the locked track, measured checks and approval for local covers', () => {
  const { steps } = load('pixel')
  requires(steps, 'cut', 'listen', 'look-choice')
  requires(steps, 'cover', 'accept', 'cover-choice')
  evidence(steps, 'flow', 'pixel-mv.md', '授权', '人物、书名标、朱印')
  evidence(steps, 'timecode', '不得替换锁定音源')
  evidence(steps, 'cut', '§七、§八', '≤1 帧', '首 3 秒无黑屏', '歌词无遮挡', '无白线、频闪')
  evidence(steps, 'listen-blind', '黑底')
  evidence(steps, 'cover', 'P1/P2 三尺寸零 AI 像素封面', '1:1 合集')
})

test('LAB and manual retries require a new explicit decision and stay out of production', () => {
  for (const [route, action, gate] of [['lab', 'refine', 'decision'], ['manual', 'execute', 'confirm']]) {
    const { steps, file } = load(route)
    requires(steps, action, gate)
    for (const [id, step] of steps) {
      if ([...step.edges.values()].includes(action)) assert.equal(id, gate)
    }
    assert.doesNotMatch(file, /episode_state|STATE\.json|GATE\.md/)
    assert.match(file, /自动调度/)
    if (route === 'lab') {
      evidence(steps, 'preview', 'cycles-lab.md', 'worldsmith-3d-cinema', '低采样单帧')
      evidence(steps, action, '禁止本机多帧', '已授权 Colab', '实际设备', '采样', '耗时', '回传', '释放')
    } else {
      evidence(steps, 'plan', '不派单')
      evidence(steps, action, '单一角色', '保留源文件', '禁止自动返修')
      assert.equal(steps.get('accept').edges.get('返修并重新确认'), 'plan')
    }
  }
})
