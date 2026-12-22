import { useState } from 'react'
import { story } from '@/catalog/bike'
import { analytics } from '@/lib/analytics'
import { preorders, SOLD_SAMPLE } from '@/lib/leads'
import { formatDate, formatMoney } from '@/lib/format'
import { GlassButton } from '@/ui/glass'
import { IconClose, IconDownload } from '@/ui/icons'

const names: Record<string, string> = {
  inicio: 'Inicio',
  ...Object.fromEntries(story.map((s) => [s.id, s.title])),
  gama: 'Gama',
  configurar: 'Configurador',
  ficha: 'Ficha técnica',
  reservar: 'Reserva',
}

/** Panel interno (#panel): reservas y tiempo de lectura por sección, guardados en este navegador. */
export default function Panel({ onClose }: { onClose: () => void }) {
  const [stats, setStats] = useState(analytics.read)
  const list = preorders.list()
  const rows = Object.keys(names).map((id) => ({ id, ...(stats[id] ?? { views: 0, ms: 0 }) }))
  const maxMs = Math.max(1, ...rows.map((r) => r.ms))

  const csv = () => {
    const head = 'id,fecha,nombre,celular,ciudad,talla,tipo,total'
    const body = list.map((p) => [p.id, p.createdAt, p.name, p.phone, p.city, p.size, p.kind, p.total].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    const url = URL.createObjectURL(new Blob([[head, ...body].join('\n')], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'reservas-aero08.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Panel interno" className="fixed inset-0 z-50 overflow-y-auto bg-ink/30 p-3 backdrop-blur-sm sm:p-8" data-lenis-prevent>
      <div className="glass glass-strong mx-auto max-w-4xl rounded-[32px] p-6 sm:p-8">
        <div className="relative z-[2]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="display text-4xl">Panel</h2>
              <p className="mt-1 text-sm text-ink/60">Datos guardados solo en este navegador.</p>
            </div>
            <GlassButton size="icon" aria-label="Cerrar panel" onClick={onClose}><IconClose /></GlassButton>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3">
            {[['Reservas aquí', list.length], ['Vendidas (muestra)', SOLD_SAMPLE], ['Valor reservado', formatMoney(list.reduce((t, p) => t + p.total, 0))]].map(([l, v]) => (
              <div key={l as string} className="rounded-2xl bg-ink/5 p-4">
                <p className="text-xs text-ink/60">{l}</p>
                <p className="display mt-1 text-2xl tabular-nums">{v}</p>
              </div>
            ))}
          </div>

          <h3 className="mt-8 font-bold">Tiempo de lectura por sección</h3>
          <ul className="mt-3 grid gap-2">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span>{names[r.id]}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-magenta" style={{ width: `${(r.ms / maxMs) * 100}%` }} /></span>
                <span className="tabular-nums text-ink/60">{Math.round(r.ms / 1000)} s, {r.views} vistas</span>
              </li>
            ))}
          </ul>
          <GlassButton size="sm" className="mt-3" onClick={() => { analytics.reset(); setStats({}) }}>Borrar analítica</GlassButton>

          <div className="mt-8 flex items-center justify-between gap-3">
            <h3 className="font-bold">Reservas</h3>
            <GlassButton size="sm" disabled={!list.length} onClick={csv}><IconDownload width={16} height={16} /> Descargar CSV</GlassButton>
          </div>
          {list.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs text-ink/60"><tr><th className="py-2">Código</th><th>Fecha</th><th>Nombre</th><th>Ciudad</th><th>Talla</th><th>Tipo</th><th className="text-right">Total</th></tr></thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id} className="border-t border-ink/10">
                      <td className="py-2 font-semibold tabular-nums">{p.id}</td><td>{formatDate(p.createdAt)}</td><td>{p.name}</td><td>{p.city}</td><td>{p.size}</td><td>{p.kind === 'prueba' ? 'Prueba' : 'Reserva'}</td><td className="text-right tabular-nums">{formatMoney(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink/60">Todavía no hay reservas. Haz una en la sección Reserva para verla aquí.</p>
          )}
        </div>
      </div>
    </div>
  )
}
