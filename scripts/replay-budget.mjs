import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest } from '@botstack/core/fs'
import { budget } from '@botstack/core/budget'
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const { suite, protocol, rows, judges, order } = read('../docs/holdout.json')
const cases = read('holdout.json')
assert.equal(suite, digest(JSON.stringify({ cases, criteria: 1 })))
assert.equal(rows.length, cases.length * 3)
assert.equal(judges.length, 2)
function validate(values) {
  assert.equal(values.length, 6)
  assert.ok(values.every((n) => Number.isSafeInteger(n) && n >= 0))
  const [total, input, cache, write, output] = values
  assert.equal(total, input + cache + write + output)
  assert.ok(total > 0)
  return total
}
const runs = rows.map((row, i) => {
  const [task, arm, tokens, , , , , , reads, schemas, calls] = row
  assert.ok(cases.some((c) => c.key === task))
  assert.equal(row.length, 13)
  validate(row.slice(2, 8))
  return {
    task,
    arm,
    tokens,
    reads,
    schemas,
    calls,
    id: String(i),
    artifact: digest(JSON.stringify(row)),
  }
})
const rounds = [0, 1].map((pass) => ({
  model: 'Anthropic',
  session: 'replay-' + pass,
  grades: (pass ? [...order].reverse() : order).map((i) => {
    assert.ok(Number.isInteger(i) && i >= 0 && i < rows.length)
    const mask = rows[i][11 + pass]
    assert.match(mask, /^[01]{5}$/)
    return { id: String(i), artifact: runs[i].artifact, marks: [...mask].map((x) => x === '1') }
  }),
}))
const result = budget({ protocol, author: 'Google', order: order.map(String), runs, rounds })
const spent = judges.reduce((n, r) => n + validate(r), 0) + runs.reduce((n, r) => n + r.tokens, 0)
assert.equal(spent, 629028)
assert.equal(result.decision, 'review')
assert.deepEqual(result.reasons, ['Single-task regression', 'Quality below target'])
assert.equal(result.saving, 46.1)
assert.deepEqual(
  result.groups.map((g) => [g.mean, g.total]),
  [
    [66.7, 140838],
    [70, 139344],
    [80, 258600],
  ],
)
console.log(JSON.stringify(result))
