# `@botstack/orca`

BotStack for Orca (`v0.8.2`) — the independent Orca sidebar plugin, lifecycle guard worker, local SQLite telemetry adapter, and 14-tool MCP companion built on [`@botstack/core`](../core/README.md).

> For Kettu workspaces, see [`packages/kettu/README.md`](../kettu/README.md).

## Requirements

- Orca `>=1.4.300` (trusted-worker plugin API v1)
- Node.js `>=24` on `PATH` for stdio MCP and local checks
- `orca` CLI available locally (`ORCA_CLI_COMMAND` override supported)

## Manifest, capabilities & hooks

Declared in [`orca-plugin.json`](orca-plugin.json) (`id: "botstack"`, `version: "0.8.2"`, `main: "src/worker.ts"`, panel `src/panel.tsx`):

- **Capabilities (3):** `workspace:read`, `workspace:write`, `settings:own` (no background model calls or silent fleet edits; mutations use preview + 60-second single-use confirmation tickets in `src/actions.ts`).
- **Lifecycle hooks (5):** `agent.prompt.before`, `agent.launch.before`, `agent.tool.before`, `agent.tool.after`, `editor.save.before` (default `onError: "pass"`; opt-in fail-closed manifest toggle via `node packages/orca/scripts/manifest.mjs --closed` / `--open`).
- **Guards (`src/guards.ts`):**
  - `policyGuard`: lexical check on automatic `launch` / `orchestration` prompts against workspace `policy.json`.
  - `handoffGuard` (default on): warns (or denies in `strict` mode) on `launch` / `orchestration` prompts and inline CLI dispatches (`orca orchestration send|reply|handoff|task-create|task-update|dispatch`, `orca agent launch`, `orca worktree create` via `--prompt`, `--body`, `--spec`, `--spec-file`, `--body-file`) over `1,600 B` UTF-8 without mutating or truncating text.
  - `mediaGuard` (default on): warns (or denies in `strict` mode) on non-exempt lossless review `.png` reads (including `exec` `view_image` / `data:image/png`) and image bursts (`>=5` in one call or `>=6` within 10 minutes per terminal/workspace), exempting deliverable cover/brand/library paths and `ALLOW_REVIEW_PNG=1`.
  - `saveGuard`, `destructive`, `protectVerification`, `protectTests`, `loopLimit`, and opt-in `contract`, `leanAdvice`, `launchTrace`, `versionPointer`.
- **MCP server (`src/mcp.ts`):** Wires `@botstack/core/mcp-server` (`12` core read-only tools) plus `2` Orca-specific fleet/prose tools (`audit_bot_prose`, `bot_fleet_ops`) = **14 tools** across **8 profiles** (`evidence`, `verification`, `research`, `writing`, `coordination`, `publishing`, `planning`, `full`). The manifest inline launcher is generated from `scripts/launcher.cjs`.
- **Host adapters (`src/host.ts`, `src/local.ts`, `src/adoption.ts`, `src/operations.ts`, `src/pressure.ts`, `src/readiness.ts`):** Read-only `node:sqlite` (`PRAGMA query_only=ON`) projections over local Orca stores plus bounded `orca` CLI queries.

## Standalone packing

In the monorepo, `@botstack/orca` imports `@botstack/core/*` via npm workspaces. Because Orca loads plugins as self-contained directories without workspace symlinks, `scripts/pack.mjs` builds a **zero-workspace-dependency** standalone plugin bundle:

```sh
# From repository root
npm run pack:orca -- /path/to/empty-output-dir
```

`pack.mjs` copies `orca-plugin.json`, `icon.png`, and the 17 runtime/UI files from `src/` (excluding `*.test.*` and `*.check.ts`), bundles the 29 transitive `@botstack/core` modules into `src/core/`, rewrites `@botstack/core/<mod>` specifiers to `./core/<mod>.ts`, emits a minimal `package.json`, and fails closed if any `@botstack/*` specifier remains.

## Commands

Run from the repository root (or inside `packages/orca` without the `-w` flag):

```sh
# Portable TypeScript check (no host types required)
npm run check -w @botstack/orca

# Host TypeScript check (requires generated .orca/types)
npm run host

# Verify inline MCP launcher matches scripts/launcher.cjs
npm run manifest:check -w @botstack/orca

# Regenerate inline MCP launcher after editing scripts/launcher.cjs
node packages/orca/scripts/manifest.mjs

# Run Orca unit, worker-hook, memory integration, and standalone pack tests
npm run test:orca

# Run stdio MCP smoke test (live Orca if running, else packed standalone fixture)
npm run smoke -w @botstack/orca

# Start stdio MCP server directly (defaults to full profile; supports --profile=<name>)
npm run mcp
```

For Orca host development (`orca plugin types`, `validate`, `test`, `check`, `inspect`, `dev load`), load either a packed standalone directory or a clean checkout with dev tooling outside the loadable tree. See [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), [docs/DELIVERY.md](../../docs/DELIVERY.md), [docs/ROLLOUT.md](../../docs/ROLLOUT.md), and [docs/MEMORY.md](../../docs/MEMORY.md).
