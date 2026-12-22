/**
 * tools.js —— 智能工具选择（挖之前自动切对工具，等级不够就明确停下）
 *
 * 为什么单独拆出来：
 *   原来 dig 只调 bot.canDigBlock()，挖不动就报「挖不动（可能需要对应工具）」，
 *   把所有判断都推给模型。但这件事**完全可以用规则算清楚**：
 *     · 这个方块需要哪类工具（镐/斧/锹/锄/剪刀/手）
 *     · 需要什么等级（木头能不能挖铁矿？不能）
 *     · 我背包里有什么，最高级的是哪把
 *     · 挖这个要多久（用不对工具会慢十几倍，有时干脆挖不下来）
 *   这些交给模型去猜，既费 token 又容易错；写成规则又快又准。
 *
 * 借鉴星露谷的做法：GameActions 里 use_tool 会自动走到目标旁边、自动判断该用什么工具、
 * 挖不动会说清楚「需要什么」。这里做同样的事，只是 MC 的工具是有等级的。
 */

/** 工具材质 → 等级（数字越大越好用） */
const TIER = {
  wooden: 1, stone: 2, golden: 3, iron: 4, diamond: 5, netherite: 6,
}

/** 材质中文名 */
const TIER_NAME = {
  wooden: '木', stone: '石', golden: '金', iron: '铁', diamond: '钻石', netherite: '下界合金',
}

/** 工具种类 → 用于什么 material 的方块 */
const TOOL_KIND = {
  _pickaxe: 'pickaxe',
  _axe: 'axe',
  _shovel: 'shovel',
  _hoe: 'hoe',
  _sword: 'sword',
}

/**
 * 方块的 material 字段 → 需要的工具种类。
 *
 * ⚠ 踩过的坑：MC 对「需要比木镐更好」的方块，material 是
 *   `incorrect_for_wooden_tool` —— **里面根本没有 "pickaxe" 字样**。
 *   所以只靠 material 匹配会漏掉铁矿、钻石矿、黑曜石这些最需要判断的方块
 *   （表现为「木镐挖铁矿没被拦」）。必须回退到 harvestTools 反推。
 */
function neededKind(block, bot) {
  const material = String(block?.material ?? '')
  if (/pickaxe/.test(material)) return 'pickaxe'
  if (/axe/.test(material)) return 'axe'
  if (/shovel/.test(material)) return 'shovel'
  if (/hoe/.test(material)) return 'hoe'
  if (/shears/.test(material)) return 'shears'

  // 回退：看 harvestTools 里都是什么工具
  const harvest = block?.harvestTools
  if (harvest && typeof harvest === 'object' && bot?.registry?.items) {
    const kinds = new Set()
    for (const id of Object.keys(harvest)) {
      const item = bot.registry.items[Number(id)]
      if (!item) continue
      const t = parseTool(item.name)
      if (t.kind) kinds.add(t.kind)
    }
    // 全是同一类 → 就是它；混杂就以镐优先（MC 里绝大多数"需要更好工具"的都是矿）
    if (kinds.size === 1) return [...kinds][0]
    if (kinds.has('pickaxe')) return 'pickaxe'
    if (kinds.size) return [...kinds][0]
  }
  return null // 徒手就能挖
}

/**
 * 解析一个物品名，返回 { kind, tier, material }
 * @returns {{kind:string|null, tier:number, material:string|null}}
 */
export function parseTool(name) {
  const n = String(name ?? '')
  for (const [suffix, kind] of Object.entries(TOOL_KIND)) {
    if (n.endsWith(suffix)) {
      const material = n.slice(0, -suffix.length)
      return { kind, tier: TIER[material] ?? 0, material }
    }
  }
  if (n === 'shears') return { kind: 'shears', tier: 1, material: 'shears' }
  return { kind: null, tier: 0, material: null }
}

/**
 * 这个方块**至少**需要什么等级的工具，以及需要什么种类。
 * 依据 registry 里的 harvestTools（MC 自己算好的「哪些物品能挖下它」）
 * 和 material（"mineable/pickaxe" / "incorrect_for_wooden_tool" 这种）。
 *
 * @returns {{
 *   kind: string|null,      需要哪类工具（null=徒手）
 *   minTier: number,        至少几级（0=不限）
 *   minTierName: string,    给模型看的说明
 *   harvestable: boolean,   是不是必须用正确工具才掉东西
 * }}
 */
export function requiredTool(bot, block) {
  const kind = neededKind(block, bot)
  const harvest = block?.harvestTools ?? null

  // harvestTools 是「能挖下它的物品 id 表」；从里面反推最低等级
  if (harvest && typeof harvest === 'object') {
    let minTier = Infinity
    for (const id of Object.keys(harvest)) {
      const item = bot.registry.items[Number(id)]
      if (!item) continue
      const t = parseTool(item.name)
      if (t.kind && t.kind === kind) minTier = Math.min(minTier, t.tier)
    }
    if (Number.isFinite(minTier)) {
      const mat = Object.entries(TIER).find(([, v]) => v === minTier)?.[0]
      return {
        kind,
        minTier,
        minTierName: `${TIER_NAME[mat] ?? mat}${kindName(kind)}`,
        harvestable: true,
      }
    }
  }

  // material 是 "incorrect_for_wooden_tool"：说明需要更好的工具，但 registry 没给表
  const material = String(block?.material ?? '')
  const bad = material.match(/incorrect_for_(\w+)_tool/)
  if (bad) {
    const tier = (TIER[bad[1]] ?? 0) + 1
    return {
      kind,
      minTier: tier,
      minTierName: `比${TIER_NAME[bad[1]] ?? bad[1]}${kindName(kind)}更好`,
      harvestable: true,
    }
  }

  // 普通方块（泥土、木头）：随便什么工具都快，徒手也能挖
  return { kind, minTier: 0, minTierName: kind ? `任意${kindName(kind)}（徒手也行，就是慢）` : '徒手', harvestable: false }
}

const kindName = (k) => ({ pickaxe: '镐', axe: '斧', shovel: '锹', hoe: '锄', shears: '剪刀', sword: '剑' }[k] ?? k ?? '')

/**
 * 在背包里挑出挖这个方块**最合适**的工具。
 * 返回 { item, reason, blocked, blockedReason }
 *   blocked=true 表示「有这类工具但等级不够」——这种情况应当停下，不要硬挖。
 */
export function chooseTool(bot, block) {
  const need = requiredTool(bot, block)
  const items = bot.inventory.items()

  // 徒手方块：有同类工具就用（快），没有也不拦
  if (!need.kind) {
    const any = items.find((i) => parseTool(i.name).tier > 0 && ['axe', 'shovel', 'pickaxe'].includes(parseTool(i.name).kind))
    return {
      item: any ?? null,
      reason: any ? `顺手用 ${any.name}` : '徒手就能挖',
      blocked: false,
      need,
    }
  }

  // 找出这类工具里最好的那把
  const candidates = items
    .map((i) => ({ item: i, tool: parseTool(i.name) }))
    .filter((x) => x.tool.kind === need.kind)
    .sort((a, b) => b.tool.tier - a.tool.tier)

  if (candidates.length) {
    const best = candidates[0]
    if (best.tool.tier >= need.minTier) {
      return {
        item: best.item,
        reason: `用 ${TIER_NAME[best.tool.material] ?? ''}${kindName(need.kind)}（${best.item.name}）`,
        blocked: false,
        need,
      }
    }
    // 有镐子但等级不够 —— 硬挖会挖不动、白费时间
    const names = candidates.map((c) => `${TIER_NAME[c.tool.material] ?? ''}${kindName(need.kind)}`).join('、')
    return {
      item: null,
      reason: '',
      blocked: true,
      blockedReason: `需要 ${need.minTierName} 才挖得动，背包里只有 ${names}`,
      need,
    }
  }

  // 连这类工具都没有
  if (need.harvestable) {
    return {
      item: null,
      reason: '',
      blocked: true,
      blockedReason: `这个方块要用${kindName(need.kind)}（至少 ${need.minTierName}），背包里没有${kindName(need.kind)}`,
      need,
    }
  }
  return { item: null, reason: `没有${kindName(need.kind)}，徒手挖（会比较慢）`, blocked: false, need }
}

/** 估算用目标工具挖这个方块要多久（秒）。只用来给模型「值不值得挖」的提示 */
export function digSeconds(bot, block, toolItem) {
  try {
    const t = Number(bot.digTime(block, !!toolItem))
    return Number.isFinite(t) ? t / 1000 : null
  } catch { return null }
}

/** 一句话说明「这个方块用什么、多久」 */
export function describeDig(bot, block) {
  const need = requiredTool(bot, block)
  const pick = chooseTool(bot, block)
  const parts = [`${block.name}`]
  if (need.kind) {
    parts.push(need.minTier > 0 ? `需要${need.minTierName}` : `用${kindName(need.kind)}更快`)
  } else {
    parts.push('徒手即可')
  }
  if (pick.blocked) parts.push(`⚠ 挖不动：${pick.blockedReason}`)
  else if (pick.item) {
    const s = digSeconds(bot, block, pick.item)
    parts.push(`${pick.reason}${s !== null ? `，约 ${s.toFixed(1)} 秒` : ''}`)
  }
  return parts.join('；')
}

export { TIER, TIER_NAME, kindName }

/**
 * 挖这个方块**安全吗**。返回 { safe, warnings[] }
 *
 * 这几条都是真会死人的、而且模型常常想不到的：
 *  · 脚下方块挖掉会掉进洞里（深洞里尤其致命）
 *  · 上方是沙子/砂砾/铁砧，挖下面会被砸死
 *  · 挖到水/岩浆会灌进来
 *  · 挖的是自己站着的柱子（掉下去）
 *  · 是床/箱子这类「挖了会掉东西但通常不该挖」的
 */
export function digSafety(bot, block) {
  const warnings = []
  if (!block) return { safe: false, warnings: ['读不到这个方块'] }
  const p = block.position
  const V = bot.entity.position.constructor
  const at = (dx, dy, dz) => bot.blockAt(new V(p.x + dx, p.y + dy, p.z + dz))
  const me = bot.entity.position

  // ① 是不是自己正踩着的那一格
  const feet = { x: Math.floor(me.x), y: Math.floor(me.y) - 1, z: Math.floor(me.z) }
  if (p.x === feet.x && p.y === feet.y && p.z === feet.z) {
    warnings.push('这是我正踩着的格子，挖掉我会掉下去')
  }

  // ② 上方有会掉落的方块 → 会被砸
  const above = at(0, 1, 0)
  if (above && /sand|gravel|anvil|concrete_powder|dragon_egg/.test(above.name)) {
    warnings.push(`上方是${above.name}，挖下面会被砸（先挖上面，或者站远点）`)
  }

  // ③ 相邻有液体 → 会灌进来
  const around = [at(0, 1, 0), at(1, 0, 0), at(-1, 0, 0), at(0, 0, 1), at(0, 0, -1)]
  for (const b of around) {
    if (!b) continue
    if (b.name === 'lava') warnings.push('旁边是岩浆，挖开会灌进来（会烧死）')
    else if (b.name === 'water' && !warnings.some((w) => w.includes('水'))) {
      warnings.push('旁边是水，挖开可能会灌进来')
    }
  }

  // ④ 挖完脚下没东西 → 会掉
  const below = at(0, -1, 0)
  if (!below || below.name === 'air' || below.name === 'cave_air') {
    warnings.push('这一格下面就是空的，挖掉我会掉下去')
  }

  // ⑤ 是不是床（挖了掉东西，但通常是想睡觉而不是挖它）
  if (/_bed$/.test(block.name)) warnings.push('这是床，想睡觉应该用 sleep 而不是挖掉')

  // ⑥ 深处挖矿要留意头顶
  if (p.y < 0) {
    const head = at(0, 2, 0)
    if (head && head.name === 'lava') warnings.push('头顶上方是岩浆，小心')
  }

  return { safe: warnings.length === 0, warnings }
}

/**
 * 一次挖矿前的综合判断，给模型一句能直接照着做的建议。
 */
export function adviseMining(bot, block) {
  const pick = chooseTool(bot, block)
  const safety = digSafety(bot, block)
  const lines = [describeDig(bot, block)]
  if (pick.blocked) lines.push(`→ 结论：挖不了，别硬来`)
  else if (!safety.safe) lines.push(`→ 注意：${safety.warnings.join('；')}`)
  else lines.push('→ 结论：可以挖')
  return lines.join('\n')
}

