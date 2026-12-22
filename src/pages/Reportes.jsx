import { useState } from 'react'
import { Navigate, NavLink, useMatch, useNavigate } from 'react-router-dom'
import { ClipboardList, DollarSign, ChevronRight, ChevronDown, FileText, Plus, Lock } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { METODOS } from '../data/seed'
import { fmtDate, moneyC } from '../utils/format'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Modal from '../components/Modal'
import Field from '../components/Field'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const selectCls = `${inputCls} pr-8`
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'

function ProgramarModal({ onClose }) {
  const { log, notify, state } = useStore()
  const prefs = state.user?.prefs
  const [f, setF] = useState({ reporte: 'Informe sanitario mensual', frecuencia: 'Mensual', correo: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const guardar = (e) => {
    e.preventDefault()
    log('Reporte programado', f.reporte, f.frecuencia)
    notify({
      tipo: 'ok',
      evento: 'exito',
      ...mensaje('exito', { titulo: 'Reporte programado', texto: `${f.reporte} · ${f.frecuencia.toLowerCase()}` }, prefs),
    })
    onClose()
  }
  return (
    <Modal title="Programar reporte" subtitle="Elige qué reporte y con qué frecuencia generarlo." onClose={onClose} width={420}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <Field label="Reporte">
          <select className={selectCls} value={f.reporte} onChange={set('reporte')}>
            <option>Informe sanitario mensual</option><option>Cierre por método de pago</option>
          </select>
        </Field>
        <Field label="Frecuencia">
          <select className={selectCls} value={f.frecuencia} onChange={set('frecuencia')}>
            <option>Diario</option><option>Semanal</option><option>Mensual</option>
          </select>
        </Field>
        <Field label="Enviar a (correo)"><input className={inputCls} type="email" placeholder="correo@botica.pe" value={f.correo} onChange={set('correo')} /></Field>
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
          <button className={btnPrimary}>Programar</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Reportes() {
  const { state } = useStore()
  const nav = useNavigate()
  const reporteMatch = useMatch('/reportes/:tipo')
  const tipo = reporteMatch?.params?.tipo
  const [mes, setMes] = useState(`${MESES[new Date().getMonth()]} ${new Date().getFullYear()}`)
  const [open, setOpen] = useState(false)
  const { caja, products } = state
  const tipoCls = ({ isActive }) => `flex min-h-[44px] min-w-[44px] items-center gap-4 rounded-2xl border bg-white p-4 text-left shadow-card transition hover:border-primary md:min-h-0 md:min-w-0 md:p-6 ${isActive ? 'border-primary ring-1 ring-primary' : 'border-line'}`

  if (tipo !== 'sanitario' && tipo !== 'cierre') {
    return <Navigate to="/reportes/sanitario" replace />
  }

  if (state.user?.verReportes !== true) {
    return (
      <>
        <PageHead eyebrow="ANÁLISIS" title="Reportes" sub="Información reservada para el administrador." />
        <section className="rounded-2xl border border-line bg-white p-6 shadow-card">
          <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#f1f4f9] text-[#475569]"><Lock size={20} aria-hidden="true" /></span>
            <strong className="text-base font-semibold">Reportes y ganancias</strong>
            <p className="text-xs text-muted">Esta información está disponible para el administrador</p>
            <button className={btnGhost} onClick={() => nav('/')}>Volver al inicio</button>
          </div>
        </section>
      </>
    )
  }

  const totalMetodos = Object.values(caja.porMetodo).reduce((a, b) => a + b, 0)

  const opciones = []
  for (let i = 0; i < 6; i++) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)
    opciones.push(`${MESES[d.getMonth()]} ${d.getFullYear()}`)
  }

  return (
    <>
      <PageHead eyebrow="ANÁLISIS" title="Reportes" sub="Consulta información clave para tomar mejores decisiones.">
        <button className={btnPrimary} onClick={() => setOpen(true)}><Plus size={14} /> Programar reporte</button>
      </PageHead>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 print:hidden">
        <NavLink to="/reportes/sanitario" className={tipoCls}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8f0ff] text-primary"><ClipboardList size={16} aria-hidden="true" /></span>
          <div><strong className="block text-xs">Informe sanitario mensual</strong><small className="text-muted">Productos, códigos, lotes y fechas.</small></div>
          <ChevronRight size={16} className="ml-auto text-muted" aria-hidden="true" />
        </NavLink>
        <NavLink to="/reportes/cierre" className={tipoCls}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e5f7ec] text-success"><DollarSign size={16} aria-hidden="true" /></span>
          <div><strong className="block text-xs">Cierre por método de pago</strong><small className="text-muted">Efectivo, Yape, Plin y tarjeta.</small></div>
          <ChevronRight size={16} className="ml-auto text-muted" aria-hidden="true" />
        </NavLink>
      </div>

      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-card print:border-0 print:shadow-none">
        <div className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start md:p-6">
          <div>
            <h3 className="text-base font-semibold">{tipo === 'sanitario' ? 'Informe sanitario' : 'Cierre por método de pago'}</h3>
            <small className="text-muted">Vista previa · {mes}</small>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center print:hidden">
            <div className="relative w-full sm:w-auto">
              <select className="h-10 min-h-[44px] min-w-[44px] w-full appearance-none rounded-lg border border-line bg-white pr-8 pl-4 text-xs transition focus:border-primary sm:min-w-[130px] md:min-h-0" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Seleccionar mes del reporte">
                {opciones.map((o) => <option key={o}>{o}</option>)}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted" />
            </div>
            <button className={btnPrimary} onClick={() => window.print()}><FileText size={14} aria-hidden="true" /> Generar PDF</button>
          </div>
        </div>

        <div className="table-scroll">
          {tipo === 'sanitario' ? (
            <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
              <thead><tr><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">CÓDIGO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">PRODUCTO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">LOTE</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">VENCIMIENTO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">CANTIDAD</th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}><td className="border-b border-line-soft px-4 py-4">{p.codigo}</td><td className="border-b border-line-soft px-4 py-4">{p.nombre}</td><td className="border-b border-line-soft px-4 py-4">{p.lote}</td><td className="border-b border-line-soft px-4 py-4">{fmtDate(p.venc)}</td><td className="border-b border-line-soft px-4 py-4"><strong>{p.stock}</strong></td></tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
              <thead><tr><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">MÉTODO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">MONTO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">PARTICIPACIÓN</th></tr></thead>
              <tbody>
                {METODOS.map((m) => (
                  <tr key={m}>
                    <td className="border-b border-line-soft px-4 py-4">{m}</td>
                    <td className="border-b border-line-soft px-4 py-4"><strong>{moneyC(caja.porMetodo[m])}</strong></td>
                    <td className="border-b border-line-soft px-4 py-4">{totalMetodos ? Math.round((caja.porMetodo[m] / totalMetodos) * 100) : 0}%</td>
                  </tr>
                ))}
                <tr><td className="border-b border-line-soft px-4 py-4"><strong>Total</strong></td><td className="border-b border-line-soft px-4 py-4"><strong>{moneyC(totalMetodos)}</strong></td><td className="border-b border-line-soft px-4 py-4">100%</td></tr>
              </tbody>
            </table>
          )}
        </div>
      </section>

      {open && <ProgramarModal onClose={() => setOpen(false)} />}
    </>
  )
}
