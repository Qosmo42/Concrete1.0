'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { dependencies } = require('./scan')
const { requireFile } = require('./safety')
const { inside, layout, compile, publishFiles } = require('./core')

// Resolve literal paths relative to the TeX process cwd, including commands in
// preamble files. Dynamic macros and prebuilt aux-only documents stay with TeX.
function project(target, options, getOptions) {
  const folder = options.workspaceFolder
  const order = [],
    nodes = new Map(),
    outputs = new Set(),
    files = new Set()
  function visit(t, o) {
    requireFile(folder, t.root)
    if (nodes.has(t.root)) return nodes.get(t.root)
    if (outputs.has(t.pdf))
      throw Error(
        'Documents share the same output path. Clear retex.jobName or use separate root directories.',
      )
    outputs.add(t.pdf)
    const node = { target: t, options: o, deps: new Map(), links: [], sources: new Set() }
    nodes.set(t.root, node)
    const parsed = new Set()
    function scan(file) {
      const canonical = fs.realpathSync(file)
      if (parsed.has(canonical)) return
      parsed.add(canonical)
      node.sources.add(file)
      files.add(file)
      for (const { cmd, prefix, value } of dependencies(fs.readFileSync(file, 'utf8'))) {
        const name = value.trim()
        if (!name || path.isAbsolute(name)) continue
        const file = path.resolve(t.cwd, /\.(tex|ltx)$/i.test(name) ? name : name + '.tex')
        if (!inside(folder, file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue
        requireFile(folder, file)
        if (cmd !== 'externaldocument') {
          scan(file)
          continue
        }
        if (!options.externalDocuments) continue
        if (file === t.root) throw Error('A document cannot reference itself: ' + name)
        const depOptions = getOptions({ root: file })
        depOptions.engine = options.engine
        const dep = visit(layout(file, depOptions), depOptions)
        node.deps.set(path.normalize(name + '.aux'), dep)
        node.links.push({ dep, prefix: prefix || '' })
      }
    }
    scan(t.root)
    order.push(node)
    return node
  }
  const main = visit(target, options)
  return { main, order, files }
}

// xr recursively opens \\@input from \\include. Inline these aux fragments to
// avoid collisions between two papers which both have e.g. sections/intro.aux.
function readAux(built) {
  const seen = new Set()
  function read(file) {
    if (
      seen.has(file) ||
      !inside(built.work, file) ||
      !fs.existsSync(file) ||
      !inside(fs.realpathSync(built.work), fs.realpathSync(file))
    )
      return ''
    seen.add(file)
    return fs
      .readFileSync(file, 'utf8')
      .replace(/^\\@input\{([^{}]+\.aux)\}\s*$/gm, (_, name) => read(path.resolve(built.work, name)))
  }
  const text = read(path.join(built.work, built.stem + '.aux'))
  if (!text) throw Error('External document did not generate an auxiliary file: ' + built.root)
  return text
}

// ReTeX numbers imported labels with their xr prefix, but source positions
// can carry the original name. Restrict each import to that paper's sources.
function indexImports(n) {
  const index = n.built.symbols
  if (!index) return
  const places = (index.places || []).filter(
    (p) => p.kind !== 'label' || n.sources.has(path.resolve(n.target.cwd, p.file)),
  )
  const seen = new Set(places.filter((p) => p.kind === 'label').map((p) => p.name))
  for (const { dep, prefix } of n.links) {
    for (const p of dep.built.symbols?.places || []) {
      if (p.kind !== 'label') continue
      const file = path.resolve(dep.target.cwd, p.file)
      const name = prefix + p.name
      if (!dep.sources.has(file) || seen.has(name)) continue
      seen.add(name)
      places.push({ ...p, name, file: path.relative(n.target.cwd, file) })
    }
  }
  index.places = places
}

async function compileProject(plan, signal, events, mode) {
  const { order, main } = plan
  const log = (message) => events({ type: 'log', message })
  const separate = mode.format || mode.task
  const needed = order.filter(
    (n) => n !== main || !separate || order.some((other) => [...other.deps.values()].includes(main)),
  )
  const dirty = (n) => !n.built || [...n.deps].some(([key, dep]) => n.imports.get(key) !== dep.aux)
  async function build(n, flags) {
    signal.throwIfAborted()
    const imports = new Map([...n.deps].map(([key, dep]) => [key, dep.aux || '\\relax\n']))
    const b = await compile(n.target, n.options, signal, events, {
      ...flags,
      imports,
      deferPublish: true,
    })
    if (!b.ok && n !== main)
      throw Error(
        'External document ' + path.basename(n.target.root) + ' failed to build · ' + b.message,
      )
    n.imports = imports
    return b
  }
  for (let round = 1; round <= main.options.externalRounds; round++) {
    for (const n of needed) {
      if (!dirty(n)) continue
      log(
        'Cross-document build · Round ' + round + ' · ' + path.relative(main.target.cwd, n.target.root),
      )
      n.built = await build(n, {})
      if (!n.built.ok) return n.built
      n.aux = readAux(n.built)
    }
    if (!needed.some(dirty)) {
      signal.throwIfAborted()
      for (const n of needed)
        if (n !== main || !separate) {
          if (n.links.length) indexImports(n)
          publishFiles(n.built, n.options)
        }
      if (separate) return build(main, mode)
      return main.built
    }
  }
  throw Error(
    'Cross-document references are still changing after ' +
      main.options.externalRounds +
      ' rounds. Check for circular references or adjust retex.externalRounds.',
  )
}
module.exports = { project, compileProject, readAux }
