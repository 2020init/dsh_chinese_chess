/* FEN placement parsing (client side, display only). */
import { FILES, RANKS } from './geometry.js'

export const normalize = (ch) => (ch === 'H' ? 'N' : ch === 'E' ? 'B' : ch === 'h' ? 'n' : ch === 'e' ? 'b' : ch)

export function parsePlacement(fen) {
  const rows = fen.split(' ')[0].split('/')
  const out = new Array(FILES * RANKS).fill('')
  rows.forEach((row, r) => {
    const rank = RANKS - 1 - r
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch)
      } else {
        out[rank * FILES + file] = normalize(ch)
        file += 1
      }
    }
  })
  return out
}
