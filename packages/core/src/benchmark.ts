// A fixed-horizon descriptive gate. A null is a failed attempt, never a fast response.
export type Sample = {
  device: string
  endpoint: string
  mode: 'cold' | 'warm'
  unit: 'ms' | 's'
  statistic: 'p95'
  samples: (number | null)[]
}
export type Benchmark = {
  attempts: number
  reductionPct: number
  baseline: Sample
  candidate: Sample
}
export function nearest95(values: number[]) {
  return values.length
    ? [...values].sort((a, b) => a - b)[Math.ceil((95 * values.length) / 100) - 1]
    : null
}
function summarize(row: Sample) {
  if (
    !row ||
    !Array.isArray(row.samples) ||
    row.samples.length > 10000 ||
    !['cold', 'warm'].includes(row.mode) ||
    !['ms', 's'].includes(row.unit) ||
    row.statistic !== 'p95' ||
    ![row.device, row.endpoint].every(
      (v) => typeof v === 'string' && v.trim() && v.length <= 120,
    ) ||
    !Array.from(row.samples).every(
      (x) => x === null || (typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e12),
    )
  )
    throw Error('Use a p95 series with positive durations and null for each failed attempt')
  const values = row.samples.filter((v): v is number => v !== null)
  return {
    attempts: row.samples.length,
    failures: row.samples.length - values.length,
    successes: values.length,
    p95: nearest95(values),
  }
}
export function benchmark(input: Benchmark) {
  if (
    !input ||
    !Number.isInteger(input.attempts) ||
    input.attempts < 20 ||
    input.attempts > 10000 ||
    !Number.isFinite(input.reductionPct) ||
    input.reductionPct < 0 ||
    input.reductionPct >= 100
  )
    throw Error('Freeze 20–10000 attempts per arm and a reduction in [0,100)')
  const { attempts, reductionPct, baseline: b, candidate: c } = input
  const baseline = summarize(b),
    candidate = summarize(c)
  const problems: string[] = []
  const mismatch = (['device', 'endpoint', 'mode', 'unit'] as const).filter((k) => b[k] !== c[k])
  if (mismatch.length) problems.push('Mismatch · ' + mismatch.join(', '))
  if (baseline.attempts !== attempts) problems.push('Incomplete or extra baseline attempts')
  if (candidate.attempts !== attempts) problems.push('Finish the frozen sample count exactly')
  if (!baseline.successes || !candidate.successes)
    problems.push('No successful observations in one or both arms')
  const target = baseline.p95 === null ? null : (baseline.p95 * (100 - reductionPct)) / 100
  const comparable =
    !mismatch.length &&
    baseline.attempts === attempts &&
    candidate.attempts <= attempts &&
    baseline.p95 !== null
  const failed = comparable && candidate.failures > baseline.failures
  if (failed) problems.push('Failure count increased')
  const full = comparable && candidate.attempts === attempts && candidate.p95 !== null
  const missed = full && candidate.p95 !== null && target !== null && candidate.p95 > target
  if (missed) problems.push('p95 exceeds target')
  const verdict =
    mismatch.length ||
    baseline.attempts > attempts ||
    candidate.attempts > attempts ||
    failed ||
    missed
      ? 'blocked'
      : !full
        ? 'unverified'
        : 'threshold-met'
  return {
    verdict,
    executed: false,
    method: 'nearest-rank p95 of successful attempts',
    unit: b.unit,
    attempts,
    baseline,
    candidate,
    target: comparable ? target : null,
    problems,
    remaining: Math.max(0, attempts - candidate.attempts),
    note: 'Descriptive check only. Freeze conditions and sample count before collecting paired runs. No significance or release approval.',
  }
}
