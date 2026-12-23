// One assignment: the student does it (QCM, timed exam, exercise, task with a file);
// the teacher sees who handed in, the marks, opens the work and gives a grade /20 with feedback.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import Markdown from '../components/Markdown'
import GradingPanel from '../components/GradingPanel'
import { ErrorState, Loading, LoginPrompt } from '../components/States'
import { KIND_LABEL } from './Classes'
import './qcm.css'
import './classes.css'

const fmt = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

function Countdown({ endsAt, onEnd }) {
  const [left, setLeft] = useState(() => new Date(endsAt) - Date.now())
  const fired = useRef(false)
  useEffect(() => {
    const t = setInterval(() => {
      const l = new Date(endsAt) - Date.now()
      setLeft(l)
      if (l <= 0 && !fired.current) { fired.current = true; onEnd() }
    }, 500)
    return () => clearInterval(t)
  }, [endsAt, onEnd])
  const s = Math.max(0, Math.floor(left / 1000))
  return <span className={`badge ${s < 120 ? 'badge-red' : 'badge-cyan'}`} role="timer" aria-live="off">⏱ {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
}

function Paper({ a, onSubmitted }) {
  const [answers, setAnswers] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = useCallback(async () => {
    setBusy(true); setError(null)
    try {
      const d = await api.post(`/api/assignments/${a.id}/submit`, { answers: a.paper.map((q) => ({ question_id: q.id, chosen: answers[q.id] || [] })) })
      onSubmitted(d.assignment)
    } catch (e) { setError(e); setBusy(false) }
  }, [a, answers, onSubmitted])
  const toggle = (q, idx) => setAnswers((cur) => {
    const prev = cur[q.id] || []
    const next = q.multiple ? (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]) : [idx]
    return { ...cur, [q.id]: next }
  })
  const answered = a.paper.filter((q) => (answers[q.id] || []).length).length
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', position: 'sticky', top: '4rem', zIndex: 2 }}>
        <span className="badge">{answered}/{a.paper.length} répondue(s)</span>
        {a.ends_at && <Countdown endsAt={a.ends_at} onEnd={submit} />}
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      {a.paper.map((q, n) => (
        <div key={q.id} className="card stack" style={{ gap: '0.5rem' }}>
          <strong>{n + 1}. {q.prompt}</strong>
          {q.multiple && <span className="faint">Plusieurs réponses possibles.</span>}
          <div className="stack" style={{ gap: '0.4rem' }} role={q.multiple ? 'group' : 'radiogroup'} aria-label={`Question ${n + 1}`}>
            {q.choices.map((c, idx) => {
              const on = (answers[q.id] || []).includes(idx)
              return (
                <button key={idx} type="button" role={q.multiple ? 'checkbox' : 'radio'} aria-checked={on} className={`choice ${on ? 'on' : ''}`} onClick={() => toggle(q, idx)}>
                  <span className="choice-key">{String.fromCharCode(65 + idx)}</span>{c}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <div><button className="btn btn-primary" disabled={busy} onClick={submit}>Rendre la copie</button></div>
    </div>
  )
}

function Correction({ a }) {
  const details = Object.fromEntries((a.mine.details || []).map((d) => [d.question_id, d]))
  return (
    <div className="stack">
      {a.paper.map((q, n) => {
        const d = details[q.id] || { chosen: [], correct: false }
        return (
          <div key={q.id} className={`card stack qcm-result ${d.correct ? 'ok' : 'ko'}`} style={{ gap: '0.4rem' }}>
            <strong>{n + 1}. {q.prompt}</strong>
            <ul className="check-list">
              {q.choices.map((c, idx) => {
                const right = q.answer.includes(idx); const chosen = d.chosen.includes(idx)
                return <li key={idx} className={right ? 'good' : chosen ? 'bad' : 'faint'}>{right ? '✓ ' : chosen ? '✗ ' : ''}{c}{chosen && ' (votre choix)'}</li>
              })}
            </ul>
            {q.explanation && <p className="muted" style={{ margin: 0 }}>{q.explanation}</p>}
          </div>
        )
      })}
    </div>
  )
}

function HandIn({ a, onSubmitted, initial = '' }) {
  const [text, setText] = useState(initial)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null)
    const form = new FormData()
    form.append('text', text)
    if (file) form.append('file', file)
    try { onSubmitted((await api.upload(`/api/assignments/${a.id}/submit`, form)).assignment) } catch (err) { setError(err); setBusy(false) }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <strong>Rendre mon travail</strong>
      {error && <div className="alert alert-error">{error.message}</div>}
      <label className="field">Ma réponse<textarea className="input" rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="field">Fichier : photo de la copie, PDF ou Word (25 Mo)
        <input className="input" type="file" accept="image/*,.pdf,.docx" capture="environment" onChange={(e) => setFile(e.target.files[0] || null)} />
      </label>
      <div><button className="btn btn-primary" disabled={busy || (a.kind === 'task' && !text.trim() && !file)}>Rendre</button></div>
    </form>
  )
}

function StudentView({ a, setA }) {
  const mine = a.mine
  const start = async () => setA((await api.post(`/api/assignments/${a.id}/start`)).assignment)
  if (mine?.status === 'submitted') {
    return (
      <div className="stack">
        <div className={`alert ${mine.late ? 'alert-warn' : 'alert-ok'}`}>
          Rendu le {fmt(mine.submitted_at)}{mine.late ? ' (en retard)' : ''}.
          {mine.score != null && <> Score : <strong>{mine.score}/{mine.total}</strong>.</>}
          {mine.grade != null && <> Note : <strong>{mine.grade}/20</strong>.</>}
        </div>
        {mine.feedback && <div className="card"><strong>Commentaire du professeur</strong><p style={{ margin: '0.3rem 0 0', whiteSpace: 'pre-wrap' }}>{mine.feedback}</p></div>}
        {mine.text && <div className="card"><strong>Ma réponse</strong><p style={{ whiteSpace: 'pre-wrap' }}>{mine.text}</p></div>}
        {mine.file_url && <a className="btn btn-sm" href={mine.file_url} target="_blank" rel="noreferrer">📄 {mine.file_name}</a>}
        {a.paper && <Correction a={a} />}
      </div>
    )
  }
  if (mine?.status === 'returned') {
    return (
      <div className="stack">
        <div className="alert alert-warn">↩ Votre professeur vous demande de reprendre ce travail{mine.grade != null ? ` (note provisoire : ${mine.grade}/20)` : ''}.</div>
        {mine.feedback && <div className="card"><strong>Commentaire du professeur</strong><p style={{ margin: '0.3rem 0 0', whiteSpace: 'pre-wrap' }}>{mine.feedback}</p></div>}
        {mine.text && <details className="card"><summary>Ma première réponse</summary><p style={{ whiteSpace: 'pre-wrap' }}>{mine.text}</p></details>}
        <HandIn a={a} onSubmitted={setA} initial={mine.text || ''} />
      </div>
    )
  }
  if (a.closed) return <div className="alert">Ce devoir est fermé.</div>
  if (a.kind === 'qcm' || a.kind === 'exam') {
    if (!a.paper) {
      return (
        <div className="card stack">
          <p style={{ margin: 0 }}>{a.questions} questions{a.time_limit_min ? `, ${a.time_limit_min} minutes. Le chronomètre démarre dès que vous commencez et la copie est rendue automatiquement à la fin.` : '.'}</p>
          <div><button className="btn btn-primary" onClick={start}>Commencer</button></div>
        </div>
      )
    }
    return <Paper a={a} onSubmitted={setA} />
  }
  return (
    <div className="stack">
      {a.kind === 'exercise' && a.exercise_id && (
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span>📝 {a.exercise}</span>
          <Link className="btn btn-sm" to={`/app/exercices?id=${a.exercise_id}`}>Ouvrir l’exercice</Link>
        </div>
      )}
      <HandIn a={a} onSubmitted={setA} />
    </div>
  )
}

function GradeRow({ r, rubric, onSaved, checked, onCheck }) {
  const s = r.submission
  const [open, setOpen] = useState(false)
  const status = !s ? <span className="faint">Pas commencé</span>
    : s.status === 'submitted' ? `Rendu ${fmt(s.submitted_at)}${s.late ? ' · retard' : ''}`
      : s.status === 'returned' ? '↩ Renvoyé pour correction' : 'Commencé'
  return (
    <>
      <tr>
        <td><input type="checkbox" aria-label={`Sélectionner ${r.student}`} checked={checked} disabled={s?.status === 'submitted'} onChange={onCheck} /></td>
        <th scope="row">{r.student}{r.group ? <small className="faint"> · {r.group}</small> : null}</th>
        <td>{status}</td>
        <td>{s?.score != null ? `${s.score}/${s.total}` : '—'}</td>
        <td>{s?.grade != null ? `${s.grade}/20` : '—'}</td>
        <td>{(s?.status === 'submitted' || s?.status === 'returned') && <button className="btn btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? 'Fermer' : 'Voir / noter'}</button>}</td>
      </tr>
      {open && s && (
        <tr><td colSpan={6}><GradingPanel submission={s} rubric={rubric} onSaved={onSaved} /></td></tr>
      )}
    </>
  )
}

function TeacherView({ a, reload }) {
  const navigate = useNavigate()
  const done = a.roster.filter((r) => r.submission?.status === 'submitted')
  const grades = done.map((r) => r.submission.grade).filter((g) => g != null)
  const [sel, setSel] = useState([])
  const [note, setNote] = useState(null)
  const [classes, setClasses] = useState(null)
  const toggle = async () => { await api.patch(`/api/assignments/${a.id}`, { closed: !a.closed }); reload() }
  const remind = async () => {
    try { const r = await api.post(`/api/assignments/${a.id}/remind`, { student_ids: sel }); setNote({ ok: true, text: `Rappel envoyé à ${r.sent} élève(s).` }); setSel([]) } catch (e) { setNote({ ok: false, text: e.message }) }
  }
  const duplicate = async (classId) => {
    try { const r = await api.post(`/api/assignments/${a.id}/duplicate`, { class_id: classId }); navigate(`/app/devoirs/${r.assignment.id}`) } catch (e) { setNote({ ok: false, text: e.message }) }
  }
  const openDup = async () => setClasses((await api.get('/api/classes')).classes.filter((c) => c.my_role === 'teacher' && !c.archived))
  const missing = a.roster.length - done.length
  return (
    <div className="stack">
      <div className="row no-print">
        <span className="badge badge-cyan">{done.length}/{a.roster.length} rendu(s)</span>
        {grades.length > 0 && <span className="badge">Moyenne {(grades.reduce((x, y) => x + y, 0) / grades.length).toFixed(2)}/20</span>}
        {a.rubric?.length > 0 && <span className="badge" title={a.rubric.map((c) => `${c.label} (${c.points})`).join(' · ')}>Barème : {a.rubric.length} critères</span>}
        <button className="btn btn-sm" onClick={toggle}>{a.closed ? 'Ouvrir le devoir' : 'Fermer le devoir'}</button>
        <button className="btn btn-sm" disabled={!missing} onClick={remind} title="Notifier les élèves qui n’ont pas rendu (ou ceux cochés)">⏰ Relancer {sel.length ? `${sel.length} élève(s)` : `les ${missing} sans copie`}</button>
        <button className="btn btn-sm btn-ghost" onClick={openDup}>⧉ Dupliquer</button>
        <a className="btn btn-sm btn-ghost" href="#" onClick={(e) => { e.preventDefault(); window.print() }}>🖨 Imprimer le sujet</a>
      </div>
      {note && <div className={`alert ${note.ok ? 'alert-ok' : 'alert-error'}`}>{note.text}</div>}
      {classes && (
        <div className="card row">
          <span>Dupliquer dans :</span>
          {classes.map((c) => <button key={c.id} className="btn btn-sm" onClick={() => duplicate(c.id)}>{c.name}{c.id === a.class_id ? ' (cette classe)' : ''}</button>)}
          <button className="btn btn-sm btn-ghost" onClick={() => setClasses(null)}>Annuler</button>
          <small className="faint" style={{ flexBasis: '100%' }}>La copie est créée fermée : fixez la date puis ouvrez-la.</small>
        </div>
      )}
      <div className="heat-wrap no-print">
        <table className="table">
          <thead><tr><th scope="col"><span className="sr-only">Sélection</span></th><th scope="col">Élève</th><th scope="col">Statut</th><th scope="col">Score</th><th scope="col">Note</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{a.roster.map((r) => (
            <GradeRow key={r.student_id} r={r} rubric={a.rubric || []} onSaved={reload} checked={sel.includes(r.student_id)}
              onCheck={() => setSel((v) => (v.includes(r.student_id) ? v.filter((x) => x !== r.student_id) : [...v, r.student_id]))} />
          ))}</tbody>
        </table>
      </div>
      {a.paper && (
        <ol className="print-only print-paper">
          {a.paper.map((q) => <li key={q.id}><p>{q.prompt}</p><ul>{q.choices.map((ch, i) => <li key={i}>☐ {String.fromCharCode(65 + i)}. {ch}</li>)}</ul></li>)}
        </ol>
      )}
      {a.paper && (
        <details className="no-print"><summary>Voir le sujet et le corrigé ({a.paper.length} questions)</summary>
          <ol>{a.paper.map((q) => <li key={q.id}>{q.prompt} <span className="faint">→ {q.answer.map((i) => q.choices[i]).join(' ; ')}</span></li>)}</ol>
        </details>
      )}
    </div>
  )
}

export default function AssignmentPage() {
  const { id } = useParams()
  const { user, loading } = useAuth()
  const [a, setA] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => api.get(`/api/assignments/${id}`).then((d) => setA(d.assignment)).catch(setError), [id])
  useEffect(() => { if (user) load() }, [user, load])
  if (loading) return <Loading />
  if (!user) return <LoginPrompt>Connectez-vous pour voir ce devoir.</LoginPrompt>
  if (error) return <ErrorState error={error} onRetry={load} />
  if (!a) return <Loading />
  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <div>
        <Link to={`/app/classes/${a.class_id}`} className="faint">← {a.class_name}</Link>
        <h1 style={{ margin: '0.2rem 0 0' }}>{a.title}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {KIND_LABEL[a.kind]}{a.chapter ? ` · ${a.chapter}` : ''}{a.due_at ? ` · à rendre avant le ${fmt(a.due_at)}` : ''}{a.time_limit_min ? ` · ${a.time_limit_min} min` : ''}
        </p>
      </div>
      {a.instructions && <div className="card"><Markdown>{a.instructions}</Markdown></div>}
      {a.roster ? <TeacherView a={a} reload={load} /> : <StudentView a={a} setA={setA} />}
    </div>
  )
}
