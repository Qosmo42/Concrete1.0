import { Link, useParams } from 'react-router-dom'
import { ErrorState, Loading } from '../components/States'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import { kindLabel } from '../lib/exerciseKinds'
import { MODELS } from '../three/lab/models'
import { ANIMATIONS, DIAGRAMS, LABS, titleOf } from '../visuals/registry'
import './pages.css'

const modelTitle = (id) => MODELS.find((m) => m.id === id)?.title || id

function Tile({ icon, title, count, to, empty }) {
  const body = (
    <>
      <span className="feature-icon" aria-hidden="true">{icon}</span>
      <strong>{title}</strong>
      <span className={count ? 'muted' : 'faint'}>{count ? count : empty}</span>
    </>
  )
  return count ? <Link className="card card-link res-tile" to={to}>{body}</Link> : <div className="card res-tile res-missing">{body}</div>
}

export default function Chapter() {
  const { id } = useParams()
  const { lang } = usePrefs()
  const { data, error, loading, reload } = useFetch(`/api/chapters/${id}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const { chapter, unit, lessons, counts, visuals, missing, mastery, exercise_kinds: kinds = {}, external_courses: external = [] } = data
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        {unit && <Link className="eyebrow" to="/app/programme">Unité {unit.position} · {lang === 'ar' && unit.title_ar ? unit.title_ar : unit.title}</Link>}
        <h1>{chapter.title}</h1>
        {chapter.title_ar && <p className="ar" dir="rtl" lang="ar" style={{ margin: 0 }}>{chapter.title_ar}</p>}
        {mastery && <p className="muted" style={{ margin: 0 }}>Votre maîtrise : {mastery.percent} % ({mastery.correct}/{mastery.answered} bonnes réponses)</p>}
        {lessons.length > 0 && <div><Link className="btn btn-sm" to={`/app/chapitre/${chapter.id}/fiche`}>📋 Fiche de révision imprimable</Link></div>}
      </header>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Cours</h2>
        <ol className="lesson-list">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link to={`/app/cours/${l.id}`}>{l.title}</Link> {l.completed && <span className="badge badge-green">✓</span>}
              {l.origin === 'ai_draft' && !l.verified && <span className="faint" style={{ fontSize: '0.8rem' }}> · 🤖 IA, non vérifié</span>}
              <div className="faint" style={{ fontSize: '0.88rem' }}>{l.summary}</div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid res-grid">
        <Tile icon="☑" title="QCM" count={counts.questions && `${counts.questions} questions`} to={`/app/qcm?chapitre=${chapter.id}`} empty="Pas encore de questions" />
        <Tile icon="📝" title="Exercices corrigés" count={counts.exercises && `${counts.exercises} : ${Object.entries(kinds).map(([k, n]) => `${n} ${kindLabel(k).toLowerCase()}`).join(', ')}`} to={`/app/exercices?chapitre=${chapter.id}`} empty="Pas encore d’exercice" />
        <Tile icon="🃏" title="Flashcards" count={counts.terms && `${counts.terms} terme(s)`} to={`/app/flashcards?chapitre=${chapter.id}`} empty="Pas encore de vocabulaire" />
        <Tile icon="📄" title="Documents" count={counts.documents && `${counts.documents} document(s)`} to={`/app/cours/${lessons[0]?.id}`} empty="Aucun document publié" />
      </div>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Ressources visuelles</h2>
        {[
          ['Modèles 3D', visuals.models, (m) => `/app/laboratoire?modele=${m}`, modelTitle, '🧪'],
          ['Animations', visuals.animations, (m) => `/app/animations?id=${m}`, (m) => titleOf(ANIMATIONS, m), '🎞'],
          ['Schémas à légender', visuals.diagrams, (m) => `/app/schemas?id=${m}`, (m) => titleOf(DIAGRAMS, m), '✏️'],
          ['Simulations', visuals.labs, (m) => `/app/simulations?id=${m}`, (m) => titleOf(LABS, m), '⚗️'],
        ].map(([label, ids, to, name, icon]) => (
          <div key={label} className="row" style={{ alignItems: 'baseline' }}>
            <strong style={{ minWidth: '10rem' }}>{label}</strong>
            {ids.length ? ids.map((m) => <Link key={m} className="btn btn-sm" to={to(m)}>{icon} {name(m)}</Link>)
              : <span className="faint">Pas encore disponible pour ce chapitre.</span>}
          </div>
        ))}
      </section>

      {external.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Cours PDF illustrés (sites externes)</h2>
          <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>
            Cours avec figures publiés par {external[0].source}. Ils s’ouvrent sur leur site : Ilmova ne les copie pas, car leurs droits appartiennent à leurs auteurs.
          </p>
          <div className="row">
            {external.map((c) => (
              <a key={c.url} className="btn btn-sm" href={c.url} target="_blank" rel="noopener noreferrer">📕 {c.title} ↗</a>
            ))}
          </div>
        </section>
      )}

      {missing.length > 0 && (
        <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>Ressources encore manquantes pour ce chapitre : {missing.join(', ')}.</p>
      )}
    </div>
  )
}
