// Atelier de coupe géologique: empiler des couches, appliquer des événements (basculement, plis,
// failles normales/inverses, chevauchement, discordance, intrusion granitique), puis lire la
// chronologie relative. Modèle géométrique simplifié (déplacements verticaux), à but pédagogique.
import { useMemo, useRef, useState } from 'react'
import { downloadDataUrl, printImagesAsPdf, SavePanel, svgToPng, ToolHeader } from '../../components/workspace'
import { num } from '../../lib/plot'

const W = 1000
const D = 480                 // section depth shown (px)
const SKY = 150
const XS = Array.from({ length: 251 }, (_, i) => i * 4)

const LITHO = {
  calcaire: ['Calcaire', '#bfdbfe'],
  gres: ['Grès', '#fde68a'],
  argile: ['Argile', '#d9f99d'],
  marne: ['Marne', '#e9d5ff'],
  conglomerat: ['Conglomérat', '#fecaca'],
  schiste: ['Schiste', '#cbd5e1'],
}

function Patterns() {
  return (
    <defs>
      <pattern id="p-calcaire" width="40" height="20" patternUnits="userSpaceOnUse"><rect width="40" height="20" fill="#bfdbfe" /><path d="M0 0H40M0 10H40M10 0V10M30 10V20" stroke="#1e3a8a" strokeWidth="0.8" /></pattern>
      <pattern id="p-gres" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="#fde68a" /><circle cx="3" cy="4" r="1.1" fill="#92400e" /><circle cx="10" cy="10" r="1.1" fill="#92400e" /></pattern>
      <pattern id="p-argile" width="24" height="10" patternUnits="userSpaceOnUse"><rect width="24" height="10" fill="#d9f99d" /><path d="M2 5H12" stroke="#3f6212" strokeWidth="1" /></pattern>
      <pattern id="p-marne" width="24" height="12" patternUnits="userSpaceOnUse"><rect width="24" height="12" fill="#e9d5ff" /><path d="M0 6H24M6 0V6M18 6V12" stroke="#6b21a8" strokeWidth="0.7" strokeDasharray="3 2" /></pattern>
      <pattern id="p-conglomerat" width="26" height="22" patternUnits="userSpaceOnUse"><rect width="26" height="22" fill="#fecaca" /><circle cx="7" cy="7" r="4" fill="none" stroke="#7f1d1d" /><circle cx="19" cy="16" r="3" fill="none" stroke="#7f1d1d" /></pattern>
      <pattern id="p-schiste" width="20" height="12" patternUnits="userSpaceOnUse"><rect width="20" height="12" fill="#cbd5e1" /><path d="M0 4 Q5 1 10 4 T20 4M0 10 Q5 7 10 10 T20 10" fill="none" stroke="#334155" strokeWidth="0.8" /></pattern>
      <pattern id="p-granite" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#fda4af" /><path d="M4 2V8M1 5H7M13 10V16M10 13H16" stroke="#881337" strokeWidth="1.2" /></pattern>
      <pattern id="p-aureole" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#000" fillOpacity="0" /><circle cx="4" cy="4" r="1" fill="#4c0519" /></pattern>
    </defs>
  )
}

// point transform of one event: returns new y for (x, y)
function makeTransform(ev) {
  if (ev.type === 'tilt') { const t = Math.tan((num(ev.angle) * Math.PI) / 180); return (x, y) => y + t * (x - W / 2) }
  if (ev.type === 'fold') {
    const A = num(ev.amp); const L = Math.max(80, num(ev.wavelength)); const s = ev.kind === 'synclinal' ? 1 : -1; const c = num(ev.center ?? 500)
    return (x, y) => y + s * A * Math.cos((2 * Math.PI * (x - c)) / L)
  }
  if (ev.type === 'fault') {
    const x0 = num(ev.x); const t = Math.tan((Math.max(10, Math.min(89, num(ev.dip))) * Math.PI) / 180); const dir = ev.toward === 'ouest' ? -1 : 1
    const sign = ev.fkind === 'normale' ? 1 : -1; const thr = num(ev.throw)
    return (x, y) => ((dir * (x - x0)) > (y / t) ? y + sign * thr : y)
  }
  return (x, y) => y
}
const faultPoints = (ev) => {
  const t = Math.tan((Math.max(10, Math.min(89, num(ev.dip))) * Math.PI) / 180); const dir = ev.toward === 'ouest' ? -1 : 1
  return Array.from({ length: 40 }, (_, i) => { const y = -SKY + i * ((D + SKY + 40) / 39); return [num(ev.x) + dir * (y / t), y] })
}
const plutonPoints = (ev) => {
  const cx = num(ev.x); const w = num(ev.width) / 2; const top = num(ev.top)
  const pts = Array.from({ length: 41 }, (_, i) => { const a = Math.PI - (i * Math.PI) / 40; return [cx + w * Math.cos(a), top + (D + 60 - top) * (1 - Math.sin(a))] })
  return [[cx - w, D + 200], ...pts, [cx + w, D + 200]]
}

function build(layers, events) {
  // generation 0: initial stack (top-first in the UI, deposited bottom-first)
  const gens = []
  const stack = (list, base) => {
    let y = base
    const out = []
    for (const L of list) { out.push({ ...L, top: XS.map(() => y - num(L.thickness)), bottom: XS.map(() => y) }); y -= num(L.thickness) }
    return out
  }
  const total = layers.reduce((s, l) => s + num(l.thickness), 0)
  const g0 = stack([...layers].reverse(), total).map((L, i) => (i === 0 ? { ...L, bottom: XS.map(() => D + 600) } : L))
  // shift so the top of the youngest layer is at the surface (y = 0)
  gens.push({ layers: g0, clips: [] })
  const faults = []; const plutons = []
  events.forEach((ev, idx) => {
    if (ev.type === 'discordance') {
      const news = ev.layers || []
      const E = news.reduce((s, l) => s + num(l.thickness), 0)
      const line = XS.map(() => E)
      gens.forEach((g) => g.clips.push(line))   // every older generation is cut by this erosion surface
      const st = stack([...news].reverse(), E)
      gens.push({ layers: st, clips: [], from: idx })
      return
    }
    if (ev.type === 'intrusion') { plutons.push({ ev, idx, gen: gens.length - 1, pts: plutonPoints(ev) }); return }
    const f = makeTransform(ev)
    const tr = (arr) => arr.map((y, i) => f(XS[i], y))
    gens.forEach((g) => {
      g.layers = g.layers.map((L) => ({ ...L, top: tr(L.top), bottom: tr(L.bottom) }))
      g.clips = g.clips.map(tr)
    })
    faults.forEach((F) => { F.pts = F.pts.map(([x, y]) => [x, f(x, y)]) })
    plutons.forEach((P) => { P.pts = P.pts.map(([x, y]) => [x, f(x, y)]) })
    if (ev.type === 'fault') faults.push({ ev, idx, pts: faultPoints(ev) })
  })
  return { gens, faults, plutons }
}

const poly = (top, bottom) => `${XS.map((x, i) => `${x},${top[i]}`).join(' ')} ${[...XS].reverse().map((x, i) => `${x},${bottom[XS.length - 1 - i]}`).join(' ')}`
const below = (line) => `${XS.map((x, i) => `${x},${line[i]}`).join(' ')} ${W},${D + 800} 0,${D + 800}`

function chronology(layers, events, flatten) {
  const out = []
  const names = [...layers].reverse().map((l) => l.name)
  out.push(['Dépôt des couches, de la plus ancienne à la plus récente : ' + names.join(' → ') + '.', 'Principe de superposition : une couche est plus récente que celle qu’elle recouvre.'])
  let f = 0
  events.forEach((ev) => {
    if (ev.type === 'tilt') out.push([`Basculement de l’ensemble (pendage ≈ ${ev.angle}°).`, 'Les couches se déposent horizontalement : leur inclinaison est postérieure au dépôt.'])
    if (ev.type === 'fold') out.push([`Plissement en ${ev.kind} : déformation souple due à une compression.`, 'Le pli affecte toutes les couches déjà déposées : il leur est postérieur.'])
    if (ev.type === 'fault') {
      f += 1
      const chev = ev.fkind === 'inverse' && num(ev.dip) <= 35
      out.push([ev.fkind === 'normale' ? `Faille normale F${f} : déformation cassante en extension (distension), le compartiment soulevé… est le mur.` : `${chev ? 'Chevauchement' : 'Faille inverse'} F${f} : déformation cassante en compression (raccourcissement).`, 'Principe de recoupement : la faille est plus récente que les couches qu’elle recoupe.'])
    }
    if (ev.type === 'discordance') out.push([`Émersion et érosion, puis dépôt discordant de : ${[...(ev.layers || [])].reverse().map((l) => l.name).join(' → ')}.`, 'Discordance : la surface d’érosion sépare deux ensembles ; les couches au-dessus sont postérieures aux déformations qui affectent seulement celles du dessous.'])
    if (ev.type === 'intrusion') out.push(['Intrusion du massif granitique et métamorphisme de contact (auréole) dans les roches encaissantes.', 'Le granite est postérieur aux couches qu’il recoupe et qu’il a métamorphisées.'])
  })
  if (flatten) out.push(['Érosion récente jusqu’à la surface topographique actuelle.', 'L’érosion tronque les structures (plis, failles) à la surface.'])
  return out.map(([a, b]) => [a.replace(', le compartiment soulevé… est le mur', ' : le toit s’abaisse par rapport au mur'), b])
}

const PRESETS = {
  collision: {
    label: 'Chaîne de collision : plis et chevauchement',
    layers: [{ name: 'C5 Marne', litho: 'marne', thickness: 50 }, { name: 'C4 Calcaire', litho: 'calcaire', thickness: 70 }, { name: 'C3 Argile', litho: 'argile', thickness: 50 }, { name: 'C2 Grès', litho: 'gres', thickness: 70 }, { name: 'C1 Schiste', litho: 'schiste', thickness: 80 }],
    events: [{ type: 'fold', kind: 'anticlinal', amp: 70, wavelength: 420, center: 330 }, { type: 'fault', fkind: 'inverse', x: 520, dip: 30, toward: 'ouest', throw: 90 }],
    flatten: true,
  },
  extension: {
    label: 'Extension : failles normales (horst et graben)',
    layers: [{ name: 'C4 Calcaire', litho: 'calcaire', thickness: 60 }, { name: 'C3 Marne', litho: 'marne', thickness: 60 }, { name: 'C2 Grès', litho: 'gres', thickness: 80 }, { name: 'C1 Schiste', litho: 'schiste', thickness: 90 }],
    events: [{ type: 'fault', fkind: 'normale', x: 330, dip: 60, toward: 'est', throw: 70 }, { type: 'fault', fkind: 'normale', x: 680, dip: 60, toward: 'ouest', throw: 70 }],
    flatten: true,
  },
  discordance: {
    label: 'Discordance angulaire',
    layers: [{ name: 'C3 Grès', litho: 'gres', thickness: 70 }, { name: 'C2 Argile', litho: 'argile', thickness: 70 }, { name: 'C1 Schiste', litho: 'schiste', thickness: 90 }],
    events: [{ type: 'fold', kind: 'synclinal', amp: 80, wavelength: 520, center: 500 }, { type: 'discordance', layers: [{ name: 'C5 Calcaire', litho: 'calcaire', thickness: 50 }, { name: 'C4 Conglomérat', litho: 'conglomerat', thickness: 40 }] }],
    flatten: true,
  },
  granite: {
    label: 'Granite intrusif et auréole de contact',
    layers: [{ name: 'C3 Calcaire', litho: 'calcaire', thickness: 80 }, { name: 'C2 Argile', litho: 'argile', thickness: 80 }, { name: 'C1 Schiste', litho: 'schiste', thickness: 90 }],
    events: [{ type: 'tilt', angle: 8 }, { type: 'intrusion', x: 560, width: 300, top: 120 }],
    flatten: true,
  },
}
const NEW_EVENT = {
  tilt: { type: 'tilt', angle: 10 },
  fold: { type: 'fold', kind: 'anticlinal', amp: 60, wavelength: 400, center: 500 },
  fault: { type: 'fault', fkind: 'normale', x: 500, dip: 60, toward: 'est', throw: 60 },
  discordance: { type: 'discordance', layers: [{ name: 'Nouvelle couche', litho: 'calcaire', thickness: 50 }] },
  intrusion: { type: 'intrusion', x: 500, width: 260, top: 140 },
}
const EV_LABEL = { tilt: 'Basculement', fold: 'Pli', fault: 'Faille', discordance: 'Érosion + discordance', intrusion: 'Intrusion granitique' }

function LayerRows({ list, onChange }) {
  const set = (i, patch) => onChange(list.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  return (
    <div className="stack" style={{ gap: '0.35rem' }}>
      {list.map((l, i) => (
        <div key={i} className="row" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}>
          <span style={{ width: 16, height: 16, borderRadius: 4, background: LITHO[l.litho]?.[1], flex: 'none', border: '1px solid #475569' }} />
          <input className="input" style={{ padding: '0.3rem 0.5rem' }} value={l.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Nom de la couche" />
          <select className="input" style={{ padding: '0.3rem', width: 120 }} value={l.litho} onChange={(e) => set(i, { litho: e.target.value })} aria-label="Roche">{Object.entries(LITHO).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>
          <input className="input" style={{ padding: '0.3rem', width: 64 }} inputMode="numeric" value={l.thickness} onChange={(e) => set(i, { thickness: e.target.value })} aria-label="Épaisseur" title="Épaisseur" />
          <button className="tbtn" onClick={() => onChange(list.filter((_, k) => k !== i))} disabled={list.length < 2} aria-label="Retirer">✕</button>
        </div>
      ))}
      <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => onChange([{ name: `C${list.length + 1}`, litho: 'calcaire', thickness: 50 }, ...list])}>+ Couche au sommet</button>
    </div>
  )
}

function EventEditor({ ev, onChange }) {
  const f = (k, label, min, max, step = 1) => (
    <label className="field" style={{ minWidth: 120 }}>{label} : {ev[k]}
      <input type="range" min={min} max={max} step={step} value={ev[k]} onChange={(e) => onChange({ ...ev, [k]: Number(e.target.value) })} />
    </label>
  )
  if (ev.type === 'tilt') return <div className="row">{f('angle', 'Pendage (°)', -30, 30)}</div>
  if (ev.type === 'fold') return (
    <div className="row">
      <select className="input" style={{ width: 140 }} value={ev.kind} onChange={(e) => onChange({ ...ev, kind: e.target.value })}><option value="anticlinal">Anticlinal</option><option value="synclinal">Synclinal</option></select>
      {f('amp', 'Amplitude', 10, 140)}{f('wavelength', 'Longueur d’onde', 150, 1000, 10)}{f('center', 'Position', 0, 1000, 10)}
    </div>
  )
  if (ev.type === 'fault') return (
    <div className="row">
      <select className="input" style={{ width: 130 }} value={ev.fkind} onChange={(e) => onChange({ ...ev, fkind: e.target.value })}><option value="normale">Normale</option><option value="inverse">Inverse</option></select>
      <select className="input" style={{ width: 150 }} value={ev.toward} onChange={(e) => onChange({ ...ev, toward: e.target.value })}><option value="est">plonge vers l’est</option><option value="ouest">plonge vers l’ouest</option></select>
      {f('x', 'Position', 50, 950, 10)}{f('dip', 'Pendage (°)', 15, 85)}{f('throw', 'Rejet', 10, 160)}
    </div>
  )
  if (ev.type === 'intrusion') return <div className="row">{f('x', 'Position', 100, 900, 10)}{f('width', 'Largeur', 100, 500, 10)}{f('top', 'Toit (profondeur)', 20, 380, 5)}</div>
  if (ev.type === 'discordance') return <LayerRows list={ev.layers} onChange={(layers) => onChange({ ...ev, layers })} />
  return null
}

export default function CrossSection() {
  const [model, setModel] = useState(() => ({ layers: PRESETS.collision.layers, events: PRESETS.collision.events, flatten: true }))
  const [exercise, setExercise] = useState(false)
  const [current, setCurrent] = useState(null)
  const svg = useRef(null)
  const { gens, faults, plutons } = useMemo(() => build(model.layers, model.events), [model])
  const chrono = chronology(model.layers, model.events, model.flatten)
  const setEv = (i, ev) => setModel({ ...model, events: model.events.map((e, k) => (k === i ? ev : e)) })
  const moveEv = (i, d) => { const ev = [...model.events]; const j = i + d; if (j < 0 || j >= ev.length) return; [ev[i], ev[j]] = [ev[j], ev[i]]; setModel({ ...model, events: ev }) }

  // Render, oldest generation first; plutons drawn just after the generation they intrude.
  const clipId = (g, k) => `clip-${g}-${k}`
  const legend = [...new Set([...model.layers, ...model.events.flatMap((e) => e.layers || [])].map((l) => l.litho))]

  return (
    <div className="tool-shell">
      <ToolHeader icon="mountain" title="Coupe géologique"
        actions={<><button className="btn btn-sm" onClick={async () => downloadDataUrl(await svgToPng(svg.current), 'coupe-geologique.png')}>PNG</button><button className="btn btn-sm" onClick={async () => printImagesAsPdf('Coupe géologique', [await svgToPng(svg.current)], `<ol>${chrono.map(([a]) => `<li>${a}</li>`).join('')}</ol>`)}>PDF</button></>}>
        Construisez une coupe : couches, puis événements dans l’ordre (plis, failles, discordance, intrusion). La chronologie relative est déduite des principes de stratigraphie.
      </ToolHeader>
      <div className="chip-row">{Object.entries(PRESETS).map(([k, p]) => <button key={k} className="chip" onClick={() => { setModel({ layers: p.layers, events: p.events, flatten: p.flatten }); setCurrent(null) }}>{p.label}</button>)}</div>
      <div className="split">
        <div className="stack">
          <div className="canvas-wrap">
            <svg ref={svg} viewBox={`0 ${-SKY} ${W} ${D + SKY + 70}`} className="board" role="img" aria-label="Coupe géologique construite" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
              <Patterns />
              <rect x="0" y={-SKY} width={W} height={SKY + D + 70} fill="#ffffff" />
              <rect x="0" y={-SKY} width={W} height={SKY} fill="#e0f2fe" />
              <defs>
                <clipPath id="frame"><rect x="0" y={model.flatten ? 0 : -SKY} width={W} height={D + (model.flatten ? 0 : SKY)} /></clipPath>
                {gens.map((g, gi) => g.clips.map((line, k) => <clipPath key={clipId(gi, k)} id={clipId(gi, k)}><polygon points={below(line)} /></clipPath>))}
              </defs>
              <g clipPath="url(#frame)">
                {gens.map((g, gi) => {
                  let content = (
                    <g>
                      {g.layers.map((L, i) => <polygon key={i} points={poly(L.top, L.bottom)} fill={`url(#p-${L.litho})`} stroke="#1f2937" strokeWidth="1.2" />)}
                      {plutons.filter((P) => P.gen === gi).map((P, i) => (
                        <g key={`p${i}`}>
                          <polygon points={P.pts.map((p) => p.join(',')).join(' ')} fill="url(#p-aureole)" stroke="#9f1239" strokeOpacity="0.35" strokeWidth="56" strokeLinejoin="round" />
                          <polygon points={P.pts.map((p) => p.join(',')).join(' ')} fill="url(#p-granite)" stroke="#881337" strokeWidth="2" />
                        </g>
                      ))}
                    </g>
                  )
                  g.clips.forEach((_, k) => { content = <g clipPath={`url(#${clipId(gi, k)})`}>{content}</g> })
                  return <g key={gi}>{content}</g>
                })}
                {faults.map((F, i) => (
                  <g key={i}>
                    <polyline points={F.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#dc2626" strokeWidth="3.5" />
                  </g>
                ))}
              </g>
              {faults.map((F, i) => {
                const p = F.pts.find(([, y]) => y > (model.flatten ? 30 : -SKY + 30)) || F.pts[3]
                return <text key={i} x={p[0] + 8} y={p[1] + 4} fontSize="16" fontWeight="700" fill="#dc2626">F{i + 1}</text>
              })}
              <line x1="0" x2={W} y1="0" y2="0" stroke="#0f172a" strokeWidth={model.flatten ? 2.5 : 0} />
              <rect x="0" y={model.flatten ? 0 : -SKY} width={W} height={D + (model.flatten ? 0 : SKY)} fill="none" stroke="#0f172a" strokeWidth="2" />
              <text x="10" y="-12" fontSize="18" fontWeight="700" fill="#0f172a">W</text>
              <text x={W - 26} y="-12" fontSize="18" fontWeight="700" fill="#0f172a">E</text>
              <g transform={`translate(10 ${D + 16})`}>
                {[...legend.map((k) => [`p-${k}`, LITHO[k]?.[0]]), ...(plutons.length ? [['p-granite', 'Granite'], ['p-aureole', 'Auréole de contact']] : []), ...(faults.length ? [['fault', 'Faille']] : [])].map(([id, n], i) => (
                  <g key={id} transform={`translate(${i * 140} 0)`}>
                    {id === 'fault' ? <line x1="0" x2="26" y1="10" y2="10" stroke="#dc2626" strokeWidth="3.5" /> : <rect width="26" height="18" fill={`url(#${id})`} stroke="#334155" />}
                    <text x="32" y="14" fontSize="13" fill="#0f172a">{n}</text>
                  </g>
                ))}
              </g>
            </svg>
          </div>
          <p className="faint" style={{ margin: 0 }}>Modèle simplifié : les déplacements sont verticaux et les épaisseurs ne sont pas à l’échelle. Il sert à raisonner sur la géométrie et la chronologie, pas à mesurer.</p>
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 className="section-title" style={{ margin: 0 }}>Chronologie relative</h2>
              <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={exercise} onChange={(e) => setExercise(e.target.checked)} /> Mode exercice (masquer)</label>
            </div>
            {exercise ? <p className="muted" style={{ margin: 0 }}>Rédigez la chronologie des événements sur votre cahier, puis décochez pour vérifier.</p> : (
              <ol className="steps-list">{chrono.map(([a, b]) => <li key={a}>{a}<br /><span className="faint">{b}</span></li>)}</ol>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Couches (de haut en bas)</h2>
            <LayerRows list={model.layers} onChange={(layers) => setModel({ ...model, layers })} />
          </section>
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Événements (dans l’ordre)</h2>
            {model.events.map((ev, i) => (
              <div key={i} className="stack" style={{ gap: '0.35rem', borderTop: '1px solid var(--border)', paddingTop: '0.5rem' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{i + 1}. {EV_LABEL[ev.type]}</strong>
                  <span className="row" style={{ gap: '0.2rem' }}>
                    <button className="tbtn" onClick={() => moveEv(i, -1)} disabled={!i} aria-label="Monter">↑</button>
                    <button className="tbtn" onClick={() => moveEv(i, 1)} disabled={i === model.events.length - 1} aria-label="Descendre">↓</button>
                    <button className="tbtn" onClick={() => setModel({ ...model, events: model.events.filter((_, k) => k !== i) })} aria-label="Supprimer">✕</button>
                  </span>
                </div>
                <EventEditor ev={ev} onChange={(v) => setEv(i, v)} />
              </div>
            ))}
            <div className="chip-row">{Object.keys(NEW_EVENT).map((k) => <button key={k} className="chip" onClick={() => setModel({ ...model, events: [...model.events, structuredClone(NEW_EVENT[k])] })}>+ {EV_LABEL[k]}</button>)}</div>
            <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={model.flatten} onChange={(e) => setModel({ ...model, flatten: e.target.checked })} /> Érosion actuelle (surface plane)</label>
          </section>
          <SavePanel kind="section" defaultTitle="Ma coupe" current={current} setCurrent={setCurrent} getData={() => model} onOpen={(d) => setModel(d)} />
        </div>
      </div>
    </div>
  )
}
