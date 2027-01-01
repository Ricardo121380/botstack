import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { delivery, boundDelivery, directory, batchDecisions } from '../src/delivery.ts'
import { compareOutcomes } from '../src/outcomes.ts'
import { screen, retime } from '../src/media.ts'
import { preflight, passed } from '../src/preflight.ts'
import { route, contractFor, goalLimit } from '../src/workflow.ts'
import { lintPolicyText } from '../src/policy.ts'
import { readEpisode } from '../src/episode.ts'
import { skillText, kits } from '../src/library.ts'
const pin = 'a'.repeat(64),
  other = 'c'.repeat(64)
const sample = {
  role: 'writer',
  revision: 2,
  state: 'demo/plan/STATE.json',
  policyHash: pin.slice(0, 12),
  change: 'Offer a subtitle option',
  scope: 'One phrase',
  locks: 'Keep the draft unchanged',
  evidence: 'Timecode and reading',
  stop: 'Any lost intent',
}
test('desk choices preserve on-demand writers, a separate judge and unknown roles', () => {
  const bots = {
    a: { id: 'a', role: 'coordinator' },
    b: { id: 'b', role: 'judge' },
    c: { id: 'c', role: 'audio' },
    d: { id: 'd', role: 'writer' },
    e: { id: 'foreign', role: 'research' },
    f: { id: 'unlisted', role: 'other' },
  }
  const roster = ['a', 'b', 'c', 'd', 'unlisted']
  assert.deepEqual(
    directory({ bots }, roster).map((x) => x.lane),
    ['front', 'independent', 'specialist', 'on-demand'],
  )
  assert.equal(
    directory({ bots: { ...bots, x: { id: 'b', role: 'coordinator' } } }, roster).some(
      (x) => x.id === 'b',
    ),
    false,
  )
  assert.deepEqual(directory({}, roster), [])
  for (const key of ['lead', 'writing', 'picture', 'sound', 'review', 'release']) {
    assert.ok(kits[key].length > 0)
    for (const s of kits[key]) assert.ok(skillText(s).includes('name: ' + s))
  }
})
test('formal copy stays with its writer', () => {
  const x = delivery(sample)
  assert.equal(x.role, 'coordinator')
  assert.equal(x.action, 'inline')
  assert.equal(x.approved, false)
  for (const flag of [{ complex: true }, { formal: true }, { change: 'Full script' }])
    assert.equal(delivery({ ...sample, ...flag }).role, 'writer')
  const judge = delivery({ ...sample, role: 'judge' })
  assert.equal(judge.lane, 'independent')
  assert.doesNotMatch(judge.text, /STATE\.json/)
  assert.match(judge.text, /Return one result to the original task\. No additional sends\./)
  assert.doesNotMatch(x.text, /original task/)
  assert.doesNotMatch(judge.text, /--id|--from|--to/)
  assert.ok(delivery({ ...sample, role: 'audio' }).bytes <= 1600)
  assert.throws(() => delivery({ ...sample, role: 'judge', evidence: 'review src/assembly' }))
  assert.throws(() => delivery({ ...sample, role: 'judge', scope: 'author notes' }))
  for (const patch of [
    { scope: '' },
    { state: '../plan/STATE.json' },
    { state: 'a/../STATE.json' },
    { locks: '\nno' },
    { role: 'admin' },
    { role: ['audio'] },
    { formal: 1 },
    { evidence: 'token=' + 'x'.repeat(48) },
    { revision: -1 },
    { policyHash: 'abc' },
    { change: '样'.repeat(498) },
  ])
    assert.throws(() => delivery({ ...sample, ...patch }))
  const blocked = delivery({ ...sample, prior: [pin, pin], fingerprint: pin })
  assert.equal(blocked.action, 'escalate')
  assert.equal(blocked.bytes, Buffer.byteLength(blocked.text))
  assert.equal(delivery({ ...sample, prior: [pin, pin], fingerprint: other }).action, 'inline')
  assert.equal(
    passed(preflight('draft_handoff', { ...sample, prior: [pin, pin], fingerprint: pin }).verdict),
    false,
  )
  const { state, ...fields } = sample
  const bound = boundDelivery(fields, 'demo', 2, pin, other)
  assert.equal(bound.bound, true)
  assert.ok(bound.text.includes(other))
  assert.ok(bound.text.includes(state))
  assert.throws(() => boundDelivery(fields, 'demo', 3, pin, other))
  assert.throws(() => boundDelivery(fields, 'demo', 2, other, pin))
  assert.throws(() => boundDelivery(sample, 'demo', 2, pin, other))
})
test('approvals never merge even within a single revision', () => {
  const x = {
    owner: 'A',
    revision: 2,
    project: 'sample',
    gate: 'art',
    kind: 'choice',
    question: 'Which option?',
    recommendation: 'A',
  }
  const req = [
    x,
    { ...x, question: 'First or last?' },
    ...['B', 'C'].map((owner) => ({ ...x, owner })),
    { ...x, gate: 'ship' },
    { ...x, revision: 3 },
    { ...x, project: 'two' },
    ...['A', 'A'].map((owner) => ({ ...x, owner, kind: 'approval' })),
  ]
  const sets = batchDecisions(req)
  assert.equal(sets.length, 8)
  assert.equal(sets[0].choices.length, 2)
  assert.equal(sets.filter((x) => x.kind === 'approval').length, 2)
  assert.ok(sets.every((x) => !x.approved))
  assert.equal(
    sets.reduce((n, x) => n + x.choices.length, 0),
    req.length,
  )
  assert.throws(() => batchDecisions([]))
  assert.throws(() => batchDecisions([{ ...x, question: '' }]))
})
test('original timeline accumulation preserves edit boundaries and flags removed anchors', () => {
  const x = {
    fps: 25,
    edits: [
      { frame: 525, delta: -3 },
      { frame: 250, delta: 8 },
    ],
    anchors: [200, 250, 400, 524, 525, 527, 528, 700],
  }
  const y = retime(x)
  assert.deepEqual(
    y.anchors.map((s) => s.delta),
    [0, 8, 8, 8, undefined, undefined, 5, 5],
  )
  assert.equal(y.anchors.at(-1).milliseconds, 200)
  assert.equal(y.anchors[2].milliseconds, 320)
  assert.equal(y.anchors[4].deleted, true)
  assert.equal(y.observations, 0)
  for (const patch of [
    { fps: 0 },
    { fps: NaN },
    { anchors: [] },
    { anchors: [2, 2] },
    { edits: [...x.edits, { frame: 526, delta: 1 }] },
    { edits: [{ frame: 2, delta: 0 }] },
  ])
    assert.throws(() => retime({ ...x, ...patch }))
})
const p = {
  id: 'sync',
  revision: 1,
  artifact: pin,
  checks: 3,
  failed: 0,
  exit: 0,
  probeHash: other,
  controlHash: other,
  controlFailed: true,
  controlExit: 1,
  controlId: 'sync',
  restoredExit: 0,
}
const good = {
  revision: 1,
  author: 'maker',
  reviewer: 'checker',
  blind: true,
  artifact: pin,
  required: ['sync'],
  probes: [p],
}
test('no samples cannot pass screening', () => {
  const v = screen(good)
  assert.equal(v.verdict, 'ready-for-review')
  assert.equal(v.executed, false)
  assert.equal(v.approved, false)
  assert.equal(screen({ ...good, probes: [] }).verdict, 'unverified')
  for (const patch of [
    { checks: 0 },
    { artifact: other },
    { failed: 1 },
    { revision: 0 },
    { checks: true },
    { exit: 1 },
    { controlId: 'else' },
    { controlExit: 3 },
    { probeHash: pin },
    { controlFailed: false },
    { restoredExit: 1 },
  ])
    assert.equal(screen({ ...good, probes: [{ ...p, ...patch }] }).verdict, 'blocked')
  for (const patch of [
    { reviewer: 'MAKER' },
    { blind: false },
    { probes: [p, p] },
    { probes: [{ ...p, id: 'bogus' }] },
  ])
    assert.equal(screen({ ...good, ...patch }).verdict, 'blocked')
  assert.throws(() => screen({ ...good, required: [] }))
  assert.equal(screen({ ...good, required: ['sync', 'continuity'] }).verdict, 'unverified')
})
test('missing usage never counts as savings and unequal quality blocks a cheap arm', () => {
  const a = {
    matched: pin,
    owner: 10,
    characters: [10, 20],
    tokens: 100,
    stalled: 10,
    quality: 88,
    criticalMisses: 0,
    approvedByOwner: true,
    independent: true,
  }
  const b = { ...a, owner: 6, characters: [6, 9], tokens: 75, stalled: 7 }
  const compare = (patch) => compareOutcomes({ baseline: [a], candidate: [{ ...b, ...patch }] })
  assert.equal(compare({}).verdict, 'threshold-met')
  assert.equal(compare({ tokens: 76 }).verdict, 'below-target')
  for (const patch of [{ tokens: null }, { tokens: 0 }, { characters: [] }, { stalled: null }])
    assert.equal(compare(patch).verdict, 'unverified')
  for (const patch of [
    { quality: 87 },
    { criticalMisses: 1 },
    { approvedByOwner: false },
    { independent: false },
  ])
    assert.equal(compare(patch).verdict, 'blocked')
  assert.throws(() => compare({ matched: other }))
  assert.throws(() => compare({ tokens: -1 }))
  assert.throws(() => compareOutcomes({ baseline: [a, a], candidate: [b, b] }))
  assert.throws(() => compareOutcomes({ baseline: [], candidate: [] }))
})
test('portable commands return explicit exits and never execute submitted scripts', () => {
  function run(kind, x) {
    return spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../../../scripts/check.mjs', import.meta.url)), kind],
      { encoding: 'utf8', input: JSON.stringify(x) },
    )
  }
  assert.equal(run('screen_export', good).status, 0)
  assert.equal(run('screen_export', { ...good, probes: [] }).status, 2)
  assert.equal(run('screen_export', { ...good, required: [] }).status, 1)
  assert.equal(run('draft_handoff', sample).status, 0)
  assert.equal(run('no-such-check', {}).status, 1)
  assert.equal(run('retime', { fps: 25, anchors: [5], edits: [{ frame: 1, delta: 1 }] }).status, 0)
})
test('obsolete mentions and explicit assignments on the same line stay distinct', () => {
  const policy = { bannedModels: ['former', 'past'] }
  for (const s of [
    '常规禁 former、past',
    '由 `former` 切换为 safe',
    '`former` 已淘汰',
    'former 禁用',
    'old `past` deprecated',
    'avoid former',
  ])
    assert.deepEqual(lintPolicyText(s, policy), [], s)
  for (const s of [
    '--model former 禁用',
    '由 `former` 切换为 past',
    '使用 former，停用 past',
    '常规禁 former、past；model=former',
    'model=past 已淘汰',
  ])
    assert.ok(lintPolicyText(s, policy).length, s)
})
test('measured frames bind both file digests and expected media without exporting paths', () => {
  const media = {
    width: 160,
    height: 90,
    hasAudio: true,
    fileSizeBytes: 8500,
    durationSec: 3,
    fps: 30,
  }
  const spec = { ...media, artifact: pin, probeHash: other, revision: 2, minimumFrames: 4 }
  const report = {
    media,
    sourcePath: 'private marker',
    schemaVersion: '1.0',
    tonal: { sampledFrames: 6 },
  }
  const observed = {
    report,
    revision: 2,
    probeHash: other,
    artifactBefore: pin,
    artifactAfter: pin,
    exit: 0,
  }
  const run = (patch) =>
    preflight('check_media', { expected: spec, observed: { ...observed, ...patch } })
  const pass = run({})
  assert.equal(pass.verdict, 'measurement-consistent')
  assert.equal(pass.samples, 6)
  assert.equal(pass.approved, false)
  assert.doesNotMatch(JSON.stringify(pass), /private marker/)
  for (const patch of [
    { revision: 1 },
    { exit: 2 },
    { probeHash: pin },
    { artifactBefore: other },
    { artifactAfter: other },
    { report: null },
    { report: { ...report, media: { ...media, hasAudio: false } } },
    { report: { ...report, media: { ...media, width: 89 } } },
    { report: { ...report, media: { ...media, fps: 29.97 } } },
    { report: { ...report, media: { ...media, durationSec: 4 } } },
    { report: { ...report, tonal: { sampledFrames: 0 } } },
    { report: { ...report, tonal: { sampledFrames: 100 } } },
  ])
    assert.equal(run(patch).verdict, 'blocked')
  assert.equal(preflight('check_media', { expected: spec }).verdict, 'blocked')
  assert.throws(() => preflight('check_media', { expected: { ...spec, minimumFrames: 0 } }))
})
test('a mixed handoff preserves an explicit desk and abstains on conflicting headings', () => {
  const payload =
    '\nplan/STATE.json\n' + 'Previously checked audio, camera axis and video export. '.repeat(15)
  for (const [head, desk] of [
    ['[writer] Only one dialogue line', 'writer'],
    ['role: artist', 'artist'],
    ['# Audio pass', 'audio'],
    ['[judge] Render', 'judge'],
    ['# Blind QC', 'judge'],
  ]) {
    const v = route(head + payload)
    assert.equal(v.desk, desk)
  }
  const q = '# Audio and visual' + payload
  assert.equal(route(q).source, 'ambiguous')
  assert.equal(route(q).desk, undefined)
  assert.deepEqual(route(q).suggestedTools, [])
  assert.match(contractFor(q), /Keep the assigned role/)
  assert.equal(route(q, 'sound-sync').desk, 'audio')
  assert.equal(route('[writer] ' + payload, 'perf-issue').playbook, 'perf-issue')
  assert.match(contractFor('X'.repeat(14500) + ' do not modify ' + 'z'.repeat(7700)), /Read only/)
  assert.equal(route('A'.repeat(6000) + ' fix a regression').playbook, 'bug-fix')
})
test('blind view omits source notes, transcripts and private directories', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'blind-draft-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  mkdirSync(join(work, 'plan'))
  const latestArtifacts = [
    'draft.md',
    'private/screen.mp4',
    'source/edit.mov',
    'src/edit.png',
    'notes.json',
    'cut.mp4',
    'out/view.jpg',
    'author/screen.png',
    '/tmp/file.png',
  ]
  writeFileSync(
    join(work, 'plan', 'STATE.json'),
    JSON.stringify({ rev: 0, policyHash: pin, latestArtifacts }),
  )
  assert.deepEqual(readEpisode(work, 'blind').state.latestArtifacts, ['cut.mp4', 'out/view.jpg'])
})
test('resident cost excludes topics and never proposes deleting a directive', async () => {
  const { residentAudit } = await import('../src/resident.ts')
  const fact = 'A topic already contains this exact non-directive fact.'
  const directive = 'Never edit the approved master after its release.'
  const text = '- [2026-01-02] ' + fact + ' · from: thread\n- ' + directive + '\n- text'
  const docs = [
    { name: 'SOUL.md', text: 'one' },
    { name: 'MEMORY.md', text },
    { name: 'daily-2', text: fact + '\n' + directive },
    { name: 'daily-3', text: fact },
  ]
  const r = residentAudit(docs)
  assert.equal(r.residentBytes, 3 + Buffer.byteLength(text))
  assert.equal(r.covered, 1)
  assert.deepEqual(r.reviewLines, [1])
  assert.equal(r.topics, 2)
  assert.ok(!JSON.stringify(r).includes(fact))
  assert.equal(residentAudit([]).residentBytes, null)
})

test('resident scan discloses bounded partial coverage', async () => {
  const { residentAudit } = await import('../src/resident.ts')
  const r = residentAudit([
    {
      name: 'MEMORY.md',
      text: Array.from({ length: 257 }, (_, i) => '- A sufficiently long unmatched note ' + i).join(
        '\n',
      ),
    },
    { name: 'daily-1', text: 'x'.repeat(524288) },
  ])
  assert.equal(r.partial, true)
  assert.equal(r.covered, 0)
})

test('specialist returns distinguish a proposal from a measured check', () => {
  const report = (patch) =>
    preflight('draft_report', {
      role: 'audio',
      status: 'checked',
      revision: 2,
      expectedRevision: 2,
      artifact: pin,
      expectedArtifact: pin,
      observed: 4,
      change: 'Rechecked export',
      evidence: 'Four cuts within one frame',
      blocker: null,
      next: 'Independent review',
      ...patch,
    })
  assert.equal(report({ observed: 0 }).verdict, 'blocked')
  assert.equal(report({ observed: null }).verdict, 'blocked')
  assert.equal(report({ expectedRevision: 1 }).verdict, 'blocked')
  assert.equal(report({ expectedArtifact: other }).verdict, 'blocked')
  assert.equal(report({ blocker: 'Missing follow-up' }).verdict, 'blocked')
  assert.equal(report({ role: 'writer', status: 'proposed', observed: null }).verdict, 'proposal')
  assert.throws(() => report({ status: 'blocked' }))
  assert.throws(() => report({ role: 'coordinator' }))
  assert.throws(() => report({ role: 'judge', status: 'approved' }))
  const x = report({})
  assert.ok(x.text.includes(pin))
  assert.equal(x.verdict, 'reported')
  assert.equal(x.approved || x.dispatched || x.executed, false)
})

test('small copy respects output-only constraints without assigning a skill', async () => {
  const { sharpen } = await import('../src/workflow.ts')
  for (const text of [
    '两行对白候选，只给对白和动作',
    '改一句旁白，不加解释',
    'Rewrite one line of dialogue only.',
  ]) {
    const p = route(text)
    assert.equal(p.desk, 'coordinator')
    assert.deepEqual(p.skills, [])
    assert.ok(p.inline)
    assert.deepEqual(p.suggestedTools, [])
    const header = contractFor(text)
    assert.match(header, /Draft inline/)
    assert.doesNotMatch(header, /probe|evidence|Identify intention|verify_empirically/)
    assert.ok(!sharpen(text).prompt.includes('observation'))
    assert.ok(Buffer.byteLength(header) < 150)
  }
  assert.deepEqual(kits.lead, ['delivery-lead'])
  assert.match(contractFor('只读，给两行对白'), /Read only/)
  for (const text of [
    '[writer] 两行对白',
    '独立审读两行对白',
    '正式落稿一行台词',
    '用指定工具核对一句对白',
    '只在文件中改一句对白',
    '验收成片中两行对白',
    'Give a line of dialogue after a tool check',
    '[judge] 复核一句旁白',
    '仅验证一句旁白',
  ]) {
    assert.ok(!route(text).inline, text)
    assert.doesNotMatch(contractFor(text), /Draft inline/)
  }
})

test('a single missing handoff in a multi-delivery comparison leaves the median unverified', () => {
  const a = {
    matched: pin,
    owner: 10,
    tokens: 400,
    stalled: 10,
    characters: [100, 101],
    independent: true,
    quality: 80,
    criticalMisses: 0,
    approvedByOwner: true,
  }
  const b = { ...a, owner: 6, tokens: 300, stalled: 7, characters: [50] }
  const group = (characters) =>
    compareOutcomes({
      baseline: [a, { ...a, matched: other }],
      candidate: [b, { ...b, matched: other, characters }],
    })
  assert.equal(group([]).verdict, 'unverified')
  assert.equal(group([50]).verdict, 'threshold-met')
  assert.equal(group([51]).verdict, 'below-target')
})

const copy = {
  kind: 'copy',
  limits: { variants: 2, lines: 2, beats: 1, forbidden: ['inside', 'none'] },
  reply: {
    variants: [
      { lines: ['Are you ready?', 'Almost.'], beats: ['Open the book.'], cue: 'Broken seal.' },
      { lines: ['Finished?', 'Just now.'], beats: ['Fold the map.'], cue: 'Blank page.' },
    ],
  },
}
const clearance = {
  kind: 'clearance',
  reply: {
    approver: 'Festival host',
    rights: { owner: 'Licensing', evidence: 'grant-12', next: 'Check dates' },
    access: { owner: 'Operator', evidence: 'receipt-4', observed: 2, next: 'Confirm the route' },
    decision: 'Send for approval',
    titles: ['Daylight', 'Outdoors'],
    covers: ['River', 'Archive'],
    hold: 'Draft only',
  },
}
const check = (input) => preflight('check_return', input)
test('copy checks each variant against caller limits', () => {
  const good = check(copy)
  assert.equal(good.verdict, 'ready-for-review')
  assert.equal(good.approved, false)
  for (const beats of [[], ['First', 'Second']]) {
    const bad = structuredClone(copy)
    bad.reply.variants[1].beats = beats
    assert.equal(check(bad).verdict, 'blocked')
    assert.deepEqual(check(bad).problems, ['Variant 2 · expected 1 action entries'])
  }
  for (const patch of [
    { cue: '  ' },
    { lines: ['first'] },
    { lines: ['A', 'B\nC'] },
    { lines: ['A', 'Ｎｏｎｅ'] },
    { beats: ['I\u200BnSIDE'] },
    { beats: [null] },
    { actor: 'unexpected' },
    { ...copy.reply.variants[0], cue: 'Same copy, different caption' },
  ]) {
    const bad = structuredClone(copy)
    Object.assign(bad.reply.variants[1], patch)
    assert.equal(check(bad).verdict, 'blocked')
  }
  const single = {
    kind: 'copy',
    limits: { ...copy.limits, variants: 1, beats: 0 },
    reply: { variants: [{ lines: ['Ready?', 'I am.'], beats: [], cue: 'Pause.' }] },
  }
  assert.equal(check(single).verdict, 'ready-for-review')
  assert.equal(check({ ...single, reply: copy.reply }).verdict, 'blocked')
  assert.equal(check({ ...single, reply: null }).verdict, 'blocked')
  assert.equal(check({ ...single, reply: { ...single.reply, limits: {} } }).verdict, 'blocked')
})
test('clearance requires both owners and an independent approval field', () => {
  const good = check(clearance)
  assert.equal(good.verdict, 'ready-for-review')
  assert.deepEqual(
    [good.approved, good.executed, good.dispatched, good.modelCalls],
    [false, false, false, 0],
  )
  assert.doesNotMatch(JSON.stringify(good), /grant-12|receipt-4/)
  const withFields = (patch) => check({ ...clearance, reply: { ...clearance.reply, ...patch } })
  for (const key of ['rights', 'access']) {
    const proof = clearance.reply[key]
    for (const patch of [
      { owner: 'TBD' },
      { owner: '' },
      { next: null },
      { evidence: null },
      { evidence: 'pending' },
      { evidence: false },
    ]) {
      assert.equal(withFields({ [key]: { ...proof, ...patch } }).verdict, 'blocked')
    }
    assert.equal(withFields({ [key]: null }).verdict, 'blocked')
  }
  for (const patch of [
    { approver: undefined },
    { approver: '待定' },
    { hold: ' ' },
    { decision: '' },
    { titles: ['A', 'a'] },
    { covers: ['One'] },
  ])
    assert.equal(withFields(patch).verdict, 'blocked')
  for (const observed of [undefined, null, 0, -1, 1.5, '1']) {
    const bad = withFields({ access: { ...clearance.reply.access, observed } })
    assert.equal(bad.verdict, 'blocked')
    assert.deepEqual(bad.problems, ['No measured end-to-end access'])
  }
})
test('drafting return instructions never includes the reply or changes approval', () => {
  for (const input of [copy, clearance]) {
    const result = preflight('return_request', input)
    assert.equal(result.verdict, 'plan')
    assert.match(result.text, input === copy ? /variants array of length 2/ : /approver/)
    assert.doesNotMatch(result.text, /receipt-4|Broken seal/)
    assert.deepEqual(
      [result.approved, result.executed, result.dispatched, result.modelCalls],
      [false, false, false, 0],
    )
  }
  for (const patch of [
    { variants: 0 },
    { lines: 0, beats: 0 },
    { lines: 1.2 },
    { beats: 17 },
    { forbidden: [''] },
    { forbidden: ['token=' + 'x'.repeat(16)] },
  ]) {
    const input = { ...copy, limits: { ...copy.limits, ...patch } }
    assert.throws(() => check(input))
    assert.throws(() => preflight('return_request', input))
  }
  assert.throws(() => check({ ...copy, kind: 'unrecognized' }))
  assert.throws(() => check({ ...clearance, approved: true }))
})
