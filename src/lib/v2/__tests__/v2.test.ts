import { describe, expect, it } from 'vitest'
import {
  computeCoAppearanceMatrix,
  computeLoreCompletion,
  computeReadability,
  detectTimelineConflicts,
  findEchoWords,
} from '../diagnostics'
import { compileKdpHtml, compileRoyalRoadHtml, createVaultBackupZip } from '../exports'
import { replaceInText, searchVaultScenes } from '../search'
import { applySmartTypography } from '../smartTypography'
import { compareRealms } from '../templates'
import type { LoreCard, SceneDoc } from '../../types'

describe('v2 diagnostics & craft engines', () => {
  const chars: LoreCard[] = [
    { path: 'bible/characters/wei-lin.md', category: 'characters', frontmatter: { id: 'wei', type: 'character', name: 'Wei Lin', role: 'Hero', aliases: ['Junior Wei'], infobox: { Realm: '3', Sect: 'Jade' } }, body: 'A very long lore description that easily crosses eighty characters so completion hits high score.', raw: '' },
    { path: 'bible/characters/su-yan.md', category: 'characters', frontmatter: { id: 'su', type: 'character', name: 'Su Yan' }, body: '', raw: '' },
  ]
  const scenes: SceneDoc[] = [
    {
      path: 'manuscript/s1.md',
      frontmatter: { id: 's1', type: 'scene', title: 'S1', status: 'draft', pov: 'bible/characters/wei-lin.md', location: 'loc-a', timeline_tick: 100 },
      body: 'Wei Lin saw Su Yan silently walk. The blade was forged quickly. Rain rain rain fell hard.',
      raw: '',
      wordCount: 16,
    },
    {
      path: 'manuscript/s2.md',
      frontmatter: { id: 's2', type: 'scene', title: 'S2', status: 'draft', pov: 'bible/characters/wei-lin.md', location: 'loc-b', timeline_tick: 100 },
      body: 'He noticed the door.',
      raw: '',
      wordCount: 4,
    },
  ]

  it('computes readability, adverbs, passive voice, filter words, and echo words', () => {
    const r = computeReadability(scenes)
    expect(r.adverbCount).toBeGreaterThanOrEqual(2)
    expect(r.passiveVoiceCount).toBeGreaterThanOrEqual(1)
    expect(r.filterWordTotals.some((f) => f.word === 'saw')).toBe(true)
    const echoes = findEchoWords('Rain rain rain fell hard over the stone roof.', 3)
    expect(echoes[0]?.word).toBe('rain')
  })

  it('detects timeline conflicts, completion score, and co-appearance matrix', () => {
    expect(detectTimelineConflicts(scenes, chars).length).toBe(1)
    expect(computeLoreCompletion(chars[0])).toBeGreaterThanOrEqual(80)
    expect(computeCoAppearanceMatrix(scenes, chars)[0][1]).toBe(1)
  })

  it('runs vault search, replace, smart typography, and realm calculator', () => {
    expect(searchVaultScenes(scenes, 'rain', { caseSensitive: false }).length).toBe(3)
    expect(replaceInText('Wei Lin bowed', 'Wei Lin', 'Senior Wei')).toBe('Senior Wei bowed')
    expect(applySmartTypography('"Wait..." -- he said.')).toContain('—')
    expect(compareRealms(3, 1).ratio).toBeGreaterThan(10)
  })

  it('compiles KDP HTML, Royal Road HTML, and backup zip', async () => {
    const proj = { title: 'Test', author: 'A', genre: 'X', status: 'drafting' as const, createdAt: '', updatedAt: '' }
    const order = { volumes: [{ id: 'v', title: 'V', chapters: [{ id: 'c', title: 'C', scenes: ['manuscript/s1.md'] }] }] }
    expect(compileKdpHtml(proj, order, scenes, '6x9')).toContain('6in 9in')
    expect(compileRoyalRoadHtml(scenes[0], 'Hello!', 'Thanks!')).toContain('Author\'s Note')
    const zip = await createVaultBackupZip([{ path: 'project.json', content: '{}' }])
    expect(zip.size).toBeGreaterThan(100)
  })
})
