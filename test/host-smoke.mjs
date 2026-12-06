// Verifies the Host module boots and resolves the engine from the plugin's own
// `resources/` directory, without touching a running DSH install.
import { resolve } from 'node:path'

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
const root = resolve('.')
if (!body.available) {
  console.error('FAIL: no engine found — set XIANGQI_ENGINE or put Pikafish in resources/')
  process.exitCode = 1
} else if (process.env.XIANGQI_ENGINE) {
  // An explicit override is allowed to live anywhere.
  console.log('OK: engine resolved from XIANGQI_ENGINE')
} else if (!resolve(body.path).startsWith(root)) {
  console.error('FAIL: default resolution should stay inside the package, got:', body.path)
  process.exitCode = 1
} else {
  console.log('OK: engine resolved from the package resources/ directory')
}

/* ------------------------------------------------------- analysis route --- */

async function call(path, query = '') {
  const res2 = {
    writeHead(status) {
      this.status = status
    },
    end(text) {
      this.body = text
    },
  }
  const route = routes.get(path)
  if (!route) throw new Error(`${path} route not registered`)
  await route({ method: 'GET', headers: {}, url: path + query }, res2)
  return JSON.parse(res2.body)
}

if (body.available) {
  const analysis = await call('/xiangqi/api/analyze', '?ms=300')
  const summary = {
    ok: analysis.ok,
    side: analysis.side,
    redScore: analysis.redScore,
    mate: analysis.mate,
    depth: analysis.depth,
    bestMove: analysis.bestMove,
    pvText: analysis.pvText,
    elapsedMs: analysis.elapsedMs,
  }
  console.log('analyze:', JSON.stringify(summary))

  const problems = []
  if (!analysis.ok) problems.push('route did not return ok')
  if (analysis.side !== 'r') problems.push(`expected red to move, got ${analysis.side}`)
  if (typeof analysis.redScore !== 'number' && analysis.mate === null) problems.push('no score and no mate')
  if (!Array.isArray(analysis.pvText) || analysis.pvText.length === 0) problems.push('empty pvText')
  if (analysis.pvText && analysis.pvText.some((t) => typeof t !== 'string' || t.includes('→'))) {
    problems.push(`pvText contains a coordinate fallback: ${JSON.stringify(analysis.pvText)}`)
  }
  if (problems.length) {
    console.error('FAIL: analyze —', problems.join('; '))
    process.exitCode = 1
  } else {
    console.log(`OK: analyze returned ${analysis.pvText.length} notation moves`)
  }
}

if (cleanup) cleanup()
// the engine is a child process: give it a moment to die, then leave.
setTimeout(() => process.exit(process.exitCode || 0), 300)
