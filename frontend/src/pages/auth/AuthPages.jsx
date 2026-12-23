import { useEffect, useState } from 'react'
import { useSubjects } from '../../lib/subjects'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Credits, Logo } from '../../components/Brand'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { usePrefs } from '../../lib/prefs'
import './auth.css'

function Shell({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <div className="auth-bg" aria-hidden="true" />
      <main className="card auth-card">
        <Logo />
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {children}
      </main>
      <Credits className="auth-credits" />
    </div>
  )
}

const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : null)

export function LoginPage() {
  const { t } = usePrefs()
  const { login, loginMfa, user, sessionExpired } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [form, setForm] = useState({ username: '', password: '', remember: true })
  const [mfa, setMfa] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [cfg, setCfg] = useState(null)
  useEffect(() => { api.get('/api/auth/config').then(setCfg).catch(() => {}) }, [])

  const go = (u) => navigate(safeNext(params.get('next')) || (u?.role === 'student' ? '/app' : '/admin'), { replace: true })
  useEffect(() => { if (user) go(user) }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      if (mfa) await loginMfa(code)
      else if ((await login(form.username, form.password, form.remember)).mfa) setMfa(true)
    } catch (err) {
      setError(err.message)
      if (mfa && err.status === 401 && /expirée|Recommencez/.test(err.message)) { setMfa(false); setCode('') }
    } finally { setBusy(false) }
  }
  if (mfa) {
    return (
      <Shell title={t('sec.mfaTitle')} subtitle={t('sec.mfaPrompt')}>
        <form className="stack" onSubmit={submit}>
          <label className="field">{t('sec.code')}
            <input className="input mfa-code" inputMode="numeric" autoComplete="one-time-code" autoFocus required maxLength={12}
              value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
          </label>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : t('sec.verify')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setMfa(false); setCode(''); setError(null) }}>{t('auth.backLogin')}</button>
        </form>
      </Shell>
    )
  }
  return (
    <Shell title={t('auth.login')} subtitle={t('auth.loginSub')}>
      {(sessionExpired || params.get('expired')) && <div className="alert" role="status">⏱ {t('sec.expired')}</div>}
      {params.get('reset') === 'mfa' && <div className="alert alert-ok" role="status">{t('sec.resetMfa')}</div>}
      <form className="stack" onSubmit={submit}>
        <label className="field">{t('auth.identifier')}
          <input className="input" autoComplete="username" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </label>
        <label className="field">{t('auth.password')}
          <input className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        <label className="row" style={{ gap: '0.5rem' }}>
          <input type="checkbox" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} />
          {t('sec.remember')}
        </label>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : t('auth.login')}</button>
      </form>
      <div className="auth-links">
        <Link to="/mot-de-passe-oublie">{t('auth.forgot')}</Link>
        {cfg?.registration_open && <Link to="/inscription">{t('auth.noAccount')}</Link>}
        <Link to="/app" className="faint">{t('auth.continueGuest')}</Link>
      </div>
    </Shell>
  )
}

export function MassarNotice() {
  const { t } = usePrefs()
  return <div className="alert massar-note">🔒 {t('auth.massarNote')}</div>
}

export function RegisterPage() {
  const { t } = usePrefs()
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', username: '', email: '', password: '', password2: '', school: 'Lycée Qualifiant Aït Asem', class_name: '', massar_code: '', branch: '' })
  const { branches } = useSubjects()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    if (form.password !== form.password2) return setError(t('auth.mismatch'))
    setBusy(true); setError(null)
    try {
      const { password2: _p, ...data } = form
      await register(data)
      navigate('/app', { replace: true })
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <Shell title={t('auth.register')} subtitle={t('auth.registerSub')}>
      <form className="stack" onSubmit={submit}>
        <div className="form-2">
          <label className="field">{t('auth.fullName')} *<input className="input" required autoComplete="name" value={form.full_name} onChange={set('full_name')} /></label>
          <label className="field">{t('auth.username')} *<input className="input" required autoComplete="username" pattern="[A-Za-z0-9._\-]{3,40}" title="3 à 40 caractères : lettres, chiffres, . _ -" value={form.username} onChange={set('username')} /></label>
          <label className="field">{t('auth.email')} <span className="faint">({t('auth.optionalReset')})</span><input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} /></label>
          <label className="field">{t('auth.school')}<input className="input" value={form.school} onChange={set('school')} /></label>
          <label className="field">{t('auth.class')}<input className="input" placeholder="2BAC PC 1" value={form.class_name} onChange={set('class_name')} /></label>
          <label className="field">Filière du BAC
            <select className="input" value={form.branch} onChange={set('branch')}>
              <option value="">— Je choisirai plus tard —</option>
              {branches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
            </select>
          </label>
          <label className="field">{t('auth.massar')} <span className="faint">({t('auth.optional')})</span><input className="input" autoComplete="off" value={form.massar_code} onChange={set('massar_code')} /></label>
          <label className="field">{t('auth.password')} *<input className="input" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} /></label>
          <label className="field">{t('auth.password2')} *<input className="input" type="password" required minLength={8} autoComplete="new-password" value={form.password2} onChange={set('password2')} /></label>
        </div>
        <MassarNotice />
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : t('auth.createAccount')}</button>
      </form>
      <div className="auth-links"><Link to="/connexion">{t('auth.haveAccount')}</Link></div>
    </Shell>
  )
}

export function ForgotPage() {
  const { t } = usePrefs()
  const [email, setEmail] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    try { setResult(await api.post('/api/auth/forgot', { email })) } catch (err) { setError(err.message) }
  }
  return (
    <Shell title={t('auth.forgotTitle')} subtitle={t('auth.forgotSub')}>
      {result ? <div className={`alert ${result.email_enabled ? 'alert-ok' : 'alert-warn'}`} role="status">{result.message}</div> : (
        <form className="stack" onSubmit={submit}>
          <label className="field">{t('auth.email')}<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {error && <div className="alert alert-error">{error}</div>}
          <button className="btn btn-primary">{t('auth.sendLink')}</button>
        </form>
      )}
      <div className="auth-links"><Link to="/connexion">{t('auth.backLogin')}</Link></div>
    </Shell>
  )
}

export function ResetPage() {
  const { t } = usePrefs()
  const { setMe } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const token = params.get('token') || ''
  const invite = params.get('invitation') === '1'
  const [pw, setPw] = useState({ a: '', b: '' })
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    if (pw.a !== pw.b) return setError(t('auth.mismatch'))
    try {
      const me = await api.post('/api/auth/reset', { token, password: pw.a })
      if (me.mfa_required_next_login) return navigate('/connexion?reset=mfa', { replace: true })
      setMe(me)
      navigate(me.user.role === 'student' ? '/app' : '/admin', { replace: true })
    } catch (err) { setError(err.message) }
  }
  return (
    <Shell title={invite ? t('auth.inviteTitle') : t('auth.resetTitle')} subtitle={t('auth.resetSub')}>
      {!token ? <div className="alert alert-error">{t('auth.badLink')}</div> : (
        <form className="stack" onSubmit={submit}>
          <label className="field">{t('auth.newPassword')}<input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></label>
          <label className="field">{t('auth.password2')}<input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></label>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="btn btn-primary">{t('auth.save')}</button>
        </form>
      )}
    </Shell>
  )
}

export function VerifyEmailPage() {
  const { t } = usePrefs()
  const [params] = useSearchParams()
  const [state, setState] = useState({ busy: true, error: null })
  useEffect(() => {
    const token = params.get('token') || ''
    api.post('/api/auth/verify-email', { token })
      .then(() => setState({ busy: false, error: null }))
      .catch((err) => setState({ busy: false, error: err.message }))
  }, [params])
  return (
    <Shell title={t('sec.verifyTitle')}>
      {state.busy ? <span className="spinner" /> : state.error
        ? <div className="alert alert-error" role="alert">{state.error}</div>
        : <div className="alert alert-ok" role="status">✅ {t('sec.verified')}</div>}
      <div className="auth-links"><Link to="/app">Ilmova</Link></div>
    </Shell>
  )
}

// v10.3 — public check of a progress certificate by its code (from the QR code on the printout).
export function VerifyCertificatePage() {
  const { code } = useParams()
  const [state, setState] = useState({ busy: true })
  useEffect(() => {
    api.get(`/api/certificates/verify/${encodeURIComponent(code || '')}`)
      .then((d) => setState({ busy: false, ...d }))
      .catch((err) => setState({ busy: false, error: err.message }))
  }, [code])
  const c = state.certificate
  return (
    <Shell title="Vérification d’une attestation" subtitle={`Code ${String(code || '').toUpperCase()}`}>
      {state.busy ? <span className="spinner" /> : state.error ? <div className="alert alert-error" role="alert">{state.error}</div> : (
        <div className="stack">
          <div className={`alert ${state.valid ? 'alert-ok' : 'alert-error'}`} role="status">
            {state.valid ? '✅ Attestation authentique, délivrée par Ilmova.' : '⛔ Cette attestation a été annulée par l’administration.'}
          </div>
          <dl className="cert-facts">
            <dt>Élève</dt><dd>{c.name}</dd>
            <dt>Chapitre</dt><dd>{c.title}</dd>
            <dt>Réussite</dt><dd>{c.mastery} % sur {c.answered} questions</dd>
            <dt>Date</dt><dd>{new Date(c.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
          </dl>
          <p className="faint" style={{ margin: 0 }}>Attestation de progression calculée automatiquement d’après les QCM faits sur la plateforme. Ce n’est ni un diplôme ni un document officiel du ministère.</p>
        </div>
      )}
      <div className="auth-links"><Link to="/">Ilmova</Link></div>
    </Shell>
  )
}
