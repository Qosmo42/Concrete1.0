export type TokenCategory =
  | 'background'
  | 'surface'
  | 'surface-hover'
  | 'border'
  | 'cinnabar'
  | 'cinnabar-dark'
  | 'ink'
  | 'ink-muted'

export interface TokenSet {
  background: string
  surface: string
  surfaceHover: string
  border: string
  cinnabar: string
  cinnabarDark: string
  ink: string
  inkMuted: string
}

export const DARK_TOKENS: TokenSet = {
  background: '#0d0d0f',
  surface: '#161619',
  surfaceHover: '#1e1e22',
  border: '#2a2a2f',
  cinnabar: '#dc4c2e',
  cinnabarDark: '#b83a1f',
  ink: '#e8e8ea',
  inkMuted: '#9a9aa2',
}

export const LIGHT_TOKENS: TokenSet = {
  background: '#f7f7f9',
  surface: '#ffffff',
  surfaceHover: '#efeff2',
  border: '#dcdce2',
  cinnabar: '#dc4c2e',
  cinnabarDark: '#b83a1f',
  ink: '#1a1a1e',
  inkMuted: '#6e6e78',
}

export const EDITORIAL_TOKENS: TokenSet = {
  background: '#fbf0d9',
  surface: '#f4e4c1',
  surfaceHover: '#ecd8ae',
  border: '#d8c29a',
  cinnabar: '#c43e20',
  cinnabarDark: '#9e2f15',
  ink: '#2c241d',
  inkMuted: '#786556',
}

export const HIGH_CONTRAST_TOKENS: TokenSet = {
  background: '#000000',
  surface: '#121212',
  surfaceHover: '#222222',
  border: '#ffffff',
  cinnabar: '#ff3300',
  cinnabarDark: '#cc2900',
  ink: '#ffffff',
  inkMuted: '#cccccc',
}

export const BAMBOO_NIGHT_TOKENS: TokenSet = {
  background: '#0e1411',
  surface: '#151f1a',
  surfaceHover: '#1d2b24',
  border: '#2a3d33',
  cinnabar: '#dc4c2e',
  cinnabarDark: '#b83a1f',
  ink: '#e4ebe7',
  inkMuted: '#8fa499',
}

export const WARM_SLATE_TOKENS: TokenSet = {
  background: '#191817',
  surface: '#22201f',
  surfaceHover: '#2c2927',
  border: '#3a3633',
  cinnabar: '#e05a3a',
  cinnabarDark: '#bd4528',
  ink: '#ece8e4',
  inkMuted: '#a69f98',
}

export const RICE_PAPER_TOKENS: TokenSet = {
  background: '#f6f3ec',
  surface: '#fcfaf5',
  surfaceHover: '#ece7dc',
  border: '#d5cec0',
  cinnabar: '#c83e22',
  cinnabarDark: '#a02e16',
  ink: '#23201c',
  inkMuted: '#6e675e',
}

export const CRIMSON_ARCHIVE_TOKENS: TokenSet = {
  background: '#120b0b',
  surface: '#1c1111',
  surfaceHover: '#261717',
  border: '#3a2323',
  cinnabar: '#e24f30',
  cinnabarDark: '#b8381d',
  ink: '#efe7e5',
  inkMuted: '#ab9793',
}
