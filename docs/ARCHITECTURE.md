# BotStack architecture

The sidebar answers “what needs a decision?” first. Drill down into evidence in Fleet, inspect schedules in Routines and isolate all changes in Manage. Native components inherit Orca theme tokens, keyboard behavior and sizing. The panel performs no network, shell or filesystem operations.

## Trust pyramid

1. **Boundary Discipline.** The worker resolves local folders by the ID inside a regular bot.json. Display names are never joined to a path. Local and paired rows stay distinct. The only write adapter accepts a closed action vocabulary. MCP does not import it. The frame sends IDs and actions through the typed protocol.
2. **Encode Lessons in Structure.** No shell interpolation. SQLite opens read-only and enables query_only. Skill changes use known keys, containment checks, private rollback files, atomic replacement and SHA-256 readback. Host capability discovery precedes calls. The default launcher adds no environment variables. The opt-in launch trace adds only an opaque trace ID and the existing agent identifier.
3. **Prove It Works.** Native scenarios drive the panel. A real worker and separate stdio client exercise both boundaries. Mutation tests require the named assertion, rejecting crashes as proof. See [verification](VERIFICATION.md).
4. **Guard the Context Window.** Install individual skills only on demand. Byte thresholds do not decide deletions. Feature Map checks report evidence coverage, never invent a test result.
5. **Human sampling.** Review a single change, observe results, turn repeated misses into probes or policy predicates. Specialist offers retain Orca's owner decision. No automatic publishing, model invocation, pruning or scheduling.

## Six modules

|Component|Data and behavior|Boundary|
|---|---|---|
|Cockpit|worker.ts joins CLI, bot homes, open items and work counts. The question event takes precedence over done criteria. Chat, routine workspace and linked-file actions resolve against the snapshot.|Only reachable servers are listed. Remote prose is unknown. Bot home file links require a matching local workspace, a relative path and containment. An orphan has no inferred worktree.|
|Gardener|core.ts normalizes lines and compares directive polarity, explicit expiry dates, repeated text, possible credentials and private paths. inventory reports per-file UTF-8 sizes and backup candidates. AGENTS.md is a separate active-workspace audit.|Signals are lexical. Unclassified text is a candidate for review. No general deletion API. Never mutate SOUL, managed instructions or bot metadata.|
|Routines|RRULE without on or once is schedule-only. Gate and item checks are independent. Event plans use the runtime catalog and name hints. Model cost is heuristic. Source, audience and scope require owner review.|No guessed connector subscriptions. Use --item at creation. Routine edits are limited to model and effort. No default provider substitution.|
|Companion|Thirteen schema-declared stdio tools. Node starts from a fixed single-line manifest launcher, regenerated from scripts/launcher.cjs. Development uses a worker entry request. Installed packages use the host's plugin key and content hash. No cwd search or package download.|One active matching package required. Uses standard host data locations. MCP sees pseudonymous IDs, counts and rule locations, never item or memory text. Agent registration and Bot inheritance differ.|
|Guards|Five callbacks, in-memory policy and bounded per-terminal history. The loop counter uses a hash of consecutive tool inputs within 30 seconds. No tool payload logs. Automatic prompt checks reload the optional local policy. Status side effects are deferred.|Policy is best effort. Human prompts and autosave are outside the hooks. Tool denial requires a blocking agent. SSH/WSL coverage is limited by Orca.|
|Specialists and health|Three purpose templates use create --offer only. Global checks summarize agent hook states, duplicate MCP names, overlapping plugin hooks and cleanup actions. Tool detail comes from bot tools on demand.|A Bot Chat is required for offers, asks and connector details. The preview includes the offer command for this handoff. No direct creation or cleanup.|

## Production flow

1. **Roles.** A `policy.bots` entry associates a local ID with a role. The inbox folds only ongoing work for mapped background roles, and only if a front desk exists. Unknown, duplicate and remote IDs confer no authority. Search bypasses folding. The plan engine can suggest a role but cannot dispatch it.
2. **Short handoffs.** `delivery.ts` enforces a 1,600-byte ceiling and keeps each approval separate. Disk-backed requests require a matching revision and policy. A digest of the sanitized compact projection binds the handoff to the state observed at drafting time. `dispatch_validate` recomputes it from the current projection. This checks continuity of supplied state, not the bytes of referenced assets. The reviewer draft omits the project pointer and rejects recognizable source and author fields. Keep review inputs anonymous before preparing the draft.
3. **Receipts.** `media.ts` uses original frame coordinates and signed edits. `measurements.ts` consumes numeric observations from existing probes without executing project code. Screening requires evidence for every declared check, a named failing control, restored success and an independent reviewer. Callers still verify the identity of the reviewer and the origin of each receipt. Review has no approval or publication path.
4. **Observation.** `operations.ts` aggregates local request, card and explicit dispatch links in read-only queries. It projects message length without returning bodies. Links with multiple owners are excluded. Unknown and missing stores are displayed separately. Grouped automation usage uses the run's workspace fingerprint and current automation owner. The same bot can appear under several workspaces. `outcomes.ts` compares supplied matched pairs without inferring savings from incomplete observations.
5. **Memory review.** `resident.ts` separates identity plus memory bytes from the overall inventory. It proposes review locations for facts found verbatim in a topic after removing date and source annotations. It excludes short fragments and several directive forms. The scan stops after 1,024 patterns or 16 Mi UTF-16 code units of topic text. It never forgets a fact. Keep the topic, its index and relevant exceptions when assessing a candidate.

The [operator guide](DELIVERY.md) documents the file formats and limits. The worker reads local evidence. Only the existing confirmation controller can apply an explicit change. No new host capability, startup model request or background automation is required.

## Policy and continuation

Policy keys are sorted recursively before SHA-256. Arrays retain order. The short fingerprint is the first 12 hex digits. Policy checks are lexical and return locations and categories. Automatic prompts can warn or deny. The optional pointer does not modify static instructions. Development launcher processes receive the active local workspace and policy path at startup. Installed and directly attached stdio processes use their own working directory and environment overrides. Restart clients after changes to those paths.

Usage compares the latest sampled chat’s opaque `instructionsKey`, live SHA-256 values for SOUL.md and MEMORY.md, and policy hash with the latest validated receipt state or an optional bot-local `.botstack-ack.json` containing `instructionsKey`, `soulHash`, `memoryHash` and `policyHash`. The plugin never writes this file. Conflict takes precedence over mismatch, and missing evidence cannot establish freshness. A receipt digest binds the bot, policy, revision and supplied state. It is neither a signature nor proof of provider reload.

The panel defaults to the active workspace. Its optional shared view resolves a configured policy to a unique registered local workspace after an explicit request. The worker rechecks the selection at preview time. Discovery stops at depth five, 5,000 directory entries or 32 projects. MCP resolves project paths under its workspace and rejects linked plan directories and files. DECISIONS.md uses fenced JSON with an `<!-- episode-event -->` marker on the opening line. Revisions start at one. Identical event IDs replay once, divergent duplicates fail. Decisions add a `decisionId`, `supersedes` removes earlier IDs, and revocations remove their target. The reader compares revision, policy and active decision projection with STATE.json. Verification only receives allowlisted metadata and filtered artifact paths. Full state and handoff quotes may contain sensitive project text. Redaction is heuristic. The worker rechecks workspace, state digest and policy before returning a preview. A writer must independently enforce the proposed expected revision and assign commit time.

## Workflow engine

The panel, hooks and companion share the same pure router. workflow.ts holds fourteen bilingual playbooks and 24 independently written principle summaries. A read-only request suppresses edit steps. The plan shows its rule subset. Automatic contracts only apply to supported terminal flows. The topology and model choices remain under user control.

evidence.ts distinguishes field coverage from observed evidence. The standalone proof runner executes a user-selected, hash-pinned Node probe. Neither the MCP process nor a worker request can start the runner. Only the runner creates TAP observations. team.ts builds a bounded dependency graph, blocks overlapping writers and checks evidence per shard, integration and final judge. Its decisions are advisory to a supervisor. See the [workflow reference](WORKFLOWS.md).

## Adoption and quality

`profiles.ts` defines the allowed tool names for command previews, stdio discovery and dispatch. A direct call to an unlisted tool is rejected before its handler can run. `readiness.ts` compares known skill files and exact local registration commands on demand, with up to three concurrent CLI reads. The panel receives profile keys and skill names without command lines or file contents. Configuration, file reads and completed calls answer different questions.

`rollout.ts` accepts matched observations and two bound reviews in reverse order. The CLI reports per-pair quality and tool decisions. A recommendation has no path to the worker's confirmation handler. The [operating guide](ROLLOUT.md) explains the authority and evidence required to apply or reverse a trial.

The worker isolates the journal adapter from hook decisions. It queries local bot chats on demand and combines a bounded current-epoch SQLite projection with a strict server and tool allowlist. A declined business verdict is recorded separately from execution failures by counting the transport lifecycle. A skill read and a tool schema read have different meanings. Neither is counted as an MCP invocation. Unknown coverage remains explicit.

The benchmark checker operates on paired fixed-horizon raw series. The independent evaluation runner operates outside the host, with no launch or dispatch handler. The panel reads local numerical receipts. The public scorer replays synthetic grade vectors in CI, including trials that correctly fail the rollout budget. See [coverage, limits and gates](ADOPTION.md).

## Cost boundaries

`handoff.ts` builds a preview from five explicit fields. It rejects missing fields, likely secrets, private paths and oversized notes. The panel keeps drafts in an unpersisted atom and never reads a transcript to fill them.

`brief.ts` compiles a bounded additive header from the existing router. A per-request marker or opt-in switch selects it on eligible automatic prompts. Prompt denial takes precedence. The worker counts byte differences without storing text. No provider is contacted by preview. `preflight.ts` projects the same benchmark, verification and coordination functions into compact JSON without an agent turn.

`adoption.ts` separates reported and estimated context in bounded root-turn metadata. Historical peaks and current open-chat hints have independent sampling limits. `pressure.ts` follows dispatched session references and non-root records. Its bounded in-memory cursor is keyed by database, session and epoch, refreshing the final sequence to accommodate shared sequence numbers. It keeps at most 512 projected rows per session and follows at most 128 sessions per bot. Explicit compactions, drops below 60% from over 150k, provider boundaries and rewinds remain separate signals. The status bar labels the latest Usage window, with unknown pressure before the first scan. The worker resolves an opaque reference against a fresh local chat listing before an explicit focus request. It separates tool definitions from calls. The isolated ACP adapter supplies actual trial usage. `budget.ts` reuses the matched-pair, unique-session, answer-binding and reversal checks while maintaining a distinct advisory gate. `ledger.ts` records a numerical receipt in a separate namespace, so the historical companion recommendation remains unchanged. [Protocol and limitations](BUDGET.md).

## Data freshness and degradation

The worker listens for workspace.changed and coalesces refreshes. The status bar keeps the worker alive. Orca exposes no Bot-item change event. A 90-second backstop and manual refresh query current data with a one-second shared snapshot. Each CLI call has an 8 MiB response cap. The timeout is 6.5 seconds for ordinary queries and 20 seconds for bot tool discovery. SQLite uses the live WAL and a short busy timeout. Sources are separate snapshots, so a changing fleet may yield different totals. A missing item store reports an unknown count. Large files over 4 MiB and missing instruction files are marked skipped. Each list initially renders 12 rows. A panel request is subject to Orca's 1 MiB limit.

The heuristic score starts at 100. Deduct 20 for prose above the configured budget, 10 for no local skill, 20 for failed or missing tidy summary, 30 for suspected secrets, 20 for incomplete files and up to 10 for duplicates. Clamp at zero. Historical errors remain visible after recovery. Unknown remote state has no score. MCP login and model price are deliberately excluded.

## Change control

Preview → one in-memory ticket for 60 seconds → explicit Confirm → recompute and compare → consume once → report acknowledgment or refresh. A later preview supersedes the prior ticket. A CLI acknowledgment is not evidence that an open chat picked up a new model. Orca does not expose every default, so external model changes cannot always be detected. App-level concurrent filesystem writers can race a check. Do not run multiple syncing instances.

The policy adapter only changes listed booleans via settings.set and checks them via settings.get. Per-bot MCP attachment uses bot tools add after excluding inherited and own name collisions. Removal checks the exact local command. The path may change on upgrades. Detach before moving the plugin. Readback failures require checking current state before a retry.

Skill rollback holds one prior version per bot and skill in the Orca application-data folder under botstack-rollback. It refuses to replace local edits. Backups are private local files, not encrypted. Forget requires an exact non-sensitive line, uses the native fact removal command and can remove multiple matching statements. Its argument may be visible to local process inspection. There is no automatic undo for forget or routing.

## Blinded trial protocol

Prepare a clean, secret-free fixture and one task. Keep the rubric and fixed probes outside it. Supply three approved instruction files in full, domain, minimal order. No live Bot files are copied automatically.

```sh
node scripts/ablate.mjs generate OUTPUT CLEAN_FIXTURE TASK FULL DOMAIN CORE
node scripts/ablate.mjs score OUTPUT COMMITMENT SCORES_JSON
```

Freeze the printed commitment before starting. Keep private.json and siblings inaccessible to workers. Mount **one** opaque directory per fresh isolated run. Use the same model, effort, task and environment. The generator makes nine copies in randomized blocks. It does not create an OS sandbox. Strip notes, paths and author identifiers before a different-family judge sees each diff and artifact. Reverse presentation order on a second pass. Audit opened files and transcripts for leakage. Key the external JSON by run ID with values like `{"score":90,"probesPassed":true,"leakFree":true}`. Every replicate must qualify. From minimal to domain to full, promote a larger arm only for a median gain of at least two points on a 100-point scale. Output is advisory. No user model calls are made.
