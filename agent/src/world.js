/**
 * world.js —— 把 Minecraft 世界「翻译」成文字状态（对标星露谷 Observer.cs）
 *
 * 设计要点（学星露谷的经验）：
 *  1. 每次行动前先给一份**紧凑**的状态：坐标、血量、饥饿、背包、手持、周围方块摘要、
 *     附近实体、时间天气。不要 dump 整个世界，token 要省。
 *  2. 大段不常变的内容（图例）只给一次，之后省略。
 *  3. 玩家/聊天单独一节，放在最前面 —— 因为「听人说话」优先级最高。
 */

const DIRS = [
  [0, -1, '北(-z)'], [0, 1, '南(+z)'], [-1, 0, '西(-x)'], [1, 0, '东(+x)'],
]

/**
 * 怪物威胁权重：基于真实 MC 机制给的危险系数，不是瞎排。
 * 苦力怕会自爆、劫掠者/卫道士近战重、史莱姆/僵尸相对温和。
 *
 * 曾经在 sense.js（perceive）和 actions.js（hunt）各写一遍同样的表——
 * 两处分别维护，改一个很容易漏改另一个。现在统一从这里 import，只有一份。
 */
export const MOB_THREAT = {
  creeper: 5, warden: 6, ravager: 4, evoker: 4, vindicator: 3,
  witch: 2.5, enderman: 2.5, pillager: 2.5, phantom: 2,
  skeleton: 2, stray: 2, piglin: 1.8, cave_spider: 1.8, drowned: 1.2, spider: 1.2,
  zombie: 1, husk: 1, zombie_villager: 1, magma_cube: 1, slime: 0.5,
}

/** 查威胁系数，没表里的怪默认按「中等」(1) 算，不会被忽略 */
export const mobThreat = (name) => MOB_THREAT[name] ?? 1

/** 方块 id → 简短中文名，减少 token */
const SHORT = {
  air: '空', cave_air: '空', void_air: '空',
  grass_block: '草方块', dirt: '泥土', stone: '石头', cobblestone: '圆石',
  oak_log: '橡木', birch_log: '白桦木', spruce_log: '云杉木', jungle_log: '丛林木',
  oak_leaves: '橡树叶', birch_leaves: '白桦叶', water: '水', lava: '岩浆',
  sand: '沙子', gravel: '砂砾', oak_planks: '木板', crafting_table: '工作台',
  furnace: '熔炉', chest: '箱子', coal_ore: '煤矿', iron_ore: '铁矿',
  gold_ore: '金矿', diamond_ore: '钻石矿', oak_sapling: '橡树苗',
  short_grass: '草', tall_grass: '高草', poppy: '虞美人', dandelion: '蒲公英',
  // 每种木头都要有，否则会落到下面的兜底规则、显示成 "jungleplanks" 这种糊在一起的名字
  oak_wood: '橡木块', birch_wood: '白桦木块', spruce_wood: '云杉木块',
  jungle_wood: '丛林木块', acacia_wood: '金合欢木块', dark_oak_wood: '深色橡木块',
  birch_planks: '白桦木板', spruce_planks: '云杉木板', jungle_planks: '丛林木木板',
  acacia_planks: '金合欢木板', dark_oak_planks: '深色橡木木板',
  cobblestone: '圆石', deepslate: '深板岩', andesite: '安山岩',
  // 石镐的三条配方用的就是这三种，缺翻译会让报错中英混排（实测踩到）
  cobbled_deepslate: '深板岩圆石', blackstone: '黑石',
  diorite: '闪长岩', granite: '花岗岩', tuff: '凝灰岩',
  redstone_ore: '红石矿', lapis_ore: '青金石矿', emerald_ore: '绿宝石矿',
  copper_ore: '铜矿', deepslate_iron_ore: '深层铁矿', deepslate_coal_ore: '深层煤矿',
  torch: '火把', stick: '木棍', coal: '煤炭', iron_ingot: '铁锭', diamond: '钻石',
  apple: '苹果', bread: '面包', cooked_beef: '牛排', bucket: '桶',
  wooden_pickaxe: '木镐', stone_pickaxe: '石镐', iron_pickaxe: '铁镐',
  wooden_axe: '木斧', stone_axe: '石斧', iron_axe: '铁斧',
  wooden_sword: '木剑', stone_sword: '石剑', iron_sword: '铁剑',
  oak_door: '橡木门', white_bed: '白床', red_bed: '红床',
  oak_fence_gate: '橡木栅栏门', oak_trapdoor: '橡木活板门',
  ladder: '梯子', water_bucket: '水桶', lava_bucket: '岩浆桶',
}

/**
 * 方块/物品名 → 简短中文名。
 * 兜底：下划线换成空格（不要直接删掉，否则 jungle_planks 会变成没断词的
 * "jungleplanks"，读起来很费劲，而且看不出是两个词）。
 */
export const shortName = (name) => SHORT[name] ?? String(name ?? '').replace(/_/g, ' ')

const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d)

/** 把 Vec3 之类的坐标压成 "x,y,z" */
export const posKey = (p) => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`

/**
 * 世界时间描述：MC 一天 24000 tick，0 = 日出 6:00。
 * 返回 { ticks, clock: '14:30', phase: 'day'|'dusk'|'night'|'dawn', light }
 */
export function worldTime(bot) {
  const ticks = bot.time?.timeOfDay ?? 0
  const totalMin = ((ticks / 1000 + 6) * 60) % 1440
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0')
  const mm = String(Math.floor(totalMin % 60)).padStart(2, '0')
  let phase = 'day'
  let light = '亮'
  if (ticks >= 12000 && ticks < 13000) { phase = 'dusk'; light = '转暗' }
  else if (ticks >= 13000 && ticks < 23000) { phase = 'night'; light = '黑' }
  else if (ticks >= 23000) { phase = 'dawn'; light = '将亮' }
  return { ticks, clock: `${hh}:${mm}`, phase, light }
}

/** 背包：只列非空格，按「工具 / 方块 / 其他」分组，压缩成一行行 */
export function inventoryLines(bot, maxSlots = 40) {
  const items = bot.inventory?.items?.() ?? []
  if (!items.length) return ['（空）']
  const groups = { tool: [], block: [], other: [] }
  for (const it of items.slice(0, maxSlots)) {
    const name = shortName(it.name)
    const line = `${name}×${it.count}`
    if (it.name.endsWith('_pickaxe') || it.name.endsWith('_axe') || it.name.endsWith('_sword')
      || it.name.endsWith('_shovel') || it.name.endsWith('_hoe') || it.name === 'shears'
      || it.name === 'fishing_rod' || it.name === 'bow') groups.tool.push(line)
    else if (it.name.endsWith('_log') || it.name.endsWith('_planks') || it.name.includes('stone')
      || it.name === 'dirt' || it.name === 'sand' || it.name === 'gravel'
      || it.name.endsWith('_ore') || it.name === 'cobblestone') groups.block.push(line)
    else groups.other.push(line)
  }
  const out = []
  if (groups.tool.length) out.push('工具：' + groups.tool.join(' '))
  if (groups.block.length) out.push('方块：' + groups.block.join(' '))
  if (groups.other.length) out.push('其他：' + groups.other.slice(0, 24).join(' ')
    + (groups.other.length > 24 ? ` …共${groups.other.length}种` : ''))
  const used = items.reduce((s, i) => s + i.count, 0)
  out.push(`（${items.length} 格 / ${used} 件）`)
  return out
}

/**
 * 周围方块摘要：以自己所在格为中心，扫半径 r 的水平面 + 上下几格，
 * 只报告「不是空气」的东西，按距离由近到远。这样 AI 能判断「前面有树/有墙/有水」。
 */
export function surroundings(bot, r = 6) {
  const base = bot.entity?.position
  if (!base) return ['（还没进世界）']
  const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
  // blockAt 需要 Vec3（内部会调 pos.floored()），传普通对象会抛 "pos.floored is not a function"
  const Vec3 = base.constructor
  const at = (x, y, z) => bot.blockAt(new Vec3(x, y, z))
  const found = new Map()
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dy = -2; dy <= 3; dy++) {
        const p = at(bx + dx, by + dy, bz + dz)
        if (!p || p.name === 'air' || p.name === 'cave_air' || p.name === 'void_air') continue
        const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.5
        const key = p.name
        const cur = found.get(key)
        const entry = { name: p.name, n: 1, d, at: { x: bx + dx, y: by + dy, z: bz + dz } }
        if (!cur) found.set(key, entry)
        else { cur.n++; if (d < cur.d) { cur.d = d; cur.at = entry.at } }
      }
    }
  }
  if (!found.size) return ['四周空旷（6 格内没有实体方块？可能在虚空里）']
  const list = [...found.values()].sort((a, b) => a.d - b.d).slice(0, 14)
  return list.map((e) => {
    const dx = e.at.x - bx, dz = e.at.z - bz, dy = e.at.y - by
    const dir = []
    if (dz < 0) dir.push('北')
    if (dz > 0) dir.push('南')
    if (dx < 0) dir.push('西')
    if (dx > 0) dir.push('东')
    return `${shortName(e.name)}×${e.n} 最近在(${e.at.x},${e.at.y},${e.at.z})${dir.length ? ' ' + dir.join('') : ''}${dy ? (dy > 0 ? ` 高${dy}` : ` 低${-dy}`) : ''}`
  })
}

/** 附近实体：玩家优先，然后是怪（含距离），最后是动物/掉落物数量 */
export function nearbyEntities(bot, radius = 16) {
  const out = []
  const players = Object.values(bot.players ?? {}).filter((p) => p.entity && p.username !== bot.username)
  for (const p of players) {
    const d = p.entity.position.distanceTo(bot.entity.position)
    out.push({ kind: 'player', name: p.username, d, pos: p.entity.position })
  }
  for (const e of Object.values(bot.entities ?? {})) {
    if (e === bot.entity) continue
    const d = e.position.distanceTo(bot.entity.position)
    if (d > radius) continue
    if (e.type === 'player') continue
    if (e.type === 'mob' || e.type === 'hostile') out.push({ kind: 'mob', name: e.name || e.type, d, pos: e.position })
    else if (e.name === 'item') out.push({ kind: 'item', name: '掉落物', d, pos: e.position })
  }
  out.sort((a, b) => a.d - b.d)
  return out
}

/**
 * 构建完整状态文本。full=true 时连图例一起给。
 * @param {object} bot
 * @param {{full?:boolean, chat?:string[]}} opts
 */
export function buildState(bot, opts = {}) {
  const s = []
  const p = bot.entity?.position
  const wt = worldTime(bot)
  const hp = bot.health ?? 20
  const food = bot.food ?? 20

  s.push('## 基本状态')
  s.push(`坐标：${p ? `(${fmt(p.x)},${fmt(p.y)},${fmt(p.z)})` : '未知'}  维度：${bot.game?.dimension ?? '?'}`)
  s.push(`生命：${fmt(hp)}/20  饥饿：${fmt(food)}/20  经验等级：${bot.experience?.level ?? 0}`)
  s.push(`时间：${wt.clock}（${wt.phase === 'night' ? '夜晚⚠' : wt.phase === 'dusk' ? '黄昏' : wt.phase === 'dawn' ? '黎明' : '白天'}，光照${wt.light}）  天气：${bot.thunderState > 0 ? '雷雨' : bot.rainState > 0 ? '下雨' : '晴'}`)
  if (hp <= 6) s.push('⚠ 生命很低，先吃东西或撤退')
  if (food <= 6) s.push('⚠ 饥饿很低，吃东西，否则会掉血')

  if (opts.chat?.length) {
    s.push('')
    s.push('## 有人在游戏里说话（优先回应）')
    for (const line of opts.chat) s.push(line)
  }

  // 世界事件（生命/死亡/进出…）单独一节。
  // 以前和聊天混在同一节里，看起来像「也有人在跟我说话」，
  // 结果插件把「我死了」当成一条对话投出去、还投到了别的会话。
  if (opts.notes?.length) {
    s.push('')
    s.push('## 游戏内动态（背景信息，通常不用专门回应）')
    for (const line of opts.notes) s.push(line)
  }

  s.push('')
  s.push('## 手持')
  const held = bot.heldItem
  s.push(held ? `${shortName(held.name)}×${held.count}` : '（空手）')

  s.push('')
  s.push('## 背包')
  s.push(...inventoryLines(bot))

  s.push('')
  s.push('## 周围（6 格内实体方块，按接近程度）')
  s.push(...surroundings(bot, 6))

  const ents = nearbyEntities(bot, 16)
  s.push('')
  s.push('## 附近实体（16 格内）')
  if (!ents.length) s.push('（没有其他玩家、怪或掉落物）')
  else {
    for (const e of ents.slice(0, 12)) {
      const ps = e.pos
      s.push(`- ${e.kind === 'player' ? '👤玩家' : e.kind === 'mob' ? '👹' : '📦'} ${e.name} 距离${fmt(e.d)} 在(${Math.floor(ps.x)},${Math.floor(ps.y)},${Math.floor(ps.z)})`)
    }
    const hostile = ents.filter((e) => e.kind === 'mob').length
    if (hostile) s.push(`⚠ 附近有 ${hostile} 只怪`)
  }

  if (opts.full) {
    s.push('')
    s.push('## 名词说明')
    s.push('坐标 x 向东增大、z 向南增大、y 是高度。北=-z、南=+z、西=-x、东=+x。')
  }
  return s.join('\n')
}

/** 状态指纹：用来判断「世界有没有变化」，没变化就不必让模型再看一遍 */
export function stateFingerprint(bot) {
  const p = bot.entity?.position
  if (!p) return 'no-entity'
  const inv = (bot.inventory?.items?.() ?? []).map((i) => `${i.name}x${i.count}`).join(',')
  return [
    Math.floor(p.x), Math.floor(p.y), Math.floor(p.z),
    Math.round(bot.health ?? 0), Math.round(bot.food ?? 0),
    heldHash(bot), inv,
  ].join('|')
}

const heldHash = (bot) => (bot.heldItem ? `${bot.heldItem.name}x${bot.heldItem.count}` : '-')

export { DIRS }
