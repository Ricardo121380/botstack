# Workflow guide · 0.8.2

Open **Plan** in the Orca BotStack sidebar (`@botstack/orca` v0.8.2) or **Flow / Plan** in the Kettu BotStack Desk (`@botstack/kettu` v0.2.0). The workflow tools and [delivery checks](DELIVERY.md) work locally. They do not start agents, change providers or publish results.

See [Adoption and quality](ADOPTION.md) for measured usage, role kits, percentile checks and offline replay, and [Project memory](MEMORY.md) for Hindsight-backed `project_context` retrieval.

## Activate selectively

1. In **Manage** (Orca), enable **Task contract** and **Launch trace** if desired. Review each preview and confirm within 60 seconds. Both ship off. **Handoff guard** (`1,600 B` UTF-8), **Media guard**, **Policy guard**, and the verification test guard ship on. Leave global test protection off for normal development.
2. Inspect one local bot in **Adoption → Setup**. In **Manage**, choose the bot and the smallest [MCP profile](ROLLOUT.md) that fits the task. Use **Preview MCP** if host inheritance is off and there is no existing server of that name. Preview shows the exact local command and data access. Confirming runs `orca bot tools add` for this bot.
3. For coding work, preview **poteto-bot-core** and **empirical-verify** individually. For research use **reframe-sharpen**. For coordination use **ketchup-brief**. Add **prose-diet** and **samwise-gardener** only for maintenance.
4. Read back `orca bot tools --bot NAME --json`. Verify discovery from a **new** agent session. Compare the list with the selected profile. The default `evidence` profile exposes `verify_empirically` and `policy_check` (2 tools); the full Orca profile exposes 14 tools (including `project_context`), while Kettu uses the 6 strict role profiles (`coreProfiles`). An existing stdio process can retain an older list after worker reload. A successful CLI readback proves registration. A client tool call is a separate check.

**Rollback.** Preview **Detach MCP** before removing or moving the installed Orca plugin. Restore only the skills and switches you changed. A direct attachment uses the current local path to `packages/orca/src/mcp.ts` (or packed standalone `src/mcp.ts`) and requires Node 24+ on the agent PATH. Reattach after a versioned install changes that path. Detach refuses another server's command. The `full`, `coordination` and `publishing` profiles expose local inbox/fleet metadata independently of the host inheritance switch; use them only on trusted bots. `verification` and `evidence` never expose `project_context`.

## Kettu native format-2 workflows (`@botstack/kettu` 0.2.0)

BotStack for Kettu ships four native format-2 YAML workflows under `packages/kettu/sh.kettu/workflows/`. All four set `limits.send_back: 3`, begin at `scope`, enforce `policy.json`, `start_session`, `<=1,600 B` `handoff_to_bot` payloads, and disallow external publishing:

|Workflow|Display name|Steps|Scope and guardrails|
|---|---|---:|---|
|`bs-novel.yaml`|`BotStack · 小说动画`|26|Full 2D episode pipeline from pitch (`G0a`), script + isolated canon check (`G0b`), audio flow & animatic (`G0c`), look (`G1`), motion & vector set (`G2a`/`G2b`), clip samples (`G3`), master (`G4`), W9 script + W8b blind watch + W8a blind audit + archive (`G5`), and optional local promo drafts. Only `@producer` writes `GATE.md`/`DECISIONS.md`/`STATE.json`.|
|`bs-pixel.yaml`|`BotStack · 歌词像素 MV`|13|Lyric pixel MV pipeline: audio flow/listen (without replacing the locked track), lyric timecode, look choice, pixel cut + measured checks, blind audio (`listen-blind`) and blind video (`challenge`) audits, owner acceptance, archive, and optional local pixel covers.|
|`bs-lab.yaml`|`BotStack · Cycles LAB`|6|Isolated 3D shot experiment (`scope` → local low-sample `preview` → explicit remote authorization `decision` → remote Cycles `refine` with checksum & resource release → read-only `@qa` `check` → `accept`). Barred from production boards, gates, schedules and local multi-frame Cycles.|
|`bs-manual.yaml`|`BotStack · 随剪`|5|Single-operation ad-hoc edit (`scope` → read-only `plan` with no handoffs → explicit one-time `confirm` → isolated single-bot `execute` preserving source files → manual `accept`, with rework looping back to `plan`).|

## Route and sharpen

Enter a goal in English or Chinese. The live plan selects one primary workflow and a small set of principles. The MCP response also exposes secondary matches, suggested skills, guidance and the reason for selection. Pass an explicit `playbook` to override a match. **Rewrite goal** produces a prompt with acceptance evidence. No work is submitted.

|Playbook|Initial action|Evidence|
|---|---|---|
|story-edit|Identify intent, voice and locked facts|One filmable cue or an independent read|
|shot-continuity|Pin anatomy, direction and camera axis|Frames from both views and the cut|
|sound-sync|Work in original frame coordinates|Measured pre-cut, post-cut and tail offsets|
|media-review|Pin the export revision and hash|Independent blind review and nonempty technical coverage|
|release-review|Confirm scope and access|Written permission, an actual entry test and a separate release decision|
|bug-fix|Reproduce against unchanged inputs|Failing fixture and passing replay|
|perf-issue|Freeze comparable runs|Trace, spread and error counts|
|feature|Define observable acceptance|Real path and negative control|
|refactoring|Pin behavior and find callers|Equivalent results and migration coverage|
|research|Compare explanations|Primary sources, dates and uncertainty|
|eval|Freeze rubric and anonymize|Paired grades and family check|
|swarm|Map dependencies and writers|Shard evidence and integrated check|
|autonomous-run|Set authority and stops|Progress record and blockers|
|prose-diet|Count and classify|Blinded results and leakage audit|

The direct goal limit is 16,384 JavaScript string units. On a structured handoff the first line has priority over incidental mentions in its context. A bracketed role such as `[artist]` or `role: audio` is a routing hint. A conflicting heading can return `source: ambiguous`, no desk and no optional tool suggestions. An explicit playbook still wins. There is no automatic reassignment. [Production examples](DELIVERY.md) cover the role map and receipts.

The router is deterministic. It uses text cues and declared constraints, with a conservative fallback on unrecognized input. An explicit read-only instruction takes precedence over the playbook's write steps. On long prompts the hook uses the head and tail for routing and checks the entire prompt for read-only and verification markers. It keeps the original input intact.

Automatic contracts apply to launch and orchestration terminal prompts. An existing BotStack prefix prevents double injection. Human prompts and arbitrary Bot Chat turns are outside this guarantee. Trace variables are `BOTSTACK_TRACE` (random UUID) and `BOTSTACK_ROUTE` (existing agent ID). No model, endpoint or credential is selected by the launch hook.

An explicit `[verify]`, “verify only” or “仅验证” in a hooked prompt marks that terminal for test-write protection. The next hooked prompt, a new launch, expiry after 30 minutes or a worker restart clears it. A terminal ID and blocking tool hook are required. This is a heuristic guard. A user who types a new prompt directly may need to wait for expiry or switch the guard off. Only supported agents such as Claude Code wait on tool decisions.

## Capture evidence

For a local demonstration, review the bundled probe. Run it from a clone with the following commands.

```sh
pin=$(shasum -a 256 scripts/route-probe.mjs | cut -d' ' -f1)
node scripts/prove.mjs scripts/route-probe.mjs "$pin" 'Route Chinese performance issue'
```

In a real evaluation, record the SHA-256 **before** changes and keep the originally reviewed probe separate. Pass a new private directory as the optional fourth argument to preserve before.tap, negative.tap, restored.tap and receipt.json. Logs can contain local data. The directory must be fresh. The runner executes the specified local test with your privileges. Review the test and dependencies. Use synthetic input or an isolated fixture. The MCP and panel never execute submitted commands.

The Node test must run a named top-level probe, returning success in normal mode and failing that same assertion when BOTSTACK_NEGATIVE=1. The runner checks the probe digest around all three executions and rejects missing, skipped, canceled, crashing, changed-count or non-restored runs. It pins the test file only. It does not sandbox the probe or authenticate dependencies.

Paste the receipt into **Plan → Evidence**. For MCP send its `map` array to `verify_empirically`. A missing observation is unverified. A changed probe, zero samples, wrong assertion or reused artifact blocks the claim. Claims are scoped to **build**, **runtime**, **deployment** or **acceptance**. Each row must report exactly that stage. The local Node runner emits runtime only. Imported evidence is checked for internal consistency. A digest does not authenticate a third party's claim.

## Coordinate independent work

Paste this request into **Plan → Team** or use `coordinate_work`. Model labels here are examples for family checks.

```json
{
  "goal": "Implement a list and verify selection",
  "constraints": ["Preserve existing filters", "No external writes"],
  "limit": 2,
  "judge": "gemini",
  "shards": [
    {"id":"view","task":"Render the list","scope":"src/view","model":"codex"},
    {"id":"data","task":"Load rows","scope":"src/data","model":"codex"},
    {"id":"check","task":"Verify selection","scope":"src","after":["view","data"],"readOnly":true,"model":"claude"}
  ]
}
```

Expected waves are `[[ "view", "data" ], [ "check" ]]`. Scopes must be relative. Parent and child paths with a writer cannot share a wave. Case and Unicode normalization conservatively merge overlapping scopes. Tasks require separate checkouts for concurrent edits. Actual checkout creation and dispatch remain with the authorized orchestrator.

Resubmit with `results` entries containing an id, a status (working, blocked or done), optional progress fingerprints and a runtime map for completed work. Repeating a fingerprint three times places that shard in `stop`. `next` lists unreported tasks in the first unresolved wave. Supervisors must honor the stop list. BotStack does not terminate processes.

Every worker needs a distinct artifact. The combined result requires a fresh `integrated` map. The final `review` requires a separate artifact digest, a matching judge model, blind and reversed set to true, and decision pass. A same-family or unknown judge cannot satisfy the independence check. A revise decision is reported. The final status is evidence-consistent only when all these checks pass. The worker does not contact a model to create a review.
