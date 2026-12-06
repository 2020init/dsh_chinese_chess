/**
 * Xiangqi — Client half (M1.6).
 *
 * The board is a **right-sidebar tab** (PRD FR-UX-06): registered through
 * `ctx.sidebarRightTabs`, rendered into the `sidebar.right.pane.tab` slot, and
 * opened with `ctx.sidebarRight.openTab()`. Nothing is injected into the
 * composer dock (FR-UX-09).
 *
 * M1.6 — design notes:
 *   - state colours are fixed: amber = selected, blue = legal, ink = history,
 *     red = check;
 *   - draw order is `pieces → targets → selection`, so a capture target is never
 *     hidden under the piece it captures (that was the cannon bug);
 *   - three selectable skins (A wood / B flat / C paper), token-only: the
 *     renderer never branches on a theme id, it only reads tokens;
 *   - SVG is emitted as a string and mounted with dangerouslySetInnerHTML — the
 *     content is built exclusively from local constants and FEN letters.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-xiangqi',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /* ------------------------------------------------------------ geometry --- */
    const FILES = 9
    const RANKS = 10
    const CELL = 38
    const PAD = 20
    const W = PAD * 2 + CELL * (FILES - 1) // 344
    const H = PAD * 2 + CELL * (RANKS - 1) // 382
    // The canvas is expanded past the grid so the outer frame never crosses a
    // piece: pieces reach PAD - 16 = 4px, the frame sits at -9..-2.
    const EXP = 9
    const CW = W + EXP * 2 // 362
    const CH = H + EXP * 2 // 400

    const MIN_THINK_PAUSE_MS = 550
    const SOUND_KEY = 'xiangqi.sound'
    const THEME_KEY = 'xiangqi.theme'
    const ANALYSIS_KEY = 'xiangqi.analysis'
    const ANALYSIS_MS_KEY = 'xiangqi.analysis.ms'
    const ARROW_KEY = 'xiangqi.analysis.arrow'
    const ANALYSIS_LEVELS = [300, 500, 2000]
    const ENGINE_URL = 'https://github.com/official-pikafish/Pikafish/releases/latest'
    const TAB_ID = '@local/dsh-xiangqi/tab'
    const KIND = 'xiangqi'

    // State colours are deliberately theme-independent.
    const SEL = '#e08a1e' // selected piece
    const TGT = '#2f6fed' // legal move
    const LST = '#7a7266' // last move
    const CHK = '#d93025' // check / illegal
    const ARROW = '#0f766e' // engine recommendation

    const GLYPH = {
      K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
      k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒',
    }

    const REASON_TEXT = {
      'must-resolve-check': '正被将军，只能走能挡将、吃子或移将的棋子',
      'no-legal-moves': '这枚棋子现在没有合法着法（被牵制）',
      'self-check': '这步会让己方被将军',
      'not-your-turn': '现在不是你的回合',
      'opponent-piece': '那是对方的棋子',
      'illegal-target': '这步不合法',
    }

    const normalize = (ch) => (ch === 'H' ? 'N' : ch === 'E' ? 'B' : ch === 'h' ? 'n' : ch === 'e' ? 'b' : ch)

    const base = () => {
      const t = window.__DSH_TRANSPORT__
      return (t && t.streamBaseUrl) || ''
    }
    const api = (path) => base() + '/xiangqi/api/' + path

    const report = (payload) => {
      try {
        const img = new window.Image()
        img.src = api('report') + '?d=' + encodeURIComponent(JSON.stringify(payload))
      } catch {
        /* diagnostics only */
      }
    }

    // Browser-side crashes are invisible to the agent (a throwing slot entry
    // blanks its surface), so one hook per page reports them to the host log.
    if (!window.__xqErrorHook) {
      window.__xqErrorHook = true
      window.addEventListener('error', (event) => {
        const message = String(event.message || '')
        // Chrome reports benign ResizeObserver bookkeeping as an error event.
        if (/ResizeObserver loop/.test(message)) return
        report({
          phase: 'client-error',
          message,
          source: String(event.filename || ''),
          stack: String((event.error && event.error.stack) || '').slice(0, 600),
        })
      })
      window.addEventListener('unhandledrejection', (event) => {
        const reason = event.reason
        report({
          phase: 'client-rejection',
          message: String((reason && reason.message) || reason || ''),
          stack: String((reason && reason.stack) || '').slice(0, 600),
        })
      })
    }

    const fileOf = (sq) => sq % FILES
    const rankOf = (sq) => Math.floor(sq / FILES)
    const xAt = (file) => PAD + file * CELL
    const toUci = (sq) => 'abcdefghi'[fileOf(sq)] + rankOf(sq)
    const fromUci = (uci) => 'abcdefghi'.indexOf(uci[0]) + Number(uci[1]) * FILES

    function parsePlacement(fen) {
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

    /* --------------------------------------------------------------- skins --- */
    // Token-only themes: the renderer reads fields, it never compares ids.
    const KAI = '"KaiTi","STKaiti","PingFang SC",serif'
    const SANS = 'system-ui,"Segoe UI","Microsoft YaHei",sans-serif'

    const THEMES = {
      A: {
        key: 'A',
        name: '木质',
        panel: { bg: '#f6f1e6', border: '#e3d8c2', ink: '#42351f', sub: '#8a7857', chip: '#ecdfc6', rule: 'rgba(120,100,70,.16)' },
        board: {
          fill: 'url(#xqSurface)',
          stroke: 'none',
          radius: 10,
          vignette: ['#7a5a30', 0.12],
          frames: [
            [1.8, '#a9855a', 3],
            [0.9, '#d9c39a', 7],
          ],
          grid: '#96795a',
          gridW: 0.9,
          crest: true,
          river: '#9d7f52',
          riverLS: 4,
          riverFont: KAI,
        },
        piece: { fill: 'url(#xqPiece)', ring: 1.8, inner: 0.55, shadow: 'url(#xqShadow)', font: KAI, size: 17, weight: 700, hi: 0.38 },
        side: { red: '#a52a1e', black: '#26313c' },
        btn: { main: '#8a5a2b', mainText: '#fffdf7', ghost: '#6b5535', ghostBorder: '#d9c8a8' },
        analysis: { text: '#4a3c2a', muted: '#8a7857', track: '#e6d8bf', red: '#b3261e', black: '#2b333d' },
        defs: `<radialGradient id="xqSurface" cx="42%" cy="34%" r="80%">
            <stop offset="0" stop-color="#fdf1d5"/><stop offset=".58" stop-color="#f6e4bd"/><stop offset="1" stop-color="#e6cc9c"/></radialGradient>
          <radialGradient id="xqPiece" cx="36%" cy="30%" r="76%">
            <stop offset="0" stop-color="#fffef9"/><stop offset=".62" stop-color="#fbf0d6"/><stop offset="1" stop-color="#eedab0"/></radialGradient>
          <filter id="xqSoft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>
          <filter id="xqShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.5" flood-color="#4a2f0c" flood-opacity=".30"/></filter>`,
      },
      B: {
        key: 'B',
        name: '扁平',
        panel: { bg: '#ffffff', border: '#e5e7eb', ink: '#111827', sub: '#6b7280', chip: '#eef2ff', rule: '#eef1f5' },
        board: {
          fill: '#f7f9fc',
          stroke: '#e4e9f0',
          radius: 10,
          vignette: null,
          frames: [],
          grid: '#aebccd',
          gridW: 1,
          crest: false,
          river: '#94a3b8',
          riverLS: 4,
          riverFont: SANS,
        },
        piece: { fill: '#ffffff', ring: 2, inner: 0, shadow: 'url(#xqShadow)', font: SANS, size: 16, weight: 600, hi: 0.55 },
        side: { red: '#dc2626', black: '#1f2937' },
        btn: { main: '#2563eb', mainText: '#ffffff', ghost: '#374151', ghostBorder: '#d7dde5' },
        analysis: { text: '#111827', muted: '#6b7280', track: '#e5e7eb', red: '#dc2626', black: '#1f2937' },
        defs: `<filter id="xqShadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#0f172a" flood-opacity=".10"/></filter>`,
      },
      C: {
        key: 'C',
        name: '宣纸',
        panel: { bg: '#faf7ef', border: '#e3dccb', ink: '#3f382e', sub: '#8b8271', chip: '#efe9db', rule: 'rgba(120,100,70,.16)' },
        board: {
          fill: 'url(#xqSurface)',
          stroke: 'none',
          radius: 3,
          vignette: ['#8a7a5c', 0.05],
          frames: [[1.1, '#b9a888', 4]],
          grid: '#9c8e76',
          gridW: 0.7,
          crest: true,
          river: '#8c7d66',
          riverLS: 5,
          riverFont: KAI,
        },
        piece: { fill: '#fffdf7', ring: 1.6, inner: 0.5, shadow: 'none', font: KAI, size: 17, weight: 700, hi: 0.4 },
        side: { red: '#9c2f22', black: '#2f2a24' },
        btn: { main: '#3f382e', mainText: '#fdfaf3', ghost: '#5c5346', ghostBorder: '#d5cbb5' },
        analysis: { text: '#3f382e', muted: '#8b8271', track: '#e8e0cf', red: '#9c2f22', black: '#2f2a24' },
        defs: `<radialGradient id="xqSurface" cx="46%" cy="38%" r="82%">
            <stop offset="0" stop-color="#fefcf6"/><stop offset="1" stop-color="#f6efe0"/></radialGradient>
          <filter id="xqSoft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>`,
      },
    }

    const THEME_ORDER = ['A', 'B', 'C']
    const themeOf = (key) => THEMES[key] || THEMES.A

    const readTheme = () => {
      try {
        const raw = window.localStorage.getItem(THEME_KEY)
        return THEMES[raw] ? raw : 'A'
      } catch {
        return 'A'
      }
    }

    const readPref = (key, fallback) => {
      try {
        const raw = window.localStorage.getItem(key)
        return raw === null ? fallback : raw
      } catch {
        return fallback
      }
    }
    const writePref = (key, value) => {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        /* private mode */
      }
    }
    const writeTheme = (key) => {
      try {
        window.localStorage.setItem(THEME_KEY, key)
      } catch {
        /* private mode */
      }
    }

    /* ------------------------------------------------------------- renderer --- */
    // Pure string builders. `theme` is a token set; no behaviour depends on its
    // identity (see DEV-PLAN §4.1).
    function svgPiece(t, file, rank, ch, yAt, opts) {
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

    function svgBoard(t, view) {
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

    /* ---------------------------------------------------------------- sound --- */
    const sound = {
      ctx: null,
      on: true,
      ensure() {
        if (this.ctx) return this.ctx
        const AC = window.AudioContext || window.webkitAudioContext
        if (!AC) return null
        try {
          this.ctx = new AC()
        } catch {
          this.ctx = null
        }
        return this.ctx
      },
      tone(freq, duration, type, gain) {
        const ctx = this.ensure()
        if (!ctx) return
        const osc = ctx.createOscillator()
        const amp = ctx.createGain()
        osc.type = type
        osc.frequency.value = freq
        const now = ctx.currentTime
        amp.gain.setValueAtTime(gain, now)
        amp.gain.exponentialRampToValueAtTime(0.0001, now + duration)
        osc.connect(amp)
        amp.connect(ctx.destination)
        osc.start(now)
        osc.stop(now + duration)
      },
      play(kind) {
        if (!this.on) return
        if (kind === 'move') this.tone(660, 0.07, 'sine', 0.05)
        else if (kind === 'capture') this.tone(220, 0.14, 'triangle', 0.08)
        else if (kind === 'check') {
          this.tone(920, 0.12, 'sine', 0.06)
          setTimeout(() => {
            if (this.on) this.tone(700, 0.16, 'sine', 0.06)
          }, 130)
        }
      },
    }

    /* ------------------------------------------------------------------ api --- */
    const store = {
      listeners: new Set(),
      state: null,
      set(next) {
        store.state = next
        for (const fn of store.listeners) fn(next)
      },
      subscribe(fn) {
        store.listeners.add(fn)
        return () => store.listeners.delete(fn)
      },
    }

    function useGameState() {
      const [state, setState] = React.useState(store.state)
      React.useEffect(() => store.subscribe(setState), [])
      return [state, store.set]
    }

    async function fetchState() {
      try {
        const res = await fetch(api('state'))
        const body = await res.json()
        if (body.state) store.set(body.state)
        return body.state
      } catch (error) {
        return null
      }
    }

    /* ---------------------------------------------------------- error guard --- */
    class Boundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      componentDidCatch(error) {
        report({
          phase: 'client-boundary',
          message: String((error && error.message) || error),
          stack: String((error && error.stack) || '').slice(0, 600),
        })
      }
      render() {
        if (!this.state.error) return this.props.children
        return h(
          'div',
          { style: { padding: 14, fontSize: 12, color: 'var(--dsw-alias-text-secondary, #666)' } },
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '象棋渲染失败'),
          h('div', { style: { opacity: 0.75, wordBreak: 'break-all' } }, String((this.state.error && this.state.error.message) || this.state.error)),
          h(
            'button',
            { onClick: () => this.setState({ error: null }), style: { marginTop: 10, fontSize: 11, padding: '2px 10px' } },
            '重试',
          ),
        )
      }
    }

    /* ---------------------------------------------------------------- board --- */
    function Board() {
      const [state, setState] = useGameState()
      const [selected, setSelected] = React.useState(null)
      const [targets, setTargets] = React.useState([])
      const [note, setNote] = React.useState('')
      const [toast, setToast] = React.useState('')
      const [thinking, setThinking] = React.useState(false)
      const [diff, setDiff] = React.useState(2)
      const [themeKey, setThemeKey] = React.useState(readTheme)
      const [menuOpen, setMenuOpen] = React.useState(false)
      const [engineInfo, setEngineInfo] = React.useState(null)
      const [soundOn, setSoundOn] = React.useState(() => {
        try {
          return window.localStorage.getItem(SOUND_KEY) !== 'off'
        } catch {
          return true
        }
      })
      const [shakeSq, setShakeSq] = React.useState(null)
      const [invalidSq, setInvalidSq] = React.useState(null)
      const [analysisOpen, setAnalysisOpen] = React.useState(() => readPref(ANALYSIS_KEY, 'closed') === 'open')
      const [analysisMs, setAnalysisMs] = React.useState(() => {
        const value = Number(readPref(ANALYSIS_MS_KEY, '500'))
        return ANALYSIS_LEVELS.includes(value) ? value : 500
      })
      const [arrowOn, setArrowOn] = React.useState(() => readPref(ARROW_KEY, 'off') === 'on')
      const [analysis, setAnalysis] = React.useState(null)
      const [analysisBusy, setAnalysisBusy] = React.useState(false)
      const [analysisError, setAnalysisError] = React.useState('')
      const [analysisTick, setAnalysisTick] = React.useState(0)
      const [analysisMenu, setAnalysisMenu] = React.useState(false)
      const analysisSeq = React.useRef(0)

      const timerRef = React.useRef(null)
      const toastTimer = React.useRef(null)
      const markTimer = React.useRef(null)
      const menuRef = React.useRef(null)

      const theme = themeOf(themeKey)
      sound.on = soundOn

      const humanSide = state ? state.humanSide : 'r'
      const flipped = humanSide === 'b'
      // Derived early: the analysis effect needs it in its dependency list.
      const engineMissing = !!(engineInfo && engineInfo.available === false)

      const showToast = React.useCallback((text) => {
        setToast(text)
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(() => setToast(''), 2400)
      }, [])

      // The plugin ships no engine, so "no engine" is an expected first-run
      // state, not an error: probe once on mount and guide the user.
      const checkEngine = React.useCallback(() => {
        fetch(api('engine/status'))
          .then((r) => r.json())
          .then((body) => {
            setEngineInfo(body)
            if (body.available) fetchState()
          })
          .catch(() => setEngineInfo({ available: false, error: '状态请求失败' }))
      }, [])

      React.useEffect(() => {
        report({ phase: 'boot', version: 'm1.6', theme: themeKey, href: window.location.href })
        checkEngine()
        fetchState().then((s) => {
          if (s && s.difficulty) setDiff(s.difficulty)
        })
        return () => {
          if (timerRef.current) clearTimeout(timerRef.current)
          if (toastTimer.current) clearTimeout(toastTimer.current)
          if (markTimer.current) clearTimeout(markTimer.current)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      // Board evaluation for the position the player is looking at. Debounced,
      // skipped while the engine is thinking (it would queue behind the reply),
      // and older responses are dropped by sequence number.
      const currentFen = state ? state.fen : null
      React.useEffect(() => {
        if (!currentFen || thinking || engineMissing) return undefined
        const seq = analysisSeq.current + 1
        analysisSeq.current = seq
        setAnalysisBusy(true)
        const timer = setTimeout(() => {
          fetch(api('analyze') + '?ms=' + analysisMs)
            .then((r) => r.json())
            .then((body) => {
              if (seq !== analysisSeq.current) return
              if (!body.ok) {
                setAnalysis(null)
                setAnalysisError(body.error || '分析失败')
                return
              }
              setAnalysis(body)
              setAnalysisError('')
            })
            .catch(() => {
              if (seq !== analysisSeq.current) return
              setAnalysis(null)
              setAnalysisError('分析不可用')
            })
            .finally(() => {
              if (seq === analysisSeq.current) setAnalysisBusy(false)
            })
        }, 200)
        return () => {
          clearTimeout(timer)
          analysisSeq.current += 1
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [currentFen, thinking, engineMissing, analysisMs, analysisTick])

      // Close the settings menu on an outside click or Escape.
      React.useEffect(() => {
        if (!menuOpen) return undefined
        const onDown = (event) => {
          if (menuRef.current && menuRef.current.contains(event.target)) return
          setMenuOpen(false)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') setMenuOpen(false)
        }
        document.addEventListener('pointerdown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [menuOpen])

      const post = (path, body) =>
        fetch(api(path), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        }).then((r) => r.json())

      const act = (path, body) =>
        post(path, body).then((res) => {
          if (res.state) setState(res.state)
          setSelected(null)
          setTargets([])
          setNote('')
        })

      const flash = (sq) => {
        setInvalidSq(sq)
        if (markTimer.current) clearTimeout(markTimer.current)
        markTimer.current = setTimeout(() => setInvalidSq(null), 1600)
      }

      const shake = (sq) => {
        setShakeSq(sq)
        setTimeout(() => setShakeSq(null), 480)
      }

      const explain = (from, to) =>
        fetch(api('explain') + '?from=' + toUci(from) + '&to=' + toUci(to))
          .then((r) => r.json())
          .then((body) => REASON_TEXT[body.reason] || REASON_TEXT['illegal-target'])
          .catch(() => REASON_TEXT['illegal-target'])

      const engineReply = React.useCallback(
        (level, pause = MIN_THINK_PAUSE_MS) => {
          if (timerRef.current) clearTimeout(timerRef.current)
          setThinking(true)
          timerRef.current = setTimeout(() => {
            const started = Date.now()
            post('engine/move', { difficulty: level })
              .then((body) => {
                setThinking(false)
                if (!body.ok) {
                  showToast(body.error || '引擎没有应着')
                  return
                }
                setState(body.state)
                if (body.state.lastMove && body.state.lastMove.captured) sound.play('capture')
                else sound.play('move')
                if (body.state.inCheck) setTimeout(() => sound.play('check'), 160)
                const info = body.engine || {}
                const score =
                  info.score && typeof info.score.value === 'number'
                    ? info.score.type === 'mate'
                      ? '杀 ' + info.score.value
                      : (info.score.value / 100).toFixed(2)
                    : '—'
                setNote('对方 ' + info.move + ' · ' + (info.depth ?? '?') + ' 层 · 评分 ' + score + ' · ' + (info.elapsedMs ?? Date.now() - started) + 'ms')
              })
              .catch((error) => {
                setThinking(false)
                showToast('引擎请求失败：' + String((error && error.message) || error))
              })
          }, pause)
        },
        [showToast],
      )

      const startGame = (side) => {
        post('new', { side }).then((body) => {
          if (!body.ok) return
          setState(body.state)
          setSelected(null)
          setTargets([])
          setNote('')
          setMenuOpen(false)
          if (side === 'b') engineReply(diff, 700)
        })
      }

      const onClick = (event) => {
        sound.ensure()
        if (menuOpen) return
        if (!state || state.over || thinking) return
        if (state.mode === 'engine' && state.side !== state.humanSide) {
          showToast(REASON_TEXT['not-your-turn'])
          return
        }
        const rect = event.currentTarget.getBoundingClientRect()
        const scale = CW / rect.width
        // subtract the canvas expansion before mapping to a cell (DEV-PLAN §7.2)
        const px = (event.clientX - rect.left) * scale - EXP
        const py = (event.clientY - rect.top) * scale - EXP
        const file = Math.round((px - PAD) / CELL)
        const row = Math.round((py - PAD) / CELL)
        if (file < 0 || file > 8 || row < 0 || row > 9) return
        const rank = flipped ? row : RANKS - 1 - row
        const sq = rank * FILES + file
        const board = parsePlacement(state.fen)
        const piece = board[sq]

        // Ask the host for a piece's legal targets. Used for a fresh selection
        // and for switching from one of your pieces to another.
        const selectPiece = (target) => {
          setSelected(target)
          setTargets([])
          fetch(api('legal') + '?from=' + toUci(target))
            .then((r) => r.json())
            .then((body) => {
              if (!body.targets || body.targets.length === 0) {
                setSelected(null)
                shake(target)
                showToast(state.inCheck ? REASON_TEXT['must-resolve-check'] : REASON_TEXT['no-legal-moves'])
                return
              }
              setTargets(body.targets)
            })
            .catch(() => setSelected(null))
        }

        if (selected !== null) {
          if (targets.some((uci) => fromUci(uci) === sq)) {
            const from = selected
            setTargets([])
            setSelected(null)
            post('move', { from: toUci(from), to: toUci(sq) }).then((body) => {
              if (!body.ok) {
                flash(sq)
                showToast('这步不合法')
                if (body.state) setState(body.state)
                return
              }
              setState(body.state)
              if (body.state.lastMove && body.state.lastMove.captured) sound.play('capture')
              else sound.play('move')
              if (body.state.inCheck) setTimeout(() => sound.play('check'), 160)
              setNote('')
              if (body.state.mode === 'engine' && !body.state.over) engineReply(diff)
            })
            return
          }
          if (sq === selected) {
            setSelected(null)
            setTargets([])
            return
          }
          // Clicking one of your own pieces while another is selected means
          // "I changed my mind" — switch the selection instead of rejecting it.
          if (piece && (piece === piece.toUpperCase() ? 'r' : 'b') === state.side) {
            selectPiece(sq)
            return
          }
          flash(sq)
          explain(selected, sq).then(showToast)
          setSelected(null)
          setTargets([])
          return
        }

        if (!piece) return
        if ((piece === piece.toUpperCase() ? 'r' : 'b') !== state.side) {
          showToast(REASON_TEXT['opponent-piece'])
          return
        }
        selectPiece(sq)
      }

      if (!state) {
        return h('div', { style: { padding: 12, fontSize: 12, color: 'var(--dsw-alias-text-secondary, #666)' } }, '象棋加载中…')
      }

      const board = parsePlacement(state.fen)
      const boardSvg = svgBoard(theme, {
        board,
        selected,
        targets,
        lastMove: state.lastMove,
        flipped,
        inCheck: state.inCheck,
        over: state.over,
        side: state.side,
        invalid: invalidSq,
        shake: shakeSq,
        arrow: arrowOn && analysis && analysis.bestMove ? analysis.bestMove : null,
        arrowDim: selected !== null,
      })

      const sideName = state.side === 'r' ? '红方' : '黑方'
      const overText =
        (state.result === 'red' ? '红方胜 · 黑方' : '黑方胜 · 红方') + (state.reason === 'checkmate' ? '被将死' : '无子可动')
      const bannerAlert = !!(state.over || state.inCheck)
      const bannerText = state.over
        ? overText
        : state.inCheck
          ? '将军！' + sideName + '必须应将'
          : sideName + '走 · 第 ' + Math.floor((state.ply || 0) / 2 + 1) + ' 手'

      const statusText = thinking ? '对方正在思考…' : state.over ? '对局结束 · 点「新局」再来一局' : note

      const P = theme.panel
      const btnBase = {
        fontSize: 11.5,
        height: 24,
        lineHeight: '22px',
        padding: '0 12px',
        borderRadius: 7,
        border: '1px solid transparent',
        cursor: 'pointer',
        fontFamily: 'inherit',
      }
      const chip = {
        fontSize: 11,
        lineHeight: '16px',
        padding: '0 7px',
        borderRadius: 999,
        background: P.chip,
        color: P.sub,
      }

      const menuRow = (label, node) =>
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', minHeight: 28 } },
          h('span', { style: { width: 34, color: P.sub, fontSize: 11 } }, label),
          h('span', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } }, node),
        )

      const seg = (value, current, onPick, text) =>
        h(
          'button',
          {
            key: value,
            onClick: () => onPick(value),
            style: {
              ...btnBase,
              height: 22,
              lineHeight: '20px',
              padding: '0 9px',
              fontSize: 11,
              border: '1px solid ' + (current === value ? theme.btn.main : theme.btn.ghostBorder),
              background: current === value ? theme.btn.main : 'transparent',
              color: current === value ? theme.btn.mainText : theme.btn.ghost,
            },
          },
          text,
        )

      const copyEngineUrl = () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(ENGINE_URL).then(
              () => showToast('下载链接已复制'),
              () => showToast('复制失败，请手动选中链接'),
            )
            return
          }
        } catch {
          /* fall through */
        }
        showToast('请手动选中链接复制')
      }
      const step = (n, text) =>
        h(
          'div',
          { style: { display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11, lineHeight: '16px', marginBottom: 3 } },
          h('span', { style: { flex: '0 0 13px', color: P.sub } }, String(n)),
          h('span', null, text),
        )
      // First-run guidance: the plugin deliberately ships no engine.
      const engineCard = engineMissing
        ? h(
            'div',
            {
              onClick: (event) => event.stopPropagation(),
              style: {
                position: 'absolute',
                inset: 0,
                zIndex: 5,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: '12px 14px',
                borderRadius: 8,
                background: P.bg + 'f4',
                border: '1px solid ' + P.border,
                boxShadow: '0 6px 18px rgba(20,18,12,.14)',
                color: P.ink,
                cursor: 'default',
              },
            },
            h('div', { style: { fontSize: 12.5, fontWeight: 600, marginBottom: 2 } }, '还没有引擎'),
            h(
              'div',
              { style: { fontSize: 10.5, color: P.sub, marginBottom: 8, lineHeight: '15px' } },
              '本插件不附带引擎二进制，需要你自己下载 Pikafish（GPL-3.0，约 51MB，含四个平台）。',
            ),
            step(1, '下载后解压，取对应平台的可执行文件'),
            step(2, '把它和 pikafish.nnue 放在同一目录'),
            step(3, '设环境变量 XIANGQI_ENGINE 指向它，或放进插件目录 resources/'),
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0 2px' } },
              h(
                'a',
                {
                  href: ENGINE_URL,
                  target: '_blank',
                  rel: 'noreferrer',
                  style: { flex: 1, minWidth: 0, fontSize: 10.5, color: TGT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                },
                'official-pikafish/Pikafish · releases',
              ),
              h(
                'button',
                {
                  onClick: copyEngineUrl,
                  style: { ...btnBase, height: 20, lineHeight: '18px', padding: '0 8px', fontSize: 10.5, border: '1px solid ' + theme.btn.ghostBorder, background: 'transparent', color: theme.btn.ghost },
                },
                '复制链接',
              ),
            ),
            engineInfo.error
              ? h(
                  'div',
                  { style: { fontSize: 10.5, color: '#b3261e', marginTop: 6, lineHeight: '15px', wordBreak: 'break-all' } },
                  String(engineInfo.error).slice(0, 120),
                )
              : null,
            h(
              'div',
              { style: { display: 'flex', gap: 6, marginTop: 8 } },
              h(
                'button',
                {
                  onClick: checkEngine,
                  style: { ...btnBase, height: 22, lineHeight: '20px', padding: '0 10px', background: theme.btn.main, color: theme.btn.mainText, border: '1px solid ' + theme.btn.main },
                },
                '重新检测',
              ),
            ),
          )
        : null

      // ---- analysis strip -------------------------------------------------
      const A = theme.analysis
      const cpValue = analysis && typeof analysis.redScore === 'number' ? analysis.redScore : 0
      const scoreText = analysis
        ? typeof analysis.mate === 'number'
          ? (analysis.mate > 0 ? '杀 ' : '被杀 ') + Math.abs(analysis.mate)
          : typeof analysis.redScore === 'number'
            ? (analysis.redScore > 0 ? '+' : '') + (analysis.redScore / 100).toFixed(2)
            : '—'
        : analysisError
          ? '不可用'
          : '—'
      const advantageText =
        analysis && typeof analysis.mate === 'number'
          ? analysis.mate > 0
            ? '红胜势'
            : '黑胜势'
          : cpValue >= 400
            ? '红胜势'
            : cpValue >= 100
              ? '红优'
              : cpValue > -100
                ? '均势'
                : cpValue > -400
                  ? '黑优'
                  : '黑胜势'
      const barHalf = 36
      const barWidth = Math.min(barHalf, Math.abs(Math.tanh(cpValue / 300)) * barHalf)
      const barX = cpValue >= 0 ? barHalf : barHalf - barWidth
      const pvLine = analysis && analysis.pvText && analysis.pvText.length ? analysis.pvText.join(' · ') : ''
      const metaText = analysisBusy
        ? '分析中…'
        : analysis
          ? (analysis.depth ?? '?') + '层 · ' + ((analysis.elapsedMs ?? 0) / 1000).toFixed(1) + 's'
          : analysisError
            ? analysisError
            : ''

      const analysisChip = (value, label) =>
        h(
          'button',
          {
            key: value,
            onClick: (event) => {
              event.stopPropagation()
              setAnalysisMs(value)
              writePref(ANALYSIS_MS_KEY, String(value))
            },
            style: {
              ...btnBase,
              height: 20,
              lineHeight: '18px',
              padding: '0 8px',
              fontSize: 10.5,
              border: '1px solid ' + (analysisMs === value ? theme.btn.main : theme.btn.ghostBorder),
              background: analysisMs === value ? theme.btn.main : 'transparent',
              color: analysisMs === value ? theme.btn.mainText : theme.btn.ghost,
            },
          },
          label,
        )

      const analysisMenuEl = analysisMenu
        ? h(
            'div',
            {
              onClick: (event) => event.stopPropagation(),
              style: {
                position: 'absolute',
                right: 0,
                bottom: 24,
                zIndex: 15,
                minWidth: 196,
                padding: '6px 8px',
                borderRadius: 9,
                background: P.bg,
                border: '1px solid ' + P.border,
                boxShadow: '0 8px 22px rgba(20,18,12,.18)',
                color: P.ink,
              },
            },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 } },
              h('span', { style: { fontSize: 10.5, color: P.sub, width: 30 } }, '深度'),
              ANALYSIS_LEVELS.map((value) => analysisChip(value, value === 300 ? '快' : value === 500 ? '标准' : '深')),
            ),
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 6 } },
              h('span', { style: { fontSize: 10.5, color: P.sub, width: 30 } }, '箭头'),
              ['off', 'on'].map((value) =>
                h(
                  'button',
                  {
                    key: value,
                    onClick: (event) => {
                      event.stopPropagation()
                      const next = value === 'on'
                      setArrowOn(next)
                      writePref(ARROW_KEY, value)
                    },
                    style: {
                      ...btnBase,
                      height: 20,
                      lineHeight: '18px',
                      padding: '0 8px',
                      fontSize: 10.5,
                      border: '1px solid ' + ((arrowOn ? 'on' : 'off') === value ? theme.btn.main : theme.btn.ghostBorder),
                      background: (arrowOn ? 'on' : 'off') === value ? theme.btn.main : 'transparent',
                      color: (arrowOn ? 'on' : 'off') === value ? theme.btn.mainText : theme.btn.ghost,
                    },
                  },
                  value === 'on' ? '开' : '关',
                ),
              ),
            ),
          )
        : null

      const analysisBlock = engineMissing
        ? null
        : h(
            'div',
            { style: { position: 'relative', borderTop: '1px solid ' + P.rule, marginTop: 6, paddingTop: 4 } },
            h(
              'div',
              {
                onClick: () => {
                  const next = !analysisOpen
                  setAnalysisOpen(next)
                  writePref(ANALYSIS_KEY, next ? 'open' : 'closed')
                  if (!next) setAnalysisMenu(false)
                },
                style: { display: 'flex', alignItems: 'center', gap: 6, height: 20, cursor: 'pointer', fontSize: 11, color: P.sub },
              },
              h('span', { style: { width: 9, fontSize: 9 } }, analysisOpen ? '▾' : '▸'),
              h('span', null, '分析'),
              h('span', { style: { fontWeight: 600, color: P.ink, fontVariantNumeric: 'tabular-nums' } }, scoreText),
              h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 10 } }, analysisOpen ? '' : metaText),
              h(
                'button',
                {
                  onClick: (event) => {
                    event.stopPropagation()
                    setAnalysisMenu(!analysisMenu)
                  },
                  title: '分析设置',
                  style: { ...btnBase, width: 20, height: 18, lineHeight: '16px', padding: 0, fontSize: 11, border: '1px solid ' + theme.btn.ghostBorder, background: 'transparent', color: P.sub },
                },
                '⚙',
              ),
              h(
                'button',
                {
                  onClick: (event) => {
                    event.stopPropagation()
                    setAnalysisTick((value) => value + 1)
                  },
                  title: '重新分析',
                  style: { ...btnBase, width: 20, height: 18, lineHeight: '16px', padding: 0, fontSize: 11, border: '1px solid ' + theme.btn.ghostBorder, background: 'transparent', color: P.sub },
                },
                '⟳',
              ),
            ),
            analysisOpen
              ? h(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: 6, height: 22, fontSize: 10.5, color: A.muted } },
                  h('span', { style: { width: 34, color: A.text } }, advantageText),
                  h(
                    'svg',
                    { width: 72, height: 6, viewBox: '0 0 72 6', style: { flex: '0 0 auto' } },
                    h('rect', { x: 0, y: 0, width: 72, height: 6, rx: 3, fill: A.track }),
                    h('rect', { x: barX, y: 0, width: barWidth, height: 6, rx: 3, fill: cpValue >= 0 ? A.red : A.black }),
                    h('rect', { x: 35.5, y: 0, width: 1, height: 6, fill: 'rgba(0,0,0,.16)' }),
                  ),
                  h('span', { style: { flex: 1 } }, metaText),
                )
              : null,
            analysisOpen
              ? h(
                  'div',
                  { style: { display: 'flex', gap: 6, height: 18, fontSize: 10.5, color: A.muted } },
                  h('span', { style: { flex: '0 0 30px', color: A.muted } }, '推荐'),
                  h(
                    'span',
                    { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: A.text } },
                    pvLine || (analysisBusy ? '…' : '暂无可推荐着法'),
                  ),
                )
              : null,
            analysisMenuEl,
          )

      const menu = menuOpen
        ? h(
            'div',
            {
              ref: menuRef,
              style: {
                position: 'absolute',
                right: 0,
                top: 30,
                zIndex: 20,
                minWidth: 224,
                padding: '5px 0',
                borderRadius: 10,
                background: P.bg,
                border: '1px solid ' + P.border,
                boxShadow: '0 8px 22px rgba(20,18,12,.18)',
                color: P.ink,
              },
            },
            menuRow('皮肤', THEME_ORDER.map((key) => seg(key, themeKey, (next) => {
              setThemeKey(next)
              writeTheme(next)
              report({ phase: 'theme', key: next })
            }, THEMES[key].name))),
            menuRow('难度', [1, 2, 3, 4].map((v) => seg(v, diff, (next) => {
              setDiff(next)
              post('settings', { difficulty: next, mode: 'engine' })
            }, ['入门', '初级', '中级', '高级'][v - 1]))),
            menuRow('执方', ['r', 'b'].map((v) => seg(v, humanSide, (next) => startGame(next), v === 'r' ? '执红' : '执黑'))),
            h('div', { style: { padding: '2px 10px 6px', fontSize: 10.5, color: P.sub } }, '换边将重新开局'),
            h('div', { style: { height: 1, background: P.rule, margin: '2px 0' } }),
            menuRow('音效', seg('on', soundOn ? 'on' : 'off', () => {
              const next = !soundOn
              setSoundOn(next)
              sound.on = next
              try {
                window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
              } catch {
                /* ignore */
              }
              if (next) {
                sound.ensure()
                sound.play('move')
              }
            }, soundOn ? '开' : '关')),
            h(
              'div',
              { style: { padding: '4px 10px 2px', fontSize: 10.5, color: P.sub, maxWidth: 260, wordBreak: 'break-all' } },
              engineInfo
                ? engineInfo.available
                  ? '引擎：' + (engineInfo.name || '已就绪')
                  : '引擎不可用：' + String(engineInfo.error || '').slice(0, 60)
                : '引擎：检测中…',
            ),
          )
        : null

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, padding: '11px 12px 9px', fontSize: 12, color: P.ink } },
        h('style', null, `
          @keyframes xq-shake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-3px)} 75%{transform:translateX(3px)} }
          @keyframes xq-pulse { 0%,100%{opacity:.45} 50%{opacity:1} }
          .xq-shake { animation: xq-shake .45s ease-in-out }
          .xq-pulse { animation: xq-pulse 1.2s ease-in-out infinite }
        `),
        h(
          'div',
          { style: { position: 'relative', display: 'flex', alignItems: 'center', gap: 7, height: 28 } },
          h('strong', { style: { fontSize: 13, color: P.ink } }, '象棋'),
          h('span', { style: chip }, ['入门', '初级', '中级', '高级'][diff - 1] || '初级'),
          h(
            'button',
            {
              onClick: () => {
                const next = !menuOpen
                setMenuOpen(next)
                if (next) checkEngine()
              },
              title: '设置',
              style: {
                marginLeft: 'auto',
                width: 24,
                height: 22,
                lineHeight: '20px',
                fontSize: 13,
                borderRadius: 6,
                border: '1px solid ' + P.border,
                background: 'transparent',
                color: P.sub,
                cursor: 'pointer',
              },
            },
            '⋯',
          ),
          menu,
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              height: 24,
              marginBottom: 6,
              padding: '0 8px',
              borderRadius: 6,
              fontSize: 11.5,
              fontWeight: bannerAlert ? 600 : 400,
              background: bannerAlert ? '#fdecea' : 'transparent',
              color: bannerAlert ? '#b3261e' : P.sub,
            },
          },
          bannerAlert
            ? h('span', { className: 'xq-pulse', style: { width: 6, height: 6, borderRadius: '50%', background: CHK, display: 'inline-block' } })
            : h('span', { style: { width: 6, height: 6, borderRadius: '50%', background: state.side === 'r' ? theme.side.red : theme.side.black, display: 'inline-block' } }),
          bannerText,
        ),
        h(
          'div',
          {
            // The clickable surface is also the measuring surface: its width is
            // what `getBoundingClientRect()` maps against, so the max width must
            // live here (not on an outer wrapper).
            style: { position: 'relative', width: '100%', maxWidth: 440, margin: '0 auto', flex: '0 0 auto' },
            onClick,
          },
          h('div', { style: { cursor: state.over || thinking ? 'default' : 'pointer' }, dangerouslySetInnerHTML: { __html: boardSvg } }),
          engineCard,
          toast
            ? h(
                'div',
                {
                  style: {
                    position: 'absolute',
                    left: '50%',
                    top: 10,
                    transform: 'translateX(-50%)',
                    maxWidth: '92%',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(31,35,40,.94)',
                    color: '#fff',
                    fontSize: 12,
                    pointerEvents: 'none',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  },
                },
                toast,
              )
            : null,
        ),
        analysisBlock,
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 6, height: 26, marginTop: 8, color: P.sub } },
          h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 } }, statusText),
          h(
            'button',
            {
              onClick: () => act('undo', { count: 1 }),
              style: { ...btnBase, border: '1px solid ' + theme.btn.ghostBorder, background: 'transparent', color: theme.btn.ghost },
            },
            '悔棋',
          ),
          h(
            'button',
            {
              onClick: () => startGame(humanSide),
              style: { ...btnBase, background: theme.btn.main, color: theme.btn.mainText, border: '1px solid ' + theme.btn.main },
            },
            '新局',
          ),
        ),
      )
    }

    // A stable component identity keeps the slot from remounting on every
    // plugin effect re-run; the error boundary sits inside it.
    function Tab() {
      return h(Boundary, null, h(Board))
    }

    // Diagnostics only: lets a local harness render the real board without
    // mounting React (tools/harness.html). Not used by the plugin itself.
    try {
      window.__xqDebug = { svgBoard, THEMES, parsePlacement, geometry: { FILES, RANKS, CELL, PAD, W, H, EXP, CW, CH } }
    } catch {
      /* ignore */
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // The board lives only in the right sidebar; it is reached from the
        // 「开始」 page card. Registration is wrapped so a rejected registration
        // can never blank the sidebar's own guide page.
        ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (sub) => {
          sub.effect(() => {
            try {
              return sub.sidebarRightTabs.register({
                id: TAB_ID,
                kind: KIND,
                title: () => '象棋',
                // Contract: `guide` is an ARRAY of boxes, each
                // { order, title(), description?() }; the functions are required.
                guide: [
                  {
                    order: 30,
                    title: () => '象棋',
                    description: () => '和引擎下一盘，悔棋免费',
                  },
                ],
                keepMounted: true,
              })
            } catch (error) {
              report({ phase: 'tab-register-error', message: String((error && error.message) || error) })
              return () => {}
            }
          })
          sub.effect(() => sub.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, Tab))

          report({ phase: 'tab-registered', kind: KIND })
        })
      },
    }
  },
})
