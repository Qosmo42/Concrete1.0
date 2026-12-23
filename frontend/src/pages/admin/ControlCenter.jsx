// Admin control centre: who uses the platform, what is being studied, what waits for review,
// security and system health. Aggregated figures only (no names, no message content).
import { Link } from 'react-router-dom'
import BarChart from '../../components/BarChart'
import Icon from '../../components/Icon'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { Exports, Kpi } from '../TeacherDashboard'
import '../dashboards.css'

const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const ROLE = { student: 'Élèves', professor: 'Professeurs', admin: 'Administrateurs', super_admin: 'Super admins' }
const SERIES = [['study', 'Actions d’étude', 'var(--cyan)'], ['quizzes', 'QCM passés', 'var(--indigo)'], ['messages', 'Messages envoyés', '#f59e0b'], ['signups', 'Nouveaux comptes', '#22c55e']]

export default function ControlCenter() {
  const { data, error } = useFetch('/api/admin/dashboard')
  const { can } = useAuth()
  if (error) return <div className="alert alert-error">{error.message}</div>
  if (!data) return <span className="spinner" />
  const { users: u, content: c, teaching: t, system: s } = data
  const pending = data.review.filter((r) => r.count > 0 && (r.link !== '/admin/securite' || can('security.view')))
  return (
    <div className="stack db">
      <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.6rem' }}>
        <div>
          <h1 style={{ margin: 0 }}>Centre de contrôle</h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>Chiffres agrégés de la plateforme. Aucune donnée personnelle ni contenu de message.</p>
        </div>
        <Exports base="/api/admin/report?" label="Rapport" />
      </header>

      <nav className="quick-actions" aria-label="Actions rapides">
        {[['/admin/import', 'upload', 'Importer des leçons', 'JSON, fichier ou IA'],
          ['/admin', 'file', 'Ajouter des documents', 'PDF, Word, photos'],
          ['/admin/programme', 'book', 'Programme & leçons', 'Relire, publier'],
          can('integrations.manage') && ['/admin/integrations', 'key', 'Intégrations & API', 'Clés OpenRouter, Gemini…'],
          can('system.backup') && ['/admin/sauvegardes', 'archive', 'Sauvegardes', 'Exporter, restaurer'],
          can('system.manage') && ['/admin/systeme', 'gear', 'Système', 'Santé, maintenance'],
          can('support.manage') && ['/admin/support', 'chat', 'Aide & support', 'Demandes, FAQ'],
          ['/admin/utilisateurs', 'users', 'Utilisateurs', 'Comptes et rôles']].filter(Boolean).map(([to, icon, label, sub]) => (
          <Link key={to} to={to} className="quick-action"><span className="qa-icon"><Icon name={icon} size={20} /></span><span>{label}<small>{sub}</small></span></Link>
        ))}
      </nav>

      <section className="db-kpis">
        <Kpi value={u.total} label="comptes" to="/admin/utilisateurs" />
        <Kpi value={u.active.day} label="actifs aujourd’hui" />
        <Kpi value={u.active.week} label="actifs 7 jours" />
        <Kpi value={u.active.month} label="actifs 30 jours" />
        <Kpi value={u.new7} label="nouveaux (7 j)" />
        <Kpi value={pending.reduce((n, r) => n + r.count, 0)} label="éléments à traiter" tone={pending.length ? 'warn' : 'ok'} />
      </section>

      <div className="db-grid">
        <section className="card stack db-span2">
          <h2 className="db-h">À traiter</h2>
          {pending.length === 0 ? <p className="faint" style={{ margin: 0 }}>Rien en attente. ✅</p> : (
            <ul className="db-list db-review">{pending.map((r) => (
              <li key={r.label} className="db-row"><span>{r.label}</span><span className="badge db-warn">{r.count}</span><Link className="btn btn-sm" to={r.link}>Ouvrir</Link></li>
            ))}</ul>
          )}
        </section>

        {SERIES.map(([key, label, color]) => (
          <section key={key} className="card stack">
            <h2 className="db-h">{label} <small className="faint">30 jours · {data.series[key].reduce((a, b) => a + b, 0)}</small></h2>
            <BarChart label={`${label} par jour`} color={color} height={110} data={data.days.map((d, i) => ({ key: d, label: day(d), value: data.series[key][i] }))} />
          </section>
        ))}

        <section className="card stack">
          <h2 className="db-h">Comptes par rôle</h2>
          <ul className="db-list">{Object.entries(u.roles).map(([r, n]) => (
            <li key={r} className="db-row"><span>{ROLE[r] || r}</span><span className="db-meter"><span style={{ width: `${Math.round(100 * n / Math.max(1, u.total))}%` }} /><em>{n}</em></span></li>
          ))}</ul>
        </section>

        <section className="card stack">
          <h2 className="db-h">Contenu</h2>
          <dl className="db-dl">
            <dt>Leçons publiées</dt><dd>{c.lessons} <small className="faint">({c.lessons_draft} brouillons)</small></dd>
            <dt>Questions de QCM</dt><dd>{c.questions} <small className="faint">({c.questions_unverified} non vérifiées)</small></dd>
            <dt>Exercices</dt><dd>{c.exercises}</dd>
            <dt>Documents</dt><dd>{c.documents}{c.documents_failed ? <small className="faint"> ({c.documents_failed} en échec)</small> : null}</dd>
            <dt>Vidéos</dt><dd>{c.videos}{c.videos_pending ? <small className="faint"> ({c.videos_pending} à vérifier)</small> : null}</dd>
            <dt>Dictionnaire</dt><dd>{c.terms} termes</dd>
          </dl>
        </section>

        <section className="card stack">
          <h2 className="db-h">Enseignement (30 jours)</h2>
          <dl className="db-dl">
            <dt>Classes actives</dt><dd>{t.classes}</dd>
            <dt>Devoirs créés</dt><dd>{t.assignments30}</dd>
            <dt>Copies rendues</dt><dd>{t.submissions30}</dd>
            <dt>Classes en direct</dt><dd>{t.live30} <small className="faint">({t.live_upcoming} prévues)</small></dd>
            <dt>Appels</dt><dd>{t.calls30}</dd>
            <dt>Ilmova Points gagnés</dt><dd>{t.points30}</dd>
          </dl>
        </section>

        <section className="card stack">
          <h2 className="db-h">Chapitres les plus travaillés</h2>
          {data.top_chapters.length === 0 ? <p className="faint" style={{ margin: 0 }}>Pas encore de QCM ce mois-ci.</p> : (
            <ul className="db-list">{data.top_chapters.map((x) => {
              const top = data.top_chapters[0].answers || 1
              return <li key={x.title} className="db-row"><span>{x.title}</span><span className="db-meter"><span style={{ width: `${Math.round(100 * x.answers / top)}%` }} /><em>{x.answers}</em></span></li>
            })}</ul>
          )}
        </section>

        {data.security && (
          <section className="card stack">
            <h2 className="db-h">Sécurité (7 jours)</h2>
            <dl className="db-dl">
              <dt>Critiques</dt><dd className={data.security.critical ? 'db-bad' : ''}>{data.security.critical}</dd>
              <dt>Avertissements</dt><dd>{data.security.warning}</dd>
              <dt>Informations</dt><dd>{data.security.info}</dd>
              <dt>Alertes non traitées</dt><dd>{data.security.unresolved}</dd>
              <dt>Comptes bloqués</dt><dd>{data.security.blocked_users}</dd>
            </dl>
            <Link className="btn btn-sm" to="/admin/securite">Tableau de sécurité →</Link>
          </section>
        )}

        {data.ai && (
          <section className="card stack">
            <h2 className="db-h">Assistant IA (30 jours)</h2>
            <dl className="db-dl">
              <dt>Requêtes</dt><dd>{data.ai.requests}</dd>
              <dt>Erreurs</dt><dd className={data.ai.errors ? 'db-bad' : ''}>{data.ai.errors}</dd>
              <dt>Jetons utilisés</dt><dd>{data.ai.tokens.toLocaleString('fr-FR')}</dd>
            </dl>
            {can('ai.configure') && <Link className="btn btn-sm" to="/admin/ia">IA et utilisation →</Link>}
          </section>
        )}

        <section className="card stack">
          <h2 className="db-h">Système</h2>
          <dl className="db-dl">
            <dt>Base de données</dt><dd>{s.db_mb ?? '—'} Mo</dd>
            <dt>Fichiers envoyés</dt><dd>{s.uploads_mb} Mo</dd>
            <dt>Schéma</dt><dd className={s.schema < s.schema_latest ? 'db-bad' : ''}>v{s.schema} / v{s.schema_latest}</dd>
            <dt>Sauvegardes</dt><dd>{s.backups}{s.last_backup ? <small className="faint"> · dernière {new Date(s.last_backup).toLocaleDateString('fr-FR')}</small> : null}</dd>
            <dt>Python</dt><dd>{s.python}</dd>
          </dl>
          <p className="faint db-note">Une sauvegarde vérifiée est faite automatiquement avant chaque mise à jour de la base.</p>
        </section>
      </div>
    </div>
  )
}
