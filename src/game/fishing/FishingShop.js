import { FISHING_BAITS, FISHING_RODS, FISHING_SONAR_GEAR } from './FishCatalog.js';
import { FISHING_TICKET_TIERS } from './FishingPlan.js';
import { hasFish } from './Fishery.js';

// 基础竿按已升到的最高等级解锁。专业竿单独购置，旧档可能直接记录了专业等级。
export function ownsFishingRod(id, gear, fishing) {
  const rod = FISHING_RODS.find(r => r.id === id);
  return !!rod && (rod.level <= (fishing?.rodLevel || 1) || !!(rod.gearId && gear?.ownedRods?.includes(rod.gearId)));
}

// 联机事务与免登录练习共用同一套货架，价格、数量、时长均由商品定义决定。
export function buyFishingItem(profile, sku, now, free, stock) {
  const pass = FISHING_TICKET_TIERS.find(t => t.id === sku);
  const rod = FISHING_RODS.find(r => r.id === sku);
  const bait = FISHING_BAITS.find(b => b.id === sku);
  const item = pass || rod || bait || (sku === FISHING_SONAR_GEAR.id && FISHING_SONAR_GEAR);
  if (!item || !item.price) return { ok: false, status: 400, error: '无效垂钓商品' };

  if (pass && !stock?.some(hasFish)) {
    return { ok: false, status: 409, noStock: true, error: '暂无可钓的鱼，未扣款。可先去免费钓台。' };
  }
  const fishing = { ...profile.fishing };
  const gear = { ...profile.fishingGear };
  const rodLevel = fishing.rodLevel || 1;
  if (rod && ownsFishingRod(sku,gear,fishing)) {
    return { ok: false, status: 409, error: '已拥有这根钓竿，请直接装备' };
  }
  if (rod && !rod.gearId && rod.level !== rodLevel + 1) {
    return { ok: false, status: 409, error: '请按顺序升级基础钓竿' };
  }
  if (item === FISHING_SONAR_GEAR && gear.hasSonar) return { ok: false, status: 409, error: '探鱼器已装备' };
  const cost = free ? 0 : item.price;
  if (cost && !(profile.coins >= cost)) return { ok: false, status: 402, error: `柳州币不足（需要 ¥${cost}）` };

  if (pass) {
    const old = fishing.pass || {};
    const vip = old.vipUnlimited && old.expiresAt > now;
    fishing.pass = {
      tierId: sku,
      remainingCasts: Math.max(0, Math.trunc(old.remainingCasts) || 0) + pass.casts,
      vipUnlimited: !!vip || pass.vipUnlimited,
      expiresAt: (vip ? +old.expiresAt : pass.vipUnlimited ? now : 0) + pass.durationMs,
      purchasedAt: now,
    };
  } else if (rod) {
    if (rod.gearId) gear.ownedRods = [...(gear.ownedRods || []), sku];
    else fishing.rodLevel = rod.level;
    gear.activeRodId = rod.id;
  } else if (bait) {
    const qty = Math.max(0, Math.trunc(gear.baits?.[sku]) || 0);
    gear.baits = { ...gear.baits, [sku]: qty + bait.castsPerPack };
    gear.activeBaitId = sku;
  } else {
    gear.hasSonar = true;
  }
  if (cost) profile.coins -= cost;
  Object.assign(profile, { fishing, fishingGear: gear });
  return { ok: true, sku, charged: cost };
}

// 换装可以走普通同步，数量、所有权、票次始终以服务端的记录为准。
export function selectOwnedGear(owned, equipped, fishing) {
  const next = { ...owned };
  const { activeBaitId, activeRodId } = equipped || {};
  if (activeBaitId === '' || (typeof activeBaitId === 'string' && owned?.baits?.[activeBaitId] > 0)) {
    next.activeBaitId = activeBaitId;
  }
  if (activeRodId === '' || ownsFishingRod(activeRodId, owned, fishing)) {
    next.activeRodId = activeRodId;
  }
  return next;
}

