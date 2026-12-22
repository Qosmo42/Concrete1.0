import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const baseline = JSON.parse(readFileSync('tests/validated-jianpu.json', 'utf8'))

// Port the original score.html cases to the standalone public component.
// read() reopens the actual XML emitted by onChange.
export async function checkNotation(page) {
  await page.setViewportSize({ width: 1360, height: 880 })
  await page.goto('http://127.0.0.1:5190/tests/notation.html')
  await page.waitForFunction(() => !!window.start)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const setup = (mode, kind = 'jianpu') => page.evaluate((args) => window.start(args), [mode, kind])
  const read = () => page.evaluate(() => window.read())
  const notes = async (i = 1) => (await read())[i].notes
  const undo = () => page.getByTitle('撤销').click()
  const select = () => page.locator('.sf-note').first().click()
  const bar = (i) => page.locator('[data-bar="' + i + '"] .sf-empty').click()
  const results = {}
  for (const [key, expected] of Object.entries(baseline)) {
    const [kind, mode, arg] = key.split(':')
    await setup(mode, kind)
    let result
    if (mode === 'meter') {
      await bar(1)
      await click('小节')
      await click(arg.slice(0, -1))
      await click(arg.endsWith('单') ? '只变一小节' : '持续到结尾')
      assert((await read()).every((m) => m.meter === '4/4'))
      await click('应用拍号')
      const after = [(await read()).map((m) => m.meter)]
      await undo()
      result = { after, undo: (await read()).every((m) => m.meter === '4/4') }
    } else if (mode === 'ending') {
      await bar(1)
      await click('小节')
      await page.getByLabel('房号长度').fill('2')
      await page.getByLabel('封口').setChecked(arg === 'true')
      await click('应用房号')
      result = (await read()).map((m) => m.ending).filter(Boolean)
      assert.equal(await page.locator('.sf-ending').count(), 2)
      assert.equal(await page.locator('.sf-ending[data-closed=true]').count(), Number(arg === 'true'))
    } else if (mode === 'mark') {
      await select()
      await click('记号')
      if (arg === '下移') await click('颤音')
      if (arg === '改颜色' || arg === '改大小') {
        await page
          .getByLabel(arg === '改颜色' ? '记号颜色' : '记号大小')
          .fill(arg === '改颜色' ? '#c02142' : '1.3')
      } else await click(arg === '删除' ? '删除记号' : arg)
      const [n] = await notes()
      await undo()
      const [u] = await notes()
      result = {
        order: n.ornaments,
        styles: n.ornamentStyles,
        undo: u.ornaments.join() === 'accent,trill' && !Object.keys(u.ornamentStyles || {}).length,
      }
    } else {
      if (mode === 'tuple') await select()
      else await page.getByTitle('十六分音符').click()
      await page.locator('summary').click()
      await click(arg)
      const [a, b] = arg.split('代').map(Number)
      const ratio = (n) => n.tuplet?.actual === a && n.tuplet.normal === b
      const beats = (ns) => ns.reduce((sum, n) => sum + n.duration / n.divisions, 0)
      const group = page.locator('.sf-tuplet')
      assert.equal(await group.locator('.sf-bracket').textContent(), String(a))
      const span = await group.locator('.sf-note').count()
      assert.equal(span, a)
      if (mode === 'tuple') {
        const ns = await notes()
        if (a === 11) {
          await page.screenshot({ path: 'artifacts/tuplet.png' })
          for (let j = 0; j < 11; j++) {
            await group.locator('.sf-note').nth(j).click()
            assert.equal(await group.locator('.sf-note').nth(j).getAttribute('aria-pressed'), 'true')
          }
        }
        await undo()
        const original = await notes()
        result = {
          n: ns.length,
          beats: beats(ns),
          ratio: ns.every(ratio),
          span,
          undo: original.length === 1 && !original[0].tuplet,
        }
      } else {
        const blank = await notes(0)
        for (let j = 0; j < a; j++) await page.keyboard.press('1')
        const filled = await notes(0)
        for (let j = 0; j < a; j++) await page.keyboard.press('Control+z')
        const restored = await notes(0)
        await page.keyboard.press('Control+z')
        const original = await notes(0)
        for (let j = 0; j <= a; j++) await page.keyboard.press('Control+Shift+z')
        const ok = (ns) => ns.length === a && ns.every((n) => ratio(n) && n.kind === 'note' && n.type === '16th')
        result = {
          blank: blank.filter((n) => n.tuplet && n.kind === 'rest').length === a,
          filled: ok(filled),
          beats: beats(filled),
          undo: restored.filter((n) => n.tuplet && n.kind === 'rest').length === a && original.length === 0,
          redo: ok(await notes(0)),
          n: filled.length,
        }
      }
    }
    results[key] = result
    writeFileSync('artifacts/jianpu.json', JSON.stringify(results, null, 2))
    assert.deepEqual(result, expected, key)
  }
  assert.equal(Object.keys(results).length, 66)
  console.log('Standalone jianpu baseline 66/66')

  for (const [i, label] of ['升号', '降号', '还原号', '重升', '重降'].entries()) {
    await setup('tuple')
    await select()
    await page.getByTitle(label).click()
    const note = (await notes())[0]
    assert.equal(note.accidentalDisplay, ['#', 'b', 'natural', '##', 'bb'][i])
    assert.equal(note.alter, [1, -1, 0, 2, -2][i])
    await page.getByTitle(label).click()
    assert.equal((await notes())[0].accidentalDisplay, '')
  }
  for (const [i, label] of ['全', '二分', '四分', '八分', '十六分', '三十二分', '六十四分'].entries()) {
    await setup('blank')
    await page.getByTitle(label + '音符', { exact: true }).click()
    await page.keyboard.press('0')
    const [n] = await notes(0)
    assert.equal(n.duration / n.divisions, 4 / 2 ** i)
  }
  await setup('tuple')
  await select()
  await click('和弦')
  await page.locator('select[name=quality]').selectOption('maj7')
  await page.locator('select[name=bass]').selectOption('E')
  await click('写入和弦')
  assert.equal((await notes())[0].chordSymbol, 'Cmaj7/E')
  await click('功能简谱 · 级数')
  assert.equal((await notes())[0].chordSymbol, '1maj7/3')
  assert.equal(await page.locator('.sf-chord').textContent(), '1maj7/3')
  await page.screenshot({ path: 'artifacts/harmony.png' })
  await undo()
  assert.equal((await notes())[0].chordSymbol, 'Cmaj7/E')
  await click('清空和弦')
  assert.equal((await notes())[0].chordSymbol, '')
  await setup('blank')
  await click('小节')
  await click('插入小节')
  assert.equal((await read()).length, 9)
  await click('删除小节')
  assert.equal((await read()).length, 8)
  await undo()
  assert.equal((await read()).length, 9)
  for (const label of ['重复开始', '重复结束', '双向重复', '段落线', '结束线', '小节线']) {
    await click(label)
    const style = (await read())[1].barline?.style
    assert.equal(
      style,
      {
        重复开始: 'repeat-left',
        重复结束: 'repeat-right',
        双向重复: 'repeat-both',
        段落线: 'double',
        结束线: 'light-heavy',
        小节线: undefined,
      }[label],
    )
  }
  await setup('tuple')
  const header = await page.evaluate(() => checkHeader())
  await click('小节')
  await click('删除小节')
  assert.deepEqual(
    await page.evaluate(() => checkHeader()),
    header,
    'first-measure deletion must preserve the score header',
  )

  await undo()
  assert.equal((await read()).length, 8)
  assert.deepEqual(await page.evaluate(() => checkHeader()), header)
  await page.getByTitle('重做').click()
  assert.deepEqual(await page.evaluate(() => checkHeader()), header)
  const [survivor] = await notes(0)
  assert.equal(survivor.duration / survivor.divisions, 0.25)
  await setup('blank')
  await bar(1)
  await click('小节')
  await click('6/8')
  await click('持续到结尾')
  await click('应用拍号')
  await bar(0)
  await click('删除小节')
  assert.equal((await read())[0].meter, '6/8')
  await undo()
  assert.deepEqual(
    (await read()).slice(0, 2).map((m) => m.meter),
    ['4/4', '6/8'],
  )
  await setup('tuple')
  await select()
  await page.getByTitle('重降').click()
  await page.getByText('颤音', { exact: false }).first().click()
  await click('小节')
  await click('6/8')
  await click('应用拍号')
  await click('重复结束')
  await click('应用房号')
  await page.screenshot({ path: 'artifacts/measure.png' })
  const download = page.waitForEvent('download')
  await click('导出')
  const path = await (await download).path()
  await setup('blank')
  await page.locator('input[type=file]').setInputFiles(path)
  await page.waitForSelector('.sf-ending')
  assert.equal((await read())[1].meter, '6/8')
  assert.equal((await notes())[0].alter, -2)
  assert.equal((await read())[1].barline.style, 'repeat-right')
  assert.equal((await read())[1].ending.label, '1.')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'artifacts/mobile-measure.png' })
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  console.log('Accidentals, durations, harmony, barlines, first-bar undo / redo OK')
}
