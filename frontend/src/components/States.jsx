import { usePrefs } from '../lib/prefs'

export function Loading({ lines = 3 }) {
  const { t } = usePrefs()
  return (
    <div className="stack" aria-busy="true" aria-label={t('common.loading')}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 72 }} />
      ))}
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  const { t } = usePrefs()
  return (
    <div className="alert alert-error row" role="alert" style={{ justifyContent: 'space-between' }}>
      <span>{error?.message || 'Erreur'}</span>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>{t('common.retry')}</button>}
    </div>
  )
}

export function Empty({ icon = '🧪', children, action }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">{icon}</span>
      <p style={{ maxWidth: 520, margin: 0 }}>{children}</p>
      {action}
    </div>
  )
}

export function VerifiedBadge({ verified, origin, by }) {
  const { t } = usePrefs()
  if (verified) return <span className="badge badge-green">✓ {t('common.verified')}{by ? ` · ${by}` : ''}</span>
  if (origin === 'ai_draft') return <span className="badge badge-amber" title={t('common.aiDraftHint')}>🤖 {t('common.aiDraft')}</span>
  return <span className="badge badge-amber">{t('common.unverified')}</span>
}

/** Explains, once per page, what an "AI-written, unverified" item is. */
export function AiDraftNotice() {
  const { t } = usePrefs()
  return <div className="alert alert-warn" role="note">🤖 {t('common.aiDraftHint')}</div>
}

/** Shown on modules that need an account to save results. */
export function LoginPrompt({ children }) {
  const { t } = usePrefs()
  return (
    <div className="alert alert-warn row" style={{ justifyContent: 'space-between' }}>
      <span>{children}</span>
      <span className="row" style={{ gap: '0.4rem' }}>
        <a className="btn btn-sm btn-primary" href="/connexion">{t('auth.login')}</a>
        <a className="btn btn-sm" href="/inscription">{t('auth.noAccount')}</a>
      </span>
    </div>
  )
}
