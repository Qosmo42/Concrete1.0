export interface FontSettings {
  uiFont: string
  editorFont: string
  monoFont: string
  editorSizePx: number
  lineHeight: number
  measureCh: number
}

export const DEFAULT_FONT_SETTINGS: FontSettings = {
  uiFont: "'Inter', system-ui, 'Segoe UI', Roboto, sans-serif",
  editorFont: "Georgia, 'Newsreader', 'Cambria', serif",
  monoFont: "'JetBrains Mono', ui-monospace, Consolas, monospace",
  editorSizePx: 17,
  lineHeight: 1.8,
  measureCh: 72,
}

const FONT_KEY = 'cinnabar:fonts:v318'

export function loadFontSettings(): FontSettings {
  try {
    const raw = localStorage.getItem(FONT_KEY)
    return raw ? { ...DEFAULT_FONT_SETTINGS, ...(JSON.parse(raw) as Partial<FontSettings>) } : DEFAULT_FONT_SETTINGS
  } catch {
    return DEFAULT_FONT_SETTINGS
  }
}

export function applyFontSettings(s: FontSettings): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.style.setProperty('--font-sans', s.uiFont)
  root.style.setProperty('--font-serif', s.editorFont)
  root.style.setProperty('--font-mono', s.monoFont)
  try {
    localStorage.setItem(FONT_KEY, JSON.stringify(s))
  } catch {
    // ignore
  }
}
