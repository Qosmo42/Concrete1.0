const fs = require('node:fs')
const path = require('node:path')
const { sync } = require('./core')
const { requireOutput, redact } = require('./safety')

function createPreview(context, target, output, onClose, vscode = require('vscode')) {
  const local = (part) => vscode.Uri.joinPath(context.extensionUri, part)
  const panel = vscode.window.createWebviewPanel(
    'retex.pdf',
    'ReTeX · ' + path.basename(target.cwd) + '/' + target.stem + '.pdf',
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [local('media'), local('vendor')],
    },
  )
  const web = panel.webview
  let ready = false,
    focus,
    rendered,
    reading,
    generation = 0
  async function update(location) {
    if (location) focus = location
    if (!ready) return
    requireOutput(target.workspaceFolder, target.pdf)
    const stat = fs.statSync(target.pdf, { bigint: true })
    const version = [stat.ino, stat.size, stat.mtimeNs].join('/')
    const id = ++generation
    let data
    if (version !== rendered) {
      // A build refresh and a forward search can ask for the same PDF together.
      if (reading?.version !== version) reading = { version, file: fs.promises.readFile(target.pdf) }
      const request = reading
      try {
        const buf = await request.file
        if (id !== generation) return
        data =
          buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength
            ? buf.buffer
            : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      } finally {
        if (reading === request) reading = undefined
      }
    }
    const at = focus
    focus = undefined
    if (!data && !at) return
    const sent = await web.postMessage({ data, at })
    if (sent && data && id === generation) rendered = version
    return sent
  }
  const view = { panel, update, pageCount: 0, lastPage: 0, renders: 0 }
  panel.onDidDispose(() => {
    ready = false
    generation++
    onClose()
  })
  web.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === 'ready') {
        ready = true
        rendered = undefined
        await update()
      }
      if (m.type === 'error') {
        rendered = undefined
        throw Error(m.message)
      }
      if (m.type === 'render') {
        view.pageCount = m.pages
        view.lastPage = m.page
        view.renders++
      }
      if (m.type === 'edit' && [m.page, m.x, m.y].every(Number.isFinite)) {
        const { file, line } = await sync(target, m)
        const uri = vscode.Uri.file(file)
        if (!vscode.workspace.getWorkspaceFolder(uri) || !/\.(tex|bib|sty|cls)$/i.test(file))
          throw Error('This position points to a generated file or a file outside the workspace.')
        const pos = new vscode.Position(Math.max(0, line - 1), 0)
        await vscode.window.showTextDocument(uri, {
          viewColumn: vscode.ViewColumn.One,
          selection: new vscode.Range(pos, pos),
        })
      }
    } catch (e) {
      output.appendLine(String(e))
      vscode.window.showWarningMessage('ReTeX · ' + redact(e.message, target.workspaceFolder))
    }
  })
  const uri = (part) => web.asWebviewUri(local(part)).toString()
  web.html = fs
    .readFileSync(local('media/view.html').fsPath, 'utf8')
    .replaceAll('$SOURCE', web.cspSource)
    .replaceAll('$MEDIA', uri('media'))
    .replaceAll('$VENDOR', uri('vendor'))
  return view
}

module.exports = { createPreview }
