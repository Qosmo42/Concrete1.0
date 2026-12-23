import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useI18n } from '../lib/i18n'
import { getClient, getConfig, setConfig } from '../lib/supabase'
import { syncAll } from '../lib/sync'

export default function CloudSettings() {
  const { t } = useI18n()
  const [cfg, setCfg] = useState(getConfig()); const [url, setUrl] = useState(cfg?.url ?? ''); const [key, setKey] = useState(cfg?.key ?? '')
  const [session, setSession] = useState<Session | null>(null)
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(Number(localStorage.getItem('ep.lastSync') || 0))
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    let unsub: (() => void) | undefined, dead = false
    void getClient().then(c => {
      if (dead) return; if (!c) { setSession(null); return }
      c.auth.getSession().then(r => !dead && setSession(r.data.session))
      unsub = c.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription.unsubscribe
    })
    return () => { dead = true; unsub?.() }
  }, [cfg])
  useEffect(() => {
    const s = () => setLast(Number(localStorage.getItem('ep.lastSync') || 0)), on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('ep-synced', s); window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('ep-synced', s); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const auth = async (mode: 'in' | 'up') => {
    const c = await getClient(); if (!c) return
    setBusy(true); setMsg(null)
    const { data, error } = mode === 'in' ? await c.auth.signInWithPassword({ email, password: pw }) : await c.auth.signUp({ email, password: pw })
    setBusy(false)
    if (error) setMsg(error.message)
    else if (mode === 'up' && !data.session) setMsg(t.confirmEmail)
    else void run()
  }
  const run = async () => {
    setBusy(true); setMsg(t.syncing)
    const r = await syncAll(); setBusy(false)
    setMsg(r.ok ? t.syncOk : `${t.syncErr}: ${r.error}`)
  }

  return (
    <div className="card space-y-3">
      <div className="h-sec">{t.cloudTitle}</div>
      <p className="text-xs text-slate-500">{t.cloudInfo}</p>
      {!cfg ? (
        <>
          <div><label htmlFor="sb-url">{t.cloudUrl}</label><input id="sb-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoCapitalize="none" /></div>
          <div><label htmlFor="sb-key">{t.cloudKey}</label><input id="sb-key" value={key} onChange={e => setKey(e.target.value)} autoCapitalize="none" /></div>
          <button className="btn-primary w-full" disabled={!url.trim() || !key.trim()} onClick={() => { setConfig({ url: url.trim(), key: key.trim() }); setCfg(getConfig()) }}>{t.cloudSaveCfg}</button>
        </>
      ) : !session ? (
        <>
          <div><label htmlFor="sb-mail">{t.email}</label><input id="sb-mail" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><label htmlFor="sb-pw">{t.password}</label><input id="sb-pw" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" disabled={busy || !email || pw.length < 6} onClick={() => auth('in')}>{t.signIn}</button>
            <button className="btn-ghost" disabled={busy || !email || pw.length < 6} onClick={() => auth('up')}>{t.signUp}</button></div>
          <button className="btn-ghost w-full" onClick={() => { setConfig(null); setCfg(null) }}>{t.cloudClearCfg}</button>
        </>
      ) : (
        <>
          <p className="text-sm">{t.signedAs}: <b>{session.user.email}</b></p>
          <p className="text-xs text-slate-500">{t.lastSync}: {last ? new Date(last).toLocaleString(t.locale) : t.never}</p>
          {!online && <p className="text-xs text-amber-600 dark:text-amber-400">{t.offlineNow}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" disabled={busy} onClick={run}>{t.syncNow}</button>
            <button className="btn-ghost" onClick={async () => { await (await getClient())?.auth.signOut() }}>{t.signOut}</button></div>
        </>
      )}
      {msg && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  )
}
