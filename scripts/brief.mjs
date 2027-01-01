import { readFileSync } from 'node:fs'
import { brief } from '@botstack/core/brief'
const prompt = readFileSync(0, 'utf8')
const result = brief(prompt)
if (process.argv[2] === '--stats') {
  const { mode, bytes, standardBytes } = result
  console.log(JSON.stringify({ mode, bytes, standardBytes }))
} else if (process.argv.length === 2) process.stdout.write(result.header + prompt)
else throw Error('Use stdin with optional --stats')
