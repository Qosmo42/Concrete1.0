// 居民档案的默认项、旧存档兼容和增量合并。数据库事务与钱包结算仍留在存储层。
import { STARTING_COINS } from '../src/game/EconomyCatalog.js';
import { readPlan } from '../src/game/PersonalPlans.js';
import { cityNotesSummary, journeyTitle, readCityNotes, mergeCityNotes } from '../src/game/CityNotes.js';
import { mergeScenicStamps, readScenicStamps } from '../src/game/ScenicStamps.js';

export const AUTHOR_INFINITE_COINS = 999999999;
export const REMOVED_PLAYER_VEHICLE_IDS = Object.freeze(['ebike', 'taxi', 'liujiangbus', 'chenglongt7']);
const REMOVED_PLAYER_VEHICLE_SET = new Set(REMOVED_PLAYER_VEHICLE_IDS);

export function sanitizeSavedVehicleId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || REMOVED_PLAYER_VEHICLE_SET.has(trimmed)) return null;
  return trimmed;
}

export function sanitizeSavedMode(rawMode, rawVehicleId) {
  const mode = typeof rawMode === 'string' && rawMode.length > 0 ? rawMode.slice(0, 32) : 'foot';
  if (typeof rawVehicleId === 'string' && REMOVED_PLAYER_VEHICLE_SET.has(rawVehicleId.trim())) {
    return 'foot';
  }
  return mode;
}

export function sanitizeProfileVehicles(unlockedVehicles, rentals) {
  const cleanUnlocked = ['ninebot'];
  const seen = new Set(cleanUnlocked);
  if (Array.isArray(unlockedVehicles)) {
    for (const vid of unlockedVehicles) {
      if (typeof vid !== 'string') continue;
      const clean = vid.trim();
      if (!clean || REMOVED_PLAYER_VEHICLE_SET.has(clean) || seen.has(clean)) continue;
      seen.add(clean);
      cleanUnlocked.push(clean);
    }
  }
  const cleanRentals = {};
  if (rentals && typeof rentals === 'object' && !Array.isArray(rentals)) {
    for (const [vid, rec] of Object.entries(rentals)) {
      if (REMOVED_PLAYER_VEHICLE_SET.has(vid)) continue;
      cleanRentals[vid] = rec;
    }
  }
  return { unlockedVehicles: cleanUnlocked, rentals: cleanRentals };
}

export function createDefaultProfile(residentNo) {
  return {
    initialized: false,
    hasExitedApartment: false,
    name: '',
    gender: 'male',
    avatarLook: {},
    idCard: {
      residentNo,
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
    vehicleMods: {},
    ownedPlates: [],
    activePlates: {},
    wardrobeOwned: [],
    equippedCosmetics: {
      outfit: '',
      backpack: '',
      handheld: '',
      summonVfx: '',
      titleFrame: '',
      chatBubble: '',
      friendCard: '',
    },
    pets: { owned: [], activePetId: '', customNames: {}, accessory: 'none', ownedAccessories: ['none'] },
    drone: { owned: [], activeDroneId: '' },
    properties: {
      owned: ['apt_1802'],
      primaryId: 'apt_1802',
      themeByProperty: { apt_1802: 'native_oak' },
      ownedThemes: ['native_oak'],
      aquariumTier: 'tank_8',
      ownedAquariums: ['tank_8'],
      ownedFurniture: [],
      openForVisit: false,
      luxuryLikes: 0,
    },
    watercraft: { owned: [], activeWatercraftId: '' },
    fishingGear: { ownedRods: [], activeRodId: '', hasSonar: false, activeBaitId: '', baits: {} },
    buskingGear: { owned: [], activeInstrumentId: '', activeStageId: '' },
    ownedShops: [],
    socialStats: {
      generosityTotal: 0,
      fireworksSpent: 0,
      screensSpent: 0,
      redPacketsSent: 0,
      redPacketsClaimed: 0,
      otherworldSummons: 0,
      homePartyVisits: 0,
    },
    savedPhotos: [],
    scenicStamps: readScenicStamps(null),
    cityNotes: [],
    savingFor: '',
    life: {
      lease1802Signed: true,
      leaseSignedAt: 0,
      leaseTargetCoins: 1500,
      lifeStage: 2,
      bio: '',
      homeSchool: '',
      title: '柳州新市民',
      openingSeen: false,
    },
    firstOuting: {
      rodeNinebot: false,
      rodeMonorail: false,
      playedFengqing: false,
      dismissed: false,
    },
    dailyBounties: {
      dateKey: '',
      progressById: {},
      claimedIds: [],
    },
    levelMilestones: {
      claimedLevels: [],
      unlockedTitles: ['柳州新市民'],
    },
    treasureArchive: {
      entries: {},
    },
    droneMissions: {
      completedIds: [],
      bestScores: {},
      completedAtById: {},
    },
    petBond: {
      byPet: {},
    },
    waterRacePb: {
      bestTimeSec: 0,
      bestCraftId: '',
      bestByCraft: {},
      totalRuns: 0,
      totalRingsHit: 0,
      lastRun: null,
    },
    friendIntimacy: {
      byFriend: {},
    },
  };
}

function keepEarnedTitle(profile) {
  const title = journeyTitle(profile.life?.title);
  if (title && !cityNotesSummary(profile.cityNotes).titles.includes(title)) {
    profile.life = { ...profile.life, title: '柳州新市民' };
  }
}

export function normalizeProfile(rawProfile, residentNo, author = false) {
  const base = createDefaultProfile(residentNo);
  const src = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
  const mergedIdCard = {
    ...base.idCard,
    ...(src.idCard && typeof src.idCard === 'object' ? src.idCard : {}),
    residentNo,
  };
  if (!mergedIdCard.apartmentRoom) {
    mergedIdCard.apartmentRoom = '柳江湾景公寓 1802 室';
  }
  const cleanedVehicles = sanitizeProfileVehicles(
    Array.isArray(src.unlockedVehicles) ? src.unlockedVehicles : base.unlockedVehicles,
    src.rentals
  );
  const scenicStamps = readScenicStamps(src.scenicStamps, src.savedPhotos);
  const merged = {
    ...base,
    ...src,
    idCard: mergedIdCard,
    unlockedVehicles: cleanedVehicles.unlockedVehicles,
    rentals: cleanedVehicles.rentals,
    hasExitedApartment: src.hasExitedApartment === true,
    scenicStamps,
    cityNotes: readCityNotes(src.cityNotes, scenicStamps),
    savingFor: readPlan(src.savingFor),
  };
  keepEarnedTitle(merged);
  if (author) {
    merged.coins = AUTHOR_INFINITE_COINS;
  }
  return merged;
}

export function mergeProfile(prevProfile, incomingPatch, residentNo, author = false) {
  const prev = normalizeProfile(prevProfile, residentNo, author);
  if (!incomingPatch || typeof incomingPatch !== 'object') {
    return prev;
  }
  const incomingIdCard = incomingPatch.idCard && typeof incomingPatch.idCard === 'object' ? incomingPatch.idCard : {};
  const mergedIdCard = {
    ...(prev.idCard || {}),
    ...incomingIdCard,
    // 强制锁定服务端签发的唯一居民编号，严禁客户端篡改
    residentNo,
  };
  // 防止 sendBeacon 为满足 64KB 上限裁剪 photoDataUrl 时意外清空已保存的证件照
  if (!mergedIdCard.photoDataUrl && prev.idCard?.photoDataUrl) {
    mergedIdCard.photoDataUrl = prev.idCard.photoDataUrl;
  }
  if (!mergedIdCard.apartmentRoom) {
    mergedIdCard.apartmentRoom = '柳江湾景公寓 1802 室';
  }
  const cleanedVehicles = sanitizeProfileVehicles(
    Array.isArray(incomingPatch.unlockedVehicles) ? incomingPatch.unlockedVehicles : prev.unlockedVehicles,
    incomingPatch.rentals !== undefined ? incomingPatch.rentals : prev.rentals
  );
  const merged = {
    ...prev,
    ...incomingPatch,
    idCard: mergedIdCard,
    unlockedVehicles: cleanedVehicles.unlockedVehicles,
    rentals: cleanedVehicles.rentals,
    hasExitedApartment: prev.hasExitedApartment === true || incomingPatch.hasExitedApartment === true,
    scenicStamps: mergeScenicStamps(prev.scenicStamps, incomingPatch.scenicStamps),
    cityNotes: mergeCityNotes(prev.cityNotes, incomingPatch.cityNotes),
    savingFor: incomingPatch.savingFor === undefined ? prev.savingFor : readPlan(incomingPatch.savingFor),
  };
  keepEarnedTitle(merged);
  if (author) {
    merged.coins = AUTHOR_INFINITE_COINS;
  }
  return merged;
}
