import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Calendar, Package, ChevronRight, Check } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { nivelAlerta } from '../utils/format'

const TIPOS = {
  critico: { label: 'STOCK CRÍTICO', box: 'bg-[#fde8e8] text-danger', text: 'text-red-700', Icon: AlertTriangle },
  vencimiento: { label: 'VENCIMIENTO', box: 'bg-[#fff4de] text-[#92400e]', text: 'text-[#92400e]', Icon: Calendar },
  bajo: { label: 'STOCK BAJO', box: 'bg-[#e8f0ff] text-primary', text: 'text-primary', Icon: Package },
}

const FILTROS = [
  ['todas', 'Todas'],
  ['critico', 'Crítico'],
  ['aviso', 'Aviso'],
  ['normal', 'Normal'],
]

export default function AlertsPanel() {
  const { state, dismissAlert } = useStore()
  const nav = useNavigate()
  const [filtro, setFiltro] = useState('todas')
  const alerts = Array.isArray(state.alerts) ? state.alerts : []
  const visibles = alerts.filter((a) => filtro === 'todas' || nivelAlerta(a, state.products) === filtro)

  return (
    <aside className="alerts-panel panel-pad rounded-2xl border border-line bg-white shadow-card">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">Alertas</h3>
          <small className="text-muted">Requieren tu atención</small>
        </div>
        {alerts.length > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-md bg-danger px-2 text-[10px] font-bold text-white">{alerts.length}</span>}
      </div>

      <Link to="/inventario" className="mb-4 inline-flex min-h-[44px] items-center gap-2 text-[10px] font-bold text-primary md:min-h-0">
        Ver todas las alertas <ChevronRight size={12} aria-hidden="true" />
      </Link>

      <div className="mb-2 flex flex-wrap gap-2">
        {FILTROS.map(([valor, etiqueta]) => (
          <button
            key={valor}
            type="button"
            className={`min-h-[44px] rounded-full border px-3 text-[10px] font-bold transition md:min-h-0 ${filtro === valor ? 'border-sidebar bg-sidebar text-white' : 'border-line bg-white text-[#475569] hover:bg-[#f6f8fd]'}`}
            onClick={() => setFiltro(valor)}
            aria-pressed={filtro === valor}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {alerts.length === 0 && (
        <div className="flex items-center justify-center gap-2 p-4 text-xs text-muted"><Check size={18} /> Todo en orden por ahora.</div>
      )}

      {alerts.length > 0 && visibles.length === 0 && (
        <div className="flex items-center justify-center gap-2 border-t border-line-soft p-4 text-xs text-muted">No hay alertas en este nivel.</div>
      )}

      {visibles.map((a) => {
        const config = a.tipo === 'vencimiento' && a.vencido
          ? { ...TIPOS.critico, label: 'VENCIDO', Icon: Calendar }
          : TIPOS[a.tipo] || TIPOS.bajo
        const { label, box, text, Icon } = config
        return (
          <div className="flex gap-4 border-t border-line-soft py-4" key={a.id}>
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${box}`}><Icon size={16} aria-hidden="true" /></span>
            <div>
              <small className={`text-[8px] font-extrabold tracking-[0.08em] ${text}`}>{label}</small>
              <strong className="my-2 block text-xs">{a.producto}</strong>
              <small className="text-muted">{a.detalle}</small>
              <button className="mt-2 inline-flex min-h-[44px] min-w-[44px] items-center gap-2 text-[10px] font-bold text-primary md:min-h-0 md:min-w-0" onClick={() => dismissAlert(a.id)}>Marcar como atendida</button>
            </div>
          </div>
        )
      })}

      <button className="mt-4 flex h-10 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink hover:bg-[#f6f8fd] md:min-h-0 md:min-w-0" onClick={() => nav('/inventario')}>
        Revisar inventario <ChevronRight size={14} />
      </button>
    </aside>
  )
}
