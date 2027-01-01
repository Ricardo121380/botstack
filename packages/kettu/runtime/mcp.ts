import { createMcpServer } from '@botstack/core/mcp-server'
import { loadPolicyStrict } from '@botstack/core/policy'
import { coreProfiles, resolveProfile } from '@botstack/core/profiles'
import { environment, inbox, meter } from './local.ts'

const profile = resolveProfile(process.argv.slice(2), { profiles: coreProfiles })
const env = environment()

const server = createMcpServer({
  version: '0.2.0',
  profile,
  allowedProfiles: coreProfiles,
  hostLabel: 'Kettu',
  replyInstruction: 'Return one result to the original Kettu task. No additional sends.',
  forbidInlinePolicy: true,
  resolveEnv: () => env,
  loadPolicy: (workspace, policyPath) => loadPolicyStrict(workspace, policyPath ?? ''),
  inbox: ({ env: e }) => inbox(e.memoryDir),
  onList: (p) => meter(env.memoryDir, p, 'discovery'),
  onCall: (p, name) => meter(env.memoryDir, p, name),
  onError: (p, name, allowed) => meter(env.memoryDir, p, allowed ? name : 'invalid', true),
})

await server.start()
