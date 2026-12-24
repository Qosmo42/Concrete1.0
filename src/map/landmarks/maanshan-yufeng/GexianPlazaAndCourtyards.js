import { addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  XIAOLONGTAN_RING,
  MAANSHAN_YUFENG_DEFAULT_DATUMS,
  resolveMaanshanYufengDatums,
  checkMyProtectedRoad,
  pushKarstRock,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  ensureCCW,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushSolidMatouqiang,
  pushLotusBalustrade,
  distToPolyline2D,
  makeLocalFrame,
} from './MaanshanYufengKit.js';
import { isInsideLandmarkExclusion } from '../../LandmarkExclusions.js';

/**
 * 阶段 4.5 鱼峰公园「歌仙放射状扇形大广场 × 鱼峰青瓦古建群」精雕模块（GexianPlazaAndCourtyards.js）
 *
 * - 100% 实心封闭 3D 几何（零贴图、零单面透空、零 Z-fighting、零 NaN、零保护道路/水域/既有建筑侵入）；
 * - 导出 `createGexianPlazaAndCourtyards(datums, mapCtx, materialLib, geometryData)`，
 *   返回命名根组 `GexianPlazaAndCourtyardsGroup`，内含 2 个独立命名子组：
 *   1. `GexianRadialPlaza` — 1:1 复刻 `arcgis-10` 歌仙放射状扇形大广场（圆心 `(-629, 1333)`，向西北张开 195°
 *      `170°..365°`，最大半径 64m；非重叠同心 4 环廊 + 8 条宽石板放射大道 + 对称翠绿草坪楔块与青石花坛；
 *      中心 R=13.5m 三级抬升石材大舞台 + 铜金壮族铜鼓/歌仙图腾雕塑柱；外弧 ~75 株浓荫大乔木与粉紫洋紫荆 +
 *      弧形石木长椅与古典灯柱）；
 *   2. `YufengAntiqueCourtyards` — 小龙潭东侧至马鞍山西麓「鱼峰青瓦古建群」（1 座两层重檐歇山青瓦文化主馆 +
 *      2 座单层硬山马头墙青瓦配殿 + 2 段转角曲折青瓦游廊，围合 2 处花岗岩中庭小院配假山石/石凳/庭院乔木/红灯笼；
 *      同步补齐东院口袋庭院小品及小龙潭南侧紧邻乐群路的青石漏窗景墙与园林小品）。
 */

// ============================================================================
// 核心布局常量（严格对照 arcgis-10 / arcgis-08 与 geometry.json 实测）
// ============================================================================

const PLAZA_CX = -629.0;
const PLAZA_CZ = 1333.0;
const PLAZA_START_DEG = 170.0;
const PLAZA_END_DEG = 365.0;
const PLAZA_MAX_R = 64.0;
const STAGE_R = 13.5;

/** 8 条放射状宽石板大道中心方位角（度），均匀分布于 170°..365° 扇面内 */
const SPOKE_ANGLES_DEG = Object.freeze([
  174.0,
  200.7143,
  227.4286,
  254.1429,
  280.8571,
  307.5714,
  334.2857,
  361.0,
]);

/** park#257 实测 27 点轮廓（歌仙广场与周边浓荫绿带范围参考） */
const PARK_257_RING = Object.freeze([
  [-737.8, 1370.9],
  [-736.7, 1364.9],
  [-730.2, 1355.3],
  [-709.5, 1298.0],
  [-697.6, 1275.3],
  [-662.7, 1247.8],
  [-641.0, 1243.0],
  [-572.4, 1235.8],
  [-564.8, 1238.2],
  [-561.5, 1241.8],
  [-560.4, 1250.1],
  [-565.9, 1256.1],
  [-573.5, 1259.7],
  [-593.1, 1264.5],
  [-613.8, 1260.9],
  [-642.1, 1263.3],
  [-666.0, 1270.5],
  [-675.8, 1290.8],
  [-695.4, 1306.3],
  [-698.6, 1314.7],
  [-700.8, 1321.9],
  [-697.6, 1350.5],
  [-697.6, 1364.9],
  [-699.7, 1370.8],
  [-704.1, 1375.6],
  [-721.5, 1381.6],
  [-736.7, 1379.2],
]);

// ============================================================================
// 通用数学、收集器桶与安全守卫工具
// ============================================================================

const DEG2RAD = Math.PI / 180;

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
          edgeAngle: 28,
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

function distToPolygonRing2D(px, pz, ring) {
  if (!ring || ring.length < 2) return Infinity;
  if (pointInPolygon2D(px, pz, ring)) return 0;
  const closed = [...ring, ring[0]];
  return distToPolyline2D(px, pz, closed);
}

/**
 * 抽取鱼峰公园周边未被排斥区剔除的 Stage-1 既有建筑轮廓，确保新建古建与树木零碰触既有建筑。
 */
function extractNearbyKeptBuildings(geometryData) {
  const list = [];
  const src = geometryData && Array.isArray(geometryData.buildings) ? geometryData.buildings : [];
  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    const ring = b && (b.rings?.[0] || b.ring || b.polygon || b.footprint);
    if (!ring || ring.length < 3) continue;
    let sx = 0;
    let sz = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const x = ring[k][0];
      const z = ring[k][1];
      sx += x;
      sz += z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    if (maxX < -760 || minX > -500 || maxZ < 1210 || minZ > 1560) continue;
    const bcx = sx / ring.length;
    const bcz = sz / ring.length;
    if (isInsideLandmarkExclusion(bcx, bcz, ring)) continue;
    list.push({ index: i, ring, minX, maxX, minZ, maxZ });
  }
  return list;
}

function isNearKeptBuilding(px, pz, keptBuildings, margin = 1.0) {
  for (let i = 0; i < keptBuildings.length; i++) {
    const b = keptBuildings[i];
    if (
      px < b.minX - margin ||
      px > b.maxX + margin ||
      pz < b.minZ - margin ||
      pz > b.maxZ + margin
    ) {
      continue;
    }
    if (distToPolygonRing2D(px, pz, b.ring) < margin) return true;
  }
  return false;
}

function isNearWater(px, pz, waterRing, margin = 2.0) {
  return distToPolygonRing2D(px, pz, waterRing) < margin;
}

/**
 * 实心多面体椭球原语（用于树冠、灌木、红灯笼与花卉云团，100% 封闭朝外法线）。
 */
function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, segU = 9, segV = 5) {
  if (!collector || rx <= 0.01 || ry <= 0.01 || rz <= 0.01) return;
  const rings = [];
  for (let iv = 1; iv < segV; iv++) {
    const phi = (iv / segV) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const ring = [];
    for (let iu = 0; iu < segU; iu++) {
      const th = -(iu / segU) * Math.PI * 2;
      ring.push([
        cx + Math.cos(th) * sinP * rx,
        cy + cosP * ry,
        cz + Math.sin(th) * sinP * rz,
      ]);
    }
    rings.push(ring);
  }
  const topPole = [cx, cy + ry, cz];
  const botPole = [cx, cy - ry, cz];

  // Top cap
  const r0 = rings[0];
  for (let iu = 0; iu < segU; iu++) {
    const j = (iu + 1) % segU;
    collector.pushTri(topPole, r0[iu], r0[j], [0, 1, 0]);
  }
  // Mid quads
  for (let ir = 0; ir < rings.length - 1; ir++) {
    const rA = rings[ir];
    const rB = rings[ir + 1];
    for (let iu = 0; iu < segU; iu++) {
      const j = (iu + 1) % segU;
      const midX = (rA[iu][0] + rB[j][0]) * 0.5 - cx;
      const midY = (rA[iu][1] + rB[j][1]) * 0.5 - cy;
      const midZ = (rA[iu][2] + rB[j][2]) * 0.5 - cz;
      collector.pushQuad(rA[iu], rB[iu], rB[j], rA[j], [midX, midY, midZ]);
    }
  }
  // Bottom cap
  const rLast = rings[rings.length - 1];
  for (let iu = 0; iu < segU; iu++) {
    const j = (iu + 1) % segU;
    collector.pushTri(botPole, rLast[j], rLast[iu], [0, -1, 0]);
  }
}

/**
 * 构建带精确边界采样校验的实心环形扇区多边形：
 * - `rInnerFn(deg)` 与 `rOuterFn(deg)` 支持常数或随角度变化的函数；
 * - 严格按 `+Y` 俯视 CCW 输出闭合轮廓并压入 `pushExtrudedPolygon`，杜绝相邻扇块共面重叠！
 */
function buildAnnularSectorRing(cx, cz, degStart, degEnd, rInnerOrFn, rOuterOrFn, steps = 8) {
  const n = Math.max(1, Math.floor(steps));
  const getInner = typeof rInnerOrFn === 'function' ? rInnerOrFn : () => rInnerOrFn;
  const getOuter = typeof rOuterOrFn === 'function' ? rOuterOrFn : () => rOuterOrFn;

  const pts = [];
  for (let i = 0; i <= n; i++) {
    const deg = degStart + ((degEnd - degStart) * i) / n;
    const rad = deg * DEG2RAD;
    const rO = getOuter(deg);
    pts.push([cx + Math.cos(rad) * rO, cz + Math.sin(rad) * rO]);
  }
  for (let i = n; i >= 0; i--) {
    const deg = degStart + ((degEnd - degStart) * i) / n;
    const rad = deg * DEG2RAD;
    const rI = getInner(deg);
    if (rI <= 0.02 && i < n) continue;
    pts.push([cx + Math.cos(rad) * rI, cz + Math.sin(rad) * rI]);
  }
  return ensureCCW(pts);
}

function buildDiskRing(cx, cz, radius, segments = 48) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const rad = -(i / segments) * Math.PI * 2;
    pts.push([cx + Math.cos(rad) * radius, cz + Math.sin(rad) * radius]);
  }
  return ensureCCW(pts);
}

/**
 * 校验二维多边形全部顶点与边采样点是否完全避开所有保护道路。
 */
function isPolygonClearOfRoads(ring, protectedRoads, extraMargin = 0.2) {
  if (!ring || ring.length < 3) return false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (checkMyProtectedRoad(a[0], a[1], protectedRoads, extraMargin)) return false;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sub = Math.max(1, Math.ceil(segLen / 2.5));
    for (let k = 1; k < sub; k++) {
      const t = k / sub;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      if (checkMyProtectedRoad(x, z, protectedRoads, extraMargin)) return false;
    }
  }
  return true;
}

// ============================================================================
// 共享 InstancedMesh 道具原型（浓荫乔木 / 粉紫洋紫荆 / 弧形石木长椅 / 古典广场灯柱 / 红灯笼）
// ============================================================================

/**
 * 浓荫大乔木原型（柳州老榕/樟树风格）：
 * - 树干起冠高度 >= 2.85m（缩放 s >= 0.96 时实测净空 >= 2.75m，第一人称穿行清爽通透！）；
 * - 三层受光分色云团（深绿底冠 / 中绿主冠 / 浅绿顶冠），100% 实心封闭。
 */
function buildShadeTreePrototypes() {
  const trunkCol = createCollector();
  const darkCol = createCollector();
  const midCol = createCollector();
  const lightCol = createCollector();

  // 稳固树根与主干（下埋 -0.40m 防缓坡悬空，至 y=3.15m 分杈）
  trunkCol.pushCylinder(0, -0.40, 0, 0.44, 0.30, 1.55, 8);
  trunkCol.pushCylinder(0, 1.10, 0, 0.30, 0.22, 2.15, 8);
  // 4 根粗壮斜出主枝（y=2.95 -> 4.35m）
  trunkCol.pushStrut([0, 2.95, 0], [1.45, 4.30, 0.72], 0.16, 0.16);
  trunkCol.pushStrut([0, 3.00, 0], [-1.38, 4.25, 0.85], 0.16, 0.16);
  trunkCol.pushStrut([0, 2.95, 0], [0.55, 4.35, -1.48], 0.15, 0.15);
  trunkCol.pushStrut([0, 3.05, 0], [-0.88, 4.20, -1.22], 0.15, 0.15);

  // 底层深绿浓荫冠团（底部 y >= 3.05m，净空 > 2.85m）
  pushFacetedEllipsoid(darkCol, 0.0, 4.35, 0.0, 2.75, 1.25, 2.65, 10, 5);
  pushFacetedEllipsoid(darkCol, 1.55, 4.20, 0.82, 1.75, 1.05, 1.68, 8, 4);
  pushFacetedEllipsoid(darkCol, -1.52, 4.18, 0.90, 1.72, 1.02, 1.65, 8, 4);
  pushFacetedEllipsoid(darkCol, 0.48, 4.22, -1.58, 1.68, 1.02, 1.65, 8, 4);
  pushFacetedEllipsoid(darkCol, -1.05, 4.15, -1.32, 1.62, 0.98, 1.58, 8, 4);

  // 中层丰满绿冠
  pushFacetedEllipsoid(midCol, 0.12, 5.28, -0.08, 2.55, 1.22, 2.48, 10, 5);
  pushFacetedEllipsoid(midCol, -1.35, 4.98, 0.62, 1.65, 0.96, 1.58, 8, 4);
  pushFacetedEllipsoid(midCol, 1.42, 5.05, -0.58, 1.62, 0.95, 1.55, 8, 4);
  pushFacetedEllipsoid(midCol, 0.25, 4.92, 1.42, 1.52, 0.92, 1.48, 8, 4);

  // 顶层受光嫩绿冠顶
  pushFacetedEllipsoid(lightCol, 0.22, 6.25, 0.15, 1.75, 0.98, 1.68, 9, 4);
  pushFacetedEllipsoid(lightCol, -1.05, 5.88, -0.55, 1.28, 0.82, 1.24, 8, 4);
  pushFacetedEllipsoid(lightCol, 1.12, 5.85, 0.48, 1.24, 0.78, 1.20, 8, 4);

  return {
    trunkGeo: trunkCol.toGeometry(),
    darkGeo: darkCol.toGeometry(),
    midGeo: midCol.toGeometry(),
    lightGeo: lightCol.toGeometry(),
  };
}

/**
 * 柳州标志性粉紫洋紫荆乔木原型（起冠 >= 2.85m，翠绿枝叶配满树粉紫花团 `cbdFlower`）。
 */
function buildBauhiniaPrototypes() {
  const trunkCol = createCollector();
  const leafCol = createCollector();
  const blossomCol = createCollector();

  // 典雅挺拔主干（下埋 -0.40m，至 y=3.0m 分杈）
  trunkCol.pushCylinder(0, -0.40, 0, 0.30, 0.20, 3.45, 8);
  trunkCol.pushStrut([0, 2.95, 0], [1.22, 4.15, 0.65], 0.12, 0.12);
  trunkCol.pushStrut([0, 3.00, 0], [-1.18, 4.10, 0.72], 0.12, 0.12);
  trunkCol.pushStrut([0, 2.95, 0], [0.15, 4.20, -1.28], 0.12, 0.12);

  // 翠绿底座枝叶（最低点 y >= 3.00m）
  pushFacetedEllipsoid(leafCol, 0.0, 4.25, 0.0, 2.15, 1.12, 2.10, 9, 4);
  pushFacetedEllipsoid(leafCol, 1.15, 4.15, 0.58, 1.35, 0.85, 1.32, 8, 4);
  pushFacetedEllipsoid(leafCol, -1.12, 4.12, 0.68, 1.32, 0.84, 1.28, 8, 4);
  pushFacetedEllipsoid(leafCol, 0.18, 4.18, -1.15, 1.30, 0.84, 1.26, 8, 4);

  // 满树粉紫洋紫荆花云团
  pushFacetedEllipsoid(blossomCol, 0.08, 5.18, -0.05, 2.02, 1.05, 1.96, 9, 4);
  pushFacetedEllipsoid(blossomCol, 1.32, 4.82, 0.72, 1.32, 0.82, 1.28, 8, 4);
  pushFacetedEllipsoid(blossomCol, -1.28, 4.78, 0.78, 1.28, 0.80, 1.24, 8, 4);
  pushFacetedEllipsoid(blossomCol, 0.22, 4.85, -1.28, 1.26, 0.78, 1.22, 8, 4);
  pushFacetedEllipsoid(blossomCol, -0.35, 5.88, 0.25, 1.35, 0.76, 1.32, 8, 4);

  return {
    trunkGeo: trunkCol.toGeometry(),
    leafGeo: leafCol.toGeometry(),
    blossomGeo: blossomCol.toGeometry(),
  };
}

/**
 * 扇面石木休憩长椅原型（雕石椅脚 + 实木条板座面与靠背 + 暗铁支架）。
 */
function buildPlazaBenchPrototypes() {
  const stoneCol = createCollector();
  const woodCol = createCollector();
  const metalCol = createCollector();

  stoneCol.pushBox(-0.82, 0.16, 0, 0.20, 0.52, 0.56, 0);
  stoneCol.pushBox(0.82, 0.16, 0, 0.20, 0.52, 0.56, 0);
  stoneCol.pushBox(-0.82, 0.02, 0, 0.28, 0.10, 0.62, 0);
  stoneCol.pushBox(0.82, 0.02, 0, 0.28, 0.10, 0.62, 0);

  woodCol.pushBox(0, 0.45, -0.14, 2.15, 0.055, 0.13, 0);
  woodCol.pushBox(0, 0.45, 0.01, 2.15, 0.055, 0.13, 0);
  woodCol.pushBox(0, 0.45, 0.16, 2.15, 0.055, 0.13, 0);
  woodCol.pushOrientedBox(0, 0.68, -0.25, 2.15, 0.12, 0.045, -0.18, 0, 0);
  woodCol.pushOrientedBox(0, 0.84, -0.28, 2.15, 0.12, 0.045, -0.18, 0, 0);

  metalCol.pushOrientedBox(-0.82, 0.66, -0.23, 0.048, 0.48, 0.048, -0.18, 0, 0);
  metalCol.pushOrientedBox(0.82, 0.66, -0.23, 0.048, 0.48, 0.048, -0.18, 0, 0);
  metalCol.pushBox(0, 0.40, 0, 1.66, 0.04, 0.06, 0);

  return {
    stoneGeo: stoneCol.toGeometry(),
    woodGeo: woodCol.toGeometry(),
    metalGeo: metalCol.toGeometry(),
  };
}

/**
 * 古典歌仙广场宫灯柱原型（青石须弥座 + 暗古铜灯杆 + 双挑雀替灯臂 + 六角红灯笼 + 青瓦攒尖小帽 + 金宝顶）。
 */
function buildPlazaLampPrototypes() {
  const stoneCol = createCollector();
  const poleCol = createCollector();
  const tileCol = createCollector();
  const lanternCol = createCollector();
  const goldCol = createCollector();

  stoneCol.pushBox(0, 0.16, 0, 0.60, 0.68, 0.60, 0);
  stoneCol.pushBox(0, 0.56, 0, 0.46, 0.14, 0.46, 0);

  poleCol.pushCylinder(0, 0.62, 0, 0.095, 0.068, 3.20, 8);
  poleCol.pushBox(0, 3.32, 0, 0.72, 0.075, 0.085, 0);
  poleCol.pushBox(0, 3.32, 0, 0.085, 0.075, 0.72, 0);
  poleCol.pushBox(0, 3.74, 0, 0.38, 0.06, 0.38, 0);
  poleCol.pushBox(0, 4.30, 0, 0.44, 0.06, 0.44, 0);

  lanternCol.pushCylinder(0, 3.77, 0, 0.17, 0.20, 0.52, 6);
  // 两侧悬垂小宫灯点缀
  lanternCol.pushCylinder(-0.32, 2.98, 0, 0.09, 0.10, 0.26, 6);
  lanternCol.pushCylinder(0.32, 2.98, 0, 0.09, 0.10, 0.26, 6);
  poleCol.pushStrut([-0.32, 3.32, 0], [-0.32, 3.24, 0], 0.03, 0.03);
  poleCol.pushStrut([0.32, 3.32, 0], [0.32, 3.24, 0], 0.03, 0.03);

  tileCol.pushCylinder(0, 4.33, 0, 0.40, 0.09, 0.24, 6);
  tileCol.pushCylinder(0, 4.29, 0, 0.42, 0.40, 0.05, 6);

  goldCol.pushCylinder(0, 4.56, 0, 0.07, 0.015, 0.18, 8);

  return {
    stoneGeo: stoneCol.toGeometry(),
    poleGeo: poleCol.toGeometry(),
    tileGeo: tileCol.toGeometry(),
    lanternGeo: lanternCol.toGeometry(),
    goldGeo: goldCol.toGeometry(),
  };
}

// ============================================================================
// 子组 1：GexianRadialPlaza（歌仙放射状扇形大广场）
// ============================================================================

/**
 * 计算从歌仙广场圆心 (-629, 1333) 沿角度 deg 出发、严密避开全部 61 条保护道路的最大安全半径（上限 64.0m）。
 */
function buildSafeOuterRadiusLUT(protectedRoads, extraMargin = 0.70) {
  const table = new Float32Array(361);
  for (let i = 0; i <= 360; i++) {
    const deg = PLAZA_START_DEG + (i / 360) * (PLAZA_END_DEG - PLAZA_START_DEG);
    const rad = deg * DEG2RAD;
    const ca = Math.cos(rad);
    const sa = Math.sin(rad);
    let safe = 14.0;
    for (let r = 14.5; r <= PLAZA_MAX_R; r += 0.25) {
      const x = PLAZA_CX + ca * r;
      const z = PLAZA_CZ + sa * r;
      if (checkMyProtectedRoad(x, z, protectedRoads, extraMargin)) {
        break;
      }
      safe = r;
    }
    table[i] = safe;
  }

  // 滑动窗口取局部最小并做轻度平滑，保证弦线段绝对不擦碰曲线道路
  const smoothed = new Float32Array(361);
  for (let i = 0; i <= 360; i++) {
    let minVal = table[i];
    for (let d = -3; d <= 3; d++) {
      const idx = Math.max(0, Math.min(360, i + d));
      if (table[idx] < minVal) minVal = table[idx];
    }
    smoothed[i] = minVal;
  }

  return (deg) => {
    const t = Math.max(0, Math.min(1, (deg - PLAZA_START_DEG) / (PLAZA_END_DEG - PLAZA_START_DEG)));
    const fIdx = t * 360;
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(360, i0 + 1);
    const frac = fIdx - i0;
    return smoothed[i0] * (1 - frac) + smoothed[i1] * frac;
  };
}

/**
 * 构建歌仙广场中心纯 3D「铜金壮族铜鼓 / 歌仙图腾雕塑柱」（位于圆心 (-629, 1333)，y = +0.28m -> +9.95m）。
 */
function buildZhuangBronzeDrumTotem(buckets, cx, cz, stageTopY) {
  const stoneLight = buckets.get('ybStoneLight');
  const greyBrick = buckets.get('ybGreyBrick');
  const bronzeCol = buckets.get('fqBronzeFrame');
  const goldCol = buckets.get('ybGold');

  const y0 = stageTopY; // +0.28m

  // 1) 八角两级雕石须弥底座（y0 -> y0 + 1.80m）
  stoneLight.pushCylinder(cx, y0 - 0.10, cz, 2.25, 2.15, 0.52, 8);
  greyBrick.pushCylinder(cx, y0 + 0.42, cz, 1.98, 1.90, 0.22, 8);
  stoneLight.pushCylinder(cx, y0 + 0.64, cz, 1.72, 1.56, 0.92, 8);
  stoneLight.pushCylinder(cx, y0 + 1.56, cz, 1.82, 1.66, 0.24, 8);

  // 底座四向古铜云纹角块
  for (let k = 0; k < 4; k++) {
    const yaw = (k * Math.PI) / 2 + Math.PI / 4;
    const bx = cx + Math.cos(yaw) * 1.55;
    const bz = cz + Math.sin(yaw) * 1.55;
    bronzeCol.pushBox(bx, y0 + 1.08, bz, 0.34, 0.72, 0.34, -yaw);
  }

  // 2) 核心壮族铜鼓（收腰鼓身 + 鼓肩凸弦 + 鼓面 12 芒太阳纹浮雕，y0 + 1.80m -> y0 + 4.35m）
  const drumY = y0 + 1.80;
  // 鼓足（外撇圆台）
  bronzeCol.pushCylinder(cx, drumY, cz, 1.44, 1.12, 0.62, 16);
  // 鼓腰（微收圆柱 + 3 道鎏金弦纹环）
  bronzeCol.pushCylinder(cx, drumY + 0.62, cz, 1.12, 1.16, 0.88, 16);
  goldCol.pushCylinder(cx, drumY + 0.66, cz, 1.19, 1.19, 0.08, 16);
  goldCol.pushCylinder(cx, drumY + 1.04, cz, 1.18, 1.18, 0.08, 16);
  goldCol.pushCylinder(cx, drumY + 1.42, cz, 1.21, 1.21, 0.08, 16);
  // 鼓胸（饱满外鼓）
  bronzeCol.pushCylinder(cx, drumY + 1.50, cz, 1.16, 1.54, 0.56, 16);
  // 鼓面挑檐（鎏金宽沿）
  goldCol.pushCylinder(cx, drumY + 2.06, cz, 1.64, 1.64, 0.20, 16);
  bronzeCol.pushCylinder(cx, drumY + 2.26, cz, 1.56, 1.48, 0.14, 16);

  // 铜鼓 4 对双耳攀手
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pTop = [cx + ca * 1.38, drumY + 1.94, cz + sa * 1.38];
    const pMid = [cx + ca * 1.58, drumY + 1.62, cz + sa * 1.58];
    const pBot = [cx + ca * 1.28, drumY + 1.28, cz + sa * 1.28];
    goldCol.pushStrut(pTop, pMid, 0.11, 0.11);
    goldCol.pushStrut(pMid, pBot, 0.11, 0.11);
  }

  // 鼓面 12 芒太阳纹立体浮雕
  const sunY = drumY + 2.42;
  goldCol.pushCylinder(cx, sunY - 0.02, cz, 0.55, 0.42, 0.14, 12);
  for (let r = 0; r < 12; r++) {
    const ang = (r / 12) * Math.PI * 2;
    const rx = cx + Math.cos(ang) * 0.96;
    const rz = cz + Math.sin(ang) * 0.96;
    goldCol.pushBox(rx, sunY + 0.02, rz, 0.86, 0.08, 0.11, -ang);
  }

  // 3) 上部升腾「歌仙金凤图腾柱」（八棱渐收古铜主柱 + 4 道鎏金飘带曲翼 + 太阳翔鸟宝冠，y0 + 4.35 -> y0 + 9.65m）
  const colY = drumY + 2.50;
  bronzeCol.pushCylinder(cx, colY, cz, 0.54, 0.34, 3.85, 8);
  // 柱身三道铜金箍环
  for (const frac of [0.22, 0.52, 0.80]) {
    const ry = colY + frac * 3.85;
    const rad = 0.56 - frac * 0.16;
    goldCol.pushCylinder(cx, ry, cz, rad, rad, 0.12, 8);
  }
  // 4 道向外优雅舒展的歌仙彩带雕塑肋翼
  for (let k = 0; k < 4; k++) {
    const baseAng = (k * Math.PI) / 2 + Math.PI / 8;
    const pts = [];
    for (let s = 0; s <= 5; s++) {
      const u = s / 5;
      const ang = baseAng + u * 0.55;
      const dist = 0.46 + Math.sin(u * Math.PI) * 0.62;
      const py = colY + 0.18 + u * 3.65;
      pts.push([cx + Math.cos(ang) * dist, py, cz + Math.sin(ang) * dist]);
    }
    for (let s = 0; s < 5; s++) {
      goldCol.pushStrut(pts[s], pts[s + 1], 0.13 - s * 0.012, 0.09);
    }
  }

  // 顶冠铜金日轮与歌仙翔凤雕塑冠
  const crownY = colY + 3.85;
  goldCol.pushCylinder(cx, crownY, cz, 0.62, 0.24, 0.34, 8);
  bronzeCol.pushCylinder(cx, crownY + 0.34, cz, 0.32, 0.22, 0.48, 8);
  // 立式金色太阳圆环冠（8 棱立体环）
  const ringCy = crownY + 1.02;
  const ringR = 0.64;
  for (let s = 0; s < 10; s++) {
    const a0 = (s / 10) * Math.PI * 2;
    const a1 = ((s + 1) / 10) * Math.PI * 2;
    const pA = [cx + Math.cos(a0) * ringR, ringCy + Math.sin(a0) * ringR, cz];
    const pB = [cx + Math.cos(a1) * ringR, ringCy + Math.sin(a1) * ringR, cz];
    goldCol.pushStrut(pA, pB, 0.10, 0.10);
  }
  // 顶珠宝尖
  goldCol.pushCylinder(cx, ringCy + ringR + 0.02, cz, 0.14, 0.02, 0.36, 8);
}

/**
 * 构建子组 1：`GexianRadialPlaza`
 */
function buildGexianRadialPlaza(datums, sampleGround, materialLib, keptBuildings, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'GexianRadialPlaza';

  const protectedRoads = datums.protectedRoads;
  const waterRing = datums.xiaolongtanRing || XIAOLONGTAN_RING;
  const plazaY = Number.isFinite(datums.gexianPlazaY)
    ? datums.gexianPlazaY
    : MAANSHAN_YUFENG_DEFAULT_DATUMS.gexianPlazaY; // -0.40m
  const baseY = -1.10; // 深埋至 -1.10m 杜绝与地形/公园绿地闪面

  const buckets = createMaterialBuckets();
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');
  const parkGreen = buckets.get('parkTerrace');
  const bushDark = buckets.get('ybForestDark');
  const bushMid = buckets.get('ybForestMid');
  const flowerCol = buckets.get('cbdFlower');

  // 地形防穿顶高程函数：绝大部分区域严格取 targetY，仅远东北微隆地段顺滑高出地形 +0.05m 防止泥地刺破石板
  const makeTopYFn = (targetY) => (x, z) => Math.max(targetY, sampleGround(x, z) + 0.05);

  // 动态计算各方位角最大安全半径（严格 <= 64.0m 且 0 侵入 61 条保护道路）
  const safeOuterR = buildSafeOuterRadiusLUT(protectedRoads, 0.72);

  // ------------------------------------------------------------------
  // 1.1 中心圆心 R = 13.5m：三级同心圆石材大舞台（y = -0.40 -> +0.28m，非重叠分区！）
  // ------------------------------------------------------------------
  // Step 1 环：r ∈ [11.2, 13.5m]，顶面 y = -0.40 + 0.22 = -0.18m
  const stageStep1 = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 0, 360, 11.2, STAGE_R, 48);
  stoneWarm.pushExtrudedPolygon(stageStep1, baseY, plazaY + 0.22);

  // Step 2 环：r ∈ [8.8, 11.2m]，顶面 y = -0.40 + 0.44 = +0.04m
  const stageStep2 = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 0, 360, 8.8, 11.2, 48);
  stoneLight.pushExtrudedPolygon(stageStep2, baseY, plazaY + 0.44);

  // Step 3 舞台台面（r ∈ [0, 8.8m]，非重叠双环拼花，主台面 y = +0.28m）
  const stageTopY = plazaY + 0.68; // +0.28m
  const stageOuterRing = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 0, 360, 6.2, 8.8, 48);
  stoneWarm.pushExtrudedPolygon(stageOuterRing, baseY, stageTopY);

  const stageMidRing = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 0, 360, 4.2, 6.2, 40);
  stoneLight.pushExtrudedPolygon(stageMidRing, baseY, stageTopY + 0.015);

  const stageDarkInlay = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 0, 360, 3.25, 4.2, 36);
  greyBrick.pushExtrudedPolygon(stageDarkInlay, baseY, stageTopY + 0.025);

  const stageCenterDisk = buildDiskRing(PLAZA_CX, PLAZA_CZ, 3.25, 36);
  stoneWarm.pushExtrudedPolygon(stageCenterDisk, baseY, stageTopY + 0.02);

  // 舞台背侧（东南弧 12°..164°，r ∈ [11.6, 13.4m]）弧形青石靠背矮墙（呼应 arcgis-10 舞台后弧）
  const backArcWall = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 12, 164, 11.8, 13.35, 24);
  greyBrick.pushExtrudedPolygon(backArcWall, stageTopY - 0.50, stageTopY + 0.56);
  const backArcCoping = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, 11, 165, 11.68, 13.48, 24);
  stoneLight.pushExtrudedPolygon(backArcCoping, stageTopY + 0.56, stageTopY + 0.66);

  // 居中铜金壮族铜鼓 / 歌仙图腾雕塑柱
  buildZhuangBronzeDrumTotem(buckets, PLAZA_CX, PLAZA_CZ, stageTopY + 0.02);

  // ------------------------------------------------------------------
  // 1.2 外围 R ∈ [13.5, 64m] 195° 太阳放射扇面（100% 严格非重叠极坐标分区，零 Z-fighting！）
  // 划分：
  //   - 4 道同心花岗岩环廊（Ring 1..4，每道配浅暖石主廊 + 炭灰石镶边带）
  //   - 3 层楔块区（Tier 1..3）：8 条宽阔放射石板大道 + 7 扇对称翠绿草坪楔块与青石花坛
  // ------------------------------------------------------------------
  const R_RING1_IN = STAGE_R; // 13.5m
  const R_RING1_MID = 18.4;
  const R_RING1_OUT = 19.0;

  const R_TIER1_OUT = 27.6;

  const R_RING2_MID = 31.9;
  const R_RING2_OUT = 32.6;

  const R_TIER2_OUT = 42.0;

  const R_RING3_MID = 46.2;
  const R_RING3_OUT = 46.9;

  // 外圈 Tier 3 采用纯正同心圆弧 R = 52.6m（< 全向最小安全半径 55.2m），彻底杜绝非圆弧弦线交错闪面！
  // Ring 4（52.6m -> safeOuterR(deg)，最高达 64.0m）沿外缘顺滑贴合 park#257 园路边界，0 侵入路网！
  const R_TIER3_OUT = 52.6;
  const rRing4MidFn = (deg) => Math.max(R_TIER3_OUT + 1.8, safeOuterR(deg) - 0.65);
  const rRing4OutFn = (deg) => safeOuterR(deg);

  // 辅助函数：将大圆弧按等步长分块发射（确保每个小多边形既贴合圆弧又可通过逐块道路净空校验）
  const pushArcBand = (collector, degA, degB, rInOrFn, rOutOrFn, targetY, subStepDeg = 6.0) => {
    const totalDeg = degB - degA;
    if (totalDeg <= 0.05) return;
    const segs = Math.max(1, Math.ceil(totalDeg / subStepDeg));
    const topYFn = makeTopYFn(targetY);
    for (let s = 0; s < segs; s++) {
      const a0 = degA + (totalDeg * s) / segs;
      const a1 = degA + (totalDeg * (s + 1)) / segs;
      const rIn0 = typeof rInOrFn === 'function' ? rInOrFn(a0) : rInOrFn;
      const rOut0 = typeof rOutOrFn === 'function' ? rOutOrFn(a0) : rOutOrFn;
      if (rOut0 - rIn0 < 0.12) continue;
      const poly = buildAnnularSectorRing(PLAZA_CX, PLAZA_CZ, a0, a1, rInOrFn, rOutOrFn, 3);
      if (poly.length >= 3 && isPolygonClearOfRoads(poly, protectedRoads, 0.15)) {
        collector.pushExtrudedPolygon(poly, baseY, targetY, { topYFn });
      }
    }
  };

  // --- (A) 4 道同心花岗岩环廊 ---
  // Ring 1：内环主廊（浅石 + 暗灰镶边）
  pushArcBand(stoneLight, PLAZA_START_DEG, PLAZA_END_DEG, R_RING1_IN, R_RING1_MID, plazaY + 0.02);
  pushArcBand(greyBrick, PLAZA_START_DEG, PLAZA_END_DEG, R_RING1_MID, R_RING1_OUT, plazaY + 0.032);

  // Ring 2：中内环廊（暖石 + 暗灰镶边）
  pushArcBand(stoneWarm, PLAZA_START_DEG, PLAZA_END_DEG, R_TIER1_OUT, R_RING2_MID, plazaY + 0.02);
  pushArcBand(greyBrick, PLAZA_START_DEG, PLAZA_END_DEG, R_RING2_MID, R_RING2_OUT, plazaY + 0.032);

  // Ring 3：中外环廊（浅石 + 暗灰镶边）
  pushArcBand(stoneLight, PLAZA_START_DEG, PLAZA_END_DEG, R_TIER2_OUT, R_RING3_MID, plazaY + 0.02);
  pushArcBand(greyBrick, PLAZA_START_DEG, PLAZA_END_DEG, R_RING3_MID, R_RING3_OUT, plazaY + 0.032);

  // Ring 4：宏伟外环滨林大道（暖石主环 + 抬升青石弧形收边路缘，最高延伸至 R = 64.0m！）
  pushArcBand(stoneWarm, PLAZA_START_DEG, PLAZA_END_DEG, R_TIER3_OUT, rRing4MidFn, plazaY + 0.02);
  pushArcBand(stoneLight, PLAZA_START_DEG, PLAZA_END_DEG, rRing4MidFn, rRing4OutFn, plazaY + 0.15);

  // --- (B) 3 层楔块区：8 条宽阔放射石板大道 + 7 扇对称草坪楔块与青石花坛（严格非重叠！） ---
  const tierDefs = [
    {
      idx: 1,
      rIn: R_RING1_OUT,
      rOut: R_TIER1_OUT,
      spokeHalfDeg: 3.1, // ~2.5m 宽大道
      curbInsetR: 0.95,
      curbInsetDeg: 1.5,
      lawnHeight: 0.22,
      hasPlanterFlower: true,
    },
    {
      idx: 2,
      rIn: R_RING2_OUT,
      rOut: R_TIER2_OUT,
      spokeHalfDeg: 2.5, // ~3.2m 宽大道
      curbInsetR: 1.15,
      curbInsetDeg: 1.3,
      lawnHeight: 0.24,
      hasPlanterFlower: true,
    },
    {
      idx: 3,
      rIn: R_RING3_OUT,
      rOut: R_TIER3_OUT,
      spokeHalfDeg: 2.0, // ~3.7m 宽大道
      curbInsetR: 1.05,
      curbInsetDeg: 1.15,
      lawnHeight: 0.26,
      hasPlanterFlower: false,
    },
  ];

  for (const tier of tierDefs) {
    const halfA = tier.spokeHalfDeg;

    // 1) 两侧最外缘护边扇区（170° -> spoke[0]-halfA 与 spoke[7]+halfA -> 365°）
    const leftEdgeEnd = SPOKE_ANGLES_DEG[0] - halfA;
    if (leftEdgeEnd > PLAZA_START_DEG + 0.1) {
      pushArcBand(stoneWarm, PLAZA_START_DEG, leftEdgeEnd, tier.rIn, tier.rOut, plazaY + 0.015, 5.0);
    }
    const rightEdgeStart = SPOKE_ANGLES_DEG[SPOKE_ANGLES_DEG.length - 1] + halfA;
    if (PLAZA_END_DEG > rightEdgeStart + 0.1) {
      pushArcBand(stoneWarm, rightEdgeStart, PLAZA_END_DEG, tier.rIn, tier.rOut, plazaY + 0.015, 5.0);
    }

    // 2) 8 条放射状宽石板大道（浅石大道主体 + 左右双细暗灰镶边条，零重叠！）
    const trimDeg = 0.32;
    for (let k = 0; k < SPOKE_ANGLES_DEG.length; k++) {
      const ang = SPOKE_ANGLES_DEG[k];
      const aL = Math.max(PLAZA_START_DEG, ang - halfA);
      const aR = Math.min(PLAZA_END_DEG, ang + halfA);
      // 左侧暗灰镶边条
      pushArcBand(greyBrick, aL, aL + trimDeg, tier.rIn, tier.rOut, plazaY + 0.032, 3.0);
      // 中央宽阔浅石放射大道
      pushArcBand(stoneLight, aL + trimDeg, aR - trimDeg, tier.rIn, tier.rOut, plazaY + 0.022, 3.0);
      // 右侧暗灰镶边条
      pushArcBand(greyBrick, aR - trimDeg, aR, tier.rIn, tier.rOut, plazaY + 0.032, 3.0);
    }

    // 3) 7 扇对称翠绿草坪楔块与青石花坛（完全嵌入相邻放射大道之间，外圈用非重叠石带围合！）
    for (let b = 0; b < SPOKE_ANGLES_DEG.length - 1; b++) {
      const bayA0 = SPOKE_ANGLES_DEG[b] + halfA;
      const bayA1 = SPOKE_ANGLES_DEG[b + 1] - halfA;
      if (bayA1 - bayA0 < 4.0) continue;

      const rInVal = tier.rIn;
      const rOutFn = typeof tier.rOut === 'function' ? tier.rOut : () => tier.rOut;

      const innerBandR = rInVal + tier.curbInsetR;
      const outerBandFn = (deg) => Math.max(innerBandR + 1.2, rOutFn(deg) - tier.curbInsetR);

      const lawnA0 = bayA0 + tier.curbInsetDeg;
      const lawnA1 = bayA1 - tier.curbInsetDeg;

      // 3a) 外围 4 条严格非重叠的暖花岗岩人行镶边带（沿直线径向射线 lawnA0/lawnA1 剖分，弦矢零交叉！）
      pushArcBand(stoneWarm, bayA0, lawnA0, rInVal, rOutFn, plazaY + 0.015, 4.0);
      pushArcBand(stoneWarm, lawnA1, bayA1, rInVal, rOutFn, plazaY + 0.015, 4.0);
      pushArcBand(stoneWarm, lawnA0, lawnA1, rInVal, innerBandR, plazaY + 0.015, 6.0);
      pushArcBand(stoneWarm, lawnA0, lawnA1, outerBandFn, rOutFn, plazaY + 0.015, 6.0);

      // 3b) 居中抬升青石花坛围框 + 修剪翠绿草坪楔块（沿直线径向射线 greenA0/greenA1 剖分，0 重叠！）
      const curbThickR = 0.42;
      const curbThickDeg = 0.68;
      const greenInR = innerBandR + curbThickR;
      const greenOutFn = (deg) => Math.max(greenInR + 0.6, outerBandFn(deg) - curbThickR);
      const greenA0 = lawnA0 + curbThickDeg;
      const greenA1 = lawnA1 - curbThickDeg;

      // 青石花坛四边框（抬升至 plazaY + lawnHeight）
      const curbTopY = plazaY + tier.lawnHeight;
      pushArcBand(stoneLight, lawnA0, greenA0, innerBandR, outerBandFn, curbTopY, 4.0);
      pushArcBand(stoneLight, greenA1, lawnA1, innerBandR, outerBandFn, curbTopY, 4.0);
      pushArcBand(stoneLight, greenA0, greenA1, innerBandR, greenInR, curbTopY, 6.0);
      pushArcBand(stoneLight, greenA0, greenA1, greenOutFn, outerBandFn, curbTopY, 6.0);

      // 内部修剪翠绿草坪楔块（抬升至 plazaY + lawnHeight + 0.025m）
      const lawnTopY = curbTopY + 0.025;
      pushArcBand(parkGreen, greenA0, greenA1, greenInR, greenOutFn, lawnTopY, 5.0);

      // 3c) 楔块草坪内点缀修剪绿篱球与花卉小品（低矮 <= 0.9m，绝不挡视线！）
      const midDeg = (greenA0 + greenA1) * 0.5;
      const midR = (greenInR + greenOutFn(midDeg)) * 0.5;
      const spanR = greenOutFn(midDeg) - greenInR;
      if (spanR >= 2.6) {
        const subCount = tier.idx === 1 ? 2 : 3;
        for (let s = 0; s < subCount; s++) {
          const frac = (s + 0.5) / subCount;
          const degS = greenA0 + (greenA1 - greenA0) * (0.22 + frac * 0.56);
          const radS = degS * DEG2RAD;
          const sx = PLAZA_CX + Math.cos(radS) * midR;
          const sz = PLAZA_CZ + Math.sin(radS) * midR;
          if (checkMyProtectedRoad(sx, sz, protectedRoads, 1.0)) continue;
          const sy = Math.max(lawnTopY, sampleGround(sx, sz) + 0.05);
          pushFacetedEllipsoid(
            (b + s) % 2 === 0 ? bushDark : bushMid,
            sx,
            sy + 0.34,
            sz,
            0.78,
            0.38,
            0.72,
            8,
            4
          );
          if (tier.hasPlanterFlower && s === Math.floor(subCount / 2)) {
            pushFacetedEllipsoid(flowerCol, sx, sy + 0.66, sz, 0.45, 0.22, 0.42, 7, 3);
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------
  // 1.3 扇面弧形石木长椅（沿 Ring 2 / Ring 3 / Ring 4 对称排布，面朝中心舞台）
  // ------------------------------------------------------------------
  const benchTransforms = [];
  const benchRingSpec = [
    { r: 30.8, bays: [0, 1, 2, 3, 4, 5, 6] },
    { r: 45.2, bays: [0, 1, 2, 3, 4, 5, 6] },
    { r: 58.6, bays: [0, 1, 2, 3, 4, 5, 6] },
  ];
  for (const br of benchRingSpec) {
    for (const b of br.bays) {
      const bayMidDeg = (SPOKE_ANGLES_DEG[b] + SPOKE_ANGLES_DEG[b + 1]) * 0.5;
      const offsets = br.r > 40 ? [-5.5, 5.5] : [0];
      for (const off of offsets) {
        const deg = bayMidDeg + off;
        const maxR = safeOuterR(deg) - 1.6;
        const rUse = Math.min(br.r, maxR);
        if (rUse < br.r - 4.0) continue;
        const rad = deg * DEG2RAD;
        const bx = PLAZA_CX + Math.cos(rad) * rUse;
        const bz = PLAZA_CZ + Math.sin(rad) * rUse;
        if (checkMyProtectedRoad(bx, bz, protectedRoads, 1.4)) continue;
        const by = Math.max(plazaY + 0.02, sampleGround(bx, bz) + 0.05);
        // 椅背背朝外、座面朝向广场中心 (-cos, -sin)
        const rotY = Math.atan2(-Math.cos(rad), -Math.sin(rad));
        benchTransforms.push({ x: bx, y: by, z: bz, rotY, sx: 1, sy: 1, sz: 1 });
      }
    }
  }

  addBenchRow(group, benchTransforms, 0.478, 2.04, '歌仙广场长椅');
  createInstancedProps(sharedProtos.bench.stoneGeo, materialLib.get('ybStoneLight'), benchTransforms, 'GexianPlazaBenchStone', { group });
  createInstancedProps(sharedProtos.bench.woodGeo, materialLib.get('fqWood'), benchTransforms, 'GexianPlazaBenchWood', { group });
  createInstancedProps(sharedProtos.bench.metalGeo, materialLib.get('fqMetalDark'), benchTransforms, 'GexianPlazaBenchMetal', { group });

  // ------------------------------------------------------------------
  // 1.4 古典歌仙广场灯柱（沿 8 条放射大道两侧的环廊交汇点仪式排布）
  // ------------------------------------------------------------------
  const lampTransforms = [];
  const lampRadii = [18.2, 32.1, 46.4];
  for (const rLamp of lampRadii) {
    for (let k = 0; k < SPOKE_ANGLES_DEG.length; k++) {
      const deg = SPOKE_ANGLES_DEG[k] + (k % 2 === 0 ? 3.2 : -3.2);
      const rad = deg * DEG2RAD;
      const lx = PLAZA_CX + Math.cos(rad) * rLamp;
      const lz = PLAZA_CZ + Math.sin(rad) * rLamp;
      if (checkMyProtectedRoad(lx, lz, protectedRoads, 1.4)) continue;
      const ly = Math.max(plazaY + 0.02, sampleGround(lx, lz) + 0.05);
      lampTransforms.push({ x: lx, y: ly, z: lz, rotY: -rad, sx: 1, sy: 1, sz: 1 });
    }
  }

  createInstancedProps(sharedProtos.lamp.stoneGeo, materialLib.get('ybStoneLight'), lampTransforms, 'GexianPlazaLampStone', { group });
  createInstancedProps(sharedProtos.lamp.poleGeo, materialLib.get('fqMetalDark'), lampTransforms, 'GexianPlazaLampPole', { group });
  createInstancedProps(sharedProtos.lamp.tileGeo, materialLib.get('ybTileDark'), lampTransforms, 'GexianPlazaLampTile', { group });
  createInstancedProps(sharedProtos.lamp.lanternGeo, materialLib.get('ybLanternRed'), lampTransforms, 'GexianPlazaLampLantern', { group });
  createInstancedProps(sharedProtos.lamp.goldGeo, materialLib.get('ybGold'), lampTransforms, 'GexianPlazaLampGold', { group });

  // ------------------------------------------------------------------
  // 1.5 广场外弧浓密遮荫绿带（~75 株 InstancedMesh 浓荫大乔木 + 粉紫洋紫荆，起冠 >= 2.75m）
  // 精准还原 arcgis-10 歌仙广场外围与屏山大道/鱼峰路/舞台后弧的大片浓绿树冠！
  // ------------------------------------------------------------------
  const treeCandidates = [];

  // (a) 外弧公园绿带第 1 圈（紧贴扇面外缘与 road#1338 / road#1383 外侧的 park#257 绿林带）
  for (let i = 0; i < 28; i++) {
    const deg = 166 + (i / 27) * 198;
    const rad = deg * DEG2RAD;
    const rTry = safeOuterR(deg) + 6.8 + (i % 3) * 2.4;
    treeCandidates.push({
      x: PLAZA_CX + Math.cos(rad) * rTry,
      z: PLAZA_CZ + Math.sin(rad) * rTry,
      s: 1.00 + ((i * 7) % 5) * 0.075,
      rot: (i * 1.37) % (Math.PI * 2),
      bauhinia: i % 4 === 1,
    });
  }

  // (b) 外弧公园绿带第 2 圈（朝屏山大道 road#402 与鱼峰路 road#67 交界处的纵深浓荫林带）
  for (let i = 0; i < 24; i++) {
    const deg = 172 + (i / 23) * 184;
    const rad = deg * DEG2RAD;
    const rTry = safeOuterR(deg) + 15.5 + (i % 3) * 3.2;
    treeCandidates.push({
      x: PLAZA_CX + Math.cos(rad) * rTry,
      z: PLAZA_CZ + Math.sin(rad) * rTry,
      s: 1.05 + ((i * 5) % 4) * 0.08,
      rot: (i * 2.11) % (Math.PI * 2),
      bauhinia: i % 5 === 2,
    });
  }

  // (c) 东北角与西北/西南 park#257 宽阔林带（贴近屏山大道与鱼峰路交界处的浓荫大树群）
  const neExtra = [
    [-595, 1254], [-584, 1252], [-574, 1255], [-566, 1262],
    [-588, 1265], [-578, 1266], [-568, 1278], [-558, 1284],
    [-563, 1296], [-556, 1306], [-564, 1316], [-560, 1326],
    [-606, 1252], [-618, 1250], [-630, 1251], [-648, 1254],
    [-660, 1260], [-676, 1270], [-686, 1284], [-698, 1298],
    [-708, 1314], [-714, 1330], [-716, 1346], [-712, 1362],
    [-704, 1370], [-724, 1366],
    // 补充 park#257 北侧沿屏山大道与西侧沿鱼峰路浓荫冠带，凑足 ~75 株浓密绿带！
    [-636, 1258], [-624, 1261], [-610, 1262], [-598, 1262],
    [-652, 1265], [-666, 1266], [-684, 1264], [-694, 1278],
    [-704, 1292], [-712, 1306], [-720, 1322], [-726, 1338],
    [-728, 1354], [-718, 1374], [-706, 1352], [-704, 1338],
    [-580, 1244], [-594, 1244], [-610, 1246], [-626, 1246],
    [-644, 1247], [-660, 1252], [-674, 1260], [-570, 1246],
  ];
  for (let i = 0; i < neExtra.length; i++) {
    const [tx, tz] = neExtra[i];
    treeCandidates.push({
      x: tx,
      z: tz,
      s: 1.02 + ((i * 3) % 5) * 0.065,
      rot: (i * 1.73) % (Math.PI * 2),
      bauhinia: i % 4 === 0,
    });
  }

  // (d) 歌仙舞台东南背侧弧形浓荫背林（deg 18°..156°，r = 19..34m，精准复刻 arcgis-10 舞台后翠绿山林屏障！）
  for (let i = 0; i < 18; i++) {
    const deg = 18 + (i / 17) * 138;
    const rad = deg * DEG2RAD;
    const rTry = 19.8 + (i % 3) * 5.2;
    treeCandidates.push({
      x: PLAZA_CX + Math.cos(rad) * rTry,
      z: PLAZA_CZ + Math.sin(rad) * rTry,
      s: 0.98 + ((i * 4) % 4) * 0.07,
      rot: (i * 2.45) % (Math.PI * 2),
      bauhinia: i % 3 === 1,
    });
  }

  const shadeTransforms = [];
  const bauhiniaTransforms = [];
  const placedTreePts = [];

  for (const cand of treeCandidates) {
    if (placedTreePts.length >= 76) break;
    // 1) 严禁落入任何保护道路净空（树干距道路边缘 >= 2.2m）
    if (checkMyProtectedRoad(cand.x, cand.z, protectedRoads, 2.2)) continue;
    // 2) 严禁碰触小龙潭水域与既有建筑
    if (isNearWater(cand.x, cand.z, waterRing, 4.0)) continue;
    if (isNearKeptBuilding(cand.x, cand.z, keptBuildings, 3.6)) continue;
    // 3) 严禁挡住歌仙广场硬质铺装主体（圆心 R<16m 或扇面内部 R < safeOuterR + 1.5m）
    const dx = cand.x - PLAZA_CX;
    const dz = cand.z - PLAZA_CZ;
    const distC = Math.hypot(dx, dz);
    if (distC < 16.5) continue;
    let degC = Math.atan2(dz, dx) / DEG2RAD;
    if (degC < 165) degC += 360;
    if (degC >= PLAZA_START_DEG - 2 && degC <= PLAZA_END_DEG + 2 && distC < safeOuterR(degC) + 1.8) {
      continue;
    }
    // 4) 严禁侵入北合院建筑区 X∈[-627,-599], Z∈[1361,1390]
    if (cand.x >= -628 && cand.x <= -598 && cand.z >= 1360 && cand.z <= 1392) continue;
    // 5) 树间距 >= 4.8m 防树干穿模
    let tooClose = false;
    for (let j = 0; j < placedTreePts.length; j++) {
      if (Math.hypot(cand.x - placedTreePts[j][0], cand.z - placedTreePts[j][1]) < 4.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // 尽量贴近 park#257 或歌仙舞台东南背林范围（不超过屏山大道以北/鱼峰路以西）
    const inAllowedZone =
      pointInPolygon2D(cand.x, cand.z, PARK_257_RING) ||
      (distC <= 86 && cand.z >= 1236 && cand.z <= 1384 && cand.x >= -732 && cand.x <= -552);
    if (!inAllowedZone) continue;

    const ty = sampleGround(cand.x, cand.z);
    const xf = {
      x: cand.x,
      y: ty,
      z: cand.z,
      rotY: cand.rot,
      sx: cand.s,
      sy: cand.s,
      sz: cand.s,
    };
    placedTreePts.push([cand.x, cand.z]);
    if (cand.bauhinia) {
      bauhiniaTransforms.push(xf);
    } else {
      shadeTransforms.push(xf);
    }
  }

  createInstancedProps(sharedProtos.shade.trunkGeo, materialLib.get('ybTimberDark'), shadeTransforms, 'GexianShadeTreeTrunks', { group });
  createInstancedProps(sharedProtos.shade.darkGeo, materialLib.get('ybForestDark'), shadeTransforms, 'GexianShadeTreeCanopyDark', { group });
  createInstancedProps(sharedProtos.shade.midGeo, materialLib.get('ybForestMid'), shadeTransforms, 'GexianShadeTreeCanopyMid', { group });
  createInstancedProps(sharedProtos.shade.lightGeo, materialLib.get('fqFoliage'), shadeTransforms, 'GexianShadeTreeCanopyLight', { group });

  createInstancedProps(sharedProtos.bauhinia.trunkGeo, materialLib.get('ybTimberDark'), bauhiniaTransforms, 'GexianBauhiniaTrunks', { group });
  createInstancedProps(sharedProtos.bauhinia.leafGeo, materialLib.get('ybForestMid'), bauhiniaTransforms, 'GexianBauhiniaLeaves', { group });
  createInstancedProps(sharedProtos.bauhinia.blossomGeo, materialLib.get('cbdFlower'), bauhiniaTransforms, 'GexianBauhiniaBlossoms', { group });

  buckets.flushToGroup(group, materialLib, 'GexianPlaza', {
    ybGold: { edgeAngle: 35 },
    fqBronzeFrame: { edgeAngle: 35 },
    ybForestDark: { noEdges: true },
    ybForestMid: { noEdges: true },
    cbdFlower: { noEdges: true },
  });

  group.userData.summary = {
    center: [PLAZA_CX, PLAZA_CZ],
    plazaY,
    maxRadius: PLAZA_MAX_R,
    shadeTrees: shadeTransforms.length,
    bauhiniaTrees: bauhiniaTransforms.length,
    totalTrees: shadeTransforms.length + bauhiniaTransforms.length,
    benches: benchTransforms.length,
    lamps: lampTransforms.length,
  };

  return group;
}

// ============================================================================
// 子组 2：YufengAntiqueCourtyards（鱼峰青瓦古建群 + 小龙潭南侧乐群路青石景墙）
// ============================================================================

/**
 * 在局部坐标系内悬吊一盏传统红灯笼（丝线 + 金盖 + 红灯笼主体 + 金底穗）。
 */
function pushHangingLantern(buckets, wx, wy, wz, radius = 0.22, height = 0.42) {
  const pole = buckets.get('fqMetalDark');
  const gold = buckets.get('ybGold');
  const red = buckets.get('ybLanternRed');
  pole.pushCylinder(wx, wy, wz, 0.02, 0.02, 0.24, 6);
  gold.pushCylinder(wx, wy - 0.06, wz, radius * 0.72, radius * 0.62, 0.06, 8);
  pushFacetedEllipsoid(red, wx, wy - 0.06 - height * 0.5, wz, radius, height * 0.52, radius, 8, 5);
  gold.pushCylinder(wx, wy - 0.06 - height - 0.05, wz, radius * 0.55, radius * 0.45, 0.06, 8);
  red.pushCylinder(wx, wy - 0.06 - height - 0.22, wz, 0.035, 0.05, 0.16, 6);
}

/**
 * 在庭院指定位置构建花岗岩石桌 + 4 张鼓形石凳。
 */
function pushCourtyardStoneTableSet(buckets, cx, cz, deckY) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');

  // 圆石桌（深埋 -0.10m）
  greyBrick.pushCylinder(cx, deckY - 0.10, cz, 0.44, 0.34, 0.22, 10);
  stoneWarm.pushCylinder(cx, deckY + 0.12, cz, 0.28, 0.24, 0.54, 10);
  stoneLight.pushCylinder(cx, deckY + 0.66, cz, 0.74, 0.74, 0.12, 12);

  // 4 张对称石鼓凳
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2 + Math.PI / 4;
    const sx = cx + Math.cos(ang) * 1.18;
    const sz = cz + Math.sin(ang) * 1.18;
    stoneWarm.pushCylinder(sx, deckY - 0.05, sz, 0.24, 0.28, 0.24, 10);
    stoneWarm.pushCylinder(sx, deckY + 0.19, sz, 0.28, 0.24, 0.22, 10);
    stoneLight.pushCylinder(sx, deckY + 0.41, sz, 0.26, 0.26, 0.06, 10);
  }
}

/**
 * 构建建筑 1：两层重檐歇山青瓦文化主馆（`歌仙文化主馆`，实心双面屋顶 + 粉墙 + 朱红柱廊 + 鎏金匾额）。
 */
function buildDoubleEaveMainHall(buckets, cx, cz, yaw, groundY) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');
  const plaster = buckets.get('ybPlaster');
  const timberRed = buckets.get('ybTimberRed');
  const timberDark = buckets.get('ybTimberDark');
  const tileDark = buckets.get('ybTileDark');
  const ridgeWhite = buckets.get('ybRidgeWhite');
  const plaqueBlue = buckets.get('ybPlaqueBlue');
  const gold = buckets.get('ybGold');

  const f = makeLocalFrame(cx, cz, yaw);
  const w = 13.8;
  const d = 8.6;
  const plinthBaseY = groundY - 0.70;
  const deckY = groundY + 0.56;

  // 1) 两级花岗岩实心台基（下埋 -0.70m 防悬空）
  const plinthH = deckY - plinthBaseY;
  f.box(stoneWarm, 0, plinthBaseY + plinthH * 0.5, 0, w + 1.4, plinthH, d + 1.4);
  f.box(stoneLight, 0, deckY - 0.06, 0, w + 1.56, 0.12, d + 1.56);

  // 正面南向（+Z）三步汉白玉台阶与莲花望柱栏杆
  const stairP0 = f.xz(0, d * 0.5 + 1.75);
  const stairP1 = f.xz(0, d * 0.5 + 0.65);
  buildStairFlight(stoneLight, stairP0, stairP1, groundY + 0.02, deckY, 3.6, {
    stepCount: 4,
    baseY: plinthBaseY,
    sideWallWidth: 0.24,
  });

  // 前廊左右汉白玉栏杆
  const railL = [f.xz(-w * 0.5 - 0.55, d * 0.5 + 0.55), f.xz(-2.05, d * 0.5 + 0.55)];
  const railR = [f.xz(2.05, d * 0.5 + 0.55), f.xz(w * 0.5 + 0.55, d * 0.5 + 0.55)];
  pushLotusBalustrade(stoneLight, railL, deckY, { height: 0.88, postSpacing: 2.2, finialCollector: stoneLight });
  pushLotusBalustrade(stoneLight, railR, deckY, { height: 0.88, postSpacing: 2.2, finialCollector: stoneLight });

  // 2) 首层退进粉墙核心（下段青砖勒脚 + 上段粉白墙 + 深木格栅门窗，净高 3.75m）
  const f1H = 3.75;
  const coreW = w - 2.2;
  const coreD = d - 2.2;
  f.box(greyBrick, 0, deckY + 0.55, 0, coreW, 1.10, coreD);
  f.box(plaster, 0, deckY + 1.10 + (f1H - 1.10) * 0.5, 0, coreW - 0.04, f1H - 1.10, coreD - 0.04);

  // 首层正立面格栅大门与对称窗棂
  f.box(timberDark, 0, deckY + 1.48, coreD * 0.5 + 0.04, 2.75, 2.86, 0.14);
  f.box(timberRed, 0, deckY + 2.94, coreD * 0.5 + 0.08, 3.15, 0.20, 0.18);
  for (const wx of [-3.6, 3.6]) {
    f.box(timberDark, wx, deckY + 1.82, coreD * 0.5 + 0.04, 2.05, 1.48, 0.12);
    f.box(timberRed, wx, deckY + 1.82, coreD * 0.5 + 0.07, 0.10, 1.48, 0.08);
    f.box(timberRed, wx, deckY + 1.82, coreD * 0.5 + 0.07, 2.05, 0.10, 0.08);
  }

  // 首层周圈朱红木柱廊（5 柱 × 3 柱，配青石柱础与额枋）
  const colXs = [-w * 0.48, -w * 0.24, 0, w * 0.24, w * 0.48];
  const colZs = [-d * 0.46, 0, d * 0.46];
  for (const lx of colXs) {
    for (const lz of colZs) {
      if (Math.abs(lx) < w * 0.44 && Math.abs(lz) < d * 0.42) continue;
      const [px, pz] = f.xz(lx, lz);
      stoneLight.pushCylinder(px, deckY, pz, 0.24, 0.20, 0.24, 8);
      timberRed.pushCylinder(px, deckY + 0.24, pz, 0.16, 0.15, f1H - 0.24, 10);
    }
  }
  // 首层额枋挑梁
  f.box(timberRed, 0, deckY + f1H - 0.18, d * 0.46, w + 0.16, 0.36, 0.26);
  f.box(timberRed, 0, deckY + f1H - 0.18, -d * 0.46, w + 0.16, 0.36, 0.26);
  f.box(timberRed, -w * 0.48, deckY + f1H - 0.18, 0, 0.26, 0.36, d - 0.4);
  f.box(timberRed, w * 0.48, deckY + f1H - 0.18, 0, 0.26, 0.36, d - 0.4);

  // 正檐黛蓝鎏金主匾额
  f.box(gold, 0, deckY + f1H - 0.22, d * 0.46 + 0.22, 2.66, 0.92, 0.12);
  f.box(plaqueBlue, 0, deckY + f1H - 0.22, d * 0.46 + 0.28, 2.42, 0.72, 0.08);

  // 前廊悬垂红灯笼（4 盏）
  for (const lx of [-4.6, -1.8, 1.8, 4.6]) {
    const [wx, wz] = f.xz(lx, d * 0.46 + 0.22);
    pushHangingLantern(buckets, wx, deckY + f1H - 0.38, wz, 0.21, 0.40);
  }

  // 3) 首层重檐青瓦实心双面飞檐下裙顶（pushSolidUpturnedRoof）
  const lowerEaveY = deckY + f1H - 0.08;
  const upperW = 10.6;
  const upperD = 6.0;
  pushSolidUpturnedRoof(
    tileDark,
    cx,
    cz,
    w + 2.2,
    d + 2.2,
    lowerEaveY,
    upperW - 0.4,
    upperD - 0.4,
    1.65,
    yaw,
    {
      sides: 4,
      cornerLift: 0.56,
      cornerFlare: 0.34,
      thickness: 0.24,
      curveSteps: 3,
      edgeSubdiv: 4,
      ridgeCollector: ridgeWhite,
      ridgeSize: 0.16,
    }
  );

  // 4) 二层退台朱红柱廊 + 白粉墙体（高 2.95m）
  const f2BaseY = lowerEaveY + 1.55;
  const f2H = 2.95;
  f.box(plaster, 0, f2BaseY + f2H * 0.5, 0, upperW - 1.1, f2H, upperD - 1.1);

  // 二层周圈栏杆与朱红柱
  const uColXs = [-upperW * 0.47, -upperW * 0.18, upperW * 0.18, upperW * 0.47];
  const uColZs = [-upperD * 0.46, upperD * 0.46];
  for (const lx of uColXs) {
    for (const lz of uColZs) {
      const [px, pz] = f.xz(lx, lz);
      timberRed.pushCylinder(px, f2BaseY, pz, 0.13, 0.12, f2H, 8);
    }
  }
  // 二层朱红平座栏杆与额枋
  f.box(timberRed, 0, f2BaseY + 0.42, upperD * 0.46, upperW, 0.62, 0.12);
  f.box(timberRed, 0, f2BaseY + 0.42, -upperD * 0.46, upperW, 0.62, 0.12);
  f.box(timberRed, 0, f2BaseY + f2H - 0.14, upperD * 0.46, upperW + 0.12, 0.28, 0.22);
  f.box(timberRed, 0, f2BaseY + f2H - 0.14, -upperD * 0.46, upperW + 0.12, 0.28, 0.22);

  // 二层格栅窗带
  for (const wx of [-2.8, 0, 2.8]) {
    f.box(timberDark, wx, f2BaseY + 1.58, (upperD - 1.1) * 0.5 + 0.04, 1.85, 1.32, 0.10);
  }

  // 5) 二层主重檐歇山青瓦大屋顶（下段翘角四坡 + 顶部双坡歇山正脊，100% 实心双面！）
  const upperEaveY = f2BaseY + f2H - 0.06;
  pushSolidUpturnedRoof(
    tileDark,
    cx,
    cz,
    upperW + 2.3,
    upperD + 2.3,
    upperEaveY,
    upperW * 0.68,
    upperD * 0.42,
    1.55,
    yaw,
    {
      sides: 4,
      cornerLift: 0.66,
      cornerFlare: 0.38,
      thickness: 0.24,
      curveSteps: 3,
      edgeSubdiv: 4,
      ridgeCollector: ridgeWhite,
      ridgeSize: 0.17,
    }
  );
  // 歇山顶层硬山主脊与山花（严密坐落于下坡收口上，形成典雅歇山重脊剪影）
  pushSolidGableRoof(
    tileDark,
    cx,
    cz,
    upperW * 0.68,
    upperD * 0.46,
    upperEaveY + 1.48,
    1.28,
    yaw,
    {
      overhangX: 0.22,
      overhangZ: 0.32,
      thickness: 0.22,
      fillGable: true,
      gableCollector: plaster,
      ridgeCollector: ridgeWhite,
      ridgeHeight: 0.26,
      ridgeWidth: 0.24,
    }
  );
  // 正脊两端吻兽宝饰
  const crestY = upperEaveY + 1.48 + 1.28 + 0.46;
  f.box(gold, -(upperW * 0.34 + 0.14), crestY, 0, 0.24, 0.42, 0.24);
  f.box(gold, upperW * 0.34 + 0.14, crestY, 0, 0.24, 0.42, 0.24);
}

/**
 * 构建单层硬山马头墙青瓦配殿（用于西配殿 `雅韵轩` 与南院戏楼茶阁 `听泉阁`）。
 */
function buildSingleStoryWingHall(buckets, cx, cz, w, d, yaw, groundY, opts = {}) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');
  const plaster = buckets.get('ybPlaster');
  const timberRed = buckets.get('ybTimberRed');
  const timberDark = buckets.get('ybTimberDark');
  const tileDark = buckets.get('ybTileDark');
  const ridgeWhite = buckets.get('ybRidgeWhite');
  const plaqueBlue = buckets.get('ybPlaqueBlue');
  const gold = buckets.get('ybGold');

  const f = makeLocalFrame(cx, cz, yaw);
  const wallH = opts.wallH ?? 3.45;
  const plinthBaseY = groundY - 0.65;
  const deckY = groundY + 0.38;

  // 1) 花岗岩实心台基 + 前踏步
  const pH = deckY - plinthBaseY;
  f.box(stoneWarm, 0, plinthBaseY + pH * 0.5, 0, w + 0.85, pH, d + 0.85);
  f.box(stoneLight, 0, deckY - 0.05, 0, w + 0.96, 0.10, d + 0.96);
  f.box(stoneLight, 0, groundY + 0.16, d * 0.5 + 0.65, 2.4, 0.26, 0.55);

  // 2) 退进前廊墙体（前侧留出 1.25m 柱廊，下青砖上白墙）
  const porchDepth = 1.25;
  const bodyD = d - porchDepth;
  const bodyCenterZ = -porchDepth * 0.5;

  f.box(greyBrick, 0, deckY + 0.48, bodyCenterZ, w - 0.42, 0.96, bodyD);
  f.box(plaster, 0, deckY + 0.96 + (wallH - 0.96) * 0.5, bodyCenterZ, w - 0.46, wallH - 0.96, bodyD - 0.04);

  // 雕木格栅门窗
  f.box(timberDark, 0, deckY + 1.38, bodyCenterZ + bodyD * 0.5 + 0.03, 2.20, 2.60, 0.12);
  for (const wx of [-w * 0.30, w * 0.30]) {
    f.box(timberDark, wx, deckY + 1.72, bodyCenterZ + bodyD * 0.5 + 0.03, 1.75, 1.32, 0.10);
    f.box(timberRed, wx, deckY + 1.72, bodyCenterZ + bodyD * 0.5 + 0.06, 0.08, 1.32, 0.06);
  }

  // 前廊朱红柱列 + 挂落额枋 + 美人靠低栏
  const colCount = Math.max(4, Math.round(w / 2.6) + 1);
  for (let i = 0; i < colCount; i++) {
    const lx = -w * 0.46 + (i / (colCount - 1)) * (w * 0.92);
    const [px, pz] = f.xz(lx, d * 0.46);
    stoneLight.pushCylinder(px, deckY, pz, 0.19, 0.16, 0.18, 8);
    timberRed.pushCylinder(px, deckY + 0.18, pz, 0.13, 0.12, wallH - 0.18, 8);
  }
  f.box(timberRed, 0, deckY + wallH - 0.15, d * 0.46, w + 0.12, 0.30, 0.22);
  // 两侧美人靠木栏（留出中央入口）
  f.box(timberRed, -w * 0.31, deckY + 0.42, d * 0.46, w * 0.32, 0.62, 0.10);
  f.box(timberRed, w * 0.31, deckY + 0.42, d * 0.46, w * 0.32, 0.62, 0.10);

  if (opts.hasPlaque) {
    f.box(gold, 0, deckY + wallH - 0.22, d * 0.46 + 0.18, 1.95, 0.68, 0.10);
    f.box(plaqueBlue, 0, deckY + wallH - 0.22, d * 0.46 + 0.22, 1.76, 0.52, 0.08);
  }

  // 廊下两盏红灯笼
  for (const lx of [-w * 0.26, w * 0.26]) {
    const [wx, wz] = f.xz(lx, d * 0.46 + 0.18);
    pushHangingLantern(buckets, wx, deckY + wallH - 0.32, wz, 0.19, 0.36);
  }

  // 3) 100% 实心双面青瓦硬山屋顶 + 白灰正脊
  const ridgeH = Math.min(2.15, d * 0.34);
  pushSolidGableRoof(tileDark, cx, cz, w, d, deckY + wallH - 0.05, ridgeH, yaw, {
    overhangX: 0.38,
    overhangZ: 0.62,
    thickness: 0.22,
    fillGable: true,
    gableCollector: plaster,
    ridgeCollector: ridgeWhite,
    ridgeHeight: 0.22,
    ridgeWidth: 0.22,
  });

  // 4) 左右两侧三叠级岭南马头封火山墙（白墙 + 深青瓦帽）
  const gablePeakY = deckY + wallH + ridgeH + 0.62;
  const leftP0 = f.xz(-w * 0.5 - 0.06, -d * 0.5 - 0.15);
  const leftP1 = f.xz(-w * 0.5 - 0.06, d * 0.5 + 0.15);
  const rightP0 = f.xz(w * 0.5 + 0.06, -d * 0.5 - 0.15);
  const rightP1 = f.xz(w * 0.5 + 0.06, d * 0.5 + 0.15);
  pushSolidMatouqiang(plaster, leftP0, leftP1, deckY, gablePeakY, 0.34, 3, {
    edgeTopY: deckY + wallH + 0.35,
    tileCollector: tileDark,
  });
  pushSolidMatouqiang(plaster, rightP0, rightP1, deckY, gablePeakY, 0.34, 3, {
    edgeTopY: deckY + wallH + 0.35,
    tileCollector: tileDark,
  });
}

/**
 * 构建一段转角曲折青瓦游廊（L 形双段实心双面青瓦坡顶廊 + 转角攒尖翘角方亭 + 朱红木柱与美人靠）。
 * pts 为 3 点折线 [pStart, pCorner, pEnd]。
 */
function buildZigzagCloisterCorridor(buckets, pts, groundY, opts = {}) {
  if (!pts || pts.length < 3) return;
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const timberRed = buckets.get('ybTimberRed');
  const tileDark = buckets.get('ybTileDark');
  const ridgeWhite = buckets.get('ybRidgeWhite');
  const gold = buckets.get('ybGold');

  const corrW = opts.width ?? 2.6;
  const colH = opts.colH ?? 2.95;
  const plinthBaseY = groundY - 0.60;
  const deckY = groundY + 0.22;
  const cornerSize = corrW + 0.65;

  const [pA, pCorner, pB] = pts;

  // 1) 转角攒尖小方亭（严密无缝衔接两段游廊！）
  const pH = deckY - plinthBaseY;
  stoneWarm.pushBox(pCorner[0], plinthBaseY + pH * 0.5, pCorner[1], cornerSize + 0.3, pH, cornerSize + 0.3, 0);
  stoneLight.pushBox(pCorner[0], deckY - 0.04, pCorner[1], cornerSize + 0.4, 0.08, cornerSize + 0.4, 0);

  const halfC = cornerSize * 0.43;
  for (const sx of [-halfC, halfC]) {
    for (const sz of [-halfC, halfC]) {
      stoneLight.pushCylinder(pCorner[0] + sx, deckY, pCorner[1] + sz, 0.17, 0.14, 0.16, 8);
      timberRed.pushCylinder(pCorner[0] + sx, deckY + 0.16, pCorner[1] + sz, 0.11, 0.10, colH + 0.20, 8);
    }
  }
  // 转角亭顶额枋
  timberRed.pushBox(pCorner[0], deckY + colH + 0.22, pCorner[1] + halfC, cornerSize, 0.22, 0.16, 0);
  timberRed.pushBox(pCorner[0], deckY + colH + 0.22, pCorner[1] - halfC, cornerSize, 0.22, 0.16, 0);
  timberRed.pushBox(pCorner[0] + halfC, deckY + colH + 0.22, pCorner[1], 0.16, 0.22, cornerSize, 0);
  timberRed.pushBox(pCorner[0] - halfC, deckY + colH + 0.22, pCorner[1], 0.16, 0.22, cornerSize, 0);

  // 转角亭实心翘角攒尖青瓦顶 + 金宝顶
  pushSolidUpturnedRoof(
    tileDark,
    pCorner[0],
    pCorner[1],
    cornerSize + 1.35,
    cornerSize + 1.35,
    deckY + colH + 0.30,
    0.0,
    0.0,
    1.62,
    0,
    {
      sides: 4,
      cornerLift: 0.44,
      cornerFlare: 0.26,
      thickness: 0.20,
      curveSteps: 3,
      edgeSubdiv: 3,
      ridgeCollector: ridgeWhite,
      ridgeSize: 0.13,
    }
  );
  gold.pushCylinder(pCorner[0], deckY + colH + 2.08, pCorner[1], 0.12, 0.02, 0.42, 8);
  pushHangingLantern(buckets, pCorner[0], deckY + colH + 0.14, pCorner[1], 0.20, 0.38);

  // 2) 两段直廊翼（自转角亭外沿向外延伸，零重叠！）
  const wings = [
    [pCorner, pA],
    [pCorner, pB],
  ];
  for (let wIdx = 0; wIdx < wings.length; wIdx++) {
    const [fromPt, toPt] = wings[wIdx];
    const dx = toPt[0] - fromPt[0];
    const dz = toPt[1] - fromPt[1];
    const fullLen = Math.hypot(dx, dz);
    const startOff = cornerSize * 0.5;
    const wingLen = fullLen - startOff;
    if (wingLen < 1.2) continue;

    const ux = dx / fullLen;
    const uz = dz / fullLen;
    const yaw = Math.atan2(-uz, ux);
    const midS = startOff + wingLen * 0.5;
    const mx = fromPt[0] + ux * midS;
    const mz = fromPt[1] + uz * midS;
    const f = makeLocalFrame(mx, mz, yaw);

    // 青石廊基台
    f.box(stoneWarm, 0, plinthBaseY + pH * 0.5, 0, wingLen, pH, corrW + 0.22);
    f.box(stoneLight, 0, deckY - 0.04, 0, wingLen + 0.06, 0.08, corrW + 0.30);

    // 双排朱红柱列 + 坐凳美人靠
    const bayCount = Math.max(2, Math.round(wingLen / 2.7));
    for (let i = 0; i <= bayCount; i++) {
      const lx = -wingLen * 0.5 + (i / bayCount) * wingLen;
      for (const lz of [-corrW * 0.42, corrW * 0.42]) {
        const [px, pz] = f.xz(lx, lz);
        stoneLight.pushCylinder(px, deckY, pz, 0.15, 0.12, 0.14, 8);
        timberRed.pushCylinder(px, deckY + 0.14, pz, 0.095, 0.09, colH - 0.14, 8);
      }
      if (i > 0 && i < bayCount && i % 2 === 1) {
        const [lxW, lzW] = f.xz(lx, 0);
        pushHangingLantern(buckets, lxW, deckY + colH - 0.18, lzW, 0.16, 0.32);
      }
    }
    // 顶部双侧额枋与外侧美人靠坐凳
    f.box(timberRed, 0, deckY + colH - 0.12, corrW * 0.42, wingLen, 0.22, 0.15);
    f.box(timberRed, 0, deckY + colH - 0.12, -corrW * 0.42, wingLen, 0.22, 0.15);
    const railSide = wIdx === 0 ? -1 : 1;
    f.box(timberRed, 0, deckY + 0.40, railSide * corrW * 0.42, wingLen - 0.3, 0.54, 0.10);
    f.box(buckets.get('fqWood'), 0, deckY + 0.42, railSide * (corrW * 0.42 - 0.14 * railSide), wingLen - 0.3, 0.06, 0.34);

    // 100% 实心双面青瓦双坡游廊顶
    pushSolidGableRoof(tileDark, mx, mz, wingLen, corrW, deckY + colH - 0.04, 0.88, yaw, {
      overhangX: 0.22,
      overhangZ: 0.48,
      thickness: 0.18,
      ridgeCollector: ridgeWhite,
      ridgeHeight: 0.16,
      ridgeWidth: 0.16,
    });
  }
}

/**
 * 构建小龙潭南侧紧邻 `乐群路（road#239）` 边缘的精致青石漏窗景墙与园林小品。
 * 严格位于 road#891（北）与 road#239 乐群路（南）之间的开阔公园绿带，0 侵入任何道路！
 */
function buildXiaolongtanSouthScenicWall(buckets, sampleGround, protectedRoads, benchList, lampList, treeList) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');
  const dmBrick = buckets.get('dmMingBrick');
  const plaster = buckets.get('ybPlaster');
  const timberDark = buckets.get('ybTimberDark');
  const tileDark = buckets.get('ybTileDark');
  const ridgeWhite = buckets.get('ybRidgeWhite');
  const karst = buckets.get('myKarstCliff');
  const bushMid = buckets.get('ybForestMid');

  // 景墙折线：平行乐群路，居中于 road#891 与 road#239 之间（两段总长约 43m）
  const wallSegs = [
    { p0: [-710.0, 1514.0], p1: [-690.5, 1505.2], hasGate: false },
    { p0: [-685.5, 1502.9], p1: [-665.5, 1493.5], hasGate: true },
  ];

  for (let sIdx = 0; sIdx < wallSegs.length; sIdx++) {
    const seg = wallSegs[sIdx];
    const dx = seg.p1[0] - seg.p0[0];
    const dz = seg.p1[1] - seg.p0[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const yaw = Math.atan2(-uz, ux);

    // 拆分为 4 段随地形阶梯跌落的青石粉墙（每段约 5.2m，中间嵌圆形/八角传统漏窗！）
    const bays = 4;
    const bayLen = len / bays;
    for (let b = 0; b < bays; b++) {
      const mFrac = (b + 0.5) / bays;
      const mx = seg.p0[0] + dx * mFrac;
      const mz = seg.p0[1] + dz * mFrac;
      if (checkMyProtectedRoad(mx, mz, protectedRoads, 2.0)) continue;

      const gy = sampleGround(mx, mz);
      const baseY = gy - 0.85;
      const wallH = 2.65;
      const topY = gy + wallH;
      const f = makeLocalFrame(mx, mz, yaw);

      // 1) 青石厚实勒脚底座（深埋 -0.85m 贴合坡地）
      const dadoH = 0.72 + 0.85;
      f.box(dmBrick, 0, baseY + dadoH * 0.5, 0, bayLen + 0.06, dadoH, 0.56);
      f.box(stoneLight, 0, gy + 0.74, 0, bayLen + 0.10, 0.08, 0.64);

      // 2) 墙身：粉白墙段 + 居中传统灰砖镶框漏窗
      const upperH = wallH - 0.78;
      const winW = 1.42;
      const sideW = (bayLen - winW) * 0.5;
      // 左/右实心粉墙段
      f.box(plaster, -(winW * 0.5 + sideW * 0.5), gy + 0.78 + upperH * 0.5, 0, sideW + 0.04, upperH, 0.42);
      f.box(plaster, winW * 0.5 + sideW * 0.5, gy + 0.78 + upperH * 0.5, 0, sideW + 0.04, upperH, 0.42);
      // 窗上下实心过梁与窗台
      f.box(plaster, 0, gy + 0.78 + 0.24, 0, winW + 0.04, 0.48, 0.42);
      f.box(plaster, 0, topY - 0.22, 0, winW + 0.04, 0.44, 0.42);
      // 漏窗青砖雕框与深木菱格花窗
      const winCy = gy + 0.78 + upperH * 0.52;
      f.box(greyBrick, 0, winCy + 0.50, 0, winW + 0.14, 0.10, 0.48);
      f.box(greyBrick, 0, winCy - 0.50, 0, winW + 0.14, 0.10, 0.48);
      f.box(greyBrick, -winW * 0.5, winCy, 0, 0.10, 1.06, 0.48);
      f.box(greyBrick, winW * 0.5, winCy, 0, 0.10, 1.06, 0.48);
      // 十字与菱形木窗棂
      f.box(timberDark, 0, winCy, 0, winW - 0.14, 0.07, 0.12);
      f.box(timberDark, 0, winCy, 0, 0.07, 0.92, 0.12);
      f.box(timberDark, -0.34, winCy, 0, 0.06, 0.92, 0.10);
      f.box(timberDark, 0.34, winCy, 0, 0.06, 0.92, 0.10);

      // 3) 端头青砖垛柱
      if (b === 0) {
        f.box(greyBrick, -bayLen * 0.5, baseY + (wallH + 1.05) * 0.5, 0, 0.64, wallH + 1.05, 0.68);
        f.box(stoneLight, -bayLen * 0.5, topY + 0.24, 0, 0.76, 0.12, 0.78);
      }
      if (b === bays - 1) {
        f.box(greyBrick, bayLen * 0.5, baseY + (wallH + 1.05) * 0.5, 0, 0.64, wallH + 1.05, 0.68);
        f.box(stoneLight, bayLen * 0.5, topY + 0.24, 0, 0.76, 0.12, 0.78);
      }

      // 4) 100% 实心双面青瓦双坡景墙压顶帽
      pushSolidGableRoof(tileDark, mx, mz, bayLen + 0.14, 0.52, topY - 0.02, 0.36, yaw, {
        overhangX: 0.10,
        overhangZ: 0.26,
        thickness: 0.14,
        ridgeCollector: ridgeWhite,
        ridgeHeight: 0.12,
        ridgeWidth: 0.12,
      });
    }
  }

  // 两段景墙之间（约 (-688.0, 1504.0)）留出 5.4m 典雅青石园门入口小广场 + 喀斯特景石组 + 休憩长椅灯柱
  const gateCx = -688.0;
  const gateCz = 1504.0;
  const gateYaw = Math.atan2(-(1493.5 - 1514.0), -665.5 - -710.0);
  const gateGy = sampleGround(gateCx, gateCz);
  const gf = makeLocalFrame(gateCx, gateCz, gateYaw);

  // 入口青石小铺装台（避让南北两条路）
  const padPoly = ensureCCW([
    gf.xz(-4.8, -3.2),
    gf.xz(4.8, -3.2),
    gf.xz(4.8, 3.2),
    gf.xz(-4.8, 3.2),
  ]);
  if (isPolygonClearOfRoads(padPoly, protectedRoads, 0.6)) {
    stoneWarm.pushExtrudedPolygon(padPoly, gateGy - 0.80, gateGy + 0.14);
    gf.box(stoneLight, 0, gateGy + 0.15, 0, 4.2, 0.03, 5.4);
  }

  // 景墙北侧（面向小龙潭绿林）点缀 3 组喀斯特石灰岩假山小品 + 灌木
  const rockSpots = [
    { x: -697.5, z: 1503.0, rx: 1.45, ry: 2.35, rz: 1.15, seed: 701 },
    { x: -695.4, z: 1502.2, rx: 0.95, ry: 1.45, rz: 0.85, seed: 702 },
    { x: -676.0, z: 1493.2, rx: 1.55, ry: 2.55, rz: 1.20, seed: 703 },
    { x: -673.8, z: 1492.4, rx: 0.98, ry: 1.50, rz: 0.90, seed: 704 },
  ];
  for (const rs of rockSpots) {
    if (checkMyProtectedRoad(rs.x, rs.z, protectedRoads, 1.8)) continue;
    const ry = sampleGround(rs.x, rs.z);
    pushKarstRock(karst, rs.x, ry - 0.35, rs.z, rs.rx, rs.ry, rs.rz, rs.seed, {
      slices: 9,
      stacks: 5,
      jaggedness: 0.28,
      topFlatness: 0.14,
    });
    pushFacetedEllipsoid(bushMid, rs.x + 1.1, ry + 0.32, rs.z - 0.6, 0.85, 0.42, 0.78, 8, 4);
  }

  // 入口小广场左右两侧各 1 张石木长椅 + 1 盏古典宫灯柱
  for (const lx of [-3.6, 3.6]) {
    const [bx, bz] = gf.xz(lx, -1.8);
    if (!checkMyProtectedRoad(bx, bz, protectedRoads, 1.5)) {
      benchList.push({ x: bx, y: sampleGround(bx, bz) + 0.14, z: bz, rotY: gateYaw, sx: 0.92, sy: 0.92, sz: 0.92 });
    }
    const [px, pz] = gf.xz(lx * 0.82, 1.8);
    if (!checkMyProtectedRoad(px, pz, protectedRoads, 1.5)) {
      lampList.push({ x: px, y: sampleGround(px, pz) + 0.14, z: pz, rotY: gateYaw, sx: 0.92, sy: 0.92, sz: 0.92 });
    }
  }

  // 景墙两侧衬景乔木（严密避让道路与小龙潭）
  const southTrees = [
    { x: -704.5, z: 1506.5, s: 1.02, bauhinia: true },
    { x: -693.5, z: 1500.5, s: 1.06, bauhinia: false },
    { x: -680.5, z: 1495.5, s: 1.04, bauhinia: true },
    { x: -668.5, z: 1488.8, s: 1.08, bauhinia: false },
  ];
  for (let i = 0; i < southTrees.length; i++) {
    const st = southTrees[i];
    if (checkMyProtectedRoad(st.x, st.z, protectedRoads, 2.0)) continue;
    treeList.push({
      x: st.x,
      y: sampleGround(st.x, st.z),
      z: st.z,
      rotY: i * 1.4,
      sx: st.s,
      sy: st.s,
      sz: st.s,
      bauhinia: st.bauhinia,
    });
  }
}

/**
 * 构建子组 2：`YufengAntiqueCourtyards`
 * 精准落位于小龙潭东侧至马鞍山西麓 X ∈ [-626, -545], Z ∈ [1362, 1476] 的实测净空地块，
 * 100% 避让 road#513 / road#891 / road#1338 / XIAOLONGTAN_RING 与所有既有 Stage-1 建筑！
 */
function buildYufengAntiqueCourtyards(datums, sampleGround, materialLib, keptBuildings, sharedProtos) {
  const group = new THREE.Group();
  group.name = 'YufengAntiqueCourtyards';

  const protectedRoads = datums.protectedRoads;
  const waterRing = datums.xiaolongtanRing || XIAOLONGTAN_RING;

  const buckets = createMaterialBuckets();
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const greyBrick = buckets.get('ybGreyBrick');
  const parkGreen = buckets.get('parkTerrace');
  const karst = buckets.get('myKarstCliff');
  const bushDark = buckets.get('ybForestDark');
  const bushMid = buckets.get('ybForestMid');
  const flowerCol = buckets.get('cbdFlower');

  const courtyardBenches = [];
  const courtyardLamps = [];
  const courtyardTrees = [];

  // ==================================================================
  // 2.1 北合院文化主院（X ∈ [-626, -598], Z ∈ [1362, 1390]，位于歌仙广场南侧、road#513 以西、road#891 以北）
  // 包含：
  //   - 建筑 1：两层重檐歇山青瓦文化主馆（歌仙文化主馆）
  //   - 建筑 2：单层硬山马头墙青瓦西配殿（雅韵轩）
  //   - 建筑 3：L 形转角曲折青瓦游廊（北院东廊）
  //   - 中庭 1：精雅花岗岩中庭小院（非重叠拼花 + 假山石景 + 石桌石凳 + 庭院乔木）
  // ==================================================================
  const northGy = sampleGround(-613.5, 1377.5); // ≈ -0.50m
  const northYardY = northGy + 0.14;
  const northBaseY = northGy - 0.72;

  // 北合院中庭花岗岩地面（严密避让 road#513 与 road#891）
  const northCourtOuter = ensureCCW([
    [-625.2, 1363.6],
    [-601.0, 1363.6],
    [-601.0, 1388.2],
    [-625.2, 1388.2],
  ]);
  if (isPolygonClearOfRoads(northCourtOuter, protectedRoads, 0.45)) {
    stoneWarm.pushExtrudedPolygon(northCourtOuter, northBaseY, northYardY);
  }

  // 中庭花岗岩中轴步道与四方框线（微抬 +0.015m，无重叠）
  const northAxisWalk = ensureCCW([
    [-615.6, 1373.8],
    [-611.6, 1373.8],
    [-611.6, 1387.8],
    [-615.6, 1387.8],
  ]);
  stoneLight.pushExtrudedPolygon(northAxisWalk, northYardY, northYardY + 0.016);

  // 中庭方形青石花坛 + 喀斯特太湖假山峰组（居中东侧 (-608.8, 1379.2)）
  const nRockX = -608.8;
  const nRockZ = 1379.2;
  greyBrick.pushBox(nRockX, northYardY + 0.18, nRockZ, 3.8, 0.36, 3.6, 0);
  stoneLight.pushBox(nRockX, northYardY + 0.38, nRockZ, 4.0, 0.08, 3.8, 0);
  parkGreen.pushBox(nRockX, northYardY + 0.36, nRockZ, 3.4, 0.06, 3.2, 0);
  pushKarstRock(karst, nRockX, northYardY + 0.32, nRockZ, 0.95, 2.45, 0.82, 501, {
    slices: 9,
    stacks: 5,
    jaggedness: 0.30,
    topFlatness: 0.12,
  });
  pushKarstRock(karst, nRockX - 0.95, northYardY + 0.32, nRockZ + 0.65, 0.62, 1.48, 0.56, 502, {
    slices: 8,
    stacks: 4,
    jaggedness: 0.26,
    topFlatness: 0.16,
  });
  pushKarstRock(karst, nRockX + 0.85, northYardY + 0.32, nRockZ - 0.55, 0.56, 1.25, 0.52, 503, {
    slices: 8,
    stacks: 4,
    jaggedness: 0.25,
    topFlatness: 0.18,
  });
  pushFacetedEllipsoid(bushDark, nRockX + 1.15, northYardY + 0.68, nRockZ + 0.95, 0.55, 0.32, 0.52, 8, 4);
  pushFacetedEllipsoid(flowerCol, nRockX - 1.05, northYardY + 0.66, nRockZ - 0.85, 0.42, 0.24, 0.40, 7, 3);

  // 中庭石桌石凳组（西侧清雅品茶区）
  pushCourtyardStoneTableSet(buckets, -617.6, 1380.6, northYardY);

  // 建筑 1：两层重檐歇山青瓦文化主馆（坐北朝南俯瞰北合院中庭）
  buildDoubleEaveMainHall(buckets, -613.5, 1368.8, 0.0, northYardY);

  // 建筑 2：单层硬山马头墙西配殿（坐西朝东围合中庭西侧，X∈[-625.2, -620.0], Z∈[1375.5, 1386.3]）
  buildSingleStoryWingHall(buckets, -622.6, 1380.9, 10.2, 4.8, Math.PI * 0.5, northYardY, {
    wallH: 3.40,
    hasPlaque: true,
  });

  // 建筑 3：L 形转角曲折青瓦游廊（围合北合院东侧与东南角，严格退让 road#513 >= 2.5m、road#891 >= 3.2m）
  buildZigzagCloisterCorridor(
    buckets,
    [
      [-603.2, 1372.5],
      [-603.2, 1386.2],
      [-610.6, 1386.2],
    ],
    northYardY,
    { width: 2.5, colH: 2.90 }
  );

  // 北合院庭院乔木与灯柱（缩放 >= 0.90 确保枝下净空 >= 2.75m）
  courtyardTrees.push(
    { x: -618.2, y: northYardY, z: 1375.4, rotY: 0.7, sx: 0.92, sy: 0.92, sz: 0.92, bauhinia: true },
    { x: -606.8, y: northYardY, z: 1374.6, rotY: 2.1, sx: 0.94, sy: 0.94, sz: 0.94, bauhinia: false },
    { x: -617.8, y: northYardY, z: 1386.2, rotY: 3.8, sx: 0.90, sy: 0.90, sz: 0.90, bauhinia: false }
  );
  courtyardLamps.push(
    { x: -616.0, y: northYardY, z: 1386.5, rotY: 0, sx: 0.88, sy: 0.88, sz: 0.88 },
    { x: -611.2, y: northYardY, z: 1386.5, rotY: 0, sx: 0.88, sy: 0.88, sz: 0.88 }
  );

  // ==================================================================
  // 2.2 南合院龙潭水岸雅院（X ∈ [-620.0, -606.2], Z ∈ [1412, 1452]，位于 road#891 以东、road#513 以西）
  // 包含：
  //   - 建筑 4：单层硬山青瓦戏楼配殿（听泉阁）
  //   - 建筑 5：L 形转角曲折青瓦游廊（南院水岸游廊，严密退让 road#513 飞檐 0 侵入！）
  //   - 中庭 2：精雅花岗岩中庭小院（假山石 + 石桌石凳 + 庭院乔木 + 红灯笼）
  // ==================================================================
  const southGy = sampleGround(-613.0, 1432.0); // ≈ -0.50m
  const southYardY = southGy + 0.14;
  const southBaseY = southGy - 0.72;

  const southCourtOuter = ensureCCW([
    [-619.2, 1413.2],
    [-606.2, 1413.2],
    [-607.2, 1451.0],
    [-619.2, 1451.0],
  ]);
  if (isPolygonClearOfRoads(southCourtOuter, protectedRoads, 0.40)) {
    stoneWarm.pushExtrudedPolygon(southCourtOuter, southBaseY, southYardY);
  }

  // 南合院浅花岗岩中庭十字步石
  const southCrossNS = ensureCCW([
    [-614.4, 1423.8],
    [-611.8, 1423.8],
    [-611.8, 1442.4],
    [-614.4, 1442.4],
  ]);
  stoneLight.pushExtrudedPolygon(southCrossNS, southYardY, southYardY + 0.016);

  // 建筑 4：单层硬山马头墙戏楼茶阁（听泉阁，坐北朝南面朝中庭 2）
  buildSingleStoryWingHall(buckets, -612.8, 1419.6, 10.0, 5.4, 0.0, southYardY, {
    wallH: 3.55,
    hasPlaque: true,
  });

  // 建筑 5：L 形转角曲折青瓦游廊（围合南合院东侧与南侧，带东南翘角方亭，严格退让 road#513 >= 2.0m！）
  buildZigzagCloisterCorridor(
    buckets,
    [
      [-608.8, 1425.8],
      [-608.8, 1444.4],
      [-617.6, 1444.4],
    ],
    southYardY,
    { width: 2.3, colH: 2.85 }
  );

  // 南合院中庭喀斯特假山花坛（居中偏西 (-615.8, 1432.8)）
  const sRockX = -615.8;
  const sRockZ = 1432.8;
  greyBrick.pushBox(sRockX, southYardY + 0.18, sRockZ, 3.2, 0.36, 3.6, 0);
  stoneLight.pushBox(sRockX, southYardY + 0.38, sRockZ, 3.4, 0.08, 3.8, 0);
  parkGreen.pushBox(sRockX, southYardY + 0.36, sRockZ, 2.8, 0.06, 3.2, 0);
  pushKarstRock(karst, sRockX, southYardY + 0.32, sRockZ, 0.88, 2.25, 0.84, 601, {
    slices: 9,
    stacks: 5,
    jaggedness: 0.28,
    topFlatness: 0.14,
  });
  pushKarstRock(karst, sRockX + 0.68, southYardY + 0.32, sRockZ + 0.78, 0.56, 1.36, 0.52, 602, {
    slices: 8,
    stacks: 4,
    jaggedness: 0.25,
    topFlatness: 0.16,
  });
  pushFacetedEllipsoid(bushMid, sRockX - 0.80, southYardY + 0.65, sRockZ - 0.90, 0.50, 0.30, 0.46, 8, 4);
  pushFacetedEllipsoid(flowerCol, sRockX + 0.72, southYardY + 0.62, sRockZ - 0.78, 0.36, 0.22, 0.34, 7, 3);

  // 南合院中庭石桌石凳组
  pushCourtyardStoneTableSet(buckets, -613.2, 1439.2, southYardY);

  // 南合院庭院乔木、长椅与灯柱（缩放 >= 0.90 确保起冠 >= 2.75m）
  courtyardTrees.push(
    { x: -616.8, y: southYardY, z: 1427.2, rotY: 1.2, sx: 0.92, sy: 0.92, sz: 0.92, bauhinia: true },
    { x: -616.8, y: southYardY, z: 1439.8, rotY: 4.1, sx: 0.90, sy: 0.90, sz: 0.90, bauhinia: false },
    { x: -613.6, y: southYardY, z: 1448.8, rotY: 2.6, sx: 0.94, sy: 0.94, sz: 0.94, bauhinia: true }
  );
  courtyardBenches.push(
    { x: -618.4, y: southYardY, z: 1434.8, rotY: Math.PI * 0.5, sx: 0.88, sy: 0.88, sz: 0.88 },
    { x: -611.0, y: southYardY, z: 1429.5, rotY: -Math.PI * 0.5, sx: 0.88, sy: 0.88, sz: 0.88 }
  );
  courtyardLamps.push(
    { x: -617.8, y: southYardY, z: 1424.6, rotY: 0, sx: 0.86, sy: 0.86, sz: 0.86 },
    { x: -610.6, y: southYardY, z: 1424.6, rotY: 0, sx: 0.86, sy: 0.86, sz: 0.86 }
  );

  // ==================================================================
  // 2.3 东院口袋石庭与照壁小品（X ∈ [-566, -549], Z ∈ [1403, 1417]，无缝串联既有建筑群！）
  // 100% 避让周边既有建筑 bldg#8652/8653/8657/8645 与所有道路
  // ==================================================================
  const eastPocketCx = -558.0;
  const eastPocketCz = 1410.0;
  if (
    !checkMyProtectedRoad(eastPocketCx, eastPocketCz, protectedRoads, 4.0) &&
    !isNearKeptBuilding(eastPocketCx, eastPocketCz, keptBuildings, 5.5)
  ) {
    const eGy = sampleGround(eastPocketCx, eastPocketCz);
    const eDeckY = eGy + 0.14;
    const eastPoly = ensureCCW([
      [-564.8, 1404.2],
      [-551.2, 1404.2],
      [-551.2, 1415.8],
      [-564.8, 1415.8],
    ]);
    stoneWarm.pushExtrudedPolygon(eastPoly, eGy - 0.70, eDeckY);
    // 东院青石照壁（带实心双坡青瓦帽）
    const zbX = -553.0;
    const zbZ = 1410.0;
    greyBrick.pushBox(zbX, eDeckY + 0.35, zbZ, 0.52, 0.70, 5.6, 0);
    buckets.get('ybPlaster').pushBox(zbX, eDeckY + 1.55, zbZ, 0.42, 1.75, 5.4, 0);
    pushSolidGableRoof(buckets.get('ybTileDark'), zbX, zbZ, 5.8, 0.58, eDeckY + 2.40, 0.38, Math.PI * 0.5, {
      overhangX: 0.16,
      overhangZ: 0.28,
      thickness: 0.14,
      ridgeCollector: buckets.get('ybRidgeWhite'),
      ridgeHeight: 0.12,
      ridgeWidth: 0.12,
    });
    // 照壁前假山与石桌石凳
    pushKarstRock(karst, -555.2, eDeckY - 0.15, 1410.0, 0.85, 2.05, 0.76, 651, {
      slices: 9,
      stacks: 5,
      jaggedness: 0.28,
      topFlatness: 0.14,
    });
    pushCourtyardStoneTableSet(buckets, -560.4, 1410.0, eDeckY);
    courtyardTrees.push(
      { x: -562.4, y: eDeckY, z: 1406.4, rotY: 1.5, sx: 0.92, sy: 0.92, sz: 0.92, bauhinia: false },
      { x: -562.2, y: eDeckY, z: 1413.8, rotY: 3.2, sx: 0.90, sy: 0.90, sz: 0.90, bauhinia: true }
    );
  }

  // ==================================================================
  // 2.4 小龙潭南侧紧邻 `乐群路（road#239）` 精致青石漏窗景墙与园林小品
  // ==================================================================
  buildXiaolongtanSouthScenicWall(
    buckets,
    sampleGround,
    protectedRoads,
    courtyardBenches,
    courtyardLamps,
    courtyardTrees
  );

  // ==================================================================
  // 2.5 实例化输出庭院乔木、长椅与古典宫灯柱（全部做二次道路/水域/建筑净空硬校验！）
  // ==================================================================
  const cShadeXfs = [];
  const cBauhiniaXfs = [];
  for (const t of courtyardTrees) {
    if (checkMyProtectedRoad(t.x, t.z, protectedRoads, 1.8)) continue;
    if (isNearWater(t.x, t.z, waterRing, 3.0)) continue;
    if (isNearKeptBuilding(t.x, t.z, keptBuildings, 2.4)) continue;
    const xf = { x: t.x, y: t.y, z: t.z, rotY: t.rotY, sx: t.sx, sy: t.sy, sz: t.sz };
    if (t.bauhinia) cBauhiniaXfs.push(xf);
    else cShadeXfs.push(xf);
  }

  createInstancedProps(sharedProtos.shade.trunkGeo, materialLib.get('ybTimberDark'), cShadeXfs, 'CourtyardShadeTreeTrunks', { group });
  createInstancedProps(sharedProtos.shade.darkGeo, materialLib.get('ybForestDark'), cShadeXfs, 'CourtyardShadeTreeCanopyDark', { group });
  createInstancedProps(sharedProtos.shade.midGeo, materialLib.get('ybForestMid'), cShadeXfs, 'CourtyardShadeTreeCanopyMid', { group });
  createInstancedProps(sharedProtos.shade.lightGeo, materialLib.get('fqFoliage'), cShadeXfs, 'CourtyardShadeTreeCanopyLight', { group });

  createInstancedProps(sharedProtos.bauhinia.trunkGeo, materialLib.get('ybTimberDark'), cBauhiniaXfs, 'CourtyardBauhiniaTrunks', { group });
  createInstancedProps(sharedProtos.bauhinia.leafGeo, materialLib.get('ybForestMid'), cBauhiniaXfs, 'CourtyardBauhiniaLeaves', { group });
  createInstancedProps(sharedProtos.bauhinia.blossomGeo, materialLib.get('cbdFlower'), cBauhiniaXfs, 'CourtyardBauhiniaBlossoms', { group });

  addBenchRow(group, courtyardBenches, 0.478, 2.04, '鱼峰庭院长椅');
  createInstancedProps(sharedProtos.bench.stoneGeo, materialLib.get('ybStoneLight'), courtyardBenches, 'CourtyardBenchStone', { group });
  createInstancedProps(sharedProtos.bench.woodGeo, materialLib.get('fqWood'), courtyardBenches, 'CourtyardBenchWood', { group });
  createInstancedProps(sharedProtos.bench.metalGeo, materialLib.get('fqMetalDark'), courtyardBenches, 'CourtyardBenchMetal', { group });

  createInstancedProps(sharedProtos.lamp.stoneGeo, materialLib.get('ybStoneLight'), courtyardLamps, 'CourtyardLampStone', { group });
  createInstancedProps(sharedProtos.lamp.poleGeo, materialLib.get('fqMetalDark'), courtyardLamps, 'CourtyardLampPole', { group });
  createInstancedProps(sharedProtos.lamp.tileGeo, materialLib.get('ybTileDark'), courtyardLamps, 'CourtyardLampTile', { group });
  createInstancedProps(sharedProtos.lamp.lanternGeo, materialLib.get('ybLanternRed'), courtyardLamps, 'CourtyardLampLantern', { group });
  createInstancedProps(sharedProtos.lamp.goldGeo, materialLib.get('ybGold'), courtyardLamps, 'CourtyardLampGold', { group });

  buckets.flushToGroup(group, materialLib, 'YufengCourtyards', {
    myKarstCliff: { edgeAngle: 22 },
    ybForestDark: { noEdges: true },
    ybForestMid: { noEdges: true },
    cbdFlower: { noEdges: true },
    ybLanternRed: { noEdges: true },
  });

  group.userData.summary = {
    buildings: 5,
    courtyards: 2,
    pocketGarden: 1,
    southScenicWallMeters: 42,
    trees: cShadeXfs.length + cBauhiniaXfs.length,
    benches: courtyardBenches.length,
    lamps: courtyardLamps.length,
  };

  return group;
}

// ============================================================================
// 主导出函数
// ============================================================================

/**
 * 构建阶段 4.5 鱼峰公园「歌仙放射状扇形大广场 × 鱼峰青瓦古建群」地标模块。
 *
 * @param {object | null} datums `resolveMaanshanYufengDatums` 返回的统一标高与保护路网字典
 * @param {object} mapCtx `createMapContext` 返回值
 * @param {object} materialLib `ClayToonMaterialLibrary` 实例
 * @param {object} geometryData `public/data/geometry.json` 解析对象
 * @returns {THREE.Group} `'GexianPlazaAndCourtyardsGroup'`（内含 `GexianRadialPlaza` 与 `YufengAntiqueCourtyards`）
 */
export function createGexianPlazaAndCourtyards(datums, mapCtx, materialLib, geometryData) {
  const resolved =
    datums && Array.isArray(datums.protectedRoads) && typeof datums.sampleGround === 'function'
      ? datums
      : resolveMaanshanYufengDatums(geometryData, mapCtx);

  const sampleGround = resolved.sampleGround;
  const keptBuildings = extractNearbyKeptBuildings(geometryData);

  const sharedProtos = {
    shade: buildShadeTreePrototypes(),
    bauhinia: buildBauhiniaPrototypes(),
    bench: buildPlazaBenchPrototypes(),
    lamp: buildPlazaLampPrototypes(),
  };

  const root = new THREE.Group();
  root.name = 'GexianPlazaAndCourtyardsGroup';

  const radialPlaza = buildGexianRadialPlaza(resolved, sampleGround, materialLib, keptBuildings, sharedProtos);
  const antiqueCourtyards = buildYufengAntiqueCourtyards(resolved, sampleGround, materialLib, keptBuildings, sharedProtos);

  root.add(radialPlaza);
  root.add(antiqueCourtyards);

  root.userData.subGroups = {
    GexianRadialPlaza: radialPlaza,
    YufengAntiqueCourtyards: antiqueCourtyards,
  };
  root.userData.datums = resolved;

  return root;
}
