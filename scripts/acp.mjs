// Explicit, local experiment adapter. No model calls from a plugin worker or an MCP request.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skillText } from '@botstack/core/library'
import { profileKey, toolProfiles, planning } from '@botstack/core/profiles'
const mcp = fileURLToPath(new URL('../packages/orca/src/mcp.ts', import.meta.url))
export async function session({
  model,
  effort,
  prompt,
  skills = [],
  tools = false,
  profile = 'planning',
  timeout = 240000,
}) {
  const allowed = toolProfiles[profileKey(profile)]
  if (allowed.some((name) => !planning.includes(name)))
    throw Error('Local metadata tools are unavailable in isolated trials')
  const cwd = mkdtempSync(join(tmpdir(), 'evaluation-'))
  const events = []
  for (const key of skills) {
    const dir = join(cwd, '.agents', 'skills', key)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(join(dir, 'SKILL.md'), skillText(key), { mode: 0o600, flag: 'wx' })
  }
  const p = spawn(
    'agy',
    [
      'acp',
      '--stdio',
      '--include-default-customizations=false',
      '--disable-telemetry',
      '--sandbox',
    ],
    { cwd, stdio: ['pipe', 'pipe', 'ignore'] },
  )
  let error,
    expired = false
  p.on('error', (e) => {
    error = e
  })
  p.stdin.on('error', (e) => {
    error = e
  })
  const deadline = setTimeout(() => {
    expired = true
    p.kill()
  }, timeout)
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  let id = 0,
    reply = '',
    sid
  const write = (msg) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  const active = new Map()
  async function request(method, params) {
    write({ id: ++id, method, params })
    for (;;) {
      const line = await lines.next()
      if (line.done) throw Error(expired ? 'ACP timeout' : error?.code || 'ACP ended early')
      const msg = JSON.parse(line.value)
      if (msg.method && msg.id !== undefined) {
        if (msg.method === 'session/request_permission') {
          const tc = msg.params.toolCall,
            input = tc.rawInput || {}
          const approved =
            tools && input.ServerName === 'botstack' && allowed.includes(input.ToolName)
          const option = approved && msg.params.options.find((o) => o.kind === 'allow_once')
          write({
            id: msg.id,
            result: {
              outcome: option
                ? { outcome: 'selected', optionId: option.optionId }
                : { outcome: 'cancelled' },
            },
          })
          if (!option) throw Error('Unexpected permission request')
        } else {
          write({ id: msg.id, error: { code: -32601, message: 'Unsupported' } })
          throw Error('Unexpected client request')
        }
      } else if (msg.id === id) {
        if (msg.error) throw Error('ACP ' + method + ' failed ' + msg.error.code)
        return msg.result
      } else if (msg.method === 'session/update') {
        if (sid && msg.params.sessionId !== sid) throw Error('Session mismatch')
        const u = msg.params.update
        if (u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text')
          reply += u.content.text
        if (['tool_call', 'tool_call_update'].includes(u.sessionUpdate)) {
          const record = active.get(u.toolCallId) ?? {}
          if (u.status) record.status = u.status
          if (u.rawInput) record.input = u.rawInput
          active.set(u.toolCallId, record)
        }
      }
    }
  }
  try {
    await request('initialize', {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: 'local-evaluation', version: '0.5.0' },
    })
    const initial = await request('session/new', {
      cwd,
      mcpServers: tools
        ? [{ name: 'botstack', command: process.execPath, args: [mcp, '--profile='+profile], env: [] }]
        : [],
    })
    sid = initial.sessionId
    let opts = initial.configOptions
    for (const [key, value] of [
      ['model', model],
      ['thought_level', effort],
    ]) {
      if (!opts.find((o) => o.id === key)?.options.some((o) => o.value === value))
        throw Error('Unavailable ' + key)
      opts = (await request('session/set_config_option', { sessionId: sid, configId: key, value }))
        .configOptions
    }
    if (
      opts.find((o) => o.id === 'model')?.currentValue !== model ||
      opts.find((o) => o.id === 'thought_level')?.currentValue !== effort
    )
      throw Error('Model readback mismatch')
    const r = await request('session/prompt', {
      sessionId: sid,
      prompt: [{ type: 'text', text: prompt }],
    })
    if (r.stopReason !== 'end_turn' || !reply.trim()) throw Error('Incomplete ACP turn')
    for (const { input = {}, status } of active.values()) {
      const path = input.file_path || input.AbsolutePath || input.Path || input.path || ''
      const key = skills.find((k) =>
        [cwd, cwd.replace(/^\/var\//, '/private/var/')].some(
          (root) => path === join(root, '.agents', 'skills', k, 'SKILL.md'),
        ),
      )
      const schema = allowed.find((k) => path.endsWith('/mcp/botstack/' + k + '.json'))
      const tool =
        input.ServerName === 'botstack' && allowed.includes(input.ToolName) && input.ToolName
      if (key) events.push({ read: key, status })
      else if (tools && schema) events.push({ schema, status })
      else if (tools && tool) events.push({ tool, status })
      else
        throw Error(
          'Unexpected action in isolated run · ' + Object.keys(input).join(',').slice(0, 100),
        )
    }
    return {
      model,
      effort,
      session: sid,
      reply: reply.trim(),
      events,
      tokens: r.usage?.totalTokens ?? null,
      usage: Object.fromEntries(
        [
          'inputTokens',
          'outputTokens',
          'cachedReadTokens',
          'cachedWriteTokens',
          'thoughtTokens',
        ].map((key) => [key, r.usage?.[key] ?? null]),
      ),
    }
  } finally {
    clearTimeout(deadline)
    p.stdin.end()
    p.kill()
    rmSync(cwd, { recursive: true, force: true })
  }
}
