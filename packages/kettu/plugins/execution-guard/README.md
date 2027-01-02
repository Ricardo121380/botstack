# BotStack · Execution & Policy Guard (`botstack-execution-guard` v1.0.0)

> Loop, secret & policy guard (poteto pstack & X)

## Origins & Lineage (`poteto` / `pstack` & X Prompts)

Implements **poteto (Lily Scott / `@potetotes` · 土豆姐)**'s `pstack` **`Encode Lessons in Structure`**, **`Attack the Premise`**, **`Boundary Discipline`**, **`Separate Before Serializing Shared State`**, and **`Test Behavior, Not Implementation`** principles alongside her X autonomous Bot execution guardrails.

- **Methodology Author**: **poteto (Lily Scott / `@potetotes` · 土豆姐)** — built from her [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 engineering principles & skills and her X (`@potetotes`) autonomous Bot prompt architecture.
- **Headless & Universal**: Zero custom UI (`views`/`slots`) and zero bespoke external MCP servers (`mcp.json`/`process.run`). Runs entirely inside the resident Kettu VM sandbox to optimize any user Bot, Task, or Routine out of the box.

## Key Capabilities

- 30-second sliding-window loop breaker using O(1) strided tool-call signatures (`toolSignature`) without false-positiving on normal ranged reads, multi-hunk edits, or search tools.
- Always hard-denies shell commands leaking raw API credentials or PEM private keys, and intercepts destructive Git/filesystem commands (`rm -rf /`, `git reset --hard`, `git push --force`).
- Protects test suites from tampering during `[verify]` / verification-only sessions and runs a single-pass pre-compiled DFA linter (`compilePolicy`) for banned models, reasoning efforts, and flags.

## Least-Privilege Surface

- **Permissions**: `requests.check`, `sessions.summary`
- **Lifecycle Hooks**: `session.created`, `session.renamed`, `session.archived`, `session.beforeTool`, `session.permissionRequested`
- **Portable Skills (`SKILL.md`)**: `poteto-execution-discipline`

## Declarative Settings

- **`enabled`** (Enable optimization, default `true`): Run this BotStack module on matching Kettu sessions.
- **`sessionScope`** (Target session scope, default `"bots_and_automation"`): Optimize Bots and automated Tasks/Routines by default, or extend to interactive sessions.
- **`loopLimit`** (Identical tool-call loop threshold (30s window), default `4`): Interrupt runaway Bots repeating the exact same tool call within 30 seconds.
- **`blockDestructive`** (Guard destructive Git & filesystem commands, default `true`): Catch rm -rf /, git reset --hard, git clean -f, and git push --force.
- **`blockSecrets`** (Block inline API keys & private keys in commands, default `true`): Deny commands exposing raw API tokens (sk-, ghp_, AKIA...) or PEM private keys.
- **`protectTests`** (Protect test files across all target sessions, default `false`): Verify-only ([verify] / 仅验证) sessions always protect tests; turn on to protect tests everywhere.
- **`bannedModels`** (Banned models (comma-separated), default `""`): Optional retired or disallowed model identifiers.
- **`bannedEfforts`** (Banned reasoning efforts (comma-separated), default `"max, ultra"`): Disallowed high-burn effort tiers for routine Bot runs.
- **`bannedRules`** (Banned phrases / directives (comma-separated), default `""`): Optional forbidden command flags or phrases.
- **`strictMode`** (Strict deny mode, default `false`): Deny policy/loop/test warnings immediately instead of asking the user.

## On-Demand Modular Installation

Install standalone via `github:ricardo121380/botstack/packages/kettu/plugins/execution-guard` or combine on demand with the other BotStack for Kettu headless modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, or `suite`). Repository: https://github.com/Ricardo121380/botstack
