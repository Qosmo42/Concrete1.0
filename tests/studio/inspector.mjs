import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const { browser, server } = globalThis.testHost
const page = await browser.newPage()
page.setDefaultTimeout(6000)
const folder = 'artifacts/studio/inspector'
mkdirSync(folder, { recursive: true })
try {
  await page.goto(server + '/tests/studio/score.html')
  await page.waitForFunction(() => !!window.qa)
  for (const width of [1440, 360, 320]) {
    await page.setViewportSize({ width, height: 850 })
    for (const index of [0, 4, 9, 10]) {
      await page.evaluate((i) => {
        qa.mount(i, qa.newScoreXml(qa.kinds[i]))
        qa.press('.studio-topbar button', '设置')
        document.querySelectorAll('.sf-settings details').forEach((el) => (el.open = true))
        qa.press('.part-panel .part-tabs:first-child button', 1)
      }, index)
      const drawer = page.locator('.studio-drawer')
      await drawer.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)).then(() => true))
      const errors = await drawer.evaluate((el) => {
        const problems = []
        for (const n of el.querySelectorAll(
          '.sf-section-body,.advanced-row,.part-props,.annotation-add,.style-font-row,.annotation-row,.part-tabs,button',
        )) {
          if (n.clientWidth && n.scrollWidth > n.clientWidth + 2)
            problems.push([n.className, n.textContent.slice(0, 20), n.scrollWidth, n.clientWidth])
        }
        const meters = Array.from(el.querySelectorAll('.sf-meter input')).map(
          (n) => n.getBoundingClientRect().left,
        )
        if (new Set(meters).size > 1) problems.push(meters)
        return problems
      })
      console.log(width, index, errors)
      assert.deepEqual(errors, [])
      if (index === 4 && width !== 320) {
        await page.setViewportSize({
          width,
          height: Math.ceil(await drawer.evaluate((e) => e.scrollHeight)) + 180,
        })
        await drawer.screenshot({ path: folder + '/' + width + '.png' })
        await page.setViewportSize({ width, height: 850 })
      }
    }
  }
} finally {
  await page.close()
}
