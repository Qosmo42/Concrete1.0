import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
function inspect(i, key, dir) {
  const { mount, ScoreDocument, kinds, newScoreXml, save, all } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const strings = i >= 6 ? 4 : 6
  const cmd = doc.insertNote(
    doc.measuresList()[0].id,
    undefined,
    { step: 'D', alter: 0, octave: 4, type: 'quarter' },
    false,
    'note',
    1,
    { string: 1, fret: 5 },
  )
  cmd.execute()
  doc.setStroke(cmd.resultId, dir, { from: 1, to: strings }).execute()
  if (key) doc.toggleOrnament(cmd.resultId, key).execute()
  mount(i, doc.toXML())
  const list = all('.score-note .tab-arpeggio,.score-note .tab-strum-line')
  const el = list[0]
  const saved = save().allNotes()[0]
  const paths = el?.querySelectorAll('path')
  const b = el?.getBoundingClientRect()
  const arrow = paths?.[1]?.getBoundingClientRect()
  const direction = arrow ? (dir === 'down' ? arrow.bottom >= b.bottom - 1 : arrow.top <= b.top + 1) : !key
  const ok = !!(
    list.length === 1 &&
    direction &&
    b.height > 10 * (strings - 1) &&
    saved.stroke === dir &&
    saved.strokeSpan?.to === strings &&
    (key
      ? el.dataset.mark === key && paths.length === 2 && saved.ornaments.includes(key)
      : el.classList.contains('tab-strum-line'))
  )
  return { i, key, dir, ok, direction, count: list.length, height: b?.height }
}
await withEditor(async ({ folder, evaluate }) => {
  const rows = []
  for (const i of [3, 4, 5, 6, 7])
    for (const key of i < 6 ? ['', 'arpeggio', 'gt22'] : ['', 'arpeggio'])
      for (const dir of ['up', 'down']) {
        rows.push(await evaluate('(' + inspect + ')(' + [i, JSON.stringify(key), JSON.stringify(dir)].join(',') + ')'))
      }
  console.log(rows.length, rows.filter((r) => !r.ok).slice(0, 3))
  writeFileSync(folder + '/strum.json', JSON.stringify(rows))
  assert.ok(rows.length === 26 && rows.every((t) => t.ok))
})
