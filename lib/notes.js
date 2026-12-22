// notes.js —— 便条：记一件还没做的事，能带日子、能追加进展、能划掉。
// 存 notes.json；到期（due <= 今天）且没收尾的，会摆在她最前面。

import { join } from 'node:path'
import { dayKey, isYmd, makeId, readJson, writeJson, pickByText } from './store.js'

const EMPTY = () => ({ version: 1, items: [] })

export function createNotes(dir) {
  const file = join(dir, 'notes.json')
  let data = readJson(file, EMPTY())
  if (!Array.isArray(data.items)) data.items = []

  const save = () => writeJson(file, data)
  const open = () => data.items.filter((item) => item.status === 'open')

  function add({ text, due = '', now = Date.now() } = {}) {
    const body = String(text || '').trim()
    if (!body) return { ok: false, message: '要记的事是空的。' }
    const item = {
      id: makeId('note'),
      text: body.slice(0, 200),
      due: isYmd(due) ? String(due).trim() : '',
      status: 'open',
      createdAt: now,
      progress: [],
    }
    data.items.push(item)
    save()
    return { ok: true, message: `记下了：${item.text}${item.due ? `（${item.due}）` : ''}`, item }
  }

  function list({ filter = 'open', now = Date.now() } = {}) {
    const today = dayKey(now)
    let items = data.items
    if (filter === 'open') items = items.filter((item) => item.status === 'open')
    else if (filter === 'due') items = items.filter((item) => item.status === 'open' && item.due && item.due <= today)
    else if (filter !== 'all') items = items.filter((item) => item.status === filter)
    return items.slice(0, 50).map((item) => ({ ...item }))
  }

  function find(text) {
    return pickByText(open(), text)
  }

  function log({ text, progress, now = Date.now() } = {}) {
    const item = find(text)
    if (!item) return { ok: false, message: '没找到那张便条。' }
    item.progress = [...(item.progress || []), { at: now, text: String(progress || '').slice(0, 120) }].slice(-20)
    save()
    return { ok: true, message: `记了一笔进展：${progress || '（空的）'}`, item }
  }

  function update({ text, newText, due } = {}) {
    const item = find(text)
    if (!item) return { ok: false, message: '没找到那张便条。' }
    if (newText) item.text = String(newText).slice(0, 200)
    if (due !== undefined) item.due = isYmd(due) ? String(due).trim() : ''
    save()
    return { ok: true, message: `改好了：${item.text}${item.due ? `（${item.due}）` : ''}`, item }
  }

  function done(text, now = Date.now()) {
    const item = find(text)
    if (!item) return { ok: false, message: '没找到那张便条。' }
    item.status = 'done'
    item.doneAt = now
    save()
    return { ok: true, message: `划掉了：${item.text}`, item }
  }

  function drop(text, reason = '') {
    const item = find(text)
    if (!item) return { ok: false, message: '没找到那张便条。' }
    item.status = 'dropped'
    item.dropReason = String(reason || '').slice(0, 120)
    save()
    return { ok: true, message: `放下了：${item.text}`, item }
  }

  /** 到期没收尾的便条（给提示词用）。 */
  function dueToday(now = Date.now()) {
    const today = dayKey(now)
    return open().filter((item) => item.due && item.due <= today)
  }

  function snapshot(now = Date.now()) {
    return {
      openCount: open().length,
      dueToday: dueToday(now).map((item) => ({ id: item.id, text: item.text, due: item.due, progress: item.progress })),
      recent: open().slice(-5).map((item) => ({ id: item.id, text: item.text, due: item.due, progress: item.progress })),
    }
  }

  return { state: () => data, add, list, log, update, done, drop, dueToday, snapshot }
}