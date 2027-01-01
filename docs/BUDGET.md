# Token budgets and generalization

Use the local checker when you already have measurements. Keep the full workflow for decisions that need external evidence or coordination. The shorter advice header remains opt-in after the six-case comparison.

For native bot trials, compare [fresh chats of the same reading kind](ROLLOUT.md). The 1.25× per-pair context limit protects headroom. It cannot establish overall token cost. A provider can process cached input repeatedly while the latest context snapshot barely moves. Keep failed attempts and retries in the usage total.

## Check existing evidence locally

Run the same functions used by the companion without an agent session, network request or provider account. Send one JSON object on stdin, up to 1 MiB. Exit 0 means the supplied evidence met the selected check. Exit 2 means incomplete, blocked or awaiting review. Exit 1 means an invalid request.

```sh
node scripts/check.mjs check_benchmark < samples.json
node scripts/check.mjs verify_empirically < receipt.json
node scripts/check.mjs coordinate_work < assignments.json
```

Use the [p95 series](ADOPTION.md), [proof and team schemas](WORKFLOWS.md) or the matching MCP input. Output excludes repeated task text, the raw time series and worker instructions. Team summaries retain shard IDs, waves, stops and warnings. Inspect the complete plan before assigning work. No workload is executed, nobody is dispatched, and a passing check gives no deployment authorization.

## Preview an advisory prompt

In **Plan → Route**, select **auto**, enter a goal and choose **Preview lean advice**. Preview computes a header and its UTF-8 length. No settings change. To inspect a file locally use one of these commands.

```sh
node scripts/brief.mjs --stats < task.txt
node scripts/brief.mjs < task.txt
```

The second command writes the complete task to stdout. Keep it private. Stats omit the task. The compiler never cuts the original input. A recognized analysis-only phrase such as “仅分析” or “analysis only” permits a read-only header of at most 384 UTF-8 bytes, capped at the standard header size. Unrecognized intent (`plan.source === 'fallback'`) can still take the `lean` path (labeled `task` with a generic constraint prompt) when an advisory phrase matches and the header stays within the byte cap. Verification-only work, recognized tool requests, inline short-copy routes (`plan.inline`), and inputs over 4,000 JS string units stay on the `standard` path. Existing BotStack prefixes stay intact. Phrase detection is heuristic. Review a mixed or ambiguous request manually.

On supported terminal **launch** and **orchestration** prompts, **Task contract** and the prompt guard must be enabled. Prefix a single qualifying prompt with `[brief] ` or enable **Lean advice** under **Manage** after preview. Both options preserve the task and leave personal prompts alone. The lean setting defaults off. This hook cannot remove tools from an existing session or intercept every native Bot Chat. A shorter header does not guarantee fewer model turns. Keep the existing full path for handoffs, recovery and source reviews.

## Run coverage

**Adoption → Flow → Read runs** pages through native run history for current local bot automations, newest first. It records known totals, costs when reported, cache reads and skips. Run IDs are deduplicated within each automation. The scan stops at the time boundary, exhaustion or 100 pages per automation. A failed query or a repeated cursor yields partial coverage. Grouping uses the current automation owner and a shortened hash of the run workspace ID. Neither raw workspace names nor run output are sent to the panel. A changing owner or a pruned history can affect later reads.

An estimated dollar figure applies only to the costed runs. Do not add cache reads to reported totals. The [delivery comparison](DELIVERY.md#measure-a-rollout) requires complete usage for matched work. No counter here infers a total provider bill.

## Read the counters

- **Usage** derives skill reads, schema reads and invocation outcomes separately from completed reads and tool events. It counts recognized paths and tool identities. Incomplete coverage is possible. A successful tool transport may carry a blocked verdict.
- **Estimated input context** follows [Orca's calculation](https://github.com/stablyai/orca/blob/2e04c8783ff8580d1b36f8b4520fe55544fef31e/src/shared/agent-session/conversation-context/agent-session-context-usage.ts#L11-L14). It adds input, cache reads and cache creation within one response. **Reported context** reads `used.kind=report` and `usedTokens` directly, as in [Orca's Codex adapter](https://github.com/stablyai/orca/blob/2e04c8783ff8580d1b36f8b4520fe55544fef31e/src/main/codex/structured/journal/codex-context-usage.ts#L25-L49). Each source has its own sample count, lower median and peak across up to 32 recent completed root turns per historical chat. Closed chats can contribute. Adding snapshots across turns would count overlapping input repeatedly.
- **Open chats** checks the latest completed visible root turn in the current epoch of each of up to 2,048 recently active open chats per bot. A missing, invalid or out-of-window latest reading stays unknown, even if an older peak was large. Extra chats remain in the denominator. By default (configurable via `policy.contextThresholds`), at 250,000 tokens or 55% of a known window, prepare a short handoff; at 350,000 tokens or 70% of a known context window, consider a fresh chat at a safe break. These advisory thresholds do not imply a provider limit or a bill. No background polling or automatic thread changes occur.
- **Budget** shows author usage for the last recorded holdout, the number of tasks below the stronger control, current-worker header bytes avoided and the measured local text footprint. The operating system file size, host context estimates, provider-reported totals and billed amounts are distinct quantities.
- **Quality** retains the earlier companion recommendation and history. Its uptake requirement applies to a tool-enabled treatment. The advisory experiment has a separate decision and cannot override that gate.

## Reproduce the six-case comparison

Run `node scripts/replay-budget.mjs` offline. [Numerical rows](holdout.json) correspond to [cases and rubrics](../scripts/holdout.json). They contain the case, variant, six usage fields, skill reads, schema reads, calls and two five-bit grade vectors. The usage fields are total, input, cache read, cache write, output and thought tokens. In this run total equals input plus both cache fields plus output. Thought tokens are already included in output. The two judge rows use the same usage order. The replay checks the case hash, usage arithmetic, matched arms, reverse order, binding and reported result. Public numbers cannot authenticate private model sessions.

The following commands use the existing `agy acp` route. Registration and scoring are offline. **Only the command with `--live` starts model sessions and may incur charges.** Choose available author and judge IDs from different recognized families. Use a regular clone and a fresh private directory under Git metadata. Keep the printed commitment separately.

```sh
dir=.git/holdout-first
pin=$(node scripts/trial.mjs --holdout register "$dir" gemini-4-neon claude-sonnet-5-5 medium 1150000 50000)
printf '%s\n' "$pin"
node scripts/trial.mjs --holdout run "$dir" "$pin" --live
node scripts/trial.mjs --holdout score "$dir" "$pin"
node scripts/budget.mjs record "$dir" "$pin"
node scripts/budget.mjs history
node scripts/budget.mjs gate
```

The cap is cumulative reported token usage across author and judge sessions. A new turn is refused at or above the cap or after unknown usage. The last in-flight turn can overshoot. Failed provider calls without a saved receipt cannot be reconstructed from the ledger. The cap does not control billing, other processes or native chats. A run can resume completed rows from the same private directory and commitment. Do not run concurrent writers. No automatic retry, model substitution or background schedule is installed.

The last registration argument is an optional minimum remaining token reserve, frozen in the protocol. It defaults to zero. With the example above the runner refuses a new author or judge turn below 50,000 remaining tokens. Exactly 50,000 still permits the request. Choose this value before starting based on comparable prior turns. A provider can still use more than the reserve. A stopped run lacks a complete quality decision.

Each answer uses a separate temporary working directory and ACP process with default customizations disabled. All cases receive the same advisory constraints. Baseline has no trial assets. Lean adds the bounded deterministic header without trial skills or MCP. Full makes the existing two engineering skills and five planning tools available, with no usage quota. This comparison changes access and guidance together. It cannot attribute the observed delta to header size alone.

Registration binds code, cases, skill hashes, thresholds, model IDs, effort, randomized per-task arm order and blinded presentation order. Judges receive only the question, five criteria and anonymized answer. The second fresh judge session reverses the entire order. Both use the same judge model. Each mark counts 20 points per pass. The task score averages both passes.

For a lean candidate require at least six matched tasks, known usage, no average loss against baseline, at most five mean points lost against full, at most ten points lost against either control on any task, and at most 20 points mean absolute order gap per arm. Total lean usage must be at most 1.5 times baseline and at most 80% of full. A candidate is a recommendation for review. Nothing is enabled automatically. The gate exits 2 for missing, invalid or review-required evidence.

Recording replays the private trial and stores only hashed identities, grades, counts, timestamps and model families in `botstack-budget` under Orca application data. Local receipts have no transcript. Keep private run directories out of a loadable plugin tree. Use fresh cases for future generalization claims. Replaying these published cases tests regression only.

## Replay a budget stop

Run `node scripts/replay-scoped.mjs` without network access. The [anonymous rows](scoped-usage.json) contain the synthetic case number, arm, reported total, input, cache read, cache write, output, completed skill reads, completed schema reads, successful calls and failed calls. Each of seven questions appears once per arm. Long and short use two fictional manuals. Scoped adds role skills and caller-input-only tools to the short manual. This isolated experiment does not read the bot fleet.

The observed 825,000-token budget left 46,707 before the last answer. The final turn used 69,661. The runner refused the next request with 847,954 total tokens consumed. Replaying the same sequence with a 50,000-token reserve would stop before answer 21. This is a retrospective check. The two judge sessions did not run, so these rows cannot support any quality or adoption claim.
