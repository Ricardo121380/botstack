// Anonymous usage only. The live budget stopped before grading.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextTurn } from '@botstack/core/budget'

const { cap, rows } = JSON.parse(
  readFileSync(new URL('../docs/scoped-usage.json', import.meta.url), 'utf8'),
)
const arms = ['long', 'short', 'scoped']
const totals = { long: 0, short: 0, scoped: 0 }
const seen = new Set()
const spent = []
assert.equal(cap, 825000)
assert.equal(rows.length, 21)
for (const [i, row] of rows.entries()) {
  const [task, arm, total, input, cache, write, output, reads, schemas, calls, errors] = row
  assert.equal(row.length, 11)
  assert.equal(task, Math.floor(i / 3) + 1)
  assert.ok(arms.includes(arm) && !seen.has(task + arm))
  seen.add(task + arm)
  assert.ok(row.slice(2).every((n) => Number.isSafeInteger(n) && n >= 0))
  assert.equal(total, input + cache + write + output)
  assert.ok(total > 0)
  if (arm !== 'scoped') assert.equal(reads + schemas + calls + errors, 0)
  nextTurn(spent, cap)
  spent.push(total)
  totals[arm] += total
}
assert.deepEqual(totals, { long: 169038, short: 167629, scoped: 511287 })
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
assert.deepEqual(
  [7, 8, 9, 10].map((i) => sum(rows.map((r) => r[i]))),
  [9, 8, 6, 1],
)
assert.equal(sum(spent), 847954)
assert.throws(() => nextTurn(spent, cap), /Budget reached/)

// Counterfactual for a future registration. No assumption about a provider's maximum turn size.
const reserve = 50000
for (let i = 0; i < spent.length - 1; i++) nextTurn(spent.slice(0, i), cap, reserve)
assert.throws(() => nextTurn(spent.slice(0, -1), cap, reserve), /turn reserve/)
console.log({ totals, used: sum(spent), cap, reserve, wouldStopBefore: 21, graded: false })
