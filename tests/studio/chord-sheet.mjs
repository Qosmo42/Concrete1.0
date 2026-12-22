import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect() {
  const { ScoreDocument, newScoreXml, mount, all, save } = qa
  const doc = ScoreDocument.fromXML(newScoreXml('chord'))
  const labels = 'C Cm Caug Cdim Csus2 Csus CM7 Cm7 C7 C7sus Cø7 C7-5 C9 C9sus CM9 Cm9 C11 C13'.split(' ')
  doc.setScoreInfo({ title: '符号验收·和弦谱' }).execute()
  labels.forEach((name, i) => doc.setChordSymbol(doc.allNotes()[i].id, name).execute())
  mount(2, doc.toXML())
  await document.fonts.ready
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const paper = document.querySelector('.score-canvas > svg').getBoundingClientRect()
  const rect = (e) => {
    const r = e.getBoundingClientRect(),
      k = 1140 / paper.width
    return [(r.x - paper.x) * k, (r.y - paper.y) * k, r.width * k, r.height * k]
  }
  const cells = all('.chord-cell-hit').map((e) => {
    const r = e.getBoundingClientRect()
    return {
      rect: rect(e),
      hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.chord-cell') === e.parentNode,
    }
  })
  const boxes = all('.note-chord-box').map((e) => {
    const [x, y, w, h] = rect(e.querySelector('rect'))
    const [a, b, c, d] = rect(e.querySelector('text'))
    return {
      name: e.textContent,
      x,
      y,
      w,
      h,
      fits: a >= x - 1 && a + c <= x + w + 1 && b >= y - 2 && b + d <= y + h + 2,
    }
  })
  const xml = new DOMParser().parseFromString(newScoreXml('chord'), 'application/xml')
  Array.from(xml.querySelectorAll('measure'))
    .slice(8)
    .forEach((m) => m.remove())
  const old = ScoreDocument.fromXML(new XMLSerializer().serializeToString(xml))
  return {
    cells,
    boxes,
    rows: [...new Set(cells.map((c) => Math.round(c.rect[1] + c.rect[3] / 2)))],
    saved:
      save()
        .allNotes()
        .slice(0, 18)
        .map((n) => n.chordSymbol)
        .join(' ') === labels.join(' '),
    numbers: all('.chord-measure-number text').map((e) => e.textContent),
    legacy: ScoreDocument.fromXML(old.toXML()).measuresList().length,
  }
}
await withEditor(async ({ folder, evaluate, send }) => {
  const data = await evaluate('(' + inspect + ')()')
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(folder + '/local.png', Buffer.from(shot.data, 'base64'))
  writeFileSync(folder + '/results.json', JSON.stringify(data))
  console.log(
    data.rows,
    data.cells.filter((x) => x.hit).length,
    data.boxes.filter((b) => !b.fits).length,
    data.saved,
    data.legacy,
    data.boxes[0],
  )
  assert.deepEqual(data.numbers, ['5', '9', '13'])
  assert.ok(
    data.cells.length === 64 &&
      data.cells.every((x) => x.hit) &&
      data.boxes.length === 18 &&
      data.boxes.every((b) => b.fits) &&
      data.saved &&
      data.legacy === 8,
  )
  assert.ok(data.rows.length === 4 && data.rows.every((y, i) => Math.abs(y - (235 + 129 * i)) < 3))
})
