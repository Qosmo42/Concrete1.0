// v13: statistiques avec filtres de dates et export CSV. Que des événements réels enregistrés.
import { useState } from 'react'
import BarChart from '../../../components/BarChart'
import { useFetch } from '../../../lib/useFetch'
import { ErrorState, Loading } from '../../../components/States'
import { Kpi } from './Overview'

const iso = (d) => d.toISOString().slice(0, 10)
const SERIES = [['active_users', 'Utilisateurs actifs', 'var(--cyan)'], ['registrations', 'Inscriptions', '#22c55e'], ['views', 'Consultations de contenu', 'var(--indigo)'], ['study', 'Actions d’étude', '#f59e0b'], ['ai', 'Requêtes IA', '#ec4899']]
const TOPS = [['top_lessons', 'Leçons les plus vues'], ['top_documents_viewed', 'PDF les plus consultés'], ['top_documents_downloaded', 'PDF les plus téléchargés'], ['top_videos', 'Vidéos les plus regardées'], ['top_exercises', 'Exercices les plus tentés']]

export default function AnalyticsCenter() {
  const [from, setFrom] = useState(iso(new Date(Date.now() - 29 * 864e5)))
  const [to, setTo] = useState(iso(new Date()))
  const qs = `from=${from}&to=${to}`
  const { data, error, reload } = useFetch(`/api/admin/analytics/center?${qs}`)
  const preset = (days) => { setFrom(iso(new Date(Date.now() - (days - 1) * 864e5))); setTo(iso(new Date())) }
  const csv = (section) => `/api/admin/analytics/export.csv?section=${section}&${qs}`
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Statistiques</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Événements réellement enregistrés (vues dédoublonnées sur 30 min, téléchargements, tentatives). Les données antérieures à la v13 ne contiennent pas les vues.</p></header>
      <div className="card row" style={{ gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="field">Du<input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field">Au<input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        {[7, 30, 90, 365].map((d) => <button key={d} className="btn btn-sm" onClick={() => preset(d)}>{d} j</button>)}
        <span style={{ flex: 1 }} />
        <a className="btn btn-sm" href={csv('daily')} download>⬇ CSV par jour</a>
        <a className="btn btn-sm" href={csv('monthly')} download>⬇ CSV par mois</a>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <section className="v13-kpis">
            <Kpi value={data.totals.active_users} label="utilisateurs actifs" />
            <Kpi value={data.totals.registrations} label="inscriptions" />
            <Kpi value={data.totals.content_views} label="consultations" />
            <Kpi value={data.totals.study_events} label="actions d’étude" />
            <Kpi value={data.totals.quiz_attempts} label="QCM passés" />
            <Kpi value={data.totals.exam_attempts} label="examens commencés" />
            <Kpi value={data.totals.ai_requests} label="requêtes IA" />
          </section>
          <div className="v13-two">
            {SERIES.map(([k, label, color]) => (
              <section key={k} className="card stack">
                <h2 style={{ margin: 0, fontSize: '1rem' }}>{label}</h2>
                <BarChart label={label} color={color} data={data.days.map((d, i) => ({ key: d, value: data.series[k][i], label: new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) }))} />
              </section>
            ))}
            <section className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1rem' }}>Popularité des matières</h2><a className="btn btn-sm btn-ghost" href={csv('subject_popularity')} download>CSV</a></div>
              {data.subject_popularity.length === 0 ? <p className="muted">Aucune donnée.</p> : <ul className="v13-list">{data.subject_popularity.map((s) => <li key={s.slug}><span>{s.name}</span><strong>{s.count}</strong></li>)}</ul>}
            </section>
          </div>
          <div className="v13-two">
            {TOPS.map(([k, label]) => (
              <section key={k} className="card stack">
                <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1rem' }}>{label}</h2><a className="btn btn-sm btn-ghost" href={csv(k)} download>CSV</a></div>
                {data[k].length === 0 ? <p className="muted">Aucune donnée sur la période.</p> : <ol className="v13-list">{data[k].map((r) => <li key={r.id}><span>{r.title}</span><strong>{r.count}</strong></li>)}</ol>}
              </section>
            ))}
            <section className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1rem' }}>Performance aux examens</h2><a className="btn btn-sm btn-ghost" href={csv('exam_performance')} download>CSV</a></div>
              {data.exam_performance.length === 0 ? <p className="muted">Aucune tentative.</p> : (
                <table className="table"><thead><tr><th>Examen</th><th>Tentatives</th><th>Rendues</th><th>Moy. /20*</th></tr></thead>
                  <tbody>{data.exam_performance.map((r) => <tr key={r.id}><td>{r.title}</td><td>{r.attempts}</td><td>{r.submitted}</td><td>{r.average_20 ?? '—'}</td></tr>)}</tbody></table>
              )}
              <p className="muted" style={{ fontSize: '.78rem', margin: 0 }}>* moyenne des notes que les élèves se sont attribuées avec le barème (auto-évaluation).</p>
            </section>
          </div>
          {data.monthly.length > 1 && (
            <section className="card" style={{ overflowX: 'auto' }}>
              <h2 style={{ margin: '0 0 .5rem', fontSize: '1rem' }}>Par mois</h2>
              <table className="table"><thead><tr><th>Mois</th><th>Inscriptions</th><th>Actions d’étude</th><th>Consultations</th><th>IA</th></tr></thead>
                <tbody>{data.monthly.map((m) => <tr key={m.month}><td>{m.month}</td><td>{m.registrations}</td><td>{m.study}</td><td>{m.views}</td><td>{m.ai}</td></tr>)}</tbody></table>
            </section>
          )}
        </>
      )}
    </div>
  )
}
