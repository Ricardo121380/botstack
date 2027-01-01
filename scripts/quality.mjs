import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { history, record } from '@botstack/core/quality-history'
import { assess } from '@botstack/core/quality'
import { roots } from '@botstack/orca/local'
const [op, dir, pin] = process.argv.slice(2)
if (op === 'record' && dir && pin) {
  const scored = execFileSync(
    process.execPath,
    [fileURLToPath(new URL('./trial.mjs', import.meta.url)), 'score', dir, pin],
    { encoding: 'utf8' },
  )
  const data = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'))
  const expected = JSON.parse(scored.trim().split('\n').at(-1))
  if (
    JSON.stringify(assess(data.trial)) !== JSON.stringify(expected) ||
    data.suite !== JSON.parse(readFileSync(join(dir, 'protocol.json'), 'utf8')).suite
  )
    throw Error('Stored score mismatch')
  console.log(JSON.stringify(record(data, roots().data)))
} else if (op === 'history' || op === 'gate') {
  const report = history(roots().data)
  console.log(JSON.stringify(report))
  if (
    op === 'gate' &&
    (!report.entries.length ||
      report.ignored ||
      report.regression ||
      report.entries[0].decision !== 'candidate')
  )
    process.exitCode = 2
} else throw Error('record DIR COMMITMENT | history | gate')
