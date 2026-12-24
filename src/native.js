'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { parseTranscript } = require('./compat')
const engines = {
  'native-latexmk': '',
  'native-pdflatex': '-pdf',
  'native-xelatex': '-pdfxe',
  'native-lualatex': '-pdflua',
}
const isNative = (mode) => Object.hasOwn(engines, mode)
function nativeArgs(t, o, mode) {
  if (mode.watch) throw Error('Use build on save for native engines. Watch requires ReTeX Auto.')
  if (mode.format || mode.task === 'profile') throw Error('Export and profiling require ReTeX Auto.')
  const args = ['-norc']
  const approved = require('./rc').approvedFile(t, o)
  if (approved) args.push('-r', approved)
  const flag = engines[o.engine]
  if (flag) args.push(flag)
  // Fixed Perl expression, independent of document names or user settings.
  else args.push('-e', '$pdf_mode ||= 1;')
  args.push('-interaction=nonstopmode', '-file-line-error', '-view=none', '-pvc-')
  if (o.haltOnError) args.push('-halt-on-error')
  if (o.shellEscape === 'enabled') args.push('-shell-escape')
  else if (o.shellEscape === 'restricted') args.push('-shell-restricted')
  else args.push('-no-shell-escape')
  if (o.engine === 'native-lualatex' || o.engine === 'native-latexmk') {
    // latexmk forwards ordinary options to every engine. Limit Lua switches
    // to its LuaLaTeX rules, including a project-selected $pdf_mode.
    const socket = o.socket === true ? '--socket' : '--nosocket'
    const flags = o.safer ? socket + ' --safer' : socket
    args.push('-e', 'push @extra_lualatex_options, qw(' + flags + ');')
  }
  if (o.synctex !== false && !mode.task) args.push('-synctex=1')
  if (o.recorder !== false || o.symbols !== false) args.push('-recorder')
  if (o.jobName) args.push('-jobname=' + t.stem)
  if (
    mode.imports?.size ||
    (o.synctex !== false &&
      !mode.task &&
      fs.existsSync(path.join(t.work, t.stem + '.pdf')) &&
      !fs.existsSync(path.join(t.work, t.stem + '.synctex.gz')))
  )
    args.push('-g')
  const work = path.relative(t.cwd, t.work).split(path.sep).join('/')
  return [...args, '-outdir=' + work, '-auxdir=' + work, './' + path.basename(t.root)]
}
function nativeEnv(t, o, base) {
  const result = { ...base }
  // latexmk runs makeindex in its auxiliary directory. Keep project styles visible.
  if (t.cwd) result.INDEXSTYLE = t.cwd + path.delimiter + (result.INDEXSTYLE || '')
  const inputs = [...(o.texInputs || [])]
  if (t.fonts) inputs.unshift(t.fonts)
  if (inputs.length) result.TEXINPUTS = [...inputs, result.TEXINPUTS || ''].join(path.delimiter)
  const exe = o['native.latexmkPath']
  if (exe && path.isAbsolute(exe)) {
    const dir = path.dirname(exe)
    if (!dir.includes(path.delimiter)) result.PATH = dir + path.delimiter + result.PATH
  }
  return result
}
function nativeResult(t, o, transcript, code, elapsed) {
  const log = path.join(t.work, t.stem + '.log')
  const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''
  const id = text.match(/^This is (pdfTeX|XeTeX|Lua(?:HB)?TeX)/)?.[1]
  const engine = { pdfTeX: 'pdflatex', XeTeX: 'xelatex', LuaHBTeX: 'lualatex', LuaTeX: 'lualatex' }[id]
  const parsed = parseTranscript(text || transcript, code, engine || o.engine, elapsed)
  const r = parsed.result
  r.mode = o.engine
  r.passes = (transcript.match(/^Run number \d+ of rule '(?:pdf|xe|lua)?latex'/gm) || []).length
  if (code !== 0) {
    if (!parsed.diagnostics.some((d) => d.file && d.severity === 'error')) {
      const failure = parseTranscript(transcript, code, r.engine, elapsed)
      parsed.diagnostics = failure.diagnostics
      const cause = transcript.match(
        /^(?:Index style file .+ not found\.|.*?: command not found|Latexmk: Failure .+|! .+)$/m,
      )
      if (cause) parsed.diagnostics.unshift({ severity: 'error', message: cause[0] })
    }
    return parsed
  }
  // XeLaTeX records XDV bytes; a cached latexmk build may print no TeX output.
  const file = path.join(t.work, t.stem + '.pdf')
  const pages = text
    .replace(/\r?\n/g, '')
    .match(/Output written on .*?\.(?:pdf|xdv|dvi)"?\s*\((\d+) pages?\b/i)
  if (!pages || !fs.existsSync(file))
    throw Error('latexmk did not produce a verifiable PDF. See ' + t.log)
  const header = Buffer.alloc(5)
  const fd = fs.openSync(file, 'r')
  try {
    fs.readSync(fd, header)
  } finally {
    fs.closeSync(fd)
  }
  if (header.toString() !== '%PDF-') throw Error('The native output is missing the PDF header.')
  r.pages = Number(pages[1])
  r.bytes = fs.statSync(file).size
  if (o.engine !== 'native-latexmk' && engine !== o.engine.slice(7))
    throw Error(
      'The engine does not match the selected mode. Check latexmkrc. The log reports ' +
        (id || 'an unknown engine'),
    )
  return parsed
}
module.exports = { isNative, nativeArgs, nativeEnv, nativeResult }
