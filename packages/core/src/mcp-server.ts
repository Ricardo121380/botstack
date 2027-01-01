import { realpathSync } from 'node:fs'
import { relative } from 'node:path'
import { createInterface } from 'node:readline'
import { benchmark, type Benchmark } from './benchmark.ts'
import { proposeCheckpoint, receiptAck } from './checkpoint.ts'
import { route, sharpen, verify } from './core.ts'
import { boundDelivery, type BoundDelta } from './delivery.ts'
import {
  EpisodeError,
  episodeState,
  projectPath,
  readEpisode,
  validateDispatch,
} from './episode.ts'
import { digest } from './fs.ts'
import { projectContext } from './memory-context.ts'
import {
  canonical,
  checkedPolicy,
  lintPolicyText,
  matchesHash,
  policyHash,
  type Policy,
} from './policy.ts'
import type { ToolProfile } from './profiles.ts'
import { benchmarkSchema, evidence, goal, memoryTools, team } from './schemas.ts'
import { coordinate, type Team } from './team.ts'
import { goalLimit } from './workflow.ts'

export type McpEnv = {
  workspace: string
  policyPath?: string
  memoryDir: string
}

export type McpToolSpec = {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required: string[]
    additionalProperties: false
  }
  annotations: { readOnlyHint: true; destructiveHint: false }
}

export type McpToolContext = {
  env: McpEnv
  alias: (id: string) => string
}

export type McpExtraTool = {
  spec: McpToolSpec
  handler: (args: Record<string, unknown>, ctx: McpToolContext) => unknown | Promise<unknown>
}

export type McpAdapter = {
  version: string
  profile: string
  allowedProfiles: Record<string, string[]>
  resolveEnv: () => McpEnv
  loadPolicy: (workspace: string, policyPath?: string) => Policy
  inbox: (ctx: McpToolContext) => unknown | Promise<unknown>
  extraTools?: McpExtraTool[]
  aliases?: (id: string) => string
  forbidInlinePolicy?: boolean
  onList?: (profile: string) => void
  onCall?: (profile: string, name: string) => void
  onError?: (profile: string, name: string, allowed: boolean, error: unknown) => void
  hostLabel?: string
  replyInstruction?: string
}

export const mcpTool = (
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required = Object.keys(properties),
): McpToolSpec => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false },
})

const coreToolSpecs: McpToolSpec[] = [
  mcpTool(
    'check_benchmark',
    'Compare fixed-horizon p95 raw timings and failures. Use null per failed attempt. No test execution or approval.',
    benchmarkSchema,
  ),
  mcpTool(
    'pstack_route',
    'Route a goal through fourteen workflows. Optional explicit playbook. Preserve read-only scope.',
    goal,
    ['goal'],
  ),
  mcpTool(
    'reframe_and_sharpen',
    'Rewrite using task-specific terminology and acceptance evidence without executing.',
    goal,
    ['goal'],
  ),
  mcpTool(
    'verify_empirically',
    'Check stage, observed result, pinned probes and failure controls. Submitted data is not live proof.',
    evidence,
    ['map'],
  ),
  mcpTool(
    'coordinate_work',
    'Plan isolated waves or reconcile worker results. No dispatch or model calls.',
    team,
    ['goal', 'shards'],
  ),
  mcpTool(
    'bot_ketchup',
    'Count decisions by pseudonymous owner and item number. Open panel for text.',
    {},
  ),
  mcpTool(
    'policy_check',
    'Lint text or command against workspace or inline policy.',
    memoryTools.policy_check,
    [],
  ),
  mcpTool(
    'episode_read',
    'Check STATE.json against DECISIONS.md. Verification is blind.',
    memoryTools.episode_read,
    ['projectDir'],
  ),
  mcpTool(
    'dispatch_validate',
    'Check prompt, routing and optional episode revision before dispatch.',
    memoryTools.dispatch_validate,
    ['prompt'],
  ),
  mcpTool(
    'checkpoint_propose',
    'Preview a checkpoint, or supply projectDir and handoff for a short role-specific draft. No dispatch.',
    memoryTools.checkpoint_propose,
    [],
  ),
  mcpTool(
    'receipt_ack',
    'Digest a policy and revision acknowledgement without persisting it.',
    memoryTools.receipt_ack,
    ['bot', 'policyHash', 'episodeRev'],
  ),
  mcpTool(
    'project_context',
    'Read compact state plus up to three confirmed project memory snippets within a 1,200-token cap. Disabled for blind review.',
    memoryTools.project_context,
    ['projectDir', 'intent'],
  ),
]

export function createMcpServer(adapter: McpAdapter) {
  if (!Object.hasOwn(adapter.allowedProfiles, adapter.profile))
    throw Error('Unknown BotStack tool profile')
  const profile = adapter.profile
  const allowed = adapter.allowedProfiles[profile]
  const alias = adapter.aliases ?? ((id: string) => 'bot-' + digest(id).slice(0, 12))
  const extraTools = adapter.extraTools ?? []
  const extraByName = new Map(extraTools.map((t) => [t.spec.name, t]))
  const tools = [...coreToolSpecs, ...extraTools.map((t) => t.spec)].filter((t) =>
    allowed.includes(t.name),
  )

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
    const env = adapter.resolveEnv()
    const workspace = env.workspace
    let policy: Policy
    if (adapter.forbidInlinePolicy) {
      policy = adapter.loadPolicy(workspace, env.policyPath)
      if (a.policy && policyHash(checkedPolicy(a.policy)).full !== policyHash(policy).full)
        throw Error('Policy mismatch')
    } else {
      policy = a.policy ? checkedPolicy(a.policy) : adapter.loadPolicy(workspace, env.policyPath)
    }
    const hash = policyHash(policy)
    if (name === 'project_context') {
      if (['verification', 'evidence'].includes(profile))
        throw new EpisodeError('BLIND_ISOLATED')
      return projectContext({
        projectDir: String(a.projectDir),
        intent: a.intent as 'resume' | 'lookup',
        query: a.query !== undefined ? String(a.query) : undefined,
        profile: profile as ToolProfile,
        workspace,
        policy,
        memoryDir: env.memoryDir,
      })
    }
    if (name === 'policy_check') {
      const text = [a.text, a.command].filter(Boolean).join('\n')
      if (!text) throw Error('Missing text')
      const violations = lintPolicyText(text, policy)
      return {
        ok: !violations.length,
        policyHash: hash.short,
        fullPolicyHash: hash.full,
        violations,
      }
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
    if (name === 'dispatch_validate')
      return validateDispatch(a as { prompt: string }, policy, state)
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
          adapter.hostLabel || adapter.replyInstruction
            ? { hostLabel: adapter.hostLabel, replyInstruction: adapter.replyInstruction }
            : undefined,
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
    if (name === 'bot_ketchup') return adapter.inbox({ env: adapter.resolveEnv(), alias })
    if (name === 'pstack_route' || name === 'reframe_and_sharpen') {
      for (const v of Object.values(a))
        if (typeof v !== 'string' || !v.trim() || v.length > goalLimit)
          throw Error('Invalid argument')
      if (name === 'pstack_route') return route(String(a.goal), a.playbook as string | undefined)
      return sharpen(String(a.goal), a.playbook as string | undefined)
    }
    const extra = extraByName.get(name)
    if (extra) return extra.handler(a, { env: adapter.resolveEnv(), alias })
    throw Error('Unsupported tool')
  }

  async function start(
    input: NodeJS.ReadableStream = process.stdin,
    output: NodeJS.WritableStream = process.stdout,
  ) {
    const send = (x: unknown) => output.write(JSON.stringify(x) + '\n')
    const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
    let initialized = false
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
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
            serverInfo: { name: 'botstack', version: adapter.version },
          },
        })
      } else if (req.method === 'ping') send({ ...base, result: {} })
      else if (!initialized) send({ ...base, error: { code: -32002, message: 'Initialize first' } })
      else if (req.method === 'tools/list') {
        adapter.onList?.(profile)
        send({ ...base, result: { tools } })
      } else if (req.method === 'tools/call') {
        try {
          const result = await call(p.name, p.arguments ?? {})
          adapter.onCall?.(profile, String(p.name ?? ''))
          send({
            ...base,
            result: { content: [{ type: 'text', text: JSON.stringify(result) }] },
          })
        } catch (e) {
          const isAllowed = typeof p.name === 'string' && allowed.includes(p.name)
          adapter.onError?.(profile, isAllowed ? p.name : 'invalid', isAllowed, e)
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
  }

  return { tools, call, start }
}
