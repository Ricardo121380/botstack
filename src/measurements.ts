// Normalize a user's exported metrics. All source strings and raw probe payloads stay local.
import { sha } from './evidence.ts'
type Properties = {
  width: number
  height: number
  fps: number
  hasAudio: boolean
  fileSizeBytes: number
  durationSec: number
}
export type Measurements = {
  expected: Properties & {
    revision: number
    artifact: string
    probeHash: string
    minimumFrames: number
  }
  observed: {
    revision: number
    artifactBefore: string
    artifactAfter: string
    probeHash: string
    exit: number
    report: { schemaVersion: string; media: Properties; tonal: { sampledFrames: number } }
  }
}
const digest = (v: unknown) => typeof v === 'string' && sha.test(v)
const positive = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0
const integer = (n: unknown) => Number.isSafeInteger(n) && positive(n)
function valid(v: Properties) {
  return (
    v &&
    integer(v.width) &&
    integer(v.height) &&
    positive(v.fps) &&
    typeof v.hasAudio === 'boolean' &&
    integer(v.fileSizeBytes) &&
    positive(v.durationSec)
  )
}
export function measurements(input: Measurements) {
  const a = input?.expected,
    b = input?.observed
  if (
    !valid(a) ||
    !integer(a.minimumFrames) ||
    !Number.isSafeInteger(a.revision) ||
    a.revision < 0 ||
    !digest(a.artifact) ||
    !digest(a.probeHash)
  )
    throw Error('Provide a pinned, positive media specification')
  const problems: string[] = []
  const r = b?.report
  if (b?.exit !== 0) problems.push('Probe failed or did not run')
  if (b?.probeHash !== a.probeHash) problems.push('Probe fingerprint mismatch')
  if (
    !b ||
    b.revision !== a.revision ||
    a.artifact !== b.artifactBefore ||
    a.artifact !== b.artifactAfter
  )
    problems.push('Artifact or revision mismatch')
  if (r?.schemaVersion !== '1.0' || !valid(r?.media))
    problems.push('Incomplete or unsupported measurement')
  else {
    for (const key of ['width', 'height', 'hasAudio', 'fileSizeBytes'] as const)
      if (a[key] !== r.media[key]) problems.push(key + ' mismatch')
    if (Math.abs(r.media.fps - a.fps) > 0.001) problems.push('Frame rate mismatch')
    if (Math.abs(r.media.durationSec - a.durationSec) > 0.001) problems.push('Duration mismatch')
  }
  const count = r?.tonal?.sampledFrames
  if (!integer(count) || count < a.minimumFrames || count > Math.ceil(a.durationSec * a.fps))
    problems.push('Insufficient or impossible sample count')
  return {
    verdict: problems.length ? 'blocked' : 'measurement-consistent',
    samples: integer(count) ? count : null,
    problems,
    executed: false,
    approved: false,
  }
}
