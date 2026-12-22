import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Building2, Check, ClipboardList, Package, Settings, ShoppingCart, Trash2, UserPlus, Users, Wallet } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { tiempoRelativo } from '../utils/format'

const TIPOS = {
  venta: { Icon: ShoppingCart, tone: 'bg-[#e8f0ff] text-primary' },
  stock: { Icon: Package, tone: 'bg-[#e8f0ff] text-primary' },
  producto: { Icon: Package, tone: 'bg-[#e8f0ff] text-primary' },
  cliente: { Icon: Users, tone: 'bg-[#e5f7ec] text-success' },
  proveedor: { Icon: Building2, tone: 'bg-[#fff4de] text-[#b45309]' },
  fabricante: { Icon: Package, tone: 'bg-[#f1e8ff] text-[#6d28d9]' },
  caja: { Icon: Wallet, tone: 'bg-[#e5f7ec] text-success' },
  ajustes: { Icon: Settings, tone: 'bg-[#f1f4f9] text-[#475569]' },
  usuario: { Icon: UserPlus, tone: 'bg-[#e8f0ff] text-primary' },
  faltante: { Icon: ClipboardList, tone: 'bg-[#fff4de] text-[#b45309]' },
  general: { Icon: Bell, tone: 'bg-[#f1f4f9] text-[#475569]' },
}

const esLeida = (notification, userId) => (notification.leidoPor || [])
  .some((id) => String(id) === String(userId))

export default function NotificationCenter() {
  const { state, marcarLeida, marcarTodasLeidas, limpiar } = useStore()
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const containerRef = useRef(null)
  const buttonRef = useRef(null)

  const notifications = Array.isArray(state.notifications) ? state.notifications : []
  const userId = state.user?.id
  const unreadCount = notifications.reduce((count, item) => count + (esLeida(item, userId) ? 0 : 1), 0)
  const latestId = notifications[0]?.id
  const badge = unreadCount > 9 ? '9+' : String(unreadCount)
  const label = unreadCount > 0 ? `Notificaciones, ${unreadCount} sin leer` : 'Notificaciones'
  const liveMessage = unreadCount > 0
    ? `${unreadCount} ${unreadCount === 1 ? 'notificación' : 'notificaciones'} sin leer.${notifications[0] ? ` Última: ${notifications[0].titulo}.` : ''}`
    : ''

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const toggle = () => {
    if (!open) setNow(Date.now())
    setOpen((value) => !value)
  }

  const seleccionar = (notification) => {
    if (!esLeida(notification, userId)) marcarLeida(notification.id)
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        className="relative grid h-10 w-10 min-h-[44px] min-w-[44px] place-items-center rounded-lg border border-line bg-white text-muted md:min-h-0 md:min-w-0"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-controls="notification-panel"
        aria-haspopup="true"
        title={label}
      >
        <span key={latestId ?? 'bell'} className="bell-arrival grid place-items-center">
          <Bell size={18} aria-hidden="true" />
        </span>
        {unreadCount > 0 && (
          <i aria-hidden="true" className="absolute -top-2 -right-2 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-2 text-[9px] font-bold not-italic text-white">
            {badge}
          </i>
        )}
      </button>

      <div className="sr-only" aria-live="polite" aria-atomic="true">{liveMessage}</div>

      {open && (
        <div
          id="notification-panel"
          role="region"
          aria-label="Notificaciones"
          className="fixed top-16 right-4 left-4 z-50 overflow-hidden rounded-2xl border border-line bg-white shadow-card sm:absolute sm:top-12 sm:right-0 sm:left-auto sm:w-80 sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
            <div>
              <strong className="block text-xs">Notificaciones</strong>
              <small className="text-muted">{unreadCount > 0 ? `${unreadCount} sin leer` : 'Sin pendientes'}</small>
            </div>
            {unreadCount > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-white">{badge}</span>}
          </div>

          <div className="max-h-[min(60vh,24rem)] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted">No hay notificaciones nuevas.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {notifications.map((notification) => {
                  const leida = esLeida(notification, userId)
                  const meta = TIPOS[notification.tipo] || TIPOS.general
                  const Icon = meta.Icon
                  return (
                    <li key={notification.id}>
                      <Link
                        to={notification.ruta || '/'}
                        onClick={() => seleccionar(notification)}
                        className="flex min-h-[44px] items-start gap-3 px-4 py-3 transition-colors hover:bg-[#f8faff] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                      >
                        <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${meta.tone}`}>
                          <Icon size={14} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <strong className={`text-[11px] leading-snug text-ink ${leida ? 'font-semibold' : 'font-bold'}`}>{notification.titulo}</strong>
                            {!leida && (
                              <>
                                <span aria-hidden="true" className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                                <span className="sr-only">Sin leer</span>
                              </>
                            )}
                          </span>
                          {notification.detalle && <span className="mt-0.5 block text-[11px] leading-snug text-muted">{notification.detalle}</span>}
                          <span className="mt-1 block text-[10px] text-muted">{tiempoRelativo(notification.fecha, now)} · {notification.usuario}</span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-line-soft bg-[#fbfcfe] px-3 py-2">
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-[10px] font-bold text-primary transition-colors hover:bg-[#eef4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
              onClick={marcarTodasLeidas}
              disabled={unreadCount === 0}
            >
              <Check size={12} aria-hidden="true" /> Marcar todas como leídas
            </button>
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-[10px] font-bold text-[#475569] transition-colors hover:bg-[#f1f4f9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
              onClick={limpiar}
              disabled={notifications.length === 0}
            >
              <Trash2 size={12} aria-hidden="true" /> Limpiar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
