/**
 * Notation regression: fixed positions, fixed expectations.
 * Run: node test/notation.mjs
 */
import { parseFen } from '../lib/rules.js'
import { moveToChinese, fileLabel } from '../lib/notation.js'

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w'

let failed = 0
let passed = 0

function caseName(input) {
  return `${input.side} ${input.from}→${input.to}`
}

function check(name, actual, expected) {
  const ok = actual === expected
  if (ok) passed += 1
  else {
    failed += 1
    console.error(`FAIL  ${name}\n      expected ${JSON.stringify(expected)}\n      actual   ${JSON.stringify(actual)}`)
  }
  return ok
}

function expectMove(name, fen, side, from, to, expected) {
  const state = parseFen(fen)
  const move = { from: 'abcdefghi'.indexOf(from[0]) + Number(from[1]) * 9, to: 'abcdefghi'.indexOf(to[0]) + Number(to[1]) * 9 }
  const result = moveToChinese(state.board, side, move.from, move.to)
  check(name, result.text, expected)
  if (result.fallback) {
    failed += 1
    console.error(`FAIL  ${name} fell back unexpectedly (${result.reason})`)
  }
}

/* ------------------------------------------------------------ file labels --- */

check('fileLabel red i', fileLabel(8, 'r'), '一')
check('fileLabel red e', fileLabel(4, 'r'), '五')
check('fileLabel red a', fileLabel(0, 'r'), '九')
check('fileLabel black a', fileLabel(0, 'b'), '1')
check('fileLabel black e', fileLabel(4, 'b'), '5')
check('fileLabel black i', fileLabel(8, 'b'), '9')

/* --------------------------------------------------------- opening basics --- */

expectMove('red cannon h2-e2', START, 'r', 'h2', 'e2', '炮二平五')
expectMove('red horse b0-c2', START, 'r', 'b0', 'c2', '马八进七')
expectMove('red pawn c3-c4', START, 'r', 'c3', 'c4', '兵七进一')
expectMove('red elephant g0-i2', START, 'r', 'g0', 'i2', '相三进一')

// a lone rook / king, so the destination square is actually empty
const ONE_ROOK = 'k8/9/9/9/9/9/9/9/9/R3K4 w'
const LONE_KINGS = 'k8/9/9/9/9/9/9/9/9/4K4 w'
expectMove('red rook a0-b0', ONE_ROOK, 'r', 'a0', 'b0', '车九平八')
expectMove('red king e0-f0', LONE_KINGS, 'r', 'e0', 'f0', '帅五平四')

/* ------------------------------------------------------------- black side --- */

expectMove('black cannon h7-e7', START, 'b', 'h7', 'e7', '炮8平5')
expectMove('black horse b9-c7', START, 'b', 'b9', 'c7', '马2进3')
expectMove('black pawn g6-g5', START, 'b', 'g6', 'g5', '卒7进1')

/* ------------------------------------------------------------ ambiguity ---- */

// two red rooks on the a-file: rank 5 is the front one
const TWO_ROOKS = 'k8/9/9/9/R8/9/9/R8/9/4K4 w'
expectMove('front rook advances', TWO_ROOKS, 'r', 'a5', 'a7', '前车进二')
expectMove('back rook slides', TWO_ROOKS, 'r', 'a2', 'b2', '后车平八')
expectMove('back rook retreats', TWO_ROOKS, 'r', 'a2', 'a0', '后车退二')

// two red pawns on the c-file: rank 5 is the front one
const TWO_PAWNS = 'k8/9/9/9/2P6/9/2P6/9/9/4K4 w'
expectMove('back pawn advances', TWO_PAWNS, 'r', 'c3', 'c4', '后兵进一')
expectMove('front pawn advances', TWO_PAWNS, 'r', 'c5', 'c6', '前兵进一')

// three red pawns on the c-file: front / middle / back
const THREE_PAWNS = 'k8/9/9/2P6/9/2P6/9/2P6/9/4K4 w'
expectMove('front of three', THREE_PAWNS, 'r', 'c6', 'c7', '前兵进一')
expectMove('middle of three', THREE_PAWNS, 'r', 'c4', 'c5', '中兵进一')
expectMove('back of three', THREE_PAWNS, 'r', 'c2', 'c3', '后兵进一')

// two black horses on the b-file: for black the *lower* rank is the front one
const TWO_HORSES = 'k8/9/9/1n7/9/9/1n7/9/9/4K4 b'
expectMove('black front horse', TWO_HORSES, 'b', 'b3', 'c1', '前马进3')
expectMove('black back horse', TWO_HORSES, 'b', 'b6', 'd5', '后马进4')

/* -------------------------------------------------------------- fallbacks --- */

function expectFallback(name, fen, side, from, to, reason) {
  const state = parseFen(fen)
  const result = moveToChinese(state.board, side, from, to)
  check(`${name} [fallback]`, result.fallback, true)
  check(`${name} [reason]`, result.reason, reason)
  check(`${name} [text has arrow]`, result.text.includes('→'), true)
}

expectFallback('empty origin', START, 'r', 4 + 4 * 9, 4 + 5 * 9, 'empty-from')
expectFallback('same square', START, 'r', 4 + 3 * 9, 4 + 3 * 9, 'same-square')
expectFallback('out of range', START, 'r', 0, 999, 'invalid-square')
expectFallback('wrong side', START, 'r', 0 + 9 * 9, 0 + 8 * 9, 'wrong-side')
expectFallback('own target', START, 'r', 3, 4, 'own-target')

/* ------------------------------------------------------------------ done --- */

if (failed > 0) {
  console.error(`\n${failed} failed, ${passed} passed`)
  process.exit(1)
}
console.log(`OK  notation: ${passed} checks passed`)
