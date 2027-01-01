import { compare, family } from './core.ts'
import { sha } from './evidence.ts'
export const arms = ['baseline', 'skills', 'companion'] as const
export type Arm = (typeof arms)[number]
export type Run = {
  id: string
  task: string
  arm: Arm
  artifact: string
  tokens: number | null
  calls: number
  reads: number
}
export type Grade = { id: string; artifact: string; marks: boolean[] }
export type Round = { model: string; session: string; grades: Grade[] }
export type Trial = {
  protocol: string
  author: string
  order: string[]
  runs: Run[]
  rounds: Round[]
}
function average(xs: number[]) {
  return Math.round((xs.reduce((x, y) => x + y, 0) / xs.length) * 10) / 10
}
export function assess(trial: Trial) {
  const { protocol, author, order, runs, rounds } = trial
  if (
    typeof protocol !== 'string' ||
    !sha.test(protocol) ||
    !Array.isArray(runs) ||
    runs.length < 9 ||
    runs.length > 90 ||
    runs.length % 3 ||
    !Array.isArray(order) ||
    order.length !== runs.length ||
    new Set(order).size !== order.length ||
    rounds?.length !== 2
  )
    throw Error('Incomplete registration')
  const tasks = new Set(runs.map((r) => r.task))
  if (tasks.size * 3 !== runs.length || new Set(runs.map((r) => r.id)).size !== runs.length)
    throw Error('Duplicate or missing run')
  for (const r of runs) {
    if (
      !order.includes(r.id) ||
      typeof r.id !== 'string' ||
      typeof r.task !== 'string' ||
      typeof r.artifact !== 'string' ||
      !r.id ||
      !r.task ||
      !sha.test(r.artifact) ||
      !arms.includes(r.arm) ||
      ![r.calls, r.reads].every((x) => Number.isSafeInteger(x) && x >= 0) ||
      (r.tokens !== null && (!Number.isSafeInteger(r.tokens) || r.tokens <= 0)) ||
      (r.arm !== 'companion' && r.calls > 0) ||
      (r.arm === 'baseline' && r.reads > 0)
    )
      throw Error('Invalid or contaminated run')
  }
  const [a, b] = rounds
  if (
    typeof a.session !== 'string' ||
    typeof b.session !== 'string' ||
    !a.session ||
    !b.session ||
    a.session === b.session ||
    a.model !== b.model ||
    compare(author, a.model) !== 'different families'
  )
    throw Error('Require two fresh sessions with one independent judge')
  const scores = new Map<string, number[]>()
  for (const [pass, round] of rounds.entries()) {
    if (!Array.isArray(round.grades) || round.grades.length !== runs.length)
      throw Error('Missing grades')
    for (const [i, g] of round.grades.entries()) {
      const run = runs.find((r) => r.id === g.id)
      if (
        !run ||
        g.artifact !== run.artifact ||
        g.id !== order[pass ? order.length - 1 - i : i] ||
        !Array.isArray(g.marks) ||
        g.marks.length !== 5 ||
        !g.marks.every((m) => typeof m === 'boolean')
      )
        throw Error('Unbound grade or incorrect order')
      scores.set(run.id, [...(scores.get(run.id) || []), g.marks.filter(Boolean).length * 20])
    }
  }
  const results = arms.map((arm) => {
    const group = runs.filter((r) => r.arm === arm)
    if (group.length !== tasks.size || new Set(group.map((r) => r.task)).size !== tasks.size)
      throw Error('Require matched tasks')
    const pts = group.map((r) => scores.get(r.id)!)
    return {
      arm,
      n: group.length,
      mean: average(pts.map(average)),
      orderGap: average(pts.map(([x, y]) => Math.abs(x - y))),
      tokens: group.some((r) => r.tokens === null) ? null : average(group.map((r) => r.tokens!)),
      calls: group.reduce((s, r) => s + r.calls, 0),
      reads: group.reduce((s, r) => s + r.reads, 0),
      used: group.filter((r) => r.calls > 0).length,
    }
  })
  const [baseline, skills, companion] = results
  const reasons = []
  if (companion.mean < baseline.mean + 5 || companion.mean < skills.mean)
    reasons.push('No clear quality gain')
  if (results.some((g) => g.orderGap > 20)) reasons.push('Order-sensitive grades')
  if (companion.used < Math.ceil((tasks.size * 2) / 3)) reasons.push('Low tool uptake')
  if (baseline.tokens === null || companion.tokens === null) reasons.push('Missing usage')
  else if (companion.tokens > baseline.tokens * 1.5) reasons.push('Token cost exceeds budget')
  return {
    protocol,
    author: family(author),
    judge: family(a.model),
    results,
    reasons,
    decision: reasons.length ? 'review' : 'candidate',
    pairs: tasks.size,
  }
}
export type Quality = ReturnType<typeof assess>
