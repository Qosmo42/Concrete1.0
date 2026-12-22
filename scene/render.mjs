/**
 * Films scene.js, once for GitHub's dark theme and once for the light one.
 *   node scene/render.mjs [dark|light]     needs Python with Pillow 11.3 or later
 * With GITHUB_TOKEN set it first fetches the latest contribution calendar.
 */
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LOGIN = 'MunibAhmad-dev', SCALE = 1.4, FPS = 20, STILL = 14.9
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), themes = process.argv[2] ? [process.argv[2]] : ['dark', 'light']

if (process.env.GITHUB_TOKEN) {
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
    body: JSON.stringify({ query: `{user(login:"${LOGIN}"){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount weekday contributionLevel}}}}}}` }),
  })
  const weeks = (await r.json()).data?.user?.contributionsCollection.contributionCalendar.weeks
  if (!weeks?.length) throw new Error('GitHub sent no contribution calendar')
  const level = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 }
  const days = weeks.flatMap(w => w.contributionDays).map(d => ({ date: d.date, weekday: d.weekday, count: d.contributionCount, level: level[d.contributionLevel] }))
  fs.writeFileSync(path.join(root, 'scene/days.json'), JSON.stringify(days))
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css' }
const server = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404).end(); return }
  s.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s)
}).listen(0, '127.0.0.1')
await new Promise(r => server.once('listening', r))

const browser = await chromium.launch({ channel: process.env.CI ? 'chrome' : undefined, args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const theme of themes) {
    const tmp = process.env.FRAMES ? path.join(process.env.FRAMES, theme) : fs.mkdtempSync(path.join(os.tmpdir(), 'graph-')); fs.mkdirSync(tmp, { recursive: true })
    const page = await browser.newPage({ viewport: { width: 846, height: 660 } }); page.setDefaultTimeout(180000)
    let broken; page.on('pageerror', e => { broken = e })
    await page.goto(`http://127.0.0.1:${server.address().port}/scene/index.html?theme=${theme}&scale=${SCALE}`)
    await page.waitForFunction(() => window.ready).catch(e => { throw broken || e })
    const shoot = async t => Buffer.from((await page.evaluate(t => { drawAt(t); return document.querySelector('canvas').toDataURL('image/png') }, t)).split(',')[1], 'base64')
    const n = Math.round(await page.evaluate(() => film.seconds) * FPS)
    for (let i = 0; i < n; i++) fs.writeFileSync(path.join(tmp, String(i).padStart(4, '0') + '.png'), await shoot(i / FPS))
    const one = path.join(tmp, 'still'); fs.mkdirSync(one, { recursive: true }); fs.writeFileSync(path.join(one, '0.png'), await shoot(STILL))
    await page.close()
    const python = process.platform === 'win32' ? 'python' : 'python3', encode = (from, to) => execFileSync(python, [path.join(root, 'scene/encode.py'), from, path.join(root, to), String(FPS), theme], { stdio: 'inherit' })
    encode(tmp, `me-${theme}.avif`); encode(one, `still-${theme}.avif`)
    console.log(theme, n, 'frames,', (fs.statSync(path.join(root, `me-${theme}.avif`)).size / 1e6).toFixed(2), 'MB')
    if (!process.env.FRAMES) fs.rmSync(tmp, { recursive: true, force: true })
  }
} finally { await browser.close(); server.close() }
