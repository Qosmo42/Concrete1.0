import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
function inspect() {
  const { mount, all, press, save, undo, tab, tool, newScoreXml, flushSync } = qa
  const type = (t) =>
    flushSync(() => {
      const input = all('.quick-input-field')[0]
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, t)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const submit = () => press('.popup-foot .popup-primary')
  mount(2, newScoreXml('chord'))
  const defaults = []
  for (const j of [0, 4, 16]) {
    tab('小节')
    press('.chord-cell-hit', j)
    tab('文本')
    tool('段落')
    defaults.push(all('.quick-input-field')[0].value)
    press('.section-colors button', 2 + j / 4)
    submit()
  }
  press('.chord-section', 1)
  type('副歌')
  press('.section-colors button', 6)
  submit()
  const xml = save().toXML()
  mount(2, xml)
  const labels = () => all('.chord-section text').map((e) => e.textContent)
  const edited = labels()
  const colors = all('.chord-section rect').map((e) => e.getAttribute('fill'))
  const measures = all('.chord-section').map((e) => e.dataset.sectionMeasure)
  press('.chord-section', 0)
  press('.section-delete')
  const deleted = labels()
  undo()
  const restored = labels()
  const groups = all('.chord-section,.chord-measure-number,.studio-head-tempo,.chord-cell-hit')
  const overlap = all('.chord-section').some((e) =>
    groups.some((n) => {
      if (e === n) return false
      const r = e.getBoundingClientRect(),
        b = n.getBoundingClientRect()
      return (
        Math.min(r.right, b.right) > Math.max(r.left, b.left) && Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top)
      )
    }),
  )
  return { defaults, edited, colors, measures, deleted, restored, overlap }
}
await withEditor(async ({ folder, evaluate, send }) => {
  const t = await evaluate('(' + inspect + ')()')
  console.log(t)
  writeFileSync(folder + '/sections.json', JSON.stringify(t))
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(folder + '/sections.png', Buffer.from(data, 'base64'))
  assert.deepEqual(t.defaults, ['A', 'B', 'C'])
  assert.deepEqual(t.edited, ['A', '副歌', 'C'])
  assert.deepEqual(t.measures, ['1', '2', '5'])
  assert.deepEqual(t.deleted, ['副歌', 'C'])
  assert.deepEqual(t.restored, t.edited)
  assert.equal(t.colors[1], '#85b8ff')
  assert.equal(t.overlap, false)
})
