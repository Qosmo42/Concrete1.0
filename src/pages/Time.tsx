import { useMemo, useState } from 'react'
import { useI18n } from '../lib/i18n'
import ActionPanel from '../components/ActionPanel'
import EntryCard from '../components/EntryCard'
import EntryModal from '../components/EntryModal'
import { useEntries, useNow, nowMin } from '../lib/hooks'
import { addDays, fmtDate, fmtDur, pad, parseDate, sumTotals, weekStart } from '../lib/time'
import { downloadFile } from '../lib/files'
import { hoursTable, toCsv } from '../lib/reportData'
import type { TimeEntry } from '../lib/types'

export default function Time() {
  const { t } = useI18n()
  const now = useNow()
  const today = fmtDate(now)
  const [sel, setSel] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [modal, setModal] = useState<{ entry?: TimeEntry } | null>(null)

  const [y, m] = month.split('-').map(Number)
  const first = `${month}-01`
  const last = fmtDate(new Date(y, m, 0))
  // fetch from the Monday before the 1st so weekly totals are complete
  const from = weekStart(first)
  const to = addDays(weekStart(last), 6)
  const all = useEntries(from, to) ?? []
  const nm = nowMin(now)

  const byDay = useMemo(() => {
    const map = new Map<string, TimeEntry[]>()
    for (const e of all) map.set(e.date, [...(map.get(e.date) ?? []), e])
    return map
  }, [all])
  const dayTotal = (d: string) => sumTotals(byDay.get(d) ?? [], d === today ? nm : undefined)

  const ws = weekStart(sel)
  const weekTotal = Array.from({ length: 7 }, (_, i) => dayTotal(addDays(ws, i))).reduce((a, b) => a + b, 0)
  const monthEntries = all.filter(e => e.date >= first && e.date <= last)
  const monthTotal = monthEntries.reduce((s, e) => s + sumTotals([e], e.date === today ? nm : undefined), 0)

  const lead = (parseDate(first).getDay() + 6) % 7
  const daysInMonth = new Date(y, m, 0).getDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`)]
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`) }
  const monthLabel = new Date(y, m - 1, 1).toLocaleDateString(t.locale, { month: 'long', year: 'numeric' })
  const dayList = byDay.get(sel) ?? []

  return (
    <div className="space-y-4">
      <ActionPanel />
      <div className="grid grid-cols-3 gap-3">
        {([['daily', dayTotal(sel)], ['weekly', weekTotal], ['monthly', monthTotal]] as const).map(([k, v]) => (
          <div key={k} className="card text-center">
            <div className="h-sec">{t[k]}</div>
            <div className="text-xl font-extrabold tabular-nums text-volt-dark dark:text-volt">{fmtDur(v)}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <button className="btn-ghost w-12 px-0" aria-label={t.prevMonth} onClick={() => shift(-1)}>‹</button>
          <div className="font-bold capitalize">{monthLabel}</div>
          <button className="btn-ghost w-12 px-0" aria-label={t.nextMonth} onClick={() => shift(1)}>›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
          {t.weekdays.map(w => <div key={w}>{w}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={`b${i}`} />
            const tot = dayTotal(d), isSel = d === sel
            return (
              <button key={d} onClick={() => setSel(d)} aria-label={d}
                className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg border text-sm
                ${isSel ? 'border-volt bg-volt/20' : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'}
                ${d === today ? 'ring-1 ring-slate-400' : ''}`}>
                <span className="font-semibold">{Number(d.slice(8))}</span>
                <span className={`text-[10px] tabular-nums ${tot ? 'text-volt-dark dark:text-volt' : 'text-transparent'}`}>{tot ? fmtDur(tot) : '·'}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{parseDate(sel).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        <button className="btn-primary" onClick={() => setModal({})}>+ {t.addRetro}</button>
      </div>
      {dayList.length === 0 && <p className="text-sm text-slate-500">{t.noEntries}</p>}
      {dayList.map(e => <EntryCard key={e.id} e={e} onEdit={entry => setModal({ entry })} />)}

      <div className="card space-y-2">
        <button className="btn-ghost w-full" disabled={!monthEntries.length}
          onClick={() => downloadFile(`pontaj-${month}.csv`, toCsv(hoursTable(monthEntries, t, true)))}>{t.exportCsv} ({monthLabel})</button>
        <p className="text-xs text-slate-500">{t.exportNote}</p>
      </div>
      {modal && <EntryModal entry={modal.entry} date={sel} onClose={() => setModal(null)} />}
    </div>
  )
}
