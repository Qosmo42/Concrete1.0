import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
function check() {
  const { mount, newScoreXml, save, all, press } = qa
  const results = []
  for (const fifths of [0, 2]) {
    const xml = newScoreXml('handpan').replace('<fifths>0', '<fifths>' + fifths)
    mount(14, xml)
    const pads = all('.percussion-pad').map((e) => e.title)
    for (const label of pads) {
      mount(14, xml)
      press('.percussion-pad', label)
      const doc = save()
      const note = doc.allNotes()[0]
      mount(14, doc.toXML())
      const head = all('.note-degree')[0]
      const dots = all('.score-note circle').length
      const accidental = all('.note-accidental-glyph')[0]?.getAttribute('href') || ''
      const expected = label.includes('♭')
        ? '#sf-flat'
        : fifths === 2 && 'FC'.includes(label[0])
          ? '#sf-natural'
          : ''
      const ok =
        head?.textContent === label[0] &&
        note.step === label[0] &&
        note.octave === Number(label.at(-1)) &&
        note.alter === (label.includes('♭') ? -1 : 0) &&
        dots === Math.abs(note.octave - 4) &&
        accidental === expected &&
        (!expected || !!document.getElementById(expected.slice(1))?.querySelector('path[d]'))
      results.push({ label, fifths, shown: head?.textContent, dots, accidental, ok })
    }
  }
  return results
}
await withEditor(async ({ evaluate, folder }) => {
  const rows = await evaluate('(' + check + ')()')
  writeFileSync(folder + '/handpan.json', JSON.stringify(rows))
  console.log(rows.length, rows.filter((x) => !x.ok).slice(0, 4))
  assert.ok(rows.length === 30 && rows.every((x) => x.ok))
})
