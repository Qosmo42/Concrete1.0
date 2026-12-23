import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { AiDraftNotice, Empty, ErrorState, Loading, VerifiedBadge } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { EXERCISE_KINDS, kindLabel } from '../lib/exerciseKinds'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

const Markdown = lazy(() => import('../components/Markdown'))
const LEVELS = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' }

// v10: chrono « comme à l’examen », basé sur la durée conseillée de l’exercice.
function Chrono({ minutes }) {
  const [start, setStart] = useState(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!start) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [start])
  if (!start) return <button className="btn btn-sm btn-ghost" onClick={() => { const t = Date.now(); setStart(t); setNow(t) }}>⏱ Démarrer le chrono ({minutes} min)</button>
  const left = Math.round(minutes * 60 - (now - start) / 1000)
  const over = left < 0
  const mm = String(Math.floor(Math.abs(left) / 60)).padStart(2, '0')
  const ss = String(Math.abs(left) % 60).padStart(2, '0')
  return (
    <span className={`chrono ${over ? 'chrono-over' : ''}`} role="timer" aria-live="off">
      ⏱ {over ? '+' : ''}{mm}:{ss} {over ? 'temps conseillé dépassé' : 'restantes'}
      <button className="btn btn-sm btn-ghost" onClick={() => setStart(null)}>Arrêter</button>
    </span>
  )
}

function ExerciseView({ id, onBack, onNext }) {
  const { data, error, loading, reload } = useFetch(`/api/exercises/${id}`)
  const { user } = useAuth()
  const navigate = useNavigate()
  const [answer, setAnswer] = useState('')
  const [showCorrection, setShowCorrection] = useState(false)
  const [done, setDone] = useState(false)

  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const ex = data.exercise

  const askCorrection = () => navigate('/app/assistant', {
    state: {
      mode: 'correction',
      question: `Corrige ma réponse à cet exercice (2BAC, ${ex.chapter || "exercice"}).\n\nÉnoncé :\n${ex.statement}\n\nMa réponse :\n${answer}`,
    },
  })
  const markDone = async () => {
    await api.post(`/api/exercises/${ex.id}/done`).catch(() => {})
    setDone(true)
  }

  return (
    <article className="stack" style={{ gap: '1.25rem' }}>
      <div><button className="btn btn-sm btn-ghost" onClick={onBack}>← Tous les exercices</button></div>
      <header className="page-head">
        <span className="eyebrow">{ex.chapter}</span>
        <h1>{ex.title}</h1>
        <div className="row">
          <span className="badge badge-cyan">{kindLabel(ex.kind)}</span>
          <span className="badge">{LEVELS[ex.difficulty]}</span>
          <span className="faint">≈ {ex.duration_min} min</span>
          <VerifiedBadge verified={ex.verified} origin={ex.origin} />
          <Chrono key={ex.id} minutes={ex.duration_min} />
        </div>
      </header>
      {ex.origin === 'ai_draft' && !ex.verified && <AiDraftNotice />}
      <section className="card prose-card">
        <h2 className="section-title">Énoncé</h2>
        <Suspense fallback={<Loading />}><Markdown>{ex.statement}</Markdown></Suspense>
      </section>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Ma réponse</h2>
        <textarea className="textarea" rows={8} value={answer} onChange={(e) => setAnswer(e.target.value)}
          placeholder="Rédigez votre réponse ici, comme sur votre copie du BAC…" dir="auto" />
        <div className="row">
          <button className="btn btn-primary btn-sm" disabled={answer.trim().length < 10} onClick={askCorrection}>
            ✦ Faire corriger par Ilmova
          </button>
          <button className="btn btn-sm" onClick={() => setShowCorrection((v) => !v)} aria-expanded={showCorrection}>
            {showCorrection ? 'Masquer la correction' : 'Afficher la correction'}
          </button>
          {user && <button className="btn btn-sm btn-ghost" onClick={markDone} disabled={done}>{done ? '✓ Enregistré' : 'J’ai fait cet exercice'}</button>}
        </div>
        <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>
          Conseil : essayez de répondre seul avant d’ouvrir la correction. Votre réponse n’est envoyée à l’IA que si vous cliquez sur « Faire corriger ».
        </p>
      </section>
      {showCorrection && (
        <section className="card prose-card">
          <h2 className="section-title">Correction proposée</h2>
          <Suspense fallback={<Loading />}><Markdown>{ex.correction}</Markdown></Suspense>
        </section>
      )}
      {onNext && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-sm" onClick={onNext}>Exercice suivant →</button></div>}
    </article>
  )
}

const fold = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function Exercises() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const chapter = params.get('chapitre') || ''
  const kind = params.get('type') || ''
  const level = params.get('niveau') || ''
  const status = params.get('statut') || ''
  const q = params.get('q') || ''
  const open = params.get('id')
  const { current, currentSubject } = useSubjects()
  const query = new URLSearchParams({ subject: current, ...(chapter && { chapter_id: chapter }), ...(kind && { kind }) }).toString()
  const { data, error, loading, reload } = useFetch(`/api/exercises${query ? `?${query}` : ''}`)

  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  const done = useMemo(() => new Set(data?.done_ids || []), [data])
  const list = useMemo(() => (data?.exercises || []).filter((e) =>
    (!level || String(e.difficulty) === level) &&
    (!status || (status === 'faits' ? done.has(e.id) : !done.has(e.id))) &&
    (!q || fold(`${e.title} ${e.chapter}`).includes(fold(q)))), [data, level, status, q, done])

  if (open) {
    const idx = list.findIndex((e) => String(e.id) === open)
    const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null
    return <ExerciseView key={open} id={open} onBack={() => { setParam('id', ''); reload() }} onNext={next ? () => setParam('id', next.id) : null} />
  }
  const total = data?.exercises.length || 0
  const doneCount = (data?.exercises || []).filter((e) => done.has(e.id)).length
  const random = () => {
    const pool = list.filter((e) => !done.has(e.id))
    const pick = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))]
    if (pick) setParam('id', pick.id)
  }

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head subject-head" style={{ '--subject': currentSubject.color }}>
        <h1>Exercices · {currentSubject.short || currentSubject.name}</h1>
        <SubjectSwitcher compact onChange={() => setParam('chapitre', '')} />
        <p className="muted">Exercices d’application et de type examen, avec correction détaillée, pour chaque chapitre. Rédigez votre réponse, puis comparez-la à la correction ou faites-la corriger par Ilmova.</p>
      </header>
      {user && total > 0 && (
        <div className="card ex-progress">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{doneCount} / {total} exercices faits</strong>
            <button className="btn btn-sm btn-primary" onClick={random} disabled={!list.length}>🎲 Un exercice au hasard</button>
          </div>
          <div className="meter-line" aria-hidden="true"><span style={{ width: `${total ? (doneCount / total) * 100 : 0}%` }} /></div>
        </div>
      )}
      <div className="row ex-filters">
        <input className="input" type="search" placeholder="Rechercher un exercice…" aria-label="Rechercher un exercice" value={q}
          onChange={(e) => setParam('q', e.target.value)} style={{ flex: '1 1 220px', width: 'auto' }} />
        <ChapterPicker value={chapter} onChange={(v) => setParam('chapitre', v)} />
        <select className="select" aria-label="Type d’exercice" value={kind} onChange={(e) => setParam('type', e.target.value)} style={{ width: 'auto' }}>
          <option value="">Tous les types</option>
          {EXERCISE_KINDS.map((k) => <option key={k.id} value={k.id} title={k.hint}>{k.label}</option>)}
        </select>
        <select className="select" aria-label="Niveau" value={level} onChange={(e) => setParam('niveau', e.target.value)} style={{ width: 'auto' }}>
          <option value="">Tous niveaux</option>
          {Object.entries(LEVELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {user && (
          <select className="select" aria-label="Statut" value={status} onChange={(e) => setParam('statut', e.target.value)} style={{ width: 'auto' }}>
            <option value="">Faits et à faire</option>
            <option value="afaire">À faire</option>
            <option value="faits">Déjà faits</option>
          </select>
        )}
        {data && <span className="faint">{list.length} exercice(s)</span>}
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !list.length ? (
        <Empty icon="📝" action={<Link className="btn btn-sm" to="/app/qcm">Faire un QCM à la place</Link>}>Aucun exercice ne correspond à ces filtres.</Empty>
      ) : (
        <div className="grid unit-grid">
          {list.map((e) => (
            <button key={e.id} className={`card card-link stack ex-card ${done.has(e.id) ? 'is-done' : ''}`} style={{ gap: '0.5rem', textAlign: 'start', font: 'inherit', color: 'inherit' }} onClick={() => setParam('id', e.id)}>
              <span className="eyebrow">{e.chapter}</span>
              <strong>{e.title}</strong>
              <span className="row" style={{ gap: '0.4rem' }}>
                <span className="badge badge-cyan">{kindLabel(e.kind)}</span>
                <span className={`badge lvl-${e.difficulty}`}>{LEVELS[e.difficulty]}</span>
                <span className="faint">≈ {e.duration_min} min</span>
                {!e.verified && e.origin === 'ai_draft' && <span className="badge badge-amber" title="Contenu rédigé par IA, non vérifié">🤖 IA</span>}
                {e.verified && <span className="badge badge-green">✓ vérifié</span>}
                {done.has(e.id) && <span className="badge badge-green">✓ fait</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
