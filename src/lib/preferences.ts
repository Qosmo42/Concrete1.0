export type Theme = 'light' | 'dark'
export const THEME_KEY = 'profile-theme-v1'

export function resolveTheme(saved: string | null, systemPrefersDark: boolean): Theme {
  if (saved === 'light' || saved === 'dark') return saved
  return systemPrefersDark ? 'dark' : 'light'
}

export function readTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY)
  } catch {
    return null
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // The toggle remains usable when storage is unavailable.
  }
}
