import * as THREE from 'three';

/**
 * 柳南老城烟火与大桥门户（Zone C: X ∈ [-3200, -350], Z ∈ [-1200, 2000]，严格避开江北城中老半岛与 Option A）
 * 全量 VR 实景天际线校准与标志性建筑精雕附加模块（LiunanBuildingOverrides.js）
 *
 * 严格对标「大美柳州 VR 全景」（`柳州火车站`、`飞鹅立交/延安大酒店`、`谷埠街`、`新时代商业港`、
 * `红光大桥`、`广雅大桥`）与 `geometry.json` 实测数据：
 * 1. 全量校准 Zone C 1,526 栋活跃 `height === 8` 兜底扁平楼，彻底消除虚假荧光绿平屋顶，
 *    还原柳南老城真实烟火肌理：6–8F 米黄/浅灰/旧红砖步梯房 + 标志性天蓝彩钢屋顶棚 (`#2e88d8`) +
 *    陶红/深褐坡顶 + 滨江西堤路/广雅桥西 8–14F 欧式深灰坡顶住宅 + 干道现代商住高层 + 铁路蓝灰大跨仓储；
 * 2. 与 `ProceduralBuildingsLayer` & `LiuzhouNightLightsLayer` 100% 共享标高；
 * 3. 零新增 Draw Calls（直接写入瓦片既有 vertex-color 桶）补齐柳南核心地标轮廓：
 *    - 延安大酒店 `b#2741`（原 h=8 -> 40m 12F 洁白横肋与深钴蓝幕墙酒店 + 蓝玻转角楼梯塔 + 红招牌顶冠）；
 *    - 柳铁中心医院 `b#2973`/`b#3116`（136m 现代白蓝曲线医疗塔 + 26m 白色住院裙楼太阳能阵 + 西侧红砖陶红坡顶老铁路楼）；
 *    - 铁路工人文化宫 `b#2750`/`b#2849`（原 h=8 -> 18.5m 奶白剧场公建 + 标志性天蓝拱形剧场屋顶）；
 *    - 站前东侧 `b#2661` 站前大厦（52m 奶白拱顶商住楼）+ `b#2660` 蓝顶商业裙房 + `b#2721/2761` 现代办公塔；
 *    - 飞鹅商城 `b#2835/2746`、新时代商业港周边 `b#8540/8529/8218` 及 18 栋商馆、银泰百货 `b#8149/8148`、
 *      鱼峰路东欧式红顶楼 `b#8170`、鱼峰山商业城 `b#8223`、新风建材市场 `b#3570/3569/3568` 天蓝彩钢大厅。
 */

export const ZONE_C_BOUNDS = Object.freeze({
  minX: -3200,
  maxX: -350,
  minZ: -1200,
  maxZ: 2000,
});

/**
 * 精准判定建筑是否处于 Zone C（柳南老城与西岸大桥门户），严格避开：
 * - Option A（X >= -950, Z <= -150）
 * - 江北城中老半岛（五星/青云/曙光/风情港/西来古寺：X >= -1680 且 Z <= 520，或 X >= -1280 且 Z <= 720）
 */
export function isInsideLiunanZoneC(cx, cz) {
  if (
    cx < ZONE_C_BOUNDS.minX ||
    cx > ZONE_C_BOUNDS.maxX ||
    cz < ZONE_C_BOUNDS.minZ ||
    cz > ZONE_C_BOUNDS.maxZ
  ) {
    return false;
  }
  if (cx >= -1680 && cz <= 520) return false;
  if (cx >= -1280 && cz <= 720) return false;
  return true;
}

// ---------------------------------------------------------------------------
// 1. 柳南老城与现代门户实景色板库
// ---------------------------------------------------------------------------

const LIUNAN_PALETTES = Object.freeze({
  // 延安大酒店（洁白横肋 + 深钴蓝玻璃幕墙）
  yananHotelBlueWhite: Object.freeze({
    id: 'ln_yanan_hotel',
    primaryHex: 0xf1f4f8,
    secondaryHex: 0xcbd5e2,
    baseHex: 0x3b495c,
    accentHex: 0x1e5394,
    roofHex: 0x626b75,
    roofGreenHex: 0x567a5a,
    glassHex: 0x1d4b82,
  }),
  // 柳铁中心医院洁白蓝玻现代医疗综合体
  liutieHospitalWhite: Object.freeze({
    id: 'ln_liutie_hospital',
    primaryHex: 0xf2f5f8,
    secondaryHex: 0xc9d5e2,
    baseHex: 0x4b5663,
    accentHex: 0x26658c,
    roofHex: 0x7a828c,
    roofGreenHex: 0x547c5a,
    glassHex: 0x245674,
  }),
  // 老铁路红砖 + 陶红坡顶历史公建/老楼
  railwayHeritageBrick: Object.freeze({
    id: 'ln_heritage_brick',
    primaryHex: 0xc8745c,
    secondaryHex: 0xa95b46,
    baseHex: 0x5c463d,
    accentHex: 0xd9bfa8,
    roofHex: 0xb94d34,
    roofGreenHex: 0x587a58,
    glassHex: 0x3f5466,
  }),
  // 铁路工人文化宫（奶白剧场 + 天蓝拱顶）
  culturePalaceSky: Object.freeze({
    id: 'ln_culture_palace',
    primaryHex: 0xf0eadc,
    secondaryHex: 0xd9cfbc,
    baseHex: 0x56544f,
    accentHex: 0x2e88d8,
    roofHex: 0x2e88d8,
    roofGreenHex: 0x547b59,
    glassHex: 0x36607d,
  }),
  // 银泰百货 / 站前大厦 暖米石材现代商业
  yintaiCreamCommercial: Object.freeze({
    id: 'ln_yintai_cream',
    primaryHex: 0xefe7d6,
    secondaryHex: 0xd7cab2,
    baseHex: 0x454a52,
    accentHex: 0xcba14a,
    roofHex: 0x6c6963,
    roofGreenHex: 0x567a5a,
    glassHex: 0x32475a,
  }),
  // 鱼峰路东欧式白蓝墙 + 陶橙坡顶
  yufengEuroTerracotta: Object.freeze({
    id: 'ln_yufeng_euro',
    primaryHex: 0xf2f3f5,
    secondaryHex: 0xaec2d6,
    baseHex: 0x555e69,
    accentHex: 0xc75a38,
    roofHex: 0xc75a38,
    roofGreenHex: 0x547a58,
    glassHex: 0x385873,
  }),
  // 新时代商业港周边洁白现代公寓与商贸办公
  xinshidaiCleanWhite: Object.freeze({
    id: 'ln_xinshidai_white',
    primaryHex: 0xf2f4f6,
    secondaryHex: 0xd6dce2,
    baseHex: 0x4d545e,
    accentHex: 0x6e859c,
    roofHex: 0x737980,
    roofGreenHex: 0x547a58,
    glassHex: 0x36556e,
  }),
  // 柳南标志性老城步梯房：米黄/浅灰 + 天蓝彩钢顶 (`#2e88d8`)
  oldtownSkyRoof: Object.freeze({
    id: 'ln_oldtown_skyroof',
    primaryHex: 0xe6dfd2,
    secondaryHex: 0xcac0ae,
    baseHex: 0x5e5850,
    accentHex: 0x2e88d8,
    roofHex: 0x2e88d8,
    roofGreenHex: 0x547a58,
    glassHex: 0x435d72,
  }),
  // 柳南老城烟火步梯房：暖灰/浅米 + 陶红/砖红坡顶
  oldtownWarmCream: Object.freeze({
    id: 'ln_oldtown_cream',
    primaryHex: 0xe8dec9,
    secondaryHex: 0xcfc1a6,
    baseHex: 0x5c534a,
    accentHex: 0xb6553c,
    roofHex: 0x9b4836,
    roofGreenHex: 0x557958,
    glassHex: 0x465e70,
  }),
  // 柳南老城砖灰水泥步梯房（冷浅灰墙 + 真实深灰混凝土平顶）
  oldtownConcreteGrey: Object.freeze({
    id: 'ln_oldtown_grey',
    primaryHex: 0xdcdad4,
    secondaryHex: 0xbdb9b0,
    baseHex: 0x585a5d,
    accentHex: 0x80848a,
    roofHex: 0x656a70,
    roofGreenHex: 0x547958,
    glassHex: 0x42596c,
  }),
  // 西堤路 / 广雅桥西 / 红光桥南 滨江欧式白灰深炭坡顶住区
  westbankEuroSlate: Object.freeze({
    id: 'ln_westbank_euro',
    primaryHex: 0xeeeff0,
    secondaryHex: 0xd0d4da,
    baseHex: 0x535a63,
    accentHex: 0x47515c,
    roofHex: 0x454f5a,
    roofGreenHex: 0x527858,
    glassHex: 0x3b5c75,
  }),
  // 干道现代商住/写字楼（飞鹅路、站前、鹅山路、河西路）
  liunanModernTower: Object.freeze({
    id: 'ln_modern_tower',
    primaryHex: 0xeceae3,
    secondaryHex: 0xc8c5bc,
    baseHex: 0x444b55,
    accentHex: 0x5b7692,
    roofHex: 0x6a7078,
    roofGreenHex: 0x547a58,
    glassHex: 0x2f5370,
  }),
  // 新风建材市场 / 铁路仓储天蓝彩钢大跨厂棚
  logisticsSkyBlueHall: Object.freeze({
    id: 'ln_logistics_skyhall',
    primaryHex: 0xe4e8ec,
    secondaryHex: 0xc2cbd4,
    baseHex: 0x58626e,
    accentHex: 0x2b84d2,
    roofHex: 0x2b84d2,
    roofGreenHex: 0x527858,
    glassHex: 0x3a5a74,
  }),
});

// ---------------------------------------------------------------------------
// 2. Zone C 实景逐栋精确覆写表（按 ID 或质心容差命中，建筑与夜景 100% 同步）
// ---------------------------------------------------------------------------

const LIUNAN_SIGNATURE_SPECS = Object.freeze([
  // === A. 延安大酒店及西侧高层群（飞鹅立交西，vr_zone_c_feie_interchange_yanan.png 实景坐标！）===
  {
    id: 2741, name: '延安大酒店', cx: -1929.5, cz: 935.6, r: 8.0,
    height: 40.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yananHotelBlueWhite, hasSignage: false, hasVerticalSigns: false,
    accent: 'yanan_hotel_crown',
  },
  {
    id: 2757, name: '延安大酒店南商业裙房', cx: -1969.4, cz: 987.4, r: 8.0,
    height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.liunanModernTower,
  },
  {
    id: 2819, name: '延安西侧现代高塔', cx: -1962.5, cz: 970.6, r: 8.0,
    height: 60.0, archetype: 'highrise_res', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false,
  },

  // === B. 柳铁中心医院（hospital_002）+ 西侧红砖老铁路楼群 ===
  {
    id: 2973, name: '柳铁中心医院主医疗塔', cx: -1823.5, cz: 540.1, r: 9.0,
    height: 136.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.liutieHospitalWhite, hasSignage: false, hasVerticalSigns: false,
    accent: 'liutie_hospital_crown',
  },
  {
    id: 2974, name: '柳铁中心医院门诊基座', cx: -1834.8, cz: 535.9, r: 9.0,
    height: 18.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.liutieHospitalWhite, hasSignage: false,
  },
  {
    id: 3116, name: '柳铁中心医院住院综合楼', cx: -1827.2, cz: 461.8, r: 10.0,
    height: 26.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.liutieHospitalWhite, hasSignage: false, hasVerticalSigns: false,
    accent: 'hospital_solar_roof',
  },
  {
    id: 2976, name: '柳铁老红砖楼西翼', cx: -1933.9, cz: 516.5, r: 8.0,
    height: 15.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.railwayHeritageBrick, hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 3077, name: '柳铁老红砖楼北翼', cx: -1923.4, cz: 470.4, r: 8.0,
    height: 14.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.railwayHeritageBrick, hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 3081, name: '柳铁老红砖楼中翼', cx: -1921.8, cz: 500.6, r: 8.0,
    height: 14.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.railwayHeritageBrick, hasSignage: false,
    accent: 'pitched_roof_terracotta',
  },

  // === C. 铁路工人文化宫（plaza_006, 奶白剧场 + 天蓝拱顶）===
  {
    id: 2750, name: '铁路工人文化宫主剧场', cx: -2084.4, cz: 767.1, r: 9.0,
    height: 18.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.culturePalaceSky, hasSignage: false,
    accent: 'barrel_roof_skyblue',
  },
  {
    id: 2849, name: '铁路工人文化宫东配楼', cx: -1992.0, cz: 700.9, r: 9.0,
    height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.culturePalaceSky, hasSignage: false,
    accent: 'pitched_roof_skyblue',
  },

  // === D. 柳州火车站东广场外缘站前地标群 ===
  {
    id: 2661, name: '站前大厦商住酒店', cx: -2573.0, cz: 685.9, r: 9.0,
    height: 52.0, archetype: 'highrise_res', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yintaiCreamCommercial, hasSignage: true,
    accent: 'station_hotel_arch_crown',
  },
  {
    id: 2660, name: '站前蓝顶临街商业楼', cx: -2628.0, cz: 688.0, r: 8.0,
    height: 15.5, archetype: 'qilou_arcade', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.oldtownSkyRoof,
    accent: 'pitched_roof_skyblue',
  },
  {
    id: 2761, name: '飞鹅西站前现代酒店', cx: -2546.8, cz: 827.5, r: 8.5,
    height: 44.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.liunanModernTower,
  },
  {
    id: 2721, name: '站北现代商务办公楼', cx: -2614.1, cz: 573.4, r: 8.5,
    height: 42.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.yananHotelBlueWhite, hasSignage: false,
  },
  {
    id: 2955, name: '鹅山站北超高层塔楼', cx: -2474.4, cz: 470.4, r: 9.0,
    height: 136.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.yananHotelBlueWhite, hasSignage: false,
  },

  // === E. 飞鹅商城 & 华丰商厦 ===
  {
    id: 2746, name: '飞鹅商城主塔楼', cx: -1545.8, cz: 1052.2, r: 9.0,
    height: 56.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.yananHotelBlueWhite,
  },
  {
    id: 2835, name: '飞鹅商城裙楼大厅', cx: -1471.7, cz: 1079.0, r: 9.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite,
  },
  {
    id: 8165, name: '华丰商厦高层', cx: -1412.0, cz: 917.8, r: 8.0,
    height: 40.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.liunanModernTower,
  },
  {
    id: 8267, name: '华丰商厦商业裙房', cx: -1422.5, cz: 945.6, r: 8.0,
    height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yintaiCreamCommercial,
  },

  // === F. 新时代商业港外围高层与 18 栋商馆（严避 @wanda-builder 的 b#8219 主大厅与北侧招牌视线！）===
  {
    id: 8217, name: '新时代商业港北入口低矮玻璃厅', cx: -1310.9, cz: 1061.9, r: 8.0,
    height: 10.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false,
  },
  { id: 8220, cx: -1354.8, cz: 1245.6, r: 8.0, height: 13.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false },
  { id: 8221, cx: -1352.1, cz: 1221.1, r: 8.0, height: 13.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false },
  { id: 8222, cx: -1344.7, cz: 1203.6, r: 8.0, height: 13.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false },
  {
    id: 8540, name: '新时代南侧洁白U形高层公寓', cx: -1389.4, cz: 1419.3, r: 10.0,
    height: 60.0, archetype: 'highrise_res', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite, hasSignage: false,
    accent: 'xinshidai_u_tower_balconies',
  },
  {
    id: 8529, name: '新时代商业港东办公楼', cx: -1224.1, cz: 1378.5, r: 9.0,
    height: 32.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite,
  },
  {
    id: 8218, name: '新时代商业港南侧配套楼', cx: -1360.8, cz: 1267.2, r: 9.0,
    height: 32.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite,
  },
  { id: 2886, cx: -1490.2, cz: 1207.4, r: 8.0, height: 17.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite },
  { id: 8538, cx: -1308.7, cz: 1362.3, r: 8.0, height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.yintaiCreamCommercial },
  { id: 8539, cx: -1459.4, cz: 1338.0, r: 8.0, height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.yintaiCreamCommercial },
  { id: 8292, cx: -1179.0, cz: 1265.3, r: 8.0, height: 17.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownSkyRoof, accent: 'pitched_roof_skyblue' },
  { id: 8537, cx: -1354.8, cz: 1516.3, r: 8.0, height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite },
  { id: 3676, cx: -1482.1, cz: 1505.6, r: 8.0, height: 15.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownConcreteGrey },
  { id: 8171, cx: -1168.5, cz: 1095.4, r: 8.0, height: 18.0, archetype: 'qilou_arcade', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownWarmCream },
  { id: 8172, cx: -1218.6, cz: 1238.2, r: 8.0, height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.xinshidaiCleanWhite },
  { id: 8273, cx: -1166.3, cz: 1299.9, r: 8.0, height: 15.0, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownConcreteGrey },
  { id: 8276, cx: -1167.6, cz: 1182.2, r: 8.0, height: 16.0, archetype: 'qilou_arcade', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownWarmCream },
  { id: 8508, cx: -1160.8, cz: 1541.5, r: 8.0, height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownConcreteGrey },
  { id: 8510, cx: -1190.4, cz: 1505.9, r: 8.0, height: 15.5, archetype: 'commercial_mall', roofStyle: 'penthouse', palette: LIUNAN_PALETTES.oldtownWarmCream },

  // === G. 柳江大桥南头：银泰百货 & 鱼峰路东欧式红顶 & 鱼峰山商业城 ===
  {
    id: 8148, name: '银泰百货超高层主塔', cx: -585.1, cz: 1030.6, r: 8.0,
    height: 132.0, archetype: 'modern_office', roofStyle: 'louver_crown',
    palette: LIUNAN_PALETTES.yintaiCreamCommercial, hasSignage: false,
  },
  {
    id: 8149, name: '银泰百货商业裙楼', cx: -587.2, cz: 1004.0, r: 3.0,
    height: 28.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yintaiCreamCommercial,
  },
  {
    id: 8170, name: '鱼峰路东欧式红顶建筑', cx: -503.9, cz: 970.9, r: 9.0,
    height: 21.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yufengEuroTerracotta,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 8151, name: '鱼峰路东欧式红顶配楼', cx: -459.4, cz: 940.6, r: 8.0,
    height: 20.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yufengEuroTerracotta,
    accent: 'pitched_roof_terracotta',
  },
  {
    id: 8223, name: '鱼峰山商业城', cx: -810.1, cz: 1313.9, r: 10.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.yintaiCreamCommercial,
  },

  // === H. 新风建材市场（mall_005, 长跨天蓝彩钢建材大厅）===
  {
    id: 3570, name: '新风建材市场东大厅', cx: -2142.5, cz: 1608.9, r: 12.0,
    height: 13.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.logisticsSkyBlueHall, hasSignage: true,
    accent: 'pitched_roof_skyblue',
  },
  {
    id: 3569, name: '新风建材市场南大厅', cx: -2232.7, cz: 1744.8, r: 12.0,
    height: 13.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.logisticsSkyBlueHall, hasSignage: true,
    accent: 'pitched_roof_skyblue',
  },
  {
    id: 3568, name: '新风建材市场西大厅', cx: -2225.0, cz: 1621.1, r: 10.0,
    height: 12.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.logisticsSkyBlueHall,
    accent: 'pitched_roof_skyblue',
  },
  {
    id: 2027, name: '河西林氏家居商业城', cx: -3135.7, cz: -1038.8, r: 12.0,
    height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: LIUNAN_PALETTES.xinshidaiCleanWhite,
  },
]);

const SPEC_BY_ID = new Map();
for (const s of LIUNAN_SIGNATURE_SPECS) {
  if (typeof s.id === 'number') SPEC_BY_ID.set(s.id, s);
}

function findLiunanSpec(idx, cx, cz) {
  if (typeof idx === 'number' && SPEC_BY_ID.has(idx)) {
    const byId = SPEC_BY_ID.get(idx);
    if (Math.hypot(cx - byId.cx, cz - byId.cz) <= Math.max(22, byId.r * 2.4)) {
      return byId;
    }
  }
  for (let i = 0; i < LIUNAN_SIGNATURE_SPECS.length; i++) {
    const s = LIUNAN_SIGNATURE_SPECS[i];
    if (Math.hypot(cx - s.cx, cz - s.cz) <= s.r) return s;
  }
  return null;
}

function hash2D(cx, cz, salt = 0) {
  const s = Math.sin(cx * 12.9898 + cz * 78.233 + salt * 37.719) * 43758.5453123;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------
// 3. 柳南子片区判定（滨江西岸欧式坡顶 / 干道现代商住 / 铁路仓储带 / 柳南老城烟火）
// ---------------------------------------------------------------------------

function isWestbankRiverfrontBelt(cx, cz) {
  // 西堤路、广雅大桥西岸、红光大桥南西岸江景排（X ∈ [-2280..-1620], Z ∈ [-1200..440]）
  if (cz >= -1200 && cz <= 440 && cx >= -2280 && cx <= -1620) return true;
  // 广雅路/河西路江口首排
  if (cz >= -1200 && cz <= -860 && cx >= -2620 && cx <= -1800) return true;
  return false;
}

function isRailwayLogisticsBelt(cx, cz) {
  // 柳州站西南股道周边（X < -2800, Z > 840）与城站路南建材物流带（Z > 1500, X < -1650）
  if (cx < -2800 && cz > 840) return true;
  if (cz > 1480 && cx < -1650) return true;
  // 柳州站北侧铁路调度带
  if (cx < -2650 && cz >= -180 && cz <= 360) return true;
  return false;
}

function isMajorLiunanArterialCorridor(cx, cz) {
  // 飞鹅路主轴（Z ∈ [720..1120]）、鹅山路（X ∈ [-2620..-2220], Z ∈ [-420..820]）、红光路（X ∈ [-1760..-1540]）
  if (cz >= 720 && cz <= 1120 && cx >= -2640 && cx <= -620) return true;
  if (cx >= -2640 && cx <= -2220 && cz >= -420 && cz <= 820) return true;
  if (cx >= -1780 && cx <= -1520 && cz >= 450 && cz <= 1520) return true;
  if (cz >= -1120 && cz <= -920 && cx >= -3180 && cx <= -2020) return true; // 河西路/广雅路
  return false;
}

// ---------------------------------------------------------------------------
// 4. 高度校准入口：resolveLiunanHeightOverride(raw, cx, cz, area, streetRank)
// ---------------------------------------------------------------------------

export function resolveLiunanHeightOverride(raw, cx, cz, area = 0, streetRank = 0) {
  if (!isInsideLiunanZoneC(cx, cz)) return null;

  const rawId = typeof raw === 'object' && raw !== null ? raw.id : undefined;
  const spec = findLiunanSpec(rawId, cx, cz);
  if (spec && Number.isFinite(spec.height)) {
    return spec.height;
  }

  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (rawH !== 8) return null; // 尊重实测真实层高，仅校准 h=8 兜底扁平建筑！
  if (!Number.isFinite(area) || area < 55) return null;

  const h0 = hash2D(cx, cz, 4.1);
  const h1 = hash2D(cx, cz, 9.7);
  const h2 = hash2D(cx, cz, 17.3);
  const wave =
    (Math.sin(cx * 0.0055 + cz * 0.0049) * 0.5 + 0.5) * 0.6 +
    (Math.cos(cx * 0.0038 - cz * 0.0061 + 0.8) * 0.5 + 0.5) * 0.4;

  // 1) 铁路与建材物流大跨带（1–3F, 10.5–15m 彩钢/灰顶厂棚与仓储）
  if (isRailwayLogisticsBelt(cx, cz)) {
    if (area >= 1200) return Math.round((11.0 + h0 * 3.5) * 2) * 0.5;
    if (area >= 320) return Math.round((12.0 + h0 * 7.5) * 2) * 0.5;
    return Math.round((10.5 + h1 * 5.5) * 2) * 0.5;
  }

  // 2) 西堤路 / 广雅桥西 / 红光桥南滨江欧式住区（8–14F, 26–44m）
  if (isWestbankRiverfrontBelt(cx, cz)) {
    if (area >= 1600) return Math.round((18.0 + h0 * 8.0) * 2) * 0.5;
    if (area >= 280) return Math.round((26.0 + (h0 * 0.6 + wave * 0.4) * 18.0) * 2) * 0.5;
    return Math.round((20.0 + h1 * 10.0) * 2) * 0.5;
  }

  // 3) 干道商业与现代插建高层带（飞鹅路、鹅山路、红光路、河西路）
  if (isMajorLiunanArterialCorridor(cx, cz)) {
    if (area >= 2200) {
      // 大跨底盘商业城/市场综合体（15–22m）
      return Math.round((15.5 + h0 * 6.5) * 2) * 0.5;
    }
    if (area >= 360 && (streetRank >= 1 || h2 > 0.56)) {
      // 干道 12–24F 现代商住塔楼（38–72m）
      if (h1 < 0.44) return Math.round((38.0 + (h0 * 0.6 + wave * 0.4) * 32.0) * 2) * 0.5;
      return Math.round((20.0 + h0 * 10.0) * 2) * 0.5;
    }
  }

  // 4) 柳南老城烟火腹地（谷埠外围、飞鹅周边、红光路、城站路、柳铁周边）：
  //    以真实 6–8F (19–26m) 步梯老楼为主，间插少数 10–16F 改建小高层与 13–17m 临街商铺
  if (area >= 1800) {
    return Math.round((13.5 + h0 * 6.5) * 2) * 0.5; // 大底盘农贸/商业/公建
  }
  if (area >= 340 && h2 > 0.78) {
    return Math.round((32.0 + (h0 * 0.6 + wave * 0.4) * 20.0) * 2) * 0.5; // 10–17F 点状新楼
  }
  if (area >= 180) {
    return Math.round((19.0 + (h0 * 0.72 + wave * 0.28) * 7.5) * 2) * 0.5; // 6–8F 经典柳南步梯楼！
  }
  return Math.round((13.5 + h1 * 8.5) * 2) * 0.5; // 4–7F 老城街坊小楼
}

// ---------------------------------------------------------------------------
// 5. 立面色板、屋顶风格与招牌画像覆写：applyLiunanProfileOverride
// ---------------------------------------------------------------------------

const REALISTIC_LIUNAN_FLAT_ROOFS = Object.freeze([
  0x5f646b, // 风化深混凝土灰
  0x6e7278, // 老城标准水泥灰
  0x7c766d, // 暖风化石灰顶
  0x2e88d8, // 柳南实景标志天蓝彩钢棚顶！
  0x4e5660, // 深炭防水卷材顶
]);

export function applyLiunanProfileOverride(profile, raw, idx, cx, cz, area, height) {
  if (!isInsideLiunanZoneC(cx, cz)) return profile;

  const spec = findLiunanSpec(idx, cx, cz);
  if (spec) {
    const out = {
      ...profile,
      archetype: spec.archetype || profile.archetype,
      roofStyle: spec.roofStyle || profile.roofStyle,
      palette: spec.palette ? { ...spec.palette } : { ...profile.palette },
      liunanSpec: spec,
    };
    if (typeof spec.hasSignage === 'boolean') out.hasSignage = spec.hasSignage;
    if (typeof spec.hasVerticalSigns === 'boolean') out.hasVerticalSigns = spec.hasVerticalSigns;
    return out;
  }

  const u = hash2D(cx, cz, 31.4);
  const v = hash2D(cx, cz, 67.9);
  const w = hash2D(cx, cz, 103.2);

  // 彻底清除虚假荧光绿 sky_garden 平顶
  let nextRoofStyle = profile.roofStyle;
  if (nextRoofStyle === 'sky_garden') {
    nextRoofStyle = height >= 46 ? 'louver_crown' : 'penthouse';
  }

  // 1) 西堤路 / 广雅桥西 / 红光桥南滨江欧式深灰坡顶住区
  if (isWestbankRiverfrontBelt(cx, cz) && height >= 16 && height <= 46 && u < 0.72) {
    return {
      ...profile,
      archetype: height >= 32 ? 'highrise_res' : 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...LIUNAN_PALETTES.westbankEuroSlate },
      hasSignage: height >= 36 ? false : profile.hasSignage,
      liunanSpec: { accent: 'pitched_roof_slate' },
    };
  }

  // 2) 铁路与建材物流大跨带（长跨天蓝彩钢顶 + 灰白厂棚）
  if (isRailwayLogisticsBelt(cx, cz) && height <= 18 && area >= 550) {
    const useSkyBlue = u < 0.58;
    return {
      ...profile,
      archetype: 'commercial_mall',
      roofStyle: 'penthouse',
      palette: useSkyBlue ? { ...LIUNAN_PALETTES.logisticsSkyBlueHall } : { ...LIUNAN_PALETTES.oldtownConcreteGrey },
      hasSignage: false,
      liunanSpec: useSkyBlue ? { accent: 'pitched_roof_skyblue' } : null,
    };
  }

  // 3) 干道与现代高层（>= 44m）：洁白/暖米现代商住塔楼，真实深灰平顶
  if (height >= 44) {
    const basePal = u < 0.46
      ? LIUNAN_PALETTES.xinshidaiCleanWhite
      : u < 0.80
        ? LIUNAN_PALETTES.liunanModernTower
        : LIUNAN_PALETTES.yintaiCreamCommercial;
    return {
      ...profile,
      roofStyle: nextRoofStyle,
      palette: { ...basePal, roofHex: u < 0.5 ? 0x626870 : 0x73767b, roofGreenHex: 0x547858 },
      hasSignage: height >= 54 ? false : profile.hasSignage,
    };
  }

  // 4) 柳南老城烟火步梯街区（10–44m）：
  //    真实实景配比（参考 vr_zone_c_feie_interchange_yanan.png & vr_zone_c_gubujie_mall.png）：
  //    - 28% 标志性天蓝彩钢屋顶棚 (`#2e88d8`) + 米灰老墙
  //    - 22% 暖陶红/红褐坡顶 + 旧红砖/暖米老楼
  //    - 50% 米黄/浅灰/旧红砖步梯房 + 真实风化灰屋顶
  const hasSurveyRoof = Boolean(raw && raw.roofTone);
  if (u < 0.28 && height <= 30 && area >= 140) {
    return {
      ...profile,
      archetype: height <= 24 ? 'qilou_arcade' : 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...LIUNAN_PALETTES.oldtownSkyRoof },
      liunanSpec: v < 0.62 ? { accent: 'oldtown_blue_shed' } : null,
    };
  }
  if (u < 0.50 && height <= 28 && area >= 150) {
    const isBrick = v < 0.45;
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: isBrick ? { ...LIUNAN_PALETTES.railwayHeritageBrick } : { ...LIUNAN_PALETTES.oldtownWarmCream },
      liunanSpec: w < 0.56 ? { accent: isBrick ? 'pitched_roof_terracotta' : 'pitched_roof_burgundy' } : null,
    };
  }

  // 其余老城常规楼：干净米黄/水泥灰/暖砖，严控真实风化灰屋顶
  const basePal = v < 0.42
    ? LIUNAN_PALETTES.oldtownWarmCream
    : v < 0.78
      ? LIUNAN_PALETTES.oldtownConcreteGrey
      : LIUNAN_PALETTES.railwayHeritageBrick;
  const rIdx = Math.min(REALISTIC_LIUNAN_FLAT_ROOFS.length - 1, Math.floor(w * REALISTIC_LIUNAN_FLAT_ROOFS.length));
  const nextPalette = {
    ...basePal,
    roofHex: hasSurveyRoof && profile.palette ? profile.palette.roofHex : REALISTIC_LIUNAN_FLAT_ROOFS[rIdx],
    roofGreenHex: 0x547858,
  };

  return {
    ...profile,
    roofStyle: nextRoofStyle,
    palette: nextPalette,
  };
}

// ---------------------------------------------------------------------------
// 6. 零新增 Draw Calls 柳南地标与老城天蓝彩钢棚精雕附加件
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

export function emitLiunanSignatureAccent(building, profile, buckets, emitted) {
  const spec = profile && profile.liunanSpec;
  if (!spec || !spec.accent || !buckets || !emitted) return null;

  const { minX, maxX, minZ, maxZ } = getRingBBox(building.ring);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dx = maxX - minX;
  const dz = maxZ - minZ;
  const baseY = emitted.baseY;
  const roofY = baseY + building.height;

  // 1) 延安大酒店（b#2741）：标志性深钴蓝圆角楼梯塔 + 沿真实斜向多边形贴合的白色女儿墙冠 + 红色酒店顶牌
  if (spec.accent === 'yanan_hotel_crown') {
    const WHITE = 0xf2f5f8;
    const COBALT_GLASS = 0x1a4882;
    const SIGN_RED = 0xc62426;
    const ring = building.ring;
    // 找东北角点放置圆角深蓝玻璃楼梯核（严格贴合旋转建筑东北角！）
    let nePt = ring[0];
    let bestScore = -Infinity;
    for (const pt of ring) {
      const sc = pt[0] - pt[1]; // max x - z = NE corner
      if (sc > bestScore) { bestScore = sc; nePt = pt; }
    }
    const coreX = nePt[0] + (cx - nePt[0]) * 0.14;
    const coreZ = nePt[1] + (cz - nePt[1]) * 0.14;
    pushCylPrism(buckets.secondary, coreX, coreZ, 4.6, 4.6, 4.6, 4.6, baseY + 3.5, roofY + 2.6, 12, COBALT_GLASS, WHITE);
    // 沿真实旋转 4 顶点环构建齐平白色顶冠女儿墙（绝不外溢！）
    const n = ring.length;
    const yC0 = roofY - 0.2;
    const yC1 = roofY + 2.1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushQuad(buckets.primary, [ring[i][0], yC0, ring[i][1]], [ring[j][0], yC0, ring[j][1]], [ring[j][0], yC1, ring[j][1]], [ring[i][0], yC1, ring[i][1]], WHITE);
      const ax = ring[i][0] - cx, az = ring[i][1] - cz;
      const bx = ring[j][0] - cx, bz = ring[j][1] - cz;
      if (az * bx - ax * bz >= 0) {
        pushTri(buckets.primary, cx, yC1, cz, ring[i][0], yC1, ring[i][1], ring[j][0], yC1, ring[j][1], WHITE);
      } else {
        pushTri(buckets.primary, cx, yC1, cz, ring[j][0], yC1, ring[j][1], ring[i][0], yC1, ring[i][1], WHITE);
      }
    }
    // 沿建筑长轴方向居中立红色酒店顶牌块（内缩居中，严守轮廓！）
    pushSolidBox(buckets.signage, cx - 10.5, cx + 10.5, yC1, yC1 + 2.6, cz - 2.2, cz + 2.2, SIGN_RED);
    pushSolidBox(buckets.primary, cx - 11.2, cx + 11.2, yC1, yC1 + 2.9, cz + 2.2, cz + 3.6, WHITE);
    return yC1 + 2.9;
  }

  // 2) 柳铁中心医院主医疗塔冠（白色弧顶翼冠 + 医疗蓝腰线）
  if (spec.accent === 'liutie_hospital_crown') {
    const WHITE = 0xf3f6f9;
    const MED_BLUE = 0x1c69a8;
    pushSolidBox(buckets.primary, minX + 1.5, maxX - 1.5, roofY - 0.4, roofY + 3.8, minZ + 1.5, maxZ - 1.5, WHITE);
    pushSolidBox(buckets.signage, minX + 2.5, maxX - 2.5, roofY + 0.8, roofY + 2.6, maxZ - 1.7, maxZ - 1.1, MED_BLUE);
    return roofY + 3.8;
  }

  // 3) 柳铁中心医院住院楼屋顶太阳能阵列（b#3116）
  if (spec.accent === 'hospital_solar_roof') {
    const SOLAR_BLUE = 0x2a4f78;
    const WHITE = 0xedf2f6;
    pushSolidBox(buckets.primary, minX + 2, maxX - 2, roofY - 0.1, roofY + 1.1, minZ + 2, maxZ - 2, WHITE);
    for (let r = 0; r < 4; r++) {
      const rz = minZ + 14 + r * ((dz - 28) / 3);
      pushSolidBox(buckets.secondary, minX + 12, maxX - 12, roofY + 1.1, roofY + 2.3, rz - 3.0, rz + 3.0, SOLAR_BLUE);
    }
    return roofY + 2.4;
  }

  // 4) 铁路工人文化宫天蓝拱形剧场屋顶（b#2750）
  if (spec.accent === 'barrel_roof_skyblue') {
    const SKY = 0x2e88d8;
    const TRIM = 0xedf2f6;
    const insetX = dx * 0.10;
    const insetZ = dz * 0.10;
    pushSolidBox(buckets.primary, minX + insetX, maxX - insetX, roofY - 0.1, roofY + 1.0, minZ + insetZ, maxZ - insetZ, TRIM);
    pushSolidBox(buckets.roof, minX + insetX + 1.0, maxX - insetX - 1.0, roofY + 1.0, roofY + 3.4, minZ + insetZ + 1.0, maxZ - insetZ - 1.0, SKY);
    pushSolidBox(buckets.roof, minX + insetX + 4.5, maxX - insetX - 4.5, roofY + 3.4, roofY + 5.2, minZ + insetZ + 3.5, maxZ - insetZ - 3.5, 0x3f9be6);
    return roofY + 5.2;
  }

  // 5) 站前大厦拱形奶白顶冠（b#2661 — 按真实多边形质心紧致居中，绝不超出斜向基底！）
  if (spec.accent === 'station_hotel_arch_crown') {
    const CREAM = 0xefe7d6;
    const GLASS = 0x2a4d6c;
    const span = Math.min(dx, dz) * 0.28;
    pushSolidBox(buckets.primary, cx - span, cx + span, roofY - 0.2, roofY + 3.2, cz - span * 0.85, cz + span * 0.85, CREAM);
    pushSolidBox(buckets.primary, cx - span * 0.72, cx + span * 0.72, roofY + 3.2, roofY + 6.2, cz - span * 0.62, cz + span * 0.62, CREAM);
    pushSolidBox(buckets.secondary, cx - span * 0.56, cx + span * 0.56, roofY + 3.5, roofY + 5.6, cz - span * 0.66, cz + span * 0.66, GLASS);
    return roofY + 6.2;
  }

  // 5b) 新时代南侧 60m U形高层公寓立面窗带（沿 b#8540 真实多边形外墙逐层补全深蓝窗带与白阳台栏板）
  if (spec.accent === 'xinshidai_u_tower_balconies') {
    const WIN_GLASS = 0x2d4860;
    const ring = building.ring;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 12) continue;
      // 外法线（CCW 环右侧法线）
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      // 判断是否朝外（离开质心）
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.32, onz = nz * flip * 0.32;
      const pad = 2.0 / len;
      const p0x = ax + ex * pad + onx, p0z = az + ez * pad + onz;
      const p1x = bx - ex * pad + onx, p1z = bz - ez * pad + onz;
      for (let fy = baseY + 7.5; fy < roofY - 2.5; fy += 3.6) {
        if (flip < 0) {
          pushQuad(buckets.secondary, [p0x, fy, p0z], [p1x, fy, p1z], [p1x, fy + 1.55, p1z], [p0x, fy + 1.55, p0z], WIN_GLASS);
        } else {
          pushQuad(buckets.secondary, [p1x, fy, p1z], [p0x, fy, p0z], [p0x, fy + 1.55, p0z], [p1x, fy + 1.55, p1z], WIN_GLASS);
        }
      }
    }
    return null;
  }

  // 6) 柳南老城招牌「天蓝彩钢屋顶棚」（严格判定 fillRatio，旋转/异形轮廓沿真实多边形内缩贴合，绝不外溢！）
  const fillRatio = (building.area || 0) / Math.max(1, dx * dz);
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
      // 沿真实斜向多边形内缩 0.78 形成精准贴合的蓝彩钢棚，零越界！
      const ring = building.ring;
      const n = ring.length;
      const inPts = ring.map(([rx, rz]) => [cx + (rx - cx) * 0.74, cz + (rz - cz) * 0.74]);
      const yTop = roofY + 1.85;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushQuad(
          buckets.primary,
          [inPts[i][0], roofY - 0.05, inPts[i][1]],
          [inPts[j][0], roofY - 0.05, inPts[j][1]],
          [inPts[j][0], yTop, inPts[j][1]],
          [inPts[i][0], yTop, inPts[i][1]],
          SHED_WALL
        );
        const ax = inPts[i][0] - cx, az = inPts[i][1] - cz;
        const bx = inPts[j][0] - cx, bz = inPts[j][1] - cz;
        // 保证屋顶三角面朝上 (+Y): (a x b)_y = az*bx - ax*bz > 0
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

  // 8) 各类实景四坡顶（严格按 fillRatio 分流：正交矩形用标准四坡顶，斜向/L形轮廓用真实多边形贴合坡顶，彻底杜绝蓝色/红色外溢角！）
  if (
    spec.accent === 'pitched_roof_skyblue' ||
    spec.accent === 'pitched_roof_terracotta' ||
    spec.accent === 'pitched_roof_burgundy' ||
    spec.accent === 'pitched_roof_slate'
  ) {
    const colorMap = {
      pitched_roof_skyblue: 0x2e88d8,
      pitched_roof_terracotta: 0xc45638,
      pitched_roof_burgundy: 0x8f3e34,
      pitched_roof_slate: 0x46505b,
    };
    const hex = colorMap[spec.accent] || 0x626870;
    if (fillRatio >= 0.78) {
      const ridgeH = Math.min(5.0, Math.max(2.0, Math.min(dx, dz) * 0.10));
      pushSolidBox(buckets.roof, minX - 0.2, maxX + 0.2, roofY - 0.1, roofY + 0.4, minZ - 0.2, maxZ + 0.2, hex);
      pushHippedRoof(buckets.roof, minX - 0.15, maxX + 0.15, minZ - 0.15, maxZ + 0.15, roofY + 0.38, roofY + 0.38 + ridgeH, hex);
      return roofY + 0.38 + ridgeH;
    }
    // 斜向矩形（4–6 顶点）沿真实多边形环构建精准无外溢四坡顶（大面积凹形厂棚只保留自身 roofHex 绝不强拉外框！）
    if (building.ring.length >= 3 && building.ring.length <= 6 && fillRatio >= 0.38) {
      const ring = building.ring;
      const n = ring.length;
      const ridgeH = Math.min(3.6, Math.max(1.6, Math.sqrt(building.area || 200) * 0.08));
      const yEave = roofY + 0.36;
      const yPeak = yEave + ridgeH;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushQuad(
          buckets.roof,
          [ring[i][0], roofY - 0.05, ring[i][1]],
          [ring[j][0], roofY - 0.05, ring[j][1]],
          [ring[j][0], yEave, ring[j][1]],
          [ring[i][0], yEave, ring[i][1]],
          hex
        );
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
