import { db } from './db'
import type { AnswerStatus, Block, BookShard, Catalog, ChapterData, ChapterMeta, Edit, Question, UserChapter } from './types'
import { SEED_CHAPTERS } from '../seed/starter'

const base = import.meta.env.BASE_URL

let catalogP: Promise<Catalog> | null = null

export function loadCatalog(): Promise<Catalog> {
  if (!catalogP) {
    catalogP = (async () => {
      const r = await fetch(`${base}data/catalog.json`)
      if (!r.ok) throw new Error('Could not load the library catalog')
      return (await r.json()) as Catalog
    })()
  }
  return catalogP
}

/** All chapters: textbooks + built-in seed chapters + chapters you imported. */
export async function allChapters(): Promise<ChapterMeta[]> {
  const cat = await loadCatalog()
  const user = await userChapters()
  return [...SEED_CHAPTERS.map((c) => c.meta), ...cat.chapters, ...user.map((u) => u.meta)]
}

export async function userChapters(): Promise<UserChapter[]> {
  return (await db()).getAll('user')
}

const shardMem = new Map<string, Promise<BookShard>>()

export function loadShard(bookId: string): Promise<BookShard> {
  if (!shardMem.has(bookId)) {
    shardMem.set(
      bookId,
      (async () => {
        const d = await db()
        const cached = await d.get('shards', bookId)
        if (cached) return cached
        const r = await fetch(`${base}data/books/${bookId}.json`)
        if (!r.ok) throw new Error(`Could not load ${bookId}`)
        const s = (await r.json()) as BookShard
        try {
          await d.put('shards', s, bookId)
        } catch {
          /* storage full: keep in memory only */
        }
        return s
      })().catch((e) => {
        shardMem.delete(bookId)
        throw e
      }),
    )
  }
  return shardMem.get(bookId)!
}

export async function isShardCached(bookId: string) {
  return !!(await (await db()).getKey('shards', bookId))
}

export async function cachedBookIds(): Promise<string[]> {
  return (await (await db()).getAllKeys('shards')) as string[]
}

let editsCache: Map<string, Edit> | null = null
export async function edits(): Promise<Map<string, Edit>> {
  if (!editsCache) {
    const all = await (await db()).getAll('edits')
    editsCache = new Map(all.map((e) => [e.id, e]))
  }
  return editsCache
}
export async function saveEdit(id: string, patch: Record<string, unknown>) {
  const m = await edits()
  const prev = m.get(id)
  const e: Edit = { id, patch: { ...(prev?.patch || {}), ...patch }, at: Date.now() }
  m.set(id, e)
  await (await db()).put('edits', e)
}
export async function clearEdit(id: string) {
  const m = await edits()
  m.delete(id)
  await (await db()).delete('edits', id)
}
export function invalidateEdits() {
  editsCache = null
}

function applyEdits<T extends { id: string }>(items: T[], m: Map<string, Edit>): T[] {
  return items.map((it) => (m.has(it.id) ? ({ ...it, ...(m.get(it.id)!.patch as Partial<T>) } as T) : it))
}

/** Chapter content with your edits applied (hidden items are kept but flagged). */
export async function loadChapter(meta: ChapterMeta): Promise<ChapterData> {
  let data: ChapterData | undefined
  const seed = SEED_CHAPTERS.find((c) => c.meta.id === meta.id)
  if (seed) data = seed.data
  else if (meta.user) data = (await (await db()).get('user', meta.id))?.data
  else data = (await loadShard(meta.bookId)).chapters[meta.id]
  if (!data) return { blocks: [], quiz: [] }
  const m = await edits()
  return { blocks: applyEdits<Block>(data.blocks, m), quiz: applyEdits<Question>(data.quiz, m) }
}

export function answerStatus(q: Question): AnswerStatus {
  if (q.answer != null) {
    if (q.answerSource === 'you') return 'user'
    if (q.source === 'generated' || q.source === 'aptitude') return 'gen'
    return 'key'
  }
  if (q.suggested != null) return 'likely'
  return 'open'
}

export const STATUS_LABEL: Record<AnswerStatus, string> = {
  key: 'Textbook answer key',
  gen: 'Answer taken from the lesson text',
  user: 'Answer you set',
  likely: 'Likely answer (from lesson text) — please confirm',
  open: 'No answer key in the textbook',
}

export function correctIndex(q: Question): number | null {
  if (q.answer != null) return q.answer
  if (q.suggested != null) return q.suggested
  return null
}

export function chapterLabel(c: ChapterMeta) {
  const t = c.term ? ` · Term ${c.term}` : ''
  if (c.bookId === 'seed') return 'Starter set'
  if (c.user) return `Your notes${c.class ? ` · Class ${c.class}` : ''}`
  return `Class ${c.class}${t} · ${c.subject}`
}
