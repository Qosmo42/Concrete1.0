// Spaced repetition (SM-2 style). Grades: 0 again, 1 hard, 2 good, 3 easy.
import { db, logActivity } from './db'
import type { SrsItem } from './types'

const DAY = 86_400_000

export function schedule(it: SrsItem, grade: 0 | 1 | 2 | 3, now = Date.now()): SrsItem {
  const n = { ...it }
  if (grade === 0) {
    n.lapses += 1
    n.reps = 0
    n.interval = 0
    n.ease = Math.max(1.3, n.ease - 0.2)
    n.due = now + 10 * 60_000 // see it again in 10 minutes
    return n
  }
  n.reps += 1
  if (n.reps === 1) n.interval = grade === 3 ? 3 : 1
  else if (n.reps === 2) n.interval = grade === 1 ? 3 : 6
  else n.interval = Math.round(n.interval * (grade === 1 ? 1.2 : grade === 3 ? n.ease * 1.3 : n.ease))
  n.ease = Math.max(1.3, n.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0))
  n.due = now + n.interval * DAY
  return n
}

export async function addToSrs(kind: SrsItem['kind'], ref: string, chapterId: string, dueNow = true) {
  const d = await db()
  const id = `${kind}:${ref}`
  const prev = await d.get('srs', id)
  if (prev) {
    if (dueNow && prev.due > Date.now()) await d.put('srs', { ...prev, due: Date.now() })
    return
  }
  await d.put('srs', {
    id, kind, ref, chapterId, ease: 2.5, interval: 0, reps: 0, lapses: 0,
    due: dueNow ? Date.now() : Date.now() + DAY, added: Date.now(),
  })
}

export async function removeFromSrs(kind: SrsItem['kind'], ref: string) {
  await (await db()).delete('srs', `${kind}:${ref}`)
}

export async function dueItems(limit = 200): Promise<SrsItem[]> {
  const d = await db()
  const range = IDBKeyRange.upperBound(Date.now())
  const all = await d.getAllFromIndex('srs', 'due', range)
  return all.slice(0, limit)
}

export async function gradeItem(it: SrsItem, grade: 0 | 1 | 2 | 3) {
  await (await db()).put('srs', schedule(it, grade))
  await logActivity()
}

export async function srsCounts() {
  const d = await db()
  const all = await d.getAll('srs')
  const now = Date.now()
  return { total: all.length, due: all.filter((x) => x.due <= now).length }
}
