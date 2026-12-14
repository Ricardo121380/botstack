import { adoption, openContextChat, type Adoption, type WindowDays } from './adoption.ts'
import { readiness } from './readiness.ts'
import { brief } from './brief.ts'
import { ledger } from './ledger.ts'
import { history } from './history.ts'
import { benchmark } from './benchmark.ts'
import { verificationOnly } from './workflow.ts'
import { coordinate } from './team.ts'
import type { OrcaWorkerApi } from 'orca/worker'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  cli,
  diagnostics,
  linkedFile,
  homes,
  roots,
  snapshot,
  toolsFor,
  type Snapshot,
  type Workspace,
} from './local.ts'
import { controller, switches } from './actions.ts'
import { route, sharpen, verify, compare, safe } from './core.ts'
import { roles } from './library.ts'
import { defaults, monitor, promptDecision, saveDecision } from './guards.ts'
import type { Board } from './protocol.ts'

let timer: ReturnType<typeof setInterval> | undefined
let debounce: ReturnType<typeof setTimeout> | undefined
export function deactivate() {
  clearInterval(timer)
  clearTimeout(debounce)
}
export default async function activate(orca: OrcaWorkerApi) {
  const root = roots(),
    { stats, before, verification } = monitor()
  let config = { ...defaults },
    events = 0,
    last: Snapshot | undefined,
    active: Workspace | undefined,
    pending: Promise<Snapshot> | undefined
  async function configure() {
    if (orca.host.has('settings.get'))
      config = { ...defaults, ...(await orca.host.call('settings.get', {})).settings }
  }
  await configure()
  orca.settings.onDidChange(() => {
    void configure().catch(() => {
      stats.warnings++
    })
  })
  const actions = controller(root, cli, () => config.profiles, {
    get: async (key) => {
      await configure()
      return config[key]
    },
    set: async (key, value) => {
      if (!orca.host.has('settings.set')) throw Error('Settings unavailable')
      await orca.host.call('settings.set', { key, value })
      await configure()
    },
  })
  const policy = () =>
    Object.fromEntries(switches.map((k) => [k, config[k]])) as Record<
      (typeof switches)[number],
      boolean
    >
  orca.panels.handle('policy', async () => {
    await configure()
    return policy()
  })
  const scans = new Map<WindowDays, Promise<Adoption>>()
  orca.panels.handle('adoption', ({ days }) => {
    let scan = scans.get(days)
    if (!scan) {
      scan = adoption(days).finally(() => scans.delete(days))
      scans.set(days, scan)
    }
    return scan
  })
  orca.panels.handle('brief', ({ goal }) => brief(goal))
  orca.panels.handle('readiness', () => readiness(root))
  orca.panels.handle('openContextChat', ({ bot, ref }) => openContextChat(bot, ref, root))
  orca.panels.handle('budget', () => ledger(root.data))
  orca.panels.handle('quality', () => history(root.data))
  orca.panels.handle('benchmark', benchmark)
  orca.panels.handle('team', (input) => coordinate(input))
  orca.panels.handle('workflow', ({ goal, playbook }) => ({
    plan: route(goal, playbook),
    rewrite: sharpen(goal, playbook).prompt,
  }))
  orca.panels.handle('evidence', ({ map, claim }) => verify(map, claim))
  const status = () => {
    if (!orca.host.has('statusBar.update')) return
    const text =
      'BotStack · ' +
      (last?.needs ?? '?') +
      ' decisions · ' +
      (last?.over ?? '?') +
      ' over · ' +
      stats.blocks +
      ' blocked'
    void orca.host
      .call('statusBar.update', {
        id: 'health',
        text,
        tone: stats.blocks || stats.warnings || last?.needs ? 'warning' : 'neutral',
        tooltip: stats.last || 'Open BotStack',
      })
      .catch(() => {})
  }
  function decide<T>(fn: () => T) {
    try {
      return fn()
    } catch {
      return config.strict ? { deny: 'BotStack policy error' } : undefined
    }
  }
  function deny(reason: string) {
    stats.blocks++
    stats.last = reason
    setImmediate(status)
    return { deny: reason }
  }
  orca.hooks.on('agent.prompt.before', (e, next) =>
    decide(() => {
      const d = promptDecision(e.prompt, e.inputKind, config)
      if (d.deny) return deny(d.deny)
      verification(e.terminalId, verificationOnly.test(e.prompt))
      if (d.prompt) {
        stats.contracts++
        if (d.lean) {
          stats.lean++
          stats.avoided += d.avoided ?? 0
        }
        return next({ ...e, prompt: d.prompt })
      }
    }),
  )
  orca.hooks.on('agent.launch.before', (e, next) =>
    decide(() => {
      if (e.terminalId) verification(e.terminalId, false)
      if (config.launchTrace) {
        stats.traces++
        return next({
          ...e,
          env: { ...e.env, BOTSTACK_TRACE: randomUUID(), BOTSTACK_ROUTE: e.agent },
        })
      }
    }),
  )
  orca.hooks.on('agent.tool.before', (e) =>
    decide(() => {
      const d = before(e, config)
      if (d.deny) return deny(d.deny)
    }),
  )
  orca.hooks.on('agent.tool.after', () => {
    if (config.toolAfter) stats.after++
  })
  orca.hooks.on('editor.save.before', (e) =>
    decide(() => {
      const d = saveDecision(e.path, e.text, config)
      if (d.deny) return deny(d.deny)
      if (d.warning) {
        stats.warnings++
        stats.last = d.warning
        setImmediate(status)
      }
    }),
  )
  async function current() {
    if (!orca.host.has('workspace.list') || !orca.host.has('workspace.readContext')) return
    const context = await orca.host.call('workspace.readContext', {})
    if (!context?.workspaceId) return
    const list = await orca.host.call('workspace.list', {})
    return list.workspaces.find((w) => w.id === context.workspaceId)
  }
  function refresh() {
    if (!pending)
      pending = (async () => {
        active = await current().catch(() => undefined)
        last = await snapshot(root, cli, config.byteLimit, active)
        status()
        return last
      })().finally(() => {
        pending = undefined
      })
    return pending
  }
  function schedule() {
    clearTimeout(debounce)
    debounce = setTimeout(() => {
      void refresh()
        .then((s) => orca.panels.post('changed', { at: s.at }))
        .catch(() => {
          stats.warnings++
        })
    }, 700)
    debounce.unref()
  }
  orca.events.on('workspace.changed', () => {
    events++
    schedule()
  })
  timer = setInterval(schedule, 90000)
  timer.unref()
  orca.commands.register('botstack.open', async () => {
    const matches = (await cli(['plugin', 'list'])).plugins.filter(
      (p: any) => p.pluginKey.endsWith('.botstack') && ['idle', 'running'].includes(p.status),
    )
    if (matches.length !== 1) throw Error('Select BotStack in the sidebar')
    await cli(['plugin', 'open', matches[0].pluginKey, '--panel', 'botstack'])
    return 'BotStack'
  })
  orca.panels.handle('entry', () => ({ root: fileURLToPath(new URL('../', import.meta.url)) }))
  orca.panels.handle('metrics', async () => {
    const s = last ?? (await refresh())
    return {
      api: orca.api.major + '.' + orca.api.minor,
      events,
      blocks: stats.blocks,
      bots: s.fleet.length,
      needs: s.needs,
      over: s.over,
      missing: s.missing,
    }
  })
  orca.panels.handle('fleet', async (): Promise<Board> => {
    const s = last && Date.now() - last.at < 1000 ? last : await refresh(),
      bias: string[] = [],
      routes: string[] = []
    try {
      const profiles = JSON.parse(config.profiles)
      for (const role of roles) {
        const p = profiles[role]
        if (p?.model && p?.effort)
          routes.push(role + ' · ' + safe(p.model) + ' / ' + safe(p.effort))
      }
      const judge = profiles.judge?.model
      if (judge) {
        for (const role of roles.slice(0, 3))
          if (
            profiles[role]?.model &&
            compare(profiles[role].model, judge) !== 'different families'
          )
            bias.push(role + ' vs judge · ' + compare(profiles[role].model, judge))
        for (const r of s.routines)
          if (r.model && compare(r.model, judge) === 'same family')
            bias.push(r.name + ' · same family as judge')
      }
    } catch {
      bias.push('Invalid routing profile JSON')
    }
    return { ...s, policy: policy(), stats: { ...stats }, routes, bias }
  })
  orca.panels.handle('health', async () => {
    const d = await diagnostics()
    const hints = [
      d.hooks === false ? 'Enable required agent hooks.' : '',
      d.conflicts?.length ? 'Resolve duplicate MCP names.' : '',
      d.sharedHooks?.length ? 'Review hook order.' : '',
      !d.connectors ? 'Inspect connectors in Bot Chat.' : '',
      'Cleanup preview only.',
    ]
    return { text: hints.filter(Boolean).join('\n') + '\n' + JSON.stringify(d, null, 2) }
  })
  function local(id: string) {
    const b = homes(root).find((x) => x.id === id)
    if (!b) throw Error('Local bot unavailable')
    return b
  }
  orca.panels.handle('activity', async ({ bot }) => {
    const b = local(bot)
    const [t, c] = await Promise.all([
      toolsFor(b.name).catch(() => null),
      cli(['bot', 'chats', '--bot', b.name]).catch(() => null),
    ])
    const recent = c?.chats
      ?.sort((a: any, b: any) => b.lastActivityAt - a.lastActivityAt)
      .slice(0, 3)
      .map((x: any) => safe(x.title) + ' · ' + new Date(x.lastActivityAt).toLocaleString())
    return {
      text:
        (t
          ? 'MCP · ' +
            t.own +
            ' own / ' +
            t.inherited +
            ' inherited / ' +
            t.issues +
            ' issues · host ' +
            (t.host ? 'on' : 'off') +
            ' · BotStack ' +
            t.botstack
          : 'MCP unavailable') +
        '\nConnectors · check in Bot Chat\n' +
        (recent?.join('\n') || 'No visible activity'),
    }
  })
  orca.panels.handle('preview', async (a) => {
    try {
      return await actions.preview(a)
    } catch (e) {
      if (e instanceof Error && !('code' in e)) throw e
      throw Error('Preview unavailable. Check target, permissions and rollback state.')
    }
  })
  orca.panels.handle('confirm', async ({ ticket }) => {
    try {
      const r = await actions.confirm(ticket)
      last = undefined
      schedule()
      return r
    } catch {
      throw Error('Change not confirmed. Check current state before previewing again.')
    }
  })
  orca.panels.handle('open', async ({ kind, id, index }) => {
    const i = last?.inbox.find((x) => x.id === id)
    if (kind === 'chat' && i?.chat) {
      await cli(['bot', 'chats', 'open', i.chat, '--bot', local(i.owner).name, '--focus'])
      return { opened: true }
    }
    if (
      kind === 'linked' &&
      i &&
      index !== undefined &&
      orca.host.has('workspace.list') &&
      orca.host.has('editor.open')
    ) {
      const home = local(i.owner)
      const workspace = (await orca.host.call('workspace.list', {})).workspaces.find(
        (w) => w.path === home.dir && (!w.hostId || w.hostId === 'local'),
      )
      const path = linkedFile(home.dir, i.refs[index])
      if (workspace && path)
        return orca.host.call('editor.open', { workspaceId: workspace.id, path })
    }
    if (
      kind === 'file' &&
      active &&
      last?.workspace?.id === id &&
      active.id === id &&
      orca.host.has('editor.open')
    )
      return orca.host.call('editor.open', {
        workspaceId: id,
        path: join(active.path, 'AGENTS.md'),
      })
    const r = last?.routines.find((r) => r.id === (i?.automation || id))
    if (kind === 'workspace' && r?.workspace && orca.host.has('workspace.open'))
      return orca.host.call('workspace.open', { workspaceId: r.workspace })
    throw Error('No verified target')
  })
}
