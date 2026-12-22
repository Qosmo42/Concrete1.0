import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Menu, Volume2, VolumeX } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { initials } from '../utils/format'
import { stopSpeaking } from '../utils/sound'
import Breadcrumbs from './Breadcrumbs'
import NotificationCenter from './NotificationCenter'

export default function Topbar({ menuOpen, onMenu }) {
  const { state, logout, toggleSonido } = useStore()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const user = state.user || {}
  const caja = state.caja || {}
  const userName = user.nombre || 'Usuario'
  const userRole = user.rol || ''
  const audioActivo = user.prefs?.sonido?.activado !== false || user.prefs?.voz?.activada !== false
  const responsableCaja = caja.responsable || user.nombre || ''
  const silenciarAudio = () => {
    if (audioActivo) stopSpeaking()
    toggleSonido()
  }
  const estadoCaja = caja.abierta
    ? `Caja abierta desde ${caja.desde}${responsableCaja ? ` · ${responsableCaja}` : ''}`
    : 'Caja cerrada'

  return (
    <header className="app-topbar sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-white sm:gap-4 print:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
        <button type="button" className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg border border-line bg-white text-muted md:hidden" onClick={onMenu} aria-label="Abrir menú" aria-expanded={menuOpen} aria-controls="sidebar">
          <Menu size={20} aria-hidden="true" />
        </button>
        <Breadcrumbs />
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
        <Link to="/caja" aria-label={estadoCaja} title={estadoCaja} className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border px-3 py-2 text-[10px] font-bold tracking-[0.04em] sm:px-4 ${caja.abierta ? 'border-[#c9ecd6] bg-[#e8f7ee] text-success' : 'border-[#f9cccc] bg-[#fdecec] text-red-700'}`}>
          <i aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
          <span className="sm:hidden">{caja.abierta ? 'Abierta' : 'Cerrada'}</span>
          <span className="hidden sm:inline">{estadoCaja}</span>
        </Link>

        <button
          type="button"
          className={`grid h-10 w-10 min-h-[44px] min-w-[44px] place-items-center rounded-lg border bg-white md:min-h-0 md:min-w-0 ${audioActivo ? 'border-line text-primary' : 'border-[#fbd0d0] text-red-600'}`}
          onClick={silenciarAudio}
          title={audioActivo ? 'Silenciar sonidos y voz' : 'Activar sonidos y voz'}
          aria-label={audioActivo ? 'Silenciar sonidos y voz' : 'Activar sonidos y voz'}
        >
          {audioActivo ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
        </button>

        <NotificationCenter />

        <div className="relative">
          <button className="flex min-h-[44px] min-w-[44px] items-center gap-2 border-0 bg-transparent text-left text-xs md:min-h-0 md:min-w-0" onClick={() => setOpen((o) => !o)} aria-label={`Menú de ${userName}`} aria-expanded={open} aria-haspopup="menu">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e6eeff] text-[10px] font-bold text-primary-dark">{initials(userName)}</span>
            <div className="hidden sm:block">
              <strong>{userName}</strong>
              <small className="text-muted">{userRole}</small>
            </div>
            <ChevronDown size={14} aria-hidden="true" className="hidden sm:block" />
          </button>
          {open && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
              <div className="absolute top-12 right-0 z-40 min-w-[170px] rounded-xl border border-line bg-white p-2 shadow-card" role="menu">
                <button className="flex min-h-[44px] min-w-[44px] w-full items-center gap-2 rounded-lg px-4 py-2 text-xs text-red-700 hover:bg-[#fdecec] md:min-h-0" onClick={() => { setOpen(false); logout(); nav('/login') }} role="menuitem">
                  <LogOut size={14} aria-hidden="true" /> Cerrar sesión
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
