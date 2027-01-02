# BotStack · 实证验收与 p95 性能门禁 (`botstack-empirical-verify` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的实证与 p95 门禁

## 方法论溯源与致敬（Origins & Lineage）

源自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Prove It Works`**、**`Explain the Number`**、**`benchmark-checklist`**、**`/statechart`**、[`poteto/verification-skill-example`](https://github.com/poteto/verification-skill-example) 以及她 2026-12 在 X 上提出的 **`/empirical-research`** 决定级元技能。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- `verify_empirically` 严格区分编译、单测、冒烟、集成与生产证据，校验测试摘要未遭篡改，并强制要求 `smoke` 及以上级别提供显式失败负对照（`fail -> fix -> pass`）。
- `check_benchmark` 执行固定样本量（单臂 `>=20`）最近秩 `p95` 配对基准门禁，将 `null` 记为失败而非 `0 ms`，硬性拒绝在样本未跑满时依据局部 `p95` 提前下结论。
- 新增 `audit_statechart`（落地 `/statechart` 状态机可达性、死锁/活锁最短反例路径检查与 Mermaid `stateDiagram-v2` 编译），并配合 `check_judge_family` 保障异族盲审独立性。

## 权限、钩子与能力清单

- **申请权限**：`tools`, `prompt.attach`, `sessions.summary`
- **监听生命周期钩子**：`session.beforeSend`
- **沙箱原生工具**：`verify_empirically`, `check_benchmark`, `check_judge_family`, `audit_statechart`
- **随包便携技能 (`SKILL.md`)**：`empirical-verify`, `empirical-research`

## 可配置设置项（Kettu 原生插件卡片）

- **`enabled`**（启用 Bot 优化，默认 `true`）：在匹配的 Kettu 会话中启用本优化模块。
- **`sessionScope`**（生效会话范围，默认 `"bots_and_automation"`）：默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。
- **`attachVerifyChecklist`**（在验收/压测/发版会话自动挂载实证检查单，默认 `true`）：在匹配到验收、基准测试或发版主题时，自动挂载紧凑的负对照与固定样本 p95 检查清单。
- **`requireNegativeControl`**（要求 smoke 及以上验收必须包含显式失败负对照，默认 `true`）：未提供 fail -> fix -> pass 失败负对照时，拒绝通过 smoke/integration/production 级别验收。

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/empirical-verify`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
