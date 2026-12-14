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
} from './local.ts'
import { goal, evidence, team, benchmarkSchema } from './schemas.ts'
import { coordinate, type Team } from './team.ts'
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
const planningOnly = process.argv.includes('--planning-only')
const tools = [
  tool(
    'check_benchmark',
    'Compare fixed-horizon p95 raw timings and failures. Use null per failed attempt. No test execution or approval.',
    benchmarkSchema,
  ),
  tool(
    'pstack_route',
    'Route a goal through nine workflows. Optional explicit playbook. Preserve read-only scope.',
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
].filter(
  (t) => !planningOnly || !['bot_ketchup', 'bot_fleet_ops', 'audit_bot_prose'].includes(t.name),
)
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
  if (name === 'check_benchmark') return benchmark(a as Benchmark)
  if (name === 'coordinate_work') return coordinate(a as Team)
  if (name === 'verify_empirically') {
    if (!Array.isArray(a.map)) throw Error('Invalid map')
    return verify(a.map, a.claim as string | undefined)
  }
  for (const v of Object.values(a))
    if (typeof v !== 'string' || !v.trim() || v.length > 4000) throw Error('Invalid argument')
  if (name === 'pstack_route') return route(String(a.goal), a.playbook as string | undefined)
  if (name === 'reframe_and_sharpen')
    return sharpen(String(a.goal), a.playbook as string | undefined)
  if (name === 'audit_bot_prose') {
    const h = homes(roots()).find((b) => alias(b.id) === a.bot)
    if (!h) throw Error('Unknown local alias')
    return inventory(h.dir)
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
        serverInfo: { name: 'botstack', version: '0.4.0' },
      },
    })
  } else if (req.method === 'ping') send({ ...base, result: {} })
  else if (!initialized) send({ ...base, error: { code: -32002, message: 'Initialize first' } })
  else if (req.method === 'tools/list') send({ ...base, result: { tools } })
  else if (req.method === 'tools/call') {
    try {
      const result = await call(p.name, p.arguments ?? {})
      send({ ...base, result: { content: [{ type: 'text', text: JSON.stringify(result) }] } })
    } catch {
      send({
        ...base,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: 'Invalid arguments or unavailable local source. Check tools/list and bot aliases.',
            },
          ],
        },
      })
    }
  } else send({ ...base, error: { code: -32601, message: 'Method not found' } })
}
