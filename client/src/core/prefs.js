/* localStorage preferences. Every read/write is failure-tolerant. */
import { THEME_KEY } from './constants.js'
import { THEMES } from '../themes/index.js'

export const readTheme = () => {
  try {
    const raw = window.localStorage.getItem(THEME_KEY)
    return THEMES[raw] ? raw : 'A'
  } catch {
    return 'A'
  }
}

export const readPref = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : raw
  } catch {
    return fallback
  }
}
export const writePref = (key, value) => {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}
export const writeTheme = (key) => {
  try {
    window.localStorage.setItem(THEME_KEY, key)
  } catch {
    /* private mode */
  }
}

/* ------------------------------------------------------------- renderer --- */
