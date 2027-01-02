// On-Demand Modular Packager for BotStack for Kettu.
// Usage:
//   node packages/kettu/src/pack.mjs <empty-dest-dir> [--modules=pstack-router,context-guard] [--preset=minimal|recommended|all] [--list]

import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ALL_MODULES, GITHUB_PREFIX, PRESETS, VERSION } from './catalog.mjs'
import { buildSuite } from './build.mjs'
import { POTETO_LINEAGE } from './engine.mjs'

/**
 * Resolves user CLI module selection (`--modules=...`, `--only=...`, `--preset=...`).
 * @param {readonly string[]} argv
 */
export function parsePackSelection(argv) {
  let destArg = ''
  let rawModules = ''
  let preset = ''
  let listOnly = false

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--list') {
      listOnly = true
    } else if (a === '--plugin') {
      // Ignored compatibility flag from v0.2.0 CI invocations (`npm run pack:kettu -- <dir> --plugin`)
      continue
    } else if (a.startsWith('--modules=') || a.startsWith('--only=')) {
      rawModules = a.slice(a.indexOf('=') + 1)
    } else if (a === '--modules' || a === '--only') {
      rawModules = argv[++i] || ''
    } else if (a.startsWith('--preset=')) {
      preset = a.slice('--preset='.length)
    } else if (a === '--preset') {
      preset = argv[++i] || ''
    } else if (!a.startsWith('-') && !destArg) {
      destArg = a
    } else {
      throw new Error(`Unrecognized pack flag: ${a}`)
    }
  }

  if (listOnly) {
    return { listOnly: true, dest: '', moduleIds: ALL_MODULES.map((m) => m.id) }
  }
  if (!destArg) {
    throw new Error(
      'Supply a new destination directory: pack.mjs <dest> [--modules=id1,id2] [--preset=minimal|recommended|all]',
    )
  }
  if (rawModules && preset) {
    throw new Error('Specify either --modules or --preset, not both')
  }

  /** @type {string[]} */
  let moduleIds
  if (rawModules) {
    moduleIds = rawModules
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!moduleIds.length) throw new Error('Empty --modules list')
  } else if (preset) {
    if (!Object.hasOwn(PRESETS, preset)) {
      throw new Error(`Unknown preset "${preset}" (expected minimal, recommended, or all)`)
    }
    moduleIds = [...PRESETS[/** @type {keyof typeof PRESETS} */ (preset)]]
  } else {
    moduleIds = ALL_MODULES.map((m) => m.id)
  }

  const normalized = []
  const seen = new Set()
  for (const token of moduleIds) {
    const found = ALL_MODULES.find((m) => m.id === token || m.pluginName === token)
    if (!found) throw new Error(`Unknown module: ${token}`)
    if (!seen.has(found.id)) {
      seen.add(found.id)
      normalized.push(found.id)
    }
  }

  return { listOnly: false, dest: resolve(destArg), moduleIds: normalized }
}

/**
 * Packs selected standalone Kettu plugins into a fresh destination directory.
 * @param {string} dest
 * @param {string[]} [moduleIds]
 */
export function packModules(dest, moduleIds = ALL_MODULES.map((m) => m.id)) {
  const root = resolve(dest)
  if (existsSync(root) && readdirSync(root).length > 0) {
    throw new Error(`Destination directory must not exist or must be empty: ${root}`)
  }
  mkdirSync(root, { recursive: true, mode: 0o755 })
  const pluginsRoot = join(root, 'plugins')
  mkdirSync(pluginsRoot, { mode: 0o755 })
  const built = buildSuite({ outRoot: pluginsRoot, moduleIds })

  const index = {
    name: '@botstack/kettu',
    version: VERSION,
    architecture: 'modular-headless-sandbox-suite',
    ui: false,
    externalMcp: false,
    lineage: POTETO_LINEAGE,
    presets: PRESETS,
    packedModules: built.map((id) => {
      const m = ALL_MODULES.find((x) => x.id === id)
      return {
        id,
        pluginName: m?.pluginName,
        path: `./plugins/${id}`,
        githubSource: GITHUB_PREFIX + id,
        permissions: m?.permissions ?? [],
        tools: (m?.tools ?? []).map((t) => t.name),
        skills: Object.keys(m?.skills ?? {}),
      }
    }),
  }
  writeFileSync(join(root, 'botstack-kettu-suite.json'), JSON.stringify(index, null, 2) + '\n', 'utf8')
  return index
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const parsed = parsePackSelection(process.argv.slice(2))
  if (parsed.listOnly) {
    for (const m of ALL_MODULES) {
      console.log(`${m.id.padEnd(18)} (${m.pluginName}) — ${m.locales['zh-CN'].title}`)
    }
  } else {
    const result = packModules(parsed.dest, parsed.moduleIds)
    console.log(
      `Packed ${result.packedModules.length} BotStack for Kettu plugin module(s) -> ${parsed.dest}`,
    )
  }
}
