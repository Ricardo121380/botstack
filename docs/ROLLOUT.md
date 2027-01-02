# Scoped tools and matched chat reviews

## Choose a role

Start with one [desk and a matching kit](DELIVERY.md#choose-a-desk). If a desk only needs writing support, preview the three-tool `writing` profile (`pstack_route`, `reframe_and_sharpen`, `project_context`). The existing registration is preserved until an approved change. Use new isolated chats to check that the host loaded the intended files. Preserve the first response and the delivery outcome separately. A response found only in a local transcript counts as undelivered. A later explicit reply test cannot replace that result.

## Choose a data boundary

Open **Manage**, choose one local bot, pick an MCP profile and press **Preview MCP**. Check the target, tool names and access before confirming. Skill sync has a separate preview. Changing a selection does not edit the bot. A new panel selection starts with `evidence`. In Orca (`@botstack/orca` v0.8.2), the plugin-level server offers all **14** tools in the `full` profile to agents allowed to inherit it (built on `@botstack/core`'s `coreProfiles` and `toolProfiles`). In Kettu (`@botstack/kettu` v1.0.0), bespoke external MCP profiles are eliminated in favor of 5 on-demand headless sandbox modules (`pstack-router`, `context-guard`, `execution-guard`, `prose-diet`, `empirical-verify`) that work universally with any user's Kettu Bots.

|Profile|Tools|Exported tools|Local data available through these tools|
|---|---:|---|---|
|evidence|2|`verify_empirically`, `policy_check`|Policy (`project_context` hard-disabled)|
|verification|4|`verify_empirically`, `check_benchmark`, `policy_check`, `episode_read`|Policy and blind episode metadata (`project_context` hard-disabled)|
|research|3|`reframe_and_sharpen`, `verify_empirically`, `project_context`|Caller input and bounded confirmed [project memory](MEMORY.md)|
|writing|3|`pstack_route`, `reframe_and_sharpen`, `project_context`|Caller input and bounded confirmed [project memory](MEMORY.md)|
|coordination|8|`coordinate_work`, `bot_ketchup`, `policy_check`, `episode_read`, `dispatch_validate`, `checkpoint_propose`, `receipt_ack`, `project_context`|Inbox metadata, policy, episodes and bounded project memory|
|publishing|3|`bot_ketchup`, `verify_empirically`, `project_context`|Inbox metadata and bounded project memory|
|planning *(Orca)*|9|Original five planning tools plus `policy_check`, `dispatch_validate`, `checkpoint_propose`, `project_context`|Policy, episodes and bounded project memory|
|full *(Orca)*|14|Planning tools (9) plus `audit_bot_prose`, `bot_ketchup`, `bot_fleet_ops`, `episode_read`, `receipt_ack`|Inbox, fleet metadata, prose diagnostics, policy, episodes and bounded project memory|

[The profile table](../packages/core/src/profiles.ts) controls both tool discovery and invocation. This limits this server only. Other MCP servers, shell access and the agent's own permissions remain independent. The isolated ACP evaluator rejects profiles capable of querying the fleet or inbox.

**Adoption → Setup** compares the exact local command and bundled skill bytes. **Usage** counts recorded reads and attempted calls. The registration may be valid even when a model finds no reason to call it. A completed call can legitimately return an inconclusive or blocked verdict. Inspect the returned evidence before making a release decision.

### Upgrade and rollback

1. Check for a host-level entry, an inherited entry or another server with the same name. Resolve conflicts with the owner. The worker refuses to overwrite an existing registration.
2. Before moving the plugin or changing a bot profile, preview **Detach MCP** from the copy that owns the entry. Confirm only the exact command you intend to remove. Recheck Setup, then attach the desired profile if needed.
3. Use **Roll back** separately for each reviewed skill. A local edit can invalidate a rollback. Preserve the edit and compare the current digest with the preview.
4. Verify changes in a new conversation. A registration change provides no evidence that an existing provider session reloaded its tool catalog.

## Compare fresh chats

Freeze one distinct synthetic question per pair, the approval scope, two critical criteria, three supporting criteria, and the stop conditions before testing. Avoid names, real work, secrets, tool hints or instructions to call the companion. Hold the agent, model, effort and wording fixed. Keep a same-configuration control when feasible. Use separate fresh conversations, record the first completed root turn and retain failures.

Independently check the request, response and journal events. Confirm successful tools from their output receipts and separate skill reads and schema reads. Mark `verified` false on an unresolved match, unexpected action or incomplete evidence. Blind the reviewer to bot, arm, model and tool identity. Use an independent model family, fresh sessions and the exact reverse order on the second pass. The operator must verify independence and the source receipts before exporting the numerical record.

Run the scorer offline in a clone. It reads a single JSON document from standard input and emits decisions in pair order. It has no deployment or messaging code.

```sh
node scripts/compare-chats.mjs < private-comparison.json
```

The [input type](../packages/core/src/rollout.ts) and [synthetic tests](../packages/orca/test/roles.test.mjs) specify the record. Supply a lowercase SHA-256 protocol digest, 1–64 pairs with `before` and `after` observations, and two `passes`. Keep the raw material outside the repository.

|Field|Required value|
|---|---|
|Observation identity|`session`, `prompt`, `answer`, `agent` as SHA-256 digests. Use unique sessions and the same prompt and agent within each pair.|
|Context|`kind` is `report` or `estimate` with a positive integer `context`. For `unknown` use null.|
|Telemetry|`verified` is a boolean. `calls`, `errors` and `reads` are nonnegative integer counts. Calls include failures.|
|Review|A distinct session digest and ordered `grades`. Each grade binds the observation session and answer digests to five boolean `marks`.|

Each mark contributes 20 points, averaged over both orders. Both observations must have verified evidence. The candidate must pass the first two criteria in both orders, score at least 80 and lose at most 10 points. Each answer's order gap must stay within 20 points. Comparable context must stay within 1.25× baseline. A tool candidate also requires at least one call and zero failed calls in the new arm. Skill reads cannot substitute for calls.

Exit 0 means every pair qualifies for tool consideration. Exit 2 indicates one or more review decisions. Exit 1 indicates invalid input. Inspect individual decisions before acting. A no-call result leaves existing settings untouched and argues against retaining an experimental registration. The scorer checks consistency, not the provenance of a user-supplied digest or counter. A single paired question cannot demonstrate a general quality improvement or invoice savings.

See the [native and isolated measurements](VERIFICATION.md) and the [context and cost guide](BUDGET.md).
