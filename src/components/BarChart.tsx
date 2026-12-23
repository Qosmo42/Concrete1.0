import { useEffect, useRef, useState } from 'react'

export type Series = { key: string; label: string; color: string }
type Datum = { label: string; values: Record<string, number> }

/**
 * Gráfico de barras agrupadas (SVG), com tooltip ao passar o mouse
 * e tabela acessível escondida para leitores de tela.
 */
export function BarChart({
  data,
  series,
  format,
  height = 220,
}: {
  data: Datum[]
  series: Series[]
  format: (n: number) => string
  height?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const H = height
  const padL = 8
  const padB = 26
  const padT = 10
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => d.values[s.key] || 0)))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  const plotH = H - padB - padT
  const band = (W - padL) / Math.max(1, data.length)
  const gap = 2
  const barW = Math.min(28, (band * 0.6 - gap * (series.length - 1)) / series.length)
  const y = (v: number) => padT + plotH - (v / top) * plotH

  return (
    <div className="chart" ref={ref}>
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Gráfico de barras" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t === 0 ? '' : '2 4'} />
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + band * i + band / 2
          const groupW = series.length * barW + (series.length - 1) * gap
          return (
            <g key={d.label}>
              {hover === i && <rect x={padL + band * i + 2} y={padT} width={band - 4} height={plotH} fill="rgba(255,255,255,0.03)" rx={6} />}
              {series.map((s, j) => {
                const v = d.values[s.key] || 0
                const h = Math.max(0, y(0) - y(v))
                const x = cx - groupW / 2 + j * (barW + gap)
                const r = Math.min(4, barW / 2, h)
                return h > 0 ? (
                  <path
                    key={s.key}
                    d={`M${x},${y(0)} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + barW - r} Q${x + barW},${y(v)} ${x + barW},${y(v) + r} V${y(0)} Z`}
                    fill={s.color}
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                ) : null
              })}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-3)">
                {d.label}
              </text>
              <rect x={padL + band * i} y={0} width={band} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: `${((padL + band * hover + band / 2) / W) * 100}%`, top: `${(padT / H) * 100}%` }}>
          <b>{data[hover].label}</b>
          {series.map((s) => (
            <div key={s.key}>
              <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.color, marginRight: 6 }} />
              {s.label}: <b>{format(data[hover].values[s.key] || 0)}</b>
            </div>
          ))}
        </div>
      )}
      <table style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        <thead>
          <tr>
            <th>Período</th>
            {series.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <td>{d.label}</td>
              {series.map((s) => (
                <td key={s.key}>{format(d.values[s.key] || 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function niceTicks(max: number) {
  const raw = max / 4
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  return [0, step, step * 2, step * 3, step * 4]
}
