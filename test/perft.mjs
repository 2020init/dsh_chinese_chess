// perft bench for the rules kernel: node counts must match published values.
import { parseFen, START_FEN, toFen, generateMoves, isKingAttacked, kingsFace, status } from '../lib/rules.js'

const flip = (side) => (side === 'r' ? 'b' : 'r')

function perft(state, depth) {
  if (depth === 0) return 1
  let nodes = 0
  const side = state.side
  const board = state.board
  for (const move of generateMoves(state)) {
    const piece = board[move.from]
    const captured = board[move.to]
    board[move.to] = piece
    board[move.from] = ''
    state.side = flip(side)
    if (!isKingAttacked(state, side)) nodes += perft(state, depth - 1)
    board[move.from] = piece
    board[move.to] = captured
    state.side = side
  }
  return nodes
}

const EXPECTED = [44, 1920, 79666, 3290240]

console.log('FEN roundtrip:', toFen(parseFen(START_FEN)) === START_FEN ? 'ok' : 'MISMATCH')

const state = parseFen(START_FEN)
let allOk = true
for (let depth = 1; depth <= 4; depth++) {
  const start = Date.now()
  const nodes = perft(parseFen(START_FEN), depth)
  const ms = Date.now() - start
  const ok = nodes === EXPECTED[depth - 1]
  allOk &&= ok
  console.log(`perft(${depth}) = ${nodes}  expected ${EXPECTED[depth - 1]}  ${ok ? 'OK' : 'FAIL'}  (${ms}ms)`)
}

// A few targeted rule checks.
const checks = []
const t = (name, actual, expected) => checks.push({ name, ok: actual === expected, actual, expected })

// Flying generals: red K e0, black k e9, nothing between -> kingsFace
{
  const s = parseFen('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1')
  t('kings face', kingsFace(s), true)
}
// Horse from b0 with an empty board: a2, c2 and d1 (the c0 advisor is absent here).
{
  const s = parseFen('4k4/9/9/9/9/9/9/9/9/1N7 w - - 0 1')
  const moves = generateMoves(s).filter((m) => m.from === 1)
  t('horse move count (open)', moves.length, 3)
}
// Elephant cannot cross the river
{
  const s = parseFen('4k4/9/9/9/9/9/9/4B4/9/4K4 w - - 0 1')
  const moves = generateMoves(s).filter((m) => m.from === 2 * 9 + 4)
  t('elephant stays home', moves.every((m) => Math.floor(m.to / 9) <= 4), true)
}

// A checkmated side reports over:true AND inCheck:true at the same time. The UI
// must let "over" win over "check" — that precedence bug shipped once already.
{
  const mate = parseFen('R3k4/5R3/9/9/9/9/9/9/9/3K5 b - - 0 1')
  const st = status(mate)
  t('mate: over', st.over, true)
  t('mate: reason', st.reason, 'checkmate')
  t('mate: still inCheck', st.inCheck, true)
}

for (const c of checks) {
  console.log(`${c.ok ? 'OK  ' : 'FAIL'} ${c.name}  actual=${JSON.stringify(c.actual)} expected=${JSON.stringify(c.expected)}`)
  allOk &&= c.ok
}

process.exit(allOk ? 0 : 1)
