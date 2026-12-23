// v12 — Classes virtuelles: every live class of every class I belong to, across all subjects.
// Data: GET /api/live-sessions (live / upcoming / past). Joining goes through the existing live-class room,
// so the waiting room, attendance, board and WebRTC call keep working exactly as before.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { useAuth } from '../lib/auth'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const fmt = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Date à préciser'

function SessionCard({ s }) {
  const join = `/app/classes/${s.class_id}/direct/${s.id}`
  return (
    <article className="card vc-card">
      <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <strong>{SUBJECT_EMOJI[s.subject] || '🏫'} {s.title || 'Classe en direct'}</strong>
        {s.status === 'live' && <span className="badge badge-green">● En direct</span>}
        {s.status === 'scheduled' && <span className="badge">Programmée</span>}
        {s.status === 'ended' && <span className="badge">Terminée</span>}
      </div>
      <p className="muted small" style={{ margin: '6px 0' }}>
        {s.class_name}{s.teacher ? ` · ${s.teacher}` : ''} · {fmt(s.status === 'ended' ? s.ended_at || s.started_at : s.started_at || s.scheduled_at)}
        {s.duration_min ? ` · ${s.duration_min} min` : ''}
      </p>
      {s.description && <p className="small" style={{ margin: '4px 0 8px' }}>{s.description}</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {s.status === 'live' && <Link className="btn btn-primary btn-sm" to={join}>{s.role === 'teacher' ? 'Animer la classe' : 'Rejoindre'}</Link>}
        {s.status === 'scheduled' && <Link className="btn btn-sm" to={join}>{s.role === 'teacher' ? 'Ouvrir / démarrer' : 'Voir la salle'}</Link>}
        {s.status === 'ended' && <Link className="btn btn-sm" to={join}>Résumé</Link>}
        <Link className="btn btn-ghost btn-sm" to={`/app/classes/${s.class_id}`}>La classe</Link>
      </div>
    </article>
  )
}

export default function VirtualClasses() {
  const { user } = useAuth()
  const { subjects } = useSubjects()
  const [subject, setSubject] = useState('')
  const { data, error, loading, reload } = useFetch(user ? '/api/live-sessions' : null)
  if (!user) return <div className="page"><h1>Classes virtuelles</h1><LoginPrompt>Connecte-toi pour voir tes classes en direct.</LoginPrompt></div>
  const keep = (s) => !subject || (s.subject || 'svt') === subject
  const live = (data?.live || []).filter(keep)
  const upcoming = (data?.upcoming || []).filter(keep)
  const past = (data?.past || []).filter(keep)
  const isTeacher = ['professor', 'admin', 'super_admin'].includes(user.role)
  return (
    <div className="page">
      <header className="page-head">
        <h1>🎥 Classes virtuelles</h1>
        <p className="muted">Les cours en direct de toutes tes classes : vidéo, tableau partagé, main levée et chat.</p>
      </header>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <button className={`chip ${subject ? '' : 'active'}`} onClick={() => setSubject('')}>Toutes</button>
        {(subjects || []).map((s) => (
          <button key={s.slug} className={`chip ${subject === s.slug ? 'active' : ''}`} onClick={() => setSubject(s.slug)}>
            {SUBJECT_EMOJI[s.slug]} {s.name}
          </button>
        ))}
      </div>
      {loading && <Loading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !data.sessions.length && (
        <Empty icon="🎥" action={<Link className="btn btn-primary" to="/app/classes">{isTeacher ? 'Ouvrir mes classes' : 'Rejoindre une classe'}</Link>}>
          {isTeacher
            ? 'Aucune classe en direct pour l’instant. Programme-en une depuis la page d’une de tes classes (onglet « En direct »).'
            : 'Aucune classe en direct pour l’instant. Rejoins la classe de ton professeur avec son code : ses cours en direct apparaîtront ici.'}
        </Empty>
      )}
      {data && !!data.sessions.length && (
        <div className="stack">
          {!!live.length && <section><h2>En direct maintenant</h2><div className="vc-grid">{live.map((s) => <SessionCard key={s.id} s={s} />)}</div></section>}
          <section>
            <h2>À venir</h2>
            {upcoming.length ? <div className="vc-grid">{upcoming.map((s) => <SessionCard key={s.id} s={s} />)}</div>
              : <p className="muted">Aucune séance programmée{subject ? ' dans cette matière' : ''}.</p>}
          </section>
          {!!past.length && <section><h2>Séances passées</h2><div className="vc-grid">{past.map((s) => <SessionCard key={s.id} s={s} />)}</div></section>}
        </div>
      )}
    </div>
  )
}
