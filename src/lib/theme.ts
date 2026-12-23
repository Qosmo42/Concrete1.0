import {
  BAMBOO_NIGHT_TOKENS,
  CRIMSON_ARCHIVE_TOKENS,
  DARK_TOKENS,
  EDITORIAL_TOKENS,
  HIGH_CONTRAST_TOKENS,
  LIGHT_TOKENS,
  RICE_PAPER_TOKENS,
  WARM_SLATE_TOKENS,
  type TokenSet,
} from './tokens'

export type ThemePreset =
  | 'dark'
  | 'light'
  | 'editorial'
  | 'high-contrast'
  | 'bamboo-night'
  | 'warm-slate'
  | 'rice-paper'
  | 'crimson-archive'

export interface ThemeConfig {
  id: ThemePreset
  label: string
  description: string
  scheme: 'dark' | 'light'
  tokens: TokenSet
}

export const THEME_PRESETS: ThemeConfig[] = [
  { id: 'dark', label: 'Obsidian Dark', description: 'Deep studio charcoal for distraction-free night drafting.', scheme: 'dark', tokens: DARK_TOKENS },
  { id: 'light', label: 'Cinnabar Light', description: 'Crisp modern daylight paper with crisp ink borders.', scheme: 'light', tokens: LIGHT_TOKENS },
  { id: 'editorial', label: 'Editorial Sepia', description: 'Warm literary parchment tuned for long reading passes.', scheme: 'light', tokens: EDITORIAL_TOKENS },
  { id: 'high-contrast', label: 'High Contrast', description: 'Pure obsidian and stark borders for maximum legibility.', scheme: 'dark', tokens: HIGH_CONTRAST_TOKENS },
  { id: 'bamboo-night', label: 'Bamboo Night', description: 'Forest-charcoal sanctuary paired with muted jade accents.', scheme: 'dark', tokens: BAMBOO_NIGHT_TOKENS },
  { id: 'warm-slate', label: 'Warm Slate', description: 'Soft low-glare graphite built for late-night marathons.', scheme: 'dark', tokens: WARM_SLATE_TOKENS },
  { id: 'rice-paper', label: 'Rice Paper', description: 'Calligraphy ivory canvas with vermilion seal highlights.', scheme: 'light', tokens: RICE_PAPER_TOKENS },
  { id: 'crimson-archive', label: 'Crimson Archive', description: 'Ultra-dark mahogany ink room for epic fantasy worlds.', scheme: 'dark', tokens: CRIMSON_ARCHIVE_TOKENS },
]

export function applyTheme(theme: ThemePreset, reducedGlass = false): void {
  if (typeof document === 'undefined') return
  const html = document.documentElement
  const classes = THEME_PRESETS.map((t) => `theme-${t.id}`)
  html.classList.remove(...classes, 'reduced-glass')

  const config = THEME_PRESETS.find((t) => t.id === theme) ?? THEME_PRESETS[0]
  html.classList.add(`theme-${config.id}`)
  html.setAttribute('data-theme-scheme', config.scheme)
  html.style.colorScheme = config.scheme

  if (reducedGlass) {
    html.classList.add('reduced-glass')
  }

  html.dispatchEvent(
    new CustomEvent('themechange', {
      detail: { theme: config.id, scheme: config.scheme, reducedGlass },
      bubbles: true,
    }),
  )
}
