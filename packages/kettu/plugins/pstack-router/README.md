# BotStack · pstack Router (`botstack-pstack-router` v1.1.0)

> Bot prompt router from poteto's pstack & X prompts

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Directly embodies **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles, 20 mode playbooks, full `/reframe` + `/sharpen`, `/in-your-own-words`, and `/swarm`, united with her Dec 2026 X (`@poteto`) 3 elemental meta-skills (`/design-principles`, `/project-goals`, `/empirical-research`) and `Embrace the Slop` max-entropy prototyping.

- **Methodology Author**: **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@poteto`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- Attaches surgical `<=240 B` (Lean) or `<=384 B` (Standard) execution contracts on `session.beforeSend` across 20 playbooks (including `intent-alignment`, `shift-left`, `hillclimb`, `max-entropy-prototype`, `code-archaeology`, and `formal-statechart`).
- Locks read-only scope automatically on `/in-your-own-words`, `reverse interview`, and `/how`/`/why` prompts so Bots align intent before touching files.
- Exposes 4 zero-MCP sandbox tools (`pstack_route`, 5-mode `reframe_and_sharpen`, Dec-28 `evaluate_project_goals`, and conflict-aware `coordinate_work`) plus 4 portable skills.

## Least-Privilege Surface

- **Permissions**: `prompt.attach`, `sessions.summary`, `sessions.content`, `tools`
- **Lifecycle Hooks**: `session.beforeSend`
- **Native Sandbox Tools**: `pstack_route`, `reframe_and_sharpen`, `evaluate_project_goals`, `coordinate_work`
- **Portable Skills (`SKILL.md`)**: `pstack-principles`, `project-goals`, `reframe-sharpen`, `intent-alignment`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`briefMode`** (Contract verbosity, default `"lean"`): Lean attaches <=240B and skips trivial chat; Standard attaches steps and proof (<=384B).
- **`preserveReadOnly`** (Enforce read-only & verify-only boundaries, default `true`): Suppress edit steps whenever a prompt requests read-only analysis or verification.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/pstack-router` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
