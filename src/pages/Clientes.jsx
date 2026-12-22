import { useMemo, useState } from 'react'
import { Search, Plus, ClipboardList } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { money, download, toCSV } from '../utils/format'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Modal from '../components/Modal'
import Field from '../components/Field'

const VACIO = { nombre: '', tipoDoc: 'DNI', doc: '', telefono: '', nacimiento: '', correo: '', direccion: '', obs: '' }
const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const selectCls = `${inputCls} pr-8`
const textareaCls = 'min-h-[44px] min-w-[44px] w-full resize-y rounded-lg border border-line bg-white px-4 py-2 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'

function ClienteModal({ onClose }) {
  const { addClient, notify, state } = useStore()
  const prefs = state.user?.prefs
  const [f, setF] = useState(VACIO)
  const [err, setErr] = useState({})
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const guardar = (e) => {
    e.preventDefault()
    const er = {}
    if (!f.nombre.trim()) er.nombre = 'Ingresa el nombre.'
    if (f.tipoDoc === 'DNI' && !/^\d{8}$/.test(f.doc)) er.doc = 'El DNI tiene 8 dígitos.'
    if (f.tipoDoc === 'RUC' && !/^\d{11}$/.test(f.doc)) er.doc = 'El RUC tiene 11 dígitos.'
    if (f.tipoDoc !== 'DNI' && f.tipoDoc !== 'RUC' && !f.doc.trim()) er.doc = 'Ingresa el documento.'
    setErr(er)
    if (Object.keys(er).length) {
      notify({
        tipo: 'error',
        evento: 'error',
        ...mensaje('error', { titulo: 'Revisa el formulario' }, prefs),
      })
      return
    }
    addClient({ ...f, nombre: f.nombre.trim() })
    notify({
      tipo: 'ok',
      evento: 'exito',
      ...mensaje('exito', { titulo: 'Cliente guardado', texto: f.nombre }, prefs),
    })
    onClose()
  }

  return (
    <Modal title="Nuevo cliente" subtitle="Completa los datos para registrar el cliente." onClose={onClose} width={500}>
      <form onSubmit={guardar} className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <div className="md:col-span-2"><Field label="Nombre completo" error={err.nombre}><input className={inputCls} placeholder="Nombres y apellidos" value={f.nombre} onChange={set('nombre')} /></Field></div>
        <Field label="Tipo de documento">
          <select className={selectCls} value={f.tipoDoc} onChange={set('tipoDoc')}>
            <option>DNI</option><option>RUC</option><option>CE</option><option>Pasaporte</option>
          </select>
        </Field>
        <Field label="N.º de documento" error={err.doc}><input className={inputCls} placeholder="8 dígitos" value={f.doc} onChange={set('doc')} /></Field>
        <Field label="Teléfono"><input className={inputCls} placeholder="999 999 999" value={f.telefono} onChange={set('telefono')} /></Field>
        <Field label="Fecha de nacimiento"><input className={inputCls} type="date" value={f.nacimiento} onChange={set('nacimiento')} /></Field>
        <div className="md:col-span-2"><Field label="Correo electrónico"><input className={inputCls} type="email" placeholder="cliente@correo.com" value={f.correo} onChange={set('correo')} /></Field></div>
        <div className="md:col-span-2"><Field label="Dirección"><input className={inputCls} placeholder="Av., calle, distrito" value={f.direccion} onChange={set('direccion')} /></Field></div>
        <div className="md:col-span-2"><Field label="Observaciones clínicas"><textarea className={textareaCls} rows="3" placeholder="Alergias o información relevante (opcional)" value={f.obs} onChange={set('obs')} /></Field></div>
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end md:col-span-2 md:mt-6 md:pt-6 [&>*]:w-full sm:[&>*]:w-auto">
          <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
          <button className={btnPrimary}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Clientes() {
  const { state } = useStore()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase()
    return state.clients.filter((c) => !t || c.nombre.toLowerCase().includes(t) || c.doc.includes(t))
  }, [state.clients, q])

  const exportar = () =>
    download('clientes.csv', toCSV([
      ['Cliente', 'Documento', 'Teléfono', 'Compras', 'Total comprado'],
      ...lista.map((c) => [c.nombre, `${c.tipoDoc} ${c.doc}`, c.telefono, c.compras, c.total.toFixed(2)]),
    ]), 'text/csv')

  return (
    <>
      <PageHead eyebrow="DIRECTORIO" title="Clientes" sub="Consulta el historial y los datos de tus clientes.">
        <button className={btnPrimary} onClick={() => setOpen(true)}><Plus size={14} /> Nuevo cliente</button>
      </PageHead>

      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center md:p-6">
          <div className="flex h-10 min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-4 text-muted focus-within:border-primary md:min-h-0">
            <Search size={15} aria-hidden="true" /><input className="min-h-[44px] min-w-0 flex-1 border-0 bg-transparent text-[13px] placeholder:text-placeholder md:min-h-0" placeholder="Buscar por nombre o documento…" aria-label="Buscar clientes" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className={btnGhost} onClick={exportar}><ClipboardList size={14} /> Exportar</button>
        </div>
        <div className="table-scroll">
          <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
            <thead><tr><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">CLIENTE</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">DOCUMENTO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">TELÉFONO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">HISTORIAL</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">TOTAL COMPRADO</th></tr></thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td className="border-b border-line-soft px-4 py-4 text-primary">{c.nombre}</td>
                  <td className="border-b border-line-soft px-4 py-4">{c.tipoDoc} {c.doc}</td>
                  <td className="border-b border-line-soft px-4 py-4">{c.telefono || '—'}</td>
                  <td className="border-b border-line-soft px-4 py-4">{c.compras} compras</td>
                  <td className="border-b border-line-soft px-4 py-4"><strong>{money(c.total)}</strong></td>
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan="5" className="p-8 text-center text-muted">No se encontraron clientes.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {open && <ClienteModal onClose={() => setOpen(false)} />}
    </>
  )
}
