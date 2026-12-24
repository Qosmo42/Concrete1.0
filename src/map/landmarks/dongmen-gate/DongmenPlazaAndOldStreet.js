import { addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  DONGMEN_DEFAULT_DATUMS,
  DONGMEN_PROTECTED_ROADS,
  resolveDongmenDatums,
  sampleDongmenGroundY,
  checkDongmenProtectedRoad,
  isInDongmenProtectedRoad,
  makeLocalFrame,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  pushSolidGableRoof,
  pushSolidMatouqiang,
  sampleRingElevationRange,
  distToPolyline2D,
} from './DongmenKit.js';

/**
 * 阶段 4.4「柳州东门城楼 × 明代古城墙 × 东门广场与西侧老街」
 * 东门历史文化广场、文保碑、千年古榕树群与西侧老城青瓦民居精雕模块（DongmenPlazaAndOldStreet.js）
 *
 * - 严格 100% 实心封闭 3D 几何（零贴图、零单面透空、零 Z-fighting、零保护道路侵入）；
 * - 导出 `createDongmenPlazaAndOldStreet(datums, mapCtx, materialLib, geometryData)`，
 *   返回命名根组 `DongmenPlazaAndOldStreetGroup`，内含 2 个独立命名子组：
 *   1. `DongmenForecourtPlaza` — 明清青石大广场 + 《柳州东门城楼》花岗岩文保碑 + 28 株三色调千年古榕树群
 *      + 青石矮花池 + 石木休憩长椅 + 古典宫灯柱（完整净空城楼正面主视廊 `X∈[34,58], Z∈[184,212]`）；
 *   2. `DongmenOldTownQuarter` — 填补东门排斥区西侧 4 栋明清/岭南青瓦民居与骑楼衔接块
 *      （`b#8026`, `b#8039`, `b#8031`, `b#7958`）+ 规整青石板老街小广场与踏步衔接。
 */

// ============================================================================
// 实测精准轮廓与保护边界常量（100% 对标 geometry.json 与 ArcGIS 正射航拍）
// ============================================================================

/** 东门城楼正门拱洞前广场主视线走廊（严禁任何乔木树干或树冠遮挡） */
const GATE_SIGHTLINE_CORRIDOR = Object.freeze({
  minX: 34.0,
  maxX: 58.0,
  minZ: 184.0,
  maxZ: 212.0,
});

/** 城楼与明代古城墙 footprint 保护环（严禁民居、树干、花池或灯柱重叠穿模） */
const WALL_EXCLUSION_RINGS = Object.freeze([
  // b#8020 东门城楼
  Object.freeze([
    [52.3, 170.6],
    [35.9, 174.3],
    [38.7, 186.6],
    [55.0, 183.0],
  ]),
  // b#8022 城楼北侧紧邻建筑
  Object.freeze([
    [47.8, 159.4],
    [29.3, 163.0],
    [30.9, 171.3],
    [49.4, 167.7],
  ]),
  // b#8023 西翼明城墙
  Object.freeze([
    [4.3, 192.0],
    [35.1, 183.2],
    [33.7, 178.2],
    [2.8, 186.9],
  ]),
  // b#8029 西南弧形前探城墙
  Object.freeze([
    [31.3, 206.4],
    [27.6, 216.8],
    [26.8, 237.9],
    [32.1, 237.9],
    [35.2, 215.3],
    [48.5, 209.3],
    [49.0, 207.8],
    [46.4, 199.7],
  ]),
  // b#8038 东/东南曲折城墙
  Object.freeze([
    [59.5, 172.3],
    [53.8, 173.8],
    [60.3, 194.2],
    [56.4, 195.6],
    [57.8, 199.5],
    [49.3, 202.6],
    [53.0, 210.6],
    [65.3, 207.3],
    [67.8, 202.3],
  ]),
]);

/** park#312 实测 11 点绿地轮廓（东门广场东南千年古榕绿地） */
const PARK_312_RING = Object.freeze([
  [51.3, 279.7],
  [70.9, 259.3],
  [62.2, 221.1],
  [64.4, 215.1],
  [75.3, 212.7],
  [78.5, 216.3],
  [89.4, 259.3],
  [88.3, 270.1],
  [64.4, 289.2],
  [58.9, 290.4],
  [52.4, 285.6],
]);

/** 排斥区西侧 4 栋老城明清/岭南青瓦民居实测轮廓 */
const OLD_TOWN_SPECS = Object.freeze([
  Object.freeze({
    id: 'b8026',
    name: '东门西老街骑楼民居（b#8026）',
    ring: [
      [7.3, 248.7],
      [21.2, 240.4],
      [17.3, 234.0],
      [3.4, 242.4],
    ],
    height: 8.6,
    floors: 2,
    arcadeSide: 'front', // 朝东南面向曙光东路与老街小广场
    bays: 1,
    trimLeft: 0.0,
    trimRight: 0.0,
    trimFront: 0.0,
    trimBack: 0.0,
    wallMat: 'ybGreyBrick',
    upperMat: 'ybPlaster',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  }),
  Object.freeze({
    id: 'b8039',
    name: '东门西巷青瓦合院民居（b#8039）',
    ring: [
      [21.4, 212.9],
      [18.8, 203.8],
      [11.9, 205.7],
      [14.7, 214.8],
    ],
    height: 7.8,
    floors: 2,
    arcadeSide: 'front',
    bays: 1,
    trimLeft: 0.0,
    trimRight: 0.0,
    trimFront: 0.0,
    trimBack: 0.0,
    wallMat: 'ybGreyBrick',
    upperMat: 'ybWallCream',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  }),
  Object.freeze({
    id: 'b8031',
    name: '城楼西侧三连排青瓦老宅（b#8031）',
    ring: [
      [27.3, 161.1],
      [-3.6, 171.8],
      [0.2, 182.8],
      [31.1, 172.0],
    ],
    height: 9.6,
    floors: 3,
    arcadeSide: 'front', // 朝南面向西城墙内巷
    bays: 3,
    // 西端内缩 1.25m 严密退让罗池东巷 road#250（含屋檐挑出仍保持 >= 0.4m 净空）；东端内缩 0.65m 严禁碰触 b#8022/b#8020
    trimLeft: 1.25,
    trimRight: 0.65,
    trimFront: 0.20,
    trimBack: 0.15,
    wallMat: 'ybGreyBrick',
    upperMat: 'ybPlaster',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  }),
  Object.freeze({
    id: 'b7958',
    name: '曙光东路双坡骑楼老街坊（b#7958）',
    ring: [
      [-18.1, 251.6],
      [-12.1, 265.2],
      [5.6, 257.3],
      [-0.7, 243.7],
    ],
    height: 9.8,
    floors: 3,
    arcadeSide: 'front', // 朝南偏东面向曙光东路主道 road#103
    bays: 2,
    twinRidge: true,
    // 临曙光东路一侧内缩 0.95m 确保骑楼雨棚与屋檐 100% 退让 road#103（halfWidth=5.5m）
    trimLeft: 0.15,
    trimRight: 0.15,
    trimFront: 0.95,
    trimBack: 0.10,
    wallMat: 'ybGreyBrick',
    upperMat: 'ybWallCream',
    roofMat: 'ybTileDark',
    hasMatouqiang: true,
  }),
]);

// ============================================================================
// 通用几何收集器桶与二维数学辅助
// ============================================================================

function createMaterialBuckets() {
  const map = new Map();
  return {
    get(key) {
      let col = map.get(key);
      if (!col) {
        col = createCollector();
        map.set(key, col);
      }
      return col;
    },
    flushToGroup(group, materialLib, prefix, optsByMat = {}) {
      for (const [key, col] of map.entries()) {
        if (col.isEmpty()) continue;
        const geo = col.toGeometry();
        if (!geo) continue;
        const mat = materialLib.get(key);
        const overrides = optsByMat[key] || {};
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: `${prefix}_${key}`,
          edgeAngle: 26,
          ...overrides,
        });
      }
    },
  };
}

function pointInPolygon2D(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if (((zi > pz) !== (zj > pz)) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToPolygonRing(px, pz, ring) {
  if (!ring || ring.length < 2) return Infinity;
  if (pointInPolygon2D(px, pz, ring)) return 0;
  const closed = [...ring, ring[0]];
  return distToPolyline2D(px, pz, closed);
}

function isNearAnyWall(px, pz, margin = 0.6) {
  for (let i = 0; i < WALL_EXCLUSION_RINGS.length; i++) {
    if (distToPolygonRing(px, pz, WALL_EXCLUSION_RINGS[i]) < margin) {
      return true;
    }
  }
  return false;
}

/**
 * 半平面裁剪二维多边形（保留满足 nx*x + nz*z >= d 的一侧）。
 */
function clipPolygonHalfPlane(ring, nx, nz, d) {
  if (!ring || ring.length < 3) return [];
  const evalPt = (p) => nx * p[0] + nz * p[1] - d;
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const fa = evalPt(a);
    const fb = evalPt(b);
    const inA = fa >= -1e-6;
    const inB = fb >= -1e-6;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const denom = fa - fb;
      if (Math.abs(denom) > 1e-9) {
        const t = fa / denom;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    } else if (!inA && inB) {
      const denom = fa - fb;
      if (Math.abs(denom) > 1e-9) {
        const t = fa / denom;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      out.push(b);
    }
  }
  return ensureCCW(out);
}

/**
 * 依据线段 (a -> b) 与已知保留侧参考点 refPoint，自动确定朝向 refPoint 的单位法线，
 * 并沿该侧外扩 offset 距离构造半平面裁剪多边形（彻底杜绝手算左右法线正负号失误）。
 */
function clipPolygonKeepPointSide(ring, a, b, refPoint, offset) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  let nx = -dz / len;
  let nz = dx / len;
  const sideVal = nx * (refPoint[0] - a[0]) + nz * (refPoint[1] - a[1]);
  if (sideVal < 0) {
    nx = -nx;
    nz = -nz;
  }
  const d = nx * a[0] + nz * a[1] + offset;
  return clipPolygonHalfPlane(ring, nx, nz, d);
}

/**
 * 沿内法线均匀内缩凸/近似凸多边形（用于公园石缘、花池内芯、铺装收边）。
 */
function insetConvexPolygon(ring, inset) {
  const ccw = ensureCCW(ring);
  if (ccw.length < 3 || inset <= 0) return ccw;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < ccw.length; i++) {
    cx += ccw[i][0];
    cz += ccw[i][1];
  }
  const centroid = [cx / ccw.length, cz / ccw.length];
  let cur = ccw;
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i];
    const b = ccw[(i + 1) % ccw.length];
    cur = clipPolygonKeepPointSide(cur, a, b, centroid, inset);
    if (cur.length < 3) return [];
  }
  return cur;
}

/**
 * 检查多边形顶点及边采样是否 100% 避让所有保护道路。
 */
function isPolygonClearOfProtectedRoads(ring, extraMargin = 0.05) {
  if (!ring || ring.length < 3) return false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(2, Math.ceil(len / 1.5));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      if (isInDongmenProtectedRoad(px, pz, extraMargin)) return false;
    }
  }
  return true;
}

/**
 * 压入 100% 实心多面体椭球（用于古榕树浓荫团簇与修剪灌木球，白膜/三渲二双态皆棱角雅致）。
 */
function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, segU = 9, segV = 5) {
  if (!collector || rx <= 0.02 || ry <= 0.02 || rz <= 0.02) return;
  const rings = [];
  for (let v = 1; v < segV; v++) {
    const phi = (v / segV) * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const ring = [];
    for (let u = 0; u < segU; u++) {
      const theta = (u / segU) * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      ring.push([cx + rx * sp * ct, cy + ry * cp, cz + rz * sp * st]);
    }
    rings.push(ring);
  }
  const topPole = [cx, cy + ry, cz];
  const botPole = [cx, cy - ry, cz];

  const firstRing = rings[0];
  const lastRing = rings[rings.length - 1];
  for (let u = 0; u < segU; u++) {
    const un = (u + 1) % segU;
    collector.pushTri(topPole, firstRing[un], firstRing[u], [
      (firstRing[u][0] + firstRing[un][0]) * 0.5 - cx,
      ry,
      (firstRing[u][2] + firstRing[un][2]) * 0.5 - cz,
    ]);
    collector.pushTri(botPole, lastRing[u], lastRing[un], [
      (lastRing[u][0] + lastRing[un][0]) * 0.5 - cx,
      -ry,
      (lastRing[u][2] + lastRing[un][2]) * 0.5 - cz,
    ]);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let u = 0; u < segU; u++) {
      const un = (u + 1) % segU;
      const mx = (rA[u][0] + rA[un][0] + rB[u][0] + rB[un][0]) * 0.25 - cx;
      const my = (rA[u][1] + rA[un][1] + rB[u][1] + rB[un][1]) * 0.25 - cy;
      const mz = (rA[u][2] + rA[un][2] + rB[u][2] + rB[un][2]) * 0.25 - cz;
      collector.pushQuad(rA[u], rA[un], rB[un], rB[u], [mx, my, mz]);
    }
  }
}

/**
 * 将矩形四点轮廓（或近似矩形多边形）解析为精确局部坐标系（长轴沿 +X，深轴沿 +Z）。
 * 保证局部 +Z 朝南侧（+Z 世界方向分量 >= 0，便于统一定义“临街正面/骑楼面”）。
 */
function parseRectFootprint(ring) {
  const ccw = ensureCCW(ring);
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < ccw.length; i++) {
    cx += ccw[i][0];
    cz += ccw[i][1];
  }
  cx /= ccw.length;
  cz /= ccw.length;

  let bestLen = -1;
  let bestAng = 0;
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i];
    const b = ccw[(i + 1) % ccw.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) {
      bestLen = len;
      bestAng = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }

  // makeLocalFrame(cx, cz, yaw):
  //   local +X = (cosY, -sinY), local +Z = (sinY, cosY)
  // 若 bestAng 是边向量角度 (cos(bestAng), sin(bestAng))，则 yaw = -bestAng。
  let yaw = -bestAng;
  // 规范化：确保局部 +Z 方向朝南/东南（vz = cos(yaw) >= 0；若朝北则旋转 PI）
  if (Math.cos(yaw) < -0.05 || (Math.abs(Math.cos(yaw)) <= 0.05 && Math.sin(yaw) < 0)) {
    yaw += Math.PI;
  }

  const tmpFrame = makeLocalFrame(cx, cz, yaw);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < ccw.length; i++) {
    const [lx, lz] = tmpFrame.toLocal(ccw[i][0], ccw[i][1]);
    if (lx < minX) minX = lx;
    if (lx > maxX) maxX = lx;
    if (lz < minZ) minZ = lz;
    if (lz > maxZ) maxZ = lz;
  }

  const midX = (minX + maxX) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;
  const [obbCx, obbCz] = tmpFrame.xz(midX, midZ);
  return {
    cx: obbCx,
    cz: obbCz,
    width: maxX - minX,
    depth: maxZ - minZ,
    yaw,
    frame: makeLocalFrame(obbCx, obbCz, yaw),
  };
}

// ============================================================================
// 1. 子组 1：DongmenForecourtPlaza（明清青石广场 + 文保碑 + 千年古榕树群）
// ============================================================================

/**
 * 精雕标志性《柳州东门城楼》文保石碑（严格对照 15 & 18 实景图）：
 * - 位于城楼左前方 (36.5, 189.2)，朝向 SSE 东门广场（yaw = +0.222 rad）；
 * - 浅灰花岗岩斜面阶梯石基座 + 深炭黑抛光花岗岩宽体矩形文保铭碑 + 顶部微挑石帽；
 * - 纯 3D 立体金框与金字铭线（零照片贴图）+ 两侧修剪低矮绿篱灌木与青石矮围边。
 */
function buildCulturalRelicStele(buckets, plazaY, plazaBaseY, sampleGround) {
  const sx = 36.5;
  const sz = 189.2;
  const yaw = 0.222;
  const F = makeLocalFrame(sx, sz, yaw);
  const baseY = Math.max(plazaY, sampleGround(sx, sz) + 0.08);

  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const darkGranite = buckets.get('cbdScreenDark');
  const mingDark = buckets.get('dmMingBrickDark');
  const goldCol = buckets.get('ybGold');
  const bushDark = buckets.get('ybForestDark');
  const bushMid = buckets.get('ybForestMid');

  // 1) 深埋实心条石基础垫台（向下深埋至 plazaBaseY，零悬空）
  const foundH = baseY + 0.08 - plazaBaseY;
  F.box(stoneWarm, 0, plazaBaseY + foundH * 0.5, 0.08, 2.38, foundH, 1.48);

  // 2) 浅灰阶梯石基座底框（15/18 图标志性宽厚基脚）
  F.box(stoneLight, 0, baseY + 0.14, 0.10, 2.16, 0.16, 1.24);

  // 3) 标志性浅灰斜面梯形石座（15/18 图碑前前倾浅灰斜面基座，100% 实心闭环棱台）
  const pedY0 = baseY + 0.22;
  const pedY1 = baseY + 0.72;
  const botRing = [
    F.xz(-0.98, 0.64),
    F.xz(0.98, 0.64),
    F.xz(0.98, -0.34),
    F.xz(-0.98, -0.34),
  ];
  const topRing = [
    F.xz(-0.90, 0.24),
    F.xz(0.90, 0.24),
    F.xz(0.90, -0.32),
    F.xz(-0.90, -0.32),
  ];
  stoneLight.pushPrism(botRing, pedY0, topRing, pedY1);

  // 斜面石座前侧嵌一条深灰压边装饰线（增强白膜与三渲二近景层次）
  const slopeMidZ = 0.44;
  const slopeMidY = (pedY0 + pedY1) * 0.5;
  const [smx, smz] = F.xz(0, slopeMidZ + 0.025);
  mingDark.pushOrientedBox(smx, slopeMidY, smz, 1.56, 0.34, 0.035, -0.68, yaw, 0);

  // 4) 深炭黑花岗岩文保铭碑主体（15/18 图宽矩形立碑，宽 1.66m × 高 1.22m × 厚 0.26m）
  const steleY0 = pedY1 - 0.02;
  const steleH = 1.22;
  const steleW = 1.66;
  const steleT = 0.26;
  const steleZ = -0.04;
  F.box(darkGranite, 0, steleY0 + steleH * 0.5, steleZ, steleW, steleH, steleT);

  // 碑身微收顶帽与侧缘包边（100% 实心）
  F.box(darkGranite, 0, steleY0 + steleH + 0.045, steleZ, steleW + 0.08, 0.09, steleT + 0.06);
  F.box(mingDark, 0, steleY0 + 0.04, steleZ, steleW + 0.06, 0.08, steleT + 0.05);

  // 5) 碑面纯 3D 金字立体框与「東門城樓」铭文线条（零贴图，紧贴前立面微凸 0.022m）
  const faceZ = steleZ + steleT * 0.5 + 0.014;
  const frameW = steleW - 0.16;
  const frameH = steleH - 0.16;
  const frameCy = steleY0 + steleH * 0.5;
  // 外金框四边
  F.box(goldCol, 0, frameCy + frameH * 0.5, faceZ, frameW, 0.028, 0.024);
  F.box(goldCol, 0, frameCy - frameH * 0.5, faceZ, frameW, 0.028, 0.024);
  F.box(goldCol, -frameW * 0.5, frameCy, faceZ, 0.028, frameH, 0.024);
  F.box(goldCol, frameW * 0.5, frameCy, faceZ, 0.028, frameH, 0.024);

  // 顶部横排大标题立体笔画块（对应《柳州东门城楼》重点文物保护单位大字）
  const titleY = steleY0 + steleH - 0.26;
  const titleXs = [-0.46, -0.23, 0.0, 0.23, 0.46];
  for (let i = 0; i < titleXs.length; i++) {
    const gx = titleXs[i];
    // 每个汉字以立体小篆/楷书横竖笔画骨架呈现，近景精致有辨识度
    F.box(goldCol, gx, titleY + 0.045, faceZ + 0.004, 0.14, 0.024, 0.022);
    F.box(goldCol, gx, titleY, faceZ + 0.004, 0.12, 0.022, 0.022);
    F.box(goldCol, gx, titleY - 0.045, faceZ + 0.004, 0.14, 0.024, 0.022);
    F.box(goldCol, gx, titleY, faceZ + 0.004, 0.024, 0.12, 0.022);
  }
  // 分隔细金横线
  F.box(goldCol, 0, titleY - 0.12, faceZ + 0.002, 1.24, 0.018, 0.018);

  // 下方 5 行规整碑文金字铭线
  for (let row = 0; row < 5; row++) {
    const ry = titleY - 0.22 - row * 0.115;
    const rowLen = row === 4 ? 0.72 : 1.18;
    const offsetX = row === 4 ? -0.23 : 0;
    F.box(goldCol, offsetX, ry, faceZ + 0.002, rowLen, 0.022, 0.016);
  }
  // 右下部落款印章小方框
  F.box(goldCol, 0.48, steleY0 + 0.22, faceZ + 0.004, 0.11, 0.11, 0.020);

  // 6) 碑体左右两侧低矮修剪绿篱灌木与青石矮围栏（严格对照 18 图实景！）
  const shrubSides = [-1.72, 1.72];
  for (let s = 0; s < shrubSides.length; s++) {
    const lx = shrubSides[s];
    const [bx, bz] = F.xz(lx, 0.06);
    const by = Math.max(plazaY, sampleGround(bx, bz) + 0.08);
    // 青石低矮花池围边（深埋至 plazaBaseY）
    const boxH = by + 0.24 - plazaBaseY;
    F.box(stoneWarm, lx, plazaBaseY + boxH * 0.5, 0.06, 1.18, boxH, 0.96);
    F.box(stoneLight, lx, by + 0.26, 0.06, 1.24, 0.06, 1.02);
    F.box(mingDark, lx, by + 0.24, 0.06, 1.04, 0.04, 0.82);

    // 修剪饱满的灌木丛（双色调叠簇，高约 0.85~1.05m，低矮不挡城墙）
    const [c0x, c0z] = F.xz(lx - 0.18, 0.08);
    const [c1x, c1z] = F.xz(lx + 0.20, 0.02);
    const [c2x, c2z] = F.xz(lx, 0.10);
    pushFacetedEllipsoid(bushDark, c0x, by + 0.58, c0z, 0.44, 0.36, 0.40, 8, 4);
    pushFacetedEllipsoid(bushDark, c1x, by + 0.56, c1z, 0.42, 0.34, 0.38, 8, 4);
    pushFacetedEllipsoid(bushMid, c2x, by + 0.72, c2z, 0.46, 0.32, 0.40, 8, 4);
  }
}

/**
 * 构建千年古榕大树 InstancedMesh 原型：
 * - 树干起冠高度 >= 2.95m（即使缩放到 s=0.85，枝下净空仍 >= 2.80m > 2.75m，1.7m 第一人称视野极通透！）；
 * - 基准冠径 ~8.2m（缩放 s ∈ [0.85, 1.28] -> 实际冠径 6.9~10.5m，完美复刻东门广场巨冠古榕！）；
 * - 分层 3 色茂密多簇伞形冠（深绿底层阴影簇 + 中绿丰满主伞冠 + 亮绿向阳顶簇），仅 4 次 DrawCall。
 */
function buildAncientBanyanPrototypes() {
  // 1) 粗壮古榕板根主干 + 5 根粗壮斜伸主枝（深埋至 y=-0.40m 杜绝微坡悬空）
  const trunkCol = createCollector();
  trunkCol.pushCylinder(0, -0.40, 0, 0.68, 0.44, 1.35, 8);
  trunkCol.pushCylinder(0, 0.85, 0, 0.46, 0.34, 2.35, 8);
  // 板根肋条（紧贴主干 0.75m 半径内，强化古榕沧桑感）
  const buttressAngles = [0.2, 1.5, 2.7, 4.1, 5.3];
  for (let i = 0; i < buttressAngles.length; i++) {
    const a = buttressAngles[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    trunkCol.pushTube([ca * 0.62, -0.30, sa * 0.62], [ca * 0.24, 1.35, sa * 0.24], 0.16, 5, { r1: 0.11 });
  }
  // 5 根粗大斜伸古榕主枝（自 y=2.72m 以上分叉外展，严保枝下净空 >= 2.75m）
  const boughs = [
    [[0, 2.74, 0], [1.85, 3.88, 0.72], 0.16, 0.085],
    [[0, 2.80, 0], [-1.78, 3.94, 0.82], 0.16, 0.085],
    [[0, 2.76, 0], [0.58, 3.96, -1.82], 0.15, 0.08],
    [[0, 2.82, 0], [-1.18, 3.90, -1.48], 0.15, 0.08],
    [[0, 2.88, 0], [0.16, 4.42, 0.18], 0.17, 0.095],
  ];
  for (const [p0, p1, r0, r1] of boughs) {
    trunkCol.pushTube(p0, p1, r0, 6, { r1 });
  }
  // 高位微垂气生根须（止于 y=2.92m 以上，绝不挡 1.7m 人行视廊）
  trunkCol.pushTube([1.15, 3.65, 0.45], [1.20, 2.95, 0.48], 0.042, 5, { r1: 0.022 });
  trunkCol.pushTube([-1.10, 3.70, 0.50], [-1.14, 2.98, 0.54], 0.042, 5, { r1: 0.022 });
  trunkCol.pushTube([0.36, 3.68, -1.12], [0.40, 2.95, -1.16], 0.040, 5, { r1: 0.020 });

  // 2) 深绿底荫多簇冠（底部最低点 >= 3.35m，即使 s=0.88 时也 >= 2.95m；基准外径 ~7.6m）
  const darkCol = createCollector();
  pushFacetedEllipsoid(darkCol, 0.0, 4.92, 0.0, 3.05, 1.48, 2.95, 10, 5);
  pushFacetedEllipsoid(darkCol, 1.92, 4.66, 0.82, 1.78, 1.22, 1.70, 9, 4);
  pushFacetedEllipsoid(darkCol, -1.86, 4.70, 0.88, 1.82, 1.24, 1.72, 9, 4);
  pushFacetedEllipsoid(darkCol, 0.58, 4.68, -1.88, 1.74, 1.22, 1.66, 9, 4);
  pushFacetedEllipsoid(darkCol, -1.36, 4.74, -1.50, 1.70, 1.18, 1.64, 9, 4);

  // 3) 中绿丰满主伞冠簇（宽展伞冠基准直径 ~7.6m，配合 s∈[0.88, 1.30] -> 真实冠径 6.7~9.9m！）
  const midCol = createCollector();
  pushFacetedEllipsoid(midCol, 0.12, 5.68, -0.08, 2.82, 1.50, 2.70, 10, 5);
  pushFacetedEllipsoid(midCol, 2.10, 5.20, 0.48, 1.68, 1.16, 1.60, 9, 4);
  pushFacetedEllipsoid(midCol, -2.02, 5.26, 0.38, 1.72, 1.18, 1.62, 9, 4);
  pushFacetedEllipsoid(midCol, 0.22, 5.30, 1.85, 1.66, 1.14, 1.58, 9, 4);
  pushFacetedEllipsoid(midCol, -0.56, 5.34, -1.78, 1.68, 1.16, 1.60, 9, 4);

  // 4) 亮绿受光顶冠团簇（顶部约 y=7.4m，宫崎骏云团层次）
  const lightCol = createCollector();
  pushFacetedEllipsoid(lightCol, 0.30, 6.58, 0.24, 1.88, 1.08, 1.78, 9, 4);
  pushFacetedEllipsoid(lightCol, -1.25, 6.20, -0.70, 1.45, 0.92, 1.38, 8, 4);
  pushFacetedEllipsoid(lightCol, 1.32, 6.14, -0.56, 1.38, 0.88, 1.32, 8, 4);
  pushFacetedEllipsoid(lightCol, -0.22, 6.08, 1.28, 1.36, 0.86, 1.30, 8, 4);

  return {
    trunkGeo: trunkCol.toGeometry(),
    darkGeo: darkCol.toGeometry(),
    midGeo: midCol.toGeometry(),
    lightGeo: lightCol.toGeometry(),
  };
}

/**
 * 构建古典宫灯柱原型（青石须弥座 + 暗红漆柱 + 雀替灯臂 + 青瓦攒尖小帽 + 六角宫灯 + 金宝顶）。
 */
function buildPalaceLampPrototypes() {
  const stoneCol = createCollector();
  const poleCol = createCollector();
  const tileCol = createCollector();
  const lanternCol = createCollector();
  const goldCol = createCollector();

  // 青石基座（深埋 -0.18m）
  stoneCol.pushBox(0, 0.14, 0, 0.56, 0.64, 0.56, 0);
  stoneCol.pushBox(0, 0.52, 0, 0.44, 0.14, 0.44, 0);

  // 深木/古铜灯杆
  poleCol.pushCylinder(0, 0.58, 0, 0.085, 0.062, 2.95, 8);
  poleCol.pushBox(0, 3.10, 0, 0.52, 0.07, 0.08, 0);
  poleCol.pushBox(0, 3.10, 0, 0.08, 0.07, 0.52, 0);
  // 宫灯托盘与四角细柱框
  poleCol.pushBox(0, 3.48, 0, 0.36, 0.06, 0.36, 0);
  poleCol.pushBox(0, 4.02, 0, 0.40, 0.06, 0.40, 0);

  // 六角红宫灯芯
  lanternCol.pushCylinder(0, 3.51, 0, 0.16, 0.19, 0.50, 6);

  // 青瓦小攒尖灯帽（100% 实心）
  tileCol.pushCylinder(0, 4.04, 0, 0.36, 0.08, 0.22, 6);
  tileCol.pushCylinder(0, 4.00, 0, 0.38, 0.36, 0.05, 6);

  // 金色葫芦宝顶
  goldCol.pushCylinder(0, 4.26, 0, 0.065, 0.015, 0.16, 8);

  return {
    stoneGeo: stoneCol.toGeometry(),
    poleGeo: poleCol.toGeometry(),
    tileGeo: tileCol.toGeometry(),
    lanternGeo: lanternCol.toGeometry(),
    goldGeo: goldCol.toGeometry(),
  };
}

/**
 * 构建青石与实木休憩长椅原型（雕石椅脚 + 实木条板座面与靠背 + 暗铁连接件）。
 */
function buildPlazaBenchPrototypes() {
  const stoneCol = createCollector();
  const woodCol = createCollector();
  const metalCol = createCollector();

  // 双石墩脚（下延 -0.10m 严密落座）
  stoneCol.pushBox(-0.74, 0.16, 0, 0.18, 0.52, 0.54, 0);
  stoneCol.pushBox(0.74, 0.16, 0, 0.18, 0.52, 0.54, 0);
  stoneCol.pushBox(-0.74, 0.02, 0, 0.24, 0.10, 0.60, 0);
  stoneCol.pushBox(0.74, 0.02, 0, 0.24, 0.10, 0.60, 0);

  // 实木座板（3 条）+ 靠背板（2 条）
  woodCol.pushBox(0, 0.45, -0.14, 1.92, 0.055, 0.13, 0);
  woodCol.pushBox(0, 0.45, 0.01, 1.92, 0.055, 0.13, 0);
  woodCol.pushBox(0, 0.45, 0.16, 1.92, 0.055, 0.13, 0);
  woodCol.pushOrientedBox(0, 0.68, -0.25, 1.92, 0.12, 0.045, -0.18, 0, 0);
  woodCol.pushOrientedBox(0, 0.84, -0.28, 1.92, 0.12, 0.045, -0.18, 0, 0);

  // 暗色铸铁靠背斜撑与扶手框
  metalCol.pushOrientedBox(-0.74, 0.66, -0.23, 0.045, 0.48, 0.045, -0.18, 0, 0);
  metalCol.pushOrientedBox(0.74, 0.66, -0.23, 0.045, 0.48, 0.045, -0.18, 0, 0);
  metalCol.pushBox(0, 0.40, 0, 1.50, 0.04, 0.06, 0);

  return {
    stoneGeo: stoneCol.toGeometry(),
    woodGeo: woodCol.toGeometry(),
    metalGeo: metalCol.toGeometry(),
  };
}

/**
 * 构建子组 1：`DongmenForecourtPlaza`（明清青石广场 + 文保碑 + 千年古榕树群 + 花池长椅宫灯）。
 */
function buildDongmenForecourtPlaza(datums, sampleGround, materialLib) {
  const group = new THREE.Group();
  group.name = 'DongmenForecourtPlaza';

  const plazaY = datums.plazaY; // -2.00m
  const plazaBaseY = Math.min(plazaY - 0.45, -2.45); // 实心底座深埋 -2.45m
  const buckets = createMaterialBuckets();

  const stoneWarm = buckets.get('ybStoneWarm');
  const stoneLight = buckets.get('ybStoneLight');
  const greyBrick = buckets.get('ybGreyBrick');
  const parkGreen = buckets.get('parkTerrace');
  const bushDark = buckets.get('ybForestDark');
  const bushMid = buckets.get('ybForestMid');
  const flowerCol = buckets.get('cbdFlower');

  // 地形自适应微抬函数：东部平坦区严格取 plazaY = -2.00m，西侧缓坡自然贴地 +0.08m 绝不穿地
  const forecourtTopY = (x, z) => Math.max(plazaY, sampleGround(x, z) + 0.08);

  // ------------------------------------------------------------------
  // 1.1 明清青石大广场铺装（三大片区精确避让 road#1377 / road#543 / road#7 / road#103）
  // ------------------------------------------------------------------
  // 保护道路参考线段：
  const r1377_p0 = [83.0, 193.2];
  const r1377_p1 = [43.4, 218.0];
  const r1377_p2 = [42.1, 237.6];
  const r1377_p3 = [20.9, 255.6];
  const r543_p0 = [64.2, 103.5];
  const r543_p1 = [90.8, 228.8];
  const r7_p0 = [133.1, 248.7];
  const r7_p1 = [88.7, 278.9];
  const r7_p2 = [49.2, 311.1];
  const r103_p0 = [20.9, 255.6];
  const r103_p1 = [-48.2, 292.3];

  // (a) 城楼北前场（东门城楼正门拱洞前明清青石内广场，严格位于 road#1377 北侧 >= 2.25m）
  let northCourtyard = ensureCCW([
    [30.5, 184.8],
    [55.8, 182.6],
    [60.2, 194.2],
    [57.8, 202.0],
    [45.5, 213.5],
    [31.8, 213.5],
    [30.2, 196.0],
  ]);
  northCourtyard = clipPolygonKeepPointSide(northCourtyard, r1377_p0, r1377_p1, [45.0, 192.0], 2.25);
  if (northCourtyard.length >= 3 && isPolygonClearOfProtectedRoads(northCourtyard, 0.15)) {
    stoneWarm.pushExtrudedPolygon(northCourtyard, plazaBaseY, plazaY, {
      topYFn: forecourtTopY,
    });
  }

  // (b) 东城墙外侧前场青石过渡块（东城墙 b#8038 以东、文惠路 road#543 以西、road#1377 以北）
  let eastPocket = ensureCCW([
    [59.8, 184.5],
    [77.5, 184.5],
    [78.5, 194.5],
    [66.0, 202.0],
    [60.5, 196.5],
  ]);
  eastPocket = clipPolygonKeepPointSide(eastPocket, r543_p0, r543_p1, [65.0, 190.0], 5.10);
  eastPocket = clipPolygonKeepPointSide(eastPocket, r1377_p0, r1377_p1, [65.0, 190.0], 2.25);
  if (eastPocket.length >= 3 && isPolygonClearOfProtectedRoads(eastPocket, 0.15)) {
    stoneWarm.pushExtrudedPolygon(eastPocket, plazaBaseY, plazaY, {
      topYFn: forecourtTopY,
    });
  }

  // (c) 东门南文化大广场（位于 road#1377 以南、文惠路 road#543 以西、滨江东路 road#7 以北，覆盖 X∈[30,88], Z∈[204,291]）
  // 块 c1：东南主广场 + park#312 底座（位于 road#1377 段0 南侧 & 段1 东侧，X∈[44, 88], Z∈[202, 291]）
  let southEastPlaza = ensureCCW([
    [45.5, 217.0],
    [83.0, 195.0],
    [89.8, 256.0],
    [89.5, 274.0],
    [64.5, 292.0],
    [45.0, 292.0],
    [44.0, 239.0],
  ]);
  const seRef = [62.0, 248.0];
  southEastPlaza = clipPolygonKeepPointSide(southEastPlaza, r1377_p0, r1377_p1, seRef, 2.25);
  southEastPlaza = clipPolygonKeepPointSide(southEastPlaza, r1377_p1, r1377_p2, seRef, 2.25);
  southEastPlaza = clipPolygonKeepPointSide(southEastPlaza, r543_p0, r543_p1, seRef, 5.10);
  southEastPlaza = clipPolygonKeepPointSide(southEastPlaza, r7_p1, r7_p2, seRef, 6.10);
  southEastPlaza = clipPolygonKeepPointSide(southEastPlaza, r7_p0, r7_p1, seRef, 6.10);

  if (southEastPlaza.length >= 3 && isPolygonClearOfProtectedRoads(southEastPlaza, 0.15)) {
    stoneWarm.pushExtrudedPolygon(southEastPlaza, plazaBaseY, plazaY, {
      topYFn: forecourtTopY,
    });
  }

  // 块 c2：西南古榕广场延续块（位于 road#1377 段2 南侧、块 c1 西侧、曙光东路 road#103 以东、滨江东路 road#7 以北）
  let southWestPlaza = ensureCCW([
    [30.0, 250.0],
    [44.5, 238.5],
    [45.5, 292.0],
    [30.0, 292.0],
  ]);
  const swRef = [38.0, 272.0];
  southWestPlaza = clipPolygonKeepPointSide(southWestPlaza, r1377_p2, r1377_p3, swRef, 2.25);
  southWestPlaza = clipPolygonKeepPointSide(southWestPlaza, r103_p0, r103_p1, swRef, 6.10);
  southWestPlaza = clipPolygonKeepPointSide(southWestPlaza, r7_p1, r7_p2, swRef, 6.10);
  // 严格止于 X <= 44.30 与块 c1 齐缝相接防共面 Z-fighting
  southWestPlaza = clipPolygonHalfPlane(southWestPlaza, -1, 0, -44.30);

  if (southWestPlaza.length >= 3 && isPolygonClearOfProtectedRoads(southWestPlaza, 0.15)) {
    stoneWarm.pushExtrudedPolygon(southWestPlaza, plazaBaseY, plazaY, {
      topYFn: forecourtTopY,
    });
  }

  // (d) 城楼正门中轴明清青石礼仪拼花毯（紧接城楼拱洞向南展开，微凸 +0.015m 杜绝闪面）
  const gateAxisFrame = makeLocalFrame(47.2, 185.2, 0.222);
  for (let row = 0; row < 4; row++) {
    const lz = 2.0 + row * 3.6;
    const [cx, cz] = gateAxisFrame.xz(0, lz);
    if (isInDongmenProtectedRoad(cx, cz, 1.8)) continue;
    const ySurf = forecourtTopY(cx, cz);
    // 浅青石板块
    gateAxisFrame.box(stoneLight, 0, ySurf + 0.008, lz, 5.2, 0.016, 3.1);
    // 深灰青砖镶边条
    gateAxisFrame.box(greyBrick, -2.75, ySurf + 0.010, lz, 0.26, 0.020, 3.3);
    gateAxisFrame.box(greyBrick, 2.75, ySurf + 0.010, lz, 0.26, 0.020, 3.3);
  }

  // (e) 南开阔广场明清青石几何方格拼花（位于 X∈[46, 61], Z∈[225, 272] 的开阔石场区）
  const sqPanels = [
    { cx: 52.8, cz: 234.0, w: 9.2, d: 11.0, yaw: 0.12 },
    { cx: 52.5, cz: 249.0, w: 9.6, d: 12.0, yaw: 0.12 },
    { cx: 49.5, cz: 265.0, w: 10.5, d: 11.0, yaw: 0.12 },
  ];
  for (const sp of sqPanels) {
    if (isInDongmenProtectedRoad(sp.cx, sp.cz, 4.8)) continue;
    const sy = forecourtTopY(sp.cx, sp.cz);
    stoneLight.pushBox(sp.cx, sy + 0.008, sp.cz, sp.w, 0.016, sp.d, sp.yaw);
    // 四周暗石镶框线
    const sf = makeLocalFrame(sp.cx, sp.cz, sp.yaw);
    sf.box(greyBrick, 0, sy + 0.010, sp.d * 0.5 + 0.14, sp.w + 0.56, 0.020, 0.26);
    sf.box(greyBrick, 0, sy + 0.010, -(sp.d * 0.5 + 0.14), sp.w + 0.56, 0.020, 0.26);
    sf.box(greyBrick, sp.w * 0.5 + 0.14, sy + 0.010, 0, 0.26, 0.020, sp.d);
    sf.box(greyBrick, -(sp.w * 0.5 + 0.14), sy + 0.010, 0, 0.26, 0.020, sp.d);
  }

  // (f) park#312 千年古榕绿地微抬青石围边草坪台（紧贴实测 11 点 park#312 轮廓并严密避让道路）
  let parkCurbRing = ensureCCW(PARK_312_RING);
  const p312Ref = [74.0, 250.0];
  parkCurbRing = clipPolygonKeepPointSide(parkCurbRing, r543_p0, r543_p1, p312Ref, 5.20);
  parkCurbRing = clipPolygonKeepPointSide(parkCurbRing, r7_p1, r7_p2, p312Ref, 6.20);
  parkCurbRing = clipPolygonKeepPointSide(parkCurbRing, r7_p0, r7_p1, p312Ref, 6.20);
  parkCurbRing = clipPolygonKeepPointSide(parkCurbRing, r1377_p0, r1377_p1, p312Ref, 2.50);

  if (parkCurbRing.length >= 3 && isPolygonClearOfProtectedRoads(parkCurbRing, 0.15)) {
    // 外圈宽青石树坛压顶围台 (+0.16m)
    stoneLight.pushExtrudedPolygon(parkCurbRing, plazaBaseY, plazaY + 0.16);
    // 内圈绿地台地（内缩 0.42m，高出石缘 +0.02m 形成清晰青石绿岛）
    const parkLawnRing = insetConvexPolygon(parkCurbRing, 0.42);
    if (parkLawnRing.length >= 3) {
      parkGreen.pushExtrudedPolygon(parkLawnRing, plazaY + 0.02, plazaY + 0.19);
    }
  }

  // ------------------------------------------------------------------
  // 1.2 标志性《柳州东门城楼》文保石碑（严格对照 15 & 18 图）
  // ------------------------------------------------------------------
  buildCulturalRelicStele(buckets, plazaY, plazaBaseY, sampleGround);

  // ------------------------------------------------------------------
  // 1.3 广场青石矮花池（5 座，全避让保护道路与城楼正面主视廊）
  // ------------------------------------------------------------------
  const planterSpecs = [
    // 南广场西侧沿边（面向开阔青石场）
    { x: 46.8, z: 224.5, w: 3.4, d: 1.5, yaw: 0.08 },
    { x: 46.2, z: 243.5, w: 3.6, d: 1.5, yaw: 0.08 },
    { x: 43.2, z: 256.5, w: 3.8, d: 1.6, yaw: 0.52 },
    // 城楼前场西边缘（远离视廊 X∈[34,58]）
    { x: 32.6, z: 196.5, w: 2.8, d: 1.3, yaw: 0.22 },
    // 东墙外前场北侧过渡花池
    { x: 66.2, z: 187.5, w: 3.2, d: 1.4, yaw: 0.22 },
  ];
  for (const pl of planterSpecs) {
    if (isInDongmenProtectedRoad(pl.x, pl.z, 2.2)) continue;
    if (isNearAnyWall(pl.x, pl.z, 1.2)) continue;
    const py = forecourtTopY(pl.x, pl.z);
    const pf = makeLocalFrame(pl.x, pl.z, pl.yaw);
    const bodyH = py + 0.46 - plazaBaseY;
    pf.box(greyBrick, 0, plazaBaseY + bodyH * 0.5, 0, pl.w, bodyH, pl.d);
    pf.box(stoneLight, 0, py + 0.49, 0, pl.w + 0.14, 0.08, pl.d + 0.14);
    pf.box(parkGreen, 0, py + 0.48, 0, pl.w - 0.24, 0.04, pl.d - 0.24);
    // 花池内修剪常绿灌木与点缀花丛（高仅 0.75m，不挡人行视线）
    const shrubCount = Math.max(2, Math.floor(pl.w / 1.05));
    for (let k = 0; k < shrubCount; k++) {
      const lx = -pl.w * 0.34 + (k / Math.max(1, shrubCount - 1)) * (pl.w * 0.68);
      const [fx, fz] = pf.xz(lx, 0);
      pushFacetedEllipsoid(k % 2 === 0 ? bushDark : bushMid, fx, py + 0.72, fz, 0.46, 0.30, 0.42, 8, 4);
      if (k === Math.floor(shrubCount / 2)) {
        pushFacetedEllipsoid(flowerCol, fx, py + 0.94, fz, 0.26, 0.16, 0.24, 7, 3);
      }
    }
  }

  // ------------------------------------------------------------------
  // 1.4 广场东南/西南标志性千年古榕大树群（28 株，InstancedMesh 4 DrawCall）
  // 严守：
  //  - 冠径 6.5~10.5m（s ∈ [0.85, 1.28]），枝下起冠 >= 2.75m；
  //  - 100% 留空城楼正门主视线走廊 X∈[34,58], Z∈[184,212]（连树冠边缘亦绝不侵入！）；
  //  - 100% 避让所有 6 条 DONGMEN_PROTECTED_ROADS 与古城墙！
  // ------------------------------------------------------------------
  const banyanCandidates = [
    // A. park#312 东南核心千年古榕密林（20 株，紧扣 arcgis-07 与 16 图东南浓荫大林）
    { x: 67.2, z: 218.5, s: 1.02, rot: 0.4, inPark: true },
    { x: 74.5, z: 217.5, s: 1.08, rot: 1.7, inPark: true },
    { x: 65.8, z: 226.8, s: 1.16, rot: 2.5, inPark: true },
    { x: 73.2, z: 225.5, s: 1.22, rot: 0.9, inPark: true },
    { x: 79.2, z: 225.2, s: 0.96, rot: 3.1, inPark: true },
    { x: 68.4, z: 235.2, s: 1.26, rot: 1.2, inPark: true },
    { x: 76.0, z: 234.0, s: 1.18, rot: 4.0, inPark: true },
    { x: 82.2, z: 236.5, s: 1.04, rot: 2.2, inPark: true },
    { x: 70.6, z: 244.0, s: 1.28, rot: 0.6, inPark: true },
    { x: 78.4, z: 243.2, s: 1.20, rot: 3.6, inPark: true },
    { x: 84.5, z: 246.0, s: 1.06, rot: 5.1, inPark: true },
    { x: 72.2, z: 253.0, s: 1.25, rot: 1.9, inPark: true },
    { x: 80.2, z: 252.5, s: 1.18, rot: 4.5, inPark: true },
    { x: 85.8, z: 256.8, s: 1.08, rot: 0.3, inPark: true },
    { x: 67.5, z: 263.5, s: 1.26, rot: 2.8, inPark: true },
    { x: 75.8, z: 262.0, s: 1.24, rot: 5.4, inPark: true },
    { x: 83.2, z: 264.8, s: 1.12, rot: 1.1, inPark: true },
    { x: 61.2, z: 272.5, s: 1.28, rot: 3.4, inPark: true },
    { x: 70.0, z: 271.2, s: 1.20, rot: 0.8, inPark: true },
    { x: 56.8, z: 281.5, s: 1.18, rot: 4.8, inPark: true },

    // B. 广场西南临滨江东路标志性千年古榕团（6 株，精准还原 arcgis-07 底部中央巨型古榕林！）
    { x: 47.8, z: 277.5, s: 1.24, rot: 1.4, inPark: false },
    { x: 40.5, z: 272.0, s: 1.28, rot: 3.9, inPark: false },
    { x: 35.8, z: 263.8, s: 1.16, rot: 0.5, inPark: false },
    { x: 42.5, z: 282.5, s: 1.14, rot: 2.6, inPark: false },
    { x: 35.2, z: 278.5, s: 1.18, rot: 5.0, inPark: false },
    { x: 52.8, z: 286.8, s: 1.04, rot: 2.1, inPark: false },

    // C. 东城墙外侧与西南城墙外缘衬景大古榕（2 株，严格在主视廊 X∈[34,58], Z∈[184,212] 之外！）
    { x: 69.2, z: 192.2, s: 0.94, rot: 1.5, inPark: false },
    { x: 56.5, z: 221.2, s: 0.90, rot: 4.2, inPark: false },
  ];

  const banyanProtos = buildAncientBanyanPrototypes();
  const banyanTransforms = [];

  for (const t of banyanCandidates) {
    // 1) 道路净空硬校验（树干距所有保护道路边缘 >= 1.5m）
    if (isInDongmenProtectedRoad(t.x, t.z, 1.5)) continue;
    // 2) 城楼与古城墙防碰撞硬校验
    if (isNearAnyWall(t.x, t.z, 2.2)) continue;
    // 3) 城楼正门拱洞主视线走廊硬校验（含树冠最大水平半径 4.2*s 绝不侵入走廊！）
    const crownRadius = 4.25 * t.s;
    const inSightCorridor =
      t.x + crownRadius > GATE_SIGHTLINE_CORRIDOR.minX &&
      t.x - crownRadius < GATE_SIGHTLINE_CORRIDOR.maxX &&
      t.z + crownRadius > GATE_SIGHTLINE_CORRIDOR.minZ &&
      t.z - crownRadius < GATE_SIGHTLINE_CORRIDOR.maxZ;
    if (inSightCorridor) continue;

    const ty = t.inPark ? plazaY + 0.18 : forecourtTopY(t.x, t.z);
    banyanTransforms.push({
      x: t.x,
      y: ty,
      z: t.z,
      rotY: t.rot,
      sx: t.s,
      sy: t.s,
      sz: t.s,
    });

    // 非绿地草坪内的广场古榕配青石八角树池围台（深埋防悬空）
    if (!t.inPark) {
      const wellH = ty + 0.24 - plazaBaseY;
      stoneWarm.pushCylinder(t.x, plazaBaseY, t.z, 1.48, 1.42, wellH, 8);
      stoneLight.pushCylinder(t.x, ty + 0.22, t.z, 1.52, 1.52, 0.08, 8);
      parkGreen.pushCylinder(t.x, ty + 0.24, t.z, 1.22, 1.22, 0.05, 8);
    }
  }

  createInstancedProps(banyanProtos.trunkGeo, materialLib.get('ybTimberDark'), banyanTransforms, 'DongmenBanyanTrunks', {
    group,
  });
  createInstancedProps(banyanProtos.darkGeo, materialLib.get('ybForestDark'), banyanTransforms, 'DongmenBanyanCanopyDark', {
    group,
  });
  createInstancedProps(banyanProtos.midGeo, materialLib.get('ybForestMid'), banyanTransforms, 'DongmenBanyanCanopyMid', {
    group,
  });
  createInstancedProps(banyanProtos.lightGeo, materialLib.get('fqFoliage'), banyanTransforms, 'DongmenBanyanCanopyLight', {
    group,
  });

  // ------------------------------------------------------------------
  // 1.5 石木休憩长椅与古典宫灯柱（全避让 6 条保护道路与城楼门洞轴线）
  // ------------------------------------------------------------------
  const benchCandidates = [
    { x: 47.0, z: 229.8, rotY: Math.PI * 0.5 },
    { x: 46.8, z: 237.5, rotY: Math.PI * 0.5 },
    { x: 46.0, z: 249.2, rotY: Math.PI * 0.5 },
    { x: 59.5, z: 233.5, rotY: -Math.PI * 0.5 },
    { x: 59.8, z: 245.5, rotY: -Math.PI * 0.5 },
    { x: 59.2, z: 256.8, rotY: -Math.PI * 0.5 },
    { x: 54.5, z: 270.8, rotY: 2.55 },
    { x: 45.2, z: 263.2, rotY: 0.58 },
    { x: 39.2, z: 256.0, rotY: -0.65 },
    { x: 33.2, z: 192.5, rotY: 1.72 },
    { x: 51.0, z: 195.6, rotY: -1.35 },
    { x: 64.5, z: 191.5, rotY: -1.20 },
  ];
  const benchMats = [];
  for (const b of benchCandidates) {
    if (isInDongmenProtectedRoad(b.x, b.z, 1.6)) continue;
    if (isNearAnyWall(b.x, b.z, 1.1)) continue;
    benchMats.push({ x: b.x, y: forecourtTopY(b.x, b.z), z: b.z, rotY: b.rotY });
  }
  addBenchRow(group, benchMats, 0.478, 1.92, '东门广场长椅');
  const benchProtos = buildPlazaBenchPrototypes();
  createInstancedProps(benchProtos.stoneGeo, materialLib.get('ybStoneWarm'), benchMats, 'DongmenBenchStone', { group });
  createInstancedProps(benchProtos.woodGeo, materialLib.get('fqWood'), benchMats, 'DongmenBenchWood', { group });
  createInstancedProps(benchProtos.metalGeo, materialLib.get('fqMetalDark'), benchMats, 'DongmenBenchMetal', { group });

  const lampCandidates = [
    // 城楼前场四角（对称衬托城楼，避让拱洞、文保碑与东墙登城石阶 [53.3..58.8, 180.3..196.7]）
    { x: 33.4, z: 187.8 },
    { x: 51.6, z: 187.4 },
    { x: 34.2, z: 201.5 },
    { x: 51.8, z: 199.4 },
    // 东墙外前场
    { x: 63.5, z: 186.5 },
    { x: 72.5, z: 188.0 },
    // 南开阔广场周边礼仪宫灯阵
    { x: 47.2, z: 221.2 },
    { x: 59.5, z: 224.8 },
    { x: 46.5, z: 233.6 },
    { x: 60.2, z: 239.5 },
    { x: 45.8, z: 246.2 },
    { x: 59.8, z: 251.5 },
    { x: 41.2, z: 259.5 },
    { x: 55.8, z: 266.2 },
    { x: 48.2, z: 272.0 },
    { x: 37.8, z: 268.5 },
  ];
  const lampMats = [];
  for (const lp of lampCandidates) {
    if (isInDongmenProtectedRoad(lp.x, lp.z, 1.4)) continue;
    if (isNearAnyWall(lp.x, lp.z, 1.0)) continue;
    lampMats.push({ x: lp.x, y: forecourtTopY(lp.x, lp.z), z: lp.z, rotY: 0.222 });
  }
  const lampProtos = buildPalaceLampPrototypes();
  createInstancedProps(lampProtos.stoneGeo, materialLib.get('ybStoneWarm'), lampMats, 'DongmenLampStone', { group });
  createInstancedProps(lampProtos.poleGeo, materialLib.get('ybTimberDark'), lampMats, 'DongmenLampPole', { group });
  createInstancedProps(lampProtos.tileGeo, materialLib.get('ybTileDark'), lampMats, 'DongmenLampRoof', { group });
  createInstancedProps(lampProtos.lanternGeo, materialLib.get('ybLanternRed'), lampMats, 'DongmenLampLantern', {
    group,
    castShadow: false,
  });
  createInstancedProps(lampProtos.goldGeo, materialLib.get('ybGold'), lampMats, 'DongmenLampGold', {
    group,
    castShadow: false,
  });

  buckets.flushToGroup(group, materialLib, 'DongmenPlaza', {
    ybStoneWarm: { edgeAngle: 32 },
    ybStoneLight: { edgeAngle: 28 },
    parkTerrace: { edgeAngle: 38, castShadow: false },
    ybGold: { edgeAngle: 40, castShadow: false },
  });

  return group;
}

// ============================================================================
// 2. 子组 2：DongmenOldTownQuarter（排斥区西侧 4 栋老城青瓦民居 + 老街青石巷）
// ============================================================================

/**
 * 精雕单栋明清/岭南老城青灰砖墙 + 深炭青瓦双坡挑檐屋顶 + 木格窗 + 底层商铺骑楼雨棚民居单元。
 */
function emitOldTownHouseBay(buckets, cx, cz, width, depth, yaw, baseY, floorY, height, opts = {}) {
  const F = makeLocalFrame(cx, cz, yaw);
  const wallCol = buckets.get(opts.wallMat || 'ybGreyBrick');
  const upperCol = buckets.get(opts.upperMat || 'ybPlaster');
  const tileCol = buckets.get(opts.roofMat || 'ybTileDark');
  const ridgeCol = buckets.get('ybRidgeWhite');
  const timberDark = buckets.get('ybTimberDark');
  const timberRed = buckets.get('ybTimberRed');
  const stoneWarm = buckets.get('ybStoneWarm');
  const stoneLight = buckets.get('ybStoneLight');
  const glassCol = buckets.get('cbdBubugaoCrystalGlass');
  const goldCol = buckets.get('ybGold');

  const floors = opts.floors ?? 2;
  const gFloorH = Math.min(3.55, Math.max(2.95, height * (floors >= 3 ? 0.36 : 0.45)));
  const eaveY = floorY + height - 1.65;
  const ridgeH = Math.min(2.45, Math.max(1.45, depth * 0.24));
  const hw = width * 0.5;
  const hd = depth * 0.5;

  // 1) 深埋条石基础台基（从 baseY = minY - 1.5m 升至 floorY + 0.36m，杜绝任何坡地悬空）
  const plinthTopY = floorY + 0.36;
  const plinthH = Math.max(0.5, plinthTopY - baseY);
  F.box(stoneWarm, 0, baseY + plinthH * 0.5, 0, width + 0.14, plinthH, depth + 0.14);
  F.box(stoneLight, 0, plinthTopY + 0.04, 0, width + 0.20, 0.08, depth + 0.20);

  // 2) 底层商铺骑楼（前立面 +Z 侧内退 1.45m 形成真三维可穿行骑楼柱廊，其余三面实心青灰砖墙）
  const arcadeDepth = Math.min(1.55, depth * 0.24);
  const gCoreDepth = Math.max(2.0, depth - arcadeDepth);
  const gCoreCenterZ = -arcadeDepth * 0.5;
  const gWallY0 = plinthTopY;
  const gWallH = Math.max(2.2, gFloorH - 0.36);

  // 底层主砖墙核（100% 实心封闭）
  F.box(wallCol, 0, gWallY0 + gWallH * 0.5, gCoreCenterZ, width, gWallH, gCoreDepth);

  // 底层骑楼前檐朱/暗木圆柱（立于 +hd - 0.24 处）+ 柱础石 + 骑楼额枋 + 商铺木门扇
  const colZ = hd - 0.26;
  const colSpans = Math.max(2, Math.round(width / 3.4));
  for (let i = 0; i <= colSpans; i++) {
    const lx = -hw + 0.28 + (i / colSpans) * (width - 0.56);
    // 柱础石墩
    F.box(stoneLight, lx, gWallY0 + 0.14, colZ, 0.34, 0.28, 0.34);
    // 暗红/深木方圆柱身
    F.cyl(timberDark, lx, gWallY0 + 0.26, colZ, 0.13, 0.115, gWallH - 0.26, 8);
    // 骑楼侧向挑梁连回主墙
    F.box(timberDark, lx, gWallY0 + gWallH - 0.14, colZ - arcadeDepth * 0.5, 0.16, 0.22, arcadeDepth);
  }
  // 骑楼横梁额枋与实心骑楼底顶板（仰视零透空！）
  F.box(timberDark, 0, gWallY0 + gWallH - 0.14, colZ, width - 0.24, 0.26, 0.24);
  F.box(timberRed, 0, gWallY0 + gWallH - 0.34, colZ + 0.04, width - 0.60, 0.16, 0.08);
  F.box(stoneWarm, 0, floorY + gFloorH - 0.12, hd - arcadeDepth * 0.5, width, 0.24, arcadeDepth + 0.10);

  // 底层内收商铺传统木排门与玻璃橱窗（位于 +gCoreCenterZ + gCoreDepth/2）
  const shopFaceZ = hd - arcadeDepth;
  for (let i = 0; i < colSpans; i++) {
    const segW = (width - 0.6) / colSpans;
    const lx = -hw + 0.3 + (i + 0.5) * segW;
    const doorW = Math.min(2.1, segW * 0.72);
    const doorH = Math.min(2.35, gWallH - 0.45);
    F.box(timberDark, lx, gWallY0 + doorH * 0.5, shopFaceZ + 0.05, doorW, doorH, 0.10);
    F.box(glassCol, lx, gWallY0 + doorH * 0.56, shopFaceZ + 0.08, doorW - 0.24, doorH * 0.54, 0.06);
    // 商铺门楣小匾额
    F.box(timberRed, lx, gWallY0 + doorH + 0.18, shopFaceZ + 0.09, Math.min(1.35, doorW * 0.7), 0.24, 0.07);
    F.box(goldCol, lx, gWallY0 + doorH + 0.18, shopFaceZ + 0.125, Math.min(1.05, doorW * 0.52), 0.05, 0.02);
  }

  // 底层骑楼挑出青瓦雨棚（实心倾斜瓦坡，挑出 +0.62m，零单面纸片！）
  const canopyY = floorY + gFloorH - 0.10;
  const canopyDepth = 0.72;
  const [canX, canZ] = F.xz(0, hd + canopyDepth * 0.42);
  tileCol.pushOrientedBox(canX, canopyY - 0.10, canZ, width + 0.22, 0.12, canopyDepth, 0.30, yaw, 0);
  // 雨棚下木挑撑
  for (let i = 0; i <= colSpans; i++) {
    const lx = -hw + 0.32 + (i / colSpans) * (width - 0.64);
    const p0 = F.pt(lx, canopyY - 0.42, hd - 0.06);
    const p1 = F.pt(lx, canopyY - 0.18, hd + canopyDepth * 0.72);
    timberDark.pushStrut(p0, p1, 0.08, 0.08);
  }

  // 3) 二/三层青灰砖与暖粉墙主体（全宽覆于骑楼之上，带层间青砖腰线）
  const upperY0 = floorY + gFloorH;
  const upperH = Math.max(2.4, eaveY - upperY0);
  // 墙体主盒（100% 实心）
  F.box(wallCol, 0, upperY0 + upperH * 0.5, 0, width, upperH, depth);
  // 上半段暖灰粉墙饰面微凸（体现岭南民居“下青砖上粉墙”传统构造）
  if (upperH > 2.8) {
    F.box(upperCol, 0, upperY0 + upperH * 0.66, 0, width + 0.04, upperH * 0.62, depth + 0.04);
  }
  // 层间青石腰线与顶檐青砖线脚
  F.box(stoneLight, 0, upperY0 + 0.06, 0, width + 0.18, 0.14, depth + 0.18);
  F.box(stoneWarm, 0, eaveY - 0.08, 0, width + 0.16, 0.16, depth + 0.16);

  // 4) 前后立面精致岭南木格窗（深木窗框 + 竖横窗棂 + 深色玻璃 + 窗台石与木栏杆）
  const upperFloors = Math.max(1, floors - 1);
  const storyH = upperH / upperFloors;
  const winCols = Math.max(2, Math.round(width / 2.75));
  for (let fl = 0; fl < upperFloors; fl++) {
    const wy = upperY0 + (fl + 0.54) * storyH;
    const winH = Math.min(1.52, storyH * 0.56);
    const winW = Math.min(1.28, (width - 1.0) / winCols * 0.62);

    // 层间分隔线（3 层楼房）
    if (fl > 0) {
      F.box(stoneLight, 0, upperY0 + fl * storyH, 0, width + 0.14, 0.11, depth + 0.14);
    }

    for (const side of [1, -1]) {
      const faceZ = side * (hd + 0.04);
      const outSign = side;
      for (let c = 0; c < winCols; c++) {
        const lx = -hw + 0.65 + ((c + 0.5) / winCols) * (width - 1.30);
        // 深木窗框外框
        F.box(timberDark, lx, wy, faceZ, winW + 0.16, winH + 0.16, 0.10);
        // 窗内深玻璃底
        F.box(glassCol, lx, wy, faceZ + outSign * 0.025, winW - 0.06, winH - 0.06, 0.05);
        // 竖向/横向木格棂条（纯 3D 立体格扇）
        F.box(timberRed, lx, wy, faceZ + outSign * 0.055, 0.055, winH - 0.04, 0.04);
        F.box(timberRed, lx - winW * 0.25, wy, faceZ + outSign * 0.055, 0.04, winH - 0.04, 0.035);
        F.box(timberRed, lx + winW * 0.25, wy, faceZ + outSign * 0.055, 0.04, winH - 0.04, 0.035);
        F.box(timberRed, lx, wy + winH * 0.16, faceZ + outSign * 0.055, winW - 0.04, 0.045, 0.038);
        F.box(timberRed, lx, wy - winH * 0.16, faceZ + outSign * 0.055, winW - 0.04, 0.045, 0.038);
        // 青石窗台板
        F.box(stoneLight, lx, wy - winH * 0.5 - 0.09, faceZ + outSign * 0.05, winW + 0.24, 0.09, 0.18);
      }
    }
  }

  // 5) 100% 实心双面深炭青瓦双坡挑檐屋顶（带白灰实心屋脊与山墙三角封堵）
  const ovX = opts.hasMatouqiang ? 0.18 : 0.42;
  const ovZ = 0.52;
  pushSolidGableRoof(tileCol, cx, cz, width, depth, eaveY, ridgeH, yaw, {
    overhangX: ovX,
    overhangZ: ovZ,
    thickness: 0.22,
    hipped: false,
    fillGable: true,
    gableCollector: upperCol,
    ridgeCollector: ridgeCol,
    ridgeHeight: 0.24,
    ridgeWidth: 0.22,
  });

  // 6) 两端三叠级传统青瓦压顶封火山墙/马头墙（与东门城楼及柳州老城风貌完美融合）
  if (opts.hasMatouqiang) {
    const gablePeakY = eaveY + ridgeH + 0.72;
    const gableEdgeY = eaveY + 0.45;
    const leftP0 = F.xz(-hw + 0.14, -hd - 0.18);
    const leftP1 = F.xz(-hw + 0.14, hd + 0.18);
    const rightP0 = F.xz(hw - 0.14, -hd - 0.18);
    const rightP1 = F.xz(hw - 0.14, hd + 0.18);
    pushSolidMatouqiang(upperCol, leftP0, leftP1, eaveY - 0.35, gablePeakY, 0.34, 3, {
      edgeTopY: gableEdgeY,
      tileCollector: tileCol,
      capOverhang: 0.13,
      capHeight: 0.15,
    });
    pushSolidMatouqiang(upperCol, rightP0, rightP1, eaveY - 0.35, gablePeakY, 0.34, 3, {
      edgeTopY: gableEdgeY,
      tileCollector: tileCol,
      capOverhang: 0.13,
      capHeight: 0.15,
    });
  }
}

/**
 * 构建子组 2：`DongmenOldTownQuarter`（4 栋老城明清/岭南青瓦骑楼民居 + 青石老街小广场与踏步）。
 */
function buildDongmenOldTownQuarter(datums, mapCtx, sampleGround, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'DongmenOldTownQuarter';

  const buckets = createMaterialBuckets();
  const stoneWarm = buckets.get('ybStoneWarm');
  const stoneLight = buckets.get('ybStoneLight');
  const greyBrick = buckets.get('ybGreyBrick');
  const bushMid = buckets.get('ybForestMid');
  const bushDark = buckets.get('ybForestDark');

  // ------------------------------------------------------------------
  // 2.1 逐栋按真实轮廓与地形高程精雕 4 栋老城民居（b#8026 / b#8039 / b#8031 / b#7958）
  // ------------------------------------------------------------------
  for (const spec of OLD_TOWN_SPECS) {
    // 若 geometryData 可读对应轮廓则直接使用，否则兜底精确常量
    const ring = spec.ring;
    const obb = parseRectFootprint(ring);

    // 施加精确退让微调（保持 100% 实测位置同时严密避让道路与城墙/邻栋）
    const trimL = spec.trimLeft || 0;
    const trimR = spec.trimRight || 0;
    const trimF = spec.trimFront || 0;
    const trimB = spec.trimBack || 0;
    const effW = Math.max(4.0, obb.width - trimL - trimR);
    const effD = Math.max(4.0, obb.depth - trimF - trimB);
    const shiftX = (trimL - trimR) * 0.5;
    const shiftZ = (trimB - trimF) * 0.5;
    const [effCx, effCz] = obb.frame.xz(shiftX, shiftZ);
    const effFrame = makeLocalFrame(effCx, effCz, obb.yaw);

    // 逐栋采样地形高程范围（基座深埋 minY - 1.5m，绝不悬空）
    const elev = sampleRingElevationRange(ring, mapCtx);
    const baseY = elev.minY - 1.50;

    if (spec.bays === 3) {
      // b#8031（31m 长条）：三连排跌落式明清老宅，顺应西高东低地形分 3 进错落抬升
      const bayWidths = [effW * 0.34, effW * 0.34, effW * 0.32];
      const bayHeights = [9.2, 10.3, 8.6];
      const bayFloors = [3, 3, 2];
      const bayWallMats = ['ybGreyBrick', 'ybGreyBrick', 'ybGreyBrick'];
      const bayUpperMats = ['ybPlaster', 'ybWallCream', 'ybPlaster'];

      let cursorX = -effW * 0.5;
      for (let b = 0; b < 3; b++) {
        const bw = bayWidths[b];
        const lx = cursorX + bw * 0.5;
        cursorX += bw;
        const [bx, bz] = effFrame.xz(lx, 0);
        const localRing = [
          effFrame.xz(lx - bw * 0.5, -effD * 0.5),
          effFrame.xz(lx + bw * 0.5, -effD * 0.5),
          effFrame.xz(lx + bw * 0.5, effD * 0.5),
          effFrame.xz(lx - bw * 0.5, effD * 0.5),
        ];
        const bayElev = sampleRingElevationRange(localRing, mapCtx);
        emitOldTownHouseBay(
          buckets,
          bx,
          bz,
          bw - 0.06,
          effD,
          obb.yaw,
          bayElev.minY - 1.50,
          bayElev.avgY,
          bayHeights[b],
          {
            floors: bayFloors[b],
            wallMat: bayWallMats[b],
            upperMat: bayUpperMats[b],
            roofMat: b === 1 ? 'ybTileDark' : 'ybTileMid',
            hasMatouqiang: true,
          }
        );
      }
    } else if (spec.twinRidge) {
      // b#7958（19.2m × 14.0m 进深大宅）：前后双坡并行岭南骑楼街坊（前 3 层临街骑楼 + 后 2.5 层青瓦老屋）
      const frontD = effD * 0.52;
      const rearD = effD * 0.44;
      const frontLz = effD * 0.5 - frontD * 0.5;
      const rearLz = -effD * 0.5 + rearD * 0.5;
      const [fx, fz] = effFrame.xz(0, frontLz);
      const [rx, rz] = effFrame.xz(0, rearLz);

      // 两侧实心青砖天井连墙（封闭前后双坡之间的浅院缝隙）
      const sideH = 7.4;
      const sideBaseY = baseY;
      const sideTopY = elev.avgY + sideH;
      effFrame.box(
        buckets.get('ybGreyBrick'),
        -effW * 0.5 + 0.25,
        (sideBaseY + sideTopY) * 0.5,
        0,
        0.50,
        sideTopY - sideBaseY,
        effD * 0.5
      );
      effFrame.box(
        buckets.get('ybGreyBrick'),
        effW * 0.5 - 0.25,
        (sideBaseY + sideTopY) * 0.5,
        0,
        0.50,
        sideTopY - sideBaseY,
        effD * 0.5
      );

      // 前临曙光东路 3 层骑楼商铺
      emitOldTownHouseBay(buckets, fx, fz, effW, frontD, obb.yaw, baseY, elev.avgY, 10.1, {
        floors: 3,
        wallMat: 'ybGreyBrick',
        upperMat: 'ybWallCream',
        roofMat: 'ybTileDark',
        hasMatouqiang: true,
      });
      // 后进 2.5 层青瓦老宅（背朝北）
      emitOldTownHouseBay(buckets, rx, rz, effW - 0.2, rearD, obb.yaw + Math.PI, baseY, elev.avgY, 8.7, {
        floors: 2,
        wallMat: 'ybGreyBrick',
        upperMat: 'ybPlaster',
        roofMat: 'ybTileMid',
        hasMatouqiang: true,
      });
    } else {
      // b#8026 & b#8039：标准 2~2.5 层青瓦骑楼/合院老屋
      emitOldTownHouseBay(buckets, effCx, effCz, effW, effD, obb.yaw, baseY, elev.avgY, spec.height, {
        floors: spec.floors,
        wallMat: spec.wallMat,
        upperMat: spec.upperMat,
        roofMat: spec.roofMat,
        hasMatouqiang: spec.hasMatouqiang,
      });
    }
  }

  // ------------------------------------------------------------------
  // 2.2 老街巷间规整青石板小广场、坡地石阶与古典巷灯（衔接曙光东路与东门广场）
  // ------------------------------------------------------------------
  const r103_p0 = [20.9, 255.6];
  const r103_p1 = [-48.2, 292.3];
  const r1377_p1 = [43.4, 218.0];
  const r1377_p2 = [42.1, 237.6];
  const r1377_p3 = [20.9, 255.6];
  const r250_p1 = [-44.4, 214.5];
  const r250_p2 = [5.6, 203.1];

  const alleyTopY = (x, z) => sampleGround(x, z) + 0.08;

  // (a) 老街中庭青石板小广场（位于 b#8039 南侧、b#8026 北侧、西南城墙 b#8029 西侧：X∈[5, 25], Z∈[216, 238]）
  let alleyCourt = ensureCCW([
    [5.8, 221.5],
    [23.6, 216.2],
    [25.2, 234.5],
    [18.8, 237.5],
    [4.6, 238.5],
  ]);
  const alleyRef = [15.0, 228.0];
  alleyCourt = clipPolygonKeepPointSide(alleyCourt, r1377_p2, r1377_p3, alleyRef, 2.30);
  alleyCourt = clipPolygonKeepPointSide(alleyCourt, r103_p0, r103_p1, alleyRef, 6.20);
  if (alleyCourt.length >= 3 && isPolygonClearOfProtectedRoads(alleyCourt, 0.20)) {
    const cElev = sampleRingElevationRange(alleyCourt, mapCtx);
    stoneWarm.pushExtrudedPolygon(alleyCourt, cElev.minY - 0.65, cElev.avgY + 0.08, {
      topYFn: alleyTopY,
    });
  }

  // (b) 东门巷口衔接青石铺装块（位于 b#8026 东南侧与 road#1377 西北侧之间，流畅过渡至东门广场）
  let linkCourt = ensureCCW([
    [13.5, 249.0],
    [24.2, 241.2],
    [35.8, 240.0],
    [24.0, 251.5],
  ]);
  const linkRef = [22.0, 244.0];
  linkCourt = clipPolygonKeepPointSide(linkCourt, r1377_p2, r1377_p3, linkRef, 2.25);
  linkCourt = clipPolygonKeepPointSide(linkCourt, r103_p0, r103_p1, linkRef, 6.10);
  if (linkCourt.length >= 3 && isPolygonClearOfProtectedRoads(linkCourt, 0.20)) {
    const lElev = sampleRingElevationRange(linkCourt, mapCtx);
    stoneWarm.pushExtrudedPolygon(linkCourt, lElev.minY - 0.65, lElev.avgY + 0.08, {
      topYFn: alleyTopY,
    });
  }

  // (c) 西城墙内巷青石板路带（位于 b#8031 南侧与 b#8023 西城墙北侧之间，X∈[6, 30], Z∈[174, 185]）
  let northAlley = ensureCCW([
    [6.5, 180.5],
    [30.5, 173.2],
    [31.8, 177.2],
    [7.5, 184.6],
  ]);
  if (northAlley.length >= 3 && isPolygonClearOfProtectedRoads(northAlley, 0.25)) {
    const nElev = sampleRingElevationRange(northAlley, mapCtx);
    stoneWarm.pushExtrudedPolygon(northAlley, nElev.minY - 0.65, nElev.avgY + 0.08, {
      topYFn: alleyTopY,
    });
  }

  // (d) 规整青石踏步（衔接高台老街巷 Z≈218 与低处东门广场入口巷 Z≈233）
  const stairStartX = 21.8;
  const stairStartZ = 229.8;
  const stairEndX = 20.6;
  const stairEndZ = 222.2;
  const stairY0 = sampleGround(stairStartX, stairStartZ) + 0.08;
  const stairY1 = sampleGround(stairEndX, stairEndZ) + 0.08;
  if (
    Math.abs(stairY1 - stairY0) > 0.14 &&
    !isInDongmenProtectedRoad(stairStartX, stairStartZ, 2.0) &&
    !isInDongmenProtectedRoad(stairEndX, stairEndZ, 2.0)
  ) {
    const stairGeo = buildStairFlight(
      [stairStartX, stairY0, stairStartZ],
      [stairEndX, stairY1, stairEndZ],
      3.4,
      6,
      { skirtDepth: 0.55 }
    );
    if (stairGeo) {
      addMeshWithEdges(group, stairGeo, materialLib.get('ybStoneLight'), materialLib, {
        name: 'DongmenOldStreetConnectingStairs',
        edgeAngle: 26,
      });
    }
    // 踏步两侧低矮青石护栏边石
    const sDx = stairEndX - stairStartX;
    const sDz = stairEndZ - stairStartZ;
    const sLen = Math.hypot(sDx, sDz) || 1;
    const sYaw = Math.atan2(-sDz, sDx);
    const sf = makeLocalFrame((stairStartX + stairEndX) * 0.5, (stairStartZ + stairEndZ) * 0.5, sYaw);
    const curbBase = Math.min(stairY0, stairY1) - 0.45;
    const curbTop = Math.max(stairY0, stairY1) + 0.34;
    sf.box(greyBrick, 0, (curbBase + curbTop) * 0.5, 1.88, sLen + 0.2, curbTop - curbBase, 0.28);
    sf.box(greyBrick, 0, (curbBase + curbTop) * 0.5, -1.88, sLen + 0.2, curbTop - curbBase, 0.28);
  }

  // (e) 老街青石小花坛（2 处点缀巷口）与复古巷灯（5 盏）
  const alleyPlanters = [
    { x: 10.6, z: 229.5, w: 2.2, d: 1.2, yaw: 0.32 },
    { x: 24.0, z: 243.8, w: 2.4, d: 1.2, yaw: -0.52 },
  ];
  for (const ap of alleyPlanters) {
    if (isInDongmenProtectedRoad(ap.x, ap.z, 2.0) || isNearAnyWall(ap.x, ap.z, 1.5)) continue;
    const py = sampleGround(ap.x, ap.z) + 0.08;
    const af = makeLocalFrame(ap.x, ap.z, ap.yaw);
    af.box(greyBrick, 0, py - 0.12, 0, ap.w, 0.96, ap.d);
    af.box(stoneLight, 0, py + 0.40, 0, ap.w + 0.12, 0.08, ap.d + 0.12);
    pushFacetedEllipsoid(bushDark, ap.x, py + 0.62, ap.z, 0.55, 0.32, 0.42, 8, 4);
    pushFacetedEllipsoid(bushMid, ap.x + 0.22, py + 0.72, ap.z - 0.10, 0.38, 0.26, 0.34, 7, 4);
  }

  const alleyLamps = [
    { x: 8.5, z: 235.5 },
    { x: 17.5, z: 226.5 },
    { x: 23.2, z: 219.5 },
    { x: 22.8, z: 246.2 },
    { x: 18.5, z: 179.2 },
  ];
  const alleyLampMats = [];
  for (const lp of alleyLamps) {
    if (isInDongmenProtectedRoad(lp.x, lp.z, 1.5) || isNearAnyWall(lp.x, lp.z, 1.2)) continue;
    alleyLampMats.push({
      x: lp.x,
      y: sampleGround(lp.x, lp.z) + 0.08,
      z: lp.z,
      rotY: 0.22,
      sx: 0.86,
      sy: 0.86,
      sz: 0.86,
    });
  }
  const lampProtos = buildPalaceLampPrototypes();
  createInstancedProps(lampProtos.stoneGeo, materialLib.get('ybStoneWarm'), alleyLampMats, 'OldStreetLampStone', { group });
  createInstancedProps(lampProtos.poleGeo, materialLib.get('ybTimberDark'), alleyLampMats, 'OldStreetLampPole', { group });
  createInstancedProps(lampProtos.tileGeo, materialLib.get('ybTileDark'), alleyLampMats, 'OldStreetLampRoof', { group });
  createInstancedProps(lampProtos.lanternGeo, materialLib.get('ybLanternRed'), alleyLampMats, 'OldStreetLampLantern', {
    group,
    castShadow: false,
  });
  createInstancedProps(lampProtos.goldGeo, materialLib.get('ybGold'), alleyLampMats, 'OldStreetLampGold', {
    group,
    castShadow: false,
  });

  buckets.flushToGroup(group, materialLib, 'DongmenOldTown', {
    ybStoneWarm: { edgeAngle: 32 },
    ybStoneLight: { edgeAngle: 28 },
    cbdBubugaoCrystalGlass: { edgeAngle: 45, castShadow: false },
    ybGold: { edgeAngle: 45, castShadow: false },
  });

  return group;
}

// ============================================================================
// 顶层导出入口：createDongmenPlazaAndOldStreet
// ============================================================================

/**
 * 构建阶段 4.4 柳州东门广场、文保石碑、千年古榕树群与西侧老城青瓦民居衔接块。
 *
 * @param {object} datums resolveDongmenDatums(mapCtx) 返回的统一标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} [geometryData] geometry.json 数据对象
 * @returns {THREE.Group} DongmenPlazaAndOldStreetGroup
 */
export function createDongmenPlazaAndOldStreet(datums, mapCtx, materialLib, geometryData) {
  const resolvedDatums =
    datums && Number.isFinite(datums.plazaY) ? datums : resolveDongmenDatums(mapCtx);
  const sampleGround =
    typeof resolvedDatums.sampleGround === 'function'
      ? resolvedDatums.sampleGround
      : (x, z) => sampleDongmenGroundY(x, z, mapCtx, DONGMEN_DEFAULT_DATUMS.groundY);

  const root = new THREE.Group();
  root.name = 'DongmenPlazaAndOldStreetGroup';

  const forecourtPlaza = buildDongmenForecourtPlaza(resolvedDatums, sampleGround, materialLib);
  const oldTownQuarter = buildDongmenOldTownQuarter(
    resolvedDatums,
    mapCtx,
    sampleGround,
    materialLib,
    geometryData
  );

  root.add(forecourtPlaza, oldTownQuarter);
  return root;
}
