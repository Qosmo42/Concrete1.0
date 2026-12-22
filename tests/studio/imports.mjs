import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
const { server, browser } = globalThis.testHost
const page = await browser.newPage()
page.setDefaultTimeout(8000)
const external = []
await page.route('https://example.invalid/**', (r) => {
  external.push(r.request().url())
  return r.abort()
})
try {
  await page.goto(server + '/tests/studio/score.html')
  await page.waitForFunction(() => !!window.qa)
  const source = await page.evaluate(() => {
    const doc = qa.ScoreDocument.fromXML(qa.newScoreXml('grand'))
    doc.setScoreInfo({ title: '导入验收' }).execute()
    doc.setStyle({ watermarkImage: 'https://example.invalid/watermark.png' }).execute()
    qa.mount(0, qa.newScoreXml('jianpu'))
    return doc.toXML()
  })
  const upload = async (entries) => {
    const file = page.locator('input[type=file][accept*=".mxl"]').first()
    await file.setInputFiles({
      name: 'fixture.mxl',
      mimeType: 'application/vnd.recordare.musicxml',
      buffer: Buffer.from(zipSync(entries)),
    })
  }
  const container = strToU8(
    "<container><rootfiles><rootfile full-path='scores/title.musicxml'/></rootfiles></container>",
  )
  const archive = { 'META-INF/container.xml': container, 'scores/title.musicxml': strToU8(source) }
  await upload(archive)
  await page.waitForFunction(() => document.querySelector('.score-canvas>svg')?.textContent.includes('导入验收'))
  const current = () =>
    page.evaluate(() => {
      const s = qa.save().score
      return [s.title, s.style.watermarkImage]
    })
  const saved = ['导入验收', 'https://example.invalid/watermark.png']
  assert.deepEqual(await current(), saved)
  await upload({ 'META-INF/container.xml': container })
  await page
    .locator('.studio-status-toast')
    .filter({ hasText: /导入失败.*没有找到乐谱/ })
    .waitFor()
  assert.deepEqual(await current(), saved)
  await upload({ 'score.xml': new Uint8Array(8000001) })
  await page
    .locator('.studio-status-toast')
    .filter({ hasText: /导入失败.*超过/ })
    .waitFor()
  assert.deepEqual(await current(), saved)
  assert.deepEqual(external, [])
  await page.locator('.studio-topbar [title="布局"]').click()
  await page.getByRole('button', { name: '水印', exact: true }).click()
  await Promise.all([
    page.waitForRequest('https://example.invalid/watermark.png'),
    page.getByText('本次允许加载外部水印').click(),
  ])
  await page.waitForFunction(() => !!document.querySelector('.score-canvas image'))
  assert.ok(external.length)
} finally {
  await page.close()
}
