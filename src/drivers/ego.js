// Driver over an ego-browser Page. Must be created inside `ego-browser nodejs`, where
// createTaskSpace/useTaskSpace exist as globals; the caller passes the task and page in.

import fs from 'node:fs'
import { centreOf } from './driver.js'

export function egoDriver(task, page) {
  return {
    name: 'ego',
    goto: (url) => page.goto(url),
    url: () => page.url(),
    run: (fn, arg) => page.evaluate(fn, arg ?? null),
    async click(selector, label = 'click') {
      const at = await page.evaluate(centreOf, selector)
      if (!at) return false
      await page.mouse.click(at.x, at.y, { label })
      return true
    },
    insertText: (text) => page.keyboard.insertText(text),
    press: (key) => page.keyboard.press(key),
    async wheel(dy) {
      await page.mouse.move(400, 400)
      await page.mouse.wheel(0, dy, { label: 'scroll job list' })
    },
    async pdf(html, file) {
      const p = await task.newPage()
      try {
        await p.goto('data:text/html;charset=utf-8,' + encodeURIComponent(html))
        const { data } = await p.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
        fs.writeFileSync(file, Buffer.from(data, 'base64'))
      } finally {
        await p.close()
      }
    },
  }
}
