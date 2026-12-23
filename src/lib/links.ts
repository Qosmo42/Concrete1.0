import type { LoreCard, SceneDoc } from './types'

export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

export function readingTimeMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 220))
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled'
  )
}

export interface ParsedLink {
  raw: string
  kind: 'wikilink' | 'mention'
  target: string
  alias?: string
  index: number
}

/** Extract both [[WikiLinks]] (including [[Target|Alias]]) and {@bible/...} mentions. */
export function extractLinks(text: string): ParsedLink[] {
  const links: ParsedLink[] = []

  const wikiRe = /\[\[([^\]\n]+)\]\]/g
  let m: RegExpExecArray | null
  while ((m = wikiRe.exec(text)) !== null) {
    const [targetRaw, aliasRaw] = m[1].split('|')
    const target = targetRaw.trim()
    if (target) {
      links.push({
        raw: m[0],
        kind: 'wikilink',
        target,
        alias: aliasRaw?.trim(),
        index: m.index,
      })
    }
  }

  const mentionRe = /\{@([^}\n]+)\}/g
  while ((m = mentionRe.exec(text)) !== null) {
    const target = m[1].trim()
    if (target) {
      links.push({
        raw: m[0],
        kind: 'mention',
        target,
        index: m.index,
      })
    }
  }

  return links.sort((a, b) => a.index - b.index)
}

/** Resolve a wikilink target or {@mention} path to a matching LoreCard. */
export function resolveLoreCard(target: string, cards: LoreCard[]): LoreCard | undefined {
  const clean = target.trim().toLowerCase()
  const noExt = clean.replace(/\.md$/, '')
  return cards.find((c) => {
    const pathLower = c.path.toLowerCase()
    const pathNoExt = pathLower.replace(/\.md$/, '')
    const nameLower = (c.frontmatter.name || '').toLowerCase()
    const idLower = (c.frontmatter.id || '').toLowerCase()
    const aliases = (c.frontmatter.aliases || []).map((a) => a.toLowerCase())
    return (
      pathLower === clean ||
      pathNoExt === noExt ||
      idLower === noExt ||
      nameLower === clean ||
      aliases.includes(clean)
    )
  })
}

export interface MentionEntry {
  scenePath: string
  sceneTitle: string
  occurrences: number
  snippet: string
}

export interface UnlinkedMention {
  scenePath: string
  sceneTitle: string
  matchedText: string
  index: number
  snippet: string
}

function makeSnippet(text: string, idx: number, len: number): string {
  const start = Math.max(0, idx - 42)
  const end = Math.min(text.length, idx + len + 42)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`
}

/** Find all explicit linked mentions to a lore card across manuscript scenes. */
export function findLinkedMentions(card: LoreCard, scenes: SceneDoc[]): MentionEntry[] {
  const entries: MentionEntry[] = []
  for (const scene of scenes) {
    const links = extractLinks(scene.body)
    let count = 0
    let firstIdx = -1
    let firstLen = 0
    for (const l of links) {
      const targetLower = l.target.toLowerCase()
      const cardPathLower = card.path.toLowerCase()
      const cardNameLower = (card.frontmatter.name || '').toLowerCase()
      const cardIdLower = (card.frontmatter.id || '').toLowerCase()
      const aliases = (card.frontmatter.aliases || []).map((a) => a.toLowerCase())
      if (
        targetLower === cardPathLower ||
        targetLower === cardPathLower.replace(/\.md$/, '') ||
        targetLower === cardNameLower ||
        targetLower === cardIdLower ||
        aliases.includes(targetLower)
      ) {
        count++
        if (firstIdx === -1) {
          firstIdx = l.index
          firstLen = l.raw.length
        }
      }
    }
    if (count > 0) {
      entries.push({
        scenePath: scene.path,
        sceneTitle: scene.frontmatter.title || scene.path,
        occurrences: count,
        snippet: makeSnippet(scene.body, firstIdx, firstLen),
      })
    }
  }
  return entries
}

/**
 * Obsidian-class Unlinked Mentions detector:
 * finds plain-text occurrences of a card's name or aliases NOT already wrapped in [[...]] or {@...}.
 */
export function findUnlinkedMentions(card: LoreCard, scenes: SceneDoc[]): UnlinkedMention[] {
  const terms = [card.frontmatter.name, ...(card.frontmatter.aliases || [])]
    .map((t) => (t || '').trim())
    .filter((t) => t.length >= 3)
  if (terms.length === 0) return []

  const results: UnlinkedMention[] = []
  const escaped = terms
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const termRe = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi')

  for (const scene of scenes) {
    const protectedRanges: Array<[number, number]> = []
    for (const l of extractLinks(scene.body)) {
      protectedRanges.push([l.index, l.index + l.raw.length])
    }

    let m: RegExpExecArray | null
    termRe.lastIndex = 0
    while ((m = termRe.exec(scene.body)) !== null) {
      const idx = m.index
      const end = idx + m[0].length
      const insideLink = protectedRanges.some(([s, e]) => idx >= s && end <= e)
      if (!insideLink) {
        results.push({
          scenePath: scene.path,
          sceneTitle: scene.frontmatter.title || scene.path,
          matchedText: m[0],
          index: idx,
          snippet: makeSnippet(scene.body, idx, m[0].length),
        })
      }
      if (results.length >= 100) return results
    }
  }
  return results
}

/** Replace one unlinked occurrence at exact index with a [[WikiLink]]. */
export function linkSingleMention(
  body: string,
  index: number,
  matchedText: string,
  canonicalName: string,
): string {
  const slice = body.slice(index, index + matchedText.length)
  if (slice.toLowerCase() !== matchedText.toLowerCase()) return body
  const replacement =
    matchedText.toLowerCase() === canonicalName.toLowerCase()
      ? `[[${matchedText}]]`
      : `[[${canonicalName}|${matchedText}]]`
  return body.slice(0, index) + replacement + body.slice(index + matchedText.length)
}

export function rankLoreCards(cards: LoreCard[], query: string): LoreCard[] {
  const q = query.trim().toLowerCase()
  if (!q) return cards.slice(0, 12)
  return cards
    .map((card) => {
      const name = (card.frontmatter.name || '').toLowerCase()
      const id = (card.frontmatter.id || '').toLowerCase()
      const role = (card.frontmatter.role || '').toLowerCase()
      const aliases = (card.frontmatter.aliases || []).map((a) => a.toLowerCase())
      let score = 0
      if (name.startsWith(q)) score += 100
      else if (name.includes(q)) score += 70
      if (aliases.some((a) => a.includes(q))) score += 60
      if (id.startsWith(q)) score += 50
      if (card.category.includes(q)) score += 30
      if (role.includes(q)) score += 25
      if (card.body.toLowerCase().includes(q)) score += 10
      return { card, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.card.path.localeCompare(b.card.path))
    .slice(0, 14)
    .map((x) => x.card)
}

/** Format numeric timeline tick with custom calendar awareness. */
export function calculateAgeAtTick(birthTick: number | undefined, eventTick: number): number | null {
  if (birthTick === undefined || !Number.isFinite(birthTick)) return null
  const birthYear = Math.floor(birthTick / 10000)
  const eventYear = Math.floor(eventTick / 10000)
  return eventYear - birthYear
}
