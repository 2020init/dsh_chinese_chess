/**
 * Evaluation history: identity, text and chart geometry.
 * Run: node test/evals.mjs
 */
import {
  evalKey,
  gapsOf,
  layout,
  moveLabel,
  plotValue,
  pointOf,
  pruneTo,
  scoreText,
  seriesOf,
  toPoint,
  verdictText,
  yOf,
  MATE_CP,
} from '../client/src/game/evals.js'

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

const near = (name, actual, expected, epsilon = 1e-6) => check(name, Math.abs(actual - expected) < epsilon, true)

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR'

/* ------------------------------------------------------------ identity --- */

check('evalKey drops the move counters', evalKey(START + ' w - - 0 1'), evalKey(START + ' w - - 7 42'))
check('evalKey keeps the side to move', evalKey(START + ' w - - 0 1') === evalKey(START + ' b - - 0 1'), false)
check('evalKey tolerates nonsense', evalKey(''), '')

/* -------------------------------------------------------------- points --- */

check('toPoint rejects a failed analysis', toPoint({ ok: false }), null)
check('toPoint keeps a centipawn score', toPoint({ ok: true, redScore: -35, mate: null, depth: 12 }), {
  cp: -35,
  mate: null,
  depth: 12,
})
check('toPoint keeps a mate score', toPoint({ ok: true, redScore: null, mate: 5, depth: 20 }), {
  cp: null,
  mate: 5,
  depth: 20,
})
check('toPoint drops an unscorable payload', toPoint({ ok: true, redScore: null, mate: null }), null)
check('pointOf mirrors toPoint', pointOf({ redScore: 210, mate: null, depth: 9 }), { cp: 210, mate: null, depth: 9 })

/* --------------------------------------------------------------- text --- */

check('scoreText positive', scoreText({ cp: 35, mate: null }), '+0.35')
check('scoreText negative', scoreText({ cp: -35, mate: null }), '-0.35')
check('scoreText zero', scoreText({ cp: 0, mate: null }), '0.00')
check('scoreText mate', scoreText({ cp: null, mate: 3 }), '杀 3')
check('scoreText mated', scoreText({ cp: null, mate: -3 }), '被杀 3')
check('scoreText empty', scoreText(null), '—')

check('verdict 400 is winning', verdictText({ cp: 400, mate: null }), '红胜势')
check('verdict 100 is better', verdictText({ cp: 100, mate: null }), '红优')
check('verdict 99 is level', verdictText({ cp: 99, mate: null }), '均势')
check('verdict -100 is black better', verdictText({ cp: -100, mate: null }), '黑优')
check('verdict -400 is black winning', verdictText({ cp: -400, mate: null }), '黑胜势')
check('verdict mate overrides the score', verdictText({ cp: 900, mate: -2 }), '黑胜势')

/* ---------------------------------------------------------- y mapping --- */

near('yOf is zero at level', yOf({ cp: 0, mate: null }), 0)
check('yOf rises with the score', yOf({ cp: 200, mate: null }) > yOf({ cp: 100, mate: null }), true)
check('yOf is bounded', Math.abs(yOf({ cp: 99999, mate: null })) <= 1, true)
check('mate saturates near the rail', yOf({ cp: null, mate: 1 }) > 0.99, true)
check('mate sits above any material advantage', yOf({ cp: null, mate: 1 }) > yOf({ cp: 900, mate: null }), true)
check('mate pins to MATE_CP', plotValue({ cp: null, mate: -1 }), -MATE_CP)

/* ------------------------------------------------------------- layout --- */

const empty = layout([], 240, 44)
check('layout empty', empty.dots.length + empty.segments.length, 0)

const single = layout([{ text: '炮二平五', point: { cp: 0, mate: null } }], 240, 44)
check('layout single dot is centred', single.dots[0].x, 120)
check('layout single dot is on the zero line', single.dots[0].y, 22)
check('layout single dot is one segment', single.segments.length, 1)

const continuous = layout(
  [
    { text: '', point: { cp: 0, mate: null } },
    { text: '炮二平五', point: { cp: 100, mate: null } },
    { text: '马8进7', point: { cp: -100, mate: null } },
  ],
  240,
  44,
)
check('layout keeps one segment without gaps', continuous.segments.length, 1)
check('layout spreads dots across the width', [continuous.dots[0].x, continuous.dots[2].x], [0, 240])
check('layout puts a Red edge above the midline', continuous.dots[1].y < 22, true)
check('layout puts a Black edge below the midline', continuous.dots[2].y > 22, true)

const gapped = layout(
  [
    { text: '', point: { cp: 0, mate: null } },
    { text: '炮二平五', point: null },
    { text: '马8进7', point: { cp: 140, mate: null } },
  ],
  240,
  44,
)
check('layout breaks the line at a gap', gapped.segments.length, 2)
check('layout still yields every scored dot', gapped.dots.length, 2)

const long = layout(
  Array.from({ length: 300 }, (_, index) => ({ text: 'm' + index, point: { cp: index, mate: null } })),
  240,
  44,
)
check('layout samples long games down', long.dots.length <= 120, true)
check('layout keeps the newest point', long.dots[long.dots.length - 1].index, 299)

/* -------------------------------------------------------------- series --- */

const plies = [
  { fen: START + ' w - - 0 1', text: '' },
  { fen: START + ' b - - 1 1', text: '炮二平五' },
]
const store = new Map([[evalKey(plies[0].fen), { cp: 0, mate: null, depth: 9 }]])
const series = seriesOf(plies, store)
check('seriesOf aligns with the position list', series.length, 2)
check('seriesOf fills known points', series[0].point.cp, 0)
check('seriesOf leaves unknown points empty', series[1].point, null)
check('seriesOf carries the notation', series[1].text, '炮二平五')

check('gapsOf finds the unscored position', gapsOf(plies, store), [{ index: 1, fen: plies[1].fen }])
check('gapsOf respects the cap', gapsOf(plies, new Map(), 1).length, 1)
check('gapsOf is empty when everything is scored', gapsOf(plies, new Map([[evalKey(plies[0].fen), {}], [evalKey(plies[1].fen), {}]])).length, 0)

const cache = new Map([
  [evalKey(plies[0].fen), { cp: 0, mate: null }],
  ['stale position w - -', { cp: 7, mate: null }],
])
check('pruneTo drops the positions of another game', pruneTo(cache, plies), 1)
check('pruneTo keeps the live positions', cache.size, 1)

check('moveLabel names the opening', moveLabel(0), '开局')
check('moveLabel counts whole moves', [moveLabel(1), moveLabel(2), moveLabel(3)], ['第 1 手', '第 1 手', '第 2 手'])

if (failed) {
  console.error(`\n${passed} passed, ${failed} failed`)
  process.exit(1)
}
console.log(`evals: ${passed} checks passed`)
