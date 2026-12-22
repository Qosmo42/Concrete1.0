/**
 * smelt.js —— 熔炼（找熔炉 → 放燃料 → 放原料 → 等烧完 → 取出）
 *
 * 为什么自己维护配方表：
 *   mineflayer 的 `bot.registry.furnaceRecipes` / `fuelsByName` 在 1.21.1 上是**空的**
 *   （实测 2026-12-01：前者 0 条、后者 0 条），它依赖一个需要额外加载的
 *   prismarine-recipes 数据包。与其为了几十条配方去拉一个依赖、还要担心版本对不上，
 *   不如把「MC 里真正会用到的那一小撮」写死——规则稳定、不会随数据包变。
 *
 * 这个表覆盖：矿物→锭、原矿→锭、沙→玻璃、食物→熟食、圆石→石头。
 */

/** 原料名 → { out: 产物名, count: 数量 } */
export const SMELT_MAP = {
  // 矿 → 锭
  iron_ore: { out: 'iron_ingot', count: 1 },
  deepslate_iron_ore: { out: 'iron_ingot', count: 1 },
  raw_iron: { out: 'iron_ingot', count: 1 },
  gold_ore: { out: 'gold_ingot', count: 1 },
  deepslate_gold_ore: { out: 'gold_ingot', count: 1 },
  raw_gold: { out: 'gold_ingot', count: 1 },
  copper_ore: { out: 'copper_ingot', count: 1 },
  deepslate_copper_ore: { out: 'copper_ingot', count: 1 },
  raw_copper: { out: 'copper_ingot', count: 1 },
  // 特殊：必须烧
  ancient_debris: { out: 'netherite_scrap', count: 1 },
  // 沙 → 玻璃
  sand: { out: 'glass', count: 1 },
  red_sand: { out: 'glass', count: 1 },
  // 石类
  cobblestone: { out: 'stone', count: 1 },
  cobbled_deepslate: { out: 'deepslate', count: 1 },
  clay_ball: { out: 'brick', count: 1 },
  clay: { out: 'terracotta', count: 1 },
  // 食物
  beef: { out: 'cooked_beef', count: 1 },
  porkchop: { out: 'cooked_porkchop', count: 1 },
  chicken: { out: 'cooked_chicken', count: 1 },
  mutton: { out: 'cooked_mutton', count: 1 },
  rabbit: { out: 'cooked_rabbit', count: 1 },
  cod: { out: 'cooked_cod', count: 1 },
  salmon: { out: 'cooked_salmon', count: 1 },
  potato: { out: 'baked_potato', count: 1 },
  kelp: { out: 'dried_kelp', count: 1 },
  // 杂项
  oak_log: { out: 'charcoal', count: 1 },
  spruce_log: { out: 'charcoal', count: 1 },
  birch_log: { out: 'charcoal', count: 1 },
  jungle_log: { out: 'charcoal', count: 1 },
  acacia_log: { out: 'charcoal', count: 1 },
  dark_oak_log: { out: 'charcoal', count: 1 },
  cactus: { out: 'green_dye', count: 1 },
  chorus_fruit: { out: 'popped_chorus_fruit', count: 1 },
  nether_quartz_ore: { out: 'quartz', count: 1 },
  wet_sponge: { out: 'sponge', count: 1 },
}

/**
 * 燃料 → 能烧多少个物品（MC 里 1 个煤能烧 8 个）。
 * 只列常用的几种；没列到的按 1 个算（保守）。
 */
export const FUEL_MAP = {
  coal: 8,
  charcoal: 8,
  coal_block: 80,
  lava_bucket: 100,
  blaze_rod: 12,
  dried_kelp_block: 20,
  oak_planks: 1.5,
  spruce_planks: 1.5,
  birch_planks: 1.5,
  jungle_planks: 1.5,
  acacia_planks: 1.5,
  dark_oak_planks: 1.5,
  oak_log: 1.5,
  spruce_log: 1.5,
  birch_log: 1.5,
  jungle_log: 1.5,
  acacia_log: 1.5,
  dark_oak_log: 1.5,
  stick: 0.5,
  bamboo: 0.25,
  crafting_table: 1.5,
  oak_sapling: 0.5,
  spruce_sapling: 0.5,
  birch_sapling: 0.5,
  jungle_sapling: 0.5,
  acacia_sapling: 0.5,
  dark_oak_sapling: 0.5,
}

/** 这个物品能烧成什么（不能烧返回 null） */
export function smeltResultOf(itemName) {
  return SMELT_MAP[itemName] ?? null
}

/** 能烧的原料清单（给 help / 报错用） */
export function smeltableNames() {
  return Object.keys(SMELT_MAP)
}

/** 背包里哪些东西能烧 */
export function smeltableInInventory(items) {
  return items.filter((i) => SMELT_MAP[i.name])
}

/** 背包里哪些东西能当燃料 */
export function fuelsInInventory(items) {
  return items.filter((i) => FUEL_MAP[i.name] !== undefined)
}

/**
 * 算「烧 count 个 itemName 需要多少个某燃料」。
 * @returns {number} 需要的燃料个数（向上取整）
 */
export function fuelNeeded(itemName, count, fuelName) {
  const per = FUEL_MAP[fuelName] ?? 1
  return Math.ceil(Number(count) / per)
}

/**
 * 「我要烧 X，背包里有没有能烧它的炉子和燃料」——给报错用的诊断。
 * @param {Array} items bot.inventory.items()
 * @param {number} furnaceCount 附近找到的熔炉数量
 */
export function diagnoseSmelt(items, furnaceCount) {
  const canSmelt = smeltableInInventory(items)
  const fuels = fuelsInInventory(items)
  const notes = []
  if (furnaceCount === 0) notes.push('附近没有熔炉（要先 place 一个 crafting_table 做熔炉，或 cmd 拿一个）')
  if (!canSmelt.length) notes.push('背包里没有能烧的东西')
  if (!fuels.length) notes.push('背包里没有燃料（煤炭/木炭/木板/木头都能烧）')
  return notes
}
