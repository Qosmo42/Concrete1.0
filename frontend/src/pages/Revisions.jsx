import { Link } from 'react-router-dom'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'
import './qcm.css'

function RevisionsBody() {
  const { current } = useSubjects()
  const { data, error, loading, reload } = useFetch(`/api/revisions?subject=${current}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const nothingYet = !data.weak_chapters.length && !data.mistake_count && !data.due_flashcards
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div className="card stack" style={{ gap: '0.4rem' }}>
          <span className="eyebrow">Simulation BAC</span>
          <p className="muted" style={{ margin: 0 }}>QCM chronométré sur tout le programme, pondéré comme l’examen national.</p>
          <div><Link className="btn btn-primary btn-sm" to="/app/qcm?mode=exam">Lancer la simulation</Link></div>
        </div>
        <div className="card stack" style={{ gap: '0.4rem' }}>
          <span className="eyebrow">Mes erreurs</span>
          <p style={{ margin: 0 }}><strong style={{ fontSize: '1.5rem' }}>{data.mistake_count}</strong> question(s) ratée(s) à reprendre</p>
          <div><Link className={`btn btn-sm ${data.mistake_count ? '' : 'btn-ghost'}`} to="/app/qcm?mode=review">Refaire mes erreurs</Link></div>
        </div>
        <div className="card stack" style={{ gap: '0.4rem' }}>
          <span className="eyebrow">Flashcards</span>
          <p style={{ margin: 0 }}><strong style={{ fontSize: '1.5rem' }}>{data.due_flashcards}</strong> carte(s) à réviser aujourd’hui</p>
          <div><Link className="btn btn-sm" to="/app/flashcards">Réviser les cartes</Link></div>
        </div>
      </div>

      {nothingYet && <Empty icon="🔁">Faites un premier QCM : vos chapitres faibles et vos erreurs apparaîtront ici.</Empty>}

      {data.weak_chapters.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Chapitres à retravailler (moins de {data.threshold} % de bonnes réponses)</h2>
          {data.weak_chapters.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: 'space-between' }}>
              <span>{c.title} <span className="faint">· {c.correct}/{c.answered} ({c.percent} %)</span></span>
              <span className="row" style={{ gap: '0.4rem' }}>
                <Link className="btn btn-sm" to={`/app/qcm?chapitre=${c.id}`}>QCM</Link>
                <Link className="btn btn-sm btn-ghost" to={`/app/exercices?chapitre=${c.id}`}>Exercices</Link>
              </span>
            </div>
          ))}
        </section>
      )}

      {data.mistakes.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Mes dernières erreurs, avec la bonne réponse</h2>
          {data.mistakes.slice(0, 10).map((q) => (
            <details key={q.id}>
              <summary>{q.prompt} <span className="faint">· {q.chapter}</span></summary>
              <ul className="check-list" style={{ marginTop: '0.4rem' }}>
                {q.answer.map((a) => <li key={a} className="good">✓ {q.choices[a]}</li>)}
              </ul>
              {q.explanation && <p className="muted" style={{ margin: '0.3rem 0 0' }}>💡 {q.explanation}</p>}
            </details>
          ))}
        </section>
      )}

      {data.next_lessons.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Prochaines leçons à étudier</h2>
          <ol className="lesson-list">
            {data.next_lessons.map((l) => <li key={l.id}><Link to={`/app/cours/${l.id}`}>{l.title}</Link> <span className="faint">· {l.chapter}</span></li>)}
          </ol>
        </section>
      )}
    </div>
  )
}

export default function Revisions() {
  const { user, loading } = useAuth()
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Révisions</h1>
        <p className="muted">Un plan de révision construit à partir de vos vraies réponses : chapitres faibles, erreurs à reprendre, cartes à revoir et simulation BAC.</p>
        <SubjectSwitcher compact />
      </header>
      {loading ? <Loading /> : user ? <RevisionsBody /> : (
        <>
          <LoginPrompt>Connectez-vous pour obtenir un plan de révision basé sur vos résultats.</LoginPrompt>
          <div className="row">
            <Link className="btn btn-primary btn-sm" to="/app/qcm?mode=exam">Essayer une simulation BAC sans compte</Link>
            <Link className="btn btn-sm" to="/app/flashcards">Flashcards</Link>
          </div>
        </>
      )}
    </div>
  )
}
