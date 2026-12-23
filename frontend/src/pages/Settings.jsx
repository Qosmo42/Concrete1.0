import { useState } from 'react'
import { usePrefs } from '../lib/prefs'
import { mascotHidden, setMascotHidden } from '../components/Mascot'
import SecurityCenter from '../components/SecurityCenter'
import ChatPrivacySounds from '../components/ChatPrivacySounds'
import NotificationSettings from '../components/NotificationSettings'
import { useAuth } from '../lib/auth'

export default function Settings() {
  const { t, lang, setLang, theme, setTheme } = usePrefs()
  const [cleared, setCleared] = useState(false)
  const [mascot, setMascot] = useState(() => !mascotHidden())
  const { user } = useAuth()
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <header className="page-head"><h1>{t('settings.title')}</h1></header>
      <section className="card stack">
        <label className="field">
          {t('settings.language')}
          <select className="select" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
          </select>
        </label>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>{t('settings.theme')}</legend>
          <div className="row" style={{ marginTop: '0.35rem' }}>
            {['dark', 'light'].map((v) => (
              <button key={v} className={`btn btn-sm ${theme === v ? 'btn-primary' : ''}`} aria-pressed={theme === v} onClick={() => setTheme(v)}>
                {t(`settings.${v}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="row" style={{ gap: '0.5rem' }}>
          <input type="checkbox" checked={mascot} onChange={(e) => { setMascot(e.target.checked); setMascotHidden(!e.target.checked) }} />
          Afficher Nucléo, la mascotte qui donne des conseils
        </label>
      </section>
      {user && <NotificationSettings />}
      <ChatPrivacySounds />
      <SecurityCenter />
      <section className="card stack">
        <h2 className="section-title">{t('settings.data')}</h2>
        <p className="muted" style={{ margin: 0 }}>
          L’historique de consultation et la conversation en cours sont stockés uniquement dans ce navigateur.
        </p>
        <div className="row">
          <button className="btn btn-sm btn-danger" onClick={() => { localStorage.removeItem('svtai.recent'); sessionStorage.removeItem('svtai.chat'); setCleared(true) }}>
            {t('settings.clear')}
          </button>
          {cleared && <span className="alert alert-ok" role="status">{t('settings.cleared')}</span>}
        </div>
      </section>
    </div>
  )
}
