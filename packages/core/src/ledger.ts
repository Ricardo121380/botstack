import { mkdirSync, lstatSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dirs, regular, digest } from './fs.ts'
import { budget, type BudgetTrial } from './budget.ts'
import { sha } from './evidence.ts'
type Receipt = { at: number; suite: string; trial: BudgetTrial }
function check({ at, suite, trial }: Receipt) {
  if (
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at > Date.now() + 60000 ||
    typeof suite !== 'string' ||
    !sha.test(suite)
  )
    throw Error('Invalid budget receipt')
  const { pairs, ...summary } = budget(trial)
  return {
    ...summary,
    at,
    suite,
    losses: pairs.filter((p) => p.lean < Math.max(p.full, p.baseline)).length,
  }
}
function directory(data: string) {
  const dir = join(data, 'botstack-budget')
  const s = lstatSync(dir, { throwIfNoEntry: false })
  if (s && !s.isDirectory()) throw Error('Invalid budget directory')
  return dir
}
export function recordBudget(row: Receipt, dataDir: string) {
  if (!dataDir || typeof dataDir !== 'string') throw Error('Supply a data directory')
  const root = dataDir
  const entry = check(row)
  const { trial } = row
  const clean: Receipt = {
    suite: row.suite,
    at: row.at,
    trial: {
      protocol: entry.protocol,
      author: entry.author,
      order: trial.order.map(digest),
      runs: trial.runs.map(({ id, task, arm, artifact, tokens, reads, schemas, calls }) => ({
        id: digest(id),
        task: digest(task),
        arm,
        artifact,
        tokens,
        reads,
        schemas,
        calls,
      })),
      rounds: trial.rounds.map((r) => ({
        session: digest(r.session),
        model: entry.judge,
        grades: r.grades.map(({ id, artifact, marks }) => ({ id: digest(id), artifact, marks })),
      })),
    },
  }
  check(clean)
  const dir = directory(root)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(join(dir, entry.protocol + '.json'), JSON.stringify(clean), {
    mode: 0o600,
    flag: 'wx',
  })
  return entry
}
export function ledger(dataDir: string) {
  if (!dataDir || typeof dataDir !== 'string') throw Error('Supply a data directory')
  const root = dataDir
  let ignored = 0
  const entries: ReturnType<typeof check>[] = []
  try {
    const dir = directory(root)
    for (const file of dirs(dir)) {
      if (!file.name.endsWith('.json')) continue
      try {
        if (!file.isFile() || !sha.test(file.name.slice(0, -5))) throw Error()
        const entry = check(JSON.parse(regular(join(dir, file.name))))
        if (file.name !== entry.protocol + '.json') throw Error()
        entries.push(entry)
      } catch {
        ignored++
      }
    }
  } catch {
    ignored++
  }
  entries.sort((a, b) => b.at - a.at)
  return { latest: entries.length ? entries[0] : null, ignored }
}
export type Ledger = ReturnType<typeof ledger>
