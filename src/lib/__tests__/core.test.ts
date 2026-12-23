import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../analytics'
import { compileEpub, compileLoreWikiHtml, compileMarkdown } from '../exportCompiler'
import { parseFrontmatter, stringifyFrontmatter } from '../frontmatter'
import {
  calculateAgeAtTick,
  countWords,
  extractLinks,
  findLinkedMentions,
  findUnlinkedMentions,
  linkSingleMention,
} from '../links'
import { buildSunkenInkVault } from '../seedVault'
import type { LoreCard, SceneDoc } from '../types'

describe('frontmatter parser & serializer', () => {
  it('round-trips scalars, arrays, objects, and JSON panels', () => {
    const raw = `---
title: "Rain on Jade"
word_target: 1800
tags: ["opening", "action"]
infobox:
  Realm: "Ink-Grinding Stage 3"
panels: [{"id":"p1","title":"Test","kind":"traits","data":{"desire":"Truth"}}]
---
Prose begins here.`
    const { frontmatter, body } = parseFrontmatter(raw)
    expect(frontmatter.title).toBe('Rain on Jade')
    expect(frontmatter.word_target).toBe(1800)
    expect(frontmatter.tags).toEqual(['opening', 'action'])
    expect((frontmatter.infobox as Record<string, string>).Realm).toBe('Ink-Grinding Stage 3')
    expect(Array.isArray(frontmatter.panels)).toBe(true)
    expect(body.trim()).toBe('Prose begins here.')

    const back = stringifyFrontmatter(frontmatter, body)
    const parsed2 = parseFrontmatter(back)
    expect(parsed2.frontmatter.title).toBe('Rain on Jade')
    expect(parsed2.body.trim()).toBe('Prose begins here.')
  })
})

describe('dual-syntax link engine', () => {
  const weiLin: LoreCard = {
    path: 'bible/characters/wei-lin.md',
    category: 'characters',
    frontmatter: {
      id: 'wei-lin',
      type: 'character',
      name: 'Wei Lin',
      aliases: ['Junior Brother Wei'],
      birth_tick: 3940201,
    },
    body: '',
    raw: '',
  }

  const scene: SceneDoc = {
    path: 'manuscript/vol-01/ch-01/sc-01.md',
    frontmatter: { id: 'sc-01', type: 'scene', title: 'Opening', status: 'draft', strands: ['main'] },
    body: '[[Wei Lin|Young Wei]] bowed. Later Wei Lin spoke to {@bible/locations/jade-mountain.md}.',
    raw: '',
    wordCount: 11,
  }

  it('extracts both [[WikiLinks]] and {@mentions}', () => {
    const links = extractLinks(scene.body)
    expect(links.length).toBe(2)
    expect(links[0].kind).toBe('wikilink')
    expect(links[0].target).toBe('Wei Lin')
    expect(links[0].alias).toBe('Young Wei')
    expect(links[1].kind).toBe('mention')
    expect(links[1].target).toBe('bible/locations/jade-mountain.md')
  })

  it('detects linked and unlinked mentions and links in place', () => {
    const linked = findLinkedMentions(weiLin, [scene])
    expect(linked.length).toBe(1)
    const unlinked = findUnlinkedMentions(weiLin, [scene])
    expect(unlinked.length).toBe(1)
    expect(unlinked[0].matchedText).toBe('Wei Lin')

    const updated = linkSingleMention(scene.body, unlinked[0].index, unlinked[0].matchedText, 'Wei Lin')
    expect(updated).toContain('Later [[Wei Lin]] spoke')
  })

  it('computes word count and timeline character age', () => {
    expect(countWords('one two   three\nfour')).toBe(4)
    expect(calculateAgeAtTick(3940201, 4120314)).toBe(18)
  })
})

describe('analytics & export compiler', () => {
  it('seeds a complete Sunken Ink showcase vault', () => {
    const vault = buildSunkenInkVault()
    expect(vault['project.json']).toBeTruthy()
    expect(Object.keys(vault).filter((k) => k.startsWith('manuscript/') && k.endsWith('.md')).length).toBe(8)
    expect(Object.keys(vault).filter((k) => k.startsWith('bible/') && k.endsWith('.md')).length).toBeGreaterThanOrEqual(12)
    expect(vault['maps/world-map.map.json']).toBeTruthy()
    expect(vault['canvases/main-arc.canvas.json']).toBeTruthy()
    expect(vault['plot/timelines.json']).toBeTruthy()
  })

  it('computes analytics and compiles valid markdown, wiki, and epub', async () => {
    const scenes: SceneDoc[] = [
      {
        path: 'manuscript/vol-01/ch-01/sc-01.md',
        frontmatter: { id: 'sc-01', type: 'scene', title: 'Rain', status: 'polished', strands: ['main'] },
        body: 'Wei Lin suddenly smiled. "Follow me," he said.\n:::secret\nHidden twist.\n:::',
        raw: '',
        wordCount: 11,
      },
    ]
    const cards: LoreCard[] = [
      {
        path: 'bible/characters/wei-lin.md',
        category: 'characters',
        frontmatter: { id: 'wei-lin', type: 'character', name: 'Wei Lin', secrets: ['Secret origin'] },
        body: 'A cautious archivist.',
        raw: '',
      },
    ]
    const analytics = computeAnalytics(scenes, cards, [{ id: 'main', name: 'Main', color: '#dc4c2e', description: '' }])
    expect(analytics.prose.crutchCounts.some((c) => c.word === 'suddenly')).toBe(true)
    expect(analytics.prose.dialogueRatio).toBeGreaterThan(0)

    const proj = { title: 'Sunken Ink', author: 'Test', genre: 'Xianxia', status: 'drafting' as const, createdAt: '', updatedAt: '' }
    const order = { volumes: [{ id: 'v1', title: 'Vol 1', chapters: [{ id: 'c1', title: 'Ch 1', scenes: [scenes[0].path] }] }] }

    const md = compileMarkdown(proj, order, scenes, {
      includeOutlines: true,
      stripSecrets: true,
      includeTitlePage: true,
      sceneDivider: '***',
      numberChapters: true,
    })
    expect(md).not.toContain('Hidden twist')

    const wiki = compileLoreWikiHtml(proj, cards, true)
    expect(wiki).not.toContain('Secret origin')

    const epub = await compileEpub(proj, order, scenes, {
      includeOutlines: true,
      stripSecrets: true,
      includeTitlePage: true,
      sceneDivider: '***',
      numberChapters: true,
    })
    expect(epub.size).toBeGreaterThan(500)
  })
})
