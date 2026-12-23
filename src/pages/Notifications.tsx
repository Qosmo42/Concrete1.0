import { useEffect, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { applySchedule, DEFAULT_REMINDERS, isNative, loadPrefs, pendingCount, permission, playSound, requestPermission, savePrefs, sendTest, textOf, type Perm, type Prefs, type Reminder, type SoundId } from '../lib/notify'
import { useDefaultTexts, useReminderState } from '../lib/useReminders'

export default function Notifications() {
  const { t } = useI18n(); const defaults = useDefaultTexts()
  const [list, update] = useReminderState()
  const [perm, setPerm] = useState<Perm>('prompt'); const [count, setCount] = useState(0)
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [draft, setDraft] = useState<{ text: string; time: string; days: number[] } | null>(null)

  const refresh = async () => { setPerm(await permission()); setCount(await pendingCount()) }
  useEffect(() => { void refresh() }, [])
  // save, then immediately (re)schedule on the phone and show the result
  const commit = async (l: Reminder[]) => {
    update(l); setErr(null)
    try { await applySchedule(l, defaults, t.appName) } catch (e) { setErr(`${t.notifErr}: ${e instanceof Error ? e.message : JSON.stringify(e)}`) }
    await refresh()
  }
  const change = (id: string, patch: Partial<Reminder>) => commit(list.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const toggleDay = (r: Reminder, d: number) => change(r.id, { days: r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d].sort() })
  const setPref = async (p: Prefs) => { setPrefs(p); savePrefs(p); await commit(list) }
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] // Monday first, matches t.weekdays

  const DayChips = ({ days, on }: { days: number[]; on: (d: number) => void }) => (
    <div className="flex gap-1" role="group" aria-label={t.notifDays}>
      {DAY_ORDER.map((d, i) => <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => on(d)}
        className={`h-10 flex-1 rounded-lg text-xs font-bold ${days.includes(d) ? 'bg-volt text-slate-900' : 'border border-slate-300 dark:border-slate-700'}`}>{t.weekdays[i]}</button>)}
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="h-sec">{t.notifTitle}</div>
        {perm === 'granted' ? <p className="text-sm text-emerald-600 dark:text-emerald-400">✓ {t.notifGranted}</p>
          : perm === 'unsupported' ? <p className="text-sm text-red-500">{t.notifUnsupported}</p>
          : <><button className="btn-primary w-full" onClick={async () => { setPerm(await requestPermission()); await commit(list) }}>{t.notifPermission}</button>
              {perm === 'denied' && <p className="text-sm text-red-500">{t.notifDenied}</p>}</>}
        {isNative() && <p className="text-sm text-slate-500">{t.notifScheduled(count)}</p>}
        <button className="btn-ghost w-full" disabled={perm !== 'granted'} onClick={async () => {
          setErr(null); try { await sendTest(t.appName, t.rem_morning); setMsg(t.notifTestSent) } catch (e) { setErr(`${t.notifErr}: ${e instanceof Error ? e.message : JSON.stringify(e)}`) } }}>{t.notifTest}</button>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}
        <p className="text-xs text-slate-500">{isNative() ? t.notifLimitNative : t.notifLimitWeb}</p>
        {isNative() && <p className="text-xs text-slate-500">{t.notifTip}</p>}
      </div>

      <div className="card space-y-3">
        <div className="h-sec">{t.soundTitle}</div>
        <div><label htmlFor="snd">{t.soundLabel}</label>
          <div className="flex gap-2">
            <select id="snd" value={prefs.sound} onChange={e => { const sound = e.target.value as SoundId; playSound(sound); void setPref({ ...prefs, sound }) }}>
              {(['chime', 'bell', 'alarm', 'none'] as SoundId[]).map(id => <option key={id} value={id}>{t[`snd_${id}` as 'snd_chime']}</option>)}</select>
            <button className="btn-ghost shrink-0" disabled={prefs.sound === 'none'} onClick={() => playSound(prefs.sound)}>▶ {t.listen}</button></div></div>
        <div className="flex items-center gap-3">
          <button aria-pressed={prefs.vibration} aria-label={t.vibrationLabel} onClick={() => setPref({ ...prefs, vibration: !prefs.vibration })}
            className={`h-8 w-14 shrink-0 rounded-full p-1 transition-colors ${prefs.vibration ? 'bg-emerald-500' : 'bg-slate-400'}`}>
            <span className={`block h-6 w-6 rounded-full bg-white transition-transform ${prefs.vibration ? 'translate-x-6' : ''}`} /></button>
          <span className="text-sm font-semibold">{t.vibrationLabel}</span></div>
        <p className="text-xs text-slate-500">{t.soundNote}</p>
      </div>

      {list.map(r => (
        <div key={r.id} className="card space-y-3">
          <div className="flex items-center gap-3">
            <button aria-pressed={r.enabled} aria-label={`${t.notifOn}: ${textOf(r, defaults)}`} onClick={() => change(r.id, { enabled: !r.enabled })}
              className={`h-8 w-14 shrink-0 rounded-full p-1 transition-colors ${r.enabled ? 'bg-emerald-500' : 'bg-slate-400'}`}>
              <span className={`block h-6 w-6 rounded-full bg-white transition-transform ${r.enabled ? 'translate-x-6' : ''}`} /></button>
            <input aria-label={t.notifTime} type="time" value={r.time} className="!w-36" onChange={e => e.target.value && change(r.id, { time: e.target.value })} />
            {!r.builtin && <button className="btn-danger ml-auto w-12 px-0" aria-label={t.delete} onClick={() => { if (confirm(t.confirmDeleteRem)) commit(list.filter(x => x.id !== r.id)) }}>✕</button>}
          </div>
          <div><label htmlFor={`rt-${r.id}`}>{t.notifTextLabel}</label>
            <input id={`rt-${r.id}`} value={r.text ?? ''} placeholder={defaults[r.id] ?? t.notifPlaceholder} onChange={e => update(list.map(x => (x.id === r.id ? { ...x, text: e.target.value } : x)))}
              onBlur={() => commit(list)} /></div>
          <DayChips days={r.days} on={d => toggleDay(r, d)} />
        </div>))}

      {draft ? (
        <div className="card space-y-3"><div className="h-sec">{t.notifNew}</div>
          <input aria-label={t.notifTextLabel} placeholder={t.notifPlaceholder} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} />
          <input aria-label={t.notifTime} type="time" value={draft.time} onChange={e => e.target.value && setDraft({ ...draft, time: e.target.value })} />
          <DayChips days={draft.days} on={d => setDraft({ ...draft, days: draft.days.includes(d) ? draft.days.filter(x => x !== d) : [...draft.days, d] })} />
          {err === 'need' && <p role="alert" className="text-sm text-red-500">{t.notifNeedText}</p>}
          <div className="grid grid-cols-2 gap-2"><button className="btn-ghost" onClick={() => setDraft(null)}>{t.cancel}</button>
            <button className="btn-primary" onClick={async () => {
              if (!draft.text.trim()) { setErr('need'); return }
              await commit([...list, { id: `c_${Date.now()}`, time: draft.time, enabled: true, days: draft.days, text: draft.text.trim() }]); setDraft(null) }}>{t.save}</button></div>
        </div>
      ) : <button className="btn-primary w-full" onClick={() => setDraft({ text: '', time: '08:00', days: [1, 2, 3, 4, 5] })}>+ {t.notifAdd}</button>}
      <button className="btn-ghost w-full" onClick={() => { if (confirm(t.notifReset)) commit(DEFAULT_REMINDERS) }}>{t.notifReset}</button>
    </div>
  )
}
