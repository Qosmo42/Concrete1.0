// Optional: tailor a resume to one JD and check it before sending.
// The resume is Markdown; `check` measures it against the JD, `toHTML` gives a page the
// browser prints to PDF (see pipeline.resumePDF). No dependencies.

// Minimal frontmatter: `key: value`, `key: [a, b]`, or `key:` followed by `- item` lines.
export function frontmatter(md) {
  const m = String(md).match(/^---\n([\s\S]*?)\n---\n?/)
  if (!m) return { data: {}, body: String(md) }
  const data = {}
  let listKey = null
  for (const line of m[1].split('\n')) {
    const item = line.match(/^\s*-\s+(.*)$/)
    if (item && listKey) { data[listKey].push(item[1].trim()); continue }
    const kv = line.match(/^([\w-]+):\s*(.*)$/)
    if (!kv) continue
    const [, k, v] = kv
    if (v === '') { data[k] = []; listKey = k; continue }
    listKey = null
    data[k] = v.startsWith('[') ? v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean) : v.trim()
  }
  return { data, body: String(md).slice(m[0].length) }
}

// JD frontmatter carries `keywords`; "a|b" means either counts.
export function check(resumeMd, jdMd, { minCoverage = 0.8, minNumbers = 5, banned = [] } = {}) {
  const body = frontmatter(resumeMd).body.toLowerCase()
  const keywords = frontmatter(jdMd).data.keywords ?? []
  const missing = keywords.filter((k) => !k.split('|').some((alt) => body.includes(alt.trim().toLowerCase())))
  const coverage = keywords.length ? 1 - missing.length / keywords.length : 1
  const numbered = body.split('\n').filter((l) => /^\s*[-*]\s/.test(l) && /\d/.test(l)).length
  const bannedHits = banned.filter((w) => body.includes(w.toLowerCase()))
  return {
    pass: coverage >= minCoverage && numbered >= minNumbers && bannedHits.length === 0,
    coverage, missing, numbered, bannedHits,
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[(.+?)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
}

export function toHTML(md) {
  const out = []
  let list = false
  const close = () => { if (list) { out.push('</ul>'); list = false } }
  for (const raw of frontmatter(md).body.split('\n')) {
    const line = raw.trimEnd()
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    const li = line.match(/^\s*[-*]\s+(.*)$/)
    if (h) { close(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`) }
    else if (li) { if (!list) { out.push('<ul>'); list = true } out.push(`<li>${inline(li[1])}</li>`) }
    else if (/^-{3,}$/.test(line)) { close(); out.push('<hr>') }
    else if (line.startsWith('>')) { close() } // editorial notes stay out of the PDF
    else if (line.trim()) { close(); out.push(`<p>${inline(line)}</p>`) }
    else close()
  }
  close()
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
@page{size:A4;margin:14mm 16mm}body{font:10.5pt/1.55 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#111}
h1{font-size:20pt;margin:0 0 4pt}h2{font-size:12pt;border-bottom:1px solid #999;margin:12pt 0 4pt;padding-bottom:2pt}
h3{font-size:10.5pt;margin:8pt 0 2pt}p{margin:2pt 0}ul{margin:2pt 0;padding-left:16pt}li{margin:1pt 0}a{color:#111}hr{border:0;border-top:1px solid #ccc}
</style><body>${out.join('\n')}</body></html>`
}
