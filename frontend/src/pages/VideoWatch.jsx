// Watching one lesson video: player, description, source and licence, download when allowed,
// the other videos of the lesson, and (for its author or an admin) edit / review.
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { ReportButton, SaveButton, useTrackView } from '../components/v13/ContentActions'
import VideoPlayer from '../components/video/VideoPlayer'
import VideoForm from '../components/video/VideoForm'
import '../components/video/video.css'

const STATUS = { pending: '⏳ En attente de vérification par l’administration', rejected: '❌ Refusée', draft: '📝 Brouillon (visible par vous seul)' }

export default function VideoWatch() {
  const { id } = useParams()
  useTrackView('video', id)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState('')
  const [done, setDone] = useState(false)
  const navigate = useNavigate()
  const load = useCallback(() => api.get(`/api/videos/${id}`).then((d) => { setData(d); setDone(Boolean(d.video.progress?.completed)) }).catch((e) => setError(e.message)), [id])
  useEffect(() => { setData(null); setEditing(false); load() }, [load])
  const onProgress = useCallback((r) => { if (r?.completed_now) setDone(true) }, [])

  const review = async (decision) => {
    try { await api.post(`/api/videos/${id}/review`, { decision, note }); load() } catch (e) { setError(e.message) }
  }
  const remove = async () => {
    if (!window.confirm('Supprimer définitivement cette vidéo ?')) return
    try { await api.del(`/api/videos/${id}`); navigate('/app/videos?vue=mes') } catch (e) { setError(e.message) }
  }

  if (error && !data) return <div className="alert alert-error">{error}</div>
  if (!data) return <div className="spinner" />
  const v = data.video

  return (
    <div className="stack" style={{ maxWidth: 1250 }}>
      <Link to={v.lesson ? `/app/cours/${v.lesson.id}` : '/app/videos'} className="faint">← {v.lesson ? v.lesson.title : 'Vidéos des cours'}</Link>
      {v.status !== 'published' && <div className={`alert ${v.status === 'rejected' ? 'alert-error' : ''}`}>{STATUS[v.status]}{v.review_note ? ` · ${v.review_note}` : ''}</div>}
      {editing
        ? <VideoForm video={v} onCancel={() => setEditing(false)} onSaved={(_, stay) => { if (!stay) setEditing(false); load() }} />
        : (
          <div className="vw-layout">
            <div className="stack" style={{ gap: '.8rem', minWidth: 0 }}>
              <VideoPlayer key={v.id} video={v} onProgress={onProgress} />
              <div className="stack" style={{ gap: '.4rem' }}>
                <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{v.title}</h1>
                <div className="vw-meta">
                  <span>👤 {v.author}</span>
                  {v.duration_label && <span>⏱ {v.duration_label}</span>}
                  <span>🌐 {v.language_label}</span>
                  <span>🎓 {v.level}</span>
                  {v.published_at && <span>📅 {new Date(v.published_at).toLocaleDateString()}</span>}
                  {done && <span style={{ color: 'var(--green)' }}>✓ Vidéo vue</span>}
                  <SaveButton type="video" id={v.id} />
                  <ReportButton targetType="video" targetId={v.id} label={v.title} defaultCategory="broken_video" />
                </div>
              </div>
              <div className="vw-actions">
                {v.downloadable && <a className="btn btn-sm" href={`/api/videos/${v.id}/download`} download>⬇ Télécharger</a>}
                {v.source_url && <a className="btn btn-sm" href={v.source_url} target="_blank" rel="noopener noreferrer">↗ Source originale</a>}
                {v.lesson && <Link className="btn btn-sm" to={`/app/cours/${v.lesson.id}`}>📖 Revoir la leçon</Link>}
                <Link className="btn btn-sm" to="/app/assistant" state={{ question: `J’ai regardé la vidéo « ${v.title} »${v.lesson ? ` (leçon ${v.lesson.title})` : ''}. Pose-moi 3 questions pour vérifier que j’ai compris.`, lessonId: v.lesson?.id }}>✨ Tester ma compréhension</Link>
                {v.can_edit && <button className="btn btn-sm" onClick={() => setEditing(true)}>✏️ Modifier</button>}
                {v.can_edit && <button className="btn btn-sm btn-ghost" onClick={remove}>🗑 Supprimer</button>}
              </div>
              {v.description && <div className="card"><p className="vw-desc">{v.description}</p></div>}
              <p className="faint" style={{ margin: 0, fontSize: '.84rem' }}>
                Source : {v.source || v.author} · Licence : {v.license_label}
                {!v.downloadable && v.provider !== 'file' ? ' · Pas de téléchargement : la vidéo se regarde avec le lecteur officiel.' : ''}
              </p>
              {data.is_admin && ['pending', 'rejected'].includes(v.status) && (
                <AdminReview note={note} setNote={setNote} onPublish={() => review('publish')} onReject={() => review('reject')} />
              )}
              {error && <div className="alert alert-error">{error}</div>}
            </div>
            <aside className="vw-side">
              {data.related.length > 0 && <strong>{v.lesson ? 'Autres vidéos de la leçon' : 'Dans le même chapitre'}</strong>}
              {data.related.map((r) => (
                <Link key={r.id} to={`/app/videos/${r.id}`} className="vw-mini">
                  <span className="vc-thumb">{r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="vc-ph">🎬</span>}
                    {r.duration_label && <span className="vc-dur">{r.duration_label}</span>}</span>
                  <span><strong style={{ fontSize: '.9rem' }}>{r.title}</strong><small className="faint">{r.author}</small></span>
                </Link>
              ))}
              <Link className="btn btn-sm btn-ghost" to="/app/videos">Toutes les vidéos</Link>
            </aside>
          </div>
        )}
    </div>
  )
}

function AdminReview({ note, setNote, onPublish, onReject }) {
  return (
    <div className="card stack" style={{ gap: '.5rem' }}>
      <strong>Vérification (administration)</strong>
      <p className="faint" style={{ margin: 0 }}>Vérifiez que la vidéo correspond à la leçon, que la source est fiable et que la licence permet sa diffusion.</p>
      <input className="input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Motif en cas de refus (envoyé à l’enseignant)" />
      <div className="row"><button className="btn btn-primary btn-sm" onClick={onPublish}>✅ Publier</button><button className="btn btn-sm btn-ghost" onClick={onReject}>❌ Refuser</button></div>
    </div>
  )
}
