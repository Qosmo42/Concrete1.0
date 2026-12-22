// plants.js —— 植物：不区分品种，所有植物走同一套逻辑。
//
// 品种名（薄荷、绿萝…）只是标签，不参与任何数值计算；数量才是状态。
// 每株植物有：水分 (water)、养分 (nutrient)、生长进度 (growth)、健康 (health)。
// 时间推进由 tick() 完成，浇水/施肥/晒太阳由主人或她自己触发。
//
// 存 plants.json。
import { join } from 'node:path'
import { dayKey, readJson, writeJson } from './store.js'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0))

/** 初始状态：一株薄荷，进度刚起步。 */
function seed() {
  return {
    version: 1,
    lastTickAt: 0,
    items: [
      {
        id: 'plant-1',
        name: '薄荷',
        plantedAt: 0,
        water: 62,
        nutrient: 55,
        growth: 12,
        health: 90,
        lastWaterAt: 0,
        lastFeedAt: 0,
        lastSunAt: 0,
        wiltNoticeAt: 0,
      },
    ],
  }
}

/** 一天里的小时数，用于判断白天（晒太阳的有效时段）。 */
function hourOf(now) {
  return new Date(now).getHours()
}

export function createPlants(dir) {
  const file = join(dir, 'plants.json')
  let data = { ...seed(), ...readJson(file, seed()) }
  if (!Array.isArray(data.items)) data.items = seed().items

  const save = () => writeJson(file, data)

  /**
   * 时间推进：水分蒸发、养分消耗、健康随缺水掉、够条件就长大。
   * 每小时调用一次即可；内部按真实流逝时间折算，漏调也不会失真。
   */
  function tick({ now = Date.now() } = {}) {
    // 首次 tick：只把锚点钉在「现在」，不动数值。
    if (!(Number(data.lastTickAt) > 0)) {
      data.lastTickAt = now
      save()
      return []
    }
    const last = Number(data.lastTickAt)
    const hours = Math.min(48, Math.max(0, (now - last) / 3_600_000))
    if (hours <= 0.01) return []
    data.lastTickAt = now
    const notices = []
    const day = hourOf(now) >= 6 && hourOf(now) < 19

    for (const p of data.items) {
      // 水分：白天蒸发快，晚上慢
      const evap = (day ? 3.2 : 1.4) * hours
      p.water = clamp(p.water - evap, 0, 100)
      // 养分：随生长消耗
      p.nutrient = clamp(p.nutrient - 0.9 * hours, 0, 100)

      // 健康：缺水或断肥都会掉；都够则缓慢自愈
      const thirsty = p.water < 25
      const hungry = p.nutrient < 20
      if (thirsty) p.health = clamp(p.health - 2.4 * hours, 0, 100)
      else if (hungry) p.health = clamp(p.health - 1.2 * hours, 0, 100)
      else p.health = clamp(p.health + 0.5 * hours, 0, 100)

      // 生长：水肥充足且健康才长；上限 100（成熟）
      if (p.water >= 40 && p.nutrient >= 30 && p.health >= 50 && p.growth < 100) {
        p.growth = clamp(p.growth + 1.6 * hours, 0, 100)
      }

      // 蔫了提醒一次（每 6 小时最多一次，避免刷屏）
      if (thirsty && p.health < 55 && now - (p.wiltNoticeAt || 0) > 6 * 3_600_000) {
        p.wiltNoticeAt = now
        notices.push({ type: 'wilt', plant: { ...p }, reason: '缺水' })
      }
    }
    save()
    return notices
  }

  /** 浇水。amount 用百分比。 */
  function water(text = '', { now = Date.now(), amount = 30 } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那株植物。' : '还没有植物。' }
    const before = p.water
    p.water = clamp(p.water + amount, 0, 100)
    p.lastWaterAt = now
    save()
    return { ok: true, message: `给「${p.name}」浇了水：水分 ${Math.round(before)}→${Math.round(p.water)}`, plant: p }
  }

  /** 施肥。 */
  function feed(text = '', { now = Date.now(), amount = 25 } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那株植物。' : '还没有植物。' }
    const before = p.nutrient
    p.nutrient = clamp(p.nutrient + amount, 0, 100)
    p.lastFeedAt = now
    save()
    return { ok: true, message: `给「${p.name}」施了肥：养分 ${Math.round(before)}→${Math.round(p.nutrient)}`, plant: p }
  }

  /** 搬去晒太阳：只在白天有效，能小幅度提健康。 */
  function sun(text = '', { now = Date.now() } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那株植物。' : '还没有植物。' }
    const day = hourOf(now) >= 6 && hourOf(now) < 19
    if (!day) return { ok: false, message: '这会儿没太阳，搬出去也没用。' }
    const before = p.health
    p.health = clamp(p.health + 8, 0, 100)
    p.lastSunAt = now
    save()
    return { ok: true, message: `把「${p.name}」搬去晒了会儿太阳：健康 ${Math.round(before)}→${Math.round(p.health)}`, plant: p }
  }

  /** 新种一株。name 只是标签。 */
  function add(name, { now = Date.now() } = {}) {
    const label = String(name || '').trim().slice(0, 20)
    if (!label) return { ok: false, message: '得给新植物起个名字。' }
    if (data.items.length >= 12) return { ok: false, message: '窗台放不下更多了（上限 12 株）。' }
    const entry = {
      id: `plant-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      plantedAt: now,
      water: 60,
      nutrient: 50,
      growth: 2,
      health: 85,
      lastWaterAt: now,
      lastFeedAt: now,
      lastSunAt: 0,
      wiltNoticeAt: 0,
    }
    data.items.push(entry)
    save()
    return { ok: true, message: `种下了「${label}」。`, plant: entry }
  }

  /** 按名字或 id 找一株；空则取第一株（最常用）。 */
  function pick(text) {
    const want = String(text || '').trim()
    if (data.items.length === 0) return undefined
    if (!want) return data.items[0]
    return (
      data.items.find((p) => p.id === want) ||
      data.items.find((p) => p.name === want) ||
      data.items.find((p) => p.name.includes(want)) ||
      data.items.find((p) => want.includes(p.name))
    )
  }

  function remove(text = '') {
    const p = pick(text)
    if (!p) return { ok: false, message: '没找到那株植物。' }
    data.items = data.items.filter((x) => x.id !== p.id)
    save()
    return { ok: true, message: `把「${p.name}」移走了。` }
  }

  const stageOf = (p) =>
    p.growth >= 100 ? '开花结果' : p.growth >= 70 ? '快成熟' : p.growth >= 40 ? '长势正好' : p.growth >= 15 ? '抽了新叶' : '刚冒芽'

  function list() {
    return data.items.map((p) => ({ ...p, stage: stageOf(p) }))
  }

  function snapshot() {
    return {
      count: data.items.length,
      items: list().map((p) => ({
        id: p.id,
        name: p.name,
        water: Math.round(p.water),
        nutrient: Math.round(p.nutrient),
        growth: Math.round(p.growth),
        health: Math.round(p.health),
        stage: p.stage,
      })),
    }
  }

  /** 注入给模型的上下文行（植物这块）。 */
  function promptLines({ now = Date.now() } = {}) {
    if (data.items.length === 0) return []
    const lines = []
    for (const p of data.items) {
      const bits = []
      if (p.water < 30) bits.push('土干得发白')
      if (p.nutrient < 25) bits.push('有点缺肥')
      if (p.health < 60) bits.push('叶子有点蔫')
      if (p.growth >= 100) bits.push('已经长得很好')
      lines.push(
        `植物「${p.name}」：${stageOf(p)}（生长 ${Math.round(p.growth)}%），水 ${Math.round(p.water)}、肥 ${Math.round(p.nutrient)}、健康 ${Math.round(p.health)}${bits.length ? '，' + bits.join('、') : ''}`,
      )
    }
    return lines
  }

  /** 找出需要照顾的（缺水/缺肥/健康低），供她主动开口用。 */
  function needing({ now = Date.now() } = {}) {
    return data.items.filter((p) => p.water < 28 || p.nutrient < 22 || p.health < 60)
  }

  return { state: () => data, save, tick, water, feed, sun, add, remove, list, snapshot, promptLines, needing, pick }
}
