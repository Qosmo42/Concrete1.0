// mood.js —— 心情自己管：不再依赖「心情」插件。
//
// 原来是读/写 ~/.dsh/feiyu-mood/state.json（那个插件停用后值就冻住了）。
// 现在本插件自带一份 mood.json：心情 0–100、七根情绪，按半衰期 12 小时往基线 70 回落，
// 身体事件（投喂/照顾/半夜被叫醒/吃冰的/出门回来）会推动它。
// 首次启动如果发现旧插件的存档还在，就把那一次的值迁过来，不从头开始。

import { join } from 'node:path'
import { readJson, writeJson } from './store.js'

const DIMS = ['happy', 'calm', 'sweet', 'heartache', 'worry', 'sad', 'jealous']
export const DIM_LABEL = {
  happy: '开心',
  calm: '踏实',
  sweet: '甜',
  heartache: '心疼',
  worry: '担心',
  sad: '难过',
  jealous: '吃醋',
}
export const MOOD_BASE = 70
const HALF_HOURS = 12
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))

export function createMood(dir, { legacyFile = '' } = {}) {
  const file = join(dir, 'mood.json')

  const blank = () => ({
    version: 1,
    mood: MOOD_BASE,
    dims: Object.fromEntries(DIMS.map((dim) => [dim, 0])),
    reason: '',
    updatedAt: Date.now(),
    timeline: [],
    seededFrom: '',
  })

  /** 旧「心情」插件停用前的存档：迁一次。 */
  const readLegacy = () => {
    if (!legacyFile) return null
    try {
      const store = readJson(legacyFile, null)
      if (!store?.moods) return null
      const state = store.moods[store.lastActive] || Object.values(store.moods)[0]
      if (!state) return null
      return { mood: Number(state.mood), dims: state.dims || {}, reason: String(state.lastReason || '') }
    } catch {
      return null
    }
  }

  let data = readJson(file, null)
  if (!data || typeof data !== 'object') {
    data = blank()
    const legacy = readLegacy()
    if (legacy && Number.isFinite(legacy.mood)) {
      data.mood = clamp(legacy.mood, 0, 100)
      for (const dim of DIMS) data.dims[dim] = clamp(Number(legacy.dims?.[dim]) || 0, 0, 100)
      data.reason = legacy.reason.slice(0, 120)
      data.seededFrom = 'feiyu-mood'
    }
    writeJson(file, data)
  }
  if (!Array.isArray(data.timeline)) data.timeline = []
  for (const dim of DIMS) if (!Number.isFinite(Number(data.dims?.[dim]))) (data.dims ||= {})[dim] = 0

  const save = () => writeJson(file, data)

  /** 时间过去的自然回落：心情往基线走，情绪往 0 走（半衰期 12 小时）。 */
  function tick(now = Date.now()) {
    const hours = Math.max(0, Math.min(72, (now - Number(data.updatedAt || now)) / 3_600_000))
    if (!hours) return
    const factor = 1 - Math.pow(0.5, hours / HALF_HOURS)
    data.mood = clamp(Number(data.mood ?? MOOD_BASE) + (MOOD_BASE - Number(data.mood ?? MOOD_BASE)) * factor, 0, 100)
    for (const dim of DIMS) {
      data.dims[dim] = clamp(Number(data.dims[dim] || 0) * (1 - factor), 0, 100)
    }
    data.updatedAt = now
    save()
  }

  function nudge(delta, { reason = '', dims = {}, now = Date.now() } = {}) {
    tick(now)
    const change = Number(delta) || 0
    data.mood = clamp(data.mood + change, 0, 100)
    const applied = {}
    for (const dim of DIMS) {
      const add = Number(dims[dim])
      if (!Number.isFinite(add)) continue
      data.dims[dim] = clamp(Number(data.dims[dim] || 0) + add, 0, 100)
      applied[dim] = add
    }
    if (reason) data.reason = String(reason).slice(0, 120)
    data.updatedAt = now
    data.timeline = [
      { at: now, mood: Math.round(data.mood), delta: Math.round(change), reason: String(reason || '').slice(0, 120), dims: roundedDims(), dimsDelta: applied },
      ...data.timeline,
    ].slice(0, 100)
    save()
    return { ok: true, mood: Math.round(data.mood) }
  }

  const roundedDims = () => Object.fromEntries(DIMS.map((dim) => [dim, Math.round(Number(data.dims[dim]) || 0)]))

  function read() {
    return {
      mood: Math.round(Number(data.mood) || 0),
      dims: roundedDims(),
      reason: data.reason || '',
      topDims: DIMS.filter((dim) => Number(data.dims[dim]) >= 15).map((dim) => DIM_LABEL[dim]),
      seededFrom: data.seededFrom || '',
    }
  }

  /** 给提示词的一句话：只在极端时出现。 */
  function promptLine() {
    const mood = Math.round(Number(data.mood) || 0)
    if (mood >= 85) return '你现在心情很好，说话带着一点轻快劲儿。'
    if (mood <= 42) return '你现在心情有点低、提不起劲，但不是冲谁发火。'
    return ''
  }

  function snapshot() {
    const info = read()
    return { ...info, timeline: data.timeline.slice(0, 8) }
  }

  return { tick, nudge, read, promptLine, snapshot, file }
}