// Driver over plain Chrome via the DevTools Protocol, no dependencies (Node >= 22 has
// WebSocket). Chrome refuses remote debugging on its default profile, so the user starts
// a separate one once and signs in to BOSS there:
//
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//     --remote-debugging-port=9222 --user-data-dir="$HOME/.boss-job-agent/chrome"
//
// (Windows: chrome.exe with the same two flags.)

import fs from 'node:fs'
import { centreOf } from './driver.js'

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.seq = 0
    this.pending = new Map()
    this.waiters = []
    this.ready = new Promise((ok, fail) => {
      this.ws.onopen = ok
      this.ws.onerror = () => fail(new Error(`cannot open ${wsUrl}`))
    })
    this.ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.id && this.pending.has(msg.id)) {
        const { ok, fail } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        msg.error ? fail(new Error(`${msg.error.message} (${msg.error.code})`)) : ok(msg.result)
      } else if (msg.method) {
        this.waiters = this.waiters.filter((w) => !(w.method === msg.method && (w.ok(msg.params), true)))
      }
    }
  }

  async send(method, params = {}) {
    await this.ready
    const id = ++this.seq
    return new Promise((ok, fail) => {
      this.pending.set(id, { ok, fail })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  once(method, timeoutMs = 30000) {
    return new Promise((ok, fail) => {
      const w = { method, ok }
      this.waiters.push(w)
      setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); fail(new Error(`timeout waiting for ${method}`)) }, timeoutMs)
    })
  }

  close() { this.ws.close() }
}

async function targets(port) {
  const r = await fetch(`http://127.0.0.1:${port}/json/list`).catch(() => null)
  if (!r) throw new Error(`no Chrome on port ${port}: start it with --remote-debugging-port=${port} (see src/drivers/chrome.js)`)
  return (await r.json()).filter((t) => t.type === 'page')
}

async function newTarget(port, url = 'about:blank') {
  const r = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
  return r.json()
}

async function evaluate(cdp, fn, arg) {
  const expression = `(${fn})(${JSON.stringify(arg ?? null)})`
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}

// Reuses a zhipin.com tab if one is open, otherwise opens one.
export async function chromeDriver({ port = 9222 } = {}) {
  const tabs = await targets(port)
  const target = tabs.find((t) => t.url.includes('zhipin.com')) ?? await newTarget(port)
  const cdp = new CDP(target.webSocketDebuggerUrl)
  await cdp.send('Page.enable')

  const mouse = async (type, x, y, extra = {}) =>
    cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra })

  return {
    name: 'chrome',
    async goto(url) {
      const loaded = cdp.once('Page.loadEventFired')
      await cdp.send('Page.navigate', { url })
      await loaded
    },
    url: () => evaluate(cdp, () => location.href),
    run: (fn, arg) => evaluate(cdp, fn, arg),
    async click(selector) {
      const at = await evaluate(cdp, centreOf, selector)
      if (!at) return false
      await mouse('mouseMoved', at.x, at.y, { button: 'none' })
      await mouse('mousePressed', at.x, at.y)
      await mouse('mouseReleased', at.x, at.y)
      return true
    },
    insertText: (text) => cdp.send('Input.insertText', { text }),
    async press(key) {
      const k = { Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } }[key]
      if (!k) throw new Error(`press: unsupported key ${key}`)
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k })
    },
    wheel: (dy) => mouse('mouseWheel', 400, 400, { button: 'none', deltaX: 0, deltaY: dy }),
    async pdf(html, file) {
      const t = await newTarget(port)
      const c = new CDP(t.webSocketDebuggerUrl)
      try {
        await c.send('Page.enable')
        const loaded = c.once('Page.loadEventFired')
        await c.send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) })
        await loaded
        const { data } = await c.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
        fs.writeFileSync(file, Buffer.from(data, 'base64'))
      } finally {
        c.close()
        await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`)
      }
    },
    close: () => cdp.close(),
  }
}
