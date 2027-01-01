import { fileURLToPath } from 'node:url'
import { basename } from 'node:path'
import { homedir } from 'node:os'
const path = (x) => fileURLToPath(new URL(x, import.meta.url))
const profile = basename(process.argv[1], '.mjs')
if (
  process.argv.length !== 2 ||
  !['coordination', 'verification', 'publishing', 'research', 'writing', 'evidence'].includes(profile)
)
  throw Error('Use an assigned profile')
process.chdir(path('../../../'))
process.env.BOTSTACK_WORKSPACE = process.cwd()
process.env.BOTSTACK_POLICY_PATH = path('../shared/policy.json')
process.env.BOTSTACK_MEMORY_DIR = homedir() + '/Library/Application Support/BotStack/memory'
process.argv.push('--profile=' + profile)
await import('./runtime-0.2.0/src/mcp.ts')
