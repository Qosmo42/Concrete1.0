import { useMemo, useState } from 'react'
import { Search, ChevronDown } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import PageHead from '../components/PageHead'

export default function Auditoria() {
  const { state } = useStore()
  const [q, setQ] = useState('')
  const [user, setUser] = useState('todos')

  const usuarios = [...new Set(state.audit.map((a) => a.usuario))]
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase()
    return state.audit.filter((a) => (user === 'todos' || a.usuario === user) && (!t || [a.accion, a.detalle, a.usuario].some((x) => x.toLowerCase().includes(t))))
  }, [state.audit, q, user])

  return (
    <>
      <PageHead eyebrow="SEGURIDAD" title="Auditoría" sub="Trazabilidad de acciones realizadas en el sistema." />
      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center md:p-6">
          <div className="flex h-10 min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-4 text-muted focus-within:border-primary md:min-h-0">
            <Search size={15} aria-hidden="true" /><input className="min-h-[44px] min-w-0 flex-1 border-0 bg-transparent text-[13px] placeholder:text-placeholder md:min-h-0" placeholder="Buscar actividad…" aria-label="Buscar actividad" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="relative w-full sm:w-auto">
            <select className="h-10 min-h-[44px] min-w-[44px] w-full appearance-none rounded-lg border border-line bg-white pr-8 pl-4 text-[13px] transition focus:border-primary sm:min-w-[130px] md:min-h-0" value={user} onChange={(e) => setUser(e.target.value)} aria-label="Filtrar por usuario">
              <option value="todos">Todos los usuarios</option>
              {usuarios.map((u) => <option key={u}>{u}</option>)}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted" />
          </div>
        </div>
        <div className="table-scroll">
          <table className="w-full border-collapse text-xs [&_tbody_tr:last-child_td]:border-b-0">
            <thead><tr><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">FECHA Y HORA</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">USUARIO</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">ACCIÓN</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">DETALLE</th><th className="whitespace-nowrap bg-[#f7f9fc] px-4 py-2 text-left text-[9px] font-bold tracking-[0.08em] text-muted">VALOR</th></tr></thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id}>
                  <td className="border-b border-line-soft px-4 py-4">{a.fecha}</td><td className="border-b border-line-soft px-4 py-4">{a.usuario}</td><td className="border-b border-line-soft px-4 py-4">{a.accion}</td>
                  <td className="border-b border-line-soft px-4 py-4 text-primary">{a.detalle}</td><td className="border-b border-line-soft px-4 py-4"><strong>{a.valor}</strong></td>
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan="5" className="p-8 text-center text-muted">Sin actividad para mostrar.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
