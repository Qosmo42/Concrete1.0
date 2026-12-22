// All personal data lives in this browser's IndexedDB. Nothing is sent anywhere.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { AnswerLog, Bookmark, BookShard, Edit, Progress, Settings, SrsItem, UserChapter } from './types'

interface TnpscDB extends DBSchema {
  shards: { key: string; value: BookShard }
  user: { key: string; value: UserChapter } // chapters you imported
  progress: { key: string; value: Progress }
  answers: { key: string; value: AnswerLog }
  srs: { key: string; value: SrsItem; indexes: { due: number } }
  bookmarks: { key: string; value: Bookmark }
  edits: { key: string; value: Edit }
  kv: { key: string; value: unknown }
}

let dbp: Promise<IDBPDatabase<TnpscDB>> | null = null

export function db() {
  if (!dbp) {
    dbp = openDB<TnpscDB>('tnpsc-master', 1, {
      upgrade(d) {
        d.createObjectStore('shards')
        d.createObjectStore('user')
        d.createObjectStore('progress', { keyPath: 'chapterId' })
        d.createObjectStore('answers', { keyPath: 'id' })
        const s = d.createObjectStore('srs', { keyPath: 'id' })
        s.createIndex('due', 'due')
        d.createObjectStore('bookmarks', { keyPath: 'id' })
        d.createObjectStore('edits', { keyPath: 'id' })
        d.createObjectStore('kv')
      },
    })
  }
  return dbp
}

export const DEFAULT_SETTINGS: Settings = {
  uiLang: 'both',
  langPaper: 'GT',
  levels: ['G1', 'G2', 'G4'],
  dark: false,
  theme: 'system',
  name: '',
  simple: true,
  dailyGoal: 30,
  showLow: false,
}

export async function getSettings(): Promise<Settings> {
  const s = (await (await db()).get('kv', 'settings')) as Partial<Settings> | undefined
  return { ...DEFAULT_SETTINGS, ...(s || {}) }
}
export async function saveSettings(s: Settings) {
  await (await db()).put('kv', s, 'settings')
}

export async function kvGet<T>(k: string): Promise<T | undefined> {
  return (await (await db()).get('kv', k)) as T | undefined
}
export async function kvSet(k: string, v: unknown) {
  await (await db()).put('kv', v, k)
}

// ---------- backup / restore ----------
const PERSONAL_STORES = ['user', 'progress', 'answers', 'srs', 'bookmarks', 'edits', 'kv'] as const

export async function exportAll() {
  const d = await db()
  const out: Record<string, unknown> = { app: 'tnpsc-master', format: 1, exported: new Date().toISOString() }
  for (const s of PERSONAL_STORES) {
    if (s === 'user' || s === 'kv') {
      const keys = await d.getAllKeys(s)
      const vals = await d.getAll(s)
      out[s] = keys.map((k, i) => [k, vals[i]])
    } else {
      out[s] = await d.getAll(s)
    }
  }
  return out
}

export async function importAll(data: Record<string, unknown>, mode: 'merge' | 'replace') {
  if (data.app !== 'tnpsc-master') throw new Error('This file is not a TNPSC Master backup.')
  const d = await db()
  for (const s of PERSONAL_STORES) {
    const rows = data[s] as unknown[] | undefined
    if (!rows) continue
    const tx = d.transaction(s, 'readwrite')
    if (mode === 'replace') await tx.store.clear()
    if (s === 'user' || s === 'kv') {
      for (const [k, v] of rows as [string, unknown][]) await (tx.store as any).put(v, k)
    } else {
      for (const v of rows) await (tx.store as any).put(v)
    }
    await tx.done
  }
}

export async function resetProgress(which: { progress?: boolean; answers?: boolean; srs?: boolean; bookmarks?: boolean; edits?: boolean; user?: boolean }) {
  const d = await db()
  for (const [k, on] of Object.entries(which)) if (on) await d.clear(k as any)
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.()
    return e ? { used: e.usage || 0, quota: e.quota || 0 } : null
  } catch {
    return null
  }
}

// ---------- daily activity (for streak and today's goal) ----------
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export async function logActivity(n = 1) {
  const d = await db()
  const a = ((await d.get('kv', 'activity')) as Record<string, number> | undefined) || {}
  const k = dayKey()
  a[k] = (a[k] || 0) + n
  await d.put('kv', a, 'activity')
}
export async function activity(): Promise<{ today: number; streak: number; week: number[] }> {
  const a = ((await (await db()).get('kv', 'activity')) as Record<string, number> | undefined) || {}
  const today = a[dayKey()] || 0
  let streak = 0
  const d = new Date()
  if (!a[dayKey(d)]) d.setDate(d.getDate() - 1) // today not started yet: count up to yesterday
  while (a[dayKey(d)]) {
    streak++
    d.setDate(d.getDate() - 1)
  }
  const week: number[] = []
  const w = new Date()
  for (let i = 6; i >= 0; i--) {
    const x = new Date(w)
    x.setDate(w.getDate() - i)
    week.push(a[dayKey(x)] || 0)
  }
  return { today, streak, week }
}
