---
name: empirical-verify
description: "Empirical verification, 7-question benchmark-checklist, negative controls, fixed-horizon p95 gates, and post-release bug duty. 实证验收与性能门禁。"
---

Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `Prove It Works`, `Explain the Number`, `benchmark-checklist`, `poteto/verification-skill-example` & X `be empirical` / `bug duty`.
Separate compile, unit, smoke, integration, and production proof. Never invent sample counts, timings, or hashes. Include a named failing negative control (prove the check fails when the fix is mutated, then passes when restored). Answer the 7 benchmark questions (limiter, tuning, physical ceiling, error count, >=5 AB/BA alternates, end-to-end weight, eager execution); treat failed runs as `null` (never 0ms) and never decide on partial p95. Use a cross-family judge for blind review, and boot the live product after release for bug duty.
