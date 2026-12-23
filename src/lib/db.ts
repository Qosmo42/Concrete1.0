import Dexie, { type Table } from 'dexie'
import type { TimeEntry, Item, Prep, SavedList } from './types'
import { fmtDate, fmtTime } from './time'

class AppDB extends Dexie {
  entries!: Table<TimeEntry, string>
  items!: Table<Item, string>
  preps!: Table<Prep, string>
  lists!: Table<SavedList, string>
  constructor() {
    super('electrician-pro')
    this.version(1).stores({ entries: 'id, date, updatedAt' })
    this.version(2).stores({
      entries: 'id, date, updatedAt',
      items: 'id, kind, forDate, updatedAt',
      preps: 'forDate, updatedAt',
      lists: 'id, kind, updatedAt',
    })
    this.version(3).stores({
      entries: 'id, date, updatedAt',
      items: 'id, kind, forDate, updatedAt',
      preps: 'forDate, updatedAt',
      lists: 'id, kind, updatedAt',
      tech: 'id, manufacturer, model, updatedAt',
    })
    this.version(4).stores({
      entries: 'id, date, updatedAt',
      items: 'id, kind, forDate, updatedAt',
      preps: 'forDate, updatedAt',
      lists: 'id, kind, updatedAt',
      tech: null, // technical calculator removed
    })
  }
}
export const db = new AppDB()

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export const live = (list: TimeEntry[]) => list.filter(e => !e.deletedAt)
export const entriesBetween = async (from: string, to: string) =>
  live(await db.entries.where('date').between(from, to, true, true).toArray())
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)

export async function saveEntry(e: Partial<TimeEntry> & { date: string }): Promise<TimeEntry> {
  const now = Date.now()
  const full: TimeEntry = {
    id: e.id ?? uuid(), chantier: '', breakMin: 0, notes: '', createdAt: now, ...e, updatedAt: now,
  } as TimeEntry
  await db.entries.put(full)
  return full
}
export const deleteEntry = (id: string) => db.entries.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

/** Most recent chantier names (for quick selection) */
export async function recentChantiers(limit = 12): Promise<string[]> {
  const all = live(await db.entries.orderBy('updatedAt').reverse().limit(300).toArray())
  const seen: string[] = []
  for (const e of all) {
    const n = e.chantier.trim()
    if (n && !seen.some(s => s.toLowerCase() === n.toLowerCase())) seen.push(n)
    if (seen.length >= limit) break
  }
  return seen
}

export type ActionKind = 'startGreen' | 'leaveGreen' | 'startChantier' | 'finishChantier' | 'finishDay'
export const FIELD_OF: Record<ActionKind, 'greenArrival' | 'greenDeparture' | 'chantierArrival' | 'chantierDeparture' | 'endOfDay'> = {
  startGreen: 'greenArrival', leaveGreen: 'greenDeparture', startChantier: 'chantierArrival', finishChantier: 'chantierDeparture', finishDay: 'endOfDay',
}

/** The currently open entry of today (not finished), if any */
export async function openEntryToday(): Promise<TimeEntry | undefined> {
  const today = fmtDate(new Date())
  const list = await entriesBetween(today, today)
  return [...list].reverse().find(e => !e.endOfDay)
}

/**
 * Every button is always usable. It stamps the current time on the open entry of today (creating one when the button starts a day).
 * Returns an error key or null. If that time is already set, 'errAlreadySet' is returned unless `force` is true (the UI asks the user first).
 */
export async function pressAction(kind: ActionKind, chantier: string, force = false): Promise<string | null> {
  const now = new Date(), date = fmtDate(now), t = fmtTime(now)
  const open = await openEntryToday()
  const name = chantier.trim()
  const field = FIELD_OF[kind]
  const starts = kind === 'startGreen' || kind === 'startChantier'
  if (!open && !starts) return 'errNoOpenDay'
  if (kind === 'startChantier' && !name && !open?.chantier) return 'errNeedChantier'
  if (open && open[field] && !force) return 'errAlreadySet'
  const base = open ?? { date, chantier: name }
  await saveEntry({ ...base, ...(name && (kind === 'startChantier' || !open?.chantier) ? { chantier: name } : {}), [field]: t })
  return null
}
