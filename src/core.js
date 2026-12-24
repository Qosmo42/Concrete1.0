'use strict'
const path = require('node:path')
const fs = require('node:fs')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { createInterface } = require('node:readline')

const { inside, confined, requireFile, requireOutput, checkTree, createRedactor } = require('./safety')
function source(file) {
  return fs.readFileSync(file, 'utf8').replace(/(?<!\\)%.*$/gm, '')
}

function findRoot(file, folder) {
  requireFile(folder, file)
  const seen = new Set()
  while (inside(folder, file) && /\.(tex|ltx)$/i.test(file)) {
    if (seen.has(file)) throw Error('Circular % !TeX root reference')
    seen.add(file)
    requireFile(folder, file)
    const magic = fs.readFileSync(file, 'utf8').match(/^\s*%\s*!TeX\s+root\s*=\s*(.+)$/im)
    if (!magic) {
      if (/\\documentclass\b/.test(source(file))) return file
      break
    }
    file = path.resolve(path.dirname(file), magic[1].trim().replace(/^"|"$/g, ''))
  }
  if (!inside(folder, file)) throw Error('The root document is outside the workspace.')
  for (let dir = path.dirname(file); inside(folder, dir); dir = path.dirname(dir)) {
    const main = path.join(dir, 'main.tex')
    if (confined(folder, main) && fs.statSync(main).isFile() && /\\documentclass\b/.test(source(main)))
      return main
    const candidates = fs
      .readdirSync(dir)
      .filter((n) => /\.(tex|ltx)$/i.test(n))
      .map((n) => path.join(dir, n))
      .filter(
        (f) => confined(folder, f) && fs.statSync(f).isFile() && /\\documentclass\b/.test(source(f)),
      )
    if (candidates.length === 1) return candidates[0]
    if (candidates.length > 1)
      throw Error(
        'Multiple root documents found. Add % !TeX root = ../paper.tex to the first line of the chapter.',
      )
    if (dir === folder) break
  }
  throw Error('No root document found. Open a .tex file containing \\documentclass.')
}

const { publishHtml } = require('./publish')
const { isNative, nativeArgs, nativeEnv, nativeResult } = require('./native')
const { env, argsFor } = require('./config')
const { requireProgram } = require('./runtime')
const { parseTranscript, indexSources } = require('./compat')
function layout(root, o = {}) {
  const cwd = path.dirname(root)
  const stem = o.jobName || path.parse(root).name
  const base = o.outputDirectory || 'build/retex'
  if (
    !stem ||
    /[/\\\0\r\n]/.test(stem) ||
    /^\.{1,2}$/.test(stem) ||
    (process.platform === 'win32' && stem.includes(':'))
  )
    throw Error('The job name must be a file name without a path.')
  if (path.parse(base).root || base.split(/[\\/]/).includes('..') || path.resolve(cwd, base) === cwd)
    throw Error('Choose an output folder inside the root document directory.')
  const dir = path.resolve(cwd, base, stem)
  if (o.engine && !require('./config').properties['retex.engine'].enum.includes(o.engine))
    throw Error('Unknown build mode')
  const work = path.join(dir, o.engine && o.engine !== 'auto' ? 'work-' + o.engine : 'work')
  return {
    root,
    workspaceFolder: o.workspaceFolder || cwd,
    cwd,
    dir,
    stem,
    work,
    pdf: path.join(dir, stem + '.pdf'),
    log: path.join(dir, 'build.log'),
    synctex: o.synctex,
    synctexExecutable: o.synctexExecutable,
  }
}

function useFandol(text, mode, platform = process.platform) {
  return (
    (mode === 'fandol' || (mode === 'auto' && platform === 'darwin')) &&
    /\\(?:documentclass|usepackage)\s*(?:\[[^\]]*\]\s*)?\{ctex(?:art|book|rep|beamer)?\}/.test(text) &&
    !/\bfontset\s*=/.test(text)
  )
}

function ensureDirectory(cwd, dir) {
  if (!inside(cwd, dir)) throw Error('Output path is outside the build directory.')
  let part = cwd
  for (const name of path.relative(cwd, dir).split(path.sep)) {
    part = path.join(part, name)
    if (!fs.existsSync(part)) fs.mkdirSync(part)
    if (!fs.lstatSync(part).isDirectory())
      throw Error('The output directory must be a real directory: ' + part)
  }
}
function prepare(target, o, mode = {}) {
  const t = { ...target }
  const folder = o.workspaceFolder || target.workspaceFolder || t.cwd
  requireFile(folder, t.root)
  requireOutput(folder, t.dir)
  if (mode.format || mode.task) {
    t.work = path.join(t.dir, 'exports', mode.format || mode.task)
    t.log = path.join(t.work, 'build.log')
  }
  if (mode.htmlStage) {
    t.work = mode.htmlStage
    t.log = path.join(t.dir, 'work-html', 'build.log')
  }
  const native = isNative(o.engine)
  if (!native && o.readLatexmkrc) {
    for (const name of ['.latexmkrc', 'latexmkrc']) {
      const local = path.join(t.cwd, name)
      if (fs.existsSync(local)) requireFile(folder, local)
    }
  }
  if (
    (!native || o.ctexFontset === 'fandol') &&
    useFandol(source(t.root), o.ctexFontset) &&
    !fs.existsSync(path.join(t.cwd, 'ctexopts.cfg'))
  )
    t.fonts = path.join(t.dir, 'fonts')
  if (mode.imports?.size) {
    // ReTeX searches the output directory before TEXINPUTS, even for ../foo.
    const depth = Math.max(
      ...[...mode.imports.keys()].map((name) => name.split(path.sep).filter((x) => x === '..').length),
    )
    const base = path.join(t.work, 'xr')
    t.work = path.resolve(base, 'out/', 'child/'.repeat(depth))
    for (const name of mode.imports.keys()) {
      const file = path.resolve(t.work, name)
      if (!inside(base, file) || file === path.join(t.work, t.stem + '.aux'))
        throw Error('Conflicting external auxiliary file path: ' + name)
    }
  }
  requireOutput(folder, t.work)
  requireOutput(folder, t.log)
  if (t.fonts) requireOutput(folder, path.join(t.fonts, 'ctexopts.cfg'))
  const args = native ? nativeArgs(t, o, mode) : argsFor(t, o, mode)
  const executable = native ? o['native.latexmkPath'] || 'latexmk' : o.executable
  return { t, args, executable, native }
}
function atomicWrite(file, data) {
  const tmp = file + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, data, { flag: 'wx' })
  fs.renameSync(tmp, file)
}

function publishFiles({ dir, work, stem, symbols }, o) {
  const folder = o.workspaceFolder || dir
  requireOutput(folder, dir)
  const files = o.synctex === false ? ['.pdf'] : ['.synctex.gz', '.pdf']
  for (const ext of files) {
    const file = path.join(dir, stem + ext)
    const tmp = file + '.' + process.pid + '.tmp'
    fs.copyFileSync(requireOutput(folder, path.join(work, stem + ext)), tmp, fs.constants.COPYFILE_EXCL)
    fs.renameSync(tmp, file)
  }
  atomicWrite(path.join(dir, 'symbols.json'), JSON.stringify(symbols || null))
}

async function compile(target, o, signal, onEvent, mode = {}) {
  if (mode.format !== 'html') return execute(target, o, signal, onEvent, mode)
  const parent = requireOutput(o.workspaceFolder || target.cwd, path.join(target.dir, 'work-html'))
  ensureDirectory(target.cwd, parent)
  const htmlStage = fs.mkdtempSync(path.join(parent, 'run-'))
  try {
    return await execute(target, o, signal, onEvent, { ...mode, htmlStage })
  } finally {
    requireOutput(o.workspaceFolder || target.cwd, htmlStage)
    fs.rmSync(htmlStage, { recursive: true, force: true })
  }
}
async function execute(target, o, signal, onEvent, mode) {
  const { t, args, executable, native } = prepare(target, o, mode)
  const { cwd, work, dir, stem, log } = t
  signal.throwIfAborted()
  ensureDirectory(cwd, work)
  checkTree(work)
  const childEnv = native ? nativeEnv(t, o, env()) : env(o)
  const program = requireProgram(executable, childEnv)
  for (const [name, text] of mode.imports || []) {
    const file = path.resolve(work, name)
    ensureDirectory(cwd, path.dirname(file))
    atomicWrite(file, text)
  }
  if (t.fonts) {
    ensureDirectory(cwd, t.fonts)
    const file = path.join(t.fonts, 'ctexopts.cfg')
    const content = '\\ExplSyntaxOn\n\\ctex_set:nn { option } { fontset = fandol }\n\\ExplSyntaxOff\n'
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) atomicWrite(file, content)
  }
  const clean = createRedactor(t.workspaceFolder, o)
  // Preserve the original file for editor navigation, but never use the
  // unfiltered diagnostic as a log event.
  function diagnostic(d) {
    const item = { ...d, message: clean(d.message) }
    if (d.help) item.help = [d.help].flat().map(clean)
    if (d.origin) item.origin = clean(d.origin)
    diagnostics.push(item)
    onEvent({ ...item, type: 'diagnostic', file: d.file && clean(d.file) })
  }
  const command = [executable, ...args]
    .map(clean)
    .map((s) => (/\s/.test(s) ? JSON.stringify(s) : s))
    .join(' ')
  onEvent({ type: 'log', message: command })
  const compat = o.engine && o.engine !== 'auto'
  let result,
    symbols,
    profile,
    diagnostics = [],
    report = [command],
    started = Date.now(),
    timer,
    timeout = false,
    streamError
  const group = native && process.platform !== 'win32'
  const rc = native ? require('./rc').snapshot(t, o) : undefined
  if (rc) args[args.indexOf('-r') + 1] = rc.file
  let child
  try {
    child = spawn(program, args, {
      cwd,
      env: childEnv,
      detached: group,
      signal: group ? undefined : signal,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (e) {
    rc?.dispose()
    throw e
  }
  function stop() {
    if (group && child.pid) {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch (e) {
        if (e.code !== 'ESRCH') child.kill()
      }
    } else child.kill()
  }
  if (group) signal.addEventListener('abort', stop, { once: true })
  function arm() {
    if (o.timeoutMs && !timer)
      timer = setTimeout(() => {
        timeout = true
        stop()
      }, o.timeoutMs)
  }
  arm()
  function finish(code) {
    clearTimeout(timer)
    timer = undefined
    signal.throwIfAborted()
    const transcript = report.join('\n') + '\n'
    requireOutput(t.workspaceFolder, log)
    requireOutput(t.workspaceFolder, work)
    checkTree(work)
    atomicWrite(log, clean(transcript))
    if (timeout) throw Error('Build timed out. Check retex.timeoutMs.')
    if (compat) {
      const parsed = native
        ? nativeResult(t, o, transcript, code, Date.now() - started)
        : parseTranscript(transcript, code, o.engine, Date.now() - started)
      result = parsed.result
      for (const d of parsed.diagnostics) diagnostic(d)
    }
    const draft = mode.task === 'check'
    const success = code === 0 && result && !result.errors && (result.status === 'ok' || draft)
    const built = { ...t, draft, result, diagnostics, profile, ok: !!success }
    if (!success) {
      built.message = clean(
        diagnostics.find((d) => d.severity === 'error')?.message ||
          report.at(-1) ||
          'ReTeX could not finish typesetting.',
      ).slice(0, 300)
      return built
    }
    if (mode.task) return built
    if (mode.format) {
      const ext = mode.format.startsWith('pdf') ? 'pdf' : mode.format
      const file = path.join(work, path.basename(result.output || stem + '.' + ext))
      if (!fs.existsSync(file) || !fs.statSync(file).size)
        throw Error('Missing or empty export: ' + file)
      if (mode.format === 'html' && o['export.htmlReader'] && o['export.htmlSplit'] === 'none') {
        const aux = path.join(work, stem + '.aux')
        const page = require('./html').readerPage(
          fs.readFileSync(file, 'utf8'),
          fs.existsSync(aux) ? fs.readFileSync(aux, 'utf8') : '',
        )
        const reader = path.join(work, stem + '.reader.html')
        atomicWrite(reader, page.html)
        const published = publishHtml(t, file, reader)
        onEvent({
          type: 'log',
          message:
            'HTML reader · Anchors added: ' +
            page.count +
            ' · Unresolved links: ' +
            page.missing +
            ' · ' +
            published.reader,
        })
        return { ...built, ...published, missing: page.missing }
      }
      if (mode.format === 'html') return { ...built, ...publishHtml(t, file) }
      return { ...built, exported: file }
    }
    const real = path.join(work, stem + '.pdf')
    const size = fs.statSync(real).size
    if (!size || !result.pages || size !== result.bytes)
      throw Error('The PDF page count or file size is invalid. See ' + log)
    if (o.symbols !== false && compat) symbols = indexSources(t, o.workspaceFolder || cwd)
    if (o.symbols === false) symbols = undefined
    if (!mode.deferPublish) publishFiles({ ...built, symbols }, o)
    return { ...built, symbols }
  }
  const errors = createInterface({ input: child.stderr, crlfDelay: Infinity })
  errors.on('line', (line) => {
    report.push(line)
    onEvent({ type: 'log', message: clean(line) })
  })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  lines.on('line', (line) => {
    if (signal.aborted || streamError) return
    if (compat || !line.startsWith('{')) {
      report.push(line)
      return
    }
    let event
    try {
      event = JSON.parse(line)
    } catch {
      report.push(line)
      return
    }
    try {
      if (event.type === 'symbols') {
        const { places, labels, bibliography } = event
        symbols = { places, labels, bibliography }
        return
      }
      if (event.type !== 'progress') report.push(line)
      if (event.type === 'build-started') {
        started = Date.now()
        arm()
      }
      if (event.type === 'profile') profile = event
      if (event.type === 'diagnostic') return diagnostic(event)
      if (event.type === 'log') return onEvent({ type: 'log', message: clean(event.message) })
      onEvent(event)
      if (event.type === 'finished') {
        result = event
        if (mode.watch) {
          mode.onCycle(finish(0))
          report = [command]
          result = symbols = undefined
          diagnostics = []
        }
      }
    } catch (e) {
      streamError = e
      child.kill()
    }
  })
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', (err) => {
        if (err.name !== 'AbortError') reject(err)
      })
      child.once('close', resolve)
    })
    if (streamError) throw streamError
    signal.throwIfAborted()
    if (mode.watch)
      throw Error(
        timeout
          ? 'Incremental build timed out.'
          : 'ReTeX watch stopped: ' + clean(report.at(-1)).slice(0, 300),
      )
    return finish(code)
  } finally {
    clearTimeout(timer)
    if (group) signal.removeEventListener('abort', stop)
    rc?.dispose()
    lines.close()
    errors.close()
  }
}
async function sync(target, position) {
  if (target.synctex === false) throw Error('Enable SyncTeX in Settings and rebuild.')
  const { cwd, pdf } = target
  const folder = target.workspaceFolder || cwd
  requireOutput(folder, pdf)
  requireOutput(folder, path.join(target.dir, target.stem + '.synctex.gz'))
  const args = position.file
    ? ['view', '-i', position.line + ':1:' + path.relative(cwd, position.file), '-o', pdf]
    : ['edit', '-o', [position.page, position.x, position.y, pdf].join(':')]
  const childEnv = env()
  const program = requireProgram(target.synctexExecutable || 'synctex', childEnv)
  const { stdout } = await promisify(execFile)(program, args, {
    cwd,
    env: childEnv,
    timeout: 5000,
  })
  const read = (key) => stdout.match(new RegExp('^' + key + ':(.+)$', 'm'))?.[1]
  if (position.file && read('Page')) return { page: +read('Page'), x: +read('x'), y: +read('y') }
  if (!position.file && read('Input')) {
    let file = path.resolve(cwd, read('Input'))
    // SyncTeX may return the canonical macOS path for an aliased workspace.
    // Map only the real workspace prefix, then run the normal file checks.
    if (!inside(folder, file)) {
      const real = fs.realpathSync(folder)
      if (inside(real, file)) file = path.join(folder, path.relative(real, file))
    }
    return { file: requireFile(folder, file), line: +read('Line') }
  }
  throw Error('No SyncTeX record here. Try a nearby line of text.')
}

module.exports = { publishFiles, inside, findRoot, layout, useFandol, compile, sync, prepare, argsFor }
