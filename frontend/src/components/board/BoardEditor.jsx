// Ilmova Board editor: draw, write, shapes, import PDF/Word/images, pages, zoom, live sync,
// live cursors and laser, host controls, export PNG/PDF. Used full page and inside calls.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../lib/api'
import {
  BACKGROUNDS, COLORS, H, W, canvasToJpeg, download, drawBackground, drawImageContain, drawOp, hitTest,
  jpegsToPdf, loadImage, renderPage, simplify, visibleOps,
} from '../../lib/board'
import { KIT_SUBJECTS, kitOps, plotOps } from '../../lib/boardKits'
import { useSubjects } from '../../lib/subjects'
import './board.css'

const TOOLS = [
  ['select', '🖐', 'Sélection / déplacer (V)'], ['pen', '✏️', 'Stylo (P)'], ['highlighter', '🖍', 'Surligneur (H)'],
  ['eraser', '🧽', 'Gomme (E)'], ['erase-object', '❌', 'Effacer un objet (X)'], ['line', '╱', 'Ligne'], ['arrow', '➜', 'Flèche (A)'],
  ['rect', '▭', 'Rectangle (R)'], ['ellipse', '◯', 'Ellipse (O)'], ['triangle', '△', 'Triangle'], ['text', 'T', 'Texte (T)'],
  ['laser', '🔴', 'Pointeur laser (L)'], ['pan', '✋', 'Déplacer la vue (espace)'],
]
const SHAPES = ['line', 'arrow', 'rect', 'ellipse', 'triangle']
const SIZES = [2, 4, 8, 14, 24]
const KEYS = { v: 'select', p: 'pen', h: 'highlighter', e: 'eraser', x: 'erase-object', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', l: 'laser' }
let cidSeq = 0

export default function BoardEditor({ boardId, compact = false, onCanvas, onTitle, onLoad }) {
  const [board, setBoard] = useState(null)
  const [ops, setOps] = useState([])
  const [pageId, setPageId] = useState(null)
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#2563eb')
  const [size, setSize] = useState(4)
  const [fill, setFill] = useState(false)
  const [view, setView] = useState({ z: 1, x: 0, y: 0 })
  const [box, setBox] = useState({ w: 800, h: 500 })
  const [cursors, setCursors] = useState({})
  const [selected, setSelected] = useState(null)
  const [textAt, setTextAt] = useState(null)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState(null)            // 'pages' | 'people' | 'kits' | null
  // v11: subject kits (templates made of ordinary strokes/shapes/texts) and presentation mode
  const { current: currentSubject } = useSubjects()
  const [kitSubject, setKitSubject] = useState(() => (KIT_SUBJECTS.some((k) => k.slug === currentSubject) ? currentSubject : 'math'))
  const [plot, setPlot] = useState({ expr: 'x^2 - 2', xmin: '-5', xmax: '5', ymin: '-4', ymax: '4' })
  const [presenting, setPresenting] = useState(false)
  const root = useRef(null)
  const [images, setImages] = useState({})
  const wrap = useRef(null)
  const canvas = useRef(null)
  const overlay = useRef(null)
  const live = useRef({ drawing: null, queue: [], timer: null, pointers: new Map(), pinch: null, lastCursor: 0, mine: [], redo: [], es: null, cursor: 0, laserTrail: [] })

  const page = board?.pages.find((p) => p.id === pageId) || board?.pages[0]
  const pageOps = useMemo(() => ops.filter((o) => o.page_id === page?.id), [ops, page?.id])
  const shown = useMemo(() => visibleOps(pageOps), [pageOps])
  const canDraw = board?.can_draw
  const isHost = board?.role === 'host'
  const scale = Math.min(box.w / W, box.h / H)

  // ----------------------------------------------------------------- load + live
  const load = useCallback(async () => {
    try {
      const d = await api.get(`/api/boards/${boardId}`)
      setBoard(d.board); setOps(d.board.ops); live.current.cursor = d.board.cursor
      setPageId((cur) => cur && d.board.pages.some((p) => p.id === cur) ? cur : d.board.pages[0]?.id)
      onTitle?.(d.board.title)
      onLoad?.(d.board)
    } catch (e) { setError(e.message) }
  }, [boardId, onTitle, onLoad])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!board?.id) return undefined
    const open = () => {
      live.current.es?.close()
      const es = new EventSource(`/api/boards/${board.id}/stream?after=${live.current.cursor}`, { withCredentials: true })
      live.current.es = es
      es.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (m.type === 'ops') {
          live.current.cursor = Math.max(live.current.cursor, m.ops[m.ops.length - 1].id)
          setOps((cur) => {
            const have = new Set(cur.map((o) => o.id))
            const add = m.ops.filter((o) => !have.has(o.id))
            return add.length ? [...cur, ...add] : cur
          })
        } else if (m.type === 'meta') {
          setBoard((b) => ({ ...b, ...m.board }))
          if (m.board.settings.follow && m.board.role !== 'host' && m.board.settings.presenter_page) setPageId(m.board.settings.presenter_page)
        } else if (m.type === 'cursors') {
          setCursors(m.cursors)
        } else if (m.type === 'gone') {
          setError('Ce tableau n’est plus accessible.'); es.close()
        }
      }
    }
    open()
    return () => live.current.es?.close()
  }, [board?.id])

  // background images of imported pages
  useEffect(() => {
    board?.pages.forEach((p) => {
      if (p.bg_url && !images[p.bg_url]) loadImage(p.bg_url).then((img) => img && setImages((x) => ({ ...x, [p.bg_url]: img })))
    })
  }, [board?.pages]) // eslint-disable-line react-hooks/exhaustive-deps

  // container size
  useEffect(() => {
    if (!wrap.current) return undefined
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(200, e.contentRect.width), h: Math.max(150, e.contentRect.height) }))
    ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [board?.id])

  // ----------------------------------------------------------------- render
  const toScreen = useCallback((x, y) => {
    const s = scale * view.z
    const ox = (box.w - W * scale) / 2
    const oy = (box.h - H * scale) / 2
    return [ox + view.x + x * s, oy + view.y + y * s]
  }, [scale, view, box])
  const toBoard = useCallback((sx, sy) => {
    const s = scale * view.z
    const ox = (box.w - W * scale) / 2
    const oy = (box.h - H * scale) / 2
    return [(sx - ox - view.x) / s, (sy - oy - view.y) / s]
  }, [scale, view, box])

  useEffect(() => {
    const c = canvas.current
    if (!c || !page) return
    const dpr = window.devicePixelRatio || 1
    c.width = box.w * dpr; c.height = box.h * dpr
    const ctx = c.getContext('2d')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, c.width, c.height)
    const [ox, oy] = toScreen(0, 0)
    const s = scale * view.z * dpr
    ctx.setTransform(s, 0, 0, s, ox * dpr, oy * dpr)
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 20 / view.z; drawBackground(ctx, page.background); ctx.restore()
    drawBackground(ctx, page.background)
    if (page.bg_url && images[page.bg_url]) drawImageContain(ctx, images[page.bg_url])
    // drawings on their own layer, so the eraser removes ink and never the page underneath
    const layer = document.createElement('canvas')
    layer.width = c.width; layer.height = c.height
    const lc = layer.getContext('2d')
    lc.setTransform(s, 0, 0, s, ox * dpr, oy * dpr)
    shown.forEach((op) => drawOp(lc, op, selected && op.id === selected.id))
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(layer, 0, 0)
  }, [shown, page, images, view, box, scale, toScreen, selected])

  useEffect(() => { if (canvas.current) onCanvas?.(canvas.current) }, [onCanvas, board?.id])

  const drawOverlay = useCallback(() => {
    const c = overlay.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    if (c.width !== box.w * dpr) { c.width = box.w * dpr; c.height = box.h * dpr }
    const ctx = c.getContext('2d')
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height)
    const [ox, oy] = toScreen(0, 0)
    const s = scale * view.z * dpr
    ctx.setTransform(s, 0, 0, s, ox * dpr, oy * dpr)
    const d = live.current.drawing
    if (d?.op) drawOp(ctx, d.op)
    const trail = live.current.laserTrail.filter((p) => Date.now() - p.t < 600)
    live.current.laserTrail = trail
    trail.forEach((p, i) => { ctx.beginPath(); ctx.fillStyle = `rgba(239,68,68,${(i + 1) / trail.length * 0.8})`; ctx.arc(p.x, p.y, 7 / view.z, 0, Math.PI * 2); ctx.fill() })
  }, [box, toScreen, scale, view.z])
  useEffect(() => { drawOverlay() }, [drawOverlay])

  // ----------------------------------------------------------------- sending
  const flush = useCallback(async () => {
    const l = live.current
    l.timer = null
    if (!l.queue.length || !page) return
    const batch = l.queue.splice(0, 100)
    const pid = batch[0].page_id
    const same = batch.filter((o) => o.page_id === pid)
    l.queue.unshift(...batch.filter((o) => o.page_id !== pid))
    try {
      const r = await api.post(`/api/boards/${board.id}/ops`, { page_id: pid, ops: same.map((o) => ({ cid: o.cid, kind: o.kind, data: o.data })) })
      const byCid = Object.fromEntries(r.ops.map((o) => [o.cid, o]))
      // the temporary op becomes the stored one; if the stream already delivered it, keep one copy
      setOps((cur) => {
        const seen = new Set()
        return cur.map((o) => (o.cid && byCid[o.cid] ? { ...byCid[o.cid] } : o)).filter((o) => {
          if (typeof o.id !== 'number') return true
          if (seen.has(o.id)) return false
          seen.add(o.id); return true
        })
      })
      r.ops.forEach((o) => { if (['stroke', 'shape', 'text', 'erase', 'move', 'clear'].includes(o.kind)) l.mine.push(o.id) })
    } catch (e) {
      setError(e.message)
      setOps((cur) => cur.filter((o) => !same.some((s) => s.cid === o.cid)))
    }
    if (l.queue.length) l.timer = setTimeout(flush, 60)
  }, [board?.id, page])

  const commit = useCallback((kind, data, { redo = false } = {}) => {
    if (!page) return
    const cid = `c${Date.now().toString(36)}${(cidSeq++).toString(36)}`
    const op = { id: `t:${cid}`, cid, page_id: page.id, kind, data, user_id: null }
    setOps((cur) => [...cur, op])
    live.current.queue.push(op)
    if (!redo && kind !== 'undo') live.current.redo = []
    if (!live.current.timer) live.current.timer = setTimeout(flush, 120)
  }, [page, flush])

  // dedupe: the stream may deliver my op before the POST answer replaced the temporary one
  useEffect(() => {
    const ids = new Map()
    let dup = false
    ops.forEach((o) => { if (typeof o.id === 'number') { if (ids.has(o.id)) dup = true; ids.set(o.id, true) } })
    if (dup) setOps((cur) => cur.filter((o, i) => typeof o.id !== 'number' || cur.findIndex((x) => x.id === o.id) === i))
  }, [ops])

  const sendCursor = useCallback((x, y, laser) => {
    const now = Date.now()
    if (now - live.current.lastCursor < (laser ? 80 : 250) || !board) return
    live.current.lastCursor = now
    fetch(`/api/boards/${board.id}/cursor`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-SVT-Request': '1' }, body: JSON.stringify({ x: Math.round(x), y: Math.round(y), page: page?.id, laser }) }).catch(() => {})
  }, [board, page?.id])

  // ----------------------------------------------------------------- pointer
  const effectiveTool = live.current.space ? 'pan' : tool
  const onDown = (e) => {
    const l = live.current
    wrap.current.setPointerCapture?.(e.pointerId)
    const rect = wrap.current.getBoundingClientRect()
    const sx = e.clientX - rect.left; const sy = e.clientY - rect.top
    l.pointers.set(e.pointerId, [sx, sy])
    if (l.pointers.size === 2) {                     // pinch / two-finger pan
      const [a, b] = [...l.pointers.values()]
      l.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: view.z, x: view.x, y: view.y, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }
      l.drawing = null; drawOverlay(); return
    }
    const [x, y] = toBoard(sx, sy)
    const t = effectiveTool
    if (t === 'pan' || (!canDraw && t !== 'laser')) { l.drawing = { pan: true, sx, sy, vx: view.x, vy: view.y }; return }
    if (t === 'laser') { l.drawing = { laser: true }; return }
    if (t === 'text') { setTextAt({ x, y, sx, sy }); return }
    if (t === 'select') {
      const hit = hitTest(shown, x, y, 12 / view.z)
      setSelected(hit)
      if (hit && typeof hit.id === 'number') l.drawing = { move: hit, x0: x, y0: y, dx: 0, dy: 0 }
      return
    }
    if (t === 'erase-object') { l.drawing = { erase: new Set() }; eraseAt(x, y); return }
    if (SHAPES.includes(t)) {
      l.drawing = { op: { kind: 'shape', data: { shape: t, x1: x, y1: y, x2: x, y2: y, color, size, fill: fill ? color : '' } } }
      return
    }
    const pressure = e.pointerType === 'pen' ? e.pressure : 0.5
    l.drawing = { op: { kind: 'stroke', data: { tool: t, color, size, points: [[x, y, pressure]] } } }
    drawOverlay()
  }
  const eraseAt = (x, y) => {
    const d = live.current.drawing
    const hit = hitTest(shown.filter((o) => !d.erase.has(o.id)), x, y, 10 / view.z)
    if (hit && typeof hit.id === 'number') { d.erase.add(hit.id); commit('erase', { ids: [hit.id] }) }
  }
  const onMove = (e) => {
    const l = live.current
    const rect = wrap.current.getBoundingClientRect()
    const sx = e.clientX - rect.left; const sy = e.clientY - rect.top
    if (l.pointers.has(e.pointerId)) l.pointers.set(e.pointerId, [sx, sy])
    if (l.pinch && l.pointers.size === 2) {
      const [a, b] = [...l.pointers.values()]
      const d = Math.hypot(a[0] - b[0], a[1] - b[1])
      const z = Math.min(6, Math.max(0.4, l.pinch.z * d / l.pinch.d))
      const cx = (a[0] + b[0]) / 2; const cy = (a[1] + b[1]) / 2
      setView({ z, x: l.pinch.x + (cx - l.pinch.cx) - (l.pinch.cx - (box.w - W * scale) / 2 - l.pinch.x) * (z / l.pinch.z - 1), y: l.pinch.y + (cy - l.pinch.cy) - (l.pinch.cy - (box.h - H * scale) / 2 - l.pinch.y) * (z / l.pinch.z - 1) })
      return
    }
    const [x, y] = toBoard(sx, sy)
    const d = l.drawing
    if (tool === 'laser' || d?.laser) {
      if (d?.laser || e.buttons) { l.laserTrail.push({ x, y, t: Date.now() }); drawOverlay() }
      sendCursor(x, y, Boolean(d?.laser))
    } else if (!d) sendCursor(x, y, false)
    if (!d) return
    if (d.pan) { setView((v) => ({ ...v, x: d.vx + sx - d.sx, y: d.vy + sy - d.sy })); return }
    if (d.erase) { eraseAt(x, y); return }
    if (d.move) {
      d.dx = x - d.x0; d.dy = y - d.y0
      setSelected({ ...d.move, dx: (d.move.dx || 0) + d.dx, dy: (d.move.dy || 0) + d.dy })
      d.op = { ...d.move, dx: (d.move.dx || 0) + d.dx, dy: (d.move.dy || 0) + d.dy }
      drawOverlay(); return
    }
    if (!d.op) return
    if (d.op.kind === 'shape') { d.op.data.x2 = x; d.op.data.y2 = y } else {
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]
      for (const ev of events) {
        const [cx, cy] = toBoard(ev.clientX - rect.left, ev.clientY - rect.top)
        d.op.data.points.push([cx, cy, ev.pointerType === 'pen' ? ev.pressure : 0.5])
      }
    }
    drawOverlay()
  }
  const onUp = (e) => {
    const l = live.current
    l.pointers.delete(e.pointerId)
    if (l.pinch) { if (l.pointers.size < 2) l.pinch = null; return }
    const d = l.drawing
    l.drawing = null
    if (!d) return
    if (d.laser) { setTimeout(drawOverlay, 650); return }
    if (d.move) {
      if (Math.abs(d.dx) + Math.abs(d.dy) > 1) commit('move', { ids: [d.move.id], dx: Math.round(d.dx * 10) / 10, dy: Math.round(d.dy * 10) / 10 })
      setSelected(null); drawOverlay(); return
    }
    if (d.op) {
      const data = d.op.data
      if (d.op.kind === 'stroke') {
        data.points = simplify(data.points, 1.2 / view.z).map((p) => p.map((v, i) => (i < 2 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100))).slice(0, 4000)
        commit('stroke', data)
      } else if (Math.hypot(data.x2 - data.x1, data.y2 - data.y1) > 3) {
        commit('shape', Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v])))
      }
    }
    drawOverlay()
  }
  const onWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey) && !compact) { setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return }
    e.preventDefault?.()
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - wrap.current.getBoundingClientRect().left, e.clientY - wrap.current.getBoundingClientRect().top)
  }
  const zoomAt = (f, sx = box.w / 2, sy = box.h / 2) => setView((v) => {
    const z = Math.min(6, Math.max(0.4, v.z * f))
    const ox = (box.w - W * scale) / 2; const oy = (box.h - H * scale) / 2
    const k = z / v.z
    return { z, x: sx - ox - (sx - ox - v.x) * k, y: sy - oy - (sy - oy - v.y) * k }
  })
  useEffect(() => {
    const el = wrap.current
    if (!el) return undefined
    const h = (e) => { if (e.ctrlKey || e.metaKey) e.preventDefault() }
    el.addEventListener('wheel', h, { passive: false })
    return () => el.removeEventListener('wheel', h)
  }, [board?.id])

  // ----------------------------------------------------------------- actions
  const undo = useCallback(() => {
    const l = live.current
    const undoneTargets = new Set(pageOps.filter((o) => o.kind === 'undo').map((o) => o.data.target))
    const mineHere = pageOps.filter((o) => l.mine.includes(o.id) && !undoneTargets.has(o.id))
    const last = mineHere[mineHere.length - 1]
    if (!last) return
    l.redo.push(last)
    commit('undo', { target: last.id })
  }, [pageOps, commit])
  const redo = useCallback(() => {
    const op = live.current.redo.pop()
    if (op) commit(op.kind, op.data, { redo: true })
  }, [commit])
  const deleteSelected = useCallback(() => {
    if (selected && typeof selected.id === 'number') { commit('erase', { ids: [selected.id] }); setSelected(null) }
  }, [selected, commit])

  useEffect(() => {
    const down = (e) => {
      if (e.target.closest('input, textarea, select, [contenteditable]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
      if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(); return }
      if (e.key === ' ') { live.current.space = true; return }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && KEYS[e.key.toLowerCase()]) setTool(KEYS[e.key.toLowerCase()])
    }
    const up = (e) => { if (e.key === ' ') live.current.space = false }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [undo, redo, deleteSelected])

  const goto = (pid) => {
    setPageId(pid); setSelected(null); setView({ z: 1, x: 0, y: 0 })
    if (isHost && board.settings.follow) api.patch(`/api/boards/${board.id}`, { settings: { presenter_page: pid } }).catch(() => {})
  }
  const addPage = async (background = 'blank') => {
    try { const r = await api.post(`/api/boards/${board.id}/pages`, { background, after: page?.id }); setBoard((b) => ({ ...b, pages: r.pages })); goto(r.page.id) } catch (e) { setError(e.message) }
  }
  const setBackground = async (bg) => {
    try { const r = await api.patch(`/api/boards/${board.id}/pages/${page.id}`, { background: bg }); setBoard((b) => ({ ...b, pages: b.pages.map((p) => (p.id === r.page.id ? r.page : p)) })) } catch (e) { setError(e.message) }
  }
  const deletePage = async () => {
    if (board.pages.length < 2) return
    try { const r = await api.del(`/api/boards/${board.id}/pages/${page.id}`); setBoard((b) => ({ ...b, pages: r.pages })); setPageId(r.pages[0]?.id) } catch (e) { setError(e.message) }
  }
  const settings = async (patch) => {
    try { const r = await api.patch(`/api/boards/${board.id}`, { settings: patch }); setBoard((b) => ({ ...b, ...r.board, members: b.members })) } catch (e) { setError(e.message) }
  }
  const importFile = async (file) => {
    if (!file) return
    setBusy(true); setError(null)
    const fd = new FormData(); fd.append('file', file)
    try {
      const r = await fetch(`/api/boards/${board.id}/import`, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-SVT-Request': '1' } })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Import impossible.')
      setBoard((b) => ({ ...b, pages: d.pages })); goto(d.created[0])
      setInfo(`${d.created.length} page(s) ajoutée(s) depuis « ${file.name} ». Annotez-les directement.`)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const pageCanvas = async (p, scaleK = 1) => renderPage(document.createElement('canvas'), {
    background: p.background, image: p.bg_url ? images[p.bg_url] || await loadImage(p.bg_url) : null, ops: ops.filter((o) => o.page_id === p.id), scale: scaleK,
  })
  const exportPng = async () => {
    const c = await pageCanvas(page, 1.5)
    c.toBlob((b) => download(b, `${board.title || 'tableau'}-page${board.pages.indexOf(page) + 1}.png`), 'image/png')
  }
  const exportPdf = async () => {
    setBusy(true)
    try {
      const jpegs = []
      for (const p of board.pages) jpegs.push(await canvasToJpeg(await pageCanvas(p, 1.2), 0.88))
      download(jpegsToPdf(jpegs), `${board.title || 'tableau'}.pdf`)
    } finally { setBusy(false) }
  }
  const insertOps = (list, label) => {
    if (!list.length) return
    list.forEach(([kind, data]) => commit(kind, data))
    setInfo(`${label} ajouté (${list.length} éléments) : déplacez-les avec 🖐, annulez avec ↶.`)
  }
  const viewCentre = () => {
    const [x, y] = toBoard(box.w / 2, box.h / 2)
    return [Math.min(Math.max(x, 500), W - 500), Math.min(Math.max(y, 330), H - 330)]
  }
  const insertKit = (item) => {
    const [cx, cy] = viewCentre()
    insertOps(kitOps(kitSubject, item.id, cx, cy, color, { dark: page.background === 'dark' }), item.label)
  }
  const insertPlot = (e) => {
    e.preventDefault()
    const n = (v) => Number(String(v).replace(',', '.'))
    const opts = { xmin: n(plot.xmin), xmax: n(plot.xmax), ymin: n(plot.ymin), ymax: n(plot.ymax) }
    if (Object.values(opts).some((v) => !Number.isFinite(v)) || opts.xmin >= opts.xmax || opts.ymin >= opts.ymax) { setError('Fenêtre invalide : il faut x min < x max et y min < y max.'); return }
    try {
      const [cx, cy] = viewCentre()
      insertOps(plotOps(plot.expr, cx, cy, color, opts, { dark: page.background === 'dark' }), 'Courbe')
    } catch (err) { setError(err.message) }
  }
  const togglePresent = async () => {
    const el = root.current
    if (!presenting) {
      setPresenting(true); setPanel(null)
      try { await el?.requestFullscreen?.() } catch { /* the CSS mode still works */ }
    } else {
      setPresenting(false)
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    }
  }
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setPresenting(false) }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const commitText = (value) => {
    const t = (value || '').trim()
    if (t && textAt) commit('text', { x: Math.round(textAt.x), y: Math.round(textAt.y), text: t.slice(0, 1000), color, size: Math.max(24, size * 7) })
    setTextAt(null)
  }

  if (error && !board) return <div className="alert alert-error">{error}</div>
  if (!board || !page) return <div className="board-loading"><span className="spinner" /></div>
  const idx = board.pages.findIndex((p) => p.id === page.id)
  const cursorList = Object.entries(cursors).filter(([, c]) => c.page === page.id)
  const readOnly = !canDraw

  return (
    <div ref={root} className={`board ${compact ? 'compact' : ''} ${presenting ? 'presenting' : ''}`}>
      <div className="board-toolbar" role="toolbar" aria-label="Outils du tableau">
        {TOOLS.filter(([id]) => !readOnly || ['laser', 'pan'].includes(id)).map(([id, icon, label]) => (
          <button key={id} type="button" className={`board-tool ${tool === id ? 'on' : ''}`} onClick={() => { setTool(id); setSelected(null) }} title={label} aria-label={label} aria-pressed={tool === id}>{icon}</button>
        ))}
        {!readOnly && <>
          <span className="board-sep" />
          <div className="board-colors" role="group" aria-label="Couleur">
            {COLORS.map((c) => <button key={c} type="button" className={`board-color ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Couleur ${c}`} />)}
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Autre couleur" />
          </div>
          <div className="board-sizes" role="group" aria-label="Épaisseur">
            {SIZES.map((s) => <button key={s} type="button" className={`board-size ${size === s ? 'on' : ''}`} onClick={() => setSize(s)} aria-label={`Épaisseur ${s}`}><i style={{ width: Math.min(s, 18), height: Math.min(s, 18) }} /></button>)}
          </div>
          {SHAPES.includes(tool) && tool !== 'line' && tool !== 'arrow' && <label className="board-fill"><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} />Remplir</label>}
          <span className="board-sep" />
          <button type="button" className="board-tool" onClick={undo} title="Annuler (Ctrl+Z)" aria-label="Annuler">↶</button>
          <button type="button" className="board-tool" onClick={redo} title="Rétablir (Ctrl+Y)" aria-label="Rétablir">↷</button>
          {selected && <button type="button" className="board-tool" onClick={deleteSelected} title="Supprimer la sélection" aria-label="Supprimer la sélection">🗑</button>}
          <span className="board-sep" />
          <button type="button" className={`board-tool ${panel === 'kits' ? 'on' : ''}`} onClick={() => setPanel(panel === 'kits' ? null : 'kits')} title="Kits par matière : repère, courbe, circuit, cellule, carte conceptuelle…" aria-label="Kits par matière" aria-pressed={panel === 'kits'}>🧰</button>
        </>}
        <button type="button" className={`board-tool ${presenting ? 'on' : ''}`} onClick={togglePresent} title="Mode présentation (plein écran)" aria-label="Mode présentation" aria-pressed={presenting}>⛶</button>
        <span className="board-sep" />
        <button type="button" className="board-tool" onClick={() => zoomAt(1 / 1.2)} aria-label="Dézoomer">−</button>
        <button type="button" className="board-tool board-zoom" onClick={() => setView({ z: 1, x: 0, y: 0 })} title="Ajuster à l’écran">{Math.round(view.z * 100)}%</button>
        <button type="button" className="board-tool" onClick={() => zoomAt(1.2)} aria-label="Zoomer">+</button>
      </div>

      <div className="board-stage" ref={wrap} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onWheel={onWheel} style={{ cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair', touchAction: 'none' }}>
        <canvas ref={canvas} className="board-canvas" style={{ width: box.w, height: box.h }} />
        <canvas ref={overlay} className="board-overlay" style={{ width: box.w, height: box.h }} />
        {cursorList.map(([uid, c]) => {
          const [sx, sy] = toScreen(c.x, c.y)
          return <span key={uid} className={`board-cursor ${c.laser ? 'laser' : ''}`} style={{ left: sx, top: sy }}><i />{c.name}</span>
        })}
        {textAt && (
          <textarea ref={(el) => { if (el && !el.dataset.f) { el.dataset.f = '1'; requestAnimationFrame(() => el.focus()) } }} className="board-text-input" style={{ left: textAt.sx, top: textAt.sy, color, fontSize: Math.max(24, size * 7) * scale * view.z }}
            placeholder="Écrire… (Entrée pour valider)" onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(e.target.value) } if (e.key === 'Escape') setTextAt(null) }}
            onBlur={(e) => { if (e.target.value.trim() || e.target.dataset.f === '2') commitText(e.target.value) }} onFocus={(e) => { e.target.dataset.f = '2' }} />
        )}
        {readOnly && <div className="board-badge">👀 Lecture seule{board.settings.locked ? ' · tableau verrouillé' : ''}</div>}
        {board.settings.follow && !isHost && <div className="board-badge follow">🎯 Vous suivez l’animateur</div>}
      </div>

      <div className="board-bottom">
        <div className="board-pages">
          <button type="button" className="board-tool" disabled={idx <= 0} onClick={() => goto(board.pages[idx - 1].id)} aria-label="Page précédente">◀</button>
          <button type="button" className="board-page-label" onClick={() => setPanel(panel === 'pages' ? null : 'pages')}>{idx + 1} / {board.pages.length}{page.label ? ` · ${page.label}` : ''}</button>
          <button type="button" className="board-tool" disabled={idx >= board.pages.length - 1} onClick={() => goto(board.pages[idx + 1].id)} aria-label="Page suivante">▶</button>
          {canDraw && <button type="button" className="board-tool" onClick={() => addPage(page.background)} title="Nouvelle page" aria-label="Nouvelle page">＋</button>}
        </div>
        <div className="board-actions">
          {canDraw && <select className="board-select" value={page.background} onChange={(e) => setBackground(e.target.value)} aria-label="Fond de la page">
            {Object.entries(BACKGROUNDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          {canDraw && <label className="btn btn-sm board-import">{busy ? <span className="spinner" /> : '📄 Importer'}
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,.docx" hidden onChange={(e) => { importFile(e.target.files[0]); e.target.value = '' }} /></label>}
          <button type="button" className="btn btn-sm" onClick={exportPng}>🖼 PNG</button>
          <button type="button" className="btn btn-sm" onClick={exportPdf} disabled={busy}>📑 PDF</button>
          {isHost && <button type="button" className={`btn btn-sm ${panel === 'people' ? 'btn-primary' : ''}`} onClick={() => setPanel(panel === 'people' ? null : 'people')}>👥 Contrôles</button>}
          {isHost && <button type="button" className="btn btn-sm btn-ghost" onClick={() => window.confirm('Effacer toute la page pour tout le monde ?') && commit('clear', {})}>🧹 Effacer la page</button>}
        </div>
      </div>
      {error && <div className="alert alert-error board-msg" onClick={() => setError(null)}>{error}</div>}
      {info && <div className="alert alert-ok board-msg" onClick={() => setInfo(null)}>{info}</div>}

      {panel === 'kits' && canDraw && (
        <div className="board-panel kit-panel">
          <div className="board-panel-head"><strong>🧰 Kits par matière</strong><button className="btn btn-ghost btn-sm" onClick={() => setPanel(null)}>✕</button></div>
          <div className="kit-row" role="tablist" aria-label="Matière du kit">
            {KIT_SUBJECTS.map((k) => (
              <button key={k.slug} type="button" role="tab" aria-selected={kitSubject === k.slug} className={`chip ${kitSubject === k.slug ? 'active' : ''}`} onClick={() => setKitSubject(k.slug)}>{k.label}</button>
            ))}
          </div>
          {kitSubject === 'math' && (
            <form className="kit-panel" onSubmit={insertPlot}>
              <span className="kit-title">Tracer une fonction</span>
              <label className="row" style={{ gap: '.35rem' }}>f(x) =<input className="input" value={plot.expr} maxLength={120} onChange={(e) => setPlot({ ...plot, expr: e.target.value })} placeholder="x^2 - 2, sin(x), ln(x), exp(-x)…" aria-label="Expression de f(x)" /></label>
              <div className="kit-row">
                {['xmin', 'xmax', 'ymin', 'ymax'].map((k) => (
                  <label key={k} className="row" style={{ gap: '.2rem', fontSize: '.8rem' }}>{k.replace('min', ' min').replace('max', ' max')}
                    <input className="input" style={{ width: 64 }} inputMode="decimal" value={plot[k]} onChange={(e) => setPlot({ ...plot, [k]: e.target.value })} /></label>
                ))}
              </div>
              <div><button className="btn btn-primary btn-sm">📈 Tracer</button></div>
            </form>
          )}
          <span className="kit-title">Modèles</span>
          <div className="kit-row">
            {KIT_SUBJECTS.find((k) => k.slug === kitSubject).items.map((it) => (
              <button key={it.id} type="button" className="kit-btn" onClick={() => insertKit(it)}>{it.label}</button>
            ))}
          </div>
          <p className="faint" style={{ margin: 0, fontSize: '.78rem' }}>Le modèle est ajouté au centre de la vue, avec la couleur choisie. Tout le monde le voit en direct.</p>
        </div>
      )}
      {panel === 'pages' && (
        <div className="board-panel">
          <div className="board-panel-head"><strong>Pages</strong><button className="btn btn-ghost btn-sm" onClick={() => setPanel(null)}>✕</button></div>
          <ol className="board-page-list">
            {board.pages.map((p, i) => (
              <li key={p.id}><button className={p.id === page.id ? 'on' : ''} onClick={() => goto(p.id)}>{i + 1}. {p.label || BACKGROUNDS[p.background]}</button></li>
            ))}
          </ol>
          {isHost && board.pages.length > 1 && <button className="btn btn-sm btn-ghost" onClick={() => window.confirm('Supprimer cette page ?') && deletePage()}>🗑 Supprimer la page {idx + 1}</button>}
        </div>
      )}
      {panel === 'people' && isHost && (
        <div className="board-panel">
          <div className="board-panel-head"><strong>Contrôles de l’animateur</strong><button className="btn btn-ghost btn-sm" onClick={() => setPanel(null)}>✕</button></div>
          <label className="row"><input type="checkbox" checked={board.settings.students_can_draw} onChange={(e) => settings({ students_can_draw: e.target.checked })} />Tout le monde peut écrire</label>
          <label className="row"><input type="checkbox" checked={board.settings.locked} onChange={(e) => settings({ locked: e.target.checked })} />🔒 Verrouiller (moi seul)</label>
          <label className="row"><input type="checkbox" checked={board.settings.follow} onChange={(e) => settings({ follow: e.target.checked, presenter_page: page.id })} />🎯 Les participants suivent ma page</label>
          {(board.members || []).filter((m) => m.role !== 'teacher').length > 0 && <>
            <p className="faint" style={{ margin: '.4rem 0 .2rem' }}>Autoriser individuellement :</p>
            <ul className="board-people">
              {board.members.filter((m) => m.role !== 'teacher').map((m) => {
                const on = board.settings.drawers.includes(m.id)
                return <li key={m.id}><label className="row"><input type="checkbox" checked={on} onChange={() => settings({ drawers: on ? board.settings.drawers.filter((x) => x !== m.id) : [...board.settings.drawers, m.id] })} />{m.name}</label></li>
              })}
            </ul></>}
          {cursorList.length > 0 && <p className="faint">En ce moment sur cette page : {cursorList.map(([, c]) => c.name).join(', ')}</p>}
        </div>
      )}
    </div>
  )
}
