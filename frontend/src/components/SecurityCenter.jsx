// Account security: connected devices, "log out everywhere", 2FA (TOTP) and email verification.
// Every action is checked again on the server; this panel only calls the API.
import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { usePrefs } from '../lib/prefs'

const when = (iso, lang) => new Date(iso).toLocaleString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

function Devices() {
  const { t, lang } = usePrefs()
  const { refresh } = useAuth()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => api.get('/api/auth/sessions').then((d) => setRows(d.sessions)).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  const revoke = async (s) => { await api.del(`/api/auth/sessions/${s.id}`); if (s.current) refresh(); else load() }
  const all = async () => {
    if (!window.confirm(t('sec.logoutAllConfirm'))) return
    await api.post('/api/auth/logout-all'); refresh()
  }
  return (
    <div className="stack">
      <h3 className="section-title" style={{ margin: 0 }}>{t('sec.devices')}</h3>
      {error && <div className="alert alert-error">{error}</div>}
      {!rows ? <span className="spinner" /> : (
        <ul className="sec-devices">
          {rows.map((s) => (
            <li key={s.id} className={s.current ? 'is-current' : ''}>
              <span className="sec-device-icon" aria-hidden="true">{/Android|iOS/.test(s.device) ? '📱' : '💻'}</span>
              <span className="sec-device-main">
                <strong>{s.device}</strong>{s.current && <span className="badge">{t('sec.thisDevice')}</span>}
                <small className="faint">{t('sec.lastSeen')} : {when(s.last_seen_at, lang)}{s.ip_hint ? ` · ${s.ip_hint}` : ''}</small>
              </span>
              <button className="btn btn-sm" onClick={() => revoke(s)}>{t('sec.revoke')}</button>
            </li>
          ))}
        </ul>
      )}
      <div><button className="btn btn-sm btn-danger" onClick={all}>{t('sec.logoutAll')}</button></div>
    </div>
  )
}

function Codes({ codes }) {
  const { t } = usePrefs()
  return (
    <div className="stack sec-codes">
      <strong>{t('sec.recovery')}</strong>
      <p className="muted" style={{ margin: 0 }}>{t('sec.recoveryHelp')}</p>
      <ol>{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="row">
        <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>📋 Copier</button>
        <button className="btn btn-sm" onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([`Ilmova — codes de secours\n\n${codes.join('\n')}\n`], { type: 'text/plain' }))
          a.download = 'svt-ai-codes-de-secours.txt'; a.click(); URL.revokeObjectURL(a.href)
        }}>⬇ .txt</button>
      </div>
    </div>
  )
}

function TwoFactor() {
  const { t } = usePrefs()
  const { user, refresh } = useAuth()
  const [step, setStep] = useState(null)       // null | 'password' | 'scan' | 'disable' | 'regen'
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [setup, setSetup] = useState(null)
  const [qr, setQr] = useState(null)
  const [codes, setCodes] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = async (fn) => { setBusy(true); setError(null); try { await fn() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const reset = () => { setStep(null); setPassword(''); setCode(''); setSetup(null); setQr(null); setError(null) }

  const start = () => run(async () => {
    const s = await api.post('/api/auth/2fa/setup', { password })
    setSetup(s); setQr(await QRCode.toDataURL(s.uri, { margin: 1, width: 220 })); setStep('scan')
  })
  const enable = () => run(async () => { const r = await api.post('/api/auth/2fa/enable', { code }); setCodes(r.recovery_codes); reset(); refresh() })
  const disable = () => run(async () => { await api.post('/api/auth/2fa/disable', { password, code }); reset(); refresh() })
  const regen = () => run(async () => { const r = await api.post('/api/auth/2fa/recovery-codes', { password }); setCodes(r.recovery_codes); reset() })

  const pwField = <label className="field">{t('sec.currentPassword')}<input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
  const codeField = <label className="field">{t('sec.code')}<input className="input mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} /></label>

  return (
    <div className="stack">
      <h3 className="section-title" style={{ margin: 0 }}>
        {t('sec.mfaTitle')} <span className={`badge ${user.totp_enabled ? 'badge-ok' : ''}`}>{user.totp_enabled ? t('sec.mfaOn') : t('sec.mfaOff')}</span>
      </h3>
      {codes && <Codes codes={codes} />}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!user.totp_enabled && step === null && <div><button className="btn btn-primary btn-sm" onClick={() => setStep('password')}>🔐 {t('sec.mfaSetup')}</button></div>}
      {step === 'password' && <div className="stack">{pwField}<div className="row"><button className="btn btn-primary btn-sm" disabled={busy || !password} onClick={start}>OK</button><button className="btn btn-sm btn-ghost" onClick={reset}>✕</button></div></div>}
      {step === 'scan' && setup && (
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>{t('sec.mfaScan')}</p>
          {qr && <img src={qr} alt="QR code 2FA" width="220" height="220" className="sec-qr" />}
          <code className="sec-secret">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
          <p className="muted" style={{ margin: 0 }}>{t('sec.mfaConfirm')}</p>
          {codeField}
          <div className="row"><button className="btn btn-primary btn-sm" disabled={busy || code.length < 6} onClick={enable}>{t('sec.verify')}</button><button className="btn btn-sm btn-ghost" onClick={reset}>✕</button></div>
        </div>
      )}
      {user.totp_enabled && step === null && (
        <div className="row">
          <button className="btn btn-sm" onClick={() => setStep('regen')}>{t('sec.newCodes')}</button>
          <button className="btn btn-sm btn-danger" onClick={() => setStep('disable')}>{t('sec.mfaDisable')}</button>
        </div>
      )}
      {step === 'disable' && <div className="stack">{pwField}{codeField}<div className="row"><button className="btn btn-danger btn-sm" disabled={busy} onClick={disable}>{t('sec.mfaDisable')}</button><button className="btn btn-sm btn-ghost" onClick={reset}>✕</button></div></div>}
      {step === 'regen' && <div className="stack">{pwField}<div className="row"><button className="btn btn-primary btn-sm" disabled={busy} onClick={regen}>{t('sec.newCodes')}</button><button className="btn btn-sm btn-ghost" onClick={reset}>✕</button></div></div>}
    </div>
  )
}

function EmailStatus() {
  const { t } = usePrefs()
  const { user } = useAuth()
  const [msg, setMsg] = useState(null)
  if (!user.email) return null
  const resend = () => api.post('/api/auth/verify-email/resend').then(() => setMsg({ ok: true, text: t('sec.sent') })).catch((e) => setMsg({ ok: false, text: e.message }))
  return (
    <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
      <span>{t('sec.email')} : <strong>{user.email}</strong></span>
      <span className={`badge ${user.email_verified ? 'badge-ok' : ''}`}>{user.email_verified ? t('sec.emailVerified') : t('sec.emailUnverified')}</span>
      {!user.email_verified && <button className="btn btn-sm" onClick={resend}>{t('sec.resend')}</button>}
      {msg && <span className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</span>}
    </div>
  )
}

export default function SecurityCenter() {
  const { t } = usePrefs()
  const { user } = useAuth()
  if (!user) return null
  return (
    <section className="card stack" id="securite">
      <h2 className="section-title">🛡️ {t('sec.title')}</h2>
      <EmailStatus />
      <TwoFactor />
      <Devices />
    </section>
  )
}
