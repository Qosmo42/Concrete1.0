import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
function range(i, index, stop) {
  const { newScoreXml, ScoreDocument, all, kinds, mount, press, tab, flushSync, save, undo } = qa
  const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  d.setStyle({ measuresPerLine: 2 }).execute()
  for (const m of d.partsList()[0].measures.slice(0, 6)) {
    let a
    for (let j = 0; j < 4; j++) {
      const c = d.insertNote(
        m.id,
        a,
        { step: 'D', alter: 0, octave: i === 10 ? 2 : 4, type: 'quarter' },
        true,
        'note',
        1,
        i >= 3 && i <= 7 ? { string: 1, fret: 5 } : null,
      )
      c.execute()
      a = c.resultId
    }
  }
  mount(i, d.toXML())
  for (const n of [stop, 0])
    flushSync(() => all('.score-note')[n].dispatchEvent(new MouseEvent('click', { shiftKey: n === 0, bubbles: true })))
  tab('记号')
  press('.studio-mark-group-tab', '动态')
  press('.studio-mark-items button', index)
  const path = () => all('.connecting-mark path')[0]?.getAttribute('d') || ''
  const before = path(),
    saved = save()
  const note = saved.allNotes()[0]
  undo()
  const undone = !path()
  mount(i, saved.toXML())
  const after = path()
  const steps = note.hairpinSteps
  const pieces = (after.match(/M/g) || []).length / 2
  return {
    i,
    index,
    stop,
    steps,
    pieces,
    before,
    after,
    undone,
    ok: before === after && steps === stop && pieces === (stop === 3 ? 1 : 3) && undone,
  }
}
await withEditor(async ({ folder, evaluate }) => {
  const rows = []
  for (let i = 0; i < 15; i++)
    if (i !== 2) {
      for (const n of [10, 11])
        for (const end of [3, 22]) {
          const r = await evaluate('(' + range + ')(' + [i, n, end].join(',') + ')')
          rows.push(r)
        }
      console.log(i, rows.filter((x) => x.i === i && !x.ok).length)
      writeFileSync(folder + '/ranges.json', JSON.stringify(rows))
    }
  assert.ok(rows.every((x) => x.ok))
})
