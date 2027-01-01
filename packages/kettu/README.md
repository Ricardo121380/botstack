# BotStack for Kettu 0.2.0

本地插件和独立运行时安装在制作工作区所在的 Mac。打开 Kettu 侧栏的 **BotStack**，或搜索 **打开 BotStack**。列表概览适用于无法显示自定义页面的客户端。空配置的仓库副本不接管任何任务。

## 工作台

| 页面 | 可以做什么 |
| --- | --- |
| 收件箱 | 搜索任务，处理等待和失败，查看工作台最近 40 次派单的状态、用时和会话。已知输入峰值达到策略阈值时提示交接。 |
| 团队派单 | 核对 7 个角色的 Skill、MCP、模型和 24 个 Worker。选择工程与角色，写入本轮增量，复核后再派单。 |
| 项目黑板 | 读取 STATE.json 和 DECISIONS.md 或 LAB 状态。查看原话、门禁、锁定、交付物，检索、续办或预览检查点。 |
| 记忆管理 | 查看迁移覆盖率、索引和撤回记录。登记来源、预览差异、同步、暂停、恢复、审批、驳回和撤回。 |
| 工作流程 | 打开小说动画、歌词像素 MV、Cycles LAB 或随剪的原生工作流草稿。查看例程与预检结果，按需确认重试。 |
| 分析计划 | 使用 21 个本地分析工具。核对项目近 7 天的模型用量和工具发现、调用、失败与回执数。 |

黑板由工程原有的单写入程序维护。工作台只生成交接点提案，保留原始签字，不自动追加决策。状态与决策投影不一致、策略过期或版本变动时阻止相应写入与派单。LAB 走单独的审批流程。盲审角色没有项目记忆检索接口，读取黑板时强制使用盲审视图。审批、撤回和同步会改变已登记的 Hindsight 数据，确认前应核对具体工程、来源和版本。

### 历史台账的兼容与恢复

单写入程序、工作台、MCP 和索引器必须按相同规则重放 `DECISIONS.md`。历史修正只在明确批准后作为 `checkpoint` 追加。读取时核对事件序号、原决策 ID、替代关系、原话和推导约束的摘要。修正只在内存中生效，原事件继续留在台账。普通重复 ID、失效的修正摘要和版本断档仍会阻止派单。新决策每次只给 `--supersedes` 一个 ID，需要替代多条时重复该参数。

新部署若使用未适配的工程写入程序，先运行 `python3 -B host/prepare_writer.py ORIGINAL_WRITER NEW_FILE` 在新文件中准备适配版本。核对差异，在历史备份上重放后再由项目维护者切换。适配后的 `scripts/episode_state.py` 与相邻 `kettu/history.py` 配套。打包时同时生成独立运行时的 `src/history.ts`。已经追加修正的工程必须保留对应读取器，避免只回滚程序而让旧规则误读现有台账。

复验已归档的成片时，先核对签字、候选母版和正式交付的 SHA-256。将验收日志和检查产物放在独立的 `qa/` 子目录。重新跑 G5 时指定最终 MP4、新报告目录和原分镜表，禁用轮转和覆盖。独立质检只接收匿名成片、压缩审图包、规定的检查材料，以及由同一成片通过 `make_black_audio_mp4.sh` 生成的黑底听音件。分别保存实际 Kettu 请求标识、返回结论和黑板版本回执。一次历史复验不能代替新版本的用户签字。

## 开发与构建

从本目录执行。构建用 Node.js 24+，测试用 Kettu 提供的 API 类型、TypeScript、Python 3.9+。工作台无第三方前端资源。

```sh
npm run check
node --check sh.kettu/ui/app.mjs
node --test
python3 -B -m unittest discover -s test
```

用 `node host/pack.mjs NEW_DIRECTORY --plugin` 生成不含现场身份的检查包。构建器从 monorepo 的 `@botstack/core`（`packages/core/src/`）与 `packages/kettu/runtime/` 组装独立运行时，排除旧客户端、命令行与数据库适配器。部署后只用本包、现有项目资料、Kettu、本机 Node 和 Python，以及已有 Hindsight 服务。项目的历史目录名 `tools/orca-bots` 保持不变，以保留锁定的路径、工程 ID 和策略指纹。查阅 [运行时说明](runtime/README.md) 了解参数与独立测试。

在制作机配置私有版本时使用 `python3 -B stage.py PROJECT MAPPING.json NEW_DIRECTORY --roles ROLES.json`。映射为数组，每项包含例程 id、归属 bot 和预检 check。ROLES.json 以七个 Kettu Bot ID 为键，每项描述 name、key、role、profile、skills、model 和 effort。不可用旧策略中的历史 ID 或 homeDir 建立绑定。不要将现场映射、凭据、记忆、备份或生成的私有包提交到仓库。

- 安装目录为项目下的 `tools/orca-bots/kettu`。从其中的 `plugin/` 安装本地 Kettu 扩展。引导器默认使用 `/opt/homebrew/bin/node` 和 `/usr/bin/python3`。保留现有 `active.json` 和 `state/`。核对 `proposed.json` 的文件摘要后才可登记相应预检。
- 七个角色按本机绑定共用六种启动器。总制片用 coordination，编剧用 writing，音频与画师用 evidence，质检用 verification，宣发用 publishing，调研用 research。角色 Skill、MCP 的增删和账户配置由 Kettu 的 Bot 管理界面处理。现有长会话可能沿用之前启动的连接。
- 独立数据目录为 `~/Library/Application Support/BotStack/memory`。保留 registry、manifest、proposals、last-autosync 和 roles 五个 JSON 文件及其权限。迁移核对使用 migration-index.json 的去重行摘要。policy-files.json 将各角色映射到自己的已索引规则文件。后台只缓存匿名的待处理计数和标识，超过五分钟未刷新就提示不可用。
- 模型统计只汇总 Kettu 计入该项目的用量，费用为已知费率估算。MCP 按权限组记录时间、工具名和成功状态，含验收调用，不记录参数与正文。交接记录从本版本开始，不导入旧客户端会话。输入峰值只取关联会话最近一轮的报告，未提供窗口大小时只按绝对阈值提示，不推算占比。历史工具调用和压缩事件不补造。
- 本地策略同步先用 `scripts/sync_policy_to_bots.sh --verify-conflicts` 核对。经明确授权更新全局规则时，`--append-memory` 和可重复的 `--supersede` 先预览，每条替换必须唯一命中带策略标记的规则。复核后原参数附加 `--apply` 和摘要才会备份、校验、写入。失败会尝试恢复本次已写的文件。已加载的会话不会自动重读新规则。

## 预检与恢复

7 项预检登记在本地插件，原生例程保留原归属、权限与时间表达式，自动触发保持关闭。其他开启的原生例程沿原有计划运行。新封卷自动备发保持禁用。Kettu 需要保持运行，错过的分钟不补跑。每次唤醒只检查已登记脚本，当分钟先加锁和记录，再执行。退出码 1 且无诊断时跳过模型。退出码 0 生成短时单次回执，再请求一次运行。任务开头须先执行 `preflight.py consume`，不得重复执行预检。提交不代表业务成功。

从项目根目录执行以下只读验收。

```sh
python3 -IB tools/orca-bots/kettu/bridge.py coverage
python3 -IB tools/orca-bots/kettu/bridge.py sync --dry-run --json
bash tools/orca-bots/scripts/register_automations.sh --check
python3 -B tools/orca-bots/scripts/doctor.py --json
```

回滚前暂停插件唤醒并检查在途任务。使用制作机 `~/Library/Application Support/BotStack/backups/` 中升级前的目录、两个兼容启动器、项目文件和原始提示词。先比对升级后的新记忆和回执，保留新增内容与撤回标记。通过 Kettu 原生管理恢复受影响的提示词和本地插件，避免覆盖整个例程库。重载后复核角色绑定、工作台、预检与实际召回。不自动回滚远端已确认的记忆操作。
