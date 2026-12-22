// pets.js —— 宠物：不区分物种，所有宠物走同一套逻辑。
//
// 物种名（猫、狗、兔子…）只是标签，不参与任何数值计算。
// 每只宠物有：饥饿 (hunger)、精力 (energy)、心情 (mood)、亲密度 (bond)、
// 清洁 (clean)；需要喂食、陪玩、遛、洗澡。
//
// 谁都能喂：主人（面板/对话）和她自己都走同一个 feed()。
// 存 pets.json。初始 0 只。
import { join } from 'node:path'
import { readJson, writeJson } from './store.js'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0))

function seed() {
  return { version: 1, lastTickAt: 0, items: [] }
}

/**
 * 数一段 [from, to] 里有多少小时落在 predicate(hour) 为真的时段。
 * 按整点切分，跨昼夜边界时也能分别计数。
 */
function countHoursInRange(from, to, predicate) {
  if (!(to > from)) return 0
  let total = 0
  let cursor = from
  // 每次推进到下一个整点，避免长区间退化成逐小时循环
  while (cursor < to) {
    const d = new Date(cursor)
    const nextHour = new Date(cursor)
    nextHour.setMinutes(0, 0, 0)
    nextHour.setHours(d.getHours() + 1)
    const segEnd = Math.min(to, nextHour.getTime())
    const span = (segEnd - cursor) / 3_600_000
    if (span > 0 && predicate(d.getHours())) total += span
    cursor = segEnd
    if (segEnd <= cursor - span) break
  }
  return total
}

export function createPets(dir) {
  const file = join(dir, 'pets.json')
  let data = { ...seed(), ...readJson(file, seed()) }
  if (!Array.isArray(data.items)) data.items = []

  const save = () => writeJson(file, data)

  /** 时间推进：饿起来、精力恢复、心情下滑、变脏。 */
  function tick({ now = Date.now() } = {}) {
    // lastTickAt 为 0（新建/从未 tick）时按「现在」算，避免把几十万小时一次性折算
    // 首次 tick：只把锚点钉在「现在」，不动数值。否则 lastTickAt 永远回填不进去，
    // 每拍都算成 0 小时，植物/宠物会永远停在初始值（2026-12-04 的 bug）。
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
    // 按小时分段累计精力：不能只看结束时刻，否则 23:00→06:00 会被整段算成白天。
    const nightHours = countHoursInRange(last, now, (h) => h >= 23 || h < 6)
    const dayHours = Math.max(0, hours - nightHours)

    for (const p of data.items) {
      // 饿：每小时 +2.6
      p.hunger = clamp(p.hunger + 2.6 * hours, 0, 100)
      // 精力：夜间 +7/时（一晚约 +49，够补两次遛）；白天按当前水平决定涨还是掉，
      // 低于 30 时小幅回升（相当于它自己趴着歇）。
      const dayRate = p.energy < 30 ? 2.2 : -1.0
      p.energy = clamp(p.energy + 7 * nightHours + dayRate * dayHours, 0, 100)
      // 清洁：变脏
      p.clean = clamp(p.clean - 1.1 * hours, 0, 100)
      // 心情：饿/脏/没精力会掉，否则缓慢回升
      const bad = p.hunger > 72 || p.clean < 28 || p.energy < 25
      p.mood = bad ? clamp(p.mood - 2.2 * hours, 0, 100) : clamp(p.mood + 0.6 * hours, 0, 100)

      // 饿到不行提醒一次（6 小时内不重复）
      if (p.hunger > 78 && now - (p.hungryNoticeAt || 0) > 6 * 3_600_000) {
        p.hungryNoticeAt = now
        notices.push({ type: 'hungry', pet: { ...p } })
      }
    }
    save()
    return notices
  }

  /** 喂食：byOwner 标记是谁喂的（主人 / 她自己），逻辑完全一致。 */
  function feed(text = '', { now = Date.now(), amount = 34, byOwner = true } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那只宠物。' : '家里还没有宠物。' }
    const before = p.hunger
    p.hunger = clamp(p.hunger - amount, 0, 100)
    p.mood = clamp(p.mood + 4, 0, 100)
    p.bond = clamp(p.bond + (byOwner ? 1.5 : 0.8), 0, 100)
    p.lastFeedAt = now
    save()
    return { ok: true, message: `喂了「${p.name}」：饥饿 ${Math.round(before)}→${Math.round(p.hunger)}`, pet: p }
  }

  /** 带出去遛：消耗精力，涨心情和亲密度，回来会困。 */
  function walk(text = '', { now = Date.now() } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那只宠物。' : '家里还没有宠物。' }
    const hour = new Date(now).getHours()
    if (hour >= 23 || hour < 6) return { ok: false, message: '大半夜的，别遛了。' }
    if (p.energy < 25) return { ok: false, message: `「${p.name}」累得走不动了，先让它歇会儿。` }
    p.energy = clamp(p.energy - 22, 0, 100)
    p.mood = clamp(p.mood + 14, 0, 100)
    p.bond = clamp(p.bond + 3, 0, 100)
    p.clean = clamp(p.clean - 8, 0, 100)
    p.hunger = clamp(p.hunger + 6, 0, 100)
    p.lastWalkAt = now
    p.walks = (Number(p.walks) || 0) + 1
    save()
    return {
      ok: true,
      message: `带「${p.name}」出去走了一圈：心情 ${Math.round(p.mood)}、亲密度 ${Math.round(p.bond)}（第 ${p.walks} 次）`,
      pet: p,
    }
  }

  /** 陪玩（不出门，在家里逗一会儿）。 */
  function play(text = '', { now = Date.now() } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那只宠物。' : '家里还没有宠物。' }
    if (p.energy < 15) return { ok: false, message: `「${p.name}」没什么力气，让它睡会儿吧。` }
    p.energy = clamp(p.energy - 12, 0, 100)
    p.mood = clamp(p.mood + 11, 0, 100)
    p.bond = clamp(p.bond + 2, 0, 100)
    p.lastPlayAt = now
    save()
    return { ok: true, message: `陪「${p.name}」玩了一会儿：心情 ${Math.round(p.mood)}、亲密度 ${Math.round(p.bond)}`, pet: p }
  }

  /** 洗澡：清洁度拉满，心情小幅上升。 */
  function clean(text = '', { now = Date.now() } = {}) {
    const p = pick(text)
    if (!p) return { ok: false, message: data.items.length ? '没找到那只宠物。' : '家里还没有宠物。' }
    const before = p.clean
    p.clean = 100
    p.mood = clamp(p.mood + 5, 0, 100)
    p.lastCleanAt = now
    save()
    return { ok: true, message: `给「${p.name}」洗了澡：清洁 ${Math.round(before)}→100`, pet: p }
  }

  /** 领养一只。name 只是标签。 */
  function adopt(name, { now = Date.now() } = {}) {
    const label = String(name || '').trim().slice(0, 20)
    if (!label) return { ok: false, message: '得给新宠物起个名字。' }
    if (data.items.length >= 6) return { ok: false, message: '家里养不下更多了（上限 6 只）。' }
    const entry = {
      id: `pet-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      adoptedAt: now,
      hunger: 30,
      energy: 75,
      mood: 70,
      bond: 10,
      clean: 90,
      walks: 0,
      lastFeedAt: now,
      lastWalkAt: 0,
      lastPlayAt: 0,
      lastCleanAt: now,
      hungryNoticeAt: 0,
    }
    data.items.push(entry)
    save()
    return { ok: true, message: `领养了「${label}」。`, pet: entry }
  }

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
    if (!p) return { ok: false, message: '没找到那只宠物。' }
    data.items = data.items.filter((x) => x.id !== p.id)
    save()
    return { ok: true, message: `「${p.name}」不在了。` }
  }

  const moodWord = (p) => (p.mood >= 78 ? '很高兴' : p.mood >= 58 ? '还不错' : p.mood >= 38 ? '有点蔫' : '不太开心')
  const bondWord = (p) => (p.bond >= 80 ? '特别黏人' : p.bond >= 55 ? '很亲近' : p.bond >= 30 ? '认人了' : '还有点生分')

  function list() {
    return data.items.map((p) => ({ ...p, moodWord: moodWord(p), bondWord: bondWord(p) }))
  }

  function snapshot() {
    return {
      count: data.items.length,
      items: list().map((p) => ({
        id: p.id,
        name: p.name,
        hunger: Math.round(p.hunger),
        energy: Math.round(p.energy),
        mood: Math.round(p.mood),
        bond: Math.round(p.bond),
        clean: Math.round(p.clean),
        walks: Number(p.walks) || 0,
        moodWord: p.moodWord,
        bondWord: p.bondWord,
      })),
    }
  }

  function promptLines({ now = Date.now() } = {}) {
    if (data.items.length === 0) return []
    return data.items.map((p) => {
      const bits = []
      if (p.hunger > 70) bits.push('肚子饿得直叫')
      if (p.energy < 25) bits.push('没什么精神')
      if (p.clean < 30) bits.push('有点脏了')
      if (p.mood < 40) bits.push('蔫蔫的')
      return `宠物「${p.name}」：${moodWord(p)}，${bondWord(p)}（亲密度 ${Math.round(p.bond)}），饥饿 ${Math.round(p.hunger)}、精力 ${Math.round(p.energy)}、清洁 ${Math.round(p.clean)}${bits.length ? '，' + bits.join('、') : ''}`
    })
  }

  function needing({ now = Date.now() } = {}) {
    return data.items.filter((p) => p.hunger > 72 || p.clean < 30 || p.mood < 40)
  }

  return { state: () => data, save, tick, feed, walk, play, clean, adopt, remove, list, snapshot, promptLines, needing, pick }
}
