// closeness.js —— 极简亲密度：投喂/照顾/哄好/出门回来攒点数，慢慢变熟。
// 只影响语气（越熟越黏、越敢撒娇），不改人格、不改称呼。

import { join } from 'node:path'
import { readJson, writeJson } from './store.js'

const EMPTY = () => ({ version: 1, points: 0, since: 0, events: [] })

/** 等级门槛与说法。 */
export const LEVELS = [
  { at: 0, name: '还生分' },
  { at: 30, name: '有点熟了' },
  { at: 90, name: '挺亲近' },
  { at: 200, name: '黏人' },
  { at: 420, name: '离不开你' },
  { at: 800, name: '像家里人' },
]

const levelOf = (points) => {
  let current = LEVELS[0]
  let next = null
  for (const level of LEVELS) {
    if (points >= level.at) current = level
    else {
      next = level
      break
    }
  }
  return { ...current, next }
}

export function createCloseness(dir) {
  const file = join(dir, 'closeness.json')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }
  if (!Array.isArray(data.events)) data.events = []
  if (!data.since) {
    data.since = Date.now()
    writeJson(file, data)
  }

  const save = () => writeJson(file, data)

  function add({ points = 1, reason = '', now = Date.now() } = {}) {
    const amount = Number(points) || 0
    if (!amount) return { ok: false }
    const before = levelOf(data.points).name
    data.points = Math.max(0, data.points + amount)
    data.events = [{ at: now, delta: amount, reason: String(reason || '').slice(0, 80) }, ...data.events].slice(0, 100)
    const after = levelOf(data.points).name
    save()
    return { ok: true, points: data.points, level: after, leveled: before !== after }
  }

  function snapshot() {
    const level = levelOf(data.points)
    return {
      points: data.points,
      level: level.name,
      next: level.next ? { name: level.next.name, at: level.next.at, remain: level.next.at - data.points } : null,
      sinceDays: Math.max(1, Math.round((Date.now() - data.since) / 86_400_000)),
    }
  }

  /** 给提示词用的一句话（只在升级那天或特别熟时提）。 */
  function promptLine() {
    const snap = snapshot()
    if (snap.points < 90) return ''
    return `你们已经处到「${snap.level}」了（一起 ${snap.sinceDays} 天）：说话可以更亲、更敢黏人、更敢提要求，但别报数字。`
  }

  return { add, snapshot, promptLine, state: () => data }
}