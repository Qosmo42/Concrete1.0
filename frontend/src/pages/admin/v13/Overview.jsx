// v13: vue d'ensemble de l'administration — uniquement des chiffres réels lus dans la base.
import { Link } from 'react-router-dom'
import { useAuth } from '../../../lib/auth'
import { useFetch } from '../../../lib/useFetch'
import { ErrorState, Loading } from '../../../components/States'

export const fmtBytes = (n) => (n == null ? '—' : n > 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} Go` : n > 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} Mo` : `${Math.round(n / 1024)} Ko`)
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—')

export function Kpi({ value, label, to }) {
  const body = <><strong>{value ?? '—'}</strong><span>{label}</span></>
  return to ? <Link to={to} className="card v13-kpi">{body}</Link> : <div className="card v13-kpi">{body}</div>
}

export default function Overview() {
  const { data, error, reload } = useFetch('/api/admin/overview')
  const { can } = useAuth()
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const c = data.counts
  return (
    <div className="stack">
      <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div><h1 style={{ margin: 0 }}>Vue d’ensemble</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Chiffres réels de la base (aucune estimation).</p></div>
        <button className="btn btn-sm" onClick={reload}>↻ Actualiser</button>
      </header>
      <section className="v13-kpis">
        <Kpi value={c.students} label="élèves" to="/admin/utilisateurs" />
        <Kpi value={c.teachers} label="professeurs" to="/admin/utilisateurs" />
        <Kpi value={c.staff} label="équipe (admin, éditeurs, modérateurs)" to="/admin/roles" />
        <Kpi value={`${c.lessons_published} / ${c.lessons}`} label="leçons publiées / total" to="/admin/programme" />
        <Kpi value={`${c.pdfs_published} / ${c.pdfs}`} label="PDF publiés / total" to="/admin/bibliotheque-pdf" />
        <Kpi value={`${c.videos_published} / ${c.videos}`} label="vidéos publiées / total" to="/admin/videos" />
        <Kpi value={c.exercises} label="exercices" to="/admin/bibliotheque" />
        <Kpi value={c.bac_exams} label="sujets BAC" to="/admin/archive-bac" />
        <Kpi value={c.exam_papers} label="examens conçus" to="/admin/examens" />
        <Kpi value={c.reports_open} label="signalements ouverts" to="/admin/signalements" />
        <Kpi value={data.ai.requests_30d} label="requêtes IA (30 j)" to="/admin/centre-ia" />
        <Kpi value={data.ai.errors_30d} label="erreurs IA (30 j)" to="/admin/centre-ia" />
      </section>
      <div className="v13-two">
        <section className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Santé du système</h2>
          <ul className="v13-list">{data.health.map((h) => (
            <li key={h.name}><span className="v13-health"><span className={`v13-dot ${h.ok ? 'ok' : h.optional ? 'opt' : ''}`} />{h.name}</span><span className="muted">{h.detail || (h.ok ? 'OK' : h.optional ? 'non configuré' : 'problème')}</span></li>
          ))}</ul>
          <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>Latence IA moyenne (7 j) : {data.performance.ai_latency_ms ? `${data.performance.ai_latency_ms} ms` : '—'}</p>
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Stockage</h2>
          <ul className="v13-list">
            <li><span>Base de données</span><strong>{fmtBytes(data.storage.database)}</strong></li>
            {Object.entries(data.storage.folders).map(([k, v]) => <li key={k}><span>{k}</span><span>{fmtBytes(v)}</span></li>)}
            {data.storage.disk && <li><span>Disque libre</span><strong>{fmtBytes(data.storage.disk.free)} / {fmtBytes(data.storage.disk.total)}</strong></li>}
          </ul>
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Matières les plus consultées (30 j)</h2>
          {data.popular_subjects.length === 0 ? <p className="muted">Pas encore de consultations enregistrées.</p>
            : <ul className="v13-list">{data.popular_subjects.map((s) => <li key={s.slug}><span>{s.name}</span><strong>{s.views}</strong></li>)}</ul>}
          <h2 style={{ margin: '.5rem 0 0', fontSize: '1.05rem' }}>Leçons les plus vues (30 j)</h2>
          {data.top_lessons.length === 0 ? <p className="muted">Aucune vue enregistrée.</p>
            : <ul className="v13-list">{data.top_lessons.map((l) => <li key={l.id}><Link to={`/app/cours/${l.id}`}>{l.title}</Link><strong>{l.count}</strong></li>)}</ul>}
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Derniers comptes</h2>
          <ul className="v13-list">{data.recent_users.map((u) => <li key={u.id}><span>{u.full_name || u.username} <span className="badge">{u.role}</span></span><span className="muted">{fmtDate(u.created_at)}</span></li>)}</ul>
          {can('audit.view') && <>
            <h2 style={{ margin: '.5rem 0 0', fontSize: '1.05rem' }}>Dernières actions d’administration</h2>
            <ul className="v13-list">{data.recent_actions.map((a, i) => <li key={i}><span><strong>{a.actor}</strong> · {a.action} {a.target && `· ${a.target}`}</span><span className="muted">{fmtDate(a.created_at)}</span></li>)}</ul>
            <Link to="/admin/journal" className="btn btn-sm btn-ghost">Journal complet</Link>
          </>}
        </section>
      </div>
    </div>
  )
}
