import { lanes } from './delivery.ts'
import { checks, stages } from './evidence.ts'
import { playbooks, goalLimit } from './workflow.ts'
const string = { type: 'string', minLength: 1, maxLength: 2048 },
  integer = { type: 'integer' }
const strings = { type: 'array', items: string }
const object = (properties: object, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const stage = { type: 'string', enum: stages }
const observation = object({
  feature: string,
  path: string,
  stage,
  checks: integer,
  exit: integer,
  negativeExit: integer,
  restoredExit: integer,
  failure: string,
  control: string,
  actual: string,
  testBefore: string,
  testAfter: string,
  artifact: string,
})
const row = object({ ...Object.fromEntries(checks.map((k) => [k, string])), observation }, [
  ...checks,
])
const map = { type: 'array', maxItems: 64, items: row }
export const goal = {
  goal: { ...string, maxLength: goalLimit },
  playbook: { type: 'string', enum: playbooks },
}
export const evidence = { map, claim: stage }
export const team = {
  goal: string,
  constraints: strings,
  judge: string,
  limit: { type: 'integer', minimum: 1, maximum: 8 },
  shards: {
    type: 'array',
    minItems: 1,
    maxItems: 16,
    items: object(
      {
        id: string,
        task: string,
        scope: string,
        model: string,
        readOnly: { type: 'boolean' },
        after: strings,
      },
      ['id', 'task', 'scope'],
    ),
  },
  results: {
    type: 'array',
    maxItems: 16,
    items: object(
      {
        id: string,
        status: { type: 'string', enum: ['done', 'working', 'blocked'] },
        progress: strings,
        reason: string,
        map,
      },
      ['id', 'status'],
    ),
  },
  integrated: map,
  review: object({
    model: string,
    decision: { type: 'string', enum: ['pass', 'revise'] },
    blind: { type: 'boolean' },
    reversed: { type: 'boolean' },
    artifact: string,
  }),
}
const series = object({
  device: { ...string, maxLength: 120 },
  endpoint: { ...string, maxLength: 120 },
  mode: { type: 'string', enum: ['cold', 'warm'] },
  unit: { type: 'string', enum: ['ms', 's'] },
  statistic: { type: 'string', enum: ['p95'] },
  samples: {
    type: 'array',
    maxItems: 10000,
    items: { anyOf: [{ type: 'number', exclusiveMinimum: 0, maximum: 1e12 }, { type: 'null' }] },
  },
})
export const benchmarkSchema = {
  attempts: { type: 'integer', minimum: 20, maximum: 10000 },
  reductionPct: { type: 'number', minimum: 0, exclusiveMaximum: 100 },
  baseline: series,
  candidate: series,
}

const projectDir = string,
  policyHash = string,
  state = { type: 'object' },
  rev = { type: 'integer', minimum: 0 }
export const memoryTools = {
  policy_check: {
    text: { ...string, maxLength: 64000 },
    command: string,
    policy: { type: 'object' },
  },
  episode_read: { projectDir, view: { type: 'string', enum: ['compact', 'full', 'blind'] } },
  dispatch_validate: {
    prompt: { ...string, maxLength: 64000 },
    model: string,
    effort: string,
    role: string,
    expectedRev: rev,
    stateDigest: string,
    policyHash,
    projectDir,
    state,
  },
  checkpoint_propose: {
    projectDir,
    state,
    reason: string,
    handoff: object(
      {
        revision: rev,
        policyHash,
        role: { type: 'string', enum: Object.keys(lanes) },
        change: { ...string, maxLength: 500 },
        scope: { ...string, maxLength: 240 },
        locks: { ...string, maxLength: 240 },
        evidence: { ...string, maxLength: 240 },
        stop: { ...string, maxLength: 240 },
        formal: { type: 'boolean' },
        complex: { type: 'boolean' },
        fingerprint: string,
        prior: { ...strings, maxItems: 100 },
      },
      ['revision', 'policyHash', 'role', 'change', 'scope', 'locks', 'evidence', 'stop'],
    ),
  },
  receipt_ack: {
    bot: string,
    policyHash,
    episodeRev: rev,
    state,
    projectDir,
    synthetic: { type: 'boolean' },
  },
  project_context: {
    projectDir,
    intent: { type: 'string', enum: ['resume', 'lookup'] },
    query: { ...string, maxLength: 512 },
  },
}
