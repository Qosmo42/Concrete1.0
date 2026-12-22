import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect(i, variant) {
  const { ScoreDocument, kinds, newScoreXml, mount, all } = qa
  const tab = i < 8
  const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const left = 'gz20 gz21 gz29 gz30 pp24 pp30 zhd8 zhd9 gz27 eh13 eh14 eh15 eh16 zhd5 zhd6 zhd7'.split(' ')
  const right = ['gz17', 'eh5', 'eh22', 'gz26']
  const keys = left.concat(right)
  const part = d.partsList()[i === 9 && variant ? 1 : 0]
  const pitch =
    i === 10
      ? variant
        ? ['C', 1, 3]
        : ['D', 0, 2]
      : [variant ? 'F' : 'C', variant ? 1 : 0, i === 9 && variant ? 3 : 4]
  let last
  for (const [j, key] of keys.entries()) {
    const cmd = d.insertNote(
      part.measures[Math.floor(j / 4)].id,
      j % 4 ? last : undefined,
      { step: pitch[0], alter: pitch[1], octave: pitch[2], type: 'quarter' },
      false,
      'note',
      1,
      tab ? { fret: variant ? 12 : 0, string: variant ? 3 : 1 } : null,
    )
    cmd.execute()
    last = cmd.resultId
    if (!tab) d.setStem(last, variant ? 'down' : 'up').execute()
    d.toggleOrnament(last, key).execute()
  }
  mount(i, d.toXML())
  await document.fonts.ready
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  return all('.score-note').flatMap((e) => {
    const g = e.querySelector('[data-mark]')
    if (!g) return []
    const key = g.dataset.mark
    const t = e.querySelector('.tab-fret,.staff-head')
    if (!t) return [{ i, variant, key, ok: false, reason: 'head' }]
    const h = t.getBoundingClientRect(),
      b = g.getBoundingClientRect()
    const dx = b.x + b.width / 2 - h.x - h.width / 2,
      dy = b.y + b.height / 2 - h.y - h.height / 2
    const side = left.includes(key) ? -1 : 1
    const gap = side * dx - (h.width + b.width) / 2
    const high = ['gz26', 'gz27', 'eh13', 'eh14', 'eh15', 'eh16', 'eh22', 'zhd5', 'zhd6', 'zhd7'].includes(key)
    const obstacles = all('.barline,.staff-accidental,.staff-timesig-glyph,.tab-fret,.staff-head,[data-mark]')
    const collisions = obstacles
      .filter((o) => {
        if (o === g || o === t || o.contains(g) || g.contains(o)) return false
        const r = o.getBoundingClientRect()
        return r.x < b.right - 0.5 && r.right > b.left + 0.5 && r.y < b.bottom - 0.5 && r.bottom > b.top + 0.5
      })
      .map((o) => o.getAttribute('class') || o.dataset.mark)
    const upSlide = !tab && ['eh13', 'eh15', 'zhd6'].includes(key)
    const expectedY = upSlide ? 9 : !tab && key === 'zhd5' ? 0 : !tab && key === 'eh22' ? -5 : high ? -9 : 0
    const ok = !collisions.length && gap >= -1 && gap <= 25 && Math.abs(dy - expectedY) <= 4
    return [{ i, variant, key, dx, dy, gap, collisions, ok }]
  })
}
await withEditor(async ({ folder, evaluate, send }) => {
  const rows = []
  for (let i = 3; i <= 10; i++)
    for (let v = 0; v < 2; v++) {
      const result = await evaluate('(' + inspect + ')(' + i + ',' + v + ')')
      rows.push(...result)
      console.log(i, v, result.length, result.filter((x) => !x.ok).length)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(folder + '/side-' + i + '-' + v + '.png', Buffer.from(data, 'base64'))
    }
  writeFileSync(folder + '/sides.json', JSON.stringify(rows))
  assert.equal(rows.length, 320)
  assert.ok(rows.every((x) => x.ok))
})
