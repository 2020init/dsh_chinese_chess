/* Shared constants: timings, storage keys, state colours, glyphs. */

export const MIN_THINK_PAUSE_MS = 550
export const SOUND_KEY = 'xiangqi.sound'
export const THEME_KEY = 'xiangqi.theme'
export const ANALYSIS_KEY = 'xiangqi.analysis'
export const ANALYSIS_MS_KEY = 'xiangqi.analysis.ms'
export const ARROW_KEY = 'xiangqi.analysis.arrow'
export const ANALYSIS_LEVELS = [300, 500, 2000]
export const ENGINE_URL = 'https://github.com/official-pikafish/Pikafish/releases/latest'
export const TAB_ID = '@local/dsh-xiangqi/tab'
export const KIND = 'xiangqi'

// State colours are deliberately theme-independent.
export const SEL = '#e08a1e' // selected piece
export const TGT = '#2f6fed' // legal move
export const LST = '#7a7266' // last move
export const CHK = '#d93025' // check / illegal
export const ARROW = '#0f766e' // engine recommendation

export const GLYPH = {
  K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
  k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒',
}

export const REASON_TEXT = {
  'must-resolve-check': '正被将军，只能走能挡将、吃子或移将的棋子',
  'no-legal-moves': '这枚棋子现在没有合法着法（被牵制）',
  'self-check': '这步会让己方被将军',
  'not-your-turn': '现在不是你的回合',
  'opponent-piece': '那是对方的棋子',
  'illegal-target': '这步不合法',
}
