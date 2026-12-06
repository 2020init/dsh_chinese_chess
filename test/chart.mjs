/**
 * EvalChart render test: the component is called directly with a stub
 * `createElement`, so the assertions run on the real element tree — same
 * approach as test/renderer.mjs. Pass `--svg <file>` to dump the drawing for a
 * visual check.
 * Run: node test/chart.mjs [--svg out.svg]
 */
import { writeFileSync } from 'node:fs'
import { setReact } from '../client/src/core/react.js'

// Collect elements instead of rendering them.
setReact({
  createElement: (type, props, ...children) => ({
    type,
    props: props || {},
    children: children.flat ? children.flat(Infinity) : children,
  }),
})

const { EvalChart } = await import('../client/src/ui/EvalChart.js')
const { THEMES } = await import('../client/src/themes/index.js')

let failed = 0
let passed = 0

const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) passed += 1
  else {
    failed += 1
    console.error(`FAIL  ${name}\n      expected ${JSON.stringify(expected)}\n      actual   ${JSON.stringify(actual)}`)
  }
  return ok
}

const walk = (node, visit) => {
  if (!node || typeof node !== 'object') return
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}

const collect = (node, type) => {
  const out = []
  walk(node, (item) => {
    if (item.type === type) out.push(item)
  })
  return out
}

const textOf = (node) => (node.children || []).map((child) => (typeof child === 'string' ? child : textOf(child))).join('')

/* ------------------------------------------------------------- fixtures --- */

const point = (cp, mate = null) => ({ cp, mate, depth: 12 })
const series = [
  { text: '', point: point(0) },
  { text: '炮二平五', point: point(35) },
  { text: '马8进7', point: point(-120) },
  { text: '马二进三', point: point(240) },
]
const theme = THEMES.A
const A = theme.analysis

/* --------------------------------------------------------------- render --- */

const chart = EvalChart({ series, theme })
check('chart is an svg', chart.type, 'svg')
check('chart is laid out in pixels, not stretched', chart.props.viewBox, '0 0 260 44')
check('chart has no non-uniform scaling', chart.props.preserveAspectRatio, undefined)
check('chart can be widened by the panel', EvalChart({ series, theme, width: 420 }).props.viewBox, '0 0 420 44')

const circles = collect(chart, 'circle')
const hits = circles.filter((dot) => dot.props.fill === 'transparent')
const now = circles.filter((dot) => dot.props.fill !== 'transparent')
check('one hit target per scored position', hits.length, 4)
check('only the newest position is drawn as a dot', now.length, 1)
check('the newest dot is the right size', now[0].props.r, 3)
check('the newest dot takes the leading side colour', now[0].props.fill, A.red)
check('the newest dot has a background halo', now[0].props.stroke, theme.panel.bg)

check('every hit target carries hover text', hits.every((dot) => textOf(dot).length > 0), true)
check('hover text names the move', textOf(hits[1]), '第 1 手 炮二平五 · +0.35')
check('hover text for black keeps the sign', textOf(hits[2]), '第 1 手 马8进7 · -1.20')
check('hit targets are wide enough to catch the pointer', hits[0].props.r >= 4, true)

const lines = collect(chart, 'path').filter((path) => path.props.stroke === A.line)
check('one polyline for a continuous game', lines.length, 1)
check('the polyline uses every position', lines[0].props.d.split('L').length - 1, 3)
check('the polyline is visible at 1px scale', lines[0].props.strokeWidth, 1.6)

const areas = collect(chart, 'path').filter((path) => path.props.stroke === 'none')
check('one soft area under the curve', areas.length, 1)
check('the area uses the gradient', areas[0].props.fill, 'url(#xqEvalFill)')
check('the area fades instead of forming a slab', collect(chart, 'linearGradient').length, 1)

const axis = collect(chart, 'line')
check('a dashed zero line sits in the middle', [axis[0].props.y1, axis[0].props.strokeDasharray], [22, '2 3'])
check('the zero line uses the axis token', axis[0].props.stroke, A.axis)

/* ----------------------------------------------------------------- gaps --- */

const gapped = EvalChart({
  series: [series[0], { text: '', point: null }, series[3]],
  theme,
})
const gapLines = collect(gapped, 'path').filter((path) => path.props.stroke === A.line)
check('a gap splits the line', gapLines.length, 2)
check('the gap still offers every scored hit target', collect(gapped, 'circle').length, 3)
check('isolated dots draw no area', collect(gapped, 'path').filter((path) => path.props.stroke === 'none').length, 0)

/* ---------------------------------------------------------------- empty --- */

const empty = EvalChart({ series: [], theme })
check('an empty game still renders the zero line', collect(empty, 'line').length, 1)
check('an empty game has no dots', collect(empty, 'circle').length, 0)
check('an empty game has no curve', collect(empty, 'path').filter((path) => path.props.stroke === A.line).length, 0)

/* ----------------------------------------------------------------- black --- */

const blackLed = EvalChart({ series: [series[0], series[2]], theme })
const blackDot = collect(blackLed, 'circle').find((dot) => dot.props.fill !== 'transparent')
check('a black-led position marks the dot dark', blackDot.props.fill, A.black)

/* ------------------------------------------------------------------ svg --- */

const arg = process.argv.indexOf('--svg')
if (arg > -1 && process.argv[arg + 1]) {
  const out = process.argv[arg + 1]
  const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const attrs = (props) =>
    Object.entries(props)
      .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
      .map(([key, value]) => `${key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${esc(value)}"`)
      .join(' ')
  const render = (node) => {
    if (node === null || node === undefined || node === false) return ''
    if (typeof node === 'string' || typeof node === 'number') return esc(node)
    if (Array.isArray(node)) return node.map(render).join('')
    const body = (node.children || []).map(render).join('')
    return `<${node.type} ${attrs(node.props)}>${body}</${node.type}>`
  }
  const svg = render(chart).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  writeFileSync(out, `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`, 'utf8')
  console.log('wrote', out)
}

if (failed) {
  console.error(`\n${passed} passed, ${failed} failed`)
  process.exit(1)
}
console.log(`chart: ${passed} checks passed`)
