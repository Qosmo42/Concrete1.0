// v13: examens conçus sur Ilmova — liste, simulation chronométrée et corrigé (si débloqué).
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useSubjects } from '../lib/subjects'
import { useFetch } from '../lib/useFetch'
import ExamPaperView, { FitA4 } from '../components/v13/ExamPaperView'
import { Empty, ErrorState, Loading } from '../components/States'
import { ReportButton, SaveButton, useTrackView } from '../components/v13/ContentActions'

const TYPES = { devoir: 'Devoir surveillé', controle: 'Contrôle', blanc: 'Examen blanc', national: 'Modèle national', regional: 'Modèle régional', entrainement: 'Entraînement' }

export default function ExamPapers() {
  const { subjects } = useSubjects()
  const [subject, setSubject] = useState('')
  const { data, error, reload } = useFetch(`/api/exam-papers${subject ? `?subject=${subject}` : ''}`)
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Examens & devoirs</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Sujets conçus par les professeurs sur Ilmova (ce ne sont pas des sujets officiels). Les sujets nationaux sont dans l’Espace BAC.</p></header>
      <div className="v13-tabs">
        <button className={`btn btn-sm ${!subject ? 'btn-primary' : ''}`} onClick={() => setSubject('')}>Toutes</button>
        {subjects.map((s) => <button key={s.slug} className={`btn btn-sm ${subject === s.slug ? 'btn-primary' : ''}`} onClick={() => setSubject(s.slug)}>{s.short || s.name}</button>)}
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : data.papers.length === 0
        ? <Empty icon="📝">Aucun examen publié pour l’instant.</Empty>
        : <div className="v13-two">{data.papers.map((p) => (
          <Link key={p.id} to={`/app/examens/${p.id}`} className="card stack" style={{ gap: '.3rem' }}>
            <strong dir="auto">{p.title}</strong>
            <span className="v13-meta muted"><span className="badge">{TYPES[p.exam_type] || p.exam_type}</span><span>{p.subject}</span><span>{p.level}</span>{p.year && <span>{p.year}</span>}<span>{p.duration_minutes} min</span><span>{p.total_points} pts</span></span>
          </Link>
        ))}</div>}
    </div>
  )
}

const clock = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function ExamPaperPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const [showCorr, setShowCorr] = useState(false)
  const { data, error } = useFetch(`/api/exam-papers/${id}${showCorr ? '?correction=1' : ''}`)
  const [start, setStart] = useState(null)
  const [now, setNow] = useState(Date.now())
  useTrackView('exam_paper', id)
  useEffect(() => {
    if (!start) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [start])
  if (error) return <ErrorState error={error} />
  if (!data) return <Loading />
  const p = data.paper
  const begin = () => { setStart(Date.now()); if (user) api.post(`/api/exam-papers/${p.id}/attempt`).catch(() => {}) }
  const left = start ? p.duration_minutes * 60 - (now - start) / 1000 : null
  return (
    <div className="stack">
      <header className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <div>
          <Link to="/app/examens" className="muted" style={{ fontSize: '.85rem' }}>← Examens</Link>
          <h1 style={{ margin: '.15rem 0 0', fontSize: '1.25rem' }} dir="auto">{p.title}</h1>
          <span className="muted">{p.duration_minutes} min · {p.total_points} pts · sujet conçu sur Ilmova</span>
        </div>
        <div className="v13-row-actions">
          {start ? <strong style={{ fontSize: '1.2rem', color: left < 600 ? 'var(--red)' : undefined }}>⏱ {clock(Math.max(0, left))}</strong>
            : <button className="btn btn-primary btn-sm" onClick={begin}>▶ Démarrer la simulation</button>}
          {p.bac_exam_id && <Link className="btn btn-sm" to={`/app/bac/examen/${p.bac_exam_id}`}>Composer dans l’Espace BAC</Link>}
          {data.correction_available && <button className="btn btn-sm" onClick={() => setShowCorr(!showCorr)}>{showCorr ? 'Masquer le corrigé' : 'Voir le corrigé'}</button>}
          <Link className="btn btn-sm btn-ghost" to={`/imprimer/examen/${p.id}`} target="_blank">🖨 Imprimer</Link>
          <SaveButton type="exam_paper" id={p.id} />
          <ReportButton targetType="exam_paper" targetId={p.id} label={p.title} defaultCategory="scientific_error" />
        </div>
      </header>
      {!data.correction_available && <p className="muted" style={{ margin: 0 }}>Le corrigé se débloque après avoir rendu votre copie dans l’Espace BAC{p.bac_exam_id ? '' : ' (quand le professeur y publie ce sujet)'}.</p>}
      <div className="a4-stack" style={{ overflowX: 'auto' }}>
        <FitA4><ExamPaperView paper={p} template={data.template} mode="sujet" /></FitA4>
        {showCorr && data.correction_available && <>
          <FitA4><ExamPaperView paper={p} template={data.template} mode="corrige" /></FitA4>
          <FitA4><ExamPaperView paper={p} template={data.template} mode="bareme" /></FitA4>
        </>}
      </div>
    </div>
  )
}
