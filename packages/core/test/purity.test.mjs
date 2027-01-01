import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const coreSrcDir = fileURLToPath(new URL('../src', import.meta.url))
const allCoreFiles = readdirSync(coreSrcDir)
  .filter((f) => f.endsWith('.ts'))
  .sort()

const kettuBundledExclude = new Set(['quality-history.ts', 'rollout.ts', 'snapshot.ts'])
const kettuBundledFiles = allCoreFiles.filter((f) => !kettuBundledExclude.has(f))

test('@botstack/core has zero imports of orca, @botstack/orca, node:sqlite, node:child_process, or local.ts', () => {
  assert.ok(allCoreFiles.length >= 32)
  const forbiddenImportRe =
    /\b(?:from\s+['"]|import\s*\(\s*['"])(?:orca(?:\/[^'"]*)?|@botstack\/orca(?:\/[^'"]*)?|node:sqlite|node:child_process|\.\.?\/local(?:\.ts)?)(?:['"])/g
  const hits = []
  for (const file of allCoreFiles) {
    const text = readFileSync(join(coreSrcDir, file), 'utf8')
    const matches = [...text.matchAll(forbiddenImportRe)]
    for (const m of matches) hits.push(`${file}: ${m[0]}`)
  }
  assert.deepEqual(hits, [])
})

test('@botstack/core Kettu-bundled modules (and all core modules) contain zero Orca references', () => {
  const forbiddenTextRe = /\borca\b|\bORCA_CLI_COMMAND\b|node:sqlite|node:child_process/i
  const kettuHits = []
  for (const file of kettuBundledFiles) {
    const text = readFileSync(join(coreSrcDir, file), 'utf8')
    if (forbiddenTextRe.test(text)) kettuHits.push(file)
  }
  assert.deepEqual(kettuHits, [])

  const allHits = []
  for (const file of allCoreFiles) {
    const text = readFileSync(join(coreSrcDir, file), 'utf8')
    if (forbiddenTextRe.test(text)) allHits.push(file)
  }
  assert.deepEqual(allHits, [])
})
