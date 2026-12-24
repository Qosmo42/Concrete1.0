const v = require('vscode')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { sync } = require('../src/core')
const command = (...args) => v.commands.executeCommand(...args)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function checkBibDiagnostics(folder) {
  const { parseTranscript } = require('../src/compat')
  const { publish } = require('../src/language')
  const cwd = fs.mkdtempSync(path.join(folder, 'build', 'diagnostics-'))
  const bib = v.Uri.file(path.join(cwd, 'refs.bib'))
  fs.writeFileSync(bib.fsPath, '\n@book{sample,title={Example}}\n')
  const log =
    'retex: refs.bib:2: warning (BibTeX): missing publisher\nretex: refs.bib:2: error (BibTeX): bad entry'
  const { diagnostics } = parseTranscript(log, 1, 'pdflatex', 0)
  const target = { workspaceFolder: folder, cwd, root: path.join(cwd, 'main.tex'), diagnostics }
  const collection = v.languages.createDiagnosticCollection('retex-test')
  try {
    for (const [showWarnings, bibWarnings] of [
      [true, false],
      [true, true],
      [false, true],
    ]) {
      publish(collection, target, { showWarnings, bibWarnings })
      const items = collection.get(bib)
      assert.equal(items.length, showWarnings && bibWarnings ? 2 : 1)
      assert.equal(items.at(-1).severity, v.DiagnosticSeverity.Error)
      if (items.length === 2) {
        assert.equal(items[0].severity, v.DiagnosticSeverity.Warning)
        assert.equal(items[0].range.start.line, 1)
        assert.equal(items[0].source, 'retex · BibTeX')
      }
      assert(!collection.has(v.Uri.file(target.root)))
    }
  } finally {
    collection.dispose()
  }
}
async function checkWriting(folder, extension) {
  const context = { subscriptions: [] }
  const source = [
    '\\newcommand{\\myresult}[1]{#1}',
    '\\usepackage[demo]{amsmath, gra}',
    '\\fr',
    '\\fr{x}{y}',
    '$\\alpha + \\frac{x}{2}$',
    '\\myr',
    '\\ref{fig:}',
    '\\cite{key}',
    '% \\fr',
    '\\input{commands}',
    '\\myse',
    '$\\myset{A}$',
    '\\ref{eq:}',
    '\\ref{eq:999}',
  ]
  const file = path.join(folder, 'build', 'writing.tex')
  const preamble = path.join(folder, 'build', 'commands.tex')
  fs.writeFileSync(preamble, '\\newcommand{\\myset}[1]{\\mathbb{#1}}')
  fs.writeFileSync(file, source.join('\n'))
  const doc = await v.workspace.openTextDocument(v.Uri.file(file))
  const uri = doc.uri
  const { installLanguage } = require(path.join(extension, 'src', 'language'))
  const target = {
    root: file,
    workspaceFolder: folder,
    symbols: {
      places: [
        { kind: 'label', name: 'fig:one', file: 'writing.tex' },
        ...Array.from({ length: 1000 }, (_, i) => ({
          kind: 'label',
          name: 'eq:' + i,
          file: 'writing.tex',
        })),
      ],
      bibliography: [{ key: 'key1', title: 'Example' }],
    },
  }
  installLanguage(context, () => target)
  const suggest = async (line, col, name) => {
    const result = await command('vscode.executeCompletionItemProvider', uri, new v.Position(line, col))
    return result?.items.find((i) => (i.label.label || i.label) === name)
  }
  try {
    const frac = await suggest(2, 3, '\\frac')
    assert(frac?.insertText?.value?.includes('numerator'), 'fraction placeholder')
    assert.equal(doc.getText(frac.range.replacing || frac.range), '\\fr')
    assert.equal((await suggest(3, 3, '\\frac')).insertText, '\\frac')
    assert(await suggest(5, 4, '\\myresult'), 'document macro')
    const pkg = await suggest(1, source[1].length - 1, 'graphicx')
    assert(pkg, 'package list')
    assert.equal(doc.getText(pkg.range.replacing || pkg.range), 'gra')
    assert(await suggest(6, source[6].length - 1, 'fig:one'), 'reference')
    assert(await suggest(7, source[7].length - 1, 'key1'), 'citation')
    assert.equal(await suggest(8, 5, '\\frac'), undefined)
    assert(await suggest(10, 5, '\\myset'), 'included macro')
    const math = async () =>
      (await command('vscode.executeHoverProvider', uri, new v.Position(11, 3)))
        .flatMap((h) => h.contents)
        .find((c) => c.value?.includes('image/svg+xml;base64,'))?.value
    const before = await math()
    assert(before, 'included math preview')
    const pre = await v.workspace.openTextDocument(v.Uri.file(preamble))
    const edit = new v.WorkspaceEdit()
    edit.replace(pre.uri, pre.lineAt(0).range, '\\newcommand{\\myset}[1]{\\mathbf{#1}}')
    assert(await v.workspace.applyEdit(edit))
    const after = await math()
    assert(after && before !== after && pre.isDirty, 'unsaved math refresh')
    const list = await command(
      'vscode.executeCompletionItemProvider',
      uri,
      new v.Position(12, source[12].length - 1),
    )
    assert(list.isIncomplete && list.items.length === 200, 'large label list')
    assert(await suggest(13, source[13].length - 1, 'eq:999'), 'narrow labels')
    target.symbols = { places: [{ kind: 'label', name: 'eq:999new', file: 'writing.tex' }] }
    assert(await suggest(13, source[13].length - 1, 'eq:999new'), 'fresh label index')
    await pre.save()
    const hovers = await command('vscode.executeHoverProvider', uri, new v.Position(4, 3))
    assert(
      hovers.some((h) =>
        h.contents.some((c) => c.value?.includes('image/svg+xml;base64,') && c.value.includes('α')),
      ),
      'math hover',
    )
  } finally {
    for (const subscription of context.subscriptions) subscription.dispose()
  }
}
async function waitFor(test) {
  for (let i = 0; i < 450; i++) {
    if (test()) return
    await pause(100)
  }
  throw Error('Timeout waiting for ' + test)
}
exports.run = async () => {
  const folder = v.workspace.workspaceFolders[0].uri.fsPath
  const log = path.join(folder, 'build', 'vscode-validation.log')
  fs.mkdirSync(path.dirname(log), { recursive: true })
  fs.writeFileSync(log, 'VS Code ' + v.version + '\n')
  function record(...data) {
    const line = require('../src/safety').redact(
      data.map((d) => (typeof d === 'string' ? d : JSON.stringify(d))).join(' '),
      folder,
    )
    console.log(line)
    fs.appendFileSync(log, line + '\n')
  }
  try {
    checkBibDiagnostics(folder)
    record('PASS BibTeX diagnostic severity, location and warning filters')
    // Exercise the packaged webview assets with a generated document in the test
    // harness. No extension activation or workspace tools are needed.
    const pdf = path.join(folder, 'preview-test.pdf')
    if (process.env.RETEX_TEST_ASSETS) {
      if (!v.workspace.isTrusted) {
        await checkWriting(folder, process.env.RETEX_TEST_ASSETS)
        record(
          'PASS packaged command, macro and package completion, references, citations and math hover',
        )
      }
      const view = require('../src/preview').createPreview(
        { extensionUri: v.Uri.file(process.env.RETEX_TEST_ASSETS) },
        { cwd: folder, workspaceFolder: folder, stem: 'preview-test', pdf },
        { appendLine: record },
        () => {},
        process.env.RETEX_HARNESS ? require(process.env.RETEX_HARNESS) : v,
      )
      try {
        await waitFor(() => view.pageCount === 120)
        await view.update({ page: 80, y: 220 })
        await waitFor(() => view.lastPage === 80)
        fs.utimesSync(pdf, new Date(), new Date())
        const count = view.renders
        await Promise.all([view.update(), view.update({ page: 12, y: 240 })])
        await waitFor(() => view.lastPage === 12 && view.renders > count)
        record('PASS VS Code webview, 120 pages, forward search and concurrent PDF refresh')
      } finally {
        view.panel.dispose()
      }
    }
    if (!v.workspace.isTrusted && process.env.RETEX_INTERACTIVE !== '1') {
      await v.window.showTextDocument(
        await v.workspace.openTextDocument({ language: 'latex', content: '% Restricted fixture' }),
      )
      await pause(500)
      assert(!v.extensions.getExtension('lartpang.retex-workshop')?.isActive)
      record('PASS VS Code Restricted Mode blocks activation')
      return
    }
    if (!v.workspace.isTrusted) {
      await command('workbench.trust.manage')
      await waitFor(() => v.workspace.isTrusted)
    }
    const ext = v.extensions.getExtension('lartpang.retex-workshop')
    record('extension', ext.extensionPath)
    const api = await ext.activate()
    const config = v.workspace.getConfiguration('retex')
    const set = (k, value) => config.update(k, value, v.ConfigurationTarget.Global)
    const tmp2 = fs.mkdtempSync(path.join(folder, 'build', 'new features 测试 '))
    const root2 = path.join(tmp2, 'main.tex')
    const code =
      '\\documentclass{article}\n\\begin{document}\n\\section{Sample}\\label{sec:hi}\n\\begin{itemize}\n\\item Hello\n\\item world\n\\end{itemize}\n\\end{document}\n'
    fs.writeFileSync(root2, code)
    fs.writeFileSync(path.join(tmp2, '.latexindent.yaml'), "defaultIndent: '  '\n")
    const uri2 = v.Uri.file(root2)
    const edit = await v.window.showTextDocument(uri2, { viewColumn: v.ViewColumn.One })
    assert(!fs.existsSync(path.join(ext.extensionPath, 'vendor', 'retex')))
    const registered = await v.commands.getCommands(true)
    assert(!registered.includes('retex.install') && registered.includes('retex.installGuide'))
    const checks = await command('retex.doctor')
    assert(
      checks.every((c) => c.ok),
      JSON.stringify(checks),
    )
    assert(!checks[0].path.startsWith(ext.extensionPath))
    const originalExe = checks[0].path
    const missingExe = path.join(tmp2, 'no-retex-here')
    await set('executable', missingExe)
    const missing = await command('retex.doctor')
    assert(!missing[0].ok && missing[1].ok && !fs.existsSync(missingExe))
    await set('executable', originalExe)
    record(
      'PASS external tools only, manual guidance, no installer, missing engine isolated',
      checks[0].path,
    )
    const formatOpts = { tabSize: 4, insertSpaces: true }
    await set('autoBuild', false)
    const changes = await command('vscode.executeFormatDocumentProvider', uri2, formatOpts)
    function applyEdits(edits) {
      let text = code
      for (const e of [...edits].reverse())
        text =
          text.slice(0, edit.document.offsetAt(e.range.start)) +
          e.newText +
          text.slice(edit.document.offsetAt(e.range.end))
      return text
    }
    assert(
      changes?.length && applyEdits(changes) === code.replaceAll('\\item', '  \\item'),
      'format document',
    )
    const sel = await command(
      'vscode.executeFormatRangeProvider',
      uri2,
      new v.Range(4, 0, 5, 0),
      formatOpts,
    )
    assert(sel?.length && applyEdits(sel) === code.replace('\\item', '  \\item'), 'format range')
    assert.equal(await command('retex.format'), true)
    assert.equal(edit.document.lineAt(4).text, '  \\item Hello')
    assert.equal(await command('retex.format'), false)
    await edit.document.save()
    assert(!fs.existsSync(path.join(tmp2, 'indent.log')))
    record('PASS full/range latexindent, local YAML, idempotence, no log')
    await set('previewAfterBuild', false)
    await set('outputDirectory', 'my outputs')
    await set('jobName', 'custom')
    assert.equal(api.engineBar.command, 'retex.cycleEngine')
    assert.equal(api.buildBar.command, 'retex.build')
    assert(v.workspace.workspaceFile?.fsPath.endsWith('paper.code-workspace'))
    for (const [engine, label] of [
      ['lualatex', 'LuaLaTeX'],
      ['pdflatex', 'pdfLaTeX'],
      ['native-latexmk', 'Native · latexmk'],
      ['native-pdflatex', 'Native · pdfLaTeX'],
      ['native-xelatex', 'Native · XeLaTeX'],
      ['native-lualatex', 'Native · LuaLaTeX'],
      ['auto', 'Auto'],
    ]) {
      assert.equal(await command(api.engineBar.command), engine)
      await waitFor(() => api.engineBar.text.includes(label))
      assert.equal(v.workspace.getConfiguration('retex', uri2).get('engine'), engine)
    }
    await v.workspace
      .getConfiguration('retex', uri2)
      .update('engine', undefined, v.ConfigurationTarget.Workspace)
    await set('engineCycle', ['auto', 'native-xelatex'])
    assert.equal(await command(api.engineBar.command), 'native-xelatex')
    assert.equal(await command(api.engineBar.command), 'auto')
    await set('engineCycle', undefined)
    await v.workspace
      .getConfiguration('retex', uri2)
      .update('engine', undefined, v.ConfigurationTarget.Workspace)
    record('PASS status switch, two-mode cycle and build buttons')
    const tasks = await v.tasks.fetchTasks({ type: 'retex' })
    const task = tasks.find((t) => t.definition.task === 'build')
    assert(task && task.group?.id === v.TaskGroup.Build.id, 'registered build task')
    const before = api.targets.get(root2)?.buildCount || 0
    let done = false
    const sub = v.tasks.onDidEndTask((e) => {
      if (e.execution.task.definition.type === 'retex') done = true
    })
    await v.tasks.executeTask(task)
    await waitFor(() => done)
    sub.dispose()
    assert.equal(api.targets.get(root2)?.buildCount, before + 1)
    record('PASS VS Code Build Task')
    await set('export.htmlArgs', [
      '--html-assets=files',
      '--html-split=section',
      '--html-raster-above=500k',
    ])
    const split = await command('retex.exportHtml')
    assert(
      split.ok &&
        !split.reader &&
        fs.existsSync(path.join(path.dirname(split.exported), 'custom_files')),
      JSON.stringify(split),
    )
    assert(
      fs
        .readFileSync(path.join(api.targets.get(root2).dir, 'work-html', 'build.log'), 'utf8')
        .includes('--html-split=section'),
    )
    const pub = path.dirname(split.exported)
    assert(!fs.readdirSync(pub).some((x) => /\.(log|fls|aux|tex)$/.test(x)))
    const single = await command('retex.htmlTemplate', 'inline')
    assert(single.reader && fs.existsSync(single.reader))
    await set('export.htmlArgs', undefined)
    record('PASS HTML CLI arguments, template override, reader')
    await set('readLatexmkrc', false)
    fs.writeFileSync(path.join(tmp2, 'latexmkrc'), '$pdf_mode = 5;\n')
    for (const mode of ['native-latexmk', 'native-pdflatex', 'native-xelatex', 'native-lualatex']) {
      assert.equal(await command('retex.engine', mode), mode)
      const result = await command('retex.build')
      const t = api.targets.get(root2)
      assert(result.ok, JSON.stringify(result))
      assert.equal(result.mode, mode)
      assert.equal(result.engine, mode === 'native-latexmk' ? 'pdflatex' : mode.slice(7))
      assert.equal(result.pages, 1)
      assert(t.work.endsWith('work-' + mode))
      assert(t.symbols.places.some((p) => p.name === 'sec:hi'))
      assert(fs.existsSync(path.join(t.dir, 'custom.synctex.gz')))
      const log = fs.readFileSync(t.log, 'utf8')
      assert(log.startsWith('latexmk -norc ') && !log.includes('--compat='))
      assert((await command('retex.build')).ok, 'warm native build')
      record('PASS native', mode, result.engine, result.pages)
    }
    await command('retex.engine', 'native-pdflatex')
    const lastOK = api.targets.get(root2).pdf
    const previous = fs.readFileSync(lastOK)
    await edit.edit((e) => e.insert(new v.Position(2, 0), '\\ThisIsNotACommand\n'))
    const broken = await command('retex.build')
    assert(!broken.ok && previous.equals(fs.readFileSync(lastOK)))
    await waitFor(() =>
      v.languages
        .getDiagnostics(uri2)
        .some((d) => d.severity === v.DiagnosticSeverity.Error && d.range.start.line === 2),
    )
    await edit.edit((e) => e.delete(new v.Range(2, 0, 3, 0)))
    assert((await command('retex.build')).ok)
    assert((await command('retex.check')).ok)
    record('PASS native failure diagnostics, preservation, recovery, isolated check')
    await v.workspace
      .getConfiguration('retex', uri2)
      .update('engine', undefined, v.ConfigurationTarget.Workspace)
    await set('readLatexmkrc', undefined)
    for (const engine of ['pdflatex', 'lualatex', 'auto']) {
      await set('engine', engine)
      const result = await command('retex.build')
      record(engine, result)
      assert(result.ok && result.pdf.endsWith('/my outputs/custom/custom.pdf'))
      assert(api.targets.get(root2).symbols.places.some((p) => p.name === 'sec:hi'))
      if (engine !== 'auto') assert.equal(result.engine, engine)
    }
    assert((await command('retex.check')).ok)
    assert((await command('retex.profile')).profile.total_us > 0)
    const docx = await command('retex.export', 'docx')
    assert(docx.ok && fs.existsSync(docx.exported))
    record('PASS engines, custom path, job name, profile, draft, DOCX')
    await set('autoBuild', true)
    assert.equal(config.get('buildDelay'), 100)
    const watch = await command('retex.watch')
    assert(watch.ok)
    const t = api.targets.get(root2),
      count = t.buildCount
    assert((await command('retex.watch')).ok)
    assert.equal(t.buildCount, count)
    assert.match(api.buildBar.text, /Watching/)
    await edit.edit((b) => b.insert(new v.Position(2, 0), 'Updated.\n'))
    await edit.document.save()
    await waitFor(() => t.buildCount > count)
    await pause(450)
    assert.equal(t.buildCount, count + 1)
    record('PASS watch, single rebuild', watch.seconds, t.lastResult.seconds)
    await command('retex.cancel')
    await command('workbench.action.closeActiveEditor')
    for (const key of [
      'engine',
      'outputDirectory',
      'jobName',
      'previewAfterBuild',
      'buildDelay',
      'autoBuild',
    ])
      await set(key, undefined)
    await set('previewAfterBuild', false)
    const paper = path.join(tmp2, 'paper', 'main.tex'),
      supp = path.join(tmp2, 'supp', 'supp.tex')
    for (const file of [paper, supp]) fs.mkdirSync(path.dirname(file))
    fs.writeFileSync(
      paper,
      '\\documentclass{article}\n\\usepackage{xr}\n\\externaldocument[S-]{../supp/supp}\n\\begin{document}\n\\section{Paper}\\label{a}See \\ref{S-b}.\\end{document}',
    )
    fs.writeFileSync(
      supp,
      '\\documentclass{article}\n\\usepackage{xr-hyper}\\usepackage{hyperref}\n\\externaldocument[P-]{../paper/main}\n\\begin{document}\n\\setcounter{section}{6}\\section{Supplement}\\label{b}See \\ref{P-a}.\\end{document}',
    )
    await v.window.showTextDocument(v.Uri.file(paper))
    const initial = await command('retex.build')
    assert(initial.ok && initial.warnings === 0, JSON.stringify(initial))
    const extract = (pdf) =>
      require('node:child_process').execFileSync('/opt/homebrew/bin/pdftotext', [pdf, '-'], {
        encoding: 'utf8',
      })
    const paperTarget = api.targets.get(paper)
    const paperDoc = v.window.activeTextEditor.document
    const xrPos = paperDoc.positionAt(paperDoc.getText().indexOf('S-b') + 1)
    const crossLinks = await command('vscode.executeDefinitionProvider', paperDoc.uri, xrPos)
    assert(
      crossLinks.some((l) => l.uri.fsPath === supp),
      'F12 for S-b',
    )
    record('PASS cross-document label definition')
    assert.match(extract(initial.pdf), /See 7\./)
    assert.match(extract(path.join(tmp2, 'supp/build/retex/supp/supp.pdf')), /See 1\./)
    await set('engine', 'native-pdflatex')
    const xrNative = await command('retex.build')
    assert(xrNative.ok && xrNative.engine === 'pdflatex', JSON.stringify(xrNative))
    assert.match(extract(xrNative.pdf), /See 7\./)
    assert.match(extract(path.join(tmp2, 'supp/build/retex/supp/supp.pdf')), /See 1\./)
    record('PASS native mutual xr')
    await set('engine', undefined)
    const se = await v.window.showTextDocument(v.Uri.file(supp))
    const line = se.document.lineAt(4)
    await se.edit((b) => b.replace(line.range, line.text.replace('{6}', '{8}')))
    await se.document.save()
    await waitFor(() => paperTarget.buildCount === 3)
    assert.match(extract(initial.pdf), /See 9\./)
    assert(!fs.existsSync(path.join(tmp2, 'supp', 'supp.aux')))
    record('PASS xr and xr-hyper mutual references, save 7 -> 9, no aux in source')
    await command('workbench.action.closeActiveEditor')
    await set('previewAfterBuild', undefined)
    fs.rmSync(tmp2, { recursive: true, force: true })
    if (fs.existsSync(path.join(folder, 'main.tex'))) {
      await v.window.showTextDocument(v.Uri.file(path.join(folder, 'main.tex')), {
        viewColumn: v.ViewColumn.One,
      })
      const result = await command('retex.exportDefault')
      record('HTML', result)
      assert(result.ok && fs.readFileSync(result.exported, 'utf8').includes('WorkshopDemo'))
      assert.equal(result.missing, 0)
      assert(fs.readFileSync(result.reader, 'utf8').includes('WorkshopDemo'))
      record('PASS paper HTML, reader anchors')
      const failures = []
      for (const dir of ['', 'article']) {
        try {
          const root = path.join(folder, dir, 'main.tex')
          const uri = v.Uri.file(path.join(folder, dir, 'sections', 'intro.tex'))
          const editor = await v.window.showTextDocument(uri, { viewColumn: v.ViewColumn.One })
          record('BUILD', uri.fsPath, new Date())
          const result = await command('retex.build')
          record(result)
          assert.equal(result.ok, true)
          const target = api.targets.get(root)
          assert.equal(target.pdf, result.pdf)
          const citations = target.symbols.bibliography
          record('bibliography', citations.length, 'labels', target.symbols.labels.length)
          assert(citations.some((entry) => entry.key === 'demo2025'))
          const text = editor.document.getText()
          const hit = [...text.matchAll(/demo2025/g)].find(
            (m) => !text.slice(text.lastIndexOf('\n', m.index) + 1, m.index).includes('%'),
          )
          const pos = editor.document.positionAt(hit.index + 3)
          record('source line', pos.line + 1)
          const links = await command('vscode.executeDefinitionProvider', uri, pos)
          record(
            'definitions',
            links.map((l) => l.uri?.fsPath),
          )
          assert(links.some((l) => l.uri?.fsPath === path.join(folder, dir, 'refs.bib')))
          const completions = await command('vscode.executeCompletionItemProvider', uri, pos)
          assert(completions.items.some((i) => i.label === 'demo2025'))
          const view = api.views.get(root)
          await waitFor(() => view?.pageCount === result.pages)
          record('PDF.js', view.pageCount, new Date())
          editor.selection = new v.Selection(pos, pos)
          const at = await command('retex.sync')
          record('forward', at)
          assert(at.page > 1)
          await waitFor(() => view.lastPage === at.page)
          const back = await sync(target, at)
          record('reverse', back)
          assert.equal(back.file, uri.fsPath)
          assert.equal(back.line, pos.line + 1)
          record('PASS', dir || 'zh')
        } catch (e) {
          record(String(e.stack))
          failures.push(e)
        }
      }
      assert.equal(failures.length, 0)
      const sample = path.join(folder, 'build', 'lshort', 'retex', 'lshort-zh-cn.tex')
      if (fs.existsSync(sample)) {
        await v.window.showTextDocument(v.Uri.file(sample), { viewColumn: v.ViewColumn.One })
        // Exercise an approved configuration only in this static fixture, via
        // the production planner and the same authorization callback as the UI.
        const { layout, compile } = require('../src/core')
        const { settings } = require('../src/config')
        const opts = settings(v.workspace.getConfiguration('retex', v.Uri.file(sample)), sample, folder)
        opts.engine = 'native-latexmk'
        const item = layout(sample, opts)
        const plan = require('../src/external').project(item, opts, () => opts)
        await require('../src/rc').authorize(
          plan,
          { get: () => [] },
          true,
          async (f) => {
            assert.equal(
              fs.readFileSync(f, 'utf8'),
              '$pdf_mode = 5;\\n$makeindex = "makeindex -s lshort-zh-cn.ist %O -o %D %S";\\n',
            )
            return 'once'
          },
          record,
        )
        const original = await compile(item, opts, new AbortController().signal, () => {})
        assert(
          original.ok && original.result.pages === 139 && original.result.engine === 'xelatex',
          original.message,
        )
        assert(
          fs
            .readFileSync(path.join(item.work, 'lshort-zh-cn.ilg'), 'utf8')
            .includes('595 entries accepted, 0 rejected'),
        )
        record('PASS native approved fixture XeLaTeX + MakeIndex')
        const result = await command('retex.build')
        record('lshort-zh-cn', result)
        assert(result.ok)
        const target = api.targets.get(sample)
        const index = fs.readFileSync(path.join(target.work, target.stem + '.ilg'), 'utf8')
        assert(index.includes('lshort-zh-cn.ist') && index.includes('595 entries accepted, 0 rejected'))
        const view = api.views.get(sample)
        await waitFor(() => view?.pageCount === result.pages)
        record('PASS lshort-zh-cn, index style, PDF.js', view.pageCount)
      }
    }
    // Exercise actual save events and a deliberately broken document, never the paper.
    const tmp = fs.mkdtempSync(path.join(folder, 'build', 'auto test '))
    const root = path.join(tmp, 'main.tex')
    fs.writeFileSync(root, '\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n')
    const uri = v.Uri.file(root)
    const editor = await v.window.showTextDocument(uri, { viewColumn: v.ViewColumn.One })
    async function save(text) {
      await editor.edit((e) => e.replace(editor.document.lineAt(2).range, text))
      assert(await editor.document.save())
    }
    await save('Hello ReTeX')
    await waitFor(() => api.targets.get(root)?.symbols)
    await command('retex.preview')
    const live = api.views.get(root)
    await waitFor(() => live?.pageCount === 1)
    const file = api.targets.get(root).pdf
    const good = fs.readFileSync(file)
    await save('\\BadReTeXTestCommand')
    const errors = () =>
      v.languages.getDiagnostics(uri).filter((d) => d.severity === v.DiagnosticSeverity.Error)
    await waitFor(() => errors().length > 0)
    assert.equal(errors()[0].range.start.line, 2)
    assert(good.equals(fs.readFileSync(file)))
    const renders = live.renders
    await save('Recovered\\newpage Second page')
    await waitFor(() => live.pageCount === 2 && live.renders > renders)
    await waitFor(() => !errors().length && !good.equals(fs.readFileSync(file)))
    record('PASS auto-build, diagnostics, preservation of good PDF and recovery')
    live.panel.dispose()
    await command('workbench.action.closeActiveEditor')
    fs.rmSync(tmp, { recursive: true, force: true })
  } catch (e) {
    record(String(e.stack))
    throw Error(require('../src/safety').redact(e.message, folder))
  }
}
