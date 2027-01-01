// Synthetic workload only. No home directory, Orca credentials or provider required.
import assert from 'node:assert/strict'
import { boundDelivery, batchDecisions } from '@botstack/core/delivery'
import { canonical, policyHash } from '@botstack/core/policy'
import { digest } from '@botstack/core/fs'
import { validateDispatch } from '@botstack/core/episode'
import { proposeCheckpoint } from '@botstack/core/checkpoint'
import { route } from '@botstack/core/workflow'
import { compareOutcomes } from '@botstack/core/outcomes'

const policy = { bannedModels: ['retired-example'] }
const hash = policyHash(policy)
const state = {
  rev: 3,
  policyHash: hash.full,
  activeDecisions: [{ decisionId: 'one', rawOwnerQuote: 'Keep the original credit order.' }],
  doNotRepeat: ['No external release'],
  lockedAssetHashes: { credits: digest('credits') },
}
const request = {
  revision: 3,
  policyHash: hash.short,
  role: 'artist',
  change: 'Check the reverse angle',
  scope: 'Inspect export only',
  locks: 'Keep the credit order',
  evidence: 'Both camera angles and cut',
  stop: 'No samples, no review',
}
const expected = proposeCheckpoint(state, 'review', { statePath: 'sample/plan/STATE.json' }).brief
const pin = digest(canonical(state))
const draft = boundDelivery(request, 'sample', state.rev, hash.full, pin)
assert.ok(draft.bound && draft.text.includes(expected.statePath))
assert.equal(route(draft.text).desk, 'artist')
assert.equal(draft.dispatched, false)
assert.equal(draft.approved, false)
const dispatch = {
  prompt: draft.text,
  expectedRev: request.revision,
  policyHash: request.policyHash,
}
assert.ok(validateDispatch(dispatch, policy, state).ok)
const changed = { ...state, lockedAssetHashes: { credits: digest('old copy') } }
assert.ok(
  validateDispatch(dispatch, policy, changed).violations.some((v) => v.code === 'stateDigest'),
)
assert.ok(validateDispatch(dispatch, policy, state).ok)
const idea = {
  kind: 'choice',
  owner: 'reviewer',
  gate: 'draft',
  revision: 3,
  project: 'sample',
  question: 'Short title?',
  recommendation: 'Yes',
}
const approval = { ...idea, kind: 'approval', question: 'Release?', recommendation: 'Hold' }
const batches = batchDecisions([idea, { ...idea, question: 'Simple cover?' }, approval, approval])
assert.deepEqual(
  batches.map((x) => x.choices.length),
  [2, 1, 1],
)
assert.equal(
  batches.some((x) => x.approved),
  false,
)
const before = {
  matched: digest('paired sample'),
  owner: 10,
  characters: [980, 1020],
  tokens: 12000,
  stalled: 10,
  quality: 90,
  criticalMisses: 0,
  approvedByOwner: true,
  independent: true,
}
const after = { ...before, owner: 6, characters: [480, 520], tokens: 9000, stalled: 7 }
const compare = (patch) =>
  compareOutcomes({ baseline: [before], candidate: [{ ...after, ...patch }] })
assert.equal(compare({}).verdict, 'threshold-met')
assert.equal(compare({ tokens: null }).verdict, 'unverified')
assert.equal(compare({ quality: 89 }).verdict, 'blocked')
assert.equal(compare({ approvedByOwner: false }).verdict, 'blocked')
console.log(
  JSON.stringify({
    fixture: true,
    bytes: draft.bytes,
    dispatched: false,
    lockDriftRejected: true,
    questions: 4,
    batches: batches.length,
    approved: false,
    missingUsage: compare({ tokens: null }).verdict,
    lowerQuality: compare({ quality: 89 }).verdict,
  }),
)
