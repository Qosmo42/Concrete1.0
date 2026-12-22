import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const { browser, server } = globalThis.testHost
const page = await browser.newPage()
page.setDefaultTimeout(8000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const url = process.env.PLAYGROUND_URL || server + '/apps/playground/'
const dir = 'artifacts/studio/site'
mkdirSync(dir, { recursive: true })
try {
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(url + '?home')
    await page.waitForSelector('.vs-show img')
    await page.waitForFunction(() => document.querySelector('.vs-show img')?.naturalWidth)
    await page.screenshot({ path: dir + '/home-' + width + '.png', fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.selectOption('select', 'guitar-song')
    await page.waitForFunction(() => document.querySelector('img[alt^="吉他弹唱"]')?.naturalWidth)
    await page.getByText('开发文档').click()
    await page.waitForSelector('.directory')
    await page.fill('[aria-label="查找接口"]', 'mountStudio')
    assert.equal(await page.locator('.methods>div').count(), 1)
    await page.fill('[aria-label="查找记号"]', '断音')
    assert.ok((await page.locator('#symbols .results>div').count()) > 0)
    await page.selectOption('[aria-label="谱型"]', '9')
    await page.screenshot({ path: dir + '/reference-' + width + '.png', fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByText('新建钢琴大谱表').click()
    await page.waitForSelector('.studio-topbar')
    await page.locator('.studio-topbar [title="设置"]').first().click()
    await page.waitForSelector('.sf-settings')
    assert.equal(await page.locator('.sf-settings input').first().inputValue(), '钢琴大谱表')
  }
  assert.deepEqual(errors, [])
} finally {
  await page.close()
}
