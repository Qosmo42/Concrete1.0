import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db, pressAction, openEntryToday, recentChantiers, entriesBetween, deleteEntry } from './db'
import { fmtDate } from './time'

beforeEach(async () => { await db.entries.clear() })

describe('time tracking flow', () => {
  it('runs a full day and keeps one entry', async () => {
    expect(await pressAction('leaveGreen', '')).toBe('errNoOpenDay')       // no day started yet
    expect(await pressAction('startGreen', '')).toBeNull()
    expect(await pressAction('startGreen', '')).toBe('errAlreadySet')      // no silent overwrite
    expect(await pressAction('leaveGreen', '')).toBeNull()
    expect(await pressAction('leaveGreen', '', true)).toBeNull()           // forced overwrite after user confirmation
    expect(await pressAction('startChantier', '')).toBe('errNeedChantier') // name required
    expect(await pressAction('startChantier', 'Dupont PV')).toBeNull()
    expect(await pressAction('finishChantier', '')).toBeNull()
    expect(await pressAction('finishDay', '')).toBeNull()
    const today = fmtDate(new Date())
    const list = await entriesBetween(today, today)
    expect(list).toHaveLength(1)
    const e = list[0]
    expect(e.chantier).toBe('Dupont PV')
    expect([e.greenArrival, e.greenDeparture, e.chantierArrival, e.chantierDeparture, e.endOfDay].every(Boolean)).toBe(true)
    expect(await openEntryToday()).toBeUndefined()
    expect(await pressAction('startChantier', 'Second job')).toBeNull()    // 2nd chantier same day -> new entry
    expect(await entriesBetween(today, today)).toHaveLength(2)
  })
  it('remembers recent chantiers (case-insensitive, no duplicates) and soft-deletes', async () => {
    await pressAction('startChantier', 'Alpha'); await pressAction('finishDay', '')
    await pressAction('startChantier', 'alpha'); await pressAction('finishDay', '')
    await pressAction('startChantier', 'Beta')
    expect((await recentChantiers()).map(x => x.toLowerCase()).sort()).toEqual(['alpha', 'beta'])
    const e = await openEntryToday(); await deleteEntry(e!.id)
    expect(await openEntryToday()).toBeUndefined()
  })
})
