'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { programCandidates, requireProgram, probe } = require('../src/runtime')
const { env } = require('../src/config')
const { layout, prepare } = require('../src/core')
const { redact } = require('../src/safety')

test('Windows tool lookup accepts executable names and fully qualified paths', () => {
  const search = ';;.;bin;C:tools;\\local;C:\\TeX Live\\bin;D:\\Tools'
  const find = (name) => programCandidates(name, search, path.win32)
  assert.deepEqual(find('latexmk'), ['C:\\TeX Live\\bin\\latexmk.exe', 'D:\\Tools\\latexmk.exe'])
  assert.deepEqual(find('latexmk.exe'), find('latexmk'))
  assert.deepEqual(find('D:\\Tools\\latexmk.exe'), ['D:\\Tools\\latexmk.exe'])
  for (const name of ['.\\retex', 'C:retex', '\\retex', 'retex.cmd', 'retex.bat'])
    assert.deepEqual(find(name), [])
  assert.deepEqual(programCandidates('retex', '.::/opt/bin', path.posix), ['/opt/bin/retex'])
})

test('Resolve and run a native executable without a shell', async () => {
  const dir = path.dirname(process.execPath)
  const childEnv = env({ environment: { PATH: ['.', '', dir].join(path.delimiter) } })
  assert.equal(childEnv.PATH, dir)
  const name = path.parse(process.execPath).name
  assert.equal(requireProgram(name, childEnv), process.execPath)
  const result = await probe('node', name, childEnv)
  assert.equal(result.version, process.version)
})

test('Prepare build paths and redact native, JSON and slash-separated paths', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'retex platform '))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const root = path.join(folder, 'paper.tex')
  fs.writeFileSync(root, '\\documentclass{article}')
  const opts = { engine: 'native-pdflatex', workspaceFolder: folder }
  const target = layout(root, opts)
  assert(prepare(target, opts).args.includes('-outdir=build/retex/paper/work-native-pdflatex'))
  assert.throws(() => layout(root, { outputDirectory: '../other' }))
  for (const value of [root, JSON.stringify(root), root.replaceAll('\\', '/')])
    assert.match(redact(value, folder), /\$\{workspaceFolder\}/)
  if (process.platform === 'win32') {
    assert.throws(() => layout(root, { outputDirectory: 'D:build' }))
    assert.throws(() => layout(root, { jobName: 'paper:stream' }))
  }
})

test('Missing paths, directories and permission errors give distinct diagnostics', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'retex check '))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const file = path.join(folder, 'retex')
  const check = (name) => probe('retex', name, { PATH: folder })
  assert.match((await check('retex')).error, /PATH/)
  assert.match((await check(file)).error, /configured path/)
  assert.match((await check(folder)).error, /directory/)
  const directory = path.join(folder, 'tools')
  fs.mkdirSync(directory)
  fs.writeFileSync(directory + '.exe', '')
  assert.match((await check(directory)).error, /directory/)
  if (process.platform !== 'win32') {
    fs.writeFileSync(file, '', { mode: 0o600 })
    assert.match((await check(file)).error, /Permission denied/)
  }
})

test('Only plausible macOS ReTeX launch failures trigger a read-only quarantine check', async () => {
  const mac = process.platform === 'darwin'
  const file = process.execPath
  for (const [tool, failure, expected] of [
    ['retex', { killed: true }, /timed out/],
    ['retex', { signal: 'SIGKILL' }, /SIGKILL/],
    ['retex', { code: 'EPERM' }, /Permission denied/],
    ['retex', { code: 1 }, /failed/],
    ['latexmk', { killed: true }, /timed out/],
  ]) {
    const calls = []
    const result = await probe(tool, file, env(), async (cmd, args) => {
      calls.push([cmd, args])
      if (cmd === file) throw Object.assign(new Error('private path'), failure)
      return { stdout: '0081;private metadata' }
    })
    assert.match(result.error, expected)
    assert.doesNotMatch(result.error, /private/)
    const suspect = mac && tool === 'retex' && failure.code !== 1
    assert.equal(!!result.quarantined, suspect)
    assert.equal(result.error.includes('Gatekeeper'), suspect)
    assert.deepEqual(
      calls.slice(1),
      suspect ? [['/usr/bin/xattr', ['-p', 'com.apple.quarantine', file]]] : [],
    )
  }
})

test('A missing quarantine attribute preserves the timeout, and a valid version skips xattr', async () => {
  const file = process.execPath
  const result = await probe('retex', file, env(), async (cmd) => {
    if (cmd === file) throw Object.assign(new Error(), { killed: true })
    throw new Error('No such xattr')
  })
  assert.equal(result.error, 'Version check timed out')
  assert(!result.quarantined)
  let count = 0
  const ok = await probe('retex', file, env(), async () => {
    count++
    return { stdout: 'retex 2.11.0', stderr: '' }
  })
  assert(ok.ok)
  assert.equal(count, 1)
})
