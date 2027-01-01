import { build } from '../runtime/build.mjs'
import { cpSync, copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const dest = resolve(process.argv[2])
mkdirSync(dest, { mode: 0o700 })
const runtime = build(join(dest, 'runtime-0.2.0'))
for (const name of ['coordination', 'verification', 'publishing', 'research', 'writing', 'evidence'])
  copyFileSync(join(root, 'host/entry.mjs'), join(dest, name + '.mjs'))
copyFileSync(join(root, 'host/panel.mjs'), join(runtime, 'panel.mjs'))
copyFileSync(join(root, 'host/inspection.py'), join(dest, 'inspection.py'))
copyFileSync(join(root, 'host/history.py'), join(dest, 'history.py'))
copyFileSync(join(root, 'host/policy_sync.py'), join(dest, 'policy_sync.py'))
copyFileSync(join(root, 'host/bridge.py'), join(dest, 'bridge.py'))
copyFileSync(join(root, 'preflight.py'), join(dest, 'preflight.py'))
if (process.argv.includes('--plugin')) {
  const plugin = join(dest, 'plugin')
  cpSync(join(root, 'sh.kettu'), join(plugin, 'sh.kettu'), { recursive: true })
  copyFileSync(join(root, 'plugin.json'), join(plugin, 'plugin.json'))
}
