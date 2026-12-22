import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { browser, server } = globalThis.testHost
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
try {
  for (const [kind, bars, breaks] of [[9, 2, [3, 5, 7]], [0, 4, [5]]]) {
    await page.goto(server + '/apps/playground/')
    await page.locator('button[data-kind]').nth(kind).click()
    await page.locator('[title="布局"]').first().click()
    await page.getByLabel('每行小节').first().fill(String(bars))
    await page.getByText('分行', { exact: true }).first().click()
    for (const number of breaks) {
      await page.getByText('+ 添加分行规则', { exact: true }).click()
      const row = page.locator('.style-line-row').last()
      await row.locator('input[type=number]').fill(String(number))
      await row.locator('input[type=checkbox]').first().check()
    }
    await page.locator('[title="布局"]').first().click()
    if (kind === 0) {
      await page.locator('[title="设置"]').first().click()
      await page.getByText('声部与谱式', { exact: true }).click()
      await page.getByText('+ 添加声部', { exact: true }).click()
      await page.locator('[title="设置"]').first().click()
    }
    await page.locator('button[title="菜单"]').click()
    const download = page.waitForEvent('download')
    await page.locator('.sf-files').getByText('PDF', { exact: true }).click()
    const pdf = readFileSync(await (await download).path(), 'latin1')
    assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length, breaks.length + 1, 'One page break per system')
  }
} finally {
  await page.close()
}
