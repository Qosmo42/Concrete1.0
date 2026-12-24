import { addBench } from '../RestSpots.js';
import { hasClockCourt } from './CourtyardPlan.js';
import { finishBuild } from '../BuildSteps.js';
import * as THREE from 'three';
import { isInsidePlinth, pointInStaticRing } from '../MapBounds.js';
import { createStaticBoundsIndex } from '../StaticBoundsIndex.js';
import {
  createUrbanTileSystem,
  buildCompoundGate,
  buildOrientedGroundRect,
  registerTreePrototypes,
  addUrbanTree,
  finalizeUrbanGroup,
} from './UrbanDistrictKit.js';

/**
 * 阶段 4.7 类别 1：全城住宅小区（实测居住小区、铁艺通透围墙、门楼岗亭抬杆道闸、中庭园林廊架与亚热带绿植）
 * - 严格复用 UrbanDistrictKit 800m 空间分块合批 + 共享实例化树木原型库 + 全城碰撞防护卫士；
 * - 内建非居住地块（station/hospital/school/gov/mall/plaza/park）空间哈希索引，彻底杜绝住宅围墙、大门、
 *   草坪、廊架与树木侵入任何车站广场、医院、学校、政府、商超、公共广场或公园；
 * - 住宅大门落位前执行全足迹（中心/左右主墩/岗亭背面/人行翼柱）建筑退让校验，遇紧贴建筑立面自动外推或跳过；
 * - 零 NaN 顶点、100% 实心封闭 3D 几何体、底部扎根地形绝不悬空；
 * - 完整支持 ClayToonMaterialLibrary 双模式（纯白膜 ↔ 三渲二淡彩）零重建实时切换。
 */

const MIN_GATE_SEPARATION = 14.0;
const MIN_TREE_SEPARATION = 6.8;
const TREE_HASH_CELL = 8.0;
const NON_RES_GRID_CELL = 120.0;
// 连续有效围墙最小保留长度（< 18m 的孤立残断短墙一律丢弃，杜绝空地/路边碎墙段）
const MIN_CONTINUOUS_WALL_LEN = 18.0;
// 坡地围墙基础向地下下扎深度（-2.2m，彻底杜绝斜坡漏缝与悬空断截）
const WALL_SLOPE_SKIRT_DEPTH = 2.2;
// 大门左右两侧支撑校验半径（连接连续有效围墙或紧邻建筑边缘，杜绝孤立悬浮大门）
const GATE_WALL_SUPPORT_RADIUS = 5.8;
const GATE_BLDG_SUPPORT_RADIUS = 6.5;

/**
 * 确定性 FNV-1a 哈希 + Mulberry32 伪随机数生成器（保证全城树种、尺度与铺装色温完全可复现）
 */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 构建全城非居住地块（station/hospital/school/gov/mall/plaza/park）快速空间索引
 * 保证住宅围墙、大门、中庭铺装、廊架、石凳与乔木绝不侵入任何公共功能地块。
 */
function createNonResidentialIndex(urbanData) {
  const polys = [];
  const list = (urbanData && urbanData.districts) || [];

  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (!d || d.cat === 'residential' || !Array.isArray(d.ring) || d.ring.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < d.ring.length; k++) {
      const p = d.ring[k];
      if (!p) continue;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    if (!Number.isFinite(minX)) continue;
    polys.push({ ring: d.ring, minX, maxX, minZ, maxZ });
  }

  const polygonsAt = createStaticBoundsIndex(polys, NON_RES_GRID_CELL);
  function containsPoint(x, z) {
    for (const p of polygonsAt(x, z)) {
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (pointInStaticRing(x, z, p.ring)) return true;
    }
    return false;
  }

  function isInsideOrNear(x, z, pad = 0) {
    if (containsPoint(x, z)) return true;
    if (pad > 0.05) {
      if (
        containsPoint(x + pad, z) ||
        containsPoint(x - pad, z) ||
        containsPoint(x, z + pad) ||
        containsPoint(x, z - pad)
      ) {
        return true;
      }
    }
    return false;
  }

  return {
    count: polys.length,
    containsPoint,
    isInsideOrNear,
  };
}

/**
 * 包装碰撞卫士：自动叠加非居住地块排斥区，确保 UrbanDistrictKit 围墙/门楼及本模块全部构件零侵入非居住地块
 */
function createResidentialGuard(guard, nonResIndex) {
  return {
    ...guard,
    isInNonResidential(x, z, pad = 0) {
      return nonResIndex.isInsideOrNear(x, z, pad);
    },
    isInLandmark(x, z) {
      return guard.isInLandmark(x, z) || nonResIndex.containsPoint(x, z);
    },
    isClearForWall(x, z, roadMargin = 1.2, maxSlope = 0.35) {
      if (nonResIndex.isInsideOrNear(x, z, 1.2)) return false;
      return guard.isClearForWall(x, z, roadMargin, maxSlope);
    },
    isClearForProp(x, z, radius = 2.0, roadMargin = 1.6, maxSlope = 0.25) {
      if (nonResIndex.isInsideOrNear(x, z, Math.max(1.5, radius))) return false;
      return guard.isClearForProp(x, z, radius, roadMargin, maxSlope);
    },
  };
}

/**
 * 住宅大门全足迹建筑与道路净空校验 + 外推消解：
 * - 校验中心、左右门墩（r >= 3.2m）、后置门卫岗亭背面（r >= 2.5m）及主门人行翼柱（r >= 2.2m）均不贴撞建筑；
 * - 若原门点紧贴底层商铺/楼栋立面，沿外法线 (nx, nz) 尝试外推 1.5~4.0m（仍保持与机动车道净空 >= 1.3m）；
 * - 若所有候选偏移均无法避让建筑或道路，则返回 null 跳过该门楼，绝不穿模。
 */
function resolveClearResidentialGate(resGuard, gate) {
  if (!gate || !Number.isFinite(gate.x) || !Number.isFinite(gate.z)) return null;

  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;
  const isMain = Boolean(gate.main);
  const half = isMain ? 5.5 : 3.9;

  const nudges = [0, 1.5, 2.2, 3.0, 3.8];

  for (let ni = 0; ni < nudges.length; ni++) {
    const shift = nudges[ni];
    let cx = gate.x + nx * shift;
    let cz = gate.z + nz * shift;

    // 预测 buildCompoundGate 内部在贴路时的 -1.8m 内退行为，确保最终落位同样远离建筑
    let fx = cx;
    let fz = cz;
    if (resGuard.roadClearance(cx, cz, 10) < 1.2) {
      fx -= nx * 1.8;
      fz -= nz * 1.8;
    }

    // 外推时禁止跨入机动车道导致又被内退回楼墙
    if (shift > 0 && resGuard.roadClearance(cx, cz, 10) < 1.35) continue;

    if (
      !isInsidePlinth(fx, fz, -8) ||
      resGuard.isInLandmark(fx, fz) ||
      resGuard.isInNonResidential(fx, fz, 1.8) ||
      resGuard.isInWater(fx, fz) ||
      resGuard.sampleSlope(fx, fz) > 0.30 ||
      resGuard.roadClearance(fx, fz, 8) < 0.85 ||
      resGuard.elevatedClearance(fx, fz, 12) < 2.0
    ) {
      continue;
    }

    const toW = (u, v) => [fx + tx * u + nx * v, fz + tz * u + nz * v];
    const [lx, lz] = toW(-half, 0);
    const [rx, rz] = toW(half, 0);
    const [bx, bz] = toW(-(half + 0.55), -2.15); // 左侧门墩后置门卫岗亭及屋檐挑出区

    // 非居住地块边界检查（左右门墩与岗亭均不得侵入非居住地块）
    if (
      resGuard.isInNonResidential(lx, lz, 1.2) ||
      resGuard.isInNonResidential(rx, rz, 1.2) ||
      resGuard.isInNonResidential(bx, bz, 1.0)
    ) {
      continue;
    }

    // 道路净空校验（左右门墩不擦碰车道）
    if (
      resGuard.roadClearance(lx, lz, 8) < 0.75 ||
      resGuard.roadClearance(rx, rz, 8) < 0.75
    ) {
      continue;
    }

    // 建筑净空校验（中心 + 左右门墩 r >= 3.2m，侧置岗亭背面 r >= 2.0m）
    if (
      !resGuard.isBuildingFree(fx, fz, 3.2) ||
      !resGuard.isBuildingFree(lx, lz, 3.2) ||
      !resGuard.isBuildingFree(rx, rz, 3.2) ||
      !resGuard.isBuildingFree(bx, bz, 2.0)
    ) {
      continue;
    }

    if (isMain) {
      const [wx, wz] = toW(half + 2.2, 0);
      if (
        resGuard.isInNonResidential(wx, wz, 1.0) ||
        resGuard.roadClearance(wx, wz, 8) < 0.65 ||
        !resGuard.isBuildingFree(wx, wz, 2.2)
      ) {
        continue;
      }
    }

    return {
      ...gate,
      x: cx,
      z: cz,
      _finalX: fx,
      _finalZ: fz,
    };
  }

  return null;
}

/**
 * 闭合多边形轮廓简化（Douglas-Peucker + 短斜切边合并 + 大门投影锚点切分）：
 * 1) 消除 OSM 细碎折点导致的重复角柱堆叠，使小区围墙折线利落平直且面数受控；
 * 2) 若长边中部经过已建大门，自动在大门投影点切分边段，确保大步长 `subSegMax` 也绝不跨过大门开口。
 */
function simplifyRingForWall(ring, gates, tol = 3.2, minEdge = 13.0) {
  if (!ring || ring.length <= 4) return ring;

  const raw = [];
  for (const p of ring) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const prev = raw[raw.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.25) {
      raw.push([p[0], p[1]]);
    }
  }
  if (raw.length > 1 && Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) < 0.25) {
    raw.pop();
  }
  if (raw.length <= 4) return raw;

  function nearAnyGate(pt, radius = 14.0) {
    for (let i = 0; i < gates.length; i++) {
      if (Math.hypot(pt[0] - gates[i].x, pt[1] - gates[i].z) < radius) return true;
    }
    return false;
  }

  let maxD = -1;
  let idxB = Math.floor(raw.length / 2);
  for (let i = 1; i < raw.length; i++) {
    const d = Math.hypot(raw[i][0] - raw[0][0], raw[i][1] - raw[0][1]);
    if (d > maxD) {
      maxD = d;
      idxB = i;
    }
  }

  function dp(arr) {
    if (arr.length <= 2) return arr;
    const a = arr[0];
    const b = arr[arr.length - 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz;
    let best = -1;
    let bestI = 0;
    for (let i = 1; i < arr.length - 1; i++) {
      let dist;
      if (lenSq < 1e-8) {
        dist = Math.hypot(arr[i][0] - a[0], arr[i][1] - a[1]);
      } else {
        const t = Math.max(0, Math.min(1, ((arr[i][0] - a[0]) * dx + (arr[i][1] - a[1]) * dz) / lenSq));
        dist = Math.hypot(arr[i][0] - (a[0] + t * dx), arr[i][1] - (a[1] + t * dz));
      }
      if (dist > best) {
        best = dist;
        bestI = i;
      }
    }
    if (best > tol) {
      const left = dp(arr.slice(0, bestI + 1));
      const right = dp(arr.slice(bestI));
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  }

  const part1 = dp(raw.slice(0, idxB + 1));
  const part2 = dp(raw.slice(idxB).concat([raw[0]]));
  let pts = part1.slice(0, -1).concat(part2.slice(0, -1));

  let changed = true;
  while (changed && pts.length > 4) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      if (pts.length <= 4) break;
      const j = (i + 1) % pts.length;
      const a = pts[i];
      const b = pts[j];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < minEdge) {
        if (nearAnyGate(a, 14) || nearAnyGate(b, 14)) continue;
        pts[i] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
        pts.splice(j, 1);
        changed = true;
        break;
      }
    }
  }

  // 大门投影切分：确保任意长边若穿过已建大门，在大门中心投影处切分，杜绝围墙跨过大门
  if (gates.length > 0 && pts.length >= 3) {
    const withAnchors = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      withAnchors.push(a);
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len > 18.0) {
        const lenSq = len * len;
        const splits = [];
        for (let gi = 0; gi < gates.length; gi++) {
          const g = gates[gi];
          const t = ((g.x - a[0]) * dx + (g.z - a[1]) * dz) / lenSq;
          if (t > 0.08 && t < 0.92) {
            const px = a[0] + t * dx;
            const pz = a[1] + t * dz;
            if (Math.hypot(g.x - px, g.z - pz) < 8.5) {
              splits.push({ t, pt: [px, pz] });
            }
          }
        }
        splits.sort((u, v) => u.t - v.t);
        for (let si = 0; si < splits.length; si++) {
          const prev = withAnchors[withAnchors.length - 1];
          if (Math.hypot(splits[si].pt[0] - prev[0], splits[si].pt[1] - prev[1]) > 4.0) {
            withAnchors.push(splits[si].pt);
          }
        }
      }
    }
    pts = withAnchors;
  }

  return pts.length >= 3 ? pts : ring;
}

/**
 * 连续围墙段规划器（先规划过滤，再生成几何）：
 * - 以 6~7.5m 细分步长沿小区闭合轮廓探测可建微段，精准绕开道路/建筑/陡坡/大门开口；
 * - 自动跨多边形拐角及闭合首尾合并相邻有效微段，形成真正连续的围墙走势；
 * - 严格过滤总长 < 18m 的孤立残断短墙段，杜绝被道路或建筑切碎后在空地上残留的一截截碎墙！
 */
function planContinuousWallRuns(resGuard, ring, gates, wallOpts) {
  if (!ring || ring.length < 3) {
    return { runs: [], shortRunsDiscarded: 0 };
  }

  const subStep = wallOpts.subStep ?? 6.5;
  const roadMargin = wallOpts.roadMargin ?? 1.30;
  const maxSlope = wallOpts.maxSlope ?? 0.36;
  const mainGateWidth = wallOpts.mainGateWidth ?? 12.0;
  const sideGateWidth = wallOpts.sideGateWidth ?? 8.5;

  function nearGateOpening(x, z) {
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      const gx = Number.isFinite(g._finalX) ? g._finalX : g.x;
      const gz = Number.isFinite(g._finalZ) ? g._finalZ : g.z;
      const halfW = (g.main ? mainGateWidth : sideGateWidth) * 0.5 + 0.25;
      if (Math.hypot(x - gx, z - gz) < halfW || Math.hypot(x - g.x, z - g.z) < halfW) {
        return true;
      }
    }
    return false;
  }

  const rawRuns = [];
  let curRun = null;

  function flushRun() {
    if (curRun && curRun.segs.length > 0) {
      rawRuns.push(curRun);
    }
    curRun = null;
  }

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLen < 1.2) continue;

    const steps = Math.max(1, Math.ceil(edgeLen / subStep));
    const dx = (b[0] - a[0]) / edgeLen;
    const dz = (b[1] - a[1]) / edgeLen;
    const rotY = Math.atan2(-dz, dx);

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
        !resGuard.isClearForWall(mx, mz, roadMargin, maxSlope) ||
        !resGuard.isClearForWall(x0, z0, roadMargin * 0.85, maxSlope) ||
        !resGuard.isClearForWall(x1, z1, roadMargin * 0.85, maxSlope);

      if (blocked) {
        flushRun();
        continue;
      }

      if (!curRun) {
        curRun = { segs: [], totalLen: 0 };
      } else {
        // 若与上一段终点断开（例如跳过极短退化边），重新起段
        const prev = curRun.segs[curRun.segs.length - 1];
        if (Math.hypot(x0 - prev.x1, z0 - prev.z1) > 0.65) {
          flushRun();
          curRun = { segs: [], totalLen: 0 };
        }
      }

      curRun.segs.push({ x0, z0, x1, z1, mx, mz, len: segLen, dx, dz, rotY });
      curRun.totalLen += segLen;
    }
  }
  flushRun();

  // 闭合环首尾衔接合并（防止原本完整闭合的长墙在顶点 0 处被人为切成两截）
  if (rawRuns.length > 1) {
    const first = rawRuns[0];
    const last = rawRuns[rawRuns.length - 1];
    const fStart = first.segs[0];
    const lEnd = last.segs[last.segs.length - 1];
    if (Math.hypot(fStart.x0 - lEnd.x1, fStart.z0 - lEnd.z1) < 0.65) {
      last.segs.push(...first.segs);
      last.totalLen += first.totalLen;
      rawRuns.shift();
    }
  }

  // 严格剔除连续有效长度 < 18m 的孤立残断短墙
  const runs = [];
  let shortRunsDiscarded = 0;
  for (let i = 0; i < rawRuns.length; i++) {
    if (rawRuns[i].totalLen >= MIN_CONTINUOUS_WALL_LEN) {
      runs.push(rawRuns[i]);
    } else {
      shortRunsDiscarded++;
    }
  }

  return { runs, shortRunsDiscarded };
}

/**
 * 计算点到所有已通过过滤的连续有效围墙（>= 18m）的最短 2D 距离
 */
function distPointToWallRuns(px, pz, runs) {
  let bestSq = Infinity;
  for (let ri = 0; ri < runs.length; ri++) {
    const segs = runs[ri].segs;
    for (let si = 0; si < segs.length; si++) {
      const s = segs[si];
      const dx = s.x1 - s.x0;
      const dz = s.z1 - s.z0;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / lenSq)) : 0;
      const cx = s.x0 + t * dx;
      const cz = s.z0 + t * dz;
      const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (dSq < bestSq) bestSq = dSq;
    }
  }
  return Math.sqrt(bestSq);
}

/**
 * 校验小区大门两侧是否具备真实围墙或紧邻建筑支撑（彻底杜绝孤立悬浮大门）：
 * - 门左/右侧翼均须由以下之一支撑：
 *   1) 与已通过 >= 18m 筛选的连续有效围墙自然衔接（距离 <= 5.8m）；
 *   2) 紧邻小区既有建筑边缘形成院落合围（侧翼 6.5m 半径内存在建筑）；
 * - 若大门周围围墙已被裁空且两侧悬空立于平地/路边，则返回 false 直接跳过该孤立门头！
 */
function isGateSupportedByWallsOrBuildings(resGuard, gate, survivingRuns) {
  const fx = Number.isFinite(gate._finalX) ? gate._finalX : gate.x;
  const fz = Number.isFinite(gate._finalZ) ? gate._finalZ : gate.z;
  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;
  const isMain = Boolean(gate.main);
  const half = isMain ? 5.5 : 3.9;

  function checkFlank(sign) {
    const flankOffset = isMain && sign > 0 ? half + 2.6 : half + 1.4;
    const ux = fx + tx * (sign * flankOffset);
    const uz = fz + tz * (sign * flankOffset);
    const wallDist = distPointToWallRuns(ux, uz, survivingRuns);
    const hasWall = wallDist <= GATE_WALL_SUPPORT_RADIUS;
    const hasBldg = !resGuard.isBuildingFree(ux, uz, GATE_BLDG_SUPPORT_RADIUS);
    return { hasWall, hasBldg };
  }

  const left = checkFlank(-1);
  const right = checkFlank(1);
  const leftSupported = left.hasWall || left.hasBldg;
  const rightSupported = right.hasWall || right.hasBldg;

  // 两侧均有有效支撑（双侧连续围墙、一侧连续围墙+一侧建筑，或双侧夹楼院门）
  return leftSupported && rightSupported;
}

/**
 * 在已通过 >= 18m 连续性筛选的围墙段内，将同向共线且地面平直（中点高程偏差 < 0.14m）的连续微段合并为长直段（<= 22m），
 * 在 100% 保持 6m 精度裁剪、零碎墙段与坡地贴合的前提下，把围墙三角面与构图耗时降低 ~3–4 倍！
 */
function mergeCollinearWallSegments(segs, resGuard, maxSpan = 22.0) {
  if (!segs || segs.length <= 1) return segs || [];
  const out = [];
  let cur = { ...segs[0] };

  for (let i = 1; i < segs.length; i++) {
    const nxt = segs[i];
    const dot = cur.dx * nxt.dx + cur.dz * nxt.dz;
    const combinedLen = cur.len + nxt.len;
    if (dot > 0.999 && combinedLen <= maxSpan) {
      const y0 = resGuard.sampleGroundY(cur.x0, cur.z0);
      const y1 = resGuard.sampleGroundY(nxt.x1, nxt.z1);
      const yMidActual = resGuard.sampleGroundY(cur.x1, cur.z1);
      const t = cur.len / combinedLen;
      const yMidInterp = y0 + (y1 - y0) * t;
      if (Math.abs(yMidActual - yMidInterp) < 0.14 && Math.abs(y1 - y0) < 0.32) {
        cur.x1 = nxt.x1;
        cur.z1 = nxt.z1;
        cur.len = combinedLen;
        cur.mx = (cur.x0 + cur.x1) * 0.5;
        cur.mz = (cur.z0 + cur.z1) * 0.5;
        continue;
      }
    }
    out.push(cur);
    cur = { ...nxt };
  }
  out.push(cur);
  return out;
}

/**
 * 发射经连续性过滤后的实心铁艺围墙（带 -2.2m 坡地深埋基座与斜坡竖向搭接，零悬空、零断截）
 */
function emitContinuousWallRuns(tileSys, resGuard, runs, wallOpts) {
  const wallHeight = wallOpts.wallHeight ?? 2.25;
  const baseHeight = wallOpts.baseHeight ?? 0.86;
  const wallThick = wallOpts.wallThick ?? 0.30;
  const pillarSpacing = wallOpts.pillarSpacing ?? 32;
  const pillarSize = wallOpts.pillarSize ?? 0.52;
  const skirtDepth = wallOpts.skirtDepth ?? WALL_SLOPE_SKIRT_DEPTH;
  const picketSpacing = wallOpts.picketSpacing ?? 8.0;
  const maxMergedSpan = wallOpts.maxMergedSpan ?? 24.0;
  const baseMat = wallOpts.baseMat || 'urbanWallBase';
  const capMat = wallOpts.capMat || 'urbanWallCap';
  const fenceMat = wallOpts.fenceMat || 'urbanFenceIron';

  let segmentsBuilt = 0;
  let pillarsBuilt = 0;
  const wallSegments = [];

  function emitPillar(px, pz) {
    const gy = resGuard.sampleGroundY(px, pz);
    const pH = wallHeight + 0.18;
    tileSys.addGroundedBox(baseMat, px, gy, pz, pillarSize, pH, pillarSize, 0, skirtDepth, false);
    tileSys.addBox(capMat, px, gy + pH + 0.07, pz, pillarSize + 0.14, 0.14, pillarSize + 0.14, 0, false);
    pillarsBuilt++;
  }

  for (let ri = 0; ri < runs.length; ri++) {
    const rawSegs = runs[ri].segs;
    if (!rawSegs || rawSegs.length === 0) continue;
    const segs = mergeCollinearWallSegments(rawSegs, resGuard, maxMergedSpan);

    const firstSeg = segs[0];
    const lastSeg = segs[segs.length - 1];
    const isClosedLoop = Math.hypot(firstSeg.x0 - lastSeg.x1, firstSeg.z0 - lastSeg.z1) < 0.65;

    emitPillar(firstSeg.x0, firstSeg.z0);
    let distSincePillar = 0;

    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];

      // 折角处自动补立转角石柱，使转弯收口利落严实
      if (si > 0) {
        const prev = segs[si - 1];
        const cornerDot = prev.dx * seg.dx + prev.dz * seg.dz;
        if (cornerDot < 0.927 && distSincePillar > 2.5) {
          emitPillar(seg.x0, seg.z0);
          distSincePillar = 0;
        }
      }

      const y0 = resGuard.sampleGroundY(seg.x0, seg.z0);
      const y1 = resGuard.sampleGroundY(seg.x1, seg.z1);
      const yMin = Math.min(y0, y1);
      const yMax = Math.max(y0, y1);
      const yMid = (y0 + y1) * 0.5;
      const slopeDelta = yMax - yMin;

      // 坡地墙体基座向下深扎 -2.2m（低于较低端点 yMin 至少 2.2m），并略微抬升竖向搭接消除台阶透光缝
      const plunge = (yMid - yMin) + skirtDepth;
      const segBaseH = baseHeight + Math.min(0.45, slopeDelta * 0.45);
      const segWallH = wallHeight + Math.min(0.45, slopeDelta * 0.45);

      tileSys.addGroundedBox(baseMat, seg.mx, yMid, seg.mz, seg.len + 0.10, segBaseH, wallThick, seg.rotY, plunge, false);
      tileSys.addBox(capMat, seg.mx, yMid + segBaseH + 0.06, seg.mz, seg.len + 0.12, 0.12, wallThick + 0.10, seg.rotY, false);

      if (segWallH > segBaseH + 0.35) {
        const fenceH = segWallH - segBaseH - 0.12;
        const fenceBot = yMid + segBaseH + 0.12;
        tileSys.addBox(fenceMat, seg.mx, fenceBot + fenceH - 0.05, seg.mz, seg.len + 0.04, 0.08, 0.08, seg.rotY, false);
        tileSys.addBox(fenceMat, seg.mx, fenceBot + 0.12, seg.mz, seg.len + 0.04, 0.06, 0.06, seg.rotY, false);
        const barCount = Math.max(1, Math.floor(seg.len / picketSpacing));
        for (let bIdx = 1; bIdx < barCount; bIdx++) {
          const bt = bIdx / barCount;
          const bx = seg.x0 + (seg.x1 - seg.x0) * bt;
          const bz = seg.z0 + (seg.z1 - seg.z0) * bt;
          const by = y0 + (y1 - y0) * bt + segBaseH + 0.12;
          tileSys.addBox(fenceMat, bx, by + fenceH * 0.5, bz, 0.07, fenceH, 0.07, seg.rotY, false);
        }
      }

      wallSegments.push({ x1: seg.x0, z1: seg.z0, x2: seg.x1, z2: seg.z1, halfThick: wallThick * 0.5, wallHeight: segWallH });
      segmentsBuilt++;
      distSincePillar += seg.len;

      if (distSincePillar >= pillarSpacing && si + 1 < segs.length) {
        emitPillar(seg.x1, seg.z1);
        distSincePillar = 0;
      }
    }

    if (!isClosedLoop) {
      emitPillar(lastSeg.x1, lastSeg.z1);
    }
  }

  return { segmentsBuilt, pillarsBuilt, wallSegments };
}

/**
 * 将小区每座已建大门的左右外门墩（主门右侧为人行翼廊立柱）无缝桥接至相邻围墙端点，
 * 彻底消除因围墙离散分段步长在门柱与围墙端柱之间遗留的 1~5m 空隙。
 */
function emitGateToWallConnectors(tileSys, resGuard, builtGates, runs, wallOpts, outWallSegments = null) {
  if (!builtGates || builtGates.length === 0 || !runs || runs.length === 0) return;

  const wallHeight = wallOpts.wallHeight ?? 2.25;
  const baseHeight = wallOpts.baseHeight ?? 0.86;
  const wallThick = wallOpts.wallThick ?? 0.30;
  const skirtDepth = wallOpts.skirtDepth ?? WALL_SLOPE_SKIRT_DEPTH;
  const baseMat = wallOpts.baseMat || 'urbanWallBase';
  const capMat = wallOpts.capMat || 'urbanWallCap';
  const fenceMat = wallOpts.fenceMat || 'urbanFenceIron';

  const endpoints = [];
  for (let ri = 0; ri < runs.length; ri++) {
    const segs = runs[ri].segs;
    if (!segs || segs.length === 0) continue;
    const first = segs[0];
    const last = segs[segs.length - 1];
    if (Math.hypot(first.x0 - last.x1, first.z0 - last.z1) < 0.65) continue; // 闭合环无断口
    endpoints.push([first.x0, first.z0], [last.x1, last.z1]);
  }
  if (endpoints.length === 0) return;

  for (let gi = 0; gi < builtGates.length; gi++) {
    const g = builtGates[gi];
    const fx = Number.isFinite(g._finalX) ? g._finalX : g.x;
    const fz = Number.isFinite(g._finalZ) ? g._finalZ : g.z;
    const nLen = Math.hypot(g.nx || 0, g.nz || 1) || 1;
    const nx = (g.nx || 0) / nLen;
    const nz = (g.nz || 1) / nLen;
    const tx = -nz;
    const tz = nx;
    const isMain = Boolean(g.main);
    const half = isMain ? 5.5 : 3.9;

    const flanks = [
      { sign: -1, anchorU: -(half + 0.50) },
      { sign: 1, anchorU: isMain ? half + 2.2 + 0.25 : half + 0.50 },
    ];

    for (let fi = 0; fi < flanks.length; fi++) {
      const { sign, anchorU } = flanks[fi];
      const ax = fx + tx * anchorU;
      const az = fz + tz * anchorU;
      const minAlong = Math.abs(anchorU) - 0.5;

      let best = null;
      let bestDist = 9.5;
      for (let ei = 0; ei < endpoints.length; ei++) {
        const ep = endpoints[ei];
        const along = (ep[0] - fx) * (sign * tx) + (ep[1] - fz) * (sign * tz);
        const perp = Math.abs((ep[0] - fx) * nx + (ep[1] - fz) * nz);
        if (along < minAlong || perp > 4.2) continue;
        const d = Math.hypot(ep[0] - ax, ep[1] - az);
        if (d > 0.20 && d < bestDist) {
          bestDist = d;
          best = ep;
        }
      }
      if (!best) continue;

      const mx = (ax + best[0]) * 0.5;
      const mz = (az + best[1]) * 0.5;
      const spanSteps = Math.max(2, Math.ceil(bestDist / 2.0));
      let connOk = true;
      for (let si = 0; si <= spanSteps; si++) {
        const f = si / spanSteps;
        const sx = ax + (best[0] - ax) * f;
        const sz = az + (best[1] - az) * f;
        if (
          resGuard.isInWater(sx, sz) ||
          resGuard.roadClearance(sx, sz, 12) < 0.65 ||
          resGuard.elevatedClearance(sx, sz, 14) < 3.5 ||
          !resGuard.isBuildingFree(sx, sz, 0.75)
        ) {
          connOk = false;
          break;
        }
      }
      if (!connOk) continue;

      const dx = (best[0] - ax) / bestDist;
      const dz = (best[1] - az) / bestDist;
      const rotY = Math.atan2(-dz, dx);
      const y0 = resGuard.sampleGroundY(ax, az);
      const y1 = resGuard.sampleGroundY(best[0], best[1]);
      const yMin = Math.min(y0, y1);
      const yMax = Math.max(y0, y1);
      const yMid = (y0 + y1) * 0.5;
      const slopeDelta = yMax - yMin;
      const plunge = (yMid - yMin) + skirtDepth;
      const segBaseH = baseHeight + Math.min(0.45, slopeDelta * 0.45);
      const segWallH = wallHeight + Math.min(0.45, slopeDelta * 0.45);

      tileSys.addGroundedBox(baseMat, mx, yMid, mz, bestDist + 0.24, segBaseH, wallThick, rotY, plunge, false);
      tileSys.addBox(capMat, mx, yMid + segBaseH + 0.06, mz, bestDist + 0.26, 0.12, wallThick + 0.10, rotY, false);
      if (outWallSegments) {
        outWallSegments.push({ x1: ax, z1: az, x2: best[0], z2: best[1], halfThick: wallThick * 0.5, wallHeight: segWallH });
      }

      if (segWallH > segBaseH + 0.35) {
        const fenceH = segWallH - segBaseH - 0.12;
        const fenceBot = yMid + segBaseH + 0.12;
        tileSys.addBox(fenceMat, mx, fenceBot + fenceH - 0.05, mz, bestDist + 0.18, 0.08, 0.08, rotY, false);
        tileSys.addBox(fenceMat, mx, fenceBot + 0.12, mz, bestDist + 0.18, 0.06, 0.06, rotY, false);
        const barCount = Math.max(2, Math.floor(bestDist / 1.4));
        for (let bIdx = 1; bIdx < barCount; bIdx++) {
          const bt = bIdx / barCount;
          const bx = ax + (best[0] - ax) * bt;
          const bz = az + (best[1] - az) * bt;
          const by = y0 + (y1 - y0) * bt + segBaseH + 0.12;
          tileSys.addBox(fenceMat, bx, by + fenceH * 0.5, bz, 0.07, fenceH, 0.07, rotY, false);
        }
      }
    }
  }
}

/**
 * 若大门位于缓坡地形，为左右主墩补充 -2.2m 深埋地基墩脚，防止斜坡侧悬空
 */
function emitSlopedGateAnchors(tileSys, resGuard, gate) {
  const fx = Number.isFinite(gate._finalX) ? gate._finalX : gate.x;
  const fz = Number.isFinite(gate._finalZ) ? gate._finalZ : gate.z;
  if (resGuard.sampleSlope(fx, fz) <= 0.06) return;

  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;
  const half = gate.main ? 5.5 : 3.9;
  const rotY = Math.atan2(-tz, tx);
  const gy = resGuard.sampleGroundY(fx, fz);

  for (const sign of [-1, 1]) {
    const px = fx + tx * (sign * half);
    const pz = fz + tz * (sign * half);
    const pgy = resGuard.sampleGroundY(px, pz);
    const topY = Math.max(gy, pgy) + 0.15;
    const botY = Math.min(gy, pgy) - WALL_SLOPE_SKIRT_DEPTH;
    const h = Math.max(0.5, topY - botY);
    tileSys.addBox('urbanWallBase', px, botY + h * 0.5, pz, 1.32, h, 1.32, rotY, false);
  }
}

/**
 * 为住宅主大门的人行翼廊补充实体门禁刷卡闸机立柱与铁艺摆闸门页（与 buildCompoundGate 退线严格对齐）
 */
function emitMainGateTurnstile(tileSys, resGuard, gate) {
  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;

  let gx = gate.x;
  let gz = gate.z;
  if (resGuard.roadClearance(gx, gz, 10) < 1.2) {
    gx -= nx * 1.8;
    gz -= nz * 1.8;
  }

  const half = 5.5;
  const px = gx + tx * (half + 1.1) - nx * 0.25;
  const pz = gz + tz * (half + 1.1) - nz * 0.25;

  if (
    !isInsidePlinth(px, pz, -8) ||
    resGuard.isInLandmark(px, pz) ||
    resGuard.isInNonResidential(px, pz, 1.0) ||
    resGuard.isInWater(px, pz) ||
    resGuard.roadClearance(px, pz, 6) < 0.5 ||
    !resGuard.isBuildingFree(px, pz, 1.8)
  ) {
    return;
  }

  const gy = resGuard.sampleGroundY(px, pz);
  const rotY = Math.atan2(-tz, tx);
  const kx = gx + tx * (half + 1.72) - nx * 0.25;
  const kz = gz + tz * (half + 1.72) - nz * 0.25;
  tileSys.addGroundedBox('urbanGateAccent', kx, gy, kz, 0.26, 1.08, 0.32, rotY, 0.4, false);
  tileSys.addBox('urbanFenceIron', px, gy + 0.58, pz, 1.18, 0.86, 0.06, rotY, false);
}

/**
 * 校验定向中庭矩形的 9 个采样点（中心 + 四角 + 四边中点）均避开非居住地块、建筑、道路、高架、水域、地标与陡坡
 */
function isRectClearForCourtyard(resGuard, cx, cz, w, d, rotY) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const nx = Math.max(2, Math.ceil(w / 4.0));
  const nz = Math.max(2, Math.ceil(d / 4.0));

  for (let ix = 0; ix <= nx; ix++) {
    const lx = -hw + (ix / nx) * w;
    for (let iz = 0; iz <= nz; iz++) {
      const lz = -hd + (iz / nz) * d;
      const wx = cx + lx * c + lz * s;
      const wz = cz - lx * s + lz * c;
      if (!isInsidePlinth(wx, wz, -8)) return false;
      if (resGuard.isInLandmark(wx, wz)) return false;
      if (resGuard.isInNonResidential(wx, wz, 1.5)) return false;
      if (resGuard.isInWater(wx, wz)) return false;
      if (resGuard.sampleSlope(wx, wz) >= 0.16) return false;
      if (!resGuard.isBuildingFree(wx, wz, 1.2)) return false;
      if (resGuard.roadClearance(wx, wz, 10) < 1.5) return false;
      if (resGuard.elevatedClearance(wx, wz, 12) < 2.0) return false;
    }
  }
  return true;
}

/**
 * 实心社区木质遮阴廊架（4 根落地防腐木柱 + 2 道主纵梁 + 5 道顶部横格栅椽）
 */
function emitNeighborhoodPergola(tileSys, resGuard, cx, cz, rotY) {
  if (!resGuard.isClearForProp(cx, cz, 3.8, 1.8, 0.14)) return false;

  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const toW = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];

  const colOffsets = [
    [-2.5, -1.3],
    [2.5, -1.3],
    [2.5, 1.3],
    [-2.5, 1.3],
  ];
  for (let i = 0; i < colOffsets.length; i++) {
    const [px, pz] = toW(colOffsets[i][0], colOffsets[i][1]);
    if (!resGuard.isClearForProp(px, pz, 1.4, 1.6, 0.15)) return false;
  }

  const gy = resGuard.sampleGroundY(cx, cz);
  const colH = 2.85;
  for (let i = 0; i < colOffsets.length; i++) {
    const [px, pz] = toW(colOffsets[i][0], colOffsets[i][1]);
    const pgy = resGuard.sampleGroundY(px, pz);
    const h = Math.max(2.2, gy + colH - pgy);
    tileSys.addGroundedBox('urbanParkWood', px, pgy, pz, 0.24, h, 0.24, rotY, 0.55, false);
  }

  for (const vz of [-1.3, 1.3]) {
    const [bx, bz] = toW(0, vz);
    tileSys.addBox('urbanParkWood', bx, gy + colH + 0.08, bz, 6.2, 0.22, 0.22, rotY, false);
  }

  const rafterCount = 5;
  for (let i = 0; i < rafterCount; i++) {
    const u = -2.6 + (i / (rafterCount - 1)) * 5.2;
    const [rx, rz] = toW(u, 0);
    tileSys.addBox('urbanParkWood', rx, gy + colH + 0.26, rz, 0.14, 0.16, 3.6, rotY, false);
  }

  return true;
}

/**
 * 实心社区石凳（落地双石墩支脚 + 花岗岩压顶座面）
 */
function emitStoneBench(tileSys, resGuard, cx, cz, rotY) {
  if (!resGuard.isClearForProp(cx, cz, 1.4, 1.6, 0.15)) return false;
  const gy = resGuard.sampleGroundY(cx, cz);
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);

  for (const lu of [-0.62, 0.62]) {
    const lx = cx + lu * c;
    const lz = cz - lu * s;
    tileSys.addGroundedBox('urbanWallBase|solidWall', lx, gy, lz, 0.20, 0.42, 0.44, rotY, 0.4, false);
  }
  addBench(tileSys,cx,gy+.52,cz,rotY,1.85,'小区石凳');
  tileSys.addBox('urbanWallCap|thin', cx, gy + 0.46, cz, 1.85, 0.12, 0.52, rotY, false);
  return true;
}

/**
 * 构建全城类别 1：住宅小区三维图层
 * @param {object} urbanData - public/data/urban-districts.json 解析对象
 * @param {object} guard - createUrbanCollisionGuard 返回的全城碰撞卫士
 * @param {object} mapCtx - createMapContext 返回的地形上下文
 * @param {object} materialLib - ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} 命名为 'UrbanResidential' 的独立 THREE.Group
 */
export function buildResidentialCompoundsGroup(urbanData, guard, mapCtx, materialLib) {
  return finishBuild(buildResidentialCompoundsGroupSteps(urbanData, guard, mapCtx, materialLib));
}

export function* buildResidentialCompoundsGroupSteps(urbanData, guard, mapCtx, materialLib) {
  const tileSys = createUrbanTileSystem(800);
  registerTreePrototypes(tileSys);

  // 构建全城非居住地块排斥索引，并包装出住宅专用碰撞卫士
  const nonResIndex = createNonResidentialIndex(urbanData);
  const resGuard = createResidentialGuard(guard, nonResIndex);

  const rawResidential = ((urbanData && urbanData.districts) || []).filter(
    (d) => d && d.cat === 'residential' && Array.isArray(d.ring) && d.ring.length >= 3
  );

  // 剔除质心落入非居住地块或命名属于广场/站点的伪居住多边形（如 柳州站东广场、保利商业广场等）
  const builtCompoundDistrictIds = new Set();
  const builtCompoundWalls = [];
  const builtCompoundGates = [];
  let skippedOverlapDistricts = 0;
  const districts = [];
  for (let i = 0; i < rawResidential.length; i++) {
    const d = rawResidential[i];
    if (d.id != null) builtCompoundDistrictIds.add(d.id);
    const name = d.name || '';
    if (name.includes('广场') || name.includes('站')) {
      skippedOverlapDistricts++;
      continue;
    }
    if (Number.isFinite(d.cx) && Number.isFinite(d.cz) && nonResIndex.containsPoint(d.cx, d.cz)) {
      skippedOverlapDistricts++;
      continue;
    }
    districts.push(d);
  }

  // 面积降序：优先保障旗舰与大型社区的大门、围墙与绿植空间
  const sortedDistricts = [...districts].sort((a, b) => (b.area || 0) - (a.area || 0));

  const globalPlacedGates = [];
  const treeHash = new Map();
  let treesPlaced = 0;

  function canPlaceTree(x, z) {
    if (!resGuard.isClearForProp(x, z, 2.2, 1.8, 0.22)) return false;
    const gx = Math.floor(x / TREE_HASH_CELL);
    const gz = Math.floor(z / TREE_HASH_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = treeHash.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          if (Math.hypot(x - p[0], z - p[1]) < MIN_TREE_SEPARATION) return false;
        }
      }
    }
    return true;
  }

  function tryPlaceTree(x, z, species, scale, rotY) {
    if (!canPlaceTree(x, z)) return false;
    const gy = resGuard.sampleGroundY(x, z);
    addUrbanTree(tileSys, x, gy, z, species, scale, rotY);
    const gx = Math.floor(x / TREE_HASH_CELL);
    const gz = Math.floor(z / TREE_HASH_CELL);
    const key = `${gx},${gz}`;
    let list = treeHash.get(key);
    if (!list) {
      list = [];
      treeHash.set(key, list);
    }
    list.push([x, z]);
    treesPlaced++;
    return true;
  }

  function pickSpecies(rng, preferPalm = false) {
    const r = rng();
    if (preferPalm) {
      if (r < 0.60) return 'palm';
      if (r < 0.85) return 'bauhinia';
      return 'camphor';
    }
    if (r < 0.30) return 'camphor';
    if (r < 0.56) return 'bauhinia';
    if (r < 0.82) return 'palm';
    return 'banyan';
  }

  let compoundsBuilt = 0;
  let gatesBuilt = 0;
  let mainGatesBuilt = 0;
  let gatesNudged = 0;
  let gatesSkippedBuilding = 0;
  let gatesSkippedIsolated = 0;
  let wallRunsBuilt = 0;
  let wallShortRunsDiscarded = 0;
  let wallSegmentsBuilt = 0;
  let wallPillarsBuilt = 0;
  let courtyardsBuilt = 0;
  let pergolasBuilt = 0;
  let benchesBuilt = 0;
  let perimeterTreesPlaced = 0;

  for (let idx = 0; idx < sortedDistricts.length; idx++) {
    if (idx % 8 === 0) yield;
    const d = sortedDistricts[idx];
    const area = d.area || 0;
    const rng = createRng(hashString(`${d.id || ''}_${d.name || ''}_${idx}`));

    // ------------------------------------------------------------------
    // 1. 候选小区大门净空预筛（先不发射几何，待围墙连续性规划后校验两侧支撑，杜绝孤立悬浮大门）
    // ------------------------------------------------------------------
    const rawGates = Array.isArray(d.gates) ? d.gates : [];
    const orderedGates = [...rawGates].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
    const maxGatesForCompound = area >= 40000 ? 4 : area >= 12000 ? 2 : 1;

    const candidateGates = [];
    for (let gi = 0; gi < orderedGates.length && candidateGates.length < maxGatesForCompound; gi++) {
      const rawG = orderedGates[gi];
      if (!rawG || !Number.isFinite(rawG.x) || !Number.isFinite(rawG.z)) continue;

      // 若原先主门被楼体阻挡跳过，则允许首个通过校验的入口自动升级为主大门
      const candidateGate =
        candidateGates.length === 0 && !rawG.main && orderedGates.some((og) => og && og.main)
          ? { ...rawG, main: true }
          : rawG;

      const resolved = resolveClearResidentialGate(resGuard, candidateGate);
      if (!resolved) {
        gatesSkippedBuilding++;
        continue;
      }

      let tooClose = false;
      for (let k = 0; k < candidateGates.length; k++) {
        const cg = candidateGates[k].resolved;
        if (Math.hypot(resolved.x - cg.x, resolved.z - cg.z) < MIN_GATE_SEPARATION) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        for (let k = 0; k < globalPlacedGates.length; k++) {
          const og = globalPlacedGates[k];
          if (Math.hypot(resolved.x - og[0], resolved.z - og[1]) < MIN_GATE_SEPARATION) {
            tooClose = true;
            break;
          }
        }
      }
      if (tooClose) continue;

      candidateGates.push({ resolved, rawG });
    }

    // ------------------------------------------------------------------
    // 2. 连续围墙规划（过滤 < 18m 碎段） + 孤立大门剔除 + 坡地 -2.2m 深埋发射
    // ------------------------------------------------------------------
    const isFlagship = area >= 60000;
    const wallOpts = isFlagship
      ? {
          style: 'fence',
          wallHeight: 2.35,
          baseHeight: 0.88,
          wallThick: 0.32,
          pillarSpacing: 28,
          pillarSize: 0.56,
          mainGateWidth: 12.2,
          sideGateWidth: 8.6,
          skirtDepth: WALL_SLOPE_SKIRT_DEPTH,
          roadMargin: 1.30,
          maxSlope: 0.36,
          subStep: 6.0,
          picketSpacing: 5.5,
        }
      : {
          style: 'fence',
          wallHeight: 2.22,
          baseHeight: 0.86,
          wallThick: 0.30,
          pillarSpacing: 42,
          pillarSize: 0.50,
          mainGateWidth: 11.8,
          sideGateWidth: 8.4,
          skirtDepth: WALL_SLOPE_SKIRT_DEPTH,
          roadMargin: 1.30,
          maxSlope: 0.36,
          subStep: 7.5,
          picketSpacing: 16.0,
        };

    // 门楼因车道、楼体或支撑不足被跳过时，钟楼公共步廊仍须通向地图中的出入口。
    // 只切围墙本身。行人与载具继续直接使用最终墙段，入口不另设虚拟道闸。
    const courtyard = hasClockCourt(d);
    const wallOpenings = (kept) => {
      const openings = kept.map((c) => c.resolved);
      if (courtyard) {
        for (const g of rawGates) {
          if (Number.isFinite(g?.x) && Number.isFinite(g.z) && !kept.some((c) => c.rawG === g)) openings.push(g);
        }
      }
      return openings;
    };
    const candidateResolvedList = wallOpenings(candidateGates);
    let cleanRing = simplifyRingForWall(
      d.ring,
      candidateResolvedList,
      isFlagship ? 2.6 : 4.2,
      isFlagship ? 11.0 : 16.0
    );

    let wallPlan = planContinuousWallRuns(resGuard, cleanRing, candidateResolvedList, wallOpts);

    // 校验大门两侧支撑：仅保留两侧连接 >= 18m 连续围墙或紧邻建筑边缘的大门，彻底跳过孤立悬浮大门
    const supportedCandidates = [];
    for (let ci = 0; ci < candidateGates.length; ci++) {
      const item = candidateGates[ci];
      if (isGateSupportedByWallsOrBuildings(resGuard, item.resolved, wallPlan.runs)) {
        supportedCandidates.push(item);
      } else {
        gatesSkippedIsolated++;
      }
    }

    // 若有孤立大门被跳过，用剩余有效大门重算一次连续围墙规划，避免在围墙上残留空洞
    if (supportedCandidates.length < candidateGates.length) {
      const supportedResolvedList = wallOpenings(supportedCandidates);
      cleanRing = simplifyRingForWall(
        d.ring,
        supportedResolvedList,
        isFlagship ? 2.6 : 4.2,
        isFlagship ? 11.0 : 16.0
      );
      wallPlan = planContinuousWallRuns(resGuard, cleanRing, supportedResolvedList, wallOpts);
    }

    // 正式发射通过两侧支撑校验的大门、岗亭、道闸与坡地深埋墩脚
    const builtGates = [];
    for (let si = 0; si < supportedCandidates.length; si++) {
      const { resolved, rawG } = supportedCandidates[si];
      if (buildCompoundGate(tileSys, resGuard, resolved, 'residential')) {
        if (Math.hypot(resolved.x - rawG.x, resolved.z - rawG.z) > 0.2) {
          gatesNudged++;
        }
        emitSlopedGateAnchors(tileSys, resGuard, resolved);
        builtGates.push(resolved);
        builtCompoundGates.push({
          districtId: d.id,
          districtName: d.name || '社区大院',
          cat: 'residential',
          main: Boolean(resolved.main),
          name: resolved.name || rawG.name || (resolved.main ? '主门' : '侧门'),
          x: Number.isFinite(resolved._placedX) ? resolved._placedX : (Number.isFinite(resolved._finalX) ? resolved._finalX : resolved.x),
          z: Number.isFinite(resolved._placedZ) ? resolved._placedZ : (Number.isFinite(resolved._finalZ) ? resolved._finalZ : resolved.z),
          rawX: rawG.x,
          rawZ: rawG.z,
          nx: resolved.nx || 0,
          nz: resolved.nz || 1,
        });
        globalPlacedGates.push([resolved.x, resolved.z]);
        gatesBuilt++;
        if (resolved.main) {
          mainGatesBuilt++;
          emitMainGateTurnstile(tileSys, resGuard, resolved);
        }
      }
    }

    // 正式发射过滤后的连续有效围墙（总长均 >= 18m，基础下扎 -2.2m）
    const wallRes = emitContinuousWallRuns(tileSys, resGuard, wallPlan.runs, wallOpts);
    const connWalls = [];
    // 将每座已建大门的左右外门墩（主门右侧为人行翼廊立柱）无缝桥接至相邻围墙端点，彻底消除门柱旁 1~5m 空隙
    emitGateToWallConnectors(tileSys, resGuard, builtGates, wallPlan.runs, wallOpts, connWalls);
    for (const seg of wallRes.wallSegments) {
      builtCompoundWalls.push({ ...seg, districtId: d.id, cat: 'residential' });
    }
    for (const seg of connWalls) {
      builtCompoundWalls.push({ ...seg, districtId: d.id, cat: 'residential' });
    }
    wallRunsBuilt += wallPlan.runs.length;
    wallShortRunsDiscarded += wallPlan.shortRunsDiscarded;
    wallSegmentsBuilt += wallRes.segmentsBuilt;
    wallPillarsBuilt += wallRes.pillarsBuilt;
    if (wallRes.segmentsBuilt > 0 || builtGates.length > 0) {
      compoundsBuilt++;
    }

    // ------------------------------------------------------------------
    // 3. 中庭园林铺装、抬升绿化草坪台地、遮阴廊架、石凳与亚热带乔木（院内 + 沿墙内侧绿带）
    // ------------------------------------------------------------------
    const openRects = Array.isArray(d.openRects) ? [...d.openRects] : [];
    openRects.sort((a, b) => (b.w * b.d) - (a.w * a.d));

    const maxPergolas = area >= 90000 ? 2 : area >= 18000 ? 1 : 0;
    let compoundPergolas = 0;
    const maxTreesForCompound = area >= 90000 ? 6 : area >= 40000 ? 3 : area >= 15000 ? 2 : 1;
    let compoundTrees = 0;

    // 3a. 旗舰及大社区主大门内侧对称迎宾树（南亚棕榈 / 柳州洋紫荆）
    if (area >= 35000 && builtGates.length > 0 && compoundTrees < maxTreesForCompound) {
      const mainGate = builtGates.find((g) => g.main) || builtGates[0];
      const nLen = Math.hypot(mainGate.nx || 0, mainGate.nz || 1) || 1;
      const nx = (mainGate.nx || 0) / nLen;
      const nz = (mainGate.nz || 1) / nLen;
      const tx = -nz;
      const tz = nx;
      for (const side of [-1, 1]) {
        if (compoundTrees >= maxTreesForCompound) break;
        const gx = mainGate.x + tx * (side * 8.2) - nx * 4.6;
        const gz = mainGate.z + tz * (side * 8.2) - nz * 4.6;
        if (tryPlaceTree(gx, gz, pickSpecies(rng, true), 0.92 + rng() * 0.25, rng() * Math.PI * 2)) {
          compoundTrees++;
        }
      }
    }

    // 3b. 小区中庭无楼无路 openRects：石材广场 + 无重叠石边抬升草坪 + 木质遮阴廊架 + 石凳 + 乔木
    const maxCourtyards = area >= 40000 ? 3 : area >= 15000 ? 2 : 1;
    let compoundCourtyards = 0;

    for (let ri = 0; ri < openRects.length && compoundCourtyards < maxCourtyards; ri++) {
      const r = openRects[ri];
      if (!r || !Number.isFinite(r.cx) || !Number.isFinite(r.cz) || !(r.w > 6 && r.d > 6)) continue;
      if (resGuard.sampleSlope(r.cx, r.cz) >= 0.14) continue;
      if (resGuard.isInWater(r.cx, r.cz) || resGuard.isInLandmark(r.cx, r.cz)) continue;
      if (resGuard.isInNonResidential(r.cx, r.cz, 2.0)) continue;

      const swapAxes = r.d > r.w;
      const rawU = swapAxes ? r.d : r.w;
      const rawV = swapAxes ? r.w : r.d;
      const rot = (r.rotY || 0) + (swapAxes ? Math.PI * 0.5 : 0);

      const targetU = Math.min(rawU - 3.2, 46.0);
      const targetV = Math.min(rawV - 3.2, 26.0);
      if (targetU < 7.0 || targetV < 6.0) continue;

      let safeU = 0;
      let safeV = 0;
      const shrinkFactors = [1.0, 0.82, 0.66, 0.52];
      for (let sf = 0; sf < shrinkFactors.length; sf++) {
        const cu = targetU * shrinkFactors[sf];
        const cv = targetV * shrinkFactors[sf];
        if (cu < 7.0 || cv < 6.0) break;
        if (isRectClearForCourtyard(resGuard, r.cx, r.cz, cu, cv, rot)) {
          safeU = cu;
          safeV = cv;
          break;
        }
      }
      if (safeU < 7.0 || safeV < 6.0) continue;

      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const toW = (u, v) => [r.cx + u * c + v * s, r.cz - u * s + v * c];
      const plazaMat = (idx + ri) % 2 === 0 ? 'urbanPlazaWarm' : 'urbanPlazaLight';

      if (safeU >= 18.0 && safeV >= 14.0) {
        const plazaU = Math.min(safeU * 0.44, 17.0);
        const plazaV = Math.min(safeV * 0.74, 15.0);
        buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaU, plazaV, rot, 0.055, 0.35, plazaMat, mapCtx, {
          skirtMat: 'urbanWallCap',
        });

        const lawnU = (safeU - plazaU) * 0.5 - 0.5;
        const lawnV = Math.min(safeV * 0.78, 16.5);
        if (lawnU >= 4.2 && lawnV >= 5.0) {
          const lawnOffsetU = plazaU * 0.5 + 0.5 + lawnU * 0.5;
          for (const side of [-1, 1]) {
            const [lx, lz] = toW(side * lawnOffsetU, 0);
            buildOrientedGroundRect(tileSys, lx, lz, lawnU, lawnV, rot, 0.10, 0.35, 'urbanTurfGreen', mapCtx, {
              skirtMat: 'urbanWallCap',
            });
          }
        }

        let hasPergola = false;
        if (compoundPergolas < maxPergolas) {
          if (emitNeighborhoodPergola(tileSys, resGuard, r.cx, r.cz, rot)) {
            compoundPergolas++;
            pergolasBuilt++;
            hasPergola = true;
          }
        }

        if ((hasPergola || ri === 0) && plazaU >= 11.0 && plazaV >= 9.0) {
          const benchU = plazaU * 0.34;
          const benchV = plazaV * 0.34;
          for (const side of [-1, 1]) {
            const [bx, bz] = toW(side * benchU, -benchV);
            if (emitStoneBench(tileSys, resGuard, bx, bz, rot)) {
              benchesBuilt++;
            }
          }
        }

        if (compoundTrees < maxTreesForCompound) {
          const treeSpots =
            lawnU >= 4.2
              ? [
                  [-(plazaU * 0.5 + 0.5 + lawnU * 0.5), 0],
                  [plazaU * 0.5 + 0.5 + lawnU * 0.5, 0],
                  [-plazaU * 0.45, plazaV * 0.48],
                  [plazaU * 0.45, -plazaV * 0.48],
                ]
              : [
                  [-safeU * 0.36, -safeV * 0.30],
                  [safeU * 0.36, safeV * 0.30],
                ];

          for (let ti = 0; ti < treeSpots.length && compoundTrees < maxTreesForCompound; ti++) {
            const [tx, tz] = toW(treeSpots[ti][0], treeSpots[ti][1]);
            const sp = pickSpecies(rng, false);
            const sc = sp === 'banyan' ? 0.95 + rng() * 0.25 : 0.85 + rng() * 0.30;
            if (tryPlaceTree(tx, tz, sp, sc, rng() * Math.PI * 2)) {
              compoundTrees++;
            }
          }
        }
      } else {
        const isLawn = (idx + ri) % 2 === 1;
        buildOrientedGroundRect(
          tileSys,
          r.cx,
          r.cz,
          safeU * 0.88,
          safeV * 0.88,
          rot,
          isLawn ? 0.09 : 0.055,
          0.35,
          isLawn ? 'urbanTurfGreen' : plazaMat,
          mapCtx,
          { skirtMat: 'urbanWallCap' }
        );

        if (!isLawn && ri === 0 && safeU >= 11.0 && safeV >= 8.0) {
          const [bx, bz] = toW(0, -safeV * 0.24);
          if (emitStoneBench(tileSys, resGuard, bx, bz, rot)) {
            benchesBuilt++;
          }
        }

        if (compoundTrees < maxTreesForCompound) {
          const [tx, tz] = toW(isLawn ? 0 : safeU * 0.26, isLawn ? 0 : safeV * 0.22);
          if (tryPlaceTree(tx, tz, pickSpecies(rng, false), 0.82 + rng() * 0.25, rng() * Math.PI * 2)) {
            compoundTrees++;
          }
        }
      }

      compoundCourtyards++;
      courtyardsBuilt++;
    }

    // 3c. 大型社区沿围墙内侧绿带补植亚热带乔木（独立配额 1~3 株，严格内缩 4.5m 并位于小区内部且避让非居住地块）
    const maxPerimTrees = area >= 90000 ? 3 : area >= 40000 ? 2 : area >= 22000 ? 1 : 0;
    let compoundPerimTrees = 0;
    if (maxPerimTrees > 0 && Number.isFinite(d.cx) && Number.isFinite(d.cz)) {
      for (let ei = 0; ei < cleanRing.length && compoundPerimTrees < maxPerimTrees; ei++) {
        const a = cleanRing[ei];
        const b = cleanRing[(ei + 1) % cleanRing.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 26.0) continue;
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        const toCx = d.cx - mx;
        const toCz = d.cz - mz;
        const toLen = Math.hypot(toCx, toCz);
        if (toLen < 12.0) continue;
        const px = mx + (toCx / toLen) * 4.5;
        const pz = mz + (toCz / toLen) * 4.5;
        if (!pointInStaticRing(px, pz, d.ring)) continue;
        if (tryPlaceTree(px, pz, pickSpecies(rng, false), 0.88 + rng() * 0.28, rng() * Math.PI * 2)) {
          compoundTrees++;
          compoundPerimTrees++;
          perimeterTreesPlaced++;
        }
      }
    }
  }

  const group = finalizeUrbanGroup('UrbanResidential', tileSys, materialLib);
  group.userData.builtCompoundDistrictIds = builtCompoundDistrictIds;
  group.userData.builtCompoundWalls = builtCompoundWalls;
  group.userData.builtCompoundGates = builtCompoundGates;
  group.userData.residentialStats = {
    totalDistricts: rawResidential.length,
    skippedOverlapDistricts,
    compoundsBuilt,
    gatesBuilt,
    mainGatesBuilt,
    gatesNudged,
    gatesSkippedBuilding,
    gatesSkippedIsolated,
    wallRunsBuilt,
    wallShortRunsDiscarded,
    wallSegmentsBuilt,
    wallPillarsBuilt,
    courtyardsBuilt,
    pergolasBuilt,
    benchesBuilt,
    treesPlaced,
    perimeterTreesPlaced,
  };
  return group;
}
