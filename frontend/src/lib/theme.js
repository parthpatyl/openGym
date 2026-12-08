import { useStore } from '../store/useStore.js'
import { ACCENTS } from './format.js'

const ACCENTS_LIGHT = {
  lime: '#34c759',
  sky: '#007aff',
  orange: '#ff9500',
  violet: '#af52de',
  pink: '#ff2d55',
  red: '#ff3b30',
  teal: '#30b0c7',
  gold: '#ffcc00',
}

const DARK_TEXT_ACCENTS = new Set(['lime', 'orange', 'teal', 'gold'])
const DARK_TEXT_ACCENTS_LIGHT = new Set(['lime', 'teal', 'orange', 'gold'])

export const SLIDE_FILL_CLASSES = {
  lime: 'bg-[#30d158] text-black',
  sky: 'bg-[#0a84ff] text-white',
  orange: 'bg-[#ff9f0a] text-black',
  violet: 'bg-[#bf5af2] text-white',
  pink: 'bg-[#ff375f] text-white',
  red: 'bg-[#ff453a] text-white',
  teal: 'bg-[#40c8e0] text-black',
  gold: 'bg-[#ffd60a] text-black',
}

/** Resolve the active accent hex color for canvas/WebGL controls that cannot read CSS variables. */
export function getAccentHex(accent, theme = 'dark') {
  const key = ACCENTS[accent] ? accent : 'lime'
  return theme === 'light' ? (ACCENTS_LIGHT[key] || ACCENTS[key]) : ACCENTS[key]
}

/** Resolve legible foreground text color (`#000000` or `#ffffff`) for an accent-filled surface. */
export function getOnAccentHex(accent, theme = 'dark') {
  const key = ACCENTS[accent] ? accent : 'lime'
  const darkInk = theme === 'light' ? DARK_TEXT_ACCENTS_LIGHT.has(key) : DARK_TEXT_ACCENTS.has(key)
  return darkInk ? '#000000' : '#ffffff'
}

/** Reactive hook returning resolved theme, accent hex, and foreground ink color for Liquid Glass controls. */
export function useThemeAccent() {
  const themeRaw = useStore(s => s.S.theme)
  const accent = useStore(s => s.S.accent)
  const theme = themeRaw === 'light' ? 'light' : 'dark'
  const accentKey = ACCENTS[accent] ? accent : 'lime'
  return {
    theme,
    accentKey,
    accentHex: getAccentHex(accent, theme),
    onAccentHex: getOnAccentHex(accent, theme),
    slideFillClass: SLIDE_FILL_CLASSES[accentKey] || SLIDE_FILL_CLASSES.lime,
  }
}
