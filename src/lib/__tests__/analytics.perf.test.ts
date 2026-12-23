import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../analytics'
import { computeCoAppearanceMatrix, computeReadability, detectTimelineConflicts } from '../v2/diagnostics'
import type { LoreCard, NarrativeStrand, SceneDoc } from '../types'

function makeSyntheticVault(sceneCount: number, wordsPerScene: number) {
  const characters: LoreCard[] = Array.from({ length: 20 }, (_, i) => ({
    path: `bible/characters/char-${i}.md`,
    category: 'characters',
    frontmatter: {
      id: `char-${i}`,
      type: 'character',
      name: `Character ${i}`,
      role: 'supporting',
      aliases: [`Alias${i}`],
    },
    body: `Bio for Character ${i}.`,
    raw: '',
  }))

  const strands: NarrativeStrand[] = [
    { id: 'main', name: 'Main Plot', color: '#dc4c2e', description: 'Primary arc' },
    { id: 'sub', name: 'Subplot', color: '#3b8c6e', description: 'Secondary arc' },
  ]

  const sampleSentence =
    'Wei Lin suddenly stepped onto the cold ridge, watched the mist coil below, and felt the sword hum quietly in his hand. "The gate was opened at dawn," Character 1 said softly. '
  const repeatCount = Math.max(1, Math.ceil(wordsPerScene / 30))
  const body = sampleSentence.repeat(repeatCount)

  const scenes: SceneDoc[] = Array.from({ length: sceneCount }, (_, i) => ({
    path: `manuscript/vol-01/ch-01/sc-${i}.md`,
    frontmatter: {
      id: `sc-${i}`,
      type: 'scene',
      title: `Scene ${i + 1}`,
      status: 'draft',
      pov: characters[i % characters.length].path,
      location: `bible/locations/loc-${i % 5}.md`,
      strands: ['main'],
      timeline_tick: 100 + Math.floor(i / 2),
    },
    body,
    raw: body,
    wordCount: wordsPerScene,
  }))

  return { scenes, characters, strands }
}

describe('Analytics performance & empty-state safety', () => {
  it('handles a completely empty 0-scene vault without errors or NaN', () => {
    const t0 = performance.now()
    const a = computeAnalytics([], [], [])
    const r = computeReadability([])
    const c = detectTimelineConflicts([], [])
    const m = computeCoAppearanceMatrix([], [])
    const elapsed = performance.now() - t0

    expect(a.totalWords).toBe(0)
    expect(a.prose.avgSentenceLength).toBe(0)
    expect(a.prose.dialogueRatio).toBe(0)
    expect(r.fleschReadingEase).toBe(0)
    expect(r.fleschKincaidGrade).toBe(0)
    expect(c).toHaveLength(0)
    expect(m).toHaveLength(0)
    expect(elapsed).toBeLessThan(20)
  })

  it('computes a Sunken Ink-sized vault in < 50ms', () => {
    const { scenes, characters, strands } = makeSyntheticVault(6, 1200)
    const t0 = performance.now()
    const a = computeAnalytics(scenes, characters, strands)
    const r = computeReadability(scenes)
    detectTimelineConflicts(scenes, characters)
    computeCoAppearanceMatrix(scenes, characters)
    const elapsed = performance.now() - t0

    expect(a.totalWords).toBe(7200)
    expect(r.adverbCount).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(50)
  })

  it('computes a 150,000-word stress vault in < 250ms', () => {
    const { scenes, characters, strands } = makeSyntheticVault(75, 2000)
    const t0 = performance.now()
    const a = computeAnalytics(scenes, characters, strands)
    const r = computeReadability(scenes)
    detectTimelineConflicts(scenes, characters)
    const m = computeCoAppearanceMatrix(scenes, characters)
    const elapsed = performance.now() - t0

    expect(a.totalWords).toBe(150000)
    expect(r.passiveVoiceCount).toBeGreaterThan(0)
    expect(m.length).toBe(20)
    expect(elapsed).toBeLessThan(250)
  })
})
