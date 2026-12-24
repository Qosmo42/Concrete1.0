'use strict'
const v = require('vscode')
const path = require('node:path')
const { inside, redact } = require('./safety')
const { properties } = require('./config')

function installControls(context, register, run) {
  const bar = v.window.createStatusBarItem('retex.engine', v.StatusBarAlignment.Left, 31)
  bar.name = 'ReTeX · Build Engine'
  bar.command = 'retex.cycleEngine'
  const modes = properties['retex.engine'].enum
  const labels = {
    auto: 'ReTeX · Auto',
    lualatex: 'ReTeX · LuaLaTeX',
    pdflatex: 'ReTeX · pdfLaTeX',
    'native-latexmk': 'Native · latexmk',
    'native-pdflatex': 'Native · pdfLaTeX',
    'native-xelatex': 'Native · XeLaTeX',
    'native-lualatex': 'Native · LuaLaTeX',
  }
  function next(cfg) {
    if (!cfg) throw Error('Open a TeX file in a workspace first.')
    const saved = cfg.get('engineCycle')
    const custom = Array.isArray(saved) ? [...new Set(saved.filter((x) => modes.includes(x)))] : []
    const cycle = custom.length > 1 ? custom : modes
    return cycle[(cycle.indexOf(cfg.get('engine')) + 1) % cycle.length]
  }
  function current() {
    const uri = v.window.activeTextEditor?.document.uri
    if (
      uri?.scheme === 'file' &&
      /\.(tex|ltx|bib|sty|cls)$/i.test(uri.fsPath) &&
      v.workspace.getWorkspaceFolder(uri)
    )
      return v.workspace.getConfiguration('retex', uri)
  }
  function refresh() {
    const cfg = current()
    if (!cfg) return bar.hide()
    const mode = cfg.get('engine')
    bar.text = '$(arrow-swap) ' + labels[mode]
    bar.tooltip =
      'This folder uses ' +
      labels[mode] +
      '. Click to switch to ' +
      labels[next(cfg)] +
      '. Switching stops the current build and watch process.'
    bar.show()
  }
  async function select(cfg, mode) {
    if (!cfg) throw Error('Open a TeX file in a workspace first.')
    if (!modes.includes(mode)) throw Error('Unknown build mode: ' + mode)
    const scope =
      v.workspace.workspaceFolders.length > 1 || cfg.inspect('engine').workspaceFolderValue !== undefined
        ? v.ConfigurationTarget.WorkspaceFolder
        : v.ConfigurationTarget.Workspace
    await cfg.update('engine', mode, scope)
    refresh()
    return mode
  }
  register('cycleEngine', () => {
    const cfg = current()
    return select(cfg, next(cfg))
  })
  register('engine', async (id) => {
    const cfg =
      current() || v.workspace.getConfiguration('retex', v.workspace.workspaceFolders?.[0]?.uri)
    if (typeof id === 'string') return select(cfg, id)
    const m = await v.window.showQuickPick(
      modes.map((mode, i) => ({
        mode,
        label: labels[mode],
        description: mode === cfg.get('engine') ? 'Current' : '',
        detail: properties['retex.engine'].enumDescriptions[i],
      })),
      { placeHolder: 'Select a ReTeX or native TeX Live engine' },
    )
    if (m) return select(cfg, m.mode)
  })
  context.subscriptions.push(
    bar,
    v.window.onDidChangeActiveTextEditor(refresh),
    v.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('retex.engine') || e.affectsConfiguration('retex.engineCycle'))
        refresh()
    }),
    v.tasks.registerTaskProvider('retex', {
      provideTasks: () =>
        (v.workspace.workspaceFolders || []).map((folder) =>
          taskFor(folder, { type: 'retex', task: 'build' }, run),
        ),
      resolveTask(task) {
        if (task.definition.task !== 'build') return
        const folder = task.scope?.uri ? task.scope : v.workspace.workspaceFolders?.[0]
        if (folder) return taskFor(folder, task.definition, run)
      },
    }),
  )
  refresh()
  return bar
}

function taskFor(folder, def, run) {
  const execution = new v.CustomExecution(async () => {
    const write = new v.EventEmitter(),
      end = new v.EventEmitter()
    const control = new AbortController()
    return {
      onDidWrite: write.event,
      onDidClose: end.event,
      async open() {
        let code = 1
        try {
          const base = folder.uri.fsPath
          const uri = def.file
            ? v.Uri.file(path.resolve(base, def.file))
            : v.window.activeTextEditor?.document.uri
          if (!uri || !inside(base, uri.fsPath) || !/\.(tex|ltx|bib|sty|cls)$/i.test(uri.fsPath))
            throw Error('Open a TeX file in this workspace folder or set file in the task.')
          write.fire('ReTeX · ' + path.relative(base, uri.fsPath) + '\r\n')
          const r = await run(uri, { signal: control.signal })
          code = r?.ok ? 0 : r?.cancelled ? 130 : 1
          write.fire(redact(r?.pdf || r?.message || 'Build stopped', base) + '\r\n')
        } catch (e) {
          write.fire(redact(e.message, folder.uri.fsPath) + '\r\n')
        } finally {
          end.fire(code)
          end.dispose()
          write.dispose()
        }
      },
      close() {
        control.abort()
      },
    }
  })
  const task = new v.Task(def, folder, 'Build Current Document', 'ReTeX', execution, [])
  task.group = v.TaskGroup.Build
  task.presentationOptions = { reveal: v.TaskRevealKind.Silent, focus: false, clear: true }
  return task
}
module.exports = { installControls }
