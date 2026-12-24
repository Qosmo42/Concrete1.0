import * as THREE from 'three';

/**
 * 河东文昌现代中轴与 CBD（Zone B: X ∈ [750, 4180], Z ∈ [-3900, -280]）
 * 全量 VR 实景天际线校准与标志性建筑精雕附加模块（HedongBuildingOverrides.js）
 *
 * 严格对标「大美柳州 VR 全景」9 处河东航拍全景（`市政府`、`城中万达广场`、`阳光100`、`双鱼汇`、
 * `市人大`、`体育馆中心`、`中房世纪广场`、`科技大学`、`万象城`）与 `geometry.json` 实测数据：
 * 1. 全量修复 Zone B 778 栋活跃 `height === 8` 兜底扁平楼，彻底消除虚假荧光绿平屋顶，
 *    建立 2005–2022 现代河东新区 18–32F 干道高层 × 7–14F 组团住区 × 3–5F 商业裙房真实天际线；
 * 2. 与 `ProceduralBuildingsLayer` & `LiuzhouNightLightsLayer` 100% 共享标高；
 * 3. 零新增 Draw Calls（直接写入瓦片既有 vertex-color 桶）补齐标志性河东地标轮廓：
 *    - 阳光100城市广场（红蓝方格地标塔、白墙薄荷绿转角竖带高层群、晨华路×文昌路蓝色弧形圆筒角楼、文昌路南陶红高层）；
 *    - 柳州市人大常委会 `b#10278`（40m 白色梯形公建 + 巨型 6 层双白圆柱门廊 + 蓝玻中庭 + 周边钴蓝四坡顶住区）；
 *    - 阳光丽景酒店 `b#9713`（56m 欧式奶白石材塔 + 标志性白色柱廊圆亭与半球形肋骨白圆顶，隔东堤路正对双鱼汇）；
 *    - 柳州市人民医院 `b#10014/10015`（30–34m 洁白弧带现代医疗综合体）；
 *    - 华润凯旋门 `b#14213/14252`（万象路西 14–16m 白墙深灰坡顶洋房群 + 外围米白高层）；
 *    - 柳州体育中心 `b#9769/9386/9300/9772`（钴蓝 `#1258c8` 悬挑椭圆体育场大环顶 + 4 座照明塔 + 银灰折纸体育馆 + 天蓝顶游泳馆）；
 *    - 市政府北瑞安路/瑞康路红褐坡顶住区与万达华城暖香槟超高层群。
 */

export const ZONE_B_BOUNDS = Object.freeze({
  minX: 750,
  maxX: 4180,
  minZ: -3900,
  maxZ: -280,
});

export function isInsideHedongZoneB(cx, cz) {
  return (
    cx >= ZONE_B_BOUNDS.minX &&
    cx <= ZONE_B_BOUNDS.maxX &&
    cz >= ZONE_B_BOUNDS.minZ &&
    cz <= ZONE_B_BOUNDS.maxZ
  );
}

// ---------------------------------------------------------------------------
// 1. 河东现代建筑实景色板库
// ---------------------------------------------------------------------------

const HEDONG_PALETTES = Object.freeze({
  // 阳光100 桂中大道×文昌路红蓝方格地标塔
  yg100CoralGrid: Object.freeze({
    id: 'hd_yg100_coral_grid',
    primaryHex: 0xd96868,
    secondaryHex: 0x354d6e,
    baseHex: 0x38414e,
    accentHex: 0xeaeef2,
    roofHex: 0x5c626a,
    roofGreenHex: 0x557a5c,
    glassHex: 0x264463,
  }),
  // 阳光100 经典白墙薄荷绿转角高层住宅
  yg100MintTower: Object.freeze({
    id: 'hd_yg100_mint_tower',
    primaryHex: 0xf1f3f0,
    secondaryHex: 0xb8d8a0,
    baseHex: 0x464e56,
    accentHex: 0x9ec984,
    roofHex: 0x7a8086,
    roofGreenHex: 0x628c64,
    glassHex: 0x2a4e5c,
  }),
  // 阳光100 文昌路南暖陶橙+米白 30F 高层
  yg100TerracottaTower: Object.freeze({
    id: 'hd_yg100_terracotta',
    primaryHex: 0xe6dac4,
    secondaryHex: 0xc87254,
    baseHex: 0x4e4640,
    accentHex: 0xb86246,
    roofHex: 0x736d68,
    roofGreenHex: 0x5a7f5d,
    glassHex: 0x385870,
  }),
  // 现代深青蓝玻璃写字楼（阳光100 / 华信国际 / 乐和城）
  hedongTealGlassOffice: Object.freeze({
    id: 'hd_teal_glass_office',
    primaryHex: 0xdde5ee,
    secondaryHex: 0x8ea2b8,
    baseHex: 0x323d4a,
    accentHex: 0x2f6985,
    roofHex: 0x545d66,
    roofGreenHex: 0x4e755a,
    glassHex: 0x23526e,
  }),
  // 万达华城暖香槟装饰艺术超高层
  wandaChampagneTower: Object.freeze({
    id: 'hd_wanda_champagne',
    primaryHex: 0xe0d1b8,
    secondaryHex: 0xc2ae8e,
    baseHex: 0x4a3d34,
    accentHex: 0x9e8260,
    roofHex: 0x6e6963,
    roofGreenHex: 0x587d5c,
    glassHex: 0x39566c,
  }),
  // 柳州市人大 / 柳州市人民医院 / 市公安局 洁白现代公建
  hedongCivicWhite: Object.freeze({
    id: 'hd_civic_white',
    primaryHex: 0xf2f5f8,
    secondaryHex: 0xd0d8e2,
    baseHex: 0x525c68,
    accentHex: 0x7c92a8,
    roofHex: 0x828890,
    roofGreenHex: 0x567f5f,
    glassHex: 0x2c5678,
  }),
  // 阳光丽景酒店 欧式奶白石材塔
  sunshineHotelCream: Object.freeze({
    id: 'hd_sunshine_hotel',
    primaryHex: 0xf0e7d6,
    secondaryHex: 0xdccdb3,
    baseHex: 0x6e6458,
    accentHex: 0xeae6dc,
    roofHex: 0x7e766b,
    roofGreenHex: 0x587e5c,
    glassHex: 0x3c5d72,
  }),
  // 华润凯旋门 白墙深灰坡顶洋房
  kaixuanmenTownhome: Object.freeze({
    id: 'hd_kaixuanmen_villa',
    primaryHex: 0xf3f2ee,
    secondaryHex: 0xd9d6ce,
    baseHex: 0x5a5e63,
    accentHex: 0x49525c,
    roofHex: 0x49525c,
    roofGreenHex: 0x527a58,
    glassHex: 0x3e5e74,
  }),
  // 现代河东浅灰白商住高层
  hedongModernWhite: Object.freeze({
    id: 'hd_modern_white',
    primaryHex: 0xedf1f5,
    secondaryHex: 0xc8d1dc,
    baseHex: 0x4a525e,
    accentHex: 0x7f93a8,
    roofHex: 0x727880,
    roofGreenHex: 0x567e5d,
    glassHex: 0x3a6180,
  }),
  // 现代河东商业裙房（深炭+暖香槟）
  hedongCommercialPodium: Object.freeze({
    id: 'hd_commercial_podium',
    primaryHex: 0xd9d2c7,
    secondaryHex: 0x646b74,
    baseHex: 0x3c424b,
    accentHex: 0x2987b8,
    roofHex: 0x5c6168,
    roofGreenHex: 0x527958,
    glassHex: 0x2f536c,
  }),
  // 市政府北红褐坡顶住区
  hedongBurgundyRoofRes: Object.freeze({
    id: 'hd_burgundy_roof_res',
    primaryHex: 0xf0ebe2,
    secondaryHex: 0xd8cfc0,
    baseHex: 0x5f5850,
    accentHex: 0x8f3e34,
    roofHex: 0x8f3e34,
    roofGreenHex: 0x547c58,
    glassHex: 0x466882,
  }),
  // 市人大南钴蓝坡顶住区
  hedongCobaltRoofRes: Object.freeze({
    id: 'hd_cobalt_roof_res',
    primaryHex: 0xf1f3f6,
    secondaryHex: 0xd2dae4,
    baseHex: 0x545d68,
    accentHex: 0x255ba6,
    roofHex: 0x255ba6,
    roofGreenHex: 0x547c58,
    glassHex: 0x3b6388,
  }),
  // 柳州体育中心 钴蓝/银灰/天蓝现代场馆
  sportsStadiumBlue: Object.freeze({
    id: 'hd_sports_stadium',
    primaryHex: 0xf2f4f7,
    secondaryHex: 0xcbd4df,
    baseHex: 0x505a66,
    accentHex: 0x1258c8,
    roofHex: 0x1258c8,
    roofGreenHex: 0x488252,
    glassHex: 0x2a5680,
  }),
  sportsArenaSilver: Object.freeze({
    id: 'hd_sports_arena',
    primaryHex: 0xd6dce3,
    secondaryHex: 0x697380,
    baseHex: 0x464f5a,
    accentHex: 0x8d99a8,
    roofHex: 0x66707c,
    roofGreenHex: 0x507a58,
    glassHex: 0x2e506a,
  }),
  sportsNatatoriumSky: Object.freeze({
    id: 'hd_sports_natatorium',
    primaryHex: 0xedf2f7,
    secondaryHex: 0xb6cce0,
    baseHex: 0x4d5966,
    accentHex: 0x3596dc,
    roofHex: 0x3596dc,
    roofGreenHex: 0x507a58,
    glassHex: 0x346a92,
  }),
});

// ---------------------------------------------------------------------------
// 2. Zone B 实景逐栋精确覆写表（按 ID 或质心距离命中，建筑与夜景 100% 同步）
// ---------------------------------------------------------------------------

const HEDONG_SIGNATURE_SPECS = Object.freeze([
  // === A. 阳光100城市广场 ===
  {
    id: 10159, name: '阳光100红蓝方格地标塔', cx: 1656.3, cz: -1163.0, r: 7.0,
    height: 132.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.yg100CoralGrid, hasSignage: false,
    accent: 'yg100_coral_grid_bands',
  },
  {
    id: 10118, name: '阳光100深青玻璃写字楼', cx: 1653.0, cz: -1246.8, r: 7.0,
    height: 112.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.hedongTealGlassOffice, hasSignage: false,
  },
  {
    id: 10115, name: '阳光100C2高层北塔', cx: 1806.0, cz: -1388.8, r: 6.5,
    height: 132.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.hedongTealGlassOffice, hasSignage: false,
  },
  {
    id: 9978, name: '阳光100C2高层东塔', cx: 1929.9, cz: -1392.2, r: 6.5,
    height: 132.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.yg100MintTower, hasSignage: false,
    accent: 'yg100_mint_corners',
  },
  // 阳光100 80m & 60m 薄荷绿转角住宅高层群
  { id: 10951, cx: 1828.9, cz: -1116.9, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10114, cx: 1742.6, cz: -1243.9, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10111, cx: 1831.9, cz: -1246.3, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10597, cx: 1926.2, cz: -1127.6, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 9974,  cx: 1923.1, cz: -1247.2, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10970, cx: 1741.8, cz: -1116.6, r: 6.0, height: 80.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 9975,  cx: 1917.5, cz: -1188.3, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10030, cx: 1875.2, cz: -1159.7, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower },
  { id: 9977,  cx: 1877.8, cz: -1217.5, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower },
  { id: 10134, cx: 1749.2, cz: -1188.3, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower, accent: 'yg100_mint_corners' },
  { id: 10133, cx: 1785.3, cz: -1158.1, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower },
  { id: 10112, cx: 1785.1, cz: -1216.0, r: 6.0, height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.yg100MintTower },
  // 阳光100 原 h=8 商业裙房补齐 (15–22m)
  { id: 10158, cx: 1600.9, cz: -1161.5, r: 6.0, height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10960, cx: 1668.2, cz: -1115.3, r: 6.0, height: 18.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10157, cx: 1705.3, cz: -1144.2, r: 6.0, height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10119, cx: 1675.5, cz: -1216.0, r: 6.0, height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10109, cx: 1662.0, cz: -1407.4, r: 6.0, height: 17.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10113, cx: 1785.9, cz: -1259.5, r: 6.0, height: 15.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 9976,  cx: 1873.8, cz: -1259.3, r: 6.0, height: 15.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  { id: 10969, cx: 1780.2, cz: -1101.9, r: 6.0, height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCommercialPodium },
  // 晨华路 × 文昌路 NE 标志性蓝色圆筒角楼商业体 (b#10041)
  {
    id: 10041, name: '晨华路文昌路蓝色圆筒角楼', cx: 2039.8, cz: -1138.9, r: 7.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.hedongCommercialPodium,
    accent: 'chenhua_blue_rotunda',
  },

  // === B. 柳州市人大常委会 & 华信国际 ===
  {
    id: 10278, name: '柳州市人大常委会', cx: 1621.8, cz: -2305.0, r: 7.5,
    height: 40.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.hedongCivicWhite, hasSignage: false, hasVerticalSigns: false,
    accent: 'peoples_congress_twin_columns',
  },
  {
    id: 9624, name: '华信国际超高写字楼', cx: 1612.5, cz: -2571.2, r: 7.5,
    height: 104.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.hedongTealGlassOffice, hasSignage: false,
  },

  // === C. 双鱼汇东侧：阳光丽景酒店 (b#9713, 原 h=8 -> 56m 白色柱廊圆亭 + 半球白圆顶!) ===
  {
    id: 9713, name: '阳光丽景酒店', cx: 794.7, cz: -2675.1, r: 7.5,
    height: 56.0, archetype: 'highrise_res', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.sunshineHotelCream, hasSignage: false,
    accent: 'sunshine_hotel_cupola',
  },

  // === D. 柳州市人民医院 (b#10014 / b#10015, 原 h=8 -> 34m / 30m 洁白现代医疗综合体!) ===
  {
    id: 10014, name: '柳州市人民医院门诊住院主楼', cx: 2886.3, cz: -1291.3, r: 9.0,
    height: 34.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.hedongCivicWhite, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 10015, name: '柳州市人民医院北住院楼', cx: 2890.4, cz: -1373.3, r: 9.0,
    height: 30.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.hedongCivicWhite, hasSignage: false, hasVerticalSigns: false,
  },

  // === E. 华润凯旋门 (万象城南：西侧白墙深灰坡顶洋房 + 东侧高层) ===
  {
    id: 14213, name: '华润凯旋门南低密洋房组团', cx: 3145.7, cz: -590.0, r: 10.0,
    height: 15.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.kaixuanmenTownhome, hasSignage: false,
    accent: 'pitched_roof_slate',
  },
  {
    id: 14252, name: '华润凯旋门北低密洋房组团', cx: 3147.1, cz: -667.5, r: 10.0,
    height: 14.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.kaixuanmenTownhome, hasSignage: false,
    accent: 'pitched_roof_slate',
  },
  {
    id: 14248, name: '华润凯旋门东现代高层组团', cx: 3343.4, cz: -573.0, r: 10.0,
    height: 86.0, archetype: 'highrise_res', roofStyle: 'louver_crown',
    palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false,
  },

  // === F. 万达华城暖香槟高层与原 h=8 块补齐 ===
  { id: 9980,  cx: 2456.4, cz: -1703.4, r: 6.5, height: 132.0, archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 9981,  cx: 2558.9, cz: -1623.8, r: 6.5, height: 132.0, archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 10039, cx: 2623.8, cz: -1711.2, r: 6.5, height: 128.0, archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 10031, cx: 2623.4, cz: -1623.7, r: 6.5, height: 104.0, archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 9982,  cx: 2555.4, cz: -1711.7, r: 6.5, height: 98.0,  archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 10040, cx: 2686.3, cz: -1708.2, r: 6.5, height: 102.0, archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 10035, cx: 2465.5, cz: -1627.3, r: 6.5, height: 88.0,  archetype: 'highrise_res', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 10026, cx: 2856.1, cz: -1677.3, r: 10.0, height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.wandaChampagneTower },
  { id: 10037, cx: 2848.4, cz: -1808.6, r: 10.0, height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.wandaChampagneTower },

  // === G. 其他河东大型地标体块 ===
  { id: 10117, name: '九洲国际旁超高商务综合体', cx: 1768.9, cz: -1498.9, r: 8.0, height: 132.0, archetype: 'modern_office', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.hedongTealGlassOffice, hasSignage: false },
  { id: 10029, name: '乐和城商业裙房', cx: 2294.1, cz: -1173.8, r: 8.0, height: 28.0, archetype: 'commercial_mall', roofStyle: 'skylight_atrium', palette: HEDONG_PALETTES.wandaChampagneTower },
  { id: 9973,  name: '乐和城写字楼', cx: 2277.1, cz: -1201.8, r: 7.0, height: 88.0, archetype: 'modern_office', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.hedongModernWhite, hasSignage: false },
  { id: 10956, name: '三胞国际广场', cx: 1616.3, cz: -832.3, r: 8.0, height: 34.0, archetype: 'commercial_mall', roofStyle: 'skylight_atrium', palette: HEDONG_PALETTES.yg100TerracottaTower },
  { id: 14067, name: '柳州市公安局大楼', cx: 3706.9, cz: -1487.4, r: 9.0, height: 38.0, archetype: 'modern_office', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCivicWhite, hasSignage: false },
  { id: 10184, cx: 2295.9, cz: -2005.5, r: 9.0, height: 28.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongModernWhite },
  { id: 9947,  cx: 2232.2, cz: -2381.3, r: 9.0, height: 34.0, archetype: 'modern_office', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongCivicWhite },
  { id: 13994, cx: 3279.8, cz: -2315.4, r: 9.0, height: 42.0, archetype: 'highrise_res', roofStyle: 'penthouse', palette: HEDONG_PALETTES.hedongModernWhite },

  // === H. 柳州体育中心 & 中房世纪广场（河东北段 Z∈[-3850,-3150]，原全为 h=8!）===
  {
    id: 9769, name: '柳州体育中心主体育场', cx: 1978.3, cz: -3495.0, r: 12.0,
    height: 24.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.sportsStadiumBlue, hasSignage: false, hasVerticalSigns: false,
    accent: 'liuzhou_stadium_cobalt_ring',
  },
  {
    id: 9386, name: '柳州体育中心综合体育馆', cx: 1851.3, cz: -3725.2, r: 10.0,
    height: 22.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.sportsArenaSilver, hasSignage: false, hasVerticalSigns: false,
    accent: 'pitched_roof_silver_arena',
  },
  {
    id: 9300, name: '柳州体育中心游泳馆', cx: 2057.7, cz: -3745.7, r: 10.0,
    height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.sportsNatatoriumSky, hasSignage: false, hasVerticalSigns: false,
    accent: 'pitched_roof_skyblue',
  },
  {
    id: 9772, name: '李宁体育馆', cx: 2131.3, cz: -3248.7, r: 10.0,
    height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: HEDONG_PALETTES.sportsStadiumBlue, hasSignage: false, hasVerticalSigns: false,
  },
  { id: 9401, name: '中房世纪广场西塔', cx: 1632.8, cz: -3772.7, r: 7.0, height: 92.0, archetype: 'modern_office', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.wandaChampagneTower, hasSignage: false },
  { id: 9449, name: '中房世纪广场东塔', cx: 1718.4, cz: -3770.6, r: 7.0, height: 88.0, archetype: 'modern_office', roofStyle: 'louver_crown', palette: HEDONG_PALETTES.hedongModernWhite, hasSignage: false },
]);

const SPEC_BY_ID = new Map(HEDONG_SIGNATURE_SPECS.map((s) => [s.id, s]));

function findHedongSpec(cx, cz, idx = -1) {
  if (Number.isInteger(idx) && idx >= 0) {
    const byId = SPEC_BY_ID.get(idx);
    if (byId) return byId;
  }
  if (!isInsideHedongZoneB(cx, cz)) return null;
  for (let i = 0; i < HEDONG_SIGNATURE_SPECS.length; i++) {
    const s = HEDONG_SIGNATURE_SPECS[i];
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

/** 判断建筑是否位于河东主干道沿线（文昌路 / 桂中大道 / 东环大道 / 潭中东路 / 学院路 / 晨华路） */
function isAlongHedongArterial(cx, cz) {
  const nearWenchang = cz >= -1240 && cz <= -920 && cx >= 1350 && cx <= 3750;
  const nearGuizhong = cx >= 1420 && cx <= 1650 && cz >= -3200 && cz <= -980;
  const nearDonghuan = cx >= 2160 && cx <= 2520 && cz >= -2600 && cz <= -600;
  const nearTanzhong = cz >= -2560 && cz <= -2320 && cx >= 850 && cx <= 3050;
  const nearChenhua  = cx >= 1880 && cx <= 2070 && cz >= -2400 && cz <= -1050;
  const nearXueyuan  = cx >= 2940 && cx <= 3700 && cz >= -2450 && cz <= -1180;
  return nearWenchang || nearGuizhong || nearDonghuan || nearTanzhong || nearChenhua || nearXueyuan;
}

/** 市政府北侧（瑞安路 / 瑞康路）红褐坡顶住区范围（对应 VR 照片市政府左上背景！） */
function isNorthOfCityHallVillaBelt(cx, cz) {
  return cx >= 860 && cx <= 1510 && cz >= -2050 && cz <= -1690;
}

/** 市人大南侧钴蓝坡顶住区范围 */
function isSouthOfPeoplesCongressBelt(cx, cz) {
  return cx >= 1530 && cx <= 1820 && cz >= -2260 && cz <= -2040;
}

/** 文昌路南侧阳光100对面暖陶橙高层带 */
function isSouthOfWenchangTerracottaBelt(cx, cz) {
  return cx >= 1540 && cx <= 2160 && cz >= -1010 && cz <= -700;
}

// ---------------------------------------------------------------------------
// 3. 河东高度校准钩子（接入 LiuzhouDistrictPalettes.resolveDistrictEffectiveHeight）
// ---------------------------------------------------------------------------

export function resolveHedongHeightOverride(raw, cx, cz, area, streetRank = 0) {
  if (!isInsideHedongZoneB(cx, cz)) return null;
  const spec = findHedongSpec(cx, cz);
  if (spec && Number.isFinite(spec.height)) return spec.height;

  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (rawH !== 8 || !Number.isFinite(area) || area < 55.0) return null;

  const u = hash2D(cx, cz, 53.7);
  const v = hash2D(cx, cz, 89.3);

  // 1) 市政府北瑞安路/瑞康路红顶中层住区（7–11F: 21–34m）
  if (isNorthOfCityHallVillaBelt(cx, cz)) {
    const h = area >= 1200 ? 22.0 + u * 10.0 : 19.0 + u * 12.0;
    return Math.round(h * 2) * 0.5;
  }

  // 2) 超大占地裙房/公建（area >= 2400m²）：真实 3–5F（15–22m）商业裙房或大型公建
  if (area >= 2400) {
    const h = 15.0 + u * 7.5;
    return Math.round(h * 2) * 0.5;
  }

  // 3) 河东主干道沿线（文昌路 / 桂中大道 / 东环大道 / 潭中东路 / 晨华路 / 学院路）：现代 18–30F 高层（52–92m）× 16–22m 临街商配
  if (isAlongHedongArterial(cx, cz) || streetRank >= 2) {
    if (area >= 1300 && v < 0.42) {
      return Math.round((16.0 + u * 6.5) * 2) * 0.5; // 16–22.5m 现代商业裙房
    }
    if (area >= 260) {
      const h = 52.0 + (u * 0.65 + v * 0.35) * 40.0; // 52–92m 现代河东高层
      return Math.round(h * 2) * 0.5;
    }
    return Math.round((24.0 + u * 16.0) * 2) * 0.5;
  }

  // 4) 河东内陆现代住区组团：7–14F（22–44m）间插 18–26F（54–78m）点式高层
  const cluster = Math.sin(cx * 0.0065 + cz * 0.0055) * 0.5 + 0.5;
  if (area >= 300 && cluster * 0.55 + v * 0.45 > 0.56) {
    const h = 54.0 + u * 24.0; // 54–78m 现代住区高楼
    return Math.round(h * 2) * 0.5;
  }
  const h = 22.0 + (u * 0.7 + v * 0.3) * 20.0; // 22–42m 现代 7–14F 板楼
  return Math.round(h * 2) * 0.5;
}

// ---------------------------------------------------------------------------
// 4. 河东视觉画像与屋顶色调覆写钩子（接入 ProceduralBuildingsLayer）
// ---------------------------------------------------------------------------

const REALISTIC_HEDONG_ROOFS = Object.freeze([
  0x7a7f86, // 现代浅水泥灰屋面
  0x646a72, // 深炭灰屋面
  0x8e9094, // 银灰机电屋面
  0x9a948a, // 暖灰石材屋面
  0x555c66, // 现代深钢灰
]);

export function applyHedongProfileOverride(profile, raw, idx, cx, cz, area, height) {
  if (!profile || !isInsideHedongZoneB(cx, cz)) return profile;

  const spec = findHedongSpec(cx, cz, idx);
  if (spec) {
    const out = {
      ...profile,
      archetype: spec.archetype || profile.archetype,
      roofStyle: spec.roofStyle || profile.roofStyle,
      palette: spec.palette ? { ...spec.palette } : { ...profile.palette },
      hedongSpec: spec,
    };
    if (typeof spec.hasSignage === 'boolean') out.hasSignage = spec.hasSignage;
    if (typeof spec.hasVerticalSigns === 'boolean') out.hasVerticalSigns = spec.hasVerticalSigns;
    return out;
  }

  const u = hash2D(cx, cz, 29.1);
  const v = hash2D(cx, cz, 61.7);

  // 市政府北红褐坡顶住区
  if (isNorthOfCityHallVillaBelt(cx, cz) && height <= 36) {
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...HEDONG_PALETTES.hedongBurgundyRoofRes },
      hedongSpec: { accent: 'pitched_roof_burgundy' },
    };
  }

  // 市人大南钴蓝坡顶住区
  if (isSouthOfPeoplesCongressBelt(cx, cz) && height <= 46 && u < 0.72) {
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...HEDONG_PALETTES.hedongCobaltRoofRes },
      hedongSpec: { accent: 'pitched_roof_cobalt' },
    };
  }

  // 文昌路南侧阳光100对面暖陶橙+米白高层带
  if (isSouthOfWenchangTerracottaBelt(cx, cz) && height >= 44) {
    return {
      ...profile,
      archetype: 'highrise_res',
      roofStyle: 'louver_crown',
      palette: { ...HEDONG_PALETTES.yg100TerracottaTower },
      hasSignage: false,
    };
  }

  // 通用河东现代风貌提纯：彻底去除虚假荧光绿平屋顶，改用洁净现代白/香槟/浅灰高层与真实灰屋顶
  let nextRoofStyle = profile.roofStyle;
  if (nextRoofStyle === 'sky_garden') {
    nextRoofStyle = height >= 48 ? 'louver_crown' : 'penthouse';
  }
  const hasSurveyRoof = Boolean(raw && raw.roofTone);
  let nextPalette = profile.palette;
  if (height >= 48 && v < 0.65) {
    // 河东现代高层偏干净白灰/香槟/深青玻璃
    const basePal = u < 0.45
      ? HEDONG_PALETTES.hedongModernWhite
      : u < 0.78
        ? HEDONG_PALETTES.wandaChampagneTower
        : HEDONG_PALETTES.hedongTealGlassOffice;
    nextPalette = { ...basePal };
  }
  if (!hasSurveyRoof && nextPalette) {
    const rIdx = Math.min(REALISTIC_HEDONG_ROOFS.length - 1, Math.floor(u * REALISTIC_HEDONG_ROOFS.length));
    nextPalette = {
      ...nextPalette,
      roofHex: REALISTIC_HEDONG_ROOFS[rIdx],
      roofGreenHex: 0x567c5a,
    };
  }

  return {
    ...profile,
    roofStyle: nextRoofStyle,
    palette: nextPalette,
    hasSignage: height >= 52 ? false : profile.hasSignage,
  };
}

// ---------------------------------------------------------------------------
// 5. 零新增 Draw Calls 河东地标精雕附加件（直接写入瓦片既有几何桶）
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

function pushCylPrism(bucket, cx, cz, rxBot, rzBot, rxTop, rzTop, y0, y1, segs, hexSide, hexTop) {
  const bot = [], top = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    bot.push([cx + ca * rxBot, y0, cz + sa * rzBot]);
    top.push([cx + ca * rxTop, y1, cz + sa * rzTop]);
  }
  const topC = [cx, y1, cz];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    pushQuad(bucket, bot[j], bot[i], top[i], top[j], hexSide);
    if (rxTop > 0.04 && rzTop > 0.04) {
      pushTri(bucket, topC[0], topC[1], topC[2], top[j][0], top[j][1], top[j][2], top[i][0], top[i][1], top[i][2], hexTop);
    }
  }
}

function pushAnnularRingPrism(bucket, cx, cz, rxIn, rzIn, rxOut, rzOut, y0, y1, segs, hex) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const ob0 = [cx + c0 * rxOut, y0, cz + s0 * rzOut];
    const ob1 = [cx + c1 * rxOut, y0, cz + s1 * rzOut];
    const ot0 = [cx + c0 * rxOut, y1, cz + s0 * rzOut];
    const ot1 = [cx + c1 * rxOut, y1, cz + s1 * rzOut];
    const ib0 = [cx + c0 * rxIn, y0, cz + s0 * rzIn];
    const ib1 = [cx + c1 * rxIn, y0, cz + s1 * rzIn];
    const it0 = [cx + c0 * rxIn, y1, cz + s0 * rzIn];
    const it1 = [cx + c1 * rxIn, y1, cz + s1 * rzIn];
    pushQuad(bucket, ob1, ob0, ot0, ot1, hex); // outer wall
    pushQuad(bucket, ib0, ib1, it1, it0, hex); // inner wall
    pushQuad(bucket, it0, it1, ot1, ot0, hex); // top (+Y)
    pushQuad(bucket, ob0, ob1, ib1, ib0, hex); // bottom (-Y)
  }
}

function pushHippedRoof(bucket, minX, maxX, minZ, maxZ, y0, yRidge, hexRoof) {
  const dx = maxX - minX, dz = maxZ - minZ;
  if (dx < 2 || dz < 2) return;
  const b00 = [minX, y0, minZ], b10 = [maxX, y0, minZ], b11 = [maxX, y0, maxZ], b01 = [minX, y0, maxZ];
  const inset = Math.min(dx, dz) * 0.32;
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

export function emitHedongSignatureAccent(building, profile, buckets, emitted) {
  const spec = profile && profile.hedongSpec;
  if (!spec || !spec.accent || !buckets || !emitted) return null;

  const { minX, maxX, minZ, maxZ } = getRingBBox(building.ring);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const baseY = emitted.baseY;
  const roofY = baseY + building.height;

  // 1) 阳光100薄荷绿竖向转角标志带 + 窄山墙中央深青竖窗槽（1:1 复刻 VR 阳光100住宅立面！）
  if (spec.accent === 'yg100_mint_corners') {
    const MINT = 0xb8d8a0;
    const SLOT_GLASS = 0x284756;
    const stripW = 2.0;
    for (const sx of [minX - 0.16, maxX - stripW + 0.16]) {
      for (const sz of [minZ - 0.16, maxZ - stripW + 0.16]) {
        pushSolidBox(buckets.primary, sx, sx + stripW, baseY + 5.5, roofY + 0.4, sz, sz + stripW, MINT);
      }
    }
    // 南北短山墙中央补充 2 道纤细深青竖窗槽，避免白山墙单调
    const dx = maxX - minX, dz = maxZ - minZ;
    if (dz > dx * 1.15 && dx >= 14) {
      for (const sgn of [-1, 1]) {
        const wx = cx + sgn * (dx * 0.20);
        pushSolidBox(buckets.secondary, wx - 1.3, wx + 1.3, baseY + 6.5, roofY - 1.5, maxZ - 0.1, maxZ + 0.22, SLOT_GLASS);
        pushSolidBox(buckets.secondary, wx - 1.3, wx + 1.3, baseY + 6.5, roofY - 1.5, minZ - 0.22, minZ + 0.1, SLOT_GLASS);
      }
    }
    return null;
  }

  // 2) 阳光100红蓝方格地标塔（纤细珊瑚红竖肋 + 细深蓝腰线网格 + 白色顶冠，保留幕墙玻璃通透感！）
  if (spec.accent === 'yg100_coral_grid_bands') {
    const CORAL = 0xd65e64;
    const NAVY = 0x2b4364;
    const WHITE = 0xf2f4f7;
    // 4 角珊瑚红纤细竖柱肋 + 南/西面精致细横格框（绝不整片挡窗）
    for (const sx of [minX - 0.22, maxX - 1.58]) {
      for (const sz of [minZ - 0.22, maxZ - 1.58]) {
        pushSolidBox(buckets.signage, sx, sx + 1.8, baseY + 10, roofY + 0.8, sz, sz + 1.8, CORAL);
      }
    }
    for (let fl = 0; fl < 10; fl++) {
      const fy = baseY + 16 + fl * 11.2;
      if (fy > roofY - 3) break;
      const col = fl % 2 === 0 ? CORAL : NAVY;
      pushSolidBox(buckets.signage, minX - 0.18, maxX + 0.18, fy, fy + 1.35, maxZ - 0.08, maxZ + 0.24, col);
      pushSolidBox(buckets.signage, minX - 0.24, minX + 0.08, fy, fy + 1.35, minZ - 0.18, maxZ + 0.18, col);
    }
    pushSolidBox(buckets.primary, minX - 0.3, maxX + 0.3, roofY - 1.2, roofY + 1.8, minZ - 0.3, maxZ + 0.3, WHITE);
    return roofY + 1.8;
  }

  // 3) 晨华路 × 文昌路 NE 蓝色圆筒角楼（对应 vr_zone_b_yangguang100_wenchang.png 右下！）
  if (spec.accent === 'chenhua_blue_rotunda') {
    const drumX = minX + 10.5;
    const drumZ = maxZ - 10.5;
    pushCylPrism(buckets.primary, drumX, drumZ, 10.8, 10.8, 10.8, 10.8, baseY, baseY + 16.5, 14, 0xd8dce0, 0x646a72);
    pushCylPrism(buckets.signage, drumX, drumZ, 11.2, 11.2, 11.2, 11.2, baseY + 8.5, baseY + 13.0, 14, 0x1d96cf, 0x1d96cf);
    pushAnnularRingPrism(buckets.primary, drumX, drumZ, 6.2, 6.2, 11.0, 11.0, baseY + 16.5, baseY + 19.2, 14, 0xeaecef);
    return baseY + 19.2;
  }

  // 4) 柳州市人大常委会（b#10278）：巨型 6 层双白色圆柱门廊 + 深蓝玻璃中庭 + 红色国徽！
  if (spec.accent === 'peoples_congress_twin_columns') {
    const WHITE = 0xf2f4f7;
    const BLUE_GLASS = 0x1e4c73;
    const RED_EMBLEM = 0xc8221e;
    const colZ = maxZ + 2.6;
    // 双巨型收分白色礼仪大圆柱（高 24m，极具庄严公建辨识度）
    pushCylPrism(buckets.primary, cx - 10.5, colZ, 2.2, 2.2, 1.75, 1.75, baseY, baseY + 25.0, 12, WHITE, WHITE);
    pushCylPrism(buckets.primary, cx + 10.5, colZ, 2.2, 2.2, 1.75, 1.75, baseY, baseY + 25.0, 12, WHITE, WHITE);
    // 门廊出挑白色大方冠与深蓝玻璃中庭
    pushSolidBox(buckets.primary, cx - 18.0, cx + 18.0, baseY + 24.5, baseY + 28.5, maxZ - 1.0, colZ + 2.8, WHITE);
    pushSolidBox(buckets.secondary, cx - 9.0, cx + 9.0, baseY + 2.0, baseY + 24.5, maxZ - 0.4, maxZ + 0.8, BLUE_GLASS);
    // 门额红金国徽块
    pushSolidBox(buckets.signage, cx - 1.8, cx + 1.8, baseY + 25.2, baseY + 28.0, colZ + 2.75, colZ + 3.05, RED_EMBLEM);
    // 宽大入口礼仪石阶
    pushSolidBox(buckets.primary, cx - 15.0, cx + 15.0, baseY - 0.4, baseY + 1.4, maxZ, colZ + 5.2, 0xdcd9d2);
    return roofY + 1.5;
  }

  // 5) 阳光丽景酒店（b#9713，隔东堤路正对双鱼汇）：白色柱廊圆亭 + 半球形肋骨白圆顶 + 塔刹！
  if (spec.accent === 'sunshine_hotel_cupola') {
    const CREAM = 0xf2ebdc;
    const WHITE = 0xf6f6f4;
    const DARK_WIN = 0x33495c;
    const y0 = roofY + 0.2;
    // 底层方形欧式基座挑台
    pushSolidBox(buckets.primary, cx - 13.5, cx + 13.5, y0, y0 + 3.6, cz - 13.5, cz + 13.5, CREAM);
    // 白色列柱圆亭鼓座（带暗窗环）
    pushCylPrism(buckets.secondary, cx, cz, 10.6, 10.6, 10.6, 10.6, y0 + 3.4, y0 + 9.2, 14, DARK_WIN, WHITE);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = cx + Math.cos(a) * 10.9;
      const pz = cz + Math.sin(a) * 10.9;
      pushCylPrism(buckets.primary, px, pz, 0.55, 0.55, 0.50, 0.50, y0 + 3.4, y0 + 9.2, 6, WHITE, WHITE);
    }
    pushCylPrism(buckets.primary, cx, cz, 11.6, 11.6, 11.4, 11.4, y0 + 9.0, y0 + 10.3, 16, WHITE, WHITE);
    // 3 阶收分半球形经典白色大圆顶（1:1 复刻 vr_zone_b_shuangyuhui_tanzhong.png 视觉核心！）
    pushCylPrism(buckets.primary, cx, cz, 10.6, 10.6, 8.8, 8.8, y0 + 10.3, y0 + 14.2, 16, WHITE, WHITE);
    pushCylPrism(buckets.primary, cx, cz, 8.8, 8.8, 5.4, 5.4, y0 + 14.2, y0 + 17.4, 16, WHITE, WHITE);
    pushCylPrism(buckets.primary, cx, cz, 5.4, 5.4, 1.4, 1.4, y0 + 17.4, y0 + 19.6, 14, WHITE, WHITE);
    pushCylPrism(buckets.primary, cx, cz, 1.2, 1.2, 0.25, 0.25, y0 + 19.6, y0 + 23.0, 8, WHITE, WHITE);
    return y0 + 19.6;
  }

  // 6) 柳州体育中心主体育场（b#9769）：鲜明钴蓝 `#1258c8` 悬挑椭圆环顶 + 4 座照明高塔 + 红色跑道内场！
  if (spec.accent === 'liuzhou_stadium_cobalt_ring') {
    const COBALT = 0x1258c8;
    const WHITE = 0xf1f4f8;
    const TRACK_RED = 0xb84638;
    const PITCH_GREEN = 0x3b8c42;
    const rx = (maxX - minX) * 0.5;
    const rz = (maxZ - minZ) * 0.5;
    // 钴蓝悬挑椭圆环状大屋盖（VR 北河东最耀眼标志！）
    pushAnnularRingPrism(buckets.signage, cx, cz, rx * 0.62, rz * 0.62, rx * 1.03, rz * 1.03, roofY + 0.4, roofY + 5.8, 20, COBALT);
    pushAnnularRingPrism(buckets.primary, cx, cz, rx * 0.96, rz * 0.96, rx * 1.05, rz * 1.05, roofY + 0.0, roofY + 1.6, 20, WHITE);
    // 中央红色跑道与绿茵场俯视层
    pushCylPrism(buckets.roof, cx, cz, rx * 0.58, rz * 0.58, rx * 0.58, rz * 0.58, baseY + 2.0, baseY + 2.6, 16, TRACK_RED, TRACK_RED);
    pushCylPrism(buckets.roof, cx, cz, rx * 0.40, rz * 0.40, rx * 0.40, rz * 0.40, baseY + 2.4, baseY + 3.0, 16, PITCH_GREEN, PITCH_GREEN);
    // 4 座白色高空照明灯塔
    for (const a of [0.65, Math.PI - 0.65, Math.PI + 0.65, Math.PI * 2 - 0.65]) {
      const mx = cx + Math.cos(a) * (rx * 0.88);
      const mz = cz + Math.sin(a) * (rz * 0.88);
      pushSolidBox(buckets.primary, mx - 1.2, mx + 1.2, roofY + 3.0, roofY + 24.0, mz - 1.2, mz + 1.2, WHITE);
      pushSolidBox(buckets.primary, mx - 4.2, mx + 4.2, roofY + 22.0, roofY + 25.5, mz - 1.8, mz + 1.8, 0xe8eff8);
    }
    return roofY + 5.8;
  }

  // 7) 各类实景四坡顶（深灰洋房顶 / 红褐顶 / 钴蓝顶 / 天蓝游泳馆顶 / 银灰体育馆折顶）
  if (
    spec.accent === 'pitched_roof_slate' ||
    spec.accent === 'pitched_roof_burgundy' ||
    spec.accent === 'pitched_roof_cobalt' ||
    spec.accent === 'pitched_roof_skyblue' ||
    spec.accent === 'pitched_roof_silver_arena'
  ) {
    const colorMap = {
      pitched_roof_slate: 0x48515b,
      pitched_roof_burgundy: 0x8f3e34,
      pitched_roof_cobalt: 0x2258a6,
      pitched_roof_skyblue: 0x3696dc,
      pitched_roof_silver_arena: 0x6f7985,
    };
    const hex = colorMap[spec.accent] || 0x60666e;
    const ridgeH = Math.min(6.5, Math.max(2.6, Math.min(maxX - minX, maxZ - minZ) * 0.11));
    pushSolidBox(buckets.roof, minX - 0.4, maxX + 0.4, roofY - 0.1, roofY + 0.45, minZ - 0.4, maxZ + 0.4, hex);
    pushHippedRoof(buckets.roof, minX - 0.3, maxX + 0.3, minZ - 0.3, maxZ + 0.3, roofY + 0.42, roofY + 0.42 + ridgeH, hex);
    return roofY + 0.42 + ridgeH;
  }

  return null;
}
