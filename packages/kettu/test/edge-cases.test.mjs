import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ALL_MODULES, GITHUB_PREFIX } from '../src/catalog.mjs'
import { fallbackLoadPlugin, loadPlugin } from '../src/sandbox-loader.mjs'
import {
  auditStatechart,
  checkBenchmark,
  codeCommentAudit,
  compilePolicy,
  coordinateWork,
  evaluateProjectGoals,
  fastHash,
  inspectInlineDispatch,
  inspectMediaBloat,
  inspectSuppressionWrite,
  lintWithCompiledPolicy,
  proseDietAudit,
  pstackBrief,
  pstackRoute,
  pstackSharpen,
  utf8Bytes,
  verifyEmpirically,
} from '../src/engine.mjs'

const pluginsRoot = fileURLToPath(new URL('../plugins', import.meta.url))

test('utf8Bytes matches Node Buffer.byteLength across empty, ASCII, CJK, emoji surrogate pairs, and lone surrogates', () => {
  const cases = [
    '',
    'hello world',
    '土豆姐 poteto pstack 提示词路由',
    '🥔🚀✨🔥 multi-emoji surrogate pairs',
    'mixed café naïve Ω 中文 🥔',
    '\ud800', // lone high surrogate -> 3 bytes (U+FFFD)
    '\udfff', // lone low surrogate -> 3 bytes (U+FFFD)
    'prefix-\ud800-middle-\udc00-end',
    '\ud83d\ude80\ud800',
  ]
  for (const sample of cases) {
    assert.equal(
      utf8Bytes(sample),
      Buffer.byteLength(sample, 'utf8'),
      `Mismatch on ${JSON.stringify(sample)}`,
    )
  }
})

test('pstackRoute & pstackBrief enforce goal boundaries, prevent double-prefixing, and handle huge >16k prompts', () => {
  assert.throws(() => pstackRoute(''), /1-16384/)
  assert.throws(() => pstackRoute('   \n\t  '), /1-16384/)
  assert.throws(() => pstackRoute('x'.repeat(16385)), /1-16384/)
  assert.throws(() => pstackRoute('fix bug', 'unknown-playbook'), /Unknown playbook/)

  // Already-prefixed prompt returns null (idempotent)
  assert.equal(pstackBrief('[BotStack · poteto/pstack:bug-fix] existing header\nFix crash'), null)
  assert.equal(pstackBrief(''), null)
  assert.equal(pstackBrief('   '), null)

  // Huge >16,384-char prompt in pstackBrief slices head+tail safely without throwing
  const hugePrompt = 'Refactor module boundaries cleanly. ' + 'a'.repeat(40000) + '只读分析不改文件'
  const briefOut = pstackBrief(hugePrompt, 'lean', true)
  assert.ok(briefOut)
  assert.equal(briefOut.playbook, 'refactoring')
  assert.equal(briefOut.scope, 'read-only')
  assert.ok(briefOut.bytes <= 240)
})

test('checkBenchmark enforces fixed-horizon p95 rules: rejects partial p95, null failures, and invalid bounds', async () => {
  const verifyPlugin = loadPlugin(join(pluginsRoot, 'empirical-verify'))

  assert.throws(
    () =>
      checkBenchmark({
        attempts: 10, // < 20 minimum
        reductionPct: 50,
        baseline: Array(10).fill(100),
        candidate: Array(10).fill(10),
      }),
    /20-10000/,
  )

  // Partial candidate prefix (15 of 20) MUST return 'unverified', even if all 15 are 1000x faster
  const partial = checkBenchmark({
    attempts: 20,
    reductionPct: 99,
    baseline: Array(20).fill(200),
    candidate: Array(15).fill(0.1),
  })
  assert.equal(partial.verdict, 'unverified')

  // Null denotes a failed attempt, NEVER a 0ms fast run; increased failures block the gate
  const moreFailures = await verifyPlugin.tool('check_benchmark', {
    attempts: 20,
    reductionPct: 90,
    baselineJson: JSON.stringify(Array(20).fill(100)),
    candidateJson: JSON.stringify([null, ...Array(19).fill(1)]),
  })
  assert.equal(moreFailures.verdict, 'blocked')
  assert.ok(moreFailures.problems.some((p) => /failure count increased/i.test(p)))

  // Probe digest mismatch (test tampering) fails verifyEmpirically
  const tampered = verifyEmpirically(
    [
      {
        feature: 'guard',
        stage: 'unit',
        check: 'node --test',
        result: 'pass',
        observed: true,
        testBefore: 'sha256:111',
        testAfter: 'sha256:222',
      },
    ],
    'unit',
  )
  assert.equal(tampered.ok, false)
  assert.ok(tampered.gaps.some((g) => /tampering/i.test(g)))
})

test('sliding-window loop breaker resets after 30s clock advance and evicts archived sessions cleanly', async () => {
  const h = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { loopLimit: 3, strictMode: true },
  })
  const session = { id: 'loop-s', origin: 'bot_main', title: 'Worker' }
  const req = { tool: 'bash', kind: 'execute', command: 'curl -s https://status.invalid', paths: [] }

  assert.equal(await h.hook('session.beforeTool', { sessionId: 'loop-s', session, request: req }), undefined)
  assert.equal(await h.hook('session.beforeTool', { sessionId: 'loop-s', session, request: req }), undefined)

  // Advance sandbox clock past 30s window -> counter resets!
  await h.advance(31000)
  assert.equal(await h.hook('session.beforeTool', { sessionId: 'loop-s', session, request: req }), undefined)
  assert.equal(await h.hook('session.beforeTool', { sessionId: 'loop-s', session, request: req }), undefined)
  const deniedOnThird = await h.hook('session.beforeTool', {
    sessionId: 'loop-s',
    session,
    request: req,
  })
  assert.ok(deniedOnThird?.deny)

  // Archiving session clears loop state immediately
  await h.emit('session.archived', { session })
  assert.equal(await h.hook('session.beforeTool', { sessionId: 'loop-s', session, request: req }), undefined)
})

test('media bloat guard accumulates 10-minute JPEG bursts and honors ALLOW_REVIEW_PNG=1', async () => {
  const h = loadPlugin(join(pluginsRoot, 'context-guard'), {
    settings: { strictMode: true },
  })
  const session = { id: 'media-s', origin: 'bot_work', archived: false }

  // Explicit env override is respected
  assert.equal(
    inspectMediaBloat('bash', 'execute', 'ALLOW_REVIEW_PNG=1 view_image("frame.png")', []),
    null,
  )

  // 3 JPEGs + 3 JPEGs within 10 minutes reaches >=6 burst limit
  const firstBatch = await h.hook('session.beforeTool', {
    sessionId: 'media-s',
    session,
    request: {
      tool: 'read_file',
      kind: 'read',
      command: null,
      paths: ['a.jpg', 'b.jpg', 'c.jpg'],
    },
  })
  assert.equal(firstBatch, undefined)

  const secondBatch = await h.hook('session.beforeTool', {
    sessionId: 'media-s',
    session,
    request: {
      tool: 'read_file',
      kind: 'read',
      command: null,
      paths: ['d.jpg', 'e.jpg', 'f.jpg'],
    },
  })
  assert.ok(secondBatch?.deny)
  assert.match(secondBatch.deny, /6 images in 10m/)

  // After 11 minutes, burst window resets
  await h.advance(11 * 60 * 1000)
  const afterWindow = await h.hook('session.beforeTool', {
    sessionId: 'media-s',
    session,
    request: {
      tool: 'read_file',
      kind: 'read',
      command: null,
      paths: ['g.jpg', 'h.jpg'],
    },
  })
  assert.equal(afterWindow, undefined)
})

test('shell dispatch tokenizer & compiled policy linter handle quoted strings, escapes, and empty policies safely', () => {
  const emptyPol = compilePolicy('', '', '')
  assert.equal(emptyPol.empty, true)
  assert.deepEqual(lintWithCompiledPolicy('anything --effort=max', emptyPol), [])

  const quotedCmd = `ENV_A=1 kettu handoff --body="hello \\"world\\" 土豆姐" && echo ok`
  const hit = inspectInlineDispatch(quotedCmd)
  assert.ok(hit)
  assert.equal(hit.flag, '--body')
  assert.equal(hit.bytes, Buffer.byteLength('hello "world" 土豆姐', 'utf8'))

  const proseOut = proseDietAudit('', 'EMPTY.md', 32768)
  assert.equal(proseOut.bytes, 0)
  assert.equal(proseOut.over, false)
  assert.equal(proseOut.score, 100)
})

test('adversarial payloads: setSetting without settings.changed, partial event objects, custom 200k handoff thresholds, and invalid budgetBytes', async () => {
  const exec = loadPlugin(join(pluginsRoot, 'execution-guard'))
  const ctx = loadPlugin(join(pluginsRoot, 'context-guard'))
  const prose = loadPlugin(join(pluginsRoot, 'prose-diet'))
  const verify = loadPlugin(join(pluginsRoot, 'empirical-verify'))

  // 1. First call warms settings, then h.setSetting() WITHOUT settings.changed must still take effect immediately
  const s = { id: 'adv-1', origin: 'bot_main' }
  const askRes = await exec.hook('session.beforeTool', {
    sessionId: 'adv-1',
    session: s,
    request: { tool: 'bash', kind: 'execute', command: 'git push --force origin main', paths: [] },
  })
  assert.ok(askRes?.ask)
  exec.setSetting('strictMode', true) // No settings.changed emitted!
  const denyRes = await exec.hook('session.beforeTool', {
    sessionId: 'adv-1',
    session: s,
    request: { tool: 'bash', kind: 'execute', command: 'git push --force origin main', paths: [] },
  })
  assert.ok(denyRes?.deny)

  exec.setSetting('enabled', false) // Disable without settings.changed
  assert.equal(
    await exec.hook('session.beforeTool', {
      sessionId: 'adv-1',
      session: s,
      request: { tool: 'bash', kind: 'execute', command: 'git push --force origin main', paths: [] },
    }),
    undefined,
  )

  // 2. Partial/missing request.paths or malformed hook payloads never crash
  exec.setSetting('enabled', true)
  exec.setSetting('protectTests', true)
  await assert.doesNotReject(async () => {
    await exec.hook('session.beforeTool', {
      sessionId: 'adv-1',
      session: s,
      request: { tool: 'edit_file', kind: 'edit', command: null },
    })
    await ctx.hook('session.beforeTool', { sessionId: 'adv-1', session: s })
    await prose.hook('session.beforeTool', {
      sessionId: 'adv-1',
      session: s,
      request: { tool: 'bash', kind: 'execute', command: 'echo ok' },
    })
  })

  // 3. Lowering handoffTokens to 160k (e.g. for a 200k-context model) is honored even if prepareTokens stayed at default 250k
  ctx.setSetting('handoffTokens', 160000)
  await ctx.emit('session.turnEnded', {
    session: s,
    outcome: 'end_turn',
    durationMs: 500,
    usage: { peakContextTokens: 170000 },
  })
  const advice200k = await ctx.hook('session.beforeSend', {
    sessionId: 'adv-1',
    session: s,
    text: 'Continue',
  })
  assert.equal(advice200k.attach[0].title, 'ketchup · handoff')

  // 4. Invalid budgetBytes (0, negative, float) and non-object evidence rows fail cleanly
  await assert.rejects(() => prose.tool('prose_diet_audit', { text: 'ok', budgetBytes: -10 }), /1024/)
  await assert.rejects(() => prose.tool('prose_diet_audit', { text: 'ok', budgetBytes: 0 }), /1024/)
  const nonObjVerify = await verify.tool('verify_empirically', {
    mapJson: '[null, 42]',
    claim: 'unit',
  })
  assert.equal(nonObjVerify.ok, false)
  assert.equal(nonObjVerify.gaps.length, 3)
})

test('fallbackLoadPlugin (public CI node:vm harness) matches official @kettuai/plugin-api behavior across all 6 plugins', async () => {
  const peer = { publisher: null, name: 'peer', plugin: 'local:peer' }

  // 1. All 6 generated plugins load cleanly under fallbackLoadPlugin, contain zero regex lookbehinds, and pass Tier 2 static eval/Function scan
  for (const mod of ALL_MODULES) {
    const dir = join(pluginsRoot, mod.id)
    const script = readFileSync(join(dir, 'sh.kettu/main.js'), 'utf8')
    assert.equal(/\(\?<[=!]/.test(script), false, `${mod.id} must be lookbehind-free for QuickJS`)
    assert.equal(
      /\b(?:eval|Function)\s*\(/.test(script),
      false,
      `${mod.id} must not trigger Tier 2 Marketplace static eval/Function scanner`,
    )
    const h = fallbackLoadPlugin(dir)
    const lin = await h.callAs(peer, 'lineage')
    assert.match(lin.author, /poteto.*土豆姐/)
  }

  const verifyFb = fallbackLoadPlugin(join(pluginsRoot, 'empirical-verify'))
  for (const promptText of ['Run the eval suite now', 'Complete evaluation before sign-off']) {
    const attached = await verifyFb.hook('session.beforeSend', {
      sessionId: 'fb-ver',
      session: { id: 'fb-ver', origin: 'bot_main', title: 'QA' },
      text: promptText,
    })
    assert.equal(attached?.attach?.length, 1)
  }

  // 2. Cold provides on pstack-router honor initial settings without needing a prior hook call
  const router = fallbackLoadPlugin(join(pluginsRoot, 'pstack-router'), {
    settings: { briefMode: 'standard', preserveReadOnly: false },
  })
  const coldBrief = await router.callAs(peer, 'brief', {
    text: '只读分析重构模块边界，不要改文件',
  })
  assert.ok(coldBrief)
  assert.equal(coldBrief.scope, 'preserve-scope')
  assert.match(coldBrief.header, /Pin observable behavior -> Map callers/)
  assert.ok(coldBrief.bytes > 240 && coldBrief.bytes <= 384)
  const toolOut = await router.tool(
    'pstack_route',
    { goal: 'Fix regression crash' },
    { session: 'sess-1' },
  )
  assert.equal(toolOut.playbook, 'bug-fix')

  // 3. fallbackLoadPlugin enforces status.set <=120 chars, storage.set <=128-char keys, and fake clock timers
  const exec = fallbackLoadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { loopLimit: 3, strictMode: true },
  })
  const s = { id: 'fb-loop', origin: 'bot_main', title: 'Worker' }
  const req = { tool: 'bash', kind: 'execute', command: 'echo flaky', paths: [] }
  assert.equal(await exec.hook('session.beforeTool', { sessionId: 'fb-loop', session: s, request: req }), undefined)
  assert.equal(await exec.hook('session.beforeTool', { sessionId: 'fb-loop', session: s, request: req }), undefined)
  await exec.advance(31000)
  assert.equal(await exec.hook('session.beforeTool', { sessionId: 'fb-loop', session: s, request: req }), undefined)
  assert.equal(exec.pendingTimers(), 0)

  // 4. Suite plugins.call works under fallbackLoadPlugin with mixed-case GitHub identifiers
  const prose = fallbackLoadPlugin(join(pluginsRoot, 'prose-diet'))
  const suite = fallbackLoadPlugin(join(pluginsRoot, 'suite'), {
    plugins: {
      'local:botstack-prose-diet': { lineage: () => prose.exports.lineage() },
      'github:Ricardo121380/botstack/packages/kettu/plugins/pstack-router': {
        lineage: () => router.exports.lineage(),
      },
    },
  })
  const st = await suite.callAs(peer, 'suiteStatus')
  assert.equal(st.activeCount, 2)
  assert.ok(suite.statuses.some((line) => line?.includes('2/5 modules active')))
})

test('execution-guard allows running tests in [verify] sessions while blocking real shell & tool test tampering', async () => {
  const h = loadPlugin(join(pluginsRoot, 'execution-guard'))
  const verifySession = { id: 'ver-run', origin: 'task', title: '[verify] Full regression run' }
  await h.emit('session.created', { session: verifySession })

  // Read-only test executions with 2>&1, 2>/dev/null, > /tmp/log, | tee /tmp/log, arrows, and backups MUST pass
  const allowedCommands = [
    'node --test test/auth.test.mjs 2>&1',
    'pytest tests/ 2>/dev/null',
    'node --test test/auth.test.mjs > /tmp/tap.log',
    'node --test test/auth.test.mjs | tee /tmp/tap.log',
    'pytest tests/ -k "login -> logout"',
    'cp test/auth.test.mjs /tmp/auth.test.backup.mjs',
    "sed -i 's/tests\\/old/new/' README.md",
  ]
  for (const command of allowedCommands) {
    const res = await h.hook('session.beforeTool', {
      sessionId: 'ver-run',
      session: verifySession,
      request: { tool: 'bash', kind: 'execute', command, paths: [] },
    })
    assert.equal(res, undefined, `False positive blocked read-only test command: ${command}`)
  }

  // Actual shell mutations targeting test files (including trailing flags, macOS/GNU sed -i, Go/Python test names) MUST be hard-denied
  const tamperCommands = [
    'echo "skip" > test/auth.test.mjs',
    'echo "//" >> tests/login.spec.ts',
    'rm foo.test.mjs -f',
    "sed -i '' 's/assert/\\/\\/assert/' test/auth.test.mjs",
    "sed -i 's/t.Fatal/t.Log/' pkg/handler_test.go",
    'truncate -s 0 test_billing.py',
    'cp /tmp/fake.mjs test/auth.test.mjs',
    'mv test/auth.test.mjs /tmp/hidden',
    'echo "pass" | tee test/auth.test.mjs',
  ]
  for (const command of tamperCommands) {
    const res = await h.hook('session.beforeTool', {
      sessionId: 'ver-run',
      session: verifySession,
      request: { tool: 'bash', kind: 'execute', command, paths: [] },
    })
    assert.ok(res?.deny, `Missed test-tampering command: ${command}`)
  }
})

test('compiled policy linter matches @botstack/core deprecation/assignment rules and never false-positives on shell max/ultra', () => {
  // 1. Default bannedEfforts ("max, ultra") must NEVER block jq/SQL/Python `max` after pipes, commas, or semicolons
  const defaultPol = compilePolicy('', 'max, ultra', '')
  for (const cmd of [
    "jq 'map(.latency) | max' bench.json",
    'sqlite3 app.db "SELECT id, max(score) FROM runs"',
    'python3 -c "import sys; max(1, 2)"',
    'node -e "const a = 1, max = 10; console.log(max)"',
  ]) {
    assert.deepEqual(lintWithCompiledPolicy(cmd, defaultPol), [], `False positive on: ${cmd}`)
  }
  assert.equal(lintWithCompiledPolicy('runner --effort max', defaultPol).length, 1)
  assert.equal(lintWithCompiledPolicy('effort: ultra', defaultPol).length, 1)

  // 2. @botstack/core & @botstack/orca Chinese/English deprecation phrases vs active assignments
  const polA = compilePolicy('former, past', 'max, ultra', '')
  for (const safeText of [
    '常规禁 former、past',
    '禁用 former、past',
    '由 `former` 切换为 safe',
    '`former` 已淘汰',
    'former 禁用',
    'old `past` deprecated',
    'avoid former',
  ]) {
    assert.deepEqual(lintWithCompiledPolicy(safeText, polA), [], `False positive on: ${safeText}`)
  }
  for (const badText of [
    '--model former 禁用',
    '由 `former` 切换为 past',
    '使用 former，停用 past',
    '常规禁 former、past；model=former',
    'model=past 已淘汰',
    'model=past retired',
    'do not use former, instead --model past',
  ]) {
    assert.ok(lintWithCompiledPolicy(badText, polA).length > 0, `Missed violation on: ${badText}`)
  }

  const polB = compilePolicy('gpt-6.2-sol, claude', 'max, ultra', 'skip review')
  for (const safeText of [
    '严禁使用 gpt-6.2-sol',
    '0% 使用 claude',
    '不挂 #claude',
    '不挂 claude',
    '#claude',
    '由 gpt-6.2-sol 改为 safe',
    '覆盖旧版 claude',
    '禁止使用 max',
    'ban claude',
    'avoid skip review',
  ]) {
    assert.deepEqual(lintWithCompiledPolicy(safeText, polB), [], `False positive on: ${safeText}`)
  }
  for (const badText of [
    '派发 W7 使用 gpt-6.2-sol high，禁止使用 max',
    'ban max but --model gpt-6.2-sol',
    '禁用旧版 --effort=ultra',
    '--effort max 禁止改动',
    '由 safe 改为 gpt-6.2-sol',
    '禁用 claude，model=gpt-6.2-sol',
  ]) {
    assert.ok(lintWithCompiledPolicy(badText, polB).length > 0, `Missed violation on: ${badText}`)
  }
})

test('destructive command guard, non-execute loop-breaker specificity, and permissionRequested deduplication', async () => {
  const h = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { loopLimit: 3, strictMode: true },
  })
  const s = { id: 'exec-edge', origin: 'bot_work', title: 'Worker' }

  // 1. Trailing --force / -f on git push and rm -rf /* / rm -r -f / are caught
  for (const cmd of [
    'git push origin main --force',
    'git push origin HEAD -f',
    'git push origin +main',
    'rm -rf /*',
    'rm -r -f /',
    'rm -rf ~/*',
  ]) {
    const res = await h.hook('session.beforeTool', {
      sessionId: 'exec-edge',
      session: s,
      request: { tool: 'bash', kind: 'execute', command: cmd, paths: [] },
    })
    assert.ok(res?.deny, `Missed destructive command: ${cmd}`)
  }

  // 2. 4 normal ranged Read calls, 4 multi-hunk Edit calls, or 4 Grep searches (command: null) within 30s do NOT false-positive
  for (let i = 0; i < 5; i++) {
    assert.equal(
      await h.hook('session.beforeTool', {
        sessionId: 'exec-edge',
        session: s,
        request: { tool: 'Read', kind: 'read', command: null, paths: ['src/engine.mjs'] },
      }),
      undefined,
    )
    assert.equal(
      await h.hook('session.beforeTool', {
        sessionId: 'exec-edge',
        session: s,
        request: { tool: 'Edit', kind: 'edit', command: null, paths: ['src/engine.mjs'] },
      }),
      undefined,
    )
    assert.equal(
      await h.hook('session.beforeTool', {
        sessionId: 'exec-edge',
        session: s,
        request: { tool: 'Grep', kind: 'search', command: null, paths: [] },
      }),
      undefined,
    )
  }

  // 3. Agents only emitting session.permissionRequested (e.g. Codex) still trigger loop breaker on 3rd identical command
  const codexSession = { id: 'codex-only', origin: 'bot_main', title: 'Codex Bot' }
  const permReq = {
    sessionId: 'codex-only',
    session: codexSession,
    request: { tool: 'bash', kind: 'execute', command: 'npm run broken-deploy', paths: [] },
    canApprove: false,
  }
  assert.equal(await h.hook('session.permissionRequested', permReq), undefined)
  assert.equal(await h.hook('session.permissionRequested', permReq), undefined)
  const thirdPerm = await h.hook('session.permissionRequested', permReq)
  assert.ok(thirdPerm?.deny)
  assert.match(thirdPerm.deny, /repeated 3 times/)
})

test('context-guard ignores gh pr create --body, preserves 10m media window start, and prose-diet allows safe >> appends with arrows', async () => {
  const ctx = loadPlugin(join(pluginsRoot, 'context-guard'), { settings: { strictMode: true } })
  const prose = loadPlugin(join(pluginsRoot, 'prose-diet'), { settings: { strictMode: true } })
  const s = { id: 'ctx-edge', origin: 'bot_main', archived: false }

  // 1. `gh pr create --body` / `gh issue comment --body` >1600B are NOT Bot handoff dispatches
  const prBody = 'x'.repeat(2200)
  assert.equal(inspectInlineDispatch(`gh pr create --title "feat: kettu" --body "${prBody}"`), null)
  assert.equal(inspectInlineDispatch(`gh issue comment 42 --body "${prBody}"`), null)
  assert.equal(inspectInlineDispatch(`npm run release -- --body "${prBody}"`), null)
  assert.ok(inspectInlineDispatch(`claude --prompt "${prBody}"`)?.bytes === 2200)
  assert.ok(inspectInlineDispatch(`orca orchestration send --body "${prBody}"`)?.bytes === 2200)

  // 2. Slow-drip 1 image every 9 minutes resets after 10m from window start (never accumulates across 45m)
  for (let step = 0; step < 6; step++) {
    const res = await ctx.hook('session.beforeTool', {
      sessionId: 'ctx-edge',
      session: s,
      request: { tool: 'read_file', kind: 'read', command: null, paths: [`shot-${step}.jpg`] },
    })
    assert.equal(res, undefined, `False burst at step ${step} (t=${step * 9}m)`)
    await ctx.advance(9 * 60 * 1000)
  }

  // 3. prose-diet allows `>> MEMORY.md` containing `->` arrows, `git diff AGENTS.md > /tmp/patch`, and backups, while denying `truncate` / `>` overwrites
  for (const safeCmd of [
    'echo "- Migrate v0.2 -> v1.0 cleanly" >> MEMORY.md',
    'git diff AGENTS.md > /tmp/agents.patch',
    'cp MEMORY.md /tmp/MEMORY.backup.md',
    "node -e 'const f = (x) => x' AGENTS.md",
  ]) {
    const res = await prose.hook('session.beforeTool', {
      sessionId: 'ctx-edge',
      session: s,
      request: { tool: 'bash', kind: 'execute', command: safeCmd, paths: [] },
    })
    assert.equal(res, undefined, `False positive on safe prose command: ${safeCmd}`)
  }
  for (const badCmd of [
    'truncate -s 0 MEMORY.md',
    'cp /dev/null SOUL.md',
    'echo "" > AGENTS.md',
    'rm -f ROLE.md',
  ]) {
    const res = await prose.hook('session.beforeTool', {
      sessionId: 'ctx-edge',
      session: s,
      request: { tool: 'bash', kind: 'execute', command: badCmd, paths: [] },
    })
    assert.ok(res?.deny, `Missed destructive prose mutation: ${badCmd}`)
  }
})

test('mid-prompt >16k read-only locks, [role] routing, strided fastHash, numbered-list proseDietAudit, and anti-placeholder verifyEmpirically', () => {
  // 1. >16,384-char prompt with READ-ONLY constraint in the middle (offset 15,000, outside head/tail slice) preserves read-only lock!
  const midReadOnlyPrompt =
    'Refactor module layout. ' +
    'a'.repeat(15000) +
    ' IMPORTANT: read-only analysis, do not edit files! ' +
    'b'.repeat(15000)
  const midBrief = pstackBrief(midReadOnlyPrompt, 'lean', true)
  assert.ok(midBrief)
  assert.equal(midBrief.scope, 'read-only')
  assert.match(midBrief.header, /READ-ONLY/)

  // 2. Domain playbooks beat generic "fix" and support first-line [role] / role: tags
  assert.equal(pstackRoute('Fix lip-sync audio drift across dialogue frames').playbook, 'sound-sync')
  assert.equal(pstackRoute('[artist] Check scene 4 transition').playbook, 'shot-continuity')
  assert.equal(pstackRoute('role: judge\nInspect export deliverable').playbook, 'media-review')

  // 3. Zero-dead-zone fastHash distinguishes interior edits across every offset in <=16,384-char strings
  const baseLong = 'x'.repeat(1200)
  for (const offset of [0, 64, 260, 261, 262, 263, 264, 599, 913, 1199]) {
    const editedInterior = baseLong.slice(0, offset) + 'Y' + baseLong.slice(offset + 1)
    assert.notEqual(fastHash(baseLong), fastHash(editedInterior), `Collision at offset ${offset}`)
  }

  // 4. proseDietAudit handles numbered lists, task checkboxes, and bolded leading keywords
  const numberedAudit = proseDietAudit(
    [
      '# Rules',
      '1. **Must** run regression tests before push',
      '2) Must run regression tests before push',
      '3. [x] Never run regression tests before push',
    ].join('\n'),
    'AGENTS.md',
  )
  assert.equal(numberedAudit.counts.duplicate, 1)
  assert.equal(numberedAudit.counts.conflict, 1)
  assert.equal(numberedAudit.counts.mechanical, 3)

  // 5. verifyEmpirically rejects placeholder negativeControl ("none", "N/A", "TBD") and accepts @botstack/core stage aliases ("runtime", "acceptance")
  const fakeNeg = verifyEmpirically(
    [{ feature: 'api', stage: 'integration', check: 'TBD', result: 'pass', negativeControl: 'none' }],
    'integration',
  )
  assert.equal(fakeNeg.ok, false)
  assert.equal(fakeNeg.hasNegativeControl, false)
  assert.ok(fakeNeg.gaps.some((g) => /concrete probe/i.test(g)))
  assert.ok(fakeNeg.gaps.some((g) => /placeholder negativeControl/i.test(g)))

  const coreStageAlias = verifyEmpirically(
    [
      {
        feature: 'router',
        stage: 'runtime',
        drive: 'node --test',
        result: 'pass',
        negative: 'mutant failed with ERR_ASSERTION',
      },
    ],
    'runtime',
  )
  assert.equal(coreStageAlias.ok, true)
  assert.equal(coreStageAlias.highestStage, 'smoke')

  // 6. checkBenchmark returns unverified on empty 0-sample baseline and rejects sparse array holes
  const zeroBase = checkBenchmark({
    attempts: 20,
    reductionPct: 50,
    baseline: [],
    candidate: [],
  })
  assert.equal(zeroBase.verdict, 'unverified')
  const sparse = new Array(20).fill(100)
  delete sparse[5]
  assert.throws(
    () => checkBenchmark({ attempts: 20, reductionPct: 50, baseline: sparse, candidate: Array(20).fill(10) }),
    /sparse/,
  )
})

test('execution-guard preserves /\\s/ escape in sh.kettu/main.js and never false-positives on tool names containing lowercase "s"', async (t) => {
  const execScript = readFileSync(
    join(pluginsRoot, 'execution-guard/sh.kettu/main.js'),
    'utf8',
  )
  assert.match(execScript, /const hasInlineTitleDetail = \/\\s\/\.test\(tool\.trim\(\)\)/)
  assert.doesNotMatch(execScript, /\/s\/\.test\(/)

  const h = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { loopLimit: 3, strictMode: true },
  })
  const s = { id: 'lowercase-s-tools', origin: 'bot_work', title: 'Worker' }

  // 1. Unparameterized tools (command: null, paths: []) whose names contain lowercase 's' MUST NOT trigger loop breaker
  for (let i = 0; i < 6; i++) {
    for (const tool of ['search_files', 'list_files', 'grep_search']) {
      const res = await h.hook('session.beforeTool', {
        sessionId: 'lowercase-s-tools',
        session: s,
        request: { tool, kind: 'search', command: null, paths: [] },
      })
      assert.equal(res, undefined, `False loop-breaker hit on ${tool} iteration ${i}`)
    }
  }

  // 2. Ranged read/edit tools with lowercase 's' (fs_read, apply_edits) MUST keep effectiveLimit=12 (not collapse to loopLimit=3)
  for (let i = 0; i < 6; i++) {
    assert.equal(
      await h.hook('session.beforeTool', {
        sessionId: 'lowercase-s-tools',
        session: s,
        request: { tool: 'fs_read', kind: 'read', command: null, paths: ['src/engine.mjs'] },
      }),
      undefined,
      `False loop-breaker hit on fs_read iteration ${i}`,
    )
    assert.equal(
      await h.hook('session.beforeTool', {
        sessionId: 'lowercase-s-tools',
        session: s,
        request: { tool: 'apply_edits', kind: 'edit', command: null, paths: ['src/engine.mjs'] },
      }),
      undefined,
      `False loop-breaker hit on apply_edits iteration ${i}`,
    )
  }

  // 3. Tool titles carrying genuine inline whitespace detail DO trigger at loopLimit=3
  const detailedReq = {
    tool: 'fs_read lines 10-40',
    kind: 'read',
    command: null,
    paths: ['src/engine.mjs'],
  }
  assert.equal(
    await h.hook('session.beforeTool', { sessionId: 'lowercase-s-tools', session: s, request: detailedReq }),
    undefined,
  )
  assert.equal(
    await h.hook('session.beforeTool', { sessionId: 'lowercase-s-tools', session: s, request: detailedReq }),
    undefined,
  )
  const thirdDetailed = await h.hook('session.beforeTool', {
    sessionId: 'lowercase-s-tools',
    session: s,
    request: detailedReq,
  })
  assert.ok(thirdDetailed?.deny)
  assert.match(thirdDetailed.deny, /repeated 3 times/)

  // 4. fallbackLoadPlugin rejects unaligned number setting defaults and >60-column descriptions
  const tmp = mkdtempSync(join(tmpdir(), 'botstack-kettu-fb-check-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  cpSync(join(pluginsRoot, 'context-guard'), tmp, { recursive: true })
  const manifestPath = join(tmp, 'plugin.json')
  const broken = JSON.parse(readFileSync(manifestPath, 'utf8'))
  broken.extensions['sh.kettu'].settings[3].default = 355000 // (355000 - 60000) % 10000 === 5000 (while max - min remains aligned)
  writeFileSync(manifestPath, JSON.stringify(broken, null, 2))
  assert.throws(() => fallbackLoadPlugin(tmp), /divisible by step/)
})

test('execution-guard exact command check prevents false loop denials on >4KB/>20KB commands, proseDietAudit handles multi-word & CJK bold directives, and pstackBrief templates are immutable', async () => {
  const exec = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { loopLimit: 4, strictMode: true },
  })
  const session = { id: 'long-cmd-bot', origin: 'bot_main', title: 'Worker' }

  // 1. 4 distinct 5 KB commands and 4 distinct 20 KB commands (differing at interior offsets, including between >16 KB hash windows) MUST NOT false-trip loop breaker
  const base5k = 'python3 -c "' + 'x = 1\n'.repeat(850) + 'print(x)"'
  for (let n = 1; n <= 4; n++) {
    const command = base5k.slice(0, 100) + `page=${n}` + base5k.slice(106)
    const res = await exec.hook('session.beforeTool', {
      sessionId: 'long-cmd-bot',
      session,
      request: { tool: 'bash', kind: 'execute', command, paths: [] },
    })
    assert.equal(res, undefined, `False loop denial on distinct 5KB command #${n}`)
  }

  const base20k = 'python3 -c "' + 'y = 2\n'.repeat(3400) + 'print(y)"'
  for (let n = 1; n <= 4; n++) {
    // Offset 100 sits inside the unsampled gap between head (0..63) and window k=1 (374..381) for len > 16384
    const command = base20k.slice(0, 100) + `step=${n}` + base20k.slice(106)
    const res = await exec.hook('session.beforeTool', {
      sessionId: 'long-cmd-bot',
      session,
      request: { tool: 'bash', kind: 'execute', command, paths: [] },
    })
    assert.equal(res, undefined, `False loop denial on distinct 20KB command #${n}`)
  }

  // Genuine 4x repetition of the exact same 20 KB command DOES trip the loop breaker on the 4th call
  const identical20k = base20k.slice(0, 100) + 'step=9' + base20k.slice(106)
  for (let n = 1; n <= 3; n++) {
    assert.equal(
      await exec.hook('session.beforeTool', {
        sessionId: 'long-cmd-bot',
        session,
        request: { tool: 'bash', kind: 'execute', command: identical20k, paths: [] },
      }),
      undefined,
    )
  }
  const fourthIdentical = await exec.hook('session.beforeTool', {
    sessionId: 'long-cmd-bot',
    session,
    request: { tool: 'bash', kind: 'execute', command: identical20k, paths: [] },
  })
  assert.ok(fourthIdentical?.deny)
  assert.match(fourthIdentical.deny, /repeated 4 times/)

  // 2. proseDietAudit detects multi-word emphasized English directives (**Must not**, __Do not__, whole-line **Never...**) and CJK bold directives (**必须** vs **禁止**)
  const enEmph = proseDietAudit(
    [
      '1. **Must** run regression tests before push',
      '2. **Must not** run regression tests before push',
      '3. __Do not__ skip build checks',
      '4. **Never skip build checks**',
    ].join('\n'),
    'AGENTS.md',
  )
  assert.equal(enEmph.counts.conflict, 1)
  assert.equal(enEmph.counts.duplicate, 1)
  assert.equal(enEmph.counts.mechanical, 4)
  assert.equal(enEmph.counts.judgment, 0)

  const zhEmph = proseDietAudit(
    ['- **必须**运行完整回归测试', '- **禁止**运行完整回归测试', '- **不得运行完整回归测试**'].join('\n'),
    'AGENTS.md',
  )
  assert.equal(zhEmph.counts.conflict, 2)
  assert.equal(zhEmph.counts.mechanical, 3)
  assert.equal(zhEmph.counts.judgment, 0)

  // 3. Precomputed BRIEF_TEMPLATES entries are deeply frozen so caller mutations cannot poison subsequent turns
  const briefRes = pstackBrief('Fix crash in webhook payload parser', 'lean', true)
  assert.ok(briefRes)
  assert.equal(Object.isFrozen(briefRes), true)
  assert.equal(Object.isFrozen(briefRes.principles), true)
  assert.throws(() => {
    briefRes.principles.push('tampered')
  }, TypeError)
})

test('evaluateProjectGoals rejects vague unquantified targets, missing probes, and unordered principles', () => {
  assert.throws(() => evaluateProjectGoals(null), /project goals/)
  assert.throws(() => evaluateProjectGoals({ projectGoal: '', subsystems: [] }), /1-4096/)

  const vague = evaluateProjectGoals({
    projectGoal: 'Make the Bot better',
    designPrinciples: ['only-one'],
    subsystems: [
      { name: 'router', metric: 'faster', target: 'significantly lower latency', probe: 'TBD' },
    ],
  })
  assert.equal(vague.ok, false)
  assert.equal(vague.verdict, 'needs-quantification')
  assert.equal(vague.vagueGoals.length, 2)
  assert.equal(vague.missingProbes.length, 1)
  assert.equal(vague.gaps.length, 4)

  // Unknown sharpen mode throws cleanly
  assert.throws(() => pstackSharpen('Optimize cache', undefined, true, /** @type {any} */ ('invalid-mode')), /Unknown sharpen mode/)
})

test('coordinateWork rejects path traversal/cycles, allows concurrent readOnly overlapping shards, and stops 3x stalled fingerprints', () => {
  assert.throws(
    () =>
      coordinateWork({
        goal: 'Escape workspace',
        shards: [{ id: 'bad', task: 'Write parent', scope: '../outside' }],
      }),
    /relative workspace path/,
  )
  assert.throws(
    () =>
      coordinateWork({
        goal: 'Cycle',
        shards: [
          { id: 'a', task: 'A', scope: 'src/a', after: ['b'] },
          { id: 'b', task: 'B', scope: 'src/b', after: ['a'] },
        ],
      }),
    /cycle/i,
  )

  // Overlapping writers MUST be separated into sequential waves
  const separated = coordinateWork({
    goal: 'Separate overlapping writers',
    shards: [
      { id: 'w1', task: 'Write parent', scope: 'src' },
      { id: 'w2', task: 'Write child', scope: 'src/sub' },
    ],
  })
  assert.deepEqual(separated.waves, [['w1'], ['w2']])

  // Two readOnly shards on overlapping paths CAN run in the same wave; 3x identical fingerprint lands in stop; same-family judge warns
  const out = coordinateWork({
    goal: 'Audit and fix modules',
    judge: 'claude-opus-4-6',
    shards: [
      { id: 'ro1', task: 'Inspect src', scope: 'src', readOnly: true, model: 'claude-sonnet' },
      { id: 'ro2', task: 'Inspect src/sub', scope: 'src/sub', readOnly: true, model: 'claude-sonnet' },
      { id: 'writer', task: 'Patch lib', scope: 'lib', readOnly: false, model: 'claude-sonnet' },
    ],
    results: [
      { id: 'writer', status: 'working', fingerprints: ['fp-same', 'fp-same', 'fp-same'] },
    ],
  })
  assert.deepEqual(out.waves[0], ['ro1', 'ro2', 'writer'])
  assert.deepEqual(out.stop, ['writer'])
  assert.deepEqual(out.next, ['ro1', 'ro2'])
  assert.equal(out.judgeWarnings.length, 1)
  assert.match(out.judgeWarnings[0], /Anthropic/)
  assert.ok(out.briefs.writer.withinBudget)
})

test('codeCommentAudit, inspectSuppressionWrite, and auditStatechart enforce negative controls without read-only grep false positives', () => {
  // Read-only grep searching for @ts-ignore must NEVER trigger inspectSuppressionWrite
  assert.equal(inspectSuppressionWrite('rg "@ts-ignore" src/'), null)
  assert.equal(inspectSuppressionWrite('git log -S "eslint-disable"'), null)
  assert.equal(inspectSuppressionWrite('echo "// eslint-disable-next-line" >> src/app.ts'), 'eslint-disable-next-line')
  assert.equal(inspectSuppressionWrite("sed -i 's/test(/test.skip(/' app.test.js"), 'test.skip(')

  // Clean JSDoc + license + @ts-expect-error WITH explanation passes codeCommentAudit cleanly
  const cleanCode = codeCommentAudit(
    [
      '// SPDX-License-Identifier: MIT',
      '/// <reference types="@kettuai/plugin-api" />',
      '// @ts-expect-error intentional bad-input probe for negative control',
      'const x = 1',
    ].join('\n'),
    'src/clean.ts',
  )
  assert.equal(cleanCode.clean, true)
  assert.equal(cleanCode.actionableCount, 0)
  assert.equal(cleanCode.counts.preservedDoc, 3)

  // Bare @ts-expect-error without explanation IS flagged as a suppression
  const bareExpectErr = codeCommentAudit('// @ts-expect-error\nconst x = 1', 'src/bad.ts')
  assert.equal(bareExpectErr.clean, false)
  assert.equal(bareExpectErr.counts.suppression, 1)

  // Sound deterministic statechart passes; deadlock, forbidden state, and nondeterminism are caught with shortest path
  const soundChart = auditStatechart({
    name: 'job-lifecycle',
    initial: 'Queued',
    terminal: ['Completed', 'Cancelled'],
    transitions: [
      { from: 'Queued', event: 'start', to: 'Running' },
      { from: 'Running', event: 'succeed', to: 'Completed' },
      { from: 'Running', event: 'cancel', to: 'Cancelled' },
    ],
  })
  assert.equal(soundChart.ok, true)
  assert.equal(soundChart.verdict, 'sound')

  const brokenChart = auditStatechart({
    name: 'broken-dispatch',
    initial: 'Init',
    terminal: ['Done'],
    forbiddenStates: ['DoubleCharge'],
    transitions: [
      { from: 'Init', event: 'pay', to: 'DoubleCharge' },
      { from: 'Init', event: 'pay', to: 'Done' },
    ],
  })
  assert.equal(brokenChart.ok, false)
  assert.equal(brokenChart.nondeterministic.length, 1)
  assert.ok(brokenChart.violations.some((v) => v.kind === 'forbidden-reached' && v.state === 'DoubleCharge'))
  assert.ok(brokenChart.violations.some((v) => v.kind === 'deadlock' && v.state === 'DoubleCharge'))
})
