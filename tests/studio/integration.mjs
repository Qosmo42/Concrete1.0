import assert from 'node:assert/strict'
import { withEditor } from './browser.mjs'
await withEditor(async ({ evaluate }) => {
  const actual = await evaluate(async () => {
    let exits = 0,
      attempts = 0,
      resolve,
      reject
    const events = []
    const tick = () => new Promise((done) => setTimeout(done, 40))
    const top = (name) => qa.press('.studio-topbar button', name)
    qa.mount(0, qa.newScoreXml('jianpu'), {
      productId: 'example',
      onUsage(e) {
        events.push(e)
        throw Error('offline')
      },
      onClose() {
        exits++
      },
      onSave() {
        attempts++
        return new Promise((ok, no) => {
          resolve = ok
          reject = no
        })
      },
    })
    await tick()
    top('返回')
    top('返回')
    reject(Error('save failed'))
    await tick()
    const failed = exits
    top('返回')
    top('设置')
    const title = document.querySelector('.sf-settings input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(title, 'Revision')
    title.dispatchEvent(new Event('input', { bubbles: true }))
    await tick()
    resolve()
    await tick()
    const stale = exits
    top('设置')
    top('返回')
    resolve()
    await tick()
    return { failed, stale, attempts, exits, event: events[0] }
  })
  assert.deepEqual(actual, {
    failed: 0,
    stale: 0,
    attempts: 3,
    exits: 1,
    event: { hostname: '127.0.0.1', product: 'example', month: new Date().toISOString().slice(0, 7) },
  })
})
