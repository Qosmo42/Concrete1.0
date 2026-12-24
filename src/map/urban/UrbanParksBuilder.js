import { addBench } from '../RestSpots.js';
import { planLiuhou, keepLawn, oldGrove } from './LiuhouPlan.js';
import { finishBuild } from '../BuildSteps.js';
import {
  PLINTH_BOUNDS,
  isInsidePlinth,
  pointInStaticRing,
} from '../MapBounds.js';
import { distPointToSegment } from '../layers/RoadNetworkLayer.js';
import {
  createUrbanTileSystem,
  buildPerimeterWallWithGates,
  buildCompoundGate,
  buildTerrainPatch,
  buildOrientedGroundRect,
  registerTreePrototypes,
  addUrbanTree,
  finalizeUrbanGroup,
} from './UrbanDistrictKit.js';

/**
 * 阶段 4.7 Category 8 — 全城 102 座实景公园精雕构建器（UrbanParksBuilder）
 * - 补齐 TerrainAndRiverLayer 因高差 > 3.5m 跳过的平缓公园绿地（柳侯公园、马鹿山公园、天山公园等）
 * - 入口园林牌坊门楼 + 门前石材迎宾广场 + 城区主公园低矮花岗岩矮石埂
 * - 园内环形/曲折石材园路 + 圆形休憩广场 + 岭南四角/六角重檐凉亭 + 木质花架长廊与休憩座椅
 * - 全城亚热带乔木树群 InstancedMesh（香樟/大榕树/柳州洋紫荆/南亚棕榈），严避水体/道路/建筑/园路/凉亭/阶段4地标
 */

const FLAGSHIP_KEYWORDS = [
  '柳侯',
  '马鹿山',
  '东堤',
  '南段',
  '河东',
  '柳韵',
  '江滨',
  '柳山',
  '瑞安',
  '箭盘山',
  '天山',
  '小桃源',
  '鹅山',
  '柳堤',
  '博物馆',
  '驾鹤',
];

const WATERFRONT_OPEN_KEYWORDS = [
  '南段',
  '东堤',
  '江滨',
  '柳山',
  '柳堤',
  '码头',
  '取水',
];

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function computeRingBBox(ring) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0];
    const z = ring[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function isSkippedByTerrainLayer(ring, mapCtx) {
  if (!ring || ring.length < 3 || !mapCtx) return false;
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const h = mapCtx.sampleHeight(ring[i][0], ring[i][1]);
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
  }
  return maxH - minH > 3.5 || maxH > 10;
}

function isFlagshipPark(park) {
  if ((park.area || 0) >= 30000) return true;
  const name = park.name || '';
  for (let i = 0; i < FLAGSHIP_KEYWORDS.length; i++) {
    if (name.includes(FLAGSHIP_KEYWORDS[i])) return true;
  }
  return false;
}

function isWaterfrontOpenPark(park) {
  const name = park.name || '';
  for (let i = 0; i < WATERFRONT_OPEN_KEYWORDS.length; i++) {
    if (name.includes(WATERFRONT_OPEN_KEYWORDS[i])) return true;
  }
  return false;
}

function dedupeGates(gates, minDist = 18) {
  if (!Array.isArray(gates) || gates.length === 0) return [];
  const ordered = [...gates].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  const kept = [];
  for (const g of ordered) {
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
    let tooClose = false;
    for (const k of kept) {
      if (Math.hypot(g.x - k.x, g.z - k.z) < minDist) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) kept.push(g);
  }
  return kept;
}

/**
 * 校验单个地面点是否可用于公园草坪/铺装/园路（严避底座外、水域/内湖、阶段4地标、道路、高架、建筑与陡坡）
 */
function isPointClearForGround(guard, x, z, opts = {}) {
  const maxSlope = opts.maxSlope ?? 0.22;
  const roadMargin = opts.roadMargin ?? 1.8;
  const bldgMargin = opts.bldgMargin ?? 1.5;
  const elevMargin = opts.elevMargin ?? 2.0;
  const ring = opts.ring || null;

  if (!isInsidePlinth(x, z, -8)) return false;
  if (ring && !pointInStaticRing(x, z, ring)) return false;
  if (guard.isInLandmark(x, z)) return false;
  if (guard.isInWater(x, z)) return false;
  if (guard.sampleSlope(x, z) > maxSlope) return false;
  if (guard.roadClearance(x, z, Math.min(14, Math.max(3, roadMargin + 0.01))) < roadMargin) return false;
  if (guard.elevatedClearance(x, z, Math.min(16, Math.max(4, elevMargin + 0.01))) < elevMargin) return false;
  if (!guard.isBuildingFree(x, z, bldgMargin)) return false;
  return true;
}

/**
 * 校验定向矩形（中心 + 四角 + 四边中点）是否完全安全可铺装
 */
function isOrientedRectClearForGround(guard, cx, cz, w, d, rotY, opts = {}) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  // 按 <= 4.5m 网格加密探测，杜绝大块公园草坪在探针空隙间压盖或埋没穿越公园的市政道路
  const nx = Math.max(2, Math.ceil(w / 4.5));
  const nz = Math.max(2, Math.ceil(d / 4.5));

  for (let ix = 0; ix <= nx; ix++) {
    const lx = -hw + (ix / nx) * w;
    for (let iz = 0; iz <= nz; iz++) {
      const lz = -hd + (iz / nz) * d;
      const wx = cx + lx * c + lz * s;
      const wz = cz - lx * s + lz * c;
      if (!isPointClearForGround(guard, wx, wz, opts)) return false;
    }
  }
  return true;
}

function makeCircleRing(cx, cz, radius, segs = 14) {
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * radius, cz - Math.sin(a) * radius]);
  }
  return ring;
}

function makeRegularPolygonRing(cx, cz, radius, sides, rotY = 0) {
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const a = rotY + (i / sides) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * radius, cz - Math.sin(a) * radius]);
  }
  return ring;
}

function isCircleClearForGround(guard, cx, cz, radius, opts = {}) {
  if (!isPointClearForGround(guard, cx, cz, opts)) return false;
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const wx = cx + Math.cos(a) * radius;
    const wz = cz - Math.sin(a) * radius;
    if (!isPointClearForGround(guard, wx, wz, opts)) return false;
  }
  return true;
}

/**
 * 公园岭南四角凉亭（阶梯石台基 + 4木柱 + 美人靠坐凳 + 重檐攒尖瓦顶 + 宝顶）
 */
function buildSquarePavilion(tileSys, guard, cx, cz, rotY, isDoubleEave = true) {
  const gy = guard.sampleGroundY(cx, cz);
  const skirt = 0.72;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const toW = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];

  const baseW = isDoubleEave ? 6.4 : 5.4;
  const colOff = isDoubleEave ? 2.25 : 1.9;
  const colH = isDoubleEave ? 3.25 : 2.95;
  const plinthH = 0.56;

  // 两级踏步石台基
  tileSys.addGroundedBox('urbanWallBase', cx, gy, cz, baseW + 0.7, plinthH * 0.55, baseW + 0.7, rotY, skirt, false);
  tileSys.addGroundedBox('urbanWallCap', cx, gy + plinthH * 0.55, cz, baseW, plinthH * 0.45, baseW, rotY, 0.15, true);

  // 四面入门小踏步
  const stepDist = baseW * 0.5 + 0.42;
  for (const [sx, sz, sw, sd] of [
    [0, stepDist, 1.8, 0.55],
    [0, -stepDist, 1.8, 0.55],
    [stepDist, 0, 0.55, 1.8],
    [-stepDist, 0, 0.55, 1.8],
  ]) {
    const [wx, wz] = toW(sx, sz);
    tileSys.addGroundedBox('urbanWallCap', wx, gy, wz, sw, plinthH * 0.48, sd, rotY, skirt * 0.7, false);
  }

  const deckY = gy + plinthH;

  // 4 根柱础石墩 + 温润木柱
  const corners = [
    [-colOff, -colOff],
    [colOff, -colOff],
    [colOff, colOff],
    [-colOff, colOff],
  ];
  for (const [ux, uz] of corners) {
    const [px, pz] = toW(ux, uz);
    tileSys.addCylinder('urbanWallBase', px, deckY, pz, 0.30, 0.36, 0.28, 8);
    tileSys.addCylinder('urbanParkWood', px, deckY + 0.24, pz, 0.19, 0.23, colH - 0.24, 8);
  }

  // 美人靠木质围坐栏（四边留中口，每角拐角设座板）
  const railSpan = colOff * 2 - 0.5;
  for (const side of [-1, 1]) {
    // 两侧坐凳（留前后穿行开口）
    const [bx, bz] = toW(side * colOff, 0);
    addBench(tileSys, bx, deckY + 0.52, bz, rotY - (side * Math.PI) / 2, railSpan * 0.72, '亭内长椅');
    tileSys.addBox('urbanParkWood|thin', bx, deckY + 0.46, bz, 0.48, 0.12, railSpan * 0.72, rotY, false);
    tileSys.addBox('urbanParkWood|thin', bx + side * c * 0.18, deckY + 0.88, bz - side * s * 0.18, 0.10, 0.50, railSpan * 0.72, rotY, false);
  }

  // 顶部四面额枋横梁与檐口装饰板
  const beamY = deckY + colH;
  const beamSpan = colOff * 2 + 0.45;
  for (const [ux, uz, bw, bd] of [
    [0, -colOff, beamSpan, 0.34],
    [0, colOff, beamSpan, 0.34],
    [-colOff, 0, 0.34, beamSpan],
    [colOff, 0, 0.34, beamSpan],
  ]) {
    const [bx, bz] = toW(ux, uz);
    tileSys.addBox('urbanParkWood', bx, beamY - 0.18, bz, bw, 0.38, bd, rotY, true);
  }
  tileSys.addBox('urbanGateArch', cx, beamY + 0.14, cz, beamSpan + 0.3, 0.24, beamSpan + 0.3, rotY, false);

  // 瓦顶（重檐或单檐四角攒尖顶 + 屋脊宝顶）
  const roofY = beamY + 0.24;
  const eaveSpan = baseW + 1.85;
  if (isDoubleEave) {
    tileSys.addPitchedRoof('urbanParkTile', cx, roofY, cz, eaveSpan, eaveSpan, 1.55, rotY, true);
    // 上层收腰承檐颈 + 重檐攒尖顶
    tileSys.addBox('urbanParkWood', cx, roofY + 1.18, cz, baseW * 0.54, 0.62, baseW * 0.54, rotY, true);
    tileSys.addPitchedRoof('urbanParkTile', cx, roofY + 1.46, cz, baseW * 0.78, baseW * 0.78, 1.45, rotY, true);
    // 宝顶葫芦刹
    tileSys.addCylinder('urbanWallCap', cx, roofY + 2.82, cz, 0.28, 0.36, 0.24, 8);
    tileSys.addCylinder('urbanParkTile', cx, roofY + 3.04, cz, 0.04, 0.24, 0.68, 8);
  } else {
    tileSys.addPitchedRoof('urbanParkTile', cx, roofY, cz, eaveSpan, eaveSpan, 1.75, rotY, true);
    tileSys.addCylinder('urbanWallCap', cx, roofY + 1.66, cz, 0.24, 0.32, 0.22, 8);
    tileSys.addCylinder('urbanParkTile', cx, roofY + 1.86, cz, 0.04, 0.20, 0.58, 8);
  }
}

/**
 * 公园岭南六角重檐凉亭（六边形石台基 + 6木柱 + 六角环梁 + 重檐六坡攒尖瓦顶 + 宝顶）
 */
function buildHexPavilion(tileSys, guard, cx, cz, rotY) {
  const gy = guard.sampleGroundY(cx, cz);
  const skirt = 0.72;
  const outerR = 3.85;
  const innerR = 3.35;
  const colR = 2.75;
  const plinthH = 0.58;
  const colH = 3.2;

  // 两级六边形石台基
  const outerHex = makeRegularPolygonRing(cx, cz, outerR, 6, rotY);
  const innerHex = makeRegularPolygonRing(cx, cz, innerR, 6, rotY);
  tileSys.addPrism('urbanWallBase', outerHex, gy - skirt, gy + plinthH * 0.55, false);
  tileSys.addPrism('urbanWallCap', innerHex, gy + plinthH * 0.4, gy + plinthH, true);

  const deckY = gy + plinthH;
  const colPts = [];
  for (let i = 0; i < 6; i++) {
    const a = rotY + (i / 6) * Math.PI * 2;
    const px = cx + Math.cos(a) * colR;
    const pz = cz - Math.sin(a) * colR;
    colPts.push([px, pz]);
    tileSys.addCylinder('urbanWallBase', px, deckY, pz, 0.26, 0.32, 0.26, 6, rotY);
    tileSys.addCylinder('urbanParkWood', px, deckY + 0.22, pz, 0.17, 0.21, colH - 0.22, 8);
  }

  // 6 道环梁 + 4 面美人靠坐凳（留南北相对两面作为入口）
  const beamY = deckY + colH;
  for (let i = 0; i < 6; i++) {
    const a = colPts[i];
    const b = colPts[(i + 1) % 6];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const edgeRot = Math.atan2(-dz, dx);
    tileSys.addBox('urbanParkWood', mx, beamY - 0.16, mz, len + 0.18, 0.34, 0.30, edgeRot, true);

    if (i !== 0 && i !== 3) {
      addBench(tileSys, mx, deckY + 0.52, mz, Math.atan2(cx - mx, cz - mz), len - 0.42, '亭内长椅');
      tileSys.addBox('urbanParkWood|thin', mx, deckY + 0.46, mz, len - 0.42, 0.12, 0.46, edgeRot, false);
    }
  }

  // 下层六角瓦顶 + 中腰承檐颈 + 上层重檐攒尖瓦顶 + 宝顶
  const roofY = beamY + 0.04;
  tileSys.addCylinder('urbanGateArch', cx, roofY - 0.06, cz, colR + 0.28, colR + 0.28, 0.22, 6, rotY);
  tileSys.addCylinder('urbanParkTile', cx, roofY + 0.12, cz, 2.05, 4.65, 1.30, 6, rotY);
  tileSys.addCylinder('urbanParkWood', cx, roofY + 1.32, cz, 1.88, 1.92, 0.52, 6, rotY);
  tileSys.addCylinder('urbanParkTile', cx, roofY + 1.80, cz, 0.12, 2.95, 1.55, 6, rotY);
  tileSys.addCylinder('urbanWallCap', cx, roofY + 3.28, cz, 0.26, 0.34, 0.22, 8);
  tileSys.addCylinder('urbanParkTile', cx, roofY + 3.48, cz, 0.04, 0.22, 0.68, 8);
}

/**
 * 园林休憩木椅（双石墩腿 + 木座板 + 木靠背）
 */
function buildParkBench(tileSys, guard, cx, cz, rotY) {
  const gy = guard.sampleGroundY(cx, cz);
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const toW = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];

  const [lx, lz] = toW(-0.72, 0);
  const [rx, rz] = toW(0.72, 0);
  tileSys.addGroundedBox('urbanWallCap|solidWall', lx, gy, lz, 0.18, 0.42, 0.46, rotY, 0.35, false);
  tileSys.addGroundedBox('urbanWallCap|solidWall', rx, gy, rz, 0.18, 0.42, 0.46, rotY, 0.35, false);
  // 座板
  addBench(tileSys,cx+.05*s,gy+.51,cz+.05*c,rotY,1.95,'公园长椅');
  tileSys.addBox('urbanParkWood|thin', cx, gy + 0.46, cz, 1.95, 0.10, 0.52, rotY, false);
  // 靠背（在局部 -Z 侧，使椅子朝局部 +Z 方向）
  const [bx, bz] = toW(0, -0.22);
  tileSys.addBox('urbanParkWood|thin', bx, gy + 0.78, bz, 1.95, 0.34, 0.08, rotY, false);
}

/**
 * 园林木质花架长廊（石柱墩 + 双排木柱 + 纵梁 + 顶部木格栅花架 + 内置长椅）
 */
function buildTimberPergola(tileSys, guard, cx, cz, length, width, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const toW = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];

  const halfL = length * 0.5;
  const halfW = width * 0.5;
  const bays = Math.max(3, Math.round(length / 3.4));
  const postH = 3.05;
  const skirt = 0.55;

  // 计算长廊全段平均标高并确保所有柱基牢牢扎根
  let sumY = 0;
  let minY = Infinity;
  const bayXs = [];
  for (let i = 0; i <= bays; i++) {
    const u = -halfL + (i / bays) * length;
    bayXs.push(u);
    for (const side of [-1, 1]) {
      const [px, pz] = toW(u, side * halfW);
      const y = guard.sampleGroundY(px, pz);
      sumY += y;
      if (y < minY) minY = y;
    }
  }
  const avgY = sumY / ((bays + 1) * 2);
  const beamY = avgY + postH;

  // 双排石墩 + 木立柱
  for (let i = 0; i <= bays; i++) {
    const u = bayXs[i];
    for (const side of [-1, 1]) {
      const [px, pz] = toW(u, side * halfW);
      const py = guard.sampleGroundY(px, pz);
      const hToBeam = Math.max(2.2, beamY - py);
      tileSys.addGroundedBox('urbanWallBase', px, py, pz, 0.44, 0.42, 0.44, rotY, skirt, false);
      tileSys.addGroundedBox('urbanParkWood', px, py + 0.38, pz, 0.24, hToBeam - 0.38, 0.24, rotY, 0.08, false);
    }
  }

  // 双侧纵向承重梁
  for (const side of [-1, 1]) {
    const [lx, lz] = toW(0, side * halfW);
    tileSys.addBox('urbanParkWood', lx, beamY + 0.12, lz, length + 0.9, 0.28, 0.24, rotY, true);
  }

  // 顶部横向木花架檩条（带两端悬挑）
  const rafterCount = Math.max(6, Math.round(length / 1.35));
  for (let i = 0; i < rafterCount; i++) {
    const u = -halfL - 0.25 + (i / (rafterCount - 1)) * (length + 0.5);
    const [rx, rz] = toW(u, 0);
    tileSys.addBox('urbanParkWood', rx, beamY + 0.34, rz, 0.15, 0.18, width + 1.15, rotY, false);
  }
  // 顶部淡石色压边装饰条
  for (const side of [-1, 1]) {
    const [tx, tz] = toW(0, side * (halfW + 0.48));
    tileSys.addBox('urbanWallCap', tx, beamY + 0.45, tz, length + 0.6, 0.08, 0.12, rotY, false);
  }

  // 花架下内置两张休憩座椅
  for (const u of [-length * 0.24, length * 0.24]) {
    const [bx, bz] = toW(u, -halfW + 0.52);
    buildParkBench(tileSys, guard, bx, bz, rotY);
  }
}

/**
 * 构建带碰撞过滤的公园环路/连通道（每段使用 buildOrientedGroundRect 贴合 40m 地形）
 */
function emitSafePathPolyline(tileSys, guard, mapCtx, pts, width, parkRing, parkPaths, closed = false) {
  if (!pts || pts.length < 2) return 0;
  let emitted = 0;
  const count = closed ? pts.length : pts.length - 1;
  const opts = {
    ring: parkRing,
    maxSlope: 0.22,
    roadMargin: 1.6,
    bldgMargin: 1.5,
    elevMargin: 2.0,
  };

  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;

    // 细分长路段（每段 <= 14m）确保弯曲贴合地形并可精确避障
    const segs = Math.max(1, Math.ceil(len / 14));
    const rotY = Math.atan2(-dz, dx);
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const x0 = a[0] + dx * t0;
      const z0 = a[1] + dz * t0;
      const x1 = a[0] + dx * t1;
      const z1 = a[1] + dz * t1;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const segLen = Math.hypot(x1 - x0, z1 - z0) + width * 0.36;

      if (!isOrientedRectClearForGround(guard, mx, mz, segLen, width, rotY, opts)) {
        continue;
      }
      buildOrientedGroundRect(tileSys, mx, mz, segLen, width, rotY, 0.075, 0.35, 'urbanParkPath', mapCtx);
      parkPaths.push({ ax: x0, az: z0, bx: x1, bz: z1, halfW: width * 0.5 });
      emitted++;
    }
  }
  return emitted;
}

/**
 * 在单个公园内构建林荫树群（香樟 / 大榕树 / 洋紫荆 / 南亚棕榈），严避道路/水体/建筑/园路/凉亭/地标
 */
function scatterParkTrees(
  tileSys,
  guard,
  park,
  bbox,
  rng,
  treeQuota,
  parkObstacles,
  parkPaths,
  anchorPoints,
  garden
) {
  if (treeQuota <= 0) return 0;
  const ring = park.ring;
  const isLarge = (park.area || 0) >= 120000;
  const isHuge = (park.area || 0) >= 400000;
  const minSpacing = garden?.spacing ?? (garden ? 8.4 : isHuge ? 8.2 : isLarge ? 6.8 : (park.area || 0) >= 25000 ? 6.2 : 5.4);

  // 本地树间距空间哈希，防止树干重叠
  const cellSz = Math.max(6, minSpacing);
  const placedGrid = new Map();
  let placed = 0;

  function canPlaceAt(x, z, spacing) {
    if (garden && (keepLawn(x,z) || guard.footwayClearance(x,z,9)<1.81 ||
      (garden.river && (Math.abs(x+344)<10 && z>848 || Math.abs(x+358)<7 && z>853)))) return false;
    if (!pointInStaticRing(x, z, ring)) return false;
    if (!guard.isClearForProp(x, z, 2.5, 1.8, 0.28)) return false;

    for (let i = 0; i < parkObstacles.length; i++) {
      const ob = parkObstacles[i];
      if (Math.hypot(x - ob.x, z - ob.z) < ob.r + 2.2) return false;
    }
    for (let i = 0; i < parkPaths.length; i++) {
      const seg = parkPaths[i];
      const pad = seg.halfW + 2.1;
      if (
        x < Math.min(seg.ax, seg.bx) - pad ||
        x > Math.max(seg.ax, seg.bx) + pad ||
        z < Math.min(seg.az, seg.bz) - pad ||
        z > Math.max(seg.az, seg.bz) + pad
      ) {
        continue;
      }
      if (distPointToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz) < pad) return false;
    }

    const gx = Math.floor(x / cellSz);
    const gz = Math.floor(z / cellSz);
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = placedGrid.get(`${ix},${iz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          if (Math.hypot(x - list[k][0], z - list[k][1]) < spacing) return false;
        }
      }
    }
    return true;
  }

  function commitTree(x, z, species, scale) {
    const gy = guard.sampleGroundY(x, z);
    const rotY = rng() * Math.PI * 2;
    if (garden) oldGrove(garden,x,gy,z,species,rotY);
    else addUrbanTree(tileSys, x, gy - 0.08, z, species, scale, rotY);

    const gx = Math.floor(x / cellSz);
    const gz = Math.floor(z / cellSz);
    const key = `${gx},${gz}`;
    let list = placedGrid.get(key);
    if (!list) {
      list = [];
      placedGrid.set(key, list);
    }
    list.push([x, z]);
    placed++;
  }

  function pickSpecies(nearAccent = false) {
    const r = rng();
    if (nearAccent) {
      // 园路/广场/入口周边优先点缀柳州洋紫荆与棕榈
      if (r < 0.42) return { species: 'bauhinia', scale: 0.88 + rng() * 0.34 };
      if (r < 0.66) return { species: 'palm', scale: 0.95 + rng() * 0.38 };
      if (r < 0.86) return { species: 'camphor', scale: 0.92 + rng() * 0.36 };
      return { species: 'banyan', scale: 1.02 + rng() * 0.34 };
    }
    if (r < 0.38) return { species: 'camphor', scale: 0.88 + rng() * 0.44 };
    if (r < 0.67) return { species: 'banyan', scale: 1.04 + rng() * 0.44 };
    if (r < 0.89) return { species: 'bauhinia', scale: 0.86 + rng() * 0.36 };
    return { species: 'palm', scale: 0.92 + rng() * 0.38 };
  }

  // 第 1 阶段：沿广场/门楼/凉亭外围点缀洋紫荆与棕榈景观树（约占配额 22%）
  const accentTarget = Math.min(Math.round(treeQuota * 0.24), anchorPoints.length * 6);
  for (let i = 0; i < anchorPoints.length && placed < accentTarget; i++) {
    const ap = anchorPoints[i];
    const ringCount = ap.count || 5;
    for (let k = 0; k < ringCount && placed < accentTarget; k++) {
      const angle = (k / ringCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const dist = ap.minR + rng() * (ap.maxR - ap.minR);
      const tx = ap.x + Math.cos(angle) * dist;
      const tz = ap.z + Math.sin(angle) * dist;
      if (canPlaceAt(tx, tz, minSpacing * 0.88)) {
        const { species, scale } = pickSpecies(true);
        commitTree(tx, tz, species, scale);
      }
    }
  }

  // 第 2 阶段：在公园内部生成多树种自然簇团树林（营造疏密有致的岭南园林林相）
  const bboxW = Math.max(10, bbox.maxX - bbox.minX);
  const bboxD = Math.max(10, bbox.maxZ - bbox.minZ);
  const clusterCount = clamp(Math.ceil((treeQuota - placed) / 6), 3, 75);
  const clusters = [];

  for (let tries = 0; tries < clusterCount * 6 && clusters.length < clusterCount; tries++) {
    const cx = bbox.minX + rng() * bboxW;
    const cz = bbox.minZ + rng() * bboxD;
    if (!pointInStaticRing(cx, cz, ring)) continue;
    if (guard.isInWater(cx, cz) || guard.isInLandmark(cx, cz)) continue;
    if (guard.sampleSlope(cx, cz) > 0.28) continue;
    // 每个树丛偏爱一类主调树种，呈现成片紫荆花林或香樟浓荫的真实群落感
    const domRoll = rng();
    const domSpecies =
      domRoll < 0.40 ? 'camphor' : domRoll < 0.70 ? 'banyan' : domRoll < 0.90 ? 'bauhinia' : 'palm';
    clusters.push({
      x: cx,
      z: cz,
      r: isHuge ? 26 + rng() * 34 : isLarge ? 16 + rng() * 20 : 10 + rng() * 14,
      domSpecies,
    });
  }

  const maxClusterAttempts = Math.max(60, (treeQuota - placed) * 9);
  for (let attempt = 0; attempt < maxClusterAttempts && placed < treeQuota && clusters.length > 0; attempt++) {
    const cl = clusters[Math.floor(rng() * clusters.length)];
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * cl.r;
    const tx = cl.x + Math.cos(angle) * dist;
    const tz = cl.z + Math.sin(angle) * dist;
    if (!canPlaceAt(tx, tz, minSpacing)) continue;

    let species;
    let scale;
    if (rng() < 0.68) {
      species = cl.domSpecies;
      scale =
        species === 'banyan'
          ? 1.04 + rng() * 0.44
          : species === 'bauhinia'
            ? 0.85 + rng() * 0.36
            : species === 'palm'
              ? 0.95 + rng() * 0.38
              : 0.90 + rng() * 0.42;
    } else {
      const picked = pickSpecies(false);
      species = picked.species;
      scale = picked.scale;
    }
    commitTree(tx, tz, species, scale);
  }

  // 第 3 阶段：若小公园或窄带公园仍未达配额，补充均匀随机采样补齐林荫
  const remainAttempts = Math.min(600, Math.max(40, (treeQuota - placed) * 8));
  for (let attempt = 0; attempt < remainAttempts && placed < treeQuota; attempt++) {
    const tx = bbox.minX + rng() * bboxW;
    const tz = bbox.minZ + rng() * bboxD;
    if (!canPlaceAt(tx, tz, minSpacing * 0.92)) continue;
    const { species, scale } = pickSpecies(false);
    commitTree(tx, tz, species, scale);
  }

  return placed;
}

/**
 * 阶段 4.7 Category 8 主入口：构建全城 102 座真实公园 3D 景观群组
 */
export function buildUrbanParksGroup(urbanData, guard, mapCtx, materialLib) {
  return finishBuild(buildUrbanParksGroupSteps(urbanData, guard, mapCtx, materialLib));
}

export function* buildUrbanParksGroupSteps(urbanData, guard, mapCtx, materialLib) {
  const tileSys = createUrbanTileSystem(800);
  registerTreePrototypes(tileSys);

  const parks = ((urbanData && urbanData.districts) || []).filter((d) => d && d.cat === 'park');

  let parksBuilt = 0;
  let gatesBuilt = 0;
  let lawnPatchesBuilt = 0;
  let pathSegmentsBuilt = 0;
  let plazasBuilt = 0;
  let pavilionsBuilt = 0;
  let pergolasBuilt = 0;
  let benchesBuilt = 0;
  let wallSegmentsBuilt = 0;
  let treesPlaced = 0;

  // 预算分配：保持全城 102 座公园约 3,200~4,100 棵亚热带树木（60 FPS 流畅 + 旗舰公园浓荫繁茂）
  const weights = parks.map((p) => {
    const area = Math.max(400, p.area || 0);
    const flat = clamp(p.flatRatio ?? 0.65, 0.18, 1.0);
    const flagshipBoost = isFlagshipPark(p) ? 1.32 : 1.0;
    return Math.pow(area, 0.56) * (0.45 + 0.55 * flat) * flagshipBoost;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const GLOBAL_TREE_TARGET = 3850;

  for (let idx = 0; idx < parks.length; idx++) {
    if (idx % 2 === 0) yield;
    const park = parks[idx];
    if (!park.ring || park.ring.length < 3) continue;

    // 柳州大桥东南岸实景是连续的树带。沿用园路和花坛的间距检查，在缆车塔、园门处开口。
    const garden = park.id==='park_008'
      ? (mapCtx.jiahePark={spacing:7.84,quota:548,river:true,canopy:[],gates:[]})
      : planLiuhou(park,mapCtx);
    const rng = createRng(hashString(park.id || `park_${idx}`));
    const bbox = computeRingBBox(park.ring);
    const area = park.area || 0;
    const flatRatio = park.flatRatio ?? 1;
    const flagship = isFlagshipPark(park);
    const skippedByTerrain = isSkippedByTerrainLayer(park.ring, mapCtx);

    const parkObstacles = [];
    const parkPaths = [];
    const anchorPoints = [];

    /* ------------------------------------------------------------------------
     * 1. 修复 TerrainAndRiverLayer 跳过的裸地公园草坪覆盖 + 平坦开敞区精修草坪
     * ------------------------------------------------------------------------ */
    if (skippedByTerrain && flatRatio >= 0.35) {
      // 柳侯公园、马鹿山公园、柳韵雅居、天山公园、小桃源、驾鹤书院等：全园平缓区域铺设贴地精修绿地
      const cellStep = area >= 400000 ? 34 : area >= 100000 ? 24 : 20;
      const groundOpts = {
        ring: park.ring,
        maxSlope: 0.21,
        roadMargin: 1.9,
        bldgMargin: 1.8,
        elevMargin: 2.2,
      };
      const startX = Math.floor(bbox.minX / cellStep) * cellStep + cellStep * 0.5;
      const startZ = Math.floor(bbox.minZ / cellStep) * cellStep + cellStep * 0.5;

      for (let gx = startX; gx <= bbox.maxX; gx += cellStep) {
        for (let gz = startZ; gz <= bbox.maxZ; gz += cellStep) {
          if (!pointInStaticRing(gx, gz, park.ring)) continue;
          if (isOrientedRectClearForGround(guard, gx, gz, cellStep, cellStep, 0, groundOpts)) {
            buildOrientedGroundRect(tileSys, gx, gz, cellStep, cellStep, 0, 0.055, 0.40, 'urbanTurfGreen', mapCtx);
            lawnPatchesBuilt++;
          } else {
            // 边缘/湖岸/路侧尝试半尺寸补块，让水岸线与路边草坪同样细腻饱满
            const subW = cellStep * 0.56;
            if (isOrientedRectClearForGround(guard, gx, gz, subW, subW, 0, groundOpts)) {
              buildOrientedGroundRect(tileSys, gx, gz, subW, subW, 0, 0.055, 0.40, 'urbanTurfGreen', mapCtx);
              lawnPatchesBuilt++;
            }
          }
        }
      }
    } else if (flatRatio >= 0.35 && Array.isArray(park.openRects)) {
      // 已有 parkTerrace 底层的城市公园：在平坦 openRect 内加铺精致微抬草坪花坛区（0.055m）
      const groundOpts = {
        ring: park.ring,
        maxSlope: 0.19,
        roadMargin: 1.9,
        bldgMargin: 1.7,
        elevMargin: 2.0,
      };
      for (const rect of park.openRects) {
        if (!rect || rect.w < 12 || rect.d < 10) continue;
        if (guard.sampleSlope(rect.cx, rect.cz) >= 0.18) continue;

        const rotY = rect.rotY || 0;
        const c = Math.cos(rotY);
        const s = Math.sin(rotY);
        const effW = Math.min(rect.w - 2.0, 260);
        const effD = Math.min(rect.d - 2.0, 260);
        const nx = Math.max(1, Math.min(6, Math.ceil(effW / 32)));
        const nz = Math.max(1, Math.min(6, Math.ceil(effD / 32)));
        const cellW = effW / nx;
        const cellD = effD / nz;

        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz < nz; iz++) {
            const lu = -effW * 0.5 + (ix + 0.5) * cellW;
            const lv = -effD * 0.5 + (iz + 0.5) * cellD;
            const wx = rect.cx + lu * c + lv * s;
            const wz = rect.cz - lu * s + lv * c;
            const pw = Math.max(6, cellW - 2.4);
            const pd = Math.max(6, cellD - 2.4);
            if (isOrientedRectClearForGround(guard, wx, wz, pw, pd, rotY, groundOpts)) {
              buildOrientedGroundRect(tileSys, wx, wz, pw, pd, rotY, 0.055, 0.40, 'urbanTurfGreen', mapCtx);
              lawnPatchesBuilt++;
            }
          }
        }
      }
    }

    /* ------------------------------------------------------------------------
     * 2. 公园入口牌坊门楼 + 迎宾石材广场 + 城区大公园低矮花岗岩矮石埂
     * ------------------------------------------------------------------------ */
    const cleanGates = dedupeGates(park.gates || [], 18);
    for (const gate of cleanGates) {
      const ok = buildCompoundGate(tileSys, guard, gate, 'park');
      if (!ok) continue;
      gatesBuilt++;
      if (garden) garden.gates.push({x:gate._placedX, z:gate._placedZ,
        y:guard.sampleGroundY(gate._placedX,gate._placedZ),yaw:Math.atan2(gate.nx,gate.nz),main:gate.main});

      const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
      const nx = (gate.nx || 0) / nLen;
      const nz = (gate.nz || 1) / nLen;
      const tx = -nz;
      const tz = nx;
      const rotY = Math.atan2(-tz, tx);

      parkObstacles.push({ x: gate.x, z: gate.z, r: 7.2 });
      anchorPoints.push({ x: gate.x - nx * 6, z: gate.z - nz * 6, minR: 7.5, maxR: 15, count: 4 });

      // 门楼内侧石材迎宾广场
      const plazaW = gate.main ? 12.0 : 8.8;
      const plazaD = gate.main ? 8.2 : 6.4;
      const pDist = gate.main ? 5.6 : 4.5;
      const px = gate.x - nx * pDist;
      const pz = gate.z - nz * pDist;
      const entryOpts = {
        ring: park.ring,
        maxSlope: 0.20,
        roadMargin: 1.5,
        bldgMargin: 1.5,
        elevMargin: 2.0,
      };
      if (isOrientedRectClearForGround(guard, px, pz, plazaW, plazaD, rotY, entryOpts)) {
        buildOrientedGroundRect(tileSys, px, pz, plazaW, plazaD, rotY, 0.088, 0.40, 'urbanPlazaWarm', mapCtx);
        parkObstacles.push({ x: px, z: pz, r: Math.max(plazaW, plazaD) * 0.5 + 1.5 });
        plazasBuilt++;

        // 迎宾广场内引园路（向公园腹地延伸 12m）
        const pathPts = [
          [px - nx * (plazaD * 0.45), pz - nz * (plazaD * 0.45)],
          [px - nx * (plazaD * 0.45 + 13), pz - nz * (plazaD * 0.45 + 13)],
        ];
        pathSegmentsBuilt += emitSafePathPolyline(tileSys, guard, mapCtx, pathPts, gate.main ? 3.8 : 3.0, park.ring, parkPaths, false);
      }
    }

    // 仅对城市街区型大型平坦公园增设低矮花岗岩矮石埂（style: 'low'，绝不建高围墙；滨水带状游园保持全开放）
    if (area >= 35000 && flatRatio >= 0.75 && !isWaterfrontOpenPark(park)) {
      const wallRes = buildPerimeterWallWithGates(tileSys, guard, park.ring, cleanGates, {
        style: 'low',
        wallHeight: 0.56,
        baseHeight: 0.44,
        wallThick: 0.30,
        pillarSpacing: 20,
        pillarSize: 0.42,
        mainGateWidth: 13.0,
        sideGateWidth: 9.0,
        roadMargin: 1.7,
        maxSlope: 0.16,
        subSegMax: 10.0,
      });
      wallSegmentsBuilt += wallRes.segmentsBuilt;
    }

    /* ------------------------------------------------------------------------
     * 3. 公园内曲折环路、圆形休憩广场、岭南凉亭、木质花架长廊与休憩座椅
     * ------------------------------------------------------------------------ */
    let parkPavilionCount = 0;
    const maxPavilionsForPark = area >= 400000 ? 4 : area >= 100000 ? 3 : area >= 25000 ? 2 : 1;

    for (const rect of park.openRects || []) {
      if (!rect || rect.w < 14 || rect.d < 12) continue;
      if (guard.sampleSlope(rect.cx, rect.cz) >= 0.18) continue;

      const rotY = rect.rotY || 0;
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);
      const toW = (u, v) => [rect.cx + u * c + v * s, rect.cz - u * s + v * c];

      // 超大开敞区（如马鹿山 534m、东堤游园 358m）沿长轴划分为 2~3 个尺度宜人的景观节点
      const longSide = Math.max(rect.w, rect.d);
      const splitCount = longSide >= 220 ? 3 : longSide >= 120 ? 2 : 1;
      const alongW = rect.w >= rect.d;

      for (let si = 0; si < splitCount; si++) {
        let lu = 0;
        let lv = 0;
        let zw = rect.w;
        let zd = rect.d;
        if (splitCount > 1) {
          const frac = ((si + 0.5) / splitCount) - 0.5;
          if (alongW) {
            lu = frac * rect.w * 0.78;
            zw = Math.min(78, rect.w / splitCount - 6);
            zd = Math.min(68, rect.d);
          } else {
            lv = frac * rect.d * 0.78;
            zw = Math.min(68, rect.w);
            zd = Math.min(78, rect.d / splitCount - 6);
          }
        } else {
          zw = Math.min(82, rect.w);
          zd = Math.min(76, rect.d);
        }

        const [zcx, zcz] = toW(lu, lv);
        if (!isPointClearForGround(guard, zcx, zcz, { ring: park.ring, maxSlope: 0.18, roadMargin: 2.2, bldgMargin: 2.2 })) {
          continue;
        }

        const zToW = (u, v) => [zcx + u * c + v * s, zcz - u * s + v * c];
        const minSide = Math.min(zw, zd);

        // 3.1 环形/椭圆曲折园路（16 边形顺滑闭合步道 + 十字连接园路）
        const rx = clamp(zw * 0.38, 6.5, 31);
        const rz = clamp(zd * 0.38, 6.0, 29);
        const pathW = minSide >= 30 ? 3.2 : 2.6;
        const loopSegs = minSide >= 28 ? 16 : 12;
        const loopPts = [];
        for (let k = 0; k < loopSegs; k++) {
          const a = (k / loopSegs) * Math.PI * 2;
          // 轻微有机波形起伏，呈现园林曲径通幽感
          const wobble = 1.0 + 0.055 * Math.sin(a * 3 + si * 1.4);
          loopPts.push(zToW(Math.cos(a) * rx * wobble, Math.sin(a) * rz * wobble));
        }
        pathSegmentsBuilt += emitSafePathPolyline(tileSys, guard, mapCtx, loopPts, pathW, park.ring, parkPaths, true);

        // 十字连通道连接外环路与中心休憩广场
        const crossPtsA = [zToW(-rx * 0.92, 0), zToW(rx * 0.92, 0)];
        const crossPtsB = [zToW(0, -rz * 0.92), zToW(0, rz * 0.92)];
        pathSegmentsBuilt += emitSafePathPolyline(tileSys, guard, mapCtx, crossPtsA, pathW * 0.92, park.ring, parkPaths, false);
        pathSegmentsBuilt += emitSafePathPolyline(tileSys, guard, mapCtx, crossPtsB, pathW * 0.92, park.ring, parkPaths, false);

        // 3.2 圆形休憩广场（urbanPlazaWarm + 大型广场双圈淡色石拼花）
        const plazaR = clamp(minSide * 0.21, 4.8, 10.2);
        const plazaOpts = {
          ring: park.ring,
          maxSlope: 0.18,
          roadMargin: 2.0,
          bldgMargin: 2.0,
          elevMargin: 2.2,
        };
        let hasPlaza = false;
        if (isCircleClearForGround(guard, zcx, zcz, plazaR, plazaOpts)) {
          const outerCircle = makeCircleRing(zcx, zcz, plazaR, 14);
          buildTerrainPatch(tileSys, outerCircle, 0.092, 0.40, 'urbanPlazaWarm', mapCtx);
          if (plazaR >= 7.2) {
            const innerCircle = makeCircleRing(zcx, zcz, plazaR * 0.58, 12);
            buildTerrainPatch(tileSys, innerCircle, 0.102, 0.0, 'urbanPlazaLight', mapCtx);
          }
          parkObstacles.push({ x: zcx, z: zcz, r: plazaR + 1.4 });
          anchorPoints.push({ x: zcx, z: zcz, minR: plazaR + 2.8, maxR: plazaR + 9.5, count: 6 });
          plazasBuilt++;
          hasPlaza = true;
        }

        // 3.3 岭南中式凉亭（四角重檐 / 六角重檐）—— 仅建于较大平坦开敞区
        if (zw >= 20 && zd >= 18 && parkPavilionCount < maxPavilionsForPark) {
          // 大广场将凉亭放在中心；若想让广场中心开敞，也可偏置至一侧景观点
          let pavX = zcx;
          let pavZ = zcz;
          if (!hasPlaza && minSide >= 26) {
            const [ox, oz] = zToW(zw * 0.14, 0);
            pavX = ox;
            pavZ = oz;
          }
          if (
            pointInStaticRing(pavX, pavZ, park.ring) &&
            guard.isClearForProp(pavX, pavZ, 6.2, 2.6, 0.16)
          ) {
            const useHex = (pavilionsBuilt + idx + si) % 2 === 0;
            if (useHex) {
              buildHexPavilion(tileSys, guard, pavX, pavZ, rotY + Math.PI / 6);
            } else {
              buildSquarePavilion(tileSys, guard, pavX, pavZ, rotY, flagship || minSide >= 30);
            }
            parkObstacles.push({ x: pavX, z: pavZ, r: 6.4 });
            anchorPoints.push({ x: pavX, z: pavZ, minR: 7.8, maxR: 15.0, count: 6 });
            pavilionsBuilt++;
            parkPavilionCount++;
          }
        }

        // 3.4 木质花架长廊（沿主要园路外侧布置）
        if (zw >= 24 && zd >= 20) {
          const pergLen = clamp(zw * 0.28, 9.5, 13.5);
          const pergW = 3.2;
          const sideSign = (si % 2 === 0) ? 1 : -1;
          const [px, pz] = zToW(0, sideSign * (rz * 0.88 + 2.4));
          const [pEndA_x, pEndA_z] = zToW(-pergLen * 0.48, sideSign * (rz * 0.88 + 2.4));
          const [pEndB_x, pEndB_z] = zToW(pergLen * 0.48, sideSign * (rz * 0.88 + 2.4));

          if (
            pointInStaticRing(px, pz, park.ring) &&
            pointInStaticRing(pEndA_x, pEndA_z, park.ring) &&
            pointInStaticRing(pEndB_x, pEndB_z, park.ring) &&
            guard.isClearForProp(px, pz, 3.0, 2.2, 0.16) &&
            guard.isClearForProp(pEndA_x, pEndA_z, 2.2, 2.0, 0.17) &&
            guard.isClearForProp(pEndB_x, pEndB_z, 2.2, 2.0, 0.17)
          ) {
            // 花架下暖色铺装条
            if (isOrientedRectClearForGround(guard, px, pz, pergLen + 1.6, pergW + 1.4, rotY, plazaOpts)) {
              buildOrientedGroundRect(tileSys, px, pz, pergLen + 1.6, pergW + 1.4, rotY, 0.084, 0.35, 'urbanParkPath', mapCtx);
            }
            buildTimberPergola(tileSys, guard, px, pz, pergLen, pergW, sideSign > 0 ? rotY + Math.PI : rotY);
            parkObstacles.push({ x: px, z: pz, r: pergLen * 0.52 + 1.5 });
            pergolasBuilt++;
            benchesBuilt += 2;
          }
        }

        // 3.5 广场边缘与步道旁休憩座椅（面朝广场中心）
        if (hasPlaza) {
          const benchCount = plazaR >= 7.0 ? 4 : 2;
          const bDist = plazaR - 0.85;
          for (let bi = 0; bi < benchCount; bi++) {
            const ba = rotY + (bi + 0.5) * ((Math.PI * 2) / benchCount);
            const bx = zcx + Math.cos(ba) * bDist;
            const bz = zcz - Math.sin(ba) * bDist;
            if (!pointInStaticRing(bx, bz, park.ring)) continue;
            if (!guard.isClearForProp(bx, bz, 1.4, 1.8, 0.18)) continue;
            // 座椅朝向中心：局部 +Z = (-cos(ba), sin(ba)) => rotY = atan2(-cos(ba), -sin(ba))
            const benchRot = Math.atan2(-Math.cos(ba), -Math.sin(ba));
            buildParkBench(tileSys, guard, bx, bz, benchRot);
            benchesBuilt++;
          }
        }
      }
    }

    /* ------------------------------------------------------------------------
     * 4. 亚热带柳州公园林荫树群（香樟 / 大榕树 / 洋紫荆 / 南亚棕榈）
     * ------------------------------------------------------------------------ */
    const rawQuota = Math.round((weights[idx] / totalWeight) * GLOBAL_TREE_TARGET);
    const treeQuota = garden ? (garden.quota??590) : clamp(rawQuota, area >= 1200 ? 6 : 3, 620);
    const placedHere = scatterParkTrees(
      tileSys,
      guard,
      park,
      bbox,
      rng,
      treeQuota,
      parkObstacles,
      parkPaths,
      anchorPoints,
      garden
    );
    treesPlaced += placedHere;
    parksBuilt++;
  }

  const group = finalizeUrbanGroup('UrbanParks', tileSys, materialLib);
  group.userData.stats = {
    ...group.userData.stats,
    parksBuilt,
    gatesBuilt,
    lawnPatchesBuilt,
    pathSegmentsBuilt,
    plazasBuilt,
    pavilionsBuilt,
    pergolasBuilt,
    benchesBuilt,
    wallSegmentsBuilt,
    treesPlaced,
  };
  return group;
}
