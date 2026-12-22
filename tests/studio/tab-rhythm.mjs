import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

function rhythm(i, type) {
  const { mount, ScoreDocument, kinds, newScoreXml, all } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  doc.insertNote(doc.measuresList()[0].id, undefined,
    { step: 'D', alter: 0, octave: 4, type }, false, 'note', 1, { string: 1, fret: 5 }).execute()
  mount(i, doc.toXML())
  const stem = document.querySelector('.tab-stem')
  const beams = all('.tab-beam')
  const attached = beams.every(b => b.y1.baseVal.value >= stem.y1.baseVal.value &&
    b.y1.baseVal.value <= stem.y2.baseVal.value && b.x1.baseVal.value === stem.x1.baseVal.value)
  return { count: beams.length, attached, length: stem.y2.baseVal.value - stem.y1.baseVal.value }
}
await withEditor(async ({ evaluate }) => {
  for (const i of [3, 4, 5, 6, 7]) {
    for (const [n, type] of ['quarter', 'eighth', '16th', '32nd', '64th'].entries()) {
      const row = await evaluate('(' + rhythm + ')(' + i + ',' + JSON.stringify(type) + ')')
      assert.equal(row.count, n, i + ' ' + type)
      assert.ok(row.attached && row.length > 0)
      if (i === 4) assert.ok(row.length > 60, 'song stem should reach the played string')
    }
  }
})
