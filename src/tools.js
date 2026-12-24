const v = require('vscode')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { env, formats } = require('./config')
const { prepare } = require('./core')
const { requireProgram } = require('./runtime')
const { createRedactor, redact } = require('./safety')
function installTools({ extensionId, register, getOptions, targetFor, output, run }) {
  require('./html-options').installHtml(v, register, run, getOptions, targetFor)
  register('settings', () =>
    v.commands.executeCommand('workbench.action.openSettings', '@ext:' + extensionId),
  )
  register('terminal', async () => {
    const target = targetFor()
    const options = getOptions(target)
    const input = await v.window.showInputBox({
      title: 'ReTeX · Custom Command',
      prompt:
        'Enter a JSON array of arguments. Press Enter to run without standard build options. This can overwrite files. Working directory: ' +
        redact(target.cwd, target.workspaceFolder),
      value: JSON.stringify(options.terminalArgs),
      validateInput(value) {
        try {
          const args = JSON.parse(value)
          if (Array.isArray(args) && args.every((a) => typeof a === 'string' && !a.includes('\0')))
            return
        } catch {}
        return 'Enter an array of strings, such as ["packages","list"].'
      },
    })
    if (!input) return
    return tool(JSON.parse(input), target, { custom: true })
  })
  register('inspect', () => {
    const t = targetFor(),
      o = getOptions(t)
    const { args, executable } = prepare(t, o, { watch: o.watchOnBuild && o.engine === 'auto' })
    const info = {
      root: t.root,
      mode: o.engine,
      executable,
      args: args.map(createRedactor(t.workspaceFolder, o)),
      pdf: t.pdf,
      log: t.log,
      formatter: o['format.executable'],
      environmentKeys: Object.keys(o.environment),
    }
    output.appendLine(JSON.stringify(info, null, 2))
    output.show(true)
    return info
  })
  register('exportDefault', () => run(undefined, { format: getOptions(targetFor())['export.format'] }))
  register('export', async (format) => {
    if (!formats.includes(format))
      format = await v.window.showQuickPick(formats, {
        placeHolder: 'Export with ReTeX and keep the current PDF preview',
      })
    if (format) return run(undefined, { format })
  })
  for (const task of ['check', 'profile']) register(task, () => run(undefined, { task }))
  async function tool(args, t, { formatter, custom } = {}) {
    const o = getOptions(t)
    const exe = formatter ? o['format.executable'] : o.executable
    const childEnv = formatter ? env() : env(o)
    const program = requireProgram(exe, childEnv)
    const clean = createRedactor(o.workspaceFolder, o, custom ? args : [])
    const title = custom ? 'Custom Command' : clean(args.join(' '))
    return v.window.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title: 'ReTeX · ' + title,
        cancellable: true,
      },
      async (_, token) => {
        const controller = new AbortController()
        const listener = token.onCancellationRequested(() => controller.abort())
        output.show(true)
        output.appendLine(custom ? title : clean([exe, ...args].join(' ')))
        try {
          const { stdout, stderr } = await promisify(execFile)(program, args, {
            cwd: t.cwd,
            env: childEnv,
            signal: controller.signal,
            timeout: o.timeoutMs,
            maxBuffer: 16 * 1024 * 1024,
          })
          output.appendLine(clean(stdout + stderr))
          return clean(stdout)
        } catch (e) {
          if (controller.signal.aborted) return
          output.appendLine(clean((e.stdout || '') + (e.stderr || '')))
          // execFile's error message includes the complete command line.
          throw Error('Tool execution failed (' + (e.code || e.signal || 'unknown') + '). See Output.')
        } finally {
          listener.dispose()
        }
      },
    )
  }
  register('explain', async () => {
    const editor = v.window.activeTextEditor
    if (!editor) return
    const r = editor.document.getWordRangeAtPosition(editor.selection.active, /\\[A-Za-z@_:]+/)
    const name = r
      ? editor.document.getText(r)
      : await v.window.showInputBox({ prompt: 'Enter a command name, such as \\section' })
    if (name) return tool(['explain', '\\' + name.replace(/^\\/, '')], targetFor())
  })
  register('tools', async () => {
    const formatterLabel = 'latexindent version and configuration paths'
    const entries = {
      'ReTeX version and TeX Live path': ['--version'],
      'ReTeX command-line help': ['--help'],
      [formatterLabel]: ['-vv'],
      'Prepare formats': ['prepare'],
      'List downloaded packages': ['packages', 'list'],
      'Find the package for a file': ['packages', 'which'],
      'List supported export formats': ['--list-formats'],
      'Check PDF/X-4': ['check', '--pdfx=x-4'],
      'Check PDF/X-1a': ['check', '--pdfx=x-1a'],
    }
    const item = await v.window.showQuickPick(Object.keys(entries), {
      placeHolder: 'Choose a tool to see its results in the ReTeX Workshop output channel',
    })
    if (!item) return
    let t
    try {
      t = targetFor()
    } catch (e) {
      if (entries[item][0] === 'check') throw e
      const cwd = v.workspace.workspaceFolders?.[0]?.uri.fsPath
      if (!cwd) throw Error('Open a workspace first.')
      t = { cwd, root: path.join(cwd, 'main.tex') }
    }
    const args = entries[item]
    if (args[1] === 'which') {
      const value = await v.window.showInputBox({ prompt: 'Enter a file name, such as tikz.sty' })
      if (!value) return
      if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value)) throw Error('Enter a valid file or package name.')
      args.push(value)
    }
    if (args[0] === 'check') args.push(t.pdf)
    return tool(args, t, { formatter: item === formatterLabel })
  })
}
module.exports = { installTools }
