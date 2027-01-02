# BotStack for Kettu (`v1.1.0`)

**面向任意 Kettu Bot 的无界面、零外部定制 MCP、可按需安装的模块化 Bot 优化插件组** —— 完整承袭自 **土豆姐（Lauren Tan / [`@poteto`](https://x.com/poteto)，前 `@potetotes`）** 的 [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) 工程原则体系，以及她在 X 上公开分享的自治 Bot 构建提示词、上下文治理与 **2026-12-28 最新三大决定级元技能（`/design-principles`、`/project-goals`、`/empirical-research`）**。

---

## 为什么采用无界面模块化架构（`v1.1.0`）？

1. **模块化插件组，按需安装**：拆分为 **5 个职责正交的独立 Kettu 子插件**（外加 1 个基于 Kettu 原生 `requires` 的一键聚合元插件 `suite`）。你可以只安装某一个模块（最小权限隔离），也可以按预设组合打包或一键安装全套。
2. **纯粹的 Headless Bot 优化（零多余 UI）**：彻底移除自定义工作台 WebView 页面（零 `views`、零 `slots`）。所有参数直接通过 Kettu 原生插件卡片的声明式 `settings` 调整，运行摘要通过单行 `status.set` 静默展示。
3. **即装即用，零专属外部 MCP 绑定**：零外部 stdio MCP 启动器、零 `process.run` 子进程桥接。所有优化通过 Kettu 沙箱原生生命周期钩子（`session.beforeSend`、`session.beforeTool`、`session.permissionRequested`、`session.turnEnded`）、**10 份随包便携 `SKILL.md`** 与 **10 个毫秒级沙箱内建通用工具**自动生效，**无需任何适配即可直接优化任意用户自己的任何 Bot**。
4. **超过 100 倍（实测 `~400x+` p95）的性能跃升**：完全运行于 Kettu 常驻 JS 沙箱内存，引入预编译策略单遍 DFA、预构建不可变契约模板表、零分配 UTF-8 字节计数、字符码前置过滤扫描器与 MRU/Map 缓存，端到端 `p95` 延迟 `< 0.3 ms`（通过 `@botstack/core` 固定样本 `p95` `reductionPct: 99` 百倍门禁检验）。

---

## 方法论全量映射与致敬（Origins & Full Coverage）

BotStack 的核心理念由 **土豆姐（Lauren Tan / `@poteto`）** 的 `pstack` 插件体系与她在 X 上历次发布的提示词构成。`v1.1.0` 将通用高价值能力与 2026-12 最新演进完整收敛至五个独立子插件：

| 模块目录 (`plugins/<id>`) | 插件标识 (`name`) | 溯源（土豆姐 `pstack` & X 提示词来源） | 对任意 Bot 的核心优化作用 |
| --- | --- | --- | --- |
| [`plugins/pstack-router`](plugins/pstack-router) | `botstack-pstack-router` | `pstack` **24 原则** + **20 套模式剧本** + 完整版 `/reframe` & `/sharpen` + `/in-your-own-words` + `/swarm` + X 2026-12 **`/design-principles`** & **`/project-goals`** & `Embrace the Slop` | 在 `session.beforeSend` 按意图精准挂载 `<=240 B` 契约（对 `/in-your-own-words`、反向采访、`/how`、`/why` 自动锁定只读）；提供 4 个沙箱工具 `pstack_route`、五模式 `reframe_and_sharpen`、`evaluate_project_goals`、`coordinate_work` 与 4 份 `SKILL.md`。 |
| [`plugins/context-guard`](plugins/context-guard) | `botstack-context-guard` | `pstack` **`Guard the Context Window`**、`/ketchup`、`/bro`、`session-pickup`、`pause-safely` + X 单前台决策简报与 **`<=1,600 B` 增量短交接** | 监听 `session.turnEnded` 上下文峰值与压缩断崖（`>150k` 骤降 `<60%`），在跨越准备阈值 (`250k`) / 交接阈值 (`350k`) 时单次注入 `ketchup` 大白话检查点指引；拦截无损 `.png` 直读、多图连发与超 `1,600 B` 内联派单。 |
| [`plugins/execution-guard`](plugins/execution-guard) | `botstack-execution-guard` | `pstack` **`Encode Lessons in Structure`**、`/correct`、`Test Behavior, Not Implementation` + X 2026-12 **`"shift left"`** 四级确定性阶梯 | 30 秒滑动窗口相同工具调用**死循环熔断**；硬阻断命令行内联 API Key / 私钥外泄；拦截高危破坏性命令；保护 `[verify]` 会话测试不被篡改；可选拦截 `@ts-ignore`/`eslint-disable`/`.skip` 注入；单遍 DFA 校验模型策略。 |
| [`plugins/prose-diet`](plugins/prose-diet) | `botstack-prose-diet` | `pstack` **`no-prose`**、**`/no-comments`** (`Comment Sicko`)、**`/unslop`** + [`poteto/brainmaxxing`](https://github.com/poteto/brainmaxxing) + X 四步非结构化文本清债提示词 | 提供 `prose_diet_audit` 审计 `SOUL.md`/`MEMORY.md`/`ROLE.md`/`AGENTS.md`（32 KiB 预算、重复/极性冲突、过期规则、可机械化规则，绝不自动误删判断记忆）与 `code_comment_audit`（清理传染性 workaround 注释、lint 抑制符、死代码与 AI 腔），并守护设定文件写入。 |
| [`plugins/empirical-verify`](plugins/empirical-verify) | `botstack-empirical-verify` | `pstack` **`Prove It Works`**、`Explain the Number`、`benchmark-checklist`、**`/statechart`** + X 2026-12 **`/empirical-research`** & `bug duty` | 在验收/压测回合挂载实证检查单；提供 4 个沙箱工具 `verify_empirically`（强制 `fail -> fix -> pass` 负对照）、`check_benchmark`（固定样本量 `p95`）、`check_judge_family`（异族盲评）与 `audit_statechart`（状态机可达性、死锁/活锁最短反例与 Mermaid 状态图）。 |
| [`plugins/suite`](plugins/suite) | `botstack` | 全套 5 模块聚合元插件 | 零界面聚合包：利用 Kettu 原生清单字段 `requires` 一键声明并拉起上述 5 个子插件，同时支持通过 `plugins.call` 探测当前已启用的按需子模块清单。 |

---

## 按需安装指南（On-Demand Installation）

### 方式一：在 Kettu 中按需安装任意单个模块（推荐）

每个子目录都是完整通过 Kettu `marketplace_check` 校验的独立插件包（`Agent Plugins Schema 1.1.0`，含 `<=60` 视觉列双语简介、步进对齐的 `settings`、`256x256` `assets/icon.png` 以及完整溯源版 `README.md` / `README.zh-CN.md`），只申请该模块自身所需的最小权限：

- **从 GitHub 子目录直接按需安装**：
  - `github:Ricardo121380/botstack/packages/kettu/plugins/pstack-router`
  - `github:Ricardo121380/botstack/packages/kettu/plugins/context-guard`
  - `github:Ricardo121380/botstack/packages/kettu/plugins/execution-guard`
  - `github:Ricardo121380/botstack/packages/kettu/plugins/prose-diet`
  - `github:Ricardo121380/botstack/packages/kettu/plugins/empirical-verify`
  - 或一键安装全套元插件：`github:Ricardo121380/botstack/packages/kettu/plugins/suite`

- **从本地克隆目录按需安装**：
  在 Kettu 中调用 `install_extension`（`kind: "plugin"`），将 `source` 指向 `packages/kettu/plugins/<模块名>` 即可。

### 方式二：按自定义模块子集或预设层级导出独立包

使用 `pack.mjs` 可以将你挑选的模块打包到任意干净目录：

```sh
# 查看所有可用模块
node packages/kettu/src/pack.mjs --list

# 仅按需打包你需要的两个模块（如提示词路由 + 上下文短交接护栏）
npm run pack:kettu -- /tmp/my-kettu-plugins --modules=pstack-router,context-guard

# 按预设打包：minimal（核心3件套）| recommended（功能5件套）| all（含 suite 元插件）
npm run pack:kettu -- /tmp/my-kettu-plugins --preset=minimal

# 默认打包全部模块并生成 botstack-kettu-suite.json 清单索引
npm run pack:kettu -- /tmp/my-kettu-plugins
```

---

## 最小权限矩阵（Least-Privilege Boundaries）

整个插件组 **0 个自定义页面、0 个外部进程权限 (`process.run`)、0 个宿主 Bot 篡改权限 (`bots.manage` / `automation`)**：

| 模块 | 申请的 Kettu 权限 | 附带便携 `SKILL.md` | 沙箱原生工具（可选调用，无需配置 MCP） |
| --- | --- | --- | --- |
| `pstack-router` | `prompt.attach`, `sessions.summary`, `sessions.content`, `tools` | `pstack-principles`, `project-goals`, `reframe-sharpen`, `intent-alignment` | `pstack_route`, `reframe_and_sharpen`, `evaluate_project_goals`, `coordinate_work` |
| `context-guard` | `sessions.summary`, `usage.read`, `prompt.attach`, `requests.check` | `ketchup-handoff` | —（纯自动生命周期护栏） |
| `execution-guard` | `requests.check`, `sessions.summary` | `poteto-execution-discipline` | —（纯自动生命周期护栏） |
| `prose-diet` | `tools`, `requests.check`, `sessions.summary` | `no-prose-diet`, `no-comments-unslop` | `prose_diet_audit`, `code_comment_audit` |
| `empirical-verify` | `tools`, `prompt.attach`, `sessions.summary` | `empirical-verify`, `empirical-research` | `verify_empirically`, `check_benchmark`, `check_judge_family`, `audit_statechart` |
| `suite` | `plugins.call` | —（通过 `requires` 引用上述 5 模块） | — |

所有模块在 Kettu 插件设置页均内置 **`生效会话范围 (sessionScope)`** 开关：
- `Bots, Tasks & Routines`（默认：自动优化所有 Bot 主会话、Bot 子工作、工作流任务与定时例程）
- `Bots only`（仅作用于 `bot_main` 与 `bot_work`）
- `All sessions`（同时覆盖个人交互会话）

---

## 性能架构与 `>100x` 实测基准（Empirical Benchmark）

遵循 `poteto/pstack` 的 **`Explain the Number`** 与 **`benchmark-checklist`** 规范，通过 `@botstack/core` 的固定样本量最近秩 `p95` 门禁（`reductionPct: 99`，即要求候选版 `p95 <= 基线 p95 / 100`，失败计为 `null` 而非 `0ms`，采用 AB/BA 交替平衡采样消除顺序抖动）进行实测验证：

1. **架构级零子进程常驻沙箱化**：旧版 `0.2.0` 每次操作需通过 `process.run` 拉起冷子进程加载 TypeScript 模块与磁盘 JSON（单次 `p95 ~ 125–280 ms`）；`v1.0.0` 将纯 ES2022 引擎按模块裁剪内联至常驻 Kettu VM 沙箱（零 `Buffer`/`process`/文件 I/O，单次完整多插件流水线 `p95 ~ 0.25–0.30 ms`，**提速 `~400x+`**）。
2. **算法级热路径优化**：
   - **单遍预编译策略自动机 (`compilePolicy`)**：仅在设置变更时编译合并版 `fastRe`，99% 合规命令单次 C 层 DFA 扫描即可快速放行（`~300 ns`），消除逐次 `new RegExp` 与按行切分开销。
   - **文档级前置过滤 (`proseDietAudit`) + 预构建契约模板 (`pstackBrief`)**：先以 C 层单遍关键词与非 ASCII 探针排除无密钥/无路径/无过期日期的常规文档并复用单次 `toLowerCase()` 缓冲，在**每轮输入全部唯一、零跨轮缓存命中**的公平条件下，同进程 200 轮热循环吞吐亦提升 **`~28x–35x`**（重复读取常驻文件时另有 8 槽环形快表 O(1) 命中）。
   - **有界双层循环指纹 (`toolSignature`)**：对 `<=16 KiB` 命令执行 4 路展开全字符零盲区双 32 位哈希，对 `>16 KiB` 超大载荷采样首尾与 16 组 4 字符窗口指纹并在命中后执行原生原串相等校验，既避免对百 KB 代码写入执行全量 `JSON.stringify` + SHA-256，又彻底杜绝不同长命令碰撞误熔断。

在本地随时复现实测报告与百倍门禁断言：

```sh
# 重新生成并校验 6 个模块化插件（零漂移 + @kettuai/plugin-api 严格类型检查）
npm --prefix packages/kettu run build
npm --prefix packages/kettu run check

# 运行完整沙箱功能测试、对抗边界测试与 >=100x p95 门禁测试
npm --prefix packages/kettu test

# 打印双维度实测基准报告（支持 --json）
npm --prefix packages/kettu run bench
```
