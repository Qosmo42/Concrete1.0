// 小型 Markdown 渲染。先整体转义，再加标签，所以 AI 输出里的 HTML 不会被执行。
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

function inline(s) {
  const keep = []
  const hold = html => `\u0000${keep.push(html) - 1}\u0000`
  s = esc(s.replace(/\u0000/g, ''))
  s = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${c}</code>`))
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => hold(`<a href="${u}" target="_blank" rel="noreferrer noopener">${t}</a>`))
  s = s.replace(/https?:\/\/[^\s<>\u0000，。；！？、）】」]+/g, u => hold(`<a href="${u}" target="_blank" rel="noreferrer noopener">${u}</a>`))
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
  // 占位里可能还套着占位（链接文字里有代码）
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i])
  return s
}

const cells = row => row.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()))
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

export function markdown(src) {
  const lines = String(src ?? '').replace(/\r/g, '').split('\n')
  const out = []
  let i = 0
  const list = indent => {
    const ordered = /\d/.test(lines[i].match(ITEM)[2])
    const start = ordered ? parseInt(lines[i].match(ITEM)[2]) : 1
    let html = ordered ? `<ol start="${start}">` : '<ul>'
    while (i < lines.length) {
      const m = lines[i].match(ITEM)
      if (!m || m[1].length < indent) break
      if (m[1].length > indent) { html = html.replace(/<\/li>$/, '') + list(m[1].length) + '</li>'; continue }
      if (/\d/.test(m[2]) !== ordered) break
      i++
      let body = inline(m[3])
      while (i < lines.length && /^\s+\S/.test(lines[i]) && !ITEM.test(lines[i])) body += `<br>${inline(lines[i++].trim())}`
      html += `<li>${body}</li>`
      if (lines[i] === '' && ITEM.test(lines[i + 1] ?? '')) i++
    }
    return html + (ordered ? '</ol>' : '</ul>')
  }
  while (i < lines.length) {
    const line = lines[i]
    let m
    if (!line.trim()) { i++; continue }
    if ((m = line.match(/^\s*```/))) {
      const code = []
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i])
      i++
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`)
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      out.push(`<h4>${inline(m[2])}</h4>`); i++
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++
    } else if (/^\s*>/.test(line)) {
      const q = []
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''))
      out.push(`<blockquote>${markdown(q.join('\n'))}</blockquote>`)
    } else if (line.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '')) {
      let t = `<tr>${cells(line).map(c => `<th>${c}</th>`).join('')}</tr>`
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) t += `<tr>${cells(lines[i]).map(c => `<td>${c}</td>`).join('')}</tr>`
      out.push(`<div class="table"><table>${t}</table></div>`)
    } else if ((m = line.match(ITEM))) { out.push(list(m[1].length))
    } else {
      const p = [inline(line)]
      for (i++; i < lines.length && lines[i].trim() && !/^\s*(```|#{1,6}\s|>)/.test(lines[i]) && !ITEM.test(lines[i]); i++) p.push(inline(lines[i]))
      out.push(`<p>${p.join('<br>')}</p>`)
    }
  }
  return out.join('')
}
export { esc }
