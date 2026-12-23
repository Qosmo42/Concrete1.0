import { Link } from 'react-router-dom'
import './video.css'

const STATUS = { pending: 'En attente de vérification', rejected: 'Refusée', draft: 'Brouillon' }

export default function VideoCard({ v }) {
  const p = v.progress
  return (
    <Link to={`/app/videos/${v.id}`} className="card vc-card">
      <div className="vc-thumb">
        {v.thumb ? <img src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="vc-ph" aria-hidden="true">🎬</span>}
        {v.status !== 'published' && <span className={`vc-status ${v.status}`}>{STATUS[v.status]}</span>}
        {v.duration_label && <span className="vc-dur">{v.duration_label}</span>}
        {p && p.percent > 0 && <span className={`vc-prog ${p.completed ? 'done' : ''}`}><i style={{ width: `${p.completed ? 100 : p.percent}%` }} /></span>}
      </div>
      <div className="vc-body">
        <strong>{v.title}</strong>
        <small className="faint">{v.author}{v.language !== 'fr' ? ` · ${v.language_label}` : ''}</small>
        {v.lesson && <small className="faint">📖 {v.lesson.title}</small>}
        {p?.completed && <small style={{ color: 'var(--green)' }}>✓ Vue</small>}
      </div>
    </Link>
  )
}
