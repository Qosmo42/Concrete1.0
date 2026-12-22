/**
 * "Explain simply": restructures a card's own text so it is quicker to understand.
 * Nothing is invented — every word shown comes from the textbook sentence it was taken from.
 */

export interface GlossEntry { en: string; ta: string }

export interface Simple {
  gist: string // the one sentence that carries the main idea
  points: string[] // short, one-idea-per-line points
  terms: { term: string; ta?: string; def?: string }[] // words to know
  remember: string[] // years, numbers, names worth memorising
  highlights: string[] // phrases to highlight in the text
}

const CONNECTORS = /^(however|moreover|furthermore|therefore|thus|hence|in addition|also|besides|similarly|in other words|for example|for instance|on the other hand|as a result|in fact|so|and|but)\s*,?\s+/i
const DEF = [
  /^(?<subj>.{3,90}?)\s+(?:is|are|was|were)\s+(?:also\s+)?(?:called|known as|termed|named|referred to as)\s+(?:the\s+|an?\s+)?(?<term>[^.,;]{2,50})/i,
  /^(?<term>[A-Z][\w’' -]{2,50}?)\s+(?:is|are|means|refers to|is defined as|is the|are the)\s+(?<def>.{10,180})/,
]

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s(\d{1,2})\.\s(?=[A-Z\u0B80-\u0BFF])/g, '. ') // "… 2. This law" -> new sentence
    .replace(/\s\d{1,2}\.$/, '.')
    .split(/(?<=[.!?।])\s+(?=[A-Z\u0B80-\u0BFF“"(•])/)
    .map((s) => s.trim().replace(/\s\d{1,2}\.$/, '.').replace(/\.\.$/, '.'))
    .filter((s) => s.length > 2)
}

function shorten(s: string): string[] {
  let t = s.replace(CONNECTORS, '').trim()
  t = t.replace(/\s*\((?:[^()]{25,})\)/g, '') // drop long brackets, keep short ones like (GIS)
  t = t.charAt(0).toUpperCase() + t.slice(1)
  // break long sentences at semicolons or ' – '
  const parts = t.length > 140 ? t.split(/;\s+|\s+[–—]\s+/) : [t]
  return parts.map((p) => p.trim().replace(/[;,]$/, '')).filter((p) => p.length > 3)
}

const STOP_CAPS = new Set(['The', 'This', 'These', 'Those', 'In', 'On', 'At', 'He', 'She', 'It', 'They', 'We', 'A', 'An', 'As', 'For', 'If', 'When', 'After', 'Before', 'During', 'His', 'Her', 'Their', 'Its', 'Some', 'Many', 'All', 'Most', 'Each', 'One', 'Two', 'Three', 'There', 'Unit', 'Fig', 'Figure', 'Table', 'I', 'You', 'Our', 'Why', 'What', 'How', 'Who', 'Which'])

export function simplify(text: string, gloss: GlossEntry[] = []): Simple {
  const sents = splitSentences(text)
  const tamil = /[\u0B80-\u0BFF]/.test(text)
  const terms: Simple['terms'] = []
  const highlights: string[] = []
  let gist = ''

  if (!tamil) {
    for (const s of sents) {
      if (/\?\s*$/.test(s) || /^(what|which|who|why|how|when|where|let|can|do|does)\b/i.test(s)) continue
      for (const rx of DEF) {
        const m = s.match(rx)
        if (m?.groups?.term) {
          const term = m.groups.term.trim().replace(/^(the|a|an)\s+/i, '')
          if (/^(this|these|that|those|it|they|he|she|its|their|there|which|such|one|each)\b/i.test(term) || /^(this|these|that|it|they|he|she)\b/i.test(m.groups.subj || '')) break
          if (term.split(' ').length <= 6 && !terms.some((t) => t.term.toLowerCase() === term.toLowerCase())) {
            terms.push({ term, def: m.groups.def ? m.groups.def.replace(/\.$/, '') : m.groups.subj })
            highlights.push(term)
            if (!gist) gist = s
          }
          break
        }
      }
    }
  }
  // glossary words that occur in this card
  const low = text.toLowerCase()
  for (const g of gloss) {
    const head = g.en.split(' — ')[0].trim()
    if (head.length < 3 || head.length > 40) continue
    const re = new RegExp(`\\b${head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
    if (re.test(low) && !terms.some((t) => t.term.toLowerCase() === head.toLowerCase())) {
      terms.push({ term: head, ta: g.ta || undefined, def: g.en.includes(' — ') ? g.en.split(' — ')[1] : undefined })
      highlights.push(head)
    }
    if (terms.length >= 8) break
  }

  if (!gist) gist = sents.find((s) => s.length > 40 && s.length < 260 && !/^(this|these|it|they|he|she|its|their|but|and|so)\b/i.test(s)) || sents[0] || text.slice(0, 200)

  const points: string[] = []
  for (const s of sents) {
    if (s === gist && sents.length > 1) continue
    for (const p of shorten(s)) {
      const words = p.split(/\s+/).filter((w) => /[A-Za-z\u0B80-\u0BFF]{2,}/.test(w))
      if (words.length >= 4 || (/[\u0B80-\u0BFF]/.test(p) && words.length >= 2)) points.push(p)
    }
  }

  // things to remember: years, numbers with units, proper names
  const remember: string[] = []
  const add = (x: string) => {
    const v = x.trim()
    if (v && !remember.includes(v) && remember.length < 8) remember.push(v)
  }
  for (const m of text.matchAll(/\b(\d{1,2}\s(?:January|February|March|April|May|June|July|August|September|October|November|December)\s)?(1[0-9]{3}|20[0-2][0-9])\b(\s?(?:BCE|CE|AD|BC|B\.C\.|A\.D\.))?/g)) add(m[0])
  for (const m of text.matchAll(/\b\d+(?:\.\d+)?\s?(?:%|km|kg|°C|cm|m|mm|crore|lakh|million|billion)\b/g)) add(m[0])
  if (!tamil) {
    for (const m of text.matchAll(/(?<![.!?]\s)(?<!^)\b([A-Z][a-z]+(?:\s(?:[A-Z][a-z]+|of|the|and)){0,3}\s?[A-Z][a-z]+|[A-Z]{2,6})\b/g)) {
      const w = m[1]
      if (STOP_CAPS.has(w.split(' ')[0]) || /\b(Diagram|Units?|Exceptions?|Importance|Application|Figure|Activity)\b/.test(w)) continue
      if (remember.filter((r) => !/\d/.test(r)).length >= 5) break
      add(w)
    }
  }
  return { gist, points: points.slice(0, 10), terms, remember, highlights }
}

/** Split text into pieces so key phrases and years can be highlighted. */
export function highlightParts(text: string, phrases: string[]): { t: string; k?: 'hl' | 'yr' }[] {
  const ps = [...new Set(phrases.filter((p) => p.length > 2))].sort((a, b) => b.length - a.length)
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const src = [...ps.map(esc), '\\b(?:1[0-9]{3}|20[0-2][0-9])\\b']
  const rx = new RegExp(`(${src.join('|')})`, 'gi')
  const out: { t: string; k?: 'hl' | 'yr' }[] = []
  let last = 0
  for (const m of text.matchAll(rx)) {
    const i = m.index ?? 0
    if (i > last) out.push({ t: text.slice(last, i) })
    out.push({ t: m[0], k: /^\d{4}$/.test(m[0]) ? 'yr' : 'hl' })
    last = i + m[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last) })
  return out
}

/** Chapter at a glance: roadmap of headings and the key definitions in the chapter. */
export function glance(blocks: { type: string; heading?: string; text?: string }[], gloss: GlossEntry[]) {
  const roadmap: string[] = []
  const defs: { term: string; def: string }[] = []
  for (const b of blocks) {
    if (b.heading && b.type === 'concept' && !roadmap.includes(b.heading) && b.heading.length < 70 && !/^notes$/i.test(b.heading)) roadmap.push(b.heading)
    if (b.text && defs.length < 8) {
      const s = simplify(b.text, gloss)
      for (const t of s.terms) if (t.def && defs.length < 8 && !defs.some((d) => d.term === t.term)) defs.push({ term: t.term, def: t.def })
    }
  }
  return { roadmap: roadmap.slice(0, 12), defs }
}
