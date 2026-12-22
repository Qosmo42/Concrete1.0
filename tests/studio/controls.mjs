import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const { browser, server } = globalThis.testHost
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
const folder = 'artifacts/studio/controls'
mkdirSync(folder, { recursive: true })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.setDefaultTimeout(5000)
const el = (css) => page.locator(css)
const button = (title) => el('button[title="' + title + '"]:visible').first()
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' })
}
const tab = (name) => page.getByRole('tab', { name, exact: true }).click()
async function checkAccess() {
  const blocked = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.studio-topbar button:not(:disabled),.toolbar-tabs button'))
      .filter((b) => {
        const r = b.getBoundingClientRect()
        return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
      .map((b) => b.title || b.innerText)
  })
  assert.deepEqual(blocked, [])
}
try {
  await page.goto(server + '/tests/studio/score.html')
  await page.waitForFunction(() => !!window.qa)
  await page.evaluate(() => qa.setup(0, 'tuple'))
  const frame = el('.score-zoom')
  await checkAccess()
  await shot('numbered')
  const initialHeight = (await frame.boundingBox()).height
  await button('收起输入区').click()
  assert.ok((await frame.boundingBox()).height > initialHeight + 60)
  await button('展开输入区').click()
  await button('电脑键盘（键帽标字母）').click()
  await el('.ck-panel').waitFor()
  await shot('typing')
  await button('钢琴键盘（88 键全宽）').click()
  await el('.vk-full').waitFor()
  await tab('和弦')
  await el('.chord-panel-shell').waitFor()
  await shot('chords')
  await button('关闭和弦面板').click()
  await el('.chord-panel-shell').waitFor({ state: 'hidden' })
  await tab('记号')
  await el('.studio-mark-group-tab').filter({ hasText: '琵琶' }).click()
  await el('.studio-mark-items button').last().scrollIntoViewIfNeeded()
  await shot('marks')
  await tab('音符')
  assert.equal(await el('[title="高级功能"],[title="字体"]').count(), 0)
  await button('菜单').click()
  await el('.sf-files').waitFor()
  assert.equal(await el('.studio-drawer.open').count(), 0)
  await shot('files')
  const download = page.waitForEvent('download')
  await el('.sf-files').getByText('MusicXML').click()
  assert.match((await download).suggestedFilename(), /\.(musicxml|xml)$/i)
  await el('.sf-files').waitFor({ state: 'hidden' })
  await button('菜单').click()
  await button('设置').click()
  await el('.sf-settings').waitFor()
  assert.equal(await el('.sf-files:visible,.style-panel:visible').count(), 0)
  await shot('settings')
  assert.equal(await el('.sf-settings').getByText('智能歌词匹配').count(), 0)
  await el('.sf-settings').getByText('校对与量化', { exact: true }).click()
  await el('.sf-settings').getByText('检查 MusicXML 回读').click()
  await el('.sf-settings [role=status]').waitFor()
  await el('.studio-drawer-head').scrollIntoViewIfNeeded()
  await button('布局').click()
  await el('.style-panel').waitFor()
  assert.equal(await el('.sf-settings:visible').count(), 0)
  await shot('layout')
  await el('.sf-layout-tabs').getByText('字体').click()
  await el('.style-fonts').waitFor()
  await shot('type')
  await el('.sf-layout-tabs').getByText('水印').click()
  assert.equal(await el('.style-panel input[type=checkbox]:visible').count(), 1)
  await page.keyboard.press('Escape')
  await el('.studio-drawer.open').waitFor({ state: 'hidden' })
  for (const width of [1280, 1125, 960, 820, 680, 390, 360]) {
    await page.setViewportSize({ width, height: 820 })
    await checkAccess()
  }
  for (const title of ['菜单', '设置', '布局']) {
    await button(title).click()
    const panel = el(title === '菜单' ? '.sf-files' : '.studio-drawer.open')
    await panel.waitFor()
    await shot('mobile-' + title)
    assert.ok(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), title)
    await page.keyboard.press('Escape')
  }
  await button('查看右侧工具').click()
  await page.waitForFunction(() => document.querySelector('.editor-toolbar').scrollLeft > 100)
  await button('查看左侧工具').waitFor()
  await tab('小节')
  assert.equal(await el('.editor-toolbar').evaluate((e) => e.scrollLeft), 0)
  await tab('音符')
  await button('多连音').click()
  const box = await el('.popup-panel').boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 360)
  assert.equal(await el('.popup-tuplet-grid button').count(), 11)
  assert.ok(await el('.popup-panel').evaluate((e) => e.scrollWidth <= e.clientWidth))
  await shot('mobile-tuplet')
  await el('.popup-head button').click()
  for (const [panel, trigger] of [
    ['音符', '曲中变调'],
    ['小节', '曲中变拍'],
    ['小节', '反复术语'],
  ]) {
    await tab(panel)
    await button(trigger).click()
    await el('.popup-panel').waitFor()
    assert.ok(await el('.popup-panel').evaluate((e) => e.scrollWidth <= e.clientWidth), trigger)
    await page.keyboard.press('Escape')
    await el('.popup-panel').waitFor({ state: 'hidden' })
  }
  await tab('音符')
  await button('缩小').click()
  await button('恢复原始大小').click()
  await button('适应宽度').click()
  assert.ok((await el('.score-zoom-frame').boundingBox()).width <= 360)
  await shot('mobile-fit')
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.evaluate(() => qa.setup(9, 'tuple'))
  await page.mouse.move(0, 0)
  await shot('grand')
  assert.deepEqual(errors, [])
} catch (error) {
  await shot('failure')
  throw error
} finally {
  await page.close()
}
