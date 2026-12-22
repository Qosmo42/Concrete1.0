import { parseSync } from 'rolldown/experimental'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { scoreTools, pitchedOrnaments } from '../packages/studio/dist/scoreTools.js'
import { MARK_GROUPS } from '../packages/studio/dist/markCatalog.js'
import { scoreKinds, newScoreXml } from '../packages/core/dist/index.js'

const rows = []
for (const path of [
  'core/model',
  'core/config',
  'core/templates',
  'core/compat',
  'studio/JianpuEditor',
  'studio/licensing',
  'studio/render',
  'studio/index',
  'react/index',
]) {
  const [pkg, name] = path.split('/')
  const src = readFileSync('packages/' + pkg + '/dist/' + name + '.d.ts', 'utf8')
  const { program, errors } = parseSync(name + '.d.ts', src)
  assert.equal(errors.length, 0)
  const signature = (node) =>
    src
      .slice(node.start, node.end)
      .replace(/\s+/g, ' ')
      .replace(/^export declare /, '')
  for (const item of program.body) {
    const decl = item.declaration ?? item
    const id = decl.id?.name
    if (!id || ['accidentalDisplayOf', 'JianpuEditor'].includes(id)) continue
    if (['ScoreDocument', 'History', 'FeatureConfig', 'JianpuEditorProps'].includes(id)) {
      for (const member of decl.body.body) {
        if (member.accessibility === 'private' || !member.key?.name || member.key.name === 'variant') continue
        rows.push([
          pkg,
          (id === 'JianpuEditorProps' ? 'StudioProps' : id) + '.' + member.key.name,
          signature(member),
        ])
      }
    } else if (item.type === 'ExportNamedDeclaration') rows.push([pkg, id, signature(decl)])
  }
}
const marks = scoreKinds.map((kind) => {
  const xml = newScoreXml(kind)
  const notation = xml.match(/data-notation="(.*?)"/)[1]
  const instrument = JSON.parse(xml.match(/data-guitar='([^']+)'/)?.[1] ?? '{}').instrument
  const tools = scoreTools({ scoreType: kind, guitar: { instrument } }, notation)
  if (tools.chord) return []
  return MARK_GROUPS.filter((g) => tools.groups.has(g.key)).flatMap((g) =>
    g.items
      .filter(
        (m) =>
          !(g.key === 'common' && !tools.pitched && pitchedOrnaments.has(m.id)) &&
          !(g.key === 'guzheng' && notation !== 'jianpu' && m.id === 'gz31'),
      )
      .map((m) => [g.name, m.id, m.id === 'gz32' && notation !== 'jianpu' ? '花指' : m.label]),
  )
})
assert.equal(marks.flat().length, 976)
assert.equal(new Set(marks.flat().map((x) => x[1])).size, 232)
console.log('Reference entries', rows.length, 'mark entries', marks.flat().length)
assert(rows.some((x) => x[1] === 'ScoreDocument.fromXML'))
assert(rows.some((x) => x[1] === 'mountStudio'))
writeFileSync('apps/playground/reference.json', JSON.stringify({ rows, marks }))
