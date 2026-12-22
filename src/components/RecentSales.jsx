import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { money } from '../utils/format'

export default function RecentSales() {
  const { state } = useStore()
  const sales = Array.isArray(state.sales) ? state.sales : []
  const verReportes = state.user?.verReportes === true
  return (
    <section className="panel-pad rounded-2xl border border-line bg-white shadow-card">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">Ventas recientes</h3>
          <small className="text-muted">Últimas operaciones registradas hoy</small>
        </div>
        {verReportes && <Link to="/reportes" className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 text-[11px] font-bold text-primary md:min-h-0 md:min-w-0">Ver historial <ChevronRight size={14} aria-hidden="true" /></Link>}
      </div>
      <div className="table-scroll">
        <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">HORA</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">BOLETA</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">PRODUCTOS</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">MÉTODO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">TOTAL</th></tr>
          </thead>
          <tbody>
            {sales.slice(0, 4).map((s) => (
              <tr key={s.id}>
                <td className="border-b border-line-soft px-4 py-4">{s.hora}</td>
                <td className="border-b border-line-soft px-4 py-4">{s.boleta}</td>
                <td className="border-b border-line-soft px-4 py-4">{s.unidades} producto{s.unidades !== 1 ? 's' : ''}</td>
                <td className="border-b border-line-soft px-4 py-4">{s.metodo}</td>
                <td className="border-b border-line-soft px-4 py-4"><strong>{money(s.total)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
