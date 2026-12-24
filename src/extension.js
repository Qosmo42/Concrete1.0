'use strict'
const v = require('vscode')
const fs = require('node:fs')
const path = require('node:path')
const { inside, findRoot, layout, compile, sync } = require('./core')
const { isNative } = require('./native')
const { authorize } = require('./rc')
const { requireFile, requireOutput, redact, createRedactor } = require('./safety')
const { settings } = require('./config')
const { createPreview } = require('./preview')
const { installLanguage, location, publish } = require('./language')
const { installFormatting } = require('./format-provider')
const { project, compileProject } = require('./external')
const { htmlOptions } = require('./html-options')
const { installControls } = require('./controls')
const { installTools } = require('./tools')

function countLabel(value, unit, plural = unit + 's') {
  return value + ' ' + (value === 1 ? unit : plural)
}

function activate(context) {
  const channel = v.window.createOutputChannel('ReTeX Workshop')
  const clean = (value) =>
    redact(
      value,
      v.workspace.workspaceFolders?.map((f) => f.uri.fsPath),
    )
  const output = {
    appendLine(value) {
      channel.appendLine(clean(value))
    },
    show(preserve) {
      channel.show(preserve)
    },
    dispose() {
      channel.dispose()
    },
  }
  const bar = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 30)
  const targets = new Map(),
    views = new Map(),
    timers = new Map(),
    roots = new Map(),
    saving = new Set()
  let active,
    watcher,
    stopGeneration = 0,
    last,
    queue = Promise.resolve(),
    disposed = false
  const flag = (key, state) => v.commands.executeCommand('setContext', 'retex.' + key, state)
  function status(text, tooltip) {
    bar.text = text
    bar.tooltip = clean(tooltip)
    bar.command = active || watcher ? 'retex.cancel' : 'retex.build'
    if (
      active ||
      watcher ||
      ['latex', 'tex', 'bibtex'].includes(v.window.activeTextEditor?.document.languageId)
    )
      bar.show()
    else bar.hide()
  }
  function idle() {
    status(
      watcher ? '$(eye) ReTeX · Watching' : '$(play) ReTeX',
      watcher ? 'Stop watching' : 'Build Current Document',
    )
  }
  idle()
  function clearTimers() {
    stopGeneration++
    for (const t of targets.values()) t.pending = undefined
    for (const t of timers.values()) clearTimeout(t)
    timers.clear()
  }
  context.subscriptions.push(
    output,
    bar,
    {
      dispose() {
        disposed = true
        active?.abort()
        watcher?.control.abort()
        clearTimers()
        for (const view of views.values()) view.panel.dispose()
      },
    },
    v.window.onDidChangeActiveTextEditor(() => status(bar.text, bar.tooltip)),
  )
  function getOptions(target) {
    const uri = v.Uri.file(target.root)
    const folder = v.workspace.getWorkspaceFolder(uri)
    return settings(
      v.workspace.getConfiguration('retex', uri),
      target.root,
      folder?.uri.fsPath || path.dirname(target.root),
    )
  }
  function targetFor(uri) {
    if (!uri?.fsPath) uri = v.window.activeTextEditor?.document.uri
    if (!uri && last) uri = v.Uri.file(last.root)
    const folder = uri && v.workspace.getWorkspaceFolder(uri)
    if (!folder || uri.scheme !== 'file') throw Error('Open a LaTeX document in a trusted workspace.')
    requireFile(folder.uri.fsPath, uri.fsPath)
    let root = roots.get(uri.fsPath)
    if (!root) {
      const fixed = v.workspace.getConfiguration('retex', uri).get('rootFile')
      root = fixed ? path.resolve(folder.uri.fsPath, fixed) : findRoot(uri.fsPath, folder.uri.fsPath)
      if (!inside(folder.uri.fsPath, root) || !fs.existsSync(root) || !/\.(tex|ltx)$/i.test(root))
        throw Error('The root document must be an existing TeX file in the workspace.')
      roots.set(uri.fsPath, root)
    }
    requireFile(folder.uri.fsPath, root)
    if (!targets.has(root)) {
      const o = getOptions({ root })
      const target = layout(root, o)
      target.collection = v.languages.createDiagnosticCollection('retex:' + root)
      context.subscriptions.push(target.collection)
      if (o.symbols)
        try {
          target.symbols = JSON.parse(
            fs.readFileSync(
              requireOutput(folder.uri.fsPath, path.join(target.dir, 'symbols.json')),
              'utf8',
            ),
          )
        } catch {}
      targets.set(root, target)
    }
    requireOutput(folder.uri.fsPath, targets.get(root).pdf)
    return targets.get(root)
  }
  installLanguage(context, (uri) => {
    try {
      return targets.get(roots.get(uri.fsPath)) || targetFor(uri)
    } catch {
      return undefined
    }
  })
  async function preview(target, at) {
    if (!fs.existsSync(target.pdf)) {
      const built = await enqueue(target, false)
      if (!built?.ok) return
    }
    let view = views.get(target.root)
    if (!view) {
      view = createPreview(context, target, output, () => views.delete(target.root))
      views.set(target.root, view)
    } else view.panel.reveal(view.panel.viewColumn, true)
    await view.update(at)
    return target.pdf
  }
  function fail(e) {
    output.appendLine(String(e))
    v.window.showErrorMessage('ReTeX · ' + clean(e.message), 'Show Output').then((a) => {
      if (a) output.show(true)
    })
  }
  async function stopWatch() {
    const current = watcher
    if (!current) return
    current.control.abort()
    await current.done
  }
  async function complete(t, o, b, manual, watch = false) {
    if (disposed) return
    const label = watch ? '$(eye) ReTeX · Watching · ' : 'ReTeX · '
    if (!b.exported && !b.profile) publish(t.collection, b, o)
    if (!b.ok) {
      status('$(error) ' + label + 'Build failed', b.message)
      if (manual) fail(Error(b.message))
      return { ok: false, message: b.message }
    }
    const r = b.result
    const summary = [
      r.engine || o.engine,
      r.pages ? countLabel(r.pages, 'page') : '',
      r.seconds + ' s',
      countLabel(r.passes, 'pass', 'passes'),
      countLabel(r.warnings, 'warning'),
    ]
      .filter(Boolean)
      .join(' · ')
    output.appendLine('✓ ' + summary + '\n' + b.log)
    if (b.profile) {
      output.appendLine(
        b.profile.phases.map((p) => p.name + ' · ' + (p.us / 1000).toFixed(1) + ' ms').join('\n'),
      )
      output.show(true)
    }
    if (b.exported) {
      output.appendLine(b.exported)
      v.window.showInformationMessage('Exported ' + clean(b.exported), 'Reveal File').then((a) => {
        if (a) v.commands.executeCommand('revealFileInOS', v.Uri.file(b.exported))
      })
    }
    if (b.draft || b.exported || b.profile) {
      status(
        '$(check) ReTeX · ' +
          (b.exported ? 'Export complete' : b.profile ? 'Profiling complete' : 'Check passed'),
        summary,
      )
      return {
        ...r,
        status: 'ok',
        ok: true,
        exported: b.exported,
        reader: b.reader,
        missing: b.missing,
        profile: b.profile,
      }
    }
    t.symbols = b.symbols
    t.lastResult = r
    t.buildCount = (t.buildCount || 0) + 1
    status(
      (watch ? '' : '$(check) ') + label + countLabel(r.pages, 'page') + ' · ' + r.seconds + ' s',
      summary + (watch ? '\nWatching ' + v.workspace.asRelativePath(t.root) + ' · Click to stop' : ''),
    )
    output.appendLine(t.pdf)
    if (manual && o.previewAfterBuild) await preview(t)
    else await views.get(t.root)?.update()
    return { ok: true, pdf: t.pdf, ...r }
  }
  function monitor(t, o, control, events) {
    let first = true,
      settled = false
    let resolve, reject
    const ready = new Promise((yes, no) => {
      resolve = yes
      reject = no
    })
    const current = { root: t.root, control, ready }
    watcher = current
    flag('watching', true)
    status('$(eye) ReTeX · Starting Watch', 'Click to stop watching')
    current.done = compile(t, o, control.signal, events, {
      watch: true,
      onCycle: (b) => {
        const initial = first
        first = false
        if (control.signal.aborted || watcher !== current) return
        complete(t, o, b, initial, true)
          .then((r) => {
            current.result = r
            if (initial) {
              settled = true
              resolve(r)
            }
          })
          .catch((e) => {
            if (initial) reject(e)
            else fail(e)
          })
      },
    })
      .catch((e) => {
        if (control.signal.aborted) resolve({ ok: false, cancelled: true })
        else if (!settled) reject(e)
        else fail(e)
      })
      .finally(() => {
        if (watcher === current) {
          watcher = undefined
          flag('watching', false)
          if (!disposed && !active) idle()
        }
      })
    return ready
  }
  async function build(target, manual, mode = {}) {
    if (disposed) return
    if (mode.signal?.aborted) return { ok: false, cancelled: true }
    let o = getOptions(target)
    if (mode.format === 'html') o = htmlOptions(o, mode.htmlArgs)
    if (mode.format || mode.task === 'profile') {
      if (o.engine !== 'auto') output.appendLine('Exports and profiling use ReTeX Auto.')
      o.engine = 'auto'
    }
    if (mode.watch && o.engine !== 'auto') throw Error('Select ReTeX Auto to use Watch.')
    const same = watcher?.root === target.root && !watcher.control.signal.aborted
    // A queued save or a second Watch request must not restart the same process.
    if (same && (mode.watch || (!manual && !mode.task && !mode.format)))
      return watcher.result || watcher.ready
    const watch =
      mode.watch ||
      (!mode.signal &&
        !mode.task &&
        !mode.format &&
        manual &&
        (same || o.watchOnBuild) &&
        o.engine === 'auto')
    const generation = stopGeneration
    if (watch || (!mode.task && !mode.format && same)) await stopWatch()
    if (disposed || generation !== stopGeneration) return { ok: false, cancelled: true }
    const title = v.workspace.asRelativePath(target.root)
    last = target
    const control = (active = new AbortController())
    const abort = () => control.abort()
    mode.signal?.addEventListener('abort', abort, { once: true })
    if (mode.signal?.aborted) abort()
    flag('busy', true)
    status('$(sync~spin) ReTeX · ' + title, 'Click to stop the build')
    output.appendLine('\n▶ ' + title)
    let lastProgress = 0
    const cleanEvent = createRedactor(o.workspaceFolder, o)
    function events(event) {
      if (disposed) return
      if (
        event.type === 'progress' &&
        Date.now() - lastProgress > 100 &&
        (!active || active === control)
      ) {
        lastProgress = Date.now()
        status(
          '$(sync~spin) ReTeX · Pass ' + event.pass + ' · ' + countLabel(event.pages, 'page'),
          title + ' · Click to stop',
        )
      }
      if (event.type === 'log') output.appendLine(event.message)
      if (event.type === 'diagnostic' && (event.severity === 'error' || o.verbose))
        output.appendLine([event.file, event.line, event.message].join(': '))
      if (o.verbose && event.type === 'pass') output.appendLine(cleanEvent(JSON.stringify(event)))
    }
    try {
      const plan = project(
        mode.format || mode.task === 'profile' ? layout(target.root, o) : target,
        o,
        getOptions,
      )
      if (isNative(o.engine))
        await authorize(
          plan,
          context.workspaceState,
          manual,
          async (file) => {
            const once = 'Allow Once',
              always = 'Trust This Version',
              skip = 'Skip Configuration'
            const answer = await v.window.showWarningMessage(
              'Allow latexmk to run this project configuration?',
              {
                modal: true,
                detail:
                  v.workspace.asRelativePath(file) +
                  '\nThis file can run Perl code even when shell escape is disabled. Trust applies only to this version of the file in this workspace.',
              },
              skip,
              once,
              always,
            )
            return answer === always
              ? 'always'
              : answer === once
                ? 'once'
                : answer === skip
                  ? 'skip'
                  : 'cancel'
          },
          (line) => output.appendLine(line),
        )
      control.signal.throwIfAborted()
      const cross = plan.order.length > 1
      target.externalFiles = cross ? plan.files : undefined
      if (watch && !cross) return await monitor(target, o, control, events)
      if (cross && watcher && plan.files.has(watcher.root)) await stopWatch()
      if (watch && cross) {
        output.appendLine(
          'Cross-document builds use VS Code save events to rebuild dependencies instead of single-document watch mode.',
        )
        if (!o.autoBuild)
          v.window.showInformationMessage(
            'Building linked documents. Enable retex.autoBuild to rebuild on save.',
          )
      }
      const b = cross
        ? await compileProject(plan, control.signal, events, mode)
        : await compile(target, o, control.signal, events, mode)
      if (cross && b.ok) {
        for (const n of plan.order) {
          if (n === plan.main || !n.built) continue
          const existing = targets.get(n.target.root)
          if (existing) {
            existing.symbols = n.built.symbols
            existing.lastResult = n.built.result
            publish(existing.collection, n.built, n.options)
            await views.get(existing.root)?.update()
          }
        }
      }
      return await complete(target, o, b, manual)
    } catch (e) {
      if (control.signal.aborted) {
        if (!disposed) idle()
        return { ok: false, cancelled: true }
      }
      status('$(error) ReTeX', e.message)
      if (e.code === 'ENOENT' && e.syscall?.startsWith('spawn'))
        throw Error('Could not find ' + e.path + '. Run ReTeX: Check Installation.')
      throw e
    } finally {
      mode.signal?.removeEventListener('abort', abort)
      active = undefined
      if (!disposed) {
        bar.command = watcher ? 'retex.cancel' : 'retex.build'
        flag('busy', false)
      }
    }
  }
  function enqueue(target, manual, mode) {
    const regular = !mode
    const generation = stopGeneration
    if (regular || mode.watch || mode.signal) {
      clearTimeout(timers.get(target.root))
      timers.delete(target.root)
    }
    if (regular && target.pending) {
      target.pending.manual ||= manual
      return target.pending.job
    }
    const pending = { manual }
    if (regular) target.pending = pending
    const job = (pending.job = queue.then(() => {
      if (target.pending === pending) target.pending = undefined
      if (generation !== stopGeneration || disposed) return { cancelled: true, ok: false }
      return build(targetFor(v.Uri.file(target.root)), pending.manual, mode)
    }))
    queue = job.catch(() => {})
    return job
  }
  function register(id, fn) {
    context.subscriptions.push(
      v.commands.registerCommand('retex.' + id, async (...args) => {
        try {
          return await fn(...args)
        } catch (e) {
          fail(e)
          return { ok: false, message: clean(e.message) }
        }
      }),
    )
  }
  async function run(uri, mode) {
    const doc = v.window.activeTextEditor?.document
    if (
      doc?.isDirty &&
      (!uri || uri.fsPath === doc.uri.fsPath) &&
      /\.(tex|ltx|bib|sty|cls)$/i.test(doc.fileName)
    ) {
      saving.add(doc.fileName)
      try {
        if (!(await doc.save())) throw Error('Could not save the active document.')
      } finally {
        saving.delete(doc.fileName)
      }
    }
    return enqueue(targetFor(uri), true, mode)
  }
  require('./setup').setup(register, getOptions, output)
  const engineBar = installControls(context, register, run)
  installFormatting(context, register, output)
  installTools({ extensionId: context.extension.id, register, getOptions, targetFor, output, run })
  register('revokeTrust', async () => {
    active?.abort()
    await context.workspaceState.update('approvedRc', undefined)
    v.window.showInformationMessage('Revoked latexmkrc trust for this workspace.')
  })
  register('build', (uri) => run(uri))
  register('watch', (uri) => run(uri, { watch: true }))
  register('cancel', async () => {
    clearTimers()
    active?.abort()
    await stopWatch()
  })
  register('preview', (uri) => preview(targetFor(uri)))
  register('log', () => output.show(true))
  register('reveal', async (uri) => {
    const target = targetFor(uri)
    if (!fs.existsSync(target.pdf) && !(await enqueue(target, false))?.ok) return
    return v.commands.executeCommand('revealFileInOS', v.Uri.file(target.pdf))
  })
  register('sync', async () => {
    const editor = v.window.activeTextEditor
    if (!editor) throw Error('Place the cursor in a source document first.')
    const target = targetFor(editor.document.uri)
    if (!fs.existsSync(target.pdf) && !(await enqueue(target, false))?.ok) return
    const at = await sync(target, {
      file: editor.document.fileName,
      line: editor.selection.active.line + 1,
    })
    await preview(target, at)
    return at
  })
  register('outline', async (uri) => {
    const target = targetFor(uri)
    if (!getOptions(target).symbols) throw Error('Enable retex.symbols in Settings.')
    if (!target.symbols?.places && !(await enqueue(target, false))?.ok) return
    const entries = target.symbols.places
      .filter((p) => p.kind === 'section')
      .map((p) => ({
        label: '  '.repeat(Math.max(0, p.level - 2)) + p.name,
        description: p.file,
        item: p,
      }))
    const picked = await v.window.showQuickPick(entries, { placeHolder: 'Go to Section' })
    if (!picked) return
    const loc = location(target, picked.item)
    if (loc) await v.window.showTextDocument(loc.uri, { selection: loc.range })
  })

  context.subscriptions.push(
    v.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('retex')) return
      const changed = Object.keys(require('./config').properties).some(
        (k) =>
          !k.startsWith('retex.format.') &&
          ![
            'retex.engineCycle',
            'retex.completions',
            'retex.mathPreview',
            'retex.watchOnBuild',
            'retex.buildDelay',
          ].includes(k) &&
          e.affectsConfiguration(k),
      )
      if (!changed) return
      active?.abort()
      clearTimers()
      roots.clear()
      stopWatch().catch(fail)
      for (const [root, t] of targets) {
        let next
        try {
          next = layout(root, getOptions(t))
        } catch (e) {
          t.collection.dispose()
          views.get(root)?.panel.dispose()
          targets.delete(root)
          output.appendLine(e.message)
          continue
        }
        if (t.pdf !== next.pdf) {
          views.get(root)?.panel.dispose()
          t.symbols = undefined
        }
        if (t.work !== next.work || !getOptions(t).symbols) t.symbols = undefined
        if (
          e.affectsConfiguration('retex.externalDocuments') ||
          e.affectsConfiguration('retex.rootFile')
        )
          t.externalFiles = undefined
        Object.assign(t, next)
      }
    }),
    v.workspace.onDidCreateFiles(() => roots.clear()),
    v.workspace.onDidRenameFiles(() => roots.clear()),
    v.workspace.onDidDeleteFiles(() => roots.clear()),
    v.workspace.onDidSaveTextDocument((doc) => {
      if (!/\.(tex|ltx|bib|sty|cls)$/i.test(doc.fileName)) return
      roots.clear()
      const cfg = v.workspace.getConfiguration('retex', doc.uri)
      if (saving.has(doc.fileName) || !cfg.get('autoBuild')) return
      let list = [...targets.values()].filter((t) => t.externalFiles?.has(doc.fileName))
      // Keep only the outer consumers. A mutual pair needs one joint build.
      const selected = []
      for (const t of list) {
        if (selected.some((other) => other.externalFiles.has(t.root))) continue
        for (let i = selected.length - 1; i >= 0; i--)
          if (t.externalFiles.has(selected[i].root)) selected.splice(i, 1)
        selected.push(t)
      }
      list = selected
      if (/\.bib$/i.test(doc.fileName))
        list = [...targets.values()].filter((t) =>
          t.symbols?.bibliography?.some((b) => path.resolve(t.cwd, b.file) === doc.fileName),
        )
      if (!list.length) {
        try {
          list = [targetFor(doc.uri)]
        } catch {
          return
        }
      }
      for (const target of list) {
        if (watcher?.root === target.root) continue
        clearTimeout(timers.get(target.root))
        timers.set(
          target.root,
          setTimeout(() => {
            timers.delete(target.root)
            if (!disposed && watcher?.root !== target.root) enqueue(target, false).catch(fail)
          }, cfg.get('buildDelay')),
        )
      }
    }),
  )
  // Only restore an existing preview on startup, never run TeX merely by opening a folder.
  const initial = v.window.activeTextEditor?.document.uri
  if (initial && v.workspace.getConfiguration('retex', initial).get('restorePreview')) {
    try {
      const target = targetFor(initial)
      if (fs.existsSync(target.pdf)) preview(target).catch(fail)
    } catch {
      /* The active editor may be unrelated to a LaTeX project. */
    }
  }
  return { views, targets, engineBar, buildBar: bar }
}
module.exports = { activate }
