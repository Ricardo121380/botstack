---
name: pstack-principles
description: "Durable decision principles and shift-left ladder from poteto's pstack & Dec 2026 /design-principles. 核心工程原则与左移阶梯。"
---

Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack 24 principle leaves & X Dec 2026 `/design-principles` + `"shift left"`.
Attach only the 3-4 principles governing the active failure mode. Rank explicit trade-off priorities (e.g. correctness > boundary safety > reader load > raw LOC). Choose data shapes before control flow (Foundational Thinking). Validate external data at entry (Boundary Discipline). After two failed fixes, test their shared assumption (Attack the Premise). Whenever a mistake repeats ("shift left"), fix it at the highest deterministic rung: 1. Data structure/architecture -> 2. Types/lint/CI -> 3. Behavior tests -> 4. Minimal prose last.
