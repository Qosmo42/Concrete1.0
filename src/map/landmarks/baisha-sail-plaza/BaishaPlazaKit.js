import * as THREE from 'three';
import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
} from '../yaobu-ancient-town/YaobuKit.js';

/**
 * 阶段 4.6「白沙大桥白帆广场（七叶白帆张拉膜亭群 × 弧形拱廊 × 悬挑观江挑台与亲水阶梯看台 × 南侧游船码头 × 滨江树阵）」
 * Clean-Slate 共享基准、实测岸线/路网避让器与 100% 实心封闭双曲张拉膜几何原语库（BaishaPlazaKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 严格避让：
 *   1. 白沙大桥主桥与东引桥走廊（BaishaBridge.js: East abutment (727.57, -3855.19), z ∈ [-3868.5, -3842.0]）
 *   2. 观光路（road#429, residential, w=6.0m, 东岸滨水与白帆建筑群之间的 2 车道景观路）
 *   3. 沿江路双幅（road#1 / road#567, secondary, w=7.8m, 广场东界城市主干道）
 *   4. 北侧联络道（road#738, residential, w=6.0m, z ≈ -3805..-3815）
 * - 所有张拉膜帆篷均由双层厚度壳体 + 四周封闭封边构成，100% 实心封闭体，杜绝单面纸片与穿模！
 */

export {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  distToSegment2D,
  distToPolyline2D,
};

/** 白沙白帆广场默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 一致） */
export const BAISHA_PLAZA_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.2,
  parkY: -2.155,
  plazaY: -1.96,
  terraceY: -1.58,
  deckY: -1.12,
  lowerQuayY: -3.42,
  pontoonY: -4.56,
  waterY: -5.0,
  foundationY: -6.5,
  riverBedY: -10.5,
  bridgeDeckY: 4.176,
});

/**
 * 柳江东岸白沙段实测岸线折线（waters[0].rings[0][106..108]）。
 * 顶点按 Z 从北 (-3929.9) 到南 (-3571.4) 严格单调递增。
 */
export const BAISHA_SHORE_POLY = Object.freeze([
  Object.freeze([748.0, -3929.9]),
  Object.freeze([685.9, -3702.8]),
  Object.freeze([655.5, -3571.4]),
]);

/**
 * 白沙大桥及周边全部需严格保护的 Stage-1 道路与桥梁走廊（严禁任何建筑、帆篷、台阶、灯柱或乔木侵入）。
 */
export const BAISHA_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'guangguang-road-429',
    name: '观光路（road#429，w=6m，净空含路缘人行道 ±5.3m）',
    halfWidth: 5.3,
    points: Object.freeze([
      Object.freeze([866.4, -4234.4]),
      Object.freeze([780.2, -3797.2]),
      Object.freeze([686.1, -3352.8]),
    ]),
  }),
  Object.freeze({
    id: 'yanjiang-road-west-1',
    name: '沿江路西幅（road#1，w=7.8m，净空含路缘人行道 ±7.2m）',
    halfWidth: 7.2,
    points: Object.freeze([
      Object.freeze([966.6, -4408.2]),
      Object.freeze([748.9, -3284.5]),
    ]),
  }),
  Object.freeze({
    id: 'yanjiang-road-east-567',
    name: '沿江路东幅（road#567，w=7.8m，净空 ±7.2m）',
    halfWidth: 7.2,
    points: Object.freeze([
      Object.freeze([755.6, -3266.5]),
      Object.freeze([970.9, -4384.6]),
    ]),
  }),
  Object.freeze({
    id: 'north-link-road-738',
    name: '白沙北联络道（road#738，w=6m，净空 ±5.3m）',
    halfWidth: 5.3,
    points: Object.freeze([
      Object.freeze([782.1, -3807.3]),
      Object.freeze([796.3, -3805.3]),
      Object.freeze([821.9, -3814.6]),
      Object.freeze([850.8, -3813.0]),
    ]),
  }),
  Object.freeze({
    id: 'baisha-bridge-south-561',
    name: '白沙大桥南幅及东引道（road#561，严格零干涉）',
    halfWidth: 11.5,
    points: Object.freeze([
      Object.freeze([281.98, -3845.5]),
      Object.freeze([727.57, -3849.2]),
      Object.freeze([1004.3, -3851.1]),
    ]),
  }),
  Object.freeze({
    id: 'baisha-bridge-north-719',
    name: '白沙大桥北幅及东引道（road#719，严格零干涉）',
    halfWidth: 11.5,
    points: Object.freeze([
      Object.freeze([281.98, -3857.8]),
      Object.freeze([727.57, -3861.2]),
      Object.freeze([1004.9, -3863.7]),
    ]),
  }),
]);

/** 白沙大桥南侧安全退界线（桥面南缘约 z=-3843.1，全区建构筑物严禁越过此线以北） */
export const BAISHA_BRIDGE_SOUTH_CLEAR_Z = -3835.0;

/**
 * 动态读取地形上下文，生成白沙白帆广场全区 100% 同步的标高字典。
 */
export function resolveBaishaPlazaDatums(mapCtx) {
  const sampleGround = (x, z) =>
    sampleCbdGroundY(x, z, mapCtx, BAISHA_PLAZA_DEFAULT_DATUMS.groundY);
  const groundY = sampleGround(780.0, -3720.0);
  const waterY =
    mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : BAISHA_PLAZA_DEFAULT_DATUMS.waterY;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : BAISHA_PLAZA_DEFAULT_DATUMS.riverBedY;

  return {
    groundY,
    parkY: groundY + 0.045,
    // 主广场石材铺装顶面：高于 Stage-1 parkTerrace (+0.045m) 19.5cm，杜绝任何远近视角 Z-fighting
    plazaY: groundY + 0.24,
    // 七叶白帆建筑群抬升台基顶面：高出地面 +0.62m，与周边缓坡石阶优雅衔接
    terraceY: groundY + 0.62,
    // 滨江悬挑观江挑台顶面：高出 Stage-1 驳岸压顶 (-1.94m) +0.82m，视野开阔直眺白沙大桥反U主塔
    deckY: groundY + 1.08,
    // 南侧亲水码头低平台：高出水面 +1.58m，兼顾枯丰水期亲水停泊
    lowerQuayY: waterY + 1.58,
    // 浮动游船栈桥顶面：高出水面 +0.44m
    pontoonY: waterY + 0.44,
    waterY,
    foundationY: waterY - 1.5,
    riverBedY,
    bridgeDeckY: BAISHA_PLAZA_DEFAULT_DATUMS.bridgeDeckY,
    sampleGround,
  };
}

/**
 * 按世界坐标 Z 精确线性插值一段按 Z 排序的二维折线，返回 X。
 */
function interpPolyXAtZ(poly, z) {
  const n = poly.length;
  for (let i = 0; i < n - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const zMin = Math.min(a[1], b[1]);
    const zMax = Math.max(a[1], b[1]);
    if (z >= zMin && z <= zMax && Math.abs(b[1] - a[1]) > 1e-6) {
      const t = (z - a[1]) / (b[1] - a[1]);
      return a[0] + (b[0] - a[0]) * t;
    }
  }
  // 外推首/尾段
  const seg = z < Math.min(poly[0][1], poly[1][1]) ? [poly[0], poly[1]] : [poly[n - 2], poly[n - 1]];
  const t = (z - seg[0][1]) / (seg[1][1] - seg[0][1] || 1);
  return seg[0][0] + (seg[1][0] - seg[0][0]) * t;
}

/**
 * 按世界坐标 Z 精确采样柳江东岸白沙段岸线点位、朝陆法向 (+东) 与朝南切向 (+Z)。
 */
export function sampleBaishaShore(z) {
  const poly = BAISHA_SHORE_POLY;
  let segIdx = z <= poly[1][1] ? 0 : 1;
  const a = poly[segIdx];
  const b = poly[segIdx + 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.abs(dz) > 1e-6 ? (z - a[1]) / dz : 0;
  const x = a[0] + dx * t;
  const len = Math.hypot(dx, dz) || 1;
  const tangentSouthX = dx / len;
  const tangentSouthZ = dz / len;
  // 岸线自北向南 (+Z) 行进，陆地在东 (+X)，朝陆单位法向 = (tangentSouthZ, -tangentSouthX)
  const normalLandX = tangentSouthZ;
  const normalLandZ = -tangentSouthX;
  const normalWaterX = -normalLandX;
  const normalWaterZ = -normalLandZ;
  const yaw = Math.atan2(tangentSouthX, tangentSouthZ);

  return {
    x,
    z,
    normalLandX,
    normalLandZ,
    normalWaterX,
    normalWaterZ,
    tangentSouthX,
    tangentSouthZ,
    yaw,
  };
}

/**
 * 采样指定 Z 截面处：柳江岸线 X、观光路中心 X、沿江路西幅中心 X，
 * 以及滨江亲水带 (WestBand) 与白帆建筑群带 (EastBand) 的安全净空边界。
 */
export function sampleBaishaBandX(z) {
  const shoreX = sampleBaishaShore(z).x;
  const rd429X = interpPolyXAtZ(BAISHA_PROTECTED_ROADS[0].points, z);
  const rd1X = interpPolyXAtZ(BAISHA_PROTECTED_ROADS[1].points, z);
  return {
    shoreX,
    rd429X,
    rd1X,
    westBandMinX: shoreX + 2.0,
    westBandMaxX: rd429X - 5.8,
    eastBandMinX: rd429X + 5.8,
    eastBandMaxX: rd1X - 7.8,
  };
}

/**
 * 计算二维点 (x, z) 到全部 Stage-1 保护道路与白沙大桥走廊的最小净空余量（米）。
 * 返回值 > 0 表示完全在道路净空之外；<= 0 表示侵入道路/桥体净空。
 */
export function minRoadClearance(x, z, skipIds = null) {
  let minMargin = Infinity;
  for (let i = 0; i < BAISHA_PROTECTED_ROADS.length; i++) {
    const rd = BAISHA_PROTECTED_ROADS[i];
    if (skipIds && skipIds.has(rd.id)) continue;
    const d = distToPolyline2D(x, z, rd.points);
    const margin = d - rd.halfWidth;
    if (margin < minMargin) minMargin = margin;
  }
  const bridgeMargin = z - BAISHA_BRIDGE_SOUTH_CLEAR_Z;
  if (bridgeMargin < minMargin) minMargin = bridgeMargin;
  return minMargin;
}

/**
 * 判断二维点 (x, z) 是否与全部保护道路、白沙大桥走廊保持至少 `extraMargin` 米安全净空。
 */
export function isPointClearOfRoads(x, z, extraMargin = 0) {
  return minRoadClearance(x, z) >= extraMargin;
}

/**
 * 局部坐标到世界坐标（绕 Y 轴偏航 yaw，与 FengqingKit.pushBox 约定 100% 一致）。
 */
export function makeYawTransform(cx, cz, yaw = 0) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  return {
    pt(lx, ly, lz) {
      return [cx + lx * cosY + lz * sinY, ly, cz - lx * sinY + lz * cosY];
    },
    dir(lx, ly, lz) {
      return [lx * cosY + lz * sinY, ly, -lx * sinY + lz * cosY];
    },
  };
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * 通用 100% 实心封闭双曲薄壳/张拉膜生成器（绝非单面纸片！）。
 * - 给定参数化中面 `evalPt(u, v)`（u ∈ [0,1], v ∈ [0,1]）和厚度函数 `thicknessFn(u, v)`，
 *   自动计算逐点平滑曲面法向，沿法向正负半厚生成上表面、下表面以及四周 4 条封闭封边，
 *   支持首尾两端尖角收敛（帆叶尖端/船艏尖端自动无退化缝合）。
 *
 * @param {object} collector createCollector() 返回值
 * @param {(u:number, v:number) => [number, number, number]} evalPt 参数化中面坐标
 * @param {number} uSegs 沿 u 方向细分段数
 * @param {number} vSegs 沿 v 方向细分段数
 * @param {number | ((u:number, v:number) => number)} [thickness=0.28] 壳体真实厚度（米）
 * @param {object} [opts={}] { flipNormal?: boolean }
 */
export function pushThickDoubleCurvedShell(
  collector,
  evalPt,
  uSegs = 16,
  vSegs = 10,
  thickness = 0.28,
  opts = {}
) {
  if (!collector || typeof evalPt !== 'function') return;
  const nu = Math.max(2, Math.floor(uSegs));
  const nv = Math.max(2, Math.floor(vSegs));
  const tFn = typeof thickness === 'function' ? thickness : () => thickness;
  const flip = opts.flipNormal ? -1 : 1;

  // 1. 采样中面网格
  const mid = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      row.push(evalPt(u, v));
    }
    mid.push(row);
  }

  // 2. 逐点计算平滑面法向（兼容首尾收敛尖点）
  const norms = [];
  for (let i = 0; i <= nu; i++) {
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(nu, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(nv, j + 1);

      const du = sub3(mid[i1][j], mid[i0][j]);
      let dv = sub3(mid[i][j1], mid[i][j0]);

      // 若尖端 (u=0 或 u=1) 宽度收敛为 0，借用相邻内环的横向切向量计算可靠法向
      if (Math.hypot(dv[0], dv[1], dv[2]) < 1e-4) {
        const iRef = i === 0 ? 1 : i === nu ? nu - 1 : i;
        dv = sub3(mid[iRef][j1], mid[iRef][j0]);
      }

      let n = cross3(dv, du);
      const nLen = Math.hypot(n[0], n[1], n[2]);
      if (nLen < 1e-6) {
        n = [0, 1, 0];
      } else {
        n = [n[0] / nLen, n[1] / nLen, n[2] / nLen];
      }
      // 约定：默认壳体外法线倾向朝 +Y（除非 opts.flipNormal 或竖向帆体显式指定）
      if (opts.forceUpward !== false && n[1] < 0) {
        n = [-n[0], -n[1], -n[2]];
      }
      n = [n[0] * flip, n[1] * flip, n[2] * flip];
      row.push(n);
    }
    norms.push(row);
  }

  // 3. 沿法向偏移生成上表面与下表面
  const top = [];
  const bot = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const tRow = [];
    const bRow = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const p = mid[i][j];
      const n = norms[i][j];
      const halfT = Math.max(0.06, tFn(u, v)) * 0.5;
      tRow.push([p[0] + n[0] * halfT, p[1] + n[1] * halfT, p[2] + n[2] * halfT]);
      bRow.push([p[0] - n[0] * halfT, p[1] - n[1] * halfT, p[2] - n[2] * halfT]);
    }
    top.push(tRow);
    bot.push(bRow);
  }

  // 4. 压入顶面与底面网格
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const nAvg = norm3([
        norms[i][j][0] + norms[i + 1][j][0] + norms[i + 1][j + 1][0] + norms[i][j + 1][0],
        norms[i][j][1] + norms[i + 1][j][1] + norms[i + 1][j + 1][1] + norms[i][j + 1][1],
        norms[i][j][2] + norms[i + 1][j][2] + norms[i + 1][j + 1][2] + norms[i][j + 1][2],
      ]);
      const nNeg = [-nAvg[0], -nAvg[1], -nAvg[2]];

      // 顶面
      collector.pushQuad(top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1], nAvg);
      // 底面（反向朝下，保证第一人称仰视 100% 实心）
      collector.pushQuad(bot[i][j], bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j], nNeg);
    }
  }

  // 5. 四周实心封边（v=0 左缘、v=nv 右缘、u=0 尾缘、u=nu 首缘）
  for (let i = 0; i < nu; i++) {
    // v = 0 边
    const tA0 = top[i][0];
    const tB0 = top[i + 1][0];
    const bA0 = bot[i][0];
    const bB0 = bot[i + 1][0];
    const out0 = sub3(mid[i][0], mid[i][1]);
    collector.pushQuad(bA0, bB0, tB0, tA0, out0);

    // v = nv 边
    const tA1 = top[i][nv];
    const tB1 = top[i + 1][nv];
    const bA1 = bot[i][nv];
    const bB1 = bot[i + 1][nv];
    const out1 = sub3(mid[i][nv], mid[i][nv - 1]);
    collector.pushQuad(bB1, bA1, tA1, tB1, out1);
  }

  for (let j = 0; j < nv; j++) {
    // u = 0 边
    const outS = sub3(mid[0][j], mid[1][j]);
    collector.pushQuad(bot[0][j + 1], bot[0][j], top[0][j], top[0][j + 1], outS);

    // u = nu 边
    const outE = sub3(mid[nu][j], mid[nu - 1][j]);
    collector.pushQuad(bot[nu][j], bot[nu][j + 1], top[nu][j + 1], top[nu][j], outE);
  }
}

/**
 * 构建一座对照 ArcGIS 实景航拍（arcgis-14-baisha-sail-plaza.jpg）的标志性「白帆叶形肋拱张拉膜亭」：
 * - 平面呈尖椭圆形船帆/叶片轮廓（首尾尖锐收束，中腹饱满），
 * - 立体呈向江面迎风扬起的流线双曲拱帆（首端高挑扬起、尾端舒缓落地，中部微鼓拱并带 5~7 条立体弧形结构脊肋），
 * - 内部配倾斜钢管立柱/V形斜撑与可选玻璃幕墙展亭/江景咖啡厅核心，100% 实心封闭零穿模。
 */
export function pushRibbedSailPavilion(cols, cfg) {
  const {
    cx,
    cz,
    baseY,
    length = 30.0,
    width = 15.5,
    yaw = 0, // 局部 +X 指向船帆高挑扬起的“帆艏”方向（朝向柳江）
    sternHeight = 4.4,
    bowHeight = 11.8,
    archCrown = 2.6,
    ribCount = 5,
    shellThickness = 0.34,
    hasGlassCore = false,
    foundationY = -4.0,
  } = cfg;

  const { pt } = makeYawTransform(cx, cz, yaw);

  // 平面叶形半宽包络函数：u ∈ [0, 1]（0 = 东侧帆尾，1 = 西侧迎风高挑帆艏）
  // 留 0.04 最小端头半宽避免极点退化，同时视觉呈现锐利帆尖
  const halfWidthAt = (u) => {
    const s = Math.sin(u * Math.PI);
    const skew = 0.88 + 0.24 * Math.sin(u * Math.PI * 0.85);
    return width * 0.5 * Math.max(0.035, Math.pow(s, 0.78) * skew);
  };

  // 中面曲面求值：局部 X ∈ [-length/2, +length/2]，局部 Z ∈ [-hw, +hw]
  const evalLocal = (u, v) => {
    const lx = (u - 0.5) * length;
    const hw = halfWidthAt(u);
    const s = v * 2 - 1; // [-1, 1]
    const lz = s * hw;

    // 沿帆长方向：从帆尾舒缓升起并在帆艏优雅翘起迎风
    const spineLift =
      sternHeight +
      (bowHeight - sternHeight) * Math.pow(u, 1.32) +
      Math.sin(u * Math.PI) * 1.45;
    // 横向双曲拱度：中部隆起、两翼微翘（风帆张拉膜特征曲面）
    const crossArch = archCrown * Math.sin(u * Math.PI) * (1 - s * s * 0.92);
    // 两侧檐口柔和下弯但两端帆尖上翘
    const edgeWave = 0.35 * (s * s) * Math.pow(u, 1.5);
    const ly = baseY + spineLift + crossArch + edgeWave;

    return [lx, ly, lz];
  };

  const evalWorld = (u, v) => {
    const [lx, ly, lz] = evalLocal(u, v);
    return pt(lx, ly, lz);
  };

  // 1. 100% 实心双曲白色张拉膜主壳体（厚 0.30~0.38m，绝非纸片！）
  pushThickDoubleCurvedShell(
    cols.membrane,
    evalWorld,
    18,
    10,
    (u, v) => {
      const edgeFade = 0.72 + 0.28 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      return shellThickness * edgeFade;
    }
  );

  // 2. 沿帆长方向的立体弧形结构脊肋（航拍图清晰可见的 5~7 条弧形白肋纹！）
  const ribSteps = 18;
  for (let r = 0; r < ribCount; r++) {
    const v = ribCount === 1 ? 0.5 : r / (ribCount - 1);
    const isEdge = r === 0 || r === ribCount - 1;
    const isCenter = Math.abs(v - 0.5) < 0.01;
    const ribRadius = isEdge ? 0.24 : isCenter ? 0.21 : 0.14;
    const ribPts = [];
    for (let k = 0; k <= ribSteps; k++) {
      const u = k / ribSteps;
      const [lx, ly, lz] = evalLocal(u, v);
      // 凸出在膜面上方，白膜光影下呈现极为精致的帆肋折痕线条
      ribPts.push(pt(lx, ly + shellThickness * 0.45, lz));
    }
    cols.ribs.pushPolylineTube(ribPts, ribRadius, 6);
  }

  // 3. 横向拉结钢弧梁（膜面下侧 3 道横向拱肋，强化工业美学与底部仰视结构真实感）
  for (const uCross of [0.24, 0.50, 0.76]) {
    const crossPts = [];
    for (let j = 0; j <= 10; j++) {
      const v = j / 10;
      const [lx, ly, lz] = evalLocal(uCross, v);
      crossPts.push(pt(lx, ly - shellThickness * 0.48, lz));
    }
    cols.steel.pushPolylineTube(crossPts, 0.13, 6);
  }

  // 4. 雕塑感倾斜钢桅柱、V形斜撑与实心混凝土基座墩（牢牢锚入台基，绝不悬空！）
  const mastAnchors = [
    { u: 0.14, v: 0.22, footU: 0.16, footV: 0.32 },
    { u: 0.14, v: 0.78, footU: 0.16, footV: 0.68 },
    { u: 0.46, v: 0.12, footU: 0.44, footV: 0.28 },
    { u: 0.46, v: 0.88, footU: 0.44, footV: 0.72 },
    { u: 0.74, v: 0.22, footU: 0.64, footV: 0.36 },
    { u: 0.74, v: 0.78, footU: 0.64, footV: 0.64 },
  ];

  for (const m of mastAnchors) {
    const topL = evalLocal(m.u, m.v);
    const footRef = evalLocal(m.footU, m.footV);
    const pTop = pt(topL[0], topL[1] - 0.12, topL[2]);
    const pFoot = pt(footRef[0], baseY + 0.42, footRef[2]);
    const pGround = pt(footRef[0], foundationY, footRef[2]);
    // 主斜撑钢管
    cols.steel.pushTube(pFoot, pTop, 0.20, 8, { r1: 0.15 });
    // 钢柱底脚实心石材墩座（深埋至 foundationY）
    cols.stone.pushCylinder(pFoot[0], pGround[1], pFoot[2], 0.56, 0.44, pFoot[1] - pGround[1] + 0.08, 8);
  }

  // 帆尾张拉锚固斜拉索 + 锚墩
  const sternTip = evalWorld(0.02, 0.5);
  const sternAnchorL = evalLocal(-0.04, 0.5);
  const sternAnchor = pt(sternAnchorL[0], baseY + 0.55, sternAnchorL[2]);
  cols.steel.pushTube(sternAnchor, sternTip, 0.12, 6);
  cols.stone.pushCylinder(
    sternAnchor[0],
    foundationY,
    sternAnchor[2],
    0.72,
    0.55,
    sternAnchor[1] - foundationY + 0.12,
    8
  );

  // 5. 可选：膜亭下方内退通透玻璃观江展亭/咖啡厅实心建筑核（带屋檐板、落地玻墙与暗框立梃）
  if (hasGlassCore) {
    const coreLen = length * 0.46;
    const coreWid = width * 0.44;
    const coreH = Math.max(3.3, sternHeight - 0.45);
    const coreCxL = -length * 0.06;
    const coreCenter = pt(coreCxL, baseY, 0);

    // 实心台基垫层（深埋防悬空）
    cols.stone.pushBox(
      coreCenter[0],
      (baseY + foundationY) * 0.5 + 0.08,
      coreCenter[2],
      coreLen + 1.2,
      baseY - foundationY + 0.18,
      coreWid + 1.2,
      yaw
    );
    // 玻璃幕墙主箱体（内退 0.25m）
    cols.glass.pushBox(
      coreCenter[0],
      baseY + 0.16 + coreH * 0.5,
      coreCenter[2],
      coreLen - 0.35,
      coreH,
      coreWid - 0.35,
      yaw
    );
    // 实心屋顶压檐挑板 + 底框踢脚线
    cols.membrane.pushBox(
      coreCenter[0],
      baseY + 0.16 + coreH + 0.16,
      coreCenter[2],
      coreLen + 0.75,
      0.32,
      coreWid + 0.75,
      yaw
    );
    cols.steel.pushBox(
      coreCenter[0],
      baseY + 0.24,
      coreCenter[2],
      coreLen - 0.18,
      0.18,
      coreWid - 0.18,
      yaw
    );

    // 幕墙竖向金属窗梃
    const mullionCountX = 5;
    for (let i = 0; i <= mullionCountX; i++) {
      const fx = -0.5 + i / mullionCountX;
      for (const side of [-1, 1]) {
        const mp = pt(coreCxL + fx * (coreLen - 0.32), baseY + 0.16 + coreH * 0.5, side * (coreWid * 0.5 - 0.16));
        cols.steel.pushBox(mp[0], mp[1], mp[2], 0.12, coreH, 0.12, yaw);
      }
    }
    for (const sideX of [-1, 1]) {
      for (const fz of [-0.33, 0, 0.33]) {
        const mp = pt(coreCxL + sideX * (coreLen * 0.5 - 0.16), baseY + 0.16 + coreH * 0.5, fz * (coreWid - 0.32));
        cols.steel.pushBox(mp[0], mp[1], mp[2], 0.12, coreH, 0.12, yaw);
      }
    }
  }
}

/**
 * 构建一座连接南北白帆群的「弧形白色拱顶张拉膜连廊」（对照 ArcGIS 航拍中央白色拱廊）。
 */
export function pushCurvedVaultedGallery(cols, spinePts, opts = {}) {
  if (!Array.isArray(spinePts) || spinePts.length < 3) return;
  const width = opts.width ?? 6.0;
  const eaveY = opts.eaveY ?? 2.6;
  const archRise = opts.archRise ?? 1.85;
  const baseY = opts.baseY ?? -1.58;
  const foundationY = opts.foundationY ?? -4.0;
  const thickness = opts.thickness ?? 0.28;

  // 沿脊线采样光滑 Catmull-Rom 曲线
  const curve = new THREE.CatmullRomCurve3(
    spinePts.map(([x, z]) => new THREE.Vector3(x, 0, z))
  );

  const evalVault = (u, v) => {
    const p = curve.getPoint(u);
    const tan = curve.getTangent(u).normalize();
    // 右法向
    const rx = -tan.z;
    const rz = tan.x;
    const s = v * 2 - 1; // [-1, 1]
    const lateral = s * width * 0.5;
    const y = eaveY + archRise * Math.cos(s * Math.PI * 0.5);
    return [p.x + rx * lateral, y, p.z + rz * lateral];
  };

  // 1. 实心弧形拱顶膜壳
  pushThickDoubleCurvedShell(cols.membrane, evalVault, 16, 8, thickness);

  // 2. 两侧纵梁 + 周期性弧形肋拱与双排立柱
  const ribUCount = 7;
  for (let i = 0; i <= ribUCount; i++) {
    const u = i / ribUCount;
    const arcPts = [];
    for (let j = 0; j <= 8; j++) {
      const p = evalVault(u, j / 8);
      arcPts.push([p[0], p[1] + thickness * 0.45, p[2]]);
    }
    cols.ribs.pushPolylineTube(arcPts, 0.14, 6);

    // 两侧立柱 + 实心柱础
    for (const vSide of [0.06, 0.94]) {
      const pTop = evalVault(u, vSide);
      const pBot = [pTop[0], baseY + 0.18, pTop[2]];
      cols.steel.pushTube(pBot, [pTop[0], pTop[1] - 0.08, pTop[2]], 0.15, 8);
      cols.stone.pushCylinder(pTop[0], foundationY, pTop[2], 0.36, 0.30, baseY + 0.22 - foundationY, 8);
    }
  }

  // 3. 廊下实心浅色石材步道（略抬升，与两侧台基齐平）
  const leftEdge = [];
  const rightEdge = [];
  const walkSegs = 12;
  for (let i = 0; i <= walkSegs; i++) {
    const u = i / walkSegs;
    const p = curve.getPoint(u);
    const tan = curve.getTangent(u).normalize();
    const rx = -tan.z;
    const rz = tan.x;
    leftEdge.push([p.x - rx * (width * 0.58), p.z - rz * (width * 0.58)]);
    rightEdge.push([p.x + rx * (width * 0.58), p.z + rz * (width * 0.58)]);
  }
  const walkRing = [...leftEdge, ...rightEdge.reverse()];
  cols.stone.pushExtrudedPolygon(walkRing, foundationY, baseY + 0.04);
}
