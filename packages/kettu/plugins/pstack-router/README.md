# BotStack · pstack Router (`botstack-pstack-router` v1.0.0)

> Bot prompt router from poteto's pstack & X prompts

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Directly embodies **poteto (Lily Scott / `@potetotes` · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principle leaves (*Never broadcast the whole library*), 14 mode playbooks, and `reframe-and-sharpen` skill, combined with her X (`@potetotes`) autonomous Bot routing prompts.

- **Methodology Author**: **poteto (Lily Scott / `@potetotes` · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@potetotes`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- Attaches surgical `<=240 B` (Lean) or `<=384 B` (Standard) execution contracts per `session.beforeSend` turn instead of broadcasting a bloated global rulebook.
- Automatically skips trivial conversational filler in Lean mode and strictly locks read-only / verify-only boundaries whenever a prompt forbids file mutations.
- Exposes zero-MCP native sandbox tools (`pstack_route`, `reframe_and_sharpen`) and portable skills (`pstack-principles`, `reframe-sharpen`) for any user Bot.

## Least-Privilege Surface

- **Permissions**: `prompt.attach`, `sessions.summary`, `sessions.content`, `tools`
- **Lifecycle Hooks**: `session.beforeSend`
- **Native Sandbox Tools**: `pstack_route`, `reframe_and_sharpen`
- **Portable Skills (`SKILL.md`)**: `pstack-principles`, `reframe-sharpen`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`briefMode`** (Contract verbosity, default `"lean"`): Lean attaches <=240B and skips trivial chat; Standard attaches steps and proof (<=384B).
- **`preserveReadOnly`** (Enforce read-only & verify-only boundaries, default `true`): Suppress edit steps whenever a prompt requests read-only analysis or verification.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/pstack-router` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
