import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
function check() {
  const { setup, tab, tool, all, save, mount, newScoreXml, ScoreDocument } = qa
  const rows = []
  for (const i of [0, 1, 2, 8, 9]) {
    for (const [button, value, alter] of [
      ['升调', '#', 1],
      ['降调', 'b', -1],
      ['还原', 'natural', 0],
      ['重升', '##', 2],
      ['重降', 'bb', -2],
    ]) {
      setup(i, 'tuple')
      tab('音符')
      tool(button)
      const doc = save()
      const n = doc.allNotes().find((n) => n.kind === 'note')
      tool(button)
      const cleared =
        save()
          .allNotes()
          .find((note) => note.kind === 'note')?.accidentalDisplay === ''
      mount(i, doc.toXML())
      const glyph = all(i >= 8 ? '.staff-accidental' : '.note-accidental-glyph')[0]
      const symbol = glyph?.getAttribute('href') || glyph?.textContent
      const ok =
        cleared &&
        n?.accidentalDisplay === value &&
        n.alter === alter &&
        !!symbol &&
        (!symbol.startsWith('#') || !!document.getElementById(symbol.slice(1)))
      rows.push({ i, button, value, alter, ok, cleared, symbol, stored: n?.accidentalDisplay })
    }
  }
  for (let fifths = -7; fifths <= 7; fifths++) {
    const doc = ScoreDocument.fromXML(newScoreXml('staff').replace('<fifths>0', '<fifths>' + fifths))
    let j = 0
    for (const step of 'CDEFGAB') {
      const altered = (fifths < 0 ? 'BEADGCF' : 'FCGDAEB').slice(0, Math.abs(fifths)).includes(step)
      const m = doc.measuresList()[j++]
      for (const alter of [0, 0, 1, 0])
        doc.insertNote(m.id, m.notes.at(-1)?.id, { step, octave: 4, alter, type: 'quarter' }).execute()
      doc.applyAccidentalInheritance().execute()
      const values = doc.measuresList()[j - 1].notes.map((n) => n.accidentalDisplay)
      rows.push({
        fifths,
        step,
        values,
        ok: values.join('|') === [altered ? 'natural' : '', '', '#', 'natural'].join('|'),
      })
    }
  }
  return rows
}
await withEditor(async ({ folder, evaluate }) => {
  const rows = await evaluate('(' + check + ')()')
  writeFileSync(folder + '/accidentals.json', JSON.stringify(rows))
  console.log(rows.length, rows.filter((t) => !t.ok).length, rows.filter((t) => !t.ok).slice(0, 4))
  assert.ok(rows.length === 130 && rows.every((x) => x.ok))
})
