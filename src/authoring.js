'use strict'
const { readMacros } = require('./macros')
const { commands, matchCommands, matchPackages } = require('./catalog')

// Mask literal text without shifting VS Code's UTF-16 offsets. Cache this scan
// only for the current version of each open document, including unsaved edits.
function scan(source) {
  const ignored = [],
    formulas = [],
    imports = new Set()
  const tokens =
    /\\(?:begin\{(?:verbatim\*?|Verbatim|lstlisting|minted|comment)\}|verb\*?(?![A-Za-z])|[^\r\n])|%[^\r\n]*/g
  let token,
    last = 0,
    masked = ''
  while ((token = tokens.exec(source))) {
    const part = token[0],
      start = token.index
    let end = tokens.lastIndex,
      open = false
    if (part.startsWith('\\begin{')) {
      const close = part.replace('begin', 'end')
      const at = source.indexOf(close, end)
      open = at < 0
      end = open ? source.length : at + close.length
    } else if (part.startsWith('\\verb') && /\S/.test(source[end] || '')) {
      const sep = source[end++]
      open = true
      while (end < source.length && !/[\r\n]/.test(source[end])) {
        if (source[end++] === sep) {
          open = false
          break
        }
      }
    } else if (part[0] !== '%') continue
    masked += source.slice(last, start) + source.slice(start, end).replace(/[^\r\n]/g, ' ')
    ignored.push({ start, end, includeEnd: open || part[0] === '%' })
    tokens.lastIndex = last = end
  }
  masked += source.slice(last)
  const declarations = masked.replace(/\\\\/g, '  ')
  for (const m of declarations.matchAll(
    /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g,
  ))
    for (const name of m[1].split(',')) imports.add(name.trim())
  const macros = readMacros(masked)
  let open
  for (const m of masked.matchAll(
    /\\(begin|end)\{((?:equation|align|alignat|gather|multline|flalign|displaymath|math)\*?)\}|\\[^\r\n]|\$\$?|\r?\n[ \t]*\r?\n/g,
  )) {
    const part = m[0],
      start = m.index,
      end = start + part.length
    if (part.startsWith('\n') || part.startsWith('\r')) {
      open = undefined
      continue
    }
    if (open) {
      const adjacent = part === '$$' && open.close === '$'
      if (part !== open.close && !adjacent) continue
      const from = open.env ? open.start : open.end
      const to = open.env ? end : start
      if (to - from <= 2048) {
        const tex = masked
          .slice(from, to)
          .replace(/\\label\s*\{[^{}]*\}/g, '')
          .trim()
        if (tex)
          formulas.push({ tex, display: open.display, start: open.start, end: adjacent ? end - 1 : end })
      }
      open = adjacent ? { start: start + 1, end, close: '$', display: false } : undefined
    } else if (m[1] === 'begin') {
      const env = !['equation', 'equation*', 'math', 'displaymath'].includes(m[2])
      open = { start, end, env, close: '\\end{' + m[2] + '}', display: m[2] !== 'math' }
    } else if (part === '\\(' || part === '\\[') {
      open = { start, end, close: part === '\\(' ? '\\)' : '\\]', display: part === '\\[' }
    } else if (part === '$' || part === '$$') {
      open = { start, end, close: part, display: part === '$$' }
    }
  }
  return { masked, macros, imports, ignored, formulas }
}

function at(ranges, offset) {
  let lo = 0,
    hi = ranges.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (ranges[mid].start <= offset) lo = mid + 1
    else hi = mid
  }
  const range = ranges[lo - 1]
  if (range && (offset < range.end || (offset === range.end && range.includeEnd))) return range
}
function escaped(text, start) {
  let pos = start
  while (pos > 0 && text[pos - 1] === '\\') pos--
  return (start - pos) % 2 !== 0
}
function suggestions(data, offset) {
  if (at(data.ignored, offset)) return
  const prefix = data.masked.slice(Math.max(0, offset - 2048), offset)
  const match = prefix.match(/\\([a-zA-Z@]*)$/)
  if (match) {
    const start = offset - match[0].length
    if (escaped(data.masked, start)) return
    const items = []
    const query = match[1].toLowerCase()
    for (const map of [data.macros, matchCommands(query)]) {
      for (const entry of map.values()) {
        if (
          !entry.name.toLowerCase().startsWith(query) ||
          (map !== data.macros && data.macros.has(entry.name))
        )
          continue
        const pkg = entry.owner
        const active =
          data.imports.has(pkg) ||
          (pkg === 'amsmath' && data.imports.has('mathtools')) ||
          (pkg === 'amsfonts' && data.imports.has('amssymb'))
        const rank = pkg === 'Document' ? 0 : active ? 1 : pkg.startsWith('LaTeX') ? 2 : 3
        items.push({ ...entry, rank })
      }
    }
    return { items, start, command: true }
  }
  const pkg = prefix.match(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)$/)
  if (!pkg || escaped(data.masked, offset - pkg[0].length)) return
  const partial = pkg[1].split(',').at(-1).trimStart()
  if (!/^[a-zA-Z0-9._-]*$/.test(partial)) return
  const items = []
  const used = new Set(
    pkg[1]
      .split(',')
      .slice(0, -1)
      .map((s) => s.trim()),
  )
  for (const { name, owner } of matchPackages(partial))
    if (!used.has(name) && !data.imports.has(name)) items.push({ name, owner })
  return { items, start: offset - partial.length, command: false }
}
function symbolAt(data, offset) {
  const left = data.masked.slice(Math.max(0, offset - 80), offset + 1).match(/\\[A-Za-z]*$/)
  if (!left) return
  const start = offset + 1 - left[0].length
  if (escaped(data.masked, start)) return
  const name = data.masked.slice(start + 1).match(/^[A-Za-z]+/)?.[0]
  const glyph = commands.get(name)?.glyph
  if (glyph && !data.macros.has(name)) return { name, glyph, start, end: start + name.length + 1 }
}

function indexForDocuments() {
  const indexes = new WeakMap()
  return (doc) => {
    let cached = indexes.get(doc)
    if (cached?.version !== doc.version) {
      cached = { version: doc.version, ...scan(doc.getText()) }
      indexes.set(doc, cached)
    }
    return cached
  }
}
module.exports = { scan, at, suggestions, symbolAt, indexForDocuments }
