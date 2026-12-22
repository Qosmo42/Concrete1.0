// proactive.js —— 闲时主动开口（从 local-proactive 的规则搬进来，和身体状态合在一起）。
//
// 规则和原来那个插件一致：只绑最近在聊的那条会话、空闲、沉默够久、不在安静时段、
// 有每小时/每天次数上限、两次之间随机间隔；只是开头那句提示词现在会带上身体状态。
//
// 计数器存 proactive.json：{ day, checks, spoken, fires: [], nextAt: {}, boundSession }

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const PRESETS = {
  quiet: { label: '安静', min: 60, max: 150 },
  occasional: { label: '偶尔', min: 20, max: 50 },
  often: { label: '常常', min: 8, max: 20 },
  chatty: { label: '话多', min: 3, max: 8 },
}

const EMPTY = () => ({ day: '', checks: 0, spoken: 0, fires: [], nextAt: {}, boundSession: '' })

const pad = (n) => String(n).padStart(2, '0')
const dayKey = (now) => {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const minutesOfDay = (now) => {
  const d = new Date(now)
  return d.getHours() * 60 + d.getMinutes()
}

export function parseClock(value, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''))
  if (!m) return fallback
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour > 23 || minute > 59) return fallback
  return pad(m[1]) + ':' + m[2]
}

const clockMinutes = (text) => {
  const [h, m] = parseClock(text, '00:00').split(':').map(Number)
  return h * 60 + m
}

export function inQuietHours(now, quietStart, quietEnd) {
  const at = minutesOfDay(now)
  const from = clockMinutes(quietStart)
  const to = clockMinutes(quietEnd)
  if (from === to) return false
  return from < to ? at >= from && at < to : at >= from || at < to
}

export function createProactive(file) {
  let data = EMPTY()

  const read = () => {
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      if (value === null || typeof value !== 'object') return EMPTY()
      return {
        ...EMPTY(),
        ...value,
        fires: Array.isArray(value.fires) ? value.fires.map(Number).filter(Number.isFinite) : [],
        nextAt: value.nextAt && typeof value.nextAt === 'object' ? value.nextAt : {},
      }
    } catch {
      return EMPTY()
    }
  }

  const save = () => {
    try {
      mkdirSync(dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n')
      renameSync(tmp, file)
    } catch {
      /* 只读目录就留在内存里 */
    }
  }

  data = read()

  const presetOf = (name) => (Object.hasOwn(PRESETS, name) ? PRESETS[name] : PRESETS.occasional)

  const rollDay = (now) => {
    const today = dayKey(now)
    if (data.day === today) return
    data.day = today
    data.checks = 0
    data.spoken = 0
    save()
  }

  const roll = (now) => {
    rollDay(now)
    data.fires = data.fires.filter((time) => now - time < 3_600_000)
  }

  const gapMs = (presetName) => {
    const preset = presetOf(presetName)
    const low = preset.min * 60_000
    const high = preset.max * 60_000
    return Math.round(low + Math.random() * (high - low))
  }

  /** 换会话时重新排队：刚切过去的那条不会立刻被它抢话。 */
  function ensureSession(sessionId, now, presetName) {
    roll(now)
    if (data.boundSession !== sessionId) {
      data.boundSession = sessionId
      data.nextAt = { [sessionId]: now + gapMs(presetName) }
      save()
      return
    }
    if (!Number.isFinite(Number(data.nextAt[sessionId]))) {
      data.nextAt = { [sessionId]: now + gapMs(presetName) }
      save()
    }
  }

  /**
   * 现在能不能开口；不能就返回原因。
   * @param config {preset, quietStart, quietEnd, minIdleMinutes, maxIdleHours, maxPerDay, maxPerHour}
   * @param lastHumanAt 最后一次真人说话的时间戳
   */
  function mayFire({ now, sessionId, config, lastHumanAt }) {
    roll(now)
    const presetName = String(config.proactivePreset || 'occasional')
    ensureSession(sessionId, now, presetName)
    if (config.proactiveEnabled === false) return { ok: false, reason: '已关' }
    if (lastHumanAt === undefined) return { ok: false, reason: '还没聊过' }
    const quietStart = config.proactiveQuietStart || '23:00'
    const quietEnd = config.proactiveQuietEnd || '08:00'
    if (inQuietHours(now, quietStart, quietEnd)) return { ok: false, reason: '安静时段' }
    if (now - lastHumanAt < Number(config.proactiveMinIdleMinutes || 10) * 60_000) return { ok: false, reason: '刚聊过' }
    if (now - lastHumanAt > Number(config.proactiveMaxIdleHours || 12) * 3_600_000) return { ok: false, reason: '会话凉了' }
    if (data.fires.length >= Number(config.proactiveMaxPerHour || 2)) return { ok: false, reason: '这小时够了' }
    if (data.checks >= Number(config.proactiveMaxPerDay || 6)) return { ok: false, reason: '今天次数用完' }
    if (now < Number(data.nextAt[sessionId] || 0)) return { ok: false, reason: '还没到点' }
    return { ok: true }
  }

  function markFired(sessionId, now, config) {
    roll(now)
    data.checks += 1
    data.fires = [...data.fires, now].slice(-200)
    data.boundSession = sessionId
    data.nextAt = { [sessionId]: now + gapMs(String(config?.proactivePreset || 'occasional')) }
    save()
  }

  function markSpoken() {
    data.spoken += 1
    save()
  }

  function snapshot(now = Date.now()) {
    const nextAt = data.nextAt[data.boundSession]
    return {
      checks: data.checks,
      spoken: data.spoken,
      firesThisHour: data.fires.filter((time) => now - time < 3_600_000).length,
      nextAt: Number.isFinite(Number(nextAt)) ? Number(nextAt) : undefined,
      boundSession: data.boundSession,
    }
  }

  return { state: () => data, save, roll, ensureSession, mayFire, markFired, markSpoken, snapshot, presetOf }
}