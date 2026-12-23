// Ilmova Board: pure helpers shared by the editor, the call view and the exports.
// Board space is 1600 x 1000; the screen is just a scaled view of it.
export const W = 1600
export const H = 1000

export const COLORS = ['#f8fafc', '#0f172a', '#818cf8', '#3b82f6', '#a855f7', '#ec4899', '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#92400e']
export const BACKGROUNDS = { blank: 'Blanc', grid: 'Quadrillage', lines: 'Lignes', dots: 'Points', dark: 'Ardoise' }

/** Replays a page's operations: which drawings are visible, and where (after moves).
 *  An undone operation simply does not count (an undone stroke disappears, an undone erase or
 *  clear no longer hides anything). */
export function visibleOps(ops) {
  const undone = new Set(ops.filter((o) => o.kind === 'undo').map((o) => o.data.target))
  const hidden = new Set()
  const offset = {}
  const drawn = []
  for (const op of ops) {
    if (op.kind === 'undo' || undone.has(op.id)) continue
    if (op.kind === 'erase') op.data.ids.forEach((id) => hidden.add(id))
    else if (op.kind === 'clear') drawn.forEach((o) => hidden.add(o.id))
    else if (op.kind === 'move') op.data.ids.forEach((id) => { const o = offset[id] || [0, 0]; offset[id] = [o[0] + op.data.dx, o[1] + op.data.dy] })
    else drawn.push(op)
  }
  return drawn.filter((o) => !hidden.has(o.id)).map((o) => (offset[o.id] ? { ...o, dx: offset[o.id][0], dy: offset[o.id][1] } : o))
}

export function drawBackground(ctx, kind, w = W, h = H) {
  ctx.save()
  ctx.fillStyle = kind === 'dark' ? '#0f2a24' : '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = kind === 'dark' ? 'rgba(255,255,255,.08)' : 'rgba(15,23,42,.10)'
  ctx.fillStyle = 'rgba(15,23,42,.22)'
  ctx.lineWidth = 1
  if (kind === 'grid') {
    for (let x = 40; x < w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
    for (let y = 40; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
  } else if (kind === 'lines') {
    for (let y = 60; y < h; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
  } else if (kind === 'dots') {
    for (let x = 40; x < w; x += 40) for (let y = 40; y < h; y += 40) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill() }
  }
  ctx.restore()
}

export function drawImageContain(ctx, img, w = W, h = H) {
  if (!img || !img.width) return
  const s = Math.min(w / img.width, h / img.height)
  const iw = img.width * s; const ih = img.height * s
  ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih)
}

function strokePath(ctx, pts) {
  ctx.beginPath()
  if (pts.length === 1) { ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); return }
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2; const my = (pts[i][1] + pts[i + 1][1]) / 2
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
  }
  const last = pts[pts.length - 1]
  ctx.lineTo(last[0], last[1])
  ctx.stroke()
}

export function drawOp(ctx, op, selected = false) {
  const d = op.data
  ctx.save()
  if (op.dx || op.dy) ctx.translate(op.dx || 0, op.dy || 0)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  if (op.kind === 'stroke') {
    ctx.strokeStyle = d.color; ctx.lineWidth = d.size
    if (d.tool === 'highlighter') { ctx.globalAlpha = 0.35; ctx.lineWidth = d.size * 3; ctx.lineCap = 'square' }
    if (d.tool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = '#000'; ctx.lineWidth = d.size * 4 }
    strokePath(ctx, d.points)
  } else if (op.kind === 'shape') {
    ctx.strokeStyle = d.color; ctx.lineWidth = d.size
    const { x1, y1, x2, y2 } = d
    ctx.beginPath()
    if (d.shape === 'line' || d.shape === 'arrow') {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
      if (d.shape === 'arrow') {
        const a = Math.atan2(y2 - y1, x2 - x1); const l = 14 + d.size * 3
        ctx.beginPath(); ctx.moveTo(x2, y2)
        ctx.lineTo(x2 - l * Math.cos(a - 0.45), y2 - l * Math.sin(a - 0.45))
        ctx.lineTo(x2 - l * Math.cos(a + 0.45), y2 - l * Math.sin(a + 0.45))
        ctx.closePath(); ctx.fillStyle = d.color; ctx.fill()
      }
    } else {
      if (d.shape === 'rect') ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
      else if (d.shape === 'ellipse' || d.shape === 'circle') {
        const rx = Math.abs(x2 - x1) / 2; const ry = d.shape === 'circle' ? rx : Math.abs(y2 - y1) / 2
        ctx.ellipse((x1 + x2) / 2, d.shape === 'circle' ? y1 + Math.sign(y2 - y1 || 1) * rx : (y1 + y2) / 2, rx, ry, 0, 0, Math.PI * 2)
      } else if (d.shape === 'triangle') {
        ctx.moveTo((x1 + x2) / 2, Math.min(y1, y2)); ctx.lineTo(Math.max(x1, x2), Math.max(y1, y2)); ctx.lineTo(Math.min(x1, x2), Math.max(y1, y2)); ctx.closePath()
      }
      if (d.fill) { ctx.fillStyle = d.fill; ctx.globalAlpha = 0.35; ctx.fill(); ctx.globalAlpha = 1 }
      ctx.stroke()
    }
  } else if (op.kind === 'text') {
    ctx.fillStyle = d.color
    ctx.font = `600 ${d.size}px Inter, system-ui, sans-serif`
    ctx.textBaseline = 'top'
    d.text.split('\n').forEach((line, i) => ctx.fillText(line, d.x, d.y + i * d.size * 1.25))
  }
  if (selected) {
    const b = bbox(op)
    ctx.setLineDash([8, 6]); ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 2; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    ctx.strokeRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16)
  }
  ctx.restore()
}

export function bbox(op) {
  const d = op.data
  if (op.kind === 'stroke') {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    for (const [x, y] of d.points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    const m = d.size * (d.tool === 'highlighter' ? 1.5 : 0.5)
    return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m }
  }
  if (op.kind === 'shape') return { x: Math.min(d.x1, d.x2), y: Math.min(d.y1, d.y2), w: Math.abs(d.x2 - d.x1), h: Math.abs(d.y2 - d.y1) }
  if (op.kind === 'text') {
    const lines = d.text.split('\n')
    return { x: d.x, y: d.y, w: Math.max(...lines.map((l) => l.length)) * d.size * 0.56, h: lines.length * d.size * 1.25 }
  }
  return { x: 0, y: 0, w: 0, h: 0 }
}

const distSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax; const dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Topmost visible drawing under the point (board coordinates), within `tol` units. */
export function hitTest(ops, x, y, tol = 10) {
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i]; const d = op.data
    const px = x - (op.dx || 0); const py = y - (op.dy || 0)
    if (op.kind === 'stroke' && d.tool !== 'eraser') {
      const r = tol + d.size * (d.tool === 'highlighter' ? 1.5 : 0.5)
      for (let k = 0; k < d.points.length; k++) {
        const a = d.points[k]; const b = d.points[k + 1] || a
        if (distSeg(px, py, a[0], a[1], b[0], b[1]) <= r) return op
      }
    } else if (op.kind === 'shape') {
      if (d.shape === 'line' || d.shape === 'arrow') { if (distSeg(px, py, d.x1, d.y1, d.x2, d.y2) <= tol + d.size) return op } else {
        const b = bbox(op)
        if (px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol) return op
      }
    } else if (op.kind === 'text') {
      const b = bbox(op)
      if (px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol) return op
    }
  }
  return null
}

/** Douglas-Peucker light: drops points closer than `min` to the previous one (smaller payloads). */
export function simplify(points, min = 1.5) {
  if (points.length < 3) return points
  const out = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const p = out[out.length - 1]
    if (Math.hypot(points[i][0] - p[0], points[i][1] - p[1]) >= min) out.push(points[i])
  }
  out.push(points[points.length - 1])
  return out
}

/** Renders one page (background + imported image + drawings) to a canvas, for export or capture. */
export function renderPage(canvas, { background, image, ops, scale = 1 }) {
  canvas.width = W * scale; canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  drawBackground(ctx, background)
  if (image) drawImageContain(ctx, image)
  const layer = document.createElement('canvas')
  layer.width = W * scale; layer.height = H * scale
  const lc = layer.getContext('2d')
  lc.setTransform(scale, 0, 0, scale, 0, 0)
  visibleOps(ops).forEach((op) => drawOp(lc, op))
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(layer, 0, 0)
  return canvas
}

/** A minimal, valid PDF with one JPEG per page (no library, nothing sent anywhere). */
export function jpegsToPdf(jpegs, pageW = 842, pageH = 526) {
  const enc = new TextEncoder()
  const parts = []; const offsets = []; let length = 0
  const push = (chunk) => { const b = typeof chunk === 'string' ? enc.encode(chunk) : chunk; parts.push(b); length += b.length }
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push('\nendobj\n') }
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  const n = jpegs.length
  const kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'))
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`))
  jpegs.forEach(({ bytes, width, height }, i) => {
    const page = 3 + i * 3; const img = page + 1; const content = page + 2
    const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im${i} Do Q`
    obj(page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${img} 0 R >> >> /Contents ${content} 0 R >>`))
    obj(img, () => { push(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`); push(bytes); push('\nendstream') })
    obj(content, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
  })
  const xref = length
  const total = 3 + n * 3
  push(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' })
}

export async function canvasToJpeg(canvas, quality = 0.9) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }
}

export function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return }
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

export function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
