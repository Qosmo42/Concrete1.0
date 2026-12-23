import { db, uuid } from './db'
import type { Item, ItemKind, ListItem, Prep, Unit } from './types'

export const liveItems = (l: Item[]) => l.filter(i => !i.deletedAt)
let lastStamp = 0
/** strictly increasing creation stamp so list order is stable even within the same millisecond */
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1))
const norm = (s: string) => s.trim().toLowerCase()

export async function itemsFor(kind: ItemKind | null, forDate: string): Promise<Item[]> {
  const all = liveItems(await db.items.where('forDate').equals(forDate).toArray())
  return all.filter(i => !kind || i.kind === kind).sort((a, b) => a.createdAt - b.createdAt)
}

/** Validates the quantity rule: optional, whole positive number, only pieces or packages. */
export function parseQty(qty: string | number | undefined, unit: string | undefined): { qty?: number; unit?: Unit } | 'invalid' {
  if (qty === undefined || qty === '' ) return {}
  const n = typeof qty === 'number' ? qty : Number(qty)
  if (!Number.isInteger(n) || n < 1) return 'invalid'
  if (unit !== 'pcs' && unit !== 'package') return 'invalid'
  return { qty: n, unit }
}

export async function addItem(kind: ItemKind, forDate: string, name: string, qty?: number, unit?: Unit, remindAt?: number): Promise<'ok' | 'empty' | 'exists'> {
  const n = name.trim()
  if (!n) return 'empty'
  if ((await itemsFor(kind, forDate)).some(i => norm(i.name) === norm(n))) return 'exists'
  const now = stamp()
  await db.items.add({ id: uuid(), kind, forDate, name: n, qty, unit: qty ? unit : undefined, prepared: false, remindAt, createdAt: now, updatedAt: now })
  return 'ok'
}
export const updateItem = (id: string, patch: Partial<Pick<Item, 'name' | 'qty' | 'unit' | 'remindAt'>>) =>
  db.items.update(id, { ...patch, updatedAt: Date.now() })
/** Checking never deletes: it only flips `prepared`, so the item stays saved and can be unchecked. */
export const setPrepared = (id: string, prepared: boolean) => db.items.update(id, { prepared, updatedAt: Date.now() })
export const removeItem = (id: string) => db.items.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

export async function duplicateItem(id: string) {
  const it = await db.items.get(id); if (!it) return
  const now = stamp()
  await db.items.add({ ...it, id: uuid(), name: `${it.name} (2)`, prepared: false, remindAt: undefined, createdAt: now, updatedAt: now, deletedAt: undefined })
}

async function addMany(kind: ItemKind, forDate: string, list: ListItem[]) {
  const existing = new Set((await itemsFor(kind, forDate)).map(i => norm(i.name)))
  let n = 0; const now = Date.now()
  for (const li of list) {
    if (existing.has(norm(li.name))) continue
    existing.add(norm(li.name))
    await db.items.add({ id: uuid(), kind, forDate, name: li.name, qty: li.qty, unit: li.unit, prepared: false, createdAt: stamp(), updatedAt: now })
    n++
  }
  return n
}

/** Copies the most recent earlier day that has items (of `kind`, or any kind when null). All copies start unprepared. */
export async function copyPrevious(kind: ItemKind | null, toDate: string): Promise<number> {
  const prev = liveItems(await db.items.where('forDate').below(toDate).toArray()).filter(i => !kind || i.kind === kind)
  if (!prev.length) return 0
  const last = prev.map(i => i.forDate).sort().pop()!
  let n = 0
  for (const k of (kind ? [kind] : ['material', 'tool', 'doc']) as ItemKind[]) {
    n += await addMany(k, toDate, prev.filter(i => i.forDate === last && i.kind === k).sort((a, b) => a.createdAt - b.createdAt)
      .map(i => ({ name: i.name, qty: i.qty, unit: i.unit })))
  }
  if (!kind) {
    const p = await db.preps.get(last); const cur = await db.preps.get(toDate)
    if (p?.chantier && !cur?.chantier) await savePrep(toDate, { chantier: p.chantier })
  }
  return n
}

export const lists = async (kind: ItemKind) =>
  (await db.lists.where('kind').equals(kind).toArray()).filter(l => !l.deletedAt).sort((a, b) => a.name.localeCompare(b.name))

export async function saveListFrom(kind: ItemKind, forDate: string, name: string): Promise<boolean> {
  const items = await itemsFor(kind, forDate)
  if (!name.trim() || !items.length) return false
  const existing = (await lists(kind)).find(l => norm(l.name) === norm(name))
  await db.lists.put({ id: existing?.id ?? uuid(), kind, name: name.trim(), updatedAt: Date.now(),
    items: items.map(i => ({ name: i.name, qty: i.qty, unit: i.unit })) })
  return true
}
export async function loadList(id: string, toDate: string): Promise<number> {
  const l = await db.lists.get(id); if (!l) return 0
  return addMany(l.kind, toDate, l.items)
}
export const deleteList = (id: string) => db.lists.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

export async function savePrep(forDate: string, patch: Partial<Pick<Prep, 'chantier' | 'notes'>>) {
  const cur = await db.preps.get(forDate)
  await db.preps.put({ forDate, chantier: '', notes: '', ...cur, ...patch, updatedAt: Date.now() })
}
export const progressOf = (items: Item[]) => ({ done: items.filter(i => i.prepared).length, total: items.length })
