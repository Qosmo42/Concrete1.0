// Lesson Videos Center: continue watching, all published videos by chapter / language / search,
// a teacher's own videos (with their review status), and the add form.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import VideoCard from '../components/video/VideoCard'
import VideoForm from '../components/video/VideoForm'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import '../components/video/video.css'

const DIFFICULTY = { 1: 'Bases', 2: 'Niveau BAC', 3: 'Approfondi' }

export default function Videos() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState(null)
  const [cont, setCont] = useState([])
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(params.get('ajouter') === '1')
  const [q, setQ] = useState(params.get('q') || '')
  const navigate = useNavigate()
  const scope = params.get('vue') || ''
  const chapter = params.get('chapitre') || ''
  const language = params.get('langue') || ''
  // v11 academy filters: subject, professor, difficulty, "my branch only"
  const { subjects, setCurrent } = useSubjects()
  const subject = params.get('matiere') || ''
  const teacher = params.get('prof') || ''
  const difficulty = params.get('niveau') || ''
  const myBranch = params.get('filiere') === '1'

  useEffect(() => {
    const qs = new URLSearchParams()
    if (scope === 'mes') qs.set('scope', 'mine')
    if (chapter) qs.set('chapter_id', chapter)
    if (language) qs.set('language', language)
    if (params.get('q')) qs.set('q', params.get('q'))
    if (subject) qs.set('subject', subject)
    if (teacher) qs.set('teacher_id', teacher)
    if (difficulty) qs.set('difficulty', difficulty)
    if (myBranch) qs.set('branch', 'me')
    setData(null)
    api.get(`/api/videos?${qs}`).then(setData).catch((e) => setError(e.message))
  }, [scope, chapter, language, subject, teacher, difficulty, myBranch, params])
  useEffect(() => { api.get('/api/videos/continue').then((d) => setCont(d.videos)).catch(() => {}) }, [])

  const setParam = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }) }
  const search = (e) => { e.preventDefault(); setParam('q', q.trim()) }

  return (
    <div className="stack" style={{ maxWidth: 1200 }}>
      <header className="page-head">
        <h1>🎬 Académie vidéo</h1>
        <p className="muted">Des vidéos par matière, chapitre et professeur, avec la source et la licence. Reprenez là où vous vous êtes arrêté.</p>
        <div className="subject-switcher compact" role="radiogroup" aria-label="Matière">
          <button type="button" role="radio" aria-checked={!subject} className={`subject-chip ${!subject ? 'on' : ''}`}
            onClick={() => { const n = new URLSearchParams(params); n.delete('matiere'); n.delete('chapitre'); setParams(n, { replace: true }) }}>Toutes</button>
          {subjects.map((s) => (
            <button key={s.slug} type="button" role="radio" aria-checked={subject === s.slug} style={{ '--subject': s.color }}
              className={`subject-chip ${subject === s.slug ? 'on' : ''}`}
              onClick={() => { setCurrent(s.slug); const n = new URLSearchParams(params); n.set('matiere', s.slug); n.delete('chapitre'); setParams(n, { replace: true }) }}>
              <span className="subject-chip-dot" aria-hidden="true">{SUBJECT_EMOJI[s.slug]}</span>{s.short || s.name}
            </button>
          ))}
        </div>
      </header>
      {error && <div className="alert alert-error">{error}</div>}

      {data?.can_add && (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="chip-row" role="tablist">
            <button role="tab" aria-selected={!scope} className={`chip ${!scope ? 'active' : ''}`} onClick={() => setParam('vue', '')}>Publiées</button>
            <button role="tab" aria-selected={scope === 'mes'} className={`chip ${scope === 'mes' ? 'active' : ''}`} onClick={() => setParam('vue', 'mes')}>Mes vidéos</button>
            {data.is_admin && <button className="chip" onClick={() => navigate('/admin/videos')}>À vérifier{data.pending ? ` (${data.pending})` : ''}</button>}
          </div>
          {!adding && <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>＋ Ajouter une vidéo</button>}
        </div>
      )}
      {adding && <VideoForm lessonId={params.get('lecon') || ''} subject={subject} onCancel={() => setAdding(false)} onSaved={(v) => navigate(`/app/videos/${v.id}`)} />}

      {cont.length > 0 && !scope && (
        <section className="stack" style={{ gap: '.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>▶ Reprendre</h2>
          <div className="vc-row">{cont.map((v) => <VideoCard key={v.id} v={v} />)}</div>
        </section>
      )}

      <div className="vc-filters">
        <form onSubmit={search} className="row" style={{ gap: '.4rem' }}>
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une vidéo…" aria-label="Rechercher une vidéo" />
          <button className="btn btn-sm">🔍</button>
        </form>
        <select className="input" style={{ maxWidth: 240 }} value={chapter} onChange={(e) => setParam('chapitre', e.target.value)} aria-label="Chapitre">
          <option value="">Tous les chapitres</option>
          {(data?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select className="input" style={{ maxWidth: 160 }} value={language} onChange={(e) => setParam('langue', e.target.value)} aria-label="Langue">
          <option value="">Toutes les langues</option><option value="fr">Français</option><option value="ar">العربية</option><option value="darija">الدارجة</option><option value="en">English</option>
        </select>
        {data?.teachers?.length > 0 && (
          <select className="input" style={{ maxWidth: 200 }} value={teacher} onChange={(e) => setParam('prof', e.target.value)} aria-label="Professeur">
            <option value="">Tous les professeurs</option>
            {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <select className="input" style={{ maxWidth: 160 }} value={difficulty} onChange={(e) => setParam('niveau', e.target.value)} aria-label="Difficulté">
          <option value="">Toutes difficultés</option>
          {Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="row" style={{ gap: '.35rem' }}>
          <input type="checkbox" checked={myBranch} onChange={(e) => setParam('filiere', e.target.checked ? '1' : '')} /> Ma filière
        </label>
      </div>

      {!data && !error && <div className="spinner" />}
      {data && data.videos.length === 0 && (
        <p className="card faint" style={{ textAlign: 'center' }}>
          {scope === 'mes' ? 'Vous n’avez pas encore ajouté de vidéo.' : 'Aucune vidéo publiée ici pour le moment.'}
          {data.can_add && !adding && <> <button className="btn btn-sm" onClick={() => setAdding(true)}>Ajouter la première</button></>}
        </p>
      )}
      <div className="vc-grid">{data?.videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>
    </div>
  )
}
