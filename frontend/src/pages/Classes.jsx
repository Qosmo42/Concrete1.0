// Classes: list / join / create, and one class page (fil, devoirs, membres, progression).
import QRCode from 'qrcode'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { useCall } from '../lib/call'
import LiveQuiz from '../components/LiveQuiz'
import { onLive } from '../lib/live'
import ConfirmDialog from '../components/ConfirmDialog'
import Markdown from '../components/Markdown'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import './pages.css'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import './classes.css'

export const KIND_LABEL = { qcm: 'QCM', exam: 'Examen blanc', exercise: 'Exercice', task: 'Travail à rendre' }
const fmt = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

export function statusOf(a) {
  const mine = a.mine
  if (mine?.status === 'submitted') return mine.grade != null ? `Rendu · ${mine.grade}/20` : 'Rendu'
  if (a.closed) return 'Fermé'
  if (mine?.status === 'started') return 'Commencé'
  if (a.due_at && new Date(a.due_at) < new Date()) return 'En retard'
  return 'À faire'
}

// --------------------------------------------------------------------------- list
// v10.3 — QR code of the class code: students scan it and land on « Mes classes » with the code filled in.
function ClassQr({ code, name }) {
  const [qr, setQr] = useState(null)
  const url = `${window.location.origin}/app/classes?code=${encodeURIComponent(code)}`
  const show = async () => setQr(qr ? null : await QRCode.toDataURL(url, { margin: 1, width: 260 }))
  useEffect(() => { setQr(null) }, [code])
  return (
    <>
      <button className="btn btn-sm" onClick={show} aria-expanded={!!qr}>▦ QR code</button>
      {qr && (
        <div className="class-qr card anim-in">
          <img src={qr} alt={`QR code pour rejoindre ${name}`} width={200} height={200} />
          <div className="stack" style={{ gap: '.4rem' }}>
            <strong>{name}</strong>
            <span className="faint">Les élèves scannent ce code avec leur téléphone : la page « Mes classes » s’ouvre avec le code {code} déjà rempli.</span>
            <div className="row" style={{ gap: '.4rem' }}>
              <a className="btn btn-sm" href={qr} download={`qr-classe-${code}.png`}>⬇ Télécharger l’image</a>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export function ClassesHome() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const { data, error, reload } = useFetch(user ? '/api/classes' : null)
  const [joinParams] = useSearchParams()
  const [code, setCode] = useState(() => (joinParams.get('code') || '').toUpperCase().slice(0, 12))   // v10.3: from the class QR code
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [msg, setMsg] = useState(null)
  const { subjects } = useSubjects()
  const mine = user?.subjects?.length ? subjects.filter((s) => user.subjects.includes(s.slug)) : subjects

  if (loading) return <Loading />
  if (!user) return <LoginPrompt>Connectez-vous pour rejoindre la classe de votre professeur.</LoginPrompt>
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />

  const join = async (e) => {
    e.preventDefault(); setMsg(null)
    try {
      const d = await api.post('/api/classes/join', { code })
      if (d.pending) { setMsg({ ok: true, text: d.message }); setCode(''); reload(); return }
      navigate(`/app/classes/${d.classroom.id}`)
    } catch (err) { setMsg(err.message) }
  }
  const create = async (e) => {
    e.preventDefault(); setMsg(null)
    try { const d = await api.post('/api/classes', { name, subject: subject || mine[0]?.slug }); navigate(`/app/classes/${d.classroom.id}`) } catch (err) { setMsg(err.message) }
  }
  return (
    <div className="stack" style={{ maxWidth: 980 }}>
      <div>
        <h1 style={{ margin: 0 }}>Mes classes</h1>
        <p className="muted">Annonces, cours partagés, devoirs, examens blancs, discussion et appels vidéo de la classe.</p>
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text || msg}</div>}
      {data.pending?.length > 0 && (
        <div className="card stack" style={{ gap: '.3rem' }}>
          <strong>Demandes en attente</strong>
          {data.pending.map((p) => <span key={p.id} className="faint">⏳ {p.class_name} : en attente de l’accord du professeur</span>)}
        </div>
      )}
      <div className="grid class-forms">
        <form className="card stack" onSubmit={join}>
          <strong>Rejoindre une classe</strong>
          <label className="field">Code donné par votre professeur
            <input className="input class-code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} placeholder="EX. K7P2QD" autoComplete="off" />
          </label>
          <button className="btn btn-primary" disabled={code.trim().length < 4}>Rejoindre</button>
        </form>
        {data.can_create && (
          <form className="card stack" onSubmit={create}>
            <strong>Créer une classe</strong>
            <label className="field">Nom de la classe
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ex. 2BAC PC 1" />
            </label>
            <label className="field">Matière
              <select className="input" value={subject || mine[0]?.slug || ''} onChange={(e) => setSubject(e.target.value)}>
                {mine.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
              </select>
            </label>
            <button className="btn btn-primary" disabled={!name.trim()}>Créer et obtenir le code</button>
          </form>
        )}
      </div>
      {data.classes.length === 0 ? <Empty icon="🏫">Vous n’êtes dans aucune classe pour l’instant.</Empty> : (
        <div className="grid class-list">
          {data.classes.map((c) => (
            <Link key={c.id} to={`/app/classes/${c.id}`} className="card card-link stack" style={{ gap: '0.3rem' }}>
              <strong style={{ fontSize: '1.1rem' }}>{SUBJECT_EMOJI[c.subject] || '🏫'} {c.name}{c.archived ? ' (archivée)' : ''}</strong>
              <span className="muted">{c.my_role === 'teacher' ? `Vous êtes professeur · code ${c.code}` : `Prof. ${c.teacher}`}</span>
              <span className="faint">{c.students_count} élève(s)</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

// --------------------------------------------------------------------------- posts
function PostForm({ classId, chapters, onDone }) {
  const [kind, setKind] = useState('resource')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [chapter, setChapter] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null)
    const form = new FormData()
    Object.entries({ kind, title, body, link, chapter_id: chapter }).forEach(([k, v]) => form.append(k, v))
    if (file) form.append('file', file)
    try {
      await api.upload(`/api/classes/${classId}/posts`, form)
      setTitle(''); setBody(''); setLink(''); setFile(null); onDone()
    } catch (err) { setError(err) } finally { setBusy(false) }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <div className="row">
        <button type="button" className={`btn btn-sm ${kind === 'resource' ? 'btn-primary' : ''}`} onClick={() => setKind('resource')}>📎 Partager un cours / PDF</button>
        <button type="button" className={`btn btn-sm ${kind === 'announcement' ? 'btn-primary' : ''}`} onClick={() => setKind('announcement')}>📢 Annonce</button>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      <label className="field">Titre<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
      <label className="field">Message (facultatif)<textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      {kind === 'resource' && (
        <div className="grid class-forms">
          <label className="field">Fichier (PDF, Word, image, audio · 25 Mo)
            <input className="input" type="file" accept=".pdf,.docx,image/*,audio/*" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
          <label className="field">Ou un lien
            <input className="input" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
          </label>
          <label className="field">Chapitre
            <select className="input" value={chapter} onChange={(e) => setChapter(e.target.value)}>
              <option value="">—</option>
              {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        </div>
      )}
      <div><button className="btn btn-primary" disabled={busy || !(title || body || file || link)}>Publier pour la classe</button></div>
    </form>
  )
}

function Posts({ data, chapters, reload }) {
  const teacher = data.classroom.my_role === 'teacher'
  const [confirm, setConfirm] = useState(null)
  return (
    <div className="stack">
      {teacher && <PostForm classId={data.classroom.id} chapters={chapters} onDone={reload} />}
      {data.posts.length === 0 ? <Empty icon="📢">Aucune annonce ni ressource pour l’instant.</Empty> : data.posts.map((p) => (
        <article key={p.id} className="card stack class-post" style={{ gap: '0.4rem' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{p.kind === 'announcement' ? '📢' : '📎'} {p.title || p.file_name || 'Annonce'}</strong>
            <span className="faint">{p.author} · {fmt(p.created_at)}</span>
          </div>
          {p.chapter && <span className="badge">{p.chapter}</span>}
          {p.body && <Markdown>{p.body}</Markdown>}
          <div className="row">
            {p.file_url && <a className="btn btn-sm" href={p.file_url} target="_blank" rel="noreferrer">📄 Ouvrir {p.file_name}</a>}
            {p.file_url && <a className="btn btn-sm btn-ghost" href={`${p.file_url}?download=1`}>Télécharger</a>}
            {p.link && <a className="btn btn-sm" href={p.link} target="_blank" rel="noopener noreferrer">🔗 Ouvrir le lien ↗</a>}
            {teacher && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm(p)}>Supprimer</button>}
          </div>
        </article>
      ))}
      {confirm && <ConfirmDialog title="Supprimer cette publication ?" danger confirmLabel="Supprimer"
        message="Elle disparaîtra pour toute la classe, avec son fichier." onCancel={() => setConfirm(null)}
        onConfirm={async () => { await api.del(`/api/class-posts/${confirm.id}`); setConfirm(null); reload() }} />}
    </div>
  )
}

// --------------------------------------------------------------------------- assignments
function AssignmentForm({ classId, chapters, onDone }) {
  const [f, setF] = useState({ kind: 'qcm', title: '', instructions: '', chapter_id: '', count: 10, time_limit_min: 30, exercise_id: '', due_at: '' })
  const [rubric, setRubric] = useState([])
  const rubricTotal = rubric.reduce((t, c) => t + (parseFloat(String(c.points).replace(',', '.')) || 0), 0)
  const [exercises, setExercises] = useState([])
  const [error, setError] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  useEffect(() => {
    if (f.kind === 'exercise') api.get(`/api/exercises${f.chapter_id ? `?chapter_id=${f.chapter_id}` : ''}`).then((d) => setExercises(d.exercises)).catch(() => {})
  }, [f.kind, f.chapter_id])
  const submit = async (e) => {
    e.preventDefault(); setError(null)
    try {
      const withRubric = (f.kind === 'task' || f.kind === 'exercise') && rubric.length
      await api.post(`/api/classes/${classId}/assignments`, { ...f, due_at: f.due_at ? new Date(f.due_at).toISOString() : null,
        ...(withRubric ? { rubric: rubric.map((c) => ({ label: c.label, points: c.points })) } : {}) })
      setF({ ...f, title: '', instructions: '' }); setRubric([]); onDone()
    } catch (err) { setError(err) }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <strong>Nouveau devoir</strong>
      {error && <div className="alert alert-error">{error.message}</div>}
      <div className="row">
        {Object.entries(KIND_LABEL).map(([k, label]) => (
          <button key={k} type="button" className={`btn btn-sm ${f.kind === k ? 'btn-primary' : ''}`} onClick={() => setF({ ...f, kind: k })}>{label}</button>
        ))}
      </div>
      <p className="faint" style={{ margin: 0 }}>
        {{ qcm: 'Questions tirées une fois pour toute la classe, corrigées automatiquement.',
          exam: 'Chronométré, noté sur 20 automatiquement. Sans chapitre : sujet sur tout le programme, pondéré comme le BAC.',
          exercise: 'Un exercice corrigé de la bibliothèque, à faire puis à rendre.',
          task: 'Consigne libre : l’élève rend un texte et/ou un fichier (photo de sa copie, PDF…), vous notez sur 20.' }[f.kind]}
      </p>
      <div className="grid class-forms">
        <label className="field">Titre<input className="input" value={f.title} onChange={set('title')} maxLength={160} /></label>
        <label className="field">Chapitre
          <select className="input" value={f.chapter_id} onChange={set('chapter_id')}>
            <option value="">{f.kind === 'exam' ? 'Tout le programme' : '—'}</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        {(f.kind === 'qcm' || f.kind === 'exam') && (
          <label className="field">Nombre de questions<input className="input" type="number" min={1} max={40} value={f.count} onChange={set('count')} /></label>
        )}
        {f.kind === 'exam' && (
          <label className="field">Durée (minutes)<input className="input" type="number" min={5} max={240} value={f.time_limit_min} onChange={set('time_limit_min')} /></label>
        )}
        {f.kind === 'exercise' && (
          <label className="field">Exercice
            <select className="input" value={f.exercise_id} onChange={set('exercise_id')}>
              <option value="">Choisir…</option>
              {exercises.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </label>
        )}
        <label className="field">À rendre avant (facultatif)<input className="input" type="datetime-local" value={f.due_at} onChange={set('due_at')} /></label>
      </div>
      <label className="field">Consigne (facultatif)<textarea className="input" rows={3} value={f.instructions} onChange={set('instructions')} /></label>
      {(f.kind === 'task' || f.kind === 'exercise') && (
        <div className="rubric-builder">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '.95rem' }}>Barème (facultatif)</strong>
            <span className="faint">{rubric.length ? `Total ${rubricTotal} pts → ramené sur 20` : 'Sans barème : note directe /20'}</span>
          </div>
          {rubric.map((c, i) => (
            <div key={i} className="row">
              <input className="input" placeholder="Critère (ex. Légendes du schéma)" value={c.label} maxLength={120}
                onChange={(e) => setRubric(rubric.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input className="input" style={{ width: '6rem' }} inputMode="decimal" aria-label="Points" value={c.points}
                onChange={(e) => setRubric(rubric.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRubric(rubric.filter((_, j) => j !== i))} aria-label="Supprimer le critère">✕</button>
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn btn-sm" disabled={rubric.length >= 12} onClick={() => setRubric([...rubric, { label: '', points: 2 }])}>+ Critère</button>
            {!rubric.length && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRubric([
              { label: 'Exploitation des documents (valeurs, comparaisons)', points: 6 }, { label: 'Mobilisation des connaissances', points: 6 },
              { label: 'Raisonnement et conclusion', points: 5 }, { label: 'Rédaction, schéma, vocabulaire', points: 3 }])}>Modèle « type BAC »</button>}
          </div>
        </div>
      )}
      <div><button className="btn btn-primary" disabled={!f.title.trim() || rubric.some((c) => !c.label.trim())}>Donner le devoir</button></div>
    </form>
  )
}

function Assignments({ data, chapters, reload }) {
  const teacher = data.classroom.my_role === 'teacher'
  return (
    <div className="stack">
      {teacher && <AssignmentForm classId={data.classroom.id} chapters={chapters} onDone={reload} />}
      {data.assignments.length === 0 ? <Empty icon="📝">Aucun devoir pour l’instant.</Empty> : (
        <ul className="class-assignments">
          {data.assignments.map((a) => (
            <li key={a.id}>
              <Link to={`/app/devoirs/${a.id}`} className="card card-link class-assignment">
                <span className="badge">{KIND_LABEL[a.kind]}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong>{a.title}</strong>
                  <small className="faint">{a.chapter || (a.kind === 'exam' ? 'Tout le programme' : '')}{a.due_at ? ` · avant le ${fmt(a.due_at)}` : ''}{a.time_limit_min ? ` · ${a.time_limit_min} min` : ''}</small>
                </span>
                <span className="class-status">{teacher ? `${a.submitted}/${a.students} rendu(s)${a.closed ? ' · fermé' : ''}` : statusOf(a)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// --------------------------------------------------------------------------- live classes
function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function LiveBanner({ classId }) {
  const [live, setLive] = useState(null)
  useEffect(() => {
    const load = () => api.get(`/api/classes/${classId}/live-sessions`).then((d) => setLive(d.sessions.find((x) => x.status === 'live') || null)).catch(() => {})
    load()
    return onLive((e) => { if (e.type === 'call' || e.type === 'notification') load() })
  }, [classId])
  if (!live) return null
  return (
    <Link to={`/app/classes/${classId}/direct/${live.id}`} className="card live-banner">
      <span className="live-dot" aria-hidden="true" /> <strong>En direct : {live.title}</strong>
      <span className="muted">{live.teacher}</span><span className="btn btn-sm btn-primary">{live.role === 'teacher' ? 'Ouvrir' : 'Entrer'}</span>
    </Link>
  )
}

function LiveSessions({ classroom, teacher }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const navigate = useNavigate()
  const load = () => api.get(`/api/classes/${classroom.id}/live-sessions`).then(setData).catch((e) => setError(e.message))
  useEffect(() => { load() }, [classroom.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (now) => setForm({ title: '', description: '', now, at: toLocalInput(new Date(Date.now() + 3600_000)), duration: 60, waiting_room: true, board: true, start_muted: true })
  const create = async (e) => {
    e.preventDefault(); setError(null)
    try {
      const body = { title: form.title, description: form.description, duration_min: Number(form.duration), board: form.board,
        waiting_room: form.waiting_room, start_muted: form.start_muted, start_now: form.now }
      if (!form.now) body.scheduled_at = new Date(form.at).toISOString()
      const r = await api.post(`/api/classes/${classroom.id}/live-sessions`, body)
      navigate(`/app/classes/${classroom.id}/direct/${r.session.id}`)
    } catch (err) { setError(err.message) }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const label = { live: '🔴 En cours', scheduled: '📅 Prévue', ended: '✔ Terminée' }
  return (
    <div className="stack">
      {teacher && !form && (
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">Faites cours en vidéo avec la classe : salle d’attente, tableau partagé, mains levées, questions, présence.</span>
          <span className="row"><button className="btn btn-primary btn-sm" onClick={() => open(true)}>🔴 Démarrer maintenant</button>
            <button className="btn btn-sm" onClick={() => open(false)}>📅 Programmer</button></span>
        </div>
      )}
      {form && (
        <form className="card stack" onSubmit={create}>
          <strong>{form.now ? 'Démarrer une classe en direct' : 'Programmer une classe en direct'}</strong>
          <label className="field">Titre<input className="input" value={form.title} maxLength={120} onChange={set('title')} placeholder="Ex. Révision : la méiose" /></label>
          <label className="field">Description (facultatif)<textarea className="input" rows={2} maxLength={1000} value={form.description} onChange={set('description')} /></label>
          {!form.now && <div className="row">
            <label className="field">Date et heure<input className="input" type="datetime-local" value={form.at} onChange={set('at')} required /></label>
            <label className="field">Durée (min)<input className="input" type="number" min={10} max={240} value={form.duration} onChange={set('duration')} /></label>
          </div>}
          <label className="row"><input type="checkbox" checked={form.waiting_room} onChange={set('waiting_room')} />🚪 Salle d’attente (j’admets les élèves)</label>
          <label className="row"><input type="checkbox" checked={form.start_muted} onChange={set('start_muted')} />🔇 Élèves muets en entrant</label>
          <label className="row"><input type="checkbox" checked={form.board} onChange={set('board')} />🧑‍🏫 Tableau partagé pour la séance</label>
          <div className="row"><button className="btn btn-primary">{form.now ? 'Ouvrir la classe' : 'Programmer et prévenir les élèves'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Annuler</button></div>
        </form>
      )}
      {error && <div className="alert alert-error">{error}</div>}
      {!data && !error && <Loading />}
      {data && data.sessions.length === 0 && <Empty icon="🔴">Aucune classe en direct pour l’instant.</Empty>}
      {data?.sessions.map((x) => (
        <Link key={x.id} to={`/app/classes/${classroom.id}/direct/${x.id}`} className="card row live-row" style={{ justifyContent: 'space-between' }}>
          <span><strong>{x.title}</strong><br /><small className="faint">{label[x.status]} · {new Date(x.started_at || x.scheduled_at || Date.now()).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
          <span className="btn btn-sm">{x.status === 'live' ? (teacher ? 'Ouvrir' : 'Entrer') : x.status === 'ended' && teacher ? 'Présence' : 'Voir'}</span>
        </Link>
      ))}
    </div>
  )
}

// --------------------------------------------------------------------------- Ilmova Boards of the class
function ClassBoards({ classroom, teacher }) {
  const [boards, setBoards] = useState(null)
  const [error, setError] = useState(null)
  const navigate = useNavigate()
  useEffect(() => {
    api.get('/api/boards').then((d) => setBoards(d.boards.filter((b) => b.class_id === classroom.id))).catch((e) => setError(e.message))
  }, [classroom.id])
  const create = async () => {
    try {
      const r = await api.post('/api/boards', { class_id: classroom.id, title: `Cours · ${classroom.name}`, background: 'grid' })
      navigate(`/app/tableaux/${r.board.id}`)
    } catch (e) { setError(e.message) }
  }
  return (
    <div className="stack">
      {teacher && (
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">Un tableau de classe est visible par tous vos élèves, en direct. Vous décidez qui peut écrire.</span>
          <button className="btn btn-primary btn-sm" onClick={create}>＋ Nouveau tableau de classe</button>
        </div>
      )}
      {error && <div className="alert alert-error">{error}</div>}
      {!boards && !error && <Loading />}
      {boards && boards.length === 0 && <Empty icon="🧑‍🏫">Aucun tableau partagé dans cette classe pour l’instant.</Empty>}
      {boards?.map((b) => (
        <article key={b.id} className="card row" style={{ justifyContent: 'space-between' }}>
          <span><strong>{b.title}</strong><br /><small className="faint">{b.pages} page{b.pages > 1 ? 's' : ''} · {b.owner}</small></span>
          <Link className="btn btn-sm" to={`/app/tableaux/${b.id}`}>Ouvrir</Link>
        </article>
      ))}
    </div>
  )
}

// --------------------------------------------------------------------------- members & progress
// v10.1 — demandes d'inscription, ajout d'élèves en lot
function TeacherTools({ c, reload }) {
  const reqs = useFetch(`/api/classes/${c.id}/requests`)
  const [names, setNames] = useState('')
  const [report, setReport] = useState(null)
  const [err, setErr] = useState(null)
  const answer = async (r, action) => { await api.post(`/api/classes/${c.id}/requests/${r.id}/${action}`).catch((e) => setErr(e.message)); reqs.reload(); reload() }
  const add = async (e) => {
    e.preventDefault(); setErr(null)
    try { const r = await api.post(`/api/classes/${c.id}/members/add`, { names }); setReport(r.report); setNames(''); reload() } catch (e2) { setErr(e2.message) }
  }
  const list = reqs.data?.requests || []
  return (
    <>
      {(c.join_approval || list.length > 0) && (
        <div className="card stack">
          <strong>Demandes d’inscription {list.length ? `(${list.length})` : ''}</strong>
          {!list.length ? <span className="faint">Aucune demande en attente.</span> : (
            <ul className="join-requests" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {list.map((r) => (
                <li key={r.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <span><strong>{r.name}</strong> <small className="faint">{r.username}{r.class_name ? ` · ${r.class_name}` : ''} · {fmt(r.requested_at)}</small></span>
                  <span className="row">
                    <button className="btn btn-sm btn-primary" onClick={() => answer(r, 'approve')}>Accepter</button>
                    <button className="btn btn-sm btn-ghost btn-danger" onClick={() => answer(r, 'reject')}>Refuser</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <form className="card stack" onSubmit={add}>
        <strong>Ajouter des élèves qui ont déjà un compte</strong>
        <p className="faint" style={{ margin: 0 }}>Collez leurs identifiants ou e-mails, un par ligne (ou une colonne copiée depuis Excel / un CSV).</p>
        <textarea className="input" rows={3} value={names} onChange={(e) => setNames(e.target.value)} placeholder={'salma.b\nyoussef2008\neleve@exemple.ma'} />
        <div><button className="btn btn-sm btn-primary" disabled={!names.trim()}>Ajouter à la classe</button></div>
        {err && <div className="alert alert-error">{err}</div>}
        {report && (
          <ul className="bulk-report faint" style={{ margin: 0 }}>
            <li>✓ Ajoutés : {report.added.length ? report.added.join(', ') : 'aucun'}</li>
            {report.already.length > 0 && <li>Déjà dans la classe : {report.already.join(', ')}</li>}
            {report.unknown.length > 0 && <li>Introuvables : {report.unknown.join(', ')} (vérifiez l’orthographe, ou demandez un compte à l’administration)</li>}
            {report.not_student.length > 0 && <li>Pas des comptes élèves : {report.not_student.join(', ')}</li>}
            {report.full?.length > 0 && <li>Classe complète, non ajoutés : {report.full.join(', ')}</li>}
          </ul>
        )}
      </form>
    </>
  )
}

function GroupInput({ classId, member, onSaved }) {
  const [v, setV] = useState(member.group || '')
  const save = async () => { if (v !== (member.group || '')) { await api.patch(`/api/classes/${classId}/members/${member.id}`, { group: v }).catch(() => {}); onSaved() } }
  return <input className="input group-input" value={v} maxLength={40} placeholder="Groupe" aria-label={`Groupe de ${member.name}`}
    list={`groups-${classId}`} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
}

function Members({ data, reload, me }) {
  const c = data.classroom
  const teacher = c.my_role === 'teacher'
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const patch = async (body) => { setBusy(true); try { await api.patch(`/api/classes/${c.id}`, body); reload() } finally { setBusy(false) } }
  return (
    <div className="stack">
      {teacher && (
        <div className="card stack">
          <strong>Inviter les élèves</strong>
          <p className="muted" style={{ margin: 0 }}>Donnez ce code à vos élèves : ils le saisissent dans « Mes classes ».</p>
          <div className="row">
            <span className="class-code" aria-label={`Code de la classe : ${c.code.split('').join(' ')}`}>{c.code}</span>
            <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(c.code)}>Copier</button>
            <button className="btn btn-sm" disabled={busy} onClick={() => patch({ new_code: true })}>Nouveau code</button>
            <ClassQr code={c.code} name={c.name} />
            <button className="btn btn-sm" disabled={busy} onClick={() => patch({ join_open: !c.join_open })}>{c.join_open ? 'Fermer les inscriptions' : 'Rouvrir les inscriptions'}</button>
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => patch({ archived: !c.archived })}>{c.archived ? 'Désarchiver' : 'Archiver la classe'}</button>
          </div>
          <label className="check-line" style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
            <input type="checkbox" checked={!!c.join_approval} disabled={busy} onChange={() => patch({ join_approval: !c.join_approval })} />
            Valider chaque inscription moi-même (les élèves attendent votre accord avant d’entrer)
          </label>
          <div className="row">
            <a className="btn btn-sm" href={`/api/classes/${c.id}/export`} download>⬇ Exporter la liste (CSV / Excel)</a>
          </div>
        </div>
      )}
      {teacher && <TeacherTools c={c} reload={reload} />}
      {teacher && <datalist id={`groups-${c.id}`}>{[...new Set(data.members.map((m) => m.group).filter(Boolean))].map((g) => <option key={g} value={g} />)}</datalist>}
      <ul className="class-members card">
        {data.members.map((m) => (
          <li key={m.id}>
            <span className="msg-avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
            <span style={{ flex: 1 }}><strong>{m.name}{m.id === me.id ? ' (vous)' : ''}</strong>
              <small className="faint">{m.role === 'teacher' ? 'Professeur' : 'Élève'}{m.username ? ` · ${m.username}` : ''}</small></span>
            {teacher && m.role === 'student' && <GroupInput classId={c.id} member={m} onSaved={reload} />}
            {teacher && m.role === 'student' && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm(m)}>Retirer</button>}
          </li>
        ))}
      </ul>
      {!teacher && <div><button className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm({ id: me.id, self: true })}>Quitter la classe</button></div>}
      {confirm && <ConfirmDialog danger confirmLabel={confirm.self ? 'Quitter' : 'Retirer'}
        title={confirm.self ? 'Quitter cette classe ?' : `Retirer ${confirm.name} de la classe ?`}
        message="Le travail déjà rendu est conservé. Pour revenir, il faudra le code de la classe."
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          await api.del(`/api/classes/${c.id}/members/${confirm.id}`)
          setConfirm(null)
          if (confirm.self) navigate('/app/classes'); else reload()
        }} />}
    </div>
  )
}

function heat(p) {
  if (p == null) return 'var(--bg-2)'
  return p >= 80 ? 'color-mix(in srgb, var(--green) 55%, var(--card))'
    : p >= 50 ? 'color-mix(in srgb, var(--amber) 45%, var(--card))'
      : 'color-mix(in srgb, var(--red) 45%, var(--card))'
}

// Teacher: who came to the class calls, from the call presence (minutes in the call).
function Attendance({ classId }) {
  const { data, error, reload } = useFetch(`/api/classes/${classId}/attendance`)
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  if (!data.calls.length) return <Empty icon="📞">Aucun appel de classe pour l’instant. Lancez « 📞 Appel de classe » : la présence sera notée automatiquement.</Empty>
  const day = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Présence aux {data.calls.length} derniers appels de classe (minutes passées dans l’appel).</p>
      <div className="heat-wrap" tabIndex={0} role="region" aria-label="Feuille de présence">
        <table className="heat attendance">
          <thead><tr><th scope="col">Élève</th>{data.calls.map((c) => <th key={c.id} scope="col">{day(c.started_at)}{c.live ? ' · en cours' : ''}</th>)}<th scope="col">Présences</th></tr></thead>
          <tbody>
            {data.students.map((s) => {
              const n = data.calls.filter((c) => c.minutes[s.id] != null).length
              return (
                <tr key={s.id}>
                  <th scope="row">{s.name}</th>
                  {data.calls.map((c) => {
                    const m = c.minutes[s.id]
                    return <td key={c.id} className={m != null ? 'present' : 'absent'}>{m != null ? `✓ ${Math.max(1, Math.round(m))} min` : 'absent'}</td>
                  })}
                  <td><strong>{n}/{data.calls.length}</strong></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div><button className="btn btn-sm" onClick={() => window.print()}>🖨 Imprimer la feuille</button></div>
    </div>
  )
}

// Teacher: the homework questions the class missed most, with the right answer, to re-explain.
function Missed({ classId }) {
  const { data, error, reload } = useFetch(`/api/classes/${classId}/missed`)
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  if (!data.questions.length) return <Empty icon="🎯">Pas encore d’erreurs à analyser : donnez un QCM ou un examen blanc à la classe.</Empty>
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Questions des devoirs les plus ratées par la classe : à reprendre en cours.</p>
      {data.questions.map((q) => (
        <article key={q.question_id} className="card stack" style={{ gap: '0.4rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <strong>{q.prompt}</strong>
            <span className={`badge ${q.percent_wrong >= 50 ? 'badge-red' : ''}`}>{q.percent_wrong} % d’erreurs ({q.wrong}/{q.answers})</span>
          </div>
          {q.chapter && <small className="faint">{q.chapter}</small>}
          <ul style={{ margin: 0, paddingInlineStart: '1.2rem' }}>
            {q.choices.map((c, i) => <li key={i} className={q.answer.includes(i) ? 'good' : ''}>{c}{q.answer.includes(i) ? ' ✓' : ''}</li>)}
          </ul>
          {q.explanation && <p className="muted" style={{ margin: 0 }}>{q.explanation}</p>}
        </article>
      ))}
    </div>
  )
}

function Progress({ classId }) {
  const { data, error, reload } = useFetch(`/api/classes/${classId}/progress`)
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  if (!data.students.length) return <Empty icon="📊">Aucun élève dans la classe pour l’instant.</Empty>
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Maîtrise par chapitre : part de bonnes réponses à la dernière tentative de chaque question (QCM, défis, devoirs). Case grise : pas encore travaillé.</p>
      <div className="heat-legend faint"><span style={{ background: heat(90) }} /> ≥ 80 % <span style={{ background: heat(60) }} /> 50–79 % <span style={{ background: heat(20) }} /> &lt; 50 %</div>
      <div className="heat-wrap" tabIndex={0} role="region" aria-label="Carte de progression de la classe">
        <table className="heat">
          <thead>
            <tr>
              <th scope="col">Élève</th><th scope="col">Devoirs</th><th scope="col">Moy. /20</th>
              {data.chapters.map((c, i) => <th key={c.id} scope="col" title={c.title}><span>C{i + 1}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {data.students.map((s) => (
              <tr key={s.student_id}>
                <th scope="row">{s.student}</th>
                <td>{s.done}/{data.assignments}</td>
                <td>{s.average ?? '—'}</td>
                {data.chapters.map((c) => {
                  const m = s.mastery[c.id]
                  return <td key={c.id} style={{ background: heat(m?.percent) }} title={`${c.title} : ${m ? `${m.percent} % (${m.answered} questions)` : 'pas encore travaillé'}`}>{m ? m.percent : ''}</td>
                })}
              </tr>
            ))}
            <tr className="heat-avg">
              <th scope="row">Moyenne classe</th><td /><td />
              {data.chapters.map((c) => <td key={c.id} style={{ background: heat(data.chapter_average[c.id]) }}>{data.chapter_average[c.id] ?? ''}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <details><summary className="faint">Légende des chapitres</summary>
        <ol className="faint" style={{ columns: 2 }}>{data.chapters.map((c) => <li key={c.id}>{c.title}</li>)}</ol>
      </details>
    </div>
  )
}

// --------------------------------------------------------------------------- one class
export function ClassPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { data, error, reload } = useFetch(user ? `/api/classes/${id}` : null)
  const prog = useFetch('/api/programme')
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => params.get('onglet') || 'fil')
  const callCtx = useCall()
  const [quizOpen, setQuizOpen] = useState(null)
  const [activeQuiz, setActiveQuiz] = useState(null)
  const [quizForm, setQuizForm] = useState(null)
  const chapters = useMemo(() => (prog.data?.units || []).flatMap((u) => u.chapters), [prog.data])
  const roomId = data?.classroom?.room_id
  useEffect(() => {
    if (!user) return undefined
    const load = () => api.get(`/api/classes/${id}/live-quiz/active`).then((d) => setActiveQuiz(d.quiz)).catch(() => {})
    load()
    return onLive((e) => { if (e.room_id === roomId && e.type === 'message') load() })
  }, [id, user, roomId])

  if (!user) return <LoginPrompt>Connectez-vous pour voir votre classe.</LoginPrompt>
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const c = data.classroom
  const teacher = c.my_role === 'teacher'
  const tabs = [['fil', 'Annonces et cours'], ['devoirs', 'Devoirs'], ['direct', '🔴 En direct'], ['tableaux', 'Tableaux'], ['membres', `Membres (${data.members.length})${teacher && c.pending ? ` · ${c.pending} demande(s)` : ''}`]]
  if (teacher) tabs.push(['progression', 'Progression'], ['ratees', 'Questions ratées'], ['presence', 'Présences'])
  return (
    <div className="stack" style={{ maxWidth: 1100 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <Link to="/app/classes" className="faint">← Mes classes</Link>
          <h1 style={{ margin: '0.2rem 0 0' }}>🏫 {c.name}</h1>
          <p className="muted" style={{ margin: 0 }}>{teacher ? `Code : ${c.code}${c.join_open ? '' : ' (inscriptions fermées)'}` : `Prof. ${c.teacher}`} · {c.students_count} élève(s)</p>
        </div>
        <div className="row">
          {c.room_id && <Link className="btn" to={`/app/messages/${c.room_id}`}>💬 Discussion de classe</Link>}
          {c.room_id && <button className="btn btn-primary" onClick={() => callCtx.start(c.room_id, `Classe · ${c.name}`, `/app/classes/${c.id}`)}>📞 Appel de classe</button>}
          {teacher && <button className="btn" onClick={() => setQuizForm({ title: 'Quiz en direct', chapter_id: '', count: 10, seconds: 20 })}>🎮 Quiz en direct</button>}
        </div>
      </div>
      {activeQuiz && (
        <div className="alert alert-ok row" style={{ justifyContent: 'space-between' }} role="status">
          <span>🎮 Quiz en direct en cours : <strong>{activeQuiz.title}</strong></span>
          <button className="btn btn-primary btn-sm" onClick={() => setQuizOpen(activeQuiz.id)}>{teacher ? 'Ouvrir' : 'Rejoindre le quiz'}</button>
        </div>
      )}
      {quizForm && (
        <form className="card stack" onSubmit={async (e) => {
          e.preventDefault()
          const d = await api.post(`/api/classes/${c.id}/live-quiz`, quizForm)
          setQuizForm(null); setActiveQuiz(d.quiz); setQuizOpen(d.quiz.id)
        }}>
          <strong>Lancer un quiz en direct</strong>
          <div className="grid class-forms">
            <label className="field">Titre<input className="input" value={quizForm.title} onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })} /></label>
            <label className="field">Chapitre
              <select className="input" value={quizForm.chapter_id} onChange={(e) => setQuizForm({ ...quizForm, chapter_id: e.target.value })}>
                <option value="">Tout le programme</option>
                {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.title}</option>)}
              </select>
            </label>
            <label className="field">Questions<input className="input" type="number" min={1} max={30} value={quizForm.count} onChange={(e) => setQuizForm({ ...quizForm, count: e.target.value })} /></label>
            <label className="field">Secondes par question<input className="input" type="number" min={5} max={120} value={quizForm.seconds} onChange={(e) => setQuizForm({ ...quizForm, seconds: e.target.value })} /></label>
          </div>
          <div className="row"><button className="btn btn-primary">Ouvrir la salle</button><button type="button" className="btn btn-ghost" onClick={() => setQuizForm(null)}>Annuler</button></div>
        </form>
      )}
      <LiveBanner classId={c.id} />
      <div className="tabs row" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'fil' && <Posts data={data} chapters={chapters} reload={reload} />}
      {tab === 'devoirs' && <Assignments data={data} chapters={chapters} reload={reload} />}
      {tab === 'tableaux' && <ClassBoards classroom={c} teacher={teacher} />}
      {tab === 'direct' && <LiveSessions classroom={c} teacher={teacher} />}
      {tab === 'membres' && <Members data={data} reload={reload} me={user} />}
      {tab === 'progression' && teacher && <Progress classId={c.id} />}
      {tab === 'ratees' && teacher && <Missed classId={c.id} />}
      {tab === 'presence' && teacher && <Attendance classId={c.id} />}
      {quizOpen && <LiveQuiz quizId={quizOpen} onClose={() => { setQuizOpen(null); api.get(`/api/classes/${c.id}/live-quiz/active`).then((d) => setActiveQuiz(d.quiz)).catch(() => {}) }} />}
    </div>
  )
}
