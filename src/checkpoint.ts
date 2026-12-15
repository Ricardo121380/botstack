import { canonical } from './policy.ts'
import { digest } from './local.ts'
import { decisions, episodeState, sanitized, type Episode } from './episode.ts'
import { privatePath, leak } from './core.ts'
export function proposeCheckpoint(
  state: Episode,
  reason: string,
  opts: { statePath?: string } = {},
) {
  const s = episodeState(sanitized(state))
  const path = opts.statePath ?? 'plan/STATE.json'
  const statePath =
    /^(?:[\p{L}\p{N}_. -]+\/)*plan\/STATE\.json$/u.test(path) &&
    !path.split('/').includes('..') &&
    !privatePath.test(path) &&
    !leak.test(path)
      ? path
      : 'plan/STATE.json'
  const active = decisions(s)
  const brief = {
    statePath,
    rev: s.rev,
    policyHash: s.policyHash,
    rawOwnerQuotes: active.flatMap((x) =>
      typeof x.rawOwnerQuote === 'string' ? [x.rawOwnerQuote] : [],
    ),
    doNotRepeat: s.doNotRepeat ?? active.flatMap((d) => d.doNotRepeat ?? []),
    lockedAssetHashes: s.lockedAssetHashes ?? {},
    nextAction: s.nextAction ?? null,
    reconcile:
      'After compaction, reread STATE.json and DECISIONS.md from disk. Verify rev, policy hash and locked assets before continuing. Stop on mismatch.',
  }
  const expectedRev = s.rev
  const proposal = {
    kind: 'checkpoint',
    expectedRev,
    rev: expectedRev + 1,
    policyHash: s.policyHash,
    reason: sanitized(reason),
  }
  return {
    brief,
    expectedRev,
    event: { ...proposal, eventId: digest(canonical({ proposal, brief })) },
  }
}
export function receiptAck(bot: string, policyHash: string, episodeRev: number, state: unknown) {
  if (
    !/^[\w.-]{1,80}$/.test(bot) ||
    leak.test(bot) ||
    !Number.isSafeInteger(episodeRev) ||
    episodeRev < 0 ||
    !/^([a-f0-9]{12}|[a-f0-9]{64})$/.test(policyHash)
  )
    throw Error('Invalid receipt')
  const receipt = { bot, policyHash, episodeRev, stateDigest: digest(canonical(state)) }
  return { ...receipt, ackDigest: digest(canonical(receipt)), status: 'acked' }
}
