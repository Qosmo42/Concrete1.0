import { addBenchRow, addSeat } from '../../RestSpots.js';
import * as THREE from 'three';
import { arcadeStone } from './FengqingArcadeStone.js';
import { addRiverArcade } from './FengqingRiverArcade.js';
import { addPromenade } from './FengqingPromenade.js';
import { isInFengqingSample } from './FengqingSampleBounds.js';
import { createSampleTrees } from './FengqingSampleTrees.js';
import { createSampleFurnitureMaterials, createSampleBenches } from './FengqingSampleFurniture.js';
import {
  LIUJIANG_RD_CLEAR_HALF_W,
  resolveFengqingDatums,
  sampleLiujiangRoadZ,
  sampleLiujiangRoadTangent,
  distToLiujiangRoad,
  isInLiujiangRoadClearance,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
} from './FengqingKit.js';
import {
  createSharedTreePrototypes,
  getBotanicalMaterialPack,
} from '../../urban/UrbanDistrictKit.js';

/**
 * 阶段 4.1「风情港全区精雕」（游戏级全封闭可漫游深度版）
 * — 滨江大平台、玻璃展亭、中层挑廊、观景广场与亲水驳岸、东延滨江公园带
 *
 * 核心工程铁律：
 * 1. 导出 createFengqingPlazaAndQuayside(datums, mapCtx, materialLib)，返回含 5 个独立命名子组的根组：
 *    - FengqingUpperPlaza
 *    - FengqingGlassPavilionAndCanopies
 *    - FengqingMiddleGallery
 *    - FengqingViewingSquareAndQuayside
 *    - FengqingEastRiverPark
 * 2. 100% 实心封闭 3D 体块（所有竖墙/挡墙/天井壁/商铺背墙/斜坡护坡厚度 >= 0.45m 实心封底，零纸片单面穿帮）。
 * 3. 柳江路车行道 (±5.2m) 严禁任何承重柱侵入与沥青/地坪重叠（零 Z-fighting），南北两侧做明亮连廊步道与北侧底商街景。
 * 4. 东西全线亲水驳岸（X ∈ [-580.2, -165.0]）共用统一光滑外伸函数与压顶标高 bankY = -1.99m，0.00m 零错台且全线墨绿四杠护栏直抵柳江大桥。
 * 5. 大面积铺装全量采用明快浅暖双色石材（fqStoneLight + fqStoneWarm），影城南侧护坡升级为 65% 叠级绿化草坡。
 */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => {
  const f = clamp(t, 0, 1);
  return f * f * (3 - 2 * f);
};

/** 统一亲水驳岸压顶标高（与 Stage-1 StoneEmbankments copTop = -1.99m 0.00m 齐平） */
const UNIFIED_BANK_Y = -1.99;

// ── 1. 测绘控制线与精确高程函数 ─────────────────────────────────────────────

/** 上层弧形大平台南缘控制点（X 东，Z 南朝柳江） */
const FRONT_CONTROL = [
  [-562, 459.4],
  [-558, 458.2],
  [-554, 455.6],
  [-548, 453.5],
  [-541, 453.0],
  [-535, 454.2],
  [-529, 457.9],
  [-525, 462.0],
  [-522, 467.5],
  [-516, 478.0],
  [-503, 478.0],
  [-498, 468.3],
  [-492, 462.9],
  [-483, 458.0],
  [-474, 455.6],
  [-462, 454.0],
  [-449, 453.6],
  [-438, 454.5],
  [-428, 457.0],
  [-419, 460.5],
  [-408, 466.0],
  [-390, 460.8],
  [-376, 459.5],
  [-364, 459.5],
  [-344, 457.0],
];

/** 切线光滑细分后的上层大平台南缘曲线 */
const FRONT_CURVE = buildSmoothedFrontCurve(FRONT_CONTROL);

/** 上层大平台北缘控制点（衔接双钻商业裙房与欧秀影城） */
const BACK_CURVE = [
  [-562.0, 406.0],
  [-557.6, 403.4],
  [-476.0, 387.0],
  [-451.0, 374.0],
  [-444.6, 408.2],
  [-439.4, 432.6],
  [-380.4, 432.0],
  [-350.1, 426.4],
  [-344.0, 433.0],
];

/** 中层外挑滨江连廊南缘曲线 (y = +2.34m) */
const BALCONY_CURVE = [
  [-503, 477.2],
  [-496, 474.2],
  [-488, 473.2],
  [-460, 471.6],
  [-429, 469.4],
  [-416, 467.0],
  [-408, 465.6],
];

/**
 * 统一全线亲水驳岸外伸偏移曲线（X ∈ [-580.2, -165.0]，加在实测岸线 shoreZ(x) 之上）：
 * - 西端 -580.2 与东端 -165.0 精准收归 +0.53m（0.00m 咬合 Stage-1 StoneEmbankments）；
 * - -532 与 -344.0 零错台平顺过渡（ViewingSquare 与 EastRiverPark 在 X=-344.0 共用完全相同坐标）。
 */
const UNIFIED_QUAY_OFFSET = [
  [-580.2, 0.53],
  [-570.0, 0.72],
  [-560.0, 0.95],
  [-546.0, 1.55],
  [-532.0, 2.20],
  [-516.0, 3.40],
  [-510.0, 3.50],
  [-493.0, 1.80],
  [-479.0, 2.30],
  [-459.0, 4.00],
  [-444.0, 3.10],
  [-424.0, 1.80],
  [-399.0, 2.30],
  [-379.0, 3.40],
  [-362.0, 3.40],
  [-352.0, 2.75],
  [-344.0, 2.10],
  [-330.0, 1.80],
  [-280.0, 1.80],
  [-220.0, 1.60],
  [-195.0, 1.20],
  [-180.0, 0.85],
  [-165.0, 0.53],
];

/** 实测柳江北岸风情港全段兜底岸线（覆盖 X ∈ [-585, -160]，与 geometry.json 100% 同步） */
const FALLBACK_SHORE = [
  [-585, 529.62], [-580, 529.98], [-575, 530.33], [-570, 530.69], [-565, 530.72],
  [-560, 530.27], [-550, 529.36], [-540, 528.45], [-530, 527.55],
  [-520, 526.64], [-510, 525.74], [-500, 524.83], [-490, 523.93],
  [-485, 524.11], [-475, 525.74], [-465, 527.37], [-460, 528.19],
  [-455, 527.93], [-445, 526.08], [-440, 525.16], [-435, 522.74],
  [-430, 519.74], [-425, 517.31], [-420, 516.08], [-415, 515.01],
  [-405, 513.40], [-395, 511.78], [-385, 510.17], [-375, 508.56],
  [-365, 506.94], [-355, 505.33], [-345, 503.72], [-335, 502.10],
  [-325, 500.49], [-315, 498.88], [-305, 497.26], [-295, 495.65],
  [-285, 494.03], [-275, 492.42], [-265, 490.81], [-255, 489.19],
  [-245, 487.58], [-235, 486.50], [-225, 486.50], [-220, 486.33],
  [-210, 484.21], [-200, 482.09], [-190, 479.97], [-180, 477.85],
  [-170, 475.73], [-160, 473.45],
];

/** 东延滨江公园绿岛带测绘断面（起点精确对齐 X = -344.0 消除接缝错台）：[X, 北缘铺装Z, 绿岛占宽比] */
const EAST_PARK_STATIONS = [
  [-344.0, 464.0, 0.67],
  [-330.0, 465.3, 0.68],
  [-315.0, 462.2, 0.70],
  [-300.0, 457.2, 0.70],
  [-290.0, 454.1, 0.71],
  [-275.0, 452.8, 0.70],
  [-255.0, 451.7, 0.70],
  [-240.0, 451.9, 0.68],
  [-225.0, 452.8, 0.65],
  [-210.0, 454.6, 0.57],
  [-200.0, 456.5, 0.48],
  [-190.0, 458.8, 0.32],
  [-185.0, 460.4, 0.15],
  [-180.0, 461.5, 0.00],
  [-175.0, 463.1, 0.00],
  [-170.0, 464.4, 0.00],
  [-165.0, 465.3, 0.00],
];

/** 上层大平台两处真实镂空采光天窗规格 */
const WEST_SKYLIGHT_SPEC = { cx: -508.0, cz: 407.0, rx: 13.4, rz: 7.6, cxCut: 5.1, czCut: 4.4, angle: -0.10 };
const EAST_SKYLIGHT_SPEC = { cx: -385.5, cz: 446.5, rx: 13.2, rz: 5.8, cxCut: 1.8, czCut: 1.1, angle: -0.09 };

/** 西侧天井直跑楼梯开孔与下沉采光中庭 */
const STAIRWELL_SPEC = { minX: -532.0, maxX: -516.0, minZ: 432.0, maxZ: 450.0, stairWest: -531.0, stairEast: -525.0 };

/** 影城南侧斜坡护坡区间 */
const CINEMA_EMBANKMENT_X = [-408.0, -364.0];

/** 东夜市跌级斜分界线（西侧 deckY = +7.60m，东侧跌落至 marketLevel = +2.65m） */
const MARKET_DROP_NORTH = [-369.8, 429.5];
const MARKET_DROP_SOUTH = [-364.0, 459.5];

function marketDropXAtZ(z) {
  const t = (z - MARKET_DROP_NORTH[1]) / (MARKET_DROP_SOUTH[1] - MARKET_DROP_NORTH[1]);
  return mix(MARKET_DROP_NORTH[0], MARKET_DROP_SOUTH[0], t);
}

function getWarmStoneMat(materialLib) {
  if (materialLib && materialLib.materials && materialLib.materials.fqStoneWarm) {
    return materialLib.get('fqStoneWarm');
  }
  return materialLib.get('fqStoneLight');
}

function buildSmoothedFrontCurve(ctrl) {
  const out = [];
  for (let i = 0; i < ctrl.length; i++) {
    const p = ctrl[i];
    const q = ctrl[i + 1];
    if (!q) {
      out.push(p);
      break;
    }
    const inMain = p[0] >= -503 && q[0] <= -408;
    const inWest = p[0] >= -558 && q[0] <= -522;
    if (!inMain && !inWest) {
      out.push(p);
      continue;
    }
    const prev = p[0] === -503 || p[0] === -558 ? p : ctrl[i - 1];
    const next = q[0] === -408 || q[0] === -522 ? q : ctrl[i + 2];
    const dx = q[0] - p[0];
    const d0 = ((q[1] - prev[1]) / (q[0] - prev[0])) * dx;
    const d1 = ((next[1] - p[1]) / (next[0] - p[0])) * dx;
    const steps = Math.max(2, Math.ceil(dx / 3.0));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const z =
        mix(p[1], q[1], t * t * (3 - 2 * t)) +
        d0 * t * (1 - t) * (1 - t) -
        d1 * t * t * (1 - t);
      out.push([p[0] + t * dx, z]);
    }
  }
  return out;
}

function samplePolylineZ(line, x) {
  if (x <= line[0][0]) return line[0][1];
  const last = line.length - 1;
  if (x >= line[last][0]) return line[last][1];
  let i = 0;
  while (i < last - 1 && x > line[i + 1][0]) i++;
  const [ax, az] = line[i];
  const [bx, bz] = line[i + 1];
  const denom = bx - ax;
  return Math.abs(denom) < 1e-9 ? az : az + ((bz - az) * (x - ax)) / denom;
}

function sampleFrontZ(x) {
  return samplePolylineZ(FRONT_CURVE, x);
}

function sampleBackZ(x) {
  return samplePolylineZ(BACK_CURVE, x);
}

function sampleBalconyZ(x) {
  return samplePolylineZ(BALCONY_CURVE, x);
}

function sampleUnifiedQuayOffset(x) {
  return samplePolylineZ(UNIFIED_QUAY_OFFSET, x);
}

/** 坡道北侧分界线：将西区划分为北侧缓坡裙房前场与南侧 +7.60m 平整观江大平台 */
function sampleHingeZ(x) {
  const bz = sampleBackZ(x);
  const fz = sampleFrontZ(x);
  const base = mix(bz, fz, 0.45);
  if (x >= -536 && x <= -514) return Math.min(base, 429.0);
  if (x >= -488 && x <= -452) return Math.min(base, 415.0);
  return base;
}

function makeChamferedRing(cx, cz, rx, rz, cxCut, czCut, angle = 0) {
  const pts = [
    [-rx + cxCut, -rz],
    [rx - cxCut, -rz],
    [rx, -rz + czCut],
    [rx, rz - czCut],
    [rx - cxCut, rz],
    [-rx + cxCut, rz],
    [-rx, rz - czCut],
    [-rx, -rz + czCut],
  ];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return pts.map(([u, v]) => [cx + c * u - s * v, cz + s * u + c * v]);
}

function makeEllipseRing(cx, cz, rx, rz, angle = 0, segments = 16) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const u = rx * Math.cos(a);
    const v = rz * Math.sin(a);
    out.push([cx + c * u - s * v, cz + s * u + c * v]);
  }
  return out;
}

function cinemaEmbankmentToe(x) {
  const u = (x - CINEMA_EMBANKMENT_X[0]) / (CINEMA_EMBANKMENT_X[1] - CINEMA_EMBANKMENT_X[0]);
  return [mix(-381.0, -354.0, u), mix(498.0, 491.0, u)];
}

/**
 * 实心 3D 墙体通用构造器（厚度 >= 0.45m，六面全封闭，彻底杜绝背面剔除透空！）
 * - a, b: [x, z] 墙段首尾基准点
 * - yBotA, yBotB, yTopA, yTopB: 端点底/顶标高
 * - thickness: 墙厚（米）
 * - shiftRight: 墙体中心沿 (a->b) 右手法向 (-dz/len, dx/len) 的偏移量（例如 +thickness/2 表示贴边朝右扩厚）
 */
function pushSolidWall(col, a, b, yBotA, yBotB, yTopA, yTopB, thickness = 0.50, shiftRight = 0) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.02 || thickness < 0.02) return;
  const rx = -dz / len;
  const rz = dx / len;
  const halfT = thickness * 0.5;
  const o0 = shiftRight - halfT;
  const o1 = shiftRight + halfT;

  const ring = [
    [a[0] + rx * o0, a[1] + rz * o0],
    [b[0] + rx * o0, b[1] + rz * o0],
    [b[0] + rx * o1, b[1] + rz * o1],
    [a[0] + rx * o1, a[1] + rz * o1],
  ];
  const projT = (x, z) => clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (len * len), 0, 1);
  col.pushExtrudedPolygon(ring, Math.min(yBotA, yBotB), Math.max(yTopA, yTopB), {
    topYFn: (x, z) => mix(yTopA, yTopB, projT(x, z)),
    bottomYFn: (x, z) => mix(yBotA, yBotB, projT(x, z)),
  });
}

/**
 * 在任意实心商业立面墙段 (a -> b) 上生成现代商业玻璃橱窗开间（100% 实心背墙 + 暖石壁柱 + 透明橱窗 + 古铜雨棚）
 * - outSign: +1 表示面向 (a->b) 右手法向 (-dz, dx)，-1 表示面向左手法向 (dz, -dx)
 */
function pushRetailFacadeSegment(cols, a, b, yFloor, yTop, opts = {}) {
  const { colLight, colWarm, colDark, colGlass, colBronze, colMetal, colFoliage } = cols;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 1.2) return;
  const ux = dx / len;
  const uz = dz / len;
  const outSign = opts.outSign ?? 1;
  const outX = (-dz / len) * outSign;
  const outZ = (dx / len) * outSign;
  const wallThick = opts.thickness ?? 0.55;
  const yBase = opts.yBase ?? yFloor - 0.65;
  const bayTarget = opts.bayWidth ?? 6.2;
  const addPlanter = opts.planter !== false;

  const pt = (s, outDist) => [a[0] + ux * s + outX * outDist, a[1] + uz * s + outZ * outDist];
  const yTopAt = typeof yTop === 'function' ? yTop : () => yTop;

  // 1) 连续实心后背砌体墙（位于正面后方 -0.32 .. -0.32-wallThick，彻底封死一切背面空腔，零透空！）
  const backA = pt(0, -0.32 - wallThick * 0.5);
  const backB = pt(len, -0.32 - wallThick * 0.5);
  pushSolidWall(colWarm, backA, backB, yBase, yBase, yTopAt(0), yTopAt(1), wallThick, 0);

  const bays = Math.max(1, Math.round(len / bayTarget));
  const bayLen = len / bays;
  const pierW = Math.min(0.82, bayLen * 0.18);

  for (let i = 0; i <= bays; i++) {
    const s = i * bayLen;
    const u = s / len;
    const yt = yTopAt(u);
    if (yt - yFloor < 1.4) continue;
    // 突出浅暖石材结构壁柱（从 -0.36 伸至 +0.10，厚 0.46m 实心体块）
    const p0 = pt(Math.max(0, s - pierW * 0.5), -0.13);
    const p1 = pt(Math.min(len, s + pierW * 0.5), -0.13);
    pushSolidWall(colLight, p0, p1, yBase, yBase, yt, yt, 0.46, 0);
  }

  for (let i = 0; i < bays; i++) {
    const s0 = i * bayLen + pierW * 0.5;
    const s1 = (i + 1) * bayLen - pierW * 0.5;
    if (s1 - s0 < 0.8) continue;
    const u0 = s0 / len;
    const u1 = s1 / len;
    const yt0 = yTopAt(u0);
    const yt1 = yTopAt(u1);
    const ytMin = Math.min(yt0, yt1);
    if (ytMin - yFloor < 1.8) continue;

    const sillY = yFloor + 0.48;
    const lintelY = Math.min(ytMin - 0.36, yFloor + 3.15);

    // 下部暖石墙裙与顶部封实过梁（实心封闭，直抵顶板下沿）
    pushSolidWall(colWarm, pt(s0, -0.14), pt(s1, -0.14), yBase, yBase, sillY, sillY, 0.36, 0);
    if (ytMin > lintelY + 0.08) {
      pushSolidWall(colWarm, pt(s0, -0.14), pt(s1, -0.14), lintelY, lintelY, yt0, yt1, 0.38, 0);
    }

    // 实心 3D 透明玻璃橱窗（厚 0.08m，内凹于壁柱前缘 0.22m，绝不与背墙或金属框共面闪面！）
    if (lintelY - sillY > 0.6) {
      pushSolidWall(colGlass, pt(s0 + 0.04, -0.18), pt(s1 - 0.04, -0.18), sillY, sillY, lintelY, lintelY, 0.08, 0);

      opts.displays?.push({
        a: pt(s0 + .04, -.14), b: pt(s1 - .04, -.14), bottom: sillY, top: lintelY,
      });

      // 金属窗框竖梃与横档（位于玻璃前侧 -0.10）
      const panes = Math.max(2, Math.round((s1 - s0) / 1.65));
      for (let k = 1; k < panes; k++) {
        const sm = mix(s0, s1, k / panes);
        const mp = pt(sm, -0.10);
        colMetal.pushBox(mp[0], (sillY + lintelY) * 0.5, mp[1], 0.09, lintelY - sillY, 0.10, Math.atan2(ux, uz));
      }
      const midBar0 = pt(s0, -0.10);
      const midBar1 = pt(s1, -0.10);
      colMetal.pushStrut([midBar0[0], sillY + 0.04, midBar0[1]], [midBar1[0], sillY + 0.04, midBar1[1]], 0.08, 0.10);
      colMetal.pushStrut([midBar0[0], lintelY - 0.04, midBar0[1]], [midBar1[0], lintelY - 0.04, midBar1[1]], 0.08, 0.10);

      // 外挑古铜金属门头雨棚（突出 +0.58m，呈现精致现代商业立面质感）
      pushSolidWall(colBronze, pt(s0 - 0.12, 0.24), pt(s1 + 0.12, 0.24), lintelY - 0.02, lintelY - 0.02, lintelY + 0.20, lintelY + 0.20, 0.72, 0);
    }

    // 可选底部绿篱花池坐凳（仅用于宽敞中层通廊，不占用窄人行道）
    if (addPlanter && colFoliage && s1 - s0 > 2.2) {
      const ps0 = s0 + 0.25;
      const ps1 = s1 - 0.25;
      pushSolidWall(colLight, pt(ps0, 0.34), pt(ps1, 0.34), yFloor - 0.05, yFloor - 0.05, yFloor + 0.42, yFloor + 0.42, 0.56, 0);
      pushSolidWall(colFoliage, pt(ps0 + 0.12, 0.34), pt(ps1 - 0.12, 0.34), yFloor + 0.40, yFloor + 0.40, yFloor + 0.78, yFloor + 0.78, 0.34, 0);
    }
  }
}

/** 创建基于 mapCtx.mainRiverRings 的高精度岸线 Z 采样器（全覆盖 X ∈ [-585, -160]） */
function createShoreSampler(mapCtx) {
  const rings =
    mapCtx && Array.isArray(mapCtx.mainRiverRings) && mapCtx.mainRiverRings.length > 0
      ? mapCtx.mainRiverRings
      : null;

  if (!rings) {
    return (x) => samplePolylineZ(FALLBACK_SHORE, x);
  }

  const segs = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (Math.max(a[0], b[0]) < -595 || Math.min(a[0], b[0]) > -150) continue;
      if (Math.max(a[1], b[1]) < 430 || Math.min(a[1], b[1]) > 575) continue;
      segs.push([a[0], a[1], b[0], b[1]]);
    }
  }

  if (segs.length === 0) {
    return (x) => samplePolylineZ(FALLBACK_SHORE, x);
  }

  const sampled = [];
  for (let x = -585; x <= -160; x += 2.5) {
    const guide = x <= -445 ? 529 : 524 - (x + 445) * 0.195;
    let bestDist = 48;
    let bestZ = null;
    for (let i = 0; i < segs.length; i++) {
      const [ax, az, bx, bz] = segs[i];
      if ((ax > x) === (bx > x)) continue;
      const z = mix(az, bz, (x - ax) / (bx - ax));
      const d = Math.abs(z - guide);
      if (d < bestDist) {
        bestDist = d;
        bestZ = z;
      }
    }
    sampled.push([x, bestZ !== null ? bestZ : samplePolylineZ(FALLBACK_SHORE, x)]);
  }
  return (x) => samplePolylineZ(sampled, x);
}

/** 构造统一的上层大平台顶面标高查询函数 */
function createDeckHeightFn(datums) {
  const { deckY, cinemaPaving, shopFloor, marketLevel } = datums;
  const rearHeight = (x) =>
    mix(shopFloor, cinemaPaving, clamp((x + 451.0) / 6.4, 0, 1));

  return function deckHeight(x, z) {
    if (x > marketDropXAtZ(z) + 0.05) {
      return marketLevel;
    }
    if (x >= -444.6) {
      const bz = sampleBackZ(x);
      const fz = sampleFrontZ(x);
      const flatEnd = bz + 3.2;
      if (z <= flatEnd) return cinemaPaving;
      const t = clamp((z - flatEnd) / Math.max(1.0, (fz - flatEnd) * 0.55), 0, 1);
      return mix(cinemaPaving, deckY, t);
    }
    const bz = sampleBackZ(x);
    const hz = sampleHingeZ(x);
    if (z >= hz) return deckY;
    const t = clamp((z - bz) / Math.max(1.0, hz - bz), 0, 1);
    return mix(rearHeight(x), deckY, t);
  };
}

/**
 * 严格遵循柳江路净空铁律的高架承重柱放置器：
 * - 自动校验 isInLiujiangRoadClearance(x, z, 5.2 + halfW + 0.38)；
 * - 若标称点落入 ±5.2m 车道净空，则沿道路法线平移至安全区，并二次硬守卫复核。
 */
function pushSafePier(colMain, colCap, x, z, width, yBottom, yTop, placedPiers) {
  const safeMargin = LIUJIANG_RD_CLEAR_HALF_W + width * 0.5 + 0.38;
  let px = x;
  let pz = z;
  if (isInLiujiangRoadClearance(px, pz, safeMargin)) {
    const roadZ = sampleLiujiangRoadZ(px);
    const tangent = sampleLiujiangRoadTangent(px);
    const side = pz < roadZ ? -1 : 1;
    const curDist = distToLiujiangRoad(px, pz);
    const pushDist = safeMargin - curDist + 0.25;
    px += tangent.southX * side * pushDist;
    pz = roadZ + side * (safeMargin + 0.30);
  }
  if (isInLiujiangRoadClearance(px, pz, LIUJIANG_RD_CLEAR_HALF_W + width * 0.5 + 0.15)) {
    return false;
  }
  const h = yTop - yBottom;
  if (h < 0.3) return false;

  const plinthH = Math.min(0.45, h * 0.15);
  colMain.pushBox(px, yBottom + h * 0.5, pz, width, h, width, 0);
  colCap.pushBox(px, yBottom + plinthH * 0.5, pz, width + 0.18, plinthH, width + 0.18, 0);
  colCap.pushBox(px, yTop - 0.18, pz, width + 0.24, 0.36, width + 0.24, 0);

  if (placedPiers) {
    placedPiers.push({ x: px, z: pz, width, dist: distToLiujiangRoad(px, pz) });
  }
  return true;
}

// ── 2. 子组 1：FengqingUpperPlaza（全封闭大平台 + 天窗 + 下穿商街 + 3 梯 + 中层商业通廊 + 绿化叠坡） ──

function buildUpperPlazaGroup(datums, mapCtx, materialLib, deckHeight, placedPiers, beds) {
  const group = new THREE.Group();
  group.name = 'FengqingUpperPlaza';

  const { groundY, roadY, courtY, deckY, cinemaPaving, marketLevel, underpassClearY, midGalleryY } = datums;
  const slabThick = 0.95;

  const colLight = createCollector();
  const colWarm = createCollector();
  const colDark = createCollector();
  const colMetal = createCollector();
  const colGreenRail = createCollector();
  const colGlass = createCollector();
  const colBronze = createCollector();
  const colFoliage = createCollector();
  const colWood = createCollector();

  const retailCols = { colLight, colWarm, colDark, colGlass, colBronze, colMetal, colFoliage };

  const arcade = { windows: [], beams: [] };
  const promenadeFloor = createCollector();
  const plantedRims = [];
  const rimSoil = createCollector();
  const westSkyRing = makeChamferedRing(
    WEST_SKYLIGHT_SPEC.cx, WEST_SKYLIGHT_SPEC.cz,
    WEST_SKYLIGHT_SPEC.rx, WEST_SKYLIGHT_SPEC.rz,
    WEST_SKYLIGHT_SPEC.cxCut, WEST_SKYLIGHT_SPEC.czCut,
    WEST_SKYLIGHT_SPEC.angle
  );
  const eastSkyRing = makeChamferedRing(
    EAST_SKYLIGHT_SPEC.cx, EAST_SKYLIGHT_SPEC.cz,
    EAST_SKYLIGHT_SPEC.rx, EAST_SKYLIGHT_SPEC.rz,
    EAST_SKYLIGHT_SPEC.cxCut, EAST_SKYLIGHT_SPEC.czCut,
    EAST_SKYLIGHT_SPEC.angle
  );
  const stairwellHole = [
    [STAIRWELL_SPEC.minX, STAIRWELL_SPEC.minZ],
    [STAIRWELL_SPEC.maxX, STAIRWELL_SPEC.minZ],
    [STAIRWELL_SPEC.maxX, STAIRWELL_SPEC.maxZ],
    [STAIRWELL_SPEC.minX, STAIRWELL_SPEC.maxZ],
  ];

  // --- 1A. 四分区实心上层平台板（带真实镂空天窗与楼梯井，全部上下封盖 capTop & capBottom） ---
  const westXSet = new Set([-562.0, -557.6, -476.0, -451.0, -444.6]);
  for (let x = -558; x <= -446; x += 4) westXSet.add(x);
  const westXs = [...westXSet].sort((a, b) => a - b);

  // 分区 A：西侧北缓坡裙房衔接区（开出西天窗孔）
  const zoneARing = [
    ...westXs.map((x) => [x, sampleBackZ(x)]),
    ...westXs.slice().reverse().map((x) => [x, sampleHingeZ(x)]),
  ];
  colLight.pushExtrudedPolygon(zoneARing, deckY - slabThick, deckY, {
    holes: [westSkyRing],
    topYFn: (x, z) => deckHeight(x, z),
    bottomYFn: (x, z) => deckHeight(x, z) - slabThick,
  });

  // 分区 B：西侧南平整大平台 deckY = +7.60m（开出西天井楼梯孔）
  const frontWestPts = FRONT_CURVE.filter(([x]) => x >= -562 && x <= -444.6);
  const zoneBRing = [
    ...westXs.map((x) => [x, sampleHingeZ(x)]),
    [-444.6, sampleFrontZ(-444.6)],
    ...frontWestPts.slice().reverse(),
  ];
  colLight.pushExtrudedPolygon(zoneBRing, deckY - slabThick, deckY, {
    holes: [stairwellHole],
    topCollector: promenadeFloor,
  });

  // 分区 C：影城前缓坡高台（北侧 3.2m 保持纯平 cinemaPaving = +6.35m，开出东天窗孔）
  const cinemaBackPts = [
    [-444.6, 408.2],
    [-439.4, 432.6],
    [-380.4, 432.0],
    [-369.8, 429.5],
  ];
  const cinemaFrontPts = [
    [-364.0, 459.5],
    ...FRONT_CURVE.filter(([x]) => x > -444.6 && x < -364.0).reverse(),
    [-444.6, sampleFrontZ(-444.6)],
  ];
  const zoneCRing = [...cinemaBackPts, ...cinemaFrontPts];
  const cinemaZoneTopY = (x, z) => {
    const bz = sampleBackZ(x);
    const fz = sampleFrontZ(x);
    const flatEnd = bz + 3.2;
    if (z <= flatEnd) return cinemaPaving;
    const t = clamp((z - flatEnd) / Math.max(1.0, (fz - flatEnd) * 0.55), 0, 1);
    return mix(cinemaPaving, deckY, t);
  };
  const zoneCFlatBotY = cinemaPaving - slabThick; // +5.40m 水平纯平底板（彻底杜绝下穿柳江路斜三角穿插横梁！）
  colLight.pushExtrudedPolygon(zoneCRing, zoneCFlatBotY, deckY, {
    holes: [eastSkyRing],
    topCollector: promenadeFloor,
    topYFn: cinemaZoneTopY,
    bottomYFn: () => zoneCFlatBotY,
  });

  // 分区 D：东侧 +2.65m 跌级衔接台地（向西扩至 -369.4 完整托住通廊东口，南缘平滑直连 (-344.0, 462.10) 消除 Z 字直角弯！）
  {
    const dPoly = [
      MARKET_DROP_NORTH,
      [-350.1, 426.4],
      [-344.0, 426.4],
      [-344.0, 462.10],
      [-364.0, 463.0],
      [-369.4, 464.5],
      [-369.4, 452.6],
      [-365.4, 452.4],
    ];
    const dV2 = dPoly.map(([x, z]) => new THREE.Vector2(x, z));
    const dFaces = THREE.ShapeUtils.triangulateShape(dV2, []);
    for (const [i0, i1, i2] of dFaces) {
      const p0 = dPoly[i0];
      const p1 = dPoly[i1];
      const p2 = dPoly[i2];
      colLight.pushTri([p0[0], marketLevel, p0[1]], [p1[0], marketLevel, p1[1]], [p2[0], marketLevel, p2[1]], [0, 1, 0]);
      colWarm.pushTri([p0[0], underpassClearY, p0[1]], [p2[0], underpassClearY, p2[1]], [p1[0], underpassClearY, p1[1]], [0, -1, 0]);
    }
    const dEdges = [
      [MARKET_DROP_NORTH, [-350.1, 426.4], [0, 0, -1]],
      [[-350.1, 426.4], [-344.0, 426.4], [0, 0, -1]],
      [[-364.0, 463.0], [-344.0, 462.10], [0.05, 0, 0.99]],
      [[-369.4, 464.5], [-364.0, 463.0], [0.27, 0, 0.96]],
    ];
    for (const [e0, e1, norm] of dEdges) {
      colLight.pushQuad(
        [e0[0], underpassClearY, e0[1]],
        [e1[0], underpassClearY, e1[1]],
        [e1[0], marketLevel, e1[1]],
        [e0[0], marketLevel, e0[1]],
        norm
      );
    }
    // 南缘连续墨绿四杠护栏（从 [-364.0, 2.65, 462.76] 平顺单弧直抵 [-344.0, 2.65, 461.86] 无缝衔接东露台回旋坡道！）
    buildRailingRun(
      colGreenRail,
      [
        [-364.0, marketLevel, 462.76],
        [-344.0, marketLevel, 461.86],
      ],
      0,
      {
        height: 1.08,
        bars: 4,
        postSpacing: 2.2,
        railRadius: 0.028,
        topRailRadius: 0.046,
        postRadius: 0.038,
        bottomClearance: 0.22,
      }
    );
  }

  // 东侧跌级商业橱窗立面（MARKET_DROP Z∈[429.5, 452.6]）：
  // 1. 彻底替换原单面死灰墙，升级为 0.55m 厚全封闭实心现代商业橱窗立面（暖石壁柱 + 透明展窗 + 古铜雨棚 + 绿篱坐台），
  //    严密退缩 0.09m 且顶面严格止于 slabBot - 0.01，零共面 Z-fighting 且零单面穿帮！
  // 2. 南段 Z∈[452.6, 463.0] 形成宽 >10m、高 4.0m 的完全敞开观景门廊，无任何跌落坑！
  // 3. 顶部四杠护栏起于 [-369.42, 6.35, 432.60]，0.00m 闭环衔接欧秀影城东南高台护栏。
  {
    const dropA = [-369.8 - 0.09, 429.5];
    const dropEndU = (452.4 - 429.5) / (459.5 - 429.5);
    const dropB = [mix(MARKET_DROP_NORTH[0], MARKET_DROP_SOUTH[0], dropEndU) - 0.09, 452.4];

    // 面向东露台 (+X) 的实心商业橱窗立面（outSign = -1，顶面精确齐平 zoneC 纯平底板 zoneCFlatBotY - 0.01）
    pushRetailFacadeSegment(
      retailCols,
      dropA,
      dropB,
      marketLevel,
      zoneCFlatBotY - 0.01,
      { outSign: -1, thickness: 0.55, yBase: marketLevel - 0.12, bayWidth: 4.8, planter: true }
    );

    // 门洞北端精致实心转角方柱（位于 dropB 处，Z=452.4，距柳江路中心线 >7.5m，彻底封口且不堵动线）
    const jambTop = zoneCFlatBotY - 0.01;
    colLight.pushBox(dropB[0] - 0.36, (marketLevel + jambTop) * 0.5, dropB[1], 0.72, jambTop - marketLevel, 0.72, 0);

    // 东跌级顶部四杠护栏（起点严格对齐 [-369.42, 6.35, 432.60] 与影城东南 L 形护栏无缝焊合）
    const dropRailPts = [
      [-369.42, cinemaPaving, 432.60],
      [-368.30, cinemaZoneTopY(-368.30, 438.4), 438.40],
      [-366.85, cinemaZoneTopY(-366.85, 445.8), 445.80],
      [-365.40, cinemaZoneTopY(-365.40, 453.2), 453.20],
      [-364.24, deckY, 459.20],
    ];
    buildRailingRun(colMetal, dropRailPts, 0, {
      height: 1.06,
      bars: 4,
      postSpacing: 1.8,
      railRadius: 0.026,
      topRailRadius: 0.044,
      postRadius: 0.036,
      bottomClearance: 0.22,
    });
  }

  // --- 1B. 两处真实镂空采光天窗（玻璃格栅 + 金属框 + 低矮玻璃栏板） ---
  function buildSkylightDetail(spec, ring) {
    const c = Math.cos(spec.angle);
    const s = Math.sin(spec.angle);
    const toWorld = (u, v) => [spec.cx + c * u - s * v, spec.cz + s * u + c * v];
    const outerRim = makeChamferedRing(
      spec.cx, spec.cz,
      spec.rx + 0.32, spec.rz + 0.32,
      spec.cxCut, spec.czCut,
      spec.angle
    );
    const innerGlass = makeChamferedRing(
      spec.cx, spec.cz,
      spec.rx - 0.22, spec.rz - 0.22,
      Math.max(0.4, spec.cxCut - 0.15), Math.max(0.4, spec.czCut - 0.15),
      spec.angle
    );

    colDark.pushExtrudedPolygon(outerRim, 0, 1, {
      holes: [ring],
      topYFn: (x, z) => deckHeight(x, z) + 0.26,
      bottomYFn: (x, z) => (x >= -444.6 ? zoneCFlatBotY : deckHeight(x, z) - slabThick),
    });

    const glassTopY = (x, z) => {
      const dx = x - spec.cx;
      const dz = z - spec.cz;
      const distNorm = Math.min(1, Math.hypot(dx / spec.rx, dz / spec.rz));
      return deckHeight(x, z) + 0.08 + (1 - distNorm * distNorm) * 0.18;
    };
    colGlass.pushExtrudedPolygon(innerGlass, 0, 1, {
      topYFn: (x, z) => glassTopY(x, z),
      bottomYFn: (x, z) => glassTopY(x, z) - 0.08,
    });

    const spacing = 2.4;
    for (let u = -spec.rx + spacing; u < spec.rx - 0.5; u += spacing) {
      const ratio = Math.max(0, (Math.abs(u) - (spec.rx - spec.cxCut)) / Math.max(0.1, spec.cxCut));
      const vLim = spec.rz - ratio * spec.czCut - 0.25;
      if (vLim <= 0.5) continue;
      const p0 = toWorld(u, -vLim);
      const p1 = toWorld(u, vLim);
      const pm = toWorld(u, 0);
      const y0 = glassTopY(p0[0], p0[1]) + 0.04;
      const ym = glassTopY(pm[0], pm[1]) + 0.04;
      const y1 = glassTopY(p1[0], p1[1]) + 0.04;
      colMetal.pushStrut([p0[0], y0, p0[1]], [pm[0], ym, pm[1]], 0.09, 0.10);
      colMetal.pushStrut([pm[0], ym, pm[1]], [p1[0], y1, p1[1]], 0.09, 0.10);
    }
    for (let v = -spec.rz + spacing; v < spec.rz - 0.5; v += spacing) {
      const ratio = Math.max(0, (Math.abs(v) - (spec.rz - spec.czCut)) / Math.max(0.1, spec.czCut));
      const uLim = spec.rx - ratio * spec.cxCut - 0.25;
      if (uLim <= 0.5) continue;
      const p0 = toWorld(-uLim, v);
      const p1 = toWorld(uLim, v);
      const pm = toWorld(0, v);
      const y0 = glassTopY(p0[0], p0[1]) + 0.04;
      const ym = glassTopY(pm[0], pm[1]) + 0.04;
      const y1 = glassTopY(p1[0], p1[1]) + 0.04;
      colMetal.pushStrut([p0[0], y0, p0[1]], [pm[0], ym, pm[1]], 0.08, 0.09);
      colMetal.pushStrut([pm[0], ym, pm[1]], [p1[0], y1, p1[1]], 0.08, 0.09);
    }

    const railPts = ring.map(([x, z]) => [x, deckHeight(x, z) + 0.26, z]);
    buildRailingRun(colMetal, railPts, 0, {
      height: 0.86,
      bars: 2,
      postSpacing: 2.2,
      railRadius: 0.024,
      topRailRadius: 0.040,
      postRadius: 0.032,
      bottomClearance: 0.08,
      closed: true,
    });
    // 实心双面玻璃安全栏板（厚 0.04m，零单面透空）
    for (let i = 0; i < railPts.length; i++) {
      const a = railPts[i];
      const b = railPts[(i + 1) % railPts.length];
      pushSolidWall(colGlass, [a[0], a[2]], [b[0], b[2]], a[1] + 0.08, b[1] + 0.08, a[1] + 0.80, b[1] + 0.80, 0.04, 0);
    }
  }

  buildSkylightDetail(WEST_SKYLIGHT_SPEC, westSkyRing);
  buildSkylightDetail(EAST_SKYLIGHT_SPEC, eastSkyRing);

  // --- 1C. 上层平台南缘压顶、绿带与护栏 + 西端精雕实心立面墙（X = -562，彻底零闪面！） ---
  const rimSegments = [];
  let curSeg = [];
  for (let i = 0; i < FRONT_CURVE.length; i++) {
    const pt = FRONT_CURVE[i];
    const [x, z] = pt;
    const isStairMouth = x > -515.8 && x < -503.2;
    const isMarketDrop = x > -363.8;
    const lipY = deckY;

    if (!isMarketDrop && i < FRONT_CURVE.length - 1 && FRONT_CURVE[i + 1][0] <= -363.8) {
      const nxt = FRONT_CURVE[i + 1];
      const yMid = lipY;
      const dx = nxt[0] - x;
      const dz = nxt[1] - z;
      const len = Math.hypot(dx, dz) || 1;
      const outX = -dz / len;
      const outZ = dx / len;
      const aOut = [x + outX * 0.14, z + outZ * 0.14];
      const bOut = [nxt[0] + outX * 0.14, nxt[1] + outZ * 0.14];
      colDark.pushQuad(
        [aOut[0], yMid - 0.96, aOut[1]],
        [bOut[0], yMid - 0.96, bOut[1]],
        [bOut[0], yMid - 0.36, bOut[1]],
        [aOut[0], yMid - 0.36, aOut[1]],
        [outX, 0, outZ]
      );
      colLight.pushQuad(
        [aOut[0], yMid - 0.36, aOut[1]],
        [bOut[0], yMid - 0.36, bOut[1]],
        [bOut[0], yMid + 0.24, bOut[1]],
        [aOut[0], yMid + 0.24, aOut[1]],
        [outX, 0, outZ]
      );
      colDark.pushQuad(
        [x, yMid - 0.96, z],
        [nxt[0], yMid - 0.96, nxt[1]],
        [bOut[0], yMid - 0.96, bOut[1]],
        [aOut[0], yMid - 0.96, aOut[1]],
        [0, -1, 0]
      );

      const inPlantedRim =
        !isStairMouth &&
        !(x >= CINEMA_EMBANKMENT_X[0] && nxt[0] <= CINEMA_EMBANKMENT_X[1]);
      if (inPlantedRim) {
        const aIn = [x - outX * 1.25, z - outZ * 1.25];
        const bIn = [nxt[0] - outX * 1.25, nxt[1] - outZ * 1.25];
        colLight.pushQuad(
          [aOut[0], yMid + 0.24, aOut[1]],
          [bOut[0], yMid + 0.24, bOut[1]],
          [bIn[0], yMid + 0.24, bIn[1]],
          [aIn[0], yMid + 0.24, aIn[1]],
          [0, 1, 0]
        );
        colWarm.pushQuad(
          [bIn[0], yMid, bIn[1]],
          [aIn[0], yMid, aIn[1]],
          [aIn[0], yMid + 0.24, aIn[1]],
          [bIn[0], yMid + 0.24, bIn[1]],
          [-outX, 0, -outZ]
        );
        const gA0 = [x - outX * 0.42, z - outZ * 0.42];
        const gB0 = [nxt[0] - outX * 0.42, nxt[1] - outZ * 0.42];
        const gA1 = [x - outX * 1.05, z - outZ * 1.05];
        const gB1 = [nxt[0] - outX * 1.05, nxt[1] - outZ * 1.05];
        plantedRims.push({ x, z, dx, dz, len, outX, outZ });
        rimSoil.pushQuad(
          [gA0[0], yMid + 0.26, gA0[1]],
          [gB0[0], yMid + 0.26, gB0[1]],
          [gB1[0], yMid + 0.26, gB1[1]],
          [gA1[0], yMid + 0.26, gA1[1]],
          [0, 1, 0]
        );
      } else {
        const aIn = [x - outX * 0.45, z - outZ * 0.45];
        const bIn = [nxt[0] - outX * 0.45, nxt[1] - outZ * 0.45];
        colLight.pushQuad(
          [aOut[0], yMid + 0.24, aOut[1]],
          [bOut[0], yMid + 0.24, bOut[1]],
          [bIn[0], yMid + 0.24, bIn[1]],
          [aIn[0], yMid + 0.24, aIn[1]],
          [0, 1, 0]
        );
        colWarm.pushQuad(
          [bIn[0], yMid, bIn[1]],
          [aIn[0], yMid, aIn[1]],
          [aIn[0], yMid + 0.24, aIn[1]],
          [bIn[0], yMid + 0.24, bIn[1]],
          [-outX, 0, -outZ]
        );
      }
    }

    if (isStairMouth || isMarketDrop) {
      if (curSeg.length >= 2) rimSegments.push(curSeg);
      curSeg = [];
    } else {
      curSeg.push([x, lipY + 0.24, z - 0.24]);
    }
  }
  if (curSeg.length >= 2) rimSegments.push(curSeg);
  for (const seg of rimSegments) {
    buildRailingRun(colMetal, seg, 0, {
      height: 0.90,
      bars: 3,
      postSpacing: 2.3,
      railRadius: 0.026,
      topRailRadius: 0.044,
      postRadius: 0.036,
      bottomClearance: 0.24,
    });
  }

  // 平台西端实心精雕封边立面（X = -562.0，严格嵌入 sampleHingeZ(-562) 跟随 zoneA 实际斜率，彻底消灭锯齿与三角形蓝天漏缝！）
  {
    const x = -562.0;
    const z0 = sampleBackZ(x);
    const z1 = sampleFrontZ(x);
    const hingeZ = sampleHingeZ(x); // 精确对齐 zoneA 斜坡转折点 (430.03)！
    const roadZ = sampleLiujiangRoadZ(x);
    const breaks = [z0, hingeZ, 434.0, 437.0, Math.min(z1, roadZ - 6.2), z1]
      .filter((v, idx, arr) => v >= z0 && v <= z1 && (idx === 0 || v > arr[idx - 1] + 0.2))
      .sort((a, b) => a - b);

    for (let i = 1; i < breaks.length; i++) {
      const za = breaks[i - 1];
      const zb = breaks[i];
      const zm = (za + zb) * 0.5;
      const ya = deckHeight(x, za);
      const yb = deckHeight(x, zb);
      const yTopA = ya - slabThick - 0.01;
      const yTopB = yb - slabThick - 0.01;
      const inRoadSpan = Math.abs(zm - roadZ) < 6.2;
      const botY = inRoadSpan ? Math.max(groundY - 0.5, underpassClearY) : groundY - 0.65;

      // 实心 0.55m 厚暖石主墙（严格紧贴 zoneA/zoneB 斜顶或平顶下沿 -0.01m，0.00m 无缝隙零闪烁！）
      if (Math.max(yTopA, yTopB) > botY + 0.15) {
        const clampedTopA = Math.max(botY + 0.12, yTopA);
        const clampedTopB = Math.max(botY + 0.12, yTopB);
        pushSolidWall(colWarm, [x + 0.275, za], [x + 0.275, zb], botY, botY, clampedTopA, clampedTopB, 0.55, 0);

        if (!inRoadSpan) {
          // 底部连续花岗岩踢脚线脚（外凸 0.10m）
          const plinthTopA = Math.min(clampedTopA - 0.04, groundY + 0.62);
          const plinthTopB = Math.min(clampedTopB - 0.04, groundY + 0.62);
          if (Math.max(plinthTopA, plinthTopB) > botY + 0.15) {
            pushSolidWall(colDark, [x - 0.04, za], [x - 0.04, zb], botY, botY, Math.max(botY + 0.05, plinthTopA), Math.max(botY + 0.05, plinthTopB), 0.12, 0);
          }
          // 严格平行斜檐的顶部连续石材压顶线脚（绝不起锯齿！）
          pushSolidWall(colLight, [x - 0.06, za], [x - 0.06, zb], Math.max(botY, clampedTopA - 0.24), Math.max(botY, clampedTopB - 0.24), clampedTopA, clampedTopB, 0.16, 0);

          const segSpan = zb - za;
          const pilasterCount = Math.max(1, Math.round(segSpan / 6.0));
          const stepZ = segSpan / pilasterCount;
          for (let p = 0; p <= pilasterCount; p++) {
            const pz = za + p * stepZ;
            const zL = Math.max(za, pz - 0.22);
            const zR = Math.min(zb, pz + 0.22);
            if (zR - zL < 0.08) continue;
            const pyTopL = deckHeight(x, zL) - slabThick - 0.01;
            const pyTopR = deckHeight(x, zR) - slabThick - 0.01;
            if (Math.min(pyTopL, pyTopR) > groundY + 1.0) {
              // 壁柱顶同样严格按真实斜率斜切，与檐下线脚 0.00m 严丝合缝！
              pushSolidWall(colLight, [x - 0.07, zL], [x - 0.07, zR], groundY - 0.4, groundY - 0.4, pyTopL, pyTopR, 0.18, 0);
            }
          }
          // 壁柱间平行斜切浅暖凹龛框线（顶边严格平行斜檐，绝不产生平顶锯齿！）
          for (let p = 0; p < pilasterCount; p++) {
            const pza = za + p * stepZ + 0.55;
            const pzb = za + (p + 1) * stepZ - 0.55;
            if (pzb - pza < 1.2) continue;
            const pyTopA = deckHeight(x, pza) - slabThick - 0.48;
            const pyTopB = deckHeight(x, pzb) - slabThick - 0.48;
            const pyBot = groundY + 0.92;
            if (Math.min(pyTopA, pyTopB) - pyBot > 1.1) {
              pushSolidWall(colLight, [x - 0.04, pza], [x - 0.04, pzb], pyBot, pyBot, pyBot + 0.15, pyBot + 0.15, 0.10, 0);
              pushSolidWall(colLight, [x - 0.04, pza], [x - 0.04, pzb], pyTopA - 0.15, pyTopB - 0.15, pyTopA, pyTopB, 0.10, 0);
              pushSolidWall(colDark, [x - 0.02, pza + 0.12], [x - 0.02, pzb - 0.12], pyBot + 0.15, pyBot + 0.15, pyTopA - 0.15, pyTopB - 0.15, 0.05, 0);
            }
          }
        }
      }
    }

    // 西端连续不断裂的四杠顶部护栏（北段严格随斜坡折过 hingeZ 至落梯上口 434.0；南段从 437.0 延至南唇 459.4！）
    const westRailOpts = { height: 1.06, bars: 4, postSpacing: 2.0, railRadius: 0.026, topRailRadius: 0.044, postRadius: 0.036, bottomClearance: 0.22 };
    buildRailingRun(colMetal, [
      [x + 0.24, deckHeight(x, z0) + 0.02, z0],
      [x + 0.24, deckY + 0.02, hingeZ],
      [x + 0.24, deckY + 0.02, 434.0],
    ], 0, westRailOpts);
    buildRailingRun(colMetal, [
      [x + 0.24, deckY + 0.02, 437.0],
      [x + 0.24, deckY + 0.02, z1 - 0.24],
    ], 0, westRailOpts);
  }

  // 保留拼花步带的高度和边界，纳入同一地面批次，避免横穿树下灯池的黑条。
  const firstAccent = promenadeFloor.triangleCount * 3;
  const accentStrips = [
    [[-555, 448], [-538, 438]],
    [[-515, 452], [-496, 445], [-470, 442], [-442, 437]],
    [[-438, 442], [-408, 440], [-378, 437]],
    [[-405, 452], [-382, 454], [-365, 454]],
  ];
  for (const strip of accentStrips) {
    for (let i = 0; i < strip.length - 1; i++) {
      const [ax, az] = strip[i];
      const [bx, bz] = strip[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * 0.42;
      const nz = (dx / len) * 0.42;
      const yA = deckHeight(ax, az) + 0.025;
      const yB = deckHeight(bx, bz) + 0.025;
      promenadeFloor.pushQuad(
        [ax - nx, yA, az - nz],
        [bx - nx, yB, bz - nz],
        [bx + nx, yB, bz + nz],
        [ax + nx, yA, az + nz],
        [0, 1, 0]
      );
    }
  }

  // --- 1D. 跨柳江路高架承重列柱 + 封闭式下穿底商街景 + 南北明亮连廊步道（100% 严守 ±5.2m 净空！） ---
  const pierStationsX = [
    -556, -548, -540, -532, -523.5, -518, -510, -501.4, -489.4, -476, -461,
    -446, -431, -416, -408, -398, -388, -378, -368, -358, -348,
  ];
  for (const x of pierStationsX) {
    const roadZ = sampleLiujiangRoadZ(x);
    const fz = sampleFrontZ(x);
    const bz = sampleBackZ(x);

    // 北排立柱（贴近北侧底商廊柱线，距道路中心线 >= 6.4m）
    const northZ = Math.min(roadZ - 6.45, Math.max(bz + 1.8, fz - 12.0));
    if (northZ > bz + 0.8 && northZ < fz - 1.0 && !(x > -531.5 && x < -517.5)) {
      const isDropN = x > marketDropXAtZ(northZ);
      const topY = isDropN ? underpassClearY : x >= -444.6 ? zoneCFlatBotY : deckHeight(x, northZ) - slabThick;
      if (topY > courtY + 1.8) {
        pushSafePier(colWarm, colLight, x, northZ, 0.72, courtY - 0.6, topY, placedPiers);
      }
    }

    // 南排立柱（中层步行通廊区间 X∈[-408,-364] 退至通廊北墙内侧确保 0 柱阻挡！）
    const inMidProm = x >= -408.0 && x <= -364.0;
    const southZ = inMidProm ? roadZ + 6.45 : Math.max(roadZ + 6.45, fz - 2.0);
    if (southZ <= fz - 0.6) {
      const isDrop = x > marketDropXAtZ(southZ);
      const topY = isDrop ? underpassClearY : x >= -444.6 ? zoneCFlatBotY : deckY - slabThick;
      pushSafePier(colWarm, colLight, x, southZ, 0.74, courtY - 0.6, topY, placedPiers);
    }

    // 横跨柳江路上空的浅暖石材预应力承重肋梁（顶面严密贴合各区纯平底板，绝不与斜顶穿插！）
    const beamNorthZ = Math.max(bz + 1.2, roadZ - 7.4);
    const beamSouthZ = Math.min(fz - 1.0, roadZ + 7.4);
    if (beamSouthZ - beamNorthZ > 2.0) {
      const midZ = (beamNorthZ + beamSouthZ) * 0.5;
      const isDrop = x > marketDropXAtZ(midZ);
      const slabBot = isDrop ? underpassClearY : x >= -444.6 ? zoneCFlatBotY : deckY - slabThick;
      const beamH = isDrop ? 0.44 : 0.50;
      arcade.beams.push({ x, z: midZ, bottom: slabBot - beamH - .01, half: .27, extent: (beamSouthZ - beamNorthZ) / 2 });
      colWarm.pushBox(x, slabBot - beamH * 0.5 - 0.01, midZ, 0.54, beamH, beamSouthZ - beamNorthZ, 0);
    }
  }

  // 下穿柳江路北侧连续实心沿街商业橱窗立面（100% 严密收于上层平台弧线以内，绝不探出平台外露无顶空坑！）
  // 西弧段 X∈[-561.4,-531.2] 沿 sampleFrontZ(x)-1.15 贴合弧形大平台檐口正下方收口，外侧形成明亮开敞商铺前场；
  // 东段 X∈[-517.8,-344.2] 沿 roadZ-6.75 紧贴柳江路北缘封闭，西天井南口 X∈[-531,-518] 保留 13m 宽步行门廊！
  {
    const sidewalkY = roadY + 0.14; // -1.88m
    const northShopZAt = (x) => Math.min(sampleLiujiangRoadZ(x) - 6.75, sampleFrontZ(x) - 1.15);

    const northShopRuns = [
      [-561.4, -554.0],
      [-554.0, -546.0],
      [-546.0, -538.0],
      [-538.0, -531.2],
      [-517.8, -446.3],
      [-446.3, -369.5],
      [-369.5, -344.2],
    ];
    for (const [xA, xB] of northShopRuns) {
      const zA = northShopZAt(xA);
      const zB = northShopZAt(xB);
      pushRetailFacadeSegment(
        retailCols,
        [xA, zA],
        [xB, zB],
        sidewalkY,
        (u) => {
          const px = mix(xA, xB, u);
          const pz = mix(zA, zB, u);
          const isDrop = px > marketDropXAtZ(pz);
          if (isDrop) return underpassClearY - 0.01;
          if (px >= -444.6) return zoneCFlatBotY - 0.01;
          return deckHeight(px, pz) - slabThick - 0.01;
        },
        { outSign: 1, thickness: 0.60, yBase: groundY - 0.70, bayWidth: 7.4, planter: false, displays: arcade.windows }
      );
    }

    // 柳江路车行道 (±5.2m) 南北两侧明亮实心连廊人行步道与西弧开敞商铺前场（严守 >= 5.38m 零沥青重叠！）
    const swXs = [-562, -554, -546, -538, -531.2, -520, -500, -475, -446.3, -420, -395, -370, -350.1, -344];
    for (let i = 1; i < swXs.length; i++) {
      const x0 = swXs[i - 1];
      const x1 = swXs[i];
      const r0 = sampleLiujiangRoadZ(x0);
      const r1 = sampleLiujiangRoadZ(x1);
      // 北侧连廊人行步道（北缘延展至弧形商铺墙脚 northShopZAt，彻底封实地面并形成宽敞前场！）
      const nBack0 = northShopZAt(x0) - 0.20;
      const nBack1 = northShopZAt(x1) - 0.20;
      const northSwRing = [
        [x0, nBack0],
        [x1, nBack1],
        [x1, r1 - 5.38],
        [x0, r0 - 5.38],
      ];
      colLight.pushExtrudedPolygon(northSwRing, groundY - 0.65, sidewalkY);
      const northCurb = [
        [x0, r0 - 5.60],
        [x1, r1 - 5.60],
        [x1, r1 - 5.38],
        [x0, r0 - 5.38],
      ];
      colWarm.pushExtrudedPolygon(northCurb, sidewalkY - 0.02, sidewalkY + 0.05);

      // 南侧连廊人行步道（Z ∈ [roadZ + 5.38, roadZ + 7.20]）
      const southSwRing = [
        [x0, r0 + 5.38],
        [x1, r1 + 5.38],
        [x1, r1 + 7.20],
        [x0, r0 + 7.20],
      ];
      colLight.pushExtrudedPolygon(southSwRing, groundY - 0.65, courtY - 0.04);
    }

    // 西侧商业底板北封边（精确止于平台弧线以内 northShopZAt(-562.0)，杜绝探出檐口）
    const zNW0 = sampleBackZ(-562.0);
    const zNW1 = northShopZAt(-562.0);
    if (zNW1 > zNW0 + 1.0) {
      pushSolidWall(colWarm, [-561.7, zNW0], [-561.7, zNW1], groundY - 0.65, groundY - 0.65, deckHeight(-562, zNW0) - slabThick - 0.01, deckHeight(-562, zNW1) - slabThick - 0.01, 0.55, 0);
    }
  }

  // --- 1E. 西侧标志性 4 跑大弧形下江台阶 (X∈[-516,-501], Z∈[478,515]，全实心封底) ---
  {
    const headL = [-516.0, 478.0];
    const headR = [-503.0, 478.0];
    const toeL = [-515.0, 515.0];
    const toeR = [-501.0, 515.0];
    const bow = -2.0;
    const flights = 4;
    const stepsPerFlight = 13;
    const totalSteps = flights * stepsPerFlight;
    const landingFrac = 0.068;
    const runPerStep = (1 - landingFrac * (flights - 1)) / totalSteps;

    const cuts = [{ t: 0, y: deckY }];
    let t = 0;
    let stepIdx = 0;
    for (let f = 0; f < flights; f++) {
      for (let s = 0; s < stepsPerFlight; s++) {
        t += runPerStep;
        stepIdx++;
        cuts.push({ t, y: mix(deckY, courtY, stepIdx / totalSteps) });
      }
      if (f < flights - 1) {
        t += landingFrac;
        cuts.push({ t, y: cuts[cuts.length - 1].y });
      }
    }

    const sweep = (p0, p1, u) => [
      mix(p0[0], p1[0], u) + bow * Math.sin(Math.PI * u),
      mix(p0[1], p1[1], u),
    ];

    const leftRailPts = [];
    const rightRailPts = [];
    const midRailPts = [];
    const solidFloorY = courtY - 0.65;

    for (let i = 0; i < cuts.length - 1; i++) {
      const c0 = cuts[i];
      const c1 = cuts[i + 1];
      const a = sweep(headL, toeL, c0.t);
      const b = sweep(headR, toeR, c0.t);
      const c = sweep(headR, toeR, c1.t);
      const d = sweep(headL, toeL, c1.t);
      const yTop = c0.y;
      const yNext = c1.y;

      colLight.pushQuad([a[0], yTop, a[1]], [d[0], yTop, d[1]], [c[0], yTop, c[1]], [b[0], yTop, b[1]], [0, 1, 0]);
      if (yTop - yNext > 0.002) {
        colDark.pushQuad([d[0], yNext, d[1]], [c[0], yNext, c[1]], [c[0], yTop, c[1]], [d[0], yTop, d[1]], [0, 0, 1]);
      }

      // 实心封底两侧石砌梯帮挡墙（直插至 courtY - 0.65m）
      const cheekW = 0.58;
      const cheekLift = 0.62;
      const aIn = [a[0] + cheekW, a[1]];
      const dIn = [d[0] + cheekW, d[1]];
      colWarm.pushQuad([a[0], solidFloorY, a[1]], [d[0], solidFloorY, d[1]], [d[0], yNext + cheekLift, d[1]], [a[0], yTop + cheekLift, a[1]], [-1, 0, 0]);
      colLight.pushQuad([a[0], yTop + cheekLift, a[1]], [d[0], yNext + cheekLift, d[1]], [dIn[0], yNext + cheekLift, dIn[1]], [aIn[0], yTop + cheekLift, aIn[1]], [0, 1, 0]);
      colWarm.pushQuad([aIn[0], yTop, aIn[1]], [aIn[0], yTop + cheekLift, aIn[1]], [dIn[0], yNext + cheekLift, dIn[1]], [dIn[0], yNext, dIn[1]], [1, 0, 0]);

      const bIn = [b[0] - cheekW, b[1]];
      const cIn = [c[0] - cheekW, c[1]];
      colWarm.pushQuad([c[0], solidFloorY, c[1]], [b[0], solidFloorY, b[1]], [b[0], yTop + cheekLift, b[1]], [c[0], yNext + cheekLift, c[1]], [1, 0, 0]);
      colLight.pushQuad([bIn[0], yTop + cheekLift, bIn[1]], [cIn[0], yNext + cheekLift, cIn[1]], [c[0], yNext + cheekLift, c[1]], [b[0], yTop + cheekLift, b[1]], [0, 1, 0]);
      colWarm.pushQuad([bIn[0], yTop, bIn[1]], [cIn[0], yNext, cIn[1]], [cIn[0], yNext + cheekLift, cIn[1]], [bIn[0], yTop + cheekLift, bIn[1]], [-1, 0, 0]);

      // 底面实心封板，确保任何视角钻到台阶下无透空
      colWarm.pushQuad([a[0], solidFloorY, a[1]], [b[0], solidFloorY, b[1]], [c[0], solidFloorY, c[1]], [d[0], solidFloorY, d[1]], [0, -1, 0]);

      if (i === 0) {
        colWarm.pushQuad([a[0], solidFloorY, a[1]], [b[0], solidFloorY, b[1]], [b[0], yTop, b[1]], [a[0], yTop, a[1]], [0, 0, -1]);
      }
      if (i === cuts.length - 2) {
        colWarm.pushQuad([d[0], solidFloorY, d[1]], [c[0], solidFloorY, c[1]], [c[0], yNext, c[1]], [d[0], yNext, d[1]], [0, 0, 1]);
      }

      if (i % 4 === 0 || i === cuts.length - 2) {
        leftRailPts.push([a[0] + cheekW * 0.5, yTop + cheekLift, a[1]]);
        rightRailPts.push([b[0] - cheekW * 0.5, yTop + cheekLift, b[1]]);
        midRailPts.push([(a[0] + b[0]) * 0.5, yTop, (a[1] + b[1]) * 0.5]);
      }
    }
    const endL = sweep(headL, toeL, 1);
    const endR = sweep(headR, toeR, 1);
    leftRailPts.push([endL[0] + 0.29, courtY + 0.62, endL[1]]);
    rightRailPts.push([endR[0] - 0.29, courtY + 0.62, endR[1]]);
    midRailPts.push([(endL[0] + endR[0]) * 0.5, courtY, (endL[1] + endR[1]) * 0.5]);

    buildRailingRun(colMetal, leftRailPts, 0, { height: 0.52, bars: 2, postSpacing: 2.6, railRadius: 0.026, topRailRadius: 0.040 });
    buildRailingRun(colMetal, rightRailPts, 0, { height: 0.52, bars: 2, postSpacing: 2.6, railRadius: 0.026, topRailRadius: 0.040 });
    buildRailingRun(colMetal, midRailPts, 0, { height: 0.92, bars: 2, postSpacing: 2.8, railRadius: 0.024, topRailRadius: 0.038 });
  }

  // --- 1F. 西侧天井直跑楼梯 + 明亮下沉采光中庭 + 直通柳江路北人行道的 3.4m 净高步行过廊 ---
  {
    const { minX, maxX, minZ, maxZ, stairWest, stairEast } = STAIRWELL_SPEC;
    const upperY = deckY;
    const stairCX = (stairWest + stairEast) * 0.5;
    const stairW = stairEast - stairWest;
    const runTotal = maxZ - minZ;
    const landLen = 1.1;
    const flightLen = (runTotal - 2 * landLen) / 3;
    const flightDrop = (upperY - courtY) / 3;

    let zCur = minZ;
    let yCur = upperY;
    for (let f = 0; f < 3; f++) {
      const zEnd = zCur + flightLen;
      const yEnd = yCur - flightDrop;
      buildStairFlight(colLight, {
        start: [stairCX, zCur],
        end: [stairCX, zEnd],
        y0: yCur,
        y1: yEnd,
        width: stairW,
        stepCount: 16,
        solidBase: true,
        baseY: courtY - 0.6,
      });
      for (const rx of [stairWest + 0.14, stairEast - 0.14]) {
        buildRailingRun(
          colMetal,
          [
            [rx, yCur, zCur],
            [rx, yEnd, zEnd],
          ],
          0,
          { height: 0.95, bars: 2, postSpacing: 2.4, railRadius: 0.024, topRailRadius: 0.038 }
        );
      }
      zCur = zEnd;
      yCur = yEnd;
      if (f < 2) {
        colLight.pushAABB(stairWest, courtY - 0.6, zCur, stairEast, yCur, zCur + landLen);
        zCur += landLen;
      }
    }

    // 1) 西侧 1m 实心石材梯井墙（X∈[-532,-531]）
    colWarm.pushAABB(minX, courtY - 0.65, minZ, stairWest, upperY - slabThick - 0.01, maxZ);

    // 2) 东侧明亮下沉采光中庭（X∈[-525,-516], Z∈[432,450]，浅暖双色石材拼花 + 中心景观树池坐凳）
    colLight.pushAABB(stairEast, courtY - 0.65, minZ, maxX, courtY, maxZ);
    // 拼花暖石边框装饰
    colWarm.pushAABB(stairEast + 0.8, courtY + 0.008, minZ + 0.8, maxX - 0.8, courtY + 0.022, maxZ - 0.8);
    // 下沉中庭东北角树池花台坐凳（微移至 -519.0, 437.5 且树干抬高 +1.2m，确保西天井南口走出视线 100% 通透直望江景！）
    const atX = -519.0;
    const atZ = 437.5;
    colLight.pushBox(atX, courtY + 0.24, atZ, 2.6, 0.48, 3.6, 0);
    colWarm.pushBox(atX, courtY + 0.48, atZ, 2.8, 0.08, 3.8, 0);
    colFoliage.pushBox(atX, courtY + 0.68, atZ, 1.8, 0.40, 2.8, 0);
    // 中庭观赏高杆乔木（柔光风格化多层叶簇树冠，冠底抬升至 courtY + 3.55m，完全高于人眼视线）
    group.add(createSampleTrees([{ x: atX, y: courtY + 0.55, z: atZ, scale: 1.02 }], materialLib, 'UpperPlazaAtriumTreeCrown'));

    // 3) 实心 0.55m 厚天井东墙与北墙 + 透明底商橱窗立面（100% 实心封闭，彻底消除单面纸片墙！）
    const wallTopY = upperY - slabThick - 0.01;
    // 东墙（X = maxX = -516，朝西 -X 面向中庭）
    pushRetailFacadeSegment(retailCols, [maxX, minZ], [maxX, maxZ], courtY, wallTopY, {
      outSign: 1, // a->b 朝 +Z，右手朝 -X
      thickness: 0.55,
      yBase: courtY - 0.65,
      bayWidth: 5.8,
      planter: false,
      displays: arcade.windows,
    });
    // 北墙（Z = minZ = 432，X ∈ [stairEast, maxX]，朝南 +Z 面向中庭）
    pushRetailFacadeSegment(retailCols, [stairEast, minZ], [maxX, minZ], courtY, wallTopY, {
      outSign: 1, // a->b 朝 +X，右手朝 +Z
      thickness: 0.55,
      yBase: courtY - 0.65,
      bayWidth: 4.5,
      planter: false,
      displays: arcade.windows,
    });

    // 4) 南口打通宽 13m × 净高 3.45m 明亮实心步行过廊（X∈[-531,-518], Z=450..roadZ-6.75），严密收于大平台檐口下！
    const passWest = -531.0;
    const passEast = -518.0;
    const passEndZ = sampleLiujiangRoadZ(-524.5) - 6.75; // 精确衔接柳江路北侧连廊步道！
    const passWestRoofEndZ = Math.min(passEndZ, sampleFrontZ(passWest) - 0.90); // 确保过廊西侧顶墙 100% 位于上层大平台檐口以内！
    const passCeilY = courtY + 3.45; // +1.69m，宽敞 3.45m 净高！
    const swY = roadY + 0.14; // -1.88m

    // 过廊浅石材平缓坡道地坪（从 courtY -1.76m 平顺过渡至北人行道 -1.88m）
    colLight.pushExtrudedPolygon(
      [
        [passWest, maxZ],
        [passEast, maxZ],
        [passEast, passEndZ + 0.4],
        [passWest, passEndZ + 0.4],
      ],
      groundY - 0.65,
      courtY,
      {
        topYFn: (x, z) => mix(courtY, swY, clamp((z - maxZ) / Math.max(0.5, passEndZ - maxZ), 0, 1)),
      }
    );
    // 过廊东西两侧 0.55m 实心侧墙 + 顶部实心吊顶封板（严密收于大平台弧线以内，绝不露无顶空壳）
    pushSolidWall(colWarm, [passWest - 0.28, maxZ], [passWest - 0.28, passWestRoofEndZ], groundY - 0.65, groundY - 0.65, wallTopY, wallTopY, 0.55, 0);
    pushSolidWall(colWarm, [passEast + 0.28, maxZ], [passEast + 0.28, passEndZ], groundY - 0.65, groundY - 0.65, wallTopY, wallTopY, 0.55, 0);
    // 过廊顶板与南门洞上方实心封墙（passCeilY .. wallTopY）
    colLight.pushAABB(passWest - 0.2, passCeilY, maxZ, passEast + 0.2, passCeilY + 0.35, passWestRoofEndZ);
    colWarm.pushAABB(passWest - 0.2, passCeilY + 0.35, maxZ, passEast + 0.2, wallTopY, maxZ + 0.55);
    colWarm.pushAABB(passEast, courtY - 0.65, maxZ - 0.28, maxX + 0.5, wallTopY, maxZ + 0.28);
    // 过廊门楣古铜装饰横梁（清晰视觉导向标志）
    colBronze.pushAABB(passWest, passCeilY - 0.14, passWestRoofEndZ - 0.25, passEast, passCeilY + 0.12, passWestRoofEndZ + 0.25);

    arcade.portal = { x: (passWest + passEast) / 2, y: passCeilY + .12, z: passWestRoofEndZ };

    // 井口安全栏杆（留出北侧楼梯入口 [stairWest, stairEast]）
    buildRailingRun(colMetal, [[stairWest, upperY, minZ], [minX, upperY, minZ], [minX, upperY, maxZ], [maxX, upperY, maxZ], [maxX, upperY, minZ], [stairEast, upperY, minZ]], 0, {
      height: 1.05,
      bars: 3,
      postSpacing: 2.2,
      railRadius: 0.025,
      topRailRadius: 0.042,
    });
  }

  // --- 1G. 平台西端独立折跑落地楼梯 (X = -562, Z∈[434, 440]，顶挑台仅占北半幅，下跑完全避开侧墙且出口留 >2.4m 畅通地坪！) ---
  {
    const topX = -562.0;
    const landX = -564.2;
    const midX = -570.6;
    const midY = (deckY + groundY) * 0.5;
    const flightW = 2.6;
    const baseY = groundY - 0.8;
    const exitY = groundY + 0.06;

    // 顶部接驳挑台仅占北半幅 Z ∈ [434.0, 437.0]（南半幅 Z ∈ [437.0, 440.2] 彻底敞开落地，绝不阻挡下跑出口！）
    colLight.pushAABB(landX, baseY, 434.0, topX, deckY, 437.0);
    buildStairFlight(colLight, {
      start: [landX, 435.5],
      end: [midX, 435.5],
      y0: deckY,
      y1: midY,
      width: flightW,
      stepCount: 28,
      solidBase: true,
      baseY,
      cheekWidth: 0.20,
      cheekHeight: 0.24,
    });
    // 中间折返大平台（X ∈ [-572.8, -570.6], Z ∈ [434.0, 440.0]，距柳江大桥北梯 X=-577 留有 >4.2m 净距）
    colLight.pushAABB(-572.8, baseY, 434.0, midX, midY, 440.0);
    // 下跑向东下行至 X = -564.5（最底级踏步完整露出，前方 X ∈ [-564.5, -562.0] 与南侧 Z >= 440.0 畅通无阻！）
    const botEndX = -564.5;
    buildStairFlight(colLight, {
      start: [midX, 438.5],
      end: [botEndX, 438.5],
      y0: midY,
      y1: exitY,
      width: flightW,
      stepCount: 28,
      solidBase: true,
      baseY,
      cheekWidth: 0.20,
      cheekHeight: 0.24,
    });
    // 宽敞开敞落地出入口浅石材前场地坪（宽 2.5m × 长 6.0m，畅通接驳西侧前场广场）
    colLight.pushAABB(botEndX - 0.2, baseY, 437.0, topX, exitY, 443.0);

    // 连续折跑楼梯四杠安全护栏（顶部入口南侧栏 + 北/西/南外缘栏 + 下跑内侧栏）
    const stRailOpts = { height: 1.04, bars: 4, postSpacing: 2.0, railRadius: 0.025, topRailRadius: 0.042, postRadius: 0.034, bottomClearance: 0.22 };
    buildRailingRun(colMetal, [
      [topX - 0.1, deckY, 434.15],
      [landX, deckY, 434.15],
      [midX, midY, 434.15],
      [-572.65, midY, 434.15],
      [-572.65, midY, 439.85],
      [midX, midY, 439.85],
      [botEndX, exitY, 439.85],
    ], 0, stRailOpts);
    buildRailingRun(colMetal, [
      [topX - 0.1, deckY, 436.85],
      [landX, deckY, 436.85],
      [midX, midY, 436.85],
    ], 0, stRailOpts);
  }

  // --- 1H. 宽敞无坑中层滨江商业漫步通廊（X∈[-408,-364]）+ 65% 立体绿化叠级护坡 ---
  {
    const promSlabThick = 0.43;
    const stepX0 = -371.0;
    const stepX1 = -369.4;

    // 宽敞通廊南缘曲线（西接 MiddleGallery [-408, 465.6]，东接 zoneD [-364, 463.0] -> EastTerrace [-344, 457.22]）
    const promSouthCtrl = [
      [-408.0, 465.6],
      [-400.0, 467.2],
      [-392.0, 468.0],
      [-384.0, 467.8],
      [-376.0, 466.4],
      [-371.0, 465.0],
      [-369.4, 464.5],
      [-364.0, 463.0],
    ];
    // 通廊北缘大幅向北扩宽（宽 9.0m ~ 12.6m！严密避让柳江路 ±5.2m 且 0.00m 顶接 MARKET_DROP 墙脚 Z=452.4，彻底消灭跌落坑！）
    const promNorthCtrl = [
      [-408.0, 456.6], // roadZ=450.0 -> +6.6m clear!
      [-392.0, 455.6], // roadZ=448.1 -> +7.5m clear!
      [-376.0, 453.6], // roadZ=446.3 -> +7.3m clear!
      [-369.4, 452.6], // 0.00m 无缝顶接 zoneD 与 MARKET_DROP 门柱！
      [-364.0, 452.4],
    ];
    const promSouthZ = (x) => samplePolylineZ(promSouthCtrl, x);
    const promNorthZ = (x) => samplePolylineZ(promNorthCtrl, x);
    const promY = (x) => {
      if (x <= stepX0) return midGalleryY;
      if (x >= stepX1) return marketLevel;
      return mix(midGalleryY, marketLevel, (x - stepX0) / (stepX1 - stepX0));
    };

    const promXs = [-408.0, -400.0, -392.0, -384.0, -376.0, -371.0, -370.2, -369.4, -364.0];
    const promRailPts = [];

    for (let i = 1; i < promXs.length; i++) {
      const x0 = promXs[i - 1];
      const x1 = promXs[i];
      const zN0 = promNorthZ(x0);
      const zN1 = promNorthZ(x1);
      const zS0 = promSouthZ(x0);
      const zS1 = promSouthZ(x1);
      const y0 = promY(x0);
      const y1 = promY(x1);
      const isStep = x0 >= stepX0 - 0.01 && x1 <= stepX1 + 0.01;
      const yTop = isStep ? y1 : y0;

      // 东段 [-369.4, -364.0] 顶板已由 zoneD 一体覆盖（零重面！），仅西段与踏步段铺设通廊实心板
      if (x1 <= stepX1 + 0.01) {
        const segRing = [
          [x0, zN0],
          [x1, zN1],
          [x1, zS1],
          [x0, zS0],
        ];
        colLight.pushExtrudedPolygon(segRing, yTop - promSlabThick, yTop);

        // 2 级平缓过渡踏步竖直踢面
        if (isStep && y1 - y0 > 0.005) {
          colDark.pushQuad([x0, y0, zS0], [x0, y0, zN0], [x0, y1, zN0], [x0, y1, zS0], [-1, 0, 0]);
        }

        // 通廊内浅暖石材拼花分格条
        if (!isStep && x0 > -408.0) {
          colWarm.pushQuad(
            [x0 - 0.18, yTop + 0.012, zN0 + 0.7],
            [x0 - 0.18, yTop + 0.012, zS0 - 0.5],
            [x0 + 0.18, yTop + 0.012, zS0 - 0.5],
            [x0 + 0.18, yTop + 0.012, zN0 + 0.7],
            [0, 1, 0]
          );
        }
      }

      // 下方北侧实心承重封墙（0.55m 厚，直插 courtY - 0.65m，杜绝底面透空）
      if (x1 <= -369.0) {
        pushSolidWall(colWarm, [x0, zN0 + 0.25], [x1, zN1 + 0.25], courtY - 0.65, courtY - 0.65, yTop - promSlabThick + 0.02, yTop - promSlabThick + 0.02, 0.55, 0);
      }

      if (i === 1) promRailPts.push([x0, y0, zS0 - 0.24]);
      promRailPts.push([x1, y1, zS1 - 0.24]);
    }

    // 通廊北侧实心现代商业橱窗立面（X ∈ [-408.0, -369.4]，0.55m 厚全封闭 + 透明展示窗 + 古铜雨棚 + 底部绿篱坐台！）
    // 与西侧中层连廊 6 间商铺及东侧 MARKET_DROP 橱窗浑然一体，彻底消灭丑陋死墙！
    {
      const northFacSegs = [
        [-408.0, -392.0],
        [-392.0, -376.0],
        [-376.0, -369.4],
      ];
      for (const [nx0, nx1] of northFacSegs) {
        const nz0 = promNorthZ(nx0);
        const nz1 = promNorthZ(nx1);
        const yFlr = promY((nx0 + nx1) * 0.5);
        pushRetailFacadeSegment(
          retailCols,
          [nx0, nz0],
          [nx1, nz1],
          yFlr,
          zoneCFlatBotY - 0.01,
          { outSign: 1, thickness: 0.55, yBase: yFlr - 0.45, bayWidth: 6.2, planter: true }
        );
      }
      // 补齐北墙东端 (-369.4, 452.6) 到 MARKET_DROP 门柱 (-365.4, 452.4) 的 4m 实心衔接橱窗壁，紧贴 zoneC 纯平底板！
      pushSolidWall(colWarm, [-369.4, 452.35], [-365.4, 452.15], marketLevel - 0.45, marketLevel - 0.45, zoneCFlatBotY - 0.01, zoneCFlatBotY - 0.01, 0.55, 0);
    }

    // 临江南缘连续墨绿四杠护栏（西接 MiddleGallery [-408, 2.34, 465.36]，东接 zoneD [-364, 2.65, 462.76] -> EastTerrace）
    buildRailingRun(colGreenRail, promRailPts, 0, {
      height: 1.08,
      bars: 4,
      postSpacing: 2.2,
      railRadius: 0.028,
      topRailRadius: 0.046,
      postRadius: 0.038,
      bottomClearance: 0.22,
    });

    // 4) 通廊下方影城南侧大斜坡（彻底清除 4×4 荧光绿梯形块与乱锯齿白边，改为简洁大气的建筑级全宽连续浅石材观景大踏步！）
    const xStations = [-407.3, -396.5, -386.0, -375.5, -364.7];
    const tSteps = [0, 0.14, 0.34, 0.54, 0.74, 0.90, 1.0];
    const easeFall = (u) =>
      u < 0.12 ? (u * u) / (2 * 0.12 * 0.88) : u > 0.88 ? 1 - ((1 - u) * (1 - u)) / (2 * 0.12 * 0.88) : (u - 0.06) / 0.88;

    const embPt = (x, u) => {
      const [tx, tz] = cinemaEmbankmentToe(x);
      const startY = promY(x) - promSlabThick;
      // 坡脚高程平滑低嵌至统一广场面下方 -0.06m，消除底部垂直小挡墙突兀悬出
      const toeY = mix(courtY - 0.04, UNIFIED_BANK_Y - 0.04, smoothstep((x + 408.0) / 44.0));
      return [mix(x, tx, u), mix(startY, toeY, easeFall(u)), mix(promSouthZ(x), tz, u)];
    };

    // (a) 底层实心浅暖石材坡体基座（100% 封闭体块，托底绝不漏缝）
    const baseStations = [-408.0, -397.0, -386.0, -375.0, -364.0];
    for (let bIdx = 0; bIdx < baseStations.length - 1; bIdx++) {
      const xl = baseStations[bIdx];
      const xr = baseStations[bIdx + 1];
      for (let j = 1; j < tSteps.length; j++) {
        const u0 = tSteps[j - 1];
        const u1 = tSteps[j];
        const p00 = embPt(xl, u0);
        const p01 = embPt(xl, u1);
        const p11 = embPt(xr, u1);
        const p10 = embPt(xr, u0);
        colWarm.pushQuad(p00, p01, p11, p10, [0, 0.7, 0.7]);
      }
    }

    // (b) 8 级全宽连续建筑级浅石材观景大踏步（简洁大气、齐整连续石材收口，零网格状荧光绿块）
    const grandStepCount = 8;
    const uStart = 0.03;
    const uEnd = 0.97;
    const uStepSpan = (uEnd - uStart) / grandStepCount;
    for (let sIdx = 0; sIdx < grandStepCount; sIdx++) {
      const u0 = uStart + sIdx * uStepSpan;
      const u1 = u0 + uStepSpan;
      for (let k = 0; k < xStations.length - 1; k++) {
        const xa = xStations[k];
        const xb = xStations[k + 1];
        const backL = embPt(xa, u0);
        const backR = embPt(xb, u0);
        const frontL = embPt(xa, u1);
        const frontR = embPt(xb, u1);

        // 每级踏面水平齐整、微微贴合主坡趋势，前缘立面直落下一级踏面之下 -0.14m 零穿帮
        const treadYL = backL[1] + 0.14;
        const treadYR = backR[1] + 0.14;
        const dropYL = frontL[1] - 0.14;
        const dropYR = frontR[1] - 0.14;

        const tBL = [backL[0], treadYL, backL[2]];
        const tBR = [backR[0], treadYR, backR[2]];
        const tFL = [frontL[0], treadYL, frontL[2]];
        const tFR = [frontR[0], treadYR, frontR[2]];
        const fBL = [frontL[0], dropYL, frontL[2]];
        const fBR = [frontR[0], dropYR, frontR[2]];

        // 浅石踏面（净亮简洁）+ 暖石竖向踢面（赋予清晰的建筑光影层阶）
        colLight.pushQuad(tBL, tFL, tFR, tBR, [0, 1, 0]);
        colWarm.pushQuad(fBL, fBR, tFR, tFL, [0, 0, 1]);
      }
    }

    // (c) 左右两端 2 道连续通体浅石材收口侧挡颊（干净框住 44m 全宽大踏步）
    const cheekPairs = [
      [-408.0, -407.25],
      [-364.75, -364.0],
    ];
    for (const [xL, xR] of cheekPairs) {
      for (let j = 1; j < tSteps.length; j++) {
        const u0 = tSteps[j - 1];
        const u1 = tSteps[j];
        const a = embPt(xL, u0);
        const b = embPt(xL, u1);
        const c = embPt(xR, u1);
        const d = embPt(xR, u0);
        const lift = 0.30;
        const ribRing = [[a[0], a[2]], [d[0], d[2]], [c[0], c[2]], [b[0], b[2]]];
        colLight.pushExtrudedPolygon(ribRing, courtY - 0.65, a[1] + lift, {
          topYFn: (x, z) => {
            const f = clamp((z - a[2]) / Math.max(0.1, b[2] - a[2]), 0, 1);
            return mix(a[1], b[1], f) + lift;
          },
        });
      }
    }

    // (d) 护坡背面、坡脚与底面全封闭实心围合（零单面空壳！）
    const toeA = embPt(-408.0, 1);
    const toeB = embPt(-364.0, 1);
    const headA = embPt(-408.0, 0);
    const headB = embPt(-364.0, 0);
    const baseWallY = courtY - 0.65;
    colWarm.pushQuad([toeA[0], baseWallY, toeA[2]], [toeB[0], baseWallY, toeB[2]], toeB, toeA, [0, 0, 1]);
    colWarm.pushQuad([headB[0], baseWallY, headB[2]], [headA[0], baseWallY, headA[2]], headA, headB, [0, 0, -1]);
    colWarm.pushQuad([headA[0], baseWallY, headA[2]], [headB[0], baseWallY, headB[2]], [toeB[0], baseWallY, toeB[2]], [toeA[0], baseWallY, toeA[2]], [0, -1, 0]);
  }

  // 延续原绿篱的非行走面语义。土面比压顶高两厘米，不能让它替代真实的脚下高度。
  addMeshWithEdges(group, rimSoil.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'UpperPlazaRimSoil', edges: false, obstacle: false, walkable: false, castShadow: false,
  });
  addRiverArcade(group, materialLib, arcade);
  addPromenade(group, materialLib, { deckY, floor: promenadeFloor.toGeometry(), firstAccent, plantedRims, beds });

  addMeshWithEdges(group, colLight.toGeometry(), arcadeStone(materialLib, materialLib.get('fqStoneLight'), datums), materialLib, {
    name: 'UpperPlazaDeckAndStairs',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), arcadeStone(materialLib, getWarmStoneMat(materialLib), datums), materialLib, {
    name: 'UpperPlazaWarmStoneAndFacades',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'UpperPlazaPiersWallsAndTrim',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colBronze.toGeometry(), materialLib.get('fqBronzeFrame'), materialLib, {
    name: 'UpperPlazaRetailCanopies',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'UpperPlazaRailingsAndMullions',
    edges: false,
  });
  addMeshWithEdges(group, colGreenRail.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'UpperPlazaPromenadeGreenRailing',
    edges: false,
  });
  addMeshWithEdges(group, colGlass.toGeometry(), materialLib.get('fqTowerGlass'), materialLib, {
    name: 'UpperPlazaSkylightAndRetailGlazing',
    castShadow: false,
    edges: false,
  });
  addMeshWithEdges(group, colFoliage.toGeometry(), materialLib.get('fqFoliage'), materialLib, {
    name: 'UpperPlazaTerracedFoliage',
    softEdges: true,
    edgeAngle: 35,
  });
  if (!colWood.isEmpty()) {
    addMeshWithEdges(group, colWood.toGeometry(), materialLib.get('fqWood'), materialLib, {
      name: 'UpperPlazaAtriumWood',
      edges: false,
    });
  }

  return group;
}

// ── 3. 子组 2：FengqingGlassPavilionAndCanopies（7 边形玻璃展亭 + 双白色薄壳折面天蓬） ──

function buildGlassPavilionAndCanopiesGroup(datums, materialLib, deckHeight, beds) {
  const group = new THREE.Group();
  group.name = 'FengqingGlassPavilionAndCanopies';

  const { deckY } = datums;

  const colFrame = createCollector();
  const colGlass = createCollector();
  const colCanopy = createCollector();
  const colCanopyCols = createCollector();
  const colStoneLight = createCollector();
  const colStoneDark = createCollector();
  const colFoliage = createCollector();

  // --- 2A. 中央标志性 7 边形倾斜玻璃展亭 (-470, 427), ~25×20m, 高 +8.3m ---
  {
    const px = -470.0;
    const pz = 427.0;
    const baseY = deckHeight(px, pz);
    const eaveY = baseY + 6.25;
    const crownY = eaveY + 2.05;

    const rawOutline = [
      [-12.0, -5.0],
      [-3.5, -9.8],
      [9.3, -8.1],
      [13.7, -1.0],
      [11.0, 7.0],
      [-1.3, 10.1],
      [-11.6, 5.8],
    ];
    const scaledPlan = (s) => rawOutline.map(([u, v]) => [px + u * s, pz + v * s]);

    const footRing = scaledPlan(0.79);
    const eaveRing = scaledPlan(1.00);
    const crownRing = scaledPlan(0.66);

    const foot3D = footRing.map(([x, z]) => [x, deckHeight(x, z) - 0.08, z]);
    const eave3D = eaveRing.map(([x, z]) => [x, eaveY, z]);
    const crown3D = crownRing.map(([x, z]) => [x, crownY, z]);

    const footGlass = scaledPlan(0.784);
    const eaveGlass = scaledPlan(0.992);
    const crownGlass = scaledPlan(0.654);

    colGlass.pushPrism(footGlass, foot3D.map((p) => p[1]), eaveGlass, eaveY, {
      capTop: false,
      capBottom: false,
    });
    colGlass.pushPrism(eaveGlass, eaveY, crownGlass, crownY, {
      capTop: true,
      capBottom: false,
    });

    const n = rawOutline.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const edgeLen = Math.hypot(eave3D[j][0] - eave3D[i][0], eave3D[j][2] - eave3D[i][2]);
      const bays = Math.max(3, Math.ceil(edgeLen / 2.3));

      for (let k = 0; k < bays; k++) {
        const t = k / bays;
        const a = [
          mix(foot3D[i][0], foot3D[j][0], t),
          mix(foot3D[i][1], foot3D[j][1], t),
          mix(foot3D[i][2], foot3D[j][2], t),
        ];
        const b = [
          mix(eave3D[i][0], eave3D[j][0], t),
          eaveY,
          mix(eave3D[i][2], eave3D[j][2], t),
        ];
        const c = [
          mix(crown3D[i][0], crown3D[j][0], t),
          crownY,
          mix(crown3D[i][2], crown3D[j][2], t),
        ];
        const isCorner = k === 0;
        const strutW = isCorner ? 0.22 : 0.11;
        colFrame.pushStrut(a, b, strutW, strutW * 1.15);
        colFrame.pushStrut(b, c, isCorner ? 0.20 : 0.10, isCorner ? 0.22 : 0.12);
      }

      for (const t of [0.16, 0.54, 0.90]) {
        const p0 = [
          mix(foot3D[i][0], eave3D[i][0], t),
          mix(foot3D[i][1], eaveY, t),
          mix(foot3D[i][2], eave3D[i][2], t),
        ];
        const p1 = [
          mix(foot3D[j][0], eave3D[j][0], t),
          mix(foot3D[j][1], eaveY, t),
          mix(foot3D[j][2], eave3D[j][2], t),
        ];
        colFrame.pushStrut(p0, p1, 0.11, 0.12);
      }

      colCanopy.pushStrut(eave3D[i], eave3D[j], 0.34, 0.38);
      colFrame.pushStrut(crown3D[i], crown3D[j], 0.20, 0.24);
    }

    for (let k = 0; k < n; k++) {
      colFrame.pushStrut(crown3D[k], [px, crownY + 0.12, pz], 0.12, 0.14);
    }
    colFrame.pushCylinder(px, crownY - 0.08, pz, 0.42, 0.36, 0.28, 7);

    colStoneDark.pushExtrudedPolygon(footRing, baseY - 0.25, baseY + 0.28);

    const outerBench = makeChamferedRing(px, pz, 16.8, 13.8, 3.4, 3.0, 0);
    const innerBench = makeChamferedRing(px, pz, 15.2, 12.2, 3.0, 2.6, 0);
    colStoneLight.pushExtrudedPolygon(outerBench, baseY - 0.15, baseY + 0.44, {
      holes: [innerBench],
    });
    const hedgeBeds = [
      { cx: px - 13.5, cz: pz - 5.2, rx: 2.2, rz: 4.0, ang: 0.2 },
      { cx: px + 13.6, cz: pz - 4.4, rx: 2.2, rz: 4.2, ang: -0.22 },
      { cx: px + 0.4, cz: pz - 11.4, rx: 8.6, rz: 1.55, ang: 0.06 },
      { cx: px + 12.0, cz: pz + 7.2, rx: 3.4, rz: 1.7, ang: -0.42 },
    ];
    for (const bed of hedgeBeds) {
      const bRing = makeEllipseRing(bed.cx, bed.cz, bed.rx, bed.rz, bed.ang, 12);
      const yB = deckHeight(bed.cx, bed.cz);
      beds.push({ ...bed, top: yB + 1.05, nearGlass: true });
      colStoneLight.pushExtrudedPolygon(bRing, yB - 0.1, yB + 0.36);
      const fRing = makeEllipseRing(bed.cx, bed.cz, bed.rx * 0.84, bed.rz * 0.82, bed.ang, 10);
      colFoliage.pushPrism(fRing, yB + 0.34, makeEllipseRing(bed.cx, bed.cz, bed.rx * 0.62, bed.rz * 0.58, bed.ang, 10), yB + 1.05);
    }
  }

  // --- 2B. 东椭圆开洞白色薄壳折面天蓬 (X∈[-489,-448], Z∈[385,410]) ---
  {
    const shellThick = 0.28;
    const baseHoverY = deckY + 4.10;
    const outerRing = [
      [-489.0, 386.0],
      [-478.0, 385.0],
      [-451.0, 391.0],
      [-448.0, 395.0],
      [-457.0, 410.0],
      [-471.0, 406.0],
      [-487.0, 396.0],
    ];
    const oculusRing = [
      [-474.0, 394.0],
      [-472.0, 394.0],
      [-463.3, 395.2],
      [-462.0, 396.2],
      [-462.7, 399.8],
      [-466.6, 399.0],
      [-473.4, 396.5],
    ];
    const relief = [0.55, 1.05, 0.35, 0.12, -0.35, -0.20, 0.18];

    const outerTop = outerRing.map((p, i) => [p[0], baseHoverY + relief[i], p[1]]);
    const innerTop = oculusRing.map((p, i) => [p[0], baseHoverY + relief[i] * 0.15 + 0.24, p[1]]);

    const pushShellQuad = (a, b, c, d) => {
      colCanopy.pushQuad(a, b, c, d, [0, 1, 0]);
      colCanopy.pushQuad(
        [d[0], d[1] - shellThick, d[2]],
        [c[0], c[1] - shellThick, c[2]],
        [b[0], b[1] - shellThick, b[2]],
        [a[0], a[1] - shellThick, a[2]],
        [0, -1, 0]
      );
    };
    const pushRimEdge = (a, b, outHint) => {
      colFrame.pushQuad([a[0], a[1] - shellThick, a[2]], [b[0], b[1] - shellThick, b[2]], b, a, outHint);
    };

    const n = outerTop.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushShellQuad(outerTop[i], innerTop[i], innerTop[j], outerTop[j]);
      const eDx = outerTop[j][0] - outerTop[i][0];
      const eDz = outerTop[j][2] - outerTop[i][2];
      pushRimEdge(outerTop[i], outerTop[j], [eDz, 0, -eDx]);
      const iDx = innerTop[j][0] - innerTop[i][0];
      const iDz = innerTop[j][2] - innerTop[i][2];
      pushRimEdge(innerTop[j], innerTop[i], [-iDz, 0, iDx]);
    }

    const eastSupports = [
      {
        foot: [-484.0, 392.0],
        tops: [
          [mix(outerTop[0][0], outerTop[6][0], 0.38), mix(outerTop[0][1], outerTop[6][1], 0.38), mix(outerTop[0][2], outerTop[6][2], 0.38)],
          outerTop[6],
        ],
      },
      {
        foot: [-455.0, 395.0],
        tops: [
          outerTop[2],
          [mix(outerTop[3][0], outerTop[4][0], 0.5), mix(outerTop[3][1], outerTop[4][1], 0.5), mix(outerTop[3][2], outerTop[4][2], 0.5)],
        ],
      },
      { foot: [-465.0, 403.0], tops: [outerTop[5], innerTop[4]] },
      {
        foot: [-472.0, 390.0],
        tops: [
          [mix(outerTop[1][0], outerTop[2][0], 0.25), mix(outerTop[1][1], outerTop[2][1], 0.25), mix(outerTop[1][2], outerTop[2][2], 0.25)],
          innerTop[1],
        ],
      },
    ];
    for (const sup of eastSupports) {
      const [fx, fz] = sup.foot;
      const fy = deckHeight(fx, fz) - 0.12;
      colFrame.pushCylinder(fx, fy, fz, 0.24, 0.18, 0.32, 8);
      for (const top of sup.tops) {
        colCanopyCols.pushTube([fx, fy + 0.12, fz], [top[0], top[1] - shellThick + 0.04, top[2]], 0.13, 8, { r1: 0.095 });
      }
    }
  }

  // --- 2C. 西折线白色薄壳天蓬 (X∈[-541.5,-508.4], Z∈[425.8,446]) ---
  {
    const shellThick = 0.26;
    const westBaseY = deckY + 4.40;
    const sections = [
      [[-541.5, 439.0, 0.05], [-538.4, 446.0, -0.04]],
      [[-534.0, 434.5, 0.42], [-531.0, 441.2, 0.22]],
      [[-527.0, 434.8, 0.68], [-524.2, 441.0, 0.16]],
      [[-520.1, 426.5, 0.66], [-517.3, 434.3, 0.42]],
      [[-510.5, 425.8, 0.34], [-508.4, 433.0, 0.22]],
    ].map((pair) => pair.map(([x, z, dy]) => [x, westBaseY + dy, z]));

    const addRibbonEdge = (a, b, hint) => {
      colFrame.pushQuad([a[0], a[1] - shellThick, a[2]], [b[0], b[1] - shellThick, b[2]], b, a, hint);
    };

    for (let i = 0; i < sections.length - 1; i++) {
      const [a, b] = sections[i];
      const [c, d] = sections[i + 1];
      colCanopy.pushQuad(a, b, d, c, [0, 1, 0]);
      colCanopy.pushQuad(
        [c[0], c[1] - shellThick, c[2]],
        [d[0], d[1] - shellThick, d[2]],
        [b[0], b[1] - shellThick, b[2]],
        [a[0], a[1] - shellThick, a[2]],
        [0, -1, 0]
      );
      addRibbonEdge(a, c, [0, 0, -1]);
      addRibbonEdge(d, b, [0, 0, 1]);
    }
    addRibbonEdge(sections[0][1], sections[0][0], [-1, 0, 0]);
    const last = sections[sections.length - 1];
    addRibbonEdge(last[0], last[1], [1, 0, 0]);

    const westSupports = [
      { foot: [-538.7, 441.8], tops: [sections[0][0], sections[0][1]] },
      { foot: [-533.0, 438.7], tops: [sections[1][0], sections[1][1]] },
      {
        foot: [-520.6, 430.0],
        tops: [
          sections[3][0],
          [
            mix(sections[2][1][0], sections[3][1][0], 0.7),
            mix(sections[2][1][1], sections[3][1][1], 0.7),
            mix(sections[2][1][2], sections[3][1][2], 0.7),
          ],
        ],
      },
      { foot: [-510.8, 430.3], tops: [sections[4][0], sections[4][1]] },
    ];
    for (const sup of westSupports) {
      const [fx, fz] = sup.foot;
      const fy = deckHeight(fx, fz) - 0.12;
      colFrame.pushCylinder(fx, fy, fz, 0.22, 0.16, 0.30, 8);
      for (const top of sup.tops) {
        colCanopyCols.pushTube([fx, fy + 0.12, fz], [top[0], top[1] - shellThick + 0.04, top[2]], 0.12, 8, { r1: 0.09 });
      }
    }
  }

  // --- 2D. 上层广场 5 座雕塑感椭圆修剪绿篱花台 ---
  const plazaBeds = [
    [-547.4, 411.4, 6.0, 1.75, -0.18],
    [-538.5, 417.5, 4.2, 1.55, -0.19],
    [-551.2, 439.3, 4.8, 1.55, -0.46],
    [-500.0, 425.5, 2.8, 1.15, -0.25],
    [-444.9, 423.3, 3.2, 1.05, 0.91],
  ];
  for (const [bx, bz, rx, rz, ang] of plazaBeds) {
    const yb = deckHeight(bx, bz);
    beds.push({ cx: bx, cz: bz, rx, rz, ang, top: yb + 1.05, nearGlass: false });
    const outer = makeEllipseRing(bx, bz, rx, rz, ang, 14);
    colStoneLight.pushExtrudedPolygon(outer, yb - 0.15, yb + 0.32);
    const botFol = makeEllipseRing(bx, bz, rx * 0.84, rz * 0.80, ang, 10);
    const topFol = makeEllipseRing(bx, bz, rx * 0.56, rz * 0.52, ang, 10);
    colFoliage.pushPrism(botFol, yb + 0.30, topFol, yb + 1.05);
  }

  addMeshWithEdges(group, colGlass.toGeometry(), materialLib.get('fqTowerGlass'), materialLib, {
    name: 'GlassPavilionCurtainAndRoof',
    castShadow: false,
    edges: false,
  });
  addMeshWithEdges(group, colFrame.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'PavilionAndCanopySteelFrames',
    edges: false,
  });
  addMeshWithEdges(group, colCanopy.toGeometry(), materialLib.get('fqCanopyWhite'), materialLib, {
    name: 'WhiteFoldedShellCanopies',
    edgeAngle: 22,
  });
  addMeshWithEdges(group, colCanopyCols.toGeometry(), materialLib.get('fqCanopyWhite'), materialLib, {
    name: 'WhiteFoldedShellSupportColumns',
    edgeAngle: 22,
    walkable: false,
    obstacle: true,
    isThinBarrier: true,
  });
  addMeshWithEdges(group, colStoneLight.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'PavilionPlinthAndPlanters',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colStoneDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'PavilionBaseDark',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colFoliage.toGeometry(), materialLib.createAnimeToonMaterial(0x356e56, {
    gradient: 'crisp3', rimStrength: 0.06,
  }), materialLib, {
    name: 'PavilionPlazaFoliage',
    softEdges: true,
    edgeAngle: 35,
  });

  return group;
}

// ── 4. 子组 3：FengqingMiddleGallery（中层外挑滨江连廊 y = +2.34m，全实心封闭商铺与底板） ──

function buildMiddleGalleryGroup(datums, materialLib, placedPiers) {
  const group = new THREE.Group();
  group.name = 'FengqingMiddleGallery';

  const { courtY, deckY, midGalleryY } = datums;
  const slabThick = 0.43;
  const stepStart = -491.0;
  const stepEnd = -473.0;
  const stairInner = 6.95;
  const stairOuter = 3.15;

  const colLight = createCollector();
  const colWarm = createCollector();
  const colDark = createCollector();
  const colMetal = createCollector();
  const colGreenRail = createCollector();
  const colGlass = createCollector();
  const colBronze = createCollector();

  // 连廊北缘紧贴柳江路北侧商街顶檐，保证下穿净空完全封顶无露缝
  const galleryRearZ = (x) =>
    Math.min(sampleFrontZ(x) - 11.2, sampleLiujiangRoadZ(x) - 6.8);

  const stations = [
    -503, -496, -491, -488, -473, -460, -445, -429, -416, -408,
  ];

  // --- 3A. 外挑连廊实心底板（在 [-491,-473] 留出真实双跑直梯开孔，全 6 面封实） ---
  for (let i = 1; i < stations.length; i++) {
    const x0 = stations[i - 1];
    const x1 = stations[i];
    const r0 = galleryRearZ(x0);
    const r1 = galleryRearZ(x1);
    const f0 = sampleBalconyZ(x0);
    const f1 = sampleBalconyZ(x1);

    const pushSlab = (ring) => {
      colLight.pushExtrudedPolygon(ring, midGalleryY - slabThick, midGalleryY);
    };

    if (x0 >= stepStart && x1 <= stepEnd) {
      pushSlab([[x0, r0], [x1, r1], [x1, f1 - stairInner], [x0, f0 - stairInner]]);
      pushSlab([[x0, f0 - stairOuter], [x1, f1 - stairOuter], [x1, f1], [x0, f0]]);
      buildRailingRun(colMetal, [[x0, midGalleryY, f0 - stairInner], [x1, midGalleryY, f1 - stairInner]], 0, {
        height: 1.02, bars: 3, postSpacing: 2.2, railRadius: 0.025, topRailRadius: 0.042,
      });
      buildRailingRun(colMetal, [[x0, midGalleryY, f0 - stairOuter], [x1, midGalleryY, f1 - stairOuter]], 0, {
        height: 1.02, bars: 3, postSpacing: 2.2, railRadius: 0.025, topRailRadius: 0.042,
      });
    } else {
      pushSlab([[x0, r0], [x1, r1], [x1, f1], [x0, f0]]);
    }
  }

  // 连廊底部明亮浅暖悬挑肋梁
  for (let x = -500; x <= -410; x += 7.5) {
    const rZ = galleryRearZ(x);
    const fZ = sampleBalconyZ(x);
    const spans =
      x >= stepStart && x <= stepEnd
        ? [
            [rZ + 0.3, fZ - stairInner - 0.1],
            [fZ - stairOuter + 0.1, fZ - 0.45],
          ]
        : [[rZ + 0.3, fZ - 0.45]];
    for (const [zA, zB] of spans) {
      if (zB - zA < 0.8) continue;
      colWarm.pushBox(x, midGalleryY - slabThick - 0.18, (zA + zB) * 0.5, 0.48, 0.36, zB - zA, 0);
    }
  }

  // 临江外沿支撑方柱（100% 位于柳江路南侧 15m+）
  for (const x of [-498, -483, -468, -451, -434, -418, -410]) {
    const zEdge = sampleBalconyZ(x) - 0.92;
    pushSafePier(colWarm, colLight, x, zEdge, 0.60, courtY - 0.5, midGalleryY - slabThick, placedPiers);
  }

  // 临江连续墨绿四杠护栏 (y = +2.34m, h = 1.08m，东端 [-408, 2.34, 465.36] 无缝接入中层观景通廊与东露台！)
  const balcRailPts = BALCONY_CURVE.map(([x, z]) => [x, midGalleryY, z - 0.24]);
  buildRailingRun(colGreenRail, balcRailPts, 0, {
    height: 1.08,
    bars: 4,
    postSpacing: 2.2,
    railRadius: 0.028,
    topRailRadius: 0.046,
    postRadius: 0.038,
    bottomClearance: 0.22,
  });

  // --- 3B. 6 间透明沿廊玻璃商铺（全 6 面实心暖石体壳 + 实心 3D 玻璃窗体 + 古铜挑檐，绝不悬空黑盒！） ---
  const shopBays = [
    [-497, -491],
    [-482, -472],
    [-468, -458],
    [-450, -440],
    [-435, -424],
    [-419, -412],
  ];
  const shopFoot = midGalleryY + 0.01;
  const shopHead = deckY - 1.00;
  const shopH = shopHead - shopFoot;

  for (const [xA, xB] of shopBays) {
    const fA = sampleFrontZ(xA) - 3.15;
    const fB = sampleFrontZ(xB) - 3.15;
    const depth = 4.6;
    const rA = fA - depth;
    const rB = fB - depth;

    // 商铺全封闭暖石体壳（从连廊顶面直顶上层板底，实心底/顶/背/侧壁，彻底消除下穿视角的深黑悬空盒观感）
    const shopShell = [
      [xA, rA],
      [xB, rB],
      [xB, fB - 0.36],
      [xA, fA - 0.36],
    ];
    colWarm.pushExtrudedPolygon(shopShell, shopFoot - 0.04, shopHead);

    // 实心 3D 透明玻璃门面（厚 0.08m，内凹避开金属框零 Z-fighting）
    pushSolidWall(colGlass, [xA + 0.15, fA - 0.20], [xB - 0.15, fB - 0.20], shopFoot + 0.20, shopFoot + 0.20, shopHead - 0.42, shopHead - 0.42, 0.08, 0);

    // 外挑古铜金属门头雨棚与底部踢脚线
    const eavePoly = [
      [xA - 0.12, fA - 0.55],
      [xB + 0.12, fB - 0.55],
      [xB + 0.12, fB + 0.55],
      [xA - 0.12, fA + 0.55],
    ];
    colBronze.pushExtrudedPolygon(eavePoly, shopHead - 0.44, shopHead);
    colBronze.pushStrut([xA, shopFoot + 0.11, fA - 0.05], [xB, shopFoot + 0.11, fB - 0.05], 0.22, 0.22);

    // 4 根立面玻璃门竖框
    for (let k = 0; k <= 3; k++) {
      const t = k / 3;
      const mx = mix(xA + 0.08, xB - 0.08, t);
      const mz = mix(fA - 0.06, fB - 0.06, t);
      colMetal.pushBox(mx, shopFoot + shopH * 0.5, mz, 0.11, shopH - 0.44, 0.12, 0);
    }
  }

  // --- 3C. 双跑直梯（X∈[-491, -473]，从 courtY = -1.76m 升至 midGalleryY = +2.34m，全实心落地） ---
  {
    const midX0 = -482.9;
    const midX1 = -481.1;
    const midY = (courtY + midGalleryY) * 0.5;
    const stairW = stairInner - stairOuter;
    const zCenter = (x) => sampleBalconyZ(x) - (stairInner + stairOuter) * 0.5;

    buildStairFlight(colLight, {
      start: [stepStart, zCenter(stepStart)],
      end: [midX0, zCenter(midX0)],
      y0: courtY,
      y1: midY,
      width: stairW,
      stepCount: 12,
      solidBase: true,
      baseY: courtY - 0.5,
      cheekWidth: 0.22,
      cheekHeight: 0.22,
    });

    const zM0 = sampleBalconyZ(midX0);
    const zM1 = sampleBalconyZ(midX1);
    colLight.pushExtrudedPolygon(
      [
        [midX0, zM0 - stairInner],
        [midX1, zM1 - stairInner],
        [midX1, zM1 - stairOuter],
        [midX0, zM0 - stairOuter],
      ],
      courtY - 0.5,
      midY
    );

    buildStairFlight(colLight, {
      start: [midX1, zCenter(midX1)],
      end: [stepEnd, zCenter(stepEnd)],
      y0: midY,
      y1: midGalleryY,
      width: stairW,
      stepCount: 12,
      solidBase: true,
      baseY: courtY - 0.5,
      cheekWidth: 0.22,
      cheekHeight: 0.22,
    });

    for (const insetDist of [stairInner - 0.15, stairOuter + 0.15]) {
      buildRailingRun(
        colMetal,
        [
          [stepStart, courtY + 0.12, sampleBalconyZ(stepStart) - insetDist],
          [midX0, midY + 0.12, zM0 - insetDist],
          [midX1, midY + 0.12, zM1 - insetDist],
          [stepEnd, midGalleryY + 0.12, sampleBalconyZ(stepEnd) - insetDist],
        ],
        0,
        { height: 0.92, bars: 2, postSpacing: 2.4, railRadius: 0.025, topRailRadius: 0.042 }
      );
    }
  }

  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'MiddleGalleryDeckAndStairs',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), getWarmStoneMat(materialLib), materialLib, {
    name: 'MiddleGalleryBeamsPiersAndShops',
    edgeAngle: 28,
  });
  if (!colDark.isEmpty()) {
    addMeshWithEdges(group, colDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
      name: 'MiddleGalleryDarkTrim',
      edgeAngle: 28,
    });
  }
  addMeshWithEdges(group, colBronze.toGeometry(), materialLib.get('fqBronzeFrame'), materialLib, {
    name: 'MiddleGalleryShopCanopies',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'MiddleGalleryRailingsAndMullions',
    edges: false,
  });
  addMeshWithEdges(group, colGreenRail.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'MiddleGalleryGreenRailing',
    edges: false,
  });
  addMeshWithEdges(group, colGlass.toGeometry(), materialLib.get('fqTowerGlass'), materialLib, {
    name: 'MiddleGalleryShopGlazing',
    castShadow: false,
    edges: false,
  });

  return group;
}

// ── 5. 子组 4：FengqingViewingSquareAndQuayside（西岸广场 + 观景广场 + 统一零错台驳岸 + 全线墨绿护栏） ──

function buildViewingSquareAndQuaysideGroup(datums, mapCtx, materialLib, sampleShoreZ) {
  const group = new THREE.Group();
  group.name = 'FengqingViewingSquareAndQuayside';

  const { courtY, quaysideBaseY } = datums;
  const bankY = UNIFIED_BANK_Y; // -1.99m，与 Stage-1 StoneEmbankments 与东滨江公园 0.00m 平接！

  const colLight = createCollector();
  const colWarm = createCollector();
  const colDark = createCollector();
  const colQuayWall = createCollector();
  const colGreenRail = createCollector();
  const colFoliage = createCollector();
  const colWood = createCollector();
  const colLantern = createCollector();

  const sampleQuayOuterZ = (x) => sampleShoreZ(x) + sampleUnifiedQuayOffset(x);

  // 严格对齐柳江路南人行道外缘（+5.65m，杜绝与 Stage-1 人行道重合参差台阶，零 Z-fighting！）
  const squareNorthZ = (x) => {
    const roadSidewalkOuter = sampleLiujiangRoadZ(x) + 5.65;
    if (x <= -532.0) return roadSidewalkOuter;
    return Math.max(sampleFrontZ(x), roadSidewalkOuter);
  };

  const treeSeats = [
    [-493.0, 0.48, 2.6],
    [-474.0, 0.315, 2.4],
    [-456.0, 0.47, 2.8],
    [-430.0, 0.49, 2.6],
  ];

  // 将树池观景台阶平顺延展穿过 X = -408 绿坡前区并柔和归零于 X = -352（彻底消灭图 3 在 -408 处的垂直侧崖！）
  const fullRise = (x) =>
    0.60 * smoothstep((x + 501.0) / 10.0) * smoothstep((-352.0 - x) / 62.0);

  function terraceFrac(x, t) {
    for (const [cx, where] of treeSeats) {
      const d = (x - cx) / 7.5;
      if (Math.abs(d) >= 1) continue;
      const w = Math.max(0, 1 - Math.abs(t - (where + 0.10)) / 0.17);
      return t + 0.057 * (1 - d * d) ** 2 * w;
    }
    return t;
  }

  function forecourtRow(x, t) {
    const zNorth = squareNorthZ(x);
    const zSouth = sampleQuayOuterZ(x);
    const z = mix(zNorth, zSouth, t);
    // 西广场 (X <= -532) 北缘精准齐平柳江路南人行道 (-1.86m)，向江侧平缓微坡 0.13m 至统一压顶 bankY = -1.99m！
    const westSidewalkY = -1.86;
    const landY = mix(westSidewalkY, courtY, smoothstep((x + 532.0) / 16.0));
    const yBase = x <= -532.0 ? mix(landY, bankY, t) : mix(landY, bankY, clamp((t - 0.72) / 0.28));
    // 东端 (-362..-344) 全横断面平滑收敛至统一 bankY = -1.99m，在 X = -344.0 与东滨江公园 0.00m 零错台齐平！
    const toEast = smoothstep((x + 362.0) / 18.0);
    const y = mix(yBase, bankY, toEast);
    return [x, y, z];
  }

  // 全段 X 分段节点：西起柳江大桥东缘 -580.2 -> 西广场 -> 观景广场 -> 绿坡前连续延展至 -344.0！
  const bandStarts = [-490, -473, -452, -430];
  const bandW = 1.65;
  const xSet = new Set([
    -580.2, -575, -570, -565, -560, -552, -544, -538, -532, -526, -516, -508, -501,
    -425.2, -418.8,
    -408, -404, -398, -392, -386, -380, -374, -368, -362, -356, -350, -344.0,
  ]);
  for (let x = -498; x <= -410; x += 3) xSet.add(x);
  for (const s of bandStarts) {
    xSet.add(s);
    xSet.add(s + bandW);
  }
  const xs = [...xSet].sort((a, b) => a - b);

  const stepProfile = [
    [0.0, 0.0],
    [0.20, 1.0],
    [0.345, 1.0], [0.345, 5 / 6],
    [0.363, 5 / 6], [0.363, 4 / 6],
    [0.381, 4 / 6], [0.381, 0.5],
    [0.53, 0.5], [0.56, 0.5],
    [0.605, 0.5], [0.605, 2 / 6],
    [0.623, 2 / 6], [0.623, 1 / 6],
    [0.641, 1 / 6], [0.641, 0.0],
    [0.76, 0.0], [0.79, 0.0], [0.975, 0.0], [1.0, 0.0],
  ];

  const greenRailWestPts = [];
  const greenRailEastPts = [];

  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    // 统一将 X ∈ [-501, -344] 纳入同一套连续阶梯与铺装分带体系（0 断崖、0 独立暗灰阶坎条！）
    const inUnifiedTerrace = x0 >= -501.0 && x1 <= -344.0;
    const isBand = bandStarts.some((s) => x0 >= s - 0.01 && x1 <= s + bandW + 0.01);

    if (inUnifiedTerrace) {
      const sampleStepPt = (x, [t, r]) => {
        const p = forecourtRow(x, terraceFrac(x, t));
        p[1] += r * fullRise(x);
        return p;
      };
      const rowA = stepProfile.map((k) => sampleStepPt(x0, k));
      const rowB = stepProfile.map((k) => sampleStepPt(x1, k));
      const hasRiser = Math.max(fullRise(x0), fullRise(x1)) > 0.025;
      for (let k = 1; k < stepProfile.length; k++) {
        const [tA] = stepProfile[k - 1];
        const [tB] = stepProfile[k];
        if (tA === tB) {
          if (hasRiser) {
            colDark.pushQuad(rowA[k - 1], rowA[k], rowB[k], rowB[k - 1], [0, 0, 1]);
          }
        } else {
          const isHighlight = isBand || tA === 0.53 || tA === 0.76 || tA === 0.975 || tA >= 0.64;
          const col = isHighlight ? colLight : colWarm;
          col.pushQuad(rowA[k - 1], rowA[k], rowB[k], rowB[k - 1], [0, 1, 0]);
        }
      }
    } else {
      // 西滨江广场 X ∈ [-580.2, -501.0]：纯洁明快双色暖石铺装（彻底移除图 2 中生硬的斜折深灰暗带！）
      const plainTs = [0.0, 0.56, 0.975, 1.0];
      for (let k = 0; k < plainTs.length - 1; k++) {
        const tA = plainTs[k];
        const tB = plainTs[k + 1];
        const col = tA >= 0.56 ? colLight : colWarm;
        col.pushQuad(
          forecourtRow(x0, tA),
          forecourtRow(x0, tB),
          forecourtRow(x1, tB),
          forecourtRow(x1, tA),
          [0, 1, 0]
        );
      }
    }

    // --- 统一零错台重力式石砌亲水驳岸墙（bankY = -1.99m -> 深插 quaysideBaseY = -5.80m，绝不露底） ---
    const rimA = forecourtRow(x0, 1.0);
    const rimB = forecourtRow(x1, 1.0);
    const segDx = rimB[0] - rimA[0];
    const segDz = rimB[2] - rimA[2];
    const segLen = Math.hypot(segDx, segDz) || 1;
    const seaX = -segDz / segLen;
    const seaZ = segDx / segLen;

    const copA = [rimA[0] + seaX * 0.16, rimA[1], rimA[2] + seaZ * 0.16];
    const copB = [rimB[0] + seaX * 0.16, rimB[1], rimB[2] + seaZ * 0.16];
    colLight.pushQuad(rimA, copA, copB, rimB, [0, 1, 0]);
    colLight.pushQuad(
      [copA[0], copA[1] - 0.34, copA[2]],
      [copB[0], copB[1] - 0.34, copB[2]],
      copB,
      copA,
      [seaX, 0, seaZ]
    );

    const toeA = [rimA[0] + seaX * 0.48, quaysideBaseY, rimA[2] + seaZ * 0.48];
    const toeB = [rimB[0] + seaX * 0.48, quaysideBaseY, rimB[2] + seaZ * 0.48];
    colQuayWall.pushQuad(
      toeA,
      toeB,
      [rimB[0], rimB[1] - 0.34, rimB[2]],
      [rimA[0], rimA[1] - 0.34, rimA[2]],
      [seaX, 0.08, seaZ]
    );
    const ledgeY = datums.waterY + 1.15;
    const ledgeA = [rimA[0] + seaX * 0.38, ledgeY, rimA[2] + seaZ * 0.38];
    const ledgeB = [rimB[0] + seaX * 0.38, ledgeY, rimB[2] + seaZ * 0.38];
    colDark.pushQuad(
      [ledgeA[0], ledgeY - 0.24, ledgeA[2]],
      [ledgeB[0], ledgeY - 0.24, ledgeB[2]],
      ledgeB,
      ledgeA,
      [seaX, 0, seaZ]
    );

    // 收集墨绿四杠护栏路径，在 x ∈ [-425.2, -418.8] 为风情港亲水码头台阶预留 6.4m 宽官方开口
    const railPtA = [rimA[0] - seaX * 0.24, rimA[1], rimA[2] - seaZ * 0.24];
    const railPtB = [rimB[0] - seaX * 0.24, rimB[1], rimB[2] - seaZ * 0.24];
    if (x0 <= -425.2 + 1e-4 && x1 <= -425.2 + 1e-4) {
      if (greenRailWestPts.length === 0) greenRailWestPts.push(railPtA);
      greenRailWestPts.push(railPtB);
    } else if (x0 >= -418.8 - 1e-4 && x1 >= -418.8 - 1e-4) {
      if (greenRailEastPts.length === 0) greenRailEastPts.push(railPtA);
      greenRailEastPts.push(railPtB);
    }
  }

  // 仅封闭最西端 X = -580.2 处与 Stage-1 河岸的实心接缝（不再在 -532 或 -344 加任何生硬端墙！）
  {
    const nPt = forecourtRow(-580.2, 0);
    const sPt = forecourtRow(-580.2, 1);
    colQuayWall.pushQuad([nPt[0], quaysideBaseY, nPt[2]], [sPt[0], quaysideBaseY, sPt[2]], sPt, nPt, [-1, 0, 0]);
  }

  // --- 4B. 全线连续墨绿四杠滨江栏杆（在 x ∈ [-425.2, -418.8] 亲水码头岸口处优雅断开 6.4m） ---
  const greenRailOpts = {
    height: 1.04,
    bars: 4,
    postSpacing: 2.6,
    railRadius: 0.032,
    topRailRadius: 0.056,
    postRadius: 0.044,
    bottomClearance: 0.22,
    segments: 6,
  };
  if (greenRailWestPts.length >= 2) buildRailingRun(colGreenRail, greenRailWestPts, 0, greenRailOpts);
  if (greenRailEastPts.length >= 2) buildRailingRun(colGreenRail, greenRailEastPts, 0, greenRailOpts);

  // --- 4C. 4 座圆形树池与环形石阶坐凳 (X = -493, -474, -456, -430) — 全面升级为柔光风格化多层丰盈榕树与洋紫荆树冠 ---
  const banyanCanopyTransforms = [];
  const bauhiniaCanopyTransforms = [];
  const sampleTrees = [];
  for (let tIdx = 0; tIdx < treeSeats.length; tIdx++) {
    const [stationX, tPos, radius] = treeSeats[tIdx];
    const [tx, baseY, tz] = forecourtRow(stationX, terraceFrac(stationX, tPos));
    const y = baseY + fullRise(stationX) * (tPos < 0.345 ? 1.0 : 0.5);

    colWarm.pushCylinder(tx, y - 0.55, tz, radius + 0.52, radius + 0.52, 0.72, 24);
    colLight.pushCylinder(tx, y + 0.17, tz, radius + 0.56, radius + 0.56, 0.09, 24);
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8;
      addSeat(group,tx+Math.sin(a)*(radius+.32),y+.26,tz+Math.cos(a)*(radius+.32),a,'树下石凳');
    }
    colWarm.pushCylinder(tx, y + 0.26, tz, radius - 0.10, radius - 0.10, 0.28, 24);
    colLight.pushCylinder(tx, y + 0.54, tz, radius + 0.06, radius + 0.06, 0.12, 24);
    colFoliage.pushCylinder(tx, y + 0.62, tz, radius - 0.42, radius - 0.42, 0.08, 20);

    if (isInFengqingSample(tx, tz)) {
      sampleTrees.push({ x: tx, y: y + 0.66, z: tz, scale: radius / 2.05, rotY: tIdx * 1.73 });
      continue;
    }

    const phase = stationX * 0.23;
    const fork = [tx + 0.16, y + 2.35, tz + 0.08];
    colWood.pushTube([tx, y + 0.60, tz], fork, 0.21, 8, { r1: 0.14 });

    for (let j = 0; j < 7; j++) {
      const ang = phase + (j * Math.PI * 2) / 7;
      const reach = radius * (0.68 + 0.14 * Math.cos(j + phase));
      const branchEnd = [tx + Math.cos(ang) * reach, y + 3.65 + (j % 3) * 0.28, tz + Math.sin(ang) * reach];
      colWood.pushTube(fork, branchEnd, 0.11, 6, { r1: 0.055 });

      for (const sgn of [-1, 1]) {
        const subAng = ang + sgn * 0.36;
        const tip = [
          branchEnd[0] + Math.cos(subAng) * 1.15,
          branchEnd[1] + 0.78 + sgn * 0.12,
          branchEnd[2] + Math.sin(subAng) * 1.15,
        ];
        colWood.pushTube(branchEnd, tip, 0.05, 5, { r1: 0.025 });

        const lampDrop = 0.88 + 0.16 * ((j + sgn + 1) % 3);
        const lampTop = tip[1] - lampDrop;
        colLantern.pushCylinder(tip[0], lampTop - 0.26, tip[2], 0.11, 0.14, 0.26, 8);
      }
    }

    // 饱满柔和的风格化多层次榕树/洋紫荆伞冠（自然包覆 7 向枝梢与挂灯）
    const isBauhiniaAccent = tIdx === 2;
    const crownTf = {
      x: tx + 0.08,
      y: y + (isBauhiniaAccent ? 1.15 : 0.78),
      z: tz + 0.04,
      rotY: phase,
      sx: isBauhiniaAccent ? 1.38 : 1.18 + (tIdx % 2) * 0.08,
      sy: isBauhiniaAccent ? 1.18 : 1.04 + (tIdx % 2) * 0.05,
      sz: isBauhiniaAccent ? 1.38 : 1.18 + (tIdx % 2) * 0.08,
    };
    if (isBauhiniaAccent) bauhiniaCanopyTransforms.push(crownTf);
    else banyanCanopyTransforms.push(crownTf);
  }

  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'ViewingSquareLightStoneAndCoping',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), getWarmStoneMat(materialLib), materialLib, {
    name: 'ViewingSquareWarmStonePaving',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'ViewingSquareDarkStoneRisersAndTrim',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colQuayWall.toGeometry(), materialLib.get('fqPortalMasonry'), materialLib, {
    name: 'QuaysideGravityMasonryWall',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colGreenRail.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'QuaysideGreenFourBarRailing',
    edges: false,
  });
  addMeshWithEdges(group, colFoliage.toGeometry(), materialLib.get('fqFoliage'), materialLib, {
    name: 'ViewingSquareTreePlanterTurf',
    edges: false,
  });

  const sharedTreeProtos = createSharedTreePrototypes();
  group.add(createSampleTrees(sampleTrees, materialLib, 'FengqingSampleQuaysideTrees'));
  const botPack = getBotanicalMaterialPack(materialLib);
  const vsBanyanMesh = createInstancedProps(
    sharedTreeProtos.canopyBanyan.geometry,
    botPack.materials.broadleafLight,
    banyanCanopyTransforms,
    'ViewingSquareTreeCanopies',
    { group }
  );
  if (vsBanyanMesh) {
    if (botPack.depthMaterials.broadleafLight) {
      vsBanyanMesh.customDepthMaterial = botPack.depthMaterials.broadleafLight;
    }
    const c = new THREE.Color();
    for (let i = 0; i < banyanCanopyTransforms.length; i++) {
      c.setRGB(0.95 + (i % 3) * 0.04, 1.0 + (i % 2) * 0.04, 0.94 + (i % 2) * 0.03);
      vsBanyanMesh.setColorAt(i, c);
    }
    if (vsBanyanMesh.instanceColor) vsBanyanMesh.instanceColor.needsUpdate = true;
  }
  const vsBauMesh = createInstancedProps(
    sharedTreeProtos.canopyBauhinia.geometry,
    botPack.materials.bauhinia,
    bauhiniaCanopyTransforms,
    'ViewingSquareBauhiniaCanopies',
    { group }
  );
  if (vsBauMesh && botPack.depthMaterials.bauhinia) {
    vsBauMesh.customDepthMaterial = botPack.depthMaterials.bauhinia;
  }

  addMeshWithEdges(group, colWood.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'ViewingSquareTreeTrunks',
    edges: false,
  });
  addMeshWithEdges(group, colLantern.toGeometry(), materialLib.get('fqCanopyAmber'), materialLib, {
    name: 'ViewingSquareHangingLanterns',
    edges: false,
  });

  // --- 4D. 实例化细杆滨江路灯与木长椅（全线覆盖西岸广场 -572 至 -352） ---
  const rimPlacement = (x, inset) => {
    const a = forecourtRow(x, 1.0);
    const b = forecourtRow(x + 1.2, 1.0);
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    return {
      x: a[0] + (dz / len) * inset,
      y: a[1],
      z: a[2] - (dx / len) * inset,
      rotY: Math.atan2(dx, dz),
    };
  };

  const lampStations = [-572, -558, -544, -530, -518, -504, -490, -476, -462, -448, -434, -420, -406, -392, -378, -364, -352];
  const benchStations = [-565, -550, -536, -523, -511, -497, -483, -468, -455, -440, -426, -412, -398, -384, -370, -358];

  const lampMatrices = lampStations.map((x) => rimPlacement(x, 0.78));
  const benchMatrices = benchStations.map((x) => rimPlacement(x, 1.05));

  const lampPoleProto = createCollector();
  lampPoleProto.pushCylinder(0, 0, 0, 0.14, 0.11, 0.36, 8);
  lampPoleProto.pushCylinder(0, 0.36, 0, 0.085, 0.055, 3.38, 8);
  lampPoleProto.pushCylinder(0, 4.14, 0, 0.25, 0.10, 0.14, 8);

  const lampHeadProto = createCollector();
  lampHeadProto.pushCylinder(0, 3.74, 0, 0.17, 0.20, 0.40, 8);

  createInstancedProps(lampPoleProto.toGeometry(), materialLib.get('fqMetalDark'), lampMatrices, 'QuaysideLampPoles', { group });
  createInstancedProps(lampHeadProto.toGeometry(), materialLib.get('fqCanopyWhite'), lampMatrices, 'QuaysideLampHeads', { group, castShadow: false });

  const benchBaseProto = createCollector();
  benchBaseProto.pushBox(0, 0.19, -0.78, 0.46, 0.38, 0.22, 0);
  benchBaseProto.pushBox(0, 0.19, 0.78, 0.46, 0.38, 0.22, 0);

  const benchWoodProto = createCollector();
  benchWoodProto.pushBox(0, 0.42, 0, 0.56, 0.09, 2.24, 0);
  benchWoodProto.pushOrientedBox(-0.24, 0.72, 0, 0.07, 0.34, 2.24, 0, 0, 0.18);

  const legacyBenches = benchMatrices.filter(p => !isInFengqingSample(p.x, p.z));
  const detailedBenchPlacements = benchMatrices.filter(p => isInFengqingSample(p.x, p.z));
  createInstancedProps(benchBaseProto.toGeometry(), materialLib.get('fqStoneDark'), legacyBenches, 'QuaysideBenchBases', { group });
  createInstancedProps(benchWoodProto.toGeometry(), materialLib.get('fqWood'), legacyBenches, 'QuaysideBenchWood', { group });
  addBenchRow(group,legacyBenches,.465,2.24,'亲水长椅',Math.PI/2);
  group.add(createSampleBenches(detailedBenchPlacements, createSampleFurnitureMaterials(materialLib)));

  return group;
}

// ── 6. 子组 5：FengqingEastRiverPark（东延滨江公园绿岛带 X∈[-344.0, -165.0]，零错台平接） ──

function buildEastRiverParkGroup(datums, mapCtx, materialLib, sampleShoreZ) {
  const group = new THREE.Group();
  group.name = 'FengqingEastRiverPark';

  const { quaysideBaseY } = datums;
  const bankY = UNIFIED_BANK_Y; // -1.99m，在 X = -344.0 与 ViewingSquare 0.00m 齐平！
  const parkWest = EAST_PARK_STATIONS[0][0]; // -344.0
  const parkEast = EAST_PARK_STATIONS[EAST_PARK_STATIONS.length - 1][0]; // -165.0

  const colLight = createCollector();
  const colWarm = createCollector();
  const colDark = createCollector();
  const colQuayWall = createCollector();
  const colFoliage = createCollector();
  const colGreenRail = createCollector();
  const colCanopyWhite = createCollector();
  const colCanopyAccent = createCollector();
  const colMetal = createCollector();
  const colWood = createCollector();

  // 严格共用统一外缘曲线 sampleQuayOuterZ(x)，在 X=-344.0 处与观景广场 0.00m 零错台！
  const sampleQuayOuterZ = (x) => sampleShoreZ(x) + sampleUnifiedQuayOffset(x);

  const parkXs = [-344.0, -341.0];
  for (let x = -335; x <= parkEast; x += 5) parkXs.push(x);

  const rows = [];
  for (const x of parkXs) {
    const outerZ = sampleQuayOuterZ(x);
    const prevZ = sampleQuayOuterZ(x - 5);
    const nextZ = sampleQuayOuterZ(x + 5);
    const dx = 10.0;
    const dz = nextZ - prevZ;
    const len = Math.hypot(dx, dz) || 1;
    const quayInner = [x + (4.5 * dz) / len, outerZ - (4.5 * dx) / len];

    let idx = EAST_PARK_STATIONS.findIndex((s) => s[0] >= x);
    if (idx < 0) idx = EAST_PARK_STATIONS.length - 1;
    const a = EAST_PARK_STATIONS[Math.max(0, idx - 1)];
    const b = EAST_PARK_STATIONS[idx];
    const t = a === b ? 0 : (x - a[0]) / (b[0] - a[0]);
    const landZ = mix(a[1], b[1], t);
    // 在 X = -344.0..-341.0 留出 3m 规整浅石材广场过渡带，绿岛带从 X = -341.0 以规整浅石材路缘框整齐起头！
    const islandFrac = x <= -341.0 + 0.01 ? 0.0 : mix(a[2], b[2], t);
    const midFrac = mix(0.50, 0.66, clamp((x + 225.0) / 45.0));

    const landPt = x === parkEast ? quayInner : [x, landZ];
    const seaPt = [x, outerZ];
    // 西端 X = -344.0 全横断面精确平接统一 bankY = -1.99m（0.00m 零错台！），再柔和顺接东侧自然地形
    const rawLandY = mapCtx && typeof mapCtx.sampleHeight === 'function'
      ? Math.max(bankY, mapCtx.sampleHeight(x, landPt[1]) + 0.14)
      : bankY + 0.04;
    const landY = mix(bankY, rawLandY, smoothstep((x + 344.0) / 14.0));

    rows.push({
      x,
      land: landPt,
      sea: seaPt,
      landY,
      seaY: bankY,
      w: islandFrac,
      left: midFrac - islandFrac * 0.5,
      right: midFrac + islandFrac * 0.5,
    });
  }

  const liftAt = (x) => clamp((x + 341.0) / 8.0) * clamp((parkEast - x) / 10.0);
  const ptAt = (r, frac, dy = 0) => [
    mix(r.land[0], r.sea[0], frac),
    mix(r.landY, r.seaY, frac) + dy,
    mix(r.land[1], r.sea[1], frac),
  ];

  const railPts = [];
  const treeMatrices = [];
  const lampMatrices = [];
  const benchMatrices = [];

  for (let i = 1; i < rows.length; i++) {
    const rA = rows[i - 1];
    const rB = rows[i];

    // 1) 北侧漫步道 + 南侧临江观景步道（明快 fqStoneLight + fqStoneWarm 双色拼花！）
    for (const [edgeFrac, side] of [
      [0.0, 'left'],
      [1.0, 'right'],
    ]) {
      const fA = side === 'left' ? rA.left : rA.right;
      const fB = side === 'left' ? rB.left : rB.right;
      const midA = mix(edgeFrac, fA, 0.22);
      const midB = mix(edgeFrac, fB, 0.22);

      const pA0 = ptAt(rA, edgeFrac);
      const pA1 = ptAt(rA, midA);
      const pA2 = ptAt(rA, fA);
      const pB0 = ptAt(rB, edgeFrac);
      const pB1 = ptAt(rB, midB);
      const pB2 = ptAt(rB, fB);

      if (side === 'left') {
        colLight.pushQuad(pA0, pA1, pB1, pB0, [0, 1, 0]);
        colWarm.pushQuad(pA1, pA2, pB2, pB1, [0, 1, 0]);
      } else {
        colWarm.pushQuad(pA2, pA1, pB1, pB2, [0, 1, 0]);
        colLight.pushQuad(pA1, pA0, pB0, pB1, [0, 1, 0]);
      }
    }

    // 2) 重力式石砌亲水驳岸墙（与观景广场完全同规格同压顶，深插 quaysideBaseY = -5.80m）
    const sA = ptAt(rA, 1.0);
    const sB = ptAt(rB, 1.0);
    const dx = sB[0] - sA[0];
    const dz = sB[2] - sA[2];
    const segLen = Math.hypot(dx, dz) || 1;
    const seaX = -dz / segLen;
    const seaZ = dx / segLen;

    const copA = [sA[0] + seaX * 0.16, sA[1], sA[2] + seaZ * 0.16];
    const copB = [sB[0] + seaX * 0.16, sB[1], sB[2] + seaZ * 0.16];
    colLight.pushQuad(sA, copA, copB, sB, [0, 1, 0]);
    colLight.pushQuad(
      [copA[0], copA[1] - 0.34, copA[2]],
      [copB[0], copB[1] - 0.34, copB[2]],
      copB,
      copA,
      [seaX, 0, seaZ]
    );
    colQuayWall.pushQuad(
      [sA[0] + seaX * 0.48, quaysideBaseY, sA[2] + seaZ * 0.48],
      [sB[0] + seaX * 0.48, quaysideBaseY, sB[2] + seaZ * 0.48],
      [sB[0], sB[1] - 0.34, sB[2]],
      [sA[0], sA[1] - 0.34, sA[2]],
      [seaX, 0.08, seaZ]
    );

    if (i === 1) railPts.push([sA[0] - seaX * 0.24, sA[1], sA[2] - seaZ * 0.24]);
    railPts.push([sB[0] - seaX * 0.24, sB[1], sB[2] - seaZ * 0.24]);

    // 3) 抬升石缘中央景观绿岛带
    if (rA.w > 0.01 || rB.w > 0.01) {
      const hA = Math.min(0.40, rA.w * 4.0) * liftAt(rA.x);
      const hB = Math.min(0.40, rB.w * 4.0) * liftAt(rB.x);
      const insetA = Math.min(0.04, rA.w * 0.18);
      const insetB = Math.min(0.04, rB.w * 0.18);

      for (const side of ['left', 'right']) {
        const sgn = side === 'left' ? 1 : -1;
        const fA = side === 'left' ? rA.left : rA.right;
        const fB = side === 'left' ? rB.left : rB.right;
        const pA = ptAt(rA, fA, 0);
        const pB = ptAt(rB, fB, 0);
        const pATop = ptAt(rA, fA, hA);
        const pBTop = ptAt(rB, fB, hB);
        const pAIn = ptAt(rA, fA + sgn * insetA, hA);
        const pBIn = ptAt(rB, fB + sgn * insetB, hB);

        colDark.pushQuad(pA, pB, pBTop, pATop, [0, 0, -sgn]);
        colLight.pushQuad(pATop, pBTop, pBIn, pAIn, [0, 1, 0]);
      }

      const crownA = rA.w > 0.01 ? 0.24 * liftAt(rA.x) : 0;
      const crownB = rB.w > 0.01 ? 0.24 * liftAt(rB.x) : 0;
      const lA = ptAt(rA, rA.left + insetA, hA);
      const lB = ptAt(rB, rB.left + insetB, hB);
      const mA = ptAt(rA, (rA.left + rA.right) * 0.5, hA + crownA);
      const mB = ptAt(rB, (rB.left + rB.right) * 0.5, hB + crownB);
      const rrA = ptAt(rA, rA.right - insetA, hA);
      const rrB = ptAt(rB, rB.right - insetB, hB);
      colFoliage.pushQuad(lA, mA, mB, lB, [0, 1, 0]);
      colFoliage.pushQuad(mA, rrA, rrB, mB, [0, 1, 0]);

      if (i % 2 === 1 && rB.w > 0.22 && rA.x > parkWest + 3) {
        const midF = (rA.left + rA.right) * 0.5;
        const t1 = ptAt(rA, midF - 0.12 * rA.w, hA + 0.16);
        const scale1 = 0.88 + Math.sin(rA.x * 0.27) * 0.18;
        treeMatrices.push({ x: t1[0], y: t1[1], z: t1[2], rotY: rA.x * 0.37, sx: scale1, sy: scale1, sz: scale1 });
        if (rA.w > 0.58 && i % 4 === 1) {
          const t2 = ptAt(rA, midF + 0.26 * rA.w, hA + 0.12);
          const scale2 = 0.72 + Math.cos(rA.x * 0.41) * 0.12;
          treeMatrices.push({ x: t2[0], y: t2[1], z: t2[2], rotY: rA.x * 1.13, sx: scale2, sy: scale2, sz: scale2 });
        }
      }
    }

    // 4) 沿线 7 座低层滨江白色轻质小亭/遮阳蓬 (X = -285, -280, -275, -265, -260, -250, -245)
    if ([-285, -280, -275, -265, -260, -250, -245].includes(rA.x)) {
      const center = ptAt(rA, 0.06, 0);
      const yaw = -Math.atan2(rB.land[1] - rA.land[1], rB.land[0] - rA.land[0]);
      const cY = Math.cos(yaw);
      const sY = Math.sin(yaw);
      const lp = (u, h, v) => [center[0] + cY * u + sY * v, center[1] + h, center[2] - sY * u + cY * v];

      const halfX = 1.72;
      const halfZ = 1.18;
      const eaveH = 2.24;
      const ridgeH = 2.96;

      for (const u of [-1.52, 1.52]) {
        for (const v of [-0.98, 0.98]) {
          colMetal.pushTube(lp(u, 0, v), lp(u, eaveH, v), 0.038, 6);
        }
        colMetal.pushTube(lp(u, eaveH - 0.08, -0.98), lp(u, eaveH - 0.08, 0.98), 0.035, 6);
      }

      const roofCol = i % 3 === 0 ? colCanopyAccent : colCanopyWhite;
      const c0 = lp(-halfX, eaveH, -halfZ);
      const c1 = lp(halfX, eaveH, -halfZ);
      const c2 = lp(halfX, eaveH, halfZ);
      const c3 = lp(-halfX, eaveH, halfZ);
      const r0 = lp(-0.58, ridgeH, 0);
      const r1 = lp(0.58, ridgeH, 0);

      roofCol.pushQuad(c0, r0, r1, c1, [0, 0.8, -0.6]);
      roofCol.pushTri(c1, r1, c2, [0.6, 0.8, 0]);
      roofCol.pushQuad(c2, r1, r0, c3, [0, 0.8, 0.6]);
      roofCol.pushTri(c3, r0, c0, [-0.6, 0.8, 0]);
      // 棚底内顶面封实防抬头透空
      roofCol.pushQuad(c0, c1, c2, c3, [0, -1, 0]);
      const skirt = [
        [c0, c1, [0, 0, -1]],
        [c1, c2, [1, 0, 0]],
        [c2, c3, [0, 0, 1]],
        [c3, c0, [-1, 0, 0]],
      ];
      for (const [pA, pB, norm] of skirt) {
        roofCol.pushQuad([pA[0], pA[1] - 0.22, pA[2]], [pB[0], pB[1] - 0.22, pB[2]], pB, pA, norm);
      }

      const ctr = lp(0, 0, -0.36);
      colWood.pushBox(ctr[0], center[1] + 0.44, ctr[2], 2.75, 0.88, 0.72, yaw);
      colLight.pushBox(ctr[0], center[1] + 0.92, ctr[2], 2.90, 0.09, 0.82, yaw);
    }

    const yawRim = Math.atan2(dx, dz);
    if (i % 3 === 0) {
      lampMatrices.push({ x: sA[0] - seaX * 0.82, y: sA[1], z: sA[2] - seaZ * 0.82, rotY: yawRim });
    }
    if (i % 4 === 2) {
      benchMatrices.push({ x: sA[0] - seaX * 1.15, y: sA[1], z: sA[2] - seaZ * 1.15, rotY: yawRim });
    }
  }

  // 公园带临江墨绿四杠栏杆（X = -344.0 与观景广场栏杆 0.00m 首尾相接直抵 X = -165.0）
  buildRailingRun(colGreenRail, railPts, 0, {
    height: 1.04,
    bars: 4,
    postSpacing: 2.6,
    railRadius: 0.032,
    topRailRadius: 0.056,
    postRadius: 0.044,
    bottomClearance: 0.22,
    segments: 6,
  });

  if (rows.length > 0) {
    const w0 = rows[0];
    const pL = ptAt(w0, w0.left, 0);
    const pR = ptAt(w0, w0.right, 0);
    colWarm.pushQuad([pL[0], pL[1] - 0.4, pL[2]], [pR[0], pR[1] - 0.4, pR[2]], pR, pL, [-1, 0, 0]);
  }

  addMeshWithEdges(group, colLight.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'EastRiverParkLightPavingAndCoping',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colWarm.toGeometry(), getWarmStoneMat(materialLib), materialLib, {
    name: 'EastRiverParkWarmFlagstone',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'EastRiverParkCurbs',
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colQuayWall.toGeometry(), materialLib.get('fqPortalMasonry'), materialLib, {
    name: 'EastRiverParkQuaysideWall',
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colFoliage.toGeometry(), materialLib.get('fqFoliage'), materialLib, {
    name: 'EastRiverParkLawnIsland',
    softEdges: true,
    edgeAngle: 38,
  });
  addMeshWithEdges(group, colGreenRail.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'EastRiverParkGreenRailing',
    edges: false,
  });
  addMeshWithEdges(group, colCanopyWhite.toGeometry(), materialLib.get('fqCanopyWhite'), materialLib, {
    name: 'EastRiverParkWhitePavilions',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, colCanopyAccent.toGeometry(), materialLib.get('fqCanopyAmber'), materialLib, {
    name: 'EastRiverParkAccentPavilions',
    edgeAngle: 24,
  });
  addMeshWithEdges(group, colMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'EastRiverParkPavilionFrames',
    edges: false,
  });
  addMeshWithEdges(group, colWood.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'EastRiverParkPavilionCounters',
    edgeAngle: 28,
  });

  const parkTrunkProto = createCollector();
  parkTrunkProto.pushCylinder(0, -0.1, 0, 0.22, 0.14, 2.8, 7);
  parkTrunkProto.pushTube([0, 2.2, 0], [0.95, 3.6, 0.45], 0.09, 5, { r1: 0.04 });
  parkTrunkProto.pushTube([0, 2.3, 0], [-0.85, 3.7, -0.55], 0.09, 5, { r1: 0.04 });
  parkTrunkProto.pushTube([0, 2.4, 0], [0.15, 3.8, -0.95], 0.08, 5, { r1: 0.04 });

  createInstancedProps(parkTrunkProto.toGeometry(), materialLib.get('fqWood'), treeMatrices, 'EastRiverParkTreeTrunks', { group });

  // 彻底替换东滨江公园棱角棱柱树冠为全城统一柔光风格化丰盈榕树 + 粉白洋紫荆树冠
  const eastTreeProtos = createSharedTreePrototypes();
  const eastBotPack = getBotanicalMaterialPack(materialLib);
  const eastBanyanTfs = [];
  const eastBauhiniaTfs = [];
  for (let i = 0; i < treeMatrices.length; i++) {
    const tf = treeMatrices[i];
    const s = tf.sx ?? 1.0;
    const isBau = i % 3 === 1;
    const adj = {
      x: tf.x,
      y: tf.y + (isBau ? 0.58 * s : 0.45 * s),
      z: tf.z,
      rotY: tf.rotY || 0,
      sx: s * (isBau ? 1.18 : 1.08),
      sy: (tf.sy ?? s) * (isBau ? 1.12 : 1.05),
      sz: (tf.sz ?? s) * (isBau ? 1.18 : 1.08),
    };
    if (isBau) eastBauhiniaTfs.push(adj);
    else eastBanyanTfs.push(adj);
  }

  const eastBanyanMesh = createInstancedProps(
    eastTreeProtos.canopyBanyan.geometry,
    eastBotPack.materials.broadleafLight,
    eastBanyanTfs,
    'EastRiverParkTreeCrowns',
    { group }
  );
  if (eastBanyanMesh) {
    if (eastBotPack.depthMaterials.broadleafLight) {
      eastBanyanMesh.customDepthMaterial = eastBotPack.depthMaterials.broadleafLight;
    }
    const c = new THREE.Color();
    for (let i = 0; i < eastBanyanTfs.length; i++) {
      const h = Math.abs(Math.sin(eastBanyanTfs[i].x * 0.21 + i * 1.37)) % 1;
      const lum = 0.88 + h * 0.20;
      c.setRGB(lum * 0.96, lum * 1.03, lum * 0.92);
      eastBanyanMesh.setColorAt(i, c);
    }
    if (eastBanyanMesh.instanceColor) eastBanyanMesh.instanceColor.needsUpdate = true;
  }

  const eastBauMesh = createInstancedProps(
    eastTreeProtos.canopyBauhinia.geometry,
    eastBotPack.materials.bauhinia,
    eastBauhiniaTfs,
    'EastRiverParkBauhiniaCrowns',
    { group }
  );
  if (eastBauMesh) {
    if (eastBotPack.depthMaterials.bauhinia) {
      eastBauMesh.customDepthMaterial = eastBotPack.depthMaterials.bauhinia;
    }
    const c = new THREE.Color();
    for (let i = 0; i < eastBauhiniaTfs.length; i++) {
      const lum = 0.92 + ((i % 3) * 0.05);
      c.setRGB(lum * 1.02, lum * 0.96, lum * 1.00);
      eastBauMesh.setColorAt(i, c);
    }
    if (eastBauMesh.instanceColor) eastBauMesh.instanceColor.needsUpdate = true;
  }

  const eLampPole = createCollector();
  eLampPole.pushCylinder(0, 0, 0, 0.12, 0.06, 3.6, 7);
  eLampPole.pushCylinder(0, 4.0, 0, 0.22, 0.10, 0.12, 7);
  const eLampHead = createCollector();
  eLampHead.pushCylinder(0, 3.6, 0, 0.16, 0.19, 0.40, 7);

  createInstancedProps(eLampPole.toGeometry(), materialLib.get('fqMetalDark'), lampMatrices, 'EastRiverParkLampPoles', { group });
  createInstancedProps(eLampHead.toGeometry(), materialLib.get('fqCanopyWhite'), lampMatrices, 'EastRiverParkLampHeads', { group, castShadow: false });

  const eBenchWood = createCollector();
  eBenchWood.pushBox(0, 0.42, 0, 0.54, 0.09, 2.1, 0);
  eBenchWood.pushOrientedBox(-0.22, 0.70, 0, 0.07, 0.32, 2.1, 0, 0, 0.16);
  const eBenchBase = createCollector();
  eBenchBase.pushBox(0, 0.19, -0.72, 0.42, 0.38, 0.20, 0);
  eBenchBase.pushBox(0, 0.19, 0.72, 0.42, 0.38, 0.20, 0);

  addBenchRow(group,benchMatrices,.465,2.1,'观江长椅',Math.PI/2);
  createInstancedProps(eBenchBase.toGeometry(), materialLib.get('fqStoneDark'), benchMatrices, 'EastRiverParkBenchBases', { group });
  createInstancedProps(eBenchWood.toGeometry(), materialLib.get('fqWood'), benchMatrices, 'EastRiverParkBenchWood', { group });

  return group;
}

// ── 7. 顶层导出总装入口 ──────────────────────────────────────────────────────

/**
 * 构建风情港滨江大平台、玻璃展亭、中层挑廊、下层观景广场与亲水驳岸、东延滨江公园带。
 * @param {object} datums resolveFengqingDatums(mapCtx) 返回的统一标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} FengqingPlazaAndQuaysideGroup（含 5 个独立命名子 Group）
 */
export function createFengqingPlazaAndQuayside(datums, mapCtx, materialLib) {
  const resolvedDatums = datums || resolveFengqingDatums(mapCtx);
  const root = new THREE.Group();
  root.name = 'FengqingPlazaAndQuaysideGroup';

  const sampleShoreZ = createShoreSampler(mapCtx);
  const deckHeight = createDeckHeightFn(resolvedDatums);
  const placedPiers = [];

  // 让花叶与每个既有花台共用一次放样。组的挂载顺序和识别名保持不变。
  const beds = [];
  const glassPavilionAndCanopies = buildGlassPavilionAndCanopiesGroup(resolvedDatums, materialLib, deckHeight, beds);
  const upperPlaza = buildUpperPlazaGroup(resolvedDatums, mapCtx, materialLib, deckHeight, placedPiers, beds);
  const middleGallery = buildMiddleGalleryGroup(resolvedDatums, materialLib, placedPiers);
  const viewingSquareAndQuayside = buildViewingSquareAndQuaysideGroup(resolvedDatums, mapCtx, materialLib, sampleShoreZ);
  const eastRiverPark = buildEastRiverParkGroup(resolvedDatums, mapCtx, materialLib, sampleShoreZ);

  root.add(upperPlaza);
  root.add(glassPavilionAndCanopies);
  root.add(middleGallery);
  root.add(viewingSquareAndQuayside);
  root.add(eastRiverPark);

  const minPierRoadDist = placedPiers.reduce((acc, p) => Math.min(acc, p.dist), Infinity);
  root.userData.audit = {
    pierCount: placedPiers.length,
    minPierRoadDist: Number.isFinite(minPierRoadDist) ? +minPierRoadDist.toFixed(3) : null,
    liujiangRoadClearHalfW: LIUJIANG_RD_CLEAR_HALF_W,
    quaysideBaseY: resolvedDatums.quaysideBaseY,
    unifiedBankY: UNIFIED_BANK_Y,
    quaySpanX: [-580.2, -165.0],
  };

  return root;
}
