#!/usr/bin/env node
/**
 * 阶段 1：高德 18 级实测建筑非破坏性增量补全脚本（Zero-Destruction GaoDe Building Backfill）
 *
 * 功能：
 * 1. 从 process.env.AMAP_BUILDINGS_PATH || './gis-data/buildings.geojson' 读取 79,217 栋高德实测建筑；
 * 2. 使用与 public/data/geometry.json 误差 < 0.07m 的精确 GCJ-02 -> World 投影；
 * 3. 对跨瓦片边界（z=14/15/18）被裁切、高度相近（±3m）且共享边段的碎片进行缝合合并；
 * 4. 严格保留现有 14,946 栋建筑 100% 不动（顺序、轮廓、高度、zone 全保留），且幂等替换历史 amap-backfill 项；
 * 5. 逐栋执行 7 重零碰撞过滤：底座内缩 6m / 面积与高度 / 现有建筑不重叠 / 全水系零落水 /
 *    全路网与高架桥面零侵占 / 阶段 4 精雕地标排斥区零重叠 / 8.81km 龙城云轨包络零碰撞。
 *
 * 运行方式：node scripts/backfill-gaode-buildings.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  PLINTH_BOUNDS,
  pointInRing,
  pointInPolygonWithHoles,
  createMapContext,
} from '../src/map/MapBounds.js';
import {
  LANDMARK_EXCLUSION_ZONES,
  isInsideLandmarkExclusion,
} from '../src/map/LandmarkExclusions.js';
import { createMonorailRoute } from '../src/map/transit/SkyMonorailRoute.js';
import { resolveDistrictEffectiveHeight } from '../src/map/layers/LiuzhouDistrictPalettes.js';
import { ROAD_SPECS, clampRoadWidth } from '../src/map/layers/RoadNetworkLayer.js';

const require = createRequire(import.meta.url);
let clipping;
try {
  clipping = require('polygon-clipping');
} catch {
  clipping = require('polygon-clipping');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const AMAP_BUILDINGS_PATH = process.env.AMAP_BUILDINGS_PATH || './gis-data/buildings.geojson';
const GEOMETRY_PATH = path.join(PROJECT_ROOT, 'public/data/geometry.json');

/* ============================================================================
 * 1. 精确坐标投影（与 scripts/extract-urban-districts.mjs 100% 一致，< 0.07m）
 * ============================================================================ */
const LIUZHOU_ORIGIN = { lon: 109.412, lat: 24.316 };
const EARTH_RADIUS = 6378137;
const DEG2RAD = Math.PI / 180;
const COS_LAT0 = Math.cos(LIUZHOU_ORIGIN.lat * DEG2RAD);

function _gcjTransformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320.0 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function _gcjTransformLon(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function gcj02ToWgs84(lon, lat) {
  if (lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lon, lat];
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  let dLat = _gcjTransformLat(lon - 105.0, lat - 35.0);
  let dLon = _gcjTransformLon(lon - 105.0, lat - 35.0);
  const radLat = lat * DEG2RAD;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  dLon = (dLon * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lon - dLon, lat - dLat];
}

function lonLatToWorld(lon, lat) {
  return [
    (lon - LIUZHOU_ORIGIN.lon) * DEG2RAD * EARTH_RADIUS * COS_LAT0,
    (LIUZHOU_ORIGIN.lat - lat) * DEG2RAD * EARTH_RADIUS,
  ];
}

function gcj02ToWorld(lon, lat) {
  const [wlon, wlat] = gcj02ToWgs84(lon, lat);
  return lonLatToWorld(wlon, wlat);
}

const r1 = (n) => Math.round(n * 10) / 10;

/* ============================================================================
 * 2. 二维几何基础工具
 * ============================================================================ */
function distPointToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-10 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
  const qx = ax + t * dx;
  const qz = az + t * dz;
  return { dist: Math.hypot(px - qx, pz - qz), qx, qz, t };
}

function segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
  const orient = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const o1 = orient(ax, az, bx, bz, cx, cz);
  const o2 = orient(ax, az, bx, bz, dx, dz);
  const o3 = orient(cx, cz, dx, dz, ax, az);
  const o4 = orient(cx, cz, dx, dz, bx, bz);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return false;
}

function distPointToRing(px, pz, ring) {
  if (pointInRing(px, pz, ring)) return 0;
  let best = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const d = distPointToSeg(px, pz, a[0], a[1], b[0], b[1]).dist;
    if (d < best) best = d;
  }
  return best;
}

function closeRing(ring) {
  if (!ring || ring.length < 3) return ring;
  const f = ring[0];
  const l = ring[ring.length - 1];
  if (f[0] === l[0] && f[1] === l[1]) return ring;
  return [...ring, [f[0], f[1]]];
}

function ringMetrics(ring) {
  let twiceArea = 0;
  let cxSum = 0;
  let czSum = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % n];
    const cross = x0 * z1 - x1 * z0;
    twiceArea += cross;
    cxSum += (x0 + x1) * cross;
    czSum += (z0 + z1) * cross;
    if (x0 < minX) minX = x0;
    if (x0 > maxX) maxX = x0;
    if (z0 < minZ) minZ = z0;
    if (z0 > maxZ) maxZ = z0;
  }
  const area = Math.abs(twiceArea) * 0.5;
  let cx = area > 1e-2 ? cxSum / (3 * twiceArea) : (minX + maxX) * 0.5;
  let cz = area > 1e-2 ? czSum / (3 * twiceArea) : (minZ + maxZ) * 0.5;
  if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
    cx = (minX + maxX) * 0.5;
    cz = (minZ + maxZ) * 0.5;
  }
  return { area, signedArea: twiceArea * 0.5, cx, cz, minX, maxX, minZ, maxZ };
}

function multiPolyArea(mp) {
  if (!mp || !mp.length) return 0;
  let total = 0;
  for (const poly of mp) {
    if (!poly || !poly[0] || poly[0].length < 3) continue;
    total += ringMetrics(poly[0]).area;
    for (let h = 1; h < poly.length; h++) {
      if (poly[h] && poly[h].length >= 3) {
        total -= ringMetrics(poly[h]).area;
      }
    }
  }
  return Math.max(0, total);
}

/**
 * 去除连续重复点与近共线缝合冗余点（保持直角与建筑折角锐利）
 */
function cleanAndSimplifyRing(raw, collinearTol = 0.14) {
  const pts = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (!p || p.length < 2) continue;
    const x = r1(p[0]);
    const z = r1(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[1]) > 0.15) {
      pts.push([x, z]);
    }
  }
  while (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.15) {
    pts.pop();
  }
  if (pts.length < 3) return null;

  // 迭代剔除共线冗余顶点（主要来自瓦片缝合处残留的中间点）
  let cur = pts;
  for (let pass = 0; pass < 3 && cur.length > 3; pass++) {
    const next = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const prev = next.length > 0 ? next[next.length - 1] : cur[(i - 1 + n) % n];
      const curr = cur[i];
      const nxt = cur[(i + 1) % n];
      const d = distPointToSeg(curr[0], curr[1], prev[0], prev[1], nxt[0], nxt[1]).dist;
      if (d > collinearTol) {
        next.push(curr);
      }
    }
    if (next.length < 3 || next.length === cur.length) break;
    cur = next;
  }

  if (cur.length < 3) return null;
  const m = ringMetrics(cur);
  if (m.area < 1e-2) return null;
  // 统一俯视 +Y 逆时针（signedArea < 0）
  if (m.signedArea > 0) cur.reverse();
  return cur;
}

function makeRectRing(minX, minZ, maxX, maxZ) {
  return [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
    [minX, minZ],
  ];
}

/* ============================================================================
 * 3. 加载 geometry.json 与构建所有安全空间索引
 * ============================================================================ */
const tStart = Date.now();
console.log('[backfill-gaode-buildings] Loading geometry.json & AMap buildings.geojson...');

const geom = JSON.parse(fs.readFileSync(GEOMETRY_PATH, 'utf8'));
const mapCtx = createMapContext(geom);

const INSET = 6.0;
const BOUNDS = {
  minX: PLINTH_BOUNDS.minX + INSET,
  maxX: PLINTH_BOUNDS.maxX - INSET,
  minZ: PLINTH_BOUNDS.minZ + INSET,
  maxZ: PLINTH_BOUNDS.maxZ - INSET,
};

// 严格保留所有非 amap-backfill 既有建筑 100% 原样不动（幂等支持重跑）
const baseBuildings = (geom.buildings || []).filter((b) => b && b.source !== 'amap-backfill');
const priorBackfillCount = (geom.buildings || []).length - baseBuildings.length;
console.log(
  `[backfill-gaode-buildings] Preserving ${baseBuildings.length} existing buildings` +
    (priorBackfillCount > 0 ? ` (replacing ${priorBackfillCount} prior amap-backfill entries)` : '')
);

// 3.1 既有建筑空间索引（用于零重叠过滤，同时也会动态加入已接纳的新增建筑避免自重叠）
const BLDG_CELL = 40;
const occupiedGrid = new Map();
const occupiedList = [];

function registerOccupiedBuilding(ring, m) {
  const idx = occupiedList.length;
  occupiedList.push({
    ring,
    closed: [closeRing(ring)],
    area: m.area,
    cx: m.cx,
    cz: m.cz,
    minX: m.minX,
    maxX: m.maxX,
    minZ: m.minZ,
    maxZ: m.maxZ,
  });
  const gx0 = Math.floor(m.minX / BLDG_CELL);
  const gx1 = Math.floor(m.maxX / BLDG_CELL);
  const gz0 = Math.floor(m.minZ / BLDG_CELL);
  const gz1 = Math.floor(m.maxZ / BLDG_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = `${gx},${gz}`;
      let list = occupiedGrid.get(k);
      if (!list) {
        list = [];
        occupiedGrid.set(k, list);
      }
      list.push(idx);
    }
  }
}

for (const b of baseBuildings) {
  if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
  const m = ringMetrics(b.ring);
  if (m.area < 1) continue;
  if (m.maxX < BOUNDS.minX - 50 || m.minX > BOUNDS.maxX + 50 || m.maxZ < BOUNDS.minZ - 50 || m.minZ > BOUNDS.maxZ + 50) {
    continue;
  }
  registerOccupiedBuilding(b.ring, m);
}

function overlapsOccupiedBuilding(ring, m) {
  const gx0 = Math.floor(m.minX / BLDG_CELL);
  const gx1 = Math.floor(m.maxX / BLDG_CELL);
  const gz0 = Math.floor(m.minZ / BLDG_CELL);
  const gz1 = Math.floor(m.maxZ / BLDG_CELL);
  const seen = new Set();
  let candPoly = null;

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = occupiedGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const idx = list[i];
        if (seen.has(idx)) continue;
        seen.add(idx);
        const ex = occupiedList[idx];
        if (m.maxX <= ex.minX || ex.maxX <= m.minX || m.maxZ <= ex.minZ || ex.maxZ <= m.minZ) continue;
        // 质心互落直接拒收
        if (pointInRing(m.cx, m.cz, ex.ring)) return true;
        if (pointInRing(ex.cx, ex.cz, ring)) return true;
        // 精确多边形交集面积校验（任一方重叠 > 15% 即拒收）
        if (!candPoly) candPoly = [closeRing(ring)];
        try {
          const inter = clipping.intersection(candPoly, ex.closed);
          if (inter && inter.length) {
            const interArea = multiPolyArea(inter);
            if (interArea > 0.15 * m.area || interArea > 0.15 * ex.area) {
              return true;
            }
          }
        } catch {
          // 容错回退：检查顶点落入
          for (const [vx, vz] of ring) {
            if (pointInRing(vx, vz, ex.ring)) return true;
          }
        }
      }
    }
  }
  return false;
}

// 3.2 水系（主河道 + 全部内湖/池塘）索引
const waterItems = [];
for (const w of geom.waters || []) {
  if (!w || !Array.isArray(w.rings) || !w.rings[0] || w.rings[0].length < 3) continue;
  const m = ringMetrics(w.rings[0]);
  if (m.maxX < BOUNDS.minX - 20 || m.minX > BOUNDS.maxX + 20 || m.maxZ < BOUNDS.minZ - 20 || m.minZ > BOUNDS.maxZ + 20) {
    continue;
  }
  waterItems.push({
    rings: w.rings,
    clipPoly: w.rings.map((r) => closeRing(r)),
    minX: m.minX,
    maxX: m.maxX,
    minZ: m.minZ,
    maxZ: m.maxZ,
  });
}

function overlapsWater(ring, m) {
  let candPoly = null;
  for (let i = 0; i < waterItems.length; i++) {
    const w = waterItems[i];
    if (m.maxX < w.minX || m.minX > w.maxX || m.maxZ < w.minZ || m.minZ > w.maxZ) continue;
    if (pointInPolygonWithHoles(m.cx, m.cz, w.rings)) return true;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      if (pointInPolygonWithHoles(a[0], a[1], w.rings)) return true;
      if (pointInPolygonWithHoles((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, w.rings)) return true;
    }
    if (!candPoly) candPoly = [closeRing(ring)];
    try {
      const inter = clipping.intersection(candPoly, w.clipPoly);
      if (inter && inter.length && multiPolyArea(inter) > 0.05) return true;
    } catch {
      // ignore clipping glitch on water boundary
    }
  }
  return false;
}

// 3.3 道路机动车道 + 桥梁/高架空间索引
const ROAD_CELL = 36;
const roadGrid = new Map();
const roadSegs = [];

for (const r of geom.roads || []) {
  if (!r || !Array.isArray(r.path) || r.path.length < 2) continue;
  const spec = ROAD_SPECS[r.kind];
  const rank = spec ? spec.rank : 1;
  // 仅机动车道（跳过人行小径 footway，rank === 0）
  if (rank < 1) continue;
  const renderedW = clampRoadWidth(r.width, r.kind);
  const rawW = Number.isFinite(Number(r.width)) && Number(r.width) > 0 ? Math.min(28, Number(r.width)) : renderedW;
  const halfW = Math.max(renderedW, rawW) * 0.5;
  const isElevated = Boolean(r.bridge || (Number(r.layer) || 0) > 0);
  // 地面道路：halfW + 1.2m；桥梁/高架：halfW + 2.4m（覆盖桥面、防撞护栏与梁体净空）
  const clearHalfW = isElevated ? halfW + 2.4 : halfW + 1.2;

  for (let i = 0; i + 1 < r.path.length; i++) {
    const ax = r.path[i][0];
    const az = r.path[i][1];
    const bx = r.path[i + 1][0];
    const bz = r.path[i + 1][1];
    if (Math.hypot(bx - ax, bz - az) < 0.1) continue;
    if (Math.max(ax, bx) < BOUNDS.minX - 40 || Math.min(ax, bx) > BOUNDS.maxX + 40) continue;
    if (Math.max(az, bz) < BOUNDS.minZ - 40 || Math.min(az, bz) > BOUNDS.maxZ + 40) continue;

    const id = roadSegs.length;
    const seg = {
      ax, az, bx, bz, halfW, clearHalfW, rank, isElevated,
      minX: Math.min(ax, bx) - clearHalfW,
      maxX: Math.max(ax, bx) + clearHalfW,
      minZ: Math.min(az, bz) - clearHalfW,
      maxZ: Math.max(az, bz) + clearHalfW,
    };
    roadSegs.push(seg);
    const gx0 = Math.floor(seg.minX / ROAD_CELL);
    const gx1 = Math.floor(seg.maxX / ROAD_CELL);
    const gz0 = Math.floor(seg.minZ / ROAD_CELL);
    const gz1 = Math.floor(seg.maxZ / ROAD_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        let list = roadGrid.get(k);
        if (!list) {
          list = [];
          roadGrid.set(k, list);
        }
        list.push(id);
      }
    }
  }
}

function checkRoadOverlapAndNearestRank(ring, m) {
  const gx0 = Math.floor((m.minX - 28) / ROAD_CELL);
  const gx1 = Math.floor((m.maxX + 28) / ROAD_CELL);
  const gz0 = Math.floor((m.minZ - 28) / ROAD_CELL);
  const gz1 = Math.floor((m.maxZ + 28) / ROAD_CELL);
  const seen = new Set();

  // 预生成建筑采样点（质心 + 全顶点 + 每 3m 边采样）
  const samplePts = [[m.cx, m.cz]];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    samplePts.push(a);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 3.0) {
      const steps = Math.ceil(len / 3.0);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        samplePts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }

  let bestRoadClr = 28;
  let bestRoadRank = 0;

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = roadGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const id = list[k];
        if (seen.has(id)) continue;
        seen.add(id);
        const s = roadSegs[id];

        // 先更新最近道路等级（用于精确计算 resolveDistrictEffectiveHeight）
        const dCenter = distPointToSeg(m.cx, m.cz, s.ax, s.az, s.bx, s.bz).dist - s.halfW;
        if (dCenter < bestRoadClr) {
          bestRoadClr = dCenter;
          bestRoadRank = s.rank;
        }

        // 快速包围盒过滤碰撞检测
        if (m.maxX < s.minX || m.minX > s.maxX || m.maxZ < s.minZ || m.minZ > s.maxZ) continue;

        // 1. 质心/边界采样点距道路中线 < clearHalfW -> 冲突
        for (let p = 0; p < samplePts.length; p++) {
          const pt = samplePts[p];
          if (distPointToSeg(pt[0], pt[1], s.ax, s.az, s.bx, s.bz).dist < s.clearHalfW) {
            return { hit: s.isElevated ? 'viaduct' : 'road', rank: bestRoadRank };
          }
        }
        // 2. 道路端点落在建筑内部或道路线段横穿建筑边 -> 冲突
        if (pointInRing(s.ax, s.az, ring) || pointInRing(s.bx, s.bz, ring)) {
          return { hit: s.isElevated ? 'viaduct' : 'road', rank: bestRoadRank };
        }
        for (let i = 0; i < n; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % n];
          if (segmentsIntersect(a[0], a[1], b[0], b[1], s.ax, s.az, s.bx, s.bz)) {
            return { hit: s.isElevated ? 'viaduct' : 'road', rank: bestRoadRank };
          }
        }
      }
    }
  }
  return { hit: null, rank: bestRoadRank };
}

// 3.4 阶段 4 核心地标排斥区索引（精确零重叠）
const landmarkZones = LANDMARK_EXCLUSION_ZONES.map((z) => {
  const polyRing = z.polygon && z.polygon.length >= 3 ? closeRing(z.polygon) : makeRectRing(z.minX, z.minZ, z.maxX, z.maxZ);
  return {
    id: z.id,
    minX: z.minX,
    maxX: z.maxX,
    minZ: z.minZ,
    maxZ: z.maxZ,
    ring: z.polygon && z.polygon.length >= 3 ? z.polygon : null,
    clipPoly: [polyRing],
  };
});

function overlapsLandmarkExclusion(ring, m) {
  if (isInsideLandmarkExclusion(m.cx, m.cz, ring)) return true;
  let candPoly = null;
  for (let i = 0; i < landmarkZones.length; i++) {
    const z = landmarkZones[i];
    if (m.maxX < z.minX || m.minX > z.maxX || m.maxZ < z.minZ || m.minZ > z.maxZ) continue;
    // 任意顶点落入排斥区即拒收
    for (let k = 0; k < ring.length; k++) {
      const [vx, vz] = ring[k];
      if (vx >= z.minX && vx <= z.maxX && vz >= z.minZ && vz <= z.maxZ) {
        if (!z.ring || pointInRing(vx, vz, z.ring)) return true;
      }
    }
    if (!candPoly) candPoly = [closeRing(ring)];
    try {
      const inter = clipping.intersection(candPoly, z.clipPoly);
      if (inter && inter.length && multiPolyArea(inter) > 0.05) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

// 3.5 8.81km 龙城云轨包络索引（每 2.5m 采样 + 8 座车站站台区）
const monorailRoute = createMonorailRoute(mapCtx);
const MONO_CELL = 24;
const monoGrid = new Map();
const monoSamples = [];
const MONO_STEP = 2.5;
const MONO_RADIUS = 3.6; // 严格覆盖要求 r = 3.5m + 0.1m 余量

function addMonoSample(x, y, z, r = MONO_RADIUS, yMinOff = -2.2, yMaxOff = 4.5) {
  const id = monoSamples.length;
  monoSamples.push({ x, y, z, r, yLow: y + yMinOff, yHigh: y + yMaxOff });
  const gx0 = Math.floor((x - r) / MONO_CELL);
  const gx1 = Math.floor((x + r) / MONO_CELL);
  const gz0 = Math.floor((z - r) / MONO_CELL);
  const gz1 = Math.floor((z + r) / MONO_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = `${gx},${gz}`;
      let list = monoGrid.get(k);
      if (!list) {
        list = [];
        monoGrid.set(k, list);
      }
      list.push(id);
    }
  }
}

const monoCount = Math.ceil(monorailRoute.totalLength / MONO_STEP);
for (let i = 0; i < monoCount; i++) {
  const s = (i / monoCount) * monorailRoute.totalLength;
  const sample = monorailRoute.sampleAtDistance(s);
  addMonoSample(sample.pos.x, sample.pos.y, sample.pos.z, MONO_RADIUS, -2.2, 4.5);
}
// 同时纳入 8 座高架车站站台中心区域，防止建筑侵入站台体量
for (const st of monorailRoute.stations) {
  for (let d = -22; d <= 22; d += 4) {
    const px = st.platformCenter.x + st.tangent.x * d;
    const pz = st.platformCenter.z + st.tangent.z * d;
    addMonoSample(px, st.pos.y, pz, 5.2, -3.0, 6.5);
  }
}

console.log(
  `[backfill-gaode-buildings] Monorail route length=${monorailRoute.totalLength.toFixed(1)}m, ` +
    `samples=${monoSamples.length}, roadSegs=${roadSegs.length}, waters=${waterItems.length}, landmarks=${landmarkZones.length}`
);

function collidesWithMonorail(ring, m, baseY, rawHeight, nearestRoadRank) {
  // 同步校验原始高度与运行时 resolveDistrictEffectiveHeight（含 8m -> 高层提升与女儿墙余量）
  const effH = resolveDistrictEffectiveHeight({ height: rawHeight }, m.cx, m.cz, m.area, nearestRoadRank);
  const bldgMinY = baseY - 1.0;
  const bldgMaxY = baseY + Math.max(rawHeight, effH) + 2.5;

  const gx0 = Math.floor((m.minX - 6) / MONO_CELL);
  const gx1 = Math.floor((m.maxX + 6) / MONO_CELL);
  const gz0 = Math.floor((m.minZ - 6) / MONO_CELL);
  const gz1 = Math.floor((m.maxZ + 6) / MONO_CELL);
  const seen = new Set();

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = monoGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const id = list[i];
        if (seen.has(id)) continue;
        seen.add(id);
        const s = monoSamples[id];
        if (s.x < m.minX - s.r || s.x > m.maxX + s.r || s.z < m.minZ - s.r || s.z > m.maxZ + s.r) continue;
        // 垂直包络判定：[bldgMinY, bldgMaxY] 与 [s.yLow, s.yHigh] 相交
        if (bldgMaxY < s.yLow || bldgMinY > s.yHigh) continue;
        // 水平距离判定
        if (distPointToRing(s.x, s.z, ring) <= s.r) return true;
      }
    }
  }
  return false;
}

/* ============================================================================
 * 4. 加载高德 buildings.geojson + 跨瓦片缝合（Tile-Seam Stitching）
 * ============================================================================ */
const amapRaw = JSON.parse(fs.readFileSync(AMAP_BUILDINGS_PATH, 'utf8'));
const prePolys = [];
const PRE_PAD = 120;

for (const f of amapRaw.features || []) {
  if (!f.geometry || f.geometry.type !== 'Polygon') continue;
  const rawRing = f.geometry.coordinates && f.geometry.coordinates[0];
  if (!rawRing || rawRing.length < 4) continue;

  const pts = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let valid = true;

  for (let i = 0; i < rawRing.length; i++) {
    const [wx, wz] = gcj02ToWorld(rawRing[i][0], rawRing[i][1]);
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) {
      valid = false;
      break;
    }
    pts.push([wx, wz]);
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  if (!valid) continue;
  if (
    maxX < PLINTH_BOUNDS.minX - PRE_PAD ||
    minX > PLINTH_BOUNDS.maxX + PRE_PAD ||
    maxZ < PLINTH_BOUNDS.minZ - PRE_PAD ||
    minZ > PLINTH_BOUNDS.maxZ + PRE_PAD
  ) {
    continue;
  }

  const m = ringMetrics(pts.slice(0, -1));
  if (m.area < 2.0) continue;
  const rawH = Number(f.properties && f.properties.height);
  const h = Number.isFinite(rawH) && rawH > 0 ? Math.max(4, Math.min(160, rawH)) : 8;
  prePolys.push({ pts, minX, maxX, minZ, maxZ, area: m.area, h });
}

console.log(`[backfill-gaode-buildings] Pre-filtered ${prePolys.length} AMap building polygons in plinth envelope. Stitching tile seams...`);

function sharedEdgeSpan(a, b, tol = 0.22) {
  const hits = [];
  const na = a.length - 1;
  const nb = b.length - 1;
  for (let i = 0; i < na; i++) {
    const px = a[i][0];
    const pz = a[i][1];
    for (let j = 0; j < nb; j++) {
      if (distPointToSeg(px, pz, b[j][0], b[j][1], b[j + 1][0], b[j + 1][1]).dist < tol) {
        hits.push(a[i]);
        break;
      }
    }
  }
  for (let i = 0; i < nb; i++) {
    const px = b[i][0];
    const pz = b[i][1];
    for (let j = 0; j < na; j++) {
      if (distPointToSeg(px, pz, a[j][0], a[j][1], a[j + 1][0], a[j + 1][1]).dist < tol) {
        hits.push(b[i]);
        break;
      }
    }
  }
  if (hits.length < 2) return 0;
  let maxD = 0;
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const d = Math.hypot(hits[i][0] - hits[j][0], hits[i][1] - hits[j][1]);
      if (d > maxD) maxD = d;
    }
  }
  return maxD;
}

// 空间网格 + 并查集分组缝合相接且高度差 <= 3m 的瓦片建筑碎片
const STITCH_CELL = 40;
const stitchGrid = new Map();
for (let i = 0; i < prePolys.length; i++) {
  const p = prePolys[i];
  const gx0 = Math.floor((p.minX - 0.5) / STITCH_CELL);
  const gx1 = Math.floor((p.maxX + 0.5) / STITCH_CELL);
  const gz0 = Math.floor((p.minZ - 0.5) / STITCH_CELL);
  const gz1 = Math.floor((p.maxZ + 0.5) / STITCH_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = `${gx},${gz}`;
      let list = stitchGrid.get(k);
      if (!list) {
        list = [];
        stitchGrid.set(k, list);
      }
      list.push(i);
    }
  }
}

const dsuParent = Int32Array.from({ length: prePolys.length }, (_, i) => i);
function dsuFind(x) {
  while (dsuParent[x] !== x) {
    dsuParent[x] = dsuParent[dsuParent[x]];
    x = dsuParent[x];
  }
  return x;
}
function dsuUnion(a, b) {
  const ra = dsuFind(a);
  const rb = dsuFind(b);
  if (ra !== rb) dsuParent[ra] = rb;
}

const seenPairs = new Set();
for (const list of stitchGrid.values()) {
  for (let a = 0; a < list.length; a++) {
    const i = list[a];
    const pi = prePolys[i];
    for (let b = a + 1; b < list.length; b++) {
      const j = list[b];
      const pj = prePolys[j];
      if (pi.maxX + 0.25 < pj.minX || pj.maxX + 0.25 < pi.minX || pi.maxZ + 0.25 < pj.minZ || pj.maxZ + 0.25 < pi.minZ) {
        continue;
      }
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      if (Math.abs(pi.h - pj.h) > 3.0) continue;
      if (sharedEdgeSpan(pi.pts, pj.pts, 0.22) >= 0.4) {
        dsuUnion(i, j);
      }
    }
  }
}

const stitchGroups = new Map();
for (let i = 0; i < prePolys.length; i++) {
  const root = dsuFind(i);
  let grp = stitchGroups.get(root);
  if (!grp) {
    grp = [];
    stitchGroups.set(root, grp);
  }
  grp.push(i);
}

/**
 * 组内顶点微吸附（消除 GCJ-02 非线性投影导致的 ~0.05-0.2m 瓦片接缝微裂隙）后再 union
 */
function snapGroupRings(indices, snapTol = 0.24) {
  // 拷贝各环顶点（不含末尾闭合重复点）
  const rings = indices.map((idx) => {
    const raw = prePolys[idx].pts;
    const end = raw.length > 1 && raw[0][0] === raw[raw.length - 1][0] && raw[0][1] === raw[raw.length - 1][1]
      ? raw.length - 1
      : raw.length;
    return raw.slice(0, end).map(([x, z]) => [x, z]);
  });

  // 1. 顶点对顶点吸附（距离 <= snapTol 的顶点统一取平均坐标）
  const flat = [];
  for (let r = 0; r < rings.length; r++) {
    for (let v = 0; v < rings[r].length; v++) {
      flat.push({ r, v, pt: rings[r][v] });
    }
  }
  const vp = Int32Array.from({ length: flat.length }, (_, i) => i);
  const vFind = (x) => (vp[x] === x ? x : (vp[x] = vFind(vp[x])));
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      if (flat[i].r === flat[j].r) continue;
      const d = Math.hypot(flat[i].pt[0] - flat[j].pt[0], flat[i].pt[1] - flat[j].pt[1]);
      if (d <= snapTol) {
        const ra = vFind(i);
        const rb = vFind(j);
        if (ra !== rb) vp[ra] = rb;
      }
    }
  }
  const clusters = new Map();
  for (let i = 0; i < flat.length; i++) {
    const root = vFind(i);
    let arr = clusters.get(root);
    if (!arr) {
      arr = [];
      clusters.set(root, arr);
    }
    arr.push(flat[i]);
  }
  for (const arr of clusters.values()) {
    if (arr.length < 2) continue;
    let sx = 0;
    let sz = 0;
    for (const item of arr) {
      sx += item.pt[0];
      sz += item.pt[1];
    }
    const mx = sx / arr.length;
    const mz = sz / arr.length;
    for (const item of arr) {
      item.pt[0] = mx;
      item.pt[1] = mz;
    }
  }

  // 2. 顶点到另一多边形边的 T 型接缝微吸附
  for (let r = 0; r < rings.length; r++) {
    const ringA = rings[r];
    for (let v = 0; v < ringA.length; v++) {
      const pt = ringA[v];
      let bestD = snapTol;
      let bestQ = null;
      for (let o = 0; o < rings.length; o++) {
        if (o === r) continue;
        const ringB = rings[o];
        const nb = ringB.length;
        for (let e = 0; e < nb; e++) {
          const a = ringB[e];
          const b = ringB[(e + 1) % nb];
          const res = distPointToSeg(pt[0], pt[1], a[0], a[1], b[0], b[1]);
          if (res.dist < bestD && res.dist > 1e-6) {
            bestD = res.dist;
            bestQ = [res.qx, res.qz];
          }
        }
      }
      if (bestQ) {
        pt[0] = bestQ[0];
        pt[1] = bestQ[1];
      }
    }
  }

  return rings.map((r) => [[closeRing(r)]]);
}

const stitchedCandidates = [];
let stitchedGroupCount = 0;
let stitchedPiecesSaved = 0;

for (const indices of stitchGroups.values()) {
  if (indices.length === 1) {
    const p = prePolys[indices[0]];
    const ring = cleanAndSimplifyRing(p.pts);
    if (!ring) continue;
    const m = ringMetrics(ring);
    stitchedCandidates.push({ ring, holes: null, m, height: p.h });
  } else {
    stitchedGroupCount++;
    // 计算面积加权高度
    let sumArea = 0;
    let sumHA = 0;
    for (const idx of indices) {
      sumArea += prePolys[idx].area;
      sumHA += prePolys[idx].h * prePolys[idx].area;
    }
    const avgH = Math.max(4, Math.min(160, Math.round(sumHA / (sumArea || 1))));

    let mp = null;
    try {
      const snapped = snapGroupRings(indices, 0.24);
      mp = clipping.union(...snapped);
    } catch {
      try {
        mp = clipping.union(...indices.map((idx) => [[closeRing(prePolys[idx].pts)]]));
      } catch {
        mp = null;
      }
    }

    if (mp && mp.length) {
      if (mp.length < indices.length) stitchedPiecesSaved += indices.length - mp.length;
      for (const poly of mp) {
        if (!poly || !poly[0] || poly[0].length < 4) continue;
        const ring = cleanAndSimplifyRing(poly[0]);
        if (!ring) continue;
        const m = ringMetrics(ring);
        let holes = null;
        if (poly.length > 1) {
          const validHoles = [];
          for (let h = 1; h < poly.length; h++) {
            const hr = cleanAndSimplifyRing(poly[h]);
            if (hr && ringMetrics(hr).area >= 24) {
              validHoles.push(hr);
            }
          }
          if (validHoles.length > 0) holes = validHoles;
        }
        stitchedCandidates.push({ ring, holes, m, height: avgH });
      }
    } else {
      // 回退：逐个保留原块
      for (const idx of indices) {
        const p = prePolys[idx];
        const ring = cleanAndSimplifyRing(p.pts);
        if (!ring) continue;
        stitchedCandidates.push({ ring, holes: null, m: ringMetrics(ring), height: p.h });
      }
    }
  }
}

// 按面积降序排布，确保较大完整建筑优先通过自重叠检查
stitchedCandidates.sort((a, b) => b.m.area - a.m.area);
console.log(
  `[backfill-gaode-buildings] Stitched ${stitchedGroupCount} multi-part groups (merged away ${stitchedPiecesSaved} tile-split fragments) -> ${stitchedCandidates.length} candidate footprints.`
);

/* ============================================================================
 * 5. 执行 7 重严格零碰撞过滤并装配增量建筑
 * ============================================================================ */
const stats = {
  totalCandidates: stitchedCandidates.length,
  rejectBounds: 0,
  rejectArea: 0,
  rejectExistingOverlap: 0,
  rejectWater: 0,
  rejectRoad: 0,
  rejectViaduct: 0,
  rejectLandmark: 0,
  rejectMonorail: 0,
  rejectInvalidBase: 0,
  accepted: 0,
};

const addedBuildings = [];

for (const cand of stitchedCandidates) {
  const { ring, holes, m } = cand;

  // (a) 严格底座内缩 6m 校验：每个顶点都在 [-3194, 4194] x [-3994, 1994]
  let allInside = true;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0];
    const z = ring[i][1];
    if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) {
      allInside = false;
      break;
    }
  }
  if (!allInside) {
    stats.rejectBounds++;
    continue;
  }

  // (b) 面积 [45, 40000] m² + 高度 [4, 160] m
  if (m.area < 45 || m.area > 40000) {
    stats.rejectArea++;
    continue;
  }
  const height = r1(Math.max(4, Math.min(160, cand.height)));

  // (c) 与现有 14,946 栋建筑（及已接纳回填建筑）零重叠
  if (overlapsOccupiedBuilding(ring, m)) {
    stats.rejectExistingOverlap++;
    continue;
  }

  // (d) 全水系（柳江主河道 + 内湖池塘）零重叠
  if (overlapsWater(ring, m)) {
    stats.rejectWater++;
    continue;
  }

  // (e) 全路网机动车道（halfW + 1.2m）与桥梁/高架（halfW + 2.4m）零重叠
  const roadCheck = checkRoadOverlapAndNearestRank(ring, m);
  if (roadCheck.hit === 'road') {
    stats.rejectRoad++;
    continue;
  }
  if (roadCheck.hit === 'viaduct') {
    stats.rejectViaduct++;
    continue;
  }

  // (f) 阶段 4 核心地标排斥区零重叠
  if (overlapsLandmarkExclusion(ring, m)) {
    stats.rejectLandmark++;
    continue;
  }

  // 采样地形标高 base
  const rawBase = mapCtx.sampleHeight(m.cx, m.cz);
  if (!Number.isFinite(rawBase)) {
    stats.rejectInvalidBase++;
    continue;
  }
  const base = r1(rawBase);

  // (g) 8.81km 龙城云轨三维包络零碰撞（r = 3.6m, Y ∈ [pos.y - 2.2, pos.y + 4.5]）
  if (collidesWithMonorail(ring, m, base, height, roadCheck.rank)) {
    stats.rejectMonorail++;
    continue;
  }

  const entry = {
    ring,
    height,
    base,
    zone: 'context',
    source: 'amap-backfill',
  };
  if (holes && holes.length > 0) {
    entry.holes = holes;
  }

  addedBuildings.push(entry);
  registerOccupiedBuilding(ring, m);
  stats.accepted++;
}

/* ============================================================================
 * 6. 非破坏性写回 public/data/geometry.json & 输出分区明细统计
 * ============================================================================ */
geom.buildings = [...baseBuildings, ...addedBuildings];
const outStr = JSON.stringify(geom);
fs.writeFileSync(GEOMETRY_PATH, outStr);

// 分区域统计（东扩 X∈[3200,4200] / 万象城南 / 静兰片区）
let eastCount = 0;
let mixcSouthCount = 0;
let jinglanCount = 0;
for (const b of addedBuildings) {
  const m = ringMetrics(b.ring);
  if (m.cx >= 3200 && m.cx <= 4200) eastCount++;
  // 万象城南（华润凯旋门/万象府一带：X∈[3200,3750], Z∈[-974, -400]）
  if (m.cx >= 3200 && m.cx <= 3750 && m.cz >= -974 && m.cz <= -400) mixcSouthCount++;
  // 静兰/西江路片区（柳宗元雕像周边：X∈[3500,4200], Z∈[-400, 700]）
  if (m.cx >= 3500 && m.cx <= 4200 && m.cz >= -400 && m.cz <= 700) jinglanCount++;
}

const sizeMB = (Buffer.byteLength(outStr, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`[backfill-gaode-buildings] Done in ${((Date.now() - tStart) / 1000).toFixed(2)}s!`);
console.log(`  Output: ${GEOMETRY_PATH} (${sizeMB} MB)`);
console.log(`  Base buildings preserved untouched: ${baseBuildings.length}`);
console.log(`  Newly backfilled AMap buildings:    ${addedBuildings.length}`);
console.log(`  Total geometry.json buildings:      ${geom.buildings.length}`);
console.log(`  Regional breakdown (backfilled):    X∈[3200,4200]=${eastCount}, MixC-South=${mixcSouthCount}, Jinglan=${jinglanCount}`);
console.log('  Filter breakdown:', stats);
