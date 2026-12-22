import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
export async function withEditor(run) {
  const { browser, server } = globalThis.testHost
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const folder = join('artifacts', 'studio', globalThis.suite)
  mkdirSync(folder, { recursive: true })
  try {
    await page.goto(server + '/tests/studio/score.html')
    await page.waitForFunction(() => !!window.qa, null, { timeout: 10000 })
    const client = await page.context().newCDPSession(page)
    const evaluate = (expression) => page.evaluate(expression)
    const send = (method, params) => client.send(method, params)
    await run({ folder, evaluate, send, click: (x, y) => page.mouse.click(x, y) })
    if (errors.length) throw Error(errors.slice(0, 3).join('\n'))
  } finally {
    await page.close()
  }
}
