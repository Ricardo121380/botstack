# A single front desk for a BotStack team

Keep the owner's choices in one place. Since `v0.8.0`, BotStack defaults to a **strict single front desk**: only `coordinator` faces the owner daily, while `publishing`, `research`, `artist` and `audio` work in the `specialist` background lane, `judge` stays `independent` and `writer` stays `on-demand`. Assign each editable output to one person, let specialists work independently and keep the person who reviews the export separate from its authors. Installation never changes team membership or a bot's home directory.

## Choose a desk

Read local IDs with `orca bot list --json` in Orca. In your private workspace policy, add a `bots` object alongside any existing rules. Use the current `policyPath` setting or the [workspace policy locations](ARCHITECTURE.md#policy-continuation-and-replay). (In Kettu `v1.0.0`, modular plugins apply automatically across any user's Bots via `sessionScope` without requiring a bot ID map.) A change to the policy contents changes the policy fingerprint. Reconcile shared state through your normal authorized workflow before using it.

```json
{
  "bots": {
    "lead": {"id": "local-a", "role": "coordinator"},
    "outreach": {"id": "local-b", "role": "publishing"},
    "sources": {"id": "local-c", "role": "research"},
    "copy": {"id": "local-d", "role": "writer"},
    "picture": {"id": "local-e", "role": "artist"},
    "sound": {"id": "local-f", "role": "audio"},
    "review": {"id": "local-g", "role": "judge"}
  }
}
```

By default, `frontDeskRoles(policy)` returns `{"coordinator"}` only, folding `publishing` and `research` into the `specialist` lane. To opt specific teams back into multiple front desks, set an explicit `frontDesks` array of 1–7 unique valid roles in `policy.json` (for example `"frontDesks": ["coordinator", "publishing"]`). The keys under `bots` are arbitrary; replace the example IDs locally. The same ID in two entries is ambiguous and ignored. Unknown roles, missing IDs and remote bots never enter a folded group. With no mapped front desk, the entire inbox stays visible. Direct messages, tab order and native notifications stay under host control.

|Role|Default lane|Responsibility|Possible starting point in Manage|
|---|---|---|---|
|coordinator|`front`|Own the brief and the integrated result. Draft minor changes inline. Group related choices for the owner and route non-approval replies back to specialists.|delivery-lead and the `coordination` profile (8 tools)|
|publishing|`specialist`|Prepare options and check authorization and access before public release.|release-review and optionally `publishing` profile (3 tools) / ketchup-brief|
|research|`specialist`|Test source independence and distinguish observation from attribution.|reframe-sharpen and optionally `research` profile (3 tools)|
|writer|`on-demand`|Write formal or substantial copy, or provide an independent story read.|story-edit and optionally `writing` profile (3 tools)|
|artist|`specialist`|Check staging, camera continuity, asymmetry and frames around a cut.|shot-continuity and `evidence` profile (2 tools)|
|audio|`specialist`|Recalculate offsets and check the actual export against reference events.|sound-sync and `evidence` profile (2 tools)|
|judge|`independent`|Independently inspect the blind delivery package. Report evidence and gaps. No project memory access.|independent-review and `verification` profile (4 tools)|

For a short, self-contained line, keep the lead free of optional writing skills. Route preserves explicit tool requests, formal work and verification boundaries. Start with the smallest useful change. Check tool discovery and actual calls in a fresh chat. Use an isolated before-and-after trial for each change. Retire a skill only after preserving its original content and obtaining approval. [Profiles and rollback](ROLLOUT.md) describes available controls. BotStack never uses tool-call frequency as a quality score.

## Read the inbox and Flow

In **Inbox** select a front desk to focus its existing open Home chat. The worker checks the current role map and looks up one local home. It will neither create a chat nor send a message. The default view folds only `working` items assigned to background roles. `needs_you`, `waiting` and pending asks remain available. **Show … more** and search expose folded work. **Fleet** keeps the full roster.

Choose **Adoption → Flow** for a rolling 1, 7 or 30 day window. Expand **Activity by bot** for detail. The counters use different units.

|Observation|Definition and limit|
|---|---|
|Owner replies|Distinct recorded owner answer request IDs per current card owner. One answer can cover several questions. Free chat and unlogged decisions are outside this count.|
|Questions per ask|Counts the recorded array entries and asks with multiple questions. Missing or empty arrays are marked unknown. A bundled question does not imply authorization.|
|Asks, cards and completions|Recorded question events, distinct cards with replies and distinct cards entering done. Reopens count done → working transitions.|
|Handoffs|Local bot-to-bot handoff requests. Self messages, questions and external peers are excluded. Retained nonempty bodies report `medianChars`, UTF-8 `medianBytes`, `p95Bytes`, and `over1600` (count exceeding the 1,600-byte handoff budget).|
|Front-desk wakeup|Counts background-to-front-desk returns (`backgroundReturns`), completed coordinator wake-ups (`coordinatorWoken`), `unawakened` returns (explicit `unanswered` or open `>=15` minutes), and `medianWakeSeconds`.|
|Receiver reads|Counts successful non-root `read_file` / `read` / `view_file` tool calls across up to 500 sessions (`sessions`, `totalReads`, `medianPerSession`) to spot handoffs that forced repeated file rereads.|
|Delay|Median and longest time to a recorded answer. Unanswered notices and unresolved requests are separate. Open requests older than one hour are flagged.|
|Quick repeat|Same root, sender and recipient within two minutes. A repeat may be intentional. A no-progress count requires independent comparison of the result.|
|Work linked to cards|Explicit dispatch links joined to dispatch receipts. A recorded retry may succeed. Missing receipts and capped scans reduce coverage. Review rows rank retries, failures, replies and dispatch count.|
|Read runs & precheck savings|Fetches automation history on demand, deduplicating run IDs per automation and grouping by current bot and workspace fingerprint. `precheckSavings` computes `skipRate` and estimates saved tokens strictly from groups that have both skips and measured `known` run tokens (otherwise `null`).|

Both journal scans have a 50,000-row budget for handoff or dispatch-link history. Run history is capped at 100 pages per automation. Missing stores, incomplete links and inaccessible history are shown separately. Context estimates, known run tokens and estimated costs answer different questions. The host may prune old messages and change the observable denominator. The dashboard cannot reconstruct complete per-delivery billing from those data.

## Hand off only the change

1. Enter an assignment in **Plan → Route**. English and Chinese goals can carry an explicit bracketed role, for example `[audio]`. Mixed assignments can remain unassigned. Use the existing authorized recipient when the route is uncertain.
2. If the active local workspace is a chat folder, use **Read shared projects** in Plan. An absolute policy at the root or in `tools/orca-bots/shared` must resolve to a single separately registered local workspace. Neither symlinked policies nor panel-supplied paths qualify. This switches only the project list for the running worker. **Use current workspace** switches back. Changing workspaces resets the selection. In **Episode blackboards** choose **Draft from this revision**. The worker requires a current policy and a matching decision projection. Fill in the change, allowed scope, locks, required evidence and stop condition. Mark a formal, complex or independent writing assignment explicitly. **Preview delta** returns a draft only.
3. Keep the state reference and digest together. Before dispatch, run `dispatch_validate` with the draft text and the same `projectDir`, `expectedRev`, `policyHash` and `stateDigest`. Reload decisions and locked assets on the receiving side. A changed compact projection invalidates the digest even if the revision stayed constant. Two matching prior work fingerprints and an unchanged current fingerprint stop another attempt.
4. Use **Plan → Report** for the specialist's return (`returnNote`). Keep revision, artifact, change, measured coverage, evidence, blocker and next step in one note. **Choices** (`batchDecisions`) groups ordinary `kind: "choice"` items sharing `project`, `owner`, `gate`, `revision` and optional `task`, deduplicating cross-specialist choices by `decisionId` (or normalized `question`), recording `sources` and `duplicatesMerged`, and flagging `conflict: true` with `alternatives` whenever specialists propose different recommendations. Each `kind: "approval"` remains isolated (`duplicatesMerged: 0`) and never merges. Use `routeDecisionReply` to fan out an owner's non-approval choices back to background roles with revision and `policyHash` checks; `routeDecisionReply` hard-refuses `kind: "approval"` and front-desk targets (`readbackRequired: true`, `dispatched: false`, `approved: false`).

The coordination MCP profile supports `episode_read` followed by `checkpoint_propose` with `projectDir` and a `handoff` object. The fields match the example below except for `state`, which the worker resolves. An offline draft does not access a workspace and cannot establish freshness. A digest binds the sanitized compact state. Files outside that projection require separate checks. Verify media bytes separately. Sending, editing a master and approving a release always require their own authority.

```sh
node scripts/check.mjs draft_handoff <<'JSON'
{"revision":3,"policyHash":"aaaaaaaaaaaa","state":"sample/plan/STATE.json","role":"artist","change":"Check the reverse angle","scope":"Review copy only","locks":"Keep the credit order","evidence":"Both angles and the transition","stop":"Missing reference"}
JSON
```

A judge receives a blind package reference without the state path. The verification profile projects a limited media list. Review filenames and text for identifying details before sharing. Provide only authorized material. A path filter cannot establish that two people reviewed independently.

`draft_report` (`returnNote` in `packages/core/src/delivery.ts`) accepts a background role, `revision` and `expectedRevision`, current and expected SHA-256 strings under `artifact` and `expectedArtifact`, `status` (`checked`, `proposed` or `blocked`), `change`, `observed`, `evidence`, `blocker` and `next`, plus optional v0.8 binding and wake-up fields: `project`, `task`, `policyHash`, `expectedPolicyHash` (a mismatch adds `'Policy hash mismatch'` and blocks), `decisionId`, `receiptId`, `deliveryMode` (`'reply'` or `'handoff'`, returned as `wakeMode`, default `'reply'`), and `wakeCoordinator` (boolean returned as `wakeRequired`, default `true`). Use `null` for an unknown observation count or no blocker. A claim of `checked` work with zero observations is blocked. A proposal stays a proposal. Both handoffs and return notes enforce a 1,600-byte UTF-8 ceiling.

## Check a reply

Use **Plan → Report → Copy limits** for a formal draft with a fixed format. Set the number of variants, lines and actions before asking for work. Add forbidden phrases separated by commas. **Draft instructions** prepares the response format. Attach it to the task yourself. Paste only the returned JSON into **Bot reply JSON**, then use **Check Report**. Switching formats clears the reply. **Try example** uses fictional data.

For a publication decision, use **Release brief**. Specify who can give final approval. Each evidence record needs its own owner and next step. Use a short reference for a real record or null for missing evidence. Access also needs a positive integer count of observed end-to-end checks. A complete brief can correctly recommend holding the release and still show **blocked**.

The same two checks work offline. Give `return_request` the format and the caller's limits. Add the unmodified answer under `reply` for `check_return`.

```sh
node scripts/check.mjs return_request <<'JSON'
{"kind":"copy","limits":{"variants":1,"lines":2,"beats":1,"forbidden":["tomorrow"]}}
JSON
node scripts/check.mjs check_return <<'JSON'
{"kind":"copy","limits":{"variants":1,"lines":2,"beats":1,"forbidden":["tomorrow"]},"reply":{"variants":[{"lines":["Ready?","Nearly."],"beats":["An envelope slips under the door."],"cue":"The seal has been opened."}]}}
JSON
```

This brief exits 2. Both records are missing and no access test ran.

```sh
node scripts/check.mjs check_return <<'JSON'
{"kind":"clearance","reply":{"approver":"Organizer","rights":{"owner":"Licensing","evidence":null,"next":"Obtain a signed grant"},"access":{"owner":"Operations","evidence":null,"observed":0,"next":"Test a booking"},"decision":"Hold","titles":["Open day","Studio tour"],"covers":["Map","Workshop"],"hold":"Internal drafts only"}}
JSON
```

Use 1–16 variants, 0–16 lines and 0–16 actions per variant, with at least one line or action, and up to **32** forbidden phrases (`<= 80` UTF-16 code units each, enforced in `packages/core/src/review.ts`). Each entry string is a single line of up to 500 UTF-16 code units. The checker normalizes width and case for literal matching in lines and actions. It rejects duplicate variants even if the cue differs. A reviewer still needs to spot compound actions, judge meaning, inspect references and obtain actual approval. These checks do not send messages, execute probes, run a model or sign a decision.

## Check an export

Run the project's authorized probe on a pinned copy. Keep raw reports local. Send only the necessary fields to the offline checker. All local subcommands read a JSON object of at most 1 MiB from standard input. Exit 0 covers a valid plan, report or consistent evidence. Exit 2 means blocked, unverified or below target. Exit 1 indicates invalid input. No result grants approval.

```sh
echo '{"fps":25,"edits":[{"frame":250,"delta":8},{"frame":525,"delta":-3}],"anchors":[200,400,700]}' | node scripts/check.mjs retime
node scripts/media-probe.mjs
```

Every position uses the original timeline. Insert at the start frame. A negative change removes a half-open interval starting there. The example yields shifts of 0, 320 and 200 milliseconds. Deleted anchors are marked. The calculation has zero observations. The optional FFmpeg fixture renders and reads back 750 frames with synthetic flashes and impulses, deliberately misaligns two anchors and restores them.

|Command|What it checks|
|---|---|
|`check_media`|[Measurement schema](../packages/core/src/measurements.ts). Freeze revision, artifact digest, probe hash, minimum samples, size, dimensions, frame rate, duration and audio presence. Supply before and after file hashes, exit code and a version 1.0 report with media and sampled frame count.|
|`screen_export`|[Screening schema](../packages/core/src/media.ts). Require blind review by a different identity. Every required probe must match revision and artifact, with nonzero coverage, zero failures and a matching probe hash across a named failing control and restored run.|
|`batch_decisions`|[Choice schema](../packages/core/src/delivery.ts). Accept 1–64 choices. Groups ordinary choices by `project`, `owner`, `gate`, `revision` and optional `task`, deduplicating by `decisionId` (or normalized question) and flagging conflicting recommendations; `approval` items never merge.|
|`route_decision_reply`|[Reply routing schema](../packages/core/src/delivery.ts). Accepts 1–32 ordinary decisions (`kind: "choice"`), verifies `revision` and `policyHash`, rejects `kind: "approval"` and front-desk targets, and emits per-target routing instructions (`readbackRequired: true`, `dispatched: false`).|

Timing tolerates no overlap between edits. Media metadata tolerates 0.001 fps and 0.001 seconds of rounding. Consistent metadata cannot establish timing, licensing or artistic quality. The worker accepts supplied data and never executes an arbitrary probe command. The [portable fixtures](../packages/core/test/delivery.test.mjs) include complete and broken examples.

## Measure a rollout

Freeze task definitions, samples, scope, models, effort, authority and thresholds before a trial. Match by an opaque task digest. Count interventions once per decision, track unchanged work using result fingerprints and keep all retries in the totals. Require a new independent review of each final artifact. Use `node scripts/check.mjs compare_outcomes` with baseline and candidate arrays of [matched samples](../packages/core/src/outcomes.ts).

|Target|Required observation|
|---|---|
|Owner replies down at least 40%|Total owner decisions across the matched workload|
|Median handoff length down at least 50%|Character counts for all observed handoffs|
|Total tokens down at least 25%|Complete usage for each matched delivery, including retries and review|
|Stalled work down at least 30%|Repeated work with evidence of no progress|
|Quality preserved|No per-pair score loss, no candidate critical misses, independent review and recorded owner acceptance of both results|

Missing metrics are null. A zero baseline cannot prove a percentage reduction. Empty samples and zero token totals cannot prove savings. A passing result is a threshold comparison over supplied observations. It neither establishes statistical significance nor authorizes a rollout. Run `node scripts/replay-delivery.mjs` for a synthetic positive case, same-revision drift, missing usage, isolated sign-off and quality regression.
