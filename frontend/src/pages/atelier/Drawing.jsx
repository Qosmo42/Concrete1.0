// Planche à dessin scientifique: schémas biologiques et géologiques légendés, export PNG / PDF.
import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { BoardToolbar, useHistory, VectorBoard } from '../../components/VectorBoard'
import { downloadDataUrl, printImagesAsPdf, SavePanel, svgToPng, ToolHeader } from '../../components/workspace'

const W = 1000
const H = 680

// Starting outlines the student completes (drawn by code, no external image).
const TEMPLATES = {
  vide: { label: 'Page blanche', objects: [] },
  cellule: {
    label: 'Cellule (contour)',
    objects: [
      { id: 't1', type: 'ellipse', x1: 220, y1: 140, x2: 780, y2: 560, color: '#0f172a', width: 3 },
      { id: 't2', type: 'ellipse', x1: 430, y1: 290, x2: 570, y2: 410, color: '#0f172a', width: 2.5 },
      { id: 't3', type: 'text', x: 360, y: 60, text: 'Titre : …', color: '#0f172a', size: 24, bold: true },
    ],
  },
  coupe: {
    label: 'Coupe géologique (strates)',
    objects: [
      { id: 'g0', type: 'line', x1: 60, y1: 200, x2: 940, y2: 200, color: '#0f172a', width: 3 },
      { id: 'g1', type: 'line', x1: 60, y1: 300, x2: 940, y2: 300, color: '#0f172a', width: 2 },
      { id: 'g2', type: 'line', x1: 60, y1: 400, x2: 940, y2: 400, color: '#0f172a', width: 2 },
      { id: 'g3', type: 'line', x1: 60, y1: 500, x2: 940, y2: 500, color: '#0f172a', width: 2 },
      { id: 'g4', type: 'rect', x1: 60, y1: 200, x2: 940, y2: 600, color: '#0f172a', width: 3 },
      { id: 'g5', type: 'text', x: 60, y: 170, text: 'W', color: '#0f172a', size: 22, bold: true },
      { id: 'g6', type: 'text', x: 920, y: 170, text: 'E', color: '#0f172a', size: 22, bold: true },
    ],
  },
  graphe: {
    label: 'Repère pour schéma fonctionnel',
    objects: [
      { id: 'a1', type: 'arrow', x1: 100, y1: 600, x2: 920, y2: 600, color: '#0f172a', width: 2.5 },
      { id: 'a2', type: 'arrow', x1: 100, y1: 600, x2: 100, y2: 80, color: '#0f172a', width: 2.5 },
    ],
  },
}

function Grid({ on }) {
  return (
    <>
      <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
      {on && Array.from({ length: Math.floor(W / 20) }, (_, i) => <line key={`v${i}`} x1={i * 20} x2={i * 20} y1="0" y2={H} stroke="#e8eef6" strokeWidth={i % 5 ? 0.6 : 1.2} />)}
      {on && Array.from({ length: Math.floor(H / 20) }, (_, i) => <line key={`h${i}`} y1={i * 20} y2={i * 20} x1="0" x2={W} stroke="#e8eef6" strokeWidth={i % 5 ? 0.6 : 1.2} />)}
    </>
  )
}

export default function Drawing() {
  const history = useHistory([])
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#0f172a')
  const [width, setWidth] = useState(3)
  const [fill, setFill] = useState(false)
  const [text, setText] = useState('')
  const [grid, setGrid] = useState(true)
  const [selected, setSelected] = useState(null)
  const [current, setCurrent] = useState(null)
  const [title, setTitle] = useState('Mon schéma')
  const svg = useRef(null)
  const sel = history.objects.find((o) => o.id === selected)

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) history.redo(); else history.undo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const editSelected = (patch) => history.set((list) => list.map((o) => (o.id === selected ? { ...o, ...patch } : o)))
  const exportPng = async () => downloadDataUrl(await svgToPng(svg.current, 2), `${title || 'schema'}.png`)
  const exportPdf = async () => printImagesAsPdf(title || 'Schéma', [await svgToPng(svg.current, 2)])

  return (
    <div className="tool-shell">
      <ToolHeader icon="draw" title="Planche à dessin scientifique"
        actions={<><button className="btn btn-sm" onClick={exportPng}>Exporter PNG</button><button className="btn btn-sm" onClick={exportPdf}>PDF / imprimer</button></>}>
        Dessinez un schéma biologique ou géologique, ajoutez flèches et légendes, puis exportez-le. Astuce : Maj = trait horizontal/vertical, Suppr = effacer l’objet sélectionné.
      </ToolHeader>
      <BoardToolbar tools={['select', 'pen', 'line', 'arrow', 'rect', 'ellipse', 'text', 'eraser']} tool={tool} setTool={setTool}
        color={color} setColor={(c) => { setColor(c); if (sel) editSelected({ color: c }) }} width={width} setWidth={(v) => { setWidth(v); if (sel && sel.type !== 'text') editSelected({ width: v }) }}
        fill={fill} setFill={setFill} text={tool === 'text' ? text : undefined} setText={tool === 'text' ? setText : undefined}
        history={history} onClear={() => { if (window.confirm('Effacer tout le dessin ?')) { history.set([]); setSelected(null) } }}
        extra={<label className="faint row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} /> Quadrillage</label>} />
      <div className="split">
        <div className="canvas-wrap">
          <VectorBoard history={history} tool={tool} color={color} width={width} fill={fill} text={text} textSize={22} w={W} h={H}
            background={<Grid on={grid} />} svgRef={svg} selected={selected} setSelected={setSelected} ariaLabel={`Planche à dessin : ${title}`} />
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Modèle de départ</h2>
            <div className="chip-row">
              {Object.entries(TEMPLATES).map(([k, t]) => (
                <button key={k} className="chip" onClick={() => { if (!history.objects.length || window.confirm('Remplacer le dessin actuel ?')) { history.set(t.objects.map((o) => ({ ...o, id: `${o.id}${Date.now()}` }))); setCurrent(null) } }}>{t.label}</button>
              ))}
            </div>
          </section>
          {sel?.type === 'text' && (
            <section className="card stack" style={{ gap: '0.5rem' }}>
              <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Texte sélectionné</h2>
              <textarea className="textarea" style={{ minHeight: 70 }} value={sel.text} onChange={(e) => editSelected({ text: e.target.value })} />
              <label className="field">Taille : {sel.size}
                <input type="range" min="12" max="48" value={sel.size} onChange={(e) => editSelected({ size: Number(e.target.value) })} />
              </label>
              <label className="row faint" style={{ gap: '0.4rem' }}><input type="checkbox" checked={!!sel.bold} onChange={(e) => editSelected({ bold: e.target.checked })} /> Gras</label>
            </section>
          )}
          {sel && <button className="btn btn-sm btn-danger" onClick={() => { history.set((l) => l.filter((o) => o.id !== selected)); setSelected(null) }}><Icon name="swap" size={14} /> Supprimer l’objet sélectionné</button>}
          <SavePanel kind="drawing" defaultTitle="Mon schéma" current={current} setCurrent={(it) => { setCurrent(it); if (it) setTitle(it.title) }}
            getData={() => ({ objects: history.objects, grid })}
            onOpen={(data) => { history.reset(data.objects || []); setGrid(data.grid !== false); setSelected(null) }} />
          <p className="faint" style={{ margin: 0 }}>Règles du schéma au BAC : titre, traits nets, légendes alignées reliées par des traits à la règle (sans flèche), échelle si besoin.</p>
        </div>
      </div>
    </div>
  )
}
