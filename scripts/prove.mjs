// Explicit local entrypoint only. The MCP process never runs a submitted command.
import { createHash } from 'node:crypto'
import { readFileSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { verify, sha } from '@botstack/core/evidence'
const [probe, pin, name, output] = process.argv.slice(2)
if (!probe || !sha.test(pin) || !name || name.length > 150 || /[\n\r#]/.test(name))
  throw Error('Usage: node scripts/prove.mjs PROBE SHA256 TEST_NAME [NEW_PRIVATE_DIR]')
const path = resolve(probe)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
function unchanged() {
  if (!lstatSync(path).isFile() || hash(readFileSync(path)) !== pin) throw Error('Probe changed')
}
if (output) mkdirSync(output, { mode: 0o700 })
function save(file, data) {
  if (output) writeFileSync(join(output, file), data, { flag: 'wx', mode: 0o600 })
}
function drive(negative, filename) {
  unchanged()
  const env = { ...process.env, BOTSTACK_NEGATIVE: negative ? '1' : '0' }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path], {
    encoding: 'utf8',
    env,
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  })
  unchanged()
  const tap = run.stdout ?? ''
  save(filename + '.tap', tap)
  const count = (key) => Number(tap.match(new RegExp('^# ' + key + ' (\\d+)$', 'm'))?.[1] ?? -1)
  const checks = count('tests')
  const matches = tap.split('\n').filter((l) => l.replace(/^(?:not )?ok \d+ - /, '') === name)
  if (
    run.error ||
    run.signal ||
    run.status !== Number(negative) ||
    checks < 1 ||
    count('skipped') !== 0 ||
    count('todo') !== 0 ||
    count('cancelled') !== 0 ||
    count('pass') !== checks - Number(negative) ||
    count('fail') !== Number(negative) ||
    matches.length !== 1 ||
    !matches[0].startsWith(negative ? 'not ok ' : 'ok ') ||
    (negative && !/code: ['"]ERR_ASSERTION['"]/.test(tap))
  )
    throw Error('Missing named result, skipped test, wrong failure or failed restoration')
  return { exit: run.status, checks, sha256: hash(tap) }
}
const before = drive(false, 'before'),
  red = drive(true, 'negative'),
  restored = drive(false, 'restored')
if (before.checks !== red.checks || before.checks !== restored.checks)
  throw Error('Observation count changed')
const artifact = hash(JSON.stringify([before, red, restored]))
const row = {
  feature: name,
  path: basename(path),
  drive: 'node --test',
  expected: 'pass',
  negative: name,
  evidence: artifact,
  observation: {
    feature: name,
    path: basename(path),
    stage: 'runtime',
    checks: before.checks,
    exit: before.exit,
    negativeExit: red.exit,
    restoredExit: restored.exit,
    failure: 'ERR_ASSERTION',
    control: name,
    actual: 'pass',
    testBefore: pin,
    testAfter: hash(readFileSync(path)),
    artifact,
  },
}
if (verify([row]).verdict !== 'evidence-consistent') throw Error('Receipt refused')
const receipt = JSON.stringify({ map: [row], traces: [before, red, restored] })
save('receipt.json', receipt + '\n')
console.log(receipt)
