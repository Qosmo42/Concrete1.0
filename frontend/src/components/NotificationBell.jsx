// Bell in the top bar: unread count, the latest notifications, and short toasts for new ones.
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { KIND_ICON, markAllRead, markRead, onNotificationToast, useNotifications } from '../lib/notifications'
import { showNotification } from '../lib/notify'
import { playTone, soundSettings } from '../lib/sounds'
import Icon from './Icon'

export function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'à l’instant'
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  if (s < 7 * 86400) return `il y a ${Math.floor(s / 86400)} j`
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

export function NotificationItem({ n, onOpen, compact }) {
  return (
    <button type="button" className={`notif-item ${n.read ? '' : 'unread'} ${compact ? 'compact' : ''}`} onClick={() => onOpen(n)}>
      <span className={`notif-icon k-${n.kind}`} aria-hidden="true">{KIND_ICON[n.kind] || '🔔'}</span>
      <span className="notif-text">
        <strong>{n.title}{n.count > 1 && <span className="notif-count"> ×{n.count}</span>}</strong>
        {n.body && <span className="notif-body">{n.body}</span>}
        <small className="faint">{ago(n.created_at)}</small>
      </span>
      {!n.read && <span className="notif-dot" aria-label="Non lue" />}
    </button>
  )
}

export default function NotificationBell({ user }) {
  const { unread, latest } = useNotifications(Boolean(user))
  const [open, setOpen] = useState(false)
  const [toasts, setToasts] = useState([])
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const box = useRef(null)

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'mousedown' && box.current && !box.current.contains(e.target))) setOpen(false) }
    window.addEventListener('keydown', close); window.addEventListener('mousedown', close)
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('mousedown', close) }
  }, [open])

  useEffect(() => onNotificationToast((n) => {
    if (n.kind === 'message' && pathname.startsWith('/app/messages')) return   // the chat already shows it
    const s = soundSettings()
    playTone(n.kind === 'call' ? s.call : s.notification || 'chime')
    if (document.hidden) { showNotification(n.title, n.body, n.link || '/app/notifications'); return }
    setToasts((t) => [...t.filter((x) => x.id !== n.id), n].slice(-3))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n.id)), 6000)
  }), [pathname])

  const openOne = async (n) => {
    setOpen(false)
    setToasts((t) => t.filter((x) => x.id !== n.id))
    if (!n.read) markRead(n.id).catch(() => {})
    navigate(n.link || '/app/notifications')
  }

  if (!user) return null
  return (
    <div className="notif-wrap" ref={box}>
      <button className="btn btn-ghost btn-sm notif-bell" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        aria-label={unread ? `Notifications : ${unread} non lue(s)` : 'Notifications'} title="Notifications">
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="notif-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel card" role="dialog" aria-label="Notifications">
          <div className="notif-panel-head">
            <strong>Notifications</strong>
            {unread > 0 && <button className="btn btn-ghost btn-sm" onClick={() => markAllRead().catch(() => {})}>Tout marquer comme lu</button>}
          </div>
          <div className="notif-list">
            {latest.length === 0 && <p className="faint notif-empty">Aucune notification pour le moment.</p>}
            {latest.map((n) => <NotificationItem key={n.id} n={n} onOpen={openOne} compact />)}
          </div>
          <div className="notif-panel-foot">
            <Link to="/app/notifications">Tout voir</Link>
            <Link to="/app/parametres#notifications">Réglages</Link>
          </div>
        </div>
      )}
      <div className="notif-toasts" aria-live="polite">
        {toasts.map((n) => (
          <div key={n.id} className="notif-toast card">
            <NotificationItem n={n} onOpen={openOne} compact />
            <button className="btn btn-ghost btn-sm" aria-label="Fermer" onClick={() => setToasts((t) => t.filter((x) => x.id !== n.id))}>✕</button>
          </div>
        ))}
      </div>
    </div>
  )
}
