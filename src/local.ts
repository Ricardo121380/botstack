import { residentAudit } from './resident.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { homedir } from 'node:os'
import { join, relative, isAbsolute, resolve } from 'node:path'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { audit, diagnose, limit, safe, compare, type Routine } from './core.ts'

export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export const roots = (home = homedir()) => ({
  bots: join(home, '.orca', 'bots'),
  data:
    process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'orca')
      : join(process.env.APPDATA || process.env.XDG_CONFIG_HOME || join(home, '.config'), 'orca'),
})
export type Roots = ReturnType<typeof roots>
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
  return !!rel && !rel.startsWith('..') && !isAbsolute(rel)
}
export function homes(root: Roots) {
  return dirs(root.bots)
    .filter((d) => d.isDirectory())
    .flatMap((d) => {
      const dir = join(root.bots, d.name)
      try {
        const { id, name, agent, model, effort } = JSON.parse(regular(join(dir, 'bot.json')))
        if (typeof id === 'string' && typeof name === 'string')
          return [
            {
              dir,
              id: String(id),
              name: String(name),
              agent: String(agent ?? ''),
              model: String(model ?? ''),
              effort: String(effort ?? ''),
            },
          ]
      } catch {}
      return []
    })
}
export function linkedFile(dir: string, ref: string) {
  if (!ref || isAbsolute(ref) || ref.split(/[\\/]/).includes('..')) return
  const p = resolve(dir, ref)
  try {
    if (within(dir, p) && lstatSync(p).isFile()) return p
  } catch {}
}
export function inventory(dir: string, budget = limit) {
  const entries = dirs(dir),
    names = ['SOUL.md', 'MEMORY.md'].filter((n) => entries.some((e) => e.name === n && e.isFile()))
  if (entries.some((d) => d.isDirectory() && d.name === 'memory'))
    for (const f of dirs(join(dir, 'memory')))
      if (f.isFile() && f.name.endsWith('.md')) names.push('memory/' + f.name)
  const skipped: string[] = []
  const docs = names.flatMap((name, i) => {
    try {
      return [
        {
          name: i < 2 && !name.includes('/') ? name : 'daily-' + i,
          text: regular(join(dir, name)),
        },
      ]
    } catch {
      skipped.push(name)
      return []
    }
  })
  const skills = entries.some((d) => d.isDirectory() && d.name === 'skills')
    ? dirs(join(dir, 'skills')).filter(
        (d) =>
          d.isDirectory() &&
          dirs(join(dir, 'skills', d.name)).some((f) => f.isFile() && f.name === 'SKILL.md'),
      ).length
    : 0
  const backups = entries.filter(
    (d) => d.isFile() && /\b(?:bak|backup)|\.old|~$/i.test(d.name),
  ).length
  return {
    ...audit(docs, budget),
    resident: residentAudit(docs),
    backups,
    skills,
    skipped: skipped.length + ['SOUL.md', 'MEMORY.md'].filter((n) => !names.includes(n)).length,
  }
}
export async function cli(argv: string[], signal?: AbortSignal) {
  try {
    const { stdout } = await promisify(execFile)(
      process.env.ORCA_CLI_COMMAND || 'orca',
      [...argv, ...(argv[0] === 'agent' ? [] : ['--environment', 'local']), '--json'],
      {
        signal,
        timeout: argv[0] === 'bot' && argv[1] === 'tools' ? 20000 : 6500,
        maxBuffer: 8 * 1024 * 1024,
      },
    )
    const r = JSON.parse(stdout)
    if (r.ok) return r.result
  } catch (e) {
    let code = 'unavailable'
    try {
      code = JSON.parse((e as { stdout: string }).stdout).error.code
    } catch {}
    throw Error('Orca ' + argv.slice(0, 2).join(' ') + ' · ' + code)
  }
  throw Error('Command refused')
}
export type Runner = typeof cli
export async function dbRows(path: string, sql: string): Promise<Record<string, any>[]> {
  if (!lstatSync(path).isFile()) throw Error('Missing database')
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=50')
    return db.prepare(sql).all()
  } finally {
    db.close()
  }
}
type BotRow = {
  id: string
  name: string
  agent: string
  paused?: boolean
  chats?: { count: number }
  server?: { name: string }
  model?: string
  effort?: string
}
export type Workspace = { id: string; path: string; hostId?: string | null }
export async function snapshot(
  root = roots(),
  run: Runner = cli,
  budget = limit,
  active?: Workspace,
) {
  const missing: string[] = []
  async function attempt<T>(k: string, f: () => Promise<T>): Promise<T | null> {
    try {
      return await f()
    } catch {
      missing.push(k)
      return null
    }
  }
  const ask = (...a: string[]) => attempt(a.join(' '), () => run(a))
  const sql = (db: string, q: string) =>
    attempt(db, () => dbRows(join(root.data, db + '.sqlite'), q))
  const local = homes(root)
  const [list, autos, triggers, asks, links, items, work, look, questions, files] =
    await Promise.all([
      ask('bot', 'list'),
      ask('automations', 'list'),
      ask('automations', 'trigger-options'),
      ask('bot', 'asks'),
      sql('bot-items', "SELECT ref,item_uid FROM item_links WHERE kind='automation'"),
      sql(
        'bot-items',
        "SELECT uid,number,owner_bot_id,chat_id,title,done_means,status,last_activity_at FROM items WHERE status IN ('needs_you','waiting','working') ORDER BY CASE status WHEN 'needs_you' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,last_activity_at DESC",
      ),
      sql('bot-work', 'SELECT bot_id,count(*) AS n FROM bot_work WHERE current=1 GROUP BY bot_id'),
      attempt(
        'tidyUp',
        async () => JSON.parse(regular(join(root.data, 'bot-look-around.json'))).bots,
      ),
      sql(
        'bot-items',
        "SELECT i.uid,e.data FROM items i JOIN item_events e ON e.id=i.question_event WHERE i.status='needs_you'",
      ),
      sql(
        'bot-items',
        "SELECT l.ref,l.item_uid FROM item_links l JOIN items i ON i.uid=l.item_uid WHERE l.kind='file' AND i.status IN ('needs_you','working','waiting')",
      ),
    ])
  if (!Array.isArray(list?.bots)) missing.push('bot list')
  if (!Array.isArray(autos?.automations)) missing.push('automations list')
  const rows: BotRow[] = Array.isArray(list?.bots) ? [...list.bots] : []
  for (const h of local) if (!rows.some((b) => !b.server && b.id === h.id)) rows.push(h)
  if (!rows.length && !list) missing.push('fleet')
  const routines = (Array.isArray(autos?.automations) ? autos.automations : []).map((r: Routine) =>
    diagnose(r, triggers?.events ?? {}, links ? links.some((l) => l.ref === r.id) : null),
  ) as ReturnType<typeof diagnose>[]
  const fleet = rows.map((b) => {
    const h = !b.server ? local.find((x) => x.id === b.id) : undefined
    const prose = h ? inventory(h.dir, budget) : null
    const tidy = look?.[b.id]?.tidyUp,
      runs: Record<string, unknown>[] = [...(tidy?.runs ?? [])].sort(
        (a, b) => a.startedAt - b.startedAt,
      )
    const latest =
      tidy && !b.server
        ? runs.at(-1)?.error
          ? 'failed'
          : !tidy.last
            ? 'no summary'
            : 'ok'
        : 'unknown'
    const score = prose
      ? Math.max(
          0,
          100 -
            Number(prose.over) * 20 -
            Number(!prose.skills) * 10 -
            Number(latest === 'failed' || latest === 'no summary') * 20 -
            Number(!!prose.counts.secret) * 30 -
            Number(!!prose.skipped) * 20 -
            Math.min(10, prose.counts.duplicate),
        )
      : null
    return {
      id: b.id,
      name: safe(b.name, 80),
      server: b.server ? safe(b.server.name) || 'paired' : '',
      agent: b.agent,
      paused: b.paused ?? null,
      chats: b.chats?.count ?? null,
      model: b.model || h?.model || '',
      effort: b.effort || h?.effort || '',
      prose,
      latest,
      errors: b.server || !tidy ? null : runs.filter((x) => x.error).length,
      score,
      work: b.server ? null : work ? Number(work.find((w) => w.bot_id === b.id)?.n ?? 0) : null,
    }
  })
  const inbox = (items ?? []).map((i) => {
    let question = ''
    try {
      question = safe(JSON.parse(questions?.find((q) => q.uid === i.uid)?.data ?? '{}').text, 220)
    } catch {}
    const h = local.find((b) => b.id === i.owner_bot_id)
    const refs = h
      ? (files ?? [])
          .filter((f) => f.item_uid === i.uid && linkedFile(h.dir, f.ref))
          .map((f) => String(f.ref))
      : []
    return {
      refs,
      id: String(i.uid),
      number: Number(i.number),
      owner: String(i.owner_bot_id),
      name: fleet.find((b) => !b.server && b.id === i.owner_bot_id)?.name ?? 'Unknown',
      chat: String(i.chat_id ?? ''),
      title: safe(i.title),
      decision: question || safe(i.done_means),
      status: String(i.status),
      at: Number(i.last_activity_at),
      automation: String(links?.find((l) => l.item_uid === i.uid)?.ref ?? ''),
    }
  })
  const pending = Array.isArray(asks?.asks)
    ? (asks.asks
        .filter((x: any) => x.status === 'pending')
        .map((x: any) => safe(x.question ?? x.title ?? 'Pending ask')) as string[])
    : null
  let workspace = null
  if (active && (!active.hostId || active.hostId === 'local') && isAbsolute(active.path)) {
    const p = join(active.path, 'AGENTS.md')
    if (dirs(active.path).some((d) => d.name === 'AGENTS.md' && d.isFile()))
      workspace = await attempt('AGENTS.md', async () => ({
        id: active.id,
        ...audit([{ name: 'AGENTS.md', text: regular(p) }], budget),
      }))
  }
  return {
    fleet,
    routines,
    inbox,
    pending,
    workspace,
    missing: [...new Set(missing)],
    unreachable: list?.unreachable?.length ?? 0,
    budget,
    at: Date.now(),
    needs: items ? inbox.filter((i) => i.status === 'needs_you').length : null,
    over: fleet.filter((b) => b.prose?.over).length,
  }
}
export type Snapshot = Awaited<ReturnType<typeof snapshot>>
export async function diagnostics(run: Runner = cli) {
  const [hooks, plugins, clean, connectors, mcp] = await Promise.all(
    [
      ['agent', 'hooks', 'status'],
      ['plugin', 'list'],
      ['workspace', 'cleanup', 'preview'],
      ['bot', 'connectors'],
      ['mcp', 'list'],
    ].map((a) => run(a).catch(() => null)),
  )
  const names: string[] = [],
    events: string[] = []
  for (const p of plugins?.plugins ?? [])
    if (['running', 'idle'].includes(p.status)) {
      for (const server of p.mcpServers ?? [])
        names.push(typeof server === 'string' ? server : server.name)
      for (const hook of p.hooks ?? []) events.push(typeof hook === 'string' ? hook : hook.event)
    }
  const repeated = (x: string[]) => [...new Set(x.filter((n, i) => n && x.indexOf(n) !== i))]
  const actions: Record<string, number> = {}
  for (const r of clean?.rows ?? []) {
    const k = r.evaluation?.action ?? 'unknown'
    actions[k] = (actions[k] ?? 0) + 1
  }
  const servers = mcp?.servers ?? []
  const own = servers.find((x: any) => x.pluginKey?.endsWith('.botstack'))
  return {
    mcp: mcp
      ? {
          registered: !!own,
          newWorkspaces: own?.enabledForNewWorkspaces ?? null,
          excluded: own?.agentsOff?.length ?? null,
          duplicateNames: repeated(servers.map((x: any) => x.name)),
        }
      : null,
    hooks: hooks?.enabled ?? null,
    states: hooks?.statuses?.map((s: any) => [s.agent, s.state]) ?? null,
    conflicts: plugins ? repeated(names) : null,
    sharedHooks: plugins ? repeated(events) : null,
    cleanup: clean ? actions : null,
    connectors: connectors
      ? Object.keys(connectors).map((k) => [k, connectors[k]?.signedIn ?? 'unknown'])
      : null,
  }
}
export async function toolsFor(name: string, run: Runner = cli) {
  const t = await run(['bot', 'tools', '--bot', name])
  return {
    botstack: t.problems?.botstack
      ? 'issue'
      : t.own.some((x: { name: string }) => x.name === 'botstack')
        ? 'own'
        : t.inherited.some((x: { name: string }) => x.name === 'botstack')
          ? 'inherited'
          : 'unconfirmed',
    own: t.own.length,
    inherited: t.inherited.length,
    host: t.hostMcpServers,
    issues: Object.keys(t.problems ?? {}).length,
  }
}
export function judges(models: string[], author: string) {
  return [...new Set(models.filter((m) => compare(author, m) === 'different families'))]
}
