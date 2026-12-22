import { useEffect } from 'react'
import { X } from 'lucide-react'

const WIDTHS = {
  400: 'max-w-[400px]',
  420: 'max-w-[420px]',
  440: 'max-w-[440px]',
  460: 'max-w-[460px]',
  500: 'max-w-[500px]',
}

export default function Modal({ title, subtitle, onClose, children, width = 440 }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[#0f172a]/55 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto ${WIDTHS[width] || WIDTHS[440]} animate-pop rounded-2xl bg-white p-4 shadow-[0_24px_60px_rgba(15,23,42,0.35)] sm:p-6`} role="dialog" aria-modal="true">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{title}</h2>
            {subtitle && <p className="mt-2 text-xs text-muted">{subtitle}</p>}
          </div>
          <button className="grid h-8 w-8 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-lg border-0 bg-[#f1f4f9] text-[#475569] md:min-h-0 md:min-w-0" onClick={onClose} aria-label="Cerrar modal"><X size={16} aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
