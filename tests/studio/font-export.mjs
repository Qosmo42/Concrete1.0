import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function inspect(i) {
  const { ScoreDocument, newScoreXml, kinds, mount } = qa
  const { exportPng, exportPdf, exportPrint } = await import('/packages/studio/dist/io.js')
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const tab = i >= 3 && i <= 7
  const marks =
    i === 10
      ? ['dr6', 'dr7', 'dr10', 'dr11', 'gz28', 'gz1']
      : i === 13
        ? ['dr14', 'gz28', 'gz1']
        : tab && i <= 5
          ? ['gt12', 'gt14', 'gt16', 'gz28', 'gz1']
          : ['gz28', 'gz1']
  if (i === 2) doc.setChordSymbol(doc.allNotes()[0].id, 'C').execute()
  else {
    let last
    for (const [j, k] of marks.entries()) {
      const cmd = doc.insertNote(
        doc.partsList()[0].measures[Math.floor(j / 4)].id,
        j % 4 ? last : undefined,
        { step: 'D', alter: 0, octave: i === 10 ? 2 : 4, type: 'quarter' },
        false,
        'note',
        1,
        tab ? { string: 1, fret: 5 } : null,
      )
      cmd.execute()
      last = cmd.resultId
      doc.toggleOrnament(last, k).execute()
    }
  }
  mount(i, doc.toXML())
  await document.fonts.ready
  const svg = document.querySelector('.score-canvas>svg')
  const real = URL.createObjectURL,
    click = HTMLAnchorElement.prototype.click
  const assets = []
  let printData
  const open = window.open
  const frame = document.createElement('iframe')
  frame.style.display = 'none'
  document.body.appendChild(frame)
  window.open = () => frame.contentWindow
  const w = frame.contentWindow
  w.close = () => frame.remove()
  w.print = () => {
    const pages = [...w.document.querySelectorAll('section canvas')]
    printData = {
      pages: pages.length,
      height: pages.reduce((n, c) => n + c.height, 0),
      numbers: w.document.querySelectorAll('small').length,
      extraHeadings: w.document.querySelectorAll('h1,h2').length,
    }
    w.dispatchEvent(new w.Event('afterprint'))
  }
  let pdfPages = 0
  try {
    URL.createObjectURL = function (blob) {
      assets.push(blob)
      return real.call(URL, blob)
    }
    HTMLAnchorElement.prototype.click = function () {}
    await exportPng(svg, 'QA')
    const cuts = i % 2 ? [520] : []
    pdfPages = await exportPdf(svg, doc, cuts)
    await exportPrint(doc, svg, cuts)
    await new Promise((r) => setTimeout(r, 90))
  } finally {
    window.open = open
    URL.createObjectURL = real
    HTMLAnchorElement.prototype.click = click
  }
  const images = assets.filter((b) => b.type.startsWith('image/svg'))
  const png = assets.find((b) => b.type === 'image/png'),
    pdf = assets.find((b) => b.type === 'application/pdf')
  const xml = await Promise.all(images.map((b) => b.text()))
  const expected = [8,9,10].includes(i) ? ['VoxScoreSymbols'] : []
  const embedded = xml.length===3 && xml.every(s=>
    expected.every(f=>s.includes("@font-face{font-family:'"+f+"';src:url(data:font/")) &&
    !s.includes('url(http') && !s.includes('url(/font/'))
  const bitmap = await createImageBitmap(png)
  const pdfOK = pdf && (await pdf.slice(0, 5).text()) === '%PDF-'
  const ok = !!(
    printData &&
    printData.height === bitmap.height &&
    printData.extraHeadings === 0 &&
    printData.pages === pdfPages &&
    printData.numbers === pdfPages &&
    !frame.isConnected &&
    embedded &&
    pdfOK &&
    bitmap.width >= 1140 &&
    png.size > 5000
  )
  const info = { kind: kinds[i], png: png.size, pdf: pdf?.size, expected, embedded, pdfOK, printData, pdfPages, ok }
  bitmap.close()
  return info
}
await withEditor(async ({ folder, evaluate }) => {
  const rows = []
  for (let i = 0; i < 15; i++) {
    const row = await evaluate('(' + inspect + ')(' + i + ')')
    console.log(i, row.ok)
    if (!row.ok) console.log(row)
    rows.push(row)
    writeFileSync(folder + '/font-export.json', JSON.stringify(rows))
  }
  assert.ok(rows.every((r) => r.ok))
})
