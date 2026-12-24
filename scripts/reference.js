const fs = require('node:fs')
const manifest = require('../package.json')
const lines = [
  '# ReTeX Workshop ' + manifest.version + ' Settings Reference',
  '',
  'Run **ReTeX: Settings** to edit these options. User settings apply to this machine. Workspace settings can override defaults for a project.',
  '',
]
const quote = (v) => String.fromCharCode(96) + v + String.fromCharCode(96)
for (const group of manifest.contributes.configuration) {
  lines.push(
    '## ' + group.title.replace('ReTeX · ', ''),
    '',
    '| Setting | Default | Scope | Description |',
    '| --- | --- | --- | --- |',
  )
  for (const [key, o] of Object.entries(group.properties)) {
    let desc = o.markdownDescription || o.description
    if (o.enum) desc += ' Options: ' + o.enum.map(quote).join(', ') + '.'
    if (o.minimum !== undefined) desc += ' Minimum: ' + o.minimum + '.'
    if (o.maximum !== undefined) desc += ' Maximum: ' + o.maximum + '.'
    lines.push(
      '| ' +
        [
          quote(key),
          quote(JSON.stringify(o.default)),
          o.scope === 'machine' ? 'User' : 'Workspace or user',
          desc,
        ].join(' | ') +
        ' |',
    )
  }
  lines.push('')
}
lines.push('## Command Palette', '', '| Command | ID |', '| --- | --- |')
for (const c of manifest.contributes.commands)
  lines.push('| ' + c.title + ' | ' + quote(c.command) + ' |')
fs.writeFileSync('SETTINGS.md', lines.join('\n') + '\n')
