import { useI18n } from '../lib/i18n'
import { addDays } from '../lib/time'
export default function DateBar({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="card flex items-center gap-2">
      <button className="btn-ghost w-12 px-0" aria-label="-1" onClick={() => setDate(addDays(date, -1))}>‹</button>
      <div className="flex-1"><label htmlFor="forDate">{t.forDate}</label><input id="forDate" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></div>
      <button className="btn-ghost w-12 px-0" aria-label="+1" onClick={() => setDate(addDays(date, 1))}>›</button>
    </div>
  )
}
