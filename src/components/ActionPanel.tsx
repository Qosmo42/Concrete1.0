import { useState } from 'react'
import { useI18n } from '../lib/i18n'
import { FIELD_OF, pressAction, type ActionKind } from '../lib/db'
import { phaseOf } from '../lib/time'
import { useOpenEntry, useRecent } from '../lib/hooks'

const ORDER: ActionKind[] = ['startGreen', 'leaveGreen', 'startChantier', 'finishChantier', 'finishDay']
const STYLE: Record<ActionKind, string> = {
  startGreen: 'bg-emerald-500 text-white hover:bg-emerald-600',
  leaveGreen: 'bg-emerald-800 text-white hover:bg-emerald-900',
  startChantier: 'bg-volt text-slate-900 hover:bg-volt-dark',
  finishChantier: 'bg-orange-500 text-white hover:bg-orange-600',
  finishDay: 'bg-slate-700 text-white hover:bg-slate-600 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-white',
}

export default function ActionPanel() {
  const { t } = useI18n()
  const open = useOpenEntry()
  const recent = useRecent()
  const [name, setName] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const phase = phaseOf(open)
  // while a chantier is open, the name field shows it
  const shown = open?.chantier && !name ? open.chantier : name

  const run = async (k: ActionKind) => {
    const existing = open?.[FIELD_OF[k]]
    if (existing && !confirm(t.overwriteQ(existing))) return
    const err = await pressAction(k, shown, Boolean(existing))
    setMsg(err ? t[err as 'errAction'] as string : null)
    if (!err && k === 'finishDay') setName('')
  }
  return (
    <div className="card space-y-3">
      <div>
        <label htmlFor="chantier-name">{t.chantierName}</label>
        <input id="chantier-name" list="recent-chantiers" value={shown} onChange={e => setName(e.target.value)} placeholder={t.chantierPh}
          disabled={phase === 'atChantier' || phase === 'returning'} />
        <datalist id="recent-chantiers">{recent.map(r => <option key={r} value={r} />)}</datalist>
        {recent.length > 0 && !(phase === 'atChantier' || phase === 'returning') && (
          <div className="mt-2 flex flex-wrap gap-2" aria-label={t.recent}>
            {recent.slice(0, 5).map(r => (
              <button key={r} type="button" onClick={() => setName(r)}
                className="rounded-full border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700">{r}</button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {ORDER.map(k => (
          <button key={k} onClick={() => run(k)}
            className={`btn min-h-[64px] text-base ${STYLE[k]} ${k === 'finishDay' ? 'col-span-2' : ''}`}>
            {t[`a_${k}` as 'a_startGreen']}
          </button>
        ))}
      </div>
      {msg && <p role="alert" className="rounded-lg bg-red-500/10 p-2 text-sm text-red-600 dark:text-red-400">{msg}</p>}
    </div>
  )
}
