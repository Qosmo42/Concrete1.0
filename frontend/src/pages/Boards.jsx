// Ilmova Board: my boards, class boards and conversation boards. Create, open, copy, delete.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { BACKGROUNDS } from '../lib/board'
import { ago } from '../components/NotificationBell'
import '../components/board/board.css'

export default function Boards() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [title, setTitle] = useState('')
  const [classId, setClassId] = useState('')
  const [background, setBackground] = useState('grid')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('all')
  const nav = useNavigate()
  const load = () => api.get('/api/boards').then(setData).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const create = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const r = await api.post('/api/boards', { title: title || 'Tableau', class_id: classId || undefined, background })
      nav(`/app/tableaux/${r.board.id}`)
    } catch (err) { setError(err.message); setBusy(false) }
  }
  const duplicate = async (b) => {
    try { const r = await api.post(`/api/boards/${b.id}/duplicate`); nav(`/app/tableaux/${r.board.id}`) } catch (err) { setError(err.message) }
  }
  const remove = async (b) => {
    if (!window.confirm(`Supprimer définitivement « ${b.title} » et toutes ses pages ?`)) return
    try { await api.del(`/api/boards/${b.id}`); load() } catch (err) { setError(err.message) }
  }

  const boards = (data?.boards || []).filter((b) => filter === 'all'
    || (filter === 'mine' && b.role === 'host' && !b.class_id && !b.room_id)
    || (filter === 'class' && b.class_id) || (filter === 'chat' && b.room_id))

  return (
    <div className="stack boards-page">
      <header className="page-head"><h1>🧑‍🏫 Tableaux interactifs</h1>
        <p className="faint">Tableau blanc partagé : dessin, schémas, annotation de PDF et d’images, en direct avec votre classe ou pendant un appel.</p></header>
      {error && <div className="alert alert-error">{error}</div>}

      <form className="card boards-new" onSubmit={create}>
        <label>Titre<input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. La mitose — schéma" /></label>
        <label>Fond<select className="input" value={background} onChange={(e) => setBackground(e.target.value)}>
          {Object.entries(BACKGROUNDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {data?.teaching?.length > 0 && (
          <label>Partager avec<select className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">Personne (brouillon personnel)</option>
            {data.teaching.map((c) => <option key={c.id} value={c.id}>Classe : {c.name}</option>)}</select></label>)}
        <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : '＋ Nouveau tableau'}</button>
      </form>

      <div className="chip-row" role="tablist" aria-label="Filtrer">
        {[['all', 'Tous'], ['mine', 'Personnels'], ['class', 'Classes'], ['chat', 'Conversations']].map(([k, v]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>{v}</button>))}
      </div>

      {!data && !error && <div className="spinner" />}
      {data && boards.length === 0 && <p className="faint card" style={{ textAlign: 'center' }}>Aucun tableau ici pour le moment.</p>}
      <div className="boards-grid">
        {boards.map((b) => (
          <article key={b.id} className="card boards-card">
            <h3><Link to={`/app/tableaux/${b.id}`}>{b.title}</Link></h3>
            <small className="faint">
              {b.class_name ? `🏫 ${b.class_name}` : b.room_id ? '💬 Conversation' : '🔒 Personnel'} · {b.pages} page{b.pages > 1 ? 's' : ''}
            </small>
            <small className="faint">{b.role === 'host' ? 'Animateur' : `Par ${b.owner}`} · modifié {ago(b.updated_at)}</small>
            <div className="boards-actions">
              <Link className="btn btn-sm btn-primary" to={`/app/tableaux/${b.id}`}>Ouvrir</Link>
              <button className="btn btn-sm" onClick={() => duplicate(b)} title="Garder ma propre copie">Copier</button>
              {b.owner_id === data.me && <button className="btn btn-sm btn-ghost" onClick={() => remove(b)}>Supprimer</button>}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
