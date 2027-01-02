// @ts-check
/// <reference types="@kettuai/plugin-api" />
// BotStack Suite (poteto / pstack Edition) (botstack v1.1.0)
// Lineage: poteto (Lauren Tan / @poteto · 土豆姐)'s pstack & X Bot prompt architecture.
// Headless Kettu Bot optimization module — zero custom UI, zero external MCP, pure sandbox ES2022.

;(function () {
  'use strict'

  const POTETO_LINEAGE = Object.freeze({
    author: 'poteto (Lauren Tan / @poteto · 土豆姐)',
    methodology:
      'pstack 24 engineering principles + Dec 2026 3 elemental meta-skills + X (@poteto) Bot prompt architecture',
    pillars: Object.freeze({
      'pstack-router':
        'cursor/plugins/pstack (24 principle leaves, 20 playbooks, full /reframe & /sharpen, /in-your-own-words, /swarm coordinate_work) + X (@poteto) Dec 2026 /design-principles & /project-goals',
      'context-guard':
        'pstack Guard the Context Window + X (@poteto) single-front-desk ketchup / bro catch-up brief, session-pickup & <=1,600B delta handoffs',
      'execution-guard':
        'pstack Encode Lessons in Structure, Boundary Discipline, Separate Before Serializing Shared State + X (@poteto) "shift left" & /correct 4-rung enforcement',
      'prose-diet':
        'pstack no-prose ablation, /no-comments (Comment Sicko), /unslop + poteto/brainmaxxing (reflect capture vs meditate pruning, 32 KiB prose budget)',
      'empirical-verify':
        'pstack Prove It Works, Explain the Number, benchmark-checklist, /statechart + X (@poteto) Dec 2026 /empirical-research & poteto/verification-skill-example',
    }),
  })


  const MODULE_SPECS = [
    ['pstack-router', 'hajimi/botstack-pstack-router', 'local:botstack-pstack-router', 'github:ricardo121380/botstack/packages/kettu/plugins/pstack-router'],
    ['context-guard', 'hajimi/botstack-context-guard', 'local:botstack-context-guard', 'github:ricardo121380/botstack/packages/kettu/plugins/context-guard'],
    ['execution-guard', 'hajimi/botstack-execution-guard', 'local:botstack-execution-guard', 'github:ricardo121380/botstack/packages/kettu/plugins/execution-guard'],
    ['prose-diet', 'hajimi/botstack-prose-diet', 'local:botstack-prose-diet', 'github:ricardo121380/botstack/packages/kettu/plugins/prose-diet'],
    ['empirical-verify', 'hajimi/botstack-empirical-verify', 'local:botstack-empirical-verify', 'github:ricardo121380/botstack/packages/kettu/plugins/empirical-verify'],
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
})()
