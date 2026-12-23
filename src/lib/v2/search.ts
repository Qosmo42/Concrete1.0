import type { SceneDoc } from '../types'

export interface SearchHit {
  scenePath: string
  sceneTitle: string
  lineNumber: number
  matchText: string
  snippet: string
  index: number
}

export interface SearchOptions {
  caseSensitive?: boolean
  wholeWord?: boolean
  useRegex?: boolean
}

export function buildSearchRegex(query: string, opts: SearchOptions = {}): RegExp | null {
  if (!query) return null
  try {
    let pattern = opts.useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (opts.wholeWord) pattern = `\\b(?:${pattern})\\b`
    return new RegExp(pattern, opts.caseSensitive ? 'g' : 'gi')
  } catch {
    return null
  }
}

export function searchVaultScenes(scenes: SceneDoc[], query: string, opts: SearchOptions = {}): SearchHit[] {
  const re = buildSearchRegex(query, opts)
  if (!re) return []
  const hits: SearchHit[] = []

  for (const sc of scenes) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(sc.body)) !== null) {
      if (m[0].length === 0) break
      const lineNumber = sc.body.slice(0, m.index).split('\n').length
      const start = Math.max(0, m.index - 32)
      const end = Math.min(sc.body.length, m.index + m[0].length + 32)
      hits.push({
        scenePath: sc.path,
        sceneTitle: sc.frontmatter.title,
        lineNumber,
        matchText: m[0],
        snippet: sc.body.slice(start, end).replace(/\s+/g, ' ').trim(),
        index: m.index,
      })
      if (hits.length >= 200) return hits
    }
  }
  return hits
}

export function replaceInText(text: string, query: string, replacement: string, opts: SearchOptions = {}): string {
  const re = buildSearchRegex(query, opts)
  if (!re) return text
  return text.replace(re, replacement)
}
