# Project Memory & Hindsight Architecture

BotStack `v0.8+` adds single-project long-term memory backed by an operator-controlled Hindsight service, alongside an append-only ledger replay mechanism shared by both TypeScript (`@botstack/core`) and Python (`@botstack/kettu`).

Source of truth:
- `packages/core/src/hindsight.ts` — strict HTTP/mTLS transport client
- `packages/core/src/memory-store.ts` — project registry, allowlisted sync, proposal queue, and tombstone revocation
- `packages/core/src/memory-context.ts` — bounded read-only `project_context` retrieval and blind-review isolation
- `packages/core/src/history-replay.ts` and `packages/kettu/host/history.py` — cross-language `decisionRepair` replay

## Design boundaries

1. **Human-gated writes only.** Bots have **no** write tool for Hindsight. Confirmed project files enter Hindsight only through an explicit human-approved sync (`applyProjectSync`); bot conclusions enter a local proposal queue (`proposals.json`) and reach Hindsight only after human approval (`approveProposal`).
2. **Per-project isolation.** Each registered project resolves to its canonical filesystem path (`realpathSync`), gets a deterministic `projectId` (`proj_<sha256(canonicalPath).slice(0,12)>`), and maps to an isolated Hindsight bank (`botstack-proj-<hex>` by default). Recall enforces strict tag matching (`all_strict`) and local manifest cross-verification.
3. **Hard blind-review isolation.** `verification` and `evidence` profiles cannot call `project_context` (excluded from `coreProfiles` and rejected in `memory-context.ts` with `EpisodeError('BLIND_ISOLATED')` before reading the registry or contacting Hindsight).
4. **Local-first safety & offline degradation.** Local state files (`registry.json`, `manifest.json`, `proposals.json`) are written atomically (`0o600` temp file + rename + SHA-256 readback, directory `0o700`, symlinks rejected). Revocations take effect in **0ms locally** even when Hindsight is unreachable, and recall degrades cleanly to live `STATE.json` (`coverage: 'state_only'`).

## Hindsight endpoints (`hindsight.ts`)

`validateEndpoint` permits exactly two modes:

| Mode | Protocol & host rules | Authentication | Health endpoint |
| --- | --- | --- | --- |
| `local` | Loopback HTTP only (`http://127.0.0.1`, `http://localhost`, `http://[::1]`) | `Authorization: Bearer <token>` read from a regular, non-symlink `keyFile` (`<= 4 KiB`) | `GET /health` |
| `mtls` | HTTPS only (`https://`), `TLSv1.2+`, `rejectUnauthorized: true` | Mutual TLS via regular, non-symlink `caFile`, `certFile`, `keyFile` (`<= 64 KiB` each) | `GET /health/ready` |

Transport caps and validation:
- Request payloads are capped at **96 KiB**; responses are capped at **512 KiB**; `agent: false` avoids stale pooled connections.
- Bank IDs (`^[a-z0-9][a-z0-9_-]{1,62}$`), document IDs (`^[A-Za-z0-9][A-Za-z0-9_.:-]{0,155}$`), and tags (no control characters, `<= 90` chars, `<= 16` tags per item/query) are validated before any request is sent.
- `retain` posts `1–12` items (`content <= 12,000` chars, `async: false`) to `/v1/default/banks/:bankId/memories`.
- `recall` posts to `/v1/default/banks/:bankId/memories/recall` (`query <= 2,048` chars, `max_tokens` `1–2048`, `budget: 'low' | 'mid'`, `tags_match: 'all_strict' | 'any_strict'`).
- `deleteDocument` calls `DELETE /v1/default/banks/:bankId/documents/:documentId`, distinguishing `deleted` (200/204), `not_found` (404), `unsupported` (405), `denied` (401/403), `invalid` (4xx), and `offline` (5xx/network).

## Local store & allowlisted source syncing (`memory-store.ts`)

Store directory resolution: `BOTSTACK_MEMORY_DIR` if set, otherwise `<host-data>/botstack-memory` in Orca or `~/Library/Application Support/BotStack/memory` in Kettu.

### Project registration

`registerProject` accepts:
- An absolute `workspacePath` (resolved to a real directory via `realpathSync`),
- A short leak-free `label` (`<= 80` chars, rejected if matching credential patterns or private paths),
- **1–32 allowlisted relative source files** (`approvedSources`). Every path is checked by `assertCleanRelPath`: no absolute paths, no `.` or `..` segments, no control characters, `<= 220` chars, no symlinks anywhere along the path, and strict containment within the canonical project root.

### Projection guard, chunking & incremental sync

`buildSourceChunks` and `planProjectSync` prepare deterministic, content-addressed blocks:

1. **Episode consistency guard:** If `plan/STATE.json` exists and either `plan/STATE.json` or `plan/DECISIONS.md` is in `approvedSources`, BotStack calls `readEpisode(canonicalPath, 'compact', policyHash)`. Indexing is **refused** if `!ep.consistent` — `STATE.json` and `DECISIONS.md` must reconcile first.
2. **Structured episode sources:**
   - `plan/STATE.json` emits one sanitized summary block plus one block per currently active (non-revoked) decision (capped at 4,000 chars).
   - `plan/DECISIONS.md` replays `<!-- episode-event -->` blocks through `replayHistory(...)` and indexes **only currently active decisions** (never superseded or revoked events).
3. **Markdown & text chunking:** Other allowlisted files are split by heading-aware `splitMarkdown` (`^#{1,3}\s+` sections, then paragraph boundaries, then hard splits) into chunks of at most **3,400 characters**.
4. **Sanitization:** `sanitizeChunk` refuses to index any chunk matching credential/secret patterns (`leak`) and replaces private filesystem paths (`privatePath`) with `[local-path]`.
5. **Hash-addressed incremental batches:**
   - Each chunk receives `documentId = <projectId>__<sha256(blockId).slice(0,12)>__<contentHash.slice(0,12)>`.
   - Unchanged blocks and any `documentId` already present in `manifest.tombstones.documents` are skipped.
   - `applyProjectSync` retains new and replacement chunks in **batches of 8**, writing `manifest.json` after each batch, recording revoked decision IDs from `STATE.json` under the cross-project `<projectId>:<decisionId>` namespace, issuing remote `DELETE` calls for superseded/removed document IDs, and checking `stats(bankId)` readback (`failedOperations === 0`).

## Bot proposal queue

Bot observations and summaries never call `retain` directly:

1. **Submit (`submitProposal`):** Requires an active registered project, `authorRole` (`<= 40` chars), non-negative integer `sourceRev`, `summary` (`<= 1,200` chars), and `evidenceRef` (`<= 240` chars). Rejects credentials and private paths. Stores a `pending` record (`prop_<hash>`) in `proposals.json`.
2. **Preview & decide:** Operators review pending proposals in the Orca sidebar (**Manage**, 60-second preview/confirm ticket) or Kettu Desk (**Memory** page, modal confirmation).
   - **Approve (`approveProposal`):** Sanitizes and retains one `kind:approved_proposal` document in the project's bank, adds an `active` block to `manifest.json`, and marks the proposal `approved`.
   - **Reject (`rejectProposal`):** Marks the proposal `rejected` locally without contacting Hindsight.

## 0ms local tombstone revocation & remote cleanup

`revokeMemory` supports four target kinds: `document`, `decision`, `proposal`, and `project`.

- **Cross-project decision namespace:** Newly recorded decision tombstones are written as `<projectId>:<decisionId>` so identical decision IDs (such as `D01`) in different projects do not collide. Both `revokeMemory` and `projectContext` match both bare `id` and `<projectId>:<id>` for backwards compatibility with older manifests.
- **Step 1 — 0ms local block:** Immediately adds the target (and every affected block's `documentId`) to `manifest.tombstones`, marks affected blocks `pending_remote_cleanup`, updates proposal (`revoked`) or project (`revoked`) state if applicable, and atomically persists `manifest.json`. Any concurrent or subsequent `project_context` call filters tombstoned items immediately with zero network wait.
- **Step 2 — Remote deletion & retry state:** Issues `DELETE` against Hindsight for each affected block. Blocks whose remote delete succeeds (`deleted` or `not_found`) transition to `revoked`; blocks that cannot be deleted remotely (endpoint offline, denied, or HTTP 405 `unsupported`) remain `pending_remote_cleanup` and return status `tombstoned_pending_remote_cleanup` so operators can track and retry cleanup later.

## Bounded `project_context` retrieval (`memory-context.ts`)

`project_context` is a read-only MCP tool (also exposed in Orca's **Plan → Resume project** and Kettu's **Board** page) with two intents:
- `resume`: builds a bounded query from live `STATE.json` (`episode`, `currentGate`, `nextAction`).
- `lookup`: queries confirmed memory with an explicit caller `query` (`<= 512` chars).

### Enforced limits & filtering

| Guard | Value / rule |
| --- | --- |
| Blind-review profiles (`verification`, `evidence`) | Hard-disabled (`EpisodeError('BLIND_ISOLATED')`); never opens registry or contacts Hindsight |
| Maximum snippets | `MAX_MEMORY_SNIPPETS = 3` |
| Maximum memory tokens | `MAX_MEMORY_TOKENS = 600` (conservative `Math.ceil(utf8Bytes / 3)` estimator for CJK + English) |
| Maximum total tokens | `MAX_CONTEXT_TOKENS = 1200` (live compact `state` + memory snippets; memory budget shrinks to `min(600, max(0, 1200 - stateTokens))`) |
| Strict tag match | Recall sends `budget: 'low'`, `tags: ['project:<projectId>', 'status:confirmed']`, `tags_match: 'all_strict'` |
| Local manifest gate | Every returned hit must exist in `manifest.blocks`, have `status === 'active'`, match `projectId` and `bankId`, pass `tombstones.documents` and `tombstones.decisions` (+ live `revokedDecisionIds`), and not be an older `plan/STATE.json` snapshot behind `liveRev` |
| Offline / degraded fallback | Unregistered, paused/revoked, unconfigured, or unreachable Hindsight returns `coverage: 'state_only'` (`degraded: true`, `snippets: []`) when `STATE.json` is readable, or `coverage: 'unavailable'` otherwise |
| Action flags | Always returns `dispatched: false, approved: false` |

## Append-only `decisionRepair` replay

`plan/DECISIONS.md` is an append-only ledger of fenced `<!-- episode-event -->` JSON events. Original owner decisions and `rawOwnerQuote` fields are **never edited in place**.

When migrating legacy ledgers that contain comma-joined `supersedes` arrays or reused legacy `decisionId`s, an operator may append a `kind: "checkpoint"` event with `expectedRev === index`, `rev === index + 1`, and `decisionRepair: { version: 1, operations: [...] }`.

Both `packages/core/src/history-replay.ts` (`anchor`, `replayHistory`) and `packages/kettu/host/history.py` (`anchor`, `replay_history`) implement the exact same algorithm (verified by differential tests across TS and Python):

1. **Cryptographic anchor:** Each referenced event (`target` and `closedBy`) must match an earlier `kind: "decision"` event's `rev` and SHA-256 `anchor`:
   ```text
   SHA-256(canonical([rev, eventId, decisionId, supersedes ?? [], rawOwnerQuote ?? "", derivedRule ?? ""]))
   ```
   (compact UTF-8 JSON with `ensure_ascii=False, separators=(',', ':')` in Python).
2. **In-memory operations (original file untouched):**
   - `split`: expands a legacy single-element comma-joined `supersedes` matching `^D\d+(,D\d+)+$` (e.g. `["D02,D03"]`) into individual IDs (`["D02", "D03"]`) after checking uniqueness and verifying every referenced ID exists in prior decisions.
   - `archiveReuse`: disambiguates a reused legacy `decisionId` (where a single earlier base decision with the same ID was already superseded prior to `target.rev`) by renaming the cloned target's `decisionId` to `<id>-r<rev>` and appending `<id>-r<rev>` to `closedBy.supersedes` (verifying `closedBy.rev > target.rev` and that the alias does not collide with any event).
3. **Fail-closed validation:** Sequence gaps, invalid anchors, missing references, unsupported repair versions/kinds, or ordinary un-repaired duplicate decision IDs throw `Invalid decision correction` and block episode projection, handoff dispatch, and Hindsight indexing.
