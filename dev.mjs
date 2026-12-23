import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Only reuse a live dev server for this checkout. A second checkout can
// have the same title and a different port. Vite manages stale locks.
async function runningServer() {
  const directory = 'node_modules/.vite/lock'
  let files
  try {
    files = readdirSync(directory)
  } catch {
    return
  }
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    try {
      const lock = JSON.parse(readFileSync(join(directory, file), 'utf8'))
      if (lock.command !== 'dev' || lock.root !== process.cwd() ||
          lock.mode !== 'development' || (lock.configFile && lock.configFile !== join(process.cwd(), 'vite.config.ts'))) continue
      const url = lock.urls?.local?.[0]
      if (typeof url !== 'string' || !/^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(url)) continue
      if (!Number.isSafeInteger(lock.pid) || lock.pid <= 0) continue
      process.kill(lock.pid, 0) // Check for the process without sending a signal.
      const page = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1500) })
      if (page.ok && (await page.text()).includes('<title>SHRINCS Explained')) return url
    } catch {
      // The server may be restarting or the lock may be incomplete.
    }
  }
}

const infoOnly = process.argv.some(arg => ['-h', '--help', '-v', '--version'].includes(arg))
const url = infoOnly ? undefined : await runningServer()
if (url) {
  console.log('SHRINCS Explained is already running.')
  console.log('Open ' + url)
} else {
  // Keep the normal Vite CLI, including its lock, arguments and Ctrl+C handling.
  await import('./node_modules/vite/bin/vite.js')
}
