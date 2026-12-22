import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect(i, mode) {
  const { kinds, newScoreXml, ScoreDocument, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const marks = [
    'mordent',
    'inverted-mordent',
    'long-mordent',
    'long-inverted-mordent',
    'turn',
    'reverse-turn',
    'trill',
  ]
  const both = mode === 'both'
  const part = d.partsList()[0]
  for (const [j, key] of marks.entries()) {
    const measure = part.measures[Math.floor(j / 4)]
    for (const voice of both ? [1, 2] : [1]) {
      const down = mode === 'down' || voice === 2
      const cmd = d.insertNote(
        measure.id,
        measure.notes.at(-1)?.id,
        { step: 'C', octave: down ? 4 : 5, alter: 0, type: 'quarter' },
        false,
        'note',
        voice,
      )
      cmd.execute()
      d.setStem(cmd.resultId, down ? 'down' : 'up').execute()
      d.toggleOrnament(cmd.resultId, key).execute()
    }
  }
  const xml = d.toXML(),
    loaded = ScoreDocument.fromXML(xml)
  mount(i, xml)
  await document.fonts.ready
  return all('.score-note').flatMap((e) => {
    const tag = e.querySelector('[data-mark]')
    if (!tag) return []
    const note = loaded.getNote(e.dataset.noteId)
    const head = e.querySelector('.staff-head').getBoundingClientRect()
    const rect = tag.getBoundingClientRect()
    const lower = both && note.stem === 'down'
    const gap = lower ? rect.top - head.bottom : head.top - rect.bottom
    const clear = all('.score-note [data-mark]').every((o) => {
      if (o === tag) return true
      const r = o.getBoundingClientRect()
      return r.right <= rect.left || rect.right <= r.left || r.bottom <= rect.top || rect.bottom <= r.top
    })
    return [
      { i, mode, key: tag.dataset.mark, voice: note.voice, stem: note.stem, lower, gap, clear, ok: gap > 1 && clear },
    ]
  })
}
await withEditor(async ({ folder, evaluate, send }) => {
  const rows = []
  for (const i of [8, 9])
    for (const mode of ['up', 'down', 'both']) {
      const a = await evaluate('(' + inspect + ')(' + i + ',' + JSON.stringify(mode) + ')')
      console.log(i, mode, a.length, a.filter((x) => !x.ok).length)
      rows.push(...a)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(folder + '/' + i + mode + '.png', Buffer.from(data, 'base64'))
    }
  writeFileSync(folder + '/voices.json', JSON.stringify(rows))
  assert.ok(rows.length === 56 && rows.every((r) => r.ok))
})
