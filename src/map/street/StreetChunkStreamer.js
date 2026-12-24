import { addSeat, addBench, dropRestSpots } from '../RestSpots.js';
import * as THREE from 'three';
import { clearArcadePaths } from './StreetClearance.js';
import { BAYVIEW_SHELTER, bayviewPlanting } from '../transit/BayviewAccess.js';
import { finishBuild, finishBuildAsync } from '../BuildSteps.js';
import { nearApproach } from '../layers/ApproachClearance.js';
import { findDynamicObjects, mergeStaticMeshes } from '../../engine/StaticMerge.js';
import { classifyObstacleObject } from '../physics/MeshObstacleGrid.js';
import { getStreetscapePrototypes } from './StreetscapeProps.js';
import * as AnimeFurniture from './AnimeCityFurniture.js';
import {
  getLiuzhouStreetLifePrototypes,
  setLiuzhouStreetLifeNightGlow,
  setLiuzhouStreetLifePbrMix,
} from './LiuzhouStreetLifeProps.js';
import { GOLDEN_AXIS_MICRO_SITES } from './GoldenAxisMicroLandmarks.js';
import { isInsidePlinth, PLINTH_BOUNDS } from '../MapBounds.js';
import { getLandmarkExclusionZone } from '../LandmarkExclusions.js';
import { LIUZHOU_PUBLIC_SCHOOLS } from '../schools/LiuzhouSchoolsCatalog.js';
import { createStaticBoundsIndex } from '../StaticBoundsIndex.js';
import { getMapTextureScale } from '../MapTextureUtils.js';

// 已完成 1:1 实景精雕与独立园林/广场布景的地标独占区：禁止通用流式街景在其中追加随机树木/咖啡伞/长椅
// 注：所有带 `isCraftedSchool: true` 的实景公办学校校园由 isInSelfLandscapedZone 自动接管防护
const SELF_LANDSCAPED_EXCLUSION_IDS = new Set([
  'gxust-wenchang',
  'liutie-yizhong',
  'liuzhou-mixc',
  'liu-zongyuan-statue',
]);

// 全城大门前坪 14m 统一防遮挡空间索引（住宅/学校/医院/政府/公园 1,400+ 实测大门 + 精雕主门）
const CRAFTED_HERO_GATES = Object.freeze([
  { x: 2384.2, z: -2280.0, nx: -0.996, nz: -0.088, r: 16.0 }, // 广西科大西大门
  { x: 3270.0, z: -1180.0, nx: 0.0, nz: 1.0, r: 18.0 },       // 广西科大南大门
  { x: -2621.4, z: 1445.5, nx: -0.525, nz: -0.851, r: 16.0 }, // 柳州铁一中北大门
  { x: -2447.3, z: 1520.1, nx: 0.976, nz: -0.216, r: 14.0 },  // 柳州铁一中东门
  { x: 3392.9, z: -1071.7, nx: -0.094, nz: -0.996, r: 18.0 }, // 柳州万象城主入口
  { x: 3383.7, z: -1115.5, nx: 0.0, nz: -1.0, r: 16.0 },      // 柳州万象城西北广场
]);

function createGateForecourtGuard(urbanData) {
  const CELL = 32;
  const grid = new Map();
  let gateCount = 0;

  function insertDisc(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return;
    const item = { x, z, r2: r * r };
    const cx0 = Math.floor((x - r) / CELL);
    const cx1 = Math.floor((x + r) / CELL);
    const cz0 = Math.floor((z - r) / CELL);
    const cz1 = Math.floor((z + r) / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(item);
      }
    }
  }

  function registerGate(x, z, nx = 0, nz = 0, r = 14.0) {
    gateCount++;
    insertDisc(x, z, r);
    const nLen = Math.hypot(nx || 0, nz || 0);
    if (nLen > 0.1) {
      // 沿校门/小区门朝外方向再额外清障 6m 前坪退界（确保 14m 门前完全开阔不刷凉亭/杂树/桌椅）
      insertDisc(x + (nx / nLen) * 6.0, z + (nz / nLen) * 6.0, r);
    }
  }

  for (const hg of CRAFTED_HERO_GATES) {
    registerGate(hg.x, hg.z, hg.nx, hg.nz, hg.r);
  }
  // 自动保护全市 29 所公办中小学与高校主校门 16m 前坪净空（严禁在任何公办校门前刷凉亭/杂树/花箱/长椅）
  if (Array.isArray(LIUZHOU_PUBLIC_SCHOOLS)) {
    for (let i = 0; i < LIUZHOU_PUBLIC_SCHOOLS.length; i++) {
      const mg = LIUZHOU_PUBLIC_SCHOOLS[i]?.mainGate;
      if (!mg || !Number.isFinite(mg.x) || !Number.isFinite(mg.z)) continue;
      registerGate(mg.x, mg.z, mg.nx || 0, mg.nz || 0, 16.0);
    }
  }

  const ALLOWED_CATS = new Set(['residential', 'school', 'hospital', 'gov', 'park', 'mall', 'station']);
  const districts = (urbanData && Array.isArray(urbanData.districts) && urbanData.districts) || [];
  for (let i = 0; i < districts.length; i++) {
    const d = districts[i];
    if (!d || !Array.isArray(d.gates) || d.gates.length === 0) continue;
    const cat = d.cat || d.category || d.kind || d.type || 'residential';
    if (cat && !ALLOWED_CATS.has(cat)) continue;
    for (let j = 0; j < d.gates.length; j++) {
      const g = d.gates[j];
      if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
      registerGate(g.x, g.z, g.nx || 0, g.nz || 0, 14.0);
    }
  }

  return {
    gateCount,
    isBlocked(x, z, coreOnly = false) {
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      const list = grid.get(key);
      if (!list) return false;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const dx = x - it.x;
        const dz = z - it.z;
        const lim2 = coreOnly ? Math.min(it.r2, 42.25) : it.r2; // coreOnly: 6.5m 门洞核心净空（防路灯插门洞正中）
        if (dx * dx + dz * dz <= lim2) return true;
      }
      return false;
    },
  };
}

const _LUOBOZHOU_COS = Math.cos(0.245);
const _LUOBOZHOU_SIN = Math.sin(0.245);
function isInLuobozhouSunsetIsland(x, z) {
  const dx = x - 572.0;
  const dz = z + 1540.0;
  const lx = dx * _LUOBOZHOU_COS - dz * _LUOBOZHOU_SIN;
  if (lx < -58 || lx > 90) return false;
  const lz = dx * _LUOBOZHOU_SIN + dz * _LUOBOZHOU_COS;
  return lz >= -402 && lz <= 156;
}

const _LBZ_TERM_COS = Math.cos(1.8086);
const _LBZ_TERM_SIN = Math.sin(1.8086);
function isInLuobozhouMainlandTerminal(x, z) {
  const dx = x - 278.5;
  const dz = z + 1260.0;
  const lx = dx * _LBZ_TERM_COS - dz * _LBZ_TERM_SIN;
  if (lx < -26 || lx > 26) return false;
  const lz = dx * _LBZ_TERM_SIN + dz * _LBZ_TERM_COS;
  return lz >= -6 && lz <= 62;
}

function isInSelfLandscapedZone(x, z) {
  // 萝卜洲巴厘海岛落日俱乐部全岛 + 西岸滨江东路 VIP 航站楼码头自景观保护
  if (isInLuobozhouSunsetIsland(x, z) || isInLuobozhouMainlandTerminal(x, z)) return true;
  // 柳州铁一中北大门前广场净空保护（防止城站路行道树紧贴三拱门立面遮挡人行拱门）
  if (Math.hypot(x - -2624.0, z - 1439.0) < 13.5) return true;
  const hit = getLandmarkExclusionZone(x, z);
  return Boolean(hit && (hit.isCraftedSchool || SELF_LANDSCAPED_EXCLUSION_IDS.has(hit.id)));
}
import { createUrbanCollisionGuard } from '../urban/UrbanDistrictKit.js';
import * as DioramaAssets from './LiuzhouDioramaAssets.js';

const {
  createLiuzhouCornerShop,
  createDetailedVendingMachine,
  createDetailedBicycleRack,
  createDetailedStreetFurniture,
  createUtilityPolePair,
  createSculptedBauhiniaTree,
  createCrosswalkAndTactilePatch,
} = DioramaAssets;

/**
 * 柳州 6.4km 全城 160m × 160m 动态空间分块流式加载引擎（StreetChunkStreamer）
 * - 零穿模纠偏：已彻底移除原风情港上层 2 座撞立面示范店，仅保留 100% 射线实测零碰撞的开阔示范街角
 *   （滨江东路露天花街 `-2_2`、窑埠南广场 `6_-2`）；
 * - 全城 6.4km 道路动态流式基础设施：启动 <30ms 仅做纯数学空间索引（创建 0 个 Mesh），
 *   按 160m 网格懒加载当前 3×3 窗口（480m × 480m）内的路沿排水道铁箅、三分类垃圾桶、
 *   减面立体三渲二洋紫荆/南国翠绿行道树（配方形树池）与复古弯臂路灯（每区块 ~10 InstancedMesh Draw Calls）；
 * - 离开活跃中心超过 2 格（>320m）立刻从场景移除并释放区块级实例缓冲，严守 shared 原型不误销毁；
 * - 任意区块加载/卸载触发 onChunkChange() 回调通知引擎按需刷新阴影；
 * - 高空俯瞰（camY > 165m）自动休眠微道具，clay 纯白膜整组隐藏。
 */

const CHUNK_SIZE = 160;
const LOAD_RADIUS_CHUNKS = 1; // 3×3 = 480m × 480m 活跃窗口
const UNLOAD_RADIUS_CHUNKS = 2; // |dx| > 2 || |dz| > 2 立刻卸载回收
const ALTITUDE_CULL_MICRO_Y = 165.0;
const ALTITUDE_CULL_PETALS_Y = 120.0;
const OPEN_SPACE_SUBTILE_SIZE = 20; // 20m 子瓦片（配合 OpenSpaceMapper 6m MARGIN 与 160m 整块数学等价，单帧耗时降至 1/28）
const FRAME_BUILD_BUDGET_MS = 3.5; // 单帧流式区块构建时间片预算，彻底消灭 44–82ms 尖峰掉帧

const FENGQING_EAST_PARK_Y = -1.99;
const SHOP_FRONT_YAW_OFFSET = 0;

// 示范街角独占保护区（避免全城自动路边实例化路灯/垃圾桶/行道树与手工精摆示范街角重叠穿模）
const HERO_CORNER_EXCLUSIONS = [
  { x: -201.0, z: 461.2, r: 26.0 }, // 滨江东路南侧开阔江滨石材广场糖水铺街角
  { x: 1083.0, z: -186.5, r: 22.0 }, // 窑埠古镇南广场街角
  // 黄金漫步轴手工精雕微地标净空保护（杜绝自动路边矮柱/花箱/长椅/垃圾桶穿插进咖啡角与螺蛳粉角！）
  { x: GOLDEN_AXIS_MICRO_SITES.shuguangNoodleCorner.x, z: GOLDEN_AXIS_MICRO_SITES.shuguangNoodleCorner.z, r: 9.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.apartmentCoffeeDeck.x, z: GOLDEN_AXIS_MICRO_SITES.apartmentCoffeeDeck.z, r: 10.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.fengqingRestWest.x, z: GOLDEN_AXIS_MICRO_SITES.fengqingRestWest.z, r: 8.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.fengqingRestEast.x, z: GOLDEN_AXIS_MICRO_SITES.fengqingRestEast.z, r: 8.5 },
];

// 城中核心轴（Option A）与河东文昌现代中轴（Zone B）地下管网大道范围：严禁刷水泥电线杆与架空黑电线，并跳过通用随机蓝龙门（由专属真实目的地龙门接管）
function isInCoreAxisCbdNoPoleZone(x, z) {
  if (x >= -790 && x <= -280 && z >= -765 && z <= -700) return true; // 广场路全线（步步高/地王/人民广场北）
  if (x >= -365 && x <= -95 && z >= -905 && z <= -320) return true;  // 解放北路 & 友谊路 r#215
  if (x >= -245 && x <= 365 && z >= -928 && z <= -842) return true;  // 文昌桥西引道与桥头
  if (x >= -760 && x <= -335 && z >= -345 && z <= -305) return true; // 五一路人民广场南段
  // Zone B 河东文昌现代中轴与 CBD（地下综合管廊，严禁水泥电线杆、黑电线与错位随机龙门！）
  if (x >= 1000 && x <= 3720 && z >= -1245 && z <= -900) return true; // 文昌桥东 → 文昌路全段 → 万象城/静兰路
  if (x >= 1470 && x <= 1590 && z >= -2480 && z <= -990) return true; // 桂中大道全段
  if (x >= 2280 && x <= 2475 && z >= -2480 && z <= -355) return true; // 东环大道全段
  if (x >= 2360 && x <= 2990 && z >= -1950 && z <= -1580) return true; // 城中万达 & 万达华城
  if (x >= 920 && x <= 1530 && z >= -1720 && z <= -1020) return true;  // 柳州市政府 & 市民广场
  // Zone C 柳南核心大道、飞鹅立交、谷埠街与柳州火车站东广场（地下管网，禁刷水泥电线杆、架空黑电线与随机错位龙门！）
  if (x >= -1410 && x <= -585 && z >= 825 && z <= 1030) return true;   // 飞鹅二路 & 谷埠街北门户
  if (x >= -1355 && x <= -680 && z >= 1010 && z <= 1245) return true;  // 飞鹅路东段 & 谷埠街南拱门门户（严禁水泥电线杆与黑线横穿谷埠街拱门！）
  if (x >= -2640 && x <= -1320 && z >= 520 && z <= 1265) return true;  // 飞鹅路全段、飞鹅立交与红光路
  if (x >= -2850 && x <= -2550 && z >= 440 && z <= 910) return true;   // 柳州火车站东广场及站前环路
  if (x >= -740 && x <= -580 && z >= 850 && z <= 1255) return true;    // 鱼峰路北段
  if (x >= -2690 && x <= -1960 && z >= -1115 && z <= -1005) return true; // 广雅大桥西引道 & 广雅路西
  if (x >= -2830 && x <= -1700 && z >= 1355 && z <= 1525) return true; // 城站路主段（柳铁一中）
  // Zone D 柳北核心大道、保利广场、柳州图书馆、跃进路、白沙大桥西引道与潭中-壶西走廊（地下管廊，彻底禁刷电线杆/黑电线/错位随机龙门！）
  if (x >= -830 && x <= -545 && z >= -4010 && z <= -1540) return true;   // 跃进路全段（消灭错位风情港/窑埠古镇龙门！）
  if (x >= -390 && x <= 145 && z >= -4010 && z <= -2040) return true;    // 白沙路全段、保利商业广场与壶东桥西
  if (x >= -695 && x <= 95 && z >= -3945 && z <= -3780) return true;     // 白沙大桥西引道 & 跃进北立交环岛（还白沙白塔纯净天际！）
  if (x >= -675 && x <= 185 && z >= -3495 && z <= -3390) return true;    // 锦绣路全段
  if (x >= -3200 && x <= 15 && z >= -2555 && z <= -2355) return true;    // 潭中中路、潭中立交、壶西桥引道与潭中西路
  if (x >= -1470 && x <= -1105 && z >= -4010 && z <= -2350) return true; // 北雀路全段
  if (x >= -325 && x <= -115 && z >= -2070 && z <= -1490) return true;   // 三中路北段、柳州图书馆与柳州三中正门
  // Zone E 鱼峰南岸收官片区地下管廊与主干道：彻底禁刷水泥电线杆、架空黑电线与错位随机龙门！
  if (x >= -620 && x <= 320 && z >= 780 && z <= 935) return true;        // 文惠桥南引道 & 驾鹤路全段（Pose 2 净空！）
  if (x >= -710 && x <= 2530 && z >= 1035 && z <= 1295) return true;     // 屏山大道全段（含中段北弯 Z=1052）& 屏山×东环×西江立交（Pose 3 & Pose 5！）
  if (z >= 785 && z <= 2010) {
    const rjCenterX = z <= 1144
      ? 232.0 + ((z - 800) / 344) * (316.0 - 232.0)
      : 316.0 + ((z - 1144) / 800) * (806.0 - 316.0);
    if (Math.abs(x - rjCenterX) <= 84) return true;                      // 荣军路全段精确折线 & 岩村路口 & 南方花鸟市场口（Pose 2 & Pose 4！）
  }
  if (x >= 1190 && x <= 1920 && z >= -510 && z <= 535) return true;      // 蟠龙路 & 窑埠古镇前
  if (x >= 2350 && x <= 2510 && z >= -365 && z <= 2010) return true;     // 东环大道南段 & 燎原路
  if (x >= 2420 && x <= 4200 && z >= 210 && z <= 1280) return true;      // 西江路 & 静兰路南段
  if (x >= 260 && x <= 2080 && z >= 1720 && z <= 2010) return true;      // 银桐路（南方花鸟市场横轴）
  if (x >= -810 && x <= -350 && z >= 1490 && z <= 2010) return true;     // 柳石路北段
  return false;
}

// 城中核心轴与河东中轴双幅/四幅大道内侧中分带、天桥下方、BRT站台及慢行道净空带：禁刷路边垃圾桶、散树、路灯与长椅
function isInCoreAxisMedianOrSkybridgeGuard(x, z) {
  if (x >= -578 && x <= -528 && z >= -762 && z <= -706) return true; // 步步高-人民广场跨广场路天桥下方及阶梯口
  if (x >= -750 && x <= -300 && z >= -743.5 && z <= -719.0) return true; // 广场路中央与主辅分隔带核心
  if (x >= -232 && x <= 310 && z >= -896.5 && z <= -865.0) return true; // 文昌桥西引道双幅与桥头落坡核心
  if (x >= -700 && x <= -360 && z >= -327.0 && z <= -321.5) return true; // 五一路绿篱中分带
  // Zone B 文昌路全段中央护栏带 + 砖红非机动车道 + 4 组 60m BRT 候车廊净空保护（杜绝中分带刷木长椅与树！）
  if (x >= 1355 && x <= 3645) {
    const wcCenterZ = -995.4 + ((x - 1360.5) / 2267.5) * (-187.8);
    const dz = Math.abs(z - wcCenterZ);
    if (dz <= 16.5) return true;
    const inBrtX =
      (x >= 1736 && x <= 1814) ||
      (x >= 2826 && x <= 2904) ||
      (x >= 3086 && x <= 3164) ||
      (x >= 3402 && x <= 3478);
    if (inBrtX && dz <= 22.0) return true;
  }
  // 文昌桥东非机动车道（r#537 & r#1224）与下穿挡墙边缘保护
  if (x >= 2112 && x <= 2708 && z >= -1124 && z <= -1044) return true;
  // 桂中大道与东环大道中央护栏/棕榈中分带
  if (x >= 1525 && x <= 1543 && z >= -2440 && z <= -1000) return true;
  if (x >= 2318 && x <= 2418 && z >= -2435 && z <= -370) {
    const frac = (z - -367.0) / (-2430.0 - -367.0);
    const dhCenterX = 2414.0 + frac * (-91.0);
    if (Math.abs(x - dhCenterX) <= 8.5) return true;
  }
  // Zone C 飞鹅二路 / 飞鹅路双幅中央隔离带与飞鹅立交桥下核心区（杜绝中分带刷长椅、花箱、散树与垃圾桶！）
  if (x >= -1370 && x <= -615) {
    const feie2Z = x >= -1020
      ? 887.5 + ((x - -612) / (-1020 - -612)) * (893 - 887.5)
      : 893.0 + ((x - -1020) / (-1373 - -1020)) * (992 - 893.0);
    if (Math.abs(z - feie2Z) <= 7.5) return true;
  }
  if (x >= -1768 && x <= -1650 && z >= 840 && z <= 995) return true; // 飞鹅立交枢纽核心
  if (x >= -2590 && x <= -1370) {
    const feieZ = 992.0 + ((x - -1374) / (-2595 - -1374)) * (723 - 992.0);
    if (Math.abs(z - feieZ) <= 8.5) return true;
  }
  // Zone D 柳北双幅大道内侧中分带（跃进路、白沙路、白沙大桥西引道、潭中西路、北雀路、三中路）净空保护
  if (z >= -3980 && z <= -1565) {
    const yjCenterX = -779.0 + ((z - -1568) / (-3980 - -1568)) * (-602 - -779.0);
    if (Math.abs(x - yjCenterX) <= 10.5) return true; // 跃进路绿化中分带与双幅内缘
  }
  if (z >= -3980 && z <= -2050) {
    const bsCenterX = z >= -3441
      ? -298.0 + ((z - -2056) / (-3441 - -2056)) * (-339 - -298.0)
      : -339.0 + ((z - -3441) / (-3980 - -3441)) * (-232 - -339.0);
    if (z >= -2600 && z <= -2350 && x >= -232 && x <= -196) return true; // 保利广场段白沙路内缘
    if (Math.abs(x - bsCenterX) <= 8.0) return true;
  }
  if (x >= -295 && x <= 62 && z >= -3864 && z <= -3836) return true;    // 白沙大桥西引道中分带与双幅内缘
  if (x >= -3185 && x <= -2055 && z >= -2516 && z <= -2468) return true; // 潭中西路中分带
  if (x >= -1440 && x <= -1120 && z >= -3980 && z <= -2370) {
    const bqCenterX = -1140.0 + ((z - -2465) / (-3980 - -2465)) * (-1398 - -1140.0);
    if (Math.abs(x - bqCenterX) <= 7.5) return true; // 北雀路双幅内缘
  }
  if (x >= -295 && x <= -138 && z >= -2055 && z <= -1105) {
    const szCenterX = -222.0 + ((z - -1105) / (-2055 - -1105)) * (-302 - -222.0);
    if (Math.abs(x - szCenterX) <= 5.0) return true; // 三中路双黄线中缝
  }
  // Zone E 鱼峰双幅大道内侧中分带与非机动车道净空（杜绝中分带刷垃圾桶、散树、长椅与路中横排排水箅子！）
  if (x >= -680 && x <= 2460) {
    const psCenterZ = x <= 320
      ? 1181.0 + ((x - -205) / (315 - -205)) * (1140.0 - 1181.0)
      : x <= 820
        ? 1138.0 + ((x - 320) / 500) * (1088.0 - 1138.0)
        : 1088.0 + ((x - 820) / (2420 - 820)) * (1235.0 - 1088.0);
    if (Math.abs(z - psCenterZ) <= 18.0) return true; // 屏山大道双幅中缝 + 机非护栏带
  }
  if (z >= 795 && z <= 2005) {
    const rjCenterX = z <= 1138
      ? 233.0 + ((z - 798) / (1138 - 798)) * (316.0 - 233.0)
      : 318.0 + ((z - 1138) / (1942 - 1138)) * (806.0 - 318.0);
    if (Math.abs(x - rjCenterX) <= 14.5) return true; // 荣军路双幅中缝 + 金叶机非绿化带
  }
  if (x >= -605 && x <= 245 && z >= 835 && z <= 908) return true;        // 驾鹤路双幅中缝
  if (x >= 2360 && x <= 2480 && z >= -365 && z <= 1995) return true;     // 东环大道南段 & 燎原路 & 立交中缝
  if (x >= 2440 && x <= 4195 && z >= 245 && z <= 1255) {
    const xjCenterZ = x <= 2680
      ? 1233.0 + ((x - 2448) / (2680 - 2448)) * (1182.0 - 1233.0)
      : x <= 3965
        ? 1182.0 + ((x - 2680) / (3965 - 2680)) * (262.0 - 1182.0)
        : 262.0;
    if (Math.abs(z - xjCenterZ) <= 11.5) return true; // 西江路双幅中缝
  }
  if (x >= 1225 && x <= 1890 && z >= -470 && z <= 515) {
    const plCenterX = 1240.0 + ((z - -463) / (318 - -463)) * (1620.0 - 1240.0);
    if (Math.abs(x - plCenterX) <= 8.5) return true; // 蟠龙路双幅中缝
  }
  if (x >= 300 && x <= 2050 && z >= 1750 && z <= 2005) {
    const ytCenterZ = 2154.0 + ((x - 305) / (2040 - 305)) * (1766.0 - 2154.0);
    if (Math.abs(z - ytCenterZ) <= 9.5) return true; // 银桐路双幅中缝
  }
  return false;
}

// 柳州博物馆东入口前坪 + 河东市政府/万达前坪 + Zone C 柳州火车站东广场 + Zone D 保利广场/柳州图书馆前坪
function isInCoreAxisMuseumForecourt(x, z) {
  if (x >= -454 && x <= -334 && z >= -708 && z <= -538) return true;
  if (x >= 930 && x <= 1522 && z >= -1708 && z <= -1034) return true; // 柳州市政府 & 市民广场前坪
  if (x >= 2400 && x <= 2738 && z >= -1905 && z <= -1738) return true; // 城中万达广场前坪
  if (x >= -2795 && x <= -2575 && z >= 455 && z <= 845) return true;   // 柳州火车站东广场 & 弧形落客环路前坪（Pose 4 净空！）
  if (x >= -265 && x <= 115 && z >= -2600 && z <= -2385) return true;  // 保利商业广场 & 保利国际中心前坪（Zone D Pose 2 净空！）
  if (x >= -285 && x <= -140 && z >= -1665 && z <= -1565) return true; // 柳州图书馆东正门前坪
  // Zone E 小桃源/大润发前坪、南方花鸟市场牌楼口与文惠桥南落坡广场净空
  if (x >= 395 && x <= 545 && z >= 990 && z <= 1135) return true;      // 小桃源/大润发前坪
  if (x >= 760 && x <= 860 && z >= 1895 && z <= 1995) return true;     // 南方花鸟市场荣军×银桐口
  if (x >= 205 && x <= 275 && z >= 785 && z <= 885) return true;       // 文惠桥南引道×驾鹤路口广场
  return false;
}

function isInLiunanModernRoadZone(x, z) {
  if (x >= -1395 && x <= -595 && z >= 840 && z <= 1020) return true;   // 飞鹅二路现代双臂路灯/护栏接管段
  if (x >= -2615 && x <= -1365 && z >= 705 && z <= 1020) return true;  // 飞鹅路主线现代双臂路灯/护栏接管段
  if (x >= -2760 && x <= -2575 && z >= 460 && z <= 850) return true;   // 柳州火车站站前环路接管段
  if (x >= -730 && x <= -590 && z >= 880 && z <= 1235) return true;    // 鱼峰路北段接管段
  if (x >= -2105 && x <= -1985 && z >= -1255 && z <= -220) return true; // 西堤路 Y 字型滨江灯接管段
  // Zone D 柳北现代路灯与连续护栏接管段（彻底消除零碎 3m 旧护栏与旧单臂路灯！）
  if (x >= -805 && x <= -565 && z >= -3985 && z <= -1560) return true;  // 跃进路全段
  if (x >= -375 && x <= -60 && z >= -3985 && z <= -2045) return true;   // 白沙路全段
  if (x >= -305 && x <= 72 && z >= -3885 && z <= -3815) return true;    // 白沙大桥西引道
  if (x >= -3185 && x <= -2050 && z >= -2535 && z <= -2455) return true; // 潭中西路
  if (x >= -1455 && x <= -1115 && z >= -3985 && z <= -2365) return true; // 北雀路
  // Zone E 鱼峰现代路灯与连续机非护栏接管段（彻底消除旧弯臂灯、零碎 3m 旧护栏与重复候车亭！）
  if (x >= -690 && x <= 2490 && z >= 1035 && z <= 1275) return true;     // 屏山大道全段（含北弯 Z=1052）
  if (z >= 790 && z <= 2000) {
    const rjCenterX = z <= 1144
      ? 232.0 + ((z - 800) / 344) * (316.0 - 232.0)
      : 316.0 + ((z - 1144) / 800) * (806.0 - 316.0);
    if (Math.abs(x - rjCenterX) <= 46) return true;                      // 荣军路全段精确折线（消灭零碎旧栏杆！）
  }
  if (x >= -605 && x <= 255 && z >= 830 && z <= 915) return true;        // 驾鹤路
  if (x >= 1220 && x <= 1895 && z >= -475 && z <= 520) return true;      // 蟠龙路
  if (x >= 2350 && x <= 2500 && z >= -365 && z <= 1995) return true;     // 东环南 & 燎原路
  if (x >= 2435 && x <= 4195 && z >= 235 && z <= 1265) return true;      // 西江路
  return false;
}

function isInHedongMagnoliaLampZone(x, z) {
  if (x >= 1350 && x <= 3650) {
    const wcCenterZ = -995.4 + ((x - 1360.5) / 2267.5) * (-187.8);
    if (Math.abs(z - wcCenterZ) <= 26.0) return true;
  }
  if (x >= 1502 && x <= 1568 && z >= -1930 && z <= -995) return true; // 桂中大道白玉兰灯段
  if (x >= 2338 && x <= 2432 && z >= -1925 && z <= -1025) return true; // 东环大道白玉兰灯段
  return false;
}

// 风情港高架平台/下穿车行道矩形（防止自动路边道具穿插上层平台或落入下穿通道）
function isInFengqingElevatedOrUnderpass(x, z) {
  return x >= -566 && x <= -274 && z >= 390 && z <= 478;
}

function isNearHeroCorner(x, z) {
  for (let i = 0; i < HERO_CORNER_EXCLUSIONS.length; i++) {
    const e = HERO_CORNER_EXCLUSIONS[i];
    const dx = x - e.x;
    const dz = z - e.z;
    if (dx * dx + dz * dz < e.r * e.r) return true;
  }
  return false;
}

function chunkCoord(v) {
  return Math.floor(v / CHUNK_SIZE);
}

function makeChunkKey(cx, cz) {
  return `${cx}_${cz}`;
}

function readXYZ(v, out) {
  if (!v) return false;
  if (Array.isArray(v) && v.length >= 3) {
    if (!Number.isFinite(v[0]) || !Number.isFinite(v[2])) return false;
    out.x = v[0];
    out.y = Number.isFinite(v[1]) ? v[1] : 0;
    out.z = v[2];
    return true;
  }
  if (typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.z)) {
    out.x = v.x;
    out.y = Number.isFinite(v.y) ? v.y : 0;
    out.z = v.z;
    return true;
  }
  return false;
}

function createRng(seed = 20260418) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ============================================================================
 * 1. 本地跟随 400 片立体缺口花瓣（StreetSakuraPetals）
 * ============================================================================ */

function createNotchedBauhiniaPetalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.068);
  shape.bezierCurveTo(0.058, -0.030, 0.062, 0.038, 0.026, 0.068);
  shape.lineTo(0, 0.044);
  shape.lineTo(-0.026, 0.068);
  shape.bezierCurveTo(-0.062, 0.038, -0.058, -0.030, 0, -0.068);

  const geo = new THREE.ShapeGeometry(shape, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, (x * x + y * y) * 3.4);
  }
  geo.computeVertexNormals();
  return geo;
}

function createStreetSakuraPetals(materials, outdoorPetalScale) {
  const PETAL_COUNT = 400;
  const BOX_W = 48.0;
  const BOX_H = 14.5;
  const BOX_D = 48.0;

  const petalGeo = createNotchedBauhiniaPetalGeometry();
  const petalMat =
    materials && typeof materials.createAnimeBlossomMaterial === 'function'
      ? materials.createAnimeBlossomMaterial(0xffd6e7, {
          side: THREE.DoubleSide,
          emissiveIntensity: 0.28,
        })
      : new THREE.MeshToonMaterial({
          color: 0xffd6e7,
          emissive: 0x5c243b,
          emissiveIntensity: 0.22,
          side: THREE.DoubleSide,
        });

  const mesh = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT);
  mesh.name = 'StreetSakuraPetals';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.noOutline = true;
  mesh.userData.skipAnimeOutline = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const activeCount = getMapTextureScale() < 0.99 ? 180 : PETAL_COUNT;
  mesh.count = activeCount;

  const rng = createRng(910421);
  const shades = [
    new THREE.Color(0xffe5f0),
    new THREE.Color(0xffc6df),
    new THREE.Color(0xf59ec3),
  ];

  const wx = new Float32Array(PETAL_COUNT);
  const wy = new Float32Array(PETAL_COUNT);
  const wz = new Float32Array(PETAL_COUNT);
  const vx = new Float32Array(PETAL_COUNT);
  const vy = new Float32Array(PETAL_COUNT);
  const vz = new Float32Array(PETAL_COUNT);
  const rx = new Float32Array(PETAL_COUNT);
  const ry = new Float32Array(PETAL_COUNT);
  const rz = new Float32Array(PETAL_COUNT);
  const vrx = new Float32Array(PETAL_COUNT);
  const vry = new Float32Array(PETAL_COUNT);
  const vrz = new Float32Array(PETAL_COUNT);
  const freq = new Float32Array(PETAL_COUNT);
  const amp = new Float32Array(PETAL_COUNT);
  const phase = new Float32Array(PETAL_COUNT);
  const scale = new Float32Array(PETAL_COUNT);

  for (let i = 0; i < PETAL_COUNT; i++) {
    wx[i] = (rng() - 0.5) * BOX_W;
    wy[i] = rng() * BOX_H;
    wz[i] = (rng() - 0.5) * BOX_D;
    vx[i] = 0.42 + rng() * 0.48;
    vy[i] = -(0.34 + rng() * 0.36);
    vz[i] = 0.16 + rng() * 0.26;
    rx[i] = rng() * Math.PI * 2;
    ry[i] = rng() * Math.PI * 2;
    rz[i] = rng() * Math.PI * 2;
    vrx[i] = (rng() - 0.5) * 2.2;
    vry[i] = (rng() - 0.5) * 2.4;
    vrz[i] = (rng() - 0.5) * 1.9;
    freq[i] = 1.1 + rng() * 1.4;
    amp[i] = 0.24 + rng() * 0.36;
    phase[i] = rng() * Math.PI * 2;
    scale[i] = 0.85 + rng() * 0.78;
    mesh.setColorAt(i, shades[i % shades.length]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const matArr = mesh.instanceMatrix.array;
  let accumDt = 0;
  let initialized = false;

  function update(dt, elapsed, fx, fy, fz) {
    if (!mesh.visible) return;
    const count = Math.min(PETAL_COUNT, Math.max(0, Math.floor(mesh.count)));
    if (count <= 0) return;

    // 30Hz（移动端 20Hz）节流并直接写入 4×4 实例矩阵，零 Object3D/Quaternion 中间开销
    accumDt += dt;
    const stepInterval = count <= 200 ? 0.048 : 0.032;
    if (initialized && accumDt < stepInterval) return;
    const stepDt = initialized ? Math.min(0.12, accumDt) : dt;
    accumDt = 0;
    initialized = true;

    const halfW = BOX_W * 0.5;
    const halfD = BOX_D * 0.5;
    const baseY = Number.isFinite(fy) ? fy - 1.2 : 0;

    for (let i = 0; i < count; i++) {
      const ph = elapsed * freq[i] + phase[i];
      const fl = Math.sin(ph) * amp[i];
      wx[i] += (vx[i] + fl * 0.45) * stepDt;
      wy[i] += vy[i] * stepDt;
      wz[i] += (vz[i] + Math.cos(elapsed * freq[i] * 0.8 + phase[i]) * amp[i] * 0.35) * stepDt;

      const ax = (rx[i] += vrx[i] * stepDt);
      const ay = (ry[i] += vry[i] * stepDt);
      const az = (rz[i] += vrz[i] * stepDt);

      let ox = (wx[i] - fx + halfW) % BOX_W;
      if (ox < 0) ox += BOX_W;
      const px = fx + ox - halfW;

      let oz = (wz[i] - fz + halfD) % BOX_D;
      if (oz < 0) oz += BOX_D;
      const pz = fz + oz - halfD;

      let oy = (wy[i] - baseY) % BOX_H;
      if (oy < 0) oy += BOX_H;
      const py = baseY + 0.35 + oy;

      const s = scale[i] * (outdoorPetalScale ? outdoorPetalScale(px, py, pz) : 1);
      const cx = Math.cos(ax), sx = Math.sin(ax);
      const cy = Math.cos(ay), sy = Math.sin(ay);
      const cz = Math.cos(az), sz = Math.sin(az);

      const o = i * 16;
      matArr[o] = cy * cz * s;
      matArr[o + 1] = (sx * sy * cz + cx * sz) * s;
      matArr[o + 2] = (-cx * sy * cz + sx * sz) * s;
      matArr[o + 3] = 0;
      matArr[o + 4] = -cy * sz * s;
      matArr[o + 5] = (-sx * sy * sz + cx * cz) * s;
      matArr[o + 6] = (cx * sy * sz + sx * cz) * s;
      matArr[o + 7] = 0;
      matArr[o + 8] = sy * s;
      matArr[o + 9] = -sx * cy * s;
      matArr[o + 10] = cx * cy * s;
      matArr[o + 11] = 0;
      matArr[o + 12] = px;
      matArr[o + 13] = py;
      matArr[o + 14] = pz;
      matArr[o + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function setTimeOfDay(tod) {
    if (!petalMat || !petalMat.emissive) return;
    if (tod === 'night') {
      petalMat.emissive.setHex(0x3a1c36);
      petalMat.emissiveIntensity = 0.24;
    } else if (tod === 'sunset') {
      petalMat.emissive.setHex(0x6e2b42);
      petalMat.emissiveIntensity = 0.32;
    } else {
      petalMat.emissive.setHex(0x522034);
      petalMat.emissiveIntensity = 0.22;
    }
  }

  function dispose() {
    petalGeo.dispose();
    petalMat.dispose();
  }

  return { mesh, update, setTimeOfDay, dispose };
}

/* ============================================================================
 * 2. 路沿堆积花瓣簇 + 区块安全卸载（保留所有 shared 原型几何与共享材质）
 * ============================================================================ */

let _sharedDriftPetalGeo = null;
function getSharedDriftPetalGeo() {
  if (!_sharedDriftPetalGeo) {
    _sharedDriftPetalGeo = createNotchedBauhiniaPetalGeometry();
    _sharedDriftPetalGeo.userData.shared = true;
  }
  return _sharedDriftPetalGeo;
}

const _sharedDriftPetalMatByLib = new WeakMap();
let _fallbackDriftPetalMat = null;
function getSharedDriftPetalMat(materials) {
  if (materials && typeof materials === 'object') {
    let mat = _sharedDriftPetalMatByLib.get(materials);
    if (!mat) {
      mat =
        typeof materials.createAnimeBlossomMaterial === 'function'
          ? materials.createAnimeBlossomMaterial(0xf7accb, { side: THREE.DoubleSide })
          : new THREE.MeshToonMaterial({ color: 0xf7accb, side: THREE.DoubleSide });
      mat.userData = mat.userData || {};
      mat.userData.shared = true;
      _sharedDriftPetalMatByLib.set(materials, mat);
    }
    return mat;
  }
  if (!_fallbackDriftPetalMat) {
    _fallbackDriftPetalMat = new THREE.MeshToonMaterial({ color: 0xf7accb, side: THREE.DoubleSide });
    _fallbackDriftPetalMat.userData = _fallbackDriftPetalMat.userData || {};
    _fallbackDriftPetalMat.userData.shared = true;
  }
  return _fallbackDriftPetalMat;
}

function createCurbPetalDrifts(centers, baseY, seed, materials) {
  const rng = createRng(seed);
  const points = [];
  for (let c = 0; c < centers.length; c++) {
    const [cx, cz, radius = 2.6, count = 28] = centers[c];
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.35 + Math.pow(rng(), 0.72) * radius;
      points.push({
        x: cx + Math.cos(a) * r,
        y: baseY + 0.025 + rng() * 0.008,
        z: cz + Math.sin(a) * r,
        s: 0.75 + rng() * 0.85,
        rotY: rng() * Math.PI * 2,
      });
    }
  }
  const geo = getSharedDriftPetalGeo();
  const mat = getSharedDriftPetalMat(materials);
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, points.length));
  im.name = 'CurbPetalDrifts';
  im.castShadow = false;
  im.receiveShadow = true;
  im.raycast = () => {};
  im.userData.noOutline = true;
  im.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(-Math.PI * 0.5 + (rng() - 0.5) * 0.12, p.rotY, (rng() - 0.5) * 0.12);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  }
  if (points.length === 0) im.count = 0;
  im.instanceMatrix.needsUpdate = true;
  return im;
}

function collectLibraryMaterialSet(materials) {
  const set = new Set();
  if (materials && materials.materials && typeof materials.materials === 'object') {
    for (const m of Object.values(materials.materials)) {
      if (m) set.add(m);
    }
  }
  return set;
}

function disposeChunkTree(group, libMatSet) {
  const disposedMats = new Set();
  const disposedTexs = new Set();
  const TEX_PROPS = [
    'map',
    'emissiveMap',
    'bumpMap',
    'normalMap',
    'roughnessMap',
    'alphaMap',
    'aoMap',
    'lightMap',
    'metalnessMap',
    'specularMap',
    'displacementMap',
  ];
  group.traverse((obj) => {
    // 释放 InstancedMesh 自身实例矩阵/颜色 GPU 缓冲，但绝不销毁标记 shared 的原型几何
    if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
      obj.dispose();
    }
    if (
      obj.geometry &&
      !obj.geometry.userData?.shared &&
      !obj.geometry.userData?.__lzShared &&
      typeof obj.geometry.dispose === 'function'
    ) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || libMatSet.has(m) || m.userData?.shared || m.userData?.__lzShared || disposedMats.has(m)) continue;
        disposedMats.add(m);
        for (let p = 0; p < TEX_PROPS.length; p++) {
          const tex = m[TEX_PROPS[p]];
          if (tex && tex.isTexture && !tex.userData?.shared && !tex.userData?.__lzShared && !disposedTexs.has(tex)) {
            disposedTexs.add(tex);
            tex.dispose();
          }
        }
        if (typeof m.dispose === 'function') m.dispose();
      }
    }
    if (obj.userData && Array.isArray(obj.userData.disposables)) {
      const list = obj.userData.disposables;
      for (let i = 0; i < list.length; i++) {
        if (typeof list[i] === 'function') {
          try {
            list[i]();
          } catch {
            // ignore disposable cleanup error
          }
        }
      }
      obj.userData.disposables.length = 0;
    }
    if (obj.userData && typeof obj.userData.dispose === 'function') {
      try {
        obj.userData.dispose();
      } catch {
        // ignore child dispose cleanup error
      }
    }
  });
}

function disposeChunkContext(ctx, libMatSet) {
  if (!ctx) return;
  dropRestSpots(ctx.group);
  if (Array.isArray(ctx.disposables)) {
    for (let i = 0; i < ctx.disposables.length; i++) {
      if (typeof ctx.disposables[i] === 'function') {
        try {
          ctx.disposables[i]();
        } catch {
          // ignore ctx disposable cleanup error
        }
      }
    }
    ctx.disposables.length = 0;
  }
  if (ctx.group) {
    disposeChunkTree(ctx.group, libMatSet);
    ctx.group.clear();
  }
  if (typeof ctx.clearRefs === 'function') {
    ctx.clearRefs();
  }
}

/* ============================================================================
 * 3. 全城 6.4km 路边实例化原型适配（优先复用 LiuzhouDioramaAssets.getRoadsideInstancedPrototypes）
 * ============================================================================ */

let _fallbackProtoCache = null;

function applyAnimeTreeUpgrades(proto, materials) {
  if (!proto || proto._animeTreesApplied) return proto;
  const upgraded =
    typeof AnimeFurniture.getAnimeTreeGeometries === 'function' ? AnimeFurniture.getAnimeTreeGeometries() : null;
  if (upgraded) {
    proto.treeTrunkGeo = upgraded.treeTrunkGeo;
    proto.treeBauhiniaCrownGeo = upgraded.treeBauhiniaCrownGeo;
    proto.treeGreenCrownGeo = upgraded.treeGreenCrownGeo;
    if (proto.treeCamphorCrownGeo) proto.treeCamphorCrownGeo = upgraded.treeCamphorCrownGeo;
    if (proto.treeBanyanCrownGeo) proto.treeBanyanCrownGeo = upgraded.treeBanyanCrownGeo;
    if (proto.treeGoldenCrownGeo) proto.treeGoldenCrownGeo = upgraded.treeGoldenCrownGeo;
  }
  // 接入 @ninebot-model 透明镂空日漫树叶材质 + 风吹微摆着色器（安全防呆兼容）
  if (typeof AnimeFurniture.getAnimeTreeMaterials === 'function') {
    const mats = AnimeFurniture.getAnimeTreeMaterials(materials);
    if (mats) {
      if (mats.treeTrunkMat) proto.treeTrunkMat = mats.treeTrunkMat;
      if (mats.treeGreenCrownMat) proto.treeGreenCrownMat = mats.treeGreenCrownMat;
      if (mats.treeBauhiniaCrownMat) proto.treeBauhiniaCrownMat = mats.treeBauhiniaCrownMat;
      if (mats.treeCamphorCrownMat) proto.treeCamphorCrownMat = mats.treeCamphorCrownMat;
      if (mats.treeBanyanCrownMat) proto.treeBanyanCrownMat = mats.treeBanyanCrownMat;
      if (mats.treeGoldenCrownMat) proto.treeGoldenCrownMat = mats.treeGoldenCrownMat;
    }
  }
  proto._animeTreesApplied = true;
  return proto;
}

function resolveRoadsidePrototypes(materials) {
  if (typeof DioramaAssets.getRoadsideInstancedPrototypes === 'function') {
    const raw = DioramaAssets.getRoadsideInstancedPrototypes(materials);
    if (raw) {
      applyAnimeTreeUpgrades(raw, materials);
      // 强制标记所有返回原型几何与材质为 shared，防止区块卸载时误销毁
      for (const val of Object.values(raw)) {
        if (val && typeof val === 'object') {
          if (val.isBufferGeometry) {
            val.userData = val.userData || {};
            val.userData.shared = true;
          } else if (val.isMaterial) {
            val.userData = val.userData || {};
            val.userData.shared = true;
          }
        }
      }
      return raw;
    }
  }

  // 轻量兜底原型（仅在孤立单测或资产工厂尚未导出时使用）
  if (_fallbackProtoCache) return _fallbackProtoCache;
  const markShared = (o) => {
    o.userData = o.userData || {};
    o.userData.shared = true;
    return o;
  };
  const drainChannelGeo = markShared(new THREE.BoxGeometry(0.46, 0.03, 1.05));
  drainChannelGeo.translate(0, 0.015, 0);
  const drainGrateGeo = markShared(new THREE.BoxGeometry(0.36, 0.04, 0.92));
  drainGrateGeo.translate(0, 0.025, 0);
  const trashBodyGeo = markShared(new THREE.BoxGeometry(1.18, 0.88, 0.46));
  trashBodyGeo.translate(0, 0.44, 0);
  const trashAccentGeo = markShared(new THREE.BoxGeometry(1.12, 0.20, 0.48));
  trashAccentGeo.translate(0, 0.78, 0);
  const treeCurbGeo = markShared(new THREE.BoxGeometry(1.45, 0.14, 1.45));
  treeCurbGeo.translate(0, 0.07, 0);
  const fallbackAnimeTrees =
    typeof AnimeFurniture.getAnimeTreeGeometries === 'function' ? AnimeFurniture.getAnimeTreeGeometries() : null;
  const fallbackAnimeTreeMats =
    typeof AnimeFurniture.getAnimeTreeMaterials === 'function' ? AnimeFurniture.getAnimeTreeMaterials(materials) : null;
  const fallbackCardSpecs = [
    [0, 4.95, 0, 2.8, 2.3, 0.35, 0.2, 0.28],
    [1.4, 4.45, 0.6, 2.3, 1.9, -0.15, 1.1, 0.25],
    [-1.4, 4.45, -0.6, 2.3, 1.9, -0.15, 2.4, 0.25],
    [0.6, 4.50, -1.4, 2.3, 1.9, 0.10, 3.8, 0.25],
    [-0.6, 4.50, 1.4, 2.3, 1.9, 0.10, 5.1, 0.25],
  ];
  const treeTrunkGeo =
    fallbackAnimeTrees?.treeTrunkGeo ||
    (() => {
      const g = markShared(new THREE.CylinderGeometry(0.16, 0.28, 3.45, 6));
      g.translate(0, 1.725, 0);
      return g;
    })();
  const treeBauhiniaCrownGeo =
    fallbackAnimeTrees?.treeBauhiniaCrownGeo ||
    AnimeFurniture.buildCutoutAnimeFoliageClusterGeo(
      'Fallback_BauhiniaCutoutCrown',
      fallbackCardSpecs,
      4.55,
      [0xfff8fb, 0xffe4f0, 0xefc2db],
      0.5
    );
  const treeGreenCrownGeo =
    fallbackAnimeTrees?.treeGreenCrownGeo ||
    AnimeFurniture.buildCutoutAnimeFoliageClusterGeo(
      'Fallback_GreenCutoutCrown',
      fallbackCardSpecs,
      4.65,
      [0xb6e682, 0x6cb86e, 0x3e7e60],
      1.7
    );
  const lampPoleGeo = markShared(new THREE.CylinderGeometry(0.055, 0.11, 5.65, 6));
  lampPoleGeo.translate(0, 2.825, 0);
  const lampGlowGeo = markShared(new THREE.SphereGeometry(0.18, 8, 6));
  lampGlowGeo.translate(0, 5.26, 0.96);

  const mkToon = (hex) =>
    markShared(
      materials && typeof materials.createAnimeToonMaterial === 'function'
        ? materials.createAnimeToonMaterial(hex)
        : new THREE.MeshToonMaterial({ color: hex })
    );
  const mkMetal = (hex) =>
    markShared(
      materials && typeof materials.createAnimeMetalMaterial === 'function'
        ? materials.createAnimeMetalMaterial(hex)
        : new THREE.MeshToonMaterial({ color: hex })
    );
  const mkBlossom = (hex) =>
    markShared(
      materials && typeof materials.createAnimeBlossomMaterial === 'function'
        ? materials.createAnimeBlossomMaterial(hex)
        : new THREE.MeshToonMaterial({ color: hex })
    );

  _fallbackProtoCache = {
    drainChannelGeo,
    drainGrateGeo,
    drainChannelMat: mkToon(0xb8b5ae),
    drainGrateMat: mkMetal(0x56606b),
    trashBodyGeo,
    trashAccentGeo,
    trashBodyMat: mkToon(0xe8e5dc),
    trashAccentMat: mkToon(0x4b9e66),
    treeCurbGeo,
    treeCurbMat: mkToon(0xd4cdc0),
    treeTrunkGeo,
    treeTrunkMat: fallbackAnimeTreeMats?.treeTrunkMat || mkToon(0x695040),
    treeBauhiniaCrownGeo,
    treeBauhiniaCrownMat: fallbackAnimeTreeMats?.treeBauhiniaCrownMat || mkBlossom(0xffd6e8),
    treeGreenCrownGeo,
    treeGreenCrownMat: fallbackAnimeTreeMats?.treeGreenCrownMat || mkToon(0x76c95b),
    lampPoleGeo,
    lampGlowGeo,
    lampPoleMat: mkMetal(0x36404a),
    lampGlowMat: markShared(
      new THREE.MeshToonMaterial({
        color: 0xfff2cc,
        emissive: 0xffc864,
        emissiveIntensity: 0.25,
      })
    ),
  };
  applyAnimeTreeUpgrades(_fallbackProtoCache, materials);
  return _fallbackProtoCache;
}

/* ============================================================================
 * 4. 全城 6.4km 地面道路轻量化路边采样索引器（启动 <30ms，0 Mesh）
 * ============================================================================ */

const DEFAULT_ROAD_HALF_WIDTH = {
  motorway: 8.8,
  trunk: 8.2,
  primary: 7.2,
  secondary: 5.6,
  tertiary: 4.5,
  residential: 3.5,
  unclassified: 3.6,
};

function getRoadHalfWidth(road) {
  if (Number.isFinite(road.width) && road.width > 1.5) {
    return road.width * 0.5;
  }
  return DEFAULT_ROAD_HALF_WIDTH[road.kind] || 4.5;
}

function getRoadPoints(road) {
  if (Array.isArray(road.points) && road.points.length >= 2) return road.points;
  if (Array.isArray(road.path) && road.path.length >= 2) return road.path;
  return null;
}

function getPtXZ(pt) {
  if (Array.isArray(pt)) return [pt[0], pt[1]];
  if (pt && typeof pt === 'object') return [pt.x, pt.z !== undefined ? pt.z : pt.y];
  return [NaN, NaN];
}

function createElevatedTreeGuard(roadShared, guard) {
  const viaductFootprint = roadShared && roadShared.viaductFootprint ? roadShared.viaductFootprint : null;
  const approachRuns = roadShared && Array.isArray(roadShared.approachRuns) ? roadShared.approachRuns : [];

  return function isTreeBlockedByElevated(x, z, viaductMargin = 4.2, approachMargin = 4.5) {
    if (
      guard &&
      typeof guard.isBlockedByElevatedTreeClearance === 'function' &&
      guard.isBlockedByElevatedTreeClearance(x, z, viaductMargin, approachMargin)
    ) {
      return true;
    }
    if (
      viaductFootprint &&
      typeof viaductFootprint.clearanceToOther === 'function' &&
      viaductFootprint.clearanceToOther(x, z, -1, -999, 1, Math.max(8, viaductMargin + 4)) < viaductMargin
    ) {
      return true;
    }
    if (nearApproach(approachRuns, x, z, approachMargin)) return true;
    if (guard && typeof guard.elevatedClearance === 'function' && guard.elevatedClearance(x, z, 16) < viaductMargin) {
      return true;
    }
    return false;
  };
}

function* buildCityRoadsideChunkIndex(geometryData, mapCtx, roadShared, guard) {
  const chunkBuckets = new Map(); // chunkKey -> { cx, cz, drains:[], trashBins:[], bauhiniaTrees:[], greenTrees:[], lamps:[] }
  const isTreeBlockedByElevated = createElevatedTreeGuard(roadShared, guard);

  const rawRoads =
    roadShared && Array.isArray(roadShared.surfaceRoads) && roadShared.surfaceRoads.length > 0
      ? roadShared.surfaceRoads
      : (geometryData && Array.isArray(geometryData.roads) ? geometryData.roads : []);

  if (rawRoads.length === 0) return chunkBuckets;

  const endGrid = roadShared && roadShared.groundEndGrid ? roadShared.groundEndGrid : null;
  const isUnderCover =
    roadShared && typeof roadShared.isUnderFengqingCover === 'function'
      ? roadShared.isUnderFengqingCover
      : null;

  // 构建 O(1) 路口空间哈希表（避开交叉口中心与斑马线区）
  const junctionGrid = new Map();
  const JUNC_CELL = 16;
  if (roadShared && Array.isArray(roadShared.junctions)) {
    for (let i = 0; i < roadShared.junctions.length; i++) {
      const j = roadShared.junctions[i];
      const [jx, jz] = getPtXZ(j);
      if (!Number.isFinite(jx) || !Number.isFinite(jz)) continue;
      const key = `${Math.floor(jx / JUNC_CELL)},${Math.floor(jz / JUNC_CELL)}`;
      let arr = junctionGrid.get(key);
      if (!arr) {
        arr = [];
        junctionGrid.set(key, arr);
      }
      arr.push(jx, jz);
    }
  }
  function isNearJunction(x, z, rSq) {
    if (junctionGrid.size === 0) return false;
    const gx = Math.floor(x / JUNC_CELL);
    const gz = Math.floor(z / JUNC_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = junctionGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let k = 0; k < arr.length; k += 2) {
          const ddx = arr[k] - x;
          const ddz = arr[k + 1] - z;
          if (ddx * ddx + ddz * ddz < rSq) return true;
        }
      }
    }
    return false;
  }

  function getBucket(x, z) {
    const cx = chunkCoord(x);
    const cz = chunkCoord(z);
    const key = makeChunkKey(cx, cz);
    let b = chunkBuckets.get(key);
    if (!b) {
      b = { cx, cz, drains: [], trashBins: [], bauhiniaTrees: [], greenTrees: [], lamps: [], props: [] };
      chunkBuckets.set(key, b);
    }
    return b;
  }

  // 轻量空间去重表（先判重再做昂贵碰撞查询，启动速度提升 10× 至 <30ms）
  const treeCells = new Set();
  const trashCells = new Set();
  const lampCells = new Set();
  const drainCells = new Set();

  function hasCell(set, x, z, cellSize) {
    return set.has(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
  }
  function markCell(set, x, z, cellSize) {
    set.add(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
  }

  const ALLOWED_KINDS = new Set([
    'trunk',
    'primary',
    'secondary',
    'tertiary',
    'residential',
    'unclassified',
  ]);

  const sampleGroundY = (x, z) => {
    if (guard && typeof guard.sampleGroundY === 'function') {
      const h = guard.sampleGroundY(x, z);
      if (Number.isFinite(h)) return h;
    }
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return 0;
  };

  for (let r = 0; r < rawRoads.length; r++) {
    if (r % 64 === 0) yield;
    const road = rawRoads[r];
    if (!road) continue;
    if (road.bridge || road.tunnel || road.viaduct || road.elevated) continue;
    if (Number.isFinite(road.layer) && road.layer !== 0) continue;
    if (road.kind && !ALLOWED_KINDS.has(road.kind)) continue;

    const pts = getRoadPoints(road);
    if (!pts || pts.length < 2) continue;

    const yDeckArr = Array.isArray(road.yDeck) && road.yDeck.length === pts.length ? road.yDeck : null;
    const halfW = getRoadHalfWidth(road);
    const curbW = Number.isFinite(road.curbW) ? road.curbW : 0.25;
    const curbH = road.hasSidewalk && Number.isFinite(road.curbH) ? road.curbH : 0.0;
    const sidewalkW = road.hasSidewalk && Number.isFinite(road.sidewalkW) ? road.sidewalkW : 2.2;
    const isMajor = road.kind === 'trunk' || road.kind === 'primary' || road.kind === 'secondary';
    const isResidential = road.kind === 'residential' || road.kind === 'unclassified';

    // 步进抽取稀疏控制点（surfaceRoads 已按 ~2m 细分，步长 ~6m 可提速 3× 且保持精度）
    const stride = pts.length > 24 ? 3 : 1;
    let totalLen = 0;
    for (let i = stride; i < pts.length; i += stride) {
      const [x0, z0] = getPtXZ(pts[i - stride]);
      const [x1, z1] = getPtXZ(pts[i]);
      totalLen += Math.hypot(x1 - x0, z1 - z0);
    }
    if (!Number.isFinite(totalLen) || totalLen < 26) continue;

    const drainStep = isMajor ? 24 : 32;
    const trashStep = isMajor ? 68 : 96;
    const treeStep = isMajor ? 30 : 40;
    const lampStep = isMajor ? 44 : 64;
    const propStep = isMajor ? 20 : 30;
    const PROP_RHYTHM = ['planter', 'bench', 'planter', 'bench', 'bollards'];

    const sides = isResidential ? [1] : [-1, 1];
    for (let sIdx = 0; sIdx < sides.length; sIdx++) {
      const side = sides[sIdx];
      let nextDrain = 14 + (side > 0 ? 0 : drainStep * 0.5);
      let nextTrash = 20 + (side > 0 ? 0 : trashStep * 0.48);
      let nextTree = 16 + (side > 0 ? 0 : treeStep * 0.45);
      let nextLamp = 24 + (side > 0 ? 0 : lampStep * 0.5);
      let nextProp = 11 + (side > 0 ? 0 : propStep * 0.5);
      let propIdx = side > 0 ? 0 : 2;

      let accum = 0;
      const maxValidDist = totalLen - 12;

      for (let i = stride; i < pts.length; i += stride) {
        const i0 = i - stride;
        const [x0, z0] = getPtXZ(pts[i0]);
        const [x1, z1] = getPtXZ(pts[i]);
        const dx = x1 - x0;
        const dz = z1 - z0;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1.0) continue;

        const tx = dx / segLen;
        const tz = dz / segLen;
        const nx = -tz;
        const nz = tx;
        const segStart = accum;
        const segEnd = accum + segLen;
        const y0 = yDeckArr ? yDeckArr[i0] : NaN;
        const y1 = yDeckArr ? yDeckArr[i] : NaN;

        // 1) 路沿排水道铁箅子（每 ~24m，精准贴沥青路沿 yDeck + 0.025m，不排除示范街角外侧车道）
        while (nextDrain <= segEnd && nextDrain <= maxValidDist) {
          const t = (nextDrain - segStart) / segLen;
          const cx = x0 + dx * t;
          const cz = z0 + dz * t;
          const offset = Math.max(1.8, halfW - 0.32);
          const px = cx + nx * side * offset;
          const pz = cz + nz * side * offset;

          if (
            !hasCell(drainCells, px, pz, 12) &&
            isInsidePlinth(px, pz, -22) &&
            !isInFengqingElevatedOrUnderpass(px, pz) &&
            !isInCoreAxisMedianOrSkybridgeGuard(px, pz) &&
            !isInCoreAxisMuseumForecourt(px, pz) &&
            !(isUnderCover && isUnderCover(px, pz)) &&
            !isNearJunction(px, pz, 100) &&
            (!endGrid || !endGrid.hasNear(px, pz, 8.5))
          ) {
            markCell(drainCells, px, pz, 12);
            const roadY = Number.isFinite(y0) && Number.isFinite(y1) ? y0 + (y1 - y0) * t : NaN;
            const yaw = Math.atan2(tx, tz) + (side < 0 ? Math.PI : 0);
            getBucket(px, pz).drains.push({ x: px, y: roadY, z: pz, yaw, scale: 1, roadId: Number.isFinite(road.id) ? road.id : -1 });
          }
          nextDrain += drainStep;
        }

        // 2) 人行道外侧三分类垃圾桶（每 ~68m，启动仅存候选点，入窗时做精准碰撞校验）
        while (nextTrash <= segEnd && nextTrash <= maxValidDist) {
          const t = (nextTrash - segStart) / segLen;
          const cx = x0 + dx * t;
          const cz = z0 + dz * t;
          const offset = halfW + curbW + Math.min(1.45, Math.max(0.85, sidewalkW * 0.50));
          const px = cx + nx * side * offset;
          const pz = cz + nz * side * offset;

          if (
            !hasCell(trashCells, px, pz, 18) &&
            isInsidePlinth(px, pz, -24) &&
            !isInSelfLandscapedZone(px, pz) &&
            !isInFengqingElevatedOrUnderpass(px, pz) &&
            !isInCoreAxisMedianOrSkybridgeGuard(px, pz) &&
            !isInCoreAxisMuseumForecourt(px, pz) &&
            !(isUnderCover && isUnderCover(px, pz)) &&
            !isNearHeroCorner(px, pz) &&
            !isNearJunction(px, pz, 121) &&
            (!endGrid || !endGrid.hasNear(px, pz, 10.0))
          ) {
            markCell(trashCells, px, pz, 18);
            const baseY = Number.isFinite(y0) && Number.isFinite(y1) ? y0 + (y1 - y0) * t + curbH : NaN;
            const yaw = Math.atan2(-nx * side, -nz * side);
            getBucket(px, pz).trashBins.push({ x: px, y: baseY, z: pz, yaw, scale: 1, curbH });
          }
          nextTrash += trashStep;
        }

        // 3) 人行道减面立体三渲二行道树（每 ~30m，洋紫荆粉花树与南国翠绿树交替错落）
        while (nextTree <= segEnd && nextTree <= maxValidDist) {
          const t = (nextTree - segStart) / segLen;
          const cx = x0 + dx * t;
          const cz = z0 + dz * t;
          const offset = halfW + curbW + Math.min(1.95, Math.max(1.25, sidewalkW * 0.65));
          const originalX = cx + nx * side * offset;
          const originalZ = cz + nz * side * offset;
          const planting = bayviewPlanting(originalX, originalZ, true);
          const px = planting?.x ?? originalX;
          const pz = planting?.z ?? originalZ;

          if (
            !hasCell(treeCells, px, pz, 16) &&
            isInsidePlinth(px, pz, -24) &&
            !isInFengqingElevatedOrUnderpass(px, pz) &&
            !isInCoreAxisMedianOrSkybridgeGuard(px, pz) &&
            !isInCoreAxisMuseumForecourt(px, pz) &&
            !(isUnderCover && isUnderCover(px, pz)) &&
            !isTreeBlockedByElevated(px, pz) &&
            !isNearHeroCorner(px, pz) &&
            !isNearJunction(px, pz, 144) &&
            (!endGrid || !endGrid.hasNear(px, pz, 11.5))
          ) {
            markCell(treeCells, px, pz, 16);
            const baseY = Number.isFinite(y0) && Number.isFinite(y1) ? y0 + (y1 - y0) * t + curbH : NaN;
            const h = hash2D(Math.round(px * 0.5), Math.round(pz * 0.5));
            const scale = 0.92 + h * 0.24;
            const yaw = h * Math.PI * 2;
            const species = pickTreeSpecies(px, pz, hash2D(Math.round(px * 0.31) + 7, Math.round(pz * 0.31) - 13));
            const bucket = getBucket(px, pz);
            if (species === 'bauhinia') {
              bucket.bauhiniaTrees.push({ x: px, y: baseY, z: pz, yaw, scale, curbH });
            } else {
              bucket.greenTrees.push({ x: px, y: baseY, z: pz, yaw, scale, curbH, species });
            }
          }
          nextTree += treeStep;
        }

        // 4) 人行道复古弯臂路灯（每 ~44m）
        while (nextLamp <= segEnd && nextLamp <= maxValidDist) {
          const t = (nextLamp - segStart) / segLen;
          const cx = x0 + dx * t;
          const cz = z0 + dz * t;
          const offset = halfW + curbW + Math.min(1.25, Math.max(0.65, sidewalkW * 0.42));
          const px = cx + nx * side * offset;
          const pz = cz + nz * side * offset;

          if (
            !hasCell(lampCells, px, pz, 18) &&
            isInsidePlinth(px, pz, -24) &&
            !isInFengqingElevatedOrUnderpass(px, pz) &&
            !isInCoreAxisMedianOrSkybridgeGuard(px, pz) &&
            !isInCoreAxisMuseumForecourt(px, pz) &&
            !isInHedongMagnoliaLampZone(px, pz) &&
            !isInLiunanModernRoadZone(px, pz) &&
            !(isUnderCover && isUnderCover(px, pz)) &&
            !isNearHeroCorner(px, pz) &&
            !isNearJunction(px, pz, 110) &&
            (!endGrid || !endGrid.hasNear(px, pz, 9.5))
          ) {
            markCell(lampCells, px, pz, 18);
            const baseY = Number.isFinite(y0) && Number.isFinite(y1) ? y0 + (y1 - y0) * t + curbH : NaN;
            const yaw = Math.atan2(-nx * side, -nz * side);
            getBucket(px, pz).lamps.push({ x: px, y: baseY, z: pz, yaw, scale: 1, curbH });
          }
          nextLamp += lampStep;
        }

        // 5) 街景物件：人行道外沿的休息区（花箱 / 长椅 / 矮柱按节奏交替，长椅面朝马路）
        while (nextProp <= segEnd && nextProp <= maxValidDist) {
          const t = (nextProp - segStart) / segLen;
          const cx = x0 + dx * t;
          const cz = z0 + dz * t;
          const offset = halfW + curbW + sidewalkW + 0.95;
          const px = cx + nx * side * offset;
          const pz = cz + nz * side * offset;
          const type = PROP_RHYTHM[propIdx % PROP_RHYTHM.length];
          propIdx++;
          if (
            isInsidePlinth(px, pz, -24) &&
            !isInFengqingElevatedOrUnderpass(px, pz) &&
            !isInCoreAxisMedianOrSkybridgeGuard(px, pz) &&
            !isInCoreAxisMuseumForecourt(px, pz) &&
            !(isUnderCover && isUnderCover(px, pz)) &&
            !isNearHeroCorner(px, pz) &&
            !isNearJunction(px, pz, 196) &&
            (!endGrid || !endGrid.hasNear(px, pz, 12.0))
          ) {
            const yaw = Math.atan2(-nx * side, -nz * side);
            getBucket(px, pz).props.push({ type, x: px, y: NaN, z: pz, yaw, scale: 1, curbH: 0 });
          }
          nextProp += propStep;
        }

        accum = segEnd;
      }
    }
  }

  return chunkBuckets;
}

/* ============================================================================
 * 5. 区块上下文：实例化构建 + 动画句柄采集 + 昼/暮/夜联动
 * ============================================================================ */

const _instDummy = new THREE.Object3D();

function makeInstancedLayer(name, geo, mat, list, opts = {}) {
  if (!geo || !mat || !Array.isArray(list) || list.length === 0) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  im.name = name;
  im.castShadow = Boolean(opts.castShadow);
  im.receiveShadow = Boolean(opts.receiveShadow);
  im.raycast = () => {};
  if (opts.skipAnimeOutline) {
    im.userData.skipAnimeOutline = true;
    im.userData.noOutline = true;
  }

  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    _instDummy.position.set(p.x, p.y, p.z);
    _instDummy.rotation.set(0, p.yaw || 0, 0);
    const sc = Number.isFinite(p.scale) ? p.scale : 1;
    _instDummy.scale.set(sc, sc, sc);
    _instDummy.updateMatrix();
    im.setMatrixAt(i, _instDummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

// 空地景观组团：在路与楼之间的大片空地上撒“树岛 + 长椅 / 花箱组”，让广场不再空荡。
// 只撒在普通城市空地与小区内部；学校/公园/医院/车站/政府/商场/广场等功能区与公园绿地、独立球场一律避开。
// 空地组团的片区主题：[组团类型, 权重]
const PLAZA_THEMES = {
  garden: [['treeIsland', 0.28], ['lawn', 0.34], ['planters', 0.14], ['treeSeat', 0.14], ['benches', 0.1]],
  cafe: [['cafe', 0.4], ['treeSeat', 0.2], ['planters', 0.14], ['lawn', 0.14], ['treeIsland', 0.12]],
  civic: [['treeSeat', 0.3], ['sculpture', 0.1], ['pavilion', 0.07], ['lawn', 0.21], ['treeIsland', 0.2], ['benches', 0.12]],
};

function* addPlazaScatter(chunkBuckets, geometryData, urbanData) {
  const SPACING = 12;
  const polys = [];
  const addPoly = (ring) => {
    if (!Array.isArray(ring) || ring.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    polys.push({ ring, minX: minX - 4, maxX: maxX + 4, minZ: minZ - 4, maxZ: maxZ + 4 });
  };
  for (const d of (urbanData && urbanData.districts) || []) {
    if (d.cat !== 'residential') addPoly(d.ring);
  }
  for (const p of (geometryData && geometryData.parks) || []) {
    for (const ring of p.rings || []) addPoly(ring);
  }
  for (const pt of (urbanData && urbanData.standalonePitches) || []) {
    const r = Math.max(pt.w, pt.d) * 0.6 + 4;
    addPoly([[pt.cx - r, pt.cz - r], [pt.cx + r, pt.cz - r], [pt.cx + r, pt.cz + r], [pt.cx - r, pt.cz + r]]);
  }
  const polygonsAt = createStaticBoundsIndex(polys, 200);
  const inPoly = (x, z, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
    }
    return inside;
  };
  const excluded = (x, z) => {
    for (const poly of polygonsAt(x, z)) {
      if (x < poly.minX || x > poly.maxX || z < poly.minZ || z > poly.maxZ) continue;
      if (inPoly(x, z, poly.ring)) return true;
    }
    return false;
  };

  // 组团之间的间距：按各类组团实际占地（含树冠）半径，太近的后者放弃，避免树冠压凉亭、伞面互相穿插
  const FOOT = { treeIsland: 3.0, treeSeat: 3.0, lawn: 3.2, planters: 2.6, benches: 1.6, cafe: 4.0, sculpture: 3.2, pavilion: 3.0 };
  const PC = 16;
  // 12 米格距、每个候选点最多偏移 4 米。只需检索固定的九宫格，
  // 一圈空边界允许无分支读相邻格。按坐标直接寻址避免大量临时字符串。
  const col0 = Math.floor(PLINTH_BOUNDS.minX / PC) - 1;
  const row0 = Math.floor(PLINTH_BOUNDS.minZ / PC) - 1;
  const rows = Math.ceil(PLINTH_BOUNDS.maxZ / PC) - row0 + 2;
  const cols = Math.ceil(PLINTH_BOUNDS.maxX / PC) - col0 + 2;
  const placed = new Array(rows * cols);
  const cellAt = (x, z) => (Math.floor(x / PC) - col0) * rows + Math.floor(z / PC) - row0;
  const tooClose = (x, z, r) => {
    const center = cellAt(x, z);
    for (let col = center - rows; col <= center + rows; col += rows) {
      for (let k = col - 1; k <= col + 1; k++) {
        for (let q = placed[k]; q; q = q.next) {
          const limit = (q.r + r) * 0.85;
          if (Math.abs(q.x - x) < limit && Math.hypot(q.x - x, q.z - z) < limit) return true;
        }
      }
    }
    return false;
  };
  const markPlaced = (x, z, r) => {
    const k = cellAt(x, z);
    placed[k] = { x, z, r, next: placed[k] };
  };

  const b = PLINTH_BOUNDS;
  for (let gx = Math.ceil(b.minX / SPACING); gx * SPACING <= b.maxX; gx++) {
    if (gx % 32 === 0) yield;
    for (let gz = Math.ceil(b.minZ / SPACING); gz * SPACING <= b.maxZ; gz++) {
      const h1 = hash2D(gx * 3 + 11, gz * 5 - 7);
      if (h1 > 0.58) continue; // 留白：不是每个格子都放东西
      const h2 = hash2D(gx * 7 - 3, gz * 2 + 19);
      const h3 = hash2D(gx + 101, gz - 57);
      const x = gx * SPACING + (h2 - 0.5) * 8;
      const z = gz * SPACING + (h3 - 0.5) * 8;
      if (!isInsidePlinth(x, z, -30)) continue;
      if (isNearHeroCorner(x, z)) continue;
      if (excluded(x, z)) continue;
      const cx = chunkCoord(x);
      const cz = chunkCoord(z);
      const key = makeChunkKey(cx, cz);
      let bucket = chunkBuckets.get(key);
      if (!bucket) {
        bucket = { cx, cz, drains: [], trashBins: [], bauhiniaTrees: [], greenTrees: [], lamps: [], props: [] };
        chunkBuckets.set(key, bucket);
      }
      if (!bucket.plaza) bucket.plaza = [];
      // 片区主题：约 90m 一片，同一片区风格统一，相邻片区不同
      const zh = hash2D(Math.floor(x / 90) + 311, Math.floor(z / 90) - 173);
      const theme = zh < 0.4 ? PLAZA_THEMES.garden : zh < 0.7 ? PLAZA_THEMES.cafe : PLAZA_THEMES.civic;
      const u = h1 / 0.58;
      let acc = 0;
      let kind = theme[theme.length - 1][0];
      for (const [k, w] of theme) {
        acc += w;
        if (u < acc) {
          kind = k;
          break;
        }
      }
      const fr = FOOT[kind] || 2.6;
      if (tooClose(x, z, fr)) continue;
      markPlaced(x, z, fr);
      bucket.plaza.push({ kind, x, z, yaw: h2 * Math.PI * 2, seed: h3 });
    }
  }
}

// 行道树种：城中核心轴严格贴合 VR 实景（解放北路/博物馆/滨江东路浓荫榕樟为主，八一路点缀粉花洋紫荆），其余路段每 70m 一段统一树种
function pickTreeSpecies(x, z, h) {
  if (x >= -640 && x <= -90 && z >= -870 && z <= -325) {
    if (h < 0.06) return 'bauhinia';
    if (h < 0.52) return 'banyan';
    if (h < 0.90) return 'camphor';
    return 'green';
  }
  if (x >= -820 && x < -640 && z >= -820 && z <= -325) {
    if (h < 0.34) return 'bauhinia';
    if (h < 0.68) return 'camphor';
    return 'banyan';
  }
  if (x >= 260 && x <= 450 && z >= -1120 && z <= -540) {
    return h < 0.52 ? 'banyan' : 'camphor';
  }
  if (h < 0.15) return 'bauhinia';
  const r = hash2D(Math.floor(x / 70) + 5, Math.floor(z / 70) - 9);
  if (r < 0.26) return 'bauhinia';
  if (r < 0.46) return 'camphor';
  if (r < 0.64) return 'banyan';
  if (r < 0.8) return 'green';
  if (r < 0.9) return 'golden';
  return 'palm';
}

// 滨江步道：沿主江岸线每 9m 一个位置，垂柳 / 面江长椅（+花箱）/ 垂柳 循环，每 27m 一盏路灯。
// 交给空地组团流程展开：有空地图时按真实净空与可站立高度落位（桥、地标平台、道路自动避开）。
function addRiversidePromenade(chunkBuckets, geometryData, mapCtx) {
  const river = geometryData && geometryData.waters && geometryData.waters[0];
  if (!river || !river.rings || !mapCtx || typeof mapCtx.isInRiver !== 'function') return;
  const STEP = 9;
  const getBucket = (x, z) => {
    const cx = chunkCoord(x);
    const cz = chunkCoord(z);
    const key = makeChunkKey(cx, cz);
    let b = chunkBuckets.get(key);
    if (!b) {
      b = { cx, cz, drains: [], trashBins: [], bauhiniaTrees: [], greenTrees: [], lamps: [], props: [] };
      chunkBuckets.set(key, b);
    }
    if (!b.plaza) b.plaza = [];
    return b;
  };
  for (let rIdx = 0; rIdx < river.rings.length; rIdx++) {
    // 萝卜洲（rIdx === 2）由 luobozhou-sunset-bar 接管海岛自然沙滩与景观，跳过市政滨江长椅/柳树/花箱
    if (rIdx === 2) continue;
    const ring = river.rings[rIdx];
    if (!ring || ring.length < 3) continue;
    let acc = 0;
    let slot = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const tx = dx / len;
      const tz = dz / len;
      let wx = -tz;
      let wz = tx;
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      if (!mapCtx.isInRiver(mx + wx * 2.5, mz + wz * 2.5)) {
        wx = -wx;
        wz = -wz;
      }
      const yawToRiver = Math.atan2(wx, wz);
      while (acc <= len) {
        const bx = a[0] + tx * acc;
        const bz = a[1] + tz * acc;
        if (isInsidePlinth(bx, bz, -20)) {
          const k = slot % 3;
          const at = (off) => [bx - wx * off, bz - wz * off];
          if (k === 0 || k === 2) {
            const [x, z] = at(4.9);
            getBucket(x, z).plaza.push({ kind: 'riverWillow', x, z, yaw: yawToRiver + slot, seed: hash2D(slot, i) });
          } else {
            const [x, z] = at(2.7);
            getBucket(x, z).plaza.push({ kind: 'riverBench', x, z, yaw: yawToRiver, seed: hash2D(i, slot), tx, tz, wx, wz, lamp: slot % 6 === 1 });
          }
        }
        slot++;
        acc += STEP;
      }
      acc -= len;
    }
  }
}

const PLAZA_OPEN_NEED = Object.freeze({
  riverWillow: 1.6,
  riverBench: 1.0,
  treeIsland: 3.4,
  lawn: 3.6,
  planters: 3.0,
  benches: 2.4,
  treeSeat: 3.0,
  cafe: 4.2,
  sculpture: 3.4,
  pavilion: 4.4,
});

const PROP_CLEAR_MAP = Object.freeze({
  bench: 1.1,
  planter: 1.3,
  bollards: 1.6,
  lawnBed: 3.2,
  treeBed: 1.8,
  treeSeat: 1.6,
  cafeRed: 1.7,
  cafeTeal: 1.7,
  sculpture: 1.2,
  pavilion: 2.4,
});

const PROP_OBB_HALF_MAP = Object.freeze({
  bench: [0.95, 0.30],
  planter: [1.13, 0.38],
  bollards: [1.50, 0.14],
  lawnBed: [2.80, 1.40],
  treeBed: [1.70, 1.70],
  treeSeat: [1.45, 1.45],
  cafeRed: [1.55, 1.55],
  cafeTeal: [1.55, 1.55],
  sculpture: [0.80, 1.25],
  pavilion: [1.85, 1.85],
});

function expandPlazaCandidateIntoBucket(g, bucket, mask) {
  const c = Math.cos(g.yaw);
  const sN = Math.sin(g.yaw);
  const hasMask = Boolean(mask);
  const surfY = (px, pz) => (hasMask ? mask.surfYAt(px, pz) : NaN);
  if (g.kind === 'treeIsland') {
    const gy = surfY(g.x, g.z);
    const t = { x: g.x, y: gy, z: g.z, yaw: g.yaw, scale: 0.95 + g.seed * 0.3, curbH: 0, masked: hasMask };
    const sp = pickTreeSpecies(g.x, g.z, g.seed);
    if (sp === 'bauhinia') bucket.bauhiniaTrees.push(t);
    else bucket.greenTrees.push({ ...t, species: sp });
    bucket.props.push({ type: 'treeBed', x: g.x, y: gy, z: g.z, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    for (const sgn of [1, -1]) {
      const px = g.x + sN * 1.9 * sgn;
      const pz = g.z + c * 1.9 * sgn;
      bucket.props.push({ type: 'bench', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw + (sgn > 0 ? 0 : Math.PI), scale: 1, curbH: 0, masked: hasMask });
    }
  } else if (g.kind === 'riverWillow') {
    const gy = surfY(g.x, g.z);
    bucket.greenTrees.push({ x: g.x, y: gy, z: g.z, yaw: g.yaw, scale: 0.95 + g.seed * 0.2, curbH: 0, masked: hasMask, species: 'willow' });
  } else if (g.kind === 'riverBench') {
    const px = g.x;
    const pz = g.z;
    bucket.props.push({ type: 'bench', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    if (g.seed < 0.5) {
      const qx = g.x + g.tx * 2.2 - g.wx * 0.1;
      const qz = g.z + g.tz * 2.2 - g.wz * 0.1;
      bucket.props.push({ type: 'planter', x: qx, y: surfY(qx, qz), z: qz, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    }
    if (g.lamp) {
      const lx = g.x - g.tx * 2.4 - g.wx * 0.6;
      const lz = g.z - g.tz * 2.4 - g.wz * 0.6;
      bucket.lamps.push({ x: lx, y: NaN, z: lz, yaw: g.yaw + Math.PI, scale: 1, curbH: 0 });
    }
  } else if (g.kind === 'treeSeat') {
    const gy = surfY(g.x, g.z);
    const t = { x: g.x, y: gy, z: g.z, yaw: g.yaw, scale: 1.0 + g.seed * 0.25, curbH: 0, masked: hasMask };
    const sp = pickTreeSpecies(g.x, g.z, g.seed);
    if (sp === 'bauhinia') bucket.bauhiniaTrees.push(t);
    else bucket.greenTrees.push({ ...t, species: sp });
    bucket.props.push({ type: 'treeSeat', x: g.x, y: gy, z: g.z, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
  } else if (g.kind === 'cafe') {
    const type = g.seed < 0.5 ? 'cafeRed' : 'cafeTeal';
    for (const off of [-1.9, 1.9]) {
      const px = g.x + c * off;
      const pz = g.z - sN * off;
      bucket.props.push({ type, x: px, y: surfY(px, pz), z: pz, yaw: g.yaw + off * 0.2, scale: 1, curbH: 0, masked: hasMask });
    }
    const qx = g.x + sN * 2.3;
    const qz = g.z + c * 2.3;
    bucket.props.push({ type: 'planter', x: qx, y: surfY(qx, qz), z: qz, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
  } else if (g.kind === 'sculpture') {
    bucket.props.push({ type: 'sculpture', x: g.x, y: surfY(g.x, g.z), z: g.z, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    for (const sgn of [1, -1]) {
      const px = g.x + c * 2.7 * sgn;
      const pz = g.z - sN * 2.7 * sgn;
      bucket.props.push({ type: 'bench', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw + (sgn > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI, scale: 1, curbH: 0, masked: hasMask });
    }
  } else if (g.kind === 'pavilion') {
    const yaw = Math.round(g.yaw / (Math.PI / 2)) * (Math.PI / 2) + (g.seed - 0.5) * 0.3;
    bucket.props.push({ type: 'pavilion', x: g.x, y: surfY(g.x, g.z), z: g.z, yaw, scale: 1, curbH: 0, masked: hasMask });
    const cc = Math.cos(yaw);
    const ss = Math.sin(yaw);
    for (const sgn of [1, -1]) {
      const px = g.x + cc * 2.9 * sgn;
      const pz = g.z - ss * 2.9 * sgn;
      bucket.props.push({ type: 'planter', x: px, y: surfY(px, pz), z: pz, yaw: yaw + Math.PI / 2, scale: 1, curbH: 0, masked: hasMask });
    }
  } else if (g.kind === 'lawn') {
    bucket.props.push({ type: 'lawnBed', x: g.x, y: surfY(g.x, g.z), z: g.z, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    const px = g.x + sN * 2.3;
    const pz = g.z + c * 2.3;
    bucket.props.push({ type: 'bench', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw + Math.PI, scale: 1, curbH: 0, masked: hasMask });
  } else if (g.kind === 'planters') {
    for (const off of [-1.3, 1.3]) {
      const px = g.x + c * off * 1.6;
      const pz = g.z - sN * off * 1.6;
      bucket.props.push({ type: 'planter', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    }
    const px = g.x + sN * 1.4;
    const pz = g.z + c * 1.4;
    bucket.props.push({ type: 'bench', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw + Math.PI, scale: 1, curbH: 0, masked: hasMask });
  } else {
    bucket.props.push({ type: 'bench', x: g.x, y: surfY(g.x, g.z), z: g.z, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
    const px = g.x - sN * 1.5;
    const pz = g.z - c * 1.5;
    bucket.props.push({ type: 'planter', x: px, y: surfY(px, pz), z: pz, yaw: g.yaw, scale: 1, curbH: 0, masked: hasMask });
  }
}

/**
 * 可断点续算 + 子瓦片分帧的区块过滤状态机：
 * 将原本单帧 50–80ms 的 160m OpenSpaceMapper 整块采样拆分为按需 32m 子瓦片（仅采样含候选空地点的瓦片）
 * 与批量列表过滤，单帧严格控制在 budgetMs 内，同时 100% 保持过滤结果与原有逻辑等价。
 */
function stepFilterBucketWithGuard(bucket, mapCtx, guard, roadShared, budgetMs = Infinity, openSpaceFn = null) {
  if (!bucket || bucket._filtered) return true;

  const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  const nowMs = () => (hasPerf ? performance.now() : 0);
  const tStart = nowMs();
  const isBounded = Number.isFinite(budgetMs) && budgetMs < 1e6;
  const overBudget = () => isBounded && nowMs() - tStart >= budgetMs;

  let st = bucket._filterState;
  if (!st) {
    const isTreeBlockedByElevated = createElevatedTreeGuard(roadShared, guard);
    const sampleY = (x, z) => {
      if (guard && typeof guard.sampleGroundY === 'function') {
        const h = guard.sampleGroundY(x, z);
        if (Number.isFinite(h)) return h;
      }
      if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
        const h = mapCtx.sampleHeight(x, z);
        if (Number.isFinite(h)) return h;
      }
      return 0;
    };
    const resolveY = (p, lift = 0) => {
      const base = Number.isFinite(p.y) ? p.y : sampleY(p.x, p.z) + (p.curbH || 0);
      return base + lift;
    };
    const isPropOBBClearOfRoads = (x, z, type, yaw, minCornerClr = 0.25) => {
      if (!guard || typeof guard.roadClearance !== 'function') return true;
      const ext = PROP_OBB_HALF_MAP[type] || [1.0, 1.0];
      const hw = ext[0];
      const hd = ext[1];
      const c = Math.cos(yaw || 0);
      const s = Math.sin(yaw || 0);
      for (const [lx, lz] of [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0]]) {
        const wx = x + lx * c + lz * s;
        const wz = z - lx * s + lz * c;
        if (guard.roadClearance(wx, wz, 14) < minCornerClr) return false;
      }
      return true;
    };

    // 预筛空地候选并按 32m 子瓦片分桶（跳过空瓦片，配合 OpenSpaceMapper 6m MARGIN 精确覆盖最大 4.4m 净距需求）
    let plazaTiles = null;
    let plazaFlat = null;
    if (Array.isArray(bucket.plaza) && bucket.plaza.length > 0) {
      if (openSpaceFn && !bucket.openMask) {
        const tileMap = new Map();
        for (let i = 0; i < bucket.plaza.length; i++) {
          const g = bucket.plaza[i];
          if (isInCoreAxisMedianOrSkybridgeGuard(g.x, g.z) || isInCoreAxisMuseumForecourt(g.x, g.z)) continue;
          const isTreePlazaKind = g.kind === 'treeIsland' || g.kind === 'treeSeat' || g.kind === 'riverWillow';
          if (isTreePlazaKind && isTreeBlockedByElevated(g.x, g.z)) continue;
          if (guard && typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(g.x, g.z)) continue;
          if (isInSelfLandscapedZone(g.x, g.z)) continue;
          if (guard && guard.isInWater(g.x, g.z)) continue;
          if (guard && guard.elevatedClearance(g.x, g.z) < 4.2) continue;
          if (guard && guard.sampleSlope(g.x, g.z) >= 0.12) continue;

          const tx0 = Math.floor(g.x / OPEN_SPACE_SUBTILE_SIZE) * OPEN_SPACE_SUBTILE_SIZE;
          const tz0 = Math.floor(g.z / OPEN_SPACE_SUBTILE_SIZE) * OPEN_SPACE_SUBTILE_SIZE;
          const tKey = `${tx0}_${tz0}`;
          let arr = tileMap.get(tKey);
          if (!arr) {
            arr = { tx0, tz0, items: [] };
            tileMap.set(tKey, arr);
          }
          arr.items.push(g);
        }
        plazaTiles = [...tileMap.values()];
      } else {
        plazaFlat = bucket.plaza;
      }
    }

    st = {
      phase: plazaTiles && plazaTiles.length > 0 ? 0 : plazaFlat && plazaFlat.length > 0 ? 1 : 2,
      idx: 0,
      plazaTiles,
      plazaFlat,
      isTreeBlockedByElevated,
      resolveY,
      isPropOBBClearOfRoads,
      drains: [],
      trashBins: [],
      bauhiniaTrees: [],
      greenTrees: [],
      lamps: [],
      props: [],
    };
    bucket._filterState = st;
  }

  let didWork = false;
  while (true) {
    if (didWork && overBudget()) return false;

    // Phase 0: 按 32m 子瓦片逐片运行 openSpaceSampler 并展开空地组团
    if (st.phase === 0) {
      if (!st.plazaTiles || st.idx >= st.plazaTiles.length) {
        bucket.plaza = null;
        bucket._openSpaceSampled = true;
        st.plazaTiles = null;
        st.phase = 2;
        st.idx = 0;
        continue;
      }
      const tile = st.plazaTiles[st.idx++];
      let mask = null;
      if (openSpaceFn) {
        try {
          mask = openSpaceFn(tile.tx0, tile.tz0, OPEN_SPACE_SUBTILE_SIZE, guard);
        } catch (err) {
          console.warn('[StreetChunkStreamer] open-space subtile sampling failed:', err);
        }
      }
      for (let i = 0; i < tile.items.length; i++) {
        const g = tile.items[i];
        if (mask) {
          if (mask.clearAt(g.x, g.z) < (PLAZA_OPEN_NEED[g.kind] || 3.0)) continue;
        } else if (
          guard &&
          (guard.isInLandmark(g.x, g.z) ||
            guard.roadClearance(g.x, g.z, 20) < 3.5 ||
            guard.elevatedClearance(g.x, g.z) < 6.0 ||
            !guard.isBuildingFree(g.x, g.z, 3.2) ||
            guard.sampleSlope(g.x, g.z) >= 0.1)
        ) {
          continue;
        }
        expandPlazaCandidateIntoBucket(g, bucket, mask);
      }
      didWork = true;
      continue;
    }

    // Phase 1: 无 openSpaceFn（或外部已注入 bucket.openMask）时的空地组团展开
    if (st.phase === 1) {
      const list = st.plazaFlat;
      const mask = bucket.openMask || null;
      if (!list || st.idx >= list.length) {
        bucket.plaza = null;
        bucket.openMask = null;
        bucket._openSpaceSampled = true;
        st.plazaFlat = null;
        st.phase = 2;
        st.idx = 0;
        continue;
      }
      const end = isBounded ? Math.min(list.length, st.idx + 16) : list.length;
      for (; st.idx < end; st.idx++) {
        const g = list[st.idx];
        if (isInCoreAxisMedianOrSkybridgeGuard(g.x, g.z) || isInCoreAxisMuseumForecourt(g.x, g.z)) continue;
        const isTreePlazaKind = g.kind === 'treeIsland' || g.kind === 'treeSeat' || g.kind === 'riverWillow';
        if (isTreePlazaKind && st.isTreeBlockedByElevated(g.x, g.z)) continue;
        if (guard && typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(g.x, g.z)) continue;
        if (mask) {
          if (isInSelfLandscapedZone(g.x, g.z)) continue;
          if (guard && guard.isInWater(g.x, g.z)) continue;
          if (guard && guard.elevatedClearance(g.x, g.z) < 4.2) continue;
          if (mask.clearAt(g.x, g.z) < (PLAZA_OPEN_NEED[g.kind] || 3.0)) continue;
          if (guard && guard.sampleSlope(g.x, g.z) >= 0.12) continue;
        } else if (
          guard &&
          (guard.isInWater(g.x, g.z) ||
            guard.isInLandmark(g.x, g.z) ||
            guard.roadClearance(g.x, g.z, 20) < 3.5 ||
            guard.elevatedClearance(g.x, g.z) < 6.0 ||
            !guard.isBuildingFree(g.x, g.z, 3.2) ||
            guard.sampleSlope(g.x, g.z) >= 0.1)
        ) {
          continue;
        }
        expandPlazaCandidateIntoBucket(g, bucket, mask);
      }
      didWork = true;
      continue;
    }

    // Phase 2: drains
    if (st.phase === 2) {
      const src = bucket.drains;
      if (st.idx >= src.length) {
        st.phase = 3;
        st.idx = 0;
        continue;
      }
      const end = isBounded ? Math.min(src.length, st.idx + 24) : src.length;
      for (; st.idx < end; st.idx++) {
        const p = src[st.idx];
        const drainCrossBlocked =
          roadShared &&
          roadShared.groundFootprint &&
          typeof roadShared.groundFootprint.clearanceToOther === 'function' &&
          Number.isFinite(p.roadId) &&
          p.roadId >= 0 &&
          roadShared.groundFootprint.clearanceToOther(p.x, p.z, p.roadId, -999, 1, 10) < 0.85;
        if (
          drainCrossBlocked ||
          (guard &&
            (guard.isInWater(p.x, p.z) ||
              guard.elevatedClearance(p.x, p.z) <= 2.5 ||
              !guard.isBuildingFree(p.x, p.z, 0.8)))
        ) {
          continue;
        }
        st.drains.push({ x: p.x, y: st.resolveY(p, 0.025), z: p.z, yaw: p.yaw, scale: p.scale });
      }
      didWork = true;
      continue;
    }

    // Phase 3: trashBins
    if (st.phase === 3) {
      const src = bucket.trashBins;
      if (st.idx >= src.length) {
        st.phase = 4;
        st.idx = 0;
        continue;
      }
      const end = isBounded ? Math.min(src.length, st.idx + 24) : src.length;
      for (; st.idx < end; st.idx++) {
        const p = src[st.idx];
        if (isInSelfLandscapedZone(p.x, p.z)) continue;
        if (
          guard &&
          ((typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(p.x, p.z)) ||
            (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
            (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.35) ||
            guard.isInWater(p.x, p.z) ||
            guard.isInLandmark(p.x, p.z) ||
            guard.roadClearance(p.x, p.z) <= 0.35 ||
            guard.elevatedClearance(p.x, p.z) <= 3.2 ||
            !guard.isBuildingFree(p.x, p.z, 1.45) ||
            guard.sampleSlope(p.x, p.z) >= 0.22)
        ) {
          continue;
        }
        st.trashBins.push({ x: p.x, y: st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: p.scale });
      }
      didWork = true;
      continue;
    }

    // Phase 4 & 5: bauhiniaTrees / greenTrees
    if (st.phase === 4 || st.phase === 5) {
      const src = st.phase === 4 ? bucket.bauhiniaTrees : bucket.greenTrees;
      const dst = st.phase === 4 ? st.bauhiniaTrees : st.greenTrees;
      if (st.idx >= src.length) {
        st.phase++;
        st.idx = 0;
        continue;
      }
      const end = isBounded ? Math.min(src.length, st.idx + 20) : src.length;
      for (; st.idx < end; st.idx++) {
        const p = src[st.idx];
        if (st.isTreeBlockedByElevated(p.x, p.z)) continue;
        if (guard && typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(p.x, p.z)) continue;
        if (p.masked) {
          if (isInSelfLandscapedZone(p.x, p.z)) continue;
          if (
            guard &&
            (guard.isInWater(p.x, p.z) ||
              guard.isInLandmark(p.x, p.z) ||
              guard.roadClearance(p.x, p.z) < 1.65 ||
              (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.85) ||
              (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
              guard.elevatedClearance(p.x, p.z) <= 4.5 ||
              !guard.isBuildingFree(p.x, p.z, 2.5))
          ) {
            continue;
          }
          dst.push({ x: p.x, y: Number.isFinite(p.y) ? p.y : st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: p.scale, species: p.species });
          continue;
        }
        if (
          guard &&
          (isInSelfLandscapedZone(p.x, p.z) ||
            guard.isInWater(p.x, p.z) ||
            guard.isInLandmark(p.x, p.z) ||
            guard.roadClearance(p.x, p.z) <= 0.85 ||
            (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.65) ||
            (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
            guard.elevatedClearance(p.x, p.z) <= 4.5 ||
            !guard.isBuildingFree(p.x, p.z, 2.85) ||
            guard.sampleSlope(p.x, p.z) >= 0.22)
        ) {
          continue;
        }
        dst.push({ x: p.x, y: st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: p.scale, species: p.species });
      }
      didWork = true;
      continue;
    }

    // Phase 6: lamps
    if (st.phase === 6) {
      const src = bucket.lamps;
      if (st.idx >= src.length) {
        st.phase = 7;
        st.idx = 0;
        continue;
      }
      const end = isBounded ? Math.min(src.length, st.idx + 24) : src.length;
      for (; st.idx < end; st.idx++) {
        const p = src[st.idx];
        if (
          isInLuobozhouMainlandTerminal(p.x, p.z) ||
          isInCoreAxisMuseumForecourt(p.x, p.z) ||
          isInHedongMagnoliaLampZone(p.x, p.z) ||
          isInLiunanModernRoadZone(p.x, p.z)
        ) {
          continue;
        }
        if (
          guard &&
          ((typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(p.x, p.z, true)) ||
            (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
            (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.35) ||
            guard.isInWater(p.x, p.z) ||
            guard.isInLandmark(p.x, p.z) ||
            guard.roadClearance(p.x, p.z) <= 0.45 ||
            guard.elevatedClearance(p.x, p.z) <= 3.5 ||
            !guard.isBuildingFree(p.x, p.z, 1.35) ||
            guard.sampleSlope(p.x, p.z) >= 0.24)
        ) {
          continue;
        }
        st.lamps.push({ x: p.x, y: st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: p.scale });
      }
      didWork = true;
      continue;
    }

    // Phase 7: props
    if (st.phase === 7) {
      const src = bucket.props || [];
      if (st.idx >= src.length) {
        bucket.drains = st.drains;
        bucket.trashBins = st.trashBins;
        bucket.bauhiniaTrees = st.bauhiniaTrees;
        bucket.greenTrees = st.greenTrees;
        bucket.lamps = st.lamps;
        bucket.props = st.props;
        bucket.openMask = null;
        bucket._filterState = null;
        bucket._filtered = true;
        return true;
      }
      const end = isBounded ? Math.min(src.length, st.idx + 18) : src.length;
      for (; st.idx < end; st.idx++) {
        const p = src[st.idx];
        const r = PROP_CLEAR_MAP[p.type] || 1.2;
        if (isNearHeroCorner(p.x, p.z)) continue;
        if (guard && typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(p.x, p.z)) continue;
        if (p.masked) {
          if (isInSelfLandscapedZone(p.x, p.z)) continue;
          if (
            guard &&
            (guard.isInWater(p.x, p.z) ||
              guard.isInLandmark(p.x, p.z) ||
              guard.roadClearance(p.x, p.z) <= r * 0.85 ||
              (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.45) ||
              (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
              guard.elevatedClearance(p.x, p.z) <= 3.5 ||
              !guard.isBuildingFree(p.x, p.z, r + 0.35))
          ) {
            continue;
          }
          if (!st.isPropOBBClearOfRoads(p.x, p.z, p.type, p.yaw, 0.30)) continue;
          st.props.push({ type: p.type, x: p.x, y: Number.isFinite(p.y) ? p.y : st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: 1 });
          continue;
        }
        if (
          guard &&
          (isInSelfLandscapedZone(p.x, p.z) ||
            guard.isInWater(p.x, p.z) ||
            guard.isInLandmark(p.x, p.z) ||
            guard.roadClearance(p.x, p.z) <= r * 0.85 ||
            (typeof guard.footwayClearance === 'function' && guard.footwayClearance(p.x, p.z, 8) < 0.45) ||
            (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(p.x, p.z)) ||
            !st.isPropOBBClearOfRoads(p.x, p.z, p.type, p.yaw, 0.25) ||
            guard.elevatedClearance(p.x, p.z) <= 3.5 ||
            !guard.isBuildingFree(p.x, p.z, r + 0.4) ||
            guard.sampleSlope(p.x, p.z) >= 0.18)
        ) {
          continue;
        }
        st.props.push({ type: p.type, x: p.x, y: st.resolveY(p, 0), z: p.z, yaw: p.yaw, scale: 1 });
      }
      didWork = true;
      continue;
    }

    return true;
  }
}

function filterBucketWithGuard(bucket, mapCtx, guard, roadShared) {
  if (!bucket || bucket._filtered) return bucket;
  stepFilterBucketWithGuard(bucket, mapCtx, guard, roadShared, Infinity, _openSpaceSampler);
  return bucket;
}

// Match the local seat and back geometry in StreetscapeProps. Use the final,
// clearance-filtered placement list so masked or unloaded props have no seat.
function attachStreetSeats(owner, { type, x, y, z, yaw = 0, scale = 1 }) {
  if (type === 'bench') {
    addBench(
      owner,
      x + 0.045 * Math.sin(yaw) * scale,
      y + 0.473 * scale,
      z + 0.045 * Math.cos(yaw) * scale,
      yaw,
      1.8 * scale
    );
  } else if (type === 'cafeRed' || type === 'cafeTeal' || type === 'treeSeat') {
    const cafe = type !== 'treeSeat';
    const count = cafe ? 4 : 8,
      r = (cafe ? 0.92 : 1.243) * scale;
    for (let i = 0; i < count; i++) {
      const a = yaw + (i * Math.PI * 2) / count + (cafe ? Math.PI / 4 : 0);
      addSeat(
        owner,
        x + r * Math.sin(a),
        y + 0.482 * scale,
        z + r * Math.cos(a),
        a + (cafe ? Math.PI : 0),
        cafe ? '伞下座椅' : '树下长凳'
      );
    }
  } else if (type === 'pavilion') {
    for (const side of [-1, 1]) {
      const v = side * 1.12 * scale;
      addBench(
        owner,
        x + v * Math.sin(yaw),
        y + 0.69 * scale,
        z + v * Math.cos(yaw),
        yaw + (side > 0 ? Math.PI : 0),
        2.4 * scale,
        '凉亭长椅'
      );
    }
  }
}

function attachRoadsideInstancesToChunk(ctx, rawBucket, mapCtx, guard, roadShared, materials) {
  if (!rawBucket) return;
  const bucket = filterBucketWithGuard(rawBucket, mapCtx, guard, roadShared);
  const proto = resolveRoadsidePrototypes(materials);
  if (!proto) return;

  // 1) 路沿排水道 + 金属排水铁箅子（放入 microGroup，高空俯瞰自动休眠）
  if (bucket.drains.length > 0) {
    const chMesh = makeInstancedLayer(
      'RoadsideDrainChannels',
      proto.drainChannelGeo,
      proto.drainChannelMat,
      bucket.drains,
      { castShadow: false, receiveShadow: true, skipAnimeOutline: true }
    );
    if (chMesh) ctx.microGroup.add(chMesh);

    const grMesh = makeInstancedLayer(
      'RoadsideDrainGrates',
      proto.drainGrateGeo,
      proto.drainGrateMat,
      bucket.drains,
      { castShadow: false, receiveShadow: true, skipAnimeOutline: true }
    );
    if (grMesh) ctx.microGroup.add(grMesh);
  }

  // 2) 马路边三分类垃圾桶组合（放入 microGroup）
  if (bucket.trashBins.length > 0) {
    const tbMesh = makeInstancedLayer(
      'RoadsideTrashBodies',
      proto.trashBodyGeo,
      proto.trashBodyMat,
      bucket.trashBins,
      { castShadow: true, receiveShadow: true }
    );
    if (tbMesh) ctx.microGroup.add(tbMesh);

    const taMesh = makeInstancedLayer(
      'RoadsideTrashAccents',
      proto.trashAccentGeo,
      proto.trashAccentMat,
      bucket.trashBins,
      { castShadow: false, receiveShadow: true }
    );
    if (taMesh) ctx.microGroup.add(taMesh);
  }

  // 3) 减面立体三渲二行道树（洋紫荆粉花树 + 南国翠绿树 + 共享树干/石材树池）
  const palmTrees = bucket.greenTrees.filter((t) => t.species === 'palm');
  const broadTrees = bucket.greenTrees.filter((t) => t.species !== 'palm');
  const allTrees = [...bucket.bauhiniaTrees, ...bucket.greenTrees];
  const trunkTrees = [...bucket.bauhiniaTrees, ...broadTrees];

  if (allTrees.length > 0) {
    const curbMesh = makeInstancedLayer(
      'RoadsideTreeCurbs',
      proto.treeCurbGeo,
      proto.treeCurbMat,
      allTrees,
      { castShadow: false, receiveShadow: true }
    );
    if (curbMesh) ctx.mainGroup.add(curbMesh);

    const trunkMesh = makeInstancedLayer(
      'RoadsideTreeTrunks',
      proto.treeTrunkGeo,
      proto.treeTrunkMat,
      trunkTrees,
      { castShadow: true, receiveShadow: true }
    );
    if (trunkMesh) ctx.mainGroup.add(trunkMesh);

    if (bucket.bauhiniaTrees.length > 0) {
      const bCrownMat = proto.treeBauhiniaCrownMat || proto.treeBauhiniaMat;
      const bMesh = makeInstancedLayer(
        'RoadsideBauhiniaCrowns',
        proto.treeBauhiniaCrownGeo,
        bCrownMat,
        bucket.bauhiniaTrees,
        { castShadow: true, receiveShadow: true }
      );
      if (bMesh) ctx.mainGroup.add(bMesh);
    }

    const SPECIES_CROWNS = [
      ['green', 'RoadsideGreenCrowns', proto.treeGreenCrownGeo, proto.treeGreenCrownMat || proto.treeGreenMat],
      ['camphor', 'RoadsideCamphorCrowns', proto.treeCamphorCrownGeo, proto.treeCamphorCrownMat],
      ['banyan', 'RoadsideBanyanCrowns', proto.treeBanyanCrownGeo, proto.treeBanyanCrownMat],
      ['golden', 'RoadsideGoldenCrowns', proto.treeGoldenCrownGeo, proto.treeGoldenCrownMat],
      ['willow', 'RoadsideWillowCrowns', proto.treeWillowCrownGeo, proto.treeWillowCrownMat],
    ];
    for (const [sp, name, geo, mat] of SPECIES_CROWNS) {
      if (!geo) continue;
      const list = broadTrees.filter((t) => {
        const own = t.species || 'green';
        const has = SPECIES_CROWNS.some((row) => row[0] === own && row[2]);
        return (has ? own : 'green') === sp;
      });
      if (list.length === 0) continue;
      const g = geo;
      const m = mat || proto.treeGreenCrownMat || proto.treeGreenMat;
      const mesh = makeInstancedLayer(name, g, m, list, { castShadow: true, receiveShadow: true, skipAnimeOutline: sp === 'willow' });
      if (mesh) ctx.mainGroup.add(mesh);
    }
    if (palmTrees.length > 0 && proto.palmTrunkGeo) {
      const pt = makeInstancedLayer('RoadsidePalmTrunks', proto.palmTrunkGeo, proto.palmTrunkMat, palmTrees, { castShadow: true, receiveShadow: true });
      if (pt) ctx.mainGroup.add(pt);
      const pf = makeInstancedLayer('RoadsidePalmFronds', proto.palmFrondGeo, proto.palmFrondMat, palmTrees, { castShadow: true, receiveShadow: true });
      if (pf) ctx.mainGroup.add(pf);
    }
  }

  // 4) 复古弯臂街灯（灯杆 + 夜间自发光灯头）
  if (bucket.lamps.length > 0) {
    const poleMesh = makeInstancedLayer(
      'RoadsideLampPoles',
      proto.lampPoleGeo,
      proto.lampPoleMat,
      bucket.lamps,
      { castShadow: true, receiveShadow: false }
    );
    if (poleMesh) ctx.mainGroup.add(poleMesh);

    const glowMesh = makeInstancedLayer(
      'RoadsideLampGlows',
      proto.lampGlowGeo,
      proto.lampGlowMat,
      bucket.lamps,
      { castShadow: false, receiveShadow: false, skipAnimeOutline: true }
    );
    if (glowMesh) {
      ctx.mainGroup.add(glowMesh);
      if (proto.lampGlowMat && 'emissiveIntensity' in proto.lampGlowMat) {
        ctx.registerSharedLampMat(proto.lampGlowMat);
      }
    }

    // （灯光场灯源见下）
  }

  // 5) 街景物件（花箱 / 长椅 / 矮柱）：按类型、部件分批实例化
  if (bucket.props && bucket.props.length > 0) {
    const protos = getStreetscapePrototypes(materials);
    const byType = new Map();
    for (const p of bucket.props) {
      if (!byType.has(p.type)) byType.set(p.type, []);
      byType.get(p.type).push(p);
    }
    for (const [type, list] of byType) {
      const proto = protos[type];
      if (!proto) continue;
      for (const p of list) attachStreetSeats(ctx.group, p);
      for (const part of proto.parts) {
        const im = makeInstancedLayer(`Streetscape_${part.name}`, part.geo, part.mat, list, {
          castShadow: part.cast,
          receiveShadow: true,
        });
        if (im) {
          if (typeof part.obstacle === 'boolean') im.userData.obstacle = part.obstacle;
          if (part.isThinBarrier) im.userData.isThinBarrier = true;
          ctx.microGroup.add(im);
        }
      }
    }
    // 广场灯具接入城市灯光场：凉亭灯笼、伞下灯泡、雕塑地灯
    const PROP_LIGHTS = {
      pavilion: { h: 2.3, radius: 8.5, color: 0xffc27a },
      cafeRed: { h: 2.05, radius: 6.0, color: 0xffd08a },
      cafeTeal: { h: 2.05, radius: 6.0, color: 0xffd08a },
      sculpture: { h: 0.6, radius: 5.0, color: 0xffe2b0 },
    };
    for (const p of bucket.props) {
      const L = PROP_LIGHTS[p.type];
      if (!L || !Number.isFinite(p.y)) continue;
      ctx.lightSources.push({ x: p.x, y: p.y + L.h, z: p.z, radius: L.radius, color: L.color, kind: 'lamp', ref: null });
    }
  }

  if (bucket.lamps.length > 0) {
    // 城市灯光场灯源：灯头（本地 0, 5.26, 0.96）按实例朝向与缩放换算到世界坐标
    for (const p of bucket.lamps) {
      const sc = Number.isFinite(p.scale) ? p.scale : 1;
      const yaw = p.yaw || 0;
      ctx.lightSources.push({
        x: p.x + Math.sin(yaw) * 0.96 * sc,
        y: p.y + 5.12 * sc,
        z: p.z + Math.cos(yaw) * 0.96 * sc,
        radius: 15.5,
        color: 0xffc98a,
        kind: 'lamp',
        ref: null,
      });
    }
  }
}

/* ============================================================================
 * 5B. 纯代码日漫市政街景骨骼索引与区块挂接（红绿灯 / 交通蓝龙门牌 / 公交亭 / 白蓝护栏 / 新海诚电杆与高空黑电线）
 * ============================================================================ */

const MUNICIPAL_GAMEPLAY_EXCLUSIONS = Object.freeze([
  { x: -56, z: 352, r: 24.0 },   // 1802 公寓正门与九号交车坪
  { x: -510, z: 480, r: 22.0 },  // 风情港亲水冲刺广场
  { x: -468, z: 432, r: 16.0 },  // 风情港钓鱼栈台
  { x: 48, z: 224, r: 18.0 },    // 东门城楼门前广场
  { x: GOLDEN_AXIS_MICRO_SITES.shuguangNoodleCorner.x, z: GOLDEN_AXIS_MICRO_SITES.shuguangNoodleCorner.z, r: 9.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.apartmentCoffeeDeck.x, z: GOLDEN_AXIS_MICRO_SITES.apartmentCoffeeDeck.z, r: 9.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.fengqingRestWest.x, z: GOLDEN_AXIS_MICRO_SITES.fengqingRestWest.z, r: 8.5 },
  { x: GOLDEN_AXIS_MICRO_SITES.fengqingRestEast.x, z: GOLDEN_AXIS_MICRO_SITES.fengqingRestEast.z, r: 8.5 },
]);

function isInMunicipalGameplayExclusion(x, z) {
  for (let i = 0; i < MUNICIPAL_GAMEPLAY_EXCLUSIONS.length; i++) {
    const e = MUNICIPAL_GAMEPLAY_EXCLUSIONS[i];
    const dx = x - e.x;
    const dz = z - e.z;
    if (dx * dx + dz * dz < e.r * e.r) return true;
  }
  return false;
}

function createEmptyMunicipalBucket(cx, cz) {
  return {
    cx,
    cz,
    trafficLights: [],
    roadGantries: [],
    busShelters: [],
    curbGuardrails: [],
    animePoles: [],
    cablePairs: [],
    parkedScooterRow: [],
    parkedMiniEV: [],
    vendingMachine: [],
    shopAboard: [],
    streetKiosk: [],
    plazaFlowerbed: [],
  };
}

function* buildAnimeMunicipalChunkIndex(geometryData, mapCtx, roadShared, guard) {
  const buckets = new Map();
  const rawRoads =
    roadShared && Array.isArray(roadShared.surfaceRoads) && roadShared.surfaceRoads.length > 0
      ? roadShared.surfaceRoads
      : (geometryData && Array.isArray(geometryData.roads) ? geometryData.roads : []);

  if (!guard || rawRoads.length === 0) return buckets;

  const isUnderCover =
    roadShared && typeof roadShared.isUnderFengqingCover === 'function'
      ? roadShared.isUnderFengqingCover
      : null;

  // 路口空间哈希（用于红绿灯选点及护栏/龙门/公交亭避让）
  const junctionGrid = new Map();
  const JUNC_CELL = 16;
  const rawJunctions = roadShared && Array.isArray(roadShared.junctions) ? roadShared.junctions : [];
  for (let i = 0; i < rawJunctions.length; i++) {
    if (i % 64 === 0) yield;
    const j = rawJunctions[i];
    const [jx, jz] = getPtXZ(j);
    if (!Number.isFinite(jx) || !Number.isFinite(jz)) continue;
    const key = `${Math.floor(jx / JUNC_CELL)},${Math.floor(jz / JUNC_CELL)}`;
    let arr = junctionGrid.get(key);
    if (!arr) {
      arr = [];
      junctionGrid.set(key, arr);
    }
    arr.push(jx, jz);
  }
  const isNearJunction = (x, z, rSq) => {
    if (junctionGrid.size === 0) return false;
    const gx = Math.floor(x / JUNC_CELL);
    const gz = Math.floor(z / JUNC_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = junctionGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let k = 0; k < arr.length; k += 2) {
          const ddx = arr[k] - x;
          const ddz = arr[k + 1] - z;
          if (ddx * ddx + ddz * ddz < rSq) return true;
        }
      }
    }
    return false;
  };

  // 斑马线空间查询（护栏与公交亭绝不堵斑马线）
  const crosswalkIndex = roadShared && roadShared.crosswalkIndex ? roadShared.crosswalkIndex : null;
  const isNearCrosswalk = (x, z, margin = 12.0) => {
    if (!crosswalkIndex) return false;
    if (typeof crosswalkIndex.isNear === 'function') {
      return Boolean(crosswalkIndex.isNear(x, z, margin));
    }
    if (Array.isArray(crosswalkIndex)) {
      const mSq = margin * margin;
      for (let i = 0; i < crosswalkIndex.length; i++) {
        const cw = crosswalkIndex[i];
        const dx = (cw.x ?? cw[0] ?? 0) - x;
        const dz = (cw.z ?? cw[1] ?? 0) - z;
        if (dx * dx + dz * dz < mSq) return true;
      }
    }
    return false;
  };

  const getMBucket = (x, z) => {
    const cx = chunkCoord(x);
    const cz = chunkCoord(z);
    const key = makeChunkKey(cx, cz);
    let b = buckets.get(key);
    if (!b) {
      b = createEmptyMunicipalBucket(cx, cz);
      buckets.set(key, b);
    }
    return b;
  };

  const sampleGroundY = (x, z) => {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    if (guard && typeof guard.sampleGroundY === 'function') {
      const h = guard.sampleGroundY(x, z);
      if (Number.isFinite(h)) return h;
    }
    return 0;
  };

  const cellHas = (set, x, z, sz) => set.has(`${Math.floor(x / sz)},${Math.floor(z / sz)}`);
  const cellMark = (set, x, z, sz) => set.add(`${Math.floor(x / sz)},${Math.floor(z / sz)}`);

  const trafficCells = new Set();
  const gantryCells = new Set();
  const shelterCells = new Set();
  const guardrailCells = new Set();
  const poleCells = new Set();
  const streetLifeCells = new Set();

  const isBasicSafeSpot = (x, z, bldgR = 1.2) => {
    if (!isInsidePlinth(x, z, 18)) return false;
    if (isInMunicipalGameplayExclusion(x, z)) return false;
    if (isInSelfLandscapedZone(x, z)) return false;
    if (isInCoreAxisMedianOrSkybridgeGuard(x, z)) return false;
    if (isInCoreAxisMuseumForecourt(x, z)) return false;
    if (isInFengqingElevatedOrUnderpass(x, z)) return false;
    if (isUnderCover && isUnderCover(x, z)) return false;
    if (guard.isInWater(x, z)) return false;
    if (guard.isInLandmark(x, z)) return false;
    if (typeof guard.isInDualCarriagewayMedian === 'function' && guard.isInDualCarriagewayMedian(x, z)) return false;
    if (typeof guard.footwayClearance === 'function' && guard.footwayClearance(x, z, 8) < 0.35) return false;
    if (typeof guard.isNearAnyGate === 'function' && guard.isNearAnyGate(x, z)) return false;
    if (guard.elevatedClearance(x, z, 16) < 4.2) return false;
    if (!guard.isBuildingFree(x, z, bldgR)) return false;
    if (guard.sampleSlope(x, z) >= 0.16) return false;
    return true;
  };

  // 全城 OBB 9 点（中心+四角+四边中点）道路净空校验：杜绝公交候车亭/护栏/便民亭/花池/微电在弯道或支路口边缘压线侵路
  const isMunicipalOBBClearOfRoad = (x, z, hw, hd, yaw, minClr = 0.35) => {
    const c = Math.cos(yaw || 0);
    const s = Math.sin(yaw || 0);
    for (const [lx, lz] of [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0]]) {
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      const rc = guard.roadClearance(wx, wz, 16);
      if (!Number.isFinite(rc) || rc < minClr) return false;
    }
    return true;
  };

  // --- 1) 主干路口对角悬臂红绿灯（每处主要交叉口放置 2 座对角灯杆，悬臂伸向路口中心） ---
  for (let i = 0; i < rawJunctions.length; i++) {
    if (i % 64 === 0) yield;
    const j = rawJunctions[i];
    const [jx, jz] = getPtXZ(j);
    if (!Number.isFinite(jx) || !Number.isFinite(jz)) continue;
    const rank = Number.isFinite(j.maxRank) ? j.maxRank : 1;
    const maxW = Number.isFinite(j.maxW) ? j.maxW : 8.0;
    if (rank < 1 || maxW < 7.0) continue;
    if (!isInsidePlinth(jx, jz, 24)) continue;
    if (cellHas(trafficCells, jx, jz, 34)) continue;

    const rDir = typeof guard.nearestRoadDir === 'function' ? guard.nearestRoadDir(jx, jz, 20) : null;
    const baseAngle = rDir ? Math.atan2(rDir[1], rDir[0]) : 0.4;
    const cornerDist = Math.max(maxW * 0.5 + 3.2, 8.0);
    let placedAtJunc = 0;

    for (let c = 0; c < 4 && placedAtJunc < 2; c++) {
      // 优先选择对角线 0 与 2，失败再试 1 与 3
      const idx = c === 0 ? 0 : c === 1 ? 2 : c === 2 ? 1 : 3;
      const ang = baseAngle + Math.PI * 0.25 + idx * (Math.PI * 0.5);
      const px = jx + Math.cos(ang) * cornerDist;
      const pz = jz + Math.sin(ang) * cornerDist;
      if (cellHas(trafficCells, px, pz, 12)) continue;
      if (!isBasicSafeSpot(px, pz, 1.35)) continue;
      const rc = guard.roadClearance(px, pz, 16);
      if (!Number.isFinite(rc) || rc < 0.85 || rc > 6.5) continue;

      const py = sampleGroundY(px, pz);
      const yaw = Math.atan2(jx - px, jz - pz); // 局部 +Z 悬臂直接伸入交叉口上方
      getMBucket(px, pz).trafficLights.push({ x: px, y: py, z: pz, yaw, scale: 1.0 });
      cellMark(trafficCells, px, pz, 12);
      placedAtJunc++;
    }
    if (placedAtJunc > 0) {
      cellMark(trafficCells, jx, jz, 34);
    }
  }

  // --- 2–5) 沿地表道路遍历生成：交通蓝龙门牌 / 公交候车亭 / 白蓝护栏 / 新海诚电线杆+高空黑电线 ---
  const ALLOWED_KINDS = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified']);
  // 曙光东路/东门-文惠核心示范坐标（确保 曙光东路/东门 路段必有清晰可见的交通蓝龙门指路牌与电线杆天际线）
  const SHUGUANG_CENTER_X = -65;
  const SHUGUANG_CENTER_Z = 296;

  // 东门站的横道直通电梯。沿原路缘向西布置候车亭，让出过街路径和站牌视线。
  const stop = BAYVIEW_SHELTER;
  if (isNearCrosswalk(stop.x, stop.z, 12) && !isNearCrosswalk(stop.x, stop.z, 3) &&
      isBasicSafeSpot(stop.x, stop.z, 2.35) && isMunicipalOBBClearOfRoad(stop.x, stop.z, 2.65, 1.05, stop.yaw, 0.35)) {
    getMBucket(stop.x, stop.z).busShelters.push({ ...stop, y: sampleGroundY(stop.x, stop.z), scale: 1 });
    cellMark(shelterCells, stop.x, stop.z, 110);
  }

  for (let r = 0; r < rawRoads.length; r++) {
    if (r % 64 === 0) yield;
    const road = rawRoads[r];
    if (!road) continue;
    if (road.bridge || road.tunnel || road.viaduct || road.elevated) continue;
    if (Number.isFinite(road.layer) && road.layer !== 0) continue;
    if (road.kind && !ALLOWED_KINDS.has(road.kind)) continue;

    const pts = getRoadPoints(road);
    if (!pts || pts.length < 2) continue;

    const halfW = getRoadHalfWidth(road);
    const fullW = halfW * 2;
    const isMajor = road.kind === 'trunk' || road.kind === 'primary' || road.kind === 'secondary';
    const isGantryEligible = fullW >= 9.0;
    const isShelterEligible = fullW >= 8.5;
    const isGuardrailEligible = isMajor && fullW >= 9.0;
    const isPoleEligible = fullW >= 5.5 && fullW <= 11.2 && !road.isHighway;

    // 护栏需要严格贴合弯道（避免 stride=3 弦切弯道内侧车道），故全段保留精确步进
    const stride = isGuardrailEligible ? 1 : (pts.length > 24 ? 3 : 1);
    let totalLen = 0;
    for (let i = stride; i < pts.length; i += stride) {
      const [x0, z0] = getPtXZ(pts[i - stride]);
      const [x1, z1] = getPtXZ(pts[i]);
      totalLen += Math.hypot(x1 - x0, z1 - z0);
    }
    if (!Number.isFinite(totalLen) || totalLen < 28) continue;

    // 沿该条道路追踪左右两侧已放新海诚电线杆，以便自动串联高空悬链线黑电线
    const leftPoles = [];
    const rightPoles = [];

    let accDist = 0;
    let nextGantry = 32;
    let nextShelter = 56;
    let nextGuardrailRun = 26;
    let nextPole = 14;
    let nextLifeSpot = 20;

    for (let i = stride; i < pts.length; i += stride) {
      const [x0, z0] = getPtXZ(pts[i - stride]);
      const [x1, z1] = getPtXZ(pts[i]);
      const segDx = x1 - x0;
      const segDz = z1 - z0;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 1.0) continue;

      const tx = segDx / segLen;
      const tz = segDz / segLen;
      const nxL = -tz;
      const nzL = tx;
      const segStart = accDist;
      const segEnd = accDist + segLen;
      const nearShuguang = Math.hypot((x0 + x1) * 0.5 - SHUGUANG_CENTER_X, (z0 + z1) * 0.5 - SHUGUANG_CENTER_Z) < 120;

      // 2) 交通蓝龙门悬臂指路牌（主干道每 ~145m 1 座，曙光东路核心段步距缩至 ~95m 保底可见）
      const gantryStep = nearShuguang ? 95 : 145;
      while (isGantryEligible && nextGantry <= segEnd) {
        const frac = (nextGantry - segStart) / segLen;
        const cx = x0 + segDx * frac;
        const cz = z0 + segDz * frac;
        nextGantry += gantryStep;

        if (isInCoreAxisCbdNoPoleZone(cx, cz)) continue;
        if (isNearJunction(cx, cz, 22 * 22)) continue;
        if (isNearCrosswalk(cx, cz, 14)) continue;
        if (cellHas(gantryCells, cx, cz, nearShuguang ? 75 : 115)) continue;

        for (const sgn of [1, -1]) {
          const nx = nxL * sgn;
          const nz = nzL * sgn;
          const px = cx + nx * (halfW + 0.95);
          const pz = cz + nz * (halfW + 0.95);
          if (!isBasicSafeSpot(px, pz, 1.35)) continue;
          const rc = guard.roadClearance(px, pz, 16);
          if (!Number.isFinite(rc) || rc < 0.65 || rc > 3.2) continue;

          const py = sampleGroundY(px, pz);
          // 局部 +Z 悬臂跨向路中 (-nx, -nz)，牌面法线沿 ±X 正对双向来车！
          const yaw = Math.atan2(-nx, -nz);
          getMBucket(px, pz).roadGantries.push({ x: px, y: py, z: pz, yaw, scale: 1.0 });
          cellMark(gantryCells, cx, cz, nearShuguang ? 75 : 115);
          break;
        }
      }

      // 3) 柳州现代玻璃公交候车亭（宽阔人行道每 ~175m 1 座）
      while (isShelterEligible && nextShelter <= segEnd) {
        const frac = (nextShelter - segStart) / segLen;
        const cx = x0 + segDx * frac;
        const cz = z0 + segDz * frac;
        nextShelter += nearShuguang ? 130 : 175;

        if (isNearJunction(cx, cz, 20 * 20)) continue;
        if (isNearCrosswalk(cx, cz, 16)) continue;
        if (cellHas(shelterCells, cx, cz, 110)) continue;

        for (const sgn of [1, -1]) {
          const nx = nxL * sgn;
          const nz = nzL * sgn;
          const px = cx + nx * (halfW + 2.65);
          const pz = cz + nz * (halfW + 2.65);
          if (isInHedongMagnoliaLampZone(px, pz) || isInLiunanModernRoadZone(px, pz)) continue;
          if (!isBasicSafeSpot(px, pz, 2.35)) continue;
          const rc = guard.roadClearance(px, pz, 18);
          if (!Number.isFinite(rc) || rc < 2.2 || rc > 5.2) continue;

          const py = sampleGroundY(px, pz);
          // 局部 +Z 正面朝向机动车道 (-nx, -nz)（真实候车亭半宽 2.59m，留足 2.65m OBB 校验）
          const yaw = Math.atan2(-nx, -nz);
          if (!isMunicipalOBBClearOfRoad(px, pz, 2.65, 1.05, yaw, 0.35)) continue;
          getMBucket(px, pz).busShelters.push({ x: px, y: py, z: pz, yaw, scale: 1.0 });
          cellMark(shelterCells, cx, cz, 110);
          break;
        }
      }

      // 4) 中国经典白蓝市政道路护栏（主干道顺直段，严格在路口/斑马线/大门/1802 15m 外断开）
      while (isGuardrailEligible && nextGuardrailRun <= segEnd) {
        const frac = (nextGuardrailRun - segStart) / segLen;
        const cx = x0 + segDx * frac;
        const cz = z0 + segDz * frac;
        // 每组 4 节 2.45m 护栏（~9.8m）+ 14m 留口供行人过街与商铺出入
        nextGuardrailRun += 24.0;

        if (isNearJunction(cx, cz, 18 * 18)) continue;
        if (isNearCrosswalk(cx, cz, 16)) continue;

        for (const sgn of [1, -1]) {
          const nx = nxL * sgn;
          const nz = nzL * sgn;
          const yaw = Math.atan2(tz, -tx); // 局部 X 沿路切线平行路缘
          for (let m = -1; m <= 2; m++) {
            const gx = cx + tx * (m * 2.45) + nx * (halfW + 0.28);
            const gz = cz + tz * (m * 2.45) + nz * (halfW + 0.28);
            if (isInLiunanModernRoadZone(gx, gz)) continue;
            if (isNearJunction(gx, gz, 15 * 15)) continue;
            if (isNearCrosswalk(gx, gz, 15)) continue;
            if (cellHas(guardrailCells, gx, gz, 2.1)) continue;
            if (!isBasicSafeSpot(gx, gz, 0.9)) continue;
            const rc = guard.roadClearance(gx, gz, 12);
            if (!Number.isFinite(rc) || rc < 0.20 || rc > 1.35) continue;
            // 严检 2.38m 护栏板两端点 + 中点 OBB 全部离路 >= 0.18m，杜绝弯道与路口护栏端头切入车道！
            if (!isMunicipalOBBClearOfRoad(gx, gz, 1.25, 0.18, yaw, 0.18)) continue;

            const gy = sampleGroundY(gx, gz);
            getMBucket(gx, gz).curbGuardrails.push({ x: gx, y: gy, z: gz, yaw, scale: 1.0 });
            cellMark(guardrailCells, gx, gz, 2.1);
          }
        }
      }

      // 5) 新海诚风洁净水泥电线杆 + 悬链高空黑电线（老城/支路/曙光东路每 ~28m 一根，双侧布置并串联天际黑线）
      while (isPoleEligible && nextPole <= segEnd) {
        const frac = (nextPole - segStart) / segLen;
        const cx = x0 + segDx * frac;
        const cz = z0 + segDz * frac;
        nextPole += nearShuguang ? 26.0 : 30.0;

        if (isInCoreAxisCbdNoPoleZone(cx, cz)) continue;
        if (isNearJunction(cx, cz, 10.5 * 10.5)) continue;

        for (const sgn of [1, -1]) {
          const nx = nxL * sgn;
          const nz = nzL * sgn;
          const px = cx + nx * (halfW + 0.92);
          const pz = cz + nz * (halfW + 0.92);
          if (cellHas(poleCells, px, pz, 16)) continue;
          if (!isBasicSafeSpot(px, pz, 0.95)) continue;
          const rc = guard.roadClearance(px, pz, 14);
          if (!Number.isFinite(rc) || rc < 0.62 || rc > 3.2) continue;

          const py = sampleGroundY(px, pz);
          // 局部 +Z 沿路切线 => 局部 X 双横担 100% 垂直于道路
          const yaw = Math.atan2(tx, tz);
          const poleRec = {
            x: px,
            y: py,
            z: pz,
            yaw,
            scale: 1.0,
            crossX: tz,
            crossZ: -tx,
            s: nextPole,
          };
          getMBucket(px, pz).animePoles.push(poleRec);
          cellMark(poleCells, px, pz, 16);

          const sideList = sgn > 0 ? leftPoles : rightPoles;
          if (sideList.length > 0) {
            const prev = sideList[sideList.length - 1];
            const d = Math.hypot(px - prev.x, pz - prev.z);
            if (d >= 12.0 && d <= 44.0) {
              const midX = (prev.x + px) * 0.5;
              const midZ = (prev.z + pz) * 0.5;
              getMBucket(midX, midZ).cablePairs.push({
                ax: prev.x,
                ay: prev.y,
                az: prev.z,
                aCrossX: prev.crossX,
                aCrossZ: prev.crossZ,
                bx: px,
                by: py,
                bz: pz,
                bCrossX: poleRec.crossX,
                bCrossZ: poleRec.crossZ,
                isCrossStreet: false,
              });
            }
          }
          sideList.push(poleRec);

          // 每隔 2 根杆拉一条优雅斜向跨街喂线（净空 >= 7.6m）
          const oppList = sgn > 0 ? rightPoles : leftPoles;
          if (sideList.length % 2 === 0 && oppList.length > 0) {
            const opp = oppList[oppList.length - 1];
            const crossD = Math.hypot(px - opp.x, pz - opp.z);
            if (crossD >= 8.0 && crossD <= 28.0) {
              const midX = (opp.x + px) * 0.5;
              const midZ = (opp.z + pz) * 0.5;
              getMBucket(midX, midZ).cablePairs.push({
                ax: opp.x,
                ay: opp.y,
                az: opp.z,
                aCrossX: opp.crossX,
                aCrossZ: opp.crossZ,
                bx: px,
                by: py,
                bz: pz,
                bCrossX: poleRec.crossX,
                bCrossZ: poleRec.crossZ,
                isCrossStreet: true,
              });
            }
          }
        }
      }

      // 6) 沿街宽人行道柳州烟火气生态组团（电驴停车框 / 广场花池 / 冷饮售货机 / 菜单小黑板 / 便民亭 / 宽广场五菱 Mini EV）
      const lifeStep = nearShuguang ? 22.0 : 34.0;
      while (fullW >= 6.5 && nextLifeSpot <= segEnd) {
        const frac = (nextLifeSpot - segStart) / segLen;
        const cx = x0 + segDx * frac;
        const cz = z0 + segDz * frac;
        nextLifeSpot += lifeStep;

        if (isNearJunction(cx, cz, 14 * 14)) continue;
        if (isNearCrosswalk(cx, cz, 12)) continue;

        for (const sgn of [1, -1]) {
          const nx = nxL * sgn;
          const nz = nzL * sgn;
          const px = cx + nx * (halfW + 3.4);
          const pz = cz + nz * (halfW + 3.4);
          if (cellHas(streetLifeCells, px, pz, nearShuguang ? 9.5 : 13.0)) continue;
          if (!isBasicSafeSpot(px, pz, 2.2)) continue;
          const rc = guard.roadClearance(px, pz, 18);
          // 保留 >= 2.6m 宽阔人行通行净空
          if (!Number.isFinite(rc) || rc < 2.65) continue;

          const py = sampleGroundY(px, pz);
          const hVal = Math.abs(Math.sin(Math.round(px * 1.7) * 127.1 + Math.round(pz * 1.7) * 311.7) * 43758.5453) % 1;
          const faceRoadYaw = Math.atan2(-nx, -nz);
          const parallelYaw = Math.atan2(tz, -tx);
          // WulingMiniEV 车长 2.94m 沿局部 +Z、车宽 1.50m 沿局部 +X，顺路停放需局部 +Z 对齐路切线 (tx, tz)
          const carParallelYaw = Math.atan2(tx, tz);
          const mb = getMBucket(px, pz);

          if (hVal < 0.30) {
            if (!isMunicipalOBBClearOfRoad(px, pz, 1.90, 1.05, parallelYaw, 0.35)) continue;
            mb.parkedScooterRow.push({ x: px, y: py, z: pz, yaw: parallelYaw, scale: 1.0 });
          } else if (hVal < 0.56) {
            if (!isMunicipalOBBClearOfRoad(px, pz, 1.72, 0.87, parallelYaw, 0.35)) continue;
            mb.plazaFlowerbed.push({ x: px, y: py, z: pz, yaw: parallelYaw, scale: 1.0 });
          } else if (hVal < 0.72) {
            if (!isMunicipalOBBClearOfRoad(px, pz, 0.65, 0.50, faceRoadYaw, 0.35)) continue;
            mb.vendingMachine.push({ x: px, y: py, z: pz, yaw: faceRoadYaw, scale: 1.0 });
          } else if (hVal < 0.85) {
            if (!isMunicipalOBBClearOfRoad(px, pz, 0.60, 0.35, faceRoadYaw + 0.18, 0.35)) continue;
            mb.shopAboard.push({ x: px, y: py, z: pz, yaw: faceRoadYaw + 0.18, scale: 1.0 });
          } else if (hVal < 0.93 && rc >= 3.8 && guard.isBuildingFree(px, pz, 2.8) && isMunicipalOBBClearOfRoad(px, pz, 1.50, 1.65, faceRoadYaw, 0.45)) {
            mb.streetKiosk.push({ x: px, y: py, z: pz, yaw: faceRoadYaw, scale: 1.0 });
          } else if (rc >= 4.4 && guard.isBuildingFree(px, pz, 2.8) && isMunicipalOBBClearOfRoad(px, pz, 0.85, 1.55, carParallelYaw, 0.45)) {
            mb.parkedMiniEV.push({ x: px, y: py, z: pz, yaw: carParallelYaw, scale: 1.0 });
          } else {
            if (!isMunicipalOBBClearOfRoad(px, pz, 1.90, 1.05, parallelYaw, 0.35)) continue;
            mb.parkedScooterRow.push({ x: px, y: py, z: pz, yaw: parallelYaw, scale: 1.0 });
          }
          cellMark(streetLifeCells, px, pz, nearShuguang ? 9.5 : 13.0);
          break;
        }
      }

      accDist = segEnd;
    }
  }

  // 7) 消灭核心城区空荡灰水泥广场荒漠（覆盖 东门/曙光东路/五星/风情港 开阔广场口袋，保留 >= 3.5m 通行廊道）
  for (let gx = -560; gx <= 220; gx += 16) {
    for (let gz = 140; gz <= 520; gz += 16) {
      const jitterX = gx + (((Math.abs(Math.sin(gx * 0.37 + gz * 0.71) * 43758.5) % 1) - 0.5) * 6.0);
      const jitterZ = gz + (((Math.abs(Math.sin(gx * 0.83 - gz * 0.29) * 43758.5) % 1) - 0.5) * 6.0);
      if (cellHas(streetLifeCells, jitterX, jitterZ, 12.0)) continue;
      if (isNearJunction(jitterX, jitterZ, 15 * 15)) continue;
      if (isNearCrosswalk(jitterX, jitterZ, 12)) continue;
      if (!isBasicSafeSpot(jitterX, jitterZ, 3.0)) continue;
      const rc = guard.roadClearance(jitterX, jitterZ, 24);
      if (!Number.isFinite(rc) || rc < 4.2 || rc > 20.0) continue;

      const py = sampleGroundY(jitterX, jitterZ);
      const rDir = typeof guard.nearestRoadDir === 'function' ? guard.nearestRoadDir(jitterX, jitterZ, 26) : null;
      const yaw = rDir ? Math.atan2(rDir[0], rDir[1]) : 0.35;
      const hVal = Math.abs(Math.sin(Math.round(jitterX * 2.1) * 91.7 + Math.round(jitterZ * 2.1) * 269.5) * 43758.5) % 1;
      const mb = getMBucket(jitterX, jitterZ);

      if (hVal < 0.36) {
        if (!isMunicipalOBBClearOfRoad(jitterX, jitterZ, 1.72, 0.87, yaw, 0.40)) continue;
        mb.plazaFlowerbed.push({ x: jitterX, y: py, z: jitterZ, yaw, scale: 1.0 });
      } else if (hVal < 0.64) {
        if (!isMunicipalOBBClearOfRoad(jitterX, jitterZ, 1.90, 1.05, yaw + Math.PI * 0.5, 0.40)) continue;
        mb.parkedScooterRow.push({ x: jitterX, y: py, z: jitterZ, yaw: yaw + Math.PI * 0.5, scale: 1.0 });
      } else if (hVal < 0.80) {
        if (!isMunicipalOBBClearOfRoad(jitterX, jitterZ, 0.85, 1.55, yaw, 0.40)) continue;
        mb.parkedMiniEV.push({ x: jitterX, y: py, z: jitterZ, yaw, scale: 1.0 });
      } else if (hVal < 0.92) {
        if (!isMunicipalOBBClearOfRoad(jitterX, jitterZ, 0.65, 0.50, yaw, 0.40)) continue;
        mb.vendingMachine.push({ x: jitterX, y: py, z: jitterZ, yaw, scale: 1.0 });
      } else {
        if (!isMunicipalOBBClearOfRoad(jitterX, jitterZ, 1.50, 1.65, yaw, 0.45)) continue;
        mb.streetKiosk.push({ x: jitterX, y: py, z: jitterZ, yaw, scale: 1.0 });
      }
      cellMark(streetLifeCells, jitterX, jitterZ, 12.0);
    }
  }

  return buckets;
}

function attachAnimeMunicipalToChunk(ctx, mBucket, materials = null) {
  if (!ctx || !mBucket || !ctx.municipalGroup) return;
  const protos =
    typeof AnimeFurniture.getAnimeCityFurniturePrototypes === 'function'
      ? AnimeFurniture.getAnimeCityFurniturePrototypes()
      : null;
  const lifeProtos = getLiuzhouStreetLifePrototypes(materials);

  const addInstanced = (proto, list) => {
    if (!proto || !Array.isArray(list) || list.length === 0) return;
    const im = makeInstancedLayer(proto.name, proto.geo, proto.mat, list, {
      castShadow: proto.castShadow,
      receiveShadow: proto.receiveShadow,
      skipAnimeOutline: proto.skipAnimeOutline,
    });
    if (!im) return;
    im.userData.obstacle = Boolean(proto.obstacle);
    if (proto.isThinBarrier) im.userData.isThinBarrier = true;
    ctx.municipalGroup.add(im);
  };

  // 按视觉优先级排列（预算收口时优先保留红绿灯、交通蓝龙门、电杆+高空黑线、广场花池/电驴、公交亭、护栏）
  if (protos) {
    addInstanced(protos.roadGantryPanel, mBucket.roadGantries);
    addInstanced(protos.roadGantryTruss, mBucket.roadGantries);
    addInstanced(protos.roadGantryPole, mBucket.roadGantries);
    addInstanced(protos.trafficLightArm, mBucket.trafficLights);
    addInstanced(protos.trafficLightPole, mBucket.trafficLights);
    addInstanced(protos.animePole, mBucket.animePoles);
    if (mBucket.cablePairs.length > 0 && typeof AnimeFurniture.buildChunkCatenaryCablesGeometry === 'function') {
      const cableGeo = AnimeFurniture.buildChunkCatenaryCablesGeometry(mBucket.cablePairs);
      if (cableGeo) {
        const wireMesh = new THREE.Mesh(cableGeo, protos.catenaryCableMat);
        wireMesh.name = 'Anime_ChunkCatenaryCables';
        wireMesh.castShadow = false;
        wireMesh.receiveShadow = false;
        wireMesh.userData.obstacle = false; // collision-allow-passthrough: overhead sky power cables
        wireMesh.userData.skipAnimeOutline = true;
        wireMesh.userData.noOutline = true;
        ctx.municipalGroup.add(wireMesh);
      }
    }
    addInstanced(protos.busShelterFrame, mBucket.busShelters);
    addInstanced(protos.busShelterBoard, mBucket.busShelters);
    addInstanced(protos.busShelterGlass, mBucket.busShelters);
    addInstanced(protos.curbGuardrail, mBucket.curbGuardrails);
  }

  // 柳州人行道与广场烟火气实体道具（全部显式 obstacle = true，纳入 MeshObstacleGrid 碰撞！）
  if (lifeProtos) {
    addInstanced(lifeProtos.plazaFlowerbed, mBucket.plazaFlowerbed);
    addInstanced(lifeProtos.parkedScooterRow, mBucket.parkedScooterRow);
    addInstanced(lifeProtos.vendingMachine, mBucket.vendingMachine);
    addInstanced(lifeProtos.shopAboard, mBucket.shopAboard);
    addInstanced(lifeProtos.streetKiosk, mBucket.streetKiosk);
    addInstanced(lifeProtos.parkedMiniEV, mBucket.parkedMiniEV);
  }
}

function createChunkContext(key, materials) {
  const group = new THREE.Group();
  group.name = `StreetChunk_${key}`;

  const mainGroup = new THREE.Group();
  mainGroup.name = `StreetChunk_${key}_Main`;
  const microGroup = new THREE.Group();
  microGroup.name = `StreetChunk_${key}_MicroProps`;
  microGroup.userData.isMicroPropGroup = true;
  const municipalGroup = new THREE.Group();
  municipalGroup.name = `StreetChunk_${key}_Municipal`;
  group.add(mainGroup, microGroup, municipalGroup);

  // 城市灯光场灯源（世界坐标）：{ x, y, z, radius, color, intensity, kind, ref }
  const lightSources = [];
  const _anchorWorld = new THREE.Vector3();

  const anim = {
    trees: [],
    lampMats: [],
    storeGlowMats: [],
    storeLights: [],
    signalMats: [],
    fanRotors: [],
    glassSheens: [],
    todCallbacks: [],
    updateCallbacks: [],
  };

  function registerSharedLampMat(mat) {
    if (mat && !anim.lampMats.includes(mat)) {
      anim.lampMats.push(mat);
    }
  }

  const disposables = [];

  function harvestHandles(obj) {
    if (!obj) return;
    obj.updateWorldMatrix(true, true);
    const collectFromNode = (node) => {
      const ud = node.userData;
      if (!ud) return;
      if (Array.isArray(ud.disposables) && ud.disposables.length > 0) {
        for (let i = 0; i < ud.disposables.length; i++) {
          if (typeof ud.disposables[i] === 'function') {
            disposables.push(ud.disposables[i]);
          }
        }
        ud.disposables.length = 0;
      }
      if (Array.isArray(ud.lightAnchors)) {
        for (const a of ud.lightAnchors) {
          _anchorWorld.copy(a.position).applyMatrix4(node.matrixWorld);
          lightSources.push({
            x: _anchorWorld.x,
            y: _anchorWorld.y,
            z: _anchorWorld.z,
            radius: a.radius,
            color: a.color,
            kind: a.kind || 'window',
            ref: a,
          });
        }
      }
      const hasNativeUpdate = typeof ud.update === 'function';
      if (hasNativeUpdate) {
        anim.updateCallbacks.push(ud.update);
      } else {
        if (ud.swayPivot) anim.trees.push(node);
        if (ud.signalMats) anim.signalMats.push(ud.signalMats);
        if (Array.isArray(ud.fanRotors)) anim.fanRotors.push(...ud.fanRotors);
      }
      if (typeof ud.setTimeOfDay === 'function') {
        anim.todCallbacks.push(ud.setTimeOfDay);
      } else {
        if (Array.isArray(ud.lampGlowMats)) anim.lampMats.push(...ud.lampGlowMats);
        if (ud.lampGlowMat) anim.lampMats.push(ud.lampGlowMat);
        if (Array.isArray(ud.storeGlowMats)) anim.storeGlowMats.push(...ud.storeGlowMats);
        if (Array.isArray(ud.ledPanelMats)) anim.storeGlowMats.push(...ud.ledPanelMats);
        if (Array.isArray(ud.lightboxGlowMats)) anim.storeGlowMats.push(...ud.lightboxGlowMats);
        if (Array.isArray(ud.storeLights)) anim.storeLights.push(...ud.storeLights);
        if (ud.storeLight) anim.storeLights.push({ light: ud.storeLight, baseIntensity: ud.storeLight.intensity || 2.2 });
      }
      if (Array.isArray(ud.glassSheens)) anim.glassSheens.push(...ud.glassSheens);
    };
    collectFromNode(obj);
    obj.traverse((child) => {
      if (child !== obj) collectFromNode(child);
    });
  }

  function place(obj, x, y, z, rotY = 0, isMicro = false) {
    if (!obj || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    (isMicro ? microGroup : mainGroup).add(obj);
    harvestHandles(obj);
    return obj;
  }

  let lastLightLevel = -1;
  function applyLampLevel(level) {
    if (level === lastLightLevel) return;
    lastLightLevel = level;
    const lampTarget = 0.22 + level * 0.99;
    const storeTarget = 0.24 + level * 0.72;
    const lightMul = 0.42 + level * 0.73;

    for (let i = 0; i < anim.lampMats.length; i++) {
      const m = anim.lampMats[i];
      if (m && 'emissiveIntensity' in m) m.emissiveIntensity = lampTarget;
    }
    for (let i = 0; i < anim.storeGlowMats.length; i++) {
      const m = anim.storeGlowMats[i];
      if (m && 'emissiveIntensity' in m) m.emissiveIntensity = storeTarget;
    }
    for (let i = 0; i < anim.storeLights.length; i++) {
      const item = anim.storeLights[i];
      if (item && item.light) item.light.intensity = (item.baseIntensity || 2.0) * lightMul;
    }
  }

  function applyChunkTimeOfDay(tod, level = tod === 'night' ? 1 : tod === 'sunset' ? 0.35 : 0) {
    applyLampLevel(level);
    for (let i = 0; i < anim.todCallbacks.length; i++) {
      anim.todCallbacks[i](tod);
    }
  }

  function updateChunkAnim(dt, elapsed, tod, nightGlow = tod === 'night' ? 1 : tod === 'sunset' ? 0.35 : 0) {
    for (let i = 0; i < anim.updateCallbacks.length; i++) {
      anim.updateCallbacks[i](dt, elapsed);
    }
    for (let i = 0; i < anim.trees.length; i++) {
      const tree = anim.trees[i];
      const pivot = tree.userData.swayPivot;
      if (!pivot) continue;
      const ph = tree.userData.swayPhase || i * 1.1;
      pivot.rotation.z = Math.sin(elapsed * 0.85 + ph) * 0.020 + Math.sin(elapsed * 1.85 + ph) * 0.005;
      pivot.rotation.x = Math.cos(elapsed * 0.68 + ph * 1.3) * 0.012;
    }
    for (let i = 0; i < anim.fanRotors.length; i++) {
      anim.fanRotors[i].rotation.x += dt * (2.4 + (i % 3) * 0.45);
    }
    if (anim.signalMats.length > 0) {
      const cycle = (elapsed % 24.0) / 24.0;
      let g = 0.08, a = 0.08, r = 0.08;
      if (cycle < 0.46) g = 1.30;
      else if (cycle < 0.56) a = 1.30;
      else r = 1.30;
      for (let i = 0; i < anim.signalMats.length; i++) {
        const sm = anim.signalMats[i];
        if (sm.green) sm.green.emissiveIntensity = g;
        if (sm.amber) sm.amber.emissiveIntensity = a;
        if (sm.red) sm.red.emissiveIntensity = r;
        if (sm.pedGreen) sm.pedGreen.emissiveIntensity = r;
        if (sm.pedRed) sm.pedRed.emissiveIntensity = Math.max(g, a);
      }
    }
    applyLampLevel(nightGlow);
  }

  function getAnimatedMaterialSet() {
    const set = new Set();
    for (let i = 0; i < anim.lampMats.length; i++) if (anim.lampMats[i]) set.add(anim.lampMats[i]);
    for (let i = 0; i < anim.storeGlowMats.length; i++) if (anim.storeGlowMats[i]) set.add(anim.storeGlowMats[i]);
    for (let i = 0; i < anim.glassSheens.length; i++) if (anim.glassSheens[i]) set.add(anim.glassSheens[i]);
    for (let i = 0; i < anim.signalMats.length; i++) {
      const sm = anim.signalMats[i];
      if (!sm) continue;
      if (sm.green) set.add(sm.green);
      if (sm.amber) set.add(sm.amber);
      if (sm.red) set.add(sm.red);
      if (sm.pedGreen) set.add(sm.pedGreen);
      if (sm.pedRed) set.add(sm.pedRed);
    }
    return set;
  }

  function clearRefs() {
    anim.trees.length = 0;
    anim.lampMats.length = 0;
    anim.storeGlowMats.length = 0;
    anim.storeLights.length = 0;
    anim.signalMats.length = 0;
    anim.fanRotors.length = 0;
    anim.glassSheens.length = 0;
    anim.todCallbacks.length = 0;
    anim.updateCallbacks.length = 0;
    lightSources.length = 0;
    if (Array.isArray(ctxObj.mainShadowCasters)) ctxObj.mainShadowCasters.length = 0;
  }

  const ctxObj = {
    key,
    group,
    mainGroup,
    microGroup,
    municipalGroup,
    lightSources,
    disposables,
    place,
    harvestHandles,
    registerSharedLampMat,
    applyChunkTimeOfDay,
    updateChunkAnim,
    getAnimatedMaterialSet,
    clearRefs,
    materials,
  };
  return ctxObj;
}

/* ============================================================================
 * 6. 零穿模开阔示范街角构建器 + 全城 6.4km 路边分块合并注册
 * ============================================================================ */

function createBinjiangHeroSteps(ctx, mapCtx, guard, materials) {
  const y = FENGQING_EAST_PARK_Y;
  const shopYaw = Math.PI - 0.18;
  const canPlaceOnPlaza = (x, z, minRoadClear = 2.0) => {
    if (!isInsidePlinth(x, z, -16)) return false;
    if (guard && guard.isInWater(x, z)) return false;
    if (guard && guard.roadClearance(x, z) < minRoadClear) return false;
    if (guard && !guard.isBuildingFree(x, z, 1.5)) return false;
    return true;
  };
  const drifts = [];
  const bjTrees = [
    [-219.0, 457.8, 1.00, 103],
    [-213.2, 459.0, 0.96, 163],
    [-187.8, 464.0, 1.02, 131],
  ];

  return [
    () => {
      if (canPlaceOnPlaza(-199.0, 462.0, 3.0)) {
        ctx.place(createLiuzhouCornerShop('tongshui', materials), -199.0, y, 462.0, shopYaw, false);
      }
    },
    () => {
      if (canPlaceOnPlaza(-206.4, 460.2, 3.0)) {
        ctx.place(createDetailedVendingMachine('tongshui', materials), -206.4, y, 460.2, shopYaw, false);
      }
      if (canPlaceOnPlaza(-208.4, 459.8, 3.0)) {
        ctx.place(createDetailedStreetFurniture('trash_bins', materials), -208.4, y, 459.8, shopYaw, true);
      }
    },
    () => {
      if (canPlaceOnPlaza(-192.0, 462.8, 3.0)) {
        ctx.place(createDetailedBicycleRack(4, materials), -192.0, y, 462.8, shopYaw + 0.06, true);
      }
      if (canPlaceOnPlaza(-202.5, 458.3, 3.0)) {
        ctx.place(createDetailedStreetFurniture('flower_pots', materials), -202.5, y, 458.3, shopYaw, true);
      }
      if (canPlaceOnPlaza(-195.5, 459.6, 3.0)) {
        ctx.place(createDetailedStreetFurniture('flower_pots', materials), -195.5, y, 459.6, shopYaw - 0.2, true);
      }
      if (canPlaceOnPlaza(-211.0, 459.0, 3.0)) {
        ctx.place(createDetailedStreetFurniture('notice_board', materials), -211.0, y, 459.0, shopYaw - 0.22, true);
      }
      if (canPlaceOnPlaza(-193.6, 464.5, 3.0)) {
        ctx.place(createDetailedStreetFurniture('ac_units', materials), -193.6, y, 464.5, shopYaw - Math.PI * 0.5, true);
      }
    },
    () => {
      const lampPts = [
        [-217.5, 456.0],
        [-208.5, 457.7],
        [-189.5, 461.2],
      ];
      for (const [lx, lz] of lampPts) {
        if (canPlaceOnPlaza(lx, lz, 2.5)) {
          ctx.place(createDetailedStreetFurniture('street_lamp', materials), lx, y, lz, shopYaw, false);
        }
      }
      const railPts = [
        [-214.5, 456.8],
        [-210.5, 457.5],
        [-192.5, 460.8],
        [-188.0, 461.6],
      ];
      for (const [gx, gz] of railPts) {
        if (canPlaceOnPlaza(gx, gz, 2.5)) {
          ctx.place(createDetailedStreetFurniture('guardrail', materials), gx, y, gz, shopYaw, true);
        }
      }
      if (canPlaceOnPlaza(-216.0, 457.2, 2.5)) {
        ctx.place(createDetailedStreetFurniture('street_sign', materials), -216.0, y, 457.2, shopYaw - 0.35, true);
      }
    },
    () => {
      if (canPlaceOnPlaza(-220.5, 455.8, 2.5) && canPlaceOnPlaza(-186.5, 462.1, 2.5)) {
        const pA = { x: -220.5, y, z: 455.8 };
        const pB = { x: -186.5, y, z: 462.1 };
        const poles = createUtilityPolePair(pA, pB, materials);
        if (poles) {
          ctx.mainGroup.add(poles);
          ctx.harvestHandles(poles);
        }
      }
    },
    () => {
      const [tx, tz, sc, sd] = bjTrees[0];
      if (canPlaceOnPlaza(tx, tz, 3.0)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, y, tz, 0, false);
        drifts.push([tx, tz, 2.4, 22]);
      }
    },
    () => {
      const [tx, tz, sc, sd] = bjTrees[1];
      if (canPlaceOnPlaza(tx, tz, 3.0)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, y, tz, 0.95, false);
        drifts.push([tx, tz, 2.4, 22]);
      }
    },
    () => {
      const [tx, tz, sc, sd] = bjTrees[2];
      if (canPlaceOnPlaza(tx, tz, 3.0)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, y, tz, 1.90, false);
        drifts.push([tx, tz, 2.4, 22]);
      }
      if (drifts.length > 0) {
        ctx.microGroup.add(createCurbPetalDrifts(drifts, y, 8112, materials));
      }
    },
  ];
}

function buildBinjiangBoulevardHero(ctx, mapCtx, guard, materials) {
  const steps = createBinjiangHeroSteps(ctx, mapCtx, guard, materials);
  for (let i = 0; i < steps.length; i++) steps[i]();
}

function createYaobuHeroSteps(ctx, mapCtx, guard, materials) {
  const cx = 1083.0;
  const cz = -186.5;
  const groundAt = (wx, wz) => {
    const h = mapCtx && typeof mapCtx.sampleHeight === 'function' ? mapCtx.sampleHeight(wx, wz) : -2.2;
    return Number.isFinite(h) ? h : -2.2;
  };
  const safeSpot = (wx, wz, clearance = 1.6) => {
    if (!isInsidePlinth(wx, wz, -16)) return false;
    if (guard && guard.isInWater(wx, wz)) return false;
    if (guard && !guard.isBuildingFree(wx, wz, clearance)) return false;
    return true;
  };
  if (!safeSpot(cx, cz - 3.5, 6.0)) return [];

  const y = groundAt(cx, cz);
  const drifts = [];
  const treeCoords = [
    [cx - 10.6, cz - 1.2, 1.0, 487],
    [cx + 10.4, cz - 1.0, 0.96, 504],
    [cx - 9.8, cz + 8.0, 0.98, 521],
  ];

  return [
    () => {
      ctx.place(createLiuzhouCornerShop('tongshui', materials), cx, groundAt(cx, cz - 3.5), cz - 3.5, SHOP_FRONT_YAW_OFFSET, false);
    },
    () => {
      if (safeSpot(cx - 5.9, cz - 1.6)) ctx.place(createDetailedVendingMachine('tongshui', materials), cx - 5.9, groundAt(cx - 5.9, cz - 1.6), cz - 1.6, 0, false);
      if (safeSpot(cx - 7.4, cz - 1.2)) ctx.place(createDetailedStreetFurniture('trash_bins', materials), cx - 7.4, groundAt(cx - 7.4, cz - 1.2), cz - 1.2, 0, true);
    },
    () => {
      if (safeSpot(cx + 6.4, cz + 0.8)) ctx.place(createDetailedBicycleRack(3, materials), cx + 6.4, groundAt(cx + 6.4, cz + 0.8), cz + 0.8, -0.15, true);
      if (safeSpot(cx - 7.8, cz + 1.4)) ctx.place(createDetailedStreetFurniture('notice_board', materials), cx - 7.8, groundAt(cx - 7.8, cz + 1.4), cz + 1.4, 0.2, true);
      if (safeSpot(cx - 8.2, cz + 3.6)) ctx.place(createDetailedStreetFurniture('street_lamp', materials), cx - 8.2, groundAt(cx - 8.2, cz + 3.6), cz + 3.6, 0, false);
      if (safeSpot(cx + 8.2, cz + 3.6)) ctx.place(createDetailedStreetFurniture('street_lamp', materials), cx + 8.2, groundAt(cx + 8.2, cz + 3.6), cz + 3.6, 0, false);
    },
    () => {
      const [tx, tz, sc, sd] = treeCoords[0];
      if (safeSpot(tx, tz, 2.2)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, groundAt(tx, tz), tz, 0, false);
        drifts.push([tx, tz, 2.4, 20]);
      }
    },
    () => {
      const [tx, tz, sc, sd] = treeCoords[1];
      if (safeSpot(tx, tz, 2.2)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, groundAt(tx, tz), tz, 0.9, false);
        drifts.push([tx, tz, 2.4, 20]);
      }
    },
    () => {
      const [tx, tz, sc, sd] = treeCoords[2];
      if (safeSpot(tx, tz, 2.2)) {
        ctx.place(createSculptedBauhiniaTree(sd, sc, materials), tx, groundAt(tx, tz), tz, 1.8, false);
        drifts.push([tx, tz, 2.4, 20]);
      }
      if (drifts.length > 0) {
        ctx.microGroup.add(createCurbPetalDrifts(drifts, y, 8487, materials));
      }
    },
  ];
}

function buildYaobuSouthPlazaHero(ctx, mapCtx, guard, materials) {
  const steps = createYaobuHeroSteps(ctx, mapCtx, guard, materials);
  for (let i = 0; i < steps.length; i++) steps[i]();
}

// 区块静态零件合并：精雕资产由成百上千个独立网格组成，逐个提交绘制是街景卡顿的主因。
// 加载区块时先跑一遍动画与夜间时段，找出会动/会切换显隐的零件保持独立，其余按材质合并。
const chunkMergeTotals = { before: 0, after: 0 };
// 露天空地探测器（由 createStreetChunkStreamer 的 openSpace 选项注入）
let _openSpaceSampler = null;
const HERO_NON_OBSTACLE_RE =
  /awning|lantern|menuboard|terrazzofloor|baseplinth|basemolding|petal|blossom|foliage|canopy|crown|wire|cable|glow|bulb|halo|crosswalk|tactile/i;
const HERO_THIN_BARRIER_RE =
  /guardrail|rail|rack|bicycle|counter|table|chair|bench|bollard|pole|post|sign|board|pot|bin|vending|ac_units|slat|frame|glass|wall|pier|door|cooler|cabinet|wainscot/i;

function tagChunkStaticCollisions(container) {
  container.traverse((o) => {
    if (!o || !o.isMesh || o.isInstancedMesh) return;
    let ancestorNonObs = false;
    let ancestorThin = false;
    let ancestorHeroSolid = false;
    for (let p = o; p && p !== container; p = p.parent) {
      if (p.userData && p.userData.obstacle === false) {
        ancestorNonObs = true;
        break;
      }
      const pn = p.name || '';
      if (HERO_NON_OBSTACLE_RE.test(pn)) {
        ancestorNonObs = true;
        break;
      }
      if (HERO_THIN_BARRIER_RE.test(pn)) {
        ancestorThin = true;
      }
      if (/^(?:LiuzhouCornerShop_|DetailedVendingMachine_|DetailedBicycleRack|StreetFurniture_|UtilityPolePair)/i.test(pn)) {
        ancestorHeroSolid = true;
      }
    }
    if (typeof o.userData.obstacle !== 'boolean') {
      if (ancestorNonObs) {
        o.userData.obstacle = false;
      } else if (ancestorHeroSolid) {
        o.userData.obstacle = true;
      } else {
        o.userData.obstacle = classifyObstacleObject(o);
      }
    }
    if (o.userData.obstacle === true && (ancestorThin || HERO_THIN_BARRIER_RE.test(o.name || ''))) {
      o.userData.isThinBarrier = true;
    }
  });
}

function hasPlainMergeableMesh(container) {
  let count = 0;
  container.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) count++;
  });
  return count > 1;
}

function buildStaticMaterialDedupeKey(m) {
  const cHex = m.color ? m.color.getHex() : -1;
  const eHex = m.emissive ? m.emissive.getHex() : -1;
  const eInt = Number.isFinite(m.emissiveIntensity) ? Math.round(m.emissiveIntensity * 1000) : 0;
  const rough = Number.isFinite(m.roughness) ? Math.round(m.roughness * 1000) : -1;
  const metal = Number.isFinite(m.metalness) ? Math.round(m.metalness * 1000) : -1;
  const cc = Number.isFinite(m.clearcoat) ? Math.round(m.clearcoat * 1000) : -1;
  const ccr = Number.isFinite(m.clearcoatRoughness) ? Math.round(m.clearcoatRoughness * 1000) : -1;
  const op = Number.isFinite(m.opacity) ? Math.round(m.opacity * 1000) : 1000;
  const at = Number.isFinite(m.alphaTest) ? Math.round(m.alphaTest * 1000) : 0;
  const bs = Number.isFinite(m.bumpScale) ? Math.round(m.bumpScale * 1000) : 0;
  const progKey = typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : '';
  const hasObc = m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? 1 : 0;
  const ud = m.userData || {};
  return [
    m.type,
    cHex,
    eHex,
    eInt,
    rough,
    metal,
    cc,
    ccr,
    m.transparent ? 1 : 0,
    op,
    at,
    m.side,
    m.depthWrite ? 1 : 0,
    m.depthTest ? 1 : 0,
    m.blending,
    m.vertexColors ? 1 : 0,
    m.flatShading ? 1 : 0,
    m.polygonOffset ? `${m.polygonOffsetFactor}_${m.polygonOffsetUnits}` : '0',
    m.map ? m.map.uuid : '',
    m.emissiveMap ? m.emissiveMap.uuid : '',
    m.bumpMap ? `${m.bumpMap.uuid}_${bs}` : '',
    m.normalMap ? m.normalMap.uuid : '',
    m.roughnessMap ? m.roughnessMap.uuid : '',
    m.alphaMap ? m.alphaMap.uuid : '',
    m.gradientMap ? m.gradientMap.uuid : '',
    progKey,
    hasObc,
    ud.skipAnimeOutline ? 1 : 0,
    ud.noOutline ? 1 : 0,
    ud.isAnimeGlass ? 1 : 0,
  ].join('|');
}

/**
 * 合并前对同一示范街角内多个资产创建的等值静态材质做去重合并（如 3 盏路灯 / 4 段护栏 / 3 棵紫荆树 / 商铺装饰件），
 * 使 StaticMerge 能跨物件合批，同时安全释放冗余材质并退订其多余的昼夜/白模监听。
 */
function dedupeChunkStaticMaterials(ctx, dynamic, libMatSet) {
  const protectedMats = typeof ctx.getAnimatedMaterialSet === 'function' ? ctx.getAnimatedMaterialSet() : new Set();
  if (libMatSet) {
    for (const m of libMatSet) protectedMats.add(m);
  }
  const isNodeDynamic = (node, container) => {
    for (let p = node; p && p !== container; p = p.parent) {
      if (dynamic.has(p) || (p.userData && p.userData.noMerge)) return true;
    }
    return false;
  };
  for (const container of [ctx.mainGroup, ctx.microGroup]) {
    container.traverse((o) => {
      if (!o || !o.isMesh || !o.material) return;
      if (o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || isNodeDynamic(o, container)) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < mats.length; i++) if (mats[i]) protectedMats.add(mats[i]);
      }
    });
  }

  const canonicalByKey = new Map();
  const replacedMats = new Set();
  for (const container of [ctx.mainGroup, ctx.microGroup]) {
    container.traverse((o) => {
      if (!o || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      if (Array.isArray(o.material) || !o.material) return;
      if (isNodeDynamic(o, container)) return;
      const m = o.material;
      if (
        protectedMats.has(m) ||
        m.userData?.shared ||
        m.userData?.__lzShared ||
        m.userData?.noMerge ||
        typeof m.userData?.setTargetEmissive === 'function'
      ) {
        return;
      }
      const key = buildStaticMaterialDedupeKey(m);
      const canon = canonicalByKey.get(key);
      if (canon && canon !== m) {
        o.material = canon;
        replacedMats.add(m);
      } else if (!canon) {
        canonicalByKey.set(key, m);
      }
    });
  }

  if (replacedMats.size === 0) return;
  const stillReferenced = new Set();
  ctx.group.traverse((o) => {
    if (!o || !o.material) return;
    if (Array.isArray(o.material)) {
      for (let i = 0; i < o.material.length; i++) if (o.material[i]) stillReferenced.add(o.material[i]);
    } else {
      stillReferenced.add(o.material);
    }
  });
  for (const m of replacedMats) {
    if (stillReferenced.has(m) || protectedMats.has(m)) continue;
    if (typeof m.dispose === 'function') {
      try {
        m.dispose();
      } catch {
        /* ignore */
      }
    }
  }
}

function createChunkMergeSteps(ctx, libMatSet) {
  let needMerge = false;
  let dynamic = null;
  let before = 0;
  let after = 0;
  const getBucketTag = (m) => `${m.userData?.obstacle ? 1 : 0}_${m.userData?.isThinBarrier ? 1 : 0}`;
  const onMergedMesh = (mergedMesh, items) => {
    const first = items[0]?.mesh;
    if (!first || !first.userData) return;
    if (typeof first.userData.obstacle === 'boolean') {
      mergedMesh.userData.obstacle = first.userData.obstacle;
    }
    if (first.userData.isThinBarrier) {
      mergedMesh.userData.isThinBarrier = true;
    }
  };

  return [
    () => {
      tagChunkStaticCollisions(ctx.mainGroup);
      tagChunkStaticCollisions(ctx.microGroup);
      needMerge = hasPlainMergeableMesh(ctx.mainGroup) || hasPlainMergeableMesh(ctx.microGroup);
      if (needMerge) {
        dynamic = findDynamicObjects(ctx.group, () => {
          ctx.applyChunkTimeOfDay('night');
          ctx.updateChunkAnim(0.05, 3.7, 'night');
        });
        ctx.updateChunkAnim(0, 0, 'day');
        dedupeChunkStaticMaterials(ctx, dynamic, libMatSet);
      }
    },
    () => {
      if (needMerge) {
        const r = mergeStaticMeshes(ctx.mainGroup, { dynamic, getBucketTag, onMergedMesh });
        before += r.before;
        after += r.after;
      }
    },
    () => {
      if (needMerge) {
        const r = mergeStaticMeshes(ctx.microGroup, { dynamic, getBucketTag, onMergedMesh });
        before += r.before;
        after += r.after;
      }
      ctx.mergeStats = { before, after };
      chunkMergeTotals.before += before;
      chunkMergeTotals.after += after;

      const mainShadowCasters = [];
      ctx.mainGroup.traverse((o) => {
        if (o.isMesh && o.castShadow) mainShadowCasters.push(o);
      });
      ctx.mainShadowCasters = mainShadowCasters;
      ctx._mainShadowsOn = true;

      const microShadowCasters = [];
      const microSmallShadowCasters = [];
      const SMALL_MICRO_SHADOW_RE = /Trash|Bollard|Planter|LawnShrub|Bench|TreeSeat|Flower|AcUnit|Guardrail/i;
      ctx.microGroup.traverse((o) => {
        if (o.isMesh && o.castShadow) {
          microShadowCasters.push(o);
          if (SMALL_MICRO_SHADOW_RE.test(o.name || '')) {
            microSmallShadowCasters.push(o);
          }
        }
      });
      ctx.microShadowCasters = microShadowCasters;
      ctx.microSmallShadowCasters = microSmallShadowCasters;
      ctx._microShadowsOn = true;

      const municipalShadowCasters = [];
      if (ctx.municipalGroup) {
        ctx.municipalGroup.traverse((o) => {
          if (o.isMesh && o.castShadow) municipalShadowCasters.push(o);
        });
      }
      ctx.municipalShadowCasters = municipalShadowCasters;
      ctx._muniShadowsOn = true;
    },
  ];
}

function mergeChunkStatics(ctx, libMatSet = null) {
  const steps = createChunkMergeSteps(ctx, libMatSet);
  for (let i = 0; i < steps.length; i++) steps[i]();
}

function createIncrementalChunkBuilder(key, cx, cz, bucket, mBucket, hero, mapCtx, guard, roadShared, materials, libMatSet) {
  const ctx = createChunkContext(key, materials);
  const heroSteps = hero && typeof hero.createSteps === 'function' ? hero.createSteps(ctx) : [];
  let heroIdx = 0;
  let mergeSteps = null;
  let mergeIdx = 0;
  let stage = bucket && !bucket._filtered ? 0 : heroSteps.length > 0 ? 1 : 2;
  let aborted = false;
  let finished = false;

  const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  const nowMs = () => (hasPerf ? performance.now() : 0);

  function step(budgetMs = FRAME_BUILD_BUDGET_MS) {
    if (aborted || finished) return finished;
    const tStart = nowMs();
    const isBounded = Number.isFinite(budgetMs) && budgetMs < 1e6;
    const remainingMs = () => (isBounded ? Math.max(0, budgetMs - (nowMs() - tStart)) : Infinity);
    let didWork = false;

    while (!aborted && !finished) {
      if (didWork && isBounded && nowMs() - tStart >= budgetMs) {
        return false;
      }
      if (stage === 0) {
        const doneFilter = stepFilterBucketWithGuard(bucket, mapCtx, guard, roadShared, remainingMs(), _openSpaceSampler);
        didWork = true;
        if (!doneFilter) return false;
        stage = heroSteps.length > 0 ? 1 : 2;
        continue;
      }
      if (stage === 1) {
        if (heroIdx < heroSteps.length) {
          heroSteps[heroIdx++]();
          didWork = true;
          continue;
        }
        stage = 2;
        continue;
      }
      if (stage === 2) {
        if (bucket) {
          attachRoadsideInstancesToChunk(ctx, bucket, mapCtx, guard, roadShared, materials);
          didWork = true;
        }
        stage = 3;
        continue;
      }
      if (stage === 3) {
        if (mBucket) {
          attachAnimeMunicipalToChunk(ctx, mBucket, materials);
          didWork = true;
        }
        mergeSteps = createChunkMergeSteps(ctx, libMatSet);
        mergeIdx = 0;
        stage = 4;
        continue;
      }
      if (stage === 4) {
        if (mergeSteps && mergeIdx < mergeSteps.length) {
          mergeSteps[mergeIdx++]();
          didWork = true;
          continue;
        }
        finished = true;
        return true;
      }
    }
    return finished;
  }

  function abort() {
    if (aborted || finished) return;
    aborted = true;
    disposeChunkContext(ctx, libMatSet);
  }

  return { key, cx, cz, ctx, step, abort };
}

function registerCityStreamingChunks(registry, roadsideBuckets, municipalBuckets, mapCtx, guard, roadShared, materials, libMatSet) {
  // 收集全部需要注册的区块键（全城路边区块 + 市政骨骼区块 + 2 个开阔零碰撞示范街角）
  const heroBuilders = new Map();
  heroBuilders.set('-2_2', {
    cx: -2,
    cz: 2,
    label: '滨江东路沿江花街',
    build: (ctx) => buildBinjiangBoulevardHero(ctx, mapCtx, guard, materials),
    createSteps: (ctx) => createBinjiangHeroSteps(ctx, mapCtx, guard, materials),
  });
  heroBuilders.set('6_-2', {
    cx: 6,
    cz: -2,
    label: '窑埠古镇南广场街角',
    build: (ctx) => buildYaobuSouthPlazaHero(ctx, mapCtx, guard, materials),
    createSteps: (ctx) => createYaobuHeroSteps(ctx, mapCtx, guard, materials),
  });

  const allKeys = new Set([
    ...roadsideBuckets.keys(),
    ...(municipalBuckets ? municipalBuckets.keys() : []),
    ...heroBuilders.keys(),
  ]);
  for (const key of allKeys) {
    const bucket = roadsideBuckets.get(key) || null;
    const mBucket = municipalBuckets ? municipalBuckets.get(key) || null : null;
    const hero = heroBuilders.get(key) || null;
    const cx = bucket ? bucket.cx : mBucket ? mBucket.cx : hero.cx;
    const cz = bucket ? bucket.cz : mBucket ? mBucket.cz : hero.cz;
    const label = hero ? hero.label : `柳州路网区块 ${key}`;

    const createBuilder = () =>
      createIncrementalChunkBuilder(key, cx, cz, bucket, mBucket, hero, mapCtx, guard, roadShared, materials, libMatSet);

    registry.set(key, {
      key,
      cx,
      cz,
      label,
      createBuilder,
      builderFn: () => {
        const job = createBuilder();
        job.step(Infinity);
        return job.ctx;
      },
    });
  }
}

/* ============================================================================
 * 7. 主工厂导出：createStreetChunkStreamer
 * ============================================================================ */

export function createStreetChunkStreamer(...args) {
  return finishBuild(streetChunkSteps(...args));
}

export function createStreetChunkStreamerAsync(options, yieldIfNeeded) {
  return finishBuildAsync(streetChunkSteps(options), yieldIfNeeded);
}

function* streetChunkSteps(arg0, arg1, arg2, arg3, arg4) {
  const isOpts =
    arg0 &&
    typeof arg0 === 'object' &&
    ('geometryData' in arg0 || 'urbanData' in arg0 || 'mapCtx' in arg0 || 'materials' in arg0 || 'onChunkChange' in arg0);
  const geometryData = isOpts ? arg0.geometryData : arg0;
  const mapCtx = isOpts ? arg0.mapCtx : arg2;
  const roadShared = isOpts ? arg0.roadShared : arg3;
  const materials = isOpts ? arg0.materials : arg4;
  const onChunkChange = isOpts && typeof arg0.onChunkChange === 'function' ? arg0.onChunkChange : null;
  // 区块生成后、显示前的准备（例如异步预编译着色器，避免进区块那一帧当场编译卡顿）
  const prepareChunk = isOpts && typeof arg0.prepareChunk === 'function' ? arg0.prepareChunk : null;
  _openSpaceSampler = isOpts && typeof arg0.openSpace === 'function' ? arg0.openSpace : null;
  const initQualityTier = isOpts && typeof arg0.qualityTier === 'string' && arg0.qualityTier ? arg0.qualityTier : (isOpts && arg0.mobileLite ? 'mobile' : 'high');
  let currentQualityTier = initQualityTier;
  let isMobileTier = Boolean((isOpts && arg0.mobileLite) || currentQualityTier === 'mobile');
  const pendingChunks = new Map(); // key -> { cx, cz, ctx }
  let activeBuildJob = null; // 当前正在按帧时间片推进的单个区块构建任务
  let protoWarmStep = 0; // 分帧预热 4 套共享原型库，消除首个区块加载时的 38ms 冷启动尖峰
  let disposed = false;
  let lastCx = NaN;
  let lastCz = NaN;
  let lastNightGlow = NaN;
  const _muniCandidates = [];

  const root = new THREE.Group();
  root.name = 'StreetChunkStreamer';

  const chunksGroup = new THREE.Group();
  chunksGroup.name = 'StreamedStreetChunks';
  root.add(chunksGroup);

  const urbanData = isOpts ? arg0.urbanData : arg1;
  const guard = geometryData && mapCtx ? createUrbanCollisionGuard(geometryData, mapCtx, roadShared) : null;
  const gateForecourtGuard = createGateForecourtGuard(urbanData);
  if (guard) {
    guard.isNearAnyGate = gateForecourtGuard.isBlocked;
  }
  const libMatSet = collectLibraryMaterialSet(materials);

  // 1. 启动阶段纯数学索引全城 7.4km 路边分块 + 纯代码日漫市政街景骨骼（红绿灯/蓝龙门/公交亭/白蓝护栏/新海诚电杆与天际线）
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const roadsideBuckets = yield* buildCityRoadsideChunkIndex(geometryData, mapCtx, roadShared, guard);
  yield* addPlazaScatter(roadsideBuckets, geometryData, urbanData);
  addRiversidePromenade(roadsideBuckets, geometryData, mapCtx);
  const municipalBuckets = yield* buildAnimeMunicipalChunkIndex(geometryData, mapCtx, roadShared, guard);
  clearArcadePaths(geometryData?.roads, roadsideBuckets, municipalBuckets);
  const indexBuildMs = typeof performance !== 'undefined' ? Number((performance.now() - t0).toFixed(1)) : 0;

  let indexedDrains = 0;
  let indexedTrashBins = 0;
  let indexedTrees = 0;
  let indexedLamps = 0;
  for (const b of roadsideBuckets.values()) {
    indexedDrains += b.drains.length;
    indexedTrashBins += b.trashBins.length;
    indexedTrees += b.bauhiniaTrees.length + b.greenTrees.length;
    indexedLamps += b.lamps.length;
  }

  let indexedTrafficLights = 0;
  let indexedRoadGantries = 0;
  let indexedBusShelters = 0;
  let indexedGuardrails = 0;
  let indexedAnimePoles = 0;
  let indexedCableSpans = 0;
  let indexedStreetLifeProps = 0;
  for (const mb of municipalBuckets.values()) {
    indexedTrafficLights += mb.trafficLights.length;
    indexedRoadGantries += mb.roadGantries.length;
    indexedBusShelters += mb.busShelters.length;
    indexedGuardrails += mb.curbGuardrails.length;
    indexedAnimePoles += mb.animePoles.length;
    indexedCableSpans += mb.cablePairs.length;
    indexedStreetLifeProps +=
      mb.parkedScooterRow.length +
      mb.parkedMiniEV.length +
      mb.vendingMachine.length +
      mb.shopAboard.length +
      mb.streetKiosk.length +
      mb.plazaFlowerbed.length;
  }

  const registry = new Map();
  registerCityStreamingChunks(registry, roadsideBuckets, municipalBuckets, mapCtx, guard, roadShared, materials, libMatSet);

  const loadedChunks = new Map(); // chunkKey -> { key, cx, cz, ctx }

  // 2. 本地跟随 400 片立体洋紫荆飘落花瓣（48m × 48m；移动端收紧至 140 片省顶点）
  const petals = createStreetSakuraPetals(materials, isOpts ? arg0.outdoorPetalScale : null);
  if (isMobileTier && petals?.mesh) {
    petals.mesh.count = 140;
  }
  root.add(petals.mesh);

  // 3. Clay / Toon 双态自动同步（纯白膜下整组隐藏）
  let currentMode = materials && materials.mode === 'clay' ? 'clay' : 'toon';
  let currentTod = 'day';
  let currentPbrMix = currentMode === 'toon' ? 1.0 : 0.0;
  let internalElapsed = 0;

  if (typeof AnimeFurniture.setAnimeFurniturePbrMix === 'function') {
    AnimeFurniture.setAnimeFurniturePbrMix(currentPbrMix);
  }
  setLiuzhouStreetLifePbrMix(currentPbrMix);
  root.visible = currentMode === 'toon';
  const unsubscribeMode =
    materials && typeof materials.onModeChange === 'function'
      ? materials.onModeChange((mode) => {
          currentMode = mode === 'toon' ? 'toon' : 'clay';
          currentPbrMix = currentMode === 'toon' ? 1.0 : 0.0;
          if (typeof AnimeFurniture.setAnimeFurniturePbrMix === 'function') {
            AnimeFurniture.setAnimeFurniturePbrMix(currentPbrMix);
          }
          setLiuzhouStreetLifePbrMix(currentPbrMix);
          root.visible = currentMode === 'toon';
          if (currentMode === 'clay') {
            petals.mesh.visible = false;
          }
        })
      : () => {};

  const stats = {
    qualityTier: currentQualityTier,
    isMobileTier,
    chunkSize: CHUNK_SIZE,
    activeChunkCount: 0,
    activeChunkKeys: [],
    loadedCountTotal: 0,
    unloadedCountTotal: 0,
    registeredChunkCount: registry.size,
    currentChunkKey: '',
    altitudeCulled: false,
    indexBuildMs,
    indexedDrains,
    indexedTrashBins,
    indexedTrees,
    indexedLamps,
    indexedTrafficLights,
    indexedRoadGantries,
    indexedBusShelters,
    indexedGuardrails,
    indexedAnimePoles,
    indexedCableSpans,
    indexedStreetLifeProps,
    mergeTotals: chunkMergeTotals,
  };

  function syncActiveStats() {
    stats.activeChunkCount = loadedChunks.size;
    stats.activeChunkKeys = [...loadedChunks.keys()].sort();
  }

  function setTimeOfDay(tod) {
    const next = tod === 'night' || tod === 'sunset' ? tod : 'day';
    currentTod = next;
    lastNightGlow = NaN;
    if (typeof AnimeFurniture.setAnimeFurnitureTimeOfDay === 'function') {
      AnimeFurniture.setAnimeFurnitureTimeOfDay(next);
    }
    setLiuzhouStreetLifeNightGlow(next);
    const proto = resolveRoadsidePrototypes(materials);
    if (proto && typeof proto.setTimeOfDay === 'function') {
      proto.setTimeOfDay(next);
    }
    for (const entry of loadedChunks.values()) {
      entry.ctx.applyChunkTimeOfDay(next);
    }
    petals.setTimeOfDay(next);
  }

  function setPbrMix(mix) {
    const m = THREE.MathUtils.clamp(Number.isFinite(Number(mix)) ? Number(mix) : 1.0, 0, 1);
    currentPbrMix = m;
    if (typeof AnimeFurniture.setAnimeFurniturePbrMix === 'function') {
      AnimeFurniture.setAnimeFurniturePbrMix(m);
    }
    setLiuzhouStreetLifePbrMix(m);
  }

  function setQualityTier(tier) {
    const norm = typeof tier === 'string' && tier ? tier : 'high';
    const nextMobile = norm === 'mobile';
    currentQualityTier = norm;
    stats.qualityTier = norm;
    if (nextMobile === isMobileTier) return;
    isMobileTier = nextMobile;
    stats.isMobileTier = isMobileTier;
    if (petals?.mesh) {
      petals.mesh.count = isMobileTier ? 140 : (getMapTextureScale() < 0.99 ? 180 : 400);
    }
    for (const entry of loadedChunks.values()) {
      entry.ctx._mainShadowsOn = null;
      entry.ctx._microShadowsOn = null;
      entry.ctx._muniShadowsOn = null;
    }
  }

  const _focusTmp = { x: -213.0, y: 1.5, z: 451.5 };
  const _camTmp = { x: -244.0, y: 8.2, z: 466.0 };

  function update(dt = 0.016, elapsed, focusPos, cameraPos, timeOfDay, nightGlow) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    internalElapsed = Number.isFinite(elapsed) ? elapsed : internalElapsed + safeDt;

    if (timeOfDay && timeOfDay !== currentTod) {
      setTimeOfDay(timeOfDay);
    }

    readXYZ(focusPos, _focusTmp);
    const hasCam = readXYZ(cameraPos, _camTmp);
    const camY = hasCam ? _camTmp.y : _focusTmp.y + 10.0;

    const cx = chunkCoord(_focusTmp.x);
    const cz = chunkCoord(_focusTmp.z);
    if (cx !== lastCx || cz !== lastCz) {
      stats.currentChunkKey = makeChunkKey(cx, cz);
      lastCx = cx;
      lastCz = cz;
    }

    let chunkTopologyChanged = false;

    // 1) 卸载距离超过 2 格（>320m）的旧区块并释放区块级实例缓冲；若正在构建中的区块已滑出卸载半径则立刻中止释放
    if (
      activeBuildJob &&
      (Math.abs(activeBuildJob.cx - cx) > UNLOAD_RADIUS_CHUNKS || Math.abs(activeBuildJob.cz - cz) > UNLOAD_RADIUS_CHUNKS)
    ) {
      activeBuildJob.abort();
      activeBuildJob = null;
    }
    for (const [key, entry] of loadedChunks.entries()) {
      if (Math.abs(entry.cx - cx) > UNLOAD_RADIUS_CHUNKS || Math.abs(entry.cz - cz) > UNLOAD_RADIUS_CHUNKS) {
        chunksGroup.remove(entry.ctx.group);
        disposeChunkContext(entry.ctx, libMatSet);
        loadedChunks.delete(key);
        stats.unloadedCountTotal++;
        chunkTopologyChanged = true;
      }
    }

    // 2) 分帧预热 4 套路边/街景/市政/烟火气共享原型库（每帧最多初始化 1 套，彻底避免首个区块单帧 38ms 冷启动尖峰）
    if (!disposed && protoWarmStep < 4 && loadedChunks.size === 0 && pendingChunks.size === 0 && !activeBuildJob) {
      if (protoWarmStep === 0) {
        resolveRoadsidePrototypes(materials);
      } else if (protoWarmStep === 1) {
        getStreetscapePrototypes(materials);
      } else if (protoWarmStep === 2) {
        if (typeof AnimeFurniture.getAnimeCityFurniturePrototypes === 'function') {
          AnimeFurniture.getAnimeCityFurniturePrototypes();
        }
      } else if (protoWarmStep === 3) {
        getLiuzhouStreetLifePrototypes(materials);
      }
      protoWarmStep++;
    } else if (!disposed && !activeBuildJob && pendingChunks.size === 0) {
      // 在 3×3 活跃窗口（480m×480m）内按距中心由近到远懒加载，严格按单帧 FRAME_BUILD_BUDGET_MS 时间片推进防掉帧
      let bestPending = null;
      let bestDistSq = Infinity;
      for (let dx = -LOAD_RADIUS_CHUNKS; dx <= LOAD_RADIUS_CHUNKS; dx++) {
        for (let dz = -LOAD_RADIUS_CHUNKS; dz <= LOAD_RADIUS_CHUNKS; dz++) {
          const key = makeChunkKey(cx + dx, cz + dz);
          if (loadedChunks.has(key) || pendingChunks.has(key)) continue;
          const reg = registry.get(key);
          if (!reg) continue;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPending = reg;
          }
        }
      }
      if (bestPending) {
        activeBuildJob =
          typeof bestPending.createBuilder === 'function'
            ? bestPending.createBuilder()
            : {
                key: bestPending.key,
                cx: bestPending.cx,
                cz: bestPending.cz,
                ctx: null,
                step() {
                  this.ctx = bestPending.builderFn();
                  return true;
                },
                abort() {
                  if (this.ctx) disposeChunkContext(this.ctx, libMatSet);
                },
              };
      }
    }

    // 同一时间只按时间片推进一个区块：分帧过滤与构建 → （异步预编译）→ 显示
    if (!disposed && activeBuildJob && pendingChunks.size === 0) {
      const doneBuild = activeBuildJob.step(FRAME_BUILD_BUDGET_MS);
      if (doneBuild) {
        const job = activeBuildJob;
        activeBuildJob = null;
        const ctx = job.ctx;
        ctx.applyChunkTimeOfDay(currentTod);
        const activate = () => {
          const stillPending = pendingChunks.delete(job.key);
          // dispose() 已取消并释放该异步待挂载区块
          if (disposed || !stillPending) {
            if (stillPending) disposeChunkContext(ctx, libMatSet);
            return;
          }
          // 准备期间玩家已经离开：直接释放
          if (Math.abs(job.cx - lastCx) > UNLOAD_RADIUS_CHUNKS || Math.abs(job.cz - lastCz) > UNLOAD_RADIUS_CHUNKS) {
            disposeChunkContext(ctx, libMatSet);
            return;
          }
          ctx.applyChunkTimeOfDay(currentTod);
          ctx._mainShadowsOn = null;
          ctx._microShadowsOn = null;
          ctx._muniShadowsOn = null;
          chunksGroup.add(ctx.group);
          loadedChunks.set(job.key, { key: job.key, cx: job.cx, cz: job.cz, ctx });
          stats.loadedCountTotal++;
          syncActiveStats();
          if (onChunkChange) {
            try {
              onChunkChange(stats);
            } catch (err) {
              console.warn('[StreetChunkStreamer] onChunkChange failed:', err);
            }
          }
        };
        if (prepareChunk) {
          pendingChunks.set(job.key, { cx: job.cx, cz: job.cz, ctx });
          Promise.resolve()
            .then(() => (disposed ? null : prepareChunk(ctx.group)))
            .catch((err) => console.warn('[StreetChunkStreamer] prepareChunk failed:', err))
            .then(activate);
        } else {
          pendingChunks.set(job.key, { cx: job.cx, cz: job.cz, ctx });
          activate();
          chunkTopologyChanged = false;
        }
      }
    }

    if (chunkTopologyChanged) {
      syncActiveStats();
      if (onChunkChange) {
        try {
          onChunkChange(stats);
        } catch {
          // ignore callback error
        }
      }
    }

    // 3) 高空俯瞰智能休眠小件微道具、市政与烟火气骨骼按距相机排序严控 Draw Calls、树冠微风动画与近景飘落花瓣
    //    桌面端 100% 保持原半径与阴影；移动端收紧可视半径（~240m 视距）并关闭 45m 外流式微道具阴影（100% 保留动态碰撞源）
    const cullMicro = camY > ALTITUDE_CULL_MICRO_Y;
    const cullMunicipal = !root.visible || currentPbrMix <= 0.02 || camY > 140.0;
    const camX = hasCam ? _camTmp.x : _focusTmp.x;
    const camZ = hasCam ? _camTmp.z : _focusTmp.z;
    const MAIN_VIS_DIST_SQ = isMobileTier ? 95.0 * 95.0 : 240.0 * 240.0;
    const MAIN_SHADOW_DIST_SQ = isMobileTier ? 45.0 * 45.0 : 130.0 * 130.0;
    const MICRO_VIS_DIST_SQ = isMobileTier ? 48.0 * 48.0 : 120.0 * 120.0;
    const MICRO_SHADOW_CENTER_DIST_SQ = 45.0 * 45.0;
    const MUNICIPAL_VIS_DIST_SQ = isMobileTier ? 75.0 * 75.0 : 175.0 * 175.0;
    const MAX_VISIBLE_MUNICIPAL_DC = isMobileTier ? 10 : 26;
    stats.altitudeCulled = cullMicro;

    if (root.visible) {
      if (typeof AnimeFurniture.updateAnimeFoliageWind === 'function') {
        AnimeFurniture.updateAnimeFoliageWind(internalElapsed);
      }
      if (Number.isFinite(nightGlow) && (!Number.isFinite(lastNightGlow) || Math.abs(nightGlow - lastNightGlow) > 0.002)) {
        lastNightGlow = nightGlow;
        if (typeof AnimeFurniture.setAnimeFurnitureTimeOfDay === 'function') {
          AnimeFurniture.setAnimeFurnitureTimeOfDay(nightGlow);
        }
        setLiuzhouStreetLifeNightGlow(nightGlow);
      }
    }

    _muniCandidates.length = 0;
    for (const entry of loadedChunks.values()) {
      const ctx = entry.ctx;
      const minX = entry.cx * CHUNK_SIZE;
      const maxX = minX + CHUNK_SIZE;
      const minZ = entry.cz * CHUNK_SIZE;
      const maxZ = minZ + CHUNK_SIZE;
      const nearX = camX < minX ? minX - camX : camX > maxX ? camX - maxX : 0;
      const nearZ = camZ < minZ ? minZ - camZ : camZ > maxZ ? camZ - maxZ : 0;
      const aabbDistSq = nearX * nearX + nearZ * nearZ;
      const midX = minX + CHUNK_SIZE * 0.5;
      const midZ = minZ + CHUNK_SIZE * 0.5;
      const centerDistSq = (midX - camX) * (midX - camX) + (midZ - camZ) * (midZ - camZ);

      // 仅控制渲染 visible / castShadow，绝不影响已注册至 MeshObstacleGrid 的动态碰撞源！
      const showMain = aabbDistSq <= MAIN_VIS_DIST_SQ;
      if (ctx.mainGroup.visible !== showMain) {
        ctx.mainGroup.visible = showMain;
      }
      const wantMainShadow = showMain && aabbDistSq <= MAIN_SHADOW_DIST_SQ;
      if (ctx.mainShadowCasters && ctx._mainShadowsOn !== wantMainShadow) {
        ctx._mainShadowsOn = wantMainShadow;
        const casters = ctx.mainShadowCasters;
        for (let s = 0; s < casters.length; s++) {
          casters[s].castShadow = wantMainShadow;
        }
      }

      const showMicro = !cullMicro && aabbDistSq <= MICRO_VIS_DIST_SQ;
      if (ctx.microGroup.visible !== showMicro) {
        ctx.microGroup.visible = showMicro;
      }
      const wantMicroShadow = !isMobileTier || (showMicro && centerDistSq <= MICRO_SHADOW_CENTER_DIST_SQ);
      if (ctx.microShadowCasters && ctx._microShadowsOn !== wantMicroShadow) {
        ctx._microShadowsOn = wantMicroShadow;
        const mCasters = ctx.microShadowCasters;
        for (let s = 0; s < mCasters.length; s++) {
          mCasters[s].castShadow = wantMicroShadow;
        }
        if (isMobileTier && wantMicroShadow && ctx.microSmallShadowCasters) {
          const small = ctx.microSmallShadowCasters;
          for (let s = 0; s < small.length; s++) small[s].castShadow = false;
        }
      }

      const mg = ctx.municipalGroup;
      if (mg) {
        if (cullMunicipal || mg.children.length === 0) {
          mg.visible = false;
        } else if (aabbDistSq <= MUNICIPAL_VIS_DIST_SQ) {
          _muniCandidates.push({ mg, aabbDistSq, centerDistSq });
        } else {
          mg.visible = false;
        }
        const wantMuniShadow = !isMobileTier || (!cullMunicipal && centerDistSq <= MICRO_SHADOW_CENTER_DIST_SQ);
        if (ctx.municipalShadowCasters && ctx._muniShadowsOn !== wantMuniShadow) {
          ctx._muniShadowsOn = wantMuniShadow;
          const muCasters = ctx.municipalShadowCasters;
          for (let s = 0; s < muCasters.length; s++) {
            muCasters[s].castShadow = wantMuniShadow;
          }
        }
      }

      if (root.visible && (showMain || showMicro)) {
        ctx.updateChunkAnim(safeDt, internalElapsed, currentTod, nightGlow);
      }
    }

    if (_muniCandidates.length > 0) {
      _muniCandidates.sort((a, b) => (a.aabbDistSq - b.aabbDistSq) || (a.centerDistSq - b.centerDistSq));
      let usedDc = 0;
      for (let i = 0; i < _muniCandidates.length; i++) {
        const { mg } = _muniCandidates[i];
        const children = mg.children;
        const remaining = MAX_VISIBLE_MUNICIPAL_DC - usedDc;
        if (remaining <= 0) {
          mg.visible = false;
          continue;
        }
        mg.visible = true;
        if (children.length <= remaining) {
          for (let c = 0; c < children.length; c++) children[c].visible = true;
          usedDc += children.length;
        } else {
          let kept = 0;
          for (let c = 0; c < children.length; c++) {
            const allow = kept < remaining;
            children[c].visible = allow;
            if (allow) kept++;
          }
          usedDc += kept;
        }
      }
    }

    const showPetals = root.visible && !root.userData.snowing && currentMode === 'toon' && camY <= ALTITUDE_CULL_PETALS_Y;
    petals.mesh.visible = showPetals;
    if (showPetals) {
      petals.update(safeDt, internalElapsed, _focusTmp.x, _focusTmp.y, _focusTmp.z);
    }
  }

  function dispose() {
    disposed = true;
    unsubscribeMode();
    if (activeBuildJob) {
      activeBuildJob.abort();
      activeBuildJob = null;
    }
    for (const pending of pendingChunks.values()) {
      disposeChunkContext(pending.ctx, libMatSet);
    }
    pendingChunks.clear();
    for (const entry of loadedChunks.values()) {
      chunksGroup.remove(entry.ctx.group);
      disposeChunkContext(entry.ctx, libMatSet);
    }
    loadedChunks.clear();
    syncActiveStats();
    petals.dispose();
  }

  // 当前已加载区块内的全部灯源（供 CityLightField 选取最近灯光）
  root.userData.getActiveLightSources = (out = []) => {
    out.length = 0;
    for (const entry of loadedChunks.values()) {
      const src = entry.ctx.lightSources;
      if (src) for (let i = 0; i < src.length; i++) out.push(src[i]);
    }
    return out;
  };
  root.userData.update = update;
  root.userData.setTimeOfDay = setTimeOfDay;
  root.userData.setPbrMix = setPbrMix;
  root.userData.setQualityTier = setQualityTier;
  root.userData.stats = stats;
  root.userData.registry = registry;
  root.userData.dispose = dispose;

  // 同时暴露顶层便捷方法，兼容 streetStreamer.setTimeOfDay / setPbrMix / setQualityTier / update 直接调用
  root.update = update;
  root.setTimeOfDay = setTimeOfDay;
  root.setPbrMix = setPbrMix;
  root.setQualityTier = setQualityTier;

  return root;
}
