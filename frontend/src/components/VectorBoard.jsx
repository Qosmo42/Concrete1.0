// Vector drawing layer used by the drawing board and the document annotator.
// Objects are plain JSON (saved as-is): path, line, arrow, rect, ellipse, text, highlight, evidence.
// Pointer events work with mouse, pen and touch. Coordinates are in the SVG viewBox.
import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon'

export const PALETTE = ['#0f172a', '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#ffffff']
const uid = () => Math.random().toString(36).slice(2, 9)

function arrowHead(x1, y1, x2, y2, size) {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const p = (d) => `${x2 - size * Math.cos(a + d)},${y2 - size * Math.sin(a + d)}`
  return `${x2},${y2} ${p(0.45)} ${p(-0.45)}`
}

export function Shape({ o, selected, onPointerDown }) {
  const sel = selected ? { filter: 'drop-shadow(0 0 3px #818cf8)' } : undefined
  const common = { onPointerDown, style: { cursor: onPointerDown ? 'move' : undefined, ...sel } }
  const sw = o.width || 3
  switch (o.type) {
    case 'path':
      return <polyline {...common} points={o.points.map((p) => p.join(',')).join(' ')} fill="none" stroke={o.color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    case 'line':
      return <line {...common} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={o.dashed ? `${sw * 3} ${sw * 2}` : undefined} />
    case 'arrow':
      return (
        <g {...common}>
          <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={sw} strokeLinecap="round" />
          <polygon points={arrowHead(o.x1, o.y1, o.x2, o.y2, 8 + sw * 2.5)} fill={o.color} />
        </g>
      )
    case 'rect':
      return <rect {...common} x={Math.min(o.x1, o.x2)} y={Math.min(o.y1, o.y2)} width={Math.abs(o.x2 - o.x1)} height={Math.abs(o.y2 - o.y1)} fill={o.fill ? `${o.color}33` : 'none'} stroke={o.color} strokeWidth={sw} rx="4" />
    case 'ellipse':
      return <ellipse {...common} cx={(o.x1 + o.x2) / 2} cy={(o.y1 + o.y2) / 2} rx={Math.abs(o.x2 - o.x1) / 2} ry={Math.abs(o.y2 - o.y1) / 2} fill={o.fill ? `${o.color}33` : 'none'} stroke={o.color} strokeWidth={sw} />
    case 'highlight':
      return <rect {...common} x={Math.min(o.x1, o.x2)} y={Math.min(o.y1, o.y2)} width={Math.abs(o.x2 - o.x1)} height={Math.abs(o.y2 - o.y1)} fill={o.color} fillOpacity="0.32" style={{ ...common.style, mixBlendMode: 'multiply' }} />
    case 'evidence': {
      const x = Math.min(o.x1, o.x2); const y = Math.min(o.y1, o.y2)
      return (
        <g {...common}>
          <rect x={x} y={y} width={Math.abs(o.x2 - o.x1)} height={Math.abs(o.y2 - o.y1)} fill="none" stroke={o.color} strokeWidth={sw} strokeDasharray="8 4" rx="3" />
          <rect x={x} y={y - 22} width={Math.max(70, (o.text || 'Preuve').length * 8 + 14)} height="20" rx="4" fill={o.color} />
          <text x={x + 7} y={y - 7} fontSize="13" fontWeight="700" fill="#fff" fontFamily="Inter, system-ui, sans-serif">{o.text || 'Preuve'}</text>
        </g>
      )
    }
    case 'text': {
      const lines = String(o.text || '').split('\n')
      const size = o.size || 20
      return (
        <g {...common}>
          {o.note && <rect x={o.x - 6} y={o.y - size} width={Math.max(...lines.map((l) => l.length)) * size * 0.56 + 12} height={lines.length * size * 1.25 + 8} rx="5" fill="#fef9c3" stroke="#ca8a04" />}
          <text x={o.x} y={o.y} fontSize={size} fill={o.color} fontFamily="Inter, system-ui, sans-serif" fontWeight={o.bold ? 700 : 500}>
            {lines.map((l, i) => <tspan key={i} x={o.x} dy={i ? size * 1.25 : 0}>{l}</tspan>)}
          </text>
        </g>
      )
    }
    default:
      return null
  }
}

function move(o, dx, dy) {
  if (o.type === 'path') return { ...o, points: o.points.map(([x, y]) => [x + dx, y + dy]) }
  if (o.type === 'text') return { ...o, x: o.x + dx, y: o.y + dy }
  return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }
}

/** Undo/redo-able list of objects. */
export function useHistory(initial = []) {
  const [state, setState] = useState({ past: [], now: initial, future: [] })
  const set = useCallback((next, { record = true } = {}) => setState((s) => {
    const value = typeof next === 'function' ? next(s.now) : next
    return record ? { past: [...s.past.slice(-60), s.now], now: value, future: [] } : { ...s, now: value }
  }), [])
  const undo = () => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], future: [s.now, ...s.future] } : s))
  const redo = () => setState((s) => (s.future.length ? { past: [...s.past, s.now], now: s.future[0], future: s.future.slice(1) } : s))
  const reset = (value) => setState({ past: [], now: value, future: [] })
  return { objects: state.now, set, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 }
}

export const TOOL_DEFS = {
  select: ['Sélectionner / déplacer', 'arrow'],
  pen: ['Crayon', 'pen'],
  line: ['Trait', 'ruler'],
  arrow: ['Flèche', 'arrow'],
  rect: ['Rectangle', 'table'],
  ellipse: ['Ellipse / cellule', 'target'],
  text: ['Texte / légende', 'notes'],
  note: ['Note', 'notes'],
  highlight: ['Surligner', 'highlight'],
  evidence: ['Marquer une preuve', 'check'],
  eraser: ['Gomme (supprimer un objet)', 'swap'],
}

/**
 * Controlled board. Props: objects/set (from useHistory), tool, color, width, fill, text (for text tools),
 * viewBox [w,h], background (React node drawn under the objects), svgRef.
 */
export function VectorBoard({ history, tool, color, width, fill, text, textSize = 20, w, h, background, svgRef, selected, setSelected, ariaLabel }) {
  const { objects, set } = history
  const draft = useRef(null)
  const [preview, setPreview] = useState(null)
  const drag = useRef(null)

  const toLocal = (e) => {
    const svg = svgRef.current
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
    const p = pt.matrixTransform(svg.getScreenCTM().inverse())
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]
  }

  const down = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    const [x, y] = toLocal(e)
    if (tool === 'select' || tool === 'eraser') { setSelected?.(null); return }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (tool === 'text' || tool === 'note') {
      const value = (text || '').trim()
      if (!value) return
      const o = { id: uid(), type: 'text', x, y, color: tool === 'note' ? '#713f12' : color, size: textSize, text: value, note: tool === 'note' }
      set((list) => [...list, o])
      setSelected?.(o.id)
      return
    }
    const base = { id: uid(), color: tool === 'highlight' && color === '#0f172a' ? '#facc15' : color, width, fill }
    draft.current = tool === 'pen' ? { ...base, type: 'path', points: [[x, y]] } : { ...base, type: tool, x1: x, y1: y, x2: x, y2: y, text: tool === 'evidence' ? (text || 'Preuve') : undefined }
    setPreview(draft.current)
  }
  const moveHandler = (e) => {
    if (drag.current) {
      const [x, y] = toLocal(e)
      const { id, last } = drag.current
      const dx = x - last[0]; const dy = y - last[1]
      drag.current.last = [x, y]
      set((list) => list.map((o) => (o.id === id ? move(o, dx, dy) : o)), { record: false })
      return
    }
    if (!draft.current) return
    const [x, y] = toLocal(e)
    const d = draft.current
    draft.current = d.type === 'path' ? { ...d, points: [...d.points, [x, y]] } : { ...d, x2: x, y2: y }
    if (e.shiftKey && d.type !== 'path') {   // shift = horizontal/vertical
      const nd = draft.current
      if (Math.abs(nd.x2 - nd.x1) > Math.abs(nd.y2 - nd.y1)) nd.y2 = nd.y1; else nd.x2 = nd.x1
    }
    setPreview(draft.current)
  }
  const up = () => {
    if (drag.current) { drag.current = null; return }
    const d = draft.current
    draft.current = null
    setPreview(null)
    if (!d) return
    const tiny = d.type === 'path' ? d.points.length < 2 : Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 4
    if (!tiny) set((list) => [...list, d])
  }
  const objDown = (o) => (e) => {
    if (tool === 'eraser') { e.stopPropagation(); set((list) => list.filter((x) => x.id !== o.id)); return }
    if (tool !== 'select') return
    e.stopPropagation()
    setSelected?.(o.id)
    set((list) => list, { record: true })      // snapshot before moving, so undo restores the position
    drag.current = { id: o.id, last: toLocal(e) }
    svgRef.current?.setPointerCapture?.(e.pointerId)
  }

  useEffect(() => {
    const onKey = (e) => {
      if (!selected || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
      if (e.key === 'Delete' || e.key === 'Backspace') { set((list) => list.filter((o) => o.id !== selected)); setSelected?.(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, set, setSelected])

  return (
    <svg ref={svgRef} viewBox={`0 0 ${w} ${h}`} className="board" role="img" aria-label={ariaLabel}
      onPointerDown={down} onPointerMove={moveHandler} onPointerUp={up} onPointerCancel={up}
      style={{ cursor: tool === 'select' ? 'default' : tool === 'eraser' ? 'not-allowed' : 'crosshair', touchAction: 'none', userSelect: 'none' }}>
      {background}
      {objects.map((o) => <Shape key={o.id} o={o} selected={o.id === selected} onPointerDown={objDown(o)} />)}
      {preview && <Shape o={preview} />}
    </svg>
  )
}

export function BoardToolbar({ tools, tool, setTool, color, setColor, width, setWidth, fill, setFill, text, setText, history, onClear, extra }) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Outils de dessin">
      {tools.map((k) => (
        <button key={k} className="tbtn" aria-pressed={tool === k} onClick={() => setTool(k)} title={TOOL_DEFS[k][0]}>
          <Icon name={TOOL_DEFS[k][1]} size={16} /><span className="tbtn-label">{TOOL_DEFS[k][0].split(' (')[0]}</span>
        </button>
      ))}
      <span className="sep" />
      <span className="swatches" role="group" aria-label="Couleur">
        {PALETTE.map((c) => <button key={c} className="swatch-btn" style={{ background: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #94a3b8' : undefined }} aria-pressed={color === c} aria-label={`Couleur ${c}`} onClick={() => setColor(c)} />)}
      </span>
      {setWidth && (
        <label className="faint row" style={{ gap: '0.3rem' }}>Épaisseur
          <input type="range" min="1" max="12" value={width} onChange={(e) => setWidth(Number(e.target.value))} style={{ width: 80 }} />
        </label>
      )}
      {setFill && <label className="faint row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> Remplir</label>}
      {setText && (
        <input className="input" style={{ width: 200, padding: '0.35rem 0.6rem' }} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={tool === 'evidence' ? 'Étiquette (ex. Preuve 1)' : 'Texte, puis cliquer'} aria-label="Texte à placer" />
      )}
      <span className="sep" />
      <button className="tbtn" onClick={history.undo} disabled={!history.canUndo} title="Annuler (Ctrl+Z)">↶</button>
      <button className="tbtn" onClick={history.redo} disabled={!history.canRedo} title="Rétablir">↷</button>
      {onClear && <button className="tbtn" onClick={onClear} title="Tout effacer">Effacer tout</button>}
      {extra}
    </div>
  )
}
