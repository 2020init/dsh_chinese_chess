# 方案：客户端模块化与构建

| 项目 | 内容 |
|---|---|
| 版本 | v1.0 |
| 日期 | 2026-12-06 |
| 状态 | 已实施 |
| 对应代码 | `client/src/**` → `client.js`（构建产物） |

## 1. 约束：客户端只有一个产物

DSH 的 UI 插件在浏览器里只加载一个文件：

> "The browser artifact registers a lazy factory whose id equals the package name. React comes from the browser module table... For compiled sources, use the deployment's Client build tooling to emit this format."

也就是说 `exports["./client"]` 指向的必须是一个自包含产物，工厂里的 `require` 是宿主模块表（React 等），**不会解析本地相对路径**。

结论：源码要拆，就必须在构建期合并回一个 `client.js`。这决定了本项目的目录形态——**源码在 `client/src/`，产物是仓库根部的 `client.js`，产物提交进仓库**（使用者克隆即可安装，不需要构建）。

## 2. 目录与依赖方向

```
client/
├── src/
│   ├── entry.js               # 唯一入口：接 React、装错误钩子、注册侧栏标签
│   ├── core/
│   │   ├── api.js             # base/api/report + 全局错误钩子
│   │   ├── constants.js       # 时间常量、存储键、状态配色、棋子字形
│   │   ├── prefs.js           # localStorage 读写（容错）
│   │   ├── react.js           # 宿主注入的 React（live binding）+ h()
│   │   └── store.js           # 棋局快照 pub/sub
│   ├── game/
│   │   ├── geometry.js        # 棋盘几何、坐标换算、uci↔square
│   │   ├── position.js        # FEN 摆子解析（只用于显示）
│   │   ├── renderer.js        # 纯 SVG 渲染：字符串进、字符串出
│   │   └── sound.js           # WebAudio 短音
│   ├── themes/
│   │   └── index.js           # 三套皮肤 token
│   └── ui/
│       ├── BoardPanel.js      # 状态、副作用、交互、组装
│       ├── Boundary.js        # 渲染错误兜底
│       └── useGameState.js    # 订阅快照的 hook
└── client.js                  # 构建产物（生成的，勿手改）
```

依赖方向是单向的，不允许回环：

```
entry → ui → { game, themes, core }
game  → { geometry, position }   纯函数，不碰 React
core  → 不依赖任何 UI
```

三条硬规矩：

1. `game/`、`themes/` 里**不许 import React**——它们必须能被 Node 直接单测；
2. `ui/` 里不写算法；合法性、评分、记谱都在 Host；
3. `core/` 不引用任何 `game/`、`ui/` 的东西。

## 3. React 怎么进来

产物是 IIFE，模块在 React 到位之前就已求值，因此不能 `import React from 'react'`。做法：

```js
// core/react.js
export let React = null
export function setReact(value) { React = value }
export function h(...args) { return React.createElement(...args) }
```

`entry.js` 在工厂里先 `setReact(require('react'))`，之后所有组件通过这个 live binding 取用。

**例外**：`Boundary` 需要一个 `class extends React.Component`，而基类在模块求值时还不存在。所以它导出的是工厂 `makeBoundary()`，在 `setReact` 之后调用一次。

## 4. 构建

```bash
node scripts/build-client.mjs          # 生成 client.js
node scripts/build-client.mjs --check  # 只校验产物是否最新（CI 用）
```

- 输入 `client/src/entry.js`，输出仓库根目录的 `client.js`；
- 输出是一个 IIFE，内含极小的模块表（`__define` / `__require`），入口在末尾执行；
- 产物顶部带一行 `generated` 注释；
- 产物提交进仓库；CI 重新构建并 `git diff --exit-code client.js`，防止改了源码忘了构建。

**打包器是自己写的，约 130 行、零依赖。** 原因是它支持的语法就是本项目用的那一个子集：

| 支持 | 说明 |
|---|---|
| `import { a, b } from './x.js'` | 命名导入，允许多行 |
| `import X from './x.js'` | 默认导入（只有 `BoardPanel` 用到） |
| `export const/let/function/class` | 命名导出 |
| `export default function Name()` | 默认导出 |

遇到子集之外的写法（`export { ... }`、裸模块、未解析的 `import`）构建会**直接失败并指出文件**，不会产出半成品。原因见 [ADR-0005](../decisions/0005-own-client-bundler.md)。

## 5. 这样拆换来了什么

| 之前 | 之后 |
|---|---|
| 渲染器只能靠截图看对错 | `test/renderer.mjs` 直接断言**绘制顺序**：上一手 → 棋子 → 推荐箭头 → 目标 → 选中。这正是"吃子目标被棋子盖住"那个 bug 的回归防线 |
| 点击坐标的 `- EXP` 偏移散在大文件里 | 只在 `game/geometry.js` 与 `ui/BoardPanel.js` 各一处 |
| 改分析条要滚 1300 行 | 打开 `ui/AnalysisBar.js` 即可（下一步拆出） |
| 三套皮肤 token 和渲染逻辑混在一起 | `themes/index.js` 纯数据，`game/renderer.js` 只读 token |

## 6. 尚未拆完的部分

`ui/BoardPanel.js` 目前仍是"状态 + 交互 + 全部 UI"（约 850 行）。下一批把它按块拆开，每块只接受 props：

| 目标文件 | 内容 |
|---|---|
| `ui/BoardView.js` | SVG 挂载与点击坐标换算 |
| `ui/AnalysisBar.js` | 分析条、深度/箭头设置、评分色条 |
| `ui/SettingsMenu.js` | 头部 `⋯`：皮肤、难度、执方、音效 |
| `ui/EngineGuide.js` | 缺引擎引导卡 |
| `ui/Chrome.js` | 头部、横幅、底栏三个小部件 |

拆完 `BoardPanel.js` 预计降到 ~300 行，只保留状态与编排。
