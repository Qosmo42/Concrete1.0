const v = require('vscode')
const { runFormatter, yamlFiles, changes } = require('./formatter')
const path = require('node:path')
const { redact } = require('./safety')

function installFormatting(context, register, output) {
  const running = new Map()
  const selector = ['latex', 'tex', 'doctex'].map((language) => ({ scheme: 'file', language }))
  function config(doc) {
    const folder = v.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath || path.dirname(doc.fileName)
    const options = v.workspace.getConfiguration('retex', doc.uri).get('format')
    return { file: doc.fileName, folder, options }
  }
  async function edits(doc, editor, token, selection) {
    const { file, folder, options } = config(doc)
    if (!options?.enabled || token?.isCancellationRequested) return []
    const version = doc.version
    const range = selection
      ? {
          first: selection.start.line,
          last: Math.max(
            selection.start.line,
            selection.end.line - (selection.end.character === 0 ? 1 : 0),
          ),
        }
      : undefined
    const control = new AbortController()
    const listener = token?.onCancellationRequested(() => control.abort())
    running.get(file)?.abort()
    running.set(file, control)
    const text = doc.getText()
    const start = Date.now()
    try {
      const formatted = await runFormatter({
        file,
        folder,
        options,
        editor,
        text,
        range,
        signal: control.signal,
      })
      if (doc.version !== version || control.signal.aborted) return []
      const edit = changes(text, formatted)
      output.appendLine(
        'latexindent · ' +
          v.workspace.asRelativePath(file) +
          ' · ' +
          (Date.now() - start) +
          ' ms' +
          (edit ? '' : ' · No changes'),
      )
      return edit
        ? [
            v.TextEdit.replace(
              new v.Range(doc.positionAt(edit.start), doc.positionAt(edit.end)),
              edit.text,
            ),
          ]
        : []
    } catch (e) {
      if (control.signal.aborted) return []
      const message = redact(e.message, folder)
      output.appendLine('latexindent · ' + message)
      throw Error('latexindent · ' + message)
    } finally {
      listener?.dispose()
      if (running.get(file) === control) running.delete(file)
    }
  }
  context.subscriptions.push(
    v.languages.registerDocumentFormattingEditProvider(selector, {
      provideDocumentFormattingEdits: edits,
    }),
    v.languages.registerDocumentRangeFormattingEditProvider(selector, {
      provideDocumentRangeFormattingEdits: (doc, range, opts, token) => edits(doc, opts, token, range),
    }),
    {
      dispose() {
        for (const c of running.values()) c.abort()
      },
    },
  )
  register('format', async () => {
    const editor = v.window.activeTextEditor
    if (!editor || !v.languages.match(selector, editor.document))
      throw Error('Open a TeX document first.')
    const changes = await edits(
      editor.document,
      editor.options,
      undefined,
      editor.selection.isEmpty ? undefined : editor.selection,
    )
    if (!changes.length) return false
    return editor.edit((builder) => {
      for (const c of changes) builder.replace(c.range, c.newText)
    })
  })
  register('formatSettings', async () => {
    const doc = v.window.activeTextEditor?.document
    if (!doc) throw Error('Open a TeX document first.')
    const { file, folder, options } = config(doc)
    const files = yamlFiles(file, folder, options.yamlFiles)
    if (files.length) return v.window.showTextDocument(v.Uri.file(files.at(-1)))
    const yaml = v.Uri.file(path.join(folder, '.latexindent.yaml'))
    const untitled = yaml.with({ scheme: 'untitled' })
    const template = await v.workspace.openTextDocument(untitled)
    const ed = await v.window.showTextDocument(template)
    if (!template.getText())
      await ed.edit((b) =>
        b.insert(new v.Position(0, 0), "# Project settings for latexindent\ndefaultIndent: '  '\n"),
      )
  })
}
module.exports = { installFormatting }
