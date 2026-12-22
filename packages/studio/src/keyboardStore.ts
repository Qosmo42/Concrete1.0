import { DEFAULT_KEYBOARD, type KeyboardConfig } from './KeyboardInput.js'

const STORAGE_KEY = 'scorefold-keyboard-config'

export function loadKeyboardConfig(): KeyboardConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_KEYBOARD }
    const cfg = { ...DEFAULT_KEYBOARD, ...JSON.parse(raw) as Partial<KeyboardConfig> }
    // Earlier versions stored a typed key as a duration, e.g. { '3': 'q' }.
    const expected = Object.values(DEFAULT_KEYBOARD.durationKeys)
    if (!cfg.durationKeys || !expected.every(type => Object.values(cfg.durationKeys).includes(type)) ||
        Object.keys(cfg.durationKeys).length !== expected.length) cfg.durationKeys = DEFAULT_KEYBOARD.durationKeys
    return cfg
  } catch { return { ...DEFAULT_KEYBOARD } }
}

export function saveKeyboardConfig(config: KeyboardConfig): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)) } catch {  }
}

export function resetKeyboardConfig(): KeyboardConfig {
  try { localStorage.removeItem(STORAGE_KEY) } catch {  }
  return { ...DEFAULT_KEYBOARD }
}
