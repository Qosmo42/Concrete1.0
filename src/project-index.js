'use strict'
const path = require('node:path')
const fs = require('node:fs')
const { confined, inside } = require('./safety')
const { dependencies } = require('./scan')
const { scan } = require('./authoring')

// Track literal dependencies only. Never search TeX trees, run kpsewhich,
// or read unrelated workspace documents for a completion request.
function metadata(data) {
  if (!data.includes) data.includes = dependencies(data.masked, { writing: true })
  return { macros: data.macros, imports: data.imports, includes: data.includes }
}
function createProjectIndex(index, lookup, openDocuments) {
  const disk = new Map(),
    projects = new Map()
  let revision = 0
  function invalidate(file) {
    if (file) disk.delete(file)
    else disk.clear()
    for (const [key, state] of projects) if (!file || state.files.has(file)) projects.delete(key)
    revision++
  }
  async function load(target, doc, state) {
    const base = target.workspaceFolder
    const root = target.root
    const open = new Map(
      openDocuments()
        .filter((d) => d.uri.scheme === 'file')
        .map((d) => [d.fileName, d]),
    )
    open.set(doc.fileName, doc)
    const imports = new Set(),
      macros = new Map()
    let budget = 8 * 1024 * 1024
    async function visit(file) {
      if (state.files.has(file) || state.files.size >= 128 || budget <= 0 || !inside(base, file)) return
      state.files.add(file)
      let info = disk.get(file)
      if (open.has(file)) {
        if (file !== doc.fileName && !confined(base, file)) return
        info = metadata(index(open.get(file)))
      } else if (!info) {
        try {
          if (!confined(base, file)) return
          const stat = await fs.promises.stat(file)
          if (!stat.isFile() || stat.size > Math.min(budget, 2 * 1024 * 1024)) return
          const data = scan(await fs.promises.readFile(file, 'utf8'))
          info = { ...metadata(data), bytes: stat.size }
          if (state.revision === revision) {
            if (disk.size >= 128) disk.delete(disk.keys().next().value)
            disk.set(file, info)
          }
        } catch {
          return
        }
      }
      if (info.bytes > budget) return
      budget -= info.bytes || 0
      for (const pkg of info.imports) imports.add(pkg)
      const events = [...info.includes, ...info.macros.values()].sort((a, b) => a.position - b.position)
      for (const item of events) {
        if (item.name) {
          if (!item.provide || !macros.has(item.name))
            macros.set(item.name, { ...item, source: path.relative(path.dirname(root), file) })
          continue
        }
        if (item.cmd === 'externaldocument') continue
        const pkg = item.cmd === 'usepackage' || item.cmd === 'RequirePackage'
        for (let part of pkg ? item.value.split(',') : [item.value]) {
          part = part.trim()
          if (!part || path.isAbsolute(part) || part.includes('\0')) continue
          if (pkg) part += '.sty'
          else if (!path.extname(part)) part += '.tex'
          if (!/\.(tex|ltx|sty)$/i.test(part)) continue
          await visit(path.resolve(path.dirname(root), part))
        }
      }
    }
    await visit(root)
    return { imports, macros }
  }
  async function get(doc) {
    const local = index(doc)
    const target = lookup(doc.uri)
    if (!target?.root || !target.workspaceFolder) return local
    const key = target.root
    let state = projects.get(key)
    if (!state) {
      state = { revision, files: new Set() }
      if (projects.size >= 12) projects.delete(projects.keys().next().value)
      projects.set(key, state)
      state.job = load(target, doc, state)
    }
    const shared = await state.job
    if (projects.get(key) !== state) return local
    if (!state.files.has(doc.fileName)) {
      // A chapter with a root hint may not be included yet. Keep its private
      // declarations local instead of adding them to the shared project.
      return {
        ...local,
        macros: new Map([...shared.macros, ...local.macros]),
        imports: new Set([...shared.imports, ...local.imports]),
      }
    }
    return { ...local, ...shared }
  }
  return { get, invalidate }
}
module.exports = { createProjectIndex }
