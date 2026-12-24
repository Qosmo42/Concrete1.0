'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { requireFile, requireOutput } = require('../src/safety')

// Generate the papers in the temporary workspace, independent of the checkout's parent.
function fixtures(profile, papers) {
  const folder = path.join(profile, 'fixture')
  fs.mkdirSync(folder)
  if (!papers) return folder
  for (const name of ['', 'article']) {
    const dir = path.join(folder, name)
    fs.mkdirSync(path.join(dir, 'sections'), { recursive: true })
    fs.writeFileSync(
      path.join(dir, 'main.tex'),
      [
        name ? '\\documentclass{article}' : '\\documentclass[fontset=fandol]{ctexart}',
        '\\begin{document}',
        name ? 'WorkshopDemo' : 'WorkshopDemo 排版示例',
        '\\newpage',
        '\\input{sections/intro}',
        '\\bibliographystyle{plain}',
        '\\bibliography{refs}',
        '\\end{document}',
        '',
      ].join('\n'),
    )
    fs.writeFileSync(
      path.join(dir, 'sections/intro.tex'),
      '% !TeX root = ../main.tex\n\\section{Introduction}\\label{sec:intro}\nSee the example in \\cite{demo2025}.\n',
    )
    fs.writeFileSync(
      path.join(dir, 'refs.bib'),
      '@book{demo2025,\n  author = {Example, A.},\n  title = {Sample Book},\n  publisher = {Example Press},\n  year = {2025}\n}\n',
    )
  }

  // Only copy public sources. Never copy scripts or settings from the checkout.
  const repo = path.resolve(__dirname, '..')
  const source = requireOutput(repo, path.join(repo, 'build/lshort/upstream/src'))
  if (!fs.existsSync(source)) return folder
  const dest = path.join(folder, 'build/lshort/retex')
  fs.mkdirSync(path.join(dest, 'chap'), { recursive: true })
  function copy(name) {
    const from = requireFile(source, path.join(source, name))
    fs.copyFileSync(from, path.join(dest, name), fs.constants.COPYFILE_EXCL)
  }
  for (const name of [
    'lshort-zh-cn.tex',
    'lshort-zh-cn.ist',
    'lshort-zh-cn-layout.tex',
    'lshort-zh-cn-style.sty',
  ])
    copy(name)
  const chapters = requireOutput(source, path.join(source, 'chap'))
  for (const name of fs.readdirSync(chapters)) if (name.endsWith('.tex')) copy(path.join('chap', name))
  fs.writeFileSync(
    path.join(dest, 'latexmkrc'),
    '$pdf_mode = 5;\n$makeindex = "makeindex -s lshort-zh-cn.ist %O -o %D %S";\n',
  )
  return folder
}
module.exports = { fixtures }
