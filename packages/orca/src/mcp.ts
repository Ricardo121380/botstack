import { realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { family } from '@botstack/core/core'
import {
  diagnostics,
  homes,
  inventory,
  judges,
  regular,
  roots,
  snapshot,
  toolsFor,
  within,
} from './local.ts'
import { createMcpServer, mcpTool } from '@botstack/core/mcp-server'
import { memoryStoreDir } from '@botstack/core/memory-store'
import { policyForBot } from '@botstack/core/policy'
import { serverProfile, toolProfiles } from '@botstack/core/profiles'
import { inspectMemory } from '@botstack/core/snapshot'
import { loadOrcaPolicy, ORCA_REPLY_INSTRUCTION } from './host.ts'

const profile = serverProfile(process.argv.slice(2))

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

function assertShortStrings(a: Record<string, unknown>) {
  for (const v of Object.values(a))
    if (typeof v !== 'string' || !v.trim() || v.length > 4000) throw Error('Invalid argument')
}

function resolveEnv() {
  const hostDefaults = botHostDefaults(process.cwd())
  return {
    workspace: process.env.BOTSTACK_WORKSPACE || hostDefaults.workspace || process.cwd(),
    policyPath: process.env.BOTSTACK_POLICY_PATH || hostDefaults.policyPath,
    memoryDir: memoryStoreDir(roots()),
  }
}

const server = createMcpServer({
  version: '0.8.2',
  profile,
  allowedProfiles: toolProfiles,
  hostLabel: 'Orca',
  replyInstruction: ORCA_REPLY_INSTRUCTION,
  resolveEnv,
  loadPolicy: loadOrcaPolicy,
  inbox: async ({ alias }) => {
    const s = await snapshot()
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
  },
  extraTools: [
    {
      spec: mcpTool('audit_bot_prose', 'Audit a local alias returned by bot_fleet_ops. No memory text.', {
        bot: { type: 'string' },
      }),
      handler: (a, { env, alias }) => {
        assertShortStrings(a)
        const h = homes(roots()).find((b) => alias(b.id) === a.bot)
        if (!h) throw Error('Unknown local alias')
        const policy = loadOrcaPolicy(env.workspace, env.policyPath)
        return { ...inventory(h.dir), ...inspectMemory(h.dir, policyForBot(policy, h.id)) }
      },
    },
    {
      spec: mcpTool(
        'bot_fleet_ops',
        'Local and paired topology, tool health and judge alternatives. Optional bot alias for MCP detail.',
        { bot: { type: 'string' }, author: { type: 'string' } },
        [],
      ),
      handler: async (a, { alias }) => {
        assertShortStrings(a)
        const s = await snapshot()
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
      },
    },
  ],
})

await server.start()
