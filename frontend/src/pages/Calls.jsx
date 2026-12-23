// Call history: incoming / outgoing / missed, with duration, and one tap to call back.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useCall } from '../lib/call'
import { onLive } from '../lib/live'
import { ago } from '../components/NotificationBell'
import Icon from '../components/Icon'

const STATUS = {
  answered: ['Répondu', ''], missed: ['Manqué', 'missed'], declined: ['Refusé', 'missed'],
  no_answer: ['Sans réponse', 'missed'], ongoing: ['En cours', 'live'], ringing: ['Sonne…', 'live'],
}
const dur = (s) => (s == null ? '' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`)

export default function Calls() {
  const [filter, setFilter] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const call = useCall()
  const load = () => api.get(`/api/calls/history${filter ? '?filter=missed' : ''}`).then(setData).catch((e) => setError(e.message))
  useEffect(() => { load() }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onLive((e) => { if (e.type === 'call' || e.type === 'ring') load() }), [filter]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <header className="page-head"><h1>Appels</h1></header>
      <div className="chip-row" role="tablist" aria-label="Filtrer">
        <button role="tab" aria-selected={!filter} className={`chip ${!filter ? 'active' : ''}`} onClick={() => setFilter('')}>Tous</button>
        <button role="tab" aria-selected={!!filter} className={`chip ${filter ? 'active' : ''}`} onClick={() => setFilter('missed')}>
          Manqués{data?.missed ? ` (${data.missed})` : ''}</button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="card calls-list">
        {!data && <div className="spinner" />}
        {data && data.calls.length === 0 && <p className="faint" style={{ textAlign: 'center' }}>Aucun appel pour le moment. Lancez-en un depuis une conversation (boutons appel audio ou vidéo).</p>}
        {data?.calls.map((c) => {
          const [label, cls] = STATUS[c.status] || [c.status, '']
          return (
            <div key={c.id} className="calls-row">
              <span className={`calls-icon ${cls}`} aria-hidden="true">{c.direction === 'outgoing' ? '↗' : '↙'}</span>
              <span className="calls-main">
                <Link to={`/app/messages/${c.room_id}`}><strong>{c.title}</strong></Link>
                <small className={`faint ${cls}`}>
                  {c.kind === 'video' ? 'Vidéo' : 'Audio'} · {c.direction === 'outgoing' ? 'Sortant' : 'Entrant'} · {label}
                  {c.duration ? ` · ${dur(c.duration)}` : ''}{c.is_group && c.participants > 2 ? ` · ${c.participants} participants` : ''}
                </small>
              </span>
              <small className="faint calls-when">{ago(c.started_at)}</small>
              <button className="btn btn-sm btn-ghost calls-btn" onClick={() => call.start(c.room_id, c.title, `/app/messages/${c.room_id}`, 'audio')} aria-label={`Rappeler ${c.title} en audio`}><Icon name="phone" size={17} /></button>
              <button className="btn btn-sm btn-ghost calls-btn" onClick={() => call.start(c.room_id, c.title, `/app/messages/${c.room_id}`, 'video')} aria-label={`Rappeler ${c.title} en vidéo`}><Icon name="video" size={18} /></button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
