import { describe, it, expect } from 'vitest'
import { entryFromRemote, entryToRemote, itemFromRemote, itemToRemote, listFromRemote, listToRemote, prepFromRemote, prepToRemote, shouldApply } from './sync'

describe('sync mapping (round trip)', () => {
  it('time entry incl. Postgres HH:MM:SS times', () => {
    const e = { id: 'a', date: '2026-12-21', chantier: 'X', greenArrival: '07:00', chantierArrival: '08:15', endOfDay: '16:30', breakMin: 30, notes: 'n', createdAt: 1000, updatedAt: 2000 }
    const r = entryToRemote(e, 'u1'); expect(r.green_departure).toBeNull(); expect(r.user_id).toBe('u1')
    const back = entryFromRemote({ ...r, green_arrival: '07:00:00', chantier_arrival: '08:15:00', end_of_day: '16:30:00' })
    expect(back).toMatchObject({ ...e, greenDeparture: undefined, deletedAt: undefined })
  })
  it('item keeps optional quantity rule', () => {
    const i = { id: 'i', kind: 'material' as const, forDate: '2026-12-22', name: 'MC4', qty: 10, unit: 'pcs' as const, prepared: true, createdAt: 1, updatedAt: 2 }
    expect(itemFromRemote(itemToRemote(i, 'u'))).toEqual({ ...i, deletedAt: undefined })
    const noQty = itemToRemote({ ...i, qty: undefined, unit: undefined }, 'u'); expect(noQty.quantity).toBeNull(); expect(noQty.quantity_unit).toBeNull()
    expect(itemFromRemote(noQty).qty).toBeUndefined()
  })
  it('prep and list', () => {
    const p = { forDate: '2026-12-22', chantier: 'A', notes: 'b', updatedAt: 5 }; expect(prepFromRemote(prepToRemote(p, 'u'))).toEqual(p)
    const l = { id: 'l', kind: 'tool' as const, name: 'PV', items: [{ name: 'Drill' }], updatedAt: 9 }; expect(listFromRemote(listToRemote(l, 'u'))).toEqual({ ...l, deletedAt: undefined })
  })
  it('soft delete survives the round trip', () => {
    expect(itemFromRemote(itemToRemote({ id: 'i', kind: 'tool', forDate: 'd', name: 'x', prepared: false, createdAt: 1, updatedAt: 2, deletedAt: 3000 }, 'u')).deletedAt).toBe(3000)
  })
})
describe('last-writer-wins', () => {
  it('applies only newer or missing', () => {
    expect(shouldApply(undefined, 1)).toBe(true); expect(shouldApply(5, 6)).toBe(true); expect(shouldApply(5, 5)).toBe(false); expect(shouldApply(6, 5)).toBe(false)
  })
})
