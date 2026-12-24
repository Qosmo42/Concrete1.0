'use strict'
const v = require('vscode')
const { indexForDocuments, at, suggestions, symbolAt } = require('./authoring')
const { createRenderer } = require('./math')

const { createProjectIndex } = require('./project-index')
const { expandMath } = require('./macros')
const common = new Set(
  'begin end section subsection chapter title documentclass usepackage cite ref label input include includegraphics caption textbf emph item frac sqrt sum alpha beta gamma mathbb mathrm text'.split(
    ' ',
  ),
)
function installWriting(context, lookup) {
  const selector = ['latex', 'tex'].map((language) => ({ scheme: 'file', language }))
  const index = indexForDocuments()
  const renderer = createRenderer()
  const project = createProjectIndex(index, lookup, () => v.workspace.textDocuments)
  const files = v.workspace.createFileSystemWatcher('**/*.{tex,ltx,sty}')
  const invalidate = (uri) => project.invalidate(uri.fsPath)
  context.subscriptions.push(
    files,
    files.onDidChange(invalidate),
    files.onDidCreate(invalidate),
    files.onDidDelete(invalidate),
    v.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length) invalidate(e.document.uri)
    }),
    v.workspace.onDidCloseTextDocument((doc) => invalidate(doc.uri)),
    v.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('retex.rootFile')) project.invalidate()
    }),
    v.workspace.onDidChangeWorkspaceFolders(() => project.invalidate()),
  )
  const enabled = (doc, key) => v.workspace.getConfiguration('retex', doc.uri).get(key, true)
  async function complete(doc, pos, token) {
    if (!enabled(doc, 'completions')) return
    const line = doc.lineAt(pos.line).text
    const offset = doc.offsetAt(pos)
    const left = line.slice(0, pos.character)
    // Reference and citation arguments belong to the build index.
    if (/\\[A-Za-z]*(?:cite\w*|ref)\*?(?:\[[^\]]*\])*\{[^{}\\]*$/i.test(left)) return
    if (!/\\[a-zA-Z@]*$/.test(left) && !/[{,]\s*[\w.-]*$/.test(left) && !/^\s*[\w.-]*$/.test(left))
      return
    const data = await project.get(doc)
    if (token.isCancellationRequested || data.version !== doc.version) return
    const list = suggestions(data, offset)
    if (!list) return
    const range = new v.Range(doc.positionAt(list.start), pos)
    const preview = enabled(doc, 'mathPreview')
    const existing = /^\s*[\[{]/.test(line.slice(pos.character))
    const limit = 240
    if (list.command && list.items.length > limit) {
      const priority = (i) => (common.has(i.name) ? 0 : i.rank)
      list.items.sort((a, b) => priority(a) - priority(b))
    }
    const items = list.items.slice(0, limit).map(({ name, owner, glyph, rank, args, source }) => {
      if (source) owner = source
      if (!list.command) {
        const item = new v.CompletionItem(name, v.CompletionItemKind.Module)
        item.detail = owner
        item.range = range
        return item
      }
      const label = '\\' + name
      const item = new v.CompletionItem(
        { label, description: preview && glyph ? glyph + ' · ' + owner : owner },
        glyph ? v.CompletionItemKind.Operator : v.CompletionItemKind.Function,
      )
      item.range = range
      item.sortText = rank + name
      item.detail = label + args.map((a) => '{' + a + '}').join('')
      item.documentation = new v.MarkdownString().appendText(
        (preview && glyph ? glyph + '  ' : '') +
          (rank === 3 ? 'Provided by ' + owner + '. Check your preamble.' : owner),
      )
      item.insertText = label
      if (!existing && args.length) {
        const snippet = new v.SnippetString().appendText(label)
        const suggest = ['package', 'key', 'label'].includes(args[0]) && name !== 'label'
        for (const arg of args)
          snippet
            .appendText('{')
            .appendPlaceholder(suggest ? '' : arg)
            .appendText('}')
        item.insertText = snippet
        if (suggest)
          item.command = { command: 'editor.action.triggerSuggest', title: 'Suggest arguments' }
      }
      return item
    })
    return new v.CompletionList(items, list.items.length > limit)
  }
  async function hover(doc, pos, token) {
    if (!enabled(doc, 'mathPreview')) return
    const local = index(doc),
      offset = doc.offsetAt(pos)
    if (at(local.ignored, offset) || (!at(local.formulas, offset) && !symbolAt(local, offset))) return
    const data = await project.get(doc)
    if (token.isCancellationRequested || data.version !== doc.version) return
    const symbol = symbolAt(data, offset)
    const formula = at(data.formulas, offset)
    if (!symbol && !formula) return
    const content = new v.MarkdownString()
    if (formula) {
      const kind = v.window.activeColorTheme.kind
      const image = await renderer.render(
        { ...formula, tex: expandMath(formula.tex, data.macros) },
        kind === v.ColorThemeKind.Dark || kind === v.ColorThemeKind.HighContrast,
      )
      if (token.isCancellationRequested || doc.version !== data.version) return
      if (image) content.appendMarkdown('![Formula](' + image + ')\n\n')
    }
    if (symbol) content.appendText(symbol.glyph + '  \\' + symbol.name)
    if (!content.value) return
    const hit = symbol || formula
    return new v.Hover(content, new v.Range(doc.positionAt(hit.start), doc.positionAt(hit.end)))
  }
  context.subscriptions.push(
    renderer,
    v.languages.registerCompletionItemProvider(
      selector,
      { provideCompletionItems: complete },
      '\\',
      '{',
      ',',
    ),
    v.languages.registerHoverProvider(selector, { provideHover: hover }),
  )
}
module.exports = { installWriting }
