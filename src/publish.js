'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { requireOutput, checkTree } = require('./safety')

// Work comes from a fresh, private directory. Only publish conventional
// output names, never logs, TeX sources, link targets or a previous run.
function publishHtml(t, file, reader) {
  requireOutput(t.workspaceFolder, t.work)
  checkTree(t.work)
  const name = path.basename(file)
  if (name !== t.stem + '.html') throw Error('The HTML file name does not match the job name.')
  const out = fs.mkdtempSync(path.join(requireOutput(t.workspaceFolder, t.dir), 'publish-html-'))
  const copy = (src, dest) => fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL)
  function assets(src, dest) {
    fs.mkdirSync(dest)
    for (const item of fs.readdirSync(src, { withFileTypes: true })) {
      const from = path.join(src, item.name),
        to = path.join(dest, item.name)
      if (item.isDirectory()) assets(from, to)
      else if (item.isFile() && /\.(css|png|jpe?g|gif|svg|webp|avif|woff2?|otf|ttf)$/i.test(item.name))
        copy(from, to)
    }
  }
  for (const item of fs.readdirSync(t.work, { withFileTypes: true })) {
    const src = path.join(t.work, item.name),
      dest = path.join(out, item.name)
    if (item.isDirectory() && item.name === t.stem + '_files') assets(src, dest)
    if (
      item.isFile() &&
      (item.name === name ||
        src === reader ||
        (item.name.startsWith(t.stem + '-') && /^\d+\.html$/.test(item.name.slice(t.stem.length + 1))))
    )
      copy(src, dest)
  }
  const exported = path.join(out, name)
  if (!fs.existsSync(exported)) throw Error('Could not publish the HTML export.')
  return { exported, reader: reader && path.join(out, path.basename(reader)) }
}
module.exports = { publishHtml }
