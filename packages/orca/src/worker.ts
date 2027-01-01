import { checkReturn, returnRequest } from '@botstack/core/review'
import { measurements } from '@botstack/core/measurements'
import { openDesk, flow, runCosts, roleMap } from './operations.ts'
import {
  returnNote,
  batchDecisions,
  routeDecisionReply,
  type Assignment,
} from '@botstack/core/delivery'
import { createHindsightClient } from '@botstack/core/hindsight'
import { projectContext } from '@botstack/core/memory-context'
import { loadRegistry, memoryStoreDir, memorySummary } from '@botstack/core/memory-store'
import { retime, screen } from '@botstack/core/media'
import { canonical, policyForBot, policyHash } from '@botstack/core/policy'
import { inspectMemory, type Fingerprint } from '@botstack/core/snapshot'
import {
  discoverEpisodes,
  projectPath,
  readEpisode,
  decisions,
} from '@botstack/core/episode'
import { proposeCheckpoint } from '@botstack/core/checkpoint'
import { adoption, openContextChat, type Adoption, type WindowDays } from './adoption.ts'
import { readiness } from './readiness.ts'
import { brief } from '@botstack/core/brief'
import { ledger } from '@botstack/core/ledger'
import { history } from '@botstack/core/quality-history'
import { benchmark } from '@botstack/core/benchmark'
import { verificationOnly } from '@botstack/core/workflow'
import { coordinate } from '@botstack/core/team'
import {
  loadOrcaPolicy,
  orcaBoundDelivery,
  orcaDelivery,
  registeredOrcaPolicyRoot,
} from './host.ts'
import type { OrcaWorkerApi } from 'orca/worker'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  cli,
  digest,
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
import { route, sharpen, verify, compare, safe } from '@botstack/core/core'
import { roles } from '@botstack/core/library'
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
  active = await current().catch(() => undefined)
  const workspace = () =>
    active && (!active.hostId || active.hostId === 'local') ? active.path : undefined
  const rules = () => loadOrcaPolicy(workspace(), config.policyPath)
  let assignments: Assignment[] = []
  let instructions = new Map<string, { key?: string; ack?: Fingerprint }>()
  let usage: Adoption | undefined
  let memory: Board['memory'] = []
  let episodes: Board['episodes'] = []
  let hash = ''
  const projects = new Map<string, string>()
  let shared: { path: string; file: string; context: string } | undefined
  const canReadShared = () =>
    !!workspace() && !!config.policyPath && orca.host.has('workspace.list')
  async function registered() {
    if (!canReadShared()) return
    const list = await orca.host.call('workspace.list', {})
    return registeredOrcaPolicyRoot(config.policyPath, list.workspaces)
  }
  orca.panels.handle('sharedEpisodes', async ({ enabled }) => {
    if (typeof enabled !== 'boolean') throw Error('Choose a workspace view')
    if (pending) await pending
    if (enabled) {
      const a = await current()
      if (!a || a.id !== active?.id || a.path !== workspace()) throw Error('Refresh workspace')
      const rootPath = await registered()
      if (!rootPath || rootPath === a.path)
        throw Error('Select a separate registered local policy workspace')
      shared = { path: rootPath, file: config.policyPath, context: a.id }
    } else shared = undefined
    await refresh()
    return { enabled: !!shared }
  })
  function inspectWorkspace() {
    const rootPath = shared?.path ?? workspace()
    projects.clear()
    episodes = []
    assignments = []
    const policy = rules()
    assignments = roleMap(policy, root)
    const h = policyHash(policy)
    hash = h.short
    memory = homes(root).map((b) => ({
      id: b.id,
      ...inspectMemory(
        b.dir,
        policyForBot(policy, b.id),
        instructions.get(b.id)?.key,
        instructions.get(b.id)?.ack,
      ),
    }))
    if (!rootPath) return
    for (const dir of discoverEpisodes(rootPath)) {
      try {
        const { state, consistent, policyStale } = readEpisode(
          projectPath(rootPath, dir),
          'compact',
          h.full,
        )
        const id = digest(JSON.stringify([rootPath, dir, state]))
        projects.set(id, dir)
        episodes.push({
          id,
          name: safe(state.episode || dir),
          rev: state.rev,
          active: decisions(state).length,
          consistent,
          policyStale: !!policyStale,
        })
      } catch {
        last?.missing.push('Invalid episode')
      }
    }
  }
  async function verifiedEpisode(id: string) {
    const dir = projects.get(id),
      base = shared?.path ?? workspace()
    const context = await current()
    if (
      !base ||
      !dir ||
      !context ||
      context.id !== active?.id ||
      context.path !== workspace() ||
      (shared &&
        (shared.file !== config.policyPath ||
          shared.context !== context.id ||
          (await registered()) !== base))
    )
      throw Error('Refresh workspace')
    const { state, consistent, policyStale } = readEpisode(
      projectPath(base, dir),
      'compact',
      policyHash(rules()).full,
    )
    if (!consistent || policyStale || digest(JSON.stringify([base, dir, state])) !== id)
      throw Error('Refresh and reconcile episode')
    return { state, dir }
  }
  orca.panels.handle('episodeBrief', async ({ id }) => {
    const { state, dir } = await verifiedEpisode(id)
    const proposal = proposeCheckpoint(state, 'handoff', {
      statePath: (dir === '.' ? '' : dir.replaceAll('\\', '/') + '/') + 'plan/STATE.json',
    })
    const text = JSON.stringify(proposal.brief, null, 2)
    if (text.length > 32000) throw Error('Oversized brief')
    return { text }
  })
  orca.settings.onDidChange(() => {
    void configure().catch(() => {
      stats.warnings++
    })
  })
  const actions = controller(
    root,
    cli,
    () => config.profiles,
    {
      get: async (key) => {
        await configure()
        return config[key]
      },
      set: async (key, value) => {
        if (!orca.host.has('settings.set')) throw Error('Settings unavailable')
        await orca.host.call('settings.set', { key, value })
        await configure()
      },
    },
    rules,
  )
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
      const version = events
      const observed = new Map<string, { key?: string; ack?: Fingerprint }>()
      scan = adoption(days, root, cli, Date.now(), rules(), (id, key, ack) => {
        observed.set(id, { key, ack })
      })
        .then((report) => {
          if (version !== events) return report
          instructions = report.offline ? new Map() : observed
          memory = memory?.map((m) => ({ ...m, ...report.rows.find((r) => r.id === m.id)?.memory }))
          usage = report
          status()
          return report
        })
        .finally(() => scans.delete(days))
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
  orca.panels.handle('flow', ({ days }) => flow(days, root, Date.now(), rules()))
  orca.panels.handle('runCosts', ({ days }) => runCosts(days, root))
  orca.panels.handle('routeDecisionReply', (input) => routeDecisionReply(input))
  orca.panels.handle('resumeProject', async ({ id }) => {
    const { dir } = await verifiedEpisode(id)
    const base = shared?.path ?? workspace()
    if (!base) throw Error('Refresh workspace')
    return projectContext({
      projectDir: dir,
      intent: 'resume',
      profile: 'coordination',
      workspace: base,
      policy: rules(),
      memoryDir: memoryStoreDir(root),
    })
  })
  orca.panels.handle('memoryStatus', async () => {
    const mDir = memoryStoreDir(root)
    const summary = memorySummary(mDir)
    const ep = loadRegistry(mDir).endpoint
    const health = ep ? await createHindsightClient(ep, { timeoutMs: 3000 }).health() : null
    return { ...summary, health }
  })
  orca.panels.handle('draftDelivery', async (input) => {
    if ('episodeId' in input) {
      const { state, dir } = await verifiedEpisode(input.episodeId)
      return orcaBoundDelivery(
        input.draft,
        dir,
        state.rev,
        policyHash(rules()).full,
        digest(canonical(state)),
      )
    }
    return { ...orcaDelivery(input), bound: false, executed: false }
  })
  orca.panels.handle('draftReport', returnNote)
  orca.panels.handle('returnRequest', returnRequest)
  orca.panels.handle('checkReturn', checkReturn)
  orca.panels.handle('batchDecisions', ({ choices }) => batchDecisions(choices))
  orca.panels.handle('retime', (input) => retime(input))
  orca.panels.handle('checkMedia', (input) => measurements(input))
  orca.panels.handle('screenExport', (input) => screen(input))
  orca.panels.handle('team', (input) => coordinate(input))
  orca.panels.handle('workflow', ({ goal, playbook }) => ({
    plan: route(goal, playbook),
    rewrite: sharpen(goal, playbook).prompt,
  }))
  orca.panels.handle('evidence', ({ map, claim }) => verify(map, claim))
  const status = () => {
    if (!orca.host.has('statusBar.update')) return
    const reports = usage && !usage.offline ? usage.rows.filter((r) => r.signals) : []
    const handoffs = reports.reduce(
      (n, r) => n + (r.pressure?.handoff ?? 0) + (r.signals?.workerHandoff ?? 0),
      0,
    )
    const compacted = reports.reduce((n, r) => n + (r.signals?.compacted ?? 0), 0)
    const conflicts = memory?.reduce((n, m) => n + m.conflicts, 0) ?? 0
    const text =
      'BotStack · ' +
      (last?.needs ?? '?') +
      ' decisions · ' +
      (last?.over ?? '?') +
      ' over · ' +
      stats.blocks +
      ' blocked · ' +
      (reports.length ? handoffs : '?') +
      ' handoff · ' +
      (reports.length ? compacted : '?') +
      ' compacted · ' +
      conflicts +
      ' conflicts'
    void orca.host
      .call('statusBar.update', {
        id: 'health',
        text,
        tone:
          handoffs || compacted || conflicts || stats.blocks || stats.warnings || last?.needs
            ? 'warning'
            : 'neutral',
        tooltip: [
          stats.last || 'Open BotStack',
          text,
          hash ? 'Policy ' + hash : 'Policy unknown',
          reports.length
            ? 'Usage · ' + usage?.days + 'd · ' + new Date(usage!.at).toLocaleString()
            : 'Refresh Adoption → Usage',
        ].join(' · '),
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
      const automatic = ['launch', 'orchestration'].includes(e.inputKind)
      const policy =
        automatic && (config.policyGuard || config.versionPointer || config.handoffGuard)
          ? rules()
          : {}
      const d = promptDecision(e.prompt, e.inputKind, config, policy)
      if ('oversized' in d && d.oversized) {
        stats.oversizedHandoffs++
        if (d.oversized.kind === 'launch') stats.oversizedLaunches++
      }
      if ('warning' in d && d.warning) {
        stats.warnings++
        stats.last = d.warning
        setImmediate(status)
      }
      if (d.deny) return deny(d.deny)
      verification(e.terminalId, verificationOnly.test(e.prompt))
      if (d.prompt) {
        if (config.contract) stats.contracts++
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
      const d = before(e, config, Date.now(), config.handoffGuard ? rules() : {})
      if ('warning' in d && d.warning) setImmediate(status)
      if ('deny' in d && d.deny) return deny(d.deny)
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
        if (
          shared &&
          (active?.id !== shared.context ||
            config.policyPath !== shared.file ||
            (await registered().catch(() => undefined)) !== shared.path)
        )
          shared = undefined
        last = await snapshot(root, cli, config.byteLimit, active)
        try {
          inspectWorkspace()
        } catch {
          hash = ''
          memory = []
          episodes = []
          last.missing.push('Policy unavailable')
        }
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
    usage = undefined
    instructions.clear()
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
  orca.panels.handle('entry', () => ({
    policyPath: config.policyPath,
    workspace: workspace(),
    root: fileURLToPath(new URL('../', import.meta.url)),
  }))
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
    let memoryMeta: Board['memoryMeta']
    try {
      memoryMeta = memorySummary(memoryStoreDir(root))
    } catch {}
    return {
      ...s,
      assignments,
      policyHash: hash,
      memory,
      episodes,
      ...(memoryMeta ? { memoryMeta } : {}),
      sharedAvailable: canReadShared(),
      sharedSelected: !!shared,
      policy: policy(),
      stats: { ...stats },
      routes,
      bias,
    }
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
    if (kind === 'desk') {
      const target = assignments.find((a) => a.id === id && a.lane === 'front')
      if (!target || !last?.fleet.some((b) => !b.server && b.id === id))
        throw Error('Refresh the front desk')
      return openDesk(id, rules(), root, cli, () =>
        roleMap(rules(), root).some((a) => a.id === id && a.role === target.role),
      )
    }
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
