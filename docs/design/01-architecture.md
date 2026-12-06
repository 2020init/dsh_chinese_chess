# 方案：整体架构

| 项目 | 内容 |
|---|---|
| 版本 | v1.0 |
| 日期 | 2026-12-06 |
| 状态 | 已实现 |

## 1. 分层

```
┌──────────────────── Client（浏览器，DSH 侧栏标签页）────────────────────┐
│  client.js                                                             │
│    ├─ Board          对局交互、选中/目标、防抖、音效                     │
│    ├─ svgBoard()     FEN → SVG 字符串（纯函数，可在 harness 里单测渲染） │
│    ├─ THEMES         三套皮肤 token                                    │
│    ├─ Boundary       渲染错误兜底                                       │
│    └─ SettingsPopover 皮肤 / 难度 / 执方 / 音效                         │
└───────────────────────────────┬────────────────────────────────────────┘
                                │ HTTP（同源 fetch，走 DSH Web 服务）
┌───────────────────────────────┴────────────────────────────────────────┐
│  Host（Node）index.js                                                   │
│    ├─ 路由      /xiangqi/api/{state,legal,move,undo,new,settings,       │
│    │             engine/status,engine/move,explain,report}              │
│    ├─ 状态      game = { state, history, lastMove, humanSide }          │
│    ├─ 规则      lib/rules.js（纯函数，无 IO）                            │
│    └─ 引擎      lib/engine.js（UCI 子进程，串行搜索队列）                │
└───────────────────────────────┬────────────────────────────────────────┘
                                │ stdio（UCI 文本协议）
                        ┌───────┴────────┐
                        │   Pikafish     │  用户自备，不在仓库内
                        └────────────────┘
```

## 2. 职责边界

| 谁 | 负责 | 不负责 |
|---|---|---|
| Client | 渲染、点击命中、动画、音效、偏好（localStorage） | **不判断合法性**、不评估强弱 |
| Host | 棋局状态、合法性、悔棋栈、引擎调度、难度 | 不关心像素与布局 |
| 规则内核 | 走法生成、将军/将死/困毙、FEN 读写 | 无 IO、无状态、无依赖 |

客户端只发「意图」（`from`/`to`），合法性由 Host 裁决；被拒绝时客户端再请求 `/explain` 拿原因，而不是自己猜。这样规则只有一份实现。

## 3. 关键接口

| 路由 | 方法 | 说明 |
|---|---|---|
| `/xiangqi/api/state` | GET | 当前局面、轮到谁、将/死/胜、`lastMove`、`humanSide`、`engineReady` |
| `/xiangqi/api/legal?from=` | GET | 该格棋子的全部合法目标 |
| `/xiangqi/api/move` | POST `{from,to}` | 走子；非法返回 400 + 现状 |
| `/xiangqi/api/undo` | POST `{count}` | 悔棋 N 步 |
| `/xiangqi/api/new` | POST `{side}` | 新局 |
| `/xiangqi/api/settings` | POST `{difficulty,mode}` | 难度 / 模式 |
| `/xiangqi/api/engine/status` | GET | 引擎是否可用、路径、名称 |
| `/xiangqi/api/engine/move` | POST `{difficulty}` | 让引擎走一步，返回着法 + 深度 + 评分 + 耗时 |
| `/xiangqi/api/explain?from=&to=` | GET | 这步为什么不合法：`not-your-turn` / `self-check` / `must-resolve-check` / `no-legal-moves` / `illegal-target` |
| `/xiangqi/api/report` | GET/POST | 客户端诊断日志（渲染异常、tab 注册失败） |

坐标一律用 `a0`~`i9` 的 UCI 记法：`file` 为 `a`~`i`，`rank` 为 `0`~`9`，与引擎一致，避免两套坐标互转出错。

## 4. 状态与生命周期

- 棋局**只在内存**：`newGame()` 建 `game` 对象；`history` 就是悔棋栈，每项记录 `{ move, piece, captured }`，悔棋时反做着法；
- 引擎进程**懒启动**：第一次需要时才 spawn，`quit()` 绑定在插件卸载的 effect 清理里；
- 引擎搜索**串行**：`UciEngine` 内部维护 promise 队列，避免两次 `go` 交错污染输出；
- 插件激活时做一次**规则自检**（perft(2)=1920），不通过就拒绝加载，而不是带着错误规则对外服务。

## 5. 错误处理

| 层 | 机制 |
|---|---|
| 渲染 | `Boundary` 捕获组件异常，显示「象棋渲染失败 + 重试」，并把堆栈写进日志，避免整块侧栏空白 |
| 网络 | 每次请求 `.catch()` 降级为提示，不抛到 React 树里 |
| 引擎 | 启动失败 / 未配置 → `/engine/status` 返回 `available:false`，客户端显示引导卡 |
| 诊断 | 客户端 `window.error` / `unhandledrejection` 上报到 Host，写进 `dsh-xiangqi.log`（临时目录） |

## 6. 依赖策略

运行时零依赖：不引棋规库、不引 UI 库、不引状态管理库。React 由 DSH 客户端运行时提供。

原因：插件要给宿主让路——多一个依赖就多一份版本冲突风险，而这个插件需要的只是一个棋盘和一次 HTTP 调用。
