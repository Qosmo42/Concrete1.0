import * as THREE from 'three';
import { accessNodes, connectGroundIntersections } from './GroundIntersections.js';

/**
 * 全城路网 A* 寻路 & 南宁同款 3D 沿路流动发光导航光路（RoadNavSystem）
 *
 * - 启动 < 25ms：解析 geometryData.roads（~1980 条可行驶道路），5m 空间网格节点吸附 + T/十字交叉口自动切分连边
 * - snapToRoadCurb(x, z, opts)：精准吸附到最近非桥非隧道安全路边（右侧车行道停靠点 + 右侧人行道等车点 + 面朝马路朝向）
 * - computeRoute(fx, fz, tx, tz)：二进制堆 A*（支持跨 9 座柳江大桥）+ 拐角平滑 + 4.5m 贴地采样
 * - 3D 沿路光路：严格 1 Draw Call、0 动态灯、skipAnimeOutline = true、预分配 1200 段 setDrawRange 零 GC 更新
 */

const DRIVABLE_WEIGHTS = Object.freeze({
  motorway: 0.95,
  primary: 1.0,
  secondary: 1.05,
  residential: 1.2,
  service: 1.35,
});

const CURB_PREFERRED_KINDS = new Set(['primary', 'secondary', 'residential']);

const NODE_SNAP_M = 5.0;
const TJUNC_SNAP_M = 6.5;
const SEG_GRID_CELL = 40.0;
const RESAMPLE_STEP_M = 4.5;
const MAX_RIBBON_SEGS = 1200;
const RIBBON_HALF_W = 0.825; // 总宽 1.65m
const REROUTE_DEV_M = 18.0;
const REROUTE_COOLDOWN_S = 0.55;
const REROUTE_MIN_MOVE_M = 4.0;
const HIGH_RES_SAMPLE_RADIUS_M = 350.0;
const HIGH_RES_SAMPLE_RADIUS_SQ = HIGH_RES_SAMPLE_RADIUS_M * HIGH_RES_SAMPLE_RADIUS_M;
const LAZY_BAKE_POINTS_PER_FRAME = 12;

function dist2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function projectPointToSeg(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    return { t: 0, x: ax, z: az, distSq: (px - ax) ** 2 + (pz - az) ** 2, len: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { t, x: cx, z: cz, distSq: dx * dx + dz * dz, len: Math.sqrt(lenSq) };
}

// 轻量二进制最小堆（供 A* 寻路零 GC 排序）
class MinHeap {
  constructor() {
    this.ids = [];
    this.prios = [];
    this.size = 0;
  }
  clear() {
    this.size = 0;
  }
  push(id, prio) {
    let i = this.size++;
    this.ids[i] = id;
    this.prios[i] = prio;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.prios[p] <= prio) break;
      this.ids[i] = this.ids[p];
      this.prios[i] = this.prios[p];
      i = p;
    }
    this.ids[i] = id;
    this.prios[i] = prio;
  }
  pop() {
    if (this.size === 0) return -1;
    const top = this.ids[0];
    this.size--;
    if (this.size > 0) {
      const lastId = this.ids[this.size];
      const lastPrio = this.prios[this.size];
      let i = 0;
      const half = this.size >> 1;
      while (i < half) {
        let c = (i << 1) + 1;
        const r = c + 1;
        if (r < this.size && this.prios[r] < this.prios[c]) c = r;
        if (lastPrio <= this.prios[c]) break;
        this.ids[i] = this.ids[c];
        this.prios[i] = this.prios[c];
        i = c;
      }
      this.ids[i] = lastId;
      this.prios[i] = lastPrio;
    }
    return top;
  }
}

// 3D 沿路流动 V 形发光指引箭头 Shader
const RIBBON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uTotalDist;
uniform float uFadeNear;
varying vec2 vUv;

void main() {
  float x = abs(vUv.x - 0.5) * 2.0; // 0 中心 .. 1 边缘
  float s = vUv.y;                  // 沿路距离（米）

  // 车头近处 0-5m 柔和淡出
  float nearFade = smoothstep(0.4, max(1.0, uFadeNear), s);
  // 终点 24m 内渐亮强调
  float endBoost = 1.0 + 0.55 * smoothstep(max(0.0, uTotalDist - 24.0), max(1.0, uTotalDist), s);

  // 两侧柔和发光导轨边线
  float edgeRail = smoothstep(0.66, 0.90, x) * (1.0 - smoothstep(0.92, 1.0, x));
  // 柔和底光带（保证白天也清晰辨识）
  float carpet = (1.0 - smoothstep(0.0, 0.98, x)) * 0.28;

  // 向前流动 V 形发光指引箭头（chevron）
  float period = 5.4;
  float flow = fract((s - uTime * 9.2) / period + x * 0.42);
  float chevCore = smoothstep(0.0, 0.10, flow) * (1.0 - smoothstep(0.14, 0.34, flow));
  float chevMask = 1.0 - smoothstep(0.74, 0.94, x);
  float chevron = chevCore * chevMask;

  float alpha = (carpet + edgeRail * 0.72 + chevron * 0.95) * nearFade;
  vec3 col = mix(uColor, vec3(1.0), chevron * 0.55 + edgeRail * 0.25) * endBoost;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, clamp(alpha * 0.88, 0.0, 0.95));
}
`;

export function createRoadNavSystem({
  scene = null,
  geometryData = null,
  mapCtx = null,
  collision = null,
} = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  // ---------- 1. 构建全城路网图（空间网格节点吸附 + T/十字口自动切分） ----------
  const nodesX = [];
  const nodesZ = [];
  const adj = []; // adj[u] = [{ to, cost }]
  const nodeGrid = new Map(); // "gx,gz" -> number[]

  function cellKey(gx, gz) {
    return (gx + 32768) * 65536 + (gz + 32768);
  }

  function findOrCreateNode(x, z) {
    const gx = Math.floor(x / NODE_SNAP_M);
    const gz = Math.floor(z / NODE_SNAP_M);
    let bestId = -1;
    let bestD2 = NODE_SNAP_M * NODE_SNAP_M;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = nodeGrid.get(cellKey(gx + dx, gz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i];
          const d2 = (nodesX[id] - x) ** 2 + (nodesZ[id] - z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestId = id;
          }
        }
      }
    }
    if (bestId !== -1) return bestId;
    const id = nodesX.length;
    nodesX.push(x);
    nodesZ.push(z);
    adj.push([]);
    const k = cellKey(gx, gz);
    let bucket = nodeGrid.get(k);
    if (!bucket) {
      bucket = [];
      nodeGrid.set(k, bucket);
    }
    bucket.push(id);
    return id;
  }

  function addUndirectedEdge(u, v, weight) {
    if (u === v) return;
    const d = dist2D(nodesX[u], nodesZ[u], nodesX[v], nodesZ[v]);
    if (d < 0.05) return;
    const cost = d * weight;
    const au = adj[u];
    for (let i = 0; i < au.length; i++) {
      if (au[i].to === v) {
        if (cost < au[i].cost) au[i].cost = cost;
        const av = adj[v];
        for (let j = 0; j < av.length; j++) {
          if (av[j].to === u && cost < av[j].cost) av[j].cost = cost;
        }
        return;
      }
    }
    adj[u].push({ to: v, cost });
    adj[v].push({ to: u, cost });
  }

  const segments = []; // { u, v, ax, az, bx, bz, len, kind, weight, width, name, bridge, tunnel }
  const segGrid = new Map(); // cellKey -> segIdx[]

  function indexSegment(segIdx, ax, az, bx, bz) {
    const minGX = Math.floor(Math.min(ax, bx) / SEG_GRID_CELL);
    const maxGX = Math.floor(Math.max(ax, bx) / SEG_GRID_CELL);
    const minGZ = Math.floor(Math.min(az, bz) / SEG_GRID_CELL);
    const maxGZ = Math.floor(Math.max(az, bz) / SEG_GRID_CELL);
    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const k = cellKey(gx, gz);
        let list = segGrid.get(k);
        if (!list) {
          list = [];
          segGrid.set(k, list);
        }
        list.push(segIdx);
      }
    }
  }

  const rawRoads = Array.isArray(geometryData?.roads) ? geometryData.roads : [];
  for (let rIdx = 0; rIdx < rawRoads.length; rIdx++) {
    const r = rawRoads[rIdx];
    const weight = DRIVABLE_WEIGHTS[r?.kind];
    if (!weight || !Array.isArray(r.path) || r.path.length < 2) continue;

    const width = Number(r.width) || (r.kind === 'primary' ? 10.6 : r.kind === 'secondary' ? 8.5 : 6.5);
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : '';
    const bridge = Boolean(r.bridge);
    const tunnel = Boolean(r.tunnel);

    let prevId = findOrCreateNode(r.path[0][0], r.path[0][1]);
    for (let i = 1; i < r.path.length; i++) {
      const pt = r.path[i];
      const nextId = findOrCreateNode(pt[0], pt[1]);
      if (nextId === prevId) continue;
      const ax = nodesX[prevId];
      const az = nodesZ[prevId];
      const bx = nodesX[nextId];
      const bz = nodesZ[nextId];
      const len = dist2D(ax, az, bx, bz);
      if (len < 0.25) continue;
      const segIdx = segments.length;
      segments.push({
        u: prevId,
        v: nextId,
        ax,
        az,
        bx,
        bz,
        len,
        kind: r.kind,
        weight,
        width,
        name,
        layer: Number(r.layer ?? 0),
        bridge,
        tunnel,
      });
      indexSegment(segIdx, ax, az, bx, bz);
      prevId = nextId;
    }
  }

  // T 字口与十字口自动连通切分：将落在线段 6.5m 内的节点切入该线段
  const splitsBySeg = new Map(); // segIdx -> [{ t, nodeId }]
  const tSnapSq = TJUNC_SNAP_M * TJUNC_SNAP_M;
  for (let u = 0; u < nodesX.length; u++) {
    const ux = nodesX[u];
    const uz = nodesZ[u];
    const gx = Math.floor(ux / SEG_GRID_CELL);
    const gz = Math.floor(uz / SEG_GRID_CELL);
    const segList = segGrid.get(cellKey(gx, gz));
    if (!segList) continue;
    for (let i = 0; i < segList.length; i++) {
      const sIdx = segList[i];
      const s = segments[sIdx];
      if (s.u === u || s.v === u) continue;
      // 粗包围盒过滤
      const minX = Math.min(s.ax, s.bx) - TJUNC_SNAP_M;
      const maxX = Math.max(s.ax, s.bx) + TJUNC_SNAP_M;
      if (ux < minX || ux > maxX) continue;
      const minZ = Math.min(s.az, s.bz) - TJUNC_SNAP_M;
      const maxZ = Math.max(s.az, s.bz) + TJUNC_SNAP_M;
      if (uz < minZ || uz > maxZ) continue;

      const proj = projectPointToSeg(ux, uz, s.ax, s.az, s.bx, s.bz);
      if (proj.distSq <= tSnapSq && proj.t > 0.03 && proj.t < 0.97) {
        let arr = splitsBySeg.get(sIdx);
        if (!arr) {
          arr = [];
          splitsBySeg.set(sIdx, arr);
        }
        arr.push({ t: proj.t, nodeId: u });
      }
    }
  }

  const groundJunctions = connectGroundIntersections({
    segments, grid: segGrid, splits: splitsBySeg, nodeCount: nodesX.length,
    padding: TJUNC_SNAP_M, isWater,
    addNode(x, z) {
      // 不吸附同一投影位置上已存在的高架节点。
      const id = nodesX.length;
      nodesX.push(x);
      nodesZ.push(z);
      adj.push([]);
      return id;
    },
  });

  // 写入邻接表（含切分后的 T 字口边）
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const s = segments[sIdx];
    const splits = splitsBySeg.get(sIdx);
    if (!splits || splits.length === 0) {
      addUndirectedEdge(s.u, s.v, s.weight);
    } else {
      splits.sort((a, b) => a.t - b.t);
      let prev = s.u;
      for (let i = 0; i < splits.length; i++) {
        addUndirectedEdge(prev, splits[i].nodeId, s.weight);
        prev = splits[i].nodeId;
      }
      addUndirectedEdge(prev, s.v, s.weight);
    }
  }

  const buildMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  // ---------- 2. 地面/桥面/下穿精确高度采样 ----------
  function isWater(x, z) {
    if (mapCtx && typeof mapCtx.isPointInWater === 'function' && mapCtx.isPointInWater(x, z)) return true;
    if (collision && typeof collision.isInWater === 'function' && collision.isInWater(x, z)) return true;
    return false;
  }

  function sampleFastGroundY(x, z, fallbackY = 0) {
    let h = fallbackY;
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const sampled = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(sampled)) h = sampled;
    }
    if (mapCtx && typeof mapCtx.isInRiver === 'function' && mapCtx.isInRiver(x, z)) {
      const waterY = Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : -5.0;
      return Math.max(h, waterY + 8.0);
    }
    return h + 0.12;
  }

  function sampleSurfaceY(x, z, refY = null) {
    if (collision && typeof collision.sampleWalkableY === 'function') {
      const res = collision.sampleWalkableY(x, z, Number.isFinite(refY) ? refY : null, {
        stepUp: 2.2,
      });
      if (res && !res.inWaterBlocked && Number.isFinite(res.y)) return res.y;
    }
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    return Number.isFinite(refY) ? refY : 0;
  }

  // 查找附近道路段（支持扩展环搜与过滤条件）
  function findNearestSegment(x, z, filterFn = null) {
    const gx0 = Math.floor(x / SEG_GRID_CELL);
    const gz0 = Math.floor(z / SEG_GRID_CELL);
    let bestSeg = null;
    let bestProj = null;
    let bestScore = Infinity;

    for (const ring of [1, 3, 6]) {
      for (let gx = gx0 - ring; gx <= gx0 + ring; gx++) {
        for (let gz = gz0 - ring; gz <= gz0 + ring; gz++) {
          const list = segGrid.get(cellKey(gx, gz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = segments[list[i]];
            if (filterFn && !filterFn(s)) continue;
            const proj = projectPointToSeg(x, z, s.ax, s.az, s.bx, s.bz);
            if (proj.distSq < bestScore) {
              bestScore = proj.distSq;
              bestSeg = s;
              bestProj = proj;
            }
          }
        }
      }
      if (bestSeg) break;
    }

    if (!bestSeg) {
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        if (filterFn && !filterFn(s)) continue;
        const proj = projectPointToSeg(x, z, s.ax, s.az, s.bx, s.bz);
        if (proj.distSq < bestScore) {
          bestScore = proj.distSq;
          bestSeg = s;
          bestProj = proj;
        }
      }
    }
    return bestSeg ? { seg: bestSeg, proj: bestProj, dist: Math.sqrt(bestScore) } : null;
  }

  // ---------- 3. snapToRoadCurb：吸附至安全右侧车行道靠边 + 人行道等车点 ----------
  function snapToRoadCurb(x, z, opts = {}) {
    const px = Number(x) || 0;
    const pz = Number(z) || 0;
    const minWidth = Number.isFinite(opts.minWidth) ? opts.minWidth : 6.0;

    // 优先：非桥非隧道 + primary/secondary/residential + 宽度 >= 6m
    let hit = findNearestSegment(
      px,
      pz,
      (s) => !s.bridge && !s.tunnel && CURB_PREFERRED_KINDS.has(s.kind) && s.width >= minWidth
    );
    if (!hit || hit.dist > 260) {
      const fallback = findNearestSegment(px, pz, (s) => !s.bridge && !s.tunnel);
      if (fallback && (!hit || fallback.dist < hit.dist * 0.6)) hit = fallback;
    }
    if (!hit) hit = findNearestSegment(px, pz, null);
    if (!hit) {
      const y = sampleSurfaceY(px, pz, null);
      return {
        ok: false,
        roadX: px,
        roadZ: pz,
        curbX: px,
        curbZ: pz,
        curbY: y,
        sidewalkX: px + 2,
        sidewalkZ: pz,
        sidewalkY: y,
        tangentX: 0,
        tangentZ: 1,
        yaw: 0,
        faceRoadYaw: -Math.PI * 0.5,
        roadName: '柳州大道',
        roadWidth: 8,
        dist: 0,
      };
    }

    const { seg, proj, dist } = hit;
    const invLen = seg.len > 1e-4 ? 1 / seg.len : 1;
    let tx = (seg.bx - seg.ax) * invLen;
    let tz = (seg.bz - seg.az) * invLen;

    // 右侧法向量（顺行右侧 = Forward × Up = (-tz, tx)）
    let rx = -tz;
    let rz = tx;
    const halfW = Math.max(3.0, seg.width * 0.5);

    let curbX = proj.x + rx * (halfW * 0.45);
    let curbZ = proj.z + rz * (halfW * 0.45);
    let sidewalkX = proj.x + rx * (halfW + 1.15);
    let sidewalkZ = proj.z + rz * (halfW + 1.15);

    // 若右侧落入水域，自动翻转到道路另一侧（反向顺行右侧）
    if (isWater(sidewalkX, sidewalkZ) || isWater(curbX, curbZ)) {
      tx = -tx;
      tz = -tz;
      rx = -rx;
      rz = -rz;
      curbX = proj.x + rx * (halfW * 0.45);
      curbZ = proj.z + rz * (halfW * 0.45);
      sidewalkX = proj.x + rx * (halfW + 1.15);
      sidewalkZ = proj.z + rz * (halfW + 1.15);
    }

    const curbY = sampleSurfaceY(curbX, curbZ, null);
    const sidewalkY = sampleSurfaceY(sidewalkX, sidewalkZ, curbY);
    const yaw = Math.atan2(tx, tz);
    const faceRoadYaw = Math.atan2(proj.x - sidewalkX, proj.z - sidewalkZ);

    return {
      ok: true,
      roadX: proj.x,
      roadZ: proj.z,
      curbX,
      curbZ,
      curbY,
      sidewalkX,
      sidewalkZ,
      sidewalkY,
      tangentX: tx,
      tangentZ: tz,
      yaw,
      faceRoadYaw,
      roadName: seg.name || '柳州大道',
      roadWidth: seg.width,
      dist,
    };
  }

  // ---------- 4. computeRoute：二进制堆 A* 最短路径 + 拐角平滑 + 4.5m 贴地采样 ----------
  const nodeCount = nodesX.length;
  const gScore = new Float64Array(nodeCount);
  const cameFrom = new Int32Array(nodeCount);
  const visitedStamp = new Uint32Array(nodeCount);
  const openStamp = new Uint32Array(nodeCount);
  let searchStamp = 1;
  const heap = new MinHeap();

  function smoothAndResample(rawPts, refOrigin = null) {
    if (!Array.isArray(rawPts) || rawPts.length === 0) {
      return { points: [], distance: 0 };
    }
    const refX = Number.isFinite(refOrigin?.x) ? refOrigin.x : rawPts[0].x;
    const refZ = Number.isFinite(refOrigin?.z) ? refOrigin.z : rawPts[0].z;

    if (rawPts.length < 2) {
      const p0 = rawPts[0];
      const y0 = sampleSurfaceY(p0.x, p0.z, null);
      return { points: [{ x: p0.x, y: y0 + 0.22, z: p0.z, exact: true }], distance: 0 };
    }
    // 1. 去重过近点
    const dedup = [rawPts[0]];
    for (let i = 1; i < rawPts.length; i++) {
      const prev = dedup[dedup.length - 1];
      if (dist2D(prev.x, prev.z, rawPts[i].x, rawPts[i].z) >= 0.8) {
        dedup.push(rawPts[i]);
      }
    }
    if (dedup.length < 2) {
      const p0 = dedup[0];
      const y0 = sampleSurfaceY(p0.x, p0.z, null);
      return { points: [{ x: p0.x, y: y0 + 0.22, z: p0.z, exact: true }], distance: 0 };
    }

    // 2. 拐角柔化（大转弯处切角，不偏离路面）
    const smoothed = [dedup[0]];
    for (let i = 1; i < dedup.length - 1; i++) {
      const a = dedup[i - 1];
      const b = dedup[i];
      const c = dedup[i + 1];
      const d1 = dist2D(a.x, a.z, b.x, b.z);
      const d2 = dist2D(b.x, b.z, c.x, c.z);
      if (d1 > 2.0 && d2 > 2.0) {
        const cut1 = Math.min(3.2, d1 * 0.25) / d1;
        const cut2 = Math.min(3.2, d2 * 0.25) / d2;
        smoothed.push({ x: b.x + (a.x - b.x) * cut1, z: b.z + (a.z - b.z) * cut1 });
        smoothed.push({ x: b.x + (c.x - b.x) * cut2, z: b.z + (c.z - b.z) * cut2 });
      } else {
        smoothed.push(b);
      }
    }
    smoothed.push(dedup[dedup.length - 1]);

    // 3. 4.5m 均匀采样：距玩家 350m 内走高精度 sampleWalkableY，远段用路网节点高程线性插值（行驶靠近后再分帧补烤）
    const out = [];
    let prevY = sampleSurfaceY(smoothed[0].x, smoothed[0].z, null);
    out.push({ x: smoothed[0].x, y: prevY + 0.22, z: smoothed[0].z, exact: true });

    let aFastY = prevY;
    let totalDist = 0;
    for (let i = 1; i < smoothed.length; i++) {
      const a = smoothed[i - 1];
      const b = smoothed[i];
      const segLen = dist2D(a.x, a.z, b.x, b.z);
      if (segLen < 0.2) continue;
      totalDist += segLen;
      const bFastY = sampleFastGroundY(b.x, b.z, aFastY);
      const steps = Math.max(1, Math.ceil(segLen / RESAMPLE_STEP_M));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        const dxR = px - refX;
        const dzR = pz - refZ;
        if (dxR * dxR + dzR * dzR <= HIGH_RES_SAMPLE_RADIUS_SQ) {
          const sy = sampleSurfaceY(px, pz, prevY);
          prevY = sy;
          out.push({ x: px, y: sy + 0.22, z: pz, exact: true });
        } else {
          const sy = aFastY + (bFastY - aFastY) * t;
          prevY = sy;
          out.push({ x: px, y: sy + 0.22, z: pz, exact: false });
        }
      }
      aFastY = bFastY;
    }
    return { points: out, distance: totalDist };
  }

  function computeRoute(fromX, fromZ, toX, toZ) {
    const fx = Number(fromX) || 0;
    const fz = Number(fromZ) || 0;
    const tx = Number(toX) || 0;
    const tz = Number(toZ) || 0;

    const startHit = findNearestSegment(fx, fz, null);
    const goalHit = findNearestSegment(tx, tz, null);

    if (!startHit || !goalHit || nodeCount === 0) {
      const direct = smoothAndResample([
        { x: fx, z: fz },
        { x: tx, z: tz },
      ]);
      return {
        ok: true,
        fallback: true,
        points: direct.points,
        distance: direct.distance,
        etaSec: Math.max(1, Math.round(direct.distance / 11.5)),
      };
    }

    // 同一路段直连快速通道
    if (startHit.seg === goalHit.seg) {
      const res = smoothAndResample([
        { x: startHit.proj.x, z: startHit.proj.z },
        { x: goalHit.proj.x, z: goalHit.proj.z },
      ]);
      return {
        ok: true,
        fallback: false,
        points: res.points,
        distance: res.distance,
        etaSec: Math.max(1, Math.round(res.distance / 11.5)),
      };
    }

    searchStamp++;
    if (searchStamp >= 0xfffffffe) {
      visitedStamp.fill(0);
      openStamp.fill(0);
      searchStamp = 1;
    }
    const stamp = searchStamp;
    heap.clear();

    const sSeg = startHit.seg;
    const gSeg = goalHit.seg;
    const goalNodes = new Set(accessNodes(goalHit));

    // 初始化起点所在路段的两个端点入堆
    for (const startNode of accessNodes(startHit)) {
      const d = dist2D(startHit.proj.x, startHit.proj.z, nodesX[startNode], nodesZ[startNode]) * sSeg.weight;
      gScore[startNode] = d;
      cameFrom[startNode] = -1;
      openStamp[startNode] = stamp;
      const h = dist2D(nodesX[startNode], nodesZ[startNode], goalHit.proj.x, goalHit.proj.z) * 0.92;
      heap.push(startNode, d + h);
    }

    let reachedGoal = -1;
    let bestGoalTotal = Infinity;
    let iterations = 0;

    while (heap.size > 0 && iterations < 25000) {
      iterations++;
      const u = heap.pop();
      if (visitedStamp[u] === stamp) continue;
      visitedStamp[u] = stamp;

      if (goalNodes.has(u)) {
        const endExtra = dist2D(nodesX[u], nodesZ[u], goalHit.proj.x, goalHit.proj.z) * gSeg.weight;
        const total = gScore[u] + endExtra;
        if (total < bestGoalTotal) {
          bestGoalTotal = total;
          reachedGoal = u;
        }
        // 已找到终点，若堆顶 fScore >= bestGoalTotal 可提前退出
        if (heap.size === 0 || heap.prios[0] >= bestGoalTotal) break;
      }

      const edges = adj[u];
      const gu = gScore[u];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const v = e.to;
        if (visitedStamp[v] === stamp) continue;
        const tentG = gu + e.cost;
        if (openStamp[v] !== stamp || tentG < gScore[v]) {
          gScore[v] = tentG;
          cameFrom[v] = u;
          openStamp[v] = stamp;
          const h = dist2D(nodesX[v], nodesZ[v], goalHit.proj.x, goalHit.proj.z) * 0.92;
          heap.push(v, tentG + h);
        }
      }
    }

    if (reachedGoal === -1) {
      const direct = smoothAndResample([
        { x: fx, z: fz },
        { x: tx, z: tz },
      ]);
      return {
        ok: false,
        fallback: true,
        points: direct.points,
        distance: direct.distance,
        etaSec: Math.max(1, Math.round(direct.distance / 11.5)),
      };
    }

    const rawPath = [{ x: goalHit.proj.x, z: goalHit.proj.z }];
    let cur = reachedGoal;
    while (cur !== -1) {
      rawPath.push({ x: nodesX[cur], z: nodesZ[cur] });
      cur = cameFrom[cur];
    }
    rawPath.push({ x: startHit.proj.x, z: startHit.proj.z });
    rawPath.reverse();

    const res = smoothAndResample(rawPath);
    return {
      ok: true,
      fallback: false,
      points: res.points,
      distance: res.distance,
      etaSec: Math.max(1, Math.round(res.distance / 11.5)),
    };
  }

  // ---------- 5. 严格 1 Draw Call 3D 沿路流动发光光路（预分配 1200 段，零 GC） ----------
  const maxVerts = (MAX_RIBBON_SEGS + 1) * 2;
  const positions = new Float32Array(maxVerts * 3);
  const uvs = new Float32Array(maxVerts * 2);
  const indices = new Uint16Array(MAX_RIBBON_SEGS * 6);
  for (let i = 0; i < MAX_RIBBON_SEGS; i++) {
    const v0 = i * 2;
    const base = i * 6;
    indices[base] = v0;
    indices[base + 1] = v0 + 1;
    indices[base + 2] = v0 + 2;
    indices[base + 3] = v0 + 1;
    indices[base + 4] = v0 + 3;
    indices[base + 5] = v0 + 2;
  }

  const ribbonGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const uvAttr = new THREE.BufferAttribute(uvs, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  ribbonGeo.setAttribute('position', posAttr);
  ribbonGeo.setAttribute('uv', uvAttr);
  ribbonGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  ribbonGeo.setDrawRange(0, 0);

  const ribbonMat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x5ff7d0) },
      uTotalDist: { value: 100 },
      uFadeNear: { value: 5.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.name = 'RoadNavLuminousRibbon';
  ribbonMesh.visible = false;
  ribbonMesh.castShadow = false;
  ribbonMesh.receiveShadow = false;
  ribbonMesh.frustumCulled = false;
  ribbonMesh.renderOrder = 4;
  ribbonMesh.userData.skipAnimeOutline = true;
  if (scene) scene.add(ribbonMesh);

  // 活跃导航状态
  let destination = null; // { x, z, name, colorHex, mode }
  let activeRoute = null; // { points, distance, etaSec }
  let progressIdx = 0;
  let remainingDist = 0;
  let lastBuildX = NaN;
  let lastBuildZ = NaN;
  let lastRerouteX = NaN;
  let lastRerouteZ = NaN;
  let rerouteCooldown = 0;
  let lastPlayerPos = null;
  let disposed = false;

  /** 分帧惰性烘焙前方进入 350m 高精度圈的远段光路点高程（避免长途路线单帧卡顿） */
  function refineNearRoutePoints(px, pz, startIndex) {
    if (!activeRoute || !Array.isArray(activeRoute.points)) return false;
    const pts = activeRoute.points;
    let baked = 0;
    let changed = false;
    for (let i = Math.max(0, startIndex); i < pts.length && baked < LAZY_BAKE_POINTS_PER_FRAME; i++) {
      const pt = pts[i];
      if (pt.exact) continue;
      const dx = pt.x - px;
      const dz = pt.z - pz;
      if (dx * dx + dz * dz > HIGH_RES_SAMPLE_RADIUS_SQ) break;
      const prevY = i > 0 ? pts[i - 1].y - 0.22 : null;
      const sy = sampleSurfaceY(pt.x, pt.z, prevY);
      pt.y = sy + 0.22;
      pt.exact = true;
      baked++;
      changed = true;
    }
    return changed;
  }

  function rebuildRibbonFrom(startPt, startIndex) {
    if (!activeRoute || !activeRoute.points || activeRoute.points.length < 2) {
      ribbonGeo.setDrawRange(0, 0);
      ribbonMesh.visible = false;
      return;
    }
    const pts = activeRoute.points;
    const count = Math.min(MAX_RIBBON_SEGS + 1, 1 + Math.max(0, pts.length - startIndex));
    if (count < 2) {
      ribbonGeo.setDrawRange(0, 0);
      ribbonMesh.visible = false;
      return;
    }

    let cumDist = 0;
    let prevX = startPt.x;
    let prevY = startPt.y;
    let prevZ = startPt.z;

    for (let k = 0; k < count; k++) {
      const pt = k === 0 ? startPt : pts[startIndex + k - 1];
      const nextPt = k + 1 < count ? pts[startIndex + k] : pt;
      const prevForTan = k === 0 ? pt : k === 1 ? startPt : pts[startIndex + k - 2];

      if (k > 0) {
        cumDist += dist2D(prevX, prevZ, pt.x, pt.z);
      }
      prevX = pt.x;
      prevY = pt.y;
      prevZ = pt.z;

      let tx = nextPt.x - prevForTan.x;
      let tz = nextPt.z - prevForTan.z;
      const tLen = Math.hypot(tx, tz);
      if (tLen > 1e-4) {
        tx /= tLen;
        tz /= tLen;
      } else {
        tx = 0;
        tz = 1;
      }
      const rx = -tz * RIBBON_HALF_W;
      const rz = tx * RIBBON_HALF_W;

      const vBase = k * 2;
      positions[vBase * 3] = pt.x - rx;
      positions[vBase * 3 + 1] = pt.y;
      positions[vBase * 3 + 2] = pt.z - rz;
      positions[(vBase + 1) * 3] = pt.x + rx;
      positions[(vBase + 1) * 3 + 1] = pt.y;
      positions[(vBase + 1) * 3 + 2] = pt.z + rz;

      uvs[vBase * 2] = 0;
      uvs[vBase * 2 + 1] = cumDist;
      uvs[(vBase + 1) * 2] = 1;
      uvs[(vBase + 1) * 2 + 1] = cumDist;
    }

    remainingDist = cumDist;
    ribbonMat.uniforms.uTotalDist.value = Math.max(1, cumDist);
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    ribbonGeo.setDrawRange(0, (count - 1) * 6);
    ribbonMesh.visible = true;
  }

  // 手选路标没有连通路线时只保留目标。跨河、穿楼的直线不能当成可行驶路面。
  function isMarkerOnly(wp = null) {
    return destination?.mode === 'waypoint' && Boolean(activeRoute?.fallback) &&
      (!wp || (wp.x === destination.x && wp.z === destination.z));
  }

  function rebuildRoute() {
    activeRoute = computeRoute(lastPlayerPos.x, lastPlayerPos.z, destination.x, destination.z);
    progressIdx = 0;
    lastBuildX = lastRerouteX = lastPlayerPos.x;
    lastBuildZ = lastRerouteZ = lastPlayerPos.z;
    if (!isMarkerOnly() && activeRoute.points.length >= 2) {
      rebuildRibbonFrom(activeRoute.points[0], 1);
    } else {
      remainingDist = 0;
      ribbonGeo.setDrawRange(0, 0);
      ribbonMesh.visible = false;
    }
  }

  function retryAfterMovement() {
    if (rerouteCooldown > 0) return false;
    const d2 = (lastPlayerPos.x - lastRerouteX) ** 2 + (lastPlayerPos.z - lastRerouteZ) ** 2;
    if (d2 < REROUTE_MIN_MOVE_M ** 2) return false;
    rerouteCooldown = REROUTE_COOLDOWN_S;
    rebuildRoute();
    return true;
  }

  function setDestination(dest) {
    if (!dest || !Number.isFinite(dest.x) || !Number.isFinite(dest.z)) {
      clearDestination();
      return null;
    }
    const colorHex = Number.isFinite(dest.colorHex) ? dest.colorHex : 0x5ff7d0;
    destination = {
      x: dest.x,
      z: dest.z,
      name: dest.name || '目的地',
      colorHex,
      mode: dest.mode || 'nav',
    };
    ribbonMat.uniforms.uColor.value.setHex(colorHex);
    rerouteCooldown = 0;
    if (lastPlayerPos) rebuildRoute();
    else activeRoute = null;
    return getActiveRoute();
  }

  function clearDestination() {
    destination = null;
    activeRoute = null;
    progressIdx = 0;
    remainingDist = 0;
    lastRerouteX = NaN;
    lastRerouteZ = NaN;
    ribbonGeo.setDrawRange(0, 0);
    ribbonMesh.visible = false;
  }

  function update(dt, playerPos, options = {}) {
    if (disposed) return;
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    ribbonMat.uniforms.uTime.value += safeDt;
    if (rerouteCooldown > 0) rerouteCooldown = Math.max(0, rerouteCooldown - safeDt);

    if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      lastPlayerPos = {
        x: playerPos.x,
        y: Number(playerPos.y) || 0,
        z: playerPos.z,
      };
    }

    if (options.isIndoors || !destination || !lastPlayerPos) {
      ribbonMesh.visible = false;
      return;
    }

    if (!activeRoute) {
      rebuildRoute();
      return;
    }
    // 无路或起终点投影重合时，原地不用每帧重复寻路。回到通路后恢复指引。
    if (isMarkerOnly() || activeRoute.points.length < 2) {
      retryAfterMovement();
      return;
    }

    // 在当前进度前后窗口内寻找玩家在路线上的最近投影，裁剪身后已走路段
    const pts = activeRoute.points;
    const winStart = Math.max(0, progressIdx - 2);
    const winEnd = Math.min(pts.length - 2, progressIdx + 28);
    let bestSegIdx = progressIdx;
    let bestProj = null;
    let bestD2 = Infinity;

    for (let i = winStart; i <= winEnd; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const proj = projectPointToSeg(lastPlayerPos.x, lastPlayerPos.z, a.x, a.z, b.x, b.z);
      if (proj.distSq < bestD2) {
        bestD2 = proj.distSq;
        bestSegIdx = i;
        bestProj = proj;
      }
    }

    // 偏离 > 18m 自动 A* 重算（节流 >= 0.55s，且玩家相对上次重算位移 >= 4m 才触发，静止/公园原地驻足不空重算）
    if (bestD2 > REROUTE_DEV_M * REROUTE_DEV_M && retryAfterMovement()) return;

    progressIdx = bestSegIdx;
    const refined = refineNearRoutePoints(lastPlayerPos.x, lastPlayerPos.z, bestSegIdx);
    const movedSq = (lastPlayerPos.x - lastBuildX) ** 2 + (lastPlayerPos.z - lastBuildZ) ** 2;
    if (bestProj && (refined || !Number.isFinite(movedSq) || movedSq > 0.12)) {
      lastBuildX = lastPlayerPos.x;
      lastBuildZ = lastPlayerPos.z;
      const a = pts[bestSegIdx];
      const b = pts[bestSegIdx + 1];
      const interpY = a.y + (b.y - a.y) * bestProj.t;
      rebuildRibbonFrom({ x: bestProj.x, y: interpY, z: bestProj.z }, bestSegIdx + 1);
    } else {
      ribbonMesh.visible = Array.isArray(activeRoute?.points) && activeRoute.points.length >= 2;
    }
  }

  function getActiveRoute() {
    if (!destination) return null;
    const markerOnly = isMarkerOnly();
    const pts = !markerOnly && activeRoute?.points ? activeRoute.points.slice(progressIdx) : [];
    return {
      markerOnly,
      points: pts,
      distance: markerOnly ? 0 : Math.round(remainingDist || activeRoute?.distance || 0),
      target: { ...destination },
      colorHex: destination.colorHex,
      mode: destination.mode,
    };
  }

  function getStats() {
    return {
      nodeCount: nodesX.length,
      segmentCount: segments.length,
      groundJunctions,
      buildMs: Number(buildMs.toFixed(2)),
      drawCalls: 1,
      active: Boolean(destination),
      remainingDist: Math.round(remainingDist),
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearDestination();
    ribbonGeo.dispose();
    ribbonMat.dispose();
    if (ribbonMesh.parent) ribbonMesh.parent.remove(ribbonMesh);
  }

  return {
    mesh: ribbonMesh,
    setDestination,
    clearDestination,
    snapToRoadCurb,
    computeRoute,
    update,
    getActiveRoute,
    isMarkerOnly,
    getStats,
    dispose,
  };
}
