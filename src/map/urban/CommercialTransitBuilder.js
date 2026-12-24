import { addBench as benchSeats } from '../RestSpots.js';
import * as THREE from 'three';
import { isInsidePlinth } from '../MapBounds.js';
import {
  createUrbanTileSystem,
  buildPerimeterWallWithGates,
  buildOrientedGroundRect,
  registerTreePrototypes,
  addUrbanTree,
  finalizeUrbanGroup,
} from './UrbanDistrictKit.js';

/**
 * 阶段 4.7 Wave 2 — 商业综合体 / 市民广场 / 交通枢纽三大核心功能区 3D 精雕构建器
 * - Category 4 — 商超 (UrbanMalls): 开放式商业前场铺装、现代玻璃钢构悬挑雨棚、高耸商业标识立牌、规整地面停车位与棕榈/洋紫荆景观
 * - Category 6 — 广场 (UrbanPlazas): 多色花岗岩几何拼花广场、八边形阶梯中心台座+旱喷/现代雕塑、钢木遮阳廊架、石凳灯杆与 OSM 运动场（含独立球场）
 * - Category 7 — 车站 (UrbanStations): 柳州站/柳州北站/汽车总站/汽车南站 宏伟站前花岗岩广场、V形斜撑展翼落客大雨棚、公交出租车岛台候车亭、防撞柱与交通导视高塔
 *
 * 严格约束：
 * - 零 NaN 顶点、零穿路/穿楼/入水/侵地标、所有垂直构件扎根地形 -0.35m~-0.60m 绝不悬空；
 * - 铺装层严格分层错峰（0.055m -> 0.080m -> 0.100m -> 0.128m）配合材质 polygonOffset，零 Z-fighting；
 * - 严格复用 ClayToonMaterialLibrary，支持 B 键白膜 ↔ 三渲二淡彩零重建切换。
 */

const PLINTH_MARGIN = -8.0;

/* ============================================================================
 * 1. 确定性随机、坐标变换与实心几何辅助工具
 * ============================================================================ */

function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function rectToWorld(rect, lx, lz) {
  const c = Math.cos(rect.rotY || 0);
  const s = Math.sin(rect.rotY || 0);
  return [rect.cx + lx * c + lz * s, rect.cz - lx * s + lz * c];
}

function worldToRectLocal(rect, wx, wz) {
  const dx = wx - rect.cx;
  const dz = wz - rect.cz;
  const c = Math.cos(rect.rotY || 0);
  const s = Math.sin(rect.rotY || 0);
  return [dx * c - dz * s, dx * s + dz * c];
}

function pointInsideOrientedRect(wx, wz, rect, pad = 0) {
  const [lx, lz] = worldToRectLocal(rect, wx, wz);
  return Math.abs(lx) <= rect.w * 0.5 + pad && Math.abs(lz) <= rect.d * 0.5 + pad;
}

function gateBasis(gate) {
  const len = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / len;
  const nz = (gate.nz || 1) / len;
  // rotY = atan2(nx, nz) => 局部 +Z = (nx, nz) 朝外, 局部 +X = (nz, -nx) 沿门宽切线
  const rotY = Math.atan2(nx, nz);
  const tx = nz;
  const tz = -nx;
  return {
    nx,
    nz,
    tx,
    tz,
    rotY,
    toW: (u, v) => [gate.x + tx * u + nx * v, gate.z + tz * u + nz * v],
  };
}

/**
 * 保证朝向参考法线 refDir 的实心四边形（杜绝任意斜面法线翻转）
 */
function addOrientedQuad(tileSys, matKey, p0, p1, p2, p3, refDir) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const dot = nx * refDir[0] + ny * refDir[1] + nz * refDir[2];
  if (dot >= 0) {
    tileSys.addQuad(matKey, p0, p1, p2, p3);
  } else {
    tileSys.addQuad(matKey, p0, p3, p2, p1);
  }
}

/**
 * 实心任意两点 3D 斜撑圆管/棱柱（适用于 V 形钢柱、篮球架鹅颈臂、雕塑斜拱）
 */
function addStrut(tileSys, matKey, p0, p1, radius, segs = 6) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 1e-3 && radius > 1e-4)) return;

  const ux = dx / len, uy = dy / len, uz = dz / len;
  const rx = Math.abs(uy) < 0.9 ? 0 : 1;
  const ry = Math.abs(uy) < 0.9 ? 1 : 0;
  const rz = 0;

  // e1 = normalize(ref × u), e2 = u × e1 => e1 × e2 = u
  let e1x = ry * uz - rz * uy;
  let e1y = rz * ux - rx * uz;
  let e1z = rx * uy - ry * ux;
  const e1Len = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= e1Len; e1y /= e1Len; e1z /= e1Len;

  const e2x = uy * e1z - uz * e1y;
  const e2y = uz * e1x - ux * e1z;
  const e2z = ux * e1y - uy * e1x;

  const step = (Math.PI * 2) / segs;
  const ringB = new Array(segs);
  const ringT = new Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = i * step;
    const ca = Math.cos(a) * radius;
    const sa = Math.sin(a) * radius;
    const ox = ca * e1x + sa * e2x;
    const oy = ca * e1y + sa * e2y;
    const oz = ca * e1z + sa * e2z;
    ringB[i] = [p0[0] + ox, p0[1] + oy, p0[2] + oz];
    ringT[i] = [p1[0] + ox, p1[1] + oy, p1[2] + oz];
  }

  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    tileSys.addQuad(matKey, ringB[i], ringB[j], ringT[j], ringT[i]);
    tileSys.addTri(matKey, p1[0], p1[1], p1[2], ringT[i][0], ringT[i][1], ringT[i][2], ringT[j][0], ringT[j][1], ringT[j][2]);
    tileSys.addTri(matKey, p0[0], p0[1], p0[2], ringB[j][0], ringB[j][1], ringB[j][2], ringB[i][0], ringB[i][1], ringB[i][2]);
  }
}

/**
 * 实心展翼斜坡雨棚翼板（沿局部 X 跨长 lenX，沿局部 Z 从 z0 展至 z1，高程从 y0 缓升至 y1，厚 thick）
 */
function addSlopedWingSlab(tileSys, matKey, rect, x0, x1, z0, z1, y0, y1, thick, withOutline = false) {
  if (Math.abs(x1 - x0) < 0.1 || Math.abs(z1 - z0) < 0.1) return;
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const za = z0, zb = z1;
  const toP = (lx, ly, lz) => {
    const [wx, wz] = rectToWorld(rect, lx, lz);
    return [wx, ly, wz];
  };

  const b00 = toP(xa, y0, za);
  const b10 = toP(xb, y0, za);
  const b11 = toP(xb, y1, zb);
  const b01 = toP(xa, y1, zb);

  const t00 = toP(xa, y0 + thick, za);
  const t10 = toP(xb, y0 + thick, za);
  const t11 = toP(xb, y1 + thick, zb);
  const t01 = toP(xa, y1 + thick, zb);

  const c = Math.cos(rect.rotY || 0);
  const s = Math.sin(rect.rotY || 0);
  const dirPosX = [c, 0, -s];
  const dirNegX = [-c, 0, s];
  const zSign = zb >= za ? 1 : -1;
  const dirZOut = [s * zSign, 0, c * zSign];
  const dirZIn = [-s * zSign, 0, -c * zSign];

  addOrientedQuad(tileSys, matKey, t00, t10, t11, t01, [0, 1, 0]);
  addOrientedQuad(tileSys, matKey, b00, b01, b11, b10, [0, -1, 0]);
  addOrientedQuad(tileSys, matKey, b01, b11, t11, t01, dirZOut);
  addOrientedQuad(tileSys, matKey, b00, t00, t10, b10, dirZIn);
  addOrientedQuad(tileSys, matKey, b10, t10, t11, b11, dirPosX);
  addOrientedQuad(tileSys, matKey, b00, b01, t01, t00, dirNegX);

  if (withOutline) {
    tileSys.addLineSegment(t00[0], t00[1], t00[2], t10[0], t10[1], t10[2]);
    tileSys.addLineSegment(t10[0], t10[1], t10[2], t11[0], t11[1], t11[2]);
    tileSys.addLineSegment(t11[0], t11[1], t11[2], t01[0], t01[1], t01[2]);
    tileSys.addLineSegment(t01[0], t01[1], t01[2], t00[0], t00[1], t00[2]);
  }
}

function makeOctagonRing(cx, cz, radius, rotY = Math.PI / 8) {
  const ring = [];
  for (let i = 0; i < 8; i++) {
    const a = rotY + (i / 8) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * radius, cz - Math.sin(a) * radius]);
  }
  return ring;
}

/**
 * 在一个定向 openRect 内通过 2D 最大净空矩形求解器提取 1~2 块完全无穿路、无压楼、无入水、无重叠的安全平坦子矩形
 */
function findClearSubRects(rawRect, guard, opts = {}) {
  if (!rawRect || !(rawRect.w >= 8 && rawRect.d >= 8)) return [];
  const margin = opts.edgeMargin ?? 1.4;
  const maxSpan = opts.maxSpan ?? 160;
  const roadMargin = opts.roadMargin ?? 1.4;
  const bldgMargin = opts.bldgMargin ?? 1.4;
  const maxSlope = opts.maxSlope ?? 0.22;
  const minW = opts.minW ?? 9;
  const minD = opts.minD ?? 9;
  const excludeRects = opts.excludeRects || [];
  const maxResults = opts.maxResults ?? 1;

  const effW = Math.min(maxSpan, Math.max(0, rawRect.w - margin * 2));
  const effD = Math.min(maxSpan, Math.max(0, rawRect.d - margin * 2));
  if (effW < minW || effD < minD) return [];

  const rect = { cx: rawRect.cx, cz: rawRect.cz, w: effW, d: effD, rotY: rawRect.rotY || 0 };

  function isCellPointClear(wx, wz) {
    if (!isInsidePlinth(wx, wz, PLINTH_MARGIN)) return false;
    if (guard.isInLandmark(wx, wz)) return false;
    if (guard.isInWater(wx, wz)) return false;
    if (guard.sampleSlope(wx, wz) > maxSlope) return false;
    if (guard.roadClearance(wx, wz, 14) < roadMargin) return false;
    if (guard.elevatedClearance(wx, wz, 14) < 1.6) return false;
    if (!guard.isBuildingFree(wx, wz, bldgMargin)) return false;
    for (let i = 0; i < excludeRects.length; i++) {
      if (pointInsideOrientedRect(wx, wz, excludeRects[i], 0.8)) return false;
    }
    return true;
  }

  const cellSize = Math.max(5.5, Math.min(11, Math.max(effW, effD) / 14));
  const cols = Math.max(2, Math.min(22, Math.round(effW / cellSize)));
  const rows = Math.max(2, Math.min(22, Math.round(effD / cellSize)));
  const cw = effW / cols;
  const cd = effD / rows;

  const grid = new Uint8Array(rows * cols);
  let clearCells = 0;
  for (let r = 0; r < rows; r++) {
    const lz = -effD * 0.5 + (r + 0.5) * cd;
    for (let c = 0; c < cols; c++) {
      const lx = -effW * 0.5 + (c + 0.5) * cw;
      const [wx, wz] = rectToWorld(rect, lx, lz);
      // 顺带校验单元四角之一点确保边界不擦路
      const ok = isCellPointClear(wx, wz);
      if (ok) {
        grid[r * cols + c] = 1;
        clearCells++;
      }
    }
  }
  if (clearCells === 0) return [];

  const results = [];
  for (let iter = 0; iter < maxResults; iter++) {
    // 经典直方图最大全 1 子矩形算法 O(rows * cols)
    const heights = new Int32Array(cols);
    let bestArea = 0;
    let bestBox = null;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        heights[c] = grid[r * cols + c] === 1 ? heights[c] + 1 : 0;
      }
      const stack = [];
      for (let c = 0; c <= cols; c++) {
        const curH = c === cols ? 0 : heights[c];
        while (stack.length > 0 && heights[stack[stack.length - 1]] > curH) {
          const h = heights[stack.pop()];
          const left = stack.length === 0 ? 0 : stack[stack.length - 1] + 1;
          const widthCells = c - left;
          const subW = widthCells * cw;
          const subD = h * cd;
          if (subW >= minW && subD >= minD) {
            const area = subW * subD;
            if (area > bestArea) {
              bestArea = area;
              bestBox = { c0: left, c1: c - 1, r0: r - h + 1, r1: r };
            }
          }
        }
        stack.push(c);
      }
    }

    if (!bestBox) break;
    const lxMid = -effW * 0.5 + ((bestBox.c0 + bestBox.c1 + 1) * 0.5) * cw;
    const lzMid = -effD * 0.5 + ((bestBox.r0 + bestBox.r1 + 1) * 0.5) * cd;
    const subW = (bestBox.c1 - bestBox.c0 + 1) * cw;
    const subD = (bestBox.r1 - bestBox.r0 + 1) * cd;
    const [scx, scz] = rectToWorld(rect, lxMid, lzMid);

    // 校验中心 + 四角 + 四边中点都在安全区内，严防商业地坪压占市政道路或侵入高架投影
    const subRect = { cx: scx, cz: scz, w: subW, d: subD, rotY: rect.rotY };
    const hw = subW * 0.46, hd = subD * 0.46;
    let cornersOk = true;
    for (const [cxOff, czOff] of [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0]]) {
      const [px, pz] = rectToWorld(subRect, cxOff, czOff);
      if (
        !isInsidePlinth(px, pz, PLINTH_MARGIN) ||
        guard.isInWater(px, pz) ||
        guard.isInLandmark(px, pz) ||
        guard.roadClearance(px, pz, 12) < 1.2 ||
        guard.elevatedClearance(px, pz, 14) < 2.2
      ) {
        cornersOk = false;
        break;
      }
    }

    // 标记已占单元
    for (let r = bestBox.r0; r <= bestBox.r1; r++) {
      for (let c = bestBox.c0; c <= bestBox.c1; c++) {
        grid[r * cols + c] = 0;
      }
    }

    if (cornersOk) {
      results.push(subRect);
    }
  }

  return results;
}

/**
 * 检查小地块中心或矩形内某个局部位置是否适合落放实心构筑物
 */
function isRectFootprintClear(rect, lx, lz, halfW, halfD, guard, roadMargin = 1.6, maxSlope = 0.20) {
  const pts = [
    [lx, lz],
    [lx - halfW, lz - halfD],
    [lx + halfW, lz - halfD],
    [lx + halfW, lz + halfD],
    [lx - halfW, lz + halfD],
  ];
  for (let i = 0; i < pts.length; i++) {
    const [wx, wz] = rectToWorld(rect, pts[i][0], pts[i][1]);
    if (!guard.isClearForProp(wx, wz, 0.9, roadMargin, maxSlope)) return false;
  }
  return true;
}

/**
 * 采样局部矩形区域的地面高程区间 [minY, avgY, maxY]（用于斜坡扎根防浮）
 */
function sampleRectGroundStats(rect, lx, lz, halfW, halfD, guard) {
  const samples = [
    [lx, lz],
    [lx - halfW, lz - halfD],
    [lx + halfW, lz - halfD],
    [lx + halfW, lz + halfD],
    [lx - halfW, lz + halfD],
  ];
  let minY = Infinity, maxY = -Infinity, sumY = 0;
  for (let i = 0; i < samples.length; i++) {
    const [wx, wz] = rectToWorld(rect, samples[i][0], samples[i][1]);
    const y = guard.sampleGroundY(wx, wz);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumY += y;
  }
  return { minY, maxY, avgY: sumY / samples.length };
}

/* ============================================================================
 * 2. 共享实例化城市家具原型（防撞立柱、花岗岩木凳、现代广场灯杆）
 * ============================================================================ */

function mergeNonIndexedGeos(geos) {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;
  const positions = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIndexed) {
    positions.set(g.attributes.position.array, offset);
    offset += g.attributes.position.array.length;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

let _cachedFurnitureProtos = null;

function getSharedFurniturePrototypes() {
  if (_cachedFurnitureProtos) return _cachedFurnitureProtos;

  // 1. 不锈钢防撞隔离柱（下扎 -0.30m，柱高 0.85m）
  const bollardShaft = new THREE.CylinderGeometry(0.095, 0.11, 1.15, 7);
  bollardShaft.translate(0, 0.275, 0);
  const bollardCap = new THREE.CylinderGeometry(0.105, 0.105, 0.08, 7);
  bollardCap.translate(0, 0.88, 0);

  // 2. 花岗岩+实木条现代广场长凳（长 2.4m，深 0.56m，高 0.48m，基座下扎 -0.30m）
  const legL = new THREE.BoxGeometry(0.24, 0.72, 0.48);
  legL.translate(-0.85, 0.06, 0);
  const legR = new THREE.BoxGeometry(0.24, 0.72, 0.48);
  legR.translate(0.85, 0.06, 0);
  const benchBase = mergeNonIndexedGeos([legL, legR]);

  const benchSeat = new THREE.BoxGeometry(2.4, 0.10, 0.56);
  benchSeat.translate(0, 0.47, 0);

  // 3. 现代城市广场双臂/悬臂灯杆（下扎 -0.35m，杆高 5.2m）
  const poleBase = new THREE.CylinderGeometry(0.18, 0.22, 0.85, 6);
  poleBase.translate(0, 0.075, 0);
  const poleShaft = new THREE.CylinderGeometry(0.075, 0.11, 4.75, 6);
  poleShaft.translate(0, 2.85, 0);
  const poleArm = new THREE.BoxGeometry(1.15, 0.08, 0.10);
  poleArm.translate(0, 5.18, 0);
  const lampPole = mergeNonIndexedGeos([poleBase, poleShaft, poleArm]);

  const headL = new THREE.BoxGeometry(0.42, 0.12, 0.24);
  headL.translate(-0.56, 5.16, 0);
  const headR = new THREE.BoxGeometry(0.42, 0.12, 0.24);
  headR.translate(0.56, 5.16, 0);
  const lampHead = mergeNonIndexedGeos([headL, headR]);

  _cachedFurnitureProtos = {
    bollardPost: { geometry: mergeNonIndexedGeos([bollardShaft]), matKey: 'urbanCanopySteel', obstacle: true, isThinBarrier: true },
    bollardCap: { geometry: mergeNonIndexedGeos([bollardCap]), matKey: 'urbanCanopyWhite', obstacle: false },
    benchBase: { geometry: benchBase, matKey: 'urbanPlazaDark', obstacle: true },
    benchSeat: { geometry: mergeNonIndexedGeos([benchSeat]), matKey: 'urbanParkWood', obstacle: true, isThinBarrier: true },
    lampPole: { geometry: lampPole, matKey: 'urbanCanopySteel', obstacle: true },
    lampHead: { geometry: mergeNonIndexedGeos([headL, headR]), matKey: 'urbanCanopyWhite', obstacle: false },
  };
  return _cachedFurnitureProtos;
}

function registerUrbanFurniturePrototypes(tileSys) {
  registerTreePrototypes(tileSys);
  const protos = getSharedFurniturePrototypes();
  for (const [key, spec] of Object.entries(protos)) {
    tileSys.registerPrototype(key, spec.geometry, spec.matKey, {
      castShadow: key !== 'bollardCap',
      receiveShadow: true,
      obstacle: spec.obstacle,
      isThinBarrier: spec.isThinBarrier,
    });
  }
}

function addBollard(tileSys, x, y, z, scale = 1.0) {
  tileSys.addInstanceTRS('bollardPost', x, y, z, 0, scale, scale, scale);
  tileSys.addInstanceTRS('bollardCap', x, y, z, 0, scale, scale, scale);
}

function addBench(tileSys, x, y, z, rotY = 0, scale = 1.0) {
  benchSeats(tileSys, x, y + 0.52 * scale, z, rotY, 2.4 * scale, '石墩长椅');
  tileSys.addInstanceTRS('benchBase', x, y, z, rotY, scale, scale, scale);
  tileSys.addInstanceTRS('benchSeat', x, y, z, rotY, scale, scale, scale);
}

function addLightPole(tileSys, x, y, z, rotY = 0, scale = 1.0) {
  tileSys.addInstanceTRS('lampPole', x, y, z, rotY, scale, scale, scale);
  tileSys.addInstanceTRS('lampHead', x, y, z, rotY, scale, scale, scale);
}

/* ============================================================================
 * 3. 共享运动场地构建器（篮球场 + 立体篮架、网球场 + 球网、大型多场区细分、健身区）
 * ============================================================================ */

function emitCourtLineStrip(tileSys, rect, lx, lz, w, d, mapCtx, yOffset = 0.132) {
  const [wx, wz] = rectToWorld(rect, lx, lz);
  buildOrientedGroundRect(tileSys, wx, wz, w, d, rect.rotY, yOffset, 0.0, 'urbanCourtLine', mapCtx);
}

function buildSingleBasketballCourt(tileSys, guard, mapCtx, courtRect) {
  const { cx, cz, w, d, rotY } = courtRect;
  const playL = Math.min(28.0, Math.max(16.0, w - 2.4));
  const playW = Math.min(15.0, Math.max(9.5, d - 2.0));

  // 1. 红色外围缓冲区 + 蓝色主球场面层（分层错峰，零闪面）
  buildOrientedGroundRect(tileSys, cx, cz, w, d, rotY, 0.075, 0.42, 'urbanTrackRed', mapCtx);
  buildOrientedGroundRect(tileSys, cx, cz, playL, playW, rotY, 0.102, 0.08, 'urbanCourtBlue', mapCtx);

  // 2. 白色标准标线（边线、端线、中线、中圈、油漆区）
  const lw = 0.18;
  const hl = playL * 0.5;
  const hw = playW * 0.5;
  emitCourtLineStrip(tileSys, courtRect, 0, -hw, playL + lw, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, hw, playL + lw, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, -hl, 0, lw, playW, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, hl, 0, lw, playW, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, 0, lw, playW, mapCtx);

  // 中圈（八边形环状细线）
  const rMid = Math.min(1.8, playW * 0.13);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    const mx = (Math.cos(a0) + Math.cos(a1)) * 0.5 * rMid;
    const mz = (Math.sin(a0) + Math.sin(a1)) * 0.5 * rMid;
    const segLen = Math.hypot(Math.cos(a1) - Math.cos(a0), Math.sin(a1) - Math.sin(a0)) * rMid;
    const segRot = rotY + Math.atan2(-(Math.sin(a1) - Math.sin(a0)), Math.cos(a1) - Math.cos(a0));
    const [wx, wz] = rectToWorld(courtRect, mx, mz);
    buildOrientedGroundRect(tileSys, wx, wz, segLen + 0.08, lw, segRot, 0.132, 0.0, 'urbanCourtLine', mapCtx);
  }

  // 两端限制区（油漆区框线）
  const keyL = Math.min(5.6, playL * 0.21);
  const keyW = Math.min(4.8, playW * 0.34);
  for (const side of [-1, 1]) {
    const kx = side * (hl - keyL * 0.5);
    emitCourtLineStrip(tileSys, courtRect, kx, -keyW * 0.5, keyL, lw, mapCtx);
    emitCourtLineStrip(tileSys, courtRect, kx, keyW * 0.5, keyL, lw, mapCtx);
    emitCourtLineStrip(tileSys, courtRect, side * (hl - keyL), 0, lw, keyW, mapCtx);

    // 3D 立体篮球架（底座 + 立柱 + 悬臂 + 白色篮板 + 红色篮筐）
    const [bx, bz] = rectToWorld(courtRect, side * (hl + 0.75), 0);
    if (guard.isClearForProp(bx, bz, 0.8, 1.0, 0.25)) {
      const gy = guard.sampleGroundY(bx, bz);
      // 配重箱与主立柱
      tileSys.addGroundedBox('urbanCanopySteel|solid', bx, gy, bz, 0.72, 0.65, 0.92, rotY, 0.40, false);
      const [px, pz] = rectToWorld(courtRect, side * (hl + 0.58), 0);
      const [ax, az] = rectToWorld(courtRect, side * (hl - 0.55), 0);
      addStrut(tileSys, 'urbanCanopySteel|thin', [px, gy + 0.4, pz], [px, gy + 3.45, pz], 0.09, 6);
      addStrut(tileSys, 'urbanCanopySteel|thin', [px, gy + 3.40, pz], [ax, gy + 3.35, az], 0.075, 6);
      // 篮板与篮筐
      const [bbx, bbz] = rectToWorld(courtRect, side * (hl - 0.62), 0);
      tileSys.addBox('urbanCanopyWhite|solid', bbx, gy + 3.35, bbz, 0.09, 1.05, 1.80, rotY, true);
      const [rx, rz] = rectToWorld(courtRect, side * (hl - 0.95), 0);
      tileSys.addCylinder('urbanBarrierRed', rx, gy + 2.98, rz, 0.24, 0.24, 0.07, 8);
    }
  }
}

function buildSingleTennisCourt(tileSys, guard, mapCtx, courtRect) {
  const { cx, cz, w, d, rotY } = courtRect;
  const playL = Math.min(23.77, Math.max(16.0, w - 2.0));
  const playW = Math.min(10.97, Math.max(7.8, d - 1.6));

  // 1. 绿地外区 + 经典硬地蓝内场
  buildOrientedGroundRect(tileSys, cx, cz, w, d, rotY, 0.075, 0.42, 'urbanTurfGreen', mapCtx);
  buildOrientedGroundRect(tileSys, cx, cz, playL, playW, rotY, 0.102, 0.08, 'urbanCourtBlue', mapCtx);

  // 2. 白色标准标线（双打边线、单打边线、发球线、中发球线）
  const lw = 0.14;
  const hl = playL * 0.5;
  const hw = playW * 0.5;
  const sw = hw * 0.75;
  const srvX = hl * 0.54;

  emitCourtLineStrip(tileSys, courtRect, 0, -hw, playL + lw, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, hw, playL + lw, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, -sw, playL, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, sw, playL, lw, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, -hl, 0, lw, playW, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, hl, 0, lw, playW, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, -srvX, 0, lw, sw * 2, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, srvX, 0, lw, sw * 2, mapCtx);
  emitCourtLineStrip(tileSys, courtRect, 0, 0, srvX * 2, lw, mapCtx);

  // 3. 中央立体球网（两侧钢柱 + 白色顶带 + 深色网体）
  const netHalf = hw + 0.65;
  const [nLx, nLz] = rectToWorld(courtRect, 0, -netHalf);
  const [nRx, nRz] = rectToWorld(courtRect, 0, netHalf);
  const gy = guard.sampleGroundY(cx, cz);
  tileSys.addCylinder('urbanCanopySteel|thin', nLx, gy - 0.25, nLz, 0.06, 0.06, 1.32, 6);
  tileSys.addCylinder('urbanCanopySteel|thin', nRx, gy - 0.25, nRz, 0.06, 0.06, 1.32, 6);
  tileSys.addBox('urbanFenceIron', cx, gy + 0.56, cz, 0.05, 0.88, netHalf * 2, rotY, false);
  tileSys.addBox('urbanCanopyWhite|thin', cx, gy + 1.03, cz, 0.07, 0.09, netHalf * 2, rotY, false);
}

function buildFitnessPad(tileSys, guard, mapCtx, courtRect) {
  const { cx, cz, w, d, rotY } = courtRect;
  buildOrientedGroundRect(tileSys, cx, cz, w, d, rotY, 0.075, 0.42, 'urbanPlazaWarm', mapCtx);
  buildOrientedGroundRect(tileSys, cx, cz, Math.max(4, w - 1.6), Math.max(4, d - 1.6), rotY, 0.10, 0.06, 'urbanTrackRed', mapCtx);
  // 简易户外全民健身双杠/单杠器材架
  const count = Math.min(4, Math.max(2, Math.floor(w / 5)));
  for (let i = 0; i < count; i++) {
    const lx = -w * 0.32 + (count > 1 ? (i / (count - 1)) * w * 0.64 : 0);
    const [wx, wz] = rectToWorld(courtRect, lx, 0);
    if (!guard.isClearForProp(wx, wz, 0.8, 1.2, 0.22)) continue;
    const gy = guard.sampleGroundY(wx, wz);
    const [ax, az] = rectToWorld(courtRect, lx, -0.75);
    const [bx, bz] = rectToWorld(courtRect, lx, 0.75);
    tileSys.addCylinder('urbanCanopySteel|thin', ax, gy - 0.25, az, 0.06, 0.06, 2.35, 6);
    tileSys.addCylinder('urbanCanopySteel|thin', bx, gy - 0.25, bz, 0.06, 0.06, 2.35, 6);
    tileSys.addBox('urbanGateAccent', wx, gy + 2.08, wz, 0.08, 0.08, 1.55, rotY, false);
  }
}

/**
 * 渲染任意 OSM 运动场（自动归一化长轴沿局部 X、自动处理超大型多场综合区）
 * 返回实际渲染的球场个数
 */
function buildSportsPitch(tileSys, guard, mapCtx, pitch) {
  if (!pitch || !(pitch.w >= 8 && pitch.d >= 6)) return 0;
  let w = pitch.w;
  let d = pitch.d;
  let rotY = pitch.rotY || 0;
  if (d > w) {
    const tmp = w;
    w = d;
    d = tmp;
    rotY += Math.PI * 0.5;
  }

  const baseRect = { cx: pitch.cx, cz: pitch.cz, w, d, rotY };
  const sport = String(pitch.sport || 'basketball').toLowerCase();

  // 超大型 OSM 运动区（如柳州市体育中心广场 185×145m）：自动划分为规整多片标准户外篮球/网球场集群
  if (w > 52 || d > 36) {
    const cellW = 35.0;
    const cellD = 22.0;
    const cols = Math.min(3, Math.max(1, Math.floor((w - 10) / cellW)));
    const rows = Math.min(3, Math.max(1, Math.floor((d - 10) / cellD)));
    let built = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (built >= 6) break;
        const lx = (c - (cols - 1) * 0.5) * cellW;
        const lz = (r - (rows - 1) * 0.5) * cellD;
        const [scx, scz] = rectToWorld(baseRect, lx, lz);
        const subRect = { cx: scx, cz: scz, w: 30.0, d: 16.5, rotY };
        if (!isRectFootprintClear(subRect, 0, 0, 13.5, 7.2, guard, 1.5, 0.16)) continue;
        if (r === rows - 1 && rows >= 2 && c === cols - 1) {
          buildSingleTennisCourt(tileSys, guard, mapCtx, { cx: scx, cz: scz, w: 26.0, d: 13.5, rotY });
        } else {
          buildSingleBasketballCourt(tileSys, guard, mapCtx, subRect);
        }
        built++;
      }
    }
    return built;
  }

  // 标准尺寸单场安全校验
  if (!isRectFootprintClear(baseRect, 0, 0, w * 0.42, d * 0.42, guard, 1.2, 0.18)) {
    return 0;
  }

  if (sport.includes('tennis')) {
    buildSingleTennisCourt(tileSys, guard, mapCtx, baseRect);
  } else if (sport.includes('basket') || sport.includes('multi')) {
    buildSingleBasketballCourt(tileSys, guard, mapCtx, baseRect);
  } else {
    buildFitnessPad(tileSys, guard, mapCtx, baseRect);
  }
  return 1;
}

/* ============================================================================
 * 4. 共享建筑构件：商业标识立牌、现代玻璃钢构雨棚、地面停车位、花坛绿化
 * ============================================================================ */

/**
 * 现代商业标识立牌塔（Totem Pylon）或交通枢纽导视塔
 */
function buildTotemPylon(tileSys, guard, x, z, rotY, height = 8.5, isTransit = false) {
  const gy = guard.sampleGroundY(x, z);
  const skirt = 0.55;
  const w = isTransit ? 2.1 : 1.85;
  const d = isTransit ? 0.85 : 0.72;

  // 阶梯深灰花岗岩底座
  tileSys.addGroundedBox('urbanPlazaDark|solid', x, gy, z, w + 0.9, 0.55, d + 0.75, rotY, skirt, true);
  tileSys.addBox('urbanWallCap', x, gy + 0.65, z, w + 0.45, 0.20, d + 0.35, rotY, false);

  // 钢骨中心脊椎 + 错层现代标识面板
  tileSys.addBox('urbanCanopySteel|solid', x, gy + 0.75 + height * 0.5, z, w * 0.34, height, d + 0.14, rotY, true);
  const bodyMat = isTransit ? 'urbanCanopyWhite|solid' : 'urbanGateArch';
  tileSys.addBox(bodyMat, x, gy + 0.75 + height * 0.47, z, w, height * 0.90, d, rotY, true);

  // 顶部与腰部发光视觉效果色带（陶红/亮白灯箱饰带）
  tileSys.addBox('urbanGateAccent', x, gy + height * 0.86, z, w + 0.14, height * 0.14, d + 0.12, rotY, false);
  tileSys.addBox('urbanCanopyWhite|solid', x, gy + height * 0.66, z, w + 0.10, height * 0.08, d + 0.10, rotY, false);
  if (isTransit) {
    // 交通枢纽标识顶冠翼片
    tileSys.addBox('urbanCanopySteel|solid', x, gy + 0.75 + height + 0.16, z, w + 0.7, 0.26, d + 0.35, rotY, true);
  }
}

/**
 * 现代商业悬挑玻璃钢构入口雨棚（Mall Entry Canopy）
 */
function buildCommercialEntryCanopy(tileSys, guard, rect, lx, lz, spanW, spanD) {
  if (!isRectFootprintClear(rect, lx, lz, spanW * 0.48, spanD * 0.48, guard, 1.8, 0.16)) {
    return false;
  }
  const { minY, maxY, avgY } = sampleRectGroundStats(rect, lx, lz, spanW * 0.45, spanD * 0.45, guard);
  if (maxY - minY > 1.6) return false;

  const rotY = rect.rotY || 0;
  const clearH = 4.9 + Math.min(1.4, spanW * 0.03);
  const roofY = avgY + clearH;
  const skirt = (avgY - minY) + 0.55;

  // 1. 两侧钢构主立柱（略微内缩形成现代大悬挑）
  const cols = Math.max(2, Math.min(4, Math.round(spanW / 7.5) + 1));
  const colSpanW = spanW * 0.74;
  const colSpanD = spanD * 0.56;
  for (let i = 0; i < cols; i++) {
    const u = cols === 1 ? 0 : -colSpanW * 0.5 + (i / (cols - 1)) * colSpanW;
    for (const vSide of [-1, 1]) {
      const v = vSide * colSpanD * 0.5;
      const [px, pz] = rectToWorld(rect, lx + u, lz + v);
      const gy = guard.sampleGroundY(px, pz);
      // 柱脚花岗岩防撞墩 + 纤细钢柱
      tileSys.addGroundedBox('urbanPlazaDark|solid', px, gy, pz, 0.64, 0.52, 0.64, rotY, skirt, false);
      tileSys.addGroundedBox('urbanCanopySteel|solid', px, gy + 0.48, pz, 0.34, Math.max(2.5, roofY - gy - 0.42), 0.34, rotY, 0.1, true);
    }
    // 横向钢主梁
    const [bx, bz] = rectToWorld(rect, lx + u, lz);
    tileSys.addBox('urbanCanopySteel', bx, roofY - 0.14, bz, 0.28, 0.34, spanD * 0.90, rotY, false);
  }

  // 2. 白色现代悬挑四周檐口边框 + 中央通透玻璃天窗带
  const rimW = Math.min(1.85, spanW * 0.14);
  const rimD = Math.min(1.85, spanD * 0.20);
  const innerW = Math.max(2.0, spanW - rimW * 2);
  const innerD = Math.max(1.8, spanD - rimD * 2);

  // 前后主檐口挑板
  for (const s of [-1, 1]) {
    const [fx, fz] = rectToWorld(rect, lx, lz + s * (spanD * 0.5 - rimD * 0.5));
    tileSys.addBox('urbanCanopyWhite', fx, roofY + 0.24, fz, spanW, 0.46, rimD, rotY, true);
  }
  // 左右端头封板
  for (const s of [-1, 1]) {
    const [ex, ez] = rectToWorld(rect, lx + s * (spanW * 0.5 - rimW * 0.5), lz);
    tileSys.addBox('urbanCanopyWhite', ex, roofY + 0.24, ez, rimW, 0.46, innerD + 0.04, rotY, true);
  }
  // 现代暖红/古铜色标识檐口装饰线
  const [ax, az] = rectToWorld(rect, lx, lz + spanD * 0.5 + 0.05);
  tileSys.addBox('urbanGateAccent', ax, roofY + 0.26, az, spanW * 0.88, 0.18, 0.12, rotY, false);
  const [ax2, az2] = rectToWorld(rect, lx, lz - spanD * 0.5 - 0.05);
  tileSys.addBox('urbanGateAccent', ax2, roofY + 0.26, az2, spanW * 0.88, 0.18, 0.12, rotY, false);

  // 中央透光采光玻璃顶（urbanGlassBooth）+ 细钢肋
  const [cxW, czW] = rectToWorld(rect, lx, lz);
  tileSys.addBox('urbanGlassBooth', cxW, roofY + 0.28, czW, innerW, 0.14, innerD, rotY, false);
  const ribCount = Math.max(2, Math.floor(innerW / 3.2));
  for (let i = 1; i < ribCount; i++) {
    const rx = lx - innerW * 0.5 + (i / ribCount) * innerW;
    const [rwx, rwz] = rectToWorld(rect, rx, lz);
    tileSys.addBox('urbanCanopySteel', rwx, roofY + 0.20, rwz, 0.12, 0.22, innerD, rotY, false);
  }

  return true;
}

/**
 * 规整地面停车区（深色石材/沥青泊车坪 + 白色标准车位标线 + 绿化树岛）
 */
function buildSurfaceParkingBay(tileSys, guard, mapCtx, rect, lx, lz, w, d, treeSpecies = 'camphor') {
  if (w < 12 || d < 10) return false;
  if (!isRectFootprintClear(rect, lx, lz, w * 0.45, d * 0.45, guard, 1.4, 0.15)) return false;

  const [pcx, pcz] = rectToWorld(rect, lx, lz);
  const rotY = rect.rotY || 0;
  const subRect = { cx: pcx, cz: pcz, w, d, rotY };

  // 1. 深灰泊车坪底面（yOffset = 0.078，略高于 0.055 基础铺装）
  buildOrientedGroundRect(tileSys, pcx, pcz, w, d, rotY, 0.078, 0.12, 'urbanPlazaDark', mapCtx);

  // 2. 沿长边布置一排或双排标准停车位（2.7m 车位宽 × 5.0m 车位深）
  const bayW = 2.75;
  const stallD = Math.min(5.0, d * 0.36);
  const doubleRow = d >= 16.0;
  const usableW = w - 4.0;
  const bays = Math.max(3, Math.min(18, Math.floor(usableW / bayW)));
  const span = bays * bayW;
  const lineW = 0.15;

  const rowOffsets = doubleRow ? [-(d * 0.5 - stallD * 0.5 - 0.5), d * 0.5 - stallD * 0.5 - 0.5] : [-(d * 0.5 - stallD * 0.5 - 0.5)];
  for (const rowZ of rowOffsets) {
    // 车位后缘横线
    const backZ = rowZ < 0 ? rowZ - stallD * 0.5 : rowZ + stallD * 0.5;
    emitCourtLineStrip(tileSys, subRect, 0, backZ, span, lineW, mapCtx, 0.118);

    for (let i = 0; i <= bays; i++) {
      // 每隔 6 个车位留一个绿化树岛（仅在长排停车区）
      const bx = -span * 0.5 + i * bayW;
      emitCourtLineStrip(tileSys, subRect, bx, rowZ, lineW, stallD, mapCtx, 0.118);
    }
  }

  // 两端绿化路缘石岛 + 乔木遮荫
  for (const side of [-1, 1]) {
    const ix = side * (w * 0.5 - 1.15);
    const [iwx, iwz] = rectToWorld(subRect, ix, 0);
    if (!guard.isClearForProp(iwx, iwz, 1.2, 1.5, 0.18)) continue;
    const gy = guard.sampleGroundY(iwx, iwz);
    const islandD = Math.min(d - 2.4, doubleRow ? d * 0.72 : stallD);
    tileSys.addGroundedBox('urbanWallBase', iwx, gy, iwz, 1.75, 0.34, islandD, rotY, 0.42, false);
    tileSys.addBox('urbanTurfGreen', iwx, gy + 0.35, iwz, 1.45, 0.06, Math.max(1.2, islandD - 0.35), rotY, false);
    addUrbanTree(tileSys, iwx, gy + 0.25, iwz, treeSpecies, 0.85, rotY + side);
  }

  return true;
}

/**
 * 现代广场/商场带绿化花坛箱
 */
function buildRaisedPlanter(tileSys, guard, x, z, w, d, rotY, treeSpecies = null, treeScale = 0.9) {
  const clearR = treeSpecies ? Math.max(3.2, Math.max(w, d) * 0.5 + 1.6) : Math.max(w, d) * 0.5;
  if (!guard.isClearForProp(x, z, clearR, 2.0, 0.18)) return false;
  const gy = guard.sampleGroundY(x, z);
  tileSys.addGroundedBox('urbanWallBase', x, gy, z, w, 0.52, d, rotY, 0.45, false);
  tileSys.addBox('urbanWallCap', x, gy + 0.56, z, w + 0.12, 0.10, d + 0.12, rotY, false);
  tileSys.addBox('urbanTurfGreen', x, gy + 0.55, z, Math.max(0.4, w - 0.36), 0.08, Math.max(0.4, d - 0.36), rotY, false);
  if (treeSpecies) {
    addUrbanTree(tileSys, x, gy + 0.45, z, treeSpecies, treeScale, rotY);
  }
  return true;
}

/* ============================================================================
 * 5. Category 4 — 商超综合体构建器（UrbanMalls）
 * ============================================================================ */

function buildMallsGroup(districts, guard, mapCtx, materialLib) {
  const tileSys = createUrbanTileSystem(800);
  registerUrbanFurniturePrototypes(tileSys);

  let mallCount = 0;
  let canopiesBuilt = 0;
  let totemsBuilt = 0;
  let parkingBaysBuilt = 0;
  let treesPlanted = 0;

  for (const d of districts) {
    if (!d || d.cat !== 'mall') continue;
    mallCount++;
    // 五星商厦、保利商业广场与柳州体育中心内附属商铺由专用精雕地标装配。
    if (d.name === '五星商业大厦' && Math.abs(d.cx + 413.2) < 2 && Math.abs(d.cz - 223.9) < 2) continue;
    if (d.id === 'mall_006' || String(d.name || '') === '保利商业广场') continue;
    if (d.id === 'mall_010' || d.id === 'mall_032') continue;
    const rng = makeRng(hashString(d.id));
    const isMajor = (d.area || 0) >= 22000;

    // 1. 开放式商业前场边界：不生成容易被道路裁碎的孤立矮墙段，
    //    沿临街商业前沿统一布置轻盈通透的不锈钢防撞柱阵列，保持现代商超广场开阔整洁
    if (d.ring && d.ring.length >= 3) {
      // 沿临街商业前沿补充轻盈不锈钢防撞柱阵列
      for (let i = 0; i < d.ring.length; i++) {
        const a = d.ring[i];
        const b = d.ring[(i + 1) % d.ring.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 6) continue;
        const steps = Math.max(1, Math.floor(len / 4.2));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const px = a[0] + (b[0] - a[0]) * t;
          const pz = a[1] + (b[1] - a[1]) * t;
          const rClr = guard.roadClearance(px, pz, 10);
          if (rClr < 1.35 || rClr > 4.2) continue;
          if (!guard.isClearForProp(px, pz, 0.5, 1.3, 0.22)) continue;
          addBollard(tileSys, px, guard.sampleGroundY(px, pz), pz, 1.0);
        }
      }
    }

    // 2. 在主要入口附近树立现代商业高耸标识立牌塔（Totem Pylons）
    // 东风商场用横跨内街的门牌取代占用通道的通用立柱。
    const walkThrough = d.id==='mall_026' && Boolean(mapCtx.jiaheBlocks?.length);
    const gates = walkThrough ? [] : d.gates || [];
    const placedTotems = [];
    for (let gi = 0; gi < gates.length; gi++) {
      const g = gates[gi];
      if (!g.main && (!isMajor || gi > 1)) continue;
      const basis = gateBasis(g);
      // 放在入口侧翼（u = +5.5 或 -5.5），若贴路则沿 -normal 内退寻找净空位
      let placed = false;
      for (const side of [1, -1]) {
        for (const backStep of [1.5, 4.0, 6.8, 9.5]) {
          const [tx, tz] = basis.toW(side * 5.2, -backStep);
          if (placedTotems.some(([ox, oz]) => Math.hypot(ox - tx, oz - tz) < 18)) continue;
          if (!guard.isClearForProp(tx, tz, 1.5, 1.6, 0.24)) continue;
          const h = g.main ? (isMajor ? 9.8 : 8.0) : 6.8;
          buildTotemPylon(tileSys, guard, tx, tz, basis.rotY, h, false);
          placedTotems.push([tx, tz]);
          totemsBuilt++;
          placed = true;
          break;
        }
        if (placed) break;
      }
    }

    // 3. 商业前场铺装 + 玻璃钢构雨棚 + 地面停车区 + 棕榈/洋紫荆景观
    const usedRects = [];
    const clearForecourts = [];
    for (const rawR of d.openRects || []) {
      const subs = findClearSubRects(rawR, guard, {
        edgeMargin: 1.5,
        maxSpan: 135,
        roadMargin: 1.5,
        bldgMargin: 1.5,
        maxSlope: 0.20,
        minW: 10,
        minD: 10,
        excludeRects: usedRects,
        maxResults: 1,
      });
      for (const sr of subs) {
        usedRects.push(sr);
        clearForecourts.push(sr);
      }
    }

    // 按面积降序，主前场放入口雨棚，次前场或主前场侧翼放规整停车位
    clearForecourts.sort((a, b) => b.w * b.d - a.w * a.d);

    let mallHasCanopy = false;
    for (let fi = 0; fi < clearForecourts.length; fi++) {
      const fc = clearForecourts[fi];
      // 归一化让局部 X 沿较长方向
      const rect = fc.d > fc.w
        ? { cx: fc.cx, cz: fc.cz, w: fc.d, d: fc.w, rotY: fc.rotY + Math.PI * 0.5 }
        : fc;

      // 3.1 商业前场双色拼花石材铺装（暖米色主底 + 浅色条带韵律）
      buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w, rect.d, rect.rotY, 0.055, 0.42, 'urbanPlazaWarm', mapCtx);

      // 浅色条带拼花（沿短边间隔铺设，零 Z-fighting）
      const stripeStep = 8.5;
      const stripeCount = Math.min(12, Math.floor((rect.w - 4) / stripeStep));
      for (let si = 0; si < stripeCount; si++) {
        const sx = -((stripeCount - 1) * 0.5) * stripeStep + si * stripeStep;
        const [swx, swz] = rectToWorld(rect, sx, 0);
        buildOrientedGroundRect(tileSys, swx, swz, 2.6, Math.max(3, rect.d - 2.8), rect.rotY, 0.076, 0.0, 'urbanPlazaLight', mapCtx);
      }

      // 3.2 主前场：玻璃钢构悬挑商业入口雨棚
      let canopyEndX = -rect.w * 0.5;
      if ((!mallHasCanopy || (isMajor && fi === 1 && rect.w >= 24)) && rect.w >= 15 && rect.d >= 11) {
        const canW = Math.min(26, Math.max(12, rect.w * 0.38));
        const canD = Math.min(11.5, Math.max(6.8, rect.d * 0.46));
        const canX = rect.w >= 38 ? -rect.w * 0.24 : 0;
        if (buildCommercialEntryCanopy(tileSys, guard, rect, canX, 0, canW, canD)) {
          mallHasCanopy = true;
          canopiesBuilt++;
          canopyEndX = canX + canW * 0.5 + 3.0;

          // 雨棚前方两翼放置花坛 + 洋紫荆/棕榈 + 广场灯杆与长凳
          for (const side of [-1, 1]) {
            const [plx, plz] = rectToWorld(rect, canX + side * (canW * 0.5 + 2.4), canD * 0.28);
            const sp = side > 0 ? 'palm' : 'bauhinia';
            if (buildRaisedPlanter(tileSys, guard, plx, plz, 2.8, 2.2, rect.rotY, sp, 0.92)) {
              treesPlanted++;
            }
            const [bx, bz] = rectToWorld(rect, canX + side * (canW * 0.30), -(canD * 0.5 + 1.8));
            if (guard.isClearForProp(bx, bz, 1.2, 1.4, 0.20)) {
              addBench(tileSys, bx, guard.sampleGroundY(bx, bz), bz, rect.rotY, 1.0);
            }
          }
          // 若此前无大门立牌，在前场主入口角补 1 座商业立牌
          if (placedTotems.length === 0) {
            const [tx, tz] = rectToWorld(rect, canX - canW * 0.5 - 3.2, -(canD * 0.5 + 1.2));
            if (guard.isClearForProp(tx, tz, 1.5, 1.6, 0.22)) {
              buildTotemPylon(tileSys, guard, tx, tz, rect.rotY, isMajor ? 8.8 : 7.2, false);
              placedTotems.push([tx, tz]);
              totemsBuilt++;
            }
          }
        }
      }

      // 3.3 规整地面停车区（放在主前场剩余一侧，或次前场）
      // 东风商场的第一块前场是两列商铺间的步行内街。不要在南门中央生成停车岛。
      if (!walkThrough && fi === 0 && rect.w >= 40 && rect.d >= 16) {
        const parkX0 = Math.max(-rect.w * 0.05, canopyEndX);
        const parkW = rect.w * 0.5 - 2.2 - parkX0;
        const parkD = Math.min(28, rect.d - 3.4);
        if (parkW >= 15 && parkD >= 11) {
          if (buildSurfaceParkingBay(tileSys, guard, mapCtx, rect, parkX0 + parkW * 0.5, 0, parkW, parkD, 'palm')) {
            parkingBaysBuilt++;
            treesPlanted += 2;
          }
        }
      } else if (fi > 0 && rect.w >= 18 && rect.d >= 12) {
        const parkW = Math.min(48, rect.w - 3.6);
        const parkD = Math.min(26, rect.d - 3.0);
        if (buildSurfaceParkingBay(tileSys, guard, mapCtx, rect, 0, 0, parkW, parkD, 'bauhinia')) {
          parkingBaysBuilt++;
          treesPlanted += 2;
        }
      }

      // 3.4 前场沿边点缀棕榈与柳州洋紫荆 + 商业照明灯杆
      const edgeStep = 14.0;
      const edgeCount = Math.min(7, Math.max(2, Math.floor((rect.w - 6) / edgeStep)));
      for (let ei = 0; ei < edgeCount; ei++) {
        const ex = -((edgeCount - 1) * 0.5) * edgeStep + ei * edgeStep;
        for (const zSide of [-1, 1]) {
          const ez = zSide * (rect.d * 0.5 - 1.6);
          const [wx, wz] = rectToWorld(rect, ex, ez);
          const isTree = (ei + (zSide > 0 ? 1 : 0)) % 2 === 0;
          if (!guard.isClearForProp(wx, wz, isTree ? 3.2 : 1.6, 2.0, 0.18)) continue;
          const gy = guard.sampleGroundY(wx, wz);
          if (isTree) {
            const sp = rng() < 0.55 ? 'palm' : 'bauhinia';
            addUrbanTree(tileSys, wx, gy, wz, sp, 0.85 + rng() * 0.25, rng() * Math.PI * 2);
            treesPlanted++;
          } else {
            addLightPole(tileSys, wx, gy, wz, rect.rotY, 0.95);
          }
        }
      }
    }
  }

  const group = finalizeUrbanGroup('UrbanMalls', tileSys, materialLib);
  group.userData.summary = { mallCount, canopiesBuilt, totemsBuilt, parkingBaysBuilt, treesPlanted };
  return group;
}

/* ============================================================================
 * 6. Category 6 — 市民广场与户外球场构建器（UrbanPlazas）
 * ============================================================================ */

/**
 * 市民广场中心阶梯八边形台座 + 现代旱喷/雕塑/礼仪拱门
 */
function buildCivicFocalDais(tileSys, guard, cx, cz, rotY, radius, styleIdx) {
  const gy = guard.sampleGroundY(cx, cz);
  const skirt = 0.52;

  // 三级同心八边形花岗岩台阶台座
  const r1 = radius;
  const r2 = radius * 0.78;
  const r3 = radius * 0.54;
  tileSys.addPrism('urbanPlazaDark', makeOctagonRing(cx, cz, r1, rotY + Math.PI / 8), gy - skirt, gy + 0.24, true);
  tileSys.addPrism('urbanPlazaWarm', makeOctagonRing(cx, cz, r2, rotY + Math.PI / 8), gy + 0.20, gy + 0.46, true);
  tileSys.addPrism('urbanPlazaLight', makeOctagonRing(cx, cz, r3, rotY + Math.PI / 8), gy + 0.42, gy + 0.68, true);

  const topY = gy + 0.68;

  if (styleIdx % 3 === 0) {
    // 样式 A：现代镜面旱喷石池 + 层叠石柱喷泉塔
    const basinR = r3 * 0.82;
    tileSys.addPrism('urbanWallCap', makeOctagonRing(cx, cz, basinR, rotY + Math.PI / 8), topY - 0.04, topY + 0.36, true);
    tileSys.addPrism('urbanGlassBooth', makeOctagonRing(cx, cz, basinR * 0.84, rotY + Math.PI / 8), topY + 0.22, topY + 0.38, false);
    // 中央喷泉花岗岩叠水雕柱
    tileSys.addCylinder('urbanCanopyWhite|solid', cx, topY + 0.28, cz, 0.75, 1.05, 1.35, 8, rotY);
    tileSys.addCylinder('urbanWallCap', cx, topY + 1.55, cz, 1.45, 0.65, 0.34, 8, rotY);
    tileSys.addCylinder('urbanCanopyWhite|solid', cx, topY + 1.85, cz, 0.42, 0.58, 1.45, 8, rotY);
    tileSys.addCylinder('urbanGateAccent', cx, topY + 3.25, cz, 0.14, 0.38, 0.75, 8, rotY);
  } else if (styleIdx % 3 === 1) {
    // 样式 B：极简现代城市双翼雕塑碑（地标级视觉锚点）
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const toP = (u, y, v) => [cx + u * c + v * s, y, cz - u * s + v * c];
    tileSys.addGroundedBox('urbanPlazaDark|solid', cx, topY, cz, 2.8, 0.75, 2.0, rotY, 0.1, true);
    // 左翼与右翼现代斜升金属/石材雕塑翼
    addStrut(tileSys, 'urbanCanopyWhite|solid', toP(-0.95, topY + 0.65, 0), toP(-0.22, topY + 6.4, 0.15), 0.36, 6);
    addStrut(tileSys, 'urbanGateAccent', toP(0.95, topY + 0.65, 0), toP(0.32, topY + 5.2, -0.15), 0.28, 6);
    addStrut(tileSys, 'urbanCanopySteel|solid', toP(-0.48, topY + 3.8, 0.08), toP(0.56, topY + 3.2, -0.08), 0.16, 6);
    // 顶部金属环饰
    tileSys.addCylinder('urbanGateAccent', cx, topY + 5.75, cz, 0.55, 0.55, 0.18, 10, rotY);
  } else {
    // 样式 C：现代市民广场雕塑纪念方尖碑 + 四角花钵
    tileSys.addGroundedBox('urbanGateArch', cx, topY, cz, 2.2, 1.1, 2.2, rotY, 0.1, true);
    tileSys.addCylinder('urbanCanopyWhite|solid', cx, topY + 1.05, cz, 0.42, 0.92, 5.2, 4, rotY + Math.PI / 4);
    tileSys.addCylinder('urbanGateAccent', cx, topY + 6.22, cz, 0.05, 0.44, 0.85, 4, rotY + Math.PI / 4);
  }
}

/**
 * 钢木结合现代广场遮阳廊架（Timber-and-Steel Shade Pergola）
 */
function buildPlazaPergola(tileSys, guard, rect, lx, lz, lenX, depZ) {
  // 严格保证廊架四周距建筑与道路均留足净空，杜绝擦碰邻楼墙角
  const checkHW = lenX * 0.5 + 2.2;
  const checkHD = depZ * 0.5 + 2.2;
  if (!isRectFootprintClear(rect, lx, lz, checkHW, checkHD, guard, 2.0, 0.18)) return false;
  for (const [cxOff, czOff] of [[-lenX * 0.5, -depZ * 0.5], [lenX * 0.5, -depZ * 0.5], [lenX * 0.5, depZ * 0.5], [-lenX * 0.5, depZ * 0.5], [0, 0]]) {
    const [wx, wz] = rectToWorld(rect, lx + cxOff, lz + czOff);
    if (!guard.isClearForProp(wx, wz, 3.2, 2.0, 0.18)) return false;
  }
  const { minY, maxY, avgY } = sampleRectGroundStats(rect, lx, lz, lenX * 0.45, depZ * 0.45, guard);
  if (maxY - minY > 1.3) return false;

  const rotY = rect.rotY || 0;
  const topY = avgY + 3.45;
  const skirt = (avgY - minY) + 0.45;
  const bays = Math.max(2, Math.min(5, Math.round(lenX / 4.2)));

  // 钢立柱与横梁
  for (let i = 0; i <= bays; i++) {
    const u = -lenX * 0.5 + (i / bays) * lenX;
    for (const vSide of [-1, 1]) {
      const [px, pz] = rectToWorld(rect, lx + u, lz + vSide * (depZ * 0.44));
      const gy = guard.sampleGroundY(px, pz);
      tileSys.addGroundedBox('urbanCanopySteel|solid', px, gy, pz, 0.22, Math.max(2.0, topY - gy), 0.22, rotY, skirt, false);
    }
    const [bx, bz] = rectToWorld(rect, lx + u, lz);
    tileSys.addBox('urbanCanopySteel', bx, topY + 0.08, bz, 0.18, 0.22, depZ + 0.55, rotY, false);
  }

  // 两根纵向主钢梁
  for (const vSide of [-1, 1]) {
    const [gx, gz] = rectToWorld(rect, lx, lz + vSide * (depZ * 0.44));
    tileSys.addBox('urbanCanopySteel', gx, topY - 0.04, gz, lenX + 0.7, 0.22, 0.20, rotY, false);
  }

  // 顶部防腐木格栅条（urbanParkWood）
  const slats = Math.max(4, Math.min(18, Math.round(lenX / 0.95)));
  for (let i = 0; i < slats; i++) {
    const u = -lenX * 0.5 + ((i + 0.5) / slats) * lenX;
    const [sx, sz] = rectToWorld(rect, lx + u, lz);
    tileSys.addBox('urbanParkWood', sx, topY + 0.24, sz, 0.16, 0.12, depZ + 0.75, rotY, false);
  }

  // 廊架下方配花岗岩木凳
  for (let i = 0; i < bays; i++) {
    if (i % 2 !== 0 && bays > 2) continue;
    const u = -lenX * 0.5 + ((i + 0.5) / bays) * lenX;
    const [wx, wz] = rectToWorld(rect, lx + u, lz);
    addBench(tileSys, wx, guard.sampleGroundY(wx, wz), wz, rotY, 1.0);
  }

  return true;
}

function buildPlazasGroup(districts, standalonePitches, guard, mapCtx, materialLib) {
  const tileSys = createUrbanTileSystem(800);

  registerUrbanFurniturePrototypes(tileSys);

  let plazaCount = 0;
  let focalFeaturesBuilt = 0;
  let pergolasBuilt = 0;
  let pitchesBuilt = 0;
  let standalonePitchesBuilt = 0;
  let treesPlanted = 0;

  for (let di = 0; di < districts.length; di++) {
    const d = districts[di];
    if (!d || d.cat !== 'plaza') continue;
    // 柳州图书馆与柳州体育中心由专用精雕地标 1:1 构建，跳过通用广场设施
    if (d.id === 'plaza_015' || String(d.name || '') === '柳州图书馆') continue;
    if (d.id === 'plaza_002' || d.id === 'plaza_005' || d.id === 'plaza_011') continue;
    plazaCount++;
    const rng = makeRng(hashString(d.id));
    const isParkingPlaza = String(d.name || '').includes('停车场');

    // 1. 先渲染广场内匹配到的 OSM 运动球场，并记录其占用范围避免景观雕塑压场
    const pitchExcludes = [];
    for (const p of d.pitches || []) {
      const built = buildSportsPitch(tileSys, guard, mapCtx, p);
      if (built > 0) {
        pitchesBuilt += built;
        pitchExcludes.push({ cx: p.cx, cz: p.cz, w: p.w + 4, d: p.d + 4, rotY: p.rotY || 0 });
      }
    }

    // 2. 提取广场内无重叠、无穿路、避让球场的净空铺装子矩形
    const usedRects = [...pitchExcludes];
    const clearPlazas = [];
    for (const rawR of d.openRects || []) {
      const subs = findClearSubRects(rawR, guard, {
        edgeMargin: 1.5,
        maxSpan: 145,
        roadMargin: 1.5,
        bldgMargin: 1.4,
        maxSlope: 0.22,
        minW: 10,
        minD: 10,
        excludeRects: usedRects,
        maxResults: 2,
      });
      for (const sr of subs) {
        usedRects.push(sr);
        clearPlazas.push(sr);
      }
    }

    // 若小型广场无 openRects，则在广场质心尝试探测一个 16×16 净空花岗岩口袋广场
    if (clearPlazas.length === 0 && guard.isClearForProp(d.cx, d.cz, 5.5, 1.8, 0.22)) {
      const pocket = { cx: d.cx, cz: d.cz, w: 16, d: 16, rotY: 0 };
      if (isRectFootprintClear(pocket, 0, 0, 6.5, 6.5, guard, 1.5, 0.22)) {
        clearPlazas.push(pocket);
      }
    }

    clearPlazas.sort((a, b) => b.w * b.d - a.w * a.d);

    let plazaHasFocal = false;
    for (let pi = 0; pi < clearPlazas.length; pi++) {
      const rawP = clearPlazas[pi];
      const rect = rawP.d > rawP.w
        ? { cx: rawP.cx, cz: rawP.cz, w: rawP.d, d: rawP.w, rotY: rawP.rotY + Math.PI * 0.5 }
        : rawP;

      // 2.1 三色花岗岩几何拼花广场地面（贴合 40m 地形 + 侧裙边，严格分层零 Z-fighting）
      buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w, rect.d, rect.rotY, 0.055, 0.42, 'urbanPlazaLight', mapCtx);

      if (rect.w >= 16 && rect.d >= 14) {
        // 暖色内框铺装
        buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w - 3.6, rect.d - 3.6, rect.rotY, 0.074, 0.0, 'urbanPlazaWarm', mapCtx);
        // 中心浅色内庭
        if (rect.w >= 24 && rect.d >= 20) {
          buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w - 9.2, rect.d - 9.2, rect.rotY, 0.088, 0.0, 'urbanPlazaLight', mapCtx);
        }
        // 深灰花岗岩十字主轴步道带（零闪面微抬至 0.098）
        buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w - 1.2, Math.min(3.8, rect.d * 0.14), rect.rotY, 0.098, 0.0, 'urbanPlazaDark', mapCtx);
        buildOrientedGroundRect(tileSys, rect.cx, rect.cz, Math.min(3.8, rect.w * 0.14), rect.d - 1.2, rect.rotY, 0.098, 0.0, 'urbanPlazaDark', mapCtx);
      }

      // 停车场类广场（如东门南停车场）改为林荫生态停车广场
      if (isParkingPlaza && rect.w >= 22 && rect.d >= 14) {
        buildSurfaceParkingBay(tileSys, guard, mapCtx, rect, 0, 0, Math.min(64, rect.w - 4), Math.min(24, rect.d - 4), 'camphor');
        treesPlanted += 2;
        continue;
      }

      // 2.2 中大型主广场：中心八边形阶梯台座 + 旱喷/现代雕塑 + 环形座椅灯杆
      const minSide = Math.min(rect.w, rect.d);
      if (!plazaHasFocal && minSide >= 18 && isRectFootprintClear(rect, 0, 0, 6.0, 6.0, guard, 2.0, 0.16)) {
        const daisR = Math.min(8.2, Math.max(4.6, minSide * 0.17));
        buildCivicFocalDais(tileSys, guard, rect.cx, rect.cz, rect.rotY, daisR, di);
        plazaHasFocal = true;
        focalFeaturesBuilt++;

        // 围绕中心台座四角对称放置长凳与广场灯杆
        const ringR = daisR + 3.2;
        for (let k = 0; k < 4; k++) {
          const ang = (k / 4) * Math.PI * 2 + Math.PI / 4;
          const [bx, bz] = rectToWorld(rect, Math.cos(ang) * ringR, Math.sin(ang) * ringR);
          if (guard.isClearForProp(bx, bz, 1.3, 1.5, 0.20)) {
            addBench(tileSys, bx, guard.sampleGroundY(bx, bz), bz, rect.rotY + ang + Math.PI * 0.5, 1.0);
          }
          const [lx, lz] = rectToWorld(rect, Math.cos(ang + Math.PI / 4) * (ringR + 1.8), Math.sin(ang + Math.PI / 4) * (ringR + 1.8));
          if (guard.isClearForProp(lx, lz, 1.0, 1.5, 0.20)) {
            addLightPole(tileSys, lx, guard.sampleGroundY(lx, lz), lz, rect.rotY + ang, 1.0);
          }
        }
      }

      // 2.3 侧翼钢木遮阳廊架（Timber-and-Steel Pergola），记录占位以便行道树严格避让
      const placedPergolas = [];
      if (rect.w >= 26 && rect.d >= 18) {
        const pLen = Math.min(18.0, Math.max(9.0, rect.w * 0.26));
        const pDep = 4.0;
        const pZ = rect.d * 0.5 - (rect.d >= 26 ? 5.6 : 4.4);
        if (buildPlazaPergola(tileSys, guard, rect, -rect.w * 0.24, pZ, pLen, pDep)) {
          pergolasBuilt++;
          placedPergolas.push({ lx: -rect.w * 0.24, lz: pZ, hw: pLen * 0.5, hd: pDep * 0.5 });
        }
        if (rect.w >= 46 && buildPlazaPergola(tileSys, guard, rect, rect.w * 0.24, -pZ, pLen, pDep)) {
          pergolasBuilt++;
          placedPergolas.push({ lx: rect.w * 0.24, lz: -pZ, hw: pLen * 0.5, hd: pDep * 0.5 });
        }
      }

      // 2.4 广场四周高架花池、香樟/大榕树/洋紫荆林荫与灯杆（严格避开廊架与建筑转角）
      const borderStep = 14.5;
      const nX = Math.min(7, Math.max(2, Math.floor((rect.w - 4) / borderStep)));
      for (let i = 0; i < nX; i++) {
        const u = -((nX - 1) * 0.5) * borderStep + i * borderStep;
        for (const zSide of [-1, 1]) {
          const v = zSide * (rect.d * 0.5 - 2.2);
          let nearPergola = false;
          for (let pgIdx = 0; pgIdx < placedPergolas.length; pgIdx++) {
            const pg = placedPergolas[pgIdx];
            const distCenter = Math.hypot(u - pg.lx, v - pg.lz);
            if (
              distCenter < 4.5 ||
              (Math.abs(u - pg.lx) <= pg.hw + 3.6 && Math.abs(v - pg.lz) <= pg.hd + 3.6)
            ) {
              nearPergola = true;
              break;
            }
          }
          if (nearPergola) continue;
          const [wx, wz] = rectToWorld(rect, u, v);
          const isPlanter = i % 2 === 0;
          if (!guard.isClearForProp(wx, wz, isPlanter ? 3.2 : 2.0, 2.0, 0.18)) continue;
          const speciesPool = ['bauhinia', 'camphor', 'banyan', 'palm'];
          const sp = speciesPool[(di + i + (zSide > 0 ? 1 : 0)) % speciesPool.length];
          if (isPlanter) {
            if (buildRaisedPlanter(tileSys, guard, wx, wz, 3.0, 2.4, rect.rotY, sp, 0.92 + rng() * 0.22)) {
              treesPlanted++;
            }
          } else {
            addLightPole(tileSys, wx, guard.sampleGroundY(wx, wz), wz, rect.rotY, 1.0);
          }
        }
      }
    }

    // 3. 广场入口处轻盈防撞柱与树阵（保持开放通透，绝不围死）
    for (const g of d.gates || []) {
      const basis = gateBasis(g);
      for (const u of [-4.2, -2.1, 2.1, 4.2]) {
        const [bx, bz] = basis.toW(u, -1.8);
        if (guard.isClearForProp(bx, bz, 0.6, 1.4, 0.22)) {
          addBollard(tileSys, bx, guard.sampleGroundY(bx, bz), bz, 1.0);
        }
      }
    }
  }

  // 4. 全城独立 OSM 户外球场（standalonePitches）
  for (let spi = 0; spi < (standalonePitches || []).length; spi++) {
    const sp = standalonePitches[spi];
    const built = buildSportsPitch(tileSys, guard, mapCtx, sp);
    if (built > 0) {
      standalonePitchesBuilt += built;
      pitchesBuilt += built;
    }
  }

  const group = finalizeUrbanGroup('UrbanPlazas', tileSys, materialLib);

  group.userData.summary = {
    plazaCount,
    focalFeaturesBuilt,
    pergolasBuilt,
    pitchesBuilt,
    standalonePitchesBuilt,
    treesPlanted,
  };
  return group;
}

/* ============================================================================
 * 7. Category 7 — 柳州四大交通枢纽站前广场构建器（UrbanStations）
 *    柳州站 / 柳州北站 / 柳州汽车总站 / 柳州汽车南站
 * ============================================================================ */

/**
 * 宏伟多跨展翼悬挑站前落客大雨棚（V形斜撑钢柱 + 白色双翼展翼顶棚 + 中央通透玻璃天窗）
 */
function buildTransitDropoffCanopy(tileSys, guard, rect, lx, lz, spanW, spanD, bayCount) {
  if (!isRectFootprintClear(rect, lx, lz, spanW * 0.48, spanD * 0.48, guard, 2.0, 0.16)) {
    return false;
  }
  const { minY, maxY, avgY } = sampleRectGroundStats(rect, lx, lz, spanW * 0.46, spanD * 0.46, guard);
  if (maxY - minY > 1.8) return false;

  const rotY = rect.rotY || 0;
  const eaveH = 5.8 + Math.min(1.8, spanW * 0.025);
  const spineY = avgY + eaveH;
  const wingTipRise = Math.min(1.45, spanD * 0.09);
  const skirt = (avgY - minY) + 0.60;

  const colLineW = spanW * 0.84;
  const skylightHalfD = Math.min(1.75, spanD * 0.14);
  const wingHalfD = spanD * 0.5;
  const trussZ = Math.min(wingHalfD * 0.56, skylightHalfD + 2.4);

  // 1. 纵向 V 形斜撑钢柱阵列（每跨中心基座向上呈 V 字分叉承托双侧纵梁）
  const piers = bayCount + 1;
  for (let i = 0; i < piers; i++) {
    const u = piers === 1 ? 0 : -colLineW * 0.5 + (i / (piers - 1)) * colLineW;
    const [bx, bz] = rectToWorld(rect, lx + u, lz);
    const gy = guard.sampleGroundY(bx, bz);

    // 稳重花岗岩柱脚台座
    tileSys.addGroundedBox('urbanPlazaDark|solid', bx, gy, bz, 1.25, 0.85, 1.55, rotY, skirt, true);
    tileSys.addBox('urbanWallCap', bx, gy + 0.92, bz, 1.42, 0.16, 1.72, rotY, false);

    // 双侧外张 V 形钢斜柱（前后双叉 + 左右支撑形成立体空间树状钢柱）
    const pBase = [bx, gy + 0.85, bz];
    for (const zSide of [-1, 1]) {
      const [tx, tz] = rectToWorld(rect, lx + u, lz + zSide * trussZ);
      const pTop = [tx, spineY - 0.10, tz];
      addStrut(tileSys, 'urbanCanopySteel|solid', pBase, pTop, 0.22, 8);
      // 纵向辅助撑杆增强高铁站雨棚结构韵律
      if (i > 0) {
        const [txL, tzL] = rectToWorld(rect, lx + u - (colLineW / bayCount) * 0.32, lz + zSide * trussZ);
        addStrut(tileSys, 'urbanCanopySteel|solid', pBase, [txL, spineY - 0.12, tzL], 0.13, 6);
      }
      if (i < piers - 1) {
        const [txR, tzR] = rectToWorld(rect, lx + u + (colLineW / bayCount) * 0.32, lz + zSide * trussZ);
        addStrut(tileSys, 'urbanCanopySteel|solid', pBase, [txR, spineY - 0.12, tzR], 0.13, 6);
      }
    }

    // 横向主钢肋（贯通全宽支撑双翼挑檐）
    const [rx, rz] = rectToWorld(rect, lx + u, lz);
    tileSys.addBox('urbanCanopySteel', rx, spineY - 0.05, rz, 0.34, 0.42, spanD * 0.86, rotY, false);
  }

  // 2. 双侧纵向主钢箱梁
  for (const zSide of [-1, 1]) {
    const [gx, gz] = rectToWorld(rect, lx, lz + zSide * trussZ);
    tileSys.addBox('urbanCanopySteel', gx, spineY - 0.12, gz, spanW * 0.94, 0.44, 0.38, rotY, true);
  }

  // 3. 展翼式白色悬挑双翼顶板（从中央采光带向两侧优雅微翘展开）
  addSlopedWingSlab(
    tileSys, 'urbanCanopyWhite', rect,
    lx - spanW * 0.5, lx + spanW * 0.5,
    lz + skylightHalfD, lz + wingHalfD,
    spineY + 0.08, spineY + wingTipRise,
    0.42, true
  );
  addSlopedWingSlab(
    tileSys, 'urbanCanopyWhite', rect,
    lx - spanW * 0.5, lx + spanW * 0.5,
    lz - skylightHalfD, lz - wingHalfD,
    spineY + 0.08, spineY + wingTipRise,
    0.42, true
  );

  // 4. 中央连续通透玻璃采光天窗带（urbanGlassBooth）+ 钢构采光肋
  const [sx, sz] = rectToWorld(rect, lx, lz);
  tileSys.addBox('urbanGlassBooth', sx, spineY + 0.34, sz, spanW - 1.2, 0.16, skylightHalfD * 2 + 0.12, rotY, false);
  const ribs = Math.max(4, bayCount * 2);
  for (let i = 0; i <= ribs; i++) {
    const u = -spanW * 0.48 + (i / ribs) * spanW * 0.96;
    const [rx, rz] = rectToWorld(rect, lx + u, lz);
    tileSys.addBox('urbanCanopySteel', rx, spineY + 0.24, rz, 0.16, 0.28, skylightHalfD * 2 + 0.24, rotY, false);
  }

  // 5. 檐口两端点缀交通枢纽标识红色/深灰饰条
  for (const zSide of [-1, 1]) {
    const [ex, ez] = rectToWorld(rect, lx, lz + zSide * (wingHalfD + 0.05));
    tileSys.addBox('urbanGateAccent', ex, spineY + wingTipRise + 0.22, ez, spanW * 0.92, 0.16, 0.10, rotY, false);
  }

  return true;
}

/**
 * 公交与出租车规范化上客岛台 + 现代低矮候车遮阳亭
 */
function buildTransitBoardingIsland(tileSys, guard, rect, lx, lz, islandLen, islandW, isBus = true) {
  if (!isRectFootprintClear(rect, lx, lz, islandLen * 0.48, islandW * 0.48, guard, 1.5, 0.18)) {
    return false;
  }
  const rotY = rect.rotY || 0;
  const [cx, cz] = rectToWorld(rect, lx, lz);
  const gy = guard.sampleGroundY(cx, cz);

  // 1. 抬高石砌候车安全岛台（防滑压顶盖板）
  tileSys.addGroundedBox('urbanWallBase', cx, gy, cz, islandLen, 0.26, islandW, rotY, 0.42, true);
  tileSys.addBox('urbanWallCap', cx, gy + 0.29, cz, islandLen + 0.12, 0.08, islandW + 0.12, rotY, false);

  // 2. 现代候车亭（后排钢柱 + 玻璃防风屏 + 悬挑白顶 + 候车长凳）
  const shelterLen = Math.min(islandLen - 3.0, isBus ? 11.5 : 8.5);
  if (shelterLen >= 4.5) {
    const shH = 3.05;
    const postCount = shelterLen >= 9 ? 3 : 2;
    for (let i = 0; i < postCount; i++) {
      const u = -shelterLen * 0.42 + (i / (postCount - 1)) * shelterLen * 0.84;
      const [px, pz] = rectToWorld(rect, lx + u, lz - islandW * 0.26);
      const pgy = guard.sampleGroundY(px, pz);
      tileSys.addGroundedBox('urbanCanopySteel|solid', px, pgy + 0.25, pz, 0.18, shH, 0.18, rotY, 0.35, false);
    }
    // 玻璃防风背板与信息灯箱框架
    const [gx, gz] = rectToWorld(rect, lx, lz - islandW * 0.26);
    tileSys.addBox('urbanGlassBooth', gx, gy + 1.65, gz, shelterLen * 0.84, 1.95, 0.09, rotY, false);
    // 悬挑白色候车雨棚顶
    const canopyD = Math.min(islandW + 0.7, 2.8);
    const [rx, rz] = rectToWorld(rect, lx, lz + 0.18);
    tileSys.addBox('urbanCanopyWhite', rx, gy + 0.25 + shH + 0.12, rz, shelterLen + 0.9, 0.22, canopyD, rotY, true);
    const [fx, fz] = rectToWorld(rect, lx, lz + 0.18 + canopyD * 0.5 + 0.04);
    tileSys.addBox('urbanGateAccent', fx, gy + 0.25 + shH + 0.12, fz, shelterLen * 0.9, 0.10, 0.08, rotY, false);
    // 候车长凳
    const [bx, bz] = rectToWorld(rect, lx, lz - islandW * 0.05);
    addBench(tileSys, bx, gy + 0.30, bz, rotY, 0.92);
  }

  // 岛台两端立防撞安全柱
  for (const side of [-1, 1]) {
    const [bx, bz] = rectToWorld(rect, lx + side * (islandLen * 0.5 - 0.55), lz);
    addBollard(tileSys, bx, guard.sampleGroundY(bx, bz) + 0.26, bz, 0.95);
  }
  return true;
}

function buildStationsGroup(districts, guard, mapCtx, materialLib) {
  const tileSys = createUrbanTileSystem(800);
  registerUrbanFurniturePrototypes(tileSys);

  let stationCount = 0;
  let canopiesBuilt = 0;
  let boardingIslandsBuilt = 0;
  let totemsBuilt = 0;
  let bollardsPlaced = 0;
  let treesPlanted = 0;

  for (const d of districts) {
    if (!d || d.cat !== 'station') continue;
    // 柳州火车站已由精雕地标 LiuzhouRailwayStation.js 1:1 构建，跳过通用蓝色 V 形雨棚与广场道具
    if (d.id === 'station_001' || String(d.name || '') === '柳州站') continue;
    stationCount++;
    const isRailHub = String(d.name || '').includes('柳州站') || String(d.name || '').includes('北站');
    const isMainRail = String(d.name || '') === '柳州站';

    // 1. 提取每个站前 openRect 中的最大净空平坦矩形
    const usedRects = [];
    const clearForecourts = [];
    for (const rawR of d.openRects || []) {
      const subs = findClearSubRects(rawR, guard, {
        edgeMargin: 1.8,
        maxSpan: 155,
        roadMargin: 1.8,
        bldgMargin: 1.8,
        maxSlope: 0.18,
        minW: 12,
        minD: 10,
        excludeRects: usedRects,
        maxResults: 1,
      });
      for (const sr of subs) {
        usedRects.push(sr);
        clearForecourts.push(sr);
      }
    }
    clearForecourts.sort((a, b) => b.w * b.d - a.w * a.d);

    for (let fi = 0; fi < clearForecourts.length; fi++) {
      const fc = clearForecourts[fi];
      const rect = fc.d > fc.w
        ? { cx: fc.cx, cz: fc.cz, w: fc.d, d: fc.w, rotY: fc.rotY + Math.PI * 0.5 }
        : fc;

      // 1.1 宏伟站前花岗岩铺装（浅色大广场 + 暖石侧翼 + 深灰导向主轴步道）
      buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w, rect.d, rect.rotY, 0.055, 0.45, 'urbanPlazaLight', mapCtx);

      if (rect.w >= 24 && rect.d >= 16) {
        // 两侧暖色迎宾副区
        for (const side of [-1, 1]) {
          const [wx, wz] = rectToWorld(rect, side * (rect.w * 0.34), 0);
          buildOrientedGroundRect(tileSys, wx, wz, rect.w * 0.24, Math.max(6, rect.d - 4.0), rect.rotY, 0.072, 0.0, 'urbanPlazaWarm', mapCtx);
        }
        // 中央深灰花岗岩进站轴线步道 + 横向集散主轴
        const axisW = Math.min(9.5, rect.w * 0.16);
        buildOrientedGroundRect(tileSys, rect.cx, rect.cz, axisW, rect.d - 1.6, rect.rotY, 0.084, 0.0, 'urbanPlazaDark', mapCtx);
        buildOrientedGroundRect(tileSys, rect.cx, rect.cz, rect.w - 2.4, Math.min(4.8, rect.d * 0.16), rect.rotY, 0.084, 0.0, 'urbanPlazaDark', mapCtx);
      }

      // 1.2 站前核心建筑：多跨 V 形钢撑白色展翼落客大雨棚
      const canW = Math.min(isMainRail ? 58 : isRailHub ? 44 : 32, Math.max(16, rect.w * 0.54));
      const canD = Math.min(isMainRail ? 18 : 14, Math.max(9.0, rect.d * 0.32));
      const bayCount = Math.max(2, Math.min(5, Math.round(canW / 11.5)));
      // 放在前场主轴偏进站侧（-Z 侧或中心），留出 +Z 侧布置公交/出租车落客上客岛
      const hasBayRoom = rect.d >= canD + 16;
      const canZ = hasBayRoom ? -(rect.d * 0.5 - canD * 0.5 - 4.2) : 0;

      if (rect.w >= 18 && rect.d >= 12) {
        if (buildTransitDropoffCanopy(tileSys, guard, rect, 0, canZ, canW, canD, bayCount)) {
          canopiesBuilt++;

          // 雨棚前沿一排整齐不锈钢行人安全防撞柱
          const bollardZ = canZ + canD * 0.5 + 1.6;
          const bCount = Math.min(20, Math.max(4, Math.floor(canW / 2.8)));
          for (let bi = 0; bi < bCount; bi++) {
            const u = -canW * 0.48 + (bi / (bCount - 1)) * canW * 0.96;
            // 中央留 6m 进站步行主开口
            if (Math.abs(u) < 3.0) continue;
            const [bx, bz] = rectToWorld(rect, u, bollardZ);
            if (guard.isClearForProp(bx, bz, 0.45, 1.3, 0.20)) {
              addBollard(tileSys, bx, guard.sampleGroundY(bx, bz), bz, 1.0);
              bollardsPlaced++;
            }
          }

          // 人行横道斑马线连接雨棚与公交/出租车落客区
          if (hasBayRoom) {
            const zebraZ = canZ + canD * 0.5 + 4.4;
            for (let zi = -2; zi <= 2; zi++) {
              emitCourtLineStrip(tileSys, rect, zi * 1.15, zebraZ, 0.52, 3.4, mapCtx, 0.118);
            }
          }
        }
      }

      // 1.3 有序公交 & 出租车落客上客岛台区（位于雨棚外侧集散坪）
      if (hasBayRoom) {
        const bayZoneZ = canZ + canD * 0.5 + 10.2;
        const apronW = Math.min(rect.w - 4.0, canW + 10);
        const apronD = Math.min(18.0, rect.d * 0.5 - bayZoneZ + 5.5);
        if (apronW >= 18 && apronD >= 9.0) {
          const [ax, az] = rectToWorld(rect, 0, bayZoneZ);
          buildOrientedGroundRect(tileSys, ax, az, apronW, apronD, rect.rotY, 0.070, 0.0, 'urbanPlazaDark', mapCtx);
          // 车道白色导流边线与停车泊位线
          emitCourtLineStrip(tileSys, rect, 0, bayZoneZ - apronD * 0.46, apronW - 2.0, 0.18, mapCtx, 0.115);
          emitCourtLineStrip(tileSys, rect, 0, bayZoneZ + apronD * 0.46, apronW - 2.0, 0.18, mapCtx, 0.115);

          // 布置 2~3 座公交/出租车候车岛台
          const islandCount = apronW >= 48 ? 3 : apronW >= 26 ? 2 : 1;
          const islandLen = Math.min(16.0, (apronW - 6.0) / islandCount - 3.5);
          const islandW = 3.2;
          for (let ii = 0; ii < islandCount; ii++) {
            const u = islandCount === 1
              ? 0
              : -((islandCount - 1) * 0.5) * (islandLen + 4.5) + ii * (islandLen + 4.5);
            if (buildTransitBoardingIsland(tileSys, guard, rect, u, bayZoneZ, islandLen, islandW, ii === 0)) {
              boardingIslandsBuilt++;
            }
          }
        }
      }

      // 1.4 站前广场两侧规整行道树池（香樟 + 棕榈）与高杆广场照明灯
      const treeStep = 13.0;
      const nTrees = Math.min(8, Math.max(2, Math.floor((rect.w - 6) / treeStep)));
      for (let ti = 0; ti < nTrees; ti++) {
        const u = -((nTrees - 1) * 0.5) * treeStep + ti * treeStep;
        for (const zSide of [-1, 1]) {
          const v = zSide * (rect.d * 0.5 - 2.2);
          const [wx, wz] = rectToWorld(rect, u, v);
          if (!guard.isClearForProp(wx, wz, 3.2, 2.0, 0.18)) continue;
          const sp = ti % 3 === 0 ? 'palm' : ti % 3 === 1 ? 'camphor' : 'bauhinia';
          if (buildRaisedPlanter(tileSys, guard, wx, wz, 2.8, 2.8, rect.rotY, sp, 0.95)) {
            treesPlanted++;
          }
          if (ti % 2 === 0) {
            const [lx, lz] = rectToWorld(rect, u + 3.2, v);
            if (guard.isClearForProp(lx, lz, 1.0, 1.6, 0.20)) {
              addLightPole(tileSys, lx, guard.sampleGroundY(lx, lz), lz, rect.rotY, 1.12);
            }
          }
        }
      }

      // 1.5 主站前广场角落树立高耸交通枢纽导视标志塔（Totem Pylon）
      if (fi === 0) {
        const [tx, tz] = rectToWorld(rect, canW * 0.5 + 4.5, canZ + canD * 0.35);
        if (guard.isClearForProp(tx, tz, 1.8, 1.6, 0.20)) {
          buildTotemPylon(tileSys, guard, tx, tz, rect.rotY, isMainRail ? 12.2 : isRailHub ? 10.4 : 8.6, true);
          totemsBuilt++;
        }
      }
    }

    // 2. 车站主大门补充交通导视立牌与防撞安全柱排
    for (const g of d.gates || []) {
      const basis = gateBasis(g);
      if (g.main) {
        for (const side of [1, -1]) {
          let ok = false;
          for (const backStep of [2.0, 5.0, 8.0, 11.0]) {
            const [tx, tz] = basis.toW(side * 5.8, -backStep);
            if (!guard.isClearForProp(tx, tz, 1.6, 1.8, 0.22)) continue;
            buildTotemPylon(tileSys, guard, tx, tz, basis.rotY, isRailHub ? 10.6 : 8.2, true);
            totemsBuilt++;
            ok = true;
            break;
          }
          if (ok) break;
        }
      }
      for (const u of [-5.0, -2.5, 2.5, 5.0]) {
        const [bx, bz] = basis.toW(u, -2.0);
        if (guard.isClearForProp(bx, bz, 0.5, 1.5, 0.22)) {
          addBollard(tileSys, bx, guard.sampleGroundY(bx, bz), bz, 1.0);
          bollardsPlaced++;
        }
      }
    }
  }

  const group = finalizeUrbanGroup('UrbanStations', tileSys, materialLib);
  group.userData.summary = {
    stationCount,
    canopiesBuilt,
    boardingIslandsBuilt,
    totemsBuilt,
    bollardsPlaced,
    treesPlanted,
  };
  return group;
}

/* ============================================================================
 * 8. 顶层统一导出接口
 * ============================================================================ */

export function buildCommercialTransitGroups(urbanData, guard, mapCtx, materialLib) {
  const districts = (urbanData && urbanData.districts) || [];
  const standalonePitches = (urbanData && urbanData.standalonePitches) || [];

  const mallsGroup = buildMallsGroup(districts, guard, mapCtx, materialLib);
  const plazasGroup = buildPlazasGroup(districts, standalonePitches, guard, mapCtx, materialLib);
  const stationsGroup = buildStationsGroup(districts, guard, mapCtx, materialLib);

  return { mallsGroup, plazasGroup, stationsGroup };
}
