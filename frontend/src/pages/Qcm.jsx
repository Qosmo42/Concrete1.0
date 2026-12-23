import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import ChapterPicker from '../components/ChapterPicker'
import { ErrorState, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import './pages.css'
import './qcm.css'

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function Setup({ onStart, initial }) {
  const [chapter, setChapter] = useState(initial.chapter)
  const [count, setCount] = useState(10)
  const [mode, setMode] = useState(initial.mode)
  const { user } = useAuth()
  const MODES = [
    ['practice', 'Entraînement', 'Correction à la fin, sans limite de temps.'],
    ['exam', 'Examen chronométré', '1 minute par question. Sans chapitre choisi : simulation BAC sur tout le programme, pondérée comme l’examen.'],
    ['review', 'Mes erreurs', 'Repose les questions auxquelles vous avez mal répondu la dernière fois.'],
  ]
  return (
    <div className="card stack" style={{ maxWidth: 720 }}>
      <div className="stack" style={{ gap: '0.5rem' }}>
        <label className="faint" htmlFor="qcm-mode">Mode</label>
        <div className="tabs" id="qcm-mode" role="radiogroup">
          {MODES.map(([id, label]) => (
            <button key={id} role="radio" aria-checked={mode === id} className={`tab ${mode === id ? 'active' : ''}`} onClick={() => setMode(id)}>{label}</button>
          ))}
        </div>
        <p className="faint" style={{ margin: 0 }}>{MODES.find((m) => m[0] === mode)[2]}</p>
      </div>
      {mode === 'review' && !user ? <LoginPrompt>Connectez-vous pour retrouver vos erreurs.</LoginPrompt> : (
        <>
          {mode !== 'review' && (
            <div className="stack" style={{ gap: '0.4rem' }}>
              <label className="faint" htmlFor="qcm-chapter">Chapitre</label>
              <ChapterPicker id="qcm-chapter" value={chapter} onChange={setChapter} />
            </div>
          )}
          <div className="stack" style={{ gap: '0.4rem' }}>
            <label className="faint" htmlFor="qcm-count">Nombre de questions</label>
            <select id="qcm-count" className="select" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[5, 10, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          {!user && <p className="faint" style={{ margin: 0 }}>Vous pouvez vous entraîner sans compte ; <Link to="/connexion">connectez-vous</Link> pour enregistrer vos scores et suivre votre progression.</p>}
          <div><button className="btn btn-primary" onClick={() => onStart({ chapter, count, mode })}>Commencer</button></div>
        </>
      )}
    </div>
  )
}

function Runner({ quiz, mode, onSubmit }) {
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState({})
  const [left, setLeft] = useState(quiz.time_limit_s)
  const started = useRef(0)
  const submitRef = useRef(null)
  const q = quiz.questions[i]

  const submit = () => onSubmit(answers, Math.round((Date.now() - started.current) / 1000))
  submitRef.current = submit

  useEffect(() => {
    started.current = Date.now()
    if (!quiz.time_limit_s) return undefined
    const timer = setInterval(() => {
      const remaining = quiz.time_limit_s - Math.floor((Date.now() - started.current) / 1000)
      setLeft(Math.max(remaining, 0))
      if (remaining <= 0) {
        clearInterval(timer)
        submitRef.current()
      }
    }, 500)
    return () => clearInterval(timer)
  }, [quiz])

  const toggle = (idx) => setAnswers((a) => {
    const cur = a[q.id] || []
    if (!q.multiple) return { ...a, [q.id]: [idx] }
    return { ...a, [q.id]: cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx] }
  })
  const answered = Object.values(answers).filter((v) => v.length).length

  return (
    <div className="stack qcm" style={{ maxWidth: 760 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="faint">Question {i + 1} / {quiz.questions.length} · {answered} répondue(s)</span>
        {left != null && <span className={`badge ${left < 60 ? 'badge-red' : 'badge-cyan'}`} aria-live="polite">⏱ {fmt(left)}</span>}
      </div>
      <div className="qcm-progress" aria-hidden="true"><span style={{ width: `${((i + 1) / quiz.questions.length) * 100}%` }} /></div>
      <div className="card stack">
        <span className="eyebrow">{q.chapter}{mode !== 'exam' && !q.verified && q.origin === 'ai_draft' ? ' · 🤖 rédigée par IA, non vérifiée' : ''}</span>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{q.prompt}</h2>
        {q.multiple && <p className="faint" style={{ margin: 0 }}>Plusieurs réponses possibles.</p>}
        <div className="stack" style={{ gap: '0.5rem' }} role={q.multiple ? 'group' : 'radiogroup'}>
          {q.choices.map((c, idx) => {
            const on = (answers[q.id] || []).includes(idx)
            return (
              <button key={idx} role={q.multiple ? 'checkbox' : 'radio'} aria-checked={on} className={`choice ${on ? 'on' : ''}`} onClick={() => toggle(idx)}>
                <span className="choice-key">{String.fromCharCode(65 + idx)}</span>{c}
              </button>
            )
          })}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}>← Précédente</button>
        {i < quiz.questions.length - 1
          ? <button className="btn btn-sm btn-primary" onClick={() => setI(i + 1)}>Suivante →</button>
          : <button className="btn btn-sm btn-primary" onClick={submit}>Terminer et corriger</button>}
      </div>
    </div>
  )
}

function Results({ result, onRestart }) {
  const { user } = useAuth()
  const tone = result.percent >= 80 ? 'alert-ok' : result.percent >= 50 ? 'alert-warn' : 'alert-error'
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className={`alert ${tone}`}>
        <strong style={{ fontSize: '1.3rem' }}>{result.score} / {result.total}</strong> · {result.percent} %
        {result.saved_attempt_id ? ' · score enregistré dans votre progression.' : user ? '' : ' · connectez-vous pour enregistrer vos scores.'}
      </div>
      {result.results.map((r, n) => (
        <div key={r.id} className={`card stack qcm-result ${r.correct ? 'ok' : 'ko'}`} style={{ gap: '0.5rem' }}>
          <strong>{n + 1}. {r.prompt}</strong>
          <ul className="check-list">
            {r.choices.map((c, idx) => {
              const right = r.answer.includes(idx)
              const chosen = r.chosen.includes(idx)
              return (
                <li key={idx} className={right ? 'good' : chosen ? 'bad' : 'faint'}>
                  {right ? '✓ ' : chosen ? '✗ ' : ''}{c}{chosen && ' (votre choix)'}
                </li>
              )
            })}
          </ul>
          {r.explanation && <p className="muted" style={{ margin: 0 }}>💡 {r.explanation}</p>}
          {!r.verified && r.origin === 'ai_draft' && <span className="faint" style={{ fontSize: '0.8rem' }}>🤖 Question rédigée par IA, non vérifiée par un professeur.</span>}
        </div>
      ))}
      <div className="row">
        <button className="btn btn-primary" onClick={onRestart}>Nouveau QCM</button>
        <Link className="btn" to="/app/revisions">Voir mes révisions</Link>
      </div>
    </div>
  )
}

export default function Qcm() {
  const [params] = useSearchParams()
  const { current, currentSubject, setCurrent, bySlug } = useSubjects()
  // v12 — links from Espace BAC carry ?matiere=math: open the QCM in that subject.
  const wanted = params.get('matiere')
  useEffect(() => { if (wanted && bySlug?.[wanted] && wanted !== current) setCurrent(wanted) }, [wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  const [stage, setStage] = useState('setup')
  const [quiz, setQuiz] = useState(null)
  const [opts, setOpts] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const start = async (o) => {
    setBusy(true)
    setError(null)
    const qs = new URLSearchParams({ mode: o.mode, count: o.count, subject: current })
    if (o.chapter && o.mode !== 'review') qs.set('chapter_id', o.chapter)
    try {
      const data = await api.get(`/api/quiz?${qs}`)
      if (!data.questions.length) {
        setError({ message: o.mode === 'review' ? 'Aucune erreur à revoir : bravo !' : 'Aucune question publiée pour ce choix.' })
      } else {
        setOpts(o)
        setQuiz(data)
        setStage('run')
      }
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (params.get('mode') === 'daily') start({ mode: 'daily', count: 5, chapter: '' })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (answers, duration) => {
    setBusy(true)
    try {
      const payload = quiz.questions.map((q) => ({ question_id: q.id, chosen: answers[q.id] || [] }))
      setResult(await api.post('/api/quiz/submit', { answers: payload, mode: opts.mode, duration_s: duration }))
      setStage('done')
      window.scrollTo({ top: 0 })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head subject-head" style={{ '--subject': currentSubject.color }}>
        <h1>{opts?.mode === 'daily' ? 'Défi du jour' : `QCM · ${currentSubject.short || currentSubject.name}`}</h1>
        <p className="muted">QCM et vrai/faux corrigés automatiquement, avec explication pour chaque question.</p>
        {stage === 'setup' && <SubjectSwitcher compact />}
      </header>
      {error && <ErrorState error={error} />}
      {busy && <div className="faint">Chargement…</div>}
      {stage === 'setup' && <Setup onStart={start} initial={{ chapter: params.get('chapitre') || '', mode: ['practice', 'exam', 'review'].includes(params.get('mode')) ? params.get('mode') : 'practice' }} />}
      {stage === 'run' && quiz && <Runner quiz={quiz} mode={opts.mode} onSubmit={submit} />}
      {stage === 'done' && result && <Results result={result} onRestart={() => { setStage('setup'); setResult(null) }} />}
    </div>
  )
}
