import { db, logActivity } from './db'
import { allChapters, answerStatus, loadChapter, loadCatalog } from './data'
import { addToSrs } from './srs'
import { aptitudeQuestions, rng } from './aptitude'
import type { ChapterMeta, ExamLevel, Question, TableBlock, UnitId } from './types'

export interface QItem {
  q: Question
  ch: ChapterMeta
}

export interface PoolFilter {
  units?: UnitId[]
  chapterIds?: string[]
  levels?: ExamLevel[]
  scoredOnly?: boolean // only questions with a known or likely answer
  includeLow?: boolean
}

function shuffle<T>(xs: T[], r: () => number) {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export async function questionPool(f: PoolFilter): Promise<QItem[]> {
  const chapters = (await allChapters()).filter((c) => {
    if (f.chapterIds && !f.chapterIds.includes(c.id)) return false
    if (f.units && !f.units.includes(c.tnpsc)) return false
    if (f.levels && !c.levels.some((l) => f.levels!.includes(l))) return false
    if (!f.includeLow && c.priority === 'low' && !f.chapterIds) return false
    return true
  })
  const out: QItem[] = []
  for (const ch of chapters) {
    if (!ch.user && ch.bookId !== 'seed' && ch.counts.mcq === 0) continue
    const data = await loadChapter(ch)
    for (const q of data.quiz) {
      if (q.hidden || q.kind !== 'mcq' || !q.options || q.options.length < 2) continue
      const st = answerStatus(q)
      if (f.scoredOnly && st === 'open') continue
      out.push({ q, ch })
    }
  }
  return out
}

// Approximate weights for the 75 General Studies questions (Unit 2 needs your own notes).
export const GS_WEIGHTS: Partial<Record<UnitId, number>> = { U1: 12, U2: 5, U3: 7, U4: 8, U5: 11, U6: 9, U7: 8, U8: 9, U9: 6 }

export async function buildMock(opts: { size: number; lang: 'GT' | 'GE'; levels: ExamLevel[]; seed: number }): Promise<QItem[]> {
  const r = rng(opts.seed)
  const cat = await loadCatalog()
  const scale = opts.size / cat.blueprint.total
  const nLang = Math.round(cat.blueprint.lang * scale)
  const nApt = Math.round(cat.blueprint.apt * scale)
  const nGs = opts.size - nLang - nApt
  const out: QItem[] = []
  const prefer = (xs: QItem[]) => {
    // known answers first, then likely ones
    const known = shuffle(xs.filter((x) => ['key', 'gen', 'user'].includes(answerStatus(x.q))), r)
    const likely = shuffle(xs.filter((x) => answerStatus(x.q) === 'likely'), r)
    return [...known, ...likely]
  }
  // language paper
  const lang = prefer(await questionPool({ units: [opts.lang], levels: opts.levels, scoredOnly: true }))
  out.push(...lang.slice(0, nLang))
  // general studies by unit weight
  const totalW = Object.values(GS_WEIGHTS).reduce((s, v) => s + (v || 0), 0)
  let left = nGs
  const gsUnits = Object.keys(GS_WEIGHTS) as UnitId[]
  const spill: QItem[] = []
  for (const u of gsUnits) {
    const want = Math.round(((GS_WEIGHTS[u] || 0) / totalW) * nGs)
    const pool = prefer(await questionPool({ units: [u], levels: opts.levels, scoredOnly: true }))
    const take = pool.slice(0, Math.min(want, left))
    out.push(...take)
    spill.push(...pool.slice(take.length))
    left -= take.length
  }
  if (left > 0) out.push(...shuffle(spill, r).slice(0, left))
  // aptitude: textbook questions + calculated ones
  const aptBook = prefer(await questionPool({ units: ['U10'], levels: opts.levels, scoredOnly: true })).slice(0, Math.floor(nApt / 3))
  out.push(...aptBook)
  const seedCh = (await allChapters()).find((c) => c.id === 'seed-apt')!
  for (const q of aptitudeQuestions(nApt - aptBook.length, opts.seed)) out.push({ q, ch: seedCh })
  return out
}

export async function recordAnswer(item: QItem, chosen: number, correct: boolean | null) {
  const d = await db()
  const prev = await d.get('answers', item.q.id)
  const log = {
    id: item.q.id,
    chapterId: item.ch.id,
    unit: item.ch.tnpsc,
    attempts: (prev?.attempts || 0) + 1,
    correct: (prev?.correct || 0) + (correct ? 1 : 0),
    last: Date.now(),
    lastCorrect: !!correct,
  }
  if (correct !== null) await d.put('answers', log)
  await logActivity()
  if (correct === false && item.q.source !== 'aptitude') await addToSrs('q', item.q.id, item.ch.id)
  if (correct === true && item.q.source !== 'aptitude') {
    // a correct answer to a question already in review counts as a successful review
    const s = await d.get('srs', `q:${item.q.id}`)
    if (s && s.due <= Date.now()) {
      const { schedule } = await import('./srs')
      await d.put('srs', schedule(s, 2))
    }
  }
  return log
}

export async function unitStats() {
  const d = await db()
  const answers = await d.getAll('answers')
  const progress = await d.getAll('progress')
  const chapters = await allChapters()
  const byUnit = new Map<string, { attempts: number; correct: number; done: number; total: number }>()
  for (const c of chapters) {
    if (c.priority === 'low') continue
    const u = byUnit.get(c.tnpsc) || { attempts: 0, correct: 0, done: 0, total: 0 }
    u.total += 1
    byUnit.set(c.tnpsc, u)
  }
  const chUnit = new Map(chapters.map((c) => [c.id, c.tnpsc]))
  for (const p of progress) {
    const u = byUnit.get(chUnit.get(p.chapterId) || '')
    if (u && p.done) u.done += 1
  }
  for (const a of answers) {
    const u = byUnit.get(a.unit)
    if (u) {
      u.attempts += 1
      u.correct += a.lastCorrect ? 1 : 0
    }
  }
  return byUnit
}

// ---------- "Quiz me from this table" ----------
export interface TableQuiz {
  colA: number
  colB: number
  pairs: { a: string; b: string }[]
}

export function tableQuiz(t: TableBlock, seed: number, n = 5, colA?: number, colB?: number): TableQuiz | null {
  const r = rng(seed)
  const cols = t.columns.length
  const usable = (i: number) => {
    const vals = t.rows.map((row) => (row[i] || '').trim()).filter(Boolean)
    return vals.length >= 3 && new Set(vals).size >= Math.min(vals.length, 3) && vals.every((v) => v.length <= 120)
  }
  const ok = [...Array(cols).keys()].filter(usable)
  if (ok.length < 2) return null
  const a = colA != null && ok.includes(colA) ? colA : ok[0]
  const b = colB != null && ok.includes(colB) && colB !== a ? colB : ok.find((x) => x !== a)!
  const rows = shuffle(
    t.rows.filter((row) => (row[a] || '').trim() && (row[b] || '').trim()),
    r,
  )
  const seen = new Set<string>()
  const pairs: { a: string; b: string }[] = []
  for (const row of rows) {
    const k = row[a].trim() + '|' + row[b].trim()
    if (seen.has(row[a].trim()) || seen.has(k)) continue
    seen.add(row[a].trim())
    pairs.push({ a: row[a].trim(), b: row[b].trim() })
    if (pairs.length >= n) break
  }
  return pairs.length >= 2 ? { colA: a, colB: b, pairs } : null
}

export { shuffle }
