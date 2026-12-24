'use strict'
// Runs outside the VS Code host, on fixtures created by the test runner.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const [extension, folder] = process.argv.slice(2)
const load = (id) => require(path.join(extension, 'src', id))
const { compile, layout, sync } = load('core')
const { settings } = load('config')
const { project, compileProject } = load('external')
const { authorize } = load('rc')
const { redact } = load('safety')
const { probe } = load('runtime')
const { execFileSync } = require('node:child_process')
const log = path.join(folder, 'build', 'vscode-validation.log')
const record = (msg) => fs.appendFileSync(log, redact(msg, folder) + '\n')
const options = ({ root }) =>
  settings(
    { get: (key, d) => (key === 'executable' ? process.env.RETEX_BIN || 'retex' : d) },
    root,
    folder,
  )
async function build(root, engine, mode = {}, decision = 'skip') {
  const o = { ...options({ root }), engine }
  const t = layout(root, o)
  const plan = project(t, o, options)
  if (engine.startsWith('native-'))
    await authorize(
      plan,
      { get: () => [] },
      decision === 'once',
      async (file) => {
        assert.equal(
          fs.readFileSync(file, 'utf8'),
          '$pdf_mode = 5;\n$makeindex = "makeindex -s lshort-zh-cn.ist %O -o %D %S";\n',
        )
        return decision
      },
      record,
    )
  const args = [new AbortController().signal, () => {}, mode]
  const b = plan.order.length > 1 ? await compileProject(plan, ...args) : await compile(t, o, ...args)
  assert(b.ok, b.message)
  assert(!fs.readFileSync(b.log, 'utf8').includes(folder))
  return b
}
async function run() {
  const root = path.join(folder, 'main-test.tex')
  fs.writeFileSync(
    root,
    '\\documentclass{article}\n\\begin{document}\n\\section{Hello}\\label{one}Hello\n\\end{document}\n',
  )
  assert((await probe('retex', options({ root }).executable, process.env)).ok)
  fs.writeFileSync(path.join(folder, 'latexmkrc'), '$pdf_mode = 5;\n')
  for (const engine of [
    'auto',
    'lualatex',
    'pdflatex',
    'native-latexmk',
    'native-pdflatex',
    'native-xelatex',
    'native-lualatex',
  ]) {
    const b = await build(root, engine)
    assert.equal(b.result.pages, 1)
    if (engine === 'native-latexmk') assert.equal(b.result.engine, 'pdflatex')
    assert(fs.existsSync(b.pdf))
    assert(b.symbols.places.some((p) => p.name === 'one'))
    assert.equal((await sync(b, { file: root, line: 3 })).page, 1)
    record('PASS ' + engine + ' / SyncTeX')
  }
  const cited = path.join(folder, 'cited.tex')
  fs.writeFileSync(
    cited,
    '\\documentclass{article}\n\\begin{document}\n\\cite{sample}\n\\bibliographystyle{plain}\n\\bibliography{books}\n\\end{document}\n',
  )
  fs.writeFileSync(
    path.join(folder, 'books.bib'),
    '\n@book{sample,author={A. Example},title={Example},year={2020}}\n',
  )
  for (const engine of ['pdflatex', 'lualatex']) {
    const b = await build(cited, engine)
    assert.equal(b.result.errors, 0)
    assert(fs.existsSync(b.pdf))
    assert(
      b.diagnostics.some(
        (d) =>
          d.severity === 'warning' && d.origin === 'BibTeX' && d.file === 'books.bib' && d.line === 2,
      ),
    )
    record('PASS ' + engine + ' PDF with a located BibTeX warning')
  }
  const html = await build(root, 'auto', { format: 'html' })
  assert(fs.existsSync(html.reader))
  assert.deepEqual(fs.readdirSync(path.dirname(html.exported)).sort(), [
    'main-test.html',
    'main-test.reader.html',
  ])
  record('PASS clean HTML publication')
  const pair = path.join(folder, 'pair')
  fs.mkdirSync(pair)
  for (const f of ['paper.tex', 'supp.tex'])
    fs.copyFileSync(path.resolve('examples/cross-reference', f), path.join(pair, f))
  for (const engine of ['auto', 'native-pdflatex']) {
    const b = await build(path.join(pair, 'paper.tex'), engine)
    const text = execFileSync('pdftotext', [b.pdf, '-'], { encoding: 'utf8' })
    assert.match(text, /supplementary Section 1/)
    record('PASS ' + engine + ' mutual xr')
  }
  const formatter = load('formatter')
  const pretty = await formatter.runFormatter({
    file: root,
    folder,
    text: fs.readFileSync(root, 'utf8'),
    options: { settings: 'defaults' },
    editor: {},
  })
  assert(pretty.includes('Hello'))
  record('PASS latexindent')
  if (!fs.existsSync(path.join(folder, 'main.tex'))) return
  for (const dir of ['', 'article']) {
    const paper = path.join(folder, dir, 'main.tex')
    const b = await build(paper, 'auto')
    assert.equal(b.result.pages, 2)
    assert(b.symbols.bibliography.some((entry) => entry.key === 'demo2025'))
    record('PASS ' + (dir || 'ctexart') + ' multi-file paper and bibliography')
    if (!dir) {
      const html = await build(paper, 'auto', { format: 'html' })
      assert.equal(html.missing, 0)
      assert(!fs.readFileSync(html.exported, 'utf8').includes(folder))
      record('PASS paper HTML')
    }
  }
  const sample = path.join(folder, 'build/lshort/retex/lshort-zh-cn.tex')
  if (fs.existsSync(sample))
    for (const engine of ['native-latexmk', 'auto']) {
      const b = await build(sample, engine, {}, 'once')
      if (engine === 'native-latexmk') assert.equal(b.result.engine, 'xelatex')
      assert.equal(b.result.pages, 139)
      assert(
        fs
          .readFileSync(path.join(b.work, b.stem + '.ilg'), 'utf8')
          .includes('595 entries accepted, 0 rejected'),
      )
      record('PASS ' + engine + ' lshort-zh-cn 139 pages and 595 index entries')
    }
}
run().catch((e) => {
  record(e.stack)
  console.error(redact(String(e), folder))
  process.exitCode = 1
})
