// Compare captured matched work only. A chat's current window is not usage.
export const targets = { owner: 40, characters: 50, tokens: 25, stalled: 30 } as const
const keys = ['owner', 'characters', 'tokens', 'stalled'] as const
type Measure = (typeof keys)[number]
export type WorkSample = {
  matched: string
  owner: number | null
  characters: number[] | null
  tokens: number | null
  stalled: number | null
  quality: number
  criticalMisses: number
  approvedByOwner: boolean
  independent: boolean
}
const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0
const median = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}
export function compareOutcomes(input: { baseline: WorkSample[]; candidate: WorkSample[] }) {
  const { baseline: a, candidate: b } = input
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    !a.length ||
    a.length !== b.length ||
    a.length > 500
  )
    throw Error('Require 1–500 matched pairs')
  for (const group of [a, b]) {
    const seen = new Set<string>()
    for (const r of group) {
      if (
        !r ||
        typeof r.matched !== 'string' ||
        !/^[a-f0-9]{64}$/.test(r.matched) ||
        seen.has(r.matched) ||
        !count(r.quality) ||
        r.quality > 100 ||
        !count(r.criticalMisses) ||
        typeof r.independent !== 'boolean' ||
        typeof r.approvedByOwner !== 'boolean' ||
        [r.owner, r.tokens, r.stalled].some((x) => x !== null && !count(x)) ||
        (r.characters !== null &&
          (!Array.isArray(r.characters) ||
            r.characters.length > 1000 ||
            r.characters.some((x) => !count(x) || !x)))
      )
        throw Error('Invalid or repeated observation')
      seen.add(r.matched)
    }
  }
  const peers = new Map(a.map((r) => [r.matched, r]))
  const blockers = new Set<string>()
  for (const row of b) {
    const peer = peers.get(row.matched)
    if (!peer) throw Error('Different workload')
    if (!peer.independent || !row.independent) blockers.add('Independent review required')
    if (row.quality < peer.quality) blockers.add('Quality regressed')
    if (row.criticalMisses > peer.criticalMisses || row.criticalMisses)
      blockers.add('Critical miss')
    if (!row.approvedByOwner || !peer.approvedByOwner) blockers.add('Owner decision missing')
  }
  const value = (group: WorkSample[], key: Measure) => {
    if (group.some((r) => r[key] === null)) return null
    if (key === 'characters') {
      if (group.some((r) => !r.characters?.length)) return null
      const all = group.flatMap((r) => r.characters!)
      return all.length ? median(all) : null
    }
    if (key === 'tokens' && group.some((r) => r.tokens === 0)) return null
    const total = group.reduce((sum, r) => sum + r[key]!, 0)
    if (!count(total)) throw Error('Totals exceed safe range')
    return total
  }
  const metrics = keys.map((key) => {
    const baseline = value(a, key),
      candidate = value(b, key)
    const change = baseline && candidate !== null ? ((baseline - candidate) / baseline) * 100 : null
    const target = targets[key]
    return {
      key,
      baseline,
      candidate,
      target,
      reductionPct: change === null ? null : Math.round(change * 100) / 100,
      // Decide on raw counts, including halves from even-length medians.
      met:
        change === null
          ? null
          : BigInt(2 * candidate!) * 100n <= BigInt(2 * baseline!) * BigInt(100 - target),
    }
  })
  const verdict = blockers.size
    ? 'blocked'
    : metrics.some((x) => x.met === null)
      ? 'unverified'
      : metrics.every((x) => x.met)
        ? 'threshold-met'
        : 'below-target'
  return {
    verdict,
    pairs: a.length,
    metrics,
    blockers: [...blockers],
    approved: false,
    executed: false,
  }
}
