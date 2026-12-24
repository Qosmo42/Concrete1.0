import { addBench, addBenchRow } from '../../RestSpots.js';
import * as THREE from 'three';
import { plantStreetGarden } from '../../urban/StreetGarden.js';
import { paperLight, warmLanterns } from './YaobuNight.js';
import {
  YAOBU_DEFAULT_DATUMS,
  YAOBU_SHORE_POLY,
  YAOBU_PROTECTED_ROADS,
  resolveYaobuDatums,
  sampleYaobuShore,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  createInstancedProps,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  distToPolyline2D,
  isInYaobuProtectedRoad,
} from './YaobuKit.js';

/**
 * 阶段 4.3「窑埠古镇精雕」— 百里柳江东岸 501m 亲水石阶码头、观江长廊与滨江公园带（YaobuWaterfrontQuay.js）
 *
 * 100% Clean-Slate 实心封闭 3D 模块化精雕，返回独立命名根组 `YaobuWaterfrontQuayGroup`，内含 5 个独立子组：
 * 1. `YaobuRiverPromenadeAndBalustrade` — 501m 双色石砌观江漫步道（quayY=-1.92m，南北 2.5m 顺坡至 -1.94m）、
 *    深插 -5.80m 实心重力式驳岸墙、全线传统莲花望柱雕石栏杆（南北端 0.00m 平接 Stage-1 白栏杆）；
 * 2. `YaobuOldFerryPierAndBoats` — 中轴窑埠古渡口主码头（34m×9m 三券拱实心挑台、四柱青瓦「窑埠古渡」3D 飞檐木牌坊、
 *    宽阔亲水大石阶、10m 实心木桩栈道浮码头与石系缆桩、3 艘停泊于 waterY=-5.00m 的纯 3D 柳江乌篷船）；
 * 3. `YaobuNorthAndSouthPiers` — 北·盘古亲水大石阶（28m 宽，对正盘古广场）+ 南·龙城八角观江挑台、亲水石阶与重檐六角观江亭；
 * 4. `YaobuRiversideGallery` — 68m 临江观江木构长廊（Z ∈ [-505, -440]，双排实心朱红柱、封底吊顶、青瓦双坡顶、美人靠与红灯笼）；
 * 5. `YaobuWaterfrontParkBelt` — 38m 宽滨江阶梯绿化公园带（严守 road#705 西侧红线）、三大地标石板园路、
 *    InstancedMesh 垂柳/榕树/粉紫洋紫荆乔木（枝下高 >= 2.4m）、复古临江灯笼路灯与实木观江长椅。
 */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;

const ROAD_705_PTS =
  YAOBU_PROTECTED_ROADS.find((r) => r.id === 'yaobu-west-upper-walk')?.points || [];

// ── 1. 精确 501m 柳江东岸折线弧长采样器（零缝隙折点斜接法向） ──────────────────

function buildShoreSpline() {
  const pts = YAOBU_SHORE_POLY;
  const segs = [];
  const cumLen = [0];
  let totalLen = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // 东岸自北向南 (+Z) 行进，陆地在东 (+X)，朝陆单位法向 = (tz, -tx)
    const nLandX = tz;
    const nLandZ = -tx;
    segs.push({
      index: i,
      a,
      b,
      s0: totalLen,
      s1: totalLen + len,
      len,
      tx,
      tz,
      nLandX,
      nLandZ,
      nWaterX: -nLandX,
      nWaterZ: -nLandZ,
      yaw: Math.atan2(tx, tz),
    });
    totalLen += len;
    cumLen.push(totalLen);
  }

  // 每个折点的斜接法向（沿双邻段角平分线缩放 1/cos(theta/2)，使等距偏移折线宽度严格一致）
  const vertexNormals = [];
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) {
      vertexNormals.push([segs[0].nLandX, segs[0].nLandZ, 1]);
    } else if (i === pts.length - 1) {
      const last = segs[segs.length - 1];
      vertexNormals.push([last.nLandX, last.nLandZ, 1]);
    } else {
      const sPrev = segs[i - 1];
      const sNext = segs[i];
      let mx = sPrev.nLandX + sNext.nLandX;
      let mz = sPrev.nLandZ + sNext.nLandZ;
      const mLen = Math.hypot(mx, mz) || 1;
      mx /= mLen;
      mz /= mLen;
      const dot = Math.max(0.7, mx * sNext.nLandX + mz * sNext.nLandZ);
      vertexNormals.push([mx, mz, 1 / dot]);
    }
  }

  function sampleAtS(sRaw) {
    const s = clamp(sRaw, 0, totalLen);
    let seg = segs[segs.length - 1];
    for (let i = 0; i < segs.length; i++) {
      if (s <= segs[i].s1 + 1e-6) {
        seg = segs[i];
        break;
      }
    }
    const u = seg.len > 1e-6 ? clamp((s - seg.s0) / seg.len, 0, 1) : 0;
    const x = seg.a[0] + (seg.b[0] - seg.a[0]) * u;
    const z = seg.a[1] + (seg.b[1] - seg.a[1]) * u;

    // 接近折点 0.15m 内使用折点斜接法向，保证连续条带零错口
    let mLandX = seg.nLandX;
    let mLandZ = seg.nLandZ;
    let miterScale = 1;
    if (s - seg.s0 < 0.05) {
      const vn = vertexNormals[seg.index];
      mLandX = vn[0];
      mLandZ = vn[1];
      miterScale = vn[2];
    } else if (seg.s1 - s < 0.05) {
      const vn = vertexNormals[seg.index + 1];
      mLandX = vn[0];
      mLandZ = vn[1];
      miterScale = vn[2];
    }

    return {
      s,
      x,
      z,
      segIdx: seg.index,
      tx: seg.tx,
      tz: seg.tz,
      nLandX: seg.nLandX,
      nLandZ: seg.nLandZ,
      nWaterX: seg.nWaterX,
      nWaterZ: seg.nWaterZ,
      mLandX,
      mLandZ,
      miterScale,
      yaw: seg.yaw,
    };
  }

  /** 将岸线坐标偏移 dLand（正值向东陆侧，负值向西江侧） */
  function offsetPoint(sRaw, dLand) {
    const p = sampleAtS(sRaw);
    const d = dLand * p.miterScale;
    return [p.x + p.mLandX * d, p.z + p.mLandZ * d];
  }

  /** 按给定世界 Z 精确求对应弧长 s */
  function sFromZ(z) {
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (z >= seg.a[1] - 1e-4 && z <= seg.b[1] + 1e-4) {
        const dz = seg.b[1] - seg.a[1];
        const t = Math.abs(dz) > 1e-6 ? clamp((z - seg.a[1]) / dz, 0, 1) : 0;
        return seg.s0 + t * seg.len;
      }
    }
    return z < segs[0].a[1] ? 0 : totalLen;
  }

  /** 在任意区间 [sStart, sEnd] 上生成包含所有折点的加密采样弧长数组 */
  function sampleRangeS(sStart, sEnd, step = 6.0, extraBreaks = []) {
    const lo = clamp(Math.min(sStart, sEnd), 0, totalLen);
    const hi = clamp(Math.max(sStart, sEnd), 0, totalLen);
    if (hi - lo < 1e-4) return [lo];
    const marks = new Set([lo, hi]);
    for (const c of cumLen) {
      if (c > lo + 1e-3 && c < hi - 1e-3) marks.add(c);
    }
    for (const b of extraBreaks) {
      if (b > lo + 1e-3 && b < hi - 1e-3) marks.add(b);
    }
    const sorted = Array.from(marks).sort((a, b) => a - b);
    const out = [sorted[0]];
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const segL = b - a;
      const n = Math.max(1, Math.ceil(segL / step));
      for (let k = 1; k <= n; k++) {
        out.push(a + (segL * k) / n);
      }
    }
    return out;
  }

  return {
    segs,
    cumLen,
    totalLen,
    sampleAtS,
    offsetPoint,
    sFromZ,
    sampleRangeS,
  };
}

// ── 2. 通用几何辅助：实心封闭截面带、局部坐标系、斜坡石栏杆、灯笼 ───────────────

/**
 * 沿折线弧长采样点推扫 100% 实心封闭 6 面条带（支持起止端面自动封盖与每点独立标高）。
 * @param {object} collector
 * @param {object} spline
 * @param {number[]} sList 递增弧长数组
 * @param {number | ((s:number)=>number)} d0Fn 左侧偏移 (dLand, 较小/靠江侧)
 * @param {number | ((s:number)=>number)} d1Fn 右侧偏移 (dLand, 较大/靠陆侧)
 * @param {number | ((s:number)=>number)} yBotFn 底标高
 * @param {number | ((s:number)=>number)} yTopFn 顶标高
 * @param {object} [opts={}] { bottomD0Fn?, bottomD1Fn?, capEnds=true }
 */
function pushShoreRibbon(collector, spline, sList, d0Fn, d1Fn, yBotFn, yTopFn, opts = {}) {
  if (!collector || !Array.isArray(sList) || sList.length < 2) return;
  const val = (fn, s) => (typeof fn === 'function' ? fn(s) : fn);
  const botD0Fn = opts.bottomD0Fn ?? d0Fn;
  const botD1Fn = opts.bottomD1Fn ?? d1Fn;

  const rings = [];
  for (let i = 0; i < sList.length; i++) {
    const s = sList[i];
    const p = spline.sampleAtS(s);
    const d0T = val(d0Fn, s);
    const d1T = val(d1Fn, s);
    const d0B = val(botD0Fn, s);
    const d1B = val(botD1Fn, s);
    const yB = val(yBotFn, s);
    const yT = val(yTopFn, s);

    const pTopW = spline.offsetPoint(s, d0T);
    const pTopL = spline.offsetPoint(s, d1T);
    const pBotW = spline.offsetPoint(s, d0B);
    const pBotL = spline.offsetPoint(s, d1B);

    rings.push({
      tw: [pTopW[0], yT, pTopW[1]],
      tl: [pTopL[0], yT, pTopL[1]],
      bw: [pBotW[0], yB, pBotW[1]],
      bl: [pBotL[0], yB, pBotL[1]],
      nWater: [p.nWaterX, 0, p.nWaterZ],
      nLand: [p.nLandX, 0, p.nLandZ],
      tSouth: [p.tx, 0, p.tz],
    });
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    const nW = [a.nWater[0] + b.nWater[0], 0, a.nWater[2] + b.nWater[2]];
    const nL = [a.nLand[0] + b.nLand[0], 0, a.nLand[2] + b.nLand[2]];
    // 顶面 (+Y)
    collector.pushQuad(a.tw, a.tl, b.tl, b.tw, [0, 1, 0]);
    // 底面 (-Y)
    collector.pushQuad(a.bw, b.bw, b.bl, a.bl, [0, -1, 0]);
    // 江侧立面 (朝西江)
    collector.pushQuad(a.bw, a.tw, b.tw, b.bw, nW);
    // 陆侧立面 (朝东陆)
    collector.pushQuad(a.tl, a.bl, b.bl, b.tl, nL);
  }

  if (opts.capEnds !== false) {
    const first = rings[0];
    const last = rings[rings.length - 1];
    collector.pushQuad(first.bw, first.bl, first.tl, first.tw, [
      -first.tSouth[0],
      0,
      -first.tSouth[2],
    ]);
    collector.pushQuad(last.bw, last.tw, last.tl, last.bl, last.tSouth);
  }
}

/**
 * 构建某一段直线岸线的局部坐标系：
 * - u 沿南切向 (+tangentSouth)
 * - v 沿江侧法向 (+normalWater，即向柳江外挑方向；负值为向陆地方向)
 */
function makeShoreFrame(spline, sCenter) {
  const c = spline.sampleAtS(sCenter);
  const { x: ox, z: oz, tx, tz, nWaterX: wx, nWaterZ: wz, yaw } = c;
  return {
    center: c,
    ox,
    oz,
    tx,
    tz,
    wx,
    wz,
    yaw,
    pt2(u, v) {
      return [ox + tx * u + wx * v, oz + tz * u + wz * v];
    },
    pt3(u, y, v) {
      return [ox + tx * u + wx * v, y, oz + tz * u + wz * v];
    },
    /** 压入对齐该局部框架的方箱：su 沿岸宽(local Z)，sv 沿江深(local X) */
    box(col, u, yCenter, v, su, sy, sv) {
      const [px, pz] = this.pt2(u, v);
      // pushBox yaw = c.yaw 时，local +Z = tangentSouth (u), local +X = normalLand (-v)
      col.pushBox(px, yCenter, pz, sv, sy, su, yaw);
    },
    /** 压入竖直圆柱 */
    cyl(col, u, yBot, v, rBot, rTop, h, segs = 10) {
      const [px, pz] = this.pt2(u, v);
      col.pushCylinder(px, yBot, pz, rBot, rTop, h, segs);
    },
  };
}

/** 压入单个精美传统石望柱（带莲花苞宝珠头） */
function pushLotusPost(stoneCol, finialCol, px, py, pz, height = 0.94, postW = 0.24, yaw = 0) {
  stoneCol.pushBox(px, py + 0.1, pz, postW + 0.08, 0.2, postW + 0.08, yaw);
  const shaftH = height + 0.08;
  stoneCol.pushBox(px, py + shaftH * 0.5, pz, postW, shaftH, postW, yaw);
  const capY = py + shaftH;
  stoneCol.pushBox(px, capY + 0.035, pz, postW + 0.06, 0.07, postW + 0.06, yaw);
  const lotusY = capY + 0.07;
  const fCol = finialCol || stoneCol;
  fCol.pushCylinder(px, lotusY, pz, postW * 0.28, postW * 0.44, 0.07, 8);
  fCol.pushCylinder(px, lotusY + 0.07, pz, postW * 0.44, postW * 0.34, 0.08, 8);
  fCol.pushCylinder(px, lotusY + 0.15, pz, postW * 0.34, postW * 0.08, 0.09, 8);
}

/** 沿阶梯斜坡构建连续倾斜石护栏（避免平直栏板在陡阶梯上呈锯齿错台） */
function pushSlopedStoneBalustrade(stoneCol, finialCol, pStart3, pEnd3, opts = {}) {
  const height = opts.height ?? 0.92;
  const postW = opts.postWidth ?? 0.24;
  const yaw = Math.atan2(-(pEnd3[2] - pStart3[2]), pEnd3[0] - pStart3[0]);
  const dist = Math.hypot(pEnd3[0] - pStart3[0], pEnd3[2] - pStart3[2]);
  const spans = Math.max(1, Math.round(dist / (opts.postSpacing ?? 3.0)));

  // 上斜扶手梁、下斜地栿梁与中段实心斜栏板（全部用 pushStrut 实心封闭）
  const topA = [pStart3[0], pStart3[1] + height - 0.06, pStart3[2]];
  const topB = [pEnd3[0], pEnd3[1] + height - 0.06, pEnd3[2]];
  stoneCol.pushStrut(topA, topB, 0.18, 0.14);

  const midA = [pStart3[0], pStart3[1] + height * 0.5, pStart3[2]];
  const midB = [pEnd3[0], pEnd3[1] + height * 0.5, pEnd3[2]];
  stoneCol.pushStrut(midA, midB, 0.10, height * 0.54);

  const botA = [pStart3[0], pStart3[1] + 0.09, pStart3[2]];
  const botB = [pEnd3[0], pEnd3[1] + 0.09, pEnd3[2]];
  stoneCol.pushStrut(botA, botB, 0.22, 0.20);

  for (let k = 0; k <= spans; k++) {
    const t = k / spans;
    const px = mix(pStart3[0], pEnd3[0], t);
    const py = mix(pStart3[1], pEnd3[1], t);
    const pz = mix(pStart3[2], pEnd3[2], t);
    pushLotusPost(stoneCol, finialCol, px, py, pz, height, postW, yaw);
  }
}

/** 压入一盏精致 3D 悬挂朱红宫灯（含金帽、红灯笼鼓身、下穗） */
function pushHangingLantern(lanternCol, goldCol, timberDarkCol, x, topY, z, scale = 1.0) {
  const cordH = 0.22 * scale;
  const bodyH = 0.42 * scale;
  const bodyR = 0.18 * scale;
  const yCapTop = topY - cordH;
  timberDarkCol.pushCylinder(x, yCapTop, z, 0.018 * scale, 0.018 * scale, cordH, 6);
  goldCol.pushCylinder(x, yCapTop - 0.05 * scale, z, bodyR * 0.72, bodyR * 0.52, 0.05 * scale, 8);
  // 鼓形实心宫灯身（上收-中鼓-下收三段圆台）
  const yBodyTop = yCapTop - 0.05 * scale;
  lanternCol.pushCylinder(x, yBodyTop - bodyH * 0.28, z, bodyR, bodyR * 0.68, bodyH * 0.28, 10);
  lanternCol.pushCylinder(x, yBodyTop - bodyH * 0.72, z, bodyR, bodyR, bodyH * 0.44, 10);
  lanternCol.pushCylinder(x, yBodyTop - bodyH, z, bodyR * 0.65, bodyR, bodyH * 0.28, 10);
  // 下金托与红穗
  const yBot = yBodyTop - bodyH;
  goldCol.pushCylinder(x, yBot - 0.045 * scale, z, bodyR * 0.48, bodyR * 0.68, 0.045 * scale, 8);
  lanternCol.pushCylinder(x, yBot - 0.22 * scale, z, 0.028 * scale, 0.045 * scale, 0.18 * scale, 6);
}

/** 压入一套精致纯 3D 传统「美人靠」木长椅（实心座椅板 + 倾斜靠背栏 + 下部封格裙板） */
function pushMeirenkaoBench(group, woodCol, redTimberCol, p0, p1, baseY, backDirX, backDirZ) {
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.6) return;
  const mx = (p0[0] + p1[0]) * 0.5;
  const mz = (p0[1] + p1[1]) * 0.5;
  addBench(group, mx, baseY + 0.495, mz, Math.atan2(-backDirX, -backDirZ), len - 0.22, '美人靠', { front: true });
  const yaw = Math.atan2(-dz, dx);

  // 实心座椅板（高 0.46m，深 0.48m）
  woodCol.pushBox(mx, baseY + 0.46, mz, len - 0.06, 0.07, 0.48, yaw);
  // 座椅下立撑脚 + 横挡条
  const legCount = Math.max(2, Math.round(len / 1.35) + 1);
  for (let i = 0; i < legCount; i++) {
    const t = i / (legCount - 1);
    const lx = mix(p0[0], p1[0], 0.06 + 0.88 * t);
    const lz = mix(p0[1], p1[1], 0.06 + 0.88 * t);
    redTimberCol.pushBox(lx, baseY + 0.23, lz, 0.08, 0.44, 0.40, yaw);
  }
  // 靠背侧微外倾美人靠扶手（沿 backDir 偏移 +0.26m -> +0.34m）
  const backLowerX = mx + backDirX * 0.23;
  const backLowerZ = mz + backDirZ * 0.23;
  const backTopX = mx + backDirX * 0.34;
  const backTopZ = mz + backDirZ * 0.34;
  // 实心下裙板
  redTimberCol.pushBox(backLowerX, baseY + 0.24, backLowerZ, len - 0.06, 0.36, 0.07, yaw);
  // 靠背顶鹅颈扶手横梁
  redTimberCol.pushBox(backTopX, baseY + 0.94, backTopZ, len - 0.02, 0.09, 0.12, yaw);
  // 靠背中横档
  redTimberCol.pushBox(
    mix(backLowerX, backTopX, 0.52),
    baseY + 0.71,
    mix(backLowerZ, backTopZ, 0.52),
    len - 0.06,
    0.06,
    0.08,
    yaw
  );
  // 竖向棂条（实心方柱）
  const slatCount = Math.max(3, Math.floor(len / 0.36));
  for (let i = 0; i < slatCount; i++) {
    const t = (i + 0.5) / slatCount;
    const sx = mix(p0[0], p1[0], t);
    const sz = mix(p0[1], p1[1], t);
    redTimberCol.pushStrut(
      [sx + backDirX * 0.22, baseY + 0.46, sz + backDirZ * 0.22],
      [sx + backDirX * 0.34, baseY + 0.92, sz + backDirZ * 0.34],
      0.045,
      0.045
    );
  }
}

/** 将收集器安全输出并加入子组（含建筑折痕描边） */
function flushCol(group, col, matKey, materialLib, name, opts = {}) {
  if (!col || col.isEmpty()) return null;
  const geo = col.toGeometry();
  const mat = matKey === 'ybLanternRed' ? paperLight(materialLib) : materialLib.get(matKey);
  return addMeshWithEdges(group, geo, mat, materialLib, {
    name,
    ...opts,
  });
}

// ── 3. 核心轴线锚点常量（501m 全线零冲突精确分区） ────────────────────────────

// 经实测 YAOBU_SHORE_POLY:
// seg0: s ∈ [0, 93.11], seg1: [93.11, 137.75], seg2: [137.75, 198.43],
// seg3: [198.43, 299.04], seg4: [299.04, 500.97]
const ZONE_BOUNDS = Object.freeze({
  northPontoonS: 112.0, // Z = -565.1 (对标 arcgis-04 北段伸入柳江的实心红顶窑埠古渡浮码头栈桥)
  northPontoonHalfW: 2.8, // 5.6m 栈桥入口开口 -> [109.2, 114.8]
  panguPierS: 152.5, // Z = -525.1 (直面盘古广场中心 Z=-530，整段落在直线 seg2)
  panguHalfW: 14.0, // 总宽 28m -> [138.5, 166.5]
  galleryS0: 172.9, // Z = -505.0
  galleryBendS: 198.43, // 精确落于折点 ring#0[146] (998.7, -479.9)
  galleryS1: 241.0, // Z = -440.0 (总长 68.1m)
  oldFerryS: 260.5, // Z = -421.7 (对正 road#1466 / 蟠龙门楼，整段落在直线 seg3)
  oldFerryHalfW: 17.0, // 总宽 34m -> [243.5, 277.5]
  longchengPierS: 351.6, // Z = -337.0 (精确对正龙城阁西轴 Z=-336.7，整段落在直线 seg4)
  longchengHalfW: 15.0, // 总宽 30m -> [336.6, 366.6]
  swPlazaS: 472.5, // Z = -225.2 (对标 arcgis-04/05 西南角贴近蟠龙山麓的圆形临江观景亭台广场)
  swPlazaD: 20.5, // 距岸线陆侧 20.5m，圆心 (916.2, -217.5)，半径 11.2m
  swPlazaHalfSpan: 15.0, // 沿岸线净空范围 -> [457.5, 487.5]
});

// ── 4. 子组 1：501m 临江石砌漫步道 + 重力驳岸墙 + 莲花望柱雕石栏杆 ──────────────

function buildRiverPromenadeAndBalustrade(spline, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuRiverPromenadeAndBalustrade';

  const { quayY, stage1CopY, quayBaseY, waterY, groundY } = datums;
  const L = spline.totalLen;
  const rampLen = 2.5;

  // 南北端最后 2.5m 柔和顺坡至 Stage-1 压顶 -1.94m，实现 0.00m 无缝平接
  const promY = (s) => {
    if (s < rampLen) return mix(stage1CopY, quayY, s / rampLen);
    if (s > L - rampLen) return mix(quayY, stage1CopY, (s - (L - rampLen)) / rampLen);
    return quayY;
  };

  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const greyBrickCol = createCollector();
  const ridgeWhiteCol = createCollector();

  const fullBreaks = [
    rampLen,
    L - rampLen,
    ZONE_BOUNDS.northPontoonS - ZONE_BOUNDS.northPontoonHalfW,
    ZONE_BOUNDS.northPontoonS + ZONE_BOUNDS.northPontoonHalfW,
    ZONE_BOUNDS.panguPierS - ZONE_BOUNDS.panguHalfW,
    ZONE_BOUNDS.panguPierS + ZONE_BOUNDS.panguHalfW,
    ZONE_BOUNDS.galleryS0,
    ZONE_BOUNDS.galleryS1,
    ZONE_BOUNDS.oldFerryS - ZONE_BOUNDS.oldFerryHalfW,
    ZONE_BOUNDS.oldFerryS + ZONE_BOUNDS.oldFerryHalfW,
    ZONE_BOUNDS.longchengPierS - ZONE_BOUNDS.longchengHalfW,
    ZONE_BOUNDS.longchengPierS + ZONE_BOUNDS.longchengHalfW,
  ];
  const sAll = spline.sampleRangeS(0, L, 7.0, fullBreaks);

  // 1) 外缘临江石压顶宽带（dLand ∈ [-0.53, +0.95]，与 Stage-1 copOut=0.53m 精确 0.00m 对齐）
  pushShoreRibbon(
    stoneLightCol,
    spline,
    sAll,
    -0.53,
    0.95,
    (s) => promY(s) - 0.36,
    promY
  );

  // 2) 中段宽阔浅暖石砌观江漫步道（dLand ∈ [+0.95, +5.35]，完整包覆 road#1797 零闪面，深埋至 -2.75m）
  pushShoreRibbon(
    stoneWarmCol,
    spline,
    sAll,
    0.95,
    5.35,
    groundY - 0.55,
    promY
  );

  // 3) 陆侧浅米石缘收口带（dLand ∈ [+5.35, +6.20]，总宽 6.20m+0.53m 压顶，收口与公园台地咬合）
  pushShoreRibbon(
    stoneLightCol,
    spline,
    sAll,
    5.35,
    6.20,
    groundY - 0.55,
    (s) => promY(s) + 0.008
  );

  // 4) 全线实心重力式青石驳岸墙（深插至 quayBaseY = -5.80m，低于江面 -5.00m 整整 0.8m 绝不悬空）
  pushShoreRibbon(
    greyBrickCol,
    spline,
    sAll,
    -0.36,
    1.45,
    quayBaseY,
    (s) => promY(s) - 0.34,
    {
      bottomD0Fn: -1.32,
      bottomD1Fn: 1.45,
    }
  );

  // 5) 近水石砌腰线压边（位于水面以上 +0.55m 处，丰富沿江近景横向肌理）
  pushShoreRibbon(
    stoneLightCol,
    spline,
    sAll,
    -1.08,
    -0.35,
    waterY + 0.36,
    waterY + 0.58
  );

  // 6) 沿线排水吐水石口与石垛装饰（避开北浮码头与三大亲水码头区）
  const isInPierZone = (s) =>
    Math.abs(s - ZONE_BOUNDS.northPontoonS) < ZONE_BOUNDS.northPontoonHalfW + 2.0 ||
    Math.abs(s - ZONE_BOUNDS.panguPierS) < ZONE_BOUNDS.panguHalfW + 1.5 ||
    Math.abs(s - ZONE_BOUNDS.oldFerryS) < ZONE_BOUNDS.oldFerryHalfW + 1.5 ||
    Math.abs(s - ZONE_BOUNDS.longchengPierS) < ZONE_BOUNDS.longchengHalfW + 1.5;

  for (let s = 14; s < L - 12; s += 18) {
    if (isInPierZone(s)) continue;
    const p = spline.sampleAtS(s);
    const [bx, bz] = spline.offsetPoint(s, -0.58);
    stoneWarmCol.pushBox(bx, waterY + 1.35, bz, 0.44, 0.34, 0.72, p.yaw);
  }

  // 7) 临江边缘全线传统莲花望柱白石栏杆（紧贴江侧 railOff = 0.17m，北浮码头与三大亲水码头开口处精准留口收柱）
  const balustradeRuns = [
    [0.0, ZONE_BOUNDS.northPontoonS - ZONE_BOUNDS.northPontoonHalfW],
    [
      ZONE_BOUNDS.northPontoonS + ZONE_BOUNDS.northPontoonHalfW,
      ZONE_BOUNDS.panguPierS - ZONE_BOUNDS.panguHalfW,
    ],
    [
      ZONE_BOUNDS.panguPierS + ZONE_BOUNDS.panguHalfW,
      ZONE_BOUNDS.oldFerryS - ZONE_BOUNDS.oldFerryHalfW,
    ],
    [
      ZONE_BOUNDS.oldFerryS + ZONE_BOUNDS.oldFerryHalfW,
      ZONE_BOUNDS.longchengPierS - ZONE_BOUNDS.longchengHalfW,
    ],
    [ZONE_BOUNDS.longchengPierS + ZONE_BOUNDS.longchengHalfW, L],
  ];

  for (const [sA, sB] of balustradeRuns) {
    // 仅在折点和顺坡端点分段，保证 pushLotusBalustrade 均匀布柱
    const breaks = [];
    if (sA < rampLen && sB > rampLen) breaks.push(rampLen);
    if (sA < L - rampLen && sB > L - rampLen) breaks.push(L - rampLen);
    for (const c of spline.cumLen) {
      if (c > sA + 0.25 && c < sB - 0.25) breaks.push(c);
    }
    const ptsS = [sA, ...breaks.sort((a, b) => a - b), sB];
    const pts3 = ptsS.map((s) => {
      const [px, pz] = spline.offsetPoint(s, -0.17);
      return [px, promY(s), pz];
    });
    pushLotusBalustrade(stoneLightCol, pts3, 0, {
      height: 0.94,
      postSpacing: 2.8,
      postWidth: 0.24,
      railThickness: 0.16,
      panelThickness: 0.10,
      plinthHeight: 0.16,
      finialCollector: ridgeWhiteCol,
    });
  }

  // 南北端头石衔接口（0.00m 严密锁合 Stage-1 通用白栏杆顶梁 y=-1.02m）
  for (const sEnd of [0, L]) {
    const p = spline.sampleAtS(sEnd);
    const [ex, ez] = spline.offsetPoint(sEnd, -0.17);
    stoneLightCol.pushBox(ex, stage1CopY + 0.85, ez, 0.24, 0.18, 0.30, p.yaw);
  }

  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'PromenadeCopingAndBalustrade');
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'PromenadeWarmPaving', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, greyBrickCol, 'ybGreyBrick', materialLib, 'SeawallGravityMasonry', {
    softEdges: true,
    edgeAngle: 34,
  });
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'BalustradeLotusFinials', {
    softEdges: true,
    edgeAngle: 36,
  });

  return group;
}

// ── 5. 子组 2：中轴·窑埠古渡口主码头（三券拱挑台 + 飞檐牌坊 + 浮码头 + 3 艘乌篷船） ──

/** 压入一艘停泊于 waterY 的纯 3D 柳江传统乌篷木船（实心翘头船身 + 拱形乌篷 + 船桨 + 缆绳） */
function pushWupengBoat(cols, cx, cz, yaw, waterY, bollardPos3 = null) {
  const { timberDarkCol, woodCol, tileDarkCol, timberRedCol, lanternCol, goldCol } = cols;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  // 局部坐标系：+Z 沿船艏方向，+X 沿右舷方向
  const pt = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    waterY + ly,
    cz - lx * sinY + lz * cosY,
  ];
  const dir = (lx, ly, lz) => [lx * cosY + lz * sinY, ly, -lx * sinY + lz * cosY];

  // 7 个纵向船体肋位站（总长 7.4m，宽 1.84m，龙骨吃水 -0.32m，船艏/船艉优雅上翘至 +0.76m）
  const stations = [
    { z: -3.70, wBot: 0.14, wTop: 0.28, yBot: 0.18, yTop: 0.72 },
    { z: -2.85, wBot: 0.44, wTop: 0.70, yBot: -0.22, yTop: 0.48 },
    { z: -1.55, wBot: 0.66, wTop: 0.92, yBot: -0.32, yTop: 0.40 },
    { z: 0.0, wBot: 0.70, wTop: 0.94, yBot: -0.34, yTop: 0.38 },
    { z: 1.55, wBot: 0.66, wTop: 0.92, yBot: -0.32, yTop: 0.40 },
    { z: 2.85, wBot: 0.42, wTop: 0.68, yBot: -0.22, yTop: 0.50 },
    { z: 3.70, wBot: 0.12, wTop: 0.24, yBot: 0.22, yTop: 0.78 },
  ];

  // 1) 实心封闭外船壳 + 内舱地板与加厚舷墙（零单面纸片！）
  const hullThick = 0.08;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    // 外壳左/右舷与船底
    const aLB = pt(-a.wBot, a.yBot, a.z);
    const aRB = pt(a.wBot, a.yBot, a.z);
    const aLT = pt(-a.wTop, a.yTop, a.z);
    const aRT = pt(a.wTop, a.yTop, a.z);
    const bLB = pt(-b.wBot, b.yBot, b.z);
    const bRB = pt(b.wBot, b.yBot, b.z);
    const bLT = pt(-b.wTop, b.yTop, b.z);
    const bRT = pt(b.wTop, b.yTop, b.z);

    // 船底外侧
    timberDarkCol.pushQuad(aLB, bLB, bRB, aRB, [0, -1, 0]);
    // 左右外舷板
    timberDarkCol.pushQuad(aLB, aLT, bLT, bLB, dir(-1, -0.2, 0));
    timberDarkCol.pushQuad(aRB, bRB, bRT, aRT, dir(1, -0.2, 0));

    // 舷墙加厚顶边与内壁（形成真正可看到的实心木船舱！）
    const aLTIn = pt(-(a.wTop - hullThick), a.yTop, a.z);
    const aRTIn = pt(a.wTop - hullThick, a.yTop, a.z);
    const bLTIn = pt(-(b.wTop - hullThick), b.yTop, b.z);
    const bRTIn = pt(b.wTop - hullThick, b.yTop, b.z);

    const yDeckA = Math.max(a.yBot + 0.16, 0.06);
    const yDeckB = Math.max(b.yBot + 0.16, 0.06);
    const aLDeck = pt(-(a.wBot * 0.88), yDeckA, a.z);
    const aRDeck = pt(a.wBot * 0.88, yDeckA, a.z);
    const bLDeck = pt(-(b.wBot * 0.88), yDeckB, b.z);
    const bRDeck = pt(b.wBot * 0.88, yDeckB, b.z);

    // 舷边木压条顶面
    timberDarkCol.pushQuad(aLT, aLTIn, bLTIn, bLT, [0, 1, 0]);
    timberDarkCol.pushQuad(aRTIn, aRT, bRT, bRTIn, [0, 1, 0]);
    // 内舷侧壁
    woodCol.pushQuad(aLTIn, aLDeck, bLDeck, bLTIn, dir(1, 0.15, 0));
    woodCol.pushQuad(aRDeck, aRTIn, bRTIn, bRDeck, dir(-1, 0.15, 0));
    // 船舱木地板
    woodCol.pushQuad(aLDeck, aRDeck, bRDeck, bLDeck, [0, 1, 0]);
  }

  // 船艏与船艉实心封闭封板
  const sStern = stations[0];
  timberDarkCol.pushQuad(
    pt(-sStern.wBot, sStern.yBot, sStern.z),
    pt(sStern.wBot, sStern.yBot, sStern.z),
    pt(sStern.wTop, sStern.yTop, sStern.z),
    pt(-sStern.wTop, sStern.yTop, sStern.z),
    dir(0, 0, -1)
  );
  const sBow = stations[stations.length - 1];
  timberDarkCol.pushQuad(
    pt(sBow.wBot, sBow.yBot, sBow.z),
    pt(-sBow.wBot, sBow.yBot, sBow.z),
    pt(-sBow.wTop, sBow.yTop, sBow.z),
    pt(sBow.wTop, sBow.yTop, sBow.z),
    dir(0, 0, 1)
  );

  // 船舱坐凳横板（艏/中/艉三块实木舱板）
  for (const bz of [-2.15, 0.0, 2.25]) {
    const bw = bz === 0 ? 1.56 : 1.18;
    const pSeat = pt(0, 0.25, bz);
    woodCol.pushBox(pSeat[0], pSeat[1], pSeat[2], bw, 0.07, 0.36, yaw);
  }

  // 2) 拱形竹篾乌篷顶（3 节叠瓦式半圆拱壳，实心厚度 0.075m，内外双面封闭）
  const canopySections = [
    { z0: -1.55, z1: -0.48, r: 0.90, archH: 0.92 },
    { z0: -0.54, z1: 0.56, r: 0.95, archH: 0.98 },
    { z0: 0.50, z1: 1.52, r: 0.89, archH: 0.90 },
  ];
  const archSegs = 10;
  const canopyT = 0.075;
  const springY = 0.38;

  for (const sec of canopySections) {
    const out0 = [];
    const out1 = [];
    const in0 = [];
    const in1 = [];
    for (let k = 0; k <= archSegs; k++) {
      const ang = (k / archSegs) * Math.PI; // 0 (右舷) -> PI (左舷)
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      out0.push(pt(ca * sec.r, springY + sa * sec.archH, sec.z0));
      out1.push(pt(ca * sec.r, springY + sa * sec.archH, sec.z1));
      const rIn = sec.r - canopyT;
      const hIn = sec.archH - canopyT;
      in0.push(pt(ca * rIn, springY + sa * hIn, sec.z0));
      in1.push(pt(ca * rIn, springY + sa * hIn, sec.z1));
    }

    for (let k = 0; k < archSegs; k++) {
      const angMid = ((k + 0.5) / archSegs) * Math.PI;
      const nOut = dir(Math.cos(angMid), Math.sin(angMid), 0);
      const nIn = dir(-Math.cos(angMid), -Math.sin(angMid), 0);
      // 乌篷外拱面
      tileDarkCol.pushQuad(out0[k], out1[k], out1[k + 1], out0[k + 1], nOut);
      // 乌篷内竹篾实心拱底
      woodCol.pushQuad(in0[k], in0[k + 1], in1[k + 1], in1[k], nIn);
      // 前后端弧形封厚边
      tileDarkCol.pushQuad(in0[k], out0[k], out0[k + 1], in0[k + 1], dir(0, 0, -1));
      tileDarkCol.pushQuad(out1[k], in1[k], in1[k + 1], out1[k + 1], dir(0, 0, 1));
    }
    // 左右篷脚底封边
    tileDarkCol.pushQuad(in0[0], in1[0], out1[0], out0[0], [0, -1, 0]);
    tileDarkCol.pushQuad(out0[archSegs], out1[archSegs], in1[archSegs], in0[archSegs], [0, -1, 0]);
  }

  // 3) 船艉实木摇橹（船桨）+ 船艏小挂灯杆与朱红小灯笼
  const oarHandle = pt(0.32, 0.72, -1.95);
  const oarBladeTip = pt(0.86, 0.06, -4.35);
  timberRedCol.pushTube(oarHandle, oarBladeTip, 0.032, 6);
  const bladeMid = pt(0.76, 0.18, -3.90);
  woodCol.pushOrientedBox(bladeMid[0], bladeMid[1], bladeMid[2], 0.18, 0.035, 0.92, -0.26, yaw - 0.21, 0.15);

  // 船艏挂灯小弯竿 + 红灯笼
  const bowBase = pt(0, 0.62, 3.35);
  const bowPoleTip = pt(0, 1.56, 3.55);
  timberDarkCol.pushTube(bowBase, bowPoleTip, 0.028, 6);
  pushHangingLantern(lanternCol, goldCol, timberDarkCol, bowPoleTip[0], bowPoleTip[1], bowPoleTip[2], 0.58);

  // 系船缆绳连至浮码头石系缆桩
  if (bollardPos3) {
    const bowTie = pt(0, 0.72, 3.45);
    const midSag = [
      (bowTie[0] + bollardPos3[0]) * 0.5,
      Math.min(bowTie[1], bollardPos3[1]) - 0.22,
      (bowTie[2] + bollardPos3[2]) * 0.5,
    ];
    woodCol.pushPolylineTube([bowTie, midSag, bollardPos3], 0.026, 6);
  }
}

function buildOldFerryPierAndBoats(spline, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuOldFerryPierAndBoats';

  const { quayY, waterY, quayBaseY } = datums;
  const f = makeShoreFrame(spline, ZONE_BOUNDS.oldFerryS);

  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const greyBrickCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const tileDarkCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();

  const pierW = 34.0;
  const pierHalfW = pierW * 0.5; // 17.0m
  const pierD = 9.0; // v ∈ [0, 9.0]
  const archTopY = quayY - 0.42;
  const baseH = archTopY - quayBaseY;

  // ── A. 34m × 9m 实心三券拱石砌临江挑台（深插 -5.80m，绝不露底） ──
  // 1) 顶层厚实挑台面板（两色石材拼接，零 Z-fighting）
  f.box(stoneLightCol, 0, quayY - 0.21, pierD * 0.5, pierW, 0.42, pierD);
  // 挑台中央暖石拼花广场（微嵌独立分区，表面略高于基底 1.2cm 做石材框线）
  f.box(stoneWarmCol, 0, quayY + 0.008, pierD * 0.5, pierW - 2.6, 0.016, pierD - 2.0);
  // 中轴迎客御道浅米条石
  f.box(stoneLightCol, 0, quayY + 0.018, pierD * 0.5, 4.6, 0.014, pierD - 0.8);

  // 2) 后部实心承重核心墙体（v ∈ [-0.6, 7.2]，直插 -5.80m，构成三座深凹券拱的实心背墙）
  f.box(greyBrickCol, 0, quayBaseY + baseH * 0.5, 3.3, pierW - 0.2, baseH, 7.8);

  // 3) 临江侧 4 座实心石墩 + 尖首分水护墩（v ∈ [7.2, 9.0]，深插 -5.80m）
  const pierPillarUs = [
    { u: -15.2, w: 3.6 },
    { u: -5.4, w: 2.8 },
    { u: 5.4, w: 2.8 },
    { u: 15.2, w: 3.6 },
  ];
  for (const pp of pierPillarUs) {
    f.box(stoneWarmCol, pp.u, quayBaseY + baseH * 0.5, 8.1, pp.w, baseH, 1.85);
    // 分水三角尖墩（朝江突出 0.65m）
    const prowRing = [
      f.pt2(pp.u - pp.w * 0.42, 9.0),
      f.pt2(pp.u, 9.65),
      f.pt2(pp.u + pp.w * 0.42, 9.0),
    ];
    stoneLightCol.pushExtrudedPolygon(prowRing, quayBaseY, quayY - 0.95);
    // 墩身横石腰线
    f.box(stoneLightCol, pp.u, waterY + 0.52, 8.2, pp.w + 0.18, 0.24, 2.05);
  }

  // 4) 三座实心 3D 券拱（左 u=-10.3 跨 6.2m、中 u=0 跨 8.0m、右 u=+10.3 跨 6.2m）
  const arches = [
    { u: -10.3, span: 6.2, springY: waterY + 0.65, rise: 1.55 },
    { u: 0.0, span: 8.0, springY: waterY + 0.55, rise: 1.75 },
    { u: 10.3, span: 6.2, springY: waterY + 0.65, rise: 1.55 },
  ];
  const archDepth = 1.85;
  const vFront = 9.0;
  const vBack = 9.0 - archDepth;

  for (const ar of arches) {
    const segs = 12;
    const halfSpan = ar.span * 0.5;
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI;
      const a1 = ((k + 1) / segs) * Math.PI;
      const u0 = ar.u - Math.cos(a0) * halfSpan;
      const u1 = ar.u - Math.cos(a1) * halfSpan;
      const y0 = ar.springY + Math.sin(a0) * ar.rise;
      const y1 = ar.springY + Math.sin(a1) * ar.rise;

      // 拱腹上方实心拱肩砌体（精确填充至 archTopY，零缝隙）
      const pF0 = f.pt3(u0, y0, vFront);
      const pF1 = f.pt3(u1, y1, vFront);
      const pFT1 = f.pt3(u1, archTopY, vFront);
      const pFT0 = f.pt3(u0, archTopY, vFront);
      const pB0 = f.pt3(u0, y0, vBack);
      const pB1 = f.pt3(u1, y1, vBack);
      const pBT1 = f.pt3(u1, archTopY, vBack);
      const pBT0 = f.pt3(u0, archTopY, vBack);

      const outN = [f.wx, 0, f.wz];
      // 前拱肩立面
      greyBrickCol.pushQuad(pF0, pF1, pFT1, pFT0, outN);
      // 拱顶内腹弧面（从江面仰视清晰立体）
      const angM = (a0 + a1) * 0.5;
      const intradosN = [
        f.tx * Math.cos(angM),
        -Math.sin(angM),
        f.tz * Math.cos(angM),
      ];
      stoneWarmCol.pushQuad(pF0, pB0, pB1, pF1, intradosN);
      // 顶部连接封闭
      greyBrickCol.pushQuad(pFT0, pFT1, pBT1, pBT0, [0, 1, 0]);

      // 外露石砌拱券石（Voussoir 立体凸缘）
      const uMid = (u0 + u1) * 0.5;
      const yMid = (y0 + y1) * 0.5;
      const vLen = Math.hypot(u1 - u0, y1 - y0);
      const pV0 = f.pt3(u0, y0 + 0.14, vFront + 0.08);
      const pV1 = f.pt3(u1, y1 + 0.14, vFront + 0.08);
      stoneLightCol.pushStrut(pV0, pV1, 0.24, Math.max(0.28, vLen * 0.35));
      if (k === Math.floor(segs / 2)) {
        // 拱顶石 Keystone
        f.box(stoneLightCol, uMid, yMid + 0.22, vFront + 0.12, 0.56, 0.52, 0.28);
      }
    }
  }

  // 5) 挑台三侧莲花望柱雕石栏杆（中央 u ∈ [-7.2, +7.2] 精准留口下接亲水大石阶）
  const balRuns = [
    [f.pt3(-pierHalfW + 0.18, quayY, 0.17), f.pt3(-pierHalfW + 0.18, quayY, pierD - 0.18), f.pt3(-7.2, quayY, pierD - 0.18)],
    [f.pt3(7.2, quayY, pierD - 0.18), f.pt3(pierHalfW - 0.18, quayY, pierD - 0.18), f.pt3(pierHalfW - 0.18, quayY, 0.17)],
  ];
  for (const run of balRuns) {
    pushLotusBalustrade(stoneLightCol, run, 0, {
      height: 0.94,
      postSpacing: 2.6,
      postWidth: 0.24,
      finialCollector: ridgeWhiteCol,
    });
  }

  // ── B. 四柱青瓦「窑埠古渡」纯 3D 飞檐木牌坊（v = 1.6m，玩家可从中央 5.2m 宽主间穿行） ──
  const pfV = 1.6;
  const colUs = [-5.4, -2.6, 2.6, 5.4];
  const colHInner = 5.85;
  const colHOuter = 4.65;

  for (let i = 0; i < colUs.length; i++) {
    const cu = colUs[i];
    const isInner = Math.abs(cu) < 3.5;
    const ch = isInner ? colHInner : colHOuter;
    const rCol = isInner ? 0.26 : 0.22;

    // 雕石抱鼓基座（防风稳固）
    f.box(stoneLightCol, cu, quayY + 0.18, pfV, 0.96, 0.36, 1.35);
    f.box(stoneWarmCol, cu, quayY + 0.58, pfV, 0.62, 0.52, 1.15);
    // 前后一对夹柱石鼓
    for (const sv of [-0.52, 0.52]) {
      f.box(stoneLightCol, cu, quayY + 0.62, pfV + sv, 0.34, 0.66, 0.36);
    }

    // 朱红实木圆柱通天柱
    f.cyl(timberRedCol, cu, quayY + 0.34, pfV, rCol, rCol * 0.94, ch, 12);
    // 柱头金色套环
    f.cyl(goldCol, cu, quayY + ch + 0.18, pfV, rCol * 1.12, rCol * 1.12, 0.16, 12);
  }

  // 主间与边间横梁额枋 + 3D 花格栏板 + 斗拱托架
  // 主间上/下额枋（净空高达 4.45m，玩家穿行无压迫感）
  f.box(timberDarkCol, 0, quayY + 4.58, pfV, 5.4, 0.34, 0.38);
  f.box(timberRedCol, 0, quayY + 5.26, pfV, 5.4, 0.28, 0.34);
  // 主间花格镂空式实心雕框（中间留出纯 3D 匾额位）
  for (const gu of [-2.05, -1.55, 1.55, 2.05]) {
    f.box(goldCol, gu, quayY + 4.92, pfV, 0.10, 0.42, 0.16);
  }
  // 边间（左/右）双层横枋与雀替花格
  for (const side of [-1, 1]) {
    const bu = side * 4.0;
    f.box(timberDarkCol, bu, quayY + 3.72, pfV, 2.8, 0.28, 0.32);
    f.box(timberRedCol, bu, quayY + 4.26, pfV, 2.8, 0.24, 0.28);
    f.box(goldCol, bu, quayY + 3.99, pfV, 2.1, 0.26, 0.14);
    for (const qu of [-0.95, 0.95]) {
      f.box(timberRedCol, bu + qu, quayY + 3.45, pfV, 0.42, 0.28, 0.22);
    }
  }

  // 牌坊斗拱排托（沿主间与边间檐下）
  for (const du of [-4.6, -4.0, -3.4, -1.8, -0.9, 0.0, 0.9, 1.8, 3.4, 4.0, 4.6]) {
    const isMain = Math.abs(du) < 2.4;
    const dy = quayY + (isMain ? 5.56 : 4.50);
    f.box(timberRedCol, du, dy, pfV, 0.24, 0.22, 0.72);
    f.box(goldCol, du, dy + 0.14, pfV, 0.34, 0.10, 0.88);
  }

  // 牌坊三座实心双坡青瓦顶（主楼高脊 + 左右边楼低脊，100% 实心封闭双面！）
  const [pfCx, pfCz] = f.pt2(0, pfV);
  pushSolidGableRoof(tileDarkCol, pfCx, pfCz, 2.35, 5.9, quayY + 5.72, 1.48, f.yaw, {
    ridgeAxis: 'z',
    overhangX: 0.48,
    overhangZ: 0.42,
    thickness: 0.22,
    ridgeCollector: ridgeWhiteCol,
    ridgeHeight: 0.24,
    ridgeWidth: 0.26,
  });
  // 主脊两端翘尾吻兽（金色 3D 几何饰件）
  for (const eu of [-3.35, 3.35]) {
    f.box(goldCol, eu, quayY + 7.58, pfV, 0.26, 0.42, 0.24);
  }

  for (const side of [-1, 1]) {
    const [scx, scz] = f.pt2(side * 4.15, pfV);
    pushSolidGableRoof(tileDarkCol, scx, scz, 1.95, 3.1, quayY + 4.62, 1.05, f.yaw, {
      ridgeAxis: 'z',
      overhangX: 0.40,
      overhangZ: 0.34,
      thickness: 0.20,
      ridgeCollector: ridgeWhiteCol,
      ridgeHeight: 0.20,
      ridgeWidth: 0.22,
    });
  }

  // 纯 3D 金色匾额框（零照片贴图！朝江与朝陆双面皆有精致立体框线与几何浮雕笔画）
  f.box(timberDarkCol, 0, quayY + 5.05, pfV, 2.65, 0.88, 0.26);
  // 外金框四边
  f.box(goldCol, 0, quayY + 5.47, pfV, 2.82, 0.10, 0.36);
  f.box(goldCol, 0, quayY + 4.63, pfV, 2.82, 0.10, 0.36);
  f.box(goldCol, -1.36, quayY + 5.05, pfV, 0.10, 0.94, 0.36);
  f.box(goldCol, 1.36, quayY + 5.05, pfV, 0.10, 0.94, 0.36);
  // 匾面四方 3D 立体篆印块（象征「窑·埠·古·渡」四字立体浮雕）
  for (const cu of [-0.84, -0.28, 0.28, 0.84]) {
    for (const faceV of [-0.15, 0.15]) {
      f.box(goldCol, cu, quayY + 5.16, pfV + faceV, 0.32, 0.08, 0.05);
      f.box(goldCol, cu, quayY + 5.02, pfV + faceV, 0.26, 0.07, 0.05);
      f.box(goldCol, cu, quayY + 4.88, pfV + faceV, 0.34, 0.08, 0.05);
      f.box(goldCol, cu, quayY + 5.02, pfV + faceV, 0.07, 0.34, 0.05);
    }
  }
  // 牌坊檐下挂 4 盏大红宫灯
  for (const lu of [-4.0, -1.75, 1.75, 4.0]) {
    const isMain = Math.abs(lu) < 2.2;
    const [lx, lz] = f.pt2(lu, pfV);
    pushHangingLantern(
      lanternCol,
      goldCol,
      timberDarkCol,
      lx,
      quayY + (isMain ? 4.44 : 3.60),
      lz,
      isMain ? 1.15 : 0.95
    );
  }

  // ── C. 宽阔亲水大石阶 + 近水石砌平台 (-4.55m) + 10m 实心木桩浮码头 ──
  const lowerY = -4.55;
  const stairStartV = pierD; // 9.0m
  const stairEndV = 15.0; // 6.0m 水平进深，17 级宽阔石阶
  const stairWidth = 14.0;

  buildStairFlight(stoneLightCol, {
    start: f.pt2(0, stairStartV),
    end: f.pt2(0, stairEndV),
    y0: quayY,
    y1: lowerY,
    width: stairWidth,
    stepCount: 17,
    solidBase: true,
    baseY: quayBaseY,
    cheekWidth: 0.65,
    cheekHeight: 0.26,
  });

  // 阶梯两侧倾斜莲花石栏杆（从挑台顺阶而下至近水平台）
  for (const side of [-1, 1]) {
    const su = side * (stairWidth * 0.5 + 0.32);
    pushSlopedStoneBalustrade(
      stoneLightCol,
      ridgeWhiteCol,
      f.pt3(su, quayY + 0.22, stairStartV),
      f.pt3(su, lowerY + 0.22, stairEndV),
      { height: 0.90, postSpacing: 3.0 }
    );
  }

  // 近水石砌大平台（v ∈ [15.0, 19.2]，宽 16.0m，顶面 -4.55m，实心基座深插 -5.80m）
  const landV0 = 15.0;
  const landV1 = 19.2;
  const landMidV = (landV0 + landV1) * 0.5;
  const landH = lowerY - quayBaseY;
  f.box(stoneWarmCol, 0, quayBaseY + landH * 0.5, landMidV, 16.0, landH, landV1 - landV0);
  // 近水平台外圈浅石压边
  f.box(stoneLightCol, 0, lowerY - 0.08, landV1 - 0.32, 16.2, 0.20, 0.64);
  for (const side of [-1, 1]) {
    f.box(stoneLightCol, side * 7.72, lowerY - 0.08, landMidV, 0.60, 0.20, landV1 - landV0 + 0.1);
  }

  // 探出江面 10m 的实心木桩栈道浮码头（v ∈ [19.2, 29.2]，宽 6.4m，甲板顶 -4.55m）
  const jettyV0 = 19.2;
  const jettyV1 = 29.2;
  const jettyW = 6.4;
  const jettyHalfW = jettyW * 0.5;
  const pileBaseY = waterY - 1.2; // -6.20m 深插河底！
  const deckBotY = lowerY - 0.24;

  // 1) 实心防腐木排桩（6 排 × 3 根 = 18 根粗壮木桩深插 -6.20m）+ 横梁 + 纵托梁
  for (let i = 0; i < 6; i++) {
    const pv = mix(jettyV0 + 0.65, jettyV1 - 0.65, i / 5);
    for (const pu of [-jettyHalfW + 0.52, 0, jettyHalfW - 0.52]) {
      f.cyl(timberDarkCol, pu, pileBaseY, pv, 0.21, 0.19, deckBotY - pileBaseY + 0.05, 10);
    }
    // 桩顶实心横梁
    f.box(timberDarkCol, 0, deckBotY - 0.14, pv, jettyW - 0.25, 0.24, 0.28);
  }
  for (const su of [-jettyHalfW + 0.52, 0, jettyHalfW - 0.52]) {
    f.box(timberDarkCol, su, deckBotY - 0.04, (jettyV0 + jettyV1) * 0.5, 0.24, 0.20, jettyV1 - jettyV0 - 0.2);
  }

  // 2) 实心防腐木甲板（厚 0.24m，底面全封闭）+ 两侧木缘条 + 踏板肌理
  f.box(woodCol, 0, lowerY - 0.12, (jettyV0 + jettyV1) * 0.5, jettyW, 0.24, jettyV1 - jettyV0);
  for (const side of [-1, 1]) {
    f.box(timberDarkCol, side * (jettyHalfW - 0.12), lowerY + 0.04, (jettyV0 + jettyV1) * 0.5, 0.24, 0.12, jettyV1 - jettyV0);
  }
  // 端头收口实木护舷横木
  f.box(timberDarkCol, 0, lowerY - 0.08, jettyV1 + 0.08, jettyW + 0.20, 0.34, 0.20);

  // 3) 6 座雕石系缆桩 + 端头与入口安全木桩绳栏（两侧中段留登船口）
  const bollardPos = [];
  for (const bv of [21.2, 24.8, 28.2]) {
    for (const side of [-1, 1]) {
      const bu = side * (jettyHalfW - 0.34);
      f.cyl(stoneLightCol, bu, lowerY, bv, 0.22, 0.17, 0.48, 8);
      f.cyl(stoneWarmCol, bu, lowerY + 0.48, bv, 0.23, 0.19, 0.12, 8);
      bollardPos.push({ side, bv, pt3: f.pt3(bu, lowerY + 0.38, bv) });
    }
  }

  // 浮码头前端双盏临江木柱宫灯标桩
  for (const side of [-1, 1]) {
    const lu = side * (jettyHalfW - 0.42);
    const lv = jettyV1 - 0.45;
    f.box(stoneLightCol, lu, lowerY + 0.22, lv, 0.42, 0.44, 0.42);
    f.cyl(timberDarkCol, lu, lowerY + 0.42, lv, 0.10, 0.085, 2.75, 8);
    const [lx, lz] = f.pt2(lu, lv);
    pushSolidUpturnedRoof(tileDarkCol, lx, lz, 0.85, 0.85, lowerY + 3.12, 0, 0, 0.45, f.yaw, {
      sides: 4,
      cornerLift: 0.12,
      thickness: 0.08,
      curveSteps: 2,
      edgeSubdiv: 2,
    });
    pushHangingLantern(lanternCol, goldCol, timberDarkCol, lx, lowerY + 3.08, lz, 0.72);
  }

  // 码头前端安全木柱绳栏
  const ropePostsU = [-jettyHalfW + 0.42, -1.4, 0, 1.4, jettyHalfW - 0.42];
  for (let i = 0; i < ropePostsU.length; i++) {
    const ru = ropePostsU[i];
    if (Math.abs(ru) < jettyHalfW - 0.6) {
      f.cyl(timberDarkCol, ru, lowerY, jettyV1 - 0.28, 0.065, 0.06, 0.92, 6);
      f.cyl(goldCol, ru, lowerY + 0.92, jettyV1 - 0.28, 0.075, 0.03, 0.08, 6);
    }
    if (i < ropePostsU.length - 1) {
      const pA = f.pt3(ru, lowerY + 0.80, jettyV1 - 0.28);
      const pB = f.pt3(ropePostsU[i + 1], lowerY + 0.80, jettyV1 - 0.28);
      const pM = [(pA[0] + pB[0]) * 0.5, lowerY + 0.66, (pA[2] + pB[2]) * 0.5];
      woodCol.pushPolylineTube([pA, pM, pB], 0.028, 6);
    }
  }

  // ── D. 3 艘精致纯 3D 柳江传统乌篷木船（稳泊于 waterY = -5.00m 江面！） ──
  const boatCols = { timberDarkCol, woodCol, tileDarkCol, timberRedCol, lanternCol, goldCol };
  const boatConfigs = [
    // 1 号船：停泊于浮码头北侧
    { u: -5.5, v: 24.6, yawOff: Math.PI * 0.5 + 0.10, bollard: bollardPos[2]?.pt3 },
    // 2 号船：停泊于浮码头南侧
    { u: 5.5, v: 23.8, yawOff: -Math.PI * 0.5 - 0.12, bollard: bollardPos[3]?.pt3 },
    // 3 号船：停泊于浮码头南外侧稍远江面
    { u: 10.6, v: 27.6, yawOff: -Math.PI * 0.5 + 0.36, bollard: bollardPos[5]?.pt3 },
  ];
  for (const bc of boatConfigs) {
    const [bx, bz] = f.pt2(bc.u, bc.v);
    pushWupengBoat(boatCols, bx, bz, f.yaw + bc.yawOff, waterY, bc.bollard);
  }

  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'OldFerryStoneTrimAndSteps');
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'OldFerryPiersAndPaving', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, greyBrickCol, 'ybGreyBrick', materialLib, 'OldFerryArchedMasonry');
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'OldFerryRoofRidgesAndFinials');
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'OldFerryPaifangAndBoatCanopy');
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'OldFerryPaifangRedTimber');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'OldFerryJettyPilesAndBoatHulls');
  flushCol(group, woodCol, 'fqWood', materialLib, 'OldFerryJettyDeckAndBoatInteriors', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, goldCol, 'ybGold', materialLib, 'OldFerryGoldPlaqueAndTrim');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'OldFerryLanterns', {
    softEdges: true,
    edgeAngle: 36,
  });

  return group;
}

// ── 6. 子组 3：北·盘古亲水大石阶 + 南·龙城观江八角挑台与重檐六角观江亭 ────────────

function buildNorthAndSouthPiers(spline, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuNorthAndSouthPiers';

  const { quayY, quayBaseY, waterY } = datums;

  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const greyBrickCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const tileDarkCol = createCollector();
  const factoryRedCol = createCollector();
  const plasterCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();

  // ── 0) 北段实心窑埠古渡浮码头栈桥（对标 arcgis-04 柳江东岸北段白船体+红顶浮码头趸船！） ──
  const fnp = makeShoreFrame(spline, ZONE_BOUNDS.northPontoonS);
  const pontoonDeckY = waterY + 0.54; // -4.46m，稳浮于柳江面 +0.54m
  const pontoonBotY = waterY - 0.88; // -5.88m，深吃水实心封闭绝不露底
  const pileDeepY = waterY - 1.25; // -6.25m

  // 1) 岸头实心石砌桥台（v ∈ [0, 3.0]，宽 6.8m，深插 quayBaseY=-5.80m）+ 入口石门柱
  const abutH = quayY - quayBaseY;
  fnp.box(greyBrickCol, 0, quayBaseY + abutH * 0.5, 1.5, 6.8, abutH, 3.05);
  fnp.box(stoneLightCol, 0, quayY - 0.14, 1.5, 7.0, 0.28, 3.15);
  for (const side of [-1, 1]) {
    const [px, pz] = fnp.pt2(side * 2.85, 0.35);
    pushLotusPost(stoneLightCol, goldCol, px, quayY, pz, 1.35, 0.38, fnp.yaw);
    // 桥台两侧石护栏收口至栈桥口
    pushLotusBalustrade(
      stoneLightCol,
      [fnp.pt3(side * 3.15, quayY, 0.2), fnp.pt3(side * 3.15, quayY, 2.85)],
      0,
      { height: 0.94, postSpacing: 2.6, finialCollector: ridgeWhiteCol }
    );
  }

  // 2) 实心钢木斜坡引桥栈道（v ∈ [2.9, 14.2]，宽 3.6m，从 quayY=-1.92m 顺坡直下 pontoonDeckY=-4.46m）
  const gwSteps = 14;
  const gwV0 = 2.9;
  const gwV1 = 14.2;
  const gwW = 3.6;
  const gwHalfW = gwW * 0.5;
  for (let i = 0; i < gwSteps; i++) {
    const t0 = i / gwSteps;
    const t1 = (i + 1) / gwSteps;
    const tm = (t0 + t1) * 0.5;
    const vm = mix(gwV0, gwV1, tm);
    const ym = mix(quayY, pontoonDeckY, tm);
    const stepD = (gwV1 - gwV0) / gwSteps + 0.08;
    // 防滑防腐木桥面 + 实心钢木托箱底梁
    fnp.box(woodCol, 0, ym - 0.08, vm, gwW - 0.32, 0.16, stepD);
    fnp.box(timberDarkCol, 0, ym - 0.28, vm, gwW, 0.24, stepD);
  }
  // 引桥中间水下承重排桩（深插 -6.25m）
  for (const pv of [6.5, 10.6]) {
    const pyTop = mix(quayY, pontoonDeckY, (pv - gwV0) / (gwV1 - gwV0)) - 0.28;
    for (const pu of [-gwHalfW + 0.3, gwHalfW - 0.3]) {
      fnp.cyl(timberDarkCol, pu, pileDeepY, pv, 0.22, 0.20, pyTop - pileDeepY + 0.12, 10);
    }
    fnp.box(timberDarkCol, 0, pyTop - 0.12, pv, gwW + 0.2, 0.26, 0.32);
  }
  // 引桥双侧斜坡桁架安全护栏（全实心封闭杆件）
  for (const side of [-1, 1]) {
    const ru = side * (gwHalfW - 0.10);
    const rA = fnp.pt3(ru, quayY, gwV0);
    const rB = fnp.pt3(ru, pontoonDeckY, gwV1);
    for (const hOff of [0.22, 0.62, 1.02]) {
      timberDarkCol.pushStrut(
        [rA[0], rA[1] + hOff, rA[2]],
        [rB[0], rB[1] + hOff, rB[2]],
        hOff > 0.9 ? 0.11 : 0.06,
        hOff > 0.9 ? 0.10 : 0.06
      );
    }
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const pv = mix(gwV0, gwV1, t);
      const py = mix(quayY, pontoonDeckY, t);
      fnp.box(stoneLightCol, ru, py + 0.52, pv, 0.10, 1.04, 0.10);
    }
  }

  // 3) 24m × 5.8m 实心顺江浮码头趸船（v ∈ [14.2, 20.0]，白钢船舷 + 深灰吃水体 + 木甲板 + 4 根深插定位桩）
  const pLen = 24.0;
  const pHalfLen = pLen * 0.5;
  const pV0 = 14.2;
  const pV1 = 20.0;
  const pVMid = (pV0 + pV1) * 0.5;
  const pW = pV1 - pV0;
  // 水下吃水实心船舱 (-5.88m -> -4.96m)
  fnp.box(greyBrickCol, 0, (pontoonBotY + waterY + 0.04) * 0.5, pVMid, pLen - 0.4, waterY + 0.04 - pontoonBotY, pW - 0.2);
  // 水上白色船舷实心壳体 (-4.96m -> -4.46m，对标 arcgis-04 醒目洁白船体轮廓)
  fnp.box(stoneLightCol, 0, (waterY + 0.04 + pontoonDeckY) * 0.5, pVMid, pLen, pontoonDeckY - (waterY + 0.04), pW);
  // 实心防腐木甲板顶面 (+0.04m 独立收边零闪面)
  fnp.box(woodCol, 0, pontoonDeckY + 0.03, pVMid, pLen - 1.2, 0.06, pW - 0.8);
  // 船艏/船艉实木防撞护舷与 4 根深插河底定位钢木群桩
  for (const side of [-1, 1]) {
    fnp.box(timberDarkCol, side * (pHalfLen + 0.10), pontoonDeckY - 0.22, pVMid, 0.22, 0.56, pW + 0.16);
    for (const pv of [pV0 + 0.55, pV1 - 0.55]) {
      fnp.cyl(timberDarkCol, side * (pHalfLen - 0.45), pileDeepY, pv, 0.26, 0.24, pontoonDeckY + 1.65 - pileDeepY, 10);
      fnp.cyl(goldCol, side * (pHalfLen - 0.45), pontoonDeckY + 1.65, pv, 0.28, 0.08, 0.18, 10);
    }
  }
  // 临江靠船侧防撞橡胶/深木护舷条 + 6 座系缆桩
  fnp.box(timberDarkCol, 0, pontoonDeckY - 0.20, pV1 + 0.10, pLen - 0.8, 0.26, 0.22);
  for (const bu of [-9.5, -4.5, 4.5, 9.5]) {
    fnp.cyl(stoneLightCol, bu, pontoonDeckY, pV1 - 0.34, 0.20, 0.16, 0.44, 8);
    fnp.cyl(stoneWarmCol, bu, pontoonDeckY + 0.44, pV1 - 0.34, 0.22, 0.18, 0.10, 8);
  }
  // 浮码头内侧（陆侧）安全护栏（引桥口 u ∈ [-2.0, +2.0] 留口通行）
  for (const [uA, uB] of [
    [-pHalfLen + 0.5, -2.0],
    [2.0, pHalfLen - 0.5],
  ]) {
    const r0 = fnp.pt3(uA, pontoonDeckY, pV0 + 0.24);
    const r1 = fnp.pt3(uB, pontoonDeckY, pV0 + 0.24);
    timberDarkCol.pushStrut([r0[0], r0[1] + 0.96, r0[2]], [r1[0], r1[1] + 0.96, r1[2]], 0.10, 0.10);
    timberDarkCol.pushStrut([r0[0], r0[1] + 0.50, r0[2]], [r1[0], r1[1] + 0.50, r1[2]], 0.06, 0.06);
    for (let k = 0; k <= 4; k++) {
      fnp.box(stoneLightCol, mix(uA, uB, k / 4), pontoonDeckY + 0.50, pV0 + 0.24, 0.10, 1.0, 0.10);
    }
  }

  // 4) 浮码头标志性红顶候船亭棚（对标 arcgis-04 顶视红/白双色浮码头，100% 实心双面封闭！）
  const shedLen = 15.2;
  const shedW = 3.8;
  const shedH = 3.25;
  const shedEaveY = pontoonDeckY + shedH;
  for (const su of [-7.2, -3.6, 0.0, 3.6, 7.2]) {
    for (const sv of [pVMid - shedW * 0.44, pVMid + shedW * 0.44]) {
      fnp.cyl(timberRedCol, su, pontoonDeckY + 0.05, sv, 0.14, 0.13, shedH - 0.05, 8);
    }
    fnp.box(timberDarkCol, su, shedEaveY - 0.14, pVMid, 0.18, 0.22, shedW - 0.1);
  }
  // 亭内候船实木双面长凳 + 实心封底吊顶 + 陶土红实心双坡屋顶
  for (const bu of [-5.2, 5.2]) {
    fnp.box(woodCol, bu, pontoonDeckY + 0.46, pVMid, 2.8, 0.08, 0.72);
    fnp.box(timberDarkCol, bu - 1.1, pontoonDeckY + 0.24, pVMid, 0.12, 0.42, 0.60);
    fnp.box(timberDarkCol, bu + 1.1, pontoonDeckY + 0.24, pVMid, 0.12, 0.42, 0.60);
  }
  fnp.box(timberDarkCol, 0, shedEaveY + 0.02, pVMid, shedLen + 0.3, 0.18, shedW + 0.2);
  const [shedCx, shedCz] = fnp.pt2(0, pVMid);
  pushSolidGableRoof(factoryRedCol, shedCx, shedCz, shedW, shedLen, shedEaveY + 0.08, 1.18, fnp.yaw, {
    ridgeAxis: 'z',
    overhangX: 0.42,
    overhangZ: 0.56,
    thickness: 0.20,
    ridgeCollector: ridgeWhiteCol,
    ridgeHeight: 0.20,
    ridgeWidth: 0.22,
  });
  for (const lu of [-5.4, 0, 5.4]) {
    const [lx, lz] = fnp.pt2(lu, pVMid);
    pushHangingLantern(lanternCol, goldCol, timberDarkCol, lx, shedEaveY - 0.12, lz, 0.82);
  }

  // ── 1) 北·盘古亲水石阶（28m 宽，对正盘古广场 Z ≈ -530，逐级下探至 -4.65m，深插 -5.80m） ──
  const fn = makeShoreFrame(spline, ZONE_BOUNDS.panguPierS);
  const panguW = 28.0;
  const panguHalfW = panguW * 0.5;
  const panguLowerY = -4.65;

  // 上部迎江石台（v ∈ [0, 2.2]，顶面 quayY=-1.92m，实心深插 -5.80m）
  const upperH = quayY - quayBaseY;
  fn.box(stoneWarmCol, 0, quayBaseY + upperH * 0.5, 1.1, panguW, upperH, 2.25);
  fn.box(stoneLightCol, 0, quayY - 0.08, 2.0, panguW + 0.1, 0.18, 0.50);

  // 宽 24.4m 亲水大石阶（v ∈ [2.2, 8.4]，17 级石阶直降 -4.65m，实心石基深插 -5.80m）
  const pStairW = 24.4;
  buildStairFlight(stoneLightCol, {
    start: fn.pt2(0, 2.2),
    end: fn.pt2(0, 8.4),
    y0: quayY,
    y1: panguLowerY,
    width: pStairW,
    stepCount: 17,
    solidBase: true,
    baseY: quayBaseY,
    cheekWidth: 0.9,
    cheekHeight: 0.24,
  });

  // 两侧加厚阶梯石墩挡墙（深插 -5.80m，外沿整齐收口）
  for (const side of [-1, 1]) {
    const cu = side * (panguHalfW - 0.9);
    const wingH = quayY - quayBaseY;
    fn.box(greyBrickCol, cu, quayBaseY + wingH * 0.5, 1.1, 1.8, wingH, 2.25);
    const lowWingH = panguLowerY - quayBaseY + 0.35;
    fn.box(stoneWarmCol, cu, quayBaseY + lowWingH * 0.5, 9.9, 1.8, lowWingH, 3.8);
    // 斜坡莲花石栏杆沿两侧阶梯顺降
    pushSlopedStoneBalustrade(
      stoneLightCol,
      ridgeWhiteCol,
      fn.pt3(side * (pStairW * 0.5 + 0.45), quayY + 0.20, 2.1),
      fn.pt3(side * (pStairW * 0.5 + 0.45), panguLowerY + 0.20, 8.45),
      { height: 0.90, postSpacing: 3.1 }
    );
    // 顶部望柱灯墩（强化盘古码头轴线仪式感）
    const [px, pz] = fn.pt2(side * (pStairW * 0.5 + 0.95), 0.35);
    pushLotusPost(stoneLightCol, goldCol, px, quayY, pz, 1.32, 0.38, fn.yaw);
  }

  // 下部宽阔亲水石平台（v ∈ [8.4, 11.8]，宽 28m，顶面 -4.65m，深插 -5.80m）
  const pLowH = panguLowerY - quayBaseY;
  fn.box(stoneWarmCol, 0, quayBaseY + pLowH * 0.5, 10.1, panguW, pLowH, 3.45);
  fn.box(stoneLightCol, 0, panguLowerY - 0.08, 11.55, panguW + 0.16, 0.22, 0.58);
  // 近水石砌休坐长墩（3 组低矮石凳供游客临水观江）
  for (const bu of [-8.2, 0, 8.2]) {
    fn.box(stoneLightCol, bu, panguLowerY + 0.22, 10.7, 3.4, 0.44, 0.62);
  }

  // ── 2) 南·龙城八角观江挑台 + 亲水石阶 + 重檐六角观江亭（对正龙城阁西轴 Z ≈ -337） ──
  const fs = makeShoreFrame(spline, ZONE_BOUNDS.longchengPierS);
  const lcHalfW = ZONE_BOUNDS.longchengHalfW; // 15.0m (总宽 30m)
  const lcProjV = 11.6; // 挑台临江前缘探出 11.6m
  const lcLowerY = -4.60;

  // 八角形实心挑台（主体向江面切角外挑，深插 quayBaseY = -5.80m）
  const octRing = [
    fs.pt2(-lcHalfW, -0.4),
    fs.pt2(-lcHalfW, 3.6),
    fs.pt2(-7.8, lcProjV),
    fs.pt2(7.8, lcProjV),
    fs.pt2(lcHalfW, 3.6),
    fs.pt2(lcHalfW, -0.4),
  ];
  // 实心青砖石基主体（quayBaseY -> quayY - 0.36m）
  greyBrickCol.pushExtrudedPolygon(octRing, quayBaseY, quayY - 0.36);
  // 顶层浅米石材压顶大板（quayY - 0.36m -> quayY）
  stoneLightCol.pushExtrudedPolygon(octRing, quayY - 0.36, quayY);
  // 水上石腰线装饰圈
  const beltRing = [
    fs.pt2(-lcHalfW - 0.14, 0.2),
    fs.pt2(-lcHalfW - 0.14, 3.7),
    fs.pt2(-7.9, lcProjV + 0.16),
    fs.pt2(7.9, lcProjV + 0.16),
    fs.pt2(lcHalfW + 0.14, 3.7),
    fs.pt2(lcHalfW + 0.14, 0.2),
  ];
  stoneWarmCol.pushExtrudedPolygon(beltRing, waterY + 0.35, waterY + 0.62);

  // 挑台中央暖石八角广场拼花
  const octInnerRing = [
    fs.pt2(-lcHalfW + 1.5, 0.6),
    fs.pt2(-lcHalfW + 1.5, 3.3),
    fs.pt2(-7.1, lcProjV - 1.2),
    fs.pt2(7.1, lcProjV - 1.2),
    fs.pt2(lcHalfW - 1.5, 3.3),
    fs.pt2(lcHalfW - 1.5, 0.6),
  ];
  stoneWarmCol.pushExtrudedPolygon(octInnerRing, quayY - 0.02, quayY + 0.012);

  // 八角挑台外沿传统莲花望柱白石栏杆（两侧肩部预留 3.4m 亲水石阶下行口）
  const octBalFront = [
    fs.pt3(-lcHalfW + 0.32, quayY, 3.5),
    fs.pt3(-7.7, quayY, lcProjV - 0.26),
    fs.pt3(7.7, quayY, lcProjV - 0.26),
    fs.pt3(lcHalfW - 0.32, quayY, 3.5),
  ];
  pushLotusBalustrade(stoneLightCol, octBalFront, 0, {
    height: 0.94,
    postSpacing: 2.55,
    postWidth: 0.24,
    finialCollector: ridgeWhiteCol,
  });

  // 两侧亲水石阶（沿南北肩翼外贴下降至 -4.60m 亲水平台，深插 -5.80m）
  for (const side of [-1, 1]) {
    const stairU = side * (lcHalfW + 1.85);
    buildStairFlight(stoneLightCol, {
      start: fs.pt2(stairU, 1.6),
      end: fs.pt2(stairU, 7.6),
      y0: quayY,
      y1: lcLowerY,
      width: 3.4,
      stepCount: 16,
      solidBase: true,
      baseY: quayBaseY,
      cheekWidth: 0.32,
      cheekHeight: 0.22,
    });
    // 上连接肩台（联通漫步道与阶梯顶）
    const topH = quayY - quayBaseY;
    fs.box(stoneWarmCol, stairU, quayBaseY + topH * 0.5, 0.8, 3.8, topH, 1.8);
    // 下亲水小观江台（v ∈ [7.6, 10.6]，顶面 -4.60m，深插 -5.80m）
    const lowH = lcLowerY - quayBaseY;
    fs.box(stoneWarmCol, stairU, quayBaseY + lowH * 0.5, 9.1, 4.0, lowH, 3.0);
    fs.box(stoneLightCol, stairU, lcLowerY - 0.08, 10.38, 4.12, 0.20, 0.48);
    // 外侧斜坡莲花石栏杆
    pushSlopedStoneBalustrade(
      stoneLightCol,
      ridgeWhiteCol,
      fs.pt3(side * (lcHalfW + 3.65), quayY + 0.18, 1.5),
      fs.pt3(side * (lcHalfW + 3.65), lcLowerY + 0.18, 7.7),
      { height: 0.90, postSpacing: 3.1 }
    );
  }

  // ── 3) 重檐六角观江亭（中心位于八角挑台中央 u=0, v=6.0m，玩家可自由入亭坐望柳江！） ──
  const pavV = 6.0;
  const [pavCx, pavCz] = fs.pt2(0, pavV);
  const pavFloorY = quayY + 0.36; // 两级六角石台基
  const pavYaw = fs.yaw;
  const cosP = Math.cos(pavYaw);
  const sinP = Math.sin(pavYaw);
  const pavPt2 = (lx, lz) => [pavCx + lx * cosP + lz * sinP, pavCz - lx * sinP + lz * cosP];

  // 生成六角多边形顶点（+Y 俯视 CCW，与 pushSolidUpturnedRoof sides=6 startAng=PI/6 完全同相位！）
  const hexVerts = (radius) => {
    const out = [];
    const startAng = Math.PI / 6;
    for (let i = 0; i < 6; i++) {
      const ang = startAng - (i / 6) * Math.PI * 2;
      out.push(pavPt2(Math.cos(ang) * radius, Math.sin(ang) * radius));
    }
    return out;
  };

  // 两级实心六角白石台基（宽裕阶面，第一人称轻松迈步入亭）
  stoneLightCol.pushExtrudedPolygon(hexVerts(4.85), quayY - 0.08, quayY + 0.18);
  stoneLightCol.pushExtrudedPolygon(hexVerts(4.38), quayY + 0.16, pavFloorY);
  stoneWarmCol.pushExtrudedPolygon(hexVerts(3.82), pavFloorY - 0.01, pavFloorY + 0.012);

  // 六根朱红实心圆柱（分布于半径 3.55m 六角顶点）
  const colR = 3.55;
  const colH = 3.48;
  const colPts = hexVerts(colR);
  for (let i = 0; i < 6; i++) {
    const [cx, cz] = colPts[i];
    // 雕石柱础
    stoneLightCol.pushCylinder(cx, pavFloorY, cz, 0.32, 0.25, 0.28, 8);
    // 朱红圆柱
    timberRedCol.pushCylinder(cx, pavFloorY + 0.26, cz, 0.19, 0.175, colH - 0.26, 12);
    // 柱头金箍
    goldCol.pushCylinder(cx, pavFloorY + colH - 0.18, cz, 0.21, 0.21, 0.12, 12);
  }

  // 亭周额枋横梁、挂落雀替与可坐美人靠木凳（朝陆侧东面两间敞开供玩家直入，朝江四面设美人靠！）
  for (let i = 0; i < 6; i++) {
    const a = colPts[i];
    const b = colPts[(i + 1) % 6];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const segYaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);

    // 檐下双层额枋与雕花挂落（净空高 >= 2.80m，玩家进入畅通无阻）
    timberDarkCol.pushBox(mx, pavFloorY + colH - 0.12, mz, segLen, 0.26, 0.24, segYaw);
    timberRedCol.pushBox(mx, pavFloorY + colH - 0.44, mz, segLen - 0.18, 0.16, 0.16, segYaw);
    goldCol.pushBox(mx, pavFloorY + colH - 0.29, mz, segLen - 0.36, 0.14, 0.10, segYaw);

    // 外法向（远离亭心指向外侧）
    let outX = mx - pavCx;
    let outZ = mz - pavCz;
    const oLen = Math.hypot(outX, outZ) || 1;
    outX /= oLen;
    outZ /= oLen;

    // 判断是否朝陆侧（normalLand = (-fs.wx, -fs.wz)）：朝陆点积 > 0.35 的两面敞开入口
    const landDot = outX * -fs.wx + outZ * -fs.wz;
    if (landDot < 0.35) {
      // 略内缩避开柱身 0.24m
      const tPad = 0.24 / (segLen || 1);
      const p0 = [mix(a[0], b[0], tPad), mix(a[1], b[1], tPad)];
      const p1 = [mix(a[0], b[0], 1 - tPad), mix(a[1], b[1], 1 - tPad)];
      pushMeirenkaoBench(group, woodCol, timberRedCol, p0, p1, pavFloorY, outX, outZ);
    }
  }

  // 实心六角木构藻井吊顶（100% 封闭，亭内抬头绝不透空！）
  timberDarkCol.pushExtrudedPolygon(hexVerts(3.85), pavFloorY + colH - 0.16, pavFloorY + colH + 0.08);
  goldCol.pushCylinder(pavCx, pavFloorY + colH - 0.22, pavCz, 0.92, 0.68, 0.10, 6);

  // 下层重檐六角飞檐翘角青瓦顶（sides=6，100% 实心封闭双面）
  const lowerEaveY = pavFloorY + colH - 0.06;
  pushSolidUpturnedRoof(tileDarkCol, pavCx, pavCz, 9.6, 9.6, lowerEaveY, 4.9, 4.9, 1.62, pavYaw, {
    sides: 6,
    cornerLift: 0.62,
    cornerFlare: 0.36,
    thickness: 0.24,
    curveSteps: 3,
    edgeSubdiv: 4,
    capTop: true,
    ridgeCollector: ridgeWhiteCol,
    ridgeSize: 0.17,
  });

  // 重檐间六角明层灯笼鼓座（高 1.28m，朱红角柱 + 暖米粉墙 + 深木格栅窗）
  const drumBaseY = lowerEaveY + 1.62;
  const drumH = 1.28;
  plasterCol.pushExtrudedPolygon(hexVerts(2.26), drumBaseY, drumBaseY + drumH);
  const drumVerts = hexVerts(2.34);
  for (let i = 0; i < 6; i++) {
    const [dx, dz] = drumVerts[i];
    timberRedCol.pushCylinder(dx, drumBaseY, dz, 0.14, 0.14, drumH, 8);
    const dn = drumVerts[(i + 1) % 6];
    const mx = (dx + dn[0]) * 0.5;
    const mz = (dz + dn[1]) * 0.5;
    const wLen = Math.hypot(dn[0] - dx, dn[1] - dz);
    const wYaw = Math.atan2(-(dn[1] - dz), dn[0] - dx);
    timberDarkCol.pushBox(mx, drumBaseY + drumH * 0.52, mz, wLen * 0.66, 0.62, 0.16, wYaw);
  }

  // 上层攒尖六角飞檐翘角青瓦顶（topW=0 自动攒尖封顶）+ 3D 金色宝瓶刹顶
  const upperEaveY = drumBaseY + drumH - 0.08;
  const upperRoofH = 2.48;
  pushSolidUpturnedRoof(tileDarkCol, pavCx, pavCz, 6.5, 6.5, upperEaveY, 0, 0, upperRoofH, pavYaw, {
    sides: 6,
    cornerLift: 0.68,
    cornerFlare: 0.38,
    thickness: 0.22,
    curveSteps: 4,
    edgeSubdiv: 4,
    ridgeCollector: ridgeWhiteCol,
    ridgeSize: 0.16,
  });

  // 金顶宝刹（六角莲座 + 葫芦宝瓶 + 刹尖）
  const finialY = upperEaveY + upperRoofH + 0.20;
  goldCol.pushCylinder(pavCx, finialY, pavCz, 0.42, 0.32, 0.22, 6);
  goldCol.pushCylinder(pavCx, finialY + 0.22, pavCz, 0.28, 0.36, 0.32, 10);
  goldCol.pushCylinder(pavCx, finialY + 0.54, pavCz, 0.36, 0.14, 0.36, 10);
  goldCol.pushCylinder(pavCx, finialY + 0.90, pavCz, 0.22, 0.03, 0.62, 10);

  // 六角檐角下挂 6 盏朱红宫灯
  const lanternPts = hexVerts(4.05);
  for (const [lx, lz] of lanternPts) {
    pushHangingLantern(lanternCol, goldCol, timberDarkCol, lx, lowerEaveY + 0.12, lz, 0.92);
  }

  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'NorthSouthPiersStoneStepsAndTrim');
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'NorthSouthPiersWarmMasonry', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, greyBrickCol, 'ybGreyBrick', materialLib, 'NorthSouthPiersSubstructure');
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'HexPavilionRidgesAndFinials');
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'HexPavilionDoubleEaveRoofs');
  flushCol(group, factoryRedCol, 'ybFactoryRed', materialLib, 'NorthPontoonRedRoofCanopy');
  flushCol(group, plasterCol, 'ybPlaster', materialLib, 'HexPavilionClerestory');
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'HexPavilionColumnsAndRails');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'HexPavilionBeamsAndCeiling');
  flushCol(group, woodCol, 'fqWood', materialLib, 'HexPavilionMeirenkaoSeats', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, goldCol, 'ybGold', materialLib, 'HexPavilionGoldSpireAndTrim');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'HexPavilionLanterns', {
    softEdges: true,
    edgeAngle: 36,
  });

  return group;
}

// ── 7. 子组 4：68m 临江观江木构长廊（Z ∈ [-505, -440]，可第一人称全程穿行零透空） ──

function buildRiversideGallery(spline, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuRiversideGallery';

  const { quayY } = datums;
  const tileMidCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const stoneLightCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();

  const galCenterD = 3.50; // 距岸线陆侧 3.50m（dLand ∈ [1.40, 5.60]，宽 4.20m，外侧留足 1.4m 漫步观江带）
  const galW = 4.20;
  const galHalfW = galW * 0.5;
  const clearH = 3.65; // 净高 3.65m（屋檐顶约 3.85m，总高 ~5.1m）
  const eaveY = quayY + clearH;

  // 在岸线折点 s = 198.43 (998.7, -479.9) 处设一座方形「折角观江亭廊」，自然衔接南北两段直线长廊！
  const bendS = ZONE_BOUNDS.galleryBendS;
  const wings = [
    { s0: ZONE_BOUNDS.galleryS0, s1: bendS - 2.35 },
    { s0: bendS + 2.35, s1: ZONE_BOUNDS.galleryS1 },
  ];

  for (const wing of wings) {
    const segLen = wing.s1 - wing.s0;
    const bayCount = Math.max(4, Math.round(segLen / 3.4));
    const bayLen = segLen / bayCount;
    const sMid = (wing.s0 + wing.s1) * 0.5;
    const pMid = spline.sampleAtS(sMid);
    const [wCx, wCz] = spline.offsetPoint(sMid, galCenterD);

    // 1) 双排实心朱红木柱 + 石柱础 + 纵横大梁 + 顶部封底吊顶
    for (let i = 0; i <= bayCount; i++) {
      const si = wing.s0 + i * bayLen;
      const [rx, rz] = spline.offsetPoint(si, galCenterD - galHalfW + 0.16);
      const [lx, lz] = spline.offsetPoint(si, galCenterD + galHalfW - 0.16);

      for (const [px, pz] of [
        [rx, rz],
        [lx, lz],
      ]) {
        stoneLightCol.pushBox(px, quayY + 0.13, pz, 0.42, 0.26, 0.42, pMid.yaw);
        timberRedCol.pushCylinder(px, quayY + 0.24, pz, 0.165, 0.155, clearH - 0.24, 10);
        goldCol.pushCylinder(px, eaveY - 0.18, pz, 0.185, 0.185, 0.10, 10);
      }

      // 横向穿枋大梁（每排柱间）
      const [mx, mz] = spline.offsetPoint(si, galCenterD);
      timberDarkCol.pushBox(mx, eaveY - 0.18, mz, galW - 0.16, 0.26, 0.22, pMid.yaw);
      // 梁下花格挂落横条（高出地面 3.05m，1.7m 玩家穿行极通透）
      timberRedCol.pushBox(mx, eaveY - 0.52, mz, galW - 0.40, 0.14, 0.12, pMid.yaw);

      // 每开间设置临江侧美人靠木长椅（每 4 间留 1 间敞口通向临江石栏）与檐下红灯笼
      if (i < bayCount) {
        const sBayMid = si + bayLen * 0.5;
        const [bmx, bmz] = spline.offsetPoint(sBayMid, galCenterD);

        // 檐下中央挂一盏朱红宫灯（底部离地 > 2.65m，绝不碰头）
        pushHangingLantern(lanternCol, goldCol, timberDarkCol, bmx, eaveY - 0.20, bmz, 0.88);

        // 临江侧美人靠（靠背朝向柳江 nWater，坐面向廊内与柳江皆可观景）
        if (i % 4 !== 2) {
          const pB0 = spline.offsetPoint(si + 0.22, galCenterD - galHalfW + 0.22);
          const pB1 = spline.offsetPoint(si + bayLen - 0.22, galCenterD - galHalfW + 0.22);
          pushMeirenkaoBench(
            group,
            woodCol,
            timberRedCol,
            pB0,
            pB1,
            quayY,
            pMid.nWaterX,
            pMid.nWaterZ
          );
        }
      }
    }

    // 纵向双排檐枋（江侧与陆侧连续纵梁）
    for (const dOff of [-galHalfW + 0.16, galHalfW - 0.16]) {
      const [bx, bz] = spline.offsetPoint(sMid, galCenterD + dOff);
      timberDarkCol.pushBox(bx, eaveY - 0.14, bz, 0.24, 0.28, segLen + 0.22, pMid.yaw);
      timberRedCol.pushBox(bx, eaveY - 0.44, bz, 0.14, 0.14, segLen + 0.12, pMid.yaw);
    }

    // 100% 实心封底木构吊顶（玩家抬头看廊顶呈现温润实木板与横椽，零透空！）
    timberDarkCol.pushBox(wCx, eaveY + 0.02, wCz, galW + 0.16, 0.20, segLen + 0.24, pMid.yaw);

    // 100% 实心青瓦双坡长廊顶（ridgeAxis='z' 沿岸线延伸，双面封闭）
    pushSolidGableRoof(tileMidCol, wCx, wCz, galW, segLen, eaveY + 0.08, 1.32, pMid.yaw, {
      ridgeAxis: 'z',
      overhangX: 0.35,
      overhangZ: 0.68,
      thickness: 0.22,
      ridgeCollector: ridgeWhiteCol,
      ridgeHeight: 0.20,
      ridgeWidth: 0.22,
    });
  }

  // 2) 折角亭廊（坐落于折点 s = 198.43，无缝吞并南北两翼屋脊，形成错落有致的传统转角歇山/四角亭！）
  const bendP = spline.sampleAtS(bendS);
  const [bcx, bcz] = spline.offsetPoint(bendS, galCenterD);
  const bendYaw = (spline.segs[2].yaw + spline.segs[3].yaw) * 0.5;
  const kpHalf = 2.28;
  const cosB = Math.cos(bendYaw);
  const sinB = Math.sin(bendYaw);
  const bPt = (lx, lz) => [bcx + lx * cosB + lz * sinB, bcz - lx * sinB + lz * cosB];

  for (const [lx, lz] of [
    [-kpHalf, -kpHalf],
    [kpHalf, -kpHalf],
    [kpHalf, kpHalf],
    [-kpHalf, kpHalf],
  ]) {
    const [px, pz] = bPt(lx, lz);
    stoneLightCol.pushBox(px, quayY + 0.14, pz, 0.48, 0.28, 0.48, bendYaw);
    timberRedCol.pushCylinder(px, quayY + 0.26, pz, 0.19, 0.18, clearH + 0.42, 10);
  }
  // 折角亭实心高吊顶 + 实心四角翘角飞檐攒尖顶
  const kpEaveY = eaveY + 0.58;
  timberDarkCol.pushBox(bcx, kpEaveY - 0.08, bcz, 4.95, 0.24, 4.95, bendYaw);
  pushSolidUpturnedRoof(tileMidCol, bcx, bcz, 6.4, 6.4, kpEaveY, 0, 0, 2.25, bendYaw, {
    sides: 4,
    cornerLift: 0.55,
    cornerFlare: 0.32,
    thickness: 0.22,
    curveSteps: 3,
    edgeSubdiv: 4,
    ridgeCollector: ridgeWhiteCol,
    ridgeSize: 0.16,
  });
  goldCol.pushCylinder(bcx, kpEaveY + 2.45, bcz, 0.24, 0.04, 0.72, 8);
  pushHangingLantern(lanternCol, goldCol, timberDarkCol, bcx, kpEaveY - 0.20, bcz, 1.08);

  flushCol(group, tileMidCol, 'ybTileMid', materialLib, 'GalleryGreenTileRoofs');
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'GalleryWhiteRidges');
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'GalleryRedColumnsAndRails');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'GalleryBeamsAndClosedCeiling');
  flushCol(group, woodCol, 'fqWood', materialLib, 'GalleryMeirenkaoSeats', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'GalleryColumnPlinths');
  flushCol(group, goldCol, 'ybGold', materialLib, 'GalleryGoldFinials');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'GalleryHangingLanterns', {
    softEdges: true,
    edgeAngle: 36,
  });

  return group;
}

// ── 8. 子组 5：38m 滨江阶梯绿化公园带 + 三大地标园路 + InstancedMesh 乔木/路灯/长椅 ──

/** 动态查询指定弧长 s 处沿陆向可安全布设的最大距离（严守 road#705 西侧红线！） */
function computeMaxParkLandDist(spline, s) {
  const p = spline.sampleAtS(s);
  let maxSafe = 38.0;
  for (let d = 14.0; d <= 38.5; d += 1.0) {
    const px = p.x + p.nLandX * d;
    const pz = p.z + p.nLandZ * d;
    const dist705 = ROAD_705_PTS.length >= 2 ? distToPolyline2D(px, pz, ROAD_705_PTS) : 99;
    if (dist705 < 2.9) {
      maxSafe = Math.max(14.0, d - 1.0);
      break;
    }
  }
  return clamp(maxSafe, 14.0, 38.0);
}

/** 创建复古临江灯笼路灯（石墩 + 深木/青铜灯杆 + 仿古挑臂 + 飞檐小顶 + 红灯笼）与实木观江长椅原型 */
function createStreetFurniturePrototypes() {
  const lampStone = createCollector();
  lampStone.pushBox(0, 0.16, 0, 0.42, 0.32, 0.42, 0);
  lampStone.pushBox(0, 0.40, 0, 0.30, 0.18, 0.30, 0);

  const lampPole = createCollector();
  lampPole.pushCylinder(0, 0.46, 0, 0.085, 0.062, 3.55, 8);
  // 挑向江侧 (+X 局部) 的仿古横臂与斜撑
  lampPole.pushBox(0.32, 3.88, 0, 0.76, 0.08, 0.08, 0);
  lampPole.pushStrut([0.04, 3.42, 0], [0.56, 3.86, 0], 0.055, 0.055);
  // 顶小伞帽
  lampPole.pushCylinder(0.62, 3.82, 0, 0.24, 0.04, 0.16, 6);

  const lampLantern = createCollector();
  lampLantern.pushCylinder(0.62, 3.36, 0, 0.13, 0.15, 0.36, 8);
  lampLantern.pushCylinder(0.62, 3.24, 0, 0.08, 0.12, 0.12, 8);

  // 实木观江长椅（长 1.85m，沿局部 Z 放置，靠背朝局部 +X 陆侧，坐面朝局部 -X 江侧）
  const benchStone = createCollector();
  for (const lz of [-0.72, 0.72]) {
    benchStone.pushBox(0, 0.22, lz, 0.48, 0.44, 0.14, 0);
  }
  const benchWood = createCollector();
  benchWood.pushBox(0, 0.46, 0, 0.48, 0.07, 1.84, 0);
  benchWood.pushBox(0.22, 0.78, 0, 0.07, 0.36, 1.84, 0);
  for (const lz of [-0.68, 0, 0.68]) {
    benchWood.pushBox(0.21, 0.64, lz, 0.08, 0.36, 0.07, 0);
  }

  return {
    lampStoneGeo: lampStone.toGeometry(),
    lampPoleGeo: lampPole.toGeometry(),
    lampLanternGeo: lampLantern.toGeometry(),
    benchStoneGeo: benchStone.toGeometry(),
    benchWoodGeo: benchWood.toGeometry(),
  };
}

function buildWaterfrontParkBelt(spline, datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'YaobuWaterfrontParkBelt';

  const { groundY, quayY } = datums;
  const L = spline.totalLen;

  const parkGrassCol = createCollector();
  const stoneLightCol = createCollector();
  const stoneWarmCol = createCollector();
  const greenwayRedCol = createCollector();
  const ridgeWhiteCol = createCollector();
  const tileDarkCol = createCollector();
  const timberRedCol = createCollector();
  const timberDarkCol = createCollector();
  const woodCol = createCollector();
  const goldCol = createCollector();
  const lanternCol = createCollector();

  // ── 1) 三条直连三大地标的宽阔浅暖石板园路（盘古广场 / 蟠龙门楼 road#1466 / 龙城阁西轴） ──
  // 全部止于 road#705 西侧安全线，绝不重叠 Stage-1 道路！
  const connectors = [
    { name: 'pangu', s: ZONE_BOUNDS.panguPierS, halfW: 5.0 },
    { name: 'panlong', s: ZONE_BOUNDS.oldFerryS, halfW: 6.0 },
    { name: 'longcheng', s: ZONE_BOUNDS.longchengPierS, halfW: 5.0 },
  ];

  for (const conn of connectors) {
    const f = makeShoreFrame(spline, conn.s);
    const maxD = computeMaxParkLandDist(spline, conn.s) - 0.6;
    const len = Math.max(8.0, maxD - 6.2);
    const dMid = 6.2 + len * 0.5;
    const pathY = groundY + 0.22; // -1.98m，略低于漫步道 6cm 设 1 级平缓石步顺接

    // 中央浅暖石板大道（v 为朝江正方向，故陆向取 -dMid）
    f.box(stoneWarmCol, 0, pathY - 0.25, -dMid, conn.halfW * 2 - 1.2, 0.50, len);
    // 两侧浅米石缘带
    for (const side of [-1, 1]) {
      f.box(stoneLightCol, side * (conn.halfW - 0.30), pathY - 0.24, -dMid, 0.60, 0.52, len);
    }
    // 与漫步道衔接处的微斜过渡石条
    f.box(stoneLightCol, 0, mix(quayY, pathY, 0.5) - 0.22, -6.55, conn.halfW * 2, 0.46, 0.72);
  }

  // ── 2) 四大滨江阶梯绿化台地 + 内侧暗砖红/赤陶色滨江健身漫步绿道（零重叠槽带防 Z-fighting！） ──
  // 西南角 s ∈ [457.5, 487.5] 留出独立净空区给「圆形临江观景亭台广场」，避免草坪/园路重叠闪面
  const parkZones = [
    { s0: 4.5, s1: ZONE_BOUNDS.panguPierS - 6.2 },
    { s0: ZONE_BOUNDS.panguPierS + 6.2, s1: ZONE_BOUNDS.oldFerryS - 7.2 },
    { s0: ZONE_BOUNDS.oldFerryS + 7.2, s1: ZONE_BOUNDS.longchengPierS - 6.2 },
    { s0: ZONE_BOUNDS.longchengPierS + 6.2, s1: ZONE_BOUNDS.swPlazaS - ZONE_BOUNDS.swPlazaHalfSpan },
    { s0: ZONE_BOUNDS.swPlazaS + ZONE_BOUNDS.swPlazaHalfSpan, s1: L - 4.0 },
  ];

  const lowerLawnY = groundY + 0.16; // -2.04m
  const upperLawnY = groundY + 0.34; // -1.86m
  const midPathY = groundY + 0.20; // -2.00m
  // 对标 arcgis-04 实景内侧暗砖红/赤陶色滨江健身漫步绿道标高：quayY + 0.035m (-1.885m)
  const greenwayY = quayY + 0.035;
  const greenwayOuterD = (s) => Math.max(25.2, computeMaxParkLandDist(spline, s) - 0.70);
  const greenwayInnerD = (s) => greenwayOuterD(s) - 3.00;

  for (const pz of parkZones) {
    if (pz.s1 - pz.s0 < 7.0) continue;
    const sList = spline.sampleRangeS(pz.s0, pz.s1, 8.0);

    // A) 下级草坪台地（dLand ∈ [6.65, 16.5]）+ 前后浅米石缘
    pushShoreRibbon(stoneLightCol, spline, sList, 6.22, 6.65, groundY - 0.45, lowerLawnY + 0.08);
    pushShoreRibbon(parkGrassCol, spline, sList, 6.65, 16.5, groundY - 0.45, lowerLawnY);
    pushShoreRibbon(stoneLightCol, spline, sList, 16.5, 16.9, groundY - 0.45, lowerLawnY + 0.07);

    // B) 林下浅暖石板园路（dLand ∈ [16.9, 19.1]，串联整条 501m 林带）
    pushShoreRibbon(stoneWarmCol, spline, sList, 16.9, 19.1, groundY - 0.45, midPathY);

    // C) 上级阶梯草坪台地（严格止于暗砖红绿道西缘 curb，绝无重叠！）
    pushShoreRibbon(stoneLightCol, spline, sList, 19.1, 19.55, groundY - 0.45, upperLawnY + 0.05);
    pushShoreRibbon(
      parkGrassCol,
      spline,
      sList,
      19.55,
      (s) => Math.max(21.4, greenwayInnerD(s) - 0.30),
      groundY - 0.45,
      upperLawnY
    );

    // D) 暗砖红/赤陶色滨江健身漫步绿道（独立非重叠实体槽带：宽 3.0m，y = quayY + 0.035m，双侧浅石路缘）
    pushShoreRibbon(
      stoneLightCol,
      spline,
      sList,
      (s) => Math.max(21.4, greenwayInnerD(s) - 0.30),
      (s) => Math.max(21.7, greenwayInnerD(s)),
      groundY - 0.45,
      greenwayY + 0.032
    );
    pushShoreRibbon(
      greenwayRedCol,
      spline,
      sList,
      (s) => Math.max(21.7, greenwayInnerD(s)),
      (s) => Math.max(24.7, greenwayOuterD(s) - 0.30),
      groundY - 0.45,
      greenwayY
    );
    pushShoreRibbon(
      stoneLightCol,
      spline,
      sList,
      (s) => Math.max(24.7, greenwayOuterD(s) - 0.30),
      (s) => Math.max(25.0, greenwayOuterD(s)),
      groundY - 0.45,
      greenwayY + 0.032
    );

    // 健身绿道中央白色虚线标线（实心 1.8m 短条，微抬 +0.012m 零闪面，高辨识度跑步道质感）
    for (let sDash = pz.s0 + 2.8; sDash <= pz.s1 - 2.8; sDash += 5.4) {
      const pDash = spline.sampleAtS(sDash);
      const dMidGw = (Math.max(21.7, greenwayInnerD(sDash)) + Math.max(24.7, greenwayOuterD(sDash) - 0.30)) * 0.5;
      const [dx, dz] = spline.offsetPoint(sDash, dMidGw);
      if (isInYaobuProtectedRoad(dx, dz, 1.2)) continue;
      ridgeWhiteCol.pushBox(dx, greenwayY + 0.008, dz, 0.11, 0.016, 1.9, pDash.yaw);
    }
  }

  // 西南圆形广场东侧连续贯通的暗砖红健身漫步绿道（紧贴广场东缘外侧绕行，零重叠！）
  const swGwS = spline.sampleRangeS(
    ZONE_BOUNDS.swPlazaS - ZONE_BOUNDS.swPlazaHalfSpan,
    ZONE_BOUNDS.swPlazaS + ZONE_BOUNDS.swPlazaHalfSpan,
    5.0
  );
  pushShoreRibbon(
    stoneLightCol,
    spline,
    swGwS,
    (s) => Math.max(33.2, greenwayInnerD(s) - 0.30),
    (s) => Math.max(33.5, greenwayInnerD(s)),
    groundY - 0.45,
    greenwayY + 0.032
  );
  pushShoreRibbon(
    greenwayRedCol,
    spline,
    swGwS,
    (s) => Math.max(33.5, greenwayInnerD(s)),
    (s) => Math.max(36.5, greenwayOuterD(s) - 0.30),
    groundY - 0.45,
    greenwayY
  );
  pushShoreRibbon(
    stoneLightCol,
    spline,
    swGwS,
    (s) => Math.max(36.5, greenwayOuterD(s) - 0.30),
    (s) => Math.max(36.8, greenwayOuterD(s)),
    groundY - 0.45,
    greenwayY + 0.032
  );

  // ── 3) 西南角贴近蟠龙山麓的「圆形临江观景亭台广场」（对标 arcgis-04/05 左下角同心圆+放射园路+观景亭！） ──
  const fsw = makeShoreFrame(spline, ZONE_BOUNDS.swPlazaS);
  const [swCx, swCz] = spline.offsetPoint(ZONE_BOUNDS.swPlazaS, ZONE_BOUNDS.swPlazaD);
  const swPlazaY = groundY + 0.22; // -1.98m
  const swR = 11.2;
  const swYaw = fsw.yaw;
  const cosSW = Math.cos(swYaw);
  const sinSW = Math.sin(swYaw);
  const swPt2 = (lx, lz) => [swCx + lx * cosSW + lz * sinSW, swCz - lx * sinSW + lz * cosSW];

  // 环形圆盘构造工具（用于零重叠同心石材广场环与 4 块扇形绿地花坛）
  const makeCircleRing = (radius, segs = 28) => {
    const out = [];
    for (let i = 0; i < segs; i++) {
      const ang = -(i / segs) * Math.PI * 2;
      out.push(swPt2(Math.cos(ang) * radius, Math.sin(ang) * radius));
    }
    return out;
  };
  const makeAnnulusSector = (rIn, rOut, a0, a1, steps = 8) => {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const ang = mix(a0, a1, i / steps);
      out.push(swPt2(Math.cos(ang) * rOut, Math.sin(ang) * rOut));
    }
    for (let i = steps; i >= 0; i--) {
      const ang = mix(a0, a1, i / steps);
      out.push(swPt2(Math.cos(ang) * rIn, Math.sin(ang) * rIn));
    }
    return out;
  };

  // A) 圆形广场底层草坪周边衔接底盘（填平 s ∈ [457.5, 487.5], dLand ∈ [6.22, 33.2] 区域）
  const swBaseS = spline.sampleRangeS(
    ZONE_BOUNDS.swPlazaS - ZONE_BOUNDS.swPlazaHalfSpan,
    ZONE_BOUNDS.swPlazaS + ZONE_BOUNDS.swPlazaHalfSpan,
    6.0
  );
  pushShoreRibbon(stoneLightCol, spline, swBaseS, 6.22, 6.65, groundY - 0.45, lowerLawnY + 0.08);
  pushShoreRibbon(parkGrassCol, spline, swBaseS, 6.65, 33.2, groundY - 0.45, lowerLawnY);

  // B) 圆形主广场大盘（R=11.2m 实心浅米石缘 + R=10.6m 浅暖环路，高出草坪 +6cm 零闪面！）
  stoneLightCol.pushExtrudedPolygon(makeCircleRing(swR, 32), groundY - 0.48, swPlazaY);
  stoneWarmCol.pushExtrudedPolygon(makeCircleRing(swR - 0.55, 32), swPlazaY - 0.02, swPlazaY + 0.018);

  // C) 4 块扇形弧线翠绿花坛（R ∈ [4.6, 8.2]，象限角居中避开四条正交放射石径，100% 对标 arcgis-04！）
  for (let q = 0; q < 4; q++) {
    const baseAng = q * Math.PI * 0.5 + Math.PI * 0.25;
    const spanHalf = 0.44;
    const outerCurb = makeAnnulusSector(4.65, 8.25, baseAng - spanHalf, baseAng + spanHalf, 8);
    const innerLawn = makeAnnulusSector(4.95, 7.95, baseAng - spanHalf + 0.05, baseAng + spanHalf - 0.05, 8);
    stoneLightCol.pushExtrudedPolygon(outerCurb, swPlazaY, swPlazaY + 0.24);
    parkGrassCol.pushExtrudedPolygon(innerLawn, swPlazaY + 0.04, swPlazaY + 0.26);
  }

  // D) 4 条放射浅米石板大道（西连漫步道、东连暗砖红健身绿道、南北连公园石板园路）
  // 西径 (dLand: 6.2 -> 9.8) & 东径 (dLand: 31.2 -> 33.6)
  fsw.box(stoneLightCol, 0, swPlazaY - 0.22, -8.1, 4.4, 0.48, 3.8);
  fsw.box(stoneWarmCol, 0, swPlazaY + 0.012, -8.1, 3.4, 0.022, 3.8);
  fsw.box(stoneLightCol, 0, swPlazaY - 0.22, -32.4, 4.4, 0.48, 2.8);
  fsw.box(stoneWarmCol, 0, swPlazaY + 0.012, -32.4, 3.4, 0.022, 2.8);
  // 南北衔接径（u = ±13.0）
  for (const side of [-1, 1]) {
    fsw.box(stoneLightCol, side * 13.0, swPlazaY - 0.22, -ZONE_BOUNDS.swPlazaD, 4.4, 0.48, 3.8);
    fsw.box(stoneWarmCol, side * 13.0, swPlazaY + 0.012, -ZONE_BOUNDS.swPlazaD, 3.4, 0.022, 3.8);
  }

  // E) 圆形广场中央重檐八角临江观景亭（玩家可从四向放射路步入亭内，遥望柳江与蟠龙山！）
  const swPavFloorY = swPlazaY + 0.34;
  const octVerts = (radius) => {
    const out = [];
    const startAng = Math.PI / 8;
    for (let i = 0; i < 8; i++) {
      const ang = startAng - (i / 8) * Math.PI * 2;
      out.push(swPt2(Math.cos(ang) * radius, Math.sin(ang) * radius));
    }
    return out;
  };
  stoneLightCol.pushExtrudedPolygon(makeCircleRing(4.35, 24), swPlazaY - 0.05, swPlazaY + 0.17);
  stoneLightCol.pushExtrudedPolygon(makeCircleRing(3.92, 24), swPlazaY + 0.15, swPavFloorY);
  stoneWarmCol.pushExtrudedPolygon(makeCircleRing(3.40, 24), swPavFloorY - 0.01, swPavFloorY + 0.014);

  const swColPts = octVerts(3.25);
  const swColH = 3.38;
  for (let i = 0; i < 8; i++) {
    const [cx, cz] = swColPts[i];
    stoneLightCol.pushCylinder(cx, swPavFloorY, cz, 0.26, 0.20, 0.24, 8);
    timberRedCol.pushCylinder(cx, swPavFloorY + 0.22, cz, 0.16, 0.15, swColH - 0.22, 10);
    goldCol.pushCylinder(cx, swPavFloorY + swColH - 0.16, cz, 0.18, 0.18, 0.10, 10);
  }
  for (let i = 0; i < 8; i++) {
    const a = swColPts[i];
    const b = swColPts[(i + 1) % 8];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const segYaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    timberDarkCol.pushBox(mx, swPavFloorY + swColH - 0.12, mz, segLen, 0.24, 0.22, segYaw);
    timberRedCol.pushBox(mx, swPavFloorY + swColH - 0.40, mz, segLen - 0.14, 0.14, 0.14, segYaw);
    // 奇数边设美人靠木长椅，偶数正交四边敞开正对 4 条放射石板园路！
    if (i % 2 === 1) {
      let outX = mx - swCx;
      let outZ = mz - swCz;
      const oLen = Math.hypot(outX, outZ) || 1;
      outX /= oLen;
      outZ /= oLen;
      const tPad = 0.20 / (segLen || 1);
      pushMeirenkaoBench(
        group,
        woodCol,
        timberRedCol,
        [mix(a[0], b[0], tPad), mix(a[1], b[1], tPad)],
        [mix(a[0], b[0], 1 - tPad), mix(a[1], b[1], 1 - tPad)],
        swPavFloorY,
        outX,
        outZ
      );
    }
  }
  // 实心八角封底木吊顶 + 双层八角翘角飞檐青瓦顶 + 金色宝刹 + 8 盏红灯笼
  timberDarkCol.pushExtrudedPolygon(octVerts(3.52), swPavFloorY + swColH - 0.16, swPavFloorY + swColH + 0.08);
  const swLowEaveY = swPavFloorY + swColH - 0.05;
  pushSolidUpturnedRoof(tileDarkCol, swCx, swCz, 8.8, 8.8, swLowEaveY, 4.4, 4.4, 1.48, swYaw, {
    sides: 8,
    cornerLift: 0.52,
    cornerFlare: 0.30,
    thickness: 0.22,
    curveSteps: 3,
    edgeSubdiv: 3,
    capTop: true,
    ridgeCollector: ridgeWhiteCol,
    ridgeSize: 0.15,
  });
  const swDrumY = swLowEaveY + 1.48;
  timberRedCol.pushExtrudedPolygon(octVerts(2.05), swDrumY, swDrumY + 1.02);
  const swUpEaveY = swDrumY + 0.96;
  pushSolidUpturnedRoof(tileDarkCol, swCx, swCz, 5.8, 5.8, swUpEaveY, 0, 0, 2.15, swYaw, {
    sides: 8,
    cornerLift: 0.56,
    cornerFlare: 0.32,
    thickness: 0.20,
    curveSteps: 3,
    edgeSubdiv: 3,
    ridgeCollector: ridgeWhiteCol,
    ridgeSize: 0.14,
  });
  const swSpireY = swUpEaveY + 2.33;
  goldCol.pushCylinder(swCx, swSpireY, swCz, 0.36, 0.26, 0.20, 8);
  goldCol.pushCylinder(swCx, swSpireY + 0.20, swCz, 0.26, 0.12, 0.42, 8);
  goldCol.pushCylinder(swCx, swSpireY + 0.62, swCz, 0.16, 0.03, 0.52, 8);
  for (const [lx, lz] of octVerts(3.68)) {
    pushHangingLantern(lanternCol, goldCol, timberDarkCol, lx, swLowEaveY + 0.10, lz, 0.82);
  }

  flushCol(group, parkGrassCol, 'parkTerrace', materialLib, 'ParkBeltSteppedLawns', {
    softEdges: true,
    edgeAngle: 34,
  });
  flushCol(group, stoneLightCol, 'ybStoneLight', materialLib, 'ParkBeltStoneCurbs', {
    softEdges: true,
    edgeAngle: 30,
  });
  flushCol(group, stoneWarmCol, 'ybStoneWarm', materialLib, 'ParkBeltConnectorAndGardenPaths', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, greenwayRedCol, 'ybCortenRust', materialLib, 'ParkBeltTerracottaGreenway', {
    softEdges: true,
    edgeAngle: 34,
  });
  flushCol(group, ridgeWhiteCol, 'ybRidgeWhite', materialLib, 'ParkBeltGreenwayDashesAndPavilionRidges', {
    softEdges: true,
    edgeAngle: 36,
  });
  flushCol(group, tileDarkCol, 'ybTileDark', materialLib, 'SwCircularPlazaPavilionRoofs');
  flushCol(group, timberRedCol, 'ybTimberRed', materialLib, 'SwCircularPlazaPavilionColumns');
  flushCol(group, timberDarkCol, 'ybTimberDark', materialLib, 'SwCircularPlazaPavilionCeiling');
  flushCol(group, woodCol, 'fqWood', materialLib, 'SwCircularPlazaPavilionSeats', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(group, goldCol, 'ybGold', materialLib, 'SwCircularPlazaPavilionSpire');
  flushCol(group, lanternCol, 'ybLanternRed', materialLib, 'SwCircularPlazaPavilionLanterns', {
    softEdges: true,
    edgeAngle: 36,
  });

  // ── 4) InstancedMesh 连续茂密翠绿滨江大树冠林带（三色交错浓荫：ybForestDark / ybForestMid / fqFoliage + 粉紫洋紫荆） ──
  // 严格保证枝下起冠 >= 2.60m、绝不侵入 road#705 与暗砖红健身绿道、绝不遮挡古渡口/盘古/龙城阁主视线！
  const willowMidInstances = [];
  const willowBrightInstances = [];
  const banyanDarkInstances = [];
  const banyanMidInstances = [];
  const bauhiniaInstances = [];

  // 确定性伪随机抖动（零闪烁、跨次运行 100% 稳定）
  const hash01 = (seed) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const isClearForTree = (x, z, s, dLand) => {
    // 1) 严格避让全部 Stage-1 保护道路（含 road#705 / road#1466 / road#1033）
    if (isInYaobuProtectedRoad(x, z, 2.2)) return false;
    // 2) 避让三大地标连接园路主视线廊道
    for (const c of connectors) {
      if (Math.abs(s - c.s) < c.halfW + 2.4) return false;
    }
    // 3) 避让北段浮码头入口短通道
    if (Math.abs(s - ZONE_BOUNDS.northPontoonS) < ZONE_BOUNDS.northPontoonHalfW + 1.8 && dLand < 12.0) {
      return false;
    }
    // 4) 避让观江长廊近侧屋檐
    if (s >= ZONE_BOUNDS.galleryS0 - 2.6 && s <= ZONE_BOUNDS.galleryS1 + 2.6 && dLand < 8.8) {
      return false;
    }
    // 5) 避让公园中段石板园路 (16.9..19.1) 与内侧暗砖红健身绿道中心带
    if (dLand > 15.8 && dLand < 20.2) return false;
    const gwIn = greenwayInnerD(s);
    if (dLand > gwIn - 1.8) return false;
    // 6) 避让西南圆形观景亭台广场圆盘 (R=11.2m + 1.4m 树干退界)
    if (Math.hypot(x - swCx, z - swCz) < swR + 1.4) return false;
    return true;
  };

  for (const pz of parkZones) {
    // A) 临江第一排：茂密垂柳带（dLand ∈ [8.0, 11.4]，间距 6.6m，绿冠连续垂拂滨江漫步道）
    let wIdx = 0;
    for (let s = pz.s0 + 3.2; s <= pz.s1 - 3.2; s += 6.6) {
      wIdx++;
      const r1 = hash01(s * 1.13 + 3.1);
      const r2 = hash01(s * 2.71 + 1.7);
      const dLand = 8.4 + r1 * 3.0;
      const [tx, tz] = spline.offsetPoint(s, dLand);
      if (!isClearForTree(tx, tz, s, dLand)) continue;
      const item = {
        x: tx,
        y: lowerLawnY - 0.05,
        z: tz,
        rotY: r2 * Math.PI * 2,
        scale: 0.94 + r1 * 0.28,
      };
      if (wIdx % 2 === 0) willowMidInstances.push(item);
      else willowBrightInstances.push(item);
    }

    // B) 下台地第二排：厚重翠绿大榕树（dLand ∈ [11.8, 15.4]，错位间距 6.8m，航拍无缝连片！）
    let mIdx = 0;
    for (let s = pz.s0 + 5.8; s <= pz.s1 - 3.5; s += 6.8) {
      mIdx++;
      const r1 = hash01(s * 4.31 + 19);
      const r2 = hash01(s * 6.13 + 5);
      const dLand = 12.2 + r1 * 3.1;
      const [tx, tz] = spline.offsetPoint(s, dLand);
      if (!isClearForTree(tx, tz, s, dLand)) continue;
      const item = {
        x: tx,
        y: lowerLawnY - 0.05,
        z: tz,
        rotY: r2 * Math.PI * 2,
        scale: 0.92 + r1 * 0.30,
      };
      if (mIdx % 2 === 0) banyanDarkInstances.push(item);
      else banyanMidInstances.push(item);
    }

    // C) 上台地双排浓荫林带（dLand ∈ [20.6, greenwayInnerD - 2.2]，交错布设深/中绿大榕树 + 粉紫洋紫荆）
    let uIdx = 0;
    for (let s = pz.s0 + 3.8; s <= pz.s1 - 3.8; s += 6.2) {
      uIdx++;
      const r1 = hash01(s * 3.17 + 7);
      const r2 = hash01(s * 5.41 + 13);
      const maxTreeD = greenwayInnerD(s) - 2.1;
      if (maxTreeD < 20.6) continue;
      const laneFrac = uIdx % 2 === 0 ? 0.22 + r1 * 0.28 : 0.56 + r1 * 0.34;
      const dLand = mix(20.6, Math.min(31.8, maxTreeD), laneFrac);
      const [tx, tz] = spline.offsetPoint(s, dLand);
      if (!isClearForTree(tx, tz, s, dLand)) continue;

      const item = {
        x: tx,
        y: upperLawnY - 0.05,
        z: tz,
        rotY: r2 * Math.PI * 2,
        scale: 0.92 + r1 * 0.32,
      };
      if (uIdx % 6 === 0) {
        bauhiniaInstances.push(item);
      } else if (uIdx % 2 === 0) {
        banyanDarkInstances.push(item);
      } else {
        banyanMidInstances.push(item);
      }
    }
  }

  // 西南圆形观景亭台广场外围环抱茂密绿树圈（100% 复刻 arcgis-04/05 左下角绿荫环抱圆广场！）
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + 0.22;
    // 避开 4 条正交放射园路口
    const nearCardinal = Math.min(
      Math.abs(((ang % (Math.PI * 0.5)) + Math.PI * 0.5) % (Math.PI * 0.5)),
      Math.abs(Math.PI * 0.5 - (((ang % (Math.PI * 0.5)) + Math.PI * 0.5) % (Math.PI * 0.5)))
    );
    if (nearCardinal < 0.24) continue;
    const rad = swR + 2.4 + hash01(i * 7.3) * 1.6;
    const [tx, tz] = swPt2(Math.cos(ang) * rad, Math.sin(ang) * rad);
    if (isInYaobuProtectedRoad(tx, tz, 2.2)) continue;
    const dLandApprox = (tx - fsw.ox) * -fsw.wx + (tz - fsw.oz) * -fsw.wz;
    if (dLandApprox < 7.8 || dLandApprox > greenwayInnerD(ZONE_BOUNDS.swPlazaS) - 2.0) continue;
    const item = {
      x: tx,
      y: lowerLawnY - 0.05,
      z: tz,
      rotY: hash01(i * 3.9) * Math.PI * 2,
      scale: 0.96 + hash01(i * 5.1) * 0.24,
    };
    if (i % 3 === 0) banyanDarkInstances.push(item);
    else banyanMidInstances.push(item);
  }

  // 三大地标园路两侧列植粉紫洋紫荆（形成极具柳州特色的迎宾花径，严保视线通透！）
  for (const conn of connectors) {
    const maxD = greenwayInnerD(conn.s) - 2.0;
    for (const dLand of [11.2, 23.8]) {
      if (dLand > maxD) continue;
      for (const side of [-1, 1]) {
        const sTree = conn.s + side * (conn.halfW + 2.8);
        const [tx, tz] = spline.offsetPoint(sTree, dLand);
        if (isInYaobuProtectedRoad(tx, tz, 2.0)) continue;
        const baseY = dLand < 18 ? lowerLawnY : upperLawnY;
        bauhiniaInstances.push({
          x: tx,
          y: baseY - 0.05,
          z: tz,
          rotY: hash01(sTree + dLand) * Math.PI * 2,
          scale: 0.98 + hash01(sTree * 1.9) * 0.18,
        });
      }
    }
  }

  // 每棵沿江树仍落在原有的台地上。按带分配树冠形态，共用树干、叶卡与风动材质。
  const sites = [];
  const append = (rows, species, width, height) => {
    for (const {x,y,z,scale} of rows) {
      sites.push({x,y,z,species,sx:scale*width,sz:scale*width,sy:scale*height,raise:.042,bias:.097});
    }
  };
  append(willowMidInstances, 'camphor', 1.03, 1.08);
  append(willowBrightInstances, 'green', 1.114, 1.03);
  append(banyanDarkInstances, 'banyan', 1.30, 1.29);
  append(banyanMidInstances, 'camphor', 1.235, 1.19);
  append(bauhiniaInstances, 'bauhinia', 1.02, 1.13);
  plantStreetGarden({lib:materialLib},group,group,'YaobuQuay',sites);

  // ── 5) InstancedMesh 批处理：复古临江灯笼路灯 + 实木观江长椅 ──
  const lampInstances = [];
  const benchInstances = [];

  for (let s = 10; s <= L - 10; s += 16.5) {
    // 跳过观江长廊段（长廊内部自带悬灯与美人靠）、北浮码头入口和三大主码头入口中心
    const inGallery = s >= ZONE_BOUNDS.galleryS0 - 2.0 && s <= ZONE_BOUNDS.galleryS1 + 2.0;
    const inPierCenter =
      Math.abs(s - ZONE_BOUNDS.northPontoonS) < 4.5 ||
      Math.abs(s - ZONE_BOUNDS.panguPierS) < 8.5 ||
      Math.abs(s - ZONE_BOUNDS.oldFerryS) < 9.5 ||
      Math.abs(s - ZONE_BOUNDS.longchengPierS) < 8.5;
    if (inGallery || inPierCenter) continue;

    const p = spline.sampleAtS(s);
    const [lx, lz] = spline.offsetPoint(s, 5.75);
    lampInstances.push({
      x: lx,
      y: quayY,
      z: lz,
      rotY: p.yaw + Math.PI,
    });

    // 相邻两盏路灯中点布设实木观江长椅（面向柳江）
    const sBench = s + 8.25;
    const benchInGallery =
      sBench >= ZONE_BOUNDS.galleryS0 - 3.0 && sBench <= ZONE_BOUNDS.galleryS1 + 3.0;
    const benchInPier =
      Math.abs(sBench - ZONE_BOUNDS.northPontoonS) < 5.0 ||
      Math.abs(sBench - ZONE_BOUNDS.panguPierS) < 12.0 ||
      Math.abs(sBench - ZONE_BOUNDS.oldFerryS) < 14.0 ||
      Math.abs(sBench - ZONE_BOUNDS.longchengPierS) < 12.0;
    if (sBench < L - 10 && !benchInGallery && !benchInPier) {
      const pb = spline.sampleAtS(sBench);
      const [bx, bz] = spline.offsetPoint(sBench, 5.45);
      benchInstances.push({
        x: bx,
        y: quayY,
        z: bz,
        rotY: pb.yaw,
      });
    }
  }

  addBenchRow(group, benchInstances, 0.495, 1.84, '窑埠观江椅', -Math.PI / 2);
  // 暗砖红健身漫步绿道西侧补设复古灯笼路灯（与绿道齐行，严保道路净空）
  for (const pz of parkZones) {
    for (let s = pz.s0 + 10; s <= pz.s1 - 10; s += 24.0) {
      const p = spline.sampleAtS(s);
      const dLamp = Math.max(21.2, greenwayInnerD(s) - 0.52);
      const [lx, lz] = spline.offsetPoint(s, dLamp);
      if (isInYaobuProtectedRoad(lx, lz, 1.8)) continue;
      lampInstances.push({
        x: lx,
        y: upperLawnY,
        z: lz,
        rotY: p.yaw, // 挑臂朝东照亮暗砖红健身漫步绿道
      });
    }
  }

  warmLanterns(group, materialLib, 'YaobuQuay', [], lampInstances);
  const furnProtos = createStreetFurniturePrototypes();
  createInstancedProps(
    furnProtos.lampStoneGeo,
    materialLib.get('ybStoneLight'),
    lampInstances,
    'ParkLampBases',
    { group }
  );
  createInstancedProps(
    furnProtos.lampPoleGeo,
    materialLib.get('ybTimberDark'),
    lampInstances,
    'ParkLampPoles',
    { group }
  );
  createInstancedProps(
    furnProtos.lampLanternGeo,
    paperLight(materialLib),
    lampInstances,
    'ParkLampLanterns',
    { group }
  );
  createInstancedProps(
    furnProtos.benchStoneGeo,
    materialLib.get('ybStoneLight'),
    benchInstances,
    'ParkBenchLegs',
    { group }
  );
  createInstancedProps(
    furnProtos.benchWoodGeo,
    materialLib.get('fqWood'),
    benchInstances,
    'ParkBenchTimber',
    { group }
  );

  return group;
}

// ── 9. 统一入口导出 ──────────────────────────────────────────────────────────

/**
 * 构建阶段 4.3「窑埠古镇」501m 百里柳江东岸亲水石阶码头、观江长廊与滨江公园带。
 * @param {object} [datums] resolveYaobuDatums(mapCtx) 返回的基准标高字典
 * @param {object} [mapCtx] createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} YaobuWaterfrontQuayGroup
 */
export function createYaobuWaterfrontQuay(datums, mapCtx, materialLib) {
  const resolvedDatums =
    datums && Number.isFinite(datums.quayY)
      ? { ...YAOBU_DEFAULT_DATUMS, ...datums }
      : resolveYaobuDatums(mapCtx);

  const spline = buildShoreSpline();

  // 触发一次岸线采样核验（确认与 YaobuKit 坐标 100% 同步）
  sampleYaobuShore(-424.0);

  const root = new THREE.Group();
  root.name = 'YaobuWaterfrontQuayGroup';

  root.add(buildRiverPromenadeAndBalustrade(spline, resolvedDatums, materialLib));
  root.add(buildOldFerryPierAndBoats(spline, resolvedDatums, materialLib));
  root.add(buildNorthAndSouthPiers(spline, resolvedDatums, materialLib));
  root.add(buildRiversideGallery(spline, resolvedDatums, materialLib));
  root.add(buildWaterfrontParkBelt(spline, resolvedDatums, materialLib));

  return root;
}
