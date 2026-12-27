import { boundDelivery, type BoundDelta } from './delivery.ts'
import { inspectMemory } from './snapshot.ts'
import {
  canonical,
  checkedPolicy,
  loadPolicy,
  lintPolicyText,
  policyHash,
  matchesHash,
} from './policy.ts'
import {
  EpisodeError,
  projectPath,
  readEpisode,
  episodeState,
  validateDispatch,
} from './episode.ts'
import { proposeCheckpoint, receiptAck } from './checkpoint.ts'
import { projectContext } from './memory-context.ts'
import { memoryStoreDir } from './memory-store.ts'
import { dirname, join, relative } from 'node:path'
import { realpathSync } from 'node:fs'
import { benchmark, type Benchmark } from './benchmark.ts'
import { createInterface } from 'node:readline'
import { route, sharpen, verify, family } from './core.ts'
import {
  snapshot,
  diagnostics,
  digest,
  judges,
  toolsFor,
  homes,
  roots,
  inventory,
  regular,
  within,
} from './local.ts'
import { goal, evidence, team, benchmarkSchema, memoryTools } from './schemas.ts'
import { coordinate, type Team } from './team.ts'
import { goalLimit } from './workflow.ts'
import { serverProfile, toolProfiles } from './profiles.ts'
const tool = (
  name: string,
  description: string,
  properties: object,
  required = Object.keys(properties),
) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false },
})
const profile = serverProfile(process.argv.slice(2))
const allowed = toolProfiles[profile]
function botHostDefaults(cwd: string) {
  if (process.env.BOTSTACK_POLICY_PATH || process.env.BOTSTACK_WORKSPACE) return {}
  const r = roots()
  try {
    const resolvedCwd = realpathSync(cwd)
    if (resolvedCwd !== realpathSync(r.bots) && !within(r.bots, resolvedCwd)) return {}
  } catch {
    return {}
  }
  for (const key of ['local.botstack', 'ricardo121380.botstack', '129812278.botstack']) {
    try {
      const s = JSON.parse(regular(join(r.data, 'plugins-data', key, 'settings.json')))
      if (typeof s?.policyPath === 'string' && s.policyPath.trim()) {
        const policyPath = s.policyPath.trim()
        const norm = policyPath.replaceAll('\\', '/')
        const suffix = '/tools/orca-bots/shared/policy.json'
        const workspace = norm.endsWith(suffix)
          ? policyPath.slice(0, -suffix.length)
          : dirname(policyPath)
        return { policyPath, workspace }
      }
    } catch {}
  }
  return {}
}
async function memoryCall(name: keyof typeof memoryTools, a: Record<string, unknown>) {
  for (const [key, value] of Object.entries(a)) {
    const spec = (memoryTools[name] as Record<string, { type: string; maxLength?: number }>)[key]
    if (
      spec.type === 'integer'
        ? !Number.isSafeInteger(value) || Number(value) < 0
        : typeof value !== spec.type || value === null || Array.isArray(value)
    )
      throw Error('Invalid argument')
    if (typeof value === 'string' && (!value.trim() || value.length > (spec.maxLength ?? 2048)))
      throw Error('Invalid string')
  }
  const hostDefaults = botHostDefaults(process.cwd())
  const workspace = process.env.BOTSTACK_WORKSPACE || hostDefaults.workspace || process.cwd()
  const policy = a.policy
    ? checkedPolicy(a.policy)
    : loadPolicy(workspace, process.env.BOTSTACK_POLICY_PATH || hostDefaults.policyPath)
  const hash = policyHash(policy)
  if (name === 'project_context') {
    if (['verification', 'evidence'].includes(profile))
      throw new EpisodeError('BLIND_ISOLATED')
    return projectContext({
      projectDir: String(a.projectDir),
      intent: a.intent as 'resume' | 'lookup',
      query: a.query !== undefined ? String(a.query) : undefined,
      profile,
      workspace,
      policy,
      memoryDir: memoryStoreDir(roots()),
    })
  }
  if (name === 'policy_check') {
    const text = [a.text, a.command].filter(Boolean).join('\n')
    if (!text) throw Error('Missing text')
    const violations = lintPolicyText(text, policy)
    return { ok: !violations.length, policyHash: hash.short, fullPolicyHash: hash.full, violations }
  }
  if (a.projectDir && a.state) throw Error('Ambiguous source')
  const dir = a.projectDir ? projectPath(workspace, String(a.projectDir)) : undefined
  if (name === 'episode_read') {
    const view =
      profile === 'verification' || profile === 'evidence' ? 'blind' : (a.view ?? 'compact')
    if (!dir || !['compact', 'full', 'blind'].includes(String(view))) throw Error('Invalid view')
    return readEpisode(dir, view as 'compact' | 'full' | 'blind', hash.full)
  }
  const disk = dir ? readEpisode(dir, 'compact', hash.full) : undefined
  if (disk && !disk.consistent) throw new EpisodeError('PROJECTION_MISMATCH')
  const state = disk?.state ?? (a.state ? episodeState(a.state) : undefined)
  if (name === 'dispatch_validate') return validateDispatch(a as { prompt: string }, policy, state)
  if (name === 'checkpoint_propose') {
    if (!state) throw Error('Missing state')
    const base = dir ? relative(realpathSync(workspace), dir).replaceAll('\\', '/') : ''
    if (a.handoff !== undefined) {
      if (
        !dir ||
        !disk ||
        disk.policyStale ||
        a.state ||
        (a.handoff as BoundDelta)?.revision !== state.rev ||
        !matchesHash((a.handoff as BoundDelta)?.policyHash, hash.full)
      )
        throw new EpisodeError('STALE')
      return boundDelivery(
        a.handoff as BoundDelta,
        base,
        state.rev,
        hash.full,
        digest(canonical(state)),
      )
    }
    return {
      ...proposeCheckpoint(state, String(a.reason ?? 'handoff'), {
        statePath: (base ? base + '/' : '') + 'plan/STATE.json',
      }),
      policyStale:
        disk?.policyStale === true ||
        state.policyStale === true ||
        !matchesHash(state.policyHash, hash.full),
    }
  }
  if (
    disk?.policyStale === true ||
    state?.policyStale === true ||
    (!!state?.recordedPolicyHash && !matchesHash(state.recordedPolicyHash, hash.full)) ||
    !matchesHash(a.policyHash, hash.full) ||
    (state && (state.rev !== a.episodeRev || !matchesHash(state.policyHash, hash.full)))
  )
    throw Error('Receipt mismatch')
  return receiptAck(
    String(a.bot),
    String(a.policyHash),
    Number(a.episodeRev),
    state ?? { rev: a.episodeRev, policyHash: a.policyHash },
  )
}
const tools = [
  tool(
    'check_benchmark',
    'Compare fixed-horizon p95 raw timings and failures. Use null per failed attempt. No test execution or approval.',
    benchmarkSchema,
  ),
  tool(
    'pstack_route',
    'Route a goal through fourteen workflows. Optional explicit playbook. Preserve read-only scope.',
    goal,
    ['goal'],
  ),
  tool(
    'reframe_and_sharpen',
    'Rewrite using task-specific terminology and acceptance evidence without executing.',
    goal,
    ['goal'],
  ),
  tool(
    'verify_empirically',
    'Check stage, observed result, pinned probes and failure controls. Submitted data is not live proof.',
    evidence,
    ['map'],
  ),
  tool(
    'coordinate_work',
    'Plan isolated waves or reconcile worker results. No dispatch or model calls.',
    team,
    ['goal', 'shards'],
  ),
  tool('audit_bot_prose', 'Audit a local alias returned by bot_fleet_ops. No memory text.', {
    bot: { type: 'string' },
  }),
  tool(
    'bot_ketchup',
    'Count decisions by pseudonymous owner and item number. Open panel for text.',
    {},
  ),
  tool(
    'bot_fleet_ops',
    'Local and paired topology, tool health and judge alternatives. Optional bot alias for MCP detail.',
    { bot: { type: 'string' }, author: { type: 'string' } },
    [],
  ),
  tool(
    'policy_check',
    'Lint text or command against workspace or inline policy.',
    memoryTools.policy_check,
    [],
  ),
  tool(
    'episode_read',
    'Check STATE.json against DECISIONS.md. Verification is blind.',
    memoryTools.episode_read,
    ['projectDir'],
  ),
  tool(
    'dispatch_validate',
    'Check prompt, routing and optional episode revision before dispatch.',
    memoryTools.dispatch_validate,
    ['prompt'],
  ),
  tool(
    'checkpoint_propose',
    'Preview a checkpoint, or supply projectDir and handoff for a short role-specific draft. No dispatch.',
    memoryTools.checkpoint_propose,
    [],
  ),
  tool(
    'receipt_ack',
    'Digest a policy and revision acknowledgement without persisting it.',
    memoryTools.receipt_ack,
    ['bot', 'policyHash', 'episodeRev'],
  ),
  tool(
    'project_context',
    'Read compact state plus up to three confirmed project memory snippets within a 1,200-token cap. Disabled for blind review.',
    memoryTools.project_context,
    ['projectDir', 'intent'],
  ),
].filter((t) => allowed.includes(t.name))
const alias = (id: string) => 'bot-' + digest(id).slice(0, 12)
async function call(name: string, a: Record<string, unknown>) {
  const spec = tools.find((t) => t.name === name)
  if (
    !spec ||
    !a ||
    typeof a !== 'object' ||
    Array.isArray(a) ||
    Object.keys(a).some((k) => !Object.hasOwn(spec.inputSchema.properties, k)) ||
    spec.inputSchema.required.some((k) => !Object.hasOwn(a, k))
  )
    throw Error('Invalid tool or arguments')
  if (Object.hasOwn(memoryTools, name)) return memoryCall(name as keyof typeof memoryTools, a)
  if (name === 'check_benchmark') return benchmark(a as Benchmark)
  if (name === 'coordinate_work') return coordinate(a as Team)
  if (name === 'verify_empirically') {
    if (!Array.isArray(a.map)) throw Error('Invalid map')
    return verify(a.map, a.claim as string | undefined)
  }
  for (const v of Object.values(a))
    if (
      typeof v !== 'string' ||
      !v.trim() ||
      v.length > (name === 'pstack_route' || name === 'reframe_and_sharpen' ? goalLimit : 4000)
    )
      throw Error('Invalid argument')
  if (name === 'pstack_route') return route(String(a.goal), a.playbook as string | undefined)
  if (name === 'reframe_and_sharpen')
    return sharpen(String(a.goal), a.playbook as string | undefined)
  if (name === 'audit_bot_prose') {
    const h = homes(roots()).find((b) => alias(b.id) === a.bot)
    if (!h) throw Error('Unknown local alias')
    const hostDefaults = botHostDefaults(process.cwd())
    const policy = loadPolicy(
      process.env.BOTSTACK_WORKSPACE || hostDefaults.workspace || process.cwd(),
      process.env.BOTSTACK_POLICY_PATH || hostDefaults.policyPath,
    )
    return { ...inventory(h.dir), ...inspectMemory(h.dir, policy) }
  }
  const s = await snapshot()
  if (name === 'bot_ketchup')
    return {
      needs: s.needs,
      missing: s.missing,
      pending: s.pending?.length ?? null,
      items: s.inbox.map((i) => ({
        owner: alias(i.owner),
        number: i.number,
        status: i.status,
        at: i.at,
      })),
    }
  const target = a.bot ? homes(roots()).find((h) => alias(h.id) === a.bot) : null
  if (a.bot && !target) throw Error('Unknown local alias')
  const health = await diagnostics()
  const models = s.routines.map((r) => r.model)
  return {
    missing: s.missing,
    unreachable: s.unreachable,
    connectors: health.connectors ? 'context available' : 'Bot Chat required',
    tools: target ? await toolsFor(target.name) : null,
    fleet: s.fleet.map((b) => ({
      bot: alias(b.id),
      paired: !!b.server,
      agent: b.agent,
      score: b.score,
      bytes: b.prose?.bytes ?? null,
      errors: b.errors,
      skills: b.prose?.skills ?? null,
      chats: b.chats,
    })),
    routines: s.routines.map((r) => ({
      bot: r.bot ? alias(r.bot) : null,
      family: family(r.model),
      gate: r.gate,
      schedule: r.schedule,
      flags: r.flags,
    })),
    judgeFamilies: [...new Set(judges(models, String(a.author ?? '')).map(family))],
  }
}
const send = (x: unknown) => process.stdout.write(JSON.stringify(x) + '\n')
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
let initialized = false
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let req
  try {
    if (line.length > 262144) throw Error()
    req = JSON.parse(line)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    continue
  }
  const base = { jsonrpc: '2.0', id: req?.id ?? null }
  if (req?.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    send({ ...base, error: { code: -32600, message: 'Invalid request' } })
    continue
  }
  if (req.id === undefined) continue
  const p = req.params ?? {}
  if (req.method === 'initialize') {
    initialized = true
    send({
      ...base,
      result: {
        protocolVersion: versions.includes(p.protocolVersion) ? p.protocolVersion : versions[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'botstack', version: '0.8.1' },
      },
    })
  } else if (req.method === 'ping') send({ ...base, result: {} })
  else if (!initialized) send({ ...base, error: { code: -32002, message: 'Initialize first' } })
  else if (req.method === 'tools/list') send({ ...base, result: { tools } })
  else if (req.method === 'tools/call') {
    try {
      const result = await call(p.name, p.arguments ?? {})
      send({ ...base, result: { content: [{ type: 'text', text: JSON.stringify(result) }] } })
    } catch (e) {
      send({
        ...base,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                e instanceof EpisodeError
                  ? JSON.stringify({ code: e.code, hint: e.message })
                  : 'Invalid arguments or unavailable local source. Check tools/list and bot aliases.',
            },
          ],
        },
      })
    }
  } else send({ ...base, error: { code: -32601, message: 'Method not found' } })
}
