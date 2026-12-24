import { versionedDataUrl } from '../engine/BootSettings.js';
import { createStudioFishModel } from '../game/ExquisiteFishFactory.js';
import { captureStudioThumbnail } from './LiveStudioViewport.js';

// 首次打开图鉴或管理鱼缸时按需读取。缓存只有模型图片，不保存玩家的收藏、编号或重量。
let delivery;
export function loadFishThumbnails() {
  if (delivery) return delivery;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  delivery = fetch(versionedDataUrl('/public/data/fish-studio.json'), { signal: controller.signal })
    .then(async response => {
      if (!response.ok) throw new Error('Fish studio ' + response.status);
      const data = await response.json();
      return new Map(Object.entries(data).filter(([, url]) =>
        typeof url === 'string' && /^data:image[/]webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)));
    })
    .catch(() => {
      delivery = null;
      return new Map();
    })
    .finally(() => clearTimeout(timer));
  return delivery;
}

export function getFishStudioBackdropSpec(item, unlocked = true) {
  if (!unlocked) {
    return { backgroundColor: 0xc9dce8, darkBackdrop: false };
  }
  if (item?.rarity === 'boss') {
    return { backgroundColor: 0x0f2536, darkBackdrop: true };
  }
  if (item?.rarity === 'rare') {
    return { backgroundColor: 0xd4f7eb, darkBackdrop: false };
  }
  if (item?.rarity === 'curio') {
    return { backgroundColor: 0xfff1dc, darkBackdrop: false };
  }
  return { backgroundColor: 0xdcf2fb, darkBackdrop: false };
}

export function getFish3DThumbCacheKey(item, unlocked = true) {
  return `fish3d_studio_v1:${item?.id || 'unknown'}:${unlocked ? '1' : '0'}`;
}

export function captureFish3DThumb(engine, item, unlocked = true) {
  const renderer = engine?.renderer || (engine && typeof engine.render === 'function' ? engine : null);
  if (!renderer || typeof captureStudioThumbnail !== 'function') return null;
  const isCurio = item?.rarity === 'curio' || item?.artType === 'curio';
  const bgSpec = getFishStudioBackdropSpec(item, unlocked);
  const cacheKey = getFish3DThumbCacheKey(item, unlocked);
  try {
    return captureStudioThumbnail(
      renderer,
      () => createStudioFishModel(item, { unlocked, studioWater: false }),
      {
        cacheKey,
        width: 280,
        height: 168,
        backgroundColor: bgSpec.backgroundColor,
        darkBackdrop: bgSpec.darkBackdrop,
        azimuth: isCurio ? 0.52 : 0.14,
        elevation: isCurio ? 0.24 : 0.14,
        fov: 28,
        distMul: isCurio ? 1.02 : 0.94,
        fillRatio: 1.48,
        targetOffsetRatio: [0, 0.0, 0],
        groundAlign: false,
        groundShadow: false,
        disposeModel: true,
        quality: 0.88,
      }
    );
  } catch {
    return null;
  }
}
