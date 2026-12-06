/* Skin tokens. Geometry is shared; only these values differ. */

export const KAI = '"KaiTi","STKaiti","PingFang SC",serif'
export const SANS = 'system-ui,"Segoe UI","Microsoft YaHei",sans-serif'

export const THEMES = {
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
    analysis: {
      text: '#4a3c2a',
      muted: '#8a7857',
      track: '#e6d8bf',
      red: '#b3261e',
      black: '#2b333d',
      line: '#8c6d3f',
      fillUp: 'rgba(179,38,30,.12)',
      fillDown: 'rgba(43,51,61,.12)',
      axis: 'rgba(74,60,42,.22)',
    },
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
    analysis: {
      text: '#111827',
      muted: '#6b7280',
      track: '#e5e7eb',
      red: '#dc2626',
      black: '#1f2937',
      line: '#64748b',
      fillUp: 'rgba(220,38,38,.10)',
      fillDown: 'rgba(31,41,55,.10)',
      axis: 'rgba(17,24,39,.18)',
    },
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
    analysis: {
      text: '#3f382e',
      muted: '#8b8271',
      track: '#e8e0cf',
      red: '#9c2f22',
      black: '#2f2a24',
      line: '#7a6a52',
      fillUp: 'rgba(156,47,34,.12)',
      fillDown: 'rgba(47,42,36,.12)',
      axis: 'rgba(63,56,46,.20)',
    },
    defs: `<radialGradient id="xqSurface" cx="46%" cy="38%" r="82%">
        <stop offset="0" stop-color="#fefcf6"/><stop offset="1" stop-color="#f6efe0"/></radialGradient>
      <filter id="xqSoft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>`,
  },
}

export const THEME_ORDER = ['A', 'B', 'C']
export const themeOf = (key) => THEMES[key] || THEMES.A
