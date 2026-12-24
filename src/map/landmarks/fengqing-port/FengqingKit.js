import { TrianglePositions } from '../../../engine/TrianglePositions.js';
import * as THREE from 'three';
import { makeFlatTriangles } from '../../../engine/StaticGeometry.js';
import { createCreaseOutline } from '../../../engine/ClayToonMaterials.js';
import { isInFengqingSample } from './FengqingSampleBounds.js';

/**
 * 阶段 4.1「风情港全区精雕」Clean-Slate 共享基准与建筑几何工具库（FengqingKit.js）
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 统一标高、柳江路避让净空、朝外法线保证的三角网格收集器、建筑折痕描边、楼梯/护栏与实例化工具。
 */

/** Stage-1 柳江路 (osmId 835017631, w=10m) 在风情港段的精确中心折线（按 X 从东向西，与 geometry.json 100% 重合） */
export const LIUJIANG_RD_POLY = Object.freeze([
  Object.freeze([-284.3, 433.3]),
  Object.freeze([-312.7, 437.9]),
  Object.freeze([-350.1, 443.3]),
  Object.freeze([-446.3, 454.4]),
  Object.freeze([-520.0, 464.3]),
  Object.freeze([-535.4, 466.1]),
]);

/** 柳江路车行道避让半宽（车道宽 10m，留 ±5.2m 净空绝不重铺沥青防 Z-fighting） */
export const LIUJIANG_RD_CLEAR_HALF_W = 5.2;

/** 默认标高快照（与 mapCtx.sampleHeight 实测一致，仅作文档与缺省兜底） */
export const FENGQING_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.2,
  siteDatum: -2.2,
  waterY: -5.0,
  riverBedY: -10.5,
  roadY: -2.02,
  courtY: -1.76,
  bankY: -2.07,
  quaysideBaseY: -5.8,
  deckY: 7.6,
  cinemaPaving: 6.35,
  midGalleryY: 2.34,
  shopFloor: -1.25,
  marketLevel: 2.65,
  underpassClearY: 2.22,
});

/**
 * 动态读取地形上下文，生成全区 8 大子区 100% 同步的统一标高字典。
 * @param {object} mapCtx createMapContext 返回值
 */
export function resolveFengqingDatums(mapCtx) {
  const sample =
    mapCtx && typeof mapCtx.sampleHeight === 'function'
      ? (x, z) => {
          const v = mapCtx.sampleHeight(x, z);
          return Number.isFinite(v) ? v : -2.2;
        }
      : () => -2.2;

  const groundY = sample(-456, 467);
  const siteDatum = sample(-505, 342);
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : -5.0;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : -10.5;

  const courtY = groundY + 0.44;
  const bankY = groundY + 0.13;
  const deckY = groundY + 9.8;
  const cinemaPaving = siteDatum + 8.55;
  const midGalleryY = courtY + 4.1;
  const shopFloor = siteDatum + 0.95;
  const marketLevel = groundY + 4.85;
  const underpassClearY = groundY + 4.42;
  const roadY = groundY + 0.18;
  const quaysideBaseY = waterY - 0.8;

  return {
    groundY,
    siteDatum,
    waterY,
    riverBedY,
    roadY,
    courtY,
    bankY,
    quaysideBaseY,
    deckY,
    cinemaPaving,
    midGalleryY,
    shopFloor,
    marketLevel,
    underpassClearY,
  };
}

/**
 * 按世界坐标 X 插值（或端段线性外推）查询柳江路中心线 Z 坐标。
 * @param {number} x 世界 X 坐标
 * @returns {number} 柳江路中心线 Z 坐标
 */
export function sampleLiujiangRoadZ(x) {
  const poly = LIUJIANG_RD_POLY;
  const n = poly.length;
  // LIUJIANG_RD_POLY 按 X 从大（东 -284.3）到小（西 -535.4）单调递减
  if (x >= poly[0][0]) {
    const a = poly[0];
    const b = poly[1];
    const t = (x - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * t;
  }
  for (let i = 0; i < n - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    if (x <= a[0] && x >= b[0]) {
      const t = (x - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  const a = poly[n - 2];
  const b = poly[n - 1];
  const t = (x - a[0]) / (b[0] - a[0]);
  return a[1] + (b[1] - a[1]) * t;
}

/**
 * 查询指定 X 处柳江路朝东 (+X) 方向的切线、坡度与偏航角（供门楼/停车楼精准沿路对齐）。
 * @param {number} x 世界 X 坐标
 */
export function sampleLiujiangRoadTangent(x) {
  const poly = LIUJIANG_RD_POLY;
  const n = poly.length;
  let segIdx = n - 2;
  if (x >= poly[0][0]) {
    segIdx = 0;
  } else {
    for (let i = 0; i < n - 1; i++) {
      if (x <= poly[i][0] && x >= poly[i + 1][0]) {
        segIdx = i;
        break;
      }
    }
  }
  // poly[segIdx] 在东侧 (+X)，poly[segIdx + 1] 在西侧 (-X)
  const east = poly[segIdx];
  const west = poly[segIdx + 1];
  const dx = east[0] - west[0];
  const dz = east[1] - west[1];
  const len = Math.hypot(dx, dz) || 1;
  const dirX = dx / len;
  const dirZ = dz / len;
  // 垂直道路朝南 (+Z 朝江面) 的单位法向量
  const southX = -dirZ;
  const southZ = dirX;
  const slopeDZDX = dz / dx;
  const yaw = Math.atan2(-dz, dx);
  return { dirX, dirZ, southX, southZ, slopeDZDX, yaw };
}

/**
 * 计算二维点 (x, z) 到柳江路中心折线的最短欧氏距离（米）。
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function distToLiujiangRoad(x, z) {
  const poly = LIUJIANG_RD_POLY;
  let minSq = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const ax = poly[i][0];
    const az = poly[i][1];
    const bx = poly[i + 1][0];
    const bz = poly[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-9 ? ((x - ax) * dx + (z - az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

/**
 * 判断二维点 (x, z) 是否落在柳江路车行道保护净空内（默认 ±5.2m，严禁在此范围内重铺沥青）。
 */
export function isInLiujiangRoadClearance(x, z, halfWidth = LIUJIANG_RD_CLEAR_HALF_W) {
  return distToLiujiangRoad(x, z) < halfWidth;
}

/**
 * 计算 XZ 平面二维多边形环的有向面积：
 * - 在 Three.js (+X 东, +Z 南, +Y 上) 坐标系中，从 +Y 俯视逆时针 (CCW) 的环有 signedAreaXZ < 0。
 */
export function ringSignedAreaXZ(ring) {
  let area2 = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return area2 * 0.5;
}

/**
 * 清理闭合重复点与近零退化边，并确保二维环从 +Y 俯视为严格逆时针（CCW，signedAreaXZ < 0）。
 * 在此绕序下：
 * - 顶面三角 (p0, p1, p2) 法线自然朝 +Y；
 * - 侧壁四边形 (b0, b1, t1, t0) 法线自然朝外。
 * @param {Array<[number, number]>} ring
 * @returns {Array<[number, number]>}
 */
export function ensureCCW(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const cleaned = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-5) {
      cleaned.push([p[0], p[1]]);
    }
  }
  if (cleaned.length > 1) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-5) {
      cleaned.pop();
    }
  }
  if (cleaned.length < 3) return [];
  if (ringSignedAreaXZ(cleaned) > 0) {
    cleaned.reverse();
  }
  return cleaned;
}

function isFiniteVec3(v) {
  return (
    v &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function makeOrthonormalBasis(tx, ty, tz) {
  let rx = 0;
  let ry = 1;
  let rz = 0;
  if (Math.abs(ty) > 0.92) {
    rx = 1;
    ry = 0;
    rz = 0;
  }
  let ux = ty * rz - tz * ry;
  let uy = tz * rx - tx * rz;
  let uz = tx * ry - ty * rx;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;

  const vx = uy * tz - uz * ty;
  const vy = uz * tx - ux * tz;
  const vz = ux * ty - uy * tx;
  return { u: [ux, uy, uz], v: [vx, vy, vz] };
}

/**
 * 创建高性能非索引建筑三角网格收集器：
 * - 自动过滤 NaN 与退化三角形（面积平方 < 1e-12）；
 * - 所有几何原语均自动保证朝外法线，杜绝背面剔除透空。
 */
export function createCollector() {
  let positions = new TrianglePositions();

  function pushTri(a, b, c, normalHint = null) {
    if (!isFiniteVec3(a) || !isFiniteVec3(b) || !isFiniteVec3(c)) return;
    writeTri(a, b, c, isFiniteVec3(normalHint) ? normalHint : null);
  }

  // 四边形的共享顶点和法线只验证一次，两个三角形仍各自检查退化与绕向。
  function writeTri(a, b, c, normalHint) {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const crossSq = cx * cx + cy * cy + cz * cz;
    if (crossSq < 1e-12) return;

    if (normalHint) {
      const dot = cx * normalHint[0] + cy * normalHint[1] + cz * normalHint[2];
      if (dot < 0) {
        positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
        return;
      }
    }
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }

  function pushQuad(a, b, c, d, normalHint = null) {
    if (!isFiniteVec3(a) || !isFiniteVec3(b) || !isFiniteVec3(c) || !isFiniteVec3(d)) return;
    const normal = isFiniteVec3(normalHint) ? normalHint : null;
    writeTri(a, b, c, normal);
    writeTri(a, c, d, normal);
  }

  /**
   * 压入一个中心在 (cx, cy, cz)、全尺寸为 (sx, sy, sz)、绕 Y 轴旋转 yaw（弧度）的六面实体方箱。
   */
  function pushBox(cx, cy, cz, sx, sy, sz, yaw = 0) {
    if (
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz) ||
      !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) ||
      sx <= 1e-4 || sy <= 1e-4 || sz <= 1e-4
    ) {
      return;
    }
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Three.js rotation.y = yaw: x' = x*cos + z*sin, z' = -x*sin + z*cos
    const pt = (lx, ly, lz) => [
      cx + lx * cosY + lz * sinY,
      cy + ly,
      cz - lx * sinY + lz * cosY,
    ];
    const dir = (lx, ly, lz) => [
      lx * cosY + lz * sinY,
      ly,
      -lx * sinY + lz * cosY,
    ];

    const p000 = pt(-hx, -hy, -hz);
    const p100 = pt(hx, -hy, -hz);
    const p101 = pt(hx, -hy, hz);
    const p001 = pt(-hx, -hy, hz);

    const p010 = pt(-hx, hy, -hz);
    const p110 = pt(hx, hy, -hz);
    const p111 = pt(hx, hy, hz);
    const p011 = pt(-hx, hy, hz);

    // +Y top, -Y bottom
    pushQuad(p010, p011, p111, p110, [0, 1, 0]);
    pushQuad(p000, p100, p101, p001, [0, -1, 0]);
    // +Z front, -Z back
    pushQuad(p001, p101, p111, p011, dir(0, 0, 1));
    pushQuad(p100, p000, p010, p110, dir(0, 0, -1));
    // +X right, -X left
    pushQuad(p101, p100, p110, p111, dir(1, 0, 0));
    pushQuad(p000, p001, p011, p010, dir(-1, 0, 0));
  }

  /**
   * 压入一个按世界坐标包围盒定义的轴对齐实体方箱。
   */
  function pushAABB(minX, minY, minZ, maxX, maxY, maxZ) {
    const x0 = Math.min(minX, maxX);
    const x1 = Math.max(minX, maxX);
    const y0 = Math.min(minY, maxY);
    const y1 = Math.max(minY, maxY);
    const z0 = Math.min(minZ, maxZ);
    const z1 = Math.max(minZ, maxZ);
    pushBox((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5, x1 - x0, y1 - y0, z1 - z0, 0);
  }

  /**
   * 压入一个带完整三轴旋转 (rotX, rotY, rotZ) 的 3D 方箱（适合斜屋顶、玻璃展亭斜撑与折面天蓬）。
   */
  function pushOrientedBox(cx, cy, cz, sx, sy, sz, rotX = 0, rotY = 0, rotZ = 0) {
    if (sx <= 1e-4 || sy <= 1e-4 || sz <= 1e-4) return;
    const euler = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    const v = new THREE.Vector3();
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;

    const pt = (lx, ly, lz) => {
      v.set(lx, ly, lz).applyQuaternion(quat);
      return [cx + v.x, cy + v.y, cz + v.z];
    };
    const dir = (lx, ly, lz) => {
      v.set(lx, ly, lz).applyQuaternion(quat);
      return [v.x, v.y, v.z];
    };

    const p000 = pt(-hx, -hy, -hz);
    const p100 = pt(hx, -hy, -hz);
    const p101 = pt(hx, -hy, hz);
    const p001 = pt(-hx, -hy, hz);
    const p010 = pt(-hx, hy, -hz);
    const p110 = pt(hx, hy, -hz);
    const p111 = pt(hx, hy, hz);
    const p011 = pt(-hx, hy, hz);

    pushQuad(p010, p011, p111, p110, dir(0, 1, 0));
    pushQuad(p000, p100, p101, p001, dir(0, -1, 0));
    pushQuad(p001, p101, p111, p011, dir(0, 0, 1));
    pushQuad(p100, p000, p010, p110, dir(0, 0, -1));
    pushQuad(p101, p100, p110, p111, dir(1, 0, 0));
    pushQuad(p000, p001, p011, p010, dir(-1, 0, 0));
  }

  /**
   * 压入任意二维多边形（支持凹多边形、内孔天窗 `opts.holes`、斜面顶 `opts.topYFn`）的拉伸实体。
   * @param {Array<[number, number]>} ring 二维轮廓 [[x, z], ...]
   * @param {number} y0 底部标高
   * @param {number} y1 顶部标高
   * @param {object} opts { capTop=true, capBottom=true, holes=null, topYFn=null, bottomYFn=null }
   */
  function pushExtrudedPolygon(ring, y0, y1, opts = {}) {
    const outer = ensureCCW(ring);
    if (outer.length < 3) return;
    const capTop = opts.capTop !== false;
    const capBottom = opts.capBottom !== false;
    const topYFn = typeof opts.topYFn === 'function' ? opts.topYFn : null;
    const bottomYFn = typeof opts.bottomYFn === 'function' ? opts.bottomYFn : null;

    const getY0 = (x, z) => (bottomYFn ? bottomYFn(x, z) : y0);
    const getY1 = (x, z) => (topYFn ? topYFn(x, z) : y1);

    // 规范化内孔（与外环同为二维点列表）
    const cleanHoles = [];
    if (Array.isArray(opts.holes)) {
      for (const h of opts.holes) {
        const ch = ensureCCW(h);
        if (ch.length >= 3) cleanHoles.push(ch);
      }
    }

    // 1) 外侧壁（outer 为 +Y 俯视 CCW，边 p_i -> p_j 的外法线为 (-dz, 0, dx)）
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % outer.length];
      const ay0 = getY0(a[0], a[1]);
      const by0 = getY0(b[0], b[1]);
      const ay1 = getY1(a[0], a[1]);
      const by1 = getY1(b[0], b[1]);
      const nx = -(b[1] - a[1]);
      const nz = b[0] - a[0];
      pushQuad(
        [a[0], ay0, a[1]],
        [b[0], by0, b[1]],
        [b[0], by1, b[1]],
        [a[0], ay1, a[1]],
        [nx, 0, nz]
      );
    }

    // 2) 内孔侧壁（法线指向孔心，即与外侧壁相反）
    for (const hole of cleanHoles) {
      for (let i = 0; i < hole.length; i++) {
        const a = hole[i];
        const b = hole[(i + 1) % hole.length];
        const ay0 = getY0(a[0], a[1]);
        const by0 = getY0(b[0], b[1]);
        const ay1 = getY1(a[0], a[1]);
        const by1 = getY1(b[0], b[1]);
        const nx = b[1] - a[1];
        const nz = -(b[0] - a[0]);
        pushQuad(
          [a[0], ay0, a[1]],
          [a[0], ay1, a[1]],
          [b[0], by1, b[1]],
          [b[0], by0, b[1]],
          [nx, 0, nz]
        );
      }
    }

    // 3) 顶面与底面封盖（使用 Three.js Earcut 精确三角化，100% 支持凹多边形与开孔）
    if (capTop || capBottom) {
      const contourV2 = outer.map(([x, z]) => new THREE.Vector2(x, z));
      const holesV2 = cleanHoles.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
      const allPts = [...outer];
      for (const h of cleanHoles) allPts.push(...h);

      const faces = THREE.ShapeUtils.triangulateShape(contourV2, holesV2);
      for (let i = 0; i < faces.length; i++) {
        const [i0, i1, i2] = faces[i];
        const p0 = allPts[i0];
        const p1 = allPts[i1];
        const p2 = allPts[i2];
        if (capTop) {
          // 顶盖可单独着色。沿用同一次带孔三角化，不叠第二层地面。
          const addTop = opts.topCollector?.pushTri || pushTri;
          addTop(
            [p0[0], getY1(p0[0], p0[1]), p0[1]],
            [p1[0], getY1(p1[0], p1[1]), p1[1]],
            [p2[0], getY1(p2[0], p2[1]), p2[1]],
            [0, 1, 0]
          );
        }
        if (capBottom) {
          pushTri(
            [p0[0], getY0(p0[0], p0[1]), p0[1]],
            [p2[0], getY0(p2[0], p2[1]), p2[1]],
            [p1[0], getY0(p1[0], p1[1]), p1[1]],
            [0, -1, 0]
          );
        }
      }
    }
  }

  /**
   * 压入变截面棱台（支持钻石塔肩部外扩/收分、斜切屋檐逐点标高）。
   * ringBottom 与 ringTop 长度必须一致；yBottom / yTop 可为统一标高或逐顶点标高数组。
   * opts.concave 适用凹轮廓。中心点可能落在凹边的外侧，外法线只按轮廓绕序判定。
   */
  function pushPrism(ringBottom, yBottom, ringTop, yTop, opts = {}) {
    if (!Array.isArray(ringBottom) || !Array.isArray(ringTop)) return;
    const n = ringBottom.length;
    if (n < 3 || ringTop.length !== n) return;
    const capTop = opts.capTop !== false;
    const capBottom = opts.capBottom !== false;

    const flip = ringSignedAreaXZ(ringBottom) > 0;
    const bot = flip ? [...ringBottom].reverse() : ringBottom;
    const top = flip ? [...ringTop].reverse() : ringTop;
    const yB = Array.isArray(yBottom) ? (flip ? [...yBottom].reverse() : yBottom) : null;
    const yT = Array.isArray(yTop) ? (flip ? [...yTop].reverse() : yTop) : null;

    const getYB = (idx) => (yB ? yB[idx] : yBottom);
    const getYT = (idx) => (yT ? yT[idx] : yTop);

    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
      cx += (bot[i][0] + top[i][0]) * 0.5;
      cz += (bot[i][1] + top[i][1]) * 0.5;
    }
    cx /= n;
    cz /= n;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const b0 = [bot[i][0], getYB(i), bot[i][1]];
      const b1 = [bot[j][0], getYB(j), bot[j][1]];
      const t1 = [top[j][0], getYT(j), top[j][1]];
      const t0 = [top[i][0], getYT(i), top[i][1]];
      // 边外垂线提示
      const ex = b1[0] - b0[0];
      const ez = b1[2] - b0[2];
      let nx = -ez;
      let nz = ex;
      const mx = (b0[0] + b1[0] + t0[0] + t1[0]) * 0.25 - cx;
      const mz = (b0[2] + b1[2] + t0[2] + t1[2]) * 0.25 - cz;
      if (!opts.concave && nx * mx + nz * mz < 0) {
        nx = -nx;
        nz = -nz;
      }
      pushQuad(b0, b1, t1, t0, [nx, 0, nz]);
    }

    if (capTop) {
      const contourV2 = top.map(([x, z]) => new THREE.Vector2(x, z));
      const faces = THREE.ShapeUtils.triangulateShape(contourV2, []);
      for (const [i0, i1, i2] of faces) {
        pushTri(
          [top[i0][0], getYT(i0), top[i0][1]],
          [top[i1][0], getYT(i1), top[i1][1]],
          [top[i2][0], getYT(i2), top[i2][1]],
          [0, 1, 0]
        );
      }
    }
    if (capBottom) {
      const contourV2 = bot.map(([x, z]) => new THREE.Vector2(x, z));
      const faces = THREE.ShapeUtils.triangulateShape(contourV2, []);
      for (const [i0, i1, i2] of faces) {
        pushTri(
          [bot[i0][0], getYB(i0), bot[i0][1]],
          [bot[i2][0], getYB(i2), bot[i2][1]],
          [bot[i1][0], getYB(i1), bot[i1][1]],
          [0, -1, 0]
        );
      }
    }
  }

  /**
   * 压入竖直圆柱/圆台（底圆心 (cx, yBottom, cz)，高 height，底半径 rBottom，顶半径 rTop）。
   */
  function pushCylinder(cx, yBottom, cz, rBottom, rTop, height, segments = 12, opts = {}) {
    if (
      !Number.isFinite(cx) || !Number.isFinite(yBottom) || !Number.isFinite(cz) ||
      !Number.isFinite(height) || Math.abs(height) < 1e-4
    ) {
      return;
    }
    const segs = Math.max(3, Math.floor(segments));
    const y0 = height >= 0 ? yBottom : yBottom + height;
    const y1 = height >= 0 ? yBottom + height : yBottom;
    const rb = Math.max(0, height >= 0 ? rBottom : rTop);
    const rt = Math.max(0, height >= 0 ? rTop : rBottom);
    if (rb < 1e-4 && rt < 1e-4) return;

    const capTop = opts.capTop !== false && rt > 1e-4;
    const capBottom = opts.capBottom !== false && rb > 1e-4;
    const topCenter = [cx, y1, cz];
    const botCenter = [cx, y0, cz];

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const b0 = [cx + c0 * rb, y0, cz + s0 * rb];
      const b1 = [cx + c1 * rb, y0, cz + s1 * rb];
      const t1 = [cx + c1 * rt, y1, cz + s1 * rt];
      const t0 = [cx + c0 * rt, y1, cz + s0 * rt];
      const nMid = [c0 + c1, 0, s0 + s1];

      if (rb > 1e-4 && rt > 1e-4) {
        pushQuad(b0, b1, t1, t0, nMid);
      } else if (rt <= 1e-4) {
        pushTri(b0, b1, topCenter, nMid);
      } else {
        pushTri(botCenter, t1, t0, nMid);
      }

      if (capTop) pushTri(topCenter, t0, t1, [0, 1, 0]);
      if (capBottom) pushTri(botCenter, b1, b0, [0, -1, 0]);
    }
  }

  /**
   * 压入任意 3D 两点 (p0 -> p1) 之间的圆形管/柱杆（适用于斜撑、栏杆、喷泉管道、灯杆）。
   * @param {[number,number,number]} p0
   * @param {[number,number,number]} p1
   * @param {number} radius 起点半径（默认全程等径，可通过 opts.r1 变径）
   * @param {number} segments 截面边数（默认 8）
   * @param {object} opts { r1=radius, capStart=true, capEnd=true }
   */
  function pushTube(p0, p1, radius, segments = 8, opts = {}) {
    if (!isFiniteVec3(p0) || !isFiniteVec3(p1)) return;
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const r0 = Math.max(0, radius);
    const r1 = Math.max(0, opts.r1 !== undefined ? opts.r1 : radius);
    if (r0 < 1e-4 && r1 < 1e-4) return;

    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const { u, v } = makeOrthonormalBasis(tx, ty, tz);
    const segs = Math.max(3, Math.floor(segments));
    const capStart = opts.capStart !== false && r0 > 1e-4;
    const capEnd = opts.capEnd !== false && r1 > 1e-4;

    const ring0 = [];
    const ring1 = [];
    const normals = [];
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = u[0] * ca + v[0] * sa;
      const ny = u[1] * ca + v[1] * sa;
      const nz = u[2] * ca + v[2] * sa;
      normals.push([nx, ny, nz]);
      ring0.push([p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0]);
      ring1.push([p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1]);
    }

    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const nMid = [
        normals[i][0] + normals[j][0],
        normals[i][1] + normals[j][1],
        normals[i][2] + normals[j][2],
      ];
      if (r0 > 1e-4 && r1 > 1e-4) {
        pushQuad(ring0[i], ring0[j], ring1[j], ring1[i], nMid);
      } else if (r1 <= 1e-4) {
        pushTri(ring0[i], ring0[j], p1, nMid);
      } else {
        pushTri(p0, ring1[j], ring1[i], nMid);
      }
      if (capStart) pushTri(p0, ring0[j], ring0[i], [-tx, -ty, -tz]);
      if (capEnd) pushTri(p1, ring1[i], ring1[j], [tx, ty, tz]);
    }
  }

  /**
   * 压入任意 3D 两点 (p0 -> p1) 之间的矩形截面钢梁/肋条（适合幕墙斜肋、桁架与天蓬框架）。
   */
  function pushStrut(p0, p1, width, depth = width, opts = {}) {
    if (!isFiniteVec3(p0) || !isFiniteVec3(p1)) return;
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4 || width <= 1e-4 || depth <= 1e-4) return;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const { u, v } = makeOrthonormalBasis(tx, ty, tz);
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const capStart = opts.capStart !== false;
    const capEnd = opts.capEnd !== false;

    const makeRect = (p) => [
      [p[0] - u[0] * hw - v[0] * hd, p[1] - u[1] * hw - v[1] * hd, p[2] - u[2] * hw - v[2] * hd],
      [p[0] + u[0] * hw - v[0] * hd, p[1] + u[1] * hw - v[1] * hd, p[2] + u[2] * hw - v[2] * hd],
      [p[0] + u[0] * hw + v[0] * hd, p[1] + u[1] * hw + v[1] * hd, p[2] + u[2] * hw + v[2] * hd],
      [p[0] - u[0] * hw + v[0] * hd, p[1] - u[1] * hw + v[1] * hd, p[2] - u[2] * hw + v[2] * hd],
    ];
    const r0 = makeRect(p0);
    const r1 = makeRect(p1);
    const faceNormals = [
      [-v[0], -v[1], -v[2]],
      [u[0], u[1], u[2]],
      [v[0], v[1], v[2]],
      [-u[0], -u[1], -u[2]],
    ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      pushQuad(r0[i], r0[j], r1[j], r1[i], faceNormals[i]);
    }
    if (capStart) pushQuad(r0[0], r0[3], r0[2], r0[1], [-tx, -ty, -tz]);
    if (capEnd) pushQuad(r1[0], r1[1], r1[2], r1[3], [tx, ty, tz]);
  }

  /**
   * 沿 3D 折线扫掠连续圆管（采用并行传输帧防翻转，适合喷泉水柱抛物线、环形喷管与弧形扶手）。
   */
  function pushPolylineTube(points, radius, segments = 8, opts = {}) {
    if (!Array.isArray(points) || points.length < 2) return;
    const validPts = points.filter(isFiniteVec3);
    if (validPts.length < 2) return;
    const rFn = typeof radius === 'function' ? radius : () => radius;
    const segs = Math.max(3, Math.floor(segments));
    const n = validPts.length;

    const tangents = [];
    for (let i = 0; i < n; i++) {
      const a = validPts[Math.max(0, i - 1)];
      const b = validPts[Math.min(n - 1, i + 1)];
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tangents.push([tx / tl, ty / tl, tz / tl]);
    }

    const framesU = [];
    const framesV = [];
    const firstBasis = makeOrthonormalBasis(tangents[0][0], tangents[0][1], tangents[0][2]);
    framesU.push(firstBasis.u);
    framesV.push(firstBasis.v);

    for (let i = 1; i < n; i++) {
      const t = tangents[i];
      const uPrev = framesU[i - 1];
      const proj = uPrev[0] * t[0] + uPrev[1] * t[1] + uPrev[2] * t[2];
      let ux = uPrev[0] - proj * t[0];
      let uy = uPrev[1] - proj * t[1];
      let uz = uPrev[2] - proj * t[2];
      const ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-5) {
        const fb = makeOrthonormalBasis(t[0], t[1], t[2]);
        framesU.push(fb.u);
        framesV.push(fb.v);
      } else {
        ux /= ul;
        uy /= ul;
        uz /= ul;
        const vx = uy * t[2] - uz * t[1];
        const vy = uz * t[0] - ux * t[2];
        const vz = ux * t[1] - uy * t[0];
        framesU.push([ux, uy, uz]);
        framesV.push([vx, vy, vz]);
      }
    }

    const rings = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const r = Math.max(0.001, rFn(u, i));
      const p = validPts[i];
      const fu = framesU[i];
      const fv = framesV[i];
      const ring = [];
      for (let k = 0; k < segs; k++) {
        const ang = (k / segs) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        ring.push([
          p[0] + (fu[0] * ca + fv[0] * sa) * r,
          p[1] + (fu[1] * ca + fv[1] * sa) * r,
          p[2] + (fu[2] * ca + fv[2] * sa) * r,
        ]);
      }
      rings.push(ring);
    }

    for (let i = 0; i < n - 1; i++) {
      const rA = rings[i];
      const rB = rings[i + 1];
      const cmx = (validPts[i][0] + validPts[i + 1][0]) * 0.5;
      const cmy = (validPts[i][1] + validPts[i + 1][1]) * 0.5;
      const cmz = (validPts[i][2] + validPts[i + 1][2]) * 0.5;
      for (let k = 0; k < segs; k++) {
        const kn = (k + 1) % segs;
        const a = rA[k];
        const b = rA[kn];
        const c = rB[kn];
        const d = rB[k];
        const nx = (a[0] + b[0] + c[0] + d[0]) * 0.25 - cmx;
        const ny = (a[1] + b[1] + c[1] + d[1]) * 0.25 - cmy;
        const nz = (a[2] + b[2] + c[2] + d[2]) * 0.25 - cmz;
        pushQuad(a, b, c, d, [nx, ny, nz]);
      }
    }

    if (opts.capEnds !== false) {
      const t0 = tangents[0];
      const tEnd = tangents[n - 1];
      for (let k = 0; k < segs; k++) {
        const kn = (k + 1) % segs;
        pushTri(validPts[0], rings[0][kn], rings[0][k], [-t0[0], -t0[1], -t0[2]]);
        pushTri(validPts[n - 1], rings[n - 1][k], rings[n - 1][kn], tEnd);
      }
    }
  }

  function toGeometry() {
    if (positions.length === 0) return null;
    return makeFlatTriangles(positions);
  }

  return {
    // 保留旧收集器的可写数组接口，仅在工具显式读取时展开。
    get positions() {
      if (positions instanceof TrianglePositions) positions = Array.from(positions.toFloat32Array());
      return positions;
    },
    clear() {
      if (Array.isArray(positions)) positions.length = 0;
      else positions = new TrianglePositions();
    },
    copyPositions(target, offset) {
      if (positions instanceof TrianglePositions) positions.copyInto(target, offset);
      else target.set(positions, offset);
    },
    get triangleCount() {
      return Math.floor(positions.length / 9);
    },
    isEmpty() {
      return positions.length === 0;
    },
    pushTri,
    pushQuad,
    pushBox,
    pushAABB,
    pushOrientedBox,
    pushExtrudedPolygon,
    pushPrism,
    pushCylinder,
    pushTube,
    pushStrut,
    pushPolylineTube,
    toGeometry,
  };
}

/**
 * 将 BufferGeometry 装配为 THREE.Mesh 并自动挂接建筑师级折痕描边（EdgesGeometry）。
 * @param {THREE.Object3D | null} group 父容器（可选）
 * @param {THREE.BufferGeometry | null} geo 几何体（为空时安全返回 null）
 * @param {THREE.Material} mat 材质
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} opts { name, castShadow=true, receiveShadow=true, edges=true, softEdges=false, edgeAngle=24, edgeMaterial, renderOrder }
 */
export function addMeshWithEdges(group, geo, mat, materialLib, opts = {}) {
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, mat);
  if (opts.name) mesh.name = opts.name;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
  if (typeof opts.walkable === 'boolean') mesh.userData.walkable = opts.walkable;
  if (typeof opts.obstacle === 'boolean') mesh.userData.obstacle = opts.obstacle;
  if (opts.isThinBarrier === true) mesh.userData.isThinBarrier = true;

  if (opts.edges !== false) {
    const edgeMat =
      opts.edgeMaterial ||
      (materialLib
        ? materialLib.get(opts.softEdges ? 'outlineSoft' : 'outlineLine')
        : null);
    if (edgeMat) {
      const angle = opts.edgeAngle ?? opts.thresholdAngle ?? 24;
      mesh.add(createCreaseOutline(geo, edgeMat, angle));
    }
  }

  if (group) group.add(mesh);
  return mesh;
}

/**
 * 在收集器中构建一段实体石材/混凝土直跑楼梯（自动贴合水平方向、绝不悬空）。
 * @param {object} collector createCollector() 返回值
 * @param {object} opts {
 *   start: [x, z], end: [x, z],
 *   y0: number, y1: number,
 *   width?: number (3.6),
 *   stepCount?: number, riserHeight?: number (0.16),
 *   solidBase?: boolean (true), baseY?: number, slabThickness?: number (0.35),
 *   cheekWidth?: number (0), cheekHeight?: number (0.28)
 * }
 */
export function buildStairFlight(collector, opts) {
  if (!collector || !opts || !opts.start || !opts.end) return;
  const sx = opts.start[0];
  const sz = opts.start[1];
  const ex = opts.end[0];
  const ez = opts.end[1];
  const y0 = opts.y0;
  const y1 = opts.y1;
  const width = opts.width ?? 3.6;

  const dx = ex - sx;
  const dz = ez - sz;
  const runLen = Math.hypot(dx, dz);
  if (runLen < 0.05 || !Number.isFinite(y0) || !Number.isFinite(y1)) return;

  const totalRise = y1 - y0;
  const riserTarget = opts.riserHeight ?? 0.16;
  const stepCount = Math.max(
    1,
    opts.stepCount ?? Math.round(Math.abs(totalRise) / Math.max(0.08, riserTarget))
  );

  const dirX = dx / runLen;
  const dirZ = dz / runLen;
  // 与 pushBox yaw 约定一致：局部 +Z 指向 (sin(yaw), cos(yaw))，故设局部 +Z 为楼梯前进方向 (dirX, dirZ)
  const yaw = Math.atan2(dirX, dirZ);
  const treadLen = runLen / stepCount;
  const stepRise = totalRise / stepCount;
  const solidBase = opts.solidBase !== false;
  const minY = Math.min(y0, y1);
  const baseY = opts.baseY !== undefined ? opts.baseY : minY - 0.15;
  const slabThickness = opts.slabThickness ?? 0.36;

  for (let i = 0; i < stepCount; i++) {
    const uMid = (i + 0.5) / stepCount;
    const cx = sx + dx * uMid;
    const cz = sz + dz * uMid;
    const topY = y0 + stepRise * (i + 1);
    const botY = solidBase ? baseY : Math.min(topY - slabThickness, y0 + stepRise * i - slabThickness * 0.6);
    const h = Math.max(0.05, topY - botY);
    collector.pushBox(cx, botY + h * 0.5, cz, width, h, treadLen + 0.015, yaw);
  }

  // 可选两侧梯帮挡墙（cheek walls）
  const cheekW = opts.cheekWidth ?? 0;
  if (cheekW > 0.02) {
    const cheekH = opts.cheekHeight ?? 0.28;
    const rightX = -dirZ;
    const rightZ = dirX;
    for (const side of [-1, 1]) {
      const off = side * (width * 0.5 + cheekW * 0.5);
      for (let i = 0; i < stepCount; i++) {
        const uMid = (i + 0.5) / stepCount;
        const cx = sx + dx * uMid + rightX * off;
        const cz = sz + dz * uMid + rightZ * off;
        const topY = y0 + stepRise * (i + 1) + cheekH;
        const botY = solidBase ? baseY : y0 + stepRise * i - slabThickness * 0.5;
        const h = Math.max(0.08, topY - botY);
        collector.pushBox(cx, botY + h * 0.5, cz, cheekW, h, treadLen + 0.02, yaw);
      }
    }
  }
}

/**
 * 在收集器中沿折线构建建筑栏杆（立柱 + 多道水平横杆，支持墨绿滨江四杠栏杆与不锈钢护栏）。
 * @param {object} collector createCollector() 返回值
 * @param {Array<[number, number] | [number, number, number]>} pts 2D [[x,z],...] 或 3D [[x,y,z],...] 折线
 * @param {number | ((x:number, z:number)=>number)} y 基准标高（pts 为 3D 时可传 0 或 null）
 * @param {object} opts {
 *   height?: number (1.1),
 *   bars?: number (4),
 *   postSpacing?: number (2.2),
 *   railRadius?: number (0.032),
 *   topRailRadius?: number (0.045),
 *   postRadius?: number (0.038),
 *   bottomClearance?: number (0.14),
 *   segments?: number (6),
 *   closed?: boolean (false)
 * }
 */
export function buildRailingRun(collector, pts, y = 0, opts = {}) {
  if (!collector || !Array.isArray(pts) || pts.length < 2) return;
  const height = opts.height ?? 1.1;
  const bars = Math.max(1, Math.floor(opts.bars ?? 4));
  const postSpacing = Math.max(0.4, opts.postSpacing ?? 2.2);
  const railRadius = opts.railRadius ?? 0.032;
  const topRailRadius = opts.topRailRadius ?? 0.045;
  const postRadius = opts.postRadius ?? 0.038;
  const bottomClearance = opts.bottomClearance ?? 0.14;
  const segments = Math.max(4, Math.floor(opts.segments ?? 6));
  const closed = Boolean(opts.closed);

  const to3D = (pt) => {
    if (pt.length >= 3) return [pt[0], pt[1], pt[2]];
    const py = typeof y === 'function' ? y(pt[0], pt[1]) : (y ?? 0);
    return [pt[0], py, pt[1]];
  };

  const path = pts.map(to3D).filter(isFiniteVec3);
  if (path.length < 2) return;
  if (closed) path.push(path[0]);

  // 计算每道横杆高度偏移
  const barHeights = [];
  if (bars === 1) {
    barHeights.push(height);
  } else {
    for (let b = 0; b < bars; b++) {
      const u = b / (bars - 1);
      barHeights.push(bottomClearance + (height - bottomClearance) * u);
    }
  }

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (segLen < 0.02) continue;

    // 水平横杆
    for (let bhIdx = 0; bhIdx < barHeights.length; bhIdx++) {
      const hOff = barHeights[bhIdx];
      const rad = bhIdx === barHeights.length - 1 ? topRailRadius : railRadius;
      collector.pushTube(
        [a[0], a[1] + hOff, a[2]],
        [b[0], b[1] + hOff, b[2]],
        rad,
        segments
      );
    }

    // 沿段均布立柱（含首尾立柱）
    const spans = Math.max(1, Math.round(segLen / postSpacing));
    const startIdx = i === 0 ? 0 : 1;
    for (let k = startIdx; k <= spans; k++) {
      if (closed && i === path.length - 2 && k === spans) continue;
      const t = k / spans;
      const px = a[0] + (b[0] - a[0]) * t;
      const py = a[1] + (b[1] - a[1]) * t;
      const pz = a[2] + (b[2] - a[2]) * t;
      collector.pushCylinder(px, py, pz, postRadius, postRadius, height, segments, {
        capBottom: false,
      });
      if (height >= 0.85 && isInFengqingSample(px, pz)) {
        // Bolt-on base plates and sleeves make the railing meet the stone coping.
        collector.pushBox(px, py + 0.014, pz, 0.16, 0.028, 0.16, 0);
        collector.pushCylinder(px, py + 0.025, pz, postRadius * 1.40, postRadius * 1.40, 0.065, 10);
        for (const dx of [-0.054, 0.054]) {
          for (const dz of [-0.054, 0.054]) {
            collector.pushCylinder(px + dx, py + 0.028, pz + dz, 0.010, 0.010, 0.010, 6);
          }
        }
        collector.pushCylinder(px, py + height - 0.02, pz, postRadius * 1.25, postRadius * 1.25, 0.04, 10);
      }
    }
  }
}

/**
 * 批量构造零开销 InstancedMesh（用于夜市摊位/桌椅、喷泉水下灯具/边喷嘴、滨江路灯与木长椅）。
 * @param {THREE.BufferGeometry} geo 单个构件原型几何体
 * @param {THREE.Material} mat 材质
 * @param {Array<THREE.Matrix4 | { x:number, y:number, z:number, rotY?:number, sx?:number, sy?:number, sz?:number }>} matrices 实例变换矩阵数组
 * @param {string} name 网格名称
 * @param {object} opts { castShadow=true, receiveShadow=true, group=null, renderOrder }
 * @returns {THREE.InstancedMesh | null}
 */
export function createInstancedProps(geo, mat, matrices, name = 'FengqingInstancedProps', opts = {}) {
  if (!geo || !Array.isArray(matrices) || matrices.length === 0) return null;
  const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
  inst.name = name;
  inst.castShadow = opts.castShadow !== false;
  inst.receiveShadow = opts.receiveShadow !== false;
  if (opts.renderOrder !== undefined) inst.renderOrder = opts.renderOrder;

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();

  for (let i = 0; i < matrices.length; i++) {
    const item = matrices[i];
    if (item && item.isMatrix4) {
      inst.setMatrixAt(i, item);
    } else if (item) {
      tmpPos.set(item.x ?? 0, item.y ?? 0, item.z ?? 0);
      tmpEuler.set(item.rotX ?? 0, item.rotY ?? 0, item.rotZ ?? 0, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(item.sx ?? item.scale ?? 1, item.sy ?? item.scale ?? 1, item.sz ?? item.scale ?? 1);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      inst.setMatrixAt(i, tmpMat);
    }
  }

  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  if (opts.group) opts.group.add(inst);
  return inst;
}
