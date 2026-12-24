// Start an isolated, normal VS Code window without modifying the user's profile.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const file = path.resolve(process.argv[2] || 'examples/cross-reference/paper.tex')
if (path.extname(file) !== '.tex' || !fs.statSync(file).isFile()) throw Error('Expected a .tex file')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'retex-demo-'))
const cli = '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'
const args = [
  '--user-data-dir=' + path.join(profile, 'data'),
  '--extensions-dir=' + path.join(profile, 'extensions'),
]
const settings = path.join(profile, 'data', 'User')
fs.mkdirSync(settings, { recursive: true })
fs.writeFileSync(
  path.join(settings, 'settings.json'),
  JSON.stringify({
    'retex.executable': process.env.RETEX_BIN || undefined,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoUpdate': 'off',
    'workbench.startupEditor': 'none',
    'retex.restorePreview': true,
    'workbench.tips.enabled': false,
    'editor.wordWrap': 'on',
    'window.title': 'ReTeX Workshop · Isolated Window — ${activeEditorShort}',
  }),
)
const env = require('../src/config').env()
const run = (...params) => execFileSync(cli, [...args, ...params], { env, stdio: 'inherit' })
run('--install-extension', path.resolve('retex-workshop.vsix'))
run('--new-window', '--skip-welcome', '--skip-release-notes', path.dirname(file), file)
