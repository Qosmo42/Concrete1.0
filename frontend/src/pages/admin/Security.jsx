// Security dashboard: alerts and abuse attempts (no unnecessary personal data), locked accounts,
// configuration checks and the audit of every API route. Data: /api/admin/security/*.
import { useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'

export const EVENT_LABELS = {
  login_failed: 'Échec de connexion', login_locked: 'Compte mis en pause (trop d’échecs)', mfa_failed: 'Code 2FA incorrect',
  mfa_enabled: '2FA activée', mfa_disabled: '2FA désactivée', new_device: 'Connexion depuis un nouvel appareil',
  session_hijack_suspected: 'Cookie de session réutilisé sur un autre appareil', session_revoked: 'Appareil déconnecté',
  csrf_blocked: 'Requête sans protection CSRF bloquée', origin_blocked: 'Requête d’un autre site bloquée',
  rate_limited: 'Trop de requêtes (limite atteinte)', forbidden: 'Accès refusé', admin_action_denied: 'Élève sur une fonction réservée',
  upload_rejected: 'Fichier refusé', password_changed: 'Mot de passe changé', password_reset: 'Mot de passe réinitialisé',
  logout_all: 'Déconnexion de tous les appareils', email_verified: 'Email vérifié', privilege_escalation_attempt: 'Tentative d’élévation de privilèges',
}
const SEV = { critical: ['🔴', 'Critique'], warning: ['🟠', 'Attention'], info: ['🔵', 'Info'] }

function Stat({ label, value, tone }) {
  return <div className={`card sec-stat ${tone || ''}`}><span className="sec-stat-value">{value}</span><span className="faint">{label}</span></div>
}

export default function Security() {
  const { can } = useAuth()
  const [f, setF] = useState({ severity: '', kind: '', unresolved: false, page: 1, ip_hash: '' })
  const [tab, setTab] = useState('events')
  const ov = useFetch('/api/admin/security/overview')
  const qs = new URLSearchParams({ page: f.page, ...(f.severity && { severity: f.severity }), ...(f.kind && { kind: f.kind }),
    ...(f.unresolved && { unresolved: '1' }), ...(f.ip_hash && { ip_hash: f.ip_hash }) })
  const ev = useFetch(`/api/admin/security/events?${qs}`)
  const routes = useFetch(tab === 'routes' ? '/api/admin/security/routes' : null)
  const reload = () => { ov.reload(); ev.reload() }
  const act = (p) => p.then(reload).catch((e) => window.alert(e.message))
  const o = ov.data

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>🛡️ Centre de sécurité</h1>
        <p className="muted" style={{ margin: 0 }}>
          Alertes et tentatives d’abus détectées par le serveur. Par respect de la vie privée, seules une adresse IP tronquée
          (ex. 41.92.12.x) et une empreinte anonyme sont conservées, 90 jours maximum. Aucun mot de passe, code ni contenu de message.
          Aucun système n’est protégé à 100 % : voyez aussi le rapport de sécurité livré avec la version.
        </p>
      </header>
      {ov.loading && !o ? <Loading /> : ov.error ? <ErrorState error={ov.error} onRetry={ov.reload} /> : (
        <>
          <div className="sec-stats">
            <Stat label="Alertes critiques non traitées" value={o.unresolved_critical} tone={o.unresolved_critical ? 'is-bad' : 'is-ok'} />
            <Stat label="Événements (24 h)" value={Object.values(o.last_24h.by_severity).reduce((a, b) => a + b, 0)} />
            <Stat label="Comptes en pause" value={o.locked_accounts.length} tone={o.locked_accounts.length ? 'is-warn' : ''} />
            <Stat label="Sessions actives" value={o.active_sessions} />
            <Stat label="Équipe avec 2FA" value={`${o.staff_with_2fa}/${o.staff_total}`} tone={o.staff_with_2fa < o.staff_total ? 'is-warn' : 'is-ok'} />
            <Stat label="Routes API sans garde" value={o.routes_review} tone={o.routes_review ? 'is-bad' : 'is-ok'} />
          </div>
          <div className="row" role="tablist">
            {[['events', 'Événements'], ['config', `Configuration (${o.checks_failed} à corriger)`], ['routes', `Routes (${o.routes_total})`], ['locked', 'Comptes en pause']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          {tab === 'config' && (
            <div className="card table-wrap"><table className="table"><tbody>
              {o.checks.map((c) => (
                <tr key={c.id}><td>{c.ok ? '✅' : c.severity === 'info' ? '➖' : c.severity === 'critical' ? '🔴' : '🟠'}</td><td>{c.label}</td><td className="faint">{c.severity}</td></tr>
              ))}
            </tbody></table></div>
          )}

          {tab === 'locked' && (o.locked_accounts.length ? (
            <div className="card table-wrap"><table className="table"><thead><tr><th>Compte</th><th>Rôle</th><th>En pause jusqu’à</th><th /></tr></thead><tbody>
              {o.locked_accounts.map((u) => (
                <tr key={u.id}><td>{u.username}</td><td>{u.role}</td><td>{new Date(u.locked_until).toLocaleString()}</td>
                  <td>{can('security.manage') && <button className="btn btn-sm" onClick={() => act(api.post(`/api/admin/security/users/${u.id}/unlock`))}>Débloquer</button>}</td></tr>
              ))}
            </tbody></table></div>
          ) : <Empty icon="🔓">Aucun compte en pause.</Empty>)}

          {tab === 'routes' && (routes.loading || !routes.data ? <Loading /> : (
            <div className="card table-wrap"><table className="table"><thead><tr><th>Méthode</th><th>Route</th><th>Garde</th><th>Limite</th></tr></thead><tbody>
              {routes.data.routes.map((r) => (
                <tr key={r.method + r.rule} className={r.status === 'review' ? 'is-bad' : ''}>
                  <td><code>{r.method}</code></td><td><code>{r.rule}</code></td>
                  <td>{r.status === 'ok' ? '🔒 ' : r.status === 'public' ? '🌐 ' : '⚠️ '}{r.guard}</td><td className="faint">{r.rate_limit || ''}</td>
                </tr>
              ))}
            </tbody></table></div>
          ))}

          {tab === 'events' && (
            <>
              <div className="users-toolbar">
                <select className="select" value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value, page: 1 })} aria-label="Gravité">
                  <option value="">Toutes gravités</option><option value="critical">Critique</option><option value="warning">Attention</option><option value="info">Info</option>
                </select>
                <select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, page: 1 })} aria-label="Type">
                  <option value="">Tous les types</option>
                  {Object.entries(EVENT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <label className="row" style={{ gap: '0.35rem' }}><input type="checkbox" checked={f.unresolved} onChange={(e) => setF({ ...f, unresolved: e.target.checked, page: 1 })} />Non traitées</label>
                {f.ip_hash && <button className="btn btn-sm" onClick={() => setF({ ...f, ip_hash: '', page: 1 })}>Source {f.ip_hash.slice(0, 6)}… ✕</button>}
                {can('security.manage') && <button className="btn btn-sm" onClick={() => act(api.post('/api/admin/security/events/resolve-all'))}>Tout marquer traité</button>}
              </div>
              {o.top_sources.length > 0 && (
                <div className="card stack"><strong>Sources les plus actives (24 h, hors info)</strong>
                  <div className="row" style={{ flexWrap: 'wrap' }}>{o.top_sources.map((s) => (
                    <button key={s.ip_hash} className="btn btn-sm" onClick={() => setF({ ...f, ip_hash: s.ip_hash, page: 1 })}>{s.ip_hint || 'inconnue'} · {s.count}</button>
                  ))}</div>
                </div>
              )}
              {ev.loading && !ev.data ? <Loading /> : ev.error ? <ErrorState error={ev.error} onRetry={ev.reload} /> : !ev.data.events.length ? <Empty icon="🛡️">Aucun événement.</Empty> : (
                <div className="card table-wrap">
                  <table className="table">
                    <thead><tr><th>Date</th><th>Gravité</th><th>Événement</th><th>Compte</th><th>Requête</th><th>Réseau</th><th>Détails</th><th /></tr></thead>
                    <tbody>{ev.data.events.map((e) => (
                      <tr key={e.id} style={{ opacity: e.resolved ? 0.55 : 1 }}>
                        <td className="faint">{new Date(e.created_at).toLocaleString()}</td>
                        <td>{SEV[e.severity]?.[0]} {SEV[e.severity]?.[1]}</td>
                        <td>{EVENT_LABELS[e.kind] || e.kind}</td>
                        <td>{e.user || '—'}</td>
                        <td className="faint"><code>{e.method} {e.path}</code></td>
                        <td className="faint">{e.ip_hint}</td>
                        <td className="faint" style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>{e.details}</td>
                        <td>{!e.resolved && can('security.manage') && <button className="btn btn-sm" onClick={() => act(api.post(`/api/admin/security/events/${e.id}/resolve`))}>Traité</button>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {ev.data.pages > 1 && (
                    <div className="pager">
                      <button className="btn btn-sm" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>←</button>
                      <span className="faint">{f.page} / {ev.data.pages}</span>
                      <button className="btn btn-sm" disabled={f.page >= ev.data.pages} onClick={() => setF({ ...f, page: f.page + 1 })}>→</button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
