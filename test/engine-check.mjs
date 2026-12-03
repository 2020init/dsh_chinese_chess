// Engine smoke test: handshake, a fixed-depth search, and a fixed-time search.
import { existsSync } from 'node:fs'
import { UciEngine } from '../lib/engine.js'
import { START_FEN } from '../lib/rules.js'

const path = process.argv[2]
if (!path || !existsSync(path)) {
  console.error('usage: node test/engine-check.mjs <path-to-pikafish>')
  process.exit(2)
}

const engine = new UciEngine({ path, threads: 2, hashMb: 128 })
try {
  await engine.start()
  console.log('engine name:', engine.engineName)

  const a = await engine.search(START_FEN, { depth: 8 })
  console.log('depth 8:', JSON.stringify(a))

  const b = await engine.search(START_FEN, { movetimeMs: 400, skill: 2 })
  console.log('400ms skill 2:', JSON.stringify(b))

  // A sparse endgame: red king + rook vs bare black king.
  const c = await engine.search('4k4/9/9/9/9/9/9/9/9/R2K5 w - - 0 1', { depth: 6 })
  console.log('sparse endgame:', JSON.stringify(c))
} finally {
  await engine.quit()
}
