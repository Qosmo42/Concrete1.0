// leave.js —— 留言：主人不在的时候留一句，他回来第一眼看到。
// 存 leave.json；被「看到」一次就算送达。

import { join } from 'node:path'
import { readJson, writeJson } from './store.js'

const EMPTY = () => ({ version: 1, text: '', at: 0, seen: true })

export function createLeave(dir) {
  const file = join(dir, 'leave.json')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }

  const save = () => writeJson(file, data)

  function set({ text, now = Date.now() } = {}) {
    const body = String(text || '').trim()
    if (!body) return { ok: false, message: '留言是空的。' }
    data = { version: 1, text: body.slice(0, 500), at: now, seen: false }
    save()
    return { ok: true, message: '留好了，等主人回来看见。' }
  }

  /** 取走还没被看见的留言（取走即视为送达）。 */
  function consume() {
    if (!data.text || data.seen) return ''
    const text = data.text
    data.seen = true
    save()
    return text
  }

  function snapshot() {
    return { text: data.text, at: data.at, seen: data.seen, pending: Boolean(data.text) && !data.seen }
  }

  return { set, consume, snapshot }
}