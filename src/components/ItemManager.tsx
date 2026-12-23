import { useState } from 'react'
import { useI18n } from '../lib/i18n'
import { useItems, useLists } from '../lib/hooks2'
import { addItem, copyPrevious, deleteList, duplicateItem, loadList, parseQty, removeItem, saveListFrom, setPrepared, updateItem } from '../lib/items'
import { fromLocalInput, permission, presetAt, remindText, requestPermission, toLocalInput } from '../lib/notify'
import type { Item, ItemKind, Unit } from '../lib/types'

interface Props { kind: ItemKind; date: string; withQty?: boolean; addLabel: string }

export default function ItemManager({ kind, date, withQty, addLabel }: Props) {
  const { t } = useI18n()
  const items = useItems(kind, date)
  const saved = useLists(kind)
  const [name, setName] = useState(''); const [qty, setQty] = useState(''); const [unit, setUnit] = useState<Unit>('pcs')
  const [q, setQ] = useState(''); const [msg, setMsg] = useState<string | null>(null)
  const [editing, setEditing] = useState<Item | null>(null)
  const [saving, setSaving] = useState(false); const [listName, setListName] = useState('')
  const [loadId, setLoadId] = useState('')
  const [remind, setRemind] = useState<number | undefined>()

  const filtered = items.filter(i => i.name.toLowerCase().includes(q.trim().toLowerCase()))
  const todo = filtered.filter(i => !i.prepared), done = filtered.filter(i => i.prepared)

  const add = async () => {
    const p = withQty ? parseQty(qty, unit) : {}
    if (p === 'invalid') { setMsg(t.qtyInvalid); return }
    if (remind !== undefined && remind <= Date.now()) { setMsg(t.remindPast); return }
    if (remind !== undefined && !(await allowNotifications())) return
    const r = await addItem(kind, date, name, p.qty, p.unit, remind)
    if (r === 'exists') setMsg(t.existsAlready)
    else if (r === 'ok') { setName(''); setQty(''); setRemind(undefined); setMsg(null) }
  }
  /** Asks Android/browser for notification permission BEFORE saving, so the alarm can be scheduled right away. */
  const allowNotifications = async () => {
    let p = await permission()
    if (p === 'prompt') p = await requestPermission()
    if (p !== 'granted') { setMsg(t.remindBlocked); return false }
    return true
  }
  const remindField = (value: number | undefined, onChange: (v: number | undefined) => void) => (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">🔔 {t.remindLabel}</div>
      <input aria-label={t.remindLabel} type="datetime-local" value={toLocalInput(value)} onChange={e => onChange(fromLocalInput(e.target.value))} />
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" className="btn-ghost !min-h-[40px] !px-1 text-xs" onClick={() => onChange(presetAt(date, 'morning'))}>{t.remindMorning}</button>
        <button type="button" className="btn-ghost !min-h-[40px] !px-1 text-xs" onClick={() => onChange(presetAt(date, 'evening'))}>{t.remindEvening}</button>
        <button type="button" className="btn-ghost !min-h-[40px] !px-1 text-xs" disabled={value === undefined} onClick={() => onChange(undefined)}>{t.remindClear}</button>
      </div>
      <p className="text-xs text-slate-500">{t.remindHint}</p>
    </div>
  )
  const saveEdit = async () => {
    if (!editing || !editing.name.trim()) return
    const p = withQty ? parseQty(editing.qty ?? '', editing.unit) : {}
    if (p === 'invalid') { setMsg(t.qtyInvalid); return }
    const old = items.find(x => x.id === editing.id)
    const changed = editing.remindAt !== old?.remindAt
    if (editing.remindAt !== undefined && changed && editing.remindAt <= Date.now()) { setMsg(t.remindPast); return }
    if (editing.remindAt !== undefined && changed && !(await allowNotifications())) return
    await updateItem(editing.id, { name: editing.name.trim(), qty: p.qty, unit: p.unit, remindAt: editing.remindAt })
    setEditing(null); setMsg(null)
  }
  // plain function (not a component): a component defined here would be re-created on every keystroke and close the phone keyboard
  const renderRow = (i: Item) => editing?.id === i.id ? (
    <div key={i.id} className="space-y-2 border-b border-slate-200 py-3 dark:border-slate-800">
      <textarea aria-label={t.itemName} rows={2} className="!min-h-[48px] py-2" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} />
      {withQty && <div className="grid grid-cols-2 gap-2">
        <input aria-label={t.qtyLabel} type="number" min={1} inputMode="numeric" value={editing.qty ?? ''} onChange={e => setEditing({ ...editing, qty: e.target.value ? Number(e.target.value) : undefined })} />
        <select aria-label="unit" value={editing.unit ?? 'pcs'} onChange={e => setEditing({ ...editing, unit: e.target.value as Unit })}>
          <option value="pcs">{t.unitPcs}</option><option value="package">{t.unitPackage}</option></select></div>}
      {remindField(editing.remindAt, v => setEditing({ ...editing, remindAt: v }))}
      <div className="grid grid-cols-2 gap-2"><button className="btn-ghost" onClick={() => setEditing(null)}>{t.cancel}</button><button className="btn-primary" onClick={saveEdit}>{t.save}</button></div>
    </div>
  ) : (
    <div key={i.id} className="border-b border-slate-200 py-2.5 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <button aria-label={i.prepared ? t.markUnprepared : t.markPrepared} aria-pressed={i.prepared} onClick={() => setPrepared(i.id, !i.prepared)}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 text-lg font-bold ${i.prepared ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-400'}`}>{i.prepared ? '✓' : ''}</button>
        <div className="min-w-0 flex-1">
          <div className={`break-words text-[15px] font-semibold leading-snug ${i.prepared ? 'text-slate-400 line-through' : ''}`}>{i.name}</div>
          {(i.qty || i.remindAt) ? <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
            {i.qty ? <span>{t.qtyText(i.qty, i.unit!)}</span> : null}
            {i.remindAt ? <span className={i.prepared || i.remindAt < Date.now() ? '' : 'font-semibold text-amber-600 dark:text-amber-400'}>🔔 {remindText(i.remindAt, t.locale)}</span> : null}
          </div> : null}
        </div>
      </div>
      <div className="mt-1.5 flex justify-end gap-1.5">
        <button className="btn-ghost !min-h-[36px] w-11 !px-0" aria-label={t.edit} onClick={() => setEditing(i)}>✎</button>
        <button className="btn-ghost !min-h-[36px] w-11 !px-0" aria-label={t.duplicate} onClick={() => duplicateItem(i.id)}>⧉</button>
        <button className="btn-danger !min-h-[36px] w-11 !px-0" aria-label={t.delete} onClick={() => { if (confirm(t.confirmDeleteItem)) removeItem(i.id) }}>✕</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-3">
      <div className="card space-y-2">
        <div className="h-sec">{addLabel}</div>
        <input aria-label={t.itemName} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder={t.itemName} />
        {withQty && <><div className="grid grid-cols-2 gap-2">
          <input aria-label={t.qtyLabel} type="number" min={1} inputMode="numeric" value={qty} onChange={e => setQty(e.target.value)} placeholder={t.qtyLabel} />
          <select aria-label="unit" value={unit} onChange={e => setUnit(e.target.value as Unit)}><option value="pcs">{t.unitPcs}</option><option value="package">{t.unitPackage}</option></select></div>
          <p className="text-xs text-slate-500">{t.qtyNote}</p></>}
        {remindField(remind, setRemind)}
        <button className="btn-primary w-full" onClick={add}>+ {t.add}</button>
        {msg && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{msg}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button className="btn-ghost" onClick={async () => { const n = await copyPrevious(kind, date); setMsg(n ? t.copiedN(n) : t.nothingToCopy) }}>{t.copyPrev}</button>
        <button className="btn-ghost" disabled={!items.length} onClick={() => setSaving(!saving)}>{t.saveList}</button>
      </div>
      {saving && <div className="card flex gap-2"><input aria-label={t.listName} value={listName} onChange={e => setListName(e.target.value)} placeholder={t.listName} />
        <button className="btn-primary" onClick={async () => { if (await saveListFrom(kind, date, listName)) { setSaving(false); setListName(''); setMsg(t.listSaved) } }}>{t.save}</button></div>}
      <div className="card"><div className="h-sec">{t.loadList}</div>
        {saved.length === 0 ? <p className="text-sm text-slate-500">{t.noSaved}</p> : (
          <div className="flex gap-2">
            <select aria-label={t.loadList} value={loadId} onChange={e => setLoadId(e.target.value)}><option value="">—</option>{saved.map(l => <option key={l.id} value={l.id}>{l.name} ({l.items.length})</option>)}</select>
            <button className="btn-primary" disabled={!loadId} onClick={async () => { const n = await loadList(loadId, date); setMsg(t.copiedN(n)) }}>{t.load}</button>
            <button className="btn-danger w-12 px-0" disabled={!loadId} aria-label={t.deleteSaved} onClick={async () => { await deleteList(loadId); setLoadId('') }}>✕</button>
          </div>)}
      </div>

      <input aria-label={t.search} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} />
      <div className="card"><div className="h-sec">{t.toPrepare} ({todo.length})</div>
        {todo.length === 0 ? <p className="text-sm text-slate-500">{items.length ? t.nothingToPrepare : t.emptyList}</p> : todo.map(renderRow)}</div>
      <div className="card"><div className="h-sec">{t.preparedList} ({done.length})</div>
        {done.length === 0 ? <p className="text-sm text-slate-500">—</p> : done.map(renderRow)}</div>
    </div>
  )
}
