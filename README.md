# BotStack

An Orca sidebar for teams of bots. Bring owner decisions to the front, hand off only the change and check the evidence behind a delivery. The panel runs locally without background model calls. Optional live evaluation uses your existing provider account.

<p><img src="docs/screenshots/dark.png" width="46%" alt="Dark BotStack decision inbox with synthetic reviews"> <img src="docs/screenshots/light.png" width="46%" alt="Light BotStack decision inbox with the same sample data"></p>

Both images are Orca-rendered sample scenarios. The installed panel reads the local host.

## Install

Use Orca 1.4.300 or newer, a current Node 24+ on PATH for stdio, and the Orca CLI. Version 0.7.0 was tested on macOS with Orca 1.4.322 and Host API 1.10. Internal journal fields can vary across Orca versions.

```sh
orca plugin install Ricardo121380/botstack
```

Review the trusted-worker grant and follow Orca's fingerprint prompt. Pin a published tag for reproducible installs. Open **BotStack** in the right sidebar, status bar or command palette. Avoid loading the development and installed copies together. Confirm host registration with `orca mcp list --json`. Check each existing bot with **Adoption → Setup** or `orca bot tools --bot NAME --json` before expecting inherited tools.

## Using a small front desk

In **Inbox**, focus on the people responsible for coordination, research and publishing. Select a name to open an existing Home chat. Background work can be folded. Every pending decision, wait and unclassified task stays in the list. Searching includes folded items. You can still inspect the entire team in **Fleet**. Configure local role IDs in the [optional role map](docs/DELIVERY.md). With no map, the inbox keeps every row.

- **Plan → Route** suggests a desk. A small wording change can stay with the coordinator. A formal draft or independent read goes to the writer. Picture and sound work can proceed separately. A reviewer sees the export and agreed criteria.
- **Plan → Delta** produces a short draft. From a local chat, **Read shared projects** can load the registered policy workspace. Open **Episode blackboards** and choose **Draft from this revision** to fill in a short form. **Report** checks the specialist reply. **Choices** groups preferences for one decision maker. Each approval stays separate.
- **Plan → Report** drafts a [reply format](docs/DELIVERY.md#check-a-reply) for fixed-length copy or a publication decision. Paste a reply to check counts, ownership and missing evidence. No model call or dispatch.
- **Plan → Timing**, **Media** and **Screening** work with supplied measurements. Missing samples, stale reports and self-review cannot authorize delivery. See [commands and fixture](docs/DELIVERY.md#check-an-export).
- **Adoption → Flow** shows owner replies, retained handoff lengths, delays, unanswered work, explicit retries and missing links. **Read runs** fetches reported automation usage by local bot and workspace. This excludes other work that lacks a cost receipt.

<p><img src="docs/screenshots/flow-dark.png" width="46%" alt="Team activity and coverage in dark mode"> <img src="docs/screenshots/flow-light.png" width="46%" alt="Team activity and coverage in light mode"></p>

Nothing here creates or retires an Orca bot, reroutes a message, changes the model or grants approval. Role kits are optional. The companion keeps its 13-tool full profile. [Run a matched evaluation](docs/DELIVERY.md#measure-a-rollout) before changing an active team.

## Workspace policy and shared state

**Fleet** shows a policy fingerprint and conflicting memory lines. **Adoption → Usage** checks installation, schema discovery, invocations and digest-verified acknowledgements separately. It counts compaction inside turns and dispatched workers even when the final token reading is low. Prepare at 250,000 tokens or 55% of the window and hand off at 350,000 or 70%, whichever comes first.

**Plan** discovers projects with `plan/STATE.json` and verifies decisions against `plan/DECISIONS.md`. Preview a continuation only after resolving stale policy or projection warnings. The preview preserves owner wording, warns to reconcile disk state after compaction and never appends events. Review full episode access before attaching tools.

Set `policyPath` or place an optional policy in `tools/orca-bots/shared/policy.json` or `policy.json` at the workspace root, in that order. An example follows.

```json
{"bannedModels":["retired-model"],"bannedEfforts":["max","ultra"],"bannedRules":["skip review"],"contextThresholds":{"prepare":250000,"prepareRatio":0.55,"handoff":350000,"handoffRatio":0.7}}
```

Without a file, the model and rule lists are empty and the effort limits above apply. `policyGuard` warns on automatic prompts by default. Strict mode denies matches. Enable `versionPointer` to prefix launch and orchestration prompts with a short policy hash. Standalone stdio uses its working directory, with optional `BOTSTACK_WORKSPACE` and `BOTSTACK_POLICY_PATH` overrides. See [data boundaries](docs/ARCHITECTURE.md).

## Tool profiles

Choose a tool profile in **Manage** and preview its exact command and data access. The initial choice exposes `verify_empirically` and `policy_check`. Existing registrations stay unchanged. **Adoption → Setup** shows matching skill files, local differences and recognized MCP commands. Switch to **Usage** to see which tools have actually run.

<p><img src="docs/screenshots/setup-dark.png" width="46%" alt="Two recognized local registrations and an unlisted bot in dark mode"> <img src="docs/screenshots/setup-light.png" width="46%" alt="The same sample setup and local skill difference in light mode"></p>

Compare fresh chats with a [matched, two-order review](docs/ROLLOUT.md). A high score without a successful call leaves a proposed MCP registration under review. **Plan → Handoff** helps prepare a short continuation note for long chats. No model jobs, bot edits or session changes run on a schedule.

## Token budgets

**Adoption → Budget** compares matched tasks, shows per-answer tokens and separates trial results from local file sizes. **Usage** distinguishes tool definitions from calls and labels context estimates. **Plan → Route** previews an optional shorter header. Check existing evidence, p95 samples or team dependencies from stdin without invoking a model. [See the budget guide](docs/BUDGET.md).

The [short-copy trials](docs/VERIFICATION.md#short-writing-tasks) found a format regression with extra guidance. The coordinator now keeps small edits inline by default. Two new synthetic comparisons preserved the blind score with fewer author tokens. One earlier timeout has no usage receipt. Measure the whole delivery before inferring savings.

In an earlier six-task experiment, lean advice used 46.1% fewer total author tokens than skills plus MCP. It scored 70/100 against 80/100 and lost ground on three tasks. The rollout gate returned **review**. Lean advice stays off by default. Token totals alone cannot establish an invoice saving. [See the measured results](docs/VERIFICATION.md).

<p><img src="docs/screenshots/budget-dark.png" width="46%" alt="Token budget showing a failed quality gate in dark mode"> <img src="docs/screenshots/budget-light.png" width="46%" alt="The same six synthetic cases in light mode"></p>

## Activity and quality

**Adoption → Usage** shows recorded skill reads, actual companion calls, failures and last use per local bot. **Quality** compares blinded trials and flags expensive or regressing changes. **Plan → p95** checks fixed-sample performance claims. **Manage → Role kit** filters skills for selective rollout. [Read the operating guide](docs/ADOPTION.md).

**Review open chats** lists conversations approaching a handoff. Each entry shows the latest completed turn's context size, source and time. **Open chat** focuses the existing conversation. BotStack never sends a handoff, closes a chat or resets its context automatically.

<p><img src="docs/screenshots/adoption-dark.png" width="46%" alt="Recorded tool activity and coverage in dark mode"> <img src="docs/screenshots/adoption-light.png" width="46%" alt="Recorded tool activity and coverage in light mode"></p>

<p><img src="docs/screenshots/quality-dark.png" width="46%" alt="An example three-arm review in dark mode"> <img src="docs/screenshots/quality-light.png" width="46%" alt="An example three-arm review in light mode"></p>

Screenshots use synthetic data. In the [measured trials](docs/VERIFICATION.md), the revised companion arm scored well on three cases but exceeded its token budget. Keep adoption selective. Run `node scripts/replay.mjs` to reproduce the scoring offline. Live trials are separately enabled, may cost money and never run from the sidebar or CI.

## Workflow planning

**Plan** routes English and Chinese goals across fourteen playbooks, checks runtime evidence and separates independent work from shared writes. [Follow the activation, proof and collaboration guide](docs/WORKFLOWS.md).

<p><img src="docs/screenshots/plan-dark.png" width="46%" alt="Workflow preview in dark mode"> <img src="docs/screenshots/plan-light.png" width="46%" alt="Workflow preview in light mode"></p>

New installations leave prompt injection and tracing off. The prompt hook covers supported automated terminal inputs. A person typing in a chat does not trigger it. Check a fresh native chat separately for actual instructions and tools. Manage can enable them without changing models. Existing agent sessions may retain a previous MCP connection. Check a fresh session for 13 tools in the full profile.

## What you can do

|Surface|Use it for|
|---|---|
|Inbox|Filter pending decisions, waits and ongoing work. Inspect the question and jump to a chat or verified link.|
|Fleet|Review local and paired agents, observed defaults, chat counts, prose costs, tidy history, on-demand MCP and recent chats. Unknown fields stay unknown.|
|Adoption|Read back local registrations and skill matches, inspect usage coverage and compare independently graded answers and token usage.|
|Plan|Preview a workflow, sharpen a goal, review a proof receipt, plan isolated worker assignments or draft a handoff.|
|Routines|Find schedules without gates or item links. Preview connector events and review high-effort inspection jobs.|
|Manage|Preview local policy changes, attach or detach a single companion, preview a skill sync or rollback, forget a reviewed fact, select a role profile, offer a specialist or inspect global health.|
|Guards|Check explicit saves, observe tools, detect repeat loops and optionally guard test files, prefix automatic prompts or attach trace IDs.|
|Companion|Route work, sharpen requests, audit evidence, measure prose and summarize the fleet over local MCP.|

```mermaid
flowchart LR
  P[Orca sidebar] <-->|typed requests| W[Trusted worker]
  H[Lifecycle hooks] --> W
  W --> S[Status bar]
  W --> R[Read-only adapters]
  M[stdio MCP] --> R
  R --> O[Orca CLI and local SQLite]
  W --> G{Confirmed preview}
  G --> A[Scoped CLI or skill sync]
```

## Start small

1. Open Inbox and Fleet. The initial budget is 32 KiB per bot. Change it under plugin settings. A warning starts a review.
2. Pick one local bot and one skill under Manage. Preview the exact change. Confirm only when ready. The technical library includes `poteto-bot-core`, `reframe-sharpen`, `empirical-verify`, `prose-diet`, `ketchup-brief` and `samwise-gardener`. Choose a [production kit](docs/DELIVERY.md#choose-a-desk) for specialized creative tasks.
3. Configure Routing profiles in settings with JSON. Replace example values with model IDs already available to the selected agent. Keys are `coordinator`, `deep`, `parallel` and `judge`. Empty settings leave models untouched.

```json
{
  "deep": {"model":"your-coding-model","effort":"high"},
  "judge": {"model":"your-independent-model","effort":"medium"}
}
```

Model-family detection uses known model names. Aliases may be unverified. Bot defaults unavailable from the CLI stay blank even when a routine exposes its own override. Connector identity, asks and specialist offers require a Bot Chat. Copy the generated offer command there if the desktop worker lacks that context. Only the owner can create the proposed bot.

## Access and privacy

|Grant or surface|Actual use|
|---|---|
|trusted-worker|Runs Node with your account's OS access. Reads Bot files, active instructions, local item, work, orchestration and session databases and Orca CLI reports. Uses explicit previews for edits, including per-bot MCP registration.|
|workspace:read|Resolve active workspace, workspace events and verified file targets.|
|workspace:write|Open workspaces and editor tabs. This grant also permits broader host actions that BotStack does not invoke.|
|settings:own|Read settings and write reviewed boolean guard changes. No secrets, history, terminal send or agent launch grant.|
|Adoption|Read local chat metadata, selected tool events and bounded context readings. A click can focus a listed open chat. The panel receives opaque references and measurements without transcripts or raw chat IDs. Local receipts contain grades, counts and hashes.|
|Flow|Reads local handoff metadata, message lengths, card events and dispatch links. On demand it queries current bot automation run history. Only counts, workspace fingerprints, local role IDs and card numbers are shown.|
|Hooks|May receive prompts, commands, tool inputs and editor text. Keeps counters and transient hashes only for tool telemetry.|
|MCP|Local process with no write tools. The host server and full profile can inspect aggregate cross-bot metadata. Coordination and publishing can inspect inbox metadata. Policy and episode access depends on profile. [Profile matrix](docs/ROLLOUT.md).|

The panel uses native controls with no network code. CLI queries may contact paired hosts through Orca. Local preview backups can contain prior skill text. Review [data boundaries and limitations](docs/ARCHITECTURE.md) before enabling writes. Blocking is limited to supported hook surfaces. Strict policy is distinct from host timeout behavior. For a reviewed local fork use `node scripts/manifest.mjs --closed` to request fail-closed host behavior, or `--open` to restore pass-through. Revalidate and review the new approval. A broken closed worker can block launches and saves.

## Companion tools

|Tool|Input and result|
|---|---|
|pstack_route|goal → tier, playbook and acceptance steps|
|reframe_and_sharpen|goal → domain vocabulary and a rewritten prompt, without execution|
|verify_empirically|map and optional claim → stage-specific gaps, negative controls, consistency verdict and seven benchmark questions|
|check_benchmark|fixed sample size, reduction and two raw series → p95, failure counts, missing observations and threshold verdict|
|coordinate_work|goal and shards → conflict-aware waves, briefs, stop decisions, evidence and independent review checks|
|bot_fleet_ops|optional author model and bot alias → pseudonymous topology, gates and judge families|
|audit_bot_prose|bot alias from fleet → byte counts and line-level recommendations|
|bot_ketchup|no arguments → status, item numbers and timestamps without private titles|
|policy_check|text or command and optional policy → hash and line-level violations|
|episode_read|projectDir and optional view → projection consistency, policy status and state. Verification always receives blind metadata.|
|dispatch_validate|prompt, optional model, effort, expectedRev, stateDigest, policyHash and projectDir or state → dispatch checks|
|checkpoint_propose|projectDir or state and optional reason → continuation. Add handoff with projectDir for a revision-bound draft|
|receipt_ack|bot alias, policyHash, episodeRev and optional projectDir or state → deterministic receipt. No persistence or approval.|

## Develop

Use a regular Git clone. Orca inspects untracked plugin files too. Keep development dependencies outside the loadable tree. The following uses the local Git metadata directory for tooling in a regular checkout.

```sh
orca plugin types . --json
mkdir -p .git/botstack-dev
cp package.json package-lock.json .git/botstack-dev/
npm ci --prefix .git/botstack-dev --ignore-scripts
.git/botstack-dev/node_modules/.bin/tsc -p .
npm test
npm run mutate
node scripts/replay.mjs
node scripts/replay-budget.mjs
node scripts/replay-scoped.mjs
node scripts/replay-delivery.mjs
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
orca plugin dev load . --json
```

Run `node scripts/media-probe.mjs` with a local FFmpeg installation for a synthetic timing check. After approval run `node scripts/smoke.mjs` on a populated fleet. It uses the declared launcher from a different directory. Regenerate the launcher after editing scripts/launcher.cjs with `node scripts/manifest.mjs`. CI uses an isolated checkout with `npm ci`, `npm run check`, portable tests and mutation controls. Host types come from Orca and are never edited or shipped.

[Research](docs/RESEARCH.md) · [Architecture and ablation](docs/ARCHITECTURE.md) · [Verification](docs/VERIFICATION.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

Independent community project. Inspired by [pstack](https://github.com/cursor/plugins/tree/main/pstack) and [Grok Bot](https://x.ai/bot).
