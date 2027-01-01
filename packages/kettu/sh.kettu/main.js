// @ts-check
/// <reference types="@kettuai/plugin-api" />

// The deployment package pins these values locally. An unconfigured copy only reads lists.
/** @type {{project:string, ids?:string[], jobs:{id:string,bot:string,check:string}[]}} */
const site = /* LOCAL_SITE */ { project: '', jobs: [] }
const checks = [
  'flow_stems',
  'render_qc',
  'bgm',
  'hygiene',
  'hindsight_sync',
  'guanfeng_watch',
  'guanfeng_refresh',
  'out_publish',
]

/** @param {string} check @param {string} status */
async function record(check, status) {
  await kettu.call('storage.set', 'last.' + check, { status, time: Date.now() })
}

/** @param {typeof site.jobs[number]} job */
async function evaluate(job, manual = false) {
  if (!checks.includes(job.check) || !site.project) return
  const { routines } = await kettu.call('workspace.routines')
  const routine = routines.find((r) => r.id === job.id)
  if (!routine || routine.botId !== job.bot || routine.state !== 'off' || routine.running) return
  const result = await kettu.call('process.run', {
    cwd: site.project,
    command: '/usr/bin/python3',
    args: ['-IB', 'tools/orca-bots/kettu/preflight.py', manual ? 'manual' : 'tick', job.check],
    timeoutMs: job.check === 'hindsight_sync' ? 195000 : 75000,
  })
  if (result.timedOut || result.signal || result.exitCode !== 0) return record(job.check, 'error')
  const verdict = result.stdout.trim()
  if (verdict === 'idle') return
  if (verdict !== 'ready') return record(job.check, verdict === 'skip' ? 'skip' : 'error')
  const current = (await kettu.call('workspace.routines')).routines.find((r) => r.id === job.id)
  if (!current || current.botId !== job.bot || current.state !== 'off' || current.running)
    return record(job.check, 'blocked')
  const call = await kettu.call('tools.call', 'run_routine', { routine: job.id })
  return record(job.check, call.failed ? 'blocked' : 'submitted')
}

let busy = false
kettu.on('background.wake', async () => {
  if (busy || !site.jobs.length) return
  busy = true
  try {
    await Promise.all(site.jobs.map((job) => evaluate(job).catch(() => record(job.check, 'error'))))
    if (site.ids?.length) {
      try {
        const { bots, tasks } = await lists()
        await bridge('inbox', {
          bots: bots.map(({ id, needsUser, working }) => ({ id, needsUser, working })),
          tasks: tasks.map(({ id, needsUser, failed, updatedAt }) => ({
            id,
            needsUser,
            failed,
            updatedAt,
          })),
        })
      } catch {
        /* Never treat a missed snapshot as a zero count. */
      }
    }
  } finally {
    busy = false
  }
})

kettu.on('view.data', async ({ locale }) => {
  const zh = String(locale).startsWith('zh')
  const [{ bots: allBots }, { mcpServers }, { routines }] = await Promise.all([
    kettu.call('workspace.bots'),
    kettu.call('workspace.mcpServers'),
    kettu.call('workspace.routines'),
  ])
  const bots = site.ids?.length ? allBots.filter((b) => site.ids?.includes(b.id)) : allBots
  const servers = mcpServers.filter((m) => m.name.startsWith('botstack_'))
  const needs = bots.reduce((n, b) => n + b.needsUser, 0)
  const rows = [
    {
      id: 'summary',
      title: zh ? '团队概览' : 'Team overview',
      subtitle:
        bots.length +
        ' Bots   ·   ' +
        servers.filter((m) => m.enabled).length +
        '/' +
        servers.length +
        ' MCP   ·   ' +
        site.jobs.length +
        (zh ? ' 项预检配置' : ' prechecks'),
      end: needs + (zh ? ' 待决定' : ' waiting'),
    },
  ]
  if (site.project) {
    try {
      const state = await kettu.call('process.run', {
        cwd: site.project,
        command: '/usr/bin/python3',
        args: ['-IB', 'tools/orca-bots/kettu/preflight.py', 'status'],
        timeoutMs: 4000,
      })
      if (state.exitCode !== 0 || state.timedOut) throw Error()
      const s = JSON.parse(state.stdout)
      rows.push({
        id: 'sync',
        title: zh ? 'Hindsight · 最近一次同步' : 'Hindsight · Last sync',
        subtitle: String(s.at) + ' · ' + Number(s.documents) + (zh ? ' 份索引文档' : ' documents'),
        end: s.total ? Number(s.ok) + '/' + Number(s.total) : zh ? '空批次' : 'Empty batch',
      })
    } catch {
      rows.push({
        id: 'sync',
        title: 'Hindsight',
        subtitle: zh ? '无法读取同步状态' : 'Sync status unavailable',
        end: '—',
      })
    }
  }
  if (site.ids?.length) {
    try {
      const d = /** @type {Payload} */ (await dashboard())
      rows.push({
        id: 'desk-status',
        title: zh ? '工作台连接' : 'Workbench',
        subtitle:
          d.projects.length +
          ' projects · ' +
          d.workers.length +
          ' workers · ' +
          d.workflows.length +
          ' workflows · ' +
          d.usage.length +
          ' usage groups',
        end:
          d.bots.filter(/** @param {Payload} b */ (b) => !b.issues.length).length +
          '/' +
          d.bots.length +
          ' Bots',
      })
    } catch (e) {
      rows.push({
        id: 'desk-status',
        title: 'BotStack',
        subtitle:
          e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'Dashboard unavailable',
        end: '!',
      })
    }
  }
  for (const job of site.jobs) {
    const r = routines.find((v) => v.id === job.id)
    const last = /** @type {{status:string,time:number}|null} */ (
      await kettu.call('storage.get', 'last.' + job.check)
    )
    const status = last ? last.status : '—'
    const label = zh
      ? { skip: '已跳过', error: '预检失败', submitted: '已提交', blocked: '提交受阻' }[status]
      : status
    rows.push({
      id: 'job-' + job.check,
      title: r?.name || job.check,
      subtitle:
        r?.state === 'off'
          ? (zh ? '独立预检 · ' : 'Precheck · ') + (last ? new Date(last.time).toISOString() : '—')
          : zh
            ? '原生调度或未接管'
            : 'Native schedule or unmanaged',
      end: label || status,
    })
  }
  for (const b of bots.sort((a, b) => b.needsUser - a.needsUser))
    rows.push({ id: b.id, title: b.name, subtitle: '@' + b.handle + ' · ' + b.agent, end: b.state })
  for (const m of servers)
    rows.push({
      id: 'mcp-' + m.id,
      title: m.name,
      subtitle: zh ? '注册状态' : 'Registration',
      end: m.enabled ? 'ON' : 'OFF',
    })
  return { rows }
})
kettu.on('action.run', async ({ action }) => {
  if (action === 'open') {
    await kettu.call('ui.openView', 'desk')
    return
  }
  return { open: { view: 'overview' } }
})

/** @typedef {Record<string,any>} Payload */
/** @param {string} op @param {Payload} args @returns {Promise<Payload>} */
async function bridge(op, args) {
  if (!site.project) throw Error('HOST_NOT_CONFIGURED')
  const result = await kettu.call('process.run', {
    command: '/usr/bin/python3',
    args: ['-IB', 'tools/orca-bots/kettu/bridge.py', 'panel'],
    input: JSON.stringify({ op, args }),
    cwd: site.project,
    timeoutMs: 100000,
  })
  if (result.timedOut || result.signal || result.stdoutCut) throw Error('CHECK_OUTCOME')
  if (!result.stdout) throw Error('RUNTIME_UNAVAILABLE')
  const msg = JSON.parse(result.stdout)
  if (!msg.ok || result.exitCode !== 0) throw Error(msg.error || 'OPERATION_FAILED')
  return msg.data
}

async function lists() {
  const [{ bots }, { workflows }, { routines }, page] = await Promise.all([
    kettu.call('workspace.bots'),
    kettu.call('workspace.workflows'),
    kettu.call('workspace.routines'),
    kettu.call('workspace.tasks', { limit: 500 }),
  ])
  const ids = site.ids || []
  const managed = workflows.filter((w) => w.source === 'plugin' && w.name.startsWith('BotStack · '))
  const keys = new Set(
    routines
      .filter((r) => site.jobs.some((j) => j.id === r.id && j.bot === r.botId))
      .map((r) => r.projectKey)
      .filter(Boolean),
  )
  const projectKey = keys.size === 1 ? [...keys][0] : null
  return {
    projectKey,
    bots: bots.filter((b) => ids.includes(b.id)),
    workflows: managed,
    routines: routines.filter(
      (r) => projectKey && r.projectKey === projectKey && r.botId && ids.includes(r.botId),
    ),
    tasks: page.tasks.filter(
      (t) => projectKey && t.projectKey === projectKey && managed.some((w) => w.id === t.workflowId),
    ),
  }
}

/** @param {string|null} key */
async function usage(key) {
  if (!key) return []
  const sums = new Map()
  const from = Date.now() - 7 * 86400000
  /** @type {string|null} */
  let cursor = null
  do {
    /** @type {import('@kettuai/plugin-api').UsageBucketsListResult} */
    const page = await kettu.call('usage.buckets.list', {
      from,
      to: Date.now(),
      projectKey: key,
      cursor,
      limit: 2000,
    })
    for (const x of page.buckets) {
      if (!x.counted || x.projectKey !== key) continue
      const model = x.model || x.agentId
      const v = sums.get(model) || { model, tokens: 0, turns: 0, usd: 0, unpriced: 0 }
      if (x.estUsd === null) v.unpriced++
      else v.usd += x.estUsd
      v.turns += x.turns
      v.tokens +=
        x.inputTokens + x.outputTokens + x.reasoningTokens + x.cacheReadTokens + x.cacheWriteTokens
      sums.set(model, v)
    }
    cursor = page.nextCursor
  } while (cursor)
  return [...sums.values()].sort((a, b) => b.tokens - a.tokens)
}

/** @param {string} id */
async function binding(id) {
  if (!site.ids?.includes(id)) throw Error('OUT_OF_SCOPE')
  const result = await kettu.call('tools.call', 'get_bot', { bot: id, includeRole: false })
  let info = /** @type {Payload} */ (result.data)
  if (!info && !result.failed)
    try {
      info = JSON.parse(result.text)
    } catch {}
  const bot = info?.bot ?? info
  if (result.failed || bot?.id !== id || !Array.isArray(bot.ownTools))
    throw Error('BINDING_UNVERIFIED')
  const names = /** @param {string} kind */ (kind) =>
    bot.ownTools
      .filter(/** @param {Payload} t */ (t) => t.kind === kind)
      .map(/** @param {Payload} t */ (t) => t.name)
  return { model: bot.model, effort: bot.effort, tools: names('mcp'), skills: names('skill') }
}
/** @param {Awaited<ReturnType<typeof lists>>} live @param {Payload[]} sent */
function linkedSessions(live, sent) {
  const refs = new Map()
  for (const b of live.bots) if (b.sessionId) refs.set(b.sessionId, b.name)
  for (const r of live.routines) if (r.lastRun?.sessionId) refs.set(r.lastRun.sessionId, r.name)
  for (const t of live.tasks)
    if (!t.archived)
      for (const s of t.steps) if (s.sessionId) refs.set(s.sessionId, t.workflow + ' · ' + s.name)
  for (const r of sent) {
    const b = live.bots.find((b) => b.id === r.bot)
    if (b && r.session) refs.set(r.session, b.name)
  }
  return refs
}
let recording = Promise.resolve()
kettu.on('session.turnEnded', async ({ session, usage }) => {
  if (!site.ids?.length || !['bot_main', 'bot_work', 'task', 'routine'].includes(session.origin))
    return
  const live = await lists()
  const recent = await kettu.call('storage.get', 'sent.history')
  const refs = linkedSessions(live, Array.isArray(recent) ? recent : [])
  if (!refs.has(session.id)) return
  const tokens = usage?.peakContextTokens
  recording = recording
    .catch(() => {})
    .then(async () => {
      const saved = await kettu.call('storage.get', 'context.samples')
      const rows = /** @type {Payload[]} */ (Array.isArray(saved) ? saved : [])
      const keep = rows.filter((s) => s.id !== session.id && refs.has(s.id))
      if (
        typeof tokens === 'number' &&
        Number.isSafeInteger(tokens) &&
        tokens > 0 &&
        !session.archived
      )
        keep.unshift({ id: session.id, at: session.lastTurn?.endedAt || Date.now(), tokens })
      await kettu.call('storage.set', 'context.samples', keep.slice(0, 60))
    })
  await recording
})

async function handoffs() {
  const raw = await kettu.call('storage.get', 'sent.history')
  const rows = /** @type {Payload[]} */ (Array.isArray(raw) ? raw : [])
  return Promise.all(
    rows
      .filter((r) => site.ids?.includes(r.bot))
      .slice(0, 40)
      .map(async (r) => {
        const s = r.session ? await kettu.call('sessions.get', r.session).catch(() => null) : null
        return {
          ...r,
          session: s?.id,
          state: s?.lastTurn?.outcome || s?.state,
          waiting: s?.waiting,
          duration: s?.lastTurn?.durationMs,
        }
      }),
  )
}
async function coverage() {
  const result = await kettu.call('process.run', {
    command: '/usr/bin/python3',
    args: ['-IB', 'tools/orca-bots/kettu/bridge.py', 'coverage'],
    cwd: site.project,
    timeoutMs: 5000,
  })
  if (result.exitCode !== 0 || result.timedOut || result.stdoutCut)
    throw Error('COVERAGE_UNAVAILABLE')
  return JSON.parse(result.stdout)
}
async function dashboard() {
  const [data, live, { mcpServers }] = await Promise.all([
    bridge('dashboard', {}),
    lists(),
    kettu.call('workspace.mcpServers'),
  ])
  const bots = await Promise.all(
    live.bots.map(async (b) => {
      const expected = data.roles[b.id]
      const issues = []
      const actual = await binding(b.id).catch(() => null)
      const name = 'botstack_' + expected?.profile
      if (!actual) issues.push('绑定未核验 / Binding unverified')
      if (
        actual &&
        (!actual.tools.includes(name) ||
          actual.tools.some(/** @param {string} n */ (n) => n.startsWith('botstack_') && n !== name))
      )
        issues.push('MCP 范围异常 / Profile mismatch')
      if (!mcpServers.some((s) => s.name === name && s.enabled))
        issues.push('MCP 未启用 / MCP unavailable')
      if (actual && expected?.skills.some(/** @param {string} s */ (s) => !actual.skills.includes(s)))
        issues.push('技能缺失 / Missing skill')
      return {
        ...b,
        ...(actual || { tools: [], skills: [], model: expected?.model, effort: expected?.effort }),
        issues,
      }
    }),
  )
  const routines = await Promise.all(
    live.routines.map(async (r) => {
      const job = site.jobs.find((j) => j.id === r.id && j.bot === r.botId)
      return job
        ? { ...r, check: job.check, lastCheck: await kettu.call('storage.get', 'last.' + job.check) }
        : r
    }),
  )
  const allowed = (await kettu.call('tools.list')).tools.some((t) => t.name === 'handoff_to_bot')
  const sent = await handoffs()
  const refs = linkedSessions(live, sent)
  const raw = await kettu.call('storage.get', 'context.samples')
  const samples = /** @type {Payload[]} */ (Array.isArray(raw) ? raw : [])
  const t = data.thresholds || {}
  const context = samples
    .filter((s) => refs.has(s.id))
    .map((s) => ({
      ...s,
      name: refs.get(s.id),
      action:
        s.tokens >= (t.handoffTokens ?? t.handoff ?? 350000)
          ? 'handoff'
          : s.tokens >= (t.prepareTokens ?? t.prepare ?? 250000)
            ? 'prepare'
            : null,
    }))
  return {
    ...data,
    ...live,
    bots,
    routines,
    permissions: { dispatch: allowed },
    handoffs: sent,
    context,
    coverage: await coverage().catch(() => null),
    usage: await usage(live.projectKey).catch(() => []),
  }
}

const readOps = ['project', 'health', 'context', 'preview', 'checkpoint', 'plan']
const writeOps = ['register', 'pause', 'resume', 'propose', 'approve', 'reject', 'revoke', 'sync']
/** @param {string} op @param {Payload} args */
async function respond(op, args) {
  if (op === 'dashboard') return dashboard()
  if (readOps.includes(op)) return bridge(op, args)
  if (op === 'session') {
    const l = await lists()
    if (
      !(await handoffs()).some((r) => r.session && r.session === args.session) &&
      !l.bots.some((b) => b.sessionId === args.session) &&
      !l.tasks.some((t) => t.steps.some((s) => s.sessionId === args.session)) &&
      !l.routines.some((r) => r.lastRun?.sessionId === args.session)
    )
      throw Error('OUT_OF_SCOPE')
    await kettu.call('ui.focusSession', args.session)
    return { opened: true }
  }
  if (op === 'workflow') {
    const { projectKey, workflows } = await lists()
    if (
      !projectKey ||
      !workflows.some(
        (w) => w.id === args.workflow && w.usable && w.enabled && w.approval === 'approved',
      )
    )
      throw Error('WORKFLOW_UNAVAILABLE')
    await kettu.call('ui.compose', { project: projectKey, workflowId: args.workflow })
    return { opened: true }
  }
  if (args.confirmed !== true) throw Error('CONFIRMATION_REQUIRED')
  if (writeOps.includes(op)) return bridge(op, args)
  if (op === 'dispatch') {
    const { bots } = await dashboard()
    const b = bots.find((b) => b.id === args.bot)
    if (!b || b.state === 'paused' || b.issues.length) throw Error('BINDING_UNVERIFIED')
    const current = await binding(b.id)
    const draft = await bridge('dispatch', { ...args, bindings: current.tools })
    if (draft.bot !== b.id || !draft.text || draft.bytes > 1600) throw Error('INVALID_HANDOFF')
    const r = await kettu.call('tools.call', 'handoff_to_bot', {
      bot: b.id,
      text: draft.text,
      title: 'BotStack · ' + b.name,
    })
    if (r.failed) throw Error('HANDOFF_FAILED')
    let info = /** @type {Payload} */ (r.data)
    if (!info)
      try {
        info = JSON.parse(r.text)
      } catch {}
    const receipt = {
      bot: b.id,
      project: args.id,
      at: Date.now(),
      bytes: draft.bytes,
      session: info?.botSessionId ?? null,
      requestId: info?.requestId ?? null,
    }
    let saved = true
    try {
      const items = await kettu.call('storage.get', 'sent.history')
      await kettu.call(
        'storage.set',
        'sent.history',
        [receipt, ...(Array.isArray(items) ? items : [])].slice(0, 40),
      )
    } catch {
      saved = false
    }
    return { submitted: true, saved, requestId: receipt.requestId, session: receipt.session }
  }
  if (op === 'retry') {
    const r = (await lists()).routines.find((t) => t.id === args.routine)
    if (!r || r.running) throw Error('BUSY')
    const job = site.jobs.find((j) => j.id === r.id && j.bot === r.botId)
    if (job) {
      if (r.state !== 'off') throw Error('SCHEDULE_CHANGED')
      const last = await kettu.call('storage.get', 'last.' + job.check)
      await evaluate(job, true)
      const now = /** @type {Payload} */ (await kettu.call('storage.get', 'last.' + job.check))
      if (!now || JSON.stringify(last) === JSON.stringify(now))
        return { submitted: false, reason: 'idle' }
      return { submitted: now.status === 'submitted', reason: now.status }
    }
    if (r.state !== 'on') throw Error('INACTIVE')
    const result = await kettu.call('tools.call', 'run_routine', { routine: r.id })
    if (result.failed) throw Error('RUN_FAILED')
    return { submitted: true }
  }
  throw Error('UNKNOWN_OPERATION')
}

const inflight = new Set()
kettu.on('ui.message', async ({ view, frame, message }) => {
  if (view !== 'desk' || !frame || !message || typeof message !== 'object') return
  const { id, op, args } = /** @type {Payload} */ (message)
  if (
    typeof id !== 'string' ||
    id.length > 90 ||
    typeof op !== 'string' ||
    !args ||
    typeof args !== 'object'
  )
    return
  const key = op === 'dispatch' ? 'dispatch' : frame + '/' + id
  if (inflight.has(key)) {
    if (op === 'dispatch')
      await kettu.call('ui.postMessage', { id, ok: false, error: 'BUSY' }, { frame })
    return
  }
  inflight.add(key)
  try {
    const data = await respond(op, args)
    await kettu.call('ui.postMessage', { id, ok: true, data }, { frame })
  } catch (e) {
    const error =
      e instanceof Error && /^[A-Z_]{2,52}$/.test(e.message) ? e.message : 'REQUEST_FAILED'
    await kettu.call('ui.postMessage', { id, ok: false, error }, { frame })
  } finally {
    inflight.delete(key)
  }
})
