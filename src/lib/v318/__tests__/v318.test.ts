import { describe, expect, it } from 'vitest'
import { computeLineDiff } from '../diff'
import { pickBestHandles, serializeGraphSvg } from '../nodeRouting'
import { buildImportPreview, guessFolderTarget } from '../obsidianImporter'
import { buildGlossaryAppendix, compileAudiobookScript, compileFountainScript } from '../scriptExport'
import { useStructuralHistory } from '../structuralHistory'
import type { LoreCard, SceneDoc } from '../../types'

describe('v3.1.8 / v3.2.1 core engines', () => {
  it('computes accurate line diffs', () => {
    const d = computeLineDiff('a\nb\nc', 'a\nx\nc')
    expect(d.some((l) => l.kind === 'del' && l.text === 'b')).toBe(true)
    expect(d.some((l) => l.kind === 'add' && l.text === 'x')).toBe(true)
  })

  it('tracks structural undo/redo cleanly', async () => {
    useStructuralHistory.getState().clear()
    let val = 0
    useStructuralHistory.getState().push({
      label: 'inc',
      undo: () => { val = 0 },
      redo: () => { val = 1 },
    })
    val = 1
    expect(await useStructuralHistory.getState().undo()).toBe('inc')
    expect(val).toBe(0)
    expect(await useStructuralHistory.getState().redo()).toBe('inc')
    expect(val).toBe(1)
  })

  it('picks closest 4-side node handles and serializes SVG', () => {
    expect(pickBestHandles({ x: 0, y: 0 }, { x: 200, y: 20 })).toEqual({ sourceHandle: 'right', targetHandle: 'left' })
    expect(pickBestHandles({ x: 0, y: 0 }, { x: 10, y: 200 })).toEqual({ sourceHandle: 'bottom', targetHandle: 'top' })
    const svg = serializeGraphSvg(
      [{ id: 'a', label: 'Wei Lin', x: 100, y: 100, color: '#dc4c2e' }],
      [],
    )
    expect(svg).toContain('Wei Lin')
    expect(svg).toContain('<svg')
  })

  it('maps obsidian vault folders safely', () => {
    expect(guessFolderTarget('01-Characters')).toBe('characters')
    expect(guessFolderTarget('Chapters')).toBe('manuscript')
    expect(guessFolderTarget('.obsidian')).toBe('ignore')
    const preview = buildImportPreview(['Characters/wei.md', 'Chapters/ch1.md', 'Notes/x.txt'])
    expect(preview.length).toBe(2)
  })

  it('compiles glossary appendix, audiobook script, and fountain script without marginalia', () => {
    const cards: LoreCard[] = [
      {
        path: 'bible/languages/dao.md',
        category: 'languages',
        frontmatter: { id: 'dao', type: 'language', name: 'Dao', definition: 'The cosmic way.', infobox: { Pronunciation: 'DOW' } },
        body: '',
        raw: '',
      },
    ]
    const scenes: SceneDoc[] = [
      {
        path: 'manuscript/s1.md',
        frontmatter: { id: 's1', type: 'scene', title: 'S1', status: 'draft', location: 'jade', hook: 'Blood on inkstone' },
        body: 'Rain fell. %% fix later %% :::secret\nhidden\n:::',
        raw: '',
        wordCount: 2,
      },
    ]
    const proj = { title: 'Sunken Ink', author: 'A', genre: 'Xianxia', status: 'drafting' as const, createdAt: '', updatedAt: '' }
    const order = { volumes: [{ id: 'v', title: 'Vol 1', chapters: [{ id: 'c', title: 'Ch 1', scenes: ['manuscript/s1.md'] }] }] }

    expect(buildGlossaryAppendix(cards)).toContain('The cosmic way.')
    const ab = compileAudiobookScript(proj, order, scenes, cards, 150)
    expect(ab).toContain('Pronunciation Guide')
    expect(ab).not.toContain('fix later')
    expect(ab).not.toContain('hidden')

    const fn = compileFountainScript(proj, order, scenes, cards)
    expect(fn).toContain('INT./EXT.')
    expect(fn).toContain('HOOK: Blood on inkstone')
    expect(fn).not.toContain('fix later')
  })
})
