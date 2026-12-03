/**
 * Xiangqi rules kernel  -pure functions, no IO, no dependencies.
 *
 * Board indexing: idx = rank * 9 + file.
 *   file 0..8  left -> right (from Red's view)
 *   rank 0     Red's home rank (bottom)
 *   rank 9     Black's home rank (top)
 * FEN lists rank 9 first, so FEN row r maps to rank 9 - r.
 *
 * Piece letters: K A B N R C P (Red, uppercase) / k a b n r c p (Black).
 * N = horse, B = elephant (advisor is A).
 */

export const FILES = 9
export const RANKS = 10

export const idx = (file, rank) => rank * FILES + file
export const fileOf = (i) => i % FILES
export const rankOf = (i) => (i / FILES) | 0
const onBoard = (f, r) => f >= 0 && f < FILES && r >= 0 && r < RANKS

const RED = 'r'
const BLACK = 'b'

const colorOf = (p) => (p === '' ? null : p === p.toUpperCase() ? RED : BLACK)
const typeOf = (p) => p.toUpperCase()

// Xiangqi FEN has two spellings in the wild: some tools write the horse H and
// the elephant E, while Pikafish (and this kernel's output) use N and B. Accept
// both on input; always emit the Pikafish spelling so an engine can read it.
const FEN_TO_INTERNAL = { h: 'n', H: 'N', e: 'b', E: 'B' }

const fromFenChar = (ch) => FEN_TO_INTERNAL[ch] ?? ch
const isRed = (p) => colorOf(p) === RED

const inPalace = (f, r, color) => {
  if (f < 3 || f > 5) return false
  return color === RED ? r >= 0 && r <= 2 : r >= 7 && r <= 9
}

const crossedRiver = (r, color) => (color === RED ? r >= 5 : r <= 4)

/* ---------------------------------------------------------------- FEN --- */

export function parseFen(fen) {
  const [placement, side = 'w'] = fen.trim().split(/\s+/)
  const rows = placement.split('/')
  if (rows.length !== RANKS) throw new Error('FEN must have 10 ranks')
  const board = new Array(FILES * RANKS).fill('')
  rows.forEach((row, r) => {
    const rank = RANKS - 1 - r
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch)
      } else {
        if (file > FILES) throw new Error('FEN rank overflow')
        board[idx(file, rank)] = fromFenChar(ch)
        file += 1
      }
    }
    if (file !== FILES) throw new Error(`FEN rank ${r} has ${file} files`)
  })
  return { board, side: side === 'b' ? BLACK : RED }
}

export function toFen(state) {
  const rows = []
  for (let r = 0; r < RANKS; r++) {
    const rank = RANKS - 1 - r
    let row = ''
    let empty = 0
    for (let f = 0; f < FILES; f++) {
      const piece = state.board[idx(f, rank)]
      if (piece === '') {
        empty += 1
      } else {
        if (empty) {
          row += String(empty)
          empty = 0
        }
        row += piece
      }
    }
    if (empty) row += String(empty)
    rows.push(row)
  }
  return `${rows.join('/')} ${state.side === RED ? 'w' : 'b'} - - 0 1`
}

export const START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'

/* ------------------------------------------------------------- squares --- */

const FILES_LETTER = 'abcdefghi'

export function sqToUci(i) {
  return FILES_LETTER[fileOf(i)] + String(rankOf(i))
}

export function uciToSq(text) {
  const f = FILES_LETTER.indexOf(text[0])
  const r = Number(text[1])
  if (f < 0 || !Number.isInteger(r) || r < 0 || r > 9) throw new Error(`bad square: ${text}`)
  return idx(f, r)
}

/* ---------------------------------------------------------- move rules --- */

const HORSE = [
  [1, 2, 0, 1],
  [-1, 2, 0, 1],
  [1, -2, 0, -1],
  [-1, -2, 0, -1],
  [2, 1, 1, 0],
  [2, -1, 1, 0],
  [-2, 1, -1, 0],
  [-2, -1, -1, 0],
]

const ORTHO = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

function pushIfEmptyOrEnemy(out, board, f, r, color, from) {
  if (!onBoard(f, r)) return false
  const target = board[idx(f, r)]
  if (target === '') {
    out.push({ from, to: idx(f, r), capture: '' })
    return true
  }
  if (colorOf(target) !== color) out.push({ from, to: idx(f, r), capture: target })
  return false
}

export function generateMoves(state, onlyColor) {
  const color = onlyColor ?? state.side
  const board = state.board
  const out = []

  for (let from = 0; from < board.length; from++) {
    const piece = board[from]
    if (piece === '' || colorOf(piece) !== color) continue
    const f = fileOf(from)
    const r = rankOf(from)
    const type = typeOf(piece)

    if (type === 'R') {
      for (const [df, dr] of ORTHO) {
        let nf = f + df
        let nr = r + dr
        while (onBoard(nf, nr)) {
          const target = board[idx(nf, nr)]
          if (target === '') {
            out.push({ from, to: idx(nf, nr), capture: '' })
          } else {
            if (colorOf(target) !== color) out.push({ from, to: idx(nf, nr), capture: target })
            break
          }
          nf += df
          nr += dr
        }
      }
    } else if (type === 'C') {
      for (const [df, dr] of ORTHO) {
        let nf = f + df
        let nr = r + dr
        // quiet moves until the screen
        while (onBoard(nf, nr)) {
          const target = board[idx(nf, nr)]
          if (target === '') {
            out.push({ from, to: idx(nf, nr), capture: '' })
            nf += df
            nr += dr
            continue
          }
          // found screen: look past it for the first piece
          nf += df
          nr += dr
          while (onBoard(nf, nr)) {
            const beyond = board[idx(nf, nr)]
            if (beyond !== '') {
              if (colorOf(beyond) !== color) out.push({ from, to: idx(nf, nr), capture: beyond })
              break
            }
            nf += df
            nr += dr
          }
          break
        }
      }
    } else if (type === 'N') {
      for (const [df, dr, lf, lr] of HORSE) {
        const legF = f + lf
        const legR = r + lr
        if (!onBoard(legF, legR) || board[idx(legF, legR)] !== '') continue
        pushIfEmptyOrEnemy(out, board, f + df, r + dr, color, from)
      }
    } else if (type === 'B') {
      for (const [df, dr] of [
        [2, 2],
        [2, -2],
        [-2, 2],
        [-2, -2],
      ]) {
        const eyeF = f + df / 2
        const eyeR = r + dr / 2
        if (!onBoard(f + df, r + dr)) continue
        if (board[idx(eyeF, eyeR)] !== '') continue
        // elephant may not cross the river
        const destRank = r + dr
        if (color === RED ? destRank > 4 : destRank < 5) continue
        pushIfEmptyOrEnemy(out, board, f + df, r + dr, color, from)
      }
    } else if (type === 'A') {
      for (const [df, dr] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        if (!inPalace(f + df, r + dr, color)) continue
        pushIfEmptyOrEnemy(out, board, f + df, r + dr, color, from)
      }
    } else if (type === 'K') {
      for (const [df, dr] of ORTHO) {
        if (!inPalace(f + df, r + dr, color)) continue
        pushIfEmptyOrEnemy(out, board, f + df, r + dr, color, from)
      }
    } else if (type === 'P') {
      const forward = color === RED ? 1 : -1
      pushIfEmptyOrEnemy(out, board, f, r + forward, color, from)
      if (crossedRiver(r, color)) {
        pushIfEmptyOrEnemy(out, board, f + 1, r, color, from)
        pushIfEmptyOrEnemy(out, board, f - 1, r, color, from)
      }
    }
  }
  return out
}

/* ------------------------------------------------------------- attacks --- */

const findKing = (state, color) => {
  const target = color === RED ? 'K' : 'k'
  for (let i = 0; i < state.board.length; i++) if (state.board[i] === target) return i
  return -1
}

/** True when the two kings face each other with nothing between. */
export function kingsFace(state) {
  const red = findKing(state, RED)
  const black = findKing(state, BLACK)
  if (red < 0 || black < 0) return false
  if (fileOf(red) !== fileOf(black)) return false
  const f = fileOf(red)
  const lo = Math.min(rankOf(red), rankOf(black))
  const hi = Math.max(rankOf(red), rankOf(black))
  for (let r = lo + 1; r < hi; r++) if (state.board[idx(f, r)] !== '') return false
  return true
}

/** Is `square` attacked by `byColor`? Direct scan, no move generation. */
function isAttacked(board, square, byColor) {
  const f = fileOf(square)
  const r = rankOf(square)

  // rook / cannon / king along the four lines
  for (const [df, dr] of ORTHO) {
    let nf = f + df
    let nr = r + dr
    let screens = 0
    while (onBoard(nf, nr)) {
      const piece = board[idx(nf, nr)]
      if (piece !== '') {
        const enemy = colorOf(piece) === byColor
        const type = typeOf(piece)
        if (screens === 0) {
          if (enemy && type === 'R') return true
          if (enemy && type === 'K' && Math.abs(nf - f) + Math.abs(nr - r) === 1) return true
          screens += 1
          // a cannon needs exactly one screen; keep scanning past this piece
          nf += df
          nr += dr
          continue
        }
        if (screens === 1 && enemy && type === 'C') return true
        break
      }
      nf += df
      nr += dr
    }
  }

  // horse
  for (const [df, dr, lf, lr] of HORSE) {
    const hf = f + df
    const hr = r + dr
    if (!onBoard(hf, hr)) continue
    const piece = board[idx(hf, hr)]
    if (colorOf(piece) !== byColor || typeOf(piece) !== 'N') continue
    // the leg is adjacent to the horse, i.e. at (hf - lf, hr - lr)
    const legF = hf - lf
    const legR = hr - lr
    if (board[idx(legF, legR)] !== '') continue
    return true
  }

  // pawn
  const pawnFromRank = byColor === RED ? r - 1 : r + 1
  if (onBoard(f, pawnFromRank)) {
    const piece = board[idx(f, pawnFromRank)]
    if (colorOf(piece) === byColor && typeOf(piece) === 'P') return true
  }
  for (const df of [-1, 1]) {
    if (!onBoard(f + df, r)) continue
    const piece = board[idx(f + df, r)]
    if (colorOf(piece) !== byColor || typeOf(piece) !== 'P') continue
    // sideways capture requires the pawn to have crossed the river
    if (crossedRiver(r, byColor)) return true
  }

  return false
}

export function isKingAttacked(state, color) {
  const king = findKing(state, color)
  if (king < 0) return true
  if (kingsFace(state)) return true
  return isAttacked(state.board, king, color === RED ? BLACK : RED)
}

/* --------------------------------------------------------------- moves --- */

const cloneState = (state) => ({ board: state.board.slice(), side: state.side })

export function makeMove(state, move) {
  const piece = state.board[move.from]
  state.board[move.to] = piece
  state.board[move.from] = ''
  state.side = state.side === RED ? BLACK : RED
}

export function unmakeMove(state, move) {
  state.board[move.from] = move.piece ?? state.board[move.to]
  state.board[move.to] = move.capture ?? ''
  state.side = state.side === RED ? BLACK : RED
}

/** Legal moves for the side to move (or `color`). */
export function legalMoves(state, color) {
  const side = color ?? state.side
  const result = []
  for (const move of generateMoves(state, side)) {
    const trial = cloneState(state)
    trial.side = side
    makeMove(trial, move)
    if (!isKingAttacked(trial, side)) result.push(move)
  }
  return result
}

export function isLegalMove(state, from, to) {
  return legalMoves(state).some((m) => m.from === from && m.to === to)
}

/** Game status for the side to move. */
export function status(state) {
  const moves = legalMoves(state)
  const inCheck = isKingAttacked(state, state.side)
  if (moves.length === 0) {
    return { over: true, result: state.side === RED ? 'black' : 'red', reason: inCheck ? 'checkmate' : 'stalemate', inCheck }
  }
  return { over: false, result: null, reason: null, inCheck, moves: moves.length }
}

export { RED, BLACK, colorOf, typeOf }
