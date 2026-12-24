'use strict'
// Link only uniquely numbered retex blocks, never insert raw TeX into HTML.
function readerPage(source, aux) {
  const labels = new Map(),
    ids = new Set()
  for (const m of source.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1])
  for (const m of aux.matchAll(
    /^\\newlabel\{([A-Za-z0-9.:_/-]+)\}\{\{([\d.]+)\}\{[^}]*\}.*\}\{(equation|table|figure)\.[^}]*\}\{.*\}\}$/gm,
  )) {
    const key = m[3] + ':' + m[2]
    if (!labels.has(key)) labels.set(key, [])
    labels.get(key).push(m[1])
  }
  const blocks = []
  for (const m of source.matchAll(
    /<figure\b[^>]*>[\s\S]*?<\/figure>|<p class="[^"]*\beq\b[^"]*">[\s\S]*?<\/p>/g,
  )) {
    const caption = m[0].match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/)
    const text = (caption?.[1] ?? m[0]).replace(/<[^>]+>/g, '').trim()
    const tag = caption
      ? text.match(/^(图|表|Fig(?:ure)?\.?|Table)\s*([\d.]*\d)\b/i)
      : text.match(/\(([\d.]+)\)$/)
    if (!tag) continue
    const key = caption
      ? (/^(表|Table)$/i.test(tag[1]) ? 'table:' : 'figure:') + tag[2]
      : 'equation:' + tag[1]
    blocks.push({ key, index: m.index })
  }
  let html = source,
    count = 0
  const ambiguous = new Set(),
    seen = new Set()
  for (const { key } of blocks) {
    if (seen.has(key)) ambiguous.add(key)
    seen.add(key)
  }
  for (const { key, index } of blocks.reverse()) {
    if (ambiguous.has(key)) continue
    const links = []
    for (const id of labels.get(key) ?? []) {
      if (ids.has(id)) continue
      ids.add(id)
      links.push('<a id="' + id + '"></a>')
      count++
    }
    if (links.length) html = html.slice(0, index) + links.join('') + html.slice(index)
  }
  const css =
    '<style>main{overflow-wrap:anywhere;line-height:1.55}main figure,main .eq,main pre,main table{max-width:100%;overflow-x:auto}main .pic>svg{overflow:hidden}main p{overflow-wrap:anywhere}main a[id]{scroll-margin-top:1rem}main :target{outline:2px solid #20786b}main img{max-width:100%;height:auto}</style>'
  html = html.replace('</head>', css + '</head>')
  if (/[\u3400-\u9fff]/.test(html.match(/<title>(.*?)<\/title>/)?.[1] || ''))
    html = html.replace('<html lang="en-US">', '<html lang="zh-CN">')
  const missing = [...html.matchAll(/<a\s[^>]*href="#([^"]+)"/g)].filter((m) => !ids.has(m[1])).length
  return { html, count, missing }
}
module.exports = { readerPage }
