import type { EditorNote } from '@voxsplit/score-core'
import { heldBeats, type ScoreDocument } from '@voxsplit/score-core'

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'

  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => { link.remove(); URL.revokeObjectURL(url) }, 1000)
}

function writeVarLen(value: number): number[] {
  let buffer = value & 0x7f
  const out: number[] = []
  while ((value >>= 7) > 0) {
    buffer <<= 8
    buffer |= 0x80 | (value & 0x7f)
  }
  while (true) {
    out.push(buffer & 0xff)
    if (buffer & 0x80) buffer >>= 8
    else break
  }
  return out
}

function midiNote(note: EditorNote): number {
  const stepSemi: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
  return (stepSemi[note.step] || 0) + note.alter + (note.octave + 1) * 12
}

export function buildMidi(score: ScoreDocument): Uint8Array {
  const divisionsPerBeat = 480
  const events: { tick: number; bytes: number[]; order: number }[] = []
  let tick = 0
  let elapsed = 0

  for (const measure of score.measuresList()) {
    for (const note of measure.notes) {

      elapsed += heldBeats(note)
      const end = Math.round(elapsed * divisionsPerBeat)
      if (note.kind === 'note') {
        const midi = midiNote(note)
        events.push({ tick, bytes: [0x90, Math.min(127, midi), 90], order: 0 })
        events.push({ tick: end, bytes: [0x80, Math.min(127, midi), 0], order: -1 })
      }
      tick = end
    }
  }
  events.push({ tick, bytes: [0xff, 0x2f, 0x00], order: 0 })
  events.sort((a, b) => a.tick - b.tick || a.order - b.order)

  const track: number[] = []
  let lastTick = 0
  for (const event of events) {
    const delta = event.tick - lastTick
    lastTick = event.tick
    track.push(...writeVarLen(delta), ...event.bytes)
  }
  const trackLength = track.length
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, 0x00, 0x01, 0x01, 0xe0,
  ]
  const trackHeader = [0x4d, 0x54, 0x72, 0x6b,
    (trackLength >>> 24) & 0xff, (trackLength >>> 16) & 0xff, (trackLength >>> 8) & 0xff, trackLength & 0xff]
  return new Uint8Array([...header, ...trackHeader, ...track])
}

export function exportMidi(score: ScoreDocument) {
  download(new Blob([buildMidi(score) as BlobPart], { type: 'audio/midi' }), `${score.score.title || 'score'}.mid`)
}

const SVG_STYLE_PROPS = [
  'fill', 'fill-opacity', 'fill-rule',
  'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'paint-order',
  'opacity', 'visibility', 'display',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
  'text-anchor', 'dominant-baseline', 'alignment-baseline', 'letter-spacing', 'word-spacing',
]

const EXPORT_DROP_SELECTORS = [
  '[data-empty-melody] .melody-bar', '[data-empty-melody] .tab-system-bracket',
  '.melody-empty', '.melody-cursor', '.tab-chord-frame:not(.tab-chord-frame-set)',
  '.measure-select-bg', '.studio-input-cursor', '.tab-chord-card-active',
  '.staff-slot-band', '.staff-header-hit', '.note-hit', '.staff-placeholder-hit',
  '.staff-placeholder', '.studio-text-placeholders', '.studio-add-line',
  '.staff-lyric-del', '.staff-repeat-term-box',

  '.staff-lyric-band',

  '.studio-empty-dash', '.studio-empty-hit', '.empty-beat', '.note-select-box',

  '.chord-empty-cell', '.chord-cell-selected', '.chord-melody-bg', '.chord-input-cursor', '.note-chord-active', '.chord-play-bg',
  '.tab-slot-cursor', '.tab-note-select', '.tab-note-selection', '.tab-play-box',
]

const EMBEDDABLE_FONTS: Record<string, { url: string; format: string; italic?: string }> = {
  VoxScoreSymbols: { url: new URL('./VoxScoreSymbols.woff2',import.meta.url).href,format:'woff2' },
}
const fontBase64Cache = new Map<string, Promise<string>>()

async function fontBase64(url: string): Promise<string> {
  let task = fontBase64Cache.get(url)
  if (!task) {
    task = (async () => {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`字体加载失败：${url}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(binary)
    })()
    fontBase64Cache.set(url, task)
    void task.catch(() => fontBase64Cache.delete(url))
  }
  return task
}

async function embedFontCss(clone: SVGSVGElement): Promise<string> {
  const used = new Set<string>()
  clone.querySelectorAll('text,tspan').forEach(node => {
    const value = (node as SVGElement).style.getPropertyValue('font-family') || node.getAttribute('font-family') || ''
    value.split(',').forEach(family => used.add(family.trim().replace(/^['"]|['"]$/g, '')))
  })
  const chunks: string[] = []
  for (const family of used) {
    const font = EMBEDDABLE_FONTS[family]
    if (!font) continue
    try {
      const data = await fontBase64(font.url)
      if (font.italic) {
        const italic = await fontBase64(font.italic)
        chunks.push(`@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${italic}) format('woff2');font-weight:400;font-style:italic;}`)
      }
      const mime = font.format === 'woff2' ? 'font/woff2' : 'font/ttf'
      chunks.push(`@font-face{font-family:'${family}';src:url(data:${mime};base64,${data}) format('${font.format}');font-weight:400;font-style:normal;}`)
    } catch {

    }
  }
  return chunks.join('')
}

function inlineComputedStyles(source: Element, clone: Element) {
  const sourceNodes = [source, ...Array.from(source.querySelectorAll('*'))]
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll('*'))]
  const count = Math.min(sourceNodes.length, cloneNodes.length)
  for (let i = 0; i < count; i++) {
    const from = sourceNodes[i]
    const to = cloneNodes[i] as SVGElement
    if (!to || typeof to.style === 'undefined') continue

    if (from.tagName.toLowerCase() === 'foreignobject' || from.closest('foreignObject')) continue
    const computed = window.getComputedStyle(from)
    if (computed.display === 'none') continue
    for (const prop of SVG_STYLE_PROPS) {
      const value = computed.getPropertyValue(prop)
      if (value) to.style.setProperty(prop, value)
    }
  }
}

export async function serializeScoreSvg(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')

  inlineComputedStyles(svg, clone)

  clone.querySelectorAll('*').forEach(node => {
    const style = (node as SVGElement).style
    if (!style) return
    for (const prop of ['fill', 'stroke'] as const) {
      if (style.getPropertyValue(prop) === 'rgb(21, 101, 239)') style.setProperty(prop, '#111827')
    }
    for (const prop of ['fill', 'stroke']) {
      if (node.getAttribute(prop) === '#1565ef') node.setAttribute(prop, '#111827')
    }
  })

  const sourceCells = Array.from(svg.querySelectorAll('foreignObject.staff-lyric-cell'))
  const cloneCells = Array.from(clone.querySelectorAll('foreignObject.staff-lyric-cell'))
  cloneCells.forEach((cell, index) => {
    const value = (sourceCells[index]?.querySelector('input') as HTMLInputElement | null)?.value || ''
    if (!value) { cell.remove(); return }
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')

    text.setAttribute('x', String(Number(cell.getAttribute('x')) + 1))
    text.setAttribute('y', String(Number(cell.getAttribute('y')) + 17))
    text.setAttribute('text-anchor', 'start')
    text.setAttribute('fill', '#3d3d3d')
    text.setAttribute('font-size', '14')
    text.setAttribute('font-family', "'Songti SC', 'SimSun', serif")
    text.textContent = value
    cell.replaceWith(text)
  })
  for (const selector of EXPORT_DROP_SELECTORS) clone.querySelectorAll(selector).forEach(node => node.remove())
  const fontCss = await embedFontCss(clone)
  if (fontCss) {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = fontCss
    clone.insertBefore(style, clone.firstChild)
  }
  const width = Number.parseInt(clone.getAttribute('width') || '1140', 10)
  const height = Math.ceil(Number.parseFloat(clone.getAttribute('height') || '400'))
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  const xml = new XMLSerializer().serializeToString(clone)
  return { xml, width, height }
}

async function svgToCanvas(svg: SVGSVGElement, scale = 2) {
  const { xml, width, height } = await serializeScoreSvg(svg)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('SVG 转图片失败'))
      image.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(scale, scale)
    ctx.drawImage(image, 0, 0)
    return { canvas, width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function svgToPng(svg: SVGSVGElement, scale = 2): Promise<{ blob: Blob; width: number; height: number }> {
  const { canvas, width, height } = await svgToCanvas(svg, scale)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG 生成失败')
  return { blob, width, height }
}

export async function exportPng(svg: SVGSVGElement, title: string) {
  const { blob } = await svgToPng(svg)
  download(blob, `${title || 'score'}.png`)
}

async function layoutPages(svg: SVGSVGElement, score: ScoreDocument, pageBreaks: number[]) {
  const scale = 2
  const { canvas, width, height } = await svgToCanvas(svg, scale)
  const { jsPDF } = await import('jspdf')
  const format = score.score.style.paper.toLowerCase() as 'a4' | 'letter'
  const margin = 24
  const portrait = new jsPDF({ orientation: 'portrait', unit: 'pt', format })
  const shortEdge = portrait.internal.pageSize.getWidth() - margin * 2
  const longEdge = portrait.internal.pageSize.getHeight() - margin * 2
  // Only rotate a short score if the entire canvas fits the printable area.
  const pdf = height * longEdge <= width * shortEdge
    ? new jsPDF({ orientation: 'landscape', unit: 'pt', format })
    : portrait
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  // The baseline midpoint can cross lyrics or an annotation. Snap explicit
  // breaks to clear scanlines before sizing pages, just like automatic breaks.
  const context = canvas.getContext('2d')
  const clearBreak = (target: number, low: number, high: number) => {
    const from = Math.max(0, Math.ceil(low * scale), Math.floor(target * scale) - 68)
    const to = Math.min(canvas.height, Math.floor(high * scale), Math.ceil(target * scale) + 68)
    if (!context || to <= from) return target
    const pixels = new Uint32Array(context.getImageData(0, from, canvas.width, to - from).data.buffer)
    let best = Infinity, clear = 0, result = target
    for (let y = from; y < to; y++) {
      const row = (y - from) * canvas.width
      let x = row + 1
      while (x < row + canvas.width && pixels[x] === pixels[row]) x++
      clear = x === row + canvas.width ? clear + 1 : 0
      const distance = Math.abs(y - 4 - target * scale)
      if (clear >= 9 && distance < best) {
        result = (y - 4) / scale
        best = distance
      }
    }
    return result
  }
  const requested = [...new Set(pageBreaks.filter(y => y > 1 && y < height - 1))].sort((a, b) => a - b)
  const cuts = requested.map((y, i) => clearBreak(y, ((requested[i-1] ?? 0) + y) / 2, (y + (requested[i+1] ?? height)) / 2))
  const printableWidth = pageWidth - margin * 2
  // Keep explicit page groups intact when a modest reduction is sufficient.
  const boundaries = [0, ...cuts, height]
  const longest = Math.max(...boundaries.slice(1).map((end, i) => end - boundaries[i]))
  const fittedWidth = width * (pageHeight - margin * 2 - 1) / longest
  const imgWidth = boundaries.length > 2 && fittedWidth >= printableWidth * 0.85
    ? Math.min(printableWidth, fittedWidth) : printableWidth

  const unitToPt = imgWidth / width
  const capacity = (pageHeight - margin * 2) / unitToPt

  const byId = new Map<string, number>()
  score.partsList().forEach(part => part.measures.forEach((m, i) => byId.set(m.id, i)))
  const bounds = new Map<number, { top: number; bottom: number }>()
  for (const group of svg.querySelectorAll<SVGGElement>('g[data-measure-id], .chord-score > g[data-chord-measure]')) {
    const index = byId.get(group.dataset.measureId || group.dataset.chordMeasure || '')
    if (index === undefined) continue

    const lines = Array.from(group.querySelectorAll<SVGLineElement>('.staff-line'))
    const ys = lines.map(line => line.y1.baseVal.value)
    const box = ys.length ? { y: Math.min(...ys), height: Math.max(...ys) - Math.min(...ys) } : group.getBBox()
    if (!box.height) continue
    const prior = bounds.get(index)
    bounds.set(index, { top: Math.min(prior?.top ?? height, box.y), bottom: Math.max(prior?.bottom ?? 0, box.y + box.height) })
  }
  const gaps: number[] = []
  let lastBottom = 0
  for (const band of [...bounds.values()].sort((a, b) => a.top - b.top)) {
    if (lastBottom && band.top > lastBottom + 4) gaps.push(Math.round((band.top + lastBottom) / 2))
    lastBottom = Math.max(lastBottom, band.bottom)
  }
  const ranges: [number, number][] = []
  let top = 0
  for (let guard = 0; guard < 512 && top < height - 0.5; guard++) {
    let bottom = Math.min(height, top + capacity)
    const cut = cuts.find(y => y > top + 1 && y <= bottom)
    if (cut) bottom = cut
    else if (bottom < height) {
      const gap = gaps.filter(y => y > top + 1 && y <= bottom).at(-1)
      if (gap) bottom = clearBreak(gap, top + 0.5, top + capacity)
    }
    if (bottom <= top) bottom = Math.min(height, top + capacity)
    ranges.push([top, bottom])
    top = bottom
  }

  return { pdf, canvas, scale, pageWidth, pageHeight, margin, imgWidth, unitToPt, ranges }
}

export async function exportPdf(svg: SVGSVGElement, score: ScoreDocument, pageBreaks: number[] = []) {
  const { pdf, canvas, scale, pageWidth, pageHeight, margin, imgWidth, unitToPt, ranges } = await layoutPages(svg, score, pageBreaks)
  const watermark = score.score.style.watermark
  for (let index = 0; index < ranges.length; index++) {
    const [start, end] = ranges[index]
    if (index > 0) pdf.addPage()
    if (watermark) {
      pdf.setFontSize(48)
      pdf.setTextColor(220, 220, 220)
      pdf.text(watermark, pageWidth / 2, pageHeight / 2, { align: 'center', angle: 30 })
      pdf.setTextColor(0, 0, 0)
    }

    const sliceHeight = Math.max(1, Math.round(end * scale) - Math.round(start * scale))
    const slice = document.createElement('canvas')
    slice.width = canvas.width
    slice.height = sliceHeight
    const ctx = slice.getContext('2d')
    if (!ctx) throw new Error('浏览器不支持 Canvas 2D')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, slice.width, slice.height)
    ctx.drawImage(canvas, 0, Math.round(start * scale), canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight)

    pdf.addImage(slice.toDataURL('image/png'), 'PNG', (pageWidth - imgWidth) / 2, margin, imgWidth, (end - start) * unitToPt, undefined, 'FAST')
  }
  if (score.score.style.showPageNumber) {
    for (let index = 0; index < ranges.length; index++) {
      pdf.setPage(index + 1)
      pdf.setFontSize(10)
      pdf.text(`${index + 1} / ${ranges.length}`, pageWidth - margin, pageHeight - 10, { align: 'right' })
    }
  }
  pdf.save(`${score.score.title || 'score'}.pdf`)
  return ranges.length
}

function writeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  writeString(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeString(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export function buildAudioWav(score: ScoreDocument, bpm = 100, transpose = 0): Blob {
  const sampleRate = 22050
  const beatSec = 60 / bpm
  const totalBeats = score.allNotes().reduce((sum, n) => sum + heldBeats(n), 0)
  const totalSamples = Math.ceil(totalBeats * beatSec * sampleRate) + sampleRate
  const data = new Float32Array(totalSamples)
  let beat = 0
  for (const note of score.allNotes()) {
    if (note.kind === 'note') {

      const midi = score.soundingMidiOf(note) + transpose
      const freq = 440 * Math.pow(2, (midi - 69) / 12)
      const startSample = Math.floor(beat * beatSec * sampleRate)
      const lengthSamples = Math.floor(heldBeats(note) * beatSec * sampleRate * 0.9)
      for (let i = 0; i < lengthSamples && startSample + i < data.length; i++) {
        const t = i / sampleRate
        const envelope = Math.min(1, t * 20) * Math.exp(-t * 2)
        data[startSample + i] += 0.25 * envelope * Math.sin(2 * Math.PI * freq * t)
      }
    }
    beat += heldBeats(note)
  }
  return writeWav(data, sampleRate)
}

export function exportAudioWav(score: ScoreDocument, bpm = 100) {
  download(buildAudioWav(score, bpm), `${score.score.title || 'score'}.wav`)
}

export function buildPartXml(score: ScoreDocument, partId: string): string {
  const clone = score.doc.cloneNode(true) as Document
  Array.from(clone.getElementsByTagName('part'))
    .filter(part => part.getAttribute('id') !== partId)
    .forEach(part => part.remove())
  Array.from(clone.getElementsByTagName('score-part'))
    .filter(part => part.getAttribute('id') !== partId)
    .forEach(part => part.remove())
  return new XMLSerializer().serializeToString(clone)
}

export function exportPart(score: ScoreDocument, partId: string) {
  download(new Blob([buildPartXml(score, partId)], { type: 'application/xml' }), `${score.score.title || 'score'}-${score.getPart(partId)?.name || partId}.musicxml`)
}

export async function exportPrint(score: ScoreDocument, svg?: SVGSVGElement | null, pageBreaks: number[] = []) {
  if (!svg) throw new Error('未找到谱面')
  const w = window.open('', '_blank')
  if (!w) throw new Error('请允许打开打印窗口')
  const doc = w.document
  doc.title = score.score.title || 'score'
  try {
    const { canvas, scale, pageWidth, pageHeight, margin, imgWidth, ranges } = await layoutPages(svg, score, pageBreaks)
    if (w.closed || w.document !== doc) return
    const style = doc.createElement('style')
    style.textContent = `
      @page { size: ${pageWidth}pt ${pageHeight}pt; margin: 0 }
      body { margin: 0 }
      section { position: relative; box-sizing: border-box; width: ${pageWidth}pt;
        height: ${pageHeight - 1}pt; padding: ${margin}pt; break-inside: avoid }
      section + section { break-before: page }
      canvas { display: block; margin: 0 auto; width: ${imgWidth}pt; height: auto }
      small { position: absolute; bottom: 8pt; right: ${margin}pt; font: 10pt sans-serif }
    `
    doc.head.appendChild(style)
    for (const [index, [start, end]] of ranges.entries()) {
      const section = doc.createElement('section')
      const slice = doc.createElement('canvas')
      slice.width = canvas.width
      slice.height = Math.round(end * scale) - Math.round(start * scale)
      const context = slice.getContext('2d')
      if (!context) throw new Error('浏览器不支持 Canvas 2D')
      context.drawImage(canvas, 0, -Math.round(start * scale))
      section.appendChild(slice)
      if (score.score.style.showPageNumber) {
        const number = doc.createElement('small')
        number.textContent = `${index + 1} / ${ranges.length}`
        section.appendChild(number)
      }
      doc.body.appendChild(section)
    }
    w.addEventListener('afterprint', () => { if (!w.closed && w.document === doc) w.close() }, { once: true })
    w.print()
  } catch (error) {
    if (!w.closed && w.document === doc) w.close()
    throw error
  }
}
