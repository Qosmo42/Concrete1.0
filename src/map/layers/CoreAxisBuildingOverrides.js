import * as THREE from 'three';

/**
 * 城中核心轴（Option A: 步步高 / 地王 / 人民广场 / 柳州博物馆 / 广场路 + 文昌桥西段）
 * VR 实景对标建筑高度、立面色系、屋顶色调与标志性塔冠/门廊精修模块（CoreAxisBuildingOverrides.js）
 *
 * 严格对标「大美柳州 VR 全景」(`柳州全景-步步高广场`、`柳州全景-柳州博物馆`、`柳州全貌-文昌桥`、`柳州全景-步行街`)
 * 与 `geometry.json` 实测轮廓：
 * 1. 按确定性坐标精准匹配 Option A 关键标志建筑（覆盖 `height === 8` 兜底扁平化，同时保持
 *    ProceduralBuildingsLayer 与 LiuzhouNightLightsLayer 100% 标高同步）；
 * 2. 校准 Option A 区域内（X ∈ [-950, 450], Z ∈ [-1150, -150]）全部 `height === 8` 兜底建筑
 *    至真实 6–8 层（19–27m）城中风貌，消除泛滥的荧光绿平屋顶，改用实景混凝土灰/深炭灰/陶砖红/粉白灰屋面；
 * 3. 零新增 Draw Calls（直接写入瓦片既有 vertex-color 几何桶）补充标志性天际线与近景特征：
 *    - `b#6957` 华天世纪酒店（88m 米黄塔身 + 半圆青绿玻璃脊 + 四层阶梯翠绿多面体玻璃塔冠与尖顶）；
 *    - `b#7250` 柳州文化艺术中心（22m 银灰曲面公建 + 面向人民广场的 5 组经典朱红钢管门廊拱架）；
 *    - `b#7518` / `b#7533` 文昌桥西引道南侧 25–26F 浅灰格网双子高层天际线；
 *    - `b#7195` / `b#7520` / `b#7522` / `b#7519` 传统橙红/深绿四坡瓦顶；
 *    - `b#7666` 邮政大厦 4F 暖陶裙房与中国邮政翠绿金边入口门头。
 */

export const OPTION_A_BOUNDS = Object.freeze({
  minX: -950,
  maxX: 450,
  minZ: -1150,
  maxZ: -150,
});

export function isInsideOptionA(cx, cz) {
  return (
    cx >= OPTION_A_BOUNDS.minX &&
    cx <= OPTION_A_BOUNDS.maxX &&
    cz >= OPTION_A_BOUNDS.minZ &&
    cz <= OPTION_A_BOUNDS.maxZ
  );
}

// ---------------------------------------------------------------------------
// 1. VR 实景校准专用色板（彻底去除生硬荧光绿平顶，贴合柳州城中真实石材/白墙/灰瓦肌理）
// ---------------------------------------------------------------------------

const VR_PALETTES = Object.freeze({
  // 华天世纪酒店（暖淡米黄 + 深炭底座 + 青绿玻璃）
  huatianCreamTower: Object.freeze({
    id: 'vr_huatian_cream',
    primaryHex: 0xeae0c2,
    secondaryHex: 0xd6c7a1,
    baseHex: 0x3b4048,
    accentHex: 0x1d6e5a,
    roofHex: 0x5c6368,
    roofGreenHex: 0x4f7858,
    glassHex: 0x2c6e68,
  }),
  // 人民广场东/南现代白灰玻璃写字楼与住宅塔
  crispWhiteTower: Object.freeze({
    id: 'vr_crisp_white_tower',
    primaryHex: 0xf0f3f7,
    secondaryHex: 0xc9d2dc,
    baseHex: 0x464e5a,
    accentHex: 0x6f849c,
    roofHex: 0x73787e,
    roofGreenHex: 0x5c8462,
    glassHex: 0x3f6a8c,
  }),
  // 柳州文化艺术中心（银灰金属石材 + 深炭顶）
  artCenterSilver: Object.freeze({
    id: 'vr_art_center_silver',
    primaryHex: 0xdde3ea,
    secondaryHex: 0xbac4cf,
    baseHex: 0x4b535e,
    accentHex: 0xc42b26,
    roofHex: 0x41464d,
    roofGreenHex: 0x567a5c,
    glassHex: 0x3a5d75,
  }),
  // 柳州市中医医院（洁白临床现代立面 + 深蓝灰带窗）
  hospitalClinicalWhite: Object.freeze({
    id: 'vr_hospital_white',
    primaryHex: 0xf4f6f9,
    secondaryHex: 0xd5dde6,
    baseHex: 0x566270,
    accentHex: 0x7991a8,
    roofHex: 0x868b91,
    roofGreenHex: 0x5c8564,
    glassHex: 0x3d6382,
  }),
  // 邮政大厦 4F 暖陶裙房
  postTerracottaPodium: Object.freeze({
    id: 'vr_post_terracotta',
    primaryHex: 0xdfa983,
    secondaryHex: 0xc58d68,
    baseHex: 0x52453d,
    accentHex: 0x1e7c4d,
    roofHex: 0x6d6761,
    roofGreenHex: 0x537c5a,
    glassHex: 0x456e80,
  }),
  // 城中暖米白商住/酒店
  warmCreamUrban: Object.freeze({
    id: 'vr_warm_cream_urban',
    primaryHex: 0xefe5d0,
    secondaryHex: 0xd8cab1,
    baseHex: 0x62574d,
    accentHex: 0xb09678,
    roofHex: 0x7d7b76,
    roofGreenHex: 0x5b825e,
    glassHex: 0x4e7596,
  }),
  // 文昌桥西滨江浅灰白格网高层/滨江公寓
  wenchangLightGreyGrid: Object.freeze({
    id: 'vr_wenchang_light_grey',
    primaryHex: 0xe8edf2,
    secondaryHex: 0xc5cdd6,
    baseHex: 0x4b535f,
    accentHex: 0x7f8fa3,
    roofHex: 0x6b7076,
    roofGreenHex: 0x5a8262,
    glassHex: 0x3e5e78,
  }),
  // 传统白墙橙红瓦/绿瓦公建院落
  civicTerracottaCompound: Object.freeze({
    id: 'vr_civic_terracotta',
    primaryHex: 0xf2eee6,
    secondaryHex: 0xdad3c6,
    baseHex: 0x645e56,
    accentHex: 0xb6543a,
    roofHex: 0xb45339,
    roofGreenHex: 0x4d7c58,
    glassHex: 0x4b6d85,
  }),
  civicGreenRoofVilla: Object.freeze({
    id: 'vr_civic_green_roof',
    primaryHex: 0xf3f1ea,
    secondaryHex: 0xd7d6cd,
    baseHex: 0x5d625e,
    accentHex: 0x2f634b,
    roofHex: 0x2e614a,
    roofGreenHex: 0x3c7054,
    glassHex: 0x486e82,
  }),
});

// ---------------------------------------------------------------------------
// 2. Option A 实景逐栋精确覆写表（通过实测质心 ±4.5m 精准命中，建筑本体与夜景 100% 同步）
// ---------------------------------------------------------------------------

const SIGNATURE_SPECS = Object.freeze([
  // === A. 人民广场东侧 / 柳州博物馆南侧核心天际线（原全部为 h=8 兜底！）===
  {
    id: 6957, name: '华天世纪酒店', cx: -423.1, cz: -480.9, r: 6.0,
    height: 88.0,
    archetype: 'modern_office',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.huatianCreamTower,
    hasSignage: false,
    accent: 'huatian_emerald_spire',
  },
  {
    id: 6840, name: '广场东高层住宅塔', cx: -392.4, cz: -474.4, r: 6.0,
    height: 60.0,
    archetype: 'highrise_res',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.crispWhiteTower,
  },
  {
    id: 6956, name: '人民广场东南现代写字楼', cx: -424.1, cz: -388.1, r: 7.0,
    height: 56.0,
    archetype: 'modern_office',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.crispWhiteTower,
    hasSignage: false,
  },
  {
    id: 6839, name: '广场东南米白商业板楼', cx: -379.0, cz: -402.1, r: 6.0,
    height: 34.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.warmCreamUrban,
  },
  {
    id: 6831, name: '优品园酒店', cx: -357.4, cz: -461.1, r: 5.5,
    height: 24.0,
    archetype: 'highrise_res',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.warmCreamUrban,
  },

  // === B. 人民广场西侧：柳州文化艺术中心 ===
  {
    id: 7250, name: '柳州文化艺术中心', cx: -705.5, cz: -619.8, r: 8.0,
    height: 22.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.artCenterSilver,
    hasSignage: false,
    hasVerticalSigns: false,
    accent: 'art_center_red_portico',
  },

  // === C. 解放北路东侧：柳州市中医医院 & 邮政大厦 ===
  {
    id: 6846, name: '柳州市中医医院南楼', cx: -262.4, cz: -554.5, r: 6.0,
    height: 48.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.hospitalClinicalWhite,
    hasSignage: false,
  },
  {
    id: 7601, name: '柳州市中医医院主楼', cx: -259.7, cz: -586.9, r: 6.0,
    height: 48.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.hospitalClinicalWhite,
    hasSignage: false,
  },
  {
    id: 7666, name: '邮政大厦4F商业裙房', cx: -306.9, cz: -788.2, r: 6.5,
    height: 18.0,
    archetype: 'commercial_mall',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.postTerracottaPodium,
    accent: 'china_post_fascia',
  },
  {
    id: 7658, name: '邮政大厦超高主塔', cx: -341.5, cz: -772.3, r: 6.0,
    height: 132.0,
    archetype: 'modern_office',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.crispWhiteTower,
    hasSignage: false,
  },
  {
    id: 7661, name: '邮政大厦东副塔', cx: -303.5, cz: -796.8, r: 6.0,
    height: 88.0,
    archetype: 'modern_office',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.warmCreamUrban,
    hasSignage: false,
  },

  // === D. 五一路 / 龙城路南沿街区（原 h=8 扁平地块）===
  {
    id: 7213, name: '五一路南侧白色条窗办公楼', cx: -464.3, cz: -290.9, r: 6.0,
    height: 34.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.crispWhiteTower,
  },
  {
    id: 7195, name: '龙城路红瓦传统大院', cx: -604.3, cz: -261.8, r: 7.0,
    height: 15.0,
    archetype: 'courtyard_midrise',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.civicTerracottaCompound,
    hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },
  { id: 6967, cx: -495.4, cz: -271.1, r: 5.5, height: 24.0, archetype: 'qilou_arcade', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },
  { id: 6968, cx: -522.1, cz: -234.3, r: 5.5, height: 28.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 6954, cx: -504.9, cz: -218.4, r: 5.5, height: 22.0, archetype: 'qilou_arcade', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },
  { id: 6950, cx: -403.8, cz: -235.1, r: 5.5, height: 30.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 6961, cx: -684.9, cz: -268.3, r: 5.5, height: 25.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },
  { id: 6962, cx: -681.5, cz: -205.9, r: 5.5, height: 28.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7214, cx: -437.0, cz: -192.2, r: 5.5, height: 24.0, archetype: 'qilou_arcade', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },

  // === E. 文昌桥西段天际线（双子 25–26F 住宅塔 + 13 栋滨江公寓 + 市委大院坡顶公建）===
  {
    id: 7518, name: '文昌桥西标志性26F高层东塔', cx: 137.6, cz: -822.3, r: 6.5,
    height: 80.0,
    archetype: 'highrise_res',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.wenchangLightGreyGrid,
    hasSignage: false,
  },
  {
    id: 7533, name: '文昌桥西25F高层西塔', cx: 26.6, cz: -805.3, r: 6.5,
    height: 76.0,
    archetype: 'highrise_res',
    roofStyle: 'louver_crown',
    palette: VR_PALETTES.wenchangLightGreyGrid,
    hasSignage: false,
  },
  {
    id: 7516, name: '弯塘路高层住宅', cx: 32.5, cz: -732.3, r: 6.0,
    height: 54.0,
    archetype: 'highrise_res',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.wenchangLightGreyGrid,
  },
  // 13 栋滨江东路南侧 6–8F 浅白/浅灰公寓群（原全为 h=8！）
  { id: 7524, cx: 214.0, cz: -775.5, r: 5.5, height: 24.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7526, cx: 272.8, cz: -781.5, r: 5.5, height: 22.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7527, cx: 259.9, cz: -836.1, r: 5.5, height: 25.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7528, cx: 318.2, cz: -828.3, r: 5.5, height: 23.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7590, cx: 199.1, cz: -744.2, r: 5.5, height: 22.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },
  { id: 7620, cx: 314.4, cz: -781.4, r: 5.5, height: 21.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7621, cx: 265.6, cz: -813.0, r: 5.5, height: 24.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7625, cx: 317.4, cz: -850.2, r: 5.5, height: 21.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7628, cx: 348.9, cz: -766.7, r: 5.5, height: 24.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7641, cx: 355.8, cz: -744.3, r: 5.5, height: 22.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7642, cx: 208.8, cz: -837.7, r: 5.5, height: 20.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.wenchangLightGreyGrid },
  { id: 7649, cx: 212.6, cz: -813.6, r: 5.5, height: 25.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.crispWhiteTower },
  { id: 7651, cx: 152.3, cz: -747.5, r: 5.5, height: 23.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse', palette: VR_PALETTES.warmCreamUrban },

  // 文昌桥西北侧（市委大院 / 滨江东路北：绿顶/红顶花园公建 + 10F 办公主楼）
  {
    id: 7520, name: '滨江绿顶园林公建', cx: 281.9, cz: -986.8, r: 6.0,
    height: 16.0,
    archetype: 'courtyard_midrise',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.civicGreenRoofVilla,
    hasSignage: false,
    accent: 'pitched_roof_green',
  },
  {
    id: 7522, name: '滨江红顶花园公建', cx: 214.3, cz: -1007.9, r: 6.5,
    height: 17.5,
    archetype: 'courtyard_midrise',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.civicTerracottaCompound,
    hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 7519, name: '市委院红顶行政楼', cx: 108.6, cz: -960.5, r: 6.0,
    height: 15.0,
    archetype: 'courtyard_midrise',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.civicTerracottaCompound,
    hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 7521, name: '市委北10F米白办公楼', cx: 44.5, cz: -972.8, r: 6.5,
    height: 36.0,
    archetype: 'modern_office',
    roofStyle: 'penthouse',
    palette: VR_PALETTES.warmCreamUrban,
    hasSignage: false,
  },
]);

const SPEC_BY_ID = new Map(SIGNATURE_SPECS.map((s) => [s.id, s]));

function findSignatureSpec(cx, cz, idx = -1) {
  if (Number.isInteger(idx) && idx >= 0) {
    const byId = SPEC_BY_ID.get(idx);
    if (byId) return byId;
  }
  if (!isInsideOptionA(cx, cz)) return null;
  for (let i = 0; i < SIGNATURE_SPECS.length; i++) {
    const s = SIGNATURE_SPECS[i];
    const dx = cx - s.cx;
    const dz = cz - s.cz;
    if (dx * dx + dz * dz <= s.r * s.r) return s;
  }
  return null;
}

function hash2D(cx, cz, salt = 0) {
  const s = Math.sin(cx * 12.9898 + cz * 78.233 + salt * 37.719) * 43758.5453123;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------
// 3. 高度校准钩子（供 LiuzhouDistrictPalettes.resolveDistrictEffectiveHeight 调用）
// ---------------------------------------------------------------------------

/**
 * 若建筑位于 Option A 核心轴且命中实景校准规则，返回精确校准高度；否则返回 null 沿用默认分区逻辑。
 */
export function resolveCoreAxisHeightOverride(raw, cx, cz, area, streetRank = 0) {
  if (!isInsideOptionA(cx, cz)) return null;
  const spec = findSignatureSpec(cx, cz);
  if (spec && Number.isFinite(spec.height)) {
    return spec.height;
  }

  // 通用 Option A `height === 8` 兜底纠偏：真实老城中住宅/商住楼为 6–8 层（19–27m），临主干道 24–38m
  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (rawH !== 8 || !Number.isFinite(area) || area < 55.0) return null;

  const u = hash2D(cx, cz, 41.3);
  const v = hash2D(cx, cz, 73.1);
  let targetH;
  if (area >= 900) {
    targetH = 22.0 + u * 14.0; // 22–36m 街区综合楼/办公板楼
  } else if (area >= 320) {
    targetH = streetRank >= 1 ? 23.0 + u * 13.0 : 20.0 + u * 8.5; // 20–36m
  } else {
    targetH = 19.0 + (u * 0.7 + v * 0.3) * 7.5; // 19–26.5m 经典 6–8 层城中步梯楼
  }
  return Math.round(targetH * 2) * 0.5;
}

// ---------------------------------------------------------------------------
// 4. 建筑视觉画像与真实屋顶色校准钩子（供 ProceduralBuildingsLayer 调用）
// ---------------------------------------------------------------------------

const REALISTIC_OPTION_A_ROOFS = Object.freeze([
  0x777b80, // 风化深水泥灰
  0x8c8d8a, // 浅混凝土灰
  0x62666c, // 深炭灰屋面
  0x9c968b, // 暖灰粉白顶
  0xa46251, // 城中老红砖/陶红顶
  0x5d7890, // 少量蓝灰彩钢棚顶
]);

export function applyCoreAxisProfileOverride(profile, raw, idx, cx, cz, area, height) {
  if (!profile || !isInsideOptionA(cx, cz)) return profile;

  const spec = findSignatureSpec(cx, cz, idx);
  if (spec) {
    const out = {
      ...profile,
      archetype: spec.archetype || profile.archetype,
      roofStyle: spec.roofStyle || profile.roofStyle,
      palette: spec.palette ? { ...spec.palette } : { ...profile.palette },
      coreAxisSpec: spec,
    };
    if (typeof spec.hasSignage === 'boolean') out.hasSignage = spec.hasSignage;
    if (typeof spec.hasVerticalSigns === 'boolean') out.hasVerticalSigns = spec.hasVerticalSigns;
    return out;
  }

  // 通用 Option A 视觉提纯：消除大面积虚假荧光绿屋顶（SKY_GARDEN），改用真实城中混凝土/深灰/红瓦屋面
  const u = hash2D(cx, cz, 19.7);
  let nextRoofStyle = profile.roofStyle;
  if (nextRoofStyle === 'sky_garden') {
    nextRoofStyle = height >= 36 ? 'louver_crown' : 'penthouse';
  }
  const hasSurveyRoof = Boolean(raw && raw.roofTone);
  let nextPalette = profile.palette;
  if (!hasSurveyRoof && nextPalette) {
    const roofIdx = Math.min(REALISTIC_OPTION_A_ROOFS.length - 1, Math.floor(u * REALISTIC_OPTION_A_ROOFS.length));
    // 稍微压低过于鲜艳的绿色屋面参数，统一真实灰/暖石屋面观感
    nextPalette = {
      ...nextPalette,
      roofHex: REALISTIC_OPTION_A_ROOFS[roofIdx],
      roofGreenHex: 0x5c8260,
    };
  }
  return {
    ...profile,
    roofStyle: nextRoofStyle,
    palette: nextPalette,
  };
}

// ---------------------------------------------------------------------------
// 5. 零新增 Draw Calls 标志性建筑精雕附加件（直接写入瓦片既有几何桶）
// ---------------------------------------------------------------------------

const _cTmp = new THREE.Color();

function pushColoredTri(bucket, ax, ay, az, bx, by, bz, cx, cy, cz, hex) {
  _cTmp.setHex(hex);
  bucket.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  bucket.col.push(_cTmp.r, _cTmp.g, _cTmp.b, _cTmp.r, _cTmp.g, _cTmp.b, _cTmp.r, _cTmp.g, _cTmp.b);
}

function pushColoredQuad(bucket, a, b, c, d, hex) {
  pushColoredTri(bucket, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], hex);
  pushColoredTri(bucket, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], hex);
}

function pushSolidBox(bucket, x0, x1, y0, y1, z0, z1, hex) {
  if (x1 <= x0 + 0.01 || y1 <= y0 + 0.01 || z1 <= z0 + 0.01) return;
  const b00 = [x0, y0, z0], b10 = [x1, y0, z0], b11 = [x1, y0, z1], b01 = [x0, y0, z1];
  const t00 = [x0, y1, z0], t10 = [x1, y1, z0], t11 = [x1, y1, z1], t01 = [x0, y1, z1];
  pushColoredQuad(bucket, t00, t01, t11, t10, hex); // +Y
  pushColoredQuad(bucket, b00, b10, b11, b01, hex); // -Y
  pushColoredQuad(bucket, b01, b11, t11, t01, hex); // +Z
  pushColoredQuad(bucket, b10, b00, t00, t10, hex); // -Z
  pushColoredQuad(bucket, b11, b10, t10, t11, hex); // +X
  pushColoredQuad(bucket, b00, b01, t01, t00, hex); // -X
}

function pushOctPrism(bucket, cx, cz, rBot, rTop, y0, y1, hexSide, hexTop) {
  const segs = 8;
  const bot = [];
  const top = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2 + Math.PI / 8;
    const ca = Math.cos(a), sa = Math.sin(a);
    // 顺时针增大角度 => (i -> i+1) 在 XZ 从 +Y 俯视为顺时针，外侧面 (bot[i+1], bot[i], top[i], top[i+1]) 法线严格朝外！
    bot.push([cx + ca * rBot, y0, cz + sa * rBot]);
    top.push([cx + ca * rTop, y1, cz + sa * rTop]);
  }
  const topCenter = [cx, y1, cz];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    pushColoredQuad(bucket, bot[j], bot[i], top[i], top[j], hexSide);
    if (rTop > 0.05) {
      // +Y 顶盖（CCW: center, top[j], top[i]）
      pushColoredTri(bucket, topCenter[0], topCenter[1], topCenter[2], top[j][0], top[j][1], top[j][2], top[i][0], top[i][1], top[i][2], hexTop);
    }
  }
}

function pushHippedRoof(bucket, minX, maxX, minZ, maxZ, y0, yRidge, hexRoof) {
  const dx = maxX - minX;
  const dz = maxZ - minZ;
  if (dx < 2 || dz < 2) return;
  const b00 = [minX, y0, minZ]; // NW
  const b10 = [maxX, y0, minZ]; // NE
  const b11 = [maxX, y0, maxZ]; // SE
  const b01 = [minX, y0, maxZ]; // SW
  const inset = Math.min(dx, dz) * 0.34;
  if (dx >= dz) {
    const rW = [minX + inset, yRidge, (minZ + maxZ) * 0.5];
    const rE = [maxX - inset, yRidge, (minZ + maxZ) * 0.5];
    pushColoredQuad(bucket, b10, b00, rW, rE, hexRoof); // North
    pushColoredQuad(bucket, b01, b11, rE, rW, hexRoof); // South
    pushColoredTri(bucket, b00[0], b00[1], b00[2], b01[0], b01[1], b01[2], rW[0], rW[1], rW[2], hexRoof); // West
    pushColoredTri(bucket, b11[0], b11[1], b11[2], b10[0], b10[1], b10[2], rE[0], rE[1], rE[2], hexRoof); // East
  } else {
    const rN = [(minX + maxX) * 0.5, yRidge, minZ + inset];
    const rS = [(minX + maxX) * 0.5, yRidge, maxZ - inset];
    pushColoredQuad(bucket, b00, b01, rS, rN, hexRoof); // West
    pushColoredQuad(bucket, b11, b10, rN, rS, hexRoof); // East
    pushColoredTri(bucket, b10[0], b10[1], b10[2], b00[0], b00[1], b00[2], rN[0], rN[1], rN[2], hexRoof); // North
    pushColoredTri(bucket, b01[0], b01[1], b01[2], b11[0], b11[1], b11[2], rS[0], rS[1], rS[2], hexRoof); // South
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

/**
 * 为命中 `accent` 的 Option A 地标性建筑注入 0 额外 Draw Call 的 3D 标志塔冠/门廊/坡顶。
 * @returns {number|null} 若加高了屋顶标高，返回新的 roofTopY 供夜景金边对齐，否则返回 null。
 */
export function emitCoreAxisSignatureAccent(building, profile, buckets, emitted) {
  const spec = profile && profile.coreAxisSpec;
  if (!spec || !spec.accent || !buckets || !emitted) return null;

  const { minX, maxX, minZ, maxZ } = getRingBBox(building.ring);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const baseY = emitted.baseY;
  const roofY = baseY + building.height;

  // 1) 华天世纪酒店（b#6957）：四层阶梯翠绿多面体玻璃塔冠 + 尖顶 + 西侧半圆青绿玻璃脊
  if (spec.accent === 'huatian_emerald_spire') {
    const EMERALD_MAIN = 0x1d705c;
    const EMERALD_LIGHT = 0x2a8f76;
    const EMERALD_DARK = 0x145244;
    const CREAM_RIB = 0xe9ddb8;

    // 面向人民广场（西面）与东面的突出青绿玻璃竖脊（从 3F 贯通至屋顶）
    pushSolidBox(buckets.secondary, minX - 1.4, minX + 0.4, baseY + 10, roofY, cz - 4.6, cz + 4.6, EMERALD_MAIN);
    pushSolidBox(buckets.secondary, maxX - 0.4, maxX + 1.4, baseY + 10, roofY, cz - 4.6, cz + 4.6, EMERALD_MAIN);
    // 两侧竖向米黄石柱边框
    for (const sgn of [-1, 1]) {
      pushSolidBox(buckets.primary, minX - 1.6, minX + 0.2, baseY + 10, roofY + 1.2, cz + sgn * 4.8 - 0.65, cz + sgn * 4.8 + 0.65, CREAM_RIB);
      pushSolidBox(buckets.primary, maxX - 0.2, maxX + 1.6, baseY + 10, roofY + 1.2, cz + sgn * 4.8 - 0.65, cz + sgn * 4.8 + 0.65, CREAM_RIB);
    }

    // 4 层阶梯八角翠绿玻璃塔冠 + 修长塔尖（总升高 ~18.5m，航拍与地面天际线极醒目！）
    const y0 = roofY + 0.3;
    pushOctPrism(buckets.primary, cx, cz, 12.6, 11.4, y0, y0 + 4.2, CREAM_RIB, CREAM_RIB);
    pushOctPrism(buckets.signage, cx, cz, 11.2, 10.0, y0 + 1.0, y0 + 6.2, EMERALD_MAIN, EMERALD_LIGHT);
    pushOctPrism(buckets.signage, cx, cz, 9.2, 6.8, y0 + 6.2, y0 + 11.2, EMERALD_LIGHT, EMERALD_MAIN);
    pushOctPrism(buckets.signage, cx, cz, 6.4, 2.2, y0 + 11.2, y0 + 15.2, EMERALD_DARK, EMERALD_MAIN);
    // 顶部细长塔针（实体 4 边棱锥塔刹）
    pushOctPrism(buckets.secondary, cx, cz, 0.85, 0.14, y0 + 15.2, y0 + 21.0, 0xd8e0e6, 0xeef3f6);
    return y0 + 15.2;
  }

  // 2) 柳州文化艺术中心（b#7250）：面向人民广场东立面的 5 组经典朱红钢管门廊拱架 + 金色顶额
  if (spec.accent === 'art_center_red_portico') {
    const RED_TUBE = 0xc62c25;
    const RED_DARK = 0x9c201b;
    const GOLD_BAND = 0xd8b25a;
    const DARK_ROOF = 0x3b4048;

    // 顶部深炭微坡弧顶与东方金色字带檐口（对应 VR 左下角文化艺术中心）
    pushSolidBox(buckets.roof, minX + 1.0, maxX + 0.8, roofY - 0.2, roofY + 1.8, minZ + 2.0, maxZ - 2.0, DARK_ROOF);
    pushSolidBox(buckets.signage, maxX - 0.2, maxX + 1.0, roofY - 2.6, roofY - 1.2, minZ + 12.0, maxZ - 12.0, GOLD_BAND);

    // 东立面 5 组醒目朱红钢管双柱拱门廊（X = maxX .. maxX + 3.4, Z ∈ [-648, -592]）
    const archCount = 5;
    const zStart = minZ + 20.0;
    const zEnd = maxZ - 20.0;
    const span = (zEnd - zStart) / archCount;
    const px = maxX + 2.9;
    const hArch = 11.2;

    // 顶部通长朱红主纵梁
    pushSolidBox(buckets.signage, px - 0.45, px + 0.45, baseY + hArch - 0.65, baseY + hArch + 0.35, zStart - 1.2, zEnd + 1.2, RED_TUBE);
    // 挑出连系横梁接回银灰主立面
    for (let i = 0; i <= archCount; i++) {
      const az = zStart + i * span;
      // 粗壮双朱红钢管立柱
      pushSolidBox(buckets.signage, px - 0.55, px + 0.55, baseY - 0.5, baseY + hArch, az - 0.55, az + 0.55, RED_TUBE);
      // 顶部接回主楼的红钢拉梁
      pushSolidBox(buckets.signage, maxX - 0.4, px + 0.4, baseY + hArch - 0.7, baseY + hArch + 0.15, az - 0.38, az + 0.38, RED_DARK);
      // 拱跨斜撑 V 形装饰（营造 VR 照片中标志性朱红拱形门廊剪影！）
      if (i < archCount) {
        const zMid = az + span * 0.5;
        pushSolidBox(buckets.signage, px - 0.42, px + 0.42, baseY + hArch - 2.2, baseY + hArch - 0.6, zMid - span * 0.32, zMid + span * 0.32, RED_DARK);
        pushSolidBox(buckets.signage, px - 0.48, px + 0.48, baseY + hArch - 1.35, baseY + hArch - 0.45, zMid - span * 0.42, zMid + span * 0.42, RED_TUBE);
      }
    }
    return roofY + 1.8;
  }

  // 3) 传统橙红 / 深绿四坡瓦顶（龙城路大院 b#7195、市委滨江公建 b#7520 / b#7522 / b#7519）
  if (spec.accent === 'pitched_roof_terracotta' || spec.accent === 'pitched_roof_green') {
    const roofHex = spec.accent === 'pitched_roof_green' ? 0x2c6148 : 0xb85136;
    const ridgeH = Math.min(5.2, Math.max(2.6, Math.min(maxX - minX, maxZ - minZ) * 0.12));
    // 挑檐压边 + 四坡屋顶
    pushSolidBox(buckets.roof, minX - 0.45, maxX + 0.45, roofY - 0.15, roofY + 0.45, minZ - 0.45, maxZ + 0.45, roofHex);
    pushHippedRoof(buckets.roof, minX - 0.35, maxX + 0.35, minZ - 0.35, maxZ + 0.35, roofY + 0.42, roofY + 0.42 + ridgeH, roofHex);
    return roofY + 0.42 + ridgeH;
  }

  // 4) 邮政大厦 4F 裙房中国邮政翠绿金边入口门头（面对广场路 × 解放北路）
  if (spec.accent === 'china_post_fascia') {
    const POST_GREEN = 0x1d7c4d;
    const POST_GOLD = 0xe2ba5a;
    // 西南角沿广场路入口绿色门头横带
    pushSolidBox(buckets.signage, minX - 0.5, minX + 18.0, baseY + 4.0, baseY + 5.6, maxZ - 1.2, maxZ + 0.65, POST_GREEN);
    pushSolidBox(buckets.signage, minX - 0.55, minX + 18.05, baseY + 5.55, baseY + 5.88, maxZ - 1.2, maxZ + 0.72, POST_GOLD);
    return null;
  }

  return null;
}
