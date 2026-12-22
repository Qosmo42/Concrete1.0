// store.js —— 几个生活模块共用的读写小工具（原子写、日期、模糊匹配）。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const pad = (n) => String(n).padStart(2, '0')

export function dayKey(now = Date.now()) {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function hhmm(now = Date.now()) {
  const d = new Date(now)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function readJson(file, fallback) {
  let raw
  try {
    raw = readFileSync(file, 'utf8')
  } catch {
    return fallback
  }
  try {
    const value = JSON.parse(raw)
    return value !== null && typeof value === 'object' ? value : fallback
  } catch {
    // 坏文件先改名留证，再回落。否则数据被静默清空、连查都没法查。
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      renameSync(file, `${file}.corrupt-${stamp}`)
    } catch {
      /* 改不动就算了，至少要能继续跑 */
    }
    return fallback
  }
}

export function writeJson(file, value) {
  try {
    mkdirSync(dirname(file), { recursive: true })
    // 唯一 tmp 名：固定 `${file}.tmp` 在并发保存时会互相踩，
    // 一个截断另一个正在写的文件，rename 之后正式文件就成了碎片
    // （2026-11-26 pets.json 变成 512 字节全 NUL 就是这么来的）。
    const tmp = `${file}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
    renameSync(tmp, file)
    return true
  } catch {
    return false
  }
}

/** 用一句话认领一条记录：先精确 id，再整句相等，最后按子串找第一条。 */
export function pickByText(items, text) {
  const want = String(text || '').trim()
  if (!want) return undefined
  return (
    items.find((item) => item.id === want) ||
    items.find((item) => String(item.text || item.what || '') === want) ||
    items.find((item) => String(item.text || item.what || '').includes(want)) ||
    items.find((item) => want.includes(String(item.text || item.what || '').slice(0, 6)))
  )
}

/** 校验 YYYY-MM-DD。 */
export function isYmd(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim())
}

/** ISO 日期比较：a 是否在 b 之前（含相等）。 */
export function ymdLte(a, b) {
  return String(a) <= String(b)
}

export const makeId = (prefix = 'k') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`