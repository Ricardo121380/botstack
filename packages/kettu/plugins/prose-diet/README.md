# BotStack · No-Prose & Memory Diet (`botstack-prose-diet` v1.1.0)

> Bot memory & no-prose audit (poteto pstack & X)

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Rooted in **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` **`no-prose`**, **`/no-comments`** (`Comment Sicko`), and **`/unslop`** skills alongside [`poteto/brainmaxxing`](https://github.com/poteto/brainmaxxing) (`reflect` capture separated from `meditate` pruning) and her Dec 2026 X (`@poteto`) 4-step unstructured-text audit prompt.

- **Methodology Author**: **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@poteto`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- Audits `SOUL.md`, `MEMORY.md`, `ROLE.md`, and `AGENTS.md` against a 32 KiB UTF-8 budget via `prose_diet_audit` (catching duplicates, `MUST` vs `NEVER` conflicts, expired rules, private paths, and mechanical rules convertible to hooks).
- Adds `code_comment_audit` (`/no-comments` + `/unslop`) to catch viral workaround/excuse comments, `@ts-ignore`/`eslint-disable` suppressions, commented-out dead code, and AI prose tells while preserving JSDoc/invariant headers.
- Never auto-deletes high-impact judgment notes (`autoDelete: false`), and guards Bot instruction files against accidental credential writes or unreviewed shell truncation (`>` / `rm`).

## Least-Privilege Surface

- **Permissions**: `tools`, `requests.check`, `sessions.summary`
- **Lifecycle Hooks**: `session.beforeTool`, `session.permissionRequested`
- **Native Sandbox Tools**: `prose_diet_audit`, `code_comment_audit`
- **Portable Skills (`SKILL.md`)**: `no-prose-diet`, `no-comments-unslop`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`proseBudgetBytes`** (Instruction & memory byte budget, default `32768`): Default 32,768 B (32 KiB) threshold before flagging instruction bloat for ablation review.
- **`guardMemoryWrites`** (Guard SOUL.md / MEMORY.md / AGENTS.md writes, default `true`): Block raw secrets and warn on unreviewed shell truncation targeting Bot instruction files.
- **`strictMode`** (Strict deny mode on direct shell overwrites, default `false`): Deny shell redirections (`>` / `rm`) targeting SOUL.md, MEMORY.md, or AGENTS.md.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/prose-diet` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
