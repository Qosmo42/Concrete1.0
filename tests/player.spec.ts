import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

async function openGame(page: Page) {
  const wasm = page.waitForResponse(response => response.url().endsWith('/games/orbit.wasm'))
  await page.goto('./')
  expect((await wasm).ok()).toBe(true)
  await expect(page.locator('.status')).toHaveText('running')
  const canvas = page.frameLocator('iframe').locator('canvas')
  await expect(canvas).toHaveAttribute('width', '960')
  await expect(canvas).toHaveAttribute('height', '540')
  return canvas
}

test('plays the SFML game, suspends its loop and creates a fresh instance on restart', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  const canvas = await openGame(page)
  const score = page.locator('.hud span')
  await expect(canvas).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.locator('.status')).toHaveText('paused')
  // Wait for the pause overlay font and the last submitted WebGL frame to settle.
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const frozen = await canvas.screenshot()
  await page.waitForTimeout(800) // Longer than the flight time to the first brick.
  expect((await canvas.screenshot()).equals(frozen)).toBe(true)
  await page.locator('.overlay button').click()
  await expect(score).toHaveText('00010')
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(score).toHaveText('00000')
  await expect(page.locator('iframe')).toHaveCount(1)
  await page.getByRole('button', { name: 'Launch' }).click()
  await expect(score).toHaveText('00010')
  expect(errors).toEqual([])
})

test('arrow keys scroll the page only outside the focused game', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 565 })
  const canvas = await openGame(page)
  await expect(canvas).toBeFocused()
  const scrollY = () => page.evaluate(() => window.scrollY)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(350) // Allow the browser's keyboard scroll animation to finish.
  expect(await scrollY()).toBe(0)

  await page.getByRole('button', { name: 'View source' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(scrollY).toBeGreaterThan(0)
})

test('scales pointer input and clears real-time keyboard input on blur', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 640 })
  const canvas = await openGame(page)
  const screen = page.locator('.screen')
  // Look for the pale center of the paddle in the actual WebGL output.
  async function paddleX() {
    const { width, height, data } = PNG.sync.read(await screen.screenshot())
    const y = Math.round(height * 496 / 540)
    const xs = []
    for (let x = 5; x < width - 5; ++x) {
      if (data[(y * width + x) * 4] > 220) xs.push(x)
    }
    return Math.round((xs[0] + xs[xs.length - 1]) / 2 / width * 100)
  }
  await expect.poll(paddleX).toBe(50)
  const box = (await screen.boundingBox())!
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2)
  await expect.poll(paddleX).toBe(25)
  await page.keyboard.press('CapsLock') // Unsupported SFML key
  await page.keyboard.down('ArrowRight')
  await expect.poll(paddleX).toBeGreaterThan(30)
  await page.getByRole('button', { name: 'View source' }).focus()
  await page.keyboard.up('ArrowRight')
  await canvas.focus()
  const atRest = await paddleX()
  await page.waitForTimeout(180)
  expect(await paddleX()).toBe(atRest)
  expect(atRest).toBeLessThan(90)
})

test('allows touch input at phone size', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const canvas = await openGame(page)
  await canvas.tap()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.locator('.hud span')).toHaveText('00010')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390)
  await page.close()
})

test('reports broken game downloads and retries without reloading the page', async ({ page }) => {
  await page.route('**/games/orbit.js', route => route.abort(), { times: 1 })
  await page.goto('./')
  await expect(page.getByRole('alert')).toContainText('Could not load')
  await page.getByRole('button', { name: 'Restart game' }).click()
  await expect(page.locator('.status')).toHaveText('running')
  await page.getByRole('button', { name: 'View source' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('sf::RenderWindow')
  await dialog.getByRole('button', { name: 'game.cpp' }).click()
  await expect(dialog).toContainText('Game::advance')
  await dialog.getByRole('button', { name: 'CMakeLists.txt' }).click()
  await expect(dialog).toContainText('sfml_web_game')
  await page.keyboard.press('Escape')
  await expect(page.locator('.status')).toHaveText('running')
})

test('a late module cannot start after its player was replaced', async ({ page }) => {
  // Keep the delayed factory in the parent. Chromium discards callbacks owned by
  // the old iframe as soon as the player removes it.
  await page.addInitScript(() => {
    if (window !== window.top) return
    const pendingGame = () => new Promise(resolve => {
      const host = document.body
      host.dataset.factory = 'waiting'
      host.addEventListener('finishLoad', () => {
        host.dataset.factory = 'resolved'
        resolve({ ccall() { host.dataset.factory = 'started' } })
      }, { once: true })
    })
    Object.assign(window, { pendingGame })
  })
  await page.route('**/games/orbit.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'window.createSfmlGame = parent.pendingGame',
  }), { times: 1 })
  await page.goto('./')
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-factory', 'waiting')
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(page.locator('.status')).toHaveText('running')
  await body.dispatchEvent('finishLoad')
  await page.keyboard.press('Space')
  await expect(page.locator('.hud span')).toHaveText('00010')
  await expect(body).toHaveAttribute('data-factory', 'resolved')
  await expect(page.locator('iframe')).toHaveCount(1)
})

test('reports a missing Wasm binary', async ({ page }) => {
  await page.route('**/games/orbit.wasm', route => route.fulfill({ status: 404 }))
  await page.goto('./')
  await expect(page.locator('.status')).toHaveText('error')
  await expect(page.getByRole('alert')).toContainText(/wasm/i)
})

test('fullscreen keeps the same running game', async ({ page }) => {
  const canvas = await openGame(page)
  await page.getByRole('button', { name: 'Fullscreen' }).click()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.getByRole('button', { name: 'Fullscreen' })).toBeVisible()
  await expect(canvas).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator('.hud span')).toHaveText('00010')
})
