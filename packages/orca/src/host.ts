import {
  boundDelivery,
  delivery,
  type BoundDelta,
  type DeliveryOptions,
  type Delta,
} from '@botstack/core/delivery'
import { registeredPolicyRoot } from '@botstack/core/episode'
import { loadPolicy, type Policy } from '@botstack/core/policy'

export const ORCA_REPLY_INSTRUCTION =
  'If this is an Orca request with Reply, use its orca orchestration reply once to that request only. No additional sends.'

export const ORCA_DELIVERY_OPTIONS: DeliveryOptions = {
  hostLabel: 'Orca',
  replyInstruction: ORCA_REPLY_INSTRUCTION,
}

export const ORCA_POLICY_FALLBACKS = ['tools/orca-bots/shared/policy.json', 'policy.json']
export const ORCA_POLICY_SUFFIX = '/tools/orca-bots/shared/policy.json'

export function loadOrcaPolicy(workspace?: string, policyPath = ''): Policy {
  return loadPolicy(workspace, policyPath, ORCA_POLICY_FALLBACKS)
}

export function registeredOrcaPolicyRoot(
  file: string,
  list: { path: string; hostId?: string | null }[],
) {
  return registeredPolicyRoot(file, list, { nestedPolicySuffix: ORCA_POLICY_SUFFIX })
}

export function orcaDelivery(input: Delta) {
  return delivery(input, ORCA_DELIVERY_OPTIONS)
}

export function orcaBoundDelivery(
  x: BoundDelta,
  dir: string,
  rev: number,
  policyHash: string,
  stateDigest: string,
) {
  return boundDelivery(x, dir, rev, policyHash, stateDigest, ORCA_DELIVERY_OPTIONS)
}
