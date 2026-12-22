import { BarChart, Bar, XAxis, Tooltip, CartesianGrid, ResponsiveContainer, Cell } from 'recharts'
import { useStore } from '../store/StoreContext'
import { money } from '../utils/format'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export default function WeeklyChart() {
  const { state } = useStore()
  const weekly = Array.isArray(state.weekly) ? state.weekly : []
  const data = weekly.map((v, i) => ({ dia: DIAS[i], ventas: Number(v) || 0 }))

  return (
    <section className="panel-pad rounded-2xl border border-line bg-white shadow-card">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">Rendimiento semanal</h3>
          <small className="text-muted">Ventas de los últimos 7 días</small>
        </div>
        <span className="flex items-center gap-2 text-[10px] text-muted"><i aria-hidden="true" className="h-2 w-2 rounded-full bg-[#7ea6ff]" /> Ventas</span>
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <defs>
              <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a9c6ff" />
                <stop offset="100%" stopColor="#6f9bff" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#eef1f6" />
            <XAxis dataKey="dia" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#475569' }} />
            <Tooltip cursor={{ fill: 'rgba(37,99,255,.06)' }} formatter={(v) => [money(v), 'Ventas']} />
            <Bar dataKey="ventas" radius={[5, 5, 0, 0]} barSize={26}>
              {data.map((_, i) => <Cell key={i} fill="url(#barGrad)" />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
