// Anonymous grade arithmetic only. Public fixtures cannot prove authorship or authenticate a provider.
import { readFileSync } from 'node:fs'
import { assess } from '@botstack/core/quality'
import { digest } from '@botstack/core/fs'
const trials = JSON.parse(readFileSync(new URL('../docs/trials.json', import.meta.url), 'utf8'))
const tasks = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8')).map(
  (c) => c.key,
)
if (trials.length !== 2 || new Set(trials.map((t) => t.protocol)).size !== 2)
  throw Error('Missing benchmark revision')
for (const { variant, protocol, rows, order } of trials) {
  const runs = rows.map(([task, arm, tokens, reads, calls], i) => {
    if (!tasks.includes(task)) throw Error('Unknown task')
    return {
      task,
      arm,
      tokens,
      reads,
      calls,
      id: String(i),
      artifact: digest(JSON.stringify(rows[i])),
    }
  })
  const rounds = [0, 1].map((pass) => ({
    session: 'replay-' + pass,
    model: 'Anthropic',
    grades: (pass ? [...order].reverse() : order).map((i) => {
      const mask = rows[i][5 + pass]
      if (!/^[01]{5}$/.test(mask)) throw Error('Invalid mark')
      return { id: String(i), artifact: runs[i].artifact, marks: [...mask].map((x) => x === '1') }
    }),
  }))
  const report = assess({ protocol, author: 'Google', order: order.map(String), runs, rounds })
  console.log(JSON.stringify({ variant, ...report }))
}
