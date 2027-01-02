# BotStack · Context & Ketchup Guard (`botstack-context-guard` v1.1.0)

> Bot context & handoff guard (poteto pstack & X)

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Built from **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`Guard the Context Window`**, `/ketchup`, `/bro`, `session-pickup`, and `pause-safely` workflows alongside her X (`@poteto`) single-front-desk decision brief and **`<=1,600 B` delta handoff** prompts.

- **Methodology Author**: **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@poteto`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- Tracks `session.turnEnded` peak context tokens and compaction cliffs (`>150k` dropping `<60%`), attaching one-shot `ketchup` checkpoint or delta handoff advisories at `250k` / `350k` tokens.
- Guards cross-Bot dispatches and inline CLI `--prompt`/`--body`/`--spec` payloads against exceeding the `<=1,600 B` UTF-8 delta handoff ceiling (ignoring VCS commands like `gh pr create --body`).
- Intercepts non-exempt lossless `.png` reads and high-volume image bursts (`>=5` at once or `>=6` in 10 minutes) that invalidate `>150k` prompt caches and cause 3-7x TTFT cliffs.

## Least-Privilege Surface

- **Permissions**: `sessions.summary`, `usage.read`, `prompt.attach`, `requests.check`
- **Lifecycle Hooks**: `session.turnEnded`, `session.beforeSend`, `session.beforeTool`, `session.permissionRequested`
- **Portable Skills (`SKILL.md`)**: `ketchup-handoff`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`prepareTokens`** (Checkpoint prepare threshold, default `250000`): Advise the Bot to prepare a compact checkpoint once peak context crosses this mark.
- **`handoffTokens`** (Delta handoff threshold, default `350000`): Attach a ketchup <=1,600B delta handoff prompt before context quality degrades.
- **`handoffBudgetBytes`** (Delta handoff UTF-8 ceiling, default `1600`): Maximum UTF-8 bytes for automatic Bot dispatches and inline CLI --prompt/--body/--spec payloads.
- **`mediaGuard`** (Guard lossless PNGs & image bursts, default `true`): Flag lossless review .png reads and >=5-image bursts that invalidate >150k prompt cache.
- **`strictMode`** (Strict deny mode, default `false`): Deny oversized inline dispatches and media bloat instead of asking for confirmation.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/context-guard` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
