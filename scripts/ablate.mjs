import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  cpSync,
  lstatSync,
  readdirSync,
} from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { randomUUID, randomInt, createHash } from 'node:crypto'
const [mode, path, ...args] = process.argv.slice(2)
const hash = (x) => createHash('sha256').update(x).digest('hex')
const read = (p) => readFileSync(p, 'utf8')
const put = (p, data) => writeFileSync(p, data, { flag: 'wx', mode: 0o600 })
if (mode === 'generate' && args.length === 5) {
  const [base, task, ...arms] = args.map(resolveOne)
  function resolveOne(p) {
    return resolve(p)
  }
  if (existsSync(path) || !relative(base, resolve(path)).startsWith('..'))
    throw Error('Pick a fresh output outside the clean fixture')
  function inspect(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.isSymbolicLink() ||
        (!entry.isFile() && !entry.isDirectory()) ||
        /^(?:\.git|\.env.*|AGENTS\.md|CLAUDE\.md|skills|\.agents|\.claude|node_modules)$/i.test(
          entry.name,
        )
      )
        throw Error('Remove links, secrets, instructions and tool metadata first')
      if (entry.isDirectory()) inspect(join(dir, entry.name))
    }
  }
  if (!lstatSync(base).isDirectory()) throw Error('Use a clean fixture directory')
  inspect(base)
  const inputs = arms.map(read),
    brief = read(task)
  if (!brief.trim() || new Set(inputs).size !== 3)
    throw Error('Need a task and three distinct instruction sets')
  mkdirSync(path, { mode: 0o700 })
  const key = { threshold: 2, repeats: 3, task: hash(brief), arms: inputs.map(hash), order: [] }
  for (let i = 0; i < 3; i++) {
    const bag = [0, 1, 2]
    while (bag.length) key.order.push({ id: randomUUID(), arm: bag.splice(randomInt(bag.length), 1)[0] })
  }
  const prereg = JSON.stringify(key, null, 2)
  put(join(path, 'private.json'), prereg)
  for (const { id, arm } of key.order) {
    const dir = join(path, id)
    cpSync(base, dir, { recursive: true })
    put(join(dir, 'AGENTS.md'), inputs[arm])
    put(join(dir, 'TASK.md'), brief)
  }
  console.log(JSON.stringify({ runs: 9, commitment: hash(prereg) }))
} else if (mode === 'score' && args.length === 2) {
  const frozen = read(join(path, 'private.json'))
  if (hash(frozen) !== args[0]) throw Error('Registration changed')
  const key = JSON.parse(frozen),
    scores = JSON.parse(read(args[1])),
    groups = [[], [], []]
  for (const { id, arm } of key.order) {
    const row = scores[id]
    if (
      !row ||
      row.leakFree !== true ||
      row.probesPassed !== true ||
      !Number.isFinite(row.score) ||
      row.score < 0 ||
      row.score > 100
    )
      throw Error('Missing, contaminated or unverified run')
    groups[arm].push(row.score)
  }
  const medians = groups.map((g) => g.sort((x, y) => x - y)[1])
  let keep = 2
  for (const arm of [1, 0]) if (medians[arm] >= medians[keep] + key.threshold) keep = arm
  console.log(JSON.stringify({ medians, recommendation: ['full', 'domain', 'core'][keep] }))
} else
  throw Error(
    'generate OUTPUT CLEAN_FIXTURE TASK FULL DOMAIN CORE | score OUTPUT COMMITMENT SCORES_JSON',
  )
