import { join } from 'node:path'
import { regular, digest } from './local.ts'
import { auditMemoryConflicts, matchesHash, policyHash, type Policy } from './policy.ts'

export type Fingerprint = {
  soulHash?: string
  memoryHash?: string
  instructionsKey?: string
  policyHash?: string
}
export function snapshotFreshness(
  live: Fingerprint,
  ack?: Fingerprint,
  conflicts = 0,
): 'fresh' | 'stale' | 'conflict' | 'unknown' {
  if (conflicts) return 'conflict'
  if (!ack) return 'unknown'
  let complete = true
  for (const k of ['soulHash', 'memoryHash', 'instructionsKey', 'policyHash'] as const) {
    const a = live[k],
      b = ack[k]
    if (!a || !b || typeof a !== 'string' || typeof b !== 'string') {
      complete = false
      continue
    }
    if (k === 'policyHash' ? !matchesHash(b, a) : a !== b) return 'stale'
    if (k !== 'instructionsKey' && !/^[a-f0-9]{64}$/.test(a)) complete = false
  }
  return complete ? 'fresh' : 'unknown'
}
export function inspectMemory(
  dir: string,
  policy: Policy,
  instructionsKey?: string,
  recorded?: Fingerprint,
) {
  const read = (name: string) => {
    try {
      return regular(join(dir, name))
    } catch {
      return undefined
    }
  }
  const soul = read('SOUL.md'),
    memory = read('MEMORY.md')
  const conflicts = auditMemoryConflicts(memory ?? '', policy)
  let ack = recorded
  try {
    const local = JSON.parse(read('.botstack-ack.json') ?? 'null')
    if (!recorded) ack = local
    else if (!recorded.instructionsKey && local?.policyHash === recorded.policyHash) ack = local
  } catch {}
  const live = {
    soulHash: soul === undefined ? undefined : digest(soul),
    memoryHash: memory === undefined ? undefined : digest(memory),
    policyHash: policyHash(policy).full,
    instructionsKey,
  }
  return {
    freshness: snapshotFreshness(live, ack, conflicts.length),
    conflicts: conflicts.length,
    lines: conflicts.slice(0, 5).map((c) => c.line),
  }
}
