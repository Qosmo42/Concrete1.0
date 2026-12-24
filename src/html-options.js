'use strict'
const presets = {
  inline: {
    label: 'Single page · Embedded assets',
    args: ['--html-assets=inline', '--html-split=none'],
  },
  files: { label: 'Single page · Separate assets', args: ['--html-assets=files', '--html-split=none'] },
  chapter: {
    label: 'Split by chapter · Separate assets',
    args: ['--html-assets=files', '--html-split=chapter'],
  },
  section: {
    label: 'Split by section · Separate assets',
    args: ['--html-assets=files', '--html-split=section'],
  },
}
function htmlOptions(options, args = options['export.htmlArgs'] || []) {
  if (!Array.isArray(args)) throw Error('Enter a JSON array of strings.')
  const o = { ...options }
  for (const arg of args) {
    if (typeof arg !== 'string') throw Error('Each argument must be a string.')
    const m = arg.match(/^--html-(assets|split|raster-above)=([a-zA-Z0-9]+)$/)
    if (m?.[1] === 'assets' && ['files', 'inline'].includes(m[2])) o['export.htmlAssets'] = m[2]
    else if (m?.[1] === 'split' && ['chapter', 'section', 'none'].includes(m[2]))
      o['export.htmlSplit'] = m[2]
    else if (m?.[1] === 'raster-above' && /^(none|\d+[kM]?)$/.test(m[2]))
      o['export.htmlRasterAbove'] = m[2]
    else throw Error('Unsupported HTML argument: ' + arg + '. See the ReTeX manual.')
  }
  return o
}
function installHtml(v, register, run, getOptions, targetFor) {
  register('htmlDocs', () =>
    v.env.openExternal(
      v.Uri.parse('https://severin-lemaignan.gitlab.io/retex/retex-manual-8.html#subsection.7.6'),
    ),
  )
  register('exportHtml', (uri) => run(uri, { format: 'html' }))
  register('htmlTemplate', async (id) => {
    const uri = id?.fsPath ? id : v.window.activeTextEditor?.document.uri
    const items = Object.entries(presets).map(([key, p]) => ({
      key,
      label: p.label,
      description: p.args.join(' '),
    }))
    items.push(
      { key: 'custom', label: 'Edit Arguments for This Export…' },
      { key: 'settings', label: 'Edit Default Settings…' },
      { key: 'docs', label: 'Open the ReTeX Guide to HTML and Markdown' },
    )
    const key =
      typeof id === 'string'
        ? id
        : (
            await v.window.showQuickPick(items, {
              placeHolder: 'Choose an HTML preset for this export without changing your defaults',
            })
          )?.key
    if (!key) return
    if (key === 'docs') return v.commands.executeCommand('retex.htmlDocs')
    if (key === 'settings')
      return v.commands.executeCommand('workbench.action.openSettings', '@id:retex.export.htmlArgs')
    let args = presets[key]?.args
    if (key === 'custom') {
      const saved = getOptions(targetFor(uri))['export.htmlArgs']
      const value = await v.window.showInputBox({
        title: 'HTML Export Arguments',
        value: JSON.stringify(
          saved.length ? saved : [...presets.section.args, '--html-raster-above=500k'],
        ),
        validateInput(s) {
          try {
            htmlOptions({}, JSON.parse(s))
          } catch (e) {
            return e.message
          }
        },
      })
      if (!value) return
      args = JSON.parse(value)
    }
    if (!args) throw Error('Unknown HTML preset')
    return run(uri, { format: 'html', htmlArgs: args })
  })
}
module.exports = { htmlOptions, installHtml }
