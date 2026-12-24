// Command line: boss <command> [--flag value ...]
// Browser commands open a browser through the driver named in the profile. With ego,
// browser code must run inside `ego-browser nodejs`; when called from plain node, the
// CLI re-runs itself there, so the agent always types the same command.

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { run, needsBrowser } from './commands.js'
import { loadProfile } from './profile.js'
import { egoDriver } from './drivers/ego.js'
import { chromeDriver } from './drivers/chrome.js'

const SPACE = 'boss-job-agent'
const SELF = fileURLToPath(import.meta.url)

export function parse(argv) {
  const [cmd, ...rest] = argv
  const o = {}
  for (let i = 0; i < rest.length; i++) {
    const m = rest[i].match(/^--([\w-]+)$/)
    if (!m) throw new Error(`unexpected argument "${rest[i]}"`)
    o[m[1].replace(/-(\w)/g, (_, c) => c.toUpperCase())] = rest[i + 1]?.startsWith('--') || rest[i + 1] === undefined ? 'true' : rest[++i]
  }
  return { cmd, o }
}

const insideEgo = () => typeof globalThis.createTaskSpace === 'function'

// One task space for the whole job hunt, reused across rounds; `close` finishes it.
async function egoSpace(profileId) {
  const entry = (await globalThis.listTaskSpaces()).find((s) => s.name === SPACE)
  if (!entry) return globalThis.createTaskSpace(SPACE, profileId ? { profileId } : {})
  if (entry.ownership === 'agentDelegatedToUser') throw Object.assign(new Error('the user has the browser'), { stop: 'user-control' })
  return entry.ownership === 'user' ? globalThis.claimTaskSpace(SPACE) : globalThis.useTaskSpace(SPACE)
}

function viaEgo(argv) {
  const script = `const { main } = await import(${JSON.stringify(SELF)});\nawait main(${JSON.stringify(argv)});\n`
  return new Promise((ok) => {
    const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'inherit', 'inherit'] })
    child.on('error', () => { console.error('ego-browser not found: install ego lite or set browser.driver to "chrome"'); ok(127) })
    child.on('exit', (code) => ok(code ?? 1))
    child.stdin.end(script)
  })
}

export async function main(argv) {
  const { cmd, o } = parse(argv)
  if (!cmd || cmd === 'help') {
    console.log('boss check|preflight|scan|read|jds|batch|approve|send|stop|resume|status|ledger|inbox|thread|reply|resume-check|resume-pdf|close [--date YYYYMMDD] [--home DIR] [--budget S]')
    return 0
  }
  let driver = null
  let finish = async () => {}
  if (needsBrowser(cmd) || cmd === 'close') {
    const browser = loadProfile(o.home).browser
    if (browser.driver === 'ego') {
      if (!insideEgo()) return viaEgo(argv)
      try {
        const task = await egoSpace(browser.egoProfileId)
        if (cmd === 'close') { await task.finish({ keep: [] }); console.log(JSON.stringify({ closed: SPACE })); return 0 }
        driver = egoDriver(task, task.page('p1'))
      } catch (e) {
        if (e.stop) { console.log(JSON.stringify({ stop: e.stop })); return 0 }
        throw e
      }
    } else {
      if (cmd === 'close') return 0
      driver = await chromeDriver({ port: browser.chromePort })
      finish = async () => driver.close()
    }
  }
  try {
    const out = await run(cmd, o, driver)
    console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2))
    return 0
  } finally {
    await finish()
  }
}
