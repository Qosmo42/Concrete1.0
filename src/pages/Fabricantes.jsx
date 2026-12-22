import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Package, Plus } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { fmtDate, money } from '../utils/format'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Modal from '../components/Modal'
import Field from '../components/Field'
import StatusBadge from '../components/StatusBadge'

const TONOS = [
  'bg-[#e8f0ff] text-primary',
  'bg-[#e5f7ec] text-success',
  'bg-[#fff4de] text-[#b45309]',
  'bg-[#f1e8ff] text-[#6d28d9]',
]
const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'

const decodeParam = (value) => {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function FabricanteModal({ onClose }) {
  const { addManufacturer, notify, state } = useStore()
  const prefs = state.user?.prefs
  const [f, setF] = useState({ nombre: '', pais: '' })
  const guardar = (e) => {
    e.preventDefault()
    if (!f.nombre.trim()) {
      return notify({
        tipo: 'error',
        evento: 'error',
        ...mensaje('error', { titulo: 'Falta el nombre', texto: 'Ingresa el nombre del fabricante.' }, prefs),
      })
    }
    addManufacturer({ nombre: f.nombre.trim(), pais: f.pais.trim() || '—' })
    notify({
      tipo: 'ok',
      evento: 'exito',
      ...mensaje('exito', { titulo: 'Fabricante agregado', texto: f.nombre }, prefs),
    })
    onClose()
  }
  return (
    <Modal title="Nuevo fabricante" subtitle="Registra un laboratorio asociado a tus productos." onClose={onClose} width={400}>
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <Field label="Nombre"><input className={inputCls} autoFocus value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Field>
        <Field label="País"><input className={inputCls} value={f.pais} onChange={(e) => setF({ ...f, pais: e.target.value })} /></Field>
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
          <button className={btnPrimary}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Fabricantes() {
  const { state } = useStore()
  const params = useParams()
  const nombre = decodeParam(params.nombre)
  const [open, setOpen] = useState(false)

  if (nombre) {
    const fabricante = state.manufacturers.find((m) => m.nombre === nombre)
    const productos = state.products.filter((p) => p.fabricante === nombre)
    return (
      <>
        <PageHead
          eyebrow="CATÁLOGO"
          title={nombre}
          sub={fabricante ? `Catálogo de ${nombre} · ${fabricante.pais}` : 'Catálogo del fabricante'}
        >
          <Link to="/fabricantes" className={btnGhost}><ArrowLeft size={14} aria-hidden="true" /> Volver a fabricantes</Link>
        </PageHead>

        <section className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-6">
          <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 className="text-base font-semibold">Productos de {nombre}</h3>
              <small className="text-muted">{productos.length} producto{productos.length !== 1 ? 's' : ''} en catálogo</small>
            </div>
            {fabricante && <small className="text-muted">Laboratorio · {fabricante.pais}</small>}
          </div>

          {productos.length === 0 ? (
            <div className="rounded-xl border border-line bg-[#f8faff] p-6 text-center text-xs text-muted">No hay productos registrados para este fabricante.</div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {productos.map((p) => (
                <Link
                  key={p.id}
                  to={`/inventario/producto/${encodeURIComponent(p.id)}`}
                  className="flex flex-col gap-3 rounded-xl border border-line p-4 transition hover:border-primary hover:bg-[#f8faff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8f0ff] text-primary"><Package size={15} aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <strong className="block text-[13px]">{p.nombre}</strong>
                      <small className="text-muted">{p.presentacion}</small>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge producto={p} />
                    <strong className="text-xs">{money(p.precio)}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                    <span>Stock: <b className="text-ink">{p.stock} u.</b></span>
                    <span>Vence: {fmtDate(p.venc)}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">Ver ficha <ChevronRight size={13} aria-hidden="true" /></span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </>
    )
  }

  return (
    <>
      <PageHead eyebrow="CATÁLOGO" title="Fabricantes" sub="Gestiona los laboratorios asociados a tus productos.">
        <button className={btnPrimary} onClick={() => setOpen(true)}><Plus size={14} /> Nuevo fabricante</button>
      </PageHead>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {state.manufacturers.map((m, i) => (
          <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 shadow-card md:p-6" key={m.id}>
            <span className={`grid h-12 w-12 place-items-center rounded-xl text-sm font-bold ${TONOS[i % TONOS.length]}`}>{m.nombre.slice(0, 2)}</span>
            <strong className="mt-2 text-[15px]">{m.nombre}</strong>
            <small className="text-muted">{m.pais}</small>
            <div className="my-4 border-y border-line-soft py-2 text-[11px] text-muted">{m.productos} productos</div>
            <Link to={`/fabricantes/${encodeURIComponent(m.nombre)}`} className="flex min-h-[44px] w-full min-w-[44px] items-center justify-between gap-2 rounded-lg py-2 text-[11px] font-bold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:min-h-0 md:min-w-0">
              Ver catálogo <ChevronRight size={13} aria-hidden="true" />
            </Link>
          </div>
        ))}
      </div>

      {open && <FabricanteModal onClose={() => setOpen(false)} />}
    </>
  )
}
