/**
 * Deterministic import parser for your own notes (.md, .txt, .csv, .json, .html).
 * Runs fully offline: regular expressions and table parsers only, no network calls.
 *
 * Recognised blocks
 *   # Heading / ## Heading / ALL-CAPS line      -> starts a new topic
 *   | a | b | rows (Markdown) / CSV / <table>     -> table
 *   [DO YOU KNOW] / [NOTE] / [REMEMBER] / > ...  -> box
 *   நூல் வெளி / [AUTHOR]                          -> author box
 *   Term ↔ பொருள் (also " - ", " : ", " = ")      -> glossary pair (English one side, Tamil other)
 *   1857 – Revolt  /  15 Aug 1947: Independence   -> timeline event
 *   1. Question  a) .. b) .. c) .. d) .. Answer: b -> MCQ (also Assertion–Reason, statements, match)
 *   everything else                               -> concept cards (split into short steps)
 */
import { fixTamil, hasTamil } from './tamil'
import type { Block, Question } from '../types'

export interface ParseOptions {
  fixTamilText?: boolean
  cardChars?: number
  idPrefix?: string
}

export interface ParseResult {
  blocks: Block[]
  quiz: Question[]
  warnings: string[]
}

type Draft = Omit<Block, 'id'> & { id?: string }

const BOX_RX = /^\s*(?:\[(do you know\??|did you know\??|info|note|remember|fact|tip|important|author)\]|(do you know\??|did you know\??|தெரியுமா\??|தெரிந்து தெளிவோம்|நூல் ?வெளி)\s*[:：-]?)\s*(.*)$/i
const OPT_RX = /(?:^|\s)(?:\(([a-dA-D])\)|([a-dA-D])[).]|\(?([அஆஇஈ])\))\s+/g
const ANS_RX = /^\s*(?:ans(?:wer)?|விடை)\s*[:.\-–]?\s*\(?([a-dA-Dஅஆஇஈ1-4])\)?\b/i
const Q_START = /^\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)]\s+(.*)$/i
const YEAR_LINE = /^\s*((?:\d{1,2}\s+[A-Za-z]{3,9}\.?\s+)?(?:\d{1,4})\s*(?:BCE|BC|CE|AD|B\.C\.|A\.D\.)?|c\.\s*\d{3,4})\s*[-–—:|]\s+(.{3,})$/

export function normalise(text: string, opts: ParseOptions = {}): string {
  let s = text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ')
  s = s.replace(/www\.tntextbooks\.in/gi, '').replace(/^.*\.indd\s+\d+.*$/gim, '')
  s = s.replace(/^\s*(?:\[?(?:image|figure|qr code|qr)\]?)\s*$/gim, '')
  s = s.replace(/\[cite:[^\]]*\]/gi, '')
  if (opts.fixTamilText !== false) s = s.split('\n').map(fixTamil).join('\n')
  return s
}

// ---------- tables ----------
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const delim = (text.split('\n')[0].match(/\t/g)?.length || 0) > (text.split('\n')[0].match(/,/g)?.length || 0) ? '\t' : ','
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === delim) { row.push(cell.trim()); cell = '' }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell.trim() || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows.filter((r) => r.some((c) => c))
}

function mdRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
}
const isMdSep = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)

export function htmlTables(html: string): { tables: string[][][]; rest: string } {
  const tables: string[][][] = []
  const rest = html.replace(/<table[\s\S]*?<\/table>/gi, (t) => {
    const rows: string[][] = []
    for (const tr of t.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
      const cells = (tr.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/gi) || []).map((c) =>
        decode(c.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(),
      )
      if (cells.length) rows.push(cells)
    }
    if (rows.length) tables.push(rows)
    return '\n\n[[TABLE]]\n\n'
  })
  return { tables, rest: decode(rest.replace(/<(br|\/p|\/div|\/h\d|\/li)[^>]*>/gi, '\n').replace(/<h(\d)[^>]*>/gi, (_m, n) => '\n' + '#'.repeat(+n) + ' ').replace(/<li[^>]*>/gi, '\n- ').replace(/<[^>]+>/g, ' ')) }
}
function decode(s: string) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
}

function tableBlock(rows: string[][], heading: string): Draft | null {
  rows = rows.filter((r) => r.some((c) => c))
  if (rows.length < 2) return null
  const width = Math.max(...rows.map((r) => r.length))
  if (width < 2) return null
  const norm = rows.map((r) => [...r, ...Array(width - r.length).fill('')])
  return { type: 'table', heading, columns: norm[0], rows: norm.slice(1) } as Draft
}

// ---------- glossary ----------
export function glossaryPair(line: string): { en: string; ta: string } | null {
  const l = line.replace(/^\s*[-*•]\s*/, '').trim()
  const m = l.match(/^(.{1,80}?)\s*(?:↔|<->|⇔|=|:|–|—|-)\s*(.{1,120})$/)
  if (!m) return null
  const [a, b] = [m[1].trim(), m[2].trim()]
  if (hasTamil(a) === hasTamil(b)) return null // need one English side and one Tamil side
  const en = hasTamil(a) ? b : a
  const ta = hasTamil(a) ? a : b
  if (!/[A-Za-z]/.test(en) || en.split(/\s+/).length > 10) return null
  return { en, ta }
}

// ---------- questions ----------
const LETTERS = 'abcd'
const TA_LETTERS = 'அஆஇஈ'

export function splitOptions(text: string): { stem: string; options: string[] } | null {
  const marks: { i: number; end: number; idx: number }[] = []
  OPT_RX.lastIndex = 0
  let m: RegExpExecArray | null
  let want = 0
  while ((m = OPT_RX.exec(text))) {
    const letter = (m[1] || m[2] || m[3] || '').toLowerCase()
    const idx = LETTERS.includes(letter) ? LETTERS.indexOf(letter) : TA_LETTERS.indexOf(letter)
    if (idx === want) {
      marks.push({ i: m.index, end: m.index + m[0].length, idx })
      want++
      if (want === 4) break
    }
  }
  if (marks.length < 2) return null
  const stem = text.slice(0, marks[0].i).trim()
  const options = marks.map((mk, k) => text.slice(mk.end, k + 1 < marks.length ? marks[k + 1].i : undefined).trim().replace(/[;,]$/, ''))
  if (!stem || options.some((o) => !o)) return null
  return { stem, options }
}

function answerIndex(token: string): number | undefined {
  const t = token.toLowerCase()
  if (LETTERS.includes(t)) return LETTERS.indexOf(t)
  if (TA_LETTERS.includes(t)) return TA_LETTERS.indexOf(t)
  if (/^[1-4]$/.test(t)) return +t - 1
  return undefined
}

function parseQuestion(lines: string[]): Omit<Question, 'id'> | null {
  let ans: number | undefined
  const body: string[] = []
  for (const l of lines) {
    const a = l.match(ANS_RX)
    if (a) { ans = answerIndex(a[1]); continue }
    body.push(l)
  }
  const joined = body.join('\n')
  const split = splitOptions(joined.replace(/\n/g, ' \n'))
  if (!split) {
    if (/match the following|பொருத்துக/i.test(joined)) {
      return { kind: 'match', q: body[0], lines: body.slice(1).filter(Boolean), source: 'user' }
    }
    return null
  }
  const stem = split.stem.replace(/\s*\n\s*/g, '\n').trim()
  const q: Omit<Question, 'id'> = { kind: 'mcq', q: stem, options: split.options.map((o) => o.replace(/\s+/g, ' ')), source: 'user' }
  if (ans != null && ans < split.options.length) { q.answer = ans; q.answerSource = 'your notes' }
  return q
}

// ---------- concept cards ----------
export function splitCards(text: string, max = 600): string[] {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t ? [t] : []
  const sents = t.split(/(?<=[.!?।])\s+(?=[A-Z\u0B80-\u0BFF“"(])/)
  const out: string[] = []
  let cur = ''
  for (const s of sents) {
    if (cur && cur.length + s.length + 1 > max) { out.push(cur.trim()); cur = '' }
    cur += (cur ? ' ' : '') + s
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

// ---------- main ----------
export function parseImport(input: string, filename = 'notes.md', opts: ParseOptions = {}): ParseResult {
  const ext = (filename.split('.').pop() || 'md').toLowerCase()
  const warnings: string[] = []
  const drafts: Draft[] = []
  const quiz: Omit<Question, 'id'>[] = []
  const prefix = opts.idPrefix || 'imp'
  const cardChars = opts.cardChars || 600

  if (ext === 'json') {
    try {
      const j = JSON.parse(input)
      if (j && j.app === 'tnpsc-master') {
        warnings.push('This is a full app backup — use Settings → Restore backup instead.')
        return { blocks: [], quiz: [], warnings }
      }
      if (Array.isArray(j) && j.length && typeof j[0] === 'object' && !('type' in j[0])) {
        const cols = Object.keys(j[0])
        const tb = tableBlock([cols, ...j.map((o: Record<string, unknown>) => cols.map((c) => String(o[c] ?? '')))], filename.replace(/\.json$/i, ''))
        if (tb) drafts.push(tb)
      } else {
        const blocks = Array.isArray(j) ? j : j.blocks || []
        for (const b of blocks) if (b && b.type) drafts.push(b)
        for (const q of (j.quiz || []) as Question[]) if (q && q.q) quiz.push({ ...q, source: 'user' })
      }
    } catch (e) {
      warnings.push(`JSON could not be read: ${(e as Error).message}`)
    }
    return finish(drafts, quiz, warnings, prefix)
  }

  if (ext === 'csv' || ext === 'tsv') {
    const tb = tableBlock(parseCsv(normalise(input, opts)), filename.replace(/\.(csv|tsv)$/i, ''))
    if (tb) drafts.push(tb)
    else warnings.push('No rows found in the CSV file.')
    return finish(drafts, quiz, warnings, prefix)
  }

  let text = input
  let htmlTabs: string[][][] = []
  if (ext === 'html' || ext === 'htm' || /<table[\s>]/i.test(input)) {
    const h = htmlTables(input)
    htmlTabs = h.tables
    text = h.rest
  }
  text = normalise(text, opts)
  const lines = text.split('\n')

  let heading = ''
  let para: string[] = []
  let gloss: { en: string; ta: string }[] = []
  let timeline: { y: number; label: string; text: string }[] = []

  const flushPara = () => {
    const t = para.join(' ').trim()
    para = []
    if (!t) return
    for (const c of splitCards(t, cardChars)) drafts.push({ type: 'concept', heading: heading || 'Notes', text: c } as Draft)
  }
  const flushGloss = () => {
    if (gloss.length) drafts.push({ type: 'glossary', pairs: gloss } as Draft)
    gloss = []
  }
  const flushTimeline = () => {
    if (timeline.length >= 2) drafts.push({ type: 'timeline', events: [...timeline].sort((a, b) => a.y - b.y) } as Draft)
    else for (const e of timeline) para.push(`${e.label} – ${e.text}`)
    timeline = []
  }
  const flushAll = () => { flushGloss(); flushTimeline(); flushPara() }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.trim()
    if (!line) { flushAll(); continue }
    if (line === '[[TABLE]]') {
      flushAll()
      const tb = tableBlock(htmlTabs.shift() || [], heading)
      if (tb) drafts.push(tb)
      continue
    }
    // heading
    const h = line.match(/^#{1,6}\s+(.+)$/)
    if (h || (/^[A-Z0-9][A-Z0-9 &,'’()/-]{3,60}$/.test(line) && !/^\d/.test(line) && line.split(' ').length <= 8)) {
      flushAll()
      heading = (h ? h[1] : line).replace(/[*_`]/g, '').trim()
      continue
    }
    // markdown table
    if (line.startsWith('|') && i + 1 < lines.length && isMdSep(lines[i + 1])) {
      flushAll()
      const rows = [mdRow(line)]
      i += 2
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(mdRow(lines[i++]))
      i--
      const tb = tableBlock(rows, heading)
      if (tb) drafts.push(tb)
      continue
    }
    // box
    const bx = line.match(BOX_RX)
    if (bx || line.startsWith('>')) {
      flushAll()
      const label = (bx?.[1] || bx?.[2] || '').toLowerCase()
      const kind = /author|நூல்/.test(label) ? 'author' : /remember|important/.test(label) ? 'remember' : 'info'
      const body: string[] = []
      const first = bx ? bx[3] : line.replace(/^>\s?/, '')
      if (first) body.push(first)
      while (i + 1 < lines.length && lines[i + 1].trim() && !BOX_RX.test(lines[i + 1]) && !/^#{1,6}\s/.test(lines[i + 1].trim()) && !(lines[i + 1].trim().startsWith('|'))) {
        body.push(lines[++i].trim().replace(/^>\s?/, ''))
      }
      const title = bx ? (label.startsWith('do you') || label.startsWith('did you') ? 'Do you know?' : label === 'தெரியுமா?' || label === 'தெரியுமா' ? 'தெரியுமா?' : label.startsWith('நூல்') ? 'நூல் வெளி' : label.replace(/^./, (c) => c.toUpperCase())) : 'Note'
      drafts.push({ type: 'box', kind, heading: title, text: body.join(' ').trim() } as Draft)
      continue
    }
    // question
    const qs = line.match(Q_START)
    const looksQ = qs && (i + 1 < lines.length && /^\s*(?:\(?[a-dA-D]\)|[a-dA-D][.)]|\(?[அஆஇஈ]\))\s/.test(lines[i + 1]) || /\s(?:\(?[a-dA-D]\)|\(?[அஆஇஈ]\))\s/.test(line) || /assertion|statement|match the following|பொருத்துக/i.test(line))
    if (qs && looksQ) {
      flushAll()
      const block = [qs[2]]
      while (i + 1 < lines.length && lines[i + 1].trim() && !Q_START.test(lines[i + 1])) block.push(lines[++i].trim())
      // an Answer line may follow a blank line
      if (i + 2 < lines.length && !lines[i + 1].trim() && ANS_RX.test(lines[i + 2])) { block.push(lines[i + 2].trim()); i += 2 }
      const q = parseQuestion(block)
      if (q) quiz.push(q)
      else { warnings.push(`Question ${qs[1]} has no a)–d) options; kept as a note.`); para.push(block.join(' ')) }
      continue
    }
    // glossary
    const gp = glossaryPair(line)
    if (gp) {
      flushTimeline(); flushPara()
      gloss.push(gp)
      continue
    }
    // timeline
    const tl = line.match(YEAR_LINE)
    if (tl) {
      const label = tl[1].trim()
      const ym = label.match(/(\d{1,4})/)
      if (ym) {
        flushGloss(); flushPara()
        const neg = /BCE|BC|B\.C\./i.test(label)
        timeline.push({ y: (neg ? -1 : 1) * +ym[1], label, text: tl[2].trim() })
        continue
      }
    }
    flushGloss(); flushTimeline()
    para.push(line.replace(/^[-*•]\s+/, '• '))
  }
  flushAll()
  if (!drafts.length && !quiz.length) warnings.push('Nothing recognisable was found. Paste plain text, Markdown or CSV.')
  return finish(drafts, quiz, warnings, prefix)
}

function finish(drafts: Draft[], quiz: Omit<Question, 'id'>[], warnings: string[], prefix: string): ParseResult {
  const blocks = drafts.map((d, i) => ({ ...d, id: `${prefix}:b${i}` }) as Block)
  const qs = quiz.map((q, i) => ({ ...q, id: `${prefix}:q${i}` }) as Question)
  return { blocks, quiz: qs, warnings }
}
