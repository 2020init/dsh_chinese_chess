/* Board panel: state wiring, interaction and layout.
 *
 * Everything below is presentation and coordination. Rules, legality, scoring
 * and notation live in the Host; this file only sends intents and renders the
 * result. Pure drawing lives in game/renderer.js.
 */
import { React, h } from '../core/react.js'
import { api, report } from '../core/api.js'
import { readPref, readTheme, writePref, writeTheme } from '../core/prefs.js'
import { useGameState, fetchState } from './useGameState.js'
import { THEMES, THEME_ORDER, themeOf } from '../themes/index.js'
import { parsePlacement } from '../game/position.js'
import { svgBoard } from '../game/renderer.js'
import { sound } from '../game/sound.js'
import { EvalChart } from './EvalChart.js'
import { evalKey, gapsOf, pointOf, plotValue, pruneTo, scoreText, seriesOf, toPoint, verdictText } from '../game/evals.js'
import { CELL, CW, EXP, FILES, PAD, RANKS, fromUci, toUci } from '../game/geometry.js'
import {
  ANALYSIS_KEY,
  ANALYSIS_LEVELS,
  ANALYSIS_MS_KEY,
  ARROW_KEY,
  CHK,
  ENGINE_URL,
  MIN_THINK_PAUSE_MS,
  REASON_TEXT,
  SOUND_KEY,
  THEME_KEY,
} from '../core/constants.js'

export default function Board() {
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
  // Every scored position of this game, keyed by board+side (see game/evals.js).
  // Recorded on each move regardless of whether the strip is open, so opening
  // it never waits for a back-log.
  const evalsRef = React.useRef(new Map())
  const [evalSeq, bumpEvals] = React.useState(0)
  const [backfill, setBackfill] = React.useState(null)
  const backfillToken = React.useRef(0)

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
          const point = toPoint(body)
          if (point) {
            evalsRef.current.set(evalKey(body.fen), point)
            bumpEvals((value) => value + 1)
          }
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

  // The position list is the authority on which scores still belong to this
  // game: undoing or starting over drops the tail, and the cache goes with it.
  const plies = (state && state.plies) || []
  React.useEffect(() => {
    if (!plies.length) return
    if (pruneTo(evalsRef.current, plies)) bumpEvals((value) => value + 1)
  }, [currentFen])

  const series = React.useMemo(() => seriesOf(plies, evalsRef.current), [plies, evalSeq])

  // The chart is laid out in real pixels: a stretched viewBox turned every dot
  // into an oval once the sidebar got wide. Measure the slot instead.
  const chartRef = React.useRef(null)
  const [chartWidth, setChartWidth] = React.useState(280)
  React.useEffect(() => {
    if (!analysisOpen) return undefined
    const node = chartRef.current
    if (!node) return undefined
    const measure = () => {
      const next = Math.round(node.clientWidth)
      if (next > 0) setChartWidth(next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [analysisOpen])

  // Back-fill. Normal play records every position as it happens, so gaps only
  // exist after a page reload or a plugin upgrade. One request at a time: the
  // engine is serial, and this must never delay the player's own moves.
  React.useEffect(() => {
    if (!analysisOpen || engineMissing || !plies.length) return undefined
    // The last position is the one being played: the debounced analyser above
    // owns it. Back-fill only looks at positions already left behind.
    const gaps = gapsOf(plies.slice(0, -1), evalsRef.current)
    if (!gaps.length) return undefined
    const token = backfillToken.current + 1
    backfillToken.current = token
    let cancelled = false
    setBackfill({ done: 0, total: gaps.length })
    const run = async () => {
      for (let index = 0; index < gaps.length; index += 1) {
        if (cancelled || backfillToken.current !== token) return
        try {
          const response = await fetch(api('analyze') + '?ms=' + analysisMs + '&fen=' + encodeURIComponent(gaps[index].fen))
          const body = await response.json()
          const point = toPoint(body)
          if (point) evalsRef.current.set(evalKey(body.fen), point)
        } catch {
          /* one bad position must not stall the rest */
        }
        if (cancelled || backfillToken.current !== token) return
        setBackfill({ done: index + 1, total: gaps.length })
        bumpEvals((value) => value + 1)
      }
      if (!cancelled && backfillToken.current === token) setBackfill(null)
    }
    run()
    return () => {
      cancelled = true
      backfillToken.current += 1
      setBackfill(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisOpen, engineMissing, currentFen, analysisMs])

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
            // The reply's own evaluation is a score too: hide it unless the
            // player asked for analysis by opening the strip.
            setNote(
              '对方 ' + info.move + ' · ' + (info.depth ?? '?') + ' 层' +
                (analysisOpen ? ' · 评分 ' + score : '') +
                ' · ' + (info.elapsedMs ?? Date.now() - started) + 'ms',
            )
          })
          .catch((error) => {
            setThinking(false)
            showToast('引擎请求失败：' + String((error && error.message) || error))
          })
      }, pause)
    },
    [showToast, analysisOpen],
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
  // Collapsed = zero spoiler (see docs/decisions/0006-no-spoiler-eval-history.md).
  // Nothing numeric reaches the screen until the player opens the strip.
  const A = theme.analysis
  const point = pointOf(analysis)
  const barCp = point ? plotValue(point) : 0
  const scoreLabel = analysis && !point ? (analysisBusy ? '…' : '—') : scoreText(point)
  const currentText = analysisError ? '不可用' : scoreLabel
  const barHalf = 36
  const barWidth = Math.min(barHalf, Math.abs(Math.tanh(barCp / 300)) * barHalf)
  const barX = barCp >= 0 ? barHalf : barHalf - barWidth
  const pvLine = analysis && analysis.pvText && analysis.pvText.length ? analysis.pvText.join(' · ') : ''
  const metaText = analysisBusy
    ? '分析中…'
    : analysis
      ? (analysis.depth ?? '?') + '层 · ' + ((analysis.elapsedMs ?? 0) / 1000).toFixed(1) + 's'
      : analysisError
        ? analysisError
        : ''
  const tailText = backfill ? '补算 ' + backfill.done + '/' + backfill.total : metaText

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
        { style: { position: 'relative', width: '100%', maxWidth: 440, margin: '6px auto 0', borderTop: '1px solid ' + P.rule, paddingTop: 4 } },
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
          h('span', { style: { width: 10, fontSize: 10 } }, analysisOpen ? '▾' : '▸'),
          h('span', null, '分析'),
          analysisOpen
            ? h('span', { style: { fontWeight: 600, color: P.ink, fontVariantNumeric: 'tabular-nums' } }, currentText)
            : null,
          h('span', { style: { flex: 1 } }),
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
          analysisOpen
            ? h(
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
              )
            : null,
        ),
        analysisOpen
          ? h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 6, height: 22, fontSize: 10.5, color: A.muted } },
              h('span', { style: { width: 34, color: A.text } }, verdictText(point)),
              h(
                'svg',
                { width: 72, height: 6, viewBox: '0 0 72 6', style: { flex: '0 0 auto' } },
                h('rect', { x: 0, y: 0, width: 72, height: 6, rx: 3, fill: A.track }),
                h('rect', { x: barX, y: 0, width: barWidth, height: 6, rx: 3, fill: barCp >= 0 ? A.red : A.black }),
                h('rect', { x: 35.5, y: 0, width: 1, height: 6, fill: 'rgba(0,0,0,.16)' }),
              ),
              h('span', { style: { flex: 1, textAlign: 'right' } }, tailText),
            )
          : null,
        analysisOpen
          ? h('div', { ref: chartRef, style: { height: 44, margin: '2px 0 0' } }, h(EvalChart, { series, theme, width: chartWidth }))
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
    { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflowY: 'auto', padding: '11px 12px 9px', fontSize: 12, color: P.ink } },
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
