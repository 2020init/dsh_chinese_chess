# 文档

这个仓库的文档按**用途**分成四类，各自只写自己该写的，避免互相抄。

| 目录 | 写什么 | 不写什么 |
|---|---|---|
| [`product/`](product/) | 用户要什么、验收标准、优先级、明确不做的东西 | 实现细节、文件路径 |
| [`design/`](design/) | 怎么做、数据结构、参数、权衡 | 需求动机、路线图 |
| [`decisions/`](decisions/) | 一次决策一个文件，**写完不改** | 后续修订（改就新开一条并标注取代） |
| [`assets/`](assets/) | 截图、原型图 | 任何文字规范 |

## 索引

### 需求

| 文档 | 内容 | 状态 |
|---|---|---|
| [PRD-game.md](product/PRD-game.md) | 对局：棋盘、选边、悔棋、难度、音效、皮肤 | 已实现，维护中 |
| [PRD-analysis.md](product/PRD-analysis.md) | 分析条：零剧透收起、评分、历史折线、推荐着法、中文记谱 | 已实现，维护中 |
| [roadmap.md](product/roadmap.md) | 里程碑与当前进度 | 维护中 |

### 方案

| 文档 | 内容 |
|---|---|
| [01-architecture.md](design/01-architecture.md) | 宿主 / 客户端 / 规则 / 引擎的分层与数据流 |
| [02-rules-kernel.md](design/02-rules-kernel.md) | 棋盘表示、走法生成、perft 基准 |
| [03-ui-language.md](design/03-ui-language.md) | 状态配色、绘制顺序、几何常量、皮肤 token |
| [04-client-host-bridge.md](design/04-client-host-bridge.md) | DSH 插件如何注册路由与侧栏标签页 |
| [05-notation.md](design/05-notation.md) | 中文记谱：纵线编号、前后子消歧、退化策略 |
| [06-analysis-bar.md](design/06-analysis-bar.md) | 分析条：评分换算、历史折线、补算、PV 推演、推荐箭头 |
| [07-client-modules.md](design/07-client-modules.md) | 客户端模块化：目录、依赖方向、构建 |

### 决策记录

| 编号 | 决策 |
|---|---|
| [0001](decisions/0001-sidebar-tab-not-dock.md) | 棋盘放右侧栏标签页，不放 composer dock |
| [0002](decisions/0002-svg-as-string.md) | 棋盘 SVG 以字符串渲染 |
| [0003](decisions/0003-engine-not-vendored.md) | 引擎不随仓库分发 |
| [0004](decisions/0004-gpl-3.0.md) | 插件采用 GPL-3.0 |
| [0005](decisions/0005-esbuild-for-client-bundle.md) | 客户端产物用 esbuild 打包 |
| [0006](decisions/0006-no-spoiler-eval-history.md) | 默认不剧透评分，改用历史折线看走势 |

## 约定

- 文档语言：中文；文件名用英文小写短横线，方便链接和工具处理。
- 每份文档开头一个元信息表（版本 / 日期 / 状态 / 对应代码）。
- 需求写「行为 + 验收标准」，不写「怎么实现」；方案写「怎么实现 + 为什么」，不重复需求动机。
- 文档里不出现本机绝对路径；写 `<repo>`、`~` 这类占位符。CI 会检查（见 [`scripts/check-docs.mjs`](../scripts/check-docs.mjs)）。
