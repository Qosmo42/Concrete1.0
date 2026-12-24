// Optional front-end benchmark. Use an isolated browser, a generated document
// and in-memory routes only. Never navigate the user's browser or read papers.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright-core')
const root = path.resolve(__dirname, '..')
const out = path.join(root, 'build', 'preview-check')
const lw = process.env.LATEX_WORKSHOP_DIR
const runs = Number(process.env.RUNS || 3)
const origin = 'http://127.0.0.1:8956'
fs.mkdirSync(out, { recursive: true })
const pageCount = 120
const body = Array.from({ length: pageCount }, (_, i) =>
  [
    '\\section{Experiment ' + (i + 1) + '}\\label{exp:' + i + '}',
    'See Section~\\ref{exp:79}. Benchmark marker ' + (i + 1) + '.',
    ...Array(5).fill(
      '\\par We compare a short revision cycle with a long reading session. Each sample contains text, an equation and a reference to a later section. Rendering should preserve the location of the reader while navigating the document.',
    ),
    '\\[ f(x) = \\sum_{i=1}^{100} \\frac{x_i^2}{1+i} \\]',
    '\\newpage',
  ].join('\n'),
).join('\n')
fs.writeFileSync(
  path.join(out, 'paper.tex'),
  '\\documentclass{article}\n\\usepackage{hyperref}\n\\begin{document}\n' + body + '\n\\end{document}\n',
)
for (let i = 0; i < 2; i++)
  execFileSync(
    'pdflatex',
    ['-interaction=batchmode', '-halt-on-error', '-no-shell-escape', 'paper.tex'],
    { cwd: out },
  )
const data = fs.readFileSync(path.join(out, 'paper.pdf'))
const config = {
  codeColorTheme: 'light',
  color: { light: { backgroundColor: '#fff', pageBorderColor: 'lightgrey' } },
  invertMode: { enabled: false },
  toolbar: 0,
  scale: 'page-width',
  scrollMode: 0,
  spreadMode: 0,
  sidebar: { open: 'off', view: 'outline' },
  keybindings: { synctex: 'ctrl-click' },
}
const types = {
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  html: 'text/html',
  json: 'application/json',
  svg: 'image/svg+xml',
  ftl: 'text/plain',
  wasm: 'application/wasm',
}
function resource(mode, url) {
  const file = decodeURIComponent(new URL(url).pathname).slice(1)
  if (file.startsWith('pdf..') || file === 'paper.pdf') return ['application/pdf', data]
  if (file === 'config.json') return ['application/json', JSON.stringify(config)]
  const type = types[file.split('.').at(-1)] || 'application/octet-stream'
  let dir
  if (mode === 'lw') {
    dir = path.join(lw, 'viewer')
    if (file.startsWith('build/')) dir = path.join(lw, 'node_modules/pdfjs-dist/legacy')
    if (/^(cmaps|standard_fonts|wasm)\//.test(file)) dir = path.join(lw, 'node_modules/pdfjs-dist')
    if (/^(viewer|out\/viewer)\//.test(file)) dir = lw
  } else {
    if (!/^(media|vendor)\/[a-z.]+$/.test(file)) return
    dir = root
    if (mode === 'before' && file.startsWith('media/')) dir = path.join(out, 'before')
  }
  const actual = path.resolve(dir, file)
  if (
    !actual.startsWith(path.resolve(dir) + path.sep) ||
    !fs.existsSync(actual) ||
    !fs.statSync(actual).isFile()
  )
    return
  let bytes = fs.readFileSync(actual)
  if (file === 'media/view.html')
    bytes = bytes
      .toString()
      .replaceAll('$SOURCE', "'self'")
      .replaceAll('$MEDIA', '/media')
      .replaceAll('$VENDOR', '/vendor')
  return [type, bytes]
}
async function exercise(page) {
  const click = (id) => page.locator('#' + id).click({ timeout: 2500 })
  const at = async (n) =>
    page.waitForFunction(
      (n) =>
        document.querySelector('#num').value === String(n) &&
        document.querySelector('[data-page="' + n + '"] canvas'),
      n,
      { timeout: 4000 },
    )
  await click('outline')
  await page.getByRole('button', { name: /Experiment 80$/ }).waitFor({ timeout: 4000 })
  await at(1)
  await page.screenshot({ path: path.join(out, 'outline.png') })
  await page.getByRole('button', { name: /Experiment 80$/ }).click({ timeout: 4000 })
  await at(80)
  await click('back')
  await at(1)
  await click('forward')
  await at(80)
  await click('outline')
  await page.keyboard.press('/')
  await page.fill('#query', 'benchmark marker')
  await page.waitForFunction(
    () =>
      document.querySelector('#count').textContent === '1 / 120' &&
      CSS.highlights.get('retex-current')?.size === 1,
    null,
    { timeout: 8000 },
  )
  await page.screenshot({ path: path.join(out, 'find.png') })
  await page.press('#query', 'Enter')
  await at(2)
  await page.press('#query', 'Shift+Enter')
  await at(1)
  await page.fill('#query', 'qxxmissing')
  await page.waitForFunction(() => document.querySelector('#count').textContent === 'No matches', null, {
    timeout: 3000,
  })
  await page.press('#query', 'Escape')
  await page.selectOption('#fit', 'page')
  await at(1)
  await page.locator('[data-page="1"] a').first().click({ timeout: 4000 })
  await at(80)
  await click('back')
  await at(1)
  await page.selectOption('#fit', 'width')
  await page.fill('#num', '42')
  await page.press('#num', 'Enter')
  await at(42)
  await page.evaluate(() => {
    document.querySelector('main').scrollTop += 155
  })
  const before = await page.locator('[data-page="42"]').boundingBox()
  await page.evaluate(() => {
    window.oldPage = document.querySelector('[data-page="42"]')
    return window.reloadPDF()
  })
  await page.waitForFunction(
    () => !window.oldPage.isConnected && document.querySelector('[data-page="42"] canvas'),
    null,
    { timeout: 4500 },
  )
  const after = await page.locator('[data-page="42"]').boundingBox()
  assert(Math.abs(before.y - after.y) < 2)
  await page.locator('[data-page="42"] canvas').dispatchEvent('dblclick', { clientX: 410, clientY: 350 })
  assert.equal(await page.evaluate(() => window.edit?.page), 42)
  await page.keyboard.press('Alt+ArrowLeft')
  await at(1)
  await page.keyboard.press('Alt+ArrowRight')
  await at(42)
  await page.setViewportSize({ width: 360, height: 640 })
  await click('outline')
  await page.getByRole('button', { name: /Experiment 12$/ }).click({ timeout: 4000 })
  await at(12)
  assert(await page.locator('#tree').isHidden())
  assert(await page.evaluate(() => document.querySelector('header').scrollWidth <= innerWidth))
}
async function measure(browser, mode, check) {
  const ctx = await browser.newContext({
    viewport: { width: 900, height: 860 },
    deviceScaleFactor: 2,
    locale: 'en-US',
    serviceWorkers: 'block',
  })
  const errors = []
  await ctx.routeWebSocket('**/*', () => {})
  await ctx.route('**/*', (route) => {
    const url = route.request().url()
    const file = new URL(url).origin === origin && resource(mode, url)
    return file
      ? route.fulfill({ contentType: file[0], body: file[1] })
      : route.fulfill({ status: 404, body: '' })
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => {
    console.error(mode, e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(mode, m.text().slice(0, 200))
      errors.push(m.text().slice(0, 200))
    }
  })
  if (mode !== 'lw')
    await page.addInitScript(() => {
      window.updates = 0
      window.reloadPDF = async () => {
        const data = await (await fetch('/paper.pdf')).arrayBuffer()
        window.updates++
        window.postMessage({ data }, '*', [data])
      }
      window.acquireVsCodeApi = () => ({
        postMessage(msg) {
          if (msg.type === 'ready') window.reloadPDF()
          if (msg.type === 'error') throw Error(msg.message)
          if (msg.type === 'edit') window.edit = msg
        },
      })
    })
  const file =
    mode === 'lw'
      ? '/viewer.html?file=pdf..' +
        Buffer.from(encodeURIComponent('file:///paper.pdf')).toString('base64url')
      : '/media/view.html'
  await page.goto(origin + file, { waitUntil: 'commit' })
  const metrics = await page.evaluate(async (mode) => {
    const lw = mode === 'lw'
    await wait(() => document.querySelector(lw ? '#viewerContainer' : 'main'))
    function wait(get) {
      const start = performance.now()
      return new Promise((resolve, reject) => {
        function poll() {
          const value = get()
          if (value) resolve(value)
          else if (performance.now() - start > 9000) reject(Error('Timed out in ' + mode + ': ' + get))
          else requestAnimationFrame(poll)
        }
        poll()
      })
    }
    const pageAt = (n) =>
      document.querySelector(
        lw
          ? '.page[data-page-number="' + n + '"]'
          : mode === 'before'
            ? 'section:nth-of-type(' + n + ')'
            : 'section[data-page="' + n + '"]',
      )
    const ready = (n) => {
      const el = pageAt(n)
      return (
        el?.querySelector('canvas') &&
        (!lw || window.PDFViewerApplication.pdfViewer.getPageView(n - 1)?.renderingState === 3) &&
        el.getBoundingClientRect().top < innerHeight &&
        el.getBoundingClientRect().bottom > 50
      )
    }
    await wait(() => ready(1))
    const first = performance.now(),
      width = pageAt(1).getBoundingClientRect().width
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    await frame()
    const counts = () =>
      [...document.querySelectorAll(lw ? '#viewer canvas' : 'main canvas')].filter((c) => c.width > 0)
        .length
    const jump = async (n) => {
      const start = performance.now()
      if (lw) window.PDFViewerApplication.page = n
      else {
        const input = document.getElementById('num')
        input.value = n
        input.dispatchEvent(new Event('change'))
      }
      await frame()
      await wait(() => ready(n))
      return performance.now() - start
    }
    const far = await jump(80)
    await frame()
    await jump(1)
    const start = performance.now()
    for (let i = 0; i < 8; i++) await jump(i % 2 === 0 ? 80 : 1)
    const revisit = performance.now() - start
    await frame()
    const nodes = document.querySelectorAll(lw ? '#viewer .page' : 'main section').length
    const canvases = counts()
    const pixels = [...document.querySelectorAll(lw ? '#viewer canvas' : 'main canvas')].reduce(
      (s, c) => s + c.width * c.height,
      0,
    )
    const turn = performance.now()
    for (let i = 2; i <= 13; i++) await jump(i)
    const sequential = performance.now() - turn
    const held = counts()
    await jump(1)
    return {
      first,
      far,
      revisit,
      sequential,
      width,
      nodes,
      canvases,
      held,
      canvasMiB: (pixels * 4) / 1048576,
    }
  }, mode)
  if (check) await exercise(page)
  assert.deepEqual(errors, [])
  await ctx.close()
  return metrics
}
async function run() {
  const modes = ['before', 'current', ...(lw ? ['lw'] : [])]
  fs.mkdirSync(path.join(out, 'before/media'), { recursive: true })
  for (const name of ['view.mjs', 'view.html', 'view.css'])
    fs.writeFileSync(
      path.join(out, 'before/media', name),
      execFileSync('git', ['show', 'v0.5.4:media/' + name], { cwd: root }),
    )
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    chromiumSandbox: true,
  })
  const results = []
  try {
    console.log('Chrome', browser.version(), 'PDF bytes', data.length)
    for (let i = 0; i < runs; i++) {
      for (const mode of modes) {
        const stats = await measure(browser, mode, mode === 'current' && i === 0)
        results.push({ mode, ...stats })
        console.log(mode, JSON.stringify(stats))
      }
      modes.push(modes.shift())
    }
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2))
    for (const mode of modes) {
      const rows = results.filter((r) => r.mode === mode)
      const medians = {}
      for (const key of Object.keys(rows[0]).filter((k) => k !== 'mode')) {
        const values = rows.map((row) => row[key]).sort((a, b) => a - b)
        medians[key] = Number(
          (
            (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) /
            2
          ).toFixed(1),
        )
      }
      console.log('Median', mode, medians)
    }
  } finally {
    await browser.close()
  }
}
run().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
