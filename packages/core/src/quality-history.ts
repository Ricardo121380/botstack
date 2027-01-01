import { mkdirSync, lstatSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dirs, regular, digest } from './fs.ts'
import { assess, type Trial } from './quality.ts'
import { sha } from './evidence.ts'
function readReceipt(data: { at: number; suite: string; trial: Trial }) {
  const { at, suite, trial } = data
  if (
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at > Date.now() + 60000 ||
    typeof suite !== 'string' ||
    !sha.test(suite)
  )
    throw Error('Invalid receipt')
  const result = assess(trial)
  return { at, suite, ...result }
}
function directory(data: string) {
  const dir = join(data, 'botstack-quality')
  const s = lstatSync(dir, { throwIfNoEntry: false })
  if (s && !s.isDirectory()) throw Error('Invalid quality directory')
  return dir
}
export function record(data: Parameters<typeof readReceipt>[0], dataDir: string) {
  if (!dataDir || typeof dataDir !== 'string') throw Error('Supply a data directory')
  const root = dataDir
  const entry = readReceipt(data)
  const dir = directory(root)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  // Only the fixed numerical receipt goes into history. No task text, model answer or ACP session ID.
  const trial = data.trial
  const clean = {
    at: data.at,
    suite: data.suite,
    trial: {
      protocol: entry.protocol,
      author: entry.author,
      order: trial.order.map(digest),
      runs: trial.runs.map(({ id, arm, task, artifact, tokens, calls, reads }) => ({
        id: digest(id),
        task: digest(task),
        arm,
        artifact,
        tokens,
        calls,
        reads,
      })),
      rounds: trial.rounds.map((r) => ({
        session: digest(r.session),
        model: entry.judge,
        grades: r.grades.map((g) => ({ id: digest(g.id), artifact: g.artifact, marks: g.marks })),
      })),
    },
  }
  readReceipt(clean)
  const file = join(dir, entry.protocol + '.json')
  writeFileSync(file, JSON.stringify(clean), { flag: 'wx', mode: 0o600 })
  return entry
}
export function history(dataDir: string) {
  if (!dataDir || typeof dataDir !== 'string') throw Error('Supply a data directory')
  const data = dataDir
  const entries: ReturnType<typeof readReceipt>[] = []
  let ignored = 0
  try {
    const dir = directory(data)
    for (const file of dirs(dir)) {
      if (!file.name.endsWith('.json')) continue
      try {
        if (!file.isFile() || !sha.test(file.name.slice(0, -5))) throw Error()
        const item = readReceipt(JSON.parse(regular(join(dir, file.name))))
        if (file.name !== item.protocol + '.json') throw Error()
        entries.push(item)
      } catch {
        ignored++
      }
    }
  } catch {
    ignored++
  }
  entries.sort((a, b) => b.at - a.at)
  const latest = entries[0]
  const prior =
    latest &&
    entries
      .slice(1)
      .find(
        (e) => e.suite === latest.suite && e.author === latest.author && e.judge === latest.judge,
      )
  const delta = prior
    ? Math.round((latest.results[2].mean - prior.results[2].mean) * 10) / 10
    : null
  return {
    entries: entries.slice(0, 12),
    ignored,
    delta,
    regression: delta !== null && delta <= -5,
  }
}
export type History = ReturnType<typeof history>
