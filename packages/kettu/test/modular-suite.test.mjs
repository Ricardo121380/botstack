import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadPlugin, usingOfficialKettuSdk } from '../src/sandbox-loader.mjs'
import { ALL_MODULES, GITHUB_PREFIX, MODULES, PRESETS } from '../src/catalog.mjs'
import {
  buildSuite,
  kettuVisualWidth,
  renderModule,
  validateKettuIconPng,
  validateKettuManifest,
} from '../src/build.mjs'
import { packModules, parsePackSelection } from '../src/pack.mjs'

const pkgRoot = fileURLToPath(new URL('../', import.meta.url))
const pluginsRoot = join(pkgRoot, 'plugins')

test('buildSuite --check verifies committed modular plugins have zero drift', () => {
  if (existsSync(join(pkgRoot, 'node_modules/@kettuai/plugin-api'))) {
    assert.equal(usingOfficialKettuSdk, process.env.BOTSTACK_FORCE_FALLBACK_VM !== '1')
  }
  const checked = buildSuite({ checkOnly: true })
  assert.deepEqual(checked, [
    'pstack-router',
    'context-guard',
    'execution-guard',
    'prose-diet',
    'empirical-verify',
    'suite',
  ])
})

test('every module is UI-free, bespoke-MCP-free, studio-agnostic, and carries poteto pstack & X lineage', () => {
  assert.equal(existsSync(join(pkgRoot, 'sh.kettu/ui')), false)
  assert.equal(existsSync(join(pkgRoot, 'host/panel.mjs')), false)
  assert.equal(existsSync(join(pkgRoot, 'runtime/mcp.ts')), false)

  for (const mod of ALL_MODULES) {
    const dir = join(pluginsRoot, mod.id)
    const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'))
    const ext = manifest.extensions['sh.kettu']
    const script = readFileSync(join(dir, 'sh.kettu/main.js'), 'utf8')

    // 1. Zero UI surfaces
    assert.equal('views' in ext, false, `${mod.id} must not declare views`)
    assert.equal('slots' in ext, false, `${mod.id} must not declare UI slots`)
    assert.equal(existsSync(join(dir, 'sh.kettu/ui')), false, `${mod.id} must have no sh.kettu/ui`)
    assert.doesNotMatch(script, /ui\.openView|ui\.postMessage|ui\.setBadge|ui\.setItem/)

    // 2. Zero bespoke external MCP or host process bridges
    assert.equal(existsSync(join(dir, 'mcp.json')), false, `${mod.id} must have no mcp.json`)
    assert.equal(
      existsSync(join(dir, 'sh.kettu/workflows')),
      false,
      `${mod.id} must not ship studio-hardcoded workflows`,
    )
    for (const forbiddenPerm of [
      'process.run',
      'native',
      'bots.manage',
      'automation',
      'extensions.register',
      'files.anywhere',
    ]) {
      assert.equal(
        ext.permissions.includes(forbiddenPerm),
        false,
        `${mod.id} must not request ${forbiddenPerm}`,
      )
    }
    assert.doesNotMatch(
      script,
      /botstack_coordination|ROLES\.json|STATE\.json|tools\/orca-bots|\/opt\/homebrew|\/usr\/bin\/python3|@producer/,
    )

    // 3. Explicit attribution to poteto (土豆姐)'s pstack & X prompts
    assert.ok(manifest.keywords.includes('poteto'))
    assert.ok(manifest.keywords.includes('pstack'))
    assert.match(manifest.description, /poteto/i)
    assert.match(manifest.description, /pstack/i)
    assert.match(manifest.locales['zh-CN'].description, /土豆姐/)
    assert.match(manifest.locales['zh-CN'].description, /pstack/i)
    assert.match(manifest.locales['zh-CN'].description, /X/)

    // 4. Every declared skill has valid frontmatter and poteto/pstack attribution
    for (const skillName of Object.keys(mod.skills)) {
      const skillPath = join(dir, 'skills', skillName, 'SKILL.md')
      assert.equal(existsSync(skillPath), true, `Missing skill ${skillPath}`)
      const text = readFileSync(skillPath, 'utf8')
      assert.match(text, new RegExp(`^---\\nname: ${skillName}\\ndescription: ".+"\\n---\\n`))
      assert.match(text, /poteto/i)
      assert.match(text, /土豆姐/)
    }

    // 5. Loads cleanly in isolated Kettu sandbox and exports lineage()
    const harness = loadPlugin(dir)
    assert.equal(harness.commands.length, 0)
  }
})

test('pstack-router works standalone: attaches lean/standard contracts, honors read-only & sessionScope, and serves native tools', async () => {
  const h = loadPlugin(join(pluginsRoot, 'pstack-router'))

  // Lineage provide
  const lineage = await h.callAs({ publisher: null, name: 'peer', plugin: 'local:peer' }, 'lineage')
  assert.match(lineage.author, /Lauren Tan.*@poteto.*土豆姐/)
  assert.doesNotMatch(lineage.author, /Lily Scott/i)

  // Trivial short chat is skipped in lean mode
  const trivial = await h.hook('session.beforeSend', {
    sessionId: 's1',
    session: { id: 's1', origin: 'bot_main' },
    text: '谢谢！',
  })
  assert.equal(trivial, undefined)

  // User interactive session is skipped under default `bots_and_automation` scope
  const skippedUser = await h.hook('session.beforeSend', {
    sessionId: 'u1',
    session: { id: 'u1', origin: 'user' },
    text: 'Fix the regression bug in authentication login flow',
  })
  assert.equal(skippedUser, undefined)

  // Bot session gets surgical <=240B pstack contract
  const bugTurn = await h.hook('session.beforeSend', {
    sessionId: 'b1',
    session: { id: 'b1', origin: 'bot_main' },
    text: 'Fix the regression crash when parsing empty webhook payloads',
  })
  assert.equal(bugTurn.attach.length, 1)
  assert.equal(bugTurn.attach[0].title, 'pstack · bug-fix')
  assert.match(bugTurn.attach[0].text, /\[BotStack · poteto\/pstack:bug-fix\]/)
  assert.match(bugTurn.attach[0].text, /Fix Root Causes/)
  assert.ok(Buffer.byteLength(bugTurn.attach[0].text, 'utf8') <= 240)

  // Read-only prompt suppresses mutation steps
  const roTurn = await h.hook('session.beforeSend', {
    sessionId: 'b2',
    session: { id: 'b2', origin: 'bot_work' },
    text: '只读分析目前重构模块的依赖边界，不要改文件',
  })
  assert.match(roTurn.attach[0].text, /READ-ONLY/)

  // Dynamic settings update to `all_sessions` + `standard` mode via settings.changed
  h.setSetting('sessionScope', 'all_sessions')
  await h.emit('settings.changed', { key: 'sessionScope', secret: false, value: 'all_sessions' })
  h.setSetting('briefMode', 'standard')
  await h.emit('settings.changed', { key: 'briefMode', secret: false, value: 'standard' })

  const userStandard = await h.hook('session.beforeSend', {
    sessionId: 'u1',
    session: { id: 'u1', origin: 'user' },
    text: 'Optimize cold-start p95 latency by 100x',
  })
  assert.equal(userStandard.attach[0].title, 'pstack · perf-issue')
  assert.ok(Buffer.byteLength(userStandard.attach[0].text, 'utf8') <= 384)
  assert.match(userStandard.attach[0].text, /Explain the Number/)
  assert.match(userStandard.attach[0].text, /Subtract Before You Add/)

  // Native tools work for any user's Bot with zero external MCP
  const routed = await h.tool('pstack_route', {
    goal: 'Audit MEMORY.md prose bloat and prune duplicate directives',
  })
  assert.equal(routed.playbook, 'prose-diet')
  assert.equal(routed.origin, 'poteto/pstack')

  const sharpened = await h.tool('reframe_and_sharpen', {
    goal: 'Investigate primary sources on cache eviction regression',
  })
  assert.equal(sharpened.playbook, 'research')
  assert.ok(sharpened.expertTerms.length >= 8)
  assert.equal(sharpened.analogies.length, 2)
  assert.match(sharpened.prompt, /falsify your conclusion/)
})

test('v1.1.0 gap closures: Dec-28 3 meta-skills, 20 playbooks, 5-mode reframe, coordinate_work, code_comment_audit, guardSuppressions, and audit_statechart', async () => {
  const router = loadPlugin(join(pluginsRoot, 'pstack-router'))
  const exec = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: { guardSuppressions: true, strictMode: true },
  })
  const prose = loadPlugin(join(pluginsRoot, 'prose-diet'))
  const verify = loadPlugin(join(pluginsRoot, 'empirical-verify'))

  // 1. New playbooks & automatic READ-ONLY locking on /in-your-own-words and /how
  const intentTurn = await router.hook('session.beforeSend', {
    sessionId: 'int-1',
    session: { id: 'int-1', origin: 'bot_main' },
    text: '/in-your-own-words restate my goals for the billing webhook refactor',
  })
  assert.equal(intentTurn.attach[0].title, 'pstack · intent-alignment')
  assert.match(intentTurn.attach[0].text, /READ-ONLY/)

  assert.equal((await router.tool('pstack_route', { goal: 'shift left this recurring null error' })).playbook, 'shift-left')
  assert.equal((await router.tool('pstack_route', { goal: 'Run a hillclimb loop on parser throughput' })).playbook, 'hillclimb')
  assert.equal((await router.tool('pstack_route', { goal: 'Embrace the slop: build 5 rough prototypes' })).playbook, 'max-entropy-prototype')
  assert.equal((await router.tool('pstack_route', { goal: '/how does the retry queue work and blast-radius' })).playbook, 'code-archaeology')
  assert.equal((await router.tool('pstack_route', { goal: 'Model retry races with /statechart and TLA+' })).playbook, 'formal-statechart')

  // 2. 5-mode reframe_and_sharpen (delusional-100x & max-entropy)
  const d100 = await router.tool('reframe_and_sharpen', {
    goal: 'Speed up bundle serialization',
    mode: 'delusional-100x',
  })
  assert.equal(d100.mode, 'delusional-100x')
  assert.match(d100.prompt, /100x Stretch Target.*existing tests as read-only/)

  const maxEnt = await router.tool('reframe_and_sharpen', {
    goal: 'Design an onboarding command palette UI',
    mode: 'max-entropy',
  })
  assert.equal(maxEnt.mode, 'max-entropy')
  assert.match(maxEnt.prompt, /10 most common cliché approaches/)
  assert.ok(maxEnt.expertTerms.some((e) => e.term === 'optimistic UI' || e.term === 'perceived latency'))

  // 3. Dec 28, 2026 /project-goals & /design-principles validator
  const readyGoals = await router.tool('evaluate_project_goals', {
    specJson: JSON.stringify({
      projectGoal: 'Keep Kettu Bot suite headless and >100x faster',
      designPrinciples: ['correctness > latency', 'zero-UI > convenience'],
      subsystems: [
        { name: 'router', metric: 'p95 latency', target: '<= 0.3 ms', probe: 'npm run bench' },
        { name: 'guards', metric: 'secret leaks', target: '0 leaks', probe: 'npm test' },
      ],
      proposal: 'Add statechart model checker',
    }),
  })
  assert.equal(readyGoals.ok, true)
  assert.equal(readyGoals.verdict, 'autonomous-ready')
  assert.ok(readyGoals.contractBytes <= 384)

  // 4. Sandbox coordinate_work (/swarm)
  const plan = await router.tool('coordinate_work', {
    planJson: JSON.stringify({
      goal: 'Ship modular Bot optimization',
      judge: 'gemini-2.5-pro',
      shards: [
        { id: 'core', task: 'Edit router', scope: 'src/router', model: 'claude-sonnet' },
        { id: 'sub', task: 'Edit nested router', scope: 'src/router/sub', model: 'claude-sonnet' },
        { id: 'docs', task: 'Update docs', scope: 'docs', model: 'claude-sonnet' },
      ],
    }),
  })
  assert.deepEqual(plan.waves, [['core', 'docs'], ['sub']])
  assert.equal(plan.writeConflictsSeparated.length, 1)
  assert.equal(plan.judgeWarnings.length, 0)

  // 5. Execution-guard opt-in Shift-Left suppression guard
  const supDenied = await exec.hook('session.beforeTool', {
    sessionId: 'sup-1',
    session: { id: 'sup-1', origin: 'bot_work' },
    request: {
      tool: 'bash',
      kind: 'execute',
      command: 'echo "// @ts-ignore" >> src/index.ts',
      paths: [],
    },
  })
  assert.ok(supDenied?.deny)
  assert.match(supDenied.deny, /Shift Left.*@ts-ignore/)

  // 6. Prose-diet code_comment_audit (/no-comments + /unslop)
  const commentReport = await prose.tool('code_comment_audit', {
    name: 'src/worker.ts',
    text: [
      '/** @param {string} id - preserved JSDoc */',
      '// Safety: hardware register requires 4-byte alignment invariant',
      '// Temporary workaround hack until backend fixes race',
      '// @ts-ignore',
      '// const oldVal = computeLegacy();',
      '// It is important to note this leverages seamless integration.',
    ].join('\n'),
  })
  assert.equal(commentReport.clean, false)
  assert.equal(commentReport.counts.preservedDoc, 2)
  assert.equal(commentReport.counts.workaround, 1)
  assert.equal(commentReport.counts.suppression, 1)
  assert.equal(commentReport.counts.deadCode, 1)
  assert.equal(commentReport.counts.aiSlop, 1)

  // 7. Empirical-verify audit_statechart (/statechart)
  const chart = await verify.tool('audit_statechart', {
    modelJson: JSON.stringify({
      name: 'payment-retry',
      initial: 'Idle',
      terminal: ['Settled'],
      transitions: [
        { from: 'Idle', event: 'submit', to: 'Retrying' },
        { from: 'Retrying', event: 'timeout', to: 'StuckLoop' },
        { from: 'StuckLoop', event: 'retry', to: 'Retrying' },
        { from: 'Orphan', event: 'finish', to: 'Settled' },
      ],
    }),
  })
  assert.equal(chart.ok, false)
  assert.equal(chart.verdict, 'counterexample-found')
  assert.deepEqual(chart.unreachableStates, ['Settled', 'Orphan'])
  assert.ok(chart.violations.some((v) => v.kind === 'livelock-trap' && v.state === 'Retrying'))
  assert.match(chart.mermaid, /^stateDiagram-v2\n/)
})

test('context-guard works standalone: tracks prepare/handoff/cliff pressure, attaches ketchup briefs, and guards PNG/image/dispatch bloat', async () => {
  const h = loadPlugin(join(pluginsRoot, 'context-guard'))
  const botSession = { id: 'bot-ctx', origin: 'bot_main', archived: false }

  // 1. Cross prepare threshold (250k) -> one-shot ketchup advisory on next turn
  await h.emit('session.turnEnded', {
    session: botSession,
    outcome: 'end_turn',
    durationMs: 1200,
    usage: { peakContextTokens: 260000 },
  })
  const prepAttach = await h.hook('session.beforeSend', {
    sessionId: 'bot-ctx',
    session: botSession,
    text: 'Continue step 2',
  })
  assert.equal(prepAttach.attach.length, 1)
  assert.equal(prepAttach.attach[0].title, 'ketchup · prepare')
  assert.match(prepAttach.attach[0].text, /poteto\/ketchup.*260k/)

  // Consumed once: does not spam on next send without new escalation
  const repeatSend = await h.hook('session.beforeSend', {
    sessionId: 'bot-ctx',
    session: botSession,
    text: 'Continue step 3',
  })
  assert.equal(repeatSend, undefined)

  // 2. Escalate to handoff threshold (350k)
  await h.emit('session.turnEnded', {
    session: botSession,
    outcome: 'end_turn',
    durationMs: 1400,
    usage: { peakContextTokens: 365000 },
  })
  const handoffAttach = await h.hook('session.beforeSend', {
    sessionId: 'bot-ctx',
    session: botSession,
    text: 'Next step',
  })
  assert.equal(handoffAttach.attach[0].title, 'ketchup · handoff')
  assert.match(handoffAttach.attach[0].text, /delta handoff/)

  // 3. Compaction cliff (>150k dropping <60% -> e.g. 365k -> 120k)
  await h.emit('session.turnEnded', {
    session: botSession,
    outcome: 'end_turn',
    durationMs: 900,
    usage: { peakContextTokens: 120000 },
  })
  const cliffAttach = await h.hook('session.beforeSend', {
    sessionId: 'bot-ctx',
    session: botSession,
    text: 'Resume after compaction',
  })
  assert.equal(cliffAttach.attach[0].title, 'ketchup · cliff')

  // 4. Lossless review PNG is flagged via `ask` in advisory mode, exempt brand PNG passes
  const pngAsk = await h.hook('session.beforeTool', {
    sessionId: 'bot-ctx',
    session: botSession,
    request: { tool: 'read_file', kind: 'read', command: null, paths: ['tmp/review-frame.png'] },
  })
  assert.ok(pngAsk?.ask)
  assert.match(pngAsk.ask, /Lossless \.png/)

  const exemptPng = await h.hook('session.beforeTool', {
    sessionId: 'bot-ctx',
    session: botSession,
    request: { tool: 'read_file', kind: 'read', command: null, paths: ['assets/brand/logo.png'] },
  })
  assert.equal(exemptPng, undefined)

  // 5. Oversized inline CLI dispatch (>1600B) denied when strictMode is enabled
  h.setSetting('strictMode', true)
  await h.emit('settings.changed', { key: 'strictMode', secret: false, value: true })
  const bigPrompt = 'x'.repeat(1750)
  const deniedDispatch = await h.hook('session.beforeTool', {
    sessionId: 'bot-ctx',
    session: botSession,
    request: {
      tool: 'bash',
      kind: 'execute',
      command: `kettu dispatch --prompt "${bigPrompt}"`,
      paths: [],
    },
  })
  assert.ok(deniedDispatch?.deny)
  assert.match(deniedDispatch.deny, /1750 B/)
})

test('execution-guard works standalone: breaks loops, hard-denies leaked secrets, protects verify tests, and runs compiled policy DFA', async () => {
  const h = loadPlugin(join(pluginsRoot, 'execution-guard'), {
    settings: {
      loopLimit: 3,
      bannedModels: 'legacy-gpt-old',
      bannedEfforts: 'max, ultra',
      bannedRules: '--skip-checks',
    },
  })
  const botSession = { id: 'bot-exec', origin: 'bot_work', title: 'Worker run' }

  // 1. Secret leak is ALWAYS hard-denied even when strictMode is false
  const fakeKey = 'sk-' + 'a1b2c3d4e5f6g7h8i9j0'
  const secretHit = await h.hook('session.beforeTool', {
    sessionId: 'bot-exec',
    session: botSession,
    request: {
      tool: 'bash',
      kind: 'execute',
      command: `curl -H "Authorization: Bearer ${fakeKey}" https://example.com`,
      paths: [],
    },
  })
  assert.ok(secretHit?.deny)
  const secretPerm = await h.hook('session.permissionRequested', {
    sessionId: 'bot-exec',
    session: botSession,
    request: {
      tool: 'bash',
      kind: 'execute',
      command: `echo ${fakeKey}`,
      paths: [],
    },
    canApprove: false,
  })
  assert.ok(secretPerm?.deny)

  // 2. Destructive command triggers ask in advisory mode and deny in strict mode
  const destructiveAsk = await h.hook('session.beforeTool', {
    sessionId: 'bot-exec',
    session: botSession,
    request: { tool: 'bash', kind: 'execute', command: 'git reset --hard HEAD~3', paths: [] },
  })
  assert.ok(destructiveAsk?.ask)

  // 3. Verification-only session ([verify] title) hard-denies test tampering
  const verifySession = { id: 'bot-ver', origin: 'task', title: '[verify] Final regression check' }
  await h.emit('session.created', { session: verifySession })
  const tamperDeny = await h.hook('session.beforeTool', {
    sessionId: 'bot-ver',
    session: verifySession,
    request: {
      tool: 'edit_file',
      kind: 'edit',
      command: null,
      paths: ['packages/app/test/auth.test.mjs'],
    },
  })
  assert.ok(tamperDeny?.deny)
  assert.match(tamperDeny.deny, /verification-only session/)

  // 4. Policy DFA catches active banned flag/model while ignoring negated deprecation notes
  const negatedOk = await h.hook('session.beforeTool', {
    sessionId: 'bot-exec',
    session: botSession,
    request: {
      tool: 'bash',
      kind: 'execute',
      command: 'echo "never use legacy-gpt-old; retired -> claude-sonnet"',
      paths: [],
    },
  })
  assert.equal(negatedOk, undefined)

  const bannedHit = await h.hook('session.beforeTool', {
    sessionId: 'bot-exec',
    session: botSession,
    request: {
      tool: 'bash',
      kind: 'execute',
      command: 'runner --model legacy-gpt-old --effort=ultra',
      paths: [],
    },
  })
  assert.ok(bannedHit?.ask)
  assert.match(bannedHit.ask, /legacy-gpt-old/)

  // 5. Loop breaker fires on 3rd identical tool call within 30s
  const repeatedReq = {
    tool: 'bash',
    kind: 'execute',
    command: 'npm run build-flaky',
    paths: [],
  }
  assert.equal(
    await h.hook('session.beforeTool', { sessionId: 'bot-exec', session: botSession, request: repeatedReq }),
    undefined,
  )
  assert.equal(
    await h.hook('session.beforeTool', { sessionId: 'bot-exec', session: botSession, request: repeatedReq }),
    undefined,
  )
  const thirdCall = await h.hook('session.beforeTool', {
    sessionId: 'bot-exec',
    session: botSession,
    request: repeatedReq,
  })
  assert.ok(thirdCall?.ask)
  assert.match(thirdCall.ask, /repeated 3 times/)
})

test('prose-diet and empirical-verify work standalone and compose with suite via plugins.call', async () => {
  const prose = loadPlugin(join(pluginsRoot, 'prose-diet'))
  const verify = loadPlugin(join(pluginsRoot, 'empirical-verify'))

  const auditReport = await prose.tool('prose_diet_audit', {
    name: 'MEMORY.md',
    text: [
      '# Bot Memory',
      '- Must run unit tests before commit',
      '- Must run unit tests before commit',
      '- Never run unit tests before commit',
      '- Temporary freeze until 2024-01-01: hold migrations',
      '- High-value domain note: billing webhooks deliver out of order during retries.',
    ].join('\n'),
  })
  assert.equal(auditReport.autoDelete, false)
  assert.equal(auditReport.counts.duplicate, 1)
  assert.equal(auditReport.counts.conflict, 1)
  assert.equal(auditReport.counts.expired, 1)
  assert.equal(auditReport.counts.judgment, 1)
  assert.ok(auditReport.counts.mechanical >= 2)

  // Prose write guard blocks secret write into SOUL.md
  const secretSoul = await prose.hook('session.beforeTool', {
    sessionId: 'b1',
    session: { id: 'b1', origin: 'bot_main' },
    request: {
      tool: 'bash',
      kind: 'execute',
      command: 'echo "api_key=sk-1234567890abcdef1234" >> SOUL.md',
      paths: ['SOUL.md'],
    },
  })
  assert.ok(secretSoul?.deny)

  // Empirical verify rejects empty maps and smoke claims lacking a negative control
  const emptyVerify = await verify.tool('verify_empirically', { mapJson: '[]', claim: 'unit' })
  assert.equal(emptyVerify.ok, false)

  const missingNeg = await verify.tool('verify_empirically', {
    mapJson: JSON.stringify([
      { feature: 'router', stage: 'integration', check: 'node --test', result: 'pass', observed: true },
    ]),
    claim: 'integration',
  })
  assert.equal(missingNeg.ok, false)
  assert.ok(missingNeg.gaps.some((g) => /negative control/i.test(g)))

  const fullVerify = await verify.tool('verify_empirically', {
    mapJson: JSON.stringify([
      {
        feature: 'router',
        stage: 'integration',
        check: 'node --test',
        result: 'pass',
        observed: true,
        testBefore: 'sha256:aaa',
        testAfter: 'sha256:aaa',
        negativeControl: 'mutated regex failed with ERR_ASSERTION',
      },
    ]),
    claim: 'integration',
  })
  assert.equal(fullVerify.ok, true)
  assert.equal(fullVerify.verdict, 'verified')

  // Judge family check catches same-family self-grading
  const sameFam = await verify.tool('check_judge_family', {
    authorModel: 'claude-sonnet-4-5',
    judgeModel: 'claude-opus-4-6',
  })
  assert.equal(sameFam.independent, false)
  assert.equal(sameFam.relation, 'same family')

  const diffFam = await verify.tool('check_judge_family', {
    authorModel: 'claude-sonnet-4-5',
    judgeModel: 'gpt-5-codex',
  })
  assert.equal(diffFam.independent, true)
  assert.equal(diffFam.relation, 'different families')

  // Suite meta-plugin probes active on-demand subset across Marketplace, local, and GitHub identifiers via plugins.call
  const suite = loadPlugin(join(pluginsRoot, 'suite'), {
    plugins: {
      'hajimi/botstack-context-guard': {
        lineage: () => ({ module: 'botstack-context-guard' }),
      },
      'local:botstack-prose-diet': {
        lineage: () => prose.exports.lineage(),
      },
      [`${GITHUB_PREFIX}empirical-verify`]: {
        lineage: () => verify.exports.lineage(),
      },
    },
  })
  assert.equal(suite.entry.requires.length, MODULES.length)
  const status = await suite.callAs(
    { publisher: null, name: 'caller', plugin: 'local:caller' },
    'suiteStatus',
  )
  assert.equal(status.activeCount, 3)
  assert.equal(status.totalModules, 5)
  assert.deepEqual(
    status.modules.filter((m) => m.active).map((m) => m.id),
    ['context-guard', 'prose-diet', 'empirical-verify'],
  )
})

test('packModules supports on-demand --modules subsets, --preset tiers, and compatibility --plugin flag', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'botstack-kettu-pack-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))

  // 1. On-demand 2-module subset
  const subDir = join(tmp, 'subset')
  const parsed = parsePackSelection([subDir, '--modules=pstack-router,context-guard'])
  assert.deepEqual(parsed.moduleIds, ['pstack-router', 'context-guard'])
  const subIndex = packModules(parsed.dest, parsed.moduleIds)
  assert.equal(subIndex.ui, false)
  assert.equal(subIndex.externalMcp, false)
  assert.deepEqual(readdirSync(join(subDir, 'plugins')).sort(), ['context-guard', 'pstack-router'])

  // 2. Minimal preset (3 modules)
  const minDir = join(tmp, 'minimal')
  const minParsed = parsePackSelection([minDir, '--preset=minimal'])
  assert.deepEqual(minParsed.moduleIds, PRESETS.minimal)
  packModules(minParsed.dest, minParsed.moduleIds)
  assert.equal(readdirSync(join(minDir, 'plugins')).length, 3)

  // 3. Full pack with legacy `--plugin` compatibility flag
  const fullDir = join(tmp, 'full')
  const fullParsed = parsePackSelection([fullDir, '--plugin'])
  assert.equal(fullParsed.moduleIds.length, ALL_MODULES.length)
  packModules(fullParsed.dest, fullParsed.moduleIds)
  for (const mod of ALL_MODULES) {
    const packedPlugin = loadPlugin(join(fullDir, 'plugins', mod.id))
    assert.equal(packedPlugin.manifest.name, mod.pluginName)
  }

  // Non-empty target dir fails closed
  assert.throws(() => packModules(fullDir), /must be empty/)
  assert.throws(() => parsePackSelection([join(tmp, 'bad'), '--modules=nonexistent']), /Unknown module/)
})

test('all 6 plugins satisfy Kettu marketplace_check rules: <=60-col descriptions, step-aligned number settings, 256x256 icon.png, and bilingual READMEs', () => {
  const kettuSecretPatterns = [
    /(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/,
    /sk-ant-[A-Za-z0-9_-]{20,}/,
    /sk-or-v1-[a-f0-9]{64}/,
    /sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/,
    /(?:AKIA|ASIA)[0-9A-Z]{16}/,
    /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/,
  ]

  for (const mod of ALL_MODULES) {
    const dir = join(pluginsRoot, mod.id)
    const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'))
    const ext = manifest.extensions['sh.kettu']

    // 1. Validate manifest listing text widths (<= 60 visual cols) and settings step alignment
    validateKettuManifest(manifest, `${mod.id}/plugin.json`)
    assert.ok(kettuVisualWidth(manifest.description) <= 60)
    assert.ok(kettuVisualWidth(manifest.locales.en.description) <= 60)
    assert.ok(kettuVisualWidth(manifest.locales['zh-CN'].description) <= 60)
    assert.ok(kettuVisualWidth(ext.description.en) <= 60)
    assert.ok(kettuVisualWidth(ext.description['zh-CN']) <= 60)

    for (const s of ext.settings ?? []) {
      if (s.type === 'number') {
        assert.equal((s.default - s.min) % s.step, 0, `${mod.id}.${s.key} default not step-aligned`)
        assert.equal((s.max - s.min) % s.step, 0, `${mod.id}.${s.key} max not step-aligned`)
      }
    }

    // 2. Validate assets/icon.png (square 256-1024 px PNG, <= 512 KB)
    const iconPath = join(dir, 'assets/icon.png')
    assert.equal(existsSync(iconPath), true, `${mod.id} missing assets/icon.png`)
    const iconInfo = validateKettuIconPng(readFileSync(iconPath), `${mod.id}/assets/icon.png`)
    assert.equal(iconInfo.width, 256)
    assert.equal(iconInfo.height, 256)
    assert.ok(iconInfo.bytes <= 524288)

    // 3. Validate README.md and README.zh-CN.md carry full poteto/pstack & X lineage within <= 4000 chars
    const readmeEn = readFileSync(join(dir, 'README.md'), 'utf8')
    const readmeZh = readFileSync(join(dir, 'README.zh-CN.md'), 'utf8')
    assert.ok(readmeEn.trim().length > 400 && readmeEn.trim().length <= 4000)
    assert.ok(readmeZh.trim().length > 300 && readmeZh.trim().length <= 4000)
    assert.match(readmeEn, /poteto/i)
    assert.match(readmeEn, /Lauren Tan/)
    assert.match(readmeEn, /pstack/i)
    assert.match(readmeEn, /@poteto\b/)
    assert.doesNotMatch(readmeEn, /Lily Scott/i)
    assert.match(readmeZh, /土豆姐/)
    assert.match(readmeZh, /Lauren Tan/)
    assert.match(readmeZh, /poteto/i)
    assert.match(readmeZh, /pstack/i)
    assert.match(readmeZh, /@poteto\b/)
    assert.doesNotMatch(readmeZh, /Lily Scott/i)

    for (const pat of kettuSecretPatterns) {
      assert.doesNotMatch(readmeEn, pat, `${mod.id}/README.md matched secret scanner`)
      assert.doesNotMatch(readmeZh, pat, `${mod.id}/README.zh-CN.md matched secret scanner`)
    }
  }

  // 4. Negative controls on build-time validators (must fail closed on historical regressions)
  assert.equal(kettuVisualWidth('a'.repeat(60)), 60)
  assert.equal(kettuVisualWidth('土豆姐'.repeat(10)), 60)
  assert.equal(kettuVisualWidth('土豆姐（测试）\u200d\ufe0f'), 14)

  const baseManifest = JSON.parse(
    readFileSync(join(pluginsRoot, 'context-guard/plugin.json'), 'utf8'),
  )
  const badStepDefault = structuredClone(baseManifest)
  badStepDefault.extensions['sh.kettu'].settings[2].min = 32000 // (250000 - 32000) % 10000 === 8000
  assert.throws(() => validateKettuManifest(badStepDefault), /divisible by step/)

  const badStepMax = structuredClone(baseManifest)
  badStepMax.extensions['sh.kettu'].settings[2].max = 2005000 // (2005000 - 30000) % 10000 === 5000
  assert.throws(() => validateKettuManifest(badStepMax), /divisible by step/)

  const badLongEn = structuredClone(baseManifest)
  badLongEn.description = 'x'.repeat(61)
  assert.throws(() => validateKettuManifest(badLongEn), /60-column limit/)

  const badLongZh = structuredClone(baseManifest)
  badLongZh.locales['zh-CN'].description = '土'.repeat(31) // 62 visual columns
  assert.throws(() => validateKettuManifest(badLongZh), /60-column limit/)

  const badMultiline = structuredClone(baseManifest)
  badMultiline.description = 'poteto pstack\nsecond line'
  assert.throws(() => validateKettuManifest(badMultiline), /single line/)

  const badCjkInEn = structuredClone(baseManifest)
  badCjkInEn.description = 'poteto pstack 土豆姐'
  assert.throws(() => validateKettuManifest(badCjkInEn), /without CJK/)

  const badCyrillicInEn = structuredClone(baseManifest)
  badCyrillicInEn.description = 'Bot router для poteto pstack'
  assert.throws(() => validateKettuManifest(badCyrillicInEn), /without CJK or other non-Latin/)

  const badMultiSentence = structuredClone(baseManifest)
  badMultiSentence.description = 'Bot router. From poteto pstack'
  assert.throws(() => validateKettuManifest(badMultiSentence), /single clause/)

  const badPluginName = structuredClone(baseManifest)
  badPluginName.name = 'BotStack_Invalid--Name'
  assert.throws(() => validateKettuManifest(badPluginName), /PLUGIN_NAME/)

  const badSettingType = structuredClone(baseManifest)
  badSettingType.extensions['sh.kettu'].settings[2].type = 'integer'
  assert.throws(() => validateKettuManifest(badSettingType), /not a valid Kettu setting type/)

  const badMissingSettingTitle = structuredClone(baseManifest)
  delete badMissingSettingTitle.extensions['sh.kettu'].settings[0].title
  assert.throws(() => validateKettuManifest(badMissingSettingTitle), /title/)

  const badStepMaxNoMin = structuredClone(baseManifest)
  delete badStepMaxNoMin.extensions['sh.kettu'].settings[2].min
  badStepMaxNoMin.extensions['sh.kettu'].settings[2].max = 2005000
  badStepMaxNoMin.extensions['sh.kettu'].settings[2].default = 250000
  assert.throws(() => validateKettuManifest(badStepMaxNoMin), /divisible by step/)

  const badI18nLong = structuredClone(baseManifest)
  badI18nLong.i18n = { 'zh-CN': { description: '土'.repeat(31) } }
  assert.throws(() => validateKettuManifest(badI18nLong), /60-column limit/)

  const badExtLocalesLong = structuredClone(baseManifest)
  badExtLocalesLong.extensions['sh.kettu'].locales = { 'zh-CN': { description: '土'.repeat(31) } }
  assert.throws(() => validateKettuManifest(badExtLocalesLong), /60-column limit/)

  // Exotic Unicode visual column parity with Kettu listingTextWidth (emoji skin tones, ZWJ, Jamo, half/full katakana, combining marks)
  assert.equal(kettuVisualWidth('👍🏽 skin tone modifier'), 22)
  assert.equal(kettuVisualWidth('👨‍👩‍👧‍👦 ZWJ family'), 19)
  assert.equal(kettuVisualWidth('각 Hangul Jamo'), 18)
  assert.equal(kettuVisualWidth('カタカナ ｶﾀｶﾅ'), 17)
  assert.equal(kettuVisualWidth('e\u0301 combining'), 12)

  // Unescaped template-literal regex classes (/s/, /s+/, /^d+/) and control chars (\b -> \x08) must be rejected at build time
  const badEscapeMod = {
    ...MODULES[2],
    runtimeBody: MODULES[2].runtimeBody.replace('/\\s/.test(tool.trim())', '/s/.test(tool.trim())'),
  }
  assert.throws(() => renderModule(badEscapeMod), /Unescaped template-literal regex/)
  const badQuantifiedEscapeMod = {
    ...MODULES[2],
    runtimeBody: MODULES[2].runtimeBody + '\n  const parts = cmd.split(/s+/)\n',
  }
  assert.throws(() => renderModule(badQuantifiedEscapeMod), /Unescaped template-literal regex/)
  const badBackspaceMod = {
    ...MODULES[2],
    runtimeBody: MODULES[2].runtimeBody + '\n  const brokenWordBoundary = /\x08foo\x08/\n',
  }
  assert.throws(() => renderModule(badBackspaceMod), /Control character from unescaped template literal/)

  // Invalid icon buffers must be rejected
  assert.throws(() => validateKettuIconPng(new Uint8Array(0)), /empty/)
  assert.throws(() => validateKettuIconPng(Buffer.from('<svg></svg>')), /not a valid PNG/)
  const nonSquarePng = Buffer.from(readFileSync(join(pluginsRoot, 'suite/assets/icon.png')))
  nonSquarePng.writeUInt32BE(512, 16) // 512x256
  assert.throws(() => validateKettuIconPng(nonSquarePng), /square/)
  const tinyPng = Buffer.from(readFileSync(join(pluginsRoot, 'suite/assets/icon.png')))
  tinyPng.writeUInt32BE(128, 16)
  tinyPng.writeUInt32BE(128, 20)
  assert.throws(() => validateKettuIconPng(tinyPng), /256-1024/)
})
