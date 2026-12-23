import { useState, useEffect } from 'react'
import ItemManager from '../components/ItemManager'
import { useI18n } from '../lib/i18n'
import { useToday, useRecent } from '../lib/hooks'
import { useItems, usePrep } from '../lib/hooks2'
import { copyPrevious, progressOf, savePrep } from '../lib/items'
import { addDays, parseDate } from '../lib/time'

export default function Tomorrow() {
  const { t } = useI18n()
  const date = addDays(useToday(), 1)
  const prep = usePrep(date); const recent = useRecent()
  const all = useItems(null, date)
  const { done, total } = progressOf(all)
  const [chantier, setChantier] = useState(''); const [notes, setNotes] = useState(''); const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { setChantier(prep?.chantier ?? ''); setNotes(prep?.notes ?? '') }, [prep?.updatedAt])
  const pct = total ? Math.round((done / total) * 100) : 0
  const sections: ['material' | 'tool' | 'doc', string, boolean][] = [['material', t.materials, true], ['tool', t.tools, false], ['doc', t.documents, false]]
  const open = (k: string) => all.filter(i => i.kind === k && !i.prepared).length

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="text-sm capitalize text-slate-500">{parseDate(date).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <div><label htmlFor="tm-ch">{t.chantierName}</label>
          <input id="tm-ch" list="tm-recent" value={chantier} onChange={e => setChantier(e.target.value)} onBlur={() => savePrep(date, { chantier: chantier.trim() })} placeholder={t.chantierPh} />
          <datalist id="tm-recent">{recent.map(r => <option key={r} value={r} />)}</datalist></div>
        <div><div className="mb-1 flex justify-between text-xs font-semibold uppercase text-slate-500"><span>{t.progress}</span><span>{done}/{total}</span></div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
          <div className="mt-1 text-sm">{total === 0 ? t.noItemsYet : total === done ? `✓ ${t.allDone}` : t.unfinishedN(total - done)}</div></div>
        <button className="btn-ghost w-full" onClick={async () => { const n = await copyPrevious(null, date); setMsg(n ? t.copiedN(n) : t.nothingToCopy) }}>{t.copyDay}</button>
        {msg && <p className="text-sm text-slate-500">{msg}</p>}
      </div>
      {sections.map(([k, label, q]) => (
        <details key={k} open className="group">
          <summary className="mb-2 flex min-h-[48px] cursor-pointer items-center justify-between rounded-lg bg-slate-200 px-3 font-bold dark:bg-slate-800">
            <span>{label}</span><span className="text-xs">{open(k)} {t.toPrepare.toLowerCase()}</span></summary>
          <ItemManager kind={k} date={date} withQty={q} addLabel={k === 'material' ? t.addMaterial : k === 'tool' ? t.addTool : t.addDoc} />
        </details>
      ))}
      <div className="card"><label htmlFor="tm-notes">{t.notes}</label>
        <textarea id="tm-notes" rows={4} value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => savePrep(date, { notes })} /></div>
    </div>
  )
}
