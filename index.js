/**
 * Xiangqi — Host half.
 *
 * Owns the game state, the rules, and the engine process. The Client renders and
 * sends intents; it never decides legality or engine strength.
 *
 * Every route is cross-origin from the desktop page (origin `dsh-app://app`), so
 * each reflects the caller origin and answers preflight.
 *
 * The engine binary is not shipped with this plugin: the user downloads
 * Pikafish and points us at it (config.enginePath → XIANGQI_ENGINE → resources/).
 */
import { appendFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  START_FEN,
  generateMoves,
  legalMoves,
  makeMove,
  parseFen,
  sqToUci,
  status,
  toFen,
  uciToSq,
} from './lib/rules.js'
import { UciEngine } from './lib/engine.js'
import { moveToChinese } from './lib/notation.js'

export const inject = ['webServer']

const HERE = fileURLToPath(new URL('.', import.meta.url))
const REPORT = join(tmpdir(), 'dsh-xiangqi.log')

/** Analysis time budgets the client is allowed to ask for (see PRD-analysis). */
const ANALYSIS_MS = [300, 500, 2000]

/** Difficulty ladder: skill is Pikafish's Skill Level, movetime caps thinking. */
const DIFFICULTY = {
  1: { skill: 0, movetimeMs: 120, label: '入门' },
  2: { skill: 4, movetimeMs: 300, label: '初级' },
  3: { skill: 9, movetimeMs: 800, label: '中级' },
  4: { skill: 20, movetimeMs: 1500, label: '高级' },
}

/** Where to look for the engine binary, in order (all inside the plugin). */
const ENGINE_CANDIDATES = [
  join(HERE, 'resources', process.platform === 'win32' ? 'pikafish.exe' : 'pikafish'),
  join(HERE, 'resources', 'Pikafish-Windows-x86-64-universal.exe'),
  join(HERE, 'resources', 'Pikafish-Linux-x86-64-universal'),
  join(HERE, 'resources', 'Pikafish-MacOS-universal'),
]

let game = newGame()
let engine = null
let enginePath = null
let difficulty = 2
let mode = 'engine' // 'engine' | 'local'

function newGame(humanSide = 'r') {
  return { state: parseFen(START_FEN), history: [], lastMove: null, humanSide }
}

function save() {
  /* M1 keeps the game in memory; persistence is FR-SET-04 territory. */
}

function snapshot() {
  const { state, history, lastMove } = game
  const current = status(state)
  return {
    fen: toFen(state),
    side: state.side,
    ply: history.length,
    inCheck: current.inCheck,
    over: current.over,
    result: current.result,
    reason: current.reason,
    legalCount: current.moves ?? 0,
    lastMove,
    // Every position this game has passed through, oldest first (length = ply + 1),
    // with the Chinese name of the move that produced it. The Client has no rules,
    // so this is the only way it can line evaluations up with move numbers.
    // See docs/design/06-analysis-bar.md §1.
    plies: [{ fen: START_FEN, text: '' }, ...history.map((entry) => ({ fen: entry.fen, text: entry.text }))],
    mode,
    difficulty,
    humanSide: game.humanSide,
    engineReady: engine !== null && engine.ready,
  }
}

function cors(req) {
  return {
    'access-control-allow-origin': req.headers.origin || '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
    vary: 'Origin',
  }
}

function json(req, res, statusCode, body) {
  const text = JSON.stringify(body)
  res.writeHead(statusCode, {
    ...cors(req),
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const parseSquare = (value) => {
  if (typeof value !== 'string') throw new Error('square must be a string')
  if (/^\d+$/.test(value)) return Number(value)
  return uciToSq(value)
}

function resolveEngine(config) {
  const configured = config?.enginePath || process.env.XIANGQI_ENGINE
  if (configured) return existsSync(configured) ? configured : null
  for (const candidate of ENGINE_CANDIDATES) if (existsSync(candidate)) return candidate
  return null
}

async function getEngine() {
  if (engine && engine.ready) return engine
  if (!enginePath) enginePath = resolveEngine()
  if (!enginePath) throw new Error('引擎未找到：请下载 Pikafish，把可执行文件与 pikafish.nnue 放同一目录，再设 XIANGQI_ENGINE 指向它（或放进插件目录 resources/）')
  engine = new UciEngine({ path: enginePath, threads: 2, hashMb: 128 })
  await engine.start()
  return engine
}

function register(ctx, path, handler) {
  return ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path,
      handler: async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, cors(req))
          res.end()
          return
        }
        try {
          await handler(req, res, new URL(req.url ?? '/', 'http://127.0.0.1'))
        } catch (error) {
          json(req, res, 400, { ok: false, error: String((error && error.message) || error) })
        }
      },
    }),
  )
}

function applyMove(from, to) {
  const move = legalMoves(game.state).find((m) => m.from === from && m.to === to)
  if (!move) return null
  const piece = game.state.board[from]
  // Notation must be read from the position *before* the move is made.
  const text = moveToChinese(game.state.board, game.state.side, from, to).text
  makeMove(game.state, move)
  game.history.push({ move, piece, captured: move.capture, fen: toFen(game.state), text })
  game.lastMove = { from: sqToUci(from), to: sqToUci(to), captured: !!move.capture }
  return move
}

function undoOne() {
  if (!game.history.length) return false
  const entry = game.history.pop()
  const { board } = game.state
  board[entry.move.from] = entry.piece
  board[entry.move.to] = entry.captured ?? ''
  game.state.side = game.state.side === 'r' ? 'b' : 'r'
  return true
}

export function apply(ctx, config) {
  enginePath = resolveEngine(config)

  register(ctx, '/xiangqi/api/state', (req, res) => {
    json(req, res, 200, { ok: true, state: snapshot() })
  })

  register(ctx, '/xiangqi/api/legal', (req, res, url) => {
    const from = parseSquare(url.searchParams.get('from') ?? '')
    const moves = legalMoves(game.state).filter((m) => m.from === from)
    json(req, res, 200, { ok: true, from: sqToUci(from), targets: moves.map((m) => sqToUci(m.to)) })
  })

  register(ctx, '/xiangqi/api/move', async (req, res) => {
    const body = JSON.parse(await readBody(req))
    const move = applyMove(parseSquare(body.from), parseSquare(body.to))
    if (!move) {
      json(req, res, 400, { ok: false, error: 'illegal move', state: snapshot() })
      return
    }
    save()
    json(req, res, 200, { ok: true, state: snapshot() })
  })

  register(ctx, '/xiangqi/api/undo', async (req, res) => {
    let count = 1
    if (req.method === 'POST') {
      const raw = await readBody(req).catch(() => '')
      if (raw) count = Math.max(1, Math.min(200, Number(JSON.parse(raw).count) || 1))
    }
    let undone = 0
    while (undone < count && undoOne()) undone += 1
    game.lastMove = null
    json(req, res, 200, { ok: true, undone, state: snapshot() })
  })

  register(ctx, '/xiangqi/api/new', async (req, res) => {
    let side = 'r'
    if (req.method === 'POST') {
      const raw = await readBody(req).catch(() => '')
      if (raw) {
        try {
          const body = JSON.parse(raw)
          if (body.side === 'b' || body.side === 'r') side = body.side
        } catch {
          /* keep the default */
        }
      }
    }
    game = newGame(side)
    json(req, res, 200, { ok: true, state: snapshot() })
  })

  register(ctx, '/xiangqi/api/settings', async (req, res) => {
    if (req.method === 'POST') {
      const body = JSON.parse(await readBody(req))
      if (body.mode === 'engine' || body.mode === 'local') mode = body.mode
      if (body.difficulty && DIFFICULTY[body.difficulty]) difficulty = Number(body.difficulty)
    }
    json(req, res, 200, { ok: true, mode, difficulty })
  })

  register(ctx, '/xiangqi/api/engine/status', async (req, res) => {
    let name = null
    try {
      const instance = await getEngine()
      name = instance.engineName
    } catch (error) {
      json(req, res, 200, { ok: false, available: false, path: enginePath, error: String(error.message || error) })
      return
    }
    json(req, res, 200, { ok: true, available: true, path: enginePath, name })
  })

  register(ctx, '/xiangqi/api/engine/move', async (req, res) => {
    if (game.state.over || status(game.state).over) {
      json(req, res, 409, { ok: false, error: 'game is over', state: snapshot() })
      return
    }
    let body = {}
    if (req.method === 'POST') {
      const raw = await readBody(req).catch(() => '')
      if (raw) body = JSON.parse(raw)
    }
    if (body.difficulty && DIFFICULTY[body.difficulty]) difficulty = Number(body.difficulty)
    const ladder = DIFFICULTY[difficulty] ?? DIFFICULTY[2]

    const instance = await getEngine()
    const fen = toFen(game.state)
    const result = await instance.search(fen, { skill: ladder.skill, movetimeMs: ladder.movetimeMs })
    if (!result.bestMove) {
      json(req, res, 502, { ok: false, error: '引擎没有给出着法', state: snapshot() })
      return
    }
    const from = uciToSq(result.bestMove.slice(0, 2))
    const to = uciToSq(result.bestMove.slice(2, 4))
    const applied = applyMove(from, to)
    if (!applied) {
      json(req, res, 502, { ok: false, error: '引擎返回了非法着法 ' + result.bestMove, state: snapshot() })
      return
    }
    save()
    json(req, res, 200, {
      ok: true,
      state: snapshot(),
      engine: {
        move: result.bestMove,
        depth: result.depth,
        score: result.score,
        elapsedMs: result.elapsedMs,
        difficulty: ladder.label,
      },
    })
  })

  // Board evaluation for one position. Read-only: never mutates the game.
  // `?fen=` evaluates an arbitrary position (used to back-fill the evaluation
  // history); without it the current game position is evaluated.
  // See docs/design/06-analysis-bar.md.
  register(ctx, '/xiangqi/api/analyze', async (req, res, url) => {
    const requested = Number(url.searchParams.get('ms'))
    const movetimeMs = ANALYSIS_MS.includes(requested) ? requested : 500
    const asked = url.searchParams.get('fen')
    let subject
    try {
      subject = asked ? parseFen(asked) : game.state
    } catch {
      json(req, res, 400, { ok: false, error: 'bad fen' })
      return
    }
    const instance = await getEngine()
    const fen = toFen(subject)
    const side = subject.side
    // Full strength on purpose: analysis must not inherit the game difficulty.
    const result = await instance.search(fen, { skill: 20, movetimeMs })

    let redScore = null
    let mate = null
    if (result.score && typeof result.score.value === 'number') {
      const signed = side === 'r' ? result.score.value : -result.score.value
      if (result.score.type === 'mate') mate = signed
      else redScore = signed
    }

    // The PV is a sequence: each move must be described against the position it
    // is actually played in, otherwise the piece names drift after move one.
    const pv = (result.pv || []).slice(0, 8)
    const pvText = []
    const trial = parseFen(fen)
    for (const uci of pv) {
      let note = null
      try {
        const from = uciToSq(uci.slice(0, 2))
        const to = uciToSq(uci.slice(2, 4))
        note = moveToChinese(trial.board, trial.side, from, to)
        const move = legalMoves(trial).find((m) => m.from === from && m.to === to)
        if (!move) break
        makeMove(trial, move)
      } catch {
        break
      }
      pvText.push(note.text)
    }

    json(req, res, 200, {
      ok: true,
      fen,
      side,
      score: result.score,
      redScore,
      mate,
      depth: result.depth,
      bestMove: result.bestMove,
      pv,
      pvText,
      elapsedMs: result.elapsedMs,
    })
  })

  // Why a move is rejected. The Client has no rules, so it asks instead of guessing.
  register(ctx, '/xiangqi/api/explain', (req, res, url) => {
    const from = parseSquare(url.searchParams.get('from') ?? '')
    const to = parseSquare(url.searchParams.get('to') ?? '')
    const inCheck = status(game.state).inCheck
    if (mode === 'engine' && game.state.side !== game.humanSide) {
      json(req, res, 200, { ok: true, legal: false, reason: 'not-your-turn' })
      return
    }
    const legal = legalMoves(game.state)
    if (legal.some((m) => m.from === from && m.to === to)) {
      json(req, res, 200, { ok: true, legal: true, reason: null })
      return
    }
    let reason = 'illegal-target'
    const pseudo = generateMoves(game.state).some((m) => m.from === from && m.to === to)
    if (pseudo) reason = inCheck ? 'must-resolve-check' : 'self-check'
    else if (legal.every((m) => m.from !== from)) reason = inCheck ? 'must-resolve-check' : 'no-legal-moves'
    json(req, res, 200, { ok: true, legal: false, reason, inCheck })
  })

  register(ctx, '/xiangqi/api/report', async (req, res, url) => {
    try {
      const raw = url.searchParams.get('d') ?? (req.method === 'POST' ? await readBody(req) : '{}')
      appendFileSync(REPORT, JSON.stringify({ at: new Date().toISOString(), ...JSON.parse(raw) }) + '\n', 'utf8')
    } catch {
      /* diagnostics only */
    }
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
    res.writeHead(200, { ...cors(req), 'content-type': 'image/gif', 'cache-control': 'no-store' })
    res.end(gif)
  })

  // Rules self-check on activation: perft(2) must be 1920, or the plugin refuses
  // to load rather than serve wrong moves.
  let nodes = 0
  for (const move of legalMoves(parseFen(START_FEN))) {
    const trial = parseFen(START_FEN)
    makeMove(trial, move)
    nodes += legalMoves(trial).length
  }
  if (nodes !== 1920) throw new Error(`rules kernel self-check failed: perft(2)=${nodes}`)

  // Release the engine process when the plugin unloads.
  ctx.effect(() => () => {
    if (engine) {
      engine.quit().catch(() => {})
      engine = null
    }
  })

  appendFileSync(
    REPORT,
    JSON.stringify({
      at: new Date().toISOString(),
      phase: 'host-activated',
      version: 'm1.6',
      perft2: nodes,
      enginePath,
    }) + '\n',
    'utf8',
  )
}
