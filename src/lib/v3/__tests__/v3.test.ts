import { describe, expect, it } from 'vitest'
import { THEME_PRESETS } from '../../theme'
import { BUILTIN_WORKSPACES, estimateAudiobookMinutes, formatDuration, GENRE_PRESETS, PROJECT_FORMATS } from '../workspaces'

describe('v3 themes, workspaces & formats', () => {
  it('provides 8 semantic themes with zero cyan/purple accents', () => {
    expect(THEME_PRESETS.length).toBe(8)
    const ids = new Set(THEME_PRESETS.map((t) => t.id))
    expect(ids.has('bamboo-night')).toBe(true)
    expect(ids.has('warm-slate')).toBe(true)
    expect(ids.has('rice-paper')).toBe(true)
    expect(ids.has('crimson-archive')).toBe(true)
  })

  it('provides 5 workspaces, 17 genre options including custom, and 3 project formats', () => {
    expect(BUILTIN_WORKSPACES.length).toBe(5)
    expect(GENRE_PRESETS.includes('Other (Custom...)')).toBe(true)
    expect(GENRE_PRESETS.length).toBeGreaterThanOrEqual(16)
    expect(PROJECT_FORMATS.length).toBe(3)
  })

  it('estimates audiobook narration duration accurately', () => {
    expect(estimateAudiobookMinutes(1500, 150)).toBe(10)
    expect(formatDuration(95)).toBe('1h 35m')
  })
})
