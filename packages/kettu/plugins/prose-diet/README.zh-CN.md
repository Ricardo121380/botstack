# BotStack · 提示词与记忆瘦身 (No-Prose) (`botstack-prose-diet` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的记忆瘦身审计

## 方法论溯源与致敬（Origins & Lineage）

承袭自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`no-prose`**、**`/no-comments`**（`Comment Sicko`）与 **`/unslop`** 技能、[`poteto/brainmaxxing`](https://github.com/poteto/brainmaxxing)（`reflect` 捕获与 `meditate` 修剪分离）以及她 2026-12 在 X 上的四步非结构化文本清债提示词。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- 内置零外部 MCP 的沙箱工具 `prose_diet_audit`，对 `SOUL.md`、`MEMORY.md`、`ROLE.md`、`AGENTS.md` 执行 32 KiB UTF-8 预算、重复/冲突指令、过期条款与可机械化规则审计。
- 新增 `code_comment_audit`（落地 `/no-comments` 与 `/unslop`），精准扫描传染性 workaround 借口注释、`@ts-ignore`/`eslint-disable` 抑制符、注释掉的死代码与 AI 套话，同时完整保留 JSDoc 与协议不变量说明。
- 坚持 `autoDelete: false` 绝不自动误删高价值判断记忆，并在生命周期钩子中阻断向设定文件写入明文凭证或未经确认的 shell 覆写清空（`>` / `rm`）。

## 权限、钩子与能力清单

- **申请权限**：`tools`, `requests.check`, `sessions.summary`
- **监听生命周期钩子**：`session.beforeTool`, `session.permissionRequested`
- **沙箱原生工具**：`prose_diet_audit`, `code_comment_audit`
- **随包便携技能 (`SKILL.md`)**：`no-prose-diet`, `no-comments-unslop`

## 可配置设置项（Kettu 原生插件卡片）

- **`enabled`**（启用 Bot 优化，默认 `true`）：在匹配的 Kettu 会话中启用本优化模块。
- **`sessionScope`**（生效会话范围，默认 `"bots_and_automation"`）：默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。
- **`proseBudgetBytes`**（Bot 提示词与记忆字节预算，默认 `32768`）：默认 32,768 字节 (32 KiB)；超出后提示将机械性规则迁移至确定性护栏。
- **`guardMemoryWrites`**（守护 SOUL.md / MEMORY.md / AGENTS.md 写入，默认 `true`）：阻断向 Bot 核心设定与记忆文件写入明文密钥，并拦截未经确认的覆写清空操作。
- **`strictMode`**（严格拒绝命令行直接覆写设定文件，默认 `false`）：开启后直接拒绝通过 shell 重定向 (`>` / `rm`) 覆写或删除 SOUL.md、MEMORY.md、AGENTS.md。

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/prose-diet`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
