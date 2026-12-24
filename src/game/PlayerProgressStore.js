import { buyFishingItem, ownsFishingRod } from './fishing/FishingShop.js';
import { moveSpecimen, readCollection, retainFish } from './fishing/FishCollection.js';
import { readPreview } from './trades/TradeBook.js';
import { readPlan } from './PersonalPlans.js';
import { readCityNotes, recordCityNote, cityNotesSummary } from './CityNotes.js';
import { markScenicStamp, readScenicStamps } from './ScenicStamps.js';
import { getVehicleDef, REMOVED_PLAYER_VEHICLE_IDS } from '../player/VehicleRegistry.js';
import {
  STARTING_COINS,
  NET_WORTH_TIERS_V2,
  NON_CONSUMABLE_SHOP_PRICES,
  NON_CONSUMABLE_PREFIXES,
  LICENSE_PLATE_PLANS,
  computeNetWorthBreakdown,
  getVehicleModItem,
  getStallUpgradeTier,
  getWardrobeItem,
  getPropertyDef,
  getHomeThemeDef,
  getAquariumTierDef,
  getAquariumMaxSlots,
  getHomeFurnitureDef,
  getPetDef,
  getPetAccessoryDef,
  getDroneDef,
  getWatercraftDef,
  getFishingGearDef,
  getBuskingGearDef,
  DAILY_BOUNTY_POOL,
  LEVEL_MILESTONES,
  PET_BOND_LEVELS,
  DRONE_PHOTO_MISSIONS,
  FRIEND_INTIMACY_TIERS,
  getShanghaiDateKey,
  selectDailyBountiesForDate,
  getLevelMilestone,
  getPetBondTier,
  getDroneMissionDef,
  getFriendIntimacyTier,
} from './EconomyCatalog.js';

const REMOVED_VEHICLE_SET = new Set(
  Array.isArray(REMOVED_PLAYER_VEHICLE_IDS)
    ? REMOVED_PLAYER_VEHICLE_IDS
    : ['ebike', 'taxi', 'liujiangbus', 'chenglongt7']
);

const NET_WORTH_TIERS = NET_WORTH_TIERS_V2;

/**
 * 网上柳州（LIUZHOU ONLINE）· 玩家成长与经济档案持久化存储（PlayerProgressStore）
 *
 * - 持久化键：localStorage['lz_player_profile_v1']
 * - 负责玩家身份档案（昵称/性别/穿搭/居民身份证）、柳州币余额、等级经验、接单与载客计数、
 *   永久载具解锁与现实时间戳租赁（2h / 24h / 7d 严格按 Date.now() 毫秒倒计时）、
 *   地标打卡印章、背包与优惠券，以及 ?director=1 / ?unlockall=1 调试全解锁开关。
 */

export const PROFILE_STORAGE_KEY = 'lz_player_profile_v1';
export const PHOTO_STORAGE_KEY = 'lz_player_id_photo_v1';
const LOCAL_WRITE_DEBOUNCE_MS = 500;

export const TAXI_RENTAL_PLANS = Object.freeze({
  short: Object.freeze({
    id: 'short',
    label: '2小时短租',
    shortLabel: '2h',
    durationMs: 2 * 60 * 60 * 1000,
    price: 25,
  }),
  day: Object.freeze({
    id: 'day',
    label: '24小时日租',
    shortLabel: '24h',
    durationMs: 24 * 60 * 60 * 1000,
    price: 100,
  }),
  week: Object.freeze({
    id: 'week',
    label: '7天周租',
    shortLabel: '7d',
    durationMs: 7 * 24 * 60 * 60 * 1000,
    price: 550,
  }),
});

export const DEFAULT_AVATAR_LOOK = Object.freeze({
  gender: 'male',
  hairStyle: 'cap_back',
  bottomStyle: 'cargo',
  eyeStyle: 'sharp',
  browStyle: 'sword',
  mouthStyle: 'cool',
  faceMark: 'none',
  accessory: 'none',
  topStyle: 'street_vest',
  showBag: true,
  skin: 0xe9b48f,
  hair: 0x1c1a22,
  cap: 0x1e2330,
  capBrim: 0xff5a3c,
  capLogo: 0xf4f1e8,
  hoodie: 0xf2efe6,
  hoodieTrim: 0xd9d4c8,
  vest: 0x23272e,
  vestTrim: 0xffb02e,
  pants: 0x7d8063,
  pantsPocket: 0x6a6d53,
  shoe: 0xf6f4ef,
  shoeAccent: 0xff5a3c,
  sole: 0x2a2a30,
  bag: 0x16181d,
  bagStrap: 0x2b2e36,
  chain: 0xd8dde6,
  eyes: 0x1a1720,
  brows: 0x1c1a22,
  mouth: 0x8a4a42,
});

const DEFAULT_NINEBOT_OWNED = Object.freeze(['paint:cloud_white', 'underglow:none']);
const NINEBOT_PART_SLOTS = new Set(['windscreen', 'spoiler', 'speedUnlock']);

function createDefaultNinebotMods() {
  return {
    paint: 'cloud_white',
    underglow: 'none',
    windscreen: false,
    spoiler: false,
    speedUnlock: false,
    owned: [...DEFAULT_NINEBOT_OWNED],
  };
}

function hydrateNinebotMods(raw) {
  const base = createDefaultNinebotMods();
  if (!raw || typeof raw !== 'object') return base;
  const paint = typeof raw.paint === 'string' && raw.paint.trim() ? raw.paint.trim() : base.paint;
  const underglow =
    typeof raw.underglow === 'string' && raw.underglow.trim() ? raw.underglow.trim() : base.underglow;
  const windscreen = Boolean(raw.windscreen);
  const spoiler = Boolean(raw.spoiler);
  const speedUnlock = Boolean(raw.speedUnlock);
  const ownedSet = new Set(DEFAULT_NINEBOT_OWNED);
  if (Array.isArray(raw.owned)) {
    for (const k of raw.owned) {
      if (typeof k === 'string' && k.trim()) ownedSet.add(k.trim());
    }
  }
  ownedSet.add(`paint:${paint}`);
  ownedSet.add(`underglow:${underglow}`);
  if (windscreen) ownedSet.add('part:windscreen');
  if (spoiler) ownedSet.add('part:spoiler');
  if (speedUnlock) ownedSet.add('part:speedUnlock');
  return {
    paint,
    underglow,
    windscreen,
    spoiler,
    speedUnlock,
    owned: Array.from(ownedSet),
  };
}

function hydrateFishingPass(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      tierId: '',
      remainingCasts: 0,
      vipUnlimited: false,
      expiresAt: 0,
      purchasedAt: 0,
    };
  }
  const tierId = typeof raw.tierId === 'string' ? raw.tierId.trim() : '';
  const remainingCasts = Number.isFinite(Number(raw.remainingCasts))
    ? Math.max(0, Math.floor(Number(raw.remainingCasts)))
    : 0;
  const expiresAt = Number.isFinite(Number(raw.expiresAt)) ? Math.max(0, Number(raw.expiresAt)) : 0;
  const purchasedAt = Number.isFinite(Number(raw.purchasedAt)) ? Math.max(0, Number(raw.purchasedAt)) : 0;
  const rawVip = Boolean(raw.vipUnlimited);
  const vipExpired = rawVip && expiresAt > 0 && Date.now() > expiresAt;
  return {
    tierId: vipExpired && remainingCasts <= 0 ? '' : tierId,
    remainingCasts,
    vipUnlimited: rawVip && !vipExpired,
    expiresAt: vipExpired ? 0 : expiresAt,
    purchasedAt,
  };
}

function hydrateFishing(raw) {
  if (!raw || typeof raw !== 'object') {
    return { rodLevel: 1, totalCaught: 0, catalog: {}, bestWeightById: {}, pass: hydrateFishingPass(null) };
  }
  const catalog = {};
  if (raw.catalog && typeof raw.catalog === 'object' && !Array.isArray(raw.catalog)) {
    for (const [k, v] of Object.entries(raw.catalog)) {
      if (typeof k === 'string' && k) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          catalog[k] = Math.max(0, Math.floor(v));
        } else if (v === true) {
          catalog[k] = 1;
        } else if (v && typeof v === 'object') {
          catalog[k] = Math.max(0, Math.trunc(v.count) || 0);
        }
      }
    }
  }
  const bestWeightById = {};
  if (raw.bestWeightById && typeof raw.bestWeightById === 'object' && !Array.isArray(raw.bestWeightById)) {
    for (const [k, v] of Object.entries(raw.bestWeightById)) {
      if (typeof k === 'string' && k && Number.isFinite(Number(v))) {
        bestWeightById[k] = Math.max(0, Number(v));
      }
    }
  }
  return {
    rodLevel: Number.isFinite(Number(raw.rodLevel)) ? Math.max(1, Math.floor(Number(raw.rodLevel))) : 1,
    totalCaught: Number.isFinite(Number(raw.totalCaught)) ? Math.max(0, Math.floor(Number(raw.totalCaught))) : 0,
    catalog,
    bestWeightById,
    pass: hydrateFishingPass(raw.pass),
    practice: raw.practice ? structuredClone(raw.practice) : null,
  };
}

function hydrateDay1(raw) {
  if (!raw || typeof raw !== 'object') {
    return { step: 0, completed: false, dismissed: false, startedAt: 0, subFlags: {} };
  }
  const subFlags =
    raw.subFlags && typeof raw.subFlags === 'object' && !Array.isArray(raw.subFlags)
      ? { ...raw.subFlags }
      : {};
  return {
    step: Number.isFinite(Number(raw.step)) ? Math.max(0, Math.floor(Number(raw.step))) : 0,
    completed: Boolean(raw.completed),
    dismissed: Boolean(raw.dismissed),
    startedAt: Number.isFinite(Number(raw.startedAt)) ? Math.max(0, Number(raw.startedAt)) : 0,
    subFlags,
  };
}

function hydrateSpeedTrapBests(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || !k) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = {
        speedKmh: Number.isFinite(Number(v.speedKmh)) ? Math.max(0, Number(v.speedKmh)) : 0,
        stars: Number.isFinite(Number(v.stars)) ? Math.max(0, Math.min(3, Math.floor(Number(v.stars)))) : 0,
        count: Number.isFinite(Number(v.count)) ? Math.max(0, Math.floor(Number(v.count))) : 0,
      };
    } else if (Number.isFinite(Number(v))) {
      out[k] = {
        speedKmh: Math.max(0, Number(v)),
        stars: 1,
        count: 1,
      };
    }
  }
  return out;
}

function hydrateRingToss(raw) {
  if (!raw || typeof raw !== 'object') {
    return { plays: 0, wins: 0, prizes: [], bestScore: 0, bestStreak: 0, totalHits: 0 };
  }
  const prizeSet = new Set();
  if (Array.isArray(raw.prizes)) {
    for (const p of raw.prizes) {
      if (typeof p === 'string' && p.trim()) prizeSet.add(p.trim());
      else if (p && typeof p === 'object' && typeof p.id === 'string' && p.id.trim()) prizeSet.add(p.id.trim());
    }
  }
  return {
    plays: Number.isFinite(Number(raw.plays)) ? Math.max(0, Math.floor(Number(raw.plays))) : 0,
    wins: Number.isFinite(Number(raw.wins)) ? Math.max(0, Math.floor(Number(raw.wins))) : 0,
    prizes: Array.from(prizeSet),
    bestScore: Number.isFinite(Number(raw.bestScore)) ? Math.max(0, Math.floor(Number(raw.bestScore))) : 0,
    bestStreak: Number.isFinite(Number(raw.bestStreak)) ? Math.max(0, Math.floor(Number(raw.bestStreak))) : 0,
    totalHits: Number.isFinite(Number(raw.totalHits)) ? Math.max(0, Math.floor(Number(raw.totalHits))) : 0,
  };
}

function hydrateStringIdList(raw) {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())));
}

function hydrateTutorialsSeen(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k.trim() && v) {
      out[k.trim()] = true;
    }
  }
  return out;
}

const DEFAULT_VEHICLE_MOD_OWNED = Object.freeze([
  'paint:stock',
  'decal:none',
  'underglow:none',
  'smoke:stock',
  'horn:stock',
  'perf:stock',
]);

function createDefaultVehicleModEntry() {
  return {
    paint: 'stock',
    decal: 'none',
    underglow: 'none',
    smoke: 'stock',
    horn: 'stock',
    perf: 'stock',
    stallLevel: 1,
    owned: [...DEFAULT_VEHICLE_MOD_OWNED],
  };
}

function hydrateVehicleModEntry(raw) {
  const base = createDefaultVehicleModEntry();
  if (!raw || typeof raw !== 'object') return base;
  const paint = typeof raw.paint === 'string' && getVehicleModItem('paint', raw.paint.trim()) ? raw.paint.trim() : base.paint;
  const decal = typeof raw.decal === 'string' && getVehicleModItem('decal', raw.decal.trim()) ? raw.decal.trim() : base.decal;
  const underglow = typeof raw.underglow === 'string' && getVehicleModItem('underglow', raw.underglow.trim()) ? raw.underglow.trim() : base.underglow;
  const smoke = typeof raw.smoke === 'string' && getVehicleModItem('smoke', raw.smoke.trim()) ? raw.smoke.trim() : base.smoke;
  const horn = typeof raw.horn === 'string' && getVehicleModItem('horn', raw.horn.trim()) ? raw.horn.trim() : base.horn;
  const perf = typeof raw.perf === 'string' && getVehicleModItem('perf', raw.perf.trim()) ? raw.perf.trim() : base.perf;
  const stallLevel = Math.max(1, Math.min(5, Math.floor(Number(raw.stallLevel) || 1)));
  const ownedSet = new Set(DEFAULT_VEHICLE_MOD_OWNED);
  if (Array.isArray(raw.owned)) {
    for (const k of raw.owned) {
      if (typeof k === 'string' && k.trim()) ownedSet.add(k.trim());
    }
  }
  ownedSet.add(`paint:${paint}`);
  ownedSet.add(`decal:${decal}`);
  ownedSet.add(`underglow:${underglow}`);
  ownedSet.add(`smoke:${smoke}`);
  ownedSet.add(`horn:${horn}`);
  ownedSet.add(`perf:${perf}`);
  return {
    paint,
    decal,
    underglow,
    smoke,
    horn,
    perf,
    stallLevel,
    owned: Array.from(ownedSet),
  };
}

function hydrateVehicleModsMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [vid, rec] of Object.entries(raw)) {
    if (typeof vid !== 'string' || !vid.trim() || REMOVED_VEHICLE_SET.has(vid.trim())) continue;
    out[vid.trim()] = hydrateVehicleModEntry(rec);
  }
  return out;
}

function hydrateOwnedPlates(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item) continue;
    const plateText = typeof item === 'string' ? item.trim() : String(item.plateText || '').trim();
    if (!plateText || seen.has(plateText)) continue;
    seen.add(plateText);
    out.push({
      plateText: plateText.slice(0, 14),
      style: typeof item === 'object' && typeof item.style === 'string' && item.style.trim() ? item.style.trim() : 'blue',
      planId: typeof item === 'object' && typeof item.planId === 'string' && item.planId.trim() ? item.planId.trim() : 'standard',
      unique: Boolean(typeof item === 'object' && item.unique),
      purchasePrice:
        typeof item === 'object' && Number.isFinite(Number(item.purchasePrice))
          ? Math.max(0, Math.round(Number(item.purchasePrice)))
          : LICENSE_PLATE_PLANS.standard.price,
      acquiredAt:
        typeof item === 'object' && Number.isFinite(Number(item.acquiredAt))
          ? Math.max(0, Number(item.acquiredAt))
          : 0,
    });
  }
  return out;
}

function hydrateActivePlates(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [vid, plate] of Object.entries(raw)) {
    if (typeof vid === 'string' && vid.trim() && typeof plate === 'string' && plate.trim()) {
      out[vid.trim()] = plate.trim().slice(0, 14);
    }
  }
  return out;
}

function createDefaultEquippedCosmetics() {
  return {
    outfit: '',
    backpack: '',
    handheld: '',
    summonVfx: '',
    titleFrame: '',
    chatBubble: '',
    friendCard: '',
  };
}

function hydrateEquippedCosmetics(raw) {
  const base = createDefaultEquippedCosmetics();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  for (const key of Object.keys(base)) {
    if (typeof raw[key] === 'string' && raw[key].trim()) {
      base[key] = raw[key].trim().slice(0, 48);
    }
  }
  return base;
}

function createDefaultPetsState() {
  return {
    owned: [],
    activePetId: '',
    customNames: {},
    accessory: 'none',
    ownedAccessories: ['none'],
  };
}

function hydratePetsState(raw) {
  const base = createDefaultPetsState();
  if (!raw || typeof raw !== 'object') return base;
  const owned = hydrateStringIdList(raw.owned).filter((id) => Boolean(getPetDef(id)));
  const activePetId = typeof raw.activePetId === 'string' && owned.includes(raw.activePetId.trim()) ? raw.activePetId.trim() : '';
  const customNames = {};
  if (raw.customNames && typeof raw.customNames === 'object' && !Array.isArray(raw.customNames)) {
    for (const [k, v] of Object.entries(raw.customNames)) {
      if (typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim()) {
        customNames[k.trim()] = v.trim().slice(0, 16);
      }
    }
  }
  const ownedAccSet = new Set(['none', ...hydrateStringIdList(raw.ownedAccessories).filter((id) => Boolean(getPetAccessoryDef(id)))]);
  const accessory = typeof raw.accessory === 'string' && ownedAccSet.has(raw.accessory.trim()) ? raw.accessory.trim() : 'none';
  return {
    owned,
    activePetId,
    customNames,
    accessory,
    ownedAccessories: Array.from(ownedAccSet),
  };
}

function createDefaultDroneState() {
  return {
    owned: [],
    activeDroneId: '',
  };
}

function hydrateDroneState(raw) {
  const base = createDefaultDroneState();
  if (!raw || typeof raw !== 'object') return base;
  const owned = hydrateStringIdList(raw.owned).filter((id) => Boolean(getDroneDef(id)));
  const activeDroneId = typeof raw.activeDroneId === 'string' && owned.includes(raw.activeDroneId.trim()) ? raw.activeDroneId.trim() : (owned[0] || '');
  return { owned, activeDroneId };
}

function createDefaultPropertiesState() {
  return {
    owned: ['apt_1802'],
    primaryId: 'apt_1802',
    themeByProperty: { apt_1802: 'native_oak' },
    ownedThemes: ['native_oak'],
    aquariumTier: 'tank_8',
    ownedAquariums: ['tank_8'],
    ownedFurniture: [],
    openForVisit: false,
    luxuryLikes: 0,
  };
}

function hydratePropertiesState(raw) {
  const base = createDefaultPropertiesState();
  if (!raw || typeof raw !== 'object') return base;
  const ownedSet = new Set(['apt_1802', ...hydrateStringIdList(raw.owned).filter((id) => Boolean(getPropertyDef(id)))]);
  const owned = Array.from(ownedSet);
  const primaryId = typeof raw.primaryId === 'string' && ownedSet.has(raw.primaryId.trim()) ? raw.primaryId.trim() : 'apt_1802';
  const ownedThemesSet = new Set(['native_oak', ...hydrateStringIdList(raw.ownedThemes).filter((id) => Boolean(getHomeThemeDef(id)))]);
  const themeByProperty = { apt_1802: 'native_oak' };
  if (raw.themeByProperty && typeof raw.themeByProperty === 'object' && !Array.isArray(raw.themeByProperty)) {
    for (const [pid, tid] of Object.entries(raw.themeByProperty)) {
      if (typeof pid === 'string' && ownedSet.has(pid.trim()) && typeof tid === 'string' && getHomeThemeDef(tid.trim())) {
        themeByProperty[pid.trim()] = tid.trim();
        ownedThemesSet.add(tid.trim());
      }
    }
  }
  const ownedAqSet = new Set(['tank_8', ...hydrateStringIdList(raw.ownedAquariums).filter((id) => Boolean(getAquariumTierDef(id)))]);
  const aquariumTier = typeof raw.aquariumTier === 'string' && getAquariumTierDef(raw.aquariumTier.trim())
    ? raw.aquariumTier.trim()
    : 'tank_8';
  ownedAqSet.add(aquariumTier);
  const ownedFurniture = hydrateStringIdList(raw.ownedFurniture).filter((id) => Boolean(getHomeFurnitureDef(id)));
  return {
    owned,
    primaryId,
    themeByProperty,
    ownedThemes: Array.from(ownedThemesSet),
    aquariumTier,
    ownedAquariums: Array.from(ownedAqSet),
    ownedFurniture,
    openForVisit: Boolean(raw.openForVisit),
    luxuryLikes: Number.isFinite(Number(raw.luxuryLikes)) ? Math.max(0, Math.floor(Number(raw.luxuryLikes))) : 0,
  };
}

function createDefaultWatercraftState() {
  return {
    owned: [],
    activeWatercraftId: '',
  };
}

function hydrateWatercraftState(raw) {
  const base = createDefaultWatercraftState();
  if (!raw || typeof raw !== 'object') return base;
  const owned = hydrateStringIdList(raw.owned).filter((id) => Boolean(getWatercraftDef(id)));
  const activeWatercraftId =
    typeof raw.activeWatercraftId === 'string' && owned.includes(raw.activeWatercraftId.trim())
      ? raw.activeWatercraftId.trim()
      : (owned[0] || '');
  return { owned, activeWatercraftId };
}

function createDefaultFishingGearState() {
  return {
    ownedRods: [],
    activeRodId: '',
    hasSonar: false,
    activeBaitId: '',
    baits: {},
  };
}

function hydrateFishingGearState(raw, fishing, unlockAll = false) {
  const base = createDefaultFishingGearState();
  if (!raw || typeof raw !== 'object') return base;
  const ownedRods = hydrateStringIdList(raw.ownedRods).filter((id) => getFishingGearDef(id)?.slot === 'rod');
  const activeRodId = typeof raw.activeRodId === 'string' && (unlockAll || ownsFishingRod(raw.activeRodId.trim(),{ownedRods},fishing))
    ? raw.activeRodId.trim()
    : '';
  const baits = {};
  if (raw.baits && typeof raw.baits === 'object' && !Array.isArray(raw.baits)) {
    for (const [k, v] of Object.entries(raw.baits)) {
      if (getFishingGearDef(k)?.slot === 'bait') {
        const qty = Math.max(0, Math.floor(Number(v) || 0));
        if (qty > 0) baits[k] = qty;
      }
    }
  }
  const activeBaitId = typeof raw.activeBaitId === 'string' && (baits[raw.activeBaitId.trim()] || 0) > 0
    ? raw.activeBaitId.trim()
    : '';
  return {
    ownedRods,
    activeRodId,
    hasSonar: Boolean(raw.hasSonar),
    activeBaitId,
    baits,
  };
}

function createDefaultBuskingGearState() {
  return {
    owned: [],
    activeInstrumentId: '',
    activeStageId: '',
  };
}

function hydrateBuskingGearState(raw) {
  const base = createDefaultBuskingGearState();
  if (!raw || typeof raw !== 'object') return base;
  const owned = hydrateStringIdList(raw.owned).filter((id) => Boolean(getBuskingGearDef(id)));
  const activeInstrumentId =
    typeof raw.activeInstrumentId === 'string' && owned.includes(raw.activeInstrumentId.trim())
      ? raw.activeInstrumentId.trim()
      : '';
  const activeStageId =
    typeof raw.activeStageId === 'string' && owned.includes(raw.activeStageId.trim())
      ? raw.activeStageId.trim()
      : '';
  return { owned, activeInstrumentId, activeStageId };
}

// 历史存档安全兼容：商圈实体旺铺已下线，统一归一化为空数组
function hydrateOwnedShops() {
  return [];
}

function createDefaultSocialStats() {
  return {
    generosityTotal: 0,
    fireworksSpent: 0,
    screensSpent: 0,
    redPacketsSent: 0,
    redPacketsClaimed: 0,
    otherworldSummons: 0,
    homePartyVisits: 0,
  };
}

function hydrateSocialStats(raw) {
  const base = createDefaultSocialStats();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of Object.keys(base)) {
    const v = Number(raw[key]);
    if (Number.isFinite(v) && v >= 0) base[key] = Math.round(v);
  }
  return base;
}

const MAX_SAVED_PHOTOS = 8;

function hydrateSavedPhotos(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 48) : '';
    const dataUrl = typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/') ? item.dataUrl : '';
    if (!id || !dataUrl || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title: typeof item.title === 'string' ? item.title.trim().slice(0, 32) : '柳州实景明信片',
      district: typeof item.district === 'string' ? item.district.trim().slice(0, 24) : '百里柳江',
      dataUrl,
      takenAt: Number.isFinite(Number(item.takenAt)) ? Math.max(0, Number(item.takenAt)) : Date.now(),
    });
    if (out.length >= MAX_SAVED_PHOTOS) break;
  }
  return out;
}

function createDefaultLifeState() {
  return {
    lease1802Signed: true,
    leaseSignedAt: 0,
    leaseTargetCoins: 1500,
    lifeStage: 2,
    bio: '',
    homeSchool: '',
    title: '柳州新市民',
    openingSeen: false,
    milestone1000Claimed: false,
  };
}

function hydrateLife(raw) {
  const base = createDefaultLifeState();
  if (!raw || typeof raw !== 'object') return base;
  // 零房租零负债：所有新老居民默认直接入住温馨精装 1802 室
  const lease1802Signed = true;
  const rawStage = Number.isFinite(Number(raw.lifeStage)) ? Math.max(1, Math.floor(Number(raw.lifeStage))) : 2;
  return {
    lease1802Signed,
    leaseSignedAt: Number.isFinite(Number(raw.leaseSignedAt)) ? Math.max(0, Number(raw.leaseSignedAt)) : 0,
    leaseTargetCoins: Number.isFinite(Number(raw.leaseTargetCoins))
      ? Math.max(1, Math.round(Number(raw.leaseTargetCoins)))
      : 1500,
    lifeStage: Math.max(2, rawStage),
    bio: typeof raw.bio === 'string' ? raw.bio.trim().slice(0, 120) : '',
    homeSchool: typeof raw.homeSchool === 'string' ? raw.homeSchool.trim().slice(0, 40) : '',
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 24) : base.title,
    openingSeen: Boolean(raw.openingSeen),
    milestone1000Claimed: Boolean(raw.milestone1000Claimed),
  };
}

const FIRST_OUTING_KEYS = Object.freeze([
  'rodeNinebot',
  'rodeMonorail',
  'playedFengqing',
  'dismissed',
]);
const FIRST_OUTING_GOAL_KEYS = Object.freeze([
  'rodeNinebot',
  'rodeMonorail',
  'playedFengqing',
]);

function createDefaultFirstOuting() {
  return {
    rodeNinebot: false,
    rodeMonorail: false,
    playedFengqing: false,
    dismissed: false,
  };
}

function hydrateFirstOuting(raw) {
  const base = createDefaultFirstOuting();
  if (!raw || typeof raw !== 'object') return base;
  return {
    rodeNinebot: Boolean(raw.rodeNinebot),
    rodeMonorail: Boolean(raw.rodeMonorail),
    playedFengqing: Boolean(raw.playedFengqing),
    dismissed: Boolean(raw.dismissed),
  };
}

function createDefaultDailyBounties(dateKey = getShanghaiDateKey()) {
  return {
    dateKey,
    progressById: {},
    claimedIds: [],
  };
}

function hydrateDailyBounties(raw) {
  const today = getShanghaiDateKey();
  if (!raw || typeof raw !== 'object') return createDefaultDailyBounties(today);
  const dateKey =
    typeof raw.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey.trim())
      ? raw.dateKey.trim()
      : today;
  const progressById = {};
  if (raw.progressById && typeof raw.progressById === 'object' && !Array.isArray(raw.progressById)) {
    for (const [k, v] of Object.entries(raw.progressById)) {
      const id = String(k || '').trim().slice(0, 48);
      const num = Number(v);
      if (id && Number.isFinite(num) && num >= 0) {
        progressById[id] = Math.min(999, Math.floor(num));
      }
    }
  }
  const claimedIds = hydrateStringIdList(raw.claimedIds).slice(0, 16);
  return { dateKey, progressById, claimedIds };
}

function createDefaultLevelMilestones() {
  return {
    claimedLevels: [],
    unlockedTitles: ['柳州新市民'],
  };
}

function hydrateLevelMilestones(raw) {
  const base = createDefaultLevelMilestones();
  if (!raw || typeof raw !== 'object') return base;
  const lvSet = new Set();
  if (Array.isArray(raw.claimedLevels)) {
    for (const lv of raw.claimedLevels) {
      const n = Math.floor(Number(lv) || 0);
      if (n > 0 && getLevelMilestone(n)) lvSet.add(n);
    }
  }
  const titleSet = new Set(base.unlockedTitles);
  if (Array.isArray(raw.unlockedTitles)) {
    for (const t of raw.unlockedTitles) {
      if (typeof t === 'string' && t.trim()) titleSet.add(t.trim().slice(0, 24));
    }
  }
  for (const lv of lvSet) {
    const def = getLevelMilestone(lv);
    if (def?.title) titleSet.add(def.title);
  }
  return {
    claimedLevels: Array.from(lvSet).sort((a, b) => a - b),
    unlockedTitles: Array.from(titleSet),
  };
}

function createDefaultTreasureArchive() {
  return {
    entries: {},
  };
}

function hydrateTreasureArchive(raw) {
  const entries = {};
  if (raw && typeof raw === 'object') {
    const src = raw.entries && typeof raw.entries === 'object' && !Array.isArray(raw.entries) ? raw.entries : {};
    let count = 0;
    for (const [k, v] of Object.entries(src)) {
      if (count >= 120) break;
      const id = String(k || '').trim().slice(0, 64);
      if (!id || !v || typeof v !== 'object') continue;
      entries[id] = {
        id,
        name: typeof v.name === 'string' ? v.name.trim().slice(0, 40) : id,
        rarity: typeof v.rarity === 'string' && v.rarity.trim() ? v.rarity.trim().slice(0, 16) : 'common',
        district: typeof v.district === 'string' ? v.district.trim().slice(0, 28) : '柳州全城',
        dayKey: typeof v.dayKey === 'string' ? v.dayKey.trim().slice(0, 16) : '',
        valueCoins: Number.isFinite(Number(v.valueCoins)) ? Math.max(0, Math.round(Number(v.valueCoins))) : 0,
        count: Number.isFinite(Number(v.count)) ? Math.max(1, Math.floor(Number(v.count))) : 1,
        firstFoundAt: Number.isFinite(Number(v.firstFoundAt)) ? Math.max(0, Math.floor(Number(v.firstFoundAt))) : 0,
        lastFoundAt: Number.isFinite(Number(v.lastFoundAt)) ? Math.max(0, Math.floor(Number(v.lastFoundAt))) : 0,
      };
      count++;
    }
  }
  return { entries };
}

function createDefaultDroneMissions() {
  return {
    completedIds: [],
    bestScores: {},
    completedAtById: {},
  };
}

function hydrateDroneMissions(raw) {
  const base = createDefaultDroneMissions();
  if (!raw || typeof raw !== 'object') return base;
  const completedSet = new Set();
  if (Array.isArray(raw.completedIds)) {
    for (const id of raw.completedIds) {
      const clean = String(id || '').trim();
      if (clean && getDroneMissionDef(clean)) completedSet.add(clean);
    }
  }
  const bestScores = {};
  if (raw.bestScores && typeof raw.bestScores === 'object' && !Array.isArray(raw.bestScores)) {
    for (const [k, v] of Object.entries(raw.bestScores)) {
      const clean = String(k || '').trim();
      const score = Number(v);
      if (clean && getDroneMissionDef(clean) && Number.isFinite(score) && score >= 0) {
        bestScores[clean] = Math.min(100, Math.round(score));
        completedSet.add(clean);
      }
    }
  }
  const completedAtById = {};
  if (raw.completedAtById && typeof raw.completedAtById === 'object' && !Array.isArray(raw.completedAtById)) {
    for (const [k, v] of Object.entries(raw.completedAtById)) {
      const clean = String(k || '').trim();
      const ts = Number(v);
      if (clean && completedSet.has(clean) && Number.isFinite(ts) && ts > 0) {
        completedAtById[clean] = Math.floor(ts);
      }
    }
  }
  return {
    completedIds: Array.from(completedSet),
    bestScores,
    completedAtById,
  };
}

function createDefaultPetBondEntry() {
  return {
    affection: 0,
    mood: 80,
    feedCount: 0,
    trickCount: 0,
    lastFedAt: 0,
    lastPlayedAt: 0,
  };
}

function hydratePetBondEntry(raw) {
  const base = createDefaultPetBondEntry();
  if (!raw || typeof raw !== 'object') return base;
  return {
    affection: Number.isFinite(Number(raw.affection)) ? Math.max(0, Math.min(9999, Math.floor(Number(raw.affection)))) : 0,
    mood: Number.isFinite(Number(raw.mood)) ? Math.max(0, Math.min(100, Math.round(Number(raw.mood)))) : 80,
    feedCount: Number.isFinite(Number(raw.feedCount)) ? Math.max(0, Math.floor(Number(raw.feedCount))) : 0,
    trickCount: Number.isFinite(Number(raw.trickCount)) ? Math.max(0, Math.floor(Number(raw.trickCount))) : 0,
    lastFedAt: Number.isFinite(Number(raw.lastFedAt)) ? Math.max(0, Math.floor(Number(raw.lastFedAt))) : 0,
    lastPlayedAt: Number.isFinite(Number(raw.lastPlayedAt)) ? Math.max(0, Math.floor(Number(raw.lastPlayedAt))) : 0,
  };
}

function createDefaultPetBond() {
  return {
    byPet: {},
  };
}

function hydratePetBond(raw) {
  const byPet = {};
  if (raw && typeof raw === 'object') {
    const src = raw.byPet && typeof raw.byPet === 'object' && !Array.isArray(raw.byPet) ? raw.byPet : {};
    let count = 0;
    for (const [k, v] of Object.entries(src)) {
      if (count >= 24) break;
      const petId = String(k || '').trim().slice(0, 32);
      if (!petId || !v || typeof v !== 'object') continue;
      byPet[petId] = hydratePetBondEntry(v);
      count++;
    }
  }
  return { byPet };
}

function createDefaultWaterRacePb() {
  return {
    bestTimeSec: 0,
    bestCraftId: '',
    bestByCraft: {},
    totalRuns: 0,
    totalRingsHit: 0,
    lastRun: null,
  };
}

function hydrateWaterRacePb(raw) {
  const base = createDefaultWaterRacePb();
  if (!raw || typeof raw !== 'object') return base;
  const bestByCraft = {};
  if (raw.bestByCraft && typeof raw.bestByCraft === 'object' && !Array.isArray(raw.bestByCraft)) {
    for (const [k, v] of Object.entries(raw.bestByCraft)) {
      const cid = String(k || '').trim().slice(0, 32);
      const sec = Number(v);
      if (cid && Number.isFinite(sec) && sec > 0 && sec < 3600) {
        bestByCraft[cid] = Math.round(sec * 100) / 100;
      }
    }
  }
  const bestTimeSec =
    Number.isFinite(Number(raw.bestTimeSec)) && Number(raw.bestTimeSec) > 0 && Number(raw.bestTimeSec) < 3600
      ? Math.round(Number(raw.bestTimeSec) * 100) / 100
      : 0;
  let lastRun = null;
  if (raw.lastRun && typeof raw.lastRun === 'object') {
    const t = Number(raw.lastRun.timeSec);
    if (Number.isFinite(t) && t > 0) {
      lastRun = {
        craftId: typeof raw.lastRun.craftId === 'string' ? raw.lastRun.craftId.trim().slice(0, 32) : '',
        timeSec: Math.round(t * 100) / 100,
        ringsHit: Math.max(0, Math.floor(Number(raw.lastRun.ringsHit) || 0)),
        totalRings: Math.max(0, Math.floor(Number(raw.lastRun.totalRings) || 0)),
        finishedAt: Math.max(0, Math.floor(Number(raw.lastRun.finishedAt) || 0)),
      };
    }
  }
  return {
    bestTimeSec,
    bestCraftId: typeof raw.bestCraftId === 'string' ? raw.bestCraftId.trim().slice(0, 32) : '',
    bestByCraft,
    totalRuns: Number.isFinite(Number(raw.totalRuns)) ? Math.max(0, Math.floor(Number(raw.totalRuns))) : 0,
    totalRingsHit: Number.isFinite(Number(raw.totalRingsHit)) ? Math.max(0, Math.floor(Number(raw.totalRingsHit))) : 0,
    lastRun,
  };
}

function createDefaultFriendIntimacy() {
  return {
    byFriend: {},
  };
}

function hydrateFriendIntimacy(raw) {
  const byFriend = {};
  if (raw && typeof raw === 'object') {
    const src = raw.byFriend && typeof raw.byFriend === 'object' && !Array.isArray(raw.byFriend) ? raw.byFriend : {};
    let count = 0;
    for (const [k, v] of Object.entries(src)) {
      if (count >= 200) break;
      const fid = String(k || '').trim().slice(0, 64);
      if (!fid || !v || typeof v !== 'object') continue;
      byFriend[fid] = {
        points: Number.isFinite(Number(v.points)) ? Math.max(0, Math.min(99999, Math.floor(Number(v.points)))) : 0,
        interactions: Number.isFinite(Number(v.interactions)) ? Math.max(0, Math.floor(Number(v.interactions))) : 0,
        lastInteractAt: Number.isFinite(Number(v.lastInteractAt)) ? Math.max(0, Math.floor(Number(v.lastInteractAt))) : 0,
      };
      count++;
    }
  }
  return { byFriend };
}

function createDefaultProfile() {
  return {
    initialized: false,
    hasExitedApartment: false,
    name: '',
    gender: 'male',
    avatarLook: { ...DEFAULT_AVATAR_LOOK },
    idCard: {
      residentNo: '',
      apartmentRoom: '柳江湾景公寓 1802 室',
      issuedAt: 0,
      photoDataUrl: '',
    },
    coins: STARTING_COINS,
    level: 1,
    xp: 0,
    ordersCompleted: 0,
    ridesCompleted: 0,
    unlockedVehicles: ['ninebot'],
    rentals: {},
    inventory: {},
    stampedLandmarks: [],
    coupons: [],
    schoolChalkMessages: {},
    visitedSchools: [],
    ninebotMods: createDefaultNinebotMods(),
    fishing: { rodLevel: 1, totalCaught: 0, catalog: {}, bestWeightById: {}, pass: hydrateFishingPass(null) },
    day1: { step: 0, completed: false, dismissed: false, startedAt: 0, subFlags: {} },
    speedTrapBests: {},
    basketballBest: 0,
    ringToss: { plays: 0, wins: 0, prizes: [], bestScore: 0, bestStreak: 0, totalHits: 0 },
    radarFound: [],
    completedSideQuests: [],
    tutorialsSeen: {},
    aquariumFish: [],
    fishCreel: [],
    life: createDefaultLifeState(),
    firstOuting: createDefaultFirstOuting(),
    dailyBounties: createDefaultDailyBounties(),
    levelMilestones: createDefaultLevelMilestones(),
    treasureArchive: createDefaultTreasureArchive(),
    droneMissions: createDefaultDroneMissions(),
    petBond: createDefaultPetBond(),
    waterRacePb: createDefaultWaterRacePb(),
    friendIntimacy: createDefaultFriendIntimacy(),
    vehicleMods: {},
    ownedPlates: [],
    activePlates: {},
    wardrobeOwned: [],
    equippedCosmetics: createDefaultEquippedCosmetics(),
    pets: createDefaultPetsState(),
    drone: createDefaultDroneState(),
    properties: createDefaultPropertiesState(),
    watercraft: createDefaultWatercraftState(),
    fishingGear: createDefaultFishingGearState(),
    buskingGear: createDefaultBuskingGearState(),
    ownedShops: [],
    socialStats: createDefaultSocialStats(),
    savedPhotos: [],
    scenicStamps: readScenicStamps(null),
    tradePreview: null,
    cityNotes: [],
    savingFor: '',
  };
}

// 失效的会话不能借用下一位居民的主档案或照片槽。仅有未确认写入时才使用隔离草稿。
function pendingKey(uid) {
  return PROFILE_STORAGE_KEY + ':pending:' + uid;
}

function safeReadPhotoStorage() {
  try {
    if (typeof globalThis.localStorage === 'undefined') return '';
    const raw = globalThis.localStorage.getItem(PHOTO_STORAGE_KEY);
    return typeof raw === 'string' && raw.startsWith('data:image/') ? raw : '';
  } catch {
    return '';
  }
}

function safeReadStorage(key) {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    const raw = globalThis.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      // 若之前因 QuotaExceededError 拆分了证件照至独立键，读档时自动无缝合并还原
      if (key === PROFILE_STORAGE_KEY && parsed.idCard && !parsed.idCard.photoDataUrl) {
        const separatePhoto = safeReadPhotoStorage();
        if (separatePhoto) parsed.idCard.photoDataUrl = separatePhoto;
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function isQuotaError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const code = Number(err.code);
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014 ||
    /quota/i.test(String(err.message || ''))
  );
}

function safeWriteStorage(key, value) {
  if (typeof globalThis.localStorage === 'undefined') return false;
  const photo = typeof value?.idCard?.photoDataUrl === 'string' ? value.idCard.photoDataUrl : '';
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(value));
    if (key !== PROFILE_STORAGE_KEY) return true;
    // 完整档案已写入主 key，清理旧的拆分照片键避免占配额
    try { globalThis.localStorage.removeItem(PHOTO_STORAGE_KEY); } catch {}
    return true;
  } catch (err) {
    // 捕获 QuotaExceededError：自动拆分 photoDataUrl 至独立键或剥离降级重试，彻底杜绝静默丢档！
    if (value && typeof value === 'object' && value.idCard && photo) {
      const stripped = {
        ...value,
        idCard: { ...value.idCard, photoDataUrl: '' },
      };
      const strippedJson = JSON.stringify(stripped);
      // 策略 1：先把核心进度写进主 key，再尝试单独保存证件照至独立 key
      try {
        globalThis.localStorage.setItem(key, strippedJson);
        if (key !== PROFILE_STORAGE_KEY) return true;
        try {
          globalThis.localStorage.setItem(PHOTO_STORAGE_KEY, photo);
        } catch {
          try { globalThis.localStorage.removeItem(PHOTO_STORAGE_KEY); } catch {}
        }
        return true;
      } catch {
        if (key !== PROFILE_STORAGE_KEY) return false;
        // 策略 2：先清掉旧独立照片腾出配额，再保存核心进度
        try {
          globalThis.localStorage.removeItem(PHOTO_STORAGE_KEY);
          globalThis.localStorage.setItem(key, strippedJson);
          return true;
        } catch (err2) {
          if (isQuotaError(err) || isQuotaError(err2)) {
            console.warn('[PlayerProgressStore] localStorage quota exceeded even after stripping photo');
          }
          return false;
        }
      }
    }
    if (isQuotaError(err)) {
      console.warn('[PlayerProgressStore] localStorage quota exceeded');
    }
    return false;
  }
}

function safeRemoveStorage(key) {
  try {
    if (typeof globalThis.localStorage === 'undefined') return false;
    globalThis.localStorage.removeItem(key);
    if (key === PROFILE_STORAGE_KEY) {
      globalThis.localStorage.removeItem(PHOTO_STORAGE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

function hydrateProfile(raw) {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;

  const scenicStamps = readScenicStamps(raw.scenicStamps, raw.savedPhotos);
  const rawUnlocked = Array.isArray(raw.unlockedVehicles) ? raw.unlockedVehicles : base.unlockedVehicles;
  const unlocked = Array.from(
    new Set([
      'ninebot',
      ...rawUnlocked
        .filter((x) => typeof x === 'string' && x.trim())
        .map((x) => x.trim())
        .filter((x) => !REMOVED_VEHICLE_SET.has(x)),
    ])
  );

  const rentals = {};
  if (raw.rentals && typeof raw.rentals === 'object') {
    for (const [vid, rec] of Object.entries(raw.rentals)) {
      if (REMOVED_VEHICLE_SET.has(vid)) continue;
      if (rec && typeof rec === 'object' && Number.isFinite(Number(rec.expiresAt))) {
        rentals[vid] = {
          planId: typeof rec.planId === 'string' ? rec.planId : 'day',
          startedAt: Number.isFinite(Number(rec.startedAt)) ? Number(rec.startedAt) : 0,
          expiresAt: Number(rec.expiresAt),
          price: Number.isFinite(Number(rec.price)) ? Number(rec.price) : 0,
        };
      }
    }
  }

  const resolvedGender = raw.gender === 'female' ? 'female' : 'male';
  const rawAvatarLook = raw.avatarLook && typeof raw.avatarLook === 'object' ? raw.avatarLook : {};
  const femaleDefaults =
    resolvedGender === 'female'
      ? {
          gender: 'female',
          hairStyle: 'ponytail',
          bottomStyle: 'skirt',
          eyeStyle: 'bright',
          browStyle: 'arch',
          mouthStyle: 'smile',
          faceMark: 'blush',
          topStyle: 'cardigan',
        }
      : {};
  const hydratedAvatarLook = {
    ...DEFAULT_AVATAR_LOOK,
    ...femaleDefaults,
    ...rawAvatarLook,
    gender:
      rawAvatarLook.gender === 'female' || rawAvatarLook.gender === 'male'
        ? rawAvatarLook.gender
        : resolvedGender,
    showBag: rawAvatarLook.showBag !== undefined ? Boolean(rawAvatarLook.showBag) : true,
  };

  const hydratedProperties = hydratePropertiesState(raw.properties);
  const rawApartmentRoom = typeof raw.idCard?.apartmentRoom === 'string' ? raw.idCard.apartmentRoom.trim() : '';
  const primaryPropDef = getPropertyDef(hydratedProperties.primaryId);
  const resolvedApartmentRoom =
    hydratedProperties.primaryId !== 'apt_1802' &&
    (!rawApartmentRoom || rawApartmentRoom === '柳江湾景公寓 1802 室')
      ? primaryPropDef?.name || base.idCard.apartmentRoom
      : rawApartmentRoom || primaryPropDef?.name || base.idCard.apartmentRoom;

  return {
    initialized: Boolean(raw.initialized),
    hasExitedApartment: raw.hasExitedApartment === true,
    name: typeof raw.name === 'string' ? raw.name : '',
    gender: resolvedGender,
    avatarLook: hydratedAvatarLook,
    idCard: {
      residentNo: typeof raw.idCard?.residentNo === 'string' ? raw.idCard.residentNo : '',
      apartmentRoom: resolvedApartmentRoom,
      issuedAt: Number.isFinite(Number(raw.idCard?.issuedAt)) ? Number(raw.idCard.issuedAt) : 0,
      photoDataUrl:
        typeof raw.idCard?.photoDataUrl === 'string' && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(raw.idCard.photoDataUrl.trim())
          ? raw.idCard.photoDataUrl.trim()
          : '',
    },
    coins: Number.isFinite(Number(raw.coins)) ? Math.max(0, Math.round(Number(raw.coins))) : base.coins,
    level: Math.max(
      1 + Math.floor((Number.isFinite(Number(raw.xp)) ? Math.max(0, Math.floor(Number(raw.xp))) : base.xp) / 200),
      Number.isFinite(Number(raw.level)) ? Math.max(1, Math.floor(Number(raw.level))) : base.level
    ),
    xp: Number.isFinite(Number(raw.xp)) ? Math.max(0, Math.floor(Number(raw.xp))) : base.xp,
    ordersCompleted: Number.isFinite(Number(raw.ordersCompleted)) ? Math.max(0, Math.floor(Number(raw.ordersCompleted))) : 0,
    ridesCompleted: Number.isFinite(Number(raw.ridesCompleted)) ? Math.max(0, Math.floor(Number(raw.ridesCompleted))) : 0,
    unlockedVehicles: unlocked,
    rentals,
    inventory: raw.inventory && typeof raw.inventory === 'object' ? { ...raw.inventory } : {},
    stampedLandmarks: Array.isArray(raw.stampedLandmarks) ? [...raw.stampedLandmarks] : [],
    coupons: Array.isArray(raw.coupons) ? sanitizeCouponList(raw.coupons) : [],
    schoolChalkMessages:
      raw.schoolChalkMessages && typeof raw.schoolChalkMessages === 'object'
        ? Object.fromEntries(
            Object.entries(raw.schoolChalkMessages)
              .filter(([k, v]) => typeof k === 'string' && v && typeof v === 'object')
              .map(([k, v]) => [
                k,
                {
                  text: typeof v.text === 'string' ? v.text.slice(0, 80) : '',
                  color: typeof v.color === 'string' ? v.color : '#f7f9f2',
                  updatedAt: Number.isFinite(Number(v.updatedAt)) ? Number(v.updatedAt) : 0,
                },
              ])
          )
        : {},
    visitedSchools: Array.isArray(raw.visitedSchools)
      ? Array.from(new Set(raw.visitedSchools.filter((x) => typeof x === 'string' && x)))
      : [],
    ninebotMods: hydrateNinebotMods(raw.ninebotMods),
    fishing: hydrateFishing(raw.fishing),
    day1: hydrateDay1(raw.day1),
    speedTrapBests: hydrateSpeedTrapBests(raw.speedTrapBests),
    basketballBest: Number.isSafeInteger(raw.basketballBest) && raw.basketballBest > 0 ? raw.basketballBest : 0,
    ringToss: hydrateRingToss(raw.ringToss),
    radarFound: hydrateStringIdList(raw.radarFound),
    completedSideQuests: hydrateStringIdList(raw.completedSideQuests),
    tutorialsSeen: hydrateTutorialsSeen(raw.tutorialsSeen),
    ...readCollection({ ...raw, properties: hydratedProperties }),
    life: hydrateLife(raw.life),
    firstOuting: hydrateFirstOuting(raw.firstOuting),
    dailyBounties: hydrateDailyBounties(raw.dailyBounties),
    levelMilestones: hydrateLevelMilestones(raw.levelMilestones),
    treasureArchive: hydrateTreasureArchive(raw.treasureArchive),
    droneMissions: hydrateDroneMissions(raw.droneMissions),
    petBond: hydratePetBond(raw.petBond),
    waterRacePb: hydrateWaterRacePb(raw.waterRacePb),
    friendIntimacy: hydrateFriendIntimacy(raw.friendIntimacy),
    vehicleMods: hydrateVehicleModsMap(raw.vehicleMods),
    ownedPlates: hydrateOwnedPlates(raw.ownedPlates),
    activePlates: hydrateActivePlates(raw.activePlates),
    wardrobeOwned: hydrateStringIdList(raw.wardrobeOwned).filter((id) => Boolean(getWardrobeItem(id))),
    equippedCosmetics: hydrateEquippedCosmetics(raw.equippedCosmetics),
    pets: hydratePetsState(raw.pets),
    drone: hydrateDroneState(raw.drone),
    properties: hydratedProperties,
    watercraft: hydrateWatercraftState(raw.watercraft),
    fishingGear: hydrateFishingGearState(raw.fishingGear, raw.fishing),
    buskingGear: hydrateBuskingGearState(raw.buskingGear),
    ownedShops: hydrateOwnedShops(raw.ownedShops),
    socialStats: hydrateSocialStats(raw.socialStats),
    savedPhotos: hydrateSavedPhotos(raw.savedPhotos),
    scenicStamps,
    tradePreview: raw.tradePreview && !raw.idCard?.residentNo ? readPreview(raw.tradePreview) : null,
    cityNotes: readCityNotes(raw.cityNotes, scenicStamps),
    savingFor: readPlan(raw.savingFor),
  };
}

function generateResidentNo() {
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `4502022026${suffix}`;
}

export function formatRemainingTime(ms) {
  const safe = Math.max(0, Math.floor(Number(ms) || 0));
  if (safe <= 0) return '0m 00s';
  const totalSec = Math.floor(safe / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days >= 1) return `${days}d ${hours}h`;
  if (hours >= 1) return `${hours}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function resolveRentalPlan(vehicleId, planId) {
  const def = getVehicleDef(vehicleId);
  if (def && Array.isArray(def.rentalPlans)) {
    const found = def.rentalPlans.find((p) => p && p.id === planId);
    if (found) return found;
  }
  return TAXI_RENTAL_PLANS[planId] || null;
}

const INFINITE_COINS_VALUE = 999999999;
const CLOUD_SAVE_DEBOUNCE_MS = 1500;
const ECONOMY_CATEGORIES = Object.freeze([
  'stall',
  'fishing',
  'ringtoss',
  'riverrush',
  'speedtrap',
  'drift',
  'explore',
  'boardgames',
]);

function createDefaultLiveEconomyConfig() {
  return {
    globalCoinMult: 1,
    globalXpMult: 1,
    fishingRareBonusPct: 0,
    byCategory: {
      stall: 1,
      fishing: 1,
      ringtoss: 1,
      riverrush: 1,
      speedtrap: 1,
      drift: 1,
      explore: 1,
      boardgames: 1,
    },
  };
}

function clampEconomyMult(val, fallback = 1) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(0.1, Math.min(10, Math.round(n * 1000) / 1000));
}

function normalizeLiveEconomyConfig(raw) {
  const base = createDefaultLiveEconomyConfig();
  if (!raw || typeof raw !== 'object') return base;
  base.globalCoinMult = clampEconomyMult(raw.globalCoinMult, 1);
  base.globalXpMult = clampEconomyMult(raw.globalXpMult, 1);
  const rarePct = Number(raw.fishingRareBonusPct);
  base.fishingRareBonusPct = Number.isFinite(rarePct)
    ? Math.max(0, Math.min(300, Math.round(rarePct * 100) / 100))
    : 0;
  const rawByCat = raw.byCategory && typeof raw.byCategory === 'object' ? raw.byCategory : {};
  for (const cat of ECONOMY_CATEGORIES) {
    base.byCategory[cat] = clampEconomyMult(rawByCat[cat], 1);
  }
  return base;
}

function cloneCouponEntry(entry) {
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    return { ...entry };
  }
  if (typeof entry === 'string' && entry.trim()) {
    return entry.trim();
  }
  return null;
}

function sanitizeCouponList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seenKeys = new Set();
  for (const item of raw) {
    const clean = cloneCouponEntry(item);
    if (!clean) continue;
    const key = typeof clean === 'string'
      ? `s:${clean}`
      : (clean.code ? `c:${clean.code}` : clean.claimId ? `cid:${clean.claimId}` : '');
    if (key) {
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
    }
    out.push(clean);
  }
  return out;
}

export function createPlayerProgressStore({ unlockAll = false, authClient = null } = {}) {
  let cached = safeReadStorage(PROFILE_STORAGE_KEY);
  const localOwner = cached?.idCard?.residentNo;
  const currentResident = authClient?.getUser?.()?.residentNo;
  let profile = hydrateProfile(localOwner && currentResident !== localOwner && authClient ? null : cached);
  if (!cached?._pendingCloud) cached = null;
  let isUnlockAll = Boolean(unlockAll);
  let infiniteCoins = false;
  let authoritativeResidentNo = '';
  let saveRevision = Math.max(0, Math.floor(Number(authClient?.getSaveRevision?.()) || 0));
  let liveEconomyConfig = createDefaultLiveEconomyConfig();
  let cloudSaveTimer = null;
  // 每次登录或权威档案替换都创建独立队列。旧请求只能结束自己的队列。
  function newCloudQueue() {
    return {
      dirty: false, flight: null, writeId: '', pendingBalance: null,
      syncedCoins: profile.coins, token: authClient?.getToken?.(), uid: authClient?.getUser?.()?.id,
    };
  }
  let cloud = newCloudQueue();
  authClient?.setBeforeLogout?.(flushPendingCloudSave);
  let localWriteTimer = null;
  let localWriteDirty = false;
  const listeners = new Set();
  const levelMilestoneListeners = new Set();

  function pendingDraft() {
    if (!cloud.uid || !authoritativeResidentNo || isCloudSaveBlockedByUnlockAll() ||
        (!cloud.dirty && !cloud.flight)) return null;
    return {
      ...profile,
      _pendingCloud: { uid: cloud.uid, baseRevision: saveRevision, syncedCoins: cloud.syncedCoins, writeId: cloud.writeId },
    };
  }

  function flushLocalStorage() {
    if (localWriteTimer !== null) {
      clearTimeout(localWriteTimer);
      localWriteTimer = null;
    }
    localWriteDirty = false;
    if (!isCurrentQueue(cloud)) return false;
    return safeWriteStorage(PROFILE_STORAGE_KEY, pendingDraft() || profile);
  }

  function scheduleLocalWrite(flush = false) {
    if (flush) {
      flushLocalStorage();
      return;
    }
    localWriteDirty = true;
    if (localWriteTimer !== null) return;
    localWriteTimer = setTimeout(() => {
      localWriteTimer = null;
      if (localWriteDirty) flushLocalStorage();
    }, LOCAL_WRITE_DEBOUNCE_MS);
  }

  function getSaveRevision() {
    const authRev = Number(authClient?.getSaveRevision?.()) || 0;
    if (saveRevision === 0 && authRev > 0) {
      saveRevision = Math.floor(authRev);
    }
    return saveRevision;
  }

  function setSaveRevision(rev) {
    const n = Number(rev);
    if (Number.isSafeInteger(n) && n >= saveRevision) {
      saveRevision = n;
      authClient?.setSaveRevision?.(saveRevision);
    }
    return saveRevision;
  }

  function setLiveEconomyMultipliers(economyConfig) {
    liveEconomyConfig = normalizeLiveEconomyConfig(economyConfig);
    notifyListeners('liveEconomy');
    return getLiveEconomyConfig();
  }

  function getLiveEconomyConfig() {
    return {
      globalCoinMult: liveEconomyConfig.globalCoinMult,
      globalXpMult: liveEconomyConfig.globalXpMult,
      fishingRareBonusPct: liveEconomyConfig.fishingRareBonusPct,
      byCategory: { ...liveEconomyConfig.byCategory },
    };
  }

  function getFishingRareBonusPct() {
    return liveEconomyConfig.fishingRareBonusPct;
  }

  function isInfiniteCoins() {
    return Boolean(infiniteCoins || authClient?.getUser?.()?.infiniteCoins);
  }

  function setInfiniteCoins(on) {
    const next = Boolean(on);
    infiniteCoins = next;
    if (next) {
      profile.coins = INFINITE_COINS_VALUE;
      flushLocalStorage();
    }
    notifyListeners('infiniteCoins');
    return infiniteCoins;
  }

  function formatCoins() {
    return isInfiniteCoins() ? '∞' : String(profile.coins);
  }

  function cloneProfile() {
    return {
      ...profile,
      avatarLook: { ...profile.avatarLook },
      idCard: { ...profile.idCard },
      unlockedVehicles: [...profile.unlockedVehicles],
      rentals: Object.fromEntries(
        Object.entries(profile.rentals).map(([k, v]) => [k, { ...v }])
      ),
      inventory: { ...profile.inventory },
      stampedLandmarks: [...profile.stampedLandmarks],
      coupons: Array.isArray(profile.coupons) ? profile.coupons.map((c) => (c && typeof c === 'object' ? { ...c } : c)) : [],
      schoolChalkMessages: Object.fromEntries(
        Object.entries(profile.schoolChalkMessages || {}).map(([k, v]) => [k, { ...v }])
      ),
      visitedSchools: [...(profile.visitedSchools || [])],
      ninebotMods: hydrateNinebotMods(profile.ninebotMods),
      fishing: hydrateFishing(profile.fishing),
      day1: hydrateDay1(profile.day1),
      speedTrapBests: hydrateSpeedTrapBests(profile.speedTrapBests),
      basketballBest: profile.basketballBest,
      ringToss: hydrateRingToss(profile.ringToss),
      radarFound: hydrateStringIdList(profile.radarFound),
      completedSideQuests: hydrateStringIdList(profile.completedSideQuests),
      tutorialsSeen: hydrateTutorialsSeen(profile.tutorialsSeen),
      aquariumFish: getAquariumFish(),
      fishCreel: getFishCreel(),
      life: hydrateLife(profile.life),
      firstOuting: hydrateFirstOuting(profile.firstOuting),
      dailyBounties: hydrateDailyBounties(profile.dailyBounties),
      levelMilestones: hydrateLevelMilestones(profile.levelMilestones),
      treasureArchive: hydrateTreasureArchive(profile.treasureArchive),
      droneMissions: hydrateDroneMissions(profile.droneMissions),
      petBond: hydratePetBond(profile.petBond),
      waterRacePb: hydrateWaterRacePb(profile.waterRacePb),
      friendIntimacy: hydrateFriendIntimacy(profile.friendIntimacy),
      vehicleMods: hydrateVehicleModsMap(profile.vehicleMods),
      ownedPlates: hydrateOwnedPlates(profile.ownedPlates),
      activePlates: hydrateActivePlates(profile.activePlates),
      wardrobeOwned: hydrateStringIdList(profile.wardrobeOwned),
      equippedCosmetics: hydrateEquippedCosmetics(profile.equippedCosmetics),
      pets: hydratePetsState(profile.pets),
      drone: hydrateDroneState(profile.drone),
      properties: hydratePropertiesState(profile.properties),
      watercraft: hydrateWatercraftState(profile.watercraft),
      fishingGear: hydrateFishingGearState(profile.fishingGear, profile.fishing, isUnlockAll),
      buskingGear: hydrateBuskingGearState(profile.buskingGear),
      ownedShops: hydrateOwnedShops(profile.ownedShops),
      socialStats: hydrateSocialStats(profile.socialStats),
      savedPhotos: hydrateSavedPhotos(profile.savedPhotos),
      scenicStamps: readScenicStamps(profile.scenicStamps),
      tradePreview: profile.tradePreview && readPreview(profile.tradePreview),
      cityNotes: profile.cityNotes.slice(),
      savingFor: profile.savingFor,
    };
  }

  function isCloudSaveBlockedByUnlockAll() {
    return Boolean(isUnlockAll && !isInfiniteCoins());
  }

  function cancelCloudTimer() {
    if (cloudSaveTimer !== null) clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
  }

  function isCurrentQueue(queue) {
    return cloud === queue && queue.token === authClient?.getToken?.();
  }

  function applyServerClampedProfile(serverProfile, serverRev = null, warning = '') {
    if (!serverProfile || typeof serverProfile !== 'object') return getProfile();
    if (serverRev && serverRev < getSaveRevision()) return getProfile();
    hydrateFromServer(serverProfile, '', serverRev);
    notifyListeners('serverClampedSync');
    if (warning) console.warn('[PlayerProgressStore] Server clamped save:', warning);
    return getProfile();
  }

  function applyBalance(coins, revision, reason) {
    // 领取或结算的往返期间仍可能赚到奖励，只替换上次已确认的余额部分。
    if (revision && revision <= getSaveRevision()) return;
    const localDelta = profile.coins - cloud.syncedCoins;
    cloud.syncedCoins = coins;
    if (!isInfiniteCoins()) profile.coins = Math.max(0, coins + localDelta);
    if (revision) setSaveRevision(revision);
    persistAndNotify(reason, { cloudSync: false, flush: true });
  }

  function applyPendingBalance(queue) {
    const pending = queue.pendingBalance;
    queue.pendingBalance = null;
    if (pending && isCurrentQueue(queue)) applyBalance(pending.coins, pending.revision, pending.reason);
  }

  function ensureWriteId(queue) {
    if (!queue.writeId && globalThis.crypto?.getRandomValues) {
      const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
      queue.writeId = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
    }
    return queue.writeId;
  }

  async function drainCloudQueue(queue, saveFn) {
    let res;
    let retries = 0;
    do {
      queue.dirty = false;
      const snapshot = cloneProfile();
      const baseRevision = getSaveRevision();
      res = await saveFn.call(authClient, snapshot, { baseRevision, writeId: ensureWriteId(queue) });
      if (!isCurrentQueue(queue)) return { ok: false, skipped: true, reason: 'session_changed' };
      if (res?.clamped && res.profile) {
        applyServerClampedProfile(res.profile, res.saveRevision, res.warning);
        return res;
      }
      if (res?.staleRevision && res.profile) {
        // 服务端只允许接续自己的写入及其后的钱包变更，不能覆盖其他设备的存档。
        const wrote = Number.isSafeInteger(res.writtenCoins);
        if ((wrote || res.walletOnly) && Number.isSafeInteger(res.profile.coins) && res.saveRevision > baseRevision) {
          if (wrote) queue.syncedCoins = res.writtenCoins;
          queue.writeId = '';
          profile.coupons = sanitizeCouponList(res.profile.coupons);
          applyBalance(res.profile.coins, res.saveRevision, 'server:wallet');
          queue.dirty = true;
          if (++retries <= 3) continue;
          return res;
        }
        hydrateFromServer(res.profile, '', res.saveRevision);
        notifyListeners('staleRevisionSync');
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('lz:stale-revision-sync', {
            detail: { saveRevision, message: '检测到云端存档已在其他终端或后台更新，已自动同步最新数据' },
          }));
        }
        return res;
      }
      if (!res?.ok) {
        queue.dirty = true;
        return res;
      }
      queue.writeId = '';
      queue.syncedCoins = snapshot.coins;
      if (res.saveRevision > 0) setSaveRevision(res.saveRevision);
      applyPendingBalance(queue);
    } while (queue.dirty && isCurrentQueue(queue) && !isCloudSaveBlockedByUnlockAll());
    return res;
  }

  function flushCloudSave() {
    cancelCloudTimer();
    if (isCloudSaveBlockedByUnlockAll()) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'unlock_all_sandbox' });
    }
    const saveFn = authClient?.saveProfileToCloud || authClient?.saveProfile;
    const queue = cloud;
    if (!authClient?.isLoggedIn?.() || !isCurrentQueue(queue) || typeof saveFn !== 'function') {
      return Promise.resolve({ ok: false, skipped: true, reason: 'no_session' });
    }
    if (queue.flight) return queue.flight;
    queue.flight = drainCloudQueue(queue, saveFn)
      .catch((err) => {
        queue.dirty = true;
        return { ok: false, error: err?.message || '云端保存失败' };
      })
      .finally(() => {
        queue.flight = null;
        // 超时可能发生在提交之后。等下次获知实收金额再合并推送，避免重复加钱。
        if (!queue.dirty) applyPendingBalance(queue);
        if (isCurrentQueue(queue)) scheduleLocalWrite(queue.dirty);
      });
    return queue.flight;
  }

  // 消费、领券和正常退出共用同一条保存边界，等待最后一次变更真正写入。
  async function flushPendingCloudSave() {
    if (isCloudSaveBlockedByUnlockAll()) return { ok: true, skipped: true };
    const queue = cloud;
    while (queue.flight || queue.dirty) {
      const result = await flushCloudSave();
      if (!result?.ok || result.clamped) return { ...result, ok: false };
      if (!isCurrentQueue(queue)) return { ok: false, skipped: true, reason: 'session_changed' };
    }
    return { ok: true, saveRevision: getSaveRevision() };
  }

  function getPendingCloudSave() {
    if (isCloudSaveBlockedByUnlockAll() || !isCurrentQueue(cloud) || !authClient?.isLoggedIn?.()) return null;
    if (!cloud.dirty && !cloud.flight) return null;
    const writeId = ensureWriteId(cloud);
    flushLocalStorage();
    return { profile: cloneProfile(), baseRevision: getSaveRevision(), writeId };
  }

  function flushCloudSaveBeacon(realtimeState = null) {
    const payload = getPendingCloudSave();
    if (!payload || typeof authClient?.sendBeaconSave !== 'function') return false;
    if (realtimeState && typeof realtimeState === 'object') payload.state = realtimeState;
    // sendBeacon 仅表示排入浏览器队列，仍需保留脏标记及正常保存定时器。
    return authClient.sendBeaconSave(payload);
  }

  function scheduleCloudSave({ immediate = false } = {}) {
    if (isCloudSaveBlockedByUnlockAll() || !authClient?.isLoggedIn?.() || !isCurrentQueue(cloud) ||
        (authClient.getUser?.()?.residentNo && !authoritativeResidentNo)) return;
    cloud.dirty = true;
    if (cloud.flight) return;
    cancelCloudTimer();
    if (immediate) {
      void flushCloudSave();
      return;
    }
    cloudSaveTimer = setTimeout(() => void flushCloudSave(), CLOUD_SAVE_DEBOUNCE_MS);
  }

  function notifyListeners(reason = 'update') {
    if (listeners.size === 0) return;
    const snap = cloneProfile();
    for (const fn of listeners) {
      try {
        fn(snap, { reason, unlockAll: isUnlockAll });
      } catch (err) {
        console.warn('[PlayerProgressStore] listener error:', err);
      }
    }
  }

  function persistAndNotify(reason = 'update', { cloudSync = true, immediateCloud = false, flush = false } = {}) {
    const shouldFlushNow = Boolean(flush || immediateCloud || reason === 'reset' || reason === 'identity');
    if (cloudSync) scheduleCloudSave({ immediate: immediateCloud });
    scheduleLocalWrite(shouldFlushNow);
    notifyListeners(reason);
  }

  function hydrateFromServer(cloudProfile, serverResidentNo = '', serverSaveRevision = null) {
    const residentNo = authClient?.getUser?.()?.residentNo;
    if (residentNo && [serverResidentNo, cloudProfile?.idCard?.residentNo].some(n => n && n !== residentNo)) return getProfile();
    if (isCurrentQueue(cloud) && serverSaveRevision && serverSaveRevision < saveRevision) return getProfile();
    cancelCloudTimer();
    if (!isCurrentQueue(cloud)) infiniteCoins = false;
    saveRevision = 0;
    profile = hydrateProfile(cloudProfile);
    const fromParam = typeof serverResidentNo === 'string' ? serverResidentNo.trim() : '';
    const fromAuth =
      typeof authClient?.getUser?.()?.residentNo === 'string'
        ? authClient.getUser().residentNo.trim()
        : '';
    const lockedResidentNo = fromParam || fromAuth;
    if (lockedResidentNo) {
      authoritativeResidentNo = lockedResidentNo;
      profile.idCard.residentNo = lockedResidentNo;
    } else {
      authoritativeResidentNo = '';
    }
    if (serverSaveRevision !== null && serverSaveRevision !== undefined && Number.isFinite(Number(serverSaveRevision)) && Number(serverSaveRevision) > 0) {
      setSaveRevision(Number(serverSaveRevision));
    } else {
      const authRev = Number(authClient?.getSaveRevision?.()) || 0;
      if (authRev > 0) saveRevision = Math.floor(authRev);
    }
    if (isInfiniteCoins()) {
      profile.coins = INFINITE_COINS_VALUE;
    }
    cloud = newCloudQueue();
    const uid = cloud.uid;
    if (cached?._pendingCloud && cached._pendingCloud.uid !== uid) {
      const owner = cached._pendingCloud.uid;
      if (owner && !safeReadStorage(pendingKey(owner))) safeWriteStorage(pendingKey(owner), cached);
      cached = null;
    }
    if (uid && !cached) cached = safeReadStorage(pendingKey(uid));
    const pending = cached?._pendingCloud;
    if (pending && pending.uid === authClient?.getUser?.()?.id && lockedResidentNo &&
        cached.idCard?.residentNo === lockedResidentNo && !isCloudSaveBlockedByUnlockAll()) {
      const receipt = authClient?.getSaveReceipt?.();
      const sameWrite = receipt?.revision === saveRevision && pending.writeId && receipt.writeId === pending.writeId &&
        receipt.writeRevision === pending.baseRevision + 1 && Number.isSafeInteger(receipt.writtenCoins);
      const onlyWallet = receipt?.revision === saveRevision && Number.isSafeInteger(receipt.walletFrom) &&
        pending.baseRevision >= receipt.walletFrom && pending.baseRevision < saveRevision;
      if (pending.baseRevision === saveRevision || sameWrite || onlyWallet) {
        const draft = hydrateProfile(cached);
        draft.coupons = profile.coupons;
        if (!draft.idCard.photoDataUrl) draft.idCard.photoDataUrl = profile.idCard.photoDataUrl;
        const alreadySaved = sameWrite ? receipt.writtenCoins : pending.syncedCoins;
        if ((onlyWallet || sameWrite) && Number.isSafeInteger(alreadySaved)) {
          draft.coins = Math.max(0, profile.coins + draft.coins - alreadySaved);
        }
        if (isInfiniteCoins()) draft.coins = INFINITE_COINS_VALUE;
        profile = draft;
        scheduleCloudSave({ immediate: true });
      }
    }
    cached = null;
    if (flushLocalStorage() && uid && lockedResidentNo) safeRemoveStorage(pendingKey(uid));
    notifyListeners('hydrateFromServer');
    return getProfile();
  }

  function clearForLogout({ preservePending = false } = {}) {
    const owner = authoritativeResidentNo;
    const draft = preservePending ? pendingDraft() : null;
    cached = null;
    cancelCloudTimer();
    if (localWriteTimer !== null) {
      clearTimeout(localWriteTimer);
      localWriteTimer = null;
    }
    localWriteDirty = false;
    infiniteCoins = false;
    authoritativeResidentNo = '';
    saveRevision = 0;
    profile = createDefaultProfile();
    cloud = newCloudQueue();
    const local = safeReadStorage(PROFILE_STORAGE_KEY);
    if (!local?.idCard?.residentNo || local.idCard.residentNo === owner) safeRemoveStorage(PROFILE_STORAGE_KEY);
    if (draft && !safeWriteStorage(pendingKey(draft._pendingCloud.uid), draft)) cached = draft;
    notifyListeners('logout');
    return getProfile();
  }

  function getProfile() {
    return cloneProfile();
  }

  // 轻量只读查询方法：避免业务层高频轮询触发全量 cloneProfile() 深拷贝
  function getOwnedVehicleIds() {
    return profile.unlockedVehicles.slice();
  }

  function getDisplayName() {
    return profile.name || '';
  }

  function getDistinctFishCount() {
    const cat = profile.fishing?.catalog;
    if (!cat || typeof cat !== 'object') return 0;
    let count = 0;
    for (const k in cat) {
      if (Number(cat[k]) > 0) count++;
    }
    return count;
  }

  function getRadarFoundCount() {
    return Array.isArray(profile.radarFound) ? profile.radarFound.length : 0;
  }

  function getStampedLandmarkCount() {
    return Array.isArray(profile.stampedLandmarks) ? profile.stampedLandmarks.length : 0;
  }

  function getCompletedSideQuestCount() {
    return Array.isArray(profile.completedSideQuests) ? profile.completedSideQuests.length : 0;
  }

  function getSpeedTrapCount() {
    return profile.speedTrapBests && typeof profile.speedTrapBests === 'object'
      ? Object.keys(profile.speedTrapBests).length
      : 0;
  }

  function isInitialized() {
    return Boolean(profile.initialized);
  }

  function getCoins() {
    return isInfiniteCoins() ? INFINITE_COINS_VALUE : profile.coins;
  }

  function addCoins(delta, reason = '') {
    if (isInfiniteCoins()) {
      profile.coins = INFINITE_COINS_VALUE;
      return INFINITE_COINS_VALUE;
    }
    const amt = Math.round(Number(delta) || 0);
    if (amt === 0) return profile.coins;
    profile.coins = Math.max(0, profile.coins + amt);
    persistAndNotify(reason ? `coins:${reason}` : 'coins:add');
    return profile.coins;
  }

  function spendCoins(amount, reason = '') {
    const cost = Math.round(Number(amount) || 0);
    if (cost < 0) return { ok: false, coins: getCoins(), error: '无效金额' };
    if (isInfiniteCoins()) {
      profile.coins = INFINITE_COINS_VALUE;
      return { ok: true, coins: getCoins() };
    }
    if (cost === 0) return { ok: true, coins: profile.coins };
    if (profile.coins < cost) {
      return { ok: false, coins: profile.coins, error: '柳州币余额不足' };
    }
    profile.coins -= cost;
    persistAndNotify(reason ? `spend:${reason}` : 'coins:spend');
    return { ok: true, coins: profile.coins };
  }

  function setIdentity({
    name,
    gender,
    avatarLook,
    photoDataUrl,
    residentNo,
    apartmentRoom,
    issuedAt,
    forceResidentNo = false,
  } = {}) {
    profile.initialized = true;
    if (typeof name === 'string') profile.name = name.trim();
    if (gender === 'male' || gender === 'female') profile.gender = gender;
    if (avatarLook && typeof avatarLook === 'object') {
      profile.avatarLook = { ...profile.avatarLook, ...avatarLook };
    }
    const serverResidentNo =
      authoritativeResidentNo ||
      (typeof authClient?.getUser?.()?.residentNo === 'string'
        ? authClient.getUser().residentNo.trim()
        : '');
    const incomingResidentNo = typeof residentNo === 'string' ? residentNo.trim() : '';
    let finalResidentNo = '';
    if (serverResidentNo && !forceResidentNo) {
      // 严格保留服务端递增签发的权威居民编号，绝不用随机数冲掉
      finalResidentNo = serverResidentNo;
    } else if (incomingResidentNo) {
      finalResidentNo = incomingResidentNo;
    } else if (profile.idCard.residentNo) {
      finalResidentNo = profile.idCard.residentNo;
    } else {
      finalResidentNo = generateResidentNo();
    }
    profile.idCard = {
      residentNo: finalResidentNo,
      apartmentRoom:
        typeof apartmentRoom === 'string' && apartmentRoom.trim()
          ? apartmentRoom.trim()
          : profile.idCard.apartmentRoom || '柳江湾景公寓 1802 室',
      issuedAt: Number.isFinite(Number(issuedAt)) && Number(issuedAt) > 0
        ? Number(issuedAt)
        : Date.now(),
      photoDataUrl: typeof photoDataUrl === 'string' ? photoDataUrl : profile.idCard.photoDataUrl || '',
    };
    persistAndNotify('identity', { immediateCloud: true });
    return getProfile();
  }

  function recordFirstApartmentExit() {
    if (!profile.initialized || profile.hasExitedApartment) return false;
    profile.hasExitedApartment = true;
    persistAndNotify('firstApartmentExit', { immediateCloud: true });
    return true;
  }

  function updateAvatarLook(look) {
    if (!look || typeof look !== 'object') return getProfile();
    profile.avatarLook = { ...profile.avatarLook, ...look };
    persistAndNotify('avatarLook');
    return getProfile();
  }

  function setDisplayName(name, { cloudSync = false } = {}) {
    const clean = typeof name === 'string' ? name.trim().slice(0, 16) : '';
    if (!clean) return getProfile();
    profile.name = clean;
    persistAndNotify('identity', { cloudSync: Boolean(cloudSync), immediateCloud: Boolean(cloudSync) });
    return getProfile();
  }

  function getRentalRemainingMs(id) {
    const rec = profile.rentals[id];
    if (!rec || !Number.isFinite(rec.expiresAt)) return 0;
    return Math.max(0, rec.expiresAt - Date.now());
  }

  function isRentalActive(id) {
    return getRentalRemainingMs(id) > 0;
  }

  function isVehicleUnlocked(id) {
    if (!id || REMOVED_VEHICLE_SET.has(id)) return false;
    if (isUnlockAll) return true;
    if (profile.unlockedVehicles.includes(id)) return true;
    return isRentalActive(id);
  }

  function getVehicleAccess(id) {
    if (!id || REMOVED_VEHICLE_SET.has(id)) {
      return {
        available: false,
        owned: false,
        rented: false,
        rentalExpiresAt: 0,
        rentalRemainingMs: 0,
        rentalPlan: null,
        price: 0,
        rentalOnly: false,
      };
    }
    const def = getVehicleDef(id);
    const owned = profile.unlockedVehicles.includes(id);
    const rec = profile.rentals[id] || null;
    const remainingMs = getRentalRemainingMs(id);
    const rented = remainingMs > 0;
    const price = Number.isFinite(Number(def?.price)) ? Number(def.price) : 0;
    const rentalOnly = Boolean(def?.rentalOnly);
    const available = isUnlockAll || owned || rented;
    return {
      available,
      owned,
      rented,
      rentalExpiresAt: rented && rec ? rec.expiresAt : 0,
      rentalRemainingMs: remainingMs,
      rentalPlan: rented && rec ? rec.planId : null,
      price,
      rentalOnly,
    };
  }

  function buyVehicle(id) {
    if (!id || REMOVED_VEHICLE_SET.has(id)) {
      return { ok: false, error: '该载具已下架', coins: getCoins() };
    }
    const def = getVehicleDef(id);
    if (!def) return { ok: false, error: '未找到载具', coins: getCoins() };
    if (def.rentalOnly) return { ok: false, error: '该载具仅支持租赁', coins: getCoins() };
    if (profile.unlockedVehicles.includes(id)) {
      return { ok: true, alreadyOwned: true, coins: getCoins() };
    }
    const price = Number.isFinite(Number(def.price)) ? Math.max(0, Math.round(Number(def.price))) : 0;
    if (isInfiniteCoins()) {
      profile.coins = INFINITE_COINS_VALUE;
    } else if (!isUnlockAll && price > 0) {
      if (profile.coins < price) {
        return { ok: false, error: `柳州币不足（需要 ¥${price}）`, coins: profile.coins };
      }
      profile.coins -= price;
    }
    profile.unlockedVehicles.push(id);
    persistAndNotify(`buy:${id}`, { immediateCloud: true });
    return { ok: true, vehicleId: id, coins: getCoins() };
  }

  function pruneExpiredRentals() {
    const now = Date.now();
    const expired = [];
    for (const [vid, rec] of Object.entries(profile.rentals)) {
      if (!rec || !Number.isFinite(rec.expiresAt) || rec.expiresAt <= now) {
        expired.push(vid);
        delete profile.rentals[vid];
      }
    }
    if (expired.length > 0) {
      persistAndNotify(`rentalExpired:${expired.join(',')}`);
    }
    return expired;
  }

  function getSchoolChalk(schoolId) {
    const id = typeof schoolId === 'string' ? schoolId.trim() : '';
    if (!id) return null;
    const rec = profile.schoolChalkMessages?.[id];
    return rec ? { ...rec } : null;
  }

  function setSchoolChalk(schoolId, { text = '', color = '#f7f9f2' } = {}) {
    const id = typeof schoolId === 'string' ? schoolId.trim() : '';
    if (!id) return null;
    if (!profile.schoolChalkMessages || typeof profile.schoolChalkMessages !== 'object') {
      profile.schoolChalkMessages = {};
    }
    const cleanText = String(text || '').trim().slice(0, 80);
    if (!cleanText) {
      delete profile.schoolChalkMessages[id];
      persistAndNotify(`schoolChalk:clear:${id}`);
      return null;
    }
    const entry = {
      text: cleanText,
      color: typeof color === 'string' && color.trim() ? color.trim() : '#f7f9f2',
      updatedAt: Date.now(),
    };
    profile.schoolChalkMessages[id] = entry;
    persistAndNotify(`schoolChalk:${id}`);
    return { ...entry };
  }

  function isSchoolVisited(schoolId) {
    const id = typeof schoolId === 'string' ? schoolId.trim() : '';
    if (!id) return false;
    return Array.isArray(profile.visitedSchools) && profile.visitedSchools.includes(id);
  }

  function getVisitedSchools() {
    return Array.isArray(profile.visitedSchools) ? [...profile.visitedSchools] : [];
  }

  function visitSchool(schoolId, rewardCoins = 20) {
    const id = typeof schoolId === 'string' ? schoolId.trim() : '';
    if (!id) return { ok: false, alreadyVisited: false, reward: 0, totalVisited: getVisitedSchools().length };
    if (!Array.isArray(profile.visitedSchools)) profile.visitedSchools = [];
    if (profile.visitedSchools.includes(id)) {
      return {
        ok: true,
        schoolId: id,
        alreadyVisited: true,
        reward: 0,
        totalVisited: profile.visitedSchools.length,
        coins: getCoins(),
      };
    }
    profile.visitedSchools.push(id);
    const reward = Math.max(0, Math.round(Number(rewardCoins) || 0));
    if (!isInfiniteCoins() && reward > 0) {
      profile.coins = Math.max(0, profile.coins + reward);
    }
    persistAndNotify(`visitSchool:${id}`);
    return {
      ok: true,
      schoolId: id,
      alreadyVisited: false,
      reward,
      totalVisited: profile.visitedSchools.length,
      coins: getCoins(),
    };
  }

  function applyLevelMilestonesInternal(prevLevel, nextLevel) {
    if (!profile.levelMilestones || typeof profile.levelMilestones !== 'object') {
      profile.levelMilestones = createDefaultLevelMilestones();
    }
    const unlocked = [];
    if (nextLevel <= prevLevel) return unlocked;
    const claimedSet = new Set(Array.isArray(profile.levelMilestones.claimedLevels) ? profile.levelMilestones.claimedLevels : []);
    const titleSet = new Set(Array.isArray(profile.levelMilestones.unlockedTitles) ? profile.levelMilestones.unlockedTitles : ['柳州新市民']);
    for (const def of LEVEL_MILESTONES) {
      if (def.level > nextLevel) break;
      if (claimedSet.has(def.level)) continue;
      claimedSet.add(def.level);
      if (def.title) titleSet.add(def.title);
      if (!isInfiniteCoins() && def.rewardCoins > 0) {
        profile.coins = Math.max(0, profile.coins + def.rewardCoins);
      }
      if (profile.life && (!profile.life.title || profile.life.title === '柳州新市民')) {
        profile.life.title = def.title;
      }
      unlocked.push({ ...def });
    }
    if (unlocked.length > 0) {
      profile.levelMilestones.claimedLevels = Array.from(claimedSet).sort((a, b) => a - b);
      profile.levelMilestones.unlockedTitles = Array.from(titleSet);
    }
    return unlocked;
  }

  function emitLevelMilestones(prevLevel, nextLevel, milestonesUnlocked) {
    if (!Array.isArray(milestonesUnlocked) || milestonesUnlocked.length === 0 || levelMilestoneListeners.size === 0) return;
    const unlockedTitles = personalTitles(hydrateLevelMilestones(profile.levelMilestones));
    const coins = getCoins();
    for (const milestone of milestonesUnlocked) {
      const payload = {
        level: nextLevel,
        prevLevel,
        milestone: { ...milestone },
        coins,
        unlockedTitles,
      };
      for (const cb of levelMilestoneListeners) {
        try {
          cb(payload);
        } catch (err) {
          console.warn('[PlayerProgressStore] level milestone listener error:', err);
        }
      }
    }
  }

  function addXp(amount, reason = '') {
    const rawGain = Math.max(0, Math.round(Number(amount) || 0));
    const gain = rawGain > 0 ? Math.max(1, Math.round(rawGain * liveEconomyConfig.globalXpMult)) : 0;
    const prevXp = Math.max(0, Math.floor(Number(profile.xp) || 0));
    const prevLevel = Math.max(1, Math.floor(Number(profile.level) || 1));
    if (gain <= 0) {
      return { xp: prevXp, level: prevLevel, prevLevel, leveledUp: false, milestonesUnlocked: [] };
    }
    profile.xp = prevXp + gain;
    profile.level = 1 + Math.floor(profile.xp / 200);
    const leveledUp = profile.level > prevLevel;
    const milestonesUnlocked = leveledUp ? applyLevelMilestonesInternal(prevLevel, profile.level) : [];
    const tag = reason ? `:${String(reason).slice(0, 24)}` : '';
    persistAndNotify(leveledUp ? `xp:levelup:${profile.level}${tag}` : `xp:add${tag}`, {
      immediateCloud: milestonesUnlocked.length > 0,
    });
    if (milestonesUnlocked.length > 0) {
      emitLevelMilestones(prevLevel, profile.level, milestonesUnlocked);
    }
    return { xp: profile.xp, level: profile.level, prevLevel, leveledUp, milestonesUnlocked };
  }

  function getEarningsMultiplier(category = '') {
    const lvl = Math.max(1, Math.floor(Number(profile.level) || 1));
    const base = 1 + Math.min(0.45, Math.max(0, (lvl - 1) * 0.03));
    const globalMult = liveEconomyConfig.globalCoinMult;
    const catKey = typeof category === 'string' ? category.trim() : '';
    const catMult = catKey && Object.hasOwn(liveEconomyConfig.byCategory, catKey)
      ? liveEconomyConfig.byCategory[catKey]
      : 1;
    return Number((base * globalMult * catMult).toFixed(2));
  }

  function getCoupons() {
    // 登录事件先于新存档水合到达，切换间隙不允许读取旧用户的券。
    if (!isCurrentQueue(cloud) || (authClient?.getUser?.()?.residentNo && !authoritativeResidentNo)) return [];
    if (!Array.isArray(profile.coupons)) {
      profile.coupons = [];
    }
    return profile.coupons.map((c) => (c && typeof c === 'object' ? { ...c } : c));
  }

  function setCoupons(list, { cloudSync = false, saveRevision: nextRev = null } = {}) {
    profile.coupons = sanitizeCouponList(list);
    if (nextRev !== null && nextRev !== undefined && Number.isFinite(Number(nextRev)) && Number(nextRev) > 0) {
      setSaveRevision(Number(nextRev));
    }
    persistAndNotify('coupons:set', { cloudSync: Boolean(cloudSync) });
    return getCoupons();
  }

  function addCoupon(couponObj, { cloudSync = false, saveRevision: nextRev = null } = {}) {
    const clean = cloneCouponEntry(couponObj);
    if (!clean) return getCoupons();
    if (!Array.isArray(profile.coupons)) {
      profile.coupons = [];
    }
    const incomingCode = typeof clean === 'object' ? (clean.code || clean.claimId || '') : clean;
    const idx = incomingCode
      ? profile.coupons.findIndex((c) => {
          const curCode = c && typeof c === 'object' ? (c.code || c.claimId || '') : c;
          return curCode && curCode === incomingCode;
        })
      : -1;
    if (idx >= 0) {
      profile.coupons[idx] = typeof clean === 'object' && profile.coupons[idx] && typeof profile.coupons[idx] === 'object'
        ? { ...profile.coupons[idx], ...clean }
        : clean;
    } else {
      profile.coupons.unshift(clean);
    }
    if (nextRev !== null && nextRev !== undefined && Number.isFinite(Number(nextRev)) && Number(nextRev) > 0) {
      setSaveRevision(Number(nextRev));
    }
    persistAndNotify('coupons:add', { cloudSync: Boolean(cloudSync) });
    return getCoupons();
  }

  function getNetWorthSummary() {
    const breakdown = computeNetWorthBreakdown(profile, {
      overrideCoins: getCoins(),
      removedVehicleSet: REMOVED_VEHICLE_SET,
      resolveVehiclePrice: (vid) => {
        const def = getVehicleDef(vid);
        const price = Number(def?.price);
        return Number.isFinite(price) && price > 0 ? Math.round(price) : 0;
      },
    });
    const { shopEquityValue: _deprecatedShopEquity, ...cleanBreakdown } = breakdown;
    const level = Math.max(1, Math.floor(Number(profile.level) || 1));
    const xp = Math.max(0, Math.floor(Number(profile.xp) || 0));
    const earningsMult = getEarningsMultiplier();

    return {
      ...cleanBreakdown,
      level,
      xp,
      earningsMult,
    };
  }

  function getInventoryCount(itemId) {
    const id = typeof itemId === 'string' ? itemId.trim() : '';
    if (!id) return 0;
    return Math.max(0, Math.floor(Number(profile.inventory?.[id]) || 0));
  }

  function buyItem(itemId, price = 0, qty = 1) {
    const id = typeof itemId === 'string' ? itemId.trim() : '';
    const count = Math.max(1, Math.floor(Number(qty) || 1));
    if (!id) {
      return { ok: false, error: '无效商品编号', count: 0, coins: getCoins() };
    }
    const unitPrice = Math.max(0, Math.round(Number(price) || 0));
    const totalCost = unitPrice * count;
    if (!isInfiniteCoins() && totalCost > 0) {
      if (profile.coins < totalCost) {
        return {
          ok: false,
          error: `柳州币不足（需要 ¥${totalCost}）`,
          count: getInventoryCount(id),
          coins: getCoins(),
        };
      }
      profile.coins -= totalCost;
    }
    profile.inventory[id] = getInventoryCount(id) + count;
    persistAndNotify(`buyItem:${id}`, { immediateCloud: true });
    return {
      ok: true,
      itemId: id,
      count: profile.inventory[id],
      coins: getCoins(),
    };
  }

  function consumeItem(itemId, qty = 1, opts = {}) {
    const id = typeof itemId === 'string' ? itemId.trim() : '';
    if (!id) return { ok: false, count: 0, error: '无效道具编号' };
    const cur = getInventoryCount(id);
    const isNonConsumable =
      opts?.consumable === false ||
      qty === 0 ||
      NON_CONSUMABLE_PREFIXES.some((p) => id.startsWith(p));
    if (isNonConsumable) {
      return { ok: cur > 0, count: cur, consumed: false };
    }
    const take = Math.max(1, Math.floor(Number(qty) || 1));
    if (cur < take) {
      return { ok: false, count: cur, error: '道具数量不足' };
    }
    const next = cur - take;
    if (next <= 0) delete profile.inventory[id];
    else profile.inventory[id] = next;
    persistAndNotify(`consumeItem:${id}`);
    return { ok: true, count: next, consumed: true };
  }

  function getNinebotMods() {
    if (!profile.ninebotMods || typeof profile.ninebotMods !== 'object') {
      profile.ninebotMods = createDefaultNinebotMods();
    }
    return hydrateNinebotMods(profile.ninebotMods);
  }

  function hasNinebotMod(modKey) {
    const key = typeof modKey === 'string' ? modKey.trim() : '';
    if (!key) return false;
    if (isUnlockAll) return true;
    if (key === 'paint:cloud_white' || key === 'underglow:none') return true;
    const owned = profile.ninebotMods?.owned;
    if (!Array.isArray(owned)) return false;
    if (owned.includes(key)) return true;
    if (NINEBOT_PART_SLOTS.has(key) && owned.includes(`part:${key}`)) return true;
    if (key.startsWith('part:') && owned.includes(key.slice(5))) return true;
    return false;
  }

  function buyOrToggleNinebotMod(slot, value, price = 0, { free = false } = {}) {
    if (!profile.ninebotMods || typeof profile.ninebotMods !== 'object') {
      profile.ninebotMods = createDefaultNinebotMods();
    }
    if (!Array.isArray(profile.ninebotMods.owned)) {
      profile.ninebotMods.owned = [...DEFAULT_NINEBOT_OWNED];
    }

    const rawSlot = typeof slot === 'string' ? slot.trim() : '';
    let partSlot = '';
    let modKey = '';
    let normalizedVal = value;

    if (rawSlot === 'paint' || rawSlot === 'underglow') {
      const val = typeof value === 'string' ? value.trim() : '';
      if (!val) {
        return { ok: false, error: '无效改装项', coins: getCoins(), mods: getNinebotMods() };
      }
      normalizedVal = val;
      modKey = `${rawSlot}:${val}`;
    } else if (NINEBOT_PART_SLOTS.has(rawSlot)) {
      partSlot = rawSlot;
      modKey = `part:${partSlot}`;
    } else if ((rawSlot === 'parts' || rawSlot === 'part') && typeof value === 'string' && NINEBOT_PART_SLOTS.has(value.trim())) {
      partSlot = value.trim();
      modKey = `part:${partSlot}`;
      normalizedVal = undefined;
    } else {
      return { ok: false, error: '不支持的改装槽位', coins: getCoins(), mods: getNinebotMods() };
    }

    const cost = Math.max(0, Math.round(Number(price) || 0));
    const alreadyOwned = hasNinebotMod(modKey);
    const shouldCharge = !alreadyOwned && !free && !isUnlockAll && cost > 0;

    if (shouldCharge) {
      if (isInfiniteCoins()) {
        profile.coins = INFINITE_COINS_VALUE;
      } else {
        if (profile.coins < cost) {
          return {
            ok: false,
            error: `柳州币不足（需要 ¥${cost}）`,
            coins: profile.coins,
            mods: getNinebotMods(),
          };
        }
        profile.coins -= cost;
      }
    }

    if (!profile.ninebotMods.owned.includes(modKey)) {
      profile.ninebotMods.owned.push(modKey);
    }

    if (rawSlot === 'paint') {
      profile.ninebotMods.paint = normalizedVal;
    } else if (rawSlot === 'underglow') {
      profile.ninebotMods.underglow = normalizedVal;
    } else if (partSlot) {
      if (!alreadyOwned) {
        profile.ninebotMods[partSlot] = typeof normalizedVal === 'boolean' ? normalizedVal : true;
      } else {
        profile.ninebotMods[partSlot] =
          typeof normalizedVal === 'boolean' ? normalizedVal : !profile.ninebotMods[partSlot];
      }
    }

    persistAndNotify('ninebotMods', { immediateCloud: !alreadyOwned });
    return {
      ok: true,
      purchased: !alreadyOwned,
      slot: partSlot || rawSlot,
      value: partSlot ? profile.ninebotMods[partSlot] : normalizedVal,
      modKey,
      mods: getNinebotMods(),
      coins: getCoins(),
    };
  }

  function saveFishingPractice(practice) {
    if (authClient?.isLoggedIn?.() && !isCloudSaveBlockedByUnlockAll()) return;
    profile.fishing.practice = structuredClone(practice);
    persistAndNotify('fishing:practice', { cloudSync: false, flush: true });
  }

  function getFishingState() {
    if (!profile.fishing || typeof profile.fishing !== 'object') {
      profile.fishing = hydrateFishing(null);
    }
    return hydrateFishing(profile.fishing);
  }

  function recordFishingCatch({
    id,
    name = '',
    rarity = '',
    weightKg = 0,
  } = {}) {
    if (!profile.fishing || typeof profile.fishing !== 'object') {
      profile.fishing = hydrateFishing(null);
    }
    if (!profile.fishing.catalog || typeof profile.fishing.catalog !== 'object') {
      profile.fishing.catalog = {};
    }
    if (!profile.fishing.bestWeightById || typeof profile.fishing.bestWeightById !== 'object') {
      profile.fishing.bestWeightById = {};
    }
    const itemId = typeof id === 'string' ? id.trim() : '';
    if (!itemId) {
      return {
        ok: false,
        error: '无效鱼类编号',
        isNewEntry: false,
        isRecordWeight: false,
        totalCaught: Math.max(0, Math.floor(Number(profile.fishing.totalCaught) || 0)),
        coins: getCoins(),
        fishing: getFishingState(),
      };
    }

    const prevCount = Math.max(0, Math.floor(Number(profile.fishing.catalog[itemId]) || 0));
    const isNewEntry = prevCount === 0;
    profile.fishing.totalCaught = Math.max(0, Math.floor(Number(profile.fishing.totalCaught) || 0)) + 1;
    profile.fishing.catalog[itemId] = prevCount + 1;

    const weight = Number.isFinite(Number(weightKg)) ? Math.max(0, Math.round(Number(weightKg) * 100) / 100) : 0;
    const prevBest = Number.isFinite(Number(profile.fishing.bestWeightById[itemId]))
      ? Number(profile.fishing.bestWeightById[itemId])
      : 0;
    const isRecordWeight = weight > 0 && weight > prevBest;
    if (isRecordWeight) {
      profile.fishing.bestWeightById[itemId] = weight;
    }

    persistAndNotify('fishing');
    return {
      ok: true,
      id: itemId,
      name: typeof name === 'string' ? name : '',
      rarity: typeof rarity === 'string' ? rarity : '',
      isNewEntry,
      isRecordWeight,
      totalCaught: profile.fishing.totalCaught,
      coins: getCoins(),
      fishing: getFishingState(),
    };
  }

  function buyPracticeTackle(sku, stock) {
    if (authClient?.isLoggedIn?.() && !(isUnlockAll && !isInfiniteCoins())) {
      return { ok: false, error: '请通过钓场柜台购买' };
    }
    const result = buyFishingItem(profile, sku, Date.now(), isUnlockAll || isInfiniteCoins(), stock);
    if (result.ok) persistAndNotify('fishing:practiceBuy', { cloudSync: false, flush: true });
    return result;
  }

  function getFishingPass() {
    if (!profile.fishing || typeof profile.fishing !== 'object') {
      profile.fishing = hydrateFishing(null);
    }
    const clean = hydrateFishingPass(profile.fishing.pass);
    profile.fishing.pass = clean;
    const now = Date.now();
    const vipActive = Boolean(clean.vipUnlimited && (!clean.expiresAt || clean.expiresAt > now));
    const remainingMs = vipActive && clean.expiresAt > now ? clean.expiresAt - now : 0;
    return {
      ...clean,
      vipUnlimited: vipActive,
      active: vipActive || clean.remainingCasts > 0,
      remainingMs,
    };
  }

  function consumeFishingCast() {
    const cur = getFishingPass();
    if (cur.vipUnlimited) {
      return { ok: true, consumed: false, pass: cur };
    }
    if (cur.remainingCasts <= 0) {
      return { ok: false, consumed: false, pass: cur };
    }
    profile.fishing.pass = {
      ...cur,
      remainingCasts: Math.max(0, cur.remainingCasts - 1),
    };
    persistAndNotify('fishing:pass');
    return { ok: true, consumed: true, pass: getFishingPass() };
  }

  function getDay1State() {
    if (!profile.day1 || typeof profile.day1 !== 'object') {
      profile.day1 = hydrateDay1(null);
    }
    return hydrateDay1(profile.day1);
  }

  function setDay1State(patch = {}) {
    if (!profile.day1 || typeof profile.day1 !== 'object') {
      profile.day1 = hydrateDay1(null);
    }
    if (!patch || typeof patch !== 'object') {
      return getDay1State();
    }
    if (patch.step !== undefined && Number.isFinite(Number(patch.step))) {
      profile.day1.step = Math.max(0, Math.floor(Number(patch.step)));
    }
    if (patch.completed !== undefined) {
      profile.day1.completed = Boolean(patch.completed);
    }
    if (patch.dismissed !== undefined) {
      const nextDismissed = Boolean(patch.dismissed);
      profile.day1.dismissed = nextDismissed;
      if (!profile.firstOuting || typeof profile.firstOuting !== 'object') {
        profile.firstOuting = createDefaultFirstOuting();
      }
      profile.firstOuting.dismissed = nextDismissed;
    }
    if (patch.startedAt !== undefined && Number.isFinite(Number(patch.startedAt))) {
      profile.day1.startedAt = Math.max(0, Number(patch.startedAt));
    }
    if (patch.subFlags && typeof patch.subFlags === 'object' && !Array.isArray(patch.subFlags)) {
      profile.day1.subFlags = {
        ...(profile.day1.subFlags && typeof profile.day1.subFlags === 'object' ? profile.day1.subFlags : {}),
        ...patch.subFlags,
      };
    }
    persistAndNotify('day1');
    return getDay1State();
  }

  function getSpeedTrapBests() {
    if (!profile.speedTrapBests || typeof profile.speedTrapBests !== 'object') {
      profile.speedTrapBests = {};
    }
    return hydrateSpeedTrapBests(profile.speedTrapBests);
  }

  function recordSpeedTrap(trapId, speedKmh = 0, stars = 0, rewardCoins = 0) {
    const id = typeof trapId === 'string' ? trapId.trim() : '';
    if (!id) {
      return {
        ok: false,
        error: '无效测速点编号',
        isNewBest: false,
        best: null,
        coins: getCoins(),
      };
    }
    if (!profile.speedTrapBests || typeof profile.speedTrapBests !== 'object') {
      profile.speedTrapBests = {};
    }
    const speed = Math.max(0, Math.round((Number(speedKmh) || 0) * 10) / 10);
    const starCount = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
    const prev = profile.speedTrapBests[id];
    const prevSpeed = Number.isFinite(Number(prev?.speedKmh)) ? Number(prev.speedKmh) : 0;
    const prevStars = Number.isFinite(Number(prev?.stars)) ? Math.max(0, Math.min(3, Math.floor(Number(prev.stars)))) : 0;
    const prevCount = Number.isFinite(Number(prev?.count)) ? Math.max(0, Math.floor(Number(prev.count))) : 0;
    const isNewBest = speed > prevSpeed;
    const best = {
      speedKmh: isNewBest ? speed : prevSpeed,
      stars: Math.max(prevStars, starCount),
      count: prevCount + 1,
    };
    profile.speedTrapBests[id] = best;

    const reward = Math.max(0, Math.round(Number(rewardCoins) || 0));
    if (!isInfiniteCoins() && reward > 0) {
      profile.coins = Math.max(0, profile.coins + reward);
    }

    persistAndNotify(`speedTrap:${id}`);
    return {
      ok: true,
      trapId: id,
      isNewBest,
      best: { ...best },
      reward,
      coins: getCoins(),
    };
  }

  // 双筐机个人纪录随角色保存。旧设备只读取明确属于本账号的分数，线上榜单独立核算。
  function getBasketballBest() {
    const uid = authClient?.getUser?.()?.id;
    try {
      const old = Number(globalThis.localStorage?.getItem('lz_sg_hoop_pb_v1' + (uid ? '_' + uid : '')));
      if (Number.isSafeInteger(old) && old > profile.basketballBest) return old;
    } catch {}
    return profile.basketballBest;
  }

  function recordBasketballBest(score) {
    if (Number.isSafeInteger(score) && score > profile.basketballBest) {
      profile.basketballBest = score;
      persistAndNotify('basketball');
    }
  }

  function getRingTossState() {
    if (!profile.ringToss || typeof profile.ringToss !== 'object') {
      profile.ringToss = hydrateRingToss(null);
    }
    return hydrateRingToss(profile.ringToss);
  }

  function recordRingTossPlay({ wonPrizes = [], rewardCoins = 0, score = 0, streak = 0, hits = 0 } = {}) {
    if (!profile.ringToss || typeof profile.ringToss !== 'object') {
      profile.ringToss = hydrateRingToss(null);
    }
    const incoming = Array.isArray(wonPrizes)
      ? wonPrizes
          .map((p) => (typeof p === 'string' ? p.trim() : p && typeof p.id === 'string' ? p.id.trim() : ''))
          .filter(Boolean)
      : [];
    profile.ringToss.plays = Math.max(0, Math.floor(Number(profile.ringToss.plays) || 0)) + 1;
    if (incoming.length > 0) {
      profile.ringToss.wins = Math.max(0, Math.floor(Number(profile.ringToss.wins) || 0)) + 1;
    }
    const prizeSet = new Set(Array.isArray(profile.ringToss.prizes) ? profile.ringToss.prizes : []);
    for (const pid of incoming) prizeSet.add(pid);
    profile.ringToss.prizes = Array.from(prizeSet);

    const safeScore = Math.max(0, Math.floor(Number(score) || 0));
    const safeStreak = Math.max(0, Math.floor(Number(streak) || 0));
    const safeHits = Math.max(0, Math.floor(Number(hits) || incoming.length || 0));
    const prevBestScore = Math.max(0, Math.floor(Number(profile.ringToss.bestScore) || 0));
    const prevBestStreak = Math.max(0, Math.floor(Number(profile.ringToss.bestStreak) || 0));
    const isNewBestScore = safeScore > prevBestScore;
    if (isNewBestScore) profile.ringToss.bestScore = safeScore;
    if (safeStreak > prevBestStreak) profile.ringToss.bestStreak = safeStreak;
    profile.ringToss.totalHits = Math.max(0, Math.floor(Number(profile.ringToss.totalHits) || 0)) + safeHits;

    const reward = Math.max(0, Math.round(Number(rewardCoins) || 0));
    if (!isInfiniteCoins() && reward > 0) {
      profile.coins = Math.max(0, profile.coins + reward);
    }

    persistAndNotify('ringToss');
    return {
      ok: true,
      isNewBestScore,
      ringToss: getRingTossState(),
      stats: getRingTossStats(),
      reward,
      coins: getCoins(),
    };
  }

  function getRingTossStats() {
    const st = getRingTossState();
    return {
      ...st,
      collectionCount: Array.isArray(st.prizes) ? st.prizes.length : 0,
    };
  }

  function recordRingTossResult(opts = {}) {
    return recordRingTossPlay(opts);
  }

  function hasTutorialSeen(id) {
    const key = typeof id === 'string' ? id.trim() : '';
    if (!key) return false;
    return Boolean(profile.tutorialsSeen?.[key]);
  }

  function markTutorialSeen(id) {
    const key = typeof id === 'string' ? id.trim() : '';
    if (!key) return false;
    if (!profile.tutorialsSeen || typeof profile.tutorialsSeen !== 'object') {
      profile.tutorialsSeen = {};
    }
    if (profile.tutorialsSeen[key]) return false;
    profile.tutorialsSeen[key] = true;
    persistAndNotify(`tutorial:${key}`);
    return true;
  }

  function getAquariumCapacity() {
    return getAquariumMaxSlots(profile.properties?.aquariumTier || 'tank_8');
  }

  function getAquariumFish() {
    return profile.aquariumFish.map(f => ({ ...f }));
  }

  function getFishCreel() {
    return profile.fishCreel.map(f => ({ ...f }));
  }

  function addAquariumFish(fish) {
    const result = retainFish(profile, fish);
    if (result.ok) persistAndNotify('aquariumFish', { immediateCloud: true });
    return result;
  }

  function moveAquariumFish(catchId, destination, swapId) {
    const result = moveSpecimen(profile, catchId, destination, swapId);
    if (result.ok) persistAndNotify('aquariumFish', { immediateCloud: true });
    return result;
  }

  function getLifeState() {
    if (!profile.life || typeof profile.life !== 'object') {
      profile.life = createDefaultLifeState();
    }
    return hydrateLife(profile.life);
  }

  function isMilestone1000Claimed() {
    if (!profile.life || typeof profile.life !== 'object') return false;
    return Boolean(profile.life.milestone1000Claimed);
  }

  function claimMilestone1000Gift() {
    if (!profile.life || typeof profile.life !== 'object') {
      profile.life = createDefaultLifeState();
    }
    if (profile.life.milestone1000Claimed) {
      return { ok: true, alreadyClaimed: true, title: profile.life.title };
    }
    profile.life.milestone1000Claimed = true;
    profile.life.title = '龙城千人见证官';
    if (!profile.inventory || typeof profile.inventory !== 'object') {
      profile.inventory = {};
    }
    profile.inventory.decor_firework_globe = Math.max(1, Number(profile.inventory.decor_firework_globe) || 0);
    profile.inventory.firework = (Number(profile.inventory.firework) || 0) + 3;
    profile.inventory.sparkler = (Number(profile.inventory.sparkler) || 0) + 2;
    profile.inventory.sky_lantern = (Number(profile.inventory.sky_lantern) || 0) + 2;
    if (!isInfiniteCoins()) {
      profile.coins = Math.max(0, (Number(profile.coins) || 0) + 1000);
    }
    persistAndNotify('milestone1000Gift');
    return {
      ok: true,
      alreadyClaimed: false,
      rewards: {
        coins: 1000,
        title: '龙城千人见证官',
        decor: 'decor_firework_globe',
        items: { firework: 3, sparkler: 2, sky_lantern: 2 },
      },
    };
  }

  function getFirstOuting() {
    if (!profile.firstOuting || typeof profile.firstOuting !== 'object') {
      profile.firstOuting = createDefaultFirstOuting();
    }
    return hydrateFirstOuting(profile.firstOuting);
  }

  function markFirstOuting(key, rewardCoins = 0) {
    const cleanKey = typeof key === 'string' ? key.trim() : '';
    if (!FIRST_OUTING_KEYS.includes(cleanKey)) {
      return {
        ok: false,
        alreadyDone: false,
        reward: 0,
        allCompleted: false,
        firstOuting: getFirstOuting(),
        coins: getCoins(),
      };
    }
    if (!profile.firstOuting || typeof profile.firstOuting !== 'object') {
      profile.firstOuting = createDefaultFirstOuting();
    }
    const alreadyDone = Boolean(profile.firstOuting[cleanKey]);
    if (alreadyDone) {
      const snap = getFirstOuting();
      const allCompleted = FIRST_OUTING_GOAL_KEYS.every((k) => Boolean(snap[k]));
      return {
        ok: true,
        key: cleanKey,
        alreadyDone: true,
        reward: 0,
        allCompleted,
        firstOuting: snap,
        coins: getCoins(),
      };
    }
    profile.firstOuting[cleanKey] = true;
    const reward = cleanKey === 'dismissed' ? 0 : Math.max(0, Math.round(Number(rewardCoins) || 0));
    if (!isInfiniteCoins() && reward > 0) {
      profile.coins = Math.max(0, profile.coins + reward);
    }
    const snap = getFirstOuting();
    const allCompleted = FIRST_OUTING_GOAL_KEYS.every((k) => Boolean(snap[k]));
    persistAndNotify(`firstOuting:${cleanKey}`);
    return {
      ok: true,
      key: cleanKey,
      alreadyDone: false,
      reward,
      allCompleted,
      firstOuting: snap,
      coins: getCoins(),
    };
  }

  function setFirstOutingDismissed(dismissed) {
    const next = Boolean(dismissed);
    if (!profile.firstOuting || typeof profile.firstOuting !== 'object') {
      profile.firstOuting = createDefaultFirstOuting();
    }
    if (!profile.day1 || typeof profile.day1 !== 'object') {
      profile.day1 = hydrateDay1(null);
    }
    profile.firstOuting.dismissed = next;
    profile.day1.dismissed = next;
    persistAndNotify('firstOuting:dismissed');
    return getFirstOuting();
  }

  // =========================================================================
  // Phase 1–4 消费生态 2.0 统一读写、购置与装配 API
  // =========================================================================

  function chargeCoinsInternal(cost) {
    const amt = Math.max(0, Math.round(Number(cost) || 0));
    if (amt <= 0) return { ok: true };
    if (isInfiniteCoins()) {
      profile.coins = INFINITE_COINS_VALUE;
      return { ok: true };
    }
    if (isUnlockAll) return { ok: true };
    if (profile.coins < amt) {
      return { ok: false, error: `柳州币不足（需要 ¥${amt.toLocaleString('zh-CN')}）` };
    }
    profile.coins -= amt;
    return { ok: true };
  }

  // 云端账本随 WS 会话读取。只有本机匿名试玩在既有本地档案中缓存往来记录。
  function applyTradeResult({ uid, book, event, receipt, balance, grant }) {
    if ((authClient?.getUser?.()?.id || '') !== uid) return false;
    if (uid) {
      if (!isCurrentQueue(cloud)) return false;
      if (balance) applyServerCoinSync(balance.coins, balance.revision, 'server:trades');
    } else {
      profile.tradePreview = readPreview(book, event);
      const credit = receipt?.coins || grant || 0;
      if (credit && !isInfiniteCoins()) profile.coins += credit;
    }
    // 各行计数由百业账本持有。旧档 ordersCompleted 还用于住宅水上赛奖杯兼容。
    if (receipt && receipt.role !== 'stall') addXp(5 + receipt.stars, 'trades');
    else if (!uid) persistAndNotify('trades:preview', { cloudSync: false });
    return true;
  }

  function applyFishingReceipt(res) {
    if (!isCurrentQueue(cloud) || !(res?.collection || (res?.ok && (res.landing || res.purchase) && res.fishing))) return false;
    // 只接收本次购置、称重、处置涉及的字段。路上收到的任务和钱包变动另行合并。
    const rev = res.saveRevision;
    if (!Number.isSafeInteger(rev) || rev < getSaveRevision()) return false;
    if (!res.collection) {
      profile.fishing = hydrateFishing(res.fishing);
      profile.fishingGear = hydrateFishingGearState(res.fishingGear, profile.fishing, isUnlockAll);
    }
    Object.assign(profile, readCollection({ ...res, properties: profile.properties }));
    if (rev > getSaveRevision()) applyServerCoinSync(res.coins, rev, 'server:catch');
    persistAndNotify('fishing', { cloudSync: false, flush: true });
    return true;
  }

  function applyServerCoinSync(nextCoins, nextSaveRevision = null, reason = 'server:coins') {
    if (!Number.isFinite(nextCoins) || nextCoins < 0 || !isCurrentQueue(cloud)) return getCoins();
    const coins = Math.round(nextCoins);
    const revision = Number.isSafeInteger(nextSaveRevision) && nextSaveRevision > 0 ? nextSaveRevision : null;
    if (getSaveRevision() > 0 && (!revision || revision <= saveRevision)) return getCoins();
    if (authClient?.getUser?.()?.residentNo && !authoritativeResidentNo) return getCoins();
    if (cloud.flight || (cloud.writeId && cloud.dirty)) {
      // 等上传结果确定后再计算差额，避免同一个奖励被重复计入。
      if (!cloud.pendingBalance || revision > cloud.pendingBalance.revision) {
        cloud.pendingBalance = { coins, revision, reason };
      }
    } else {
      applyBalance(coins, revision, reason);
    }
    return getCoins();
  }

  // --- 全 18 车载具潮改 & 摆摊车 Lv.1-5 ---
  function getVehicleMods(vehicleId) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    if (!vid) return createDefaultVehicleModEntry();
    if (!profile.vehicleMods || typeof profile.vehicleMods !== 'object') {
      profile.vehicleMods = {};
    }
    return hydrateVehicleModEntry(profile.vehicleMods[vid]);
  }

  function buyOrEquipVehicleMod(vehicleId, slot, itemId, { free = false } = {}) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    const cleanSlot = typeof slot === 'string' ? slot.trim() : '';
    const cleanId = typeof itemId === 'string' ? itemId.trim() : '';
    if (!vid || REMOVED_VEHICLE_SET.has(vid)) {
      return { ok: false, error: '无效载具编号', coins: getCoins() };
    }
    const def = getVehicleModItem(cleanSlot, cleanId);
    if (!def) {
      return { ok: false, error: '无效改装配置项', coins: getCoins() };
    }
    if (!profile.vehicleMods || typeof profile.vehicleMods !== 'object') {
      profile.vehicleMods = {};
    }
    const entry = hydrateVehicleModEntry(profile.vehicleMods[vid]);
    const modKey = `${cleanSlot}:${cleanId}`;
    const alreadyOwned = entry.owned.includes(modKey) || def.price <= 0;
    if (!alreadyOwned && !free) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), mods: entry };
    }
    if (!entry.owned.includes(modKey)) entry.owned.push(modKey);
    entry[cleanSlot] = cleanId;
    profile.vehicleMods[vid] = entry;
    persistAndNotify(`vehicleMod:${vid}:${modKey}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, vehicleId: vid, slot: cleanSlot, itemId: cleanId, mods: hydrateVehicleModEntry(entry), coins: getCoins() };
  }

  function getStallLevel(vehicleId) {
    return getVehicleMods(vehicleId).stallLevel || 1;
  }

  function upgradeStallLevel(vehicleId) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    if (!vid || !['nightvan', 'flowertruck', 'yepcamp'].includes(vid)) {
      return { ok: false, error: '该载具不支持摆摊设备升级', coins: getCoins() };
    }
    if (!profile.vehicleMods || typeof profile.vehicleMods !== 'object') {
      profile.vehicleMods = {};
    }
    const entry = hydrateVehicleModEntry(profile.vehicleMods[vid]);
    const curLv = Math.max(1, Math.min(5, entry.stallLevel || 1));
    if (curLv >= 5) {
      return { ok: false, error: '摆摊设备已满级（Lv.5 五星主理人）', stallLevel: 5, coins: getCoins() };
    }
    const nextTier = getStallUpgradeTier(curLv + 1);
    const charged = chargeCoinsInternal(nextTier.price);
    if (!charged.ok) {
      return { ok: false, error: charged.error, stallLevel: curLv, coins: getCoins() };
    }
    entry.stallLevel = nextTier.level;
    profile.vehicleMods[vid] = entry;
    persistAndNotify(`stallUpgrade:${vid}:lv${nextTier.level}`, { immediateCloud: true });
    return { ok: true, vehicleId: vid, stallLevel: nextTier.level, tier: nextTier, mods: hydrateVehicleModEntry(entry), coins: getCoins() };
  }

  // --- 桂B 定制车牌与唯一靓号 ---
  function getOwnedPlates() {
    return hydrateOwnedPlates(profile.ownedPlates);
  }

  function getActivePlate(vehicleId) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    if (!vid) return '';
    return typeof profile.activePlates?.[vid] === 'string' ? profile.activePlates[vid] : '';
  }

  function addOwnedPlate(plateEntry, { spendPrice = 0, cloudSync = true } = {}) {
    const plateText = typeof plateEntry === 'string' ? plateEntry.trim() : String(plateEntry?.plateText || '').trim();
    if (!plateText) return { ok: false, error: '无效车牌号', coins: getCoins() };
    if (!Array.isArray(profile.ownedPlates)) profile.ownedPlates = [];
    const existing = profile.ownedPlates.find((p) => p && p.plateText === plateText);
    if (existing) {
      return { ok: true, alreadyOwned: true, plate: { ...existing }, ownedPlates: getOwnedPlates(), coins: getCoins() };
    }
    const chargeAmt = Math.max(0, Math.round(Number(spendPrice) || 0));
    if (chargeAmt > 0) {
      const charged = chargeCoinsInternal(chargeAmt);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins() };
    }
    const clean = {
      plateText: plateText.slice(0, 14),
      style: typeof plateEntry === 'object' && plateEntry.style ? String(plateEntry.style) : 'blue',
      planId: typeof plateEntry === 'object' && plateEntry.planId ? String(plateEntry.planId) : 'standard',
      unique: Boolean(typeof plateEntry === 'object' && plateEntry.unique),
      purchasePrice:
        typeof plateEntry === 'object' && Number.isFinite(Number(plateEntry.purchasePrice))
          ? Math.max(0, Math.round(Number(plateEntry.purchasePrice)))
          : chargeAmt,
      acquiredAt: Date.now(),
    };
    profile.ownedPlates.unshift(clean);
    persistAndNotify(`plate:add:${clean.plateText}`, { cloudSync, immediateCloud: cloudSync });
    return { ok: true, alreadyOwned: false, plate: { ...clean }, ownedPlates: getOwnedPlates(), coins: getCoins() };
  }

  function equipPlate(vehicleId, plateText) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    const text = typeof plateText === 'string' ? plateText.trim() : '';
    if (!vid) return { ok: false, error: '无效载具编号' };
    if (!profile.activePlates || typeof profile.activePlates !== 'object') {
      profile.activePlates = {};
    }
    if (!text) {
      delete profile.activePlates[vid];
      persistAndNotify(`plate:clear:${vid}`);
      return { ok: true, vehicleId: vid, plateText: '', activePlates: hydrateActivePlates(profile.activePlates) };
    }
    const owns = isUnlockAll || getOwnedPlates().some((p) => p.plateText === text);
    if (!owns) return { ok: false, error: '你尚未拥有该车牌' };
    profile.activePlates[vid] = text;
    persistAndNotify(`plate:equip:${vid}`, { immediateCloud: true });
    return { ok: true, vehicleId: vid, plateText: text, activePlates: hydrateActivePlates(profile.activePlates) };
  }

  // --- 万象城 / 五星高定潮牌、动作特效 & 联机皮肤 ---
  function getWardrobeOwned() {
    return hydrateStringIdList(profile.wardrobeOwned);
  }

  function hasWardrobeItem(itemId) {
    const id = typeof itemId === 'string' ? itemId.trim() : '';
    if (!id) return false;
    if (isUnlockAll) return true;
    return Array.isArray(profile.wardrobeOwned) && profile.wardrobeOwned.includes(id);
  }

  function getEquippedCosmetics() {
    return hydrateEquippedCosmetics(profile.equippedCosmetics);
  }

  function buyWardrobeItem(itemId, { autoEquip = true } = {}) {
    const id = typeof itemId === 'string' ? itemId.trim() : '';
    const def = getWardrobeItem(id);
    if (!def) return { ok: false, error: '未找到该潮牌单品', coins: getCoins() };
    if (!Array.isArray(profile.wardrobeOwned)) profile.wardrobeOwned = [];
    const alreadyOwned = profile.wardrobeOwned.includes(id);
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins() };
      profile.wardrobeOwned.push(id);
    }
    if (autoEquip && def.slot !== 'emote') {
      if (!profile.equippedCosmetics || typeof profile.equippedCosmetics !== 'object') {
        profile.equippedCosmetics = createDefaultEquippedCosmetics();
      }
      if (Object.hasOwn(profile.equippedCosmetics, def.slot)) {
        profile.equippedCosmetics[def.slot] = id;
      }
    }
    persistAndNotify(`wardrobe:buy:${id}`, { immediateCloud: !alreadyOwned });
    return {
      ok: true,
      purchased: !alreadyOwned,
      item: def,
      wardrobeOwned: getWardrobeOwned(),
      equippedCosmetics: getEquippedCosmetics(),
      coins: getCoins(),
    };
  }

  function equipCosmetic(slot, itemId = '') {
    const cleanSlot = typeof slot === 'string' ? slot.trim() : '';
    const cleanId = typeof itemId === 'string' ? itemId.trim() : '';
    const defaults = createDefaultEquippedCosmetics();
    if (!Object.hasOwn(defaults, cleanSlot)) {
      return { ok: false, error: '无效装扮槽位' };
    }
    if (cleanId) {
      const def = getWardrobeItem(cleanId);
      if (!def || def.slot !== cleanSlot) return { ok: false, error: '单品与槽位不匹配' };
      if (!hasWardrobeItem(cleanId)) return { ok: false, error: '尚未购买该高定单品' };
    }
    if (!profile.equippedCosmetics || typeof profile.equippedCosmetics !== 'object') {
      profile.equippedCosmetics = createDefaultEquippedCosmetics();
    }
    profile.equippedCosmetics[cleanSlot] = cleanId;
    persistAndNotify(`cosmetic:equip:${cleanSlot}`);
    return { ok: true, slot: cleanSlot, itemId: cleanId, equippedCosmetics: getEquippedCosmetics() };
  }

  // --- 柳州 5 大房产、1802 精装、水族壁、家具与明信片墙 ---
  function getPropertiesState() {
    profile.properties = hydratePropertiesState(profile.properties);
    return hydratePropertiesState(profile.properties);
  }

  function buyProperty(propertyId, { charge = true } = {}) {
    const pid = typeof propertyId === 'string' ? propertyId.trim() : '';
    const def = getPropertyDef(pid);
    if (!def) return { ok: false, error: '未找到该房产', coins: getCoins() };
    const st = getPropertiesState();
    if (st.owned.includes(pid)) {
      return { ok: true, alreadyOwned: true, property: def, properties: st, coins: getCoins() };
    }
    if (charge && def.price > 0) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), properties: st };
    }
    st.owned.push(pid);
    st.themeByProperty[pid] = st.themeByProperty[pid] || 'native_oak';
    profile.properties = st;
    persistAndNotify(`property:buy:${pid}`, { immediateCloud: true });
    return { ok: true, alreadyOwned: false, property: def, properties: getPropertiesState(), coins: getCoins() };
  }

  function setPrimaryProperty(propertyId) {
    const pid = typeof propertyId === 'string' ? propertyId.trim() : '';
    const st = getPropertiesState();
    const def = getPropertyDef(pid);
    if (!def) {
      return { ok: false, error: '未找到该房产', properties: st };
    }
    if (!st.owned.includes(pid)) {
      if (!isUnlockAll) {
        return { ok: false, error: '尚未购置该房产', properties: st };
      }
      st.owned.push(pid);
      st.themeByProperty[pid] = st.themeByProperty[pid] || 'native_oak';
    }
    st.primaryId = pid;
    if (!profile.idCard || typeof profile.idCard !== 'object') {
      profile.idCard = {
        residentNo: '',
        apartmentRoom: '柳江湾景公寓 1802 室',
        issuedAt: 0,
        photoDataUrl: '',
      };
    }
    profile.idCard.apartmentRoom = def?.name || '柳江湾景公寓 1802 室';
    profile.properties = st;
    persistAndNotify(`property:primary:${pid}`, { immediateCloud: true });
    return { ok: true, primaryId: pid, properties: getPropertiesState() };
  }

  function buyOrEquipHomeTheme(themeId, propertyId = '') {
    const tid = typeof themeId === 'string' ? themeId.trim() : '';
    const def = getHomeThemeDef(tid);
    if (!def) return { ok: false, error: '未找到该装修主题', coins: getCoins() };
    const st = getPropertiesState();
    const pid = typeof propertyId === 'string' && propertyId.trim() ? propertyId.trim() : st.primaryId || 'apt_1802';
    const alreadyOwned = st.ownedThemes.includes(tid) || def.price <= 0;
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), properties: st };
      st.ownedThemes.push(tid);
    }
    st.themeByProperty[pid] = tid;
    profile.properties = st;
    persistAndNotify(`property:theme:${pid}:${tid}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, theme: def, propertyId: pid, properties: getPropertiesState(), coins: getCoins() };
  }

  function upgradeAquariumTier(tierId) {
    const aid = typeof tierId === 'string' ? tierId.trim() : '';
    const def = getAquariumTierDef(aid);
    if (!def) return { ok: false, error: '未找到该水族缸规格', coins: getCoins() };
    const st = getPropertiesState();
    if (def.slots < profile.aquariumFish.length) {
      return { ok: false, error: `缸里有 ${profile.aquariumFish.length} 尾鱼。请先将 ${profile.aquariumFish.length - def.slots} 尾移入鱼护`, coins: getCoins() };
    }
    const alreadyOwned = st.ownedAquariums.includes(aid) || def.price <= 0;
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), properties: st };
      st.ownedAquariums.push(aid);
    }
    st.aquariumTier = aid;
    profile.properties = st;
    persistAndNotify(`property:aquarium:${aid}`, { immediateCloud: true });
    return { ok: true, purchased: !alreadyOwned, tier: def, capacity: def.slots, properties: getPropertiesState(), coins: getCoins() };
  }

  function buyHomeFurniture(furnitureId) {
    const fid = typeof furnitureId === 'string' ? furnitureId.trim() : '';
    const def = getHomeFurnitureDef(fid);
    if (!def) return { ok: false, error: '未找到该家具', coins: getCoins() };
    const st = getPropertiesState();
    if (st.ownedFurniture.includes(fid)) {
      return { ok: true, alreadyOwned: true, furniture: def, properties: st, coins: getCoins() };
    }
    const charged = chargeCoinsInternal(def.price);
    if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), properties: st };
    st.ownedFurniture.push(fid);
    profile.properties = st;
    persistAndNotify(`property:furniture:${fid}`, { immediateCloud: true });
    return { ok: true, alreadyOwned: false, furniture: def, properties: getPropertiesState(), coins: getCoins() };
  }

  function setPropertyOpenForVisit(open) {
    const st = getPropertiesState();
    st.openForVisit = Boolean(open);
    profile.properties = st;
    persistAndNotify('property:openForVisit');
    return getPropertiesState();
  }

  // 切换角色后直接读当前档案，不让地图组件自己缓存印章或冷却时间。
  function setSavingsPlan(id) {
    if (id!=='' && !readPlan(id)) return false;
    if (id===profile.savingFor) return true;
    profile.savingFor=id;
    persistAndNotify('savingFor');
    return true;
  }

  function noteMoment(id) {
    if (!recordCityNote(profile.cityNotes, id)) return false;
    persistAndNotify('cityNote:' + id);
    return true;
  }

  function personalTitles(milestones) {
    return [...new Set([...milestones.unlockedTitles, ...cityNotesSummary(profile.cityNotes).titles])];
  }

  function earnScenicStamp(kind,id) {
    const reward=markScenicStamp(profile.scenicStamps,kind,id);
    if(!reward)return null;
    recordCityNote(profile.cityNotes, kind==='sight' ? 'scope' : 'postcard');
    const tag=kind==='sight'?'maanshan_telescope':reward.first?'maanshan_postcard':'maanshan_postcard_repeat';
    addCoins(reward.coins,tag+':'+id);
    addXp(reward.xp,tag);
    if(kind==='photo'&&reward.first)recordDailyBountyProgress('drone_photo',1);
    return reward;
  }

  function getSavedPhotos() {
    return hydrateSavedPhotos(profile.savedPhotos);
  }

  function saveScenicPhoto({ id = '', title = '柳州航拍明信片', district = '百里柳江', dataUrl = '' } = {}) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return { ok: false, error: '无效照片数据' };
    }
    const list = getSavedPhotos();
    const cleanId = typeof id === 'string' && id.trim() ? id.trim().slice(0, 48) : `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry = {
      id: cleanId,
      title: String(title || '柳州航拍明信片').trim().slice(0, 32),
      district: String(district || '百里柳江').trim().slice(0, 24),
      dataUrl,
      takenAt: Date.now(),
    };
    const next = [entry, ...list.filter((p) => p.id !== cleanId)].slice(0, MAX_SAVED_PHOTOS);
    profile.savedPhotos = next;
    persistAndNotify('savedPhotos:add');
    return { ok: true, photo: entry, savedPhotos: getSavedPhotos() };
  }

  function deleteScenicPhoto(photoId) {
    const pid = typeof photoId === 'string' ? photoId.trim() : '';
    const next = getSavedPhotos().filter((p) => p.id !== pid);
    profile.savedPhotos = next;
    persistAndNotify('savedPhotos:delete');
    return { ok: true, savedPhotos: getSavedPhotos() };
  }

  // --- 随身萌宠 & 航拍无人机 ---
  function getPetsState() {
    profile.pets = hydratePetsState(profile.pets);
    return hydratePetsState(profile.pets);
  }

  function buyPet(petId) {
    const pid = typeof petId === 'string' ? petId.trim() : '';
    const def = getPetDef(pid);
    if (!def) return { ok: false, error: '未找到该萌宠', coins: getCoins() };
    const st = getPetsState();
    const alreadyOwned = st.owned.includes(pid);
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), pets: st };
      st.owned.push(pid);
    }
    st.activePetId = pid;
    profile.pets = st;
    persistAndNotify(`pet:buy:${pid}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, pet: def, pets: getPetsState(), coins: getCoins() };
  }

  function setActivePet(petId = '') {
    const pid = typeof petId === 'string' ? petId.trim() : '';
    const st = getPetsState();
    if (pid && !st.owned.includes(pid) && !isUnlockAll) {
      return { ok: false, error: '尚未领养该萌宠', pets: st };
    }
    st.activePetId = pid;
    profile.pets = st;
    persistAndNotify('pet:active');
    return { ok: true, pets: getPetsState() };
  }

  function renamePet(petId, customName = '') {
    const pid = typeof petId === 'string' ? petId.trim() : '';
    const st = getPetsState();
    if (!pid || (!st.owned.includes(pid) && !isUnlockAll)) {
      return { ok: false, error: '无效萌宠编号', pets: st };
    }
    const clean = String(customName || '').trim().slice(0, 16);
    if (clean) st.customNames[pid] = clean;
    else delete st.customNames[pid];
    profile.pets = st;
    persistAndNotify('pet:rename');
    return { ok: true, pets: getPetsState() };
  }

  function buyOrEquipPetAccessory(accessoryId) {
    const aid = typeof accessoryId === 'string' ? accessoryId.trim() : '';
    const def = getPetAccessoryDef(aid);
    if (!def) return { ok: false, error: '无效萌宠配饰', coins: getCoins() };
    const st = getPetsState();
    const alreadyOwned = st.ownedAccessories.includes(aid) || def.price <= 0;
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), pets: st };
      st.ownedAccessories.push(aid);
    }
    st.accessory = aid;
    profile.pets = st;
    persistAndNotify(`pet:accessory:${aid}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, accessory: def, pets: getPetsState(), coins: getCoins() };
  }

  function getDroneState() {
    profile.drone = hydrateDroneState(profile.drone);
    return hydrateDroneState(profile.drone);
  }

  function buyDrone(droneId) {
    const did = typeof droneId === 'string' ? droneId.trim() : '';
    const def = getDroneDef(did);
    if (!def) return { ok: false, error: '未找到该无人机型号', coins: getCoins() };
    const st = getDroneState();
    const alreadyOwned = st.owned.includes(did);
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), drone: st };
      st.owned.push(did);
    }
    st.activeDroneId = did;
    profile.drone = st;
    persistAndNotify(`drone:buy:${did}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, droneDef: def, drone: getDroneState(), coins: getCoins() };
  }

  function setActiveDrone(droneId = '') {
    const did = typeof droneId === 'string' ? droneId.trim() : '';
    const st = getDroneState();
    if (did && !st.owned.includes(did) && !isUnlockAll) {
      return { ok: false, error: '尚未购置该无人机', drone: st };
    }
    st.activeDroneId = did;
    profile.drone = st;
    persistAndNotify('drone:active');
    return { ok: true, drone: getDroneState() };
  }

  // --- 水上私家载具 ---
  function getWatercraftState() {
    profile.watercraft = hydrateWatercraftState(profile.watercraft);
    return hydrateWatercraftState(profile.watercraft);
  }

  function buyWatercraft(watercraftId) {
    const wid = typeof watercraftId === 'string' ? watercraftId.trim() : '';
    const def = getWatercraftDef(wid);
    if (!def) return { ok: false, error: '未找到该水上载具', coins: getCoins() };
    const st = getWatercraftState();
    const alreadyOwned = st.owned.includes(wid);
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), watercraft: st };
      st.owned.push(wid);
    }
    st.activeWatercraftId = wid;
    profile.watercraft = st;
    persistAndNotify(`watercraft:buy:${wid}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, watercraftDef: def, watercraft: getWatercraftState(), coins: getCoins() };
  }

  function setActiveWatercraft(watercraftId = '') {
    const wid = typeof watercraftId === 'string' ? watercraftId.trim() : '';
    const st = getWatercraftState();
    if (wid && !st.owned.includes(wid) && !isUnlockAll) {
      return { ok: false, error: '尚未购置该水上载具', watercraft: st };
    }
    st.activeWatercraftId = wid;
    profile.watercraft = st;
    persistAndNotify('watercraft:active');
    return { ok: true, watercraft: getWatercraftState() };
  }

  // --- 垂钓高阶装备 & 卖艺乐器 ---
  function getFishingGearState() {
    profile.fishingGear = hydrateFishingGearState(profile.fishingGear, profile.fishing, isUnlockAll);
    return hydrateFishingGearState(profile.fishingGear, profile.fishing, isUnlockAll);
  }

  function equipFishingGear(slot, gearId = '') {
    const st = getFishingGearState();
    const gid = typeof gearId === 'string' ? gearId.trim() : '';
    if (slot === 'rod') {
      if (gid && !isUnlockAll && !ownsFishingRod(gid, st, profile.fishing)) return { ok: false, error: '尚未拥有该钓竿', fishingGear: st };
      st.activeRodId = gid;
    } else if (slot === 'bait') {
      if (gid && !(st.baits[gid] > 0)) return { ok: false, error: '该窝料已用完', fishingGear: st };
      st.activeBaitId = gid;
    } else {
      return { ok: false, error: '无效槽位', fishingGear: st };
    }
    profile.fishingGear = st;
    persistAndNotify(`fishingGear:equip:${slot}`);
    return { ok: true, fishingGear: getFishingGearState() };
  }

  function consumeFishingBait(baitId = '') {
    const st = getFishingGearState();
    const targetId = (typeof baitId === 'string' && baitId.trim()) ? baitId.trim() : st.activeBaitId;
    if (!targetId || !(st.baits[targetId] > 0)) {
      return { ok: false, consumed: false, baitId: '', fishingGear: st };
    }
    const nextQty = st.baits[targetId] - 1;
    if (nextQty <= 0) {
      delete st.baits[targetId];
      if (st.activeBaitId === targetId) st.activeBaitId = '';
    } else {
      st.baits[targetId] = nextQty;
    }
    profile.fishingGear = st;
    persistAndNotify(`fishingGear:consumeBait:${targetId}`);
    return { ok: true, consumed: true, baitId: targetId, remaining: Math.max(0, nextQty), fishingGear: getFishingGearState() };
  }

  function getBuskingGearState() {
    profile.buskingGear = hydrateBuskingGearState(profile.buskingGear);
    return hydrateBuskingGearState(profile.buskingGear);
  }

  function buyBuskingGear(gearId) {
    const gid = typeof gearId === 'string' ? gearId.trim() : '';
    const def = getBuskingGearDef(gid);
    if (!def) return { ok: false, error: '未找到该卖艺装备', coins: getCoins() };
    const st = getBuskingGearState();
    const alreadyOwned = st.owned.includes(gid);
    if (!alreadyOwned) {
      const charged = chargeCoinsInternal(def.price);
      if (!charged.ok) return { ok: false, error: charged.error, coins: getCoins(), buskingGear: st };
      st.owned.push(gid);
    }
    if (def.slot === 'stage') st.activeStageId = gid;
    else st.activeInstrumentId = gid;
    profile.buskingGear = st;
    persistAndNotify(`buskingGear:buy:${gid}`, { immediateCloud: !alreadyOwned });
    return { ok: true, purchased: !alreadyOwned, gear: def, buskingGear: getBuskingGearState(), coins: getCoins() };
  }

  function equipBuskingGear(slot, gearId = '') {
    const st = getBuskingGearState();
    const gid = typeof gearId === 'string' ? gearId.trim() : '';
    if (gid && !st.owned.includes(gid) && !isUnlockAll) {
      return { ok: false, error: '尚未拥有该卖艺装备', buskingGear: st };
    }
    if (slot === 'stage') st.activeStageId = gid;
    else st.activeInstrumentId = gid;
    profile.buskingGear = st;
    persistAndNotify(`buskingGear:equip:${slot}`);
    return { ok: true, buskingGear: getBuskingGearState() };
  }

  // --- 豪气统计 & 轻量远端外观包 ---
  function getSocialStats() {
    profile.socialStats = hydrateSocialStats(profile.socialStats);
    return hydrateSocialStats(profile.socialStats);
  }

  function recordSocialSpend(kind, amount = 0) {
    const st = getSocialStats();
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    if (amt > 0) st.generosityTotal += amt;
    if (kind === 'firework') st.fireworksSpent += amt;
    else if (kind === 'screen') st.screensSpent += amt;
    else if (kind === 'red_packet') st.redPacketsSent += amt;
    else if (kind === 'red_packet_claim') st.redPacketsClaimed += 1;
    else if (kind === 'otherworld') st.otherworldSummons += 1;
    else if (kind === 'home_visit') st.homePartyVisits += 1;
    profile.socialStats = st;
    persistAndNotify(`socialStats:${kind}`);
    return getSocialStats();
  }

  function getRemoteCosmeticsPayload() {
    const eq = getEquippedCosmetics();
    const pets = getPetsState();
    const drone = getDroneState();
    const wc = getWatercraftState();
    return {
      outfit: eq.outfit || '',
      backpack: eq.backpack || '',
      handheld: eq.handheld || '',
      summonVfx: eq.summonVfx || '',
      titleFrame: eq.titleFrame || '',
      chatBubble: eq.chatBubble || '',
      friendCard: eq.friendCard || '',
      homeSchool: profile.life?.homeSchool || '',
      petId: pets.activePetId || '',
      petAcc: pets.accessory || 'none',
      petName: pets.activePetId ? (pets.customNames[pets.activePetId] || '') : '',
      droneId: drone.activeDroneId || '',
      watercraftId: wc.activeWatercraftId || '',
    };
  }

  function getRemoteVehicleModsPayload(vehicleId) {
    const vid = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    if (!vid) return null;
    const mods = getVehicleMods(vid);
    const plate = getActivePlate(vid);
    const plateRec = plate ? getOwnedPlates().find((p) => p.plateText === plate) : null;
    return {
      paint: mods.paint,
      decal: mods.decal,
      underglow: mods.underglow,
      smoke: mods.smoke,
      horn: mods.horn,
      perf: mods.perf,
      stallLevel: mods.stallLevel,
      plate: plate || '',
      plateStyle: plateRec?.style || 'blue',
    };
  }

  // --- 每日龙城悬赏（Daily Bounties）、等级里程碑、盲盒图鉴、航拍任务、萌宠羁绊、水上竞速 PB 与好友亲密度 ---
  function ensureDailyBountiesForDate(dateKey = getShanghaiDateKey()) {
    const cleanDate =
      typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())
        ? dateKey.trim()
        : getShanghaiDateKey();
    if (!profile.dailyBounties || typeof profile.dailyBounties !== 'object' || profile.dailyBounties.dateKey !== cleanDate) {
      profile.dailyBounties = createDefaultDailyBounties(cleanDate);
    }
    return profile.dailyBounties;
  }

  function getDailyBounties(dateKey = getShanghaiDateKey()) {
    const st = ensureDailyBountiesForDate(dateKey);
    const defs = selectDailyBountiesForDate(st.dateKey, 3);
    const claimedSet = new Set(Array.isArray(st.claimedIds) ? st.claimedIds : []);
    const items = defs.map((def) => {
      const rawProg = Math.max(0, Math.floor(Number(st.progressById?.[def.id]) || 0));
      const progress = Math.min(def.target, rawProg);
      const completed = progress >= def.target;
      const claimed = claimedSet.has(def.id);
      return {
        ...def,
        progress,
        completed,
        claimed,
      };
    });
    const completedCount = items.filter((it) => it.completed).length;
    return {
      dateKey: st.dateKey,
      items,
      completedCount,
      totalCount: items.length,
    };
  }

  function recordDailyBountyProgress(categoryOrId, delta = 1, { dateKey = getShanghaiDateKey() } = {}) {
    const key = typeof categoryOrId === 'string' ? categoryOrId.trim() : '';
    const inc = Math.max(1, Math.floor(Number(delta) || 1));
    if (!key) {
      return { ok: false, updated: [], completed: [], rewardCoins: 0, rewardXp: 0, coins: getCoins(), bounties: getDailyBounties(dateKey) };
    }
    const st = ensureDailyBountiesForDate(dateKey);
    const defs = selectDailyBountiesForDate(st.dateKey, 3);
    const claimedSet = new Set(Array.isArray(st.claimedIds) ? st.claimedIds : []);
    const updated = [];
    const completed = [];
    let totalRewardCoins = 0;
    let totalRewardXp = 0;

    for (const def of defs) {
      if (def.id !== key && def.category !== key) continue;
      if (claimedSet.has(def.id)) continue;
      const prev = Math.max(0, Math.floor(Number(st.progressById?.[def.id]) || 0));
      const next = Math.min(def.target, prev + inc);
      if (next === prev) continue;
      if (!st.progressById || typeof st.progressById !== 'object') st.progressById = {};
      st.progressById[def.id] = next;
      updated.push({ id: def.id, category: def.category, title: def.title, progress: next, target: def.target });
      if (next >= def.target) {
        claimedSet.add(def.id);
        st.claimedIds = Array.from(claimedSet);
        totalRewardCoins += def.rewardCoins;
        totalRewardXp += def.rewardXp;
        completed.push({ ...def, progress: def.target, completed: true, claimed: true });
      }
    }

    let levelUp = false;
    let milestonesUnlocked = [];
    if (updated.length > 0) {
      const prevLevel = Math.max(1, Math.floor(Number(profile.level) || 1));
      if (!isInfiniteCoins() && totalRewardCoins > 0) {
        profile.coins = Math.max(0, profile.coins + totalRewardCoins);
      }
      if (totalRewardXp > 0) {
        const xpGain = Math.max(1, Math.round(totalRewardXp * liveEconomyConfig.globalXpMult));
        profile.xp = Math.max(0, Math.floor(Number(profile.xp) || 0)) + xpGain;
        profile.level = 1 + Math.floor(profile.xp / 200);
        levelUp = profile.level > prevLevel;
        if (levelUp) {
          milestonesUnlocked = applyLevelMilestonesInternal(prevLevel, profile.level);
        }
      }
      persistAndNotify(completed.length > 0 ? `dailyBounty:complete:${completed[0].id}` : `dailyBounty:progress:${key}`, {
        immediateCloud: completed.length > 0 || milestonesUnlocked.length > 0,
      });
      if (milestonesUnlocked.length > 0) {
        emitLevelMilestones(prevLevel, profile.level, milestonesUnlocked);
      }
    }

    return {
      ok: true,
      updated,
      completed,
      rewardCoins: totalRewardCoins,
      rewardXp: totalRewardXp,
      coins: getCoins(),
      levelUp,
      milestonesUnlocked,
      bounties: getDailyBounties(st.dateKey),
    };
  }

  function claimDailyBounty(bountyId, { dateKey = getShanghaiDateKey() } = {}) {
    const bid = typeof bountyId === 'string' ? bountyId.trim() : '';
    const st = ensureDailyBountiesForDate(dateKey);
    const defs = selectDailyBountiesForDate(st.dateKey, 3);
    const def = defs.find((d) => d.id === bid);
    if (!def) return { ok: false, error: '今日无该悬赏任务', bounties: getDailyBounties(st.dateKey) };
    const prog = Math.max(0, Math.floor(Number(st.progressById?.[def.id]) || 0));
    if (prog < def.target) {
      return { ok: false, error: '该悬赏任务尚未达成目标', bounties: getDailyBounties(st.dateKey) };
    }
    const claimedSet = new Set(Array.isArray(st.claimedIds) ? st.claimedIds : []);
    if (claimedSet.has(def.id)) {
      return { ok: true, alreadyClaimed: true, rewardCoins: 0, rewardXp: 0, coins: getCoins(), bounties: getDailyBounties(st.dateKey) };
    }
    claimedSet.add(def.id);
    st.claimedIds = Array.from(claimedSet);
    const prevLevel = Math.max(1, Math.floor(Number(profile.level) || 1));
    if (!isInfiniteCoins() && def.rewardCoins > 0) {
      profile.coins = Math.max(0, profile.coins + def.rewardCoins);
    }
    const xpGain = Math.max(1, Math.round(def.rewardXp * liveEconomyConfig.globalXpMult));
    profile.xp = Math.max(0, Math.floor(Number(profile.xp) || 0)) + xpGain;
    profile.level = 1 + Math.floor(profile.xp / 200);
    const milestonesUnlocked = profile.level > prevLevel ? applyLevelMilestonesInternal(prevLevel, profile.level) : [];
    persistAndNotify(`dailyBounty:claim:${def.id}`, { immediateCloud: true });
    if (milestonesUnlocked.length > 0) {
      emitLevelMilestones(prevLevel, profile.level, milestonesUnlocked);
    }
    return {
      ok: true,
      alreadyClaimed: false,
      rewardCoins: def.rewardCoins,
      rewardXp: def.rewardXp,
      milestonesUnlocked,
      coins: getCoins(),
      bounties: getDailyBounties(st.dateKey),
    };
  }

  function getLevelMilestonesState() {
    const st = hydrateLevelMilestones(profile.levelMilestones);
    const level = Math.max(1, Math.floor(Number(profile.level) || 1));
    const xp = Math.max(0, Math.floor(Number(profile.xp) || 0));
    const claimedSet = new Set(st.claimedLevels);
    const nextMilestone = LEVEL_MILESTONES.find((m) => m.level > level || !claimedSet.has(m.level)) || null;
    return {
      level,
      xp,
      nextMilestone: nextMilestone ? { ...nextMilestone } : null,
      claimedLevels: st.claimedLevels,
      unlockedTitles: personalTitles(st),
      activeTitle: profile.life?.title || '柳州新市民',
      milestones: LEVEL_MILESTONES.map((m) => ({
        ...m,
        unlocked: level >= m.level,
        claimed: claimedSet.has(m.level),
      })),
    };
  }

  function setActiveTitle(title) {
    const clean = typeof title === 'string' ? title.trim().slice(0, 24) : '';
    const st = hydrateLevelMilestones(profile.levelMilestones);
    if (!clean) return { ok: false, error: '无效头衔', activeTitle: profile.life?.title || '柳州新市民' };
    if (!isUnlockAll && !personalTitles(st).includes(clean)) {
      return { ok: false, error: '尚未解锁该市民头衔', activeTitle: profile.life?.title || '柳州新市民' };
    }
    if (!profile.life || typeof profile.life !== 'object') profile.life = createDefaultLifeState();
    profile.life.title = clean;
    persistAndNotify('life:title');
    return { ok: true, activeTitle: clean };
  }

  function onLevelMilestone(fn) {
    if (typeof fn !== 'function') return () => {};
    levelMilestoneListeners.add(fn);
    return () => levelMilestoneListeners.delete(fn);
  }

  // --- 萌宠羁绊（Pet Bond）---
  function getPetBond(petId = '') {
    profile.petBond = hydratePetBond(profile.petBond);
    const activeId = typeof petId === 'string' && petId.trim()
      ? petId.trim()
      : (profile.pets?.activePetId || '');
    const rawEntry = activeId ? hydratePetBondEntry(profile.petBond.byPet[activeId]) : createDefaultPetBondEntry();
    const tier = getPetBondTier(rawEntry.affection);
    const byPet = {};
    for (const [k, v] of Object.entries(profile.petBond.byPet)) {
      const t = getPetBondTier(v.affection);
      byPet[k] = { ...v, ...t };
    }
    return {
      petId: activeId,
      ...rawEntry,
      ...tier,
      byPet,
    };
  }

  function updatePetBond(petId = '', { affectionDelta = 0, moodDelta = 0, action = 'pet', now = Date.now() } = {}) {
    profile.petBond = hydratePetBond(profile.petBond);
    const pid = typeof petId === 'string' && petId.trim()
      ? petId.trim().slice(0, 32)
      : (profile.pets?.activePetId || '');
    if (!pid) {
      return { ok: false, error: '当前未携带萌宠', bond: getPetBond(''), leveledUp: false, prevLevel: 1, cooldownRemainingSec: 0 };
    }
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const cur = hydratePetBondEntry(profile.petBond.byPet[pid]);
    const prevTier = getPetBondTier(cur.affection);
    const act = String(action || 'pet').trim();

    if (act === 'feed' && cur.lastFedAt > 0 && ts - cur.lastFedAt < 60000) {
      const remain = Math.ceil((60000 - (ts - cur.lastFedAt)) / 1000);
      return {
        ok: false,
        error: `萌宠刚吃饱啦，${remain} 秒后再投喂`,
        bond: getPetBond(pid),
        leveledUp: false,
        prevLevel: prevTier.level,
        cooldownRemainingSec: remain,
      };
    }

    const affAdd = Math.max(-50, Math.min(80, Math.round(Number(affectionDelta) || 0)));
    const moodAdd = Math.max(-50, Math.min(50, Math.round(Number(moodDelta) || 0)));
    cur.affection = Math.max(0, Math.min(9999, cur.affection + affAdd));
    cur.mood = Math.max(0, Math.min(100, cur.mood + moodAdd));
    if (act === 'feed') {
      cur.feedCount += 1;
      cur.lastFedAt = ts;
    } else if (act === 'trick') {
      cur.trickCount += 1;
      cur.lastPlayedAt = ts;
    } else if (act === 'pet') {
      cur.lastPlayedAt = ts;
    }
    profile.petBond.byPet[pid] = cur;
    const nextTier = getPetBondTier(cur.affection);
    const leveledUp = nextTier.level > prevTier.level;
    persistAndNotify(`petBond:${pid}:${act}`, { immediateCloud: leveledUp });
    return {
      ok: true,
      bond: getPetBond(pid),
      leveledUp,
      prevLevel: prevTier.level,
      cooldownRemainingSec: 0,
    };
  }

  function interactPetBond(petId = '', action = 'pet', now = Date.now()) {
    const act = String(action || 'pet').trim();
    const preset =
      act === 'feed'
        ? { affectionDelta: 18, moodDelta: 22 }
        : act === 'trick'
          ? { affectionDelta: 12, moodDelta: 14 }
          : act === 'walk'
            ? { affectionDelta: 6, moodDelta: 8 }
            : { affectionDelta: 8, moodDelta: 10 };
    return updatePetBond(petId, { ...preset, action: act, now });
  }

  function getActivePetBonus() {
    const activePetId = profile.pets?.activePetId || '';
    if (!activePetId) {
      return {
        petId: '',
        level: 0,
        mood: 0,
        luckBonusPct: 0,
        luckMult: 1,
        discoveryRadiusBonus: 0,
        tierName: '未携宠',
      };
    }
    const bond = getPetBond(activePetId);
    // 心情 >= 40 发挥 100% 羁绊加成，否则发挥 50%
    const moodFactor = bond.mood >= 40 ? 1 : 0.5;
    const effLuckPct = Math.round(bond.luckBonusPct * moodFactor);
    const effRadius = Math.round(bond.discoveryRadiusBonus * moodFactor);
    return {
      petId: activePetId,
      level: bond.level,
      mood: bond.mood,
      luckBonusPct: effLuckPct,
      luckMult: Number((1 + effLuckPct / 100).toFixed(2)),
      discoveryRadiusBonus: effRadius,
      tierName: bond.tierName,
    };
  }

  // --- 8 处百里柳江航拍任务（Drone Photo Missions）---
  function getDroneMissionsState() {
    profile.droneMissions = hydrateDroneMissions(profile.droneMissions);
    const doneSet = new Set(profile.droneMissions.completedIds);
    const missions = DRONE_PHOTO_MISSIONS.map((def) => ({
      ...def,
      completed: doneSet.has(def.id),
      bestScore: profile.droneMissions.bestScores[def.id] || 0,
      completedAt: profile.droneMissions.completedAtById[def.id] || 0,
    }));
    return {
      missions,
      completedIds: [...profile.droneMissions.completedIds],
      completedCount: profile.droneMissions.completedIds.length,
      totalCount: DRONE_PHOTO_MISSIONS.length,
      bestScores: { ...profile.droneMissions.bestScores },
    };
  }

  function completeDroneMission(missionId, { score = 85, photoDataUrl = '', now = Date.now() } = {}) {
    const def = getDroneMissionDef(missionId);
    if (!def) {
      return { ok: false, error: '未找到该航拍任务', state: getDroneMissionsState() };
    }
    profile.droneMissions = hydrateDroneMissions(profile.droneMissions);
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const safeScore = Math.max(1, Math.min(100, Math.round(Number(score) || 85)));
    const isFirstClear = !profile.droneMissions.completedIds.includes(def.id);
    const prevBest = profile.droneMissions.bestScores[def.id] || 0;
    const isNewBest = safeScore > prevBest;
    if (isFirstClear) profile.droneMissions.completedIds.push(def.id);
    if (isNewBest) profile.droneMissions.bestScores[def.id] = safeScore;
    profile.droneMissions.completedAtById[def.id] = ts;

    let rewardCoins = 0;
    let rewardXp = 0;
    if (isFirstClear) {
      rewardCoins = def.rewardCoins;
      rewardXp = def.rewardXp;
    } else if (isNewBest) {
      rewardCoins = Math.round(def.rewardCoins * 0.25);
      rewardXp = Math.round(def.rewardXp * 0.3);
    }

    if (typeof photoDataUrl === 'string' && photoDataUrl.startsWith('data:image/')) {
      saveScenicPhoto({ title: `航拍 · ${def.title}`, district: def.district, dataUrl: photoDataUrl });
    }

    const prevLevel = Math.max(1, Math.floor(Number(profile.level) || 1));
    if (!isInfiniteCoins() && rewardCoins > 0) {
      profile.coins = Math.max(0, profile.coins + rewardCoins);
    }
    let milestonesUnlocked = [];
    if (rewardXp > 0) {
      const xpGain = Math.max(1, Math.round(rewardXp * liveEconomyConfig.globalXpMult));
      profile.xp = Math.max(0, Math.floor(Number(profile.xp) || 0)) + xpGain;
      profile.level = 1 + Math.floor(profile.xp / 200);
      if (profile.level > prevLevel) {
        milestonesUnlocked = applyLevelMilestonesInternal(prevLevel, profile.level);
      }
    }
    persistAndNotify(`droneMission:${def.id}`, { immediateCloud: isFirstClear || milestonesUnlocked.length > 0 });
    if (milestonesUnlocked.length > 0) {
      emitLevelMilestones(prevLevel, profile.level, milestonesUnlocked);
    }
    return {
      ok: true,
      missionId: def.id,
      mission: def,
      isFirstClear,
      isNewBest,
      score: safeScore,
      rewardCoins,
      rewardXp,
      milestonesUnlocked,
      coins: getCoins(),
      state: getDroneMissionsState(),
    };
  }

  // --- 水上环圈竞速 PB（Water Ring-Race PB）---
  function getWaterRaceState() {
    profile.waterRacePb = hydrateWaterRacePb(profile.waterRacePb);
    return hydrateWaterRacePb(profile.waterRacePb);
  }

  function recordWaterRaceResult({ craftId = '', timeSec = 0, ringsHit = 0, totalRings = 0, rewardCoins = 0, now = Date.now() } = {}) {
    profile.waterRacePb = hydrateWaterRacePb(profile.waterRacePb);
    const cid = typeof craftId === 'string' && craftId.trim() ? craftId.trim().slice(0, 32) : (profile.watercraft?.activeWatercraftId || 'kayak_neon');
    const sec = Number(timeSec);
    if (!Number.isFinite(sec) || sec <= 0 || sec >= 3600) {
      return { ok: false, error: '无效水上竞速成绩', state: getWaterRaceState(), coins: getCoins() };
    }
    const cleanSec = Math.round(sec * 100) / 100;
    const hits = Math.max(0, Math.floor(Number(ringsHit) || 0));
    const total = Math.max(hits, Math.floor(Number(totalRings) || 0));
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();

    const prevBest = profile.waterRacePb.bestTimeSec || 0;
    const isNewPb = prevBest <= 0 || cleanSec < prevBest;
    if (isNewPb) {
      profile.waterRacePb.bestTimeSec = cleanSec;
      profile.waterRacePb.bestCraftId = cid;
    }
    const prevCraftBest = profile.waterRacePb.bestByCraft[cid] || 0;
    const isCraftPb = prevCraftBest <= 0 || cleanSec < prevCraftBest;
    if (isCraftPb) {
      profile.waterRacePb.bestByCraft[cid] = cleanSec;
    }
    profile.waterRacePb.totalRuns += 1;
    profile.waterRacePb.totalRingsHit += hits;
    profile.waterRacePb.lastRun = {
      craftId: cid,
      timeSec: cleanSec,
      ringsHit: hits,
      totalRings: total,
      finishedAt: ts,
    };

    const reward = Math.max(0, Math.round(Number(rewardCoins) || 0));
    if (!isInfiniteCoins() && reward > 0) {
      profile.coins = Math.max(0, profile.coins + reward);
    }
    persistAndNotify(`waterRace:${cid}`, { immediateCloud: isNewPb });
    return {
      ok: true,
      isNewPb,
      isCraftPb,
      bestTimeSec: profile.waterRacePb.bestTimeSec,
      reward,
      coins: getCoins(),
      state: getWaterRaceState(),
    };
  }

  // --- 好友亲密度（Friend Intimacy）---
  function getFriendIntimacy(friendUserId = '') {
    profile.friendIntimacy = hydrateFriendIntimacy(profile.friendIntimacy);
    const fid = typeof friendUserId === 'string' ? friendUserId.trim() : '';
    if (fid) {
      const rec = profile.friendIntimacy.byFriend[fid] || { points: 0, interactions: 0, lastInteractAt: 0 };
      const tier = getFriendIntimacyTier(rec.points);
      return {
        friendUserId: fid,
        ...rec,
        ...tier,
      };
    }
    const byFriend = {};
    for (const [k, rec] of Object.entries(profile.friendIntimacy.byFriend)) {
      byFriend[k] = {
        friendUserId: k,
        ...rec,
        ...getFriendIntimacyTier(rec.points),
      };
    }
    return {
      byFriend,
      totalFriends: Object.keys(byFriend).length,
    };
  }

  function addFriendIntimacy(friendUserId, delta = 10, reason = '', now = Date.now()) {
    const fid = typeof friendUserId === 'string' ? friendUserId.trim().slice(0, 64) : '';
    if (!fid) return { ok: false, error: '无效好友编号', entry: null, leveledUp: false, prevLevel: 1 };
    profile.friendIntimacy = hydrateFriendIntimacy(profile.friendIntimacy);
    const cur = profile.friendIntimacy.byFriend[fid] || { points: 0, interactions: 0, lastInteractAt: 0 };
    const prevTier = getFriendIntimacyTier(cur.points);
    const gain = Math.max(1, Math.min(100, Math.round(Number(delta) || 10)));
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    cur.points = Math.min(99999, cur.points + gain);
    cur.interactions += 1;
    cur.lastInteractAt = ts;
    profile.friendIntimacy.byFriend[fid] = cur;
    const nextTier = getFriendIntimacyTier(cur.points);
    const leveledUp = nextTier.level > prevTier.level;
    const tag = reason ? `:${String(reason).slice(0, 20)}` : '';
    persistAndNotify(`friendIntimacy:${fid}${tag}`, { immediateCloud: leveledUp });
    return {
      ok: true,
      friendUserId: fid,
      entry: {
        friendUserId: fid,
        ...cur,
        ...nextTier,
      },
      leveledUp,
      prevLevel: prevTier.level,
    };
  }

  function resetProfile() {
    profile = createDefaultProfile();
    persistAndNotify('reset');
    return getProfile();
  }

  function setUnlockAll(on) {
    const next = Boolean(on);
    if (next === isUnlockAll) return isUnlockAll;
    isUnlockAll = next;
    const snap = cloneProfile();
    for (const fn of listeners) {
      try {
        fn(snap, { reason: 'unlockAll', unlockAll: isUnlockAll });
      } catch (err) {
        console.warn('[PlayerProgressStore] listener error:', err);
      }
    }
    return isUnlockAll;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // 启动时自动清理过期租赁
  pruneExpiredRentals();

  return {
    getProfile,
    isInitialized,
    getCoins,
    addCoins,
    spendCoins,
    addXp,
    getEarningsMultiplier,
    setLiveEconomyMultipliers,
    getLiveEconomyConfig,
    getFishingRareBonusPct,
    getCoupons,
    setCoupons,
    addCoupon,
    getSaveRevision,
    setSaveRevision,
    getNetWorthSummary,
    setIdentity,
    setDisplayName,
    recordFirstApartmentExit,
    updateAvatarLook,
    isVehicleUnlocked,
    getVehicleAccess,
    isRentalActive,
    getRentalRemainingMs,
    buyVehicle,
    pruneExpiredRentals,
    formatRemainingTime,
    getSchoolChalk,
    setSchoolChalk,
    isSchoolVisited,
    getVisitedSchools,
    visitSchool,
    getInventoryCount,
    buyItem,
    consumeItem,
    getNinebotMods,
    hasNinebotMod,
    buyOrToggleNinebotMod,
    getFishingState,
    saveFishingPractice,
    recordFishingCatch,
    buyPracticeTackle,
    getFishingPass,
    consumeFishingCast,
    getDay1State,
    setDay1State,
    getSpeedTrapBests,
    recordSpeedTrap,
    getBasketballBest,
    recordBasketballBest,
    getRingTossState,
    recordRingTossPlay,
    getRingTossStats,
    recordRingTossResult,
    hasTutorialSeen,
    markTutorialSeen,
    getAquariumCapacity,
    getAquariumFish,
    addAquariumFish,
    getFishCreel,
    moveAquariumFish,
    getDailyBounties,
    recordDailyBountyProgress,
    claimDailyBounty,
    getLevelMilestonesState,
    setActiveTitle,
    onLevelMilestone,
    getPetBond,
    updatePetBond,
    interactPetBond,
    getActivePetBonus,
    getDroneMissionsState,
    completeDroneMission,
    getWaterRaceState,
    recordWaterRaceResult,
    getFriendIntimacy,
    addFriendIntimacy,
    getLifeState,
    isMilestone1000Claimed,
    claimMilestone1000Gift,
    getFirstOuting,
    markFirstOuting,
    setFirstOutingDismissed,
    applyServerCoinSync,
    applyFishingReceipt,
    applyTradeResult,
    getTradePreview: () => readPreview(profile.tradePreview),
    getVehicleMods,
    buyOrEquipVehicleMod,
    getStallLevel,
    upgradeStallLevel,
    getOwnedPlates,
    getActivePlate,
    addOwnedPlate,
    equipPlate,
    getWardrobeOwned,
    hasWardrobeItem,
    getEquippedCosmetics,
    buyWardrobeItem,
    equipCosmetic,
    getPropertiesState,
    buyProperty,
    setPrimaryProperty,
    buyOrEquipHomeTheme,
    upgradeAquariumTier,
    buyHomeFurniture,
    setPropertyOpenForVisit,
    getSavedPhotos,
    earnScenicStamp,
    noteMoment,
    getSavingsPlan: () => profile.savingFor,
    setSavingsPlan,
    hasCityNote: id => profile.cityNotes.includes(id),
    getCityNotes: () => profile.cityNotes.slice(),
    getSpottedLandmarksCount: () => profile.scenicStamps.sights.length,
    saveScenicPhoto,
    deleteScenicPhoto,
    getPetsState,
    buyPet,
    setActivePet,
    renamePet,
    buyOrEquipPetAccessory,
    getDroneState,
    buyDrone,
    setActiveDrone,
    getWatercraftState,
    buyWatercraft,
    setActiveWatercraft,
    getFishingGearState,
    equipFishingGear,
    consumeFishingBait,
    getBuskingGearState,
    buyBuskingGear,
    equipBuskingGear,
    getSocialStats,
    recordSocialSpend,
    getRemoteCosmeticsPayload,
    getRemoteVehicleModsPayload,
    resetProfile,
    setUnlockAll,
    isUnlockAllMode: () => isUnlockAll,
    isCloudSaveBlockedByUnlockAll,
    setInfiniteCoins,
    isInfiniteCoins,
    formatCoins,
    getOwnedVehicleIds,
    getDisplayName,
    getDistinctFishCount,
    getRadarFoundCount,
    getStampedLandmarkCount,
    getCompletedSideQuestCount,
    getSpeedTrapCount,
    flushLocalStorage,
    flushGuestProgress() {
      // 游客不参与云端退出保存。只补写仍在 500ms 合并窗口内的变更。
      if (!cloud.uid && localWriteDirty) flushLocalStorage();
    },
    subscribe: onChange,
    onChange,
    hydrateFromServer,
    applyServerClampedProfile,
    clearForLogout,
    flushCloudSave,
    flushPendingCloudSave,
    getPendingCloudSave,
    saveNow: flushCloudSave,
    flushCloudSaveBeacon,
  };
}
