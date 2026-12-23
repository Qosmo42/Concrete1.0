import { Link, useParams } from 'react-router-dom'
import { AiDraftNotice, ErrorState, Loading } from '../components/States'
import { kindLabel } from '../lib/exerciseKinds'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const LEVELS = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' }

/** Printable revision sheet, assembled from the chapter's published content only. */
export default function Fiche() {
  const { id } = useParams()
  const { data, error, loading, reload } = useFetch(`/api/chapters/${id}/fiche`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const { chapter, unit, lessons, terms, exercises, mastery, weak_questions: weak, unverified } = data

  return (
    <article className="stack fiche" style={{ gap: '1.25rem' }}>
      <div className="row no-print">
        <Link className="btn btn-sm btn-ghost" to={`/app/chapitre/${chapter.id}`}>← Retour au chapitre</Link>
        <button className="btn btn-sm btn-primary" onClick={() => window.print()}>🖨 Imprimer / enregistrer en PDF</button>
      </div>
      <header className="page-head">
        {unit && <span className="eyebrow">Unité {unit.position} · {unit.title}</span>}
        <h1>Fiche de révision : {chapter.title}</h1>
        {chapter.title_ar && <p className="ar" dir="rtl" lang="ar" style={{ margin: 0 }}>{chapter.title_ar}</p>}
        {mastery && <p className="muted" style={{ margin: 0 }}>Votre maîtrise actuelle : {mastery.percent} % ({mastery.correct}/{mastery.answered})</p>}
      </header>
      {unverified && <AiDraftNotice />}

      {lessons.map((l) => (
        <section key={l.id} className="card stack fiche-block">
          <h2 className="section-title" style={{ margin: 0 }}>{l.title}</h2>
          <p style={{ margin: 0 }}>{l.summary}</p>
          {l.key_points.length > 0 && (
            <>
              <h3 className="fiche-h">À retenir</h3>
              <ul className="check-list">{l.key_points.map((p) => <li key={p}>{p}</li>)}</ul>
            </>
          )}
          {l.common_mistakes.length > 0 && (
            <>
              <h3 className="fiche-h">Erreurs fréquentes</h3>
              <ul className="fiche-mistakes">{l.common_mistakes.map((p) => <li key={p}>{p}</li>)}</ul>
            </>
          )}
        </section>
      ))}

      {terms.length > 0 && (
        <section className="card stack fiche-block">
          <h2 className="section-title" style={{ margin: 0 }}>Vocabulaire</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Terme</th><th>العربية</th><th>Définition</th></tr></thead>
              <tbody>
                {terms.map((t) => (
                  <tr key={t.id}><td><strong>{t.term_fr}</strong></td><td dir="rtl" lang="ar">{t.term_ar}</td><td>{t.definition}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {weak.length > 0 && (
        <section className="card stack fiche-block">
          <h2 className="section-title" style={{ margin: 0 }}>Questions à retravailler</h2>
          <p className="faint" style={{ margin: 0 }}>Questions de ce chapitre auxquelles votre dernière réponse était fausse.</p>
          <ul>{weak.map((q) => <li key={q.id}>{q.prompt}</li>)}</ul>
          <Link className="btn btn-sm no-print" to={`/app/qcm?chapitre=${chapter.id}&mode=review`}>Les revoir en QCM</Link>
        </section>
      )}

      {exercises.length > 0 && (
        <section className="card stack fiche-block">
          <h2 className="section-title" style={{ margin: 0 }}>Pour s’entraîner</h2>
          <ul>
            {exercises.map((e) => (
              <li key={e.id}>
                <Link to={`/app/exercices?id=${e.id}`}>{e.title}</Link>
                <span className="faint"> · {kindLabel(e.kind)} · {LEVELS[e.difficulty]} · ≈ {e.duration_min} min</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="faint print-only" style={{ fontSize: '0.8rem' }}>Ilmova · fiche générée à partir des contenus publiés du chapitre{unverified ? ' · contient du contenu rédigé par IA, non vérifié' : ''}.</p>
    </article>
  )
}
