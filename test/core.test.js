const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { inside, findRoot, useFandol, layout, compile } = require('../src/core')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retex 测试 '))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'acm', 'sections'), { recursive: true })
  function file(name, text = '') {
    const f = path.join(dir, name)
    fs.writeFileSync(f, text)
    return f
  }
  return { dir, file }
}
test('章节按最近的主文档解析，并尊重带引号的 root 声明', (t) => {
  const { dir, file } = fixture(t)
  const outer = file('main.tex', '\\documentclass{ctexart}')
  const inner = file('acm/main.tex', '\\documentclass{article}')
  const sub = file('acm/sections/01.tex', '% \\documentclass{article}')
  assert.equal(findRoot(sub, dir), inner)
  assert.equal(findRoot(file('acm/sections/01.tex', '% !TeX root = "../../main.tex"'), dir), outer)
  assert.equal(findRoot(file('refs.bib'), dir), outer)
  assert(!inside(dir, dir + '-other'))
})
test('拒绝循环或越界 root，多个入口时提示指定主文档', (t) => {
  const { dir, file } = fixture(t)
  const a = file('a.tex', '% !TeX root = b.tex')
  file('b.tex', '% !TeX root = a.tex')
  assert.throws(() => findRoot(a, dir), /Circular/)
  assert.throws(() => findRoot(file('a.tex', '% !TeX root = ../main.tex'), dir), /workspace/)
  file('b.tex', '\\documentclass{article}')
  file('c.tex', '\\documentclass{article}')
  assert.throws(() => findRoot(file('chapter.tex'), dir), /Multiple/)
})
test('自动字体策略只针对未指定字体的 macOS CTeX', () => {
  const text = '\\documentclass[UTF8]{ctexart}'
  assert(useFandol(text, 'auto', 'darwin'))
  assert(!useFandol(text, 'auto', 'linux'))
  assert(!useFandol(text, 'document', 'darwin'))
  assert(!useFandol(text.replace('UTF8', 'fontset=mac'), 'auto', 'darwin'))
  assert(!useFandol('\\documentclass{article}', 'auto', 'darwin'))
})
test('编译失败和主动取消不覆盖成功版本', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('paper.tex', '\\documentclass{article}')
  const target = layout(root)
  fs.mkdirSync(target.dir, { recursive: true })
  fs.writeFileSync(target.pdf, 'previous')
  function runner(body, controller) {
    const executable = file('mock', '#!/usr/bin/env node\n' + body)
    fs.chmodSync(executable, 0o755)
    return compile(target, { executable, offline: true }, controller.signal, () => {})
  }
  const bad = await runner(
    'console.log(JSON.stringify({type:"finished",status:"failed",errors:1}))',
    new AbortController(),
  )
  assert.equal(bad.ok, false)
  const controller = new AbortController()
  const pending = runner('setTimeout(()=>{},20000)', controller)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(fs.readFileSync(target.pdf, 'utf8'), 'previous')
  assert.equal(path.dirname(target.cwd), path.dirname(dir))
})

const { argsFor, formats, settings, env } = require('../src/config')
const { parseTranscript, indexSources } = require('../src/compat')
const { changes, formatterArgs, runFormatter } = require('../src/formatter')
const { readerPage } = require('../src/html')
test('兼容模式独立构建目录、受保护参数和导出设置', (t) => {
  const { dir, file } = fixture(t)
  const root = file('m.tex', '\\documentclass{article}')
  const o = settings(
    {
      get: (k, d) =>
        ({
          engine: 'pdflatex',
          jobName: 'example',
          'export.bleed': '3mm',
          outputDirectory: 'my build',
          texInputs: ['$' + '{workspaceFolder}/style//'],
        })[k] ?? d,
    },
    root,
    dir,
    '',
  )
  const target = layout(root, o)
  const args = argsFor(target, o)
  assert(target.work.endsWith('work-pdflatex'))
  assert(args.includes('--compat=pdflatex') && args.includes('-jobname=example'))
  assert(args.includes('--texinputs=' + dir + '/style//' + path.delimiter))
  assert(!args.includes('--message-format=json'))
  assert.equal(env(o).RETEX_OFFLINE, '1')
  for (const f of formats)
    assert(argsFor(target, { ...o, engine: 'auto' }, { format: f }).includes('-output-format=' + f))
  assert(argsFor(target, o, { format: 'pdf-x4' }).includes('--bleed=3mm'))
  assert.throws(() => argsFor(target, o, { watch: true }), /Auto/)
  assert.throws(() => argsFor(target, { ...o, extraArgs: ['-output-directory=..'] }))
  assert.throws(() => layout(root, { outputDirectory: '../external' }))
  assert.throws(() => layout(root, { jobName: '..' }))
})
test('兼容日志只报告最后一轮，支持路径空格和换行', () => {
  const log =
    'This is retex, first\n./main.tex:2: fail\nThis is retex, final\nOutput written on foo.pdf (3 pages, 45\n089 bytes).\n'
  const parsed = parseTranscript(log, 0, 'pdflatex', 900)
  assert.equal(parsed.result.passes, 2)
  assert.equal(parsed.result.bytes, 45089)
  assert.equal(parsed.diagnostics.length, 0)
  const error = parseTranscript('./chap 2/中文.tex:34: Undefined control sequence.', 1, 'lualatex', 900)
  assert.equal(error.diagnostics[0].line, 34)
})
test('Compatibility builds keep BibTeX warnings on the bibliography and publish the PDF', () => {
  const log = [
    'This is retex, first',
    './old.tex:7: Undefined control sequence.',
    'This is retex, final',
    'LaTeX Warning: Label(s) may have changed.',
    'Output written on main.pdf (50 pages, 12345 bytes).',
    ...Array.from(
      { length: 193 },
      (_, i) => 'retex: refs.bib:' + (i + 13) + ': warning (BibTeX): entry has no publisher',
    ),
  ].join('\r\n')
  const { result, diagnostics } = parseTranscript(log, 0, 'pdflatex', 10)
  assert.equal(result.status, 'ok')
  assert.equal(result.errors, 0)
  assert.equal(result.warnings, 194)
  assert.equal(result.pages, 50)
  assert.deepEqual(diagnostics[1], {
    severity: 'warning',
    origin: 'BibTeX',
    file: 'refs.bib',
    line: 13,
    message: 'entry has no publisher',
  })
  assert.equal(diagnostics.at(-1).line, 205)
})

test('Located warnings and hints do not hide TeX or BibTeX errors', () => {
  const log = [
    'retex: C:\\my refs\\refs.bib:10:3: Warning (bibtex): missing publisher',
    './main.tex:4: Package hyperref Warning: token removed',
    './main.tex:5: warning: undefined reference',
    'retex: main.tex:6: hint: rerun',
    'retex: refs.bib:15: error (BibTeX): malformed entry',
    './main.tex:8: Undefined control sequence. See warning above.',
  ].join('\n')
  const { diagnostics, result } = parseTranscript(log, 0, 'lualatex', 0)
  assert.equal(result.status, 'failed')
  assert.equal(result.errors, 2)
  assert.equal(result.warnings, 3)
  assert.deepEqual(
    diagnostics.map((d) => d.severity),
    ['warning', 'warning', 'warning', 'hint', 'error', 'error'],
  )
  assert.equal(diagnostics[0].origin, 'BibTeX')
  assert.equal(diagnostics[0].file, 'C:\\my refs\\refs.bib')
  assert.equal(diagnostics[0].column, 3)
  assert.equal(diagnostics[4].origin, 'BibTeX')
  assert.equal(diagnostics[4].line, 15)
  assert.equal(diagnostics[5].line, 8)
})

test('A nonzero exit still fails when the only located diagnostic is a warning', () => {
  const { diagnostics, result } = parseTranscript(
    'retex: refs.bib:4: warning (BibTeX): missing publisher\n! Emergency stop.',
    1,
    'pdflatex',
    0,
  )
  assert.equal(result.status, 'failed')
  assert.equal(result.errors, 1)
  assert.equal(result.warnings, 1)
  assert.equal(diagnostics[1].message, 'Emergency stop.')
  const failed = parseTranscript(
    'retex: refs.bib:4: warning (BibTeX): missing publisher',
    2,
    'pdflatex',
    0,
  )
  assert.equal(failed.result.status, 'failed')
  assert.equal(failed.diagnostics[0].severity, 'warning')
  assert.match(failed.diagnostics[1].message, /exited with code 2/)
  assert.doesNotMatch(failed.diagnostics[1].message, /missing publisher/)
})

test('兼容模式读取依赖与引用索引', (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex', '\\bibliography{refs}')
  const target = layout(root)
  fs.mkdirSync(target.work, { recursive: true })
  file('refs.bib', '@article{abc,\ntitle={Alpha},\n}')
  file('acm/sections/ch.tex', '\\section{中文}\n\\label{sec:a}')
  fs.writeFileSync(path.join(target.work, 'main.fls'), 'INPUT acm/sections/ch.tex\n')
  const index = indexSources(target, dir)
  assert.equal(index.places.length, 2)
  assert.equal(index.bibliography[0].key, 'abc')
})
test('latexindent 禁止覆盖源码，限制文件大小，保护选区和 CRLF', async (t) => {
  const { dir, file } = fixture(t)
  const f = file('a.tex', 'original')
  assert.throws(() => formatterArgs(f, dir, { extraArgs: ['-w'] }, {}, dir))
  const exe = file('indent', '#!/usr/bin/env node\nprocess.stdin.pipe(process.stdout);')
  fs.chmodSync(exe, 0o755)
  const text = '你好\r\nnext\r\n'
  const opts = {
    file: f,
    folder: dir,
    options: { executable: exe },
    text,
    editor: {},
    range: { first: 0, last: 0 },
  }
  assert.equal(await runFormatter(opts), text)
  await assert.rejects(
    runFormatter({ ...opts, text: 'a'.repeat(2048), options: { maxFileSizeKB: 1 } }),
    /limit/,
  )
  assert.equal(fs.readFileSync(f, 'utf8'), 'original')
  for (const [a, b] of [
    ['\na', 'a'],
    ['M\nABC\n', 'M\n  ABC\n'],
    ['ab\r\n', 'ab\r\ncd\r\n'],
    ['', 'test'],
    ['好\n', ''],
  ]) {
    const e = changes(a, b)
    assert.equal(a.slice(0, e.start) + e.text + a.slice(e.end), b)
  }
})
test('HTML 锚点补齐保留原始文件并跳过重复编号', () => {
  const fig = '<figure><figcaption>表 1: Example</figcaption></figure>'
  const doc = '<a href="#tab:t">1</a>' + fig
  const aux = '\\newlabel{tab:t}{{1}{4}{Caption}{table.caption.2}{}}'
  assert.equal(readerPage(doc, aux).missing, 0)
  assert.equal(readerPage(doc + fig, aux).missing, 1)
})

const { project, readAux, compileProject } = require('../src/external')
const { htmlOptions } = require('../src/html-options')
test('独立 HTML 参数、覆盖和非法输入', () => {
  const o = {
    'export.htmlSplit': 'chapter',
    'export.htmlArgs': ['--html-split=section', '--html-assets=files', '--html-raster-above=2M'],
  }
  const custom = htmlOptions(o)
  assert.equal(custom['export.htmlSplit'], 'section')
  assert.equal(custom['export.htmlRasterAbove'], '2M')
  assert.equal(o['export.htmlSplit'], 'chapter')
  assert.equal(htmlOptions(o, ['--html-split=none'])['export.htmlSplit'], 'none')
  for (const bad of ['--shell-escape', '--html-split=bad', '--html-assets=files --socket', false])
    assert.throws(() => htmlOptions(o, [bad]))
})
test('交叉编译识别前言、递归引用、前缀和作业名冲突', (t) => {
  const { dir, file } = fixture(t)
  const a = file('a.tex', '\\input{pre}\n% \\externaldocument{fake}\n\\verb|\\externaldocument{fake}|\n')
  file('pre.tex', '\\externaldocument[A-][nocite]{b}\n\\externaldocument[B-]{b}')
  const b = file('b.tex', '\\externaldocument{a}')
  file('fake.tex', '')
  const o = { externalDocuments: true, workspaceFolder: dir }
  const plan = project(layout(a), o, () => ({ ...o }))
  assert.deepEqual(
    plan.order.map((n) => n.target.root),
    [b, a],
  )
  assert.deepEqual(
    plan.main.links.map((l) => l.prefix),
    ['A-', 'B-'],
  )
  assert.equal(plan.main.deps.size, 1)
  assert.equal(project(layout(a), { ...o, externalDocuments: false }, () => o).order.length, 1)
  const conflict = { ...o, jobName: 'one' }
  assert.throws(
    () => project(layout(a, conflict), conflict, () => ({ ...conflict })),
    /same output path/,
  )
})
test('外部文档的 include 辅助文件会展开，忽略越界和重复导入', (t) => {
  const { dir, file } = fixture(t)
  file('acm/book.aux', '\\relax\n\\@input{sections/chap.aux}\n\\@input{../private.aux}\n')
  file('acm/sections/chap.aux', '\\newlabel{chap}{{1}{1}}\n\\@input{book.aux}\n')
  file('private.aux', 'secret')
  const result = readAux({ work: path.join(dir, 'acm'), stem: 'book' })
  assert.match(result, /newlabel/)
  assert.doesNotMatch(result, /secret|@input/)
})
test('达到交叉编译轮次限制后保留旧 PDF', async (t) => {
  const { dir, file } = fixture(t)
  const a = file('a.tex', '\\externaldocument{b}')
  file('b.tex', '\\externaldocument{a}')
  const executable = file(
    'fake',
    '#!/bin/sh\nfor x in "$@"; do case "$x" in -output-directory=*) out="\${x#*=}";; ./*.tex) stem=$(basename "$x" .tex);; esac; done\nprintf pdf > "$out/$stem.pdf"\necho test > "$out/$stem.aux"\necho \'{"type":"finished","status":"ok","pages":1,"bytes":3}\'\n',
  )
  fs.chmodSync(executable, 0o700)
  const o = {
    externalDocuments: true,
    externalRounds: 1,
    workspaceFolder: dir,
    executable,
    synctex: false,
  }
  const target = layout(a)
  fs.mkdirSync(target.dir, { recursive: true })
  fs.writeFileSync(target.pdf, 'previous')
  const plan = project(target, o, () => ({ ...o }))
  await assert.rejects(
    compileProject(plan, new AbortController().signal, () => {}, {}),
    /still changing/,
  )
  assert.equal(fs.readFileSync(target.pdf, 'utf8'), 'previous')
})

const { nativeArgs, nativeResult, nativeEnv } = require('../src/native')
test('Native shell policy is explicit even when TeX defaults differ', () => {
  const target = layout('/project/main.tex')
  for (const [shellEscape, flag] of [
    ['disabled', '-no-shell-escape'],
    ['restricted', '-shell-restricted'],
    ['enabled', '-shell-escape'],
    ['invalid', '-no-shell-escape'],
  ]) {
    const args = nativeArgs(target, { engine: 'native-pdflatex', shellEscape }, {})
    assert.deepEqual(
      args.filter((a) => a.includes('shell')),
      [flag],
    )
  }
})
test('Lua flags apply only to LuaLaTeX rules, including project mode', () => {
  const target = layout('/project/main.tex')
  for (const engine of ['native-lualatex', 'native-latexmk']) {
    const args = nativeArgs(target, { engine, shellEscape: 'enabled', safer: true }, {})
    assert(args.includes('-shell-escape'))
    assert(args.includes('push @extra_lualatex_options, qw(--nosocket --safer);'))
    const allowed = nativeArgs(target, { engine, socket: true }, {})
    assert(allowed.includes('push @extra_lualatex_options, qw(--socket);'))
  }
  for (const engine of ['native-xelatex', 'native-pdflatex'])
    assert(!nativeArgs(target, { engine, safer: true }, {}).some((a) => /socket|safer/.test(a)))
})
const { probe, requireProgram } = require('../src/runtime')
test('SyncTeX resolves a canonical workspace path but still rejects external sources', async (t) => {
  const { dir, file } = fixture(t)
  const alias = path.join(dir, 'alias')
  fs.symlinkSync(path.join(dir, 'acm'), alias)
  const root = file('acm/main.tex')
  const outside = file('other.tex')
  const executable = file('synctex')
  fs.chmodSync(executable, 0o700)
  const target = layout(path.join(alias, 'main.tex'), { synctexExecutable: executable })
  const locate = (input) => {
    const output = 'Input:' + fs.realpathSync(input) + '\nLine:3'
    fs.writeFileSync(executable, '#!/usr/bin/env node\nconsole.log(' + JSON.stringify(output) + ')')
    return require('../src/core').sync(target, { page: 1, x: 0, y: 0 })
  }
  assert.deepEqual(await locate(root), { file: target.root, line: 3 })
  await assert.rejects(locate(outside), /workspace/)
})
test('Checks and builds use absolute PATH entries and preserve executable aliases', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('paper.tex', 'test')
  const local = file('local-tool', '#!/bin/sh\nexit 0\n')
  fs.chmodSync(local, 0o700)
  const options = { environment: { PATH: ['.', 'bin', '', dir, ''].join(path.delimiter) } }
  assert.equal(env(options).PATH, dir)
  assert.equal(requireProgram('local-tool', env(options)), local)
  const alias = path.join(dir, 'alias')
  fs.symlinkSync(local, alias)
  assert.equal(requireProgram('alias', env(options)), alias)
  assert.throws(() => requireProgram(root, env(options)))
  assert.throws(() => requireProgram('../local-tool', env(options)))
  options.environment.PATH = '.::bin'
  assert(
    env(options)
      .PATH.split(path.delimiter)
      .every((p) => path.isAbsolute(p)),
  )
  assert(!(await probe('retex', 'local-tool', options.environment)).ok)
  await assert.rejects(
    compile(
      layout(root),
      { ...options, executable: 'local-tool' },
      new AbortController().signal,
      () => {},
    ),
    /PATH/,
  )
})
test('适配层只查本机工具，未安装时不创建任何文件或回退到内置引擎', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex')
  const o = settings({ get: (_, d) => d }, root, dir)
  assert.equal(o.executable, 'retex')
  const none = await probe('retex', 'retex', { PATH: dir })
  assert.equal(none.ok, false)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['acm', 'main.tex'])
  const exe = file('retex', '#!/bin/sh\necho "unrelated tool"\n')
  fs.chmodSync(exe, 0o755)
  assert.equal((await probe('retex', 'retex', { PATH: dir })).ok, false)
  fs.writeFileSync(exe, '#!/bin/sh\n[ "$1" = "--version" ] && echo "retex 2.11.0"\n')
  const match = await probe('retex', 'retex', { PATH: dir })
  assert.equal(match.path, exe)
  assert.equal(match.version, 'retex 2.11.0')
  const pkg = require('../package.json')
  assert(!pkg.contributes.commands.some((c) => c.command === 'retex.install'))
  assert(!pkg.files.includes('vendor/**') && !pkg.files.includes('vendor/retex'))
})
test('原生模式分别指定 TeX 引擎，遵循项目模式，禁用 ReTeX 专有参数', (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex', '\\documentclass{ctexart}')
  const { prepare } = require('../src/core')
  for (const [engine, switchArg] of [
    ['native-latexmk', '-e'],
    ['native-pdflatex', '-pdf'],
    ['native-xelatex', '-pdfxe'],
    ['native-lualatex', '-pdflua'],
  ]) {
    const o = {
      engine,
      offline: true,
      ctexFontset: 'auto',
      readLatexmkrc: false,
      'native.latexmkPath': '/custom/latexmk',
    }
    const target = layout(root, o)
    const { args, executable, t: prepared } = prepare(target, o)
    assert.equal(executable, '/custom/latexmk')
    assert.equal(prepared.fonts, undefined)
    assert(args.includes(switchArg) && args.includes('-no-shell-escape') && args.includes('-norc'))
    assert(!args.some((a) => a.startsWith('--')))
    assert(args.includes('-outdir=' + path.relative(dir, target.work)))
    assert.throws(() => nativeArgs(target, o, { watch: true }), /auto/i)
    const env = nativeEnv(
      target,
      { ...o, texInputs: ['styles//'] },
      { PATH: '/bin', INDEXSTYLE: 'old:', TEXINPUTS: 'refs:' },
    )
    assert.equal(env.INDEXSTYLE, dir + ':old:')
    assert.equal(env.TEXINPUTS, 'styles//:refs:')
  }
})
test('原生 XeTeX 使用 XDV 页数与实际 PDF 字节，拒绝引擎错配、缺失或伪造的 PDF', (t) => {
  const { dir, file } = fixture(t)
  const target = { work: dir, stem: 'paper' }
  const options = { engine: 'native-xelatex' }
  file(
    'paper.log',
    'This is XeTeX, Version 1\nOutput written on "a long path/pa\nper.xdv" (42 pages, 580 bytes).\n',
  )
  const read = () => nativeResult(target, options, 'Latexmk: Nothing to do', 0, 35)
  assert.throws(read, /PDF/)
  file('paper.pdf', 'invalid')
  assert.throws(read, /PDF/)
  file('paper.pdf', '%PDF-1.5')
  assert.equal(read().result.pages, 42)
  assert.equal(read().result.bytes, 8)
  assert.equal(read().result.passes, 0)
  assert.throws(() => nativeResult(target, { engine: 'native-pdflatex' }, '', 0, 50), /does not match/)
})

const { authorize } = require('../src/rc')
const { requireOutput, redact, createRedactor } = require('../src/safety')
test('Command display hides argument values and credentials without corrupting unrelated numbers', () => {
  const clean = createRedactor(
    undefined,
    { extraArgs: ['--level=1', '--custom=hidden value'], environment: { API_KEY: 'sample-value' } },
    ['--password', 'private value', '--some-flag=custom-value'],
  )
  assert.equal(clean('page 12 --level=1'), 'page 12 --level=[redacted]')
  const text = [
    '--custom=hidden value',
    'echo: sample-value private value custom-value',
    'https://user:sample-pass@example.invalid/?access_token=sample-query',
    'Authorization: Bearer sample-bearer',
    '{"api_key":"sample-json"}',
  ].join('\n')
  assert.doesNotMatch(clean(text), /sample-|hidden value|private value|custom-value/)
  assert.match(clean(text), /example\.invalid/)
})
test('Build logs and diagnostics mask echoed options and paths split across stderr chunks', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex')
  const executable = file(
    'mock',
    [
      '#!/usr/bin/env node',
      'const value = process.argv.find(a => a.startsWith("--sample=")).slice(9)',
      'if (value !== "private value") process.exit(2)',
      'const cwd = process.cwd()',
      'process.stderr.write(cwd.slice(0, 4))',
      'setTimeout(() => {',
      '  process.stderr.write(cwd.slice(4) + "/split.tex " + value)',
      '  console.log(JSON.stringify({type:"diagnostic",file:cwd+"/main.tex",severity:"error",',
      '    message:value,help:[cwd,process.env.TEST_TOKEN]}))',
      '  console.log(JSON.stringify({type:"finished",status:"failed",errors:1}))',
      '}, 25)',
    ].join('\n'),
  )
  fs.chmodSync(executable, 0o700)
  const events = []
  const result = await compile(
    layout(root),
    {
      executable,
      extraArgs: ['--sample=private value'],
      environment: { TEST_TOKEN: 'sample-credential' },
    },
    new AbortController().signal,
    (e) => events.push(e),
  )
  assert(!result.ok)
  assert.equal(result.diagnostics[0].file, path.join(fs.realpathSync(dir), 'main.tex'))
  const log = fs.readFileSync(result.log, 'utf8')
  for (const text of [log, JSON.stringify(events), result.message]) {
    assert(!text.includes(dir) && !text.includes(fs.realpathSync(dir)))
    assert.doesNotMatch(text, /private value|sample-credential/)
    assert.match(text, /\[redacted\]/)
  }
  assert.match(log, /\$\{workspaceFolder\}\/split\.tex/)
  assert(events.some((e) => e.message?.includes('/split.tex')))
})
test('latexindent reads validated YAML paths with delimiters in the intended order', (t) => {
  const { dir, file } = fixture(t)
  const folder = path.join(dir, 'one,two+three')
  fs.mkdirSync(folder)
  const doc = file('one,two+three/doc.tex')
  file('one,two+three/latexindent.yaml', 'first')
  file('one,two+three/other.yml', 'second')
  const temp = fs.mkdtempSync(path.join(dir, 'private-'))
  const args = formatterArgs(doc, folder, { yamlFiles: ['latexindent.yaml', 'other.yml'] }, {}, temp)
  const files = args
    .find((a) => a.startsWith('-l='))
    .slice(3)
    .split(',')
  assert.deepEqual(
    files.map((p) => fs.readFileSync(p, 'utf8')),
    ['first', 'second'],
  )
  for (const p of files) {
    assert.equal(path.dirname(p), temp)
    assert.equal(fs.statSync(p).mode & 0o777, 0o600)
  }
  assert.throws(() => formatterArgs(doc, folder, {}, {}, folder), /temporary directory/)
  const outside = file('outside.yaml')
  fs.symlinkSync(outside, path.join(folder, 'link.yaml'))
  assert.throws(() => formatterArgs(doc, folder, { yamlFiles: ['link.yaml'] }, {}, temp), /workspace/)
})
const { prepare } = require('../src/core')
test('原生脚本按真实文件版本授权，自动保存不弹窗也不执行新脚本', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex', '\\documentclass{article}')
  const rc = file('.latexmkrc', '$pdf_mode = 5;')
  const options = () => ({ workspaceFolder: dir, engine: 'native-latexmk', readLatexmkrc: true })
  const target = layout(root, options())
  const state = {
    get() {
      return this.value || []
    },
    async update(_, v) {
      this.value = v
    },
  }
  const check = async (manual, ask) => {
    const o = options()
    await authorize(project(target, o, options), state, manual, ask, () => {})
    return o
  }
  const denied = await check(false, assert.fail)
  const args = prepare(target, denied).args
  assert.equal(args[0], '-norc')
  assert(!args.includes('-r'))
  const once = await check(true, async () => 'once')
  assert(prepare(target, once).args.includes(fs.realpathSync(rc)))
  assert(!prepare(target, await check(false, assert.fail)).args.includes('-r'))
  await check(true, async () => 'always')
  const saved = await check(false, assert.fail)
  assert(prepare(target, saved).args.includes('-r'))
  fs.writeFileSync(rc, '$pdf_mode = 4;')
  assert.throws(() => prepare(target, saved), /changed/)
  assert(!prepare(target, await check(false, assert.fail)).args.includes('-r'))
  await assert.rejects(
    check(true, async () => 'cancel'),
    /canceled/,
  )
})
test('主文档、章节、索引及输出拒绝越界链接和损坏链接', async (t) => {
  const { dir, file } = fixture(t),
    outside = fixture(t)
  const root = file('main.tex', '\\input{copy}')
  const external = outside.file('outside.tex', '\\documentclass{article}\n\\label{secret}')
  const ref = path.join(dir, 'copy.tex')
  fs.symlinkSync(external, ref)
  assert.throws(() => findRoot(ref, dir), /workspace/)
  assert.throws(() => findRoot(file('chapter.tex', '% !TeX root = copy.tex'), dir), /workspace/)
  const o = { workspaceFolder: dir, externalDocuments: true }
  const target = layout(root, o)
  assert.throws(() => project(target, o, () => o), /workspace/)
  fs.mkdirSync(target.work, { recursive: true })
  fs.writeFileSync(path.join(target.work, 'main.fls'), 'INPUT copy.tex\n')
  assert.equal(indexSources(target, dir).places.length, 0)
  fs.symlinkSync(path.join(outside.dir, 'missing.pdf'), target.pdf)
  assert.throws(() => requireOutput(dir, target.pdf), /link/)
  fs.symlinkSync(outside.dir, path.join(dir, 'out'))
  assert.throws(() => prepare(layout(root, { outputDirectory: 'out' }), o), /link/)
  fs.symlinkSync(external, path.join(target.work, 'main.aux'))
  await assert.rejects(
    compile(target, o, new AbortController().signal, () => {}),
    /link/,
  )
})
test('项目设置不可覆盖机器级联网策略、镜像和程序，默认不传开发者凭据', (t) => {
  const { dir, file } = fixture(t)
  const fake = { repository: 'https://example.invalid', executable: 'project-bin', offline: false }
  const o = settings(
    { get: (k, d) => fake[k] ?? d, inspect: (k) => ({ workspaceValue: fake[k] }) },
    file('main.tex'),
    dir,
  )
  assert(o.offline)
  assert.equal(o.repository, '')
  assert.equal(o.executable, 'retex')
  assert(argsFor(layout(o.workspaceFolder + '/main.tex'), o).includes('--offline'))
  const key = 'RETEX_TEST_PRIVATE_ACCESS_TOKEN'
  const before = process.env[key]
  try {
    process.env[key] = 'not-a-real-credential'
    assert(!(key in env(o)))
    assert.equal(env(o).RETEX_OFFLINE, '1')
    assert(env(o).PATH)
  } finally {
    if (before === undefined) delete process.env[key]
    else process.env[key] = before
  }
})
test('不调度隐藏、宏定义、未知条件和结束标记之后的外部文档', () => {
  const { dependencies } = require('../src/scan')
  const references = dependencies(
    [
      '\\iffalse\\externaldocument{disabled}\\iftrue\\input{bad}\\fi\\else\\externaldocument{shown}\\fi',
      '\\ifcustom\\externaldocument{maybe}\\else\\input{maybe2}\\fi',
      '\\newcommand{\\foo}{\\externaldocument{hidden}}',
      '\\iftrue\\externaldocument{active}\\else\\externaldocument{unused}\\fi',
      '\\begin{verbatim}\\externaldocument{secret}\\end{verbatim}',
      '\\end{document}\\externaldocument{past}',
    ].join('\n'),
  )
  assert.deepEqual(
    references.map((x) => x.value),
    ['shown', 'active'],
  )
  assert.deepEqual(dependencies('\\endinput\\externaldocument{discard}'), [])
})
test('HTML 发布只复制成品与网页资源，不包含日志、外部链接、辅助文件或旧版本', (t) => {
  const { dir, file } = fixture(t)
  const item = { workspaceFolder: dir, dir, work: path.join(dir, 'acm'), stem: 'paper' }
  const main = file('acm/paper.html', 'ok')
  file('acm/paper-1.html')
  file('acm/earlier.html')
  file('acm/paper.aux')
  file('acm/build.log')
  fs.mkdirSync(path.join(item.work, 'paper_files'))
  file('acm/paper_files/style.css')
  file('acm/paper_files/secret.tex')
  const { publishHtml } = require('../src/publish')
  const out = path.dirname(publishHtml(item, main).exported)
  assert.deepEqual(fs.readdirSync(out).sort(), ['paper-1.html', 'paper.html', 'paper_files'])
  assert.deepEqual(fs.readdirSync(path.join(out, 'paper_files')), ['style.css'])
  fs.symlinkSync(main, path.join(item.work, 'paper_files/link.png'))
  assert.throws(() => publishHtml(item, main), /link/)
})
test('日志脱敏覆盖工作区、用户目录、临时目录与 URL 编码路径', (t) => {
  const { dir } = fixture(t)
  const clean = redact([dir, encodeURI(dir), os.homedir(), os.tmpdir()].join(' '), dir)
  for (const value of [dir, encodeURI(dir), os.homedir(), os.tmpdir()]) assert(!clean.includes(value))
  assert.match(clean, /workspaceFolder/)
})

test('配置执行使用已审批的私有快照，原稿变更后不复用', async (t) => {
  const { dir, file } = fixture(t)
  const root = file('main.tex')
  const rc = file('latexmkrc', '$pdf_mode = 5;')
  const o = { workspaceFolder: dir, engine: 'native-latexmk', readLatexmkrc: true }
  const target = layout(root, o)
  await authorize(
    { order: [{ target, options: o }] },
    { get: () => [] },
    true,
    async () => 'once',
    () => {},
  )
  const { snapshot } = require('../src/rc')
  const copy = snapshot(target, o)
  try {
    assert.notEqual(rc, copy.file)
    fs.writeFileSync(rc, '$pdf_mode = 4;')
    assert.equal(fs.readFileSync(copy.file, 'utf8'), '$pdf_mode = 5;')
    assert.throws(() => snapshot(target, o), /changed/)
  } finally {
    copy.dispose()
  }
  assert(!fs.existsSync(copy.file))
})
test('latexmk 版本检测同样禁用初始化文件', async (t) => {
  const { file } = fixture(t)
  const app = file(
    'latexmk',
    '#!/bin/sh\n[ "$1" = "-norc" ] && [ "$2" = "-v" ] && echo "Latexmk version test"\n',
  )
  fs.chmodSync(app, 0o700)
  assert((await probe('latexmk', app, env())).ok)
})

test('Commands, settings and PDF controls use English in every display language', () => {
  const { contributes, description } = require('../package.json')
  const { commands, menus, configuration, taskDefinitions } = contributes
  const titles = new Map(commands.map(({ command, title }) => [command, title]))
  for (const { command } of Object.values(menus).flat()) assert(titles.has(command), command)
  assert.equal(titles.get('retex.engine'), 'Select Engine')
  assert.equal(titles.get('retex.doctor'), 'Check Installation')
  assert.equal(titles.get('retex.settings'), 'Settings')
  assert.doesNotMatch(
    JSON.stringify({ description, commands, configuration, taskDefinitions }),
    /\p{Script=Han}/u,
  )
  const preview = fs.readFileSync(path.join(__dirname, '../media/view.html'), 'utf8')
  assert.match(preview, /<html lang="en">/)
  assert.match(preview, /aria-label="Next page"/)
  assert.doesNotMatch(preview, /\p{Script=Han}/u)
})

test('English UI keeps Chinese headings and figure labels in reader exports', () => {
  const html =
    '<html lang="en-US"><title>中文论文</title><a href="#fig:sample">图 1</a><figure><figcaption>图 1 示例</figcaption></figure></html>'
  const page = readerPage(html, '\\newlabel{fig:sample}{{1}{1}{Example}{figure.caption.1}{}}')
  assert.match(page.html, /<html lang="zh-CN">/)
  assert.match(page.html, /图 1 示例/)
  assert.equal(page.missing, 0)
})

function setupFixture(t, responses, { startup = false, remote = false } = {}) {
  const commands = {},
    calls = [],
    saved = [],
    links = [],
    prompts = []
  const selected = path.join(os.tmpdir(), 'portable tools', 'retex')
  const api = {
    window: {
      showQuickPick: async (items) => items[0],
      showOpenDialog: async () => [{ fsPath: selected }],
      showWarningMessage: async (message, ...actions) => {
        prompts.push({ message, actions })
        const choice = responses.shift()
        if (choice) assert(actions.includes(choice))
        return choice
      },
    },
    env: {
      remoteName: remote ? 'ssh-remote' : undefined,
      openExternal: async (url) => {
        links.push(url)
        return false
      },
    },
    Uri: { parse: (value) => value },
    ConfigurationTarget: { Global: 1 },
    workspace: {
      workspaceFolders: startup ? [{ uri: { fsPath: os.tmpdir() } }] : [],
      getConfiguration: () => ({ update: async (...args) => saved.push(args) }),
    },
    commands: { executeCommand: async (id) => calls.push(id) },
  }
  t.mock.method(require('../src/runtime'), 'probe', async (tool, file) => {
    if (tool !== 'retex') return { tool, ok: true }
    calls.push(file)
    return calls.length === 1
      ? { tool, ok: false, error: 'Version check timed out', quarantined: true }
      : { tool, ok: true }
  })
  require('../src/setup').setup(
    (id, fn) => {
      commands[id] = fn
    },
    () => ({ executable: selected }),
    { appendLine() {}, show() {} },
    api,
  )
  return { commands, calls, saved, links, prompts, selected }
}

test('ReTeX selection opens guidance, retries the same file and saves only after success', async (t) => {
  const f = setupFixture(t, ['Open Privacy & Security', 'Apple Guide', 'Retry'])
  await f.commands.selectExecutable()
  assert.deepEqual(f.links, [
    'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension',
    'https://support.apple.com/en-us/102445',
  ])
  assert.match(f.prompts[1].message, /Could not open.*System Settings/)
  assert.deepEqual(f.calls, [f.selected, f.selected, 'retex.doctor'])
  assert.deepEqual(f.saved, [['executable', f.selected, 1]])
})

test('Dismissing a blocked selection preserves user settings and does not run the file again', async (t) => {
  const f = setupFixture(t, [])
  await f.commands.selectExecutable()
  assert.deepEqual(f.saved, [])
  assert.deepEqual(f.calls, [f.selected])
  assert.deepEqual(f.links, [])
})

for (const startup of [true, false]) {
  test(
    (startup ? 'Startup' : 'Check Installation') +
      ' offers retry without opening local settings for a remote host',
    async (t) => {
      const f = setupFixture(t, ['Retry'], { startup, remote: true })
      if (!startup) await f.commands.doctor()
      await new Promise(setImmediate)
      assert.deepEqual(f.prompts[0].actions, ['Apple Guide', 'Retry'])
      assert.deepEqual(f.calls, [f.selected, 'retex.doctor'])
      assert.deepEqual(f.saved, [])
    },
  )
}
