import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const out = 'artifacts/engines'
mkdirSync(out, { recursive: true })
const vite = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 5193, strictPort: true, hmr: false },
  logLevel: 'error',
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'fflate'] },
})
const result = {}
try {
  await vite.listen()
  for (const engine of [chromium, firefox, webkit]) {
    const name = engine.name()
    if (process.argv.length > 2 && !process.argv.includes(name)) continue
    const row = (result[name] = { cases: [], errors: [] })
    let browser
    try {
      browser = await engine.launch(
        name === 'chromium' && process.platform === 'darwin' ? { channel: 'chrome' } : {},
      )
      row.version = browser.version()
      const page = await browser.newPage({ viewport: { width: 1280, height: 840 } })
      page.on('pageerror', (e) => row.errors.push(e.message))
      page.setDefaultTimeout(10000)
      await page.goto('http://127.0.0.1:5193/tests/engines.html')
      await page.waitForFunction(() => !!window.test)
      for (const kind of await page.evaluate(() => test.scoreKinds)) {
        const sample = await page.evaluate(async (kind) => {
          const title = '验收-' + kind
          const doc = test.ScoreDocument.fromXML(test.newScoreXml(kind, 32))
          doc.setScoreInfo({ title }).execute()
          const t = performance.now()
          const { xml, width, height } = await test.renderScoreSvg(doc.toXML())
          const svg = new DOMParser().parseFromString(xml, 'image/svg+xml')
          return {
            kind,
            width,
            height,
            ms: Math.round(performance.now() - t),
            valid:
              svg.documentElement.localName === 'svg' &&
              svg.documentElement.textContent.includes(title) &&
              !svg.querySelector('parsererror') &&
              !document.querySelector('.editor-card'),
          }
        }, kind)
        row.cases.push(sample)
        assert.ok(sample.valid && sample.width > 0 && sample.height > 0, JSON.stringify(sample))
      }
      await page.evaluate(() => {
        window.saves = {}
        window.first = test.mount('#app', '甲方窗口')
        window.second = test.mount('#peer', '乙方窗口')
      })
      await page.locator('#peer [title="设置"]').first().click()
      await page.locator('#peer .sf-settings input').first().fill('更新标题')
      await page.locator('#peer [title="设置"]').first().click()
      await page.keyboard.press('Control+s')
      const state = await page.evaluate(async () => {
        const a = await first.snapshot(),
          b = await second.snapshot()
        const saved = Object.keys(saves)
        const title = saves['#peer'] && test.ScoreDocument.fromXML(saves['#peer']).score.title
        first.destroy()
        first.destroy()
        second.destroy()
        return [
          a.xml.includes('甲方窗口'),
          b.xml.includes('更新标题'),
          saved,
          title,
          document.querySelectorAll('.editor-card').length,
        ]
      })
      assert.deepEqual(state, [true, true, ['#peer'], '更新标题', 0])
      row.isolation = true
      await page.setViewportSize({ width: 390, height: 850 })
      for (const kind of ['jianpu', 'grand', 'guitar-song', 'drum-kit']) {
        await page.evaluate((k) => {
          window.editor = test.mount('#app', '窄屏测试', k)
        }, kind)
        await page.locator('#app [title="设置"]').first().click()
        const drawer = page.locator('#app .studio-drawer.open')
        await drawer.waitFor()
        assert.ok(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        await page.screenshot({ path: out + '/' + name + '-' + kind + '.png', animations: 'disabled' })
        await page.evaluate(() => editor.destroy())
      }
      row.mobile = true
      await page.setViewportSize({ width: 1440, height: 900 })
      const large = await page.evaluate(async () => {
        const t = performance.now()
        const editor = test.mount('#app', '长谱', 'jianpu', 300)
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const ms = performance.now() - t
        document.querySelector('#app [title="保存"]').click()
        const bars = test.ScoreDocument.fromXML(saves['#app']).partsList()[0].measures.length
        editor.destroy()
        return { ms: Math.round(ms), bars }
      })
      assert.equal(large.bars, 300)
      row.large = large
      await page.close()
    } catch (e) {
      row.errors.push(e.message.slice(0, 500))
    } finally {
      await browser?.close()
    }
    console.log(name, row.version, row.cases.length, row.isolation, row.mobile, row.large, row.errors.slice(0, 2))
    if (row.errors.length) process.exitCode = 1
    writeFileSync(out + '/' + name + '.json', JSON.stringify(row, null, 2))
  }
} finally {
  await vite.close()
}
