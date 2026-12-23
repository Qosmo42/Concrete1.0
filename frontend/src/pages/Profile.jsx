import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { usePrefs } from '../lib/prefs'
import { MassarNotice } from './auth/AuthPages'
import ProfileEditor from '../components/ProfileEditor'

export default function Profile() {
  const { t } = usePrefs()
  const { user, setMe, logout } = useAuth()
  const [form, setForm] = useState(() => user ? {
    full_name: user.full_name, email: user.email || '', school: user.school, class_name: user.class_name,
    massar_code: user.massar_code || '', subject: user.subject, bio: user.bio, contact_email: user.contact_email, phone: user.phone,
  } : null)
  const [pw, setPw] = useState({ current_password: '', new_password: '' })
  const [msg, setMsg] = useState(null)
  const [pwMsg, setPwMsg] = useState(null)

  if (!user) {
    return (
      <div className="empty" style={{ maxWidth: 520 }}>
        <span className="empty-icon">👤</span>
        <p>Connectez-vous pour gérer votre profil et enregistrer votre progression.</p>
        <div className="row"><Link className="btn btn-primary btn-sm" to="/connexion?next=/app/profil">{t('auth.login')}</Link><Link className="btn btn-sm" to="/inscription">{t('auth.noAccount')}</Link></div>
      </div>
    )
  }
  const student = user.role === 'student'
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    const keys = student ? ['full_name', 'email', 'school', 'class_name', 'massar_code'] : ['full_name', 'email', 'school', 'subject', 'bio', 'contact_email', 'phone']
    try {
      setMe(await api.patch('/api/auth/profile', Object.fromEntries(keys.map((k) => [k, form[k]]))))
      setMsg({ type: 'ok', text: 'Profil enregistré.' })
    } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }
  const changePw = async (e) => {
    e.preventDefault()
    try {
      await api.post('/api/auth/password', pw)
      setPw({ current_password: '', new_password: '' })
      setPwMsg({ type: 'ok', text: 'Mot de passe modifié. Vos autres appareils ont été déconnectés.' })
    } catch (err) { setPwMsg({ type: 'error', text: err.message }) }
  }

  return (
    <div className="stack" style={{ maxWidth: 1180, gap: '1.25rem' }}>
      <header className="page-head row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1>{t('auth.profile')}</h1>
          <p className="muted" style={{ margin: 0 }}>{user.username} · <span className="badge badge-cyan">{user.role_label}</span></p>
        </div>
        <button className="btn btn-sm" onClick={logout}>{t('auth.logout')}</button>
      </header>
      <ProfileEditor />
      <h2 className="section-title" style={{ margin: 0 }}>Informations du compte</h2>
      <form className="card stack" onSubmit={save} style={{ maxWidth: 760 }}>
        <div className="form-grid">
          <label className="field">{t('auth.fullName')}<input className="input" required value={form.full_name} onChange={set('full_name')} /></label>
          <label className="field">{t('auth.email')}<input className="input" type="email" value={form.email} onChange={set('email')} /></label>
          <label className="field">{t('auth.school')}<input className="input" value={form.school} onChange={set('school')} /></label>
          {student ? (
            <>
              <label className="field">{t('auth.class')}<input className="input" value={form.class_name} onChange={set('class_name')} /></label>
              <label className="field">{t('auth.massar')} ({t('auth.optional')})<input className="input" value={form.massar_code} onChange={set('massar_code')} /></label>
            </>
          ) : (
            <>
              <label className="field">Matière<input className="input" value={form.subject} onChange={set('subject')} /></label>
              <label className="field">Email de contact (visible par les élèves)<input className="input" type="email" value={form.contact_email} onChange={set('contact_email')} /></label>
              <label className="field">Téléphone (optionnel)<input className="input" value={form.phone} onChange={set('phone')} /></label>
            </>
          )}
        </div>
        {!student && <label className="field">Biographie professionnelle<textarea className="textarea" rows={4} value={form.bio} onChange={set('bio')} /></label>}
        {student && <MassarNotice />}
        {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
        <div><button className="btn btn-primary">{t('auth.save')}</button></div>
      </form>
      <form className="card stack" onSubmit={changePw} style={{ maxWidth: 760 }}>
        <h2 className="section-title" style={{ margin: 0 }}>Changer le mot de passe</h2>
        <div className="form-grid">
          <label className="field">Mot de passe actuel<input className="input" type="password" required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></label>
          <label className="field">{t('auth.newPassword')}<input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></label>
        </div>
        {pwMsg && <div className={`alert alert-${pwMsg.type}`} role="status">{pwMsg.text}</div>}
        <div><button className="btn">Modifier</button></div>
      </form>
    </div>
  )
}
