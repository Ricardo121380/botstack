import { assess, type Trial, type Run } from './quality.ts'
export const variants = ['baseline', 'lean', 'full'] as const
export const thresholds = {
  minTasks: 6,
  maxGap: 20,
  maxTaskLoss: 10,
  maxMeanLossVsFull: 5,
  minGainVsBase: 0,
  maxBaseRatio: 1.5,
  maxFullRatio: 0.8,
} as const
export type Variant = (typeof variants)[number]
export type BudgetTrial = Omit<Trial, 'runs'> & {
  runs: (Omit<Run, 'arm'> & { arm: Variant; schemas: number })[]
}

export function nextTurn(spent: (number | null)[], cap: number, reserve = 0) {
  if (!Number.isSafeInteger(cap) || cap < 1) throw Error('Invalid token budget')
  if (!Number.isSafeInteger(reserve) || reserve < 0 || reserve > cap)
    throw Error('Invalid turn reserve')
  let total = 0
  for (const n of spent) {
    if (n === null || !Number.isSafeInteger(n) || n <= 0)
      throw Error('Missing or invalid ACP usage')
    total += n
    if (!Number.isSafeInteger(total)) throw Error('Invalid usage sum')
  }
  if (total >= cap) throw Error('Budget reached before next turn')
  if (cap - total < reserve) throw Error('Insufficient remaining budget for turn reserve')
  return cap - total
}

export function budget(trial: BudgetTrial) {
  const { runs } = trial
  const paired = assess({
    ...trial,
    runs: runs.map((r) => {
      if (
        !variants.includes(r.arm) ||
        !Number.isSafeInteger(r.schemas) ||
        r.schemas < 0 ||
        (r.arm !== 'full' && (r.reads || r.calls || r.schemas))
      )
        throw Error('Invalid budget arm or lookup')
      return {
        ...r,
        arm: r.arm === 'lean' ? 'skills' : r.arm === 'full' ? 'companion' : 'baseline',
      }
    }),
  })
  if (paired.pairs < thresholds.minTasks) throw Error('Incomplete holdout')
  const scores = new Map<string, number>()
  for (const round of trial.rounds)
    for (const g of round.grades)
      scores.set(g.id, (scores.get(g.id) ?? 0) + g.marks.filter(Boolean).length * 10)
  const groups = variants.map((arm, i) => {
    const rows = runs.filter((r) => r.arm === arm)
    const total = rows.some((r) => r.tokens === null)
      ? null
      : rows.reduce((s, r) => s + r.tokens!, 0)
    if (total !== null && (!Number.isSafeInteger(total) || total > Number.MAX_SAFE_INTEGER / 10))
      throw Error('Budget out of range')
    return { ...paired.results[i], arm, total, schemas: rows.reduce((s, r) => s + r.schemas, 0) }
  })
  const [base, lean, full] = groups
  const pairs = runs
    .filter((r) => r.arm === 'lean')
    .map((r) => {
      const points = (arm: Variant) =>
        scores.get(runs.find((x) => x.task === r.task && x.arm === arm)!.id)!
      return {
        task: r.task,
        baseline: points('baseline'),
        lean: points('lean'),
        full: points('full'),
      }
    })
  const reasons: string[] = []
  if (groups.some((g) => g.orderGap > thresholds.maxGap)) reasons.push('Order-sensitive grades')
  if (pairs.some((p) => Math.max(p.baseline, p.full) - p.lean > thresholds.maxTaskLoss))
    reasons.push('Single-task regression')
  const delta = (arm: 'baseline' | 'full') => pairs.reduce((s, p) => s + p.lean - p[arm], 0)
  if (
    delta('baseline') < thresholds.minGainVsBase * pairs.length ||
    delta('full') < -thresholds.maxMeanLossVsFull * pairs.length
  )
    reasons.push('Quality below target')
  let saving = null
  if (base.total === null || lean.total === null || full.total === null)
    reasons.push('Missing usage')
  else {
    saving = Math.round(1000 * (1 - lean.total / full.total)) / 10
    if (lean.total * 2 > base.total * 3) reasons.push('Over 1.5× baseline')
    if (lean.total * 5 > full.total * 4) reasons.push('Under 20% savings')
  }
  return {
    protocol: trial.protocol,
    author: paired.author,
    judge: paired.judge,
    groups,
    pairs,
    saving,
    reasons,
    decision: reasons.length ? 'review' : 'candidate',
  }
}
export type Budget = ReturnType<typeof budget>
