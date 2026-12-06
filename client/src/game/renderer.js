/* Pure SVG renderer: board string in, SVG string out. No React, no DOM. */
import { CELL, CW, CH, EXP, FILES, PAD, RANKS, W, H, fileOf, fromUci, rankOf, xAt } from './geometry.js'
import { ARROW, CHK, GLYPH, LST, SEL, TGT } from '../core/constants.js'

export function svgPiece(t, file, rank, ch, yAt, opts) {
  const red = ch === ch.toUpperCase()
  const col = red ? t.side.red : t.side.black
  const cx = xAt(file)
  const cy = yAt(rank)
  const o = opts || {}
  const inner = t.piece.inner
    ? `<circle cx="${cx}" cy="${cy}" r="12.7" fill="none" stroke="${col}" stroke-width="${t.piece.inner * 2}" opacity=".45"/>`
    : ''
  const hi = t.piece.hi
    ? `<ellipse cx="${cx - 4.4}" cy="${cy - 6.2}" rx="7" ry="4.1" fill="#fff" opacity="${t.piece.hi}" transform="rotate(-28 ${cx - 4.4} ${cy - 6.2})"/>`
    : ''
  return `<g${o.dim ? ' opacity=".82"' : ''}${o.className ? ` class="${o.className}"` : ''}${
    t.piece.shadow !== 'none' ? ` filter="${t.piece.shadow}"` : ''
  }>
    <circle cx="${cx}" cy="${cy}" r="16" fill="${t.piece.fill}" stroke="${col}" stroke-width="${t.piece.ring}"/>
    ${inner}${hi}
    <text x="${cx}" y="${cy + 5.8}" text-anchor="middle" font-size="${t.piece.size}" font-weight="${t.piece.weight}"
      font-family='${t.piece.font}' fill="${col}">${GLYPH[ch] || ch}</text>
  </g>`
}

export function svgBoard(t, view) {
  const { board, selected, targets, lastMove, flipped, inCheck, over, side, invalid, shake, arrow, arrowDim } = view
  const yAt = (rank) => PAD + (flipped ? rank : RANKS - 1 - rank) * CELL
  const tx = (f) => xAt(f)
  const out = []
  const B = t.board

  out.push(`<rect x="${-EXP}" y="${-EXP}" width="${CW}" height="${CH}" rx="${B.radius}" fill="${B.fill}"${
    B.stroke !== 'none' ? ` stroke="${B.stroke}" stroke-width="1"` : ''
  }/>`)

  if (B.vignette) {
    out.push(`<clipPath id="xqClip"><rect x="${-EXP}" y="${-EXP}" width="${CW}" height="${CH}" rx="${B.radius}"/></clipPath>
      <g clip-path="url(#xqClip)"><rect x="${-EXP + 5}" y="${-EXP + 5}" width="${CW - 10}" height="${CH - 10}" fill="none"
        stroke="${B.vignette[0]}" stroke-width="26" opacity="${B.vignette[1]}" filter="url(#xqSoft)"/></g>`)
  }
  for (const frame of B.frames) {
    const [w, colour, inset] = frame
    out.push(`<rect x="${-EXP + inset}" y="${-EXP + inset}" width="${CW - inset * 2}" height="${CH - inset * 2}"
      rx="${Math.max(0, B.radius - inset / 2)}" fill="none" stroke="${colour}" stroke-width="${w}"/>`)
  }

  let grid = ''
  for (let r = 0; r < RANKS; r++) {
    grid += `<line x1="${tx(0)}" y1="${yAt(r)}" x2="${tx(8)}" y2="${yAt(r)}"/>`
  }
  for (let f = 0; f < FILES; f++) {
    if (f === 0 || f === 8) {
      grid += `<line x1="${tx(f)}" y1="${yAt(9)}" x2="${tx(f)}" y2="${yAt(0)}"/>`
    } else {
      grid += `<line x1="${tx(f)}" y1="${yAt(9)}" x2="${tx(f)}" y2="${yAt(5)}"/>`
      grid += `<line x1="${tx(f)}" y1="${yAt(4)}" x2="${tx(f)}" y2="${yAt(0)}"/>`
    }
  }
  for (const [a, b] of [
    [[3, 9], [5, 7]],
    [[5, 9], [3, 7]],
    [[3, 2], [5, 0]],
    [[5, 2], [3, 0]],
  ]) {
    grid += `<line x1="${tx(a[0])}" y1="${yAt(a[1])}" x2="${tx(b[0])}" y2="${yAt(b[1])}"/>`
  }
  out.push(`<g stroke="${B.grid}" stroke-width="${B.gridW}" stroke-linecap="round">${grid}</g>`)
  // the board's own edge is traditionally a heavier line
  out.push(`<rect x="${tx(0)}" y="${yAt(9)}" width="${tx(8) - tx(0)}" height="${yAt(0) - yAt(9)}" fill="none"
    stroke="${B.grid}" stroke-width="${Math.max(1.3, B.gridW + 0.5)}" opacity=".92"/>`)

  if (B.crest) {
    const spots = []
    for (const [rank, files] of [[2, [1, 7]], [3, [0, 2, 4, 6, 8]], [6, [0, 2, 4, 6, 8]], [7, [1, 7]]]) {
      for (const file of files) spots.push([file, rank])
    }
    const gap = 6.5
    const arm = 4.5
    let crest = ''
    for (const [f, r] of spots) {
      const cx = tx(f)
      const cy = yAt(r)
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          crest += `<path d="M ${cx + sx * gap} ${cy + sy * (gap + arm)} L ${cx + sx * gap} ${cy + sy * gap} L ${cx + sx * (gap + arm)} ${cy + sy * gap}"
            fill="none" stroke="${B.grid}" stroke-width="${Math.max(0.8, B.gridW)}" opacity=".7" stroke-linecap="round"/>`
        }
      }
    }
    out.push(crest)
  }

  out.push(`<text x="${tx(1.1)}" y="${yAt(4.5) + 4}" font-size="12" fill="${B.river}" letter-spacing="${B.riverLS}"
    font-family='${B.riverFont}'>楚 河</text>
    <text x="${tx(5.3)}" y="${yAt(4.5) + 4}" font-size="12" fill="${B.river}" letter-spacing="${B.riverLS}"
    font-family='${B.riverFont}'>漢 界</text>`)

  // ---- last move: origin square + destination brackets + thin arrow
  if (lastMove) {
    const from = fromUci(lastMove.from)
    const to = fromUci(lastMove.to)
    const fx = tx(fileOf(from))
    const fy = yAt(rankOf(from))
    const dx = tx(fileOf(to)) - fx
    const dy = yAt(rankOf(to)) - fy
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const destX = fx + dx
    const destY = fy + dy
    out.push(`<rect x="${fx - 4}" y="${fy - 4}" width="8" height="8" rx="1.4" fill="none"
      stroke="${LST}" stroke-width="1.5" opacity=".62"/>`)
    out.push(`<line x1="${fx + ux * 21}" y1="${fy + uy * 21}" x2="${destX - ux * 25}" y2="${destY - uy * 25}"
      stroke="${LST}" stroke-width="1.4" opacity=".34" stroke-linecap="round"/>`)
    const arm = 5.5
    const off = 20
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        out.push(`<path d="M ${destX + sx * off} ${destY + sy * (off - arm)} L ${destX + sx * off} ${destY + sy * off} L ${destX + sx * (off - arm)} ${destY + sy * off}"
          fill="none" stroke="${LST}" stroke-width="1.7" opacity=".62" stroke-linecap="round"/>`)
      }
    }
  }

  // ---- check
  if (inCheck && !over) {
    const kingSq = board.indexOf(side === 'r' ? 'K' : 'k')
    if (kingSq >= 0) {
      const kx = tx(fileOf(kingSq))
      const ky = yAt(rankOf(kingSq))
      out.push(`<circle cx="${kx}" cy="${ky}" r="20" fill="${CHK}" opacity=".14" class="xq-pulse"/>
        <circle cx="${kx}" cy="${ky}" r="18.5" fill="none" stroke="${CHK}" stroke-width="2.5" class="xq-pulse"/>`)
    }
  }

  // ---- pieces (a capture target is dimmed, never hidden)
  const caps = new Set(targets.filter((uci) => board[fromUci(uci)]).map((uci) => fromUci(uci)))
  let pieces = ''
  for (let sq = 0; sq < FILES * RANKS; sq++) {
    const ch = board[sq]
    if (!ch) continue
    pieces += svgPiece(t, fileOf(sq), rankOf(sq), ch, yAt, {
      dim: caps.has(sq),
      className: shake === sq ? 'xq-shake' : '',
    })
  }
  out.push(pieces)

  // ---- engine recommendation (opt-in): drawn above pieces, below targets
  if (typeof arrow === 'string' && arrow.length >= 4) {
    const af = fromUci(arrow.slice(0, 2))
    const at = fromUci(arrow.slice(2, 4))
    const ax = tx(fileOf(af))
    const ay = yAt(rankOf(af))
    const bx = tx(fileOf(at))
    const by = yAt(rankOf(at))
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy)
    if (len > 1) {
      const ux = dx / len
      const uy = dy / len
      const sx = ax + ux * 18
      const sy = ay + uy * 18
      const ex = bx - ux * 22
      const ey = by - uy * 22
      const op = arrowDim ? 0.4 : 0.75
      out.push(`<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${ARROW}" stroke-width="2"
        opacity="${op}" stroke-linecap="round"/>`)
      out.push(`<path d="M ${ex} ${ey} L ${ex - ux * 7 - uy * 4.5} ${ey - uy * 7 + ux * 4.5}
        L ${ex - ux * 7 + uy * 4.5} ${ey - uy * 7 - ux * 4.5} Z" fill="${ARROW}" opacity="${op}"/>`)
    }
  }

  // ---- legal targets, above the pieces
  for (const uci of targets) {
    const sq = fromUci(uci)
    const cx = tx(fileOf(sq))
    const cy = yAt(rankOf(sq))
    if (board[sq]) {
      out.push(`<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="${TGT}" stroke-width="2.4" opacity=".88"/>`)
    } else {
      out.push(`<circle cx="${cx}" cy="${cy}" r="9" fill="${TGT}" opacity=".13"/>
        <circle cx="${cx}" cy="${cy}" r="5.4" fill="${TGT}" opacity=".55"/>`)
    }
  }

  // ---- selection: a floating ring, the piece keeps its own colour
  if (selected !== null) {
    const sx = tx(fileOf(selected))
    const sy = yAt(rankOf(selected))
    out.push(`<circle cx="${sx}" cy="${sy}" r="23" fill="none" stroke="${SEL}" stroke-width="7" opacity=".16"/>
      <circle cx="${sx}" cy="${sy}" r="18" fill="none" stroke="${SEL}" stroke-width="2.2"/>`)
  }

  // ---- rejected square
  if (invalid !== null && invalid !== undefined) {
    const ix = tx(fileOf(invalid))
    const iy = yAt(rankOf(invalid))
    out.push(`<line x1="${ix - 7}" y1="${iy - 7}" x2="${ix + 7}" y2="${iy + 7}" stroke="${CHK}"
        stroke-width="2.4" stroke-linecap="round" class="xq-pulse"/>
      <line x1="${ix + 7}" y1="${iy - 7}" x2="${ix - 7}" y2="${iy + 7}" stroke="${CHK}"
        stroke-width="2.4" stroke-linecap="round" class="xq-pulse"/>`)
  }

  return `<svg viewBox="${-EXP} ${-EXP} ${CW} ${CH}" style="display:block;width:100%;height:auto"><defs>${t.defs}</defs>${out.join('')}</svg>`
}
