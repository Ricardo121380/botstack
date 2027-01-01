# BotStack local runtime

Build with Node.js 24+ from this checkout. Only the build step reads shared TypeScript. The new bundle runs from its own folder, with Node built-ins and no host CLI, plugin lockfile or application database.

```sh
node packages/kettu/runtime/build.mjs /path/to/new-staging-directory
node --test packages/kettu/runtime/runtime.test.mjs
```

The synchronous export `build(dest)` returns the absolute output folder. Use a fresh private destination. The builder bundles `packages/kettu/runtime/{mcp,local}.ts` together with pure `@botstack/core` modules from `packages/core/src/` (rewriting only `@botstack/core/*` import specifiers with zero source patches), verifies zero host-CLI/database boundaries, and emits `package.json`, `sync.mjs`, and `src/*.ts`.

Both entry points require absolute paths in the process environment. Pin `BOTSTACK_WORKSPACE` to the project root, `BOTSTACK_POLICY_PATH` to a regular policy file within it and `BOTSTACK_MEMORY_DIR` to an existing private directory containing the migrated registry, manifest (including revocations) and proposals. Keep the existing authenticated Hindsight endpoint and key references in the private registry. Never package private data or keys.

- Launch `node src/mcp.ts --profile=coordination` from the generated bundle. Other roles use `writing`, `publishing`, `research`, `evidence` or `verification`. The bridge must pin one profile per binding. There is no implicit profile. An inline policy cannot replace the workspace policy.
- Supply `kettu-inbox.json` in the memory directory as an atomically replaced, anonymous snapshot. Its contract is `{at,needs,pending,items:[{owner,number,status,at}]}`. Times are epoch milliseconds, counts are nonnegative integers, and the three item labels are strings. The caller receives explicit missing, invalid or stale diagnostics after five minutes without an update. Use stable pseudonyms in the producer.
- Run `node sync.mjs --dry-run --json` before switching. Select a registered active project with `--project` and an ID or workspace-relative or absolute path. Quiet mode suppresses normal text. JSON mode emits a summary without document bodies. A failed operation exits nonzero. Empty selections fail before writing. Only a non-dry full sync atomically replaces `last-autosync.json`. Serialize all writers, including syncs and proposal changes, with the same external lock.
