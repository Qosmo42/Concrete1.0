import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const { browser, server } = globalThis.testHost
const page = await browser.newPage({ viewport: { width: 1440, height: 930 } })
const errors = []
const dir = 'artifacts/studio/workspace'
mkdirSync(dir, { recursive: true })
page.setDefaultTimeout(8000)
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text().slice(0, 120))
})
try {
  await page.goto(process.env.PLAYGROUND_URL || server + '/apps/playground/', { waitUntil: 'networkidle' })
  const cards = page.locator('button[data-kind]')
  await cards.first().waitFor()
  assert.equal(await cards.count(), 15)
  await page.screenshot({ path: dir + '/home.png' })
  for (let i = 0; i < 15; i++) {
    const kind = await cards.nth(i).getAttribute('data-kind')
    await page.locator('.sf-name').fill('QA ' + kind)
    await cards.nth(i).click()
    await page.locator('.editor-studio .editor-toolbar').waitFor()
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await page.screenshot({ path: dir + '/' + kind + '.png' })
    const bad = await page.evaluate(() =>
      Array.from(document.querySelectorAll('*'))
        .filter((el) => el.textContent === 'NaN')
        .map((e) => e.outerHTML.slice(0, 120)),
    )
    assert.deepEqual(bad, [], kind)
    await page.locator('button[title="保存"]').first().click()
    await page.locator('.studio-back').click()
    await cards.first().waitFor()
    assert.equal(await page.locator('.sf-file').count(), i + 1)
    assert.equal(await page.locator('.sf-file button').first().textContent(), 'QA ' + kind)
  }
  await page.reload()
  await page.locator('.sf-file button').first().click()
  await page.locator('.editor-toolbar').waitFor()
  await page.locator('.studio-back').click()
  await cards.first().waitFor()
  assert.equal(await page.locator('.sf-file').count(), 15)
  for (const row of await page.locator('.sf-file button:first-child').allTextContents()) {
    await page.getByRole('button', { name: row, exact: true }).click()
    await page.locator('.editor-toolbar').waitFor()
    await page.locator('.studio-back').click()
    await cards.first().waitFor()
  }
  const original = await page.evaluate(() => JSON.parse(localStorage.getItem('scorefold.library.v1')))
  await page.locator('.sf-file button').first().click()
  await page
    .locator('input[type=file][accept*=".xml"]')
    .first()
    .setInputFiles({
      name: 'import.musicxml',
      mimeType: 'application/xml',
      buffer: Buffer.from(original[1].xml),
    })
  await page.locator('.score-canvas').getByText(original[1].title, { exact: true }).first().waitFor()
  await page.locator('.studio-preview').click()
  await page.locator('button[title="分享"]').click()
  await page.getByText('生成分享链接').click()
  const link = await page.locator('.share-url input').inputValue()
  await page.locator('.share-head button').click()
  await page.locator('.pv-back').click()
  await cards.first().waitFor()
  assert.equal(await page.locator('.sf-file').count(), 16)
  await page.goto(link)
  await page.reload()
  await page.locator('.studio-previewing').waitFor()
  assert.equal(await page.locator('.pv-edit-btn').count(), 0)
  await page.locator('.pv-back').click()
  await cards.first().waitFor()
  assert.equal(await page.locator('.sf-file').count(), 16)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const kind of ['jianpu', 'grand', 'guitar-finger', 'drum-kit']) {
    await page.locator('[data-kind="' + kind + '"]').click()
    const frame = page.locator('.score-zoom')
    await frame.waitFor()
    const rect = await frame.boundingBox()
    assert.ok(rect.height > 80 && rect.width <= 390 && rect.x >= 0, kind + JSON.stringify(rect))
    await page.screenshot({ path: dir + '/narrow-' + kind + '.png' })
    await page.locator('.studio-back').click()
    await cards.first().waitFor()
  }
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(0, 240))
  await page.screenshot({ path: dir + '/fail.png' })
  throw e
} finally {
  await page.close()
}
