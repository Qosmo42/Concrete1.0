import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const base = process.env.DOCS_ROOT || 'apps/playground/public'
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (/^\/developers\/score-images\/[a-z-]+\.png$/.test(path) && existsSync(join(base,path))) {
    res.writeHead(200, { 'Content-Type':'image/png' })
    return res.end(readFileSync(join(base,path)))
  }
  if (
    !['/developers/score', '/zh-CN/developers/score', '/music'].includes(path) ||
    !existsSync(join(base, path + '.html'))
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(readFileSync(join(base, path + '.html')))
})
if (!process.env.DOCS_ORIGIN) await new Promise((resolve) => server.listen(5197, '127.0.0.1', resolve))
const origin = process.env.DOCS_ORIGIN || 'http://127.0.0.1:5197'
const browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {})
mkdirSync('artifacts/docs', { recursive: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(6000)
  if (existsSync(join(base, 'music.html'))) {
    const music = readFileSync(join(base, 'music.html'), 'utf8')
    assert(music.includes('href="/developers/score"'))
  }
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 890 })
    await page.goto(origin + '/developers/score')
    const navigate = async (hash) => {
      if (width <= 850) await page.click('#menu')
      await page.locator('aside a[href="#' + hash + '"]').click()
      await page.waitForSelector('section[id="' + hash + '"]:visible')
    }
    await page.waitForSelector('#start:visible')
    assert.equal(await page.locator('.topic').count(), 20)
    assert.equal(await page.locator('article').count(), 192)
    assert.ok(
      await page.evaluate(() =>
        [...document.querySelectorAll('#directory div a')].every((a) => document.getElementById(a.hash.slice(1))),
      ),
    )

    assert.equal(await page.locator('#directory b').count(), 192)
    if (width === 1440) {
      const broken = await page.evaluate(() => {
        const failures = []
        for (const a of document.querySelectorAll('#directory div a')) {
          history.replaceState(null, '', a.hash)
          window.dispatchEvent(new HashChangeEvent('hashchange'))
          const item = document.getElementById(a.hash.slice(1))
          if (
            !item.offsetHeight ||
            !document.querySelector('#toc a[href="' + a.hash + '"]') ||
            item.getBoundingClientRect().top < 63 ||
            item.getBoundingClientRect().top >= innerHeight
          )
            failures.push(a.hash)
        }
        history.replaceState(null, '', location.pathname)
        window.dispatchEvent(new HashChangeEvent('hashchange'))
        return failures
      })
      assert.deepEqual(broken, [])
    }
    await page.screenshot({ path: 'artifacts/docs/en-' + width + '.png' })
    await navigate('api')
    await page.selectOption('#package', 'studio')
    await page.fill('#api-search', 'mountStudio')
    assert.equal(await page.locator('#directory b:visible').count(), 1)
    await page.click('#language')
    await page.waitForURL(/zh-CN.*#api$/)
    assert.equal(await page.inputValue('#package'), 'studio')
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    await page.fill('#api-search', '保存')
    await page.click('#directory a[href="#api-StudioProps.onSave"]')
    await page.waitForSelector('#api-callbacks:visible')
    await page.reload()
    await page.waitForSelector('article:target')
    assert.ok(
      await page
        .locator('article:target')
        .evaluate((el) => el.getBoundingClientRect().top >= 55 && el.getBoundingClientRect().top < innerHeight),
    )
    await page.keyboard.press('Control+k')
    await page.selectOption('#package', '')
    await page.fill('#api-search', '撤销')
    await page.click('#directory a[href="#api-History.undo"]')
    await page.waitForSelector('#api-history:visible')
    await page.click('#language')
    await page.waitForURL(/score.*#api-History.undo$/)
    await page.goto(origin + '/zh-CN/developers/score#core')
    await page.waitForSelector('#core:visible')
    await navigate('api')
    await page.screenshot({ path: 'artifacts/docs/catalog-' + width + '.png' })
    await navigate('api-lyrics')
    await page.screenshot({ path: 'artifacts/docs/lyrics-' + width + '.png' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await navigate('symbols')
    await page.selectOption('#kind', '3')
    await page.fill('#symbols-search', '击弦')
    assert.equal(await page.locator('#symbols-rows code').first().textContent(), 'gt19')
    await page.screenshot({ path: 'artifacts/docs/zh-' + width + '.png' })
    await page.click('#language')
    await page.waitForURL(/score\?.*#symbols$/)
    assert.equal(await page.inputValue('#kind'), '3')
    await page.fill('#symbols-search', 'Hammer-on')
    assert.equal(await page.locator('#symbols-rows code').first().textContent(), 'gt19')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.goto(origin + '/zh-CN/developers/score')
    await page.click('.manual-entry')
    await page.waitForSelector('#editor:visible')
    assert.equal(await page.locator('section.lesson').count(), 20)
    assert.ok(await page.locator('.exercise span').evaluateAll(cells => cells.every(cell => {
      const center = tag => {
        const box = cell.querySelector(tag).getBoundingClientRect()
        return box.x + box.width / 2
      }
      return Math.abs(center('kbd') - center('b')) < 1
    })))
    assert.equal(await page.locator('.lesson table').count(), 20)
    assert.equal(await page.locator('#tree details:not([hidden])').count(), 6)
    for (const locale of ['/zh-CN', '']) {
      await page.goto(origin + locale + '/developers/score#shortcuts')
      await page.waitForSelector('#shortcuts:visible')
      await page.screenshot({ path: 'artifacts/docs/keys-' + (locale ? 'zh-' : 'en-') + width + '.png' })
      await page.click('#shortcuts .screen button')
      await page.waitForSelector('#zoom[open] img')
      await page.keyboard.press('Escape')
      await page.waitForSelector('#zoom:not([open])', {state:'attached'})
      assert.ok(await page.evaluate(async () => {
        const lessons = [...document.querySelectorAll('.lesson')]
        if (lessons.some(el => !el.querySelector('.screen') || !el.querySelector('tbody'))) return false
        const urls = new Set(lessons.flatMap(el => [...el.querySelectorAll('img')].map(img => img.src)))
        await Promise.all([...urls].map(src => { const img = new Image(); img.src = src; return img.decode() }))
        return urls.size === 31
      }))
    }
    await page.goto(origin + '/zh-CN/developers/score#editor')
    await page.fill('#lesson-query', '弱起')
    await page.click('#lesson-results a[href="#meter"]')
    await page.waitForSelector('#meter:visible')
    await page.click('#language')
    await page.waitForSelector('html[lang="en"] #meter:visible')
    await page.keyboard.press('Control+k')
    await page.fill('#lesson-query', 'hammer-on')
    await page.click('#lesson-results a[href="#tab"]')
    await page.waitForSelector('#tab:visible')
    for (const hash of await page.locator('section.lesson').evaluateAll(nodes => nodes.map(n => n.id))) {
      await page.evaluate(id => { location.hash = id }, hash)
      await page.waitForSelector('#' + hash + ':visible')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash)
    }
    await page.goto(origin + '/zh-CN/developers/score#editor')
    await page.waitForSelector('#editor:visible')
    await page.screenshot({ path: 'artifacts/docs/guide-' + width + '.png' })
    await page.goto(origin + '/zh-CN/developers/score')
    await page.screenshot({ path: 'artifacts/docs/start-' + width + '.png' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  assert.deepEqual(errors, [])
  console.log('Bilingual desktop and mobile checks passed')
} finally {
  await browser.close()
  if (server.listening) server.close()
}
