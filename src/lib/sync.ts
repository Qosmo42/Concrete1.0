import type { SupabaseClient } from '@supabase/supabase-js'
import type { Table } from 'dexie'
import { db } from './db'
import { getClient } from './supabase'
import type { Item, Prep, SavedList, TimeEntry } from './types'

type Row = Record<string, unknown>
const iso = (ms?: number) => (ms ? new Date(ms).toISOString() : null)
const ms = (s: unknown) => (s ? Date.parse(String(s)) : undefined)
const hm = (s: unknown) => (s ? String(s).slice(0, 5) : undefined)
const nul = <T,>(v: T | undefined) => (v === undefined ? null : v)

// ---------- pure mapping (unit-tested) ----------
export const entryToRemote = (e: TimeEntry, uid: string): Row => ({
  id: e.id, user_id: uid, work_date: e.date, chantier: e.chantier,
  green_arrival: nul(e.greenArrival), green_departure: nul(e.greenDeparture), chantier_arrival: nul(e.chantierArrival),
  chantier_departure: nul(e.chantierDeparture), end_of_day: nul(e.endOfDay), break_min: e.breakMin, notes: e.notes,
  created_at: iso(e.createdAt), updated_at: iso(e.updatedAt), deleted_at: iso(e.deletedAt),
})
export const entryFromRemote = (r: Row): TimeEntry => ({
  id: String(r.id), date: String(r.work_date), chantier: String(r.chantier ?? ''), greenArrival: hm(r.green_arrival), greenDeparture: hm(r.green_departure),
  chantierArrival: hm(r.chantier_arrival), chantierDeparture: hm(r.chantier_departure), endOfDay: hm(r.end_of_day),
  breakMin: Number(r.break_min ?? 0), notes: String(r.notes ?? ''), createdAt: ms(r.created_at) ?? 0, updatedAt: ms(r.updated_at) ?? 0, deletedAt: ms(r.deleted_at),
})
export const itemToRemote = (i: Item, uid: string): Row => ({
  id: i.id, user_id: uid, kind: i.kind, for_date: i.forDate, name: i.name, quantity: nul(i.qty), quantity_unit: nul(i.qty ? i.unit : undefined),
  prepared: i.prepared, remind_at: iso(i.remindAt), created_at: iso(i.createdAt), updated_at: iso(i.updatedAt), deleted_at: iso(i.deletedAt),
})
export const itemFromRemote = (r: Row): Item => ({
  id: String(r.id), kind: r.kind as Item['kind'], forDate: String(r.for_date), name: String(r.name), qty: r.quantity == null ? undefined : Number(r.quantity),
  unit: (r.quantity_unit ?? undefined) as Item['unit'], prepared: Boolean(r.prepared), remindAt: ms(r.remind_at), createdAt: ms(r.created_at) ?? 0, updatedAt: ms(r.updated_at) ?? 0, deletedAt: ms(r.deleted_at),
})
export const prepToRemote = (p: Prep, uid: string): Row => ({ user_id: uid, for_date: p.forDate, chantier: p.chantier, notes: p.notes, updated_at: iso(p.updatedAt) })
export const prepFromRemote = (r: Row): Prep => ({ forDate: String(r.for_date), chantier: String(r.chantier ?? ''), notes: String(r.notes ?? ''), updatedAt: ms(r.updated_at) ?? 0 })
export const listToRemote = (l: SavedList, uid: string): Row => ({ id: l.id, user_id: uid, kind: l.kind, name: l.name, items: l.items, updated_at: iso(l.updatedAt), deleted_at: iso(l.deletedAt) })
export const listFromRemote = (r: Row): SavedList => ({ id: String(r.id), kind: r.kind as SavedList['kind'], name: String(r.name), items: (r.items as SavedList['items']) ?? [], updatedAt: ms(r.updated_at) ?? 0, deletedAt: ms(r.deleted_at) })

/** Last-writer-wins: apply a remote row only if the local copy is missing or older. */
export const shouldApply = (localUpdatedAt: number | undefined, remoteUpdatedAt: number) => localUpdatedAt === undefined || remoteUpdatedAt > localUpdatedAt

// ---------- engine ----------
interface Spec { name: string; remote: string; table: () => Table<any, any>; conflict: string; keyOf: (l: any) => string; toRemote: (l: any, uid: string) => Row; fromRemote: (r: Row) => any; before?: (c: SupabaseClient, uid: string, rows: any[]) => Promise<void> }
export const SPECS: Spec[] = [
  { name: 'entries', remote: 'time_entries', table: () => db.entries, conflict: 'id', keyOf: l => l.id, toRemote: entryToRemote, fromRemote: entryFromRemote },
  { name: 'preps', remote: 'preps', table: () => db.preps, conflict: 'user_id,for_date', keyOf: l => l.forDate, toRemote: prepToRemote, fromRemote: prepFromRemote },
  { name: 'items', remote: 'prep_items', table: () => db.items, conflict: 'id', keyOf: l => l.id, toRemote: itemToRemote, fromRemote: itemFromRemote,
    // every item belongs to a prep (FK user_id,for_date): create missing parent rows without overwriting existing ones
    before: async (c, uid, rows) => {
      const dates = [...new Set(rows.map((i: Item) => i.forDate))]
      if (!dates.length) return
      const { error } = await c.from('preps').upsert(dates.map(d => ({ user_id: uid, for_date: d })), { onConflict: 'user_id,for_date', ignoreDuplicates: true })
      if (error) throw error
    } },
  { name: 'lists', remote: 'saved_lists', table: () => db.lists, conflict: 'id', keyOf: l => l.id, toRemote: listToRemote, fromRemote: listFromRemote },
]
export const registerSpec = (s: Spec) => { if (!SPECS.some(x => x.name === s.name)) SPECS.push(s) }

const num = (k: string) => Number(localStorage.getItem(k) || 0)
const PAGE = 500
let running: Promise<SyncResult> | null = null
export type SyncResult = { ok: true; at: number } | { ok: false; error: string }

async function syncSpec(c: SupabaseClient, uid: string, s: Spec) {
  // 1) pull (server time column `synced_at` avoids missing rows written by an offline device later)
  const lastPull = localStorage.getItem(`ep.pull.${s.name}`) || '1970-01-01T00:00:00Z'
  let maxSeen = lastPull
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await c.from(s.remote).select('*').gte('synced_at', lastPull).order('synced_at').order(s.conflict.split(',').pop()!).range(from, from + PAGE - 1)
    if (error) throw error
    for (const r of data ?? []) {
      const incoming = s.fromRemote(r), cur = await s.table().get(s.keyOf(incoming))
      if (shouldApply(cur?.updatedAt, incoming.updatedAt)) await s.table().put(incoming)
      const sa = String(r.synced_at); if (sa > maxSeen) maxSeen = sa
    }
    if (!data || data.length < PAGE) break
  }
  localStorage.setItem(`ep.pull.${s.name}`, maxSeen)
  // 2) push local changes. upsert by key => re-sending never creates duplicates
  const since = num(`ep.push.${s.name}`)
  const dirty = (await s.table().where('updatedAt').above(since).toArray()) as { updatedAt: number }[]
  if (dirty.length) {
    await s.before?.(c, uid, dirty)
    for (let i = 0; i < dirty.length; i += 200) {
      const { error } = await c.from(s.remote).upsert(dirty.slice(i, i + 200).map(l => s.toRemote(l, uid)), { onConflict: s.conflict })
      if (error) throw error
    }
    localStorage.setItem(`ep.push.${s.name}`, String(Math.max(...dirty.map(d => d.updatedAt))))
  }
}

export function syncAll(): Promise<SyncResult> {
  if (running) return running
  running = (async (): Promise<SyncResult> => {
    try {
      const c = await getClient(); if (!c) return { ok: false, error: 'not-configured' }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'offline' }
      const { data } = await c.auth.getSession(); const uid = data.session?.user.id
      if (!uid) return { ok: false, error: 'not-signed-in' }
      for (const s of SPECS) await syncSpec(c, uid, s)
      const at = Date.now(); localStorage.setItem('ep.lastSync', String(at)); window.dispatchEvent(new Event('ep-synced'))
      return { ok: true, at }
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) } }
    finally { running = null }
  })()
  return running
}

/** Sync on start, on reconnect, on focus, every 60 s and 3 s after any local change. */
export function startAutoSync() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const later = (d = 3000) => { clearTimeout(timer); timer = setTimeout(() => { void syncAll() }, d) }
  const tables = [db.entries, db.items, db.preps, db.lists] as Table<any, any>[]
  const hooks = tables.map(t => { const f = () => later(); t.hook('creating', f); t.hook('updating', f); return [t, f] as const })
  const onOnline = () => later(500), onVis = () => document.visibilityState === 'visible' && later(500)
  window.addEventListener('online', onOnline); document.addEventListener('visibilitychange', onVis)
  const iv = setInterval(() => { void syncAll() }, 60000); later(1000)
  return () => {
    clearTimeout(timer); clearInterval(iv); window.removeEventListener('online', onOnline); document.removeEventListener('visibilitychange', onVis)
    hooks.forEach(([t, f]) => { t.hook('creating').unsubscribe(f); t.hook('updating').unsubscribe(f) })
  }
}
