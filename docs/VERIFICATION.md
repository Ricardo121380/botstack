# Verification · v0.1.0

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
