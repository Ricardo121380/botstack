import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'

export const digest = (s: string) => createHash('sha256').update(s).digest('hex')

export const dirs = (p: string) => {
  try {
    return readdirSync(p, { withFileTypes: true })
  } catch {
    return []
  }
}

export function regular(p: string) {
  const stat = lstatSync(p)
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024)
    throw Error('Expected a regular file under 4 MiB')
  return readFileSync(p, 'utf8')
}

export function within(base: string, target: string) {
  const rel = relative(realpathSync(base), realpathSync(target))
  return !!rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
}
