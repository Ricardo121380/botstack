import { preflight, passed } from '../src/preflight.ts'
let bytes = 0
const chunks = []
try {
  for await (const part of process.stdin) {
    bytes += part.length
    if (bytes > 1048576) throw Error('Request exceeds 1 MiB')
    chunks.push(part)
  }
  const result = preflight(process.argv[2], JSON.parse(Buffer.concat(chunks).toString('utf8')))
  console.log(JSON.stringify(result))
  if (!passed(result.verdict)) process.exitCode = 2
} catch {
  console.error(
    'Invalid input. Supply up to 1 MiB of JSON for check_benchmark, verify_empirically or coordinate_work.',
  )
  process.exitCode = 1
}
