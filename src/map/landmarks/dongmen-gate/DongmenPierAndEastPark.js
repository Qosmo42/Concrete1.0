import { addBench, addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  DONGMEN_DEFAULT_DATUMS,
  resolveDongmenDatums,
  isInDongmenProtectedRoad,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  pushBatteredBrickBox,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  distToPolyline2D,
} from './DongmenKit.js';

/**
 * 阶段 4.4「柳州东门城楼 × 明代古城墙 × 东门古码头与东台滨江公园」
 * 东门古渡口石阶码头（DongmenAncientRiverPier）与文惠桥东侧「东台滨江公园」（DongtaiRiversidePark）
 *
 * - 严格对标 docs/references/arcgis-aerials/arcgis-07-dongmen-gate-wide.jpg 航拍布局与 geometry.json 实测边界；
 * - 100% 实心封闭 3D 几何体（顶面、底面、墙体、屋檐吊顶全封闭，基座深埋地坪/江底，零悬空、零单面透空）；
 * - 严守全部 DONGMEN_PROTECTED_ROADS + road#7 全线 + road#492 + road#544 + road#199 + 文惠桥净空（0 侵路 0 碰桥）。
 */

// ── 1. 实测地理边界与保护道路常量（与 geometry.json 100% 同步） ──────────────────

/** 柳江北岸东门古码头段实测岸线（water#0 ring#0 [57] -> [58]） */
const SHORE_P0 = Object.freeze([-41.2, 414.7]);
const SHORE_P1 = Object.freeze([93.8, 307.1]);

/** 文惠桥东侧「东台滨江公园」park#315 实测 14 顶点闭合边界 */
const PARK_315_RING = Object.freeze([
  Object.freeze([94.9, 112.4]),
  Object.freeze([95.9, 106.4]),
  Object.freeze([100.3, 100.4]),
  Object.freeze([136.2, 80.1]),
  Object.freeze([143.9, 81.3]),
  Object.freeze([149.3, 87.2]),
  Object.freeze([162.4, 94.4]),
  Object.freeze([179.8, 100.3]),
  Object.freeze([260.4, 114.6]),
  Object.freeze([261.4, 125.4]),
  Object.freeze([229.9, 168.4]),
  Object.freeze([124.3, 250.9]),
  Object.freeze([113.4, 205.5]),
  Object.freeze([113.4, 185.2]),
]);

/** 扩展保护道路折线（覆盖 park#315 东北段 road#7、北侧 road#544/road#199 与文惠桥双幅） */
const EXTRA_GUARD_ROADS = Object.freeze([
  Object.freeze({
    id: 'binjiang-east-full',
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([275.3, 108.2]),
      Object.freeze([264.0, 135.6]),
      Object.freeze([243.8, 157.8]),
      Object.freeze([188.5, 205.1]),
      Object.freeze([153.9, 232.7]),
      Object.freeze([133.1, 248.7]),
      Object.freeze([88.7, 278.9]),
      Object.freeze([49.2, 311.1]),
      Object.freeze([-12.9, 355.0]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-road-east-full',
    halfWidth: 4.5,
    points: Object.freeze([
      Object.freeze([105.7, 219.3]),
      Object.freeze([76.2, 85.4]),
      Object.freeze([65.6, 19.4]),
    ]),
  }),
  Object.freeze({
    id: 'dengtai-north-link-544',
    halfWidth: 3.2,
    points: Object.freeze([
      Object.freeze([132.5, 63.2]),
      Object.freeze([162.5, 81.7]),
      Object.freeze([189.5, 90.1]),
      Object.freeze([275.3, 108.2]),
    ]),
  }),
  Object.freeze({
    id: 'dengtai-road-199',
    halfWidth: 7.0,
    points: Object.freeze([
      Object.freeze([62.1, 87.1]),
      Object.freeze([91.5, 82.8]),
      Object.freeze([122.3, 69.4]),
      Object.freeze([132.5, 63.2]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-bridge-west-79',
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([90.8, 228.8]),
      Object.freeze([224.6, 800.0]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-bridge-east-491',
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([105.7, 219.3]),
      Object.freeze([239.6, 796.2]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-bridge-main-deck',
    halfWidth: 12.6,
    points: Object.freeze([
      Object.freeze([114.58, 294.07]),
      Object.freeze([218.65, 740.40]),
    ]),
  }),
]);

// ── 2. 通用数学、多边形与几何辅助函数 ──────────────────────────────────────────

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

function hash01(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function pointInPolygonXZ(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function minDistToPolygonEdgesXZ(x, z, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-8 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
    if (d < best) best = d;
  }
  return best;
}

function isInAnyExtraRoad(x, z, extraMargin = 0) {
  for (let i = 0; i < EXTRA_GUARD_ROADS.length; i++) {
    const r = EXTRA_GUARD_ROADS[i];
    if (distToPolyline2D(x, z, r.points) < r.halfWidth + extraMargin) {
      return true;
    }
  }
  return false;
}

/** 东台滨江公园 park#315 严格安全域校验（内缩边界 + 严守文惠路东幅/滨江东路/灯台路/文惠桥净空） */
function isSafeInPark315(x, z, edgeInset = 2.0, roadExtraMargin = 1.6) {
  if (!pointInPolygonXZ(x, z, PARK_315_RING)) return false;
  if (minDistToPolygonEdgesXZ(x, z, PARK_315_RING) < edgeInset) return false;
  if (isInDongmenProtectedRoad(x, z, roadExtraMargin)) return false;
  if (isInAnyExtraRoad(x, z, roadExtraMargin)) return false;
  // 额外严守文惠路东幅南段 X > 105.7 + 4.8 = 110.5（Z >= 195）
  if (z >= 195 && x <= 111.5) return false;
  return true;
}

function flushCol(group, col, matKey, materialLib, name, opts = {}) {
  if (!col || col.isEmpty()) return null;
  const geo = col.toGeometry();
  return addMeshWithEdges(group, geo, materialLib.get(matKey), materialLib, {
    name,
    ...opts,
  });
}

/** 沿任意 2D 折线推扫 100% 实心封闭石板步道条带（带自动斜接角，零缝隙零悬空） */
function pushSolidPathRibbon(collector, pts, halfWidth, yBot, yTop) {
  if (!collector || !Array.isArray(pts) || pts.length < 2 || halfWidth <= 0.05) return;
  const n = pts.length;
  const segDirs = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dz) || 1;
    segDirs.push([dx / len, dz / len]);
  }

  const leftPts = [];
  const rightPts = [];
  const normals = [];
  for (let i = 0; i < n; i++) {
    let nx;
    let nz;
    let scale = 1;
    if (i === 0) {
      nx = -segDirs[0][1];
      nz = segDirs[0][0];
    } else if (i === n - 1) {
      nx = -segDirs[n - 2][1];
      nz = segDirs[n - 2][0];
    } else {
      const n0x = -segDirs[i - 1][1];
      const n0z = segDirs[i - 1][0];
      const n1x = -segDirs[i][1];
      const n1z = segDirs[i][0];
      nx = n0x + n1x;
      nz = n0z + n1z;
      const ml = Math.hypot(nx, nz) || 1;
      nx /= ml;
      nz /= ml;
      const dot = Math.max(0.55, nx * n1x + nz * n1z);
      scale = Math.min(1.45, 1 / dot);
    }
    const off = halfWidth * scale;
    leftPts.push([pts[i][0] + nx * off, pts[i][1] + nz * off]);
    rightPts.push([pts[i][0] - nx * off, pts[i][1] - nz * off]);
    normals.push([nx, nz]);
  }

  for (let i = 0; i < n - 1; i++) {
    const lt0 = [leftPts[i][0], yTop, leftPts[i][1]];
    const rt0 = [rightPts[i][0], yTop, rightPts[i][1]];
    const lt1 = [leftPts[i + 1][0], yTop, leftPts[i + 1][1]];
    const rt1 = [rightPts[i + 1][0], yTop, rightPts[i + 1][1]];

    const lb0 = [leftPts[i][0], yBot, leftPts[i][1]];
    const rb0 = [rightPts[i][0], yBot, rightPts[i][1]];
    const lb1 = [leftPts[i + 1][0], yBot, leftPts[i + 1][1]];
    const rb1 = [rightPts[i + 1][0], yBot, rightPts[i + 1][1]];

    const nL = [normals[i][0] + normals[i + 1][0], 0, normals[i][1] + normals[i + 1][1]];
    const nR = [-nL[0], 0, -nL[2]];

    collector.pushQuad(lt0, lt1, rt1, rt0, [0, 1, 0]);
    collector.pushQuad(lb0, rb0, rb1, lb1, [0, -1, 0]);
    collector.pushQuad(lb0, lb1, lt1, lt0, nL);
    collector.pushQuad(rb0, rt0, rt1, rb1, nR);
  }

  // 起止端面封闭
  const tStart = [-segDirs[0][0], 0, -segDirs[0][1]];
  const tEnd = [segDirs[n - 2][0], 0, segDirs[n - 2][1]];
  collector.pushQuad(
    [leftPts[0][0], yBot, leftPts[0][1]],
    [leftPts[0][0], yTop, leftPts[0][1]],
    [rightPts[0][0], yTop, rightPts[0][1]],
    [rightPts[0][0], yBot, rightPts[0][1]],
    tStart
  );
  collector.pushQuad(
    [rightPts[n - 1][0], yBot, rightPts[n - 1][1]],
    [rightPts[n - 1][0], yTop, rightPts[n - 1][1]],
    [leftPts[n - 1][0], yTop, leftPts[n - 1][1]],
    [leftPts[n - 1][0], yBot, leftPts[n - 1][1]],
    tEnd
  );
}

/** 压入一盏中式檐下悬吊红宫灯（纯 3D 实心：吊杆 + 顶盖 + 八棱灯笼身 + 底托 + 金穗） */
function pushHangingLantern(lanternCol, goldCol, darkCol, x, topY, z, scale = 1.0) {
  const s = scale;
  darkCol.pushCylinder(x, topY - 0.14 * s, z, 0.018 * s, 0.018 * s, 0.16 * s, 6);
  goldCol.pushCylinder(x, topY - 0.20 * s, z, 0.14 * s, 0.07 * s, 0.07 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.56 * s, z, 0.15 * s, 0.21 * s, 0.18 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.38 * s, z, 0.21 * s, 0.15 * s, 0.18 * s, 8);
  goldCol.pushCylinder(x, topY - 0.62 * s, z, 0.08 * s, 0.14 * s, 0.06 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.78 * s, z, 0.025 * s, 0.045 * s, 0.16 * s, 6);
}

/** 压入一座古典青石临江石灯（须弥方基 + 莲纹石柱 + 镂空石灯笼盒 + 飞檐六角/四角石伞顶） */
function pushAntiqueStoneLantern(stoneLightCol, stoneWarmCol, lanternCol, goldCol, x, baseY, z, yaw = 0) {
  // 1) 三层稳固青石基座（微埋 -0.08m 绝不悬空）
  stoneWarmCol.pushBox(x, baseY + 0.08, z, 0.64, 0.32, 0.64, yaw);
  stoneLightCol.pushBox(x, baseY + 0.32, z, 0.48, 0.18, 0.48, yaw);
  stoneWarmCol.pushCylinder(x, baseY + 0.40, z, 0.22, 0.15, 0.16, 8);
  // 2) 石灯柱身 + 柱头仰莲托盘
  stoneLightCol.pushCylinder(x, baseY + 0.54, z, 0.135, 0.115, 1.56, 8);
  stoneWarmCol.pushCylinder(x, baseY + 2.08, z, 0.14, 0.28, 0.14, 8);
  stoneLightCol.pushBox(x, baseY + 2.26, z, 0.56, 0.12, 0.56, yaw);
  // 3) 暖红灯芯体 + 四角细石框柱
  lanternCol.pushBox(x, baseY + 2.54, z, 0.30, 0.42, 0.30, yaw);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  for (const [ox, oz] of [
    [-0.20, -0.20],
    [0.20, -0.20],
    [0.20, 0.20],
    [-0.20, 0.20],
  ]) {
    const px = x + ox * cosY + oz * sinY;
    const pz = z - ox * sinY + oz * cosY;
    stoneLightCol.pushBox(px, baseY + 2.54, pz, 0.075, 0.46, 0.075, yaw);
  }
  // 4) 实心四角翘檐石伞顶 + 宝珠刹
  pushSolidUpturnedRoof(stoneWarmCol, x, z, 0.88, 0.88, baseY + 2.75, 0, 0, 0.40, yaw, {
    sides: 4,
    cornerLift: 0.12,
    cornerFlare: 0.08,
    thickness: 0.09,
    curveSteps: 2,
    edgeSubdiv: 2,
  });
  goldCol.pushCylinder(x, baseY + 3.22, z, 0.09, 0.02, 0.20, 8);
}

/** 沿斜坡阶梯两侧压入倾斜青石栏杆（100% 实心斜扶手 + 阶梯式望柱） */
function pushSlopedStoneBalustrade(stoneLightCol, ridgeWhiteCol, pStart3, pEnd3, opts = {}) {
  const height = opts.height ?? 0.92;
  const postSpacing = opts.postSpacing ?? 2.6;
  const dx = pEnd3[0] - pStart3[0];
  const dy = pEnd3[1] - pStart3[1];
  const dz = pEnd3[2] - pStart3[2];
  const hLen = Math.hypot(dx, dz);
  if (hLen < 0.2) return;
  const yaw = Math.atan2(-dz, dx);
  const count = Math.max(2, Math.round(hLen / postSpacing) + 1);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const px = pStart3[0] + dx * t;
    const py = pStart3[1] + dy * t;
    const pz = pStart3[2] + dz * t;
    // 望柱微下插 -0.18m 咬合阶梯侧挡墙
    stoneLightCol.pushBox(px, py + (height - 0.14) * 0.5, pz, 0.24, height + 0.26, 0.24, yaw);
    stoneLightCol.pushBox(px, py + height + 0.06, pz, 0.30, 0.07, 0.30, yaw);
    ridgeWhiteCol.pushCylinder(px, py + height + 0.095, pz, 0.08, 0.10, 0.08, 8);
    ridgeWhiteCol.pushCylinder(px, py + height + 0.175, pz, 0.09, 0.02, 0.09, 8);
  }

  // 上斜寻杖扶手 + 中横栏石梁
  stoneLightCol.pushStrut(
    [pStart3[0], pStart3[1] + height - 0.06, pStart3[2]],
    [pEnd3[0], pEnd3[1] + height - 0.06, pEnd3[2]],
    0.18,
    0.13
  );
  stoneLightCol.pushStrut(
    [pStart3[0], pStart3[1] + height * 0.48, pStart3[2]],
    [pEnd3[0], pEnd3[1] + height * 0.48, pEnd3[2]],
    0.12,
    0.34
  );
}

/** 压入一跨传统廊架「美人靠」实木长凳（坐板 + 鹅颈斜靠背 + 竖棂 + 腿柱） */
function pushMeirenkaoBench(group, woodCol, redCol, p0, p1, baseY, backDirX, backDirZ) {
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.6) return;
  const yaw = Math.atan2(-dz, dx);
  const mx = (p0[0] + p1[0]) * 0.5;
  const mz = (p0[1] + p1[1]) * 0.5;
  addBench(group, mx, baseY + 0.5, mz, Math.atan2(-backDirX, -backDirZ), len - 0.22, '美人靠', { front: true });

  // 实木宽坐板（高 0.46m，深 0.50m）
  woodCol.pushBox(mx, baseY + 0.46, mz, len, 0.08, 0.50, yaw);
  // 坐板下腿柱与下横枨
  const legs = Math.max(2, Math.round(len / 1.45) + 1);
  for (let i = 0; i < legs; i++) {
    const t = i / (legs - 1);
    const lx = p0[0] + dx * (0.08 + 0.84 * t);
    const lz = p0[1] + dz * (0.08 + 0.84 * t);
    redCol.pushBox(lx, baseY + 0.23, lz, 0.10, 0.46, 0.42, yaw);
  }
  redCol.pushBox(mx, baseY + 0.18, mz, len - 0.12, 0.07, 0.08, yaw);

  // 外倾鹅颈靠背横木 + 竖向靠背格棂
  const bx = mx + backDirX * 0.30;
  const bz = mz + backDirZ * 0.30;
  redCol.pushBox(bx, baseY + 0.92, bz, len, 0.09, 0.09, yaw);
  woodCol.pushBox(mx + backDirX * 0.25, baseY + 0.70, mz + backDirZ * 0.25, len - 0.08, 0.07, 0.06, yaw);

  const slats = Math.max(3, Math.floor(len / 0.34));
  for (let i = 0; i <= slats; i++) {
    const t = i / slats;
    const sx = p0[0] + dx * (0.05 + 0.90 * t);
    const sz = p0[1] + dz * (0.05 + 0.90 * t);
    redCol.pushStrut(
      [sx + backDirX * 0.21, baseY + 0.46, sz + backDirZ * 0.21],
      [sx + backDirX * 0.31, baseY + 0.92, sz + backDirZ * 0.31],
      0.048,
      0.048
    );
  }
}

/** 压入一艘停泊于 waterY = -5.00m 的精致纯 3D 柳江传统老木渡船（实心翘头船壳 + 竹篾乌篷 + 船桨 + 缆绳） */
function pushLiujiangWoodenFerry(cols, cx, cz, yaw, waterY, bollardPos3 = null) {
  const { timberDarkCol, woodCol, tileDarkCol, timberRedCol, lanternCol, goldCol } = cols;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const pt = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    waterY + ly,
    cz - lx * sinY + lz * cosY,
  ];
  const dir = (lx, ly, lz) => [lx * cosY + lz * sinY, ly, -lx * sinY + lz * cosY];

  // 7 站实心翘头老木船壳（总长 8.2m，宽 2.08m，吃水 -0.34m，船艏/艉优雅上翘至 +0.84m）
  const stations = [
    { z: -4.10, wBot: 0.16, wTop: 0.32, yBot: 0.20, yTop: 0.78 },
    { z: -3.10, wBot: 0.50, wTop: 0.78, yBot: -0.24, yTop: 0.50 },
    { z: -1.70, wBot: 0.74, wTop: 1.02, yBot: -0.34, yTop: 0.42 },
    { z: 0.00, wBot: 0.78, wTop: 1.04, yBot: -0.36, yTop: 0.40 },
    { z: 1.70, wBot: 0.74, wTop: 1.02, yBot: -0.34, yTop: 0.42 },
    { z: 3.10, wBot: 0.48, wTop: 0.76, yBot: -0.24, yTop: 0.52 },
    { z: 4.10, wBot: 0.14, wTop: 0.28, yBot: 0.24, yTop: 0.84 },
  ];

  const hullT = 0.09;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];

    const aLB = pt(-a.wBot, a.yBot, a.z);
    const aRB = pt(a.wBot, a.yBot, a.z);
    const aLT = pt(-a.wTop, a.yTop, a.z);
    const aRT = pt(a.wTop, a.yTop, a.z);
    const bLB = pt(-b.wBot, b.yBot, b.z);
    const bRB = pt(b.wBot, b.yBot, b.z);
    const bLT = pt(-b.wTop, b.yTop, b.z);
    const bRT = pt(b.wTop, b.yTop, b.z);

    // 外船底与左右外舷板
    timberDarkCol.pushQuad(aLB, bLB, bRB, aRB, [0, -1, 0]);
    timberDarkCol.pushQuad(aLB, aLT, bLT, bLB, dir(-1, -0.2, 0));
    timberDarkCol.pushQuad(aRB, bRB, bRT, aRT, dir(1, -0.2, 0));

    // 加厚舷墙顶压条 + 内壁 + 实木船舱底板（100% 双面实心）
    const aLTIn = pt(-(a.wTop - hullT), a.yTop, a.z);
    const aRTIn = pt(a.wTop - hullT, a.yTop, a.z);
    const bLTIn = pt(-(b.wTop - hullT), b.yTop, b.z);
    const bRTIn = pt(b.wTop - hullT, b.yTop, b.z);

    const yDeckA = Math.max(a.yBot + 0.18, 0.08);
    const yDeckB = Math.max(b.yBot + 0.18, 0.08);
    const aLDeck = pt(-(a.wBot * 0.88), yDeckA, a.z);
    const aRDeck = pt(a.wBot * 0.88, yDeckA, a.z);
    const bLDeck = pt(-(b.wBot * 0.88), yDeckB, b.z);
    const bRDeck = pt(b.wBot * 0.88, yDeckB, b.z);

    timberDarkCol.pushQuad(aLT, aLTIn, bLTIn, bLT, [0, 1, 0]);
    timberDarkCol.pushQuad(aRTIn, aRT, bRT, bRTIn, [0, 1, 0]);
    woodCol.pushQuad(aLTIn, aLDeck, bLDeck, bLTIn, dir(1, 0.15, 0));
    woodCol.pushQuad(aRDeck, aRTIn, bRTIn, bRDeck, dir(-1, 0.15, 0));
    woodCol.pushQuad(aLDeck, aRDeck, bRDeck, bLDeck, [0, 1, 0]);
  }

  // 船艉与船艏实心封端板
  const sStern = stations[0];
  timberDarkCol.pushQuad(
    pt(-sStern.wBot, sStern.yBot, sStern.z),
    pt(sStern.wBot, sStern.yBot, sStern.z),
    pt(sStern.wTop, sStern.yTop, sStern.z),
    pt(-sStern.wTop, sStern.yTop, sStern.z),
    dir(0, 0, -1)
  );
  const sBow = stations[stations.length - 1];
  timberDarkCol.pushQuad(
    pt(sBow.wBot, sBow.yBot, sBow.z),
    pt(-sBow.wBot, sBow.yBot, sBow.z),
    pt(-sBow.wTop, sBow.yTop, sBow.z),
    pt(sBow.wTop, sBow.yTop, sBow.z),
    dir(0, 0, 1)
  );

  // 舱内三道实木坐板与防滑肋条
  for (const bz of [-2.45, 0.0, 2.50]) {
    const bw = bz === 0 ? 1.72 : 1.28;
    const pSeat = pt(0, 0.28, bz);
    woodCol.pushBox(pSeat[0], pSeat[1], pSeat[2], bw, 0.08, 0.42, yaw);
  }

  // 三节叠瓦式拱形竹篾乌篷（厚度 0.08m，内外双面封闭！）
  const canopySections = [
    { z0: -1.78, z1: -0.52, r: 0.99, archH: 1.02 },
    { z0: -0.60, z1: 0.62, r: 1.05, archH: 1.08 },
    { z0: 0.54, z1: 1.74, r: 0.98, archH: 1.00 },
  ];
  const archSegs = 10;
  const canopyT = 0.08;
  const springY = 0.40;

  for (const sec of canopySections) {
    const out0 = [];
    const out1 = [];
    const in0 = [];
    const in1 = [];
    for (let k = 0; k <= archSegs; k++) {
      const ang = (k / archSegs) * Math.PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      out0.push(pt(ca * sec.r, springY + sa * sec.archH, sec.z0));
      out1.push(pt(ca * sec.r, springY + sa * sec.archH, sec.z1));
      in0.push(pt(ca * (sec.r - canopyT), springY + sa * (sec.archH - canopyT), sec.z0));
      in1.push(pt(ca * (sec.r - canopyT), springY + sa * (sec.archH - canopyT), sec.z1));
    }
    for (let k = 0; k < archSegs; k++) {
      const angM = ((k + 0.5) / archSegs) * Math.PI;
      const nOut = dir(Math.cos(angM), Math.sin(angM), 0);
      const nIn = dir(-Math.cos(angM), -Math.sin(angM), 0);
      tileDarkCol.pushQuad(out0[k], out1[k], out1[k + 1], out0[k + 1], nOut);
      woodCol.pushQuad(in0[k], in0[k + 1], in1[k + 1], in1[k], nIn);
      timberRedCol.pushQuad(in0[k], out0[k], out0[k + 1], in0[k + 1], dir(0, 0, -1));
      timberRedCol.pushQuad(out1[k], in1[k], in1[k + 1], out1[k + 1], dir(0, 0, 1));
    }
  }

  // 船艏挂灯挑杆 + 小红船灯 + 斜置双木桨
  const mastBase = pt(0, 0.50, 3.20);
  const mastTop = pt(0, 1.88, 3.55);
  timberRedCol.pushTube(mastBase, mastTop, 0.036, 6, { r1: 0.025 });
  pushHangingLantern(lanternCol, goldCol, timberDarkCol, mastTop[0], mastTop[1] - 0.02, mastTop[2], 0.56);

  // 斜卧船舷的实木长桨与撑篙竹竿
  woodCol.pushTube(pt(-0.72, 0.48, -2.55), pt(-0.62, 0.44, 1.35), 0.032, 6);
  woodCol.pushBox(...pt(-0.75, 0.48, -2.88), 0.16, 0.03, 0.72, yaw);
  woodCol.pushTube(pt(0.76, 0.48, -2.10), pt(0.72, 0.46, 2.90), 0.026, 6);

  // 系船缆绳（从船艏木系缆柱悬垂连至码头石系缆桩）
  const bowBit = pt(0, 0.66, 3.72);
  timberDarkCol.pushCylinder(bowBit[0], bowBit[1] - 0.22, bowBit[2], 0.06, 0.055, 0.28, 6);
  if (bollardPos3) {
    const midRope = [
      (bowBit[0] + bollardPos3[0]) * 0.5,
      Math.min(bowBit[1], bollardPos3[1]) - 0.28,
      (bowBit[2] + bollardPos3[2]) * 0.5,
    ];
    woodCol.pushPolylineTube([bowBit, midRope, bollardPos3], 0.026, 6);
  }
}

// ── 3. 子组 1：东门古渡口石阶码头（DongmenAncientRiverPier） ────────────────────

function buildDongmenAncientRiverPier(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongmenAncientRiverPier';

  const { quayY, waterY } = datums;
  // 岸线方向向量（SW -> NE）：SHORE_P0 (-41.2, 414.7) -> SHORE_P1 (93.8, 307.1)
  const sdx = SHORE_P1[0] - SHORE_P0[0];
  const sdz = SHORE_P1[1] - SHORE_P0[1];
  const sLen = Math.hypot(sdx, sdz);
  const tx = sdx / sLen; // +0.7820 (NE)
  const tz = sdz / sLen; // -0.6233 (NE)
  const shoreYaw = Math.atan2(-tz, tx); // +0.6729 rad -> 局部 +X 沿东北岸线，局部 +Z 垂直指向东南柳江！

  // 将 road#1491 临江终点 (63.3, 331.2) 精准投影至实测岸线（约 63.4, 331.3）
  const along1491 = (63.3 - SHORE_P0[0]) * tx + (331.2 - SHORE_P0[1]) * tz;
  const ox = SHORE_P0[0] + tx * along1491;
  const oz = SHORE_P0[1] + tz * along1491;
  const f = makeLocalFrame(ox, oz, shoreYaw);

  const brickCol = createCollector();
  const brickDarkCol = createCollector();
  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const tileDarkCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();
  const foliageDarkCol = createCollector();
  const foliageMidCol = createCollector();

  const pierBaseY = -6.20; // 深插江底 -6.2m，彻底杜绝任何悬空！
  const stairSubmergeY = -5.60; // 亲水石阶水下深延至 -5.6m 防漂浮
  const deckTopY = quayY; // -1.94m
  const pavingTopY = quayY + 0.024; // 微抬 2.4cm 铺装毯，与 Stage-1 压顶零 Z-fighting

  // ── A. 100% 实心重力式青石临江观景挑台（宽 25.0m，自岸线向柳江外挑 6.6m，深插 -6.20m） ──
  const bastionW = 25.0;
  const bastionHalfW = bastionW * 0.5; // 12.5m
  const bastionZ0 = -0.30; // 与岸线稳固咬合
  const bastionZ1 = 6.60;
  const bastionD = bastionZ1 - bastionZ0;
  const bastionMidZ = (bastionZ0 + bastionZ1) * 0.5;
  const bastionH = deckTopY - 0.24 - pierBaseY;

  // 1) 重力式收分明代青石挑台基座（pushBatteredBrickBox 含四面收分 + 水平砖缝浮雕 + 底部条石护脚）
  const [bCx, bCz] = f.xz(0, bastionMidZ);
  pushBatteredBrickBox(brickCol, bCx, pierBaseY, bCz, bastionW + 0.55, bastionD + 0.45, bastionH, shoreYaw, {
    batterX: 0.35,
    batterZ: 0.35,
    courseCollector: brickDarkCol,
    courseSpacing: 1.05,
    courseHeight: 0.10,
    courseOutset: 0.045,
    addBasePlinth: true,
    plinthCollector: brickDarkCol,
    plinthHeight: 0.65,
    plinthOutset: 0.16,
  });

  // 2) 临江侧两翼实心石墩凸垛 + 水位石腰带（强化明清古渡重力码头质感）
  for (const side of [-1, 1]) {
    f.box(brickDarkCol, side * 10.6, waterY + 0.45, bastionZ1 - 0.15, 3.6, 0.30, 0.72);
    f.box(stoneWarmCol, side * 10.6, pierBaseY + bastionH * 0.5, bastionZ1 + 0.20, 3.2, bastionH, 0.55);
    // 尖首分水石墩（防洪迎水造型）
    const prowRing = [
      f.xz(side * 10.6 - 1.35, bastionZ1 + 0.45),
      f.xz(side * 10.6, bastionZ1 + 1.05),
      f.xz(side * 10.6 + 1.35, bastionZ1 + 0.45),
    ];
    stoneLightCol.pushExtrudedPolygon(prowRing, pierBaseY, deckTopY - 0.75);
  }

  // 3) 挑台厚实花岗岩压顶石板（顶面 quayY = -1.94m）+ 防 Z-fighting 浅暖拼花台面
  f.box(stoneLightCol, 0, deckTopY - 0.12, bastionMidZ, bastionW + 0.28, 0.24, bastionD + 0.28);
  f.box(stoneWarmCol, 0, pavingTopY - 0.015, bastionMidZ, bastionW - 1.8, 0.03, bastionD - 1.2);
  // 中心纵轴浅白花岗岩引道条石（引导游客从 road#1491 直达亲水大石阶）
  f.box(stoneLightCol, 0, pavingTopY - 0.006, 0.4, 5.4, 0.026, 12.6);

  // 4) 陆侧宽阔石砌迎宾前坪（lz ∈ [-9.6, -1.68]，距 road#7 边缘 >= 8.5m，严格 >= 6.0m！）
  const foreZ0 = -9.60;
  const foreZ1 = -1.68;
  const foreD = foreZ1 - foreZ0;
  const foreMidZ = (foreZ0 + foreZ1) * 0.5;
  const foreBaseY = -2.65;
  f.box(stoneLightCol, 0, (foreBaseY + deckTopY) * 0.5, foreMidZ, 20.4, deckTopY - foreBaseY, foreD);
  f.box(stoneWarmCol, 0, pavingTopY - 0.014, foreMidZ, 18.6, 0.028, foreD - 0.8);
  // 跨过岸线压顶带 (-1.68..-0.30) 的微抬石板衔接毯（覆盖 Stage-1 压顶零闪面）
  f.box(stoneLightCol, 0, pavingTopY - 0.016, -0.99, 20.6, 0.032, 1.52);

  // 陆侧前坪双侧低矮青石花池（自然收束空间，并承托 2 株临江绿荫树）
  for (const side of [-1, 1]) {
    f.box(brickCol, side * 9.0, (foreBaseY + deckTopY + 0.36) * 0.5, -6.4, 3.6, deckTopY + 0.36 - foreBaseY, 3.8);
    f.box(stoneLightCol, side * 9.0, deckTopY + 0.40, -6.4, 3.85, 0.12, 4.05);
    // 临江迎宾阔叶乔木（枝下起冠 2.85m，严格退让 road#7 >= 13.5m！）
    const [txp, tzp] = f.xz(side * 9.0, -6.4);
    if (!isInDongmenProtectedRoad(txp, tzp, 7.0) && !isInAnyExtraRoad(txp, tzp, 7.0)) {
      const ty0 = deckTopY + 0.30;
      timberDarkCol.pushCylinder(txp, ty0 - 0.20, tzp, 0.28, 0.20, 3.05, 8);
      for (let b = 0; b < 4; b++) {
        const ang = (b / 4) * Math.PI * 2 + side * 0.4;
        timberDarkCol.pushTube(
          [txp, ty0 + 2.68, tzp],
          [txp + Math.cos(ang) * 1.15, ty0 + 3.85, tzp + Math.sin(ang) * 1.15],
          0.11,
          6,
          { r1: 0.06 }
        );
      }
      const crownCol = side < 0 ? foliageDarkCol : foliageMidCol;
      crownCol.pushCylinder(txp, ty0 + 3.35, tzp, 2.65, 3.10, 1.25, 10);
      crownCol.pushCylinder(txp, ty0 + 4.55, tzp, 2.95, 1.85, 1.35, 10);
      crownCol.pushCylinder(txp, ty0 + 5.85, tzp, 1.75, 0.55, 0.95, 8);
      for (let c = 0; c < 5; c++) {
        const ang = (c / 5) * Math.PI * 2 + 0.2;
        crownCol.pushCylinder(
          txp + Math.cos(ang) * 1.75,
          ty0 + 2.85 + (c % 2) * 0.25,
          tzp + Math.sin(ang) * 1.75,
          1.25,
          1.42,
          1.70,
          8
        );
      }
    }
  }

  // ── B. 宽阔亲水花岗岩大石阶（从 quayY = -1.94m 逐级下探至 waterY = -5.00m 并深延至 -5.60m！） ──
  const stairW = 11.4; // 宽阔宏大的古渡石阶
  const stairHalfW = stairW * 0.5; // 5.7m

  // 第一段上阶：lz ∈ [6.60, 10.60]，从 quayY (-1.94m) 降至中段休歇平台 midLandY (-3.44m)，10 级
  const midLandY = -3.44;
  const upperEndZ = 10.60;
  buildStairFlight(stoneLightCol, {
    start: f.xz(0, bastionZ1),
    end: f.xz(0, upperEndZ),
    y0: deckTopY,
    y1: midLandY,
    width: stairW,
    stepCount: 10,
    solidBase: true,
    baseY: pierBaseY,
    cheekWidth: 0.62,
    cheekHeight: 0.26,
  });

  // 中段青石观水歇脚平台：lz ∈ [10.60, 12.30]，实心深插 -6.20m
  const midEndZ = 12.30;
  const midLandH = midLandY - pierBaseY;
  f.box(stoneWarmCol, 0, pierBaseY + midLandH * 0.5, (upperEndZ + midEndZ) * 0.5, stairW + 1.24, midLandH, midEndZ - upperEndZ);
  f.box(stoneLightCol, 0, midLandY - 0.08, midEndZ - 0.16, stairW + 1.32, 0.18, 0.34);

  // 第二段亲水下阶：lz ∈ [12.30, 15.50]，从 midLandY (-3.44m) 降至近水泊船大平台 lowerLandY (-4.58m)，8 级
  const lowerLandY = -4.58;
  const lowerStartZ = 15.50;
  buildStairFlight(stoneLightCol, {
    start: f.xz(0, midEndZ),
    end: f.xz(0, lowerStartZ),
    y0: midLandY,
    y1: lowerLandY,
    width: stairW,
    stepCount: 8,
    solidBase: true,
    baseY: pierBaseY,
    cheekWidth: 0.62,
    cheekHeight: 0.24,
  });

  // 近水石砌登船平台（lz ∈ [15.50, 18.60]，宽 13.6m，顶面 -4.58m 高出水面 0.42m，深插 -6.20m！）
  const lowerEndZ = 18.60;
  const lowerLandW = 13.6;
  const lowerLandH = lowerLandY - pierBaseY;
  f.box(stoneWarmCol, 0, pierBaseY + lowerLandH * 0.5, (lowerStartZ + lowerEndZ) * 0.5, lowerLandW, lowerLandH, lowerEndZ - lowerStartZ);
  f.box(stoneLightCol, 0, lowerLandY - 0.08, lowerEndZ - 0.26, lowerLandW + 0.16, 0.18, 0.54);
  for (const side of [-1, 1]) {
    f.box(stoneLightCol, side * (lowerLandW * 0.5 - 0.24), lowerLandY - 0.08, (lowerStartZ + lowerEndZ) * 0.5, 0.52, 0.18, lowerEndZ - lowerStartZ);
  }

  // 第三段入水亲水花岗岩踏步（lz ∈ [18.60, 21.00]，从 -4.58m 穿过 waterY = -5.00m 直探水下 -5.60m 绝不漂浮！）
  const subEndZ = 21.00;
  buildStairFlight(stoneLightCol, {
    start: f.xz(0, lowerEndZ),
    end: f.xz(0, subEndZ),
    y0: lowerLandY,
    y1: stairSubmergeY,
    width: 8.6,
    stepCount: 6,
    solidBase: true,
    baseY: pierBaseY,
    cheekWidth: 0.46,
    cheekHeight: 0.18,
  });

  // 西南侧探水老木桩泊船栈台（lx ∈ [-10.0, -6.8], lz ∈ [14.2, 18.4]，木桩深插 -6.4m 供老渡船靠泊）
  const spurX0 = -10.2;
  const spurX1 = -6.8;
  const spurZ0 = 14.2;
  const spurZ1 = 18.4;
  const spurMidX = (spurX0 + spurX1) * 0.5;
  const spurMidZ = (spurZ0 + spurZ1) * 0.5;
  const pileBotY = -6.40;
  const spurDeckY = lowerLandY;
  for (const px of [spurX0 + 0.35, spurMidX, spurX1 - 0.35]) {
    for (const pz of [spurZ0 + 0.45, spurMidZ, spurZ1 - 0.45]) {
      f.cyl(timberDarkCol, px, pileBotY, pz, 0.18, 0.16, spurDeckY - 0.18 - pileBotY, 8);
    }
  }
  f.box(timberDarkCol, spurMidX, spurDeckY - 0.24, spurMidZ, spurX1 - spurX0 - 0.2, 0.18, spurZ1 - spurZ0 - 0.2);
  f.box(woodCol, spurMidX, spurDeckY - 0.09, spurMidZ, spurX1 - spurX0, 0.18, spurZ1 - spurZ0);
  f.box(timberDarkCol, spurX0 + 0.10, spurDeckY + 0.04, spurMidZ, 0.20, 0.10, spurZ1 - spurZ0);

  // ── C. 传统青石栏杆、石系缆桩、临江仿古石灯与观江石凳 ──
  // 1) 上挑台三边传统莲花望柱青石栏杆（中央 lx ∈ [-6.15, +6.15] 敞开下接亲水大石阶）
  const balLeft = [
    f.pt(-bastionHalfW + 0.24, deckTopY, 0.38),
    f.pt(-bastionHalfW + 0.24, deckTopY, bastionZ1 - 0.24),
    f.pt(-stairHalfW - 0.42, deckTopY, bastionZ1 - 0.24),
  ];
  const balRight = [
    f.pt(stairHalfW + 0.42, deckTopY, bastionZ1 - 0.24),
    f.pt(bastionHalfW - 0.24, deckTopY, bastionZ1 - 0.24),
    f.pt(bastionHalfW - 0.24, deckTopY, 0.38),
  ];
  const balustradeCol = createCollector();
  for (const run of [balLeft, balRight]) {
    pushLotusBalustrade(balustradeCol, run, 0, {
      height: 0.94,
      postSpacing: 2.55,
      postWidth: 0.24,
      finialCollector: ridgeWhiteCol,
    });
  }

  // 2) 大石阶两侧倾斜青石栏杆（从挑台顺阶延至近水平台）
  for (const side of [-1, 1]) {
    const sx = side * (stairHalfW + 0.32);
    pushSlopedStoneBalustrade(
      balustradeCol,
      ridgeWhiteCol,
      f.pt(sx, deckTopY + 0.16, bastionZ1),
      f.pt(sx, midLandY + 0.16, upperEndZ),
      { height: 0.88, postSpacing: 2.5 }
    );
    pushSlopedStoneBalustrade(
      balustradeCol,
      ridgeWhiteCol,
      f.pt(sx, midLandY + 0.16, midEndZ),
      f.pt(sx, lowerLandY + 0.16, lowerStartZ),
      { height: 0.88, postSpacing: 2.5 }
    );
  }

  // 3) 6 座传统圆柱青石系缆桩（近水登船平台四角 + 木桩栈台外缘，厚实古朴）
  const bollards = [];
  const bollardSpecs = [
    [-6.15, lowerLandY, 16.4],
    [-6.15, lowerLandY, 18.1],
    [6.15, lowerLandY, 16.4],
    [6.15, lowerLandY, 18.1],
    [-9.55, spurDeckY, 15.6],
    [-9.55, spurDeckY, 17.8],
  ];
  for (const [bx, by, bz] of bollardSpecs) {
    f.box(stoneWarmCol, bx, by + 0.08, bz, 0.56, 0.22, 0.56);
    f.cyl(balustradeCol, bx, by + 0.16, bz, 0.21, 0.17, 0.48, 8);
    f.cyl(stoneWarmCol, bx, by + 0.62, bz, 0.23, 0.18, 0.14, 8);
    bollards.push(f.pt(bx, by + 0.44, bz));
  }

  // 4) 6 座临江仿古青石灯（上挑台阶口双灯 + 上挑台东西角双灯 + 近水平台阶口双灯）
  const lanternCoords = [
    [-6.55, deckTopY, bastionZ1 - 0.65],
    [6.55, deckTopY, bastionZ1 - 0.65],
    [-11.4, deckTopY, bastionZ1 - 0.85],
    [11.4, deckTopY, bastionZ1 - 0.85],
    [-6.20, lowerLandY, lowerStartZ + 0.55],
    [6.20, lowerLandY, lowerStartZ + 0.55],
  ];
  for (const [lx, ly, lz] of lanternCoords) {
    const [wx, wz] = f.xz(lx, lz);
    pushAntiqueStoneLantern(balustradeCol, stoneWarmCol, lanternCol, goldCol, wx, ly, wz, shoreYaw);
  }

  // 5) 挑台东西两翼观江石凳（面向柳江观景）
  for (const side of [-1, 1]) {
    const bx = side * 9.2;
    const bz = 3.2;
    f.box(stoneWarmCol, bx - 0.72, deckTopY + 0.22, bz, 0.18, 0.44, 0.48);
    f.box(stoneWarmCol, bx + 0.72, deckTopY + 0.22, bz, 0.18, 0.44, 0.48);
    f.box(balustradeCol, bx, deckTopY + 0.47, bz, 1.95, 0.11, 0.56);
  }

  // ── D. 1 艘停泊于 waterY = -5.00m 的精致纯 3D 柳江传统老木渡船 ──
  // 紧靠东门古渡口西南木栈台外侧水面，船身平行岸线微斜（退让文惠桥西侧 > 35m！）
  const [boatX, boatZ] = f.xz(-9.2, 20.8);
  const boatYaw = shoreYaw + Math.PI * 0.5 + 0.14; // 船艏朝东北靠近码头系缆桩
  pushLiujiangWoodenFerry(
    { timberDarkCol, woodCol, tileDarkCol, timberRedCol, lanternCol, goldCol },
    boatX,
    boatZ,
    boatYaw,
    waterY,
    bollards[5] // 系缆至西南木栈台前端石系缆桩
  );

  flushCol(group, brickCol, 'dmMingBrick', materialLib, 'PierGravityBluestoneMasonry');
  flushCol(group, brickDarkCol, 'dmMingBrickDark', materialLib, 'PierMasonryCoursesAndPlinth');
  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'PierGraniteStepsAndDeck', {
    walkable: true,
  });
  flushCol(group, balustradeCol, 'ybStoneLight', materialLib, 'PierGraniteBalustrade', {
    walkable: false,
    obstacle: true,
    isThinBarrier: true,
  });
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'PierWarmGranitePavingAndCurbs', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'PierBalustradeLotusFinials', {
    softEdges: true,
    edgeAngle: 36,
  });
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'PierFerryTimberTrim');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'PierJettyPilesAndFerryHull');
  flushCol(group, woodCol, 'fqWood', materialLib, 'PierJettyDeckAndFerryWood', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'PierFerryBambooAwning');
  flushCol(group, goldCol, 'ybGold', materialLib, 'PierLanternAndFerryGoldTrim');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'PierAntiqueLanternGlows', {
    softEdges: true,
    edgeAngle: 36,
  });
  flushCol(group, foliageDarkCol, 'ybForestDark', materialLib, 'PierForecourtTreeCrownDark', {
    edges: false,
  });
  flushCol(group, foliageMidCol, 'ybForestMid', materialLib, 'PierForecourtTreeCrownMid', {
    edges: false,
  });

  return group;
}

// ── 4. 子组 2：文惠桥东侧「东台滨江公园」（DongtaiRiversidePark） ─────────────────

/** 创建东台滨江公园成熟阔叶大乔木 InstancedMesh 原型（枝下起冠 >= 2.80m，绝不遮挡 1.7m 第一人称视线！） */
function createParkTreePrototypes() {
  // 1) 广冠大榕树/香樟（厚重蓬松多簇阔叶冠，枝下最低点 y = 2.86m >= 2.7m）
  const trunkWide = createCollector();
  trunkWide.pushCylinder(0, -0.35, 0, 0.36, 0.25, 3.45, 9);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    trunkWide.pushTube(
      [0, 2.78, 0],
      [Math.cos(ang) * 1.48, 4.12, Math.sin(ang) * 1.48],
      0.14,
      6,
      { r1: 0.075 }
    );
  }

  const crownWide = createCollector();
  crownWide.pushCylinder(0, 3.55, 0, 3.15, 3.72, 1.40, 10);
  crownWide.pushCylinder(0, 4.90, 0, 3.62, 2.48, 1.50, 10);
  crownWide.pushCylinder(0, 6.35, 0, 2.38, 0.78, 1.18, 10);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    crownWide.pushCylinder(
      Math.cos(ang) * 2.30,
      2.86 + (i % 2) * 0.30,
      Math.sin(ang) * 2.30,
      1.58,
      1.80,
      2.05,
      8
    );
  }

  // 2) 高干优雅阔叶乔木（秋枫/玉兰/洋紫荆形体，冠高 7.8m，枝下最低点 y = 2.82m >= 2.7m）
  const trunkTall = createCollector();
  trunkTall.pushCylinder(0, -0.35, 0, 0.26, 0.17, 3.35, 8);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.55;
    trunkTall.pushTube(
      [0, 2.75, 0],
      [Math.cos(ang) * 1.12, 4.05, Math.sin(ang) * 1.12],
      0.105,
      6,
      { r1: 0.055 }
    );
  }

  const crownTall = createCollector();
  crownTall.pushCylinder(0, 3.68, 0, 2.35, 2.95, 1.38, 10);
  crownTall.pushCylinder(0, 5.02, 0, 2.88, 1.72, 1.48, 10);
  crownTall.pushCylinder(0, 6.46, 0, 1.65, 0.48, 1.12, 8);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.25;
    crownTall.pushCylinder(
      Math.cos(ang) * 1.68,
      2.82 + (i % 2) * 0.28,
      Math.sin(ang) * 1.68,
      1.26,
      1.46,
      1.78,
      8
    );
  }

  return {
    trunkWideGeo: trunkWide.toGeometry(),
    crownWideGeo: crownWide.toGeometry(),
    trunkTallGeo: trunkTall.toGeometry(),
    crownTallGeo: crownTall.toGeometry(),
  };
}

/** 创建公园游憩实木石腿长椅与古典庭院灯 InstancedMesh 原型 */
function createParkFurniturePrototypes() {
  // 1) 滨江游憩长椅（宽 1.90m，坐面朝局部 +Z，靠背在局部 -Z）
  const benchStone = createCollector();
  for (const lx of [-0.74, 0.74]) {
    benchStone.pushBox(lx, 0.22, 0, 0.14, 0.44, 0.50, 0);
  }
  const benchWood = createCollector();
  benchWood.pushBox(0, 0.47, 0.02, 1.90, 0.075, 0.48, 0);
  benchWood.pushBox(0, 0.79, -0.22, 1.90, 0.34, 0.075, 0);
  for (const lx of [-0.70, 0, 0.70]) {
    benchWood.pushBox(lx, 0.64, -0.20, 0.07, 0.34, 0.08, 0);
  }

  // 2) 古典庭院灯（总高 3.65m：石墩基座 + 深棕仿古灯柱 + 四角翘檐伞顶 + 暖红宫灯头）
  const lampStone = createCollector();
  lampStone.pushBox(0, 0.16, 0, 0.46, 0.36, 0.46, 0);
  lampStone.pushBox(0, 0.40, 0, 0.32, 0.16, 0.32, 0);

  const lampPole = createCollector();
  lampPole.pushCylinder(0, 0.46, 0, 0.088, 0.068, 2.48, 8);
  lampPole.pushBox(0, 2.94, 0, 0.44, 0.08, 0.44, 0);
  for (const [ox, oz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [0.17, 0.17],
    [-0.17, 0.17],
  ]) {
    lampPole.pushBox(ox, 3.16, oz, 0.045, 0.38, 0.045, 0);
  }
  pushSolidUpturnedRoof(lampPole, 0, 0, 0.76, 0.76, 3.34, 0, 0, 0.34, 0, {
    sides: 4,
    cornerLift: 0.10,
    cornerFlare: 0.06,
    thickness: 0.07,
    curveSteps: 2,
    edgeSubdiv: 2,
  });

  const lampGlow = createCollector();
  lampGlow.pushBox(0, 3.16, 0, 0.24, 0.34, 0.24, 0);

  return {
    benchStoneGeo: benchStone.toGeometry(),
    benchWoodGeo: benchWood.toGeometry(),
    lampStoneGeo: lampStone.toGeometry(),
    lampPoleGeo: lampPole.toGeometry(),
    lampGlowGeo: lampGlow.toGeometry(),
  };
}

/** 构造标志性东北—西南走向红顶观江木构长廊（DongtaiRedPergola，44m × 4.6m，中心 (172, 148)，yaw = +0.62） */
function buildDongtaiRedPergola(f, parkPlazaY, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongtaiRedPergola';

  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const redTileCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();

  const pergolaLen = 44.0;
  const pergolaW = 4.6;
  const halfL = pergolaLen * 0.5; // 22.0m
  const halfW = pergolaW * 0.5; // 2.3m
  const bayCount = 12;
  const bayLen = pergolaLen / bayCount; // ~3.667m

  const plinthTopY = parkPlazaY + 0.14; // -1.84m
  const plinthBaseY = -2.45;
  const clearH = 3.65;
  const eaveY = plinthTopY + clearH;

  // 1) 100% 实心花岗岩长廊台基（深埋 -2.45m 零悬空）+ 东南/西北双侧单级踏步
  f.box(stoneLightCol, 0, (plinthBaseY + plinthTopY) * 0.5, 0, pergolaLen + 1.6, plinthTopY - plinthBaseY, pergolaW + 1.1);
  f.box(stoneWarmCol, 0, plinthTopY + 0.008, 0, pergolaLen + 0.4, 0.016, pergolaW - 0.1);
  // 双侧单级宽步阶（衔接广场 -1.98m 至廊台 -1.84m）
  for (const side of [-1, 1]) {
    f.box(stoneWarmCol, 0, (plinthBaseY + parkPlazaY + 0.07) * 0.5, side * (halfW + 0.78), pergolaLen + 1.2, parkPlazaY + 0.07 - plinthBaseY, 0.48);
  }

  // 2) 双排 13 对（26 根）实心红棕木柱 + 雕石柱础 + 柱头金环 + 穿枋大梁 + 美人靠长凳 + 檐下宫灯
  const colZOff = halfW - 0.24; // ±2.06m
  for (let i = 0; i <= bayCount; i++) {
    const lx = -halfL + i * bayLen;
    // 两端柱与中央亭柱加粗微挑高，塑造岭南长廊韵律
    const isPavCol = i === 0 || i === 1 || i === 5 || i === 7 || i === bayCount - 1 || i === bayCount;
    const rCol = isPavCol ? 0.185 : 0.165;

    for (const sideZ of [-1, 1]) {
      const lz = sideZ * colZOff;
      f.box(stoneLightCol, lx, plinthTopY + 0.14, lz, 0.46, 0.28, 0.46);
      f.cyl(timberRedCol, lx, plinthTopY + 0.26, lz, rCol, rCol * 0.94, clearH - 0.26, 10);
      f.cyl(goldCol, lx, eaveY - 0.20, lz, rCol * 1.12, rCol * 1.12, 0.10, 10);
    }

    // 横向大梁与梁下雕花挂落（净空 >= 3.05m，1.7m 第一人称通行无压迫）
    f.box(timberDarkCol, lx, eaveY - 0.18, 0, 0.24, 0.28, pergolaW - 0.16);
    f.box(timberRedCol, lx, eaveY - 0.50, 0, 0.13, 0.14, pergolaW - 0.52);

    if (i < bayCount) {
      const bayMidX = lx + bayLen * 0.5;
      // 廊内悬吊宫灯（底高 >= 2.72m，零碰头）
      const [lanX, lanZ] = f.xz(bayMidX, 0);
      pushHangingLantern(lanternCol, goldCol, timberDarkCol, lanX, eaveY - 0.18, lanZ, 0.86);

      // 西北侧（背对公园草坪，面向东南观江广场）布设连续美人靠（中央第 5、6 间敞口通向北花园！）
      if (i !== 5 && i !== 6) {
        const pB0 = f.xz(lx + 0.24, -colZOff + 0.12);
        const pB1 = f.xz(lx + bayLen - 0.24, -colZOff + 0.12);
        // 靠背朝局部 -Z（即 -vx, -vz）
        pushMeirenkaoBench(group, woodCol, timberRedCol, pB0, pB1, plinthTopY, -f.vx, -f.vz);
      }

      // 东南侧（面向大广场）交替于两端及两侧布设观景美人靠，保留开阔通行跨
      if (i === 1 || i === 2 || i === 9 || i === 10) {
        const pF0 = f.xz(lx + 0.24, colZOff - 0.12);
        const pF1 = f.xz(lx + bayLen - 0.24, colZOff - 0.12);
        pushMeirenkaoBench(group, woodCol, timberRedCol, pF0, pF1, plinthTopY, f.vx, f.vz);
      }
    }
  }

  // 3) 纵向双排连续檐枋与额枋
  for (const sideZ of [-1, 1]) {
    const lz = sideZ * colZOff;
    f.box(timberDarkCol, 0, eaveY - 0.15, lz, pergolaLen + 0.30, 0.28, 0.26);
    f.box(timberRedCol, 0, eaveY - 0.44, lz, pergolaLen + 0.12, 0.14, 0.14);
  }

  // 4) 100% 实心封底深木吊顶 + 密排横向椽条（仰视 100% 实心无透空！）
  f.box(timberDarkCol, 0, eaveY + 0.04, 0, pergolaLen + 0.40, 0.22, pergolaW + 0.28);
  for (let i = 0; i <= bayCount * 2; i++) {
    const rx = -halfL + (i / (bayCount * 2)) * pergolaLen;
    f.box(woodCol, rx, eaveY - 0.06, 0, 0.10, 0.08, pergolaW + 0.85);
  }

  // 5) 标志性陶土红双坡翘角瓦顶（ybFactoryRed + 浅白实心正脊/垂脊 ybRidgeWhite）
  // 5a) 通长主双坡陶土红瓦顶（实心双面封闭，出檐深远）
  pushSolidGableRoof(redTileCol, f.cx, f.cz, pergolaLen, pergolaW, eaveY + 0.12, 1.48, f.yaw, {
    ridgeAxis: 'x',
    overhangX: 0.72,
    overhangZ: 0.78,
    thickness: 0.24,
    hipped: true,
    hipInset: 1.65,
    ridgeCollector: ridgeWhiteCol,
    ridgeHeight: 0.22,
    ridgeWidth: 0.24,
  });

  // 5b) 中央及两端三处微抬升翘角歇山/重檐亭顶（赋予长廊标志性飞檐翘角剪影！）
  const pavilionConfigs = [
    { lx: 0, w: bayLen * 2 + 1.5, d: pergolaW + 1.85, liftY: 0.62, roofH: 1.75, cornerLift: 0.42 },
    { lx: -halfL + bayLen * 0.5, w: bayLen + 1.45, d: pergolaW + 1.65, liftY: 0.34, roofH: 1.38, cornerLift: 0.36 },
    { lx: halfL - bayLen * 0.5, w: bayLen + 1.45, d: pergolaW + 1.65, liftY: 0.34, roofH: 1.38, cornerLift: 0.36 },
  ];
  for (const pc of pavilionConfigs) {
    const [pcx, pcz] = f.xz(pc.lx, 0);
    const pavEaveY = eaveY + pc.liftY;
    // 抬升亭顶实心封底颈座（完全封闭主顶与抬升翘角顶之间的空隙！）
    f.box(timberDarkCol, pc.lx, eaveY + pc.liftY * 0.5 + 0.04, 0, pc.w - 1.15, pc.liftY + 0.20, pergolaW + 0.05);
    pushSolidUpturnedRoof(
      redTileCol,
      pcx,
      pcz,
      pc.w,
      pc.d,
      pavEaveY,
      Math.max(1.2, pc.w - 4.4),
      0.32,
      pc.roofH,
      f.yaw,
      {
        sides: 4,
        cornerLift: pc.cornerLift,
        cornerFlare: 0.26,
        thickness: 0.22,
        curveSteps: 3,
        edgeSubdiv: 4,
        ridgeCollector: ridgeWhiteCol,
        ridgeSize: 0.16,
      }
    );
    // 屋脊两端金色宝珠/吻兽饰件
    const topRidgeY = pavEaveY + pc.roofH + 0.26;
    const ridgeHalf = Math.max(0.55, (pc.w - 4.4) * 0.5);
    for (const sEnd of [-1, 1]) {
      const [fx, fz] = f.xz(pc.lx + sEnd * ridgeHalf, 0);
      goldCol.pushCylinder(fx, topRidgeY, fz, 0.13, 0.04, 0.34, 8);
    }
  }

  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'PergolaPlinthAndSteps');
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'PergolaPavingDeck', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'PergolaRedColumnsAndRails');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'PergolaBeamsAndClosedCeiling');
  flushCol(group, woodCol, 'fqWood', materialLib, 'PergolaMeirenkaoAndRafters', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, redTileCol, 'ybFactoryRed', materialLib, 'PergolaTerracottaUpturnedRoof');
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'PergolaWhiteRoofRidges');
  flushCol(group, goldCol, 'ybGold', materialLib, 'PergolaGoldFinialsAndRings');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'PergolaHangingLanterns', {
    softEdges: true,
    edgeAngle: 36,
  });

  return group;
}

function buildDongtaiRiversidePark(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongtaiRiversidePark';

  const parkPlazaY = -1.98; // 高于地形 -2.20m 整整 22cm，零 Z-fighting
  const parkBaseY = -2.45; // 实心底座深埋 -2.45m 杜绝悬空

  // 以标志性红顶长廊为局部主轴：中心 (172, 148)，yaw = +0.62 rad（+X 东北，+Z 东南广场与柳江）
  const f = makeLocalFrame(172.0, 148.0, 0.62);

  // ── A. 标志性东北—西南走向红顶观江木构长廊（DongtaiRedPergola） ──
  const pergolaGroup = buildDongtaiRedPergola(f, parkPlazaY, materialLib);
  group.add(pergolaGroup);

  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const lawnLowerCol = createCollector();
  const lawnUpperCol = createCollector();
  const shrubCol = createCollector();

  // ── B. 长廊东南侧开阔浅暖花岗岩游憩广场（对标 arcgis-07 右侧亮灰色大广场） ──
  // 主广场 8 边形略带倒角（lx ∈ [-24.5, +24.5], lz ∈ [2.2, 24.5]，全部顶点严格落在 park#315 内）
  const plazaLocalRing = [
    [-22.5, 2.2],
    [22.5, 2.2],
    [24.8, 5.4],
    [24.8, 20.5],
    [20.2, 24.5],
    [-19.8, 24.5],
    [-24.6, 19.6],
    [-24.6, 5.2],
  ];
  const plazaWorldRing = plazaLocalRing.map(([lx, lz]) => f.xz(lx, lz));
  stoneLightCol.pushExtrudedPolygon(plazaWorldRing, parkBaseY, parkPlazaY);

  // 广场分区暖灰石材拼花框带（微抬 1.4cm 杜绝共面 Z-fighting）
  const inlayTopY = parkPlazaY + 0.014;
  // 1) 东西两翼对称矩形石材饰面毯
  for (const side of [-1, 1]) {
    f.box(stoneWarmCol, side * 13.8, inlayTopY - 0.012, 13.4, 13.2, 0.024, 15.2);
  }
  // 2) 中央圆形/八角滨江观景拼花徽章（中心 lx=0, lz=13.4）
  const [medX, medZ] = f.xz(0, 13.4);
  stoneWarmCol.pushCylinder(medX, parkPlazaY - 0.01, medZ, 6.4, 6.4, 0.026, 16);
  stoneLightCol.pushCylinder(medX, parkPlazaY - 0.004, medZ, 4.4, 4.4, 0.028, 16);
  stoneWarmCol.pushCylinder(medX, parkPlazaY + 0.002, medZ, 1.85, 1.85, 0.028, 12);

  // 3) 广场东南侧低矮花岗岩弧缘坐石带（兼具防跌与休憩功能，缺口处衔接林荫园路）
  for (const [cxL, czL, sw, sd] of [
    [-11.8, 23.9, 13.0, 0.68],
    [11.8, 23.9, 13.0, 0.68],
    [-24.0, 12.6, 0.68, 11.4],
  ]) {
    f.box(stoneWarmCol, cxL, parkPlazaY + 0.21, czL, sw, 0.42, sd);
    f.box(stoneLightCol, cxL, parkPlazaY + 0.44, czL, sw + 0.08, 0.08, sd + 0.08);
  }

  // 4) 广场东缘 2 座石砌景观树池岛（复刻 arcgis-07 大广场东北角绿意点缀）
  const plazaPlanterCenters = [
    f.xz(19.2, 9.2),
    f.xz(20.6, 17.5),
  ];
  for (const [px, pz] of plazaPlanterCenters) {
    stoneLightCol.pushCylinder(px, parkBaseY, pz, 2.55, 2.55, parkPlazaY + 0.34 - parkBaseY, 10);
    stoneWarmCol.pushCylinder(px, parkPlazaY + 0.34, pz, 2.65, 2.65, 0.10, 10);
    lawnUpperCol.pushCylinder(px, parkPlazaY + 0.26, pz, 2.15, 1.95, 0.24, 10);
  }

  // ── C. 北侧缓坡草坪花坛与蜿蜒石板园路（精准对标 arcgis-07 长廊西北侧弧形花园） ──
  // 1) 三座实心叠层缓坡绿地花坛（均严格落在 park#315 北半部内，石缘护边 + 两级缓坡草台！）
  const lawnBeds = [
    // 西北主大草坪花坛（中心约 142, 116）
    {
      ring: [
        [120.5, 128.0],
        [119.5, 113.0],
        [135.5, 97.5],
        [152.0, 103.5],
        [156.5, 118.5],
        [141.5, 134.0],
      ],
      innerScale: 0.72,
      yCurb: -1.86,
      yMid: -1.78,
      yPeak: -1.62,
    },
    // 中北长条形草坪花坛（紧贴长廊北侧，中心约 166, 122）
    {
      ring: [
        [156.0, 134.5],
        [163.0, 113.5],
        [179.5, 110.0],
        [191.5, 117.0],
        [182.0, 129.0],
        [165.0, 139.0],
      ],
      innerScale: 0.70,
      yCurb: -1.86,
      yMid: -1.78,
      yPeak: -1.64,
    },
    // 东北角缓坡林荫花坛（中心约 222, 127）
    {
      ring: [
        [204.5, 124.5],
        [214.0, 116.5],
        [236.5, 120.5],
        [238.5, 131.5],
        [223.0, 141.0],
        [207.5, 134.5],
      ],
      innerScale: 0.68,
      yCurb: -1.88,
      yMid: -1.80,
      yPeak: -1.66,
    },
  ];

  for (const bed of lawnBeds) {
    // 计算质心以构造缩进的内坡缓丘
    let bcx = 0;
    let bcz = 0;
    for (const p of bed.ring) {
      bcx += p[0];
      bcz += p[1];
    }
    bcx /= bed.ring.length;
    bcz /= bed.ring.length;

    const innerRing = bed.ring.map(([px, pz]) => [
      bcx + (px - bcx) * bed.innerScale,
      bcz + (pz - bcz) * bed.innerScale,
    ]);
    const crestRing = bed.ring.map(([px, pz]) => [
      bcx + (px - bcx) * (bed.innerScale * 0.56),
      bcz + (pz - bcz) * (bed.innerScale * 0.56),
    ]);

    // 底层青石/花岗岩花坛石缘（深埋 parkBaseY）
    stoneLightCol.pushExtrudedPolygon(bed.ring, parkBaseY, bed.yCurb);
    // 一级草坪缓坡台（使用 pushPrism 形成斜坡绿草）
    const midRing = bed.ring.map(([px, pz]) => [
      bcx + (px - bcx) * 0.94,
      bcz + (pz - bcz) * 0.94,
    ]);
    lawnLowerCol.pushPrism(midRing, bed.yCurb - 0.04, innerRing, bed.yMid);
    // 二级顶冠浅绿草坪缓坡
    lawnUpperCol.pushPrism(innerRing, bed.yMid - 0.02, crestRing, bed.yPeak);

    // 花坛边缘修剪整齐的低矮灌木球（高 0.55m，绝不挡 1.7m 视线）
    for (let k = 0; k < bed.ring.length; k++) {
      const a = bed.ring[k];
      const b = bed.ring[(k + 1) % bed.ring.length];
      const sx = bcx + ((a[0] + b[0]) * 0.5 - bcx) * 0.84;
      const sz = bcz + ((a[1] + b[1]) * 0.5 - bcz) * 0.84;
      shrubCol.pushCylinder(sx, bed.yCurb - 0.04, sz, 0.72, 0.56, 0.52, 8);
    }
  }

  // 2) 蜿蜒石板园路系统（全部坐标严格位于 park#315 内且零侵路！）
  const gardenPaths = [
    // 主弧形北园路：从西北入口沿花坛北缘蜿蜒至长廊东北端广场
    [
      [114.5, 134.0],
      [112.5, 114.0],
      [126.0, 96.5],
      [144.0, 93.5],
      [164.0, 102.5],
      [186.0, 109.5],
      [201.0, 121.0],
      [194.5, 135.5],
    ],
    // 中央花坛穿行石板径（衔接北园路至红顶长廊中央敞口）
    [
      [152.5, 98.5],
      [157.5, 116.5],
      [158.0, 133.5],
      f.xz(0, -2.6),
    ],
    // 西侧林荫园路：串联西北入口、红顶长廊西南端、西南林荫带（远离文惠路与滨江东路）
    [
      [114.5, 134.0],
      [126.5, 152.0],
      [146.5, 162.5],
      [143.0, 184.0],
      [135.5, 206.0],
      [132.0, 224.0],
    ],
    // 东南林荫观江支径：从大广场东南中口向滨江树林漫步延伸
    [
      f.xz(0, 23.6),
      f.xz(-4.5, 31.5),
      [166.0, 198.0],
      [146.5, 212.5],
      [135.5, 206.0],
    ],
    // 东北林荫步道：由大广场东北缘伸向东台公园东翼绿林
    [
      f.xz(23.2, 6.0),
      [212.0, 145.5],
      [230.0, 138.0],
      [244.0, 126.5],
    ],
  ];

  const pathTopY = -1.97;
  const pathCurbTopY = -1.962;
  for (const pts of gardenPaths) {
    // 宽 3.2m 实心暖石步道 + 外侧 0.24m 浅白石收边路缘
    pushSolidPathRibbon(stoneLightCol, pts, 1.84, parkBaseY, pathCurbTopY);
    pushSolidPathRibbon(stoneWarmCol, pts, 1.56, parkBaseY + 0.05, pathTopY + 0.016);
  }

  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'ParkGranitePlazaAndCurbs', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'ParkPlazaInlayAndGardenPaths', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, lawnLowerCol, 'parkTerrace', materialLib, 'ParkLawnBedSlopes', {
    edges: false,
  });
  flushCol(group, lawnUpperCol, 'ybForestMid', materialLib, 'ParkLawnBedCrests', {
    edges: false,
  });
  flushCol(group, shrubCol, 'ybForestDark', materialLib, 'ParkTrimmedShrubs', {
    edges: false,
  });

  // ── D. 浓密滨江与公园大树林带（65~85 株 InstancedMesh 三色调成熟阔叶大乔木，起冠 >= 2.80m！） ──
  const placedTrees = [];

  const isClearForParkTree = (x, z, allowPlanter = false) => {
    if (!isSafeInPark315(x, z, 2.6, 2.2)) return false;

    // 1) 避开红顶长廊本体与飞檐范围（保留宽阔廊前观景视野）
    const [lx, lz] = f.toLocal(x, z);
    if (Math.abs(lx) < 25.0 && Math.abs(lz) < 5.6) return false;

    // 2) 保留长廊东南侧开阔亮灰花岗岩主广场（仅允许广场东北 2 座树池点植！）
    if (!allowPlanter && lx > -24.5 && lx < 23.5 && lz >= 2.0 && lz < 25.2) return false;

    // 3) 避开蜿蜒石板园路中心带（树干距园路中心 >= 2.35m，绝不长在石板路上）
    if (!allowPlanter) {
      for (const pathPts of gardenPaths) {
        if (distToPolyline2D(x, z, pathPts) < 2.35) return false;
      }
    }

    // 4) 树干间距控制（保证茂密连续林冠同时无重叠树干）
    for (let i = 0; i < placedTrees.length; i++) {
      if (Math.hypot(x - placedTrees[i].x, z - placedTrees[i].z) < 5.65) return false;
    }
    return true;
  };

  const addTreeCandidate = (x, z, seed, zoneBaseY = -2.06, allowPlanter = false, forceTone = -1) => {
    if (!isClearForParkTree(x, z, allowPlanter)) return false;
    const r1 = hash01(seed * 3.17 + 1.9);
    const r2 = hash01(seed * 7.43 + 4.2);
    const tone = forceTone >= 0 ? forceTone : Math.floor(r1 * 3) % 3; // 0:Dark, 1:Mid, 2:Bright
    const isWide = r2 > 0.36;
    placedTrees.push({
      x,
      y: zoneBaseY,
      z,
      rotY: r2 * Math.PI * 2,
      scale: 0.90 + r1 * 0.28,
      tone,
      isWide,
    });
    return true;
  };

  let seedCounter = 1;

  // 1) 广场东缘 2 座石砌树池岛标志性大树（精准复刻 arcgis-07 广场东侧孤植树影）
  for (let i = 0; i < plazaPlanterCenters.length; i++) {
    const [px, pz] = plazaPlanterCenters[i];
    addTreeCandidate(px, pz, 900 + i, parkPlazaY + 0.30, true, i % 2 === 0 ? 0 : 1);
  }

  // 2) 西缘文惠路东侧连续浓密绿墙（沿 park#315 西侧边界，对应 arcgis-07 文惠路右侧厚绿带）
  for (let z = 112; z <= 236; z += 6.8) {
    // 计算文惠路东幅 road#492 在该 Z 处的 X 中心，并向右偏移 13..21m 进入公园
    const tW = (z - 85.4) / (219.3 - 85.4);
    const r492X = 76.2 + (105.7 - 76.2) * tW;
    for (const xOff of [14.0, 21.5]) {
      const jx = (hash01(seedCounter * 1.7) - 0.5) * 2.2;
      const jz = (hash01(seedCounter * 2.9) - 0.5) * 2.2;
      addTreeCandidate(Math.max(115.5, r492X + xOff + jx), z + jz, seedCounter++);
    }
  }

  // 3) 东南滨江东路北缘超浓密滨江林带（广场与 road#7 之间，对应 arcgis-07 广场下方大片深绿森林！）
  for (let lx = -34; lx <= 38; lx += 6.4) {
    for (const lz of [27.5, 34.5, 41.8, 49.0]) {
      const jx = (hash01(seedCounter * 2.1) - 0.5) * 2.4;
      const jz = (hash01(seedCounter * 3.7) - 0.5) * 2.4;
      const [wx, wz] = f.xz(lx + jx, lz + jz);
      addTreeCandidate(wx, wz, seedCounter++);
    }
  }

  // 4) 公园北半部与东北翼缓坡草坪花园林荫群（对标 arcgis-07 红顶长廊上方茂密林园）
  const northGridBounds = { minX: 114, maxX: 254, minZ: 88, maxZ: 156 };
  for (let gx = northGridBounds.minX; gx <= northGridBounds.maxX; gx += 7.8) {
    for (let gz = northGridBounds.minZ; gz <= northGridBounds.maxZ; gz += 7.8) {
      if (placedTrees.length >= 79) break;
      const jx = (hash01(seedCounter * 4.13) - 0.5) * 3.2;
      const jz = (hash01(seedCounter * 5.71) - 0.5) * 3.2;
      const tx = gx + jx;
      const tz = gz + jz;
      // 若落在缓坡花坛内则微抬树基以精准贴合土坡表面
      let baseY = -2.06;
      for (const bed of lawnBeds) {
        if (pointInPolygonXZ(tx, tz, bed.ring)) {
          baseY = -1.78;
          break;
        }
      }
      addTreeCandidate(tx, tz, seedCounter++, baseY);
    }
  }

  // 5) 若总数仍少于 72 株，在西南林荫尖角与东翼树林自动补密至 72~80 株（严格落于 65~85 株区间）
  for (let gx = 122; gx <= 248 && placedTrees.length < 76; gx += 6.2) {
    for (let gz = 148; gz <= 240 && placedTrees.length < 76; gz += 6.2) {
      const jx = (hash01(seedCounter * 6.31) - 0.5) * 2.4;
      const jz = (hash01(seedCounter * 8.17) - 0.5) * 2.4;
      addTreeCandidate(gx + jx, gz + jz, seedCounter++);
    }
  }

  // 严格限制最多 84 株，确保始终稳落 65~85 株指标区间
  const finalTrees = placedTrees.slice(0, 84);

  const treeProtos = createParkTreePrototypes();
  const wideTrunks = [];
  const tallTrunks = [];
  const wideDark = [];
  const wideMid = [];
  const wideLight = [];
  const tallDark = [];
  const tallMid = [];
  const tallLight = [];

  for (const t of finalTrees) {
    const inst = { x: t.x, y: t.y, z: t.z, rotY: t.rotY, scale: t.scale };
    if (t.isWide) {
      wideTrunks.push(inst);
      if (t.tone === 0) wideDark.push(inst);
      else if (t.tone === 1) wideMid.push(inst);
      else wideLight.push(inst);
    } else {
      tallTrunks.push(inst);
      if (t.tone === 0) tallDark.push(inst);
      else if (t.tone === 1) tallMid.push(inst);
      else tallLight.push(inst);
    }
  }

  const trunkMat = materialLib.get('ybTimberDark');
  const darkMat = materialLib.get('ybForestDark');
  const midMat = materialLib.get('ybForestMid');
  const lightMat = materialLib.get('fqFoliage');

  createInstancedProps(treeProtos.trunkWideGeo, trunkMat, wideTrunks, 'DongtaiParkWideTrunks', { group });
  createInstancedProps(treeProtos.trunkTallGeo, trunkMat, tallTrunks, 'DongtaiParkTallTrunks', { group });
  createInstancedProps(treeProtos.crownWideGeo, darkMat, wideDark, 'DongtaiParkWideCrownsDark', { group });
  createInstancedProps(treeProtos.crownWideGeo, midMat, wideMid, 'DongtaiParkWideCrownsMid', { group });
  createInstancedProps(treeProtos.crownWideGeo, lightMat, wideLight, 'DongtaiParkWideCrownsLight', { group });
  createInstancedProps(treeProtos.crownTallGeo, darkMat, tallDark, 'DongtaiParkTallCrownsDark', { group });
  createInstancedProps(treeProtos.crownTallGeo, midMat, tallMid, 'DongtaiParkTallCrownsMid', { group });
  createInstancedProps(treeProtos.crownTallGeo, lightMat, tallLight, 'DongtaiParkTallCrownsLight', { group });

  // ── E. 滨江游憩长椅与古典庭院灯（InstancedMesh 批处理，全避路避树！） ──
  const furnitureProtos = createParkFurniturePrototypes();
  const benchInstances = [];
  const lampInstances = [];

  // 1) 大广场周边面向中央的游憩长椅
  const plazaBenchSpecs = [
    [-16.5, 22.8, Math.PI],
    [-9.5, 22.8, Math.PI],
    [9.5, 22.8, Math.PI],
    [16.5, 22.8, Math.PI],
    [-22.8, 9.5, Math.PI * 0.5],
    [-22.8, 16.0, Math.PI * 0.5],
    [22.8, 13.4, -Math.PI * 0.5],
    [-16.5, 4.0, 0],
    [16.5, 4.0, 0],
  ];
  for (const [lx, lz, localRot] of plazaBenchSpecs) {
    const [bx, bz] = f.xz(lx, lz);
    if (isSafeInPark315(bx, bz, 2.2, 2.0)) {
      benchInstances.push({ x: bx, y: parkPlazaY, z: bz, rotY: f.yaw + localRot });
    }
  }

  // 2) 北侧林荫园路与西南园路沿线休憩长椅
  const pathBenchCoords = [
    [126.5, 99.2, 0.35],
    [146.5, 96.4, -0.25],
    [175.5, 108.8, -0.45],
    [129.0, 154.0, 0.80],
    [141.0, 188.0, 1.20],
    [216.0, 142.8, -0.55],
  ];
  for (const [bx, bz, rotY] of pathBenchCoords) {
    if (isSafeInPark315(bx, bz, 2.2, 2.0)) {
      benchInstances.push({ x: bx, y: pathTopY, z: bz, rotY });
    }
  }

  addBenchRow(group, benchInstances, 0.508, 1.9, '东台公园长椅');
  // 3) 广场四角、长廊两端与蜿蜒园路沿线古典庭院灯
  const plazaLampSpecs = [
    [-21.2, 4.8],
    [21.2, 4.8],
    [-21.8, 13.4],
    [21.8, 13.4],
    [-19.2, 22.6],
    [-5.5, 22.6],
    [5.5, 22.6],
    [19.2, 22.6],
    [-23.6, 0.0],
    [23.6, 0.0],
  ];
  for (const [lx, lz] of plazaLampSpecs) {
    const [px, pz] = f.xz(lx, lz);
    if (isSafeInPark315(px, pz, 2.2, 2.0)) {
      lampInstances.push({ x: px, y: parkPlazaY, z: pz, rotY: f.yaw });
    }
  }

  const gardenLampCoords = [
    [114.2, 126.5],
    [116.5, 108.2],
    [134.5, 94.0],
    [154.5, 97.5],
    [176.5, 106.2],
    [197.5, 118.2],
    [138.0, 160.0],
    [141.5, 194.5],
    [134.2, 216.5],
    [224.0, 139.2],
  ];
  for (const [px, pz] of gardenLampCoords) {
    if (isSafeInPark315(px, pz, 2.2, 2.0)) {
      lampInstances.push({ x: px, y: pathTopY, z: pz, rotY: 0.4 });
    }
  }

  createInstancedProps(
    furnitureProtos.benchStoneGeo,
    materialLib.get('ybStoneLight'),
    benchInstances,
    'DongtaiParkBenchBases',
    { group }
  );
  createInstancedProps(
    furnitureProtos.benchWoodGeo,
    materialLib.get('fqWood'),
    benchInstances,
    'DongtaiParkBenchSeats',
    { group }
  );
  createInstancedProps(
    furnitureProtos.lampStoneGeo,
    materialLib.get('ybStoneLight'),
    lampInstances,
    'DongtaiParkLampBases',
    { group }
  );
  createInstancedProps(
    furnitureProtos.lampPoleGeo,
    materialLib.get('ybTimberDark'),
    lampInstances,
    'DongtaiParkLampPoles',
    { group }
  );
  createInstancedProps(
    furnitureProtos.lampGlowGeo,
    materialLib.get('ybLanternRed'),
    lampInstances,
    'DongtaiParkLampLanterns',
    { group }
  );

  group.userData = {
    treeCount: finalTrees.length,
    benchCount: benchInstances.length,
    lampCount: lampInstances.length,
  };

  return group;
}

// ── 5. 主导出函数 ─────────────────────────────────────────────────────────────

/**
 * 构建阶段 4.4 东门古码头与文惠桥东侧「东台滨江公园」精雕群组。
 * @param {object} datums resolveDongmenDatums(mapCtx) 返回的统一基准标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} [geometryData] public/data/geometry.json 数据
 * @returns {THREE.Group} 命名根组 DongmenPierAndEastParkGroup
 */
export function createDongmenPierAndEastPark(datums, mapCtx, materialLib, geometryData) {
  const resolvedDatums = datums && Number.isFinite(datums.quayY)
    ? datums
    : mapCtx
      ? resolveDongmenDatums(mapCtx)
      : { ...DONGMEN_DEFAULT_DATUMS, quayBaseY: DONGMEN_DEFAULT_DATUMS.waterY - 0.8 };

  const root = new THREE.Group();
  root.name = 'DongmenPierAndEastParkGroup';

  const pierGroup = buildDongmenAncientRiverPier(resolvedDatums, materialLib, geometryData);
  const parkGroup = buildDongtaiRiversidePark(resolvedDatums, materialLib, geometryData);

  root.add(pierGroup);
  root.add(parkGroup);

  return root;
}
