// Modular Catalog for BotStack for Kettu (v1.1.0)
// Defines the 5 on-demand Bot Optimization Plugins + 1 optional all-in-one Suite Meta-Plugin,
// explicitly preserving lineage to poteto (Lauren Tan / @poteto · 土豆姐)'s pstack & X Bot prompts.

import { ALL_STAGE_INPUTS, PSTACK_PLAYBOOK_LIST, REFRAME_MODES } from './engine.mjs'

export const VERSION = '1.1.0'
export const REPO_URL = 'https://github.com/Ricardo121380/botstack'
export const GITHUB_PREFIX = 'github:ricardo121380/botstack/packages/kettu/plugins/'
export const MARKETPLACE_PUBLISHER = 'hajimi'

const COMMON_SCOPE_SETTINGS = [
  {
    key: 'enabled',
    type: 'boolean',
    default: true,
    title: {
      en: 'Enable optimization',
      'zh-CN': '启用 Bot 优化',
    },
    description: {
      en: 'Run this BotStack module on matching Kettu sessions.',
      'zh-CN': '在匹配的 Kettu 会话中启用本优化模块。',
    },
  },
  {
    key: 'sessionScope',
    type: 'select',
    default: 'bots_and_automation',
    title: {
      en: 'Target session scope',
      'zh-CN': '生效会话范围',
    },
    description: {
      en: 'Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.',
      'zh-CN': '默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。',
    },
    options: [
      { value: 'bots_only', title: { en: 'Bots only', 'zh-CN': '仅 Bot 会话' } },
      {
        value: 'bots_and_automation',
        title: { en: 'Bots, Tasks & Routines', 'zh-CN': 'Bot、工作流任务与定时例程' },
      },
      { value: 'all_sessions', title: { en: 'All sessions', 'zh-CN': '全部会话' } },
    ],
  },
]

/**
 * Complete definition of all installable Kettu plugin modules.
 */
export const MODULES = [
  {
    id: 'pstack-router',
    pluginName: 'botstack-pstack-router',
    displayName: 'BotStack · pstack Router',
    preset: ['minimal', 'recommended', 'all'],
    sections: ['lineage', 'primitives', 'pstack'],
    description: "Bot prompt router from poteto's pstack & X prompts",
    locales: {
      en: {
        title: 'BotStack · pstack Router',
        description: "Bot prompt router from poteto's pstack & X prompts",
      },
      'zh-CN': {
        title: 'BotStack · pstack 提示词路由',
        description: '基于土豆姐 poteto/pstack 与 X 提示词的会话路由',
      },
    },
    readme: {
      en: {
        lineage:
          "Directly embodies **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles, 20 mode playbooks, full `/reframe` + `/sharpen`, `/in-your-own-words`, and `/swarm`, united with her Dec 2026 X (`@poteto`) 3 elemental meta-skills (`/design-principles`, `/project-goals`, `/empirical-research`) and `Embrace the Slop` max-entropy prototyping.",
        highlights: [
          'Attaches surgical `<=240 B` (Lean) or `<=384 B` (Standard) execution contracts on `session.beforeSend` across 20 playbooks (including `intent-alignment`, `shift-left`, `hillclimb`, `max-entropy-prototype`, `code-archaeology`, and `formal-statechart`).',
          'Locks read-only scope automatically on `/in-your-own-words`, `reverse interview`, and `/how`/`/why` prompts so Bots align intent before touching files.',
          'Exposes 4 zero-MCP sandbox tools (`pstack_route`, 5-mode `reframe_and_sharpen`, Dec-28 `evaluate_project_goals`, and conflict-aware `coordinate_work`) plus 4 portable skills.',
        ],
      },
      'zh-CN': {
        lineage:
          '直接承袭自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则、20 套模式剧本、完整版 `/reframe` + `/sharpen`、`/in-your-own-words` 与 `/swarm`，融合她 2026-12 最新 X 发布的三大决定级元技能（`/design-principles`、`/project-goals`、`/empirical-research`）与速涂最大熵原型法。',
        highlights: [
          '在 `session.beforeSend` 按 20 套双语剧本（新增意图对齐、`shift-left` 左移纠偏、`hillclimb` 单指标爬山、速涂最大熵原型、代码考古与状态机验证）精准挂载 `<=240 B` 精简契约。',
          '遇到 `/in-your-own-words`、反向逐题采访、`/how`、`/why` 等指令自动锁定只读边界，确认意图前绝不乱改代码。',
          '内置 4 个零外部 MCP 沙箱工具（`pstack_route`、五模式 `reframe_and_sharpen`、`evaluate_project_goals` 量化目标校验、`coordinate_work` 分片写集编排）与 4 份便携 `SKILL.md`。',
        ],
      },
    },
    keywords: ['botstack', 'poteto', 'pstack', 'bot-optimization', 'prompt-routing'],
    permissions: ['prompt.attach', 'sessions.summary', 'sessions.content', 'tools'],
    events: ['session.beforeSend'],
    settings: [
      ...COMMON_SCOPE_SETTINGS,
      {
        key: 'briefMode',
        type: 'select',
        default: 'lean',
        title: {
          en: 'Contract verbosity',
          'zh-CN': '提示词契约密度',
        },
        description: {
          en: 'Lean attaches <=240B and skips trivial chat; Standard attaches steps and proof (<=384B).',
          'zh-CN': '精简模式仅挂载 <=240B 核心原则并跳过寒暄短句；标准模式附带步骤与验收准则 (<=384B)。',
        },
        options: [
          { value: 'lean', title: { en: 'Lean (<=240 B)', 'zh-CN': '精简 (<=240 B)' } },
          { value: 'standard', title: { en: 'Standard (<=384 B)', 'zh-CN': '标准 (<=384 B)' } },
        ],
      },
      {
        key: 'preserveReadOnly',
        type: 'boolean',
        default: true,
        title: {
          en: 'Enforce read-only & verify-only boundaries',
          'zh-CN': '严格锁定只读与仅验证边界',
        },
        description: {
          en: 'Suppress edit steps whenever a prompt requests read-only analysis or verification.',
          'zh-CN': '当提示词包含只读分析或仅验证指令时，自动抑制一切文件修改步骤。',
        },
      },
    ],
    tools: [
      {
        name: 'pstack_route',
        description:
          "Route a task goal across poteto's 20 pstack & X playbooks and select only the 3-4 matching engineering principles and acceptance proof.",
        inputSchema: {
          type: 'object',
          properties: {
            goal: {
              type: 'string',
              description: 'Task or prompt goal to classify (1-16384 characters).',
            },
            playbook: {
              type: 'string',
              enum: [...PSTACK_PLAYBOOK_LIST],
              description: 'Optional explicit playbook override.',
            },
          },
          required: ['goal'],
          additionalProperties: false,
        },
      },
      {
        name: 'reframe_and_sharpen',
        description:
          "Reframe and sharpen an ask using poteto's 8-10 expert lexicon terms, candidate problem disambiguation, cross-domain analogies, and 5 prompt modes (sharpen, delusional-100x, max-entropy, in-your-own-words, reverse-interview).",
        inputSchema: {
          type: 'object',
          properties: {
            goal: {
              type: 'string',
              description: 'Goal or research question to reframe and sharpen (1-16384 characters).',
            },
            playbook: {
              type: 'string',
              enum: [...PSTACK_PLAYBOOK_LIST],
              description: 'Optional explicit playbook override.',
            },
            mode: {
              type: 'string',
              enum: [...REFRAME_MODES],
              description:
                'Prompt amplification mode: sharpen (default), delusional-100x, max-entropy, in-your-own-words, or reverse-interview.',
            },
          },
          required: ['goal'],
          additionalProperties: false,
        },
      },
      {
        name: 'evaluate_project_goals',
        description:
          "Validate project & subsystem numeric success criteria and design-principle priority order (poteto's Dec 28, 2026 /project-goals & /design-principles meta-skills) so Bots can decide trade-offs autonomously.",
        inputSchema: {
          type: 'object',
          properties: {
            specJson: {
              type: 'string',
              description:
                'JSON object: {"projectGoal":"...","designPrinciples":["correctness > latency","zero-UI > convenience"],"subsystems":[{"name":"router","metric":"p95 latency","target":"<=0.3 ms","probe":"npm run bench"}],"proposal":"optional idea"}.',
            },
          },
          required: ['specJson'],
          additionalProperties: false,
        },
      },
      {
        name: 'coordinate_work',
        description:
          "Plan conflict-free parallel /swarm waves with disjoint relative write scopes, <=1,600 B shard briefs, 3x repeated fingerprint stall stops, and cross-family blind judge checks.",
        inputSchema: {
          type: 'object',
          properties: {
            planJson: {
              type: 'string',
              description:
                'JSON object: {"goal":"...","constraints":["..."],"limit":4,"judge":"gemini-pro","shards":[{"id":"s1","task":"...","scope":"src/a","after":[],"readOnly":false,"model":"claude-sonnet"}],"results":[{"id":"s1","status":"working","fingerprints":["fp1"]}]}.',
            },
          },
          required: ['planJson'],
          additionalProperties: false,
        },
      },
    ],
    provides: [
      {
        name: 'route',
        description: "Classify a prompt goal into a pstack playbook, principles, steps, and proof.",
      },
      {
        name: 'sharpen',
        description: 'Reframe and sharpen a goal with expert terms, analogies, and prompt modes.',
      },
      {
        name: 'brief',
        description: 'Compile a bounded <=240B/384B execution contract header.',
      },
      {
        name: 'evaluateGoals',
        description: 'Validate quantified project/subsystem goals and trade-off priority order.',
      },
      {
        name: 'coordinateWork',
        description: 'Schedule disjoint-write-set parallel waves and <=1,600B shard briefs.',
      },
      {
        name: 'lineage',
        description: 'Return poteto pstack & X prompt lineage metadata for this module.',
      },
    ],
    skills: {
      'pstack-principles': [
        "Durable decision principles and shift-left ladder from poteto's pstack & Dec 2026 /design-principles. 核心工程原则与左移阶梯。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack 24 principle leaves & X Dec 2026 `/design-principles` + `"shift left"`.\nAttach only the 3-4 principles governing the active failure mode. Rank explicit trade-off priorities (e.g. correctness > boundary safety > reader load > raw LOC). Choose data shapes before control flow (Foundational Thinking). Validate external data at entry (Boundary Discipline). After two failed fixes, test their shared assumption (Attack the Premise). Whenever a mistake repeats ("shift left"), fix it at the highest deterministic rung: 1. Data structure/architecture -> 2. Types/lint/CI -> 3. Behavior tests -> 4. Minimal prose last.',
      ],
      'project-goals': [
        "Quantified project & subsystem success thresholds for autonomous Bot judgment (poteto's Dec 2026 /project-goals). 项目与子系统量化目标对齐。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — X Dec 28, 2026 3 elemental meta-skills (`/design-principles`, `/project-goals`, `/empirical-research`).\nBefore delegating autonomous decisions, align measurable success criteria for the overall project and each subsystem: exact metric, numeric target/invariant (never vague words like "faster" or "cleaner"), executable verification probe (avoiding vacuously-true empty checks), explicit non-goals, and trade-off priority order. Use `evaluate_project_goals` to audit goal specs before overnight or multi-agent runs.',
      ],
      'reframe-sharpen': [
        "Full /reframe vocabulary expansion, /sharpen 4-check amplification, 100x stretch targets, and Embrace-the-Slop max-entropy prototyping. 词汇重框、需求锐化与最大熵原型。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `/reframe` & `/sharpen`, plus X Nov-Dec 2026 `delusional 100x` & `Embrace the Slop` prompts.\nWhen an ask is hard to name (`/reframe`), list 2-3 candidate problems with distinguishing signals, supply 8-10 high-leverage expert terms (e.g. optimistic UI, perceived latency, liveness, linearizability, vacuously true), and borrow 2 cross-domain analogies with breakdown limits. To go deeper (`/sharpen`), add what a top expert checks unasked, start from raw primary artifacts, and state a falsifier. For creative breakthroughs (`max-entropy`), ban the 10 most common clichés and build 5 divergent throwaway prototypes behind one switcher. For `100x` targets, commit baseline first, lock existing tests read-only, and report physical limits honestly.',
      ],
      'intent-alignment': [
        "Pre-code intent playback (/in-your-own-words), single-question Reverse Interview, /bro plain talk, and /how /why /blast-radius code archaeology. 意图复述对齐与代码考古。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `/in-your-own-words`, `/bro`, `/how`, `/why`, `/teach`, `/blast-radius` & X Reverse Interview prompts.\nBefore editing unfamiliar or ambiguous scope, restate the user goal and core problem in plain, jargon-free human words (`/in-your-own-words` + `/bro`) and wait for confirmation. When implicit process rules are missing, ask ONE high-leverage question at a time and walk through 2-3 concrete cases before automating. On existing code, trace call-site data flow (`/how`), separate Git commit/PR facts from marked inference (`/why`), and prove blast-radius safety invariants by executing code rather than asserting safety.',
      ],
    },
    runtimeBody: `
  let routedCount = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, briefMode, preserveReadOnly] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'briefMode'),
      kettu.call('settings.get', 'preserveReadOnly'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      briefMode: /** @type {'lean' | 'standard'} */ (briefMode === 'standard' ? 'standard' : 'lean'),
      preserveReadOnly: preserveReadOnly !== false,
    }
  }

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { session, text } = payload
    const candidate = typeof text === 'string' && text.trim() ? text : session?.title || ''
    if (!candidate) return
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return
    }
    const compiled = pstackBrief(candidate, cfg.briefMode, cfg.preserveReadOnly)
    if (!compiled) return
    routedCount++
    const now = Date.now()
    if (routedCount === 1 || now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'pstack: ' + routedCount + ' routed · last=' + compiled.playbook + ' (' + compiled.bytes + 'B)',
      )
    }
    return {
      attach: [
        {
          title: 'pstack · ' + compiled.playbook,
          text: compiled.header,
        },
      ],
    }
  })

  /** @param {unknown} raw @returns {any} */
  function parseJsonObject(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON object string')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object')
    }
    return parsed
  }

  exports.pstack_route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.reframe_and_sharpen = async (
    /** @type {{ goal: string, playbook?: string, mode?: 'sharpen' | 'delusional-100x' | 'max-entropy' | 'in-your-own-words' | 'reverse-interview' }} */ args,
  ) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly, args?.mode)
  }

  exports.evaluate_project_goals = async (/** @type {{ specJson: string | Record<string, any> }} */ args) =>
    evaluateProjectGoals(parseJsonObject(args?.specJson))

  exports.coordinate_work = async (/** @type {{ planJson: string | Record<string, any> }} */ args) =>
    coordinateWork(parseJsonObject(args?.planJson))

  exports.route = async (/** @type {{ goal: string, playbook?: string }} */ args) => {
    const cfg = await syncSettings()
    return pstackRoute(args?.goal, args?.playbook, cfg.preserveReadOnly)
  }

  exports.sharpen = async (
    /** @type {{ goal: string, playbook?: string, mode?: 'sharpen' | 'delusional-100x' | 'max-entropy' | 'in-your-own-words' | 'reverse-interview' }} */ args,
  ) => {
    const cfg = await syncSettings()
    return pstackSharpen(args?.goal, args?.playbook, cfg.preserveReadOnly, args?.mode)
  }

  exports.brief = async (/** @type {{ text: string, mode?: 'lean' | 'standard' }} */ args) => {
    const cfg = await syncSettings()
    return pstackBrief(args?.text, args?.mode || cfg.briefMode, cfg.preserveReadOnly)
  }

  exports.evaluateGoals = (/** @type {Record<string, any>} */ args) =>
    evaluateProjectGoals(parseJsonObject(args?.specJson ?? args))

  exports.coordinateWork = (/** @type {Record<string, any>} */ args) =>
    coordinateWork(parseJsonObject(args?.planJson ?? args))

  exports.lineage = () => ({
    module: 'botstack-pstack-router',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['pstack-router'],
  })
`,
  },
  {
    id: 'context-guard',
    pluginName: 'botstack-context-guard',
    displayName: 'BotStack · Context & Ketchup Guard',
    preset: ['minimal', 'recommended', 'all'],
    sections: ['lineage', 'primitives', 'shellwrite', 'context'],
    description: 'Bot context & handoff guard (poteto pstack & X)',
    locales: {
      en: {
        title: 'BotStack · Context & Ketchup Guard',
        description: 'Bot context & handoff guard (poteto pstack & X)',
      },
      'zh-CN': {
        title: 'BotStack · 上下文与短交接护栏',
        description: '基于土豆姐 poteto/pstack 与 X 提示词的上下文护栏',
      },
    },
    readme: {
      en: {
        lineage:
          "Built from **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`Guard the Context Window`**, `/ketchup`, `/bro`, `session-pickup`, and `pause-safely` workflows alongside her X (`@poteto`) single-front-desk decision brief and **`<=1,600 B` delta handoff** prompts.",
        highlights: [
          'Tracks `session.turnEnded` peak context tokens and compaction cliffs (`>150k` dropping `<60%`), attaching one-shot `ketchup` checkpoint or delta handoff advisories at `250k` / `350k` tokens.',
          'Guards cross-Bot dispatches and inline CLI `--prompt`/`--body`/`--spec` payloads against exceeding the `<=1,600 B` UTF-8 delta handoff ceiling (ignoring VCS commands like `gh pr create --body`).',
          'Intercepts non-exempt lossless `.png` reads and high-volume image bursts (`>=5` at once or `>=6` in 10 minutes) that invalidate `>150k` prompt caches and cause 3-7x TTFT cliffs.',
        ],
      },
      'zh-CN': {
        lineage:
          '源自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Guard the Context Window`**、`/ketchup`、`/bro`、`session-pickup` 与 `pause-safely` 机制，以及她在 X 上公开分享的单前台决策简报与 **`<=1,600 B` 增量短交接**提示词。',
        highlights: [
          '监听 `session.turnEnded` 峰值上下文与压缩断崖（`>150k` 骤降 `<60%`），在达到准备阈值（`250k`）与交接阈值（`350k`）时单次挂载 `ketchup` 短交接指引。',
          '约束跨 Bot 派单与命令行内联 `--prompt`/`--body`/`--spec` 载荷不超过 `1,600 B` UTF-8 预算（自动豁免 `gh pr create --body` 等常规开发命令）。',
          '拦截非豁免无损 `.png` 直读与多图连发（单次 `>=5` 张或 10 分钟 `>=6` 张），防止 `>150k` 会话缓存失效引发 3-7 倍首字延迟（TTFT）雪崩。',
        ],
      },
    },
    keywords: ['botstack', 'poteto', 'pstack', 'context-window', 'handoff', 'ttft'],
    permissions: ['sessions.summary', 'usage.read', 'prompt.attach', 'requests.check'],
    events: [
      'session.turnEnded',
      'session.beforeSend',
      'session.beforeTool',
      'session.permissionRequested',
    ],
    settings: [
      ...COMMON_SCOPE_SETTINGS,
      {
        key: 'prepareTokens',
        type: 'number',
        default: 250000,
        min: 30000,
        max: 2000000,
        step: 10000,
        unit: { en: 'tokens', 'zh-CN': 'tokens' },
        title: {
          en: 'Checkpoint prepare threshold',
          'zh-CN': '检查点准备阈值',
        },
        description: {
          en: 'Advise the Bot to prepare a compact checkpoint once peak context crosses this mark.',
          'zh-CN': '峰值上下文达到此阈值时，提示 Bot 准备收束当前步骤并整理短交接。',
        },
      },
      {
        key: 'handoffTokens',
        type: 'number',
        default: 350000,
        min: 60000,
        max: 2000000,
        step: 10000,
        unit: { en: 'tokens', 'zh-CN': 'tokens' },
        title: {
          en: 'Delta handoff threshold',
          'zh-CN': '强制短交接阈值',
        },
        description: {
          en: 'Attach a ketchup <=1,600B delta handoff prompt before context quality degrades.',
          'zh-CN': '峰值上下文达到此阈值时，自动挂载 ketchup <=1,600B 增量交接指引。',
        },
      },
      {
        key: 'handoffBudgetBytes',
        type: 'number',
        default: 1600,
        min: 400,
        max: 8000,
        step: 100,
        unit: { en: 'bytes', 'zh-CN': '字节' },
        title: {
          en: 'Delta handoff UTF-8 ceiling',
          'zh-CN': '跨 Bot 派单字节上限',
        },
        description: {
          en: 'Maximum UTF-8 bytes for automatic Bot dispatches and inline CLI --prompt/--body/--spec payloads.',
          'zh-CN': '跨 Bot 派单与命令行内联 --prompt/--body/--spec 的 UTF-8 字节预算上限。',
        },
      },
      {
        key: 'mediaGuard',
        type: 'boolean',
        default: true,
        title: {
          en: 'Guard lossless PNGs & image bursts',
          'zh-CN': '拦截无损 PNG 与多图连发膨胀',
        },
        description: {
          en: 'Flag lossless review .png reads and >=5-image bursts that invalidate >150k prompt cache.',
          'zh-CN': '拦截非豁免无损 .png 直读与单次 >=5 张（或 10 分钟 >=6 张）多图连发，防止 >150k 会话缓存失效。',
        },
      },
      {
        key: 'strictMode',
        type: 'boolean',
        default: false,
        title: {
          en: 'Strict deny mode',
          'zh-CN': '严格拦截模式',
        },
        description: {
          en: 'Deny oversized inline dispatches and media bloat instead of asking for confirmation.',
          'zh-CN': '开启后直接拒绝超限内联派单与多图膨胀调用（关闭时仅弹出确认提醒）。',
        },
      },
    ],
    provides: [
      {
        name: 'inspectMedia',
        description: 'Check a tool invocation for lossless PNG or image-burst context bloat.',
      },
      {
        name: 'inspectDispatch',
        description: 'Check a shell command for oversized inline --prompt/--body/--spec handoff bytes.',
      },
      {
        name: 'sessionPressure',
        description: 'Read tracked peak context tokens, compaction cliffs, and pressure state.',
      },
      {
        name: 'lineage',
        description: 'Return poteto pstack & X prompt lineage metadata for this module.',
      },
    ],
    skills: {
      'ketchup-handoff': [
        "Bounded <=1,600B delta handoffs, session-pickup/pause-safely checkpoints, and plain-language ketchup briefs. 短交接与大白话决策简报。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `Guard the Context Window`, `/ketchup`, `/bro`, `session-pickup`, `pause-safely` & X single-front-desk Bot prompts.\nNever forward raw chat transcripts between Bots. Keep every handoff or pause checkpoint <=1,600 UTF-8 bytes carrying only: Goal, Locked Constraints, Verified Evidence, Unresolved Risk, Next Probe, and Stop Condition. Write human catch-up updates (`/ketchup` + `/bro`) in plain, jargon-free language so every item waiting on the human is decidable from the reply alone; batch healthy background progress. Avoid reading lossless .png screenshots or >=5 images into >150k-token sessions.',
      ],
    },
    runtimeBody: `
  /**
   * @typedef {{
   *   lastTokens: number,
   *   peakTokens: number,
   *   cliffs: number,
   *   level: 'ok' | 'prepare' | 'handoff',
   *   pendingAdvisory: 'prepare' | 'handoff' | 'cliff' | null,
   *   updatedAt: number
   * }} PressureEntry
   */
  /** @type {Map<string, PressureEntry>} */
  const sessions = new Map()
  /** @type {Map<string, { count: number, at: number }>} */
  const mediaWindows = new Map()
  let mediaAlerts = 0
  let handoffAlerts = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, prepareTokens, handoffTokens, handoffBudgetBytes, mediaGuard, strictMode] =
      await Promise.all([
        kettu.call('settings.get', 'enabled'),
        kettu.call('settings.get', 'sessionScope'),
        kettu.call('settings.get', 'prepareTokens'),
        kettu.call('settings.get', 'handoffTokens'),
        kettu.call('settings.get', 'handoffBudgetBytes'),
        kettu.call('settings.get', 'mediaGuard'),
        kettu.call('settings.get', 'strictMode'),
      ])
    const rawPrep =
      typeof prepareTokens === 'number' && Number.isFinite(prepareTokens) && prepareTokens > 0
        ? prepareTokens
        : 250000
    const hand =
      typeof handoffTokens === 'number' && Number.isFinite(handoffTokens) && handoffTokens > 0
        ? handoffTokens
        : 350000
    const prep = Math.min(rawPrep, hand)
    const budget =
      typeof handoffBudgetBytes === 'number' && Number.isFinite(handoffBudgetBytes) && handoffBudgetBytes >= 400
        ? handoffBudgetBytes
        : 1600
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      prepareTokens: prep,
      handoffTokens: hand,
      handoffBudgetBytes: budget,
      mediaGuard: mediaGuard !== false,
      strictMode: strictMode === true,
    }
  }

  kettu.on('session.turnEnded', async (payload) => {
    if (!payload || typeof payload !== 'object' || !payload.session) return
    const { session, usage } = payload
    const cfg = await syncSettings()
    if (!cfg.enabled || session.archived || !matchesSessionScope(session.origin, cfg.sessionScope)) {
      return
    }
    const tokens = usage?.peakContextTokens
    if (typeof tokens !== 'number' || !Number.isSafeInteger(tokens) || tokens <= 0) return
    const prev = sessions.get(session.id)
    const cliff = !!prev && prev.lastTokens > 150000 && tokens < prev.lastTokens * 0.6
    const level =
      tokens >= cfg.handoffTokens ? 'handoff' : tokens >= cfg.prepareTokens ? 'prepare' : 'ok'
    /** @type {'prepare' | 'handoff' | 'cliff' | null} */
    let pendingAdvisory = prev?.pendingAdvisory || null
    if (cliff) pendingAdvisory = 'cliff'
    else if (level === 'handoff' && prev?.level !== 'handoff') pendingAdvisory = 'handoff'
    else if (level === 'prepare' && (!prev || prev.level === 'ok')) pendingAdvisory = 'prepare'

    const entry = {
      lastTokens: tokens,
      peakTokens: prev ? Math.max(prev.peakTokens, tokens) : tokens,
      cliffs: (prev?.cliffs || 0) + (cliff ? 1 : 0),
      level,
      pendingAdvisory,
      updatedAt: Date.now(),
    }
    lruSet(sessions, session.id, entry, 256)
    if (pendingAdvisory) {
      await kettu.call(
        'status.set',
        'context: ' + Math.round(tokens / 1000) + 'k (' + pendingAdvisory + ') · cliffs=' + entry.cliffs,
      )
    }
  })

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, text } = payload
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) return
    /** @type {{ title: string, text: string }[]} */
    const attach = []
    const tracked = sessions.get(sessionId)
    if (tracked?.pendingAdvisory) {
      const kind = tracked.pendingAdvisory
      tracked.pendingAdvisory = null
      attach.push({
        title: 'ketchup · ' + kind,
        text: buildKetchupAdvisory(kind, tracked.lastTokens, cfg.handoffBudgetBytes),
      })
    }
    const isAutoOrigin =
      session?.origin === 'bot_main' ||
      session?.origin === 'bot_work' ||
      session?.origin === 'task' ||
      session?.origin === 'routine'
    if (isAutoOrigin && typeof text === 'string' && text.trim()) {
      const bytes = utf8Bytes(text)
      if (bytes > cfg.handoffBudgetBytes) {
        handoffAlerts++
        attach.push({
          title: 'context-guard · delta-budget',
          text:
            '[BotStack · Guard the Context Window] Outgoing Bot prompt is ' +
            bytes +
            ' B (budget <=' +
            cfg.handoffBudgetBytes +
            ' B). Prefer delta pointers over full history on subsequent handoffs.',
        })
      }
    }
    if (attach.length) return { attach }
  })

  /**
   * @param {string} sessionId
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {boolean} recordWindow
   */
  async function evaluateToolContext(sessionId, session, request, recordWindow) {
    if (!request || typeof request !== 'object') return null
    const tool = String(request.tool || '')
    const kind = String(request.kind || '')
    const cmd = typeof request.command === 'string' ? request.command : null
    const paths = Array.isArray(request.paths) ? request.paths : []
    // Fast pre-filter before IPC settings round-trip when neither shell command nor image path is present
    const dispatch = cmd ? inspectInlineDispatch(cmd) : null
    const media = inspectMediaBloat(tool, kind, cmd, paths)
    if (!dispatch && !media) return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) return null
    if (dispatch && dispatch.bytes > cfg.handoffBudgetBytes) {
      if (recordWindow) handoffAlerts++
      return {
        strict: cfg.strictMode,
        reason:
          '[BotStack · poteto/ketchup] Inline dispatch (' +
          dispatch.flag +
          ') is ' +
          dispatch.bytes +
          ' B, exceeding <=' +
          cfg.handoffBudgetBytes +
          ' B delta handoff budget. Shorten to Goal/Locks/Delta/Proof/Stop without dropping constraints.',
      }
    }
    if (cfg.mediaGuard && media) {
      if (media.kind === 'png' && media.reason) {
        if (recordWindow) mediaAlerts++
        return { strict: cfg.strictMode, reason: media.reason }
      }
      if (media.kind === 'image' && media.count > 0) {
        const now = Date.now()
        const prev = mediaWindows.get(sessionId)
        const inWindow = !!prev && now - prev.at < 600000
        const total = inWindow ? prev.count + media.count : media.count
        const windowStart = inWindow ? prev.at : now
        if (recordWindow) lruSet(mediaWindows, sessionId, { count: total, at: windowStart }, 256)
        if (media.count >= 5 || total >= 6) {
          if (recordWindow) mediaAlerts++
          return {
            strict: cfg.strictMode,
            reason:
              '[BotStack · Guard the Context Window] High-volume image burst (' +
              total +
              ' images in 10m). Pack into a single compressed JPEG contact sheet (<=1600px) or delegate to a subagent.',
          }
        }
      }
    }
    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await evaluateToolContext(String(sessionId || ''), session, request, true)
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call('status.set', 'context-guard: media=' + mediaAlerts + ' · handoff=' + handoffAlerts)
    }
    return hit.strict ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await evaluateToolContext(String(sessionId || ''), session, request, false)
    if (hit && hit.strict) return { deny: hit.reason }
  })

  exports.inspectMedia = (
    /** @type {{ tool: string, kind?: string, command?: string | null, paths?: string[] }} */ args,
  ) => inspectMediaBloat(args?.tool || '', args?.kind || '', args?.command ?? null, args?.paths || [])

  exports.inspectDispatch = (/** @type {{ command: string }} */ args) =>
    inspectInlineDispatch(args?.command || '')

  exports.sessionPressure = (/** @type {{ sessionId?: string }} */ args) => {
    if (args?.sessionId) return sessions.get(args.sessionId) || null
    return {
      trackedSessions: sessions.size,
      mediaAlerts,
      handoffAlerts,
    }
  }

  exports.lineage = () => ({
    module: 'botstack-context-guard',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['context-guard'],
  })
`,
  },
  {
    id: 'execution-guard',
    pluginName: 'botstack-execution-guard',
    displayName: 'BotStack · Execution & Policy Guard',
    preset: ['minimal', 'recommended', 'all'],
    sections: ['lineage', 'primitives', 'shellwrite', 'execution'],
    description: 'Loop, secret & policy guard (poteto pstack & X)',
    locales: {
      en: {
        title: 'BotStack · Execution & Policy Guard',
        description: 'Loop, secret & policy guard (poteto pstack & X)',
      },
      'zh-CN': {
        title: 'BotStack · 执行与策略护栏',
        description: '基于土豆姐 poteto/pstack 与 X 提示词的执行安全护栏',
      },
    },
    readme: {
      en: {
        lineage:
          "Implements **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`Encode Lessons in Structure`**, **`Attack the Premise`**, **`Boundary Discipline`**, and `/correct` alongside her Dec 2026 X (`@poteto`) **`\"shift left\"`** deterministic enforcement ladder.",
        highlights: [
          '30-second sliding-window loop breaker using O(1) strided tool-call signatures (`toolSignature`) without false-positiving on normal ranged reads, multi-hunk edits, or search tools.',
          'Always hard-denies shell commands leaking raw API credentials or PEM private keys, and intercepts destructive Git/filesystem commands (`rm -rf /`, `git reset --hard`, `git push --force`).',
          'Protects test suites during `[verify]` sessions, offers an opt-in Shift-Left suppression guard (`guardSuppressions` for `@ts-ignore`/`eslint-disable`/`.skip`), and runs a single-pass policy DFA (`compilePolicy`).',
        ],
      },
      'zh-CN': {
        lineage:
          '落地**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Encode Lessons in Structure`**、**`Attack the Premise`**、**`Boundary Discipline`**、`/correct` 以及她 2026-12 在 X 上提出的 **`"shift left"`** 四级确定性工程护栏。',
        highlights: [
          '基于 O(1) 有界采样指纹（`toolSignature`）的 30 秒滑动窗口重复工具调用死循环熔断，并对常规分段读取、多处编辑与检索工具精准免误报。',
          '始终硬阻断命令行内联明文凭证或私钥外泄，并拦截 `rm -rf /`、`git reset --hard`、`git push --force` 等高危破坏性命令。',
          '在 `[verify]` 会话硬性禁改测试，支持可选开启 Shift-Left 抑制符拦截（`guardSuppressions` 拦截 `@ts-ignore`/`eslint-disable`/`.skip` 注入），并通过单遍预编译 DFA 校验模型与参数策略。',
        ],
      },
    },
    keywords: ['botstack', 'poteto', 'pstack', 'guardrails', 'loop-breaker', 'safety'],
    permissions: ['requests.check', 'sessions.summary'],
    events: [
      'session.created',
      'session.renamed',
      'session.archived',
      'session.beforeTool',
      'session.permissionRequested',
    ],
    settings: [
      ...COMMON_SCOPE_SETTINGS,
      {
        key: 'loopLimit',
        type: 'number',
        default: 4,
        min: 2,
        max: 20,
        step: 1,
        unit: { en: 'calls', 'zh-CN': '次' },
        title: {
          en: 'Identical tool-call loop threshold (30s window)',
          'zh-CN': '重复工具调用熔断阈值（30 秒窗口）',
        },
        description: {
          en: 'Interrupt runaway Bots repeating the exact same tool call within 30 seconds.',
          'zh-CN': '当 Bot 在 30 秒内连续重复完全相同的工具调用达到此阈值时自动熔断。',
        },
      },
      {
        key: 'blockDestructive',
        type: 'boolean',
        default: true,
        title: {
          en: 'Guard destructive Git & filesystem commands',
          'zh-CN': '拦截高危 Git 与文件系统破坏命令',
        },
        description: {
          en: 'Catch rm -rf /, git reset --hard, git clean -f, and git push --force.',
          'zh-CN': '自动拦截 rm -rf /、git reset --hard、git clean -f、git push --force 等不可逆操作。',
        },
      },
      {
        key: 'blockSecrets',
        type: 'boolean',
        default: true,
        title: {
          en: 'Block inline API keys & private keys in commands',
          'zh-CN': '阻断命令中的内联密钥与私钥泄露',
        },
        description: {
          en: 'Deny commands exposing raw API tokens (sk-, ghp_, AKIA...) or PEM private keys.',
          'zh-CN': '硬阻断包含明文 API Token (sk-, ghp_, AKIA...) 或私钥头的工具命令。',
        },
      },
      {
        key: 'protectTests',
        type: 'boolean',
        default: false,
        title: {
          en: 'Protect test files across all target sessions',
          'zh-CN': '在全部目标会话中保护测试文件不被篡改',
        },
        description: {
          en: 'Verify-only ([verify] / 仅验证) sessions always protect tests; turn on to protect tests everywhere.',
          'zh-CN': '带 [verify]/仅验证 标题的会话始终禁止改测试；开启此项后在所有目标会话中保护测试文件。',
        },
      },
      {
        key: 'guardSuppressions',
        type: 'boolean',
        default: false,
        title: {
          en: 'Guard lint/type suppressions & .skip injections (Shift Left)',
          'zh-CN': '拦截命令行注入 lint/type 抑制符与 .skip（Shift Left）',
        },
        description: {
          en: 'Flag shell writes injecting @ts-ignore, eslint-disable, # noqa, or test.skip.',
          'zh-CN': '开启后拦截通过命令行写入 @ts-ignore、eslint-disable、# noqa 或 test.skip 的绕过行为。',
        },
      },
      {
        key: 'bannedModels',
        type: 'string',
        default: '',
        title: {
          en: 'Banned models (comma-separated)',
          'zh-CN': '禁用模型列表（逗号分隔）',
        },
        description: {
          en: 'Optional retired or disallowed model identifiers.',
          'zh-CN': '可选填禁止 Bot 调用或派单的已淘汰模型名（逗号分隔）。',
        },
      },
      {
        key: 'bannedEfforts',
        type: 'string',
        default: 'max, ultra',
        title: {
          en: 'Banned reasoning efforts (comma-separated)',
          'zh-CN': '禁用推理强度（逗号分隔）',
        },
        description: {
          en: 'Disallowed high-burn effort tiers for routine Bot runs.',
          'zh-CN': '禁止常规自治 Bot 使用的超高消耗推理档位。',
        },
      },
      {
        key: 'bannedRules',
        type: 'string',
        default: '',
        title: {
          en: 'Banned phrases / directives (comma-separated)',
          'zh-CN': '禁用指令短语（逗号分隔）',
        },
        description: {
          en: 'Optional forbidden command flags or phrases.',
          'zh-CN': '可选填禁止在命令中出现的特定参数或短语。',
        },
      },
      {
        key: 'strictMode',
        type: 'boolean',
        default: false,
        title: {
          en: 'Strict deny mode',
          'zh-CN': '严格拦截模式',
        },
        description: {
          en: 'Deny policy/loop/test warnings immediately instead of asking the user.',
          'zh-CN': '开启后对死循环、测试修改与策略冲突直接拒绝执行（密钥外泄始终直接拒绝）。',
        },
      },
    ],
    provides: [
      {
        name: 'lintPolicy',
        description: 'Lint text or command against the pre-compiled policy DFA.',
      },
      {
        name: 'inspectSuppression',
        description: 'Check a shell command for @ts-ignore, eslint-disable, or test.skip injection.',
      },
      {
        name: 'guardStats',
        description: 'Return loop, destructive, secret, test-tamper, suppression, and policy hit counters.',
      },
      {
        name: 'lineage',
        description: 'Return poteto pstack & X prompt lineage metadata for this module.',
      },
    ],
    skills: {
      'poteto-execution-discipline': [
        "Shift-Left 4-rung enforcement, /correct environment hardening, disjoint write sets, and test integrity. 执行纪律与左移加固。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `Encode Lessons in Structure`, `/correct`, `Separate Before Serializing Shared State`, `Test Behavior, Not Implementation` & X Dec 2026 `"shift left"`.\nWhenever an error class recurs >=2 times, stop adding prose reminders and shift left in strict order: (1) make the illegal state unrepresentable in data structures/architecture; (2) enforce via types, linter, or runtime hook; (3) catch with a behavior test proven to fail on the historical bad commit; (4) add minimal prose only for irreducible judgment. Never weaken tests, inject @ts-ignore/eslint-disable workarounds, or retry identical failing calls without attacking the premise.',
      ],
    },
    runtimeBody: `
  /** @type {Map<string, { sig: string, tool: string, kind: string, cmd: string, pathsKey: string, count: number, at: number }>} */
  const recentCalls = new Map()
  /** @type {Map<string, { sig: string, tool: string, kind: string, cmd: string, pathsKey: string, at: number }>} */
  const seenBeforeTool = new Map()
  /** @type {Set<string>} */
  const verifySessions = new Set()
  const stats = {
    checked: 0,
    loops: 0,
    destructive: 0,
    secrets: 0,
    testTamper: 0,
    suppressions: 0,
    policy: 0,
  }

  let cachedRawModels = ''
  let cachedRawEfforts = 'max, ultra'
  let cachedRawRules = ''
  let compiledPolicy = compilePolicy(cachedRawModels, cachedRawEfforts, cachedRawRules)
  let lastStatusAt = -Infinity

  /**
   * @param {string} m
   * @param {string} e
   * @param {string} r
   */
  function ensureCompiledPolicy(m, e, r) {
    if (m !== cachedRawModels || e !== cachedRawEfforts || r !== cachedRawRules) {
      cachedRawModels = m
      cachedRawEfforts = e
      cachedRawRules = r
      compiledPolicy = compilePolicy(m, e, r)
    }
    return compiledPolicy
  }

  async function syncSettings() {
    const [
      enabled,
      sessionScope,
      loopLimit,
      blockDestructive,
      blockSecrets,
      protectTests,
      guardSuppressions,
      bannedModels,
      bannedEfforts,
      bannedRules,
      strictMode,
    ] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'loopLimit'),
      kettu.call('settings.get', 'blockDestructive'),
      kettu.call('settings.get', 'blockSecrets'),
      kettu.call('settings.get', 'protectTests'),
      kettu.call('settings.get', 'guardSuppressions'),
      kettu.call('settings.get', 'bannedModels'),
      kettu.call('settings.get', 'bannedEfforts'),
      kettu.call('settings.get', 'bannedRules'),
      kettu.call('settings.get', 'strictMode'),
    ])
    const policy = ensureCompiledPolicy(
      String(bannedModels ?? ''),
      String(bannedEfforts ?? 'max, ultra'),
      String(bannedRules ?? ''),
    )
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      loopLimit: typeof loopLimit === 'number' && loopLimit >= 2 ? Math.floor(loopLimit) : 4,
      blockDestructive: blockDestructive !== false,
      blockSecrets: blockSecrets !== false,
      protectTests: protectTests === true,
      guardSuppressions: guardSuppressions === true,
      strictMode: strictMode === true,
      policy,
    }
  }

  /** @param {import('@kettuai/plugin-api').SessionInfo | undefined} session */
  function trackVerifyTitle(session) {
    if (!session || typeof session.id !== 'string') return
    if (session.title && VERIFY_ONLY_RE.test(session.title)) {
      if (!verifySessions.has(session.id) && verifySessions.size >= 256) {
        const first = verifySessions.values().next().value
        if (first !== undefined) verifySessions.delete(first)
      }
      verifySessions.add(session.id)
    } else {
      verifySessions.delete(session.id)
    }
  }

  kettu.on('session.created', (p) => trackVerifyTitle(p?.session))
  kettu.on('session.renamed', (p) => trackVerifyTitle(p?.session))
  kettu.on('session.archived', (p) => {
    const id = p?.session?.id
    if (typeof id === 'string') {
      recentCalls.delete(id)
      seenBeforeTool.delete(id)
      verifySessions.delete(id)
    }
  })

  /**
   * @param {string} sessionId
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {'beforeTool' | 'permissionRequested'} sourceHook
   */
  async function inspectToolRequest(sessionId, session, request, sourceHook) {
    if (!request || typeof request !== 'object') return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return null
    }
    if (session) trackVerifyTitle(session)

    const tool = String(request.tool || '')
    const kind = String(request.kind || '')
    const cmd = typeof request.command === 'string' ? request.command : ''
    const paths = Array.isArray(request.paths) ? request.paths : []
    const pathsKey = paths.length === 0 ? '' : paths.length === 1 ? paths[0] : paths.join('\\0')
    const now = Date.now()
    const sig = toolSignature({ tool, kind, command: cmd, paths })
    let shouldCount = true
    if (sourceHook === 'beforeTool') {
      lruSet(seenBeforeTool, sessionId, { sig, tool, kind, cmd, pathsKey, at: now }, 256)
    } else {
      const prior = seenBeforeTool.get(sessionId)
      if (
        prior &&
        prior.sig === sig &&
        prior.tool === tool &&
        prior.kind === kind &&
        prior.cmd === cmd &&
        prior.pathsKey === pathsKey &&
        now - prior.at < 2000
      ) {
        shouldCount = false
      }
    }
    if (shouldCount) stats.checked++

    // 1. Hard credential leak guard
    if (cfg.blockSecrets && cmd.length >= 14 && SECRET_LEAK_RE.test(cmd)) {
      if (shouldCount) stats.secrets++
      return {
        hardDeny: true,
        reason:
          '[BotStack · Boundary Discipline] Blocked command containing an inline API token or private key. Store secrets in Kettu Secret Settings instead.',
      }
    }

    // 2. Destructive command guard
    if (cfg.blockDestructive && cmd && DESTRUCTIVE_CMD_RE.test(cmd)) {
      if (shouldCount) stats.destructive++
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Execution Guard] Destructive Git/filesystem command detected (' +
          tool +
          '). Confirm explicit human authorization.',
      }
    }

    // 3. Test integrity guard (Test Behavior, Not Implementation)
    const isVerifySession = verifySessions.has(sessionId)
    if (cfg.protectTests || isVerifySession) {
      const mutatesViaTool = kind === 'edit' || kind === 'delete' || kind === 'move' || EDIT_TOOL_RE.test(tool)
      const shellWriteHit = (kind === 'execute' || !!cmd) ? inspectShellPathWrites(cmd, TEST_FILE_RE) : null
      const hitsTestPath =
        (mutatesViaTool && paths.some((p) => TEST_FILE_RE.test(p))) || shellWriteHit !== null
      if (hitsTestPath) {
        if (shouldCount) stats.testTamper++
        return {
          hardDeny: cfg.strictMode || isVerifySession,
          reason:
            '[BotStack · Test Behavior, Not Implementation] Modifying test files is blocked' +
            (isVerifySession ? ' during a verification-only session.' : ' while protectTests is active.'),
        }
      }
    }

    // 3b. Opt-in Shift-Left lint/type suppression & test.skip injection guard
    if (cfg.guardSuppressions && cmd) {
      const supHit = inspectSuppressionWrite(cmd)
      if (supHit) {
        if (shouldCount) stats.suppressions++
        return {
          hardDeny: cfg.strictMode,
          reason:
            '[BotStack · Shift Left] Shell write injecting "' +
            supHit +
            '" detected. Fix the underlying type/lint/test invariant instead of suppressing it.',
        }
      }
    }

    // 4. Pre-compiled Policy DFA check (command + active session model/effort)
    const sessionHeader =
      (session?.model ? '--model=' + session.model + '\\n' : '') +
      (session?.effort ? '--effort=' + session.effort + '\\n' : '')
    const policyViolations = lintWithCompiledPolicy(sessionHeader + cmd, cfg.policy)
    if (policyViolations.length > 0) {
      if (shouldCount) stats.policy++
      const first = policyViolations[0]
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Policy Guard] Disallowed ' +
          first.code +
          ' "' +
          first.match +
          '" matched workspace policy rules.',
      }
    }

    // 5. Sliding-window identical tool-call loop breaker
    // In Kettu, non-execute requests have command=null and omit ranged read offsets / edit hunks / search queries.
    const hasCmd = cmd.trim().length > 0
    const hasInlineTitleDetail = /\\s/.test(tool.trim())
    const skipUnparameterized =
      !hasCmd && (kind === 'think' || (paths.length === 0 && !hasInlineTitleDetail))
    if (shouldCount && !skipUnparameterized) {
      const effectiveLimit =
        !hasCmd && !hasInlineTitleDetail && (kind === 'read' || kind === 'edit')
          ? Math.max(cfg.loopLimit * 3, 12)
          : cfg.loopLimit
      const prev = recentCalls.get(sessionId)
      const inWindow =
        !!prev &&
        prev.sig === sig &&
        prev.tool === tool &&
        prev.kind === kind &&
        prev.cmd === cmd &&
        prev.pathsKey === pathsKey &&
        now - prev.at < 30000
      const count = inWindow ? prev.count + 1 : 1
      lruSet(
        recentCalls,
        sessionId,
        { sig, tool, kind, cmd, pathsKey, count, at: inWindow ? prev.at : now },
        256,
      )
      if (count >= effectiveLimit) {
        stats.loops++
        return {
          hardDeny: cfg.strictMode,
          reason:
            '[BotStack · Attack the Premise] Identical tool call repeated ' +
            count +
            ' times within 30s. Stop retrying and inspect the underlying failure assumption.',
        }
      }
    }

    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await inspectToolRequest(String(sessionId || ''), session, request, 'beforeTool')
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'exec-guard: loops=' + stats.loops + ' · blocked=' + (stats.secrets + stats.destructive + stats.testTamper + stats.policy),
      )
    }
    return hit.hardDeny ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { sessionId, session, request } = payload
    const hit = await inspectToolRequest(String(sessionId || ''), session, request, 'permissionRequested')
    if (hit && hit.hardDeny) return { deny: hit.reason }
  })

  exports.lintPolicy = async (/** @type {{ text: string }} */ args) => {
    const cfg = await syncSettings()
    const violations = lintWithCompiledPolicy(String(args?.text || ''), cfg.policy)
    return { ok: violations.length === 0, violations }
  }

  exports.inspectSuppression = (/** @type {{ command: string }} */ args) => ({
    match: inspectSuppressionWrite(String(args?.command || '')),
  })

  exports.guardStats = () => ({ ...stats })

  exports.lineage = () => ({
    module: 'botstack-execution-guard',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['execution-guard'],
  })
`,
  },
  {
    id: 'prose-diet',
    pluginName: 'botstack-prose-diet',
    displayName: 'BotStack · No-Prose & Memory Diet',
    preset: ['recommended', 'all'],
    sections: ['lineage', 'primitives', 'shellwrite', 'prose'],
    description: 'Bot memory & no-prose audit (poteto pstack & X)',
    locales: {
      en: {
        title: 'BotStack · No-Prose & Memory Diet',
        description: 'Bot memory & no-prose audit (poteto pstack & X)',
      },
      'zh-CN': {
        title: 'BotStack · 提示词与记忆瘦身 (No-Prose)',
        description: '基于土豆姐 poteto/pstack 与 X 提示词的记忆瘦身审计',
      },
    },
    readme: {
      en: {
        lineage:
          "Rooted in **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`no-prose`**, **`/no-comments`** (`Comment Sicko`), and **`/unslop`** skills alongside [`poteto/brainmaxxing`](https://github.com/poteto/brainmaxxing) (`reflect` capture separated from `meditate` pruning) and her Dec 2026 X (`@poteto`) 4-step unstructured-text audit prompt.",
        highlights: [
          'Audits `SOUL.md`, `MEMORY.md`, `ROLE.md`, and `AGENTS.md` against a 32 KiB UTF-8 budget via `prose_diet_audit` (catching duplicates, `MUST` vs `NEVER` conflicts, expired rules, private paths, and mechanical rules convertible to hooks).',
          'Adds `code_comment_audit` (`/no-comments` + `/unslop`) to catch viral workaround/excuse comments, `@ts-ignore`/`eslint-disable` suppressions, commented-out dead code, and AI prose tells while preserving JSDoc/invariant headers.',
          'Never auto-deletes high-impact judgment notes (`autoDelete: false`), and guards Bot instruction files against accidental credential writes or unreviewed shell truncation (`>` / `rm`).',
        ],
      },
      'zh-CN': {
        lineage:
          '承袭自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`no-prose`**、**`/no-comments`**（`Comment Sicko`）与 **`/unslop`** 技能、[`poteto/brainmaxxing`](https://github.com/poteto/brainmaxxing)（`reflect` 捕获与 `meditate` 修剪分离）以及她 2026-12 在 X 上的四步非结构化文本清债提示词。',
        highlights: [
          '内置零外部 MCP 的沙箱工具 `prose_diet_audit`，对 `SOUL.md`、`MEMORY.md`、`ROLE.md`、`AGENTS.md` 执行 32 KiB UTF-8 预算、重复/冲突指令、过期条款与可机械化规则审计。',
          '新增 `code_comment_audit`（落地 `/no-comments` 与 `/unslop`），精准扫描传染性 workaround 借口注释、`@ts-ignore`/`eslint-disable` 抑制符、注释掉的死代码与 AI 套话，同时完整保留 JSDoc 与协议不变量说明。',
          '坚持 `autoDelete: false` 绝不自动误删高价值判断记忆，并在生命周期钩子中阻断向设定文件写入明文凭证或未经确认的 shell 覆写清空（`>` / `rm`）。',
        ],
      },
    },
    keywords: ['botstack', 'poteto', 'pstack', 'no-prose', 'brainmaxxing', 'memory-hygiene'],
    permissions: ['tools', 'requests.check', 'sessions.summary'],
    events: ['session.beforeTool', 'session.permissionRequested'],
    settings: [
      ...COMMON_SCOPE_SETTINGS,
      {
        key: 'proseBudgetBytes',
        type: 'number',
        default: 32768,
        min: 4096,
        max: 262144,
        step: 1024,
        unit: { en: 'bytes', 'zh-CN': '字节' },
        title: {
          en: 'Instruction & memory byte budget',
          'zh-CN': 'Bot 提示词与记忆字节预算',
        },
        description: {
          en: 'Default 32,768 B (32 KiB) threshold before flagging instruction bloat for ablation review.',
          'zh-CN': '默认 32,768 字节 (32 KiB)；超出后提示将机械性规则迁移至确定性护栏。',
        },
      },
      {
        key: 'guardMemoryWrites',
        type: 'boolean',
        default: true,
        title: {
          en: 'Guard SOUL.md / MEMORY.md / AGENTS.md writes',
          'zh-CN': '守护 SOUL.md / MEMORY.md / AGENTS.md 写入',
        },
        description: {
          en: 'Block raw secrets and warn on unreviewed shell truncation targeting Bot instruction files.',
          'zh-CN': '阻断向 Bot 核心设定与记忆文件写入明文密钥，并拦截未经确认的覆写清空操作。',
        },
      },
      {
        key: 'strictMode',
        type: 'boolean',
        default: false,
        title: {
          en: 'Strict deny mode on direct shell overwrites',
          'zh-CN': '严格拒绝命令行直接覆写设定文件',
        },
        description: {
          en: 'Deny shell redirections (`>` / `rm`) targeting SOUL.md, MEMORY.md, or AGENTS.md.',
          'zh-CN': '开启后直接拒绝通过 shell 重定向 (`>` / `rm`) 覆写或删除 SOUL.md、MEMORY.md、AGENTS.md。',
        },
      },
    ],
    tools: [
      {
        name: 'prose_diet_audit',
        description:
          "Audit Bot instruction or memory Markdown (SOUL.md, MEMORY.md, ROLE.md, AGENTS.md) for UTF-8 byte budget, duplicate/conflicting directives, expired rules, private paths, and mechanical rules convertible to hooks (poteto's no-prose & brainmaxxing).",
        inputSchema: {
          type: 'object',
          properties: {
            text: {
              type: 'string',
              description: 'Full Markdown text of the instruction or memory file to audit.',
            },
            name: {
              type: 'string',
              description: 'File label for line findings (e.g. MEMORY.md, SOUL.md, AGENTS.md).',
            },
            budgetBytes: {
              type: 'integer',
              minimum: 1024,
              maximum: 262144,
              description: 'Optional UTF-8 byte ceiling override (defaults to plugin setting, 32768).',
            },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
      {
        name: 'code_comment_audit',
        description:
          "Audit source code, diffs, or copy for viral workaround comments, lint/type suppressions (@ts-ignore, eslint-disable), commented-out dead code, and AI prose slop (poteto's /no-comments Comment Sicko & /unslop).",
        inputSchema: {
          type: 'object',
          properties: {
            text: {
              type: 'string',
              description: 'Source code, diff, or prose text to audit.',
            },
            name: {
              type: 'string',
              description: 'File label for line findings (e.g. src/handler.ts, PR.md).',
            },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
    ],
    provides: [
      {
        name: 'auditProse',
        description: 'Run char-code accelerated No-Prose / Brainmaxxing audit on Markdown text.',
      },
      {
        name: 'auditComments',
        description: 'Audit source or prose for workaround comments, suppressions, dead code, and AI slop.',
      },
      {
        name: 'lineage',
        description: 'Return poteto pstack & X prompt lineage metadata for this module.',
      },
    ],
    skills: {
      'no-prose-diet': [
        "4-step unstructured text audit and Bot memory hygiene without losing high-impact judgment (poteto's no-prose & brainmaxxing). 提示词清债与记忆瘦身。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `no-prose` skill, X Dec 3, 2026 4-step prose audit & `poteto/brainmaxxing` (`reflect` capture vs `meditate` pruning).\nUnstructured repo text is a liability unless it earns its tokens: (1) inventory UTF-8 bytes across AGENTS.md/SOUL.md/MEMORY.md/skills (<=32 KiB combined target); (2) delete prose that merely restates code; (3) convert enforceable `MUST/NEVER` rules into types, lints, hooks, or failing tests; (4) retain irreducible judgment exceptions pending blinded 3-arm ablation (full vs domain vs minimal). Never auto-delete judgment memories.',
      ],
      'no-comments-unslop': [
        "Weed out viral workaround comments, lint suppressions, and AI writing tells (poteto's /no-comments Comment Sicko & /unslop). 代码注释除草与去 AI 腔。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `/no-comments` (`Comment Sicko`), `/unslop`, `/technical-writing` & X Oct-Nov 2026 comment hygiene posts.\nAgents copy nearby comments and hacks like weeds. Before landing changes, run `code_comment_audit`: delete comments that restate code or excuse temporary workarounds (fix the root cause or encode a type/lint invariant instead); preserve only genuine JSDoc contracts, license headers, and external protocol/hardware quirks. Strip AI filler ("delve into", "seamless", "robust and scalable", "值得一提的是", "赋能") and write direct, concrete facts.',
      ],
    },
    runtimeBody: `
  let auditsRun = 0
  let protectedWrites = 0
  let lastStatusAt = -Infinity

  async function syncSettings() {
    const [enabled, sessionScope, proseBudgetBytes, guardMemoryWrites, strictMode] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'proseBudgetBytes'),
      kettu.call('settings.get', 'guardMemoryWrites'),
      kettu.call('settings.get', 'strictMode'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      proseBudgetBytes:
        typeof proseBudgetBytes === 'number' && proseBudgetBytes >= 1024 ? proseBudgetBytes : 32768,
      guardMemoryWrites: guardMemoryWrites !== false,
      strictMode: strictMode === true,
    }
  }

  /** @param {unknown} raw @param {number} fallback @returns {number} */
  function validBudget(raw, fallback) {
    if (raw === undefined || raw === null) return fallback
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 1024 || n > 262144) {
      throw new Error('budgetBytes must be an integer between 1024 and 262144')
    }
    return n
  }

  /**
   * @param {import('@kettuai/plugin-api').SessionInfo | undefined} session
   * @param {{ tool?: string, kind?: string, command?: string | null, paths?: string[] } | undefined} request
   * @param {boolean} countHit
   */
  async function checkProseMutation(session, request, countHit) {
    if (!request || typeof request !== 'object') return null
    const cfg = await syncSettings()
    if (!cfg.enabled || !cfg.guardMemoryWrites || !matchesSessionScope(session?.origin, cfg.sessionScope)) {
      return null
    }
    const cmd = typeof request.command === 'string' ? request.command : ''
    const paths = Array.isArray(request.paths) ? request.paths : []
    const shellHit = cmd ? inspectShellPathWrites(cmd, BOT_PROSE_FILE_RE) : null
    const touchesProsePath = paths.some((p) => BOT_PROSE_FILE_RE.test(p)) || shellHit !== null
    if (!touchesProsePath) return null

    if (cmd.length >= 14 && SECRET_LEAK_RE.test(cmd)) {
      if (countHit) protectedWrites++
      return {
        hardDeny: true,
        reason:
          '[BotStack · No-Prose Guard] Blocked writing a suspected credential into Bot instruction/memory Markdown.',
      }
    }
    if (shellHit && shellHit.kind === 'overwrite') {
      if (countHit) protectedWrites++
      return {
        hardDeny: cfg.strictMode,
        reason:
          '[BotStack · Brainmaxxing / Meditate] Destructive overwrite/removal of Bot SOUL/MEMORY/AGENTS detected. Preview diffs and preserve high-impact judgment notes before pruning.',
      }
    }
    return null
  }

  kettu.on('session.beforeTool', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const hit = await checkProseMutation(payload.session, payload.request, true)
    if (!hit) return
    const now = Date.now()
    if (now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call('status.set', 'prose-diet: audits=' + auditsRun + ' · guarded=' + protectedWrites)
    }
    return hit.hardDeny ? { deny: hit.reason } : { ask: hit.reason }
  })

  kettu.on('session.permissionRequested', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const hit = await checkProseMutation(payload.session, payload.request, false)
    if (hit && hit.hardDeny) return { deny: hit.reason }
  })

  exports.prose_diet_audit = async (
    /** @type {{ text: string, name?: string, budgetBytes?: number }} */ args,
  ) => {
    const cfg = await syncSettings()
    const now = Date.now()
    const budget = validBudget(args?.budgetBytes, cfg.proseBudgetBytes)
    const report = proseDietAudit(args?.text, args?.name || 'MEMORY.md', budget, now)
    auditsRun++
    if (auditsRun === 1 || now - lastStatusAt >= 1000) {
      lastStatusAt = now
      await kettu.call(
        'status.set',
        'prose-diet: ' + report.name + ' ' + report.bytes + 'B (score ' + report.score + ')',
      )
    }
    return report
  }

  exports.auditProse = async (
    /** @type {{ text: string, name?: string, budgetBytes?: number }} */ args,
  ) => {
    const cfg = await syncSettings()
    const budget = validBudget(args?.budgetBytes, cfg.proseBudgetBytes)
    return proseDietAudit(args?.text, args?.name || 'MEMORY.md', budget, Date.now())
  }

  exports.code_comment_audit = async (/** @type {{ text: string, name?: string }} */ args) =>
    codeCommentAudit(args?.text, args?.name || 'source.ts')

  exports.auditComments = (/** @type {{ text: string, name?: string }} */ args) =>
    codeCommentAudit(args?.text, args?.name || 'source.ts')

  exports.lineage = () => ({
    module: 'botstack-prose-diet',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['prose-diet'],
  })
`,
  },
  {
    id: 'empirical-verify',
    pluginName: 'botstack-empirical-verify',
    displayName: 'BotStack · Empirical Verify & p95 Gate',
    preset: ['recommended', 'all'],
    sections: ['lineage', 'primitives', 'verify'],
    description: 'Empirical proof & p95 gate (poteto pstack & X)',
    locales: {
      en: {
        title: 'BotStack · Empirical Verify & p95 Gate',
        description: 'Empirical proof & p95 gate (poteto pstack & X)',
      },
      'zh-CN': {
        title: 'BotStack · 实证验收与 p95 性能门禁',
        description: '基于土豆姐 poteto/pstack 与 X 提示词的实证与 p95 门禁',
      },
    },
    readme: {
      en: {
        lineage:
          "Derived from **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`Prove It Works`**, **`Explain the Number`**, **`benchmark-checklist`**, **`/statechart`**, [`poteto/verification-skill-example`](https://github.com/poteto/verification-skill-example), and her Dec 2026 X (`@poteto`) **`/empirical-research`** meta-skill.",
        highlights: [
          '`verify_empirically` enforces stage separation (`compile` -> `unit` -> `smoke` -> `integration` -> `production`), unchanged test digests, concrete probes, and a named failing negative control (`fail -> fix -> pass`).',
          '`check_benchmark` evaluates fixed-horizon paired nearest-rank `p95` benchmarks (`>=20` attempts per arm), treats `null` as failure (never `0 ms`), and rejects partial-prefix `p95` conclusions.',
          '`audit_statechart` (`/statechart`) verifies finite-state reachability, deadlocks/livelocks, and shortest counterexample traces while compiling Mermaid `stateDiagram-v2`, alongside `check_judge_family` blind-review checks.',
        ],
      },
      'zh-CN': {
        lineage:
          '源自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Prove It Works`**、**`Explain the Number`**、**`benchmark-checklist`**、**`/statechart`**、[`poteto/verification-skill-example`](https://github.com/poteto/verification-skill-example) 以及她 2026-12 在 X 上提出的 **`/empirical-research`** 决定级元技能。',
        highlights: [
          '`verify_empirically` 严格区分编译、单测、冒烟、集成与生产证据，校验测试摘要未遭篡改，并强制要求 `smoke` 及以上级别提供显式失败负对照（`fail -> fix -> pass`）。',
          '`check_benchmark` 执行固定样本量（单臂 `>=20`）最近秩 `p95` 配对基准门禁，将 `null` 记为失败而非 `0 ms`，硬性拒绝在样本未跑满时依据局部 `p95` 提前下结论。',
          '新增 `audit_statechart`（落地 `/statechart` 状态机可达性、死锁/活锁最短反例路径检查与 Mermaid `stateDiagram-v2` 编译），并配合 `check_judge_family` 保障异族盲审独立性。',
        ],
      },
    },
    keywords: ['botstack', 'poteto', 'pstack', 'verification', 'benchmark', 'p95'],
    permissions: ['tools', 'prompt.attach', 'sessions.summary'],
    events: ['session.beforeSend'],
    settings: [
      ...COMMON_SCOPE_SETTINGS,
      {
        key: 'attachVerifyChecklist',
        type: 'boolean',
        default: true,
        title: {
          en: 'Attach verification checklist on QA / benchmark / release sessions',
          'zh-CN': '在验收/压测/发版会话自动挂载实证检查单',
        },
        description: {
          en: 'Remind Bots on verification turns to include a named failing control and fixed-horizon p95.',
          'zh-CN': '在匹配到验收、基准测试或发版主题时，自动挂载紧凑的负对照与固定样本 p95 检查清单。',
        },
      },
      {
        key: 'requireNegativeControl',
        type: 'boolean',
        default: true,
        title: {
          en: 'Require failing negative control for smoke/integration/production claims',
          'zh-CN': '要求 smoke 及以上验收必须包含显式失败负对照',
        },
        description: {
          en: 'Reject verification maps above unit stage that lack a named failing control.',
          'zh-CN': '未提供 fail -> fix -> pass 失败负对照时，拒绝通过 smoke/integration/production 级别验收。',
        },
      },
    ],
    tools: [
      {
        name: 'verify_empirically',
        description:
          "Validate an empirical verification map (stages, observed probes, unchanged test digests, and failing negative control) per poteto's Prove It Works.",
        inputSchema: {
          type: 'object',
          properties: {
            mapJson: {
              type: 'string',
              description:
                'JSON array of evidence objects: [{"feature":"...","stage":"unit|smoke|integration|production","check":"npm test","result":"pass","observed":true,"negativeControl":"mutant failed with ERR_ASSERTION"}].',
            },
            claim: {
              type: 'string',
              enum: [...ALL_STAGE_INPUTS],
              description: 'Target verification stage being claimed.',
            },
          },
          required: ['mapJson'],
          additionalProperties: false,
        },
      },
      {
        name: 'check_benchmark',
        description:
          "Evaluate a fixed-horizon paired nearest-rank p95 benchmark (poteto's benchmark-checklist). Treats null as failure, blocks partial p95 decisions, and reports speedupFactor.",
        inputSchema: {
          type: 'object',
          properties: {
            baselineJson: {
              type: 'string',
              description: 'JSON array of baseline latencies in ms (use null for failed attempts).',
            },
            candidateJson: {
              type: 'string',
              description: 'JSON array of candidate latencies in ms (use null for failed attempts).',
            },
            attempts: {
              type: 'integer',
              minimum: 20,
              maximum: 10000,
              description: 'Frozen number of attempts per arm (20-10000).',
            },
            reductionPct: {
              type: 'number',
              minimum: 0,
              maximum: 99.99,
              description: 'Required p95 latency reduction percentage (99 = 100x speedup).',
            },
            mode: {
              type: 'string',
              enum: ['cold', 'warm'],
              description: 'Measurement mode (cold or warm).',
            },
          },
          required: ['baselineJson', 'candidateJson', 'attempts', 'reductionPct'],
          additionalProperties: false,
        },
      },
      {
        name: 'check_judge_family',
        description:
          'Check whether an author model and a blind reviewer/judge model belong to independent provider families.',
        inputSchema: {
          type: 'object',
          properties: {
            authorModel: {
              type: 'string',
              description: 'Model identifier that produced the artifact.',
            },
            judgeModel: {
              type: 'string',
              description: 'Model identifier grading or reviewing the artifact.',
            },
          },
          required: ['authorModel', 'judgeModel'],
          additionalProperties: false,
        },
      },
      {
        name: 'audit_statechart',
        description:
          "Model-check a finite state machine for unreachable states, deadlocks/livelocks, nondeterminism, and shortest counterexample traces, and render a Mermaid stateDiagram-v2 (poteto's /statechart).",
        inputSchema: {
          type: 'object',
          properties: {
            modelJson: {
              type: 'string',
              description:
                'JSON object: {"name":"retry-loop","initial":"Idle","terminal":["Done","Failed"],"forbiddenStates":["DoubleSend"],"transitions":[{"from":"Idle","event":"send","to":"Pending"},{"from":"Pending","event":"ack","to":"Done"}]}.',
            },
          },
          required: ['modelJson'],
          additionalProperties: false,
        },
      },
    ],
    provides: [
      {
        name: 'verifyEvidence',
        description: 'Verify an evidence row array against stage and negative-control requirements.',
      },
      {
        name: 'checkBenchmark',
        description: 'Run fixed-horizon paired nearest-rank p95 gate.',
      },
      {
        name: 'compareFamilies',
        description: 'Compare author and judge model families for blind review independence.',
      },
      {
        name: 'auditStatechart',
        description: 'Verify finite-state reachability/deadlocks and compile Mermaid stateDiagram-v2.',
      },
      {
        name: 'lineage',
        description: 'Return poteto pstack & X prompt lineage metadata for this module.',
      },
    ],
    skills: {
      'empirical-verify': [
        "Empirical verification, 7-question benchmark-checklist, negative controls, fixed-horizon p95 gates, and post-release bug duty. 实证验收与性能门禁。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `Prove It Works`, `Explain the Number`, `benchmark-checklist`, `poteto/verification-skill-example` & X `be empirical` / `bug duty`.\nSeparate compile, unit, smoke, integration, and production proof. Never invent sample counts, timings, or hashes. Include a named failing negative control (prove the check fails when the fix is mutated, then passes when restored). Answer the 7 benchmark questions (limiter, tuning, physical ceiling, error count, >=5 AB/BA alternates, end-to-end weight, eager execution); treat failed runs as `null` (never 0ms) and never decide on partial p95. Use a cross-family judge for blind review, and boot the live product after release for bug duty.',
      ],
      'empirical-research': [
        "Evaluate new ideas against design principles and project goals via controlled experiments, hillclimb loops, and /statechart models (poteto's Dec 2026 /empirical-research). 实证研究、爬山循环与状态机检验。",
        'Origin: poteto (Lauren Tan / @poteto · 土豆姐) — X Dec 28, 2026 `/empirical-research` meta-skill + pstack `hillclimb` & `/statechart`.\nTest every new proposal or architectural fork against `/design-principles` and `/project-goals` with a cheap empirical probe rather than abstract adversarial debate. For metric tuning (`hillclimb`), change one variable per hypothesis on a frozen harness: commit atomic wins and revert non-wins immediately. For concurrency, retries, or protocol state machines, model transitions with `audit_statechart` to rule out deadlocks, livelock traps, and nondeterministic races, then replay any counterexample path against real code.',
      ],
    },
    runtimeBody: `
  let verifyCalls = 0
  let benchCalls = 0

  async function syncSettings() {
    const [enabled, sessionScope, attachVerifyChecklist, requireNegativeControl] = await Promise.all([
      kettu.call('settings.get', 'enabled'),
      kettu.call('settings.get', 'sessionScope'),
      kettu.call('settings.get', 'attachVerifyChecklist'),
      kettu.call('settings.get', 'requireNegativeControl'),
    ])
    return {
      enabled: enabled !== false,
      sessionScope: sessionScope || 'bots_and_automation',
      attachVerifyChecklist: attachVerifyChecklist !== false,
      requireNegativeControl: requireNegativeControl !== false,
    }
  }

  /** @param {unknown} raw @returns {any[]} */
  function parseJsonArray(raw) {
    if (Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON array string')
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Expected a JSON array')
    return parsed
  }

  kettu.on('session.beforeSend', async (payload) => {
    if (!payload || typeof payload !== 'object') return
    const { session, text } = payload
    const cfg = await syncSettings()
    if (
      !cfg.enabled ||
      !cfg.attachVerifyChecklist ||
      !matchesSessionScope(session?.origin, cfg.sessionScope)
    ) {
      return
    }
    const probeText = (typeof text === 'string' ? text : '') + '\\n' + (session?.title || '')
    if (!VERIFY_TURN_TRIGGER_RE.test(probeText)) return
    return {
      attach: [
        {
          title: 'pstack · empirical-verify',
          text:
            '[BotStack · poteto/empirical-verify] Separate build vs runtime proof; pin probe digest; include 1 failing negative control; freeze >=20 paired samples before p95 claims (never use partial p95).',
        },
      ],
    }
  })

  exports.verify_empirically = async (
    /** @type {{ mapJson: string | unknown[], claim?: string }} */ args,
  ) => {
    const cfg = await syncSettings()
    const rows = parseJsonArray(args?.mapJson)
    const out = verifyEmpirically(rows, args?.claim, cfg.requireNegativeControl)
    verifyCalls++
    await kettu.call('status.set', 'verify: ' + verifyCalls + ' checks · last=' + out.verdict)
    return out
  }

  exports.check_benchmark = async (
    /** @type {{ baselineJson: string | (number|null)[], candidateJson: string | (number|null)[], attempts: number, reductionPct: number, mode?: 'cold' | 'warm' }} */ args,
  ) => {
    const baseline = parseJsonArray(args?.baselineJson)
    const candidate = parseJsonArray(args?.candidateJson)
    const out = checkBenchmark({
      attempts: args?.attempts,
      reductionPct: args?.reductionPct,
      mode: args?.mode || 'warm',
      baseline,
      candidate,
    })
    benchCalls++
    await kettu.call(
      'status.set',
      'bench: ' + benchCalls + ' gates · ' + out.verdict + (out.speedupFactor ? ' (' + out.speedupFactor + 'x)' : ''),
    )
    return out
  }

  /** @param {unknown} raw @returns {any} */
  function parseJsonObj(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Expected a non-empty JSON object string')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object')
    }
    return parsed
  }

  exports.check_judge_family = async (
    /** @type {{ authorModel: string, judgeModel: string }} */ args,
  ) => compareFamilies(args?.authorModel || '', args?.judgeModel || '')

  exports.audit_statechart = async (
    /** @type {{ modelJson: string | Record<string, any> }} */ args,
  ) => auditStatechart(parseJsonObj(args?.modelJson))

  exports.verifyEvidence = async (/** @type {{ rows: unknown[], claim?: string }} */ args) => {
    const cfg = await syncSettings()
    return verifyEmpirically(parseJsonArray(args?.rows), args?.claim, cfg.requireNegativeControl)
  }

  exports.checkBenchmark = async (
    /** @type {{ attempts: number, reductionPct: number, mode?: 'cold' | 'warm', baseline: (number|null)[], candidate: (number|null)[] }} */ args,
  ) => checkBenchmark(args)

  exports.compareFamilies = async (
    /** @type {{ authorModel: string, judgeModel: string }} */ args,
  ) => compareFamilies(args?.authorModel || '', args?.judgeModel || '')

  exports.auditStatechart = (/** @type {Record<string, any>} */ args) =>
    auditStatechart(parseJsonObj(args?.modelJson ?? args))

  exports.lineage = () => ({
    module: 'botstack-empirical-verify',
    ...POTETO_LINEAGE,
    pillar: POTETO_LINEAGE.pillars['empirical-verify'],
  })
`,
  },
]

export const SUITE_MODULE = {
  id: 'suite',
  pluginName: 'botstack',
  displayName: 'BotStack Suite (poteto / pstack Edition)',
  version: VERSION,
  preset: ['all'],
  sections: ['lineage'],
  description: 'All 5 headless Bot modules (poteto pstack & X)',
  locales: {
    en: {
      title: 'BotStack Suite (poteto / pstack Edition)',
      description: 'All 5 headless Bot modules (poteto pstack & X)',
    },
    'zh-CN': {
      title: 'BotStack 模块化套件（土豆姐 pstack / X 提示词版）',
      description: '基于土豆姐 poteto/pstack 与 X 提示词的五合一套件',
    },
  },
  readme: {
    en: {
      lineage:
        "All-in-one headless meta-plugin uniting all 5 BotStack for Kettu optimization modules built from **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) engineering principles & skills and her X (`@poteto`) autonomous Bot prompts (through the Dec 28, 2026 3 elemental meta-skills).",
      highlights: [
        'Pulls in `pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, and `empirical-verify` at once via Kettu native `requires` — while keeping every module independently toggleable or installable on demand.',
        '100% UI-free (`0` views/slots) and bespoke-MCP-free (`0` external servers or `process.run` bridges), delivering 20 playbooks, 10 native sandbox tools, and 10 portable skills across any user Bot, Task, or Routine.',
        'Provides `suiteStatus` and `lineage` via `plugins.call` to inspect active installed sub-modules and their poteto/pstack methodology pillars.',
      ],
    },
    'zh-CN': {
      lineage:
        '无界面五合一聚合元插件，完整汇聚基于**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 工程原则体系与 X 自治 Bot 提示词（含 2026-12-28 三大决定级元技能演进）构建的 5 个正交优化子模块。',
      highlights: [
        '利用 Kettu 原生 `requires` 一键拉起 `pstack-router`、`context-guard`、`execution-guard`、`prose-diet` 与 `empirical-verify` 5 个子插件；用户亦可只按需单独安装其中任意模块。',
        '彻底无界面（0 个 `views` / `slots`）、零专属外部 MCP（0 个外部进程桥接），内置 20 套双语路由剧本、10 个毫秒级常驻沙箱工具与 10 份便携 `SKILL.md`，即装即用优化任意 Bot。',
        '通过 `plugins.call` 暴露 `suiteStatus` 与 `lineage`，便于查询当前已激活的按需子模块清单及各模块的 `poteto/pstack` 方法论溯源。',
      ],
    },
  },
  keywords: ['botstack', 'poteto', 'pstack', 'bot-optimization', 'suite'],
  permissions: ['plugins.call'],
  requires: MODULES.map((m) => `${MARKETPLACE_PUBLISHER}/${m.pluginName}`),
  provides: [
    {
      name: 'suiteStatus',
      description:
        'Probe installed BotStack modules (Marketplace, local, or GitHub) and return active inventory.',
    },
    {
      name: 'lineage',
      description: 'Return full poteto pstack & X prompt lineage map across all 5 modules.',
    },
  ],
  skills: {},
  runtimeBody: `
  const MODULE_SPECS = [
    ['pstack-router', '${MARKETPLACE_PUBLISHER}/botstack-pstack-router', 'local:botstack-pstack-router', '${GITHUB_PREFIX}pstack-router'],
    ['context-guard', '${MARKETPLACE_PUBLISHER}/botstack-context-guard', 'local:botstack-context-guard', '${GITHUB_PREFIX}context-guard'],
    ['execution-guard', '${MARKETPLACE_PUBLISHER}/botstack-execution-guard', 'local:botstack-execution-guard', '${GITHUB_PREFIX}execution-guard'],
    ['prose-diet', '${MARKETPLACE_PUBLISHER}/botstack-prose-diet', 'local:botstack-prose-diet', '${GITHUB_PREFIX}prose-diet'],
    ['empirical-verify', '${MARKETPLACE_PUBLISHER}/botstack-empirical-verify', 'local:botstack-empirical-verify', '${GITHUB_PREFIX}empirical-verify'],
  ]

  exports.suiteStatus = async () => {
    /** @type {{ id: string, active: boolean, target: string | null }[]} */
    const modules = []
    for (let i = 0; i < MODULE_SPECS.length; i++) {
      const [id, ...candidates] = MODULE_SPECS[i]
      let target = null
      for (const candidate of candidates) {
        try {
          const info = await kettu.call('plugins.call', candidate, 'lineage', null)
          if (info) {
            target = candidate
            break
          }
        } catch {
          /* Module not installed under this identifier; optional by design. */
        }
      }
      modules.push({ id, active: target !== null, target })
    }
    const activeCount = modules.filter((m) => m.active).length
    await kettu.call('status.set', 'BotStack suite: ' + activeCount + '/5 modules active · poteto/pstack')
    return {
      origin: POTETO_LINEAGE,
      activeCount,
      totalModules: MODULE_SPECS.length,
      modules,
    }
  }

  exports.lineage = () => ({
    module: 'botstack',
    ...POTETO_LINEAGE,
  })
`,
}

export const ALL_MODULES = [...MODULES, SUITE_MODULE]
export const PRESETS = {
  minimal: ['pstack-router', 'context-guard', 'execution-guard'],
  recommended: ['pstack-router', 'context-guard', 'execution-guard', 'prose-diet', 'empirical-verify'],
  all: ALL_MODULES.map((m) => m.id),
}
