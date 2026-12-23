// "Vidéos du cours" section of a lesson page (signed-in users).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import VideoCard from './VideoCard'
import './video.css'

export default function LessonVideos({ lessonId, canAdd }) {
  const [videos, setVideos] = useState(null)
  useEffect(() => { api.get(`/api/videos?lesson_id=${lessonId}`).then((d) => setVideos(d.videos)).catch(() => setVideos([])) }, [lessonId])
  if (!videos || (videos.length === 0 && !canAdd)) return null
  return (
    <section className="card stack lesson-videos" id="videos" data-toc>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="section-title" style={{ margin: 0 }}>🎬 Vidéos du cours</h2>
        {canAdd && <Link className="btn btn-sm" to={`/app/videos?ajouter=1&lecon=${lessonId}`}>＋ Ajouter</Link>}
      </div>
      {videos.length === 0 ? <p className="faint" style={{ margin: 0 }}>Pas encore de vidéo pour cette leçon.</p>
        : <div className="vc-grid">{videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>}
    </section>
  )
}
