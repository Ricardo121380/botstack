import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lstatSync } from 'node:fs'
import { cli, homes, regular, roots, type Runner } from './local.ts'
import { skills, skillText } from '@botstack/core/library'
import { registeredProfile, type ToolProfile } from './profiles.ts'

export type Setup = {
  id: string
  state: 'own' | 'inherited' | 'unlisted' | 'unverified' | 'issue' | 'unknown'
  profile?: ToolProfile
  matched: string[]
  modified: string[]
}
const file = fileURLToPath(new URL('./mcp.ts', import.meta.url))

// Filenames from the package only. Avoid exposing unrelated extensions, paths or command lines.
function installed(dir: string) {
  const matched: string[] = [],
    modified: string[] = []
  const base = join(dir, 'skills')
  const folder = lstatSync(base, { throwIfNoEntry: false })
  if (folder && !folder.isDirectory()) throw Error('Unverified skills directory')
  for (const name of Object.keys(skills)) {
    const path = join(base, name)
    const entry = lstatSync(path, { throwIfNoEntry: false })
    if (!entry) continue
    if (!entry.isDirectory()) {
      modified.push(name)
      continue
    }
    const doc = join(path, 'SKILL.md')
    if (!lstatSync(doc, { throwIfNoEntry: false })) continue
    try {
      if (regular(doc) === skillText(name)) matched.push(name)
      else modified.push(name)
    } catch {
      modified.push(name)
    }
  }
  return { matched, modified }
}

export async function readiness(root = roots(), run: Runner = cli, signal?: AbortSignal) {
  const local = homes(root)
  const rows: Setup[] = local.map(({ id }) => ({ id, state: 'unknown', matched: [], modified: [] }))
  let cursor = 0
  async function check() {
    while (cursor < local.length) {
      const index = cursor++,
        b = local[index],
        row = rows[index]
      if (
        !b.name ||
        b.name.startsWith('-') ||
        local.some((o) => o !== b && (o.id === b.id || o.name === b.name))
      )
        continue
      try {
        Object.assign(row, installed(b.dir))
        // A Usage scan has a single deadline across the fleet. Setup runs a full check.
        if (signal?.aborted) continue
        const t = await run(['bot', 'tools', '--bot', b.name], signal)
        if (signal?.aborted) continue
        const isServer = (x: { name: string }) => x.name === 'botstack'
        const own = t.own.filter(isServer),
          inherited = t.inherited.filter(isServer)
        if (t.problems?.botstack || own.length + inherited.length > 1) row.state = 'issue'
        else if (own.length) {
          const profile = own[0].remote === false && registeredProfile(file, own[0].detail)
          if (profile) {
            row.state = 'own'
            row.profile = profile
          } else row.state = 'unverified'
        } else if (inherited.length) row.state = 'inherited'
        else if (t.hostMcpServers === false) row.state = 'unlisted'
        else row.state = 'unverified'
      } catch {
        row.state = 'unknown'
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, check))
  return rows
}
