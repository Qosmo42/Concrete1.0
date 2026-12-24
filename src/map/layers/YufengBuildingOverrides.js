import * as THREE from 'three';

/**
 * 鱼峰南岸收官片区 + 全城残余兜底 100% 闭环建筑校准模块（YufengBuildingOverrides.js）
 *
 * 严格对标「大美柳州 VR 全景」（`鱼峰大润发/小桃源`、`南方花鸟市场/荣军路`、`窑埠-蟠龙山-盛天悦景台`、`柳石路/鱼峰天际线`）
 * 与 `geometry.json` 实测数据：
 * 1. 修复全城最后 3 处 OSM 虚高尖刺（均经实景核验）：
 *    - `b#8305`（`hospital_007` 广西第一荣军优抚医院，`645.6, 1601.4`，原始 144m）-> 真实 46.0m (14F) 洁白竖向百叶现代医疗楼；
 *    - `b#12162`（`1627.3, 1801.5`，191m² 原始 132m）-> 真实 22.0m (6-7F) 居民步梯楼；
 *    - `b#11415`（`858.9, 621.3`，175m² 原始 112m）-> 真实 20.0m (6F) 米白步梯楼；
 * 2. 全量校准 Zone E 鱼峰南岸 + 东北角（`Z < -3900`）+ 东缘（`X > 4180`）+ 城中半岛外缘缝隙的
 *    全部 1,702 栋残余 `height === 8`（`area >= 55m²`）兜底扁平楼，实现全图 7.4km × 6.0km 零未校准 `h=8` 建筑；
 * 3. 全城范围彻底清零虚假荧光绿 `sky_garden` 平屋顶，统一为符合实景的深灰/水泥/陶红/天蓝/深红真实屋面；
 * 4. 重点雕琢鱼峰实景地标锚点：
 *    - 盛天悦景台（`residential_008`，`1887, 197`）：80m 暖香槟米 + 深咖 Art-Deco 豪宅群与 16-20m 低密别墅会所；
 *    - 前进农贸综合市场（`mall_018` `b#12012`）：13.5m 大跨天蓝/灰白钢构农贸顶棚；
 *    - 屏山电脑市场（`mall_012`）、金泰商业广场（`mall_023`）、文化商业广场（`mall_015`）、北海里（`mall_021`）；
 *    - 广西科大第二附院（`hospital_003`）、柳州西江医院（`hospital_010`）、鱼峰区人民政府（`gov_005` `b#14246`）；
 *    - 东风柳汽（`residential_150`）工业红砖/蓝顶厂房遗存、驾鹤书院（`park_016` `b#7929/7754`）黛瓦古建院落；
 * 5. 零新增 Draw Calls（直接写入既有瓦片 vertex-color 桶，严格判定多边形凸性与填充率，零外溢角、零跨院桥接）。
 */

export const ZONE_E_BOUNDS = Object.freeze({
  minX: -520,
  maxX: 4300,
  minZ: -280,
  maxZ: 2100,
});

export function isInsideYufengZoneE(cx, cz) {
  if (cx >= 220 && cz >= -280) return true;
  if (cx >= -520 && cx < 220 && cz >= 480) return true;
  return false;
}

function isInsideZoneEOrResidual(cx, cz) {
  if (isInsideYufengZoneE(cx, cz)) return true;
  // 东北角 Z < -3900、东缘 X > 4180、河东-柳北河岸缝隙、城中半岛外缘缝隙
  if (cz < -3900) return true;
  if (cx > 4180) return true;
  if (cx > 560 && cx < 750 && cz < -1150) return true;
  if (cx >= -1680 && cx < 750 && cz >= -1150 && cz < 720) return true;
  if (cx < -950 && cz >= -1550 && cz < -1150) return true;
  return false;
}

// ---------------------------------------------------------------------------
// 1. 鱼峰片区实景色板库
// ---------------------------------------------------------------------------

const YUFENG_PALETTES = Object.freeze({
  // 盛天悦景台（暖香槟米 + 深咖 Art-Deco 豪宅群）
  shengtianArtDeco: Object.freeze({
    id: 'yf_shengtian_artdeco',
    primaryHex: 0xd8cab4,
    secondaryHex: 0x4a3d36,
    baseHex: 0x463b34,
    accentHex: 0xc4b092,
    roofHex: 0x4b423c,
    roofGreenHex: 0x547858,
    glassHex: 0x263a4b,
  }),
  // 盛天悦景台低密别墅与会所（香槟米白 + 深板岩坡顶）
  shengtianVilla: Object.freeze({
    id: 'yf_shengtian_villa',
    primaryHex: 0xe6dac6,
    secondaryHex: 0x625248,
    baseHex: 0x544840,
    accentHex: 0xcab698,
    roofHex: 0x3e4248,
    roofGreenHex: 0x547858,
    glassHex: 0x2f495e,
  }),
  // 鱼峰区人民政府（庄重米白对称现代政务公建）
  yufengGovCivic: Object.freeze({
    id: 'yf_gov_civic',
    primaryHex: 0xeceae4,
    secondaryHex: 0xc8c5be,
    baseHex: 0x525860,
    accentHex: 0xb6a88e,
    roofHex: 0x626870,
    roofGreenHex: 0x547858,
    glassHex: 0x294b68,
  }),
  // 荣军优抚医院 / 科大二附院 / 西江医院（洁白 + 临床蓝玻）
  yufengHospitalWhite: Object.freeze({
    id: 'yf_hospital_white',
    primaryHex: 0xf2f5f8,
    secondaryHex: 0xd2dde8,
    baseHex: 0x4d5966,
    accentHex: 0x2674b4,
    roofHex: 0x727c86,
    roofGreenHex: 0x547858,
    glassHex: 0x265c82,
  }),
  // 前进农贸综合市场（天蓝/浅灰大跨钢构农贸顶棚）
  qianjinMarketShed: Object.freeze({
    id: 'yf_qianjin_market',
    primaryHex: 0xdce2e8,
    secondaryHex: 0x9aa6b4,
    baseHex: 0x555c64,
    accentHex: 0x2b86d6,
    roofHex: 0x2c86d6,
    roofGreenHex: 0x547858,
    glassHex: 0x38546a,
  }),
  // 屏山电脑市场 / 金泰商业广场 / 文化商业广场（现代浅米灰商贸）
  yufengCommercial: Object.freeze({
    id: 'yf_commercial_mall',
    primaryHex: 0xeae4da,
    secondaryHex: 0xc4beb4,
    baseHex: 0x484d55,
    accentHex: 0x4c78a6,
    roofHex: 0x60666e,
    roofGreenHex: 0x547858,
    glassHex: 0x2c4f6c,
  }),
  // 东风柳汽工业遗存（红陶砖 + 工业蓝钢顶）
  dongfengIndustrial: Object.freeze({
    id: 'yf_dongfeng_industrial',
    primaryHex: 0xc46d54,
    secondaryHex: 0x9e5440,
    baseHex: 0x554742,
    accentHex: 0x3378b8,
    roofHex: 0x3578b8,
    roofGreenHex: 0x547858,
    glassHex: 0x3b5266,
  }),
  // 驾鹤书院（粉墙黛瓦传统书院亭阁）
  jiaheAcademy: Object.freeze({
    id: 'yf_jiahe_academy',
    primaryHex: 0xf0ece2,
    secondaryHex: 0x7c4632,
    baseHex: 0x5c5750,
    accentHex: 0x8e3e2c,
    roofHex: 0x343a42,
    roofGreenHex: 0x547858,
    glassHex: 0x344450,
  }),
  // 鱼峰东现代新城高层（冷白/暖米双色高层 + 深炭玻璃）
  yufengModernWhite: Object.freeze({
    id: 'yf_modern_white',
    primaryHex: 0xedf0f2,
    secondaryHex: 0xcbd2d8,
    baseHex: 0x434a54,
    accentHex: 0x6f7f90,
    roofHex: 0x626870,
    roofGreenHex: 0x547858,
    glassHex: 0x27455e,
  }),
  yufengModernBeige: Object.freeze({
    id: 'yf_modern_beige',
    primaryHex: 0xebe3d4,
    secondaryHex: 0xcbc0ae,
    baseHex: 0x484746,
    accentHex: 0x867a6b,
    roofHex: 0x666a70,
    roofGreenHex: 0x547858,
    glassHex: 0x2b4860,
  }),
  // 老鱼峰喀斯特衬托老街区：米白/淡粉老步梯 + 陶红坡顶
  oldYufengTerracotta: Object.freeze({
    id: 'yf_old_terracotta',
    primaryHex: 0xeadcd2,
    secondaryHex: 0xd0bfb2,
    baseHex: 0x5b524c,
    accentHex: 0xc2583a,
    roofHex: 0xbf5436,
    roofGreenHex: 0x547858,
    glassHex: 0x3e5668,
  }),
  // 老鱼峰：旧红砖步梯房 + 深红褐/陶红顶
  oldYufengRedBrick: Object.freeze({
    id: 'yf_old_redbrick',
    primaryHex: 0xc87a62,
    secondaryHex: 0xa9624c,
    baseHex: 0x5c4940,
    accentHex: 0xd8bfa8,
    roofHex: 0x9c3d32,
    roofGreenHex: 0x547858,
    glassHex: 0x3e5262,
  }),
  // 老鱼峰：米白老房 + 天蓝彩钢棚顶（屏山大道/荣军路/柳石路实景高频！）
  oldYufengSkyShed: Object.freeze({
    id: 'yf_old_skyshed',
    primaryHex: 0xe6e2da,
    secondaryHex: 0xc8c2b8,
    baseHex: 0x585854,
    accentHex: 0x2c88d8,
    roofHex: 0x2c88d8,
    roofGreenHex: 0x547858,
    glassHex: 0x405a6e,
  }),
  // 老鱼峰：米白/浅粉老房 + 深绯红彩钢棚顶
  oldYufengCrimsonShed: Object.freeze({
    id: 'yf_old_crimsonshed',
    primaryHex: 0xeae0d8,
    secondaryHex: 0xc9beb4,
    baseHex: 0x5a5450,
    accentHex: 0xb23234,
    roofHex: 0xb23234,
    roofGreenHex: 0x547858,
    glassHex: 0x40586a,
  }),
  // 老鱼峰 / 城中半岛外缘：浅灰/暖白水泥平顶
  oldYufengConcrete: Object.freeze({
    id: 'yf_old_concrete',
    primaryHex: 0xe2dfd8,
    secondaryHex: 0xc4c0b8,
    baseHex: 0x56595e,
    accentHex: 0x80868e,
    roofHex: 0x646970,
    roofGreenHex: 0x547858,
    glassHex: 0x3f576a,
  }),
  // 现代校园/文教公建（尚美楼 / 窑埠街小学 / 东环幼儿园）
  yufengSchoolWarm: Object.freeze({
    id: 'yf_school_warm',
    primaryHex: 0xefe5d6,
    secondaryHex: 0xc87458,
    baseHex: 0x56524e,
    accentHex: 0xb8523a,
    roofHex: 0xb24e38,
    roofGreenHex: 0x547858,
    glassHex: 0x385870,
  }),
});

// ---------------------------------------------------------------------------
// 2. 鱼峰全图最高优先级显式覆写表（3 处虚高尖刺 + 鱼峰区政府 `gov_005`）
//    此表在 Hedong 通用覆写之前执行，确保跨界 `b#14246` 与 3 处尖刺 100% 精准落地！
// ---------------------------------------------------------------------------

const YUFENG_EXPLICIT_PRIORITY_SPECS = Object.freeze([
  // 1) 虚高尖刺 #1：hospital_007 广西第一荣军优抚医院（raw 144m -> 46.0m 14F 洁白竖向百叶现代医疗楼）
  {
    id: 8305, name: '广西第一荣军优抚医院主楼', cx: 645.6, cz: 1601.4, r: 9.0,
    height: 46.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengHospitalWhite, hasSignage: false, hasVerticalSigns: false,
    accent: 'yufeng_hospital_fins',
  },
  // 2) 虚高尖刺 #2：前进片区 191m² 居民楼（raw 132m -> 22.0m 6-7F 步梯楼）
  {
    id: 12162, name: '前进路居民步梯楼', cx: 1627.3, cz: 1801.5, r: 7.0,
    height: 22.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.oldYufengConcrete, hasSignage: false, hasVerticalSigns: false,
  },
  // 3) 虚高尖刺 #3：文庙南侧 175m² 老住宅（raw 112m -> 20.0m 6F 米白步梯楼）
  {
    id: 11415, name: '文庙片区步梯楼', cx: 858.9, cz: 621.3, r: 7.0,
    height: 20.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.oldYufengConcrete, hasSignage: false, hasVerticalSigns: false,
  },
  // 4) gov_005 柳州市鱼峰区人民政府（位于静兰/河东交界 cz=-567.8，需优先于 Hedong 通用高度！）
  {
    id: 14246, name: '柳州市鱼峰区人民政府主楼', cx: 3649.3, cz: -567.8, r: 10.0,
    height: 26.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengGovCivic, hasSignage: false, hasVerticalSigns: false,
    accent: 'civic_cornice_trim',
  },
  {
    id: 14273, name: '鱼峰区人民政府西翼楼', cx: 3623.2, cz: -598.3, r: 9.0,
    height: 18.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengGovCivic, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 15746, name: '鱼峰区人民政府附属礼堂', cx: 3661.5, cz: -562.0, r: 8.0,
    height: 12.0, archetype: 'modern_office', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengGovCivic, hasSignage: false, hasVerticalSigns: false,
  },
]);

// ---------------------------------------------------------------------------
// 3. Zone E 标志性地标与大尺度单体精确覆写表
// ---------------------------------------------------------------------------

const YUFENG_SIGNATURE_SPECS = Object.freeze([
  // === A. mall_018 前进农贸综合市场（18,971m² 超大跨天蓝/浅灰农贸市场棚）===
  {
    id: 12012, name: '前进农贸综合市场', cx: 1627.7, cz: 1638.1, r: 14.0,
    height: 13.5, archetype: 'commercial_mall', roofStyle: 'flat_parapet',
    palette: YUFENG_PALETTES.qianjinMarketShed, hasSignage: true, hasVerticalSigns: false,
    accent: 'market_shed_accent',
  },

  // === B. 盛天悦景台低密大跨会所与别墅群（校准 h=8，与周围 80m 香槟深咖塔楼呼应）===
  {
    id: 11535, name: '盛天悦景台东侧商业会所', cx: 2062.2, cz: 416.2, r: 12.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.shengtianVilla, hasSignage: false, hasVerticalSigns: false,
    accent: 'pitched_roof_espresso',
  },
  {
    id: 11532, name: '盛天悦景台低密院墅会所', cx: 2042.2, cz: 354.5, r: 10.0,
    height: 16.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.shengtianVilla, hasSignage: false, hasVerticalSigns: false,
    accent: 'pitched_roof_espresso',
  },
  {
    id: 10947, name: '盛天悦景台北苑洋房', cx: 2137.0, cz: 40.7, r: 8.0,
    height: 18.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.shengtianVilla, hasSignage: false, hasVerticalSigns: false,
    accent: 'pitched_roof_espresso',
  },

  // === C. park_016 驾鹤书院（紧邻小桃源/大润发西侧绿荫中的粉墙黛瓦书院）===
  {
    id: 7929, name: '驾鹤书院主讲堂', cx: 393.5, cz: 966.2, r: 8.0,
    height: 11.5, archetype: 'courtyard_midrise', roofStyle: 'flat_parapet',
    palette: YUFENG_PALETTES.jiaheAcademy, hasSignage: false, hasVerticalSigns: false,
    accent: 'chinese_academy_roof',
  },
  {
    id: 7754, name: '驾鹤书院南亭阁', cx: 401.7, cz: 989.1, r: 7.0,
    height: 9.8, archetype: 'courtyard_midrise', roofStyle: 'flat_parapet',
    palette: YUFENG_PALETTES.jiaheAcademy, hasSignage: false, hasVerticalSigns: false,
    accent: 'chinese_academy_roof',
  },

  // === D. mall_012 柳州市屏山电脑市场（16-22m 浅米灰数码商贸楼）===
  {
    id: 11050, name: '屏山电脑市场北主楼', cx: 938.9, cz: 910.6, r: 9.0,
    height: 22.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true, hasVerticalSigns: false,
  },
  {
    id: 11015, name: '屏山电脑市场南主楼', cx: 908.9, cz: 1047.8, r: 9.0,
    height: 20.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true, hasVerticalSigns: false,
  },
  {
    id: 11185, name: '屏山电脑市场东配楼', cx: 1009.9, cz: 1055.3, r: 8.0,
    height: 17.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },
  {
    id: 11187, name: '屏山电脑市场中楼西', cx: 919.7, cz: 1004.0, r: 8.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },
  {
    id: 11188, name: '屏山电脑市场中楼南', cx: 921.3, cz: 1022.5, r: 8.0,
    height: 18.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },
  {
    id: 11332, name: '屏山电脑市场北廊楼', cx: 917.1, cz: 933.4, r: 8.0,
    height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },
  {
    id: 11333, name: '屏山电脑市场东廊楼', cx: 1019.1, cz: 1005.3, r: 8.0,
    height: 16.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },

  // === E. mall_023 金泰商业广场 ===
  {
    id: 11759, name: '金泰商业广场西座', cx: 2915.4, cz: 921.9, r: 10.0,
    height: 23.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true, hasVerticalSigns: false,
  },
  {
    id: 11758, name: '金泰商业广场东座', cx: 2956.8, cz: 909.2, r: 10.0,
    height: 21.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true, hasVerticalSigns: false,
  },

  // === F. 重要大尺度校园、工厂与文商公建（防止超大底面积变成违和巨块）===
  {
    id: 14247, name: '广西中烟柳州卷烟厂联合厂房', cx: 4118.3, cz: -84.6, r: 12.0,
    height: 16.0, archetype: 'commercial_mall', roofStyle: 'flat_parapet',
    palette: YUFENG_PALETTES.yufengModernWhite, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 10488, name: '窑埠南门户商业裙房', cx: 1172.5, cz: -172.0, r: 12.0,
    height: 18.0, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 10555, name: '柳州市窑埠街小学教学楼', cx: 1424.1, cz: -214.7, r: 10.0,
    height: 16.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengSchoolWarm, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 11524, name: '鱼峰区东环路幼儿园', cx: 2673.6, cz: 106.9, r: 10.0,
    height: 12.5, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengSchoolWarm, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 9404, name: '河东东北角尚美楼', cx: 1394.1, cz: -3947.3, r: 12.0,
    height: 18.0, archetype: 'courtyard_midrise', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengSchoolWarm, hasSignage: false, hasVerticalSigns: false,
  },
  {
    id: 12390, name: '柳州文化商业广场东楼', cx: 1901.2, cz: 1318.8, r: 8.0,
    height: 16.5, archetype: 'commercial_mall', roofStyle: 'penthouse',
    palette: YUFENG_PALETTES.yufengCommercial, hasSignage: true,
  },
]);

function matchSpecList(list, cx, cz) {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const dx = cx - s.cx;
    const dz = cz - s.cz;
    if (dx * dx + dz * dz <= s.r * s.r) return s;
  }
  return null;
}

function hashCoord(x, z, salt = 1.0) {
  const s = Math.sin(x * 0.01793 + z * 0.02517 + salt * 11.37) * 43758.5453123;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------
// 4. 鱼峰细分实景分区判定
// ---------------------------------------------------------------------------

// 盛天悦景台高端住区（residential_008，1600..2220, -60..440）
function isShengtianYuejingtai(cx, cz) {
  return cx >= 1590 && cx <= 2210 && cz >= -60 && cz <= 440;
}

// 广西科大第二附院（hospital_003，1550..1820, 665..945）
function isHospital003(cx, cz) {
  return cx >= 1550 && cx <= 1820 && cz >= 665 && cz <= 945;
}

// 柳州西江医院（hospital_010，2730..2825, 860..940）
function isHospital010(cx, cz) {
  return cx >= 2730 && cx <= 2825 && cz >= 860 && cz <= 940;
}

// 东风柳汽工业遗存片区（residential_150，1075..1315, 1155..1265）
function isDongfengLiuzhou(cx, cz) {
  return cx >= 1075 && cx <= 1315 && cz >= 1155 && cz <= 1265;
}

// 鱼峰东现代新城扩张带（屏山大道东 / 东环南 / 燎原路 / 西江路 / 静兰路南）
function isModernYufengEast(cx, cz) {
  return cx >= 1650 && cz >= -280 && !isHospital003(cx, cz) && !isHospital010(cx, cz);
}

// 老鱼峰喀斯特衬托老城区（驾鹤路 / 屏山大道西中 / 荣军路 / 柳石路北 / 文庙周边）
function isOldYufengCore(cx, cz) {
  return isInsideYufengZoneE(cx, cz) && !isModernYufengEast(cx, cz) && !isShengtianYuejingtai(cx, cz);
}

// ---------------------------------------------------------------------------
// 5. 高度覆写 API（与 ProceduralBuildingsLayer / LiuzhouNightLightsLayer 100% 同源）
// ---------------------------------------------------------------------------

/**
 * 最高优先级显式高度覆写（3 处虚高尖刺 + gov_005 鱼峰区政府）。
 * 必须在 Hedong 通用高度解析之前调用！
 */
export function resolveYufengExplicitHeightOverride(raw, cx, cz) {
  const spec = matchSpecList(YUFENG_EXPLICIT_PRIORITY_SPECS, cx, cz);
  if (spec && Number.isFinite(spec.height)) return spec.height;
  return null;
}

/**
 * Zone E 鱼峰南岸 + 全城所有剩余未覆盖 `h=8`（area >= 55m²）兜底高度解析。
 * 运行于 CoreAxis / Hedong / Liunan / Liubei 之后，保证全图 0 栋活跃 h=8 漏网！
 */
export function resolveYufengHeightOverride(raw, cx, cz, area = 0, streetRank = 0) {
  const rawH = typeof raw === 'number' ? raw : Number(raw && raw.height);
  if (!Number.isFinite(rawH)) return null;

  const prio = matchSpecList(YUFENG_EXPLICIT_PRIORITY_SPECS, cx, cz);
  if (prio && Number.isFinite(prio.height)) return prio.height;

  const sig = matchSpecList(YUFENG_SIGNATURE_SPECS, cx, cz);
  if (sig && Number.isFinite(sig.height)) return sig.height;

  // 仅校准 `height === 8`（area >= 55m²），真实非 8m OSM 高度全部保留
  if (rawH !== 8 || area < 55.0) return null;

  const u = hashCoord(cx, cz, 1.3);
  const v = hashCoord(cx, cz, 3.7);
  const w = hashCoord(cx, cz, 7.1);
  const wave = Math.sin(cx * 0.0068 + cz * 0.0054) * 0.5 + 0.5;
  const sBoost = Math.min(1, streetRank * 0.45) * 0.14;

  // 1) 盛天悦景台内残余 h=8 低密别墅/洋房（保留既有 80m 塔楼不动）
  if (isShengtianYuejingtai(cx, cz)) {
    if (area >= 1200) return Number((16.5 + u * 3.5).toFixed(1));
    return Number((15.5 + u * 4.5).toFixed(1)); // 15.5–20.0m 别墅/洋房
  }

  // 2) 医院片区（广西科大二附院 hospital_003 / 西江医院 hospital_010）
  if (isHospital003(cx, cz) || isHospital010(cx, cz)) {
    if (area >= 1000) return Number((26.0 + u * 6.0).toFixed(1)); // 26–32m 住院主楼
    if (area >= 400) return Number((20.0 + u * 6.5).toFixed(1));  // 20–26.5m 临床楼
    return Number((14.5 + u * 5.5).toFixed(1));                   // 14.5–20m 医技配楼
  }

  // 3) 东风柳汽工业遗存（12–16m 厂房 + 18–24m 职工宿舍）
  if (isDongfengLiuzhou(cx, cz)) {
    if (area >= 600) return Number((12.5 + u * 3.5).toFixed(1));
    return Number((18.5 + u * 5.5).toFixed(1));
  }

  // 4) 鱼峰东现代新城扩张带（屏山大道东 / 东环南 / 燎原路 / 西江路 / 静兰路南）
  if (isModernYufengEast(cx, cz)) {
    if (area >= 1800) {
      // 大底面积商贸裙房 / 市场 / 学校：15–24m，避免超大方块拔高
      return Number((15.5 + u * 8.5).toFixed(1));
    }
    if (area >= 240 && area <= 1300) {
      // 现代高层小区与中高层混排：60% 20–32F（62–96m），40% 10–18F（32–56m）
      if (v < 0.58) {
        const t = Math.min(1, u * 0.60 + wave * 0.28 + sBoost);
        return Number((62.0 + t * 34.0).toFixed(1)); // 62–96m (20–32F)
      }
      return Number((32.0 + (u * 0.65 + wave * 0.35) * 24.0).toFixed(1)); // 32–56m
    }
    if (area > 1300) {
      return Number((22.0 + u * 16.0).toFixed(1)); // 22–38m 商业综合体/裙房
    }
    return Number((16.5 + u * 9.5).toFixed(1)); // 小体量配楼 16.5–26m
  }

  // 5) 老鱼峰喀斯特衬托老城区（驾鹤路 / 屏山大道西中 / 荣军路 / 柳石路北 / 文庙周边）
  if (isOldYufengCore(cx, cz)) {
    if (area >= 1800) {
      return Number((15.5 + u * 7.5).toFixed(1)); // 15.5–23m 农贸/商场/学校
    }
    if (area >= 900) {
      // 临干道现代商住楼或宽体商业裙房
      return Number((w < 0.45 ? 18.0 + u * 7.5 : 26.0 + u * 15.0).toFixed(1));
    }
    if (area >= 240) {
      // 鱼峰老城 6–8F（19–26m）为主体，干道节点穿插 9–14F（28–42m）商住楼
      const nearArterial = streetRank >= 2 || (Math.abs(cz - 1015) < 110) || (Math.abs(cx - 1030) < 90);
      if (nearArterial && v < 0.26) {
        return Number((28.0 + (u * 0.65 + wave * 0.35) * 14.0).toFixed(1)); // 28–42m
      }
      return Number((19.0 + (u * 0.68 + wave * 0.32) * 7.5).toFixed(1)); // 19.0–26.5m (6–8F)
    }
    return Number((14.0 + u * 7.0).toFixed(1)); // 14–21m (4–6F) 小进深老楼
  }

  // 6) 东北角（Z < -3900）与最东缘（X > 4180）：河东高新外延现代组团
  if (cz < -3900 || cx > 4180) {
    if (area >= 1800) return Number((16.0 + u * 6.5).toFixed(1));
    if (area >= 260 && area <= 1300 && v < 0.52) {
      return Number((48.0 + (u * 0.65 + wave * 0.35) * 30.0).toFixed(1)); // 48–78m
    }
    return Number((20.0 + u * 12.0).toFixed(1)); // 20–32m
  }

  // 7) 城中半岛外缘缝隙与其余残余区域（绝对兜底：保证全图 0 栋活跃 h=8 漏网！）
  if (area >= 1800) {
    return Number((16.0 + u * 7.5).toFixed(1));
  }
  if (area >= 280) {
    if (streetRank >= 2 && v < 0.28) {
      return Number((30.0 + (u * 0.65 + wave * 0.35) * 18.0).toFixed(1)); // 30–48m 干道楼
    }
    return Number((19.5 + (u * 0.68 + wave * 0.32) * 10.5).toFixed(1)); // 19.5–30m (6–9F)
  }
  return Number((14.5 + u * 7.5).toFixed(1)); // 14.5–22m
}

// ---------------------------------------------------------------------------
// 6. 建筑视觉档案覆写（含全城 100% 清除虚假荧光绿 sky_garden！）
// ---------------------------------------------------------------------------

const REALISTIC_YUFENG_ROOFS = Object.freeze([
  0x636870, // 经典风化水泥灰
  0x575d65, // 深冷灰屋面
  0x74787e, // 浅水泥屋面
  0xb95236, // 陶红屋面
  0x2c88d8, // 天蓝彩钢屋面
  0x9e3b34, // 深绯红彩钢屋面
]);

function stripSkyGardenGlobally(profile, cx, cz, height) {
  if (!profile) return profile;
  const needsRoofFix = profile.roofStyle === 'sky_garden';
  const pal = profile.palette;
  if (!needsRoofFix) return profile;
  const u = hashCoord(cx, cz, 9.3);
  const safeStyle = height >= 42 ? 'louver_crown' : 'penthouse';
  const safeRoofHex = pal && pal.roofHex ? pal.roofHex : (u < 0.5 ? 0x626870 : 0x70757c);
  return {
    ...profile,
    roofStyle: safeStyle,
    palette: pal ? { ...pal, roofHex: safeRoofHex, roofGreenHex: 0x547858 } : pal,
  };
}

export function applyYufengProfileOverride(profile, raw, idx, cx, cz, area, height) {
  if (!profile) return profile;

  // 最高优先级显式覆写（3 处尖刺 + gov_005 鱼峰区政府）
  const prio = matchSpecList(YUFENG_EXPLICIT_PRIORITY_SPECS, cx, cz);
  if (prio) {
    return {
      ...profile,
      archetype: prio.archetype || profile.archetype,
      roofStyle: prio.roofStyle || 'penthouse',
      palette: prio.palette ? { ...prio.palette } : profile.palette,
      hasSignage: prio.hasSignage !== undefined ? prio.hasSignage : profile.hasSignage,
      hasVerticalSigns: prio.hasVerticalSigns !== undefined ? prio.hasVerticalSigns : false,
      yufengSpec: prio,
    };
  }

  // 标志性单栋覆写
  const sig = matchSpecList(YUFENG_SIGNATURE_SPECS, cx, cz);
  if (sig) {
    return {
      ...profile,
      archetype: sig.archetype || profile.archetype,
      roofStyle: sig.roofStyle || 'penthouse',
      palette: sig.palette ? { ...sig.palette } : profile.palette,
      hasSignage: sig.hasSignage !== undefined ? sig.hasSignage : profile.hasSignage,
      hasVerticalSigns: sig.hasVerticalSigns !== undefined ? sig.hasVerticalSigns : false,
      yufengSpec: sig,
    };
  }

  // 古镇南口沿坡屋面的浅色退台。保留单栋调查色、地标、底座、层高和可走边界。
  if (cx >= 1012 && cx <= 1340 && cz >= -280 && cz <= -83 && height < 42 &&
      !raw.roofTone && !profile.coreAxisSpec && !profile.hedongSpec) {
    const tone = hashCoord(cx, cz, 2.1);
    const pale = tone > .53;
    return {
      ...stripSkyGardenGlobally(profile, cx, cz, height),
      palette: {
        ...profile.palette,
        primaryHex: pale ? 0xede4d8 : 0xd7cbbb,
        secondaryHex: pale ? 0xb8a08d : 0xa7998b,
        baseHex: 0x634743, glassHex: 0x3d5158,
        roofHex: tone > .72 ? 0x827670 : tone > .34 ? 0x675e58 : 0x968e85,
      },
    };
  }

  // 非 Zone E 与非残余缝隙：仅执行全城 sky_garden 清零（100% 保护 Zones A/B/C/D 视觉成果）
  if (!isInsideZoneEOrResidual(cx, cz)) {
    return stripSkyGardenGlobally(profile, cx, cz, height);
  }

  // 若已有 Zone A/B/C/D 专属 spec（例如城中半岛核心或河东既有精雕），仅清零 sky_garden
  if (profile.coreAxisSpec || profile.hedongSpec || profile.liunanSpec || profile.liubeiSpec) {
    return stripSkyGardenGlobally(profile, cx, cz, height);
  }

  const u = hashCoord(cx, cz, 2.1);
  const v = hashCoord(cx, cz, 5.4);
  const w = hashCoord(cx, cz, 8.9);
  const nextRoofStyle =
    profile.roofStyle === 'sky_garden'
      ? (height >= 42 ? 'louver_crown' : 'penthouse')
      : profile.roofStyle;

  // 1) 盛天悦景台（residential_008）：80m 香槟米+深咖 Art-Deco 豪宅群 & 16-24m 低密别墅洋房
  if (isShengtianYuejingtai(cx, cz)) {
    if (height >= 40) {
      return {
        ...profile,
        archetype: 'highrise_res',
        roofStyle: 'louver_crown',
        palette: { ...YUFENG_PALETTES.shengtianArtDeco },
        hasSignage: false,
        hasVerticalSigns: false,
        yufengSpec: { accent: 'shengtian_artdeco_bands' },
      };
    }
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...YUFENG_PALETTES.shengtianVilla },
      hasSignage: false,
      hasVerticalSigns: false,
      yufengSpec: area >= 150 ? { accent: 'pitched_roof_espresso' } : null,
    };
  }

  // 2) 医院片区（广西科大第二附院 hospital_003 / 西江医院 hospital_010）
  if (isHospital003(cx, cz) || isHospital010(cx, cz)) {
    return {
      ...profile,
      archetype: 'modern_office',
      roofStyle: 'penthouse',
      palette: { ...YUFENG_PALETTES.yufengHospitalWhite },
      hasSignage: false,
      hasVerticalSigns: false,
    };
  }

  // 3) 东风柳汽工业遗存（红砖工业厂房 + 蓝钢屋顶 / 职工步梯房）
  if (isDongfengLiuzhou(cx, cz)) {
    if (height <= 18) {
      return {
        ...profile,
        archetype: 'commercial_mall',
        roofStyle: 'flat_parapet',
        palette: { ...YUFENG_PALETTES.dongfengIndustrial },
        hasSignage: false,
        hasVerticalSigns: false,
        yufengSpec: area >= 220 ? { accent: 'yufeng_blue_shed' } : null,
      };
    }
    return {
      ...profile,
      archetype: 'courtyard_midrise',
      roofStyle: 'penthouse',
      palette: { ...YUFENG_PALETTES.oldYufengRedBrick },
      hasSignage: false,
    };
  }

  // 4) 鱼峰东现代新城高层群 & 东北角/东缘现代塔楼（>= 44m）
  if (height >= 44) {
    const pal = u < 0.54 ? YUFENG_PALETTES.yufengModernWhite : YUFENG_PALETTES.yufengModernBeige;
    return {
      ...profile,
      archetype: 'highrise_res',
      roofStyle: 'louver_crown',
      palette: { ...pal, roofHex: u < 0.5 ? 0x626870 : 0x70747a, roofGreenHex: 0x547858 },
      hasSignage: height >= 54 ? false : profile.hasSignage,
      hasVerticalSigns: false,
    };
  }

  // 5) 老鱼峰喀斯特衬托老街区 + 城中半岛外缘缝隙（陶红坡顶 24% + 天蓝/绯红彩钢棚 26% + 水泥/米白 50%）
  const hasSurveyRoof = Boolean(raw && raw.roofTone);
  if (isOldYufengCore(cx, cz) && height <= 30 && area >= 130) {
    if (u < 0.24) {
      const isBrick = v < 0.42;
      return {
        ...profile,
        archetype: 'courtyard_midrise',
        roofStyle: 'penthouse',
        palette: isBrick ? { ...YUFENG_PALETTES.oldYufengRedBrick } : { ...YUFENG_PALETTES.oldYufengTerracotta },
        yufengSpec: w < 0.58 ? { accent: 'pitched_roof_terracotta' } : null,
      };
    }
    if (u < 0.42) {
      return {
        ...profile,
        archetype: height <= 24 ? 'qilou_arcade' : 'courtyard_midrise',
        roofStyle: 'penthouse',
        palette: { ...YUFENG_PALETTES.oldYufengSkyShed },
        yufengSpec: w < 0.62 ? { accent: 'yufeng_blue_shed' } : null,
      };
    }
    if (u < 0.50) {
      return {
        ...profile,
        archetype: 'courtyard_midrise',
        roofStyle: 'penthouse',
        palette: { ...YUFENG_PALETTES.oldYufengCrimsonShed },
        yufengSpec: w < 0.58 ? { accent: 'yufeng_crimson_shed' } : null,
      };
    }
  }

  // 6) 其余中低层（现代新城裙房、城中半岛外缘、残余缝隙）：温和米白/浅灰/陶红，绝无荧光绿！
  const basePal = v < 0.50
    ? YUFENG_PALETTES.oldYufengConcrete
    : v < 0.80
      ? YUFENG_PALETTES.yufengModernBeige
      : YUFENG_PALETTES.oldYufengTerracotta;
  const rIdx = Math.min(REALISTIC_YUFENG_ROOFS.length - 1, Math.floor(w * REALISTIC_YUFENG_ROOFS.length));
  return {
    ...profile,
    roofStyle: nextRoofStyle,
    palette: {
      ...basePal,
      roofHex: hasSurveyRoof && profile.palette ? profile.palette.roofHex : REALISTIC_YUFENG_ROOFS[rIdx],
      roofGreenHex: 0x547858,
    },
  };
}

// ---------------------------------------------------------------------------
// 7. 零新增 Draw Calls 鱼峰实景精雕与严格多边形贴合屋顶件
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

/**
 * 严格判定多边形是否为凸多边形（杜绝对凹 L/U 型轮廓扇形封顶产生跨院悬空三角面！）
 */
function isConvexRing(ring) {
  const n = ring.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % n];
    const p2 = ring[(i + 2) % n];
    const cross = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]);
    if (Math.abs(cross) < 1e-4) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return sign !== 0;
}

export function emitYufengSignatureAccent(building, profile, buckets, emitted) {
  const spec = profile && profile.yufengSpec;
  if (!spec || !spec.accent || !buckets || !emitted) return null;

  const ring = building.ring;
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const { minX, maxX, minZ, maxZ } = getRingBBox(ring);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dx = maxX - minX;
  const dz = maxZ - minZ;
  const baseY = emitted.baseY;
  const roofY = baseY + building.height;
  const fillRatio = (building.area || 0) / Math.max(1, dx * dz);
  const convex = isConvexRing(ring);

  // 1) 广西第一荣军优抚医院主楼（b#8305，46m）：洁白竖向遮阳肋片 + 临床蓝玻璃腰线
  if (spec.accent === 'yufeng_hospital_fins') {
    const FIN_WHITE = 0xf4f7fa;
    const BLUE_BAND = 0x266ea8;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 6.0) continue;
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.34, onz = nz * flip * 0.34;
      const p0x = ax + onx, p0z = az + onz;
      const p1x = bx + onx, p1z = bz + onz;
      // 水平蓝玻与纯白层间线（每 3.6m 一层）
      for (let fy = baseY + 6.0; fy < roofY - 1.5; fy += 3.6) {
        if (flip < 0) {
          pushQuad(buckets.primary, [p0x, fy, p0z], [p1x, fy, p1z], [p1x, fy + 1.15, p1z], [p0x, fy + 1.15, p0z], FIN_WHITE);
          pushQuad(buckets.secondary, [p0x, fy + 1.15, p0z], [p1x, fy + 1.15, p1z], [p1x, fy + 2.35, p1z], [p0x, fy + 2.35, p0z], BLUE_BAND);
        } else {
          pushQuad(buckets.primary, [p1x, fy, p1z], [p0x, fy, p0z], [p0x, fy + 1.15, p0z], [p1x, fy + 1.15, p1z], FIN_WHITE);
          pushQuad(buckets.secondary, [p1x, fy + 1.15, p1z], [p0x, fy + 1.15, p0z], [p0x, fy + 2.35, p0z], [p1x, fy + 2.35, p1z], BLUE_BAND);
        }
      }
      // 沿长边布置简洁竖向白色遮阳翼片
      const finCount = Math.min(8, Math.floor(len / 5.2));
      for (let k = 1; k < finCount; k++) {
        const t = k / finCount;
        const fx = ax + ex * t, fz = az + ez * t;
        const ox = fx + nx * flip * 0.65, oz = fz + nz * flip * 0.65;
        pushQuad(buckets.primary, [fx, baseY + 5.5, fz], [ox, baseY + 5.5, oz], [ox, roofY + 0.6, oz], [fx, roofY + 0.6, fz], FIN_WHITE);
        pushQuad(buckets.primary, [ox, baseY + 5.5, oz], [fx, baseY + 5.5, fz], [fx, roofY + 0.6, fz], [ox, roofY + 0.6, oz], FIN_WHITE);
      }
    }
    return roofY + 0.8;
  }

  // 2) 盛天悦景台 80m 塔楼：暖香槟米 + 深咖 Art-Deco 水平腰线与冠部挑檐
  if (spec.accent === 'shengtian_artdeco_bands') {
    const CHAMPAGNE = 0xdfd1bb;
    const ESPRESSO = 0x473a33;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 6.0) continue;
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.30, onz = nz * flip * 0.30;
      const p0x = ax + onx, p0z = az + onz;
      const p1x = bx + onx, p1z = bz + onz;
      for (let fy = baseY + 10.0; fy < roofY - 3.0; fy += 6.2) {
        if (flip < 0) {
          pushQuad(buckets.primary, [p0x, fy, p0z], [p1x, fy, p1z], [p1x, fy + 1.15, p1z], [p0x, fy + 1.15, p0z], CHAMPAGNE);
          pushQuad(buckets.secondary, [p0x, fy + 1.15, p0z], [p1x, fy + 1.15, p1z], [p1x, fy + 2.25, p1z], [p0x, fy + 2.25, p0z], ESPRESSO);
        } else {
          pushQuad(buckets.primary, [p1x, fy, p1z], [p0x, fy, p0z], [p0x, fy + 1.15, p0z], [p1x, fy + 1.15, p1z], CHAMPAGNE);
          pushQuad(buckets.secondary, [p1x, fy + 1.15, p1z], [p0x, fy + 1.15, p0z], [p0x, fy + 2.25, p0z], [p1x, fy + 2.25, p1z], ESPRESSO);
        }
      }
      // 顶部 Art-Deco 深咖冠部线脚
      if (flip < 0) {
        pushQuad(buckets.secondary, [p0x, roofY - 1.8, p0z], [p1x, roofY - 1.8, p1z], [p1x, roofY + 1.2, p1z], [p0x, roofY + 1.2, p0z], ESPRESSO);
      } else {
        pushQuad(buckets.secondary, [p1x, roofY - 1.8, p1z], [p0x, roofY - 1.8, p0z], [p0x, roofY + 1.2, p0z], [p1x, roofY + 1.2, p1z], ESPRESSO);
      }
    }
    return roofY + 1.2;
  }

  // 3) 鱼峰区人民政府（b#14246）：对称米白庄重檐口
  if (spec.accent === 'civic_cornice_trim') {
    const STONE = 0xefede6;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 4.0) continue;
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.48, onz = nz * flip * 0.48;
      const p0x = ax + onx, p0z = az + onz;
      const p1x = bx + onx, p1z = bz + onz;
      if (flip < 0) {
        pushQuad(buckets.primary, [p0x, roofY - 0.6, p0z], [p1x, roofY - 0.6, p1z], [p1x, roofY + 1.35, p1z], [p0x, roofY + 1.35, p0z], STONE);
      } else {
        pushQuad(buckets.primary, [p1x, roofY - 0.6, p1z], [p0x, roofY - 0.6, p0z], [p0x, roofY + 1.35, p0z], [p1x, roofY + 1.35, p1z], STONE);
      }
    }
    return roofY + 1.4;
  }

  // 4) 驾鹤书院（b#7929 / b#7754）：传统深黛瓦歇山飞檐坡顶
  if (spec.accent === 'chinese_academy_roof') {
    const TILE_DARK = 0x303740;
    const EAVE_RED = 0x7c3628;
    const ridgeH = Math.min(3.6, Math.max(2.2, Math.min(dx, dz) * 0.24));
    pushSolidBox(buckets.secondary, minX - 0.45, maxX + 0.45, roofY - 0.15, roofY + 0.42, minZ - 0.45, maxZ + 0.45, EAVE_RED);
    pushHippedRoof(buckets.roof, minX - 0.72, maxX + 0.72, minZ - 0.72, maxZ + 0.72, roofY + 0.40, roofY + 0.40 + ridgeH, TILE_DARK);
    return roofY + 0.40 + ridgeH;
  }

  // 5) 前进农贸综合市场（b#12012）：沿真实外廓的蓝白钢构檐带（零越界）
  if (spec.accent === 'market_shed_accent') {
    const SHED_BLUE = 0x2b86d6;
    const TRIM_GREY = 0xdbe2e8;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % n];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 4.0) continue;
      const nx = ez / len, nz = -ex / len;
      const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
      const flip = (midX - cx) * nx + (midZ - cz) * nz < 0 ? -1 : 1;
      const onx = nx * flip * 0.35, onz = nz * flip * 0.35;
      const p0x = ax + onx, p0z = az + onz;
      const p1x = bx + onx, p1z = bz + onz;
      if (flip < 0) {
        pushQuad(buckets.roof, [p0x, roofY - 0.2, p0z], [p1x, roofY - 0.2, p1z], [p1x, roofY + 1.4, p1z], [p0x, roofY + 1.4, p0z], SHED_BLUE);
        pushQuad(buckets.primary, [p0x, roofY - 1.2, p0z], [p1x, roofY - 1.2, p1z], [p1x, roofY - 0.2, p1z], [p0x, roofY - 0.2, p0z], TRIM_GREY);
      } else {
        pushQuad(buckets.roof, [p1x, roofY - 0.2, p1z], [p0x, roofY - 0.2, p0z], [p0x, roofY + 1.4, p0z], [p1x, roofY + 1.4, p1z], SHED_BLUE);
        pushQuad(buckets.primary, [p1x, roofY - 1.2, p1z], [p0x, roofY - 1.2, p0z], [p0x, roofY - 0.2, p0z], [p1x, roofY - 0.2, p1z], TRIM_GREY);
      }
    }
    return roofY + 1.4;
  }

  // 6) 老鱼峰天蓝 / 深绯红彩钢棚顶（严格凸多边形或高填充率贴合，绝不外溢或桥接凹院！）
  if (spec.accent === 'yufeng_blue_shed' || spec.accent === 'yufeng_crimson_shed') {
    const SHED_HEX = spec.accent === 'yufeng_blue_shed' ? 0x2c88d8 : 0xb23234;
    const SHED_WALL = 0xd2d7de;
    if (fillRatio >= 0.78) {
      const sx0 = minX + dx * 0.14;
      const sx1 = maxX - dx * 0.14;
      const sz0 = minZ + dz * 0.14;
      const sz1 = maxZ - dz * 0.14;
      if (sx1 - sx0 >= 4.0 && sz1 - sz0 >= 4.0) {
        pushSolidBox(buckets.primary, sx0 + 0.45, sx1 - 0.45, roofY - 0.1, roofY + 1.75, sz0 + 0.45, sz1 - 0.45, SHED_WALL);
        pushSolidBox(buckets.roof, sx0, sx1, roofY + 1.70, roofY + 2.28, sz0, sz1, SHED_HEX);
        return roofY + 2.35;
      }
    } else if (convex && ring.length >= 3 && ring.length <= 10 && fillRatio >= 0.46) {
      const n = ring.length;
      const inPts = ring.map(([rx, rz]) => [cx + (rx - cx) * 0.74, cz + (rz - cz) * 0.74]);
      const yTop = roofY + 1.80;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushQuad(buckets.primary, [inPts[i][0], roofY - 0.05, inPts[i][1]], [inPts[j][0], roofY - 0.05, inPts[j][1]], [inPts[j][0], yTop, inPts[j][1]], [inPts[i][0], yTop, inPts[i][1]], SHED_WALL);
        const ax = inPts[i][0] - cx, az = inPts[i][1] - cz;
        const bx = inPts[j][0] - cx, bz = inPts[j][1] - cz;
        if (az * bx - ax * bz >= 0) {
          pushTri(buckets.roof, cx, yTop + 0.52, cz, inPts[i][0], yTop, inPts[i][1], inPts[j][0], yTop, inPts[j][1], SHED_HEX);
        } else {
          pushTri(buckets.roof, cx, yTop + 0.52, cz, inPts[j][0], yTop, inPts[j][1], inPts[i][0], yTop, inPts[i][1], SHED_HEX);
        }
      }
      return yTop + 0.52;
    }
    return null;
  }

  // 7) 各类严格贴合四坡顶（陶红 / 深咖别墅 / 欧式深板岩）
  if (
    spec.accent === 'pitched_roof_terracotta' ||
    spec.accent === 'pitched_roof_espresso' ||
    spec.accent === 'pitched_roof_slate'
  ) {
    const colorMap = {
      pitched_roof_terracotta: 0xc25436,
      pitched_roof_espresso: 0x423a36,
      pitched_roof_slate: 0x454f5a,
    };
    const hex = colorMap[spec.accent] || 0x60666e;
    if (fillRatio >= 0.78) {
      const ridgeH = Math.min(4.6, Math.max(1.9, Math.min(dx, dz) * 0.10));
      pushSolidBox(buckets.roof, minX - 0.2, maxX + 0.2, roofY - 0.1, roofY + 0.38, minZ - 0.2, maxZ + 0.2, hex);
      pushHippedRoof(buckets.roof, minX - 0.15, maxX + 0.15, minZ - 0.15, maxZ + 0.15, roofY + 0.36, roofY + 0.36 + ridgeH, hex);
      return roofY + 0.36 + ridgeH;
    }
    if (convex && ring.length >= 3 && ring.length <= 6 && fillRatio >= 0.45) {
      const n = ring.length;
      const ridgeH = Math.min(3.4, Math.max(1.5, Math.sqrt(building.area || 200) * 0.08));
      const yEave = roofY + 0.35;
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
