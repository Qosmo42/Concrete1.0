// v12 — the student's real dashboard: every number comes from GET /api/me/dashboard (no demo data).
// When a block has nothing yet, it says what is missing and links to where to fix it.
import { Link } from 'react-router-dom'
import { useFetch } from '../lib/useFetch'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import { ErrorState, Loading } from './States'

const day = (iso) => iso ? new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : ''
const when = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

function Block({ title, to, link, children }) {
  return (
    <section className="card stack" style={{ gap: '.6rem' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        {to && <Link to={to} className="small">{link || 'Tout voir'} →</Link>}
      </div>
      {children}
    </section>
  )
}

export default function MyDashboard() {
  const { data, error, loading, reload } = useFetch('/api/me/dashboard')
  const { bySlug } = useSubjects()
  if (loading) return <Loading lines={4} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const d = data
  const emo = (s) => SUBJECT_EMOJI[s] || '📘'
  const color = (s) => bySlug?.[s]?.color
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="subject-kpis">
        <div className="card kpi"><span className="kpi-value">{d.stats.lessons_done}</span><span className="muted small">leçons terminées</span></div>
        <div className="card kpi"><span className="kpi-value">{d.stats.study_actions_7d}</span><span className="muted small">activités sur 7 jours</span></div>
        <div className="card kpi"><span className="kpi-value">{d.stats.quiz_percent_30d != null ? `${d.stats.quiz_percent_30d}%` : '—'}</span><span className="muted small">réussite QCM (30 j, {d.stats.quizzes_30d} QCM)</span></div>
        <div className="card kpi"><span className="kpi-value">{d.plan.bac_days_left != null ? d.plan.bac_days_left : '—'}</span><span className="muted small">{d.plan.bac_days_left != null ? 'jours avant le BAC' : <Link to="/app/planning">fixer la date du BAC</Link>}</span></div>
      </div>

      <Block title={d.branch ? `Progression · ${d.branch.name}` : 'Progression par matière'} to="/app/matieres" link={d.branch ? 'Mes matières' : 'Choisir ma filière'}>
        <ul className="dash-list">
          {d.subjects.map((s) => (
            <li key={s.slug} style={{ display: 'block' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <Link to={`/app/matieres/${s.slug}`}>{emo(s.slug)} {s.name}</Link>
                <span className="faint small">{s.lessons_total ? `${s.lessons_done}/${s.lessons_total} leçons` : 'aucune leçon publiée'}{s.quiz_percent != null ? ` · QCM ${s.quiz_percent}%` : ''}</span>
              </div>
              <div className="ilm-meter" style={{ marginTop: 4, "--subject": color(s.slug) }} aria-label={`${s.percent}%`}><span style={{ width: `${s.percent}%` }} /></div>
            </li>
          ))}
        </ul>
      </Block>

      <div className="dash-grid">
        <Block title="Continuer" to="/app/cours" link="Cours">
          {d.next_lessons.length ? (
            <ul className="dash-list">{d.next_lessons.map((l) => <li key={l.lesson_id}><Link to={`/app/cours/${l.lesson_id}`}>{emo(l.subject)} {l.title}</Link><span className="faint small">{l.chapter}</span></li>)}</ul>
          ) : <p className="dash-empty">Pas de leçon suivante : soit tout est terminé, soit aucune leçon n’est encore publiée dans tes matières.</p>}
        </Block>

        <Block title="Devoirs à rendre" to="/app/classes" link="Mes classes">
          {d.assignments.length ? (
            <ul className="dash-list">{d.assignments.map((a) => <li key={a.id}><Link to={`/app/classes/${a.class_id}`}>{emo(a.subject)} {a.title}</Link><span className="faint small">{a.due_at ? `pour ${day(a.due_at)}` : a.class_name}</span></li>)}</ul>
          ) : <p className="dash-empty">Aucun devoir en attente. Les devoirs de tes professeurs apparaissent ici quand tu as rejoint leur classe.</p>}
        </Block>

        <Block title="Classes en direct" to="/app/classes-virtuelles" link="Classes virtuelles">
          {d.live_sessions.length ? (
            <ul className="dash-list">{d.live_sessions.map((s) => <li key={s.id}><Link to={`/app/classes/${s.class_id}/direct/${s.id}`}>{s.status === 'live' ? '🔴' : '🗓️'} {s.title}</Link><span className="faint small">{s.status === 'live' ? 'en direct' : when(s.scheduled_at)}</span></li>)}</ul>
          ) : <p className="dash-empty">Aucune classe en direct programmée.</p>}
        </Block>

        <Block title="Annonces des professeurs" to="/app/classes" link="Mes classes">
          {d.announcements.length ? (
            <ul className="dash-list">{d.announcements.map((p) => <li key={p.id} style={{ display: 'block' }}><Link to={`/app/classes/${p.class_id}`}><strong>{p.title || p.class_name}</strong></Link><div className="faint small">{p.author} · {day(p.at)}</div></li>)}</ul>
          ) : <p className="dash-empty">Pas d’annonce récente.</p>}
        </Block>

        <Block title={`Messages${d.unread_notifications ? ` · ${d.unread_notifications} notification(s)` : ''}`} to="/app/messages" link="Messagerie">
          {d.conversations.length ? (
            <ul className="dash-list">{d.conversations.map((c) => <li key={c.id}><Link to={`/app/messages/${c.id}`}>{c.unread ? '🔵' : '💬'} {c.title || c.other_username}</Link><span className="faint small">{day(c.last_message_at)}</span></li>)}</ul>
          ) : <p className="dash-empty">Aucune conversation. Écris à un professeur depuis la page d’une matière.</p>}
        </Block>

        <Block title="À retravailler" to="/app/revisions" link="Révisions">
          {d.weak_chapters.length ? (
            <ul className="dash-list">{d.weak_chapters.map((c) => <li key={`${c.subject}-${c.chapter_id}`}><Link to={`/app/chapitre/${c.chapter_id}`}>{emo(c.subject)} {c.title}</Link><span className="faint small">{c.percent}%</span></li>)}</ul>
          ) : <p className="dash-empty">Pas encore assez de QCM pour repérer tes points faibles (3 réponses par chapitre minimum).</p>}
        </Block>

        <Block title="Activité récente">
          {d.recent_lessons.length ? (
            <ul className="dash-list">{d.recent_lessons.map((l, i) => <li key={`${l.lesson_id}-${i}`}><Link to={`/app/cours/${l.lesson_id}`}>{emo(l.subject)} {l.title}</Link><span className="faint small">{day(l.at)}</span></li>)}</ul>
          ) : <p className="dash-empty">Aucune leçon ouverte pour l’instant.</p>}
        </Block>

        <Block title="Nouveautés dans mes matières" to="/app/bac" link="Espace BAC">
          {(d.resources.exams.length + d.resources.videos.length + d.resources.documents.length) ? (
            <ul className="dash-list">
              {d.resources.exams.map((e) => <li key={`e${e.id}`}><Link to={`/app/bac/examen/${e.id}`}>{emo(e.subject)} 📝 {e.title}</Link><span className="faint small">{e.year}</span></li>)}
              {d.resources.videos.map((v) => <li key={`v${v.id}`}><Link to={`/app/videos/${v.id}`}>{emo(v.subject)} 🎬 {v.title}</Link></li>)}
              {d.resources.documents.map((x) => <li key={`d${x.id}`}><Link to="/app/documents">{emo(x.subject)} 📄 {x.title}</Link></li>)}
            </ul>
          ) : <p className="dash-empty">Aucun sujet, vidéo ou document publié dans tes matières pour l’instant.</p>}
        </Block>
      </div>
    </div>
  )
}
