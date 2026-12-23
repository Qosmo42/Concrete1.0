import { useEffect, useMemo, useRef, useState } from 'react'
import { DIAGRAM_DEFS } from './diagrams'

const shuffle = (arr, seed) => {
  const a = [...arr]
  let s = seed
  for (let i = a.length - 1; i > 0; i -= 1) {
    s = (s * 9301 + 49297) % 233280
    const j = Math.floor((s / 233280) * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Drag-and-drop labelling with auto-correction. Works with a mouse (drag), and on touch
 *  screens or with the keyboard (pick a label, then pick a box). */
export default function Workshop({ id, title }) {
  const def = DIAGRAM_DEFS[id]
  const [placed, setPlaced] = useState({})          // targetId -> label
  const [picked, setPicked] = useState(null)
  const [checked, setChecked] = useState(false)
  const [seed, setSeed] = useState(7)
  const svgRef = useRef(null)
  useEffect(() => { setPlaced({}); setPicked(null); setChecked(false) }, [id])

  const labels = useMemo(() => shuffle(def.targets.map((t) => t.label), seed), [def, seed])
  const free = labels.filter((l) => !Object.values(placed).includes(l))
  const score = def.targets.filter((t) => placed[t.id] === t.label).length
  const Draw = def.draw

  const place = (targetId, label) => {
    if (!label) return
    setChecked(false)
    setPlaced((p) => {
      const next = Object.fromEntries(Object.entries(p).filter(([, l]) => l !== label))
      next[targetId] = label
      return next
    })
    setPicked(null)
  }
  const clickZone = (t) => {
    if (picked) place(t.id, picked)
    else if (placed[t.id]) { setChecked(false); setPlaced(({ [t.id]: _removed, ...rest }) => rest) }
  }
  const reset = () => { setPlaced({}); setChecked(false); setSeed((s) => s + 1) }
  const solve = () => { setPlaced(Object.fromEntries(def.targets.map((t) => [t.id, t.label]))); setChecked(true) }

  const exportPng = () => {
    const texts = def.targets.filter((t) => placed[t.id]).map((t) => {
      const w = placed[t.id].length * 6.4 + 14
      const x = Math.min(Math.max(t.zone[0], w / 2 + 4), 596 - w / 2)
      return `<rect x="${x - w / 2}" y="${t.zone[1] - 11}" width="${w}" height="22" rx="6" fill="#0f172a" stroke="#818cf8"/>` +
        `<text x="${x}" y="${t.zone[1] + 4}" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#f8fafc">${esc(placed[t.id])}</text>`
    }).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 430" width="1200" height="860">` +
      `<rect width="600" height="430" fill="#070b14"/>${svgRef.current.innerHTML}${texts}` +
      `<text x="10" y="420" font-family="sans-serif" font-size="11" fill="#94a3b8">${esc(title)} · Ilmova · schéma simplifié</text></svg>`
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 860
      canvas.getContext('2d').drawImage(img, 0, 0)
      canvas.toBlob((blob) => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `schema-${id}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      })
    }
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }

  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      <div className="workshop-stage">
        <svg ref={svgRef} viewBox="0 0 600 400" role="img" aria-label={`Schéma à légender : ${title}`}>
          <Draw />
          {def.targets.map((t) => (
            <g key={t.id}>
              <line x1={t.zone[0]} y1={t.zone[1]} x2={t.point[0]} y2={t.point[1]} stroke="#e2e8f0" strokeWidth="1.2" strokeDasharray="4 3" />
              <circle cx={t.point[0]} cy={t.point[1]} r="4" fill="#e2e8f0" />
            </g>
          ))}
        </svg>
        {def.targets.map((t, i) => {
          const state = checked && placed[t.id] ? (placed[t.id] === t.label ? 'ok' : 'ko') : ''
          return (
            <button key={t.id} type="button" className={`drop-zone ${placed[t.id] ? 'filled' : ''} ${state} ${picked ? 'armed' : ''}`}
              style={{ left: `${(t.zone[0] / 600) * 100}%`, top: `${(t.zone[1] / 400) * 100}%` }}
              aria-label={`Case ${i + 1}${placed[t.id] ? ` : ${placed[t.id]}` : ' : vide'}${state === 'ok' ? ', correct' : state === 'ko' ? ', incorrect' : ''}`}
              onClick={() => clickZone(t)} onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); place(t.id, e.dataTransfer.getData('text/plain')) }}>
              {placed[t.id] ? (
                <span draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', placed[t.id])}>{state === 'ok' ? '✓ ' : state === 'ko' ? '✗ ' : ''}{placed[t.id]}</span>
              ) : <span className="faint">{i + 1}</span>}
            </button>
          )
        })}
      </div>
      <div className="label-bank no-print" aria-label="Étiquettes à placer">
        {free.length ? free.map((l) => (
          <button key={l} type="button" draggable className={`chip ${picked === l ? 'active' : ''}`} aria-pressed={picked === l}
            onDragStart={(e) => e.dataTransfer.setData('text/plain', l)} onClick={() => setPicked(picked === l ? null : l)}>{l}</button>
        )) : <span className="faint">Toutes les étiquettes sont placées.</span>}
      </div>
      <p className="faint no-print" style={{ margin: 0, fontSize: '0.85rem' }}>Glissez chaque étiquette dans une case, ou touchez une étiquette puis une case. Touchez une case remplie pour la vider.</p>
      {checked && (
        <div className={`alert ${score === def.targets.length ? 'alert-ok' : 'alert-warn'}`} aria-live="polite">
          Score : {score} / {def.targets.length}{score === def.targets.length ? ' — bravo, schéma entièrement correct !' : ' — les cases marquées ✗ sont à revoir.'}
        </div>
      )}
      <div className="row no-print">
        <button className="btn btn-sm btn-primary" disabled={!Object.keys(placed).length} onClick={() => setChecked(true)}>Corriger</button>
        <button className="btn btn-sm" onClick={reset}>Recommencer</button>
        <button className="btn btn-sm btn-ghost" onClick={solve}>Afficher la solution</button>
        <button className="btn btn-sm" onClick={exportPng}>⬇ Image PNG</button>
        <button className="btn btn-sm" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
      </div>
    </div>
  )
}
