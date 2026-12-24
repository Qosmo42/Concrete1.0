import * as THREE from 'three';
import {
  markShared,
  mergeWithVertexColors,
  getOrCreateCached,
} from '../player/ProceduralAssetUtils.js';
import {
  createScaledCanvas2D,
  optimizeStaticCanvasTexture,
} from '../map/MapTextureUtils.js';

/**
 * 网上柳州 · 精雕 3D 活体鱼获、柳江盲盒微缩实物与 2D 水族图鉴插画工坊 (ExquisiteFishFactory)
 *
 * 导出契约：
 * 1. createExquisiteCatchActor(item, opts = { scale: 1, mode: 'showcase' | 'aquarium' })
 *    -> { group: THREE.Group, update(dt, animOpts = { swimSpeed: 1, excited: 0, flop: 0 }), dispose() }
 *    朝向规范：鱼类吻部朝 +X、尾部朝 -X、背鳍朝 +Y、左右鱼身沿 +/-Z；盲盒正面朝 +Z、顶面朝 +Y。
 * 2. renderExquisiteFishThumbDataUrl(item, unlocked = true)
 *    -> 280x168 精绘水下棚拍风 2D Canvas PNG DataURL（按 id + unlocked 缓存）
 * 3. resolveAquariumFishItem(raw)
 *    -> 将存档中的精简 aquariumFish 条目解析为完整物种外观档案（兼容全部 30 项图鉴与未知鱼种）
 *
 * 性能与碰撞规范：
 * - 0 动态光源，全部网格 castShadow = false、receiveShadow = false、userData.obstacle = false
 * - 全部高清 CanvasTexture 贴图与静态共用几何按品种安全缓存（markShared），dispose() 仅释放实例私有几何/材质
 * - 每帧 update() 零内存分配，实时驱动流线鱼脊 S 波摆尾、丝绸透明鳍波浪、双胸鳍划水与鱼眼/须微动
 */

// ============================================================================
// 1. 全量 30 项柳江物种与盲盒精雕工艺档案（内置查找表，零循环依赖）
// ============================================================================

const SPECIES_PROFILES = Object.freeze({
  // --- 10 常见河鲜 ---
  fish_crucian: {
    name: '柳江野生鲫鱼',
    rarity: 'common',
    artType: 'carp',
    colors: ['#7aa4c4', '#eef5fa', '#4d7390'],
    bodyClass: 'deepCarp',
    pattern: 'silverScale',
    eyeIris: '#e5d49c',
    metallic: 0.28,
    roughness: 0.24,
    finScale: 1.0,
    scaleSize: 1.0,
  },
  fish_whitebait: {
    name: '江心白条鱼',
    rarity: 'common',
    artType: 'longfish',
    colors: ['#9cc9e8', '#f5fbff', '#5c8cb0'],
    bodyClass: 'slender',
    pattern: 'mirrorStripe',
    eyeIris: '#e0f4ff',
    metallic: 0.36,
    roughness: 0.2,
    finScale: 0.9,
    scaleSize: 0.72,
  },
  fish_grass_carp: {
    name: '柳江青草鱼',
    rarity: 'common',
    artType: 'carp',
    colors: ['#5a8f69', '#e3efe4', '#396347'],
    bodyClass: 'streamCarp',
    pattern: 'emeraldNet',
    eyeIris: '#d9c582',
    metallic: 0.22,
    roughness: 0.26,
    finScale: 1.02,
    scaleSize: 1.12,
  },
  fish_silver_carp: {
    name: '胖头白鲢',
    rarity: 'common',
    artType: 'carp',
    colors: ['#8ea8ba', '#f3f7fa', '#637a8a'],
    bodyClass: 'bighead',
    pattern: 'mistSilver',
    eyeIris: '#dce8f0',
    metallic: 0.32,
    roughness: 0.22,
    finScale: 0.96,
    scaleSize: 0.78,
  },
  fish_tilapia: {
    name: '暖水罗非鱼',
    rarity: 'common',
    artType: 'carp',
    colors: ['#6b7d8c', '#dfe8ef', '#c96f4b'],
    bodyClass: 'deepCarp',
    pattern: 'tilapiaBars',
    eyeIris: '#e8b382',
    metallic: 0.2,
    roughness: 0.26,
    finScale: 1.08,
    finAccent: '#e27452',
    scaleSize: 1.0,
  },
  fish_loach: {
    name: '滩涂花泥鳅',
    rarity: 'common',
    artType: 'longfish',
    colors: ['#8c7251', '#dfd3be', '#594732'],
    bodyClass: 'loach',
    pattern: 'loachSpots',
    eyeIris: '#d9b974',
    metallic: 0.14,
    roughness: 0.22,
    finScale: 0.85,
    barbels: 'short',
    tailStyle: 'rounded',
    scaleSize: 0.6,
  },
  fish_river_shrimp: {
    name: '柳江透明青虾',
    rarity: 'common',
    artType: 'shrimp',
    colors: ['#74c7b8', '#d6f5ef', '#389989'],
    bodyClass: 'shrimp',
    pattern: 'shrimpJade',
    eyeIris: '#14181f',
    metallic: 0.18,
    roughness: 0.18,
  },
  fish_field_snail: {
    name: '螺蛳粉原味田螺王',
    rarity: 'common',
    artType: 'snail',
    colors: ['#566d52', '#95ad88', '#3e4f3b'],
    bodyClass: 'snail',
    pattern: 'snailMoss',
    eyeIris: '#ccf73a',
    metallic: 0.12,
    roughness: 0.3,
  },
  fish_dace: {
    name: '漓柳银鲴鱼',
    rarity: 'common',
    artType: 'carp',
    colors: ['#79b4c9', '#eff8fc', '#4e8ea6'],
    bodyClass: 'streamCarp',
    pattern: 'aquaLateral',
    eyeIris: '#d2eef8',
    metallic: 0.34,
    roughness: 0.21,
    finScale: 0.98,
    scaleSize: 0.9,
  },
  fish_mud_carp: {
    name: '岭南土鲮鱼',
    rarity: 'common',
    artType: 'carp',
    colors: ['#58948e', '#e2f4f2', '#2f6963'],
    bodyClass: 'streamCarp',
    pattern: 'mudCarpSpot',
    eyeIris: '#bfeae4',
    metallic: 0.28,
    roughness: 0.24,
    finScale: 1.04,
    scaleSize: 0.96,
  },

  // --- 8 珍稀江产 ---
  fish_yellow_catfish: {
    name: '柳江黄骨鱼',
    rarity: 'rare',
    artType: 'catfish',
    colors: ['#f0b429', '#fff2c2', '#b7791f'],
    bodyClass: 'catfish',
    pattern: 'goldCatfish',
    eyeIris: '#ffe278',
    metallic: 0.34,
    roughness: 0.2,
    finScale: 1.06,
    barbels: 'long',
    scaleless: true,
    emissiveBoost: 0.08,
  },
  fish_mandarin: {
    name: '桃花桂花鳜鱼',
    rarity: 'rare',
    artType: 'carp',
    colors: ['#c49a45', '#f7ecc8', '#4a5d3f'],
    bodyClass: 'mandarin',
    pattern: 'mandarinTiger',
    eyeIris: '#f2b84b',
    metallic: 0.2,
    roughness: 0.26,
    finScale: 1.15,
    tailStyle: 'rounded',
    scaleSize: 0.82,
    emissiveBoost: 0.06,
  },
  fish_bamboo_fish: {
    name: '柳江竹鱼',
    rarity: 'rare',
    artType: 'carp',
    colors: ['#34a88f', '#d9f7ef', '#1a6e5c'],
    bodyClass: 'streamCarp',
    pattern: 'jadeBamboo',
    eyeIris: '#a4f5e0',
    metallic: 0.32,
    roughness: 0.22,
    finScale: 1.1,
    scaleSize: 1.04,
    emissiveBoost: 0.08,
  },
  fish_sesame_sword: {
    name: '芝麻剑斑鳠',
    rarity: 'rare',
    artType: 'catfish',
    colors: ['#6e7885', '#dce2ea', '#2f3742'],
    bodyClass: 'catfish',
    pattern: 'sesameDots',
    eyeIris: '#c9d7e6',
    metallic: 0.3,
    roughness: 0.22,
    finScale: 1.04,
    barbels: 'long',
    scaleless: true,
    emissiveBoost: 0.05,
  },
  fish_red_eye: {
    name: '红眼鳟江鱼',
    rarity: 'rare',
    artType: 'longfish',
    colors: ['#7cb8d4', '#f2f9fc', '#e6495c'],
    bodyClass: 'slender',
    pattern: 'redEyeRim',
    eyeIris: '#ff3b57',
    metallic: 0.36,
    roughness: 0.2,
    finScale: 1.06,
    finAccent: '#ff5268',
    scaleSize: 0.88,
    emissiveBoost: 0.07,
  },
  fish_river_eel: {
    name: '暗礁花鳗鲡',
    rarity: 'rare',
    artType: 'eel',
    colors: ['#3f5568', '#c6d6e3', '#1f2e3d'],
    bodyClass: 'eel',
    pattern: 'eelMarble',
    eyeIris: '#b4d6e8',
    metallic: 0.22,
    roughness: 0.19,
    finScale: 1.0,
    scaleless: true,
    tailStyle: 'ribbon',
    emissiveBoost: 0.05,
  },
  fish_softshell: {
    name: '野生柳江甲鱼',
    rarity: 'rare',
    artType: 'turtle',
    colors: ['#4b694f', '#92ad8e', '#324a36'],
    bodyClass: 'turtle',
    pattern: 'turtleShell',
    eyeIris: '#d9c878',
    metallic: 0.14,
    roughness: 0.28,
  },
  fish_jade_perch: {
    name: '翠鳞石斑鲈',
    rarity: 'rare',
    artType: 'carp',
    colors: ['#00b894', '#e0faf2', '#0b6e5b'],
    bodyClass: 'deepCarp',
    pattern: 'jadePerch',
    eyeIris: '#7ff7da',
    metallic: 0.34,
    roughness: 0.21,
    finScale: 1.12,
    scaleSize: 0.95,
    emissiveBoost: 0.1,
  },

  // --- 3 传说鱼王 ---
  boss_gold_catfish: {
    name: '黄金柳江巨鲶',
    rarity: 'boss',
    artType: 'catfish',
    colors: ['#f59e0b', '#fff6c2', '#ccf73a'],
    bodyClass: 'bossCatfish',
    pattern: 'bossGoldCatfish',
    eyeIris: '#fff07a',
    metallic: 0.46,
    roughness: 0.18,
    finScale: 1.28,
    finAccent: '#ffe56b',
    barbels: 'royal',
    scaleless: true,
    royalCrest: true,
    emissiveBoost: 0.2,
    emissiveColor: '#f59e0b',
  },
  boss_crimson_carp: {
    name: '赤鳞江王鲤',
    rarity: 'boss',
    artType: 'koi',
    colors: ['#ff4d5a', '#fff0e6', '#f59e0b'],
    bodyClass: 'koi',
    pattern: 'koiKohaku',
    eyeIris: '#ffd27a',
    metallic: 0.28,
    roughness: 0.2,
    finScale: 1.42,
    finAccent: '#ff7048',
    tailStyle: 'veil',
    barbels: 'koi',
    royalCrest: true,
    scaleSize: 1.05,
    emissiveBoost: 0.18,
    emissiveColor: '#ff5c4a',
  },
  boss_neon_koi: {
    name: '霓虹锦鲤王',
    rarity: 'boss',
    artType: 'koi',
    colors: ['#ffffff', '#e0f7ff', '#ccf73a'],
    bodyClass: 'koi',
    pattern: 'koiSankeNeon',
    eyeIris: '#8ef9ff',
    metallic: 0.34,
    roughness: 0.18,
    finScale: 1.46,
    finAccent: '#6df5e8',
    tailStyle: 'veil',
    barbels: 'koi',
    royalCrest: true,
    scaleSize: 1.05,
    emissiveBoost: 0.24,
    emissiveColor: '#56e8d4',
  },

  // --- 9 柳江奇趣盲盒 ---
  curio_bike_bell: {
    name: '青苔共享单车车铃',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#38bdf8', '#4ade80', '#ccf73a'],
  },
  curio_nokia_brick: {
    name: '泡水诺基亚砖头机',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#24344d', '#b9e38c', '#dce5ef'],
  },
  curio_luosifen_pack: {
    name: '防水未拆封螺蛳粉',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#ff4d5a', '#ccf73a', '#f59e0b'],
  },
  curio_dongmen_coin: {
    name: '东门旧铜钱',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#d99b38', '#00b894', '#b47a24'],
  },
  curio_drift_bottle: {
    name: '神秘柳江漂流瓶',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#7dd3fc', '#fff8dc', '#ff4d5a'],
  },
  curio_wuling_keychain: {
    name: '五菱绝版钥匙扣',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#14181f', '#ff4d5a', '#ccf73a'],
  },
  curio_cassette_tape: {
    name: '1998 柳州夜市金曲磁带',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#14181f', '#ccf73a', '#ffffff'],
  },
  curio_yaobu_shard: {
    name: '窑埠古窑青釉茶杯',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#52c4a8', '#d8f8ee', '#14181f'],
  },
  curio_neon_lantern: {
    name: '漂流祈福电子河灯',
    rarity: 'curio',
    artType: 'curio',
    colors: ['#ff8ec4', '#00b894', '#ccf73a'],
  },
});

const RARITY_DEFAULT_COLORS = Object.freeze({
  boss: ['#ff5a5f', '#fff4e6', '#f59e0b'],
  rare: ['#12b896', '#e2faf4', '#0c7863'],
  curio: ['#38bdf8', '#fff4dc', '#ccf73a'],
  common: ['#6ba4c8', '#eef6fc', '#437394'],
});

// ============================================================================
// 2. 颜色与缓存工具（安全兼容 Node 无 DOM 环境）
// ============================================================================

const TEX_CACHE = new Map();
const GEO_CACHE = new Map();
const THUMB_CACHE = new Map();

function makeCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

/** 面向 3D 静态鱼体/盲盒贴图：PC 保持 1.0 原生画质，移动端/微信 H5 自动 0.5× 省 75% 显存 */
function makeScaledTextureCanvas(w, h) {
  const scaled = createScaledCanvas2D(w, h);
  if (scaled && scaled.canvas && scaled.ctx) return scaled;
  const canvas = makeCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function finalizeStaticFishTexture(tex, opts = {}) {
  return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: false, ...opts }));
}

function makeFallbackTexture(hex = 0x6ba4c8, alpha = 255) {
  const col = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(col.r * 255),
    Math.round(col.g * 255),
    Math.round(col.b * 255),
    alpha,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(tex);
}

function toHexCss(val, fallback = '#6ba4c8') {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `#${(val >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
  }
  if (typeof val === 'string' && val.trim()) {
    const s = val.trim();
    if (s.startsWith('#')) return s;
    if (/^0x/i.test(s)) return `#${s.slice(2).padStart(6, '0').slice(-6)}`;
    if (/^[0-9a-f]{6}$/i.test(s)) return `#${s}`;
    return s;
  }
  return fallback;
}

function hexToInt(val, fallback = 0x6ba4c8) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const clean = val.trim().replace(/^#|^0x/i, '');
    const parsed = Number.parseInt(clean, 16);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function mixHex(hexA, hexB, t) {
  const a = new THREE.Color(hexToInt(hexA, 0x6ba4c8));
  const b = new THREE.Color(hexToInt(hexB, 0xffffff));
  a.lerp(b, THREE.MathUtils.clamp(t, 0, 1));
  return `#${a.getHexString()}`;
}

function rgbaStr(hex, alpha) {
  const c = new THREE.Color(hexToInt(hex, 0xffffff));
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'fish');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 将任意鱼获对象或 1802 鱼缸精简记录解析为完整的高精物种档案。
 * 支持：{ id, name, rarity, artType, colors, colorHex, weightKg }
 */
export function resolveAquariumFishItem(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : '';
  const preset = id ? SPECIES_PROFILES[id] : null;
  if (preset) {
    return {
      ...preset,
      id,
      name: src.name || preset.name,
      rarity: src.rarity || preset.rarity,
      artType: src.artType || preset.artType,
      colors: Array.isArray(src.colors) && src.colors.length >= 3 ? src.colors : preset.colors,
      weightKg: Number.isFinite(Number(src.weightKg)) ? Number(src.weightKg) : undefined,
    };
  }

  const rarity = src.rarity || 'common';
  const baseDefaults = RARITY_DEFAULT_COLORS[rarity] || RARITY_DEFAULT_COLORS.common;
  const primary = src.colorHex != null
    ? toHexCss(src.colorHex, baseDefaults[0])
    : Array.isArray(src.colors) && src.colors[0]
      ? toHexCss(src.colors[0], baseDefaults[0])
      : baseDefaults[0];
  const belly = Array.isArray(src.colors) && src.colors[1]
    ? toHexCss(src.colors[1], mixHex(primary, '#f8fcff', 0.78))
    : mixHex(primary, '#f8fcff', 0.78);
  const accent = Array.isArray(src.colors) && src.colors[2]
    ? toHexCss(src.colors[2], mixHex(primary, '#1c3548', 0.36))
    : mixHex(primary, '#1c3548', 0.36);

  const artType = src.artType || (rarity === 'boss' ? 'koi' : rarity === 'curio' ? 'curio' : 'carp');
  return {
    id: id || `custom_${primary.replace('#', '')}_${rarity}`,
    name: src.name || '柳江灵鱼',
    rarity,
    artType,
    colors: [primary, belly, accent],
    bodyClass: artType === 'koi' ? 'koi' : artType === 'catfish' ? 'catfish' : artType === 'longfish' ? 'slender' : artType === 'eel' ? 'eel' : 'deepCarp',
    pattern: rarity === 'boss' ? 'koiKohaku' : 'silverScale',
    eyeIris: rarity === 'boss' ? '#ffe078' : '#ddebf4',
    metallic: rarity === 'boss' ? 0.34 : 0.26,
    roughness: 0.22,
    finScale: rarity === 'boss' ? 1.32 : 1.04,
    tailStyle: rarity === 'boss' ? 'veil' : 'forked',
    scaleSize: 1.0,
    emissiveBoost: rarity === 'boss' ? 0.16 : 0.05,
    weightKg: Number.isFinite(Number(src.weightKg)) ? Number(src.weightKg) : undefined,
  };
}

// ============================================================================
// 3. 高精程序化 CanvasTexture 生成器（鱼身鳞片花纹 + 凸凹微纹理 + 丝绸透明鳍脉）
// ============================================================================

function getFishBodyTexture(profile) {
  const cacheKey = `body_tex_v2_${profile.id}_${(profile.colors || []).join('_')}`;
  return getOrCreateCached(TEX_CACHE, cacheKey, () => {
    const W = 512;
    const H = 256;
    const target = makeScaledTextureCanvas(W, H);
    if (!target) return makeFallbackTexture(hexToInt(profile.colors?.[0], 0x6ba4c8));
    const { canvas, ctx: g } = target;
    const c0 = toHexCss(profile.colors?.[0], '#6ba4c8'); // 主体/中背色
    const c1 = toHexCss(profile.colors?.[1], '#eef7ff'); // 腹部柔白/高光
    const c2 = toHexCss(profile.colors?.[2], '#335d7a'); // 深脊/斑纹/装饰色
    const dorsalDeep = mixHex(c0, '#10202e', 0.42);
    const dorsalMid = mixHex(c0, c2, 0.24);
    const flankGlow = mixHex(c0, c1, 0.34);
    const bellyPure = mixHex(c1, '#ffffff', 0.35);

    // 1) 背腹自然过渡基底（canvas y=0 为背脊，y=H 为腹部；x=0 为尾柄，x=W 为吻部）
    const baseGrad = g.createLinearGradient(0, 0, 0, H);
    if (profile.pattern === 'koiKohaku') {
      // 红白/落霞江王鲤：瓷白珠光基底 + 暖金淡晕
      baseGrad.addColorStop(0, '#fff7ee');
      baseGrad.addColorStop(0.28, '#fffaf5');
      baseGrad.addColorStop(0.68, '#fff2e6');
      baseGrad.addColorStop(1, '#f8e6d8');
    } else if (profile.pattern === 'koiSankeNeon') {
      // 霓虹锦鲤王：冰瓷珠白 + 青碧虹彩过渡
      baseGrad.addColorStop(0, '#eefaff');
      baseGrad.addColorStop(0.32, '#ffffff');
      baseGrad.addColorStop(0.72, '#e6f7ff');
      baseGrad.addColorStop(1, '#d9f0fa');
    } else if (profile.pattern === 'goldCatfish' || profile.pattern === 'bossGoldCatfish') {
      // 黄骨鱼 / 黄金巨鲶：流金缎面金属质感
      baseGrad.addColorStop(0, mixHex(c0, '#6e4506', 0.48));
      baseGrad.addColorStop(0.26, c0);
      baseGrad.addColorStop(0.54, mixHex(c0, c1, 0.42));
      baseGrad.addColorStop(0.8, c1);
      baseGrad.addColorStop(1, '#fff9df');
    } else {
      baseGrad.addColorStop(0, dorsalDeep);
      baseGrad.addColorStop(0.22, dorsalMid);
      baseGrad.addColorStop(0.46, c0);
      baseGrad.addColorStop(0.68, flankGlow);
      baseGrad.addColorStop(0.86, c1);
      baseGrad.addColorStop(1, bellyPure);
    }
    g.fillStyle = baseGrad;
    g.fillRect(0, 0, W, H);

    // 2) 中段侧身柔和珠光虹彩高光带（让鱼身在光线中显出立体流光）
    const iridGrad = g.createLinearGradient(0, H * 0.25, 0, H * 0.76);
    iridGrad.addColorStop(0, 'rgba(255,255,255,0)');
    iridGrad.addColorStop(0.42, rgbaStr(mixHex(c0, '#d8ffff', 0.65), 0.28));
    iridGrad.addColorStop(0.56, 'rgba(255,255,255,0.22)');
    iridGrad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = iridGrad;
    g.fillRect(0, H * 0.22, W, H * 0.56);

    // 3) 细腻叠瓦鱼鳞绘制（无鳞鲶鱼/鳗鲡跳过，改画丝绒缎纹）
    if (!profile.scaleless) {
      const sz = profile.scaleSize || 1.0;
      const dx = 15.5 * sz;
      const dy = 14.5 * sz;
      const rad = 10.2 * sz;
      const xStart = W * 0.04;
      const xEnd = W * 0.74; // 鳃盖之后为鳞片区

      g.save();
      for (let row = 0; row * dy < H * 0.94; row++) {
        const y = row * dy + 6;
        const vNorm = y / H;
        const offset = (row % 2) * (dx * 0.5);
        for (let x = xStart + offset; x < xEnd; x += dx) {
          const uNorm = x / W;
          // 靠近尾柄和鳃盖边缘鳞片自然缩小
          const edgeFade = Math.min(1, Math.min((uNorm - 0.03) * 6, (0.76 - uNorm) * 6));
          const r = rad * (0.76 + 0.24 * Math.sin(uNorm * Math.PI)) * Math.max(0.55, edgeFade);
          const alphaShadow = (vNorm < 0.72 ? 0.22 : 0.1) * edgeFade;
          const alphaSpec = (vNorm > 0.14 && vNorm < 0.78 ? 0.34 : 0.14) * edgeFade;

          // 鱼鳞外弧影线（面向尾部开口，呈真实覆瓦状）
          g.beginPath();
          g.arc(x, y, r, Math.PI * 0.62, Math.PI * 1.38);
          g.strokeStyle = rgbaStr(dorsalDeep, alphaShadow);
          g.lineWidth = 1.45;
          g.stroke();

          // 鱼鳞内侧珠光高光弧
          g.beginPath();
          g.arc(x + 1.5, y - 0.6, r * 0.78, Math.PI * 0.68, Math.PI * 1.32);
          g.strokeStyle = `rgba(255, 255, 255, ${alphaSpec})`;
          g.lineWidth = 1.1;
          g.stroke();

          // 翠鳞/竹鱼专属翡翠鳞缘微芒
          if (profile.pattern === 'jadeBamboo' || profile.pattern === 'jadePerch' || profile.pattern === 'emeraldNet') {
            g.beginPath();
            g.arc(x - 0.5, y, r * 0.88, Math.PI * 0.72, Math.PI * 1.28);
            g.strokeStyle = rgbaStr(mixHex(c0, '#aefce4', 0.45), 0.26 * edgeFade);
            g.lineWidth = 1.25;
            g.stroke();
          }
        }
      }
      g.restore();
    }

    // 4) 物种专属艺术花纹（锦鲤红白/三色大正、桂花鱼虎斑、芝麻剑、黄骨鞍斑、红眼鳟等）
    const rng = makePrng(hashSeed(profile.id));
    g.save();
    if (profile.pattern === 'koiKohaku') {
      // 赤鳞江王鲤：大气流动的绯红与落霞金锦鲤绯斑（Hi-Utsuri / Kohaku）
      const patches = [
        { x: 0.72, y: 0.22, rx: 64, ry: 52, rot: -0.22, col: '#f23542' },
        { x: 0.50, y: 0.26, rx: 78, ry: 60, rot: 0.15, col: '#ff4942' },
        { x: 0.27, y: 0.28, rx: 60, ry: 46, rot: -0.18, col: '#ee3244' },
        { x: 0.84, y: 0.18, rx: 32, ry: 24, rot: 0.1, col: '#ff3b48' }, // 丹顶额印
        { x: 0.39, y: 0.46, rx: 36, ry: 22, rot: 0.24, col: '#f59e0b' }, // 落霞金晕
        { x: 0.62, y: 0.44, rx: 34, ry: 20, rot: -0.2, col: '#f7a522' },
      ];
      for (const p of patches) {
        const px = p.x * W;
        const py = p.y * H;
        const pg = g.createRadialGradient(px, py, p.rx * 0.15, px, py, p.rx);
        pg.addColorStop(0, p.col);
        pg.addColorStop(0.76, p.col);
        pg.addColorStop(1, rgbaStr(p.col, 0));
        g.save();
        g.translate(px, py);
        g.rotate(p.rot);
        g.scale(1, p.ry / p.rx);
        g.fillStyle = pg;
        g.beginPath();
        g.arc(0, 0, p.rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      // 绯斑上叠加细微金红鳞光
      for (let i = 0; i < 42; i++) {
        const sx = (0.14 + rng() * 0.62) * W;
        const sy = (0.08 + rng() * 0.44) * H;
        g.beginPath();
        g.arc(sx, sy, 7.5, Math.PI * 0.72, Math.PI * 1.28);
        g.strokeStyle = 'rgba(255, 224, 150, 0.42)';
        g.lineWidth = 1.4;
        g.stroke();
      }
    } else if (profile.pattern === 'koiSankeNeon') {
      // 霓虹锦鲤王：冰瓷白底 + 电光青碧/霓虹青柠幻彩流云 + 大正墨黑点缀
      const auroraPatches = [
        { x: 0.68, y: 0.24, rx: 72, ry: 54, rot: -0.15, col: '#00d8c6' },
        { x: 0.44, y: 0.28, rx: 82, ry: 58, rot: 0.18, col: '#28c6ff' },
        { x: 0.24, y: 0.30, rx: 58, ry: 44, rot: -0.22, col: '#9df734' },
        { x: 0.56, y: 0.42, rx: 46, ry: 28, rot: 0.1, col: '#ccf73a' },
        { x: 0.84, y: 0.18, rx: 30, ry: 22, rot: 0.08, col: '#ccf73a' },
      ];
      for (const p of auroraPatches) {
        const px = p.x * W;
        const py = p.y * H;
        const pg = g.createRadialGradient(px, py, p.rx * 0.12, px, py, p.rx);
        pg.addColorStop(0, rgbaStr(p.col, 0.92));
        pg.addColorStop(0.7, rgbaStr(p.col, 0.75));
        pg.addColorStop(1, rgbaStr(p.col, 0));
        g.save();
        g.translate(px, py);
        g.rotate(p.rot);
        g.scale(1, p.ry / p.rx);
        g.fillStyle = pg;
        g.beginPath();
        g.arc(0, 0, p.rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      // 精致大正墨斑（Sumi ink spots）强化视觉高级对比
      for (const [bx, by, rx, ry, rot] of [
        [0.62, 0.34, 24, 15, -0.3],
        [0.48, 0.20, 26, 16, 0.25],
        [0.32, 0.38, 22, 14, -0.2],
        [0.18, 0.26, 18, 12, 0.3],
        [0.74, 0.44, 16, 10, 0.15],
      ]) {
        g.save();
        g.translate(bx * W, by * H);
        g.rotate(rot);
        g.fillStyle = 'rgba(18, 26, 40, 0.86)';
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (profile.pattern === 'mandarinTiger') {
      // 桃花桂花鳜鱼：古墨青橄榄虎斑云纹 + 经典斜贯眼带
      for (let i = 0; i < 6; i++) {
        const bx = (0.14 + i * 0.115) * W;
        const grad = g.createLinearGradient(bx, 0, bx + 20, H * 0.72);
        grad.addColorStop(0, 'rgba(42, 58, 34, 0.82)');
        grad.addColorStop(0.65, 'rgba(62, 82, 46, 0.46)');
        grad.addColorStop(1, 'rgba(62, 82, 46, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(bx, H * (0.28 + (i % 2) * 0.08), 18 + (i % 3) * 5, H * 0.32, -0.28, 0, Math.PI * 2);
        g.fill();
      }
      for (let i = 0; i < 36; i++) {
        const sx = (0.1 + rng() * 0.7) * W;
        const sy = (0.08 + rng() * 0.62) * H;
        g.fillStyle = `rgba(38, 50, 32, ${0.35 + rng() * 0.42})`;
        g.beginPath();
        g.ellipse(sx, sy, 6 + rng() * 9, 4 + rng() * 6, rng() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      // 标志性斜贯过眼黑带
      g.strokeStyle = 'rgba(32, 42, 26, 0.78)';
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(W * 0.74, H * 0.08);
      g.lineTo(W * 0.94, H * 0.56);
      g.stroke();
    } else if (profile.pattern === 'sesameDots') {
      // 芝麻剑斑鳠：银灰缎底 + 细密匀称芝麻黑点
      for (let i = 0; i < 95; i++) {
        const sx = (0.06 + rng() * 0.78) * W;
        const sy = (0.08 + rng() * 0.68) * H;
        const r = 2.2 + rng() * 3.1;
        g.fillStyle = `rgba(24, 30, 38, ${0.55 + rng() * 0.35})`;
        g.beginPath();
        g.ellipse(sx, sy, r * 1.25, r * 0.85, rng() * 0.6, 0, Math.PI * 2);
        g.fill();
      }
    } else if (profile.pattern === 'goldCatfish' || profile.pattern === 'bossGoldCatfish') {
      // 黄骨鱼 / 黄金巨鲶：柔润暗青铜鞍状云斑 + 金属高光条纹
      const isBoss = profile.pattern === 'bossGoldCatfish';
      for (const [bx, rx, ry] of [
        [0.64, 42, 62],
        [0.42, 48, 66],
        [0.20, 38, 54],
      ]) {
        const bg = g.createRadialGradient(bx * W, H * 0.14, 6, bx * W, H * 0.22, ry);
        bg.addColorStop(0, isBoss ? 'rgba(138, 74, 8, 0.72)' : 'rgba(96, 68, 18, 0.58)');
        bg.addColorStop(0.7, isBoss ? 'rgba(180, 108, 12, 0.28)' : 'rgba(128, 92, 24, 0.22)');
        bg.addColorStop(1, 'rgba(128, 92, 24, 0)');
        g.fillStyle = bg;
        g.beginPath();
        g.ellipse(bx * W, H * 0.2, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
      }
      // 侧线流金微芒条纹
      const lg = g.createLinearGradient(0, H * 0.42, 0, H * 0.58);
      lg.addColorStop(0, 'rgba(255,250,200,0)');
      lg.addColorStop(0.5, isBoss ? 'rgba(220, 255, 110, 0.55)' : 'rgba(255, 244, 170, 0.46)');
      lg.addColorStop(1, 'rgba(255,250,200,0)');
      g.fillStyle = lg;
      g.fillRect(W * 0.06, H * 0.42, W * 0.78, H * 0.16);
    } else if (profile.pattern === 'tilapiaBars' || profile.pattern === 'jadePerch') {
      const barCol = profile.pattern === 'jadePerch' ? 'rgba(8, 72, 58, 0.36)' : 'rgba(30, 42, 56, 0.34)';
      for (let i = 0; i < 7; i++) {
        const bx = (0.14 + i * 0.095) * W;
        const bg = g.createLinearGradient(bx, 0, bx, H * 0.78);
        bg.addColorStop(0, barCol);
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = bg;
        g.fillRect(bx - 9, 0, 18, H * 0.76);
      }
    } else if (profile.pattern === 'mudCarpSpot') {
      // 岭南土鲮鱼：鳃盖后方标志性靛蓝翡翠肩斑
      const sg = g.createRadialGradient(W * 0.67, H * 0.43, 3, W * 0.67, H * 0.43, 24);
      sg.addColorStop(0, 'rgba(18, 92, 118, 0.85)');
      sg.addColorStop(0.6, 'rgba(28, 138, 148, 0.45)');
      sg.addColorStop(1, 'rgba(28, 138, 148, 0)');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(W * 0.67, H * 0.43, 24, 0, Math.PI * 2);
      g.fill();
    } else if (profile.pattern === 'loachSpots' || profile.pattern === 'eelMarble') {
      const darkCol = profile.pattern === 'eelMarble' ? 'rgba(18, 28, 42, 0.65)' : 'rgba(66, 48, 26, 0.62)';
      const count = profile.pattern === 'eelMarble' ? 62 : 52;
      for (let i = 0; i < count; i++) {
        const sx = (0.04 + rng() * 0.86) * W;
        const sy = (0.04 + rng() * 0.66) * H;
        g.fillStyle = darkCol;
        g.beginPath();
        g.ellipse(sx, sy, 5 + rng() * 11, 3 + rng() * 7, rng() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
    } else if (profile.pattern === 'mirrorStripe' || profile.pattern === 'aquaLateral' || profile.pattern === 'redEyeRim') {
      const stripeCol = profile.pattern === 'redEyeRim' ? 'rgba(255, 110, 130, 0.25)' : 'rgba(190, 244, 255, 0.48)';
      const sg = g.createLinearGradient(0, H * 0.36, 0, H * 0.56);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.45, 'rgba(255,255,255,0.52)');
      sg.addColorStop(0.65, stripeCol);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg;
      g.fillRect(W * 0.04, H * 0.36, W * 0.78, H * 0.2);
    }
    g.restore();

    // 5) 柔和侧线（Lateral Line）与立体弧形鳃盖（Operculum）+ 吻部微口线
    g.save();
    // 侧线微光
    g.beginPath();
    g.moveTo(W * 0.06, H * 0.49);
    g.quadraticCurveTo(W * 0.42, H * 0.42, W * 0.74, H * 0.46);
    g.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    g.lineWidth = 2.0;
    g.stroke();

    // 鳃盖珠光高光与深色沟弧
    const gillX = profile.bodyClass === 'bighead' ? W * 0.69 : W * 0.75;
    const gillGrad = g.createRadialGradient(gillX + 20, H * 0.46, 8, gillX + 14, H * 0.46, 56);
    gillGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    gillGrad.addColorStop(0.65, rgbaStr(c0, 0.14));
    gillGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = gillGrad;
    g.beginPath();
    g.ellipse(gillX + 18, H * 0.48, 38, 66, 0.14, 0, Math.PI * 2);
    g.fill();

    // 鳃盖缝影
    g.beginPath();
    g.moveTo(gillX + 8, H * 0.22);
    g.quadraticCurveTo(gillX - 18, H * 0.48, gillX + 14, H * 0.78);
    g.strokeStyle = rgbaStr(dorsalDeep, 0.56);
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.moveTo(gillX + 12, H * 0.24);
    g.quadraticCurveTo(gillX - 12, H * 0.48, gillX + 17, H * 0.76);
    g.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    g.lineWidth = 1.6;
    g.stroke();

    // 细腻嘴角轮廓线与鼻孔点
    g.beginPath();
    g.moveTo(W * 0.99, H * 0.54);
    g.quadraticCurveTo(W * 0.94, H * 0.57, W * 0.90, H * 0.54);
    g.strokeStyle = rgbaStr(dorsalDeep, 0.52);
    g.lineWidth = 2.6;
    g.stroke();

    g.fillStyle = rgbaStr(dorsalDeep, 0.45);
    g.beginPath();
    g.arc(W * 0.92, H * 0.36, 2.5, 0, Math.PI * 2);
    g.fill();
    g.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex, { anisotropy: 4 });
  });
}

/** 鱼鳞与水润肌理微凹凸贴图（全鱼种按有鳞/无鳞共享，仅 2 张缓存） */
function getFishBumpTexture(scaleless = false) {
  const key = scaleless ? 'fish_bump_smooth_v1' : 'fish_bump_scales_v1';
  return getOrCreateCached(TEX_CACHE, key, () => {
    const W = 256;
    const H = 128;
    const target = makeScaledTextureCanvas(W, H);
    if (!target) return makeFallbackTexture(0x808080);
    const { canvas, ctx: g } = target;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    if (!scaleless) {
      const dx = 9;
      const dy = 8.5;
      for (let row = 0; row * dy < H; row++) {
        const y = row * dy + 3;
        const off = (row % 2) * (dx * 0.5);
        for (let x = 8 + off; x < W * 0.76; x += dx) {
          g.beginPath();
          g.arc(x, y, 5.4, Math.PI * 0.65, Math.PI * 1.35);
          g.strokeStyle = '#b8b8b8';
          g.lineWidth = 1.3;
          g.stroke();
          g.beginPath();
          g.arc(x - 1, y, 5.6, Math.PI * 0.68, Math.PI * 1.32);
          g.strokeStyle = '#525252';
          g.lineWidth = 1.0;
          g.stroke();
        }
      }
    } else {
      // 丝绸无鳞肌理
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#787878');
      grd.addColorStop(0.5, '#909090');
      grd.addColorStop(1, '#787878');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex);
  });
}

/**
 * 丝绸半透明鱼鳍放射脉络贴图（u=0 为鳍根部，u=1 为扇形柔波边缘，带精细透明渐变）
 */
function getFishFinTexture(profile) {
  const key = `fin_tex_v2_${profile.id}_${(profile.colors || []).join('_')}`;
  return getOrCreateCached(TEX_CACHE, key, () => {
    const S = 256;
    const target = makeScaledTextureCanvas(S, S);
    if (!target) return makeFallbackTexture(hexToInt(profile.colors?.[2], 0x4ea8de), 180);
    const { canvas, ctx: g } = target;
    g.clearRect(0, 0, S, S);

    const c0 = toHexCss(profile.colors?.[0], '#6ba4c8');
    const c1 = toHexCss(profile.colors?.[1], '#eef7ff');
    const c2 = toHexCss(profile.colors?.[2], '#3c6e8e');
    const accent = profile.finAccent || (profile.rarity === 'boss' ? c2 : mixHex(c2, c1, 0.35));
    const isVeil = profile.tailStyle === 'veil';

    // 1) 半透明薄纱渐变鳍膜（从左 x=0 根部到右 x=S 边缘渐透）
    const grad = g.createLinearGradient(0, 0, S, 0);
    if (profile.pattern === 'koiKohaku') {
      grad.addColorStop(0, rgbaStr('#ff5a50', 0.86));
      grad.addColorStop(0.35, rgbaStr('#ffb48c', 0.62));
      grad.addColorStop(0.78, rgbaStr('#fff6ee', 0.42));
      grad.addColorStop(1, rgbaStr('#ffffff', 0.08));
    } else if (profile.pattern === 'koiSankeNeon') {
      grad.addColorStop(0, rgbaStr('#24d8d8', 0.85));
      grad.addColorStop(0.45, rgbaStr('#ccf73a', 0.62));
      grad.addColorStop(0.82, rgbaStr('#e0fbff', 0.42));
      grad.addColorStop(1, rgbaStr('#ffffff', 0.08));
    } else {
      grad.addColorStop(0, rgbaStr(mixHex(c0, c2, 0.35), 0.86));
      grad.addColorStop(0.42, rgbaStr(mixHex(c2, c1, 0.35), 0.62));
      grad.addColorStop(0.82, rgbaStr(accent, isVeil ? 0.46 : 0.48));
      grad.addColorStop(1, rgbaStr(accent, 0.06));
    }

    // 柔和波浪花边剪裁区域
    g.save();
    g.beginPath();
    g.moveTo(0, 10);
    g.lineTo(S * 0.84, 6);
    const scallops = 11;
    for (let i = 0; i <= scallops; i++) {
      const t = i / scallops;
      const y = 6 + t * (S - 12);
      const x = S * (0.9 + Math.sin(t * Math.PI) * 0.08 + Math.sin(t * scallops * Math.PI) * 0.025);
      g.lineTo(x, y);
    }
    g.lineTo(0, S - 10);
    g.closePath();
    g.clip();
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    // 2) 精绘 24 根纤细放射鳍条（高光骨脉 + 微影）
    const rays = 24;
    for (let i = 0; i < rays; i++) {
      const t = (i + 0.5) / rays;
      const y0 = 18 + t * (S - 36);
      const y1 = 8 + t * (S - 16);
      const midY = (y0 + y1) * 0.5 + (t - 0.5) * 14;

      g.beginPath();
      g.moveTo(0, y0);
      g.quadraticCurveTo(S * 0.5, midY, S * 0.96, y1);
      g.strokeStyle = rgbaStr(mixHex(c1, '#ffffff', 0.55), 0.54);
      g.lineWidth = i % 3 === 0 ? 2.1 : 1.3;
      g.stroke();

      g.beginPath();
      g.moveTo(0, y0 + 1.5);
      g.quadraticCurveTo(S * 0.5, midY + 1.5, S * 0.94, y1 + 1.5);
      g.strokeStyle = rgbaStr(c2, 0.28);
      g.lineWidth = 1.0;
      g.stroke();
    }

    // 3) 桂花鱼 / 红眼鳟 / 罗非鱼特色鳍纹与镶边
    if (profile.pattern === 'mandarinTiger') {
      const rng = makePrng(hashSeed(`${profile.id}_fin`));
      for (let i = 0; i < 28; i++) {
        g.fillStyle = 'rgba(42, 54, 34, 0.52)';
        g.beginPath();
        g.arc(28 + rng() * (S - 64), 22 + rng() * (S - 44), 4 + rng() * 5, 0, Math.PI * 2);
        g.fill();
      }
    } else if (profile.finAccent) {
      const edgeGrad = g.createLinearGradient(S * 0.72, 0, S * 0.98, 0);
      edgeGrad.addColorStop(0, rgbaStr(profile.finAccent, 0));
      edgeGrad.addColorStop(0.65, rgbaStr(profile.finAccent, 0.52));
      edgeGrad.addColorStop(1, rgbaStr(profile.finAccent, 0.1));
      g.fillStyle = edgeGrad;
      g.fillRect(S * 0.7, 0, S * 0.3, S);
    }
    g.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex);
  });
}

// ============================================================================
// 4. 精雕参数化流线鱼体与丝绸鱼鳍几何工厂（实时 S 波可变形）
// ============================================================================

const BODY_SPECS = Object.freeze({
  deepCarp: {
    len: 0.48,
    height: 0.205,
    width: 0.092,
    peakU: 0.56,
    archOffset: 0.014,
    snoutRound: 0.56,
    bellyFlat: 0.88,
    eyeU: 0.84,
    eyeV: 0.26,
    eyeRadius: 0.021,
    dorsalU: [0.22, 0.72],
    dorsalHeight: 0.088,
    tailLen: 0.19,
    tailSpread: 0.15,
    tailFork: 0.44,
    pecU: 0.69,
    pecV: -0.44,
    pecLen: 0.125,
    pecWidth: 0.072,
  },
  streamCarp: {
    len: 0.54,
    height: 0.165,
    width: 0.082,
    peakU: 0.56,
    archOffset: 0.008,
    snoutRound: 0.52,
    bellyFlat: 0.92,
    eyeU: 0.85,
    eyeV: 0.24,
    eyeRadius: 0.019,
    dorsalU: [0.24, 0.68],
    dorsalHeight: 0.078,
    tailLen: 0.195,
    tailSpread: 0.14,
    tailFork: 0.48,
    pecU: 0.70,
    pecV: -0.42,
    pecLen: 0.118,
    pecWidth: 0.064,
  },
  bighead: {
    len: 0.52,
    height: 0.198,
    width: 0.102,
    peakU: 0.60,
    archOffset: -0.005,
    snoutRound: 0.48,
    bellyFlat: 0.82,
    headBulge: 1.2,
    eyeU: 0.83,
    eyeV: -0.04,
    eyeRadius: 0.02,
    dorsalU: [0.22, 0.62],
    dorsalHeight: 0.074,
    tailLen: 0.19,
    tailSpread: 0.142,
    tailFork: 0.46,
    pecU: 0.67,
    pecV: -0.48,
    pecLen: 0.128,
    pecWidth: 0.068,
  },
  slender: {
    len: 0.58,
    height: 0.124,
    width: 0.062,
    peakU: 0.56,
    archOffset: 0.004,
    snoutRound: 0.5,
    bellyFlat: 0.94,
    eyeU: 0.87,
    eyeV: 0.22,
    eyeRadius: 0.017,
    dorsalU: [0.26, 0.64],
    dorsalHeight: 0.06,
    tailLen: 0.18,
    tailSpread: 0.12,
    tailFork: 0.52,
    pecU: 0.72,
    pecV: -0.40,
    pecLen: 0.105,
    pecWidth: 0.052,
  },
  loach: {
    len: 0.58,
    height: 0.098,
    width: 0.066,
    peakU: 0.58,
    archOffset: 0.002,
    snoutRound: 0.5,
    bellyFlat: 0.78,
    eyeU: 0.88,
    eyeV: 0.28,
    eyeRadius: 0.014,
    dorsalU: [0.24, 0.58],
    dorsalHeight: 0.046,
    tailLen: 0.135,
    tailSpread: 0.08,
    tailFork: 0.06,
    pecU: 0.74,
    pecV: -0.42,
    pecLen: 0.082,
    pecWidth: 0.046,
  },
  mandarin: {
    len: 0.50,
    height: 0.202,
    width: 0.088,
    peakU: 0.54,
    archOffset: 0.022,
    snoutRound: 0.58,
    bellyFlat: 0.86,
    eyeU: 0.83,
    eyeV: 0.30,
    eyeRadius: 0.022,
    dorsalU: [0.18, 0.74],
    dorsalHeight: 0.102,
    tailLen: 0.17,
    tailSpread: 0.122,
    tailFork: 0.05,
    pecU: 0.68,
    pecV: -0.42,
    pecLen: 0.124,
    pecWidth: 0.074,
  },
  catfish: {
    len: 0.56,
    height: 0.152,
    width: 0.11,
    peakU: 0.60,
    archOffset: 0.008,
    snoutRound: 0.46,
    bellyFlat: 0.72,
    headWide: 1.22,
    eyeU: 0.86,
    eyeV: 0.28,
    eyeRadius: 0.018,
    dorsalU: [0.36, 0.70],
    dorsalHeight: 0.088,
    tailLen: 0.20,
    tailSpread: 0.142,
    tailFork: 0.48,
    pecU: 0.72,
    pecV: -0.40,
    pecLen: 0.132,
    pecWidth: 0.068,
  },
  bossCatfish: {
    len: 0.66,
    height: 0.188,
    width: 0.138,
    peakU: 0.60,
    archOffset: 0.01,
    snoutRound: 0.46,
    bellyFlat: 0.70,
    headWide: 1.26,
    eyeU: 0.86,
    eyeV: 0.28,
    eyeRadius: 0.022,
    dorsalU: [0.34, 0.70],
    dorsalHeight: 0.115,
    tailLen: 0.24,
    tailSpread: 0.175,
    tailFork: 0.44,
    pecU: 0.72,
    pecV: -0.40,
    pecLen: 0.168,
    pecWidth: 0.086,
  },
  koi: {
    len: 0.62,
    height: 0.218,
    width: 0.116,
    peakU: 0.58,
    archOffset: 0.018,
    snoutRound: 0.52,
    bellyFlat: 0.84,
    eyeU: 0.85,
    eyeV: 0.26,
    eyeRadius: 0.024,
    dorsalU: [0.20, 0.72],
    dorsalHeight: 0.128,
    tailLen: 0.28,
    tailSpread: 0.215,
    tailFork: 0.32,
    pecU: 0.70,
    pecV: -0.42,
    pecLen: 0.185,
    pecWidth: 0.114,
  },
  eel: {
    len: 0.74,
    height: 0.082,
    width: 0.064,
    peakU: 0.64,
    archOffset: 0.0,
    snoutRound: 0.48,
    bellyFlat: 0.92,
    eyeU: 0.92,
    eyeV: 0.24,
    eyeRadius: 0.014,
    dorsalU: [0.06, 0.78],
    dorsalHeight: 0.04,
    tailLen: 0.14,
    tailSpread: 0.056,
    tailFork: 0.02,
    pecU: 0.82,
    pecV: -0.22,
    pecLen: 0.062,
    pecWidth: 0.04,
  },
});

/** 计算鱼身在纵向参数 u ∈ [0, 1]（0=尾柄, 1=吻端）处的解剖轮廓（C1 平滑流线） */
function evalFishCrossSection(spec, u) {
  const isEel = spec === BODY_SPECS.eel;
  const x = (u - 0.48) * spec.len;
  let ry;
  let rz;
  let cy = 0;

  if (isEel) {
    // 鳗鲡：前中段修长圆润，尾部渐扁渐细
    const tailTaper = Math.pow(Math.min(1, u / 0.35), 0.72);
    const noseTaper = Math.pow(Math.max(0, Math.cos(Math.max(0, (u - 0.82) / 0.18) * (Math.PI * 0.5))), 0.65);
    const env = Math.min(1, tailTaper) * Math.min(1, noseTaper);
    ry = spec.height * 0.5 * (0.14 + 0.86 * env);
    rz = spec.width * 0.5 * (0.09 + 0.91 * env * (0.55 + 0.45 * u));
  } else {
    // C1 平滑流线纺锤体：尾柄细劲 -> 躯干饱满拱背 -> 头部流畅收拢成圆润吻端
    const peakU = spec.peakU || 0.58;
    const env = u <= peakU
      ? Math.pow(Math.sin((u / peakU) * (Math.PI * 0.5)), 1.38)
      : Math.pow(Math.max(0, Math.cos(((u - peakU) / (1 - peakU)) * (Math.PI * 0.5))), spec.snoutRound || 0.52);
    const peduncle = 0.21 * Math.pow(1 - u, 2.1);
    const headBulge = spec.headBulge ? 1 + (spec.headBulge - 1) * Math.exp(-Math.pow((u - 0.70) / 0.18, 2)) : 1;
    const headWide = spec.headWide ? 1 + (spec.headWide - 1) * Math.exp(-Math.pow((u - 0.74) / 0.20, 2)) : 1;

    ry = spec.height * 0.5 * Math.max(0.015, env + peduncle) * headBulge;
    rz = spec.width * 0.5 * Math.max(0.012, Math.pow(env, 0.88) + peduncle * 0.55) * headWide;
    // 背部优雅弧拱
    cy = (spec.archOffset || 0) * Math.sin(u * Math.PI) * (1 - 0.35 * u);
  }

  // 严格闭合两端极点（极微小半径避免法线退化）
  if (u <= 0.0005 || u >= 0.9995) {
    ry *= 0.04;
    rz *= 0.04;
  }

  return { x, cy, topY: ry, botY: ry * (spec.bellyFlat || 0.9), halfW: rz };
}

/** 精确贴合鱼体解剖曲面的眼位与胸鳍肩枢轴坐标 */
function getSpecAnchors(spec) {
  const eyeSec = evalFishCrossSection(spec, spec.eyeU || 0.84);
  const eyeV = spec.eyeV ?? 0.25;
  const ey = eyeSec.cy + (eyeV >= 0 ? eyeSec.topY * eyeV : eyeSec.botY * eyeV);
  const ez = eyeSec.halfW * Math.sqrt(Math.max(0.2, 1 - eyeV * eyeV)) * 0.88;

  const pecSec = evalFishCrossSection(spec, spec.pecU || 0.70);
  const pecV = spec.pecV ?? -0.42;
  const py = pecSec.cy + pecSec.botY * pecV;
  const pz = pecSec.halfW * Math.sqrt(Math.max(0.25, 1 - pecV * pecV)) * 0.92;

  const mouthSec = evalFishCrossSection(spec, 0.94);
  const browSec = evalFishCrossSection(spec, 0.76);

  return {
    eyePos: [eyeSec.x, ey, ez],
    pecPos: [pecSec.x, py, pz],
    mouthSec,
    browSec,
  };
}

/** 创建参数化流线鱼身 BufferGeometry（含 basePos 用于零分配实时 S 波变形） */
function createDeformableFishBodyGeometry(spec) {
  const NX = 22;
  const NR = 16;
  const vertCount = (NX + 1) * (NR + 1);
  const positions = new Float32Array(vertCount * 3);
  const basePos = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let i = 0; i <= NX; i++) {
    const u = i / NX;
    const sec = evalFishCrossSection(spec, u);
    for (let j = 0; j <= NR; j++) {
      const theta = (j / NR) * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      // 非对称饱满鱼背与微收鱼腹
      const yLocal = c >= 0
        ? sec.topY * Math.pow(c, 0.9)
        : -sec.botY * Math.pow(-c, 0.94);
      const cheekBoost = 1 + 0.1 * Math.max(0, c) * (1 - Math.abs(c));
      const zLocal = sec.halfW * cheekBoost * Math.sign(s) * Math.pow(Math.abs(s), 0.88);

      const idx = i * (NR + 1) + j;
      const p3 = idx * 3;
      positions[p3] = sec.x;
      positions[p3 + 1] = sec.cy + yLocal;
      positions[p3 + 2] = zLocal;
      basePos[p3] = positions[p3];
      basePos[p3 + 1] = positions[p3 + 1];
      basePos[p3 + 2] = positions[p3 + 2];

      const u2 = idx * 2;
      uvs[u2] = u;
      uvs[u2 + 1] = Math.abs(theta / Math.PI - 1);
    }
  }

  // 外法线绕序：a=(i,j), b=(i+1,j), c=(i+1,j+1), d=(i,j+1) -> (a, d, b) & (b, d, c)
  for (let i = 0; i < NX; i++) {
    for (let j = 0; j < NR; j++) {
      const a = i * (NR + 1) + j;
      const b = (i + 1) * (NR + 1) + j;
      const c = (i + 1) * (NR + 1) + (j + 1);
      const d = i * (NR + 1) + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.basePos = basePos;
  return geo;
}

/** 创建丝绸尾鳍（细分曲面，支持叉形/圆扇/锦鲤长纱飘尾） */
function createDeformableCaudalGeometry(spec, profile) {
  const NU = 7; // 从尾柄根部 (u=0) 到尾梢 (u=1)
  const NV = 8; // 从下叶 (v=0) 到上叶 (v=1)
  const finScale = profile.finScale || 1.0;
  const tailStyle = profile.tailStyle || 'forked';
  const tailBaseX = -0.47 * spec.len;
  const tailLen = spec.tailLen * finScale;
  const spread = spec.tailSpread * finScale;
  const fork = tailStyle === 'rounded' ? 0.04 : tailStyle === 'ribbon' ? 0.0 : tailStyle === 'veil' ? 0.28 : (spec.tailFork || 0.44);

  const vertCount = (NU + 1) * (NV + 1);
  const positions = new Float32Array(vertCount * 3);
  const basePos = new Float32Array(vertCount * 3);
  const edgeWeight = new Float32Array(vertCount);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const dv = (v - 0.5) * 2; // -1..+1
      const absV = Math.abs(dv);

      // 叉尾凹口 vs 锦鲤优雅飘尾 vs 圆尾
      let lenFactor = 1.0;
      if (tailStyle === 'rounded' || tailStyle === 'ribbon') {
        lenFactor = Math.sqrt(Math.max(0.15, 1 - absV * absV * 0.78));
      } else {
        const lobePeak = Math.pow(absV, 0.72);
        const outerRound = 1 - Math.max(0, absV - 0.78) * 1.1;
        lenFactor = ((1 - fork) + fork * lobePeak) * outerRound;
        if (tailStyle === 'veil') {
          lenFactor *= 1 + 0.16 * Math.sin(absV * Math.PI);
        }
      }

      const x = tailBaseX - u * tailLen * lenFactor;
      const flare = Math.pow(u, tailStyle === 'veil' ? 0.68 : 0.76);
      const baseHalfH = spec.height * 0.14;
      const y = dv * (baseHalfH + (spread - baseHalfH) * flare);
      // 微弧立体飘逸感（轻微柔和波浪厚度）
      const z = Math.sin(v * Math.PI * 2) * 0.006 * u;

      const idx = i * (NV + 1) + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      basePos[idx * 3] = x;
      basePos[idx * 3 + 1] = y;
      basePos[idx * 3 + 2] = z;
      edgeWeight[idx] = u;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = (i + 1) * (NV + 1) + j;
      const c = (i + 1) * (NV + 1) + (j + 1);
      const d = i * (NV + 1) + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.basePos = basePos;
  geo.userData.edgeWeight = edgeWeight;
  return geo;
}

/** 创建背鳍 + 臀鳍 + 腹鳍合批透明鳍片（1 Draw Call，根部无缝贴合鱼脊、鳍梢随水波摇曳） */
function createDeformableMedianFinsGeometry(spec, profile) {
  const finScale = profile.finScale || 1.0;
  const positions = [];
  const basePos = [];
  const edgeWeight = [];
  const uvs = [];
  const indices = [];
  let vOffset = 0;

  function appendRibbon(x0, x1, segX, segY, isDorsal, heightMax, sweepBack, zTilt = 0) {
    for (let i = 0; i <= segX; i++) {
      const tx = i / segX; // 0=前缘, 1=后缘
      const xBase = THREE.MathUtils.lerp(x1, x0, tx);
      const uBody = THREE.MathUtils.clamp(xBase / spec.len + 0.48, 0.05, 0.92);
      const sec = evalFishCrossSection(spec, uBody);
      const yAnchor = isDorsal
        ? sec.cy + sec.topY * 0.92
        : sec.cy - sec.botY * 0.92;

      // 优美弧形鳍轮廓（前高后飘）
      const arch = Math.sin(Math.pow(tx, 0.72) * Math.PI);
      const h = heightMax * arch;

      for (let j = 0; j <= segY; j++) {
        const ty = j / segY; // 0=贴身根部, 1=自由鳍尖
        const x = xBase - ty * sweepBack * (0.45 + 0.55 * tx);
        const y = isDorsal ? yAnchor + ty * h : yAnchor - ty * h;
        const z = zTilt * ty * h;

        positions.push(x, y, z);
        basePos.push(x, y, z);
        edgeWeight.push(ty);
        uvs.push(ty, tx);
      }
    }
    for (let i = 0; i < segX; i++) {
      for (let j = 0; j < segY; j++) {
        const a = vOffset + i * (segY + 1) + j;
        const b = vOffset + (i + 1) * (segY + 1) + j;
        const c = vOffset + (i + 1) * (segY + 1) + (j + 1);
        const d = vOffset + i * (segY + 1) + (j + 1);
        indices.push(a, b, c, a, c, d);
      }
    }
    vOffset += (segX + 1) * (segY + 1);
  }

  // 1) 主背鳍（基于归一化 u 区间，精确贴合任意鱼体背脊）
  const dU0 = spec.dorsalU ? spec.dorsalU[0] : 0.22;
  const dU1 = spec.dorsalU ? spec.dorsalU[1] : 0.70;
  appendRibbon(
    (dU0 - 0.48) * spec.len,
    (dU1 - 0.48) * spec.len,
    9,
    3,
    true,
    spec.dorsalHeight * finScale,
    0.055 * finScale,
    0
  );

  // 2) 臀鳍（尾前下侧）
  const analLen = spec.len * (spec === BODY_SPECS.eel ? 0.52 : 0.24);
  appendRibbon(
    -0.42 * spec.len,
    -0.42 * spec.len + analLen,
    6,
    2,
    false,
    spec.dorsalHeight * 0.58 * finScale,
    0.045 * finScale,
    0
  );

  // 3) 一对轻盈腹鳍（左右微张）
  if (spec !== BODY_SPECS.eel) {
    for (const side of [-1, 1]) {
      appendRibbon(
        -0.06 * spec.len,
        0.06 * spec.len,
        4,
        2,
        false,
        spec.dorsalHeight * 0.55 * finScale,
        0.04 * finScale,
        side * 0.55
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.basePos = new Float32Array(basePos);
  geo.userData.edgeWeight = new Float32Array(edgeWeight);
  return geo;
}

/** 创建微弧扇形透明胸鳍（独立挂载在左右肩枢轴上，可轻盈划水拍动） */
function createPectoralFinGeometry(spec, profile, side) {
  const finScale = profile.finScale || 1.0;
  const len = spec.pecLen * finScale;
  const wid = spec.pecWidth * finScale;
  const NU = 4;
  const NV = 5;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= NU; i++) {
    const u = i / NU; // 0=肩关节根部, 1=外梢
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const fanAngle = (v - 0.5) * 1.15;
      const shapeR = Math.sin(Math.pow(v, 0.8) * Math.PI);
      const r = u * len * (0.42 + 0.58 * shapeR);
      const x = -r * Math.cos(fanAngle * 0.72) * 0.82 - u * 0.015;
      const y = -r * Math.sin(fanAngle) * (wid / Math.max(0.01, len)) * 0.85 - u * 0.018;
      // 柔和外展弧度，绝非呆板平板
      const z = side * (r * 0.62 + Math.sin(u * Math.PI) * 0.012);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = (i + 1) * (NV + 1) + j;
      const c = (i + 1) * (NV + 1) + (j + 1);
      const d = i * (NV + 1) + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 创建精致双层立体鱼眼 + 鲶鱼/锦鲤弯曲须 + 鱼王雅致金脊饰（合批 1 Draw Call，精确贴合鱼头曲面） */
function createFishHeadDetailsGeometry(spec, profile) {
  const key = `head_details_v3_${profile.id}_${spec.len}`;
  return getOrCreateCached(GEO_CACHE, key, () => {
    const anchors = getSpecAnchors(spec);
    const [ex, ey, ez] = anchors.eyePos;
    const er = spec.eyeRadius;
    const irisHex = hexToInt(profile.eyeIris, 0xe8d59a);
    const parts = [];

    for (const side of [-1, 1]) {
      // 1) 外金属虹膜环（紧密贴合头侧曲面）
      parts.push({
        geo: new THREE.SphereGeometry(er, 10, 8),
        pos: [ex, ey, side * ez],
        scale: [0.95, 0.95, 0.62],
        color: irisHex,
        disposeSource: true,
      });
      // 2) 深邃漆黑瞳孔凸穹
      parts.push({
        geo: new THREE.SphereGeometry(er * 0.62, 8, 6),
        pos: [ex + er * 0.14, ey, side * (ez + er * 0.34)],
        scale: [0.92, 0.92, 0.56],
        color: 0x0b0f16,
        disposeSource: true,
      });
      // 3) 晶莹角膜高光点（赋予眼神灵气）
      parts.push({
        geo: new THREE.SphereGeometry(er * 0.24, 6, 5),
        pos: [ex + er * 0.34, ey + er * 0.26, side * (ez + er * 0.54)],
        color: 0xffffff,
        disposeSource: true,
      });
    }

    // 4) 柔美弯曲鱼须（精确起于嘴角两侧）
    if (profile.barbels) {
      const barbelColor = profile.barbels === 'royal'
        ? 0xf7cf52
        : profile.barbels === 'koi'
          ? hexToInt(profile.colors?.[1], 0xfff0e6)
          : hexToInt(profile.colors?.[2], 0x3b3022);
      const isLong = profile.barbels === 'long' || profile.barbels === 'royal';
      const ms = anchors.mouthSec;
      const lenMult = profile.barbels === 'royal' ? 1.32 : isLong ? 0.96 : 0.44;

      for (const side of [-1, 1]) {
        const z0 = side * Math.max(0.01, ms.halfW * 0.72);
        const y0 = ms.cy - ms.botY * 0.25;
        const curveUpper = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ms.x, y0, z0),
          new THREE.Vector3(ms.x + 0.032 * lenMult, y0 - 0.018 * lenMult, z0 + side * 0.055 * lenMult),
          new THREE.Vector3(ms.x - 0.045 * lenMult, y0 - 0.044 * lenMult, z0 + side * 0.115 * lenMult),
          new THREE.Vector3(ms.x - 0.135 * lenMult, y0 - 0.062 * lenMult, z0 + side * 0.148 * lenMult),
        ]);
        parts.push({
          geo: new THREE.TubeGeometry(curveUpper, 10, profile.barbels === 'royal' ? 0.004 : 0.003, 5, false),
          color: barbelColor,
          disposeSource: true,
        });

        if (isLong) {
          const z1 = side * Math.max(0.008, ms.halfW * 0.48);
          const y1 = ms.cy - ms.botY * 0.65;
          const curveChin = new THREE.CatmullRomCurve3([
            new THREE.Vector3(ms.x - 0.018, y1, z1),
            new THREE.Vector3(ms.x + 0.004, y1 - 0.03 * lenMult, z1 + side * 0.036 * lenMult),
            new THREE.Vector3(ms.x - 0.045 * lenMult, y1 - 0.054 * lenMult, z1 + side * 0.066 * lenMult),
          ]);
          parts.push({
            geo: new THREE.TubeGeometry(curveChin, 8, 0.0022, 5, false),
            color: barbelColor,
            disposeSource: true,
          });
        }
      }
    }

    // 5) 传说鱼王精巧琉璃金冠额饰（贴合鱼王眉脊）
    if (profile.royalCrest) {
      const crestCol = profile.id === 'boss_neon_koi' ? 0xccf73a : 0xffcf48;
      const gemCol = profile.id === 'boss_neon_koi' ? 0x5ef5ff : 0xfff5c0;
      const bs = anchors.browSec;
      const cx = bs.x;
      const cy = bs.cy + bs.topY * 0.94;
      parts.push(
        {
          geo: new THREE.OctahedronGeometry(0.017, 0),
          pos: [cx + 0.018, cy + 0.016, 0],
          scale: [1.3, 1.5, 0.4],
          rot: [0, 0, -0.25],
          color: crestCol,
          disposeSource: true,
        },
        {
          geo: new THREE.OctahedronGeometry(0.012, 0),
          pos: [cx - 0.014, cy + 0.014, 0],
          scale: [1.15, 1.35, 0.36],
          rot: [0, 0, -0.35],
          color: gemCol,
          disposeSource: true,
        }
      );
    }

    return markShared(mergeWithVertexColors(parts, { name: `FishHeadDetails_${profile.id}` }));
  });
}

// ============================================================================
// 5. 特殊水产精雕 Actor（青虾 / 田螺王 / 野生柳江甲鱼）
// ============================================================================

function createShrimpActor(profile, opts) {
  const root = new THREE.Group();
  root.name = `ExquisiteShrimp_${profile.id}`;
  const isAq = opts.mode === 'aquarium';
  const c0 = hexToInt(profile.colors?.[0], 0x74c7b8);
  const c1 = hexToInt(profile.colors?.[1], 0xd6f5ef);
  const c2 = hexToInt(profile.colors?.[2], 0x389989);

  const shellMat = new THREE.MeshStandardMaterial({
    color: c0,
    roughness: 0.16,
    metalness: 0.18,
    transparent: true,
    opacity: 0.86,
    emissive: new THREE.Color(c2),
    emissiveIntensity: isAq ? 0.22 : 0.1,
  });
  const detailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.22,
  });

  // 头胸甲
  const headPivot = new THREE.Group();
  const carapaceGeo = new THREE.SphereGeometry(0.068, 12, 8);
  carapaceGeo.scale(1.85, 0.82, 0.72);
  const carapace = new THREE.Mesh(carapaceGeo, shellMat);
  carapace.position.set(0.11, 0.025, 0);
  headPivot.add(carapace);

  // 虾枪、眼柄黑眼、两条飘逸超长虾须
  const headParts = [
    { geo: new THREE.ConeGeometry(0.014, 0.09, 6), pos: [0.25, 0.042, 0], rot: [0, 0, -Math.PI * 0.44], color: c1, disposeSource: true },
  ];
  for (const side of [-1, 1]) {
    headParts.push(
      { geo: new THREE.CylinderGeometry(0.005, 0.006, 0.032, 6), pos: [0.21, 0.046, side * 0.024], rot: [side * 0.45, 0, -0.5], color: c1, disposeSource: true },
      { geo: new THREE.SphereGeometry(0.012, 8, 6), pos: [0.225, 0.056, side * 0.035], color: 0x0b0f16, disposeSource: true },
      { geo: new THREE.SphereGeometry(0.004, 5, 4), pos: [0.233, 0.062, side * 0.041], color: 0xffffff, disposeSource: true }
    );
  }
  const headDetailGeo = mergeWithVertexColors(headParts, { name: 'ShrimpHeadDetails' });
  headPivot.add(new THREE.Mesh(headDetailGeo, detailMat));

  // 两条可轻摆的纤细弧形长须
  const antPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.22, 0.032, side * 0.018);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.09, 0.028, side * 0.06),
      new THREE.Vector3(-0.04, 0.055, side * 0.14),
      new THREE.Vector3(-0.24, 0.03, side * 0.19),
    ]);
    const antMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0024, 5, false), detailMat);
    antMesh.userData.skipAnimeOutline = true;
    pivot.add(antMesh);
    headPivot.add(pivot);
    antPivots.push({ pivot, side });
  }
  root.add(headPivot);

  // 5 节弧形可屈伸尾腹节 + 3 叶扇尾（每节合批游泳足，低 Draw Call）
  const segPivots = [];
  let parent = root;
  const segOffsets = [
    [0.01, 0.02, 0.056],
    [-0.072, -0.008, 0.048],
    [-0.066, -0.012, 0.042],
    [-0.06, -0.014, 0.034],
    [-0.054, -0.012, 0.026],
  ];
  for (let i = 0; i < segOffsets.length; i++) {
    const [ox, oy, rad] = segOffsets[i];
    const p = new THREE.Group();
    p.position.set(ox, oy, 0);
    const sGeo = new THREE.SphereGeometry(rad, 10, 7);
    sGeo.scale(1.38, 0.88, 0.78);
    p.add(new THREE.Mesh(sGeo, shellMat));
    // 左右游泳足合批为 1 个 Mesh
    const legGeo = mergeWithVertexColors([
      { geo: new THREE.BoxGeometry(0.012, 0.038, 0.004), pos: [0, -rad * 0.9, -rad * 0.42], rot: [0, 0, -0.35], color: c1, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.012, 0.038, 0.004), pos: [0, -rad * 0.9, rad * 0.42], rot: [0, 0, -0.35], color: c1, disposeSource: true },
    ]);
    p.add(new THREE.Mesh(legGeo, detailMat));
    parent.add(p);
    segPivots.push(p);
    parent = p;
  }

  // 三叶晶莹扇尾合批为 1 个 Mesh
  const tailFanGroup = new THREE.Group();
  tailFanGroup.position.set(-0.045, -0.005, 0);
  const fanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.2,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fanParts = [];
  for (const ang of [-0.36, 0, 0.36]) {
    const bGeo = new THREE.CircleGeometry(0.046, 8);
    bGeo.scale(1.45, 0.52, 1);
    bGeo.rotateX(Math.PI * 0.5);
    fanParts.push({
      geo: bGeo,
      pos: [-0.038, 0, Math.sin(ang) * 0.036],
      rot: [0, ang, 0],
      color: c2,
      disposeSource: true,
    });
  }
  const fanMesh = new THREE.Mesh(mergeWithVertexColors(fanParts), fanMat);
  fanMesh.userData.skipAnimeOutline = true;
  tailFanGroup.add(fanMesh);
  parent.add(tailFanGroup);

  const ownedGeos = [];
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false;
      if (o.geometry) ownedGeos.push(o.geometry);
    }
  });
  const baseScale = opts.scale || 1;
  root.scale.setScalar(baseScale);

  let phase = 0;
  return {
    group: root,
    update(dt, animOpts = {}) {
      const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
      const speed = Number.isFinite(animOpts.swimSpeed) ? animOpts.swimSpeed : 1;
      const excited = Number(animOpts.excited) || 0;
      const flop = Number(animOpts.flop) || 0;
      phase += safeDt * (5.2 + speed * 4.5 + excited * 5.0 + flop * 7.5);
      for (let i = 0; i < segPivots.length; i++) {
        const amp = (0.09 + flop * 0.14 + excited * 0.08) * (0.6 + i * 0.18);
        segPivots[i].rotation.z = Math.sin(phase - i * 0.55) * amp - 0.11;
      }
      for (let i = 0; i < antPivots.length; i++) {
        const a = antPivots[i];
        a.pivot.rotation.y = Math.sin(phase * 0.65 + a.side) * 0.16;
        a.pivot.rotation.z = Math.cos(phase * 0.5 + a.side) * 0.1;
      }
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      shellMat.dispose();
      detailMat.dispose();
      fanMat.dispose();
    },
  };
}

function createSnailActor(profile, opts) {
  const root = new THREE.Group();
  root.name = `ExquisiteSnail_${profile.id}`;
  const isAq = opts.mode === 'aquarium';
  const c0 = toHexCss(profile.colors?.[0], '#566d52');
  const c1 = toHexCss(profile.colors?.[1], '#95ad88');
  const c2 = toHexCss(profile.colors?.[2], '#3e4f3b');

  // 螺旋纹螺壳贴图
  const shellTex = getOrCreateCached(TEX_CACHE, `snail_shell_tex_${profile.id}`, () => {
    const target = makeScaledTextureCanvas(256, 128);
    if (!target) return makeFallbackTexture(hexToInt(c0, 0x566d52));
    const { canvas: cv, ctx: g } = target;
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, mixHex(c2, '#182419', 0.45));
    grad.addColorStop(0.45, c0);
    grad.addColorStop(0.85, c1);
    grad.addColorStop(1, mixHex(c1, '#e8f5da', 0.35));
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    for (let x = 0; x < 256; x += 7) {
      g.strokeStyle = x % 14 === 0 ? 'rgba(20, 32, 22, 0.34)' : 'rgba(235, 248, 220, 0.22)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 8, 128);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex);
  });

  // 对数螺线 3.2 圈真实田螺壳
  const shellGeo = getOrCreateCached(GEO_CACHE, 'exquisite_snail_shell_v1', () => {
    const steps = 42;
    const radSeg = 12;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0=螺尖, 1=螺口
      const angle = t * Math.PI * 2 * 3.15;
      const majorR = 0.012 + Math.pow(t, 1.38) * 0.115;
      const tubeR = 0.008 + Math.pow(t, 1.42) * 0.088;
      const cx = -0.08 + Math.cos(angle) * majorR * 0.82 - (1 - t) * 0.06;
      const cy = 0.02 + Math.sin(angle) * majorR * 0.85 + (1 - t) * 0.08;
      const cz = (1 - t) * 0.085 - 0.025;
      for (let j = 0; j <= radSeg; j++) {
        const phi = (j / radSeg) * Math.PI * 2;
        const nx = Math.cos(angle) * Math.cos(phi);
        const ny = Math.sin(angle) * Math.cos(phi);
        const nz = Math.sin(phi);
        positions.push(cx + nx * tubeR, cy + ny * tubeR, cz + nz * tubeR);
        uvs.push(t, j / radSeg);
      }
    }
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < radSeg; j++) {
        const a = i * (radSeg + 1) + j;
        const b = (i + 1) * (radSeg + 1) + j;
        const c = (i + 1) * (radSeg + 1) + (j + 1);
        const d = i * (radSeg + 1) + (j + 1);
        indices.push(a, b, c, a, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return markShared(geo);
  });

  const shellMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    roughness: 0.24,
    metalness: 0.14,
    emissive: new THREE.Color(c0),
    emissiveIntensity: isAq ? 0.14 : 0.04,
  });
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  root.add(shellMesh);

  // 软体螺足 + 摆动触角眼柄
  const footMat = new THREE.MeshStandardMaterial({
    color: hexToInt(mixHex(c2, '#a8b896', 0.35), 0x6b7c5e),
    roughness: 0.42,
    metalness: 0.05,
  });
  const footGeo = new THREE.CapsuleGeometry(0.048, 0.2, 6, 10);
  footGeo.rotateZ(Math.PI * 0.5);
  footGeo.scale(1.0, 0.62, 0.88);
  const footMesh = new THREE.Mesh(footGeo, footMat);
  footMesh.position.set(0.06, -0.072, 0.01);
  root.add(footMesh);

  const stalkGroup = new THREE.Group();
  stalkGroup.position.set(0.17, -0.045, 0.01);
  const stalkParts = [];
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, side * 0.016),
      new THREE.Vector3(0.045, 0.042, side * 0.032),
      new THREE.Vector3(0.072, 0.078, side * 0.042),
    ]);
    stalkParts.push(
      { geo: new THREE.TubeGeometry(curve, 6, 0.006, 5, false), color: hexToInt(c1, 0x95ad88), disposeSource: true },
      { geo: new THREE.SphereGeometry(0.012, 7, 6), pos: [0.074, 0.08, side * 0.043], color: 0xccf73a, disposeSource: true },
      { geo: new THREE.SphereGeometry(0.006, 6, 5), pos: [0.082, 0.082, side * 0.045], color: 0x14181f, disposeSource: true }
    );
  }
  const stalkGeo = mergeWithVertexColors(stalkParts, { name: 'SnailStalks' });
  const stalkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.22 });
  stalkGroup.add(new THREE.Mesh(stalkGeo, stalkMat));
  root.add(stalkGroup);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: cosmetic fish actor
      if (opts?.mode === 'aquarium') {
        o.userData.skipAnimeOutline = true;
        o.userData.skipPlanarReflection = true;
      }
    }
  });
  root.scale.setScalar(opts.scale || 1);

  let phase = 0;
  return {
    group: root,
    update(dt, animOpts = {}) {
      const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
      const flop = Number(animOpts.flop) || 0;
      phase += safeDt * (2.6 + flop * 4.5);
      stalkGroup.rotation.z = Math.sin(phase) * (0.14 + flop * 0.14);
      stalkGroup.rotation.y = Math.cos(phase * 0.8) * 0.12;
      shellMesh.rotation.z = Math.sin(phase * 0.5) * 0.04;
    },
    dispose() {
      footGeo.dispose();
      stalkGeo.dispose();
      shellMat.dispose();
      footMat.dispose();
      stalkMat.dispose();
    },
  };
}

function createTurtleActor(profile, opts) {
  const root = new THREE.Group();
  root.name = `ExquisiteTurtle_${profile.id}`;
  const isAq = opts.mode === 'aquarium';
  const c0 = toHexCss(profile.colors?.[0], '#4b694f');
  const c1 = toHexCss(profile.colors?.[1], '#92ad8e');
  const c2 = toHexCss(profile.colors?.[2], '#324a36');

  const shellTex = getOrCreateCached(TEX_CACHE, `turtle_carapace_tex_${profile.id}`, () => {
    const S = 256;
    const target = makeScaledTextureCanvas(S, S);
    if (!target) return makeFallbackTexture(hexToInt(c0, 0x4b694f));
    const { canvas: cv, ctx: g } = target;
    const rg = g.createRadialGradient(S * 0.5, S * 0.5, 18, S * 0.5, S * 0.5, S * 0.5);
    rg.addColorStop(0, mixHex(c2, '#1d2e1f', 0.25));
    rg.addColorStop(0.58, c0);
    rg.addColorStop(0.84, c1);
    rg.addColorStop(1, mixHex(c1, '#dce8d0', 0.35));
    g.fillStyle = rg;
    g.fillRect(0, 0, S, S);
    // 软甲革质放射纹与自然斑点
    g.strokeStyle = 'rgba(24, 38, 26, 0.24)';
    g.lineWidth = 2.2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.beginPath();
      g.moveTo(S * 0.5 + Math.cos(a) * 18, S * 0.5 + Math.sin(a) * 18);
      g.lineTo(S * 0.5 + Math.cos(a) * 116, S * 0.5 + Math.sin(a) * 116);
      g.stroke();
    }
    const rng = makePrng(hashSeed('softshell_spots'));
    for (let i = 0; i < 48; i++) {
      g.fillStyle = i % 2 ? 'rgba(24, 38, 25, 0.28)' : 'rgba(218, 236, 198, 0.22)';
      g.beginPath();
      g.arc(28 + rng() * 200, 28 + rng() * 200, 2.5 + rng() * 5, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex);
  });

  const shellMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    roughness: 0.26,
    metalness: 0.1,
    emissive: new THREE.Color(c0),
    emissiveIntensity: isAq ? 0.14 : 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.08,
  });

  // 圆润圆穹背甲 + 宽厚裙边
  const domeGeo = new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  domeGeo.scale(1.22, 0.48, 1.0);
  const domeMesh = new THREE.Mesh(domeGeo, shellMat);
  domeMesh.position.set(-0.02, -0.01, 0);
  root.add(domeMesh);

  const skirtGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.028, 18);
  skirtGeo.scale(1.2, 1.0, 0.98);
  const skirtMesh = new THREE.Mesh(skirtGeo, shellMat);
  skirtMesh.position.set(-0.02, -0.022, 0);
  root.add(skirtMesh);

  // 伸缩尖吻颈头 + 立体金瞳鱼眼
  const headPivot = new THREE.Group();
  headPivot.position.set(0.22, -0.01, 0);
  const headParts = [
    { geo: new THREE.CapsuleGeometry(0.036, 0.12, 5, 8), pos: [0.06, 0.018, 0], rot: [0, 0, Math.PI * 0.5 - 0.2], color: hexToInt(c2, 0x324a36), disposeSource: true },
    { geo: new THREE.ConeGeometry(0.02, 0.055, 8), pos: [0.155, 0.032, 0], rot: [0, 0, -Math.PI * 0.46], color: hexToInt(c1, 0x92ad8e), disposeSource: true },
  ];
  for (const side of [-1, 1]) {
    headParts.push(
      { geo: new THREE.SphereGeometry(0.014, 7, 6), pos: [0.115, 0.042, side * 0.026], color: 0xebd97c, disposeSource: true },
      { geo: new THREE.SphereGeometry(0.008, 6, 5), pos: [0.124, 0.044, side * 0.032], color: 0x10151c, disposeSource: true },
      { geo: new THREE.SphereGeometry(0.003, 5, 4), pos: [0.128, 0.048, side * 0.035], color: 0xffffff, disposeSource: true }
    );
  }
  const headGeo = mergeWithVertexColors(headParts, { name: 'TurtleHead' });
  headPivot.add(new THREE.Mesh(headGeo, skinMat));
  root.add(headPivot);

  // 4 只可蛙泳划水的蹼状四肢
  const flippers = [];
  const flipGeo = new THREE.SphereGeometry(0.052, 8, 6);
  flipGeo.scale(1.42, 0.34, 0.85);
  const flipMat = new THREE.MeshStandardMaterial({ color: hexToInt(c2, 0x324a36), roughness: 0.34 });
  for (const [fx, fz, isFront, side] of [
    [0.12, 0.16, true, 1],
    [0.12, -0.16, true, -1],
    [-0.16, 0.15, false, 1],
    [-0.16, -0.15, false, -1],
  ]) {
    const p = new THREE.Group();
    p.position.set(fx, -0.038, fz);
    const fm = new THREE.Mesh(flipGeo, flipMat);
    fm.position.set(isFront ? 0.03 : -0.03, 0, side * 0.045);
    p.add(fm);
    root.add(p);
    flippers.push({ pivot: p, isFront, side });
  }

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: cosmetic fish actor
      if (opts?.mode === 'aquarium') {
        o.userData.skipAnimeOutline = true;
        o.userData.skipPlanarReflection = true;
      }
    }
  });
  root.scale.setScalar(opts.scale || 1);

  let phase = 0;
  return {
    group: root,
    update(dt, animOpts = {}) {
      const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
      const speed = Number.isFinite(animOpts.swimSpeed) ? animOpts.swimSpeed : 1;
      const excited = Number(animOpts.excited) || 0;
      const flop = Number(animOpts.flop) || 0;
      phase += safeDt * (3.2 + speed * 2.8 + excited * 3.5 + flop * 5.2);
      for (let i = 0; i < flippers.length; i++) {
        const f = flippers[i];
        const offset = f.isFront ? 0 : Math.PI * 0.85;
        const stroke = Math.sin(phase + offset);
        f.pivot.rotation.y = f.side * (stroke * 0.52 + (f.isFront ? 0.25 : -0.25));
        f.pivot.rotation.x = f.side * Math.cos(phase + offset) * 0.22;
      }
      headPivot.rotation.z = Math.sin(phase * 0.6) * 0.09;
      headPivot.position.x = 0.22 + Math.sin(phase * 0.45) * 0.018;
    },
    dispose() {
      domeGeo.dispose();
      skirtGeo.dispose();
      headGeo.dispose();
      flipGeo.dispose();
      shellMat.dispose();
      skinMat.dispose();
      flipMat.dispose();
    },
  };
}

// ============================================================================
// 6. 9 款柳江奇趣盲盒精雕 3D 微缩实物（全部独特，正面朝 +Z，顶面朝 +Y）
// ============================================================================

function getCurioLabelTexture(kind) {
  return getOrCreateCached(TEX_CACHE, `curio_tex_v1_${kind}`, () => {
    const W = 256;
    const H = 256;
    const target = makeScaledTextureCanvas(W, H);
    if (!target) return makeFallbackTexture(0xccf73a);
    const { canvas: cv, ctx: g } = target;

    if (kind === 'nokia_screen') {
      g.fillStyle = '#9fd378';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#2a3d20';
      g.lineWidth = 8;
      g.strokeRect(8, 8, W - 16, H - 16);
      // 信号柱 + 2 格电量
      g.fillStyle = '#203119';
      for (let i = 0; i < 4; i++) g.fillRect(22 + i * 11, 46 - i * 7, 7, 14 + i * 7);
      g.strokeRect(184, 24, 46, 24);
      g.fillRect(230, 31, 6, 10);
      g.fillRect(190, 29, 14, 14);
      g.fillRect(207, 29, 14, 14);
      // 贪吃蛇像素 + 文字
      g.font = 'bold 28px monospace';
      g.textAlign = 'center';
      g.fillText('NOKIA 3310', 128, 104);
      g.fillRect(54, 144, 96, 14);
      g.fillRect(136, 144, 14, 46);
      g.fillRect(178, 176, 14, 14);
      g.font = 'bold 22px "PingFang SC", sans-serif';
      g.fillText('柳江捞起·2格电', 128, 224);
    } else if (kind === 'luosifen_pack') {
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#ff4655');
      bg.addColorStop(0.6, '#e62e3d');
      bg.addColorStop(1, '#c91c2b');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ccf73a';
      g.fillRect(0, 14, W, 38);
      g.fillStyle = '#14181f';
      g.font = '900 22px "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.fillText('柳州正宗 · 真空防水', 128, 41);
      // 碗与红油螺蛳粉图案
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(128, 144, 62, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ea580c';
      g.beginPath();
      g.arc(128, 144, 52, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fffbeb';
      g.lineWidth = 4;
      for (let i = -2; i <= 2; i++) {
        g.beginPath();
        g.arc(128 + i * 7, 144, 24 + Math.abs(i) * 4, 0.3, Math.PI * 1.4);
        g.stroke();
      }
      g.fillStyle = '#22c55e';
      g.fillRect(102, 118, 18, 12);
      g.fillStyle = '#facc15';
      g.fillRect(136, 122, 24, 14);
      g.fillStyle = '#ffffff';
      g.font = '900 32px "PingFang SC", sans-serif';
      g.fillText('灵魂螺蛳粉', 128, 236);
    } else if (kind === 'dongmen_coin') {
      const rg = g.createRadialGradient(128, 128, 24, 128, 128, 128);
      rg.addColorStop(0, '#e3ae48');
      rg.addColorStop(0.74, '#be8428');
      rg.addColorStop(1, '#7c5518');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#f8d882';
      g.lineWidth = 10;
      g.beginPath();
      g.arc(128, 128, 114, 0, Math.PI * 2);
      g.stroke();
      // 铜绿包浆点缀
      g.fillStyle = 'rgba(0, 184, 148, 0.45)';
      g.beginPath();
      g.arc(62, 74, 26, 0, Math.PI * 2);
      g.arc(198, 184, 22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#4f330a';
      g.font = '900 44px "Songti SC", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('东', 128, 52);
      g.fillText('门', 128, 206);
      g.fillText('通', 204, 128);
      g.fillText('宝', 52, 128);
    } else if (kind === 'cassette_label') {
      g.fillStyle = '#fcf8ec';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ccf73a';
      g.fillRect(0, 0, W, 62);
      g.fillStyle = '#ff4d5a';
      g.fillRect(0, 62, W, 14);
      g.fillStyle = '#14181f';
      g.font = '900 24px "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.fillText('1998 柳州夜市金曲', 128, 40);
      g.font = 'bold 18px monospace';
      g.fillText('SIDE A · FIVE STAR ST.', 128, 108);
      g.fillStyle = '#14181f';
      g.fillRect(36, 134, 184, 58);
    } else if (kind === 'celadon_crackle') {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#a6e5d5');
      grad.addColorStop(0.45, '#5cc5ac');
      grad.addColorStop(1, '#328f7c');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // 宋窑冰裂纹细线
      const rng = makePrng(hashSeed('yaobu_celadon'));
      g.strokeStyle = 'rgba(225, 255, 246, 0.45)';
      g.lineWidth = 1.4;
      for (let i = 0; i < 36; i++) {
        let x = rng() * W;
        let y = rng() * H;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (rng() - 0.5) * 56;
          y += (rng() - 0.5) * 48;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return finalizeStaticFishTexture(tex);
  });
}

function createCurioActor(profile, opts) {
  const root = new THREE.Group();
  root.name = `ExquisiteCurio_${profile.id}`;
  const inner = new THREE.Group();
  root.add(inner);

  const ownedGeos = [];
  const ownedMats = [];
  const trackGeo = (g) => { ownedGeos.push(g); return g; };
  const trackMat = (m) => { ownedMats.push(m); return m; };
  const vtxMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.28,
  }));

  const id = profile.id;
  if (id === 'curio_nokia_brick') {
    const parts = [
      { geo: new THREE.BoxGeometry(0.165, 0.33, 0.068), pos: [0, 0, 0], color: 0x22324c, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.142, 0.305, 0.074), pos: [0, 0, 0.002], color: 0xcbd5e1, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.128, 0.125, 0.014), pos: [0, 0.068, 0.036], color: 0x162133, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.012, 0.016, 0.085, 8), pos: [0.05, 0.195, -0.006], color: 0x181d26, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.056, 0.022, 0.014), pos: [0, -0.012, 0.04], color: 0x38bdf8, disposeSource: true },
    ];
    for (let r = 0; r < 4; r++) {
      for (let c = -1; c <= 1; c++) {
        parts.push({
          geo: new THREE.BoxGeometry(0.03, 0.018, 0.014),
          pos: [c * 0.04, -0.052 - r * 0.027, 0.04],
          color: 0xe6edf5,
          disposeSource: true,
        });
      }
    }
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(parts)), vtxMat));
    const scrTex = getCurioLabelTexture('nokia_screen');
    const scrMat = trackMat(new THREE.MeshStandardMaterial({
      map: scrTex,
      emissive: new THREE.Color(0x9fd378),
      emissiveMap: scrTex,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    }));
    const scr = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.112, 0.108)), scrMat);
    scr.position.set(0, 0.068, 0.045);
    inner.add(scr);
  } else if (id === 'curio_bike_bell') {
    const parts = [
      { geo: new THREE.SphereGeometry(0.145, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), pos: [0, -0.02, 0], color: 0x38bdf8, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.148, 0.152, 0.038, 16), pos: [0, -0.038, 0], color: 0x1e2530, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10), pos: [0, 0.125, 0], color: 0xe2e8f0, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.095, 0.026, 0.036), pos: [0.155, -0.022, 0.02], rot: [0, -0.2, 0.18], color: 0xccf73a, disposeSource: true },
      // 车把卡箍
      { geo: new THREE.TorusGeometry(0.042, 0.012, 6, 12), pos: [0, -0.095, 0], rot: [0, Math.PI * 0.5, 0], color: 0x262f3b, disposeSource: true },
      // 鲜绿柳江青苔团簇
      { geo: new THREE.DodecahedronGeometry(0.048, 0), pos: [-0.068, 0.072, 0.072], scale: [1.2, 0.65, 1.0], color: 0x4ade80, disposeSource: true },
      { geo: new THREE.DodecahedronGeometry(0.034, 0), pos: [-0.025, 0.098, 0.062], scale: [1.1, 0.6, 0.9], color: 0x22c55e, disposeSource: true },
      { geo: new THREE.DodecahedronGeometry(0.026, 0), pos: [-0.105, 0.042, 0.056], scale: [1.0, 0.7, 1.0], color: 0x86efac, disposeSource: true },
    ];
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(parts)), vtxMat));
  } else if (id === 'curio_luosifen_pack') {
    // 饱满双层真空枕式袋
    const pouchGeo = trackGeo(new THREE.SphereGeometry(0.165, 14, 10));
    pouchGeo.scale(0.86, 1.06, 0.34);
    const packMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xe62e3d,
      roughness: 0.28,
      metalness: 0.24,
    }));
    inner.add(new THREE.Mesh(pouchGeo, packMat));
    const sealParts = [
      { geo: new THREE.BoxGeometry(0.285, 0.028, 0.016), pos: [0, 0.172, 0], color: 0xccf73a, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.285, 0.028, 0.016), pos: [0, -0.172, 0], color: 0xccf73a, disposeSource: true },
    ];
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(sealParts)), vtxMat));
    const labelTex = getCurioLabelTexture('luosifen_pack');
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.32, metalness: 0.12 }));
    const front = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.23, 0.27)), labelMat);
    front.position.set(0, 0, 0.058);
    inner.add(front);
  } else if (id === 'curio_drift_bottle') {
    // 晶莹海玻璃漂流瓶 + 瓶内可见绑红绳卷轴信纸！
    const profilePts = [
      new THREE.Vector2(0.0, -0.16),
      new THREE.Vector2(0.095, -0.155),
      new THREE.Vector2(0.105, -0.12),
      new THREE.Vector2(0.105, 0.04),
      new THREE.Vector2(0.044, 0.115),
      new THREE.Vector2(0.044, 0.175),
      new THREE.Vector2(0.054, 0.186),
      new THREE.Vector2(0.042, 0.19),
    ];
    const glassGeo = trackGeo(new THREE.LatheGeometry(profilePts, 16));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x8be2ff,
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const bottleGlass = new THREE.Mesh(glassGeo, glassMat);
    bottleGlass.userData.skipAnimeOutline = true;
    inner.add(bottleGlass);

    // 瓶内卷轴纸条 + 红绳 + 软木塞
    const insideParts = [
      { geo: new THREE.CylinderGeometry(0.036, 0.03, 0.068, 10), pos: [0, 0.195, 0], color: 0xc2854c, disposeSource: true },
      { geo: new THREE.TorusGeometry(0.046, 0.008, 6, 12), pos: [0, 0.145, 0], rot: [Math.PI * 0.5, 0, 0], color: 0xff4d5a, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.036, 0.038, 0.17, 10), pos: [0.01, -0.045, 0], rot: [0.06, 0, -0.18], color: 0xfff6dc, disposeSource: true },
      { geo: new THREE.TorusGeometry(0.039, 0.005, 5, 10), pos: [0.01, -0.045, 0], rot: [Math.PI * 0.5 + 0.06, -0.18, 0], color: 0xff4d5a, disposeSource: true },
    ];
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(insideParts)), vtxMat));
  } else if (id === 'curio_dongmen_coin') {
    // 真实外圆内方古铜钱（ExtrudeGeometry 环形挖方孔！）
    const coinShape = new THREE.Shape();
    coinShape.absarc(0, 0, 0.165, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.moveTo(-0.044, -0.044);
    hole.lineTo(0.044, -0.044);
    hole.lineTo(0.044, 0.044);
    hole.lineTo(-0.044, 0.044);
    hole.closePath();
    coinShape.holes.push(hole);
    const coinGeo = trackGeo(new THREE.ExtrudeGeometry(coinShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 1,
      curveSegments: 16,
    }));
    coinGeo.translate(0, 0, -0.014);
    const posAttr = coinGeo.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvs[i * 2] = posAttr.getX(i) / 0.34 + 0.5;
      uvs[i * 2 + 1] = posAttr.getY(i) / 0.34 + 0.5;
    }
    coinGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const coinMat = trackMat(new THREE.MeshStandardMaterial({
      map: getCurioLabelTexture('dongmen_coin'),
      roughness: 0.34,
      metalness: 0.68,
    }));
    inner.add(new THREE.Mesh(coinGeo, coinMat));
  } else if (id === 'curio_wuling_keychain') {
    const parts = [
      // 铬金属环 + 挂链
      { geo: new THREE.TorusGeometry(0.052, 0.009, 8, 16), pos: [0, 0.145, 0], color: 0xe2e8f0, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.012, 0.012, 0.055, 8), pos: [0, 0.088, 0], color: 0xccf73a, disposeSource: true },
      // 哑光炭黑精铸牌身 + 镀铬边框
      { geo: new THREE.BoxGeometry(0.21, 0.17, 0.026), pos: [0, -0.025, 0], color: 0x161b24, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.224, 0.184, 0.018), pos: [0, -0.025, -0.002], color: 0xdbe3ec, disposeSource: true },
    ];
    // 标志性 3D 红五菱五钻徽标
    for (const [dx, dy, rz] of [
      [0, 0.016, 0],
      [-0.036, -0.018, 0.52],
      [0.036, -0.018, -0.52],
      [-0.068, -0.044, 0.95],
      [0.068, -0.044, -0.95],
    ]) {
      parts.push({
        geo: new THREE.OctahedronGeometry(0.024, 0),
        pos: [dx, dy - 0.02, 0.018],
        scale: [0.68, 1.18, 0.34],
        rot: [0, 0, rz],
        color: 0xff3848,
        disposeSource: true,
      });
    }
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(parts)), vtxMat));
  } else if (id === 'curio_cassette_tape') {
    const parts = [
      { geo: new THREE.BoxGeometry(0.32, 0.20, 0.038), pos: [0, 0, 0], color: 0x1a202c, disposeSource: true },
      { geo: new THREE.BoxGeometry(0.21, 0.036, 0.044), pos: [0, -0.084, 0], color: 0x2d3748, disposeSource: true },
      // 双磁带卷盘白齿
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.044, 12), pos: [-0.068, -0.004, 0.003], rot: [Math.PI * 0.5, 0, 0], color: 0xf8fafc, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.044, 12), pos: [0.068, -0.004, 0.003], rot: [Math.PI * 0.5, 0, 0], color: 0xf8fafc, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.016, 0.016, 0.048, 8), pos: [-0.068, -0.004, 0.004], rot: [Math.PI * 0.5, 0, 0], color: 0x14181f, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.016, 0.016, 0.048, 8), pos: [0.068, -0.004, 0.004], rot: [Math.PI * 0.5, 0, 0], color: 0x14181f, disposeSource: true },
      // 透明视窗内棕褐色磁带卷
      { geo: new THREE.BoxGeometry(0.085, 0.036, 0.042), pos: [0, -0.004, 0.001], color: 0x5c3822, disposeSource: true },
    ];
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(parts)), vtxMat));
    const lblMat = trackMat(new THREE.MeshStandardMaterial({ map: getCurioLabelTexture('cassette_label'), roughness: 0.45 }));
    const lbl = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.275, 0.125)), lblMat);
    lbl.position.set(0, 0.022, 0.0205);
    inner.add(lbl);
  } else if (id === 'curio_yaobu_shard') {
    // 宋式窑埠冰裂纹青瓷茶盏
    const cupPts = [
      new THREE.Vector2(0.0, -0.095),
      new THREE.Vector2(0.058, -0.095),
      new THREE.Vector2(0.062, -0.072),
      new THREE.Vector2(0.108, -0.035),
      new THREE.Vector2(0.132, 0.045),
      new THREE.Vector2(0.146, 0.092),
      new THREE.Vector2(0.135, 0.095),
      new THREE.Vector2(0.118, 0.04),
      new THREE.Vector2(0.088, -0.042),
      new THREE.Vector2(0.0, -0.062),
    ];
    const cupGeo = trackGeo(new THREE.LatheGeometry(cupPts, 18));
    const cupMat = trackMat(new THREE.MeshStandardMaterial({
      map: getCurioLabelTexture('celadon_crackle'),
      roughness: 0.14,
      metalness: 0.12,
      emissive: new THREE.Color(0x287866),
      emissiveIntensity: 0.14,
    }));
    inner.add(new THREE.Mesh(cupGeo, cupMat));
  } else {
    // curio_neon_lantern 漂流祈福电子河灯：碧玉荷叶托盘 + 双层粉瓣莲花 + 青柠发光灯芯
    const padParts = [
      { geo: new THREE.CylinderGeometry(0.18, 0.175, 0.016, 16), pos: [0, -0.065, 0], color: 0x059669, disposeSource: true },
      { geo: new THREE.CylinderGeometry(0.155, 0.155, 0.018, 16), pos: [0, -0.06, 0], color: 0x10b981, disposeSource: true },
    ];
    inner.add(new THREE.Mesh(trackGeo(mergeWithVertexColors(padParts)), vtxMat));

    const petalMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.06,
      emissive: new THREE.Color(0xff5ea8),
      emissiveIntensity: 0.34,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    }));
    const petalParts = [];
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 8 : 6;
      const tilt = layer === 0 ? 0.76 : 0.42;
      const rad = layer === 0 ? 0.088 : 0.056;
      const py = layer === 0 ? -0.02 : 0.005;
      const col = layer === 0 ? 0xff7eb9 : 0xffb8d9;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + layer * 0.4;
        const gPetal = new THREE.SphereGeometry(0.072, 8, 6, 0, Math.PI, 0, Math.PI * 0.72);
        gPetal.scale(0.68, 1.32, 0.32);
        const m4 = new THREE.Matrix4().compose(
          new THREE.Vector3(Math.cos(ang) * rad, py, Math.sin(ang) * rad),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, -ang + Math.PI * 0.5, 0, 'YXZ')),
          new THREE.Vector3(1, 1, 1)
        );
        gPetal.applyMatrix4(m4);
        petalParts.push({ geo: gPetal, color: col, disposeSource: true });
      }
    }
    const petalsMesh = new THREE.Mesh(trackGeo(mergeWithVertexColors(petalParts)), petalMat);
    petalsMesh.userData.skipAnimeOutline = true;
    inner.add(petalsMesh);
    const coreMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xf4ff9c,
      emissive: new THREE.Color(0xccf73a),
      emissiveIntensity: 1.25,
      roughness: 0.12,
    }));
    const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.042, 1)), coreMat);
    core.position.set(0, 0.005, 0);
    core.userData.skipAnimeOutline = true;
    inner.add(core);
  }

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: cosmetic fish actor
      if (opts?.mode === 'aquarium') {
        o.userData.skipAnimeOutline = true;
        o.userData.skipPlanarReflection = true;
      }
    }
  });
  root.scale.setScalar(opts.scale || 1);

  let phase = 0;
  return {
    group: root,
    update(dt, animOpts = {}) {
      const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
      const flop = Number(animOpts.flop) || 0;
      phase += safeDt * (2.6 + flop * 2.2);
      inner.position.y = Math.sin(phase) * (0.012 + flop * 0.012);
      inner.rotation.z = Math.sin(phase * 0.85) * (0.06 + flop * 0.06);
      inner.rotation.y = Math.sin(phase * 0.65) * 0.16;
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

// ============================================================================
// 7. 主导出 1：createExquisiteCatchActor(item, opts)
// ============================================================================

/**
 * 创建精雕 3D 活体鱼 / 水产 / 柳江奇趣盲盒 Actor
 * @param {object} item FISHING_CATALOG 条目或精简 aquariumFish 记录
 * @param {{ scale?: number, mode?: 'showcase' | 'aquarium' }} [opts]
 * @returns {{ group: THREE.Group, update: (dt: number, animOpts?: { swimSpeed?: number, excited?: number, flop?: number }) => void, dispose: () => void }}
 */
function tagAquariumActorFlags(actor, mode) {
  if (!actor || !actor.group || mode !== 'aquarium') return actor;
  actor.group.traverse((o) => {
    if (o.isMesh) {
      o.userData.skipAnimeOutline = true;
      o.userData.skipPlanarReflection = true;
    }
  });
  return actor;
}

export function createExquisiteCatchActor(item, opts = {}) {
  const profile = resolveAquariumFishItem(item);
  const mode = opts.mode === 'aquarium' ? 'aquarium' : 'showcase';
  const scale = Number.isFinite(Number(opts.scale)) ? Number(opts.scale) : 1;

  if (profile.rarity === 'curio' || profile.artType === 'curio') {
    return tagAquariumActorFlags(createCurioActor(profile, { scale, mode }), mode);
  }
  if (profile.artType === 'shrimp') {
    return tagAquariumActorFlags(createShrimpActor(profile, { scale, mode }), mode);
  }
  if (profile.artType === 'snail') {
    return tagAquariumActorFlags(createSnailActor(profile, { scale, mode }), mode);
  }
  if (profile.artType === 'turtle') {
    return tagAquariumActorFlags(createTurtleActor(profile, { scale, mode }), mode);
  }

  // --- 标准精雕真 3D 活体鱼（鲤/鲫/锦鲤/鲶/鳜/白条/鳗鲡等）---
  const spec = BODY_SPECS[profile.bodyClass] || BODY_SPECS.deepCarp;
  const isAquarium = mode === 'aquarium';
  const isBoss = profile.rarity === 'boss';

  const root = new THREE.Group();
  root.name = `ExquisiteFish_${profile.id}`;
  const animRoot = new THREE.Group();
  root.add(animRoot);

  // 共享缓存高精贴图（按品种缓存，零重复绘制）
  const bodyTex = getFishBodyTexture(profile);
  const bumpTex = getFishBumpTexture(Boolean(profile.scaleless));
  const finTex = getFishFinTexture(profile);

  const emissiveTint = new THREE.Color(hexToInt(profile.emissiveColor || profile.colors?.[0], 0x3b7899));
  const baseEmissive = (profile.emissiveBoost || 0.04) + (isAquarium ? 0.14 : 0.04);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: bodyTex,
    bumpMap: bumpTex,
    bumpScale: profile.scaleless ? 0.002 : 0.007,
    roughness: profile.roughness || 0.22,
    metalness: profile.metallic || 0.26,
    emissive: emissiveTint,
    emissiveIntensity: baseEmissive,
  });

  const finMat = new THREE.MeshStandardMaterial({
    map: finTex,
    transparent: true,
    opacity: isBoss ? 0.94 : 0.9,
    roughness: 0.24,
    metalness: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: emissiveTint,
    emissiveIntensity: baseEmissive * 1.15,
  });

  const headDetailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.1,
    metalness: 0.26,
    emissive: new THREE.Color(isBoss ? 0x332200 : 0x0a141c),
    emissiveIntensity: isAquarium ? 0.18 : 0.08,
  });

  // 1) 可实时弯曲 S 波的流线鱼身
  const bodyGeo = createDeformableFishBodyGeometry(spec);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = `FishBody_${profile.id}`;
  animRoot.add(bodyMesh);

  // 2) 丝绸透明尾鳍（带延迟尾鞭柔波）
  const caudalGeo = createDeformableCaudalGeometry(spec, profile);
  const caudalMesh = new THREE.Mesh(caudalGeo, finMat);
  caudalMesh.name = `FishCaudal_${profile.id}`;
  caudalMesh.userData.skipAnimeOutline = true;
  animRoot.add(caudalMesh);

  // 3) 背鳍 + 臀鳍 + 腹鳍合批透明丝鳍
  const medianGeo = createDeformableMedianFinsGeometry(spec, profile);
  const medianMesh = new THREE.Mesh(medianGeo, finMat);
  medianMesh.name = `FishMedianFins_${profile.id}`;
  medianMesh.userData.skipAnimeOutline = true;
  animRoot.add(medianMesh);

  // 4) 左右独立枢轴胸鳍（优雅划水拍动，精确贴合鳃盖后肩位）
  const anchors = getSpecAnchors(spec);
  const pecGeoL = createPectoralFinGeometry(spec, profile, -1);
  const pecGeoR = createPectoralFinGeometry(spec, profile, 1);
  const pecPivotL = new THREE.Group();
  const pecPivotR = new THREE.Group();
  pecPivotL.position.set(anchors.pecPos[0], anchors.pecPos[1], -anchors.pecPos[2]);
  pecPivotR.position.set(anchors.pecPos[0], anchors.pecPos[1], anchors.pecPos[2]);
  const pecMeshL = new THREE.Mesh(pecGeoL, finMat);
  const pecMeshR = new THREE.Mesh(pecGeoR, finMat);
  pecMeshL.userData.skipAnimeOutline = true;
  pecMeshR.userData.skipAnimeOutline = true;
  pecPivotL.add(pecMeshL);
  pecPivotR.add(pecMeshR);
  animRoot.add(pecPivotL, pecPivotR);

  // 5) 头部立体双层眼 + 鱼须 + 鱼王雅冠（共享几何，跟随鱼头轻摆）
  const headDetailsGeo = createFishHeadDetailsGeometry(spec, profile);
  const headDetailMesh = new THREE.Mesh(headDetailsGeo, headDetailMat);
  headDetailMesh.userData.skipAnimeOutline = true;
  animRoot.add(headDetailMesh);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: cosmetic fish actor
      if (opts?.mode === 'aquarium') {
        o.userData.skipAnimeOutline = true;
        o.userData.skipPlanarReflection = true;
      }
    }
  });
  root.scale.setScalar(scale);

  // 实时 S 波脊柱变形状态（零每帧分配）
  const isEel = spec === BODY_SPECS.eel;
  const invLen = 1 / Math.max(0.1, spec.len);
  const snoutX = 0.52 * spec.len;
  const bodyPosAttr = bodyGeo.attributes.position;
  bodyPosAttr.setUsage(THREE.DynamicDrawUsage);
  const bodyArr = bodyPosAttr.array;
  const bodyBase = bodyGeo.userData.basePos;
  const bodyCount = bodyPosAttr.count;

  const caudalPosAttr = caudalGeo.attributes.position;
  caudalPosAttr.setUsage(THREE.DynamicDrawUsage);
  const caudalArr = caudalPosAttr.array;
  const caudalBase = caudalGeo.userData.basePos;
  const caudalEdge = caudalGeo.userData.edgeWeight;
  const caudalCount = caudalPosAttr.count;

  const medianPosAttr = medianGeo.attributes.position;
  medianPosAttr.setUsage(THREE.DynamicDrawUsage);
  const medianArr = medianPosAttr.array;
  const medianBase = medianGeo.userData.basePos;
  const medianEdge = medianGeo.userData.edgeWeight;
  const medianCount = medianPosAttr.count;

  const waveK = isEel ? 10.5 : 5.4;
  let swimPhase = (hashSeed(profile.id) % 628) * 0.01;
  let shimmerClock = 0;
  let deformAccum = 0;

  function applySpineWave(phase, ampScale, flop) {
    // 沿鱼体从吻端 (s=0) 到尾梢 (s=1.45) 传递行波：头部微动稳重、中后躯干柔顺弯折、尾梢大力鞭水
    const baseAmp = (isEel ? 0.056 : 0.038) * ampScale;

    for (let i = 0; i < bodyCount; i++) {
      const i3 = i * 3;
      const x0 = bodyBase[i3];
      const s = Math.max(0, (snoutX - x0) * invLen); // 0=吻部, 1=尾柄
      const env = isEel ? (0.14 + 0.86 * Math.pow(s, 1.15)) : (0.06 + 0.94 * s * s);
      const dz = Math.sin(phase - s * waveK) * baseAmp * env;
      bodyArr[i3] = x0;
      bodyArr[i3 + 1] = bodyBase[i3 + 1];
      bodyArr[i3 + 2] = bodyBase[i3 + 2] + dz;
    }
    bodyPosAttr.needsUpdate = true;

    for (let i = 0; i < caudalCount; i++) {
      const i3 = i * 3;
      const x0 = caudalBase[i3];
      const ew = caudalEdge[i];
      const s = Math.max(0, (snoutX - x0) * invLen);
      const env = isEel ? (0.14 + 0.86 * Math.pow(s, 1.15)) : (0.06 + 0.94 * s * s);
      const dz = Math.sin(phase - s * waveK - ew * 0.65) * baseAmp * env * (1 + ew * 0.42);
      caudalArr[i3] = x0;
      caudalArr[i3 + 1] = caudalBase[i3 + 1];
      caudalArr[i3 + 2] = caudalBase[i3 + 2] + dz;
    }
    caudalPosAttr.needsUpdate = true;

    for (let i = 0; i < medianCount; i++) {
      const i3 = i * 3;
      const x0 = medianBase[i3];
      const ew = medianEdge[i];
      const s = Math.max(0, (snoutX - x0) * invLen);
      const env = isEel ? (0.14 + 0.86 * Math.pow(s, 1.15)) : (0.06 + 0.94 * s * s);
      const dz = Math.sin(phase - s * waveK - ew * 0.52) * baseAmp * env * (1 + ew * 0.28);
      medianArr[i3] = x0;
      medianArr[i3 + 1] = medianBase[i3 + 1];
      medianArr[i3 + 2] = medianBase[i3 + 2] + dz;
    }
    medianPosAttr.needsUpdate = true;

    // 同步头部细件与胸鳍根部的微弱侧摆，保证鱼眼紧贴鱼头绝不错位
    const headS = Math.max(0, (snoutX - anchors.eyePos[0]) * invLen);
    const headEnv = isEel ? (0.14 + 0.86 * Math.pow(headS, 1.15)) : (0.06 + 0.94 * headS * headS);
    const headDz = Math.sin(phase - headS * waveK) * baseAmp * headEnv;
    headDetailMesh.position.z = headDz;
    headDetailMesh.rotation.y = -Math.cos(phase - headS * waveK) * baseAmp * headEnv * waveK * invLen * 0.42;

    const pecS = Math.max(0, (snoutX - anchors.pecPos[0]) * invLen);
    const pecEnv = isEel ? (0.14 + 0.86 * Math.pow(pecS, 1.15)) : (0.06 + 0.94 * pecS * pecS);
    const pecDz = Math.sin(phase - pecS * waveK) * baseAmp * pecEnv;
    pecPivotL.position.z = -anchors.pecPos[2] + pecDz;
    pecPivotR.position.z = anchors.pecPos[2] + pecDz;

    // 胸鳍柔和异步划水
    const pecAmp = 0.24 + flop * 0.28;
    const flapL = Math.sin(phase * 0.85 + 0.4) * pecAmp;
    const flapR = Math.sin(phase * 0.85 - 0.4) * pecAmp;
    pecPivotL.rotation.set(flapL * 0.35, -flapL, flapL * 0.25);
    pecPivotR.rotation.set(-flapR * 0.35, flapR, -flapR * 0.25);

    // 钓起特写时的鲜活甩尾微振
    if (flop > 0.01) {
      animRoot.rotation.x = Math.sin(phase * 0.5) * 0.1 * flop;
      animRoot.rotation.z = Math.cos(phase * 0.7) * 0.08 * flop;
    } else {
      animRoot.rotation.x = 0;
      animRoot.rotation.z = 0;
    }
  }

  // 初始静态第一帧就摆出优雅自然 S 弧线
  applySpineWave(swimPhase, 0.9, 0);

  return {
    group: root,
    update(dt, animOpts = {}) {
      if (!root.visible) return;
      const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
      const swimSpeed = Number.isFinite(animOpts.swimSpeed) ? Math.max(0.15, animOpts.swimSpeed) : 1.0;
      const excited = THREE.MathUtils.clamp(Number(animOpts.excited) || 0, 0, 1.5);
      const flop = THREE.MathUtils.clamp(Number(animOpts.flop) || 0, 0, 1.5);

      const freq = (isEel ? 5.6 : 4.4) * (0.55 + swimSpeed * 0.58) + excited * 4.8 + flop * 8.6;
      swimPhase += safeDt * freq;
      shimmerClock += safeDt;

      // 距离/远景节流：>28m 跳过 CPU 顶点变形，10~28m 降频至 20Hz，近景/特写保持全帧率丝滑
      const dist = Number.isFinite(animOpts.distance)
        ? animOpts.distance
        : Number.isFinite(animOpts.distToCam)
          ? animOpts.distToCam
          : 0;
      let doDeform = true;
      if (flop <= 0.01 && dist > 28) {
        doDeform = false;
      } else if (flop <= 0.01 && dist > 10) {
        deformAccum += safeDt;
        if (deformAccum < 1 / 20) doDeform = false;
        else deformAccum = 0;
      } else {
        deformAccum = 0;
      }

      if (doDeform) {
        const ampScale = 0.72 + Math.min(0.75, swimSpeed * 0.34) + excited * 0.38 + flop * 0.75;
        applySpineWave(swimPhase, ampScale, flop);
      }

      // 传说鱼王与霓虹锦鲤流光微呼吸
      if (isBoss) {
        const pulse = 0.5 + 0.5 * Math.sin(shimmerClock * 3.4);
        bodyMat.emissiveIntensity = baseEmissive * (0.85 + pulse * 0.45);
        finMat.emissiveIntensity = baseEmissive * (1.0 + pulse * 0.55);
      }
    },
    dispose() {
      bodyGeo.dispose();
      caudalGeo.dispose();
      medianGeo.dispose();
      pecGeoL.dispose();
      pecGeoR.dispose();
      bodyMat.dispose();
      finMat.dispose();
      headDetailMat.dispose();
      // headDetailsGeo、bodyTex、bumpTex、finTex 为 markShared 模块缓存，不释放
    },
  };
}

// ============================================================================
// 7b. 主导出 1b：createStudioFishModel(item, opts)
//     车库级 3D 鱼类图鉴展台与真 3D 缩略图专用包装（0 动态光源、共享缓存、严格零泄漏）
// ============================================================================

const STUDIO_SHARED_CACHE = new Map();

function getStudioBubbleGeo() {
  return getOrCreateCached(STUDIO_SHARED_CACHE, 'studio_bubble_geo_v1', () =>
    markShared(new THREE.SphereGeometry(0.016, 8, 6))
  );
}

function getStudioWaterDiscTex() {
  return getOrCreateCached(STUDIO_SHARED_CACHE, 'studio_water_caustic_tex_v1', () => {
    const size = 256;
    const scaled = createScaledCanvas2D(size, size, 1);
    if (!scaled || !scaled.canvas || !scaled.ctx) return null;
    const { canvas, ctx } = scaled;
    const half = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, size * 0.49);
    grad.addColorStop(0.0, 'rgba(186, 242, 255, 0.56)');
    grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.28)');
    grad.addColorStop(0.82, 'rgba(14, 116, 144, 0.10)');
    grad.addColorStop(1.0, 'rgba(14, 116, 144, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.fill();

    // 柔和焦散波纹丝（无生硬网格块）
    ctx.strokeStyle = 'rgba(224, 249, 255, 0.36)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) {
      const r = size * (0.18 + i * 0.12);
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    optimizeStaticCanvasTexture(tex, { keepCanvas: false });
    return markShared(tex);
  });
}

function getStudioWaterDiscGeo() {
  return getOrCreateCached(STUDIO_SHARED_CACHE, 'studio_water_disc_geo_v1', () => {
    const geo = new THREE.PlaneGeometry(1.45, 1.45);
    geo.rotateX(-Math.PI * 0.5);
    return markShared(geo);
  });
}

function getStudioRippleRingGeo() {
  return getOrCreateCached(STUDIO_SHARED_CACHE, 'studio_ripple_ring_geo_v1', () => {
    const geo = new THREE.RingGeometry(0.48, 0.53, 36);
    geo.rotateX(-Math.PI * 0.5);
    return markShared(geo);
  });
}

/**
 * 构建用于 LiveStudioViewport / captureStudioThumbnail 的精雕真 3D 鱼获展台模型
 * @param {object} item FISHING_CATALOG 条目
 * @param {{ unlocked?: boolean, studioWater?: boolean, scale?: number }} [opts]
 * @returns {{ group: THREE.Group, update: (dt: number) => void, dispose: () => void }}
 */
export function createStudioFishModel(item, opts = {}) {
  const profile = resolveAquariumFishItem(item);
  const unlocked = opts.unlocked !== false;
  const studioWater = Boolean(opts.studioWater);
  const isCurio = profile.rarity === 'curio' || profile.artType === 'curio';
  const isBoss = profile.rarity === 'boss';
  const baseScale = Number.isFinite(Number(opts.scale)) ? Number(opts.scale) : isCurio ? 1.35 : 1.15;

  const root = new THREE.Group();
  root.name = `StudioFishRoot_${profile.id}`;

  const actorHolder = new THREE.Group();
  actorHolder.name = `StudioFishHolder_${profile.id}`;
  // 鱼类吻部朝 +X、侧身朝 +Z，微偏 -0.22 rad 使 3/4 镜头直面流线鱼体与丝绸尾鳍；盲盒微转 +0.24 rad 展露立体轮廓
  actorHolder.rotation.y = isCurio ? 0.24 : -0.22;
  root.add(actorHolder);

  const actor = createExquisiteCatchActor(profile, { mode: 'showcase', scale: baseScale });
  actorHolder.add(actor.group);

  // 居中抬离水底，使活鱼在棚拍水域中优雅悬浮游弋
  const tempBox = new THREE.Box3().setFromObject(actor.group);
  const tempSize = new THREE.Vector3();
  const tempCenter = new THREE.Vector3();
  if (!tempBox.isEmpty()) {
    tempBox.getSize(tempSize);
    tempBox.getCenter(tempCenter);
    actor.group.position.sub(tempCenter);
    actor.group.position.y += Math.max(0.14, tempSize.y * 0.55);
  } else {
    actor.group.position.y += 0.22;
  }

  let lockedMat = null;
  if (!unlocked) {
    // 未解锁物种采用深海磨砂琉璃剪影材质（仍保留真 3D 立体轮廓，绝非扁平假剪影）
    lockedMat = new THREE.MeshStandardMaterial({
      color: 0x20425c,
      roughness: 0.44,
      metalness: 0.26,
      emissive: new THREE.Color(0x0b253b),
      emissiveIntensity: 0.36,
      side: THREE.DoubleSide,
    });
    const replacedMats = new Set();
    actor.group.traverse((o) => {
      if (o.isMesh && o.material) {
        const prev = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of prev) {
          if (m && !replacedMats.has(m)) replacedMats.add(m);
        }
        o.material = lockedMat;
      }
    });
  }

  // 展台水体氛围（焦散水底光环 + 14 颗上升微气泡 InstancedMesh，0 动态光源，studioIgnoreBounds 不干扰自动构图）
  let waterDiscMat = null;
  let rippleMat = null;
  let rippleMesh = null;
  let bubbleMesh = null;
  let bubbleMat = null;
  const bubbleSeeds = [];
  const _bDummy = new THREE.Object3D();

  if (studioWater) {
    const discRadiusScale = Math.max(0.85, Math.min(1.65, Math.max(tempSize.x, tempSize.z) * 1.15));
    waterDiscMat = new THREE.MeshBasicMaterial({
      map: getStudioWaterDiscTex(),
      transparent: true,
      opacity: isBoss ? 0.85 : 0.72,
      depthWrite: false,
      color: isBoss ? 0xffe9a8 : profile.rarity === 'rare' ? 0x99f6e4 : 0xbef0ff,
    });
    const waterDisc = new THREE.Mesh(getStudioWaterDiscGeo(), waterDiscMat);
    waterDisc.position.y = -0.02;
    waterDisc.scale.setScalar(discRadiusScale);
    waterDisc.userData.studioIgnoreBounds = true;
    waterDisc.userData.obstacle = false; // collision-allow-passthrough: studio caustic disc
    waterDisc.userData.skipAnimeOutline = true;
    waterDisc.userData.skipPlanarReflection = true;
    root.add(waterDisc);

    rippleMat = new THREE.MeshBasicMaterial({
      color: isBoss ? 0xfde047 : 0x7dd3fc,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    rippleMesh = new THREE.Mesh(getStudioRippleRingGeo(), rippleMat);
    rippleMesh.position.y = -0.012;
    rippleMesh.scale.setScalar(discRadiusScale * 0.95);
    rippleMesh.userData.studioIgnoreBounds = true;
    rippleMesh.userData.obstacle = false; // collision-allow-passthrough: studio ripple ring
    rippleMesh.userData.skipAnimeOutline = true;
    rippleMesh.userData.skipPlanarReflection = true;
    root.add(rippleMesh);

    const BUBBLE_COUNT = 14;
    bubbleMat = new THREE.MeshBasicMaterial({
      color: isBoss ? 0xfff5c2 : 0xe0f9ff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    bubbleMesh = new THREE.InstancedMesh(getStudioBubbleGeo(), bubbleMat, BUBBLE_COUNT);
    bubbleMesh.frustumCulled = false;
    bubbleMesh.userData.studioIgnoreBounds = true;
    bubbleMesh.userData.obstacle = false; // collision-allow-passthrough: studio bubbles
    bubbleMesh.userData.skipAnimeOutline = true;
    bubbleMesh.userData.skipPlanarReflection = true;
    const spreadR = Math.max(0.32, discRadiusScale * 0.44);
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const ang = (i / BUBBLE_COUNT) * Math.PI * 2 + (i % 3) * 0.42;
      const rad = spreadR * (0.28 + ((i * 37) % 100) / 145);
      bubbleSeeds.push({
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad,
        phase: (i * 0.29) % 1,
        speed: 0.22 + (i % 4) * 0.06,
        scale: 0.45 + (i % 5) * 0.2,
      });
    }
    root.add(bubbleMesh);
  }

  root.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: studio preview
      o.userData.skipAnimeOutline = true;
      o.userData.skipPlanarReflection = true;
    }
  });

  // 推进一帧自然弧度，使静态 3D 缩略图即刻具备鲜活游姿
  actor.update?.(0.016, { swimSpeed: 0.9, excited: isBoss ? 0.3 : 0.08, flop: 0 });

  let clock = 0;
  return {
    group: root,
    update(dt = 0.016) {
      const safeDt = Math.min(0.06, Math.max(0.001, Number(dt) || 0.016));
      clock += safeDt;
      actor.update?.(safeDt, {
        swimSpeed: isBoss ? 1.18 : 0.94,
        excited: isBoss ? 0.36 : 0.12,
        flop: 0,
      });
      actorHolder.position.y = Math.sin(clock * 1.9) * 0.026;
      if (rippleMesh && rippleMat) {
        const rp = (clock * 0.45) % 1;
        const sc = 0.72 + rp * 0.72;
        rippleMesh.scale.set(sc, 1, sc);
        rippleMat.opacity = (1 - rp) * 0.34;
      }
      if (bubbleMesh) {
        for (let i = 0; i < bubbleSeeds.length; i++) {
          const b = bubbleSeeds[i];
          const t = (b.phase + clock * b.speed) % 1;
          const y = 0.02 + t * 0.78;
          const sway = Math.sin(clock * 2.4 + i) * 0.03;
          const fadeScale = b.scale * Math.sin(Math.min(1, t) * Math.PI);
          _bDummy.position.set(b.x + sway, y, b.z - sway * 0.6);
          _bDummy.scale.setScalar(Math.max(0.05, fadeScale));
          _bDummy.updateMatrix();
          bubbleMesh.setMatrixAt(i, _bDummy.matrix);
        }
        bubbleMesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      actor.dispose?.();
      lockedMat?.dispose?.();
      waterDiscMat?.dispose?.();
      rippleMat?.dispose?.();
      bubbleMat?.dispose?.();
    },
  };
}

// ============================================================================
// 8. 主导出 2：renderExquisiteFishThumbDataUrl(item, unlocked = true)
//    高精 280x168 水下棚拍风 2D Canvas 插画（通透光斑、鳞片珠光、纤细鳍脉、立体高光眼）
// ============================================================================

function drawStudioWaterBackdrop(g, w, h, rarity, unlocked) {
  const bg = g.createLinearGradient(0, 0, w, h);
  if (!unlocked) {
    bg.addColorStop(0, '#d6e7ef');
    bg.addColorStop(0.55, '#b6d2de');
    bg.addColorStop(1, '#8eb1c2');
  } else if (rarity === 'boss') {
    bg.addColorStop(0, '#fff7d6');
    bg.addColorStop(0.38, '#f8d278');
    bg.addColorStop(0.78, '#2b6a72');
    bg.addColorStop(1, '#143844');
  } else if (rarity === 'rare') {
    bg.addColorStop(0, '#d8fbf0');
    bg.addColorStop(0.45, '#7de0c8');
    bg.addColorStop(1, '#1b7a6d');
  } else if (rarity === 'curio') {
    bg.addColorStop(0, '#fff5e4');
    bg.addColorStop(0.5, '#ffd7b5');
    bg.addColorStop(1, '#4c8f96');
  } else {
    bg.addColorStop(0, '#e2f5fc');
    bg.addColorStop(0.5, '#9ed8ec');
    bg.addColorStop(1, '#3b82a0');
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // 水面柔光散射圆晕
  const glow = g.createRadialGradient(w * 0.5, h * 0.36, 12, w * 0.5, h * 0.44, w * 0.58);
  glow.addColorStop(0, unlocked ? 'rgba(255, 255, 255, 0.62)' : 'rgba(255, 255, 255, 0.36)');
  glow.addColorStop(0.58, 'rgba(255, 255, 255, 0.14)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);

  // 顶部斜射水下焦散光束
  g.save();
  for (let i = 0; i < 5; i++) {
    const rx = w * (0.14 + i * 0.19);
    const beam = g.createLinearGradient(rx, 0, rx - 22, h * 0.85);
    beam.addColorStop(0, rarity === 'boss' && unlocked ? 'rgba(255, 248, 190, 0.36)' : 'rgba(255, 255, 255, 0.26)');
    beam.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(rx - 10, 0);
    g.lineTo(rx + 14, 0);
    g.lineTo(rx - 14, h * 0.88);
    g.lineTo(rx - 40, h * 0.88);
    g.closePath();
    g.fill();
  }
  g.restore();

  // 梦幻水泡散景 Bokeh
  for (const [bx, by, r, a] of [
    [w * 0.13, h * 0.25, 11, 0.2],
    [w * 0.85, h * 0.22, 14, 0.22],
    [w * 0.79, h * 0.74, 8, 0.24],
    [w * 0.21, h * 0.76, 6, 0.22],
    [w * 0.90, h * 0.56, 4.5, 0.35],
    [w * 0.09, h * 0.52, 4, 0.3],
  ]) {
    g.beginPath();
    g.arc(bx, by, r, 0, Math.PI * 2);
    g.fillStyle = `rgba(255, 255, 255, ${a})`;
    g.fill();
    g.strokeStyle = `rgba(255, 255, 255, ${a * 1.4})`;
    g.lineWidth = 0.9;
    g.stroke();
  }

  // 底部柔和悬浮影
  g.beginPath();
  g.ellipse(w * 0.5, h * 0.85, w * 0.29, h * 0.062, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(10, 32, 44, 0.16)';
  g.fill();
}

function drawDelicateFin2D(g, pathFn, cBase, cTip, rays = 8, startPt = [0, 0], endSpan = [[-20, -20], [-20, 20]]) {
  g.save();
  pathFn();
  const fg = g.createLinearGradient(startPt[0], startPt[1], (endSpan[0][0] + endSpan[1][0]) * 0.5, (endSpan[0][1] + endSpan[1][1]) * 0.5);
  fg.addColorStop(0, rgbaStr(cBase, 0.88));
  fg.addColorStop(0.55, rgbaStr(cTip, 0.62));
  fg.addColorStop(1, rgbaStr(cTip, 0.26));
  g.fillStyle = fg;
  g.fill();

  g.save();
  g.clip();
  for (let i = 0; i < rays; i++) {
    const t = rays > 1 ? i / (rays - 1) : 0.5;
    const ex = THREE.MathUtils.lerp(endSpan[0][0], endSpan[1][0], t);
    const ey = THREE.MathUtils.lerp(endSpan[0][1], endSpan[1][1], t);
    g.beginPath();
    g.moveTo(startPt[0], startPt[1]);
    g.quadraticCurveTo((startPt[0] + ex) * 0.5, (startPt[1] + ey) * 0.5 + (t - 0.5) * 4, ex, ey);
    g.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    g.lineWidth = 1.1;
    g.stroke();
  }
  g.restore();

  pathFn();
  g.strokeStyle = rgbaStr(mixHex(cBase, '#102430', 0.45), 0.55);
  g.lineWidth = 1.25;
  g.stroke();
  g.restore();
}

function drawExquisiteFish2D(g, cx, cy, profile, unlocked) {
  const kind = profile.artType || 'carp';
  const c0 = toHexCss(profile.colors?.[0], '#6ba4c8');
  const c1 = toHexCss(profile.colors?.[1], '#eef7ff');
  const c2 = toHexCss(profile.colors?.[2], '#335d7a');
  const darkEdge = mixHex(c0, '#0f2230', 0.52);

  g.save();
  g.translate(cx, cy - 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 锁定态统一剪影配色
  const fillSilhouette = (pathFn) => {
    pathFn();
    const sg = g.createLinearGradient(0, -44, 0, 44);
    sg.addColorStop(0, '#3a5d6e');
    sg.addColorStop(1, '#1e3948');
    g.fillStyle = sg;
    g.fill();
    g.strokeStyle = 'rgba(220, 248, 255, 0.52)';
    g.lineWidth = 1.6;
    g.stroke();
  };

  if (kind === 'snail') {
    const drawSnailPath = () => {
      g.beginPath();
      g.ellipse(10, 22, 42, 13, -0.04, 0, Math.PI * 2);
      g.moveTo(26, -2);
      g.arc(-8, -2, 34, 0, Math.PI * 2);
    };
    if (!unlocked) {
      fillSilhouette(drawSnailPath);
      g.restore();
      return;
    }
    // 软足
    const footG = g.createLinearGradient(-20, 12, 50, 32);
    footG.addColorStop(0, c2);
    footG.addColorStop(1, c1);
    g.fillStyle = footG;
    g.beginPath();
    g.ellipse(14, 22, 44, 13, -0.05, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = rgbaStr(darkEdge, 0.65);
    g.lineWidth = 1.6;
    g.stroke();
    // 触角
    g.strokeStyle = c2;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(42, 14);
    g.quadraticCurveTo(50, 2, 54, -8);
    g.moveTo(35, 13);
    g.quadraticCurveTo(40, 0, 42, -10);
    g.stroke();
    for (const [ex, ey] of [[54, -8], [42, -10]]) {
      g.fillStyle = '#ccf73a';
      g.beginPath();
      g.arc(ex, ey, 3.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#14181f';
      g.beginPath();
      g.arc(ex + 0.8, ey - 0.5, 1.4, 0, Math.PI * 2);
      g.fill();
    }
    // 螺壳高光渐变
    const sg = g.createRadialGradient(-18, -14, 4, -8, -2, 36);
    sg.addColorStop(0, mixHex(c1, '#ffffff', 0.45));
    sg.addColorStop(0.5, c0);
    sg.addColorStop(1, c2);
    g.fillStyle = sg;
    g.beginPath();
    g.arc(-8, -2, 34, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = rgbaStr(darkEdge, 0.72);
    g.lineWidth = 1.8;
    g.stroke();
    // 螺旋纹
    g.strokeStyle = 'rgba(235, 250, 220, 0.55)';
    g.lineWidth = 2.0;
    g.beginPath();
    for (let t = 0; t < 18; t += 0.35) {
      const r = t * 1.55;
      const sx = -11 + Math.cos(t) * r;
      const sy = -2 + Math.sin(t) * r;
      if (t === 0) g.moveTo(sx, sy);
      else g.lineTo(sx, sy);
    }
    g.stroke();
    g.restore();
    return;
  }

  if (kind === 'shrimp') {
    if (!unlocked) {
      fillSilhouette(() => {
        g.beginPath();
        g.moveTo(52, -8);
        g.quadraticCurveTo(10, -32, -42, 6);
        g.lineTo(-64, 24);
        g.lineTo(-42, 26);
        g.quadraticCurveTo(12, 4, 52, -8);
        g.closePath();
      });
      g.restore();
      return;
    }
    // 飘逸长须
    g.strokeStyle = rgbaStr(c2, 0.65);
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(42, -10);
    g.quadraticCurveTo(84, -36, 106, -12);
    g.moveTo(40, -4);
    g.quadraticCurveTo(78, -16, 98, 12);
    g.stroke();
    // 尾扇
    drawDelicateFin2D(g, () => {
      g.beginPath();
      g.moveTo(-40, 14);
      g.lineTo(-68, 8);
      g.quadraticCurveTo(-72, 22, -56, 30);
      g.closePath();
    }, c2, c1, 6, [-40, 14], [[-68, 8], [-56, 30]]);
    // 晶莹虾身节段
    const segs = [
      [-34, 12, 16, 10, -0.55],
      [-16, -2, 19, 13, -0.32],
      [6, -10, 21, 14, -0.1],
      [30, -8, 22, 14, 0.16],
    ];
    for (let i = 0; i < segs.length; i++) {
      const [sx, sy, rx, ry, rot] = segs[i];
      g.save();
      g.translate(sx, sy);
      g.rotate(rot);
      const sg = g.createLinearGradient(0, -ry, 0, ry);
      sg.addColorStop(0, mixHex(c0, '#ffffff', 0.35));
      sg.addColorStop(0.55, c0);
      sg.addColorStop(1, rgbaStr(c1, 0.82));
      g.fillStyle = sg;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = rgbaStr(c2, 0.55);
      g.lineWidth = 1.3;
      g.stroke();
      g.restore();
    }
    // 黑珍珠眼
    g.fillStyle = '#0e141c';
    g.beginPath();
    g.arc(44, -14, 4.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(45.5, -15.5, 1.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return;
  }

  if (kind === 'turtle') {
    const drawShell = () => {
      g.beginPath();
      g.ellipse(-6, 4, 48, 28, 0, Math.PI, Math.PI * 2);
      g.ellipse(-6, 6, 54, 14, 0, 0, Math.PI);
      g.closePath();
    };
    if (!unlocked) {
      fillSilhouette(drawShell);
      g.restore();
      return;
    }
    // 四肢
    g.fillStyle = c2;
    for (const [lx, ly, r] of [[24, 18, 0.35], [-34, 18, -0.35]]) {
      g.beginPath();
      g.ellipse(lx, ly, 15, 7, r, 0, Math.PI * 2);
      g.fill();
    }
    // 尖吻颈头
    const hg = g.createLinearGradient(34, -12, 74, 8);
    hg.addColorStop(0, c2);
    hg.addColorStop(1, c1);
    g.fillStyle = hg;
    g.beginPath();
    g.moveTo(32, -2);
    g.quadraticCurveTo(54, -16, 74, -6);
    g.quadraticCurveTo(58, 8, 34, 10);
    g.closePath();
    g.fill();
    g.strokeStyle = rgbaStr(darkEdge, 0.6);
    g.lineWidth = 1.4;
    g.stroke();
    // 龟眼
    g.fillStyle = '#f0dc7a';
    g.beginPath();
    g.arc(58, -7, 3.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#11161e';
    g.beginPath();
    g.arc(59, -7, 2.0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(59.8, -8, 0.9, 0, Math.PI * 2);
    g.fill();
    // 圆穹背甲 + 裙边
    const dg = g.createRadialGradient(-16, -12, 6, -6, 2, 54);
    dg.addColorStop(0, mixHex(c1, '#ffffff', 0.25));
    dg.addColorStop(0.55, c0);
    dg.addColorStop(1, c2);
    g.fillStyle = dg;
    g.beginPath();
    g.ellipse(-6, 4, 48, 28, 0, Math.PI, Math.PI * 2);
    g.closePath();
    g.fill();
    g.fillStyle = c1;
    g.beginPath();
    g.ellipse(-6, 6, 54, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = rgbaStr(darkEdge, 0.65);
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    return;
  }

  // --- 流线鱼类精绘（carp / koi / catfish / longfish / eel） ---
  const isEel = kind === 'eel';
  const isLong = kind === 'longfish' || isEel;
  const isKoi = kind === 'koi';
  const isCatfish = kind === 'catfish';
  const isMandarin = profile.id === 'fish_mandarin';

  const bodyLen = isEel ? 88 : isLong ? 78 : isKoi ? 72 : 68;
  const bodyH = isEel ? 18 : isLong ? 24 : isMandarin ? 39 : isKoi ? 36 : isCatfish ? 30 : 37;
  const tailTipX = -bodyLen - (isKoi ? 36 : isEel ? 16 : 26);
  const tailSpread = isKoi ? 42 : isEel ? 14 : isLong ? 25 : 32;

  const bodyPath = () => {
    g.beginPath();
    if (isEel) {
      g.moveTo(bodyLen, 0);
      g.bezierCurveTo(bodyLen * 0.55, -bodyH * 1.15, -bodyLen * 0.25, -bodyH * 0.9, -bodyLen, -5);
      g.lineTo(-bodyLen - 16, 0);
      g.lineTo(-bodyLen, 6);
      g.bezierCurveTo(-bodyLen * 0.25, bodyH * 0.9, bodyLen * 0.55, bodyH * 1.15, bodyLen, 0);
    } else {
      g.moveTo(bodyLen, 2);
      g.bezierCurveTo(bodyLen * 0.62, -bodyH * 1.18, -bodyLen * 0.18, -bodyH * 1.16, -bodyLen * 0.84, -7);
      g.lineTo(-bodyLen * 0.84, 7);
      g.bezierCurveTo(-bodyLen * 0.18, bodyH * 1.08, bodyLen * 0.62, bodyH * 1.04, bodyLen, 2);
    }
    g.closePath();
  };

  const tailPath = () => {
    g.beginPath();
    g.moveTo(-bodyLen * 0.78, -6);
    if (profile.tailStyle === 'rounded') {
      g.quadraticCurveTo(tailTipX - 6, -tailSpread * 0.85, tailTipX - 4, 0);
      g.quadraticCurveTo(tailTipX - 6, tailSpread * 0.85, -bodyLen * 0.78, 6);
    } else {
      g.quadraticCurveTo(tailTipX + 8, -tailSpread * 0.9, tailTipX, -tailSpread);
      g.quadraticCurveTo(tailTipX + (isKoi ? 18 : 14), 0, tailTipX, tailSpread);
      g.quadraticCurveTo(tailTipX + 8, tailSpread * 0.9, -bodyLen * 0.78, 6);
    }
    g.closePath();
  };

  const dorsalPath = () => {
    g.beginPath();
    g.moveTo(bodyLen * 0.24, -bodyH * 0.78);
    g.quadraticCurveTo(-bodyLen * 0.08, -bodyH * (isKoi ? 1.82 : isMandarin ? 1.74 : 1.56), -bodyLen * 0.48, -bodyH * 0.62);
    g.quadraticCurveTo(-bodyLen * 0.24, -bodyH * 0.7, bodyLen * 0.24, -bodyH * 0.78);
    g.closePath();
  };

  if (!unlocked) {
    fillSilhouette(tailPath);
    fillSilhouette(dorsalPath);
    fillSilhouette(bodyPath);
    // 神秘锁态微星光
    g.fillStyle = 'rgba(255, 255, 255, 0.62)';
    for (const [sx, sy, sr] of [[24, -12, 2.6], [-22, 8, 2.0], [42, 6, 1.8]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    return;
  }

  const finBaseCol = profile.pattern === 'koiKohaku' ? '#ff5c4d' : profile.pattern === 'koiSankeNeon' ? '#20d6d4' : c2;
  const finTipCol = profile.finAccent || mixHex(c1, c2, 0.35);

  // 1) 透明丝绸背鳍、臀鳍与尾鳍（在躯干后方）
  drawDelicateFin2D(g, dorsalPath, finBaseCol, finTipCol, 9, [-bodyLen * 0.08, -bodyH * 0.72], [[bodyLen * 0.16, -bodyH * 1.4], [-bodyLen * 0.45, -bodyH * 1.15]]);
  drawDelicateFin2D(g, () => {
    g.beginPath();
    g.moveTo(-bodyLen * 0.12, bodyH * 0.72);
    g.quadraticCurveTo(-bodyLen * 0.38, bodyH * 1.38, -bodyLen * 0.56, bodyH * 0.62);
    g.closePath();
  }, finBaseCol, finTipCol, 6, [-bodyLen * 0.24, bodyH * 0.7], [[-bodyLen * 0.18, bodyH * 1.2], [-bodyLen * 0.54, bodyH * 0.92]]);
  drawDelicateFin2D(g, tailPath, finBaseCol, finTipCol, 11, [-bodyLen * 0.8, 0], [[tailTipX, -tailSpread * 0.88], [tailTipX, tailSpread * 0.88]]);

  // 2) 立体珠光鱼身（带剪裁内精细鳞片与物种斑纹）
  g.save();
  bodyPath();
  const bg = g.createLinearGradient(0, -bodyH, 0, bodyH);
  if (profile.pattern === 'koiKohaku') {
    bg.addColorStop(0, '#fff7ef');
    bg.addColorStop(0.55, '#fffbf7');
    bg.addColorStop(1, '#f5e1d4');
  } else if (profile.pattern === 'koiSankeNeon') {
    bg.addColorStop(0, '#ebfbff');
    bg.addColorStop(0.52, '#ffffff');
    bg.addColorStop(1, '#d7f2fa');
  } else {
    bg.addColorStop(0, mixHex(c0, '#102430', 0.36));
    bg.addColorStop(0.36, c0);
    bg.addColorStop(0.72, mixHex(c0, c1, 0.55));
    bg.addColorStop(1, mixHex(c1, '#ffffff', 0.32));
  }
  g.fillStyle = bg;
  g.fill();
  g.clip();

  // 2a) 细腻鳞片纹理
  if (!profile.scaleless) {
    for (let x = -bodyLen * 0.7; x < bodyLen * 0.44; x += 10.5) {
      for (let y = -bodyH * 0.72; y < bodyH * 0.58; y += 9.5) {
        const ox = ((Math.round(y / 9.5) % 2) * 5);
        g.beginPath();
        g.arc(x + ox, y, 6.2, Math.PI * 0.68, Math.PI * 1.32);
        g.strokeStyle = rgbaStr(darkEdge, 0.18);
        g.lineWidth = 1.05;
        g.stroke();
        g.beginPath();
        g.arc(x + ox + 1.2, y - 0.5, 4.8, Math.PI * 0.72, Math.PI * 1.28);
        g.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        g.lineWidth = 0.9;
        g.stroke();
      }
    }
  }

  // 2b) 物种特征花纹
  if (profile.pattern === 'koiKohaku') {
    for (const [px, py, rx, ry, col] of [
      [26, -15, 20, 16, '#f43844'],
      [-8, -12, 24, 18, '#ff4b40'],
      [-38, -8, 17, 13, '#ea3042'],
      [48, -10, 10, 8, '#ff3a48'],
      [8, 4, 14, 9, '#f59e0b'],
    ]) {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(px, py, rx, ry, -0.18, 0, Math.PI * 2);
      g.fill();
    }
  } else if (profile.pattern === 'koiSankeNeon') {
    for (const [px, py, rx, ry, col] of [
      [22, -14, 22, 16, '#00d8c6'],
      [-12, -12, 24, 17, '#28c6ff'],
      [-38, -6, 18, 14, '#ccf73a'],
      [48, -10, 10, 8, '#ccf73a'],
    ]) {
      g.fillStyle = rgbaStr(col, 0.86);
      g.beginPath();
      g.ellipse(px, py, rx, ry, 0.15, 0, Math.PI * 2);
      g.fill();
    }
    for (const [sx, sy, r] of [[12, -4, 7], [-24, -14, 8], [-4, 4, 6]]) {
      g.fillStyle = 'rgba(18, 26, 38, 0.86)';
      g.beginPath();
      g.ellipse(sx, sy, r * 1.2, r * 0.75, -0.25, 0, Math.PI * 2);
      g.fill();
    }
  } else if (profile.pattern === 'mandarinTiger') {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(46, 62, 36, 0.56)';
      g.beginPath();
      g.ellipse(-42 + i * 16, -6 + (i % 2) * 8, 7, 22, -0.26, 0, Math.PI * 2);
      g.fill();
    }
  } else if (profile.pattern === 'sesameDots') {
    const rng = makePrng(hashSeed('thumb_sesame'));
    g.fillStyle = 'rgba(26, 34, 44, 0.65)';
    for (let i = 0; i < 38; i++) {
      g.beginPath();
      g.arc(-50 + rng() * 98, -18 + rng() * 32, 1.5 + rng() * 1.4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (profile.pattern === 'goldCatfish' || profile.pattern === 'bossGoldCatfish') {
    for (const bx of [-28, 2, 26]) {
      g.fillStyle = 'rgba(128, 76, 12, 0.36)';
      g.beginPath();
      g.ellipse(bx, -16, 14, 16, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (profile.pattern === 'mudCarpSpot') {
    g.fillStyle = 'rgba(20, 108, 128, 0.72)';
    g.beginPath();
    g.arc(24, -4, 7.5, 0, Math.PI * 2);
    g.fill();
  }

  // 2c) 顶部润湿高光弧 + 鳃盖弧线
  const rimG = g.createLinearGradient(0, -bodyH, 0, -bodyH * 0.25);
  rimG.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
  rimG.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = rimG;
  g.beginPath();
  g.ellipse(8, -bodyH * 0.56, bodyLen * 0.66, bodyH * 0.32, -0.05, 0, Math.PI * 2);
  g.fill();

  g.beginPath();
  g.moveTo(bodyLen * 0.44, -bodyH * 0.58);
  g.quadraticCurveTo(bodyLen * 0.28, 2, bodyLen * 0.46, bodyH * 0.64);
  g.strokeStyle = rgbaStr(darkEdge, 0.45);
  g.lineWidth = 2.0;
  g.stroke();
  g.restore();

  // 精细鱼身轮廓勾线
  bodyPath();
  g.strokeStyle = rgbaStr(darkEdge, 0.62);
  g.lineWidth = 1.6;
  g.stroke();

  // 3) 前景柔纱胸鳍
  drawDelicateFin2D(g, () => {
    g.beginPath();
    g.moveTo(bodyLen * 0.28, bodyH * 0.26);
    g.quadraticCurveTo(bodyLen * 0.04, bodyH * (isKoi ? 1.15 : 0.88), -bodyLen * 0.14, bodyH * (isKoi ? 0.78 : 0.6));
    g.quadraticCurveTo(bodyLen * 0.08, bodyH * 0.34, bodyLen * 0.28, bodyH * 0.26);
    g.closePath();
  }, finBaseCol, finTipCol, 6, [bodyLen * 0.26, bodyH * 0.28], [[bodyLen * 0.02, bodyH * 0.88], [-bodyLen * 0.12, bodyH * 0.62]]);

  // 4) 鲶鱼/锦鲤流线须
  if (profile.barbels) {
    const longB = profile.barbels === 'long' || profile.barbels === 'royal';
    g.strokeStyle = profile.barbels === 'royal' ? '#f7cf52' : darkEdge;
    g.lineWidth = longB ? 2.1 : 1.5;
    g.beginPath();
    g.moveTo(bodyLen - 6, 4);
    g.quadraticCurveTo(bodyLen + (longB ? 22 : 10), 14, bodyLen + (longB ? 32 : 14), longB ? 28 : 16);
    if (longB) {
      g.moveTo(bodyLen - 10, 9);
      g.quadraticCurveTo(bodyLen + 8, 24, bodyLen + 14, 34);
    }
    g.stroke();
  }

  // 5) 晶莹多层宝石鱼眼
  const ex = bodyLen * 0.68;
  const ey = -bodyH * 0.16;
  const er = isEel ? 4.4 : 6.4;
  g.fillStyle = rgbaStr(darkEdge, 0.72);
  g.beginPath();
  g.arc(ex, ey, er + 1.2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = profile.eyeIris || '#f2e0a4';
  g.beginPath();
  g.arc(ex, ey, er, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#0c1118';
  g.beginPath();
  g.arc(ex + 0.8, ey, er * 0.56, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(ex + 2.0, ey - 2.0, er * 0.28, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(ex - 1.2, ey + 1.6, er * 0.14, 0, Math.PI * 2);
  g.fill();

  // 6) 传说鱼王精巧琉璃冠芒
  if (profile.royalCrest) {
    const gx = bodyLen * 0.42;
    const gy = -bodyH * 0.96;
    g.fillStyle = profile.id === 'boss_neon_koi' ? '#ccf73a' : '#ffcf48';
    g.beginPath();
    g.moveTo(gx, gy - 12);
    g.lineTo(gx + 5, gy);
    g.lineTo(gx, gy + 4);
    g.lineTo(gx - 5, gy);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.1;
    g.stroke();
  }

  g.restore();
}

function drawRoundRectPath(g, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  if (typeof g.roundRect === 'function') {
    g.roundRect(x, y, w, h, rad);
    return;
  }
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function drawExquisiteCurio2D(g, cx, cy, profile, unlocked) {
  g.save();
  g.translate(cx, cy);
  const id = profile.id;

  if (!unlocked) {
    const sg = g.createLinearGradient(0, -42, 0, 42);
    sg.addColorStop(0, '#3e5e6e');
    sg.addColorStop(1, '#1d3646');
    g.fillStyle = sg;
    g.strokeStyle = 'rgba(220, 248, 255, 0.55)';
    g.lineWidth = 1.8;
    g.beginPath();
    if (id === 'curio_dongmen_coin' || id === 'curio_bike_bell') {
      g.arc(0, 0, 38, 0, Math.PI * 2);
    } else if (id === 'curio_drift_bottle') {
      drawRoundRectPath(g, -22, -14, 44, 56, 10);
      drawRoundRectPath(g, -10, -44, 20, 32, 4);
    } else {
      drawRoundRectPath(g, -34, -36, 68, 72, 12);
    }
    g.fill();
    g.stroke();
    g.restore();
    return;
  }

  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (id === 'curio_nokia_brick') {
    g.fillStyle = '#24344d';
    g.beginPath();
    drawRoundRectPath(g, -26, -50, 52, 100, 14);
    g.fill();
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#a8df7e';
    g.fillRect(-17, -34, 34, 28);
    g.fillStyle = '#203119';
    g.fillRect(-10, -22, 16, 4);
    g.fillRect(6, -30, 6, 4);
    g.fillStyle = '#e2e8f0';
    for (let r = 0; r < 4; r++) {
      for (let c = -1; c <= 1; c++) {
        g.fillRect(c * 12 - 4, 4 + r * 10, 8, 6);
      }
    }
  } else if (id === 'curio_bike_bell') {
    const dg = g.createRadialGradient(-12, -16, 4, 0, -4, 40);
    dg.addColorStop(0, '#bae6fd');
    dg.addColorStop(0.55, '#38bdf8');
    dg.addColorStop(1, '#0284c7');
    g.fillStyle = dg;
    g.beginPath();
    g.arc(0, 10, 40, Math.PI, 0);
    g.closePath();
    g.fill();
    g.fillStyle = '#1e293b';
    g.fillRect(-42, 10, 84, 12);
    g.fillStyle = '#ccf73a';
    g.beginPath();
    drawRoundRectPath(g, 30, 4, 24, 10, 4);
    g.fill();
    g.fillStyle = '#4ade80';
    g.beginPath();
    g.arc(-18, -14, 13, 0, Math.PI * 2);
    g.arc(-6, -22, 9, 0, Math.PI * 2);
    g.fill();
  } else if (id === 'curio_luosifen_pack') {
    const pg = g.createLinearGradient(-34, -46, 34, 46);
    pg.addColorStop(0, '#ff5260');
    pg.addColorStop(1, '#c91c2b');
    g.fillStyle = pg;
    g.beginPath();
    drawRoundRectPath(g, -36, -46, 72, 92, 10);
    g.fill();
    g.fillStyle = '#ccf73a';
    g.fillRect(-38, -46, 76, 12);
    g.fillRect(-38, 34, 76, 12);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ea580c';
    g.beginPath();
    g.arc(0, 0, 17, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fffbeb';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(0, 0, 9, 0.2, Math.PI * 1.4);
    g.stroke();
  } else if (id === 'curio_drift_bottle') {
    g.fillStyle = 'rgba(139, 226, 255, 0.45)';
    g.strokeStyle = '#e0f7ff';
    g.lineWidth = 2.4;
    g.beginPath();
    drawRoundRectPath(g, -24, -12, 48, 56, 12);
    g.fill();
    g.stroke();
    g.fillRect(-10, -36, 20, 24);
    g.strokeRect(-10, -36, 20, 24);
    g.fillStyle = '#c2854c';
    g.beginPath();
    drawRoundRectPath(g, -8, -48, 16, 16, 3);
    g.fill();
    // 卷轴纸条
    g.save();
    g.rotate(-0.18);
    g.fillStyle = '#fff8dc';
    g.beginPath();
    drawRoundRectPath(g, -10, -4, 20, 38, 4);
    g.fill();
    g.fillStyle = '#ff4d5a';
    g.fillRect(-11, 13, 22, 4);
    g.restore();
  } else if (id === 'curio_dongmen_coin') {
    const cg = g.createRadialGradient(-10, -10, 6, 0, 0, 42);
    cg.addColorStop(0, '#fae08c');
    cg.addColorStop(0.65, '#d49532');
    cg.addColorStop(1, '#8c5c16');
    g.fillStyle = cg;
    g.beginPath();
    g.arc(0, 0, 42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0, 184, 148, 0.45)';
    g.beginPath();
    g.arc(-20, -16, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1b4a56';
    g.fillRect(-12, -12, 24, 24);
    g.strokeStyle = '#fbe39a';
    g.lineWidth = 2.4;
    g.strokeRect(-12, -12, 24, 24);
  } else if (id === 'curio_wuling_keychain') {
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, -34, 13, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#14181f';
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = 3;
    g.beginPath();
    drawRoundRectPath(g, -34, -18, 68, 56, 10);
    g.fill();
    g.stroke();
    g.fillStyle = '#ff3848';
    for (const [dx, dy] of [[0, -4], [-12, 6], [12, 6], [-22, 16], [22, 16]]) {
      g.beginPath();
      g.moveTo(dx, dy - 7);
      g.lineTo(dx + 6, dy);
      g.lineTo(dx, dy + 7);
      g.lineTo(dx - 6, dy);
      g.closePath();
      g.fill();
    }
  } else if (id === 'curio_cassette_tape') {
    g.fillStyle = '#1a202c';
    g.beginPath();
    drawRoundRectPath(g, -50, -32, 100, 64, 7);
    g.fill();
    g.fillStyle = '#fcf8ec';
    g.fillRect(-42, -24, 84, 34);
    g.fillStyle = '#ccf73a';
    g.fillRect(-42, -24, 84, 12);
    g.fillStyle = '#14181f';
    g.fillRect(-30, -4, 60, 18);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-18, 5, 7, 0, Math.PI * 2);
    g.arc(18, 5, 7, 0, Math.PI * 2);
    g.fill();
  } else if (id === 'curio_yaobu_shard') {
    const cg = g.createLinearGradient(-34, -22, 34, 32);
    cg.addColorStop(0, '#c6f6ea');
    cg.addColorStop(0.5, '#58c4aa');
    cg.addColorStop(1, '#267d6a');
    g.fillStyle = cg;
    g.beginPath();
    g.moveTo(-40, -16);
    g.quadraticCurveTo(-34, 30, -16, 32);
    g.lineTo(16, 32);
    g.quadraticCurveTo(34, 30, 40, -16);
    g.closePath();
    g.fill();
    g.fillStyle = '#d8faf0';
    g.beginPath();
    g.ellipse(0, -16, 40, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-16, -2);
    g.lineTo(-4, 12);
    g.lineTo(10, 6);
    g.lineTo(20, 20);
    g.stroke();
  } else {
    // 电子莲花河灯
    g.fillStyle = '#10b981';
    g.beginPath();
    g.ellipse(0, 24, 48, 13, 0, 0, Math.PI * 2);
    g.fill();
    for (const [ang, sc] of [[-0.7, 0.95], [0.7, 0.95], [-0.32, 1.05], [0.32, 1.05], [0, 1.1]]) {
      g.save();
      g.translate(0, 18);
      g.rotate(ang);
      const pg = g.createLinearGradient(0, -40 * sc, 0, 0);
      pg.addColorStop(0, '#ffd4e8');
      pg.addColorStop(1, '#ff64ad');
      g.fillStyle = pg;
      g.beginPath();
      g.ellipse(0, -20 * sc, 13 * sc, 24 * sc, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    const lg = g.createRadialGradient(0, 6, 2, 0, 6, 16);
    lg.addColorStop(0, '#ffffff');
    lg.addColorStop(0.5, '#ccf73a');
    lg.addColorStop(1, 'rgba(204, 247, 58, 0)');
    g.fillStyle = lg;
    g.beginPath();
    g.arc(0, 6, 16, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

/**
 * 渲染精绘 280x168 水族棚拍风 2D Canvas 图鉴缩略图（带缓存）
 * @param {object} item FISHING_CATALOG 条目
 * @param {boolean} [unlocked=true] 是否已解锁
 * @returns {string} PNG Data URL
 */
export function renderExquisiteFishThumbDataUrl(item, unlocked = true) {
  const profile = resolveAquariumFishItem(item);
  const key = `thumb_v2_${profile.id}_${unlocked ? '1' : '0'}_${(profile.colors || []).join('_')}`;
  if (THUMB_CACHE.has(key)) return THUMB_CACHE.get(key);

  const W = 280;
  const H = 168;
  const canvas = makeCanvas(W, H);
  if (!canvas) return '';
  const g = canvas.getContext('2d');
  if (!g) return '';

  drawStudioWaterBackdrop(g, W, H, profile.rarity, unlocked);

  if (profile.rarity === 'curio' || profile.artType === 'curio') {
    drawExquisiteCurio2D(g, W * 0.5, H * 0.5, profile, unlocked);
  } else {
    drawExquisiteFish2D(g, W * 0.51, H * 0.5, profile, unlocked);
  }

  // 轻微精致玻璃高光边缘
  g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);

  const url = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  THUMB_CACHE.set(key, url);
  return url;
}
