import { addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';
import { streetMaterial } from '../../urban/StreetLight.js';
import { paperLight, warmLanterns, yaobuSignbook, yaobuTrees } from './YaobuNight.js';
import { getLandmarkExclusionZone } from '../../LandmarkExclusions.js';
import {
  YAOBU_DEFAULT_DATUMS,
  YAOBU_EXCLUSION_POLY,
  YAOBU_PROTECTED_ROADS,
  createCollector,
  addMeshWithEdges,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  pushSolidGableRoof,
  pushSolidMatouqiang,
  sampleRingElevationRange,
  sampleYaobuGroundY,
  distToPolyline2D,
  isInYaobuProtectedRoad,
} from './YaobuKit.js';

/**
 * 阶段 4.3「窑埠古镇精雕」— 古镇青瓦骑楼商业街区（YaobuAncientStreets.js）
 *
 * 100% Clean-Slate 实心封闭 3D 模块化古建精雕，严格贴合 geometry.json 实测 35 栋建筑轮廓：
 * - 逐栋实时采样地形高程（sampleRingElevationRange），实心石基深埋至 minY - 1.25m 以下；
 * - 严格避让 15 条 Stage-1 保护道路（蟠龙路 / 镇西上步道 / 镇内主巷 road#1466..1477）
 *   与三大地标广场（龙城阁广场 / 蟠龙门楼 / 盘古文化广场与古戏台），零穿模、零 Z-fighting；
 * - 导出 createYaobuAncientStreets(datums, mapCtx, materialLib, geometryData)，
 *   返回独立命名根组 YaobuAncientStreetsGroup，内含 3 个独立子组：
 *   1. YaobuCulturalFactories — 北文创红顶工业遗存区（Z <= -600，3 栋 b#10964 / 10965 / 10998）
 *   2. YaobuQilouCourtyards   — 核心古镇青瓦骑楼与合院商业街区（Z > -600，32 栋，底层 4.0m 真三维可穿行木柱骑楼 + 青瓦双坡顶 + 三叠级纯白马头墙）
 *   3. YaobuStreetProps       — 古街氛围道具与绿化（InstancedMesh 批处理：屋檐红灯笼阵、复古古街灯笼路灯、青石花坛、实木长椅、切面榕树/桂花树）
 */

// ============================================================================
// 三大地标避让保护区（建筑与街景道具均严格避让，杜绝任何穿模）
// ============================================================================

const PANGU_PLAZA_EXCLUSION = Object.freeze({
  minX: 1052.5,
  maxX: 1137.5,
  minZ: -569.5,
  maxZ: -490.5,
});

const LONGCHENG_PLAZA_EXCLUSION = Object.freeze({
  cx: 1131.1,
  cz: -336.7,
  halfW: 31.0,
  halfD: 27.0,
  yaw: 0.14,
});

const PANLONG_GATE_EXCLUSION = Object.freeze({
  cx: 1059.0,
  cz: -408.0,
  halfW: 12.5,
  halfD: 9.5,
  yaw: -Math.atan2(-390.0 - (-424.0), 1103.7 - 1018.7),
});

// ============================================================================
// 通用几何、轮廓清理与多边形分解辅助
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
        const { finish, ...overrides } = optsByMat[key] || {};
        const mat = finish || materialLib.get(key);
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: `${prefix}_${key}`,
          edgeAngle: 26,
          ...overrides,
        });
      }
    },
  };
}

function getBuildingRing(b) {
  const raw = b && (b.ring || b.outer || b.points || b.polygon);
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const ccw = ensureCCW(raw);
  return ccw.length >= 3 ? ccw : null;
}

function ringCentroid(ring) {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  return [sx / ring.length, sz / ring.length];
}

function ringAreaAbs(ring) {
  return Math.abs(ringSignedAreaXZ(ring));
}

function pointInPolygon2D(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function isInsideOrientedRect(px, pz, rect, extraMargin = 0) {
  const dx = px - rect.cx;
  const dz = pz - rect.cz;
  const cosY = Math.cos(rect.yaw);
  const sinY = Math.sin(rect.yaw);
  const lx = dx * cosY - dz * sinY;
  const lz = dx * sinY + dz * cosY;
  return (
    Math.abs(lx) <= rect.halfW + extraMargin &&
    Math.abs(lz) <= rect.halfD + extraMargin
  );
}

function isInLandmarkZone(px, pz, extraMargin = 0) {
  if (
    px >= PANGU_PLAZA_EXCLUSION.minX - extraMargin &&
    px <= PANGU_PLAZA_EXCLUSION.maxX + extraMargin &&
    pz >= PANGU_PLAZA_EXCLUSION.minZ - extraMargin &&
    pz <= PANGU_PLAZA_EXCLUSION.maxZ + extraMargin
  ) {
    return true;
  }
  if (isInsideOrientedRect(px, pz, LONGCHENG_PLAZA_EXCLUSION, extraMargin)) return true;
  if (isInsideOrientedRect(px, pz, PANLONG_GATE_EXCLUSION, extraMargin)) return true;
  return false;
}

function ringOBB(ring) {
  const [cx, cz] = ringCentroid(ring);
  let bestLen = 0;
  let bestAng = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) {
      bestLen = len;
      bestAng = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  const ca = Math.cos(bestAng);
  const sa = Math.sin(bestAng);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const u = (p[0] - cx) * ca + (p[1] - cz) * sa;
    const v = -(p[0] - cx) * sa + (p[1] - cz) * ca;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const uMid = (minU + maxU) * 0.5;
  const vMid = (minV + maxV) * 0.5;
  const obbCx = cx + uMid * ca - vMid * sa;
  const obbCz = cz + uMid * sa + vMid * ca;
  return {
    cx: obbCx,
    cz: obbCz,
    refCx: cx,
    refCz: cz,
    minU,
    maxU,
    minV,
    maxV,
    width: maxU - minU,
    depth: maxV - minV,
    ang: bestAng,
    yaw: -bestAng,
    ca,
    sa,
  };
}

function closestPointOnPolyline(px, pz, polyline) {
  let bestD = Infinity;
  let bestX = px;
  let bestZ = pz;
  let segUx = 1;
  let segUz = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    const ax = polyline[i][0];
    const az = polyline[i][1];
    const bx = polyline[i + 1][0];
    const bz = polyline[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = ax + t * dx;
    const qz = az + t * dz;
    const d = Math.hypot(px - qx, pz - qz);
    if (d < bestD) {
      bestD = d;
      bestX = qx;
      bestZ = qz;
      const len = Math.sqrt(lenSq) || 1;
      segUx = dx / len;
      segUz = dz / len;
    }
  }
  return { dist: bestD, qx: bestX, qz: bestZ, segUx, segUz };
}

function minDistToYaobuRoads(x, z) {
  let best = Infinity;
  for (let i = 0; i < YAOBU_PROTECTED_ROADS.length; i++) {
    const r = YAOBU_PROTECTED_ROADS[i];
    const d = distToPolyline2D(x, z, r.points) - r.halfWidth;
    if (d < best) best = d;
  }
  return best;
}

/**
 * 沿半平面 (nx*x + nz*z >= d) 精确裁剪二维多边形（Sutherland-Hodgman）。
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
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    } else if (!inA && inB) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      out.push(b);
    }
  }
  return ensureCCW(out);
}

/**
 * 生成绕 Y 轴旋转 yaw 的 CCW 矩形轮廓（与 pushBox 坐标系 100% 一致）。
 */
function makeRectRing(cx, cz, w, d, yaw = 0) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toW = (lx, lz) => [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];
  return ensureCCW([
    toW(hw, hd),
    toW(hw, -hd),
    toW(-hw, -hd),
    toW(-hw, hd),
  ]);
}

/**
 * 校验并消除建筑与三大地标区（盘古广场/古戏台/龙城阁/蟠龙门楼）及 15 条保护道路的穿模。
 * - b#10535 原实测轮廓覆盖盘古广场东北角并与古戏台 (1122,-530) 碰撞，精准平移重塑至盘古广场东侧紧邻空地，
 *   完整保留全部 35 栋古镇体量并优雅围合广场东北侧；
 * - b#10572 与 b#10547 边缘略探入盘古广场红线，精准半平面齐边裁退；
 * - 其余贴近镇内巷道（road#1467/1469/1474/1477/1033）的角点自动退让至道路净空外 >= 0.35m。
 */
function sanitizeBuildingFootprint(ringRaw, idx) {
  let ring = ensureCCW(ringRaw);
  if (ring.length < 3) return null;

  // 1) 三大地标零侵入处理（保留 0.8~1.2m 挑檐与装饰安全退界，杜绝任意构件探入三大地标广场）
  if (idx === 10535) {
    // 原 b#10535 位于盘古广场内部且碰古戏台：规整安置于盘古广场东侧紧邻空地（X∈[1139,1158], Z∈[-551,-532]）
    ring = makeRectRing(1148.5, -541.5, 19.2, 11.4, 0.44);
  } else if (idx === 10572) {
    // 仅西角 (1130.5,-519.1) 略入盘古广场东界 X=1136，半平面齐边裁退至 X >= 1138.8
    ring = clipPolygonHalfPlane(ring, 1, 0, 1138.8);
  } else if (idx === 10547) {
    // 仅北缘 Z=-499.1 略入盘古广场南界 Z=-492，半平面齐边裁退至 Z >= -489.8
    ring = clipPolygonHalfPlane(ring, 0, 1, -489.8);
  } else if (idx === 10978) {
    // 西南直边 (1127,-576.7)->(1137.1,-555.2) 轻微切过盘古广场东北角 (1136,-568)，裁去微小角尖保持 100% 净空
    // 保留 0.85*(x - 1137.2) - 0.52*(z + 569.2) >= 0
    ring = clipPolygonHalfPlane(ring, 0.85, -0.52, 0.85 * 1137.2 - 0.52 * (-569.2));
  }

  if (ring.length < 3 || ringAreaAbs(ring) < 20) return null;

  // 2) 保护道路净空自动退让（严格朝建筑质心一侧法向退回，防止跨路反推或长边切入弯曲巷道）
  const [cx, cz] = ringCentroid(ring);
  const pts = ring.map(([x, z]) => [x, z]);
  const n = pts.length;

  const getRoadAwayNormal = (hit) => {
    // 取道路切线的法向，并确保严格指向建筑质心 (cx, cz) 所在一侧
    let nx = -hit.segUz;
    let nz = hit.segUx;
    const toCx = cx - hit.qx;
    const toCz = cz - hit.qz;
    const dot = nx * toCx + nz * toCz;
    if (Math.abs(dot) < 1e-4) {
      const len = Math.hypot(toCx, toCz) || 1;
      return [toCx / len, toCz / len];
    }
    return dot < 0 ? [-nx, -nz] : [nx, nz];
  };

  const pushPointOut = (pt, road, minAllow) => {
    const hit = closestPointOnPolyline(pt[0], pt[1], road.points);
    if (hit.dist >= minAllow) return false;
    const [nx, nz] = getRoadAwayNormal(hit);
    const signedDist = (pt[0] - hit.qx) * nx + (pt[1] - hit.qz) * nz;
    if (signedDist >= minAllow) return false;
    const delta = minAllow - signedDist + 0.08;
    pt[0] += nx * delta;
    pt[1] += nz * delta;
    return true;
  };

  for (let pass = 0; pass < 5; pass++) {
    // 2a) 逐顶点退让至本侧安全净空外
    for (let i = 0; i < n; i++) {
      for (let rIdx = 0; rIdx < YAOBU_PROTECTED_ROADS.length; rIdx++) {
        const road = YAOBU_PROTECTED_ROADS[rIdx];
        pushPointOut(pts[i], road, road.halfWidth + 0.60);
      }
    }
    // 2b) 逐边密集采样检查（确保整条直边无任意一点落入道路净空内）
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 1.0) continue;
      const samples = Math.min(12, Math.max(2, Math.ceil(segLen / 4.5)));
      for (let rIdx = 0; rIdx < YAOBU_PROTECTED_ROADS.length; rIdx++) {
        const road = YAOBU_PROTECTED_ROADS[rIdx];
        const minAllow = road.halfWidth + 0.60;
        let worstDeficit = 0;
        let pushNx = 0;
        let pushNz = 0;
        for (let s = 1; s < samples; s++) {
          const t = s / samples;
          const sx = a[0] + (b[0] - a[0]) * t;
          const sz = a[1] + (b[1] - a[1]) * t;
          const hit = closestPointOnPolyline(sx, sz, road.points);
          if (hit.dist < minAllow) {
            const [nx, nz] = getRoadAwayNormal(hit);
            const signedDist = (sx - hit.qx) * nx + (sz - hit.qz) * nz;
            const deficit = minAllow - signedDist + 0.10;
            if (deficit > worstDeficit) {
              worstDeficit = deficit;
              pushNx = nx;
              pushNz = nz;
            }
          }
        }
        if (worstDeficit > 0) {
          a[0] += pushNx * worstDeficit;
          a[1] += pushNz * worstDeficit;
          b[0] += pushNx * worstDeficit;
          b[1] += pushNz * worstDeficit;
        }
      }
    }
  }

  const cleaned = ensureCCW(pts);
  if (cleaned.length < 3 || ringAreaAbs(cleaned) < 20) return null;
  return cleaned;
}

function segmentsIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return (
    ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
    ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))
  );
}

function isSimplePolygon(ring) {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.12) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect2D(a, b, ring[j], ring[(j + 1) % n])) return false;
    }
  }
  return true;
}

/**
 * 稳健多边形边内缩（支持按边指定骑楼退进深度，确保复杂凹多边形绝不自交翻转）。
 */
function insetPolygonByEdgeDistances(ring, edgeInsets) {
  const n = ring.length;
  if (n < 3) return null;
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return null;
    // +Y 俯视 CCW（signedAreaXZ < 0）：外法线 (-dz, dx)，朝内法线 (+dz, -dx)
    const ix = dz / len;
    const iz = -dx / len;
    const off = edgeInsets[i] || 0;
    lines.push({
      p: [a[0] + ix * off, a[1] + iz * off],
      d: [dx / len, dz / len],
    });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const curr = lines[i];
    const det = prev.d[0] * curr.d[1] - prev.d[1] * curr.d[0];
    if (Math.abs(det) < 1e-3) {
      out.push([curr.p[0], curr.p[1]]);
    } else {
      const rx = curr.p[0] - prev.p[0];
      const rz = curr.p[1] - prev.p[1];
      const t = (rx * curr.d[1] - rz * curr.d[0]) / det;
      const clampedT = Math.max(-7.5, Math.min(7.5, t));
      out.push([prev.p[0] + prev.d[0] * clampedT, prev.p[1] + prev.d[1] * clampedT]);
    }
  }

  const areaOrig = ringAreaAbs(ring);
  const signedNew = ringSignedAreaXZ(out);
  if (signedNew >= -1.0) return null;
  if (Math.abs(signedNew) < areaOrig * 0.24) return null;
  if (!isSimplePolygon(out)) return null;

  for (let i = 0; i < n; i++) {
    const a0 = ring[i];
    const b0 = ring[(i + 1) % n];
    const a1 = out[i];
    const b1 = out[(i + 1) % n];
    const dot = (b0[0] - a0[0]) * (b1[0] - a1[0]) + (b0[1] - a0[1]) * (b1[1] - a1[1]);
    if (dot <= 0) return null;
  }
  return out;
}

/**
 * 将复杂合院/多翼多边形在 OBB 主轴坐标系下自动分解为严格落于轮廓内部的矩形屋翼集合。
 * 保证每段双坡青瓦屋顶/厂房红顶 100% 精准贴合建筑轮廓，零悬出街道、零吞并道路。
 */
function decomposePolygonIntoRoofWings(ring, cellSize = 1.85, maxWings = 8) {
  const obb = ringOBB(ring);
  const area = ringAreaAbs(ring);
  const fillRatio = area / Math.max(1, obb.width * obb.depth);

  // 标准矩形/近似凸矩形直接返回单一精准主翼（宽 >= 深）
  if (ring.length === 4 && fillRatio >= 0.86) {
    const longAlongU = obb.width >= obb.depth;
    return [
      {
        cx: obb.cx,
        cz: obb.cz,
        w: longAlongU ? obb.width : obb.depth,
        d: longAlongU ? obb.depth : obb.width,
        yaw: longAlongU ? obb.yaw : obb.yaw + Math.PI * 0.5,
        isPrimaryWing: true,
      },
    ];
  }

  const cols = Math.max(2, Math.min(64, Math.round(obb.width / cellSize)));
  const rows = Math.max(2, Math.min(64, Math.round(obb.depth / cellSize)));
  const du = obb.width / cols;
  const dv = obb.depth / rows;
  const grid = Array.from({ length: rows }, () => new Uint8Array(cols));

  for (let r = 0; r < rows; r++) {
    const v = obb.minV + (r + 0.5) * dv;
    for (let c = 0; c < cols; c++) {
      const u = obb.minU + (c + 0.5) * du;
      const wx = obb.refCx + u * obb.ca - v * obb.sa;
      const wz = obb.refCz + u * obb.sa + v * obb.ca;
      if (pointInPolygon2D(wx, wz, ring)) {
        grid[r][c] = 1;
      }
    }
  }

  const wings = [];
  for (let iter = 0; iter < maxWings; iter++) {
    let bestArea = 0;
    let best = null;
    const heights = new Int32Array(cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        heights[c] = grid[r][c] ? heights[c] + 1 : 0;
      }
      for (let c0 = 0; c0 < cols; c0++) {
        if (heights[c0] === 0) continue;
        let minH = heights[c0];
        for (let c1 = c0; c1 < cols && heights[c1] > 0; c1++) {
          if (heights[c1] < minH) minH = heights[c1];
          const w = (c1 - c0 + 1) * du;
          const h = minH * dv;
          const a = w * h;
          if (a > bestArea && Math.min(w, h) >= 3.2) {
            bestArea = a;
            best = { r0: r - minH + 1, r1: r, c0, c1, w, d: h };
          }
        }
      }
    }
    if (!best || bestArea < 26) break;

    for (let r = best.r0; r <= best.r1; r++) {
      for (let c = best.c0; c <= best.c1; c++) {
        grid[r][c] = 0;
      }
    }

    const uMid = obb.minU + (best.c0 + best.c1 + 1) * 0.5 * du;
    const vMid = obb.minV + (best.r0 + best.r1 + 1) * 0.5 * dv;
    const wcx = obb.refCx + uMid * obb.ca - vMid * obb.sa;
    const wcz = obb.refCz + uMid * obb.sa + vMid * obb.ca;
    const longAlongU = best.w >= best.d;
    wings.push({
      cx: wcx,
      cz: wcz,
      w: longAlongU ? best.w : best.d,
      d: longAlongU ? best.d : best.w,
      yaw: longAlongU ? obb.yaw : obb.yaw + Math.PI * 0.5,
      isPrimaryWing: iter === 0,
    });
  }

  if (wings.length === 0) {
    const longAlongU = obb.width >= obb.depth;
    wings.push({
      cx: obb.cx,
      cz: obb.cz,
      w: Math.max(4.0, (longAlongU ? obb.width : obb.depth) * 0.85),
      d: Math.max(4.0, (longAlongU ? obb.depth : obb.width) * 0.85),
      yaw: longAlongU ? obb.yaw : obb.yaw + Math.PI * 0.5,
      isPrimaryWing: true,
    });
  }
  return wings;
}

/**
 * 将大进深屋翼自动按合院双坡开间均分（单跨深度控制在 7.5~14.5m），
 * 形成真实古镇连片双坡青瓦屋面与脊谷韵律，杜绝夸张畸高巨型大棚顶。
 */
function splitWideWingIntoBays(wing, maxBayDepth = 15.0) {
  if (wing.d <= maxBayDepth) return [wing];
  const bayCount = Math.min(3, Math.max(2, Math.ceil(wing.d / 12.2)));
  const bayD = wing.d / bayCount;
  const sinY = Math.sin(wing.yaw);
  const cosY = Math.cos(wing.yaw);
  // 局部 +Z 方向在世界空间为 (sinY, cosY)
  const out = [];
  for (let i = 0; i < bayCount; i++) {
    const lz = -wing.d * 0.5 + (i + 0.5) * bayD;
    out.push({
      cx: wing.cx + lz * sinY,
      cz: wing.cz + lz * cosY,
      w: wing.w,
      d: bayD - 0.16,
      yaw: wing.yaw,
      isPrimaryWing: wing.isPrimaryWing && (i === 0 || i === bayCount - 1),
    });
  }
  return out;
}

// ============================================================================
// 1. YaobuCulturalFactories（北文创红顶工业遗存区：Z <= -600，3 栋）
// ============================================================================

function buildSingleCulturalFactory(buckets, outerRing, meta, mapCtx) {
  const elev = sampleRingElevationRange(outerRing, mapCtx);
  const foundationBottomY = elev.minY - 1.25;
  const floorY = elev.maxY + 0.08;
  const idx = meta.idx;

  // 工业遗存层高：b#10965 主厂房 10.6m，b#10964 多翼文创大厂 9.4m，b#10998 小窑炉展示厅 6.8m
  const wallH = idx === 10965 ? 10.6 : idx === 10964 ? 9.4 : 6.8;
  const eaveY = floorY + wallH;
  const dadoH = 1.45;

  const colStoneWarm = buckets.get('ybStoneWarm');
  const colStoneLight = buckets.get('ybStoneLight');
  const colBrick = buckets.get('ybGreyBrick');
  const colPlaster = buckets.get('ybPlaster');
  const colFactoryRed = buckets.get('ybFactoryRed');
  const colRidge = buckets.get('ybRidgeWhite');
  const colMetal = buckets.get('fqMetalDark');
  const colGlass = buckets.get('cbdDiwangGlass');
  const colCorten = buckets.get('ybCortenRust');
  const colTimberDark = buckets.get('ybTimberDark');

  // 1) 深埋实心石砌基座（minY - 1.25m 至 floorY）
  colStoneWarm.pushExtrudedPolygon(outerRing, foundationBottomY, floorY);

  // 2) 全封闭实心厂房墙体（底层暖青砖勒脚 + 上部暖灰/浅米批荡主墙，零单面透空）
  colBrick.pushExtrudedPolygon(outerRing, floorY, floorY + dadoH);
  const wallBodyCol = idx === 10965 ? colPlaster : colBrick;
  const trimBandCol = idx === 10965 ? colBrick : colPlaster;
  wallBodyCol.pushExtrudedPolygon(outerRing, floorY + dadoH, eaveY);

  // 3) 厂房实心屋面压顶板（避免复杂多翼转角出现露缝）
  colStoneWarm.pushExtrudedPolygon(outerRing, eaveY, eaveY + 0.16);

  // 4) 沿全部外立面精雕工业壁柱、大跨度钢框拱窗/高窗凹龛与工业文创入口雨棚
  for (let i = 0; i < outerRing.length; i++) {
    const a = outerRing[i];
    const b = outerRing[(i + 1) % outerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.4) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;

    // 勒脚石材压线 + 顶檐工业砖齿腰线
    colStoneLight.pushBox(midX + nx * 0.10, floorY + dadoH, midZ + nz * 0.10, len + 0.16, 0.20, 0.20, yaw);
    trimBandCol.pushBox(midX + nx * 0.14, eaveY - 0.18, midZ + nz * 0.14, len + 0.24, 0.36, 0.28, yaw);

    // 竖向结构砖壁柱与柱顶石帽
    const bayCount = Math.max(1, Math.round(len / 5.6));
    const baySpan = len / bayCount;
    for (let k = 0; k <= bayCount; k++) {
      const uDist = k * baySpan;
      const px = a[0] + ux * uDist + nx * 0.14;
      const pz = a[1] + uz * uDist + nz * 0.14;
      colBrick.pushBox(px, floorY + wallH * 0.5, pz, 0.56, wallH - 0.12, 0.28, yaw);
      colStoneLight.pushBox(px, eaveY - 0.08, pz, 0.68, 0.22, 0.36, yaw);
    }

    // 跨间大尺幅工业钢框多格高窗（实心背墙内衬，防 Z-fighting）
    if (len >= 5.2) {
      for (let k = 0; k < bayCount; k++) {
        const uMid = (k + 0.5) * baySpan;
        const wx = a[0] + ux * uMid;
        const wz = a[1] + uz * uMid;
        const winW = Math.min(3.4, baySpan - 1.35);
        if (winW < 1.1) continue;

        // 底层主入口门廊（大跨长边正中 1 跨，配耐候锈红钢板雨棚呼应文创园气质）
        const isPortal = len >= 18.0 && k === Math.floor(bayCount * 0.5);
        if (isPortal) {
          const doorH = Math.min(4.2, wallH - 2.0);
          colMetal.pushBox(wx + nx * 0.09, floorY + doorH * 0.5, wz + nz * 0.09, winW + 0.36, doorH, 0.18, yaw);
          colTimberDark.pushBox(wx + nx * 0.14, floorY + doorH * 0.48, wz + nz * 0.14, winW - 0.12, doorH - 0.16, 0.10, yaw);
          colGlass.pushBox(wx + nx * 0.17, floorY + doorH * 0.72, wz + nz * 0.17, winW - 0.36, doorH * 0.34, 0.08, yaw);
          // 耐候锈红工业钢板挑檐雨棚 + 双斜拉杆
          colCorten.pushBox(wx + nx * 0.95, floorY + doorH + 0.20, wz + nz * 0.95, winW + 1.2, 0.22, 1.90, yaw);
          for (const side of [-1, 1]) {
            const su = side * (winW * 0.45);
            const pWall = [wx + ux * su + nx * 0.12, floorY + doorH + 1.25, wz + uz * su + nz * 0.12];
            const pTip = [wx + ux * su + nx * 1.65, floorY + doorH + 0.26, wz + uz * su + nz * 1.65];
            colMetal.pushStrut(pWall, pTip, 0.07, 0.07);
          }
          continue;
        }

        const winY0 = floorY + dadoH + 0.45;
        const winY1 = eaveY - 1.05;
        const winH = winY1 - winY0;
        if (winH < 1.4) continue;
        const winYc = (winY0 + winY1) * 0.5;

        // 工业拱窗/阶梯拱楣石套 + 钢框 + 实心蓝灰窗玻璃 + 工业井字钢格栅
        colStoneLight.pushBox(wx + nx * 0.14, winY0 - 0.10, wz + nz * 0.14, winW + 0.36, 0.18, 0.28, yaw);
        colBrick.pushBox(wx + nx * 0.13, winY1 + 0.14, wz + nz * 0.13, winW + 0.36, 0.24, 0.26, yaw);
        colBrick.pushBox(wx + nx * 0.13, winY1 + 0.34, wz + nz * 0.13, winW * 0.72, 0.18, 0.24, yaw);
        colMetal.pushBox(wx + nx * 0.08, winYc, wz + nz * 0.08, winW + 0.14, winH + 0.10, 0.14, yaw);
        colGlass.pushBox(wx + nx * 0.13, winYc, wz + nz * 0.13, winW - 0.08, winH - 0.10, 0.08, yaw);

        // 工业钢窗竖梃与横档（2 竖 3 横）
        for (const frac of [-0.22, 0.22]) {
          colMetal.pushBox(wx + ux * (winW * frac) + nx * 0.16, winYc, wz + uz * (winW * frac) + nz * 0.16, 0.065, winH - 0.08, 0.07, yaw);
        }
        for (const hFrac of [0.28, 0.56, 0.80]) {
          colMetal.pushBox(wx + nx * 0.16, winY0 + winH * hFrac, wz + nz * 0.16, winW - 0.08, 0.065, 0.07, yaw);
        }
      }
    }
  }

  // 5) 标志性陶土红实心双坡工业屋顶（ybFactoryRed）+ 屋脊通长采光高窗老虎窗天窗
  const rawWings = decomposePolygonIntoRoofWings(outerRing, 1.9, 6);
  const roofWings = [];
  for (let wIdx = 0; wIdx < rawWings.length; wIdx++) {
    const bays = splitWideWingIntoBays(rawWings[wIdx], 22.0);
    for (let bIdx = 0; bIdx < bays.length; bIdx++) {
      roofWings.push(bays[bIdx]);
    }
  }

  for (let wIdx = 0; wIdx < roofWings.length; wIdx++) {
    const wing = roofWings[wIdx];
    const ridgeH = Math.min(3.8, Math.max(1.6, wing.d * 0.22));
    const isMajorWing = wing.w >= 14.0 && wing.d >= 8.0;

    pushSolidGableRoof(
      colFactoryRed,
      wing.cx,
      wing.cz,
      wing.w,
      wing.d,
      eaveY + 0.08,
      ridgeH,
      wing.yaw,
      {
        overhangX: 0.42,
        overhangZ: 0.58,
        thickness: 0.28,
        gableCollector: colBrick,
        ridgeCollector: colRidge,
        ridgeHeight: 0.22,
        ridgeWidth: 0.26,
      }
    );

    // 屋脊通长工业采光高窗天窗（Monitor Skylight，100% 实心封闭）
    if (isMajorWing) {
      const monW = wing.w * 0.72;
      const monD = Math.min(3.8, Math.max(2.2, wing.d * 0.24));
      const monBaseY = eaveY + ridgeH - 0.10;
      const monWallH = 1.45;
      const monRoofY = monBaseY + monWallH;

      // 天窗实心内芯墙（零透空）+ 两侧连续钢框采光高窗条
      colBrick.pushBox(wing.cx, monBaseY + monWallH * 0.5, wing.cz, monW, monWallH, monD, wing.yaw);
      const cosY = Math.cos(wing.yaw);
      const sinY = Math.sin(wing.yaw);
      const sideOff = monD * 0.5 + 0.05;
      for (const sSign of [-1, 1]) {
        const sx = wing.cx + sSign * sideOff * sinY;
        const sz = wing.cz + sSign * sideOff * cosY;
        colMetal.pushBox(sx, monBaseY + monWallH * 0.55, sz, monW - 0.6, monWallH * 0.72, 0.10, wing.yaw);
        colGlass.pushBox(
          wing.cx + sSign * (sideOff + 0.03) * sinY,
          monBaseY + monWallH * 0.55,
          wing.cz + sSign * (sideOff + 0.03) * cosY,
          monW - 0.9,
          monWallH * 0.56,
          0.06,
          wing.yaw
        );
      }
      // 天窗顶部迷你陶土红双坡顶
      pushSolidGableRoof(
        colFactoryRed,
        wing.cx,
        wing.cz,
        monW,
        monD,
        monRoofY,
        0.78,
        wing.yaw,
        {
          overhangX: 0.30,
          overhangZ: 0.36,
          thickness: 0.16,
          gableCollector: colBrick,
          ridgeCollector: colRidge,
          ridgeHeight: 0.14,
          ridgeWidth: 0.18,
        }
      );

      // 主山墙耐候锈红文创铭牌框（纯 3D 几何雕饰，零照片贴图）
      if (wing.isPrimaryWing) {
        const gableX = wing.cx - (wing.w * 0.5 + 0.12) * cosY;
        const gableZ = wing.cz + (wing.w * 0.5 + 0.12) * sinY;
        colCorten.pushBox(gableX, eaveY + ridgeH * 0.45, gableZ, 0.16, 1.35, Math.min(4.6, wing.d * 0.36), wing.yaw);
        colStoneLight.pushBox(gableX, eaveY + ridgeH * 0.45, gableZ, 0.20, 0.24, Math.min(3.6, wing.d * 0.26), wing.yaw);
      }
    }
  }

  return { idx, outerRing, elev, eaveY };
}

function createCulturalFactoriesGroup(factoryRecords, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuCulturalFactories';
  const buckets = createMaterialBuckets();
  const built = [];

  for (let i = 0; i < factoryRecords.length; i++) {
    const rec = factoryRecords[i];
    const info = buildSingleCulturalFactory(buckets, rec.ring, rec, mapCtx);
    if (info) built.push(info);
  }

  buckets.flushToGroup(group, materialLib, 'YaobuFactory', {
    cbdDiwangGlass: { edges: false },
    fqMetalDark: { edges: false },
    ybFactoryRed: { edgeAngle: 24 },
  });

  group.userData.buildingCount = built.length;
  return { group, built };
}

// ============================================================================
// 2. YaobuQilouCourtyards（核心古镇青瓦骑楼与合院商业街区：Z > -600，32 栋）
// ============================================================================

/**
 * 为单栋古镇建筑智能规划底层 4.0m 真三维可穿行实心木柱骑楼退进方案（目标 1.8m）。
 * 复杂凹形合院自动退级为安全无自交边内缩，确保 0 穿墙、0 退化。
 */
function computeYaobuArcadeSpec(outerRing, obb) {
  const n = outerRing.length;
  const edgeLens = [];
  const edgeRoadDists = [];
  for (let i = 0; i < n; i++) {
    const a = outerRing[i];
    const b = outerRing[(i + 1) % n];
    edgeLens.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    edgeRoadDists.push(minDistToYaobuRoads((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5));
  }

  const minDim = Math.min(obb.width, obb.depth);
  const tryConfigs = [];

  if (n === 4 && minDim >= 8.2) {
    tryConfigs.push(new Array(n).fill(1.8));
    tryConfigs.push(new Array(n).fill(1.55));
  } else if (n === 4 && minDim >= 5.2) {
    // 较窄临街单进铺面：临街主长边退进 1.65m，其余 0.9~1.1m
    const sorted = edgeLens.map((l, idx) => ({ l, d: edgeRoadDists[idx], idx })).sort((a, b) => a.d - b.d || b.l - a.l);
    const insets = new Array(n).fill(0.95);
    insets[sorted[0].idx] = Math.min(1.8, minDim * 0.30);
    tryConfigs.push(insets);
    const frontOnly = new Array(n).fill(0);
    frontOnly[sorted[0].idx] = Math.min(1.65, minDim * 0.32);
    tryConfigs.push(frontOnly);
  } else if (n === 4) {
    // 超薄亭阁/临街铺（如 b#10576 9.7×3.8m 或裁退后 b#10547）：仅临街一侧退进 1.25m
    let frontIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      if (edgeLens[i] >= Math.max(obb.width, obb.depth) * 0.55 && edgeRoadDists[i] < bestScore) {
        bestScore = edgeRoadDists[i];
        frontIdx = i;
      }
    }
    const frontOnly = new Array(n).fill(0);
    frontOnly[frontIdx] = Math.min(1.35, minDim * 0.34);
    tryConfigs.push(frontOnly);
  } else {
    // 复杂合院多边形（n = 6..19）：优先全周 1.8m，逐级平滑回退至 1.5m / 1.25m / 仅长临街边 1.65m
    tryConfigs.push(new Array(n).fill(1.8));
    tryConfigs.push(new Array(n).fill(1.5));
    tryConfigs.push(new Array(n).fill(1.25));
    tryConfigs.push(edgeLens.map((l, i) => (l >= 7.0 && edgeRoadDists[i] < 30 ? 1.65 : 0)));
    tryConfigs.push(edgeLens.map((l) => (l >= 9.0 ? 1.45 : 0)));
  }

  for (let c = 0; c < tryConfigs.length; c++) {
    const cfg = tryConfigs[c];
    if (!cfg.some((v) => v > 0.35)) continue;
    const inner = insetPolygonByEdgeDistances(outerRing, cfg);
    if (inner) {
      return { innerRing: inner, edgeInsets: cfg, edgeLens, edgeRoadDists };
    }
  }

  // 安全兜底（绝不失败）
  const [cx, cz] = ringCentroid(outerRing);
  const scaled = outerRing.map(([x, z]) => [cx + (x - cx) * 0.82, cz + (z - cz) * 0.82]);
  return {
    innerRing: ensureCCW(scaled),
    edgeInsets: new Array(n).fill(1.2),
    edgeLens,
    edgeRoadDists,
  };
}

function buildSingleQilouCourtyard(buckets, outerRing, meta, mapCtx, lanternCollector) {
  const obb = ringOBB(outerRing);
  const elev = sampleRingElevationRange(outerRing, mapCtx);
  const seed = meta.idx;

  // 严格地形铁律：实心青石台基深埋至 minY - 1.25m，骑楼步坪落于 maxY + 0.08m
  const foundationBottomY = elev.minY - 1.25;
  const arcadeFloorY = elev.maxY + 0.08;
  const arcadeH = 4.00; // 底层 4.0m 真三维可穿行实心木柱骑楼
  const ceilingThick = 0.24;
  const ceilingBotY = arcadeFloorY + arcadeH - ceilingThick;
  const upperBaseY = arcadeFloorY + arcadeH;

  // 2~3 层桂北/岭南古镇天际线高度规划（总檐口高 7.2~10.6m，含屋脊与马头墙总高 9.5~13.5m）
  const minDim = Math.min(obb.width, obb.depth);
  const isMiniPavilion = minDim < 5.5 || ringAreaAbs(outerRing) < 120;
  const upperFloors = isMiniPavilion ? 1 : (seed % 3 === 0 || (meta.height >= 14 && seed % 2 === 0)) ? 2 : 1;
  const floorH = upperFloors === 2 ? 3.25 : 3.45;
  const upperH = upperFloors * floorH;
  const eaveY = upperBaseY + upperH;

  // 实景照片考证配色（对照 05/07 真实窑埠古镇航拍）：
  // 深炭青瓦屋顶 (ybTileDark 为主) + 暖青灰砖/米白粉墙交错 + 红棕漆原木柱廊阳台 (ybTimberRed/Dark) + 黛蓝金匾 (ybPlaqueBlue)
  const colPlaster = buckets.get('ybPlaster');
  const colWallCream = buckets.get('ybWallCream');
  const colBrick = buckets.get('ybGreyBrick');
  const colStoneLight = buckets.get('ybStoneLight');
  const colStoneWarm = buckets.get('ybStoneWarm');
  const colTimberDark = buckets.get('ybTimberDark');
  const colTimberRed = buckets.get('ybTimberRed');
  const colPlaqueBlue = buckets.get('ybPlaqueBlue');
  const colTile = buckets.get(seed % 5 >= 3 ? 'ybTileMid' : 'ybTileDark');
  const colTileCap = buckets.get('ybRidgeWhite');
  const colOiled = buckets.get('yaobuPaperPane');
  const colRidge = buckets.get('ybRidgeWhite');
  const colGold = buckets.get('ybGold');
  const colGlass = buckets.get('cbdDiwangGlass');
  const colMetal = buckets.get('fqMetalDark');

  // 约 40% 院落采用真实窑埠暖青灰砖墙面，约 60% 采用低彩度米白粉墙与青砖壁柱，高度契合 05/07 航拍质感
  const isGreyBrickFacade = seed % 5 === 1 || seed % 5 === 3;
  const colUpperWall = isGreyBrickFacade ? colBrick : colPlaster;
  const colWallTrim = isGreyBrickFacade ? colStoneLight : colBrick;
  const colShopUpper = isGreyBrickFacade ? colWallCream : colPlaster;

  // 柱廊与额枋统一使用实景红棕漆原木（ybTimberRed）与深胡桃木（ybTimberDark）交替
  const colPillar = seed % 2 === 0 ? colTimberRed : colTimberDark;
  const colBeam = seed % 2 === 0 ? colTimberDark : colTimberRed;

  const arcade = computeYaobuArcadeSpec(outerRing, obb);
  const { innerRing, edgeInsets, edgeLens, edgeRoadDists } = arcade;

  // --------------------------------------------------------------------------
  // 1) 实心深埋青石/暖石基座与骑楼铺地（foundationBottomY -> arcadeFloorY）
  // --------------------------------------------------------------------------
  colStoneWarm.pushExtrudedPolygon(outerRing, foundationBottomY, arcadeFloorY - 0.10);
  colStoneLight.pushExtrudedPolygon(outerRing, arcadeFloorY - 0.10, arcadeFloorY);

  // --------------------------------------------------------------------------
  // 2) 底层退进 1.8m 全封闭实心铺面核（arcadeFloorY -> ceilingBotY，钻入骑楼 0 透空！）
  // --------------------------------------------------------------------------
  const shopDadoH = 0.72;
  colBrick.pushExtrudedPolygon(innerRing, arcadeFloorY, arcadeFloorY + shopDadoH);
  colShopUpper.pushExtrudedPolygon(innerRing, arcadeFloorY + shopDadoH, ceilingBotY);

  // 找出最临街 1~2 条主立面（用于阳台、招牌旗幌与屋檐灯笼布置）
  const edgeOrder = edgeLens
    .map((len, idx) => ({ idx, len, roadD: edgeRoadDists[idx] }))
    .filter((e) => e.len >= 5.0)
    .sort((a, b) => a.roadD - b.roadD || b.len - a.len);
  const primarySet = new Set();
  if (edgeOrder.length > 0) primarySet.add(edgeOrder[0].idx);
  if (edgeOrder.length > 1 && edgeOrder[1].len >= 7.5) primarySet.add(edgeOrder[1].idx);
  if (outerRing.length >= 8 && edgeOrder.length > 2 && edgeOrder[2].len >= 9.0) primarySet.add(edgeOrder[2].idx);

  // 底层内铺面传统木格栅玻璃橱窗与朱红/深木铺门（主立面全精雕，背街适度疏朗优化面数）
  for (let i = 0; i < innerRing.length; i++) {
    const a = innerRing[i];
    const b = innerRing[(i + 1) % innerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const isPrimary = primarySet.has(i);

    // 青砖踢脚石压线
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    colStoneLight.pushBox(midX + nx * 0.05, arcadeFloorY + shopDadoH, midZ + nz * 0.05, len - 0.12, 0.10, 0.12, yaw);

    const bayStep = isPrimary ? 3.8 : 5.2;
    const bayCount = Math.max(1, Math.floor((len - 0.5) / bayStep));
    const baySpan = (len - 0.5) / bayCount;
    for (let k = 0; k < bayCount; k++) {
      const uMid = 0.25 + (k + 0.5) * baySpan;
      const bx = a[0] + ux * uMid;
      const bz = a[1] + uz * uMid;
      const winW = Math.min(2.45, baySpan - 0.62);
      if (winW < 0.85) continue;

      const pane = isPrimary || (seed + k) % 3 === 0 ? colOiled : colGlass;
      const isDoor = k % 2 === 1 || bayCount === 1;
      const y0 = isDoor ? arcadeFloorY + 0.04 : arcadeFloorY + shopDadoH + 0.06;
      const y1 = arcadeFloorY + 3.05;
      const h = y1 - y0;
      const yc = (y0 + y1) * 0.5;

      // 实心深木门窗框 + 实心蓝灰玻璃橱窗 + 古建木格栅（严格阶梯错位防 Z-fighting）
      colTimberDark.pushBox(bx + nx * 0.07, yc, bz + nz * 0.07, winW + 0.18, h + 0.14, 0.14, yaw);
      if (isDoor) {
        const lowerH = h * 0.36;
        colTimberRed.pushBox(bx + nx * 0.12, y0 + lowerH * 0.5, bz + nz * 0.12, winW - 0.08, lowerH, 0.08, yaw);
        pane.pushBox(bx + nx * 0.12, y0 + lowerH + (h - lowerH) * 0.5, bz + nz * 0.12, winW - 0.10, h - lowerH - 0.08, 0.07, yaw);
        if (isPrimary) {
          colTimberDark.pushBox(bx + nx * 0.16, yc, bz + nz * 0.16, 0.08, h - 0.06, 0.06, yaw);
          colTimberDark.pushBox(bx + nx * 0.16, y0 + lowerH, bz + nz * 0.16, winW - 0.06, 0.09, 0.07, yaw);
          for (const s of [-0.14, 0.14]) {
            colGold.pushBox(bx + ux * s + nx * 0.18, y0 + lowerH + 0.14, bz + uz * s + nz * 0.18, 0.09, 0.09, 0.06, yaw);
          }
        }
      } else {
        pane.pushBox(bx + nx * 0.12, yc, bz + nz * 0.12, winW - 0.08, h - 0.10, 0.07, yaw);
        if (isPrimary) {
          colTimberDark.pushBox(bx + nx * 0.16, y1 - 0.44, bz + nz * 0.16, winW - 0.06, 0.07, 0.06, yaw);
          colTimberDark.pushBox(bx + nx * 0.16, yc, bz + nz * 0.16, 0.065, h - 0.08, 0.06, yaw);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3) 底层外圈实心木柱骑楼柱廊 + 石柱础 + 额枋楣梁与传统雀替挂落 + 实心木吊顶
  // --------------------------------------------------------------------------
  const placedCorners = new Set();
  for (let i = 0; i < outerRing.length; i++) {
    const insetAmt = edgeInsets[i] || 0;
    if (insetAmt <= 0.35) continue;

    const a = outerRing[i];
    const b = outerRing[(i + 1) % outerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const isPrimary = primarySet.has(i);

    const colIn = 0.24;
    const spans = Math.max(1, Math.round(len / 4.2));
    const spanLen = len / spans;

    for (let k = 0; k <= spans; k++) {
      if (k === 0 && placedCorners.has(i)) continue;
      if (k === spans && placedCorners.has((i + 1) % outerRing.length)) continue;
      if (k === 0) placedCorners.add(i);
      if (k === spans) placedCorners.add((i + 1) % outerRing.length);

      const uDist = k * spanLen;
      const px = a[0] + ux * uDist - nx * colIn;
      const pz = a[1] + uz * uDist - nz * colIn;

      // 实心雕石柱础（0.54×0.44×0.54m）+ 实心深褐/朱红方木柱（0.36×3.12×0.36m）+ 柱头斗盘
      colStoneLight.pushBox(px, arcadeFloorY + 0.22, pz, 0.54, 0.44, 0.54, yaw);
      colPillar.pushBox(px, arcadeFloorY + 0.44 + 1.56, pz, 0.36, 3.12, 0.36, yaw);
      colTimberDark.pushBox(px, ceilingBotY - 0.14, pz, 0.48, 0.28, 0.48, yaw);
    }

    // 连续实心木额枋大梁（保留 >= 3.25m 宽敞净高穿行）
    const beamCx = (a[0] + b[0]) * 0.5 - nx * colIn;
    const beamCz = (a[1] + b[1]) * 0.5 - nz * colIn;
    colBeam.pushBox(beamCx, ceilingBotY - 0.16, beamCz, len, 0.32, 0.38, yaw);

    // 主立面每跨两端传统木雕雀替 + 檐下挂朱红灯笼阵
    for (let k = 0; k < spans; k++) {
      if (isPrimary && spanLen >= 2.2) {
        for (const endOff of [0.36, spanLen - 0.36]) {
          const uDist = k * spanLen + endOff;
          const qx = a[0] + ux * uDist - nx * colIn;
          const qz = a[1] + uz * uDist - nz * colIn;
          colTimberRed.pushBox(qx, ceilingBotY - 0.46, qz, 0.34, 0.22, 0.24, yaw);
        }
      }
      if (isPrimary && lanternCollector && spanLen >= 2.4 && ((k + seed) % 2 === 0 || spans <= 3)) {
        const uMid = (k + 0.5) * spanLen;
        const lx = a[0] + ux * uMid + nx * 0.08;
        const lz = a[1] + uz * uMid + nz * 0.08;
        lanternCollector.push({ x: lx, y: ceilingBotY - 0.36, z: lz, rotY: yaw });
      }
    }
  }

  // 骑楼廊顶实心封闭深木吊顶板（[ceilingBotY, upperBaseY]，第一人称抬头看骑楼顶 0 透空！）
  colTimberDark.pushExtrudedPolygon(outerRing, ceilingBotY, upperBaseY);

  // --------------------------------------------------------------------------
  // 4) 2~3 层实心桂北/岭南古镇主体立面（暖青灰砖/米白粉墙 + 腰线 + 木格窗 + 红棕原木美人靠阳台 + 黛蓝/原木 3D 匾额）
  // --------------------------------------------------------------------------
  colUpperWall.pushExtrudedPolygon(outerRing, upperBaseY, eaveY);

  for (let i = 0; i < outerRing.length; i++) {
    const a = outerRing[i];
    const b = outerRing[(i + 1) % outerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const isPrimary = primarySet.has(i);

    // 二层勒脚腰线 + 楼层分带 + 檐口深木封檐托梁
    colWallTrim.pushBox(midX + nx * 0.08, upperBaseY + 0.14, midZ + nz * 0.08, len + 0.16, 0.28, 0.16, yaw);
    if (upperFloors >= 2) {
      colWallTrim.pushBox(midX + nx * 0.09, upperBaseY + floorH, midZ + nz * 0.09, len + 0.18, 0.22, 0.18, yaw);
    }
    colTimberDark.pushBox(midX + nx * 0.14, eaveY - 0.14, midZ + nz * 0.14, len + 0.26, 0.26, 0.28, yaw);

    // 沿街端角壁柱（青砖/浅石收边层次）
    for (const uEnd of [0.22, len - 0.22]) {
      colWallTrim.pushBox(a[0] + ux * uEnd + nx * 0.06, upperBaseY + upperH * 0.5, a[1] + uz * uEnd + nz * 0.06, 0.36, upperH - 0.16, 0.14, yaw);
    }

    // 上层凹龛深木格栅窗与临街挑出木栏美人靠阳台（主立面精雕，背街适度疏朗优化面数）
    const winStep = isPrimary ? 3.8 : 5.0;
    const bayCount = Math.max(1, Math.floor((len - 0.9) / winStep));
    const baySpan = (len - 0.9) / bayCount;

    for (let fl = 0; fl < upperFloors; fl++) {
      const flY = upperBaseY + fl * floorH;
      for (let k = 0; k < bayCount; k++) {
        const uMid = 0.45 + (k + 0.5) * baySpan;
        const wx = a[0] + ux * uMid;
        const wz = a[1] + uz * uMid;
        const winW = Math.min(1.72, baySpan - 0.92);
        if (winW < 0.72) continue;

        const winY0 = flY + 0.78;
        const winY1 = flY + floorH - 0.58;
        const winH = winY1 - winY0;
        if (winH < 0.9) continue;
        const winYc = (winY0 + winY1) * 0.5;

        // 石窗台 + 深木窗框 + 实心蓝灰窗玻璃（零 Z-fighting）
        colStoneLight.pushBox(wx + nx * 0.11, winY0 - 0.07, wz + nz * 0.11, winW + 0.26, 0.12, 0.20, yaw);
        colTimberDark.pushBox(wx + nx * 0.06, winYc, wz + nz * 0.06, winW + 0.14, winH + 0.10, 0.12, yaw);
        const pane = isPrimary && (k + seed) % 4 === 0 ? colOiled : colGlass;
        pane.pushBox(wx + nx * 0.11, winYc, wz + nz * 0.11, winW - 0.08, winH - 0.10, 0.06, yaw);
        if (isPrimary) {
          colTimberDark.pushBox(wx + nx * 0.13, winY1 + 0.09, wz + nz * 0.13, winW + 0.34, 0.16, 0.22, yaw);
          colTimberDark.pushBox(wx + nx * 0.14, winYc, wz + nz * 0.14, 0.06, winH - 0.08, 0.06, yaw);
          colTimberDark.pushBox(wx + nx * 0.14, winY0 + winH * 0.64, wz + nz * 0.14, winW - 0.08, 0.06, 0.06, yaw);
        }

        // 临街主立面挑出木栏美人靠阳台（严守道路与地标净空，不伸入路面或盘古广场）
        const balMidX = wx + nx * 0.85;
        const balMidZ = wz + nz * 0.85;
        const hasBalcony =
          isPrimary &&
          !isMiniPavilion &&
          bayCount >= 2 &&
          fl === 0 &&
          ((k + seed) % 2 === 0) &&
          !isInYaobuProtectedRoad(balMidX, balMidZ, 0.2) &&
          !isInLandmarkZone(balMidX, balMidZ, 0.2);

        if (hasBalcony) {
          const balW = Math.min(2.65, baySpan - 0.48);
          const balD = 0.80;
          const balFloorY = flY + 0.12;
          // 实心木挑台底板 + 双木牛腿托撑
          colTimberDark.pushBox(wx + nx * (balD * 0.5), balFloorY, wz + nz * (balD * 0.5), balW, 0.16, balD, yaw);
          for (const side of [-1, 1]) {
            const su = side * (balW * 0.38);
            colTimberDark.pushBox(
              wx + ux * su + nx * (balD * 0.32),
              balFloorY - 0.22,
              wz + uz * su + nz * (balD * 0.32),
              0.16,
              0.28,
              balD * 0.58,
              yaw
            );
          }
          // 朱红/深木美人靠栏杆（顶扶手 + 底部寻杖 + 疏朗竖木栏）
          const railTopY = balFloorY + 0.92;
          const frontOff = balD - 0.06;
          colTimberRed.pushBox(wx + nx * (frontOff + 0.04), railTopY, wz + nz * (frontOff + 0.04), balW + 0.08, 0.08, 0.10, yaw);
          colTimberDark.pushBox(wx + nx * frontOff, balFloorY + 0.16, wz + nz * frontOff, balW, 0.06, 0.07, yaw);
          for (const side of [-1, 1]) {
            const su = side * (balW * 0.5 - 0.04);
            colTimberRed.pushBox(wx + ux * su + nx * (balD * 0.5), railTopY, wz + uz * su + nz * (balD * 0.5), 0.08, 0.08, balD, yaw);
            colTimberDark.pushBox(wx + ux * su + nx * frontOff, (balFloorY + railTopY) * 0.5, wz + uz * su + nz * frontOff, 0.09, 0.88, 0.09, yaw);
          }
          const picketCount = Math.max(2, Math.round(balW / 0.58));
          for (let p = 1; p < picketCount; p++) {
            const pu = -balW * 0.5 + (p / picketCount) * balW;
            colTimberDark.pushBox(
              wx + ux * pu + nx * frontOff,
              (balFloorY + 0.16 + railTopY) * 0.5,
              wz + uz * pu + nz * frontOff,
              0.052,
              0.74,
              0.052,
              yaw
            );
          }
        }
      }
    }

    // 5) 沿街精致 3D 古风商铺横匾与悬挑竖式旗幌框（纯 3D 几何，零照片贴图）
    if (isPrimary && len >= 6.0) {
      const signSlots = Math.min(3, Math.max(1, Math.floor(len / 9.5)));
      const slotSpan = len / signSlots;
      for (let s = 0; s < signSlots; s++) {
        const uMid = (s + 0.5) * slotSpan;
        const sx = a[0] + ux * uMid;
        const sz = a[1] + uz * uMid;
        const plaqueW = Math.min(3.6, slotSpan * 0.48);
        const plaqueH = 0.72;
        const plaqueY = upperBaseY + 0.06;
        const plaqueType = (seed + s) % 3;
        const colBoard = plaqueType === 0 ? colPlaqueBlue : plaqueType === 1 ? colTimberRed : colTimberDark;

        // 立体黛蓝/红棕原木匾芯 + 凸起金边装饰框 + 3D 居中雕纹条
        colBoard.pushBox(sx + nx * 0.15, plaqueY, sz + nz * 0.15, plaqueW, plaqueH, 0.18, yaw);
        colGold.pushBox(sx + nx * 0.22, plaqueY + plaqueH * 0.44, sz + nz * 0.22, plaqueW + 0.10, 0.08, 0.10, yaw);
        colGold.pushBox(sx + nx * 0.22, plaqueY - plaqueH * 0.44, sz + nz * 0.22, plaqueW + 0.10, 0.08, 0.10, yaw);
        buckets.signbook.shop(sx,plaqueY,sz,yaw,plaqueW,seed+5*i+7*s);
      }

      // 悬挑古风商铺竖式旗幌框（挂于二层端壁柱旁，避开道路净空）
      if (len >= 10.5 && edgeRoadDists[i] >= 1.2) {
        const flagU = len * 0.24;
        const fx = a[0] + ux * flagU;
        const fz = a[1] + uz * flagU;
        const flagY = upperBaseY + 1.55;
        // 横向挑杆与斜撑
        colMetal.pushBox(fx + nx * 0.42, flagY + 0.82, fz + nz * 0.42, 0.07, 0.07, 0.84, yaw);
        colMetal.pushStrut(
          [fx + nx * 0.08, flagY + 1.30, fz + nz * 0.08],
          [fx + nx * 0.68, flagY + 0.82, fz + nz * 0.68],
          0.045,
          0.045
        );
        // 3D 立体木框旗幌板（厚 0.10m 双面实心）
        const colFlag = seed % 3 === 0 ? colPlaqueBlue : seed % 3 === 1 ? colTimberRed : colGold;
        colTimberDark.pushBox(fx + nx * 0.56, flagY, fz + nz * 0.56, 0.10, 1.52, 0.54, yaw);
        colFlag.pushBox(fx + nx * 0.56, flagY, fz + nz * 0.56, 0.13, 1.32, 0.40, yaw);
        colGold.pushBox(fx + nx * 0.56, flagY - 0.78, fz + nz * 0.56, 0.12, 0.10, 0.56, yaw);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6) 100% 实心双面深炭青瓦双坡/歇山屋顶（pushSolidGableRoof）+ 典雅三叠级马头墙（pushSolidMatouqiang）
  // --------------------------------------------------------------------------
  // 全轮廓实心青瓦底托板（确保复杂合院阴角零露缝、零透底）
  colTile.pushExtrudedPolygon(outerRing, eaveY, eaveY + 0.14);

  const rawWings = decomposePolygonIntoRoofWings(outerRing, 1.85, 7);
  const allBays = [];
  for (let wIdx = 0; wIdx < rawWings.length; wIdx++) {
    const bays = splitWideWingIntoBays(rawWings[wIdx], 15.2);
    for (let bIdx = 0; bIdx < bays.length; bIdx++) {
      allBays.push(bays[bIdx]);
    }
  }

  const colMatouBody = isGreyBrickFacade ? colBrick : colPlaster;
  for (let bIdx = 0; bIdx < allBays.length; bIdx++) {
    const bay = allBays[bIdx];
    const ridgeH = Math.min(3.15, Math.max(1.45, bay.d * 0.24));
    // 约 25% 独立阁楼采用歇山四坡顶，其余 75% 采用桂北经典硬山双坡顶 + 两侧三叠级封火马头墙！
    const useHipped = allBays.length === 1 && bay.w < 20.0 && seed % 4 === 1;

    pushSolidGableRoof(
      colTile,
      bay.cx,
      bay.cz,
      bay.w,
      bay.d,
      eaveY + 0.06,
      ridgeH,
      bay.yaw,
      {
        overhangX: useHipped ? 0.60 : 0.26,
        overhangZ: 0.58,
        thickness: 0.22,
        hipped: useHipped,
        gableCollector: colUpperWall,
        ridgeCollector: colRidge,
        ridgeHeight: 0.256,
        ridgeWidth: 0.334,
      }
    );

    // 长条楼按铺面分间。分水脊贴住两坡，远望仍能看出白墙和相邻院落的界线。
    if (!useHipped && bay.w > 17 && bay.w >= bay.d) {
      const splits = Math.min(5,Math.round(bay.w / 12));
      const c = Math.cos(bay.yaw), s = Math.sin(bay.yaw);
      const d = bay.d*.5+.58;
      for (let cut = 1; cut < splits; ++cut) {
        const u = (cut / splits - .5) * bay.w;
        const x = bay.cx+c*u, z = bay.cz-s*u;
        for (const sign of [-1,1]) {
          colRidge.pushStrut([x,eaveY+ridgeH+.33,z],
            [x+s*d*sign,eaveY+.33,z+c*d*sign],.30,.218);
        }
      }
    }

    // 标志性三叠级封火马头墙（青砖/米白粉墙配深炭青瓦压顶，贴合 05/07 真实古镇质感）
    if (!useHipped && bay.d >= 4.2) {
      const cosY = Math.cos(bay.yaw);
      const sinY = Math.sin(bay.yaw);
      const halfSpanW = bay.w * 0.5 - 0.12;
      const halfSpanD = bay.d * 0.5 + 0.42;
      const wallBaseY = eaveY - 0.22;
      const wallEdgeTopY = eaveY + 0.86;
      const wallPeakY = eaveY + ridgeH + 0.78;
      const tiers = bay.d >= 9.0 ? 3 : 2;

      for (const endSign of [-1, 1]) {
        const endCx = bay.cx + endSign * halfSpanW * cosY;
        const endCz = bay.cz - endSign * halfSpanW * sinY;
        const p0 = [endCx - halfSpanD * sinY, endCz - halfSpanD * cosY];
        const p1 = [endCx + halfSpanD * sinY, endCz + halfSpanD * cosY];
        pushSolidMatouqiang(
          colMatouBody,
          p0,
          p1,
          wallBaseY,
          wallPeakY,
          0.38,
          tiers,
          {
            edgeTopY: wallEdgeTopY,
            tileCollector: colTileCap,
            capOverhang: 0.15,
            capHeight: 0.18,
          }
        );
      }
    }
  }

  return { idx: seed, outerRing, elev, arcadeFloorY, eaveY };
}

/**
 * 在大跨度古镇合院内院与街巷退界铺设非重叠青石板街巷铺装带（消除区块间空旷裸地感）。
 * - 标高严格落于 groundY + 0.055m（-2.145m），低于骑楼台基 (-2.12m) 2.5cm 且低于 Stage-1 步道 (-2.044m) 10cm，0 Z-fighting；
 * - 网格每格四角严格校验避让 15 条保护道路（>= halfWidth + 0.42m）与三大地标广场，且严守 road#705 东侧不入江滨公园带。
 */
function buildCourtyardBluestonePaving(buckets, builtQilous, allFactoryRings, mapCtx) {
  const colSlate = buckets.get('ybGreyBrick');
  const colBorder = buckets.get('ybStoneWarm');
  const qilouRings = builtQilous.map((b) => b.outerRing);
  const allRings = [...qilouRings, ...allFactoryRings];
  const exclusionPoly = YAOBU_EXCLUSION_POLY;
  const westWalk = YAOBU_PROTECTED_ROADS.find((r) => r.id === 'yaobu-west-upper-walk');

  // 按 Z 插值镇西上步道 X，确保青石板严格留在镇西上步道东侧古镇区内
  const sampleWestWalkX = (z) => {
    if (!westWalk) return 960;
    const pts = westWalk.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if ((z >= a[1] && z <= b[1]) || (z >= b[1] && z <= a[1])) {
        const dz = b[1] - a[1];
        const t = Math.abs(dz) > 1e-5 ? (z - a[1]) / dz : 0;
        return a[0] + (b[0] - a[0]) * t;
      }
    }
    return z < -500 ? 1058 : 945;
  };

  // 预计算每栋骑楼建筑包围盒用于快速邻近判定
  const qilouBBoxes = qilouRings.map((ring) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return { minX, maxX, minZ, maxZ, ring };
  });

  const cellSize = 4.6;
  const half = cellSize * 0.5;
  const slabSize = cellSize - 0.08;
  let slabCount = 0;

  for (let cx = 958.0; cx <= 1296.0; cx += cellSize) {
    for (let cz = -608.0; cz <= -186.0; cz += cellSize) {
      // 严守镇西上步道东侧与窑埠多边形内
      if (cx < sampleWestWalkX(cz) + 2.8) continue;
      if (!pointInPolygon2D(cx, cz, exclusionPoly)) continue;

      // 跳过完全落在建筑内部的地砖（无需浪费面数）
      let insideAnyBld = false;
      for (let i = 0; i < allRings.length; i++) {
        if (pointInPolygon2D(cx, cz, allRings[i])) {
          insideAnyBld = true;
          break;
        }
      }
      if (insideAnyBld) continue;

      // 仅在古镇合院内院与沿街退界铺设（距至少 1 栋骑楼建筑外墙 <= 15.5m）
      let minBldDist = Infinity;
      for (let i = 0; i < qilouBBoxes.length; i++) {
        const bb = qilouBBoxes[i];
        if (cx < bb.minX - 16 || cx > bb.maxX + 16 || cz < bb.minZ - 16 || cz > bb.maxZ + 16) continue;
        const closed = [...bb.ring, bb.ring[0]];
        const d = distToPolyline2D(cx, cz, closed);
        if (d < minBldDist) minBldDist = d;
      }
      if (minBldDist > 15.5) continue;

      // 严格检验格心及四角均不侵入 15 条保护道路与三大地标广场
      const checkPts = [
        [cx, cz],
        [cx - half, cz - half],
        [cx + half, cz - half],
        [cx + half, cz + half],
        [cx - half, cz + half],
      ];
      let blocked = false;
      for (let p = 0; p < checkPts.length; p++) {
        const [px, pz] = checkPts[p];
        if (isInYaobuProtectedRoad(px, pz, 0.42) || isInLandmarkZone(px, pz, 1.25)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const gy = sampleYaobuGroundY(cx, cz, mapCtx, YAOBU_DEFAULT_DATUMS.groundY);
      const topY = gy + 0.055;
      const botY = gy - 0.30;
      const h = topY - botY;

      // 贴近建筑边缘 3.4m 内用浅暖石收边，内院与街巷中段用沉稳青石板（ybGreyBrick），棋盘微跳色增添古镇韵味
      const ix = Math.round(cx / cellSize);
      const iz = Math.round(cz / cellSize);
      const useWarmBorder = minBldDist <= 3.4 || ((ix + iz) % 7 === 0);
      const target = useWarmBorder ? colBorder : colSlate;
      target.pushBox(cx, (topY + botY) * 0.5, cz, slabSize, h, slabSize, 0);
      slabCount++;
    }
  }
  return slabCount;
}

function createQilouCourtyardsGroup(qilouRecords, factoryRings, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuQilouCourtyards';
  const buckets = createMaterialBuckets();
  const built = [];
  const eaveLanterns = [];
  buckets.signbook = yaobuSignbook();

  for (let i = 0; i < qilouRecords.length; i++) {
    const rec = qilouRecords[i];
    const info = buildSingleQilouCourtyard(buckets, rec.ring, rec, mapCtx, eaveLanterns);
    if (info) built.push(info);
  }

  // 在合院内院与街巷退界增补非重叠青石板街巷铺装带
  const pavingSlabs = buildCourtyardBluestonePaving(buckets, built, factoryRings, mapCtx);

  buckets.signbook.finish(group, materialLib);
  const pale = streetMaterial(materialLib, { color: 0xf8ecdd, day:.092, fill:.13 });
  buckets.flushToGroup(group, materialLib, 'YaobuQilou', {
    ybPlaster: { finish:pale },
    ybTimberRed: { finish:streetMaterial(materialLib, { color:0xb14831, fill:.38 }) },
    yaobuPaperPane: { edges:false, finish:streetMaterial(materialLib, {
      color: 0xc39567, day: .042, fill:1.49, cycle:'late', tint:0xffe4b5,
    }) },
    cbdDiwangGlass: { edges: false },
    fqMetalDark: { edges: false },
    ybTileDark: { edgeAngle: 24 },
    ybTileMid: { edgeAngle: 24 },
    ybRidgeWhite: { edgeAngle: 26 },
    ybPlaqueBlue: { edgeAngle: 28 },
  });

  group.userData.buildingCount = built.length;
  group.userData.pavingSlabs = pavingSlabs;
  return { group, built, eaveLanterns, pavingSlabs };
}

// ============================================================================
// 3. YaobuStreetProps（古街氛围道具与绿化，InstancedMesh 批处理）
// ============================================================================

function buildEaveLanternPrototypes() {
  const body = createCollector();
  const trim = createCollector();
  const gold = createCollector();

  // 挂绳 + 顶盖 + 丰满八棱宫灯主体 + 底托 + 金色流苏穗（以挂点为 y=0 向下垂挂）
  trim.pushCylinder(0, -0.16, 0, 0.018, 0.018, 0.18, 6);
  trim.pushCylinder(0, -0.22, 0, 0.14, 0.10, 0.06, 8);
  body.pushCylinder(0, -0.34, 0, 0.21, 0.15, 0.12, 8);
  body.pushCylinder(0, -0.52, 0, 0.21, 0.21, 0.18, 8);
  body.pushCylinder(0, -0.64, 0, 0.15, 0.21, 0.12, 8);
  trim.pushCylinder(0, -0.70, 0, 0.11, 0.14, 0.06, 8);
  gold.pushCylinder(0, -0.84, 0, 0.045, 0.025, 0.15, 6);

  return {
    body: body.toGeometry(),
    trim: trim.toGeometry(),
    gold: gold.toGeometry(),
  };
}

function buildAncientLampPrototypes() {
  const stone = createCollector();
  const pole = createCollector();
  const tile = createCollector();
  const lantern = createCollector();
  const gold = createCollector();

  // 深埋八角青石柱墩（-0.25m ~ +0.52m）
  stone.pushCylinder(0, -0.25, 0, 0.28, 0.24, 0.77, 8);
  // 复古雕花深木/铸铁灯柱（总高 4.25m）
  pole.pushCylinder(0, 0.50, 0, 0.11, 0.075, 3.35, 8);
  gold.pushCylinder(0, 1.28, 0, 0.115, 0.115, 0.09, 8);
  gold.pushCylinder(0, 3.82, 0, 0.10, 0.10, 0.09, 8);
  // 顶冠宝珠
  tile.pushCylinder(0, 3.88, 0, 0.26, 0.05, 0.22, 6);
  gold.pushCylinder(0, 4.10, 0, 0.05, 0.015, 0.16, 6);

  // 悬挑雕花挂臂 + 古风六角青瓦挑檐红灯笼
  pole.pushBox(0.36, 3.58, 0, 0.76, 0.08, 0.08, 0);
  pole.pushStrut([0.04, 3.16, 0], [0.52, 3.58, 0], 0.045, 0.045);
  tile.pushCylinder(0.68, 3.44, 0, 0.28, 0.06, 0.18, 6);
  lantern.pushCylinder(0.68, 3.06, 0, 0.17, 0.19, 0.38, 6);
  gold.pushCylinder(0.68, 2.98, 0, 0.12, 0.16, 0.08, 6);

  return {
    stone: stone.toGeometry(),
    pole: pole.toGeometry(),
    tile: tile.toGeometry(),
    lantern: lantern.toGeometry(),
    gold: gold.toGeometry(),
  };
}

function buildBluestonePlanterPrototypes() {
  const brick = createCollector();
  const cap = createCollector();

  // 深埋青石/青砖花坛基座（-0.25m ~ +0.62m）+ 浅石压顶
  brick.pushBox(0, 0.18, 0, 1.72, 0.86, 0.96, 0);
  cap.pushBox(0, 0.66, 0, 1.88, 0.12, 1.12, 0);
  return {
    brick: brick.toGeometry(),
    cap: cap.toGeometry(),
  };
}

function buildTimberBenchPrototypes() {
  const stone = createCollector();
  const wood = createCollector();
  const red = createCollector();

  // 双侧青石腿墩（深埋 -0.22m）
  for (const side of [-1, 1]) {
    stone.pushBox(side * 0.76, 0.12, 0, 0.18, 0.68, 0.54, 0);
    red.pushBox(side * 0.84, 0.56, -0.02, 0.06, 0.26, 0.46, 0);
    wood.pushStrut([side * 0.74, 0.46, -0.18], [side * 0.74, 0.90, -0.28], 0.055, 0.055);
  }
  // 实木座板 + 微倾靠背条
  for (const zOff of [-0.14, 0.02, 0.18]) {
    wood.pushBox(0, 0.49, zOff, 1.84, 0.065, 0.13, 0);
  }
  for (const [yOff, zOff] of [[0.68, -0.24], [0.84, -0.27]]) {
    wood.pushBox(0, yOff, zOff, 1.84, 0.11, 0.055, 0);
  }

  return {
    stone: stone.toGeometry(),
    wood: wood.toGeometry(),
    red: red.toGeometry(),
  };
}

/**
 * 实景考证双色调古镇切面大榕树 / 桂花树原型（对照 05/07 航拍深浅翠绿交叠浓荫，
 * 严格保证最低树冠底部 >= 2.60m > 2.4m，绝不遮挡第一人称古街视线）。
 */
function isPointClearOfRings(px, pz, rings, minClear) {
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (!ring || ring.length < 3) continue;
    const closed = [...ring, ring[0]];
    if (distToPolyline2D(px, pz, closed) < minClear) return false;
    if (pointInPolygon2D(px, pz, ring)) return false;
  }
  return true;
}

function createStreetPropsGroup(mapCtx, materialLib, allBuildingRings, eaveLanterns) {
  const group = new THREE.Group();
  group.name = 'YaobuStreetProps';

  const lampMats = [];
  const planterMats = [];
  const benchMats = [];
  const treeMats = [];
  const occupied = [];

  const isSafeSpot = (x, z, roadExtra = 0.65, bldClear = 1.65, propClear = 3.2, landmarkExtra = 2.2) => {
    // 严格限定在窑埠古镇街区内（不侵入滨江公园带西侧与蟠龙路东侧）
    if (x < 940 || x > 1300 || z < -708 || z > -186) return false;
    if (isInYaobuProtectedRoad(x, z, roadExtra)) return false;
    if (isInLandmarkZone(x, z, landmarkExtra)) return false;
    if (!isPointClearOfRings(x, z, allBuildingRings, bldClear)) return false;
    for (let i = 0; i < occupied.length; i++) {
      if (Math.hypot(x - occupied[i][0], z - occupied[i][1]) < propClear) return false;
    }
    return true;
  };

  // 1) 沿镇内核心步行巷道（road#1466..1477、road#1033 及镇西上步道东侧）安全退界布置灯笼路灯、花坛、长椅与庭院树
  const laneCorridors = [
    { id: 'yaobu-lane-1466', sideOff: 3.15, step: 11.5, sides: [-1, 1] },
    { id: 'yaobu-lane-1467', sideOff: 2.95, step: 11.5, sides: [-1, 1] },
    { id: 'yaobu-lane-1468', sideOff: 2.95, step: 11.0, sides: [-1, 1] },
    { id: 'yaobu-lane-1469', sideOff: 2.95, step: 11.5, sides: [-1, 1] },
    { id: 'yaobu-lane-1470', sideOff: 2.95, step: 11.5, sides: [-1, 1] },
    { id: 'yaobu-lane-1474', sideOff: 2.95, step: 12.0, sides: [-1, 1] },
    { id: 'yaobu-lane-1477', sideOff: 2.95, step: 12.0, sides: [-1, 1] },
    { id: 'yaobu-south-boundary-walk', sideOff: 3.15, step: 14.0, sides: [-1, 1] },
    { id: 'yaobu-west-upper-walk', sideOff: 3.25, step: 15.0, sides: [-1, 1] },
  ];

  let seq = 0;
  for (let cIdx = 0; cIdx < laneCorridors.length; cIdx++) {
    const corr = laneCorridors[cIdx];
    const road = YAOBU_PROTECTED_ROADS.find((r) => r.id === corr.id);
    if (!road) continue;
    const pts = road.points;
    let carry = 5.5;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.5) continue;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const rx = -uz;
      const rz = ux;
      const roadYaw = Math.atan2(-uz, ux);

      let dist = carry;
      while (dist < segLen - 2.5) {
        const bx = a[0] + ux * dist;
        const bz = a[1] + uz * dist;

        for (const side of corr.sides) {
          const px = bx + rx * (side * corr.sideOff);
          const pz = bz + rz * (side * corr.sideOff);
          // 跳过镇西上步道西侧（归属滨江公园带）
          if (corr.id === 'yaobu-west-upper-walk' && px < bx - 0.5) continue;

          const slot = (seq + (side > 0 ? 1 : 0)) % 4;
          const bldClear = slot === 3 ? 3.2 : 1.55;
          const propClear = slot === 3 ? 5.2 : 3.2;

          if (isSafeSpot(px, pz, 0.62, bldClear, propClear, 2.5)) {
            const gy = sampleYaobuGroundY(px, pz, mapCtx, YAOBU_DEFAULT_DATUMS.groundY);
            const faceRoadYaw = side > 0 ? roadYaw : roadYaw + Math.PI;
            occupied.push([px, pz]);

            if (slot === 0) {
              lampMats.push({ x: px, y: gy, z: pz, rotY: faceRoadYaw + Math.PI * 0.5 });
            } else if (slot === 1) {
              planterMats.push({ x: px, y: gy, z: pz, rotY: roadYaw });
            } else if (slot === 2) {
              benchMats.push({ x: px, y: gy, z: pz, rotY: faceRoadYaw });
            } else {
              const s = 0.88 + ((seq * 17) % 5) * 0.06;
              treeMats.push({ x: px, y: gy, z: pz, rotY: (seq * 1.17) % (Math.PI * 2), sx: s, sy: s, sz: s });
            }
          }
        }
        seq++;
        dist += corr.step;
      }
      carry = Math.max(2.5, dist - segLen);
    }
  }

  // 2) 加密补充古镇内院口袋绿荫与街角/周界深绿榕树与桂花树（对照 05/07 航拍消除区块间裸地感，严格 0 碰撞）
  for (let gx = 960; gx <= 1292; gx += 10.5) {
    for (let gz = -700; gz <= -195; gz += 10.5) {
      const h1 = Math.abs(Math.round(gx * 13 + gz * 7)) % 7;
      const h2 = Math.abs(Math.round(gx * 11 + gz * 19)) % 7;
      const jx = gx + (h1 - 3) * 0.85;
      const jz = gz + (h2 - 3) * 0.85;
      if (!pointInPolygon2D(jx, jz, YAOBU_EXCLUSION_POLY)) continue;
      if (isSafeSpot(jx, jz, 1.35, 3.0, 7.2, 3.5)) {
        // 仅在古镇建筑邻近庭院/街角空地补植（距至少 1 栋建筑外轮廓 <= 24m，不跑进西侧江滨公园）
        let nearBuilding = false;
        for (let i = 0; i < allBuildingRings.length; i++) {
          const r = allBuildingRings[i];
          const [cx, cz] = ringCentroid(r);
          if (Math.hypot(jx - cx, jz - cz) <= 42) {
            nearBuilding = true;
            break;
          }
        }
        if (!nearBuilding) continue;

        const gy = sampleYaobuGroundY(jx, jz, mapCtx, YAOBU_DEFAULT_DATUMS.groundY);
        const s = 0.90 + ((Math.abs(Math.round(gx + gz)) * 7) % 6) * 0.07;
        occupied.push([jx, jz]);
        treeMats.push({
          x: jx,
          y: gy,
          z: jz,
          rotY: ((gx * 0.7 + gz * 1.3) % (Math.PI * 2)),
          sx: s,
          sy: s,
          sz: s,
        });
      }
    }
  }

  // 3) 实例化屋檐朱红灯笼阵（过滤掉过密重叠项）
  const filteredLanterns = [];
  for (let i = 0; i < eaveLanterns.length; i++) {
    const lt = eaveLanterns[i];
    if (!Number.isFinite(lt.x) || !Number.isFinite(lt.y) || !Number.isFinite(lt.z)) continue;
    let tooClose = false;
    for (let j = 0; j < filteredLanterns.length; j++) {
      const prev = filteredLanterns[j];
      if (Math.hypot(lt.x - prev.x, lt.z - prev.z) < 2.2 && Math.abs(lt.y - prev.y) < 1.5) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) filteredLanterns.push(lt);
  }

  if (filteredLanterns.length > 0) {
    const lProto = buildEaveLanternPrototypes();
    createInstancedProps(lProto.body, paperLight(materialLib), filteredLanterns, 'YaobuEaveLanternBody', {
      group,
      castShadow: false,
    });
    createInstancedProps(lProto.trim, materialLib.get('ybTimberDark'), filteredLanterns, 'YaobuEaveLanternTrim', {
      group,
      castShadow: false,
    });
    createInstancedProps(lProto.gold, materialLib.get('ybGold'), filteredLanterns, 'YaobuEaveLanternTassel', {
      group,
      castShadow: false,
    });
  }

  // 4) 实例化复古古街灯笼路灯
  if (lampMats.length > 0) {
    const lp = buildAncientLampPrototypes();
    createInstancedProps(lp.stone, materialLib.get('ybStoneWarm'), lampMats, 'YaobuStreetLampStone', { group });
    createInstancedProps(lp.pole, materialLib.get('ybTimberDark'), lampMats, 'YaobuStreetLampPole', { group });
    createInstancedProps(lp.tile, materialLib.get('ybTileDark'), lampMats, 'YaobuStreetLampCap', { group });
    createInstancedProps(lp.lantern, paperLight(materialLib), lampMats, 'YaobuStreetLampLantern', {
      group,
      castShadow: false,
    });
    createInstancedProps(lp.gold, materialLib.get('ybGold'), lampMats, 'YaobuStreetLampGold', {
      group,
      castShadow: false,
    });
  }

  // 5) 实例化庭院青石花坛（使用实景浓绿 ybForestMid）
  if (planterMats.length > 0) {
    const pp = buildBluestonePlanterPrototypes();
    createInstancedProps(pp.brick, materialLib.get('ybGreyBrick'), planterMats, 'YaobuPlanterBrick', { group });
    createInstancedProps(pp.cap, materialLib.get('ybStoneLight'), planterMats, 'YaobuPlanterCap', { group });
    const flowers = [];
    for(const {x,y,z,rotY} of planterMats) {
      for (let i=0;i<3;i++) {
        const dx=(i-1)*.552, dz=(i%2-.5)*.14;
        flowers.push({x:x+Math.cos(rotY)*dx+Math.sin(rotY)*dz, y:y+.717,
          z:z-Math.sin(rotY)*dx+Math.cos(rotY)*dz, scale:.986, h:i===1?1.39:1.056, yaw:i*2.53+rotY});
      }
    }
    mountFlowerSprays(group,materialLib,flowers,'YaobuPlanterGarden',.344);
  }

  // 6) 实例化实木休憩长椅
  addBenchRow(group, benchMats, 0.523, 1.84, '窑埠街边长椅');
  if (benchMats.length > 0) {
    const bp = buildTimberBenchPrototypes();
    createInstancedProps(bp.stone, materialLib.get('ybStoneWarm'), benchMats, 'YaobuBenchStone', { group });
    createInstancedProps(bp.wood, materialLib.get('ybTimberDark'), benchMats, 'YaobuBenchWood', { group });
    createInstancedProps(bp.red, materialLib.get('ybTimberRed'), benchMats, 'YaobuBenchAccent', { group });
  }

  warmLanterns(group, materialLib, 'YaobuLanes', filteredLanterns, lampMats);
  if (treeMats.length > 0) {
    const stone = createCollector();
    stone.pushCylinder(0, -.32, 0, .96, .9, .58, 8);
    createInstancedProps(stone.toGeometry(), materialLib.get('ybStoneWarm'), treeMats, 'YaobuTreePlanter', { group });
    yaobuTrees(group, materialLib, 'YaobuLanes', treeMats);
  }

  group.userData.counts = {
    eaveLanterns: filteredLanterns.length,
    lamps: lampMats.length,
    planters: planterMats.length,
    benches: benchMats.length,
    trees: treeMats.length,
  };
  return group;
}

// ============================================================================
// 主入口导出函数
// ============================================================================

/**
 * 构建阶段 4.3 窑埠古镇青瓦骑楼商业街区根组（YaobuAncientStreetsGroup）。
 * @param {object} datums resolveYaobuDatums(mapCtx) 返回的共享标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @returns {THREE.Group}
 */
export function createYaobuAncientStreets(datums, mapCtx, materialLib, geometryData) {
  const root = new THREE.Group();
  root.name = 'YaobuAncientStreetsGroup';

  // 扫描 geometryData.buildings 中被 yaobu-ancient-town 16 点多边形排斥的全部 35 栋实测建筑
  const factoryRecords = [];
  const qilouRecords = [];
  const buildings = (geometryData && geometryData.buildings) || [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const rawRing = getBuildingRing(b);
    if (!rawRing) continue;
    const [cx, cz] = ringCentroid(rawRing);
    const zone = getLandmarkExclusionZone(cx, cz, rawRing);
    if (!zone || zone.id !== 'yaobu-ancient-town') continue;

    const cleanRing = sanitizeBuildingFootprint(rawRing, i);
    if (!cleanRing) continue;
    const [cleanCx, cleanCz] = ringCentroid(cleanRing);
    const rec = {
      idx: i,
      ring: cleanRing,
      cx: cleanCx,
      cz: cleanCz,
      height: Number(b.height ?? b.h ?? 8),
    };

    if (cz <= -600) {
      factoryRecords.push(rec);
    } else {
      qilouRecords.push(rec);
    }
  }

  // 1) 北文创红顶工业遗存区（Z <= -600，3 栋）
  const { group: factoriesGroup, built: builtFactories } = createCulturalFactoriesGroup(
    factoryRecords,
    mapCtx,
    materialLib
  );
  root.add(factoriesGroup);

  // 2) 核心古镇青瓦骑楼与合院商业街区（Z > -600，32 栋 + 合院/街巷退界青石板铺装带）
  const factoryRings = builtFactories.map((b) => b.outerRing);
  const { group: qilouGroup, built: builtQilous, eaveLanterns, pavingSlabs } = createQilouCourtyardsGroup(
    qilouRecords,
    factoryRings,
    mapCtx,
    materialLib
  );
  root.add(qilouGroup);

  // 3) 古街氛围道具与绿化（InstancedMesh 批处理）
  const allBuildingRings = [
    ...factoryRings,
    ...builtQilous.map((b) => b.outerRing),
  ];
  const propsGroup = createStreetPropsGroup(mapCtx, materialLib, allBuildingRings, eaveLanterns);
  root.add(propsGroup);

  root.userData.stats = {
    factoryCount: builtFactories.length,
    qilouCount: builtQilous.length,
    totalBuildings: builtFactories.length + builtQilous.length,
    pavingSlabs,
    props: propsGroup.userData.counts,
    datumGroundY: datums && Number.isFinite(datums.groundY) ? datums.groundY : YAOBU_DEFAULT_DATUMS.groundY,
  };

  return root;
}
