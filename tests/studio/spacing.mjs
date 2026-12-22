import { withEditor } from './browser.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
async function test(i) {
  const { kinds, ScoreDocument, newScoreXml, mount, all } = qa
  const d = ScoreDocument.fromXML(newScoreXml(kinds[i]))
  for (let m of d.partsList()[0].measures.slice(0, 8)) {
    let id = m.notes[0]?.id
    if (i !== 2) {
      const cmd = d.insertNote(
        m.id,
        undefined,
        { step: 'D', alter: 0, octave: 4, type: 'quarter' },
        true,
        'note',
        1,
        i >= 3 && i <= 7 ? { string: 1, fret: 5 } : null,
      )
      cmd.execute()
      id = cmd.resultId
    }
    d.setLyricLine(id, 0, '间').execute()
    d.setLyricLine(id, 1, '距').execute()
  }
  async function read(style) {
    d.setStyle({ lineSpacing: 1, lyricGap: 0, partSpacing: 0, measuresPerLine: 2, ...style }).execute()
    mount(i, d.toXML())
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const ys = all('text.note-lyric')
      .filter((e) => e.textContent === '间')
      .map((e) => Math.round(e.getBoundingClientRect().y * 10) / 10)
    const rows = [...new Set(ys)].sort((a, b) => a - b)
    return { y: rows[0], step: rows[1] - rows[0], rows: rows.length }
  }
  const base = await read({}),
    big = await read({ lineSpacing: 1.5 }),
    tight = await read({ lineSpacing: 0.8 }),
    gap = await read({ lyricGap: 16 })
  const part = [9, 12].includes(i) ? await read({ partSpacing: 25 }) : null
  return {
    i,
    base,
    big,
    tight,
    gap,
    part,
    ok:
      base.rows > 1 &&
      big.step > base.step + 1 &&
      tight.step <= base.step + 1 &&
      gap.y > base.y + 5 &&
      (!part || part.step > base.step),
  }
}
await withEditor(async ({ folder, evaluate }) => {
  const results = []
  for (let i = 0; i < 15; i++) {
    const row = await evaluate('(' + test + ')(' + i + ')')
    results.push(row)
    if (!row.ok) console.log(row)
  }
  writeFileSync(folder + '/spacing.json', JSON.stringify(results))
  assert.ok(results.every((r) => r.ok))
})
