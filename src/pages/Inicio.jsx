import { useNavigate } from 'react-router-dom'
import { DollarSign, FileText, AlertTriangle, BarChart3, ShoppingCart, Package, Plus, Lock } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { money, stockLevel, greeting } from '../utils/format'
import PageHead from '../components/PageHead'
import StatCard from '../components/StatCard'
import QuickAction from '../components/QuickAction'
import RecentSales from '../components/RecentSales'
import AlertsPanel from '../components/AlertsPanel'
import WeeklyChart from '../components/WeeklyChart'

export default function Inicio() {
  const { state } = useStore()
  const nav = useNavigate()
  const caja = state.caja || {}
  const products = Array.isArray(state.products) ? state.products : []
  const sessionSales = Number.isFinite(Number(state.sessionSales)) ? Number(state.sessionSales) : 0
  const user = state.user || {}
  const userFirstName = user.primero || user.nombre || ''
  const verReportes = user.verReportes === true

  const criticos = products.filter((p) => stockLevel(p) === 'critico').length
  const ticket = caja.ventas ? caja.ventasTotal / caja.ventas : 0
  const margen = caja.ventasTotal ? Math.round((caja.ganancia / caja.ventasTotal) * 100) : 0
  const fecha = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()

  return (
    <>
      <PageHead eyebrow={fecha} title={`${greeting()}, ${userFirstName}`} sub="Aquí tienes el resumen de tu botica hoy.">
        <button className="inline-flex h-10 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px md:min-h-0 md:w-auto md:min-w-0" onClick={() => nav('/nueva-venta')}><Plus size={14} aria-hidden="true" /> Nueva venta</button>
      </PageHead>

      <div className="home-layout">
        <div className="stack-fluid min-w-0">
          <div className="stat-grid">
            <StatCard icon={DollarSign} tone="green" label="VENTAS DEL DÍA" value={money(caja.ventasTotal)} sub={`${sessionSales} nuevas en esta sesión`} />
            <StatCard icon={FileText} tone="blue" label="N° DE VENTAS" value={caja.ventas} sub={`Ticket prom. ${money(ticket)}`} />
            <StatCard icon={AlertTriangle} tone="yellow" label="STOCK CRÍTICO" value={criticos} sub="Productos con stock crítico" />
            {verReportes ? (
              <StatCard icon={BarChart3} tone="purple" label="GANANCIA DEL DÍA" value={money(caja.ganancia)} sub={`Margen ${margen}%`} subClass="text-success" />
            ) : (
              <div className="card-pad flex h-full items-center gap-4 rounded-2xl border border-line bg-white shadow-card">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f1f4f9] text-[#475569]"><Lock size={18} aria-hidden="true" /></span>
                <div>
                  <p className="text-[9px] font-bold tracking-[0.08em] text-muted">GANANCIA DEL DÍA</p>
                  <p className="my-2 text-[12px] font-semibold leading-snug text-[#475569]">Esta información está disponible para el administrador</p>
                </div>
              </div>
            )}
          </div>

          <div className="quick-grid">
            <QuickAction icon={ShoppingCart} title="Nueva venta" sub="Registra una venta" onClick={() => nav('/nueva-venta')} />
            <QuickAction icon={Package} title="Ver inventario" sub="Consulta el stock" onClick={() => nav('/inventario')} />
            {verReportes ? (
              <QuickAction icon={FileText} title="Generar reporte" sub="Revisa tus resultados" onClick={() => nav('/reportes')} />
            ) : (
              <div className="card-pad flex h-full items-center gap-4 rounded-2xl border border-line bg-white shadow-card">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f1f4f9] text-[#475569]"><Lock size={16} aria-hidden="true" /></span>
                <div>
                  <strong className="block text-xs">Reportes y ganancias</strong>
                  <small className="text-muted">Esta información está disponible para el administrador</small>
                </div>
              </div>
            )}
          </div>

          <RecentSales />
          <WeeklyChart />
        </div>
        <AlertsPanel />
      </div>
    </>
  )
}
