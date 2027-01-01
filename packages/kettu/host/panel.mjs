import { readFileSync, writeFileSync, renameSync, readdirSync, lstatSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { environment, digest, regular, activity } from './src/local.ts'
import { checkedPolicy, canonical, policyHash, lintPolicyText } from './src/policy.ts'
import { projectPath, readEpisode, sanitized, validateDispatch } from './src/episode.ts'
import { proposeCheckpoint } from './src/checkpoint.ts'
import { projectContext } from './src/memory-context.ts'
import * as store from './src/memory-store.ts'
import { route, sharpen, verify, leak, privatePath } from './src/core.ts'
import { brief } from './src/brief.ts'
import {
  delivery,
  returnNote,
  batchDecisions,
  routeDecisionReply,
  boundDelivery,
} from './src/delivery.ts'
import { checkpoint } from './src/handoff.ts'
import { returnRequest, checkReturn } from './src/review.ts'
import { screen, retime } from './src/media.ts'
import { measurements } from './src/measurements.ts'
import { coordinate } from './src/team.ts'
import { benchmark } from './src/benchmark.ts'
import { budget } from './src/budget.ts'
import { assess } from './src/quality.ts'
import { compareOutcomes } from './src/outcomes.ts'
import { createHindsightClient } from './src/hindsight.ts'

const { workspace, policyPath, memoryDir: dir } = environment()
const policy = checkedPolicy(JSON.parse(regular(policyPath)))
const hash = policyHash(policy).full
const shared = dirname(policyPath)
const roles = JSON.parse(regular(join(dir, 'roles.json')))
const registry = store.loadRegistry(dir)
const manifest = store.loadManifest(dir)
const proposals = Object.values(store.loadProposals(dir).proposals)
const file = (name) => join(dir, name)
const failure = (code) => {
  throw Object.assign(Error(code), { publicCode: code })
}
const check = (v, code = 'INVALID') => {
  if (!v) failure(code)
}
const sha = (value) => digest(canonical(value))
const list = (path) =>
  readdirSync(path, { withFileTypes: true }).filter((x) => !x.name.startsWith('.'))
const exists = (p) => lstatSync(p, { throwIfNoEntry: false })?.isFile()
const read = (p) => JSON.parse(regular(p))
const tools = {
  route: (x) => route(x.goal, x.playbook),
  sharpen: (x) => sharpen(x.goal, x.playbook),
  brief: (x) => brief(x.goal),
  delivery: (x) => delivery(x, { hostLabel: 'Kettu' }),
  returnNote,
  batchDecisions: (x) => batchDecisions(x.requests ?? x),
  routeDecisionReply,
  checkpoint,
  returnRequest,
  checkReturn,
  retime,
  measurements,
  screen,
  coordinate,
  benchmark,
  verify: (x) => verify(x.map, x.claim),
  budget,
  assess,
  compareOutcomes,
  dispatch_validate: (x) => validateDispatch(x, policy, x.state),
  policy_check: (x) => ({
    violations: lintPolicyText(String(x.text || x.command || ''), policy),
    policyHash: hash,
  }),
}
function sources(path) {
  const plan = join(path, 'plan')
  if (!lstatSync(plan, { throwIfNoEntry: false })?.isDirectory()) return []
  return list(plan)
    .filter((f) => f.isFile() && /^(?:STATE\.json|[^/]+\.md)$/iu.test(f.name))
    .map((f) => 'plan/' + f.name)
    .sort()
}
function discover() {
  // Follow only known project layouts, never a path supplied by a view.
  const paths = new Map()
  for (const project of Object.values(registry.projects)) {
    check(project.projectId === store.projectIdFor(project.workspacePath), 'REGISTRY_ID')
    paths.set(project.projectId, project.workspacePath)
  }
  for (const series of list(workspace).filter((d) => d.isDirectory())) {
    const projects = join(workspace, series.name, 'projects')
    if (!lstatSync(projects, { throwIfNoEntry: false })?.isDirectory()) continue
    for (const folder of list(projects).filter((d) => d.isDirectory())) {
      const episode = join(projects, folder.name)
      for (const version of list(episode).filter((d) => d.isDirectory() && /^v\d/.test(d.name))) {
        const path = join(episode, version.name)
        if (sources(path).some((s) => /^plan\/(?:LAB_)?STATE\./.test(s)))
          paths.set(store.projectIdFor(path), path)
      }
    }
  }
  return paths
}
function board(id, path) {
  const reg = registry.projects[id]
  const relativePath = relative(workspace, path)
  const base = {
    id,
    label: reg?.label || relativePath,
    dir: relativePath,
    status: reg?.status || 'unregistered',
  }
  try {
    check(projectPath(workspace, path) === path)
    const candidates = sources(path)
    if (candidates.includes('plan/STATE.json'))
      return { ...base, ...readEpisode(path, 'compact', hash) }
    if (candidates.includes('plan/LAB_STATE.md')) {
      const lab = regular(join(path, 'plan/LAB_STATE.md'))
      const decisions = candidates.includes('plan/LAB_DECISIONS.md')
        ? regular(join(path, 'plan/LAB_DECISIONS.md'))
        : ''
      return {
        ...base,
        lab: true,
        state: {
          rev: 0,
          currentGate: 'LAB',
          nextAction: lab.slice(0, 480),
          labState: lab.slice(0, 22000),
          labDecisions: decisions.slice(0, 22000),
          sourceHash: digest(lab + '\n' + decisions),
        },
        consistent: true,
        policyStale: false,
      }
    }
    failure('PLAN_MISSING')
  } catch {
    return { ...base, state: {}, consistent: false, policyStale: null, issue: 'PLAN_UNREADABLE' }
  }
}
function describe(b) {
  const { state, ...base } = b
  return {
    ...base,
    rev: state.rev,
    currentGate: state.currentGate,
    nextAction: String(state.nextAction ?? '').slice(0, 320),
  }
}
function project(id, path) {
  const boardData = board(id, path)
  const reg = registry.projects[id]
  const docs = Object.values(manifest.blocks).filter((d) => d.projectId === id)
  const queue = proposals.filter((p) => p.projectId === id)
  return {
    ...boardData,
    stamp: sha([hash, boardData, reg ?? null, docs, queue]),
    sources: reg?.approvedSources ?? [],
    bankId: reg?.bankId ?? null,
    candidates: boardData.issue ? [] : sources(path),
    proposals: queue.map(({ proposalId, status, summary, authorRole, evidenceRef, sourceRev }) => ({
      proposalId,
      status,
      summary,
      authorRole,
      evidenceRef,
      sourceRev,
    })),
    documents: docs.map(({ documentId, relPath, sourceRev, status, kind }) => ({
      documentId,
      relPath,
      sourceRev,
      status,
      kind,
    })),
  }
}
function refreshInbox(bots, tasks) {
  const at = Date.now(),
    mapped = bots.filter((b) => roles[b.id])
  const items = mapped
    .filter((b) => b.needsUser > 0)
    .map((b) => ({
      owner: digest(b.id).slice(0, 12),
      number: 'bot-' + digest(b.id).slice(0, 8),
      status: 'needs_user',
      at,
    }))
  for (const t of tasks.filter((t) => t.needsUser || t.failed))
    items.push({
      owner: 'workflow',
      number: digest(t.id).slice(0, 12),
      status: t.failed ? 'error' : 'needs_user',
      at: t.updatedAt,
    })
  const data = {
    at,
    items,
    needs: mapped.reduce((n, b) => n + b.needsUser, 0) + tasks.filter((t) => t.needsUser).length,
    pending: mapped.reduce((n, b) => n + b.working, 0),
  }
  const target = file('kettu-inbox.json'),
    tmp = target + '.' + process.pid
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: 'wx' })
  renameSync(tmp, target)
  return { at, needs: data.needs }
}
async function handle(op, a) {
  if (op === 'inbox') return refreshInbox(a.bots, a.tasks)
  if (op === 'plan') {
    check(Object.hasOwn(tools, a.tool) && a.input && typeof a.input === 'object')
    return tools[a.tool](a.input)
  }
  const paths = discover()
  if (op === 'dashboard') {
    const { totals, projects } = store.memorySummary(dir)
    const last = exists(file('last-autosync.json')) ? read(file('last-autosync.json')) : {}
    const { at, projects: count, failed } = last
    const routes = Object.entries(read(join(shared, 'routes.json')).routes).map(([name, v]) => ({
      name,
      stage: v.stage,
      pipeline: v.pipeline,
      skill: v.skill,
      auto: v.auto,
    }))
    const workers = Object.entries(policy.workers ?? {}).map(
      ([id, { owner, agent, model, effort }]) => ({ id, owner, agent, model, effort }),
    )
    return {
      policyHash: hash,
      thresholds: policy.contextThresholds ?? {},
      roles,
      activity: activity(dir),
      routes,
      workers,
      tools: Object.keys(tools),
      memory: { totals, last: { at, projects: count, failed } },
      projects: [...paths].map(([id, path]) => {
        const m = projects.find((p) => p.projectId === id)
        return {
          ...describe(board(id, path)),
          activeBlocks: m?.activeBlocks ?? 0,
          pendingProposals: m?.pendingProposals ?? 0,
        }
      }),
    }
  }
  const { id } = a
  const path = paths.get(id)
  check(path, 'UNKNOWN_PROJECT')
  const b = project(id, path)
  if (op === 'project') return b
  check(a.stamp === b.stamp, 'STALE')
  const reg = registry.projects[id]
  if (op === 'health') {
    check(reg && registry.endpoint)
    const hs = createHindsightClient(registry.endpoint)
    return { health: await hs.health(), stats: await hs.stats(reg.bankId) }
  }
  if (op === 'context') {
    check(!b.issue && b.consistent, 'PROJECTION_MISMATCH')
    if (a.query)
      check(typeof a.query === 'string' && !leak.test(a.query) && !privatePath.test(a.query))
    const result = await projectContext({
      projectDir: path,
      workspace,
      profile: 'coordination',
      intent: a.query ? 'lookup' : 'resume',
      query: a.query || undefined,
      policy,
      memoryDir: dir,
    })
    check(project(id, path).stamp === b.stamp, 'STALE')
    return result
  }
  if (
    op === 'revoke' ||
    op === 'approve' ||
    op === 'reject' ||
    op === 'register' ||
    op === 'sync' ||
    op === 'propose' ||
    op === 'pause' ||
    op === 'resume' ||
    op === 'dispatch'
  )
    check(a.confirmed === true, 'CONFIRMATION_REQUIRED')
  if (op === 'revoke') {
    const block = manifest.blocks[a.documentId]
    check(
      reg &&
        block?.projectId === id &&
        block.bankId === reg.bankId &&
        block.documentId === a.documentId &&
        block.status !== 'revoked',
      'INVALID_TARGET',
    )
    const p = proposals.find((p) => p.projectId === id && p.documentId === a.documentId)
    return store.revokeMemory(
      dir,
      p ? { kind: 'proposal', id: p.proposalId } : { kind: 'document', id: block.documentId },
    )
  }
  if (op === 'reject') {
    check(
      proposals.some(
        (p) => p.projectId === id && p.proposalId === a.proposalId && p.status === 'pending',
      ),
      'INVALID_TARGET',
    )
    return store.rejectProposal(dir, a.proposalId)
  }
  if (op === 'pause' || op === 'resume') {
    check(
      reg &&
        reg.status === (op === 'pause' ? 'active' : 'paused') &&
        !manifest.tombstones.projects.includes(id),
    )
    reg.status = op === 'pause' ? 'paused' : 'active'
    reg.updatedAt = Date.now()
    store.saveRegistry(dir, registry)
    return { status: reg.status }
  }
  check(!b.issue && b.consistent, 'PROJECTION_MISMATCH')
  if (op === 'preview' || op === 'sync') {
    const plan = store.planProjectSync(dir, id, policy)
    const info = {
      planId: sha(plan),
      unchanged: plan.unchanged,
      toRetain: plan.toRetain.length,
      toReplace: plan.toReplace.length,
      toRemove: plan.toRemove.length,
    }
    if (op === 'preview') return info
    check(!b.policyStale && a.planId === info.planId, 'STALE')
    return store.applyProjectSync(dir, id, policy)
  }
  check(!b.policyStale, 'STALE_POLICY')
  if (op === 'register') {
    check(
      Array.isArray(a.sources) &&
        a.sources.length &&
        a.sources.every((x) => b.candidates.includes(x)),
      'INVALID_SOURCE',
    )
    check(!manifest.tombstones.projects.includes(id) && (!reg || reg.status !== 'revoked'))
    check(
      !Object.values(registry.projects).some(
        (p) => p.projectId !== id && p.bankId === (reg?.bankId ?? store.defaultBankFor(id)),
      ),
    )
    const p = store.registerProject(dir, {
      workspacePath: path,
      label: b.label.slice(-80),
      approvedSources: a.sources,
      bankId: reg?.bankId,
      status: reg?.status,
    })
    return { id, status: p.status, sources: p.approvedSources }
  }
  if (op === 'propose')
    return store.submitProposal(dir, {
      projectId: id,
      sourceRev: b.state.rev,
      authorRole: 'owner',
      summary: a.summary,
      evidenceRef: a.evidenceRef,
    })
  if (op === 'approve') {
    const p = proposals.find((p) => p.projectId === id && p.proposalId === a.proposalId)
    check(p && p.status === 'pending' && p.sourceRev === b.state.rev, 'STALE_PROPOSAL')
    return store.approveProposal(dir, p.proposalId)
  }
  check(!b.lab, 'LAB_READ_ONLY')
  if (op === 'checkpoint')
    return proposeCheckpoint(b.state, 'handoff', { statePath: b.dir + '/plan/STATE.json' })
  if (op === 'dispatch') {
    const owner = roles[a.bot]
    check(Object.hasOwn(roles, a.bot) && owner?.role, 'UNKNOWN_BOT')
    check(
      Array.isArray(a.bindings) &&
        a.bindings.includes('botstack_' + owner.profile) &&
        !a.bindings.some((n) => n.startsWith('botstack_') && n !== 'botstack_' + owner.profile),
      'BINDING_UNVERIFIED',
    )
    check(typeof a.text === 'string' && !leak.test(a.text) && !privatePath.test(a.text))
    a.text = a.text.trim().replace(/\r?\n/g, ' / ')
    const blind = owner.role === 'judge'
    if (blind)
      check(
        !/plan\/|\.tsx?\b|decision|原始工程|作者|脚本|源码|角色设定|project_context/i.test(a.text),
        'BLIND_ISOLATED',
      )
    const draft = boundDelivery(
      {
        role: owner.role,
        formal: true,
        revision: b.state.rev,
        policyHash: hash,
        change: a.text,
        scope: blind ? '仅审查指定盲审包' : '只处理本轮明确范围，按角色文件边界执行',
        locks: '不得擅改已锁项或代签',
        evidence: '返回可复核证据和未核实项',
        stop: '权限不足、项目版本变化或证据缺失立即停下',
      },
      b.dir,
      b.state.rev,
      hash,
      digest(canonical(b.state)),
      { hostLabel: 'Kettu' },
    )
    check(
      draft.role === owner.role && validateDispatch({ prompt: draft.text }, policy, b.state).ok,
      'INVALID_HANDOFF',
    )
    return { bot: a.bot, text: draft.text, bytes: draft.bytes }
  }
  failure('UNKNOWN_OPERATION')
}
try {
  const request = readFileSync(0, 'utf8')
  check(Buffer.byteLength(request) < 196608)
  const { op, args } = JSON.parse(request)
  const data = await handle(op, args ?? {})
  const output = JSON.stringify({ ok: true, data: sanitized(data) })
  check(Buffer.byteLength(output) < 242000, 'RESULT_TOO_LARGE')
  console.log(output)
} catch (e) {
  console.log(
    JSON.stringify({
      ok: false,
      error: e.publicCode || (/^[A-Z_]{1,36}$/.test(e.code) ? e.code : 'INVALID_OR_UNAVAILABLE'),
    }),
  )
}
