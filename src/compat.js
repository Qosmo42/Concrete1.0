// --compat produces the TeX transcript instead of JSON, even with --message-format=json.
const path = require('node:path')
const fs = require('node:fs')

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function transcriptDiagnostic(line) {
  // ReTeX prefixes its own diagnostics. The prefix is not part of the file name.
  const text = line.replace(/^retex:\s+/i, '')
  const location = text.match(
    /^(.+?\.(?:tex|sty|cls|bib|aux|bbl|def|cfg|ltx|fd|clo)):(\d+):(?:(\d+):)?\s*(.+)$/i,
  )
  const at = {}
  if (location) {
    at.file = location[1]
    at.line = +location[2]
    if (location[3]) at.column = +location[3]
  }
  const message = location ? location[4] : text
  const label = message.match(/^(error|warning|hint|note|info)(?:\s+\(([^)]+)\))?:\s*(.*)$/i)
  if (label && (location || text !== line || label[2])) {
    const level = label[1].toLowerCase()
    const severity = level === 'error' || level === 'warning' ? level : 'hint'
    const diagnostic = { ...at, severity, message: label[3] }
    if (label[2]) diagnostic.origin = /^bibtex$/i.test(label[2]) ? 'BibTeX' : label[2]
    return diagnostic
  }
  const warning = message.match(/^(?:LaTeX(?: Font)?|Package \S+|Class \S+) Warning:\s*(.*)$/i)
  if (warning) return { ...at, severity: 'warning', message: warning[1] }
  // TeX's -file-line-error output often has no explicit severity.
  if (location) return { ...at, severity: 'error', message }
}

function parseTranscript(text, code, engine, elapsed) {
  const passes = text.split(/^This is retex,/m)
  const lines = passes.at(-1).replace(/\r/g, '')
  const diagnostics = []
  for (const line of lines.split('\n')) {
    const diagnostic = transcriptDiagnostic(line)
    if (diagnostic) diagnostics.push(diagnostic)
  }
  if (code !== 0 && !diagnostics.some((d) => d.severity === 'error')) {
    // A failed process may end with a warning. Do not repeat it as the error.
    const cause = lines.match(/^! (.+)$/m)?.[1]
    diagnostics.push({
      severity: 'error',
      message:
        cause ||
        (!diagnostics.length && lines.trim().slice(-350)) ||
        'Engine exited with code ' + code + '. See the build log.',
    })
  }
  const pdf = lines.match(/Output written on [\s\S]*?\.pdf\s*\((\d+) pages?,\s*([\d\s]+) bytes?\)/i)
  const errors = diagnostics.filter((d) => d.severity === 'error').length
  return {
    diagnostics,
    result: {
      engine,
      status: code === 0 && !errors ? 'ok' : 'failed',
      errors,
      warnings: diagnostics.filter((d) => d.severity === 'warning').length,
      seconds: Math.round(elapsed) / 1000,
      passes: Math.max(1, passes.length - 1),
      pages: pdf ? +pdf[1] : 0,
      bytes: pdf ? +pdf[2].replace(/\s/g, '') : 0,
    },
  }
}

function indexSources(t, folder) {
  const { confined, requireFile, requireOutput } = require('./safety')
  requireFile(folder, t.root)
  for (const ext of ['.aux', '.fls']) requireOutput(folder, path.join(t.work, t.stem + ext))
  const { cwd, work, root, stem } = t
  const files = new Set([root]),
    bib = new Set()
  const places = [],
    labels = [],
    bibliography = []
  const allowed = (f) => confined(folder, f) && fs.statSync(f).isFile()
  for (const m of read(path.join(work, stem + '.fls')).matchAll(/^INPUT (.+\.tex)$/gm)) {
    const file = path.resolve(cwd, m[1])
    if (allowed(file) && !file.startsWith(work + path.sep)) files.add(file)
  }
  for (const m of read(path.join(work, stem + '.aux')).matchAll(
    /^\\newlabel\{([^}]+)\}\{\{(.*?)\}\{([^}]*)\}/gm,
  ))
    labels.push({ name: m[1], number: m[2], page: m[3] })
  const levels = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph']
  for (const file of files) {
    const lines = read(file).split(/\r?\n/)
    lines.forEach((line, i) => {
      const plain = line.replace(/(?<!\\)%.*/, '')
      for (const m of plain.matchAll(
        /\\(part|chapter|section|subsection|subsubsection|paragraph|label|bibliography|addbibresource)\*?(?:\[[^\]]*\])?\s*\{([^}]+)\}/g,
      )) {
        if (/bib/.test(m[1])) {
          for (const name of m[2].split(',')) {
            const f = path.resolve(cwd, name.trim().replace(/\.bib$/, '') + '.bib')
            if (allowed(f)) bib.add(f)
          }
        } else
          places.push({
            file: path.relative(cwd, file),
            name: m[2],
            kind: m[1] === 'label' ? 'label' : 'section',
            level: levels.indexOf(m[1]),
            line: i + 1,
          })
      }
    })
  }
  for (const file of bib) {
    let item
    read(file)
      .split(/\r?\n/)
      .forEach((line, i) => {
        const key = line.match(/^\s*@(?!(?:string|preamble|comment)\b)\w+\s*[({]\s*([^,\s]+)\s*,/i)
        if (key) {
          item = { file: path.relative(cwd, file), line: i + 1, key: key[1] }
          bibliography.push(item)
        }
        const field = line.match(/^\s*(year|title|author)\s*=\s*[{"\s]*(.*?)["},\s]*$/i)
        if (item && field) item[field[1].toLowerCase()] = field[2]
      })
  }
  return { places, labels, bibliography }
}
module.exports = { parseTranscript, indexSources }
