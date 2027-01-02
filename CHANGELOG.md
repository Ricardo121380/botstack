# Changelog

## Kettu 1.1.0 · 2027-01-02

- **Closed universal `pstack` & Dec-2026 X prompt coverage gaps (`packages/kettu`):**
  - Expanded `pstack-router` from 14 to **20 bilingual playbooks** (`intent-alignment`, `shift-left`, `formal-statechart`, `hillclimb`, `max-entropy-prototype`, `code-archaeology`) with automatic `READ-ONLY` locking on `/in-your-own-words`, `reverse interview`, `/bro`, and `/how`/`/why`/`/blast-radius`.
  - Upgraded `reframe_and_sharpen` with full `/reframe` candidate problem disambiguation, 8–10 expert lexicon terms, 2 cross-domain analogies with breakdown limits, and 5 amplification modes (`sharpen`, `delusional-100x` with 3 anti-cheating guardrails, `max-entropy` `Embrace the Slop`, `in-your-own-words`, `reverse-interview`).
  - Added Dec 28, 2026 3 elemental meta-skills coverage: `evaluate_project_goals` tool + `project-goals` skill (`/project-goals` & `/design-principles` quantified subsystem thresholds and priority ordering) and `empirical-research` skill (`/empirical-research` + `hillclimb` + `/statechart`).
  - Added sandbox `coordinate_work` tool (`/swarm` disjoint-write-set wave scheduler, `<=1,600 B` shard briefs, 3x stall breaker, cross-family judge check) in `pstack-router`, `code_comment_audit` tool + `no-comments-unslop` skill (`/no-comments` Comment Sicko & `/unslop`) in `prose-diet`, opt-in `guardSuppressions` (`@ts-ignore`/`eslint-disable`/`.skip`) in `execution-guard`, and `audit_statechart` tool (`/statechart` reachability, deadlock/livelock shortest counterexamples & Mermaid `stateDiagram-v2`) in `empirical-verify` — all with **zero UI, zero external MCP, zero permission escalation, and `>400x` (`>=100x` gated) `p95` performance**.
- **Corrected upstream author attribution:** Standardized attribution across all manifests, generated READMEs, `SKILL.md` files, and repository documentation to **poteto (Lauren Tan / `@poteto` · 土豆姐)**.

## Kettu 1.0.0 · 2027-01-02

- **Modular on-demand Kettu plugin suite (`packages/kettu/plugins/*`):** Refactored `@botstack/kettu` from a monolithic studio plugin into **5 standalone, on-demand installable headless Bot optimization plugins** (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`) plus an optional `suite` meta-plugin using Kettu native `requires`, and added `src/pack.mjs --modules=...` / `--preset=minimal|recommended|all`.
- **Removed custom UI & bespoke external MCP:** Removed the 6-page WebView Desk UI (`sh.kettu/ui/`), `host/panel.mjs`, studio-hardcoded 24-worker workflows, and bespoke 6-role external stdio MCP/Python bridges so any Kettu user can install individual modules directly onto their own Bots with zero `ROLES.json`/`STATE.json` adaptation and zero `process.run`/`bots.manage`/`automation` permissions.
- **Restored explicit `poteto` (`pstack` & X prompts) lineage:** Documented and embedded explicit attribution across all manifests (`en`/`zh-CN` locales), runtime `lineage` providers, prompt tags, and portable `SKILL.md` files to **poteto (Lauren Tan / `@poteto` · 土豆姐)**'s `pstack` 24 engineering principles, selective playbooks (`no-prose`, `reframe-and-sharpen`, `benchmark-checklist`), `brainmaxxing`, and X Bot prompt patterns (`ketchup` single-front-desk brief & `<=1,600 B` delta handoffs).
- **`>=100x` (`~400x+` measured `p95`) performance optimization:** Replaced cold per-call Python/Node subprocess execution with resident pure-ES2022 Kettu VM sandbox execution, single-pass pre-compiled policy DFAs (`compilePolicy`), zero-allocation UTF-8 byte counting, O(1) bounded-sample loop signatures (`toolSignature`), char-code pre-filtered `proseDietAudit` with MRU fast-path registers, and Map brief caching — verified by `@botstack/core`'s paired AB/BA `p95` `benchmark()` gate (`reductionPct: 99`).

## 0.8.2 · 2026-12-30

- Extended `inspectInlineDispatch` in `agent.tool.before` to inspect `orca orchestration task-create|task-update|dispatch` commands as well as `--spec`, `--spec-file`, and `--body-file` payload sizes (regular non-symlink files) against the `1,600 B` handoff budget without modifying commands.
- Added opt-in/default `mediaGuard` in `agent.tool.before` (with panel switch and `mediaWarnings` stat) to catch non-exempt lossless review `.png` reads (including `exec` `view_image` / `data:image/png`) and high-volume image bursts (`>=5` in one call or `>=6` within 10 minutes per terminal/workspace), while exempting deliverable cover/brand/library paths and `ALLOW_REVIEW_PNG=1`.
- Added `policyForBot(policy, botId)` to scope `MEMORY.md` policy conflict linting in `worker.ts` and `adoption.ts` to bots declared in `policy.bots`, eliminating false-positive conflicts on unrelated host bots while preserving full backwards compatibility when `policy.bots` is omitted.
- Bumped MCP `serverInfo.version` and plugin manifest to `0.8.2`, adding unit, worker-hook, and mutation tests (37 mutants total).

## 0.8.1 · 2026-12-28

- Extended `handoffGuard` (`1,600 B` UTF-8 ceiling, never truncating constraints) in `agent.prompt.before` to cover both `launch` (`orca agent launch` / `worktree create`) and `orchestration` prompts, while leaving human `driving` prompts untouched.
- Added linear-time inline CLI dispatch inspection (`inspectInlineDispatch`) in `agent.tool.before` to warn or block oversized inline `--prompt` / `--body` flags on `orca orchestration send|reply|handoff`, `orca agent launch`, and `orca worktree create` shell calls without mutating commands.
- Added worker telemetry (`oversizedLaunches`) alongside `oversizedHandoffs`, plus unit, worker-hook, and mutation tests (34 mutants total).

## 0.8.0 · 2026-12-27

- Converged default production topology to a strict single front desk (`coordinator` only; `publishing` and `research` fold into background specialists, with optional `policy.frontDesks` override).
- Extended background `returnNote` receipts with project/task/policyHash/decisionId/receiptId binding and wake-capable delivery modes (`reply` / `handoff`), added cross-specialist ordinary choice deduplication in `batchDecisions`, and added `routeDecisionReply` with hard refusal for batch-routing approvals.
- Added opt-in/default `handoffGuard` (`1,600 B` UTF-8 ceiling on orchestration prompts without silent truncation), plus Flow telemetry for UTF-8 handoff p50/p95 bytes, front-desk wake-up completion/stalls, receiver extra file reads, and honest precheck skip savings.
- Integrated device-local Hindsight single-project long-term memory (`src/hindsight.ts`, `src/memory-store.ts`, `src/memory-context.ts`): canonical realpath project registration, isolated per-project banks + strict tag matching, projection-checked incremental hash indexing, separate Bot proposal queue, immediate 0ms local tombstoning + remote document deletion (`pending_remote_cleanup` when offline/unsupported), and read-only `project_context` MCP tool (`<=3` snippets, `<=600` memory tokens, `<=1,200` total tokens, graceful `state_only` degradation, hard-disabled for `verification` and `evidence` blind-review profiles).
- Extended Plan with bounded `Resume project` read-only previews and Manage with preview/60s-confirm controls for memory sync, proposal approval/rejection, and immediate revocation. Full MCP now lists 14 tools; retained all existing host capabilities.
- Added automated tracked-repository privacy hygiene gate (`test/hygiene.test.mjs`), 12-scenario Hindsight integration suite with 6 negative controls, and 6 new security mutation checks (32 total).

## 0.7.0 · 2026-12-26

- Added optional front desks, specialized production kits and bilingual routing for writing, picture, sound, independent screening and release review. No existing bot is removed.
- Added revision-bound handoffs, specialist returns, front desk chat shortcuts, isolated approvals and signed frame offsets. Existing media reports can be checked locally. A missing sample, stale artifact or failed control blocks review.
- Added optional copy and release brief checks in Plan → Report and the portable CLI. The writer receives fixed limits. The coordinator can see missing proof, the responsible party and the final approval role.
- Added Flow with owner replies, observable wait times, explicit dispatch retries, workspace usage and coverage limits. A portable matched comparison keeps missing measurements unknown.
- Fixed missed slash-named MCP calls, separate linked worker attribution, stale snapshot reporting, legacy policy wording and actionable workspace errors. Bound tool inventory time inside Usage and kept the full Setup check available.
- Retained the full 13-tool catalog and existing host grants. Configuration changes still require a preview and confirmation.

## 0.6.0 · 2026-12-15

- Added canonical policy hashing, clause-level routing checks, optional automatic prompt pointers and memory freshness diagnostics.
- Added incremental compaction and worker coverage, earlier context warnings and separate installation, discovery, invocation and acknowledgement evidence.
- Added read-only episode verification, blind views, dispatch checks, checkpoint proposals and receipts. Full MCP now lists 13 tools. Review the expanded profile matrix before upgrading.
- Kept the original eight tools, manual handoff, execution mode and three host capabilities.

## 0.5.0 · 2026-12-15

- Added eight MCP profiles. Registration previews, discovery and dispatch share the same allowed tools. A new attachment in Manage starts with one verification tool. Existing full registrations still work.
- Added Setup to check local registration commands and compare skill contents without exposing paths or file contents to the panel.
- Added a local matched-chat comparison with reversed reviews, critical checks, context limits and a separate requirement for an observed call. Added offline controls for missing evidence, restricted dispatch and handoffs.
- Separated reported context from estimated input. Flag recent open chats using the latest completed turn, show missing coverage and recheck chat ownership and activity before focusing a selected chat.
- Added a five-field handoff draft with a UTF-8 byte limit. No automatic messages, session resets or new host grants.
- Added an optional minimum remaining token reserve to holdout registration. A 21-session offline replay keeps a failed call and checks both the actual budget stop and an earlier stop with a reserve.

## 0.4.0 · 2026-12-14

- Added separate token-budget and context views, including recognized tool definition reads, skill reads and calls.
- Added opt-in advisory headers, a preview and an offline JSON checker for performance, evidence and team plans.
- Added six matched cases, a cumulative between-turn budget, reversed grading, an append-only local ledger and public numerical replay.
- Kept lean advice off by default. The comparison saved 46.1% of author tokens against full tooling but failed the quality requirements. Existing grants, bot files, model choices and automation definitions stay unchanged.

## 0.3.0 · 2026-12-14

- Added Adoption with recorded skill reads, MCP calls, failures, coverage and 1, 7 or 30 day views.
- Added a fixed-horizon p95 checker, cross-condition checks and a reproducible early-rejection counterexample.
- Refined trigger descriptions and role kits. Handoffs now call out shared-file ownership, integration and rollback.
- Added explicit three-arm trials, two-order cross-family judging, local history and an offline regression replay. No repeated model jobs or changes to host capabilities.
- Measured a quality gain on the revised synthetic comparison. Companion token use exceeded the rollout budget. Expansion remains selective.

## 0.2.0 · 2026-12-14

- Added Plan with nine English and Chinese workflows, 24 selectively applied principles and explicit playbook overrides.
- Added opt-in task contracts, trace readback and scoped test protection for verification-only terminal tasks.
- Added previewed single-bot MCP attachment and removal, with collision checks and exact command readback.
- Added the read-only coordinate_work tool for isolated waves, dependencies, blocked progress and independent review.
- Extended verify_empirically with evidence stages, named failure controls, probe integrity and duplicate detection. Added a separate local proof runner.
- Retained all three host capabilities. No fleet-wide migration or model changes. Open a fresh MCP session after upgrading.

## 0.1.0 · 2026-12-14

- Native decision inbox, fleet and schedule audits, status bar and health checks.
- Six local read-only MCP tools, six opt-in skills and three owner-approved specialist offers.
- Preview-bound changes, skill rollback, model-family warnings and five lifecycle hooks.
- Blinded trial generator, portable negative controls and native panel scenarios.
