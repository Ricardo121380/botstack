// Resolves official `@kettuai/plugin-api/testing` when installed locally, with a pure `node:vm`
// fallback harness for public CI runners where the local Kettu desktop SDK is absent.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import vm from 'node:vm'
import { validateKettuManifest } from './build.mjs'

/** @type {typeof import('@kettuai/plugin-api/testing').loadPlugin | null} */
let officialLoadPlugin = null
if (process.env.BOTSTACK_FORCE_FALLBACK_VM !== '1') {
  try {
    const sdk = await import('@kettuai/plugin-api/testing')
    officialLoadPlugin = sdk.loadPlugin
  } catch {
    officialLoadPlugin = null
  }
}

export const usingOfficialKettuSdk = officialLoadPlugin !== null

const PLUGIN_NAME_RE =
  /^(?:local:[a-z0-9_.-]+|github:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)+|[a-z0-9-]+\/[a-z0-9-]+)$/
const MAX_STORAGE_KEY_CHARS = 128

/**
 * Fallback isolated `node:vm` Kettu sandbox harness for CI environments without `@kettuai/plugin-api`.
 * Exported so local tests verify exact behavioral parity with `@kettuai/plugin-api/testing`.
 * @param {string} pluginDir
 * @param {Record<string, any>} [options]
 */
export function fallbackLoadPlugin(pluginDir, options = {}) {
  const dir = resolve(pluginDir)
  const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'))
  validateKettuManifest(manifest, `${dir}/plugin.json`)
  const entry = manifest?.extensions?.['sh.kettu']
  if (!entry || typeof entry.script !== 'string') {
    throw new Error(`Manifest at ${dir}/plugin.json missing extensions["sh.kettu"].script`)
  }
  const source = readFileSync(join(dir, entry.script), 'utf8')
  const declared = new Map(
    (entry.settings ?? [])
      .filter((/** @type {any} */ s) => s && typeof s.key === 'string')
      .map((/** @type {any} */ s) => [s.key, s]),
  )
  const settings = { ...(options.settings ?? {}) }
  const clone = (/** @type {any} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
  const storage = new Map(Object.entries(options.storage ?? {}).map(([k, v]) => [k, clone(v)]))
  const peers = new Map(
    Object.entries(options.plugins ?? {}).map(([k, v]) => [
      String(k).trim().toLowerCase().replace(/^@/, ''),
      v,
    ]),
  )
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map()
  /** @type {Array<{ level: string, text: string }>} */
  const logs = []
  /** @type {Array<string | null>} */
  const statuses = []
  /** @type {any[]} */
  const commands = []
  const clock = {
    now: options.now ?? Date.UTC(2026, 10, 24, 12, 0, 0),
    /** @type {Array<{ id: number, at: number, callback: () => void }>} */
    timers: [],
    next: 1,
  }
  const macrotask = () => new Promise((r) => setImmediate(r))

  const calls = {
    'settings.get': (/** @type {string} */ key) => {
      const s = declared.get(key)
      if (!s || s.type === 'secret') throw new Error(`No setting "${key}"`)
      if (key in settings) return clone(settings[key])
      return clone(s.default ?? null)
    },
    'status.set': (/** @type {string | null} */ text) => {
      if (text !== null && typeof text !== 'string') {
        throw new Error('status.set takes a string or null')
      }
      if (typeof text === 'string') {
        const folded = text.replace(/\s+/g, ' ').trim()
        if (folded.length > 120) throw new Error('status.set exceeds 120 characters')
        statuses.push(folded === '' ? null : folded)
        return null
      }
      statuses.push(null)
      return null
    },
    'storage.get': (/** @type {string} */ key) => (storage.has(key) ? clone(storage.get(key)) : null),
    'storage.set': (/** @type {string} */ key, /** @type {any} */ val) => {
      if (typeof key !== 'string' || key.length === 0 || key.length > MAX_STORAGE_KEY_CHARS) {
        throw new Error(`storage key must be 1..${MAX_STORAGE_KEY_CHARS} characters`)
      }
      storage.set(key, clone(val ?? null))
      return null
    },
    'storage.delete': (/** @type {string} */ key) => (storage.delete(key), null),
    'storage.keys': () => [...storage.keys()].sort(),
    'plugins.call': async (/** @type {string} */ plugin, /** @type {string} */ fn, /** @type {any} */ args) => {
      if (!(entry.permissions ?? []).includes('plugins.call')) {
        throw new Error('This call needs the permission "plugins.call"')
      }
      const name = String(plugin).trim().toLowerCase().replace(/^@/, '')
      if (!PLUGIN_NAME_RE.test(name)) {
        throw new Error(
          'Name the plugin as "<publisher>/<name>", "github:<owner>/<repo>" or "local:<name>"',
        )
      }
      const peer = peers.get(name)
      if (!peer) throw new Error(`${name} is not installed`)
      if (!Object.hasOwn(peer, fn)) throw new Error(`${name} offers no function ${JSON.stringify(fn)}`)
      return (await peer[fn](args ?? null)) ?? null
    },
  }

  const sandbox = vm.createContext({})
  const mod = { exports: /** @type {Record<string, any>} */ ({}) }
  const kettu = {
    call: async (/** @type {string} */ name, ...args) => {
      if (!Object.hasOwn(calls, name)) throw new Error(`The plugin API has no call "${name}"`)
      return clone(await calls[/** @type {keyof typeof calls} */ (name)](...clone(args)))
    },
    on(/** @type {string} */ event, /** @type {Function} */ fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)?.add(fn)
      return () => listeners.get(event)?.delete(fn)
    },
  }
  const timers = {
    setTimeout(/** @type {() => void} */ callback, ms = 0) {
      const id = clock.next++
      clock.timers.push({ id, at: clock.now + Math.max(1, Number(ms) || 0), callback })
      return id
    },
    clearTimeout(/** @type {number} */ id) {
      clock.timers = clock.timers.filter((t) => t.id !== id)
    },
  }
  /** @param {string} level */
  const log =
    (level) =>
    (/** @type {any[]} */ ...args) =>
      logs.push({ level, text: args.map(String).join(' ') })

  Object.assign(sandbox, {
    kettu,
    module: mod,
    exports: mod.exports,
    console: Object.freeze({
      log: log('info'),
      info: log('info'),
      warn: log('warn'),
      error: log('error'),
      debug: log('debug'),
    }),
    ...timers,
  })
  vm.runInContext('delete globalThis.Intl; delete globalThis.WebAssembly', sandbox)
  vm.runInContext('(function (now) { Date.now = now })', sandbox)(() => clock.now)
  vm.runInContext(source, sandbox, { filename: `${manifest.name}/${entry.script}` })

  return {
    manifest,
    entry,
    exports: mod.exports,
    commands,
    logs,
    statuses,
    storage,
    clock,
    setSetting: (/** @type {string} */ k, /** @type {any} */ v) => void (settings[k] = v),
    async emit(/** @type {string} */ event, /** @type {any} */ payload) {
      const out = []
      for (const fn of [...(listeners.get(event) ?? [])]) out.push(clone(await fn(clone(payload))))
      return out
    },
    async hook(/** @type {string} */ event, /** @type {any} */ payload) {
      const res = await this.emit(event, payload)
      return res.find((x) => x !== null && x !== undefined)
    },
    async tool(/** @type {string} */ name, /** @type {any} */ args, /** @type {{ session?: string }} */ opts = {}) {
      if (!entry.tools?.some((/** @type {any} */ t) => t.name === name)) {
        throw new Error(`The manifest declares no tool "${name}"`)
      }
      return clone(await mod.exports[name](clone(args), clone({ session: opts.session ?? null })))
    },
    async callAs(/** @type {any} */ from, /** @type {string} */ fn, /** @type {any} */ args = null) {
      if (!entry.provides?.some((/** @type {any} */ p) => p.name === fn)) {
        throw new Error(`The manifest offers no function "${fn}"`)
      }
      return clone(await mod.exports[fn](clone(args), { from: clone(from) }))
    },
    async advance(/** @type {number} */ ms) {
      const target = clock.now + ms
      for (;;) {
        await macrotask()
        const due = clock.timers
          .filter((t) => t.at <= target)
          .sort((a, b) => a.at - b.at || a.id - b.id)[0]
        if (!due) break
        clock.timers = clock.timers.filter((t) => t !== due)
        clock.now = Math.max(clock.now, due.at)
        due.callback()
      }
      clock.now = target
      await macrotask()
    },
    pendingTimers: () => clock.timers.length,
  }
}

export const loadPlugin = officialLoadPlugin ?? fallbackLoadPlugin
