import { CATALOG_BY_ID, FISHING_CATALOG, FISHING_RODS, FISHING_BAITS, FISHING_SONAR_GEAR } from './FishCatalog.js';
import { fishChallenge } from './FishFight.js';

export const CLUB_ID = 'fengqing-fishing-club';
export const DAY_COINS = 500;
export const DAY_SALES = 8;
export const ZONES = [
  { name: '浅滩', hint: '缓流 · 练习控线', odds: [1.8, 0.65, 0.45] },
  { name: '洄湾', hint: '回水 · 珍稀活跃', odds: [1, 1.45, 0.95] },
  { name: '深潭', hint: '急流 · 鱼王出没', odds: [0.86, 1.1, 2.0] },
];
export const SPOT_NAMES = {
  [CLUB_ID]: '龙城大钓场', 'dongmen-wild-pier': '东门古渡', 'yaobu-night-pier': '窑埠夜钓',
  'jinshajiao-bay-pier': '金沙角浅湾', 'binjiang-east-pier': '滨江东木台',
  'wild-shore': '柳江野钓', 'yacht-deep-river': '游艇深水',
};
export function zoneIndex(bayNo) {
  return Math.min(2, Math.max(0, Math.floor((Number(bayNo) - 1) / 8))) || 0;
}
export function fishingDay(ms) {
  return new Date(ms + 28800_000).toISOString().slice(0, 10);
}
export function jin(kg) {
  return Number((kg * 2).toFixed(2)) + ' 斤';
}

// 名次以已称重的最好一尾为准，回收和收藏不会让追赶目标消失。
export function standingHint({ mine, rival }) {
  if (!mine?.place || !rival) return '';
  const first = mine.place === 1;
  const gap = Math.abs(mine.units - rival.units);
  const place = '第 ' + rival.place + ' 名';
  if (!gap) return mine.skill === rival.skill
    ? `与${place}同重同分，先称重者领先`
    : `与${place}同重，控竿 ${mine.skill} 对 ${rival.skill} 分`;
  return `${first ? '领先' : '距'}${place} ${jin(gap / 100)} · 对方控竿 ${rival.skill} 分`;
}

// 库存按 10 克记账。凑不齐一尾的零头保留在账上，所有告示和实际可钓状态保持一致。
export function hasFish(row) {
  const item = CATALOG_BY_ID.get(row.id);
  // 鱼种表精确到 0.01 kg。8.8 * 100 的浮点尾差不能多扣一格。
  return !!item && row.left >= Math.round(item.minWeight * 100);
}
export function remainingLabel(row) {
  return hasFish(row) ? jin(row.left / 100) : '已钓完';
}

// 每日轮换三种普通、两种珍稀和一条鱼王线。库存按 10 克整数记账。
export function stocking(day) {
  const n = Math.floor(Date.parse(day + 'T00:00:00Z') / 86400_000);
  let seed = n;
  function group(type, count, base, stride) {
    const list = FISHING_CATALOG.filter(it => it.rarity === type && !['fish_river_shrimp', 'fish_field_snail'].includes(it.id));
    return Array.from({ length: count }, (_, i) => {
      const item = list[(n * stride + i) % list.length];
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const units = (base + (seed >>> 16) % (base / 10) * 5) * 50;
      return { id: item.id, units, left: units };
    });
  }
  return [...group('common', 3, 1600, 3), ...group('rare', 2, 900, 3), ...group('boss', 1, 520, 1)];
}
export function quota(sales = 0, coins = 0) {
  return { sales, coins, remaining: Math.max(0, DAY_SALES - sales), balance: Math.max(0, DAY_COINS - coins) };
}
export function offer(price, limits) {
  return limits.remaining > 0 ? Math.min(price, limits.balance) : 0;
}
export function quote(cast, score) {
  return Math.max(1, Math.round(cast.price * (0.76 + score * 0.003)));
}

export function dailyOrder(day) {
  const rows = stocking(day);
  const item = CATALOG_BY_ID.get(rows[3 + (Number(day.slice(8)) % 2)].id);
  return { fishId: item.id, fishName: item.name, fishRarity: item.rarity, npc: '风情港渔协',
    mult: 1.5, hint: '洄湾活跃', baseCoins: item.valueCoins, bonusCoinsEst: Math.round(item.valueCoins * 0.5) };
}

function inSeason(id,env) {
  return (id === 'boss_neon_koi' && env.isNight) || (id === 'boss_crimson_carp' && env.isDusk) ||
      (id === 'boss_gold_catfish' && env.isRaining && env.isNight);
}

// 声呐和实际咬口使用同一批鱼。大钓场只标有余量的当日鱼王，不把已钓完的鱼继续标作热点。
export function sonarTarget(report,env) {
  const stocked = report?.stock?.find(row=>{
    const item = CATALOG_BY_ID.get(row.id);
    return item?.rarity==='boss' && hasFish(row);
  });
  const tide = ['boss_gold_catfish','boss_crimson_carp','boss_neon_koi'].find(id=>inSeason(id,env));
  if (stocked && (!tide || tide === stocked.id)) {
    return {spotId:CLUB_ID, bossId:stocked.id, bonusLabel:tide ? '深潭 17–24 · 鱼潮权重 ×3' : '深潭 17–24 · 当日放鱼'};
  }
  const spotId = tide === 'boss_neon_koi' ? 'yaobu-night-pier' : tide === 'boss_crimson_carp'
    ? 'dongmen-wild-pier' : 'jinshajiao-bay-pier';
  return {spotId, bossId:tide || 'boss_gold_catfish', bonusLabel:tide ? '鱼潮权重 ×3' : '常驻鱼群 · 巨物增重 20%'};
}

function biteWeight(item, ctx) {
  const { spotId, rod, gear, bait, vip, env, luck, catalog, rareBonus, bayNo } = ctx;
  const { id, rarity } = item;
  const yacht = spotId === 'yacht-deep-river';
  const zone = ZONES[zoneIndex(bayNo)];
  const stock = spotId === CLUB_ID;
  const boost = (vip ? 1.3 : 1) * luck * (1 + rareBonus / 100);
  if (rarity === 'common') {
    if (stock) return 11 * zone.odds[0];
    return spotId === 'dongmen-wild-pier' && ['fish_crucian', 'fish_grass_carp', 'fish_mud_carp'].includes(id) ? 17 : 11;
  }
  if (rarity === 'curio') {
    if (spotId === 'binjiang-east-pier' && !catalog[id]) return 4;
    return 1.6;
  }
  if (rarity === 'rare') {
    let w = 3.8 * rod.rareMult * boost * (bait?.rareMult || 1) * (yacht ? 1.2 : 1);
    if (gear.hasSonar) w *= 1 + FISHING_SONAR_GEAR.rareBonusPct / 100;
    if (stock) return w * zone.odds[1];
    if (spotId === 'yaobu-night-pier') {
      if (env.isNight || env.isDusk) w *= 1.25;
      if (id === 'fish_jade_perch' || id === 'fish_river_eel') w *= 1.45;
    } else if (spotId === 'dongmen-wild-pier' && id === 'fish_bamboo_fish') w *= 1.65;
    else if (spotId === 'jinshajiao-bay-pier' && ['fish_yellow_catfish','fish_sesame_sword','fish_softshell'].includes(id)) w *= 1.55;
    else if (spotId === 'binjiang-east-pier' && !catalog[id]) w *= 1.65;
    return w;
  }
  let w = (stock ? 1.35 * zone.odds[2] : 0.62) * rod.bossMult * boost * (bait?.bossMult || 1) * (yacht ? 1 + ctx.yachtBonus / 100 : 1);
  if (gear.hasSonar) w *= 1 + FISHING_SONAR_GEAR.bossBonusPct / 100;
  if (inSeason(id,env)) w *= 3;
  if (id === 'boss_gold_catfish' && spotId === 'jinshajiao-bay-pier') w *= 1.4;
  return w;
}

export function drawCast({ day, stock, spotId, bayNo, fishing = {}, gear = {}, rodLevel, env = {},
  vip = false, luck = 1, rareBonus = 0, earnings = 1, yachtBonus = 0, random = Math.random }) {
  const rod = FISHING_RODS.find(r => r.level === rodLevel) || FISHING_RODS[0];
  const bait = FISHING_BAITS.find(b => gear.activeBaitId === b.id && gear.baits?.[b.id] > 0);
  const ctx = { spotId, rod, gear, bait, vip, env, luck, rareBonus, yachtBonus, bayNo, catalog: fishing.catalog || {} };
  const club = spotId === CLUB_ID;
  let available = club ? stock.filter(hasFish)
    .map(row => CATALOG_BY_ID.get(row.id)) : FISHING_CATALOG;
  if (!available.length) return null;
  if (!fishing.totalCaught) {
    const first = available.filter(it => it.rarity === 'common' && !['fish_field_snail', 'fish_river_shrimp'].includes(it.id));
    if (first.length) available = first;
  }
  const weights = available.map(it => biteWeight(it, ctx));
  let roll = random() * weights.reduce((sum, w) => sum + w, 0);
  const index = weights.findIndex(w => (roll -= w) <= 0);
  const item = available[Math.max(0, index)];
  const mult = item.rarity === 'curio' ? 1 : spotId === 'jinshajiao-bay-pier' ? 1.2 : vip ? 1.12 : 1;
  const kg = (item.minWeight + (item.maxWeight - item.minWeight) * (0.04 + 0.96 * random())) * mult;
  const units = Math.min(Math.round(kg * 100), club ? stock.find(row => row.id === item.id).left : Infinity);
  const weightKg = units / 100;
  const order = dailyOrder(day);
  const bounty = order.fishId === item.id;
  const price = Math.round(item.valueCoins * (0.8 + 0.35 * weightKg / item.maxWeight) * earnings * (bounty ? order.mult : 1));
  const wait = rod.biteMinSec + random() * (rod.biteMaxSec - rod.biteMinSec);
  const waitMs = Math.round(wait * (spotId === 'dongmen-wild-pier' ? 900 : 1000) * (gear.hasSonar ? 0.85 : 1) * (bait ? 0.88 : 1));
  return { day, spotId, bayNo, fishId: item.id, weightKg, units, price, bounty, vip, baitId: bait?.id || '',
    seed: Math.floor(random() * 4294967296), waitMs, rodLevel: rod.level,
    challenge: fishChallenge(item, weightKg, rod.level, price) };
}
