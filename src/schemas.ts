import { checks, stages } from './evidence.ts'
import { playbooks } from './workflow.ts'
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
const row = object({ ...Object.fromEntries(checks.map((k) => [k, string])), observation }, [...checks])
const map = { type: 'array', maxItems: 64, items: row }
export const goal = {
  goal: { ...string, maxLength: 4000 },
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
