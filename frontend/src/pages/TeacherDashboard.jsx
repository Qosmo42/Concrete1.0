// Teacher dashboard: every class I teach at a glance, the students who need help (and why),
// copies to grade, deadlines, live classes, chapters to explain again, and class reports (PDF / Excel).
import { Link } from 'react-router-dom'
import BarChart from '../components/BarChart'
import { useFetch } from '../lib/useFetch'
import { SUBJECT_EMOJI } from '../lib/subjects'
import './dashboards.css'

const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })
const when = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const ago = (iso) => {
  if (!iso) return 'jamais'
  const d = Math.floor((Date.now() - new Date(iso)) / 86400000)
  return d <= 0 ? 'aujourd’hui' : d === 1 ? 'hier' : `il y a ${d} j`
}

export function Kpi({ value, label, tone, to }) {
  const body = <><strong>{value ?? '—'}</strong><small>{label}</small></>
  return to ? <Link to={to} className={`db-kpi ${tone || ''}`}>{body}</Link> : <div className={`db-kpi ${tone || ''}`}>{body}</div>
}

export function Exports({ base, label = 'Rapport' }) {
  return (
    <span className="db-exports">
      <a className="btn btn-sm" href={`${base}format=pdf`} download>📄 {label ? `${label} PDF` : 'PDF'}</a>
      <a className="btn btn-sm" href={`${base}format=xlsx`} download>📊 Excel</a>
    </span>
  )
}

// v11: what I publish in each of my subjects, and AI drafts waiting for a teacher's review.
function MySubjects() {
  const { data } = useFetch('/api/teacher/subjects')
  if (!data?.subjects?.length) return null
  return (
    <section className="card stack">
      <h2 className="db-h">Mes matières</h2>
      {!data.restricted && <p className="faint" style={{ margin: 0 }}>Aucune matière ne vous est encore attribuée : vous pouvez publier partout. L’administration peut limiter vos matières.</p>}
      <div className="subject-grid">
        {data.subjects.map((s) => (
          <div key={s.slug} className="card subject-card" style={{ '--subject': s.color }}>
            <span className="subject-card-icon" aria-hidden="true">{SUBJECT_EMOJI[s.slug]}</span>
            <span className="subject-card-body">
              <strong><Link to={`/app/matieres/${s.slug}`}>{s.name}</Link></strong>
              <span className="faint">{s.my_lessons} leçon(s) · {s.my_exercises} exercice(s) · {s.my_questions} question(s) · {s.my_videos} vidéo(s) · {s.my_classes} classe(s)</span>
              {s.to_review > 0 && <span className="badge badge-amber">{s.to_review} leçon(s) rédigée(s) par IA à vérifier</span>}
              <span className="row" style={{ gap: '.35rem', marginTop: '.3rem' }}>
                <Link className="btn btn-sm" to="/admin/programme">Programme</Link>
                <Link className="btn btn-sm" to={`/app/videos?matiere=${s.slug}&ajouter=1`}>＋ Vidéo</Link>
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function TeacherDashboard() {
  const { data, error } = useFetch('/api/teacher/dashboard')
  if (error) return <div className="alert alert-error">{error.message}</div>
  if (!data) return <span className="spinner" />
  const k = data.kpis
  return (
    <div className="stack db" style={{ maxWidth: 1240 }}>
      <header className="page-head">
        <h1>🧑‍🏫 Tableau de bord professeur</h1>
        <p className="muted">Vos matières, vos classes, les élèves à accompagner, les copies à corriger et les rapports à exporter.</p>
      </header>
      <MySubjects />
      {k.classes === 0 ? (
        <div className="card stack" style={{ textAlign: 'center' }}>
          <p style={{ margin: 0 }}>Vous n’avez pas encore de classe.</p>
          <div><Link className="btn btn-primary" to="/app/classes">Créer une classe</Link></div>
        </div>
      ) : (<>
        <section className="db-kpis">
          <Kpi value={k.classes} label="classes" />
          <Kpi value={k.students} label="élèves" />
          <Kpi value={`${k.active7}/${k.students}`} label="actifs cette semaine" />
          <Kpi value={k.score === null ? '—' : `${k.score} %`} label="réussite QCM (30 j)" tone={k.score !== null && k.score < 50 ? 'warn' : ''} />
          <Kpi value={k.to_grade} label="copies à corriger" tone={k.to_grade ? 'info' : ''} to="/app/corrections" />
          <Kpi value={k.at_risk} label="élèves à suivre" tone={k.at_risk ? 'warn' : 'ok'} />
        </section>

        <div className="db-grid">
          <section className="card stack db-span2">
            <h2 className="db-h">Mes classes</h2>
            <div className="db-table-wrap">
              <table className="table db-table">
                <thead><tr><th>Classe</th><th>Élèves</th><th>Actifs 7 j</th><th>QCM</th><th>Devoirs rendus</th><th>À corriger</th><th>À suivre</th><th>Rapport</th></tr></thead>
                <tbody>{data.classes.map((c) => (
                  <tr key={c.id}>
                    <td data-l="Classe"><Link to={`/app/classes/${c.id}`}><strong>{c.name}</strong></Link></td>
                    <td data-l="Élèves">{c.students}</td>
                    <td data-l="Actifs 7 j">{c.active7}</td>
                    <td data-l="QCM">{c.score === null ? '—' : `${c.score} %`}</td>
                    <td data-l="Devoirs rendus">{c.completion === null ? '—' : <span className="db-meter"><span style={{ width: `${c.completion}%` }} /><em>{c.completion} %</em></span>}</td>
                    <td data-l="À corriger">{c.to_grade}</td>
                    <td data-l="À suivre">{c.at_risk ? <span className="badge db-warn">{c.at_risk}</span> : '0'}</td>
                    <td data-l="Rapport"><Exports base={`/api/classes/${c.id}/report?`} label="" /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          <section className="card stack">
            <h2 className="db-h">Activité de mes élèves (14 jours)</h2>
            <BarChart label="Actions d’étude par jour" data={data.days.map((d, i) => ({ key: d, label: day(d), value: data.activity.events[i] }))} height={120} />
            <p className="faint db-note">Leçons, exercices, flashcards et QCM enregistrés par jour.</p>
          </section>

          <section className="card stack">
            <h2 className="db-h">Élèves à accompagner</h2>
            {data.at_risk.length === 0 ? <p className="faint" style={{ margin: 0 }}>Personne à signaler pour l’instant. 👍</p> : (
              <ul className="db-list">{data.at_risk.map((r) => (
                <li key={`${r.class_id}-${r.id}`}>
                  <div><Link to={`/app/u/${r.username}`}><strong>{r.name}</strong></Link> <small className="faint">{r.class_name} · vu {ago(r.last_active)}</small></div>
                  <div className="db-tags">{r.reasons.map((x) => <span key={x} className="badge db-warn">{x}</span>)}</div>
                </li>
              ))}</ul>
            )}
            <p className="faint db-note">Signalé si : inactif {data.rules.inactive_days} jours, moins de {data.rules.score} % aux QCM sur 30 jours, ou {data.rules.missing} devoirs non rendus.</p>
          </section>

          <section className="card stack">
            <h2 className="db-h">Copies à corriger</h2>
            {data.to_grade.length === 0 ? <p className="faint" style={{ margin: 0 }}>Tout est corrigé.</p> : (
              <ul className="db-list">{data.to_grade.map((s) => (
                <li key={s.id}><div><Link to={`/app/devoirs/${s.assignment_id}`}><strong>{s.title}</strong></Link> <small className="faint">{s.class_name}</small></div>
                  <small>{s.student}{s.late && <span className="badge db-warn" style={{ marginInlineStart: '.4rem' }}>en retard</span>} · {when(s.submitted_at)}</small></li>
              ))}</ul>
            )}
          </section>

          <section className="card stack">
            <h2 className="db-h">Cette semaine</h2>
            {data.deadlines.length === 0 && data.live.length === 0 && <p className="faint" style={{ margin: 0 }}>Aucune échéance ni classe en direct prévue.</p>}
            <ul className="db-list">
              {data.live.map((s) => (
                <li key={`l${s.id}`}><div>{s.status === 'live' ? '🔴' : '📅'} <Link to={`/app/classes/${s.class_id}/direct/${s.id}`}><strong>{s.title}</strong></Link></div>
                  <small className="faint">{s.class_name} · {s.status === 'live' ? 'en cours' : when(s.scheduled_at)}</small></li>
              ))}
              {data.deadlines.map((d) => (
                <li key={`d${d.id}`}><div>📝 <Link to={`/app/devoirs/${d.id}`}><strong>{d.title}</strong></Link></div>
                  <small className="faint">{d.class_name} · pour {when(d.due_at)} · {d.handed}/{d.students} rendus</small></li>
              ))}
            </ul>
          </section>

          <section className="card stack">
            <h2 className="db-h">Chapitres à réexpliquer</h2>
            {data.weak_chapters.length === 0 ? <p className="faint" style={{ margin: 0 }}>Pas encore assez de réponses aux QCM.</p> : (
              <ul className="db-list">{data.weak_chapters.map((w) => (
                <li key={w.chapter_id}>
                  <Link to={`/app/chapitre/${w.chapter_id}`}>{w.title}</Link>
                  <div className="db-inline"><span className="db-meter"><span className={w.average < 50 ? 'bad' : ''} style={{ width: `${w.average}%` }} /><em>{w.average} %</em></span>
                    <small className="faint">{w.students} élève(s)</small></div>
                </li>
              ))}</ul>
            )}
          </section>
        </div>
      </>)}
    </div>
  )
}
