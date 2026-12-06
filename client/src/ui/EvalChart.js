/* Evaluation history as a line: props in, SVG out.
 *
 * No state, no fetching, no clicks — the chart is a read-out. Hover text is a
 * native SVG <title>, so there is no tooltip layer to position or dismiss.
 * See docs/design/06-analysis-bar.md §4.
 */
import { h } from '../core/react.js'
import { layout, moveLabel, scoreText } from '../game/evals.js'

const W = 240
const HEIGHT = 44

const pathOf = (seg) =>
  seg.map((dot, index) => (index ? 'L' : 'M') + dot.x.toFixed(1) + ' ' + dot.y.toFixed(1)).join(' ')

const areaOf = (seg, mid) => {
  const first = seg[0]
  const last = seg[seg.length - 1]
  return (
    'M' + first.x.toFixed(1) + ' ' + mid +
    ' ' + seg.map((dot) => 'L' + dot.x.toFixed(1) + ' ' + dot.y.toFixed(1)).join(' ') +
    ' L' + last.x.toFixed(1) + ' ' + mid + ' Z'
  )
}

export function EvalChart({ series, theme }) {
  const A = theme.analysis
  const mid = HEIGHT / 2
  const { dots, segments } = layout(series, W, HEIGHT)
  const areas = segments.filter((seg) => seg.length > 1).map((seg) => areaOf(seg, mid))
  const current = series && series.length ? series.length - 1 : -1

  const clipped = (id, fill) =>
    h(
      'g',
      { clipPath: 'url(#' + id + ')' },
      areas.map((d, index) => h('path', { key: 'area' + index, d, fill, stroke: 'none' })),
    )

  return h(
    'svg',
    {
      width: '100%',
      height: HEIGHT,
      viewBox: '0 0 ' + W + ' ' + HEIGHT,
      preserveAspectRatio: 'none',
      role: 'img',
      'aria-label': '评分历史',
      style: { display: 'block', flex: '0 0 auto' },
    },
    h(
      'defs',
      null,
      h('clipPath', { id: 'xqEvalTop' }, h('rect', { x: 0, y: 0, width: W, height: mid })),
      h('clipPath', { id: 'xqEvalBottom' }, h('rect', { x: 0, y: mid, width: W, height: HEIGHT - mid })),
    ),
    h('line', {
      x1: 0,
      y1: mid,
      x2: W,
      y2: mid,
      stroke: A.axis,
      strokeWidth: 1,
      strokeDasharray: '3 3',
      vectorEffect: 'non-scaling-stroke',
    }),
    clipped('xqEvalTop', A.fillUp),
    clipped('xqEvalBottom', A.fillDown),
    segments.map((seg, index) =>
      h('path', {
        key: 'line' + index,
        d: pathOf(seg),
        fill: 'none',
        stroke: A.line,
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
        strokeLinecap: 'round',
        vectorEffect: 'non-scaling-stroke',
      }),
    ),
    dots.map((dot) => {
      const live = dot.index === current
      return h(
        'circle',
        {
          key: 'dot' + dot.index,
          cx: dot.x.toFixed(1),
          cy: dot.y.toFixed(1),
          r: live ? 2.8 : 1.7,
          fill: live ? A.red : A.line,
          stroke: live ? A.line : 'none',
          strokeWidth: live ? 1 : 0,
          vectorEffect: 'non-scaling-stroke',
        },
        h('title', null, moveLabel(dot.index) + (dot.text ? ' ' + dot.text : '') + ' · ' + scoreText(dot.point)),
      )
    }),
  )
}
