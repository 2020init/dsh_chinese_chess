/* Evaluation history as a line: props in, SVG out.
 *
 * No state and no fetching — the chart is a read-out. Hover text is a native SVG
 * <title> on an invisible hit target, so there is no tooltip layer to position,
 * and no bead-like row of visible dots across the curve.
 *
 * `width` arrives as measured pixels (the panel measures the container), so one
 * user unit is one CSS pixel: strokes stay 1px and dots stay round no matter how
 * wide the sidebar gets. See docs/design/06-analysis-bar.md §4.
 */
import { h } from '../core/react.js'
import { layout, moveLabel, plotValue, scoreText } from '../game/evals.js'

const HEIGHT = 44
const PAD_X = 4

const pathOf = (seg) =>
  seg.map((dot, index) => (index ? 'L' : 'M') + dot.x.toFixed(1) + ' ' + dot.y.toFixed(1)).join(' ')

const areaOf = (seg, bottom) => {
  const first = seg[0]
  const last = seg[seg.length - 1]
  return (
    'M' + first.x.toFixed(1) + ' ' + bottom +
    ' ' + seg.map((dot) => 'L' + dot.x.toFixed(1) + ' ' + dot.y.toFixed(1)).join(' ') +
    ' L' + last.x.toFixed(1) + ' ' + bottom + ' Z'
  )
}

export function EvalChart({ series, theme, width = 260 }) {
  const A = theme.analysis
  const W = Math.max(60, Math.round(width))
  const mid = HEIGHT / 2
  const { dots, segments } = layout(series, W, HEIGHT, 120, PAD_X)
  const areas = segments.filter((seg) => seg.length > 1).map((seg) => areaOf(seg, HEIGHT))
  const last = series && series.length ? series.length - 1 : -1
  const spacing = dots.length > 1 ? Math.abs(dots[1].x - dots[0].x) : W
  const hit = Math.min(9, Math.max(4, spacing / 2))

  return h(
    'svg',
    {
      width: W,
      height: HEIGHT,
      viewBox: '0 0 ' + W + ' ' + HEIGHT,
      role: 'img',
      'aria-label': '评分历史',
      style: { display: 'block' },
    },
    h(
      'defs',
      null,
      h(
        'linearGradient',
        { id: 'xqEvalFill', x1: 0, y1: 0, x2: 0, y2: 1 },
        h('stop', { offset: '0%', stopColor: A.line, stopOpacity: 0.20 }),
        h('stop', { offset: '100%', stopColor: A.line, stopOpacity: 0.01 }),
      ),
    ),
    // Zero line: level, not an axis to read values off.
    h('line', {
      x1: 0,
      y1: mid,
      x2: W,
      y2: mid,
      stroke: A.axis,
      strokeWidth: 1,
      strokeDasharray: '2 3',
    }),
    areas.map((d, index) => h('path', { key: 'area' + index, d, fill: 'url(#xqEvalFill)', stroke: 'none' })),
    segments.map((seg, index) =>
      h('path', {
        key: 'line' + index,
        d: pathOf(seg),
        fill: 'none',
        stroke: A.line,
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
        strokeLinecap: 'round',
      }),
    ),
    // Invisible hit targets: one per scored position, carrying the hover text.
    // Drawing a visible dot per position turned the curve into a row of beads.
    dots.map((dot) =>
      h(
        'circle',
        { key: 'hit' + dot.index, cx: dot.x.toFixed(1), cy: dot.y.toFixed(1), r: hit, fill: 'transparent' },
        h('title', null, moveLabel(dot.index) + (dot.text ? ' ' + dot.text : '') + ' · ' + scoreText(dot.point)),
      ),
    ),
    dots
      .filter((dot) => dot.index === last)
      .map((dot) =>
        h('circle', {
          key: 'now',
          cx: dot.x.toFixed(1),
          cy: dot.y.toFixed(1),
          r: 3,
          fill: plotValue(dot.point) >= 0 ? A.red : A.black,
          stroke: theme.panel.bg,
          strokeWidth: 1.5,
        }),
      ),
  )
}
