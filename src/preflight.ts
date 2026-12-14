import { benchmark, type Benchmark } from './benchmark.ts'
import { verify } from './evidence.ts'
import { coordinate, type Team } from './team.ts'

// Run supplied data through the same gates as MCP. Omit repeated prompts and user text.
export function preflight(kind: string, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Supply a JSON object')
  if (kind === 'check_benchmark') {
    const { verdict, unit, attempts, baseline, candidate, target, remaining, problems } = benchmark(
      input as Benchmark,
    )
    return {
      verdict,
      modelCalls: 0,
      executed: false,
      unit,
      attempts,
      baseline,
      candidate,
      target,
      remaining,
      problems,
    }
  }
  if (kind === 'verify_empirically') {
    const { map, claim } = input as { map: unknown[]; claim?: string }
    if (!Array.isArray(map)) throw Error('Supply a Feature Map array')
    const { verdict, rows, gaps, problems, complete, claim: stage } = verify(map, claim)
    return { verdict, modelCalls: 0, executed: false, claim: stage, rows, complete, gaps, problems }
  }
  if (kind === 'coordinate_work') {
    const plan = coordinate(input as Team)
    const {
      status,
      waves,
      next,
      stop,
      pending,
      accepted,
      warnings,
      independent,
      reviewed,
      integration,
    } = plan
    return {
      verdict: status,
      modelCalls: 0,
      dispatched: false,
      waves,
      next,
      stop,
      pending,
      accepted,
      warnings,
      independent,
      reviewed,
      integration,
    }
  }
  throw Error('Use check_benchmark, verify_empirically or coordinate_work')
}
export function passed(verdict: string) {
  return verdict === 'threshold-met' || verdict === 'evidence-consistent'
}
