# BotStack · 执行与策略护栏 (`botstack-execution-guard` v1.1.0)

> 基于土豆姐 poteto/pstack 与 X 提示词的执行安全护栏

## 方法论溯源与致敬（Origins & Lineage）

落地**土豆姐（Lauren Tan / `@poteto`，前 `@potetotes`）**的 `pstack` **`Encode Lessons in Structure`**、**`Attack the Premise`**、**`Boundary Discipline`**、`/correct` 以及她 2026-12 在 X 上提出的 **`"shift left"`** 四级确定性工程护栏。

- **原始灵感与方法论作者**：**土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** —— [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 24 条工程原则与技能体系，以及她在 X 上公开分享的自治 Bot 提示词、上下文治理与 2026-12 三大决定级元技能实践。
- **架构形态**：纯无界面（Headless，0 个 `views` / `slots`）、零外部定制 MCP（0 个 `mcp.json` / `process.run`），直接运行于 Kettu 常驻沙箱内存，即装即用优化任意用户自己的任何 Bot、工作流任务与定时例程。

## 核心优化能力

- 基于 O(1) 有界采样指纹（`toolSignature`）的 30 秒滑动窗口重复工具调用死循环熔断，并对常规分段读取、多处编辑与检索工具精准免误报。
- 始终硬阻断命令行内联明文凭证或私钥外泄，并拦截 `rm -rf /`、`git reset --hard`、`git push --force` 等高危破坏性命令。
- 在 `[verify]` 会话硬性禁改测试，支持可选开启 Shift-Left 抑制符拦截（`guardSuppressions` 拦截 `@ts-ignore`/`eslint-disable`/`.skip` 注入），并通过单遍预编译 DFA 校验模型与参数策略。

## 权限、钩子与能力清单

- **申请权限**：`requests.check`, `sessions.summary`
- **监听生命周期钩子**：`session.created`, `session.renamed`, `session.archived`, `session.beforeTool`, `session.permissionRequested`
- **随包便携技能 (`SKILL.md`)**：`poteto-execution-discipline`

## 可配置设置项（Kettu 原生插件卡片）

- **`enabled`**（启用 Bot 优化，默认 `true`）：在匹配的 Kettu 会话中启用本优化模块。
- **`sessionScope`**（生效会话范围，默认 `"bots_and_automation"`）：默认作用于所有 Bot 与自动化任务/定时例程，也可扩展至全部交互会话。
- **`loopLimit`**（重复工具调用熔断阈值（30 秒窗口），默认 `4`）：当 Bot 在 30 秒内连续重复完全相同的工具调用达到此阈值时自动熔断。
- **`blockDestructive`**（拦截高危 Git 与文件系统破坏命令，默认 `true`）：自动拦截 rm -rf /、git reset --hard、git clean -f、git push --force 等不可逆操作。
- **`blockSecrets`**（阻断命令中的内联密钥与私钥泄露，默认 `true`）：硬阻断包含明文 API Token (sk-, ghp_, AKIA...) 或私钥头的工具命令。
- **`protectTests`**（在全部目标会话中保护测试文件不被篡改，默认 `false`）：带 [verify]/仅验证 标题的会话始终禁止改测试；开启此项后在所有目标会话中保护测试文件。
- **`guardSuppressions`**（拦截命令行注入 lint/type 抑制符与 .skip（Shift Left），默认 `false`）：开启后拦截通过命令行写入 @ts-ignore、eslint-disable、# noqa 或 test.skip 的绕过行为。
- **`bannedModels`**（禁用模型列表（逗号分隔），默认 `""`）：可选填禁止 Bot 调用或派单的已淘汰模型名（逗号分隔）。
- **`bannedEfforts`**（禁用推理强度（逗号分隔），默认 `"max, ultra"`）：禁止常规自治 Bot 使用的超高消耗推理档位。
- **`bannedRules`**（禁用指令短语（逗号分隔），默认 `""`）：可选填禁止在命令中出现的特定参数或短语。
- **`strictMode`**（严格拦截模式，默认 `false`）：开启后对死循环、测试修改与策略冲突直接拒绝执行（密钥外泄始终直接拒绝）。

## 按需安装（On-Demand Modular Suite）

本插件可单独按需安装（`github:ricardo121380/botstack/packages/kettu/plugins/execution-guard`），也可与 BotStack 其余无界面模块（`pstack-router`、`context-guard`、`execution-guard`、`prose-diet`、`empirical-verify` 或一键聚合包 `suite`）自由组合。源码仓库：https://github.com/Ricardo121380/botstack
