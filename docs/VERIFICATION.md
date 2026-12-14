# Verification · v0.3.0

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
