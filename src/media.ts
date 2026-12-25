// Consume bounded, typed probe results. No path traversal, script launch or sign-off.
import { sha } from './evidence.ts'
export type Screening = {
  revision: number
  artifact: string
  reviewer: string
  author: string
  blind: boolean
  required: string[]
  probes: {
    id: string
    revision: number
    artifact: string
    checks: number
    failed: number
    controlFailed: boolean
    exit: number
    probeHash: string
    controlHash: string
    controlExit: number
    controlId: string
    restoredExit: number
  }[]
}
const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0
const tag = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(x)
const pin = (x: unknown) => typeof x === 'string' && sha.test(x)
export function screen(x: Screening) {
  if (
    !x ||
    !count(x.revision) ||
    !pin(x.artifact) ||
    !tag(x.author) ||
    !tag(x.reviewer) ||
    !Array.isArray(x.required) ||
    !x.required.length ||
    x.required.length > 64 ||
    !x.required.every(tag) ||
    new Set(x.required).size !== x.required.length ||
    !Array.isArray(x.probes) ||
    x.probes.length > 64
  )
    throw Error('Provide an artifact, identities and required probe IDs')
  const problems: string[] = []
  if (x.author.toLowerCase() === x.reviewer.toLowerCase() || x.blind !== true)
    problems.push('Independent blind reviewer required')
  const seen = new Set<string>()
  for (const p of x.probes) {
    if (!p || !tag(p.id) || !x.required.includes(p.id) || seen.has(p.id)) {
      problems.push('Unlisted or duplicate probe')
      continue
    }
    seen.add(p.id)
    if (p.revision !== x.revision || p.artifact !== x.artifact)
      problems.push(p.id + ' · wrong revision or artifact')
    if (!count(p.checks) || p.checks === 0 || p.failed !== 0 || p.exit !== 0)
      problems.push(p.id + ' · missing or failed observations')
    if (
      !pin(p.probeHash) ||
      p.probeHash !== p.controlHash ||
      p.controlFailed !== true ||
      p.controlExit !== 1 ||
      p.controlId !== p.id ||
      p.restoredExit !== 0
    )
      problems.push(p.id + ' · failing control not established')
  }
  const missing = x.required.filter((k) => !seen.has(k))
  return {
    verdict: problems.length ? 'blocked' : missing.length ? 'unverified' : 'ready-for-review',
    missing,
    problems,
    consistent: !problems.length && !missing.length,
    approved: false,
    executed: false,
  }
}
// Use the same reference timeline for every edit. Deletions begin at the named frame.
export type Retiming = { fps: number; edits: { frame: number; delta: number }[]; anchors: number[] }
export function retime(x: Retiming) {
  if (
    !x ||
    !Number.isFinite(x.fps) ||
    x.fps <= 0 ||
    x.fps > 1000 ||
    !Array.isArray(x.edits) ||
    !x.edits.length ||
    x.edits.length > 256 ||
    !Array.isArray(x.anchors) ||
    !x.anchors.length ||
    x.anchors.length > 512 ||
    !x.anchors.every(count) ||
    new Set(x.anchors).size !== x.anchors.length
  )
    throw Error('Provide a positive frame rate and distinct original anchors')
  const edits = [...x.edits]
  if (
    edits.some(
      (e) =>
        !e ||
        !count(e.frame) ||
        !Number.isSafeInteger(e.delta) ||
        e.delta === 0 ||
        !Number.isSafeInteger(e.frame + Math.abs(e.delta)),
    )
  )
    throw Error('Use nonzero signed edit lengths in frames')
  edits.sort((a, b) => a.frame - b.frame)
  for (let i = 0; i < edits.length; i++) {
    const p = edits[i - 1]
    if (p && edits[i].frame < p.frame + Math.max(1, -p.delta))
      throw Error('Ambiguous or overlapping edits')
  }
  const anchors = x.anchors.map((frame) => {
    if (edits.some((e) => e.delta < 0 && frame >= e.frame && frame < e.frame - e.delta))
      return { frame, deleted: true }
    const delta = edits.reduce((s, e) => (e.frame <= frame ? s + e.delta : s), 0)
    if (
      !Number.isSafeInteger(delta) ||
      !count(frame + delta) ||
      !Number.isFinite((delta * 1000) / x.fps)
    )
      throw Error('Invalid frame arithmetic')
    return {
      frame,
      delta,
      milliseconds: (delta * 1000) / x.fps,
      target: frame + delta,
      deleted: false,
    }
  })
  return { anchors, observations: 0, approved: false }
}
