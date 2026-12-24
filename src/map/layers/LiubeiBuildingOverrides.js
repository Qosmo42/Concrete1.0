import * as THREE from 'three';

/**
 * 柳北片区与北江门户（Zone D: X ∈ [-3200, 560], Z ∈ [-4000, -1150]，严避 Option A / Zone B / Zone C）
 * 全量 VR 实景天际线校准与标志性建筑精雕附加模块（LiubeiBuildingOverrides.js）
 *
 * 严格对标「大美柳州 VR 全景」（`保利广场`、`柳州图书馆`、`白沙大桥`、`雀儿山公园`、`中国铁建`、`潭中人民医院`）
 * 与 `geometry.json` 实测数据：
 * 1. 全量校准 Zone D 1,285 栋活跃 `height === 8` 兜底扁平楼，彻底消除虚假荧光绿平屋顶，
 *    还原柳北三大实景城市肌理：
 *    - 滨江现代超高层带（保利大江郡 100m 白黑波浪横带江景豪宅 + 白沙桥西 26–34F 米白现代高楼壁立江岸）；
 *    - 老柳北工矿居住腹地（跃进路/北雀路/三中路/雅儒路 6–8F 浅灰/米黄/旧红砖步梯房 + 深灰平顶/陶红坡顶/天蓝彩钢棚）；
 *    - 河西现代交融带（中国铁建·国际城 29 栋 `h=8` 蝶变为 26–31F 暖米现代高楼群 + 潭中西路干道高层与红砖住区）；
 * 2. 与 `ProceduralBuildingsLayer` & `LiuzhouNightLightsLayer` 100% 共享标高；
 * 3. 零新增 Draw Calls（直接写入瓦片既有 vertex-color 桶，严格按多边形真实轮廓贴合，零外溢角）：
 *    - 保利大江郡 18 栋 68–100m 塔楼纯白横带深蓝玻璃阳台韵律；
 *    - 柳州银行 / 丽君酒店 `b#6509`（由虚高 84m 精准校准至真实 36m 浅灰新古典石材楼 + 拱形山花 + 银灰采光坡顶）；
 *    - 柳州市潭中人民医院东院 `b#5554/5564/6352`（白蓝现代住院楼）；
 *    - 半岛夜街 `b#5321/5413/5323/5418` 活力现代商业街区。
 */

export const ZONE_D_BOUNDS = Object.freeze({
  minX: -3200,
  maxX: 560,
  minZ: -4000,
  maxZ: -1150,
});

/**
 * 精准判定建筑是否处于 Zone D（柳北片区与西岸北段），严格避开 Option A / Zone B / Zone C：
 * - Option A: X >= -950 && Z >= -1150（已用 Z < -1150 排除）
 * - Zone B: X >= 750（已用 X <= 560 排除，同时保护东岸白沙风帆广场/双渔汇/东堤观景台）
 * - Zone C: X < -950 && Z >= -1200（对西岸严守 Z < -1200，零重叠！）
 */
export function isInsideLiubeiZoneD(cx, cz) {
  if (
    cx < ZONE_D_BOUNDS.minX ||
    cx > ZONE_D_BOUNDS.maxX ||
    cz < ZONE_D_BOUNDS.minZ ||
    cz >= ZONE_D_BOUNDS.maxZ
  ) {
    return false;
  }
  if (cx < -950 && cz >= -1200) return false;
  return true;
}

// ---------------------------------------------------------------------------
// 1. 柳北片区实景色板库
// ---------------------------------------------------------------------------

const LIUBEI_PALETTES = Object.freeze({
  // 保利大江郡 纯白波浪水平阳台 + 深炭蓝玻璃江景豪宅
  polyGrandWhite: Object.freeze({
    id: 'lb_poly_grand_white',
    primaryHex: 0xf4f6f8,
    secondaryHex: 0x25374a,
    baseHex: 0x3b434d,
    accentHex: 0xd9e1e8,
    roofHex: 0x626870,
    roofGreenHex: 0x547a58,
    glassHex: 0x1d3448,
  }),
  // 保利商业裙房与白沙现代底商
  polyPodiumModern: Object.freeze({
    id: 'lb_poly_podium',
    primaryHex: 0xeae8e3,
    secondaryHex: 0xc2c6cc,
    baseHex: 0x3f4650,
    accentHex: 0xc79e52,
    roofHex: 0x5c626a,
    roofGreenHex: 0x547a58,
    glassHex: 0x284760,
  }),
  // 柳州银行 / 丽君酒店（浅灰新古典石材公建）
  liuzhouBankStone: Object.freeze({
    id: 'lb_liuzhou_bank',
    primaryHex: 0xdce0e4,
    secondaryHex: 0xb9c0c8,
    baseHex: 0x454d58,
    accentHex: 0x9aa4b0,
    roofHex: 0x8d97a2,
    roofGreenHex: 0x547a58,
    glassHex: 0x2a455d,
  }),
  // 潭中人民医院（洁白蓝玻临床楼）
  tanzhongHospitalWhite: Object.freeze({
    id: 'lb_tanzhong_hospital',
    primaryHex: 0xf1f5f8,
    secondaryHex: 0xc8d6e4,
    baseHex: 0x4a5765,
    accentHex: 0x2674b4,
    roofHex: 0x76808a,
    roofGreenHex: 0x547a58,
    glassHex: 0x275b80,
  }),
  // 中国铁建·国际城 & 白沙大桥西滨江（暖米白 + 深炭玻璃现代超高层）
  crccModernCream: Object.freeze({
    id: 'lb_crcc_cream',
    primaryHex: 0xeee8dc,
    secondaryHex: 0xcdc4b4,
    baseHex: 0x424952,
    accentHex: 0x6e7e90,
    roofHex: 0x646a72,
    roofGreenHex: 0x547a58,
    glassHex: 0x29445c,
  }),
  // 中国铁建街口新中式深灰石材商业会所
  crccChineseClub: Object.freeze({
    id: 'lb_crcc_club',
    primaryHex: 0xdcd9d2,
    secondaryHex: 0x585f68,
    baseHex: 0x3e444c,
    accentHex: 0x46505b,
    roofHex: 0x424b56,
    roofGreenHex: 0x547a58,
    glassHex: 0x2e4a60,
  }),
  // 半岛夜街活力商贸广场
  bandaoNightPlaza: Object.freeze({
    id: 'lb_bandao_plaza',
    primaryHex: 0xebe2d2,
    secondaryHex: 0xc87454,
    baseHex: 0x464850,
    accentHex: 0xd29c46,
    roofHex: 0x5e636a,
    roofGreenHex: 0x547a58,
    glassHex: 0x325068,
  }),
  // 老柳北步梯房：天蓝彩钢顶 + 米灰老墙
  liubeiSkyRoof: Object.freeze({
    id: 'lb_old_skyroof',
    primaryHex: 0xe6e0d4,
    secondaryHex: 0xcac2b2,
    baseHex: 0x5c5852,
    accentHex: 0x2e88d8,
    roofHex: 0x2e88d8,
    roofGreenHex: 0x547a58,
    glassHex: 0x425c70,
  }),
  // 老柳北步梯房：暖米/旧红砖 + 陶红坡顶
  liubeiRedBrick: Object.freeze({
    id: 'lb_old_redbrick',
    primaryHex: 0xc9765e,
    secondaryHex: 0xaa5e49,
    baseHex: 0x5c473e,
    accentHex: 0xdac2ab,
    roofHex: 0xb64f36,
    roofGreenHex: 0x567a58,
    glassHex: 0x3f5466,
  }),
  // 老柳北步梯房：浅灰/米白水泥平顶
  liubeiConcreteGrey: Object.freeze({
    id: 'lb_old_concrete',
    primaryHex: 0xe0ded8,
    secondaryHex: 0xc2beb6,
    baseHex: 0x585b60,
    accentHex: 0x80868e,
    roofHex: 0x646970,
    roofGreenHex: 0x547a58,
    glassHex: 0x40586c,
  }),
  // 河西红砖欧式深灰坡顶住区
  westbankSlateRes: Object.freeze({
    id: 'lb_westbank_slate',
    primaryHex: 0xedece8,
    secondaryHex: 0xd0cec8,
    baseHex: 0x555a62,
    accentHex: 0x49535e,
    roofHex: 0x46505b,
    roofGreenHex: 0x547a58,
    glassHex: 0x3a5a72,
  }),
});

// ---------------------------------------------------------------------------
// 2. Zone D 实景逐栋精确覆写表
// ---------------------------------------------------------------------------

const LIUBEI_SIGNATURE_SPECS = Object.freeze([
  // === A. 柳州银行 / 丽君酒店（b#6509，紧邻柳州图书馆南侧，修正虚高 84m -> 真实 36m 10F！）===
  {
    id: 6509, name: '柳州银行与丽君酒店', cx: -216.1, cz: -1545.2, r: 10.0,
    height: 36.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.liuzhouBankStone, hasSignage: false, hasVerticalSigns: false,
    accent: 'liuzhou_bank_neoclassical',
  },

  // === B. 柳州市潭中人民医院东院（hospital_012）===
  {
    id: 5554, name: '潭中人民医院西住院楼', cx: -1112.3, cz: -2396.0, r: 9.0,
    height: 24.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 5564, name: '潭中人民医院北临床楼', cx: -1087.6, cz: -2380.0, r: 8.0,
    height: 20.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false,
  },
  {
    id: 5557, name: '潭中人民医院主门诊楼', cx: -1042.3, cz: -2426.8, r: 9.0,
    height: 22.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false,
  },
  {
    id: 5558, name: '潭中人民医院南辅楼', cx: -1087.0, cz: -2419.5, r: 8.0,
    height: 18.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false,
  },
  {
    id: 5560, name: '潭中人民医院综合高楼', cx: -1062.6, cz: -2384.9, r: 8.0,
    height: 44.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false,
  },
  {
    id: 6352, name: '潭中人民医院科研楼', cx: -1066.7, cz: -2366.7, r: 8.0,
    height: 18.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.tanzhongHospitalWhite, hasSignage: false,
  },

  // === C. 半岛夜街 / 跃进路大型商业体（mall_028）===
  {
    id: 5321, name: '半岛夜街主商业街区', cx: -815.4, cz: -3199.2, r: 10.0,
    height: 17.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.bandaoNightPlaza, hasSignage: true,
  },
  {
    id: 5413, name: '半岛夜街西翼商业体', cx: -865.8, cz: -3210.6, r: 10.0,
    height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.bandaoNightPlaza, hasSignage: true,
  },
  {
    id: 5323, name: '跃进路商业广场', cx: -755.0, cz: -3250.0, r: 35.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.bandaoNightPlaza, hasSignage: true,
  },
  {
    id: 5418, name: '跃进北商业综合体', cx: -800.0, cz: -3150.0, r: 35.0,
    height: 17.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.bandaoNightPlaza, hasSignage: true,
  },

  // === D. 白沙大桥西滨江关键校准点 ===
  {
    id: 4703, name: '白沙科创大厦', cx: 104.0, cz: -3962.9, r: 22.0,
    height: 112.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUBEI_PALETTES.polyGrandWhite, hasSignage: false,
  },
  {
    id: 4712, name: '白沙滨江高层东栋', cx: -56.8, cz: -3744.4, r: 9.0,
    height: 88.0, archetype: 'highrise_res', roofStyle: 'louver_crown',
    palette: LIUBEI_PALETTES.crccModernCream, hasSignage: false,
  },
  {
    id: 4713, name: '白沙滨江商业裙房', cx: -55.9, cz: -3771.3, r: 9.0,
    height: 18.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.polyPodiumModern,
  },
  {
    id: 4719, name: '白沙西现代商业广场', cx: -329.4, cz: -3773.6, r: 10.0,
    height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUBEI_PALETTES.polyPodiumModern,
  },
  {
    id: 5176, name: '锦绣路西高层住宅', cx: -286.0, cz: -3580.1, r: 9.0,
    height: 84.0, archetype: 'highrise_res', roofStyle: 'louver_crown',
    palette: LIUBEI_PALETTES.crccModernCream, hasSignage: false,
  },
]);

const SPEC_BY_ID = new Map();
for (const s of LIUBEI_SIGNATURE_SPECS) {
  if (typeof s.id === 'number') SPEC_BY_ID.set(s.id, s);
}

function findLiubeiSpec(idx, cx, cz) {
  if (typeof idx === 'number' && SPEC_BY_ID.has(idx)) {
    const byId = SPEC_BY_ID.get(idx);
    if (Math.hypot(cx - byId.cx, cz - byId.cz) <= Math.max(36, byId.r * 2.5)) {
      return byId;
    }
  }
  for (let i = 0; i < LIUBEI_SIGNATURE_SPECS.length; i++) {
    const s = LIUBEI_SIGNATURE_SPECS[i];
    if (Math.hypot(cx - s.cx, cz - s.cz) <= s.r) return s;
  }
  return null;
}

function hash2D(cx, cz, salt = 0) {
  const s = Math.sin(cx * 12.9898 + cz * 78.233 + salt * 37.719) * 43758.5453123;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------
// 3. 柳北子片区判定（保利大江郡 / 中国铁建·国际城 / 白沙滨江高层带 / 老柳北 / 河西）
// ---------------------------------------------------------------------------

function isPolyGrandCompound(cx, cz) {
  return cx >= -290 && cx <= 52 && cz >= -3165 && cz <= -2582;
}

function isCrccInternationalCity(cx, cz) {
  return cx >= -3115 && cx <= -2665 && cz >= -2060 && cz <= -1565;
}

function isBaishaRiverfrontSkyline(cx, cz) {
  // 白沙大桥西滨江 & 锦绣路以北至白沙路沿江高层壁（X ∈ [-380..220], Z ∈ [-3995..-3165]）
  return cx >= -380 && cx <= 220 && cz >= -3995 && cz <= -3165;
}

function isTanzhongWestArterialBelt(cx, cz) {
  // 潭中西路（X ∈ [-3180..-1850], Z ∈ [-2640..-2340]）现代干道高层带
  return cx >= -3180 && cx <= -1850 && cz >= -2640 && cz <= -2340;
}

function isWestBankNorthBelt(cx, cz) {
  // 壶西以西（X < -1780, Z ∈ [-3995..-1200]）
  return cx < -1780;
}

// ---------------------------------------------------------------------------
// 4. 高度校准入口：resolveLiubeiHeightOverride(raw, cx, cz, area, streetRank)
// ---------------------------------------------------------------------------

export function resolveLiubeiHeightOverride(raw, cx, cz, area = 0, streetRank = 0) {
  if (!isInsideLiubeiZoneD(cx, cz)) return null;

  const rawId = typeof raw === 'object' && raw !== null ? raw.id : undefined;
  const spec = findLiubeiSpec(rawId, cx, cz);
  if (spec && Number.isFinite(spec.height)) {
    return spec.height;
  }

  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (rawH !== 8) return null; // 尊重既有真实层高（保利大江郡 100m 塔楼、白沙 104m/128m 塔楼等）
  if (!Number.isFinite(area) || area < 55) return null;

  const h0 = hash2D(cx, cz, 5.3);
  const h1 = hash2D(cx, cz, 11.9);
  const h2 = hash2D(cx, cz, 19.7);
  const wave =
    (Math.sin(cx * 0.0052 + cz * 0.0046) * 0.5 + 0.5) * 0.6 +
    (Math.cos(cx * 0.0036 - cz * 0.0059 + 1.2) * 0.5 + 0.5) * 0.4;

  // 1) 保利大江郡 12 栋 h=8 商业裙房与空中架空平台底座（13.5–17.5m，承托 100m 白黑塔楼！）
  if (isPolyGrandCompound(cx, cz)) {
    if (area >= 1200) return Math.round((15.0 + h0 * 2.5) * 2) * 0.5;
    return Math.round((13.5 + h1 * 3.0) * 2) * 0.5;
  }

  // 2) 中国铁建·国际城（29 栋 h=8 -> 26–31F 78–94m 暖米现代高楼群 + 街口 13.5m 新中式商业会所！）
  if (isCrccInternationalCity(cx, cz)) {
    if (area >= 500) {
      return Math.round((78.0 + (h0 * 0.65 + wave * 0.35) * 16.0) * 2) * 0.5;
    }
    return Math.round((12.5 + h1 * 2.5) * 2) * 0.5;
  }

  // 3) 白沙大桥西滨江高层带（26–33F 78–100m 连续江岸高楼天际线 + 15–19m 临街裙房）
  if (isBaishaRiverfrontSkyline(cx, cz)) {
    if (area >= 2400) return Math.round((16.0 + h0 * 4.0) * 2) * 0.5;
    if (area >= 480 && h2 > 0.25) {
      return Math.round((76.0 + (h0 * 0.6 + wave * 0.4) * 24.0) * 2) * 0.5;
    }
    return Math.round((18.0 + h1 * 8.0) * 2) * 0.5;
  }

  // 4) 潭中西路干道现代高层带（18–28F 56–86m 现代商住高楼 + 15–20m 商业底盘）
  if (isTanzhongWestArterialBelt(cx, cz)) {
    if (area >= 2200) return Math.round((15.0 + h0 * 5.0) * 2) * 0.5;
    if (area >= 420 && (streetRank >= 1 || h2 > 0.45)) {
      return Math.round((56.0 + (h0 * 0.6 + wave * 0.4) * 28.0) * 2) * 0.5;
    }
    return Math.round((20.0 + h1 * 7.0) * 2) * 0.5;
  }

  // 5) 河西其他老住区与厂区（6–7F 19–24m 红砖/灰顶住区，间插 12–16F 改建楼）
  if (isWestBankNorthBelt(cx, cz)) {
    if (area >= 2500) return Math.round((13.0 + h0 * 4.5) * 2) * 0.5; // 仓储/厂房大厅
    if (area >= 460 && h2 > 0.72) return Math.round((36.0 + h0 * 20.0) * 2) * 0.5;
    if (area >= 180) return Math.round((19.5 + (h0 * 0.7 + wave * 0.3) * 5.5) * 2) * 0.5;
    return Math.round((13.5 + h1 * 6.5) * 2) * 0.5;
  }

  // 6) 老柳北工矿居住核心（跃进路 / 北雀路 / 三中路 / 雅儒路 / 潭中立交）：
  //    以 6–8F (19–26m) 步梯工人宿舍与老城街坊楼为主，临跃进路/白沙路干道点缀 14–22F 现代高层！
  if (area >= 2600) {
    return Math.round((14.5 + h0 * 5.5) * 2) * 0.5; // 大底盘商场/市场/院所公建
  }
  const nearMainNorthSouth = (cx >= -820 && cx <= -520) || (cx >= -360 && cx <= 20);
  if (nearMainNorthSouth && area >= 440 && (streetRank >= 1 || h2 > 0.62)) {
    return Math.round((44.0 + (h0 * 0.6 + wave * 0.4) * 32.0) * 2) * 0.5;
  }
  if (area >= 180) {
    return Math.round((19.0 + (h0 * 0.72 + wave * 0.28) * 7.5) * 2) * 0.5;
  }
  return Math.round((14.0 + h1 * 7.5) * 2) * 0.5;
}

// ---------------------------------------------------------------------------
// 5. 立面色板、屋顶风格与招牌画像覆写：applyLiubeiProfileOverride
// ---------------------------------------------------------------------------

const REALISTIC_LIUBEI_ROOFS = Object.freeze([
  0x5f656d, // 风化深混凝土灰
  0x6e737a, // 老柳北水泥灰
  0x7c766d, // 暖灰石顶
  0x2e88d8, // 柳北实景天蓝彩钢棚
  0x4f5761, // 深炭卷材顶
]);

export function applyLiubeiProfileOverride(profile, raw, idx, cx, cz, area, height) {
  if (!isInsideLiubeiZoneD(cx, cz)) return profile;

  const spec = findLiubeiSpec(idx, cx, cz);
  if (spec) {
    const out = {
      ...profile,
      archetype: spec.archetype || profile.archetype,
      roofStyle: spec.roofStyle || profile.roofStyle,
      palette: spec.palette ? { ...spec.palette } : { ...profile.palette },
      liubeiSpec: spec,
    };
    if (typeof spec.hasSignage === 'boolean') out.hasSignage = spec.hasSignage;
    if (typeof spec.hasVerticalSigns === 'boolean') out.hasVerticalSigns = spec.hasVerticalSigns;
    return out;
  }

  const u = hash2D(cx, cz, 33.7);
  const v = hash2D(cx, cz, 71.3);
  const w = hash2D(cx, cz, 109.1);

  // 彻底清除虚假荧光绿 sky_garden 平顶
  let nextRoofStyle = profile.roofStyle;
  if (nextRoofStyle === 'sky_garden') {
    nextRoofStyle = height >= 48 ? 'louver_crown' : 'penthouse';
  }

  // 1) 保利大江郡（纯白水平横带 + 深炭蓝玻璃阳台江景豪宅，1:1 复刻 vr_zone_d_poly_plaza_center.png 左侧！）
  if (isPolyGrandCompound(cx, cz)) {
    if (height >= 55) {
      return {
        ...profile,
        archetype: 'highrise_res',
        roofStyle: 'louver_crown',
        palette: { ...LIUBEI_PALETTES.polyGrandWhite },
        hasSignage: false,
        hasVerticalSigns: false,
        liubeiSpec: { accent: 'poly_grand_white_ribbons' },
      };
    }
    return {
      ...profile,
      archetype: 'commercial_mall',
      roofStyle: 'penthouse',
      palette: { ...LIUBEI_PALETTES.polyPodiumModern },
      hasSignage: true,
    };
  }

  // 2) 中国铁建·国际城（暖米白深炭玻璃现代高层 + 街口新中式深灰坡顶商业会所）
  if (isCrccInternationalCity(cx, cz)) {
    if (height >= 40) {
      return {
        ...profile,
        archetype: 'highrise_res',
        roofStyle: 'louver_crown',
        palette: { ...LIUBEI_PALETTES.crccModernCream },
        hasSignage: false,
        hasVerticalSigns: false,
      };
    }
    return {
      ...profile,
      archetype: 'commercial_mall',
      roofStyle: 'penthouse',
      palette: { ...LIUBEI_PALETTES.crccChineseClub },
      liubeiSpec: { accent: 'pitched_roof_slate' },
    };
  }

  // 3) 白沙大桥西滨江超高层带（整齐挺拔的米白/纯白深玻现代滨江高层壁）
  if (isBaishaRiverfrontSkyline(cx, cz) && height >= 44) {
    const pal = u < 0.55 ? LIUBEI_PALETTES.crccModernCream : LIUBEI_PALETTES.polyGrandWhite;
    return {
      ...profile,
      archetype: 'highrise_res',
      roofStyle: 'louver_crown',
      palette: { ...pal },
      hasSignage: false,
      hasVerticalSigns: false,
    };
  }

  // 4) 其他现代高层（>= 44m）：米白/浅灰现代商住高层 + 真实深灰平顶
  if (height >= 44) {
    const pal = u < 0.55 ? LIUBEI_PALETTES.crccModernCream : LIUBEI_PALETTES.polyPodiumModern;
    return {
      ...profile,
      roofStyle: nextRoofStyle,
      palette: { ...pal, roofHex: u < 0.5 ? 0x626870 : 0x72767c, roofGreenHex: 0x547858 },
      hasSignage: height >= 54 ? false : profile.hasSignage,
    };
  }

  // 5) 河西老住区（红砖与白墙深灰坡顶交错）
  if (isWestBankNorthBelt(cx, cz) && height <= 32 && area >= 140) {
    if (u < 0.34) {
      return {
        ...profile,
        archetype: 'courtyard_midrise',
        roofStyle: 'penthouse',
        palette: { ...LIUBEI_PALETTES.westbankSlateRes },
        liubeiSpec: v < 0.60 ? { accent: 'pitched_roof_slate' } : null,
      };
    }
    if (u < 0.62) {
      return {
        ...profile,
        archetype: 'courtyard_midrise',
        roofStyle: 'penthouse',
        palette: { ...LIUBEI_PALETTES.liubeiRedBrick },
        liubeiSpec: v < 0.52 ? { accent: 'pitched_roof_terracotta' } : null,
      };
    }
  }

  // 6) 老柳北工矿居住核心（天蓝彩钢棚 24% + 陶红/红褐坡顶 24% + 水泥灰/暖米步梯房 52%）
  const hasSurveyRoof = Boolean(raw && raw.roofTone);
  if (u < 0.24 && height <= 30 && area >= 140) {
    return {
      ...profile,
      archetype: height <= 24 ? 'qilou_arcade' : 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...LIUBEI_PALETTES.liubeiSkyRoof },
      liubeiSpec: v < 0.58 ? { accent: 'oldtown_blue_shed' } : null,
    };
  }
  if (u < 0.48 && height <= 28 && area >= 150) {
    const isBrick = v < 0.48;
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: isBrick ? { ...LIUBEI_PALETTES.liubeiRedBrick } : { ...LIUBEI_PALETTES.liubeiConcreteGrey },
      liubeiSpec: w < 0.55 ? { accent: isBrick ? 'pitched_roof_terracotta' : 'pitched_roof_burgundy' } : null,
    };
  }

  const basePal = v < 0.52
    ? LIUBEI_PALETTES.liubeiConcreteGrey
    : v < 0.80
      ? LIUBEI_PALETTES.crccModernCream
      : LIUBEI_PALETTES.liubeiRedBrick;
  const rIdx = Math.min(REALISTIC_LIUBEI_ROOFS.length - 1, Math.floor(w * REALISTIC_LIUBEI_ROOFS.length));
  return {
    ...profile,
    roofStyle: nextRoofStyle,
    palette: {
      ...basePal,
      roofHex: hasSurveyRoof && profile.palette ? profile.palette.roofHex : REALISTIC_LIUBEI_ROOFS[rIdx],
      roofGreenHex: 0x547858,
    },
  };
}

// ---------------------------------------------------------------------------
// 6. 零新增 Draw Calls 柳北地标与老城多边形贴合屋顶精雕件（零 AABB 外溢！）
// ---------------------------------------------------------------------------

const _cTmp = new THREE.Color();

function pushTri(bucket, ax, ay, az, bx, by, bz, cx, cy, cz, hex) {
  _cTmp.setHex(hex);
  bucket.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  bucket.col.push(_cTmp.r, _cTmp.g, _cTmp.b, _cTmp.r, _cTmp.g, _cTmp.b, _cTmp.r, _cTmp.g, _cTmp.b);
}

function pushQuad(bucket, a, b, c, d, hex) {
  pushTri(bucket, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], hex);
  pushTri(bucket, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], hex);
}

function pushSolidBox(bucket, x0, x1, y0, y1, z0, z1, hex) {
  if (x1 <= x0 + 0.01 || y1 <= y0 + 0.01 || z1 <= z0 + 0.01) return;
  const b00 = [x0, y0, z0], b10 = [x1, y0, z0], b11 = [x1, y0, z1], b01 = [x0, y0, z1];
  const t00 = [x0, y1, z0], t10 = [x1, y1, z0], t11 = [x1, y1, z1], t01 = [x0, y1, z1];
  pushQuad(bucket, t00, t01, t11, t10, hex);
  pushQuad(bucket, b00, b10, b11, b01, hex);
  pushQuad(bucket, b01, b11, t11, t01, hex);
  pushQuad(bucket, b10, b00, t00, t10, hex);
  pushQuad(bucket, b11, b10, t10, t11, hex);
  pushQuad(bucket, b00, b01, t01, t00, hex);
}

function pushHippedRoof(bucket, minX, maxX, minZ, maxZ, y0, yRidge, hexRoof) {
  const dx = maxX - minX, dz = maxZ - minZ;
  if (dx < 2.5 || dz < 2.5) return;
  const b00 = [minX, y0, minZ], b10 = [maxX, y0, minZ], b11 = [maxX, y0, maxZ], b01 = [minX, y0, maxZ];
  const inset = Math.min(dx, dz) * 0.30;
  if (dx >= dz) {
    const rW = [minX + inset, yRidge, (minZ + maxZ) * 0.5];
    const rE = [maxX - inset, yRidge, (minZ + maxZ) * 0.5];
    pushQuad(bucket, b10, b00, rW, rE, hexRoof);
    pushQuad(bucket, b01, b11, rE, rW, hexRoof);
    pushTri(bucket, b00[0], b00[1], b00[2], b01[0], b01[1], b01[2], rW[0], rW[1], rW[2], hexRoof);
    pushTri(bucket, b11[0], b11[1], b11[2], b10[0], b10[1], b10[2], rE[0], rE[1], rE[2], hexRoof);
  } else {
    const rN = [(minX + maxX) * 0.5, yRidge, minZ + inset];
    const rS = [(minX + maxX) * 0.5, yRidge, maxZ - inset];
    pushQuad(bucket, b00, b01, rS, rN, hexRoof);
    pushQuad(bucket, b11, b10, rN, rS, hexRoof);
    pushTri(bucket, b10[0], b10[1], b10[2], b00[0], b00[1], b00[2], rN[0], rN[1], rN[2], hexRoof);
    pushTri(bucket, b01[0], b01[1], b01[2], b11[0], b11[1], b11[2], rS[0], rS[1], rS[2], hexRoof);
  }
}

function getRingBBox(ring) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0], z = ring[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function emitLiubeiSignatureAccent(building, profile, buckets, emitted) {
  const spec = profile && profile.liubeiSpec;
  if (!spec || !spec.accent || !buckets || !emitted) return null;

  const { minX, maxX, minZ, maxZ } = getRingBBox(building.ring);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dx = maxX - minX;
  const dz = maxZ - minZ;
  const baseY = emitted.baseY;
  const roofY = baseY + building.height;
  const fillRatio = (building.area || 0) / Math.max(1, dx * dz);

  // 1) 保利大江郡 100m 塔楼：沿真实多边形外墙贴合的纯白水平横带 + 深蓝玻璃阳台条带（复刻 vr_zone_d_poly_plaza_center.png 左侧！）
  if (spec.accent === 'poly_grand_white_ribbons') {
    const RIBBON_WHITE = 0xf5f7f9;
    const DARK_BAND = 0x1e3346;
    const ring = building.ring;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 7.0) continue;
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.34, onz = nz * flip * 0.34;
      const p0x = ax + onx, p0z = az + onz;
      const p1x = bx + onx, p1z = bz + onz;
      const stepY = 4.2;
      for (let fy = baseY + 12.0; fy < roofY - 2.0; fy += stepY) {
        if (flip < 0) {
          pushQuad(buckets.primary, [p0x, fy, p0z], [p1x, fy, p1z], [p1x, fy + 1.45, p1z], [p0x, fy + 1.45, p0z], RIBBON_WHITE);
          pushQuad(buckets.secondary, [p0x, fy + 1.45, p0z], [p1x, fy + 1.45, p1z], [p1x, fy + 2.95, p1z], [p0x, fy + 2.95, p0z], DARK_BAND);
        } else {
          pushQuad(buckets.primary, [p1x, fy, p1z], [p0x, fy, p0z], [p0x, fy + 1.45, p0z], [p1x, fy + 1.45, p1z], RIBBON_WHITE);
          pushQuad(buckets.secondary, [p1x, fy + 1.45, p1z], [p0x, fy + 1.45, p0z], [p0x, fy + 2.95, p0z], [p1x, fy + 2.95, p1z], DARK_BAND);
        }
      }
    }
    return null;
  }

  // 2) 柳州银行 / 丽君酒店（b#6509）：沿真实斜向 4 顶点环构建欧式浅灰石材檐口 + 银灰倾斜采光屋顶！
  if (spec.accent === 'liuzhou_bank_neoclassical') {
    const STONE = 0xdde2e7;
    const SILVER_ROOF = 0x9aa4b0;
    const LED_DARK = 0x222a34;
    const ring = building.ring;
    const n = ring.length;
    const yC0 = roofY - 0.1;
    const yC1 = roofY + 2.0;
    const yPeak = roofY + 5.2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushQuad(buckets.primary, [ring[i][0], yC0, ring[i][1]], [ring[j][0], yC0, ring[j][1]], [ring[j][0], yC1, ring[j][1]], [ring[i][0], yC1, ring[i][1]], STONE);
      const ax = ring[i][0] - cx, az = ring[i][1] - cz;
      const bx = ring[j][0] - cx, bz = ring[j][1] - cz;
      if (az * bx - ax * bz >= 0) {
        pushTri(buckets.roof, cx, yPeak, cz, ring[i][0], yC1, ring[i][1], ring[j][0], yC1, ring[j][1], SILVER_ROOF);
      } else {
        pushTri(buckets.roof, cx, yPeak, cz, ring[j][0], yC1, ring[j][1], ring[i][0], yC1, ring[i][1], SILVER_ROOF);
      }
    }
    // 沿真实东立面短边齐平贴合巨型深灰户外 LED 屏幕面（零角部外溢！）
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      // 仅命中东端面（midX > cx + 25）
      if (len >= 18 && len <= 36 && midX > cx + 25) {
        const nx = ez / len, nz = -ex / len;
        const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
        const onx = nx * flip * 0.38, onz = nz * flip * 0.38;
        const p0x = ax + ex * 0.18 + onx, p0z = az + ez * 0.18 + onz;
        const p1x = bx - ex * 0.18 + onx, p1z = bz - ez * 0.18 + onz;
        if (flip < 0) {
          pushQuad(buckets.secondary, [p0x, baseY + 4.0, p0z], [p1x, baseY + 4.0, p1z], [p1x, baseY + 13.5, p1z], [p0x, baseY + 13.5, p0z], LED_DARK);
        } else {
          pushQuad(buckets.secondary, [p1x, baseY + 4.0, p1z], [p0x, baseY + 4.0, p0z], [p0x, baseY + 13.5, p0z], [p1x, baseY + 13.5, p1z], LED_DARK);
        }
      }
    }
    return yPeak;
  }

  // 3) 老柳北招牌天蓝彩钢屋顶棚（严格多边形贴合，零越界！）
  if (spec.accent === 'oldtown_blue_shed') {
    const SKY_SHED = 0x2e88d8;
    const SHED_WALL = 0xcfd6de;
    if (fillRatio >= 0.78) {
      const sx0 = minX + dx * 0.14;
      const sx1 = maxX - dx * 0.14;
      const sz0 = minZ + dz * 0.14;
      const sz1 = maxZ - dz * 0.14;
      if (sx1 - sx0 >= 4.0 && sz1 - sz0 >= 4.0) {
        pushSolidBox(buckets.primary, sx0 + 0.5, sx1 - 0.5, roofY - 0.1, roofY + 1.8, sz0 + 0.5, sz1 - 0.5, SHED_WALL);
        pushSolidBox(buckets.roof, sx0, sx1, roofY + 1.75, roofY + 2.35, sz0, sz1, SKY_SHED);
        return roofY + 2.4;
      }
    } else if (building.ring.length >= 3 && building.ring.length <= 12) {
      const ring = building.ring;
      const n = ring.length;
      const inPts = ring.map(([rx, rz]) => [cx + (rx - cx) * 0.74, cz + (rz - cz) * 0.74]);
      const yTop = roofY + 1.85;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushQuad(buckets.primary, [inPts[i][0], roofY - 0.05, inPts[i][1]], [inPts[j][0], roofY - 0.05, inPts[j][1]], [inPts[j][0], yTop, inPts[j][1]], [inPts[i][0], yTop, inPts[i][1]], SHED_WALL);
        const ax = inPts[i][0] - cx, az = inPts[i][1] - cz;
        const bx = inPts[j][0] - cx, bz = inPts[j][1] - cz;
        if (az * bx - ax * bz >= 0) {
          pushTri(buckets.roof, cx, yTop + 0.55, cz, inPts[i][0], yTop, inPts[i][1], inPts[j][0], yTop, inPts[j][1], SKY_SHED);
        } else {
          pushTri(buckets.roof, cx, yTop + 0.55, cz, inPts[j][0], yTop, inPts[j][1], inPts[i][0], yTop, inPts[i][1], SKY_SHED);
        }
      }
      return yTop + 0.55;
    }
    return null;
  }

  // 4) 各类实景多边形贴合四坡顶（陶红 / 红褐 / 欧式深灰）
  if (
    spec.accent === 'pitched_roof_terracotta' ||
    spec.accent === 'pitched_roof_burgundy' ||
    spec.accent === 'pitched_roof_slate'
  ) {
    const colorMap = {
      pitched_roof_terracotta: 0xc25436,
      pitched_roof_burgundy: 0x8d3d33,
      pitched_roof_slate: 0x454f5a,
    };
    const hex = colorMap[spec.accent] || 0x60666e;
    if (fillRatio >= 0.78) {
      const ridgeH = Math.min(4.8, Math.max(2.0, Math.min(dx, dz) * 0.10));
      pushSolidBox(buckets.roof, minX - 0.2, maxX + 0.2, roofY - 0.1, roofY + 0.4, minZ - 0.2, maxZ + 0.2, hex);
      pushHippedRoof(buckets.roof, minX - 0.15, maxX + 0.15, minZ - 0.15, maxZ + 0.15, roofY + 0.38, roofY + 0.38 + ridgeH, hex);
      return roofY + 0.38 + ridgeH;
    }
    if (building.ring.length >= 3 && building.ring.length <= 6 && fillRatio >= 0.38) {
      const ring = building.ring;
      const n = ring.length;
      const ridgeH = Math.min(3.5, Math.max(1.5, Math.sqrt(building.area || 200) * 0.08));
      const yEave = roofY + 0.36;
      const yPeak = yEave + ridgeH;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushQuad(buckets.roof, [ring[i][0], roofY - 0.05, ring[i][1]], [ring[j][0], roofY - 0.05, ring[j][1]], [ring[j][0], yEave, ring[j][1]], [ring[i][0], yEave, ring[i][1]], hex);
        const ax = ring[i][0] - cx, az = ring[i][1] - cz;
        const bx = ring[j][0] - cx, bz = ring[j][1] - cz;
        if (az * bx - ax * bz >= 0) {
          pushTri(buckets.roof, cx, yPeak, cz, ring[i][0], yEave, ring[i][1], ring[j][0], yEave, ring[j][1], hex);
        } else {
          pushTri(buckets.roof, cx, yPeak, cz, ring[j][0], yEave, ring[j][1], ring[i][0], yEave, ring[i][1], hex);
        }
      }
      return yPeak;
    }
    return null;
  }

  return null;
}
