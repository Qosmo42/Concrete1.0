// Extraction de points d'un graphe (image): calibrer deux repères sur chaque axe, puis cliquer
// sur la courbe. Coordonnées approximatives (précision de vos clics et de l'image).
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SavePanel, ToolHeader } from '../../components/workspace'
import { fmt, num, sendTo } from '../../lib/plot'

const STEPS = [
  ['x1', 'Cliquez sur une graduation connue de l’axe horizontal (repère X1).'],
  ['x2', 'Cliquez sur une 2ᵉ graduation de l’axe horizontal, loin de la 1ʳᵉ (repère X2).'],
  ['y1', 'Cliquez sur une graduation connue de l’axe vertical (repère Y1).'],
  ['y2', 'Cliquez sur une 2ᵉ graduation de l’axe vertical (repère Y2).'],
]

async function shrink(file, max = 1400) {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file) })
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return { src: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height }
}

export default function Digitizer() {
  const [img, setImg] = useState(null)
  const [cal, setCal] = useState({})           // pixel positions of the 4 reference ticks
  const [vals, setVals] = useState({ x1: '0', x2: '10', y1: '0', y2: '10' })
  const [log, setLog] = useState({ x: false, y: false })
  const [pts, setPts] = useState([])           // pixel points
  const [labels, setLabels] = useState({ x: 'x', y: 'y', name: 'Courbe extraite' })
  const [current, setCurrent] = useState(null)
  const [err, setErr] = useState(null)
  const svg = useRef(null)
  const navigate = useNavigate()
  const step = STEPS.find(([k]) => !cal[k])

  const onFile = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (!f.type.startsWith('image/')) { setErr('Choisissez une image (PNG, JPG, WEBP). Pour un PDF, faites d’abord une capture d’écran du graphe.'); return }
    setErr(null); setImg(await shrink(f)); setCal({}); setPts([]); setCurrent(null)
  }
  const local = (e) => {
    const pt = svg.current.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
    const p = pt.matrixTransform(svg.current.getScreenCTM().inverse())
    return [p.x, p.y]
  }
  const click = (e) => {
    const p = local(e)
    if (step) setCal({ ...cal, [step[0]]: p })
    else setPts([...pts, p])
  }
  // Axis mapping: each axis is calibrated on its own pair of ticks (works with slightly rotated scans
  // only approximately). Log axes map log10(value) linearly.
  const conv = (pixel, a, b, va, vb, isLog) => {
    const f = (v) => (isLog ? Math.log10(v) : v)
    const t = (pixel - a) / (b - a || 1)
    const v = f(va) + t * (f(vb) - f(va))
    return isLog ? 10 ** v : v
  }
  const ready = !step && [vals.x1, vals.x2, vals.y1, vals.y2].every((v) => Number.isFinite(num(v)))
  const data = ready ? pts.map(([px, py]) => [
    conv(px, cal.x1[0], cal.x2[0], num(vals.x1), num(vals.x2), log.x),
    conv(py, cal.y1[1], cal.y2[1], num(vals.y1), num(vals.y2), log.y),
  ]) : []
  const sorted = data.map((p, i) => [...p, i]).sort((a, b) => a[0] - b[0])

  const toPlotter = () => {
    sendTo({ to: 'plotter', spec: { title: labels.name, xLabel: labels.x, yLabel: labels.y, series: [{ name: labels.name, points: sorted.map(([x, y]) => [String(Number(x.toPrecision(4))), String(Number(y.toPrecision(4)))]) }] } })
    navigate('/app/atelier-scientifique/graphes')
  }
  const csv = () => {
    const text = `${labels.x};${labels.y}\n${sorted.map(([x, y]) => `${fmt(x, 4)};${fmt(y, 4)}`).join('\n')}`
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`﻿${text}`], { type: 'text/csv' })); a.download = 'points.csv'; a.click()
  }
  const r = img ? Math.max(4, img.w / 180) : 5

  return (
    <div className="tool-shell">
      <ToolHeader icon="crosshair" title="Extraction de points d’un graphe">
        Importez l’image d’un graphe (manuel, sujet de BAC, photo), étalonnez les axes, puis cliquez sur la courbe : les coordonnées s’affichent dans le tableau.
      </ToolHeader>
      <div className="split">
        <div className="stack">
          <div className="row">
            <label className="btn btn-sm btn-primary">Choisir une image<input type="file" accept="image/*" onChange={onFile} hidden /></label>
            {img && <button className="btn btn-sm" onClick={() => setCal({})}>Refaire l’étalonnage</button>}
            {img && <button className="btn btn-sm" onClick={() => setPts(pts.slice(0, -1))} disabled={!pts.length}>Retirer le dernier point</button>}
            {img && <button className="btn btn-sm btn-ghost" onClick={() => setPts([])} disabled={!pts.length}>Effacer les points</button>}
          </div>
          {err && <div className="alert alert-error">{err}</div>}
          {img ? (
            <>
              <div className={`alert ${step ? 'alert-info' : 'alert-ok'}`} role="status" aria-live="polite">{step ? step[1] : 'Étalonnage terminé : cliquez sur les points de la courbe.'}</div>
              <div className="canvas-wrap" style={{ background: '#fff' }}>
                <svg ref={svg} viewBox={`0 0 ${img.w} ${img.h}`} className="board" onClick={click} style={{ cursor: 'crosshair' }} role="img" aria-label="Image du graphe à numériser">
                  <image href={img.src} x="0" y="0" width={img.w} height={img.h} />
                  {Object.entries(cal).map(([k, [x, y]]) => (
                    <g key={k}>
                      <line x1={x - r * 2} x2={x + r * 2} y1={y} y2={y} stroke="#dc2626" strokeWidth={r / 3} />
                      <line x1={x} x2={x} y1={y - r * 2} y2={y + r * 2} stroke="#dc2626" strokeWidth={r / 3} />
                      <text x={x + r * 1.5} y={y - r * 1.5} fontSize={r * 3} fill="#dc2626" fontWeight="700">{k.toUpperCase()}</text>
                    </g>
                  ))}
                  {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} fill="#2563eb" stroke="#fff" strokeWidth={r / 3} />)}
                </svg>
              </div>
            </>
          ) : <div className="empty">Aucune image. Votre image reste dans votre navigateur ; elle n’est envoyée que si vous enregistrez.</div>}
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Valeurs des repères</h2>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {['x1', 'x2', 'y1', 'y2'].map((k) => (
                <label key={k} className="field">{k.toUpperCase()} {cal[k] ? '✓' : ''}<input className="input" inputMode="decimal" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></label>
              ))}
            </div>
            <div className="row">
              <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={log.x} onChange={(e) => setLog({ ...log, x: e.target.checked })} /> x logarithmique</label>
              <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={log.y} onChange={(e) => setLog({ ...log, y: e.target.checked })} /> y logarithmique</label>
            </div>
            <label className="field">Nom de la courbe<input className="input" value={labels.name} onChange={(e) => setLabels({ ...labels, name: e.target.value })} /></label>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <label className="field">Axe x (unité)<input className="input" value={labels.x} onChange={(e) => setLabels({ ...labels, x: e.target.value })} /></label>
              <label className="field">Axe y (unité)<input className="input" value={labels.y} onChange={(e) => setLabels({ ...labels, y: e.target.value })} /></label>
            </div>
          </section>
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Points extraits ({data.length})</h2>
            {data.length ? (
              <div style={{ maxHeight: 260, overflow: 'auto' }}>
                <table className="table"><thead><tr><th>#</th><th>{labels.x}</th><th>{labels.y}</th></tr></thead>
                  <tbody>{sorted.map(([x, y, i]) => <tr key={i}><td>{i + 1}</td><td>{fmt(x, 4)}</td><td>{fmt(y, 4)}</td></tr>)}</tbody></table>
              </div>
            ) : <p className="faint" style={{ margin: 0 }}>{ready ? 'Cliquez sur la courbe.' : 'Terminez l’étalonnage.'}</p>}
            <div className="row">
              <button className="btn btn-sm btn-primary" disabled={data.length < 2} onClick={toPlotter}>Tracer dans le traceur</button>
              <button className="btn btn-sm" disabled={!data.length} onClick={csv}>CSV</button>
            </div>
            <p className="faint" style={{ margin: 0 }}>Valeurs approximatives : leur précision dépend de l’image et de vos clics.</p>
          </section>
          <SavePanel kind="digitizer" defaultTitle={labels.name} current={current} setCurrent={setCurrent}
            getData={() => ({ img, cal, vals, log, pts, labels })}
            onOpen={(d) => { setImg(d.img); setCal(d.cal || {}); setVals(d.vals || vals); setLog(d.log || { x: false, y: false }); setPts(d.pts || []); setLabels(d.labels || labels) }} />
        </div>
      </div>
    </div>
  )
}
