import type { TimeEntry } from './types'

export const pad = (n: number) => String(n).padStart(2, '0')
export const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const toMin = (t?: string): number | undefined => {
  if (!t) return undefined
  const [h, m] = t.split(':').map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined
}
export const fmtDur = (min: number) => {
  const m = Math.max(0, Math.round(min))
  return `${Math.floor(m / 60)}h${pad(m % 60)}`
}
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return fmtDate(d) }

/** Monday of the ISO week containing date s */
export const weekStart = (s: string) => {
  const d = parseDate(s); const wd = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - wd); return fmtDate(d)
}
export const isoWeek = (s: string) => {
  const d = parseDate(s); d.setHours(12)
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const w1 = new Date(d.getFullYear(), 0, 4)
  return 1 + Math.round(((d.getTime() - w1.getTime()) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7)
}

const diff = (a?: string, b?: string) => {
  const x = toMin(a), y = toMin(b)
  if (x === undefined || y === undefined) return 0
  return Math.max(0, y - x)
}

export interface Calc {
  depot: number       // Green arrival -> Green departure (only when Green departure comes BEFORE the chantier arrival)
  travel: number      // Green departure -> Chantier arrival
  chantier: number    // Chantier arrival -> Chantier departure
  returnTravel: number// Chantier departure -> end of day
  outside: number     // when Green departure is AFTER the chantier (leaving the depot in the evening): everything outside the chantier
  span: number        // earliest time -> latest time (gross)
  total: number       // span - break (break deducted ONCE, nothing counted twice)
  open: boolean       // day not finished
  warnings: string[]
}

/**
 * Total = (latest time - earliest time) - break, whatever the order the times were entered in.
 * Normal day (Green out -> chantier -> end): depot, travel, chantier and return are consecutive slices of the span.
 * If "Green departure" is after the chantier (you leave the depot in the evening), the depot/travel split is not
 * knowable, so everything outside the chantier is shown as one "outside" figure. The break is subtracted once.
 * nowMin: if given and the entry is open, the running total is computed up to "now".
 */
export function calc(e: TimeEntry, nowMin?: number): Calc {
  const gA = toMin(e.greenArrival), gD = toMin(e.greenDeparture), cA = toMin(e.chantierArrival), cD = toMin(e.chantierDeparture), eod = toMin(e.endOfDay)
  const all = [gA, gD, cA, cD, eod].filter((x): x is number => x !== undefined)
  const start = all.length ? Math.min(...all) : undefined
  let end = all.length ? Math.max(...all) : undefined
  const open = !e.endOfDay
  if (open && nowMin !== undefined && start !== undefined) end = Math.max(nowMin, end ?? 0)
  const span = start !== undefined && end !== undefined ? Math.max(0, end - start) : 0
  const total = Math.max(0, span - (e.breakMin || 0))
  const sequential = !(gD !== undefined && cA !== undefined && gD > cA)
  const chantier = diff(e.chantierArrival, e.chantierDeparture)
  const warnings: string[] = []
  if (sequential && e.greenArrival && e.chantierArrival && !e.greenDeparture) warnings.push('missingGreenDeparture')
  if (e.chantierArrival && !e.chantierDeparture && e.endOfDay) warnings.push('missingChantierDeparture')
  return {
    depot: sequential ? (e.greenDeparture ? diff(e.greenArrival, e.greenDeparture) : diff(e.greenArrival, e.chantierArrival)) : 0,
    travel: sequential ? diff(e.greenDeparture, e.chantierArrival) : 0,
    chantier,
    returnTravel: sequential ? diff(e.chantierDeparture, e.endOfDay) : 0,
    outside: sequential ? 0 : Math.max(0, span - chantier),
    span, total, open, warnings,
  }
}

/** Validate times. A departure can never be before its own arrival; other orders are allowed (e.g. leaving the depot in the evening). */
export function validate(e: Pick<TimeEntry, 'greenArrival' | 'greenDeparture' | 'chantierArrival' | 'chantierDeparture' | 'endOfDay' | 'breakMin' | 'chantier'>): string | null {
  const [gA, gD, cA, cD, eod] = [e.greenArrival, e.greenDeparture, e.chantierArrival, e.chantierDeparture, e.endOfDay].map(toMin)
  const all = [gA, gD, cA, cD, eod].filter((x): x is number => x !== undefined)
  if (all.length === 0) return 'errNoTimes'
  if ((gA !== undefined && gD !== undefined && gD < gA) || (cA !== undefined && cD !== undefined && cD < cA)) return 'errOrder'
  if (e.breakMin < 0) return 'errBreak'
  if (all.length >= 2 && e.breakMin > Math.max(...all) - Math.min(...all)) return 'errBreak'
  return null
}

export const entryTotal = (e: TimeEntry, nowMin?: number) => calc(e, nowMin).total
export const sumTotals = (list: TimeEntry[], nowMin?: number) => list.reduce((s, e) => s + entryTotal(e, nowMin), 0)

export type Phase = 'idle' | 'atGreen' | 'travelling' | 'atChantier' | 'returning' | 'done'
export function phaseOf(e?: TimeEntry): Phase {
  if (!e) return 'idle'
  if (e.endOfDay) return 'done'
  if (e.chantierDeparture) return 'returning'
  if (e.chantierArrival) return 'atChantier'
  if (e.greenDeparture) return 'travelling'
  if (e.greenArrival) return 'atGreen'
  return 'idle'
}
