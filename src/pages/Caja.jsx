import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useStore, saldo } from '../store/StoreContext'
import { METODOS } from '../data/seed'
import { moneyC, r2 } from '../utils/format'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Modal from '../components/Modal'
import Field from '../components/Field'

const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const selectCls = `${inputCls} pr-8`
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'

function MovimientoModal({ onClose }) {
  const { movimiento, notify, state } = useStore()
  const prefs = state.user?.prefs
  const [f, setF] = useState({ tipo: 'Ingreso', metodo: 'Efectivo', monto: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const guardar = (e) => {
    e.preventDefault()
    const m = parseFloat(f.monto)
    if (!(m > 0)) {
      return notify({
        tipo: 'error',
        evento: 'error',
        ...mensaje('error', { titulo: 'Monto inválido', texto: 'Ingresa un monto mayor a 0.' }, prefs),
      })
    }
    movimiento(f.tipo, f.metodo, m)
    notify({
      tipo: 'ok',
      evento: 'exito',
      ...mensaje('exito', { titulo: 'Movimiento registrado', texto: `${f.tipo} de ${moneyC(m)} en ${f.metodo}.` }, prefs),
    })
    onClose()
  }
  return (
    <Modal title="Nuevo movimiento" subtitle="Registra un ingreso o egreso manual de caja." onClose={onClose} width={400}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <Field label="Tipo"><select className={selectCls} value={f.tipo} onChange={set('tipo')}><option>Ingreso</option><option>Egreso</option></select></Field>
        <Field label="Método"><select className={selectCls} value={f.metodo} onChange={set('metodo')}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Monto"><input className={inputCls} type="number" min="0" step="0.10" placeholder="S/ 0.00" autoFocus value={f.monto} onChange={set('monto')} /></Field>
        <div className="mt-4 flex justify-end gap-4 border-t border-line pt-4">
          <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
          <button className={btnPrimary}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Caja() {
  const { state, cerrarCaja, abrirCaja, notify } = useStore()
  const { caja, user } = state
  const prefs = user?.prefs
  const [modal, setModal] = useState(null) // 'mov' | 'cerrar'
  const [inicial, setInicial] = useState('100')
  const [contado, setContado] = useState('')
  const cerrarModal = () => setModal(null)

  const ingresos = Object.values(caja.porMetodo).reduce((a, b) => a + b, 0)
  const mayor = Math.max(...Object.values(caja.porMetodo), 1)
  const efectivoEsperado = r2(caja.inicial + (caja.porMetodo.Efectivo || 0))

  const abrir = (e) => {
    e.preventDefault()
    const n = parseFloat(inicial)
    if (Number.isNaN(n) || n < 0) {
      return notify({
        tipo: 'error',
        evento: 'error',
        ...mensaje('error', { titulo: 'Monto inicial inválido' }, prefs),
      })
    }
    abrirCaja(n)
    notify({
      tipo: 'ok',
      evento: 'caja_abierta',
      ...mensaje('exito', { titulo: 'Caja abierta', texto: 'Ya puedes registrar ventas.' }, prefs),
    })
  }

  const abrirCierre = () => {
    setContado(efectivoEsperado.toFixed(2))
    setModal('cerrar')
  }

  const confirmarCierre = () => {
    const n = parseFloat(contado)
    if (Number.isNaN(n) || n < 0) {
      return notify({
        tipo: 'error',
        evento: 'error',
        ...mensaje('error', { titulo: 'Monto contado inválido', texto: 'Ingresa un monto mayor o igual a 0.' }, prefs),
      })
    }
    const diferencia = r2(n - efectivoEsperado)
    cerrarCaja()
    setModal(null)
    if (Math.abs(diferencia) < 0.01) {
      notify({
        tipo: 'ok',
        evento: 'felicitacion_hito',
        ...mensaje('felicitacion_hito', {
          titulo: 'La caja cuadró perfecto',
          texto: '¡Buen cierre de turno!',
        }, prefs),
      })
    } else {
      notify({
        tipo: 'warn',
        evento: 'advertencia',
        ...mensaje('advertencia', {
          titulo: 'Cierre con diferencia',
          texto: `Diferencia de ${moneyC(Math.abs(diferencia))} en efectivo.`,
        }, prefs),
      })
    }
  }

  return (
    <>
      <PageHead eyebrow="OPERACIONES" title="Caja" sub="Administra la apertura, movimientos y cierre del día.">
        <span className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[10px] font-bold tracking-[0.04em] ${caja.abierta ? 'border-[#c9ecd6] bg-[#e8f7ee] text-success' : 'border-[#f9cccc] bg-[#fdecec] text-red-700'}`}><i aria-hidden="true" className="h-2 w-2 rounded-full bg-current" /> {caja.abierta ? `Caja abierta desde ${caja.desde} · ${caja.responsable || user.nombre}` : 'Caja cerrada'}</span>
      </PageHead>

      <div className="grid grid-cols-12 items-start gap-6">
        <section className="col-span-12 rounded-2xl border border-line bg-white p-4 shadow-card md:p-6 lg:col-span-6">
          <small className="text-[10px] font-bold tracking-[0.08em] text-primary">RESUMEN DE TURNO</small>
          {caja.abierta ? (
            <>
              <h3 className="my-2 text-xl font-semibold">Caja en operación</h3>
              <small className="text-muted">Turno mañana · Responsable: <span className="text-primary">{caja.responsable || user.nombre}</span></small>
              <div className="my-4 rounded-xl bg-page p-4">
                <small className="text-[9px] font-bold tracking-[0.08em] text-muted">SALDO ESPERADO</small>
                <strong className="text-[28px] tracking-[-0.02em]">{moneyC(saldo(caja))}</strong>
              </div>
              <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-line px-4 py-2"><small className="text-[9px] text-muted">Ventas</small><strong className="text-xs">{caja.ventas}</strong></div>
                <div className="rounded-lg border border-line px-4 py-2"><small className="text-[9px] text-muted">Ingresos</small><strong className="text-xs">{moneyC(ingresos)}</strong></div>
                <div className="rounded-lg border border-line px-4 py-2"><small className="text-[9px] text-muted">Inicial</small><strong className="text-xs">{moneyC(caja.inicial)}</strong></div>
              </div>
              <button className="inline-flex h-10 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#fbd0d0] bg-[#fff1f1] px-4 text-xs font-bold text-red-700 transition active:translate-y-px md:min-h-0 md:min-w-0" onClick={abrirCierre}>Cerrar caja</button>
            </>
          ) : (
            <form onSubmit={abrir} className="mt-4 flex flex-col gap-4">
              <h3 className="text-xl font-semibold">Caja cerrada</h3>
              <small className="text-muted">Ingresa el monto inicial para abrir un nuevo turno.</small>
              <Field label="Monto inicial"><input className={inputCls} type="number" min="0" step="0.10" value={inicial} onChange={(e) => setInicial(e.target.value)} /></Field>
              <button className="inline-flex h-12 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-primary px-6 text-[13px] font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px">Abrir caja</button>
            </form>
          )}
        </section>

        <section className="col-span-12 rounded-2xl border border-line bg-white p-4 shadow-card md:p-6 lg:col-span-6">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div><h3 className="text-xl font-semibold">Movimientos del día</h3><small className="text-muted">Resumen por método de pago</small></div>
            <button className={btnGhost} disabled={!caja.abierta} onClick={() => setModal('mov')}><Plus size={14} aria-hidden="true" /> Movimiento</button>
          </div>
          {METODOS.map((m) => (
            <div className="mt-4 text-xs first:mt-0" key={m}>
              <div className="flex items-center justify-between gap-4"><strong>{m}</strong><strong>{moneyC(caja.porMetodo[m])}</strong></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line-soft"><i className="block h-full rounded-full bg-gradient-to-r from-[#4d8bff] to-primary transition-[width] duration-500" style={{ width: `${(caja.porMetodo[m] / mayor) * 100}%` }} /></div>
            </div>
          ))}
        </section>
      </div>

      {modal === 'mov' && <MovimientoModal onClose={cerrarModal} />}
      {modal === 'cerrar' && (
        <Modal title="¿Cerrar la caja?" subtitle="No podrás registrar ventas hasta abrir un nuevo turno." onClose={cerrarModal} width={400}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-page p-4"><small className="text-[9px] font-bold tracking-[0.08em] text-muted">SALDO ESPERADO</small><strong className="text-[24px] tracking-[-0.02em]">{moneyC(saldo(caja))}</strong></div>
            <div className="rounded-xl bg-page p-4"><small className="text-[9px] font-bold tracking-[0.08em] text-muted">EFECTIVO ESPERADO</small><strong className="text-[24px] tracking-[-0.02em]">{moneyC(efectivoEsperado)}</strong></div>
          </div>
          <div className="mt-4">
            <Field label="Efectivo contado">
              <input className={inputCls} type="number" min="0" step="0.10" value={contado} onChange={(e) => setContado(e.target.value)} />
            </Field>
            <p className="mt-2 text-[11px] text-muted">
              {contado === ''
                ? 'Ingresa el efectivo contado para calcular la diferencia.'
                : `Diferencia: ${moneyC(r2((parseFloat(contado) || 0) - efectivoEsperado))}`}
            </p>
          </div>
          <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            <button className={btnGhost} onClick={cerrarModal}>Cancelar</button>
            <button className="inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-red-600 px-4 text-xs font-bold text-white transition active:translate-y-px md:min-h-0 md:min-w-0" onClick={confirmarCierre}>Cerrar caja</button>
          </div>
        </Modal>
      )}
    </>
  )
}
