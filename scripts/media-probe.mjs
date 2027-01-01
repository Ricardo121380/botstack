// A deterministic calibration fixture. These flashes and sample impulses are test markers.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { retime, screen } from '@botstack/core/media'

const fps = 25,
  hz = 48000,
  samples = hz / fps,
  frames = 750,
  pixels = 64 * 48
const plan = retime({
  fps,
  edits: [
    { frame: 250, delta: 8 },
    { frame: 525, delta: -3 },
  ],
  anchors: [200, 400, 700],
})
const old = [200, 400, 700],
  expected = [200, 408, 705]
assert.deepEqual(
  plan.anchors.map((x) => x.target),
  expected,
)
assert.deepEqual(
  plan.anchors.map((x) => x.milliseconds),
  [0, 320, 200],
)
const dir = mkdtempSync(join(tmpdir(), 'botstack-markers-'))
const fp = (x) => createHash('sha256').update(x).digest('hex')
const digest = () => fp(readFileSync(new URL(import.meta.url)))
function ffmpeg(args) {
  const invocation = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], {
    maxBuffer: 8 * 1024 * 1024,
  })
  if (invocation.status !== 0)
    throw Error('ffmpeg with FFV1 and PCM support is required for this optional calibration.')
  return invocation.stdout
}
function fixture(label, onsets) {
  const video = Buffer.alloc(frames * pixels),
    audio = Buffer.alloc(samples * frames * 2)
  for (const f of expected) video.fill(255, pixels * f, pixels * (f + 1))
  for (const f of onsets) audio.writeInt16LE(16000, 2 * f * samples)
  const file = join(dir, label + '.mkv')
  writeFileSync(join(dir, 'markers.raw'), video)
  writeFileSync(join(dir, 'pulses.raw'), audio)
  ffmpeg([
    '-f',
    'rawvideo',
    '-pix_fmt',
    'gray',
    '-s:v',
    '64x48',
    '-r',
    String(fps),
    '-i',
    join(dir, 'markers.raw'),
    '-f',
    's16le',
    '-ar',
    String(hz),
    '-ac',
    '1',
    '-i',
    join(dir, 'pulses.raw'),
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'ffv1',
    '-c:a',
    'pcm_s16le',
    '-f',
    'matroska',
    file,
  ])
  return file
}
function observe(file) {
  const v = ffmpeg(['-i', file, '-map', '0:v:0', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'])
  const a = ffmpeg([
    '-i',
    file,
    '-map',
    '0:a:0',
    '-ac',
    '1',
    '-ar',
    String(hz),
    '-f',
    's16le',
    'pipe:1',
  ])
  assert.equal(v.length, pixels * frames)
  assert.equal(a.length, samples * frames * 2)
  const flashes = [],
    hits = []
  for (let f = 0; f < frames; f++) if (v[f * pixels] > 200) flashes.push(f)
  for (let i = 0; i < a.length; i += 2) if (a.readInt16LE(i) > 12000) hits.push(i / 2 / samples)
  assert.deepEqual(flashes, expected)
  assert.equal(hits.length, flashes.length)
  return hits.map((hit, i) => hit - flashes[i])
}
function probe(offsets) {
  assert.deepEqual(offsets, [0, 0, 0], 'sync-offset')
}
try {
  const hash = digest(),
    exported = fixture(
      'aligned',
      plan.anchors.map((x) => x.target),
    ),
    control = fixture('unchanged', old)
  const artifact = fp(readFileSync(exported))
  const before = observe(exported)
  probe(before)
  const oldOffsets = observe(control)
  assert.deepEqual(oldOffsets, [0, -8, -5])
  assert.throws(() => probe(oldOffsets), { code: 'ERR_ASSERTION', message: /sync-offset/ })
  const restored = observe(exported)
  probe(restored)
  assert.equal(fp(readFileSync(exported)), artifact)
  assert.equal(hash, digest())
  const receipt = {
    revision: 1,
    author: 'fixture',
    reviewer: 'separate-fixture',
    blind: true,
    artifact,
    required: ['sync-offset'],
    probes: [
      {
        id: 'sync-offset',
        revision: 1,
        artifact,
        checks: before.length,
        failed: 0,
        exit: 0,
        controlExit: 1,
        controlId: 'sync-offset',
        controlFailed: true,
        probeHash: hash,
        controlHash: digest(),
        restoredExit: 0,
      },
    ],
  }
  const checked = screen(receipt)
  assert.equal(checked.verdict, 'ready-for-review')
  assert.equal(checked.approved, false)
  console.log(
    JSON.stringify({
      fixture: true,
      frames,
      fps,
      hz,
      before,
      negative: oldOffsets,
      restored,
      probeHash: hash,
      artifact,
      receiptCheck: checked.verdict,
      approved: checked.approved,
    }),
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
