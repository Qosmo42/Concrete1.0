const $ = (id) => document.getElementById(id)
const zh = document.documentElement.lang === 'zh-CN'
const data = JSON.parse($('reference').textContent)
const other = $('language').pathname
const params = new URLSearchParams(location.search)
function languageLink() {
  const target = new URL(other, location.origin)
  const kind = $('kind').value
  if (kind !== '0') target.searchParams.set('kind', kind)
  if ($('package').value) target.searchParams.set('package', $('package').value)
  target.hash = location.hash
  $('language').href = target.href
}
const links = [...document.querySelectorAll('aside a')]
const sections = [...document.querySelectorAll('main section')]
const api = $('api-search')
const filter = $('package')
const directory = [...document.querySelectorAll('.group')]
const anchor = (a) => $(a.hash.slice(1))
let current
function render(scope) {
  if (scope === 'api') {
    const q = api.value.trim().toLowerCase()
    let count = 0
    for (const group of directory) {
      let includes = false
      for (const link of group.querySelectorAll('div a')) {
        const item = anchor(link)
        link.hidden =
          (filter.value && filter.value !== item.dataset.pkg) ||
          ![
            item.parentElement.querySelector('h2').textContent,
            item.querySelector('h3').textContent,
            item.querySelector('.label').textContent,
            item.querySelector('code').textContent,
          ]
            .join(' ')
            .toLowerCase()
            .includes(q)
        if (!link.hidden) {
          includes = true
          count++
        }
      }
      group.hidden = !includes
    }
    $('api-count').textContent = zh ? '共 ' + count + ' 项' : count + ' results'
    $('api-rows').textContent = count
      ? ''
      : zh
        ? '未找到接口，请更换关键词或选择全部包。'
        : 'No matches. Try another term or all packages.'
    languageLink()
    if (current === $('api')) outline()
    return
  }
  const input = $('symbols-search'),
    body = $('symbols-rows')
  const rows = data.marks[$('kind').selectedIndex]
  const q = input.value.trim().toLowerCase()
  const results = rows.filter((row) => row.join(' ').toLowerCase().includes(q))
  $(scope + '-count').textContent = zh ? '共 ' + results.length + ' 项' : results.length + ' results'
  const fragment = document.createDocumentFragment()
  for (const [group, key, value] of results) {
    const row = document.createElement('div')
    for (const [tag, text] of [
      ['small', group],
      ['b', value],
      ['code', key],
    ]) {
      const el = document.createElement(tag)
      el.textContent = text
      row.appendChild(el)
    }
    fragment.appendChild(row)
  }
  if (!results.length) {
    const p = document.createElement('p')
    p.textContent = !rows.length
      ? zh
        ? '和弦谱使用和弦、旋律和着色工具。'
        : 'Chord sheets have dedicated chord, melody and color tools.'
      : zh
        ? '无匹配结果。请更换关键词。'
        : 'No matches. Try a different term.'
    fragment.appendChild(p)
  }
  body.replaceChildren(fragment)
  languageLink()
}
for (const [id, scope] of [
  ['kind', 'symbols'],
  ['package', 'api'],
]) {
  const select = $(id)
  if ([...select.options].some((o) => o.value === params.get(id))) select.value = params.get(id)
  select.onchange = () => {
    $(scope + '-search').value = ''
    render(scope)
  }
  $(scope + '-search').oninput = () => render(scope)
  render(scope)
}
function menu(open) {
  $('tree').classList.toggle('open', open)
  $('menu').setAttribute('aria-expanded', String(open))
}
$('menu').onclick = () => menu(!$('tree').classList.contains('open'))
function jump(target, title) {
  const a = document.createElement('a')
  a.href = '#' + target.id
  a.textContent = title
  return a
}
function outline() {
  const list = [jump(current, zh ? '概述' : 'Overview')]
  const headings = current.querySelectorAll('article,h2,h3,.codehead')
  headings.forEach((el, i) => {
    if (
      el.closest('[hidden]') ||
      el.parentElement.closest('article') ||
      el === current.firstElementChild ||
      el.matches('.topic h2')
    )
      return
    const label = el.matches('article')
      ? el.querySelector('h3').textContent.replace(/^(ScoreDocument|StudioProps)\./, '')
      : el.matches('.codehead')
        ? el.firstChild.textContent
        : el.textContent
    el.id ||= current.id + '-part-' + i
    list.push(jump(el, label))
  })
  $('toc').replaceChildren(...list)
  highlight()
}
function highlight() {
  const items = [...$('toc').children]
  const active = items.filter((a) => anchor(a).getBoundingClientRect().top <= 120).pop() || items[0]
  for (const a of items) a.classList.toggle('active', a === active)
}
function route() {
  menu(false)
  let target = $(location.hash.slice(1))
  if (!target?.closest('main section')) target = $('start')
  current = target.closest('section')
  const lessonPage = current.classList.contains('lesson')
  document.body.classList.toggle('reading', lessonPage)
  document.querySelector('.brand').href = lessonPage ? '#editor' : '#start'
  document.querySelector('.brand span').textContent = lessonPage ? (zh ? '制谱指南' : 'Score Guide') : 'Score SDK'
  const searchLabel = current.classList.contains('lesson') ? (zh ? '搜索教程' : 'Search guides') : (zh ? '搜索接口' : 'Search APIs')
  $('find').querySelector('span').textContent = searchLabel
  $('find').setAttribute('aria-label', searchLabel)
  for (const section of sections) section.hidden = section !== current
  const index = links.findIndex((a) => anchor(a) === current)
  const selected = links[index]
  for (const a of links) a.classList.toggle('active', a === selected)
  selected.parentElement.open = true
  for (const group of $('tree').querySelectorAll('details')) {
    group.hidden = current.classList.contains('lesson') && !anchor(group.querySelector('a')).classList.contains('lesson')
  }
  if (current.id === 'editor' || current.id === 'start') $('tree').scrollTop = 0
  const box = selected.getBoundingClientRect()
  if (box.top < 70 || box.bottom > innerHeight) $('tree').scrollTop += box.top - innerHeight / 2
  const pager = []
  if (index && current.id !== 'editor') pager.push(jump(anchor(links[index - 1]), '← ' + links[index - 1].firstChild.textContent))
  if (index < links.length - 1)
    pager.push(jump(anchor(links[index + 1]), links[index + 1].firstChild.textContent + ' →'))
  $('pager').replaceChildren(...pager)
  outline()
  languageLink()
  if (current === target || target.closest('[hidden]')) window.scrollTo(0, 0)
  else target.scrollIntoView()
  highlight()
}
for (const section of sections)
  section.querySelectorAll('article,h2,h3,.codehead').forEach((el, i) => {
    el.id ||= section.id + '-part-' + i
  })
window.addEventListener('scroll', highlight, { passive: true })
window.addEventListener('hashchange', route)
$('tree').onclick = (e) => {
  if (e.target.closest('a')) menu(false)
}
function find() {
  menu(false)
  if (current.classList.contains('lesson')) {
    location.hash = 'editor'
    route()
    query.focus()
    query.select()
    return
  }
  if (location.hash !== '#api') location.hash = 'api'
  route()
  api.focus()
  api.select()
}
$('find').onclick = find
if (/Mac/.test(navigator.platform)) document.querySelector('kbd').textContent = '⌘ K'
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    find()
  }
  if (e.key === 'Escape') menu(false)
})
route()
document.querySelectorAll('.codehead button').forEach((button) => {
  button.onclick = async () => {
    const pre = button.parentElement.nextElementSibling
    try {
      await navigator.clipboard.writeText(pre.textContent)
      button.textContent = zh ? '已复制' : 'Copied'
    } catch {
      window.getSelection()?.selectAllChildren(pre)
      button.textContent = zh ? '请手动复制' : 'Copy selection'
    }
    setTimeout(() => (button.textContent = zh ? '复制' : 'Copy'), 1800)
  }
})

const query = $('lesson-query')
const matches = $('lesson-results')
query.oninput = () => {
  const q = query.value.trim().toLowerCase()
  matches.replaceChildren()
  if (!q) return
  for (const lesson of document.querySelectorAll('.lesson')) {
    const title = lesson.querySelector('h1').textContent
    const text = [title, ...Array.from(lesson.querySelectorAll('.step,th,td,figcaption,h2'), el => el.textContent)].join(' ')
    if (text.toLowerCase().includes(q)) matches.append(jump(lesson, title))
  }
  if (!matches.children.length) matches.textContent = zh ? '没有匹配的教程，请试试其他关键词。' : 'No lessons found. Try another keyword.'
}

const zoom = $('zoom')
for (const button of document.querySelectorAll('.screen button')) {
  button.onclick = () => {
    const photo = button.querySelector('img')
    const enlarged = zoom.querySelector('img')
    enlarged.src = photo.src
    enlarged.alt = photo.alt
    zoom.querySelector('p').textContent = photo.alt
    zoom.showModal()
    zoom.scrollTop = zoom.scrollLeft = 0
  }
}
zoom.onclick = e => { if (e.target === zoom || e.target.tagName === 'IMG') zoom.close() }
