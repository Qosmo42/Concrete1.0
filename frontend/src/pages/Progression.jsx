import { Link } from 'react-router-dom'
import BarChart from '../components/BarChart'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'
import './progress.css'

const day = (iso) => new Date(iso).toLocaleDateString('fr-MA', { day: 'numeric', month: 'short' })

function Tile({ label, value, hint }) {
  return (
    <div className="card stat-tile">
      <span className="faint">{label}</span>
      <strong>{value}</strong>
      {hint && <span className="faint">{hint}</span>}
    </div>
  )
}

function ProgressBody() {
  const { current } = useSubjects()
  const { data, error, loading, reload } = useFetch(`/api/progress?subject=${current}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const empty = !data.attempts && !data.lessons_done && !data.flashcards.reviews
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="grid stat-grid">
        <Tile label="Leçons terminées" value={`${data.lessons_done} / ${data.lessons_total}`} />
        <Tile label="QCM réalisés" value={data.attempts} hint={data.average != null ? `moyenne ${data.average} %` : 'aucun pour l’instant'} />
        <Tile label="Série en cours" value={`${data.streak} j`} hint={`record : ${data.best_streak} j`} />
        <Tile label="Flashcards maîtrisées" value={data.flashcards.mastered} hint={`${data.flashcards.studied} carte(s) étudiée(s)`} />
      </div>

      {empty && <Empty icon="📈" action={<Link className="btn btn-sm btn-primary" to="/app/qcm">Faire un premier QCM</Link>}>Votre progression se remplira avec vos vraies activités : leçons terminées, QCM et flashcards. Aucune donnée fictive n’est affichée.</Empty>}

      {!empty && (
        <div className="grid chart-grid">
          <section className="card">
            <h2 className="section-title">Activité des 30 derniers jours</h2>
            <BarChart label="Nombre d’activités par jour" data={data.activity.map((a) => ({ key: a.date, label: day(a.date), value: a.count }))}
              format={(v) => `${v} activité${v > 1 ? 's' : ''}`} />
          </section>
          <section className="card">
            <h2 className="section-title">Scores de vos derniers QCM</h2>
            {data.scores.length ? (
              <BarChart label="Score en pourcentage par QCM" max={100} minSlots={12} color="var(--indigo)"
                data={data.scores.map((s) => ({ key: s.id, axis: day(s.created_at), label: `${day(s.created_at)} · ${s.chapter || (s.mode === 'exam' ? 'Simulation BAC' : 'Plusieurs chapitres')}`, value: s.percent }))}
                format={(v) => `${v} %`} />
            ) : <p className="faint">Aucun QCM pour l’instant.</p>}
          </section>
        </div>
      )}

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Maîtrise par chapitre</h2>
        <p className="faint" style={{ margin: 0 }}>Part de bonnes réponses, en ne gardant que votre dernière réponse à chaque question.</p>
        <div className="mastery">
          {data.chapters.map((c) => (
            <div key={c.id} className="mastery-row">
              <span className="mastery-title">{c.title}</span>
              <span className="mastery-bar" aria-hidden="true">
                {c.mastery && <span style={{ width: `${c.mastery.percent}%`, background: c.mastery.percent >= 60 ? 'var(--green)' : 'var(--amber)' }} />}
              </span>
              <span className="mastery-val">{c.mastery ? `${c.mastery.percent} % (${c.mastery.correct}/${c.mastery.answered})` : '—'}</span>
              <span className="faint mastery-lessons">{c.lessons_done}/{c.lessons_total} leçon(s)</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Badges</h2>
        <div className="row" style={{ gap: '0.5rem' }}>
          {data.badges.map((b) => (
            <span key={b.id} className={`badge ${b.earned ? 'badge-green' : ''}`} style={b.earned ? undefined : { opacity: 0.5 }}>
              {b.earned ? '🏅' : '🔒'} {b.label}
            </span>
          ))}
        </div>
      </section>

      {data.recent.length > 0 && (
        <section className="card">
          <h2 className="section-title">Historique des QCM</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Chapitre</th><th>Mode</th><th>Score</th><th>Durée</th></tr></thead>
              <tbody>
                {data.recent.map((a) => (
                  <tr key={a.id}>
                    <td>{new Date(a.created_at).toLocaleString('fr-MA')}</td>
                    <td>{a.chapter || (a.mode === 'exam' ? 'Simulation BAC' : 'Plusieurs chapitres')}</td>
                    <td>{{ practice: 'Entraînement', exam: 'Examen', review: 'Erreurs' }[a.mode]}</td>
                    <td>{a.score}/{a.total} ({a.percent} %)</td>
                    <td>{a.duration_s < 60 ? `${a.duration_s} s` : `${Math.round(a.duration_s / 60)} min`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

export default function Progression() {
  const { user, loading } = useAuth()
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Progression</h1>
        <p className="muted">Votre suivi par matière, calculé uniquement à partir de vos vraies activités sur la plateforme.</p>
        {user && <SubjectSwitcher compact />}
      </header>
      {loading ? <Loading /> : user ? <ProgressBody /> : <LoginPrompt>Connectez-vous pour suivre votre progression.</LoginPrompt>}
    </div>
  )
}
