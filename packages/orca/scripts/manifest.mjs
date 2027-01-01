import { readFileSync, writeFileSync } from 'node:fs'
const pkgDir = new URL('../', import.meta.url)
const p = new URL('orca-plugin.json', pkgDir)
const manifest = JSON.parse(readFileSync(p, 'utf8'))
const source = readFileSync(new URL('./launcher.cjs', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l && !l.startsWith('//'))
  .join(';')
if (process.argv.includes('--closed') || process.argv.includes('--open')) {
  for (const h of manifest.contributes.hooks)
    if (h.event !== 'agent.tool.after')
      h.onError = process.argv.includes('--closed') ? 'deny' : 'pass'
}
const server = manifest.contributes.mcpServers[0]
if (process.argv.includes('--check')) {
  if (server.args[1] !== source)
    throw Error('Rebuild the MCP launcher with node packages/orca/scripts/manifest.mjs')
} else {
  server.args[1] = source
  writeFileSync(p, JSON.stringify(manifest, null, 2) + '\n')
}
