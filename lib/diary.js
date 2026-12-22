// diary.js —— 日记：一天一篇，按日期存在 diary/YYYY-MM-DD.md，给不给主人看是设置项。
// 不参与任何数值，纯粹是生活留下的东西。

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dayKey, hhmm } from './store.js'

const MAX_CHARS = 4000

export function createDiary(dir) {
  const diaryDir = join(dir, 'diary')
  const fileOf = (ymd) => join(diaryDir, `${ymd}.md`)

  const ensure = () => {
    try {
      mkdirSync(diaryDir, { recursive: true })
    } catch {
      /* 只读目录就写不进去 */
    }
  }

  function has(ymd) {
    return existsSync(fileOf(ymd))
  }

  /** 写今天的一篇；同一天再写就是接在后面。 */
  function write({ text, now = Date.now() } = {}) {
    const body = String(text || '').trim()
    if (!body) return { ok: false, message: '日记是空的。' }
    ensure()
    const ymd = dayKey(now)
    try {
      if (!has(ymd)) writeFileSync(fileOf(ymd), `# ${ymd}\n\n`)
      writeFileSync(fileOf(ymd), `${body.slice(0, MAX_CHARS)}\n\n<!-- ${hhmm(now)} -->\n\n`, { flag: 'a' })
      return { ok: true, message: `写进今天的日记了（${ymd}）。`, ymd }
    } catch {
      return { ok: false, message: '日记本写不进去。' }
    }
  }

  function read({ date } = {}) {
    const ymd = String(date || '').trim() || dayKey()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return { ok: false, message: '日期要写成 2026-11-18。' }
    try {
      return { ok: true, date: ymd, text: readFileSync(fileOf(ymd), 'utf8').slice(0, MAX_CHARS * 2) }
    } catch {
      return { ok: false, message: `那天没写日记（${ymd}）。` }
    }
  }

  function list({ limit = 10 } = {}) {
    try {
      return readdirSync(diaryDir)
        .filter((name) => /^\d{4}-\d{2}-\d{2}\.md$/.test(name))
        .map((name) => name.slice(0, 10))
        .sort()
        .reverse()
        .slice(0, limit)
    } catch {
      return []
    }
  }

  function snapshot(now = Date.now()) {
    const dates = list({ limit: 7 })
    return {
      today: dayKey(now),
      wroteToday: has(dayKey(now)),
      dates,
    }
  }

  return { write, read, list, snapshot, has }
}