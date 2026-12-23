// v12 Espace BAC: one examination library for every subject (subject, branch, year, session, type),
// the exam room (PDF, instructions, timer, parts, answers with autosave, submit, correction, self-score)
// and my results. Only papers uploaded by staff with their source are listed: nothing is generated.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { SUBJECT_EMOJI, SubjectSwitcher, useSubjects } from '../lib/subjects'
import { useFetch } from '../lib/useFetch'
import ExamPaperView, { FitA4 } from '../components/v13/ExamPaperView'
import './pages.css'

// v13: an exam designed on Ilmova shows its A4 paper (and, after submission, its correction and marking scheme).
function DesignedPaper({ examId, submitted }) {
  const { data, error } = useFetch(`/api/bac-exams/${examId}/paper${submitted ? '?correction=1' : ''}`)
  if (error) return <p className="alert alert-error">{error.message}</p>
  if (!data) return <Loading />
  return (
    <div className="a4-stack" style={{ overflow: 'auto' }}>
      <FitA4><ExamPaperView paper={data.paper} template={data.template} mode="sujet" /></FitA4>
      {submitted && data.correction_available && (
        <>
          <h2 className="section-title">Corrigé</h2>
          <FitA4><ExamPaperView paper={data.paper} template={data.template} mode="corrige" /></FitA4>
          <FitA4><ExamPaperView paper={data.paper} template={data.template} mode="bareme" /></FitA4>
        </>
      )}
    </div>
  )
}

const EXAM_TYPES = { national: 'National', regional: 'Régional', blanc: 'Examen blanc', entrainement: 'Entraînement' }
const SESSIONS = { normale: 'Session normale', rattrapage: 'Session de rattrapage' }

function DocLinks({ label, doc }) {
  if (!doc) return null
  const url = `/api/documents/${doc.id}/file`
  return (
    <span className="row" style={{ gap: '0.35rem' }}>
      <strong className="faint">{label} :</strong>
      <a className="btn btn-sm" href={url} target="_blank" rel="noopener noreferrer">👁 Voir</a>
      <a className="btn btn-sm btn-ghost" href={`${url}?download=1`}>⬇ Télécharger</a>
    </span>
  )
}

const fmtDuration = (min) => (min ? `${Math.floor(min / 60)} h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : null)

function ExamCard({ e, branches }) {
  const branch = branches.find((b) => b.slug === e.branch)
  const mine = e.my_attempt
  return (
    <article id={`bac-${e.id}`} className="card stack exam-card" style={{ gap: '0.55rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <h3 style={{ margin: 0 }}>{e.title}</h3>
        <span className="row" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
          <span className="badge">{EXAM_TYPES[e.exam_type] || e.exam_type}{e.region ? ` · ${e.region}` : ''}</span>
          <span className="badge">{e.year} · {SESSIONS[e.session] || e.session}</span>
          {branch && <span className="badge">{branch.name}</span>}
          {e.official ? <span className="badge badge-green" title={`Vérifié par ${e.verified_by}`}>✓ Officiel (source vérifiée)</span>
            : <span className="badge badge-amber">Source non vérifiée</span>}
        </span>
      </div>
      <p className="faint" style={{ margin: 0 }}>
        {[fmtDuration(e.duration_min) && `Durée ${fmtDuration(e.duration_min)}`, e.parts.length ? `${e.parts.length} partie(s)` : null].filter(Boolean).join(' · ')}
        {mine && <> · {mine.status === 'submitted'
          ? <strong>{mine.score != null ? `Ma note : ${mine.score}/${mine.max_score}` : 'Copie rendue (à noter)'}</strong>
          : <strong>Examen commencé</strong>}</>}
      </p>
      {e.source_url && <p className="faint" style={{ margin: 0, overflowWrap: 'anywhere' }}>Source : <a href={e.source_url} target="_blank" rel="noopener noreferrer">{e.source_url}</a></p>}
      {e.notes && <p style={{ margin: 0 }}>{e.notes}</p>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {e.subject && <Link className="btn btn-primary btn-sm" to={`/app/bac/examen/${e.id}`}>{mine?.status === 'in_progress' ? '▶ Reprendre l’examen' : '⏱ Passer l’examen'}</Link>}
        <DocLinks label="Sujet" doc={e.subject} />
        {e.correction && <details><summary className="faint">Correction</summary><DocLinks label="Correction" doc={e.correction} /></details>}
        {!e.subject && !e.correction && <span className="faint">Fichier non hébergé ici : consultez la source.</span>}
      </div>
    </article>
  )
}

export default function Bac() {
  const [params, setParams] = useSearchParams()
  const { current, currentSubject, branch: myBranch, branches } = useSubjects()
  const subject = params.get('matiere') || current
  const [year, setYear] = useState('')
  const [officialOnly, setOfficialOnly] = useState(false)
  const [chapter, setChapter] = useState('')
  const [branch, setBranch] = useState(null)        // null = my branch
  const [session, setSession] = useState('')
  const [type, setType] = useState('')
  const br = branch ?? myBranch
  const qs = new URLSearchParams({ subject, ...(br && { branch: br }), ...(year && { year }), ...(session && { session }),
    ...(type && { exam_type: type }), ...(officialOnly && { official: '1' }), ...(chapter && { chapter_id: chapter }) }).toString()
  const { data, error, loading, reload } = useFetch(`/api/bac-exams?${qs}`)
  const byYear = useMemo(() => {
    const out = []
    for (const e of data?.exams || []) {
      const last = out[out.length - 1]
      if (last && last.year === e.year) last.items.push(e)
      else out.push({ year: e.year, items: [e] })
    }
    return out
  }, [data])
  const filtered = Boolean(year || session || type || officialOnly || chapter)
  const subjectBranches = branches.filter((b) => b.subjects.includes(subject))

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head subject-head ilm-hero" style={{ '--subject': currentSubject.color }}>
        <h1>Espace BAC · {currentSubject.name}</h1>
        <p className="muted">Sujets nationaux, régionaux et examens blancs ajoutés par vos professeurs, avec leur source. Le badge « Officiel »
          n’apparaît que si un administrateur a vérifié que le sujet provient d’une source officielle ({data?.official_domains?.join(', ') || 'men.gov.ma'}).
          Ilmova n’invente jamais de sujet ni de corrigé.</p>
        <SubjectSwitcher compact value={subject} onChange={() => { setChapter(''); setBranch(null); if (params.get('matiere')) setParams({}, { replace: true }) }} />
        <div className="row" style={{ gap: '.5rem', marginTop: '.4rem' }}>
          <Link className="btn btn-sm" to="/app/bac/resultats">📊 Mes résultats</Link>
        </div>
      </header>
      <div className="row exam-filters" style={{ flexWrap: 'wrap' }}>
        <select className="select" style={{ width: 'auto' }} aria-label="Filière" value={br || ''} onChange={(e) => setBranch(e.target.value)}>
          <option value="">Toutes les filières</option>
          {subjectBranches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} aria-label="Année" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">Toutes les années</option>
          {(data?.years || []).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} aria-label="Session" value={session} onChange={(e) => setSession(e.target.value)}>
          <option value="">Toutes les sessions</option>
          {Object.entries(SESSIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} aria-label="Type d’examen" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Tous les types</option>
          {Object.entries(EXAM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <ChapterPicker value={chapter} onChange={setChapter} allLabel="Tous les chapitres" id="bac-chapter" subject={subject} />
        <label className="row" style={{ gap: '0.35rem' }}><input type="checkbox" checked={officialOnly} onChange={(e) => setOfficialOnly(e.target.checked)} /> Sources officielles uniquement</label>
      </div>
      <section className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <strong>QCM chronométré · {currentSubject.short || currentSubject.name}</strong>
          <p className="faint" style={{ margin: 0 }}>{subject === 'svt'
            ? 'Couvre tout le programme, pondéré selon le poids de chaque unité au BAC.'
            : 'Questions de la banque de la matière, en temps limité (pas un sujet officiel).'}</p>
        </div>
        <Link className="btn btn-sm" to={`/app/qcm?mode=exam&matiere=${subject}`}>⏱ Lancer</Link>
      </section>
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.exams.length ? (
        <Empty icon={SUBJECT_EMOJI[subject] || '🗂'}>
          {filtered ? 'Aucun sujet ne correspond à ces filtres.'
            : `Aucun sujet de ${currentSubject.name}${br ? ' pour cette filière' : ''} n’a encore été ajouté. Les professeurs de la matière l’ajoutent dans Administration → Archive BAC, avec le PDF et sa source officielle.`}
        </Empty>
      ) : (
        <div className="stack">
          {byYear.map((g) => (
            <section key={g.year} className="stack" style={{ gap: '.6rem' }}>
              <h2 className="section-title" style={{ margin: 0 }}>{g.year}</h2>
              {g.items.map((e) => <ExamCard key={e.id} e={e} branches={branches} />)}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------------------------ exam room
const clock = (s) => {
  const v = Math.max(0, Math.floor(Math.abs(s)))
  return `${s < 0 ? '−' : ''}${Math.floor(v / 3600)}:${String(Math.floor((v % 3600) / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`
}

export function ExamRoom() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const [state, setState] = useState(null)         // { attempt, exam }
  const [error, setError] = useState(null)
  const [answers, setAnswers] = useState({})
  const [part, setPart] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const [score, setScore] = useState('')
  const dirty = useRef(false)
  const started = useRef(0)
  const base = useRef(0)

  useEffect(() => {
    if (!user) return
    api.post(`/api/bac-exams/${id}/attempts`, {}).then(async (r) => {
      const full = await api.get(`/api/exam-attempts/${r.attempt.id}`)
      base.current = full.attempt.duration_s || 0
      started.current = Date.now()
      setState(full); setAnswers(full.attempt.answers || {}); setElapsed(base.current)
    }).catch((e) => setError(e.message))
  }, [id, user])

  const submitted = state?.attempt.status === 'submitted'
  useEffect(() => {
    if (!state || submitted) return undefined
    const t = setInterval(() => setElapsed(base.current + (Date.now() - started.current) / 1000), 1000)
    return () => clearInterval(t)
  }, [state, submitted])

  const save = useCallback(async () => {
    if (!state || submitted || !dirty.current) return
    dirty.current = false
    try {
      await api.patch(`/api/exam-attempts/${state.attempt.id}`, { answers, duration_s: Math.floor(elapsed) })
      setSaved(`Enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`)
    } catch (e) { dirty.current = true; setSaved(`Non enregistré : ${e.message}`) }
  }, [state, submitted, answers, elapsed])
  useEffect(() => { const t = setInterval(save, 15000); return () => clearInterval(t) }, [save])
  useEffect(() => {
    const warn = (e) => { if (dirty.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  if (authLoading) return <Loading />
  if (!user) return <LoginPrompt>Connectez-vous pour passer un examen : votre copie et votre chronomètre sont enregistrés.</LoginPrompt>
  if (error && !state) return <div className="stack"><div className="alert alert-error">{error}</div><Link to="/app/bac">← Espace BAC</Link></div>
  if (!state) return <Loading />
  const { exam, attempt } = state
  const parts = exam.parts.length ? exam.parts : [{ title: 'Ma copie', points: null }]
  const limit = (exam.duration_min || 0) * 60
  const left = limit ? limit - elapsed : null

  const submit = async () => {
    if (!window.confirm('Rendre la copie ? Vous ne pourrez plus la modifier, et la correction s’affichera.')) return
    setBusy(true)
    try {
      const r = await api.post(`/api/exam-attempts/${attempt.id}/submit`, { answers, duration_s: Math.floor(elapsed) })
      dirty.current = false
      setState(r)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const saveScore = async (e) => {
    e.preventDefault()
    try {
      const r = await api.post(`/api/exam-attempts/${attempt.id}/score`, { score: Number(String(score).replace(',', '.')), max_score: attempt.max_score })
      setState({ ...state, attempt: { ...state.attempt, ...r.attempt } })
    } catch (err) { setError(err.message) }
  }

  return (
    <div className="exam-room stack">
      <header className="exam-head card">
        <div>
          <Link to="/app/bac" className="faint">← Espace BAC</Link>
          <h1 style={{ margin: '.2rem 0 0', fontSize: '1.25rem' }}>{exam.title}</h1>
          <p className="faint" style={{ margin: 0 }}>{EXAM_TYPES[exam.exam_type]} · {exam.year} · {SESSIONS[exam.session]}{exam.duration_min ? ` · durée officielle ${fmtDuration(exam.duration_min)}` : ''}</p>
        </div>
        <div className="exam-timer" aria-live="off">
          {submitted ? <span className="badge badge-green">Copie rendue · {clock(attempt.duration_s)}</span> : (
            <>
              <strong className={left != null && left < 600 ? 'warn' : ''}>{left != null ? clock(left) : clock(elapsed)}</strong>
              <span className="faint">{left != null ? (left < 0 ? 'temps officiel dépassé' : 'restant') : 'écoulé'}</span>
            </>
          )}
        </div>
      </header>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {!submitted && (
        <details className="card exam-rules" open={!Object.keys(answers).length}>
          <summary><strong>Consignes</strong></summary>
          <ul>
            <li>Le sujet s’affiche à gauche (au-dessus sur téléphone) ; rédigez vos réponses partie par partie à droite (en dessous sur téléphone) (enregistrement automatique toutes les 15 s).</li>
            <li>{limit ? `Le chronomètre suit la durée officielle (${fmtDuration(exam.duration_min)}) ; vous pouvez continuer après, le temps réel est noté.` : 'Le chronomètre mesure votre temps de composition.'}</li>
            <li>Quand vous rendez la copie, la correction s’affiche et vous notez votre copie avec le barème.</li>
            {exam.notes && <li>{exam.notes}</li>}
          </ul>
        </details>
      )}

      <div className="exam-grid">
        <section className="exam-pdf card">
          {exam.paper_id ? <DesignedPaper examId={exam.id} submitted={submitted} />
            : exam.subject ? <iframe title="Sujet" src={`/api/documents/${exam.subject.id}/file`} /> : <p className="faint">Sujet non hébergé.</p>}
          {submitted && exam.correction && (
            <>
              <h2 className="section-title">Correction</h2>
              <iframe title="Correction" src={`/api/documents/${exam.correction.id}/file`} />
            </>
          )}
          {submitted && !exam.correction && !exam.paper_id && <p className="alert alert-warn">Aucune correction n’est hébergée pour ce sujet : comparez avec la source ou demandez à votre professeur.</p>}
        </section>

        <section className="exam-answers card stack">
          <nav className="kit-row" aria-label="Parties de l’examen">
            {parts.map((p, i) => (
              <button key={i} type="button" className={`chip ${part === i ? 'active' : ''}`} onClick={() => { save(); setPart(i) }}>
                {p.title}{p.points ? ` (${p.points} pts)` : ''}{answers[String(i)]?.trim() ? ' ✓' : ''}
              </button>
            ))}
          </nav>
          <label className="field" style={{ flex: 1 }}>
            <span>{parts[part].title}</span>
            <textarea className="input exam-editor" value={answers[String(part)] || ''} readOnly={submitted}
              onChange={(e) => { dirty.current = true; setAnswers({ ...answers, [String(part)]: e.target.value }) }}
              placeholder="Votre réponse rédigée (calculs, justifications, schémas décrits…). Les formules peuvent s’écrire en LaTeX : $f'(x)=2x$." />
          </label>
          {!submitted ? (
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span className="faint">{saved || 'Pas encore enregistré'}</span>
              <span className="row">
                <button type="button" className="btn btn-sm" onClick={() => { dirty.current = true; save() }}>Enregistrer</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={submit}>Rendre la copie</button>
              </span>
            </div>
          ) : (
            <div className="stack" style={{ gap: '.6rem' }}>
              {attempt.score != null ? (
                <div className="card kpi"><span className="kpi-value">{attempt.score}/{attempt.max_score}</span><span className="faint">{attempt.percent} % · auto-évaluation avec la correction</span></div>
              ) : (
                <form className="row" onSubmit={saveScore} style={{ gap: '.5rem', flexWrap: 'wrap' }}>
                  <label className="row" style={{ gap: '.35rem' }}>Ma note avec le barème
                    <input className="input" style={{ width: 80 }} inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} required /> / {attempt.max_score}</label>
                  <button className="btn btn-primary btn-sm">Enregistrer ma note</button>
                </form>
              )}
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-sm" onClick={() => navigate('/app/assistant', { state: {
                  subject: exam.subject_slug, mode: 'correction',
                  question: `Voici ma réponse à « ${parts[part].title} » du sujet « ${exam.title} ». Corrige-la comme un correcteur du BAC (sans inventer le corrigé officiel) :\n\n${(answers[String(part)] || '').slice(0, 6000)}` } })}>✨ Faire relire cette partie par le tuteur</button>
                <Link className="btn btn-sm btn-ghost" to="/app/bac/resultats">📊 Mes résultats</Link>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------ results
export function ExamResults() {
  const { user, loading } = useAuth()
  const { current, currentSubject, bySlug } = useSubjects()
  const [all, setAll] = useState(false)
  const { data, error, loading: busy, reload } = useFetch(user ? `/api/exam-attempts${all ? '' : `?subject=${current}`}` : null)
  if (loading) return <Loading />
  if (!user) return <LoginPrompt>Connectez-vous pour voir vos résultats d’examens.</LoginPrompt>
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head subject-head ilm-hero" style={{ '--subject': currentSubject.color }}>
        <h1>Mes résultats · {all ? 'toutes matières' : currentSubject.name}</h1>
        <p className="muted">Les examens passés dans la salle d’examen, avec votre temps et votre note (auto-évaluée avec la correction).</p>
        <SubjectSwitcher compact onChange={() => setAll(false)} />
        <label className="row" style={{ gap: '.35rem' }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Toutes les matières</label>
      </header>
      {busy && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <>
          <section className="subject-kpis">
            <div className="card kpi"><span className="kpi-value">{data.stats.submitted}</span><span className="faint">copie(s) rendue(s)</span></div>
            <div className="card kpi"><span className="kpi-value">{data.stats.average_percent != null ? `${data.stats.average_percent} %` : '—'}</span><span className="faint">moyenne ({data.stats.scored} copie(s) notée(s))</span></div>
            <div className="card kpi"><span className="kpi-value">{data.stats.total_minutes} min</span><span className="faint">de composition</span></div>
          </section>
          {all && Object.keys(data.stats.by_subject).length > 0 && (
            <section className="card stack">
              <h2 className="section-title" style={{ margin: 0 }}>Par matière</h2>
              {Object.entries(data.stats.by_subject).map(([slug, v]) => (
                <div key={slug} className="row" style={{ justifyContent: 'space-between' }}>
                  <span>{SUBJECT_EMOJI[slug]} {bySlug[slug]?.name || slug}</span>
                  <span className="faint">{v.count} copie(s) · {v.average_percent} %</span>
                </div>
              ))}
            </section>
          )}
          {!data.attempts.length ? <Empty icon="📝">Aucun examen passé {all ? '' : `en ${currentSubject.name} `}pour l’instant. Ouvrez l’Espace BAC et choisissez « Passer l’examen ».</Empty> : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th>Sujet</th><th>Date</th><th>Temps</th><th>Note</th><th /></tr></thead>
                <tbody>{data.attempts.map((a) => (
                  <tr key={a.id}>
                    <td>{SUBJECT_EMOJI[a.exam?.subject_slug]} {a.exam?.title}</td>
                    <td>{new Date(a.submitted_at || a.started_at).toLocaleDateString('fr-FR')}</td>
                    <td>{Math.round(a.duration_s / 60)} min</td>
                    <td>{a.status !== 'submitted' ? <span className="badge badge-amber">en cours</span> : a.score != null ? `${a.score}/${a.max_score} (${a.percent} %)` : 'à noter'}</td>
                    <td><Link className="btn btn-sm" to={`/app/bac/examen/${a.exam_id}`}>{a.status === 'submitted' ? 'Revoir' : 'Reprendre'}</Link></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
