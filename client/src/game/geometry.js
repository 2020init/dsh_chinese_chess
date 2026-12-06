/* Board geometry and square helpers. */

export const FILES = 9
export const RANKS = 10
export const CELL = 38
export const PAD = 20
export const W = PAD * 2 + CELL * (FILES - 1) // 344
export const H = PAD * 2 + CELL * (RANKS - 1) // 382
// The canvas is expanded past the grid so the outer frame never crosses a
// piece: pieces reach PAD - 16 = 4px, the frame sits at -9..-2.
export const EXP = 9
export const CW = W + EXP * 2 // 362
export const CH = H + EXP * 2 // 400

export const fileOf = (sq) => sq % FILES
export const rankOf = (sq) => Math.floor(sq / FILES)
export const xAt = (file) => PAD + file * CELL
export const toUci = (sq) => 'abcdefghi'[fileOf(sq)] + rankOf(sq)
export const fromUci = (uci) => 'abcdefghi'.indexOf(uci[0]) + Number(uci[1]) * FILES
