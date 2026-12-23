import { useState } from 'react'
import './barchart.css'

/**
 * Single-series vertical bar chart (no legend needed: the title names the series).
 * Thin bars with rounded data-ends, recessive baseline, hover/focus tooltip, and a
 * visually hidden table for screen readers.
 */
export default function BarChart({ data, max, minSlots = 1, height = 140, format = (v) => v, label, color = 'var(--cyan)' }) {
  const [hover, setHover] = useState(null)
  const top = max ?? Math.max(1, ...data.map((d) => d.value))
  const w = 100 / Math.max(data.length, minSlots)
  return (
    <figure className="barchart" style={{ margin: 0 }}>
      <div className="barchart-plot" style={{ height }} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" width="100%" height={height} role="img" aria-label={label}>
          <line x1="0" x2="100" y1={height - 0.5} y2={height - 0.5} stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {data.map((d, i) => {
            const h = d.value ? Math.max(3, (d.value / top) * (height - 6)) : 0
            return (
              <g key={d.key}>
                <rect x={i * w} y="0" width={w} height={height} fill="transparent" onMouseEnter={() => setHover(i)} />
                {h > 0 && (
                  <rect x={i * w + w * 0.18} y={height - h} width={w * 0.64} height={h} rx="1.2" fill={color}
                    opacity={hover == null || hover === i ? 1 : 0.55} pointerEvents="none" />
                )}
              </g>
            )
          })}
        </svg>
        {hover != null && (
          <div className="barchart-tip" style={{ left: `${(hover + 0.5) * w}%` }} role="status">
            <strong>{format(data[hover].value)}</strong><span>{data[hover].label}</span>
          </div>
        )}
      </div>
      <div className="barchart-axis faint">
        <span>{data[0]?.axis ?? data[0]?.label}</span><span>{data[data.length - 1]?.axis ?? data[data.length - 1]?.label}</span>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>{data.map((d) => <tr key={d.key}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}
