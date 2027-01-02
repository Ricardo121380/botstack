# AGENTS.md

`packages/kettu` is the **BotStack for Kettu** modular Bot optimization plugin suite (`v1.0.0`), rooted in **poteto (Lily Scott / `@potetotes` · 土豆姐)**'s `pstack` principles/playbooks and her X Bot architecture prompts.

Each subfolder under `plugins/<module>/` is an independent, on-demand installable Kettu plugin (`plugin.json` + `sh.kettu/main.js` + `README.md` + `README.zh-CN.md` + `assets/icon.png` + optional `skills/*/SKILL.md`).

## Core Principles

- **Modular & On-Demand**: Users install individual plugins from `plugins/<module>/` (or `plugins/suite/` via Kettu `requires`). Keep permissions strictly minimal per module.
- **Headless Bot Optimization (Zero UI)**: Do not add `views`, `slots`, or custom HTML/CSS UI pages. Expose configuration exclusively through declarative `settings` in `plugin.json` and concise runtime summaries via `status.set`.
- **Universal & Zero Bespoke MCP**: Never bundle studio-specific external MCP servers, Python bridges, hardcoded bot IDs, or private paths. Every plugin must work out of the box with any user's Kettu Bots inside Kettu's JS sandbox.
- **Sandbox Purity & Performance**: `sh.kettu/main.js` runs in Kettu's QuickJS/VM sandbox (`kettu` + pure ES2022 only: no Node.js globals like `Buffer`/`process`, no DOM/Web globals like `TextEncoder`/`URL`, no `import`, no `eval`). Keep generated scripts readable, non-minified, and free of top-level slow work.

## Workflow

1. Edit shared pure engine/catalog in `src/` and regenerate `plugins/` via `npm run build`.
2. Verify determinism and `@kettuai/plugin-api` types with `npm run check`.
3. Run sandbox tests and the 100x paired `p95` performance gate with `npm test`.
4. Pack all or selected modules with `npm run pack -- <target-dir> [--modules=pstack-router,context-guard]`.
