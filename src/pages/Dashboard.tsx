import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import ActionPanel from '../components/ActionPanel'
import { useEntries, useNow, nowMin } from '../lib/hooks'
import { fmtDate, fmtDur, phaseOf, sumTotals } from '../lib/time'
import { NAV } from '../nav'
import { useItems } from '../lib/hooks2'
import { loadReminders, nextReminders, textOf } from '../lib/notify'
import { useDefaultTexts } from '../lib/useReminders'
import { addDays } from '../lib/time'

export default function Dashboard() {
  const { t } = useI18n()
  const now = useNow()
  const today = fmtDate(now)
  const entries = useEntries(today, today) ?? []
  const open = [...entries].reverse().find(e => !e.endOfDay)
  const current = open ?? entries[entries.length - 1]
  const phase = phaseOf(open ?? (entries.length ? entries[entries.length - 1] : undefined))
  const total = sumTotals(entries, nowMin(now))
  const tmr = addDays(today, 1)
  const prepItems = useItems(null, tmr)
  const todoMat = prepItems.filter(i => i.kind === 'material' && !i.prepared)
  const todoAll = prepItems.filter(i => !i.prepared)
  const rems = loadReminders(); const defaults = useDefaultTexts()
  const upcoming = nextReminders(rems, now, 3)
  const dateStr = now.toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="text-sm capitalize text-slate-500">{dateStr}</div>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div><div className="h-sec">{t.status}</div><div className="font-bold">{t[`ph_${phase}` as 'ph_idle']}</div></div>
          <div><div className="h-sec">{t.chantierToday}</div><div className="truncate font-bold">{current?.chantier || t.noChantier}</div></div>
          <div className="col-span-2">
            <div className="h-sec">{t.hoursToday}</div>
            <div className="text-3xl font-extrabold tabular-nums text-volt-dark dark:text-volt">{fmtDur(total)}{open && <span className="ml-2 text-xs font-semibold uppercase text-emerald-500">{t.running}</span>}</div>
          </div>
        </div>
      </div>
      <ActionPanel />
      <div className="grid gap-3 sm:grid-cols-3">
        <Link to="/tomorrow" className="card block hover:border-volt"><div className="h-sec">{t.dashMaterials}</div>
          {todoMat.length === 0 ? <p className="text-sm text-slate-500">{prepItems.some(i => i.kind === 'material') ? `✓ ${t.allDone}` : t.nothingToPrepare}</p> : (
            <ul className="space-y-1 text-sm">{todoMat.slice(0, 5).map(i => <li key={i.id} className="break-words">• {i.name}{i.qty ? ` – ${t.qtyText(i.qty, i.unit!)}` : ''}</li>)}
              {todoMat.length > 5 && <li className="text-slate-500">+{todoMat.length - 5}</li>}</ul>)}</Link>
        <Link to="/tomorrow" className="card block hover:border-volt"><div className="h-sec">{t.dashTasks}</div>
          <p className="text-sm">{prepItems.length === 0 ? t.noItemsYet : todoAll.length === 0 ? `✓ ${t.allDone}` : t.unfinishedN(todoAll.length)}</p></Link>
        <Link to="/settings" className="card block hover:border-volt"><div className="h-sec">{t.dashNotif}</div>
          {upcoming.length === 0 ? <p className="text-sm text-slate-500">{t.noNotifs}</p> : (
            <ul className="space-y-1 text-sm">{upcoming.map(u => <li key={u.id}><b className="tabular-nums">{u.at.toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' })}</b> {u.at.getDate() === now.getDate() ? t.today_ : u.at.toLocaleDateString(t.locale, { weekday: 'short' })} – {textOf(rems.find(r => r.id === u.id)!, defaults)}</li>)}</ul>)}</Link>
      </div>
      <div>
        <div className="h-sec">{t.quickAccess}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {NAV.filter(n => n.path !== '/').map(n => (
            <Link key={n.path} to={n.path} className="card flex min-h-[72px] items-center gap-3 font-semibold hover:border-volt">
              <span className="text-2xl" aria-hidden>{n.icon}</span><span className="text-sm">{t[n.key]}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
