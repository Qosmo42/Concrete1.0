// keepsakes.js —— 纪念品：出门时看到想带回来的小东西，必须主人点头才收进柜子。
// 存 keepsakes.json：pending（等主人点头的那件）+ items（已经收下的）。

import { join } from 'node:path'
import { dayKey, readJson, writeJson } from './store.js'

const EMPTY = () => ({ version: 1, pending: null, items: [] })

const FINDS = [
  '一片形状很特别的叶子',
  '一张被踩皱的旧票根',
  '一颗圆得刚好的小石子',
  '一小袋还没拆的水果糖',
  '一枚亮闪闪的纽扣',
  '一截干掉的树枝，弯起来像小钩子',
  '一张印着猫的贴纸',
  '半张手写的便签，字很好看',
  '一小块碎掉的瓷片，边缘磨得圆了',
  '一根很长的羽毛',
]

export function createKeepsakes(dir) {
  const file = join(dir, 'keepsakes.json')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }
  if (!Array.isArray(data.items)) data.items = []

  const save = () => writeJson(file, data)

  /** 出门回来时有几率看见点什么，想问主人能不能带回来。 */
  function maybeFromOuting({ place, now = Date.now(), chance = 0.45 } = {}) {
    if (data.pending) return null
    if (Math.random() >= chance) return null
    const item = FINDS[Math.floor(Math.random() * FINDS.length)]
    data.pending = { item, place: String(place || '外面'), at: now }
    save()
    return { ...data.pending }
  }

  function accept(now = Date.now()) {
    if (!data.pending) return { ok: false, message: '现在没有等主人点头的东西。' }
    const entry = { ...data.pending, at: data.pending.at, takenAt: now, ymd: dayKey(now) }
    data.items = [entry, ...data.items].slice(0, 100)
    data.pending = null
    save()
    return { ok: true, message: `收进纪念品柜了：${entry.item}（${entry.place}）`, item: entry }
  }

  function decline() {
    if (!data.pending) return { ok: false, message: '现在没有等主人点头的东西。' }
    const entry = data.pending
    data.pending = null
    save()
    return { ok: true, message: `那就不带了：${entry.item}`, item: entry }
  }

  function list({ limit = 10 } = {}) {
    return data.items.slice(0, limit)
  }

  function snapshot() {
    return {
      pending: data.pending ? { ...data.pending } : null,
      count: data.items.length,
      recent: data.items.slice(0, 5).map((item) => ({ item: item.item, place: item.place, ymd: item.ymd })),
    }
  }

  return { state: () => data, maybeFromOuting, accept, decline, list, snapshot }
}