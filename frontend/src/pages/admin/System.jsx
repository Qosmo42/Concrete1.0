// v9.3 — Système & maintenance : santé du serveur, mode maintenance, outils de nettoyage.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { size } from './Backups'
import { CountUp, Meter } from './ui'

const TABLES = {
  user: 'Comptes', lesson: 'Leçons', question: 'Questions', document: 'Documents', msg_message: 'Messages',
  notification: 'Notifications', audit_log: 'Journal d’audit', security_event: 'Événements sécurité', usage_log: 'Appels IA',
}
const CLEANUP = [
  { task: 'notifications', icon: 'bell', title: 'Vieilles notifications', text: 'Supprime les notifications de plus de 60 jours.' },
  { task: 'usage', icon: 'sparkle', title: 'Historique IA', text: 'Supprime le détail d’utilisation IA de plus de 90 jours.' },
  { task: 'security', icon: 'shield', title: 'Événements de sécurité', text: 'Supprime les événements de plus de 90 jours.' },
  { task: 'attachments', icon: 'paperclip', title: 'Pièces jointes expirées', text: 'Libère l’espace des fichiers envoyés à l’assistant.' },
  { task: 'vacuum', icon: 'refresh', title: 'Optimiser la base', text: 'Compacte la base SQLite (VACUUM). Quelques secondes.' },
]

function Maintenance({ initial, onSaved }) {
  const [on, setOn] = useState(initial.on)
  const [msg, setMsg] = useState(initial.message || '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const save = async (next) => {
    setBusy(true); setNote(null)
    try {
      const r = await api.put('/api/admin/maintenance', { on: next, message: msg })
      setOn(r.maintenance.on); onSaved?.()
      setNote({ ok: true, text: r.maintenance.on ? 'Maintenance activée : seuls les professeurs et admins accèdent au site.' : 'Site rouvert à tous.' })
    } catch (e) { setNote({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  return (
    <section className={`adm-card anim-pop ${on ? 'maint-on' : ''}`}>
      <div className="adm-card-head">
        <h2><Icon name="lock" size={18} /> Mode maintenance</h2>
        <span className={`pill ${on ? 'pill-warn' : 'pill-ok'}`}>{on ? 'Activé' : 'Site ouvert'}</span>
      </div>
      <div className="adm-card-body stack">
        <p className="muted" style={{ margin: 0 }}>Pendant une mise à jour ou une restauration, les élèves voient un écran « Maintenance » ; l’équipe continue de travailler normalement.</p>
        <label className="field">Message affiché aux élèves
          <textarea className="input" rows={2} maxLength={300} value={msg} placeholder="Le site revient dans quelques minutes…" onChange={(e) => setMsg(e.target.value)} />
        </label>
        {note && <div className={`alert ${note.ok ? 'alert-ok' : 'alert-error'}`}>{note.text}</div>}
      </div>
      <div className="adm-card-foot">
        {on && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save(true)}>Mettre à jour le message</button>}
        <button className={`btn btn-sm ${on ? 'btn-primary' : 'btn-danger'}`} disabled={busy} onClick={() => save(!on)}>
          {on ? 'Rouvrir le site' : 'Activer la maintenance'}
        </button>
      </div>
    </section>
  )
}

export default function System() {
  const { can } = useAuth()
  const { data, error, loading, reload } = useFetch('/api/admin/system')
  const [running, setRunning] = useState(null)
  const [results, setResults] = useState({})
  if (loading && !data) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  const d = data
  const usedDisk = d.disk ? d.disk.total - d.disk.free : 0
  const okCount = d.services.filter((s) => s.ok).length
  const run = async (task) => {
    setRunning(task)
    try {
      const r = await api.post('/api/admin/system/cleanup', { task })
      setResults((x) => ({ ...x, [task]: { ok: true, text: r.message } })); reload()
    } catch (e) { setResults((x) => ({ ...x, [task]: { ok: false, text: e.message } })) } finally { setRunning(null) }
  }
  const schemaOk = d.schema >= d.schema_latest
  return (
    <div className="adm-page">
      <div className="adm-head">
        <div>
          <h1>Système & maintenance</h1>
          <p className="muted">État du serveur, services connectés, mode maintenance et nettoyage.</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={reload}><Icon name="refresh" size={16} /> Actualiser</button>
      </div>

      <div className="adm-stats">
        <div className="adm-stat anim-pop"><span>Version</span><strong>v{d.app_version}</strong><small>Python {d.python}</small></div>
        <div className="adm-stat anim-pop"><span>Schéma de la base</span><strong>v{d.schema}</strong><small className={schemaOk ? '' : 'text-warn'}>{schemaOk ? 'à jour' : `mise à niveau v${d.schema_latest} en attente`}</small></div>
        <div className="adm-stat anim-pop"><span>Base de données</span><strong>{size(d.db_size)}</strong><small>Fichiers : {size(d.uploads_size)}</small></div>
        <div className="adm-stat anim-pop"><span>Services actifs</span><strong><CountUp value={okCount} /> / {d.services.length}</strong><small>Temps réel : {d.realtime || '—'}</small></div>
      </div>

      <div className="adm-grid-2">
        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="gear" size={18} /> Santé</h2></div>
          <div className="adm-card-body stack">
            {d.disk && (
              <div>
                <div className="row" style={{ justifyContent: 'space-between' }}><span>Disque</span><span className="faint">{size(usedDisk)} / {size(d.disk.total)}</span></div>
                <Meter value={usedDisk} max={d.disk.total} label="Espace disque utilisé" />
              </div>
            )}
            <ul className="health-list">
              <li className={d.secret_key_ok ? 'ok' : 'bad'}><Icon name={d.secret_key_ok ? 'check' : 'close'} size={16} /> Clé secrète {d.secret_key_ok ? 'solide' : 'trop courte (32 caractères minimum)'}</li>
              <li className={d.last_backup ? 'ok' : 'warn'}><Icon name={d.last_backup ? 'check' : 'clock'} size={16} />
                {d.last_backup ? <>Dernière sauvegarde : {new Date(d.last_backup.created_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</> : 'Aucune sauvegarde pour l’instant'}
                {can('system.backup') && <Link to="/admin/sauvegardes" className="health-link">Gérer</Link>}
              </li>
              <li className="ok"><Icon name="key" size={16} /> {d.settings_overrides} réglage(s) modifié(s) depuis l’admin
                {can('integrations.manage') && <Link to="/admin/integrations" className="health-link">Voir</Link>}</li>
              <li className="ok"><Icon name="clock" size={16} /> Fuseau horaire : {d.timezone || '—'}</li>
            </ul>
          </div>
        </section>

        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="plug" size={18} /> Services</h2></div>
          <div className="adm-card-body">
            <ul className="svc-list">
              {d.services.map((s, i) => (
                <li key={s.name} className="anim-row" style={{ '--i': i }}>
                  <span className={`dot ${s.ok ? 'dot-ok' : s.optional ? 'dot-off' : 'dot-bad'}`} aria-hidden="true" />
                  <span>{s.name}</span>
                  <span className="faint">{s.ok ? 'actif' : s.optional ? 'non configuré (optionnel)' : 'à configurer'}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <Maintenance initial={d.maintenance} onSaved={reload} />

      <section className="adm-card anim-pop">
        <div className="adm-card-head"><h2><Icon name="table" size={18} /> Contenu de la base</h2></div>
        <div className="adm-card-body">
          <div className="table-counts">
            {Object.entries(d.tables).map(([k, v], i) => (
              <div key={k} className="anim-row" style={{ '--i': i }}><strong><CountUp value={v} /></strong><span>{TABLES[k] || k}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="adm-card anim-pop">
        <div className="adm-card-head"><h2><Icon name="trash" size={18} /> Nettoyage</h2></div>
        <div className="adm-card-body">
          <div className="cleanup-grid">
            {CLEANUP.map((c) => (
              <div key={c.task} className="quick-action cleanup">
                <Icon name={c.icon} size={20} />
                <div><strong>{c.title}</strong><small>{c.text}</small>
                  {results[c.task] && <small className={results[c.task].ok ? 'text-ok' : 'text-bad'}>{results[c.task].text}</small>}
                </div>
                <button className="btn btn-ghost btn-sm" disabled={!!running} onClick={() => run(c.task)}>{running === c.task ? <span className="spinner" /> : 'Lancer'}</button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
