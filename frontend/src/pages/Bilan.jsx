// v10 — Mon bilan : la semaine comparée à la précédente, points à travailler, auto-évaluation, portfolio.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, Loading } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const METRICS = [
  ['active_days', 'Jours actifs', '/ 7'], ['lessons', 'Leçons terminées'], ['quizzes', 'QCM faits'],
  ['quiz_average', 'Moyenne aux QCM', '%'], ['exercises', 'Exercices faits'], ['reasoning_ok', 'Raisonnements réussis'],
  ['flashcards', 'Flashcards révisées'], ['points', 'Ilmova Points'],
]
const SELF = [[1, 'Pas compris'], [2, 'Fragile'], [3, 'Compris'], [4, 'Je sais l’expliquer']]
const fmt = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

function Delta({ now, before, unit }) {
  if (now == null || before == null) return <small className="faint">—</small>
  const d = now - before
  if (!d) return <small className="faint">= comme la semaine dernière</small>
  return <small className={d > 0 ? 'text-ok' : 'text-warn'}>{d > 0 ? '▲ +' : '▼ '}{d}{unit === '%' ? ' pts' : ''} vs semaine dernière</small>
}

export default function Bilan() {
  const { user } = useAuth()
  const [back, setBack] = useState(0)
  const { data, error, loading, reload } = useFetch(`/api/me/weekly?weeks_ago=${back}`)
  const [saving, setSaving] = useState(null)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const w = data.this_week, p = data.last_week
  const setSelf = async (cid, level) => {
    setSaving(cid)
    await api.put(`/api/me/selfcheck/${cid}`, { level }).catch(() => {})
    setSaving(null); reload()
  }
  const tips = []
  if (w.active_days < 4) tips.push('Visez au moins 4 jours d’étude par semaine, même 20 minutes : la régularité compte plus que la durée.')
  if (w.quiz_average != null && w.quiz_average < 60) tips.push('Votre moyenne aux QCM est sous 60 % : relisez la fiche du chapitre avant de refaire un QCM.')
  if (!w.exercises) tips.push('Aucun exercice cette semaine : faites-en au moins un type BAC, avec chrono.')
  if (!w.reasoning_ok) tips.push('Essayez l’entraîneur de raisonnement : 5 minutes par compétence.')
  if (data.weak.length) tips.push(`Priorité : « ${data.weak[0].title} ».`)

  return (
    <div className="stack bilan" style={{ gap: '1.25rem' }}>
      <header className="page-head row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1>Mon bilan</h1>
          <p className="muted" style={{ margin: 0 }}>Semaine du {fmt(data.start)} au {fmt(data.end)}{user ? ` · ${user.full_name || user.username}` : ''}</p>
        </div>
        <div className="row no-print">
          <button className="btn btn-sm btn-ghost" onClick={() => setBack(back + 1)} disabled={back >= 52}>← Semaine précédente</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setBack(Math.max(0, back - 1))} disabled={back === 0}>Semaine suivante →</button>
        </div>
      </header>

      <section className="bilan-grid">
        {METRICS.map(([k, label, unit], i) => (
          <div key={k} className="card bilan-stat anim-in" style={{ '--i': i }}>
            <span className="faint">{label}</span>
            <strong>{w[k] ?? '—'}{w[k] != null && unit ? <small> {unit}</small> : null}</strong>
            <Delta now={w[k]} before={p[k]} unit={unit} />
          </div>
        ))}
      </section>

      {tips.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Conseils pour la semaine prochaine</h2>
          <ul style={{ margin: 0, paddingInlineStart: '1.2rem', display: 'grid', gap: '.3rem' }}>{tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      )}

      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="section-title" style={{ margin: 0 }}>Points à travailler</h2>
          <span className="faint">Maîtrise sous 60 % aux QCM, ou chapitre que vous jugez fragile</span>
        </div>
        {data.weak.length ? (
          <ul className="weak-list">
            {data.weak.map((c) => (
              <li key={c.id}>
                <span>{c.title}</span>
                <span className="faint">{c.mastery != null ? `${c.mastery} % aux QCM` : 'pas encore de QCM'}{c.self ? ` · ${SELF[c.self - 1][1].toLowerCase()}` : ''}</span>
                <span className="row no-print" style={{ gap: '.3rem' }}>
                  <Link className="btn btn-sm" to={`/app/chapitre/${c.id}/fiche`}>Fiche</Link>
                  <Link className="btn btn-sm" to={`/app/qcm?chapitre=${c.id}`}>QCM</Link>
                  <Link className="btn btn-sm" to={`/app/exercices?chapitre=${c.id}`}>Exercices</Link>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="muted" style={{ margin: 0 }}>Rien d’urgent : faites des QCM et évaluez-vous ci-dessous pour que ce bilan devienne précis.</p>}
        {data.gaps.length > 0 && (
          <div className="alert alert-warn" style={{ margin: 0 }}>
            <strong>À vérifier :</strong> votre impression ne correspond pas à vos résultats pour {data.gaps.map((g) => `« ${g.title} » (vous : ${SELF[g.self - 1][1].toLowerCase()}, QCM : ${g.mastery} %)`).join(' ; ')}.
          </div>
        )}
      </section>

      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="section-title" style={{ margin: 0 }}>Mon auto-évaluation</h2>
          <span className="faint">Privée · cliquez à nouveau pour effacer</span>
        </div>
        <div className="self-table" role="table" aria-label="Auto-évaluation par chapitre">
          {data.chapters.map((c) => (
            <div key={c.id} className="self-row" role="row">
              <span role="cell" className="self-title">{c.title}</span>
              <span role="cell" className="self-mastery faint">{c.mastery != null ? `${c.mastery} %` : '—'}</span>
              <span role="cell" className="seg-mini" aria-label={`Mon niveau pour ${c.title}`}>
                {SELF.map(([lvl, label]) => (
                  <button key={lvl} type="button" aria-pressed={c.self === lvl} className={`self-${lvl}`} disabled={saving === c.id}
                    onClick={() => setSelf(c.id, c.self === lvl ? 0 : lvl)}>{label}</button>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack no-print">
        <h2 className="section-title" style={{ margin: 0 }}>Mon portfolio</h2>
        <p className="muted" style={{ margin: 0 }}>Imprimez ce bilan (ou enregistrez-le en PDF) pour le montrer à votre professeur ou à vos parents, et téléchargez toutes vos données d’apprentissage.</p>
        <div className="row">
          <button className="btn btn-sm btn-primary" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
          <a className="btn btn-sm" href="/api/me/export" download>⬇ Télécharger mes données (JSON)</a>
          <Link className="btn btn-sm btn-ghost" to="/app/mes-listes">Mes listes (vocabulaire, questions)</Link>
          <Link className="btn btn-sm btn-ghost" to="/app/progression">Progression détaillée</Link>
        </div>
      </section>
    </div>
  )
}
