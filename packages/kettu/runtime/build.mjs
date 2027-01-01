// Build only. The destination contains plain Node modules, no imports from the checkout.
import { mkdirSync, readFileSync, writeFileSync, lstatSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const readLocal = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const readCore = (name) =>
  readFileSync(new URL('../../core/src/' + name + '.ts', import.meta.url), 'utf8')
const CORE_IMPORT_RE = /(['"])@botstack\/core\/([a-z0-9-]+)(?:\.ts)?\1/g
const FORBIDDEN_RE = /\borca\b|\bORCA_CLI_COMMAND\b|node:child_process|node:sqlite/i

const localEntries = ['mcp', 'local']
const coreEntries = [
  'brief',
  'preflight',
  'measurements',
  'media',
  'quality',
  'budget',
  'review',
  'handoff',
  'resident',
  'library',
  'ledger',
  'outcomes',
]

export function build(dest) {
  const files = new Map()

  function checkSafe(name, code) {
    if (FORBIDDEN_RE.test(code)) throw Error('Unexpected host dependency: ' + name)
    if (/@botstack\/(?:core|orca)\b/.test(code))
      throw Error('Unresolved workspace specifier: ' + name)
  }

  function collectCore(name) {
    if (files.has(name)) return
    const code = readCore(name)
    checkSafe(name, code)
    files.set(name, code)
    for (const [, ref] of code.matchAll(/\bfrom ['"](\.\/[^'"]+|node:[^'"]+)['"]/g)) {
      if (ref.startsWith('node:')) continue
      if (!/^\.\/[a-z0-9-]+\.ts$/.test(ref)) throw Error('Unsupported module: ' + ref)
      collectCore(ref.slice(2, -3))
    }
  }

  function collectLocal(name) {
    if (files.has(name)) return
    const raw = readLocal('./' + name + '.ts')
    const coreDeps = []
    const code = raw.replace(CORE_IMPORT_RE, (_, quote, mod) => {
      coreDeps.push(mod)
      return quote + './' + mod + '.ts' + quote
    })
    checkSafe(name, code)
    files.set(name, code)
    for (const mod of coreDeps) collectCore(mod)
    for (const [, ref] of code.matchAll(/\bfrom ['"](\.\/[^'"]+|node:[^'"]+)['"]/g)) {
      if (ref.startsWith('node:')) continue
      if (!/^\.\/[a-z0-9-]+\.ts$/.test(ref)) throw Error('Unsupported module: ' + ref)
      const dep = ref.slice(2, -3)
      if (localEntries.includes(dep)) collectLocal(dep)
      else collectCore(dep)
    }
  }

  localEntries.forEach(collectLocal)
  coreEntries.forEach(collectCore)

  // Compatibility re-export for readers expecting src/history.ts alongside src/history-replay.ts.
  if (files.has('history-replay') && !files.has('history')) {
    const shim = "export { anchor, replayHistory } from './history-replay.ts'\n"
    checkSafe('history', shim)
    files.set('history', shim)
  }

  const root = resolve(dest)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (!lstatSync(root).isDirectory()) throw Error('Expected a staging folder')
  mkdirSync(join(root, 'src'), { mode: 0o700 })
  const save = (path, body) => writeFileSync(join(root, path), body, { mode: 0o600, flag: 'wx' })
  for (const [name, code] of files) save('src/' + name + '.ts', code)
  save('sync.mjs', readLocal('./sync.mjs'))
  save(
    'package.json',
    JSON.stringify({ private: true, type: 'module', version: '0.2.0', engines: { node: '>=24' } }) +
      '\n',
  )
  return root
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length !== 3) throw Error('Supply one new staging folder')
  build(process.argv[2])
}
