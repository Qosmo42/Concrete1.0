import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

async function inspect(i, size, lines, sparse, dense = false, perLine = 0, preview = false) {
  const { kinds, ScoreDocument, newScoreXml, mount } = window.qa
  const doc = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  const fonts = doc.score.style.fonts
  doc
    .setStyle({
      measuresPerLine: perLine,
      fonts: { ...fonts, lyric: { ...fonts.lyric, size, weight: 'bold', family: 'Arial', color: '#27465b' } },
    })
    .execute()
  let count = 0
  for (const m of doc.partsList()[0].measures.slice(0, 8)) {
    let anchor
    for (let j = 0; j < (dense && i !== 2 ? 8 : 4); j++) {
      if (i === 2) anchor = m.notes[j]?.id
      else {
        const cmd = doc.insertNote(
          m.id,
          anchor,
          { step: 'C', alter: 0, octave: 4, type: dense ? 'eighth' : 'quarter' },
          true,
          'note',
          1,
          i >= 3 && i <= 7 ? { string: 1, fret: 0 } : null,
        )
        cmd.execute()
        anchor = cmd.resultId
      }
      if (!anchor) continue
      for (let l = 0; l < lines; l++) {
        doc.setLyricLine(anchor, l, sparse && l === 0 ? '' : ['测', 'Width', '排版', '字'][l]).execute()
      }
      if (i !== 2 && j === 1) doc.toggleOrnament(anchor, 'dy3').execute()
      count++
    }
  }
  mount(i, doc.toXML())
  if (preview) qa.press('.studio-preview')
  await document.fonts.ready
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  const boxes = (sel) =>
    [...document.querySelectorAll(sel)]
      .filter((e) => e.getBoundingClientRect().width)
      .map((e) => {
        const b = e.getBoundingClientRect()
        return {
          x: b.left,
          y: b.top,
          r: b.right,
          b: b.bottom,
          t: e.textContent,
          size: parseFloat(getComputedStyle(e).fontSize),
        }
      })
  const page = document.querySelector('.score-canvas > svg').getBoundingClientRect()
  const fits =
    !preview ||
    (page.left >= -1 &&
      page.right <= innerWidth + 1 &&
      [...document.querySelectorAll('.preview-topbar button')].every(
        (b) => b.getBoundingClientRect().right <= innerWidth + 1,
      ))
  const matchesMode = !!document.querySelector('.studio-previewing') === preview
  const styles = [...document.querySelectorAll('text.note-lyric')]
    .filter((e) => e.textContent)
    .every((e) => {
      const style = getComputedStyle(e)
      return style.fontFamily.includes('Arial') && style.fontWeight === '700' && style.fill === 'rgb(39, 70, 91)'
    })
  const lyrics = boxes('text.note-lyric')
  const marks = boxes(
    '.score-note .note-ornament,.score-note [data-mark],.score-note .staff-head,.score-note .tab-fret,.score-note .note-degree',
  )
  const overlaps = (a, b) =>
    Math.min(a.r, b.r) - Math.max(a.x, b.x) > 0.8 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 0.8
  const bars = [...document.querySelectorAll('.staff-system-barline')].map((e) => e.getBoundingClientRect())
  const bad = []
  for (const [j, a] of lyrics.entries()) {
    for (const b of bars)
      if (a.x < b.left && a.r > b.left && a.y < b.bottom && a.b > b.top) bad.push([a, 'grand barline'])
    for (const b of lyrics.slice(j + 1)) if (overlaps(a, b)) bad.push([a, b])
    for (const b of marks) if (overlaps(a, b)) bad.push([a, b])
  }
  return {
    kind: kinds[i],
    size,
    lines,
    sparse,
    dense,
    perLine,
    styles,
    fits,
    matchesMode,
    preview,
    viewport: innerWidth,
    count,
    expected: count * (lines - Number(sparse)),
    actual: lyrics.length,
    fonts: [...new Set(lyrics.map((v) => v.size))],
    overlaps: bad.length,
    example: bad[0],
  }
}

await withEditor(async ({ folder, evaluate, send }) => {
  const rows = []
  const responsive = process.argv.includes('--preview')
  const modes = responsive
    ? [
        [390, 844],
        [1024, 768],
        [1680, 1000],
      ]
    : [[1680, 1000]]
  for (const [width, height] of modes) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    for (const i of (await evaluate('qa.kinds')).keys()) {
      for (const opts of responsive
        ? [
            [18, 4, false, false, 0, true],
            [28, 4, true, false, 0, true],
          ]
        : [
            [14, 1, false],
            [18, 4, false],
            [28, 4, true],
            [16, 2, false, true],
            [18, 4, true, false, 2],
            [22, 3, false, false, 4],
          ]) {
        const row = await evaluate('(' + inspect + ')(' + [i, ...opts].join(',') + ')')
        rows.push(row)
        if (opts[0] === 28) {
          const { data } = await send('Page.captureScreenshot', { format: 'png' })
          writeFileSync(join(folder, (responsive ? width + '-' : '') + row.kind + '.png'), Buffer.from(data, 'base64'))
        }
      }
      console.log(
        rows.at(-1).kind,
        rows.slice(-6).map((x) => [x.actual, x.expected, x.overlaps, x.fonts[0]]),
      )
      writeFileSync(join(folder, 'layout.json'), JSON.stringify(rows, null, 2))
    }
  }
  assert.ok(
    rows.every(
      (x) =>
        x.fits &&
        x.matchesMode &&
        x.styles &&
        x.count > 0 &&
        x.expected === x.actual &&
        !x.overlaps &&
        x.fonts.includes(x.size),
    ),
  )
})
