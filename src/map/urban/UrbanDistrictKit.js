import { mountRestSpots } from '../RestSpots.js';
import * as THREE from 'three';
import { setStaticBounds } from '../../engine/StaticGeometry.js';
import {
  PLINTH_BOUNDS,
  clipPolygonToRect,
  isInsidePlinth,
  pointInRing,
  pointInStaticRing,
} from '../MapBounds.js';
import { isInsideLandmarkExclusion } from '../LandmarkExclusions.js';
import { ROAD_SPECS, clampRoadWidth, distPointToSegment } from '../layers/RoadNetworkLayer.js';
import {
  createScaledCanvas2D,
  getScaledTextureDims,
  optimizeStaticCanvasTexture,
} from '../MapTextureUtils.js';

/**
 * 阶段 4.7 全城 8 类功能地块共享 3D 实心构件、800m 空间分块合并、实例化树冠与碰撞防护工具库
 * - 严格保持右手系 +Y 朝上、外法线逆时针绕向、零 NaN 顶点、底部扎根地形 -0.45m~-0.55m 绝不悬空；
 * - 统一复用 ClayToonMaterialLibrary，支持 B 键纯白膜 ↔ 三渲二淡彩零重建切换；
 * - 供 Wave 2 四个并行构建器（小区/学校医院政府/商超广场车站/公园）直接调用。
 */

const PLINTH_WALL_MARGIN = -6.0;

/* ============================================================================
 * 1. 800m × 800m 空间分块几何收集器 + 实例化矩阵收集器
 * ============================================================================ */

export function createUrbanTileSystem(tileSize = 800) {
  const tiles = new Map();
  const prototypes = new Map();
  const _dummy = new THREE.Object3D();

  function getTile(x, z) {
    const tx = Math.floor((x - PLINTH_BOUNDS.minX) / tileSize);
    const tz = Math.floor((z - PLINTH_BOUNDS.minZ) / tileSize);
    const key = `${tx}_${tz}`;
    let tile = tiles.get(key);
    if (!tile) {
      tile = {
        tx,
        tz,
        key,
        buckets: new Map(),
        outlines: [],
      };
      tiles.set(key, tile);
    }
    return tile;
  }

  function getBucketAt(x, z, matKey) {
    const tile = getTile(x, z);
    let arr = tile.buckets.get(matKey);
    if (!arr) {
      arr = [];
      tile.buckets.set(matKey, arr);
    }
    return arr;
  }

  function addTri(matKey, ax, ay, az, bx, by, bz, cx, cy, cz) {
    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) {
      return;
    }
    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const out = getBucketAt(mx, mz, matKey);
    out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  }

  function addUpwardTri(matKey, ax, ay, az, bx, by, bz, cx, cy, cz) {
    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) {
      return;
    }
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(crossY) < 1e-6) return;
    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const out = getBucketAt(mx, mz, matKey);
    if (crossY >= 0) {
      out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    } else {
      out.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    }
  }

  function addQuad(matKey, p0, p1, p2, p3) {
    addTri(matKey, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    addTri(matKey, p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  }

  function addUpwardQuad(matKey, p0, p1, p2, p3) {
    addUpwardTri(matKey, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    addUpwardTri(matKey, p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  }

  function addLineSegment(x0, y0, z0, x1, y1, z1) {
    if (
      !Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0) ||
      !Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1)
    ) {
      return;
    }
    const tile = getTile((x0 + x1) * 0.5, (z0 + z1) * 0.5);
    tile.outlines.push(x0, y0, z0, x1, y1, z1);
  }

  /**
   * 压入带严格外法线绕向的实心定向长方体（中心点 cx, cy, cz，尺寸 sx, sy, sz，绕 Y 旋转 rotY）
   */
  function addBox(matKey, cx, cy, cz, sx, sy, sz, rotY = 0, withOutline = false) {
    if (
      !(sx > 1e-4 && sy > 1e-4 && sz > 1e-4) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz) || !Number.isFinite(rotY)
    ) {
      return;
    }
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);

    const local = [
      [-hx, -hy, -hz],
      [hx, -hy, -hz],
      [hx, -hy, hz],
      [-hx, -hy, hz],
      [-hx, hy, -hz],
      [hx, hy, -hz],
      [hx, hy, hz],
      [-hx, hy, hz],
    ];
    const v = new Array(8);
    for (let i = 0; i < 8; i++) {
      const lx = local[i][0];
      const ly = local[i][1];
      const lz = local[i][2];
      v[i] = [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    }

    const out = getBucketAt(cx, cz, matKey);
    const faces = [
      [4, 7, 6, 5], // +Y top
      [0, 1, 2, 3], // -Y bottom
      [3, 2, 6, 7], // +Z front
      [1, 0, 4, 5], // -Z back
      [2, 1, 5, 6], // +X right
      [0, 3, 7, 4], // -X left
    ];
    for (let f = 0; f < 6; f++) {
      const [a, b, d, e] = faces[f];
      const pa = v[a], pb = v[b], pd = v[d], pe = v[e];
      out.push(
        pa[0], pa[1], pa[2],
        pb[0], pb[1], pb[2],
        pd[0], pd[1], pd[2],
        pa[0], pa[1], pa[2],
        pd[0], pd[1], pd[2],
        pe[0], pe[1], pe[2]
      );
    }

    if (withOutline) {
      const tile = getTile(cx, cz);
      const edges = [
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];
      for (const [ia, ib] of edges) {
        tile.outlines.push(v[ia][0], v[ia][1], v[ia][2], v[ib][0], v[ib][1], v[ib][2]);
      }
    }
  }

  /**
   * 落地实心长方体：底面下扎 baseY - skirtDepth，顶面位于 baseY + height
   */
  function addGroundedBox(matKey, cx, baseY, cz, sx, height, sz, rotY = 0, skirtDepth = 0.5, withOutline = false) {
    const totalH = height + skirtDepth;
    if (totalH <= 1e-4) return;
    const cy = baseY - skirtDepth + totalH * 0.5;
    addBox(matKey, cx, cy, cz, sx, totalH, sz, rotY, withOutline);
  }

  /**
   * 实心竖向圆柱 / 圆台（底面 y = baseY，顶面 y = baseY + height）
   */
  function addCylinder(matKey, cx, baseY, cz, rTop, rBot, height, segs = 10, rotY = 0) {
    if (
      !(height > 1e-4) ||
      !(rTop >= 0 && rBot >= 0 && (rTop > 1e-4 || rBot > 1e-4)) ||
      !Number.isFinite(cx) || !Number.isFinite(baseY) || !Number.isFinite(cz)
    ) {
      return;
    }
    const out = getBucketAt(cx, cz, matKey);
    const yBot = baseY;
    const yTop = baseY + height;
    const step = (Math.PI * 2) / segs;

    for (let i = 0; i < segs; i++) {
      const a0 = rotY + i * step;
      const a1 = rotY + (i + 1) * step;
      const c0 = Math.cos(a0), s0 = -Math.sin(a0);
      const c1 = Math.cos(a1), s1 = -Math.sin(a1);

      const bx0 = cx + c0 * rBot, bz0 = cz + s0 * rBot;
      const bx1 = cx + c1 * rBot, bz1 = cz + s1 * rBot;
      const tx0 = cx + c0 * rTop, tz0 = cz + s0 * rTop;
      const tx1 = cx + c1 * rTop, tz1 = cz + s1 * rTop;

      if (rTop > 1e-4) {
        out.push(cx, yTop, cz, tx0, yTop, tz0, tx1, yTop, tz1);
      }
      if (rBot > 1e-4) {
        out.push(cx, yBot, cz, bx1, yBot, bz1, bx0, yBot, bz0);
      }
      if (rBot > 1e-4 && rTop > 1e-4) {
        out.push(
          bx0, yBot, bz0, bx1, yBot, bz1, tx1, yTop, tz1,
          bx0, yBot, bz0, tx1, yTop, tz1, tx0, yTop, tz0
        );
      } else if (rBot > 1e-4) {
        out.push(bx0, yBot, bz0, bx1, yBot, bz1, cx, yTop, cz);
      } else {
        out.push(cx, yBot, cz, tx1, yTop, tz1, tx0, yTop, tz0);
      }
    }
  }

  /**
   * 实心多边形棱柱（ringXZ 为二维闭合或非闭合点列，强制俯视逆时针）
   */
  function addPrism(matKey, ringXZ, yBot, yTop, withOutline = false) {
    if (!ringXZ || ringXZ.length < 3 || !(yTop > yBot)) return;
    // 清洗并归一化俯视 CCW（signedArea < 0）
    const pts = [];
    for (const p of ringXZ) {
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05) pts.push([p[0], p[1]]);
    }
    if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.05) {
      pts.pop();
    }
    if (pts.length < 3) return;
    let sArea = 0;
    let cx = 0, cz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sArea += a[0] * b[1] - b[0] * a[1];
      cx += a[0];
      cz += a[1];
    }
    if (Math.abs(sArea) < 1e-3) return;
    if (sArea > 0) pts.reverse();
    cx /= pts.length;
    cz /= pts.length;

    const out = getBucketAt(cx, cz, matKey);
    const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try {
      tris = THREE.ShapeUtils.triangulateShape(contour, []);
    } catch {
      return;
    }
    for (const [ia, ib, ic] of tris) {
      const a = pts[ia], b = pts[ib], c = pts[ic];
      // 顶面朝 +Y
      const crossY = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      if (crossY >= 0) {
        out.push(a[0], yTop, a[1], b[0], yTop, b[1], c[0], yTop, c[1]);
        out.push(a[0], yBot, a[1], c[0], yBot, c[1], b[0], yBot, b[1]);
      } else {
        out.push(a[0], yTop, a[1], c[0], yTop, c[1], b[0], yTop, b[1]);
        out.push(a[0], yBot, a[1], b[0], yBot, b[1], c[0], yBot, c[1]);
      }
    }

    // 外侧面（因为 pts 俯视 CCW，沿 i->i+1 方向外法线朝右，即 [aBot, bBot, bTop, aTop] 朝外）
    const tile = withOutline ? getTile(cx, cz) : null;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      out.push(
        a[0], yBot, a[1],
        b[0], yBot, b[1],
        b[0], yTop, b[1],
        a[0], yBot, a[1],
        b[0], yTop, b[1],
        a[0], yTop, a[1]
      );
      if (tile) {
        tile.outlines.push(a[0], yTop, a[1], b[0], yTop, b[1]);
      }
    }
  }

  /**
   * 实心双坡 / 攒尖歇山坡屋顶（适用于门卫岗亭、公园凉亭、大门挑檐）
   */
  function addPitchedRoof(matKey, cx, baseY, cz, w, d, ridgeH, rotY = 0, hipped = true) {
    if (!(w > 0.1 && d > 0.1 && ridgeH > 0.05)) return;
    const hw = w * 0.5;
    const hd = d * 0.5;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const toW = (lx, ly, lz) => [cx + lx * c + lz * s, baseY + ly, cz - lx * s + lz * c];

    const p0 = toW(-hw, 0, -hd);
    const p1 = toW(hw, 0, -hd);
    const p2 = toW(hw, 0, hd);
    const p3 = toW(-hw, 0, hd);

    // 底面（朝 -Y）
    addQuad(matKey, p0, p1, p2, p3);

    if (hipped) {
      const ridgeHalf = Math.max(0, hw - hd * 0.65);
      if (ridgeHalf < 0.15) {
        // 四坡攒尖顶
        const apex = toW(0, ridgeH, 0);
        addTri(matKey, p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], apex[0], apex[1], apex[2]);
        addTri(matKey, p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], apex[0], apex[1], apex[2]);
        addTri(matKey, p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], apex[0], apex[1], apex[2]);
        addTri(matKey, p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], apex[0], apex[1], apex[2]);
      } else {
        const rL = toW(-ridgeHalf, ridgeH, 0);
        const rR = toW(ridgeHalf, ridgeH, 0);
        addQuad(matKey, p3, p2, rR, rL);
        addQuad(matKey, p1, p0, rL, rR);
        addTri(matKey, p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], rR[0], rR[1], rR[2]);
        addTri(matKey, p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], rL[0], rL[1], rL[2]);
      }
    } else {
      const rL = toW(-hw, ridgeH, 0);
      const rR = toW(hw, ridgeH, 0);
      addQuad(matKey, p3, p2, rR, rL);
      addQuad(matKey, p1, p0, rL, rR);
      addTri(matKey, p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], rR[0], rR[1], rR[2]);
      addTri(matKey, p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], rL[0], rL[1], rL[2]);
    }
  }

  function registerPrototype(protoKey, geometry, matKey, opts = {}) {
    if (prototypes.has(protoKey)) return prototypes.get(protoKey);
    const entry = {
      key: protoKey,
      geometry,
      matKey,
      botanicalKey: opts.botanicalKey || null,
      castShadow: opts.castShadow !== false,
      receiveShadow: opts.receiveShadow !== false,
      obstacle: typeof opts.obstacle === 'boolean' ? opts.obstacle : undefined,
      isThinBarrier: Boolean(opts.isThinBarrier),
      matrices: [],
    };
    prototypes.set(protoKey, entry);
    return entry;
  }

  function addInstance(protoKey, matrix4) {
    const proto = prototypes.get(protoKey);
    if (!proto || !matrix4) return;
    const e = matrix4.elements;
    for (let i = 0; i < 16; i++) {
      if (!Number.isFinite(e[i])) return;
    }
    proto.matrices.push(matrix4.clone());
  }

  function addInstanceTRS(protoKey, x, y, z, rotY = 0, sx = 1, sy = 1, sz = 1) {
    if (
      !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
      !Number.isFinite(rotY) || !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)
    ) {
      return;
    }
    const proto = prototypes.get(protoKey);
    if (!proto) return;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    proto.matrices.push(_dummy.matrix.clone());
  }

  return {
    tileSize,
    tiles,
    prototypes,
    getTile,
    getBucketAt,
    addTri,
    addUpwardTri,
    addQuad,
    addUpwardQuad,
    addLineSegment,
    addBox,
    addGroundedBox,
    addCylinder,
    addPrism,
    addPitchedRoof,
    registerPrototype,
    addInstance,
    addInstanceTRS,
  };
}

/* ============================================================================
 * 2. 全城统一碰撞与地形防护卫士（零穿路、零侵河、零压楼、零侵入阶段 4 地标）
 * ============================================================================ */

/**
 * 示范街角与风情港上层广场禁树净空区（彻底杜绝旧行道树/公园树长在示范糖水铺绿地垫或风情港露台上）：
 * - 滨江东路示范糖水铺（-221, 446.5，半径 11.5m）
 * - 风情港上层广场（x ∈ [-545, -335], z ∈ [402, 472]）
 * - 窑埠南广场示范糖水铺（1083, -186.5，半径 11.0m）
 */
export function isInsideShowcaseStreetExclusion(x, z, extraPad = 0) {
  const pad = Math.max(0, Number.isFinite(extraPad) ? extraPad : 0);
  // 1. 滨江东路示范糖水铺与街角小品（-221, 446.5）
  const r1 = 11.5 + pad;
  const dx1 = x - -221.0;
  const dz1 = z - 446.5;
  if (dx1 * dx1 + dz1 * dz1 <= r1 * r1) return true;

  // 2. 风情港上层广场与西北雨棚/玻璃展亭前场
  if (
    x >= -545.0 - pad &&
    x <= -335.0 + pad &&
    z >= 402.0 - pad &&
    z <= 472.0 + pad
  ) {
    return true;
  }

  // 3. 窑埠南广场示范糖水铺（1083, -186.5）
  const r3 = 11.0 + pad;
  const dx3 = x - 1083.0;
  const dz3 = z - -186.5;
  if (dx3 * dx3 + dz3 * dz3 <= r3 * r3) return true;

  return false;
}

export function createUrbanCollisionGuard(geometryData, mapCtx, roadShared) {
  const groundFootprint = roadShared ? roadShared.groundFootprint : null;

  // 2.1 内湖/池塘列表（waters[1..]）
  const ponds = [];
  for (let i = 1; i < ((geometryData && geometryData.waters) || []).length; i++) {
    const w = geometryData.waters[i];
    if (!w || !w.rings || !w.rings[0] || w.rings[0].length < 3) continue;
    const r = w.rings[0];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of r) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    ponds.push({ ring: r, minX, maxX, minZ, maxZ });
  }

  // 2.2 建筑空间哈希索引
  const BLDG_CELL = 40;
  const bldgGrid = new Map();
  const bldgs = [];
  for (const b of (geometryData && geometryData.buildings) || []) {
    if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of b.ring) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    if (maxX < PLINTH_BOUNDS.minX || minX > PLINTH_BOUNDS.maxX || maxZ < PLINTH_BOUNDS.minZ || minZ > PLINTH_BOUNDS.maxZ) {
      continue;
    }
    const id = bldgs.length;
    bldgs.push({ ring: b.ring, minX, maxX, minZ, maxZ });
    const gx0 = Math.floor((minX - 6) / BLDG_CELL);
    const gx1 = Math.floor((maxX + 6) / BLDG_CELL);
    const gz0 = Math.floor((minZ - 6) / BLDG_CELL);
    const gz1 = Math.floor((maxZ + 6) / BLDG_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = gx * 65536 + gz;
        let list = bldgGrid.get(k);
        if (!list) { list = []; bldgGrid.set(k, list); }
        list.push(id);
      }
    }
  }

  // 2.3 高架桥 / 跨溪桥 / 跨江桥引道避让索引（复用 ProceduralBuildingsLayer 逻辑）
  const ELEV_CELL = 24;
  const elevGrid = new Map();
  const elevSegs = [];

  function addElevatedPolyline(path, halfW) {
    if (!path || path.length < 2) return;
    for (let i = 0; i + 1 < path.length; i++) {
      const ax = path[i][0], az = path[i][1];
      const bx = path[i + 1][0], bz = path[i + 1][1];
      if (Math.hypot(bx - ax, bz - az) < 0.15) continue;
      if (!isInsidePlinth(ax, az, 80) && !isInsidePlinth(bx, bz, 80)) continue;
      const pad = halfW + 4;
      const seg = {
        ax, az, bx, bz, halfW,
        minX: Math.min(ax, bx) - pad,
        maxX: Math.max(ax, bx) + pad,
        minZ: Math.min(az, bz) - pad,
        maxZ: Math.max(az, bz) + pad,
      };
      const id = elevSegs.length;
      elevSegs.push(seg);
      const gx0 = Math.floor(seg.minX / ELEV_CELL);
      const gx1 = Math.floor(seg.maxX / ELEV_CELL);
      const gz0 = Math.floor(seg.minZ / ELEV_CELL);
      const gz1 = Math.floor(seg.maxZ / ELEV_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = gx * 65536 + gz;
          let list = elevGrid.get(k);
          if (!list) { list = []; elevGrid.set(k, list); }
          list.push(id);
        }
      }
    }
  }

  const viaductFootprint = roadShared && roadShared.viaductFootprint ? roadShared.viaductFootprint : null;
  const footwayFootprint = roadShared && roadShared.footwayFootprint ? roadShared.footwayFootprint : null;

  // 2.3.1 跨江引桥（含双幅配对中央连接桥面）精确空间索引（防止树木与树冠捅穿引桥沥青与双黄线中央填缝段）
  const APP_CELL = 24;
  const approachGrid = new Map();
  const approachSegs = [];

  function addApproachSeg(ax, az, bx, bz, halfW) {
    if (Math.hypot(bx - ax, bz - az) < 0.15) return;
    if (!isInsidePlinth(ax, az, 80) && !isInsidePlinth(bx, bz, 80)) return;
    const pad = halfW + 6;
    const seg = {
      ax, az, bx, bz, halfW,
      minX: Math.min(ax, bx) - pad,
      maxX: Math.max(ax, bx) + pad,
      minZ: Math.min(az, bz) - pad,
      maxZ: Math.max(az, bz) + pad,
    };
    const id = approachSegs.length;
    approachSegs.push(seg);
    const gx0 = Math.floor(seg.minX / APP_CELL);
    const gx1 = Math.floor(seg.maxX / APP_CELL);
    const gz0 = Math.floor(seg.minZ / APP_CELL);
    const gz1 = Math.floor(seg.maxZ / APP_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = gx * 65536 + gz;
        let list = approachGrid.get(k);
        if (!list) { list = []; approachGrid.set(k, list); }
        list.push(id);
      }
    }
  }

  function addApproachPolyline(path, halfW) {
    if (!path || path.length < 2) return;
    for (let i = 0; i + 1 < path.length; i++) {
      addApproachSeg(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], halfW);
    }
  }

  function projectPointOnPolyline(x, z, pts) {
    let bestD = Infinity;
    let bestX = x;
    let bestZ = z;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = ax + t * dx;
      const pz = az + t * dz;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) {
        bestD = d;
        bestX = px;
        bestZ = pz;
      }
    }
    return { dist: bestD, x: bestX, z: bestZ };
  }

  if (roadShared) {
    for (const item of roadShared.viaductCandidates || []) {
      if (item && item.road) addElevatedPolyline(item.road.path, clampRoadWidth(item.road.width, item.road.kind) * 0.5 + 1.0);
    }
    for (const item of roadShared.creekBridges || []) {
      if (item && item.road) addElevatedPolyline(item.road.path, clampRoadWidth(item.road.width, item.road.kind) * 0.5 + 0.8);
    }
    const approachRuns = Array.isArray(roadShared.approachRuns) ? roadShared.approachRuns : [];
    for (let rIdx = 0; rIdx < approachRuns.length; rIdx++) {
      const run = approachRuns[rIdx];
      if (!run || !Array.isArray(run.pts) || run.pts.length < 2) continue;
      const hw = Number.isFinite(run.halfW) ? run.halfW : 4.5;
      addElevatedPolyline(run.pts, hw + 0.7);
      addApproachPolyline(run.pts, hw);
    }
    // 覆盖双幅配对引桥（间距 < 22m）之间的中央连体桥面（如文惠桥北引桥双黄线中央填缝区）
    for (let i = 0; i < approachRuns.length; i++) {
      const runA = approachRuns[i];
      if (!runA || !Array.isArray(runA.pts) || runA.pts.length < 2) continue;
      const hwA = Number.isFinite(runA.halfW) ? runA.halfW : 4.5;
      for (let j = i + 1; j < approachRuns.length; j++) {
        const runB = approachRuns[j];
        if (!runB || !Array.isArray(runB.pts) || runB.pts.length < 2) continue;
        const hwB = Number.isFinite(runB.halfW) ? runB.halfW : 4.5;
        const d0 = Math.hypot(runA.pts[0][0] - runB.pts[0][0], runA.pts[0][1] - runB.pts[0][1]);
        if (d0 >= 24.0) continue;
        const maxHw = Math.max(hwA, hwB);
        for (let k = 0; k + 1 < runA.pts.length; k++) {
          const p0 = runA.pts[k];
          const p1 = runA.pts[k + 1];
          const q0 = projectPointOnPolyline(p0[0], p0[1], runB.pts);
          const q1 = projectPointOnPolyline(p1[0], p1[1], runB.pts);
          if (q0.dist < 22.0 && q1.dist < 22.0) {
            const m0x = (p0[0] + q0.x) * 0.5;
            const m0z = (p0[1] + q0.z) * 0.5;
            const m1x = (p1[0] + q1.x) * 0.5;
            const m1z = (p1[1] + q1.z) * 0.5;
            const combinedHalfW = Math.max(q0.dist, q1.dist) * 0.5 + maxHw;
            addApproachSeg(m0x, m0z, m1x, m1z, combinedHalfW);
            addElevatedPolyline([[m0x, m0z], [m1x, m1z]], combinedHalfW + 0.5);
          }
        }
      }
    }
  }
  for (const r of (geometryData && geometryData.roads) || []) {
    if (!r || !r.bridge || !r.path || r.path.length < 2) continue;
    const spec = ROAD_SPECS[r.kind] || ROAD_SPECS.primary;
    if (spec.rank < 1) continue;
    if (mapCtx && r.path.some((p) => mapCtx.isInRiver(p[0], p[1]))) {
      addElevatedPolyline(r.path, clampRoadWidth(r.width, r.kind) * 0.5 + 1.2);
    }
  }

  const elevVisited = new Uint32Array(elevSegs.length);
  let elevStamp = 1;
  const approachVisited = new Uint32Array(approachSegs.length);
  let approachStamp = 1;

  function sampleGroundY(x, z) {
    return mapCtx ? mapCtx.sampleHeight(x, z) : 0;
  }

  function sampleSlope(x, z) {
    if (!mapCtx) return 0;
    const [nx, ny, nz] = mapCtx.sampleNormal(x, z, 8);
    return Math.hypot(nx, nz) / Math.max(0.01, ny);
  }

  function isInWater(x, z) {
    if (mapCtx && mapCtx.isInRiver(x, z)) return true;
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && pointInStaticRing(x, z, p.ring)) {
        return true;
      }
    }
    return false;
  }

  function isInLandmark(x, z) {
    return Boolean(isInsideLandmarkExclusion(x, z));
  }

  function roadClearance(x, z, searchR = 14) {
    if (!groundFootprint || typeof groundFootprint.clearanceToOther !== 'function') return Infinity;
    return groundFootprint.clearanceToOther(x, z, -1, -999, 1, searchR);
  }

  function footwayClearance(x, z, searchR = 10) {
    if (!footwayFootprint || typeof footwayFootprint.clearanceToOther !== 'function') return Infinity;
    return footwayFootprint.clearanceToOther(x, z, -1, -999, 0, searchR);
  }

  /**
   * 通用双幅主干道狭窄中央隔离带/夹角检测：
   * 若 (x, z) 两侧 6.5m 净距内存在两条方向相反（指向点到路边方向 dot < -0.55）的独立机动车道，
   * 判定其位于双向快车道狭缝内，禁止刷出长椅、凉亭、垃圾桶、电驴、小摊与杂树。
   */
  function isInDualCarriagewayMedian(x, z, maxClr = 6.5) {
    if (!groundFootprint?.grid || groundFootprint.fastGrid?.size === 0 || !groundFootprint.segments) return false;
    const { fastGrid, grid, segments, cellSize } = groundFootprint;
    const searchR = maxClr + 12.0;
    const gx0 = Math.floor((x - searchR) / cellSize);
    const gx1 = Math.floor((x + searchR) / cellSize);
    const gz0 = Math.floor((z - searchR) / cellSize);
    const gz1 = Math.floor((z + searchR) / cellSize);
    let firstRoadId = -1;
    let firstDx = 0;
    let firstDz = 0;
    let firstClr = maxClr;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = fastGrid ? fastGrid.get((gx + 32768) * 65536 + gz + 32768) : grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const s = segments[list[k]];
          if (s.rank < 2) continue;
          const reach = maxClr + s.halfW + 1e-9;
          if (x < s.aMinX - reach || x > s.aMaxX + reach || z < s.aMinZ - reach || z > s.aMaxZ + reach) continue;
          const dx = s.bx - s.ax;
          const dz = s.bz - s.az;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / lenSq)) : 0;
          const px = s.ax + t * dx;
          const pz = s.az + t * dz;
          const dist = Math.hypot(px - x, pz - z);
          const clr = dist - s.halfW;
          if (clr > maxClr || dist < 1e-3) continue;
          const ux = (px - x) / dist;
          const uz = (pz - z) / dist;
          if (firstRoadId < 0) {
            firstRoadId = s.roadId;
            firstDx = ux;
            firstDz = uz;
            firstClr = clr;
          } else if (s.roadId !== firstRoadId) {
            if (ux * firstDx + uz * firstDz < -0.55) return true;
            if (clr < firstClr) {
              firstRoadId = s.roadId;
              firstDx = ux;
              firstDz = uz;
              firstClr = clr;
            }
          }
        }
      }
    }
    return false;
  }

  function approachClearance(x, z, searchR = 16) {
    if (approachSegs.length === 0) return Infinity;
    approachStamp++;
    if (approachStamp === 0xffffffff) {
      approachVisited.fill(0);
      approachStamp = 1;
    }
    // 网格已向外扩展半宽加 6 米，查询只需补足剩余半径。
    const extra = Math.max(0, searchR - 6);
    const gx0 = Math.floor((x - extra) / APP_CELL);
    const gx1 = Math.floor((x + extra) / APP_CELL);
    const gz0 = Math.floor((z - extra) / APP_CELL);
    const gz1 = Math.floor((z + extra) / APP_CELL);
    let best = searchR;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = approachGrid.get(gx * 65536 + gz);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const id = list[k];
          if (approachVisited[id] === approachStamp) continue;
          approachVisited[id] = approachStamp;
          const s = approachSegs[id];
          const d = distPointToSegment(x, z, s.ax, s.az, s.bx, s.bz) - s.halfW;
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  function elevatedClearance(x, z, searchR = 16) {
    let best = elevSegs.length === 0 ? Infinity : searchR;
    if (elevSegs.length > 0) {
      elevStamp++;
      if (elevStamp === 0xffffffff) {
        elevVisited.fill(0);
        elevStamp = 1;
      }
      // 网格已向外扩展半宽加 4 米，查询只需补足剩余半径。
      const extra = Math.max(0, searchR - 4);
      const gx0 = Math.floor((x - extra) / ELEV_CELL);
      const gx1 = Math.floor((x + extra) / ELEV_CELL);
      const gz0 = Math.floor((z - extra) / ELEV_CELL);
      const gz1 = Math.floor((z + extra) / ELEV_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const list = elevGrid.get(gx * 65536 + gz);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const id = list[k];
            if (elevVisited[id] === elevStamp) continue;
            elevVisited[id] = elevStamp;
            const s = elevSegs[id];
            const d = distPointToSegment(x, z, s.ax, s.az, s.bx, s.bz) - s.halfW;
            if (d < best) best = d;
          }
        }
      }
    }
    if (viaductFootprint && typeof viaductFootprint.clearanceToOther === 'function') {
      const vc = viaductFootprint.clearanceToOther(x, z, -1, -999, 1, searchR);
      if (vc < best) best = vc;
    }
    return best;
  }

  /**
   * 树木高架/引桥净空拦截（含 3.5~5m 树冠半径余量与双幅配对引桥中央连体桥面）：
   * - viaductFootprint 外缘净空 < viaductMargin（默认 4.2m）拦截
   * - approachRuns（含双幅中央连体桥面）外缘净空 < approachMargin（默认 4.5m）拦截
   * - 跨江桥体/高架/跨溪桥综合 elevatedClearance < viaductMargin 拦截
   */
  function isBlockedByElevatedTreeClearance(x, z, viaductMargin = 4.2, approachMargin = 4.5) {
    if (
      viaductFootprint &&
      typeof viaductFootprint.clearanceToOther === 'function' &&
      viaductFootprint.clearanceToOther(x, z, -1, -999, 1, Math.max(8, viaductMargin + 4)) < viaductMargin
    ) {
      return true;
    }
    if (approachClearance(x, z, Math.max(12, approachMargin + 8)) < approachMargin) {
      return true;
    }
    if (elevatedClearance(x, z, Math.max(16, viaductMargin + 6)) < viaductMargin) {
      return true;
    }
    return false;
  }

  function isBuildingFree(x, z, radius = 1.5) {
    // 建索引时每条建筑边界已向外扩展 6 米，小物件只需要所在格。
    const extra = Math.max(0, radius - 6);
    const gx0 = Math.floor((x - extra) / BLDG_CELL);
    const gx1 = Math.floor((x + extra) / BLDG_CELL);
    const gz0 = Math.floor((z - extra) / BLDG_CELL);
    const gz1 = Math.floor((z + extra) / BLDG_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = bldgGrid.get(gx * 65536 + gz);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = bldgs[list[i]];
          if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue;
          if (pointInRing(x, z, b.ring)) return false;
          if (radius > 0.05) {
            const n = b.ring.length;
            for (let k = 0; k < n; k++) {
              const a = b.ring[k];
              const c = b.ring[(k + 1) % n];
              if (distPointToSegment(x, z, a[0], a[1], c[0], c[1]) < radius) return false;
            }
          }
        }
      }
    }
    return true;
  }

  function withinRoadMargin(x, z, margin, searchRadius) {
    // 3 米内的相邻道路已全部覆盖当前网格。保留原始开方再减半宽的比较顺序，
    // 防止贴着净空线的树木因浮点取整从一侧跳到另一侧。
    return roadClearance(x, z, Math.min(searchRadius, Math.max(3, margin + 0.01))) < margin;
  }

  function isClearForWall(x, z, roadMargin = 1.2, maxSlope = 0.35) {
    if (!isInsidePlinth(x, z, PLINTH_WALL_MARGIN)) return false;
    if (isInLandmark(x, z)) return false;
    if (isInWater(x, z)) return false;
    if (sampleSlope(x, z) > maxSlope) return false;
    if (withinRoadMargin(x, z, roadMargin, 12)) return false;
    if (elevatedClearance(x, z, 14) < 1.4) return false;
    if (!isBuildingFree(x, z, 0.55)) return false;
    return true;
  }

  function isClearForProp(x, z, radius = 2.0, roadMargin = 1.6, maxSlope = 0.25, owningLandmark = null) {
    if (!isInsidePlinth(x, z, PLINTH_WALL_MARGIN - radius)) return false;
    const reserved = isInsideLandmarkExclusion(x, z);
    if (reserved && reserved !== owningLandmark) return false;
    if (isInsideShowcaseStreetExclusion(x, z, radius)) return false;
    if (isInWater(x, z)) return false;
    if (sampleSlope(x, z) > maxSlope) return false;
    if (withinRoadMargin(x, z, roadMargin + radius, 14 + radius)) return false;
    if (elevatedClearance(x, z, 16 + radius) < 1.8 + radius) return false;
    if (!isBuildingFree(x, z, radius)) return false;
    return true;
  }

  const directionSegment = {};
  function nearestRoadDir(x, z, searchR = 32) {
    if (!groundFootprint?.grid) return null;
    const { grid, cellSize, readSegment } = groundFootprint;
    const segments = readSegment ? null : groundFootprint.segments;
    if (!readSegment && !segments) return null;
    const gx0 = Math.floor((x - searchR) / cellSize);
    const gx1 = Math.floor((x + searchR) / cellSize);
    const gz0 = Math.floor((z - searchR) / cellSize);
    const gz1 = Math.floor((z + searchR) / cellSize);
    let bestClr = searchR;
    let bestDir = null;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const s = readSegment ? readSegment(list[k], directionSegment) : segments[list[k]];
          const dx = s.dx ?? s.bx - s.ax, dz = s.dz ?? s.bz - s.az;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / lenSq)) : 0;
          const px = s.ax + t * dx, pz = s.az + t * dz;
          const dist = Math.hypot(px - x, pz - z);
          const clr = dist - s.halfW;
          if (clr < bestClr && dist > 1e-3) {
            bestClr = clr;
            bestDir = [(px - x) / dist, (pz - z) / dist];
          }
        }
      }
    }
    return bestDir;
  }

  return {
    mapCtx,
    groundFootprint,
    footwayFootprint,
    viaductFootprint,
    sampleGroundY,
    sampleSlope,
    isInWater,
    isInLandmark,
    roadClearance,
    footwayClearance,
    isInDualCarriagewayMedian,
    elevatedClearance,
    approachClearance,
    isBlockedByElevatedTreeClearance,
    isBuildingFree,
    isClearForWall,
    isClearForProp,
    nearestRoadDir,
  };
}

/* ============================================================================
 * 3. 带自动大门开口、碰撞裁剪与防浮基础的实心围墙系统
 * ============================================================================ */

export function buildPerimeterWallWithGates(tileSys, guard, ring, gates = [], opts = {}) {
  if (!ring || ring.length < 3) return { segmentsBuilt: 0, pillarsBuilt: 0 };

  const style = opts.style || 'fence'; // 'fence' | 'ashlar' | 'low'
  const wallHeight = opts.wallHeight ?? (style === 'low' ? 0.85 : style === 'ashlar' ? 2.6 : 2.3);
  const baseHeight = opts.baseHeight ?? (style === 'low' ? 0.72 : style === 'ashlar' ? 2.45 : 0.88);
  const wallThick = opts.wallThick ?? (style === 'ashlar' ? 0.42 : 0.32);
  const pillarSpacing = opts.pillarSpacing ?? (style === 'ashlar' ? 16 : 14);
  const pillarSize = opts.pillarSize ?? (style === 'low' ? 0.46 : 0.58);
  const mainGateWidth = opts.mainGateWidth ?? 12.0;
  const sideGateWidth = opts.sideGateWidth ?? 8.5;
  const skirtDepth = opts.skirtDepth ?? 0.55;
  const roadMargin = opts.roadMargin ?? 1.25;
  const maxSlope = opts.maxSlope ?? 0.35;
  const baseMatRaw = opts.baseMat || 'urbanWallBase';
  const capMatRaw = opts.capMat || 'urbanWallCap';
  const baseMat = style === 'low' && !baseMatRaw.includes('|') ? `${baseMatRaw}|solidWall` : baseMatRaw;
  const capMat = style === 'low' && !capMatRaw.includes('|') ? `${capMatRaw}|solidWall` : capMatRaw;
  const fenceMat = opts.fenceMat || 'urbanFenceIron';
  const subSegMax = opts.subSegMax ?? 8.0;
  const picketSpacing = opts.picketSpacing ?? 2.2;

  function nearGateOpening(x, z) {
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      const halfW = (g.main ? mainGateWidth : sideGateWidth) * 0.5 + 0.25;
      if (Math.hypot(x - g.x, z - g.z) < halfW) return true;
    }
    return false;
  }

  let segmentsBuilt = 0;
  let pillarsBuilt = 0;
  const runEndpoints = [];
  const wallSegments = [];

  function emitPillar(px, pz) {
    const gy = guard.sampleGroundY(px, pz);
    const pH = wallHeight + 0.18;
    tileSys.addGroundedBox(baseMat, px, gy, pz, pillarSize, pH, pillarSize, 0, skirtDepth, false);
    tileSys.addBox(capMat, px, gy + pH + 0.07, pz, pillarSize + 0.14, 0.14, pillarSize + 0.14, 0, false);
    pillarsBuilt++;
  }

  function emitWallSpan(x0, z0, x1, z1) {
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    if (segLen < 0.2) return;
    const dx = (x1 - x0) / segLen;
    const dz = (z1 - z0) / segLen;
    const rotY = Math.atan2(-dz, dx);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const y0 = guard.sampleGroundY(x0, z0);
    const y1 = guard.sampleGroundY(x1, z1);
    const yMin = Math.min(y0, y1);
    const yMid = (y0 + y1) * 0.5;
    const plunge = (yMid - yMin) + skirtDepth;

    tileSys.addGroundedBox(baseMat, mx, yMid, mz, segLen + 0.14, baseHeight, wallThick, rotY, plunge, false);
    tileSys.addBox(capMat, mx, yMid + baseHeight + 0.06, mz, segLen + 0.16, 0.12, wallThick + 0.10, rotY, false);

    if (style === 'fence' && wallHeight > baseHeight + 0.35) {
      const fenceH = wallHeight - baseHeight - 0.12;
      const fenceBot = yMid + baseHeight + 0.12;
      tileSys.addBox(fenceMat, mx, fenceBot + fenceH - 0.05, mz, segLen + 0.08, 0.08, 0.08, rotY, false);
      tileSys.addBox(fenceMat, mx, fenceBot + 0.12, mz, segLen + 0.08, 0.06, 0.06, rotY, false);
      const barCount = Math.max(2, Math.floor(segLen / picketSpacing));
      for (let bIdx = 1; bIdx < barCount; bIdx++) {
        const bt = bIdx / barCount;
        const bx = x0 + (x1 - x0) * bt;
        const bz = z0 + (z1 - z0) * bt;
        const by = y0 + (y1 - y0) * bt + baseHeight + 0.12;
        tileSys.addBox(fenceMat, bx, by + fenceH * 0.5, bz, 0.07, fenceH, 0.07, rotY, false);
      }
    } else if (style === 'ashlar') {
      tileSys.addBox(capMat, mx, yMid + baseHeight * 0.42, mz, segLen + 0.12, 0.10, wallThick + 0.08, rotY, false);
    }
    wallSegments.push({ x1: x0, z1: z0, x2: x1, z2: z1, halfThick: wallThick * 0.5, wallHeight });
    segmentsBuilt++;
  }

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLen < 1.2) continue;

    const steps = Math.max(1, Math.ceil(edgeLen / subSegMax));
    const dx = (b[0] - a[0]) / edgeLen;
    const dz = (b[1] - a[1]) / edgeLen;
    // rotY 使盒子局部 +X 沿 (dx, dz) 方向：世界 x = lx*cos + lz*sin, z = -lx*sin + lz*cos => cos=dx, -sin=dz => rotY = atan2(-dz, dx)
    const rotY = Math.atan2(-dz, dx);

    let inRun = false;
    let distSincePillar = 0;
    let lastEnd = null;

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = a[0] + (b[0] - a[0]) * t0;
      const z0 = a[1] + (b[1] - a[1]) * t0;
      const x1 = a[0] + (b[0] - a[0]) * t1;
      const z1 = a[1] + (b[1] - a[1]) * t1;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const segLen = Math.hypot(x1 - x0, z1 - z0);

      const blocked =
        nearGateOpening(mx, mz) ||
        nearGateOpening(x0, z0) ||
        nearGateOpening(x1, z1) ||
        !guard.isClearForWall(mx, mz, roadMargin, maxSlope) ||
        !guard.isClearForWall(x0, z0, roadMargin * 0.85, maxSlope) ||
        !guard.isClearForWall(x1, z1, roadMargin * 0.85, maxSlope);

      if (blocked) {
        if (inRun && lastEnd) {
          emitPillar(lastEnd[0], lastEnd[1]);
          runEndpoints.push([lastEnd[0], lastEnd[1]]);
          inRun = false;
          lastEnd = null;
          distSincePillar = 0;
        }
        continue;
      }

      if (!inRun) {
        emitPillar(x0, z0);
        runEndpoints.push([x0, z0]);
        inRun = true;
        distSincePillar = 0;
      }

      const y0 = guard.sampleGroundY(x0, z0);
      const y1 = guard.sampleGroundY(x1, z1);
      const yMin = Math.min(y0, y1);
      const yMid = (y0 + y1) * 0.5;
      const plunge = (yMid - yMin) + skirtDepth;

      // 实心墙基座（带下扎裙脚）
      tileSys.addGroundedBox(baseMat, mx, yMid, mz, segLen + 0.06, baseHeight, wallThick, rotY, plunge, false);
      // 压顶石盖板
      tileSys.addBox(capMat, mx, yMid + baseHeight + 0.06, mz, segLen + 0.08, 0.12, wallThick + 0.10, rotY, false);

      if (style === 'fence' && wallHeight > baseHeight + 0.35) {
        const fenceH = wallHeight - baseHeight - 0.12;
        const fenceBot = yMid + baseHeight + 0.12;
        // 上下两道横栏
        tileSys.addBox(fenceMat, mx, fenceBot + fenceH - 0.05, mz, segLen, 0.08, 0.08, rotY, false);
        tileSys.addBox(fenceMat, mx, fenceBot + 0.12, mz, segLen, 0.06, 0.06, rotY, false);
        // 铁艺竖向栅栏立杆（间距约 2.2m，全城 500+ 地块保持轻盈 60 FPS）
        const barCount = Math.max(2, Math.floor(segLen / picketSpacing));
        for (let bIdx = 1; bIdx < barCount; bIdx++) {
          const bt = bIdx / barCount;
          const bx = x0 + (x1 - x0) * bt;
          const bz = z0 + (z1 - z0) * bt;
          const by = y0 + (y1 - y0) * bt + baseHeight + 0.12;
          tileSys.addBox(fenceMat, bx, by + fenceH * 0.5, bz, 0.07, fenceH, 0.07, rotY, false);
        }
      } else if (style === 'ashlar') {
        // 政府大院尊贵石砌墙增加中腰线条浮雕带
        tileSys.addBox(capMat, mx, yMid + baseHeight * 0.42, mz, segLen + 0.06, 0.10, wallThick + 0.08, rotY, false);
      }

      wallSegments.push({ x1: x0, z1: z0, x2: x1, z2: z1, halfThick: wallThick * 0.5, wallHeight });
      segmentsBuilt++;
      distSincePillar += segLen;
      lastEnd = [x1, z1];

      if (distSincePillar >= pillarSpacing && s + 1 < steps) {
        emitPillar(x1, z1);
        distSincePillar = 0;
      }
    }

    if (inRun && lastEnd) {
      emitPillar(lastEnd[0], lastEnd[1]);
      runEndpoints.push([lastEnd[0], lastEnd[1]]);
    }
  }

  // 自动将围墙断口严密桥接至每座大门左右外门墩，消除门柱与围墙立柱间的 1~5m 悬浮空隙
  if (gates.length > 0 && runEndpoints.length > 0) {
    for (let gi = 0; gi < gates.length; gi++) {
      const g = gates[gi];
      if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
      const nLen = Math.hypot(g.nx || 0, g.nz || 1) || 1;
      const nx = (g.nx || 0) / nLen;
      const nz = (g.nz || 1) / nLen;
      const tx = -nz;
      const tz = nx;
      let gx = Number.isFinite(g._finalX) ? g._finalX : g.x;
      let gz = Number.isFinite(g._finalZ) ? g._finalZ : g.z;
      if (!Number.isFinite(g._finalX) && guard.roadClearance(gx, gz, 10) < 1.2) {
        gx -= nx * 1.8;
        gz -= nz * 1.8;
      }
      const gateHalf = (g.main ? mainGateWidth : sideGateWidth) * 0.5;
      for (const side of [-1, 1]) {
        const px = gx + tx * (side * gateHalf);
        const pz = gz + tz * (side * gateHalf);
        let best = null;
        let bestD = 9.5;
        for (let ei = 0; ei < runEndpoints.length; ei++) {
          const ep = runEndpoints[ei];
          const along = (ep[0] - gx) * (side * tx) + (ep[1] - gz) * (side * tz);
          const perp = Math.abs((ep[0] - gx) * nx + (ep[1] - gz) * nz);
          if (along < gateHalf - 0.5 || perp > 4.2) continue;
          const d = Math.hypot(ep[0] - px, ep[1] - pz);
          if (d > 0.25 && d < bestD) {
            bestD = d;
            best = ep;
          }
        }
        if (best) {
          const spanD = Math.hypot(best[0] - px, best[1] - pz);
          const steps = Math.max(2, Math.ceil(spanD / 2.0));
          let spanOk = true;
          for (let si = 0; si <= steps; si++) {
            const f = si / steps;
            const sx = px + (best[0] - px) * f;
            const sz = pz + (best[1] - pz) * f;
            if (
              guard.isInWater(sx, sz) ||
              guard.roadClearance(sx, sz, 12) < 0.65 ||
              guard.elevatedClearance(sx, sz, 14) < 3.5 ||
              !guard.isBuildingFree(sx, sz, 0.75)
            ) {
              spanOk = false;
              break;
            }
          }
          if (spanOk) {
            emitWallSpan(px, pz, best[0], best[1]);
          }
        }
      }
    }
  }

  return { segmentsBuilt, pillarsBuilt, wallSegments };
}

/* ============================================================================
 * 4. 5 种建筑风格实心 3D 门楼 / 岗亭 / 抬杆道闸系统
 * ============================================================================ */

export function buildCompoundGate(tileSys, guard, gate, style = 'residential', opts = {}) {
  if (!gate || !Number.isFinite(gate.x) || !Number.isFinite(gate.z)) return false;

  // 外法线 (nx, nz)，切线 (tx, tz) = (-nz, nx)
  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;

  const isMain = Boolean(gate.main);
  // 预先按门楼类型收集完整结构外轮廓探针（双门墩 + 侧岗亭四角 + 人行翼廊），任一构件压路则优先向地块内缩，绝不把门墩/保安亭放进车道！
  const gateFootprintProbes = (() => {
    if (style === 'park') {
      const hSpan = (isMain ? 9.5 : 6.8) * 0.5;
      return [[0, 0], [-hSpan - 0.5, 0], [hSpan + 0.5, 0], [-hSpan, 0.55], [hSpan, 0.55]];
    }
    if (style === 'hospital') {
      const hSpan = (isMain ? 12.5 : 9.0) * 0.5;
      return [
        [0, 0], [-hSpan - 0.7, 0], [hSpan + 0.7, 0], [-hSpan, 0.75], [hSpan, 0.75],
        [-(hSpan + 0.65) - 1.3, -2.15 + 1.15], [-(hSpan + 0.65) + 1.3, -2.15 + 1.15],
        [-(hSpan + 0.65) - 1.3, -2.15 - 1.15], [-(hSpan + 0.65) + 1.3, -2.15 - 1.15],
      ];
    }
    if (style === 'school') {
      const hSpan = (isMain ? 13.0 : 9.0) * 0.5;
      return [
        [0, 0], [-hSpan - 0.85, 0], [hSpan + 0.85, 0], [-hSpan, 0.85], [hSpan, 0.85],
        [-(hSpan + 0.65) - 1.3, -2.15 + 1.15], [-(hSpan + 0.65) + 1.3, -2.15 + 1.15],
        [-(hSpan + 0.65) - 1.3, -2.15 - 1.15], [-(hSpan + 0.65) + 1.3, -2.15 - 1.15],
      ];
    }
    if (style === 'gov') {
      const hSpan = (isMain ? 14.0 : 9.5) * 0.5;
      const pts = [[0, 0], [-hSpan - 1.0, 0], [hSpan + 1.0, 0], [-hSpan, 1.0], [hSpan, 1.0]];
      if (isMain) {
        for (const s of [-1, 1]) {
          const bu = s * (hSpan + 2.6);
          pts.push([bu - 1.5, -1.2 + 1.3], [bu + 1.5, -1.2 + 1.3], [bu - 1.5, -1.2 - 1.3], [bu + 1.5, -1.2 - 1.3]);
        }
      }
      return pts;
    }
    const hSpan = (isMain ? 11.0 : 7.8) * 0.5;
    const pts = [
      [0, 0], [-hSpan - 0.6, 0], [hSpan + 0.6, 0], [-hSpan, 0.65], [hSpan, 0.65],
      [-(hSpan + 0.55) - 1.3, -2.15 + 1.15], [-(hSpan + 0.55) + 1.3, -2.15 + 1.15],
      [-(hSpan + 0.55) - 1.3, -2.15 - 1.15], [-(hSpan + 0.55) + 1.3, -2.15 - 1.15],
    ];
    if (isMain) pts.push([hSpan + 2.55, 0], [hSpan + 2.55, 0.45]);
    return pts;
  })();

  const isGatePlacementClear = (candX, candZ) => {
    if (
      !isInsidePlinth(candX, candZ, PLINTH_WALL_MARGIN) ||
      guard.isInLandmark(candX, candZ) ||
      guard.isInWater(candX, candZ) ||
      guard.sampleSlope(candX, candZ) > 0.32 ||
      guard.elevatedClearance(candX, candZ, 16) < 4.0
    ) {
      return false;
    }
    for (let pi = 0; pi < gateFootprintProbes.length; pi++) {
      const [pu, pv] = gateFootprintProbes[pi];
      const wx = candX + tx * pu + nx * pv;
      const wz = candZ + tz * pu + nz * pv;
      if (
        !isInsidePlinth(wx, wz, PLINTH_WALL_MARGIN) ||
        guard.isInWater(wx, wz) ||
        guard.isInLandmark(wx, wz) ||
        guard.roadClearance(wx, wz, 14) < 0.55 ||
        guard.elevatedClearance(wx, wz, 14) < 3.6
      ) {
        return false;
      }
    }
    return true;
  };

  let gx = gate.x;
  let gz = gate.z;
  let gateFits = false;
  const insetCandidates = guard.roadClearance(gx, gz, 10) < 1.2 ? [1.8, 3.4, 5.0, 6.8] : [0, 1.8, 3.4, 5.0, 6.8];
  for (let ii = 0; ii < insetCandidates.length; ii++) {
    const d = insetCandidates[ii];
    const cx = gate.x - nx * d;
    const cz = gate.z - nz * d;
    if (isGatePlacementClear(cx, cz)) {
      gx = cx;
      gz = cz;
      gateFits = true;
      break;
    }
  }
  if (!gateFits) {
    return false;
  }

  gate._placedX = gx;
  gate._placedZ = gz;
  const gy = guard.sampleGroundY(gx, gz);
  const rotY = Math.atan2(-tz, tx); // 局部 +X 沿门宽切线方向，局部 +Z 朝向外法线方向
  const skirt = 0.65;

  // 局部坐标 -> 世界坐标辅助
  const toW = (u, v) => [gx + tx * u + nx * v, gz + tz * u + nz * v];

  if (style === 'park') {
    // 公园中式/现代园林入口牌坊门楼
    const span = isMain ? 9.5 : 6.8;
    const half = span * 0.5;
    const h = isMain ? 4.8 : 3.9;
    const [lx, lz] = toW(-half, 0);
    const [rx, rz] = toW(half, 0);
    // 须弥石墩 + 木柱
    tileSys.addGroundedBox('urbanWallBase', lx, gy, lz, 1.0, 1.1, 1.0, rotY, skirt, true);
    tileSys.addGroundedBox('urbanWallBase', rx, gy, rz, 1.0, 1.1, 1.0, rotY, skirt, true);
    tileSys.addCylinder('urbanParkWood', lx, gy + 1.05, lz, 0.24, 0.28, h - 1.05, 8);
    tileSys.addCylinder('urbanParkWood', rx, gy + 1.05, rz, 0.24, 0.28, h - 1.05, 8);
    // 横梁与歇山瓦顶挑檐
    tileSys.addBox('urbanParkWood', gx, gy + h - 0.2, gz, span + 1.4, 0.55, 0.72, rotY, true);
    tileSys.addBox('urbanGateArch', gx, gy + h + 0.28, gz, span * 0.55, 0.65, 0.45, rotY, true);
    tileSys.addPitchedRoof('urbanParkTile', gx, gy + h + 0.55, gz, span + 2.4, 2.3, 1.25, rotY, true);
    return true;
  }

  if (style === 'hospital') {
    // 医院洁净白石医疗大门 + 醒目红十字徽标 + 宽阔救护车通道 + 侧岗亭
    const span = isMain ? 12.5 : 9.0;
    const half = span * 0.5;
    const h = isMain ? 5.2 : 4.2;
    const [lx, lz] = toW(-half, 0);
    const [rx, rz] = toW(half, 0);

    tileSys.addGroundedBox('urbanHospitalWhite', lx, gy, lz, 1.35, h, 1.35, rotY, skirt, true);
    tileSys.addGroundedBox('urbanHospitalWhite', rx, gy, rz, 1.35, h, 1.35, rotY, skirt, true);
    tileSys.addBox('urbanWallCap', lx, gy + h + 0.12, lz, 1.55, 0.24, 1.55, rotY, false);
    tileSys.addBox('urbanWallCap', rx, gy + h + 0.12, rz, 1.55, 0.24, 1.55, rotY, false);

    // 医疗大门顶部横跨雨棚梁 + 中央立体红十字标志
    if (isMain) {
      tileSys.addBox('urbanHospitalWhite', gx, gy + h + 0.55, gz, span + 2.2, 0.85, 2.2, rotY, true);
      tileSys.addBox('urbanHospitalCross', gx, gy + h + 0.55, gz + nz * 1.14, 1.5, 0.42, 0.12, rotY, false);
      tileSys.addBox('urbanHospitalCross', gx, gy + h + 0.55, gz + nz * 1.14, 0.42, 1.5, 0.12, rotY, false);
      // 背面十字
      tileSys.addBox('urbanHospitalCross', gx, gy + h + 0.55, gz - nz * 1.14, 1.5, 0.42, 0.12, rotY, false);
      tileSys.addBox('urbanHospitalCross', gx, gy + h + 0.55, gz - nz * 1.14, 0.42, 1.5, 0.12, rotY, false);
    } else {
      // 侧门在主柱正面嵌红十字
      tileSys.addBox('urbanHospitalCross', lx + nx * 0.72, gy + h * 0.65, lz + nz * 0.72, 0.8, 0.24, 0.10, rotY, false);
      tileSys.addBox('urbanHospitalCross', lx + nx * 0.72, gy + h * 0.65, lz + nz * 0.72, 0.24, 0.8, 0.10, rotY, false);
    }

    // 左侧门墩后方侧置值班岗亭（完整让出中央救护车与双向车道，抬杆道闸统一由 WorldCollision 互动道闸池驱动）
    emitSideGuardBooth(tileSys, gy, toW, rotY, -(half + 0.65), -2.15, 'urbanHospitalWhite');
    return true;
  }

  if (style === 'school') {
    // 校园庄重双柱校门 + 宽体校名匾额横梁 + 侧置门卫室 + 阶梯门前广场
    const span = isMain ? 13.0 : 9.0;
    const half = span * 0.5;
    const h = isMain ? 5.4 : 4.2;
    const [lx, lz] = toW(-half, 0);
    const [rx, rz] = toW(half, 0);

    // 阶梯状花岗岩大门主墩
    tileSys.addGroundedBox('urbanGateArch', lx, gy, lz, 1.6, h, 1.5, rotY, skirt, true);
    tileSys.addGroundedBox('urbanGateArch', rx, gy, rz, 1.6, h, 1.5, rotY, skirt, true);
    tileSys.addBox('urbanGateAccent', lx, gy + h * 0.5, lz, 1.68, 0.35, 1.58, rotY, false);
    tileSys.addBox('urbanGateAccent', rx, gy + h * 0.5, rz, 1.68, 0.35, 1.58, rotY, false);
    tileSys.addBox('urbanWallCap', lx, gy + h + 0.16, lz, 1.85, 0.32, 1.75, rotY, true);
    tileSys.addBox('urbanWallCap', rx, gy + h + 0.16, rz, 1.85, 0.32, 1.75, rotY, true);

    if (isMain) {
      // 校名横梁雨棚 + 暗红/陶土装饰檐口
      tileSys.addBox('urbanGateArch', gx, gy + h + 0.52, gz, span + 2.6, 0.88, 2.4, rotY, true);
      tileSys.addBox('urbanGateAccent', gx, gy + h + 1.04, gz, span + 2.9, 0.24, 2.65, rotY, true);
    }
    emitSideGuardBooth(tileSys, gy, toW, rotY, -(half + 0.65), -2.15, 'urbanGateArch');
    return true;
  }

  if (style === 'gov') {
    // 政府机关礼仪大门：厚重石砌对称双门墩 + 双侧对称警卫室 + 威严石狮墩座
    const span = isMain ? 14.0 : 9.5;
    const half = span * 0.5;
    const h = isMain ? 4.8 : 3.8;
    const [lx, lz] = toW(-half, 0);
    const [rx, rz] = toW(half, 0);

    for (const [px, pz] of [[lx, lz], [rx, rz]]) {
      tileSys.addGroundedBox('urbanWallBase', px, gy, pz, 1.9, h, 1.9, rotY, skirt, true);
      tileSys.addBox('urbanWallCap', px, gy + h + 0.18, pz, 2.2, 0.36, 2.2, rotY, true);
      tileSys.addBox('urbanGateAccent', px, gy + h + 0.52, pz, 1.2, 0.36, 1.2, rotY, false);
    }
    if (isMain) {
      // 对称双警卫值班亭（内退 1.6m，贴靠双门墩外侧）
      for (const side of [-1, 1]) {
        const [bx, bz] = toW(side * (half + 2.6), -1.2);
        tileSys.addGroundedBox('urbanWallBase', bx, gy, bz, 3.0, 1.1, 2.6, rotY, skirt, true);
        tileSys.addBox('urbanGlassBooth', bx, gy + 1.95, bz, 2.7, 1.6, 2.3, rotY, false);
        tileSys.addBox('urbanWallCap', bx, gy + 2.95, bz, 3.6, 0.38, 3.2, rotY, true);
      }
    }
    // 互动抬杆道闸统一由 WorldCollision 驱动，绝不生成静态固定挡杆
    return true;
  }

  // 默认 style === 'residential'：现代住宅小区门楼 + 左侧门墩后置玻璃岗亭 + 右侧人行侧门（中央全宽畅通）
  const span = isMain ? 11.0 : 7.8;
  const half = span * 0.5;
  const h = isMain ? 4.6 : 3.6;
  const [lx, lz] = toW(-half, 0);
  const [rx, rz] = toW(half, 0);

  tileSys.addGroundedBox('urbanGateArch', lx, gy, lz, 1.15, h, 1.15, rotY, skirt, true);
  tileSys.addGroundedBox('urbanGateArch', rx, gy, rz, 1.15, h, 1.15, rotY, skirt, true);
  tileSys.addBox('urbanWallCap', lx, gy + h + 0.1, lz, 1.35, 0.2, 1.35, rotY, false);
  tileSys.addBox('urbanWallCap', rx, gy + h + 0.1, rz, 1.35, 0.2, 1.35, rotY, false);

  if (isMain) {
    // 主入口现代大挑檐门头雨棚 + 标识线脚
    tileSys.addBox('urbanGateArch', gx, gy + h + 0.36, gz, span + 2.2, 0.56, 2.6, rotY, true);
    tileSys.addBox('urbanGateAccent', gx, gy + h + 0.72, gz, span + 2.4, 0.20, 2.75, rotY, false);
    // 人行翼廊小立柱（位于右侧 +half 翼侧，与左侧 -half 门卫岗亭严格分居两侧零冲突）
    const [px, pz] = toW(half + 2.2, 0);
    tileSys.addGroundedBox('urbanWallBase', px, gy, pz, 0.65, h * 0.72, 0.65, rotY, skirt, false);
    const [pmx, pmz] = toW(half + 1.1, 0);
    tileSys.addBox('urbanCanopyWhite', pmx, gy + h * 0.72 + 0.16, pmz, 2.5, 0.24, 1.5, rotY, false);
  } else {
    // 侧门简洁横梁
    tileSys.addBox('urbanGateArch', gx, gy + h + 0.22, gz, span + 1.2, 0.40, 1.3, rotY, true);
  }

  // 保安岗亭退居左侧门墩内侧后方（u = -(half + 0.55), v = -2.15），中央车道 100% 畅通无遮挡
  emitSideGuardBooth(tileSys, gy, toW, rotY, -(half + 0.55), -2.15, 'urbanWallBase');
  return true;
}

function emitSideGuardBooth(tileSys, gy, toW, rotY, boothU, boothV, baseMat) {
  const [bx, bz] = toW(boothU, boothV);
  // 侧置门卫岗亭：底座 + 360° 玻璃环窗 + 悬挑平顶檐（绝不侵入中央车行门洞，也不与道闸杆穿插）
  tileSys.addGroundedBox(baseMat, bx, gy, bz, 2.05, 1.05, 1.85, rotY, 0.5, true);
  tileSys.addBox('urbanGlassBooth', bx, gy + 1.75, bz, 1.88, 1.35, 1.68, rotY, false);
  tileSys.addBox('urbanWallCap', bx, gy + 2.58, bz, 2.45, 0.24, 2.25, rotY, true);
}

/* ============================================================================
 * 5. 严格贴合 40m 地形对角三角网的实心铺装/草坪/跑道台地（带防浮侧裙边）
 * ============================================================================ */

export function buildTerrainPatch(tileSys, ring, yOffset = 0.08, skirtDepth = 0.45, matKey = 'urbanPlazaLight', mapCtx, opts = {}) {
  if (!ring || ring.length < 3 || !mapCtx || !mapCtx.terrain) return;
  const B = PLINTH_BOUNDS;
  const clipped = clipPolygonToRect(ring, {
    minX: B.minX + 6,
    maxX: B.maxX - 6,
    minZ: B.minZ + 6,
    maxZ: B.maxZ - 6,
  });
  if (clipped.length < 3) return;

  const { terrain } = mapCtx;
  const { minX, minZ, step, nx, nz } = terrain;
  const cellsX = nx - 1;
  const cellsZ = nz - 1;

  let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
  for (const [x, z] of clipped) {
    if (x < pMinX) pMinX = x;
    if (x > pMaxX) pMaxX = x;
    if (z < pMinZ) pMinZ = z;
    if (z > pMaxZ) pMaxZ = z;
  }

  const ix0 = Math.max(0, Math.floor((pMinX - minX) / step));
  const ix1 = Math.min(cellsX - 1, Math.floor((pMaxX - minX) / step));
  const iz0 = Math.max(0, Math.floor((pMinZ - minZ) / step));
  const iz1 = Math.min(cellsZ - 1, Math.floor((pMaxZ - minZ) / step));

  function emitPlanarSubPoly(poly, evalPlaneY) {
    if (!poly || poly.length < 3) return;
    const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try {
      tris = THREE.ShapeUtils.triangulateShape(contour, []);
    } catch {
      return;
    }
    for (const [ia, ib, ic] of tris) {
      const a = poly[ia], b = poly[ib], c = poly[ic];
      const ya = evalPlaneY(a[0], a[1]) + yOffset;
      const yb = evalPlaneY(b[0], b[1]) + yOffset;
      const yc = evalPlaneY(c[0], c[1]) + yOffset;
      tileSys.addUpwardTri(matKey, a[0], ya, a[1], b[0], yb, b[1], c[0], yc, c[1]);
    }
  }

  for (let iz = iz0; iz <= iz1; iz++) {
    const cz0 = Math.max(B.minZ, minZ + iz * step);
    const cz1 = Math.min(B.maxZ, minZ + (iz + 1) * step);
    if (cz1 - cz0 < 0.05) continue;

    for (let ix = ix0; ix <= ix1; ix++) {
      const cellIdx = iz * cellsX + ix;
      if (mapCtx.submergedSet && mapCtx.submergedSet[cellIdx] === 1) continue;

      const x0 = Math.max(B.minX, minX + ix * step);
      const x1 = Math.min(B.maxX, minX + (ix + 1) * step);
      if (x1 - x0 < 0.05) continue;

      const cellPoly = clipPolygonToRect(clipped, { minX: x0, maxX: x1, minZ: cz0, maxZ: cz1 });
      if (cellPoly.length < 3) continue;

      const h00 = mapCtx.sampleHeight(x0, cz0);
      const h10 = mapCtx.sampleHeight(x1, cz0);
      const h01 = mapCtx.sampleHeight(x0, cz1);
      const h11 = mapCtx.sampleHeight(x1, cz1);
      const invW = 1 / (x1 - x0);
      const invD = 1 / (cz1 - cz0);

      if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
        const polyA = clipPolygonByHalfPlane(cellPoly, (x, z) => (z - cz0) * invD - (x - x0) * invW);
        emitPlanarSubPoly(polyA, (px, pz) => {
          const u = (px - x0) * invW;
          const v = (pz - cz0) * invD;
          return h00 + (h01 - h00) * v + (h11 - h01) * u;
        });
        const polyB = clipPolygonByHalfPlane(cellPoly, (x, z) => (x - x0) * invW - (z - cz0) * invD);
        emitPlanarSubPoly(polyB, (px, pz) => {
          const u = (px - x0) * invW;
          const v = (pz - cz0) * invD;
          return h00 + (h10 - h00) * u + (h11 - h10) * v;
        });
      } else {
        const polyA = clipPolygonByHalfPlane(cellPoly, (x, z) => 1 - (x - x0) * invW - (z - cz0) * invD);
        emitPlanarSubPoly(polyA, (px, pz) => {
          const u = (px - x0) * invW;
          const v = (pz - cz0) * invD;
          return h00 + (h10 - h00) * u + (h01 - h00) * v;
        });
        const polyB = clipPolygonByHalfPlane(cellPoly, (x, z) => (x - x0) * invW + (z - cz0) * invD - 1);
        emitPlanarSubPoly(polyB, (px, pz) => {
          const u = (px - x0) * invW;
          const v = (pz - cz0) * invD;
          return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
        });
      }
    }
  }

  // 外周实心侧裙边（彻底杜绝任意高差处薄片悬空）
  if (skirtDepth > 0.02) {
    const skirtMat = opts.skirtMat || matKey;
    // 确保外环俯视逆时针，以使侧面法线严格朝外
    let sArea = 0;
    for (let i = 0; i < clipped.length; i++) {
      const a = clipped[i];
      const b = clipped[(i + 1) % clipped.length];
      sArea += a[0] * b[1] - b[0] * a[1];
    }
    const outer = sArea > 0 ? [...clipped].reverse() : clipped;

    for (let i = 0; i < outer.length; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % outer.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.2) continue;
      const segs = Math.max(1, Math.ceil(len / 12));
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const x0 = a[0] + (b[0] - a[0]) * t0;
        const z0 = a[1] + (b[1] - a[1]) * t0;
        const x1 = a[0] + (b[0] - a[0]) * t1;
        const z1 = a[1] + (b[1] - a[1]) * t1;
        const y0 = mapCtx.sampleHeight(x0, z0);
        const y1 = mapCtx.sampleHeight(x1, z1);
        tileSys.addQuad(
          skirtMat,
          [x0, y0 - skirtDepth, z0],
          [x1, y1 - skirtDepth, z1],
          [x1, y1 + yOffset, z1],
          [x0, y0 + yOffset, z0]
        );
      }
    }
  }
}

/**
 * 便捷定向矩形铺装（常用于球场、操场、广场、停车区、门前铺装）
 */
export function buildOrientedGroundRect(tileSys, cx, cz, w, d, rotY, yOffset, skirtDepth, matKey, mapCtx, opts = {}) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const corners = [
    [-hw, -hd],
    [-hw, hd],
    [hw, hd],
    [hw, -hd],
  ].map(([lx, lz]) => [cx + lx * c + lz * s, cz - lx * s + lz * c]);
  buildTerrainPatch(tileSys, corners, yOffset, skirtDepth, matKey, mapCtx, opts);
}

function clipPolygonByHalfPlane(poly, evalFn) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  const eps = -1e-7;
  let prev = poly[poly.length - 1];
  let prevVal = evalFn(prev[0], prev[1]);
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const currVal = evalFn(curr[0], curr[1]);
    const prevIn = prevVal >= eps;
    const currIn = currVal >= eps;
    if (currIn) {
      if (!prevIn) {
        const denom = prevVal - currVal;
        const t = Math.abs(denom) > 1e-12 ? prevVal / denom : 0;
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      }
      out.push(curr);
    } else if (prevIn) {
      const denom = prevVal - currVal;
      const t = Math.abs(denom) > 1e-12 ? prevVal / denom : 0;
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
    }
    prev = curr;
    prevVal = currVal;
  }
  const deduped = [];
  for (const p of out) {
    const last = deduped[deduped.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.03) deduped.push(p);
  }
  if (deduped.length > 1) {
    const f = deduped[0], l = deduped[deduped.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.03) deduped.pop();
  }
  return deduped;
}

/* ============================================================================
 * 6. 写实 Alpha-Cutout 植物真叶簇树木系统（香樟 / 柳州大榕树 / 洋紫荆 / 南亚棕榈）
 *    - 512×512 高清植物手绘 Alpha-Cutout 叶簇/花簇/羽状棕榈叶/树皮肌理 CanvasTexture
 *    - 多片弧面交错叶簇冠层（彻底告别多面体圆球）+ 烘焙顶点色 AO + 球面融合法线
 *    - 零额外 Draw Call，完美同步 Clay 白膜 ↔ Toon 写实双态与树叶镂空投影
 * ============================================================================ */

function createBotanicalRng(seed = 42019) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeCanvasTexture(canvas, wrapRepeat = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/**
 * 从写实彩色贴图派生干净的建筑白膜（Clay）贴图：保留 100% 相同 Alpha 镂空轮廓，
 * 色彩转为纯净低饱和暖石膏灰调，杜绝白膜模式出现杂色或塑料块感。
 */
function deriveClayVariantCanvas(srcCanvas, lift = 0.42, baseBias = 132) {
  const dst = document.createElement('canvas');
  dst.width = srcCanvas.width;
  dst.height = srcCanvas.height;
  const ctx = dst.getContext('2d');
  if (!ctx) return dst;
  ctx.drawImage(srcCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, dst.width, dst.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 4) continue;
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(115, Math.min(246, Math.round(lum * lift + baseBias)));
    d[i] = v;
    d[i + 1] = Math.max(0, v - 2);
    d[i + 2] = Math.max(0, v - 6);
  }
  ctx.putImageData(img, 0, 0);
  return dst;
}

function drawOvalLeaf(ctx, x, y, len, wid, angle, fillStyle, veinStyle, highlightStyle, opts = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.beginPath();
  ctx.moveTo(-len * 0.46, 0);
  ctx.bezierCurveTo(-len * 0.22, -wid * 0.74, len * 0.20, -wid * 0.66, len * 0.54, 0);
  ctx.bezierCurveTo(len * 0.20, wid * 0.66, -len * 0.22, wid * 0.74, -len * 0.46, 0);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  // 硬边二分赛璐珞暗部（美漫强明暗切分）
  if (opts && opts.celShadow) {
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(-len * 0.50, 0);
    ctx.lineTo(len * 0.56, 0);
    ctx.lineTo(len * 0.56, wid * 0.85);
    ctx.lineTo(-len * 0.50, wid * 0.85);
    ctx.closePath();
    ctx.fillStyle = opts.celShadow;
    ctx.fill();
    ctx.restore();
  }

  // 锐利漫画高光笔触（Posca 马克笔风格短划线）
  if (highlightStyle) {
    ctx.beginPath();
    ctx.moveTo(-len * 0.18, -wid * 0.16);
    ctx.quadraticCurveTo(len * 0.08, -wid * 0.44, len * 0.34, -wid * 0.14);
    ctx.quadraticCurveTo(len * 0.10, -wid * 0.22, -len * 0.18, -wid * 0.16);
    ctx.closePath();
    ctx.fillStyle = highlightStyle;
    ctx.fill();
  }

  if (veinStyle) {
    ctx.beginPath();
    ctx.moveTo(-len * 0.40, 0);
    ctx.lineTo(len * 0.44, 0);
    ctx.strokeStyle = veinStyle;
    ctx.lineWidth = Math.max(1.6, wid * 0.085);
    ctx.stroke();
  }

  // 粗黑/深墨靛漫画勾线轮廓
  if (opts && opts.inkColor) {
    ctx.beginPath();
    ctx.moveTo(-len * 0.46, 0);
    ctx.bezierCurveTo(-len * 0.22, -wid * 0.74, len * 0.20, -wid * 0.66, len * 0.54, 0);
    ctx.bezierCurveTo(len * 0.20, wid * 0.66, -len * 0.22, wid * 0.74, -len * 0.46, 0);
    ctx.closePath();
    ctx.strokeStyle = opts.inkColor;
    ctx.lineWidth = opts.inkWidth ?? 3.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

function drawBauhiniaHeartLeaf(ctx, x, y, size, angle, fillStyle, veinStyle, opts = null) {
  // 潮酷美漫洋紫荆心形双裂叶（硬边赛璐珞 + 粗墨勾线 + 亮绿高光点缀）
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const traceHeart = () => {
    ctx.beginPath();
    ctx.moveTo(0, size * 0.18);
    ctx.bezierCurveTo(-size * 0.64, size * 0.24, -size * 0.90, -size * 0.36, -size * 0.34, -size * 0.74);
    ctx.bezierCurveTo(-size * 0.14, -size * 0.86, -size * 0.04, -size * 0.54, 0, -size * 0.38);
    ctx.bezierCurveTo(size * 0.04, -size * 0.54, size * 0.14, -size * 0.86, size * 0.34, -size * 0.74);
    ctx.bezierCurveTo(size * 0.90, -size * 0.36, size * 0.64, size * 0.24, 0, size * 0.18);
    ctx.closePath();
  };

  traceHeart();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  if (opts && opts.celShadow) {
    ctx.save();
    traceHeart();
    ctx.clip();
    ctx.fillStyle = opts.celShadow;
    ctx.fillRect(0, -size, size, size * 1.4);
    ctx.restore();
  }

  if (opts && opts.highlight) {
    ctx.beginPath();
    ctx.ellipse(-size * 0.30, -size * 0.40, size * 0.15, size * 0.07, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = opts.highlight;
    ctx.fill();
  }

  if (veinStyle) {
    ctx.strokeStyle = veinStyle;
    ctx.lineWidth = Math.max(1.6, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.15);
    ctx.lineTo(-size * 0.28, -size * 0.48);
    ctx.moveTo(0, size * 0.15);
    ctx.lineTo(size * 0.28, -size * 0.48);
    ctx.stroke();
  }

  if (opts && opts.inkColor) {
    traceHeart();
    ctx.strokeStyle = opts.inkColor;
    ctx.lineWidth = opts.inkWidth ?? 3.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

function drawBauhiniaBlossom(ctx, x, y, radius, angle, mainColor, accentColor, edgeColor, inkColor = '#3d1832') {
  // 潮酷美漫 5 瓣洋紫荆花朵（硬边撞色花瓣 + 锐利深梅紫漫画勾线 #3d1832 + 高光花蕊）
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const petalCount = 5;
  for (let p = 0; p < petalCount; p++) {
    const a = (p / petalCount) * Math.PI * 2 - Math.PI * 0.5;
    ctx.save();
    ctx.rotate(a);

    const pLen = radius * (p === 0 ? 1.14 : 0.98);
    const pWid = radius * (p === 0 ? 0.44 : 0.40);

    const tracePetal = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-pWid, -pLen * 0.26, -pWid * 0.98, -pLen * 0.80, 0, -pLen);
      ctx.bezierCurveTo(pWid * 0.98, -pLen * 0.80, pWid, -pLen * 0.26, 0, 0);
      ctx.closePath();
    };

    // 硬边二分赛璐珞花瓣填色
    tracePetal();
    ctx.fillStyle = p === 0 ? accentColor : mainColor;
    ctx.fill();

    // 亮白/浅粉尖端硬边高光块
    ctx.save();
    tracePetal();
    ctx.clip();
    ctx.beginPath();
    ctx.arc(0, -pLen * 0.84, pWid * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = edgeColor;
    ctx.fill();
    ctx.restore();

    // 漫画中心短墨线笔触
    ctx.beginPath();
    ctx.moveTo(0, -pLen * 0.14);
    ctx.lineTo(0, -pLen * 0.54);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.5, radius * 0.06);
    ctx.lineCap = 'round';
    ctx.stroke();

    // 锐利深梅紫漫画外轮廓
    tracePetal();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(2.6, radius * 0.10);
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.restore();
  }

  // 鲜明漫画亮黄白花蕊 + 墨线外圈
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6b8';
  ctx.fill();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  ctx.restore();
}

function buildBroadleafTexturePair() {
  const size = 512;
  const surf = createScaledCanvas2D(size, size);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.clearRect(0, 0, size, size);
  const rng = createBotanicalRng(81023);
  const cx = size * 0.5;
  const cy = size * 0.51;

  // 日式新海诚「三渲二」清雅柔和春日植翠叶团（柔雅鼠尾草/翡翠春绿 + 暖阳奶油嫩绿高光，零刺眼荧光毒绿）
  // 1. 底层通透冷青鼠尾草底影（#326a62 / #387268 / #2d625c，通透清凉不发黑）
  const baseShadowCols = ['#326a62', '#387268', '#2d625c'];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.34;
    const rad = 24 + rng() * 116;
    const lx = cx + Math.cos(a) * rad * (0.95 + 0.14 * Math.sin(a * 3));
    const ly = cy + 10 + Math.sin(a) * rad * (0.90 + 0.12 * Math.cos(a * 2));
    const len = 76 + rng() * 34;
    const wid = len * (0.64 + rng() * 0.12);
    drawOvalLeaf(ctx, lx, ly, len, wid, a + (rng() - 0.5) * 0.75, baseShadowCols[i % baseShadowCols.length], null, null);
  }

  // 2. 中层清雅春日森绿/翡翠叶团（#509866 / #5ca46e / #488e62 / #66ac74）
  const midCols = ['#509866', '#5ca46e', '#488e62', '#66ac74'];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + (rng() - 0.5) * 0.30;
    const lobe = 0.86 + 0.20 * Math.sin(a * 3 + 0.7) + 0.10 * Math.cos(a * 5);
    const rad = (44 + rng() * 124) * lobe;
    const lx = cx + Math.cos(a) * rad;
    const ly = cy + Math.sin(a) * rad * 0.94;
    if (lx < 46 || lx > size - 46 || ly < 46 || ly > size - 46) continue;
    const len = 64 + rng() * 28;
    const wid = len * (0.62 + rng() * 0.12);
    drawOvalLeaf(ctx, lx, ly, len, wid, a + (rng() - 0.5) * 0.65, midCols[i % midCols.length], null, '#92ca84');
  }

  // 3. 顶层暖阳奶油春绿受光叶团（#8cc278 / #9ccc86 / #82ba72，柔和日光高光）
  const sunCols = ['#8cc278', '#9ccc86', '#82ba72'];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + (rng() - 0.5) * 0.34;
    const rad = 28 + rng() * 124;
    const lx = cx + Math.cos(a) * rad;
    const ly = cy - 18 + Math.sin(a) * rad * 0.86;
    if (lx < 44 || lx > size - 44 || ly < 44 || ly > size - 44) continue;
    const len = 54 + rng() * 24;
    const wid = len * (0.60 + rng() * 0.12);
    drawOvalLeaf(ctx, lx, ly, len, wid, a + (rng() - 0.5) * 0.60, sunCols[i % sunCols.length], null, '#d4e8ac');
  }

  const clayCanvas = deriveClayVariantCanvas(canvas, 0.22, 180);
  return {
    toon: finalizeCanvasTexture(canvas, false),
    clay: finalizeCanvasTexture(clayCanvas, false),
  };
}

function buildBauhiniaTexturePair(variant = 'primary') {
  const size = 512;
  const surf = createScaledCanvas2D(size, size);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.clearRect(0, 0, size, size);
  const seed = variant === 'blush' ? 91207 : variant === 'magenta' ? 91831 : 90511;
  const rng = createBotanicalRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.51;

  // 1. 柔和清透春绿心形底叶（无黑粗描边，托起轻盈柔粉珍珠白花云）
  const leafFill = variant === 'blush' ? '#6fa874' : variant === 'magenta' ? '#528c66' : '#629c6e';
  const leafHighlight = '#98ca8c';
  const leafCount = variant === 'blush' ? 16 : variant === 'magenta' ? 20 : 18;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2 + (rng() - 0.5) * 0.36;
    const rad = 32 + rng() * 124;
    const lx = cx + Math.cos(a) * rad;
    const ly = cy + 6 + Math.sin(a) * rad * 0.92;
    if (lx < 48 || lx > size - 48 || ly < 48 || ly > size - 48) continue;
    const lSize = 42 + rng() * 22;
    drawBauhiniaHeartLeaf(
      ctx, lx, ly, lSize,
      a + Math.PI * 0.5 + (rng() - 0.5) * 0.65,
      leafFill,
      null,
      { highlight: leafHighlight }
    );
  }

  // 2. 柔和丰盈洋紫荆明媚柔粉白花团（轻盈粉樱 → 珍珠白，水彩圆润瓣影，零死黑勾线）
  const petalPalettes =
    variant === 'blush'
      ? [
          ['#ffd6ea', '#f8b2d6', '#fff7fb'],
          ['#ffe6f3', '#fbc4e0', '#ffffff'],
          ['#fceef5', '#fabcd9', '#ffffff'],
        ]
      : variant === 'magenta'
        ? [
            ['#f09ec8', '#df84b8', '#ffddf0'],
            ['#f6aed2', '#e68ec0', '#ffe8f4'],
            ['#fab8da', '#eb96c6', '#fff2f8'],
          ]
        : [
            ['#fab6d8', '#ec98c4', '#ffe8f3'],
            ['#ffcce6', '#f6a8d0', '#fff6fa'],
            ['#ffe6f3', '#fab6d8', '#ffffff'],
            ['#fcc0df', '#ee9ec9', '#fff8fb'],
          ];

  const drawSoftBlossom = (bx, by, radius, angle, mainC, accC, edgeC) => {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angle);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 - Math.PI * 0.5;
      ctx.save();
      ctx.rotate(a);
      const pLen = radius * (p === 0 ? 1.12 : 1.0);
      const pWid = radius * 0.48;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-pWid, -pLen * 0.24, -pWid * 1.02, -pLen * 0.82, 0, -pLen);
      ctx.bezierCurveTo(pWid * 1.02, -pLen * 0.82, pWid, -pLen * 0.24, 0, 0);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, -pLen);
      grad.addColorStop(0, p === 0 ? accC : mainC);
      grad.addColorStop(0.68, mainC);
      grad.addColorStop(1, edgeC);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8dc';
    ctx.fill();
    ctx.restore();
  };

  const blossomCount = variant === 'blush' ? 32 : variant === 'magenta' ? 30 : 34;
  for (let i = 0; i < blossomCount; i++) {
    const a = (i / blossomCount) * Math.PI * 2 + (rng() - 0.5) * 0.38;
    const lobe = 0.86 + 0.18 * Math.cos(a * 3 + seed * 0.01);
    const rad = (18 + rng() * 136) * lobe;
    const bx = cx + Math.cos(a) * rad;
    const by = cy - 4 + Math.sin(a) * rad * 0.92;
    if (bx < 46 || bx > size - 46 || by < 46 || by > size - 46) continue;
    const r = 28 + rng() * 18;
    const [mainC, accC, edgeC] = petalPalettes[i % petalPalettes.length];
    drawSoftBlossom(bx, by, r, rng() * Math.PI * 2, mainC, accC, edgeC);
  }

  const clayCanvas = deriveClayVariantCanvas(canvas, 0.20, 184);
  return {
    toon: finalizeCanvasTexture(canvas, false),
    clay: finalizeCanvasTexture(clayCanvas, false),
  };
}

function buildPalmFrondTexturePair() {
  const size = 512;
  const surf = createScaledCanvas2D(size, size);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  ctx.clearRect(0, 0, size, size);
  const rng = createBotanicalRng(73319);
  const cx = size * 0.5;
  const yBase = size - 16;
  const yTip = 18;
  const span = yBase - yTip;

  // 1. 柔和清雅棕榈叶轴（无黑描边）
  ctx.beginPath();
  ctx.moveTo(cx - 8, yBase);
  ctx.lineTo(cx + 8, yBase);
  ctx.lineTo(cx + 3, yTip);
  ctx.lineTo(cx - 3, yTip);
  ctx.closePath();
  ctx.fillStyle = '#76b26c';
  ctx.fill();

  // 2. 24 对清雅春日绿羽状小叶（底影 #447e60 → 中绿 #64a266 → 受光柔嫩绿 #96c678）
  const pairs = 24;
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.5) / pairs;
    const y0 = yBase - (0.06 + t * 0.90) * span;
    const envelope = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const bladeLen = (54 + 178 * envelope) * (0.94 + rng() * 0.12);
    const bladeWid = 14 + 8 * envelope;
    const sweepUp = (26 + 44 * t) * (bladeLen / 180);

    for (const side of [-1, 1]) {
      const tipX = cx + side * bladeLen;
      const tipY = y0 - sweepUp + (rng() - 0.5) * 6;
      const midX = cx + side * bladeLen * 0.52;
      const midY = y0 - sweepUp * 0.62;

      ctx.beginPath();
      ctx.moveTo(cx + side * 2, y0 + bladeWid * 0.34);
      ctx.quadraticCurveTo(midX, midY - bladeWid * 0.56, tipX, tipY);
      ctx.quadraticCurveTo(midX, midY + bladeWid * 0.58, cx + side * 2, y0 - bladeWid * 0.22);
      ctx.closePath();
      ctx.fillStyle = t > 0.55 ? '#96c678' : t > 0.25 ? '#64a266' : '#447e60';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx + side * 14, y0 - 2);
      ctx.quadraticCurveTo(midX, midY - 3, tipX - side * 12, tipY + 2);
      ctx.strokeStyle = t > 0.45 ? '#c4e09a' : '#8ec07a';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  drawOvalLeaf(ctx, cx, yTip + 16, 36, 12, -Math.PI * 0.5, '#96c678', null, '#cde6a4');

  const clayCanvas = deriveClayVariantCanvas(canvas, 0.22, 180);
  return {
    toon: finalizeCanvasTexture(canvas, false),
    clay: finalizeCanvasTexture(clayCanvas, false),
  };
}

function buildBarkTexturePair() {
  const size = 256;
  const surf = createScaledCanvas2D(size, size);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  const rng = createBotanicalRng(61409);

  // 柔和温暖风格化原木树皮（暖杉棕，无黑墨粗排线）
  ctx.fillStyle = '#7e634e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const w = 6 + rng() * 14;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(98, 74, 58, 0.42)' : 'rgba(154, 124, 98, 0.36)';
    ctx.fillRect(x, 0, w, size);
  }

  ctx.strokeStyle = 'rgba(72, 54, 42, 0.38)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 54; i++) {
    const x = rng() * size;
    const y0 = rng() * size;
    const len = 30 + rng() * 96;
    ctx.lineWidth = 1.4 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 5, y0 + len * 0.5, x + (rng() - 0.5) * 3, y0 + len);
    ctx.stroke();
  }

  const clayCanvas = deriveClayVariantCanvas(canvas, 0.22, 178);
  return {
    toon: finalizeCanvasTexture(canvas, true),
    clay: finalizeCanvasTexture(clayCanvas, true),
  };
}

let _cachedBotanicalTextures = null;
const _botanicalReadyListeners = new Set();

export const BOTANICAL_WIND_UNIFORMS = {
  uWindTime: { value: 0.0 },
  uWindAmp: { value: 1.0 },
  uNightDarken: { value: 0.0 },
  uFallbackSunDir: { value: new THREE.Vector3(-0.64, 0.45, 0.62).normalize() },
};

let _windElapsedAccum = 0.0;

/**
 * 显式同步植物昼夜氛围（若已绑定 materialLib.pbrUniforms 则随引擎自动同步，此接口供无 materialLib 或手动测试使用）
 */
export function setBotanicalTimeOfDay(tod = 'day') {
  BOTANICAL_WIND_UNIFORMS.uNightDarken.value =
    tod === 'night' ? 1.0 : tod === 'sunset' ? 0.26 : 0.0;
}

/**
 * 每帧推进全城乔木与洋紫荆微风轻摇相位（零 GC，由 BauhiniaBlossomLayer.update 自动驱动）
 */
export function updateBotanicalWind(dt = 0.016, elapsed) {
  if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
    _windElapsedAccum = elapsed;
  } else if (typeof dt === 'number' && Number.isFinite(dt)) {
    _windElapsedAccum += Math.max(0, Math.min(dt, 0.1));
  }
  BOTANICAL_WIND_UNIFORMS.uWindTime.value = _windElapsedAccum;
}

/**
 * 订阅真实摄影级 .webp 植物贴图异步加载完成事件（加载完毕自动刷新所有乔木/棕榈/洋紫荆材质与阴影深度材质）
 */
export function onBotanicalTexturesReady(listener) {
  if (typeof listener !== 'function') return () => {};
  _botanicalReadyListeners.add(listener);
  return () => _botanicalReadyListeners.delete(listener);
}

function notifyBotanicalTexturesUpdated() {
  for (const fn of _botanicalReadyListeners) {
    try {
      fn(_cachedBotanicalTextures);
    } catch {
      // ignore listener errors
    }
  }
}

/**
 * 从真实摄影级 leaves-broad.webp / leaves-palm.webp / bark.webp 图像派生干净的建筑白膜 (Clay) 贴图
 */
function deriveClayTextureFromImage(img, wrapRepeat = false, lift = 0.24, baseBias = 178) {
  if (typeof document === 'undefined' || !img) return null;
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  if (!(rawW > 0 && rawH > 0)) return null;
  const { width: w, height: h } = getScaledTextureDims(rawW, rawH);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 4) continue;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = Math.max(132, Math.min(244, Math.round(lum * lift + baseBias)));
      d[i] = v;
      d[i + 1] = Math.max(0, v - 2);
      d[i + 2] = Math.max(0, v - 5);
    }
    ctx.putImageData(imgData, 0, 0);
    return finalizeCanvasTexture(canvas, wrapRepeat);
  } catch {
    return null;
  }
}

/**
 * 基于真实摄影级 leaves-broad.webp 轮廓与微光影，派生明媚柔粉紫柳州洋紫荆实景花叶簇贴图
 * 100% 保留摄影级 Alpha 镂空叶脉边缘，外层花簇呈柔美粉紫/浅樱白，深处穿插约 24% 自然南国绿叶。
 */
function deriveBauhiniaPhotoTextureFromImage(img, variant = 'primary') {
  if (typeof document === 'undefined' || !img) return null;
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  if (!(rawW > 0 && rawH > 0)) return null;
  const { width: w, height: h } = getScaledTextureDims(rawW, rawH);

  const palettes = {
    primary: {
      deep: [184, 108, 158],
      mid: [236, 168, 208],
      bright: [252, 224, 240],
      leafThresh: 0.26,
    },
    blush: {
      deep: [204, 138, 180],
      mid: [246, 198, 226],
      bright: [255, 242, 248],
      leafThresh: 0.20,
    },
    magenta: {
      deep: [162, 84, 142],
      mid: [218, 132, 186],
      bright: [244, 190, 224],
      leafThresh: 0.29,
    },
  };
  const pal = palettes[variant] || palettes.primary;
  const phaseShift = variant === 'blush' ? 1.7 : variant === 'magenta' ? 3.4 : 0.0;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    for (let y = 0; y < h; y++) {
      const ny = y * 0.036;
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        const o = rowOff + x * 4;
        const a = d[o + 3];
        if (a < 6) continue;

        const r = d[o];
        const g = d[o + 1];
        const b = d[o + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 138.0;
        const t = Math.max(0, Math.min(1, lum));

        // 有机花团/绿叶穿插遮罩（保留真实叶片暗部作为点缀绿叶，外亮叶簇转为盛放柔粉紫花海）
        const nx = x * 0.038;
        const patch = 0.5 + 0.5 * Math.sin(nx + Math.cos(ny + phaseShift) * 1.6) * Math.cos(ny * 1.15 - Math.sin(nx * 0.85) * 1.4);
        const blossomScore = t * 0.62 + patch * 0.38;

        if (blossomScore < pal.leafThresh) {
          // 保留自然南国柔翠绿叶（柔和提亮防止发黑）
          const gt = Math.max(0, Math.min(1, t * 1.15));
          d[o] = Math.round(58 + gt * 46);
          d[o + 1] = Math.round(98 + gt * 58);
          d[o + 2] = Math.round(62 + gt * 34);
        } else {
          // 柔粉紫花瓣渐变（deep -> mid -> bright）
          const bt = Math.max(0, Math.min(1, (blossomScore - pal.leafThresh) / (1.0 - pal.leafThresh)));
          let fr, fg, fb;
          if (bt < 0.55) {
            const k = bt / 0.55;
            fr = pal.deep[0] + (pal.mid[0] - pal.deep[0]) * k;
            fg = pal.deep[1] + (pal.mid[1] - pal.deep[1]) * k;
            fb = pal.deep[2] + (pal.mid[2] - pal.deep[2]) * k;
          } else {
            const k = (bt - 0.55) / 0.45;
            fr = pal.mid[0] + (pal.bright[0] - pal.mid[0]) * k;
            fg = pal.mid[1] + (pal.bright[1] - pal.mid[1]) * k;
            fb = pal.mid[2] + (pal.bright[2] - pal.mid[2]) * k;
          }
          d[o] = Math.min(255, Math.round(fr));
          d[o + 1] = Math.min(255, Math.round(fg));
          d[o + 2] = Math.min(255, Math.round(fb));
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return finalizeCanvasTexture(canvas, false);
  } catch {
    return null;
  }
}

/**
 * 为树木树冠材质注入：
 * 1) 顶点微风轻摇（基于世界实例坐标的有机相位，纯白膜模式自动静止）；
 * 2) 片元法线向上柔化融合（避免 DoubleSide 交叉叶卡产生生硬纸片明暗断层）；
 * 3) 日式「三渲二」晴昼饱和亮绿顶冠 + 深青蓝冷影底面；
 * 4) 蓝调夜景深墨绿靛蓝森林剪影（自动绑定 materialLib.pbrUniforms.uNightFactor / uNightGlow，1:1 复刻马鞍山前景树林夜景），纯白膜模式下 100% 跳过。
 */
export function applyFoliageWindAndNormalSoftening(material, opts = {}) {
  if (!material) return material;
  const swayAmp = Number.isFinite(opts.swayAmp) ? opts.swayAmp : 0.13;
  const normalUpBias = Number.isFinite(opts.normalUpBias) ? opts.normalUpBias : 0.30;
  const celBoost = opts.celBoost !== false;
  const rawNightTint =
    Array.isArray(opts.nightTint) && opts.nightTint.length === 3
      ? opts.nightTint
      : [0.32, 0.44, 0.56];
  // 抬升月光夜色下限（绿叶取诗意月光深青 [0.32, 0.44, 0.56]，洋紫荆取柔和月光薰衣草粉 [0.52, 0.44, 0.64]），彻底杜绝夜景死黑剪影
  const isBlossomTint = rawNightTint[0] >= rawNightTint[1] * 0.86 && rawNightTint[2] > rawNightTint[1];
  const floorTint = celBoost
    ? (isBlossomTint ? [0.52, 0.44, 0.64] : [0.32, 0.44, 0.56])
    : [0.28, 0.32, 0.42];
  const nightTint = [
    Math.max(rawNightTint[0], floorTint[0]),
    Math.max(rawNightTint[1], floorTint[1]),
    Math.max(rawNightTint[2], floorTint[2]),
  ];
  const nightEmissive = celBoost
    ? (isBlossomTint ? [0.22, 0.18, 0.28] : [0.12, 0.17, 0.22])
    : [0.0, 0.0, 0.0];
  const materialLib = opts.materialLib || null;
  const ntKey = nightTint.map((v) => Math.round(v * 100)).join('_');
  const cacheTag = `anime_foliage_v5_${Math.round(swayAmp * 100)}_${Math.round(normalUpBias * 100)}_${celBoost ? 1 : 0}_${ntKey}`;

  material.customProgramCacheKey = () => cacheTag;
  material.onBeforeCompile = (shader) => {
    const pbrU = materialLib && materialLib.pbrUniforms ? materialLib.pbrUniforms : null;
    shader.uniforms.uWindTime = BOTANICAL_WIND_UNIFORMS.uWindTime;
    shader.uniforms.uWindAmp = BOTANICAL_WIND_UNIFORMS.uWindAmp;
    shader.uniforms.uBotanicalNightFactor = pbrU && pbrU.uNightFactor ? pbrU.uNightFactor : BOTANICAL_WIND_UNIFORMS.uNightDarken;
    shader.uniforms.uBotanicalNightGlow = pbrU && pbrU.uNightGlow ? pbrU.uNightGlow : BOTANICAL_WIND_UNIFORMS.uNightDarken;
    shader.uniforms.uBotanicalSunDir = pbrU && pbrU.uSunDir ? pbrU.uSunDir : BOTANICAL_WIND_UNIFORMS.uFallbackSunDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindAmp;
        uniform vec3 uBotanicalSunDir;
        varying vec3 vFoliageViewUp;
        varying vec3 vFoliageSunViewDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFoliageViewUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vFoliageSunViewDir = normalize((viewMatrix * vec4(normalize(uBotanicalSunDir), 0.0)).xyz);
        float foliageHWeight = clamp((transformed.y - 1.8) * 0.28, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec2 foliageInstXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 foliageInstXZ = vec2(modelMatrix[3][0], modelMatrix[3][2]);
        #endif
        float foliagePhase = foliageInstXZ.x * 0.065 + foliageInstXZ.y * 0.052;
        float foliageSwayX = sin(uWindTime * 1.32 + foliagePhase) * ${swayAmp.toFixed(4)}
          + sin(uWindTime * 2.45 + foliagePhase * 1.7 + transformed.y * 0.8) * ${(swayAmp * 0.30).toFixed(4)};
        float foliageSwayZ = cos(uWindTime * 1.12 + foliagePhase * 0.88) * ${(swayAmp * 0.78).toFixed(4)};
        transformed.x += foliageSwayX * foliageHWeight * uWindAmp;
        transformed.z += foliageSwayZ * foliageHWeight * uWindAmp;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindAmp;
        uniform float uBotanicalNightFactor;
        uniform float uBotanicalNightGlow;
        varying vec3 vFoliageViewUp;
        varying vec3 vFoliageSunViewDir;`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        ${normalUpBias > 0.001 ? `normal = normalize(mix(normal, normalize(vFoliageViewUp), ${normalUpBias.toFixed(3)}));` : ''}
        float botanicalToonActive = clamp(uWindAmp, 0.0, 1.0);
        if (botanicalToonActive > 0.01) {
          float bNight = clamp(max(uBotanicalNightFactor, uBotanicalNightGlow * 0.85), 0.0, 1.0);
          ${
            celBoost
              ? `float bSunLit = smoothstep(-0.18, 0.44, dot(normal, normalize(vFoliageSunViewDir)));
          float bTopLit = smoothstep(-0.16, 0.68, dot(normal, normalize(vFoliageViewUp)));
          float bCelBand = clamp(bSunLit * 0.62 + bTopLit * 0.38, 0.0, 1.0);
          vec3 bDayAnimeTint = mix(vec3(0.74, 0.88, 0.98), vec3(1.06, 1.06, 0.98), bCelBand);
          diffuseColor.rgb *= mix(vec3(1.0), mix(bDayAnimeTint, vec3(1.0), bNight * 0.78), botanicalToonActive);`
              : ''
          }
          vec3 bNightSilhouette = mix(vec3(1.0), vec3(${nightTint[0].toFixed(3)}, ${nightTint[1].toFixed(3)}, ${nightTint[2].toFixed(3)}), bNight);
          diffuseColor.rgb *= mix(vec3(1.0), bNightSilhouette, botanicalToonActive);
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${
          celBoost
            ? `if (botanicalToonActive > 0.01) {
          float bMoonAmt = clamp(max(uBotanicalNightFactor, uBotanicalNightGlow * 0.85), 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(${nightEmissive[0].toFixed(3)}, ${nightEmissive[1].toFixed(3)}, ${nightEmissive[2].toFixed(3)}) * (bMoonAmt * botanicalToonActive);
        }`
            : ''
        }`
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * 共享路线A 柔和丰盈风格化手绘叶簇纹理缓存（干净圆润叶团 + 暖阳渐变，无杂暗照片细枝，Node 无头环境返回 null 零报错）
 */
export function getSharedBotanicalTextures() {
  if (typeof document === 'undefined') return null;
  if (_cachedBotanicalTextures) return _cachedBotanicalTextures;

  _cachedBotanicalTextures = {
    broadleaf: buildBroadleafTexturePair(),
    bauhiniaPrimary: buildBauhiniaTexturePair('primary'),
    bauhiniaBlush: buildBauhiniaTexturePair('blush'),
    bauhiniaMagenta: buildBauhiniaTexturePair('magenta'),
    palm: buildPalmFrondTexturePair(),
    bark: buildBarkTexturePair(),
    source: 'stylized-soft',
  };

  return _cachedBotanicalTextures;
}

/**
 * 合并多个带 position / normal / uv / color 的非索引植物几何体（保留平滑融合法线与烘焙 AO 顶点色）
 */
export function mergeBotanicalGeos(geos) {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let vOffset = 0;
  for (const g of nonIndexed) {
    const count = g.attributes.position.count;
    const pos = g.attributes.position.array;
    if (!g.attributes.normal) g.computeVertexNormals();
    const norm = g.attributes.normal.array;
    const uv = g.attributes.uv ? g.attributes.uv.array : null;
    const col = g.attributes.color ? g.attributes.color.array : null;

    positions.set(pos, vOffset * 3);
    normals.set(norm, vOffset * 3);
    if (uv) {
      uvs.set(uv, vOffset * 2);
    }
    if (col) {
      colors.set(col, vOffset * 3);
    } else {
      for (let i = 0; i < count; i++) {
        const o = (vOffset + i) * 3;
        colors[o] = 1;
        colors[o + 1] = 1;
        colors[o + 2] = 1;
      }
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  setStaticBounds(merged);
  return merged;
}

/**
 * 构建沿折线渐细的树干/主枝管状网格（带 UVs、根部自然外扩、垂直顶点色 AO 与严格外法线）
 */
export function buildTaperedBarkTube(points, radii, radialSegs = 6, opts = {}) {
  const rootFlare = opts.rootFlare || 0;
  const aoBottom = opts.aoBottom ?? 0.72;
  const aoTop = opts.aoTop ?? 0.96;
  const vRepeat = opts.vRepeat ?? 1.6;

  const rings = [];
  const ringNormals = [];
  const upFallback = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const rBase = radii[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 1, 0);
    else tangent.normalize();

    let sideA = new THREE.Vector3().crossVectors(tangent, upFallback);
    if (sideA.lengthSq() < 1e-6) {
      sideA.crossVectors(tangent, new THREE.Vector3(1, 0, 0));
    }
    sideA.normalize();
    const sideB = new THREE.Vector3().crossVectors(tangent, sideA).normalize();

    const ring = [];
    const nRing = [];
    const isRootRing = i === 0 && rootFlare > 0;
    for (let s = 0; s < radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const flareMul = isRootRing ? 1.0 + rootFlare * (0.5 + 0.5 * Math.cos(ang * 4)) : 1.0;
      const r = rBase * flareMul;
      const rx = sideA.x * ca + sideB.x * sa;
      const ry = sideA.y * ca + sideB.y * sa;
      const rz = sideA.z * ca + sideB.z * sa;
      ring.push([p.x + rx * r, p.y + ry * r, p.z + rz * r]);
      nRing.push([rx, ry, rz]);
    }
    rings.push(ring);
    ringNormals.push(nRing);
  }

  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];

  const denomI = Math.max(1, rings.length - 1);
  for (let i = 0; i + 1 < rings.length; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    const n0 = ringNormals[i];
    const n1 = ringNormals[i + 1];
    const t0 = i / denomI;
    const t1 = (i + 1) / denomI;
    const v0 = t0 * vRepeat;
    const v1 = t1 * vRepeat;
    const c0 = aoBottom + (aoTop - aoBottom) * t0;
    const c1 = aoBottom + (aoTop - aoBottom) * t1;
    const cMid = new THREE.Vector3().addVectors(points[i], points[i + 1]).multiplyScalar(0.5);

    for (let s = 0; s < radialSegs; s++) {
      const sn = (s + 1) % radialSegs;
      const u0 = s / radialSegs;
      const u1 = (s + 1) / radialSegs;

      const a = r0[s], b = r0[sn], c = r1[sn], d = r1[s];
      const na = n0[s], nb = n0[sn], nc = n1[sn], nd = n1[s];

      // 校验 (a, b, c) 的法线朝管外
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const fnx = uy * vz - uz * vy;
      const fny = uz * vx - ux * vz;
      const fnz = ux * vy - uy * vx;
      const outX = (a[0] + b[0] + c[0]) / 3 - cMid.x;
      const outY = (a[1] + b[1] + c[1]) / 3 - cMid.y;
      const outZ = (a[2] + b[2] + c[2]) / 3 - cMid.z;

      const pushVert = (pt, nm, u, v, ao) => {
        positions.push(pt[0], pt[1], pt[2]);
        normals.push(nm[0], nm[1], nm[2]);
        uvs.push(u, v);
        colors.push(ao, ao, ao);
      };

      if (fnx * outX + fny * outY + fnz * outZ >= 0) {
        pushVert(a, na, u0, v0, c0);
        pushVert(b, nb, u1, v0, c0);
        pushVert(c, nc, u1, v1, c1);
        pushVert(a, na, u0, v0, c0);
        pushVert(c, nc, u1, v1, c1);
        pushVert(d, nd, u0, v1, c1);
      } else {
        pushVert(a, na, u0, v0, c0);
        pushVert(c, nc, u1, v1, c1);
        pushVert(b, nb, u1, v0, c0);
        pushVert(a, na, u0, v0, c0);
        pushVert(d, nd, u0, v1, c1);
        pushVert(c, nc, u1, v1, c1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/**
 * 构建带微弧穹顶曲率、球面融合法线与烘焙顶点色 AO 的植物叶簇卡片（2×2 细分 = 8 三角形）
 * - 任何俯视/仰视/平视角度均有柔和光影体积，无硬直纸片接缝
 */
export function buildCurvedFoliageCard(spec, crownRef) {
  const {
    cx, cy, cz,
    w, h,
    yaw = 0,
    pitch = 0,
    roll = 0,
    dome = 0.17,
  } = spec;

  const euler = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const cardNormal = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();
  const vTmp = new THREE.Vector3();
  const nOut = new THREE.Vector3();

  // 3×3 网格顶点（4 个四边形 = 8 三角形）
  const gridPos = [];
  const gridUv = [];
  const gridNorm = [];
  const gridCol = [];

  const minY = crownRef.minY;
  const maxY = crownRef.maxY;
  const spanY = Math.max(0.5, maxY - minY);
  const maxR = Math.max(0.8, crownRef.maxR);

  for (let iz = 0; iz <= 2; iz++) {
    const v = iz / 2; // 0..1
    const lz = (v - 0.5) * h;
    for (let ix = 0; ix <= 2; ix++) {
      const u = ix / 2; // 0..1
      const lx = (u - 0.5) * w;
      const rSq = (u - 0.5) * (u - 0.5) * 4 + (v - 0.5) * (v - 0.5) * 4;
      // 柔和凸弧穹面：中心略隆起、四角自然垂展
      const ly = (1.0 - rSq * 0.55) * dome * Math.min(w, h);

      vTmp.set(lx, ly, lz).applyQuaternion(quat);
      const wx = cx + vTmp.x;
      const wy = cy + vTmp.y;
      const wz = cz + vTmp.z;

      // 向上柔化球面融合法线（56% 冠层径向外法线 + 36% 向上天光法线 + 8% 卡片法线，彻底消除纸片明暗断层）
      nOut.set(wx - crownRef.cx, (wy - crownRef.cy) * 1.15 + 0.42, wz - crownRef.cz);
      if (nOut.lengthSq() < 1e-6) nOut.set(0, 1, 0);
      else nOut.normalize();
      nOut.multiplyScalar(0.56);
      nOut.y += 0.36;
      nOut.addScaledVector(cardNormal, 0.08).normalize();

      // 自顶向底动漫「三渲二」立体色彩渐变（受光顶冠明媚亮嫩绿 1.12 → 冠底深邃清冷青蓝影 0.66，零发灰）
      const hNorm = Math.max(0, Math.min(1, (wy - minY) / spanY));
      const distCore = Math.hypot(wx - crownRef.cx, (wy - crownRef.cy) * 0.85, wz - crownRef.cz);
      const rNorm = Math.max(0, Math.min(1, distCore / maxR));
      const ao = Math.max(0.66, Math.min(1.12, 0.64 + 0.34 * hNorm + 0.14 * rNorm));
      const coolShade = 1.0 - hNorm;
      const cr = ao * (1.04 - 0.24 * coolShade);
      const cg = ao * (1.05 - 0.07 * coolShade);
      const cb = ao * (0.90 + 0.22 * coolShade);

      gridPos.push([wx, wy, wz]);
      gridUv.push([u, 1.0 - v]);
      gridNorm.push([nOut.x, nOut.y, nOut.z]);
      gridCol.push([cr, cg, cb]);
    }
  }

  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];

  const pushIdx = (idx) => {
    const p = gridPos[idx], n = gridNorm[idx], t = gridUv[idx], c = gridCol[idx];
    positions.push(p[0], p[1], p[2]);
    normals.push(n[0], n[1], n[2]);
    uvs.push(t[0], t[1]);
    colors.push(c[0], c[1], c[2]);
  };

  for (let iz = 0; iz < 2; iz++) {
    for (let ix = 0; ix < 2; ix++) {
      const i00 = iz * 3 + ix;
      const i10 = iz * 3 + (ix + 1);
      const i01 = (iz + 1) * 3 + ix;
      const i11 = (iz + 1) * 3 + (ix + 1);
      pushIdx(i00);
      pushIdx(i01);
      pushIdx(i11);
      pushIdx(i00);
      pushIdx(i11);
      pushIdx(i10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/**
 * 构建优雅下垂 V 形折面羽状棕榈叶（3 段拱弧 × 左右两折 = 12 三角形/叶，受光立体真实）
 */
function buildArchingPalmFrondCard(yaw, liftAngle, length, width, baseY, crownY) {
  const segs = 3;
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toW = (rx, ry, rz) => [rx * cosY + rz * sinY, baseY + ry, -rx * sinY + rz * cosY];

  // 采样中心脊与左右边沿
  const spine = [];
  const leftEdge = [];
  const rightEdge = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0=trunk crown -> 1=drooping tip
    const r = t * length;
    // 自然抛物拱弧：前段上扬、中后段优雅下垂
    const y = Math.sin(t * Math.PI * 0.72) * (0.58 + liftAngle * 0.65) - t * t * (0.48 - liftAngle * 0.16);
    const halfW = width * 0.5 * (0.42 + 0.58 * Math.sin(Math.pow(t, 0.75) * Math.PI * 0.92 + 0.12));
    const vDrop = halfW * 0.24; // V 形叶肋微折，侧面视角绝不扁平
    const ao = Math.max(0.62, Math.min(1.12, 0.64 + 0.34 * Math.sin(t * Math.PI * 0.68) + 0.16 * t));

    spine.push({ p: toW(r, y, 0), v: t, ao: ao * 0.95 });
    leftEdge.push({ p: toW(r, y - vDrop, -halfW), v: t, ao: ao * 1.03 });
    rightEdge.push({ p: toW(r, y - vDrop, halfW), v: t, ao: ao * 1.03 });
  }

  const pushTri = (a, ua, b, ub, c, uc) => {
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2];
    const vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // 融入向上天光法线（52% 叶片法线 + 48% 向上法线），避免棕榈叶背出现硬直暗断层
    const bnx = nx * 0.52, bny = ny * 0.52 + 0.48, bnz = nz * 0.52;
    const bl = Math.hypot(bnx, bny, bnz) || 1;

    for (const [vObj, uCoord] of [[a, ua], [b, ub], [c, uc]]) {
      positions.push(vObj.p[0], vObj.p[1], vObj.p[2]);
      normals.push(bnx / bl, bny / bl, bnz / bl);
      uvs.push(uCoord, vObj.v);
      const colVal = Math.max(0.74, Math.min(1.08, vObj.ao + Math.max(0, (vObj.p[1] - crownY) * 0.035)));
      colors.push(colVal, colVal * 1.01, colVal * 0.99);
    }
  };

  for (let i = 0; i < segs; i++) {
    // 左半羽叶
    pushTri(leftEdge[i], 0.0, spine[i], 0.5, spine[i + 1], 0.5);
    pushTri(leftEdge[i], 0.0, spine[i + 1], 0.5, leftEdge[i + 1], 0.0);
    // 右半羽叶
    pushTri(spine[i], 0.5, rightEdge[i], 1.0, rightEdge[i + 1], 1.0);
    pushTri(spine[i], 0.5, rightEdge[i + 1], 1.0, spine[i + 1], 0.5);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/**
 * 构建一套共享双态（Toon 写实 Alpha-Cutout ↔ Clay 暖白石膏）植物材质包，按 materialLib 缓存复用
 */
const _botanicalPackCache = new WeakMap();

const BOTANICAL_MAT_PALETTE = {
  toon: {
    bark: 0xffffff,
    broadleafLight: 0xffffff,
    broadleafDark: 0xe6f4ea,
    bauhinia: 0xffffff,
    palm: 0xffffff,
  },
  clay: {
    bark: 0xc9c1b5,
    broadleafLight: 0xe2e5dc,
    broadleafDark: 0xd5dad0,
    bauhinia: 0xeae4e6,
    palm: 0xdbe0d6,
  },
};

function makeAlphaDepthMaterial(texPair) {
  if (!texPair || !texPair.toon) return null;
  return new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texPair.toon,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
}

export function getBotanicalMaterialPack(materialLib) {
  if (materialLib && _botanicalPackCache.has(materialLib)) {
    return _botanicalPackCache.get(materialLib);
  }

  const textures = getSharedBotanicalTextures();
  let currentMode = materialLib && materialLib.mode === 'clay' ? 'clay' : 'toon';
  const pal = BOTANICAL_MAT_PALETTE[currentMode];
  BOTANICAL_WIND_UNIFORMS.uWindAmp.value = currentMode === 'toon' ? 1.0 : 0.0;

  const barkTex = textures ? textures.bark : null;
  const leafTex = textures ? textures.broadleaf : null;
  const bauhiniaTex = textures ? textures.bauhiniaPrimary : null;
  const palmTex = textures ? textures.palm : null;

  const materials = {
    bark: applyFoliageWindAndNormalSoftening(
      new THREE.MeshStandardMaterial({
        color: pal.bark,
        map: barkTex ? barkTex[currentMode] : null,
        roughness: 0.88,
        metalness: 0.0,
        vertexColors: true,
      }),
      { swayAmp: 0.0, normalUpBias: 0.0, celBoost: false, nightTint: [0.18, 0.22, 0.28], materialLib }
    ),
    broadleafLight: applyFoliageWindAndNormalSoftening(
      new THREE.MeshStandardMaterial({
        color: pal.broadleafLight,
        map: leafTex ? leafTex[currentMode] : null,
        alphaTest: leafTex ? 0.42 : 0.0,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.0,
        vertexColors: true,
      }),
      { swayAmp: 0.12, normalUpBias: 0.30, nightTint: [0.15, 0.23, 0.28], materialLib }
    ),
    broadleafDark: applyFoliageWindAndNormalSoftening(
      new THREE.MeshStandardMaterial({
        color: pal.broadleafDark,
        map: leafTex ? leafTex[currentMode] : null,
        alphaTest: leafTex ? 0.42 : 0.0,
        side: THREE.DoubleSide,
        roughness: 0.80,
        metalness: 0.0,
        vertexColors: true,
      }),
      { swayAmp: 0.10, normalUpBias: 0.30, nightTint: [0.13, 0.20, 0.26], materialLib }
    ),
    bauhinia: applyFoliageWindAndNormalSoftening(
      new THREE.MeshStandardMaterial({
        color: pal.bauhinia,
        map: bauhiniaTex ? bauhiniaTex[currentMode] : null,
        alphaTest: bauhiniaTex ? 0.42 : 0.0,
        side: THREE.DoubleSide,
        roughness: 0.74,
        metalness: 0.0,
        vertexColors: true,
      }),
      { swayAmp: 0.14, normalUpBias: 0.32, nightTint: [0.22, 0.25, 0.36], materialLib }
    ),
    palm: applyFoliageWindAndNormalSoftening(
      new THREE.MeshStandardMaterial({
        color: pal.palm,
        map: palmTex ? palmTex[currentMode] : null,
        alphaTest: palmTex ? 0.42 : 0.0,
        side: THREE.DoubleSide,
        roughness: 0.72,
        metalness: 0.0,
        vertexColors: true,
      }),
      { swayAmp: 0.18, normalUpBias: 0.34, nightTint: [0.16, 0.24, 0.28], materialLib }
    ),
  };

  const depthMaterials = {
    bark: null,
    broadleafLight: makeAlphaDepthMaterial(leafTex),
    broadleafDark: makeAlphaDepthMaterial(leafTex),
    bauhinia: makeAlphaDepthMaterial(bauhiniaTex),
    palm: makeAlphaDepthMaterial(palmTex),
  };

  const bindMaps = (m) => {
    const tex = getSharedBotanicalTextures();
    if (!tex) return;
    if (tex.bark) materials.bark.map = tex.bark[m];
    if (tex.broadleaf) {
      materials.broadleafLight.map = tex.broadleaf[m];
      materials.broadleafDark.map = tex.broadleaf[m];
      if (depthMaterials.broadleafLight) {
        depthMaterials.broadleafLight.map = tex.broadleaf.toon;
        depthMaterials.broadleafLight.needsUpdate = true;
      }
      if (depthMaterials.broadleafDark) {
        depthMaterials.broadleafDark.map = tex.broadleaf.toon;
        depthMaterials.broadleafDark.needsUpdate = true;
      }
    }
    if (tex.bauhiniaPrimary) {
      materials.bauhinia.map = tex.bauhiniaPrimary[m];
      if (depthMaterials.bauhinia) {
        depthMaterials.bauhinia.map = tex.bauhiniaPrimary.toon;
        depthMaterials.bauhinia.needsUpdate = true;
      }
    }
    if (tex.palm) {
      materials.palm.map = tex.palm[m];
      if (depthMaterials.palm) {
        depthMaterials.palm.map = tex.palm.toon;
        depthMaterials.palm.needsUpdate = true;
      }
    }
    materials.bark.needsUpdate = true;
    materials.broadleafLight.needsUpdate = true;
    materials.broadleafDark.needsUpdate = true;
    materials.bauhinia.needsUpdate = true;
    materials.palm.needsUpdate = true;
  };

  const syncMode = (mode) => {
    currentMode = mode === 'toon' ? 'toon' : 'clay';
    const p = BOTANICAL_MAT_PALETTE[currentMode];
    BOTANICAL_WIND_UNIFORMS.uWindAmp.value = currentMode === 'toon' ? 1.0 : 0.0;
    materials.bark.color.setHex(p.bark);
    materials.broadleafLight.color.setHex(p.broadleafLight);
    materials.broadleafDark.color.setHex(p.broadleafDark);
    materials.bauhinia.color.setHex(p.bauhinia);
    materials.palm.color.setHex(p.palm);
    bindMaps(currentMode);
  };

  onBotanicalTexturesReady(() => bindMaps(currentMode));

  if (materialLib && typeof materialLib.onModeChange === 'function') {
    materialLib.onModeChange(syncMode);
  }

  const pack = { materials, depthMaterials, syncMode };
  if (materialLib && typeof materialLib === 'object') {
    _botanicalPackCache.set(materialLib, pack);
  }
  return pack;
}

let _cachedTreeProtos = null;

export function createSharedTreePrototypes() {
  if (_cachedTreeProtos) return _cachedTreeProtos;

  // 1. 渐细主干 + 根部自然板根微扩 + 3 根伸入冠层的斜展主枝（下扎 -0.45m 绝不悬空，84 tris）
  const mainTrunk = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.0, -0.45, 0.0),
      new THREE.Vector3(0.03, 0.65, 0.02),
      new THREE.Vector3(0.08, 1.85, 0.04),
      new THREE.Vector3(0.04, 2.85, 0.02),
    ],
    [0.34, 0.24, 0.18, 0.13],
    6,
    { rootFlare: 0.28, aoBottom: 0.78, aoTop: 0.98, vRepeat: 2.0 }
  );
  const limbA = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.06, 2.25, 0.03),
      new THREE.Vector3(0.55, 2.95, 0.36),
      new THREE.Vector3(1.08, 3.55, 0.68),
    ],
    [0.12, 0.085, 0.045],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );
  const limbB = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.04, 2.38, 0.02),
      new THREE.Vector3(-0.56, 3.02, 0.28),
      new THREE.Vector3(-1.05, 3.60, 0.52),
    ],
    [0.115, 0.08, 0.042],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );
  const limbC = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.04, 2.52, 0.02),
      new THREE.Vector3(-0.08, 3.22, -0.48),
      new THREE.Vector3(-0.18, 3.85, -0.96),
    ],
    [0.11, 0.075, 0.04],
    4,
    { aoBottom: 0.84, aoTop: 0.98, vRepeat: 1.2 }
  );
  const trunkStandard = mergeBotanicalGeos([mainTrunk, limbA, limbB, limbC]);

  // 2. 棕榈细长微弯环纹树干（下扎 -0.45m 至树冠基部 5.05m，72 tris）
  const trunkPalm = buildTaperedBarkTube(
    [
      new THREE.Vector3(0.0, -0.45, 0.0),
      new THREE.Vector3(0.05, 0.75, 0.03),
      new THREE.Vector3(0.14, 1.95, 0.06),
      new THREE.Vector3(0.18, 3.10, 0.05),
      new THREE.Vector3(0.14, 4.15, 0.02),
      new THREE.Vector3(0.06, 4.75, 0.0),
      new THREE.Vector3(0.02, 5.08, 0.0),
    ],
    [0.29, 0.22, 0.19, 0.175, 0.16, 0.155, 0.18],
    6,
    { rootFlare: 0.16, aoBottom: 0.80, aoTop: 0.98, vRepeat: 3.4 }
  );

  // 3. 香樟写实通透真叶簇树冠（10 片交错弧面叶簇卡片 = 80 tris，端庄圆润微不对称层次）
  const camphorRef = { cx: 0.04, cy: 4.15, cz: 0.04, minY: 2.55, maxY: 5.75, maxR: 2.55 };
  const camphorSpecs = [
    // 顶部受光穹冠（3 片）
    { cx: 0.05, cy: 5.18, cz: 0.02, w: 2.75, h: 2.65, yaw: 0.25, pitch: 0.16, roll: 0.12, dome: 0.22 },
    { cx: -0.78, cy: 4.82, cz: -0.52, w: 2.45, h: 2.35, yaw: 2.35, pitch: 0.34, roll: 1.40, dome: 0.20 },
    { cx: 0.82, cy: 4.76, cz: 0.48, w: 2.45, h: 2.35, yaw: -0.75, pitch: 0.36, roll: 2.85, dome: 0.20 },
    // 中圈外展叶簇（5 片）
    { cx: 1.28, cy: 3.92, cz: 0.72, w: 2.55, h: 2.35, yaw: 1.02, pitch: 0.88, roll: 0.45, dome: 0.18 },
    { cx: -1.24, cy: 3.98, cz: 0.68, w: 2.50, h: 2.35, yaw: -1.06, pitch: 0.86, roll: 1.95, dome: 0.18 },
    { cx: -0.18, cy: 4.02, cz: -1.36, w: 2.55, h: 2.35, yaw: 3.04, pitch: 0.84, roll: 3.40, dome: 0.18 },
    { cx: 1.15, cy: 3.74, cz: -0.92, w: 2.35, h: 2.20, yaw: 2.24, pitch: 0.94, roll: 4.75, dome: 0.18 },
    { cx: -1.08, cy: 3.68, cz: -0.96, w: 2.30, h: 2.15, yaw: -2.32, pitch: 0.96, roll: 5.55, dome: 0.18 },
    // 冠内斜插立体填充（2 片，防止平视透空）
    { cx: 0.12, cy: 3.76, cz: 1.05, w: 2.45, h: 2.25, yaw: 0.12, pitch: 1.18, roll: 0.92, dome: 0.16 },
    { cx: -0.08, cy: 4.18, cz: 0.04, w: 2.65, h: 2.40, yaw: 1.54, pitch: 1.28, roll: 2.48, dome: 0.15 },
  ];
  const canopyCamphor = mergeBotanicalGeos(
    camphorSpecs.map((s) => buildCurvedFoliageCard(s, camphorRef))
  );

  // 4. 柳州大榕树宽展华盖真叶簇树冠（12 片宽伞形叶簇卡片 = 96 tris，横向舒展浓荫）
  const banyanRef = { cx: 0.0, cy: 4.05, cz: 0.02, minY: 2.45, maxY: 5.45, maxR: 3.45 };
  const banyanSpecs = [
    // 宽展伞顶受光层（3 片）
    { cx: 0.04, cy: 4.98, cz: 0.0, w: 3.55, h: 3.40, yaw: 0.42, pitch: 0.14, roll: 0.35, dome: 0.22 },
    { cx: -1.35, cy: 4.58, cz: 0.72, w: 2.95, h: 2.85, yaw: -0.95, pitch: 0.32, roll: 1.85, dome: 0.20 },
    { cx: 1.38, cy: 4.52, cz: -0.68, w: 2.95, h: 2.85, yaw: 2.12, pitch: 0.34, roll: 3.42, dome: 0.20 },
    // 宽伞外缘 6 向层叠垂叶簇（6 片）
    { cx: 2.02, cy: 3.68, cz: 0.85, w: 2.85, h: 2.45, yaw: 1.18, pitch: 0.82, roll: 0.65, dome: 0.18 },
    { cx: 0.28, cy: 3.62, cz: 2.04, w: 2.90, h: 2.45, yaw: 0.14, pitch: 0.84, roll: 1.55, dome: 0.18 },
    { cx: -1.94, cy: 3.72, cz: 1.02, w: 2.85, h: 2.45, yaw: -1.08, pitch: 0.80, roll: 2.75, dome: 0.18 },
    { cx: -1.88, cy: 3.66, cz: -1.18, w: 2.80, h: 2.40, yaw: -2.18, pitch: 0.84, roll: 3.95, dome: 0.18 },
    { cx: -0.15, cy: 3.74, cz: -2.02, w: 2.85, h: 2.45, yaw: 3.06, pitch: 0.82, roll: 4.88, dome: 0.18 },
    { cx: 1.85, cy: 3.64, cz: -1.24, w: 2.80, h: 2.40, yaw: 2.14, pitch: 0.86, roll: 5.72, dome: 0.18 },
    // 伞下浓荫交叉体积片（3 片）
    { cx: 0.92, cy: 3.88, cz: 0.45, w: 2.75, h: 2.35, yaw: 0.88, pitch: 1.24, roll: 1.12, dome: 0.15 },
    { cx: -0.96, cy: 3.92, cz: -0.35, w: 2.75, h: 2.35, yaw: -2.05, pitch: 1.22, roll: 2.95, dome: 0.15 },
    { cx: 0.0, cy: 4.10, cz: 0.05, w: 3.05, h: 2.45, yaw: 2.45, pitch: 1.30, roll: 4.40, dome: 0.14 },
  ];
  const canopyBanyan = mergeBotanicalGeos(
    banyanSpecs.map((s) => buildCurvedFoliageCard(s, banyanRef))
  );

  // 5. 柳州市花·洋紫荆通透花叶伞冠（10 片花叶簇卡片 = 80 tris，绿叶樱粉自然相映）
  const bauhiniaRef = { cx: 0.05, cy: 3.85, cz: 0.04, minY: 2.35, maxY: 5.25, maxR: 2.45 };
  const bauhiniaSpecs = [
    // 顶部向阳花盖（3 片）
    { cx: 0.08, cy: 4.78, cz: -0.06, w: 2.60, h: 2.50, yaw: 0.55, pitch: 0.18, roll: 0.40, dome: 0.21 },
    { cx: -0.78, cy: 4.46, cz: 0.48, w: 2.35, h: 2.25, yaw: -0.92, pitch: 0.36, roll: 1.95, dome: 0.19 },
    { cx: 0.86, cy: 4.38, cz: -0.46, w: 2.30, h: 2.20, yaw: 2.18, pitch: 0.38, roll: 3.65, dome: 0.19 },
    // 中围轻盈花枝（5 片）
    { cx: 1.24, cy: 3.64, cz: 0.62, w: 2.35, h: 2.15, yaw: 1.12, pitch: 0.86, roll: 0.85, dome: 0.18 },
    { cx: -1.18, cy: 3.68, cz: 0.68, w: 2.35, h: 2.15, yaw: -1.04, pitch: 0.84, roll: 2.25, dome: 0.18 },
    { cx: -0.14, cy: 3.72, cz: -1.28, w: 2.40, h: 2.20, yaw: 3.04, pitch: 0.82, roll: 3.90, dome: 0.18 },
    { cx: 1.06, cy: 3.48, cz: -0.84, w: 2.20, h: 2.05, yaw: 2.26, pitch: 0.92, roll: 5.10, dome: 0.18 },
    { cx: -1.02, cy: 3.52, cz: -0.86, w: 2.20, h: 2.05, yaw: -2.28, pitch: 0.92, roll: 5.85, dome: 0.18 },
    // 冠心通透立体插片（2 片）
    { cx: 0.10, cy: 3.58, cz: 0.98, w: 2.30, h: 2.10, yaw: 0.15, pitch: 1.16, roll: 1.42, dome: 0.16 },
    { cx: -0.05, cy: 3.92, cz: 0.04, w: 2.45, h: 2.20, yaw: 1.65, pitch: 1.26, roll: 2.88, dome: 0.15 },
  ];
  const canopyBauhinia = mergeBotanicalGeos(
    bauhiniaSpecs.map((s) => buildCurvedFoliageCard(s, bauhiniaRef))
  );

  // 6. 南亚棕榈 9 片优雅拱弧羽状叶（每片 V 形折面 12 tris × 9 = 108 tris）
  const palmParts = [];
  // 外层 6 片宽展下垂羽叶
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + (i % 2 === 0 ? 0.08 : -0.06);
    const lift = 0.24 + (i % 3) * 0.12;
    const len = 2.65 + (i % 2) * 0.28;
    const wid = 1.12 + (i % 3) * 0.08;
    palmParts.push(buildArchingPalmFrondCard(yaw, lift, len, wid, 4.92 + (i % 2) * 0.08, 5.0));
  }
  // 内顶层 3 片挺拔新抽羽叶
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI * 2 + 0.52;
    palmParts.push(buildArchingPalmFrondCard(yaw, 0.78 + i * 0.06, 2.05 + i * 0.12, 0.94, 5.06, 5.0));
  }
  const canopyPalm = mergeBotanicalGeos(palmParts);

  _cachedTreeProtos = {
    trunkStandard: { geometry: trunkStandard, matKey: 'urbanTreeTrunk', botanicalKey: 'bark' },
    trunkPalm: { geometry: trunkPalm, matKey: 'urbanTreeTrunk', botanicalKey: 'bark' },
    canopyCamphor: { geometry: canopyCamphor, matKey: 'urbanTreeFoliageLight', botanicalKey: 'broadleafLight' },
    canopyBanyan: { geometry: canopyBanyan, matKey: 'urbanTreeFoliageDark', botanicalKey: 'broadleafDark' },
    canopyBauhinia: { geometry: canopyBauhinia, matKey: 'urbanTreeBauhinia', botanicalKey: 'bauhinia' },
    canopyPalm: { geometry: canopyPalm, matKey: 'urbanTreeFoliageLight', botanicalKey: 'palm' },
  };
  return _cachedTreeProtos;
}

export function registerTreePrototypes(tileSys) {
  const protos = createSharedTreePrototypes();
  for (const [key, spec] of Object.entries(protos)) {
    tileSys.registerPrototype(key, spec.geometry, spec.matKey, {
      botanicalKey: spec.botanicalKey || null,
      castShadow: true,
      receiveShadow: true,
    });
  }
}

export function addUrbanTree(tileSys, x, y, z, species = 'camphor', scale = 1.0, rotY = 0) {
  if (!tileSys.prototypes.has('trunkStandard')) {
    registerTreePrototypes(tileSys);
  }
  const s = Math.max(0.55, Math.min(2.2, scale));
  if (species === 'palm') {
    tileSys.addInstanceTRS('trunkPalm', x, y, z, rotY, s, s, s);
    tileSys.addInstanceTRS('canopyPalm', x, y, z, rotY, s, s, s);
  } else if (species === 'banyan') {
    tileSys.addInstanceTRS('trunkStandard', x, y, z, rotY, s * 1.22, s * 0.96, s * 1.22);
    tileSys.addInstanceTRS('canopyBanyan', x, y, z, rotY, s, s, s);
  } else if (species === 'bauhinia') {
    tileSys.addInstanceTRS('trunkStandard', x, y, z, rotY, s * 0.88, s * 0.94, s * 0.88);
    tileSys.addInstanceTRS('canopyBauhinia', x, y, z, rotY, s, s, s);
  } else {
    tileSys.addInstanceTRS('trunkStandard', x, y, z, rotY, s, s, s);
    tileSys.addInstanceTRS('canopyCamphor', x, y, z, rotY, s, s, s);
  }
}

/* ============================================================================
 * 7. 最终装配：瓦片合批 + InstancedMesh 组装 + 精确统计校验（含 NaN 零容忍）
 * ============================================================================ */

const NO_CAST_SHADOW_MATS = new Set([
  'urbanTrackRed',
  'urbanTurfGreen',
  'urbanCourtBlue',
  'urbanCourtLine',
  'urbanPlazaLight',
  'urbanPlazaWarm',
  'urbanPlazaDark',
  'urbanParkPath',
  'urbanGlassBooth',
]);

function buildCompactUrbanGeometry(arr) {
  const rawVerts = (arr.length / 3) | 0;
  const triCount = (rawVerts / 3) | 0;
  if (triCount <= 0) return null;

  const posBuf = new Float32Array(rawVerts * 3);
  const normBuf = new Int8Array(rawVerts * 3);
  const idxBuf = new Uint32Array(triCount * 3);

  let vWrite = 0;
  let iWrite = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  let t = 0;
  while (t < triCount) {
    const p0 = t * 9;
    const ax = arr[p0], ay = arr[p0 + 1], az = arr[p0 + 2];
    const bx = arr[p0 + 3], by = arr[p0 + 4], bz = arr[p0 + 5];
    const cx = arr[p0 + 6], cy = arr[p0 + 7], cz = arr[p0 + 8];
    const n0x = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const n0y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const n0z = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l0Sq = n0x * n0x + n0y * n0y + n0z * n0z;
    let nxI = 0, nyI = 127, nzI = 0;
    if (l0Sq > 1e-20) {
      const invL0 = 127 / Math.sqrt(l0Sq);
      let nv = Math.round(n0x * invL0);
      nxI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
      nv = Math.round(n0y * invL0);
      nyI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
      nv = Math.round(n0z * invL0);
      nzI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
    }

    if (t + 1 < triCount && l0Sq > 1e-20) {
      const p1 = p0 + 9;
      if (arr[p1] === ax && arr[p1 + 1] === ay && arr[p1 + 2] === az) {
        const ex = arr[p1 + 3], ey = arr[p1 + 4], ez = arr[p1 + 5];
        const fx = arr[p1 + 6], fy = arr[p1 + 7], fz = arr[p1 + 8];
        const isQuadStd = ex === cx && ey === cy && ez === cz;
        const isQuadFlip = !isQuadStd && fx === bx && fy === by && fz === bz;
        if (isQuadStd || isQuadFlip) {
          const n1x = (ey - ay) * (fz - az) - (ez - az) * (fy - ay);
          const n1y = (ez - az) * (fx - ax) - (ex - ax) * (fz - az);
          const n1z = (ex - ax) * (fy - ay) - (ey - ay) * (fx - ax);
          const l1Sq = n1x * n1x + n1y * n1y + n1z * n1z;
          const dotN = n0x * n1x + n0y * n1y + n0z * n1z;
          if (dotN > 0 && l1Sq > 1e-20 && dotN * dotN > 0.998001 * l0Sq * l1Sq) {
            const k = vWrite;
            const o3 = k * 3;
            const qx = isQuadStd ? fx : ex;
            const qy = isQuadStd ? fy : ey;
            const qz = isQuadStd ? fz : ez;

            posBuf[o3] = ax; posBuf[o3 + 1] = ay; posBuf[o3 + 2] = az;
            posBuf[o3 + 3] = bx; posBuf[o3 + 4] = by; posBuf[o3 + 5] = bz;
            posBuf[o3 + 6] = cx; posBuf[o3 + 7] = cy; posBuf[o3 + 8] = cz;
            posBuf[o3 + 9] = qx; posBuf[o3 + 10] = qy; posBuf[o3 + 11] = qz;

            normBuf[o3] = nxI; normBuf[o3 + 1] = nyI; normBuf[o3 + 2] = nzI;
            normBuf[o3 + 3] = nxI; normBuf[o3 + 4] = nyI; normBuf[o3 + 5] = nzI;
            normBuf[o3 + 6] = nxI; normBuf[o3 + 7] = nyI; normBuf[o3 + 8] = nzI;
            normBuf[o3 + 9] = nxI; normBuf[o3 + 10] = nyI; normBuf[o3 + 11] = nzI;

            if (ax < minX) minX = ax; if (ax > maxX) maxX = ax;
            if (bx < minX) minX = bx; if (bx > maxX) maxX = bx;
            if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
            if (qx < minX) minX = qx; if (qx > maxX) maxX = qx;
            if (ay < minY) minY = ay; if (ay > maxY) maxY = ay;
            if (by < minY) minY = by; if (by > maxY) maxY = by;
            if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
            if (qy < minY) minY = qy; if (qy > maxY) maxY = qy;
            if (az < minZ) minZ = az; if (az > maxZ) maxZ = az;
            if (bz < minZ) minZ = bz; if (bz > maxZ) maxZ = bz;
            if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;
            if (qz < minZ) minZ = qz; if (qz > maxZ) maxZ = qz;

            vWrite = k + 4;
            if (isQuadStd) {
              idxBuf[iWrite] = k; idxBuf[iWrite + 1] = k + 1; idxBuf[iWrite + 2] = k + 2;
              idxBuf[iWrite + 3] = k; idxBuf[iWrite + 4] = k + 2; idxBuf[iWrite + 5] = k + 3;
            } else {
              idxBuf[iWrite] = k; idxBuf[iWrite + 1] = k + 1; idxBuf[iWrite + 2] = k + 2;
              idxBuf[iWrite + 3] = k; idxBuf[iWrite + 4] = k + 3; idxBuf[iWrite + 5] = k + 1;
            }
            iWrite += 6;
            t += 2;
            continue;
          }
        }
      }
    }

    const k = vWrite;
    const o3 = k * 3;
    posBuf[o3] = ax; posBuf[o3 + 1] = ay; posBuf[o3 + 2] = az;
    posBuf[o3 + 3] = bx; posBuf[o3 + 4] = by; posBuf[o3 + 5] = bz;
    posBuf[o3 + 6] = cx; posBuf[o3 + 7] = cy; posBuf[o3 + 8] = cz;

    normBuf[o3] = nxI; normBuf[o3 + 1] = nyI; normBuf[o3 + 2] = nzI;
    normBuf[o3 + 3] = nxI; normBuf[o3 + 4] = nyI; normBuf[o3 + 5] = nzI;
    normBuf[o3 + 6] = nxI; normBuf[o3 + 7] = nyI; normBuf[o3 + 8] = nzI;

    if (ax < minX) minX = ax; if (ax > maxX) maxX = ax;
    if (bx < minX) minX = bx; if (bx > maxX) maxX = bx;
    if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
    if (ay < minY) minY = ay; if (ay > maxY) maxY = ay;
    if (by < minY) minY = by; if (by > maxY) maxY = by;
    if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
    if (az < minZ) minZ = az; if (az > maxZ) maxZ = az;
    if (bz < minZ) minZ = bz; if (bz > maxZ) maxZ = bz;
    if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;

    vWrite = k + 3;
    idxBuf[iWrite] = k; idxBuf[iWrite + 1] = k + 1; idxBuf[iWrite + 2] = k + 2;
    iWrite += 3;
    t += 1;
  }

  const posOut = vWrite === rawVerts ? posBuf : posBuf.slice(0, vWrite * 3);
  const normOut = vWrite === rawVerts ? normBuf : normBuf.slice(0, vWrite * 3);
  let idxOut;
  if (vWrite <= 65535) {
    idxOut = new Uint16Array(iWrite);
    idxOut.set(idxBuf.subarray(0, iWrite));
  } else {
    idxOut = iWrite === idxBuf.length ? idxBuf : idxBuf.slice(0, iWrite);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normOut, 3, true));
  geo.setIndex(new THREE.BufferAttribute(idxOut, 1));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  const cxB = (minX + maxX) * 0.5;
  const cyB = (minY + maxY) * 0.5;
  const czB = (minZ + maxZ) * 0.5;
  let maxR2 = 0;
  for (let i = 0; i < posOut.length; i += 3) {
    const dx = posOut[i] - cxB;
    const dy = posOut[i + 1] - cyB;
    const dz = posOut[i + 2] - czB;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > maxR2) maxR2 = d2;
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cxB, cyB, czB), Math.sqrt(maxR2));
  return geo;
}

export function finalizeUrbanGroup(name, tileSys, materialLib) {
  const group = new THREE.Group();
  mountRestSpots(tileSys, group);
  group.name = name;

  let triangles = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let instanceCount = 0;
  let outlineLines = 0;
  let nanVertices = 0;

  const tileEntries = [...tileSys.tiles.values()].sort((a, b) => a.tx - b.tx || a.tz - b.tz);
  let tileCount = 0;

  for (const tile of tileEntries) {
    const tileGroup = new THREE.Group();
    tileGroup.name = `${name}_Tile_${tile.tx}_${tile.tz}`;

    for (const [bucketKey, arr] of tile.buckets.entries()) {
      if (!arr || arr.length < 9) continue;
      const sepIdx = bucketKey.indexOf('|');
      const matKey = sepIdx >= 0 ? bucketKey.slice(0, sepIdx) : bucketKey;
      const role = sepIdx >= 0 ? bucketKey.slice(sepIdx + 1) : '';
      for (let i = 0; i < arr.length; i++) {
        if (!Number.isFinite(arr[i])) {
          nanVertices++;
          arr[i] = 0;
        }
      }
      const geo = buildCompactUrbanGeometry(arr);
      if (!geo) continue;

      const mesh = new THREE.Mesh(geo, materialLib.get(matKey));
      mesh.name = role ? `${tileGroup.name}_${matKey}_${role}` : `${tileGroup.name}_${matKey}`;
      mesh.castShadow = !NO_CAST_SHADOW_MATS.has(matKey);
      mesh.receiveShadow = true;
      mesh.userData.noMerge = true;
      if (matKey === 'urbanCourtLine') mesh.renderOrder = 2;
      else if (matKey === 'urbanGlassBooth') mesh.renderOrder = 1;
      if (role === 'solid') {
        mesh.userData.obstacle = true;
      } else if (role === 'solidWall') {
        mesh.userData.obstacle = true;
        mesh.userData.walkable = false;
      } else if (role === 'thin') {
        mesh.userData.obstacle = true;
        mesh.userData.isThinBarrier = true;
        mesh.userData.walkable = false;
      } else if (role === 'nonObstacle') {
        mesh.userData.obstacle = false;
      } else if (matKey === 'urbanFenceIron') {
        mesh.userData.obstacle = true;
        mesh.userData.isThinBarrier = true;
        mesh.userData.walkable = false;
      }
      tileGroup.add(mesh);

      triangles += Math.round(arr.length / 9);
      meshes++;
    }

    if (tile.outlines && tile.outlines.length >= 6) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(tile.outlines, 3));
      setStaticBounds(lineGeo);
      const lines = new THREE.LineSegments(lineGeo, materialLib.get('outlineSoft'));
      lines.name = `${tileGroup.name}_Outlines`;
      lines.renderOrder = 2;
      lines.userData.isOutline = true;
      lines.userData.obstacle = false;
      lines.userData.cpuReleaseMode = 'fullStatic';
      lines.raycast = () => {};
      tileGroup.add(lines);
      outlineLines++;
    }

    tile.buckets.clear();
    tile.outlines.length = 0;

    if (tileGroup.children.length > 0) {
      group.add(tileGroup);
      tileCount++;
    }
  }
  tileSys.tiles.clear();

  // 组装共享 InstancedMesh 桶（树木原型自动绑定 Alpha-Cutout 写实叶簇双态材质与树叶镂空深度投影）
  const instGroup = new THREE.Group();
  instGroup.name = `${name}_Instanced`;
  let botanicalPack = null;
  for (const proto of tileSys.prototypes.values()) {
    const count = proto.matrices.length;
    if (count === 0) continue;

    let mat = null;
    let depthMat = null;
    if (proto.botanicalKey) {
      if (!botanicalPack) botanicalPack = getBotanicalMaterialPack(materialLib);
      mat = botanicalPack.materials[proto.botanicalKey] || null;
      depthMat = botanicalPack.depthMaterials[proto.botanicalKey] || null;
    }
    if (!mat) {
      mat = materialLib.get(proto.matKey);
    }

    const im = new THREE.InstancedMesh(proto.geometry, mat, count);
    im.name = `${name}_Inst_${proto.key}`;
    im.castShadow = proto.castShadow;
    im.receiveShadow = proto.receiveShadow;
    if (typeof proto.obstacle === 'boolean') {
      im.userData.obstacle = proto.obstacle;
    } else if (proto.botanicalKey === 'bark') {
      im.userData.obstacle = true;
    }
    if (proto.isThinBarrier) {
      im.userData.isThinBarrier = true;
    }
    if (depthMat) {
      im.customDepthMaterial = depthMat;
    }

    // 为每株乔木/榕树/棕榈/洋紫荆赋予确定性单株明暗色差（南国深翠绿 / 明媚柔粉紫自然层次，零额外 Draw Call）
    const isCanopyInst =
      proto.botanicalKey === 'broadleafLight' ||
      proto.botanicalKey === 'broadleafDark' ||
      proto.botanicalKey === 'bauhinia' ||
      proto.botanicalKey === 'palm';
    const instCol = isCanopyInst ? new THREE.Color() : null;

    for (let i = 0; i < count; i++) {
      const m4 = proto.matrices[i];
      im.setMatrixAt(i, m4);
      if (instCol) {
        const px = m4.elements[12];
        const pz = m4.elements[14];
        const h1 = Math.abs(Math.sin(px * 0.137 + pz * 0.219) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(px * 0.311 - pz * 0.173) * 24634.6345) % 1;
        if (proto.botanicalKey === 'bauhinia') {
          // 明媚柔粉紫单株变化（略偏樱粉 / 柔紫 / 珍珠浅粉）
          const lum = 0.88 + h1 * 0.18;
          instCol.setRGB(lum * (1.02 - h2 * 0.05), lum * (0.94 + h2 * 0.08), lum * (0.98 + h2 * 0.06));
        } else if (proto.botanicalKey === 'broadleafDark') {
          // 南国老榕深翠绿单株明暗层次
          const lum = 0.80 + h1 * 0.26;
          instCol.setRGB(lum * (0.94 + h2 * 0.08), lum * (1.02 + h2 * 0.04), lum * (0.92 + (1 - h2) * 0.08));
        } else if (proto.botanicalKey === 'palm') {
          // 热带棕榈翠绿明暗层次
          const lum = 0.84 + h1 * 0.24;
          instCol.setRGB(lum * (0.97 + h2 * 0.07), lum * 1.03, lum * (0.90 + (1 - h2) * 0.06));
        } else {
          // 南国香樟深翠/春芽新绿单株层次
          const lum = 0.82 + h1 * 0.28;
          instCol.setRGB(lum * (0.95 + h2 * 0.09), lum * (1.03 + h2 * 0.04), lum * (0.90 + (1 - h2) * 0.08));
        }
        im.setColorAt(i, instCol);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    instGroup.add(im);

    instancedMeshes++;
    instanceCount += count;
    const vertCount = proto.geometry.attributes.position ? proto.geometry.attributes.position.count : 0;
    triangles += Math.round((vertCount / 3) * count);
    proto.matrices.length = 0;
  }
  tileSys.prototypes.clear();
  if (instGroup.children.length > 0) {
    group.add(instGroup);
  }

  group.userData.stats = {
    triangles,
    meshes,
    instancedMeshes,
    instanceCount,
    outlineLines,
    nanVertices,
    tileCount,
  };

  return group;
}
