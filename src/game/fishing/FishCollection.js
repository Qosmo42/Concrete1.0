import { CATALOG_BY_ID } from './FishCatalog.js';
import { getAquariumMaxSlots } from '../EconomyCatalog.js';

// id 是鱼种，catchId 才是一尾鱼。鱼缸与鱼护之间移动同一条记录，不能按品种合并。
export const CREEL_SIZE = 24;

export function specimen(raw, fallbackId) {
  const id = typeof raw?.id === 'string' ? raw.id.trim().slice(0, 40) : '';
  const item = CATALOG_BY_ID.get(id);
  if (!id || (item?.rarity || raw.rarity) === 'curio') return null;
  let colorHex = raw.colorHex;
  if (Number.isFinite(colorHex)) colorHex = '#' + (colorHex & 0xffffff).toString(16).padStart(6, '0');
  if (!/^#[0-9a-f]{6}$/i.test(colorHex)) colorHex = item?.colors[0] || '#f59e0b';
  return {
    id,
    catchId: typeof raw.catchId === 'string' && /^[a-zA-Z0-9:_-]{1,80}$/.test(raw.catchId) ? raw.catchId : fallbackId,
    name: item?.name || String(raw.name || '柳江鱼').trim().slice(0, 24),
    rarity: item?.rarity || (['rare', 'boss'].includes(raw.rarity) ? raw.rarity : 'common'),
    colorHex,
    weightKg: Number.isFinite(+raw.weightKg) ? Math.round(Math.min(500, Math.max(0, +raw.weightKg)) * 100) / 100 : 0,
  };
}

export function readCollection(profile) {
  const capacity = getAquariumMaxSlots(profile?.properties?.aquariumTier);
  const aquariumFish = [];
  const fishCreel = [];
  const keys = new Set();
  function read(list, display) {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length && i < 48; i++) {
      const fish = specimen(list[i], (display ? 'old:' : 'net:') + i);
      if (!fish || keys.has(fish.catchId)) continue;
      keys.add(fish.catchId);
      if (display && aquariumFish.length < capacity) aquariumFish.push(fish);
      else if (fishCreel.length < CREEL_SIZE) fishCreel.push(fish);
    }
  }
  read(profile?.aquariumFish, true);
  read(profile?.fishCreel, false);
  // 旧图鉴允许把每种鱼的最佳记录重新上缸。只迁移一次，不从累计钓获虚增活鱼数。
  if (!Array.isArray(profile?.fishCreel)) {
    const displayed = new Set([...aquariumFish, ...fishCreel].map(f => f.id));
    for (const [id, weightKg] of Object.entries(profile?.fishing?.bestWeightById || {})) {
      if (fishCreel.length >= CREEL_SIZE) break;
      if (displayed.has(id) || !CATALOG_BY_ID.has(id) || !(weightKg > 0)) continue;
      const fish = specimen({ id, weightKg }, 'record:' + id);
      if (fish && !keys.has(fish.catchId)) fishCreel.push(fish);
    }
  }
  return { aquariumFish, fishCreel };
}

export function retainFish(profile, raw) {
  const fish = specimen(raw);
  if (!fish?.catchId) return { ok: false, error: '没有可收藏的活鱼' };
  if ([...profile.aquariumFish, ...profile.fishCreel].some(f => f.catchId === fish.catchId)) {
    return { ok: false, error: '这尾鱼已经收藏' };
  }
  const inAquarium = profile.aquariumFish.length < getAquariumMaxSlots(profile.properties?.aquariumTier);
  if (!inAquarium && profile.fishCreel.length >= CREEL_SIZE) return { ok: false, error: '鱼缸、鱼护已满，请先腾出空位' };
  (inAquarium ? profile.aquariumFish : profile.fishCreel).push(fish);
  return { ok: true, inAquarium, added: true, entry: { ...fish } };
}

// 满缸时需明确选中要交换的两尾，绝不按估价自动挤走旧鱼。
export function moveSpecimen(profile, catchId, destination, swapId = '') {
  const toTank = destination === 'tank';
  const source = toTank || destination === 'release' ? profile.fishCreel : profile.aquariumFish;
  const dest = toTank ? profile.aquariumFish : profile.fishCreel;
  const idx = source.findIndex(f => f.catchId === catchId);
  if (idx < 0 || !['tank', 'creel', 'release'].includes(destination)) return { ok: false, error: '鱼的位置已变更，请重新选择' };
  const cap = toTank ? getAquariumMaxSlots(profile.properties?.aquariumTier) : CREEL_SIZE;
  if (destination === 'release') {
    source.splice(idx, 1);
  } else if (swapId) {
    const swap = dest.findIndex(f => f.catchId === swapId);
    if (swap < 0) return { ok: false, error: '要交换的鱼已移走' };
    [source[idx], dest[swap]] = [dest[swap], source[idx]];
  } else {
    if (dest.length >= cap) return { ok: false, error: toTank ? '鱼缸已满，请选一尾交换' : '鱼护已满，请先交换或放流' };
    dest.push(source.splice(idx, 1)[0]);
  }
  return { ok: true, inAquarium: toTank, removed: !toTank };
}

export function fishSignature(tier, fish) {
  return tier + '|' + JSON.stringify(fish.map(f => [f?.catchId, f?.id, f?.name, f?.rarity, f?.weightKg, f?.colorHex]));
}

