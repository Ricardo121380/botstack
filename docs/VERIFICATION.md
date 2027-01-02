# Verification · v0.8.2 (Kettu 1.1.0)

[measured] Three-package monorepo (`@botstack/core` `0.8.2`, `@botstack/orca` `0.8.2`, `@botstack/kettu` `1.1.0`) verified on Node 24+. These checks verify the pure core library, Orca plugin & standalone pack, Kettu modular headless Bot optimization suite & `>=100x` paired `p95` performance gate, Hindsight project memory integration, mutation controls, and tracked-file privacy hygiene. Installation never applies a role map, edits a bot, or establishes a team-wide productivity gain.

|Boundary|Observation|How to repeat|
|---|---|---|
|Core (`@botstack/core`)|Strict `tsc -p packages/core/tsconfig.json` passes. **28** portable tests pass across `core-decoupling`, `delivery`, and `purity` (enforcing zero `orca`/`@botstack/orca`/`node:sqlite`/`node:child_process` imports and zero Orca wording across all 32 modules). All 4 offline numerical/delivery replays pass.|`npm run check -w @botstack/core`, `npm run test:core`, `node scripts/replay.mjs && node scripts/replay-budget.mjs && node scripts/replay-scoped.mjs && node scripts/replay-delivery.mjs`|
|Orca (`@botstack/orca`)|Portable (`tsconfig.ci.json`) and host (`tsconfig.json`) TypeScript checks pass; inline MCP launcher matches `packages/orca/scripts/launcher.cjs`. **90** portable tests pass across 11 suites (including single front desk, `handoffGuard` launch/orchestration/inline/file-spec checks, `mediaGuard`, `policyForBot`, 12-scenario Hindsight memory integration with 6 negative controls, and standalone pack verification). Standalone `pack.mjs` bundles 17 Orca + 29 core files with zero `@botstack/*` specifiers remaining; stdio `smoke.mjs` verifies version `0.8.2` and **14** tools.|`npm run check -w @botstack/orca`, `npm run host`, `node packages/orca/scripts/manifest.mjs --check`, `npm run test:orca`, `node packages/orca/scripts/smoke.mjs`, `npm run pack:orca -- <empty-dir>`|
|Kettu (`@botstack/kettu` `1.1.0`)|Deterministic `build:check` (enforcing zero UI, zero external MCP, zero Node/Web globals, zero regex lookbehinds, Kettu `<=60`-column listing text widths, step-aligned `number` settings, `256x256` `assets/icon.png`, and bilingual `README.md`/`README.zh-CN.md`) + strict `@kettuai/plugin-api` `tsc -p jsconfig.json` pass across all **6** modular plugins (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`, `suite`). **28** Node tests (`test/modular-suite.test.mjs` 9, `test/edge-cases.test.mjs` 18 including full `fallbackLoadPlugin` CI harness parity, `test/benchmark.test.mjs` 1) verify zero-UI/zero-external-MCP boundaries, `Lauren Tan (@poteto)` `pstack` & Dec-2026 X attribution, 20 playbooks, 10 sandbox tools, 10 skills, Kettu `marketplace_check` manifest/icon/README invariants, on-demand `--modules`/`--preset` packing, `[verify]` shell test execution vs tampering, `@botstack/core` policy parity, and uncached paired AB/BA `p95` speedup **`>400x`** (`reductionPct: 99` `threshold-met` via `@botstack/core` `benchmark()`).|`npm --prefix packages/kettu run check`, `npm run test:kettu`, `npm --prefix packages/kettu run bench`, `npm run pack:kettu -- <empty-dir> --modules=pstack-router,context-guard`|
|Mutation controls|**50** isolated mutants across **11** suites (`packages/core/test/delivery.test.mjs`, `packages/orca/test/{core,adoption,budget,memory,roles,workflow,v08-single-front-desk,v08-memory-integration}.test.mjs`, `packages/kettu/test/{modular-suite,edge-cases}.test.mjs`) each produce `0 → 1 → 0` with named `ERR_ASSERTION` failures, covering delivery/review invariants, blind isolation (`BLIND_ISOLATED`), 0ms tombstones, cross-project boundaries, snippet caps, `handoffGuard` (prompts + inline CLI + task specs), `mediaGuard`, `policyForBot`, and Kettu sandbox secret/destructive/policy/dispatch/benchmark/escape/manifest/loop-specificity/prose/project-goals/swarm/comments/statechart gates.|`npm run mutate`|
|Privacy hygiene|**1** automated repository gate (`test/hygiene.test.mjs`) scans all tracked and untracked non-ignored non-image files (including `packages/kettu/`) and asserts zero personal home paths, external volume paths, Tailscale IPs, private key headers, or private studio names.|`node --test test/hygiene.test.mjs` (included in `npm test`, **147** total portable Node tests)|
|Unified CI|`.github/workflows/ci.yml` runs **4** independent jobs on Ubuntu + Node 24: `core` (typecheck, core tests, 4 replays), `orca` (typecheck, manifest check, orca tests, `smoke.mjs`, standalone `pack:orca`, 46-mutant `mutate`), `kettu` (`build:check`, VM sandbox + `>=100x` `p95` benchmark tests, full & on-demand subset `pack:kettu`, plus `jsconfig` tsc when `@kettuai/plugin-api` is available), and `hygiene`.|Inspect [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)|

## Historical verification · v0.7.0

[measured] Local candidate on macOS with Orca 1.4.322, Host API 1.10 and Node 25.9.0. These checks cover the plugin and the behavior of isolated fixtures. Installation does not apply a role map, edit a bot or establish a team-wide productivity gain.

|Boundary|Observation|How to repeat|
|---|---|---|
|Worker and UI|The native test runner passed 119 tests. Both TypeScript configurations passed. Orca rendered 13 panel scenarios. Dark and light screenshots cover seven synthetic scenes at 390 px and four at 310 px.|Run the commands in the [Orca package guide](../packages/orca/README.md) and select a scenario in the [panel checks](../packages/orca/src/panel.check.ts).|
|Offline controls|91 portable tests passed. Each of 26 mutations changed a passing assertion to a named failure and passed again after restoration.|Run `npm test`, `npm run mutate` and `node scripts/replay-delivery.mjs`.|
|Host|The live worker returned a roster, role directory, read-only activity and revision-bound drafts. Invalid IDs and changed revisions failed. The hook harness preserved manual input, denied protected edits and received a workspace event.|Use the [workflow checks](WORKFLOWS.md) in a development workspace. A hook simulation cannot prove injection into a native Bot Chat.|
|Companion|Four independent stdio sessions covered 41 requests. Full, coordination, verification and writing profiles listed 13, 7, 4 and 2 tools (expanded to 14, 8, 4 and 3 in `v0.8.0` with `project_context`). The verification view omitted the full state. A restricted call and a stale state did not yield a valid dispatch.|Use `node packages/orca/scripts/smoke.mjs` for the portable subset and [profile checks](ROLLOUT.md) for a configured workspace.|
|Media|On a 750-frame fixture the measured offsets were 0, 0, 0 frames. Replacing the corrected track with the original gave 0, −8, −5. Restoration returned 0, 0, 0. The receipt allowed review and kept approval false.|Run `node scripts/media-probe.mjs` with FFmpeg. The [measurement checks](DELIVERY.md#check-an-export) also reject empty samples and changed artifacts.|

[measured] A slow inventory initially delayed a seven-day usage request to 23.94 seconds. The new four-second budget only applies to tool discovery inside Usage. With seven synthetic entries and three concurrent slow CLI processes, all three processes received cancellation, no late result was accepted and all seven states remained unknown. Setup can still run the full check.

### Matched role trial

[measured] Seven local roles answered one fictional case each in a fresh chat before and after a reviewed configuration change. Each pair used the same model and effort. Four separate cross-provider judging sessions reviewed anonymized answers on five binary criteria, reversing the presentation order. The threshold required at least 80/100, no decline and both critical criteria in each order. Five of seven pairs met it. Mean scores moved from 91.4 to 92.9. Direct replies to the originating request rose from five to six. One answer remained in the specialist chat in both rounds.

[measured] The writing case missed a format constraint in both rounds. A publication case dropped from 100 to 80. Its role instructions and skill selection were restored and a fresh unstructured retest scored 80. In a **separate** retest, both cases scored 100 with an explicit response format. The restricted brief correctly reported missing proof. The local worker and CLI blocked it. Neither retest replaces the original pair. [Return checks](DELIVERY.md#check-a-reply) can catch missing fields or extra entries but cannot judge artistic quality or authenticate a claim.

[measured] Explicit skill readers stayed at two of seven. Roles with recorded companion calls went from one to zero. Original tasks did not ask for those tools. No general rollout benefit was established. Owner time, cost per accepted job and handoff reduction need comparable completed jobs. A single case per role, a fixed before/after order and repeated prompts limit causal conclusions. Names, prompts, chat IDs, business records and responses stay outside the repository.

### Short writing tasks

[measured] Isolated ACP author sessions used fictional prompts, no companion tools and the same model and effort inside each pair. Two fresh judge sessions per batch received anonymized answers and five binary criteria. The second presentation reversed the first. Each score is the mean percentage over both presentations. Token counts sum input, output, cached reads and cached writes. Judge usage is excluded. Cached reads can have a different price.

|Experiment|Before → after in author tokens|Blind scores out of 100|
|---|---:|---:|
|First pass, constrained copy|25,122 → 50,782|80 → 60|
|First pass, picture continuity|50,580 → 49,874|80 → 80|
|First pass, public release review|50,896 → 49,783|40 → 90|
|Same copy prompt, revised inline contract against the original baseline|25,122 → 25,429|80 → 100|
|New one-line prompt, optional writing skill and initial header versus the inline setup|74,559 → 29,706|100 → 100|
|New two-line prompt, separate extended-timeout control|72,254 → 52,721|100 → 100|

[measured] Switching from general guidance to the initial domain kits increased author tokens by 18.83% across the first three cases. The writing answer also broke a format constraint. The coordinator kit was narrowed to one skill. The short-copy route now asks for just the requested material and skips optional lookups. Explicit assignments, formal drafts and independent review remain separate.

[measured] The original two-line baseline timed out after 240 seconds without a usage receipt. The table reports a separately registered pair with a 600-second limit. The first timeout remains missing. The first copy task was reused during tuning. Only the last two prompts were new. The two completed comparisons used 146,813 and 82,427 author tokens including 41,625 and zero cache reads respectively. The two configurations differed in both header and available skills.

[inferred] The small sample supports keeping a low-overhead path for short copy. It cannot separate prompt, cache, sampling and skill effects, or establish a change in billing. Use the [matched rollout protocol](DELIVERY.md#measure-a-rollout) for complete delivery costs, approvals, quality and owner interruptions. Missing receipts remain unknown.

## Historical verification · v0.5.0

[measured] Release candidate on macOS with Orca 1.4.308, Host API 1.10 and Node 25.9.0. The native trial used separate synthetic questions in real local bot chats. The cost exercise used temporary ACP sessions with fictional manuals. These are separate experiments.

|Boundary|Result|
|---|---|
|Package|Both TypeScript checks, manifest verification, native validation, test, check and inspect exited 0. No validation errors. The trusted worker kept the same three capabilities and ten contributions.|
|Portable and host tests|57 portable tests in an isolated checkout, 77 total tests in Orca, zero skipped. Thirteen isolated mutations passed, failed a named assertion and passed after restoration. These include hidden-tool dispatch, no-call promotion, handoff size and turn reserve checks.|
|Panel|Nine synthetic scenarios, zero issues or warnings. Reviewed dark and light captures of Setup and Usage at 390 px plus a narrow Usage view at 310 px.|
|Live hooks and events|Eleven continue decisions and three denials. Verification-only test edits, a destructive command fixture and a simulated credential in an explicit save were denied. A read, an unsupported agent and an ordinary driving prompt continued. The workspace event reached the worker. A runtime receipt could not establish deployment or acceptance.|
|MCP|A separate stdio process started from another directory, initialized protocol `2025-06-18`, listed eight tools and exercised all eight. The read-only aggregate covered seven local bots, one paired entry and nine routines. Chat-only asks were unavailable from the worker. Restricted-process tests checked direct calls as well as discovery.|
|Context|An independent read-only projection matched every warning in the final 30-day worker snapshot. Of 343 open conversations, 311 had usable readings. Five crossed the handoff threshold and eight more crossed the preparation threshold. The other 32 had no current reading. Open does not imply running.|

### Native matched chats

The [review protocol](ROLLOUT.md) used one fixed question per target. The first arm used the observed setup. A fresh chat repeated the same question after the reviewed changes, including an unchanged control. Neither question named a skill or tool. Different targets ran different questions. Each pair kept its existing agent. Current agent configuration was checked locally. The trial did not pin provider infrastructure or disable normal host memory updates.

Independent judge sessions received only synthetic questions, rubrics and anonymized answers. The second pass in each batch reversed the first. The first judge returned commentary followed by a single fenced answer. The parser was updated to accept that unambiguous form and reject competing blocks. The original receipt was reused. No answer or judge reroll was used to improve a grade.

[measured] Seven local bots produced 14 independent first-turn records. Six fresh Claude Sonnet 5.5 judge sessions at medium effort graded three batches in both orders, using 203,487 reported tokens. The host used five Antigravity and two Codex agents. Agent labels alone cannot prove provider-family separation for every native answer.

|Native measure|Observed setup|Reviewed setup during trial|
|---|---:|---:|
|Mean score out of 100|97.1|100|
|Bots with a recorded skill read|2 of 7|4 of 7|
|Completed skill reads|3|7|
|Completed schema reads|1|7|
|Bots with a confirmed companion call|1 of 7|4 of 7|
|Confirmed companion calls|1|5|
|Failed companion calls|0|0|

Five pairs had estimated context and two had reported context. The largest within-pair ratio was 1.1012×. All seven answers cleared the score and context thresholds. Six pairs cleared the combined evidence gate. One answer improved from 80 to 100 and used the planning tool successfully, but a separate read of a nonexistent server instructions file failed. The original gate remained **review**. The planning tool did not dispatch work. The two skills showed no score regression and were retained under the separate skill rule.

The operator checked idle state, diff, local target and command or skill digest before applying each approved change. Eight additional skill copies and six restricted registrations were tried. Two registrations had no observed call and one failed the evidence gate above. All three were removed and the other three kept. Final readback matched 13 bundled skill files and four owned server entries, including the unchanged control. No paired machine was enrolled. The original bot configuration, managed instructions, personality files, topic files and nine automation definitions matched their references. Host-managed memory changes observed around the first arm were preserved. No memory removal was part of this trial.

[inferred] Most initial answers already earned full credit. One question per bot, a fixed treatment order, a shared judge model and ordinary concurrent host activity prevent a causal quality claim. Tool use in a controlled question does not establish future use in an arbitrary conversation. A skill file without an observed read is only a configuration result. Private prompts, native answers and session identifiers are excluded from the repository.

### Isolated usage experiment

Seven synthetic cases ran in three rotated arms using Gemini 4 Neon at medium effort. Each answer had a fresh ACP session. Only the scoped arm could read the selected skills and call planning tools. It had no local inbox or fleet tools. The scoped arm combines skill availability and tool access, so it cannot establish the marginal cost of a single skill or method.

|Arm|Answers|Total tokens|Cache read tokens|Skill reads|Schema reads|Successful / failed calls|
|---|---:|---:|---:|---:|---:|---:|
|Long fictional manual|7|169,038|36,033|0|0|0 / 0|
|Short fictional manual|7|167,629|89,336|0|0|0 / 0|
|Short manual and scoped tools|7|511,287|253,450|9|8|6 / 1|

The first tool-enabled session had a failed call followed by a successful retry. The original strict run stopped. A descriptive analysis kept that session, both attempts and its full usage, then continued with the same inputs and cap. The last author turn brought the total to 847,954 against a between-turn limit of 825,000. No judge request was started for this experiment. There is no quality result for these three arms. The separate native reviews remained independent.

[inferred] The scoped arm consumed 3.05× the tokens of the short manual in this sample. A smaller catalog does not ensure a cheaper answer. Cache behavior and the number of tool interactions varied. These numbers cannot be converted directly to cost savings. [Numerical replay](../scripts/replay-scoped.mjs) checks the totals, the real stop and the retrospective 50,000-token reserve example. [Usage records and limitations](BUDGET.md#replay-a-budget-stop).

## Historical verification · v0.4.0

[measured] macOS, Orca 1.4.308, Host API 1.10, Node 25.9.0 and Antigravity CLI 1.5.30 on 2026-12-14. Live runs used only synthetic tasks. The host's own bot data was checked locally in read-only mode.

|Boundary|Result|
|---|---|
|Build and host|Both TypeScript checks, manifest verification, plugin validation, native test, panel check and inspect exited 0. Same three capabilities and ten contributions as v0.3.0. Development load required approval. The approved load and reload succeeded.|
|Tests|44 portable, 61 total native, no skips. Nine isolated mutations produced 0 → 1 → 0 with named assertion failures, including a missing stop at the exact cap and removal of the per-task regression guard.|
|Rendering|Eight synthetic scenarios, zero issues or warnings. Reviewed the 390 px dark and light captures plus a 310 px budget view. One host capture returned unrelated pixels despite a success status. The replacement passed visual review before staging.|
|Hooks and events|16 continues and three denials across the existing suite and five advisory checks. A once-only read-only launch returned the same 246-byte header through CLI, worker preview and hook, compared with 357 standard bytes. Re-injection and driving prompts stayed unchanged. Explicit tool and verification prompts retained standard guidance. Workspace change delivered. Synthetic counts cleared after restart.|
|Local evidence|A frozen fixture passed, failed its named assertion and passed after restoration. The local checker reported one runtime row, zero model calls and no execution. The worker blocked escalation to deployment or acceptance. Five benchmark cases preserved partial-run, failure, mismatch and complete-run boundaries.|
|Usage and budget|Real 1, 7 and 30 day requests returned seven local bot rows. Longer windows reported partial coverage. One pilot showed four skill reads, eight schema reads, seven calls and zero recorded failures. Local budget scores matched private replay and persisted through worker restart. Bot asks still required a chat context.|
|MCP and state|A fresh client used the declared launcher and called all eight tools. The existing pilot registration also returned eight tools and version 0.4.0 in a fresh process. Bot config, managed instructions, personality, long-term memory, skill digests and seven routine definitions were unchanged. The trial used isolated ACP sessions and did not dispatch a new native bot conversation.|

### Held-out advisory comparison

[measured] Six new [synthetic cases](../scripts/holdout.json), three matched arms, 18 distinct author sessions, two fresh judge sessions in opposite order. The author was Gemini 4 Neon, the judge Claude Sonnet 5.5, both at medium effort. A preflight check rejected an overlong header before registration. We shortened the generic header and removed an accidental routing keyword from the shared suffix before the first live answer. The final registered commitment was `45c72a40b946daeb0b77b6fe3c2e39db10a01101809538bc45c22b165b95df06`. The suite is new relative to v0.3.0 and was designed by the same project team. It is not an independent external benchmark.

|Arm|Score / 100|Mean tokens|Total tokens|Cache reads in total|Skills / schemas / calls|
|---|---:|---:|---:|---:|---:|
|No trial assets|66.7|23,473|140,838|104,795|0 / 0 / 0|
|Lean advice|70.0|23,224|139,344|51,927|0 / 0 / 0|
|Skills + MCP|80.0|43,100|258,600|98,740|3 / 3 / 3|

|Task|Baseline|Lean|Full|
|---|---:|---:|---:|
|Source review|60|60|100|
|Migration|40|60|40|
|Retry recovery|100|100|100|
|Denominator|70|100|70|
|Translation handoff|50|40|90|
|Restore assurance|80|60|80|

The two judge passes consumed 90,246 reported tokens. Total usage was 629,028 against a 1,150,000 between-turn cap. Mean absolute order gaps were 6.7, 0 and 6.7 points respectively. Lean used 46.1% fewer author tokens than full and 1.1% fewer than baseline. Cache-hit rates differed. Use per-route prices and the individual usage fields to estimate charges.

[inferred] The lean arm lost 10 mean points against full and over 10 points on three tasks. Its rollout gate correctly exited 2. The earlier companion expansion gate also remains at 2. Cost reduction concentrated in two tasks where full used tools. On the four tasks without a call, lean used 93,516 tokens and full used 94,897. The experiment changed both the header and available assets. One run per task, cache variability, a shared judge model and this sample size limit the conclusions. Keep lean advice off by default and favor local deterministic checks when inputs already exist. [Protocol](BUDGET.md) · [Anonymous rows](holdout.json) · [Offline replay](../scripts/replay-budget.mjs)


## Historical verification · v0.3.0

[measured] On 2026-12-14 the release candidate ran on macOS with Orca 1.4.308, Host API 1.10 and Node 25.9.0. These are release-candidate results. Version-specific results follow below.

|Boundary|Measured outcome|
|---|---|
|Package|Both TypeScript configurations, manifest check, native validate, test, check and inspect exited 0. No validation or render warnings. Host grants matched v0.2.0.|
|Tests|35 portable and 48 total native tests. No skips. Seven mutation controls each produced 0 → 1 → 0 and the intended assertion failure. New mutations allowed premature rejection, accepted a reused judge session or hid failed calls.|
|Panel|Seven scenarios rendered. Eight replay screenshots covered four screens in both themes. A 310-pixel Usage view wrapped without clipping. All nine frames settled with no host error. Screenshots are synthetic.|
|Worker|Native dev requests exercised Usage for 1, 7 and 30 days, recorded quality history, five benchmark cases and prior checks. Artificial hook dispatch produced 11 continues and three denials. An observe-only tool recorded a would-block. Workspace change reached the worker. Synthetic counters cleared by restarting this plugin only.|
|Real MCP|A fresh stdio client used the declared launcher and called all eight tools. Another used the command registered by the pilot from the actual working directory. Both reported v0.3.0.|
|Pilot|An unprompted choice of the new percentile tool was verified in a fresh Bot Chat using a synthetic question and generic permission for read-only analysis. The recorded output digest matched. Usage increased from three to four reads and from six to seven calls. Some older chats exceeded the query cap.|
|Selective rollout|Five individually confirmed skill changes across three local bots, with matching reads from both linked skill locations. No extra MCP grants. Compared managed instruction, bot configuration and memory digests and all seven routine definitions before and after rollout. No differences. Model uptake was verified for the pilot only.|

### Empirical cost and quality

Two preregistered comparisons used the same three synthetic tasks and thresholds. Antigravity CLI 1.5.30 started a separate ACP process per answer and judge pass. Gemini 4 Neon at medium authored all 18 answers. Claude Sonnet 5.5 at medium graded two opposite presentation orders per comparison. All 22 formal sessions were distinct. No private bot content was supplied to either judge. The comparison covers isolated agents with matching skills and tools, separate from the native pilot turn.

|Version of the intervention|Baseline score / tokens|Skills score / tokens|Skills + MCP score / tokens|Companion calls|Rollout decision|
|---|---:|---:|---:|---:|---|
|First|80.0 / 22,752|90.0 / 45,397|83.3 / 86,091|6 in 3 tasks|Review gain and cost|
|Revised|83.3 / 23,300|76.7 / 44,381|100.0 / 84,413|3 in 3 tasks|Review cost|

Scores are two-pass means out of 100. Token figures are rounded means of ACP-reported total tokens per answer, including tool interactions. These are usage counts, not invoice amounts. The four judge passes used 152,908 additional reported tokens. The formal runs used 1,071,906 reported tokens in total, excluding capability probes and native chat. The revised tool arm averaged 3.62 times baseline, exceeding the registered 1.5 limit. The rollout gate correctly exited 2. No general fleet-wide enablement is recommended.

[measured] In the first round, the handoff case lost credit for ownership, stop conditions and integrated replay. The revision narrowed overlapping skill triggers, selected one relevant check and added explicit integration and recovery instructions. The revised scoring used the original cases again. Both revised judge responses arrived as one JSON object per line. Normalizing the container preserved all 90 individual marks. The shipped parser also reads those raw lines directly. The live commitments predate the parser hardening. The public [anonymous rows](trials.json) and `node scripts/replay.mjs` reproduce the arithmetic without private transcripts.

[inferred] Skill selection and tool use worked in these cases. The small, reused suite, one judge family and varying baseline preclude a general effectiveness claim. Reversing order tests one source of bias. The two scores are repeated measurements by the same judge model. Review new held-out tasks before expanding. See [the full protocol](ADOPTION.md).

## Historical verification · v0.2.0

[measured] macOS, Orca 1.4.308, Host API 1.10 and Node 25.9.0. Tests use synthetic environments for mutations. The separately authorized pilot was activated once after isolated write-path checks.

|Check|Observed result|
|---|---|
|Native plugin|31/31 tests including panel and worker interactions. Four check scenarios passed. No validation warnings.|
|Portable suite|22 tests including bilingual routing, nested Node probes, role conflicts, evidence reuse, rollout safeguards and read-only access.|
|Mutation testing|Each named check produced 0 → 1 → 0 with ERR_ASSERTION. Mutants bypassed credential rejection, empty map rejection, digest comparison or family independence.|
|Prompt and launch|Native settings readback after reload confirmed contract and tracing enabled. Launch retained a synthetic environment value. An orchestration prompt kept the original read-only text. Reapplying the prefix was idempotent. Driving input stayed unchanged.|
|Runtime hooks|14 synthetic events returned 11 continues and three denials. Test editing was refused during verification and passed on the next ordinary task. A nonblocking agent recorded a would-block. Other denials covered a destructive fixture and synthetic credential. No destructive command was run.|
|Evidence|The pinned bilingual probe generated three TAP traces with exits 0, 1 and 0. The worker accepted the runtime evidence for consistency and blocked deployment and acceptance claims made with the same observations.|
|Coordination|Two independent shards scheduled together, dependent check later. Three identical progress reports stopped one shard in the plan. The other independent shard remained eligible. Same-family and unknown judge pairings produced warnings. No agent was dispatched.|
|Visual QA|Orca shot applied both themes with settled frames and zero errors. Inbox 390 × 852, Plan 390 × 787. Only synthetic replay data appears in the repository.|
|MCP and pilot|Fresh manifest stdio process called all seven tools. Replayed the exact pilot command from its bot directory and checked discovery, routing, proof stages, coordination and tool origin. Both selected skills matched the packaged bytes through two native agent links. Host inheritance stayed off.|
|Scope|During the pilot comparison the other six local tool and skill inventories were unchanged. Managed bot configuration, instruction and memory hashes and the seven automation definitions matched baseline. Only a new client connection advertised the seventh tool. No model invocation, paid review or Bot Chat response is claimed.|

Use [the workflow guide](WORKFLOWS.md) for setup and reproduction. Earlier results below apply to their release only.

## Historical verification · v0.1.0

[measured] macOS, Orca 1.4.308, Host API 1.10, system Node 25.9.0. These are release-candidate observations. The independent CI job runs the portable subset on Node 24.

|Feature|Drive|Observed and falsifier|
|---|---|---|
|Host contract|orca plugin types . --json, tsc -p ., orca plugin validate . --json, orca plugin inspect . --json|All exit 0. No validation errors or warnings. Initial dev load exited 3 pending consent, approved load and reload exited 0.|
|Native test kit|orca plugin test . --json|19 passed, 0 skipped, 0 failed. Includes panel interactions, worker hooks, portable actions, MCP, SQLite and ablation.|
|Independent checkout|npm ci --ignore-scripts, npm run check, node scripts/manifest.mjs --check, npm test|12 passed. No installed Orca needed. An isolated CLI fixture exercises package lookup.|
|Negative controls|npm run mutate|Disable credential check in a temporary copy, then remove nonempty Feature Map requirement in a separate mutation. Both named tests exited 0 → 1 (ERR_ASSERTION) → 0 after restoration.|
|Rendering|orca plugin check . --json|showcase, empty, partial rendered with no reported issues. Search, tab reset, empty data, confirmation and cancellation exercised by the test kit.|
|Theme|orca plugin shot . --scenario showcase --theme dark --width 390 --height 840 --json and light equivalent|Both exit 0, applied theme, settled, replay true, no errors. Actual panel 390 × 852. Visually reviewed all four rows and controls. Repeated PNGs byte-identical.|
|Worker|orca plugin dev request . metrics --data '{}' --json, then fleet and health|Live snapshot returned eight bots, seven routines, eleven open items and 158,741 local bytes. Five needs_you, three waiting, three working. Missing asks reported. Global hooks enabled and companion registered.|
|Events|orca plugin dev emit . workspace.changed --data '{"context":null}' --json|Delivered to worker, zero open panels. Worker event counter increased from two to three.|
|Hooks|orca plugin dev hook . EVENT --data JSON --json|Seven calls exited 0. Clean save, launch, automatic prompt, read and after-tool continued. Synthetic credential save and simulated destructive Claude shell input denied. No actual command executed. Block counter rose by two.|
|Companion|node scripts/smoke.mjs|From a different working directory the manifest command negotiated 2025-06-18, listed six tools, called all six and checked a real bot byte count. Ketchup and worker matched.|
|Change safety|Isolated temporary homes, CLI spies, SQLite and synthetic prompts|Six skills synced and rolled back. Stale preview, replay, link escape, contaminated score and SQL write rejected. Exact forget, set, edit and offer argv asserted.|

## Repeat safely

1. Launch only the reviewed development plugin. Check grants, host health and the command registered by `orca mcp list --json`.
2. Run the portable and native tests before checking a populated fleet. Test data lives in temporary directories. Keep raw live responses out of Git.
3. Use the showcase scenario for both screenshots. Hide or minimize the window while capturing. Never publish an unscoped window capture.
4. Save only aggregate evidence. Reload to discard synthetic counters. Unload the development copy before installing from Git.

[measured] No production writes were tested against existing bots or routines. No model was called. No provider pricing, blind judge outcome, actual owner card acceptance or live Git-install upgrade is claimed. A registered host server does not prove existing Bot opt-in. The measured fleet reported host MCP inheritance off on all seven local bots. A missing connector context does not mean signed out.
