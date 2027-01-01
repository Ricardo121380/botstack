# `@botstack/core`

Pure, host-independent TypeScript domain library for BotStack (`v0.8.2`), shared by both [`@botstack/kettu`](../kettu/README.md) and [`@botstack/orca`](../orca/README.md).

## Purity boundary

`@botstack/core` runs on Node.js `>=24` with **zero runtime dependencies** and **zero host coupling**:

- No imports from `orca`, `@botstack/orca`, `@kettuai/plugin-api`, `node:sqlite`, or `node:child_process`.
- No host-specific paths, wording, or CLI commands in any of the 32 modules under `src/`.
- Enforced automatically by `packages/core/test/purity.test.mjs`.

Host runtimes supply environment resolution, policy fallbacks, inbox snapshots, and host-specific extra tools through `createMcpServer(adapter)` and explicit path/option parameters.

## Exports

`package.json` exposes each module directly via `"./*": "./src/*.ts"`:

| Area | Modules | Purpose |
| --- | --- | --- |
| MCP & profiles | `mcp-server.ts`, `profiles.ts`, `schemas.ts` | Adapter-driven stdio MCP server factory (`createMcpServer`, 12 core read-only tools), `coreProfiles` (6 strict role profiles), `toolProfiles` (8 profiles), and `resolveProfile` / `serverProfile`. |
| Policy & episodes | `policy.ts`, `episode.ts`, `checkpoint.ts`, `history-replay.ts`, `snapshot.ts`, `fs.ts` | Canonical SHA-256 policy hashing, lexical policy linting, `policyForBot` scoping, `STATE.json`/`DECISIONS.md` projection checks, blind views, append-only `decisionRepair` replay (`split` & `archiveReuse`), and regular-file/containment helpers. |
| Project memory | `hindsight.ts`, `memory-store.ts`, `memory-context.ts` | Loopback HTTP + Bearer and mTLS Hindsight client, per-project isolated banks, allowlisted incremental chunking/sync, bot proposal queue, 0ms local tombstone revocation, and bounded `project_context` retrieval (`<=3` snippets, `<=600` memory tokens, `<=1,200` total tokens, hard `BLIND_ISOLATED` guard). |
| Delivery & review | `delivery.ts`, `review.ts`, `media.ts`, `measurements.ts`, `handoff.ts`, `resident.ts` | Strict single front-desk directory (`coordinator` default + `policy.frontDesks`), 1,600 B delta handoffs & `returnNote` receipts, `batchDecisions` deduplication, `routeDecisionReply`, fixed-limit copy/clearance reply checks (`<=32` forbidden phrases), signed retiming, and export screening. |
| Workflow & team | `core.ts`, `workflow.ts`, `evidence.ts`, `team.ts`, `library.ts`, `preflight.ts`, `brief.ts` | 14 bilingual playbooks, 24 principles, prose/routine audits, empirical evidence verification, conflict-aware shard coordination, bundled skill library (12 skills / 13 role kits), offline CLI preflight, and bounded `brief` headers. |
| Evaluation & gates | `benchmark.ts`, `budget.ts`, `ledger.ts`, `outcomes.ts`, `quality.ts`, `quality-history.ts`, `rollout.ts` | Fixed-horizon p95 benchmark checks, matched-chat rollout & budget gates, append-only numerical ledgers (explicit `dataDir`), and blinded cross-family trial scoring. |

## Commands

Run from the repository root or inside `packages/core`:

```sh
# Typecheck @botstack/core (strict NodeNext)
npm run check -w @botstack/core

# Run core unit, decoupling, delivery, and purity tests
npm run test:core
```

See the repository [architecture](../../docs/ARCHITECTURE.md) and [project memory](../../docs/MEMORY.md) docs for system-wide contracts.
