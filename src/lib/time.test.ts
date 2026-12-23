import { describe, it, expect } from 'vitest'
import { calc, validate, weekStart, isoWeek, phaseOf, toMin, fmtDur } from './time'
import type { TimeEntry } from './types'

const base: TimeEntry = { id: '1', date: '2026-12-21', chantier: 'X', breakMin: 0, notes: '', createdAt: 0, updatedAt: 0 }

describe('calc', () => {
  const full: TimeEntry = { ...base, greenArrival: '07:00', greenDeparture: '07:30', chantierArrival: '08:15', chantierDeparture: '16:00', endOfDay: '16:30', breakMin: 30 }
  it('computes segments', () => {
    const c = calc(full)
    expect(c.depot).toBe(30); expect(c.travel).toBe(45); expect(c.chantier).toBe(465); expect(c.returnTravel).toBe(30)
  })
  it('total = span - break, deducted once; segments never double counted', () => {
    const c = calc(full)
    expect(c.span).toBe(570); expect(c.total).toBe(540)
    expect(c.depot + c.travel + c.chantier + c.returnTravel).toBe(c.span)
  })
  it('works without green (direct chantier start)', () => {
    const c = calc({ ...base, chantierArrival: '08:00', chantierDeparture: '12:00', endOfDay: '12:00' })
    expect(c.total).toBe(240)
  })
  it('open entry uses now', () => {
    expect(calc({ ...base, greenArrival: '07:00' }, 9 * 60).total).toBe(120)
    expect(calc({ ...base, greenArrival: '07:00' }).total).toBe(0)
  })
  it('warns on missing green departure', () => {
    expect(calc({ ...base, greenArrival: '07:00', chantierArrival: '08:00' }).warnings).toContain('missingGreenDeparture')
  })
})
describe('calc with Green departure after the chantier', () => {
  const e: TimeEntry = { ...base, greenArrival: '07:00', greenDeparture: '20:00', chantierArrival: '08:00', chantierDeparture: '17:00', breakMin: 60 }
  it('total = 07:00..20:00 minus break; outside = span - chantier', () => {
    const c = calc(e); expect(c.span).toBe(780); expect(c.total).toBe(720); expect(c.chantier).toBe(540); expect(c.outside).toBe(240)
    expect(c.depot + c.travel + c.returnTravel).toBe(0)
  })
})
describe('validate', () => {
  it('rejects a departure before its own arrival', () => {
    expect(validate({ ...base, greenArrival: '09:00', greenDeparture: '08:00' })).toBe('errOrder')
    expect(validate({ ...base, chantierArrival: '09:00', chantierDeparture: '08:00' })).toBe('errOrder')
  })
  it('accepts Green 07:00 -> 20:00 with the chantier in between (leaving the depot in the evening)', () => {
    expect(validate({ ...base, greenArrival: '07:00', greenDeparture: '20:00' })).toBeNull()
    expect(validate({ ...base, greenArrival: '07:00', greenDeparture: '20:00', chantierArrival: '08:00', chantierDeparture: '17:00', endOfDay: '17:30', breakMin: 30 })).toBeNull()
  })
  it('rejects empty', () => expect(validate(base)).toBe('errNoTimes'))
  it('rejects break longer than span', () => expect(validate({ ...base, greenArrival: '08:00', endOfDay: '09:00', breakMin: 90 })).toBe('errBreak'))
  it('accepts valid', () => expect(validate({ ...base, greenArrival: '08:00', endOfDay: '16:00', breakMin: 30 })).toBeNull())
})
describe('dates', () => {
  it('week starts Monday', () => { expect(weekStart('2026-12-20')).toBe('2026-12-14'); expect(weekStart('2026-12-21')).toBe('2026-12-21') })
  it('iso week', () => { expect(isoWeek('2026-01-01')).toBe(1); expect(isoWeek('2026-12-31')).toBe(53) })
  it('helpers', () => { expect(toMin('01:30')).toBe(90); expect(fmtDur(125)).toBe('2h05') })
  it('phases', () => {
    expect(phaseOf(undefined)).toBe('idle'); expect(phaseOf({ ...base, greenArrival: '07:00' })).toBe('atGreen')
    expect(phaseOf({ ...base, chantierArrival: '08:00' })).toBe('atChantier'); expect(phaseOf({ ...base, endOfDay: '16:00' })).toBe('done')
  })
})
