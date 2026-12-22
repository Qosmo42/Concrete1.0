// appoints.js —— 约定：约好哪天做什么，到那天醒来先想起来。
// 存 appoints.json。

import { join } from 'node:path'
import { dayKey, isYmd, makeId, readJson, writeJson, pickByText } from './store.js'

const EMPTY = () => ({ version: 1, items: [] })
const DAY = 86_400_000

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

export function createAppoints(dir) {
  const file = join(dir, 'appoints.json')
  let data = readJson(file, EMPTY())
  if (!Array.isArray(data.items)) data.items = []

  const save = () => writeJson(file, data)
  const open = () => data.items.filter((item) => item.status === 'open')

  function make({ what, due, now = Date.now() } = {}) {
    const body = String(what || '').trim()
    if (!body) return { ok: false, message: '约的是什么事？' }
    if (!isYmd(due)) return { ok: false, message: '日子要写成 2026-11-20 这样。' }
    const item = { id: makeId('appoint'), what: body.slice(0, 120), due: String(due).trim(), status: 'open', createdAt: now }
    data.items.push(item)
    save()
    return { ok: true, message: `约好了：${item.due} ${item.what}`, item }
  }

  function find(text) {
    return pickByText(open(), text)
  }

  function list({ limit = 10 } = {}) {
    return open()
      .slice()
      .sort((a, b) => String(a.due).localeCompare(String(b.due)))
      .slice(0, limit)
      .map((item) => ({ ...item }))
  }

  function move({ what, newDue } = {}) {
    const item = find(what)
    if (!item) return { ok: false, message: '没找到这个约定。' }
    if (!isYmd(newDue)) return { ok: false, message: '新日子要写成 2026-11-20 这样。' }
    item.due = String(newDue).trim()
    save()
    return { ok: true, message: `改到 ${item.due} 了：${item.what}`, item }
  }

  function done({ what, now = Date.now() } = {}) {
    const item = find(what)
    if (!item) return { ok: false, message: '没找到这个约定。' }
    item.status = 'done'
    item.doneAt = now
    save()
    return { ok: true, message: `做到了：${item.what}`, item }
  }

  function cancel({ what, reason = '' } = {}) {
    const item = find(what)
    if (!item) return { ok: false, message: '没找到这个约定。' }
    item.status = 'cancelled'
    item.reason = String(reason || '').slice(0, 120)
    save()
    return { ok: true, message: `取消了：${item.what}`, item }
  }

  /** 到期没做的（给提示词用）。 */
  function dueToday(now = Date.now()) {
    const today = dayKey(now)
    return open().filter((item) => item.due <= today)
  }

  function upcoming(now = Date.now(), days = 7) {
    const today = dayKey(now)
    return open()
      .filter((item) => item.due >= today && daysBetween(today, item.due) <= days)
      .sort((a, b) => String(a.due).localeCompare(String(b.due)))
  }

  function snapshot(now = Date.now()) {
    return {
      dueToday: dueToday(now).map((item) => ({ id: item.id, what: item.what, due: item.due })),
      upcoming: upcoming(now).map((item) => ({ id: item.id, what: item.what, due: item.due, inDays: daysBetween(dayKey(now), item.due) })),
    }
  }

  return { state: () => data, make, list, move, done, cancel, dueToday, upcoming, snapshot }
}