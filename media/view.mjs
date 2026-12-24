import {
  gap,
  canvasBudget,
  pageLimit,
  geometry,
  pageAt,
  viewportPages,
  trimCache,
  historyStack,
} from './reader.mjs'
import { createFind } from './find.mjs'

const vscode = acquireVsCodeApi()
const vendor = document.body.dataset.vendor
const main = document.querySelector('main')
const get = (id) => document.getElementById(id)
const paper = get('paper')
const report = (error) => vscode.postMessage({ type: 'error', message: String(error) })
let pdfjs,
  worker,
  pdf,
  pages = [],
  zoom = 'width',
  current = 1,
  serial = 0,
  loading,
  pending
const history = historyStack()
const cache = new Set()
const find = createFind(
  get,
  (n) => navigate({ page: n }, false, true),
  () => layout(),
)
const narrow = matchMedia('(max-width: 650px)')

function position() {
  if (!pages.length) return { page: 1, y: 0, x: 0 }
  const p = pages[pageAt(pages, main.scrollTop + gap)]
  return { page: p.n, y: (main.scrollTop + gap - p.top) / p.scale, x: main.scrollLeft / p.scale }
}
function go(at, highlight = false) {
  const p = pages[Math.max(1, Math.min(pages.length, Math.round(at.page))) - 1]
  if (!p) return
  if (!main.clientHeight) {
    deferred = { at, highlight }
    return
  }
  deferred = undefined
  const offset = (at.y || 0) * p.scale
  main.scrollTop = p.top + offset - (highlight ? main.clientHeight * 0.35 : gap)
  main.scrollLeft = (at.x || 0) * p.scale
  if (highlight) {
    if (marker) marker.remove()
    const m = document.createElement('mark')
    marker = m
    m.style.top = p.top + offset - 9 + 'px'
    paper.append(m)
    setTimeout(() => m.remove(), 2600)
  }
  scroll()
}
let marker, deferred
function buttons() {
  get('back').disabled = !history.canBack
  get('forward').disabled = !history.canForward
}
function navigate(at, highlight = false, search = false) {
  if (!pages.length) return
  if (!search) find.cancelJump()
  marker?.remove()
  history.push(position())
  go(at, highlight)
  buttons()
}
function move(back) {
  const at = history.move(back, position())
  if (at) {
    find.cancelJump()
    marker?.remove()
    go(at)
  }
  buttons()
}
async function destination(dest, doc) {
  if (typeof dest === 'string') dest = await doc.getDestination(dest)
  if (!Array.isArray(dest) || doc !== pdf) return
  const index = Number.isInteger(dest[0]) ? dest[0] : await doc.getPageIndex(dest[0])
  if (doc !== pdf || !pages[index]) return
  const kind = dest[1]?.name
  const top = kind === 'XYZ' ? dest[3] : kind === 'FitH' || kind === 'FitBH' ? dest[2] : null
  const y = Number.isFinite(top)
    ? (await doc.getPage(index + 1)).getViewport({ scale: 1 }).convertToViewportPoint(0, top)[1]
    : 0
  if (doc === pdf) navigate({ page: index + 1, y }, Number.isFinite(top))
}

const tree = get('tree')
function outlineRows(items, parent, doc, depth = 0) {
  for (const item of items) {
    const row = document.createElement('div')
    row.className = 'row'
    row.style.paddingLeft = Math.min(depth, 6) * 12 + 'px'
    const title = document.createElement('button')
    title.textContent = item.title || 'Untitled'
    title.className = 'title'
    parent.append(row)
    if (item.items?.length) {
      const sub = document.createElement('div')
      const toggle = document.createElement('button')
      toggle.className = 'toggle'
      toggle.setAttribute('aria-label', 'Toggle ' + title.textContent)
      function expand(open) {
        toggle.textContent = open ? '⌄' : '›'
        toggle.setAttribute('aria-expanded', String(open))
        sub.hidden = !open
        if (open && !sub.childElementCount) outlineRows(item.items, sub, doc, depth + 1)
      }
      expand(depth === 0 && item.count >= 0)
      toggle.onclick = () => expand(sub.hidden)
      if (!item.dest) title.onclick = toggle.onclick
      row.append(toggle)
      parent.append(sub)
    } else title.style.marginLeft = '19px'
    if (item.dest)
      title.onclick = () => {
        tree.querySelector('[aria-current]')?.removeAttribute('aria-current')
        title.setAttribute('aria-current', 'true')
        if (narrow.matches) openTree(false)
        destination(item.dest, doc).catch(report)
      }
    else if (!item.items?.length) title.disabled = true
    row.append(title)
  }
}
async function outline(doc) {
  tree.replaceChildren()
  if (!doc || tree.hidden) return
  const heading = document.createElement('h2')
  heading.textContent = 'Outline'
  tree.append(heading)
  const items = await doc.getOutline()
  if (pdf !== doc || heading.parentNode !== tree) return
  if (items?.length) outlineRows(items, tree, doc)
  else {
    const empty = document.createElement('p')
    empty.textContent = 'No bookmarks in this PDF. Use Find to locate a section.'
    tree.append(empty)
  }
}
function openTree(open) {
  tree.hidden = !open
  get('outline').setAttribute('aria-expanded', String(open))
  if (open && !tree.childElementCount) outline(pdf).catch(report)
  layout()
}

async function overlay(p, page, doc, token) {
  const viewport = page.getViewport({ scale: p.scale })
  const container = document.createElement('div')
  container.className = 'textLayer'
  container.style.setProperty('--total-scale-factor', p.scale)
  p.el.append(container)
  p.layer = new pdfjs.TextLayer({ container, viewport, textContentSource: page.streamTextContent() })
  await p.layer.render()
  if (p.token !== token) return
  p.textReady = true
  find.mark(p)
  const annotations = await page.getAnnotations()
  if (p.token !== token) return
  for (const a of annotations) {
    if (a.annotationType !== pdfjs.AnnotationType.LINK || !a.dest) continue
    const [x, y] = viewport.convertToViewportPoint(a.rect[0], a.rect[1])
    const [r, b] = viewport.convertToViewportPoint(a.rect[2], a.rect[3])
    const link = document.createElement('a')
    link.title = 'Go to reference'
    Object.assign(link.style, {
      left: Math.min(x, r) + 'px',
      top: Math.min(y, b) + 'px',
      width: Math.abs(r - x) + 'px',
      height: Math.abs(b - y) + 'px',
    })
    link.onclick = () => destination(a.dest, doc).catch(report)
    link.ondblclick = (e) => e.stopPropagation()
    p.el.append(link)
  }
}
function estimate(p) {
  const d = Math.min(devicePixelRatio, 2, 4096 / Math.max(p.w * p.scale, p.h * p.scale))
  const width = Math.ceil(p.w * p.scale * d),
    height = Math.ceil(p.h * p.scale * d)
  p.bytes = width * height * 4
  p.density = d
  p.dpr = devicePixelRatio
}
function size(p) {
  estimate(p)
  Object.assign(p.el.style, {
    top: p.top + 'px',
    width: p.w * p.scale + 'px',
    height: p.h * p.scale + 'px',
  })
}
function mount(p) {
  const el = (p.el = document.createElement('section'))
  el.dataset.page = p.n
  el.setAttribute('aria-label', 'Page ' + p.n)
  el.ondblclick = (e) => {
    const rect = el.getBoundingClientRect()
    vscode.postMessage({
      type: 'edit',
      page: p.n,
      x: ((e.clientX - rect.left) * p.w) / rect.width,
      y: ((e.clientY - rect.top) * p.h) / rect.height,
    })
  }
  size(p)
  // Keep document order for mouse selections across previously cached pages.
  const after = [...cache].filter((item) => item.n > p.n).sort((a, b) => a.n - b.n)[0]
  paper.insertBefore(el, after?.el || null)
}
function clear(p) {
  p.token++
  p.task?.cancel()
  p.layer?.cancel()
  p.page?.cleanup()
  p.page = undefined
  find.clearPage(p)
  p.el.remove()
  p.el = p.layer = p.task = undefined
  p.textReady = p.ready = p.busy = p.failed = false
}
function rendered(p) {
  vscode.postMessage({ type: 'render', pages: pages.length, page: p.n })
}
let busy = 0,
  queue = []
async function paint(p) {
  const token = ++p.token,
    doc = pdf
  p.busy = true
  busy++
  try {
    const page = await doc.getPage(p.n)
    if (token !== p.token) return
    p.page = page
    const { width, height } = page.getViewport({ scale: 1 })
    if (width !== p.w || height !== p.h) {
      const at = position()
      p.w = width
      p.h = height
      measure()
      for (const item of cache) size(item)
      go(at)
      if (p.token !== token) return
    }
    const viewport = page.getViewport({ scale: p.scale * p.density })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    p.task = page.render({ canvasContext: canvas.getContext('2d'), viewport })
    await p.task.promise
    if (token !== p.token) return
    p.ready = true
    p.el.prepend(canvas)
    overlay(p, page, doc, token).catch((e) => {
      if (p.token === token) console.warn(e)
    })
    if (current === p.n) rendered(p)
  } catch (e) {
    if (token === p.token && e.name !== 'RenderingCancelledException') {
      p.el.textContent = 'Unable to render page ' + p.n
      p.failed = true
      report(e)
    }
  } finally {
    if (token === p.token) {
      p.busy = false
      p.task = undefined
    }
    busy--
    pump()
  }
}
function pump() {
  while (busy < 2 && queue.length) {
    const p = queue.shift()
    if (cache.has(p) && !p.busy && !p.ready && !p.failed) paint(p)
  }
}
function scroll() {
  if (!pages.length) return
  const top = main.scrollTop,
    h = main.clientHeight
  if (!h) return
  const active = pages[pageAt(pages, top + h * 0.35)]
  const direction = active.n - current
  if (direction && active.ready) rendered(active)
  current = active.n
  if (document.activeElement !== get('num')) get('num').value = current
  get('prev').disabled = current === 1
  get('next').disabled = current === pages.length
  const { visible, nearby } = viewportPages(pages, top, h)
  // On consecutive page turns, reserve one slot in the reading direction.
  // A distant jump keeps the previous page hot for Back instead.
  if (Math.abs(direction) === 1) {
    const next = direction > 0 ? pages[visible.at(-1)?.n] : pages[visible[0]?.n - 2]
    if (next && !nearby.includes(next)) nearby.unshift(next)
    if (next && !cache.has(next)) {
      estimate(next)
      const bytes = visible.reduce((total, p) => {
        estimate(p)
        return total + p.bytes
      }, 0)
      if (bytes + next.bytes <= canvasBudget && visible.length < pageLimit) {
        mount(next)
        cache.add(next)
      }
    }
  }
  queue = [...visible, ...nearby]
  for (const p of visible) {
    if (!cache.delete(p)) mount(p)
    cache.add(p)
  }
  // Speculative renders may use spare memory, but never evict a recently read page.
  let remaining = trimCache(cache, new Set(visible), clear)
  for (const p of nearby) {
    if (cache.has(p) || cache.size >= pageLimit) continue
    estimate(p)
    if (p.bytes > remaining) continue
    mount(p)
    remaining -= p.bytes
    cache.add(p)
  }
  pump()
}
function measure() {
  const { height, width } = geometry(pages, main.clientWidth, main.clientHeight, zoom)
  paper.style.width = width + 'px'
  paper.style.height = height + 'px'
}
function layout(at = deferred?.at || position(), highlight = deferred?.highlight || false) {
  if (!pages.length) return
  const previous = new Map([...cache].map((p) => [p, p.scale]))
  measure()
  for (const [p, old] of previous) {
    if (old !== p.scale || p.failed || p.dpr !== devicePixelRatio) {
      marker?.remove()
      clear(p)
      cache.delete(p)
    } else size(p)
  }
  go(at, highlight)
}
async function load({ data, at }) {
  if (!data) {
    if (at) {
      if (loading) pending = at
      else navigate(at, true)
    }
    return
  }
  const id = ++serial
  loading = true
  pending = at
  let task
  try {
    task = pdfjs.getDocument({ data, worker, disableWorkerRendering: true, useWasm: false })
    const doc = await task.promise
    const { width: w, height: h } = (await doc.getPage(1)).getViewport({ scale: 1 })
    if (id !== serial) return
    const pos = pending || deferred?.at || position()
    if (pending && pages.length) {
      history.push(position())
      buttons()
    }
    queue = []
    for (const p of cache) clear(p)
    cache.clear()
    pdf?.loadingTask.destroy().catch(report)
    pdf = doc
    pages = Array.from({ length: doc.numPages }, (_, index) => ({ n: index + 1, w, h, token: 0 }))
    paper.replaceChildren()
    get('total').textContent = '/ ' + pages.length
    get('num').max = pages.length
    find.setDocument(doc, pages)
    outline(doc).catch(report)
    layout(pos, !!pending)
  } catch (e) {
    if (id === serial) {
      if (!pdf) paper.textContent = 'Cannot display this PDF.'
      report(e)
    }
  } finally {
    if (task && task !== pdf?.loadingTask) task.destroy().catch(report)
    if (id === serial) loading = false
  }
}
function scale(value) {
  zoom = value
  const fit = get('fit')
  fit.value = String(value)
  if (!fit.value) {
    get('custom').textContent = Math.round(value * 100) + '%'
    get('custom').selected = true
  }
  layout()
}
function step(by) {
  if (pages.length) scale(Math.min(4, Math.max(0.2, pages[current - 1].scale * by)))
}
get('prev').onclick = () => navigate({ page: current - 1 })
get('next').onclick = () => navigate({ page: current + 1 })
get('back').onclick = () => move(true)
get('forward').onclick = () => move(false)
get('outline').onclick = () => openTree(tree.hidden)
get('fit').onchange = (e) => scale(Number(e.target.value) || e.target.value)
get('more').onclick = () => step(1.2)
get('less').onclick = () => step(1 / 1.2)
get('num').onchange = (e) => {
  const n = e.target.value ? +e.target.value : current
  main.focus()
  navigate({ page: n })
}
window.addEventListener('keydown', (e) => {
  if (e.isComposing) return
  const input = e.target.matches?.('input,select')
  if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') || (!input && e.key === '/'))
    find.open(true)
  else if (e.key === 'Escape' && !get('search').hidden) find.open(false)
  else if (e.key === 'Escape' && !tree.hidden) openTree(false)
  else if (!input && e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) move(e.key === 'ArrowLeft')
  else return
  e.preventDefault()
})
let frame
main.onscroll = () => {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    scroll()
  })
}
let resize
const resized = () => {
  clearTimeout(resize)
  resize = setTimeout(() => layout(), 120)
}
new ResizeObserver(resized).observe(main)
window.onresize = resized
try {
  // Fetch on the webview thread. Nested worker imports miss VS Code's resource
  // handler on some hosts, leading to a 30 s timeout before the first page.
  const [lib, res] = await Promise.all([
    import(vendor + '/pdf.min.mjs'),
    fetch(vendor + '/pdf.worker.min.mjs'),
  ])
  pdfjs = lib
  if (!res.ok) throw Error('PDF worker: ' + res.status)
  const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'text/javascript' }))
  worker = new pdfjs.PDFWorker({ port: new Worker(url, { type: 'module' }) })
  window.addEventListener('pagehide', () => URL.revokeObjectURL(url))
  window.onmessage = (e) => load(e.data).catch(report)
  vscode.postMessage({ type: 'ready' })
} catch (err) {
  report(err)
}
