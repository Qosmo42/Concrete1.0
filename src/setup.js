'use strict'
const path = require('node:path')
const { env } = require('./config')
const { nativeEnv, isNative } = require('./native')
const runtime = require('./runtime')

function setup(register, getOptions, output, v = require('vscode')) {
  const { probe } = runtime
  const options = () => {
    const uri = v.window.activeTextEditor?.document.uri
    const folder = (uri && v.workspace.getWorkspaceFolder(uri)) || v.workspace.workspaceFolders?.[0]
    return getOptions({
      root: path.join(folder?.uri.fsPath || require('node:os').homedir(), 'main.tex'),
    })
  }
  const run = (id) => v.commands.executeCommand('retex.' + id)
  const select = 'Select Executable',
    guide = 'Installation Guide',
    inspect = 'Check Installation'
  async function retryBlocked(check) {
    const privacy = 'Open Privacy & Security',
      help = 'Apple Guide',
      retry = 'Retry'
    const actions = v.env.remoteName ? [help, retry] : [privacy, help, retry]
    const instructions =
      'If macOS cannot verify the developer, confirm the download is genuine before choosing Open Anyway in System Settings → Privacy & Security. Never override a malware warning.'
    let message = 'ReTeX · ' + check.error + ' ' + instructions
    for (;;) {
      const choice = await v.window.showWarningMessage(message, ...actions)
      if (!choice || choice === retry) return choice === retry
      const url =
        choice === privacy
          ? 'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension'
          : 'https://support.apple.com/en-us/102445'
      let opened = false
      try {
        opened = await v.env.openExternal(v.Uri.parse(url))
      } catch {
        // The settings URL may be unavailable on older macOS versions.
      }
      message =
        (opened ? 'Retry ReTeX after reviewing the warning. ' : 'Could not open ' + choice + '. ') +
        instructions
    }
  }
  async function notify(check, actions) {
    if (check.quarantined) {
      if (await retryBlocked(check)) return run('doctor')
      return
    }
    const name = check.tool === 'retex' ? 'ReTeX' : check.tool
    const a = await v.window.showWarningMessage(name + ' unavailable · ' + check.error, ...actions)
    if (a) return run({ [guide]: 'installGuide', [select]: 'selectExecutable', [inspect]: 'doctor' }[a])
  }
  const logError = (e) => output.appendLine(e.message)
  register('doctor', async () => {
    const o = options(),
      base = env()
    const native = nativeEnv({}, o, base)
    const checks = await Promise.all([
      probe('retex', o.executable, { ...base, PATH: env(o).PATH }),
      probe('latexmk', o['native.latexmkPath'], native),
      ...['pdflatex', 'xelatex', 'lualatex', 'kpsewhich'].map((x) => probe(x, x, native)),
      probe('synctex', o.synctexExecutable || 'synctex', base),
      probe('latexindent', o['format.executable'], base),
    ])
    const rt = checks[0]
    rt.source = o.executable === 'retex' ? 'PATH' : 'Custom path'
    output.appendLine('\nEngine · ' + o.engine + '   ReTeX location · ' + rt.source)
    for (const c of checks) {
      output.appendLine((c.ok ? '✓ ' : '✗ ') + c.tool + ' · ' + (c.version || c.error) + '\n  ' + c.path)
      if (c.texlive) output.appendLine('  ' + c.texlive)
    }
    output.show(true)
    if (!rt.ok) notify(rt, [guide, select]).catch(logError)
    else if (checks.some((c) => !c.ok))
      output.appendLine(
        'Missing tools only affect the features that use them. Native builds require latexmk and the selected engine. Formatting requires latexindent.',
      )
    return checks
  })
  register('selectExecutable', async () => {
    const browse = 'Browse and Verify Executable…'
    const choice = await v.window.showQuickPick([browse, 'Restore Automatic Detection'], {
      placeHolder: 'Set retex.executable in User Settings',
    })
    if (!choice) return
    let file
    if (choice === browse) {
      const files = await v.window.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        openLabel: 'Verify and Use',
      })
      if (!files?.length) return
      file = files[0].fsPath
      for (;;) {
        const check = await probe('retex', file, env())
        if (check.ok) break
        if (!check.quarantined) throw Error('Cannot use this executable · ' + check.error)
        if (!(await retryBlocked(check))) return
      }
    }
    await v.workspace.getConfiguration('retex').update('executable', file, v.ConfigurationTarget.Global)
    return run('doctor')
  })
  register('installGuide', async () => {
    const manual = 'ReTeX Installation Guide'
    const texlive = 'TeX Live Installation Guide'
    const settings = 'Configure Tool Paths'
    const choice = await v.window.showInformationMessage(
      'Set Up LaTeX Tools',
      {
        modal: true,
        detail: [
          'ReTeX · Download and extract the official build for your platform. Use Select Executable or add its folder to PATH. Check it with retex --version.',
          ...(process.platform === 'darwin'
            ? [
                'If macOS cannot verify the developer, check Privacy & Security in System Settings. Only allow a verified download. Never override a malware warning.',
              ]
            : []),
          'Native engines · Install TeX Live with latexmk and your preferred engine. On macOS, you can use MacTeX. Check it with latexmk -v.',
          'Run ReTeX: Check Installation when ready. This extension only uses tools you install.',
        ].join('\n\n'),
      },
      manual,
      texlive,
      settings,
    )
    if (choice === settings) return run('settings')
    if (choice === manual || choice === texlive)
      return v.env.openExternal(
        v.Uri.parse(
          choice === manual
            ? 'https://severin-lemaignan.gitlab.io/retex/retex-manual-3.html#section.2'
            : 'https://tug.org/texlive/',
        ),
      )
  })
  async function startup() {
    if (!v.workspace.workspaceFolders?.length) return
    const o = options()
    const native = isNative(o.engine)
    const check = native
      ? await probe('latexmk', o['native.latexmkPath'], nativeEnv({}, o, env()))
      : await probe('retex', o.executable, { ...env(), PATH: env(o).PATH })
    if (!check.ok) return notify(check, native ? [guide, inspect] : [guide, select, inspect])
  }
  startup().catch(logError)
}
module.exports = { setup }
