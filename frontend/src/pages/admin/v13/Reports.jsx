// v13: signalements des utilisateurs (réponse fausse, PDF cassé…) et demandes de publication.
import { useState } from 'react'
import { api } from '../../../lib/api'
import { useFetch } from '../../../lib/useFetch'
import { Empty, ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

const STATUS = { open: 'Ouvert', in_progress: 'En cours', resolved: 'Résolu', rejected: 'Rejeté' }
const LINKS = { lesson: (id) => `/app/cours/${id}`, document: (id) => `/admin/documents/${id}`, video: (id) => `/app/videos/${id}`, exam: (id) => `/app/bac/examen/${id}`, exam_paper: (id) => `/admin/examens?id=${id}`, exercise: (id) => `/app/exercices?id=${id}` }

export default function Reports() {
  const [status, setStatus] = useState('open')
  const [category, setCategory] = useState('')
  const { data, error, reload } = useFetch(`/api/admin/reports?status=${status}${category ? `&category=${category}` : ''}`)
  const [notes, setNotes] = useState({})
  const [err, setErr] = useState(null)
  const update = async (r, st) => {
    setErr(null)
    try { await api.patch(`/api/admin/reports/${r.id}`, { status: st, resolution: notes[r.id] ?? r.resolution }); reload() } catch (e) { setErr(e.message) }
  }
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Signalements & demandes</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>L’auteur du signalement est notifié quand vous le résolvez ou le rejetez.</p></header>
      <div className="v13-tabs">
        {Object.entries(STATUS).map(([k, l]) => <button key={k} className={`btn btn-sm ${status === k ? 'btn-primary' : ''}`} onClick={() => setStatus(k)}>{l}{data?.counts?.[k] != null && status !== k ? ` (${data.counts[k]})` : ''}</button>)}
        <select className="select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Catégorie">
          <option value="">Toutes les catégories</option>
          {data && Object.entries(data.categories).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {err && <div className="alert alert-error">{err}</div>}
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : data.reports.length === 0 ? <Empty icon="✅">Rien dans cette liste.</Empty> : (
        <div className="stack" style={{ gap: '.6rem' }}>
          {data.reports.map((r) => (
            <article key={r.id} className="card stack" style={{ gap: '.4rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <strong>{data.categories[r.category]} · {r.target_label || r.target_type} {r.target_id && LINKS[r.target_type] && <a href={LINKS[r.target_type](r.target_id)} target="_blank" rel="noreferrer">(ouvrir)</a>}</strong>
                <span className="muted" style={{ fontSize: '.8rem' }}>{r.reporter} · {fmtDate(r.created_at)}</span>
              </div>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }} dir="auto">{r.message}</p>
              <textarea className="textarea" rows={2} placeholder="Réponse / résolution (envoyée à l’auteur)" value={notes[r.id] ?? r.resolution ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
              <div className="v13-row-actions">
                {r.status !== 'in_progress' && <button className="btn btn-sm" onClick={() => update(r, 'in_progress')}>Prendre en charge</button>}
                {r.status !== 'resolved' && <button className="btn btn-sm btn-primary" onClick={() => update(r, 'resolved')}>Résolu</button>}
                {r.status !== 'rejected' && <button className="btn btn-sm btn-ghost" onClick={() => update(r, 'rejected')}>Rejeter</button>}
                {r.handled_by && <span className="muted" style={{ fontSize: '.8rem' }}>Traité par {r.handled_by}</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
