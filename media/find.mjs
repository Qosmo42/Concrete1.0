import { fold, matches, offsets } from './reader.mjs'

export function createFind(get, jump, relayout) {
  const field = get('query'),
    count = get('count')
  const normal = new Highlight(),
    active = new Highlight()
  CSS.highlights.set('retex-find', normal)
  CSS.highlights.set('retex-current', active)
  const rendered = new Set()
  const limit = 10000
  let pages = [],
    pdf,
    hits = [],
    selected = -1,
    ticket = 0,
    timer,
    query,
    searching,
    capped,
    skipped,
    target
  function status() {
    get('previousHit').disabled = get('nextHit').disabled = !hits.length
    count.textContent = !query
      ? ''
      : (hits.length
          ? selected + 1 + ' / ' + hits.length + (capped ? '+' : '')
          : searching
            ? ''
            : 'No matches') +
        (searching ? ' …' : '') +
        (skipped ? ' ⚠' : '')
    count.title = skipped
      ? 'Some pages could not be searched.'
      : capped
        ? 'Showing the first 10,000 matches.'
        : ''
  }
  function clearPage(p) {
    for (const r of p.ranges || []) {
      if (!r) continue
      normal.delete(r)
      active.delete(r)
    }
    p.ranges = undefined
    rendered.delete(p)
  }
  function showTarget() {
    const hit = hits[selected]
    const r = hit?.page.ranges?.[hit.local]
    if (!r) return
    active.add(r)
    if (hit !== target) return
    target = undefined
    const rect = r.getBoundingClientRect()
    const main = document.querySelector('main')
    const box = main.getBoundingClientRect()
    main.scrollTop += rect.top - box.top - main.clientHeight * 0.35
    if (rect.left < box.left || rect.right > box.right)
      main.scrollLeft += rect.left - box.left - main.clientWidth * 0.25
  }
  function mark(p) {
    if (!p.textReady || !p.hits?.length || p.ranges) return
    const map = offsets(p.layer.textContentItemsStr)
    const divs = p.layer.textDivs
    p.ranges = p.hits.map((start) => {
      const from = map[start],
        to = map[start + query.length - 1]
      const a = divs[from?.i]?.firstChild,
        b = divs[to?.i]?.firstChild
      if (!a || !b || a.length < from.start || b.length < to.end) return
      const r = new Range()
      r.setStart(a, from.start)
      r.setEnd(b, to.end)
      normal.add(r)
      return r
    })
    rendered.add(p)
    showTarget()
  }
  function choose(index) {
    if (!hits.length) return
    selected = (index + hits.length) % hits.length
    active.clear()
    target = hits[selected]
    jump(target.page.n)
    showTarget()
    status()
  }
  function reset() {
    ticket++
    clearTimeout(timer)
    for (const p of rendered) clearPage(p)
    for (const hit of hits) hit.page.hits = undefined
    selected = -1
    target = undefined
    query = ''
    hits = []
    searching = skipped = capped = false
    status()
  }
  async function scan(id, move) {
    for (const page of pages) {
      if (id !== ticket) return
      try {
        if (page.index === undefined) {
          const strings = page.textReady
            ? page.layer.textContentItemsStr
            : (await (await pdf.getPage(page.n)).getTextContent()).items.map((item) => item.str || '')
          if (id !== ticket) return
          page.index = strings.map(fold).join('')
        }
      } catch {
        if (id !== ticket) return
        skipped = true
        continue
      }
      page.hits = matches(page.index, query, limit - hits.length)
      for (let local = 0; local < page.hits.length; local++) hits.push({ page, local })
      mark(page)
      if (selected < 0 && hits.length) {
        if (move) choose(0)
        else {
          selected = 0
          showTarget()
        }
      }
      if (hits.length === limit) {
        capped = true
        break
      }
      if (page.n % 8 === 0) {
        status()
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }
    if (id !== ticket) return
    searching = false
    status()
  }
  function start(move = true, delay = 150) {
    reset()
    if (get('search').hidden || !pdf) return
    query = fold(field.value)
    if (!query) return
    searching = true
    status()
    const id = ticket
    timer = setTimeout(
      () =>
        scan(id, move).catch(() => {
          if (id === ticket) {
            searching = false
            skipped = true
            status()
          }
        }),
      delay,
    )
  }
  function open(value) {
    get('search').hidden = !value
    get('find').setAttribute('aria-expanded', String(value))
    relayout()
    if (!value) {
      reset()
      document.querySelector('main').focus()
    } else {
      field.focus()
      field.select()
      start(false)
    }
  }
  get('find').onclick = () => open(get('search').hidden)
  get('close').onclick = () => open(false)
  field.oninput = () => start()
  field.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    if (hits.length) choose(selected + (e.shiftKey ? -1 : 1))
    else start(true, 0)
  }
  get('nextHit').onclick = () => choose(selected + 1)
  get('previousHit').onclick = () => choose(selected - 1)
  reset()
  return {
    open,
    mark,
    clearPage,
    cancelJump() {
      target = undefined
    },
    setDocument(doc, next) {
      pdf = doc
      pages = next
      start(false)
    },
  }
}
