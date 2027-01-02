---
name: empirical-research
description: "Evaluate new ideas against design principles and project goals via controlled experiments, hillclimb loops, and /statechart models (poteto's Dec 2026 /empirical-research). 实证研究、爬山循环与状态机检验。"
---

Origin: poteto (Lauren Tan / @poteto · 土豆姐) — X Dec 28, 2026 `/empirical-research` meta-skill + pstack `hillclimb` & `/statechart`.
Test every new proposal or architectural fork against `/design-principles` and `/project-goals` with a cheap empirical probe rather than abstract adversarial debate. For metric tuning (`hillclimb`), change one variable per hypothesis on a frozen harness: commit atomic wins and revert non-wins immediately. For concurrency, retries, or protocol state machines, model transitions with `audit_statechart` to rule out deadlocks, livelock traps, and nondeterministic races, then replay any counterexample path against real code.
