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
const { evalKey, scoreText } = await import('../client/src/game/evals.js')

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
check('chart viewBox', chart.props.viewBox, '0 0 240 44')
check('chart does not scale uniformly', chart.props.preserveAspectRatio, 'none')
check('chart is sized by its parent width', chart.props.width, '100%')

const circles = collect(chart, 'circle')
check('one dot per scored position', circles.length, 4)
check('every dot carries hover text', circles.every((dot) => textOf(dot).includes('手') || textOf(dot) === '开局 · 0.00'), true)

const moveDot = circles[1]
check('hover text names the move', textOf(moveDot), '第 1 手 炮二平五 · +0.35')
check('hover text for black keeps the sign', textOf(circles[2]), '第 1 手 马8进7 · -1.20')

const last = circles[circles.length - 1]
check('the newest dot is emphasised', last.props.r, 2.8)
check('older dots are small', circles[0].props.r, 1.7)
check('the newest dot uses the red token', last.props.fill, A.red)
check('dots use the line colour otherwise', circles[0].props.fill, A.line)

const lines = collect(chart, 'path').filter((path) => path.props.stroke === A.line)
check('one polyline for a continuous game', lines.length, 1)
check('the polyline uses every dot', lines[0].props.d.split('L').length - 1, 3)
check('the polyline keeps its width when scaled', lines[0].props.vectorEffect, 'non-scaling-stroke')

const areas = collect(chart, 'path').filter((path) => path.props.stroke === 'none')
check('two clipped areas (Red above, Black below)', areas.length, 2)
check('the Red area uses the Red fill', areas[0].props.fill, A.fillUp)
check('the Black area uses the Black fill', areas[1].props.fill, A.fillDown)

const axis = collect(chart, 'line')
check('a dashed zero line sits in the middle', [axis[0].props.y1, axis[0].props.strokeDasharray], [22, '3 3'])
check('the zero line uses the axis token', axis[0].props.stroke, A.axis)

/* ----------------------------------------------------------------- gaps --- */

const gapped = EvalChart({
  series: [series[0], { text: '', point: null }, series[3]],
  theme,
})
const gapLines = collect(gapped, 'path').filter((path) => path.props.stroke === A.line)
check('a gap splits the line', gapLines.length, 2)
check('the gap still shows the scored dots', collect(gapped, 'circle').length, 2)
check('no area is drawn for isolated dots', collect(gapped, 'path').filter((path) => path.props.stroke === 'none').length, 0)

/* ---------------------------------------------------------------- empty --- */

const empty = EvalChart({ series: [], theme })
check('an empty game still renders the axis', collect(empty, 'line').length, 1)
check('an empty game has no dots', collect(empty, 'circle').length, 0)
check('an empty game has no line', collect(empty, 'path').filter((path) => path.props.stroke === A.line).length, 0)

/* ------------------------------------------------------------------ svg --- */

const arg = process.argv.indexOf('--svg')
if (arg > -1 && process.argv[arg + 1]) {
  const out = process.argv[arg + 1]
  const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const attrs = (props) =>
    Object.entries(props)
      .filter(([key, value]) => typeof value === 'string' || typeof value === 'number')
      .filter(([key]) => key !== 'children')
      .map(([key, value]) => `${key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${esc(value)}"`)
      .join(' ')
  const render = (node) => {
    if (node === null || node === undefined || node === false) return ''
    if (typeof node === 'string' || typeof node === 'number') return esc(node)
    if (Array.isArray(node)) return node.map(render).join('')
    const body = (node.children || []).map(render).join('')
    return `<${node.type} ${attrs(node.props)}>${body}</${node.type}>`
  }
  const svg = render(chart).replace(
    '<svg ',
    `<svg xmlns="http://www.w3.org/2000/svg" style="background:${theme.panel.bg}" `,
  )
  writeFileSync(out, `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`, 'utf8')
  console.log('wrote', out)
  check('svg dump contains the axis', svg.includes('stroke-dasharray'), true)
}

if (failed) {
  console.error(`\n${passed} passed, ${failed} failed`)
  process.exit(1)
}
console.log(`chart: ${passed} checks passed`)
