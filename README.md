# BotStack

A native decision inbox, fleet inspector and policy worker for Orca Bot. No hosted backend, model subscription or background AI calls.

<p><img src="docs/screenshots/dark.png" width="46%" alt="Dark BotStack decision inbox with synthetic reviews"> <img src="docs/screenshots/light.png" width="46%" alt="Light BotStack decision inbox with the same sample data"></p>

Both images are Orca-rendered sample scenarios. The installed panel reads the local host.

## Install

Use Orca 1.4.300 or newer, a current Node 24+ on PATH for stdio, and the Orca CLI. Verified on macOS with Orca 1.4.308, Host API 1.10.

```sh
orca plugin install Ricardo121380/botstack
```

Review the trusted-worker grant and follow Orca's fingerprint prompt. For a fixed version append `@v0.1.0`. Open **BotStack** in the right sidebar, status bar or command palette. Avoid loading the development and installed copies together. Confirm host registration with `orca mcp list --json`. Check each existing bot with `orca bot tools --bot NAME --json` before expecting inherited tools.

## What you can do

|Surface|Use it for|
|---|---|
|Inbox|Filter pending decisions, waits and ongoing work. Inspect the question and jump to a chat or verified link.|
|Fleet|Review local and paired agents, observed defaults, chat counts, prose costs, tidy history, on-demand MCP and recent chats. Unknown fields stay unknown.|
|Routines|Find schedules without gates or item links. Preview connector events and review high-effort inspection jobs.|
|Manage|Preview a skill sync or rollback, forget a reviewed fact, select a role profile, offer a specialist or inspect global health.|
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
2. Pick one local bot and one skill under Manage. Preview the exact change. Confirm only when ready. The library includes `poteto-bot-core`, `reframe-sharpen`, `empirical-verify`, `prose-diet`, `ketchup-brief` and `samwise-gardener`.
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
|trusted-worker|Runs Node with your account's OS access. Reads Bot files, active instructions, local item/work databases and Orca CLI reports. Uses explicit previews for edits.|
|workspace:read|Resolve active workspace, workspace events and verified file targets.|
|workspace:write|Open workspaces and editor tabs. This grant also permits broader host actions that BotStack does not invoke.|
|settings:own|Read plugin settings. No secrets, history, terminal send or agent launch grant.|
|Hooks|May receive prompts, commands, tool inputs and editor text. Keeps counters and transient hashes only for tool telemetry.|
|MCP|Local process. Exposes aggregate cross-bot metadata to agents granted this server. No write tools. Treat metadata as sensitive when using external agents.|

The panel uses native controls with no network code. CLI queries may contact paired hosts through Orca. Local preview backups can contain prior skill text. Review [data boundaries and limitations](docs/ARCHITECTURE.md) before enabling writes. Blocking is limited to supported hook surfaces. Strict policy is distinct from host timeout behavior. For a reviewed local fork use `node scripts/manifest.mjs --closed` to request fail-closed host behavior, or `--open` to restore pass-through. Revalidate and review the new approval. A broken closed worker can block launches and saves.

## Companion tools

|Tool|Input and result|
|---|---|
|pstack_route|goal → tier, playbook and acceptance steps|
|reframe_and_sharpen|goal → domain vocabulary and a rewritten prompt, without execution|
|verify_empirically|map → missing fields, six verification stages and seven benchmark questions|
|bot_fleet_ops|optional author model and bot alias → pseudonymous topology, gates and judge families|
|audit_bot_prose|bot alias from fleet → byte counts and line-level recommendations|
|bot_ketchup|no arguments → status, item numbers and timestamps without private titles|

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
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
orca plugin dev load . --json
```

After approval run `node scripts/smoke.mjs` on a populated fleet. It uses the declared launcher from a different directory. Regenerate the launcher after editing scripts/launcher.cjs with `node scripts/manifest.mjs`. CI uses an isolated checkout with `npm ci`, `npm run check`, portable tests and mutation controls. Host types come from Orca and are never edited or shipped.

[Research](docs/RESEARCH.md) · [Architecture and ablation](docs/ARCHITECTURE.md) · [Verification](docs/VERIFICATION.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

Independent community project. Inspired by [pstack](https://github.com/cursor/plugins/tree/main/pstack) and [Grok Bot](https://x.ai/bot).
