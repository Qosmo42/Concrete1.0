import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
  makeLocalFrame,
} from '../dongmen-gate/DongmenKit.js';

/**
 * 阶段 4.6「柳州金沙角（船形观景台 × 波浪广场 × 南北双人工沙滩 × 滨江步道与景观设施）」
 * Clean-Slate 共享基准、实测江岸线采样器、保护道路净空守卫与 100% 实心封闭 3D 几何工具库（JinshajiaoKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 完整 re-export DongmenKit / YaobuKit / CbdKit / FengqingKit 核心实心 3D 原语；
 * - 提供金沙角段精确岸线折线（water[0].ring[0][61..70]）的弧长参数化采样器与平滑河向法线；
 * - 提供周边 Stage-1 保护道路（滨江东路 road#7、东侧支路 road#544、滨江步道 road#1779）净空守卫；
 * - 提供 100% 实心封闭多截面条带推扫原语 `pushSolidSectionStrip`（沙滩、阶梯看台、弧形压顶均零悬空零单面）。
 */

export {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
  makeLocalFrame,
};

/** 柳州金沙角片区默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 一致） */
export const JINSHAJIAO_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.20,
  plazaY: -1.90,
  stage1CopY: -1.94,
  waterY: -5.00,
  riverBedY: -10.50,
  shipBaseY: -1.90,
  shipDeckY: 3.15,
  shipLookoutY: 4.60,
  beachTopY: -3.42,
  beachWetY: -4.55,
  beachWaterlineY: -4.92,
  beachFoundationY: -7.60,
  jettyDeckY: -4.15,
  circularPlazaY: -1.94,
});

/**
 * 柳江金沙角段实测岸线折线（water[0].rings[0][61..70]，由南向北严格有序，总长 ~352.3m）。
 * 沿折线前进方向（南→北）右侧法线 (-dz/L, dx/L) 严格指向柳江水域（东南/东）。
 */
export const JINSHAJIAO_SHORE_POLY = Object.freeze([
  Object.freeze([274.5, 168.4]), // [61]
  Object.freeze([345.3, 94.2]),  // [62] 南人工沙滩南中段
  Object.freeze([386.7, 34.5]),  // [63] 南人工沙滩北端 / 波浪广场南界
  Object.freeze([401.9, 1.0]),   // [64] 波浪广场中轴岸线
  Object.freeze([419.3, -31.3]), // [65] 波浪广场北界
  Object.freeze([430.2, -39.6]), // [66] 北人工沙滩南弯
  Object.freeze([438.9, -48.0]), // [67] 北人工沙滩中南
  Object.freeze([449.8, -61.2]), // [68] 北人工沙滩中段
  Object.freeze([458.5, -101.8]),// [69] 北人工沙滩北端 / 木栈桥南
  Object.freeze([459.6, -120.9]),// [70] 北段延伸
]);

/**
 * 金沙角片区周边 Stage-1 保护道路中心折线（严禁任何地标体块、花池、树干或灯柱侵入净空）。
 * - `road#7` 滨江东路宽 10m + 双侧人行道与路缘各 ~2.12m => 总半宽取 7.25m（绝不侵占车行道及人行道）
 */
export const JINSHAJIAO_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'binjiang-east-road-7',
    name: '滨江东路（road#7）',
    roadIndex: 7,
    halfWidth: 7.25,
    points: Object.freeze([
      Object.freeze([471.8, -219.8]),
      Object.freeze([457.6, -174.6]),
      Object.freeze([448.2, -154.5]),
      Object.freeze([432.1, -130.9]),
      Object.freeze([399.8, -99.6]),
      Object.freeze([360.0, -75.8]),
      Object.freeze([329.7, -53.0]),
      Object.freeze([310.9, -25.6]),
      Object.freeze([293.6, 11.3]),
      Object.freeze([281.0, 86.6]),
      Object.freeze([275.3, 108.2]),
      Object.freeze([264.0, 135.6]),
      Object.freeze([243.8, 157.8]),
      Object.freeze([188.5, 205.1]),
    ]),
  }),
  Object.freeze({
    id: 'jinshajiao-west-branch-544',
    name: '金沙角南侧支路（road#544）',
    roadIndex: 544,
    halfWidth: 4.5,
    points: Object.freeze([
      Object.freeze([162.5, 81.7]),
      Object.freeze([189.5, 90.1]),
      Object.freeze([275.3, 108.2]),
    ]),
  }),
  Object.freeze({
    id: 'jinshajiao-south-footway-1779',
    name: '滨江南侧步行道（road#1779）',
    roadIndex: 1779,
    halfWidth: 1.9,
    points: Object.freeze([
      Object.freeze([270.5, 154.9]),
      Object.freeze([281.2, 137.0]),
    ]),
  }),
]);

// 预计算岸线弧长表与平滑河向法线
const SHORE_META = (() => {
  const pts = JINSHAJIAO_SHORE_POLY;
  const n = pts.length;
  const cumS = new Array(n).fill(0);
  const segT = [];
  const segN = [];

  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dz) || 1;
    cumS[i + 1] = cumS[i] + len;
    segT.push([dx / len, dz / len]);
    // 南→北折线的右侧法线指向东南/东江面
    segN.push([-dz / len, dx / len]);
  }

  // 逐顶点平滑法线
  const vertN = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      vertN[i] = segN[0];
    } else if (i === n - 1) {
      vertN[i] = segN[n - 2];
    } else {
      const nx = segN[i - 1][0] + segN[i][0];
      const nz = segN[i - 1][1] + segN[i][1];
      const l = Math.hypot(nx, nz) || 1;
      vertN[i] = [nx / l, nz / l];
    }
  }

  return { pts, n, cumS, totalLen: cumS[n - 1], segT, segN, vertN };
})();

/** 金沙角实测岸线总弧长（米） */
export const JINSHAJIAO_SHORE_LENGTH = SHORE_META.totalLen;

/**
 * 按弧长 s（南→北，0 .. JINSHAJIAO_SHORE_LENGTH）采样金沙角实测岸线坐标、切线与平滑河向单位法线。
 * @param {number} s 弧长（米）
 * @returns {{ x: number, z: number, tx: number, tz: number, nx: number, nz: number, segNx: number, segNz: number, s: number }}
 */
export function sampleJinshajiaoShore(s) {
  const { pts, n, cumS, totalLen, segT, segN, vertN } = SHORE_META;
  const clampedS = Math.max(0, Math.min(totalLen, s));

  let idx = 0;
  while (idx < n - 2 && cumS[idx + 1] < clampedS) idx++;

  const segLen = Math.max(1e-6, cumS[idx + 1] - cumS[idx]);
  const t = (clampedS - cumS[idx]) / segLen;
  const x = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * t;
  const z = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * t;

  // 平滑插值河向法线，消除拐角自交
  const rawNx = vertN[idx][0] + (vertN[idx + 1][0] - vertN[idx][0]) * t;
  const rawNz = vertN[idx][1] + (vertN[idx + 1][1] - vertN[idx][1]) * t;
  const nl = Math.hypot(rawNx, rawNz) || 1;
  const nx = rawNx / nl;
  const nz = rawNz / nl;

  return {
    x,
    z,
    tx: segT[idx][0],
    tz: segT[idx][1],
    nx,
    nz,
    segNx: segN[idx][0],
    segNz: segN[idx][1],
    s: clampedS,
  };
}

/**
 * 按世界坐标 Z 采样金沙角岸线 X（岸线 Z 从南 +168.4 到北 -120.9 严格单调递减）。
 * @param {number} z
 * @returns {number | null}
 */
export function sampleShoreXAtZ(z) {
  const pts = JINSHAJIAO_SHORE_POLY;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    if ((z0 >= z && z1 <= z) || (z0 <= z && z1 >= z)) {
      const denom = z1 - z0;
      const t = Math.abs(denom) > 1e-6 ? (z - z0) / denom : 0;
      return x0 + (x1 - x0) * t;
    }
  }
  return null;
}

/**
 * 按世界坐标 Z 采样滨江东路（road#7）中心线 X（Z 从北 -219.8 到南 +205.1 严格单调递增）。
 * @param {number} z
 * @returns {number | null}
 */
export function sampleBinjiangRoadXAtZ(z) {
  const pts = JINSHAJIAO_PROTECTED_ROADS[0].points;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    if ((z0 <= z && z1 >= z) || (z0 >= z && z1 <= z)) {
      const denom = z1 - z0;
      const t = Math.abs(denom) > 1e-6 ? (z - z0) / denom : 0;
      return x0 + (x1 - x0) * t;
    }
  }
  return null;
}

/**
 * 逐点采样金沙角片区地形标高（自动兜底 -2.20m）。
 */
export function sampleJinshajiaoGroundY(x, z, mapCtx, fallback = JINSHAJIAO_DEFAULT_DATUMS.groundY) {
  return sampleCbdGroundY(x, z, mapCtx, fallback);
}

/**
 * 动态解析金沙角全区统一标高字典（与 TerrainAndRiverLayer / Stage-1 驳岸严格同步）。
 * @param {object} mapCtx createMapContext 返回值
 */
export function resolveJinshajiaoDatums(mapCtx) {
  const sampleGround = (x, z) =>
    sampleJinshajiaoGroundY(x, z, mapCtx, JINSHAJIAO_DEFAULT_DATUMS.groundY);
  const r4 = (v) => Math.round(v * 10000) / 10000;

  const groundY = r4(sampleGround(350.0, 10.0));
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : JINSHAJIAO_DEFAULT_DATUMS.waterY;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : JINSHAJIAO_DEFAULT_DATUMS.riverBedY;

  const stage1CopY = r4(Math.max(groundY, waterY + 2.75) + 0.26); // -1.94m
  const plazaY = r4(stage1CopY + 0.04); // -1.90m（微高于压顶 4cm 零 Z-fighting）
  const shipBaseY = plazaY;
  const shipDeckY = r4(shipBaseY + 5.05); // +3.15m
  const shipLookoutY = r4(shipBaseY + 6.50); // +4.60m
  const beachTopY = r4(waterY + 1.58); // -3.42m
  const beachWetY = r4(waterY + 0.45); // -4.55m
  const beachWaterlineY = r4(waterY + 0.08); // -4.92m
  const beachFoundationY = r4(waterY - 2.60); // -7.60m（深埋水下 2.6m 绝不悬空）
  const jettyDeckY = r4(waterY + 0.85); // -4.15m
  const circularPlazaY = r4(groundY + 0.26); // -1.94m

  return {
    groundY,
    stage1CopY,
    plazaY,
    waterY,
    riverBedY,
    shipBaseY,
    shipDeckY,
    shipLookoutY,
    beachTopY,
    beachWetY,
    beachWaterlineY,
    beachFoundationY,
    jettyDeckY,
    circularPlazaY,
    sampleGround,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 查询二维点 (x, z) 是否侵入金沙角周边 Stage-1 保护道路净空。
 * 命中时返回 { id, name, halfWidth, dist }，安全返回 null。
 */
export function checkJinshajiaoProtectedRoad(x, z, extraMargin = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const margin = Number.isFinite(extraMargin) ? extraMargin : 0;
  for (let i = 0; i < JINSHAJIAO_PROTECTED_ROADS.length; i++) {
    const road = JINSHAJIAO_PROTECTED_ROADS[i];
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + margin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

/**
 * 布尔守卫：判断二维点 (x, z) 是否落入 Stage-1 保护道路净空。
 */
export function isInJinshajiaoProtectedRoad(x, z, extraMargin = 0) {
  return checkJinshajiaoProtectedRoad(x, z, extraMargin) !== null;
}

/**
 * 刷新收集器为 THREE.Mesh 并挂接建筑师级折痕描边（EdgesGeometry）。
 */
export function flushCol(group, col, matKey, materialLib, name, opts = {}) {
  if (!col || col.isEmpty()) return null;
  const geo = col.toGeometry();
  return addMeshWithEdges(group, geo, materialLib.get(matKey), materialLib, {
    name,
    ...opts,
  });
}

/**
 * 沿任意 2D 折线推扫 100% 实心封闭石板条带（带自动斜接角、底面与起止封端，零悬空零 Z-fighting）。
 */
export function pushSolidPathRibbon(collector, pts, halfWidth, yBot, yTop) {
  if (!collector || !Array.isArray(pts) || pts.length < 2 || halfWidth <= 0.03) return;
  const n = pts.length;
  const segDirs = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dz) || 1;
    segDirs.push([dx / len, dz / len]);
  }

  const leftPts = [];
  const rightPts = [];
  const normals = [];
  for (let i = 0; i < n; i++) {
    let nx;
    let nz;
    let scale = 1;
    if (i === 0) {
      nx = -segDirs[0][1];
      nz = segDirs[0][0];
    } else if (i === n - 1) {
      nx = -segDirs[n - 2][1];
      nz = segDirs[n - 2][0];
    } else {
      const n0x = -segDirs[i - 1][1];
      const n0z = segDirs[i - 1][0];
      const n1x = -segDirs[i][1];
      const n1z = segDirs[i][0];
      nx = n0x + n1x;
      nz = n0z + n1z;
      const ml = Math.hypot(nx, nz) || 1;
      nx /= ml;
      nz /= ml;
      const dot = Math.max(0.55, nx * n1x + nz * n1z);
      scale = Math.min(1.45, 1 / dot);
    }
    const off = halfWidth * scale;
    leftPts.push([pts[i][0] + nx * off, pts[i][1] + nz * off]);
    rightPts.push([pts[i][0] - nx * off, pts[i][1] - nz * off]);
    normals.push([nx, nz]);
  }

  for (let i = 0; i < n - 1; i++) {
    const lt0 = [leftPts[i][0], yTop, leftPts[i][1]];
    const rt0 = [rightPts[i][0], yTop, rightPts[i][1]];
    const lt1 = [leftPts[i + 1][0], yTop, leftPts[i + 1][1]];
    const rt1 = [rightPts[i + 1][0], yTop, rightPts[i + 1][1]];

    const lb0 = [leftPts[i][0], yBot, leftPts[i][1]];
    const rb0 = [rightPts[i][0], yBot, rightPts[i][1]];
    const lb1 = [leftPts[i + 1][0], yBot, leftPts[i + 1][1]];
    const rb1 = [rightPts[i + 1][0], yBot, rightPts[i + 1][1]];

    const nL = [normals[i][0] + normals[i + 1][0], 0, normals[i][1] + normals[i + 1][1]];
    const nR = [-nL[0], 0, -nL[2]];

    collector.pushQuad(lt0, lt1, rt1, rt0, [0, 1, 0]);
    collector.pushQuad(lb0, rb0, rb1, lb1, [0, -1, 0]);
    collector.pushQuad(lb0, lb1, lt1, lt0, nL);
    collector.pushQuad(rb0, rt0, rt1, rb1, nR);
  }

  const tStart = [-segDirs[0][0], 0, -segDirs[0][1]];
  const tEnd = [segDirs[n - 2][0], 0, segDirs[n - 2][1]];
  collector.pushQuad(
    [leftPts[0][0], yBot, leftPts[0][1]],
    [leftPts[0][0], yTop, leftPts[0][1]],
    [rightPts[0][0], yTop, rightPts[0][1]],
    [rightPts[0][0], yBot, rightPts[0][1]],
    tStart
  );
  collector.pushQuad(
    [rightPts[n - 1][0], yBot, rightPts[n - 1][1]],
    [rightPts[n - 1][0], yTop, rightPts[n - 1][1]],
    [leftPts[n - 1][0], yTop, leftPts[n - 1][1]],
    [leftPts[n - 1][0], yBot, leftPts[n - 1][1]],
    tEnd
  );
}

/**
 * 推扫一组横截面轮廓序列，生成 100% 实心封闭 3D 立体带体（适合斜坡沙滩、弧形看台、变高防浪堰墙）。
 * 每个截面 `sec` 格式为 `{ inner: [x, y, z], outer: [x, y, z], yBot: number, outN: [nx, nz] }`。
 */
export function pushSolidSectionStrip(collector, sections) {
  if (!collector || !Array.isArray(sections) || sections.length < 2) return;
  const n = sections.length;

  for (let i = 0; i < n - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];

    const aInT = a.inner;
    const aOutT = a.outer;
    const bInT = b.inner;
    const bOutT = b.outer;

    const aInB = [aInT[0], a.yBot, aInT[2]];
    const aOutB = [aOutT[0], a.yBot, aOutT[2]];
    const bInB = [bInT[0], b.yBot, bInT[2]];
    const bOutB = [bOutT[0], b.yBot, bOutT[2]];

    const ox = (a.outN[0] + b.outN[0]) * 0.5;
    const oz = (a.outN[1] + b.outN[1]) * 0.5;

    // 顶坡面 (+Y 朝上)
    collector.pushQuad(aInT, bInT, bOutT, aOutT, [0, 1, 0]);
    // 底面 (-Y 朝下)
    collector.pushQuad(aInB, aOutB, bOutB, bInB, [0, -1, 0]);
    // 外立面（朝江面）
    collector.pushQuad(aOutB, aOutT, bOutT, bOutB, [ox, 0, oz]);
    // 内立面（朝陆地）
    collector.pushQuad(aInB, bInB, bInT, aInT, [-ox, 0, -oz]);
  }

  // 起止两端实心封闭盖板
  const first = sections[0];
  const last = sections[n - 1];
  const sdx = sections[1].outer[0] - first.outer[0];
  const sdz = sections[1].outer[2] - first.outer[2];
  collector.pushQuad(
    [first.inner[0], first.yBot, first.inner[2]],
    first.inner,
    first.outer,
    [first.outer[0], first.yBot, first.outer[2]],
    [-sdx, 0, -sdz]
  );

  const edx = last.outer[0] - sections[n - 2].outer[0];
  const edz = last.outer[2] - sections[n - 2].outer[2];
  collector.pushQuad(
    [last.outer[0], last.yBot, last.outer[2]],
    last.outer,
    last.inner,
    [last.inner[0], last.yBot, last.inner[2]],
    [edx, 0, edz]
  );
}
