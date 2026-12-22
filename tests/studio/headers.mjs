import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect(i, align) {
  const { ScoreDocument, newScoreXml, kinds, mount, all } = qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const title = '排版测试'.repeat(7) + '\n第二行'
  const subtitle = '副标题测试 · Width 0123456789'
  doc
    .setScoreInfo({
      title,
      subtitle,
      author: (align === 'left' ? '超长作者'.repeat(11) : '第一行') + ' / 第二行 / 第三行',
      authorAlign: align,
    })
    .execute()
  const font = { family: 'Arial', size: 48, weight: 'bold', color: '#147080' }
  doc
    .setStyle({
      fonts: {
        title: font,
        subtitle: { ...font, size: 30 },
        header: { ...font, size: 26 },
        note: { ...font, size: 25 },
      },
    })
    .execute()
  if (i !== 2) {
    const cmd = doc.insertNote(doc.measuresList()[0].id, undefined, { step: 'C', octave: 4, alter: 0, type: 'quarter' })
    cmd.execute()
  }
  mount(i, doc.toXML())
  await document.fonts.ready
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const head = all('.sheet-title,.sheet-subtitle,.studio-head-author text,.studio-head-tonic,.studio-head-tempo')
  const paper = document.querySelector('.score-canvas > svg').getBoundingClientRect()
  const errors = []
  for (let [j, e] of head.entries()) {
    let r = e.getBoundingClientRect()
    if (r.x < paper.x || r.right > paper.right) errors.push('overflow')
    let size = e.matches('.sheet-title')
      ? 48
      : e.matches('.sheet-subtitle')
        ? 30
        : e.matches('.studio-head-author text')
          ? 26
          : 0
    if (size && (parseFloat(getComputedStyle(e).fontSize) !== size || getComputedStyle(e).fill !== 'rgb(20, 112, 128)'))
      errors.push('style')
    for (const n of [...head.slice(j + 1), ...all('.score-note,.chord-cell-hit,.staff-head,.tab-fret')]) {
      const b = n.getBoundingClientRect()
      if (
        Math.min(r.right, b.right) > Math.max(r.x, b.x) + 1 &&
        Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top) + 1
      )
        errors.push([e.textContent, n.textContent])
    }
  }
  if (all('.sheet-title').length < 3 || all('.studio-head-author text').length !== (align === 'left' ? 4 : 3))
    errors.push('lines')
  if ([0, 1, 11, 12, 13, 14].includes(i) && !all('.note-degree').some((e) => getComputedStyle(e).fontSize === '25px'))
    errors.push('note')
  return { kind: kinds[i], align, errors }
}
await withEditor(async ({ folder, send, evaluate }) => {
  const rows = []
  for (let i = 0; i < 15; i++) {
    for (let align of ['left', 'right']) {
      const row = await evaluate('(' + inspect + ')(' + i + ',' + JSON.stringify(align) + ')')
      rows.push(row)
      if (row.errors.length) console.log(row)
      if (align === 'right') {
        let { data } = await send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(folder + '/' + row.kind + '.png', Buffer.from(data, 'base64'))
      }
    }
    writeFileSync(folder + '/headers.json', JSON.stringify(rows))
  }
  assert.ok(rows.every((t) => !t.errors.length))
})
