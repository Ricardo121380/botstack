// Build a 100% standalone, zero-workspace-dependency Orca plugin directory.
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const orcaRoot = fileURLToPath(new URL('../', import.meta.url))
const coreSrcDir = fileURLToPath(new URL('../../core/src', import.meta.url))
const CORE_IMPORT_RE = /(['"])@botstack\/core\/([a-z0-9-]+)(?:\.ts)?\1/g
const REL_CORE_IMPORT_RE = /\bfrom\s+['"](\.\/[a-z0-9-]+\.ts)['"]/g

export function pack(dest) {
  if (!dest || typeof dest !== 'string') throw Error('Supply a destination directory')
  const outRoot = resolve(dest)
  mkdirSync(outRoot, { recursive: true, mode: 0o700 })
  if (!lstatSync(outRoot).isDirectory()) throw Error('Expected a destination directory')
  if (readdirSync(outRoot).length > 0) throw Error('Destination directory must be empty')

  const outSrc = join(outRoot, 'src')
  const outCore = join(outSrc, 'core')
  mkdirSync(outCore, { recursive: true, mode: 0o700 })

  const writeNew = (path, content) =>
    writeFileSync(path, content, { mode: 0o600, flag: 'wx' })

  copyFileSync(join(orcaRoot, 'orca-plugin.json'), join(outRoot, 'orca-plugin.json'))
  copyFileSync(join(orcaRoot, 'icon.png'), join(outRoot, 'icon.png'))

  const pkg = JSON.parse(readFileSync(join(orcaRoot, 'package.json'), 'utf8'))
  writeNew(
    join(outRoot, 'package.json'),
    JSON.stringify(
      {
        name: 'botstack',
        private: true,
        type: 'module',
        version: pkg.version,
        engines: { node: '>=24' },
      },
      null,
      2,
    ) + '\n',
  )

  const coreModules = new Set()
  const orcaSrcDir = join(orcaRoot, 'src')
  const writtenFiles = []

  for (const entry of readdirSync(orcaSrcDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const name = entry.name
    if (!/\.tsx?$/.test(name)) continue
    if (/\.test\.tsx?$|\.check\.ts$/.test(name)) continue
    const raw = readFileSync(join(orcaSrcDir, name), 'utf8')
    const rewritten = raw.replace(CORE_IMPORT_RE, (_, quote, mod) => {
      coreModules.add(mod)
      return quote + './core/' + mod + '.ts' + quote
    })
    if (/@botstack\/(?:core|orca)\b/.test(rewritten))
      throw Error('Unresolved workspace specifier in ' + name)
    const outPath = join(outSrc, name)
    writeNew(outPath, rewritten)
    writtenFiles.push(outPath)
  }

  const collected = new Set()
  function collectCore(mod) {
    if (collected.has(mod)) return
    collected.add(mod)
    const srcPath = join(coreSrcDir, mod + '.ts')
    const code = readFileSync(srcPath, 'utf8')
    if (/@botstack\/(?:core|orca)\b/.test(code))
      throw Error('Unexpected workspace specifier in core module: ' + mod)
    const outPath = join(outCore, mod + '.ts')
    writeNew(outPath, code)
    writtenFiles.push(outPath)
    for (const [, ref] of code.matchAll(REL_CORE_IMPORT_RE)) {
      collectCore(ref.slice(2, -3))
    }
  }
  for (const mod of [...coreModules].sort()) collectCore(mod)

  // Post-pack verification: zero @botstack/core specifiers remain anywhere
  for (const file of writtenFiles) {
    const text = readFileSync(file, 'utf8')
    if (/@botstack\/(?:core|orca)\b/.test(text))
      throw Error('Post-pack audit failed: workspace specifier remained in ' + file)
  }

  return {
    root: outRoot,
    orcaFiles: writtenFiles.filter((f) => !f.startsWith(outCore)).length,
    coreFiles: collected.size,
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length !== 3) throw Error('Supply one new destination directory')
  const result = pack(process.argv[2])
  console.log(JSON.stringify(result))
}
