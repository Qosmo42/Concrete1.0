// Traceur de graphes scientifiques: tableau de données, plusieurs courbes, axes/unités/échelles,
// quadrillage, légende, export PNG / PDF, enregistrement.
import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, printImagesAsPdf, SavePanel, svgToPng, ToolHeader } from '../../components/workspace'
import { fmt, num, PlotSvg, SERIES_COLORS, takeHandoff } from '../../lib/plot'

export const EXAMPLE = {
  title: 'Consommation de O₂ par une suspension de levures',
  xLabel: 'Temps (min)', yLabel: '[O₂] (mg/L)', xMin: '', xMax: '', yMin: '', yMax: '', grid: true, legend: true, style: 'both',
  series: [
    { name: 'Avec glucose', points: [[0, 8.2], [2, 8.1], [4, 7.0], [6, 5.8], [8, 4.7], [10, 3.6]] },
    { name: 'Sans glucose (témoin)', points: [[0, 8.2], [2, 8.15], [4, 8.1], [6, 8.0], [8, 7.95], [10, 7.9]] },
  ],
}
const BLANK = { title: '', xLabel: 'x (unité)', yLabel: 'y (unité)', xMin: '', xMax: '', yMin: '', yMax: '', grid: true, legend: true, style: 'both', series: [{ name: 'Série 1', points: [['', ''], ['', ''], ['', '']] }] }

/** Editable x/y table for one series, with paste from a spreadsheet (two columns). */
export function SeriesTable({ s, onChange, xLabel = 'x', yLabel = 'y' }) {
  const setCell = (i, j, v) => onChange({ ...s, points: s.points.map((p, k) => (k === i ? (j ? [p[0], v] : [v, p[1]]) : p)) })
  const paste = (e) => {
    const t = e.clipboardData.getData('text')
    if (!t.includes('\n') && !t.includes('\t')) return
    e.preventDefault()
    const rows = t.trim().split(/\r?\n/).map((l) => l.trim().split(/[\t;]+|\s{2,}|\s(?=-?\d)/)).filter((r) => r.length >= 2)
    onChange({ ...s, points: rows.map((r) => [r[0].trim(), r[1].trim()]) })
  }
  return (
    <table className="data-table" onPaste={paste}>
      <thead><tr><th>{xLabel}</th><th>{yLabel}</th><th aria-label="Actions" /></tr></thead>
      <tbody>
        {s.points.map((p, i) => (
          <tr key={i}>
            <td><input inputMode="decimal" value={p[0]} onChange={(e) => setCell(i, 0, e.target.value)} aria-label={`x ligne ${i + 1}`} /></td>
            <td><input inputMode="decimal" value={p[1]} onChange={(e) => setCell(i, 1, e.target.value)} aria-label={`y ligne ${i + 1}`} /></td>
            <td style={{ width: 30 }}><button className="tbtn" onClick={() => onChange({ ...s, points: s.points.filter((_, k) => k !== i) })} aria-label={`Supprimer la ligne ${i + 1}`}>✕</button></td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr><td colSpan="3"><button className="tbtn" onClick={() => onChange({ ...s, points: [...s.points, ['', '']] })}>+ Ligne</button> <span className="faint">Astuce : collez deux colonnes depuis un tableur.</span></td></tr></tfoot>
    </table>
  )
}

export default function GraphPlotter() {
  const [spec, setSpec] = useState(() => {
    const h = takeHandoff('plotter')
    return h ? { ...BLANK, ...h.spec } : EXAMPLE
  })
  const [active, setActive] = useState(0)
  const [current, setCurrent] = useState(null)
  const svg = useRef(null)
  const set = (k) => (e) => setSpec({ ...spec, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setSeries = (i, s) => setSpec({ ...spec, series: spec.series.map((x, k) => (k === i ? s : x)) })
  useEffect(() => { if (active >= spec.series.length) setActive(0) }, [spec.series.length, active])
  const s = spec.series[active] || spec.series[0]
  const valid = spec.series.reduce((n, x) => n + x.points.filter(([a, b]) => Number.isFinite(num(a)) && Number.isFinite(num(b))).length, 0)

  const exportPng = async () => downloadDataUrl(await svgToPng(svg.current), `${spec.title || 'graphique'}.png`)
  const exportPdf = async () => printImagesAsPdf(spec.title || 'Graphique', [await svgToPng(svg.current)])

  return (
    <div className="tool-shell">
      <ToolHeader icon="plot" title="Traceur de graphes"
        actions={<><button className="btn btn-sm" onClick={() => { setSpec(BLANK); setCurrent(null) }}>Nouveau</button><button className="btn btn-sm" onClick={exportPng} disabled={!valid}>Exporter PNG</button><button className="btn btn-sm" onClick={exportPdf} disabled={!valid}>PDF / imprimer</button></>}>
        Saisissez vos mesures, réglez les axes et les unités : le graphe se met à jour. Survolez un point pour lire ses coordonnées.
      </ToolHeader>
      <div className="split">
        <div className="stack">
          <div className="canvas-wrap"><PlotSvg ref={svg} spec={spec} /></div>
          {spec.series === EXAMPLE.series && <p className="faint" style={{ margin: 0 }}>Exemple chargé : valeurs illustratives (allure du cours), à remplacer par vos mesures.</p>}
          {!valid && <div className="alert alert-info">Saisissez au moins un point (x et y) pour tracer la courbe.</div>}
          <section className="card stack" style={{ gap: '0.7rem' }}>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.7rem' }}>
              <label className="field">Titre<input className="input" value={spec.title} onChange={set('title')} /></label>
              <label className="field">Axe horizontal (grandeur et unité)<input className="input" value={spec.xLabel} onChange={set('xLabel')} /></label>
              <label className="field">Axe vertical (grandeur et unité)<input className="input" value={spec.yLabel} onChange={set('yLabel')} /></label>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.7rem' }}>
              {[['xMin', 'x min'], ['xMax', 'x max'], ['yMin', 'y min'], ['yMax', 'y max']].map(([k, l]) => (
                <label key={k} className="field">{l}<input className="input" inputMode="decimal" placeholder="auto" value={spec[k]} onChange={set(k)} /></label>
              ))}
              <label className="field">Tracé
                <select className="input" value={spec.style} onChange={set('style')}>
                  <option value="both">Points reliés</option><option value="points">Points seuls</option><option value="line">Courbe seule</option>
                </select>
              </label>
            </div>
            <div className="row">
              <label className="row faint" style={{ gap: '0.35rem' }}><input type="checkbox" checked={spec.grid} onChange={set('grid')} /> Quadrillage</label>
              <label className="row faint" style={{ gap: '0.35rem' }}><input type="checkbox" checked={spec.legend} onChange={set('legend')} /> Légende</label>
            </div>
          </section>
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <div className="chip-row" role="tablist" aria-label="Séries">
              {spec.series.map((x, i) => (
                <button key={i} role="tab" aria-selected={i === active} className={`chip ${i === active ? 'active' : ''}`} onClick={() => setActive(i)}>
                  <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: SERIES_COLORS[i % SERIES_COLORS.length], marginInlineEnd: 6 }} />{x.name || `Série ${i + 1}`}
                </button>
              ))}
              {spec.series.length < 8 && <button className="chip" onClick={() => { setSpec({ ...spec, series: [...spec.series, { name: `Série ${spec.series.length + 1}`, points: [['', ''], ['', '']] }] }); setActive(spec.series.length) }}>+ Courbe</button>}
            </div>
            {s && (
              <>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input className="input" value={s.name} onChange={(e) => setSeries(active, { ...s, name: e.target.value })} aria-label="Nom de la série" />
                  <label className="row faint" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}><input type="checkbox" checked={!!s.dashed} onChange={(e) => setSeries(active, { ...s, dashed: e.target.checked })} /> pointillés</label>
                  {spec.series.length > 1 && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setSpec({ ...spec, series: spec.series.filter((_, k) => k !== active) })} aria-label="Supprimer la série">✕</button>}
                </div>
                <SeriesTable s={s} onChange={(v) => setSeries(active, v)} xLabel={spec.xLabel} yLabel={spec.yLabel} />
                {(() => {
                  const pts = s.points.map(([a, b]) => [num(a), num(b)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
                  if (pts.length < 2) return null
                  const ys = pts.map((p) => p[1])
                  return <p className="faint" style={{ margin: 0 }}>min {fmt(Math.min(...ys))} · max {fmt(Math.max(...ys))} · {pts.length} points</p>
                })()}
              </>
            )}
          </section>
          <SavePanel kind="graph" defaultTitle={spec.title || 'Mon graphique'} current={current} setCurrent={setCurrent}
            getData={() => spec} onOpen={(data) => { setSpec({ ...BLANK, ...data }); setActive(0) }} />
        </div>
      </div>
    </div>
  )
}
