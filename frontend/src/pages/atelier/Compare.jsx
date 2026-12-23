// Comparaison de deux courbes: superposition, écart, rapport, variations, et phrases de
// description à partir des nombres (vocabulaire de l'analyse de documents).
import { useMemo, useRef, useState } from 'react'
import { downloadDataUrl, svgToPng, ToolHeader, useSciItems } from '../../components/workspace'
import { api } from '../../lib/api'
import { cleanPoints, fmt, interp, PlotSvg, SERIES_COLORS } from '../../lib/plot'
import { SeriesTable } from './GraphPlotter'

const START = {
  xLabel: 'Temps (min)', yLabel: 'Glycémie (g/L)',
  a: { name: 'Sujet témoin', points: [[0, 0.9], [30, 1.4], [60, 1.2], [90, 1.0], [120, 0.9], [150, 0.9]] },
  b: { name: 'Sujet diabétique', points: [[0, 1.3], [30, 2.1], [60, 2.5], [90, 2.4], [120, 2.2], [150, 2.0]] },
}

function stats(pts) {
  if (pts.length < 2) return null
  const [x0, y0] = pts[0]; const [x1, y1] = pts[pts.length - 1]
  const max = pts.reduce((m, p) => (p[1] > m[1] ? p : m)); const min = pts.reduce((m, p) => (p[1] < m[1] ? p : m))
  return { y0, y1, x0, x1, max, min, delta: y1 - y0, pct: y0 ? ((y1 - y0) / Math.abs(y0)) * 100 : NaN, rate: (y1 - y0) / (x1 - x0 || 1) }
}

function describe(name, s, xLabel, yLabel) {
  if (!s) return ''
  const trend = Math.abs(s.pct) < 3 ? 'reste pratiquement stable' : s.delta > 0 ? 'augmente' : 'diminue'
  const peak = s.max[0] !== s.x0 && s.max[0] !== s.x1 ? ` Elle atteint un maximum de ${fmt(s.max[1])} à x = ${fmt(s.max[0])}.` : ''
  return `${name} : ${yLabel} ${trend} de ${fmt(s.y0)} à ${fmt(s.y1)} entre x = ${fmt(s.x0)} et x = ${fmt(s.x1)} (${s.delta >= 0 ? '+' : ''}${fmt(s.delta)}, soit ${Number.isFinite(s.pct) ? `${s.pct >= 0 ? '+' : ''}${fmt(s.pct, 2)} %` : '—'}).${peak}`
}

export default function Compare() {
  const [d, setD] = useState(START)
  const plot = useRef(null)
  const { items: graphs, loggedIn } = useSciItems('graph')
  const A = useMemo(() => cleanPoints(d.a.points), [d.a.points])
  const B = useMemo(() => cleanPoints(d.b.points), [d.b.points])
  const xs = useMemo(() => {
    const lo = Math.max(A[0]?.[0] ?? Infinity, B[0]?.[0] ?? Infinity)
    const hi = Math.min(A[A.length - 1]?.[0] ?? -Infinity, B[B.length - 1]?.[0] ?? -Infinity)
    return [...new Set([...A, ...B].map((p) => p[0]))].filter((x) => x >= lo && x <= hi).sort((p, q) => p - q)
  }, [A, B])
  const rows = xs.map((x) => { const a = interp(A, x); const b = interp(B, x); return { x, a, b, diff: b - a, ratio: a ? b / a : NaN } })
  const sa = stats(A); const sb = stats(B)
  const maxGap = rows.length ? rows.reduce((m, r) => (Math.abs(r.diff) > Math.abs(m.diff) ? r : m)) : null
  const interpolated = xs.some((x) => !A.some((p) => p[0] === x) || !B.some((p) => p[0] === x))

  const load = async (id, which) => {
    const { item } = await api.get(`/api/sci-items/${id}`)
    const s = item.data.series?.[0]
    if (s) setD((cur) => ({ ...cur, xLabel: item.data.xLabel || cur.xLabel, yLabel: item.data.yLabel || cur.yLabel, [which]: { name: s.name, points: s.points } }))
  }
  const spec = { title: `Comparaison : ${d.a.name} / ${d.b.name}`, xLabel: d.xLabel, yLabel: d.yLabel, xMin: '', xMax: '', yMin: '', yMax: '', grid: true, legend: true, style: 'both', series: [d.a, d.b] }
  const diffSpec = { title: `Écart (${d.b.name} − ${d.a.name})`, xLabel: d.xLabel, yLabel: `Écart de ${d.yLabel}`, xMin: '', xMax: '', yMin: '', yMax: '', grid: true, legend: false, style: 'both', series: [{ name: 'Écart', color: '#6a4ce2', points: rows.map((r) => [r.x, r.diff]) }] }

  return (
    <div className="tool-shell">
      <ToolHeader icon="compare" title="Comparaison de courbes"
        actions={<button className="btn btn-sm" onClick={async () => downloadDataUrl(await svgToPng(plot.current), 'comparaison.png')}>Exporter PNG</button>}>
        Comparez deux séries de mesures (témoin / expérience) : écart à chaque instant, rapport, variations et description chiffrée.
      </ToolHeader>
      {d === START && <p className="faint" style={{ margin: 0 }}>Exemple chargé : valeurs illustratives d’un test de tolérance au glucose, à remplacer par vos données.</p>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', alignItems: 'start' }}>
        <div className="canvas-wrap"><PlotSvg ref={plot} spec={spec} height={420} /></div>
        <div className="canvas-wrap">{rows.length > 1 ? <PlotSvg spec={diffSpec} height={420} /> : <div className="empty" style={{ background: 'var(--bg)' }}>Les deux séries doivent avoir un intervalle de x commun.</div>}</div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
        {[['a', 0], ['b', 1]].map(([k, i]) => (
          <section key={k} className="card stack" style={{ gap: '0.5rem' }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <span style={{ width: 12, height: 12, borderRadius: 3, background: SERIES_COLORS[i], flex: 'none' }} />
              <input className="input" value={d[k].name} onChange={(e) => setD({ ...d, [k]: { ...d[k], name: e.target.value } })} aria-label={`Nom de la série ${i + 1}`} />
            </div>
            {loggedIn && graphs.length > 0 && (
              <select className="input" defaultValue="" onChange={(e) => e.target.value && load(e.target.value, k)} aria-label="Charger depuis un graphe enregistré">
                <option value="">Charger la 1ʳᵉ courbe d’un graphe enregistré…</option>
                {graphs.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
            )}
            <SeriesTable s={d[k]} onChange={(v) => setD({ ...d, [k]: v })} xLabel={d.xLabel} yLabel={d.yLabel} />
          </section>
        ))}
        <section className="card stack" style={{ gap: '0.6rem' }}>
          <label className="field">Axe horizontal<input className="input" value={d.xLabel} onChange={(e) => setD({ ...d, xLabel: e.target.value })} /></label>
          <label className="field">Axe vertical<input className="input" value={d.yLabel} onChange={(e) => setD({ ...d, yLabel: e.target.value })} /></label>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            {sa && <div className="kpi"><strong>{sa.delta >= 0 ? '+' : ''}{fmt(sa.delta)}</strong><span>variation de {d.a.name}</span></div>}
            {sb && <div className="kpi"><strong>{sb.delta >= 0 ? '+' : ''}{fmt(sb.delta)}</strong><span>variation de {d.b.name}</span></div>}
            {maxGap && <div className="kpi"><strong>{fmt(maxGap.diff)}</strong><span>écart maximal (x = {fmt(maxGap.x)})</span></div>}
            {sa && sb && <div className="kpi"><strong>{fmt(sb.rate)} / {fmt(sa.rate)}</strong><span>vitesses moyennes (unités/x)</span></div>}
          </div>
        </section>
      </div>
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h2 className="section-title" style={{ margin: 0 }}>Description chiffrée</h2>
        <p style={{ margin: 0 }}>{describe(d.a.name, sa, d.xLabel, d.yLabel)}</p>
        <p style={{ margin: 0 }}>{describe(d.b.name, sb, d.xLabel, d.yLabel)}</p>
        {maxGap && <p style={{ margin: 0 }}>L’écart entre les deux courbes est maximal à x = {fmt(maxGap.x)} : {d.b.name} {maxGap.diff >= 0 ? 'dépasse' : 'est inférieure à'} {d.a.name} de {fmt(Math.abs(maxGap.diff))}{Number.isFinite(maxGap.ratio) ? ` (rapport ${fmt(maxGap.ratio, 2)})` : ''}.</p>}
        <p className="faint" style={{ margin: 0 }}>Au BAC : décrivez (valeurs + unités), comparez, puis seulement interprétez avec vos connaissances. L’explication biologique reste à rédiger par vous.</p>
      </section>
      {rows.length > 0 && (
        <section className="card" style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>x</th><th>{d.a.name}</th><th>{d.b.name}</th><th>Écart (B − A)</th><th>Rapport B / A</th><th>Variation relative</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.x}><td>{fmt(r.x)}</td><td>{fmt(r.a)}</td><td>{fmt(r.b)}</td><td>{fmt(r.diff)}</td><td>{fmt(r.ratio, 2)}</td><td>{Number.isFinite(r.ratio) ? `${fmt((r.ratio - 1) * 100, 2)} %` : '—'}</td></tr>)}</tbody>
          </table>
          {interpolated && <p className="faint" style={{ margin: '0.5rem 0 0' }}>Valeurs intermédiaires estimées par interpolation linéaire quand une série n’a pas de mesure à ce x.</p>}
        </section>
      )}
    </div>
  )
}
