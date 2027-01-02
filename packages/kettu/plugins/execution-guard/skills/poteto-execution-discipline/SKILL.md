---
name: poteto-execution-discipline
description: "Execution safety, disjoint write sets, and test integrity from poteto's pstack. 执行纪律与结构化护栏。"
---

Origin: poteto (Lily Scott / @potetotes · 土豆姐) — pstack `Encode Lessons in Structure`, `Separate Before Serializing Shared State`, `Make Operations Idempotent`, `Test Behavior, Not Implementation`.
Never weaken, skip, or delete an existing test to make a change appear green. Isolate file writers before parallelizing work. If a tool fails twice with identical inputs, stop retrying and attack the underlying premise. Never embed raw credentials or run destructive Git resets without explicit human authorization.
