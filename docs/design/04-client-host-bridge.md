# 方案：插件与宿主的桥接

| 项目 | 内容 |
|---|---|
| 版本 | v1.0 |
| 日期 | 2026-12-06 |
| 状态 | 已实现（结论经过实测） |
| 对应代码 | `package.json`、`cordis.patch.yml`、`index.js`、`client.js` |

写给想用 DeepSeek Harness（DSH）做插件的人。这里记的是**实测结论**，不是推测。

## 1. 一个 DSH 插件的构成

插件就是一个 npm 包，靠 `package.json` 里的三段声明被宿主识别：

```json
{
  "exports": { ".": "./index.js", "./client": "./client.js" },
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "platform": "web",
      "immediately": true,
      "inject": ["@deepseek-ai/dsh-client-ui-conversation"]
    }
  }
}
```

| 字段 | 作用 |
|---|---|
| `exports["."]` | Host 半（Node），由 `cordis.patch.yml` 插入宿主插件树 |
| `exports["./client"]` | Client 半（浏览器），由宿主的模块加载器按需加载 |
| `dsh.client.platform` | 只在 Web 客户端加载 |
| `dsh.client.immediately` | 页面启动即加载，不等首次交互 |
| `dsh.client.inject` | 声明依赖的宿主 UI 能力模块 |

`cordis.patch.yml` 决定 Host 半以什么 id 挂载：

```yaml
- insert:
    - id: xiangqi
      name: '@local/dsh-xiangqi'
      config: {}
```

## 2. 通信：没有 RPC，只有 HTTP

**结论：第三方插件无法注册 Typert Remote 命名空间**（能力集在 DSH 构建期固定）。可行的通道是复用它自己的 Web 服务：

```js
// Host：注册精确路径
ctx.effect(() => ctx.webServer.register({
  kind: 'exact',
  path: '/xiangqi/api/state',
  handler: (req, res) => { /* ... */ },
}))
```

三条必须遵守的约束：

1. **命名空间**：所有路由用一个前缀（本项目 `/xiangqi/`），重复注册会抛错；
2. **CORS**：桌面端页面 origin 是 `dsh-app://app`，与 `http://127.0.0.1:<port>` 不同源，必须回 `access-control-allow-origin` 并处理 `OPTIONS` 预检；
3. **基地址**：客户端不能写死端口，用宿主注入的
   `window.__DSH_TRANSPORT__.streamBaseUrl`。

## 3. 客户端如何加载

`client.js` 不会被打包进宿主，而是由宿主按约定执行：

```js
window.__ModuleLoader__.load({
  id: '@local/dsh-xiangqi',
  factory(require) {
    const React = require('react')   // 只保证宿主模块可 require
    // ... 返回 { inject: [...], apply(ctx) {} }
  },
})
```

两个限制直接影响了设计：

- `require` 只对宿主已知的模块可靠，**本地相对路径 require 未经验证**，所以渲染器不能拆成独立文件（见 [ADR-0002](../decisions/0002-svg-as-string.md)）；
- 组件是懒加载的，页面里抛出异常不会出现在 agent 可见的控制台，因此需要自己上报（见 §5）。

## 4. 侧栏标签页

棋盘是一个右侧栏标签页，两步注册：

```js
ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (sub) => {
  sub.effect(() => sub.sidebarRightTabs.register({
    id: '@local/dsh-xiangqi/tab',
    kind: 'xiangqi',
    title: () => '象棋',
    guide: [{ order: 30, title: () => '象棋', description: () => '和引擎下一盘，悔棋免费' }],
    keepMounted: true,
  }))
  sub.effect(() => sub.slots.register(
    { name: 'sidebar.right.pane.tab', key: '@local/dsh-xiangqi/tab' },
    Tab,
  ))
})
```

三个坑：

1. `guide` 是**数组**，每项的 `title` / `description` 必须是**函数**。写成字符串或整个写成对象，会让「开始」页整块空白——而且不会报错，只是白屏；
2. 注册必须包在 `try/catch` 里：一个注册失败不应该连累侧栏自己的引导页；
3. 组件身份要稳定（用顶层函数而不是每次 `apply` 新建匿名函数），否则会反复重挂载。

## 5. 可观测性

插件在浏览器里跑，出错时：

- 组件抛错 → `Boundary` 显示兜底 UI，避免整块区域空白；
- 全局 `error` / `unhandledrejection` → 通过 `/xiangqi/api/report`（`Image` 请求，无需 CORS 预检）写进 Host 侧日志；
- 日志路径用 `os.tmpdir()`，不写死用户目录。

浏览器自身的 `ResizeObserver loop` 告警是无害的，已在钩子里过滤，避免淹没真实错误。

## 6. 版本与重载

- 改了 `client.js`：页面刷新即生效（无需重装）；
- 改了 Host 半（`index.js` / `lib/`）：需要重新安装 bundle 才会重新激活，不需要重启 DSH；
- 插件以符号链接方式装在 profile 的 `node_modules` 下时，改源码即改运行时，配合刷新即可迭代。
