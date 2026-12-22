/**
 * sense.js —— 感知层（只读，不改变世界）
 *
 * 为什么单独拆出来：
 *   `state` 是「一次看全」的大杂烩，跟在每次行动前看一样，但它每次都要扫
 *   6 格内所有方块 + 16 格内所有实体，token 和时间都不便宜。
 *   实际玩的时候绝大多数追问是**很窄**的：「我在哪」「这个坐标是什么方块」
 *   「背包里有几块木板」「附近有没有怪」。
 *   给它一条针对性的命令，比让它再读一遍完整 state 省得多 —— 感知粒度太粗，
 *   思考链就长。
 *
 * 约定：
 *   - 全部**只读**，不发任何会改变世界的包；返回一句话，带 ⚠ 的是需要注意的。
 *   - 失败一律以「失败：」开头并说清楚原因。
 */

import { shortName, worldTime, posKey, mobThreat } from './world.js'
import pf from 'mineflayer-pathfinder'
const { goals } = pf

const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d)
const vecOf = (bot, x, y, z) => new bot.entity.position.constructor(x, y, z)

/** 朝向的名称（mineflayer 的 yaw：0=南，π/2=西，π=北，-π/2=东） */
/**
 * yaw → 方向名。
 * ⚠ 和 actions.js 的 DIR_YAW 必须严格互为反函数（那边实测过：
 *   yaw=0 朝北、yaw=π 朝南）。这里原来把 yaw=0 判成「南」，导致
 *   status 里的「朝向」和实际走的方向相反，排查门的问题时被误导过一次。
 */
export function facingName(yaw) {
  const t = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  if (t < Math.PI / 4 || t >= Math.PI * 7 / 4) return '北(-z)'
  if (t < Math.PI * 3 / 4) return '东(+x)'
  if (t < Math.PI * 5 / 4) return '南(+z)'
  return '西(-x)'
}

export function createSense(bot) {
  const V = (x, y, z) => vecOf(bot, x, y, z)

  /** 我在哪：坐标 + 朝向 + 维度 + 站在什么方块上 */
  const pos = () => {
    const p = bot.entity?.position
    if (!p) return '失败：还没进入世界'
    const under = bot.blockAt(V(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)))
    const wt = worldTime(bot)
    return `成功：位置 (${fmt(p.x)},${fmt(p.y)},${fmt(p.z)})  格坐标 (${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
      + `\n朝向：${facingName(bot.entity.yaw)}`
      + `\n脚下：${under ? shortName(under.name) : '未知'}`
      + `\n维度：${bot.game?.dimension ?? '?'}   时间：${wt.clock}（${wt.phase}）`
  }

  /** 坐标上是什么方块 */
  const blockAt = (x, y, z) => {
    if (x === undefined || y === undefined || z === undefined) return '失败：要给 x y z 三个坐标'
    const b = bot.blockAt(V(Number(x), Number(y), Number(z)))
    if (!b) return `失败：(${x},${y},${z}) 读不到（超出加载范围？）`
    const extra = []
    if (b.name === 'air') extra.push('空气')
    else {
      if (b.diggable === false) extra.push('挖不动（需要正确工具或太硬）')
      if (b.name.endsWith('_ore')) extra.push('是矿石')
      if (b.name.endsWith('_log')) extra.push('是树干')
      if (b.name === 'water' || b.name === 'lava') extra.push('是液体，别掉进去')
    }
    return `成功：(${x},${y},${z}) = ${shortName(b.name)}（${b.name}）${extra.length ? '  ' + extra.join('，') : ''}`
  }

  /** 背包：全列 / 只查一样东西 / 只看工具 */
  const inv = (item) => {
    const items = bot.inventory?.items?.() ?? []
    if (!items.length) return '成功：背包是空的'
    if (item) {
      // 支持模糊：给 "planks" 也能匹配 jungle_planks
      const hit = items.filter((i) => i.name.includes(item))
      if (!hit.length) return `成功：背包里没有包含「${item}」的东西（现有 ${items.length} 种）`
      return '成功：' + hit.map((i) => `${shortName(i.name)}×${i.count}（${i.name}）`).join('  ')
    }
    const total = items.reduce((s, i) => s + i.count, 0)
    const lines = items.map((i) => `- ${shortName(i.name)}×${i.count}  [${i.name}]`)
    return `成功：${items.length} 格 / ${total} 件\n${lines.join('\n')}`
  }

  /** 手持 */
  const held = () => {
    const h = bot.heldItem
    return h ? `成功：手里拿着 ${shortName(h.name)}×${h.count}（${h.name}）` : '成功：空手'
  }

  /** 附近实体：玩家 / 怪 / 掉落物，按距离排 */
  const entities = (radius = 16) => {
    const r = Number(radius) || 16
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const out = []
    for (const p of Object.values(bot.players ?? {})) {
      if (!p.entity || p.username === bot.username) continue
      out.push({ t: '👤玩家', n: p.username, e: p.entity })
    }
    for (const e of Object.values(bot.entities ?? {})) {
      if (e === me) continue
      if (e.type === 'player') continue
      const d = e.position.distanceTo(me.position)
      if (d > r) continue
      if (e.type === 'mob' || e.type === 'hostile') out.push({ t: '👹怪', n: e.name || e.type, e })
      else if (e.name === 'item') out.push({ t: '📦掉落物', n: e.name, e })
      else if (e.type === 'animal') out.push({ t: '🐄动物', n: e.name || e.type, e })
    }
    if (!out.length) return `成功：${r} 格内没有其他玩家、怪、掉落物或动物`
    for (const o of out) o.d = o.e.position.distanceTo(me.position)
    out.sort((a, b) => a.d - b.d)
    const lines = out.slice(0, 20).map((o) => {
      const p = o.e.position
      return `- ${o.t} ${o.n}  距离${fmt(o.d)}  在(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
    })
    const mobs = out.filter((o) => o.t === '👹怪').length
    const warn = mobs ? `\n⚠ 附近有 ${mobs} 只怪` : ''
    return `成功：${r} 格内 ${out.length} 个实体\n${lines.join('\n')}${warn}`
  }

  /** 附近的怪（只看威胁） */
  const mobs = (radius = 16) => {
    const r = Number(radius) || 16
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const list = Object.values(bot.entities ?? {})
      .filter((e) => e !== me && (e.type === 'mob' || e.type === 'hostile'))
      .map((e) => ({ e, d: e.position.distanceTo(me.position) }))
      .filter((x) => x.d <= r)
      .sort((a, b) => a.d - b.d)
    if (!list.length) return `成功：${r} 格内没有怪`
    return '成功：最近的怪\n' + list.slice(0, 12).map(({ e, d }) => {
      const p = e.position
      return `- ${e.name || e.type}  距离${fmt(d)}  在(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
    }).join('\n') + `\n⚠ 共 ${list.length} 只，生命 ${Math.round(bot.health)}/20`
  }

  /** 附近的掉落物坐标（挖完东西捡不到时用） */
  const drops = (radius = 16) => {
    const r = Number(radius) || 16
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const list = Object.values(bot.entities ?? {})
      .filter((e) => e.name === 'item')
      .map((e) => ({ e, d: e.position.distanceTo(me.position) }))
      .filter((x) => x.d <= r)
      .sort((a, b) => a.d - b.d)
    if (!list.length) return `成功：${r} 格内没有掉落物`
    return `成功：${list.length} 个掉落物\n` + list.slice(0, 16).map(({ e, d }) => {
      const p = e.position
      return `- 距离${fmt(d)} 在(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
    }).join('\n')
  }

  /** 附近玩家（谁在线、在哪、多远） */
  const players = () => {
    const list = Object.values(bot.players ?? {}).filter((p) => p.username !== bot.username)
    if (!list.length) return '成功：现在只有我在线'
    const me = bot.entity
    return '成功：在线玩家\n' + list.map((p) => {
      if (!p.entity) return `- ${p.username}（在线，但看不到位置，可能在别的维度）`
      const d = me ? p.entity.position.distanceTo(me.position) : -1
      const q = p.entity.position
      return `- ${p.username}  距离${fmt(d)}  在(${Math.floor(q.x)},${Math.floor(q.y)},${Math.floor(q.z)})`
    }).join('\n')
  }

  /** 时间与天气 */
  const time = () => {
    const wt = worldTime(bot)
    const weather = bot.thunderState > 0 ? '雷雨' : bot.rainState > 0 ? '下雨' : '晴'
    const tip = wt.phase === 'night' ? '\n⚠ 天黑了，野外会刷怪，考虑点火把或找地方待着'
      : wt.phase === 'dusk' ? '\n天要黑了' : ''
    return `成功：游戏时间 ${wt.clock}（${wt.phase === 'day' ? '白天' : wt.phase === 'night' ? '夜晚' : wt.phase === 'dusk' ? '黄昏' : '黎明'}）`
      + `\n天气：${weather}   维度：${bot.game?.dimension ?? '?'}${tip}`
  }

  /** 生命与饥饿 */
  const health = () => {
    const h = Math.round(bot.health ?? 0)
    const f = Math.round(bot.food ?? 0)
    const warn = []
    if (h <= 6) warn.push('⚠ 生命很低，先吃东西或撤退')
    if (f <= 6) warn.push('⚠ 饥饿很低，不吃会掉血')
    return `成功：生命 ${h}/20   饥饿 ${f}/20   经验等级 ${bot.experience?.level ?? 0}`
      + (warn.length ? '\n' + warn.join('\n') : '')
  }

  /**
   * 扫描周围：按方块名统计（不返回每个坐标，只给数量和最近位置）。
   * 比 state 的「周围」更可调：可以只找某一种方块、可以改半径。
   */
  const scan = (radius = 8, filter) => {
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const r = Math.max(1, Math.min(32, Number(radius) || 8))
    const base = me.position
    const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
    const found = new Map()
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dz * dz > r * r) continue
        for (let dy = -6; dy <= 6; dy++) {
          const b = bot.blockAt(V(bx + dx, by + dy, bz + dz))
          if (!b || b.name === 'air' || b.name === 'cave_air' || b.name === 'void_air') continue
          if (filter && !b.name.includes(filter)) continue
          const key = b.name
          const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.5
          const cur = found.get(key)
          if (!cur) found.set(key, { name: b.name, n: 1, d, at: { x: b.position.x, y: b.position.y, z: b.position.z } })
          else { cur.n++; if (d < cur.d) { cur.d = d; cur.at = { x: b.position.x, y: b.position.y, z: b.position.z } } }
        }
      }
    }
    if (!found.size) return `成功：半径 ${r} 内没有${filter ? `名字含「${filter}」的` : ''}实体方块`
    const list = [...found.values()].sort((a, b) => a.d - b.d)
    const lines = list.slice(0, 20).map((e) =>
      `- ${shortName(e.name)}×${e.n}  最近在(${e.at.x},${e.at.y},${e.at.z}) 距离${fmt(e.d)}`)
    return `成功：半径 ${r} 内 ${list.length} 种方块\n${lines.join('\n')}`
  }

  /** 找最近的某种方块（返回坐标，方便直接 dig/goto） */
  const find = async (name, radius = 32) => {
    const r = Math.max(2, Math.min(64, Number(radius) || 32))
    if (!name) return '失败：要找什么方块？（例：find name=oak_log radius=48）'
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const base = me.position
    const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
    let best = null
    let count = 0
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dz * dz > r * r) continue
        for (let dy = -14; dy <= 14; dy++) {
          const b = bot.blockAt(V(bx + dx, by + dy, bz + dz))
          if (!b || b.name === 'air') continue
          // 支持 _log 这种后缀写法（找所有木头）
          const hit = name.startsWith('_') ? b.name.endsWith(name) : b.name.includes(name)
          if (!hit) continue
          count++
          const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.7
          if (!best || d < best.d) best = { name: b.name, x: b.position.x, y: b.position.y, z: b.position.z, d }
        }
      }
    }
    if (!best) return `失败：半径 ${r} 内没有名字含「${name}」的方块（换个名字或半径再试）`
    return `成功：最近的 ${shortName(best.name)} 在 (${best.x},${best.y},${best.z})，距离 ${fmt(best.d)}`
      + `\n（半径 ${r} 内共 ${count} 个）`
      + `\n可以直接 dig ${best.x} ${best.y} ${best.z} 或 goto ${best.x} ${best.y} ${best.z}`
  }

  /** 脚下/头顶安全检查：会不会掉下去、会不会被闷 */
  const safe = () => {
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const p = me.position
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z)
    const feet = bot.blockAt(V(bx, by, bz))
    const below = bot.blockAt(V(bx, by - 1, bz))
    const head = bot.blockAt(V(bx, by + 1, bz))
    const isSolid = (b) => b && b.name !== 'air' && b.name !== 'water' && b.name !== 'lava'
    const tips = []
    if (!isSolid(below)) tips.push('⚠ 脚下没有实心方块，再往前会掉下去')
    if (below && (below.name === 'water' || below.name === 'lava')) tips.push(`⚠ 脚下是${shortName(below.name)}`)
    if (!isSolid(head)) tips.push('头顶是空的（可以跳，但也可能被上方掉落物砸到）')
    const near = Object.values(bot.entities ?? {})
      .filter((e) => e.type === 'mob' || e.type === 'hostile')
      .filter((e) => e.position.distanceTo(me.position) <= 8)
    if (near.length) tips.push(`⚠ 8 格内有 ${near.length} 只怪`)
    if ((bot.health ?? 20) <= 8) tips.push('⚠ 生命偏低')
    return `成功：脚下 ${below ? shortName(below.name) : '未知'}，站立格 ${feet ? shortName(feet.name) : '?'}，头顶 ${head ? shortName(head.name) : '未知'}`
      + (tips.length ? '\n' + tips.join('\n') : '\n目前看起来安全')
  }

  /** 从当前位置怎么走到某个坐标（只算路线，不执行） */
  const route = (x, y, z) => {
    if (x === undefined || y === undefined || z === undefined) return '失败：要给 x y z'
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const d = me.position.distanceTo(V(Number(x), Number(y), Number(z)))
    const dx = Number(x) - me.position.x
    const dz = Number(z) - me.position.z
    const dy = Number(y) - me.position.y
    const dir = []
    if (dz < -0.5) dir.push('北')
    if (dz > 0.5) dir.push('南')
    if (dx < -0.5) dir.push('西')
    if (dx > 0.5) dir.push('东')
    return `成功：目标 (${x},${y},${z})  直线距离 ${fmt(d)}`
      + `\n方向：${dir.length ? dir.join('') : '就在原地'}   高差：${dy > 0 ? '+' : ''}${fmt(dy)}`
      + `\n${d > 64 ? '比较远，建议直接 goto（会自动寻路绕障碍）' : '可以直接 goto 过去'}`
  }


  /**
   * 超级感知：一次调用给出「现在最该关心什么」的战术简报，而不是一股脑列数据。
   *
   * 和 state / scan / entities 的区别：
   *   那几个是「全量列一遍」，看完还要自己判断「这些信息里哪条要紧」。
   *   perceive 把判断做在前面，按优先级分 5 节输出，危险的永远排最前：
   *     ① 即时危险（生命危急/被围/脚下要命的地形）—— 没有就不会出现这一节
   *     ② 威胁列表（不是单纯按距离，是按「怪的危险度 ÷ 距离」排序——
   *        苦力怕哪怕隔得稍远也比旁边一只僵尸更该优先看到）
   *     ③ 地形与光照（光照够低会刷怪、有没有被堵、旁边是不是液体）
   *     ④ 周围资源（矿/树/床/工作台等「值得去看看」的，不是扫描区里所有方块）
   *     ⑤ 逃生方向（四个方向现在哪个是通的——真打不过的时候不用现查该往哪跑）
   */
  const perceive = (radius = 16) => {
    const me = bot.entity
    if (!me) return '失败：还没进入世界'
    const p = me.position
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z)
    const r = Math.max(6, Math.min(32, Number(radius) || 16))
    const sections = []

    // 威胁权重现在从 world.js 统一拿（和 hunt() 用的是同一份表，不会两边改一个漏一个）
    const hostiles = Object.values(bot.entities ?? {})
      .filter((e) => e !== me && (e.type === 'mob' || e.type === 'hostile'))
      .map((e) => {
        const d = e.position.distanceTo(p)
        const threat = mobThreat(e.name)
        return { e, d, threat, score: threat / Math.max(0.5, d) }
      })
      .filter((x) => x.d <= r)
      .sort((a, b) => b.score - a.score)

    const hp = Math.round(bot.health ?? 20)
    const food = Math.round(bot.food ?? 20)
    const below = bot.blockAt(V(bx, by - 1, bz))

    // ① 即时危险
    const immediate = []
    if (hp <= 6) immediate.push(`生命危急（${hp}/20），随时可能死，先吃东西或撤退`)
    const closeThreats = hostiles.filter((x) => x.d <= 4)
    if (closeThreats.length >= 2) immediate.push(`被 ${closeThreats.length} 只怪围在 4 格内，别硬打，先拉开距离`)
    const creeperClose = hostiles.find((x) => x.e.name === 'creeper' && x.d <= 5)
    if (creeperClose) immediate.push(`苦力怕在 ${fmt(creeperClose.d)} 格外，别靠近——退后用弓或干脆绕开`)
    if (!below || below.name === 'air' || below.name === 'cave_air') immediate.push('脚下是空的，再走一步会掉下去')
    if (below && below.name === 'lava') immediate.push('脚下是岩浆！！立刻离开')
    if (immediate.length) sections.push('## ⚠ 即时危险\n' + immediate.map((s) => '- ' + s).join('\n'))

    // ② 威胁列表
    if (hostiles.length) {
      const lines = hostiles.slice(0, 6).map((x) => {
        const q = x.e.position
        const tag = x.threat >= 3 ? '🔴高危' : x.threat >= 1.5 ? '🟡中等' : '⚪一般'
        return `- ${tag} ${x.e.name}  距离${fmt(x.d)}  在(${Math.floor(q.x)},${Math.floor(q.y)},${Math.floor(q.z)})`
      })
      sections.push(`## 威胁（${hostiles.length} 只，按「危险÷距离」排序）\n` + lines.join('\n'))
    } else {
      sections.push(`## 威胁\n（${r} 格内没有怪）`)
    }

    // ③ 地形与光照
    const terrain = []
    const wt = worldTime(bot)
    const light = below?.skyLight ?? below?.light ?? null
    if (wt.phase !== 'day' && light !== null && light <= 7) {
      terrain.push(`脚下光照 ${light}（≤7 会刷怪），现在是${wt.phase === 'night' ? '夜晚' : '光线暗的时段'}`)
    }
    const around4 = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => bot.blockAt(V(bx + dx, by, bz + dz)))
    const walls = around4.filter((b) => b && b.boundingBox === 'block').length
    if (walls >= 3) terrain.push(`四周 ${walls}/4 面被堵住，空间狭窄（打斗时不好闪避）`)
    if (around4.some((b) => b && b.name === 'lava')) terrain.push('旁边有岩浆')
    else if (around4.some((b) => b && b.name === 'water')) terrain.push('旁边有水')
    sections.push('## 地形\n' + (terrain.length ? terrain.map((s) => '- ' + s).join('\n') : '（看起来正常，没有特别需要注意的）'))

    // ④ 周围资源（矿/树/功能方块——不是扫描区里所有方块，只挑「值得去看看」的）
    const interesting = /_ore$|_log$|crafting_table|furnace|^chest$|_bed$|ancient_debris/
    const foundRes = new Map()
    const rr = Math.min(r, 16) // 资源扫描限 16 格，避免和威胁扫描一样大导致太贵
    for (let dx = -rr; dx <= rr; dx++) {
      for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz > rr * rr) continue
        for (let dy = -6; dy <= 6; dy++) {
          const b = bot.blockAt(V(bx + dx, by + dy, bz + dz))
          if (!b || !interesting.test(b.name)) continue
          const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.5
          const cur = foundRes.get(b.name)
          if (!cur || d < cur.d) foundRes.set(b.name, { d, at: b.position })
        }
      }
    }
    if (foundRes.size) {
      const lines = [...foundRes.entries()].sort((a, b) => a[1].d - b[1].d).slice(0, 8)
        .map(([name, v]) => `- ${shortName(name)}  距离${fmt(v.d)}  在(${v.at.x},${v.at.y},${v.at.z})`)
      sections.push('## 周围资源\n' + lines.join('\n'))
    }

    // ⑤ 逃生方向（四个方向现在哪个通，真要跑的时候不用现查）
    const dirs = [['北', 0, -1], ['南', 0, 1], ['东', 1, 0], ['西', -1, 0]]
    const routes = dirs.map(([name, dx, dz]) => {
      const head = bot.blockAt(V(bx + dx, by, bz + dz))
      const foot = bot.blockAt(V(bx + dx, by - 1, bz + dz))
      const open = (!head || head.boundingBox !== 'block') && foot && foot.boundingBox === 'block'
      return `${name}${open ? '✅通' : '❌堵'}`
    })
    sections.push('## 逃生方向\n' + routes.join('  '))

    return `成功：战术感知（生命${hp}/20 饥饿${food}/20）\n\n` + sections.join('\n\n')
  }

  return { pos, blockAt, inv, held, entities, mobs, drops, players, time, health, scan, find, safe, route, perceive }
}

export function senseHelp() {
  return `## 感知命令（只读，不改变世界）

  pos                        我在哪（坐标/朝向/脚下方块/维度/时间）
  block_at x y z             这个坐标是什么方块
  inv [物品名]               背包全列；给名字只查那样（支持部分匹配，如 planks）
  held                       手里拿着什么
  entities [半径]            附近所有实体（玩家/怪/掉落物/动物），默认 16
  mobs [半径]                附近只有怪，带生命提示
  drops [半径]               附近掉落物坐标（挖了东西捡不到时用）
  players                    谁在线、在哪、多远
  time                       游戏时间与天气
  health                     生命/饥饿/经验，危险会给警告
  scan [半径] [方块名过滤]   周围方块统计（种类×数量+最近坐标），默认半径 8
  find <方块名> [半径]       找最近的某种方块，返回可直接用的坐标
  safe                       脚下/头顶/周围怪的安全检查
  route x y z                到目标的距离、方向、高差（只算不执行）
  perceive [半径]            超级感知：危险/威胁排序/地形/资源/逃生方向一次给齐，默认半径 16

什么时候用哪条：
  · 只是想知道「我在哪」→ pos，别看整份 state
  · 想知道「背包里够不够木板」→ inv planks
  · 想确认「那里是不是石头」→ block_at x y z
  · 怕掉下去/被怪围 → safe 或 mobs
  · 要打怪/走夜路前想全面判断危险和该往哪跑 → perceive（比 state 更懂「这些信息哪条要紧」）
  · 要动手前的全面判断（非战斗场景） → state（最完整，但也最贵）`
}
