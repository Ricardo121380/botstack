# BotStack architecture

BotStack (`v0.8.2`, with BotStack for Kettu `0.2.0`) is organized as a **3-package monorepo** separating pure domain logic from host-specific runtimes:

```mermaid
flowchart TB
  CORE["@botstack/core (packages/core · v0.8.2)\n32 pure TS modules · zero runtime deps\ncreateMcpServer · policy · episode · memory · delivery · workflow"]
  KETTU["@botstack/kettu (packages/kettu · v0.2.0)\nNative 6-page Kettu Desk UI · 4 Format-2 YAML workflows\n6 strict role MCP launchers · Python host companions · zero-patch runtime/build.mjs"]
  ORCA["@botstack/orca (packages/orca · v0.8.2)\nIndependent Orca sidebar plugin · 5 lifecycle hooks\n14-tool MCP (8 profiles) · read-only SQLite/CLI · standalone scripts/pack.mjs"]
  CORE --> KETTU
  CORE --> ORCA
```

|Package|Version|Host & runtime|Boundary|
|---|---|---|---|
|`@botstack/core` (`packages/core`)|`0.8.2`|Node.js `>=24`, pure TypeScript (`"./*": "./src/*.ts"`), zero runtime deps|Zero imports of `orca`, `@botstack/orca`, `@kettuai/plugin-api`, `node:sqlite`, or `node:child_process`, and zero host-specific wording. Enforced by `packages/core/test/purity.test.mjs`. Exposes `createMcpServer(adapter)` (12 core read-only tools) and host-parameterized policy, episode, memory, delivery, review, workflow, and evaluation modules.|
|`@botstack/kettu` (`packages/kettu`)|`0.2.0`|Kettu JS sandbox plugin (`plugin.json`, `sh.kettu/`) + standalone `runtime-0.2.0/` + Python 3.9+ host companions (`host/*.py`, `preflight.py`, `stage.py`)|Primary Kettu edition. Six-page vanilla ESM Desk UI (`inbox`, `team`, `board`, `memory`, `flow`, `plan`), four format-2 YAML workflows, 6 strict role MCP launchers (`coreProfiles` via `runtime/mcp.ts` + `createMcpServer`, `forbidInlinePolicy: true`), Hindsight management, and `bridge.py` (`flock` lock gate). `runtime/build.mjs` bundles `@botstack/core` without business-logic regex patches and asserts zero Orca/`node:sqlite`/`node:child_process` references.|
|`@botstack/orca` (`packages/orca`)|`0.8.2`|Orca `>=1.4.300` trusted-worker plugin (`orca-plugin.json`, `src/worker.ts`, `src/panel.tsx`)|Legacy/independent Orca sidebar edition. Five lifecycle hooks, 14-tool stdio MCP (`src/mcp.ts`: 12 core tools + `audit_bot_prose` & `bot_fleet_ops`), 8 profiles, read-only SQLite/CLI telemetry adapters, and zero-workspace standalone packer (`scripts/pack.mjs`).|

The sidebar/desk answers “what needs a decision?” first. Drill down into evidence in Fleet/Team, inspect schedules in Routines/Flow, and isolate all mutations behind explicit preview + confirmation gates. Neither panel performs arbitrary shell or network actions directly.

## Trust pyramid

1. **Boundary Discipline.** Workers resolve local folders by the ID inside a regular `bot.json` (Orca) or explicit `ROLES.json` bindings (Kettu). Display names are never joined to a path. Local and paired rows stay distinct. Write adapters accept a closed action vocabulary; MCP does not import them. Panels send IDs and actions through typed protocols.
2. **Encode Lessons in Structure.** No shell interpolation. SQLite opens read-only with `PRAGMA query_only=ON`. Skill and memory store writes use containment checks, private rollback/lock files (`0o700` dirs, `0o600` files), atomic temp-file replacement, and SHA-256 readback. Host capability discovery precedes calls. The default Orca launcher adds no environment variables; opt-in launch trace adds only an opaque trace ID and existing agent identifier.
3. **Prove It Works.** Native scenarios drive the UI. Real workers, Kettu desk/plugin tests, and separate stdio clients exercise boundaries. Mutation tests (37 mutants across 9 suites) require named `ERR_ASSERTION` failures, rejecting crashes as proof. See [verification](VERIFICATION.md).
4. **Guard the Context Window.** Install individual skills only on demand. Byte thresholds do not decide deletions. Feature Map checks report evidence coverage, never invent a test result. `project_context` enforces hard snippet (`<=3`) and token (`<=600` memory / `<=1,200` total) ceilings.
5. **Human Sampling.** Review a single change, observe results, turn repeated misses into probes or policy predicates. Bots never write directly to Hindsight (proposal queue only). Specialist offers retain host owner approval. No automatic publishing, model invocation, pruning, or scheduling.

## Core & Orca modules

|Component|Data and behavior|Boundary|
|---|---|---|
|Cockpit (`packages/orca/src/worker.ts`)|Joins CLI, bot homes, open items, work counts, episode blackboards, and memory summaries. The question event takes precedence over done criteria. Chat, routine workspace, and linked-file actions resolve against the snapshot.|Only reachable servers are listed. Remote prose is unknown. Bot home file links require a matching local workspace, a relative path, and containment. An orphan has no inferred worktree.|
|Gardener (`packages/core/src/core.ts`)|Normalizes lines and compares directive polarity, explicit expiry dates, repeated text, possible credentials, and private paths. `inventory` reports per-file UTF-8 sizes and backup candidates. `AGENTS.md` is a separate active-workspace audit.|Signals are lexical. Unclassified text is a candidate for review. No general deletion API. Never mutate `SOUL.md`, managed instructions, or bot metadata.|
|Routines (`packages/core/src/core.ts`)|RRULE without `on` or `once` is schedule-only. Gate and item checks are independent. Event plans use the runtime catalog and name hints. Model cost is heuristic. Source, audience, and scope require owner review.|No guessed connector subscriptions. Use `--item` at creation. Routine edits are limited to model and effort. No default provider substitution.|
|Companion (`packages/core/src/mcp-server.ts`, `packages/orca/src/mcp.ts`, `packages/kettu/runtime/mcp.ts`)|Adapter-driven read-only stdio MCP server. Core provides **12** tools (including `project_context`); Orca adds `audit_bot_prose` and `bot_fleet_ops` for **14** tools across **8** profiles (`evidence`: 2, `verification`: 4, `research`: 3, `writing`: 3, `coordination`: 8, `publishing`: 3, `planning`: 9, `full`: 14). Kettu binds strictly to the **6** `coreProfiles` (`evidence`, `verification`, `research`, `writing`, `coordination`, `publishing`) with `forbidInlinePolicy: true`. Orca's fixed single-line manifest launcher is regenerated from `packages/orca/scripts/launcher.cjs`.|One active matching package required in Orca. MCP sees pseudonymous IDs, counts, rule locations, and bounded project context—never raw item bodies or unapproved memory text. `verification` and `evidence` profiles hard-block `project_context` (`BLIND_ISOLATED`).|
|Guards (`packages/orca/src/guards.ts`)|Five Orca lifecycle callbacks (`agent.prompt.before`, `agent.launch.before`, `agent.tool.before`, `agent.tool.after`, `editor.save.before`), in-memory policy, and bounded per-terminal history. Includes `policyGuard`, `handoffGuard` (`1,600 B` UTF-8 ceiling on `launch`/`orchestration` prompts and inline CLI/task specs without truncation), `mediaGuard` (non-exempt lossless review `.png` reads and image bursts `>=5`/call or `>=6`/10min), `saveGuard`, `destructive`, `protectVerification`, `protectTests`, and loop detection (30s hash window). No tool payload logs.|Policy is best effort. Human driving prompts and autosave are outside hooks. Tool denial requires a blocking agent (e.g., Claude Code); non-blocking agents record `wouldBlock`. SSH/WSL coverage is limited by Orca.|
|Project memory (`packages/core/src/{hindsight,memory-store,memory-context}.ts`)|Device-local (`127.0.0.1` + Bearer) or `mtls` Hindsight client, per-project canonical-path banks, allowlisted source syncing (`<=32` files, 3,400-char heading-aware chunks, batch 8, credential/path sanitization), bot proposal queue, 0ms local tombstone revocation (`document|decision|proposal|project`) with remote `DELETE` cleanup, and bounded `project_context` recall with `state_only` offline fallback.|Bots never write directly to Hindsight. Symlinks, path traversal, and inconsistent `STATE.json`/`DECISIONS.md` projections fail closed. See [MEMORY.md](MEMORY.md).|
|Specialists and health (`packages/orca/src/actions.ts`, `local.ts`)|Three purpose templates use `create --offer` only. Global checks summarize agent hook states, duplicate MCP names, overlapping plugin hooks, and cleanup actions. Tool detail comes from `bot tools` on demand.|A Bot Chat is required for offers, asks, and connector details. The preview includes the offer command for this handoff. No direct creation or cleanup.|

## Lifecycle guards (`packages/orca/src/guards.ts`)

- **`handoffGuard` (default on):** Checks UTF-8 byte length against `policy.handoffBudgetBytes ?? 1600` without mutating or truncating prompt constraints.
  - In `agent.prompt.before`, checks both `launch` and `orchestration` automatic prompts (leaving human `driving` prompts untouched) and increments `oversizedHandoffs` (plus `oversizedLaunches` for launches).
  - In `agent.tool.before`, linear-time `inspectInlineDispatch` parses shell invocations of `orca orchestration send|reply|handoff|task-create|task-update|dispatch`, `orca agent launch`, and `orca worktree create`, checking inline `--prompt`, `--body`, and `--spec` values as well as regular non-symlink file sizes for `--spec-file` and `--body-file`. Warns by default; denies in `strict` mode.
- **`mediaGuard` (default on):** Inspects direct image reads (`view_image`, `read_file`, `view_file`) and shell `exec` commands containing `view_image(...)` or `data:image/*` in `agent.tool.before`:
  - Flags non-exempt lossless review `.png` reads (exempting deliverable cover/brand/library paths, `make_review_img.py`, and `ALLOW_REVIEW_PNG=1` / `ALLOW_REVIEW_MEDIA=1`).
  - Tracks per-terminal/workspace image inspection counts in a 10-minute window and flags high-volume bursts (`>=5` images in a single call or `>=6` within 10 minutes), incrementing `mediaWarnings` and warning (or denying in `strict` mode).

## Production flow

1. **Strict single front desk (`packages/core/src/delivery.ts`).** `policy.bots` maps local IDs to roles. Since `v0.8.0`, `frontDeskRoles(policy)` defaults to `coordinator` only; `publishing` and `research` map to the `specialist` background lane alongside `artist` and `audio`, while `judge` stays `independent` and `writer` stays `on-demand`. Teams may opt into additional front desks via `policy.frontDesks` (1–7 unique valid roles). The inbox folds only ongoing `working` work for background roles when a front desk exists; unknown, duplicate, and remote IDs confer no authority, and search bypasses folding.
2. **Short handoffs, decision batching & reply routing (`packages/core/src/delivery.ts`, `review.ts`).** Handoffs and `returnNote` receipts enforce a 1,600-byte UTF-8 ceiling. `returnNote` carries optional v0.8 binding/wake fields (`project`, `task`, `policyHash`, `expectedPolicyHash`, `decisionId`, `receiptId`, `deliveryMode: 'reply' | 'handoff'`, `wakeCoordinator`). `batchDecisions` groups ordinary `kind: "choice"` items by `project`, `owner`, `gate`, `revision`, and optional `task`, deduplicating cross-specialist choices by `decisionId` (or normalized question) and flagging conflicting recommendations; `kind: "approval"` items never merge. `routeDecisionReply` routes ordinary owner choices to background roles with revision/`policyHash` validation and hard-refuses `kind: "approval"`. `review.ts` validates fixed-limit copy replies (up to 32 forbidden phrases) and clearance briefs. Disk-backed handoffs bind a digest of the sanitized compact state; reviewer drafts omit the project pointer and reject recognizable source/author fields.
3. **Receipts (`packages/core/src/media.ts`, `measurements.ts`).** `media.ts` uses original frame coordinates and signed edits. `measurements.ts` consumes numeric observations from existing probes without executing project code. Screening requires evidence for every declared check, a named failing control, restored success, and an independent reviewer. Review has no approval or publication path.
4. **Observation (`packages/orca/src/operations.ts`, `packages/core/src/outcomes.ts`).** `operations.ts` aggregates local request, card, and explicit dispatch links in read-only SQLite queries, projecting UTF-8 byte lengths (`medianBytes`, `p95Bytes`, `over1600`), front-desk `wakeup` metrics, non-root `receiverReads`, and honest `precheckSavings` without returning message bodies. Links with multiple owners are excluded. `outcomes.ts` compares supplied matched pairs without inferring savings from incomplete observations.
5. **Memory review (`packages/core/src/resident.ts`).** Separates identity plus memory bytes from the overall inventory and proposes review locations for facts found verbatim in a topic (capped at 1,024 patterns or 16 Mi UTF-16 code units). It never forgets a fact automatically.

The [operator guide](DELIVERY.md) documents the file formats and limits. Only explicit confirmation controllers apply changes. No new host capability, startup model request, or background automation is required.

## Policy, continuation and replay

`packages/core/src/policy.ts` sorts policy keys recursively before SHA-256 (arrays retain order; short fingerprint = first 12 hex digits). Policy checks are lexical and return line locations and categories. `policyForBot(policy, botId)` scopes `MEMORY.md` conflict linting in `worker.ts`, `adoption.ts`, and `mcp.ts` strictly to bots declared in `policy.bots` (falling back to the full policy when `policy.bots` is omitted). `loadPolicyStrict(workspace, policyPath)` enforces absolute, workspace-contained policies for Kettu; Orca uses `loadOrcaPolicy` with fallback paths `tools/orca-bots/shared/policy.json` and `policy.json`.

Usage compares the latest sampled chat’s opaque `instructionsKey`, live SHA-256 values for `SOUL.md` and `MEMORY.md`, and policy hash with the latest validated receipt state or an optional bot-local `.botstack-ack.json` (`packages/core/src/snapshot.ts`). Conflict takes precedence over mismatch, and missing evidence cannot establish freshness.

Episode discovery (`packages/core/src/episode.ts`) stops at depth 5, 5,000 directory entries, or 32 projects, rejecting symlinks and workspace escapes. `plan/DECISIONS.md` stores append-only fenced JSON blocks marked `<!-- episode-event -->` replayed through `packages/core/src/history-replay.ts` (matching `packages/kettu/host/history.py` byte-for-byte, supporting version-1 `decisionRepair` `split` and `archiveReuse` checkpoints without altering original owner quotes—see [MEMORY.md](MEMORY.md#append-only-decisionrepair-replay)). Verification profiles always receive allowlisted blind metadata only.

## Workflow engine

Panels, hooks, and MCP servers share the same pure router. `packages/core/src/workflow.ts` holds 14 bilingual playbooks and 24 independently written principle summaries. A read-only request suppresses edit steps. Automatic contracts apply only to supported Orca terminal flows. Kettu additionally ships 4 native format-2 YAML workflows (`bs-novel.yaml` 26 steps, `bs-pixel.yaml` 13, `bs-lab.yaml` 6, `bs-manual.yaml` 5) enforcing `limits.send_back: 3` and `<=1,600 B` handoffs.

`packages/core/src/evidence.ts` distinguishes field coverage from observed evidence. The standalone proof runner (`scripts/prove.mjs`) executes a user-selected, hash-pinned Node probe outside MCP and worker processes. `packages/core/src/team.ts` builds a bounded dependency graph, blocks overlapping writers, and checks evidence per shard, integration, and final judge. See the [workflow reference](WORKFLOWS.md).

## Adoption and quality

`packages/core/src/profiles.ts` defines the single allowlist (`coreProfiles` and `toolProfiles`) driving command previews, stdio discovery, and dispatch; unlisted tools are rejected before handlers run. `packages/orca/src/readiness.ts` compares known skill files and exact local registration commands on demand (up to 3 concurrent CLI reads, 4-second budget inside Usage).

`packages/core/src/rollout.ts` scores matched observations with two reversed blind reviews. See [ROLLOUT.md](ROLLOUT.md).

`packages/orca/src/adoption.ts` isolates journal queries from hook decisions, projecting a four-stage funnel (`Installed`, `Discovered`, `Invoked` split by `production`/`synthetic`/`unclassified`, and digest-verified `Acked`) with explicit unknown/partial coverage. `packages/core/src/benchmark.ts` checks fixed-horizon p95 raw series. Independent evaluation runners (`scripts/trial.mjs`, `scripts/replay*.mjs`) run outside the host. See [ADOPTION.md](ADOPTION.md).

## Cost boundaries

`packages/core/src/handoff.ts` builds a preview from five explicit fields, rejecting missing fields, likely secrets, private paths, and notes over 1,600 UTF-8 bytes.

`packages/core/src/brief.ts` compiles a bounded additive header (`<=384 B`) from the router for advisory prompts (`plan.source === 'fallback'` can still take `lean` with label `task`; `plan.inline` stays `standard`). `packages/core/src/preflight.ts` projects benchmark, verification, delivery, review, media, and coordination functions into compact JSON for CLI/Kettu tools without an agent turn.

`packages/orca/src/adoption.ts` separates reported and estimated context in bounded root-turn metadata. `packages/orca/src/pressure.ts` follows dispatched session references and non-root records using an in-memory cursor keyed by `(source, session_id, epoch)` (at most 512 projected rows/session, 128 sessions/bot), separating explicit `compacted` / `workerCompacted`, `cliffs` (`>150k` dropping `<60%`), `boundary`, `rewind`, and `workerPrepare` / `workerHandoff` against `policy.contextThresholds`. `packages/core/src/budget.ts` and `ledger.ts` (requiring an explicit `dataDir`) keep advisory holdout receipts separate from `quality-history.ts`. See [BUDGET.md](BUDGET.md).

## Data freshness and degradation

In Orca, the worker listens for `workspace.changed` and coalesces refreshes with a 90-second backstop and 1-second shared snapshot. CLI calls have an 8 MiB cap (6.5s ordinary timeout, 20s for bot tool discovery). SQLite reads the live WAL with a short busy timeout; missing stores report unknown counts, and files over 4 MiB are marked skipped.

The heuristic prose score starts at 100, deducting 20 over budget, 10 for no local skill, 20 for failed/missing tidy summary, 30 for suspected secrets, 20 for incomplete files, and up to 10 for duplicates (clamped at 0).

In Kettu, background polling runs every minute under `flock` (`bridge.py`), caching anonymous pending counts/IDs and marking status unavailable if stale for more than 5 minutes. Prechecks lock per minute before execution and emit single-use receipts consumed by `preflight.py consume`.

## Change control

- **Orca (`packages/orca/src/actions.ts`):** Preview → one in-memory ticket for 60 seconds → explicit Confirm → recompute and compare stamp → consume once → report acknowledgment or refresh. Covers boolean guard switches, per-bot MCP attach/detach, skill sync/rollback (private backups in `<orca-data>/botstack-rollback`), `forget`, routing edits, specialist offers, and project memory operations (`memory_sync`, `memory_approve`, `memory_reject`, `memory_revoke`).
- **Kettu (`packages/kettu/`):** Desk UI locks mutations with `inert` and native `<dialog>` confirmations, acquiring inheritable `fcntl.flock` on `<memoryDir>/.writer.lock` via `bridge.py`. Policy sync (`policy_sync.py`) requires preview + digest + `--apply` with atomic backup and rollback on failure.

## Blinded trial protocol

Prepare a clean, secret-free fixture and one task. Keep the rubric and fixed probes outside it. Supply three approved instruction files in full, domain, minimal order. No live Bot files are copied automatically.

```sh
node scripts/ablate.mjs generate OUTPUT CLEAN_FIXTURE TASK FULL DOMAIN CORE
node scripts/ablate.mjs score OUTPUT COMMITMENT SCORES_JSON
```

Freeze the printed commitment before starting. Keep `private.json` and siblings inaccessible to workers. Mount **one** opaque directory per fresh isolated run. Use the same model, effort, task, and environment. The generator makes nine copies in randomized blocks (without creating an OS sandbox). Strip notes, paths, and author identifiers before a different-family judge sees each diff and artifact, reversing presentation order on a second pass. Promote a larger arm only for a median gain of at least 2 points on a 100-point scale. Output is advisory; no user model calls are made.
