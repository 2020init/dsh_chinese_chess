// Verifies the Host module boots and resolves the engine from the plugin's own
// `resources/` directory, without touching a running DSH install.
const url = new URL('../index.js', import.meta.url).href
const mod = await import(url)

const routes = new Map()
let cleanup = null
const ctx = {
  effect(fn) {
    const dispose = fn()
    if (typeof dispose === 'function' && !cleanup) cleanup = dispose
    return () => {}
  },
  webServer: {
    register({ path, handler }) {
      routes.set(path, handler)
      return () => routes.delete(path)
    },
  },
}

mod.apply(ctx, {})

const res = {
  status: null,
  headers: null,
  writeHead(status, headers) {
    this.status = status
    this.headers = headers
  },
  end(text) {
    this.body = text
  },
}

const handler = routes.get('/xiangqi/api/engine/status')
if (!handler) throw new Error('engine/status route not registered')
await handler({ method: 'GET', headers: {}, url: '/xiangqi/api/engine/status' }, res)
console.log('routes:', [...routes.keys()].length)
console.log('status:', res.status)
console.log('body:', res.body)

const body = JSON.parse(res.body)
if (!body.available) {
  console.error('FAIL: engine not found via plugin resources/')
  process.exitCode = 1
} else if (!/[\\/]dsh-xiangqi[\\/]resources[\\/]/.test(body.path)) {
  console.error('FAIL: engine path is not plugin-relative:', body.path)
  process.exitCode = 1
} else {
  console.log('OK: engine resolved from plugin resources/')
}

if (cleanup) cleanup()
// the engine is a child process: give it a moment to die, then leave.
setTimeout(() => process.exit(process.exitCode || 0), 300)
