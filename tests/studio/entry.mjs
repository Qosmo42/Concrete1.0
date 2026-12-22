import assert from 'node:assert/strict'
const { browser, server } = globalThis.testHost
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const first = (s) => page.locator(s).first()
const click = (s) => first(s).click()
const text = (t) => page.getByText(t, { exact: true }).first().click()
const key = (k) => page.keyboard.press(k)
async function create(i) {
  await page.goto(server + '/apps/playground/')
  await page.locator('button[data-kind]').nth(i).click()
  await first('.editor-toolbar').waitFor()
}
async function save() {
  await click('button[title="保存"]')
  return page.evaluate(() => JSON.parse(localStorage.getItem('scorefold.library.v1'))[0].xml)
}
try {
  for (const kind of [0, 1]) {
    await create(kind)
    for (const k of 'aa2a1a') await key(k)
    const columns = await page.locator('[data-measure-id]').evaluateAll((ms) =>
      ms.slice(0, 2).map((m) =>
        [...m.querySelectorAll('.note-degree,.note-extra-line')].map((e) => {
          const r = e.getBoundingClientRect()
          return r.left + r.width / 2
        }),
      ),
    )
    for (const xs of columns) {
      assert.equal(xs.length, 4)
      const step = (xs[3] - xs[0]) / 3
      assert(step > 10 && xs.every((x, i) => Math.abs(x - xs[0] - step * i) < 1), JSON.stringify(xs))
    }
  }
  for (const kind of [3, 5, 6, 7]) {
    await create(kind)
    for (const k of '2aa1a') await key(k)
    const gaps = await page.locator('.tab-sustain-dash').evaluateAll((marks) =>
      marks.map((mark) => {
        const y = Number(mark.getAttribute('y1'))
        const lines = Array.from(mark.closest('[data-measure-id]').querySelectorAll('.tab-line'))
          .filter((line) => line.getAttribute('y1') === line.getAttribute('y2'))
          .map((line) => Number(line.getAttribute('y1')))
        return lines.some(v => v < y) && lines.some(v => v > y) && lines.every(v => Math.abs(v-y) > 2)
      }),
    )
    assert.deepEqual(gaps, [true, true, true, true, true])
  }
  await create(0)
  for (let i = 0; i < 168; i++) await key('a')
  assert.equal(await page.locator('.score-note').count(), 168)
  await click('button[title="布局"]')
  await text('分行')
  await text('+ 添加分行规则')
  await first('.style-line-row input[type=number]').fill('3')
  await first('.style-line-row input[type=color]').fill('#edf7ff')
  await first('.style-line-row select').selectOption('equal')
  await click('button[title="布局"]')
  assert.equal(await first('.score-system-band').getAttribute('fill'), '#edf7ff')
  await create(0)
  for (let i = 0; i < 32; i++) await key('a')
  assert.equal(await page.locator('[data-measure-id]').count(), 8)
  await key('a')
  assert.equal(await page.locator('.score-note').count(), 33)
  await text('文本')
  for (const word of ['甲乙', '丙丁']) {
    await click('[title="智能歌词"]:visible')
    await first('textarea.popup-textarea').fill(word)
    await text('自动匹配输入')
  }
  const xml = await save()
  for (const word of '甲乙丙丁') assert(xml.includes('>' + word + '<'))
  await key('Control+z')
  const undone = await save()
  assert(undone.includes('>甲<') && !undone.includes('>丙<'))
  await key('Control+Shift+z')
  assert((await save()).includes('>丙<'))
  await click('.studio-back')
  await click('.sf-file button')
  await first('.editor-toolbar').waitFor()
  assert((await save()).includes('>丁<'))
  await create(4)
  await key('a')
  await key('a')
  assert.equal(await page.locator('.melody-note-hit').count(), 2)
  await create(2)
  await click('[title="布局"]')
  await page.getByLabel('每行小节').first().fill('4')
  await click('[title="布局"]')
  await key('Escape')
  await click('.chord-cell-hit')
  await click('.chord-all-btn')
  const buttons = page.locator('.chord-grid button')
  assert.equal(await buttons.count(), 65)
  for (let j = 0; j < 30; j++) await buttons.nth(j).click()
  const rows = await page.locator('.note-chord-box rect').evaluateAll(boxes =>
    new Set(boxes.map(box => box.getAttribute('y'))).size)
  assert.equal(rows, 2, 'Long chord names must respect a fixed four-bar row')
  await page.setViewportSize({ width: 375, height: 620 })
  await buttons.last().click()
  const box = await first('.chord-panel-shell').boundingBox()
  assert(box.y >= 0 && box.y + box.height <= 620 && box.x + box.width <= 375, JSON.stringify(box))
  // Exercise tie semantics independently of the UI actions above.
  await page.goto(server + '/tests/studio/score.html')
  await page.waitForFunction(() => !!window.qa)
  const verses = await page.evaluate(() => {
    const d = qa.ScoreDocument.fromXML(qa.newScoreXml('jianpu'))
    let prev
    for (let i = 0; i < 4; i++) {
      const cmd = d.insertNote(
        d.measuresList()[0].id,
        prev,
        { step: 'C', alter: 0, octave: 4, type: 'quarter' },
        !prev,
        i === 2 ? 'rest' : 'note',
        1,
        null,
      )
      cmd.execute()
      prev = cmd.resultId
    }
    const notes = d.allNotes()
    d.toggleConnection(notes[0].id, 'tie').execute()
    d.smartLyricMatch('甲乙').execute()
    d.smartLyricMatch('丙丁').execute()
    const snapshot = () => d.allNotes().map((n) => n.lyricLines.filter(Boolean).join(''))
    const before = snapshot()
    const replace = d.smartLyricMatch('新', true)
    replace.execute()
    const reset = snapshot()
    replace.undo()
    return { before, reset, after: snapshot() }
  })
  assert.deepEqual(verses.before, ['甲丙', '', '', '乙丁'])
  assert.deepEqual(verses.reset, ['新', '', '', ''])
  assert.deepEqual(verses.after, verses.before)
  await page.setViewportSize({ width: 1440, height: 900 })
  await create(3)
  for (const fret of [5, 5, 7]) await page.locator('.fretboard-cell').nth(fret).click()
  await text('记号')
  await page.locator('.studio-mark-group-tab').nth(2).click()
  await click('.score-note')
  await click('.studio-mark-items button[title="击弦"]')
  assert.match(await first('.studio-status-toast').innerText(), /同弦同品/)
  assert.equal(await page.locator('.tab-artic-arc').count(), 0)
  await page.locator('.score-note').nth(1).click()
  await click('.studio-mark-items button[title="击弦"]')
  assert.equal(await page.locator('.tab-artic-arc').count(), 1)
  await click('.score-note')
  await click('.studio-mark-items button[title="切音"]')
  const dot = await first('.tab-cut-dot').boundingBox()
  const fret = await first('.tab-fret').boundingBox()
  assert(dot.y + dot.height < fret.y)
  // Postfix edits must hit the note just entered even while later tuplet slots are rests.
  await create(0)
  for (const [duration, ratio, keys] of [['4', '3代2', 'dgwj'], ['5', '5代4', 'd]g]wj]d]]g]]w']]) {
    await key(duration)
    await click('button[title="多连音"]:visible')
    await click('button[title="' + ratio + '"]:visible')
    for (const k of keys) await key(k)
  }
  const pitches = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    return [...doc.querySelectorAll('pitch')].map(p =>
      ['step', 'alter', 'octave'].map(tag => p.querySelector(tag)?.textContent || '0').join(''))
  }, await save())
  assert.deepEqual(pitches, ['E04', 'G14', 'B04', 'E05', 'G15', 'B05', 'E06', 'G16'])
  await create(10)
  const pads = page.locator('.percussion-pad')
  assert.equal(await pads.count(), 17)
  for (const pad of await pads.all()) await pad.click()
  const kit = await save()
  const midi = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const offsets = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
    return [...doc.querySelectorAll('pitch')].map(p => {
      const value = key => p.querySelector(key)?.textContent
      return 12 * (1 + Number(value('octave'))) + offsets[value('step')] + Number(value('alter') || 0)
    })
  }, kit)
  assert.deepEqual(midi, [36, 38, 37, 42, 46, 41, 45, 48, 49, 51, 44, 35, 47, 53, 54, 56, 52])
  const steps = await page.evaluate(() => {
    const lines = [...document.querySelectorAll('.staff-line')].slice(0, 5).map(l => Number(l.getAttribute('y1')))
    const bottom = Math.max(...lines)
    const half = (bottom - Math.min(...lines)) / 8
    return [...document.querySelectorAll('.staff-head ellipse')].slice(0, 2).map(n => (bottom - Number(n.getAttribute('cy'))) / half)
  })
  assert.deepEqual(steps, [1, 5])
  await create(0)
  await click('[title="快捷键设置"]')
  await page.locator('.studio-sd-search').fill('四分音符')
  const binding = first('.studio-sd-row button')
  assert.equal(await binding.innerText(), '3')
  await binding.click()
  await key('a')
  assert.match(await first('.studio-sd-sub').innerText(), /占用/)
  await key('q')
  assert.equal(await binding.innerText(), 'Q')
  await click('.studio-sd-custom')
  await create(0)
  for (const k of '4aqs') await key(k)
  assert.deepEqual(await page.evaluate(xml => Array.from(new DOMParser().parseFromString(xml, 'application/xml')
    .querySelectorAll('note > type'), el => el.textContent), await save()), ['eighth', 'quarter'])
  await click('[title="快捷键设置"]')
  await text('恢复默认')
  await click('.studio-sd-custom')
  assert.deepEqual(errors, [])
} finally {
  await page.close()
}
