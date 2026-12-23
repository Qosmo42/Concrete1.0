import { useEffect, useSyncExternalStore } from 'react'
import { DEMO_MODE, supabase } from './supabase'
import type { TableName, Tables } from './types'
import { demoSeed } from './demoSeed'

type Row<T extends TableName> = Tables[T]
type Store = { rows: unknown[]; loaded: boolean; error: string | null }

const stores = new Map<TableName, Store>()
const listeners = new Map<TableName, Set<() => void>>()
const EMPTY: Store = { rows: [], loaded: false, error: null }

let currentActor = 'sistema'
export const setActor = (id: string) => {
  currentActor = id
}

function emit(t: TableName) {
  listeners.get(t)?.forEach((l) => l())
}
function setStore(t: TableName, s: Partial<Store>) {
  stores.set(t, { ...(stores.get(t) ?? EMPTY), ...s })
  emit(t)
}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)

/* ---------------- modo demonstração (localStorage) ---------------- */
const LS = (t: TableName) => `3sure:${t}`
function lsRead(t: TableName): unknown[] {
  const raw = localStorage.getItem(LS(t))
  if (raw == null) {
    const seed = demoSeed(t)
    localStorage.setItem(LS(t), JSON.stringify(seed))
    return seed
  }
  try {
    return JSON.parse(raw)
  } catch {
    return []
  }
}
const lsWrite = (t: TableName, rows: unknown[]) => localStorage.setItem(LS(t), JSON.stringify(rows))

if (DEMO_MODE && typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    const t = e.key?.replace('3sure:', '') as TableName | undefined
    if (t && stores.has(t)) setStore(t, { rows: lsRead(t) })
  })
}

/* ---------------- carregamento ---------------- */
const inflight = new Map<TableName, Promise<void>>()
export function load(t: TableName): Promise<void> {
  if (inflight.has(t)) return inflight.get(t)!
  const p = (async () => {
    if (DEMO_MODE) {
      setStore(t, { rows: lsRead(t), loaded: true })
      return
    }
    const { data, error } = await supabase!.from(t).select('*').order('created_at', { ascending: false })
    if (error) setStore(t, { error: error.message, loaded: true })
    else setStore(t, { rows: data ?? [], loaded: true, error: null })
  })().finally(() => inflight.delete(t))
  inflight.set(t, p)
  return p
}

let channelStarted = false
function startRealtime() {
  if (DEMO_MODE || channelStarted) return
  channelStarted = true
  supabase!
    .channel('3sure-admin')
    .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
      const t = payload.table as TableName
      if (stores.has(t)) load(t)
    })
    .subscribe()
}

export function resetStores() {
  stores.clear()
  listeners.forEach((_, t) => emit(t))
}

/* ---------------- hook ---------------- */
export function useTable<T extends TableName>(t: T) {
  const snap = useSyncExternalStore(
    (cb) => {
      if (!listeners.has(t)) listeners.set(t, new Set())
      listeners.get(t)!.add(cb)
      return () => listeners.get(t)!.delete(cb)
    },
    () => stores.get(t) ?? EMPTY,
  )
  useEffect(() => {
    if (!stores.get(t)?.loaded) load(t)
    startRealtime()
  }, [t])
  return { rows: snap.rows as Row<T>[], loaded: snap.loaded, error: snap.error }
}

/* ---------------- mutações ---------------- */
const LABEL_FIELD: Partial<Record<TableName, string>> = {
  clients: 'name',
  nfc_sales: 'customer_name',
  ideas: 'title',
  tasks: 'title',
  finance_entries: 'description',
  investments: 'title',
  leads: 'business',
  sites: 'name',
}

async function logActivity(entity: TableName, action: string, row: Record<string, unknown>) {
  const f = LABEL_FIELD[entity]
  if (!f) return
  const label = String(row[f] ?? '')
  await insertRaw('activity', { actor: currentActor, action, entity, label })
}

async function insertRaw<T extends TableName>(t: T, values: Partial<Row<T>>): Promise<Row<T>> {
  const row = { id: uid(), created_at: new Date().toISOString(), created_by: currentActor, ...values } as Row<T>
  if (DEMO_MODE) {
    const rows = [row, ...lsRead(t)]
    lsWrite(t, rows)
    setStore(t, { rows, loaded: true })
    return row
  }
  const { id: _id, ...rest } = row as Record<string, unknown>
  void _id
  const { data, error } = await supabase!.from(t).insert(rest).select().single()
  if (error) throw new Error(error.message)
  setStore(t, { rows: [data, ...(stores.get(t)?.rows ?? [])] })
  return data as Row<T>
}

export async function insert<T extends TableName>(t: T, values: Partial<Row<T>>) {
  const row = await insertRaw(t, values)
  logActivity(t, 'criou', row as Record<string, unknown>).catch(() => {})
  return row
}

export async function update<T extends TableName>(t: T, id: string, patch: Partial<Row<T>>, action = 'atualizou') {
  const apply = (rows: unknown[]) => rows.map((r) => ((r as { id: string }).id === id ? { ...(r as object), ...patch } : r))
  let updated: Record<string, unknown> | undefined
  if (DEMO_MODE) {
    const rows = apply(lsRead(t))
    lsWrite(t, rows)
    setStore(t, { rows })
    updated = rows.find((r) => (r as { id: string }).id === id) as Record<string, unknown>
  } else {
    setStore(t, { rows: apply(stores.get(t)?.rows ?? []) })
    const { data, error } = await supabase!.from(t).update(patch as never).eq('id', id).select().single()
    if (error) {
      load(t)
      throw new Error(error.message)
    }
    updated = data
  }
  if (updated && action) logActivity(t, action, updated).catch(() => {})
}

export async function remove<T extends TableName>(t: T, id: string) {
  const before = (stores.get(t)?.rows ?? []).find((r) => (r as { id: string }).id === id) as Record<string, unknown> | undefined
  if (DEMO_MODE) {
    const rows = lsRead(t).filter((r) => (r as { id: string }).id !== id)
    lsWrite(t, rows)
    setStore(t, { rows })
  } else {
    setStore(t, { rows: (stores.get(t)?.rows ?? []).filter((r) => (r as { id: string }).id !== id) })
    const { error } = await supabase!.from(t).delete().eq('id', id)
    if (error) {
      load(t)
      throw new Error(error.message)
    }
  }
  if (before) logActivity(t, 'excluiu', before).catch(() => {})
}

/** Exporta todas as tabelas como JSON (backup). */
export async function exportAll() {
  const names: TableName[] = ['clients', 'nfc_sales', 'ideas', 'tasks', 'finance_entries', 'investments', 'leads', 'sites', 'settings']
  await Promise.all(names.map((n) => load(n)))
  const out: Record<string, unknown[]> = {}
  names.forEach((n) => (out[n] = stores.get(n)?.rows ?? []))
  return out
}
