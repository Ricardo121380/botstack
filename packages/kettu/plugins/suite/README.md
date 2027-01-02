# BotStack Suite (poteto / pstack Edition) (`botstack` v1.0.0)

> All 5 headless Bot modules (poteto pstack & X)

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

All-in-one headless meta-plugin uniting all 5 BotStack for Kettu optimization modules built from **poteto (Lily Scott / `@potetotes` · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) engineering principles & skills and her X (`@potetotes`) autonomous Bot prompts.

- **Methodology Author**: **poteto (Lily Scott / `@potetotes` · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@potetotes`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- Pulls in `pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, and `empirical-verify` at once via Kettu native `requires` — while keeping every module independently toggleable or installable on demand.
- 100% UI-free (`0` views/slots) and bespoke-MCP-free (`0` external servers or `process.run` bridges), working out of the box across any user Bot, Task, or Routine.
- Provides `suiteStatus` and `lineage` via `plugins.call` to inspect active installed sub-modules and their poteto/pstack methodology pillars.

## Least-Privilege Surface

- **Permissions**: `plugins.call`
- **Required Modules (`requires`)**: `github:ricardo121380/botstack/packages/kettu/plugins/pstack-router`, `github:ricardo121380/botstack/packages/kettu/plugins/context-guard`, `github:ricardo121380/botstack/packages/kettu/plugins/execution-guard`, `github:ricardo121380/botstack/packages/kettu/plugins/prose-diet`, `github:ricardo121380/botstack/packages/kettu/plugins/empirical-verify`

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/suite` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
