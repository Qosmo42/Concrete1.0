import { addBench } from '../RestSpots.js';
import { finishBuild } from '../BuildSteps.js';
import * as THREE from 'three';
import { isInsidePlinth, pointInRing } from '../MapBounds.js';
import { getLandmarkExclusionZone } from '../LandmarkExclusions.js';
import { CRAFTED_PUBLIC_SCHOOL_NAMES, getPublicSchoolByName, isCraftedPublicSchool } from '../schools/LiuzhouSchoolsCatalog.js';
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
 * 阶段 4.7 Wave 2 — 学校 / 医院 / 政府机关大院 3D 实心景观构建器
 * 严格遵循右手系 +Y 朝上、外法线逆时针、底部下扎 -0.50m 防悬空、零 NaN 顶点、
 * 全程接入 ClayToonMaterialLibrary（支持 B 键纯白膜 ↔ 三渲二淡彩无缝切换）。
 */

const PLINTH_SAFE_MARGIN = -8.0;

/* ============================================================================
 * 1. 通用数学、确定性随机、定向坐标系与占用区冲突检测工具
 * ============================================================================ */

function hashString(str) {
  let h = 2166136261;
  const s = String(str || 'civic');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seedInput) {
  let state = (typeof seedInput === 'number' ? seedInput >>> 0 : hashString(seedInput)) || 1337;
  return function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 定向局部坐标系（与 UrbanDistrictKit.js 中 addBox / buildOrientedGroundRect 旋转公式 100% 一致）
 * 局部 (lx, lz) -> 世界 (cx + lx * cos(rotY) + lz * sin(rotY), cz - lx * sin(rotY) + lz * cos(rotY))
 */
function makeFrame(cx, cz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    cx,
    cz,
    rotY,
    c,
    s,
    toW(lx, lz) {
      return [cx + lx * c + lz * s, cz - lx * s + lz * c];
    },
    toLocal(wx, wz) {
      const dx = wx - cx;
      const dz = wz - cz;
      return [dx * c - dz * s, dx * s + dz * c];
    },
  };
}

/**
 * 归一化定向矩形，保证长边沿局部 X (longDim >= shortDim)
 */
function normalizeRect(rect) {
  if (!rect || !Number.isFinite(rect.cx) || !Number.isFinite(rect.cz)) return null;
  const rawW = Number(rect.w) || 0;
  const rawD = Number(rect.d) || 0;
  const rawRot = Number(rect.rotY) || 0;
  if (rawW <= 1 || rawD <= 1) return null;
  if (rawD > rawW) {
    return {
      cx: rect.cx,
      cz: rect.cz,
      L: rawD,
      W: rawW,
      rotY: rawRot + Math.PI * 0.5,
    };
  }
  return {
    cx: rect.cx,
    cz: rect.cz,
    L: rawW,
    W: rawD,
    rotY: rawRot,
  };
}

/**
 * 对同一地块大门按距离去重（保留主门优先，距离 < minDist 则合并跳过）
 */
function dedupeGates(rawGates = [], minDist = 14) {
  if (!Array.isArray(rawGates) || rawGates.length === 0) return [];
  const sorted = [...rawGates].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  const kept = [];
  for (const g of sorted) {
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
    if (kept.some((k) => Math.hypot(k.x - g.x, k.z - g.z) < minDist)) continue;
    kept.push(g);
  }
  if (kept.length > 0 && !kept.some((g) => g.main)) {
    kept[0] = { ...kept[0], main: true };
  }
  return kept;
}

/**
 * 简易定向矩形占用区管理器（防止操场、旗台、雨棚、行道树互相重叠）
 */
function createOccupancyTracker() {
  const boxes = [];
  return {
    add(cx, cz, L, W, rotY, pad = 0) {
      const f = makeFrame(cx, cz, rotY);
      boxes.push({ f, hx: L * 0.5 + pad, hz: W * 0.5 + pad });
    },
    isBlocked(wx, wz, radius = 0) {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const [lx, lz] = b.f.toLocal(wx, wz);
        if (Math.abs(lx) <= b.hx + radius && Math.abs(lz) <= b.hz + radius) return true;
      }
      return false;
    },
    overlapsRect(cx, cz, L, W, rotY, pad = 1.0) {
      const f = makeFrame(cx, cz, rotY);
      const hx = L * 0.5;
      const hz = W * 0.5;
      const samples = [
        [0, 0],
        [-hx * 0.8, -hz * 0.8],
        [hx * 0.8, -hz * 0.8],
        [hx * 0.8, hz * 0.8],
        [-hx * 0.8, hz * 0.8],
        [0, -hz * 0.8],
        [0, hz * 0.8],
        [-hx * 0.8, 0],
        [hx * 0.8, 0],
      ];
      for (const [lx, lz] of samples) {
        const [wx, wz] = f.toW(lx, lz);
        if (this.isBlocked(wx, wz, pad)) return true;
      }
      return false;
    },
  };
}

/**
 * 密集多点网格校验定向矩形或椭圆跑道外框是否完全避让建筑/道路/水域/地标/陡坡
 * （保证任意尺寸运动场、广场、雨棚均绝不穿楼、绝不切路）
 */
function isFootprintClear(guard, cx, cz, L, W, rotY, opts = {}) {
  const checkBuildings = opts.checkBuildings !== false;
  const checkRoads = opts.checkRoads !== false;
  const maxSlope = opts.maxSlope ?? 0.22;
  const roadMargin = opts.roadMargin ?? 1.2;
  const bldgRadius = opts.bldgRadius ?? 1.8;
  const isStadium = Boolean(opts.isStadium);
  const ring = opts.ring || null;
  const step = opts.step ?? 5.5;

  const f = makeFrame(cx, cz, rotY);
  const r = W * 0.49;
  const straightHalf = Math.max(0.2, L * 0.5 - r);

  const checkWorldPt = (wx, wz) => {
    if (!isInsidePlinth(wx, wz, PLINTH_SAFE_MARGIN)) return false;
    if (ring && !pointInRing(wx, wz, ring)) return false;
    if (guard.isInWater(wx, wz)) return false;
    if (guard.isInLandmark(wx, wz)) return false;
    if (guard.sampleSlope(wx, wz) > maxSlope) return false;
    if (checkRoads && guard.roadClearance(wx, wz, 10) < roadMargin) return false;
    if (checkRoads && guard.elevatedClearance(wx, wz, 12) < 1.2) return false;
    if (checkBuildings && !guard.isBuildingFree(wx, wz, bldgRadius)) return false;
    return true;
  };

  // 1. 严密校验真实外轮廓环顶点及边中点（杜绝圆弧端头或直道外沿擦碰任意建筑墙角）
  if (isStadium) {
    const outerPts = makeStadiumRing(f, L, W, r, 12);
    for (let i = 0; i < outerPts.length; i++) {
      const a = outerPts[i];
      const b = outerPts[(i + 1) % outerPts.length];
      if (!checkWorldPt(a[0], a[1])) return false;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const subs = Math.max(1, Math.ceil(segLen / 5.0));
      for (let s = 1; s < subs; s++) {
        const t = s / subs;
        if (!checkWorldPt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
      }
    }
  } else {
    const hw = L * 0.5;
    const hd = W * 0.5;
    const corners = [
      f.toW(-hw, -hd),
      f.toW(hw, -hd),
      f.toW(hw, hd),
      f.toW(-hw, hd),
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      if (!checkWorldPt(a[0], a[1])) return false;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const subs = Math.max(1, Math.ceil(segLen / 5.0));
      for (let s = 1; s < subs; s++) {
        const t = s / subs;
        if (!checkWorldPt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
      }
    }
  }

  // 2. 密集内部网格校验（无上限截断，确保任意中庭小楼都不会漏检）
  const nx = Math.max(4, Math.ceil(L / step));
  const nz = Math.max(4, Math.ceil(W / step));
  for (let ix = 1; ix < nx; ix++) {
    const lx = (-0.5 + ix / nx) * L;
    for (let iz = 1; iz < nz; iz++) {
      const lz = (-0.5 + iz / nz) * W;
      if (isStadium) {
        const dx = Math.max(0, Math.abs(lx) - straightHalf);
        if (dx * dx + lz * lz > r * r) continue;
      }
      const [wx, wz] = f.toW(lx, lz);
      if (!checkWorldPt(wx, wz)) return false;
    }
  }
  return true;
}

/**
 * 校验定向矩形区域是否安全（采用密集多点网格检查，彻底杜绝建筑落入大矩形内部空洞）
 */
function isRectSiteValid(guard, cx, cz, L, W, rotY, opts = {}) {
  return isFootprintClear(guard, cx, cz, L * 0.94, W * 0.94, rotY, {
    checkBuildings: opts.checkBuildings !== false,
    checkRoads: opts.checkRoads !== false,
    maxSlope: opts.maxSlope ?? 0.22,
    roadMargin: opts.roadMargin ?? 1.2,
    bldgRadius: opts.bldgRadius ?? 1.8,
    isStadium: Boolean(opts.isStadium),
    ring: opts.ring || null,
    step: opts.step ?? 8.0,
  });
}

/**
 * 为实测 OSM 球场或跑道解析 100% 零压楼、零穿路的安全落位：
 * 1) 优先按原始坐标+尺寸做密集网格校验（大跑道要求更充裕的建筑退距，杜绝教学楼压边）；
 * 2) 若碰撞，则在局部坐标系下尝试平移微调与适度等比缩放（保留原场地形态）；
 * 3) 若仍碰撞，则尝试吸附落位至该地块最大无建筑 openRect 内；
 * 4) 若均无法无撞落位，则返回 null 安全跳过。
 */
function resolveBuildingFreePitchSite(guard, ring, openRects, occupancy, cx, cz, L, W, rotY, opts = {}) {
  const isTrack = Boolean(opts.isTrack);
  const minL = opts.minL ?? (isTrack ? 52 : 22);
  const minW = opts.minW ?? (isTrack ? 30 : 12);
  const maxSlope = opts.maxSlope ?? 0.24;
  // 大型田径场（如 >=135m）强制至少 5.5m 建筑退距，避免高大教学楼紧贴压住跑道边线
  const baseBldgPad = isTrack ? (L >= 135 || W >= 82 ? 5.5 : 3.0) : 2.0;
  const relaxedBldgPad = isTrack ? 2.4 : 1.8;
  const checkRoads = opts.checkRoads !== false;
  const roadMargin = isTrack ? 1.2 : 0.8;

  const checkCandidate = (candCx, candCz, candL, candW, candRot, bldgPad, checkOcc) => {
    if (candL < minL || candW < minW) return false;
    if (checkOcc && occupancy && occupancy.overlapsRect(candCx, candCz, candL * 0.92, candW * 0.92, candRot, 0.8)) {
      return false;
    }
    return isFootprintClear(guard, candCx, candCz, candL, candW, candRot, {
      checkBuildings: true,
      checkRoads,
      maxSlope,
      roadMargin,
      bldgRadius: bldgPad,
      isStadium: isTrack,
      ring: null,
      step: isTrack ? 6.5 : 4.5,
    });
  };

  // 1. 原始位置与尺寸直接无撞通过
  if (checkCandidate(cx, cz, L, W, rotY, baseBldgPad, true)) {
    return { cx, cz, L, W, rotY, adjusted: false };
  }

  // 2. 局部微调平移 + 渐进缩放搜索（优先保大尺度、少位移，且彻底避让周围楼体）
  const frame = makeFrame(cx, cz, rotY);
  const scales = isTrack ? [1.0, 0.92, 0.85, 0.78, 0.72] : [1.0, 0.92, 0.85];
  const shifts = isTrack
    ? [
        [0, 0], [0, -6], [0, 6], [-6, 0], [6, 0],
        [0, -11], [0, 11], [-8, -8], [8, -8], [-8, 8], [8, 8],
        [0, -16], [0, 16], [-12, -10], [12, -10], [-12, 10], [12, 10],
      ]
    : [
        [0, 0], [0, -3], [0, 3], [-3, 0], [3, 0],
        [0, -6], [0, 6], [-5, -4], [5, -4], [-5, 4], [5, 4],
      ];

  for (const padTry of [baseBldgPad, relaxedBldgPad]) {
    let best = null;
    for (const sc of scales) {
      const cL = L * sc;
      const cW = W * sc;
      if (cL < minL || cW < minW) continue;
      for (const [dlx, dlz] of shifts) {
        const [wx, wz] = frame.toW(dlx, dlz);
        if (ring && !pointInRing(wx, wz, ring)) continue;
        if (!checkCandidate(wx, wz, cL, cW, rotY, padTry, true)) continue;
        // 综合评分：面积优先，其次距离原始位置更近
        const dist = Math.hypot(dlx, dlz);
        const score = sc * 100 - dist * 0.65;
        if (!best || score > best.score) {
          best = { cx: wx, cz: wz, L: cL, W: cW, rotY, adjusted: true, score };
        }
      }
      if (best) return best;
    }
  }

  // 3. 备选：吸附至地块内最大无建筑 openRect 中心（特别适合 OSM 轮廓偏移过大的校园）
  if (Array.isArray(openRects) && openRects.length > 0) {
    for (const r of openRects) {
      if (r.L < minL + 4 || r.W < minW + 4) continue;
      const fitScales = isTrack ? [0.92, 0.84, 0.76] : [0.95, 0.86];
      for (const sc of fitScales) {
        const cL = Math.min(L, (r.L - 4) * sc);
        const cW = Math.min(W, (r.W - 4) * sc);
        if (cL < minL || cW < minW) continue;
        if (checkCandidate(r.cx, r.cz, cL, cW, r.rotY, relaxedBldgPad, true)) {
          return { cx: r.cx, cz: r.cz, L: cL, W: cW, rotY: r.rotY, adjusted: true };
        }
      }
    }
  }

  return null;
}

/**
 * 计算矩形多点平均与最低地形高程（确保台基绝不悬空）
 */
function sampleFootprintElevation(guard, frame, hx, hz) {
  const pts = [
    [0, 0],
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ];
  let minY = Infinity;
  let maxY = -Infinity;
  let sumY = 0;
  for (const [lx, lz] of pts) {
    const [wx, wz] = frame.toW(lx, lz);
    const y = guard.sampleGroundY(wx, wz);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumY += y;
  }
  return { minY, maxY, avgY: sumY / pts.length };
}

/* ============================================================================
 * 2. 贴地实心球场标线、椭圆跑道、3D 球门/篮架/网球网、看台、旗台通用构造器
 * ============================================================================ */

/**
 * 贴合地形的实心白线带（自动按 8m 分段采样地面高程，绝不穿地或悬空）
 */
function emitGroundLine(tileSys, guard, ax, az, bx, bz, width = 0.22, yOffset = 0.16, matKey = 'urbanCourtLine') {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.08) return;
  const nx = (-dz / len) * (width * 0.5);
  const nz = (dx / len) * (width * 0.5);
  const segs = Math.max(1, Math.ceil(len / 8));

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = ax + dx * t0;
    const z0 = az + dz * t0;
    const x1 = ax + dx * t1;
    const z1 = az + dz * t1;

    const p0x = x0 - nx, p0z = z0 - nz;
    const p1x = x0 + nx, p1z = z0 + nz;
    const p2x = x1 + nx, p2z = z1 + nz;
    const p3x = x1 - nx, p3z = z1 - nz;

    const y0 = guard.sampleGroundY(p0x, p0z) + yOffset;
    const y1 = guard.sampleGroundY(p1x, p1z) + yOffset;
    const y2 = guard.sampleGroundY(p2x, p2z) + yOffset;
    const y3 = guard.sampleGroundY(p3x, p3z) + yOffset;

    tileSys.addUpwardQuad(
      matKey,
      [p0x, y0, p0z],
      [p1x, y1, p1z],
      [p2x, y2, p2z],
      [p3x, y3, p3z]
    );
  }
}

function emitLocalLine(tileSys, guard, frame, x0, z0, x1, z1, width = 0.22, yOffset = 0.16, matKey = 'urbanCourtLine') {
  const [ax, az] = frame.toW(x0, z0);
  const [bx, bz] = frame.toW(x1, z1);
  emitGroundLine(tileSys, guard, ax, az, bx, bz, width, yOffset, matKey);
}

function emitLocalRectOutline(tileSys, guard, frame, x0, z0, x1, z1, width = 0.22, yOffset = 0.16, matKey = 'urbanCourtLine') {
  const ext = width * 0.5;
  emitLocalLine(tileSys, guard, frame, x0 - ext, z0, x1 + ext, z0, width, yOffset, matKey);
  emitLocalLine(tileSys, guard, frame, x0 - ext, z1, x1 + ext, z1, width, yOffset, matKey);
  emitLocalLine(tileSys, guard, frame, x0, z0, x0, z1, width, yOffset, matKey);
  emitLocalLine(tileSys, guard, frame, x1, z0, x1, z1, width, yOffset, matKey);
}

function emitLocalArc(tileSys, guard, frame, cx, cz, radius, startAng, endAng, segs = 12, width = 0.20, yOffset = 0.16, matKey = 'urbanCourtLine') {
  if (radius < 0.25 || segs < 2) return;
  for (let i = 0; i < segs; i++) {
    const a0 = startAng + ((endAng - startAng) * i) / segs;
    const a1 = startAng + ((endAng - startAng) * (i + 1)) / segs;
    const x0 = cx + Math.cos(a0) * radius;
    const z0 = cz + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius;
    const z1 = cz + Math.sin(a1) * radius;
    emitLocalLine(tileSys, guard, frame, x0, z0, x1, z1, width, yOffset, matKey);
  }
}

/**
 * 生成标准圆角跑道（体育场胶囊/椭圆环）世界坐标轮廓（俯视逆时针）
 */
function makeStadiumRing(frame, totalL, totalW, radius, arcSegs = 10) {
  const r = clamp(radius, 0.5, Math.min(totalL, totalW) * 0.495);
  const straightHalf = Math.max(0.2, totalL * 0.5 - r);
  const pts = [];

  // 右端半圆（从 -PI/2 -> +PI/2）
  for (let i = 0; i <= arcSegs; i++) {
    const a = -Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    pts.push(frame.toW(straightHalf + Math.cos(a) * r, Math.sin(a) * r));
  }
  // 左端半圆（从 +PI/2 -> +3*PI/2）
  for (let i = 0; i <= arcSegs; i++) {
    const a = Math.PI * 0.5 + (Math.PI * i) / arcSegs;
    pts.push(frame.toW(-straightHalf + Math.cos(a) * r, Math.sin(a) * r));
  }
  return pts;
}

/**
 * 沿跑道轮廓发射闭合白色跑道分道线
 */
function emitStadiumLaneRing(tileSys, guard, frame, totalL, totalW, radius, width = 0.18, yOffset = 0.145, arcSegs = 10) {
  const r = clamp(radius, 0.5, Math.min(totalL, totalW) * 0.495);
  const sh = Math.max(0.2, totalL * 0.5 - r);

  // 上下两条直道
  emitLocalLine(tileSys, guard, frame, -sh, -r, sh, -r, width, yOffset);
  emitLocalLine(tileSys, guard, frame, -sh, r, sh, r, width, yOffset);
  // 左右两处弯道半圆
  emitLocalArc(tileSys, guard, frame, sh, 0, r, -Math.PI * 0.5, Math.PI * 0.5, arcSegs, width, yOffset);
  emitLocalArc(tileSys, guard, frame, -sh, 0, r, Math.PI * 0.5, Math.PI * 1.5, arcSegs, width, yOffset);
}

/**
 * 实心 3D 足球门框（左右立柱 + 横梁 + 后底框 + 斜撑，全部按各自地形采样下扎）
 */
function emitSoccerGoal(tileSys, guard, frame, goalX, dirOut, goalW = 7.32, goalH = 2.44, goalD = 1.9) {
  const hw = goalW * 0.5;
  const postT = 0.16;
  const backX = goalX + dirOut * goalD;

  const [flX, flZ] = frame.toW(goalX, -hw);
  const [frX, frZ] = frame.toW(goalX, hw);
  const [blX, blZ] = frame.toW(backX, -hw);
  const [brX, brZ] = frame.toW(backX, hw);

  const yFL = guard.sampleGroundY(flX, flZ);
  const yFR = guard.sampleGroundY(frX, frZ);
  const yBL = guard.sampleGroundY(blX, blZ);
  const yBR = guard.sampleGroundY(brX, brZ);
  const topY = Math.max(yFL, yFR) + goalH;

  // 前立柱（下扎 0.4m）
  tileSys.addGroundedBox('urbanCanopySteel|thin', flX, yFL, flZ, postT, topY - yFL, postT, frame.rotY, 0.4, false);
  tileSys.addGroundedBox('urbanCanopySteel|thin', frX, yFR, frZ, postT, topY - yFR, postT, frame.rotY, 0.4, false);

  // 顶部横梁
  const [midFX, midFZ] = frame.toW(goalX, 0);
  tileSys.addBox('urbanCanopySteel|thin', midFX, topY, midFZ, postT, postT, goalW + postT, frame.rotY, false);

  // 后上横杆与后下底框（稍细）
  const backTopY = topY - 0.35;
  const [midBX, midBZ] = frame.toW(backX, 0);
  tileSys.addBox('urbanCanopySteel|thin', midBX, backTopY, midBZ, 0.10, 0.10, goalW, frame.rotY, false);
  tileSys.addBox('urbanCanopySteel|thin', midBX, Math.max(yBL, yBR) + 0.14, midBZ, 0.10, 0.12, goalW, frame.rotY, false);

  // 后立柱与侧向顶撑
  tileSys.addGroundedBox('urbanCanopySteel|thin', blX, yBL, blZ, 0.10, Math.max(0.4, backTopY - yBL), 0.10, frame.rotY, 0.35, false);
  tileSys.addGroundedBox('urbanCanopySteel|thin', brX, yBR, brZ, 0.10, Math.max(0.4, backTopY - yBR), 0.10, frame.rotY, 0.35, false);

  const midX = (goalX + backX) * 0.5;
  const [slX, slZ] = frame.toW(midX, -hw);
  const [srX, srZ] = frame.toW(midX, hw);
  tileSys.addBox('urbanCanopySteel|thin', slX, topY - 0.18, slZ, goalD, 0.10, 0.10, frame.rotY, false);
  tileSys.addBox('urbanCanopySteel|thin', srX, topY - 0.18, srZ, goalD, 0.10, 0.10, frame.rotY, false);
}

/**
 * 实心 3D 校园田径场观礼台 / 阶梯看台（自动挑清晰一侧建造，绝不穿路穿楼）
 */
function emitTrackBleachers(tileSys, guard, frame, trackL, trackW, occupancy) {
  const bleacherL = clamp(trackL * 0.42, 22, 48);
  const bleacherD = 4.8;
  const sideOffset = trackW * 0.5 + 3.2;

  // 评估 +Z / -Z 两侧哪一侧更空旷平坦
  let chosenSide = 0;
  for (const side of [1, -1]) {
    let ok = true;
    for (const frac of [-0.42, 0, 0.42]) {
      const [wx, wz] = frame.toW(frac * bleacherL, side * (sideOffset + bleacherD * 0.5));
      if (!guard.isClearForProp(wx, wz, 2.8, 1.8, 0.20) || occupancy.isBlocked(wx, wz, 1.5)) {
        ok = false;
        break;
      }
    }
    if (ok) {
      chosenSide = side;
      break;
    }
  }
  if (chosenSide === 0) return false;

  const tiers = 4;
  const stepD = bleacherD / tiers;
  const stepH = 0.52;
  const segCount = Math.max(2, Math.ceil(bleacherL / 12));
  const segL = bleacherL / segCount;

  for (let s = 0; s < segCount; s++) {
    const lx = -bleacherL * 0.5 + (s + 0.5) * segL;
    for (let t = 0; t < tiers; t++) {
      // 由前向后逐级抬高
      const lz = chosenSide * (sideOffset + (t + 0.5) * stepD);
      const [wx, wz] = frame.toW(lx, lz);
      const gy = guard.sampleGroundY(wx, wz);
      const h = (t + 1) * stepH;
      tileSys.addGroundedBox('urbanWallBase', wx, gy, wz, segL + 0.04, h, stepD + 0.04, frame.rotY, 0.55, false);
      tileSys.addBox('urbanWallCap', wx, gy + h + 0.05, wz, segL + 0.06, 0.10, stepD + 0.06, frame.rotY, false);
    }
    // 后缘矮护栏墙
    const backLz = chosenSide * (sideOffset + bleacherD + 0.16);
    const [bx, bz] = frame.toW(lx, backLz);
    const bgy = guard.sampleGroundY(bx, bz);
    tileSys.addGroundedBox('urbanWallBase', bx, bgy, bz, segL + 0.04, tiers * stepH + 0.95, 0.32, frame.rotY, 0.55, true);
  }

  // 大型田径场增设中央主席台挑檐雨棚
  if (trackL >= 88) {
    const canopyL = clamp(bleacherL * 0.42, 12, 20);
    const canopyD = bleacherD + 1.4;
    const canopyCenterZ = chosenSide * (sideOffset + bleacherD * 0.52);
    const [ccx, ccz] = frame.toW(0, canopyCenterZ);
    const baseY = guard.sampleGroundY(ccx, ccz);
    const roofY = baseY + tiers * stepH + 3.4;

    // 4 根后排钢柱支撑悬挑顶棚
    const colBackZ = chosenSide * (sideOffset + bleacherD - 0.15);
    const colXs = [-canopyL * 0.44, -canopyL * 0.15, canopyL * 0.15, canopyL * 0.44];
    for (const cxLocal of colXs) {
      const [px, pz] = frame.toW(cxLocal, colBackZ);
      const py = guard.sampleGroundY(px, pz);
      tileSys.addGroundedBox('urbanCanopySteel|solid', px, py, pz, 0.34, roofY - py, 0.34, frame.rotY, 0.5, false);
    }
    tileSys.addBox('urbanCanopyWhite', ccx, roofY + 0.18, ccz, canopyL, 0.36, canopyD, frame.rotY, true);
    tileSys.addBox('urbanGateAccent', ccx, roofY + 0.40, ccz, canopyL + 0.2, 0.14, canopyD + 0.2, frame.rotY, false);
  }

  const [ocx, ocz] = frame.toW(0, chosenSide * (sideOffset + bleacherD * 0.5));
  occupancy.add(ocx, ocz, bleacherL + 2, bleacherD + 2, frame.rotY, 1.0);
  return true;
}

/**
 * 建造校园标志性红跑道 + 绿茵足球场（含白线、3D球门、可选阶梯看台）
 */
function buildTrackAndSoccerField(tileSys, guard, mapCtx, cx, cz, rawL, rawW, rotY, occupancy, opts = {}) {
  const frame = makeFrame(cx, cz, rotY);
  const L = Math.max(46, rawL);
  const W = Math.max(28, rawW);

  let trackL = L;
  let trackW = W;
  let trackBand;

  if (L >= 130 && W >= 72) {
    // OSM 已包含外圈田径场（如 柳州铁一中 175×95）
    trackBand = clamp(W * 0.115, 6.2, 10.5);
  } else if (L >= 82 && W >= 48 && opts.allowExpand !== false) {
    // 尝试将外圈红跑道适度外扩 7.2m，采用密集椭圆网格严审绝不碰楼或切路
    const tryBand = 7.2;
    const expandOk = isFootprintClear(guard, cx, cz, L + tryBand * 2.2, W + tryBand * 2.0, rotY, {
      checkBuildings: true,
      checkRoads: true,
      maxSlope: 0.24,
      roadMargin: 1.4,
      bldgRadius: 3.2,
      isStadium: true,
      step: 6.5,
    });
    if (expandOk) {
      trackL = L + tryBand * 2.2;
      trackW = W + tryBand * 2.0;
      trackBand = tryBand;
    } else {
      trackBand = clamp(W * 0.11, 4.8, 7.2);
    }
  } else {
    // 紧凑型中小学田径操场
    trackBand = clamp(W * 0.125, 3.6, 6.5);
  }

  const outerRadius = trackW * 0.49;
  const innerRadius = Math.max(6.0, outerRadius - trackBand);
  const innerL = Math.max(24, trackL - trackBand * 2.05);
  const innerW = Math.max(16, trackW - trackBand * 2.0);

  // 1. 红陶土椭圆田径跑道基底（带防浮石材裙边）
  const trackRing = makeStadiumRing(frame, trackL, trackW, outerRadius, 10);
  buildTerrainPatch(tileSys, trackRing, 0.08, 0.50, 'urbanTrackRed', mapCtx, { skirtMat: 'urbanWallBase' });

  // 2. 跑道内圈 D 区端头也保持红陶土色，中央绿茵草坪为椭圆内芯或矩形足球场
  const innerOvalRing = makeStadiumRing(frame, innerL, innerW, innerRadius, 10);
  buildTerrainPatch(tileSys, innerOvalRing, 0.12, 0.06, 'urbanTurfGreen', mapCtx);

  // 3. 白色跑道分道线（内缘 + 中分道 + 外缘）
  const laneOffsets = [0.25, trackBand * 0.35, trackBand * 0.68, trackBand - 0.25];
  for (let i = 0; i < laneOffsets.length; i++) {
    const off = laneOffsets[i];
    const r = innerRadius + off;
    const wLine = i === 0 || i === laneOffsets.length - 1 ? 0.24 : 0.15;
    emitStadiumLaneRing(tileSys, guard, frame, innerL + off * 2, innerW + off * 2, r, wLine, 0.15, 10);
  }
  // 终点冲刺横线
  emitLocalLine(tileSys, guard, frame, 0, innerRadius + 0.1, 0, outerRadius - 0.1, 0.32, 0.155);

  // 4. 足球场标准白色场地标线（严格内切于内芯直道段）
  const straightHalf = Math.max(10, innerL * 0.5 - innerRadius * 0.72);
  const pitchL = clamp(straightHalf * 2.0, innerL * 0.52, innerL - 4.0);
  const pitchW = clamp(innerW - 3.6, 14, innerW * 0.90);
  const hpL = pitchL * 0.5;
  const hpW = pitchW * 0.5;

  // 外框边线、底线与中线
  emitLocalRectOutline(tileSys, guard, frame, -hpL, -hpW, hpL, hpW, 0.24, 0.165);
  emitLocalLine(tileSys, guard, frame, 0, -hpW, 0, hpW, 0.22, 0.165);

  // 中圈与开球点
  const centerR = clamp(pitchW * 0.15, 3.2, 9.15);
  emitLocalArc(tileSys, guard, frame, 0, 0, centerR, 0, Math.PI * 2, 16, 0.22, 0.165);

  // 左右禁区（大禁区 + 小球门区）
  const penDepth = clamp(pitchL * 0.16, 6.5, 16.5);
  const penHalfW = clamp(pitchW * 0.30, 6.0, 20.1);
  const goalBoxD = clamp(penDepth * 0.34, 2.5, 5.5);
  const goalBoxHalfW = clamp(penHalfW * 0.45, 3.0, 9.16);

  for (const side of [-1, 1]) {
    const gx = side * hpL;
    const px = side * (hpL - penDepth);
    const bx = side * (hpL - goalBoxD);
    // 大禁区
    emitLocalLine(tileSys, guard, frame, gx, -penHalfW, px, -penHalfW, 0.20, 0.165);
    emitLocalLine(tileSys, guard, frame, gx, penHalfW, px, penHalfW, 0.20, 0.165);
    emitLocalLine(tileSys, guard, frame, px, -penHalfW, px, penHalfW, 0.20, 0.165);
    // 小禁区
    emitLocalLine(tileSys, guard, frame, gx, -goalBoxHalfW, bx, -goalBoxHalfW, 0.18, 0.165);
    emitLocalLine(tileSys, guard, frame, gx, goalBoxHalfW, bx, goalBoxHalfW, 0.18, 0.165);
    emitLocalLine(tileSys, guard, frame, bx, -goalBoxHalfW, bx, goalBoxHalfW, 0.18, 0.165);

    // 5. 3D 实心足球门框
    const goalW = clamp(pitchW * 0.14, 4.4, 7.32);
    const goalH = goalW >= 6.0 ? 2.44 : 2.0;
    emitSoccerGoal(tileSys, guard, frame, gx, side, goalW, goalH, 1.85);
  }

  occupancy.add(cx, cz, trackL, trackW, rotY, 2.5);

  // 6. 可选观礼台看台（安全避让路/楼/水）
  if (opts.withBleachers !== false && trackL >= 68) {
    emitTrackBleachers(tileSys, guard, frame, trackL, trackW, occupancy);
  }
}

/**
 * 建造 3D 篮球架（立柱 + 悬臂 + 白底篮板 + 红色篮筐）
 */
function emitBasketballHoop(tileSys, guard, frame, postX, dirIn) {
  const [px, pz] = frame.toW(postX, 0);
  const gy = guard.sampleGroundY(px, pz);

  // 落地钢底座 + 主立柱
  tileSys.addGroundedBox('urbanCanopySteel|solid', px, gy, pz, 0.42, 0.45, 0.56, frame.rotY, 0.4, false);
  tileSys.addGroundedBox('urbanCanopySteel|thin', px, gy, pz, 0.18, 3.25, 0.18, frame.rotY, 0.4, false);

  // 悬挑横臂
  const armLen = 1.25;
  const [ax, az] = frame.toW(postX + dirIn * (armLen * 0.5), 0);
  tileSys.addBox('urbanCanopySteel|thin', ax, gy + 3.15, az, armLen, 0.15, 0.15, frame.rotY, false);

  // 白色实心篮板
  const boardX = postX + dirIn * armLen;
  const [bx, bz] = frame.toW(boardX, 0);
  tileSys.addBox('urbanHospitalWhite', bx, gy + 3.28, bz, 0.12, 1.05, 1.80, frame.rotY, true);

  // 篮筐（红橙色实心小方环）
  const rimX = boardX + dirIn * 0.34;
  const [rx, rz] = frame.toW(rimX, 0);
  tileSys.addBox('urbanBarrierRed', rx, gy + 2.98, rz, 0.46, 0.08, 0.46, frame.rotY, false);
}

/**
 * 建造标准红边蓝心篮球场（含三分弧、罚球区、中圈与双侧 3D 篮球架）
 */
function buildBasketballCourt(tileSys, guard, mapCtx, cx, cz, rawL, rawW, rotY, occupancy) {
  const frame = makeFrame(cx, cz, rotY);
  const outerL = clamp(rawL, 20, 42);
  const outerW = clamp(rawW, 12, 24);
  const border = outerL >= 26 && outerW >= 15 ? 1.4 : 0.8;
  const courtL = outerL - border * 2;
  const courtW = outerW - border * 2;

  // 1. 陶土红外围缓冲区 + 深蓝球场核心区
  buildOrientedGroundRect(tileSys, cx, cz, outerL, outerW, rotY, 0.08, 0.42, 'urbanTrackRed', mapCtx, {
    skirtMat: 'urbanWallBase',
  });
  buildOrientedGroundRect(tileSys, cx, cz, courtL, courtW, rotY, 0.12, 0.05, 'urbanCourtBlue', mapCtx);

  // 2. 白色标准篮球场标线
  const hL = courtL * 0.5;
  const hW = courtW * 0.5;
  emitLocalRectOutline(tileSys, guard, frame, -hL, -hW, hL, hW, 0.16, 0.155);
  emitLocalLine(tileSys, guard, frame, 0, -hW, 0, hW, 0.16, 0.155);
  emitLocalArc(tileSys, guard, frame, 0, 0, Math.min(1.8, hW * 0.28), 0, Math.PI * 2, 12, 0.15, 0.155);

  // 两端限制区（油漆区）+ 三分弧
  const keyD = Math.min(5.2, courtL * 0.21);
  const keyHalfW = Math.min(2.3, courtW * 0.18);
  const threeR = Math.min(5.8, hW - 0.85, courtL * 0.26);

  for (const side of [-1, 1]) {
    const endX = side * hL;
    const keyX = side * (hL - keyD);
    emitLocalLine(tileSys, guard, frame, endX, -keyHalfW, keyX, -keyHalfW, 0.14, 0.155);
    emitLocalLine(tileSys, guard, frame, endX, keyHalfW, keyX, keyHalfW, 0.14, 0.155);
    emitLocalLine(tileSys, guard, frame, keyX, -keyHalfW, keyX, keyHalfW, 0.14, 0.155);

    const arcCx = side * (hL - 1.25);
    if (side === 1) {
      emitLocalArc(tileSys, guard, frame, arcCx, 0, threeR, Math.PI * 0.58, Math.PI * 1.42, 10, 0.15, 0.155);
    } else {
      emitLocalArc(tileSys, guard, frame, arcCx, 0, threeR, -Math.PI * 0.42, Math.PI * 0.42, 10, 0.15, 0.155);
    }

    // 3. 3D 篮球架
    const postX = side * (hL + Math.min(0.65, border * 0.55));
    emitBasketballHoop(tileSys, guard, frame, postX, -side);
  }

  occupancy.add(cx, cz, outerL, outerW, rotY, 1.2);
}

/**
 * 建造标准红边蓝心网球场（含发球线与中央 3D 网柱 + 实心球网）
 */
function buildTennisCourt(tileSys, guard, mapCtx, cx, cz, rawL, rawW, rotY, occupancy) {
  const frame = makeFrame(cx, cz, rotY);
  const outerL = clamp(rawL, 20, 42);
  const outerW = clamp(rawW, 10, 24);
  const courtL = Math.min(23.77, outerL - 2.2);
  const courtW = Math.min(10.97, outerW - 1.8);

  buildOrientedGroundRect(tileSys, cx, cz, outerL, outerW, rotY, 0.08, 0.42, 'urbanTrackRed', mapCtx, {
    skirtMat: 'urbanWallBase',
  });
  buildOrientedGroundRect(tileSys, cx, cz, courtL, courtW, rotY, 0.12, 0.05, 'urbanCourtBlue', mapCtx);

  const hL = courtL * 0.5;
  const hW = courtW * 0.5;
  const singlesHW = hW * 0.75;
  const srvX = hL * 0.54;

  // 双打外框 + 单打边线 + 发球线 + 中发球线
  emitLocalRectOutline(tileSys, guard, frame, -hL, -hW, hL, hW, 0.14, 0.155);
  emitLocalLine(tileSys, guard, frame, -hL, -singlesHW, hL, -singlesHW, 0.12, 0.155);
  emitLocalLine(tileSys, guard, frame, -hL, singlesHW, hL, singlesHW, 0.12, 0.155);
  emitLocalLine(tileSys, guard, frame, -srvX, -singlesHW, -srvX, singlesHW, 0.12, 0.155);
  emitLocalLine(tileSys, guard, frame, srvX, -singlesHW, srvX, singlesHW, 0.12, 0.155);
  emitLocalLine(tileSys, guard, frame, -srvX, 0, srvX, 0, 0.12, 0.155);

  // 3D 网球网柱 + 网体 + 顶部白边带
  const netHW = hW + 0.45;
  const [p0x, p0z] = frame.toW(0, -netHW);
  const [p1x, p1z] = frame.toW(0, netHW);
  const y0 = guard.sampleGroundY(p0x, p0z);
  const y1 = guard.sampleGroundY(p1x, p1z);
  const yMid = guard.sampleGroundY(cx, cz);

  tileSys.addGroundedBox('urbanCanopySteel|thin', p0x, y0, p0z, 0.16, 1.12, 0.16, frame.rotY, 0.35, false);
  tileSys.addGroundedBox('urbanCanopySteel|thin', p1x, y1, p1z, 0.16, 1.12, 0.16, frame.rotY, 0.35, false);
  tileSys.addBox('urbanFenceIron', cx, yMid + 0.54, cz, 0.06, 0.84, netHW * 2, frame.rotY, false);
  tileSys.addBox('urbanHospitalWhite|thin', cx, yMid + 0.99, cz, 0.09, 0.10, netHW * 2, frame.rotY, false);

  occupancy.add(cx, cz, outerL, outerW, rotY, 1.2);
}

/**
 * 建造校园/政府礼仪旗台（多级石阶基座 + 锥形钢旗杆 + 顶球 + 舒展红旗）
 */
function buildFlagpoleDais(tileSys, guard, cx, cz, rotY, opts = {}) {
  const formal = Boolean(opts.formal); // true = 政府大院三层仪仗旗台；false = 校园两层旗台
  const baseW = formal ? 6.0 : 3.8;
  const frame = makeFrame(cx, cz, rotY);
  const { minY, avgY } = sampleFootprintElevation(guard, frame, baseW * 0.5, baseW * 0.5);
  const plunge = (avgY - minY) + 0.55;

  let topY = avgY;
  if (formal) {
    // 三级花岗岩礼仪台阶
    tileSys.addGroundedBox('urbanWallBase', cx, avgY, cz, 6.0, 0.30, 6.0, rotY, plunge, true);
    tileSys.addBox('urbanPlazaLight', cx, avgY + 0.45, cz, 4.5, 0.30, 4.5, rotY, true);
    tileSys.addBox('urbanWallCap', cx, avgY + 0.78, cz, 3.0, 0.36, 3.0, rotY, true);
    // 四角石柱墩
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [bx, bz] = frame.toW(sx * 2.55, sz * 2.55);
        tileSys.addBox('urbanWallCap', bx, avgY + 0.62, bz, 0.34, 0.68, 0.34, rotY, false);
      }
    }
    // 中央圆柱石墩座
    tileSys.addCylinder('urbanGateArch', cx, avgY + 0.94, cz, 0.65, 0.80, 0.72, 10, rotY);
    topY = avgY + 1.66;
  } else {
    // 校园双层礼仪旗台
    tileSys.addGroundedBox('urbanWallBase', cx, avgY, cz, 3.8, 0.32, 3.8, rotY, plunge, true);
    tileSys.addBox('urbanWallCap', cx, avgY + 0.50, cz, 2.5, 0.36, 2.5, rotY, true);
    tileSys.addCylinder('urbanGateArch', cx, avgY + 0.68, cz, 0.42, 0.55, 0.52, 8, rotY);
    topY = avgY + 1.20;
  }

  // 锥形不锈钢旗杆 + 冠顶饰球
  const poleH = formal ? 14.8 : 11.8;
  tileSys.addCylinder('urbanCanopySteel|solid', cx, topY - 0.1, cz, 0.055, formal ? 0.135 : 0.11, poleH, 8, rotY);
  tileSys.addCylinder('urbanGateAccent', cx, topY + poleH - 0.12, cz, 0.11, 0.15, 0.24, 8, rotY);

  // 实心微扬仪仗红旗（两段折面呈现自然飘动感）
  const flagW = formal ? 2.8 : 2.2;
  const flagH = formal ? 1.85 : 1.45;
  const flagY = topY + poleH - flagH * 0.5 - 0.32;
  const [f1x, f1z] = frame.toW(flagW * 0.27, 0.05);
  const [f2x, f2z] = frame.toW(flagW * 0.76, -0.08);
  tileSys.addBox('urbanBarrierRed', f1x, flagY, f1z, flagW * 0.52, flagH, 0.06, rotY + 0.08, false);
  tileSys.addBox('urbanBarrierRed', f2x, flagY - 0.04, f2z, flagW * 0.50, flagH * 0.96, 0.06, rotY - 0.14, false);
}

/**
 * 沿地块内缘或空地边缘布置绿化乔木（严格碰撞保护 + 避开球场/广场占用区）
 */
function scatterPerimeterTrees(tileSys, guard, ring, occupancy, speciesList, rng, maxTrees = 18, insetDist = 5.5) {
  if (!ring || ring.length < 3 || maxTrees <= 0) return 0;
  let placed = 0;
  const planted = [];

  for (let i = 0; i < ring.length && placed < maxTrees; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edgeLen < 16) continue;

    // 计算朝向地块内部的方向
    let inX = -(b[1] - a[1]) / edgeLen;
    let inZ = (b[0] - a[0]) / edgeLen;
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    if (!pointInRing(midX + inX * 3.0, midZ + inZ * 3.0, ring)) {
      inX = -inX;
      inZ = -inZ;
    }

    const spacing = 14;
    const count = Math.floor(edgeLen / spacing);
    for (let k = 1; k < count && placed < maxTrees; k++) {
      const t = k / count;
      const wx = a[0] + (b[0] - a[0]) * t + inX * (insetDist + (rng() - 0.5) * 1.6);
      const wz = a[1] + (b[1] - a[1]) * t + inZ * (insetDist + (rng() - 0.5) * 1.6);
      if (!pointInRing(wx, wz, ring)) continue;
      if (occupancy.isBlocked(wx, wz, 2.8)) continue;
      if (!guard.isClearForProp(wx, wz, 2.5, 2.4, 0.22)) continue;
      if (planted.some((p) => Math.hypot(p[0] - wx, p[1] - wz) < 7.5)) continue;

      const gy = guard.sampleGroundY(wx, wz);
      const sp = speciesList[Math.floor(rng() * speciesList.length)];
      const sc = 0.85 + rng() * 0.35;
      addUrbanTree(tileSys, wx, gy, wz, sp, sc, rng() * Math.PI * 2);
      planted.push([wx, wz]);
      placed++;
    }
  }
  return placed;
}

/* ============================================================================
 * 3. Category 2 — 学校 (Schools: 80 校区, 157 校门, 121 实测运动场)
 * ============================================================================ */

function buildSchoolDistrict(tileSys, guard, mapCtx, d, counters, builtRecords) {
  // 所有已完成实景校园建模（含 6 所 1:1 旗舰名校与 23 所实测公办学校）统一由 PublicSchoolsLayer 完整接管围墙、校门、操场与建筑，
  // 此处直接跳过通用围墙/大门/运动场，彻底杜绝双围墙/双校门/双操场重叠！
  if (builtRecords && d.id != null) builtRecords.districtIds.add(d.id);
  const schoolZone = getLandmarkExclusionZone(d.cx, d.cz, d.ring);
  if (
    (schoolZone && schoolZone.isCraftedSchool) ||
    (d.name && isCraftedPublicSchool(d.name)) ||
    (d.id && isCraftedPublicSchool(d.id))
  ) {
    return;
  }

  const rng = makeRng(`school_${d.id || d.name}_${Math.round(d.cx)}`);
  const occupancy = createOccupancyTracker();
  const isPublicSchool = Boolean(d.name && CRAFTED_PUBLIC_SCHOOL_NAMES.has(d.name));
  const catalogSchool = isPublicSchool ? getPublicSchoolByName(d.name) : null;
  const rawGates = dedupeGates(d.gates, 14);
  const gates = catalogSchool?.mainGate
    ? [
        {
          x: catalogSchool.mainGate.x,
          z: catalogSchool.mainGate.z,
          nx: catalogSchool.mainGate.nx,
          nz: catalogSchool.mainGate.nz,
          main: true,
        },
        ...rawGates.filter((g) => Math.hypot(g.x - catalogSchool.mainGate.x, g.z - catalogSchool.mainGate.z) > 16),
      ]
    : rawGates;

  // 3.1 校园通透铁艺围墙（略高挺拔）；28 所公办中小学及高校使用专属校门模块，此处对齐围墙豁口并跳过通用门楼与重复升旗台
  const mainGateOpeningWidth = catalogSchool?.mainGate
    ? Math.max(16.5, (catalogSchool.mainGate.width || 14.5) + 2.5)
    : 14.5;
  const wallRes = buildPerimeterWallWithGates(tileSys, guard, d.ring, gates, {
    style: 'fence',
    wallHeight: 2.55,
    baseHeight: 0.96,
    wallThick: 0.34,
    pillarSpacing: 14,
    pillarSize: 0.62,
    mainGateWidth: mainGateOpeningWidth,
    sideGateWidth: 10.0,
    skirtDepth: 0.55,
    picketSpacing: 2.2,
  });
  counters.wallSegments += wallRes.segmentsBuilt;
  if (builtRecords && wallRes.wallSegments) {
    for (const seg of wallRes.wallSegments) {
      builtRecords.walls.push({ ...seg, districtId: d.id, cat: 'school' });
    }
  }

  let mainGate = null;
  if (isPublicSchool) {
    // 为专属校门、升旗台广场与教学楼入口预留防树防球场占用区，杜绝双门楼与树木穿模
    if (catalogSchool?.mainGate) {
      const mg = catalogSchool.mainGate;
      occupancy.add(mg.x, mg.z, Math.max(18, (mg.width || 14) + 3), 10, Math.atan2(-(mg.nx || 0), -(mg.nz || 1)), 1.5);
    }
    if (catalogSchool?.plazaAnchor) {
      const pa = catalogSchool.plazaAnchor;
      occupancy.add(pa.x, pa.z, 11, 11, Math.atan2(-(pa.nx || 0), -(pa.nz || 1)), 1.2);
    }
    if (catalogSchool?.teachingBuildingAnchor) {
      const tb = catalogSchool.teachingBuildingAnchor;
      const dx = Number.isFinite(tb.doorX) ? tb.doorX : tb.x;
      const dz = Number.isFinite(tb.doorZ) ? tb.doorZ : tb.z;
      occupancy.add(dx, dz, 9, 9, Math.atan2(-(tb.nx || 0), -(tb.nz || 1)), 1.0);
    }
  } else {
    for (const g of gates) {
      if (buildCompoundGate(tileSys, guard, g, 'school')) {
        counters.gatesBuilt++;
        if (builtRecords) {
          builtRecords.gates.push({
            districtId: d.id,
            districtName: d.name || '学校',
            cat: 'school',
            main: Boolean(g.main),
            name: g.name || (g.main ? '主门' : '侧门'),
            x: Number.isFinite(g._placedX) ? g._placedX : g.x,
            z: Number.isFinite(g._placedZ) ? g._placedZ : g.z,
            rawX: g.x,
            rawZ: g.z,
            nx: g.nx || 0,
            nz: g.nz || 1,
          });
        }
        occupancy.add(g.x, g.z, g.main ? 16 : 11, 7, Math.atan2(-(g.nx || 0), -(g.nz || 1)), 1.5);
        if (g.main && !mainGate) mainGate = g;
      }
    }
  }

  // 提前归一化并按面积排序 openRects，供碰撞重定位与合成操场共用
  const openRects = (Array.isArray(d.openRects) ? d.openRects : [])
    .map(normalizeRect)
    .filter(Boolean)
    .sort((a, b) => b.L * b.W - a.L * a.W);

  // 3.2 优先渲染实测 OSM 校园运动场（全外框密集网格建筑零碰撞校验，若压楼则微调/缩放到无撞区或吸附至 openRect）
  const pitches = Array.isArray(d.pitches) ? d.pitches : [];
  let builtPitchesForSchool = 0;

  for (const p of pitches) {
    const norm = normalizeRect(p);
    if (!norm) continue;
    if (
      !isInsidePlinth(norm.cx, norm.cz, PLINTH_SAFE_MARGIN) ||
      guard.isInWater(norm.cx, norm.cz) ||
      guard.isInLandmark(norm.cx, norm.cz)
    ) {
      continue;
    }

    const sport = String(p.sport || '').toLowerCase();
    const isTrack = sport === 'soccer' || sport === 'athletics' || norm.L >= 55;
    const resolved = resolveBuildingFreePitchSite(
      guard,
      d.ring,
      openRects,
      occupancy,
      norm.cx,
      norm.cz,
      norm.L,
      norm.W,
      norm.rotY,
      {
        isTrack,
        minL: isTrack ? 52 : 21,
        minW: isTrack ? 30 : 11,
        maxSlope: 0.26,
        checkRoads: true,
      }
    );
    if (!resolved) continue;

    if (isTrack) {
      buildTrackAndSoccerField(
        tileSys,
        guard,
        mapCtx,
        resolved.cx,
        resolved.cz,
        resolved.L,
        resolved.W,
        resolved.rotY,
        occupancy,
        {
          allowExpand: !resolved.adjusted,
          withBleachers: true,
        }
      );
      counters.tracksBuilt++;
    } else if (sport === 'tennis') {
      buildTennisCourt(tileSys, guard, mapCtx, resolved.cx, resolved.cz, resolved.L, resolved.W, resolved.rotY, occupancy);
      counters.tennisBuilt++;
    } else {
      buildBasketballCourt(tileSys, guard, mapCtx, resolved.cx, resolved.cz, resolved.L, resolved.W, resolved.rotY, occupancy);
      counters.basketballBuilt++;
    }
    builtPitchesForSchool++;
  }

  // 3.3 对无实测 OSM 球场的学校，利用最大平坦 openRect 合成校园操场或篮球场
  if (builtPitchesForSchool === 0) {
    for (const r of openRects) {
      if (r.L < 30 || r.W < 18) continue;
      if (occupancy.overlapsRect(r.cx, r.cz, r.L * 0.85, r.W * 0.85, r.rotY, 1.5)) continue;

      if (r.L >= 65 && r.W >= 38) {
        const trackL = clamp(r.L - 4, 60, 112);
        const trackW = clamp(r.W - 4, 34, 66);
        if (
          !isFootprintClear(guard, r.cx, r.cz, trackL, trackW, r.rotY, {
            checkBuildings: true,
            checkRoads: true,
            maxSlope: 0.18,
            roadMargin: 1.5,
            bldgRadius: 2.5,
            isStadium: true,
            step: 6.5,
          })
        ) {
          continue;
        }
        buildTrackAndSoccerField(tileSys, guard, mapCtx, r.cx, r.cz, trackL, trackW, r.rotY, occupancy, {
          allowExpand: false,
          withBleachers: trackL >= 76,
        });
        counters.synthTracksBuilt++;
        builtPitchesForSchool++;
        break;
      } else if (r.L >= 30 && r.W >= 18) {
        // 合成 1~2 片标准篮球场（28m × 15m）
        const frame = makeFrame(r.cx, r.cz, r.rotY);
        const canPairAlongW = r.W >= 35 && r.L >= 30;
        const canPairAlongL = !canPairAlongW && r.L >= 62 && r.W >= 18;

        if (canPairAlongW) {
          const offset = 9.2;
          let placedAny = false;
          for (const side of [-1, 1]) {
            const [cx2, cz2] = frame.toW(0, side * offset);
            if (
              isFootprintClear(guard, cx2, cz2, 28, 15.2, r.rotY, {
                maxSlope: 0.18,
                roadMargin: 1.5,
                bldgRadius: 2.0,
                step: 5.0,
              })
            ) {
              buildBasketballCourt(tileSys, guard, mapCtx, cx2, cz2, 28, 15.2, r.rotY, occupancy);
              counters.synthCourtsBuilt++;
              placedAny = true;
            }
          }
          if (placedAny) {
            builtPitchesForSchool++;
            break;
          }
        } else if (canPairAlongL) {
          const offset = 15.6;
          let placedAny = false;
          for (const side of [-1, 1]) {
            const [cx2, cz2] = frame.toW(side * offset, 0);
            if (
              isFootprintClear(guard, cx2, cz2, 28, 15.2, r.rotY, {
                maxSlope: 0.18,
                roadMargin: 1.5,
                bldgRadius: 2.0,
                step: 5.0,
              })
            ) {
              buildBasketballCourt(tileSys, guard, mapCtx, cx2, cz2, 28, 15.2, r.rotY, occupancy);
              counters.synthCourtsBuilt++;
              placedAny = true;
            }
          }
          if (placedAny) {
            builtPitchesForSchool++;
            break;
          }
        } else {
          const cL = clamp(r.L - 2.5, 25, 28.5);
          const cW = clamp(r.W - 2.5, 14, 15.5);
          if (
            isFootprintClear(guard, r.cx, r.cz, cL, cW, r.rotY, {
              maxSlope: 0.18,
              roadMargin: 1.5,
              bldgRadius: 2.0,
              step: 5.0,
            })
          ) {
            buildBasketballCourt(tileSys, guard, mapCtx, r.cx, r.cz, cL, cW, r.rotY, occupancy);
            counters.synthCourtsBuilt++;
            builtPitchesForSchool++;
            break;
          }
        }
      }
    }
  }

  // 3.4 校园主门前广场铺装 + 校园升旗台（28 所公办名校由 SchoolGateAndExteriorBuilder 统一精建，此处跳过以防重复）
  let flagPlaced = isPublicSchool;
  if (!isPublicSchool && mainGate) {
    const nLen = Math.hypot(mainGate.nx || 0, mainGate.nz || 1) || 1;
    const nx = (mainGate.nx || 0) / nLen;
    const nz = (mainGate.nz || 1) / nLen;
    const tx = -nz;
    const tz = nx;
    const gateRotY = Math.atan2(-tz, tx);

    // 校门内侧门厅广场铺装
    const foreX = mainGate.x - nx * 8.5;
    const foreZ = mainGate.z - nz * 8.5;
    if (
      pointInRing(foreX, foreZ, d.ring) &&
      !occupancy.overlapsRect(foreX, foreZ, 14, 10, gateRotY, 0.5) &&
      isRectSiteValid(guard, foreX, foreZ, 14, 10, gateRotY, { maxSlope: 0.18, roadMargin: 1.2, bldgRadius: 1.2 })
    ) {
      buildOrientedGroundRect(tileSys, foreX, foreZ, 14, 10, gateRotY, 0.07, 0.40, 'urbanPlazaLight', mapCtx, {
        skirtMat: 'urbanWallBase',
      });
      occupancy.add(foreX, foreZ, 14, 10, gateRotY, 0.6);
    }

    // 在主门中轴向内 11~18m 处寻找升旗台位置
    for (const dist of [11.5, 15.5, 8.5, 20.0]) {
      const fx = mainGate.x - nx * dist;
      const fz = mainGate.z - nz * dist;
      if (
        pointInRing(fx, fz, d.ring) &&
        !occupancy.isBlocked(fx, fz, 2.6) &&
        guard.isClearForProp(fx, fz, 2.6, 2.5, 0.18)
      ) {
        buildFlagpoleDais(tileSys, guard, fx, fz, gateRotY, { formal: false });
        occupancy.add(fx, fz, 5.0, 5.0, gateRotY, 1.0);
        counters.flagpolesBuilt++;
        flagPlaced = true;
        break;
      }
    }
  }

  // 若主门附近空间紧张，则在未占用的平坦 openRect 中心设立校园升旗台
  if (!flagPlaced) {
    for (const r of openRects) {
      if (
        !occupancy.isBlocked(r.cx, r.cz, 2.8) &&
        guard.isClearForProp(r.cx, r.cz, 2.6, 2.5, 0.18)
      ) {
        buildFlagpoleDais(tileSys, guard, r.cx, r.cz, r.rotY, { formal: false });
        occupancy.add(r.cx, r.cz, 5.0, 5.0, r.rotY, 1.0);
        counters.flagpolesBuilt++;
        flagPlaced = true;
        break;
      }
    }
  }

  // 3.5 校园林荫香樟 + 洋紫荆行道树（避开球场、旗台、道路与教学楼）
  const treeBudget = clamp(Math.round(Math.sqrt(d.area || 10000) / 8), 8, 32);
  counters.treesBuilt += scatterPerimeterTrees(
    tileSys,
    guard,
    d.ring,
    occupancy,
    ['camphor', 'camphor', 'bauhinia'],
    rng,
    treeBudget,
    5.5
  );
}

/* ============================================================================
 * 4. Category 3 — 医院 (Hospitals: 13 院区, 27 医疗大门, 24 空地广场)
 * ============================================================================ */

/**
 * 建造医院大门旁医疗导视立牌柱（带双面立体红十字）
 */
function buildHospitalWayfindingTotem(tileSys, guard, gate, occupancy) {
  const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
  const nx = (gate.nx || 0) / nLen;
  const nz = (gate.nz || 1) / nLen;
  const tx = -nz;
  const tz = nx;
  const rotY = Math.atan2(-tz, tx);
  const span = gate.main ? 12.5 : 9.0;

  const candidates = [
    [1, span * 0.5 + 2.8, -5.6],
    [-1, span * 0.5 + 2.8, -5.6],
    [1, span * 0.5 + 4.2, -3.6],
    [-1, span * 0.5 + 4.2, -3.6],
    [1, span * 0.35, -7.8],
    [-1, span * 0.35, -7.8],
  ];

  for (const [side, uDist, vDist] of candidates) {
    const wx = gate.x + tx * (side * uDist) + nx * vDist;
    const wz = gate.z + tz * (side * uDist) + nz * vDist;
    if (!guard.isClearForProp(wx, wz, 1.35, 1.5, 0.24)) continue;

    const gy = guard.sampleGroundY(wx, wz);
    // 洁白石材基座 + 医疗导视立柱 + 钢侧边条
    tileSys.addGroundedBox('urbanWallBase', wx, gy, wz, 1.45, 0.45, 0.72, rotY, 0.5, true);
    tileSys.addBox('urbanHospitalWhite', wx, gy + 2.45, wz, 1.18, 3.95, 0.36, rotY, true);
    tileSys.addBox('urbanCanopySteel|solid', wx, gy + 2.45, wz, 1.26, 3.98, 0.16, rotY, false);

    // 前后双面醒目立体红十字
    for (const faceSign of [1, -1]) {
      const fx = wx + nx * (faceSign * 0.22);
      const fz = wz + nz * (faceSign * 0.22);
      tileSys.addBox('urbanHospitalCross', fx, gy + 3.65, fz, 0.76, 0.22, 0.08, rotY, false);
      tileSys.addBox('urbanHospitalCross', fx, gy + 3.65, fz, 0.22, 0.76, 0.08, rotY, false);
    }

    occupancy.add(wx, wz, 2.2, 1.6, rotY, 0.8);
    return true;
  }
  return false;
}

/**
 * 建造医院门诊/急诊悬挑落客雨棚（Porte-Cochère Drop-Off Canopy）+ 双面红十字徽标
 */
function buildHospitalPorteCochere(tileSys, guard, cx, cz, canopyL, canopyD, rotY, occupancy) {
  const frame = makeFrame(cx, cz, rotY);
  const clearH = 4.65;
  const colHalfZ = canopyD * 0.34;
  const colPairs = canopyL >= 18 ? 3 : 2;

  // 计算最高立柱地面高程，确保悬挑顶棚水平且所有钢柱严丝合缝扎地
  let maxGroundY = -Infinity;
  const colPositions = [];
  for (let i = 0; i < colPairs; i++) {
    const frac = colPairs === 1 ? 0 : -0.38 + (0.76 * i) / (colPairs - 1);
    const lx = frac * canopyL;
    for (const side of [-1, 1]) {
      const lz = side * colHalfZ;
      const [wx, wz] = frame.toW(lx, lz);
      const gy = guard.sampleGroundY(wx, wz);
      if (gy > maxGroundY) maxGroundY = gy;
      colPositions.push([wx, wz, gy]);
    }
  }
  const roofBotY = maxGroundY + clearH;

  // 1. 两侧医疗白色石材防撞柱墩 + 深灰钢结构立柱
  for (const [wx, wz, gy] of colPositions) {
    tileSys.addGroundedBox('urbanHospitalWhite', wx, gy, wz, 0.74, 0.88, 0.74, rotY, 0.55, true);
    tileSys.addGroundedBox('urbanCanopySteel|solid', wx, gy + 0.85, wz, 0.36, Math.max(1.0, roofBotY - (gy + 0.85)), 0.36, rotY, 0.1, false);
  }

  // 2. 顶部双纵向钢主梁
  for (const side of [-1, 1]) {
    const [bx, bz] = frame.toW(0, side * colHalfZ);
    tileSys.addBox('urbanCanopySteel', bx, roofBotY - 0.12, bz, canopyL - 1.2, 0.28, 0.28, rotY, false);
  }

  // 3. 简洁宽体悬挑白檐雨棚顶板 + 上沿收边檐口
  tileSys.addBox('urbanCanopyWhite', cx, roofBotY + 0.28, cz, canopyL, 0.56, canopyD, rotY, true);
  tileSys.addBox('urbanHospitalWhite', cx, roofBotY + 0.64, cz, canopyL + 0.36, 0.22, canopyD + 0.36, rotY, true);

  // 4. 雨棚前后正立面中央醒目 3D 医疗红十字徽标 + 白底铭牌框
  for (const side of [1, -1]) {
    const [ex, ez] = frame.toW(0, side * (canopyD * 0.5 + 0.20));
    tileSys.addBox('urbanHospitalWhite', ex, roofBotY + 0.62, ez, 2.8, 1.55, 0.16, rotY, true);
    const [rx, rz] = frame.toW(0, side * (canopyD * 0.5 + 0.32));
    tileSys.addBox('urbanHospitalCross', rx, roofBotY + 0.62, rz, 1.32, 0.38, 0.12, rotY, false);
    tileSys.addBox('urbanHospitalCross', rx, roofBotY + 0.62, rz, 0.38, 1.32, 0.12, rotY, false);
  }

  // 5. 落客安全岛矮防护柱（Bollards）
  const bollardCount = Math.max(3, Math.floor(canopyL / 4.2));
  for (let i = 0; i < bollardCount; i++) {
    const lx = -canopyL * 0.42 + (canopyL * 0.84 * i) / (bollardCount - 1);
    const [bx, bz] = frame.toW(lx, colHalfZ + 0.85);
    const gy = guard.sampleGroundY(bx, bz);
    tileSys.addCylinder('urbanCanopySteel|thin', bx, gy - 0.15, bz, 0.09, 0.10, 0.92, 6, rotY);
  }

  occupancy.add(cx, cz, canopyL + 1.5, canopyD + 2.0, rotY, 1.2);
}

/**
 * 建造医院疗愈庭院花坛绿地（洁白石材花池 + 草坪 + 休憩木凳 + 荫凉榕树/香樟）
 */
function buildHospitalHealingGarden(tileSys, guard, mapCtx, rect, occupancy, rng, counters) {
  const gL = clamp(rect.L - 3, 12, 42);
  const gW = clamp(rect.W - 3, 10, 28);
  if (!isRectSiteValid(guard, rect.cx, rect.cz, gL, gW, rect.rotY, { maxSlope: 0.18, roadMargin: 1.5, bldgRadius: 1.5 })) {
    return;
  }

  const frame = makeFrame(rect.cx, rect.cz, rect.rotY);
  buildOrientedGroundRect(tileSys, rect.cx, rect.cz, gL, gW, rect.rotY, 0.07, 0.42, 'urbanPlazaLight', mapCtx, {
    skirtMat: 'urbanHospitalWhite',
  });

  // 中央疗愈草坪岛 + 洁白坐凳式石材池沿
  const lawnL = gL * 0.62;
  const lawnW = gW * 0.56;
  buildOrientedGroundRect(tileSys, rect.cx, rect.cz, lawnL, lawnW, rect.rotY, 0.12, 0.06, 'urbanTurfGreen', mapCtx);

  const curbH = 0.34;
  const curbT = 0.38;
  // 四周矮花池围边
  for (const side of [-1, 1]) {
    const [lx, lz] = frame.toW(0, side * (lawnW * 0.5 + curbT * 0.5));
    const gy = guard.sampleGroundY(lx, lz);
    tileSys.addGroundedBox('urbanHospitalWhite', lx, gy, lz, lawnL + curbT * 2, curbH, curbT, rect.rotY, 0.35, false);

    const [ex, ez] = frame.toW(side * (lawnL * 0.5 + curbT * 0.5), 0);
    const egy = guard.sampleGroundY(ex, ez);
    tileSys.addGroundedBox('urbanHospitalWhite', ex, egy, ez, curbT, curbH, lawnW, rect.rotY, 0.35, false);
  }

  // 庭院实木休憩长凳
  for (const side of [-1, 1]) {
    const [bx, bz] = frame.toW(0, side * (lawnW * 0.5 + 1.5));
    if (guard.isClearForProp(bx, bz, 1.2, 1.5, 0.20)) {
      const gy = guard.sampleGroundY(bx, bz);
      tileSys.addGroundedBox('urbanCanopySteel|thin', bx, gy, bz, 2.2, 0.38, 0.48, rect.rotY, 0.25, false);
      addBench(tileSys, bx, gy + 0.5, bz, rect.rotY + (side > 0 ? Math.PI : 0), 2.4, '庭院长椅');
      tileSys.addBox('urbanParkWood|thin', bx, gy + 0.44, bz, 2.4, 0.12, 0.56, rect.rotY, false);
    }
  }

  // 庭院遮荫大榕树 / 香樟
  const treeOffsets = [
    [-lawnL * 0.28, 0],
    [lawnL * 0.28, 0],
  ];
  for (const [tlx, tlz] of treeOffsets) {
    const [tx, tz] = frame.toW(tlx, tlz);
    if (guard.isClearForProp(tx, tz, 2.2, 2.0, 0.20)) {
      const gy = guard.sampleGroundY(tx, tz);
      const sp = rng() < 0.55 ? 'banyan' : 'camphor';
      addUrbanTree(tileSys, tx, gy, tz, sp, 0.92 + rng() * 0.25, rng() * Math.PI * 2);
      counters.treesBuilt++;
    }
  }

  occupancy.add(rect.cx, rect.cz, gL, gW, rect.rotY, 1.0);
}

function buildHospitalDistrict(tileSys, guard, mapCtx, d, counters, builtRecords) {
  if (builtRecords && d.id != null) builtRecords.districtIds.add(d.id);
  const rng = makeRng(`hospital_${d.id || d.name}_${Math.round(d.cx)}`);
  const occupancy = createOccupancyTracker();
  const gates = dedupeGates(d.gates, 14);

  // 4.1 医院洁净白石铁艺围墙 + 医疗红十字大门
  const wallRes = buildPerimeterWallWithGates(tileSys, guard, d.ring, gates, {
    style: 'fence',
    wallHeight: 2.38,
    baseHeight: 0.94,
    wallThick: 0.34,
    pillarSpacing: 14,
    pillarSize: 0.60,
    mainGateWidth: 14.0,
    sideGateWidth: 10.0,
    baseMat: 'urbanHospitalWhite',
    capMat: 'urbanWallCap',
    fenceMat: 'urbanFenceIron',
    skirtDepth: 0.55,
    picketSpacing: 2.2,
  });
  counters.wallSegments += wallRes.segmentsBuilt;
  if (builtRecords && wallRes.wallSegments) {
    for (const seg of wallRes.wallSegments) {
      builtRecords.walls.push({ ...seg, districtId: d.id, cat: 'hospital' });
    }
  }

  let mainGate = null;
  for (const g of gates) {
    if (buildCompoundGate(tileSys, guard, g, 'hospital')) {
      counters.gatesBuilt++;
      if (builtRecords) {
        builtRecords.gates.push({
          districtId: d.id,
          districtName: d.name || '医院',
          cat: 'hospital',
          main: Boolean(g.main),
          name: g.name || (g.main ? '主门' : '侧门'),
          x: Number.isFinite(g._placedX) ? g._placedX : g.x,
          z: Number.isFinite(g._placedZ) ? g._placedZ : g.z,
          rawX: g.x,
          rawZ: g.z,
          nx: g.nx || 0,
          nz: g.nz || 1,
        });
      }
      occupancy.add(g.x, g.z, g.main ? 15 : 11, 7, Math.atan2(-(g.nx || 0), -(g.nz || 1)), 1.4);
      if (g.main && !mainGate) mainGate = g;
    }
  }

  // 4.2 主门旁医疗导视立柱
  if (mainGate && buildHospitalWayfindingTotem(tileSys, guard, mainGate, occupancy)) {
    counters.totemsBuilt++;
  }

  // 4.3 医院空地矩形：主门诊落客广场景观 + 救护车/门诊悬挑落客雨棚 + 疗愈庭院
  const openRects = (Array.isArray(d.openRects) ? d.openRects : [])
    .map(normalizeRect)
    .filter(Boolean);

  // 按距主门近优先 + 面积权重排序，把最贴近主门的宽阔空地作为门诊到达落客广场
  if (mainGate && openRects.length > 1) {
    openRects.sort((a, b) => {
      const da = Math.hypot(a.cx - mainGate.x, a.cz - mainGate.z) - Math.sqrt(a.L * a.W) * 0.45;
      const db = Math.hypot(b.cx - mainGate.x, b.cz - mainGate.z) - Math.sqrt(b.L * b.W) * 0.45;
      return da - db;
    });
  } else {
    openRects.sort((a, b) => b.L * b.W - a.L * a.W);
  }

  let arrivalBuilt = false;
  for (let idx = 0; idx < openRects.length; idx++) {
    const r = openRects[idx];
    if (occupancy.overlapsRect(r.cx, r.cz, Math.min(r.L, 46) * 0.7, Math.min(r.W, 34) * 0.7, r.rotY, 1.0)) {
      continue;
    }

    if (!arrivalBuilt && r.L >= 16 && r.W >= 12) {
      const plazaL = clamp(r.L - 2.0, 14, 62);
      const plazaW = clamp(r.W - 2.0, 11, 40);
      if (isRectSiteValid(guard, r.cx, r.cz, plazaL, plazaW, r.rotY, { maxSlope: 0.18, roadMargin: 1.4, bldgRadius: 1.4 })) {
        const frame = makeFrame(r.cx, r.cz, r.rotY);

        // 洁净石材医疗到达广场 + 白色路缘框 + 深色救护车落客车道带
        buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL, plazaW, r.rotY, 0.08, 0.45, 'urbanPlazaLight', mapCtx, {
          skirtMat: 'urbanHospitalWhite',
        });
        const laneW = clamp(plazaW * 0.28, 4.2, 7.6);
        buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL - 2.4, laneW, r.rotY, 0.11, 0.04, 'urbanPlazaDark', mapCtx);

        // 广场前后两侧洁白医疗路缘石
        for (const side of [-1, 1]) {
          const [kx, kz] = frame.toW(0, side * (plazaW * 0.5 - 0.22));
          const kgy = guard.sampleGroundY(kx, kz);
          tileSys.addGroundedBox('urbanHospitalWhite', kx, kgy, kz, plazaL, 0.22, 0.42, r.rotY, 0.35, false);
        }

        // 悬挑式门诊/救护车落客大雨棚（Porte-Cochère）
        const canopyL = clamp(plazaL * 0.48, 10.5, 24);
        const canopyD = clamp(laneW + 3.0, 7.0, 11.2);
        if (isRectSiteValid(guard, r.cx, r.cz, canopyL, canopyD, r.rotY, { maxSlope: 0.16, roadMargin: 1.8, bldgRadius: 1.8 })) {
          buildHospitalPorteCochere(tileSys, guard, r.cx, r.cz, canopyL, canopyD, r.rotY, occupancy);
          counters.canopiesBuilt++;
        }

        // 广场两侧对称医疗绿植花坛与香樟/榕树
        if (plazaW >= 20) {
          for (const side of [-1, 1]) {
            const [tx, tz] = frame.toW(plazaL * 0.34, side * (plazaW * 0.36));
            const [tx2, tz2] = frame.toW(-plazaL * 0.34, side * (plazaW * 0.36));
            for (const [wx, wz] of [[tx, tz], [tx2, tz2]]) {
              if (!occupancy.isBlocked(wx, wz, 2.2) && guard.isClearForProp(wx, wz, 2.2, 2.0, 0.20)) {
                addUrbanTree(tileSys, wx, guard.sampleGroundY(wx, wz), wz, side > 0 ? 'camphor' : 'banyan', 0.95 + rng() * 0.2, rng() * Math.PI * 2);
                counters.treesBuilt++;
              }
            }
          }
        }

        occupancy.add(r.cx, r.cz, plazaL, plazaW, r.rotY, 1.0);
        counters.plazasBuilt++;
        arrivalBuilt = true;
        continue;
      }
    }

    // 其余空地做疗愈花园庭院
    if (r.L >= 14 && r.W >= 12) {
      buildHospitalHealingGarden(tileSys, guard, mapCtx, r, occupancy, rng, counters);
      counters.gardensBuilt++;
    }
  }

  // 4.4 院区外围舒缓绿化乔木（香樟 + 柳州大榕树）
  const treeBudget = clamp(Math.round(Math.sqrt(d.area || 9000) / 8), 8, 26);
  counters.treesBuilt += scatterPerimeterTrees(
    tileSys,
    guard,
    d.ring,
    occupancy,
    ['camphor', 'banyan', 'camphor'],
    rng,
    treeBudget,
    5.2
  );
}

/* ============================================================================
 * 5. Category 5 — 政府机关大院 (Government: 17 大院, 32 礼仪大门, 34 广场空地)
 * ============================================================================ */

/**
 * 建造政府大院对称花岗岩礼仪花池（石砌花池壁 + 压顶石 + 修剪绿篱草皮）
 */
function emitGranitePlanter(tileSys, guard, cx, cz, L, W, rotY) {
  const frame = makeFrame(cx, cz, rotY);
  const { minY, avgY } = sampleFootprintElevation(guard, frame, L * 0.5, W * 0.5);
  const plunge = (avgY - minY) + 0.45;
  const h = 0.54;

  tileSys.addGroundedBox('urbanWallBase', cx, avgY, cz, L, h, W, rotY, plunge, true);
  tileSys.addBox('urbanWallCap', cx, avgY + h + 0.06, cz, L + 0.16, 0.12, W + 0.16, rotY, false);
  // 内部整齐修剪绿篱与紫荆点缀花冠带
  tileSys.addBox('urbanTurfGreen', cx, avgY + h + 0.22, cz, Math.max(0.6, L - 0.56), 0.30, Math.max(0.6, W - 0.56), rotY, false);
  if (L >= 4.5) {
    tileSys.addBox('urbanTreeBauhinia', cx, avgY + h + 0.36, cz, L * 0.42, 0.16, Math.max(0.4, W - 1.1), rotY, false);
  }
}

function buildGovernmentDistrict(tileSys, guard, mapCtx, d, counters, builtRecords) {
  if (builtRecords && d.id != null) builtRecords.districtIds.add(d.id);
  const rng = makeRng(`gov_${d.id || d.name}_${Math.round(d.cx)}`);
  const occupancy = createOccupancyTracker();
  const gates = dedupeGates(d.gates, 14);

  // 5.1 庄重实心花岗岩大石砌围墙（style: 'ashlar'）+ 礼仪石墩双岗亭大门
  const wallRes = buildPerimeterWallWithGates(tileSys, guard, d.ring, gates, {
    style: 'ashlar',
    wallHeight: 2.75,
    baseHeight: 2.60,
    wallThick: 0.44,
    pillarSpacing: 15,
    pillarSize: 0.68,
    mainGateWidth: 15.5,
    sideGateWidth: 10.5,
    baseMat: 'urbanWallBase',
    capMat: 'urbanWallCap',
    skirtDepth: 0.60,
  });
  counters.wallSegments += wallRes.segmentsBuilt;
  if (builtRecords && wallRes.wallSegments) {
    for (const seg of wallRes.wallSegments) {
      builtRecords.walls.push({ ...seg, districtId: d.id, cat: 'gov' });
    }
  }

  let mainGate = null;
  for (const g of gates) {
    if (buildCompoundGate(tileSys, guard, g, 'gov')) {
      counters.gatesBuilt++;
      if (builtRecords) {
        builtRecords.gates.push({
          districtId: d.id,
          districtName: d.name || '机关大院',
          cat: 'gov',
          main: Boolean(g.main),
          name: g.name || (g.main ? '主门' : '侧门'),
          x: Number.isFinite(g._placedX) ? g._placedX : g.x,
          z: Number.isFinite(g._placedZ) ? g._placedZ : g.z,
          rawX: g.x,
          rawZ: g.z,
          nx: g.nx || 0,
          nz: g.nz || 1,
        });
      }
      occupancy.add(g.x, g.z, g.main ? 18 : 12, 8, Math.atan2(-(g.nx || 0), -(g.nz || 1)), 1.5);
      if (g.main && !mainGate) mainGate = g;
    }
  }

  // 5.2 若政府大院自带运动场（如 柳州市人民政府 内网球场与篮球场），经建筑零碰撞校验后保留
  for (const p of d.pitches || []) {
    const norm = normalizeRect(p);
    if (!norm) continue;
    const resolved = resolveBuildingFreePitchSite(
      guard,
      d.ring,
      null,
      occupancy,
      norm.cx,
      norm.cz,
      norm.L,
      norm.W,
      norm.rotY,
      { isTrack: false, minL: 20, minW: 11, maxSlope: 0.24, checkRoads: true }
    );
    if (!resolved) continue;
    const sport = String(p.sport || '').toLowerCase();
    if (sport === 'tennis') {
      buildTennisCourt(tileSys, guard, mapCtx, resolved.cx, resolved.cz, resolved.L, resolved.W, resolved.rotY, occupancy);
    } else {
      buildBasketballCourt(tileSys, guard, mapCtx, resolved.cx, resolved.cz, resolved.L, resolved.W, resolved.rotY, occupancy);
    }
    counters.courtsBuilt++;
  }

  // 5.3 中轴对称花岗岩礼仪广场 + 三阶仪仗国旗台 + 对称花岗岩花池 + 礼仪列植乔木
  const openRects = (Array.isArray(d.openRects) ? d.openRects : [])
    .map(normalizeRect)
    .filter(Boolean);

  if (mainGate && openRects.length > 1) {
    openRects.sort((a, b) => {
      const sa = Math.sqrt(a.L * a.W) * 0.7 - Math.hypot(a.cx - mainGate.x, a.cz - mainGate.z) * 0.45;
      const sb = Math.sqrt(b.L * b.W) * 0.7 - Math.hypot(b.cx - mainGate.x, b.cz - mainGate.z) * 0.45;
      return sb - sa;
    });
  } else {
    openRects.sort((a, b) => b.L * b.W - a.L * a.W);
  }

  let ceremonialBuilt = false;
  let flagBuilt = false;

  for (const r of openRects) {
    if (r.L < 14 || r.W < 12) continue;
    const plazaL = clamp(r.L - 2.4, 14, 72);
    const plazaW = clamp(r.W - 2.4, 12, 48);
    if (occupancy.overlapsRect(r.cx, r.cz, plazaL * 0.8, plazaW * 0.8, r.rotY, 1.0)) continue;
    if (!isRectSiteValid(guard, r.cx, r.cz, plazaL, plazaW, r.rotY, { maxSlope: 0.18, roadMargin: 1.5, bldgRadius: 1.4 })) {
      continue;
    }

    const frame = makeFrame(r.cx, r.cz, r.rotY);

    if (!ceremonialBuilt) {
      // 主中轴礼仪广场：深色花岗岩边框 + 浅色花岗岩内场 + 暖色中轴仪仗大道
      buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL, plazaW, r.rotY, 0.08, 0.48, 'urbanPlazaDark', mapCtx, {
        skirtMat: 'urbanWallBase',
      });
      buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL - 3.2, plazaW - 3.2, r.rotY, 0.11, 0.05, 'urbanPlazaLight', mapCtx);

      const spineW = clamp(plazaW * 0.24, 4.4, 9.6);
      buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL - 4.4, spineW, r.rotY, 0.125, 0.03, 'urbanPlazaWarm', mapCtx);

      // 广场礼仪国旗台（居中轴）
      if (guard.isClearForProp(r.cx, r.cz, 3.2, 2.2, 0.18)) {
        buildFlagpoleDais(tileSys, guard, r.cx, r.cz, r.rotY, { formal: true });
        counters.flagpolesBuilt++;
        flagBuilt = true;
      }

      // 沿中轴左右对称布置低矮花岗岩花池
      if (plazaW >= 18) {
        const planterOffsetZ = spineW * 0.5 + 2.8;
        const planterL = clamp(plazaL * 0.22, 4.8, 11.5);
        const planterW = clamp((plazaW - spineW) * 0.22, 1.8, 3.0);
        const xPositions = plazaL >= 36 ? [-plazaL * 0.26, plazaL * 0.26] : [0];

        for (const px of xPositions) {
          for (const side of [-1, 1]) {
            const [wx, wz] = frame.toW(px, side * planterOffsetZ);
            if (guard.isClearForProp(wx, wz, planterW * 0.6 + 0.8, 1.6, 0.18)) {
              emitGranitePlanter(tileSys, guard, wx, wz, planterL, planterW, r.rotY);
              counters.plantersBuilt++;
            }
          }
        }
      }

      // 广场外侧严格对称列植香樟 + 洋紫荆（礼仪仪式感）
      if (plazaW >= 22) {
        const treeRowZ = plazaW * 0.5 - 2.6;
        const spacing = 10.5;
        const pairs = clamp(Math.floor((plazaL - 8) / spacing) + 1, 2, 6);
        for (let i = 0; i < pairs; i++) {
          const frac = pairs === 1 ? 0 : -0.5 + i / (pairs - 1);
          const lx = frac * (plazaL - 10);
          const species = i % 2 === 0 ? 'camphor' : 'bauhinia';
          for (const side of [-1, 1]) {
            const [tx, tz] = frame.toW(lx, side * treeRowZ);
            if (guard.isClearForProp(tx, tz, 2.2, 2.0, 0.20)) {
              addUrbanTree(tileSys, tx, guard.sampleGroundY(tx, tz), tz, species, 0.98, r.rotY);
              counters.treesBuilt++;
            }
          }
        }
      }

      occupancy.add(r.cx, r.cz, plazaL, plazaW, r.rotY, 1.2);
      counters.plazasBuilt++;
      ceremonialBuilt = true;
    } else {
      // 副庭院规整石材小广场 + 对称花池与紫荆树
      buildOrientedGroundRect(tileSys, r.cx, r.cz, plazaL, plazaW, r.rotY, 0.08, 0.44, 'urbanPlazaLight', mapCtx, {
        skirtMat: 'urbanWallBase',
      });
      if (plazaL >= 18 && plazaW >= 14) {
        emitGranitePlanter(tileSys, guard, r.cx, r.cz, clamp(plazaL * 0.35, 5, 12), clamp(plazaW * 0.22, 2.2, 3.4), r.rotY);
        counters.plantersBuilt++;
      }
      occupancy.add(r.cx, r.cz, plazaL, plazaW, r.rotY, 1.0);
      counters.plazasBuilt++;
    }
  }

  // 若无合适 openRect 建旗台，则在主门内侧中轴补设礼仪旗台
  if (!flagBuilt && mainGate) {
    const nLen = Math.hypot(mainGate.nx || 0, mainGate.nz || 1) || 1;
    const nx = (mainGate.nx || 0) / nLen;
    const nz = (mainGate.nz || 1) / nLen;
    const tx = -nz;
    const tz = nx;
    const gateRotY = Math.atan2(-tz, tx);
    for (const dist of [13, 17, 10]) {
      const fx = mainGate.x - nx * dist;
      const fz = mainGate.z - nz * dist;
      if (pointInRing(fx, fz, d.ring) && !occupancy.isBlocked(fx, fz, 3.0) && guard.isClearForProp(fx, fz, 3.0, 2.4, 0.18)) {
        buildFlagpoleDais(tileSys, guard, fx, fz, gateRotY, { formal: true });
        occupancy.add(fx, fz, 6.5, 6.5, gateRotY, 1.2);
        counters.flagpolesBuilt++;
        flagBuilt = true;
        break;
      }
    }
  }

  // 5.4 大院围墙内侧整齐香樟与洋紫荆
  const treeBudget = clamp(Math.round(Math.sqrt(d.area || 12000) / 8), 8, 28);
  counters.treesBuilt += scatterPerimeterTrees(
    tileSys,
    guard,
    d.ring,
    occupancy,
    ['camphor', 'bauhinia', 'camphor'],
    rng,
    treeBudget,
    5.4
  );
}

/* ============================================================================
 * 6. 总装配导出：返回 { schoolsGroup, hospitalsGroup, govGroup }
 * ============================================================================ */

export function buildSchoolsAndCivicGroups(urbanData, guard, mapCtx, materialLib) {
  return finishBuild(buildSchoolsAndCivicGroupsSteps(urbanData, guard, mapCtx, materialLib));
}

export function* buildSchoolsAndCivicGroupsSteps(urbanData, guard, mapCtx, materialLib) {
  const districts = (urbanData && Array.isArray(urbanData.districts)) ? urbanData.districts : [];

  const schoolsTileSys = createUrbanTileSystem(800);
  const hospitalsTileSys = createUrbanTileSystem(800);
  const govTileSys = createUrbanTileSystem(800);



  registerTreePrototypes(schoolsTileSys);
  registerTreePrototypes(hospitalsTileSys);
  registerTreePrototypes(govTileSys);

  const schoolCounters = {
    districts: 0,
    wallSegments: 0,
    gatesBuilt: 0,
    tracksBuilt: 0,
    basketballBuilt: 0,
    tennisBuilt: 0,
    synthTracksBuilt: 0,
    synthCourtsBuilt: 0,
    flagpolesBuilt: 0,
    treesBuilt: 0,
  };

  const hospitalCounters = {
    districts: 0,
    wallSegments: 0,
    gatesBuilt: 0,
    totemsBuilt: 0,
    plazasBuilt: 0,
    canopiesBuilt: 0,
    gardensBuilt: 0,
    treesBuilt: 0,
  };

  const govCounters = {
    districts: 0,
    wallSegments: 0,
    gatesBuilt: 0,
    plazasBuilt: 0,
    flagpolesBuilt: 0,
    plantersBuilt: 0,
    courtsBuilt: 0,
    treesBuilt: 0,
  };

  const schoolBuilt = { districtIds: new Set(), walls: [], gates: [] };
  const hospitalBuilt = { districtIds: new Set(), walls: [], gates: [] };
  const govBuilt = { districtIds: new Set(), walls: [], gates: [] };

  for (const d of districts) {
    yield;
    if (!d || !Array.isArray(d.ring) || d.ring.length < 3) continue;
    if (d.cat === 'school') {
      schoolCounters.districts++;
      buildSchoolDistrict(schoolsTileSys, guard, mapCtx, d, schoolCounters, schoolBuilt);
    } else if (d.cat === 'hospital') {
      hospitalCounters.districts++;
      buildHospitalDistrict(hospitalsTileSys, guard, mapCtx, d, hospitalCounters, hospitalBuilt);
    } else if (d.cat === 'gov') {
      govCounters.districts++;
      buildGovernmentDistrict(govTileSys, guard, mapCtx, d, govCounters, govBuilt);
    }
  }

  const schoolsGroup = finalizeUrbanGroup('UrbanSchools', schoolsTileSys, materialLib);
  const hospitalsGroup = finalizeUrbanGroup('UrbanHospitals', hospitalsTileSys, materialLib);
  const govGroup = finalizeUrbanGroup('UrbanGovernment', govTileSys, materialLib);

  schoolsGroup.userData.summary = schoolCounters;
  schoolsGroup.userData.builtCompoundDistrictIds = schoolBuilt.districtIds;
  schoolsGroup.userData.builtCompoundWalls = schoolBuilt.walls;
  schoolsGroup.userData.builtCompoundGates = schoolBuilt.gates;


  hospitalsGroup.userData.summary = hospitalCounters;
  hospitalsGroup.userData.builtCompoundDistrictIds = hospitalBuilt.districtIds;
  hospitalsGroup.userData.builtCompoundWalls = hospitalBuilt.walls;
  hospitalsGroup.userData.builtCompoundGates = hospitalBuilt.gates;

  govGroup.userData.summary = govCounters;
  govGroup.userData.builtCompoundDistrictIds = govBuilt.districtIds;
  govGroup.userData.builtCompoundWalls = govBuilt.walls;
  govGroup.userData.builtCompoundGates = govBuilt.gates;


  return {
    schoolsGroup,
    hospitalsGroup,
    govGroup,
  };
}
