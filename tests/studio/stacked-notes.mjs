import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

async function check(kind, octave, alter) {
  const { ScoreDocument, newScoreXml, kinds, mount, all } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[kind]))
  const cmd = doc.insertNote(doc.partsList()[0].measures[0].id, undefined,
    { step: 'C', octave, alter: 0, type: 'quarter' })
  cmd.execute()
  for (const step of ['E', 'G']) doc.toggleChordPitch(cmd.resultId, { step, octave, alter }).execute()
  for (const id of ['arpeggio', 'tenuto', 'accent']) doc.toggleOrnament(cmd.resultId, id).execute()
  mount(kind, doc.toXML())
  await document.fonts.ready
  const rects = s => all('.score-note ' + s).map(e => e.getBoundingClientRect())
  const heads = rects('.note-chord-tone')
  const roll = rects('[data-mark="arpeggio"]')[0]
  const marks = rects('.note-ornament-wrap').filter(r => r.height < roll.height)
  const top = Math.min(...heads.concat(rects('circle')).map(r => r.top))
  return {
    heads: heads.length, marks: marks.length,
    clears: marks.every(r => r.bottom <= top + 1),
    covers: roll.top <= top + 3 && roll.bottom > Math.max(...heads.map(r => r.bottom)),
    left: roll.right < Math.min(...heads.map(r => r.left)),
  }
}

await withEditor(async ({ evaluate }) => {
  for (const kind of [0, 1]) for (const octave of [3, 4, 5]) for (const alter of [0, -1]) {
    const result = await evaluate('(' + check + ')(' + [kind, octave, alter].join(',') + ')')
    assert.deepEqual(result, { heads: 2, marks: 2, clears: true, covers: true, left: true },
      JSON.stringify({kind, octave, alter, result}))
  }
})
