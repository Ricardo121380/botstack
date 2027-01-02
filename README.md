# BotStack

A local-first multi-agent orchestration, policy guardrail, project memory, and delivery-verification toolkit for teams of bots — organized as a **3-package monorepo** (`v0.8.2` core/Orca, `1.1.0` Kettu) and originally synthesized from **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)**'s [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) engineering principles and her X Bot architecture prompts.

Bring owner decisions to a single front desk, hand off only the revision-bound delta (`<=1,600 B` UTF-8), keep project memory human-gated and blind-review isolated, and verify delivery evidence without background model calls.

## Monorepo packages

| Package | Version | Role & highlights | Guide |
| --- | --- | --- | --- |
| [`@botstack/core`](packages/core/README.md) (`packages/core`) | `0.8.2` | Pure, zero-runtime-dependency TypeScript domain library (32 modules). Zero host/Orca/`node:sqlite`/`node:child_process` imports. Exports `createMcpServer` (12 core read-only tools), policy hashing/linting, episode projection & `decisionRepair` replay, Hindsight memory store/context, delivery/review checks, 14 bilingual playbooks, and evaluation gates. | [Core README](packages/core/README.md) |
| [**BotStack for Kettu**](packages/kettu/README.md) (`packages/kettu`) | `1.1.0` | **Modular, UI-free, zero-MCP Kettu Bot optimization suite.** 5 on-demand installable headless Kettu plugins (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`) + `suite` meta-plugin. 20 playbooks, 10 native sandbox tools, 10 portable skills (including Dec 28, 2026 `/design-principles`, `/project-goals`, `/empirical-research`), zero UI, zero external bespoke MCP, explicit `Lauren Tan (@poteto)` lineage, and **`>400x` (`>=100x` gated) `p95` performance speedup** inside Kettu's JS sandbox. | [Kettu README](packages/kettu/README.md) |
| [**BotStack for Orca**](packages/orca/README.md) (`packages/orca`) | `0.8.2` | **Independent Orca sidebar plugin.** Trusted-worker plugin with 5 lifecycle hooks (`handoffGuard`, `mediaGuard`, `policyGuard`, `saveGuard`, etc.), 14 read-only MCP tools across 8 profiles, local SQLite Adoption/Flow/Pressure telemetry, preview-gated Manage mutations, and a zero-workspace standalone packer (`packages/orca/scripts/pack.mjs`). | [Orca README](packages/orca/README.md) |

```mermaid
flowchart TB
  CORE["@botstack/core (packages/core · 0.8.2)\n32 pure TS modules · createMcpServer · policy · episode · memory · delivery · workflow"]
  KETTU["BotStack for Kettu (packages/kettu · 1.1.0)\n5 on-demand headless Bot optimization plugins + suite · zero UI · zero external MCP · >100x sandbox p95"]
  ORCA["BotStack for Orca (packages/orca · 0.8.2)\nOrca sidebar · 5 hooks · 14-tool MCP · SQLite telemetry · standalone pack.mjs"]
  CORE -.->|poteto/pstack domain model & p95 benchmark gate| KETTU
  CORE --> ORCA
```

## Workspace commands

Requires Node.js `>=24`.

```sh
# Typecheck @botstack/core, @botstack/orca, and @botstack/kettu build + @kettuai/plugin-api types
npm run check

# Run all portable tests (core, orca, kettu sandbox + >=100x p95 benchmark gate, and repo privacy hygiene)
npm test

# Run individual package suites
npm run test:core
npm run test:orca
npm run test:kettu

# Run all 46 mutation controls across 11 suites
npm run mutate

# Pack standalone deployment bundles (Kettu supports on-demand --modules=... or --preset=minimal|recommended|all)
npm run pack:orca -- /path/to/empty-orca-dir
npm run pack:kettu -- /path/to/empty-kettu-dir
npm run pack:kettu -- /path/to/empty-kettu-subset --modules=pstack-router,context-guard

# Orca host typecheck (with .orca/types) and stdio MCP entrypoint
npm run host
npm run mcp
```

## Documentation

| Guide | Covers |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | 3-package monorepo boundaries, trust pyramid, `createMcpServer`, `handoffGuard` & `mediaGuard`, single front desk, and change control. |
| [Project Memory](docs/MEMORY.md) | Hindsight `local` & `mtls` endpoints, per-project isolated banks, allowlisted syncing, bot proposal queue, 0ms tombstone revocation, bounded `project_context` (`<=3` snippets / `<=600` memory / `<=1,200` total tokens, `BLIND_ISOLATED`), and cross-language `decisionRepair` replay. |
| [Workflows](docs/WORKFLOWS.md) | 14 bilingual playbooks, selective activation, pinned empirical probes, multi-shard coordination, and Kettu's headless `botstack-pstack-router` sandbox routing. |
| [Delivery](docs/DELIVERY.md) | Strict single front desk (`coordinator` default + `policy.frontDesks`), 1,600 B delta handoffs & `returnNote` receipts, `batchDecisions` deduplication, `routeDecisionReply`, copy/clearance reply checks (`<=32` forbidden phrases), and export screening. |
| [Rollout & Profiles](docs/ROLLOUT.md) | 14 MCP tools across 8 Orca profiles, Kettu's 5 zero-MCP on-demand sandbox modules, upgrade/rollback, and matched fresh-chat reviews. |
| [Adoption & Telemetry](docs/ADOPTION.md) | 4-stage funnel (`Installed`/`Discovered`/`Invoked`/`Acked`), Flow UTF-8 bytes & front-desk wake-ups, `pressure.ts` cliffs/boundaries/rewinds, role kits, p95 benchmarks, and blinded trial reproduction. |
| [Token Budgets](docs/BUDGET.md) | Offline local checks, advisory `brief` header rules (`fallback` vs `plan.inline`), context counters, and 6-case holdout replay. |
| [Verification](docs/VERIFICATION.md) | v0.8.2 & Kettu 1.1.0 test counts (147 portable tests), 50 mutation controls, unified 4-job CI, and historical empirical measurements. |
| [Research](docs/RESEARCH.md) · [Changelog](CHANGELOG.md) | Design rationale and release history. |

---

## BotStack for Kettu (`1.1.0`)

[**BotStack for Kettu**](packages/kettu/README.md) is a modular, headless (UI-free), zero-external-MCP Bot optimization plugin group rooted directly in **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)**'s `pstack` principles and her X Bot prompts (through the Dec 28, 2026 3 elemental meta-skills):

- **5 On-Demand Modular Plugins + Optional `suite` Meta-Plugin** (`packages/kettu/plugins/`):
  1. **`pstack-router`** (`botstack-pstack-router`): Selective prompt routing across poteto's 24 `pstack` principles and **20 playbooks** (`<=240 B` lean contract attachment on `session.beforeSend`, automatic read-only locking on `/in-your-own-words` / `reverse interview` / `/how` / `/why`, plus 4 native sandbox tools: `pstack_route`, 5-mode `reframe_and_sharpen`, Dec-28 `evaluate_project_goals`, and conflict-aware `coordinate_work`, and 4 skills).
  2. **`context-guard`** (`botstack-context-guard`): `Guard the Context Window` & X `ketchup` / `/bro` single-front-desk brief — tracks `peakContextTokens` (`250k` prepare / `350k` handoff) and compaction cliffs (`>150k` dropping `<60%`), enforces `<=1,600 B` delta handoff budgets, and flags lossless `.png` reads & image bursts (`>=5`/call or `>=6`/10m) before `>150k` TTFT cache cliffs occur.
  3. **`execution-guard`** (`botstack-execution-guard`): `Encode Lessons in Structure` & `"shift left"` — 30-second sliding-window tool loop breaker, inline credential leak hard-blocker, destructive Git/filesystem guard, `[verify]` test-tampering guard, opt-in `guardSuppressions` (`@ts-ignore`/`eslint-disable`/`.skip`), and single-pass pre-compiled policy DFA.
  4. **`prose-diet`** (`botstack-prose-diet`): `pstack` `no-prose`, `/no-comments` (`Comment Sicko`), `/unslop` & `poteto/brainmaxxing` (`reflect` vs `meditate`) — char-code accelerated `prose_diet_audit` (`32 KiB` budget, duplicates, polarity conflicts, expired scopes, private paths, mechanical rules convertible to hooks) plus `code_comment_audit` (viral workaround comments, suppressions, dead code, and AI prose tells) and memory-write protection.
  5. **`empirical-verify`** (`botstack-empirical-verify`): `Prove It Works`, `benchmark-checklist`, `/statechart` & Dec-28 `/empirical-research` — verification-turn checklists plus microsecond sandbox tools `verify_empirically` (enforcing named failing negative controls), `check_benchmark` (fixed-horizon nearest-rank `p95`), `check_judge_family`, and `audit_statechart` (finite-state reachability, deadlock/livelock shortest counterexamples & Mermaid `stateDiagram-v2`).
- **Zero UI & Zero Bespoke External MCP**: Works out of the box with any user's Kettu Bots via Kettu's resident JS sandbox hooks, declarative `settings`, portable `skills/*/SKILL.md`, and zero `high`-risk process/bot-mutation permissions.
- **`>100x` Verified Performance (`~400x+` p95)**: Eliminates cold Python/Node subprocess bridging in favor of resident in-sandbox ES2022 execution, pre-compiled policy DFAs, char-code pre-filters, and MRU/Map caches — verified via `@botstack/core`'s paired `p95` `benchmark()` gate (`npm --prefix packages/kettu run bench`).

Follow [packages/kettu/README.md](packages/kettu/README.md) for single-module on-demand installation (`github:Ricardo121380/botstack/packages/kettu/plugins/<module>`), `--modules` / `--preset` packaging, and benchmark reproduction.

---

## BotStack for Orca (`0.8.2`, legacy / independent edition)

An Orca sidebar for teams of bots. Bring owner decisions to a single front desk, hand off only the change, and check the evidence behind a delivery. The panel runs locally without background model calls. Optional live evaluation uses your existing provider account.

<p><img src="docs/screenshots/dark.png" width="46%" alt="Dark BotStack decision inbox with synthetic reviews"> <img src="docs/screenshots/light.png" width="46%" alt="Light BotStack decision inbox with the same sample data"></p>

Both images are Orca-rendered sample scenarios. The installed panel reads the local host.

### Install (Orca)

Use Orca `>=1.4.300`, Node `>=24` on `PATH` for stdio, and the Orca CLI. For monorepo installs, pack a standalone zero-workspace bundle via `npm run pack:orca -- <empty-dir>` (see [packages/orca/README.md](packages/orca/README.md)), or install a published release tag:

```sh
orca plugin install Ricardo121380/botstack
```

Review the trusted-worker grant and follow Orca's fingerprint prompt. Pin a published tag for reproducible installs. Open **BotStack** in the right sidebar, status bar, or command palette. Avoid loading the development and installed copies together. Confirm host registration with `orca mcp list --json`, and check each existing bot with **Adoption → Setup** or `orca bot tools --bot NAME --json`.

### Using a single front desk

In **Inbox**, `coordinator` is the strict single front desk by default (`publishing` and `research` fold into background `specialist` roles alongside `artist` and `audio`, unless overridden via `policy.frontDesks`). Select a front desk to open its existing Home chat. Background `working` rows can be folded while every pending decision, wait, and unclassified task stays visible; search includes folded items. Configure local role IDs in the [optional role map](docs/DELIVERY.md).

- **Plan → Route** suggests a desk and handles small wording edits inline by default. Formal drafts go to the writer; picture and sound proceed independently; reviewers receive blind exports only.
- **Plan → Delta / Resume project** drafts a revision-bound `<=1,600 B` handoff from **Episode blackboards** or previews bounded `project_context` (`<=3` snippets, `<=1,200` tokens). **Report** validates specialist `returnNote` receipts (with project/task/`policyHash`/`decisionId`/`receiptId` binding and wake-up mode). **Choices** (`batchDecisions`) groups and deduplicates ordinary choices while keeping approvals separate; `routeDecisionReply` routes non-approval answers back to background roles.
- **Plan → Report** drafts and checks fixed-limit copy replies (up to 32 forbidden phrases) and publication clearance briefs without model calls.
- **Plan → Timing**, **Media**, and **Screening** verify supplied measurements offline. See [commands and fixture](docs/DELIVERY.md#check-an-export).
- **Adoption → Flow** tracks owner replies, handoff UTF-8 `medianBytes`/`p95Bytes`/`over1600`, front-desk wake-up completion, receiver extra reads, explicit retries, and **Read runs** automation usage with honest `precheckSavings`.

<p><img src="docs/screenshots/flow-dark.png" width="46%" alt="Team activity and coverage in dark mode"> <img src="docs/screenshots/flow-light.png" width="46%" alt="Team activity and coverage in light mode"></p>

Nothing here creates or retires an Orca bot, reroutes a message, changes the model, or grants approval. The Orca companion exposes a **14-tool** `full` profile (including `project_context`). [Run a matched evaluation](docs/DELIVERY.md#measure-a-rollout) before changing an active team.

### Workspace policy, guards & shared state

**Fleet** shows the canonical policy fingerprint and memory conflicts scoped by `policyForBot(policy, botId)` (so unrelated host bots are ignored when `policy.bots` is set). **Adoption → Usage** tracks the four-stage funnel (`Installed`, `Discovered`, `Invoked`, `Acked`) alongside `pressure.ts` signals (`compacted`, `workerCompacted`, `cliffs` >150k → <60%, `boundary`, `rewind`, and worker prepare/handoff thresholds). Prepare defaults to 250,000 tokens or 55% and handoff to 350,000 or 70% (`policy.contextThresholds`).

**Plan** discovers projects with `plan/STATE.json`, verifies `plan/DECISIONS.md` via shared `history-replay.ts` (including append-only `decisionRepair` checkpoints), and previews continuations only when consistent. **Manage** adds preview + 60-second confirm controls for Hindsight memory sync, proposal approve/reject, and 0ms local tombstone revocation ([docs/MEMORY.md](docs/MEMORY.md)).

Set `policyPath` or place an optional policy in `tools/orca-bots/shared/policy.json` or `policy.json` at the workspace root:

```json
{"bannedModels":["retired-model"],"bannedEfforts":["max","ultra"],"bannedRules":["skip review"],"handoffBudgetBytes":1600,"contextThresholds":{"prepare":250000,"prepareRatio":0.55,"handoff":350000,"handoffRatio":0.7}}
```

`policyGuard`, `handoffGuard` (`1,600 B` UTF-8 across `launch`, `orchestration`, and inline CLI/task spec payloads without truncation), and `mediaGuard` (non-exempt lossless review `.png` reads and image bursts) warn by default and deny in `strict` mode. Enable `versionPointer` to prefix automatic prompts with the 12-char policy hash.

### Tool profiles

Choose a tool profile in **Manage** and preview its exact command and data access. The initial `evidence` choice exposes `verify_empirically` and `policy_check`. **Adoption → Setup** compares matching skill files, local differences, and recognized MCP commands. See the full [8-profile / 14-tool matrix](docs/ROLLOUT.md).

<p><img src="docs/screenshots/setup-dark.png" width="46%" alt="Two recognized local registrations and an unlisted bot in dark mode"> <img src="docs/screenshots/setup-light.png" width="46%" alt="The same sample setup and local skill difference in light mode"></p>

### Token budgets, activity & workflow planning

**Adoption → Budget** compares matched tasks, separates trial results from local file sizes, and previews bounded advisory headers (`brief.ts` — see [docs/BUDGET.md](docs/BUDGET.md)). **Adoption → Usage** and **Quality** track skill reads, tool calls, open-chat pressure, and blinded trials ([docs/ADOPTION.md](docs/ADOPTION.md)). **Plan** routes English and Chinese goals across 14 playbooks and 24 principles ([docs/WORKFLOWS.md](docs/WORKFLOWS.md)).

<p><img src="docs/screenshots/budget-dark.png" width="46%" alt="Token budget showing a failed quality gate in dark mode"> <img src="docs/screenshots/budget-light.png" width="46%" alt="The same six synthetic cases in light mode"></p>

<p><img src="docs/screenshots/adoption-dark.png" width="46%" alt="Recorded tool activity and coverage in dark mode"> <img src="docs/screenshots/adoption-light.png" width="46%" alt="Recorded tool activity and coverage in light mode"></p>

<p><img src="docs/screenshots/quality-dark.png" width="46%" alt="An example three-arm review in dark mode"> <img src="docs/screenshots/quality-light.png" width="46%" alt="An example three-arm review in light mode"></p>

<p><img src="docs/screenshots/plan-dark.png" width="46%" alt="Workflow preview in dark mode"> <img src="docs/screenshots/plan-light.png" width="46%" alt="Workflow preview in light mode"></p>

Screenshots use synthetic data. Run `node scripts/replay.mjs` and `node scripts/replay-budget.mjs` to reproduce historical scoring offline. Live trials are separately enabled, may cost money, and never run from the sidebar or CI.

### Orca surfaces & access

| Surface | Use it for |
| --- | --- |
| Inbox | Filter pending decisions, waits, and ongoing work around a single front desk. Inspect questions and jump to chats or verified links. |
| Fleet | Review local and paired agents, prose costs, policy fingerprint, scoped memory conflicts, on-demand MCP, and recent chats. |
| Adoption | Setup readback, 4-stage Usage funnel, Flow handoff/wake-up telemetry, Budget holdouts, and Quality trials. |
| Plan | Route goals across 14 playbooks, inspect episode blackboards, resume bounded project context, verify proof receipts, plan shard waves, or draft handoffs/reports. |
| Routines | Audit ungated schedules, missing item links, connector event plans, and high-effort inspection jobs. |
| Manage | Preview + 60s confirm for guard switches, per-bot MCP attach/detach, skill sync/rollback, `forget`, Hindsight memory sync/proposals/revocation, role profiles, specialist offers, and health. |
| Guards | 5 lifecycle hooks (`policyGuard`, `handoffGuard`, `mediaGuard`, `saveGuard`, `destructive`, `protectVerification`, `protectTests`, `loopLimit`, opt-in `contract`/`leanAdvice`/`launchTrace`/`versionPointer`). |
| Companion | 14 read-only stdio MCP tools (12 core + 2 Orca fleet/prose tools). |

```mermaid
flowchart LR
  P[Orca sidebar] <-->|typed requests| W[Trusted worker]
  H[5 Lifecycle hooks] --> W
  W --> S[Status bar]
  W --> R[Read-only adapters]
  M[stdio MCP · 14 tools] --> R
  R --> O[Orca CLI, SQLite & Hindsight]
  W --> G{Confirmed preview · 60s}
  G --> A[Scoped CLI, skill sync or memory op]
```

| Grant or surface | Actual use |
| --- | --- |
| `trusted-worker` | Runs Node with your account's OS access. Reads Bot files, active instructions, read-only local SQLite stores, Hindsight config, and Orca CLI reports. Uses explicit 60-second previews for edits. |
| `workspace:read` | Resolve active workspace, workspace events, and verified file targets. |
| `workspace:write` | Open workspaces and editor tabs. |
| `settings:own` | Read settings and write reviewed boolean guard changes. No secrets, history, terminal send, or agent launch grant. |
| Hooks & MCP | Hooks keep counters and transient hashes only (no payload logs). MCP is read-only; `verification`/`evidence` hard-block `project_context` (`BLIND_ISOLATED`). |

For a reviewed local Orca fork, use `node packages/orca/scripts/manifest.mjs --closed` to request fail-closed host hook behavior, or `--open` to restore pass-through.

### Companion MCP tools (14)

| Tool | Scope | Input and result |
| --- | --- | --- |
| `pstack_route` | Core | `goal` → tier, playbook (14 bilingual), and acceptance steps |
| `reframe_and_sharpen` | Core | `goal` → domain vocabulary and rewritten prompt, without execution |
| `verify_empirically` | Core | `map` and optional `claim` → stage-specific gaps, negative controls, consistency verdict, and benchmark questions |
| `check_benchmark` | Core | fixed sample size, reduction, and two raw series → p95, failure counts, missing observations, and threshold verdict |
| `coordinate_work` | Core | `goal` and `shards` → conflict-aware waves, briefs, stop decisions, evidence, and independent review checks |
| `bot_ketchup` | Core | no arguments → status, item numbers, and timestamps without private titles |
| `policy_check` | Core | `text` or `command` and optional `policy` → hash and line-level violations |
| `episode_read` | Core | `projectDir` and optional `view` → projection consistency (`history-replay`), policy status, and state (`verification`/`evidence` forced blind) |
| `dispatch_validate` | Core | `prompt`, optional `model`, `effort`, `expectedRev`, `stateDigest`, `policyHash`, and `projectDir`/`state` → dispatch checks |
| `checkpoint_propose` | Core | `projectDir`/`state` and optional `reason` or `handoff` → continuation or revision-bound `<=1,600 B` delta draft |
| `receipt_ack` | Core | `bot`, `policyHash`, `episodeRev`, and optional `projectDir`/`state` → deterministic receipt (no persistence or approval) |
| `project_context` | Core | `projectDir`, `intent` (`resume`/`lookup`), optional `query` → live compact state + `<=3` confirmed Hindsight snippets (`<=600` memory / `<=1,200` total tokens, `state_only` offline fallback, hard-blocked for `verification`/`evidence`) |
| `audit_bot_prose` | Orca | bot alias from fleet → byte counts, scoped `policyForBot` conflicts, and line-level recommendations |
| `bot_fleet_ops` | Orca | optional `author` and `bot` alias → pseudonymous topology, gates, and judge families |

### Local development & verification

```sh
npm ci --ignore-scripts
npm run check
node packages/orca/scripts/manifest.mjs --check
npm test
npm run mutate
node packages/orca/scripts/smoke.mjs
node scripts/replay.mjs
node scripts/replay-budget.mjs
node scripts/replay-scoped.mjs
node scripts/replay-delivery.mjs
```

Run `node scripts/media-probe.mjs` with FFmpeg for the synthetic timing fixture. Regenerate the inline Orca MCP launcher after editing `packages/orca/scripts/launcher.cjs` with `node packages/orca/scripts/manifest.mjs`. Unified GitHub Actions CI runs four jobs (`core`, `orca`, `kettu`, `hygiene`).

[Architecture](docs/ARCHITECTURE.md) · [Project Memory](docs/MEMORY.md) · [Verification](docs/VERIFICATION.md) · [Research](docs/RESEARCH.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

Independent community project. Originally built from **poteto (Lauren Tan / [`@poteto`](https://x.com/poteto) · 土豆姐)**'s [pstack](https://github.com/cursor/plugins/tree/main/pstack) ([brainmaxxing](https://github.com/poteto/brainmaxxing), [noodle](https://github.com/poteto/noodle), [verification-skill-example](https://github.com/poteto/verification-skill-example), [how](https://github.com/poteto/how)) and her Bot engineering prompts on X, alongside [Grok Bot](https://x.ai/bot) operational patterns.
