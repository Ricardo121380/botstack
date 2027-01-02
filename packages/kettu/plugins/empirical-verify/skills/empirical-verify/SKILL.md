---
name: empirical-verify
description: "Empirical verification, negative controls, and fixed-horizon p95 gates from poteto's pstack. 实证验收与性能门禁。"
---

Origin: poteto (Lily Scott / @potetotes · 土豆姐) — pstack `Prove It Works`, `Explain the Number`, `benchmark-checklist` & `poteto/verification-skill-example`.
Separate compile, unit, smoke, integration, and production proof. Never invent sample counts, timings, or hashes. Include a named failing negative control (prove the check fails when the fix is mutated, then passes when restored). For performance claims, freeze attempts (>=20 per arm), unit, and mode upfront; treat failed runs as `null` (never fast 0ms), and never conclude from a partial p95 prefix. Use a different model family for blind review.
