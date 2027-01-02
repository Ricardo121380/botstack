---
name: no-comments-unslop
description: "Weed out viral workaround comments, lint suppressions, and AI writing tells (poteto's /no-comments Comment Sicko & /unslop). 代码注释除草与去 AI 腔。"
---

Origin: poteto (Lauren Tan / @poteto · 土豆姐) — pstack `/no-comments` (`Comment Sicko`), `/unslop`, `/technical-writing` & X Oct-Nov 2026 comment hygiene posts.
Agents copy nearby comments and hacks like weeds. Before landing changes, run `code_comment_audit`: delete comments that restate code or excuse temporary workarounds (fix the root cause or encode a type/lint invariant instead); preserve only genuine JSDoc contracts, license headers, and external protocol/hardware quirks. Strip AI filler ("delve into", "seamless", "robust and scalable", "值得一提的是", "赋能") and write direct, concrete facts.
