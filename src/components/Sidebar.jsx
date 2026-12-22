import { NavLink, useNavigate } from 'react-router-dom'
import { Plus, Home, ShoppingCart, Package, Users, Building2, FileText, Wallet, ShieldCheck, Settings, LogOut, X } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { initials } from '../utils/format'

const principal = [
  ['/', 'Inicio', Home],
  ['/nueva-venta', 'Nueva venta', ShoppingCart],
  ['/inventario', 'Inventario', Package],
  ['/clientes', 'Clientes', Users],
  ['/fabricantes', 'Fabricantes', Building2],
  ['/reportes', 'Reportes', FileText],
  ['/ajustes', 'Ajustes', Settings],
]
const admin = [
  ['/caja', 'Caja', Wallet],
  ['/auditoria', 'Auditoría', ShieldCheck],
]

function Group({ title, items, onClose }) {
  return (
    <>
      <p className="mx-2 mt-4 mb-2 block text-[10px] font-bold tracking-[0.1em] text-white/70 md:hidden lg:block">{title}</p>
      {items.map(([to, label, Icon]) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          aria-label={label}
          onClick={onClose}
          className={({ isActive }) => `mb-2 flex min-h-[44px] min-w-[44px] w-full items-center justify-start gap-2 rounded-lg px-4 py-2 text-left text-[13px] font-medium transition-colors hover:bg-white/10 md:justify-center lg:justify-start ${isActive ? 'bg-primary text-white shadow-[0_6px_16px_rgba(37,99,255,0.35)]' : 'text-[#cfd9ff]'}`}
        >
          <Icon size={16} aria-hidden="true" />
          <span className="inline md:hidden lg:inline">{label}</span>
        </NavLink>
      ))}
    </>
  )
}

export default function Sidebar({ open, onClose }) {
  const { state, logout } = useStore()
  const nav = useNavigate()
  const user = state.user || {}
  const userName = user.nombre || 'Usuario'
  const userRole = user.rol || ''
  const esAdmin = userRole === 'Administrador'
  const verReportes = user.verReportes === true
  const menuPrincipal = verReportes ? principal : principal.filter(([to]) => to !== '/reportes')
  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-[#0f172a]/55 backdrop-blur-sm md:hidden" onClick={onClose} aria-hidden="true" />}
      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 max-w-[85vw] flex-col bg-gradient-to-b from-[#112660] to-sidebar-dark p-4 text-white transition-transform duration-300 md:sticky md:top-0 md:bottom-auto md:z-auto md:h-screen md:w-16 md:shrink-0 md:translate-x-0 md:p-2 lg:w-60 lg:p-4 print:hidden ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'} md:visible`}
      >
        <div className="mb-4 flex items-center justify-between gap-2 px-2 pb-4 text-base md:justify-center lg:justify-start">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-primary"><Plus size={18} aria-hidden="true" /></span>
            <strong className="md:hidden lg:block">Botica Salud</strong>
          </div>
          <button type="button" className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg border-0 bg-white/10 text-white md:hidden" onClick={onClose} aria-label="Cerrar menú">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="mb-4 flex items-center justify-start gap-2 rounded-xl border border-white/10 bg-white/10 p-4 md:justify-center md:p-2 lg:justify-start lg:p-4">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#3358c4] text-xs font-bold text-white">{initials(userName)}</span>
          <div className="block md:hidden lg:block">
            <strong>{userName}</strong>
            <small className="text-white/70">{userRole}</small>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto">
          <Group title="MENÚ PRINCIPAL" items={menuPrincipal} onClose={onClose} />
          {esAdmin && <Group title="ADMINISTRACIÓN" items={admin} onClose={onClose} />}
        </nav>

        <button className="mt-auto flex min-h-[44px] min-w-[44px] w-full items-center justify-start gap-2 rounded-lg px-4 py-2 text-[13px] font-medium text-[#ff9bab] transition-colors hover:bg-white/10 md:justify-center lg:justify-start" onClick={() => { onClose(); logout(); nav('/login') }} aria-label="Cerrar sesión">
          <LogOut size={16} aria-hidden="true" />
          <span className="inline md:hidden lg:inline">Cerrar sesión</span>
        </button>
      </aside>
    </>
  )
}
