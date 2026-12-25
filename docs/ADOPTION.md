# BotStack usage, performance checks and blind evaluation

## Check adoption in Orca

Open **Adoption → Setup** to see matching commands and byte-identical bundled skills. A local difference can be intentional. Review it before syncing. An unknown result means the bot or tool inventory could not be verified. An unlisted server means the CLI reported no matching entry and disabled host inheritance. Only an exact command for this copy can earn a recognized local profile.

In **Usage**, tool inventory lookups share a four-second deadline. Missing results stay unknown. Check **Setup** for a fresh inventory with the full per-command timeout. The deadline excludes the chat list and journal scan.

Switch to **Usage**. Select 1, 7 or 30 rolling days, search for a bot, tool or skill and expand **Activity details**. Refresh reruns that view. Usage is local to the selected Orca host. Remote machines are excluded. Open **Quality** for the latest recorded comparison and recent history.

The usage adapter obtains local chat IDs from `orca bot chats --bot NAME --all --json`. It verifies the returned name, skips ambiguous chat ownership and joins each ID to the current journal epoch. The read-only SQLite connection enforces query-only mode. Its projection covers visible root tool events, context counters, compaction markers and dispatched workers. Explicit synthetic flags separate test calls from production calls. Unmarked calls stay unclassified. Acked counts completed, non-synthetic receipts matching bot identity, policy and digest. The adapter discards any titles or recent text returned by the CLI. The panel receives local bot IDs, tool and skill names, counters, timestamps, coverage flags and opaque references for flagged chats.

Expand **Review open chats** under a bot. **Prepare** means capture the goal, current permissions, evidence and next step. **Handoff** suggests starting a fresh thread at the next safe break if work remains. Finished work needs no new thread. **Open chat** rechecks the local owner, open state and last activity against the selected reference before requesting focus. Refresh if the chat changed. The scan itself never focuses or modifies a conversation.

Use **Draft handoff** or **Plan → Handoff** to capture the goal, authorized scope, checked evidence or gaps, next owner and check, and stop condition. All five fields are required. Preview rejects suspected credentials, private paths and notes over 1,600 UTF-8 bytes. The draft stays in panel memory until cleared or the panel is destroyed. Inspect it before sharing and verify permissions again in the receiving conversation.

|Display|Meaning|
|---|---|
|Skill reads|Completed file reads ending with a library skill's path. Reading an MCP schema does not count. A read cannot demonstrate that an instruction was followed.|
|Calls|Recorded BotStack tool attempts, including explicit requests. A server prefix and known tool name must match. Antigravity's structured execute records and standard namespaced MCP calls are supported. Commands mentioning a tool are excluded.|
|Failed %|Failed, denied, canceled or error-marked calls divided by finished attempts. Unresolved calls have a separate count. A successful tool returning a blocked verdict counts as completed.|
|Last call|Most recent observed call timestamp, including a failed attempt.|
|Open chats measured|Recent open chats with a usable reading on their newest completed root turn. See [thresholds and coverage](BUDGET.md#read-the-counters).|
|Partial / Unknown|A bounded sample with gaps, or unavailable evidence. No extrapolation to omitted events. A missing source cannot establish zero usage.|

Tool history considers up to 2,048 recently active chats per local bot and 50,000 candidate tool rows per bot, with a separate 50,000-row budget for linked sessions. Filtering runs before the cap, so unrelated tool noise does not hide a call. Direct `botstack/name`, namespaced MCP and supported structured execute events are recognized. Non-root activity and linked workers have separate totals. A session claimed by multiple bots cannot establish attribution. The linked traversal stops at 4,096 unique children per bot. Compaction signals retain their independent 128-session bound. Limits and unresolved links are marked.

**Recent open chats** compares native identity and memory hashes with current file bytes. A difference can be an ordinary memory update. An unknown snapshot contributes no freshness claim. A matching file hash does not establish a policy acknowledgement. Validated receipts remain separate.

Three chat and three setup queries may run concurrently. Concurrent readers share the pending window. Internal Orca journal formats can vary by provider and version. Counts are lower bounds. A controlled prompt and event evidence are needed to show voluntary tool use.

**Flow** reads 1, 7 or 30 days of cross-bot handoffs, item activity and task-linked work. Open **Read runs** for automation receipts. [Interpret the coverage](DELIVERY.md#read-the-inbox-and-flow).

## Decide which skills to enable

Use **Manage → Role kit** to filter the library. Apply each skill separately after reviewing the diff. This keeps permission to add tools independent of skills. A role choice never changes an agent, model or provider.

|Role|Starting selection|
|---|---|
|Lead|delivery-lead for coordination. Leave routine dialogue edits inline without another lookup.|
|Writing|story-edit|
|Picture|shot-continuity|
|Sound|sound-sync|
|Review|independent-review|
|Release|ketchup-brief and release-review|
|Engineering|poteto-bot-core for handoffs and empirical-verify for acceptance|
|Research|reframe-sharpen for competing interpretations and empirical-verify for evidence|
|Coordination|poteto-bot-core and ketchup-brief|
|Verification|empirical-verify and poteto-bot-core|
|Publishing|ketchup-brief and empirical-verify|
|Evidence|empirical-verify|
|Maintenance|samwise-gardener and prose-diet|

Pick the [MCP profile](ROLLOUT.md) independently of the skill kit. Neither a kit nor a profile changes a model or creates a new conversation.

Use the smallest applicable subset. Open a fresh chat for a controlled check. For a clean baseline avoid telling the bot what tool to call. Only enable the full companion on bots permitted to inspect aggregate fleet metadata. Use **Roll back** for the most recent skill change. A prior skill or a changed backup must match its digest. Detach an owned MCP entry before moving a versioned installation.

## Context and cost

Open **Adoption → Budget** for the optional advisory experiment. See [Token budgets](BUDGET.md) for snapshot semantics, caps, eligibility and the offline checker. The separate Quality tab continues to score the original skill and companion treatments.

## Check p95 without early rejection

Open **Plan → p95 → Use a partial run** or call `check_benchmark`. Submit raw observations. Every failed attempt occupies a slot as `null`. Positive finite durations use the same unit in both arms. The series must match device, endpoint, cold or warm mode and statistic. Freeze the planned number of attempts before collecting data. The 20–10,000 input range is a product constraint, not a statistical power guarantee.

```json
{
  "attempts": 20,
  "reductionPct": 20,
  "baseline": {
    "device": "fixture", "endpoint": "interactive", "unit": "ms", "mode": "cold", "statistic": "p95",
    "samples": [2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500,2500]
  },
  "candidate": {
    "device": "fixture", "endpoint": "interactive", "unit": "ms", "mode": "cold", "statistic": "p95",
    "samples": [1900,1900,2100]
  }
}
```

The example returns `unverified` with 17 planned attempts remaining. Nearest rank uses the ceiling of 0.95 times the count of successful measurements, indexed from one. Failures are counted independently. With a full baseline, exceeding its absolute failure count is irreversible at the same fixed horizon and blocks immediately. A partial p95 cannot decide the outcome. Extra attempts and mismatched conditions block. Invalid samples are rejected. A completed run satisfying both limits returns `threshold-met`. The checker cannot establish significance, authenticate user input, execute a workload or grant release permission.

## Reproduce the comparison

Run `node scripts/replay.mjs` offline. [Anonymous rows](trials.json) contain the case key, arm, total reported tokens, completed reads, completed tool calls and two five-bit grade vectors, in that order. Order indices are zero-based. Each bit corresponds to a criterion in [the synthetic case suite](../scripts/cases.json). CI recomputes both published decisions and exercises rejected inputs. This checks scoring arithmetic. It does not invoke a provider.

### Explicit live run

A live run uses the installed Antigravity CLI and its existing sign-in and model channel. It sends three synthetic questions, responses and grading rubrics to the selected providers. It can incur substantial usage. Review the suite first. Only trusted operators should run local scripts. Use an isolated account or machine for sensitive environments. ACP sandboxing, action checks and fresh directories do not constitute a completely isolated OS. Provider logs can persist outside the fixture.

Use a fresh private directory outside the loadable plugin tree. In a regular Git checkout the following example uses Git's private metadata directory. Choose model identifiers and a common effort actually available through `agy acp`. Registration is offline. Retain the commitment separately.

```sh
trial_dir=".git/botstack-trial-$(date +%s)"
pin=$(node scripts/trial.mjs register "$trial_dir" gemini-4-neon claude-sonnet-5-5 medium)
printf '%s\n' "$pin"
```

Only the following explicit command starts models. A normal run creates nine fresh answer sessions and two fresh judge sessions. Repeating it resumes from existing answers. A changed registration or source is refused. Use a new directory when changing the protocol.

```sh
node scripts/trial.mjs run "$trial_dir" "$pin" --live
```

Score offline, then record a local receipt if desired. Record is append-only per commitment. The gate exits 0 for a candidate, 2 for missing, invalid or review-required evidence, and 1 for a command error.

```sh
node scripts/trial.mjs score "$trial_dir" "$pin"
node scripts/quality.mjs record "$trial_dir" "$pin"
node scripts/quality.mjs history
node scripts/quality.mjs gate
```

Each synthetic question is repeated once per arm in randomized order. The arms have no BotStack assets, two local engineering skills, or those skills plus the planning profile. Three fleet-reading tools are absent from the evaluation adapter. The author is held fixed. Independent-family grading uses a fresh process in each order. Judges see questions, criteria and answers only. The runner rejects known identifying labels, mismatched sessions or source hashes, missing rows, incorrect indices and invalid marks. Both JSON arrays and one JSON object per line are accepted. Five boolean criteria contribute 20 points each. The mean combines the two score orders per task and then the matched tasks per arm.

The preregistered companion recommendation requires at least five mean points over baseline, parity or better against skills, at least two thirds of tasks with a completed tool call, average absolute order gap at most 20 points per arm and reported mean tokens at most 1.5 times baseline. Missing baseline or companion usage requires review. This gate controls the recommendation to expand use. It never deploys, approves, or changes any bot. Family recognition uses provider labels. Consistency checks and digests cannot certify the honesty of third-party records.

Local history in Orca's application data under `botstack-quality` retains grades, counts, digest-bound identifiers and provider families. The latest 12 summaries appear in the panel. The previous comparison matches on suite and provider families. A five-point companion decline raises a regression warning. Exact model variants and effort can differ across such runs, so hold them fixed when investigating a change. No watcher, schedule or paid background task is installed. Rerun when prompts, models or tools change.
