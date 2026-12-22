import { useEffect, useRef } from 'react'
import { Check, AlertTriangle, X } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { emitirAviso } from '../utils/sound'

export default function Toast() {
  const { toast, closeToast, state } = useStore()
  const prefsRef = useRef(state.user?.prefs)
  useEffect(() => {
    prefsRef.current = state.user?.prefs
  }, [state.user?.prefs])

  useEffect(() => {
    if (!toast) return undefined
    let detenerAviso = () => {}
    if (!toast.silencio) {
      detenerAviso = emitirAviso(toast.evento, prefsRef.current, {
        getPrefs: () => prefsRef.current,
        datos: { titulo: toast.titulo, texto: toast.texto, voz: toast.voz },
      })
    }
    const timer = setTimeout(closeToast, toast.duracion || 4500)
    return () => {
      detenerAviso()
      clearTimeout(timer)
    }
  }, [toast, closeToast])

  if (!toast) return null

  if (toast.variante === 'undo') {
    return (
      <div
        className="fixed inset-x-4 bottom-24 z-[220] flex items-center justify-between gap-4 rounded-xl bg-[#0f172a] px-4 py-3 text-white shadow-[0_12px_32px_rgba(15,23,42,0.35)] sm:inset-x-auto sm:left-1/2 sm:w-auto sm:min-w-[320px] sm:max-w-md sm:-translate-x-1/2 md:bottom-6 print:hidden"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <span className="text-xs font-semibold">{toast.titulo}</span>
        <div className="flex items-center gap-2">
          {toast.accion && (
            <button
              type="button"
              className="min-h-[44px] min-w-[44px] rounded-lg px-3 text-[11px] font-extrabold tracking-[0.04em] text-[#8fb3ff] hover:bg-white/10 md:min-h-0 md:min-w-0"
              onClick={() => { toast.accion.onClick?.(); closeToast() }}
            >
              {toast.accion.label}
            </button>
          )}
          <button className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center rounded-lg border-0 bg-transparent text-white/70 hover:bg-white/10 md:min-h-0 md:min-w-0" onClick={closeToast} aria-label="Cerrar aviso">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    )
  }

  const esError = toast.tipo === 'error'
  const Icon = toast.tipo === 'ok' ? Check : AlertTriangle
  const iconBox = toast.tipo === 'ok'
    ? 'bg-[#dff5e7] text-success'
    : esError
      ? 'bg-[#fde8e8] text-danger'
      : 'bg-[#fff0cf] text-[#92400e]'

  return (
    <div
      className="fixed inset-x-4 bottom-24 z-[200] flex max-w-sm animate-pop items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.18)] sm:inset-x-auto sm:right-6 md:right-6 md:bottom-6 print:hidden"
      role={esError ? 'alert' : 'status'}
      aria-live={esError ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${iconBox}`}>
        <Icon size={14} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <strong className="block text-[13px]">{toast.titulo}</strong>
        {toast.texto && <p className="text-xs text-muted">{toast.texto}</p>}
      </div>
      {toast.accion && (
        <button
          type="button"
          className="min-h-[44px] min-w-[44px] shrink-0 whitespace-nowrap rounded-lg border border-line bg-[#f6f8fd] px-3 text-[11px] font-bold text-primary-dark md:min-h-0 md:min-w-0"
          onClick={() => { toast.accion.onClick?.(); closeToast() }}
        >
          {toast.accion.label}
        </button>
      )}
      <button className="grid h-8 w-8 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg border-0 bg-transparent text-[#475569] md:min-h-0 md:min-w-0" onClick={closeToast} aria-label="Cerrar notificación">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
