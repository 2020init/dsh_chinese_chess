# 象棋 · DSH 插件

在 [DeepSeek Harness](https://github.com/deepseek-ai) 的右侧栏里下象棋：**人机对局、悔棋免费且不限次数**。

不是网页游戏，也不是单独的应用——它是 DSH 的一个插件（Host 插件 + Client 界面插件），棋盘挂在右侧栏的标签页里，可以和终端、文件、浏览器并排。

> **只是想用这个插件？** 你**不需要编译、不需要 npm、不需要 Node**。仓库里已经带了构建好的 `client.js`，装好引擎、把仓库作为 bundle 安装即可：[跳到安装](#安装)。
>
> **想改代码？** 源码在 `client/src/**`，改完要重新构建：[跳到开发](#开发)。

![木质皮肤](docs/assets/board-wood.png)

三套皮肤（木质 / 扁平 / 宣纸）随选随换，偏好本地持久化：

![三套皮肤](docs/assets/skins.png)

---

## 为什么是"悔棋免费"

主流象棋 App 的悔棋要么看广告、要么消耗道具。这个插件里悔棋就是一个栈操作：**没有次数上限，没有等待，没有广告**。引擎是本地进程，也不产生任何联网请求。

---

## 功能

| 能力 | 状态 |
|---|---|
| 人机对局（Pikafish 本地引擎，四档难度） | ✅ |
| 无限悔棋 / 新局 / 执红或执黑 | ✅ |
| 选中高亮、可走点提示、吃子目标环 | ✅ |
| 上一手轨迹（起点方框 + 终点角标 + 箭头） | ✅ |
| 将军提示、非法着法原因说明 | ✅ |
| 走子 / 吃子 / 将军三种音效（可关） | ✅ |
| 三套皮肤 + 偏好持久化 | ✅ |
| 残局题库、复盘、讲棋 | 📋 未实现（路线图） |
| 对局落盘（刷新后恢复） | 📋 未实现 |

> 现状说明：对局只在内存里，刷新页面或重启 DSH 会回到开局。题库与落盘在后续版本。

---

## 安装

> 这一节是**给使用者**的：全程不需要编译、不需要 `npm install`、不需要 Node。

### 前置

- **DeepSeek Harness Desktop**（本插件在 0.2.2 上开发和验证）
- **Pikafish 引擎**（必须，见下一节）
- **不需要 Node、不需要 npm、不需要构建**——插件的客户端产物 `client.js` 已经提交在仓库里

### 1. 准备引擎

插件**不包含**引擎二进制（GPL 程序，由使用者自行获取）：

1. 打开 https://github.com/official-pikafish/Pikafish/releases/latest
   截至本文档，最新包是 `Pikafish.2026-09-06.7z`（51 MB，**全平台合集**）；
2. 解压（`.7z`，Win11 可直接右键解压，旧系统需装 7-Zip）。解压出来是一个扁平目录：

| 文件 | 大小 | 说明 |
|---|---|---|
| `Pikafish-Windows-x86-64-universal.exe` | 6.6 MB | Windows |
| `Pikafish-Linux-x86-64-universal` | 6.6 MB | Linux |
| `Pikafish-MacOS-universal` | 6.0 MB | macOS |
| `Pikafish-Android-arm64-universal` | 2.3 MB | Android |
| `pikafish.nnue` | 48 MB | 权重，四个平台共用 |
| `Copying.txt` / `NNUE-License.md` | — | GPL 与权重许可 |

3. **只留你要用的那一个可执行文件，和 `pikafish.nnue` 放同一目录**，例如：

```
<任意目录>/pikafish/
├── Pikafish-Windows-x86-64-universal.exe   # 或 linux / macos 对应文件
└── pikafish.nnue
```

> 引擎默认在同目录查找 `pikafish.nnue`，两者分开放会直接启动失败。

没配好时，棋盘上会直接显示一张引导卡（下载链接 + 三步说明 + 「重新检测」），不用去翻文档。

### 2. 安装插件

```bash
git clone https://github.com/2020init/dsh_chinese_chess.git
```

然后在 DSH 里把这个目录作为 bundle 安装（插件管理器 → 安装 → 选择本地目录；也可以让 agent 调用 `install_bundle`，`target` 填该目录路径）。Host 半在安装后会自动激活，**不需要重启 DSH**。

克隆下来的目录**直接就能装**：`client.js` 是构建好的产物，不需要再跑构建脚本。

### 3. 告诉插件引擎在哪

三种方式，任选其一（优先级从高到低）：

| 方式 | 做法 |
|---|---|
| 插件配置 | `config.enginePath` 填绝对路径 |
| 环境变量 | `XIANGQI_ENGINE=/abs/path/to/pikafish` |
| 默认位置 | 把引擎放到插件目录下的 `resources/pikafish.exe`（或 `resources/pikafish`） |

装好后引擎有没有被找到，可以在「⋯ → 引擎」一行看到；也可以用接口自查：

```bash
curl http://127.0.0.1:<DSH 端口>/xiangqi/api/engine/status
```

### 4. 打开棋盘

右侧栏 →「开始」页 →**象棋**卡片。棋盘会作为标签页打开，可停靠、可浮动、可全屏。

---

## 使用

| 操作 | 说明 |
|---|---|
| 点自己的棋子 | 棋子外浮出琥珀色环，棋盘上出现蓝点（空格）/ 蓝环（可吃） |
| 点蓝点 / 蓝环 | 走子；被吃目标会降透明度 |
| 再点同一枚棋子 | 取消选中 |
| 点非法位置 | 该格闪红叉 + 抖动，并给出原因（自将 / 被牵制 / 必须应将 / 不是你的回合） |
| `⋯ → 皮肤` | 木质 / 扁平 / 宣纸 |
| `⋯ → 难度` | 入门 / 初级 / 中级 / 高级 |
| `⋯ → 执方` | 换边会**立即开新局** |
| `⋯ → 音效` | 开 / 关 |
| 悔棋 | 退一步，**不限次数** |

颜色语义固定，三套皮肤通用：**琥珀 = 选中，蓝 = 可走（点＝空格／环＝吃子），墨灰 = 上一手，红 = 将军 / 非法**。

---

## 难度

| 档位 | Pikafish Skill Level | 思考上限 |
|---|---|---|
| 入门 | 0 | 120 ms |
| 初级 | 4 | 300 ms |
| 中级 | 9 | 800 ms |
| 高级 | 20 | 1500 ms |

难度只影响引擎投入的思考量，不限制玩家悔棋。

---

## 目录结构

```
.
├── package.json          # 插件清单：exports / dsh.bundle / dsh.client
├── cordis.patch.yml      # Host 插入点
├── index.js              # Host：/xiangqi/api/* 路由、棋局状态、引擎调度
├── client.js             # Client 构建产物（由 client/src 生成，勿手改）
├── client/src/           # 客户端源码：core / game / themes / ui
├── lib/
│   ├── rules.js          # 规则内核（纯函数，无依赖）
│   └── engine.js         # UCI 子进程封装
├── test/
│   ├── perft.mjs         # 走法生成回归（对齐公开 perft 基准）
│   ├── engine-check.mjs  # 引擎握手与搜索冒烟测试
│   └── host-smoke.mjs    # 路由 + 引擎解析（用假 ctx，不需要 DSH）
├── tools/
│   └── harness.html      # 不开 GUI 也能渲染真实棋盘（供验证/截图）
└── docs/                 # 需求 / 方案 / 决策 / 截图，见 docs/README.md
```

---

## 开发

> **这一节只给要改代码的人看。** 只是使用插件的话，跳过整节——安装不需要编译（见 [安装](#安装)）。

### 构建客户端产物

`client.js` 是**构建产物**，源码在 `client/src/**`（14 个模块）。改完源码必须重新构建并把产物一起提交：

```bash
npm install                            # 首次：只装 esbuild（devDependency）
node scripts/build-client.mjs          # 生成 client.js
node scripts/build-client.mjs --check  # 只校验产物是否最新（CI 用）
node scripts/build-client.mjs --watch  # 开发时监听改动
```

三条约定：

1. **不要手改 `client.js`**——产物的第一行就写着它是由脚本生成的；
2. 使用者不需要构建：产物已在仓库里，克隆即可安装；`npm install` 只对改源码的人有必要；
3. CI 会跑 `--check`，源码改了但产物没提交，构建流水线会红。

打包用 esbuild，`react` 标记为 external（由宿主在运行时注入），所以产物 51 KB、零运行时依赖。设计与取舍见 [`docs/design/07-client-modules.md`](docs/design/07-client-modules.md)、[`docs/decisions/0005-esbuild-for-client-bundle.md`](docs/decisions/0005-esbuild-for-client-bundle.md)。

### 跑测试

```bash
# 渲染层回归：绘制顺序与状态标记（不需要浏览器）
node test/renderer.mjs

# 规则回归：perft 1~4 必须全部对齐（44 / 1,920 / 79,666 / 3,290,240）
node test/perft.mjs

# 引擎冒烟：握手 + 限深搜索 + 限时搜索
node test/engine-check.mjs /path/to/pikafish

# Host 冒烟：把 plugin 路由挂到假 ctx 上，验证引擎能从 resources/ 被找到
node test/host-smoke.mjs

# 文档脱敏检查：文档里不允许出现本机绝对路径或凭据（CI 也会跑）
node scripts/check-docs.mjs
```

渲染层可以不开 DSH GUI 验证：`tools/harness.html` 会加载**真实的** `client.js`，只调用纯函数 `svgBoard()` 出图，三套皮肤并排。

```bash
chrome --headless=new --window-size=980,430 --screenshot=harness.png \
  "file:///<repo>/tools/harness.html"
```

### 文档从哪看起

- 需求：[`docs/product/PRD-game.md`](docs/product/PRD-game.md)
- 方案：[`docs/design/01-architecture.md`](docs/design/01-architecture.md)
- 为什么这么选：[`docs/decisions/`](docs/decisions/)
- 全部索引：[`docs/README.md`](docs/README.md)

---

## 常见问题

**面板显示"引擎未找到"**
没配 `XIANGQI_ENGINE`，且插件目录下也没有 `resources/pikafish[.exe]`。按上面「告诉插件引擎在哪」配置后重新打开标签页。

**引擎启动了但立刻退出**
`pikafish.nnue` 不在可执行文件旁边。Pikafish 找不到权重会直接报错退出。

**点了棋子没反应**
引擎思考期间不响应点击；对局结束后也不响应，点「新局」。

**面板一片空白**
先看诊断日志（插件会写 `dsh-xiangqi.log`），里面有 `client-error` / `client-boundary` 记录。M1.6 起渲染异常会显示「象棋渲染失败 + 重试」，不会再静默空白。

**端口是多少**
插件路由挂在 DSH 的 Web 服务上，端口就是 DSH 界面地址里的那个；页面内的请求走 `window.__DSH_TRANSPORT__.streamBaseUrl`，不需要手动配置。

---

## 许可

- 本插件：**GPL-3.0**（见 [LICENSE](LICENSE)）。
- 引擎：**Pikafish**，独立的 GPL-3.0 程序，**不在本仓库内**，由使用者自行下载。请遵守其许可。
- 权重：`pikafish.nnue` 另有**单独许可**（`NNUE-License.md`，随官方包分发）：仅限合法用途、**未经许可不得商用**。仓库不包含权重。
- 本仓库不包含任何第三方棋类 App 的代码、素材或题库。

---

## English

A Chinese-chess plugin for DeepSeek Harness. It renders a board as a right-sidebar tab: play against a local Pikafish engine with **unlimited free undo**, three selectable skins, move hints, capture targets, last-move trail and check warnings.

The engine binary and its NNUE weights are **not** bundled — download Pikafish yourself and point the plugin at it (`XIANGQI_ENGINE`). Licensed GPL-3.0.
