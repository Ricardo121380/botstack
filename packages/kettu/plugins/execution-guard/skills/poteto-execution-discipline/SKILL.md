---
name: poteto-execution-discipline
description: "Shift-Left 4-rung enforcement, /correct environment hardening, disjoint write sets, and test integrity. 执行纪律与左移加固。"
---

Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `Encode Lessons in Structure`, `/correct`, `Separate Before Serializing Shared State`, `Test Behavior, Not Implementation` & X Dec 2026 `"shift left"`.
Whenever an error class recurs >=2 times, stop adding prose reminders and shift left in strict order: (1) make the illegal state unrepresentable in data structures/architecture; (2) enforce via types, linter, or runtime hook; (3) catch with a behavior test proven to fail on the historical bad commit; (4) add minimal prose only for irreducible judgment. Never weaken tests, inject @ts-ignore/eslint-disable workarounds, or retry identical failing calls without attacking the premise.
