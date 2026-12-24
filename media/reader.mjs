// Positions use PDF units so zoom and recompilation don't invalidate navigation.
export const gap = 12
export function geometry(pages, width, height, zoom) {
  let top = gap,
    widest = width
  for (const p of pages) {
    const fit = (width - 2 * gap) / p.w
    p.scale =
      typeof zoom === 'number'
        ? zoom
        : Math.max(0.1, zoom === 'page' ? Math.min(fit, (height - 2 * gap) / p.h) : fit)
    p.top = top
    p.bottom = top + p.h * p.scale
    top = p.bottom + gap
    widest = Math.max(widest, p.w * p.scale + 2 * gap)
  }
  return { height: top, width: widest }
}

// Last page whose top is at or above the requested scroll coordinate.
export function pageAt(pages, y) {
  let low = 0,
    high = pages.length
  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if (pages[mid].top <= y) low = mid
    else high = mid
  }
  return low
}

export function viewportPages(pages, top, height) {
  const visible = [],
    nearby = []
  for (
    let i = pageAt(pages, top - height * 0.6);
    i < pages.length && pages[i].top < top + height * 1.6;
    i++
  ) {
    const p = pages[i]
    if (p.bottom <= top - height * 0.6) continue
    if (p.bottom > top && p.top < top + height) visible.push(p)
    else nearby.push(p)
  }
  return { visible, nearby }
}

// Visible pages always win, even when a single large spread exceeds the budget.
export const pageLimit = 8
export const canvasBudget = 48 * 1024 * 1024
export function trimCache(cache, visible, remove, limit = pageLimit, bytes = canvasBudget) {
  for (const page of cache.keys()) bytes -= page.bytes
  for (const page of cache.keys()) {
    if (cache.size <= limit && bytes >= 0) break
    if (visible.has(page)) continue
    bytes += page.bytes
    cache.delete(page)
    remove(page)
  }
  return bytes
}

export function historyStack() {
  const back = [],
    forward = []
  return {
    get canBack() {
      return !!back.length
    },
    get canForward() {
      return !!forward.length
    },
    push(pos) {
      const prev = back.at(-1)
      if (!prev || prev.page !== pos.page || Math.abs(prev.y - pos.y) > 1 || prev.x !== pos.x) {
        back.push(pos)
        if (back.length > 100) back.shift()
      }
      forward.length = 0
    },
    move(reverse, pos) {
      const from = reverse ? back : forward
      if (!from.length) return
      const to = reverse ? forward : back
      to.push(pos)
      return from.pop()
    },
  }
}

// PDF.js may split a word across text runs or insert line breaks inside CJK text.
// Fold the same way for the search index and the visible text layer.
export function fold(text) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\s\u00ad]/gu, '')
}

export function matches(text, query, limit) {
  const hits = []
  if (!query) return hits
  let start = 0
  while (hits.length < limit) {
    const index = text.indexOf(query, start)
    if (index < 0) break
    hits.push(index)
    start = index + query.length
  }
  return hits
}

// Construct offsets only for rendered pages that have hits. PDF.js text offsets
// and DOM ranges both use UTF-16, including for compatibility ligatures.
export function offsets(strings) {
  const result = []
  for (let i = 0; i < strings.length; i++) {
    let start = 0
    for (const c of strings[i]) {
      const end = start + c.length
      const pos = { i, start, end }
      for (let n = fold(c).length; n; n--) result.push(pos)
      start = end
    }
  }
  return result
}
