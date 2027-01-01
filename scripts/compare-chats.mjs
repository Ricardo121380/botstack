import { readFileSync } from 'node:fs'
import { compareChats } from '@botstack/core/rollout'

// Only hashed identifiers, marks and counters are needed. Never echo submitted records.
try {
  const data = readFileSync(0, 'utf8')
  if (Buffer.byteLength(data) > 1024 * 1024) throw Error()
  const results = compareChats(JSON.parse(data))
  console.log(JSON.stringify(results))
  if (results.some((r) => !r.toolCandidate)) process.exitCode = 2
} catch {
  console.error('Invalid comparison. Check input hashes, matching cases and reversed grades.')
  process.exitCode = 1
}
