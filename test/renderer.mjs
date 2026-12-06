/**
 * Renderer regression: draw order and marks, straight from the pure renderer.
 * Run: node test/renderer.mjs
 */
import { parseFen } from '../lib/rules.js'
import { parsePlacement } from '../client/src/game/position.js'
import { svgBoard } from '../client/src/game/renderer.js'
import { THEMES, themeOf } from '../client/src/themes/index.js'
import { CW, CH, EXP } from '../client/src/game/geometry.js'

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w'
// Red cannon on b6 can capture g6 over the screen on e6.
const CANNON = 'r1bakabr1/9/1cn1c4/pC2p1p1p/2p6/9/P3P1P1P/9/9/RNBAKABNR w'

let failed = 0
let passed = 0

function check(name, actual, expected) {
  if (actual === expected) {
    passed += 1
    return
  }
  failed += 1
  console.error(`FAIL  ${name}\n      expected ${JSON.stringify(expected)}\n      actual   ${JSON.stringify(actual)}`)
}

function render(overrides = {}, themeKey = 'A') {
  const board = parsePlacement(overrides.fen || CANNON)
  return svgBoard(themeOf(themeKey), {
    board,
    selected: null,
    targets: [],
    lastMove: null,
    flipped: false,
    inCheck: false,
    over: false,
    side: 'r',
    invalid: null,
    shake: null,
    arrow: null,
    arrowDim: false,
    ...overrides,
  })
}

/* ------------------------------------------------------------- geometry --- */

const blank = render({ fen: START })
check('viewBox covers the expanded canvas', blank.includes(`viewBox="${-EXP} ${-EXP} ${CW} ${CH}"`), true)
check('renders all 32 pieces', (blank.match(/<circle cx="[\d.]+" cy="[\d.]+" r="16"/g) || []).length, 32)

/* ------------------------------------------------------------ draw order --- */

const full = render({
  selected: 1 + 6 * 9,
  targets: ['c6', 'd6', 'g6'],
  lastMove: { from: 'c6', to: 'c5' },
  arrow: 'h2e2',
})

const idx = (needle) => full.indexOf(needle)
check('last move is drawn before the pieces', idx('stroke="#7a7266"') < idx('r="16"'), true)
check('pieces are drawn before the arrow', idx('r="16"') < idx('stroke="#0f766e"'), true)
check('arrow is drawn before the targets', idx('stroke="#0f766e"') < idx('r="5.4"'), true)
check('targets are drawn before the selection ring', idx('r="5.4"') < idx('stroke="#e08a1e"'), true)

/* ---------------------------------------------------------------- marks --- */

const capture = render({ selected: 1 + 6 * 9, targets: ['g6'] })
check('a capture target is a ring, not a dot', capture.includes('r="18" fill="none" stroke="#2f6fed"'), true)
check('a capture target hides no dot', capture.includes('r="5.4"'), false)

const quiet = render({ selected: 1 + 6 * 9, targets: ['c6'] })
check('an empty target is a dot', quiet.includes('r="5.4"'), true)

check('no selection ring without a selection', blank.includes('stroke="#e08a1e"'), false)
check('selection ring present when selected', full.includes('stroke="#e08a1e"'), true)

/* -------------------------------------------------------------- optional --- */

check('no arrow by default', blank.includes('#0f766e'), false)
check('arrow dims while a piece is selected', render({ arrow: 'h2e2', selected: 4 + 3 * 9, arrowDim: true }).includes('opacity="0.4"'), true)
check('invalid mark draws a pulsing cross', render({ invalid: 4 + 4 * 9 }).includes('xq-pulse'), true)

/* ------------------------------------------------------------------ skins --- */

for (const key of Object.keys(THEMES)) {
  const svg = render({ targets: ['c6'] }, key)
  check(`skin ${key} renders a board`, svg.startsWith('<svg') && svg.endsWith('</svg>'), true)
  check(`skin ${key} keeps the state colour`, svg.includes('#2f6fed'), true)
}

/* ------------------------------------------------------------------- done --- */

if (failed > 0) {
  console.error(`\n${failed} failed, ${passed} passed`)
  process.exit(1)
}
console.log(`OK  renderer: ${passed} checks passed`)
