/* Evaluation history: identity, layout and score text.
 *
 * Pure functions only — no React, no HTTP. The chart component and the panel
 * both read from here so the numbers on the strip and the numbers on the line
 * can never drift apart. See docs/design/06-analysis-bar.md §4.
 */

/** Mate scores are pinned to the rails so one forced win cannot flatten the line. */
export const MATE_CP = 2000

/**
 * Identity of a position: board, side to move, castling, en-passant.
 * The last two FEN fields are move counters; they do not change the evaluation,
 * so ignoring them lets a repeated position hit the cache.
 */
export const evalKey = (fen) => String(fen || '').split(' ').slice(0, 4).join(' ')

/** Normalise a `/analyze` payload into a stored point, or null if unscorable. */
export const toPoint = (body) => {
  if (!body || !body.ok) return null
  const mate = typeof body.mate === 'number' ? body.mate : null
  const cp = typeof body.redScore === 'number' ? body.redScore : null
  if (mate === null && cp === null) return null
  return { cp, mate, depth: typeof body.depth === 'number' ? body.depth : null }
}

/** Point built from the panel's live analysis object (same shape as toPoint). */
export const pointOf = (analysis) => {
  if (!analysis) return null
  const mate = typeof analysis.mate === 'number' ? analysis.mate : null
  const cp = typeof analysis.redScore === 'number' ? analysis.redScore : null
  if (mate === null && cp === null) return null
  return { cp, mate, depth: typeof analysis.depth === 'number' ? analysis.depth : null }
}

/** Value used for plotting only. */
export const plotValue = (point) => {
  if (!point) return 0
  if (point.mate !== null) return point.mate > 0 ? MATE_CP : -MATE_CP
  return point.cp || 0
}

/**
 * -1..1, positive = Red is better. tanh keeps one queen from filling the
 * track, and matches the advantage bar so the two readings agree.
 */
export const yOf = (point) => Math.tanh(plotValue(point) / 300)

/** "+0.35" / "-0.35" / "杀 3" / "被杀 3". */
export const scoreText = (point) => {
  if (!point) return '—'
  if (point.mate !== null) return (point.mate > 0 ? '杀 ' : '被杀 ') + Math.abs(point.mate)
  return (point.cp > 0 ? '+' : '') + (point.cp / 100).toFixed(2)
}

/** Verdict word for the current position. */
export const verdictText = (point) => {
  if (!point) return '均势'
  if (point.mate !== null) return point.mate > 0 ? '红胜势' : '黑胜势'
  const cp = point.cp || 0
  if (cp >= 400) return '红胜势'
  if (cp >= 100) return '红优'
  if (cp > -100) return '均势'
  if (cp > -400) return '黑优'
  return '黑胜势'
}

/** Ordered points over the game's position list; unanalysed positions stay null. */
export const seriesOf = (plies, evals) =>
  (plies || []).map((ply) => ({
    text: (ply && ply.text) || '',
    point: evals.get(evalKey(ply && ply.fen)) || null,
  }))

/** Positions of this game that still have no score, oldest first. */
export const gapsOf = (plies, evals, cap = 80) => {
  const out = []
  for (let index = 0; index < (plies || []).length; index += 1) {
    if (out.length >= cap) break
    const ply = plies[index]
    if (ply && ply.fen && !evals.has(evalKey(ply.fen))) out.push({ index, fen: ply.fen })
  }
  return out
}

/** Drop cached scores that no longer belong to this game (undo / new game). */
export const pruneTo = (evals, plies) => {
  const live = new Set((plies || []).map((ply) => evalKey(ply && ply.fen)))
  let removed = 0
  for (const key of Array.from(evals.keys())) {
    if (!live.has(key)) {
      evals.delete(key)
      removed += 1
    }
  }
  return removed
}

/**
 * Map a series onto an SVG box. Positions without a score are skipped, and a
 * null between two dots breaks the line — drawing straight through missing data
 * would invent a trend that was never measured. Long games are sampled down to
 * `maxDots` points (always keeping the last one).
 */
export const layout = (series, width, height, maxDots = 120, padX = 0) => {
  const list = series || []
  const count = list.length
  if (!count) return { dots: [], segments: [] }
  const stride = count > maxDots ? Math.ceil(count / maxDots) : 1
  const mid = height / 2
  const span = Math.max(0, mid - 3)
  const step = count > 1 ? (width - padX * 2) / (count - 1) : 0
  const dots = []
  let pendingGap = false
  for (let index = 0; index < count; index += 1) {
    const entry = list[index]
    if (!entry || !entry.point) {
      if (dots.length) pendingGap = true
      continue
    }
    if (index % stride !== 0 && index !== count - 1) continue
    dots.push({
      index,
      x: count > 1 ? padX + index * step : width / 2,
      y: mid - yOf(entry.point) * span,
      text: entry.text,
      point: entry.point,
      breakBefore: pendingGap,
    })
    pendingGap = false
  }
  const segments = []
  let run = []
  for (const dot of dots) {
    if (dot.breakBefore && run.length) {
      segments.push(run)
      run = []
    }
    run.push(dot)
  }
  if (run.length) segments.push(run)
  return { dots, segments }
}

/** "开局" / "第 1 手" — one ply is half a move. */
export const moveLabel = (index) => (index === 0 ? '开局' : '第 ' + Math.ceil(index / 2) + ' 手')
