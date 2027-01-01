import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
  writeSync,
} from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { digest, dirs, regular, within } from '@botstack/core/fs'

export { digest, dirs, regular, within }

function configured(name: string, folder = true) {
  const path = process.env[name]
  if (!path || !isAbsolute(path)) throw Error('Missing absolute ' + name)
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat || !(folder ? stat.isDirectory() : stat.isFile())) throw Error('Invalid ' + name)
  return realpathSync(path)
}

export function environment() {
  const workspace = configured('BOTSTACK_WORKSPACE')
  const policyPath = configured('BOTSTACK_POLICY_PATH', false)
  const memoryDir = configured('BOTSTACK_MEMORY_DIR')
  if (!within(workspace, policyPath)) throw Error('Policy outside workspace')
  return { workspace, policyPath, memoryDir }
}

type Item = { owner: string; number: string; status: string; at: number }
const count = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0
const short = (s: unknown) =>
  typeof s === 'string' && s.length > 0 && s.length <= 128 && !/[\x00-\x1f\x7f]/.test(s)

// Keep only counts and anonymous identifiers. Never copy a title, prompt or decision.
export function inbox(memoryDir: string, now = Date.now()) {
  const file = join(memoryDir, 'kettu-inbox.json')
  const unavailable = (reason: string) => ({
    needs: null,
    pending: null,
    items: [],
    missing: ['kettu-inbox:' + reason],
  })
  try {
    if (!lstatSync(file, { throwIfNoEntry: false })) return unavailable('missing')
    const { at, needs, items, pending } = JSON.parse(regular(file))
    if (!count(at) || !count(needs) || !count(pending) || !Array.isArray(items))
      return unavailable('invalid')
    if (at > now + 5000 || now - at > 300000) return unavailable('stale')
    if (!items.every((i) => i && short(i.owner) && short(i.number) && short(i.status) && count(i.at)))
      return unavailable('invalid')
    return {
      at,
      needs,
      pending,
      missing: [],
      items: items.map(({ owner, number, status, at }: Item) => ({ owner, number, status, at })),
    }
  } catch {
    return unavailable('invalid')
  }
}

// A small per-profile meter. No prompt, file path, caller, arguments or result body.
const dayMs = 86400000
export function meter(dir: string, profile: string, tool: string, failed = false) {
  if (!/^[a-z_]{1,40}$/.test(tool) || !/^[a-z]{1,18}$/.test(profile)) return
  const now = Date.now()
  try {
    const file = join(dir, 'activity-' + Math.floor(now / dayMs) + '.log')
    const fd = openSync(
      file,
      constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW,
      0o600,
    )
    try {
      if (fstatSync(fd).size < 512 * 1024)
        writeSync(fd, [now, profile, tool, +failed].join(' ') + '\n')
    } finally {
      closeSync(fd)
    }
  } catch {
    /* Availability of the meter never affects MCP. */
  }
}

export function activity(dir: string, now = Date.now()) {
  const rows = new Map<
    string,
    {
      profile: string
      lists: number
      calls: number
      failures: number
      receipts: number
      last: number
    }
  >()
  for (let day = Math.floor((now - 7 * dayMs) / dayMs); day <= Math.floor(now / dayMs); day++) {
    let contents
    try {
      contents = regular(join(dir, 'activity-' + day + '.log'))
    } catch {
      continue
    }
    for (const line of contents.split('\n')) {
      if (!/^\d{13} [a-z]{1,18} [a-z_]{1,40} [01]$/.test(line)) continue
      const [at, profile, tool, failed] = line.split(' ')
      if (+at < now - 7 * dayMs || +at > now) continue
      const row = rows.get(profile) || {
        profile,
        lists: 0,
        calls: 0,
        failures: 0,
        receipts: 0,
        last: 0,
      }
      row.last = Math.max(row.last, +at)
      if (tool === 'discovery') row.lists++
      else {
        row.calls++
        row.failures += +failed
        if (tool === 'receipt_ack' && !+failed) row.receipts++
      }
      rows.set(profile, row)
    }
  }
  return [...rows.values()].sort((a, b) => b.last - a.last)
}
