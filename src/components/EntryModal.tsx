import { useState } from 'react'
import { useI18n } from '../lib/i18n'
import { saveEntry } from '../lib/db'
import { validate } from '../lib/time'
import { useRecent } from '../lib/hooks'
import type { TimeEntry } from '../lib/types'

const TIMES = ['greenArrival', 'greenDeparture', 'chantierArrival', 'chantierDeparture', 'endOfDay'] as const

export default function EntryModal({ entry, date, onClose }: { entry?: TimeEntry; date: string; onClose: () => void }) {
  const { t } = useI18n()
  const recent = useRecent()
  const [f, setF] = useState({
    date: entry?.date ?? date, chantier: entry?.chantier ?? '',
    greenArrival: entry?.greenArrival ?? '', greenDeparture: entry?.greenDeparture ?? '',
    chantierArrival: entry?.chantierArrival ?? '', chantierDeparture: entry?.chantierDeparture ?? '',
    endOfDay: entry?.endOfDay ?? '', breakMin: String(entry?.breakMin ?? 0), notes: entry?.notes ?? '',
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const submit = async () => {
    const clean = (v: string) => v || undefined
    const data = {
      chantier: f.chantier.trim(), breakMin: Math.max(0, parseInt(f.breakMin || '0', 10) || 0),
      greenArrival: clean(f.greenArrival), greenDeparture: clean(f.greenDeparture), chantierArrival: clean(f.chantierArrival),
      chantierDeparture: clean(f.chantierDeparture), endOfDay: clean(f.endOfDay),
    }
    const v = validate(data)
    if (v) { setErr(t[v as 'errOrder'] as string); return }
    await saveEntry({ ...entry, ...data, date: f.date, notes: f.notes })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 dark:bg-slate-900 sm:rounded-2xl">
        <h2 className="mb-3 text-lg font-bold">{entry ? t.editEntry : t.newEntry}</h2>
        <div className="space-y-3">
          <div><label htmlFor="f-date">{t.date}</label><input id="f-date" type="date" value={f.date} onChange={set('date')} /></div>
          <div>
            <label htmlFor="f-ch">{t.chantierName}</label>
            <input id="f-ch" list="modal-recent" value={f.chantier} onChange={set('chantier')} placeholder={t.chantierPh} />
            <datalist id="modal-recent">{recent.map(r => <option key={r} value={r} />)}</datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {TIMES.map(k => (
              <div key={k} className={k === 'endOfDay' ? 'col-span-2' : ''}>
                <label htmlFor={`f-${k}`}>{t[k]}</label>
                <input id={`f-${k}`} type="time" value={f[k]} onChange={set(k)} />
              </div>
            ))}
          </div>
          <div><label htmlFor="f-br">{t.breakMin}</label><input id="f-br" type="number" min={0} step={5} inputMode="numeric" value={f.breakMin} onChange={set('breakMin')} /></div>
          <div><label htmlFor="f-n">{t.notes}</label><textarea id="f-n" rows={3} value={f.notes} onChange={set('notes')} /></div>
          <p className="text-xs text-slate-500">{t.breakNote} {t.overnightNote}</p>
          {err && <p role="alert" className="rounded-lg bg-red-500/10 p-2 text-sm text-red-600 dark:text-red-400">{err}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button className="btn-ghost" onClick={onClose}>{t.cancel}</button>
            <button className="btn-primary" onClick={submit}>{t.save}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
