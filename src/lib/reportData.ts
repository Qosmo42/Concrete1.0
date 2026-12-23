import { addDays, calc, fmtDur, isoWeek, parseDate, weekStart } from './time'
import type { Dict } from './i18n'
import type { Item, Prep, TimeEntry } from './types'

export type Cell = string | number
export interface Table { head: string[]; rows: Cell[][]; foot?: Cell[] }

const p2 = (n: number) => String(n).padStart(2, '0')
/** "L 14.12.2026" — weekday + full date, readable in any table */
export function dayLabel(date: string, t: Dict): string {
  const d = parseDate(date)
  return `${t.weekdays[(d.getDay() + 6) % 7]} ${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`
}
const dec = (min: number) => Math.round((min / 60) * 100) / 100

/** Main hours table: one row per day, 9 clear columns. `full` (Excel/CSV) adds decimal hours and notes. */
export function hoursTable(list: TimeEntry[], t: Dict, full = false): Table {
  const rows = list.map(e => {
    const c = calc(e)
    const base: Cell[] = [dayLabel(e.date, t), e.chantier, e.greenArrival ?? '', e.greenDeparture ?? '', e.chantierArrival ?? '', e.chantierDeparture ?? '', e.endOfDay ?? '', e.breakMin, fmtDur(c.total)]
    return full ? [...base, dec(c.total), e.notes ?? ''] : base
  })
  const total = list.reduce((s, e) => s + calc(e).total, 0)
  const head = [t.date, t.chantier, t.greenArrival, t.greenDeparture, t.chantierArrival, t.chantierDeparture, t.endOfDay, t.breakMin, t.total]
  const foot: Cell[] = ['', '', '', '', '', '', '', t.total, fmtDur(total)]
  return full ? { head: [...head, t.hoursDecimal, t.notes], rows, foot: [...foot, dec(total), ''] } : { head, rows, foot }
}
/** Per-day breakdown: depot / travel / chantier / return / outside. */
export function breakdownTable(list: TimeEntry[], t: Dict): Table {
  const cs = list.map(e => ({ e, c: calc(e) })); const showOut = cs.some(x => x.c.outside)
  const rows = cs.map(({ e, c }) => [dayLabel(e.date, t), fmtDur(c.depot), fmtDur(c.travel), fmtDur(c.chantier), fmtDur(c.returnTravel), ...(showOut ? [c.outside ? fmtDur(c.outside) : ''] : []), fmtDur(c.total)])
  return { head: [t.date, t.depot, t.travel, t.atChantier, t.returnTravel, ...(showOut ? [t.outside] : []), t.total], rows }
}
export function chantierTable(list: TimeEntry[], t: Dict): Table {
  const m = new Map<string, { min: number; days: Set<string> }>()
  for (const e of list) { const k = e.chantier.trim() || '—'; const v = m.get(k) ?? { min: 0, days: new Set() }; v.min += calc(e).total; v.days.add(e.date); m.set(k, v) }
  return { head: [t.chantier, t.days, t.hours], rows: [...m].sort((a, b) => b[1].min - a[1].min).map(([k, v]) => [k, v.days.size, fmtDur(v.min)]) }
}
export function weekTable(list: TimeEntry[], t: Dict): Table {
  const m = new Map<string, number>()
  for (const e of list) { const k = weekStart(e.date); m.set(k, (m.get(k) ?? 0) + calc(e).total) }
  const range = (k: string) => { const a = parseDate(k), b = parseDate(addDays(k, 6)); return `${p2(a.getDate())}.${p2(a.getMonth() + 1)} – ${p2(b.getDate())}.${p2(b.getMonth() + 1)}.${b.getFullYear()}` }
  return { head: [t.week, t.date, t.hours], rows: [...m].sort().map(([k, v]) => [isoWeek(k), range(k), fmtDur(v)]) }
}
export function itemsTable(items: Item[], preps: Prep[], t: Dict): Table {
  const kind = (k: string) => (k === 'material' ? t.materials : k === 'tool' ? t.tools : t.documents)
  const ch = new Map(preps.map(p => [p.forDate, p.chantier]))
  const rows = [...items].sort((a, b) => a.forDate.localeCompare(b.forDate) || a.kind.localeCompare(b.kind) || a.createdAt - b.createdAt)
    .map(i => [dayLabel(i.forDate, t), ch.get(i.forDate) ?? '', kind(i.kind), i.name, i.qty ? t.qtyText(i.qty, i.unit!) : '', i.prepared ? t.yes : t.no])
  return { head: [t.date, t.chantier, t.colKind, t.itemName, t.colQty, t.colPrepared], rows }
}
export function prepTable(items: Item[], preps: Prep[], t: Dict): Table {
  const dates = [...new Set([...items.map(i => i.forDate), ...preps.map(p => p.forDate)])].sort()
  const rows = dates.map(d => {
    const by = (k: string) => { const l = items.filter(i => i.forDate === d && i.kind === k); return `${l.filter(i => i.prepared).length}/${l.length}` }
    const all = items.filter(i => i.forDate === d); const pct = all.length ? Math.round((all.filter(i => i.prepared).length / all.length) * 100) : 0
    return [dayLabel(d, t), preps.find(p => p.forDate === d)?.chantier ?? '', by('material'), by('tool'), by('doc'), `${pct}%`]
  })
  return { head: [t.date, t.chantier, t.materials, t.tools, t.documents, t.progress], rows }
}
export const toCsv = (tb: Table) => '\ufeff' + [tb.head, ...tb.rows, ...(tb.foot ? [tb.foot] : [])].map(r => r.map(v => `"${(typeof v === 'number' && !Number.isInteger(v) ? String(v).replace('.', ',') : String(v)).replace(/"/g, '""')}"`).join(';')).join('\r\n')
