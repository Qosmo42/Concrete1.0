// Notification centre: everything the platform told you, filterable, with read / delete actions.
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { NotificationItem } from '../components/NotificationBell'
import { api } from '../lib/api'
import { KIND_ICON, refreshNotifications, setUnread } from '../lib/notifications'
import { onLive } from '../lib/live'
import { useAuth } from '../lib/auth'
import SendNotification from '../components/SendNotification'

const FILTERS = [['', 'Toutes'], ['unread', 'Non lues'], ['message', 'Messages'], ['assignment', 'Devoirs'],
  ['class', 'Classes'], ['reminder', 'Rappels'], ['live', 'En direct'], ['call', 'Appels'], ['system', 'Annonces'], ['security', 'Sécurité']]

export default function Notifications() {
  const [filter, setFilter] = useState('')
  const [items, setItems] = useState([])
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const navigate = useNavigate()
  const { isStaff: staff } = useAuth()
  const [tab, setTab] = useState('inbox')

  const query = useCallback((before) => {
    const p = new URLSearchParams()
    if (filter === 'unread') p.set('unread', '1')
    else if (filter) p.set('kind', filter)
    if (before) p.set('before', before)
    return `/api/notifications?${p}`
  }, [filter])

  const load = useCallback(async () => {
    setBusy(true); setError(null)
    try { const d = await api.get(query()); setItems(d.items); setMore(d.has_more); setUnread(d.unread) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }, [query])

  useEffect(() => { load() }, [load])
  useEffect(() => onLive((e) => { if (e.type === 'notification') load() }), [load])

  const loadMore = async () => {
    const d = await api.get(query(items[items.length - 1]?.id))
    setItems((x) => [...x, ...d.items]); setMore(d.has_more)
  }
  const open = async (n) => {
    if (!n.read) { const d = await api.post(`/api/notifications/${n.id}/read`).catch(() => null); if (d) setUnread(d.unread) }
    if (n.link) navigate(n.link); else load()
  }
  const remove = async (n) => { await api.del(`/api/notifications/${n.id}`); setItems((x) => x.filter((y) => y.id !== n.id)); refreshNotifications() }
  const readAll = async () => { await api.post('/api/notifications/read-all', {}); load(); refreshNotifications() }
  const clearRead = async () => { await api.del('/api/notifications'); load() }

  return (
    <div className="stack notif-page">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <header className="page-head" style={{ margin: 0 }}><h1>🔔 Notifications</h1></header>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={readAll}>✓ Tout marquer comme lu</button>
          <button className="btn btn-sm btn-ghost" onClick={clearRead}>🧹 Effacer les lues</button>
          <Link className="btn btn-sm btn-ghost" to="/app/parametres#notifications">⚙ Réglages</Link>
        </div>
      </div>
      {staff && (
        <div className="chip-row" role="tablist" aria-label="Section">
          <button role="tab" aria-selected={tab === 'inbox'} className={`chip ${tab === 'inbox' ? 'active' : ''}`} onClick={() => setTab('inbox')}>📥 Reçues</button>
          <button role="tab" aria-selected={tab === 'send'} className={`chip ${tab === 'send' ? 'active' : ''}`} onClick={() => setTab('send')}>✉️ Envoyer</button>
        </div>
      )}
      {tab === 'send' ? <SendNotification /> : <>
      <div className="chip-row" role="tablist" aria-label="Filtrer">
        {FILTERS.map(([id, label]) => (
          <button key={id || 'all'} role="tab" aria-selected={filter === id} className={`chip ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>
            {KIND_ICON[id] ? `${KIND_ICON[id]} ` : ''}{label}
          </button>
        ))}
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="card notif-page-list">
        {busy && items.length === 0 && <div className="spinner" />}
        {!busy && items.length === 0 && <p className="faint notif-empty">Rien ici pour le moment.</p>}
        {items.map((n) => (
          <div key={n.id} className="notif-row">
            <NotificationItem n={n} onOpen={open} />
            <button className="btn btn-ghost btn-sm" onClick={() => remove(n)} aria-label="Supprimer cette notification">🗑</button>
          </div>
        ))}
        {more && <button className="btn btn-ghost" onClick={loadMore}>Afficher plus</button>}
      </div>
      </>}
    </div>
  )
}
