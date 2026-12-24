'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

function inside(dir, file) {
  const rel = path.relative(dir, file)
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)
}
// Validate existing components before any read. Missing output components are
// permitted, but output paths must not contain links (including broken links).
function confined(folder, file, output = false) {
  if (!inside(folder, file)) return false
  try {
    const real = fs.realpathSync(folder)
    let current = folder
    for (const name of path.relative(folder, file).split(path.sep)) {
      current = path.join(current, name)
      const s = fs.lstatSync(current, { throwIfNoEntry: false })
      if (!s) return output
      if (s.isSymbolicLink() && (output || !inside(real, fs.realpathSync(current)))) return false
      if (output && s.isFile() && s.nlink > 1) return false
    }
    return inside(real, fs.realpathSync(file))
  } catch {
    return false
  }
}
function requireFile(folder, file) {
  if (!confined(folder, file) || !fs.statSync(file).isFile())
    throw Error('File missing or outside the workspace · ' + path.basename(file))
  return file
}
function requireOutput(folder, file) {
  if (!confined(folder, file, true))
    throw Error('Output path contains a link or is outside the workspace · ' + path.basename(file))
  return file
}
function checkTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) checkTree(p)
    else if (!entry.isFile() || fs.lstatSync(p).nlink !== 1)
      throw Error('Build directory contains a link or special file · ' + entry.name)
  }
}
// Keep one mask per invocation so echoed values can be removed from stderr,
// diagnostics and JSON logs without changing the arguments sent to the tool.
function createRedactor(folder, options = {}, customArgs = []) {
  const replacements = new Map()
  function hide(value) {
    if (!value) return
    replacements.set(value, '[redacted]')
    replacements.set(JSON.stringify(value).slice(1, -1), '[redacted]')
  }
  function hideOption(arg) {
    const equals = arg.indexOf('=')
    if (equals < 0) return
    const value = arg.slice(equals + 1)
    // Do not replace every digit in the log for an option such as --level=1.
    replacements.set(arg, arg.slice(0, equals + 1) + '[redacted]')
    if (value.length >= 4 || /token|secret|password|passwd|key|auth/i.test(arg.slice(0, equals)))
      hide(value)
  }
  for (const arg of options.extraArgs || []) hideOption(arg)
  for (const [key, value] of Object.entries(options.environment || {})) {
    if (/token|secret|password|passwd|api[_-]?key|credential|auth/i.test(key)) hide(value)
  }
  for (const arg of customArgs) {
    if (arg.startsWith('-')) hideOption(arg)
    else hide(arg)
  }
  function addPath(p, label) {
    replacements.set(p, label)
    replacements.set(encodeURI(p), label)
    if (p.includes('\\')) {
      replacements.set(JSON.stringify(p).slice(1, -1), label)
      const unix = p.replaceAll('\\', '/')
      replacements.set(unix, label)
      replacements.set(encodeURI(unix), label)
    }
  }
  for (const [p, label] of [
    ...[folder].flat().map((p) => [p, '${workspaceFolder}']),
    [os.homedir(), '${HOME}'],
    [os.tmpdir(), '${tmp}'],
  ]) {
    if (!p || p === path.parse(p).root) continue
    addPath(path.resolve(p), label)
    try {
      addPath(fs.realpathSync(p), label)
    } catch {}
  }
  const entries = [...replacements].sort((a, b) => b[0].length - a[0].length)
  return (text) => {
    let result = String(text)
    for (const [value, label] of entries) result = result.replaceAll(value, label)
    return result
      .replace(/(https?:\/\/)[^/\s@]+@/gi, '$1[redacted]@')
      .replace(/(\bBearer[ \t]+)[^\s"',]+/gi, '$1[redacted]')
      .replace(
        /(\b(?:token|access[_-]?token|api[_-]?key|password|passwd|secret|client[_-]?secret)["']?[ \t]*[:=][ \t]*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s&"',}]+)/gi,
        '$1[redacted]',
      )
  }
}
function redact(text, folder) {
  return createRedactor(folder)(text)
}
module.exports = { inside, confined, requireFile, requireOutput, checkTree, redact, createRedactor }
