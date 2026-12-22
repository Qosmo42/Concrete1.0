import { chromium } from 'playwright'
import { build } from 'vite'
import { scoreKinds } from '@voxsplit/score-core'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const runs = Number(process.env.SAMPLES || 10)
const updates = Number(process.env.UPDATES || 100)
const result = { runs, updates, rows: [] }
mkdirSync('artifacts', { recursive: true })
const built = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, rolldownOptions: { input: 'tests/engines.html' } },
})
const files = new Map(
  built.output.map((file) => {
    const mime = { js: 'text/javascript', html: 'text/html; charset=utf-8', woff2: 'font/woff2', css: 'text/css' }[
      file.fileName.split('.').at(-1)
    ]
    return ['/' + file.fileName, { mime, bytes: gzipSync(file.type === 'asset' ? file.source : file.code) }]
  }),
)
const server = createServer((req, res) => {
  const file = files.get(req.url.split('?')[0])
  if (!file?.mime) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, {
    'Content-Type': file.mime,
    'Content-Encoding': 'gzip',
    'Content-Length': file.bytes.length,
    'Cache-Control': 'no-store',
  })
  res.end(file.bytes)
})
await new Promise((resolve) => server.listen(5195, '127.0.0.1', resolve))
const percentile = (sample, p) => [...sample].sort((a, b) => a - b)[Math.ceil(sample.length * p) - 1]
let browser
try {
  browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {})
  result.browser = browser.version()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(12000)
  const client = await page.context().newCDPSession(page)
  await client.send('Network.enable')
  await client.send('Network.setCacheDisabled', { cacheDisabled: true })
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 100,
    downloadThroughput: 1250000,
    uploadThroughput: 1250000,
  })
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  for (const kind of scoreKinds) {
    const times = [],
      latencies = []
    let bytes
    for (let i = 0; i < runs; i++) {
      await page.goto('http://127.0.0.1:5195/tests/engines.html')
      const metrics = await page.evaluate(
        async ({ kind, n }) => {
          window.saves = {}
          const current = test.mount('#app', '首屏', kind, 32)
          const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          await document.fonts.ready
          await frame()
          document.querySelector('#app .studio-topbar [title="设置"]').click()
          await frame()
          const input = document.querySelector('.sf-settings input')
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
          const change = async (value) => {
            const t = performance.now()
            setter.call(input, value)
            input.dispatchEvent(new Event('input', { bubbles: true }))
            await frame()
            if (!document.querySelector('#app .score-canvas>svg').textContent.includes(value))
              throw Error('Title not updated: ' + kind)
            return performance.now() - t
          }
          await change('首次输入')
          const first = performance.now()
          const bytes = performance
            .getEntriesByType('resource')
            .reduce((sum, r) => sum + r.transferSize, performance.getEntriesByType('navigation')[0].transferSize)
          const samples = []
          for (let j = 0; j < n; j++) samples.push(await change('编辑测试' + j))
          current.destroy()
          return { first, samples, bytes }
        },
        { kind, n: i === 0 ? updates : 0 },
      )
      times.push(Math.round(metrics.first))
      latencies.push(...metrics.samples)
      bytes = metrics.bytes
    }
    const row = {
      kind,
      bytes,
      coldP75: percentile(times, 0.75),
      editP95: Math.round(percentile(latencies, 0.95)),
      times,
    }
    result.rows.push(row)
    console.log(kind, row.coldP75, row.editP95, bytes)
    writeFileSync('artifacts/performance.json', JSON.stringify(result, null, 2))
  }
  assert.equal(result.rows.length, 15)
} finally {
  await browser?.close()
  server.close()
}
