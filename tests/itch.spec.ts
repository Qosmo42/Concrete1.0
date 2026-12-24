import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'

for (const game of ['asset-check', 'orbit']) {
  test(`plays the ${game} itch.io ZIP inside a cross-origin embed`, async ({ page }, info) => {
    const fixture = game === 'asset-check'
    // Use a private output folder so tests never replace a release.
    execFileSync(process.execPath, ['scripts/build-wasm.mjs', '--itch', game], {
      env: { ...process.env, ITCH_OUT_DIR: info.outputDir },
    })
    const root = info.outputPath('extracted')
    mkdirSync(root)
    execFileSync('cmake', ['-E', 'tar', 'xf', info.outputPath(`${game}.zip`)], { cwd: root })
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    expect(files).toContain('index.html')
    expect(files).toContain('third-party-notices.txt')
    expect(readFileSync(join(root, 'sfml-web-player-license.txt'), 'utf8')).toBe(readFileSync('LICENSE', 'utf8'))
    expect(files.some(name => /\.(vue|cpp|hpp|cc|map)$/.test(name))).toBe(false)
    if (fixture) expect(files.filter(name => /OrbitHud|\.woff2?$/.test(name))).toEqual([])
    const artifacts = [`${game}.js`, `${game}.wasm`]
    if (fixture) artifacts.push(`${game}.data`)
    expect(readdirSync(join(root, 'games')).sort()).toEqual(artifacts.sort())

    // Only the files in the ZIP are available, at case-sensitive relative URLs.
    const host = 'https://studio.example.test/play'
    const cdn = 'https://cdn.example.test/html/12345/'
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => {
      const url = route.request().url()
      if (url === host) {
        return route.fulfill({ contentType: 'text/html', body: `
          <body style="margin:0;height:200vh">
            <iframe src="${cdn}index.html" width="800" height="600" style="border:0"
              sandbox="allow-scripts allow-same-origin allow-pointer-lock"></iframe>
          </body>` })
      }
      const path = url.slice(cdn.length)
      if (!url.startsWith(cdn) || !files.includes(path)) {
        errors.push(url)
        return route.abort()
      }
      return route.fulfill({ path: join(root, path) })
    })
    await page.goto(host)
    const frame = page.frameLocator('iframe')
    const canvas = frame.frameLocator('iframe').locator('canvas')
    await expect(canvas).toHaveAttribute('width', fixture ? '640' : '960')
    await expect(frame.locator('header, .toolbar, dialog')).toHaveCount(0)
    await canvas.click()
    await expect(canvas).toBeFocused()
    if (fixture) {
      // The fixture uses no custom exports. Its color comes from the asset bundle.
      const center = async () => {
        const { data, width, height } = PNG.sync.read(await page.locator('iframe').screenshot())
        const pixel = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4
        return [...data.subarray(pixel, pixel + 3)]
      }
      await expect.poll(center).toEqual([0, 0, 0])
      await page.keyboard.press('ArrowDown')
      await expect.poll(center).toEqual([37, 211, 81])
      expect(await page.evaluate(() => scrollY)).toBe(0)
    } else {
      await expect(frame.locator('.hud span')).toHaveText('00010')
    }
    await page.locator('iframe').evaluate(element => { element.style.width = '480px' })
    await expect.poll(() => canvas.boundingBox()).toMatchObject({
      width: 480, height: fixture ? 360 : 270, x: 0, y: fixture ? 120 : 165,
    })
    expect(errors).toEqual([])
  })
}
