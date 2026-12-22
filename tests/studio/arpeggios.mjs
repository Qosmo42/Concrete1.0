import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect(i, part, key, span, sharp) {
  const { ScoreDocument, newScoreXml, kinds, mount, all, save } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const octave = part ? 3 : 4
  const c = doc.insertNote(doc.partsList()[part].measures[0].id, undefined, {
    step: 'C',
    octave,
    alter: 0,
    type: 'quarter',
  })
  c.execute()
  doc.toggleChordPitch(c.resultId, { step: 'E', octave, alter: sharp ? -1 : 0 }).execute()
  doc.toggleChordPitch(c.resultId, { step: 'G', octave: octave + span, alter: 0 }).execute()
  doc.toggleOrnament(c.resultId, key).execute()
  mount(i, doc.toXML())
  await document.fonts.ready
  const heads = all('.score-note .staff-head').map((e) => e.getBoundingClientRect())
  const g = all('[data-mark="' + key + '"]')[0]
  const b = g.getBoundingClientRect()
  const arrow = g.querySelector('path:nth-child(2)')?.getBoundingClientRect()
  const direction =
    key === 'arpeggio' ? !arrow : !!arrow && (key === 'gz21' ? arrow.bottom === b.bottom : arrow.top === b.top)
  const acc = all('.score-note .staff-accidental')
  const edge = Math.min(...heads.map((h) => h.left), ...acc.map((e) => e.getBoundingClientRect().left))
  const top = Math.min(...heads.map((h) => h.top + h.height / 2)),
    bottom = Math.max(...heads.map((h) => h.top + h.height / 2))
  const rest = g.closest('[data-measure-id]').querySelector('.staff-rest-glyph')
  const restGap = rest.getBoundingClientRect().left - Math.max(...heads.map((h) => h.right))
  const note = save()
    .allNotes()
    .find((n) => n.ornaments.includes(key))
  const ok =
    direction &&
    restGap > 1 &&
    heads.length === 3 &&
    note?.chord.length === 2 &&
    b.top <= top &&
    b.bottom >= bottom &&
    edge > b.right &&
    (!sharp || acc.length > 0)
  return {
    i,
    part,
    key,
    span,
    sharp,
    direction,
    restGap,
    height: b.height,
    need: bottom - top,
    gap: edge - b.right,
    ok,
  }
}
await withEditor(async ({ folder, evaluate, send }) => {
  const rows = []
  for (const [i, part] of [
    [8, 0],
    [9, 0],
    [9, 1],
  ])
    for (const key of ['arpeggio', 'gz20', 'gz21'])
      for (const span of [0, 1])
        for (const sharp of [0, 1]) {
          const r = await evaluate('(' + inspect + ')(' + [i, part, JSON.stringify(key), span, sharp].join(',') + ')')
          rows.push(r)
          if (i === 8 && sharp && span) {
            const { data } = await send('Page.captureScreenshot', { format: 'png' })
            writeFileSync(folder + '/' + key + '.png', Buffer.from(data, 'base64'))
          }
        }
  writeFileSync(folder + '/arpeggios.json', JSON.stringify(rows))
  console.log(
    rows.length,
    rows.filter((r) => r.ok).length,
    rows.find((r) => !r.ok),
  )
  assert.ok(rows.length === 36 && rows.every((r) => r.ok))
})
