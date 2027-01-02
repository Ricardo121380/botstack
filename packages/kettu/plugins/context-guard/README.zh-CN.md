# BotStack · 上下文与短交接护栏 (`botstack-context-guard` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的上下文护栏

## 方法论溯源与致敬（Origins & Lineage）

源自**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Guard the Context Window`**、`/ketchup`、`/bro`、`session-pickup` 与 `pause-safely` 机制，以及她在 X 上公开分享的单前台决策简报与 **`<=1,600 B` 增量短交接**提示词。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- 监听 `session.turnEnded` 峰值上下文与压缩断崖（`>150k` 骤降 `<60%`），在达到准备阈值（`250k`）与交接阈值（`350k`）时单次挂载 `ketchup` 短交接指引。
- 约束跨 Bot 派单与命令行内联 `--prompt`/`--body`/`--spec` 载荷不超过 `1,600 B` UTF-8 预算（自动豁免 `gh pr create --body` 等常规开发命令）。
- 拦截非豁免无损 `.png` 直读与多图连发（单次 `>=5` 张或 10 分钟 `>=6` 张），防止 `>150k` 会话缓存失效引发 3-7 倍首字延迟（TTFT）雪崩。

## 权限、钩子与能力清单

- **申请权限**：`sessions.summary`, `usage.read`, `prompt.attach`, `requests.check`
- **监听生命周期钩子**：`session.turnEnded`, `session.beforeSend`, `session.beforeTool`, `session.permissionRequested`
- **随包便携技能 (`SKILL.md`)**：`ketchup-handoff`

## 可配置设置项（Kettu 原生插件卡片）

- **`enabled`**（启用 Bot 优化，默认 `true`）：在匹配的 Kettu 会话中启用本优化模块。
- **`sessionScope`**（生效会话范围，默认 `"bots_and_automation"`）：默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。
- **`prepareTokens`**（检查点准备阈值，默认 `250000`）：峰值上下文达到此阈值时，提示 Bot 准备收束当前步骤并整理短交接。
- **`handoffTokens`**（强制短交接阈值，默认 `350000`）：峰值上下文达到此阈值时，自动挂载 ketchup <=1,600B 增量交接指引。
- **`handoffBudgetBytes`**（跨 Bot 派单字节上限，默认 `1600`）：跨 Bot 派单与命令行内联 --prompt/--body/--spec 的 UTF-8 字节预算上限。
- **`mediaGuard`**（拦截无损 PNG 与多图连发膨胀，默认 `true`）：拦截非豁免无损 .png 直读与单次 >=5 张（或 10 分钟 >=6 张）多图连发，防止 >150k 会话缓存失效。
- **`strictMode`**（严格拦截模式，默认 `false`）：开启后直接拒绝超限内联派单与多图膨胀调用（关闭时仅弹出确认提醒）。

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/context-guard`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
