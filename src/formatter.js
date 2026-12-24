'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { requireFile, createRedactor } = require('./safety')
const { execFile } = require('node:child_process')
const { env, expand } = require('./config')
const { requireProgram } = require('./runtime')

function yamlFiles(file, folder, custom = []) {
  const vars = { workspaceFolder: folder, fileDirname: path.dirname(file), rootDir: folder }
  if (custom.length)
    return custom.map((value) => {
      const p = path.resolve(folder, expand(value, vars))
      if (!fs.existsSync(p)) throw Error('YAML settings file not found: ' + p)
      return requireFile(folder, p)
    })
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const files = ['localSettings.yaml', '.localSettings.yaml', 'latexindent.yaml', '.latexindent.yaml']
      .map((n) => path.join(dir, n))
      .filter((p) => fs.existsSync(p))
    if (files.length) return files.map((f) => requireFile(folder, f))
    if (dir === folder || dir === path.dirname(dir) || path.relative(folder, dir).startsWith('..'))
      return []
  }
}

function formatterArgs(file, folder, o, editor, cruft, range) {
  const args = ['-c=' + cruft]
  if (o.settings === 'defaults') args.push('-d')
  else if (o.settings !== 'user') {
    // latexindent splits commas, expands '+' and appends .yaml to other
    // suffixes. Use unambiguous names inside this invocation's private dir.
    const files = yamlFiles(file, folder, o.yamlFiles).map((source, i) => {
      if (!/[,+\r\n]/.test(source) && source.endsWith('.yaml')) return source
      if (/[,+\r\n]/.test(cruft)) throw Error('Use a temporary directory without commas or plus signs.')
      const copy = path.join(cruft, 'settings-' + i + '.yaml')
      fs.writeFileSync(copy, fs.readFileSync(source), { flag: 'wx', mode: 0o600 })
      return copy
    })
    if (files.length) args.push('-l=' + files.join(','))
  }
  const yaml = []
  if (o.settings !== 'defaults' && o.indent && o.indent !== 'yaml') {
    const tabs = o.indent === 'tab' || (o.indent === 'editor' && !editor.insertSpaces)
    const count = o.indent === 'editor' ? editor.tabSize : o.indentSize
    yaml.push(tabs ? 'defaultIndent:"\\t"' : "defaultIndent:'" + ' '.repeat(count) + "'")
  }
  if (o.settings !== 'defaults' && o.yaml) yaml.push(o.yaml)
  if (yaml.length) args.push('-y=' + yaml.join(','))
  if (o.modifyLineBreaks) args.push('-m')
  const replace = { respectVerbatim: '-rv', all: '-r', only: '-rr' }[o.replacement]
  if (replace) args.push(replace)
  if (o.gcString) args.push('--GCString')
  for (const arg of o.extraArgs || []) {
    if (
      !/^--?(?:trace|t|tt|logFilePreferences|GCString|yaml|y|local|l|modifylinebreaks|m|onlydefault|d|replacement|replacementrespectverb|onlyreplacement|r|rv|rr)(?:=.*)?$/.test(
        arg,
      )
    )
      throw Error('Invalid or conflicting latexindent argument.')
    args.push(arg)
  }
  // For structural changes use native line isolation. Plain indentation can use
  // the outer environment to determine the indentation of a single line.
  if (range && (o.modifyLineBreaks || replace || o.extraArgs?.length))
    args.push('--lines=' + (range.first + 1) + '-' + (range.last + 1))
  return [...args, '-']
}

async function runFormatter({ file, folder, text, options: o, editor, range, signal }) {
  if (o.maxFileSizeKB && Buffer.byteLength(text) > o.maxFileSizeKB * 1024)
    throw Error('File exceeds the retex.format.maxFileSizeKB limit.')
  if (!text.trim()) return text
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'retex-indent-'))
  try {
    const args = formatterArgs(file, folder, o, editor, dir, range)
    const childEnv = env()
    const program = requireProgram(o.executable || 'latexindent', childEnv)
    const clean = createRedactor(folder, o)
    const result = await new Promise((resolve, reject) => {
      const child = execFile(
        program,
        args,
        {
          cwd: path.dirname(file),
          env: childEnv,
          encoding: 'utf8',
          signal,
          timeout: o.timeoutMs ?? 15000,
          maxBuffer: Math.max(8 * 1024 * 1024, Buffer.byteLength(text) * 5),
        },
        (err, out, stderr) => {
          if (err) {
            if (err.code === 'ENOENT')
              return reject(Error('Cannot find latexindent. Check retex.format.executable.'))
            if (err.killed && !signal?.aborted)
              return reject(Error('latexindent timed out or was terminated.'))
            return reject(
              Error(clean(stderr || 'latexindent failed. Check its settings.').slice(0, 700)),
            )
          }
          if (!out.trim() || out.includes('\u0000'))
            return reject(Error('latexindent did not return a valid document.'))
          resolve(out)
        },
      )
      child.stdin.on('error', (err) => {
        if (err.code !== 'EPIPE') reject(err)
      })
      child.stdin.end(text)
    })
    const log = await fs.promises.readFile(path.join(dir, 'indent.log'), 'utf8').catch(() => '')
    const failure = log.match(
      /^.*(?:FATAL|ERROR:|YAML.*(?:parse error|not valid)|yaml file not found:).*$/im,
    )
    if (failure) throw Error(clean(failure[0].trim()))
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const output = result.replace(/\r\n?/g, '\n').replace(/\n/g, eol)
    if (!range) return output
    const lines = text.split(eol),
      after = output.split(eol)
    const { first, last } = range
    const suffix = lines.length - last - 1
    if (after.length < first + suffix)
      throw Error('Formatting canceled because the line count changed outside the selection.')
    if (
      after.length !== lines.length &&
      (lines.slice(0, first).join(eol) !== after.slice(0, first).join(eol) ||
        lines.slice(last + 1).join(eol) !== after.slice(after.length - suffix).join(eol))
    )
      throw Error('Cannot safely isolate the selection. Format the entire document instead.')
    return [
      ...lines.slice(0, first),
      ...after.slice(first, after.length - suffix),
      ...lines.slice(last + 1),
    ].join(eol)
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true })
  }
}

// Trim common whole lines so unchanged sections retain selections and markers.
function changes(before, after) {
  if (before === after) return
  let start = 0,
    end = before.length,
    tail = after.length
  while (start < end && before[start] === after[start]) start++
  start = start ? before.lastIndexOf('\n', start - 1) + 1 : 0
  while (end > start && tail > start && before[end - 1] === after[tail - 1]) {
    end--
    tail--
  }
  while (end < before.length && before[end - 1] !== '\n') {
    end++
    tail++
  }
  return { start, end, text: after.slice(start, tail) }
}
module.exports = { yamlFiles, formatterArgs, runFormatter, changes }
