const v = require('vscode')
const { installWriting } = require('./writing')
const { prefixIndex } = require('./prefix')
const path = require('node:path')
const fs = require('node:fs')
const { confined, createRedactor } = require('./safety')

function location(target, item) {
  const file = path.resolve(target.cwd, item.file)
  const uri = v.Uri.file(file)
  if (!v.workspace.getWorkspaceFolder(uri) || !confined(target.workspaceFolder, file)) return
  return new v.Location(uri, new v.Position(Math.max(0, item.line - 1), 0))
}

function installLanguage(context, lookup) {
  installWriting(context, lookup)
  const selector = { scheme: 'file', language: 'latex' }
  // The symbol object is replaced after each successful build. Reuse its
  // lookups across mouse movement, F12 and completion requests.
  const indexes = new WeakMap()
  function index(symbols) {
    if (indexes.has(symbols)) return indexes.get(symbols)
    const numbered = new Map((symbols.labels || []).map((l) => [l.name, l]))
    const labels = new Map(),
      citations = new Map()
    for (const p of symbols.places || [])
      if (p.kind === 'label') {
        const l = numbered.get(p.name)
        labels.set(p.name, {
          ...p,
          detail: l ? [l.number, l.title, 'p. ' + l.page].filter(Boolean).join(' · ') : p.file,
        })
      }
    for (const b of symbols.bibliography || [])
      citations.set(b.key, {
        ...b,
        name: b.key,
        detail: [b.year, b.title].filter(Boolean).join(' · '),
        info: b.author,
      })
    const result = { labels: { items: labels }, citations: { items: citations } }
    indexes.set(symbols, result)
    return result
  }
  function entries(doc, pos) {
    const line = doc.lineAt(pos.line).text.slice(0, pos.character)
    const m = line.match(/\\([a-zA-Z]*cite\w*|[a-zA-Z]*ref)\*?(?:\[[^\]]*\])*\{[^{}]*$/i)
    if (!m || /(?<!\\)%/.test(line)) return
    const target = lookup(doc.uri)
    if (!target?.symbols) return
    const data = index(target.symbols)
    const group = /cite/i.test(m[1]) ? data.citations : data.labels
    return { target, group, prefix: line.match(/[^\s{},]*$/)[0] }
  }
  function resolve(doc, pos) {
    const range = doc.getWordRangeAtPosition(pos, /[^\\\s{},[\]]+/)
    if (!range) return
    const info = entries(doc, range.start)
    const item = info?.group.items.get(doc.getText(range))
    if (item) return { item, target: info.target }
  }
  context.subscriptions.push(
    v.languages.registerCompletionItemProvider(
      selector,
      {
        provideCompletionItems(doc, pos) {
          const info = entries(doc, pos)
          if (!info) return
          const { group, prefix } = info
          if (group.last?.prefix === prefix && group.last.pos.isEqual(pos)) return group.last.list
          group.find ??= prefixIndex(group.items.values())
          const limit = 200
          const matches = group.find(prefix, limit + 1)
          // Preserve lookups like "intro" for "sec:intro" when there is no prefix match.
          if (!matches.length && prefix) {
            const needle = prefix.toLowerCase()
            for (const item of group.items.values()) {
              if (item.name.toLowerCase().includes(needle)) matches.push(item)
              if (matches.length > limit) break
            }
          }
          const range = new v.Range(pos.translate(0, -prefix.length), pos)
          const items = matches.slice(0, limit).map((e) => {
            const item = new v.CompletionItem(e.name, v.CompletionItemKind.Reference)
            item.detail = e.detail
            item.documentation = e.info
            item.range = range
            return item
          })
          const list = new v.CompletionList(items, matches.length > limit)
          group.last = { prefix, pos, list }
          return list
        },
      },
      '{',
      ',',
      ':',
    ),
    v.languages.registerDefinitionProvider(selector, {
      provideDefinition(doc, pos) {
        const hit = resolve(doc, pos)
        if (hit) return location(hit.target, hit.item)
        const line = doc.lineAt(pos.line).text
        for (const m of line.matchAll(/\\(input|include|bibliography|addbibresource)\{([^{}]+)\}/g)) {
          if (pos.character < m.index || pos.character > m.index + m[0].length) continue
          const target = lookup(doc.uri)
          if (!target) return
          const suffix = /bib/.test(m[1]) ? '.bib' : '.tex'
          const file = m[2].endsWith(suffix) ? m[2] : m[2] + suffix
          return location(target, { file, line: 1 })
        }
      },
    }),
    v.languages.registerHoverProvider(selector, {
      provideHover(doc, pos) {
        const hit = resolve(doc, pos)
        if (hit)
          return new v.Hover(
            new v.MarkdownString().appendText(
              [hit.item.detail, hit.item.info].filter(Boolean).join('\n'),
            ),
          )
      },
    }),
    v.languages.registerDocumentSymbolProvider(selector, {
      provideDocumentSymbols(doc) {
        const symbols = []
        for (let i = 0; i < doc.lineCount; i++) {
          const line = doc.lineAt(i)
          const match = line.text.match(
            /^\s*\\(chapter|(?:sub){0,2}section|part|paragraph)\*?(?:\[.*?\])?\{(.+?)\}(?:\\label\{.*\})?\s*(?:%.*)?$/,
          )
          if (match)
            symbols.push(
              new v.DocumentSymbol(match[2], match[1], v.SymbolKind.Namespace, line.range, line.range),
            )
        }
        return symbols
      },
    }),
  )
}

function publish(collection, target, options) {
  const grouped = new Map()
  const clean = createRedactor(target.workspaceFolder, options)
  for (const d of target.diagnostics) {
    if (
      (d.severity !== 'error' &&
        (d.severity === 'warning' ? !options.showWarnings : !options.showHints)) ||
      (!options.bibWarnings && d.origin === 'BibTeX' && d.severity === 'warning')
    )
      continue
    let file = d.file ? path.resolve(target.cwd, d.file) : target.root
    if (!path.extname(file) && fs.existsSync(file + '.tex')) file += '.tex'
    const original = file
    if (!confined(target.workspaceFolder, file) || !v.workspace.getWorkspaceFolder(v.Uri.file(file)))
      file = target.root
    const local = file === original
    const line = local && d.line ? d.line - 1 : 0
    const start = local && d.column ? d.column - 1 : 0
    const range = new v.Range(line, start, line, Math.max(start + 1, ((local && d.end_column) || 2) - 1))
    const message = clean(
      [local ? '' : path.basename(original), d.message, ...(d.help || [])].filter(Boolean).join('\n'),
    )
    const diagnostic = new v.Diagnostic(
      range,
      message,
      d.severity === 'error'
        ? v.DiagnosticSeverity.Error
        : d.severity === 'warning'
          ? v.DiagnosticSeverity.Warning
          : v.DiagnosticSeverity.Hint,
    )
    diagnostic.source = 'retex' + (d.origin ? ' · ' + clean(d.origin) : '')
    if (!grouped.has(file)) grouped.set(file, [])
    grouped.get(file).push(diagnostic)
  }
  collection.clear()
  collection.set([...grouped].map(([file, items]) => [v.Uri.file(file), items]))
}
module.exports = { installLanguage, location, publish }
