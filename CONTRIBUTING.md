# 参与贡献

先说清楚这个项目的边界：**运行时零依赖**，不引棋规库、不引 UI 组件库、不引状态管理。React 由 DeepSeek Harness 的客户端运行时提供。

## 开发环境

| 需要 | 说明 |
|---|---|
| Node.js 20+ | 跑测试用，插件本身用宿主自带的运行时 |
| DeepSeek Harness Desktop | 安装与联调用 |
| Pikafish | 引擎，**不在仓库里**，见 README「准备引擎」 |

## 跑测试

```bash
npm install                            # 只装 esbuild，构建需要
node scripts/build-client.mjs          # 改了 client/src 之后必跑，产物要一起提交
node scripts/build-client.mjs --check  # 只校验产物是否最新（CI 也跑这个）
node test/renderer.mjs                 # 绘制顺序回归（上一手→棋子→箭头→目标→选中）
node test/perft.mjs                    # 规则回归（必须全绿）
node test/engine-check.mjs <pikafish>  # 引擎握手与搜索
node test/host-smoke.mjs               # Host 路由 + 引擎解析（需先配好引擎）
node scripts/check-docs.mjs            # 文档里有没有泄漏本机路径
```

改规则层（`lib/rules.js`）**必须**让 `perft` 的 1~4 层全部对齐，否则 PR 不接受。这是这个项目唯一的强约束。

## 代码结构约定

| 位置 | 放什么 | 不放什么 |
|---|---|---|
| `lib/rules.js` | 纯函数：走法、终局、FEN | IO、状态、依赖 |
| `lib/engine.js` | UCI 子进程封装 | 棋规判断 |
| `index.js` | HTTP 路由、棋局状态、引擎调度 | 渲染逻辑 |
| `client/src/game/` | 几何、摆子解析、纯 SVG 渲染、音效 | React、网络 |
| `client/src/ui/` | 组件、状态、交互 | 合法性判断、渲染细节 |
| `client.js` | **构建产物**，不要手改 | — |

三条硬规矩：

1. **规则只有一份**。客户端不得自己判断合法/非法，只能发意图并展示 Host 的结果；
2. **皮肤只换 token**。`svgBoard()` 里不允许出现 `if (theme === 'A')` 这类分支，新增外观 = 新增 token；
3. **`client/src/game/` 不许 import React**——它必须能被 Node 直接单测（见 `test/renderer.mjs`）。

## 提交

- 改了 `client/src/**` 必须跑 `node scripts/build-client.mjs` 并提交生成后的 `client.js`（CI 会校验）；
- 一个提交做一件事，说明「为什么」而不是「改了什么」；
- 修 bug 时在提交信息里写清触发条件（例：`已选中甲子时点乙子被判为非法`）；
- 改了用户可见行为，同步更新 `CHANGELOG.md`；
- 改了需求或方案，按 `docs/README.md` 的分工更新对应文档——**需求写行为，方案写实现，决策写理由**。

## 文档

四类目录各有边界，别混着写：

| 目录 | 只写 |
|---|---|
| `docs/product/` | 要什么、验收标准 |
| `docs/design/` | 怎么做、参数、权衡 |
| `docs/decisions/` | 一次决策一个文件，**写完不改**（要改就新开一条并标注取代关系） |

文档里不要出现本机绝对路径（以盘符开头的路径、用户主目录路径、临时目录路径），CI 会拦。

## 许可

提交即表示同意以 GPL-3.0 分发（见 [LICENSE](LICENSE)）。不要提交任何第三方商业软件的代码、素材或题库。
