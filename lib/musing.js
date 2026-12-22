// musing.js —— 每天一次的「自由思考」。
//
// 和主动开口不是一回事：
//   · 主动开口 = 她想跟主人说话，说出来的话会真的发到 QQ
//   · 自由思考 = 她只是脑子清醒、闲着，无目的地想点什么，写完就存起来，
//               不发给任何人，也不需要回应
//
// 只在晚间触发一次（默认 22:00-23:30 之间某刻），存在 musings/YYYY-MM-DD.md，
// 一天一篇，可续写。主人不该被剧透，所以提示词里明确交代「不要告诉他」。
//
// 存 musings.json 记「今天想过没有、几点想的」。
import { join } from 'node:path'
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { dayKey, pad, readJson, writeJson } from './store.js'

const EMPTY = () => ({ version: 1, day: '', lastAt: 0, count: 0 })

/** 在 [startMin, endMin] 之间为今天挑一个时刻（用日期做种子，同一天固定）。 */
function pickMinuteOfDay(day, startMin, endMin) {
  const s = String(day)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  // 再混两轮，把相邻日期的结果彻底打散
  h ^= h >>> 15
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  const span = Math.max(1, endMin - startMin)
  return startMin + (Math.abs(h) % span)
}

function minutesOfDay(now) {
  const d = new Date(now)
  return d.getHours() * 60 + d.getMinutes()
}

function hhmmOf(min) {
  return pad(Math.floor(min / 60)) + ':' + pad(min % 60)
}

export function createMusing(dir, { getConfig = () => ({}) } = {}) {
  const file = join(dir, 'musings.json')
  const mdDir = join(dir, 'musings')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }

  const save = () => writeJson(file, data)

  const conf = () => getConfig() || {}

  /** 今天的触发分钟数（同一自然日内固定，跨天会变）。 */
  function todaySlot(now = Date.now()) {
    const c = conf()
    const start = parseHm(c.musingStart || '21:40')
    const end = parseHm(c.musingEnd || '22:30')
    return pickMinuteOfDay(dayKey(now), start, Math.max(start + 1, end))
  }

  function parseHm(text) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim())
    if (!m) return 22 * 60
    return Math.min(24 * 60 - 1, Math.max(0, Number(m[1]) * 60 + Number(m[2])))
  }

  /**
   * 该不该现在想。
   * @returns {{ok: true, slot: string} | {ok: false, reason: string}}
   */
  function mayFire({ now = Date.now() } = {}) {
    const c = conf()
    if (c.musingEnabled === false) return { ok: false, reason: '已关' }
    const today = dayKey(now)
    if (data.day === today && data.count > 0) return { ok: false, reason: '今天已经想过了' }
    const slot = todaySlot(now)
    const nowMin = minutesOfDay(now)
    // 只在 [slot, min(slot+45, 窗口末尾)] 之内允许触发：
    // 容差不能越过配置的结束时刻，否则「22:30 之前」这个约束会被补跑破坏。
    if (nowMin < slot) return { ok: false, reason: '还没到点' }
    const c2 = conf()
    const endMin = parseHm(c2.musingEnd || '22:30')
    const grace = Math.min(slot + 45, endMin)
    if (nowMin > grace) return { ok: false, reason: '今天错过了' }
    return { ok: true, slot: hhmmOf(slot) }
  }

  function markFired({ now = Date.now() } = {}) {
    const today = dayKey(now)
    if (data.day !== today) {
      data.day = today
      data.count = 0
    }
    data.count += 1
    data.lastAt = now
    save()
  }

  /** 把这一晚的想法追加到 musings/YYYY-MM-DD.md。 */
  function append(text, { now = Date.now() } = {}) {
    const body = String(text || '').trim()
    if (body === '') return { ok: false, message: '这次没想出什么。' }
    try {
      mkdirSync(mdDir, { recursive: true })
      const file = join(mdDir, dayKey(now) + '.md')
      const d = new Date(now)
      const stamp = pad(d.getHours()) + ':' + pad(d.getMinutes())
      const head = existsSync(file) ? '' : `# ${dayKey(now)} 的碎碎念\n\n`
      const block = `${head}## ${stamp}\n\n${body}\n\n`
      writeFileSync(file, block, { flag: 'a' })
      return { ok: true, message: '记下来了。', file }
    } catch (error) {
      return { ok: false, message: '没存上：' + (error?.message ?? error) }
    }
  }

  /** 读某天（默认今天）的碎碎念，给 real_life_recall 用。 */
  function readDay(day, { now = Date.now() } = {}) {
    const file = join(mdDir, (day || dayKey(now)) + '.md')
    try {
      return { ok: true, text: readFileSync(file, 'utf8') }
    } catch {
      return { ok: false, text: '', message: '那天没写。' }
    }
  }

  /** 列最近写过哪几天。 */
  function recent({ limit = 7 } = {}) {
    try {
      const files = readdirSync(mdDir)
      return files
        .filter((n) => /^\d{4}-\d{2}-\d{2}\.md$/.test(n))
        .sort()
        .slice(-limit)
        .reverse()
        .map((n) => n.replace(/\.md$/, ''))
    } catch {
      return []
    }
  }

  function snapshot() {
    return {
      enabled: conf().musingEnabled !== false,
      today: data.day,
      count: data.count,
      lastAt: data.lastAt,
      slot: hhmmOf(todaySlot(Date.now())),
      recent: recent({ limit: 5 }),
    }
  }

  return { mayFire, markFired, append, readDay, recent, snapshot, slotOf: (now) => hhmmOf(todaySlot(now)), file }
}

