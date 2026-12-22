import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

function inspectPedal() {
  const { ScoreDocument, newScoreXml, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml('grand'))
  const m = d.partsList()[0].measures[0]
  let last
  for (const id of ['pn6', 'dy6', 'pn7']) {
    const add = d.insertNote(m.id, last, { step: 'C', alter: 0, octave: 4, type: 'quarter' })
    add.execute()
    last = add.resultId
    d.toggleOrnament(last, id).execute()
  }
  mount(9, d.toXML())
  const lines = [...new Set(all('.staff-line').map(line => line.getBoundingClientRect().y))].sort((a, b) => a - b)
  const bounds = id => all('[data-mark="' + id + '"]')[0].getBoundingClientRect()
  return { pedal: Math.min(bounds('pn6').top, bounds('pn7').top), bass: lines[9],
    dynamic: bounds('dy6').bottom, bassTop: lines[5] }
}
await withEditor(async ({evaluate}) => {
  const r = await evaluate('(' + inspectPedal + ')()')
  assert.ok(r.pedal > r.bass && r.dynamic < r.bassTop, JSON.stringify(r))
})
