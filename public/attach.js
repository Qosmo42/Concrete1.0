import { tr, english, statusText } from './i18n.js'
// 附件：点按钮选、拖进来、粘贴，或者在文字里写路径。
// 每个输入框一个托盘，用 data-attach="编号" 标在输入框上；托盘内容由页面自己画。
import { esc } from './markdown.js'

const PATHS = /["'“「](~?\/[^"'”」\n]+)["'”」]|(?:file:\/\/|~)?\/(?:\\.|[^\s"'“”「」，。；：！？、（）()<>\\])+/g

export function createAttach({ api, notice, onChange }) {
  const trays = new Map(), checked = new Map()
  const list = key => trays.get(key) ?? []
  const picker = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true })
  let picking = null
  document.body.append(picker)

  function add(key, name, work) {
    const item = { name, loading: true }
    trays.set(key, [...list(key), item])
    onChange(key)
    return work().then(info => info, err => ({ error: err instanceof TypeError ? tr('没传上去') : err.message })).then(info => {
      if (!list(key).includes(item)) return // 读的时候被去掉了
      if (info?.error || !info) { trays.set(key, list(key).filter(x => x !== item)); if (info) notice(`${name}：${info.error}`) }
      else Object.assign(item, info, { loading: false })
      onChange(key)
    })
  }
  const addFiles = (key, files) => {
    for (const f of files) add(key, f.name || tr('图片.png'), async () => {
      if (f.size > 50 * 1024 * 1024) throw new Error(tr('文件太大，最多 50 MB'))
      const res = await fetch(`/api/uploads?name=${encodeURIComponent(f.name || tr('图片.png'))}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: f })
      const data = await res.json()
      if (!res.ok) throw new Error(statusText(data.error) || tr('出错了'))
      return data
    })
  }

  // 文字里写了真实存在的路径，就自动附上。去掉以后不会再加回来
  async function findPaths(key, text) {
    // 整段就是一个路径时，中间允许有空格
    const whole = text.trim(), found = /^(file:\/\/|~)?\/[^\n]+$/.test(whole) ? [whole] : []
    for (const m of text.matchAll(PATHS)) {
      const before = text[m.index - 1]
      if (before && /[\w./:~\\-]/.test(before)) continue // 网址或别的词的一部分
      found.push(m[1] ?? m[0])
    }
    const seen = checked.get(key) ?? checked.set(key, new Set()).get(key)
    for (const path of new Set(found)) {
      if (seen.has(path) || path.length < 3) continue
      seen.add(path)
      const info = await api('/api/paths', { path }).catch(err => { notice(err.message); return null })
      if (info && !list(key).some(x => x.from === info.from)) { trays.set(key, [...list(key), info]); onChange(key) }
      if (info && path === whole) break
    }
  }

  const keyOf = el => el?.closest?.('[data-attach]')?.dataset.attach
  // 拖到一个区域里，就交给里面的输入框
  const dropKey = el => keyOf(el) ?? el?.closest?.('[data-drop]')?.dataset.drop
  const timers = new Map()
  document.addEventListener('input', e => {
    const key = keyOf(e.target)
    if (!key) return
    clearTimeout(timers.get(key))
    const value = e.target.value
    timers.set(key, setTimeout(() => findPaths(key, value), 400))
  })
  document.addEventListener('paste', e => {
    const key = keyOf(e.target), files = [...e.clipboardData?.files ?? []]
    // 从表格、网页复制时会同时带一张图，这时要的是文字
    if (!key || !files.length || e.clipboardData.getData('text/plain')) return
    e.preventDefault()
    addFiles(key, files)
  })
  const hasFiles = e => [...e.dataTransfer?.types ?? []].includes('Files')
  const fallback = () => [...document.querySelectorAll('[data-drop-main]')].find(n => n.offsetParent)?.dataset.drop
  let over = null
  const mark = el => { if (over !== el) { over?.classList.remove('dropping'); over = el; over?.classList.add('dropping') } }
  document.addEventListener('dragover', e => {
    if (!hasFiles(e)) return
    e.preventDefault() // 不然浏览器会直接打开这个文件
    const key = dropKey(e.target) ?? fallback()
    mark(key ? document.querySelector(`[data-drop="${CSS.escape(key)}"]`) : null)
  })
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) mark(null) })
  document.addEventListener('drop', e => {
    if (!hasFiles(e)) return
    e.preventDefault(); mark(null)
    const key = dropKey(e.target) ?? fallback()
    if (!key) return
    // 文件夹拿不到内容，提示写路径
    const items = [...e.dataTransfer.items].filter(i => i.kind === 'file'), files = []
    for (const i of items) i.webkitGetAsEntry?.()?.isDirectory ? notice(tr('文件夹请直接写路径，比如 ~/Desktop/资料')) : files.push(i.getAsFile())
    addFiles(key, files.filter(Boolean))
  })
  picker.addEventListener('change', () => { addFiles(picking, [...picker.files]); picker.value = '' })
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-pick], [data-unattach]')
    if (!b) return
    if (b.dataset.pick) { picking = b.dataset.pick; return picker.click() }
    const key = b.closest('[data-tray]').dataset.tray
    trays.set(key, list(key).filter((_, i) => i !== Number(b.dataset.unattach)))
    onChange(key)
  })

  return {
    button: key => `<button type="button" class="pick-file" data-pick="${esc(key)}" title="${tr('图片、PDF、Word、Excel、PPT、文字文件。也可以拖进来、粘贴，或直接写路径')}">${tr('附件')}</button>`,
    tray: key => list(key).length ? `<div class="tray" data-tray="${esc(key)}">${list(key).map((f, i) => chip(f, i)).join('')}</div>` : '',
    state: key => list(key),
    has: key => list(key).length > 0,
    // 交出编号并清空；put 把它们放回去（没发成功时）
    take(key) {
      if (list(key).some(f => f.loading)) throw new Error(tr('附件还在读取，稍等一下'))
      const files = list(key)
      trays.delete(key)
      const seen = checked.get(key)
      checked.delete(key); clearTimeout(timers.get(key))
      onChange(key)
      return { ids: files.map(f => f.id), put() { trays.set(key, [...files, ...list(key)]); if (seen) checked.set(key, seen); onChange(key) } }
    },
    // 刚写完路径就点发送，先等路径查完
    settle: (key, text) => { clearTimeout(timers.get(key)); return findPaths(key, text) },
  }
}

export const about = f => f.kind === 'folder' ? tr('文件夹') : f.kind === 'text' ? [statusText(f.unit), `${f.chars.toLocaleString()} ${tr('字')}`, statusText(f.note)].filter(Boolean).join(english ? ', ' : '，') : statusText(f.note) ?? (f.kind === 'image' ? tr('图片') : '')
// i 有值表示还在输入框里，可以去掉
export function chip(f, i) {
  const pic = !f.loading && f.kind === 'image', src = `/uploads/${f.id}/0`
  return `<span class="file ${f.kind === 'other' ? 'warn' : ''}" title="${esc([f.from ?? f.name, about(f)].filter(Boolean).join('\n'))}">${pic ? `<button type="button" class="thumb" data-view="${src}" aria-label="${tr('放大')} ${esc(f.name)}"><img src="${src}" alt=""></button>` : ''}<span class="file-text"><b>${esc(f.name)}</b><small>${f.loading ? tr('正在读取') : esc(about(f))}</small></span>${i === undefined ? '' : `<button type="button" class="x" data-unattach="${i}" aria-label="${tr('去掉')} ${esc(f.name)}">×</button>`}</span>`
}
export const chips = files => files?.length ? `<div class="tray">${files.map(f => chip(f)).join('')}</div>` : ''
