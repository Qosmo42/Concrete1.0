import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from './db'
import { addItem, copyPrevious, deleteList, duplicateItem, itemsFor, loadList, lists, parseQty, removeItem, saveListFrom, setPrepared } from './items'

beforeEach(async () => { await db.items.clear(); await db.lists.clear(); await db.preps.clear() })

describe('quantity rule', () => {
  it('is optional, whole, positive, pieces/packages only', () => {
    expect(parseQty('', 'pcs')).toEqual({}); expect(parseQty('3', 'pcs')).toEqual({ qty: 3, unit: 'pcs' })
    expect(parseQty(1, 'package')).toEqual({ qty: 1, unit: 'package' })
    for (const bad of [['0', 'pcs'], ['2.5', 'pcs'], ['-1', 'pcs'], ['3', 'm'], ['3', 'kg'], ['3', undefined]] as const) expect(parseQty(bad[0], bad[1])).toBe('invalid')
  })
})
describe('items', () => {
  it('checking keeps the item, strike-through state is just `prepared`, uncheck restores', async () => {
    await addItem('material', '2026-12-21', 'C32 circuit breaker', 2, 'pcs')
    const [i] = await itemsFor('material', '2026-12-21')
    await setPrepared(i.id, true)
    expect((await itemsFor('material', '2026-12-21'))[0].prepared).toBe(true)
    await setPrepared(i.id, false)
    expect((await itemsFor('material', '2026-12-21'))[0]).toMatchObject({ prepared: false, qty: 2, unit: 'pcs' })
  })
  it('rejects empty and duplicate names, allows no quantity', async () => {
    expect(await addItem('material', 'd', '  ')).toBe('empty')
    expect(await addItem('material', 'd', 'Cable ties')).toBe('ok')
    expect(await addItem('material', 'd', 'cable TIES')).toBe('exists')
    expect((await itemsFor('material', 'd'))[0].qty).toBeUndefined()
  })
  it('duplicates, deletes (soft)', async () => {
    await addItem('tool', 'd', 'Multimeter'); const [i] = await itemsFor('tool', 'd')
    await duplicateItem(i.id); expect(await itemsFor('tool', 'd')).toHaveLength(2)
    await removeItem(i.id); expect(await itemsFor('tool', 'd')).toHaveLength(1)
  })
  it('copies previous list as unprepared, without duplicates', async () => {
    await addItem('material', '2026-12-20', 'MC4', 10, 'pcs'); await addItem('material', '2026-12-20', 'Ties', 1, 'package')
    const [a] = await itemsFor('material', '2026-12-20'); await setPrepared(a.id, true)
    expect(await copyPrevious('material', '2026-12-21')).toBe(2)
    const copy = await itemsFor('material', '2026-12-21')
    expect(copy.map(c => c.prepared)).toEqual([false, false]); expect(copy[0]).toMatchObject({ name: 'MC4', qty: 10, unit: 'pcs' })
    expect(await copyPrevious('material', '2026-12-21')).toBe(0)
    expect(await copyPrevious('material', '2026-12-01')).toBe(0)
  })
  it('saves and loads frequent lists', async () => {
    await addItem('tool', 'a', 'Drill'); await addItem('tool', 'a', 'Clamp meter')
    expect(await saveListFrom('tool', 'a', 'PV day')).toBe(true)
    expect(await saveListFrom('tool', 'empty-day', 'x')).toBe(false)
    const [l] = await lists('tool'); expect(await loadList(l.id, 'b')).toBe(2)
    expect((await itemsFor('tool', 'b')).map(i => i.name)).toEqual(['Drill', 'Clamp meter'])
    await deleteList(l.id); expect(await lists('tool')).toHaveLength(0)
  })
})

describe('item reminder', () => {
  it('is saved, can be cleared, is not copied by duplicate / copy-previous', async () => {
    const at = Date.now() + 3600_000
    expect(await addItem('material', '2026-12-24', 'Invertor', undefined, undefined, at)).toBe('ok')
    const it = (await itemsFor('material', '2026-12-24'))[0]
    expect(it.remindAt).toBe(at)
    await duplicateItem(it.id)
    expect((await itemsFor('material', '2026-12-24')).filter(i => i.remindAt).length).toBe(1)
    expect(await copyPrevious('material', '2026-12-25')).toBe(2)
    expect((await itemsFor('material', '2026-12-25')).every(i => !i.remindAt)).toBe(true)
    const { updateItem } = await import('./items')
    await updateItem(it.id, { remindAt: undefined })
    expect((await db.items.get(it.id))!.remindAt).toBeUndefined()
  })
})
