import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

async function inspect() {
  const { setup, tab, all, press, ScoreDocument, newScoreXml, mount, MARK_GROUPS } = qa
  const gallery = document.createElement('div')
  // Retain the toolbar's CSS hierarchy when collecting individual menu groups.
  const root = document.createElement('div')
  root.className = 'editor-studio'
  gallery.className = 'editor-toolbar'
  gallery.style.cssText = 'display:block;background:#eef3f1;padding:20px;max-height:none'
  root.append(gallery)
  const seen = new Set()
  for (const i of [0, 3, 4, 5, 6, 7, 8, 10, 13, 14]) {
    setup(i, 'tuple')
    tab('记号')
    for (const [g, button] of all('.studio-mark-group-tab').entries()) {
      press('.studio-mark-group-tab', g)
      const grid = all('.studio-mark-items')[0]
      const key = [...grid.querySelectorAll('button')].map((b) => b.title).join('|')
      if (seen.has(key)) continue
      seen.add(key)
      const label = document.createElement('h3')
      label.textContent = button.innerText
      label.style.cssText = 'margin:10px 0;color:#18483c;font:600 15px system-ui'
      const clone = grid.cloneNode(true)
      clone.style.cssText =
        'display:flex;flex-wrap:wrap;justify-content:flex-start;max-height:none;overflow:visible'
      gallery.append(label, clone)
    }
  }
  const doc = ScoreDocument.fromXML(newScoreXml('jianpu'))
  const symbols = [
    'mordent',
    'inverted-mordent',
    'long-mordent',
    'long-inverted-mordent',
    'turn',
    'reverse-turn',
    'tenuto',
  ]
  const accidentals = ['#', 'b', 'natural', '##', 'bb']
  doc
    .partsList()[0]
    .measures.slice(0, 3)
    .forEach((measure, i) => {
      let anchor
      for (let j = 0; j < 4; j++) {
        const cmd = doc.insertNote(measure.id, anchor, { step: 'C', alter: 0, octave: 4, type: 'quarter' })
        cmd.execute()
        anchor = cmd.resultId
        const index = i * 4 + j
        if (index < symbols.length) doc.toggleOrnament(anchor, symbols[index]).execute()
        else doc.setAccidental(anchor, accidentals[index - symbols.length]).execute()
      }
    })
  mount(0, doc.toXML())
  await document.fonts.ready
  const sample = all('.score-canvas > svg')[0].cloneNode(true)
  sample.setAttribute('viewBox', '0 0 1140 335')
  sample.style.cssText = 'width:1120px;height:330px;background:white'
  gallery.prepend(sample)
  root.style.cssText = 'position:absolute;top:0;left:0;width:1250px;z-index:5000'
  document.body.append(root)
  return {
    groups: seen.size,
    count: new Set(MARK_GROUPS.flatMap((g) => g.items.map((x) => x.id))).size,
    height: root.offsetHeight,
    paths: sample.querySelectorAll('.note-ornament-wrap path').length,
    accidentals: sample.querySelectorAll('use.note-accidental-glyph').length,
  }
}
await withEditor(async ({ folder, evaluate, send }) => {
  const r = await evaluate('(' + inspect + ')()')
  console.log(r)
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: 1250, height: r.height, scale: 1 },
  })
  writeFileSync(folder + '/catalog.png', Buffer.from(data, 'base64'))
  assert.equal(r.paths, 7)
  assert.equal(r.accidentals, 5)
  assert.equal(r.count, 232)
})
