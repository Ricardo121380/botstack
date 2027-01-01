import { checkReturn, returnRequest, type ReturnCheck, type ReturnRequest } from './review.ts'
import { measurements, type Measurements } from './measurements.ts'
import { compareOutcomes } from './outcomes.ts'
import { type Screening, screen, type Retiming, retime } from './media.ts'
import {
  returnNote,
  type ReturnNote,
  delivery,
  batchDecisions,
  routeDecisionReply,
  type DecisionReply,
  type DeliveryOptions,
  type Delta,
  type Choice,
} from './delivery.ts'
import { benchmark, type Benchmark } from './benchmark.ts'
import { verify } from './evidence.ts'
import { coordinate, type Team } from './team.ts'

// Validate supplied data locally. Only explicit planning actions return a draft.
export function preflight(kind: string, input: unknown, opts?: { delivery?: DeliveryOptions }) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Supply a JSON object')
  if (kind === 'check_return') return checkReturn(input as ReturnCheck)
  if (kind === 'return_request') return returnRequest(input as ReturnRequest)
  if (kind === 'draft_report') return { ...returnNote(input as ReturnNote), modelCalls: 0 }
  if (kind === 'check_media') return { ...measurements(input as Measurements), modelCalls: 0 }
  if (kind === 'compare_outcomes')
    return { ...compareOutcomes(input as Parameters<typeof compareOutcomes>[0]), modelCalls: 0 }
  if (kind === 'screen_export') return { ...screen(input as Screening), modelCalls: 0 }
  if (kind === 'retime') return { ...retime(input as Retiming), verdict: 'plan', modelCalls: 0 }
  if (kind === 'draft_handoff') {
    const x = delivery(input as Delta, opts?.delivery)
    return { ...x, verdict: x.action === 'escalate' ? 'blocked' : 'plan', modelCalls: 0 }
  }
  if (kind === 'batch_decisions')
    return {
      batches: batchDecisions((input as { choices: Choice[] }).choices),
      verdict: 'plan',
      modelCalls: 0,
      approved: false,
    }
  if (kind === 'route_decision_reply')
    return { ...routeDecisionReply(input as DecisionReply), modelCalls: 0 }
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
  throw Error('Unknown local check')
}
export function passed(verdict: string) {
  return [
    'threshold-met',
    'evidence-consistent',
    'ready-for-review',
    'ready-to-route',
    'measurement-consistent',
    'plan',
    'proposal',
    'reported',
  ].includes(verdict)
}
