import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useI18n } from '../lib/i18n'
import { useEntries, useNow, nowMin } from '../lib/hooks'
import { addDays, fmtDate, fmtDur, isoWeek, pad, parseDate, weekStart, calc } from '../lib/time'
import { downloadFile } from '../lib/files'
import { db } from '../lib/db'
import { liveItems } from '../lib/items'
import { breakdownTable, chantierTable, hoursTable, itemsTable, prepTable, toCsv, weekTable, type Table } from '../lib/reportData'

type Tab = 'hours' | 'materials' | 'prep'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export default function History() {
  const { t } = useI18n()
  const now = useNow(); const today = fmtDate(now); const nm = nowMin(now)
  const [tab, setTab] = useState<Tab>('hours')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [repDate, setRepDate] = useState(today)
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  const [y, m] = month.split('-').map(Number)
  const first = `${month}-01`, last = fmtDate(new Date(y, m, 0))
  const list = useEntries(first, last) ?? []
  const items = useLiveQuery(async () => liveItems(await db.items.where('forDate').between(first, last, true, true).toArray()), [first, last]) ?? []
  const preps = useLiveQuery(() => db.preps.where('forDate').between(first, last, true, true).toArray(), [first, last]) ?? []
  const tot = (e: (typeof list)[number]) => calc(e, e.date === today ? nm : undefined).total

  const days = new Map<string, number>(), weeks = new Map<string, number>(), chans = new Map<string, { min: number; days: Set<string> }>()
  for (const e of list) {
    const v = tot(e)
    days.set(e.date, (days.get(e.date) ?? 0) + v)
    const ws = weekStart(e.date); weeks.set(ws, (weeks.get(ws) ?? 0) + v)
    const k = e.chantier.trim() || '—'; const c = chans.get(k) ?? { min: 0, days: new Set<string>() }
    c.min += v; c.days.add(e.date); chans.set(k, c)
  }
  const total = [...days.values()].reduce((a, b) => a + b, 0)
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`) }
  const label = new Date(y, m - 1, 1).toLocaleDateString(t.locale, { month: 'long', year: 'numeric' })

  const itemsT = itemsTable(items, preps, t), prepT = prepTable(items, preps, t)
  const sets: Record<Tab, { title: string; tables: { title?: string; table: Table }[]; file: string; empty: boolean }> = {
    hours: { title: t.repHours, file: `ore-${month}`, empty: list.length === 0,
      tables: [{ table: hoursTable(list, t) }, { title: t.breakdown, table: breakdownTable(list, t) }, { title: t.byChantier, table: chantierTable(list, t) }, { title: t.byWeek, table: weekTable(list, t) }] },
    materials: { title: t.repMaterials, file: `materiale-${month}`, empty: items.length === 0, tables: [{ table: itemsT }] },
    prep: { title: t.repPrep, file: `pregatire-${month}`, empty: items.length === 0 && preps.length === 0, tables: [{ table: prepT }] },
  }
  const cur = sets[tab]
  const run = async (kind: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(true); setMsg(null)
    try {
      if (kind === 'csv') await downloadFile(`${cur.file}.csv`, toCsv(tab === 'hours' ? hoursTable(list, t, true) : cur.tables[0].table))
      else {
        const R = await import('../lib/report')
        if (kind === 'pdf') await downloadFile(`${cur.file}.pdf`, await R.tablesToPdf(cur.title, label, cur.tables, t), 'application/pdf')
        else await downloadFile(`${cur.file}.xlsx`, await R.tablesToXlsx(cur.tables.map((x, i) => ({ name: x.title ?? (i ? `${i}` : cur.title), table: tab === 'hours' && i === 0 ? hoursTable(list, t, true) : x.table }))), XLSX)
      }
      setMsg(t.exportedOk)
    } catch (e) { setMsg(`${t.syncErr}: ${e instanceof Error ? e.message : e}`) } finally { setBusy(false) }
  }
  const daily = async () => {
    setBusy(true); setMsg(null)
    try {
      const R = await import('../lib/report')
      const [es, its, prep] = await Promise.all([db.entries.where('date').equals(repDate).toArray(), db.items.where('forDate').equals(repDate).toArray(), db.preps.get(repDate)])
      await downloadFile(`raport-${repDate}.pdf`, await R.dailyReportPdf(repDate, es.filter(e => !e.deletedAt).sort((a, b) => a.createdAt - b.createdAt), liveItems(its), prep, t), 'application/pdf')
      setMsg(t.exportedOk)
    } catch (e) { setMsg(`${t.syncErr}: ${e instanceof Error ? e.message : e}`) } finally { setBusy(false) }
  }
  const Row = ({ a, b, c }: { a: string; b: string; c?: string }) => (
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm dark:border-slate-800">
      <span className="min-w-0 truncate">{a}</span><span className="text-xs text-slate-500">{c}</span><span className="font-semibold tabular-nums">{b}</span>
    </div>
  )
  const Simple = ({ tb }: { tb: Table }) => (
    <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{tb.head.map(h => <th key={h} className="whitespace-nowrap px-2 py-1 text-xs uppercase text-slate-500">{h}</th>)}</tr></thead>
      <tbody>{tb.rows.map((r, i) => <tr key={i} className="border-t border-slate-100 dark:border-slate-800">{r.map((v, j) => <td key={j} className="px-2 py-1.5">{v}</td>)}</tr>)}</tbody></table></div>
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {([['hours', t.tabHours], ['materials', t.tabMaterials], ['prep', t.tabPrep]] as const).map(([k, l]) => <button key={k} aria-pressed={tab === k} className={`${tab === k ? 'btn-primary' : 'btn-ghost'} !px-1 text-xs`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="card flex items-center justify-between">
        <button className="btn-ghost w-12 px-0" aria-label={t.prevMonth} onClick={() => shift(-1)}>‹</button>
        <div className="text-center"><div className="font-bold capitalize">{label}</div>
          {tab === 'hours' && <><div className="text-2xl font-extrabold tabular-nums text-volt-dark dark:text-volt">{fmtDur(total)}</div><div className="text-xs text-slate-500">{t.daysWorked}: {days.size}</div></>}</div>
        <button className="btn-ghost w-12 px-0" aria-label={t.nextMonth} onClick={() => shift(1)}>›</button>
      </div>

      {cur.empty ? <p className="text-sm text-slate-500">{tab === 'hours' ? t.empty : t.noItemsMonth}</p> : tab === 'hours' ? (<>
        <div className="card"><div className="h-sec">{t.byWeek}</div>
          {[...weeks].sort().map(([ws, v]) => <Row key={ws} a={`${t.week} ${isoWeek(ws)}`} c={`${ws.slice(5)} → ${addDays(ws, 6).slice(5)}`} b={fmtDur(v)} />)}</div>
        <div className="card"><div className="h-sec">{t.byChantier}</div>
          {[...chans].sort((a, b) => b[1].min - a[1].min).map(([k, v]) => <Row key={k} a={k} c={`${v.days.size} ${t.days}`} b={fmtDur(v.min)} />)}</div>
        <div className="card"><div className="h-sec">{t.byDay}</div>
          {[...days].sort().map(([d, v]) => <Row key={d} a={parseDate(d).toLocaleDateString(t.locale, { weekday: 'short', day: 'numeric', month: 'short' })} b={fmtDur(v)} />)}</div>
      </>) : <Simple tb={tab === 'materials' ? itemsT : prepT} />}

      {!cur.empty && (
        <div className="grid grid-cols-3 gap-2">
          <button className="btn-ghost !px-1 text-xs" disabled={busy} onClick={() => run('pdf')}>{t.exportPdf}</button>
          <button className="btn-ghost !px-1 text-xs" disabled={busy} onClick={() => run('xlsx')}>{t.exportXlsx}</button>
          <button className="btn-ghost !px-1 text-xs" disabled={busy} onClick={() => run('csv')}>{t.exportCsv}</button>
        </div>)}

      <div className="card space-y-2"><div className="h-sec">{t.dailyReport}</div>
        <input aria-label={t.date} type="date" value={repDate} onChange={e => e.target.value && setRepDate(e.target.value)} />
        <button className="btn-primary w-full" disabled={busy} onClick={daily}>{t.makeReport}</button></div>
      {msg && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  )
}
