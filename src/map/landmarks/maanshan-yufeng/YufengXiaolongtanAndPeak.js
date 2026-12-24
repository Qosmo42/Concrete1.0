import { addBench } from '../../RestSpots.js';
import { fitGondola } from './GondolaDetails.js';
import * as THREE from 'three';
import { createPeakSurfaceQuery } from './PeakSurface.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';
import {
  XIAOLONGTAN_RING,
  resolveMaanshanYufengDatums,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  distToPolyline2D,
  makeLocalFrame,
  pushKarstRock,
} from './MaanshanYufengKit.js';

/**
 * 阶段 4.5「鱼峰山 × 小龙潭双红亭 × 刘三姐骑鱼像 × 立鱼峰绝壁 × 跨园红黄蓝观光索道」
 * 独立主雕模块（YufengXiaolongtanAndPeak.js）
 *
 * 严格 1:1 复刻实景照片与 ArcGIS 正射航拍：
 * - docs/references/real-photos/22-yufeng-xiaolongtan-pavilion.png
 * - docs/references/real-photos/23-yufeng-gexian-hall-statue.png
 * - docs/references/real-photos/24-yufeng-full-aerial.png
 * - docs/references/arcgis-aerials/arcgis-10-yufeng-xiaolongtan.jpg
 *
 * 坐标系：+X 东，+Z 南，+Y 上（米），与 public/data/geometry.json 100% 一致。
 * 所有屋顶、驳岸、亭台、雕塑与岩体均为 100% 实心封闭双面几何（零背面透空、零 Z-fighting、零 NaN）。
 */

// ── 1. 实测地理边界与核心定位常量 ──────────────────────────────────────────────

/** 北岸临水观景长厅 b#8685 实测 4 顶点轮廓 */
const NORTH_HALL_RING = Object.freeze([
  Object.freeze([-693.9, 1413.5]),
  Object.freeze([-663.4, 1406.2]),
  Object.freeze([-665.8, 1396.1]),
  Object.freeze([-696.3, 1403.5]),
]);

/** 鱼峰山主公园 park#249 实测边界（geometry.json 兜底） */
const PARK_249_FALLBACK = Object.freeze([
  [-852.1, 1482], [-843.4, 1459.3], [-824.9, 1427], [-814, 1416.3],
  [-790.1, 1400.7], [-778.1, 1394.8], [-767.2, 1397.1], [-745.4, 1407.9],
  [-730.2, 1407.9], [-675.8, 1386.4], [-639.9, 1376.8], [-626.8, 1364.8],
  [-614.8, 1357.7], [-577.8, 1308.7], [-570.2, 1289.5], [-552.8, 1266.8],
  [-546.3, 1262.1], [-534.3, 1259.7], [-522.3, 1265.6], [-521.2, 1271.6],
  [-523.4, 1280], [-541.9, 1300.3], [-589.8, 1362.4], [-605, 1397.1],
  [-610.5, 1437.7], [-615.9, 1453.2], [-623.5, 1466.4], [-663.8, 1495.1],
  [-717.1, 1523.8], [-745.4, 1535.7], [-797.7, 1564.4], [-836.9, 1534.6],
  [-846.6, 1517.8], [-852.1, 1501.1],
]);

/** 鱼峰山西南绿带 park#247 实测边界（geometry.json 兜底） */
const PARK_247_FALLBACK = Object.freeze([
  [-920.7, 1531], [-902.2, 1523.8], [-892.4, 1526.2], [-858.6, 1564.4],
  [-840.1, 1580], [-804.2, 1603.8], [-802, 1607.4], [-803.1, 1617],
  [-827.1, 1636.1], [-828.1, 1633.7], [-807.5, 1617], [-805.3, 1611],
  [-807.5, 1605], [-861.9, 1566.8], [-893.4, 1529.8], [-902.2, 1527.4],
  [-918.5, 1533.4],
]);

/** 东岸标志性双层歇山大红亭 / 山歌台中心与偏航（长脊沿东岸 NNW-SSE，正门朝 WSW 望小龙潭与立鱼峰） */
const EAST_PAVILION_POS = Object.freeze([-642.0, 1428.0]);
const EAST_PAVILION_YAW = -1.2513;

/** 西岸标志性六角尖顶红亭中心 */
const WEST_PAVILION_POS = Object.freeze([-724.0, 1447.0]);

/** 水中《刘三姐骑鲤鱼》铜像坐标 */
const STATUE_POS = Object.freeze([-658.0, 1418.0]);

/** 立鱼峰主峰中心与目标峰顶标高 */
const LIYUFENG_CENTER = Object.freeze([-800.0, 1480.0]);
const LIYUFENG_SUMMIT_Y = 84.2;

/** 峰肩纤细观景铁塔坐标（对应 22 图左侧峰肩） */
const MAST_POS = Object.freeze([-815.0, 1493.0]);

/**
 * 鱼峰—马鞍山跨园空中红黄蓝观光索道 5 座支架塔与上下站实测坐标
 * （T2 较 -668,1396 向北微调 6m 至 -666,1390，严避北岸长厅 b#8685 与全部保护道路；
 *   T5 延伸衔接马鞍山 178.6m 云端西换乘站，紧邻跨江缆车上站实现双线无缝步行换乘！）
 */
const CABLEWAY_TOWERS = Object.freeze([
  Object.freeze({ id: 'T1', x: -770.0, z: 1468.0, heightAboveBase: 21.5, sheaveYOverride: 48.0, isStation: 'yufeng' }),
  Object.freeze({ id: 'T2', x: -666.0, z: 1390.0, heightAboveBase: 22.0, sheaveYOverride: null }),
  Object.freeze({ id: 'T3', x: -548.0, z: 1358.0, heightAboveBase: 22.0, sheaveYOverride: null }),
  Object.freeze({ id: 'T4', x: -430.0, z: 1338.0, heightAboveBase: 24.0, sheaveYOverride: null }),
  Object.freeze({ id: 'T5', x: -324.0, z: 1432.0, heightAboveBase: 6.4, deckY: 178.6, sheaveYOverride: 185.0, isStation: 'maanshan' }),
]);

// ── 2. 通用几何与安全校验辅助函数 ─────────────────────────────────────────────

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

function hash01(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function pointInPolygonXZ(x, z, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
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
  if (!Array.isArray(ring) || ring.length < 2) return Infinity;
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

function flushCol(group, col, matKey, materialLib, name, opts = {}) {
  if (!col || col.isEmpty()) return null;
  const geo = col.toGeometry();
  return addMeshWithEdges(group, geo, materialLib.get(matKey), materialLib, {
    name,
    ...opts,
  });
}

/** 抽取区域内既有建筑轮廓包围盒，防止树木或构筑物与周边建筑重叠 */
function buildNearbyBuildingIndex(geometryData, minX, maxX, minZ, maxZ) {
  const out = [];
  const src = geometryData && Array.isArray(geometryData.buildings) ? geometryData.buildings : [];
  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    const ring = b && (b.ring || b.footprint || b.polygon);
    if (!Array.isArray(ring) || ring.length < 3) continue;
    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const px = ring[k][0];
      const pz = ring[k][1];
      if (px < bMinX) bMinX = px;
      if (px > bMaxX) bMaxX = px;
      if (pz < bMinZ) bMinZ = pz;
      if (pz > bMaxZ) bMaxZ = pz;
    }
    if (bMaxX < minX || bMinX > maxX || bMaxZ < minZ || bMinZ > maxZ) continue;
    out.push({ idx: i, ring, minX: bMinX, maxX: bMaxX, minZ: bMinZ, maxZ: bMaxZ });
  }
  return out;
}

function isNearAnyBuilding(x, z, bldgIndex, margin = 2.4) {
  for (let i = 0; i < bldgIndex.length; i++) {
    const b = bldgIndex[i];
    if (x < b.minX - margin || x > b.maxX + margin || z < b.minZ - margin || z > b.maxZ + margin) {
      continue;
    }
    if (pointInPolygonXZ(x, z, b.ring)) return true;
    if (minDistToPolygonEdgesXZ(x, z, b.ring) < margin) return true;
  }
  return false;
}

/**
 * 计算立鱼峰重塑喀斯特山体的解析高程包络（用于精准贴坡栽植密林与锚固东坡阶梯/T1 索道塔基）。
 * - 距主峰中心 (-800, 1480) 超过 54m 时自然回落至原地形 `baseTerrainY`；
 * - 内部呈现陡峭喀斯特尖脊与西南峰肩 (-815, 1493)。
 */
function sampleLiyufengSurfaceY(x, z, sampleGround) {
  const baseY = sampleGround(x, z);
  const dx = x - LIYUFENG_CENTER[0];
  const dz = z - LIYUFENG_CENTER[1];
  // 略微呈 NNW-SSE 鱼脊拉长形态
  const rot = 0.28;
  const rx = dx * Math.cos(rot) - dz * Math.sin(rot);
  const rz = dx * Math.sin(rot) + dz * Math.cos(rot);
  const dMain = Math.hypot(rx / 1.04, rz / 0.96);

  let sculptY = baseY;
  if (dMain < 52) {
    // 外缓内陡的喀斯特孤峰轮廓（边缘平滑融合至原 29.6m 地形，内核拔升至 84.2m）
    const u = clamp(1 - dMain / 52, 0, 1);
    const skirtLift = Math.pow(u, 1.55) * 28.0;
    const coreU = clamp(1 - dMain / 26, 0, 1);
    const spireLift = Math.pow(coreU, 1.25) * 32.0;
    sculptY = Math.max(sculptY, baseY + skirtLift + spireLift);
  }

  // 西南左侧峰肩（托举观景铁塔，对应 22 图左侧山肩）
  const dShoulder = Math.hypot(x - MAST_POS[0], z - MAST_POS[1]);
  if (dShoulder < 28) {
    const sU = clamp(1 - dShoulder / 28, 0, 1);
    const shoulderY = baseY + Math.pow(sU, 1.35) * 41.5;
    sculptY = Math.max(sculptY, shoulderY);
  }

  return Math.min(LIYUFENG_SUMMIT_Y, sculptY);
}

/** 压入一盏中式檐下悬吊红宫灯（100% 实心：吊杆 + 金顶盖 + 八棱红灯身 + 金底托 + 红穗） */
function pushHangingLantern(lanternCol, goldCol, darkCol, x, topY, z, scale = 1.0) {
  const s = scale;
  darkCol.pushCylinder(x, topY - 0.14 * s, z, 0.018 * s, 0.018 * s, 0.16 * s, 6);
  goldCol.pushCylinder(x, topY - 0.20 * s, z, 0.14 * s, 0.07 * s, 0.07 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.54 * s, z, 0.14 * s, 0.21 * s, 0.17 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.37 * s, z, 0.21 * s, 0.14 * s, 0.17 * s, 8);
  goldCol.pushCylinder(x, topY - 0.60 * s, z, 0.08 * s, 0.14 * s, 0.06 * s, 8);
  lanternCol.pushCylinder(x, topY - 0.76 * s, z, 0.024 * s, 0.044 * s, 0.16 * s, 6);
}

/** 压入一座滨湖古典青石庭院灯（三阶须弥基座 + 石柱 + 暖红灯芯 + 四角翘檐石伞顶） */
function pushLakesideStoneLantern(stoneLightCol, stoneWarmCol, lanternCol, goldCol, x, baseY, z, yaw = 0) {
  stoneWarmCol.pushBox(x, baseY + 0.07, z, 0.56, 0.26, 0.56, yaw);
  stoneLightCol.pushBox(x, baseY + 0.27, z, 0.42, 0.16, 0.42, yaw);
  stoneLightCol.pushCylinder(x, baseY + 0.35, z, 0.12, 0.10, 1.62, 8);
  stoneWarmCol.pushCylinder(x, baseY + 1.95, z, 0.12, 0.25, 0.14, 8);
  stoneLightCol.pushBox(x, baseY + 2.13, z, 0.50, 0.10, 0.50, yaw);
  lanternCol.pushBox(x, baseY + 2.38, z, 0.26, 0.38, 0.26, yaw);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  for (const [ox, oz] of [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.17], [-0.17, 0.17]]) {
    stoneLightCol.pushBox(x + ox * cosY + oz * sinY, baseY + 2.38, z - ox * sinY + oz * cosY, 0.065, 0.40, 0.065, yaw);
  }
  pushSolidUpturnedRoof(stoneWarmCol, x, z, 0.78, 0.78, baseY + 2.56, 0, 0, 0.34, yaw, {
    sides: 4,
    cornerLift: 0.10,
    cornerFlare: 0.07,
    thickness: 0.08,
    curveSteps: 2,
    edgeSubdiv: 2,
  });
  goldCol.pushCylinder(x, baseY + 2.96, z, 0.07, 0.015, 0.18, 8);
}

/** 压入一跨中式朱红「美人靠」实木靠背长凳 */
function pushMeirenkaoBench(group, woodCol, redCol, p0, p1, baseY, outX, outZ) {
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const yaw = Math.atan2(-dz, dx);
  const mx = (p0[0] + p1[0]) * 0.5;
  const mz = (p0[1] + p1[1]) * 0.5;
  addBench(group, mx, baseY + 0.48, mz, Math.atan2(-outX, -outZ), len - 0.22, '美人靠', { front: true });

  woodCol.pushBox(mx, baseY + 0.44, mz, len, 0.08, 0.46, yaw);
  const legs = Math.max(2, Math.round(len / 1.35) + 1);
  for (let i = 0; i < legs; i++) {
    const t = i / (legs - 1);
    const lx = p0[0] + dx * (0.08 + 0.84 * t);
    const lz = p0[1] + dz * (0.08 + 0.84 * t);
    redCol.pushBox(lx, baseY + 0.22, lz, 0.09, 0.44, 0.38, yaw);
  }
  redCol.pushBox(mx, baseY + 0.18, mz, len - 0.10, 0.065, 0.075, yaw);
  redCol.pushBox(mx + outX * 0.28, baseY + 0.90, mz + outZ * 0.28, len, 0.085, 0.085, yaw);
  woodCol.pushBox(mx + outX * 0.23, baseY + 0.68, mz + outZ * 0.23, len - 0.08, 0.065, 0.055, yaw);

  const slats = Math.max(3, Math.floor(len / 0.32));
  for (let i = 0; i <= slats; i++) {
    const t = i / slats;
    const sx = p0[0] + dx * (0.06 + 0.88 * t);
    const sz = p0[1] + dz * (0.06 + 0.88 * t);
    redCol.pushStrut(
      [sx + outX * 0.19, baseY + 0.44, sz + outZ * 0.19],
      [sx + outX * 0.29, baseY + 0.90, sz + outZ * 0.29],
      0.045,
      0.045
    );
  }
}

/** 构造 100% 实心多边形环带（用于小龙潭环湖亲水漫步道与外圈护岸压顶，严密贴合湖岸且零 Z-fighting） */
function pushClosedRingBand(collector, innerRing, outerRing, yBot, yTop) {
  const n = innerRing.length;
  if (!collector || n < 3 || outerRing.length !== n) return;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const i0 = innerRing[i];
    const i1 = innerRing[j];
    const o0 = outerRing[i];
    const o1 = outerRing[j];

    const it0 = [i0[0], yTop, i0[1]];
    const it1 = [i1[0], yTop, i1[1]];
    const ot0 = [o0[0], yTop, o0[1]];
    const ot1 = [o1[0], yTop, o1[1]];

    const ib0 = [i0[0], yBot, i0[1]];
    const ib1 = [i1[0], yBot, i1[1]];
    const ob0 = [o0[0], yBot, o0[1]];
    const ob1 = [o1[0], yBot, o1[1]];

    // 顶面 (+Y) 与底面 (-Y)
    collector.pushQuad(it0, it1, ot1, ot0, [0, 1, 0]);
    collector.pushQuad(ib0, ob0, ob1, ib1, [0, -1, 0]);

    // 内侧临水垂直驳岸壁（法线指向湖心，即 +innerNormal）
    const inDx = i1[0] - i0[0];
    const inDz = i1[1] - i0[1];
    // innerRing 为 CCW（signedAreaXZ < 0），边向量 (dx, dz) 右侧 (dz, -dx) 指向环内（湖心）
    collector.pushQuad(ib0, it0, it1, ib1, [inDz, 0, -inDx]);

    // 外侧靠岸垂直挡土壁（法线指向岸外）
    const outDx = o1[0] - o0[0];
    const outDz = o1[1] - o0[1];
    collector.pushQuad(ob0, ob1, ot1, ot0, [-outDz, 0, outDx]);
  }
}

/** 构造精致 3D 树木原型几何体（InstancedMesh 复用，确保起冠 >= 2.6m 不遮挡第一人称 1.7m 视角） */
function createTreeTrunkGeometry(height = 3.1, rBot = 0.24, rTop = 0.14, rootDepth = 0.85) {
  const col = createCollector();
  // 深插地下/山坡杜绝任何陡坡或湖岸悬空
  col.pushCylinder(0, -rootDepth, 0, rBot * 1.24, rBot, rootDepth + 0.04, 7);
  col.pushCylinder(0, 0.0, 0, rBot, rTop, height, 7);
  // 3 根自然向上伸展的主枝
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.4;
    const bx = Math.cos(ang) * 0.72;
    const bz = Math.sin(ang) * 0.72;
    col.pushTube([0, height * 0.78, 0], [bx, height + 0.65, bz], rTop * 0.56, 5, { r1: rTop * 0.28 });
  }
  return col.toGeometry();
}

function createBroadleafCanopyGeometry(baseY = 2.75, radius = 2.45, height = 3.25) {
  const col = createCollector();
  const lobes = [
    [0.0, baseY + height * 0.52, 0.0, radius * 0.88, height * 0.48],
    [radius * 0.48, baseY + height * 0.34, radius * 0.22, radius * 0.62, height * 0.36],
    [-radius * 0.46, baseY + height * 0.36, radius * 0.30, radius * 0.60, height * 0.35],
    [0.10, baseY + height * 0.32, -radius * 0.48, radius * 0.64, height * 0.36],
    [-radius * 0.22, baseY + height * 0.66, -radius * 0.16, radius * 0.56, height * 0.34],
  ];
  for (let li = 0; li < lobes.length; li++) {
    const [cx, cy, cz, rx, ry] = lobes[li];
    pushEllipsoid(col, cx, cy, cz, rx, ry, rx, 7, 5);
  }
  return col.toGeometry();
}

function createWillowCanopyGeometry(baseY = 2.65) {
  const col = createCollector();
  // 顶部伞盖
  pushEllipsoid(col, 0, baseY + 2.45, 0, 2.35, 1.35, 2.35, 8, 5);
  // 6 簇优雅下垂柳条幕帘（最低端停在 y = baseY = 2.65m，保持 1.7m 人行视线通透！）
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.25;
    const r = 1.48;
    const cx = Math.cos(ang) * r;
    const cz = Math.sin(ang) * r;
    col.pushCylinder(cx, baseY, cz, 0.24, 0.82, 2.35, 6);
  }
  return col.toGeometry();
}

function createBauhiniaCanopyGeometry(baseY = 2.72) {
  const col = createCollector();
  // 丰盈烂漫的柳州洋紫荆粉紫花团（多球簇云状花冠）
  const puffs = [
    [0, baseY + 1.85, 0, 1.95, 1.35],
    [1.15, baseY + 1.25, 0.55, 1.35, 1.05],
    [-1.12, baseY + 1.32, 0.68, 1.32, 1.02],
    [0.25, baseY + 1.18, -1.18, 1.38, 1.06],
    [-0.68, baseY + 1.42, -0.92, 1.22, 0.96],
    [0.75, baseY + 2.25, -0.25, 1.15, 0.92],
  ];
  for (const [cx, cy, cz, rx, ry] of puffs) {
    pushEllipsoid(col, cx, cy, cz, rx, ry, rx, 7, 4);
  }
  return col.toGeometry();
}

/** 压入一个 100% 实心水密、全朝外法线的三维椭球（用于树冠、雕塑圆润部位） */
function pushEllipsoid(collector, cx, cy, cz, rx, ry, rz, uSegs = 8, vSegs = 5) {
  const rings = [];
  for (let v = 1; v < vSegs; v++) {
    const phi = (v / vSegs) * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const ring = [];
    for (let u = 0; u < uSegs; u++) {
      const th = -(u / uSegs) * Math.PI * 2;
      ring.push([
        cx + Math.cos(th) * sp * rx,
        cy + cp * ry,
        cz + Math.sin(th) * sp * rz,
      ]);
    }
    rings.push(ring);
  }
  const topP = [cx, cy + ry, cz];
  const botP = [cx, cy - ry, cz];

  for (let u = 0; u < uSegs; u++) {
    const un = (u + 1) % uSegs;
    const rTop = rings[0];
    const rBot = rings[rings.length - 1];
    collector.pushTri(topP, rTop[u], rTop[un], [
      (rTop[u][0] + rTop[un][0]) * 0.5 - cx,
      ry,
      (rTop[u][2] + rTop[un][2]) * 0.5 - cz,
    ]);
    collector.pushTri(botP, rBot[un], rBot[u], [
      (rBot[u][0] + rBot[un][0]) * 0.5 - cx,
      -ry,
      (rBot[u][2] + rBot[un][2]) * 0.5 - cz,
    ]);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let u = 0; u < uSegs; u++) {
      const un = (u + 1) % uSegs;
      const mx = (rA[u][0] + rA[un][0] + rB[u][0] + rB[un][0]) * 0.25 - cx;
      const my = (rA[u][1] + rA[un][1] + rB[u][1] + rB[un][1]) * 0.25 - cy;
      const mz = (rA[u][2] + rA[un][2] + rB[u][2] + rB[un][2]) * 0.25 - cz;
      collector.pushQuad(rA[u], rB[u], rB[un], rA[un], [mx, my, mz]);
    }
  }
}

// ── 3. 子组 1：小龙潭环湖石岸 × 东西双红亭 × 刘三姐骑鱼铜像 × 北岸廊厅 ──────────

function buildXiaolongtanShoreAndPavilions(datums, materialLib, geometryData, bldgIndex) {
  const group = new THREE.Group();
  group.name = 'XiaolongtanShoreAndPavilions';

  const walkY = datums.xiaolongtanWalkY;
  const waterY = datums.xiaolongtanWaterY;
  const pondRingCCW = ensureCCW(XIAOLONGTAN_RING);

  // 共享材质收集器（大幅降低 draw calls）
  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const stoneDarkCol = createCollector();
  const plasterCol = createCollector();
  const creamWallCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const glazedOrangeCol = createCollector();
  const tileDarkCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const goldCol = createCollector();
  const lanternRedCol = createCollector();
  const glassCol = createCollector();
  const metalDarkCol = createCollector();
  const bronzeCol = createCollector();
  const karstCliffCol = createCollector();

  // ── 3.1 环湖石材亲水漫步道与连续雕石栏杆（沿 26 顶点 XIAOLONGTAN_RING 外扩 3.8m）──
  const nRing = pondRingCCW.length;
  const outNormals = [];
  for (let i = 0; i < nRing; i++) {
    const prev = pondRingCCW[(i - 1 + nRing) % nRing];
    const curr = pondRingCCW[i];
    const next = pondRingCCW[(i + 1) % nRing];

    const d0x = curr[0] - prev[0];
    const d0z = curr[1] - prev[1];
    const l0 = Math.hypot(d0x, d0z) || 1;
    const n0x = -d0z / l0;
    const n0z = d0x / l0;

    const d1x = next[0] - curr[0];
    const d1z = next[1] - curr[1];
    const l1 = Math.hypot(d1x, d1z) || 1;
    const n1x = -d1z / l1;
    const n1z = d1x / l1;

    let nx = n0x + n1x;
    let nz = n0z + n1z;
    const ml = Math.hypot(nx, nz) || 1;
    nx /= ml;
    nz /= ml;
    const miter = clamp(1 / Math.max(0.62, nx * n1x + nz * n1z), 1.0, 1.32);
    outNormals.push([nx, nz, miter]);
  }

  const promenadeInner = [];
  const promenadeOuter = [];
  const copingOuter = [];
  const railRing = [];
  const retainWallVerts = [];

  for (let i = 0; i < nRing; i++) {
    const [vx, vz] = pondRingCCW[i];
    const [nx, nz, miter] = outNormals[i];
    const gEdge = datums.sampleGround(vx, vz);

    // 逐顶点校验 road#891 等全部保护道路：默认外扩 3.8m，靠近园路处自动收紧至安全净空外 0.35m，确保 0 侵路！
    let outDist = 3.8 * miter;
    while (outDist > 1.2) {
      const tx = vx + nx * outDist;
      const tz = vz + nz * outDist;
      if (!datums.isInProtectedRoad(tx, tz, 0.35)) break;
      outDist -= 0.25;
    }

    // 西/西南陡坡岸段（Stage-1 地形在岸线处抬升至 +0.5..+5.2m，水面在 -0.44m）：
    // 亲水漫步道向湖侧微拓 2.2m 紧贴水面绕行（复刻 24 图西岸临水白栏栈道），
    // 同时在其外侧构筑 100% 实心高耸花岗岩重力挡土墙无缝封堵地形挖空立缝，彻底根除西南岸深蓝漏底闪面！
    const isSteepHillEdge = gEdge > walkY + 0.22;
    const inShift = isSteepHillEdge ? 2.45 : 0.22;
    const copingOff = isSteepHillEdge ? -1.80 : 0.42;
    const railOff = isSteepHillEdge ? -2.02 : 0.24;

    promenadeInner.push([vx - nx * inShift, vz - nz * inShift]);
    promenadeOuter.push([vx + nx * outDist, vz + nz * outDist]);
    copingOuter.push([vx + nx * copingOff, vz + nz * copingOff]);
    railRing.push([vx + nx * railOff, vz + nz * railOff]);

    // 计算该点外侧山坡实测高程（取岸线及外扩 2.2m 较大值），用于西南岸全封闭石砌挡墙封口
    const wallOutDist = Math.min(outDist, 2.65);
    const gOut = datums.sampleGround(vx + nx * wallOutDist, vz + nz * wallOutDist);
    const gMid = datums.sampleGround(vx + nx * (wallOutDist * 0.5), vz + nz * (wallOutDist * 0.5));
    const maxHillY = Math.max(gEdge, gMid, gOut);
    retainWallVerts.push({
      inPt: [vx - nx * 0.32, vz - nz * 0.32],
      outPt: [vx + nx * wallOutDist, vz + nz * wallOutDist],
      hillY: maxHillY,
      needsWall: maxHillY > walkY + 0.16,
      nx,
      nz,
    });
  }

  // 主环湖石板漫步道：顶面 walkY = -0.08m，底面深插水底 -1.80m（形成稳固亲水驳岸，与 -0.44m 水面零闪面）
  pushClosedRingBand(stoneWarmCol, promenadeInner, promenadeOuter, -1.80, walkY);
  // 临水浅灰花岗岩压顶石缘带（微抬 +0.04m，深扎水下 -0.88m）
  pushClosedRingBand(stoneLightCol, promenadeInner, copingOuter, waterY - 0.44, walkY + 0.04);

  // 西/西南岸实心花岗岩重力挡土护坡墙（从 y = -2.20m 直升至 TerrainSurfaceMesh 岸缘之上 +0.62m，彻底封闭 5m 地形挖空立缝！）
  for (let i = 0; i < nRing; i++) {
    const j = (i + 1) % nRing;
    const A = retainWallVerts[i];
    const B = retainWallVerts[j];
    if (!A.needsWall && !B.needsWall) continue;

    const yBot = -2.20;
    const yTopA = A.needsWall ? Math.max(walkY + 0.36, A.hillY + 0.62) : walkY + 0.06;
    const yTopB = B.needsWall ? Math.max(walkY + 0.36, B.hillY + 0.62) : walkY + 0.06;
    const yBackA = A.needsWall ? Math.max(walkY + 0.24, A.hillY + 0.28) : walkY;
    const yBackB = B.needsWall ? Math.max(walkY + 0.24, B.hillY + 0.28) : walkY;

    const iA0 = [A.inPt[0], yBot, A.inPt[1]];
    const iB0 = [B.inPt[0], yBot, B.inPt[1]];
    const iA1 = [A.inPt[0], yTopA, A.inPt[1]];
    const iB1 = [B.inPt[0], yTopB, B.inPt[1]];

    const oA0 = [A.outPt[0], yBot, A.outPt[1]];
    const oB0 = [B.outPt[0], yBot, B.outPt[1]];
    const oA1 = [A.outPt[0], yBackA, A.outPt[1]];
    const oB1 = [B.outPt[0], yBackB, B.outPt[1]];

    const dx = B.inPt[0] - A.inPt[0];
    const dz = B.inPt[1] - A.inPt[1];
    // CCW 环边右侧 (dz, -dx) 朝湖心（挡墙正面），左侧 (-dz, dx) 朝山体（挡墙背面）
    stoneWarmCol.pushQuad(iA0, iA1, iB1, iB0, [dz, 0, -dx]);
    stoneWarmCol.pushQuad(oA0, oB0, oB1, oA1, [-dz, 0, dx]);
    stoneWarmCol.pushQuad(iA1, oA1, oB1, iB1, [0, 1, 0]);
    stoneWarmCol.pushQuad(iA0, iB0, oB0, oA0, [0, -1, 0]);

    // 端头封口（在护坡起止衔接处 100% 封闭，绝不留空洞）
    const prevA = retainWallVerts[(i - 1 + nRing) % nRing];
    if (!prevA.needsWall) {
      stoneWarmCol.pushQuad(iA0, oA0, oA1, iA1, [-dx, 0, -dz]);
    }
    const nextB = retainWallVerts[(j + 1) % nRing];
    if (!nextB.needsWall) {
      stoneWarmCol.pushQuad(iB0, iB1, oB1, oB0, [dx, 0, dz]);
    }

    // 挡墙顶缘浅灰条石压顶线脚（美化护坡立面，兼防白膜/三渲二单调）
    const capH = 0.22;
    const cA0 = [A.inPt[0] - A.nx * 0.14, yTopA - capH, A.inPt[1] - A.nz * 0.14];
    const cB0 = [B.inPt[0] - B.nx * 0.14, yTopB - capH, B.inPt[1] - B.nz * 0.14];
    const cA1 = [A.inPt[0] - A.nx * 0.14, yTopA + 0.06, A.inPt[1] - A.nz * 0.14];
    const cB1 = [B.inPt[0] - B.nx * 0.14, yTopB + 0.06, B.inPt[1] - B.nz * 0.14];
    const cOA1 = [A.inPt[0] + A.nx * 0.45, yTopA + 0.06, A.inPt[1] + A.nz * 0.45];
    const cOB1 = [B.inPt[0] + B.nx * 0.45, yTopB + 0.06, B.inPt[1] + B.nz * 0.45];
    stoneLightCol.pushQuad(cA0, cA1, cB1, cB0, [dz, 0, -dx]);
    stoneLightCol.pushQuad(cA1, cOA1, cOB1, cB1, [0, 1, 0]);
  }

  // 在西岸挡墙坡肩点缀自然喀斯特岸石（严避 road#891），令护坡与立鱼峰自然山体浑然一体
  for (let i = 0; i < nRing; i++) {
    const W = retainWallVerts[i];
    if (!W.needsWall || W.hillY < 1.2) continue;
    const rx = W.inPt[0] + W.nx * 0.85;
    const rz = W.inPt[1] + W.nz * 0.85;
    if (
      Math.hypot(rx - WEST_PAVILION_POS[0], rz - WEST_PAVILION_POS[1]) < 6.4 ||
      datums.isInProtectedRoad(rx, rz, 1.2)
    ) {
      continue;
    }
    pushKarstRock(karstCliffCol, rx, walkY - 0.6, rz, 1.9, W.hillY + 1.35, 1.8, 520 + i, {
      slices: 8,
      stacks: 4,
      jaggedness: 0.28,
      topFlatness: 0.35,
    });
  }

  // 环湖连续雕石望柱栏杆（全程沿小龙潭临水栈道围合，仅留出东岸大红亭与西岸六角亭挑台入口开口）
  const isRailOpenVertex = (x, z) => {
    if (Math.hypot(x - EAST_PAVILION_POS[0], z - EAST_PAVILION_POS[1]) < 9.2) return true;
    if (Math.hypot(x - WEST_PAVILION_POS[0], z - WEST_PAVILION_POS[1]) < 6.4) return true;
    return false;
  };

  let curRun = [];
  const railRuns = [];
  for (let i = 0; i <= nRing; i++) {
    const p = railRing[i % nRing];
    if (!isRailOpenVertex(p[0], p[1])) {
      curRun.push(p);
    } else if (curRun.length >= 2) {
      railRuns.push(curRun);
      curRun = [];
    } else {
      curRun = [];
    }
  }
  if (curRun.length >= 2) railRuns.push(curRun);

  for (const run of railRuns) {
    pushLotusBalustrade(stoneLightCol, run, walkY + 0.04, {
      height: 0.84,
      postSpacing: 2.55,
      postWidth: 0.20,
      railThickness: 0.14,
      panelThickness: 0.09,
      plinthHeight: 0.14,
      finialCollector: ridgeWhiteCol,
    });
  }

  // 环湖点缀 8 座古典青石庭院灯（位于漫步道外缘、避开亭台/长厅与全部保护道路）
  const lanternIndices = [3, 6, 8, 12, 16, 18, 20, 22];
  for (const idx of lanternIndices) {
    const p = pondRingCCW[idx % nRing];
    const [nx, nz] = outNormals[idx % nRing];
    const lx = p[0] + nx * 2.35;
    const lz = p[1] + nz * 2.35;
    if (
      !datums.isInProtectedRoad(lx, lz, 0.9) &&
      datums.sampleGround(lx, lz) <= walkY + 0.35 &&
      !isNearAnyBuilding(lx, lz, bldgIndex, 1.5)
    ) {
      pushLakesideStoneLantern(
        stoneLightCol,
        stoneWarmCol,
        lanternRedCol,
        goldCol,
        lx,
        walkY,
        lz,
        Math.atan2(nx, nz)
      );
    }
  }

  // ── 3.2 东岸标志性双层歇山大红亭 / 山歌台（1:1 复刻 22/23/24 图，中心 (-642, 1428)）──
  buildEastDoubleEaveRedPavilion(group, {
    cx: EAST_PAVILION_POS[0],
    cz: EAST_PAVILION_POS[1],
    yaw: EAST_PAVILION_YAW,
    walkY,
    waterY,
    stoneLightCol,
    stoneWarmCol,
    stoneDarkCol,
    plasterCol,
    creamWallCol,
    timberRedCol,
    timberDarkCol,
    glazedOrangeCol,
    tileDarkCol,
    goldCol,
    lanternRedCol,
  });

  // ── 3.3 西岸标志性六角尖顶红亭（1:1 复刻 23/24 图，中心 (-724, 1447)）──
  buildWestHexagonalRedPavilion(group, {
    cx: WEST_PAVILION_POS[0],
    cz: WEST_PAVILION_POS[1],
    walkY,
    groundY: datums.sampleGround(WEST_PAVILION_POS[0], WEST_PAVILION_POS[1]),
    stoneLightCol,
    stoneWarmCol,
    timberRedCol,
    timberDarkCol,
    creamWallCol,
    glazedOrangeCol,
    tileDarkCol,
    ridgeWhiteCol,
    goldCol,
    lanternRedCol,
  });

  // ── 3.4 水中《刘三姐骑鲤鱼》深铜色主题雕塑（复刻 23/24 图，位置 (-658, 1418)）──
  buildLiuSanjieCarpStatue({
    cx: STATUE_POS[0],
    cz: STATUE_POS[1],
    waterY,
    karstCliffCol,
    stoneDarkCol,
    bronzeCol,
    metalDarkCol,
  });

  // ── 3.5 北岸临水长厅（精确贴合 b#8685 四顶点，复刻 24 图右侧观景大厅）──
  buildNorthShoreViewingHall({
    ring: NORTH_HALL_RING,
    walkY,
    stoneLightCol,
    stoneWarmCol,
    stoneDarkCol,
    plasterCol,
    creamWallCol,
    timberRedCol,
    glassCol,
    metalDarkCol,
  });

  // 装配子组 1 全部静态精雕网格
  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'XiaolongtanStoneLight', { edgeAngle: 28 });
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'XiaolongtanStoneWarm', { edgeAngle: 28 });
  flushCol(group, stoneDarkCol, 'fqStoneDark', materialLib, 'XiaolongtanStoneDark', { edgeAngle: 30 });
  flushCol(group, plasterCol, 'ybPlaster', materialLib, 'XiaolongtanPlasterWall', { edgeAngle: 26 });
  flushCol(group, creamWallCol, 'ybWallCream', materialLib, 'XiaolongtanCreamWall', { edgeAngle: 26 });
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'XiaolongtanTimberRed', { edgeAngle: 28 });
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'XiaolongtanTimberDark', { edgeAngle: 30 });
  flushCol(group, glazedOrangeCol, 'myGlazedOrange', materialLib, 'XiaolongtanGlazedOrangeRoof', { edgeAngle: 24 });
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'XiaolongtanRoofRidges', { edgeAngle: 26 });
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'XiaolongtanStoneFinials', { edgeAngle: 30 });
  flushCol(group, goldCol, 'ybGold', materialLib, 'XiaolongtanGoldAccents', { edgeAngle: 30 });
  flushCol(group, lanternRedCol, 'ybLanternRed', materialLib, 'XiaolongtanPalaceLanterns', { edgeAngle: 32 });
  flushCol(group, glassCol, 'fqTowerGlass', materialLib, 'XiaolongtanHallGlass', { edgeAngle: 32 });
  flushCol(group, metalDarkCol, 'fqMetalDark', materialLib, 'XiaolongtanDarkMetal', { edgeAngle: 28 });
  flushCol(group, bronzeCol, 'fqBronzeFrame', materialLib, 'LiuSanjieBronzeSculpture', { edgeAngle: 26 });
  flushCol(group, karstCliffCol, 'myKarstCliff', materialLib, 'LiuSanjieReefPedestal', { edgeAngle: 32, softEdges: true });

  // ── 3.6 环湖垂柳与标志性粉紫洋紫荆花树（~45 株 InstancedMesh，起冠 >= 2.6m，严保双红亭与铜像视线）──
  const willowTrunkMats = [];
  const willowCrownMats = [];
  const bauhiniaTrunkMats = [];
  const bauhiniaCrownMats = [];
  const placedShoreTrees = [];

  // 分两圈（内圈近水垂柳 4.3..6.8m + 外圈洋紫荆与背景绿荫 6.8..11.2m）沿 26 条湖岸边均匀栽植 ~45 株
  let seedCounter = 101;
  const shorePasses = [
    { step: 3.8, offMin: 4.3, offSpan: 2.5, minDist: 3.6, bauhiniaBias: 0.36 },
    { step: 4.4, offMin: 6.8, offSpan: 4.2, minDist: 3.4, bauhiniaBias: 0.56 },
  ];

  for (const pass of shorePasses) {
    for (let i = 0; i < nRing; i++) {
      const a = pondRingCCW[i];
      const b = pondRingCCW[(i + 1) % nRing];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const subs = Math.max(1, Math.round(segLen / pass.step));
      const nA = outNormals[i];
      const nB = outNormals[(i + 1) % nRing];

      for (let k = 0; k < subs; k++) {
        seedCounter++;
        const f = (k + 0.25 + hash01(seedCounter * 1.7) * 0.5) / subs;
        const bx = a[0] + (b[0] - a[0]) * f;
        const bz = a[1] + (b[1] - a[1]) * f;
        let nx = nA[0] + (nB[0] - nA[0]) * f;
        let nz = nA[1] + (nB[1] - nA[1]) * f;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl;
        nz /= nl;

        const offset = pass.offMin + hash01(seedCounter * 3.1) * pass.offSpan;
        const tx = bx + nx * offset;
        const tz = bz + nz * offset;

        // 1) 不可落入湖内、保护道路、既有建筑（含北岸长厅）
        if (pointInPolygonXZ(tx, tz, pondRingCCW)) continue;
        if (datums.isInProtectedRoad(tx, tz, 1.35)) continue;
        if (isNearAnyBuilding(tx, tz, bldgIndex, 2.8)) continue;

        // 2) 绝不遮挡东西双红亭与刘三姐像视线及主体占地
        if (Math.hypot(tx - EAST_PAVILION_POS[0], tz - EAST_PAVILION_POS[1]) < 10.6) continue;
        if (Math.hypot(tx - WEST_PAVILION_POS[0], tz - WEST_PAVILION_POS[1]) < 7.8) continue;
        if (Math.hypot(tx - STATUE_POS[0], tz - STATUE_POS[1]) < 10.8) continue;

        // 3) 避开 T2 索道塔基
        if (Math.hypot(tx - CABLEWAY_TOWERS[1].x, tz - CABLEWAY_TOWERS[1].z) < 5.0) continue;

        // 4) 保持树间距避免重叠拥挤
        let tooClose = false;
        for (const prev of placedShoreTrees) {
          if (Math.hypot(tx - prev[0], tz - prev[1]) < pass.minDist) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const gy = sampleLiyufengSurfaceY(tx, tz, datums.sampleGround);
        const y = Math.max(walkY - 0.15, gy);
        const scale = 0.86 + hash01(seedCounter * 5.3) * 0.42;
        const rotY = hash01(seedCounter * 7.9) * Math.PI * 2;
        const entry = {
          x: tx,
          y,
          z: tz,
          rotY,
          sx: scale,
          sy: scale * (0.94 + hash01(seedCounter * 9.1) * 0.18),
          sz: scale,
        };

        // 复刻 22/24 图：满岸浪漫粉紫洋紫荆（~42%）配翠绿滨水垂柳（~58%）
        const isBauhiniaHotspot =
          (tx > -665 && tz < 1435) ||
          (tx < -706 && tz >= 1425 && tz <= 1480) ||
          (tx > -708 && tx < -648 && tz < 1420);
        const prob = isBauhiniaHotspot ? Math.min(0.68, pass.bauhiniaBias + 0.18) : pass.bauhiniaBias;
        const isBauhinia = hash01(seedCounter * 11.3) < prob;

        if (isBauhinia) {
          bauhiniaTrunkMats.push(entry);
          bauhiniaCrownMats.push(entry);
        } else {
          willowTrunkMats.push(entry);
          willowCrownMats.push(entry);
        }
        placedShoreTrees.push([tx, tz]);
        if (placedShoreTrees.length >= 46) break;
      }
      if (placedShoreTrees.length >= 46) break;
    }
    if (placedShoreTrees.length >= 46) break;
  }

  const shoreTrunkGeo = createTreeTrunkGeometry(2.85, 0.22, 0.13);
  const willowGeo = createWillowCanopyGeometry(2.65);
  const bauhiniaGeo = createBauhiniaCanopyGeometry(2.72);

  createInstancedProps(
    shoreTrunkGeo,
    materialLib.get('ybTimberDark'),
    [...willowTrunkMats, ...bauhiniaTrunkMats],
    'XiaolongtanShoreTreeTrunks',
    { group }
  );
  createInstancedProps(willowGeo, materialLib.get('fqFoliage'), willowCrownMats, 'XiaolongtanWeepingWillows', { group });
  createInstancedProps(bauhiniaGeo, materialLib.get('cbdFlower'), bauhiniaCrownMats, 'XiaolongtanBauhiniaBlossoms', { group });

  return group;
}

/** 3.2 东岸标志性双层歇山大红亭 / 山歌台（1:1 复刻 22/23/24 图） */
function buildEastDoubleEaveRedPavilion(group, p) {
  const {
    cx, cz, yaw, walkY, waterY,
    stoneLightCol, stoneWarmCol, stoneDarkCol,
    plasterCol, creamWallCol, timberRedCol, timberDarkCol,
    glazedOrangeCol, tileDarkCol, goldCol, lanternRedCol,
  } = p;

  const F = makeLocalFrame(cx, cz, yaw);
  // 局部坐标系约定：+X 沿东岸向南偏东，+Z 朝西南挑出小龙潭水面，-Z 朝东北接东岸漫步道
  const deckY = walkY + 0.34; // +0.26m，高出水面 0.70m，复刻 22 图亲水大挑台
  const deckW = 16.4;
  const deckD = 11.6;
  const deckShiftZ = 1.4; // 向小龙潭水面挑出

  // 1) 实心青石临水大挑台 + 水下重力基础（深插 -2.20m 零悬空，接缝避开水面 ±0.16m 杜绝任何水面闪面）+ 临水墩柱
  const subSeamY = waterY - 0.18;
  F.box(stoneDarkCol, 0, (-2.20 + subSeamY) * 0.5, deckShiftZ, deckW - 0.55, subSeamY - (-2.20), deckD - 0.55);
  F.box(stoneWarmCol, 0, (subSeamY + (deckY - 0.14)) * 0.5, deckShiftZ, deckW - 0.25, (deckY - 0.14) - subSeamY, deckD - 0.25);
  // 顶层浅灰石板挑檐台面（微挑出 0.18m）
  F.box(stoneLightCol, 0, deckY - 0.07, deckShiftZ, deckW + 0.22, 0.14, deckD + 0.22);
  // 临水前缘 5 根水中石墩柱（对应 22 图水线石墩光影）
  for (let i = -2; i <= 2; i++) {
    F.box(stoneLightCol, i * 3.6, (-2.20 + deckY - 0.12) * 0.5, deckShiftZ + deckD * 0.5 - 0.35, 0.72, deckY - 0.12 - (-2.20), 0.72);
  }

  // 临水三面雕石栏杆（前缘 +Z，南北两侧 ±X，留出东岸 -Z 入口台阶）
  const hwDeck = deckW * 0.5 - 0.18;
  const zBack = deckShiftZ - deckD * 0.5 + 0.18;
  const zFront = deckShiftZ + deckD * 0.5 - 0.18;
  const deckRailPts = [
    F.xz(-hwDeck, zBack + 2.4),
    F.xz(-hwDeck, zFront),
    F.xz(hwDeck, zFront),
    F.xz(hwDeck, zBack + 2.4),
  ];
  pushLotusBalustrade(stoneLightCol, deckRailPts, deckY, {
    height: 0.86,
    postSpacing: 2.35,
    postWidth: 0.20,
    finialCollector: stoneLightCol,
  });

  // 东岸宽阔入亭青石台阶（2 级连接漫步道 walkY 至挑台 deckY）
  buildStairFlight(stoneLightCol, {
    start: F.xz(0, zBack - 1.35),
    end: F.xz(0, zBack + 0.05),
    y0: walkY,
    y1: deckY,
    width: 6.4,
    stepCount: 3,
    baseY: -1.4,
    cheekWidth: 0.26,
    cheekHeight: 0.22,
  });

  // 2) 一层朱红敞开柱廊台基 + 12 根朱红圆柱 + 浅米粉墙与正中圆拱月亮门洞（1:1 复刻 22 图！）
  const plinthY = deckY + 0.24;
  const bodyW = 12.6;
  const bodyD = 8.0;
  F.box(stoneWarmCol, 0, deckY + 0.12, deckShiftZ - 0.25, bodyW + 0.9, 0.24, bodyD + 0.9);

  const colH = 3.95;
  const colXs = [-5.8, -2.0, 2.0, 5.8];
  const colZs = [deckShiftZ - 3.9, deckShiftZ - 0.25, deckShiftZ + 3.4];

  for (let xi = 0; xi < colXs.length; xi++) {
    for (let zi = 0; zi < colZs.length; zi++) {
      // 中排仅保留左右山墙侧柱，中间留给敞亮大厅与月亮门
      if (zi === 1 && (xi === 1 || xi === 2)) continue;
      const lx = colXs[xi];
      const lz = colZs[zi];
      // 石柱础鼓墩
      F.cyl(stoneLightCol, lx, plinthY, lz, 0.30, 0.25, 0.24, 10);
      // 朱红圆柱
      F.cyl(timberRedCol, lx, plinthY + 0.22, lz, 0.20, 0.19, colH - 0.22, 12);
    }
  }

  // 一层外檐额枋横梁、平板枋与檐下雀替斗拱装饰
  const eave1Y = plinthY + colH;
  F.box(timberRedCol, 0, eave1Y - 0.22, colZs[2], 12.0, 0.36, 0.30);
  F.box(timberRedCol, 0, eave1Y - 0.22, colZs[0], 12.0, 0.36, 0.30);
  F.box(timberRedCol, colXs[0], eave1Y - 0.22, deckShiftZ - 0.25, 0.30, 0.36, 7.6);
  F.box(timberRedCol, colXs[3], eave1Y - 0.22, deckShiftZ - 0.25, 0.30, 0.36, 7.6);
  // 檐下镂空花牙与金饰额枋线条
  F.box(goldCol, 0, eave1Y - 0.44, colZs[2], 11.4, 0.09, 0.14);
  F.box(timberDarkCol, 0, eave1Y - 0.04, deckShiftZ - 0.25, bodyW + 0.6, 0.16, bodyD + 0.6); // 100% 实心封底一层平顶吊顶！

  // 临水正面悬挂 3 盏红宫灯（22 图朱红檐下亮点）
  for (const lx of [-3.9, 0.0, 3.9]) {
    const [wx, wz] = F.xz(lx, colZs[2] + 0.15);
    pushHangingLantern(lanternRedCol, goldCol, timberDarkCol, wx, eave1Y - 0.38, wz, 0.95);
  }

  // 核心 22 图辨识特征：一层大厅后侧浅米粉墙 + 正中真 3D 镂空圆拱「月亮门洞」+ 两侧朱红格栅花窗！
  const wallZ = deckShiftZ - 1.15;
  const wallThick = 0.42;
  const wallH = colH - 0.18;
  const archR = 1.65;
  const archCenterY = plinthY + 1.62;
  const archSegs = 14;

  // 左右两侧实体浅米粉墙（x ∈ [-5.6, -1.85] 与 [+1.85, +5.6]）
  for (const side of [-1, 1]) {
    const wxCenter = side * 3.72;
    const wxSpan = 3.75;
    // 窗下实心矮槛墙
    F.box(plasterCol, wxCenter, plinthY + 0.58, wallZ, wxSpan, 1.16, wallThick);
    // 窗上实心粉墙过梁
    F.box(plasterCol, wxCenter, plinthY + wallH - 0.46, wallZ, wxSpan, 0.92, wallThick);
    // 窗左右侧实墙垛
    F.box(plasterCol, side * 5.20, plinthY + wallH * 0.5, wallZ, 0.80, wallH, wallThick);
    F.box(plasterCol, side * 2.25, plinthY + wallH * 0.5, wallZ, 0.80, wallH, wallThick);
    // 窗洞朱红木框 + 十字/井字岭南格栅窗棂
    const winCx = side * 3.72;
    const winCy = plinthY + 2.02;
    const winW = 2.15;
    const winH = 1.72;
    F.box(timberRedCol, winCx, winCy + winH * 0.5, wallZ, winW, 0.10, wallThick + 0.06);
    F.box(timberRedCol, winCx, winCy - winH * 0.5, wallZ, winW, 0.10, wallThick + 0.06);
    F.box(timberRedCol, winCx - winW * 0.5, winCy, wallZ, 0.10, winH, wallThick + 0.06);
    F.box(timberRedCol, winCx + winW * 0.5, winCy, wallZ, 0.10, winH, wallThick + 0.06);
    for (const gx of [-0.54, 0, 0.54]) {
      F.box(timberRedCol, winCx + gx, winCy, wallZ, 0.055, winH - 0.12, 0.08);
    }
    for (const gy of [-0.42, 0, 0.42]) {
      F.box(timberRedCol, winCx, winCy + gy, wallZ, winW - 0.12, 0.055, 0.08);
    }
  }

  // 中央圆拱月亮门洞拱肩实墙（以放射扇形体块无缝围合出真实通透圆洞！）
  const wallTopY = plinthY + wallH;
  const halfArchZone = 1.88;
  for (let i = 0; i < archSegs; i++) {
    const a0 = (i / archSegs) * Math.PI;
    const a1 = ((i + 1) / archSegs) * Math.PI;
    const x0 = Math.cos(a0) * archR;
    const y0 = archCenterY + Math.sin(a0) * archR;
    const x1 = Math.cos(a1) * archR;
    const y1 = archCenterY + Math.sin(a1) * archR;
    // 外缘齐平拱肩顶部矩形边界
    const ox0 = clamp(x0 * 1.45, -halfArchZone, halfArchZone);
    const ox1 = clamp(x1 * 1.45, -halfArchZone, halfArchZone);
    const zF = wallZ + wallThick * 0.5;
    const zB = wallZ - wallThick * 0.5;

    // 拱圈上部实心粉墙填充楔块（前面、后面、内拱底面全封闭）
    const pF0 = F.pt(x0, y0, zF);
    const pF1 = F.pt(x1, y1, zF);
    const pF2 = F.pt(ox1, wallTopY, zF);
    const pF3 = F.pt(ox0, wallTopY, zF);
    const pB0 = F.pt(x0, y0, zB);
    const pB1 = F.pt(x1, y1, zB);
    const pB2 = F.pt(ox1, wallTopY, zB);
    const pB3 = F.pt(ox0, wallTopY, zB);

    plasterCol.pushQuad(pF0, pF1, pF2, pF3, F.dir(0, 0, 1));
    plasterCol.pushQuad(pB1, pB0, pB3, pB2, F.dir(0, 0, -1));
    plasterCol.pushQuad(pF0, pB0, pB1, pF1, F.dir(-(x0 + x1), -(y0 + y1 - 2 * archCenterY), 0));
    plasterCol.pushQuad(pF3, pF2, pB2, pB3, [0, 1, 0]);

    // 朱红月亮门弧形包边线脚
    timberRedCol.pushStrut(
      F.pt(x0 * 0.99, y0, wallZ),
      F.pt(x1 * 0.99, y1, wallZ),
      0.11,
      wallThick + 0.08
    );
  }
  // 门洞下部两侧小圆弧护角（令月亮门呈经典圆润抱鼓曲线）
  for (const side of [-1, 1]) {
    F.box(plasterCol, side * 1.78, plinthY + 0.80, wallZ, 0.24, 1.60, wallThick);
    F.box(timberRedCol, side * 1.66, plinthY + 0.80, wallZ, 0.10, 1.60, wallThick + 0.08);
  }

  // 东西山墙侧朱红半敞美人靠栏板
  for (const side of [-1, 1]) {
    const pA = F.xz(side * 5.8, colZs[0] + 0.25);
    const pB = F.xz(side * 5.8, colZs[2] - 0.25);
    const outDir = F.dir(side, 0, 0);
    pushMeirenkaoBench(group, timberDarkCol, timberRedCol, pA, pB, plinthY, outDir[0], outDir[2]);
  }

  // 3) 第一层重檐翘角橙金琉璃瓦裙檐（100% 实心双面封底）
  const [rcx, rcz] = F.xz(0, deckShiftZ - 0.25);
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    rcx,
    rcz,
    15.8,
    11.2,
    eave1Y - 0.06,
    10.4,
    6.2,
    1.95,
    yaw,
    {
      sides: 4,
      cornerLift: 0.78,
      cornerFlare: 0.50,
      thickness: 0.26,
      curveSteps: 4,
      edgeSubdiv: 4,
      capTop: true,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.20,
    }
  );

  // 4) 二层暗层平座楼身（9.8m × 5.6m，高 1.68m，朱红檐柱 + 浅暖格栅窗 + 额枋）
  const upperBaseY = eave1Y + 1.88;
  const upperH = 1.68;
  F.box(creamWallCol, 0, upperBaseY + upperH * 0.5, deckShiftZ - 0.25, 9.6, upperH, 5.4);
  for (const lx of [-4.75, -1.65, 1.65, 4.75]) {
    for (const lz of [deckShiftZ - 2.95, deckShiftZ + 2.45]) {
      F.cyl(timberRedCol, lx, upperBaseY, lz, 0.16, 0.15, upperH, 10);
    }
  }
  F.box(timberRedCol, 0, upperBaseY + upperH - 0.14, deckShiftZ + 2.48, 9.8, 0.26, 0.24);
  F.box(timberRedCol, 0, upperBaseY + upperH - 0.14, deckShiftZ - 2.98, 9.8, 0.26, 0.24);
  F.box(timberDarkCol, 0, upperBaseY + upperH, deckShiftZ - 0.25, 10.2, 0.16, 6.0);

  // 5) 第二层主歇山翘角橙金琉璃瓦大屋顶（下段翘角飞檐 + 上段歇山正脊与山花，100% 实心双面封闭！）
  const eave2Y = upperBaseY + upperH - 0.04;
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    rcx,
    rcz,
    12.8,
    8.6,
    eave2Y,
    7.8,
    3.6,
    1.55,
    yaw,
    {
      sides: 4,
      cornerLift: 0.92,
      cornerFlare: 0.58,
      thickness: 0.25,
      curveSteps: 4,
      edgeSubdiv: 4,
      capTop: true,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.20,
    }
  );

  // 歇山主顶双坡正脊段（坐落于上层翘檐收口之上，配实心山花墙与正脊大鸱吻 + 金宝珠）
  const gableBaseY = eave2Y + 1.48;
  const ridgeRise = 1.95;
  pushSolidGableRoof(
    glazedOrangeCol,
    rcx,
    rcz,
    8.2,
    4.0,
    gableBaseY,
    ridgeRise,
    yaw,
    {
      overhangX: 0.45,
      overhangZ: 0.55,
      thickness: 0.24,
      hipped: false,
      fillGable: true,
      gableCollector: creamWallCol,
      ridgeCollector: tileDarkCol,
      ridgeHeight: 0.28,
      ridgeWidth: 0.26,
    }
  );
  // 歇山正脊两端翘起大鸱吻与中央金宝珠
  const ridgeTopY = gableBaseY + ridgeRise + 0.42;
  for (const side of [-1, 1]) {
    F.box(tileDarkCol, side * 4.42, ridgeTopY + 0.26, deckShiftZ - 0.25, 0.34, 0.62, 0.28);
    F.box(goldCol, side * 4.52, ridgeTopY + 0.58, deckShiftZ - 0.25, 0.22, 0.24, 0.22);
  }
  F.cyl(goldCol, 0, ridgeTopY + 0.04, deckShiftZ - 0.25, 0.20, 0.04, 0.52, 10);
}

/** 3.3 西岸标志性六角尖顶红亭（1:1 复刻 23/24 图，中心 (-724, 1447)） */
function buildWestHexagonalRedPavilion(group, p) {
  const {
    cx, cz, walkY, groundY,
    stoneLightCol, stoneWarmCol, timberRedCol, timberDarkCol,
    creamWallCol, glazedOrangeCol, tileDarkCol, ridgeWhiteCol, goldCol, lanternRedCol,
  } = p;

  // 平台标高稳居西岸微坡与水面之上，零穿地零悬空
  const deckY = Math.max(walkY + 0.42, groundY + 0.36);
  const deckR = 5.2;
  const hexSides = 6;
  const hexYaw = Math.PI / 6;

  // 1) 临水半圆/十二边形实心青石亲水基础墩（深插湖底 -2.00m）+ 挑出浅灰石台面
  stoneWarmCol.pushCylinder(cx, -2.00, cz, deckR + 0.22, deckR - 0.05, deckY - 0.14 - (-2.00), 12);
  stoneLightCol.pushCylinder(cx, deckY - 0.14, cz, deckR + 0.18, deckR + 0.18, 0.14, 12);

  // 挑台环绕雕石栏杆（面向小龙潭的东/北/南 8 段，留出西偏北入亭阶梯开口）
  const hexDeckPts = [];
  for (let i = 0; i < 9; i++) {
    // 从西南偏南 (+135°) 逆时针绕东侧湖面至西北 (-135°)
    const ang = (Math.PI * 0.72) - (i / 8) * (Math.PI * 1.44);
    hexDeckPts.push([cx + Math.cos(ang) * (deckR - 0.18), cz + Math.sin(ang) * (deckR - 0.18)]);
  }
  pushLotusBalustrade(stoneLightCol, hexDeckPts, deckY, {
    height: 0.82,
    postSpacing: 2.15,
    postWidth: 0.18,
    finialCollector: ridgeWhiteCol,
  });

  // 东偏北侧顺势衔接环湖漫步道的花岗岩石阶
  buildStairFlight(stoneLightCol, {
    start: [cx + 3.6, cz - 4.4],
    end: [cx + 2.2, cz - 2.6],
    y0: Math.max(walkY, groundY - 0.35),
    y1: deckY,
    width: 2.6,
    stepCount: 5,
    baseY: -1.6,
  });

  // 2) 六角青石须弥台基 + 6 根朱红圆柱 + 环绕朱红美人靠
  const plinthY = deckY + 0.22;
  stoneWarmCol.pushCylinder(cx, deckY, cz, 3.85, 3.72, 0.22, 6);

  const colR = 3.28;
  const colH = 3.45;
  const colPts = [];
  for (let i = 0; i < hexSides; i++) {
    const ang = hexYaw + (i / hexSides) * Math.PI * 2;
    const px = cx + Math.cos(ang) * colR;
    const pz = cz + Math.sin(ang) * colR;
    colPts.push([px, pz, ang]);
    stoneLightCol.pushCylinder(px, plinthY, pz, 0.24, 0.20, 0.20, 8);
    timberRedCol.pushCylinder(px, plinthY + 0.18, pz, 0.165, 0.155, colH - 0.18, 10);
  }

  // 6 道朱红额枋环梁 + 5 跨美人靠（留出第 4 跨朝西岸入亭口）+ 3 盏红宫灯
  const eave1Y = plinthY + colH;
  for (let i = 0; i < hexSides; i++) {
    const a = colPts[i];
    const b = colPts[(i + 1) % hexSides];
    timberRedCol.pushStrut([a[0], eave1Y - 0.18, a[1]], [b[0], eave1Y - 0.18, b[1]], 0.22, 0.28);
    goldCol.pushStrut([a[0], eave1Y - 0.38, a[1]], [b[0], eave1Y - 0.38, b[1]], 0.08, 0.10);

    // 留出西偏北入口（i === 3）不放美人靠
    if (i !== 3) {
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const outLen = Math.hypot(mx - cx, mz - cz) || 1;
      pushMeirenkaoBench(
        group,
        timberDarkCol,
        timberRedCol,
        [a[0] + (b[0] - a[0]) * 0.10, a[1] + (b[1] - a[1]) * 0.10],
        [a[0] + (b[0] - a[0]) * 0.90, a[1] + (b[1] - a[1]) * 0.90],
        plinthY,
        (mx - cx) / outLen,
        (mz - cz) / outLen
      );
    }

    if (i % 2 === 0) {
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      pushHangingLantern(lanternRedCol, goldCol, timberDarkCol, mx, eave1Y - 0.32, mz, 0.80);
    }
  }
  // 一层六角实心深木吊顶（杜绝仰视透空）
  timberDarkCol.pushCylinder(cx, eave1Y - 0.08, cz, colR + 0.15, colR + 0.15, 0.14, 6);

  // 3) 重檐六角攒尖翘角橙金琉璃瓦亭顶 + 金宝顶（100% 实心双面封闭！）
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    cx,
    cz,
    9.2,
    9.2,
    eave1Y - 0.04,
    5.2,
    5.2,
    1.45,
    0,
    {
      sides: 6,
      cornerLift: 0.62,
      cornerFlare: 0.38,
      thickness: 0.22,
      curveSteps: 3,
      edgeSubdiv: 3,
      capTop: true,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.16,
    }
  );

  // 上层六角明间颈部
  const neckY = eave1Y + 1.38;
  creamWallCol.pushCylinder(cx, neckY, cz, 2.38, 2.32, 0.88, 6);
  timberRedCol.pushCylinder(cx, neckY + 0.72, cz, 2.52, 2.52, 0.18, 6);

  // 顶层六角攒尖翘角橙金琉璃瓦顶
  const eave2Y = neckY + 0.86;
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    cx,
    cz,
    6.5,
    6.5,
    eave2Y,
    0,
    0,
    2.32,
    0,
    {
      sides: 6,
      cornerLift: 0.66,
      cornerFlare: 0.42,
      thickness: 0.20,
      curveSteps: 4,
      edgeSubdiv: 3,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.15,
    }
  );

  // 璀璨金宝顶（莲台 + 宝葫芦 + 尖刹）
  const apexY = eave2Y + 2.48;
  goldCol.pushCylinder(cx, apexY, cz, 0.42, 0.22, 0.20, 10);
  goldCol.pushCylinder(cx, apexY + 0.20, cz, 0.26, 0.26, 0.26, 10);
  goldCol.pushCylinder(cx, apexY + 0.46, cz, 0.22, 0.03, 0.56, 10);
}

/** 3.4 水中《刘三姐骑鲤鱼》深铜色主题雕塑（复刻 23/24 图，位置 (-658, 1418)） */
function buildLiuSanjieCarpStatue(p) {
  const { cx, cz, waterY, karstCliffCol, stoneDarkCol, bronzeCol, metalDarkCol } = p;

  // 1) 实心多块喀斯特礁石基座（深插湖底 -2.00m，出露水面约 1.65m）
  const reefBaseY = -2.00;
  pushKarstRock(karstCliffCol, cx, reefBaseY, cz, 3.15, 3.25, 2.85, 451, {
    slices: 10,
    stacks: 5,
    jaggedness: 0.28,
    topFlatness: 0.56,
    strata: 0.14,
    lean: 0.06,
  });
  pushKarstRock(stoneDarkCol, cx - 1.95, reefBaseY, cz + 0.95, 1.85, 2.45, 1.65, 452, {
    slices: 8,
    stacks: 4,
    jaggedness: 0.32,
    topFlatness: 0.26,
  });
  pushKarstRock(karstCliffCol, cx + 1.85, reefBaseY, cz - 0.85, 1.70, 2.25, 1.55, 453, {
    slices: 8,
    stacks: 4,
    jaggedness: 0.30,
    topFlatness: 0.28,
  });
  pushKarstRock(stoneDarkCol, cx + 0.75, reefBaseY, cz + 1.85, 1.45, 2.32, 1.35, 454, {
    slices: 7,
    stacks: 4,
    jaggedness: 0.28,
    topFlatness: 0.30,
  });
  pushKarstRock(karstCliffCol, cx - 1.25, reefBaseY, cz - 1.65, 1.50, 2.38, 1.35, 455, {
    slices: 7,
    stacks: 4,
    jaggedness: 0.30,
    topFlatness: 0.26,
  });

  // 2) 面向西南小龙潭开阔水面的凌波腾跃大鲤鱼 + 刘三姐侧坐铜像
  // 局部坐标：+Z 指向鱼头前进方向（西南），+Y 向上，+X 为鱼右侧
  const statueYaw = -2.32;
  const F = makeLocalFrame(cx, cz, statueYaw);
  const reefTopY = waterY + 1.65; // +1.21m

  // 鲤鱼支撑波浪铜柱（稳固焊入礁石顶面，零悬空）
  F.cyl(metalDarkCol, 0, reefTopY - 0.35, -0.35, 0.72, 0.42, 0.95, 10);

  // 大鲤鱼流线型弯曲脊柱（16 段光滑变径立体鱼身）
  const spinePts = [];
  const spineR = [];
  const spineSteps = 16;
  for (let i = 0; i <= spineSteps; i++) {
    const t = i / spineSteps; // 0 = 尾柄, 1 = 鱼吻
    const lz = -2.55 + t * 5.25;
    // 鱼身凌波跃起弧线（中背高拱，鱼尾翘扬，鱼头昂首）
    const ly = reefTopY + 0.65 + Math.sin(t * Math.PI * 0.92) * 1.45 + Math.pow(t, 2.2) * 0.85;
    const lx = Math.sin(t * Math.PI * 1.35) * 0.26;
    spinePts.push(F.pt(lx, ly, lz));
    // 丰满鲤鱼剖面半径：尾细 -> 腹肥 -> 头收
    const rProfile = 0.16 + Math.pow(Math.sin(t * Math.PI * 0.96), 0.78) * 0.78;
    spineR.push(rProfile);
  }
  bronzeCol.pushPolylineTube(spinePts, (_u, idx) => spineR[idx], 10, { capEnds: true });

  // 鱼腹侧饱满圆润加厚（增强鲤鱼纵高轮廓）
  const bellyCenter = F.pt(0.08, reefTopY + 1.92, 0.35);
  pushEllipsoid(bronzeCol, bellyCenter[0], bellyCenter[1], bellyCenter[2], 0.76, 0.92, 1.35, 9, 6);

  // 鱼头、吻部与双须
  const headPos = spinePts[spineSteps - 1];
  const snoutPos = spinePts[spineSteps];
  pushEllipsoid(metalDarkCol, headPos[0], headPos[1], headPos[2], 0.56, 0.54, 0.68, 8, 5);
  for (const side of [-1, 1]) {
    const b0 = F.pt(side * 0.28, reefTopY + 2.35, 2.55);
    const b1 = F.pt(side * 0.68, reefTopY + 2.05, 2.88);
    const b2 = F.pt(side * 0.95, reefTopY + 1.65, 2.62);
    metalDarkCol.pushPolylineTube([b0, b1, b2], (u) => 0.055 * (1 - u * 0.65), 5);
    // 舒展胸鳍
    const pfBase = F.pt(side * 0.62, reefTopY + 1.72, 1.15);
    const pfTip = F.pt(side * 1.62, reefTopY + 1.15, 0.55);
    const pfRear = F.pt(side * 0.95, reefTopY + 1.32, 0.18);
    bronzeCol.pushStrut(pfBase, pfTip, 0.22, 0.08);
    bronzeCol.pushStrut(pfTip, pfRear, 0.16, 0.07);
    bronzeCol.pushStrut(pfBase, pfRear, 0.18, 0.08);
  }

  // 鲤鱼高耸背鳍
  const dorsalBase0 = F.pt(0.02, reefTopY + 2.75, 0.95);
  const dorsalBase1 = F.pt(-0.04, reefTopY + 2.52, -0.65);
  const dorsalTop0 = F.pt(0.02, reefTopY + 3.22, 0.55);
  const dorsalTop1 = F.pt(-0.06, reefTopY + 3.12, -1.05);
  metalDarkCol.pushStrut(dorsalBase0, dorsalTop0, 0.10, 0.28);
  metalDarkCol.pushStrut(dorsalTop0, dorsalTop1, 0.09, 0.24);
  metalDarkCol.pushStrut(dorsalBase1, dorsalTop1, 0.10, 0.24);

  // 凌空甩尾的巨型分叉新月尾鳍（23/24 图高辨识剪影！）
  const tailRoot = spinePts[0];
  const tailUp = F.pt(-0.22, reefTopY + 2.38, -3.72);
  const tailLow = F.pt(0.18, reefTopY + 0.72, -3.55);
  const tailNotch = F.pt(-0.04, reefTopY + 1.52, -3.18);
  metalDarkCol.pushStrut(tailRoot, tailUp, 0.14, 0.42);
  metalDarkCol.pushStrut(tailRoot, tailLow, 0.14, 0.38);
  bronzeCol.pushStrut(tailUp, tailNotch, 0.12, 0.30);
  bronzeCol.pushStrut(tailLow, tailNotch, 0.12, 0.28);
  // 细化尾鳍扇面填充
  for (let i = 0; i <= 4; i++) {
    const f = i / 4;
    const tip = [
      tailLow[0] + (tailUp[0] - tailLow[0]) * f,
      tailLow[1] + (tailUp[1] - tailLow[1]) * f,
      tailLow[2] + (tailUp[2] - tailLow[2]) * f,
    ];
    bronzeCol.pushTube(tailRoot, tip, 0.11, 5, { r1: 0.04 });
  }

  // 3) 侧坐鲤鱼背上的刘三姐立体剪影铜像（飘逸壮族长裙 + 歌姿双臂 + 发髻 + 迎风飘带）
  const seatY = reefTopY + 2.52;
  const seatZ = 0.18;
  // 壮族飘逸百褶长裙（侧垂于鱼身右翼）
  F.cyl(metalDarkCol, 0.16, seatY - 0.58, seatZ - 0.10, 0.78, 0.36, 1.05, 10);
  const drapeStart = F.pt(0.24, seatY + 0.10, seatZ);
  const drapeEnd = F.pt(0.78, seatY - 0.82, seatZ - 0.38);
  bronzeCol.pushTube(drapeStart, drapeEnd, 0.34, 8, { r1: 0.52 });

  // 纤细上身与优雅前倾歌姿躯干
  const hipP = F.pt(0.08, seatY + 0.38, seatZ);
  const chestP = F.pt(0.05, seatY + 1.38, seatZ + 0.16);
  const neckP = F.pt(0.04, seatY + 1.66, seatZ + 0.20);
  bronzeCol.pushTube(hipP, chestP, 0.26, 8, { r1: 0.29 });
  bronzeCol.pushTube(chestP, neckP, 0.13, 8, { r1: 0.10 });

  // 头部与经典壮族高盘发髻
  const headC = F.pt(0.04, seatY + 1.94, seatZ + 0.24);
  pushEllipsoid(bronzeCol, headC[0], headC[1], headC[2], 0.22, 0.26, 0.23, 8, 6);
  const bunC = F.pt(0.03, seatY + 2.22, seatZ + 0.08);
  pushEllipsoid(metalDarkCol, bunC[0], bunC[1], bunC[2], 0.15, 0.14, 0.15, 7, 5);

  // 左臂凌空高扬放歌（极具 23/24 图剪影张力！）+ 右手扶鲤/执绣球扇
  const lShoulder = F.pt(-0.24, seatY + 1.36, seatZ + 0.15);
  const lElbow = F.pt(-0.62, seatY + 1.82, seatZ + 0.45);
  const lHand = F.pt(-0.48, seatY + 2.48, seatZ + 0.76);
  bronzeCol.pushPolylineTube([lShoulder, lElbow, lHand], (u) => 0.105 - u * 0.035, 6);

  const rShoulder = F.pt(0.32, seatY + 1.32, seatZ + 0.14);
  const rElbow = F.pt(0.58, seatY + 0.96, seatZ + 0.42);
  const rHand = F.pt(0.35, seatY + 0.72, seatZ + 0.88);
  bronzeCol.pushPolylineTube([rShoulder, rElbow, rHand], (u) => 0.10 - u * 0.03, 6);

  // 两条随湖风向后曼舞的立体铜飘带（从双肩与袖口飘向鱼尾上方）
  const ribA = [
    lElbow,
    F.pt(-0.88, seatY + 1.98, seatZ - 0.35),
    F.pt(-0.62, seatY + 1.56, seatZ - 1.25),
    F.pt(-0.92, seatY + 1.72, seatZ - 2.05),
  ];
  const ribB = [
    rShoulder,
    F.pt(0.76, seatY + 1.48, seatZ - 0.55),
    F.pt(0.92, seatY + 1.12, seatZ - 1.42),
    F.pt(0.58, seatY + 1.38, seatZ - 2.15),
  ];
  metalDarkCol.pushPolylineTube(ribA, (u) => 0.075 - u * 0.025, 5);
  metalDarkCol.pushPolylineTube(ribB, (u) => 0.070 - u * 0.025, 5);
}

/** 3.5 北岸临水长厅（精确贴合 b#8685，复刻 24 图右侧岭南平顶观景大厅） */
function buildNorthShoreViewingHall(p) {
  const {
    ring, walkY,
    stoneLightCol, stoneWarmCol, stoneDarkCol,
    plasterCol, creamWallCol, timberRedCol, glassCol, metalDarkCol,
  } = p;

  const p0 = ring[0];
  const p1 = ring[1];
  const p2 = ring[2];
  const p3 = ring[3];
  const cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
  const cz = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25;
  // 长轴 p0 -> p1（沿北岸向东偏北），+Z 局部轴指向南偏东（面向小龙潭湖面！）
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz); // ~31.36m
  const dep = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); // ~10.38m
  const yaw = Math.atan2(-dz, dx); // +0.235 rad

  const F = makeLocalFrame(cx, cz, yaw);
  const plinthY = walkY + 0.20;
  const f1H = 3.85;
  const f2H = 3.45;
  const roofY = plinthY + f1H + f2H;

  // 1) 深埋花岗岩台基（-1.20m -> plinthY）+ 面向湖面的 2 级迎宾长石阶
  F.box(stoneWarmCol, 0, (-1.20 + plinthY) * 0.5, 0, len + 0.4, plinthY - (-1.20), dep + 0.4);
  F.box(stoneLightCol, 0, plinthY - 0.06, dep * 0.5 + 0.55, len - 0.8, 0.14, 0.75);

  // 2) 底层敞开灰白柱廊（10 跨 11 柱，2.5m 进深临水长廊 + 退后玻璃厅堂）
  const bays = 10;
  const colFrontZ = dep * 0.5 - 0.35;
  const rearWallZ = dep * 0.5 - 2.65;
  for (let i = 0; i <= bays; i++) {
    const lx = -len * 0.5 + 0.42 + (i / bays) * (len - 0.84);
    F.box(stoneWarmCol, lx, plinthY + 0.22, colFrontZ, 0.56, 0.44, 0.56);
    F.box(stoneLightCol, lx, plinthY + f1H * 0.5, colFrontZ, 0.42, f1H, 0.42);
    // 柱间临水低石座/门廊过梁
    if (i < bays) {
      const mx = lx + (len - 0.84) / (bays * 2);
      F.box(stoneLightCol, mx, plinthY + f1H - 0.28, colFrontZ, (len - 0.84) / bays + 0.06, 0.56, 0.46);
    }
  }
  // 底层后半实体厅堂（面向小龙潭做落地玻璃长窗，两侧与北面做岭南粉墙）
  const coreD = dep - 2.65;
  const coreCenterZ = -dep * 0.5 + coreD * 0.5;
  F.box(plasterCol, 0, plinthY + f1H * 0.5, coreCenterZ, len - 0.6, f1H, coreD - 0.3);
  F.box(glassCol, 0, plinthY + 1.80, rearWallZ + 0.04, len - 2.4, 2.75, 0.14);
  for (let i = 0; i <= bays; i++) {
    const lx = -len * 0.5 + 1.2 + (i / bays) * (len - 2.4);
    F.box(metalDarkCol, lx, plinthY + 1.80, rearWallZ + 0.08, 0.10, 2.82, 0.18);
  }

  // 一二层间宽厚挑出石檐腰线（复刻 24 图层次分明的浅灰楼板带）
  F.box(stoneLightCol, 0, plinthY + f1H, 0.22, len + 0.95, 0.34, dep + 0.85);
  F.box(timberRedCol, 0, plinthY + f1H - 0.20, dep * 0.5 + 0.32, len + 0.45, 0.12, 0.16);

  // 3) 二层岭南观景廊厅（灰白柱框 + 韵律长窗 + 檐口压顶）
  const f2Y = plinthY + f1H + 0.17;
  F.box(creamWallCol, 0, f2Y + f2H * 0.5, -0.15, len - 0.35, f2H, dep - 0.55);
  F.box(glassCol, 0, f2Y + 1.65, dep * 0.5 - 0.38, len - 2.0, 2.10, 0.16);
  F.box(glassCol, 0, f2Y + 1.65, -dep * 0.5 + 0.12, len - 2.4, 1.85, 0.16);
  for (let i = 0; i <= bays; i++) {
    const lx = -len * 0.5 + 0.42 + (i / bays) * (len - 0.84);
    F.box(stoneLightCol, lx, f2Y + f2H * 0.5, dep * 0.5 - 0.30, 0.44, f2H, 0.40);
    F.box(stoneLightCol, lx, f2Y + f2H * 0.5, -dep * 0.5 + 0.10, 0.40, f2H, 0.36);
  }
  F.box(stoneLightCol, 0, roofY, 0.15, len + 1.10, 0.36, dep + 0.95);
  F.box(timberRedCol, 0, roofY - 0.22, dep * 0.5 + 0.38, len + 0.65, 0.12, 0.16);

  // 4) 规整平顶观景大露台 + 四周矮女儿墙（精准还原 24 图与 arcgis-10 顶视！）
  const deckTopY = roofY + 0.18;
  F.box(stoneDarkCol, 0, deckTopY + 0.04, 0, len - 0.6, 0.08, dep - 0.6);
  const paraH = 1.05;
  const hwL = len * 0.5 - 0.15;
  const hdL = dep * 0.5 - 0.15;
  F.box(stoneLightCol, 0, deckTopY + paraH * 0.5, hdL, len, paraH, 0.32);
  F.box(stoneLightCol, 0, deckTopY + paraH * 0.5, -hdL, len, paraH, 0.32);
  F.box(stoneLightCol, -hwL, deckTopY + paraH * 0.5, 0, 0.32, paraH, dep);
  F.box(stoneLightCol, hwL, deckTopY + paraH * 0.5, 0, 0.32, paraH, dep);
  // 女儿墙顶石压顶与韵律垛柱（对应 24 图露台边缘节律）
  F.box(stoneWarmCol, 0, deckTopY + paraH + 0.07, hdL, len + 0.18, 0.14, 0.44);
  F.box(stoneWarmCol, 0, deckTopY + paraH + 0.07, -hdL, len + 0.18, 0.14, 0.44);
  F.box(stoneWarmCol, -hwL, deckTopY + paraH + 0.07, 0, 0.44, 0.14, dep + 0.18);
  F.box(stoneWarmCol, hwL, deckTopY + paraH + 0.07, 0, 0.44, 0.14, dep + 0.18);
  for (let i = 0; i <= bays; i++) {
    const lx = -hwL + (i / bays) * (hwL * 2);
    F.box(stoneWarmCol, lx, deckTopY + paraH * 0.55, hdL + 0.06, 0.44, paraH + 0.18, 0.44);
    F.box(stoneWarmCol, lx, deckTopY + paraH * 0.55, -hdL - 0.06, 0.44, paraH + 0.18, 0.44);
  }
  // 屋顶偏北侧精致楼梯间出入口小亭
  F.box(plasterCol, -9.2, deckTopY + 1.15, -1.8, 4.8, 2.30, 3.2);
  F.box(stoneWarmCol, -9.2, deckTopY + 2.36, -1.8, 5.2, 0.18, 3.6);
}

// ── 4. 子组 2：陡峭灰白喀斯特绝壁立鱼峰 × 山顶古亭 × 全山密林 × 跨园红黄蓝索道 ─

function buildLiyufengKarstPeakAndCableway(datums, materialLib, geometryData, bldgIndex) {
  const group = new THREE.Group();
  group.name = 'LiyufengKarstPeakAndCableway';

  const karstCliffCol = createCollector();
  const karstDarkCol = createCollector();
  const mountainSlopeCol = createCollector();
  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const creamWallCol = createCollector();
  const glazedOrangeCol = createCollector();
  const tileDarkCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const goldCol = createCollector();
  const towerSilverCol = createCollector();
  const metalDarkCol = createCollector();
  const cableWireCol = createCollector(); // 纯高空悬链线钢缆（obstacle=false）
  const cableDeckCol = createCollector(); // T1 / T5 索道可走登车甲板与台阶（walkable=true, obstacle=false）
  const cableDeckWoodCol = createCollector(); // T5 暖木栈板（walkable=true, obstacle=false）
  const cableRailCol = createCollector(); // T1 / T5 临崖护栏（obstacle=true, isThinBarrier=true）
  const cableRailGlassCol = createCollector(); // T5 透明玻璃护栏板（obstacle=true, isThinBarrier=true）
  const cableSolidCol = createCollector(); // T1 / T5 站房实心承台、立柱与基础（obstacle=true）
  const cableCanopyCol = createCollector(); // T5 上空挑檐屋棚与驱动轮仓（obstacle=false）
  const cableCanopyRedCol = createCollector(); // T5 中式朱红木檐装饰（obstacle=false）
  const cableGlowCol = createCollector(); // 索道站夜间暖金轮廓灯带（obstacle=false）

  const [px, pz] = LIYUFENG_CENTER;

  // ── 4.1 雄奇喀斯特绝壁「立鱼峰」（拔地而起至 y ≈ 84m，1:1 复刻 22 & 24 图！）──
  // A) 下半部宽厚翠绿喀斯特缓坡山座（深埋原 29.6m 地形以下 -2.5m，顺滑衔接地表零断崖缝隙）
  const baseButtresses = [
    [px, pz, 37.5, 42.0, 34.5, 701, 0.44, 0.20, 0.25],
    [px + 17.5, pz - 13.5, 22.0, 34.0, 20.5, 702, 0.34, 0.24, 0.65],
    [px - 19.0, pz + 11.5, 24.5, 39.0, 21.5, 703, 0.36, 0.22, 1.20],
    [px - 13.5, pz - 18.0, 21.0, 33.5, 19.5, 704, 0.32, 0.24, 2.05],
    [px + 12.5, pz + 18.5, 22.5, 35.0, 20.0, 705, 0.32, 0.24, 2.75],
    [px - 2.0, pz + 24.0, 19.5, 31.0, 18.0, 706, 0.28, 0.25, 3.40],
    [px + 23.0, pz + 4.5, 18.5, 29.5, 18.0, 707, 0.30, 0.24, 4.15],
  ];
  for (const [bx, bz, rx, ry, rz, seed, flat, jag, yaw] of baseButtresses) {
    const gY = datums.sampleGround(bx, bz);
    pushKarstRock(mountainSlopeCol, bx, gY - 3.2, bz, rx, ry, rz, seed, {
      slices: 11,
      stacks: 6,
      jaggedness: jag,
      topFlatness: flat,
      strata: 0.10,
      lean: 0.08,
      yaw,
    });
  }

  // B) 上半部 40m..84.2m 垂直浅灰白石灰岩喀斯特绝壁主峰与多棱岩柱（22/24 图一眼惊艳的神韵！）
  const coreBaseY = 24.0;
  // 中心主孤峰绝壁柱（顶面平坦化承载立鱼峰顶亭，y = 84.2m）
  pushKarstRock(karstCliffCol, px, coreBaseY, pz, 19.2, LIYUFENG_SUMMIT_Y - coreBaseY, 17.4, 711, {
    slices: 14,
    stacks: 9,
    jaggedness: 0.24,
    topFlatness: 0.54,
    strata: 0.14,
    lean: 0.05,
    yaw: 0.28,
  });

  // 环绕主绝壁的 7 座削壁岩脊、东面垂直峭壁与西南峰肩岩峰（复刻 22 图右侧陡峭白崖与左侧绿肩）
  const cliffPinnacles = [
    // 东面标志性垂直浅灰白刀削绝壁（面向小龙潭，22/24 图核心视觉面！）
    [px + 10.5, 25.0, pz - 4.5, 11.2, 52.5, 10.4, 712, 0.20, 0.28, 0.40],
    [px + 8.0, 26.0, pz + 8.5, 10.8, 49.0, 9.6, 713, 0.22, 0.28, 1.15],
    // 北侧峻峭岩脊
    [px - 4.5, 22.0, pz - 12.0, 11.6, 51.0, 10.2, 714, 0.18, 0.30, 1.90],
    [px + 5.0, 20.0, pz - 15.5, 9.5, 42.5, 9.2, 715, 0.20, 0.28, 2.55],
    // 西北陡壁
    [px - 12.8, 24.0, pz - 3.5, 11.8, 49.5, 10.8, 716, 0.22, 0.26, 3.20],
    // 南侧刀削岩柱
    [px - 3.5, 23.0, pz + 13.5, 11.2, 47.0, 10.5, 717, 0.19, 0.28, 3.95],
    // 西南峰肩（托举观景铁塔，22 图左侧山肩 y ≈ 64.5m）
    [MAST_POS[0], 18.0, MAST_POS[1], 13.8, 46.5, 12.8, 718, 0.48, 0.24, 4.60],
  ];
  for (const [cxR, y0, czR, rx, ry, rz, seed, flat, jag, yaw] of cliffPinnacles) {
    pushKarstRock(karstCliffCol, cxR, y0, czR, rx, ry, rz, seed, {
      slices: 10,
      stacks: 7,
      jaggedness: jag,
      topFlatness: flat,
      strata: 0.15,
      lean: 0.09,
      yaw,
    });
  }

  // 喀斯特风化深灰石灰岩节理叠块（嵌入绝壁阴影凹槽，强化白膜与三渲二双态立体雕塑感）
  const darkCrags = [
    [px + 13.5, 28.0, pz + 1.5, 7.2, 36.0, 6.8, 721],
    [px - 9.5, 29.0, pz - 10.5, 7.8, 38.5, 7.2, 722],
    [px + 2.5, 31.0, pz + 12.0, 7.4, 34.5, 6.9, 723],
    [px - 14.2, 26.0, pz + 6.0, 8.2, 35.0, 7.5, 724],
    [px + 9.5, 34.0, pz - 11.0, 6.8, 32.0, 6.4, 725],
  ];
  for (const [cxR, y0, czR, rx, ry, rz, seed] of darkCrags) {
    pushKarstRock(karstDarkCol, cxR, y0, czR, rx, ry, rz, seed, {
      slices: 9,
      stacks: 6,
      jaggedness: 0.30,
      topFlatness: 0.16,
      strata: 0.18,
      lean: 0.11,
    });
  }

  // 先装配立鱼峰三大喀斯特山体网格，供后续 T1 索道塔基与全山攀坡密林精准射线贴合真实岩面！
  const baseSlopesMesh = flushCol(group, mountainSlopeCol, 'terrainMountain', materialLib, 'LiyufengBaseSlopes', {
    edgeAngle: 36,
    softEdges: true,
  });
  const cliffSpireMesh = flushCol(group, karstCliffCol, 'myKarstCliff', materialLib, 'LiyufengKarstCliffSpire', {
    edgeAngle: 30,
    softEdges: true,
  });
  const fissureRocksMesh = flushCol(group, karstDarkCol, 'fqStoneDark', materialLib, 'LiyufengKarstFissureRocks', {
    edgeAngle: 32,
    softEdges: true,
  });

  const peakRockMeshes = [baseSlopesMesh, cliffSpireMesh, fissureRocksMesh].filter(Boolean);
  for (const m of peakRockMeshes) m.updateMatrixWorld(true);

  const sampleRock = createPeakSurfaceQuery(peakRockMeshes);

  /** 精确射线采样新建喀斯特山体真实顶面标高、法向与所属岩层（彻底解决坡面树埋壳与 T1 塔基半埋！） */
  const sampleExactPeakSurface = (x, z) => {
    const baseY = datums.sampleGround(x, z);
    if (Math.hypot(x - px, z - pz) > 58 || peakRockMeshes.length === 0) {
      return { y: baseY, meshName: null, normalY: 1.0, onSculptedRock: false };
    }
    const surface = sampleRock(x, z);
    if (surface && surface.y > baseY) return { ...surface, onSculptedRock: true };
    return { y: baseY, meshName: null, normalY: 1.0, onSculptedRock: false };
  };

  // ── 4.2 山顶「立鱼峰顶亭」（(-800, 1480, y ≈ 84.2m) 朱红双层飞檐古亭 + 青石观景平台）──
  buildSummitPavilion(group, {
    cx: px,
    cz: pz,
    summitY: LIYUFENG_SUMMIT_Y,
    stoneLightCol,
    stoneWarmCol,
    timberRedCol,
    timberDarkCol,
    creamWallCol,
    glazedOrangeCol,
    tileDarkCol,
    ridgeWhiteCol,
    goldCol,
  });

  // ── 4.3 峰肩纤细钢格栅观景铁塔/桅杆（对照 22 图左侧峰肩，(-815, 1493)）──
  const mastSurf = sampleExactPeakSurface(MAST_POS[0], MAST_POS[1]);
  buildShoulderObservationMast({
    cx: MAST_POS[0],
    cz: MAST_POS[1],
    baseY: Math.max(64.2, mastSurf.y - 0.15),
    stoneWarmCol,
    towerSilverCol,
    metalDarkCol,
  });

  // ── 4.4 自东坡盘旋登峰的青石阶梯与休息平台（实心深嵌山体，零悬空）──
  const stairNodes = buildEastSlopeSummitStairs({
    datums,
    stoneWarmCol,
    stoneLightCol,
    metalDarkCol,
  });

  // ── 4.5 鱼峰—马鞍山空中红黄蓝观光索道（T1..T5 全贯通双股悬链线 + 12 节动态红黄蓝透空玻璃车厢 + 双端登车站）──
  const cablewayResult = buildYufengMaanshanCableway({
    group,
    datums,
    materialLib,
    sampleExactPeakSurface,
    stoneWarmCol,
    towerSilverCol,
    metalDarkCol,
    goldCol,
    cableWireCol,
    cableDeckCol,
    cableDeckWoodCol,
    cableRailCol,
    cableRailGlassCol,
    cableSolidCol,
    cableCanopyCol,
    cableCanopyRedCol,
    cableGlowCol,
  });

  // 装配子组 2 其余静态精雕网格（按碰撞契约精确分桶）
  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'LiyufengSummitAndStairStoneLight', { edgeAngle: 28 });
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'LiyufengSummitAndTowerConcrete', { edgeAngle: 28 });
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'LiyufengSummitPavilionRedTimber', { edgeAngle: 28 });
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'LiyufengSummitPavilionSoffit', { edgeAngle: 30 });
  flushCol(group, creamWallCol, 'ybWallCream', materialLib, 'LiyufengSummitPavilionNeck', { edgeAngle: 28 });
  flushCol(group, glazedOrangeCol, 'myGlazedOrange', materialLib, 'LiyufengSummitGlazedOrangeRoof', { edgeAngle: 24 });
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'LiyufengSummitRoofRidges', { edgeAngle: 26 });
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'LiyufengSummitStoneFinials', { edgeAngle: 30 });
  flushCol(group, goldCol, 'ybGold', materialLib, 'LiyufengSummitAndCablewayGold', { edgeAngle: 28 });
  flushCol(group, towerSilverCol, 'cbdBubugaoSilver', materialLib, 'CablewayPortalTowersSilver', {
    edgeAngle: 26,
    obstacle: true,
    walkable: false,
  });
  flushCol(group, metalDarkCol, 'fqMetalDark', materialLib, 'CablewaySteelFramesAndStairRails', {
    edgeAngle: 28,
    obstacle: true,
    isThinBarrier: true,
    walkable: false,
  });
  flushCol(group, cableWireCol, 'fqMetalDark', materialLib, 'CablewayAerialCables', {
    edgeAngle: 28,
    obstacle: false,
    walkable: false,
  });
  flushCol(group, cableDeckCol, 'ybStoneLight', materialLib, 'YufengCablewayBoardingDecks', {
    edgeAngle: 28,
    obstacle: false,
    walkable: true,
  });
  flushCol(group, cableDeckWoodCol, 'ybTimberDark', materialLib, 'YufengCablewayBoardingTimber', {
    edgeAngle: 28,
    obstacle: false,
    walkable: true,
  });
  flushCol(group, cableSolidCol, 'ybStoneWarm', materialLib, 'YufengCablewayStationBasesAndColumns', {
    edgeAngle: 28,
    obstacle: true,
    walkable: false,
  });
  flushCol(group, cableRailCol, 'fqMetalDark', materialLib, 'YufengCablewayStationRailings', {
    edgeAngle: 28,
    obstacle: true,
    isThinBarrier: true,
    walkable: false,
  });
  if (!cableRailGlassCol.isEmpty()) {
    const railGlassMat =
      typeof materialLib?.createAnimeGlassMaterial === 'function'
        ? materialLib.createAnimeGlassMaterial({ color: 0xd6f2ff, opacity: 0.24 })
        : materialLib.get('fqTowerGlass');
    addMeshWithEdges(group, cableRailGlassCol.toGeometry(), railGlassMat, materialLib, {
      name: 'YufengCablewayStationGlassRailings',
      obstacle: true,
      isThinBarrier: true,
      walkable: false,
      castShadow: false,
      edges: false,
      renderOrder: 3,
    });
  }
  flushCol(group, cableCanopyCol, 'cbdBubugaoSilver', materialLib, 'YufengCablewayStationCanopy', {
    edgeAngle: 26,
    obstacle: false,
    walkable: false,
  });
  flushCol(group, cableCanopyRedCol, 'ybTimberRed', materialLib, 'YufengCablewayStationCanopyTimber', {
    edgeAngle: 28,
    obstacle: false,
    walkable: false,
  });
  if (!cableGlowCol.isEmpty() && cablewayResult?.glowMat) {
    const glowMesh = new THREE.Mesh(cableGlowCol.toGeometry(), cablewayResult.glowMat);
    glowMesh.name = 'YufengCablewayNightContours';
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    glowMesh.userData.skipAnimeOutline = true;
    glowMesh.userData.obstacle = false;
    glowMesh.userData.walkable = false;
    group.add(glowMesh);
  }

  // ── 4.6 全山浓密亚热带绿林与粉紫荆点缀（~830 株 InstancedMesh，含 200+ 株攀坡绿林直抵上部白崖脚下！）──
  buildYufengSubtropicalForest(group, datums, materialLib, geometryData, bldgIndex, sampleExactPeakSurface, stairNodes);

  if (cablewayResult) {
    group.userData.yufengCableway = cablewayResult.meta;
    group.userData.update = cablewayResult.update;
    group.userData.setTimeOfDay = cablewayResult.setTimeOfDay;
  }

  return group;
}

/** 4.2 山顶「立鱼峰顶亭」（(-800, 1480, y ≈ 84.2m)） */
function buildSummitPavilion(group, p) {
  const {
    cx, cz, summitY,
    stoneLightCol, stoneWarmCol, timberRedCol, timberDarkCol,
    creamWallCol, glazedOrangeCol, tileDarkCol, ridgeWhiteCol, goldCol,
  } = p;

  // 实心青石山顶观景台基（深扎峰岩 -3.8m 至 80.4m 杜绝任何山顶悬空）
  const deckR = 6.2;
  stoneWarmCol.pushCylinder(cx, summitY - 3.8, cz, deckR + 0.55, deckR, 3.65, 12);
  stoneLightCol.pushCylinder(cx, summitY - 0.15, cz, deckR + 0.16, deckR + 0.16, 0.15, 12);

  // 山顶平台围栏（在东南侧留出登顶石阶入口开口）
  const railPts = [];
  for (let i = 0; i <= 10; i++) {
    const ang = 0.52 + (i / 10) * (Math.PI * 2 - 0.72);
    railPts.push([cx + Math.cos(ang) * (deckR - 0.22), cz + Math.sin(ang) * (deckR - 0.22)]);
  }
  pushLotusBalustrade(stoneLightCol, railPts, summitY, {
    height: 0.94,
    postSpacing: 2.35,
    postWidth: 0.20,
    finialCollector: ridgeWhiteCol,
  });

  // 抬升八角石台基 + 8 根朱红圆柱 + 双层飞檐橙金琉璃瓦重檐攒尖顶
  const plinthY = summitY + 0.28;
  stoneWarmCol.pushCylinder(cx, summitY, cz, 4.15, 4.00, 0.28, 8);

  const colR = 3.35;
  const colH = 3.55;
  const sides = 8;
  const colPts = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2 + Math.PI / 8;
    const px = cx + Math.cos(ang) * colR;
    const pz = cz + Math.sin(ang) * colR;
    colPts.push([px, pz]);
    stoneLightCol.pushCylinder(px, plinthY, pz, 0.23, 0.19, 0.22, 8);
    timberRedCol.pushCylinder(px, plinthY + 0.20, pz, 0.17, 0.16, colH - 0.20, 10);
  }

  const eave1Y = plinthY + colH;
  for (let i = 0; i < sides; i++) {
    const a = colPts[i];
    const b = colPts[(i + 1) % sides];
    timberRedCol.pushStrut([a[0], eave1Y - 0.18, a[1]], [b[0], eave1Y - 0.18, b[1]], 0.22, 0.28);
    if (i !== 0) {
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const ol = Math.hypot(mx - cx, mz - cz) || 1;
      pushMeirenkaoBench(
        group,
        timberDarkCol,
        timberRedCol,
        [a[0] + (b[0] - a[0]) * 0.10, a[1] + (b[1] - a[1]) * 0.10],
        [a[0] + (b[0] - a[0]) * 0.90, a[1] + (b[1] - a[1]) * 0.90],
        plinthY,
        (mx - cx) / ol,
        (mz - cz) / ol
      );
    }
  }
  timberDarkCol.pushCylinder(cx, eave1Y - 0.08, cz, colR + 0.16, colR + 0.16, 0.14, 8);

  // 第一层八角翘角重檐橙金琉璃瓦顶（100% 实心双面封底）
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    cx,
    cz,
    9.8,
    9.8,
    eave1Y - 0.04,
    5.6,
    5.6,
    1.52,
    0,
    {
      sides: 8,
      cornerLift: 0.68,
      cornerFlare: 0.42,
      thickness: 0.22,
      curveSteps: 3,
      edgeSubdiv: 3,
      capTop: true,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.16,
    }
  );

  // 二层八角平座明间 + 顶层八角攒尖飞檐橙金瓦顶 + 金宝顶
  const neckY = eave1Y + 1.45;
  creamWallCol.pushCylinder(cx, neckY, cz, 2.55, 2.48, 1.05, 8);
  timberRedCol.pushCylinder(cx, neckY + 0.88, cz, 2.68, 2.68, 0.20, 8);

  const eave2Y = neckY + 1.04;
  pushSolidUpturnedRoof(
    glazedOrangeCol,
    cx,
    cz,
    6.9,
    6.9,
    eave2Y,
    0,
    0,
    2.48,
    0,
    {
      sides: 8,
      cornerLift: 0.72,
      cornerFlare: 0.44,
      thickness: 0.20,
      curveSteps: 4,
      edgeSubdiv: 3,
      ridgeCollector: tileDarkCol,
      ridgeSize: 0.15,
    }
  );

  const apexY = eave2Y + 2.64;
  goldCol.pushCylinder(cx, apexY, cz, 0.44, 0.24, 0.22, 10);
  goldCol.pushCylinder(cx, apexY + 0.22, cz, 0.28, 0.28, 0.28, 10);
  goldCol.pushCylinder(cx, apexY + 0.50, cz, 0.22, 0.03, 0.65, 10);
}

/** 4.3 峰肩纤细钢格栅观景铁塔/桅杆（对照 22 图左侧峰肩） */
function buildShoulderObservationMast({ cx, cz, baseY, stoneWarmCol, towerSilverCol, metalDarkCol }) {
  // 深扎峰肩岩体的混凝土基础墩
  stoneWarmCol.pushBox(cx, baseY - 1.4, cz, 3.4, 3.2, 3.4, 0.3);

  const tiers = 6;
  const totalH = 16.8;
  const botHalf = 1.25;
  const topHalf = 0.28;

  const cornersAt = (t) => {
    const h = botHalf + (topHalf - botHalf) * t;
    const y = baseY + totalH * t;
    return [
      [cx - h, y, cz - h],
      [cx + h, y, cz - h],
      [cx + h, y, cz + h],
      [cx - h, y, cz + h],
    ];
  };

  for (let s = 0; s < tiers; s++) {
    const c0 = cornersAt(s / tiers);
    const c1 = cornersAt((s + 1) / tiers);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      towerSilverCol.pushTube(c0[i], c1[i], 0.075 - s * 0.006, 6);
      towerSilverCol.pushStrut(c1[i], c1[j], 0.06, 0.06);
      // 精致钢格栅交叉斜撑
      metalDarkCol.pushStrut(c0[i], c1[j], 0.042, 0.042);
      metalDarkCol.pushStrut(c0[j], c1[i], 0.042, 0.042);
    }
  }

  // 中上部圆形观景/微波环廊 + 纤细避雷顶针
  const ringY = baseY + totalH * 0.78;
  metalDarkCol.pushCylinder(cx, ringY, cz, 0.92, 0.92, 0.14, 12);
  towerSilverCol.pushCylinder(cx, baseY + totalH, cz, 0.28, 0.12, 1.4, 8);
  metalDarkCol.pushCylinder(cx, baseY + totalH + 1.4, cz, 0.055, 0.015, 5.2, 6);
}

/** 4.4 自东坡盘旋登峰的青石阶梯与休息平台 */
function buildEastSlopeSummitStairs({ datums, stoneWarmCol, stoneLightCol, metalDarkCol }) {
  // 东坡折返盘山登顶路径节点（贴合新建喀斯特山体东/东南坡面）
  const nodes = [
    { x: -764.0, z: 1460.0, y: Math.max(datums.sampleGround(-764.0, 1460.0), 17.5) },
    { x: -774.5, z: 1471.5, y: 31.0 },
    { x: -779.0, z: 1488.5, y: 46.5 },
    { x: -788.0, z: 1495.0, y: 60.5 },
    { x: -790.5, z: 1485.0, y: 73.5 },
    { x: -794.2, z: 1481.5, y: LIYUFENG_SUMMIT_Y },
  ];

  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const baseDepth = Math.min(a.y, b.y) - 4.2;

    buildStairFlight(stoneWarmCol, {
      start: [a.x, a.z],
      end: [b.x, b.z],
      y0: a.y,
      y1: b.y,
      width: 2.35,
      riserHeight: 0.24,
      solidBase: false,
      slabThickness: 1.65,
      baseY: baseDepth,
      cheekWidth: 0.22,
      cheekHeight: 0.34,
    });

    // 阶梯两侧稳固护山栏杆
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    for (const side of [-1, 1]) {
      const off = side * 1.24;
      buildRailingRun(
        metalDarkCol,
        [
          [a.x + rx * off, a.y + 0.15, a.z + rz * off],
          [b.x + rx * off, b.y + 0.15, b.z + rz * off],
        ],
        0,
        { height: 0.96, bars: 2, postSpacing: 2.4, railRadius: 0.032, topRailRadius: 0.045, postRadius: 0.04 }
      );
    }

    // 折返节点处筑起深嵌山体的实心青石休息小平台
    if (i > 0) {
      stoneLightCol.pushCylinder(a.x, a.y - 3.6, a.z, 2.25, 2.05, 3.65, 8);
    }
  }
  return nodes;
}

/** 构造鱼峰红黄蓝观光索道招牌高 DPI Canvas 2D 贴图（零 Emoji） */
function createYufengCablewaySignTexture(title, subtitle, accentHex = '#f2c864') {
  const surf = createScaledCanvas2D(960, 240);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;

  const grad = ctx.createLinearGradient(0, 0, 960, 240);
  grad.addColorStop(0, '#5a1e1a');
  grad.addColorStop(0.5, '#782921');
  grad.addColorStop(1, '#521b17');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 240);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 960, 14);
  ctx.fillRect(0, 226, 960, 14);
  ctx.strokeStyle = 'rgba(248, 226, 174, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 26, 924, 188);

  // 标志性红/黄/蓝三色小缆车纹章
  const dotColors = ['#d94a3d', '#ecc04a', '#3b82c4'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = dotColors[i];
    ctx.fillRect(46 + i * 22, 108, 16, 24);
    ctx.fillRect(850 + i * 22, 108, 16, 24);
  }

  ctx.fillStyle = '#fff6e4';
  ctx.font = 'bold 52px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 480, 96);

  ctx.fillStyle = accentHex;
  ctx.font = '600 28px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, 480, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/** 构造单节经典红/黄/蓝透空玻璃观光车厢局部几何（原点在钢缆抱索点，+Z 为前进方向） */
function buildYufengAnimatedCabinGeometries() {
  const shellCol = createCollector();
  const darkCol = createCollector();
  const woodCol = createCollector();
  const glassCol = createCollector();
  const glowCol = createCollector();

  // 1) 抱索器与鹅颈形弯折钢吊臂（y = 0 -> 车顶 y = -1.92m）
  darkCol.pushBox(0, 0.0, 0, 0.24, 0.22, 0.56, 0);
  darkCol.pushPolylineTube(
    [
      [0, -0.06, 0],
      [0.24, -0.62, 0],
      [0.22, -1.36, 0],
      [0, -1.92, 0],
    ],
    0.055,
    6
  );

  // 2) 车厢主尺寸（宽 1.56m 沿 X，长 1.88m 沿 Z，高 2.08m，顶 y = -1.92m，底 y = -4.00m）
  const roofY = -1.92;
  const cabH = 2.08;
  const floorY = roofY - cabH; // -4.00m
  const cabW = 1.56;
  const cabL = 1.88;
  const halfW = cabW * 0.5;
  const halfL = cabL * 0.5;

  // 彩色弧形车顶帽盖 + 顶部吊座 + 内部宽幅暖金天顶灯板 & 暗槽灯带 + 车顶暖光示廓灯
  darkCol.pushBox(0, roofY + 0.04, 0, 0.42, 0.12, 0.42, 0);
  shellCol.pushBox(0, roofY - 0.12, 0, cabW, 0.24, cabL, 0);
  shellCol.pushBox(0, roofY - 0.01, 0, cabW - 0.24, 0.10, cabL - 0.26, 0);
  glowCol.pushBox(0, roofY - 0.275, 0, 0.36, 0.05, cabL - 0.46, 0);
  glowCol.pushBox(halfW - 0.18, roofY - 0.27, 0, 0.045, 0.04, cabL - 0.44, 0);
  glowCol.pushBox(-(halfW - 0.18), roofY - 0.27, 0, 0.045, 0.04, cabL - 0.44, 0);
  glowCol.pushBox(0, roofY - 0.27, halfL - 0.18, cabW - 0.44, 0.04, 0.045, 0);
  glowCol.pushBox(0, roofY - 0.27, -(halfL - 0.18), cabW - 0.44, 0.04, 0.045, 0);
  // 车顶前后暖金示廓灯 + 两侧檐口暖光饰带 + 顶冠双暖灯豆
  glowCol.pushBox(0, roofY + 0.075, 0.34, 0.24, 0.06, 0.14, 0);
  glowCol.pushBox(0, roofY + 0.075, -0.34, 0.24, 0.06, 0.14, 0);

  // 下半部中空彩色车厢围裙（厚 0.08m，内部完全透空可见双排木凳！）+ 实心底盘与木地板
  const skirtH = 0.86;
  const skirtTopY = floorY + skirtH;
  const wallT = 0.08;
  const skirtMidY = floorY + 0.09 + (skirtH - 0.09) * 0.5;
  const skirtWallH = skirtH - 0.09;
  darkCol.pushBox(0, floorY + 0.04, 0, cabW - 0.18, 0.09, cabL - 0.20, 0);
  woodCol.pushBox(0, floorY + 0.10, 0, cabW - 0.16, 0.05, cabL - 0.18, 0);

  shellCol.pushBox(halfW - wallT * 0.5, skirtMidY, 0, wallT, skirtWallH, cabL - 0.04, 0);
  shellCol.pushBox(-(halfW - wallT * 0.5), skirtMidY, 0, wallT, skirtWallH, cabL - 0.04, 0);
  shellCol.pushBox(0, skirtMidY, halfL - wallT * 0.5, cabW - 0.04, skirtWallH, wallT, 0);
  shellCol.pushBox(0, skirtMidY, -(halfL - wallT * 0.5), cabW - 0.04, skirtWallH, wallT, 0);

  // 四周细深灰窗框立柱与独立薄透明玻璃窗（绝非实心黑盒！）
  const winBotY = skirtTopY;
  const winTopY = roofY - 0.24;
  const winH = winTopY - winBotY;
  const winMidY = (winBotY + winTopY) * 0.5;
  for (const [ox, oz] of [
    [-halfW + 0.045, -halfL + 0.045],
    [halfW - 0.045, -halfL + 0.045],
    [halfW - 0.045, halfL - 0.045],
    [-halfW + 0.045, halfL - 0.045],
    [-halfW + 0.045, 0],
    [halfW - 0.045, 0],
  ]) {
    darkCol.pushBox(ox, winMidY, oz, 0.072, winH + 0.04, 0.072, 0);
  }
  fitGondola({
    dark: darkCol,
    fascia: shellCol,
    trim: woodCol,
    glass: glassCol,
    glow: glowCol,
    w: halfW,
    l: halfL,
    top: roofY,
    base: floorY,
    sill: winBotY,
    ceiling: winTopY,
    panoramic: false,
  });

  // 内部可见木座椅 + 两侧靠窗竖向安全扶手（中央视野与腿部空间 100% 净空！）
  for (const sz of [-1, 1]) {
    woodCol.pushBox(0, floorY + 0.46, sz * (halfL - 0.28), cabW - 0.24, 0.06, 0.36, 0);
  }
  darkCol.pushCylinder(halfW - 0.16, floorY + 0.12, 0, 0.022, 0.022, cabH - 0.36, 6, {
    capBottom: false,
    capTop: false,
  });
  darkCol.pushCylinder(-(halfW - 0.16), floorY + 0.12, 0, 0.022, 0.022, cabH - 0.36, 6, {
    capBottom: false,
    capTop: false,
  });

  // 车厢外腰线与底缘暖金灯笼轮廓条 + 座椅下方暖光脚窝条
  glowCol.pushBox(0, floorY + 0.36, halfL - 0.44, cabW - 0.38, 0.035, 0.04, 0);
  glowCol.pushBox(0, floorY + 0.36, -(halfL - 0.44), cabW - 0.38, 0.035, 0.04, 0);

  return {
    shell: shellCol.toGeometry(),
    dark: darkCol.toGeometry(),
    wood: woodCol.toGeometry(),
    glass: glassCol.toGeometry(),
    glow: glowCol.toGeometry(),
  };
}

/** 4.5 鱼峰—马鞍山空中红黄蓝观光索道（T1..T5 完整五塔贯通 + 18 节实时动态红黄蓝暖光透空玻璃车厢 + 双端可步行换乘站） */
function buildYufengMaanshanCableway(p) {
  const {
    group,
    datums,
    materialLib,
    sampleExactPeakSurface,
    stoneWarmCol,
    towerSilverCol,
    metalDarkCol,
    goldCol,
    cableWireCol,
    cableDeckCol,
    cableDeckWoodCol,
    cableRailCol,
    cableRailGlassCol,
    cableSolidCol,
    cableCanopyCol,
    cableCanopyRedCol,
    cableGlowCol,
  } = p;

  const cableOffset = 2.45; // 往返双股钢缆各距索道中心线 ±2.45m（总间距 4.9m）
  const CABIN_COUNT = 18; // 18 节红/黄/蓝三色观光车厢（各 6 节均匀分布，每 4.0s 一班进站，0 新增 Draw Call！）
  const TURN_FRAC = 0.055; // 每端站 180° 水平迂回弧占比 5.5%（~3.96s 缓行过弯）
  const LINE_FRAC = (1 - TURN_FRAC * 2) * 0.5; // 单程跨园爬升段占比 44.5%
  const CIRCUIT_PERIOD_SEC = 72; // 全闭环运行周期 72s（每 4.0s 到站一厢）
  const RIDE_DURATION_SEC = Number((CIRCUIT_PERIOD_SEC * LINE_FRAC).toFixed(1)); // 单程观景时长 32.0s
  const BOARD_WIN_PRE = 0.018; // 站内迂回末段可登厢提前量
  const BOARD_WIN_POST = 0.012; // 离站缓行区可登厢延后量（总窗宽 0.030 < 1/18=0.0556，约 2.16s 可登 / 1.84s 候车）
  const CABIN_SEAT_LOCAL = Object.freeze({ x: 0, y: -3.72, z: -0.58 }); // 红黄蓝车厢后排木凳就座局部原点（脚踏木地板、头留 0.45m 净空）
  const CABIN_EYE_LOCAL = Object.freeze({ x: 0, y: -2.72, z: -0.32 }); // 车厢内 360° 全景第一人称眼位
  const CABIN_CENTER_LOCAL = Object.freeze({ x: 0, y: -2.96, z: 0 }); // 车厢几何中心（供外部环绕跟拍对焦）
  const CABIN_EYE_DROP = 2.72; // 钢缆至红黄蓝车厢观景眼高垂距

  // 计算 5 座塔/站实测基座标高、索轮横梁标高与横向法向量
  const towerInfos = CABLEWAY_TOWERS.map((t, idx) => {
    const prev = CABLEWAY_TOWERS[Math.max(0, idx - 1)];
    const next = CABLEWAY_TOWERS[Math.min(CABLEWAY_TOWERS.length - 1, idx + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    const dirX = tx / tl;
    const dirZ = tz / tl;
    // 垂直索道前进方向的水平横向单位向量（side=+1 为南侧上山轨，side=-1 为北侧下山轨）
    const perpX = -dirZ;
    const perpZ = dirX;
    const yaw = Math.atan2(-dirZ, dirX);

    let groundY;
    if (idx === 0 && typeof sampleExactPeakSurface === 'function') {
      const cHit = sampleExactPeakSurface(t.x, t.z).y;
      const lHit = sampleExactPeakSurface(t.x - perpX * 2.1, t.z - perpZ * 2.1).y;
      const rHit = sampleExactPeakSurface(t.x + perpX * 2.1, t.z + perpZ * 2.1).y;
      const bHit = sampleExactPeakSurface(t.x - dirX * 1.4, t.z - dirZ * 1.4).y;
      groundY = Math.max(cHit, lHit, rHit, bHit) + 0.35;
    } else {
      groundY = datums.sampleGround(t.x, t.z);
    }

    const deckY = Number.isFinite(t.deckY) ? t.deckY : groundY + 0.25;
    const sheaveY =
      idx === 0
        ? groundY + 17.5
        : t.isStation === 'maanshan'
          ? t.sheaveYOverride
          : t.sheaveYOverride !== null
            ? Math.max(t.sheaveYOverride, groundY + 14.0)
            : groundY + t.heightAboveBase;

    return { ...t, idx, groundY, deckY, sheaveY, dirX, dirZ, perpX, perpZ, yaw };
  });

  // 1) 构建 T1..T4 精雕灰白/银灰双柱门式钢结构索道支架塔（1:1 保留 22 图极具辨识度的银灰门塔！）
  for (let tIdx = 0; tIdx < towerInfos.length - 1; tIdx++) {
    const T = towerInfos[tIdx];
    const legHalfSpreadBot = 2.05;
    const legHalfSpreadTop = 1.65;
    const legBaseY = T.groundY;
    const topY = T.sheaveY - 0.55;
    const hTower = topY - legBaseY;

    // T1 立鱼峰东脊索道登车平台（可步行、深扎山岩 -7.5m、衔接东坡青石步梯与醒目红金招牌！）
    if (T.idx === 0) {
      const t1DeckY = T.deckY;
      const F1 = makeLocalFrame(T.x, T.z, T.yaw);
      // 实心深埋石材承台（obstacle=true）
      F1.box(cableSolidCol, 0.2, (legBaseY - 7.8 + t1DeckY - 0.16) * 0.5, 0, 7.6, t1DeckY - 0.16 - (legBaseY - 7.8), 6.2);
      // 平坦可走青石候车甲板（walkable=true, obstacle=false）
      F1.box(cableDeckCol, 0.2, t1DeckY - 0.08, 0, 7.4, 0.16, 6.0);
      // 西、南、北三侧防护栏杆（东侧朝向东坡石阶留出宽敞通道，isThinBarrier=true）
      const t1RailPts = [
        F1.pt(3.7, t1DeckY, -2.85),
        F1.pt(-3.35, t1DeckY, -2.85),
        F1.pt(-3.35, t1DeckY, 2.85),
        F1.pt(3.7, t1DeckY, 2.85),
      ];
      buildRailingRun(cableRailCol, t1RailPts, 0, {
        height: 1.05,
        bars: 2,
        postSpacing: 1.8,
        railRadius: 0.032,
        topRailRadius: 0.044,
        postRadius: 0.04,
      });
      // 东侧引道短踏步接坡面
      const [e0x, e0z] = F1.xz(3.8, 0);
      const [e1x, e1z] = F1.xz(6.4, 0);
      const eGround =
        typeof sampleExactPeakSurface === 'function'
          ? sampleExactPeakSurface(e1x, e1z).y
          : datums.sampleGround(e1x, e1z);
      buildStairFlight(cableDeckCol, {
        start: [e1x, e1z],
        end: [e0x, e0z],
        y0: Math.min(t1DeckY - 0.4, Math.max(eGround, t1DeckY - 3.6)),
        y1: t1DeckY,
        width: 2.8,
        riserHeight: 0.22,
        solidBase: true,
        baseY: Math.min(eGround, t1DeckY) - 4.0,
      });
      // T1 站房双面红金中式招牌
      const t1SignTex = createYufengCablewaySignTexture(
        '鱼峰山空中索道站 · 直达马鞍山顶',
        '红黄蓝观光索道  ·  飞跃小龙潭  ·  靠近按 F 乘车',
        '#f2c864'
      );
      if (t1SignTex) {
        const signMat =
          typeof materialLib?.createAnimeToonMaterial === 'function'
            ? materialLib.createAnimeToonMaterial(0xffffff, {
                map: t1SignTex,
                emissive: 0xfff0d4,
                emissiveMap: t1SignTex,
                emissiveIntensity: 0.4,
                nightEmissiveIntensity: 1.35,
                clayColor: 0xe6e0d4,
              })
            : materialLib.get('ybPlaqueBlue');
        const [sx, sz] = F1.xz(3.4, 0);
        const signGrp = new THREE.Group();
        signGrp.name = 'YufengCableway_T1Signboard';
        signGrp.position.set(sx, t1DeckY + 3.45, sz);
        signGrp.rotation.y = T.yaw + Math.PI * 0.5;
        const backing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.15, 0.18), materialLib.get('fqMetalDark'));
        backing.userData.obstacle = false;
        backing.userData.walkable = false;
        signGrp.add(backing);
        const fFace = new THREE.Mesh(new THREE.PlaneGeometry(4.25, 1.02), signMat);
        fFace.position.z = 0.105;
        fFace.userData.skipAnimeOutline = true;
        fFace.userData.obstacle = false;
        signGrp.add(fFace);
        const bFace = new THREE.Mesh(new THREE.PlaneGeometry(4.25, 1.02), signMat);
        bFace.position.z = -0.105;
        bFace.rotation.y = Math.PI;
        bFace.userData.skipAnimeOutline = true;
        bFace.userData.obstacle = false;
        signGrp.add(bFace);
        group.add(signGrp);
        // 门框支撑细立柱（obstacle=true）
        for (const dz of [-2.05, 2.05]) {
          const [px, pz] = F1.xz(3.4, dz);
          cableSolidCol.pushCylinder(px, t1DeckY, pz, 0.08, 0.08, 3.45, 8);
        }
      }
    }

    // 两侧混凝土锚固基座与微倾银灰双门柱
    for (const side of [-1, 1]) {
      const bx = T.x + T.perpX * (side * legHalfSpreadBot);
      const bz = T.z + T.perpZ * (side * legHalfSpreadBot);
      const tx = T.x + T.perpX * (side * legHalfSpreadTop);
      const tz = T.z + T.perpZ * (side * legHalfSpreadTop);
      const legGround = datums.sampleGround(bx, bz);
      const footBotY = Math.min(legBaseY, legGround) - (T.idx === 0 ? 6.5 : 2.8);

      stoneWarmCol.pushBox(bx, (footBotY + legBaseY + 0.65) * 0.5, bz, 1.45, legBaseY + 0.65 - footBotY, 1.45, T.yaw);
      towerSilverCol.pushTube([bx, legBaseY + 0.45, bz], [tx, topY, tz], 0.34, 8, { r1: 0.24 });
      const strutHighY = legBaseY + hTower * 0.82;
      metalDarkCol.pushTube(
        [bx - T.dirX * 0.55, legBaseY + 0.35, bz - T.dirZ * 0.55],
        [bx + (tx - bx) * 0.82, strutHighY, bz + (tz - bz) * 0.82],
        0.09,
        6
      );
      metalDarkCol.pushTube(
        [bx + T.dirX * 0.55, legBaseY + 0.35, bz + T.dirZ * 0.55],
        [bx + (tx - bx) * 0.82, strutHighY, bz + (tz - bz) * 0.82],
        0.09,
        6
      );
    }

    // 门架内部 4 层水平连梁 + 交叉 X 形钢撑
    const braceTiers = 4;
    for (let k = 0; k < braceTiers; k++) {
      const f0 = 0.14 + (k / braceTiers) * 0.78;
      const f1 = 0.14 + ((k + 1) / braceTiers) * 0.78;
      const s0 = legHalfSpreadBot + (legHalfSpreadTop - legHalfSpreadBot) * f0;
      const s1 = legHalfSpreadBot + (legHalfSpreadTop - legHalfSpreadBot) * f1;
      const y0 = legBaseY + hTower * f0;
      const y1 = legBaseY + hTower * f1;

      const l0 = [T.x - T.perpX * s0, y0, T.z - T.perpZ * s0];
      const r0 = [T.x + T.perpX * s0, y0, T.z + T.perpZ * s0];
      const l1 = [T.x - T.perpX * s1, y1, T.z - T.perpZ * s1];
      const r1 = [T.x + T.perpX * s1, y1, T.z + T.perpZ * s1];

      towerSilverCol.pushStrut(l1, r1, 0.22, 0.22);
      metalDarkCol.pushStrut(l0, r1, 0.11, 0.11);
      metalDarkCol.pushStrut(r0, l1, 0.11, 0.11);
    }

    // 顶部宽阔 T 形银灰钢横担（总宽 7.4m）+ 检修护栏 + 多轮索轮组
    const crossHalfW = 3.7;
    const beamP0 = [T.x - T.perpX * crossHalfW, topY, T.z - T.perpZ * crossHalfW];
    const beamP1 = [T.x + T.perpX * crossHalfW, topY, T.z + T.perpZ * crossHalfW];
    towerSilverCol.pushStrut(beamP0, beamP1, 0.44, 0.56);
    buildRailingRun(
      cableCanopyCol,
      [
        [beamP0[0], topY + 0.28, beamP0[2]],
        [beamP1[0], topY + 0.28, beamP1[2]],
      ],
      0,
      { height: 0.92, bars: 2, postSpacing: 1.85, railRadius: 0.03, topRailRadius: 0.04, postRadius: 0.035 }
    );

    for (const side of [-1, 1]) {
      const kneeFrom = [
        T.x + T.perpX * (side * (legHalfSpreadTop + 0.08)),
        topY - 2.4,
        T.z + T.perpZ * (side * (legHalfSpreadTop + 0.08)),
      ];
      const kneeTo = [
        T.x + T.perpX * (side * (crossHalfW - 0.35)),
        topY - 0.12,
        T.z + T.perpZ * (side * (crossHalfW - 0.35)),
      ];
      towerSilverCol.pushStrut(kneeFrom, kneeTo, 0.18, 0.18);

      const sx = T.x + T.perpX * (side * cableOffset);
      const sz = T.z + T.perpZ * (side * cableOffset);
      cableCanopyCol.pushStrut(
        [sx - T.dirX * 1.35, T.sheaveY - 0.18, sz - T.dirZ * 1.35],
        [sx + T.dirX * 1.35, T.sheaveY - 0.18, sz + T.dirZ * 1.35],
        0.22,
        0.26
      );
      cableCanopyCol.pushStrut([sx, topY, sz], [sx, T.sheaveY - 0.12, sz], 0.26, 0.26);
      for (const du of [-0.96, -0.32, 0.32, 0.96]) {
        const rx = sx + T.dirX * du;
        const rz = sz + T.dirZ * du;
        cableWireCol.pushBox(rx, T.sheaveY - 0.06, rz, 0.36, 0.36, 0.14, T.yaw);
        goldCol.pushBox(rx, T.sheaveY - 0.06, rz, 0.14, 0.14, 0.22, T.yaw);
      }
    }
  }

  // 2) 构建第 5 站 T5「马鞍山云端西换乘站」(-324, 1432, deckY = 178.6m, sheaveY = 185.0m)
  //    北缘无缝衔接跨江缆车上站 (z = 1428.0)，东缘无缝汇入马鞍山 178.6m 云端广场！
  {
    const T5 = towerInfos[towerInfos.length - 1];
    const deckY = T5.deckY; // 178.6m
    const sheaveY = T5.sheaveY; // 185.0m
    const minX = -327.6;
    const maxX = -315.4;
    const minZ = 1428.2;
    const maxZ = 1436.8;
    const midX = (minX + maxX) * 0.5; // -321.5
    const midZ = (minZ + maxZ) * 0.5; // 1432.5
    const spanX = maxX - minX; // 12.2m
    const spanZ = maxZ - minZ; // 8.6m

    // 深插马鞍山西脊的实心重力石基础（178.6m -> 156.5m，零悬空！）
    const rockFootY = Math.min(T5.groundY - 3.5, 156.5);
    cableSolidCol.pushBox(midX - 0.3, (rockFootY + deckY - 0.4) * 0.5, midZ, spanX - 0.8, deckY - 0.4 - rockFootY, spanZ - 0.8, 0);
    cableSolidCol.pushBox(midX, deckY - 0.95, midZ, spanX + 0.3, 1.5, spanZ + 0.3, 0);

    // 可走石材与暖木换乘大甲板 + 北缘 0.2m 缝隙平顺接驳板（walkable=true, obstacle=false）
    cableDeckCol.pushBox(midX, deckY - 0.10, midZ, spanX, 0.20, spanZ, 0);
    cableDeckCol.pushBox(-318.8, deckY - 0.08, 1428.1, 7.2, 0.155, 0.44, 0);
    cableDeckWoodCol.pushBox(midX + 0.5, deckY + 0.008, midZ, spanX - 1.8, 0.02, spanZ - 1.2, 0);

    // 4 根外角深钢承重柱（距 T5 迂回轮包络 >= 0.85m，不挡车厢且不挡北/东通行！）
    const roofY = sheaveY + 1.35; // 186.35m
    for (const [cx, cz] of [
      [minX + 0.45, minZ + 0.45],
      [minX + 0.45, maxZ - 0.45],
      [maxX - 0.45, maxZ - 0.45],
      [maxX - 0.45, minZ + 0.45],
    ]) {
      cableSolidCol.pushCylinder(cx, deckY, cz, 0.30, 0.26, 0.42, 8);
      cableSolidCol.pushCylinder(cx, deckY + 0.42, cz, 0.20, 0.18, roofY - 0.35 - (deckY + 0.42), 10);
    }

    // 中式朱红檐饰 + 银灰钢构轻翼站棚（obstacle=false）
    cableCanopyCol.pushBox(midX, roofY, midZ, spanX + 0.4, 0.24, spanZ + 0.4, 0);
    cableCanopyRedCol.pushBox(midX, roofY - 0.18, midZ, spanX - 0.2, 0.14, spanZ - 0.2, 0);
    cableCanopyRedCol.pushBox(midX, roofY + 0.14, maxZ + 0.14, spanX + 0.5, 0.12, 0.14, 0);
    cableCanopyRedCol.pushBox(minX - 0.14, roofY + 0.14, midZ, 0.14, 0.12, spanZ + 0.5, 0);

    // 西缘与南缘临崖玻璃安全护栏（北侧通跨江站、东侧通山顶广场 100% 敞开！）
    const t5RailPts = [
      [minX + 0.18, deckY, minZ + 0.20],
      [minX + 0.18, deckY, maxZ - 0.18],
      [maxX - 0.20, deckY, maxZ - 0.18],
    ];
    buildRailingRun(cableRailCol, t5RailPts, 0, {
      height: 1.15,
      bars: 2,
      postSpacing: 1.85,
      railRadius: 0.032,
      topRailRadius: 0.045,
      postRadius: 0.042,
    });
    cableRailGlassCol.pushBox(minX + 0.18, deckY + 0.56, midZ, 0.05, 0.96, spanZ - 0.4, 0);
    cableRailGlassCol.pushBox(midX, deckY + 0.56, maxZ - 0.18, spanX - 0.4, 0.96, 0.05, 0);

    // 水平驱动迂回轮（圆心精准对齐 T5(-324, 1432), y = 185.0m，与双股钢缆 0.00m 相切！）
    cableCanopyCol.pushStrut(
      [T5.x - T5.perpX * 3.6, sheaveY - 0.48, T5.z - T5.perpZ * 3.6],
      [T5.x + T5.perpX * 3.6, sheaveY - 0.48, T5.z + T5.perpZ * 3.6],
      0.38,
      0.44
    );
    cableCanopyCol.pushCylinder(T5.x, sheaveY - 0.22, T5.z, cableOffset + 0.18, cableOffset + 0.18, 0.30, 20);
    goldCol.pushCylinder(T5.x, sheaveY - 0.44, T5.z, 0.52, 0.52, 0.72, 12);

    // 夜间暖金檐边与甲板临崖光带
    cableGlowCol.pushStrut([minX, deckY + 0.04, maxZ], [maxX, deckY + 0.04, maxZ], 0.075, 0.075);
    cableGlowCol.pushStrut([minX, deckY + 0.04, minZ], [minX, deckY + 0.04, maxZ], 0.075, 0.075);
    cableGlowCol.pushStrut([minX - 0.2, roofY + 0.04, maxZ + 0.2], [maxX + 0.2, roofY + 0.04, maxZ + 0.2], 0.07, 0.07);

    // 东缘醒目双面红金中式招牌（面向马鞍山 178.6m 云端换乘广场）
    const t5SignTex = createYufengCablewaySignTexture(
      '马鞍山—鱼峰山空中索道',
      '西换乘站  ·  红黄蓝全景缆车  ·  靠近按 F 乘车',
      '#f2c864'
    );
    if (t5SignTex) {
      const signMat =
        typeof materialLib?.createAnimeToonMaterial === 'function'
          ? materialLib.createAnimeToonMaterial(0xffffff, {
              map: t5SignTex,
              emissive: 0xfff0d4,
              emissiveMap: t5SignTex,
              emissiveIntensity: 0.42,
              nightEmissiveIntensity: 1.40,
              clayColor: 0xe6e0d4,
            })
          : materialLib.get('ybPlaqueBlue');
      const signGrp = new THREE.Group();
      signGrp.name = 'YufengCableway_T5Signboard';
      signGrp.position.set(maxX - 0.55, deckY + 4.35, midZ);
      signGrp.rotation.y = Math.PI * 0.5;
      const backing = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.32, 0.20), materialLib.get('fqMetalDark'));
      backing.userData.obstacle = false;
      backing.userData.walkable = false;
      signGrp.add(backing);
      const fFace = new THREE.Mesh(new THREE.PlaneGeometry(5.04, 1.18), signMat);
      fFace.position.z = 0.115;
      fFace.userData.skipAnimeOutline = true;
      fFace.userData.obstacle = false;
      signGrp.add(fFace);
      const bFace = new THREE.Mesh(new THREE.PlaneGeometry(5.04, 1.18), signMat);
      bFace.position.z = -0.115;
      bFace.rotation.y = Math.PI;
      bFace.userData.skipAnimeOutline = true;
      bFace.userData.obstacle = false;
      signGrp.add(bFace);
      group.add(signGrp);
      cableCanopyCol.pushTube([maxX - 0.55, deckY + 5.0, midZ - 1.9], [maxX - 0.55, roofY - 0.14, midZ - 1.9], 0.048, 6);
      cableCanopyCol.pushTube([maxX - 0.55, deckY + 5.0, midZ + 1.9], [maxX - 0.55, roofY - 0.14, midZ + 1.9], 0.048, 6);
    }
  }

  // 3) 4 跨（T1->T2->T3->T4->T5）双股实心悬链线钢缆 + T1 / T5 闭合半圆迂回弧（纯视觉高空缆线 obstacle=false）
  const spanInfos = [];
  let totalSpanLen = 0;
  for (let s = 0; s < towerInfos.length - 1; s++) {
    const A = towerInfos[s];
    const B = towerInfos[s + 1];
    const len = Math.hypot(B.x - A.x, B.z - A.z);
    // T4->T5 陡坡爬升张力更高（sagRatio = 0.022），其余平缓跨保持 0.029 自然垂度
    const sagRatio = s === towerInfos.length - 2 ? 0.022 : 0.029;
    spanInfos.push({ idx: s, A, B, len, sagRatio, startDist: totalSpanLen, endDist: totalSpanLen + len });
    totalSpanLen += len;
  }

  const sampleSpanPoint = (spanIdx, side, u) => {
    const sp = spanInfos[spanIdx];
    const clU = clamp(u, 0, 1);
    const ax = sp.A.x + sp.A.perpX * (side * cableOffset);
    const az = sp.A.z + sp.A.perpZ * (side * cableOffset);
    const bx = sp.B.x + sp.B.perpX * (side * cableOffset);
    const bz = sp.B.z + sp.B.perpZ * (side * cableOffset);
    const sag = sp.len * sp.sagRatio;
    const x = ax + (bx - ax) * clU;
    const z = az + (bz - az) * clU;
    const y = sp.A.sheaveY + (sp.B.sheaveY - sp.A.sheaveY) * clU - 4 * sag * clU * (1 - clU);
    const dxDu = bx - ax;
    const dzDu = bz - az;
    const dyDu = (sp.B.sheaveY - sp.A.sheaveY) - 4 * sag * (1 - 2 * clU);
    return { x, y, z, dxDu, dyDu, dzDu };
  };

  for (const side of [-1, 1]) {
    for (let s = 0; s < spanInfos.length; s++) {
      const pts = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const p3 = sampleSpanPoint(s, side, i / steps);
        pts.push([p3.x, p3.y, p3.z]);
      }
      cableWireCol.pushPolylineTube(pts, 0.075, 6);
    }
  }

  // T1 端水平张紧迂回大轮与半圆回转钢缆（圆心精确位于 T1 塔心，0.00m 相切！）
  {
    const T1 = towerInfos[0];
    towerSilverCol.pushCylinder(T1.x, T1.sheaveY - 0.32, T1.z, cableOffset + 0.16, cableOffset + 0.16, 0.28, 18);
    goldCol.pushCylinder(T1.x, T1.sheaveY - 0.42, T1.z, 0.45, 0.45, 0.52, 10);
    const t1Arc = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      t1Arc.push([
        T1.x - T1.perpX * (cableOffset * Math.cos(a)) - T1.dirX * (cableOffset * Math.sin(a)),
        T1.sheaveY,
        T1.z - T1.perpZ * (cableOffset * Math.cos(a)) - T1.dirZ * (cableOffset * Math.sin(a)),
      ]);
    }
    cableWireCol.pushPolylineTube(t1Arc, 0.075, 6);
  }
  // T5 端半圆回转钢缆（圆心精确位于 T5 站心，0.00m 相切！）
  {
    const T5 = towerInfos[towerInfos.length - 1];
    const t5Arc = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      t5Arc.push([
        T5.x + T5.perpX * (cableOffset * Math.cos(a)) + T5.dirX * (cableOffset * Math.sin(a)),
        T5.sheaveY,
        T5.z + T5.perpZ * (cableOffset * Math.cos(a)) + T5.dirZ * (cableOffset * Math.sin(a)),
      ]);
    }
    cableWireCol.pushPolylineTube(t5Arc, 0.075, 6);
  }

  /** 按弧长 uRoute ∈ [0, 1]（0 = 鱼峰 T1, 1 = 马鞍山 T5）采样索道钢缆精确坐标与平滑切向 */
  const sampleRouteCable = (uRoute, side) => {
    const u = clamp(Number.isFinite(uRoute) ? uRoute : 0, 0, 1);
    const dist = u * totalSpanLen;
    let sp = spanInfos[spanInfos.length - 1];
    for (let i = 0; i < spanInfos.length; i++) {
      if (dist <= spanInfos[i].endDist || i === spanInfos.length - 1) {
        sp = spanInfos[i];
        break;
      }
    }
    const localU = sp.len > 1e-4 ? clamp((dist - sp.startDist) / sp.len, 0, 1) : 0;
    const raw = sampleSpanPoint(sp.idx, side, localU);

    // 过中间塔 (T2/T3/T4) 时用中心差分切线平滑过渡俯仰角
    const epsU = 0.014;
    const distPrev = clamp((u - epsU) * totalSpanLen, 0, totalSpanLen);
    const distNext = clamp((u + epsU) * totalSpanLen, 0, totalSpanLen);
    const evalDist = (d) => {
      let s0 = spanInfos[spanInfos.length - 1];
      for (let i = 0; i < spanInfos.length; i++) {
        if (d <= spanInfos[i].endDist || i === spanInfos.length - 1) {
          s0 = spanInfos[i];
          break;
        }
      }
      return sampleSpanPoint(s0.idx, side, s0.len > 1e-4 ? clamp((d - s0.startDist) / s0.len, 0, 1) : 0);
    };
    const pPrev = evalDist(distPrev);
    const pNext = evalDist(distNext);

    return {
      x: raw.x,
      y: raw.y,
      z: raw.z,
      tx: pNext.x - pPrev.x,
      ty: pNext.y - pPrev.y,
      tz: pNext.z - pPrev.z,
    };
  };

  // 进出站 C2 平滑缓行速度曲线（首尾 8% 区间平稳衔接驱动轮，中段匀速观景滑行）
  const EASE_W = 0.08;
  const EASE_V0 = 0.24;
  const EASE_IW = 0.5 * (1 + EASE_V0) * EASE_W;
  const EASE_TOTAL = 1 - (1 - EASE_V0) * EASE_W;

  const warpLineU = (tRaw) => {
    const t = clamp(tRaw, 0, 1);
    if (t < EASE_W) {
      const integ = EASE_V0 * t + (1 - EASE_V0) * (0.5 * t - (EASE_W / (2 * Math.PI)) * Math.sin((Math.PI * t) / EASE_W));
      return integ / EASE_TOTAL;
    }
    if (t > 1 - EASE_W) {
      const r = 1 - t;
      const integR = EASE_V0 * r + (1 - EASE_V0) * (0.5 * r - (EASE_W / (2 * Math.PI)) * Math.sin((Math.PI * r) / EASE_W));
      return 1 - integR / EASE_TOTAL;
    }
    return (EASE_IW + (t - EASE_W)) / EASE_TOTAL;
  };

  // 全闭环 18 节红/黄/蓝观光车厢连续采样（含 T1 / T5 两端 180° 平滑迂回）
  const sampleCircuitPose = (phase01) => {
    let f = ((phase01 % 1) + 1) % 1;
    // 1) 上行：鱼峰 T1 -> 马鞍山 T5 (side = +1, f ∈ [0, LINE_FRAC))
    if (f < LINE_FRAC) {
      const u = warpLineU(f / LINE_FRAC);
      const s = sampleRouteCable(u, 1);
      const horiz = Math.hypot(s.tx, s.tz) || 1;
      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: Math.atan2(s.tx, s.tz),
        pitch: clamp(Math.atan2(s.ty, horiz) * 0.42, -0.24, 0.24),
        swayScale: Math.sin(u * Math.PI),
      };
    }
    f -= LINE_FRAC;
    // 2) T5 马鞍山站水平迂回半弧 (+1 -> -1)
    if (f < TURN_FRAC) {
      const a = (f / TURN_FRAC) * Math.PI;
      const T5 = towerInfos[towerInfos.length - 1];
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const x = T5.x + T5.perpX * (cableOffset * cosA) + T5.dirX * (cableOffset * sinA);
      const z = T5.z + T5.perpZ * (cableOffset * cosA) + T5.dirZ * (cableOffset * sinA);
      const tx = -T5.perpX * sinA + T5.dirX * cosA;
      const tz = -T5.perpZ * sinA + T5.dirZ * cosA;
      return { x, y: T5.sheaveY, z, yaw: Math.atan2(tx, tz), pitch: 0, swayScale: 0.0 };
    }
    f -= TURN_FRAC;
    // 3) 下行：马鞍山 T5 -> 鱼峰 T1 (side = -1, f ∈ [0.5, 0.5 + LINE_FRAC))
    if (f < LINE_FRAC) {
      const u = 1 - warpLineU(f / LINE_FRAC);
      const s = sampleRouteCable(u, -1);
      const horiz = Math.hypot(s.tx, s.tz) || 1;
      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: Math.atan2(-s.tx, -s.tz),
        pitch: clamp(Math.atan2(-s.ty, horiz) * 0.42, -0.24, 0.24),
        swayScale: Math.sin(u * Math.PI),
      };
    }
    f -= LINE_FRAC;
    // 4) T1 鱼峰站水平迂回半弧 (-1 -> +1)
    const a = (f / TURN_FRAC) * Math.PI;
    const T1 = towerInfos[0];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const x = T1.x - T1.perpX * (cableOffset * cosA) - T1.dirX * (cableOffset * sinA);
    const z = T1.z - T1.perpZ * (cableOffset * cosA) - T1.dirZ * (cableOffset * sinA);
    const tx = T1.perpX * sinA - T1.dirX * cosA;
    const tz = T1.perpZ * sinA - T1.dirZ * cosA;
    return { x, y: T1.sheaveY, z, yaw: Math.atan2(tx, tz), pitch: 0, swayScale: 0.0 };
  };

  // 4) 18 节实时动态红/黄/蓝暖光透空玻璃观光车厢（复用既有 7 组 InstancedMesh，0 新增 Draw Call，零障碍鬼影！）
  const cabinGeos = buildYufengAnimatedCabinGeometries();
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'YufengCableway_AnimatedCabins';
  cabinGroup.userData.noMerge = true;
  cabinGroup.userData.obstacle = false;
  cabinGroup.userData.walkable = false;

  const cabinRedMat =
    typeof materialLib?.createAnimeToonMaterial === 'function'
      ? materialLib.createAnimeToonMaterial(0xc84336, { clayColor: 0xd8cfc6 })
      : materialLib.get('ybLanternRed');
  const cabinYellowMat =
    typeof materialLib?.createAnimeToonMaterial === 'function'
      ? materialLib.createAnimeToonMaterial(0xe4b446, { clayColor: 0xe6e0d2 })
      : materialLib.get('ybGold');
  const cabinBlueMat =
    typeof materialLib?.createAnimeToonMaterial === 'function'
      ? materialLib.createAnimeToonMaterial(0x3a7eb5, { clayColor: 0xd0d8e0 })
      : materialLib.get('fqCanopyBlue');
  const cabinGlassMat =
    typeof materialLib?.createAnimeGlassMaterial === 'function'
      ? materialLib.createAnimeGlassMaterial({ color: 0xdff6ff, opacity: 0.24, clayOpacity: 0.26 })
      : materialLib.get('fqTowerGlass');
  const cabinGlowMat =
    typeof materialLib?.createAnimeToonMaterial === 'function'
      ? materialLib.createAnimeToonMaterial(0xfff1c4, {
          emissive: 0xffc65c,
          emissiveIntensity: 0.16,
          nightEmissiveIntensity: 2.2,
          clayColor: 0xe8e3da,
          rimStrength: 0.05,
        })
      : materialLib.get('ybGold');

  const makeCabinInst = (geo, mat, count, name, extra = {}) => {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = name;
    inst.castShadow = extra.castShadow ?? false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    if (extra.renderOrder !== undefined) inst.renderOrder = extra.renderOrder;
    if (extra.skipOutline) inst.userData.skipAnimeOutline = true;
    inst.userData.noMerge = true;
    inst.userData.obstacle = false;
    inst.userData.walkable = false;
    cabinGroup.add(inst);
    return inst;
  };

  const perColorCount = Math.ceil(CABIN_COUNT / 3);
  const colorInsts = [
    makeCabinInst(cabinGeos.shell, cabinRedMat, perColorCount, 'YufengCableway_CabinsRed', { castShadow: true }),
    makeCabinInst(cabinGeos.shell, cabinYellowMat, perColorCount, 'YufengCableway_CabinsYellow', { castShadow: true }),
    makeCabinInst(cabinGeos.shell, cabinBlueMat, perColorCount, 'YufengCableway_CabinsBlue', { castShadow: true }),
  ];
  const sharedInsts = [
    makeCabinInst(cabinGeos.dark, materialLib.get('fqMetalDark'), CABIN_COUNT, 'YufengCableway_CabinsFrames'),
    makeCabinInst(cabinGeos.wood, materialLib.get('ybTimberDark'), CABIN_COUNT, 'YufengCableway_CabinsSeats'),
    makeCabinInst(cabinGeos.glass, cabinGlassMat, CABIN_COUNT, 'YufengCableway_CabinsGlass', {
      renderOrder: 4,
      skipOutline: true,
    }),
    makeCabinInst(cabinGeos.glow, cabinGlowMat, CABIN_COUNT, 'YufengCableway_CabinsGlow', { skipOutline: true }),
  ];
  group.add(cabinGroup);

  const _dummy = new THREE.Object3D();
  const _poseDummy = new THREE.Object3D();
  const _seatVec = new THREE.Vector3();
  const _eyeVec = new THREE.Vector3();
  const _centerVec = new THREE.Vector3();
  let animTime = 0;
  let steppedExternally = false;
  let lastTodKey = 'day';

  const getLoopPhase = (tSec = animTime) => (((tSec / CIRCUIT_PERIOD_SEC) % 1) + 1) % 1;

  const evaluateCabinState = (cabinIdx, tSec, dummyObj) => {
    const idx = ((Math.floor(Number(cabinIdx) || 0) % CABIN_COUNT) + CABIN_COUNT) % CABIN_COUNT;
    const p01 = (getLoopPhase(tSec) + idx / CABIN_COUNT) % 1;
    const pose = sampleCircuitPose(p01);
    const swayRoll = Math.sin(tSec * 1.25 + idx * 1.47) * 0.042 * pose.swayScale;
    const swayPitch = Math.cos(tSec * 0.92 + idx * 1.83) * 0.020 * pose.swayScale;

    dummyObj.position.set(pose.x, pose.y, pose.z);
    dummyObj.rotation.order = 'YXZ';
    dummyObj.rotation.set(swayPitch, pose.yaw, swayRoll);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();

    return { idx, phase: p01, pose, swayRoll, swayPitch };
  };

  const syncCabins = (tSec) => {
    const colorSlot = [0, 0, 0];
    for (let i = 0; i < CABIN_COUNT; i++) {
      evaluateCabinState(i, tSec, _dummy);
      const cIdx = i % 3;
      colorInsts[cIdx].setMatrixAt(colorSlot[cIdx]++, _dummy.matrix);
      for (let k = 0; k < sharedInsts.length; k++) {
        sharedInsts[k].setMatrixAt(i, _dummy.matrix);
      }
    }
    for (let c = 0; c < colorInsts.length; c++) colorInsts[c].instanceMatrix.needsUpdate = true;
    for (let k = 0; k < sharedInsts.length; k++) sharedInsts[k].instanceMatrix.needsUpdate = true;
  };
  syncCabins(0);

  const advance = (dt) => {
    const safeDt = Math.min(0.1, Math.max(0.0, Number(dt) || 0.016));
    animTime += safeDt;
    syncCabins(animTime);
    steppedExternally = true;
  };

  const update = (dt) => {
    if (steppedExternally) {
      steppedExternally = false;
      return;
    }
    const safeDt = Math.min(0.1, Math.max(0.0, Number(dt) || 0.016));
    animTime += safeDt;
    syncCabins(animTime);
  };

  const applyCabinLightingForTod = (tod) => {
    if (typeof tod === 'string' && tod) {
      lastTodKey = tod.toLowerCase();
    }
    const isClay = materialLib && materialLib.mode === 'clay';
    if (isClay) {
      if ('emissiveIntensity' in cabinGlowMat) cabinGlowMat.emissiveIntensity = 0.0;
      if (cabinGlassMat && 'emissiveIntensity' in cabinGlassMat) {
        cabinGlassMat.emissive.setHex(0x000000);
        cabinGlassMat.emissiveIntensity = 0.0;
      }
      return;
    }
    const key = lastTodKey;
    const isNight = key === 'night' || key === 'midnight';
    const isSunset = key === 'sunset' || key === 'dusk' || key === 'evening';
    if ('emissiveIntensity' in cabinGlowMat) {
      cabinGlowMat.emissiveIntensity = isNight ? 2.2 : isSunset ? 1.12 : 0.16;
    }
    if (cabinGlassMat && cabinGlassMat.color) {
      cabinGlassMat.color.setHex(isNight ? 0xffe4b8 : isSunset ? 0xfff0d8 : 0xdff6ff);
      cabinGlassMat.opacity = isNight ? 0.28 : 0.24;
    }
    if (cabinGlassMat && 'emissive' in cabinGlassMat && 'emissiveIntensity' in cabinGlassMat) {
      cabinGlassMat.emissive.setHex(isNight ? 0xffb850 : isSunset ? 0xffc46c : 0x000000);
      cabinGlassMat.emissiveIntensity = isNight ? 0.34 : isSunset ? 0.14 : 0.0;
    }
  };

  const setTimeOfDay = (tod) => {
    applyCabinLightingForTod(tod);
  };
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    materialLib.onModeChange(() => applyCabinLightingForTod(lastTodKey));
  }

  /**
   * 查询指定站台的真实车厢进站与登乘状态：
   * - stationKey = 'yufeng'：立鱼峰 T1 站上行至马鞍山（direction = 'to_maanshan'）
   * - stationKey = 'maanshan'：马鞍山 T5 站下行至鱼峰山（direction = 'to_yufeng'）
   */
  const getBoardingStatus = (stationKey = 'maanshan') => {
    const key = String(stationKey || 'maanshan').toLowerCase();
    const isYufeng = key === 'yufeng' || key === 't1' || key === 'lower' || key === 'to_maanshan' || key === 'to_summit';
    const direction = isYufeng ? 'to_maanshan' : 'to_yufeng';
    const winStart = isYufeng ? 1.0 - BOARD_WIN_PRE : 0.5 - BOARD_WIN_PRE;
    const winLen = BOARD_WIN_PRE + BOARD_WIN_POST;
    const basePhase = getLoopPhase(animTime);

    let readyCabin = -1;
    let bestReadyRel = Infinity;
    let minWaitPhase = Infinity;

    for (let i = 0; i < CABIN_COUNT; i++) {
      const p01 = (basePhase + i / CABIN_COUNT) % 1;
      const rel = (((p01 - winStart) % 1) + 1) % 1;
      if (rel <= winLen || rel >= 1 - 1e-4) {
        const effRel = rel >= 1 - 1e-4 ? 0 : rel;
        if (effRel < bestReadyRel) {
          bestReadyRel = effRel;
          readyCabin = i;
        }
      } else {
        const distToStart = 1 - rel;
        if (distToStart < minWaitPhase) {
          minWaitPhase = distToStart;
        }
      }
    }

    if (readyCabin >= 0) {
      return {
        ready: true,
        cabinIndex: readyCabin,
        waitSec: 0,
        direction,
      };
    }

    return {
      ready: false,
      cabinIndex: -1,
      waitSec: Math.max(0.05, Number((Math.max(0, minWaitPhase) * CIRCUIT_PERIOD_SEC).toFixed(2))),
      direction,
    };
  };

  /**
   * 实时读取指定真实红/黄/蓝车厢 `cabinIndex` 当前帧的精确世界位姿、车内座椅与全景眼位（与 InstancedMesh 100% 同步）：
   */
  const getCabinPose = (cabinIndex, direction) => {
    const st = evaluateCabinState(cabinIndex, animTime, _poseDummy);
    const { idx, phase: p01, pose, swayRoll, swayPitch } = st;

    const dirStr = direction !== undefined && direction !== null ? String(direction).toLowerCase() : '';
    const goingToYufeng = dirStr
      ? dirStr === 'to_yufeng' || dirStr === 'to_west' || dirStr === 'reverse' || direction === -1
      : p01 >= 0.5 - TURN_FRAC;

    let progress = 0;
    let arrived = false;
    if (!goingToYufeng) {
      // 上行：鱼峰 T1 (0.0) -> 马鞍山 T5 (LINE_FRAC)
      if (p01 >= 1 - TURN_FRAC - 0.02) {
        progress = 0;
        arrived = false;
      } else if (p01 < LINE_FRAC) {
        const rawProg = p01 / LINE_FRAC;
        progress = clamp(rawProg, 0, 1);
        arrived = rawProg >= 0.985;
      } else {
        progress = 1;
        arrived = true;
      }
    } else {
      // 下行：马鞍山 T5 (0.5) -> 鱼峰 T1 (0.5 + LINE_FRAC)
      if (p01 >= 0.5 - TURN_FRAC - 0.02 && p01 < 0.5) {
        progress = 0;
        arrived = false;
      } else if (p01 >= 0.5 && p01 < 0.5 + LINE_FRAC) {
        const rawProg = (p01 - 0.5) / LINE_FRAC;
        progress = clamp(rawProg, 0, 1);
        arrived = rawProg >= 0.985;
      } else {
        progress = 1;
        arrived = true;
      }
    }

    _seatVec.set(CABIN_SEAT_LOCAL.x, CABIN_SEAT_LOCAL.y, CABIN_SEAT_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _eyeVec.set(CABIN_EYE_LOCAL.x, CABIN_EYE_LOCAL.y, CABIN_EYE_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _centerVec.set(CABIN_CENTER_LOCAL.x, CABIN_CENTER_LOCAL.y, CABIN_CENTER_LOCAL.z).applyMatrix4(_poseDummy.matrix);

    return {
      cabinIndex: idx,
      phase: p01,
      x: pose.x,
      y: pose.y,
      z: pose.z,
      yaw: pose.yaw,
      pitch: pose.pitch,
      swayRoll,
      swayPitch,
      seatX: _seatVec.x,
      seatY: _seatVec.y,
      seatZ: _seatVec.z,
      eyeX: _eyeVec.x,
      eyeY: _eyeVec.y,
      eyeZ: _eyeVec.z,
      cabinCenterX: _centerVec.x,
      cabinCenterY: _centerVec.y,
      cabinCenterZ: _centerVec.z,
      progress,
      arrived,
    };
  };

  /**
   * 兼容辅助采样（按单程归一化进度 u ∈ [0, 1] 采样悬链线与车厢内坐标）：
   * - dir = 'to_yufeng'：马鞍山 T5 -> 鱼峰山 T1（北侧 -1 轨，u: 0 -> 1）
   * - dir = 'to_maanshan' / 'to_summit'：鱼峰山 T1 -> 马鞍山 T5（南侧 +1 轨，u: 0 -> 1）
   */
  const sampleRidePose = (u, dir = 'to_yufeng') => {
    const clampedU = clamp(Number.isFinite(u) ? u : 0, 0, 1);
    const dirStr = String(dir || 'to_yufeng').toLowerCase();
    const goingToYufeng =
      dirStr === 'to_yufeng' || dirStr === 'to_west' || dirStr === 'reverse' || dir === -1;

    const uRoute = goingToYufeng ? 1 - clampedU : clampedU;
    const side = goingToYufeng ? -1 : 1;
    const s = sampleRouteCable(uRoute, side);
    const sign = goingToYufeng ? -1 : 1;

    const tx = s.tx * sign;
    const ty = s.ty * sign;
    const tz = s.tz * sign;
    const horiz = Math.hypot(tx, tz) || 1;
    const yaw = Math.atan2(tx, tz);
    const pitch = clamp(Math.atan2(ty, horiz) * 0.42, -0.24, 0.24);

    _poseDummy.position.set(s.x, s.y, s.z);
    _poseDummy.rotation.order = 'YXZ';
    _poseDummy.rotation.set(0, yaw, 0);
    _poseDummy.scale.set(1, 1, 1);
    _poseDummy.updateMatrix();
    _seatVec.set(CABIN_SEAT_LOCAL.x, CABIN_SEAT_LOCAL.y, CABIN_SEAT_LOCAL.z).applyMatrix4(_poseDummy.matrix);
    _eyeVec.set(CABIN_EYE_LOCAL.x, CABIN_EYE_LOCAL.y, CABIN_EYE_LOCAL.z).applyMatrix4(_poseDummy.matrix);

    return {
      x: s.x,
      y: s.y - CABIN_EYE_DROP,
      z: s.z,
      yaw,
      pitch,
      seatX: _seatVec.x,
      seatY: _seatVec.y,
      seatZ: _seatVec.z,
      eyeX: _eyeVec.x,
      eyeY: _eyeVec.y,
      eyeZ: _eyeVec.z,
      progress: clampedU,
      arrived: clampedU >= 0.985,
    };
  };

  const T1 = towerInfos[0];
  const meta = {
    id: 'yufeng-park',
    name: '马鞍山—鱼峰山空中索道',
    cabinCount: CABIN_COUNT,
    durationSec: RIDE_DURATION_SEC,
    circuitPeriodSec: CIRCUIT_PERIOD_SEC,
    stations: {
      yufeng: {
        x: -770.0,
        y: Number(T1.deckY.toFixed(3)),
        z: 1468.0,
        yaw: 1.48, // 面向东偏北望向小龙潭与马鞍山
        label: '鱼峰山索道站',
      },
      maanshan: {
        x: -322.0,
        y: 178.6,
        z: 1432.0,
        yaw: -1.65, // 面向西偏北俯瞰立鱼峰与小龙潭
        label: '马鞍山鱼峰索道站',
      },
    },
    getBoardingStatus,
    getCabinPose,
    advance,
    getLoopPhase: () => getLoopPhase(animTime),
    sampleRidePose,
  };

  return { meta, update, setTimeOfDay, glowMat: cabinGlowMat };
}

/** 4.6 全山浓密亚热带绿林与粉紫荆点缀（~830 株 InstancedMesh，含攀爬立鱼峰中下坡 y ∈ [16, 61m] 浓荫密林） */
function buildYufengSubtropicalForest(
  group,
  datums,
  materialLib,
  geometryData,
  bldgIndex,
  sampleExactPeakSurface,
  stairNodes = []
) {
  const park249Ring =
    geometryData && geometryData.parks && geometryData.parks[249] && geometryData.parks[249].rings?.[0]
      ? geometryData.parks[249].rings[0]
      : PARK_249_FALLBACK;
  const park247Ring =
    geometryData && geometryData.parks && geometryData.parks[247] && geometryData.parks[247].rings?.[0]
      ? geometryData.parks[247].rings[0]
      : PARK_247_FALLBACK;

  const pondRing = ensureCCW(XIAOLONGTAN_RING);
  const stairPoly = stairNodes.map((n) => [n.x, n.z]);

  const trunkMats = [];
  const darkCanopyMats = [];
  const midCanopyMats = [];
  const lightCanopyMats = [];
  const bauhiniaCanopyMats = [];
  const placed = [];

  const getSurf = (tx, tz) =>
    typeof sampleExactPeakSurface === 'function'
      ? sampleExactPeakSurface(tx, tz)
      : { y: sampleLiyufengSurfaceY(tx, tz, datums.sampleGround), meshName: null, normalY: 1.0, onSculptedRock: false };

  const isTreePositionValid = (tx, tz, minSpacing = 5.0, opts = {}) => {
    const allowClimbingSlope = Boolean(opts.allowClimbingSlope);
    // 1) 严避东侧歌仙广场（X > -695 && Z < 1396）与青瓦古建群（X > -632）
    if (tx > -632) return false;
    if (tx > -695 && tz < 1396) return false;

    // 2) 必须落于 park#249 西半部或 park#247 内
    const in249 = pointInPolygonXZ(tx, tz, park249Ring);
    const in247 = pointInPolygonXZ(tx, tz, park247Ring);
    if (!in249 && !in247) return false;

    // 3) 严避全部 61 条保护道路（含鱼峰路、柳石路、乐群路、road#888/889/890/891 等，0 侵路！）
    if (datums.isInProtectedRoad(tx, tz, allowClimbingSlope ? 1.0 : 1.8)) return false;

    // 4) 严避小龙潭水域及环湖漫步道与双红亭（湖岸垂柳由子组 1 专属精植）
    if (pointInPolygonXZ(tx, tz, pondRing)) return false;
    if (minDistToPolygonEdgesXZ(tx, tz, pondRing) < 7.2) return false;

    // 5) 严避既有建筑（含北岸长厅 b#8685）
    if (isNearAnyBuilding(tx, tz, bldgIndex, 3.0)) return false;

    // 6) 严避立鱼峰顶亭平台、观景铁塔、东坡石阶与索道塔基
    const dPeak = Math.hypot(tx - LIYUFENG_CENTER[0], tz - LIYUFENG_CENTER[1]);
    if (dPeak < (allowClimbingSlope ? 10.5 : 12.5)) return false;
    if (Math.hypot(tx - MAST_POS[0], tz - MAST_POS[1]) < 5.5) return false;
    if (stairPoly.length >= 2 && distToPolyline2D(tx, tz, stairPoly) < 3.4) return false;

    for (const T of CABLEWAY_TOWERS) {
      if (Math.hypot(tx - T.x, tz - T.z) < 5.6) return false;
    }

    // 7) 精准射线检查新建喀斯特岩体：仅允许绿坡/中下坡 y <= 61m 且坡度可生树处栽植，绝不遮挡顶部 60..84m 浅灰白绝壁！
    const surf = getSurf(tx, tz);
    if (surf.onSculptedRock) {
      if (surf.y > 61.5) return false;
      if (surf.meshName === 'LiyufengKarstCliffSpire' && surf.y > 54.0) return false;
      if (surf.normalY < 0.22) return false;
    }

    // 8) 树冠间距去重
    for (let i = 0; i < placed.length; i++) {
      const dx = tx - placed[i][0];
      const dz = tz - placed[i][1];
      if (dx * dx + dz * dz < minSpacing * minSpacing) return false;
    }
    return surf;
  };

  const addTree = (tx, tz, surf, seed, isHillSlope, scaleBoost = 1.0) => {
    const y = surf.y;
    const rotY = hash01(seed * 3.7) * Math.PI * 2;
    const baseScale =
      scaleBoost *
      (isHillSlope
        ? 0.78 + hash01(seed * 5.9) * 0.56
        : 0.90 + hash01(seed * 5.9) * 0.50);
    const syScale = baseScale * (0.86 + hash01(seed * 8.3) * 0.26);
    // 坡地树深埋 0.75m 配合 -1.95m 长根树干，45° 峭坡也 100% 扎根零悬空
    const entry = {
      x: tx,
      y: y - (surf.onSculptedRock ? 0.85 : isHillSlope ? 0.35 : 0.05),
      z: tz,
      rotY,
      sx: baseScale,
      sy: syScale,
      sz: baseScale,
    };
    trunkMats.push(entry);

    const tone = hash01(seed * 13.1);
    // 较低缓坡与近湖山脚点缀烂漫柳州洋紫荆（~9%），攀坡密林以深/中/亮三层亚热带阔叶绿林为主
    if (tone < 0.095 && y < 36.0) {
      bauhiniaCanopyMats.push(entry);
    } else if (tone < 0.48) {
      darkCanopyMats.push(entry);
    } else if (tone < 0.82) {
      midCanopyMats.push(entry);
    } else {
      lightCanopyMats.push(entry);
    }
    placed.push([tx, tz]);
  };

  // A) 网格抖动遍布 park#249 西半部（鱼峰山主体与立鱼峰四坡）
  let seed = 2001;
  const gridStep = 4.6;
  for (let gx = -854; gx <= -634; gx += gridStep) {
    for (let gz = 1384; gz <= 1564; gz += gridStep) {
      seed++;
      const tx = gx + (hash01(seed * 1.9) - 0.5) * gridStep * 0.84;
      const tz = gz + (hash01(seed * 2.7) - 0.5) * gridStep * 0.84;
      const surf = isTreePositionValid(tx, tz, 3.65);
      if (!surf) continue;
      const dPeak = Math.hypot(tx - LIYUFENG_CENTER[0], tz - LIYUFENG_CENTER[1]);
      addTree(tx, tz, surf, seed, dPeak < 52);
      if (placed.length >= 580) break;
    }
    if (placed.length >= 580) break;
  }

  // B) 加密填充 park#247 西南绿带（沿柳石路/文笔路绿坡）
  const step247 = 4.0;
  for (let gx = -920; gx <= -802; gx += step247) {
    for (let gz = 1524; gz <= 1636; gz += step247) {
      seed++;
      const tx = gx + (hash01(seed * 2.3) - 0.5) * step247 * 0.80;
      const tz = gz + (hash01(seed * 4.1) - 0.5) * step247 * 0.80;
      const surf = isTreePositionValid(tx, tz, 3.15);
      if (!surf) continue;
      addTree(tx, tz, surf, seed, false);
      if (placed.length >= 650) break;
    }
    if (placed.length >= 650) break;
  }

  // C) 【核心实景提质 — 复刻 22/24 图！】立鱼峰中下坡 y ∈ [16, 61m] 攀坡浓密亚热带绿林专项增布（~195 株）
  // 顺真实喀斯特岩坡曲面层层攀升直抵上部浅灰白垂直石灰岩绝壁脚下，消除光滑裸露绿岩壳感！
  let slopeAdded = 0;
  for (let attempt = 0; attempt < 2600 && slopeAdded < 195; attempt++) {
    seed++;
    const ang = hash01(seed * 6.13) * Math.PI * 2;
    const rad = 11.2 + Math.pow(hash01(seed * 7.37), 0.78) * 34.0;
    const tx = LIYUFENG_CENTER[0] + Math.cos(ang) * rad;
    const tz = LIYUFENG_CENTER[1] + Math.sin(ang) * rad;
    const surf = isTreePositionValid(tx, tz, 2.85, { allowClimbingSlope: true });
    if (!surf || !surf.onSculptedRock || surf.y < 16.0 || surf.y > 61.0) continue;
    // 越靠近高处绝壁脚下树冠略显苍劲紧凑（0.72..1.05）
    const heightT = clamp((surf.y - 18.0) / 42.0, 0, 1);
    const scaleBoost = 1.02 - heightT * 0.24;
    addTree(tx, tz, surf, seed, true, scaleBoost);
    slopeAdded++;
  }

  const trunkGeo = createTreeTrunkGeometry(2.95, 0.24, 0.14, 1.95);
  const darkGeo = createBroadleafCanopyGeometry(2.75, 2.55, 3.35);
  const midGeo = createBroadleafCanopyGeometry(2.70, 2.35, 3.15);
  const lightGeo = createBroadleafCanopyGeometry(2.80, 2.15, 2.95);
  const flowerGeo = createBauhiniaCanopyGeometry(2.75);

  createInstancedProps(trunkGeo, materialLib.get('ybTimberDark'), trunkMats, 'YufengForestTrunks', { group });
  createInstancedProps(darkGeo, materialLib.get('ybForestDark'), darkCanopyMats, 'YufengForestDarkCanopy', { group });
  createInstancedProps(midGeo, materialLib.get('ybForestMid'), midCanopyMats, 'YufengForestMidCanopy', { group });
  createInstancedProps(lightGeo, materialLib.get('fqFoliage'), lightCanopyMats, 'YufengForestSunlitCanopy', { group });
  createInstancedProps(flowerGeo, materialLib.get('cbdFlower'), bauhiniaCanopyMats, 'YufengForestBauhiniaBlossoms', { group });
}

// ── 5. 模块主入口 ─────────────────────────────────────────────────────────────

/**
 * 构建阶段 4.5「鱼峰山 × 小龙潭双红亭 × 刘三姐骑鱼像 × 立鱼峰绝壁 × 跨园红黄蓝观光索道」精雕地标组。
 *
 * @param {object} datums `resolveMaanshanYufengDatums(geometryData, mapCtx)` 返回值（缺省自动解析）
 * @param {object} mapCtx `createMapContext(geometryData)` 返回值
 * @param {object} materialLib `ClayToonMaterialLibrary` 实例
 * @param {object} geometryData `public/data/geometry.json` 解析对象
 * @returns {THREE.Group} 命名根组 `YufengXiaolongtanAndPeakGroup`
 */
export function createYufengXiaolongtanAndPeak(datums, mapCtx, materialLib, geometryData) {
  const resolvedDatums = datums || resolveMaanshanYufengDatums(geometryData, mapCtx);

  const root = new THREE.Group();
  root.name = 'YufengXiaolongtanAndPeakGroup';

  const bldgIndex = buildNearbyBuildingIndex(geometryData, -940, -400, 1280, 1650);

  const shoreAndPavilions = buildXiaolongtanShoreAndPavilions(
    resolvedDatums,
    materialLib,
    geometryData,
    bldgIndex
  );
  const peakAndCableway = buildLiyufengKarstPeakAndCableway(
    resolvedDatums,
    materialLib,
    geometryData,
    bldgIndex
  );

  root.add(shoreAndPavilions, peakAndCableway);
  if (peakAndCableway?.userData?.yufengCableway) {
    root.userData.yufengCableway = peakAndCableway.userData.yufengCableway;
  }
  if (typeof peakAndCableway?.userData?.update === 'function') {
    root.userData.update = peakAndCableway.userData.update;
  }
  if (typeof peakAndCableway?.userData?.setTimeOfDay === 'function') {
    root.userData.setTimeOfDay = peakAndCableway.userData.setTimeOfDay;
  }
  return root;
}
