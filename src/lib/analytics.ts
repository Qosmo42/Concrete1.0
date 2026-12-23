import { extractLinks } from './links'
import type { LoreCard, NarrativeStrand, SceneDoc, SceneStatus } from './types'

export const CRUTCH_WORDS = [
  'suddenly',
  'just',
  'very',
  'really',
  'seemed',
  'felt',
  'almost',
  'slightly',
  'quite',
  'perhaps',
  'maybe',
  'began',
  'started',
  'somehow',
  'actually',
  'literally',
]

const CRUTCH_SET = new Set(CRUTCH_WORDS)
const MAX_SCENE_SCAN_CHARS = 500_000

export interface ProseDiagnostics {
  totalWords: number
  totalSentences: number
  avgSentenceLength: number
  dialogueRatio: number // 0..100
  crutchCounts: Array<{ word: string; count: number; topScenePath?: string }>
  sentenceBuckets: Array<{ label: string; count: number }>
}

export interface CharacterMatrix {
  characters: LoreCard[]
  scenes: SceneDoc[]
  counts: number[][] // [charIdx][sceneIdx]
}

export interface ManuscriptAnalytics {
  totalWords: number
  byStatus: Record<SceneStatus, { scenes: number; words: number }>
  byPov: Array<{ pov: string; scenes: number; words: number }>
  byStrand: Array<{ strand: NarrativeStrand; scenes: number; words: number }>
  characterMatrix: CharacterMatrix
  prose: ProseDiagnostics
}

function stripMarkdownMarkup(raw: string): string {
  const capped = raw.length > MAX_SCENE_SCAN_CHARS ? raw.slice(0, MAX_SCENE_SCAN_CHARS) : raw
  return capped
    .replace(/:::secret[\s\S]*?:::/g, '')
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/\{@[^}]+\}/g, '')
    .replace(/\[\[([^|\]]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a)
}

export function computeAnalytics(
  scenes: SceneDoc[],
  loreCards: LoreCard[],
  strands: NarrativeStrand[],
): ManuscriptAnalytics {
  const safeScenes = Array.isArray(scenes) ? scenes : []
  const safeLore = Array.isArray(loreCards) ? loreCards : []
  const safeStrands = Array.isArray(strands) ? strands : []

  const byStatus: Record<SceneStatus, { scenes: number; words: number }> = {
    outline: { scenes: 0, words: 0 },
    draft: { scenes: 0, words: 0 },
    revision: { scenes: 0, words: 0 },
    polished: { scenes: 0, words: 0 },
  }

  const povMap = new Map<string, { scenes: number; words: number }>()
  const strandMap = new Map<string, { scenes: number; words: number }>()
  for (const s of safeStrands) strandMap.set(s.id, { scenes: 0, words: 0 })

  // Pre-build O(1) lookup maps for lore & characters
  const loreLookup = new Map<string, LoreCard>()
  const characters: LoreCard[] = []
  const charLookup = new Map<string, number>()

  for (const card of safeLore) {
    const pKey = (card.path || '').toLowerCase()
    const idKey = (card.frontmatter?.id || '').toLowerCase()
    const nameKey = (card.frontmatter?.name || '').toLowerCase()
    if (pKey) loreLookup.set(pKey, card)
    if (idKey) loreLookup.set(idKey, card)
    if (nameKey) loreLookup.set(nameKey, card)
    for (const a of card.frontmatter?.aliases || []) {
      const ak = a.toLowerCase()
      if (ak) loreLookup.set(ak, card)
    }

    if (card.category === 'characters') {
      const idx = characters.length
      characters.push(card)
      if (pKey) charLookup.set(pKey, idx)
      if (idKey) charLookup.set(idKey, idx)
      if (nameKey) charLookup.set(nameKey, idx)
      for (const a of card.frontmatter?.aliases || []) {
        const ak = a.toLowerCase()
        if (ak) charLookup.set(ak, idx)
      }
    }
  }

  const charNamesLower = characters.map((c) => (c.frontmatter?.name || '').toLowerCase())
  const matrixCounts: number[][] = characters.map(() => new Array<number>(safeScenes.length).fill(0))

  let totalWords = 0
  let totalSentences = 0
  let totalDialogueChars = 0
  let totalChars = 0
  const buckets = { short: 0, medium: 0, long: 0, epic: 0 }
  const crutchTotals = new Map<string, { count: number; topScenePath?: string; topSceneCount: number }>()
  for (const w of CRUTCH_WORDS) crutchTotals.set(w, { count: 0, topSceneCount: 0 })

  for (let sIdx = 0; sIdx < safeScenes.length; sIdx++) {
    const scene = safeScenes[sIdx]
    const wc = Number.isFinite(scene.wordCount) ? scene.wordCount : 0
    totalWords += wc

    const st = (scene.frontmatter?.status || 'draft') as SceneStatus
    if (byStatus[st]) {
      byStatus[st].scenes += 1
      byStatus[st].words += wc
    }

    const povRaw = scene.frontmatter?.pov || 'Unassigned'
    const povCard = povRaw !== 'Unassigned' ? loreLookup.get(povRaw.toLowerCase()) : undefined
    const povLabel = povCard?.frontmatter?.name || povRaw
    const p = povMap.get(povLabel) ?? { scenes: 0, words: 0 }
    p.scenes += 1
    p.words += wc
    povMap.set(povLabel, p)

    for (const stId of scene.frontmatter?.strands || []) {
      const entry = strandMap.get(stId) ?? { scenes: 0, words: 0 }
      entry.scenes += 1
      entry.words += wc
      strandMap.set(stId, entry)
    }

    const body = typeof scene.body === 'string' ? scene.body : ''

    // O(L) link resolution into character matrix
    const links = extractLinks(body)
    for (const l of links) {
      const cIdx = charLookup.get(l.target.toLowerCase())
      if (cIdx !== undefined) {
        matrixCounts[cIdx][sIdx] += 1
      }
    }

    // Fallback plain-text check only for characters with 0 explicit link hits
    if (characters.length > 0) {
      const bodyLower = (body.length > MAX_SCENE_SCAN_CHARS ? body.slice(0, MAX_SCENE_SCAN_CHARS) : body).toLowerCase()
      const povCharIdx = povCard ? charLookup.get(povCard.path.toLowerCase()) : undefined
      for (let cIdx = 0; cIdx < characters.length; cIdx++) {
        if (matrixCounts[cIdx][sIdx] === 0) {
          const nameL = charNamesLower[cIdx]
          if ((nameL.length >= 3 && bodyLower.includes(nameL)) || povCharIdx === cIdx) {
            matrixCounts[cIdx][sIdx] = 1
          }
        }
      }
    }

    // Single-pass O(N) prose scan (dialogue, sentences, crutch words)
    const plain = stripMarkdownMarkup(body)
    totalChars += plain.length

    let inQuote = false
    let quoteChar = ''
    let sentenceWords = 0
    let wordBuf = ''
    const sceneCrutch = new Map<string, number>()

    const flushWord = () => {
      if (!wordBuf) return
      sentenceWords++
      if (CRUTCH_SET.has(wordBuf)) {
        sceneCrutch.set(wordBuf, (sceneCrutch.get(wordBuf) || 0) + 1)
      }
      wordBuf = ''
    }

    const flushSentence = () => {
      if (sentenceWords <= 0) return
      totalSentences++
      if (sentenceWords <= 8) buckets.short++
      else if (sentenceWords <= 18) buckets.medium++
      else if (sentenceWords <= 30) buckets.long++
      else buckets.epic++
      sentenceWords = 0
    }

    for (let i = 0; i < plain.length; i++) {
      const ch = plain[i]
      const code = plain.charCodeAt(i)

      if (!inQuote) {
        if (ch === '"' || ch === '“') {
          inQuote = true
          quoteChar = ch === '“' ? '”' : '"'
          totalDialogueChars++
        }
      } else {
        totalDialogueChars++
        if (ch === quoteChar) {
          inQuote = false
          quoteChar = ''
        }
      }

      // ASCII letter check for fast O(N) tokenization
      const isAlpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 39
      if (isAlpha) {
        wordBuf += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch
      } else {
        flushWord()
        if (ch === '.' || ch === '!' || ch === '?') {
          flushSentence()
        }
      }
    }
    flushWord()
    flushSentence()

    for (const [w, cnt] of sceneCrutch.entries()) {
      const entry = crutchTotals.get(w)!
      entry.count += cnt
      if (cnt > entry.topSceneCount) {
        entry.topSceneCount = cnt
        entry.topScenePath = scene.path
      }
    }
  }

  return {
    totalWords,
    byStatus,
    byPov: [...povMap.entries()]
      .map(([pov, v]) => ({ pov, ...v }))
      .sort((a, b) => b.words - a.words),
    byStrand: safeStrands.map((strand) => ({
      strand,
      ...(strandMap.get(strand.id) ?? { scenes: 0, words: 0 }),
    })),
    characterMatrix: { characters, scenes: safeScenes, counts: matrixCounts },
    prose: {
      totalWords,
      totalSentences,
      avgSentenceLength: totalSentences ? Math.round((totalWords / totalSentences) * 10) / 10 : 0,
      dialogueRatio: totalChars ? Math.min(100, Math.round((totalDialogueChars / totalChars) * 100)) : 0,
      crutchCounts: [...crutchTotals.entries()]
        .map(([word, v]) => ({ word, count: v.count, topScenePath: v.topScenePath }))
        .filter((x) => x.count > 0)
        .sort((a, b) => b.count - a.count),
      sentenceBuckets: [
        { label: '1–8w (Short)', count: buckets.short },
        { label: '9–18w (Medium)', count: buckets.medium },
        { label: '19–30w (Long)', count: buckets.long },
        { label: '31+w (Epic)', count: buckets.epic },
      ],
    },
  }
}
