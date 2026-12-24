// Starts a throwaway headless Chrome for the browser tests; returns null when none is installed.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean)

export async function startChrome() {
  const bin = CANDIDATES.find((p) => fs.existsSync(p))
  if (!bin) return null
  const port = 9300 + Math.floor(Math.random() * 600)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bja-chrome-'))
  const proc = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', '--window-size=1280,900',
    // CI Linux runners block Chrome's user-namespace sandbox.
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  proc.stderr.on('data', (d) => { stderr += d })
  let up = false
  for (let i = 0; i < 100 && !up; i++) {
    up = await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)
    if (!up) await new Promise((r) => setTimeout(r, 200))
  }
  if (!up) { proc.kill(); throw new Error(`Chrome did not start:\n${stderr.slice(-2000)}`) }
  return {
    port,
    async stop() {
      const gone = new Promise((r) => proc.once('exit', r))
      proc.kill()
      await gone
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    },
  }
}

export const fixture = (rel) => new URL(`../fixtures/${rel}`, import.meta.url).href
