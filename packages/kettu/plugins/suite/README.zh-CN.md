# BotStack 模块化套件（土豆姐 pstack / X 提示词版） (`botstack` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的五合一套件

## 方法论溯源与致敬（Origins & Lineage）

无界面五合一聚合元插件，完整汇聚基于**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 工程原则体系与 X 自治 Bot 提示词（含 2026-12-28 三大决定级元技能演进）构建的 5 个正交优化子模块。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- 利用 Kettu 原生 `requires` 一键拉起 `pstack-router`、`context-guard`、`execution-guard`、`prose-diet` 与 `empirical-verify` 5 个子插件；用户亦可只按需单独安装其中任意模块。
- 彻底无界面（0 个 `views` / `slots`）、零专属外部 MCP（0 个外部进程桥接），内置 20 套双语路由剧本、10 个毫秒级常驻沙箱工具与 10 份便携 `SKILL.md`，即装即用优化任意 Bot。
- 通过 `plugins.call` 暴露 `suiteStatus` 与 `lineage`，便于查询当前已激活的按需子模块清单及各模块的 `poteto/pstack` 方法论溯源。

## 权限、钩子与能力清单

- **申请权限**：`plugins.call`
- **依赖子插件 (`requires`)**：`hajimi/botstack-pstack-router`, `hajimi/botstack-context-guard`, `hajimi/botstack-execution-guard`, `hajimi/botstack-prose-diet`, `hajimi/botstack-empirical-verify`

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/suite`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
