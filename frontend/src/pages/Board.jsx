// One Ilmova Board, full screen.
import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import BoardEditor from '../components/board/BoardEditor'

export default function Board() {
  const { id } = useParams()
  const nav = useNavigate()
  const [meta, setMeta] = useState(null)
  const [title, setTitle] = useState('')
  const [error, setError] = useState(null)
  const onLoad = useCallback((b) => { setMeta(b); setTitle(b.title) }, [])

  const rename = async () => {
    const t = title.trim()
    if (!meta || !t || t === meta.title) return
    try { const r = await api.patch(`/api/boards/${meta.id}`, { title: t }); setMeta((m) => ({ ...m, title: r.board.title })) } catch (e) { setError(e.message) }
  }
  const duplicate = async () => {
    try { const r = await api.post(`/api/boards/${meta.id}/duplicate`); nav(`/app/tableaux/${r.board.id}`) } catch (e) { setError(e.message) }
  }

  return (
    <div className="board-full">
      <div className="board-full-head">
        <Link to="/app/tableaux" className="btn btn-sm btn-ghost" aria-label="Retour aux tableaux">←</Link>
        {meta?.role === 'host'
          ? <input value={title} maxLength={120} aria-label="Titre du tableau" onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
          : <h1>{meta?.title || 'Tableau'}</h1>}
        {meta?.class_name && <span className="chip">🏫 {meta.class_name}</span>}
        {meta?.room_id && <Link className="chip" to={`/app/messages/${meta.room_id}`}>💬 Conversation</Link>}
        {meta && <button className="btn btn-sm" onClick={duplicate} title="Garder ma propre copie, modifiable">Copier</button>}
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <BoardEditor key={id} boardId={Number(id)} onLoad={onLoad} />
    </div>
  )
}
