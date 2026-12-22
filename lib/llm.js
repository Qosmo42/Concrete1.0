// llm.js —— 后台模型调用的公共计数器（判读、朋友场景都走它）。
// 只管「今天还能问几次」，不碰具体请求。

import { join } from 'node:path'
import { dayKey, readJson, writeJson } from './store.js'

const EMPTY = () => ({ version: 1, day: '', count: 0, lastAt: 0 })
const MIN_INTERVAL_MS = 8_000

export function createLlmCounter(dir, { getConfig = () => ({}) } = {}) {
  const file = join(dir, 'llm.json')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }

  const save = () => writeJson(file, data)
  const roll = (now) => {
    const today = dayKey(now)
    if (data.day === today) return
    data.day = today
    data.count = 0
    save()
  }

  function allowed(now = Date.now()) {
    const conf = getConfig() || {}
    roll(now)
    if (conf.llmEnabled === false) return { ok: false, reason: '已关' }
    if (now - Number(data.lastAt || 0) < MIN_INTERVAL_MS) return { ok: false, reason: '太快' }
    if (data.count >= (Number(conf.llmMaxPerDay) || 60)) return { ok: false, reason: '今天次数用完' }
    return { ok: true }
  }

  function note(now = Date.now()) {
    roll(now)
    data.count += 1
    data.lastAt = now
    save()
  }

  function snapshot(now = Date.now()) {
    roll(now)
    return { count: data.count, lastAt: data.lastAt }
  }

  return { allowed, note, snapshot, file }
}