# BotStack · Empirical Verify & p95 Gate (`botstack-empirical-verify` v1.0.0)

> Empirical proof & p95 gate (poteto pstack & X)

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Derived from **poteto (Lily Scott / `@potetotes` · 土豆姐)**'s `pstack` **`Prove It Works`**, **`Explain the Number`**, **`benchmark-checklist`**, [`poteto/verification-skill-example`](https://github.com/poteto/verification-skill-example), and her X anti-hallucination verification prompts.

- **Methodology Author**: **poteto (Lily Scott / `@potetotes` · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@potetotes`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- `verify_empirically` enforces stage separation (`compile` -> `unit` -> `smoke` -> `integration` -> `production`), unchanged test digests, concrete probes, and a named failing negative control (`fail -> fix -> pass`).
- `check_benchmark` evaluates fixed-horizon paired nearest-rank `p95` benchmarks (`>=20` attempts per arm), treats `null` as failure (never `0 ms`), and rejects partial-prefix `p95` conclusions.
- `check_judge_family` verifies independent model-provider families between author and reviewer Bots to prevent same-family blind-review bias.

## Least-Privilege Surface

- **Permissions**: `tools`, `prompt.attach`, `sessions.summary`
- **Lifecycle Hooks**: `session.beforeSend`
- **Native Sandbox Tools**: `verify_empirically`, `check_benchmark`, `check_judge_family`
- **Portable Skills (`SKILL.md`)**: `empirical-verify`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`attachVerifyChecklist`** (Attach verification checklist on QA / benchmark / release sessions, default `true`): Remind Bots on verification turns to include a named failing control and fixed-horizon p95.
- **`requireNegativeControl`** (Require failing negative control for smoke/integration/production claims, default `true`): Reject verification maps above unit stage that lack a named failing control.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/empirical-verify` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
