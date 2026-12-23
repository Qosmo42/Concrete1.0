// Scientific plot in plain SVG (no chart library): axes with units, "nice" ticks, optional grid,
// several series (line and/or markers), legend, hover readout. White "paper" surface so the
// exported PNG/PDF looks like a copy-book graph.
import { forwardRef, useMemo, useState } from 'react'

// Categorical hues in fixed order (validated: CVD-separated on white); each series also gets
// its own marker shape, so identity never relies on colour alone.
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const MARKERS = ['circle', 'square', 'triangle', 'diamond']

export const num = (v) => {
  if (typeof v === 'number') return v
  const n = parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) ? n : NaN
}
export const fmt = (v, d = 3) => {
  if (!Number.isFinite(v)) return '—'
  const r = Number(v.toPrecision(d + 1))
  return String(Math.abs(r) >= 1e5 || (Math.abs(r) < 1e-3 && r !== 0) ? r.toExponential(2) : r).replace('.', ',')
}

export function niceStep(span, target = 6) {
  if (!(span > 0)) return 1
  const raw = span / target
  const p = 10 ** Math.floor(Math.log10(raw))
  const f = raw / p
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p
}
export function niceRange(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1, 0.2]
  if (min === max) { min -= 1; max += 1 }
  const step = niceStep(max - min)
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step, step]
}

function Marker({ shape, x, y, color, r = 4.5 }) {
  const common = { fill: color, stroke: '#fff', strokeWidth: 1.5 }
  if (shape === 'square') return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx="1" {...common} />
  if (shape === 'triangle') return <path d={`M${x},${y - r * 1.2} L${x + r * 1.1},${y + r * 0.8} L${x - r * 1.1},${y + r * 0.8}Z`} {...common} />
  if (shape === 'diamond') return <path d={`M${x},${y - r * 1.2} L${x + r * 1.1},${y} L${x},${y + r * 1.2} L${x - r * 1.1},${y}Z`} {...common} />
  return <circle cx={x} cy={y} r={r} {...common} />
}

/**
 * spec: { title, xLabel, yLabel, xMin, xMax, yMin, yMax (auto when ''), grid, legend, style: 'line'|'points'|'both',
 *         series: [{ name, color, points: [[x,y],...], dashed }] }
 */
export const PlotSvg = forwardRef(function PlotSvg({ spec, width = 760, height = 470 }, ref) {
  const [hover, setHover] = useState(null)
  const series = useMemo(() => (spec.series || []).map((s, i) => ({
    ...s, color: s.color || SERIES_COLORS[i % SERIES_COLORS.length], shape: MARKERS[i % MARKERS.length],
    pts: (s.points || []).map(([x, y]) => [num(x), num(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).sort((a, b) => a[0] - b[0]),
  })), [spec.series])
  const all = series.flatMap((s) => s.pts)
  const pick = (v) => (v === '' || v == null || !Number.isFinite(num(v)) ? null : num(v))
  const dx = all.map((p) => p[0]); const dy = all.map((p) => p[1])
  const [nx0, nx1] = niceRange(dx.length ? Math.min(...dx) : 0, dx.length ? Math.max(...dx) : 10)
  const ymin = dy.length ? Math.min(...dy) : 0; const ymax = dy.length ? Math.max(...dy) : 10
  // Start the y axis at 0 when the data are positive and not far from it (avoids exaggerating changes).
  const [ny0, ny1] = niceRange(ymin >= 0 && ymin < (ymax - ymin) * 0.5 ? 0 : ymin, ymax)
  let x0 = pick(spec.xMin) ?? nx0; let x1 = pick(spec.xMax) ?? nx1
  let y0 = pick(spec.yMin) ?? ny0; let y1 = pick(spec.yMax) ?? ny1
  if (x1 <= x0) x1 = x0 + 1
  if (y1 <= y0) y1 = y0 + 1
  const xs = niceStep(x1 - x0, 8)
  const ys = niceStep(y1 - y0, 7)
  const m = { l: 70, r: 24, t: spec.title ? 46 : 22, b: 58 }
  const W = width
  const H = height
  const sx = (x) => m.l + ((x - x0) / (x1 - x0 || 1)) * (W - m.l - m.r)
  const sy = (y) => H - m.b - ((y - y0) / (y1 - y0 || 1)) * (H - m.t - m.b)
  const ticks = (a, b, s) => { const out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(Number(v.toPrecision(10))); return out.slice(0, 60) }
  const xt = ticks(x0, x1, xs)
  const yt = ticks(y0, y1, ys)
  const style = spec.style || 'both'

  const onMove = (e) => {
    const svg = e.currentTarget
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
    const p = pt.matrixTransform(svg.getScreenCTM().inverse())
    let best = null
    series.forEach((s) => s.pts.forEach(([x, y]) => {
      const d = Math.hypot(sx(x) - p.x, sy(y) - p.y)
      if (d < 28 && (!best || d < best.d)) best = { d, x, y, s }
    }))
    setHover(best)
  }

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="board" role="img" onMouseMove={onMove} onMouseLeave={() => setHover(null)}
      aria-label={`${spec.title || 'Graphique'} : ${spec.yLabel || 'y'} en fonction de ${spec.xLabel || 'x'}`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
      {spec.title && <text x={W / 2} y="28" textAnchor="middle" fontSize="17" fontWeight="700" fill="#0f172a">{spec.title}</text>}
      {spec.grid !== false && xt.map((v) => <line key={`gx${v}`} x1={sx(v)} x2={sx(v)} y1={m.t} y2={H - m.b} stroke="#e2e8f0" strokeWidth="1" />)}
      {spec.grid !== false && yt.map((v) => <line key={`gy${v}`} x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke="#e2e8f0" strokeWidth="1" />)}
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke="#334155" strokeWidth="1.4" />
      <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} stroke="#334155" strokeWidth="1.4" />
      <path d={`M${W - m.r},${H - m.b} l-8,-4 v8z`} fill="#334155" />
      <path d={`M${m.l},${m.t} l-4,8 h8z`} fill="#334155" />
      {xt.map((v) => <g key={`tx${v}`}><line x1={sx(v)} x2={sx(v)} y1={H - m.b} y2={H - m.b + 5} stroke="#334155" /><text x={sx(v)} y={H - m.b + 19} textAnchor="middle" fontSize="12" fill="#334155">{fmt(v, 4)}</text></g>)}
      {yt.map((v) => <g key={`ty${v}`}><line x1={m.l - 5} x2={m.l} y1={sy(v)} y2={sy(v)} stroke="#334155" /><text x={m.l - 9} y={sy(v) + 4} textAnchor="end" fontSize="12" fill="#334155">{fmt(v, 4)}</text></g>)}
      <text x={(m.l + W - m.r) / 2} y={H - 14} textAnchor="middle" fontSize="13.5" fontWeight="600" fill="#0f172a">{spec.xLabel || 'x'}</text>
      <text transform={`translate(18 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize="13.5" fontWeight="600" fill="#0f172a">{spec.yLabel || 'y'}</text>
      <g clipPath="url(#plot-area)">
        <defs><clipPath id="plot-area"><rect x={m.l} y={m.t - 8} width={W - m.l - m.r + 8} height={H - m.t - m.b + 8} /></clipPath></defs>
        {series.map((s) => (
          <g key={s.name}>
            {style !== 'points' && s.pts.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeDasharray={s.dashed ? '7 5' : undefined} points={s.pts.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')} />}
            {style !== 'line' && s.pts.map(([x, y], j) => <Marker key={j} shape={s.shape} x={sx(x)} y={sy(y)} color={s.color} />)}
          </g>
        ))}
      </g>
      {spec.legend !== false && series.length > 0 && (
        <g transform={`translate(${m.l + 14} ${m.t + 8})`}>
          <rect x="-8" y="-6" width={Math.min(260, 40 + Math.max(...series.map((s) => s.name.length)) * 7.2)} height={series.length * 20 + 8} rx="6" fill="#ffffff" fillOpacity="0.92" stroke="#cbd5e1" />
          {series.map((s, i) => (
            <g key={s.name} transform={`translate(0 ${i * 20 + 8})`}>
              <line x1="0" x2="22" y1="0" y2="0" stroke={s.color} strokeWidth="2.2" strokeDasharray={s.dashed ? '5 3' : undefined} />
              <Marker shape={s.shape} x={11} y={0} color={s.color} r={3.6} />
              <text x="30" y="4" fontSize="12" fill="#0f172a">{s.name}</text>
            </g>
          ))}
        </g>
      )}
      {hover && (
        <g pointerEvents="none">
          <line x1={sx(hover.x)} x2={sx(hover.x)} y1={m.t} y2={H - m.b} stroke="#94a3b8" strokeDasharray="3 3" />
          <circle cx={sx(hover.x)} cy={sy(hover.y)} r="7" fill="none" stroke={hover.s.color} strokeWidth="2" />
          <g transform={`translate(${Math.min(sx(hover.x) + 10, W - 190)} ${Math.max(sy(hover.y) - 44, m.t)})`}>
            <rect width="180" height="38" rx="6" fill="#0f172a" fillOpacity="0.92" />
            <text x="9" y="15" fontSize="11.5" fill="#fff" fontWeight="600">{hover.s.name}</text>
            <text x="9" y="30" fontSize="11.5" fill="#e2e8f0">x = {fmt(hover.x, 4)} ; y = {fmt(hover.y, 4)}</text>
          </g>
        </g>
      )}
    </svg>
  )
})

/** Linear interpolation of a sorted series at x (null outside its range). */
export function interp(pts, x) {
  if (!pts.length || x < pts[0][0] || x > pts[pts.length - 1][0]) return null
  for (let i = 1; i < pts.length; i += 1) {
    const [xa, ya] = pts[i - 1]; const [xb, yb] = pts[i]
    if (x <= xb) return xb === xa ? yb : ya + ((yb - ya) * (x - xa)) / (xb - xa)
  }
  return pts[pts.length - 1][1]
}
export const cleanPoints = (points) => (points || []).map(([x, y]) => [num(x), num(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).sort((a, b) => a[0] - b[0])

// Hand-off between tools (e.g. digitizer → plotter) within the same tab.
export const HANDOFF = 'svt.atelier.handoff'
export const sendTo = (payload) => sessionStorage.setItem(HANDOFF, JSON.stringify(payload))
export const takeHandoff = (kind) => {
  try {
    const d = JSON.parse(sessionStorage.getItem(HANDOFF) || 'null')
    if (d?.to === kind) { sessionStorage.removeItem(HANDOFF); return d }
  } catch { /* ignore */ }
  return null
}
