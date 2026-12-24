import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  pushBatteredBrickBox,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  makeLocalFrame,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
} from '../dongmen-gate/DongmenKit.js';
import { pointInRing } from '../../MapBounds.js';

/**
 * 阶段 4.6「市委东门高挡墙挑台 × 滨江亲水长廊大台阶 × 市委东门台地庭院 × 江心洲生态绿洲」
 * 共享实测标高、道路净空校验器、精确岸线/路缘采样器与 100% 实心建筑原语工具库（ShiwuEastGateKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 严格对标 docs/references/arcgis-aerials/arcgis-13-shiwu-east-gate.jpg 实景正射影像与 geometry.json 实测边界：
 *   * 滨江东路（road#7，次干道宽 10m + 双侧人行道与路缘石半宽合计 7.12m）全线保留 ±7.45m 绝对净空；
 *   * 滨江西侧支路 road#602、市委东门入口支路 road#603、road#872 均严格保留安全净空；
 *   * 临江高位防洪观景漫步道（promenadeY = -0.82m）与悬挑半圆/扇形挑台（balconyY = -0.76m）
 *     整体包覆 Stage-1 通用白栏杆（顶标高 -0.90m）与压顶（-1.94m），零穿模、零闪面、水下墩基直插河床 -10.5m。
 */

export {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  pushBatteredBrickBox,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  makeLocalFrame,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
  pointInRing,
};

/** 市委东门片区默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 同步） */
export const SHIWU_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.20,
  roadDeckY: -2.024,
  sidewalkY: -1.844,
  stage1CopY: -1.94,
  promenadeY: -0.82,
  balconyY: -0.76,
  midQuayY: -2.22,
  lowerQuayY: -3.65,
  waterY: -5.00,
  riverBedY: -10.50,
  retainingBaseY: -1.84,
  retainingFootingY: -3.40,
  midTerraceY: 0.05,
  upperTerraceY: 1.70,
});

/** 滨江东路（road#7，width=10m）在市委东门段实测中心折线（北 -> 南） */
export const SHIWU_ROAD7_POLY = Object.freeze([
  Object.freeze([179.3, -1772.0]),
  Object.freeze([213.8, -1583.4]),
  Object.freeze([246.1, -1369.8]),
  Object.freeze([306.0, -1122.8]),
]);

/** 柳江半岛东岸（市委东门段）实测岸线折线（waters[0].rings[0][81..79]，北 -> 南） */
export const SHIWU_SHORE_POLY = Object.freeze([
  Object.freeze([189.5, -1922.3]),
  Object.freeze([209.1, -1645.1]),
  Object.freeze([342.0, -1045.5]),
]);

/** 江心洲实测 14 顶点内孔多边形（waters[0].rings[2]，x: 479.1..627.3, z: -1917.8..-1424.4） */
export const JIANGXINZHOU_RING = Object.freeze([
  Object.freeze([479.1, -1911.8]),
  Object.freeze([483.5, -1847.3]),
  Object.freeze([503.1, -1702.7]),
  Object.freeze([555.4, -1457.9]),
  Object.freeze([580.4, -1424.4]),
  Object.freeze([602.2, -1425.7]),
  Object.freeze([622.9, -1443.6]),
  Object.freeze([627.3, -1469.9]),
  Object.freeze([584.8, -1632.3]),
  Object.freeze([541.2, -1711.1]),
  Object.freeze([539.0, -1713.5]),
  Object.freeze([528.1, -1773.2]),
  Object.freeze([490.0, -1914.2]),
  Object.freeze([483.5, -1917.8]),
]);

/** 市委东门片区 4 条 Stage-1 保护道路中心折线与净空半宽（含车行道 + 路缘石 + 人行道） */
export const SHIWU_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'binjiang-east-road-7',
    name: '滨江东路主干段（road#7，width=10m + 双侧人行道）',
    roadIndex: 7,
    halfWidth: 7.45,
    points: SHIWU_ROAD7_POLY,
  }),
  Object.freeze({
    id: 'shiwu-west-service-602',
    name: '市委大院西侧支路（road#602，width=4.2m）',
    roadIndex: 602,
    halfWidth: 3.1,
    points: Object.freeze([
      Object.freeze([139.3, -1460.7]),
      Object.freeze([145.9, -1468.1]),
      Object.freeze([150.0, -1478.0]),
      Object.freeze([150.8, -1493.7]),
      Object.freeze([149.2, -1537.8]),
      Object.freeze([135.2, -1697.7]),
    ]),
  }),
  Object.freeze({
    id: 'shiwu-south-entry-603',
    name: '市委东门南侧接入支路（road#603，width=4.2m）',
    roadIndex: 603,
    halfWidth: 3.2,
    points: Object.freeze([
      Object.freeze([128.2, -1459.9]),
      Object.freeze([147.5, -1444.6]),
      Object.freeze([155.8, -1430.6]),
      Object.freeze([173.1, -1428.9]),
      Object.freeze([236.8, -1431.2]),
    ]),
  }),
  Object.freeze({
    id: 'shiwu-west-link-872',
    name: '西侧短连接路（road#872，width=4.2m）',
    roadIndex: 872,
    halfWidth: 3.0,
    points: Object.freeze([
      Object.freeze([140.1, -1451.2]),
      Object.freeze([139.3, -1460.7]),
    ]),
  }),
]);

/**
 * 沿单调递增 Z 的二维折线精确采样世界坐标 X、切线与东西法向。
 * - tangent (tx, tz) 指向南 (+Z 方向)；
 * - east normal (ex, ez) 指向东（朝柳江方向）；
 * - west normal (wx, wz) 指向西（朝市委台地方向）；
 * - yaw 与 Three.js `rotation.y` / `pushBox` 完全同步：局部 +Z 沿南向切线 (tx, tz)，局部 +X 沿东向法线 (ex, ez)。
 */
function samplePolylineByZ(poly, z) {
  let segIdx = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    if (z <= poly[i + 1][1] || i === poly.length - 2) {
      segIdx = i;
      break;
    }
  }
  const a = poly[segIdx];
  const b = poly[segIdx + 1];
  const dz = b[1] - a[1];
  const dx = b[0] - a[0];
  const t = Math.abs(dz) > 1e-6 ? (z - a[1]) / dz : 0;
  const x = a[0] + dx * t;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  // 在 +X 东、+Z 南坐标系中，南向切线 (tx, tz) 左侧（东侧）法线为 (tz, -tx)
  const ex = tz;
  const ez = -tx;
  const wx = -ex;
  const wz = -ez;
  // pushBox 局部 +Z -> (sin(yaw), cos(yaw)) = (tx, tz), 局部 +X -> (cos(yaw), -sin(yaw)) = (tz, -tx) = (ex, ez)
  const yaw = Math.atan2(tx, tz);
  return { x, z, tx, tz, ex, ez, wx, wz, yaw };
}

/** 查询给定 Z 处滨江东路（road#7）中心线 X、切线、东西法向与偏航角 */
export function sampleRoad7AtZ(z) {
  return samplePolylineByZ(SHIWU_ROAD7_POLY, z);
}

/** 查询给定 Z 处柳江东岸实测岸线 X、切线、东西法向与偏航角 */
export function sampleShoreAtZ(z) {
  return samplePolylineByZ(SHIWU_SHORE_POLY, z);
}

/** 逐点采样市委东门片区地形高程（自动兜底 -2.20m） */
export function sampleShiwuGroundY(x, z, mapCtx, fallback = SHIWU_DEFAULT_DATUMS.groundY) {
  return sampleCbdGroundY(x, z, mapCtx, fallback);
}

/**
 * 动态读取 mapCtx，生成全区 4 大模块 100% 同步的统一标高字典与便捷查询器。
 * @param {object} mapCtx createMapContext 返回值
 */
export function resolveShiwuDatums(mapCtx) {
  const sampleGround = (x, z) => sampleShiwuGroundY(x, z, mapCtx, SHIWU_DEFAULT_DATUMS.groundY);
  const groundY = sampleGround(224.0, -1518.0);
  const r4 = (v) => Math.round(v * 10000) / 10000;

  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : SHIWU_DEFAULT_DATUMS.waterY;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : SHIWU_DEFAULT_DATUMS.riverBedY;

  const roadDeckY = r4(groundY + 0.176);
  const sidewalkY = r4(groundY + 0.356);
  const stage1CopY = r4(groundY + 0.26);
  // 高位临江防洪观景漫步道顶面：高于 Stage-1 通用护栏石柱顶 (-0.90m) +0.08m，彻底包覆零穿模
  const promenadeY = r4(Math.max(groundY + 1.38, stage1CopY + 1.12));
  // 悬挑半圆/扇形观景挑台顶面：微抬 +0.06m 形成清晰边界层次
  const balconyY = r4(promenadeY + 0.06);
  const midQuayY = r4((promenadeY + (waterY + 1.35)) * 0.5);
  const lowerQuayY = r4(waterY + 1.35);

  const retainingBaseY = r4(sidewalkY);
  const retainingFootingY = r4(groundY - 1.20);
  const midTerraceY = r4(retainingBaseY + 1.89);
  const upperTerraceY = r4(retainingBaseY + 3.54);

  return {
    groundY,
    roadDeckY,
    sidewalkY,
    stage1CopY,
    promenadeY,
    balconyY,
    midQuayY,
    lowerQuayY,
    waterY,
    riverBedY,
    retainingBaseY,
    retainingFootingY,
    midTerraceY,
    upperTerraceY,
    roadHalfClear: 7.45,
    sampleGround,
    sampleRoad7AtZ,
    sampleShoreAtZ,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 校验二维点 (x, z) 是否侵入市委东门周边 4 条 Stage-1 保护道路净空。
 */
export function checkShiwuProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const margin = Number.isFinite(extraMargin) ? extraMargin : 0;
  const hasExclude =
    excludeIds instanceof Set
      ? excludeIds.size > 0
      : Array.isArray(excludeIds) && excludeIds.length > 0;

  for (let i = 0; i < SHIWU_PROTECTED_ROADS.length; i++) {
    const road = SHIWU_PROTECTED_ROADS[i];
    if (hasExclude) {
      const excluded =
        excludeIds instanceof Set ? excludeIds.has(road.id) : excludeIds.includes(road.id);
      if (excluded) continue;
    }
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + margin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

export function isInShiwuProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  return checkShiwuProtectedRoad(x, z, extraMargin, excludeIds) !== null;
}

/** 确定性伪随机哈希（零 Math.random，确保每次加载 100% 稳定可复现） */
export function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * 构建 100% 实心单面收分石砌高挡墙段（仅朝东立面收分，西背靠山体/台地垂直，顶部封闭）。
 * - 起点 p0 -> 终点 p1 沿南向切线 (tx, tz)，外露挡墙正面朝东 (ex, ez) 倾斜收分；
 * - 自动在墙顶附加挑檐压顶线，并按 `pilasterSpacing` 节奏添加突出条石扶壁垛与水平石缝腰线。
 */
export function pushBatteredRetainingRun(collectors, p0, p1, yFoot, yTop, thickness, opts = {}) {
  const { wall, trim, coping } = collectors;
  if (!wall || !p0 || !p1 || yTop <= yFoot + 0.05) return;

  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.1) return;

  const tx = dx / len;
  const tz = dz / len;
  // 东侧正面法线（若 opts.faceWest 则朝西）
  const sign = opts.faceWest ? -1 : 1;
  const fx = tz * sign;
  const fz = -tx * sign;
  const bx = -fx;
  const bz = -fz;

  const height = yTop - yFoot;
  const visibleBaseY = Number.isFinite(opts.visibleBaseY) ? opts.visibleBaseY : yFoot;
  const visibleH = Math.max(0.2, yTop - visibleBaseY);
  const batter = Number.isFinite(opts.batter) ? opts.batter : Math.min(0.45, visibleH * 0.10);
  const yaw = Math.atan2(tx, tz);

  // 主体 8 顶点实心收分棱柱（正面底沿在 frontOff=0，顶沿向内收分 batter；背面在 backOff = thickness）
  const aFB = [p0[0], yFoot, p0[1]];
  const bFB = [p1[0], yFoot, p1[1]];
  const aFT = [p0[0] + bx * batter, yTop, p0[1] + bz * batter];
  const bFT = [p1[0] + bx * batter, yTop, p1[1] + bz * batter];

  const aBB = [p0[0] + bx * thickness, yFoot, p0[1] + bz * thickness];
  const bBB = [p1[0] + bx * thickness, yFoot, p1[1] + bz * thickness];
  const aBT = [p0[0] + bx * thickness, yTop, p0[1] + bz * thickness];
  const bBT = [p1[0] + bx * thickness, yTop, p1[1] + bz * thickness];

  // 正面斜壁、背面直壁、顶面、底面、两端封闭面
  wall.pushQuad(aFB, bFB, bFT, aFT, [fx * height, batter, fz * height]);
  wall.pushQuad(bBB, aBB, aBT, bBT, [bx, 0, bz]);
  wall.pushQuad(aFT, bFT, bBT, aBT, [0, 1, 0]);
  wall.pushQuad(aFB, aBB, bBB, bFB, [0, -1, 0]);
  wall.pushQuad(aBB, aFB, aFT, aBT, [-tx, 0, -tz]);
  wall.pushQuad(bFB, bBB, bBT, bFT, [tx, 0, tz]);

  // 水平灰缝/条石压带（沿可见立面收分位置贴面微凸，杜绝 Z-fighting）
  const courseCol = trim || wall;
  const courseSpacing = opts.courseSpacing ?? 0.62;
  if (opts.addCourses !== false && visibleH >= 0.9) {
    const cH = 0.085;
    const cOut = 0.045;
    for (let y = visibleBaseY + courseSpacing; y + cH < yTop - 0.28; y += courseSpacing) {
      const t0 = Math.max(0, Math.min(1, (y - yFoot) / height));
      const t1 = Math.max(0, Math.min(1, (y + cH - yFoot) / height));
      const in0 = batter * t0 - cOut;
      const in1 = batter * t1 - cOut;
      const midX = (p0[0] + p1[0]) * 0.5 + bx * ((in0 + in1) * 0.5 + 0.08);
      const midZ = (p0[1] + p1[1]) * 0.5 + bz * ((in0 + in1) * 0.5 + 0.08);
      courseCol.pushBox(midX, y + cH * 0.5, midZ, 0.16, cH, len + 0.01, yaw);
    }
  }

  // 顶部挑出石质压顶盖板（Coping Cornice）
  if (opts.addCoping !== false) {
    const copCol = coping || trim || wall;
    const copH = opts.copingHeight ?? 0.22;
    const copOver = opts.copingOverhang ?? 0.18;
    const copW = Math.max(0.45, thickness - batter + copOver + 0.06);
    const frontFaceShift = batter - copOver;
    const midOff = frontFaceShift + copW * 0.5;
    const cx = (p0[0] + p1[0]) * 0.5 + bx * midOff;
    const cz = (p0[1] + p1[1]) * 0.5 + bz * midOff;
    copCol.pushBox(cx, yTop + copH * 0.5, cz, copW, copH, len + 0.04, yaw);
  }

  // 规律竖向扶壁石垛（Architectural Pilasters）
  if (opts.addPilasters !== false) {
    const pilCol = trim || wall;
    const spacing = opts.pilasterSpacing ?? 7.2;
    const pilW = opts.pilasterWidth ?? 0.62;
    const pilProj = opts.pilasterProj ?? 0.28;
    const count = Math.max(2, Math.round(len / spacing) + 1);
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      if (opts.skipStartPilaster && i === 0) continue;
      if (opts.skipEndPilaster && i === count - 1) continue;
      const px = p0[0] + dx * u;
      const pz = p0[1] + dz * u;
      const pDepth = batter + pilProj + 0.22;
      const pCenterOff = -pilProj + pDepth * 0.5;
      const pcx = px + bx * pCenterOff;
      const pcz = pz + bz * pCenterOff;
      // 扶壁垛本体（带底部加厚基脚与顶部柱头）
      pilCol.pushBox(pcx, (yFoot + yTop) * 0.5, pcz, pDepth, height, pilW, yaw);
      if (coping) {
        coping.pushBox(
          px + bx * (-pilProj - 0.06 + (pDepth + 0.12) * 0.5),
          yTop + (opts.copingHeight ?? 0.22) * 0.55,
          pz + bz * (-pilProj - 0.06 + (pDepth + 0.12) * 0.5),
          pDepth + 0.14,
          (opts.copingHeight ?? 0.22) + 0.06,
          pilW + 0.14,
          yaw
        );
      }
    }
  }
}

/**
 * 构建 100% 实心变截面弧腹悬挑牛腿托梁（Haunched Cantilever Corbel Rib），
 * 用于支撑临江半圆挑台、扇形观景平台与北段悬挑栈桥，使其在近景仰视下具备真实结构工程美感。
 * @param {object} collector
 * @param {[number, number]} rootXZ 岸墙根部二维点
 * @param {[number, number]} tipXZ 挑台外缘二维点
 * @param {number} topY 挑台底板下缘标高
 * @param {number} rootDropY 根部牛腿下伸深度（米，如 2.8m）
 * @param {number} tipDropY 挑端梁高（米，如 0.42m）
 * @param {number} ribWidth 托梁厚度（米，如 0.48m）
 * @param {number} [segs=6] 弧腹分段数
 */
export function pushCantileverCorbelRib(
  collector,
  rootXZ,
  tipXZ,
  topY,
  rootDropY,
  tipDropY,
  ribWidth = 0.48,
  segs = 6
) {
  if (!collector || !rootXZ || !tipXZ) return;
  const dx = tipXZ[0] - rootXZ[0];
  const dz = tipXZ[1] - rootXZ[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;

  const tx = dx / len;
  const tz = dz / len;
  const nx = -tz;
  const nz = tx;
  const hw = ribWidth * 0.5;

  const nSegs = Math.max(2, Math.floor(segs));
  const topPtsL = [];
  const topPtsR = [];
  const botPtsL = [];
  const botPtsR = [];

  for (let i = 0; i <= nSegs; i++) {
    const u = i / nSegs;
    // 抛物线/圆弧感收腹：根部深厚，向挑端优雅收薄
    const curve = Math.pow(1 - u, 1.65);
    const drop = tipDropY + (rootDropY - tipDropY) * curve;
    const x = rootXZ[0] + dx * u;
    const z = rootXZ[1] + dz * u;
    const yB = topY - drop;
    topPtsL.push([x - nx * hw, topY, z - nz * hw]);
    topPtsR.push([x + nx * hw, topY, z + nz * hw]);
    botPtsL.push([x - nx * hw, yB, z - nz * hw]);
    botPtsR.push([x + nx * hw, yB, z + nz * hw]);
  }

  for (let i = 0; i < nSegs; i++) {
    // 顶面、弧腹底面、左右两侧实心封板
    collector.pushQuad(topPtsL[i], topPtsR[i], topPtsR[i + 1], topPtsL[i + 1], [0, 1, 0]);
    collector.pushQuad(botPtsR[i], botPtsL[i], botPtsL[i + 1], botPtsR[i + 1], [0, -1, 0]);
    collector.pushQuad(botPtsL[i], topPtsL[i], topPtsL[i + 1], botPtsL[i + 1], [-nx, 0, -nz]);
    collector.pushQuad(topPtsR[i], botPtsR[i], botPtsR[i + 1], topPtsR[i + 1], [nx, 0, nz]);
  }
  // 根部端面与挑端端面封闭
  collector.pushQuad(topPtsL[0], botPtsL[0], botPtsR[0], topPtsR[0], [-tx, 0, -tz]);
  collector.pushQuad(topPtsR[nSegs], botPtsR[nSegs], botPtsL[nSegs], topPtsL[nSegs], [tx, 0, tz]);
}

/**
 * 构建 100% 实心观江休闲石木长椅（双侧花岗岩支脚 + 实木座板 + 靠背板）。
 */
export function pushStoneWoodBench(group, stoneCol, woodCol, cx, baseY, cz, yaw = 0, length = 2.4) {
  if (!stoneCol || !woodCol) return;
  const f = makeLocalFrame(cx, cz, yaw);
  addBench(group, cx, baseY + 0.488, cz, yaw, length, '滨江长椅');
  const legOff = length * 0.36;
  // 双侧实心石质凳腿
  f.box(stoneCol, -legOff, baseY + 0.22, 0, 0.18, 0.44, 0.52);
  f.box(stoneCol, legOff, baseY + 0.22, 0, 0.18, 0.44, 0.52);
  // 实木座条（3根微缝）
  for (const lz of [-0.16, 0.0, 0.16]) {
    f.box(woodCol, 0, baseY + 0.46, lz, length, 0.055, 0.13);
  }
  // 后倾靠背支柱与实木靠背条
  f.box(stoneCol, -legOff, baseY + 0.66, -0.24, 0.10, 0.42, 0.08);
  f.box(stoneCol, legOff, baseY + 0.66, -0.24, 0.10, 0.42, 0.08);
  f.box(woodCol, 0, baseY + 0.72, -0.25, length, 0.14, 0.05);
  f.box(woodCol, 0, baseY + 0.88, -0.26, length, 0.10, 0.05);
}

/**
 * 构建 100% 实心滨江复古球形景观灯柱（花岗岩基座 + 铸铁变径灯杆 + 暖白球形灯罩）。
 */
export function pushBoulevardGlobeLamp(stoneCol, metalCol, globeCol, cx, baseY, cz, height = 3.4) {
  if (!metalCol || !globeCol) return;
  if (stoneCol) {
    stoneCol.pushBox(cx, baseY + 0.16, cz, 0.34, 0.32, 0.34, 0);
  }
  metalCol.pushCylinder(cx, baseY + 0.30, cz, 0.095, 0.068, 0.65, 8);
  metalCol.pushCylinder(cx, baseY + 0.92, cz, 0.064, 0.046, height - 1.12, 8);
  metalCol.pushCylinder(cx, baseY + height - 0.22, cz, 0.14, 0.10, 0.09, 10);
  // 多面球形灯罩（双锥台逼近，全封闭无退化面）
  const gy = baseY + height - 0.13;
  globeCol.pushCylinder(cx, gy, cz, 0.10, 0.21, 0.11, 10);
  globeCol.pushCylinder(cx, gy + 0.11, cz, 0.21, 0.21, 0.12, 10);
  globeCol.pushCylinder(cx, gy + 0.23, cz, 0.21, 0.08, 0.10, 10);
  metalCol.pushCylinder(cx, gy + 0.33, cz, 0.09, 0.02, 0.07, 8);
}

/**
 * 构建 100% 实心石质花坛/树池（外侧条石围边 + 顶部收边压顶 + 内部绿篱土面）。
 */
export function pushStonePlanter(stoneCol, copingCol, turfCol, cx, baseY, cz, sx, sz, height = 0.56, yaw = 0) {
  if (!stoneCol) return;
  const f = makeLocalFrame(cx, cz, yaw);
  const wallT = 0.24;
  // 实心主基座（直插地面以下 -0.35m 防悬空）
  const embed = 0.35;
  const fullH = height + embed;
  f.box(stoneCol, 0, baseY + (height - embed) * 0.5, 0, sx, fullH, sz);
  // 四周挑出石质压顶
  if (copingCol) {
    const cH = 0.09;
    const cY = baseY + height + cH * 0.5;
    f.box(copingCol, 0, cY, sz * 0.5 - wallT * 0.5, sx + 0.10, cH, wallT + 0.06);
    f.box(copingCol, 0, cY, -sz * 0.5 + wallT * 0.5, sx + 0.10, cH, wallT + 0.06);
    f.box(copingCol, sx * 0.5 - wallT * 0.5, cY, 0, wallT + 0.06, cH, Math.max(0.1, sz - wallT * 2));
    f.box(copingCol, -sx * 0.5 + wallT * 0.5, cY, 0, wallT + 0.06, cH, Math.max(0.1, sz - wallT * 2));
  }
  // 内部微微隆起的绿篱覆土层
  if (turfCol) {
    const ix = Math.max(0.2, sx - wallT * 2.1);
    const iz = Math.max(0.2, sz - wallT * 2.1);
    f.box(turfCol, 0, baseY + height + 0.03, 0, ix, 0.08, iz);
  }
}

/**
 * 构建带多簇饱满球冠的实心亚热带乔木树冠原型（用于高效率 InstancedMesh）。
 * - 树冠原型以 (0, 0, 0) 为树冠底心，向上延伸 ~3.2m，横向直径 ~4.2m；
 * - 搭配树干 InstancedMesh（底部深插地面 -1.4m）确保坡地/台地零悬空。
 */
export function buildSubtropicalCanopyProto(seed = 1) {
  const col = createCollector();
  const pushCluster = (cx, cy, cz, rx, ry, rz) => {
    const stacks = 5;
    const slices = 8;
    const rings = [];
    for (let st = 1; st < stacks; st++) {
      const phi = (st / stacks) * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const ring = [];
      for (let sl = 0; sl < slices; sl++) {
        const theta = (sl / slices) * Math.PI * 2;
        const wobble = 0.88 + 0.24 * hash01(seed * 31 + st * 13 + sl * 7);
        ring.push([
          cx + Math.cos(theta) * sinP * rx * wobble,
          cy + cosP * ry * wobble,
          cz + Math.sin(theta) * sinP * rz * wobble,
        ]);
      }
      rings.push(ring);
    }
    const topPole = [cx, cy + ry * 0.96, cz];
    const botPole = [cx, cy - ry * 0.88, cz];
    for (let sl = 0; sl < slices; sl++) {
      const sn = (sl + 1) % slices;
      col.pushTri(topPole, rings[0][sn], rings[0][sl], [0, 1, 0]);
      const last = rings[rings.length - 1];
      col.pushTri(botPole, last[sl], last[sn], [0, -1, 0]);
    }
    for (let st = 0; st < rings.length - 1; st++) {
      const rA = rings[st];
      const rB = rings[st + 1];
      for (let sl = 0; sl < slices; sl++) {
        const sn = (sl + 1) % slices;
        const midX = (rA[sl][0] + rB[sn][0]) * 0.5 - cx;
        const midY = (rA[sl][1] + rB[sn][1]) * 0.5 - cy;
        const midZ = (rA[sl][2] + rB[sn][2]) * 0.5 - cz;
        col.pushQuad(rA[sl], rA[sn], rB[sn], rB[sl], [midX, midY, midZ]);
      }
    }
  };

  pushCluster(0.0, 1.55, 0.0, 1.65, 1.35, 1.65);
  pushCluster(1.05, 1.15, 0.45, 1.25, 1.05, 1.20);
  pushCluster(-0.98, 1.22, 0.58, 1.22, 1.02, 1.18);
  pushCluster(0.22, 1.18, -1.02, 1.26, 1.00, 1.22);
  pushCluster(-0.45, 2.05, -0.32, 1.15, 0.98, 1.15);
  return col.toGeometry();
}

/** 构建深插地面的实心乔木树干原型（底端 -1.2m，顶端 +2.8m，带根部微膨大） */
export function buildTreeTrunkProto() {
  const col = createCollector();
  col.pushCylinder(0, -1.2, 0, 0.34, 0.26, 1.35, 7);
  col.pushCylinder(0, 0.15, 0, 0.25, 0.16, 2.65, 7);
  return col.toGeometry();
}
