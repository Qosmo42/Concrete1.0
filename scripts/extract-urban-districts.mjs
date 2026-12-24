#!/usr/bin/env node
/**
 * 阶段 4.7 全城功能地块离线提取脚本：
 * 从本地真实测绘 GIS（高德 GCJ-02 regions/pois + OSM WGS-84 osm-v2 + geometry.json）
 * 精确投影、瓦片无缝合并、排斥区/水体裁切、实测出入口吸附、空地矩形预计算，
 * 输出轻量级静态 JSON：public/data/urban-districts.json（浏览器零依赖直读）。
 *
 * 运行方式：node scripts/extract-urban-districts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PLINTH_BOUNDS, pointInRing } from '../src/map/MapBounds.js';
import { LANDMARK_EXCLUSION_ZONES } from '../src/map/LandmarkExclusions.js';

const require = createRequire(import.meta.url);
let clipping;
try {
  clipping = require('polygon-clipping');
} catch {
  clipping = require('polygon-clipping');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const GIS_ROOT = process.env.GIS_ROOT || './gis-data';
const CLEAN_OSM_PATH = process.env.CLEAN_OSM_PATH || './gis-data/city-clean-osm.json';
const GEOMETRY_PATH = path.join(PROJECT_ROOT, 'public/data/geometry.json');
const OUTPUT_PATH = path.join(PROJECT_ROOT, 'public/data/urban-districts.json');

/* ============================================================================
 * 1. 经实测校核的高精度坐标投影（与 public/data/geometry.json 误差 < 0.07m）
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
const r3 = (n) => Math.round(n * 1000) / 1000;

/* ============================================================================
 * 2. 几何简化、面积、外接框与多边形合并工具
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

function simplifyLine(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = tol;
    let split = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distPointToSeg(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]).dist;
      if (d > best) {
        best = d;
        split = i;
      }
    }
    if (split >= 0) {
      keep[split] = 1;
      stack.push([a, split], [split, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function compactRing(raw, tol = 1.0) {
  const pts = [];
  for (let i = 0; i < raw.length; i++) {
    const x = r1(raw[i][0]);
    const z = r1(raw[i][1]);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[1]) > 0.25) {
      pts.push([x, z]);
    }
  }
  while (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.25) {
    pts.pop();
  }
  if (pts.length < 3) return [];
  if (pts.length <= 4) return pts;
  const mid = Math.floor(pts.length / 2);
  const a = simplifyLine(pts.slice(0, mid + 1), tol).slice(0, -1);
  const b = simplifyLine([...pts.slice(mid), pts[0]], tol).slice(0, -1);
  const merged = [...a, ...b];
  return merged.length >= 3 ? merged : pts;
}

function closeRing(ring) {
  if (ring.length < 3) return ring;
  const f = ring[0];
  const l = ring[ring.length - 1];
  if (f[0] === l[0] && f[1] === l[1]) return ring;
  return [...ring, [f[0], f[1]]];
}

function ringMetrics(ring) {
  let twiceArea = 0;
  let cxSum = 0;
  let czSum = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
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

function normalizeCCW(ring) {
  const m = ringMetrics(ring);
  // 俯视 +Y 逆时针（signedArea < 0）
  if (m.signedArea > 0) return [...ring].reverse();
  return ring;
}

function mergePolygons(list) {
  if (!list.length) return [];
  let batches = list;
  while (batches.length > 1) {
    const next = [];
    for (let i = 0; i < batches.length; i += 10) {
      try {
        next.push(clipping.union(...batches.slice(i, i + 10)));
      } catch {
        // 逐个容错合并
        let acc = batches[i];
        for (let k = i + 1; k < Math.min(i + 10, batches.length); k++) {
          try {
            acc = clipping.union(acc, batches[k]);
          } catch {
            // skip malformed sliver
          }
        }
        next.push(acc);
      }
    }
    batches = next;
  }
  return batches[0] || [];
}

function safeDifference(subject, clip) {
  if (!subject || !subject.length) return [];
  if (!clip || !clip.length) return subject;
  try {
    return clipping.difference(subject, clip);
  } catch {
    return subject;
  }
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

function expandZoneRing(zone, pad = 2.0) {
  if (zone.polygon && zone.polygon.length >= 3) {
    // 围绕质心外扩 pad 米
    const m = ringMetrics(zone.polygon);
    const expanded = zone.polygon.map(([x, z]) => {
      const dx = x - m.cx;
      const dz = z - m.cz;
      const len = Math.hypot(dx, dz) || 1;
      return [r1(x + (dx / len) * pad), r1(z + (dz / len) * pad)];
    });
    return closeRing(expanded);
  }
  return makeRectRing(zone.minX - pad, zone.minZ - pad, zone.maxX + pad, zone.maxZ + pad);
}

function dominantAngleOfRing(ring) {
  // 按边缘长度加权统计 mod 90° 主轴角，确保空地矩形贴齐建筑街区朝向
  const bins = new Float64Array(90);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3) continue;
    let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    deg = ((deg % 90) + 90) % 90;
    const idx = Math.floor(deg) % 90;
    bins[idx] += len;
  }
  let bestIdx = 0;
  for (let i = 1; i < 90; i++) {
    if (bins[i] > bins[bestIdx]) bestIdx = i;
  }
  return (bestIdx * Math.PI) / 180;
}

/* ============================================================================
 * 3. 加载底层数据 & 构建地形/水系/道路/建筑/排斥区查询索引
 * ============================================================================ */
console.log('[extract-urban-districts] Loading source datasets...');
const tStart = Date.now();

const geom = JSON.parse(fs.readFileSync(GEOMETRY_PATH, 'utf8'));
const regionsRaw = JSON.parse(fs.readFileSync(path.join(GIS_ROOT, 'geojson-gcj02/regions.geojson'), 'utf8')).features;
const poisRaw = JSON.parse(fs.readFileSync(path.join(GIS_ROOT, 'geojson-gcj02/pois.geojson'), 'utf8')).features;
const osmRaw = JSON.parse(fs.readFileSync(path.join(GIS_ROOT, 'osm-v2/all.json'), 'utf8'));
const cleanOsm = JSON.parse(fs.readFileSync(CLEAN_OSM_PATH, 'utf8'));

const INSET = 6;
const CLIP_BOUNDS = {
  minX: PLINTH_BOUNDS.minX + INSET,
  maxX: PLINTH_BOUNDS.maxX - INSET,
  minZ: PLINTH_BOUNDS.minZ + INSET,
  maxZ: PLINTH_BOUNDS.maxZ - INSET,
};
const plinthPoly = [[makeRectRing(CLIP_BOUNDS.minX, CLIP_BOUNDS.minZ, CLIP_BOUNDS.maxX, CLIP_BOUNDS.maxZ)]];

// 地形采样器
const { terrain } = geom;
function sampleHeight(x, z) {
  const { minX, minZ, step, nx, nz, heights } = terrain;
  const fx = (x - minX) / step;
  const fz = (z - minZ) / step;
  const ix = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix));
  const tz = Math.max(0, Math.min(1, fz - iz));
  const i00 = iz * nx + ix;
  return (
    (heights[i00] * (1 - tx) + heights[i00 + 1] * tx) * (1 - tz) +
    (heights[i00 + nx] * (1 - tx) + heights[i00 + nx + 1] * tx) * tz
  );
}

function sampleSlope(x, z) {
  const eps = 8;
  const gx = (sampleHeight(x + eps, z) - sampleHeight(x - eps, z)) / (2 * eps);
  const gz = (sampleHeight(x, z + eps) - sampleHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(gx, gz);
}

// 阶段 4 排斥区合并掩膜（+2m 安全缓冲）
const exclPolys = LANDMARK_EXCLUSION_ZONES.map((z) => [[expandZoneRing(z, 2.0)]]);
const exclMask = mergePolygons(exclPolys);

// 柳江主河道 + 内湖池塘掩膜（仅取与底座相交部分）
const waterPolys = [];
for (const w of geom.waters || []) {
  if (!w.rings || !w.rings[0] || w.rings[0].length < 3) continue;
  const rings = w.rings.map((r) => closeRing(r));
  try {
    const inter = clipping.intersection(rings, plinthPoly[0]);
    if (inter.length) waterPolys.push(inter);
  } catch {
    // skip invalid water ring
  }
}
const waterMask = mergePolygons(waterPolys);
const forbidMask = mergePolygons([exclMask, waterMask]);

// 构建建筑空间索引（用于计算 bldgCount 与 openRects 零碰撞空地）
const BLDG_CELL = 48;
const bldgGrid = new Map();
const bldgList = [];
for (const b of geom.buildings || []) {
  if (!b.ring || b.ring.length < 3) continue;
  const m = ringMetrics(b.ring);
  if (m.maxX < CLIP_BOUNDS.minX || m.minX > CLIP_BOUNDS.maxX || m.maxZ < CLIP_BOUNDS.minZ || m.minZ > CLIP_BOUNDS.maxZ) {
    continue;
  }
  const idx = bldgList.length;
  bldgList.push({ ring: b.ring, ...m });
  const gx0 = Math.floor((m.minX - 4) / BLDG_CELL);
  const gx1 = Math.floor((m.maxX + 4) / BLDG_CELL);
  const gz0 = Math.floor((m.minZ - 4) / BLDG_CELL);
  const gz1 = Math.floor((m.maxZ + 4) / BLDG_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = `${gx},${gz}`;
      if (!bldgGrid.has(k)) bldgGrid.set(k, []);
      bldgGrid.get(k).push(idx);
    }
  }
}

function pointBlockedByBuilding(x, z, pad = 2.0) {
  const gx = Math.floor(x / BLDG_CELL);
  const gz = Math.floor(z / BLDG_CELL);
  const list = bldgGrid.get(`${gx},${gz}`);
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const b = bldgList[list[i]];
    if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) continue;
    if (pointInRing(x, z, b.ring)) return true;
    for (let k = 0; k < b.ring.length; k++) {
      const a = b.ring[k];
      const c = b.ring[(k + 1) % b.ring.length];
      if (distPointToSeg(x, z, a[0], a[1], c[0], c[1]).dist < pad) return true;
    }
  }
  return false;
}

// 构建道路空间索引（用于合成大门朝向与 openRects 道路避让）
const ROAD_RANK = {
  motorway: 5,
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  residential: 1,
  unclassified: 1,
  service: 1,
  living_street: 1,
  footway: 0,
  pedestrian: 0,
  path: 0,
  cycleway: 0,
};
const ROAD_DEFAULT_W = {
  motorway: 20,
  trunk: 18,
  primary: 15,
  secondary: 12,
  tertiary: 9.5,
  residential: 6.5,
  unclassified: 6.5,
  service: 5.0,
  living_street: 5.5,
  footway: 3.0,
  pedestrian: 4.5,
  path: 2.5,
  cycleway: 3.0,
};
const ROAD_CELL = 48;
const roadGrid = new Map();
const roadSegs = [];
for (const r of geom.roads || []) {
  if (!r.path || r.path.length < 2) continue;
  const rank = ROAD_RANK[r.kind] ?? 1;
  const w = Math.max(2.5, Math.min(28, Number(r.width) || ROAD_DEFAULT_W[r.kind] || 7));
  const halfW = w * 0.5;
  for (let i = 0; i + 1 < r.path.length; i++) {
    const ax = r.path[i][0];
    const az = r.path[i][1];
    const bx = r.path[i + 1][0];
    const bz = r.path[i + 1][1];
    if (Math.max(ax, bx) < CLIP_BOUNDS.minX - 40 || Math.min(ax, bx) > CLIP_BOUNDS.maxX + 40) continue;
    if (Math.max(az, bz) < CLIP_BOUNDS.minZ - 40 || Math.min(az, bz) > CLIP_BOUNDS.maxZ + 40) continue;
    const id = roadSegs.length;
    const seg = {
      ax, az, bx, bz, halfW, rank,
      minX: Math.min(ax, bx) - halfW - 6,
      maxX: Math.max(ax, bx) + halfW + 6,
      minZ: Math.min(az, bz) - halfW - 6,
      maxZ: Math.max(az, bz) + halfW + 6,
    };
    roadSegs.push(seg);
    const gx0 = Math.floor(seg.minX / ROAD_CELL);
    const gx1 = Math.floor(seg.maxX / ROAD_CELL);
    const gz0 = Math.floor(seg.minZ / ROAD_CELL);
    const gz1 = Math.floor(seg.maxZ / ROAD_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        if (!roadGrid.has(k)) roadGrid.set(k, []);
        roadGrid.get(k).push(id);
      }
    }
  }
}

function nearestRoadDist(x, z, minRank = 1, maxDist = 45) {
  const rCells = Math.ceil(maxDist / ROAD_CELL);
  const gx0 = Math.floor(x / ROAD_CELL) - rCells;
  const gx1 = Math.floor(x / ROAD_CELL) + rCells;
  const gz0 = Math.floor(z / ROAD_CELL) - rCells;
  const gz1 = Math.floor(z / ROAD_CELL) + rCells;
  let best = maxDist;
  let bestRank = 0;
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = roadGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const s = roadSegs[list[i]];
        if (s.rank < minRank) continue;
        if (x < s.minX - maxDist || x > s.maxX + maxDist || z < s.minZ - maxDist || z > s.maxZ + maxDist) continue;
        const d = distPointToSeg(x, z, s.ax, s.az, s.bx, s.bz).dist - s.halfW;
        if (d < best) {
          best = d;
          bestRank = s.rank;
        }
      }
    }
  }
  return { dist: best, rank: bestRank };
}

function pointBlockedByRoad(x, z, pad = 2.5) {
  const gx = Math.floor(x / ROAD_CELL);
  const gz = Math.floor(z / ROAD_CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const list = roadGrid.get(`${gx + dx},${gz + dz}`);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const s = roadSegs[list[i]];
        if (x < s.minX - pad || x > s.maxX + pad || z < s.minZ - pad || z > s.maxZ + pad) continue;
        if (distPointToSeg(x, z, s.ax, s.az, s.bx, s.bz).dist < s.halfW + pad) return true;
      }
    }
  }
  return false;
}

/* ============================================================================
 * 4. 索引高德 POI 与 实测大门（12024:1237 / 12024:1239）
 * ============================================================================ */
const POI_CELL = 100;
const poiGrid = new Map();
const gateGrid = new Map();
const allPoisInPlinth = [];

const GOV_SUBKEYS = new Set([
  '12024:1210', '12024:1211', '12024:1212', '12024:1213', '12024:1214',
  '12024:1215', '12024:1216', '12024:1217', '12024:1218', '12024:1219',
  '12024:1190', '12024:1191', '12024:1192',
]);
const MALL_SUBKEYS = new Set(['12024:561', '12024:559', '12024:554', '12024:560', '12024:562', '12024:563']);
const RES_SUBKEYS = new Set(['12024:1263', '12024:1261', '12024:1260']);
const SCHOOL_SUBKEYS = new Set([
  '12024:672', '12024:674', '12024:675', '12024:676', '12024:678', '12024:680', '12024:681', '12024:684',
]);
const HOSP_SUBKEYS = new Set(['12024:1130', '12024:1075', '12024:1076', '12024:1077', '12024:1078', '12024:1080']);
const PARK_SUBKEYS = new Set(['12024:4', '12024:9', '12024:11']);
const STATION_SUBKEYS = new Set(['12024:1356', '12024:1357', '12024:1381']);

for (const f of poisRaw) {
  const coords = f.geometry?.coordinates;
  if (!coords) continue;
  const [wx, wz] = gcj02ToWorld(coords[0], coords[1]);
  if (wx < CLIP_BOUNDS.minX - 25 || wx > CLIP_BOUNDS.maxX + 25 || wz < CLIP_BOUNDS.minZ - 25 || wz > CLIP_BOUNDS.maxZ + 25) {
    continue;
  }
  const p = f.properties || {};
  const sk = `${p.main_key}:${p.sub_key}`;
  const x = r1(wx);
  const z = r1(wz);
  const k = `${Math.floor(x / POI_CELL)},${Math.floor(z / POI_CELL)}`;

  if (sk === '12024:1237' || sk === '12024:1239') {
    if (!gateGrid.has(k)) gateGrid.set(k, []);
    gateGrid.get(k).push({ x, z, name: p.name || '出入口', isGate: sk === '12024:1237', rank: p.rank || 0 });
  } else if (p.name && p.min_zoom <= 17) {
    const item = { x, z, name: p.name, sk, mz: p.min_zoom, rank: p.rank || 0 };
    if (!poiGrid.has(k)) poiGrid.set(k, []);
    poiGrid.get(k).push(item);
    allPoisInPlinth.push(item);
  }
}

function getPoisInsideRing(ring, m) {
  const hits = [];
  const gx0 = Math.floor(m.minX / POI_CELL);
  const gx1 = Math.floor(m.maxX / POI_CELL);
  const gz0 = Math.floor(m.minZ / POI_CELL);
  const gz1 = Math.floor(m.maxZ / POI_CELL);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = poiGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (const pt of list) {
        if (pt.x < m.minX || pt.x > m.maxX || pt.z < m.minZ || pt.z > m.maxZ) continue;
        if (pointInRing(pt.x, pt.z, ring)) hits.push(pt);
      }
    }
  }
  hits.sort((a, b) => a.mz - b.mz || b.rank - a.rank);
  return hits;
}

function pickBestName(pois, preferredSet, fallback = '') {
  if (!pois.length) return fallback;
  if (preferredSet) {
    const pref = pois.find((p) => preferredSet.has(p.sk) && !/^(停车场|地面停车场|地下停车场|\d+栋|\d+号楼|出入口)$/.test(p.name));
    if (pref) return pref.name;
  }
  const clean = pois.find((p) => !/^(停车场|地面停车场|地下停车场|露天停车场|\d+栋|\d+号楼|A栋|B栋|公共卫生间|便民药店)$/.test(p.name));
  return clean ? clean.name : pois[0].name;
}

/* ============================================================================
 * 5. 提取 OSM 实测球场（篮球/足球/网球/排球/田径场）
 * ============================================================================ */
const osmNodes = new Map();
for (const e of osmRaw.elements || []) {
  if (e.type === 'node') osmNodes.set(e.id, [e.lon, e.lat]);
}

const osmPitches = [];
const osmGovPolys = [];
for (const e of osmRaw.elements || []) {
  if (e.type !== 'way' || !e.tags || !e.nodes || e.nodes.length < 4) continue;
  if (e.nodes[0] !== e.nodes[e.nodes.length - 1]) continue;
  const t = e.tags;

  if (t.leisure === 'pitch' || t.leisure === 'track') {
    const rawPts = [];
    let ok = true;
    for (let i = 0; i < e.nodes.length - 1; i++) {
      const c = osmNodes.get(e.nodes[i]);
      if (!c) { ok = false; break; }
      rawPts.push(lonLatToWorld(c[0], c[1]));
    }
    if (!ok || rawPts.length < 3) continue;
    const m = ringMetrics(rawPts);
    if (m.cx < CLIP_BOUNDS.minX || m.cx > CLIP_BOUNDS.maxX || m.cz < CLIP_BOUNDS.minZ || m.cz > CLIP_BOUNDS.maxZ) continue;
    if (m.area < 80 || m.area > 30000) continue;
    // 找最长边确定球场精确朝向角和宽高
    let bestLen = 0;
    let bestAngle = 0;
    for (let i = 0; i < rawPts.length; i++) {
      const a = rawPts[i];
      const b = rawPts[(i + 1) % rawPts.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > bestLen) {
        bestLen = l;
        bestAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      }
    }
    const ca = Math.cos(-bestAngle);
    const sa = Math.sin(-bestAngle);
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const [px, pz] of rawPts) {
      const dx = px - m.cx;
      const dz = pz - m.cz;
      const u = dx * ca - dz * sa;
      const v = dx * sa + dz * ca;
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    const w = uMax - uMin;
    const d = vMax - vMin;
    if (w < 8 || d < 6) continue;
    const sport = t.leisure === 'track' ? 'track' : (t.sport || 'basketball').split(';')[0];
    osmPitches.push({
      sport,
      cx: r1(m.cx),
      cz: r1(m.cz),
      w: r1(Math.max(w, d)),
      d: r1(Math.min(w, d)),
      rotY: r3(w >= d ? -bestAngle : -(bestAngle + Math.PI * 0.5)),
      assigned: false,
    });
  } else if (t.landuse === 'governmental' || t.amenity === 'townhall' || t.amenity === 'courthouse') {
    const rawPts = [];
    let ok = true;
    for (let i = 0; i < e.nodes.length - 1; i++) {
      const c = osmNodes.get(e.nodes[i]);
      if (!c) { ok = false; break; }
      rawPts.push(lonLatToWorld(c[0], c[1]).map(r1));
    }
    if (!ok || rawPts.length < 3) continue;
    const m = ringMetrics(rawPts);
    if (m.area >= 1200 && m.cx >= CLIP_BOUNDS.minX && m.cx <= CLIP_BOUNDS.maxX && m.cz >= CLIP_BOUNDS.minZ && m.cz <= CLIP_BOUNDS.maxZ) {
      osmGovPolys.push({ ring: closeRing(rawPts), name: t.name || '政府机关' });
    }
  }
}

/* ============================================================================
 * 6. 合并高德 regions.geojson 各分类多边形并裁切排斥区/水体
 * ============================================================================ */
console.log('[extract-urban-districts] Unioning AMap region tiles per category...');
const regionBuckets = new Map();
for (const f of regionsRaw) {
  const p = f.properties || {};
  const key = `${p.main_key}:${p.sub_key}`;
  if (key === '30001:2' || key === '30001:3') continue; // 水系与纯绿地由 geometry.json 接管
  if (!f.geometry || f.geometry.type !== 'Polygon') continue;
  const rings = f.geometry.coordinates.map((r) => r.map(([lo, la]) => gcj02ToWorld(lo, la).map(r1)));
  const m = ringMetrics(rings[0]);
  if (m.maxX < CLIP_BOUNDS.minX || m.minX > CLIP_BOUNDS.maxX || m.maxZ < CLIP_BOUNDS.minZ || m.minZ > CLIP_BOUNDS.maxZ) {
    continue;
  }
  try {
    const clipped = clipping.intersection(rings, plinthPoly[0]);
    if (!clipped.length) continue;
    if (!regionBuckets.has(key)) regionBuckets.set(key, []);
    regionBuckets.get(key).push(clipped);
  } catch {
    // skip invalid polygon
  }
}

function extractCleanRingsFromMultiPoly(mp, minArea = 400, tol = 1.0) {
  const subtracted = safeDifference(mp, forbidMask);
  const out = [];
  for (const poly of subtracted) {
    if (!poly || !poly[0] || poly[0].length < 3) continue;
    const simp = compactRing(poly[0], tol);
    if (simp.length < 3) continue;
    const ccw = normalizeCCW(simp);
    const m = ringMetrics(ccw);
    if (m.area < minArea) continue;
    out.push({ ring: ccw, m });
  }
  return out;
}

const unioned = {};
for (const [key, list] of regionBuckets.entries()) {
  unioned[key] = mergePolygons(list);
}

// 收集各类别原始候选地块
const rawDistricts = [];
let occupiedMaskParts = []; // 非公园建筑用地掩膜，防止公园绿地重复覆盖

// --- 7. 车站 (station): 30002:6 + 柳州汽车南站 ---
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:6'] || [], 800, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  const name = pickBestName(pois, STATION_SUBKEYS, '交通枢纽站');
  rawDistricts.push({ cat: 'station', name, ring: item.ring, m: item.m });
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}
// 检查 柳州汽车南站 @(-2018, 906) 是否已有 station 多边形，没有则在 30002:11 中优先重分类或补框
const southBusPoi = allPoisInPlinth.find((p) => p.name.includes('柳州汽车南站') && p.sk === '12024:1381');
const hasSouthBus = rawDistricts.some((d) => d.cat === 'station' && d.name.includes('汽车南站'));
let southBusClaimed = false;

// --- 3. 医院 (hospital): 30002:8 ---
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:8'] || [], 600, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  const name = pickBestName(pois, HOSP_SUBKEYS, '综合医院');
  rawDistricts.push({ cat: 'hospital', name, ring: item.ring, m: item.m });
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}

// --- 2. 学校 (school): 30002:3（剥离柳州市体育中心及误标非学校场馆/驾校/酒店）---
const NON_SCHOOL_RE = /游泳馆|体育场|图书馆|驾驶|驾校|卡丁车|宾馆|酒店/;
const REAL_SCHOOL_RE = /中学|小学|大学|学院|学校|技校|幼儿园/;
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:3'] || [], 600, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  const name = pickBestName(pois, SCHOOL_SUBKEYS, '校园');
  if (/体育中心/.test(name) || pois.some((p) => /柳州市体育中心/.test(p.name))) {
    rawDistricts.push({ cat: 'plaza', name: '柳州市体育中心广场', ring: item.ring, m: item.m });
  } else if (NON_SCHOOL_RE.test(name) && !REAL_SCHOOL_RE.test(name)) {
    const recat = /体育场|游泳馆|图书馆/.test(name) ? 'plaza' : 'mall';
    rawDistricts.push({ cat: recat, name, ring: item.ring, m: item.m });
  } else {
    rawDistricts.push({ cat: 'school', name, ring: item.ring, m: item.m });
  }
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}

// --- 4. 商超 (mall): 30002:11 + 30002:42 独立大型商业停车场 ---
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:11'] || [], 600, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  if (southBusPoi && !hasSouthBus && !southBusClaimed && pointInRing(southBusPoi.x, southBusPoi.z, item.ring)) {
    rawDistricts.push({ cat: 'station', name: '柳州汽车南站', ring: item.ring, m: item.m });
    southBusClaimed = true;
  } else {
    const name = pickBestName(pois, MALL_SUBKEYS, '商业综合体');
    rawDistricts.push({ cat: 'mall', name, ring: item.ring, m: item.m });
  }
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}
// 如果柳州汽车南站仍未命中 30002:11，则基于实测 POI 补一个精准 86m×68m 客运站用地框
if (southBusPoi && !hasSouthBus && !southBusClaimed) {
  const r = makeRectRing(southBusPoi.x - 43, southBusPoi.z - 34, southBusPoi.x + 43, southBusPoi.z + 34);
  for (const item of extractCleanRingsFromMultiPoly([[r]], 800, 1.0)) {
    rawDistricts.push({ cat: 'station', name: '柳州汽车南站', ring: item.ring, m: item.m });
    occupiedMaskParts.push([[closeRing(item.ring)]]);
    southBusClaimed = true;
  }
}

// --- 1 & 5 & 6. 从 30002:4 拆分：政府 (gov)、广场 (plaza)、住宅小区 (residential) ---
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:4'] || [], 600, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  const top = pois[0];
  // 判定是否为政府机关大院
  const topGov = pois.find(
    (p) =>
      GOV_SUBKEYS.has(p.sk) &&
      p.mz <= 16 &&
      !/社区委员会|村委会|党群服务中心|退役军人|警务室|居委会|社保|窗口/.test(p.name)
  );
  const isGov =
    (top && GOV_SUBKEYS.has(top.sk) && top.mz <= 16 && !/社区委员会|村委会|党群/.test(top.name)) ||
    (topGov && topGov.mz <= 15 && (!top || top.mz >= topGov.mz));

  // 判定是否为城市广场
  const isPlaza = !isGov && top && top.sk === '12024:8';

  // 判定是否为核心商超（如工贸商场 / 银泰百货 若落入 30002:4）
  const isMall =
    !isGov &&
    !isPlaza &&
    top &&
    top.sk === '12024:561' &&
    top.mz <= 12 &&
    item.m.area < 45000;

  if (isGov) {
    const name = topGov ? topGov.name : top.name;
    rawDistricts.push({ cat: 'gov', name, ring: item.ring, m: item.m });
  } else if (isPlaza) {
    rawDistricts.push({ cat: 'plaza', name: top.name, ring: item.ring, m: item.m });
  } else if (isMall) {
    rawDistricts.push({ cat: 'mall', name: top.name, ring: item.ring, m: item.m });
  } else {
    const name = pickBestName(pois, RES_SUBKEYS, '住宅小区');
    rawDistricts.push({ cat: 'residential', name, ring: item.ring, m: item.m });
  }
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}

// 补充高权重独立商超 POI（如 工贸商场、银泰百货、双渔汇、乐和城、润和时代广场、东风商场），若未被现有 mall/excl 覆盖
const majorMallPois = allPoisInPlinth.filter((p) => p.sk === '12024:561' && p.mz <= 12);
for (const mp of majorMallPois) {
  const alreadyCovered = rawDistricts.some(
    (d) =>
      (d.cat === 'mall' || d.cat === 'residential') &&
      mp.x >= d.m.minX - 10 &&
      mp.x <= d.m.maxX + 10 &&
      mp.z >= d.m.minZ - 10 &&
      mp.z <= d.m.maxZ + 10 &&
      pointInRing(mp.x, mp.z, d.ring)
  );
  if (alreadyCovered) continue;
  const r = makeRectRing(mp.x - 36, mp.z - 28, mp.x + 36, mp.z + 28);
  const cleaned = extractCleanRingsFromMultiPoly([[r]], 900, 1.0);
  if (cleaned.length) {
    rawDistricts.push({ cat: 'mall', name: mp.name, ring: cleaned[0].ring, m: cleaned[0].m });
    occupiedMaskParts.push([[closeRing(cleaned[0].ring)]]);
  }
}

// --- 6. 补充广场 (plaza): 30002:7 文化公共场馆 + city-clean-osm 步行广场 + 重要广场 POI (市民广场等) ---
for (const item of extractCleanRingsFromMultiPoly(unioned['30002:7'] || [], 1200, 1.0)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  const name = pickBestName(pois, null, '文化广场');
  rawDistricts.push({ cat: 'plaza', name, ring: item.ring, m: item.m });
  occupiedMaskParts.push([[closeRing(item.ring)]]);
}

const occupiedMask = mergePolygons(occupiedMaskParts);

for (const pl of cleanOsm.plazas || []) {
  const rawRing = pl.ring || pl.rings?.[0];
  if (!rawRing || rawRing.length < 3) continue;
  const m0 = ringMetrics(rawRing);
  if (m0.maxX < CLIP_BOUNDS.minX || m0.minX > CLIP_BOUNDS.maxX || m0.maxZ < CLIP_BOUNDS.minZ || m0.minZ > CLIP_BOUNDS.maxZ) {
    continue;
  }
  const clipped = clipping.intersection([closeRing(rawRing.map((p) => [r1(p[0]), r1(p[1])]))], plinthPoly[0]);
  const diffed = safeDifference(clipped, occupiedMask);
  for (const item of extractCleanRingsFromMultiPoly(diffed, 700, 1.0)) {
    const pois = getPoisInsideRing(item.ring, item.m);
    const name = pickBestName(pois, new Set(['12024:8']), pl.name && pl.name !== '步行广场' ? pl.name : '城市广场');
    rawDistricts.push({ cat: 'plaza', name, ring: item.ring, m: item.m });
    occupiedMaskParts.push([[closeRing(item.ring)]]);
  }
}

// 补充重点命名广场 POI（如 市民广场 @(1212,-1202)、百善广场、天马广场、菜园屯健身广场）若尚未覆盖
const plazaPois = allPoisInPlinth.filter((p) => p.sk === '12024:8' && p.mz <= 17);
for (const pp of plazaPois) {
  const hit = rawDistricts.some(
    (d) =>
      d.cat === 'plaza' &&
      pp.x >= d.m.minX - 40 &&
      pp.x <= d.m.maxX + 40 &&
      pp.z >= d.m.minZ - 40 &&
      pp.z <= d.m.maxZ + 40
  );
  if (hit) continue;
  const half = pp.name.includes('市民广场') ? 55 : 28;
  const r = makeRectRing(pp.x - half, pp.z - half, pp.x + half, pp.z + half);
  const diffed = safeDifference([[r]], occupiedMask);
  const cleaned = extractCleanRingsFromMultiPoly(diffed, 600, 1.0);
  if (cleaned.length) {
    rawDistricts.push({ cat: 'plaza', name: pp.name, ring: cleaned[0].ring, m: cleaned[0].m });
    occupiedMaskParts.push([[closeRing(cleaned[0].ring)]]);
  }
}

// 补充 OSM 独立政府机关多边形（若尚未被 30002:4 覆盖）
for (const og of osmGovPolys) {
  const m0 = ringMetrics(og.ring);
  const hit = rawDistricts.some(
    (d) => d.cat === 'gov' && Math.hypot(d.m.cx - m0.cx, d.m.cz - m0.cz) < 80
  );
  if (hit) continue;
  const clipped = clipping.intersection([og.ring], plinthPoly[0]);
  const diffed = safeDifference(clipped, occupiedMask);
  for (const item of extractCleanRingsFromMultiPoly(diffed, 1200, 1.0)) {
    rawDistricts.push({ cat: 'gov', name: og.name, ring: item.ring, m: item.m });
    occupiedMaskParts.push([[closeRing(item.ring)]]);
  }
}

// --- 8. 公园 (park): 融合 geometry.json parks（含 柳侯公园#287 & 马鹿山公园#484）+ 命名景区 30002:5 ---
const finalOccupiedMask = mergePolygons(occupiedMaskParts);
const parkSources = [];
for (const pk of geom.parks || []) {
  if (!pk.rings || !pk.rings[0] || pk.rings[0].length < 3) continue;
  const m0 = ringMetrics(pk.rings[0]);
  if (m0.maxX < CLIP_BOUNDS.minX || m0.minX > CLIP_BOUNDS.maxX || m0.maxZ < CLIP_BOUNDS.minZ || m0.minZ > CLIP_BOUNDS.maxZ) {
    continue;
  }
  try {
    const inter = clipping.intersection([closeRing(pk.rings[0])], plinthPoly[0]);
    if (inter.length) parkSources.push(inter);
  } catch {
    // ignore malformed ring
  }
}
const mergedParks = mergePolygons(parkSources);
const parkClean = safeDifference(mergedParks, finalOccupiedMask);

for (const item of extractCleanRingsFromMultiPoly(parkClean, 1500, 1.4)) {
  const pois = getPoisInsideRing(item.ring, item.m);
  // 也扩大 30m 查找相邻公园名
  let name = pickBestName(pois, PARK_SUBKEYS, '');
  if (!name) {
    let bestP = null;
    let bestD = 90;
    for (const p of allPoisInPlinth) {
      if (!PARK_SUBKEYS.has(p.sk)) continue;
      if (p.x < item.m.minX - 90 || p.x > item.m.maxX + 90 || p.z < item.m.minZ - 90 || p.z > item.m.maxZ + 90) continue;
      const d = Math.hypot(p.x - item.m.cx, p.z - item.m.cz);
      if (d < bestD) { bestD = d; bestP = p; }
    }
    name = bestP ? bestP.name : '城市公园';
  }
  // 计算平缓比例，过滤纯陡峭喀斯特石峰（保留平地公园与 柳侯公园/马鹿山公园 等含平缓区域的公园）
  let totalS = 0;
  let flatS = 0;
  let maxH = -Infinity;
  let sumH = 0;
  const step = Math.max(12, Math.min(32, Math.sqrt(item.m.area) / 8));
  for (let sx = item.m.minX + step * 0.5; sx < item.m.maxX; sx += step) {
    for (let sz = item.m.minZ + step * 0.5; sz < item.m.maxZ; sz += step) {
      if (!pointInRing(sx, sz, item.ring)) continue;
      totalS++;
      const h = sampleHeight(sx, sz);
      sumH += h;
      if (h > maxH) maxH = h;
      if (sampleSlope(sx, sz) < 0.22 && h < 18) flatS++;
    }
  }
  const flatRatio = totalS > 0 ? flatS / totalS : 1;
  if (flatRatio < 0.12 && maxH > 22) continue; // 跳过纯陡峭山峰顶

  rawDistricts.push({
    cat: 'park',
    name,
    ring: item.ring,
    m: item.m,
    flatRatio: r3(flatRatio),
    avgH: totalS > 0 ? r1(sumH / totalS) : r1(sampleHeight(item.m.cx, item.m.cz)),
  });
}

/* ============================================================================
 * 7. 实测大门吸附 + 无门地块道路侧合成大门 + 建筑计数 + OSM球场匹配 + 空地矩形计算
 * ============================================================================ */
console.log(`[extract-urban-districts] Enriching ${rawDistricts.length} districts (gates, pitches, openRects)...`);

function snapPointToRingPerimeter(px, pz, ring) {
  let best = { dist: Infinity, qx: px, qz: pz, nx: 0, nz: 1, edgeIdx: 0 };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const res = distPointToSeg(px, pz, a[0], a[1], b[0], b[1]);
    if (res.dist < best.dist) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      let nx = -dz / len;
      let nz = dx / len;
      // 校验外法线方向：沿 (nx, nz) 迈出 2m 必须在多边形外部
      if (pointInRing(res.qx + nx * 2.0, res.qz + nz * 2.0, ring)) {
        nx = -nx;
        nz = -nz;
      }
      best = { dist: res.dist, qx: res.qx, qz: res.qz, nx, nz, edgeIdx: i };
    }
  }
  return best;
}

function extractGatesForDistrict(d) {
  const { ring, m, cat } = d;
  const candidates = [];
  const gx0 = Math.floor((m.minX - 20) / POI_CELL);
  const gx1 = Math.floor((m.maxX + 20) / POI_CELL);
  const gz0 = Math.floor((m.minZ - 20) / POI_CELL);
  const gz1 = Math.floor((m.maxZ + 20) / POI_CELL);

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = gateGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (const g of list) {
        if (g.x < m.minX - 18 || g.x > m.maxX + 18 || g.z < m.minZ - 18 || g.z > m.maxZ + 18) continue;
        const snap = snapPointToRingPerimeter(g.x, g.z, ring);
        if (snap.dist > 18) continue;
        if (sampleSlope(snap.qx, snap.qz) > 0.30) continue;
        const road = nearestRoadDist(snap.qx, snap.qz, 1, 40);
        const priority =
          (/正门|主入口|大门|南门|东门/.test(g.name) ? 30 : 0) +
          (g.isGate ? 10 : 0) +
          road.rank * 6 -
          snap.dist * 0.6;
        candidates.push({
          x: r1(snap.qx),
          z: r1(snap.qz),
          nx: r3(snap.nx),
          nz: r3(snap.nz),
          name: g.name,
          priority,
        });
      }
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  const gates = [];
  const maxGates = cat === 'residential' || cat === 'school' || cat === 'park' ? 4 : 3;
  for (const c of candidates) {
    if (gates.length >= maxGates) break;
    if (gates.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < 18)) continue;
    gates.push({
      x: c.x,
      z: c.z,
      nx: c.nx,
      nz: c.nz,
      name: c.name,
      main: gates.length === 0,
    });
  }

  // 若 residential / school / hospital / gov / station 无实测大门，则在距主干道最近的边界边合成 1 座主门
  if (gates.length === 0 && ['residential', 'school', 'hospital', 'gov', 'station'].includes(cat)) {
    let bestPt = null;
    let bestScore = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 10) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      if (sampleSlope(mx, mz) > 0.28) continue;
      const road = nearestRoadDist(mx, mz, 1, 60);
      if (road.dist < 0.5) continue; // 避免把大门合成在车道中央
      const score = road.dist - road.rank * 3.5;
      if (score < bestScore) {
        bestScore = score;
        let nx = -(b[1] - a[1]) / len;
        let nz = (b[0] - a[0]) / len;
        if (pointInRing(mx + nx * 2.0, mz + nz * 2.0, ring)) {
          nx = -nx;
          nz = -nz;
        }
        bestPt = { x: r1(mx), z: r1(mz), nx: r3(nx), nz: r3(nz), name: '正门', main: true };
      }
    }
    if (bestPt) gates.push(bestPt);
  }

  return gates;
}

/**
 * 局部 4m 旋转栅格 + 最大直方图矩形 DP：
 * 精确找出地块内部无建筑、无机动车道、坡度平缓的最大内接空地矩形（最多 3 个）。
 */
function computeOpenRects(ring, m, maxRects = 3) {
  const rotY = dominantAngleOfRing(ring);
  const ca = Math.cos(rotY);
  const sa = Math.sin(rotY);
  // 局部坐标 u,v -> 世界坐标 x = cx + u*ca - v*sa, z = cz + u*sa + v*ca
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [px, pz] of ring) {
    const dx = px - m.cx;
    const dz = pz - m.cz;
    const u = dx * ca + dz * sa;
    const v = -dx * sa + dz * ca;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }

  const spanU = uMax - uMin;
  const spanV = vMax - vMin;
  if (spanU < 12 || spanV < 12) return [];

  // 控制单地块栅格尺寸上限，大公园用 6m 步长，常规地块用 4m 步长
  const cell = Math.max(4, Math.min(8, Math.ceil(Math.max(spanU, spanV) / 96)));
  const cols = Math.floor(spanU / cell);
  const rows = Math.floor(spanV / cell);
  if (cols < 3 || rows < 3) return [];

  const grid = new Uint8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const v = vMin + (r + 0.5) * cell;
    for (let c = 0; c < cols; c++) {
      const u = uMin + (c + 0.5) * cell;
      const wx = m.cx + u * ca - v * sa;
      const wz = m.cz + u * sa + v * ca;
      if (!pointInRing(wx, wz, ring)) continue;
      if (sampleSlope(wx, wz) > 0.16) continue;
      if (pointBlockedByBuilding(wx, wz, 2.2)) continue;
      if (pointBlockedByRoad(wx, wz, 2.5)) continue;
      grid[r * cols + c] = 1;
    }
  }

  const rects = [];
  const heights = new Int32Array(cols);

  for (let iter = 0; iter < maxRects; iter++) {
    heights.fill(0);
    let bestArea = 0;
    let bestBox = null;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        heights[c] = grid[r * cols + c] ? heights[c] + 1 : 0;
      }
      // 单调栈求当前行最大矩形
      const stack = [];
      for (let c = 0; c <= cols; c++) {
        const h = c === cols ? 0 : heights[c];
        let start = c;
        while (stack.length && stack[stack.length - 1][1] > h) {
          const [sc, sh] = stack.pop();
          const wCells = c - sc;
          const hCells = sh;
          const rw = wCells * cell;
          const rd = hCells * cell;
          if (rw >= 12 && rd >= 12) {
            // 轻微惩罚极端细长条，偏好规整操场/广场/庭院比例
            const aspect = Math.max(rw / rd, rd / rw);
            const score = aspect <= 4.5 ? rw * rd : (rw * rd) / (aspect * 0.4);
            if (score > bestArea) {
              bestArea = score;
              bestBox = { c0: sc, c1: c - 1, r0: r - sh + 1, r1: r, rw, rd };
            }
          }
          start = sc;
        }
        stack.push([start, h]);
      }
    }

    if (!bestBox || bestBox.rw * bestBox.rd < 180) break;

    const uMid = uMin + ((bestBox.c0 + bestBox.c1 + 1) * 0.5) * cell;
    const vMid = vMin + ((bestBox.r0 + bestBox.r1 + 1) * 0.5) * cell;
    const wx = m.cx + uMid * ca - vMid * sa;
    const wz = m.cz + uMid * sa + vMid * ca;

    // 内缩 1m 安全边距避免擦碰建筑墙角
    const finalW = r1(Math.max(10, bestBox.rw - 2));
    const finalD = r1(Math.max(10, bestBox.rd - 2));
    rects.push({
      cx: r1(wx),
      cz: r1(wz),
      w: finalW,
      d: finalD,
      rotY: r3(-rotY),
    });

    // 清除已占用格（外扩 1 格间隔）
    for (let rr = Math.max(0, bestBox.r0 - 1); rr <= Math.min(rows - 1, bestBox.r1 + 1); rr++) {
      for (let cc = Math.max(0, bestBox.c0 - 1); cc <= Math.min(cols - 1, bestBox.c1 + 1); cc++) {
        grid[rr * cols + cc] = 0;
      }
    }
  }

  return rects;
}

function countBuildingsInside(ring, m) {
  const seen = new Set();
  const gx0 = Math.floor(m.minX / BLDG_CELL);
  const gx1 = Math.floor(m.maxX / BLDG_CELL);
  const gz0 = Math.floor(m.minZ / BLDG_CELL);
  const gz1 = Math.floor(m.maxZ / BLDG_CELL);
  let count = 0;
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = bldgGrid.get(`${gx},${gz}`);
      if (!list) continue;
      for (const idx of list) {
        if (seen.has(idx)) continue;
        seen.add(idx);
        const b = bldgList[idx];
        if (b.cx >= m.minX && b.cx <= m.maxX && b.cz >= m.minZ && b.cz <= m.maxZ && pointInRing(b.cx, b.cz, ring)) {
          count++;
        }
      }
    }
  }
  return count;
}

// 统计与组装最终 districts 数组
const catCounters = {};
const districts = [];

// 按面积降序排好，ID 更清晰
rawDistricts.sort((a, b) => a.cat.localeCompare(b.cat) || b.m.area - a.m.area);

for (const d of rawDistricts) {
  catCounters[d.cat] = (catCounters[d.cat] || 0) + 1;
  const id = `${d.cat}_${String(catCounters[d.cat]).padStart(3, '0')}`;
  const gates = extractGatesForDistrict(d);
  const bldgCount = countBuildingsInside(d.ring, d.m);

  // 匹配 OSM 实测运动场（学校、小区、公园、广场均可挂载）
  const pitches = [];
  for (const p of osmPitches) {
    if (p.assigned) continue;
    if (p.cx >= d.m.minX && p.cx <= d.m.maxX && p.cz >= d.m.minZ && p.cz <= d.m.maxZ && pointInRing(p.cx, p.cz, d.ring)) {
      p.assigned = true;
      pitches.push({
        sport: p.sport,
        cx: p.cx,
        cz: p.cz,
        w: p.w,
        d: p.d,
        rotY: p.rotY,
      });
    }
  }

  const maxOpenRects = d.cat === 'park' || d.cat === 'school' || d.cat === 'residential' ? 3 : 2;
  const openRects = computeOpenRects(d.ring, d.m, maxOpenRects);

  const entry = {
    id,
    cat: d.cat,
    name: d.name,
    ring: d.ring,
    area: Math.round(d.m.area),
    cx: r1(d.m.cx),
    cz: r1(d.m.cz),
    bldgCount,
    gates,
    openRects,
  };
  if (pitches.length > 0) entry.pitches = pitches;
  if (d.flatRatio !== undefined) entry.flatRatio = d.flatRatio;
  if (d.avgH !== undefined) entry.avgH = d.avgH;

  districts.push(entry);
}

// 未归属任何地块但位于有效底座内的独立 OSM 球场（作为校园/社区补充球场列表保留）
const standalonePitches = osmPitches
  .filter((p) => !p.assigned && !pointBlockedByRoad(p.cx, p.cz, 1.5))
  .map(({ sport, cx, cz, w, d, rotY }) => ({ sport, cx, cz, w, d, rotY }));

const summary = {};
for (const d of districts) {
  if (!summary[d.cat]) summary[d.cat] = { count: 0, gates: 0, openRects: 0, pitches: 0 };
  const s = summary[d.cat];
  s.count++;
  s.gates += d.gates.length;
  s.openRects += d.openRects.length;
  s.pitches += (d.pitches || []).length;
}

const payload = {
  version: 1,
  generatedAt: new Date().toISOString(),
  bounds: {
    minX: PLINTH_BOUNDS.minX,
    maxX: PLINTH_BOUNDS.maxX,
    minZ: PLINTH_BOUNDS.minZ,
    maxZ: PLINTH_BOUNDS.maxZ,
  },
  summary,
  districts,
  standalonePitches,
};

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
const jsonStr = JSON.stringify(payload);
fs.writeFileSync(OUTPUT_PATH, jsonStr);

const sizeKB = (Buffer.byteLength(jsonStr, 'utf8') / 1024).toFixed(1);
console.log(`[extract-urban-districts] Done in ${((Date.now() - tStart) / 1000).toFixed(2)}s!`);
console.log(`  Output: ${OUTPUT_PATH} (${sizeKB} KB)`);
console.log(`  Total districts: ${districts.length}, standalonePitches: ${standalonePitches.length}`);
console.table(summary);
