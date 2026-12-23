import { extractLinks } from '../links'
import type { LoreCard, SceneDoc } from '../types'

export const FILTER_WORDS = ['saw', 'heard', 'felt', 'noticed', 'wondered', 'seemed', 'realized', 'watched', 'knew']
const FILTER_SET = new Set(FILTER_WORDS)
const PASSIVE_AUX = new Set(['was', 'were', 'is', 'are', 'been', 'being', 'be'])
const MAX_SCENE_SCAN_CHARS = 500_000

const STOPWORDS = new Set([
  'the', 'and', 'that', 'have', 'for', 'not', 'with', 'you', 'this', 'but', 'his', 'her', 'from',
  'they', 'were', 'been', 'their', 'said', 'what', 'when', 'make', 'like', 'time', 'just', 'know',
  'take', 'into', 'your', 'some', 'could', 'them', 'other', 'than', 'then', 'only', 'come', 'over',
  'also', 'after', 'back', 'there', 'would', 'about', 'which', 'where', 'while', 'through', 'before',
])

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y'])

export function countSyllables(word: string): number {
  const len = word.length
  if (len === 0) return 0
  // Fast lowercase ASCII strip
  let clean = ''
  for (let i = 0; i < len; i++) {
    const c = word.charCodeAt(i)
    if (c >= 97 && c <= 122) clean += word[i]
    else if (c >= 65 && c <= 90) clean += String.fromCharCode(c + 32)
  }
  if (!clean) return 0
  if (clean.length <= 3) return 1

  let end = clean.length
  if (clean.endsWith('es') && !VOWELS.has(clean[end - 3]) && clean[end - 3] !== 'l') {
    end -= 2
  } else if (clean.endsWith('ed')) {
    end -= 2
  } else if (clean.endsWith('e') && !VOWELS.has(clean[end - 2]) && clean[end - 2] !== 'l') {
    end -= 1
  }

  let start = clean[0] === 'y' ? 1 : 0
  let groups = 0
  let prevVowel = false
  for (let i = start; i < end; i++) {
    const isV = VOWELS.has(clean[i])
    if (isV && !prevVowel) groups++
    prevVowel = isV
  }
  return Math.max(1, groups)
}

export interface ReadabilityReport {
  fleschReadingEase: number
  fleschKincaidGrade: number
  adverbCount: number
  passiveVoiceCount: number
  filterWordTotals: Array<{ word: string; count: number; topScenePath?: string }>
}

export function computeReadability(scenes: SceneDoc[]): ReadabilityReport {
  const safeScenes = Array.isArray(scenes) ? scenes : []
  let words = 0
  let sentences = 0
  let syllables = 0
  let adverbCount = 0
  let passiveVoiceCount = 0
  const filterMap = new Map<string, { count: number; topCount: number; topScenePath?: string }>()
  for (const fw of FILTER_WORDS) filterMap.set(fw, { count: 0, topCount: 0 })

  for (const sc of safeScenes) {
    const raw = typeof sc.body === 'string' ? sc.body : ''
    const capped = raw.length > MAX_SCENE_SCAN_CHARS ? raw.slice(0, MAX_SCENE_SCAN_CHARS) : raw
    const clean = capped
      .replace(/:::secret[\s\S]*?:::/gi, '')
      .replace(/%%[\s\S]*?%%/g, '')
      .replace(/\[\[([^|\]]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a)

    const sceneFilters = new Map<string, number>()
    let wordBuf = ''
    let prevWord = ''
    let sentenceHasWords = false

    const flushWord = () => {
      if (!wordBuf) return
      words++
      sentenceHasWords = true
      syllables += countSyllables(wordBuf)
      if (wordBuf.length > 4 && wordBuf.endsWith('ly')) adverbCount++
      if (PASSIVE_AUX.has(prevWord) && wordBuf.length > 3 && wordBuf.endsWith('ed')) {
        passiveVoiceCount++
      }
      if (FILTER_SET.has(wordBuf)) {
        sceneFilters.set(wordBuf, (sceneFilters.get(wordBuf) || 0) + 1)
      }
      prevWord = wordBuf
      wordBuf = ''
    }

    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i)
      const isAlpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 39
      if (isAlpha) {
        wordBuf += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : clean[i]
      } else {
        flushWord()
        const ch = clean[i]
        if ((ch === '.' || ch === '!' || ch === '?') && sentenceHasWords) {
          sentences++
          sentenceHasWords = false
          prevWord = ''
        }
      }
    }
    flushWord()
    if (sentenceHasWords) sentences++

    for (const [fw, cnt] of sceneFilters.entries()) {
      const cur = filterMap.get(fw)!
      cur.count += cnt
      if (cnt > cur.topCount) {
        cur.topCount = cnt
        cur.topScenePath = sc.path
      }
    }
  }

  const wPerS = sentences > 0 ? words / sentences : 0
  const sPerW = words > 0 ? syllables / words : 0
  const ease = words > 0 ? Math.round((206.835 - 1.015 * wPerS - 84.6 * sPerW) * 10) / 10 : 0
  const grade = words > 0 ? Math.round((0.39 * wPerS + 11.8 * sPerW - 15.59) * 10) / 10 : 0

  return {
    fleschReadingEase: Number.isFinite(ease) ? ease : 0,
    fleschKincaidGrade: Number.isFinite(grade) ? Math.max(0, grade) : 0,
    adverbCount,
    passiveVoiceCount,
    filterWordTotals: [...filterMap.entries()]
      .map(([word, v]) => ({ word, count: v.count, topScenePath: v.topScenePath }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count),
  }
}

export interface EchoWord {
  word: string
  count: number
  paragraphIndex: number
}

export function findEchoWords(text: string, minRepeats = 3): EchoWord[] {
  if (!text) return []
  const capped = text.length > MAX_SCENE_SCAN_CHARS ? text.slice(0, MAX_SCENE_SCAN_CHARS) : text
  const results: EchoWord[] = []
  const paras = capped.split(/\n\s*\n/)
  paras.forEach((para, idx) => {
    const counts = new Map<string, number>()
    const tokens = para.toLowerCase().match(/\b[a-z]{4,}\b/g) || []
    for (const t of tokens) {
      if (STOPWORDS.has(t)) continue
      counts.set(t, (counts.get(t) || 0) + 1)
    }
    for (const [word, count] of counts.entries()) {
      if (count >= minRepeats) results.push({ word, count, paragraphIndex: idx + 1 })
    }
  })
  return results.sort((a, b) => b.count - a.count).slice(0, 25)
}

export interface TimelineConflict {
  characterPath: string
  characterName: string
  tick: number
  locations: string[]
  scenePaths: string[]
}

export function detectTimelineConflicts(scenes: SceneDoc[], loreCards: LoreCard[]): TimelineConflict[] {
  const safeScenes = Array.isArray(scenes) ? scenes : []
  const safeLore = Array.isArray(loreCards) ? loreCards : []
  const loreLookup = new Map<string, LoreCard>()
  for (const card of safeLore) {
    if (card.path) loreLookup.set(card.path.toLowerCase(), card)
    if (card.frontmatter?.id) loreLookup.set(card.frontmatter.id.toLowerCase(), card)
    if (card.frontmatter?.name) loreLookup.set(card.frontmatter.name.toLowerCase(), card)
    for (const a of card.frontmatter?.aliases || []) {
      if (a) loreLookup.set(a.toLowerCase(), card)
    }
  }

  const map = new Map<string, { char: LoreCard; tick: number; locs: Set<string>; scenes: string[] }>()
  for (const sc of safeScenes) {
    const tick = sc.frontmatter?.timeline_tick
    const loc = sc.frontmatter?.location
    const pov = sc.frontmatter?.pov
    if (tick === undefined || !loc || !pov) continue
    const ch = loreLookup.get(pov.toLowerCase())
    if (!ch) continue
    const key = `${ch.path}::${tick}`
    const cur = map.get(key) ?? { char: ch, tick, locs: new Set<string>(), scenes: [] }
    cur.locs.add(loc)
    cur.scenes.push(sc.path)
    map.set(key, cur)
  }

  const out: TimelineConflict[] = []
  for (const entry of map.values()) {
    if (entry.locs.size > 1) {
      out.push({
        characterPath: entry.char.path,
        characterName: entry.char.frontmatter?.name || entry.char.path,
        tick: entry.tick,
        locations: [...entry.locs],
        scenePaths: entry.scenes,
      })
    }
  }
  return out
}

export function computeLoreCompletion(card: LoreCard): number {
  let score = 0
  const total = 6
  if (card.frontmatter?.name?.trim()) score++
  if (card.frontmatter?.role?.trim()) score++
  if ((card.frontmatter?.aliases || []).length > 0) score++
  if (Object.keys(card.frontmatter?.infobox || {}).length >= 2) score++
  if ((card.body || '').trim().length >= 80) score++
  if ((card.frontmatter?.panels || []).length > 0 || (card.frontmatter?.secrets || []).length > 0) score++
  return Math.round((score / total) * 100)
}

export function computeCoAppearanceMatrix(scenes: SceneDoc[], characters: LoreCard[]): number[][] {
  const safeScenes = Array.isArray(scenes) ? scenes : []
  const safeChars = Array.isArray(characters) ? characters : []
  const n = safeChars.length
  const mat = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  if (n < 2 || safeScenes.length === 0) return mat

  // Pre-build O(1) lookup map for characters
  const charLookup = new Map<string, number>()
  const namesLower = new Array<string>(n)
  for (let i = 0; i < n; i++) {
    const ch = safeChars[i]
    const pKey = (ch.path || '').toLowerCase()
    const idKey = (ch.frontmatter?.id || '').toLowerCase()
    const nameKey = (ch.frontmatter?.name || '').toLowerCase()
    namesLower[i] = nameKey
    if (pKey) charLookup.set(pKey, i)
    if (idKey) charLookup.set(idKey, i)
    if (nameKey) charLookup.set(nameKey, i)
    for (const a of ch.frontmatter?.aliases || []) {
      const ak = a.toLowerCase()
      if (ak) charLookup.set(ak, i)
    }
  }

  for (const sc of safeScenes) {
    const present = new Set<number>()
    const pov = sc.frontmatter?.pov
    if (pov) {
      const povIdx = charLookup.get(pov.toLowerCase())
      if (povIdx !== undefined) present.add(povIdx)
    }

    const body = typeof sc.body === 'string' ? sc.body : ''
    const links = extractLinks(body)
    for (const l of links) {
      const idx = charLookup.get(l.target.toLowerCase())
      if (idx !== undefined) present.add(idx)
    }

    // Lowercase body ONCE per scene (not once per character!)
    const bodyLower = (body.length > MAX_SCENE_SCAN_CHARS ? body.slice(0, MAX_SCENE_SCAN_CHARS) : body).toLowerCase()
    for (let i = 0; i < n; i++) {
      if (!present.has(i) && namesLower[i].length >= 3 && bodyLower.includes(namesLower[i])) {
        present.add(i)
      }
    }

    const arr = [...present]
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        mat[arr[i]][arr[j]]++
        mat[arr[j]][arr[i]]++
      }
    }
  }
  return mat
}
