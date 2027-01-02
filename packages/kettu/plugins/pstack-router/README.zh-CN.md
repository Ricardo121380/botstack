# BotStack · pstack 提示词路由 (`botstack-pstack-router` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的会话路由

## 方法论溯源与致敬（Origins & Lineage）

直接承袭自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则、20 套模式剧本、完整版 `/reframe` + `/sharpen`、`/in-your-own-words` 与 `/swarm`，融合她 2026-12 最新 X 发布的三大决定级元技能（`/design-principles`、`/project-goals`、`/empirical-research`）与速涂最大熵原型法。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- 在 `session.beforeSend` 按 20 套双语剧本（新增意图对齐、`shift-left` 左移纠偏、`hillclimb` 单指标爬山、速涂最大熵原型、代码考古与状态机验证）精准挂载 `<=240 B` 精简契约。
- 遇到 `/in-your-own-words`、反向逐题采访、`/how`、`/why` 等指令自动锁定只读边界，确认意图前绝不乱改代码。
- 内置 4 个零外部 MCP 沙箱工具（`pstack_route`、五模式 `reframe_and_sharpen`、`evaluate_project_goals` 量化目标校验、`coordinate_work` 分片写集编排）与 4 份便携 `SKILL.md`。

## 权限、钩子与能力清单

- **申请权限**：`prompt.attach`, `sessions.summary`, `sessions.content`, `tools`
- **监听生命周期钩子**：`session.beforeSend`
- **沙箱原生工具**：`pstack_route`, `reframe_and_sharpen`, `evaluate_project_goals`, `coordinate_work`
- **随包便携技能 (`SKILL.md`)**：`pstack-principles`, `project-goals`, `reframe-sharpen`, `intent-alignment`

## 可配置设置项（Kettu 原生插件卡片）

- **`enabled`**（启用 Bot 优化，默认 `true`）：在匹配的 Kettu 会话中启用本优化模块。
- **`sessionScope`**（生效会话范围，默认 `"bots_and_automation"`）：默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。
- **`briefMode`**（提示词契约密度，默认 `"lean"`）：精简模式仅挂载 <=240B 核心原则并跳过寒暄短句；标准模式附带步骤与验收准则 (<=384B)。
- **`preserveReadOnly`**（严格锁定只读与仅验证边界，默认 `true`）：当提示词包含只读分析或仅验证指令时，自动抑制一切文件修改步骤。

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/pstack-router`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
