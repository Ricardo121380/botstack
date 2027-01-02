import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))

test('tracked and untracked repository files contain zero personal paths, Tailscale IPs, secrets or private studio names', () => {
  const tracked = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: repoRoot, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean)
    .filter((f) => !f.endsWith('.png') && !f.endsWith('.jpg') && !f.endsWith('.ico'))
    .filter((f) => existsSync(join(repoRoot, f)))

  // Patterns built without embedding literal private strings in source
  const forbidden = [
    { name: 'local-home-path', re: /\/Users\/[a-zA-Z0-9._-]+\/(?:AgentProjects|Library|\.orca)/ },
    { name: 'external-volume-path', re: /\/Volumes\/[A-Za-z0-9._-]+\/Agentprojects/i },
    { name: 'tailscale-ip', re: /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/ },
    { name: 'private-key-header', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    {
      name: 'private-studio-name',
      re: new RegExp(
        [
          '\u4e07\u7269\u751f',
          '\u62fe\u5377\u4eba',
          '\u4e0a\u6749\u7ed8\u68a8\u8863',
          '\u667a\u63a2\u94f6\u7814',
        ].join('|'),
      ),
    },
  ]

  const hits = []
  for (const rel of tracked) {
    if (
      rel === 'test/hygiene.test.mjs' ||
      rel === 'packages/orca/test/v08-memory-integration.test.mjs'
    )
      continue
    const text = readFileSync(join(repoRoot, rel), 'utf8')
    for (const rule of forbidden) {
      if (rule.re.test(text)) hits.push(`${rel}: ${rule.name}`)
    }
  }
  assert.deepEqual(hits, [])
})
