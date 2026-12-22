// Client-side launcher ranking: no server, no API.
import type { ChapterMeta, Unit } from './types'

const SUBJECT_WORDS: Record<string, string[]> = {
  History: ['history', 'varalaru', 'வரலாறு'],
  Geography: ['geography', 'புவியியல்', 'geo'],
  Polity: ['polity', 'civics', 'political', 'constitution', 'குடிமையியல்', 'அரசியல்'],
  Economics: ['economics', 'economy', 'eco', 'பொருளாதாரம்'],
  Science: ['science', 'physics', 'chemistry', 'biology', 'அறிவியல்'],
  Mathematics: ['maths', 'math', 'mathematics', 'aptitude', 'கணிதம்'],
  Tamil: ['tamil', 'தமிழ்', 'ilakkanam', 'இலக்கணம்'],
  English: ['english', 'grammar', 'poem', 'prose'],
}
const TYPE_WORDS: Record<string, string[]> = {
  table: ['table', 'tables', 'அட்டவணை'],
  timeline: ['timeline', 'dates', 'years', 'chronology', 'காலவரிசை'],
  glossary: ['glossary', 'terms', 'words', 'meaning', 'கலைச்சொல்'],
  box: ['do you know', 'box', 'facts', 'author', 'நூல் வெளி'],
  mcq: ['quiz', 'mcq', 'questions', 'test', 'வினா'],
}

// short words people type that mean a group of lessons
const ALIASES: Record<string, string[]> = {
  ict: ['computer', 'software', 'hardware', 'digital', 'painting', 'libreoffice', 'visual', 'impress'],
  inm: ['nationalism', 'freedom', 'gandhi', 'swadeshi'],
  gst: ['goods and services', 'gst'],
  rbi: ['reserve bank', 'rbi'],
}
const stemOf = (w: string) => (w.length > 4 ? w.replace(/(ies|es|s|ing|ed)$/, '') : w)

export function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

export interface SearchHit {
  ch: ChapterMeta
  score: number
  why: string[]
}

export function searchChapters(q: string, chapters: ChapterMeta[], units: Unit[]): SearchHit[] {
  const toks = tokenize(q)
  if (!toks.length) return []
  let cls: number | null = null
  let term: number | null = null
  const rest: string[] = []
  const wantTypes = new Set<string>()
  const wantAreas = new Set<string>()
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i]
    const m = w.match(/^(\d{1,2})(st|nd|rd|th)?$/)
    if (m && +m[1] >= 6 && +m[1] <= 12 && (toks[i - 1] === 'class' || toks[i - 1] === 'std' || m[2] || toks.length > 1)) {
      cls = +m[1]
      continue
    }
    if (['class', 'std', 'standard', 'term'].includes(w)) {
      if (w === 'term' && toks[i + 1] && /^(1|2|3|i|ii|iii)$/.test(toks[i + 1])) {
        term = { '1': 1, '2': 2, '3': 3, i: 1, ii: 2, iii: 3 }[toks[i + 1]] as number
        i++
      }
      continue
    }
    let used = false
    for (const [a, ws] of Object.entries(SUBJECT_WORDS)) if (ws.includes(w)) { wantAreas.add(a); used = true }
    for (const [ty, ws] of Object.entries(TYPE_WORDS)) if (ws.includes(w)) { wantTypes.add(ty); used = true }
    const um = w.match(/^unit(\d{1,2})$/) || (w === 'unit' && toks[i + 1]?.match(/^(\d{1,2})$/))
    if (um) {
      const id = `U${um[1]}`
      if (w === 'unit') i++
      wantAreas.add(`unit:${id}`)
      used = true
    }
    if (!used) rest.push(w)
  }
  const hits: SearchHit[] = []
  for (const c of chapters) {
    if (cls && c.class !== cls) continue
    if (term && c.term !== term) continue
    let score = 0
    let content = 0
    const why: string[] = []
    if (wantAreas.size) {
      const ok = [...wantAreas].some((a) => (a.startsWith('unit:') ? c.tnpsc === a.slice(5) : c.area === a || c.subject === a))
      if (!ok) continue
      score += 2
    }
    for (const ty of wantTypes) {
      const n = ty === 'mcq' ? c.counts.mcq : (c.counts as any)[ty] || 0
      if (n > 0) { score += 3; why.push(`${n} ${ty}`) } else score -= 0.5
    }
    const title = c.title.toLowerCase()
    const heads = c.heads.join(' ').toLowerCase()
    const terms = c.terms.join(' ').toLowerCase()
    const kw = (c.kw || []).join(' ').toLowerCase()
    const unitName = units.find((u) => u.id === c.tnpsc)?.name.toLowerCase() || ''
    const phrase = rest.join(' ')
    if (rest.length >= 2) {
      const blob = [title, heads, terms, kw, ...(c.kw2 || [])].join(' | ')
      if (blob.includes(phrase) || blob.includes(rest.map(stemOf).join(' '))) { content += 10; why.push(phrase) }
    }
    for (const raw of rest) {
      for (const alt of ALIASES[raw] || [raw]) {
        const w = stemOf(alt)
        if (title.includes(w)) { content += w.length > 3 ? 6 : 3; if (!why.includes('title')) why.push('title') }
        if (heads.includes(w)) { content += 3; const h = c.heads.find((x) => x.toLowerCase().includes(w)); if (h) why.push(h) }
        if (terms.includes(w)) { content += 2; const tt = c.terms.find((x) => x.toLowerCase().includes(w)); if (tt) why.push(tt) }
        if (kw.includes(w)) { content += 4; const k = (c.kw || []).find((x) => x.includes(w)); if (k && why.length < 3) why.push(k) }
        if ((c.unitTitle || '').toLowerCase().includes(w)) content += 2
        if (unitName.includes(w)) content += 1
      }
    }
    if (rest.length && content === 0) continue
    score += content
    if (!rest.length && !wantAreas.size && !wantTypes.size && !cls) continue
    if (c.priority === 'core') score += 0.5
    if (c.priority === 'low') score -= 1
    hits.push({ ch: c, score, why: [...new Set(why)].slice(0, 3) })
  }
  return hits.sort((a, b) => b.score - a.score || a.ch.class - b.ch.class).slice(0, 40)
}
