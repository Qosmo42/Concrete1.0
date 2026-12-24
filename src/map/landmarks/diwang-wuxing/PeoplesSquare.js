import { addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import { shadePatches } from '../../urban/StreetGarden.js';
import { mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import {
  CBD_DEFAULT_DATUMS,
  resolveCbdDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  pushStar3D,
  distToPolyline2D,
  isInCbdProtectedRoad,
  ensureCCW,
} from './CbdKit.js';
import {
  getCbdBotanicalMaterials,
  applyBoxPlanarUVs,
  tagSolidMesh,
} from './BubugaoPlaza.js';

/**
 * 最高精度实景 + ArcGIS 正射航拍（arcgis-02-peoples-square.jpg）1:1 对标重塑 — 柳州人民广场 + 周边浓荫绿带
 *
 * 严格按 ArcGIS 正射航拍真实南北格局（北 Z = -711 → 南 Z = -334.5）逐米精雕：
 * - 广场本体硬边界：X ∈ [-633.5, -468.5] × Z ∈ [-711.0, -334.5]（四面市政道路 0 侵入）。
 * - 统一标高：主大台基顶面 sqY = datums.sqY = -2.04m，实心围边深埋 baseBotY = sqY - 0.31m（-2.35m），
 *   0 Z-fighting、100% 实心封闭朝外法线、林下起冠 >= 2.65m 保障 1.7m 步行视野通透。
 *
 * 5 个独立命名子组（PeoplesSquareGroup）：
 * 1. PeoplesSquareNorthCeremonial  — 全场大台基 + 北入口承接宽阔跨广场路天桥大阶 + 中北标志性大圆形太阳礼仪广场
 *                                    （(-551, -592) R=48m 回字格石板阵 + 暖石纵纹圆场 + 南北弧形大踏步 + 中心圆绿岛雕塑
 *                                    + 4 组对称弧形深绿修剪灌木弯月花带 + 北半弧金黄风铃木花树环）
 * 2. PeoplesSquareReflectingCanal  — 中南长条镜面音乐喷泉水池（Z∈[-524,-386]：北端 14m×14m 方形静水池
 *                                    + 窄水道与跨池石桥 + 108m×18m 深碧长条喷泉池与优雅半圆形 U 状弧尾 + 池畔林荫道）
 * 3. PeoplesSquareSouthSunCircle   — 南端半圆剧场 6 级同心大踏步 + 南端暗石焦点圆盘与双金黄花树簇 + 面向龙城路/五一路全宽大阶
 *                                    + 西南角 (-602,-350) 与东南角 (-500,-350) 双座标志性白色肋骨现代遮阳廊亭
 * 4. PeoplesSquareDenseForestWings — 北翼/中北迎宾树阵 + 东西两翼浓密成熟大树林（~290 株多色阶广展交叠大树冠
 *                                    + 东西十字石板轴 + 几何阶梯绿坪 + 西翼白色森林凉亭 + 林荫园路与长椅）
 * 5. PeoplesSquarePerimeterGroves  — 周边西侧 park#258 与东侧 park#282 西缘绿带补绿（~104 株，严避一切既有建筑与道路）
 */

// ---------------------------------------------------------------------------
// 0. 精确坐标常量（1:1 对齐 arcgis-02-peoples-square.jpg 与 geometry.json）
// ---------------------------------------------------------------------------
const SQ_CX = -551.0;

// 广场本体硬边界（含四周顺降大踏步，严禁越界）
const SITE_X0 = -633.5;
const SITE_X1 = -468.5;
const SITE_Z0 = -711.0;
const SITE_Z1 = -334.5;

// 主大台基主体边界（四面留 1.5m 铺设无障碍顺降踏步）
const DECK_X0 = -632.0;
const DECK_X1 = -470.0;
const DECK_Z0 = -709.5;
const DECK_Z1 = -336.0;

// 1) 中北标志性大圆形太阳礼仪广场（中心 (-551, -592), 外环 R = 48m）
const SUN_CX = SQ_CX;
const SUN_CZ = -592.0;
const SUN_OUTER_R = 48.0;
const SUN_INNER_R = 33.2;
const SUN_ISLAND_R = 9.5;

// 2) 中南长条镜面音乐喷泉水池（Z ∈ [-524, -386.6]：方池 -> 窄水道 -> 长条池 + U 形半圆弧尾）
const SQPOOL_HALF = 7.2; // 14.4m × 14.4m 方形静水池
const SQPOOL_Z0 = -524.0;
const SQPOOL_Z1 = -509.6;

const RILL_HALF = 2.6; // 5.2m 窄水道外宽
const RILL_Z1 = -494.0;
const RILL_BRIDGE_Z = -502.0;

const CANAL_HALF = 9.2; // 18.4m 主喷泉池外宽（内水宽 17.1m）
const CANAL_WALL_T = 0.65;
const CANAL_U_CZ = -396.0; // 南端半圆形 U 状弧尾圆心（最南外缘达 -386.8）
const CANAL_U_IN_R = CANAL_HALF - CANAL_WALL_T; // 8.55m

// 3) 南端双白色肋骨现代遮阳廊亭
const SW_PAV_X = -602.0;
const SE_PAV_X = -500.0;
const SOUTH_PAV_Z = -350.0;

// 4) 周边 park#258 实测边界环（geometry.json 精确顶点）
const PARK_258_RING = [
  [-715.1, -514.4],
  [-662.8, -513.2],
  [-656.3, -507.3],
  [-656.3, -365.1],
  [-659.6, -355.5],
  [-671.5, -347.2],
  [-715.1, -347.2],
];

// 5) 东侧 park#282 西缘内既有建筑包围盒（geometry.json 实测 b#7511 / b#7262 / b#7263，严禁碰撞）
const EAST_PARK_BUILDINGS = [
  { x0: -442.3, x1: -432.6, z0: -647.8, z1: -569.0 }, // b#7511
  { x0: -433.2, x1: -385.8, z0: -645.6, z1: -568.8 }, // b#7262
  { x0: -423.4, x1: -385.2, z0: -696.2, z1: -645.1 }, // b#7263
];

// ---------------------------------------------------------------------------
// 1. 实心封闭 3D 几何构造与数学辅助工具
// ---------------------------------------------------------------------------

function hash2D(x, z, salt = 0) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123;
  return s - Math.floor(s);
}

function pointInPolygon2D(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolygonEdge2D(px, pz, ring) {
  return distToPolyline2D(px, pz, [...ring, ring[0]]);
}

function isInsidePolygonWithMargin(px, pz, ring, margin) {
  if (!pointInPolygon2D(px, pz, ring)) return false;
  return distToPolygonEdge2D(px, pz, ring) >= margin;
}

function hitsAnyBuildingBox(px, pz, boxes, margin = 3.0) {
  for (const b of boxes) {
    if (px >= b.x0 - margin && px <= b.x1 + margin && pz >= b.z0 - margin && pz <= b.z1 + margin) {
      return true;
    }
  }
  return false;
}

/**
 * 生成中南镜面喷泉水池（方池 + 窄水道 + 长条主池 + 半圆 U 尾）的统一连续闭合多边形环。
 * @param {number} inset 向内收缩量（0 为外墙轮廓，CANAL_WALL_T 为内水盆轮廓，-0.14 为外挑压顶轮廓）
 */
function buildCanalFootprintRing(inset = 0) {
  const sqH = SQPOOL_HALF - inset;
  const sqZ0 = SQPOOL_Z0 + inset;
  const sqZ1 = SQPOOL_Z1 - inset;
  const rillH = RILL_HALF - inset;
  const cZ0 = RILL_Z1 + inset;
  const cH = CANAL_HALF - inset;
  const uR = Math.max(0.5, CANAL_HALF - inset);

  const pts = [
    [SQ_CX - sqH, sqZ0],
    [SQ_CX + sqH, sqZ0],
    [SQ_CX + sqH, sqZ1],
    [SQ_CX + rillH, sqZ1],
    [SQ_CX + rillH, cZ0],
    [SQ_CX + cH, cZ0],
  ];

  // 南端半圆形 U 状弧尾（从东 angle=0 经正南 π/2 到西 π）
  const uSegs = 20;
  for (let i = 0; i <= uSegs; i++) {
    const ang = (i / uSegs) * Math.PI;
    pts.push([SQ_CX + Math.cos(ang) * uR, CANAL_U_CZ + Math.sin(ang) * uR]);
  }

  pts.push(
    [SQ_CX - cH, cZ0],
    [SQ_CX - rillH, cZ0],
    [SQ_CX - rillH, sqZ1],
    [SQ_CX - sqH, sqZ1]
  );

  return ensureCCW(pts);
}

/**
 * 构造严格实心封闭的圆环/椭圆环/扇环（零重叠分环杜绝 Z-fighting）。
 */
function pushEllipticalAnnulus(
  collector,
  cx,
  cz,
  rxIn,
  rzIn,
  rxOut,
  rzOut,
  y0,
  y1In,
  y1Out = y1In,
  segments = 48,
  angleStart = 0,
  angleEnd = Math.PI * 2
) {
  const segs = Math.max(3, Math.floor(segments));
  const fullCircle = Math.abs(angleEnd - angleStart - Math.PI * 2) < 1e-4;
  const hasHole = rxIn > 1e-4 && rzIn > 1e-4;

  const outPts = [];
  const inPts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = angleStart + (angleEnd - angleStart) * t;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    outPts.push([cx + ca * rxOut, cz + sa * rzOut, ca, sa]);
    if (hasHole) {
      inPts.push([cx + ca * rxIn, cz + sa * rzIn, ca, sa]);
    }
  }

  for (let i = 0; i < segs; i++) {
    const o0 = outPts[i];
    const o1 = outPts[i + 1];
    const nOut = [o0[2] + o1[2], 0, o0[3] + o1[3]];
    collector.pushQuad([o0[0], y0, o0[1]], [o1[0], y0, o1[1]], [o1[0], y1Out, o1[1]], [o0[0], y1Out, o0[1]], nOut);

    if (hasHole) {
      const i0 = inPts[i];
      const i1 = inPts[i + 1];
      const nIn = [-(i0[2] + i1[2]), 0, -(i0[3] + i1[3])];
      collector.pushQuad([i0[0], y0, i0[1]], [i0[0], y1In, i0[1]], [i1[0], y1In, i1[1]], [i1[0], y0, i1[1]], nIn);
      collector.pushQuad([i0[0], y1In, i0[1]], [o0[0], y1Out, o0[1]], [o1[0], y1Out, o1[1]], [i1[0], y1In, i1[1]], [0, 1, 0]);
      collector.pushQuad([i0[0], y0, i0[1]], [i1[0], y0, i1[1]], [o1[0], y0, o1[1]], [o0[0], y0, o0[1]], [0, -1, 0]);
    } else {
      collector.pushTri([cx, y1In, cz], [o1[0], y1Out, o1[1]], [o0[0], y1Out, o0[1]], [0, 1, 0]);
      collector.pushTri([cx, y0, cz], [o0[0], y0, o0[1]], [o1[0], y0, o1[1]], [0, -1, 0]);
    }
  }

  if (!fullCircle) {
    const oS = outPts[0];
    const oE = outPts[segs];
    const iS = hasHole ? inPts[0] : [cx, cz];
    const iE = hasHole ? inPts[segs] : [cx, cz];
    const startTan = [Math.sin(angleStart), 0, -Math.cos(angleStart)];
    const endTan = [-Math.sin(angleEnd), 0, Math.cos(angleEnd)];
    collector.pushQuad([iS[0], y0, iS[1]], [oS[0], y0, oS[1]], [oS[0], y1Out, oS[1]], [iS[0], y1In, iS[1]], startTan);
    collector.pushQuad([iE[0], y0, iE[1]], [iE[0], y1In, iE[1]], [oE[0], y1Out, oE[1]], [oE[0], y0, oE[1]], endTan);
  }
}

/**
 * 压入一个实心切面椭球团块（建筑师模型切面美学，100% 封闭朝外法线）。
 */
function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, lonSegs = 8, latSegs = 4) {
  const rings = [];
  for (let lat = 1; lat < latSegs; lat++) {
    const phi = (lat / latSegs) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const ring = [];
    for (let lon = 0; lon < lonSegs; lon++) {
      const theta = (lon / lonSegs) * Math.PI * 2;
      ring.push([cx + Math.cos(theta) * sinP * rx, cy + cosP * ry, cz + Math.sin(theta) * sinP * rz]);
    }
    rings.push(ring);
  }
  const topPole = [cx, cy + ry, cz];
  const botPole = [cx, cy - ry, cz];

  const firstRing = rings[0];
  const lastRing = rings[rings.length - 1];
  for (let lon = 0; lon < lonSegs; lon++) {
    const next = (lon + 1) % lonSegs;
    const p0 = firstRing[lon];
    const p1 = firstRing[next];
    collector.pushTri(topPole, p1, p0, [(p0[0] + p1[0]) * 0.5 - cx, ry, (p0[2] + p1[2]) * 0.5 - cz]);
    const b0 = lastRing[lon];
    const b1 = lastRing[next];
    collector.pushTri(botPole, b0, b1, [(b0[0] + b1[0]) * 0.5 - cx, -ry, (b0[2] + b1[2]) * 0.5 - cz]);
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let lon = 0; lon < lonSegs; lon++) {
      const next = (lon + 1) % lonSegs;
      const a = rA[lon];
      const b = rA[next];
      const c = rB[next];
      const d = rB[lon];
      collector.pushQuad(a, d, c, b, [
        (a[0] + b[0] + c[0] + d[0]) * 0.25 - cx,
        (a[1] + b[1] + c[1] + d[1]) * 0.25 - cy,
        (a[2] + b[2] + c[2] + d[2]) * 0.25 - cz,
      ]);
    }
  }
}

/**
 * 沿任意平滑二维折线生成 100% 实心、零自交的带状园路多边形实体。
 */
function pushSolidPathRibbon(collector, pts, halfWidth, y0, y1) {
  if (!Array.isArray(pts) || pts.length < 2) return;
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    left.push([pts[i][0] + nx * halfWidth, pts[i][1] + nz * halfWidth]);
    right.push([pts[i][0] - nx * halfWidth, pts[i][1] - nz * halfWidth]);
  }
  const ring = ensureCCW([...left, ...right.reverse()]);
  if (ring.length >= 3) {
    collector.pushExtrudedPolygon(ring, y0, y1);
  }
}

/**
 * 构造直线无障碍宽大石阶（用于大台基四面顺降，严控在硬边界内）。
 */
function pushBroadEntranceSteps(collector, axis, edgeCoord, outDir, span0, span1, topY, groundY, baseBotY) {
  const stepCount = 2;
  const runTotal = 1.5;
  const tread = runTotal / stepCount;
  const rise = (topY - groundY) / stepCount;
  for (let i = 0; i < stepCount; i++) {
    const stepTop = topY - rise * (i + 1);
    const d0 = i * tread;
    const d1 = (i + 1) * tread;
    if (axis === 'z') {
      const zA = edgeCoord + outDir * d0;
      const zB = edgeCoord + outDir * d1;
      collector.pushAABB(span0, baseBotY, Math.min(zA, zB), span1, stepTop, Math.max(zA, zB));
    } else {
      const xA = edgeCoord + outDir * d0;
      const xB = edgeCoord + outDir * d1;
      collector.pushAABB(Math.min(xA, xB), baseBotY, span0, Math.max(xA, xB), stepTop, span1);
    }
  }
}

/**
 * 构造抛物线拱形喷泉水柱弧（100% 实心分段圆管）。
 */
function pushParabolicWaterArc(collector, p0, p1, apexY, radius = 0.085, segs = 10, radialSegs = 6) {
  let prev = null;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = p0[0] + (p1[0] - p0[0]) * t;
    const z = p0[2] + (p1[2] - p0[2]) * t;
    const baseLine = p0[1] + (p1[1] - p0[1]) * t;
    const lift = 4 * t * (1 - t) * (apexY - Math.max(p0[1], p1[1]));
    const cur = [x, baseLine + Math.max(0, lift), z];
    if (prev) {
      const rA = radius * (0.85 + 0.25 * Math.sin(t * Math.PI));
      collector.pushTube(prev, cur, rA, radialSegs);
    }
    prev = cur;
  }
}

// ---------------------------------------------------------------------------
// 2. 共享高质量实例化原型（成熟浓荫乔木 / 金黄风铃木 / 粉紫洋紫荆 / 灯杆 / 长椅 / 垃圾箱）
// ---------------------------------------------------------------------------

/** 成熟乔木树干原型（起冠 >= 2.72m，保障 1.7m 第一人称视野通透） */
function buildMatureTrunkPrototype() {
  const c = createCollector();
  c.pushCylinder(0, -0.25, 0, 0.42, 0.26, 0.85, 7);
  c.pushCylinder(0, 0.58, 0, 0.26, 0.19, 2.35, 7);
  const limbs = [
    [1.35, 4.15, 0.55],
    [-1.25, 4.05, 0.85],
    [-0.45, 4.25, -1.35],
    [0.85, 4.35, -1.05],
  ];
  for (const [bx, by, bz] of limbs) {
    c.pushTube([0, 2.72, 0], [bx, by, bz], 0.13, 6, { r1: 0.07 });
  }
  return c.toGeometry();
}

/** 宽大浓密榕树/香樟大树冠 A（最低点 >= 2.82m） */
function buildBroadCanopyPrototypeA() {
  const c = createCollector();
  pushFacetedEllipsoid(c, 0.0, 5.15, 0.0, 3.25, 1.95, 3.25, 8, 4);
  pushFacetedEllipsoid(c, 2.10, 4.35, 0.95, 2.35, 1.48, 2.25, 7, 4);
  pushFacetedEllipsoid(c, -2.05, 4.42, 1.15, 2.30, 1.50, 2.35, 7, 4);
  pushFacetedEllipsoid(c, -0.55, 4.48, -2.15, 2.40, 1.52, 2.20, 7, 4);
  pushFacetedEllipsoid(c, 1.35, 4.55, -1.75, 2.15, 1.45, 2.15, 7, 4);
  pushFacetedEllipsoid(c, 0.25, 6.45, -0.20, 2.05, 1.25, 2.05, 7, 4);
  return c.toGeometry();
}

/** 饱满圆润香樟/秋枫大树冠 B（最低点 >= 2.84m） */
function buildBroadCanopyPrototypeB() {
  const c = createCollector();
  pushFacetedEllipsoid(c, 0.0, 5.40, 0.0, 2.95, 2.10, 2.95, 8, 4);
  pushFacetedEllipsoid(c, 1.85, 4.45, -0.85, 2.15, 1.52, 2.10, 7, 4);
  pushFacetedEllipsoid(c, -1.75, 4.40, -1.05, 2.10, 1.50, 2.20, 7, 4);
  pushFacetedEllipsoid(c, 0.15, 4.48, 1.95, 2.25, 1.52, 2.05, 7, 4);
  pushFacetedEllipsoid(c, -0.35, 6.75, 0.30, 1.85, 1.35, 1.85, 7, 4);
  return c.toGeometry();
}

/** 盛花乔木团冠（适用于黄花风铃木 & 粉紫洋紫荆，最低点 >= 2.82m） */
function buildFloweringCanopyPrototype() {
  const c = createCollector();
  pushFacetedEllipsoid(c, 0.0, 4.85, 0.0, 2.70, 1.65, 2.70, 8, 4);
  pushFacetedEllipsoid(c, 1.60, 4.25, 0.72, 1.92, 1.34, 1.88, 7, 4);
  pushFacetedEllipsoid(c, -1.55, 4.22, 0.88, 1.88, 1.32, 1.92, 7, 4);
  pushFacetedEllipsoid(c, 0.05, 4.30, -1.70, 1.96, 1.35, 1.82, 7, 4);
  pushFacetedEllipsoid(c, 0.30, 5.85, -0.15, 1.72, 1.12, 1.72, 7, 4);
  return c.toGeometry();
}

function buildLampPolePrototype() {
  const c = createCollector();
  c.pushBox(0, 0.28, 0, 0.36, 0.56, 0.36, 0);
  c.pushCylinder(0, 0.56, 0, 0.11, 0.065, 4.75, 8);
  c.pushCylinder(0, 5.31, 0, 0.05, 0.018, 0.42, 6);
  for (const side of [-1, 1]) {
    c.pushTube([0, 4.82, 0], [side * 0.52, 5.14, 0], 0.038, 6);
    c.pushTube([side * 0.52, 5.14, 0], [side * 0.86, 5.24, 0], 0.032, 6);
    c.pushCylinder(side * 0.86, 5.18, 0, 0.11, 0.14, 0.08, 8);
  }
  return c.toGeometry();
}

function buildLampHeadPrototype() {
  const c = createCollector();
  for (const side of [-1, 1]) {
    pushFacetedEllipsoid(c, side * 0.86, 5.44, 0, 0.22, 0.24, 0.22, 8, 4);
  }
  return c.toGeometry();
}

function buildBenchStonePrototype() {
  const c = createCollector();
  for (const x of [-0.88, 0.88]) c.pushBox(x, 0.22, 0, 0.20, 0.44, 0.56, 0);
  return c.toGeometry();
}

function buildBenchWoodPrototype() {
  const c = createCollector();
  for (const z of [-0.18, 0.0, 0.18]) c.pushBox(0, 0.465, z, 2.24, 0.055, 0.14, 0);
  c.pushOrientedBox(0, 0.67, -0.27, 2.24, 0.13, 0.05, -0.18, 0, 0);
  c.pushOrientedBox(0, 0.82, -0.30, 2.24, 0.13, 0.05, -0.18, 0, 0);
  return applyBoxPlanarUVs(c.toGeometry(), 0.55);
}

function buildBenchMetalPrototype() {
  const c = createCollector();
  for (const x of [-0.88, 0.88]) {
    c.pushTube([x, 0.44, -0.22], [x, 0.86, -0.31], 0.025, 5);
    c.pushBox(x, 0.60, 0.04, 0.05, 0.04, 0.50, 0);
    c.pushBox(x, 0.52, 0.24, 0.05, 0.16, 0.05, 0);
  }
  return c.toGeometry();
}

function buildTrashBinBodyPrototype() {
  const c = createCollector();
  c.pushBox(0, 0.46, 0, 0.82, 0.92, 0.42, 0);
  return c.toGeometry();
}

function buildTrashBinCapPrototype() {
  const c = createCollector();
  c.pushBox(0, 0.96, 0, 0.90, 0.08, 0.48, 0);
  c.pushBox(0, 0.04, 0, 0.88, 0.08, 0.48, 0);
  return c.toGeometry();
}

/**
 * 批量装配 5 色阶浓荫树林 InstancedMesh（ybForestDark / ybForestMid / fqFoliage / cbdFlower 紫荆 / roadMarkingYellow 金黄风铃木）。
 */
function mountTreeInstances(group, treeRecords, prefix, materialLib, _sharedProtos) {
  if (!treeRecords || treeRecords.length === 0) return;
  const mapped = [];
  for (const t of treeRecords) {
    let species = 'green';
    let sMul = 1.08;
    if (t.kind === 'yellow') {
      species = 'golden';
      sMul = 1.06;
    } else if (t.kind === 'flower') {
      species = 'bauhinia';
      sMul = 1.06;
    } else if (t.kind === 'dark') {
      species = 'banyan';
      sMul = 1.16;
    } else if (t.kind === 'mid') {
      species = 'camphor';
      sMul = 1.12;
    }
    mapped.push({
      x: t.x,
      y: t.y,
      z: t.z,
      rotY: t.rotY,
      sx: (t.sx || 1.0) * sMul,
      sy: (t.sy || 1.0) * (sMul * 0.96),
      sz: (t.sz || 1.0) * sMul,
      species,
    });
  }
  mountRealisticTreeGroves(group, mapped, {
    prefix,
    materialLib,
    trunkObstacle: true,
    trunkExtraObstacle: true,
  });
}

// ---------------------------------------------------------------------------
// 3. 子组 1：PeoplesSquareNorthCeremonial
//    全场花岗岩大台基 + 北入口天桥衔接大阶 + 中北标志性大圆形太阳礼仪广场（中心 (-551, -592), R = 48m）
// ---------------------------------------------------------------------------
function buildNorthCeremonial(sqY, groundY, materialLib, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'PeoplesSquareNorthCeremonial';

  const baseBotY = sqY - 0.31; // -2.35m，深埋低于 -2.20m 地表与 -2.155m park#272
  const paveY = sqY + 0.045; // 4.5cm 实心石材铺装抬升

  const colLight = createCollector();
  const colWarm = createCollector();
  const colCream = createCollector();
  const colStoneDark = createCollector();
  const colDarkFoliage = createCollector();
  const colMidFoliage = createCollector();
  const colHedgeWalkCap = createCollector();
  const colGold = createCollector();
  const colTrim = createCollector();
  const colFlagRed = createCollector();

  // 3.1 全场实心花岗岩大台基（预留中南「方池+窄水道+长条U尾水池」统一真凹槽内孔！）
  const cornerCut = 3.0;
  const deckOuter = [
    [DECK_X0 + cornerCut, DECK_Z0],
    [DECK_X1 - cornerCut, DECK_Z0],
    [DECK_X1, DECK_Z0 + cornerCut],
    [DECK_X1, DECK_Z1 - cornerCut],
    [DECK_X1 - cornerCut, DECK_Z1],
    [DECK_X0 + cornerCut, DECK_Z1],
    [DECK_X0, DECK_Z1 - cornerCut],
    [DECK_X0, DECK_Z0 + cornerCut],
  ];
  const canalHole = buildCanalFootprintRing(CANAL_WALL_T);
  colLight.pushExtrudedPolygon(deckOuter, baseBotY, sqY, { holes: [canalHole] });

  // 3.2 四周花岗岩收边与宽大无障碍踏步（严守 SITE_X0..SITE_X1 × SITE_Z0..SITE_Z1，0 侵入道路）
  const northGaps = [
    [-622.0, -604.0],
    [-572.0, -530.0], // 42m 宽阔北迎宾大阶，无缝承接宽 ~34m 跨广场路商业天桥南口 (X∈[-570,-534], Z=-708.5)
    [-498.0, -480.0],
  ];
  const southGaps = [
    [-620.0, -592.0],
    [-590.0, -512.0], // 78m 宽阔南礼仪大阶迎接龙城路/五一路
    [-510.0, -482.0],
  ];
  const sideGaps = [
    [-636.0, -610.0], // 太阳广场西北/东北前场出入口
    [-604.0, -580.0], // 太阳广场正东西中轴口
    [-440.0, -424.0], // 中南十字园路东西口
  ];

  for (const [a, b] of northGaps) pushBroadEntranceSteps(colWarm, 'z', DECK_Z0, -1, a, b, sqY, groundY, baseBotY);
  for (const [a, b] of southGaps) pushBroadEntranceSteps(colWarm, 'z', DECK_Z1, 1, a, b, sqY, groundY, baseBotY);
  for (const [a, b] of sideGaps) {
    pushBroadEntranceSteps(colWarm, 'x', DECK_X0, -1, a, b, sqY, groundY, baseBotY);
    pushBroadEntranceSteps(colWarm, 'x', DECK_X1, 1, a, b, sqY, groundY, baseBotY);
  }

  const pushSegmentedCurb = (axis, edgeCoord, outDir, range0, range1, gaps) => {
    let cursor = range0;
    const segments = [];
    for (const [g0, g1] of gaps) {
      if (g0 > cursor + 0.2) segments.push([cursor, g0]);
      cursor = Math.max(cursor, g1);
    }
    if (range1 > cursor + 0.2) segments.push([cursor, range1]);
    for (const [s0, s1] of segments) {
      if (axis === 'z') {
        const zA = edgeCoord;
        const zB = edgeCoord + outDir * 0.65;
        colWarm.pushAABB(s0, baseBotY, Math.min(zA, zB), s1, sqY + 0.09, Math.max(zA, zB));
      } else {
        const xA = edgeCoord;
        const xB = edgeCoord + outDir * 0.65;
        colWarm.pushAABB(Math.min(xA, xB), baseBotY, s0, Math.max(xA, xB), sqY + 0.09, s1);
      }
    }
  };
  pushSegmentedCurb('z', DECK_Z0, -1, DECK_X0 + cornerCut, DECK_X1 - cornerCut, northGaps);
  pushSegmentedCurb('z', DECK_Z1, 1, DECK_X0 + cornerCut, DECK_X1 - cornerCut, southGaps);
  pushSegmentedCurb('x', DECK_X0, -1, DECK_Z0 + cornerCut, DECK_Z1 - cornerCut, sideGaps);
  pushSegmentedCurb('x', DECK_X1, 1, DECK_Z0 + cornerCut, DECK_Z1 - cornerCut, sideGaps);

  // 3.3 北入口天桥南口承接大阶与迎宾前场（Z ∈ [-709.5, -674.0]，对应 arcgis-02 顶部宽阔阶梯）
  // 宽阔浅暖石材迎宾前场（X ∈ [-570, -532]），中间微抬 4 级平顺大踏步衔接天桥南口
  colLight.pushAABB(-570.0, sqY, -709.5, -532.0, paveY, -682.0);
  // 北入口 5 级横贯礼仪石材分色踏步纹理带（Z ∈ [-704, -686]，清晰复刻 arcgis-02 顶部阶梯肌理）
  for (let i = 0; i < 5; i++) {
    const zA = -703.5 + i * 3.2;
    const zB = zA + 1.5;
    colWarm.pushAABB(-567.0, paveY, zA, -535.0, paveY + 0.042, zB);
  }
  // VR 实景北中轴深灰花岗岩三旗杆升旗礼仪台（位于太阳广场与天桥大阶之间 Z=-660.5）
  {
    const fdZ = -660.5;
    colWarm.pushAABB(SQ_CX - 6.6, sqY, fdZ - 5.2, SQ_CX + 6.6, paveY + 0.14, fdZ + 5.2);
    colStoneDark.pushAABB(SQ_CX - 5.4, paveY + 0.12, fdZ - 4.0, SQ_CX + 5.4, paveY + 0.34, fdZ + 4.0);
    const poleXs = [SQ_CX - 2.6, SQ_CX, SQ_CX + 2.6];
    const poleHs = [10.6, 12.8, 10.6];
    for (let pi = 0; pi < 3; pi++) {
      const px = poleXs[pi];
      const ph = poleHs[pi];
      const py0 = paveY + 0.34;
      colCream.pushCylinder(px, py0, fdZ, 0.36, 0.28, 0.42, 8);
      colTrim.pushCylinder(px, py0 + 0.42, fdZ, 0.11, 0.055, ph, 10);
      colGold.pushCylinder(px, py0 + 0.42 + ph, fdZ, 0.07, 0.16, 0.18, 8);
      // 3D 厚度鲜红旗帜（中间国旗略宽大）
      const fw = pi === 1 ? 2.15 : 1.65;
      const fh = pi === 1 ? 1.38 : 1.08;
      colFlagRed.pushBox(px + fw * 0.5 + 0.06, py0 + 0.42 + ph - fh * 0.5 - 0.18, fdZ, fw, fh, 0.06, 0);
    }
  }
  // 东西翼正式石板广场前场（对应 arcgis-02 太阳广场西/东两翼的规整格网铺装场）
  colLight.pushAABB(-630.0, sqY, -644.0, -598.0, paveY, -584.0);
  colLight.pushAABB(-504.0, sqY, -644.0, -472.0, paveY, -584.0);
  for (let x = -626.0; x <= -602.0; x += 6.0) {
    colWarm.pushAABB(x - 0.6, paveY, -642.0, x + 0.6, paveY + 0.042, -586.0);
    const ex = SQ_CX + (SQ_CX - x);
    colWarm.pushAABB(ex - 0.6, paveY, -642.0, ex + 0.6, paveY + 0.042, -586.0);
  }

  // 3.4 中北标志性大圆形太阳礼仪广场（中心 (-551, -592), 外环 R = 48m — 1:1 复刻 arcgis-02 核心视觉！）
  // (A) 外圈方形「回」字格石板阵（R ∈ [33.2, 48.0m]，在浅石基底上精雕暖石格框 + 中心深暖方块，0 重叠！）
  pushEllipticalAnnulus(colLight, SUN_CX, SUN_CZ, SUN_INNER_R, SUN_INNER_R, SUN_OUTER_R, SUN_OUTER_R, sqY, paveY, paveY, 72);

  // 在回字格环形区内排布规整 5.2m 模数方形「回」字嵌花方砖（避开南北弧形大踏步扇区）
  const tileMod = 5.2;
  const tileTopY = paveY + 0.042;
  const dotTopY = tileTopY + 0.036;
  for (let gx = -9; gx <= 9; gx++) {
    for (let gz = -9; gz <= 9; gz++) {
      const cx = SUN_CX + gx * tileMod;
      const cz = SUN_CZ + gz * tileMod;
      const r = Math.hypot(cx - SUN_CX, cz - SUN_CZ);
      if (r < SUN_INNER_R + 2.4 || r > SUN_OUTER_R - 2.0) continue;
      // 避开南北弧形大踏步区
      const ang = Math.atan2(cz - SUN_CZ, cx - SUN_CX); // -PI..PI
      const isNorthSteps = ang > -Math.PI * 0.68 && ang < -Math.PI * 0.32;
      const isSouthSteps = ang > Math.PI * 0.32 && ang < Math.PI * 0.68;
      if (isNorthSteps || isSouthSteps) continue;

      // 方形「回」字外暖石框（四边无重叠拼接）
      const half = 2.15;
      const bar = 0.42;
      colWarm.pushAABB(cx - half, paveY, cz - half, cx + half, tileTopY, cz - half + bar);
      colWarm.pushAABB(cx - half, paveY, cz + half - bar, cx + half, tileTopY, cz + half);
      colWarm.pushAABB(cx - half, paveY, cz - half + bar, cx - half + bar, tileTopY, cz + half - bar);
      colWarm.pushAABB(cx + half - bar, paveY, cz - half + bar, cx + half, tileTopY, cz + half - bar);
      // 中心精致深暖石「回」心方点
      colStoneDark.pushAABB(cx - 0.58, paveY, cz - 0.58, cx + 0.58, dotTopY, cz + 0.58);
    }
  }

  // (B) 南北弧形大踏步（各 6 级同心弧形石阶，1:1 还原 arcgis-02 太阳广场南北弧形阶梯！）
  const northStepArc = [-Math.PI * 0.67, -Math.PI * 0.33];
  const southStepArc = [Math.PI * 0.33, Math.PI * 0.67];
  for (let i = 0; i < 6; i++) {
    const rIn = 33.4 + i * 2.35;
    const rOut = rIn + 2.35;
    const stepTop = paveY + 0.04 + (i + 1) * 0.09; // 温柔阶梯起高，既立体又通透
    const col = i % 2 === 0 ? colWarm : colCream;
    pushEllipticalAnnulus(col, SUN_CX, SUN_CZ, rIn, rIn, rOut, rOut, sqY, stepTop, stepTop, 20, northStepArc[0], northStepArc[1]);
    if (i < 5) {
      pushEllipticalAnnulus(col, SUN_CX, SUN_CZ, rIn, rIn, rOut, rOut, sqY, stepTop, stepTop, 20, southStepArc[0], southStepArc[1]);
    }
  }

  // (C) 内圆暖砂岩太阳礼仪主场（R = 9.5..33.2m）
  // 先铺完整浅暖花岗岩圆环基底
  pushEllipticalAnnulus(colLight, SUN_CX, SUN_CZ, SUN_ISLAND_R, SUN_ISLAND_R, SUN_INNER_R, SUN_INNER_R, sqY, paveY, paveY, 64);
  // 外缘精致暖石圆环收边带（R = 31.4..33.2m）
  pushEllipticalAnnulus(colWarm, SUN_CX, SUN_CZ, 31.4, 31.4, SUN_INNER_R, SUN_INNER_R, paveY, paveY + 0.042, paveY + 0.042, 64);

  // 北半圆标志性南北向平行暖砂岩条纹拼花（严格裁剪于 R ∈ [12.0, 31.0], Z < SUN_CZ - 1.5，完美对应 arcgis-02！）
  for (let sx = -26.0; sx <= 26.0; sx += 5.2) {
    const x0 = SUN_CX + sx - 1.15;
    const x1 = SUN_CX + sx + 1.15;
    const absMaxX = Math.max(Math.abs(sx - 1.15), Math.abs(sx + 1.15));
    if (absMaxX >= 30.8) continue;
    const zNorth = SUN_CZ - Math.sqrt(30.8 * 30.8 - absMaxX * absMaxX);
    const zSouth = Math.abs(sx) < 12.2 ? SUN_CZ - Math.sqrt(Math.max(1, 13.0 * 13.0 - sx * sx)) : SUN_CZ - 2.0;
    if (zSouth - zNorth > 2.0) {
      colWarm.pushAABB(x0, paveY, zNorth, x1, paveY + 0.042, zSouth);
    }
  }
  // 中心岛外围同心暖石环带（R = 9.5..12.2m）
  pushEllipticalAnnulus(colWarm, SUN_CX, SUN_CZ, SUN_ISLAND_R, SUN_ISLAND_R, 12.2, 12.2, paveY, paveY + 0.044, paveY + 0.044, 48);

  // (D) 正中抬升圆形绿岛与纪念雕塑基座（Center (-551, -592), R = 9.5m）
  // 白色阶梯花岗岩圆池壁（R = 8.4..9.5m）
  pushEllipticalAnnulus(colCream, SUN_CX, SUN_CZ, 8.4, 8.4, SUN_ISLAND_R, SUN_ISLAND_R, sqY, sqY + 0.42, sqY + 0.42, 48);
  // 郁郁葱葱环形深绿常绿草坪与矮灌木环（R = 4.6..8.4m）+ 隐藏式同心实体碰撞肋（高 +1.32m 深埋于 +1.50m 圆润灌木内，零露馅！）
  pushEllipticalAnnulus(colMidFoliage, SUN_CX, SUN_CZ, 4.6, 4.6, 8.4, 8.4, sqY, sqY + 0.62, sqY + 0.46, 40);
  pushEllipticalAnnulus(colHedgeWalkCap, SUN_CX, SUN_CZ, 4.9, 4.9, 8.0, 8.0, sqY + 0.96, sqY + 1.04, sqY + 1.04, 32);
  for (let rr = 4.85; rr <= 8.15; rr += 0.44) {
    pushEllipticalAnnulus(colDarkFoliage, SUN_CX, SUN_CZ, rr, rr, rr + 0.045, rr + 0.045, sqY, sqY + 1.32, sqY + 1.32, 32);
  }
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    for (const sr of [5.65, 7.35]) {
      const h = hash2D(Math.cos(a) * sr, Math.sin(a) * sr, 37);
      pushFacetedEllipsoid(colDarkFoliage, SUN_CX + Math.cos(a) * sr, sqY + 0.92 + h * 0.06, SUN_CZ + Math.sin(a) * sr, 1.32, 0.64, 1.32, 8, 5);
    }
  }
  // 中心圆形汉白玉纪念雕塑台座（R = 0..4.6m）与精致金色腾飞城雕
  colCream.pushCylinder(SUN_CX, sqY, SUN_CZ, 4.65, 4.25, 0.92, 24);
  colWarm.pushCylinder(SUN_CX, sqY + 0.92, SUN_CZ, 3.2, 2.8, 0.48, 16);
  colStoneDark.pushCylinder(SUN_CX, sqY + 1.40, SUN_CZ, 2.1, 1.75, 0.62, 12);
  // 中央纪念铜金主题雕塑（简洁凝练双翼腾飞流线体 + 顶冠星辉，100% 实心）
  const scY = sqY + 2.02;
  for (let arm = 0; arm < 3; arm++) {
    const baseA = (arm / 3) * Math.PI * 2;
    let prev = null;
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const a = baseA + t * Math.PI * 1.05;
      const r = 1.25 * (1 - t * 0.7) + Math.sin(t * Math.PI) * 0.65;
      const cur = [SUN_CX + Math.cos(a) * r, scY + t * 5.2, SUN_CZ + Math.sin(a) * r];
      if (prev) colGold.pushTube(prev, cur, 0.24 * (1 - t * 0.4), 7);
      prev = cur;
    }
  }
  pushFacetedEllipsoid(colGold, SUN_CX, scY + 5.45, SUN_CZ, 0.85, 0.85, 0.85, 10, 5);
  pushStar3D(colGold, SUN_CX, scY + 6.55, SUN_CZ, 0.64, 0.25, 0.20, 0);
  pushStar3D(colGold, SUN_CX, scY + 6.55, SUN_CZ, 0.64, 0.25, 0.20, Math.PI * 0.5);

  // (E) 4 组对称弧形深绿修剪灌木弯月花带（arcgis-02 太阳广场最具辨识度的 (( O )) 弯月绿翼！）
  // 内侧一对紧凑弯月（东西贴近中心圆岛两侧偏南）+ 外侧一对舒展大弯月（合抱南半圆）
  const crescentBeds = [
    // 内西弯月 & 内东弯月
    { rIn: 12.6, rOut: 16.4, a0: 2.38, a1: 3.18, segs: 12 },
    { rIn: 12.6, rOut: 16.4, a0: -0.04, a1: 0.76, segs: 12 },
    // 外西大弯月 & 外东大弯月
    { rIn: 20.6, rOut: 25.4, a0: 2.02, a1: 2.94, segs: 16 },
    { rIn: 20.6, rOut: 25.4, a0: 0.20, a1: 1.12, segs: 16 },
  ];
  for (const cb of crescentBeds) {
    // 洁白花岗岩弧形花池围边
    pushEllipticalAnnulus(colCream, SUN_CX, SUN_CZ, cb.rIn, cb.rIn, cb.rOut, cb.rOut, sqY, sqY + 0.36, sqY + 0.36, cb.segs, cb.a0, cb.a1);
    // 内部饱满深绿修剪常绿灌木主脊 + 隐藏式同心实体碰撞肋（距池沿仅 0.26m < 玩家半径 0.32m，高 +1.32m 深埋于 +1.50m 叶冠内零露馅！）
    pushEllipticalAnnulus(
      colDarkFoliage,
      SUN_CX,
      SUN_CZ,
      cb.rIn + 0.24,
      cb.rIn + 0.24,
      cb.rOut - 0.24,
      cb.rOut - 0.24,
      sqY + 0.22,
      sqY + 1.26,
      sqY + 1.18,
      cb.segs,
      cb.a0 + 0.02,
      cb.a1 - 0.02
    );
    pushEllipticalAnnulus(
      colHedgeWalkCap,
      SUN_CX,
      SUN_CZ,
      cb.rIn + 0.36,
      cb.rIn + 0.36,
      cb.rOut - 0.36,
      cb.rOut - 0.36,
      sqY + 0.96,
      sqY + 1.04,
      sqY + 1.04,
      cb.segs,
      cb.a0 + 0.04,
      cb.a1 - 0.04
    );
    for (let rr = cb.rIn + 0.26; rr <= cb.rOut - 0.26; rr += 0.44) {
      pushEllipticalAnnulus(
        colDarkFoliage,
        SUN_CX,
        SUN_CZ,
        rr,
        rr,
        rr + 0.045,
        rr + 0.045,
        sqY,
        sqY + 1.32,
        sqY + 1.32,
        cb.segs,
        cb.a0 + 0.03,
        cb.a1 - 0.03
      );
    }
    // 沿弧线密布立体修剪深绿灌木球团（完整包覆内部防穿透肋，航拍如浓墨绿丝带般饱满分明！）
    const rMid = (cb.rIn + cb.rOut) * 0.5;
    const rHalf = (cb.rOut - cb.rIn) * 0.46;
    const count = Math.round((cb.a1 - cb.a0) * rMid / 1.15);
    for (let k = 0; k <= count; k++) {
      const a = cb.a0 + 0.04 + ((cb.a1 - cb.a0 - 0.08) * k) / Math.max(1, count);
      const px = SUN_CX + Math.cos(a) * rMid;
      const pz = SUN_CZ + Math.sin(a) * rMid;
      const h = hash2D(px, pz, 47);
      pushFacetedEllipsoid(colDarkFoliage, px, sqY + 0.98 + h * 0.08, pz, rHalf * 1.18, 0.60 + h * 0.10, rHalf * 1.18, 8, 5);
    }
  }

  // (F) 北半弧一圈标志性「金黄花乔木（黄花风铃木）」！（1:1 对标 arcgis-02 太阳广场北缘金色花环！）
  const goldenHaloTrees = [];
  const haloAngles = [
    // 西北弧 6 株（从正西稍北顺延至北阶西侧）
    -Math.PI * 0.96, -Math.PI * 0.89, -Math.PI * 0.82, -Math.PI * 0.76, -Math.PI * 0.71, -Math.PI * 0.66,
    // 东北弧 6 株（从北阶东侧顺延至正东稍北）
    -Math.PI * 0.34, -Math.PI * 0.29, -Math.PI * 0.24, -Math.PI * 0.18, -Math.PI * 0.11, -Math.PI * 0.04,
  ];
  for (const a of haloAngles) {
    const r = 33.4;
    const tx = SUN_CX + Math.cos(a) * r;
    const tz = SUN_CZ + Math.sin(a) * r;
    // 精致圆形花岗岩树池
    colCream.pushCylinder(tx, paveY, tz, 1.35, 1.30, 0.22, 10);
    const h = hash2D(tx, tz, 83);
    goldenHaloTrees.push({
      x: tx,
      y: paveY + 0.12,
      z: tz,
      rotY: h * Math.PI * 2,
      sx: 0.90 + h * 0.20,
      sy: 0.96 + ((h * 1.5) % 1) * 0.18,
      sz: 0.90 + h * 0.20,
      kind: 'yellow',
    });
  }
  mountTreeInstances(group, goldenHaloTrees, 'SunCircleGoldenHalo', materialLib, sharedProtos);

  // 太阳广场环周双臂灯杆与向心石木长椅
  const sunLamps = [];
  const sunBenches = [];
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    sunLamps.push({
      x: SUN_CX + Math.cos(a) * (SUN_OUTER_R - 1.2),
      y: paveY,
      z: SUN_CZ + Math.sin(a) * (SUN_OUTER_R - 1.2),
      rotY: -a,
    });
    if (Math.abs(Math.sin(a)) < 0.82) {
      sunBenches.push({
        x: SUN_CX + Math.cos(a) * (SUN_INNER_R - 1.8),
        y: paveY,
        z: SUN_CZ + Math.sin(a) * (SUN_INNER_R - 1.8),
        rotY: Math.atan2(-Math.cos(a), -Math.sin(a)),
      });
    }
  }
  const botMats = getCbdBotanicalMaterials(materialLib);
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampPole, materialLib.get('roadLampPole'), sunLamps, 'SunPlazaLampPoles', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  // collision-allow-passthrough: overhead park lamp globes at +5.4m
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampHead, materialLib.get('roadLampHead'), sunLamps, 'SunPlazaLampGlobes', {
      group,
      castShadow: false,
    }),
    { obstacle: false, walkable: false }
  );
  addBenchRow(group,sunBenches,.493,2.24,'广场长椅');
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchStone, materialLib.get('cbdPlazaWarm'), sunBenches, 'SunPlazaBenchPiers', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchWood, botMats.benchTimberMat, sunBenches, 'SunPlazaBenchSlats', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchMetal, materialLib.get('fqMetalDark'), sunBenches, 'SunPlazaBenchBrackets', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  // 装配静态网格
  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'NorthAndSunPlazaGraniteLight',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'NorthAndSunPlazaGraniteWarm',
    softEdges: true,
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colCream.toGeometry(), materialLib.get('cbdBubugaoCream'), materialLib, {
    name: 'NorthAndSunPlazaMarble',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, colStoneDark.toGeometry(), materialLib.get('cbdBubugaoStone'), materialLib, {
    name: 'SunPlazaCofferedInlays',
    edges: false,
  });
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colDarkFoliage.toGeometry(), 0.42), botMats.shrubDeepMat, materialLib, {
      name: 'SunPlazaCrescentHedges',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colMidFoliage.toGeometry(), 0.48), botMats.shrubBrightMat, materialLib, {
      name: 'SunIslandLawnRing',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colHedgeWalkCap.toGeometry(), 0.65), botMats.soilMulchMat, materialLib, {
      name: 'SunPlazaCrescentWalkCaps',
      edges: false,
      castShadow: false,
      // collision-allow-passthrough: embedded walkable safety cap buried inside solid obstacle crescent hedges
      obstacle: false,
      walkable: true,
    }),
    { obstacle: false, walkable: true, skipAnimeOutline: true }
  );
  addMeshWithEdges(group, colGold.toGeometry(), materialLib.get('cbdSignGold'), materialLib, {
    name: 'SunIslandMonumentGold',
    softEdges: true,
    edgeAngle: 34,
  });
  tagSolidMesh(
    addMeshWithEdges(group, colTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
      name: 'SunPlazaAccentTrim',
      softEdges: true,
      edgeAngle: 34,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  if (!colFlagRed.isEmpty()) {
    addMeshWithEdges(group, colFlagRed.toGeometry(), materialLib.get('cbdSignRed'), materialLib, {
      name: 'NorthFlagDaisFlags',
      edges: false,
      // collision-allow-passthrough: elevated flags at +11m atop flagpoles
      obstacle: false,
    });
  }

  return group;
}

// ---------------------------------------------------------------------------
// 4. 子组 2：PeoplesSquareReflectingCanal
//    中南长条镜面音乐喷泉水池（方池 14.4m² -> 窄水道石桥 -> 108m×18.4m 长条深碧喷泉池 + 半圆 U 状弧尾）
// ---------------------------------------------------------------------------
function buildReflectingCanal(sqY, materialLib, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'PeoplesSquareReflectingCanal';

  const poolBedY = sqY - 0.54; // -2.58m 深沉实心池底（透出深碧镜面水感）
  const poolSlabBotY = poolBedY - 0.24;
  const wallTopY = sqY + 0.36;
  const copingTopY = wallTopY + 0.06;
  const waterTopY = sqY + 0.22; // 距池底 76cm，0 Z-fighting
  const waterBotY = sqY + 0.10;
  const promY = sqY + 0.045;

  const colLight = createCollector();
  const colWarm = createCollector();
  const colCream = createCollector();
  const colDeepBed = createCollector();
  const colWater = createCollector();
  const colJet = createCollector();
  const colMetal = createCollector();
  const colTrim = createCollector();
  const colHedge = createCollector();

  const outerRing = buildCanalFootprintRing(0);
  const innerRing = buildCanalFootprintRing(CANAL_WALL_T);
  const copingOuter = buildCanalFootprintRing(-0.12);
  const copingInner = buildCanalFootprintRing(CANAL_WALL_T + 0.06);

  // 4.1 连续深碧池底实心底板 + 连续白石池壁 + 顶部压顶坐石（全部严格按同一连续轮廓生成，0 缝隙 0 Z-fighting！）
  colDeepBed.pushExtrudedPolygon(outerRing, poolSlabBotY, poolBedY);
  colCream.pushExtrudedPolygon(outerRing, poolBedY, wallTopY, { holes: [innerRing] });
  colLight.pushExtrudedPolygon(copingOuter, wallTopY, copingTopY, { holes: [copingInner] });

  // 4.2 连续深碧色清澈镜面水体（实心厚水板）
  const waterRing = buildCanalFootprintRing(CANAL_WALL_T + 0.03);
  colWater.pushExtrudedPolygon(waterRing, waterBotY, waterTopY);

  // 4.3 窄水道跨池平步石桥（Z = -502.0，衔接方池与长条主池）
  const bridgeTopY = sqY + 0.48;
  const bridgeBotY = sqY + 0.28;
  const bridgeHalfW = 2.4;
  colCream.pushAABB(SQ_CX - RILL_HALF - 0.5, bridgeBotY, RILL_BRIDGE_Z - bridgeHalfW, SQ_CX + RILL_HALF + 0.5, bridgeTopY, RILL_BRIDGE_Z + bridgeHalfW);
  colWarm.pushAABB(SQ_CX - RILL_HALF - 0.3, bridgeTopY, RILL_BRIDGE_Z - 1.4, SQ_CX + RILL_HALF + 0.3, bridgeTopY + 0.025, RILL_BRIDGE_Z + 1.4);
  for (const side of [-1, 1]) {
    colCream.pushAABB(
      SQ_CX - RILL_HALF - 0.5,
      bridgeTopY,
      RILL_BRIDGE_Z + side * (bridgeHalfW - 0.18) - 0.15,
      SQ_CX + RILL_HALF + 0.5,
      bridgeTopY + 0.20,
      RILL_BRIDGE_Z + side * (bridgeHalfW - 0.18) + 0.15
    );
    buildStairFlight(colCream, {
      start: [SQ_CX + side * (RILL_HALF + 2.0), RILL_BRIDGE_Z],
      end: [SQ_CX + side * (RILL_HALF + 0.45), RILL_BRIDGE_Z],
      y0: promY,
      y1: bridgeTopY,
      width: bridgeHalfW * 2,
      stepCount: 2,
      solidBase: true,
      baseY: sqY,
    });
  }

  // 4.4 长条喷泉池中央音乐喷泉阵列 + U 形弧尾喷泉焦点（严格还原 arcgis-02 池中韵律水纹与喷头列）
  // 北方池静水中心精致低矮涌泉石座
  colMetal.pushCylinder(SQ_CX, poolBedY, (SQPOOL_Z0 + SQPOOL_Z1) * 0.5, 0.65, 0.45, waterTopY - poolBedY + 0.16, 8);
  colJet.pushCylinder(SQ_CX, waterTopY + 0.16, (SQPOOL_Z0 + SQPOOL_Z1) * 0.5, 0.16, 0.36, 2.2, 8);

  // 长条主池三座焦点喷泉岛（Z = -476, -442, -404）：8.8m 纤细收尖主水针 + 轻盈羽状水尖 + 双层同心抛物线水弧（内 6 束 6.0m / 外 8 束 3.8m）
  const focalZs = [-476.0, -442.0, -404.0];
  for (const fz of focalZs) {
    colWarm.pushCylinder(SQ_CX, poolBedY, fz, 2.2, 1.9, waterTopY - poolBedY + 0.18, 10);
    colMetal.pushCylinder(SQ_CX, waterTopY + 0.18, fz, 0.36, 0.24, 0.35, 8);
    // 向上自然收细的纤巧主水针（rBot=0.24 -> rTop=0.06, H=8.8m）+ 轻盈小巧羽状喷尖（r=0.22）
    colJet.pushCylinder(SQ_CX, waterTopY + 0.52, fz, 0.24, 0.06, 8.8, 8);
    pushFacetedEllipsoid(colJet, SQ_CX, waterTopY + 9.36, fz, 0.22, 0.34, 0.22, 6, 3);
    // 内环 6 束高扬纤细水弧（顶高 ~6.0m，管径 0.056m）
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      pushParabolicWaterArc(
        colJet,
        [SQ_CX + Math.cos(a) * 0.48, waterTopY + 0.50, fz + Math.sin(a) * 0.48],
        [SQ_CX + Math.cos(a) * 3.25, waterTopY + 0.04, fz + Math.sin(a) * 3.25],
        waterTopY + 6.0,
        0.056,
        5,
        4
      );
    }
    // 外环 8 束舒展水弧（错峰半角，顶高 ~3.8m，管径 0.065m）
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      pushParabolicWaterArc(
        colJet,
        [SQ_CX + Math.cos(a) * 0.95, waterTopY + 0.44, fz + Math.sin(a) * 0.95],
        [SQ_CX + Math.cos(a) * 5.45, waterTopY + 0.04, fz + Math.sin(a) * 5.45],
        waterTopY + 3.8,
        0.065,
        5,
        4
      );
    }
  }

  for (let z = -488.0; z <= -396.0; z += 6.0) {
    if (focalZs.some((fz) => Math.abs(z - fz) < 4.5)) continue;
    colMetal.pushCylinder(SQ_CX, poolBedY, z, 0.22, 0.15, waterTopY - poolBedY + 0.14, 6);
    const jh = 3.4 + (Math.abs(Math.round(z)) % 3) * 0.65;
    colJet.pushCylinder(SQ_CX, waterTopY + 0.12, z, 0.14, 0.045, jh, 6);
    for (const side of [-1, 1]) {
      const nx = SQ_CX + side * 4.8;
      colMetal.pushCylinder(nx, poolBedY, z, 0.15, 0.10, waterTopY - poolBedY + 0.08, 6);
      pushParabolicWaterArc(colJet, [nx, waterTopY + 0.10, z], [SQ_CX + side * 0.9, waterTopY + 0.04, z], waterTopY + 3.2, 0.062, 6, 5);
    }
  }

  // U 形弧尾内环优雅弧形喷水环（呼应半圆弧尾）
  for (let i = 1; i <= 5; i++) {
    const a = (i / 6) * Math.PI;
    const rx = SQ_CX + Math.cos(a) * 4.6;
    const rz = CANAL_U_CZ + Math.sin(a) * 4.6;
    colMetal.pushCylinder(rx, poolBedY, rz, 0.16, 0.11, waterTopY - poolBedY + 0.10, 6);
    pushParabolicWaterArc(colJet, [rx, waterTopY + 0.12, rz], [SQ_CX, waterTopY + 0.04, CANAL_U_CZ], waterTopY + 3.6, 0.08, 6);
  }

  // 4.5 水池北端石板前场（衔接太阳广场南阶与方池，X ∈ [-573, -529], Z ∈ [-545, -493.8]，精准扣去方池与水道）
  const upperCutout = ensureCCW([
    [SQ_CX - SQPOOL_HALF - 0.15, SQPOOL_Z0 - 0.15],
    [SQ_CX + SQPOOL_HALF + 0.15, SQPOOL_Z0 - 0.15],
    [SQ_CX + SQPOOL_HALF + 0.15, SQPOOL_Z1 + 0.15],
    [SQ_CX + RILL_HALF + 0.15, SQPOOL_Z1 + 0.15],
    [SQ_CX + RILL_HALF + 0.15, RILL_Z1 + 0.15],
    [SQ_CX - RILL_HALF - 0.15, RILL_Z1 + 0.15],
    [SQ_CX - RILL_HALF - 0.15, SQPOOL_Z1 + 0.15],
    [SQ_CX - SQPOOL_HALF - 0.15, SQPOOL_Z1 + 0.15],
  ]);
  colLight.pushExtrudedPolygon(
    [
      [-573.0, -545.0],
      [-529.0, -545.0],
      [-529.0, -493.8],
      [-573.0, -493.8],
    ],
    sqY,
    promY,
    { holes: [upperCutout] }
  );

  // 4.6 长条水池东西紧贴亲水漫步道（X ∈ [-571, -560.4] & [-541.6, -531], Z ∈ [-493.8, -396.0]）
  const promBands = [-493.8, -476.0, -456.0, -435.5, -428.5, -412.0, -396.0];
  for (const [px0, px1] of [
    [-571.0, SQ_CX - CANAL_HALF - 0.14],
    [SQ_CX + CANAL_HALF + 0.14, -531.0],
  ]) {
    for (let i = 0; i < promBands.length - 1; i++) {
      const target = i % 2 === 1 ? colWarm : colLight;
      target.pushAABB(px0, sqY, promBands[i], px1, promY, promBands[i + 1]);
    }
  }

  // 4.7 池畔对称规整行道树列（清晰复刻 arcgis-02 水池左右紧贴的整齐绿色树点列，避让 Z=-432 十字路口）
  const canalTrees = [];
  for (let z = -488.0; z <= -400.0; z += 9.5) {
    if (Math.abs(z - -432.0) < 4.2) continue;
    for (const tx of [-565.8, -536.2]) {
      colCream.pushAABB(tx - 1.15, promY, z - 1.15, tx + 1.15, promY + 0.14, z + 1.15);
      colHedge.pushAABB(tx - 0.85, promY + 0.14, z - 0.85, tx + 0.85, promY + 0.30, z + 0.85);
      const h = hash2D(tx, z, 151);
      canalTrees.push({
        x: tx,
        y: promY + 0.10,
        z,
        rotY: h * Math.PI * 2,
        sx: 0.72 + h * 0.16, // 精巧规整的池畔修剪行道乔木，既形成林荫又不遮挡长条镜面水池！
        sy: 0.94 + ((h * 1.4) % 1) * 0.14,
        sz: 0.72 + h * 0.16,
        kind: h < 0.55 ? 'dark' : 'mid',
      });
    }
  }
  mountTreeInstances(group, canalTrees, 'CanalAvenue', materialLib, sharedProtos);

  // 池畔观水灯杆、长椅与垃圾箱
  const canalLamps = [];
  const canalBenches = [];
  const canalBins = [];
  for (const z of [-520, -488, -468, -448, -420, -400]) {
    canalLamps.push({ x: -562.2, y: promY, z, rotY: Math.PI * 0.5 });
    canalLamps.push({ x: -539.8, y: promY, z, rotY: Math.PI * 0.5 });
  }
  for (const z of [-482, -462, -442, -414]) {
    canalBenches.push({ x: -568.5, y: promY, z, rotY: Math.PI * 0.5 });
    canalBenches.push({ x: -533.5, y: promY, z, rotY: -Math.PI * 0.5 });
    canalBins.push({ x: -568.6, y: promY, z: z + 2.0, rotY: Math.PI * 0.5 });
    canalBins.push({ x: -533.4, y: promY, z: z + 2.0, rotY: -Math.PI * 0.5 });
  }
  const botMats = getCbdBotanicalMaterials(materialLib);
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampPole, materialLib.get('roadLampPole'), canalLamps, 'CanalLampPoles', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  // collision-allow-passthrough: overhead park lamp globes at +5.4m
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampHead, materialLib.get('roadLampHead'), canalLamps, 'CanalLampGlobes', {
      group,
      castShadow: false,
    }),
    { obstacle: false, walkable: false }
  );
  addBenchRow(group,canalBenches,.493,2.24,'广场长椅');
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchStone, materialLib.get('cbdPlazaWarm'), canalBenches, 'CanalBenchPiers', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchWood, botMats.benchTimberMat, canalBenches, 'CanalBenchSlats', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchMetal, materialLib.get('fqMetalDark'), canalBenches, 'CanalBenchBrackets', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.binBody, materialLib.get('fqMetalDark'), canalBins, 'CanalTrashBody', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.binCap, materialLib.get('cbdPlazaWarm'), canalBins, 'CanalTrashCap', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'CanalPromenadeLight',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'CanalPromenadeWarm',
    softEdges: true,
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colCream.toGeometry(), materialLib.get('cbdBubugaoCream'), materialLib, {
    name: 'CanalWallsAndBridge',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, colDeepBed.toGeometry(), materialLib.get('riverBed'), materialLib, {
    name: 'CanalDeepTealBed',
    edges: false,
  });
  addMeshWithEdges(group, colWater.toGeometry(), materialLib.get('cbdPlazaWater'), materialLib, {
    name: 'CanalMirrorWaterSurface',
    edges: false,
    castShadow: false,
    receiveShadow: true,
  });
  addMeshWithEdges(group, colJet.toGeometry(), materialLib.get('fqWaterJet'), materialLib, {
    name: 'CanalFountainJets',
    edges: false,
    castShadow: false,
    // collision-allow-passthrough: water fountain jets inside reflecting pool
    obstacle: false,
  });
  addMeshWithEdges(group, colMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'CanalNozzleHardware',
    softEdges: true,
    edgeAngle: 35,
  });
  addMeshWithEdges(group, colTrim.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'CanalBridgeTrim',
    softEdges: true,
    edgeAngle: 35,
  });
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colHedge.toGeometry(), 0.45), botMats.shrubDeepMat, materialLib, {
      name: 'CanalTreePitShrubs',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false, skipAnimeOutline: true }
  );

  return group;
}

// ---------------------------------------------------------------------------
// 5. 子组 3：PeoplesSquareSouthSunCircle
//    南端半圆剧场 6 级同心大踏步 + 南端暗石焦点圆盘 + 面向龙城路全宽大阶 + 双白色肋骨现代遮阳廊亭
// ---------------------------------------------------------------------------

/** 构造一座标志性白色肋骨现代遮阳廊亭（对应 arcgis-02 西南角 (-602,-350) 与东南角 (-500,-350) 亮白条肋亭！） */
function pushWhiteRibbedPavilion(colWarm, colCream, colWhiteRib, colWood, colMetal, cx, cz, sqY) {
  const w = 22.0;
  const d = 8.4;
  const deckY = sqY + 0.36;
  const eaveY = deckY + 3.55;

  // 实心花岗岩宽大台座（22.8m × 9.2m）+ 洁白面层
  colWarm.pushBox(cx, sqY + 0.18, cz, w + 0.8, 0.36, d + 0.8, 0);
  colCream.pushBox(cx, deckY + 0.03, cz, w, 0.06, d, 0);

  // 6 对现代纤细双排支撑钢柱（清晰支撑 6 跨肋骨遮阳顶）
  const bayCount = 6;
  const bayW = w / bayCount;
  for (let i = 0; i <= bayCount; i++) {
    const px = cx - w * 0.5 + i * bayW;
    for (const sideZ of [-1, 1]) {
      const pz = cz + sideZ * (d * 0.36);
      colCream.pushBox(px, deckY + 0.22, pz, 0.42, 0.44, 0.42, 0);
      colMetal.pushCylinder(px, deckY + 0.44, pz, 0.12, 0.11, eaveY - deckY - 0.44, 8);
    }
    // 顶部横向白色雕塑肋梁
    colWhiteRib.pushBox(px, eaveY + 0.14, cz, 0.34, 0.28, d + 1.2, 0);
  }

  // 标志性「波浪折面白色肋骨遮阳顶棚」（6 组并排亮白双坡折面肋骨伞棚，航拍清晰如白色百叶翼！）
  for (let i = 0; i < bayCount; i++) {
    const bx = cx - w * 0.5 + (i + 0.5) * bayW;
    const halfBay = bayW * 0.46;
    const ridgeY = eaveY + 0.96;
    // 左坡面与右坡面实心折板（组成棱角分明的立体肋骨顶）
    colWhiteRib.pushOrientedBox(bx - halfBay * 0.5, (eaveY + ridgeY) * 0.5 + 0.18, cz, halfBay * 1.12, 0.18, d + 1.1, 0, 0, 0.34);
    colWhiteRib.pushOrientedBox(bx + halfBay * 0.5, (eaveY + ridgeY) * 0.5 + 0.18, cz, halfBay * 1.12, 0.18, d + 1.1, 0, 0, -0.34);
    // 顶部脊线白色封顶压脊
    colWhiteRib.pushBox(bx, ridgeY + 0.18, cz, 0.28, 0.22, d + 1.16, 0);
  }
  // 前后檐口白色连续收边飘带
  for (const sideZ of [-1, 1]) {
    colWhiteRib.pushBox(cx, eaveY + 0.24, cz + sideZ * (d * 0.5 + 0.55), w + 0.6, 0.24, 0.22, 0);
  }

  // 亭下长排实木休憩坐凳
  for (const ox of [-6.0, 0.0, 6.0]) {
    colWarm.pushBox(cx + ox - 1.4, deckY + 0.22, cz, 0.24, 0.44, 0.72, 0);
    colWarm.pushBox(cx + ox + 1.4, deckY + 0.22, cz, 0.24, 0.44, 0.72, 0);
    colWood.pushBox(cx + ox, deckY + 0.47, cz, 3.6, 0.08, 0.78, 0);
  }
}

function buildSouthAmphitheaterAndPavilions(sqY, materialLib, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'PeoplesSquareSouthSunCircle';

  const paveY = sqY + 0.045;

  const colLight = createCollector();
  const colWarm = createCollector();
  const colCream = createCollector();
  const colWhiteRib = createCollector();
  const colDarkMedallion = createCollector();
  const colWood = createCollector();
  const colMetal = createCollector();

  // 5.1 紧贴喷泉池 U 形南端的同心半圆形环抱大踏步（center = (-551, -396), R = 9.4m -> 29.6m, 南半圆 [0, π]）
  // 内环亲水环道（R = 9.35..13.2m）
  pushEllipticalAnnulus(colLight, SQ_CX, CANAL_U_CZ, CANAL_HALF + 0.15, CANAL_HALF + 0.15, 13.2, 13.2, sqY, paveY, paveY, 36, 0, Math.PI);

  // 6 级同心半圆形剧场大踏步（非重叠逐环外推，清晰复刻 arcgis-02 底部弧形同心阶梯！）
  const tierCount = 6;
  const tierDepth = 2.7;
  for (let i = 0; i < tierCount; i++) {
    const rIn = 13.2 + i * tierDepth;
    const rOut = rIn + tierDepth;
    // 外高内低的微坡观水剧场踏步（每级 +0.16m，南端外缘顺接南广场高差平缓流畅）
    const yTop = paveY + 0.06 + (tierCount - 1 - i) * 0.14;
    const col = i % 2 === 0 ? colWarm : colLight;
    pushEllipticalAnnulus(col, SQ_CX, CANAL_U_CZ, rIn, rIn, rOut, rOut, sqY, yTop, yTop, 36, 0, Math.PI);
    // 每一级精致汉白玉弧形踏面压边
    pushEllipticalAnnulus(colCream, SQ_CX, CANAL_U_CZ, rIn, rIn, rIn + 0.34, rIn + 0.34, yTop, yTop + 0.024, yTop + 0.024, 36, 0, Math.PI);
  }

  // 5.2 南端圆形前场 + 居中暗石焦点圆盘（(-551, -363.2), R = 5.8m — 精准还原 arcgis-02 底部暗色圆点！）
  // 使用左右两片非自交多边形完美贴合半圆外弧（R = 29.4m）与南缘大阶（Z = -352.0）
  const rOuterArc = 13.2 + tierCount * tierDepth; // 29.4m
  const buildSideApron = (signX) => {
    const pts = [];
    const startA = signX > 0 ? 0 : Math.PI * 0.5;
    const endA = signX > 0 ? Math.PI * 0.5 : Math.PI;
    for (let i = 0; i <= 12; i++) {
      const a = startA + ((endA - startA) * i) / 12;
      pts.push([SQ_CX + Math.cos(a) * rOuterArc, CANAL_U_CZ + Math.sin(a) * rOuterArc]);
    }
    if (signX > 0) {
      pts.push([SQ_CX, -352.0], [SQ_CX + 39.0, -352.0], [SQ_CX + 39.0, -396.0]);
    } else {
      pts.push([SQ_CX - 39.0, -396.0], [SQ_CX - 39.0, -352.0], [SQ_CX, -352.0]);
    }
    colLight.pushExtrudedPolygon(pts, sqY, paveY);
  };
  buildSideApron(1);
  buildSideApron(-1);

  // 居中暗石焦点圆盘（(-551, -363.2), R = 5.6m，带洁白花岗岩外环框）
  const medCz = -363.2;
  pushEllipticalAnnulus(colDarkMedallion, SQ_CX, medCz, 0, 0, 5.1, 5.1, paveY, paveY + 0.032, paveY + 0.032, 32);
  pushEllipticalAnnulus(colCream, SQ_CX, medCz, 5.1, 5.1, 5.8, 5.8, paveY, paveY + 0.038, paveY + 0.038, 32);

  // 5.3 面向龙城路/五一路全宽礼仪大阶梯（X ∈ [-590, -512], Z ∈ [-352.0, -336.0]，5 级宽阔大气横向石阶！）
  for (let i = 0; i < 5; i++) {
    const z0 = -352.0 + i * 3.2;
    const z1 = z0 + 3.2;
    const col = i % 2 === 0 ? colWarm : colLight;
    const h = paveY + 0.03 + (4 - i) * 0.04;
    col.pushAABB(-590.0, sqY, z0, -512.0, h, z1);
    colCream.pushAABB(-590.0, h, z1 - 0.30, -512.0, h + 0.02, z1);
  }

  // 5.4 西南角 (-602, -350) 与东南角 (-500, -350) 双座标志性白色肋骨现代遮阳廊亭！
  pushWhiteRibbedPavilion(colWarm, colCream, colWhiteRib, colWood, colMetal, SW_PAV_X, SOUTH_PAV_Z, sqY);
  pushWhiteRibbedPavilion(colWarm, colCream, colWhiteRib, colWood, colMetal, SE_PAV_X, SOUTH_PAV_Z, sqY);

  // 5.5 紧邻南半圆剧场东西两翼的双簇「金黄花乔木（黄花风铃木）」（1:1 对应 arcgis-02 底部左右两抹明黄花树！）
  const southGoldenTrees = [];
  for (const [tx, tz] of [
    [-574.5, -365.5],
    [-571.5, -358.5],
    [-578.0, -361.0],
    [-527.5, -365.5],
    [-530.5, -358.5],
    [-524.0, -361.0],
  ]) {
    const h = hash2D(tx, tz, 193);
    southGoldenTrees.push({
      x: tx,
      y: paveY,
      z: tz,
      rotY: h * Math.PI * 2,
      sx: 0.86 + h * 0.18,
      sy: 0.96 + ((h * 1.4) % 1) * 0.18,
      sz: 0.86 + h * 0.18,
      kind: 'yellow',
    });
  }
  mountTreeInstances(group, southGoldenTrees, 'SouthGoldenAccent', materialLib, sharedProtos);

  // 南广场双臂迎宾灯杆与石木长椅
  const southLamps = [];
  const southBenches = [];
  for (const x of [-586.0, -568.0, -534.0, -516.0]) {
    southLamps.push({ x, y: paveY, z: -339.0, rotY: 0 });
  }
  for (const x of [-578.0, -564.0, -538.0, -524.0]) {
    southBenches.push({ x, y: paveY, z: -354.5, rotY: Math.PI });
  }
  const botMats = getCbdBotanicalMaterials(materialLib);
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampPole, materialLib.get('roadLampPole'), southLamps, 'SouthPlazaLampPoles', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  // collision-allow-passthrough: overhead park lamp globes at +5.4m
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampHead, materialLib.get('roadLampHead'), southLamps, 'SouthPlazaLampGlobes', {
      group,
      castShadow: false,
    }),
    { obstacle: false, walkable: false }
  );
  addBenchRow(group,southBenches,.493,2.24,'广场长椅');
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchStone, materialLib.get('cbdPlazaWarm'), southBenches, 'SouthPlazaBenchPiers', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchWood, botMats.benchTimberMat, southBenches, 'SouthPlazaBenchSlats', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchMetal, materialLib.get('fqMetalDark'), southBenches, 'SouthPlazaBenchBrackets', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'SouthAmphitheaterLight',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'SouthAmphitheaterWarm',
    softEdges: true,
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colCream.toGeometry(), materialLib.get('cbdBubugaoCream'), materialLib, {
    name: 'SouthAmphitheaterMarble',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, colWhiteRib.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'SouthTwinWhiteRibbedPavilions',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, colDarkMedallion.toGeometry(), materialLib.get('fqPortalMasonry'), materialLib, {
    name: 'SouthFocalDarkMedallion',
    edges: false,
  });
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colWood.toGeometry(), 0.55), botMats.benchTimberMat, materialLib, {
      name: 'SouthPavilionTimberBenches',
      edges: false,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, colMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
      name: 'SouthPavilionSteelColumns',
      softEdges: true,
      edgeAngle: 35,
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );

  return group;
}

// ---------------------------------------------------------------------------
// 6. 子组 4：PeoplesSquareDenseForestWings
//    全园东西浓荫成熟大树林 + 北迎宾树阵 + 十字园路 + 几何阶梯绿坪 + 西翼白色林间亭
// ---------------------------------------------------------------------------
function pushForestKiosk(colWarm, colCream, colWhite, colWood, cx, cz, sqY, isWhiteRoof = false) {
  const deckY = sqY + 0.32;
  const colTopY = deckY + 3.45;
  colWarm.pushBox(cx, sqY + 0.16, cz, 7.6, 0.32, 7.6, 0);
  colCream.pushBox(cx, deckY + 0.03, cz, 6.8, 0.06, 6.8, 0);
  const off = 2.55;
  for (const sx of [-off, off]) {
    for (const sz of [-off, off]) {
      colCream.pushBox(cx + sx, deckY + 0.24, cz + sz, 0.44, 0.48, 0.44, 0);
      colWood.pushBox(cx + sx, deckY + 0.48 + 1.48, cz + sz, 0.30, 2.96, 0.30, 0);
    }
  }
  const roofCol = isWhiteRoof ? colWhite : colCream;
  roofCol.pushBox(cx, colTopY + 0.20, cz, 8.4, 0.26, 8.4, 0);
  roofCol.pushBox(cx, colTopY + 0.50, cz, 6.0, 0.32, 6.0, 0);
  for (const side of [-1, 1]) {
    colWood.pushBox(cx + side * 2.0, deckY + 0.46, cz, 0.52, 0.08, 3.2, 0);
  }
}

function buildDenseForestWings(sqY, materialLib, sharedProtos, canopyShades) {
  const group = new THREE.Group();
  group.name = 'PeoplesSquareDenseForestWings';

  const lawnY = sqY + 0.14;
  const pathY = sqY + 0.09;

  const colLawnMid = createCollector();
  const colLawnFresh = createCollector();
  const colCurb = createCollector();
  const colPath = createCollector();
  const colCream = createCollector();
  const colWhite = createCollector();
  const colWood = createCollector();
  const colDarkShrub = createCollector();

  // 6.1 十字主园路与蜿蜒林荫小径（精准复刻 arcgis-02 中南段 Z = -432 东西十字轴与林间漫步道）
  const crossAxisW = [[-631.5, -432.0], [-571.0, -432.0]];
  const crossAxisE = [[-531.0, -432.0], [-470.5, -432.0]];
  const westForestWalk = [
    [-606.0, -540.0],
    [-604.0, -496.0],
    [-607.0, -456.0],
    [-605.0, -432.0],
    [-608.0, -396.0],
    [-604.0, -360.0],
  ];
  const eastForestWalk = westForestWalk.map(([x, z]) => [SQ_CX + (SQ_CX - x), z]);

  const allForestPaths = [crossAxisW, crossAxisE, westForestWalk, eastForestWalk];
  pushSolidPathRibbon(colPath, crossAxisW, 2.4, sqY, pathY);
  pushSolidPathRibbon(colPath, crossAxisE, 2.4, sqY, pathY);
  pushSolidPathRibbon(colPath, westForestWalk, 1.65, sqY, pathY);
  pushSolidPathRibbon(colPath, eastForestWalk, 1.65, sqY, pathY);

  // 6.2 全园东西林翼修剪草坪与中南段几何阶梯绿坪（清晰复刻 arcgis-02 喷泉池两侧的明快几何草坪带！）
  const addLawnBox = (x0, z0, x1, z1, fresh = false) => {
    (fresh ? colLawnFresh : colLawnMid).pushAABB(x0, sqY, z0, x1, lawnY, z1);
    colCurb.pushAABB(x0, sqY, z0, x1, lawnY + 0.05, z0 + 0.35);
    colCurb.pushAABB(x0, sqY, z1 - 0.35, x1, lawnY + 0.05, z1);
  };

  // 北浓荫林翼草坪（Z ∈ [-706, -648]，承接天桥东西两侧）
  addLawnBox(-629.5, -706.0, -574.0, -648.0, false);
  addLawnBox(-528.0, -706.0, -472.5, -648.0, false);

  // 中南段北半林翼草坪（Z ∈ [-540, -436]，避开蜿蜒小径分成内外两片，0 Z-fighting！）
  addLawnBox(-629.5, -540.0, -609.0, -436.0, false);
  addLawnBox(-601.0, -540.0, -574.0, -436.0, true);
  addLawnBox(-528.0, -540.0, -501.0, -436.0, true);
  addLawnBox(-493.0, -540.0, -472.5, -436.0, false);

  // 中南十字路口正南标志性「几何阶梯修剪亮绿草坪」（Z ∈ [-428, -408]，arcgis-02 清晰可见的两块亮绿阶梯草坪！）
  for (const side of [-1, 1]) {
    const gx0 = side < 0 ? -600.5 : -528.5;
    const gx1 = side < 0 ? -573.5 : -501.5;
    addLawnBox(gx0, -428.0, gx1, -412.0, true);
    // 抬升第二级修剪亮绿草台（+0.26m）
    colLawnFresh.pushAABB(gx0 + 3.0, lawnY, -425.0, gx1 - 3.0, lawnY + 0.24, -415.0);
    // 周围南翼森林草坪（Z ∈ [-428, -360]，避开西南/东南白色遮阳亭与半圆剧场）
    const ox0 = side < 0 ? -629.5 : -492.5;
    const ox1 = side < 0 ? -610.5 : -472.5;
    addLawnBox(ox0, -428.0, ox1, -360.0, false);
  }

  // 6.3 西翼白色林间景观亭（(-597, -500) 对应 arcgis-02 喷泉池西侧树林中清晰可见的白色屋顶！）+ 东翼林间休憩亭
  const forestKiosks = [
    { x: -597.0, z: -500.0, white: true },
    { x: -505.0, z: -500.0, white: false },
  ];
  for (const k of forestKiosks) {
    pushForestKiosk(colCurb, colCream, colWhite, colWood, k.x, k.z, sqY, k.white);
  }

  // 6.4 密植 ~290 株高低错落、树冠宽大交叠（R = 3.8~5.8m）的成熟浓荫乔木！
  const isBlockedForWingTree = (x, z) => {
    // 严格内缩 5.8m，保证树冠也不探出四面市政道路边界
    if (x < SITE_X0 + 5.8 || x > SITE_X1 - 5.8 || z < SITE_Z0 + 5.8 || z > SITE_Z1 - 5.8) return true;
    if (isInCbdProtectedRoad(x, z, 4.5)) return true;

    // 1) 避让北天桥南口承接大阶前场（Z ∈ [-711, -679], X ∈ [-573, -529]），但允许在 Z ∈ [-677, -650] 种植标志性北中轴迎宾树阵！
    if (x > -573.0 && x < -529.0 && z < -679.0) return true;
    // 2) 避让中北标志性大圆形太阳礼仪广场（R = 48.0m + 2.8m 净空，圆阵清朗大气）
    if (Math.hypot(x - SUN_CX, z - SUN_CZ) < SUN_OUTER_R + 2.6) return true;
    // 3) 避让东西正式铺装前场（Z ∈ [-644, -584] 留出东西礼仪入口开阔感，仅在外缘点缀少量乔木）
    if (z > -638.0 && z < -588.0 && (x < -596.0 || x > -506.0)) return true;
    // 4) 避让中南镜面水池全线（含方池前场与池畔双排林荫道）
    if (x > -573.5 && x < -528.5 && z >= -546.0 && z <= -394.0) return true;
    // 5) 避让南端半圆剧场大踏步（center (-551, -396), R = 32.5m）与南迎宾大阶梯（Z > -356, X ∈ [-592, -510]）
    if (z >= -396.0 && Math.hypot(x - SQ_CX, z - CANAL_U_CZ) < 32.5) return true;
    if (x > -592.0 && x < -510.0 && z > -358.0) return true;
    // 6) 避让西南/东南双白色肋骨现代遮阳廊亭
    if (Math.abs(x - SW_PAV_X) < 13.5 && Math.abs(z - SOUTH_PAV_Z) < 7.2) return true;
    if (Math.abs(x - SE_PAV_X) < 13.5 && Math.abs(z - SOUTH_PAV_Z) < 7.2) return true;
    // 7) 避让中南几何修剪亮绿草坪中心视野带（保持 arcgis-02 中清晰可见的修剪绿坪块！）
    if (z > -426.0 && z < -413.0 && ((x > -598.0 && x < -575.0) || (x > -527.0 && x < -504.0))) return true;
    // 8) 避让林间亭与园路
    for (const k of forestKiosks) {
      if (Math.hypot(x - k.x, z - k.z) < 6.4) return true;
    }
    for (const p of allForestPaths) {
      if (distToPolyline2D(x, z, p) < 2.6) return true;
    }
    return false;
  };

  const wingTrees = [];
  const minTreeDist = 6.9;

  // (A) 北中轴天桥与太阳广场之间的标志性浓郁迎宾大树群（arcgis-02 天桥南阶正下方那簇饱满翠绿大树冠！）
  for (const [tx, tz, sc] of [
    [-551.0, -664.0, 1.32],
    [-558.5, -661.0, 1.18],
    [-543.5, -661.0, 1.18],
    [-564.5, -655.0, 1.24],
    [-537.5, -655.0, 1.24],
    [-569.0, -668.0, 1.14],
    [-533.0, -668.0, 1.14],
  ]) {
    const h = hash2D(tx, tz, 91);
    wingTrees.push({
      x: tx,
      y: sqY,
      z: tz,
      rotY: h * Math.PI * 2,
      sx: sc,
      sy: 1.05 + h * 0.22,
      sz: sc,
      kind: h < 0.65 ? 'dark' : 'mid',
    });
  }

  // (B) 全园东西两翼与北林翼交错六边形密排大乔木林海
  const stepX = 7.8;
  const stepZ = 7.6;
  let rowIdx = 0;
  for (let z = -704.0; z <= -341.0; z += stepZ) {
    const xShift = (rowIdx % 2) * (stepX * 0.5);
    rowIdx++;
    for (let x = -627.5 + xShift; x <= -474.5; x += stepX) {
      const h1 = hash2D(x, z, 31);
      const h2 = hash2D(x, z, 73);
      const h3 = hash2D(x, z, 117);
      const jx = x + (h1 - 0.5) * 2.1;
      const jz = z + (h2 - 0.5) * 2.1;
      if (isBlockedForWingTree(jx, jz)) continue;

      let tooClose = false;
      for (const o of wingTrees) {
        const dx = o.x - jx;
        const dz = o.z - jz;
        if (dx * dx + dz * dz < minTreeDist * minTreeDist) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      // 西北林翼点缀一簇金黄风铃木（对应 arcgis-02 左上角清晰可见的黄花树丛！），外缘点缀柳州粉紫洋紫荆
      const inNwGoldenPocket = jx > -602.0 && jx < -576.0 && jz > -696.0 && jz < -672.0;
      const nearStreetEdge = jx < -620.0 || jx > -482.0 || jz < -697.0;
      let kind = 'dark';
      if (inNwGoldenPocket && h3 > 0.45) {
        kind = 'yellow';
      } else if (nearStreetEdge && h3 > 0.78) {
        kind = 'flower';
      } else if (h3 < 0.46) {
        kind = 'dark';
      } else if (h3 < 0.82) {
        kind = 'mid';
      } else if (h3 < 0.94) {
        kind = 'fresh';
      } else {
        kind = 'flower';
      }

      const scaleXZ = kind === 'flower' || kind === 'yellow' ? 0.92 + h1 * 0.24 : 0.98 + h1 * 0.38;
      const scaleY = kind === 'flower' || kind === 'yellow' ? 0.96 + h2 * 0.20 : 0.98 + h2 * 0.32;
      wingTrees.push({
        x: jx,
        y: lawnY - 0.04,
        z: jz,
        rotY: h3 * Math.PI * 2,
        sx: scaleXZ,
        sy: scaleY,
        sz: scaleXZ,
        kind,
      });
    }
  }

  // 低矮林下灌木点缀（高 <= 0.75m，绝不挡 1.7m 第一人称视线）
  for (let i = 0; i < wingTrees.length; i += 5) {
    const t = wingTrees[i];
    const h = hash2D(t.x, t.z, 211);
    const sx = t.x + Math.cos(h * Math.PI * 2) * 1.3;
    const sz = t.z + Math.sin(h * Math.PI * 2) * 1.3;
    if (!isBlockedForWingTree(sx, sz)) {
      pushFacetedEllipsoid(colDarkShrub, sx, lawnY + 0.30, sz, 1.10, 0.44, 1.05, 6, 4);
    }
  }

  // 迎宾林与北面两翼为成树。保持原有树位，中轴旗杆周围留空，林下能看清天桥台阶。
  for (const tree of wingTrees) {
    const north = tree.z < -630;
    const border = tree.x < -623 || tree.x > -479;
    const entrance = tree.y === sqY;
    const vary = hash2D(tree.x, tree.z, 389);
    const reach = (entrance ? 1.48 : border ? 1.34 : north ? 1.81 : 1.33) + vary * 0.24;
    tree.sx *= reach;
    tree.sz *= reach * (1.06 - 0.15 * vary);
    tree.sy *= (north && !entrance ? 1.44 : 1.22) + 0.35 * vary;
    canopyShades.push({
      x: tree.x, y: (entrance ? sqY : lawnY) + 0.054, z: surveyedAxisZ(tree.z),
      r: 3.21 * tree.sx, depth: 3.1 * tree.sz, alpha: north ? 0.43 : 0.36,
    });
  }
  mountTreeInstances(group, wingTrees, 'ForestWing', materialLib, sharedProtos);

  // 林间园路木长椅与双臂路灯
  const forestBenches = [];
  const forestLamps = [];
  for (let i = 1; i < westForestWalk.length - 1; i++) {
    const [wx, wz] = westForestWalk[i];
    const ex = SQ_CX + (SQ_CX - wx);
    if (i % 2 === 1) {
      forestBenches.push({ x: wx + 2.25, y: pathY, z: wz, rotY: -Math.PI * 0.5 });
      forestBenches.push({ x: ex - 2.25, y: pathY, z: wz, rotY: Math.PI * 0.5 });
    } else {
      forestLamps.push({ x: wx - 2.25, y: pathY, z: wz, rotY: 0 });
      forestLamps.push({ x: ex + 2.25, y: pathY, z: wz, rotY: 0 });
    }
  }
  const botMats = getCbdBotanicalMaterials(materialLib);
  addBenchRow(group,forestBenches,.493,2.24,'广场长椅');
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchStone, materialLib.get('cbdPlazaWarm'), forestBenches, 'ForestBenchPiers', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchWood, botMats.benchTimberMat, forestBenches, 'ForestBenchSlats', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchMetal, materialLib.get('fqMetalDark'), forestBenches, 'ForestBenchBrackets', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampPole, materialLib.get('roadLampPole'), forestLamps, 'ForestLampPoles', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  // collision-allow-passthrough: overhead park lamp globes at +5.4m
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampHead, materialLib.get('roadLampHead'), forestLamps, 'ForestLampGlobes', {
      group,
      castShadow: false,
    }),
    { obstacle: false, walkable: false }
  );

  addMeshWithEdges(group, colLawnMid.toGeometry(), materialLib.get('ybForestMid'), materialLib, {
    name: 'ForestWingLawnsMid',
    edges: false,
  });
  addMeshWithEdges(group, colLawnFresh.toGeometry(), materialLib.get('fqFoliage'), materialLib, {
    name: 'ForestWingLawnsFresh',
    edges: false,
  });
  addMeshWithEdges(group, colCurb.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'ForestWingCurbs',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colPath.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'ForestWingStoneWalks',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colCream.toGeometry(), materialLib.get('cbdBubugaoCream'), materialLib, {
    name: 'ForestKioskMarble',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colWhite.toGeometry(), materialLib.get('cbdDiwangTrim'), materialLib, {
    name: 'ForestWestWhitePavilionRoof',
    edgeAngle: 26,
  });
  tagSolidMesh(
    addMeshWithEdges(group, colWood.toGeometry(), materialLib.get('fqWood'), materialLib, {
      name: 'ForestKioskTimber',
      softEdges: true,
      edgeAngle: 32,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false }
  );
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colDarkShrub.toGeometry(), 0.44), botMats.shrubDeepMat, materialLib, {
      name: 'ForestUnderstoryShrubs',
      edges: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );

  return group;
}

// ---------------------------------------------------------------------------
// 7. 子组 5：PeoplesSquarePerimeterGroves（西侧 park#258 + 东侧 park#282 西缘浓荫补绿）
// ---------------------------------------------------------------------------
function buildPerimeterGroves(resolvedDatums, materialLib, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'PeoplesSquarePerimeterGroves';

  const sampleGround = resolvedDatums.sampleGround || (() => resolvedDatums.groundY ?? CBD_DEFAULT_DATUMS.groundY);
  const gY = resolvedDatums.groundY ?? CBD_DEFAULT_DATUMS.groundY;
  const pathTopY = gY + 0.095;
  const pathBotY = gY - 0.16;

  const colPath = createCollector();
  const colWarm = createCollector();
  const colShrub = createCollector();

  const perimTrees = [];
  const perimBenches = [];
  const perimLamps = [];

  // 7.1 西侧 park#258（X ∈ [-713, -658], Z ∈ [-512, -350]）城市浓荫绿带
  const westParkWalk = [
    [-684.0, -509.0],
    [-678.0, -482.0],
    [-688.0, -456.0],
    [-685.0, -430.0],
    [-679.5, -402.0],
    [-688.5, -376.0],
    [-685.0, -352.0],
  ];
  pushSolidPathRibbon(colPath, westParkWalk, 1.65, pathBotY, pathTopY);

  const pocketCx = -685.0;
  const pocketCz = -430.0;
  pushEllipticalAnnulus(colPath, pocketCx, pocketCz, 0, 0, 5.2, 5.2, pathBotY, pathTopY + 0.015, pathTopY + 0.015, 28);
  pushEllipticalAnnulus(colWarm, pocketCx, pocketCz, 5.2, 5.2, 6.2, 6.2, pathBotY, pathTopY + 0.03, pathTopY + 0.03, 28);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    perimBenches.push({
      x: pocketCx + Math.cos(a) * 4.4,
      y: pathTopY + 0.015,
      z: pocketCz + Math.sin(a) * 4.4,
      rotY: Math.atan2(-Math.cos(a), -Math.sin(a)),
    });
  }
  for (const [wx, wz] of [
    [-679.5, -490.0],
    [-685.5, -458.0],
    [-679.0, -430.0],
    [-682.5, -398.0],
    [-686.0, -366.0],
  ]) {
    perimLamps.push({ x: wx + 2.2, y: pathTopY, z: wz, rotY: 0 });
  }

  const westMinDist = 7.9;
  let wRow = 0;
  for (let z = -508.5; z <= -352.0; z += 9.1) {
    const xOff = (wRow % 2) * 4.4;
    wRow++;
    for (let x = -710.5 + xOff; x <= -660.0; x += 8.9) {
      const h1 = hash2D(x, z, 301);
      const h2 = hash2D(x, z, 409);
      const h3 = hash2D(x, z, 521);
      const jx = x + (h1 - 0.5) * 2.2;
      const jz = z + (h2 - 0.5) * 2.2;
      if (!isInsidePolygonWithMargin(jx, jz, PARK_258_RING, 4.2)) continue;
      if (isInCbdProtectedRoad(jx, jz, 4.5)) continue;
      if (distToPolyline2D(jx, jz, westParkWalk) < 2.65) continue;
      if (Math.hypot(jx - pocketCx, jz - pocketCz) < 7.6) continue;

      let tooClose = false;
      for (const o of perimTrees) {
        const dx = o.x - jx;
        const dz = o.z - jz;
        if (dx * dx + dz * dz < westMinDist * westMinDist) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const nearEastRoadEdge = jx > -667.0;
      let kind = 'dark';
      if (nearEastRoadEdge && h3 > 0.65) kind = 'flower';
      else if (h3 < 0.44) kind = 'dark';
      else if (h3 < 0.80) kind = 'mid';
      else if (h3 < 0.92) kind = 'fresh';
      else kind = 'flower';

      const ty = sampleGround(jx, jz) + 0.04;
      const scaleXZ = kind === 'flower' ? 0.92 + h1 * 0.26 : 0.96 + h1 * 0.34;
      const scaleY = kind === 'flower' ? 0.96 + h2 * 0.22 : 0.98 + h2 * 0.28;
      perimTrees.push({ x: jx, y: ty, z: jz, rotY: h3 * Math.PI * 2, sx: scaleXZ, sy: scaleY, sz: scaleXZ, kind });
      if (h2 > 0.72) pushFacetedEllipsoid(colShrub, jx + 1.1, ty + 0.32, jz - 0.9, 1.05, 0.44, 1.05, 6, 4);
    }
  }

  // 7.2 东侧 park#282 西缘绿带（已与精雕 LiuzhouMuseum.js 西前坪 X∈[-453.2,-442], Z∈[-694,-566] 无缝协调，零穿模零遮挡）
  const eastParkWalk = [
    [-448.5, -564.0],
    [-448.0, -541.5],
  ];
  pushSolidPathRibbon(colPath, eastParkWalk, 1.45, pathBotY, pathTopY);

  for (const z of [-556.0, -546.0]) perimLamps.push({ x: -450.8, y: pathTopY, z, rotY: 0 });
  perimBenches.push({ x: -446.5, y: pathTopY, z: -554.0, rotY: -Math.PI * 0.5 });

  const eastStripStartIdx = perimTrees.length;
  // 柳州博物馆西侧外缘仅点缀 4 株通透框景乔木（X=-455.2，严避广场东通道与博物馆西前坪），确保从人民广场清晰眺望博物馆主立面！
  for (const z of [-697.0, -650.0, -565.0, -548.0]) {
    const tx = -455.2;
    if (isInCbdProtectedRoad(tx, z, 4.5)) continue;
    const h = hash2D(tx, z, 613);
    const kind = h > 0.62 ? 'flower' : h < 0.30 ? 'dark' : 'mid';
    const ty = sampleGround(tx, z) + 0.04;
    perimTrees.push({
      x: tx,
      y: ty,
      z,
      rotY: h * Math.PI * 2,
      sx: 0.90 + h * 0.20,
      sy: 0.96 + ((h * 1.6) % 1) * 0.20,
      sz: 0.90 + h * 0.20,
      kind,
    });
  }

  // 柳州博物馆南侧乔木群已由 LiuzhouMuseum.js 统一布置，此处清空重叠 pocket 避免与博物馆树林双重合
  const eastPocketZones = [];
  const eastMinDist = 7.4;
  for (const zone of eastPocketZones) {
    let eRow = 0;
    for (let z = zone.z0; z <= zone.z1; z += 8.6) {
      const xOff = (eRow % 2) * 4.0;
      eRow++;
      for (let x = zone.x0 + xOff; x <= zone.x1; x += 8.4) {
        const h1 = hash2D(x, z, 709);
        const h2 = hash2D(x, z, 811);
        const h3 = hash2D(x, z, 919);
        const jx = x + (h1 - 0.5) * 1.8;
        const jz = z + (h2 - 0.5) * 1.8;
        if (jx < -451.8 || jx > -426.5 || jz < -702.0 || jz > -541.0) continue;
        if (isInCbdProtectedRoad(jx, jz, 4.5)) continue;
        if (hitsAnyBuildingBox(jx, jz, EAST_PARK_BUILDINGS, 4.8)) continue;
        if (distToPolyline2D(jx, jz, eastParkWalk) < 2.35) continue;

        let tooClose = false;
        for (let i = eastStripStartIdx; i < perimTrees.length; i++) {
          const o = perimTrees[i];
          const dx = o.x - jx;
          const dz = o.z - jz;
          if (dx * dx + dz * dz < eastMinDist * eastMinDist) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const kind = h3 < 0.44 ? 'dark' : h3 < 0.78 ? 'mid' : h3 < 0.90 ? 'fresh' : 'flower';
        const ty = sampleGround(jx, jz) + 0.04;
        const scaleXZ = 0.94 + h1 * 0.28;
        const scaleY = 0.96 + h2 * 0.24;
        perimTrees.push({ x: jx, y: ty, z: jz, rotY: h3 * Math.PI * 2, sx: scaleXZ, sy: scaleY, sz: scaleXZ, kind });
      }
    }
  }

  mountTreeInstances(group, perimTrees, 'PerimeterGrove', materialLib, sharedProtos);

  const botMats = getCbdBotanicalMaterials(materialLib);
  addBenchRow(group,perimBenches,.493,2.24,'广场长椅');
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchStone, materialLib.get('cbdPlazaWarm'), perimBenches, 'PerimeterBenchPiers', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchWood, botMats.benchTimberMat, perimBenches, 'PerimeterBenchSlats', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.benchMetal, materialLib.get('fqMetalDark'), perimBenches, 'PerimeterBenchBrackets', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampPole, materialLib.get('roadLampPole'), perimLamps, 'PerimeterLampPoles', { group }),
    { obstacle: true, extraObstacle: true, isThinBarrier: true, walkable: false }
  );
  // collision-allow-passthrough: overhead park lamp globes at +5.4m
  tagSolidMesh(
    createInstancedProps(sharedProtos.lampHead, materialLib.get('roadLampHead'), perimLamps, 'PerimeterLampGlobes', {
      group,
      castShadow: false,
    }),
    { obstacle: false, walkable: false }
  );

  addMeshWithEdges(group, colPath.toGeometry(), materialLib.get('cbdPlazaLight'), materialLib, {
    name: 'PerimeterParkFootpaths',
    softEdges: true,
    edgeAngle: 32,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), materialLib.get('cbdPlazaWarm'), materialLib, {
    name: 'PerimeterParkPocketRim',
    softEdges: true,
    edgeAngle: 32,
  });
  tagSolidMesh(
    addMeshWithEdges(group, applyBoxPlanarUVs(colShrub.toGeometry(), 0.44), botMats.shrubDeepMat, materialLib, {
      name: 'PerimeterParkShrubs',
      edges: false,
      obstacle: true,
      walkable: false,
    }),
    { obstacle: true, extraObstacle: true, walkable: false, skipAnimeOutline: true }
  );

  return group;
}

// ---------------------------------------------------------------------------
// Survey anchors in metres. Keep the two street entrances and the southern U bend
// fixed. Translate the entire circular paving as one piece, then shorten the
// connecting walks between the measured circle, square pool and canal tail.
function surveyedAxisZ(z) {
  if (z <= -704 || z >= -408) return z;
  if (z < -640) return z + 40 * (z + 704) / 64;
  if (z <= -544) return z + 40;
  if (z < -524) return z + 40 - 10 * (z + 544) / 20;
  if (z <= -509) return z + 30;
  return z + 30 * (-408 - z) / 101;
}

function alignSquareAxis(root) {
  const instance = new THREE.Matrix4();
  const aligned = new Set();
  root.traverse(node => {
    if (node.isInstancedMesh) {
      // Seats, lamps and trees keep their own proportions.
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, instance);
        instance.elements[14] = surveyedAxisZ(instance.elements[14]);
        node.setMatrixAt(i, instance);
      }
      node.instanceMatrix.needsUpdate = true;
      node.computeBoundingSphere();
      return;
    }
    const geometry = node.geometry;
    if (!geometry || aligned.has(geometry)) return;
    aligned.add(geometry);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) positions.setZ(i, surveyedAxisZ(positions.getZ(i)));
    positions.needsUpdate = true;
    if (geometry.hasAttribute('normal')) geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

// 8. 顶层导出入口：createPeoplesSquare(datums, mapCtx, materialLib)
// ---------------------------------------------------------------------------

/**
 * 构建 ArcGIS 正射航拍 1:1 实景对标版柳州人民广场 + 东西周边浓荫绿带（PeoplesSquareGroup）。
 * @param {object | null} datums resolveCbdDatums(mapCtx) 返回值（可选，缺省自动解析）
 * @param {object | null} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group}
 */
export function createPeoplesSquare(datums, mapCtx, materialLib) {
  const resolved =
    datums && Number.isFinite(datums.sqY) && Number.isFinite(datums.groundY)
      ? datums
      : resolveCbdDatums(mapCtx);

  const sqY = Number.isFinite(resolved.sqY) ? resolved.sqY : CBD_DEFAULT_DATUMS.sqY;
  const groundY = Number.isFinite(resolved.groundY) ? resolved.groundY : CBD_DEFAULT_DATUMS.groundY;

  const sharedProtos = {
    trunk: buildMatureTrunkPrototype(),
    canopyA: buildBroadCanopyPrototypeA(),
    canopyB: buildBroadCanopyPrototypeB(),
    flowering: buildFloweringCanopyPrototype(),
    lampPole: buildLampPolePrototype(),
    lampHead: buildLampHeadPrototype(),
    benchStone: buildBenchStonePrototype(),
    benchWood: buildBenchWoodPrototype(),
    benchMetal: buildBenchMetalPrototype(),
    binBody: buildTrashBinBodyPrototype(),
    binCap: buildTrashBinCapPrototype(),
  };

  const root = new THREE.Group();
  root.name = 'PeoplesSquareGroup';
  root.userData = {
    landmarkId: 'peoples-square',
    bounds: {
      minX: SITE_X0,
      maxX: SITE_X1,
      minZ: SITE_Z0,
      maxZ: SITE_Z1,
      sqY,
      groundY,
    },
  };

  root.add(buildNorthCeremonial(sqY, groundY, materialLib, sharedProtos));
  root.add(buildReflectingCanal(sqY, materialLib, sharedProtos));
  root.add(buildSouthAmphitheaterAndPavilions(sqY, materialLib, sharedProtos));
  const canopyShades = [];
  root.add(buildDenseForestWings(sqY, materialLib, sharedProtos, canopyShades));
  alignSquareAxis(root);
  if (materialLib?.pbrUniforms) shadePatches(root, materialLib, canopyShades, 'SquareCanopyShade');
  root.add(buildPerimeterGroves(resolved, materialLib, sharedProtos));

  return root;
}
