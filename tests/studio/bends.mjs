import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
function inspect(i, string) {
  const { ScoreDocument, kinds, newScoreXml, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  let last
  for (let j = 0; j < 8; j++) {
    const c = d.insertNote(
      d.partsList()[0].measures[Math.floor(j / 4)].id,
      j % 4 ? last : undefined,
      { step: 'D', alter: 0, octave: 4, type: 'quarter' },
      false,
      'note',
      1,
      { string, fret: 5 },
    )
    c.execute()
    last = c.resultId
    if (j < 6) d.toggleOrnament(last, 'gt' + (11 + j)).execute()
  }
  mount(i, d.toXML())
  return all('.tab-bend').map((g) => {
    const id = g.dataset.mark
    const line = g.querySelector('path').getBoundingClientRect()
    const num = g.closest('.score-note').querySelector('.tab-fret').getBoundingClientRect()
    const text = g.querySelector('text').getBoundingClientRect()
    const center = num.y + num.height / 2
    const clear = all('.tab-bend text').every((other) => {
      if (g.contains(other)) return true
      const r = other.getBoundingClientRect()
      return r.right + 1 <= text.left || text.right + 1 <= r.left || r.bottom <= text.top || text.bottom <= r.top
    })
    const ok =
      clear &&
      Math.abs(line.bottom - center + (['gt13', 'gt14'].includes(id) ? 5 : 0)) < 2 &&
      line.y < center - 3 &&
      text.bottom <= line.y + 2
    return { i, string, id, offset: line.bottom - center, labelGap: line.y - text.bottom, clear, ok }
  })
}
await withEditor(async ({ folder, send, evaluate }) => {
  const results = []
  for (const i of [3, 4, 5]) {
    for (const s of [1, 3, 6]) {
      results.push(...(await evaluate('(' + inspect + ')(' + i + ',' + s + ')')))
      if (s === 1) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(folder + '/bends' + i + '.png', Buffer.from(data, 'base64'))
      }
    }
  }
  writeFileSync(folder + '/bends.json', JSON.stringify(results))
  console.log(results.length, results.filter((t) => !t.ok).slice(0, 4))
  assert.ok(results.length === 54 && results.every((t) => t.ok))
})
