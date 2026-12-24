'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { scan, suggestions, symbolAt, at, indexForDocuments } = require('../src/authoring')
const { createRenderer } = require('../src/math')
const { commands, packages } = require('../src/catalog')

function complete(text) {
  const offset = text.indexOf('|')
  return suggestions(scan(text.replace('|', '')), offset)
}
test('Command ranges include the slash, preserve math case and expose syntax', () => {
  const found = complete('中文 $\\Ga|$')
  assert.equal(found.start, 4)
  assert.equal(found.items.find((i) => i.name === 'Gamma').glyph, 'Γ')
  assert.equal(found.items.find((i) => i.name === 'gamma').glyph, 'γ')
  assert.deepEqual(complete('\\fr|').items.find((i) => i.name === 'frac').args, [
    'numerator',
    'denominator',
  ])
  assert.equal(complete('\\ref{fig:|}'), undefined)
  assert.equal(complete('\\\\|'), undefined)
  for (const { owner } of commands.values())
    assert(owner.startsWith('LaTeX') || packages.has(owner), owner)
})
test('Use document macros and imported packages without a build', () => {
  const text =
    '\\usepackage{mathtools,amssymb}\n\\newcommand{\\custom}[3][1]{}\n\\renewcommand{\\alpha}{}\n\\DeclareMathOperator*{\\argmax}{arg max}\n\\|'
  const { items } = complete(text)
  const get = (name) => items.find((i) => i.name === name)
  assert.equal(get('custom').args.length, 2)
  assert.equal(get('argmax').rank, 0)
  assert.equal(get('alpha').owner, 'Document')
  assert.equal(items.filter((i) => i.name === 'alpha').length, 1)
  assert.equal(get('dfrac').rank, 1)
  assert.equal(get('mathbb').rank, 1)
  assert.equal(get('toprule').rank, 3)
})
test('Package suggestions accept options, lists and newlines and preserve spaces', () => {
  const text = '\\RequirePackage[abc]{amsmath,\n  am|}'
  const list = complete(text)
  assert.equal(list.start, text.indexOf('|') - 2)
  assert(list.items.some((i) => i.name === 'amssymb'))
  assert(!list.items.some((i) => i.name === 'amsmath'))
  assert.equal(complete('\\usepackage{graphicx}\n\\usepackage{gr|}').items.length, 1)
  assert.equal(complete('\\usepackage[gr|]{}'), undefined)
  assert.equal(complete('\\usepackage{unicode-|}').items[0].name, 'unicode-math')
})
test('Ignore comments and literals, including percent escapes and offsets after emoji', () => {
  for (const text of [
    '% \\fr|',
    '\\\\% \\fr|',
    '\\begin{minted}{tex}\n\\fr|\n\\end{minted}',
    '\\verb+\\fr|+',
    '\\begin{verbatim}\\fr|\\end{verbatim}',
  ])
    assert.equal(complete(text), undefined, text)
  assert(complete('\\% \\fr|').items.length)
  const source = '😀 % $ignore$\r\n\\verb!$x$! \\$5 $\\alpha_1$'
  const data = scan(source)
  assert.equal(data.masked.length, source.length)
  assert.equal(data.formulas.length, 1)
  assert.equal(data.formulas[0].start, source.indexOf('$\\alpha'))
  assert.equal(symbolAt(data, source.indexOf('ph')).glyph, 'α')
  assert.equal(at(data.formulas, source.indexOf('_')).tex, '\\alpha_1')
})
test('Locate adjacent inline, display and multi-line math with labels', () => {
  const data = scan(
    '$a$$b$ $$c$$ \\(d\\) \\[e\\] \\begin{equation}\\label{eq:x}f\\end{equation}\n\\begin{align*}g &= 1 \\\\ \nh&=2\\end{align*}',
  )
  assert.deepEqual(
    data.formulas.map((i) => i.tex),
    ['a', 'b', 'c', 'd', 'e', 'f', '\\begin{align*}g &= 1 \\\\ \nh&=2\\end{align*}'],
  )
  assert.deepEqual(
    data.formulas.map((i) => i.display),
    [false, false, true, false, true, true, true],
  )
  assert.equal(scan('$no end\n\n$ok$').formulas[0].tex, 'ok')
  assert.equal(scan('$' + 'x'.repeat(2049) + '$').formulas.length, 0)
})
test('Rebuild indexes only when the editor version changes', () => {
  const index = indexForDocuments()
  let calls = 0
  const doc = {
    version: 1,
    getText: () => {
      calls++
      return '$x$'
    },
  }
  assert.equal(index(doc), index(doc))
  doc.version++
  index(doc)
  assert.equal(calls, 2)
})
test('Offline SVG renderer handles AMS, theme changes and malformed or unsupported input', async (t) => {
  const renderer = createRenderer()
  t.after(() => renderer.dispose())
  const svg = async (tex, dark = false) => {
    const image = await renderer.render({ tex, display: true }, dark)
    assert.match(image, /^data:image\/svg\+xml;base64,/)
    return Buffer.from(image.split(',')[1], 'base64').toString()
  }
  assert.match(await svg('\\frac{1}{2}'), /mfrac/)
  assert.match(await svg('\\frac{1}{2}', true), /#e5e5e5/)
  assert.match(await svg('\\begin{align*}x&=y\\\\ z&=w\\end{align*}'), /mtable/)
  for (const tex of [
    '\\frac{',
    '\\input{file}',
    '\\require{html}',
    '\\href{file}{x}',
    '\\unknown',
    'a'.repeat(2049),
  ])
    assert.equal(await renderer.render({ tex, display: true }, false), undefined, tex)
  assert.match(await svg('\\sum_{i=1}^n x_i'), /<path/)
})

test('Incomplete literal environments and escaped commands do not offer completions or symbols', () => {
  assert.equal(complete('\\begin{verbatim}\n\\fr|'), undefined)
  assert.equal(complete('\\verb=\\fr|'), undefined)
  assert.equal(complete('\\\\usepackage{ams|}'), undefined)
  assert.equal(symbolAt(scan('\\\\alpha'), 3), undefined)
  assert.equal(scan('\\\\usepackage{amsmath}').imports.size, 0)
  assert.equal(scan('\\\\newcommand{\\never}{}').macros.size, 0)
})
test('Formula worker drops obsolete requests and retains no user declarations', async (t) => {
  const renderer = createRenderer()
  t.after(() => renderer.dispose())
  const draw = (tex) => renderer.render({ tex, display: true }, false)
  const results = await Promise.all([draw('a'), draw('b'), draw('\\boldsymbol{\\alpha}')])
  assert(results[0] && !results[1] && results[2])
  assert.equal(await draw('\\DeclareMathOperator{\\customname}{custom}'), undefined)
  assert.equal(await draw('\\customname'), undefined)
  const content = Buffer.from(results[2].split(',')[1], 'base64').toString()
  assert(!content.includes('data-latex'))
})

const { expandMath } = require('../src/macros')
const { createProjectIndex } = require('../src/project-index')
const { prefixIndex } = require('../src/prefix')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
test('Larger offline catalogue retains package source, case and argument hints', () => {
  assert(commands.size > 900 && packages.size > 400)
  assert.equal(complete('\\addpl|').items[0].owner, 'pgfplots')
  assert.deepEqual(complete('\\setCJKmain|').items[0].args, ['font'])
  assert.equal(complete('\\usepackage{tiku|}').items.length, 0)
  assert(complete('\\usepackage{tikz-|}').items.some((i) => i.name === 'tikz-cd'))
  assert.equal(complete('\\nexist|').items[0].glyph, '∄')
})
test('Large label prefix lookup returns bounded windows and keeps original names', () => {
  const entries = Array.from({ length: 30000 }, (_, i) => ({ name: 'Eq:' + String(i).padStart(5, '0') }))
  const find = prefixIndex(entries.reverse())
  assert.equal(find('eq:', 201).length, 201)
  assert.deepEqual(
    find('Eq:2357').map((x) => x.name),
    Array.from({ length: 10 }, (_, i) => 'Eq:2357' + i),
  )
  assert.deepEqual(find('eq:8'), [])
})
test('Project macros expand nested arguments and defaults without running TeX', async (t) => {
  const renderer = createRenderer()
  t.after(() => renderer.dispose())
  const { macros } = scan(String.raw`
  \newcommand{\Reals}{\mathbb{R}}
  \def\pair#1#2{\frac{#1}{#2}}
  \DeclareMathOperator*{\argmax}{arg max}
  \newcommand{\norm}[2][2]{\left\lVert #2\right\rVert_{#1}}
  \newcommand{\loop}{\loop}
  \newcommand{\twice}[1]{#1#1}
  \newcommand{\unsafe}{\input{private}}
  `)
  const result = expandMath('\\argmax_{x\\in\\Reals}\\norm{\\pair{x}{y}} + \\norm[p]{y}', macros)
  assert.equal(
    result,
    '\\operatorname*{arg max}_{x\\in\\mathbb{R}}\\left\\lVert \\frac{x}{y}\\right\\rVert_{2} + \\left\\lVert y\\right\\rVert_{p}',
  )
  assert.match(await renderer.render({ tex: result, display: true }, false), /^data:image\/svg/)
  assert.equal(expandMath('\\pair{x}', macros), undefined)
  assert.equal(expandMath('\\pair ab', macros), '\\frac{a}{b}')
  assert.equal(expandMath('\\norm[{x[y]}]{a}', macros), '\\left\\lVert a\\right\\rVert_{{x[y]}}')
  assert.equal(expandMath('\\loop', macros), undefined)
  assert.equal(expandMath('\\twice{' + 'a'.repeat(1100) + '}', macros), undefined)
  assert.equal(expandMath('\\Reals', new Map()), '\\Reals')
  assert.equal(
    await renderer.render({ tex: expandMath('\\unsafe', macros), display: true }, false),
    undefined,
  )
})
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'retex-sources-'))
  const folder = path.join(base, 'project')
  fs.mkdirSync(folder)
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  function write(file, text) {
    const f = path.join(folder, file)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, text)
    return f
  }
  const open = []
  const doc = (file, text) => {
    const item = {
      uri: { scheme: 'file', fsPath: file },
      fileName: file,
      version: 1,
      getText: () => text,
    }
    open.push(item)
    return item
  }
  const root = path.join(folder, 'main.tex')
  const project = createProjectIndex(
    indexForDocuments(),
    () => ({ root, workspaceFolder: folder }),
    () => open,
  )
  return { write, open, doc, project, folder }
}
test('Project follows literal and cyclic inputs, local styles and unsaved changes, never unrelated files', async (t) => {
  const { write, doc, project, open } = fixture(t)
  write(
    'main.tex',
    '\\documentclass{article}\n\\input{setup}\\usepackage{local}\\include{part/a}\\end{document}\\input{private}',
  )
  const setup = write('setup.tex', '\\input{main}\\newcommand{\\MySet}{A}\\usepackage{amsmath}')
  write('local.sty', '\\RequirePackage{booktabs}\\newcommand{\\Extra}{Z}')
  write('private.tex', '\\newcommand{\\Other}{O}')
  const section = doc(write('part/a.tex', ''), '% !TeX root = ../main.tex\n\\newcommand{\\Here}{B}')
  const data = await project.get(section)
  assert.equal(expandMath('\\MySet+\\Here+\\Extra', data.macros), 'A+B+Z')
  assert.equal(data.macros.get('Extra').source, 'local.sty')
  assert(!data.macros.has('Other'))
  assert(data.imports.has('amsmath') && data.imports.has('booktabs'))
  doc(setup, '\\newcommand{\\MySet}{C}')
  project.invalidate(setup)
  assert.equal(expandMath('\\MySet', (await project.get(section)).macros), 'C')
  open.pop()
  write('setup.tex', '\\newcommand{\\MySet}{D}')
  project.invalidate(setup)
  assert.equal(expandMath('\\MySet', (await project.get(section)).macros), 'D')
})
test('Project skips outside paths, unknown branches, links outside the workspace and oversized dependencies', async (t) => {
  const { write, doc, project, folder } = fixture(t)
  const outside = write('../private.tex', '\\newcommand{\\Outside}{A}')
  if (process.platform !== 'win32') fs.symlinkSync(outside, path.join(folder, 'alias.tex'))
  write('big.tex', '\\newcommand{\\HugeFile}{B}' + ' '.repeat(2100000))
  write('hidden.tex', '\\newcommand{\\Hidden}{C}')
  const source =
    '\\input{../private}\\input{alias}\\input{big}\\iffalse\\input{hidden}\\fi\\newcommand{\\Safe}{D}'
  const file = doc(write('main.tex', source), source)
  const data = await project.get(file)
  assert.deepEqual([...data.macros.keys()], ['Safe'])
})
