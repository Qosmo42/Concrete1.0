'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')
const { execFile } = require('node:child_process')
const exec = promisify(execFile)
function absolute(file, paths) {
  // A drive-relative path or a lone leading slash still depends on the cwd.
  return paths === path.win32
    ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/.test(file)
    : paths.isAbsolute(file)
}
function safePath(value, paths = path) {
  const dirs = (value || '').split(paths.delimiter).filter((dir) => absolute(dir, paths))
  // An empty PATH can itself mean "search the current directory".
  if (dirs.length) return dirs.join(paths.delimiter)
  if (paths === path.win32) return paths.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
  return '/usr/bin:/bin'
}
function programCandidates(program, searchPath, paths = path) {
  if (!program) return []
  const full = absolute(program, paths)
  if (!full && paths.basename(program) !== program) return []
  if (paths === path.win32) {
    if (/\.(bat|cmd)$/i.test(program)) return []
    if (!paths.extname(program)) program += '.exe'
  }
  if (full) return [program]
  return safePath(searchPath, paths)
    .split(paths.delimiter)
    .map((dir) => paths.join(dir, program))
}
function resolveProgram(program, env) {
  // Windows adds .exe during lookup. A directory selected by its absolute
  // path should never resolve to a different file beside it.
  if (process.platform === 'win32' && absolute(program, path) && !path.extname(program)) {
    try {
      if (fs.statSync(program, { throwIfNoEntry: false })?.isDirectory())
        return { path: program, error: 'Expected an executable file, got a directory' }
    } catch (e) {
      if (e.code === 'EACCES' || e.code === 'EPERM')
        return { path: program, error: 'Permission denied at the configured path' }
    }
  }
  let failure
  for (const file of programCandidates(program, env.PATH)) {
    try {
      if (!fs.statSync(file).isFile()) {
        failure ||= { path: file, error: 'Expected an executable file, got a directory or special file' }
        continue
      }
      fs.accessSync(file, fs.constants.X_OK)
      // TeX selects its format by argv[0]. Keep the symlink name.
      return { path: file }
    } catch (e) {
      if (e.code === 'EACCES' || e.code === 'EPERM')
        failure ||= { path: file, error: 'Permission denied. Check the file’s execute permissions.' }
    }
  }
  return (
    failure || {
      path: program,
      error: path.isAbsolute(program)
        ? 'Executable not found at the configured path'
        : 'Not found on PATH',
    }
  )
}
function requireProgram(program, env) {
  const file = resolveProgram(program, env)
  if (file.error) throw Error(file.error + ' · ' + program)
  return file.path
}
async function probe(tool, program, env, run = exec) {
  env = { ...env, PATH: safePath(env.PATH) }
  const row = { tool, ...resolveProgram(program, env), ok: false }
  if (row.error) return row
  const file = row.path
  try {
    const args =
      tool === 'latexmk'
        ? ['-norc', '-v']
        : tool === 'latexindent'
          ? ['-v']
          : tool === 'synctex'
            ? ['help']
            : ['--version']
    const { stdout, stderr } = await run(file, args, { env, timeout: 8000, maxBuffer: 512 * 1024 })
    const lines = (stdout + '\n' + stderr).trim().split(/\r?\n/)
    const text = lines
      .find((l) =>
        tool === 'retex'
          ? /^retex \d+\./i.test(l)
          : tool === 'synctex'
            ? /version \d/i.test(l)
            : l.trim(),
      )
      ?.trim()
    if (!text) return { ...row, error: 'Unrecognized version information' }
    return {
      ...row,
      ok: true,
      version: text,
      ...(tool === 'retex' ? { texlive: lines.find((l) => /^TeX Live /.test(l)) } : {}),
    }
  } catch (e) {
    const denied = e.code === 'EACCES' || e.code === 'EPERM'
    if (e.code === 'ENOENT') row.error = 'Executable or its interpreter not found'
    else if (denied) row.error = 'Permission denied when starting the executable'
    else if (e.killed) row.error = 'Version check timed out'
    else if (e.signal) row.error = 'Version check stopped by ' + e.signal
    else row.error = 'Version check failed (' + (e.code ?? 'unknown error') + ')'

    // Quarantine alone does not imply a block. Only investigate plausible launch failures.
    if (
      tool === 'retex' &&
      process.platform === 'darwin' &&
      (denied || e.killed || e.signal === 'SIGKILL')
    ) {
      try {
        const { stdout } = await run('/usr/bin/xattr', ['-p', 'com.apple.quarantine', file], {
          env,
          timeout: 1500,
          maxBuffer: 4096,
        })
        if (stdout.trim()) {
          row.quarantined = true
          row.error += '. macOS Gatekeeper may have blocked this download.'
        }
      } catch {
        // Missing attributes and unavailable system tools must preserve the original diagnosis.
      }
    }
    return row
  }
}
module.exports = { probe, safePath, requireProgram, programCandidates }
