import { resolveCoreAxisHeightOverride } from './CoreAxisBuildingOverrides.js';
import { resolveHedongHeightOverride } from './HedongBuildingOverrides.js';
import { resolveLiunanHeightOverride } from './LiunanBuildingOverrides.js';
import { resolveLiubeiHeightOverride } from './LiubeiBuildingOverrides.js';
import {
  resolveYufengExplicitHeightOverride,
  resolveYufengHeightOverride,
} from './YufengBuildingOverrides.js';

/**
 * 柳州分片区建筑美学、天际线起伏与街道烟火气配置表（LiuzhouDistrictPalettes）
 *
 * 零外部依赖、100% 确定性空间哈希模块，供 BuildingDetailGeometries、ProceduralBuildingsLayer
 * 与 LiuzhouNightLightsLayer 共享，实现：
 * 1. 4 大真实柳州地理分片（CBD 核心 / 百里柳江滨江一线 / 壶城骑楼老城 / 城郊生活住区）；
 * 2. 6 大真 3D 建筑原型（现代玻璃写字楼 / 城市大跨商业综合体 / 极简江景现代塔楼 / 三段式高层住宅 / 柳州骑楼商住 / 4-7层院落小高层）；
 * 3. 5 种立体屋顶形态（飞翼挑檐 / 空中花园 / 百叶设备冠 / 电梯机房女儿墙 / 商业采光中庭天窗）；
 * 4. 8 套高定日漫淡彩真实柳州建筑色板 + 12 色底商店招霓虹色板（NeutralToneMapping 友好、B 键白模零残留）；
 * 5. 真实错落的城市天际线起伏（彻底打破“全城一样高”的千楼一面平板感）。
 */

export const LIUZHOU_DISTRICTS = Object.freeze({
  CBD_CORE: 'cbd_core',
  RIVERFRONT: 'riverfront',
  OLD_DOWNTOWN: 'old_downtown',
  RESIDENTIAL: 'residential',
});

export const BUILDING_ARCHETYPES = Object.freeze({
  MODERN_OFFICE: 'modern_office',
  COMMERCIAL_MALL: 'commercial_mall',
  RIVERVIEW_MODERN: 'riverview_modern',
  HIGHRISE_RES: 'highrise_res',
  QILOU_ARCADE: 'qilou_arcade',
  COURTYARD_MIDRISE: 'courtyard_midrise',
});

export const ROOF_STYLES = Object.freeze({
  FLYWING: 'flywing',
  SKY_GARDEN: 'sky_garden',
  LOUVER_CROWN: 'louver_crown',
  PENTHOUSE: 'penthouse',
  SKYLIGHT_ATRIUM: 'skylight_atrium',
});

export const SIGN_COLOR_PALETTE = Object.freeze([
  0xe86a7a, // coral pink 珊瑚粉
  0x3bb59e, // mint teal 薄荷青
  0xeb9b38, // warm amber 暖琥珀
  0x3a7bd5, // cobalt blue 钴蓝
  0x6cb04e, // matcha green 抹茶绿
  0xe8c64a, // butter cream-gold 奶油金
  0xd94e43, // vermilion 朱砂红
  0x6d74d6, // periwinkle 鸢尾紫蓝
  0xc98856, // caramel latte 焦糖拿铁
  0x3da9d6, // sky cyan 晴空青
  0xe27d5f, // peach coral 蜜桃橘
  0x4ca68a, // jade teal 翡翠青
]);

export const ARCHITECTURAL_PALETTES = Object.freeze({
  pure_ivory_modern: Object.freeze({
    id: 'pure_ivory_modern',
    primaryHex: 0xf8f6f0,
    secondaryHex: 0xcfd6df,
    baseHex: 0x4d5666,
    accentHex: 0x8ea3b8,
    roofHex: 0xdedad0,
    roofGreenHex: 0x6ea86d,
    glassHex: 0x6aa8db,
  }),
  silver_blue_cbd: Object.freeze({
    id: 'silver_blue_cbd',
    primaryHex: 0xdfe7f0,
    secondaryHex: 0x8d9bad,
    baseHex: 0x3e4a5d,
    accentHex: 0x5f7d9c,
    roofHex: 0xcbd4df,
    roofGreenHex: 0x64a372,
    glassHex: 0x3b7ea6,
  }),
  warm_cream_classic: Object.freeze({
    id: 'warm_cream_classic',
    primaryHex: 0xf3e6cf,
    secondaryHex: 0xd8c6aa,
    baseHex: 0x7d6755,
    accentHex: 0xb89674,
    roofHex: 0xd9cbb5,
    roofGreenHex: 0x72ab68,
    glassHex: 0x6698c8,
  }),
  soft_apricot_oldtown: Object.freeze({
    id: 'soft_apricot_oldtown',
    primaryHex: 0xf2d9bf,
    secondaryHex: 0xf7efe0,
    baseHex: 0x9a6d56,
    accentHex: 0xd09270,
    roofHex: 0xdccbb8,
    roofGreenHex: 0x74ad6b,
    glassHex: 0x5f8ab5,
  }),
  muted_brick_vintage: Object.freeze({
    id: 'muted_brick_vintage',
    primaryHex: 0xd8a088,
    secondaryHex: 0xf0e9dc,
    baseHex: 0x5e5753,
    accentHex: 0xb97c65,
    roofHex: 0xd2c4b4,
    roofGreenHex: 0x6da669,
    glassHex: 0x5880a6,
  }),
  celadon_sage_garden: Object.freeze({
    id: 'celadon_sage_garden',
    primaryHex: 0xdce8df,
    secondaryHex: 0xf4f3ec,
    baseHex: 0x5a6865,
    accentHex: 0x7fa397,
    roofHex: 0xcfd8cf,
    roofGreenHex: 0x65a86b,
    glassHex: 0x589ec0,
  }),
  champagne_mall: Object.freeze({
    id: 'champagne_mall',
    primaryHex: 0xece0c9,
    secondaryHex: 0x8b6b4d,
    baseHex: 0x50443c,
    accentHex: 0xc49f6c,
    roofHex: 0xd6cab8,
    roofGreenHex: 0x71a666,
    glassHex: 0x6c8ca4,
  }),
  cool_nordic_white: Object.freeze({
    id: 'cool_nordic_white',
    primaryHex: 0xeef3f8,
    secondaryHex: 0xb9c8d8,
    baseHex: 0x465368,
    accentHex: 0x7a96b8,
    roofHex: 0xd4dde6,
    roofGreenHex: 0x62a470,
    glassHex: 0x4984c2,
  }),
});

const PALETTE_LIST = Object.freeze(Object.values(ARCHITECTURAL_PALETTES));

/* ============================================================================
 * 柳江 U 形大弯河道中轴折线（根据 geometry.json 实测标定，用于精准识别滨江一线）
 * ============================================================================ */
const LIUJIANG_CENTERLINE = Object.freeze([
  [-1840, -3600],
  [-1850, -2400],
  [-1820, -1600],
  [-1760, -800],
  [-1720, -150],
  [-1580, 260],
  [-1240, 540],
  [-780, 690],
  [-260, 660],
  [210, 500],
  [510, 120],
  [640, -380],
  [690, -980],
  [590, -1580],
  [440, -2250],
  [280, -3400],
]);

/* ============================================================================
 * 确定性空间哈希与几何工具（零随机数、建筑本体与夜景屋顶灯带 100% 一致）
 * ============================================================================ */
function hash2D(cx, cz, salt = 0) {
  const s = Math.sin(cx * 12.9898 + cz * 78.233 + salt * 37.719) * 43758.5453123;
  return s - Math.floor(s);
}

function hash2DB(cx, cz, salt = 0) {
  const s = Math.sin(cx * 39.346 + cz * 11.135 + salt * 91.137) * 23421.6317;
  return s - Math.floor(s);
}

function distToPolyline(x, z, pts) {
  let minSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function insideEllipse(x, z, ex, ez, rx, rz) {
  const nx = (x - ex) / rx;
  const nz = (z - ez) / rz;
  return nx * nx + nz * nz <= 1.0;
}

function pickWeighted(entries, u) {
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += entries[i][1];
  let acc = 0;
  const target = u * total;
  for (let i = 0; i < entries.length; i++) {
    acc += entries[i][1];
    if (target <= acc) return entries[i][0];
  }
  return entries[entries.length - 1][0];
}

function normalizeStreetRank(streetRank) {
  const r = Number(streetRank);
  return Number.isFinite(r) && r > 0 ? r : 0;
}

/* ============================================================================
 * 1. 地理分片判定：resolveLiuzhouDistrict(cx, cz)
 * ============================================================================ */
export function resolveLiuzhouDistrict(cx, cz) {
  const x = Number.isFinite(cx) ? cx : 0;
  const z = Number.isFinite(cz) ? cz : 0;

  // A. CBD 核心商务区（地王/步步高/人民广场、风情港北塔商务核、河东新区万达/市民广场、飞鹅谷埠商圈）
  const isDiwangCBD = insideEllipse(x, z, -520, -780, 440, 390);
  const isFengqingCBD = insideEllipse(x, z, -410, 230, 280, 190);
  const isHedongCBD = x >= 1150 && x <= 2450 && z >= -1450 && z <= -120;
  const isFeieCBD = insideEllipse(x, z, -680, 980, 340, 250);
  if (isDiwangCBD || isFengqingCBD || isHedongCBD || isFeieCBD) {
    return LIUZHOU_DISTRICTS.CBD_CORE;
  }

  // B. 百里柳江滨江一线景观带（沿柳江 U 形弯东西南三岸，形成通透现代江景天际线）
  //    在老城半岛腹地稍微收紧滨江带宽度（235m），让五星街/青云/曙光街保持浓厚骑楼老城韵味，
  //    同时确保滨江东路/滨江西路/东堤路/南堤路/窑埠江岸首二排建筑全部归属 riverfront！
  const distRiver = distToPolyline(x, z, LIUJIANG_CENTERLINE);
  const inHistoricCore = x >= -1180 && x <= 260 && z >= -460 && z <= 320;
  const riverBandWidth = inHistoricCore ? 235 : 370;
  if (distRiver <= riverBandWidth) {
    return LIUZHOU_DISTRICTS.RIVERFRONT;
  }

  // C. 壶城老城中心区（五星街、青云民生、曙光路、解放南路、柳北老街、立鱼峰北老商业街）
  const inOldPeninsula = x >= -1420 && x <= 320 && z >= -1080 && z <= 420;
  const inSouthOldTown = x >= -1260 && x <= 260 && z >= 760 && z <= 1280;
  if (inOldPeninsula || inSouthOldTown) {
    return LIUZHOU_DISTRICTS.OLD_DOWNTOWN;
  }

  // D. 周边城市生活住区（柳北、柳南、鱼峰住宅片区、河东居住区、东环/白露等）
  return LIUZHOU_DISTRICTS.RESIDENTIAL;
}

/* ============================================================================
 * 2. 分片区错落天际线高度校准：resolveDistrictEffectiveHeight(raw, cx, cz, area, streetRank)
 * ============================================================================ */
const MIN_BUILDING_HEIGHT = 2.5;

export function resolveDistrictEffectiveHeight(raw, cx = 0, cz = 0, area = 0, streetRank = 0) {
  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (!Number.isFinite(rawH) || rawH < MIN_BUILDING_HEIGHT) return rawH;

  // 极小面积配电亭/门卫房/凉亭（< 55m²）保持真实低矮尺度
  if (!Number.isFinite(area) || area < 55.0) return rawH;

  const x = Number.isFinite(cx) ? cx : 0;
  const z = Number.isFinite(cz) ? cz : 0;
  const sRank = normalizeStreetRank(streetRank);
  const yufengExplicitH = resolveYufengExplicitHeightOverride(raw, x, z);
  if (yufengExplicitH !== null) return yufengExplicitH;
  const coreAxisH = resolveCoreAxisHeightOverride(raw, x, z, area, sRank);
  if (coreAxisH !== null) return coreAxisH;
  const hedongH = resolveHedongHeightOverride(raw, x, z, area, sRank);
  if (hedongH !== null) return hedongH;
  const liunanH = resolveLiunanHeightOverride(raw, x, z, area, sRank);
  if (liunanH !== null) return liunanH;
  const liubeiH = resolveLiubeiHeightOverride(raw, x, z, area, sRank);
  if (liubeiH !== null) return liubeiH;
  const yufengH = resolveYufengHeightOverride(raw, x, z, area, sRank);
  if (yufengH !== null) return yufengH;
  const district = resolveLiuzhouDistrict(x, z);

  // geometry.json uses 8 m as its fallback. A supplied one- or three-storey
  // height is meaningful even in the CBD or on the waterfront.
  if (rawH !== 8) return rawH;

  // An 8 m value is ambiguous in this dataset. Retain the existing estimate for these footprints.
  const h0 = hash2D(x, z, 1.3);
  const h1 = hash2DB(x, z, 2.7);
  const h2 = hash2D(x, z, 5.9);

  // 多尺度街区起伏场（约 260m~480m 组团高低波浪，彻底打破平板天际线）
  const waveA = Math.sin(x * 0.0085 + z * 0.0062) * 0.5 + 0.5;
  const waveB = Math.cos(x * 0.0048 - z * 0.0091 + 1.1) * 0.5 + 0.5;
  const clusterWave = waveA * 0.58 + waveB * 0.42; // 0..1 连续街区起伏
  const streetBoost = Math.min(1, sRank * 0.45) * 0.14;

  let targetH;

  if (district === LIUZHOU_DISTRICTS.CBD_CORE) {
    // CBD 核心：大落差天际线（28–66m 现代高楼 × 16–24m 大跨商场/裙房综合体）
    if (area >= 750.0) {
      if (h2 < 0.42) {
        // 4-6 层宽体商业 Mall / 城市综合体（16–24.5m）
        targetH = 16.0 + h0 * 8.5;
      } else {
        // CBD 超高/高层写字楼与地标塔楼（32–66m）
        const t = Math.min(1, h0 * 0.62 + clusterWave * 0.28 + streetBoost);
        targetH = 32.0 + Math.pow(t, 1.15) * 34.0;
      }
    } else if (area >= 260.0) {
      const t = Math.min(1, h0 * 0.64 + clusterWave * 0.26 + streetBoost);
      targetH = 28.0 + t * 32.0; // 28–60m
    } else {
      targetH = 17.5 + (h0 * 0.72 + h1 * 0.28) * 16.5; // 17.5–34m
    }
  } else if (district === LIUZHOU_DISTRICTS.RIVERFRONT) {
    // 百里柳江滨江一线：挺拔通透的 28–56m 现代江景高层，间插 16–22m 临江精品商业/洋房错落呼吸
    if (area >= 750.0) {
      if (h2 < 0.34) {
        targetH = 16.0 + h0 * 7.5; // 16–23.5m 滨江商业体/艺文中心
      } else {
        const t = Math.min(1, h0 * 0.60 + clusterWave * 0.30 + streetBoost);
        targetH = 30.0 + t * 26.0; // 30–56m 江景大平层塔楼
      }
    } else if (area >= 240.0) {
      if (h2 < 0.24) {
        targetH = 16.5 + h0 * 5.5; // 16.5–22m 临江低密点缀
      } else {
        const t = Math.min(1, h0 * 0.62 + clusterWave * 0.28 + streetBoost);
        targetH = 28.0 + t * 26.0; // 28–54m 江景现代塔楼
      }
    } else {
      targetH = 16.0 + (h0 * 0.7 + h1 * 0.3) * 13.0; // 16–29m
    }
  } else if (district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN) {
    // 壶城骑楼老城：灵动宜人的 13.5–25m 骑楼商住与院落中层为主，点缀 28–42m 城区地标楼
    if (area >= 750.0) {
      if (h2 < 0.54) {
        targetH = 15.5 + h0 * 8.5; // 15.5–24m 老城百货商场/影城/民生综合体
      } else {
        targetH = 28.0 + (h0 * 0.65 + clusterWave * 0.35) * 14.0; // 28–42m 城区标志性商住高楼
      }
    } else if (area >= 280.0) {
      if (h2 < 0.62) {
        targetH = 15.0 + (h0 * 0.72 + h1 * 0.28) * 10.5; // 15–25.5m 骑楼/老城商住
      } else {
        targetH = 27.5 + (h0 * 0.65 + clusterWave * 0.35) * 14.5; // 27.5–42m 节点塔楼
      }
    } else {
      // 中小临街老城地块：13.5–22.5m（4–7 层柳州经典骑楼商住）
      targetH = 13.5 + (h0 * 0.74 + h1 * 0.26) * 9.0;
    }
  } else {
    // 城郊生活住区：真实高低组团韵律（15–24m 院落小高层组团 × 28–52m 三段式高层住宅塔楼群 × 社区商配）
    const isHighriseCluster = clusterWave * 0.55 + h2 * 0.45 > 0.43;
    if (area >= 750.0) {
      if (h1 < 0.28) {
        targetH = 15.5 + h0 * 8.5; // 15.5–24m 社区商业中心/学校公建
      } else if (isHighriseCluster) {
        const t = Math.min(1, h0 * 0.62 + clusterWave * 0.32 + streetBoost);
        targetH = 29.0 + t * 23.0; // 29–52m 高层住宅群
      } else {
        targetH = 17.0 + h0 * 7.5; // 17–24.5m 板式小高层
      }
    } else if (area >= 220.0) {
      if (isHighriseCluster) {
        const t = Math.min(1, h0 * 0.65 + clusterWave * 0.28 + streetBoost);
        targetH = 27.5 + t * 23.5; // 27.5–51m 三段式住宅高楼
      } else {
        targetH = 15.0 + (h0 * 0.7 + h1 * 0.3) * 9.5; // 15–24.5m 院落中层住宅
      }
    } else {
      targetH = 14.0 + (h0 * 0.72 + h1 * 0.28) * 9.5; // 14–23.5m 邻里小楼/骑楼底商
    }
  }

  return Math.round(targetH * 2) * 0.5;
}

/* ============================================================================
 * 3. 分片区建筑视觉画像：pickBuildingVisualProfile(cx, cz, area, height, streetRank)
 * ============================================================================ */

function selectArchetype(district, area, height, streetRank, uArch, uAlt) {
  // 宽体中低层大底盘（area >= 750m², 12–26m）：城市商业综合体 / 大型公建 Mall
  if (area >= 750.0 && height >= 11.5 && height <= 26.0) {
    if (district === LIUZHOU_DISTRICTS.CBD_CORE || district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN || streetRank >= 1) {
      if (uArch < 0.78) return BUILDING_ARCHETYPES.COMMERCIAL_MALL;
    } else if (uArch < 0.56) {
      return BUILDING_ARCHETYPES.COMMERCIAL_MALL;
    }
  }
  // 临街较大商业地块（area >= 540m², 12–24m）在商圈/老城也有概率为商业体
  if (area >= 540.0 && height >= 12.0 && height <= 24.0 &&
      (district === LIUZHOU_DISTRICTS.CBD_CORE || streetRank >= 1) && uArch < 0.42) {
    return BUILDING_ARCHETYPES.COMMERCIAL_MALL;
  }

  // 按片区与高度匹配 6 大原型（兼顾地标气质与街区多样性）
  if (district === LIUZHOU_DISTRICTS.CBD_CORE) {
    if (height >= 26.5) {
      return pickWeighted([
        [BUILDING_ARCHETYPES.MODERN_OFFICE, 0.54],
        [BUILDING_ARCHETYPES.RIVERVIEW_MODERN, 0.24],
        [BUILDING_ARCHETYPES.HIGHRISE_RES, 0.22],
      ], uArch);
    }
    return pickWeighted([
      [BUILDING_ARCHETYPES.COMMERCIAL_MALL, area >= 360 ? 0.38 : 0.12],
      [BUILDING_ARCHETYPES.MODERN_OFFICE, 0.30],
      [BUILDING_ARCHETYPES.QILOU_ARCADE, 0.22],
      [BUILDING_ARCHETYPES.COURTYARD_MIDRISE, 0.16],
    ], uArch);
  }

  if (district === LIUZHOU_DISTRICTS.RIVERFRONT) {
    if (height >= 25.5) {
      return pickWeighted([
        [BUILDING_ARCHETYPES.RIVERVIEW_MODERN, 0.58],
        [BUILDING_ARCHETYPES.HIGHRISE_RES, 0.24],
        [BUILDING_ARCHETYPES.MODERN_OFFICE, 0.18],
      ], uArch);
    }
    return pickWeighted([
      [BUILDING_ARCHETYPES.RIVERVIEW_MODERN, 0.28],
      [BUILDING_ARCHETYPES.QILOU_ARCADE, 0.30],
      [BUILDING_ARCHETYPES.COURTYARD_MIDRISE, 0.28],
      [BUILDING_ARCHETYPES.COMMERCIAL_MALL, area >= 420 ? 0.14 : 0.04],
    ], uArch);
  }

  if (district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN) {
    if (height >= 26.5) {
      return pickWeighted([
        [BUILDING_ARCHETYPES.HIGHRISE_RES, 0.58],
        [BUILDING_ARCHETYPES.MODERN_OFFICE, 0.24],
        [BUILDING_ARCHETYPES.RIVERVIEW_MODERN, 0.18],
      ], uArch);
    }
    return pickWeighted([
      [BUILDING_ARCHETYPES.QILOU_ARCADE, 0.64],
      [BUILDING_ARCHETYPES.COURTYARD_MIDRISE, 0.28],
      [BUILDING_ARCHETYPES.COMMERCIAL_MALL, area >= 450 ? 0.08 : 0.0],
    ], uArch);
  }

  // RESIDENTIAL 生活住区
  if (height >= 26.0) {
    return pickWeighted([
      [BUILDING_ARCHETYPES.HIGHRISE_RES, 0.72],
      [BUILDING_ARCHETYPES.RIVERVIEW_MODERN, 0.18],
      [BUILDING_ARCHETYPES.MODERN_OFFICE, streetRank >= 1 || uAlt > 0.78 ? 0.10 : 0.05],
    ], uArch);
  }
  return pickWeighted([
    [BUILDING_ARCHETYPES.COURTYARD_MIDRISE, 0.62],
    [BUILDING_ARCHETYPES.QILOU_ARCADE, streetRank >= 1 ? 0.34 : 0.26],
    [BUILDING_ARCHETYPES.COMMERCIAL_MALL, area >= 480 ? 0.12 : 0.02],
  ], uArch);
}

function selectRoofStyle(archetype, height, uRoof) {
  switch (archetype) {
    case BUILDING_ARCHETYPES.COMMERCIAL_MALL:
      return uRoof < 0.78 ? ROOF_STYLES.SKYLIGHT_ATRIUM : ROOF_STYLES.SKY_GARDEN;
    case BUILDING_ARCHETYPES.RIVERVIEW_MODERN:
      return pickWeighted([
        [ROOF_STYLES.FLYWING, 0.50],
        [ROOF_STYLES.SKY_GARDEN, 0.36],
        [ROOF_STYLES.LOUVER_CROWN, 0.14],
      ], uRoof);
    case BUILDING_ARCHETYPES.MODERN_OFFICE:
      return pickWeighted([
        [ROOF_STYLES.LOUVER_CROWN, 0.52],
        [ROOF_STYLES.FLYWING, 0.28],
        [ROOF_STYLES.PENTHOUSE, 0.20],
      ], uRoof);
    case BUILDING_ARCHETYPES.HIGHRISE_RES:
      return pickWeighted([
        [ROOF_STYLES.PENTHOUSE, 0.44],
        [ROOF_STYLES.LOUVER_CROWN, 0.30],
        [ROOF_STYLES.SKY_GARDEN, 0.26],
      ], uRoof);
    case BUILDING_ARCHETYPES.QILOU_ARCADE:
      return uRoof < 0.74 ? ROOF_STYLES.PENTHOUSE : ROOF_STYLES.SKY_GARDEN;
    case BUILDING_ARCHETYPES.COURTYARD_MIDRISE:
    default:
      return pickWeighted([
        [ROOF_STYLES.PENTHOUSE, 0.58],
        [ROOF_STYLES.SKY_GARDEN, 0.26],
        [ROOF_STYLES.SKYLIGHT_ATRIUM, height >= 16 ? 0.16 : 0.08],
      ], uRoof);
  }
}

function selectPalette(district, archetype, uPal) {
  const P = ARCHITECTURAL_PALETTES;

  if (archetype === BUILDING_ARCHETYPES.MODERN_OFFICE) {
    return pickWeighted([
      [P.silver_blue_cbd, 0.36],
      [P.cool_nordic_white, 0.26],
      [P.pure_ivory_modern, 0.20],
      [P.champagne_mall, 0.18],
    ], uPal);
  }
  if (archetype === BUILDING_ARCHETYPES.COMMERCIAL_MALL) {
    return pickWeighted([
      [P.champagne_mall, 0.36],
      [P.pure_ivory_modern, 0.24],
      [P.warm_cream_classic, 0.20],
      [P.silver_blue_cbd, 0.20],
    ], uPal);
  }
  if (archetype === BUILDING_ARCHETYPES.RIVERVIEW_MODERN) {
    return pickWeighted([
      [P.pure_ivory_modern, 0.34],
      [P.cool_nordic_white, 0.28],
      [P.celadon_sage_garden, 0.20],
      [P.silver_blue_cbd, 0.18],
    ], uPal);
  }
  if (archetype === BUILDING_ARCHETYPES.QILOU_ARCADE) {
    return pickWeighted([
      [P.soft_apricot_oldtown, 0.28],
      [P.warm_cream_classic, 0.28],
      [P.muted_brick_vintage, 0.24],
      [P.champagne_mall, 0.12],
      [P.celadon_sage_garden, 0.08],
    ], uPal);
  }
  if (archetype === BUILDING_ARCHETYPES.COURTYARD_MIDRISE) {
    return pickWeighted([
      [P.warm_cream_classic, 0.24],
      [P.muted_brick_vintage, 0.22],
      [P.soft_apricot_oldtown, 0.18],
      [P.celadon_sage_garden, 0.18],
      [P.pure_ivory_modern, 0.10],
      [P.cool_nordic_white, 0.08],
    ], uPal);
  }

  // HIGHRISE_RES — 按片区微调色系倾向，8 套色板全部有机参与
  if (district === LIUZHOU_DISTRICTS.CBD_CORE || district === LIUZHOU_DISTRICTS.RIVERFRONT) {
    return pickWeighted([
      [P.pure_ivory_modern, 0.24],
      [P.cool_nordic_white, 0.22],
      [P.silver_blue_cbd, 0.16],
      [P.celadon_sage_garden, 0.16],
      [P.warm_cream_classic, 0.12],
      [P.champagne_mall, 0.10],
    ], uPal);
  }
  if (district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN) {
    return pickWeighted([
      [P.warm_cream_classic, 0.24],
      [P.soft_apricot_oldtown, 0.22],
      [P.muted_brick_vintage, 0.18],
      [P.pure_ivory_modern, 0.14],
      [P.celadon_sage_garden, 0.12],
      [P.champagne_mall, 0.10],
    ], uPal);
  }
  return pickWeighted([
    [P.warm_cream_classic, 0.20],
    [P.pure_ivory_modern, 0.18],
    [P.celadon_sage_garden, 0.16],
    [P.soft_apricot_oldtown, 0.14],
    [P.muted_brick_vintage, 0.12],
    [P.cool_nordic_white, 0.10],
    [P.champagne_mall, 0.06],
    [P.silver_blue_cbd, 0.04],
  ], uPal);
}

function pickSignColors(cx, cz) {
  const n = SIGN_COLOR_PALETTE.length;
  const start = Math.floor(hash2D(cx, cz, 11.7) * n);
  const step = 1 + Math.floor(hash2DB(cx, cz, 13.3) * 4);
  const picked = [];
  for (let i = 0; i < 4; i++) {
    picked.push(SIGN_COLOR_PALETTE[(start + i * step) % n]);
  }
  return picked;
}

export function pickBuildingVisualProfile(cx = 0, cz = 0, area = 240, height = 24, streetRank = 0) {
  const x = Number.isFinite(cx) ? cx : 0;
  const z = Number.isFinite(cz) ? cz : 0;
  const a = Number.isFinite(area) ? area : 240;
  const h = Number.isFinite(height) ? height : 24;
  const sRank = normalizeStreetRank(streetRank);

  const district = resolveLiuzhouDistrict(x, z);
  const uArch = hash2D(x, z, 3.1);
  const uAlt = hash2DB(x, z, 4.7);
  const uRoof = hash2D(x, z, 6.4);
  const uPal = hash2DB(x, z, 7.9);
  const uBal = hash2D(x, z, 9.2);
  const uLife = hash2DB(x, z, 10.6);

  const archetype = selectArchetype(district, a, h, sRank, uArch, uAlt);
  const roofStyle = selectRoofStyle(archetype, h, uRoof);
  const palette = selectPalette(district, archetype, uPal) || PALETTE_LIST[0];
  const balconyRhythm = Math.min(2, Math.floor(uBal * 3));

  let baseFloors = 1;
  if (archetype === BUILDING_ARCHETYPES.MODERN_OFFICE) {
    baseFloors = h >= 42 ? 3 : 2;
  } else if (archetype === BUILDING_ARCHETYPES.COMMERCIAL_MALL) {
    baseFloors = 2;
  } else if (archetype === BUILDING_ARCHETYPES.HIGHRISE_RES || archetype === BUILDING_ARCHETYPES.RIVERVIEW_MODERN) {
    baseFloors = h >= 32 ? 2 : 1;
  } else if (archetype === BUILDING_ARCHETYPES.QILOU_ARCADE) {
    baseFloors = h >= 18 ? 2 : 1;
  } else {
    baseFloors = 1;
  }

  // 临街底商店招、2F 竖向灯箱与核心区外挂空调外机开关
  let hasSignage = false;
  if (archetype === BUILDING_ARCHETYPES.QILOU_ARCADE || archetype === BUILDING_ARCHETYPES.COMMERCIAL_MALL) {
    hasSignage = true;
  } else if (archetype === BUILDING_ARCHETYPES.HIGHRISE_RES) {
    hasSignage = sRank >= 1 || district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN || uLife < 0.62;
  } else if (archetype === BUILDING_ARCHETYPES.COURTYARD_MIDRISE) {
    hasSignage = sRank >= 1 || district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN || uLife < 0.54;
  } else if (archetype === BUILDING_ARCHETYPES.RIVERVIEW_MODERN) {
    hasSignage = sRank >= 1 && uLife < 0.35;
  } else if (archetype === BUILDING_ARCHETYPES.MODERN_OFFICE) {
    hasSignage = sRank >= 2 && uLife < 0.25;
  }

  const isBusyUrban =
    district === LIUZHOU_DISTRICTS.OLD_DOWNTOWN ||
    district === LIUZHOU_DISTRICTS.CBD_CORE ||
    sRank >= 1;
  const hasVerticalSigns =
    hasSignage &&
    (archetype === BUILDING_ARCHETYPES.QILOU_ARCADE
      ? isBusyUrban || uAlt < 0.45
      : archetype === BUILDING_ARCHETYPES.COMMERCIAL_MALL
        ? true
        : isBusyUrban && uAlt < 0.48);

  const distCore = Math.hypot(x + 280, z + 120);
  const hasAcUnits =
    distCore < 1650 &&
    (archetype === BUILDING_ARCHETYPES.HIGHRISE_RES ||
      archetype === BUILDING_ARCHETYPES.COURTYARD_MIDRISE ||
      archetype === BUILDING_ARCHETYPES.QILOU_ARCADE);

  return {
    district,
    archetype,
    roofStyle,
    balconyRhythm,
    baseFloors,
    palette,
    signColorsHex: pickSignColors(x, z),
    hasSignage,
    hasVerticalSigns,
    hasAcUnits,
  };
}
