import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { budget } from '@botstack/core/budget'
import { ledger, recordBudget } from '@botstack/core/ledger'
import { roots } from '@botstack/orca/local'
const [cmd, dir, pin] = process.argv.slice(2)
if (cmd === 'record' && dir && pin) {
  const raw = execFileSync(
    process.execPath,
    [fileURLToPath(new URL('./trial.mjs', import.meta.url)), '--holdout', 'score', dir, pin],
    { encoding: 'utf8' },
  )
  const expected = JSON.parse(raw.trim().split('\n').at(-1))
  const row = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'))
  if (
    JSON.stringify(expected) !== JSON.stringify(budget(row.trial)) ||
    row.suite !== JSON.parse(readFileSync(join(dir, 'protocol.json'), 'utf8')).suite
  )
    throw Error('Receipt changed')
  console.log(JSON.stringify(recordBudget(row, roots().data)))
} else if (cmd === 'history' || cmd === 'gate') {
  const result = ledger(roots().data)
  console.log(JSON.stringify(result))
  if (cmd === 'gate' && (result.ignored || result.latest?.decision !== 'candidate'))
    process.exitCode = 2
} else throw Error('record DIR COMMITMENT | history | gate')
