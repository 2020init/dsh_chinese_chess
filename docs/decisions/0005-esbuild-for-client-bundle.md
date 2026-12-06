# 0005 · 客户端产物用 esbuild 打包

| 项目 | 内容 |
|---|---|
| 状态 | 已采纳（取代 2026-12-06 当天的"自研打包器"方案） |
| 日期 | 2026-12-06 |

## 背景

DSH 的 UI 插件只加载**一个**浏览器产物（见 [07-client-modules](../design/07-client-modules.md)），所以源码拆文件之后必须有打包步骤。

当天先尝试引入 esbuild，但开发机的出网被一个后台软件拦住了：npm 直连镜像超时，加代理后大二进制下到 1.5 MB 被掐断，`spawn EFTYPE`。为了不中断重构，当时写了一个 130 行的自研打包器顶上。

两小时后它翻车了：拆分时漏导出了 `async function fetchState`，自研打包器只校验"模块存在"，不校验"名字存在"，于是把一个 `undefined` 打进了产物，界面上直接出现「象棋渲染失败 / fetchState is not a function」。

网络问题排除后，`npm install --save-dev esbuild` 用时 **1.2 秒**。

## 选项

| 方案 | 代价 |
|---|---|
| A. esbuild | 一个 devDependency；构建需要 `npm install` |
| B. 自研打包器 | 零依赖，但要自己实现模块图、导出校验、压缩；已经证明会漏校验 |
| C. 不拆文件 | 直接放弃模块化 |

## 决定

选 **A**：

```js
bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'],
external: ['react'],          // 宿主在运行时注入，不能打进产物
```

## 后果

- 构建前需要 `npm install`（只装 esbuild，运行时依旧零依赖）；
- 导入不存在的导出、循环引用、语法错误都在**构建期**失败，不会跑到界面上；
- 产物 51 KB（未压缩）、0 warnings；与重构前的渲染截图逐字节一致；
- 自研打包器已删除，不再维护；`scripts/build-client.mjs` 现在是 57 行的配置 + 三种模式（构建 / `--check` / `--watch`）。

**教训**：工具缺失时先报告再绕路。绕路造出来的东西如果缺少标准工具的基本校验（这里就是"导出是否存在"），它省下的时间会在运行时连本带利还回去。
