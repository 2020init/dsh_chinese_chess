/**
 * Chinese move notation.
 *
 * `h2e2` → 「炮二平五」. Pure functions: no IO, no state, no dependencies.
 * See docs/design/05-notation.md for the rules this implements.
 *
 * Never throws: any input we cannot express gets a coordinate fallback with
 * `fallback: true` and a machine-readable reason.
 */

const FILES = 9
const RANKS = 10

const RED_DIGITS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

const GLYPH = {
  r: { K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵' },
  b: { K: '将', A: '士', B: '象', N: '马', R: '车', C: '炮', P: '卒' },
}

// Pieces that move in a straight line keep their file, so 进/退 is written as a
// number of ranks; the diagonal movers change file, so it is written as the
// destination file label instead.
const STRAIGHT = new Set(['R', 'C', 'P', 'K'])

const fileOf = (sq) => sq % FILES
const rankOf = (sq) => Math.floor(sq / FILES)
const sideOf = (piece) => (piece === piece.toUpperCase() ? 'r' : 'b')
const uciOf = (sq) => 'abcdefghi'[fileOf(sq)] + rankOf(sq)

/** 1..9 in the mover's own style: red uses Chinese numerals, black uses digits. */
export function numeral(value, side) {
  if (value < 1 || value > 9) return String(value)
  return side === 'r' ? RED_DIGITS[value - 1] : String(value)
}

/**
 * File label as written in notation: red counts from its own right (screen
 * right, file i) as 一; black counts from its own right (screen left, file a) as 1.
 */
export function fileLabel(file, side) {
  if (file < 0 || file >= FILES) return '?'
  return side === 'r' ? RED_DIGITS[FILES - 1 - file] : String(file + 1)
}

/** Same-side, same-type pieces sharing a file, ordered front (near the enemy) first. */
function sameFileStack(board, side, type, file) {
  const squares = []
  for (let rank = 0; rank < RANKS; rank++) {
    const sq = rank * FILES + file
    const piece = board[sq]
    if (!piece) continue
    if (sideOf(piece) !== side || piece.toUpperCase() !== type) continue
    squares.push(sq)
  }
  // red advances towards rank 9, black towards rank 0
  squares.sort((a, b) => (side === 'r' ? rankOf(b) - rankOf(a) : rankOf(a) - rankOf(b)))
  return squares
}

function stackLabel(index, count, side) {
  if (count === 2) return index === 0 ? '前' : '后'
  if (count === 3) return ['前', '中', '后'][index] || '后'
  if (index === 0) return '前'
  if (index === count - 1) return '后'
  return numeral(index + 1, side)
}

/**
 * @param {string[]} board 90 cells, index = rank * 9 + file, '' = empty
 * @param {'r'|'b'} side the side to move
 * @returns {{ text: string, fallback: boolean, reason: string|null }}
 */
export function moveToChinese(board, side, from, to) {
  const fail = (reason, glyph) => ({
    text: `${glyph || ''}${Number.isInteger(from) ? uciOf(from) : '?'}→${Number.isInteger(to) ? uciOf(to) : '?'}`,
    fallback: true,
    reason,
  })

  if (!Array.isArray(board) || board.length !== FILES * RANKS) return fail('bad-board')
  if (!Number.isInteger(from) || !Number.isInteger(to)) return fail('invalid-square')
  if (from < 0 || from >= FILES * RANKS || to < 0 || to >= FILES * RANKS) return fail('invalid-square')
  if (from === to) return fail('same-square')

  const piece = board[from]
  if (!piece) return fail('empty-from')
  if (sideOf(piece) !== side) return fail('wrong-side', GLYPH[sideOf(piece)][piece.toUpperCase()])

  const type = piece.toUpperCase()
  const glyph = GLYPH[side][type]
  if (!glyph) return fail('unknown-piece')

  // Capturing your own piece is not a move we can describe.
  const target = board[to]
  if (target && sideOf(target) === side) return fail('own-target', glyph)

  const fromFile = fileOf(from)
  const fromRank = rankOf(from)
  const toRank = rankOf(to)
  const toFile = fileOf(to)

  let action
  let tail
  if (toRank === fromRank) {
    action = '平'
    tail = fileLabel(toFile, side)
  } else {
    const forward = side === 'r' ? toRank > fromRank : toRank < fromRank
    action = forward ? '进' : '退'
    tail = STRAIGHT.has(type) ? numeral(Math.abs(toRank - fromRank), side) : fileLabel(toFile, side)
  }

  const stack = sameFileStack(board, side, type, fromFile)
  const index = stack.indexOf(from)
  const prefix = stack.length >= 2 && index >= 0 ? stackLabel(index, stack.length, side) : ''

  const text = prefix
    ? `${prefix}${glyph}${action}${tail}`
    : `${glyph}${fileLabel(fromFile, side)}${action}${tail}`

  return { text, fallback: false, reason: null }
}
