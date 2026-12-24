import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
} from '../diwang-wuxing/CbdKit.js';

/**
 * 阶段 4.3「窑埠古镇精雕（龙城阁 × 蟠龙门楼 × 盘古文化广场 × 青瓦骑楼古街 × 501m 百里柳江亲水码头）」
 * Clean-Slate 共享基准、实测东岸线采样器与 100% 实心封闭古建几何工具库（YaobuKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 统一 re-export CbdKit / FengqingKit 核心工具；
 * - 所有屋顶、马头墙、雕石栏杆原语均为 100% 实心双面封闭体，第一人称仰视/穿行零单面透空。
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
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
};

/** 窑埠古镇默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 一致） */
export const YAOBU_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.2,
  plazaY: -2.02,
  quayY: -1.92,
  stage1CopY: -1.94,
  waterY: -5.0,
  quayBaseY: -5.8,
  riverBedY: -10.5,
});

/** 窑埠古镇精确 16 点贴边排斥区多边形（与 LandmarkExclusions.js 100% 一致） */
export const YAOBU_EXCLUSION_POLY = Object.freeze([
  Object.freeze([1010, -715]),
  Object.freeze([1112, -715]),
  Object.freeze([1140, -650]),
  Object.freeze([1198, -530]),
  Object.freeze([1227, -464]),
  Object.freeze([1296, -320]),
  Object.freeze([1312, -255]),
  Object.freeze([1176, -214]),
  Object.freeze([1128, -206]),
  Object.freeze([1092, -182]),
  Object.freeze([948, -182]),
  Object.freeze([900, -230]),
  Object.freeze([962, -386]),
  Object.freeze([996, -480]),
  Object.freeze([1008, -540]),
  Object.freeze([1014, -584]),
]);

/**
 * 柳江东岸窑埠古镇段精确岸线折线（waters[0].rings[0][143..148]，总长 500.97m）。
 * 顶点按 Z 从北 (-677.00) 到南 (-199.00) 严格单调递增。
 */
export const YAOBU_SHORE_POLY = Object.freeze([
  Object.freeze([1016.1, -677.0]),
  Object.freeze([1015.1, -583.9]),
  Object.freeze([1009.6, -539.6]),
  Object.freeze([998.7, -479.9]),
  Object.freeze([963.9, -385.5]),
  Object.freeze([886.5, -199.0]),
]);

/**
 * 窑埠古镇周边与内部需保护的 Stage-1 道路与主巷中心折线（严禁建筑体块、花池或灯柱侵入）。
 * 包含东界次干道「蟠龙路」、镇西上步道 road#705、南界步道 road#1033 及镇内主巷 road#1466..1477。
 */
export const YAOBU_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'panlong-road-north-west',
    name: '蟠龙路（西幅北段 road#1984）',
    halfWidth: 6.2,
    points: Object.freeze([
      Object.freeze([1075.0, -797.1]),
      Object.freeze([1142.6, -652.9]),
      Object.freeze([1203.8, -529.8]),
      Object.freeze([1232.7, -464.4]),
    ]),
  }),
  Object.freeze({
    id: 'panlong-road-north-east',
    name: '蟠龙路（东幅北段 road#1671）',
    halfWidth: 6.2,
    points: Object.freeze([
      Object.freeze([1224.1, -509.4]),
      Object.freeze([1108.9, -743.7]),
      Object.freeze([1084.1, -797.3]),
    ]),
  }),
  Object.freeze({
    id: 'panlong-road-south',
    name: '蟠龙路（南段 road#688）',
    halfWidth: 6.2,
    points: Object.freeze([
      Object.freeze([1232.7, -464.4]),
      Object.freeze([1329.9, -258.8]),
      Object.freeze([1454.6, 17.7]),
    ]),
  }),
  Object.freeze({
    id: 'panlong-road-link',
    name: '蟠龙路（衔接段 road#1971）',
    halfWidth: 5.8,
    points: Object.freeze([
      Object.freeze([1246.9, -461.9]),
      Object.freeze([1224.1, -509.4]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-west-upper-walk',
    name: '镇西上步道（road#705）',
    halfWidth: 2.2,
    points: Object.freeze([
      Object.freeze([935.9, -203.5]),
      Object.freeze([954.2, -248.9]),
      Object.freeze([999.3, -374.0]),
      Object.freeze([1026.2, -441.5]),
      Object.freeze([1043.0, -489.5]),
      Object.freeze([1050.2, -527.8]),
      Object.freeze([1058.3, -610.8]),
      Object.freeze([1058.3, -681.1]),
      Object.freeze([1061.1, -697.9]),
      Object.freeze([1064.7, -707.1]),
      Object.freeze([1069.3, -711.6]),
      Object.freeze([1104.9, -734.3]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-south-boundary-walk',
    name: '古镇南界步道（road#1033）',
    halfWidth: 2.2,
    points: Object.freeze([
      Object.freeze([1336.2, -243.3]),
      Object.freeze([1176.7, -208.4]),
      Object.freeze([1131.1, -201.6]),
      Object.freeze([1113.3, -195.6]),
      Object.freeze([1096.7, -184.7]),
      Object.freeze([1076.4, -165.3]),
      Object.freeze([1070.6, -148.6]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1466',
    name: '入镇中轴主巷（road#1466，穿蟠龙门楼）',
    halfWidth: 2.2,
    points: Object.freeze([
      Object.freeze([1018.7, -424.0]),
      Object.freeze([1103.7, -390.0]),
      Object.freeze([1238.0, -379.8]),
      Object.freeze([1267.7, -391.5]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1467',
    name: '镇内东纵巷（road#1467）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1199.9, -382.7]),
      Object.freeze([1121.1, -230.3]),
      Object.freeze([1131.1, -201.6]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1468',
    name: '龙城阁西环巷（road#1468）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1096.9, -392.7]),
      Object.freeze([1075.9, -343.8]),
      Object.freeze([1083.5, -332.9]),
      Object.freeze([1154.1, -294.1]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1469',
    name: '镇西南步行巷（road#1469）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1083.5, -332.9]),
      Object.freeze([1041.6, -283.6]),
      Object.freeze([994.3, -188.3]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1470',
    name: '镇南中轴巷（road#1470）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1112.3, -317.1]),
      Object.freeze([1043.1, -186.8]),
      Object.freeze([1020.1, -175.7]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1471',
    name: '西南联络巷（road#1471）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([940.3, -214.5]),
      Object.freeze([1020.1, -175.7]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1473',
    name: '南端支巷（road#1473）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1043.1, -186.8]),
      Object.freeze([1076.4, -165.3]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1474',
    name: '东南通巷（road#1474）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1168.5, -321.9]),
      Object.freeze([1336.2, -243.3]),
    ]),
  }),
  Object.freeze({
    id: 'yaobu-lane-1477',
    name: '镇东北巷（road#1477）',
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([1211.6, -512.6]),
      Object.freeze([1148.0, -481.8]),
      Object.freeze([1117.7, -388.9]),
    ]),
  }),
]);

/**
 * 逐点采样窑埠古镇地形标高（自动兜底 -2.20m）。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {object} mapCtx createMapContext 返回值
 * @param {number} [fallback=-2.2]
 * @returns {number}
 */
export function sampleYaobuGroundY(x, z, mapCtx, fallback = YAOBU_DEFAULT_DATUMS.groundY) {
  return sampleCbdGroundY(x, z, mapCtx, fallback);
}

/**
 * 动态读取地形上下文，生成窑埠古镇 4 大子区 100% 同步的统一标高字典。
 * @param {object} mapCtx createMapContext 返回值
 * @returns {{
 *   groundY: number,
 *   plazaY: number,
 *   quayY: number,
 *   stage1CopY: number,
 *   waterY: number,
 *   quayBaseY: number,
 *   riverBedY: number,
 *   sampleGround: (x: number, z: number) => number,
 *   sampleRingElevationRange: (ring: Array<[number, number]>) => { minY: number, maxY: number, avgY: number, count: number }
 * }}
 */
export function resolveYaobuDatums(mapCtx) {
  const sampleGround = (x, z) => sampleYaobuGroundY(x, z, mapCtx, YAOBU_DEFAULT_DATUMS.groundY);
  const groundY = sampleGround(1110.0, -420.0);
  // 龙城阁广场 / 盘古文化广场基准面：高于周边自然地坪 +0.18m = -2.02m
  const plazaY = groundY + 0.18;
  // 滨江石砌漫步道顶面：高于 road#1797 路缘 (-1.974m) +5.4cm 完整包覆零闪面，且与 Stage-1 压顶 (-1.94m) 仅差 2cm
  const quayY = groundY + 0.28;
  const stage1CopY = groundY + 0.26;
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : YAOBU_DEFAULT_DATUMS.waterY;
  const quayBaseY = waterY - 0.8;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : YAOBU_DEFAULT_DATUMS.riverBedY;

  return {
    groundY,
    plazaY,
    quayY,
    stage1CopY,
    waterY,
    quayBaseY,
    riverBedY,
    sampleGround,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 按世界坐标 Z 精确采样柳江东岸窑埠古镇岸线坐标、朝陆地 (+东) 单位法向与朝南 (+Z) 单位切向。
 * - 在 Z ∈ [-677.0, -199.0] 内与 Stage-1 实测岸线 ring#0[143..148] 0.00m 完全重合；
 * - 超出端点时沿首/尾岸线段线性外推。
 * @param {number} z 世界 Z 坐标
 * @returns {{
 *   x: number,
 *   z: number,
 *   normalLandX: number,
 *   normalLandZ: number,
 *   normalWaterX: number,
 *   normalWaterZ: number,
 *   tangentSouthX: number,
 *   tangentSouthZ: number,
 *   yaw: number
 * }}
 */
export function sampleYaobuShore(z) {
  const poly = YAOBU_SHORE_POLY;
  const n = poly.length;
  let segIdx = n - 2;
  if (z <= poly[0][1]) {
    segIdx = 0;
  } else {
    for (let i = 0; i < n - 1; i++) {
      if (z >= poly[i][1] && z <= poly[i + 1][1]) {
        segIdx = i;
        break;
      }
    }
  }

  const a = poly[segIdx];
  const b = poly[segIdx + 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.abs(dz) > 1e-6 ? (z - a[1]) / dz : 0;
  const x = a[0] + dx * t;

  const len = Math.hypot(dx, dz) || 1;
  const tangentSouthX = dx / len;
  const tangentSouthZ = dz / len;
  // 东岸岸线自北向南行进 (+Z)，陆地在东侧 (+X)，故朝陆单位法向 = (tangentSouthZ, -tangentSouthX)
  const normalLandX = tangentSouthZ;
  const normalLandZ = -tangentSouthX;
  const normalWaterX = -normalLandX;
  const normalWaterZ = -normalLandZ;
  // 与 pushBox yaw 约定一致：局部 +Z 沿南切向，局部 +X 沿陆侧法向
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

function makeYawTransform(cx, cz, yaw = 0) {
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

/**
 * 构建 100% 实心双面封闭传统双坡 / 歇山（庑殿）屋顶（杜绝任何单面屋檐透空！）。
 * - 默认屋脊沿局部 X 轴（宽 w），双坡沿局部 Z 轴（深 d）展开；可传 opts.ridgeAxis='z' 旋转 90°。
 * - 屋檐底面落于 eaveY，屋顶板拥有真实垂直厚度 thickness（默认 0.22m），顶面、底面吊顶与四周檐口封边全封闭。
 * - 可选传入 opts.ridgeCollector（自动生成白灰实心屋脊与戗脊）与 opts.gableCollector（自动生成闭合山花三角墙）。
 *
 * @param {object} collector createCollector() 返回值（瓦面主收集器）
 * @param {number} cx 中心 X
 * @param {number} cz 中心 Z
 * @param {number} w 墙身宽度（沿屋脊方向，米）
 * @param {number} d 墙身进深（垂直屋脊方向，米）
 * @param {number} eaveY 屋檐底面标高
 * @param {number} ridgeH 屋脊相对檐口净升起高度（米）
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 * @param {object} [opts={}] {
 *   overhang?: number (0.55),
 *   overhangX?: number,
 *   overhangZ?: number,
 *   thickness?: number (0.22),
 *   hipped?: boolean (false),
 *   hipInset?: number,
 *   ridgeAxis?: 'x' | 'z' ('x'),
 *   fillGable?: boolean (false),
 *   gableCollector?: object | null,
 *   ridgeCollector?: object | null,
 *   ridgeHeight?: number (0.22),
 *   ridgeWidth?: number (0.24)
 * }
 */
export function pushSolidGableRoof(
  collector,
  cx,
  cz,
  w,
  d,
  eaveY,
  ridgeH,
  yaw = 0,
  opts = {}
) {
  if (
    !collector ||
    !Number.isFinite(cx) || !Number.isFinite(cz) ||
    !Number.isFinite(w) || !Number.isFinite(d) ||
    !Number.isFinite(eaveY) || !Number.isFinite(ridgeH) ||
    w <= 0.1 || d <= 0.1 || ridgeH <= 0.05
  ) {
    return;
  }

  let effW = w;
  let effD = d;
  let effYaw = yaw;
  if (opts.ridgeAxis === 'z') {
    effW = d;
    effD = w;
    effYaw = yaw + Math.PI * 0.5;
  }

  const overhang = Number.isFinite(opts.overhang) ? opts.overhang : 0.55;
  const ovX = Number.isFinite(opts.overhangX) ? opts.overhangX : overhang;
  const ovZ = Number.isFinite(opts.overhangZ) ? opts.overhangZ : overhang;
  const t = Math.max(0.08, Number.isFinite(opts.thickness) ? opts.thickness : 0.22);
  const hipped = Boolean(opts.hipped);

  const hw = effW * 0.5 + ovX;
  const hd = effD * 0.5 + ovZ;
  const yBotEave = eaveY;
  const yTopEave = eaveY + t;
  const yBotRidge = eaveY + ridgeH;
  const yTopRidge = eaveY + ridgeH + t;

  const { pt, dir } = makeYawTransform(cx, cz, effYaw);

  // 坡面单位法向分量
  const slopeLen = Math.hypot(hd, ridgeH) || 1;
  const slopeNz = ridgeH / slopeLen;
  const slopeNy = hd / slopeLen;

  if (!hipped) {
    // 顶部 6 点、底部 6 点（左 -hw / 右 +hw，前 +hd / 脊 0 / 后 -hd）
    const tLF = pt(-hw, yTopEave, hd);
    const tRF = pt(hw, yTopEave, hd);
    const tLR = pt(-hw, yTopRidge, 0);
    const tRR = pt(hw, yTopRidge, 0);
    const tLB = pt(-hw, yTopEave, -hd);
    const tRB = pt(hw, yTopEave, -hd);

    const bLF = pt(-hw, yBotEave, hd);
    const bRF = pt(hw, yBotEave, hd);
    const bLR = pt(-hw, yBotRidge, 0);
    const bRR = pt(hw, yBotRidge, 0);
    const bLB = pt(-hw, yBotEave, -hd);
    const bRB = pt(hw, yBotEave, -hd);

    // 1) 顶面双坡
    collector.pushQuad(tLF, tRF, tRR, tLR, dir(0, slopeNy, slopeNz));
    collector.pushQuad(tRB, tLB, tLR, tRR, dir(0, slopeNy, -slopeNz));

    // 2) 底面双坡实心吊顶（第一人称抬头看屋檐 100% 实心封闭）
    collector.pushQuad(bRF, bLF, bLR, bRR, dir(0, -slopeNy, -slopeNz));
    collector.pushQuad(bLB, bRB, bRR, bLR, dir(0, -slopeNy, slopeNz));

    // 3) 前后檐口封板（+Z 与 -Z）
    collector.pushQuad(bLF, bRF, tRF, tLF, dir(0, 0, 1));
    collector.pushQuad(bRB, bLB, tLB, tRB, dir(0, 0, -1));

    // 4) 左右山檐封厚边（-X 与 +X）
    collector.pushQuad(bLF, tLF, tLR, bLR, dir(-1, 0, 0));
    collector.pushQuad(bLB, bLR, tLR, tLB, dir(-1, 0, 0));
    collector.pushQuad(bRF, bRR, tRR, tRF, dir(1, 0, 0));
    collector.pushQuad(bRB, tRB, tRR, bRR, dir(1, 0, 0));

    // 可选：闭合山墙实心三角核心（退进至墙身内侧 ±effW/2）
    const gableTarget = opts.gableCollector || (opts.fillGable ? collector : null);
    if (gableTarget) {
      const gw = effW * 0.5;
      const gd = effD * 0.5;
      const gLF = pt(-gw, yBotEave, gd);
      const gRF = pt(gw, yBotEave, gd);
      const gLB = pt(-gw, yBotEave, -gd);
      const gRB = pt(gw, yBotEave, -gd);
      const gPeakL = pt(-gw, yBotRidge, 0);
      const gPeakR = pt(gw, yBotRidge, 0);
      gableTarget.pushTri(gLF, gPeakL, gLB, dir(-1, 0, 0));
      gableTarget.pushTri(gRB, gPeakR, gRF, dir(1, 0, 0));
      gableTarget.pushQuad(gLF, gLB, gRB, gRF, [0, -1, 0]);
      gableTarget.pushQuad(gLF, gRF, gPeakR, gPeakL, dir(0, slopeNy, slopeNz));
      gableTarget.pushQuad(gRB, gLB, gPeakL, gPeakR, dir(0, slopeNy, -slopeNz));
    }

    // 可选：白灰实心屋脊梁
    if (opts.ridgeCollector) {
      const rH = opts.ridgeHeight ?? 0.22;
      const rW = opts.ridgeWidth ?? 0.24;
      opts.ridgeCollector.pushBox(cx, yTopRidge + rH * 0.42, cz, hw * 2 + 0.08, rH, rW, effYaw);
    }
    return;
  }

  // 歇山/庑殿四坡屋顶（hipped = true）
  const hipInset = Number.isFinite(opts.hipInset)
    ? Math.max(0.15, Math.min(hw - 0.05, opts.hipInset))
    : Math.min(hw * 0.42, hd * 0.85);
  const rHalf = Math.max(0.05, hw - hipInset);

  const tFL = pt(-hw, yTopEave, hd);
  const tFR = pt(hw, yTopEave, hd);
  const tBR = pt(hw, yTopEave, -hd);
  const tBL = pt(-hw, yTopEave, -hd);
  const tRL = pt(-rHalf, yTopRidge, 0);
  const tRR = pt(rHalf, yTopRidge, 0);

  const bFL = pt(-hw, yBotEave, hd);
  const bFR = pt(hw, yBotEave, hd);
  const bBR = pt(hw, yBotEave, -hd);
  const bBL = pt(-hw, yBotEave, -hd);
  const bRL = pt(-rHalf, yBotRidge, 0);
  const bRR = pt(rHalf, yBotRidge, 0);

  const hipLen = Math.hypot(hipInset, ridgeH) || 1;
  const hipNx = ridgeH / hipLen;
  const hipNy = hipInset / hipLen;

  // 1) 顶面四坡
  collector.pushQuad(tFL, tFR, tRR, tRL, dir(0, slopeNy, slopeNz));
  collector.pushQuad(tBR, tBL, tRL, tRR, dir(0, slopeNy, -slopeNz));
  collector.pushTri(tBL, tFL, tRL, dir(-hipNx, hipNy, 0));
  collector.pushTri(tFR, tBR, tRR, dir(hipNx, hipNy, 0));

  // 2) 底面四坡实心吊顶
  collector.pushQuad(bFR, bFL, bRL, bRR, dir(0, -slopeNy, -slopeNz));
  collector.pushQuad(bBL, bBR, bRR, bRL, dir(0, -slopeNy, slopeNz));
  collector.pushTri(bFL, bBL, bRL, dir(hipNx, -hipNy, 0));
  collector.pushTri(bBR, bFR, bRR, dir(-hipNx, -hipNy, 0));

  // 3) 四周实心檐口封板
  collector.pushQuad(bFL, bFR, tFR, tFL, dir(0, 0, 1));
  collector.pushQuad(bBR, bBL, tBL, tBR, dir(0, 0, -1));
  collector.pushQuad(bBL, bFL, tFL, tBL, dir(-1, 0, 0));
  collector.pushQuad(bFR, bBR, tBR, tFR, dir(1, 0, 0));

  // 可选：白灰正脊 + 四条垂脊
  if (opts.ridgeCollector) {
    const rH = opts.ridgeHeight ?? 0.22;
    const rW = opts.ridgeWidth ?? 0.24;
    opts.ridgeCollector.pushBox(cx, yTopRidge + rH * 0.42, cz, rHalf * 2 + 0.16, rH, rW, effYaw);
    const ridgeTopL = pt(-rHalf, yTopRidge + rH * 0.35, 0);
    const ridgeTopR = pt(rHalf, yTopRidge + rH * 0.35, 0);
    const hipW = Math.max(0.14, rW * 0.72);
    opts.ridgeCollector.pushStrut(ridgeTopL, pt(-hw, yTopEave + 0.08, hd), hipW, hipW);
    opts.ridgeCollector.pushStrut(ridgeTopL, pt(-hw, yTopEave + 0.08, -hd), hipW, hipW);
    opts.ridgeCollector.pushStrut(ridgeTopR, pt(hw, yTopEave + 0.08, hd), hipW, hipW);
    opts.ridgeCollector.pushStrut(ridgeTopR, pt(hw, yTopEave + 0.08, -hd), hipW, hipW);
  }
}

/**
 * 构建 100% 实心双面封闭翘角飞檐重檐屋顶（支持 4 / 6 / 8 边形，用于龙城阁四层重檐、
 * 蟠龙城楼、侗族五重檐鼓楼与六角观江亭，底面实心封口零透空！）。
 *
 * @param {object} collector createCollector() 返回值（青灰瓦主收集器）
 * @param {number} cx 中心 X
 * @param {number} cz 中心 Z
 * @param {number} w 檐口全宽（沿局部 X，米）
 * @param {number} d 檐口全深（沿局部 Z，米）
 * @param {number} eaveY 檐口底面标高
 * @param {number} topW 屋顶收口顶宽（<= 0.05 时自动收敛为攒尖亭顶）
 * @param {number} topD 屋顶收口顶深（<= 0.05 时自动收敛为攒尖亭顶）
 * @param {number} roofH 屋面净高（米）
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 * @param {object} [opts={}] {
 *   cornerLift?: number (0.55),
 *   cornerFlare?: number (0.32),
 *   thickness?: number (0.24),
 *   sides?: number (4),
 *   curveSteps?: number (3),
 *   edgeSubdiv?: number (4),
 *   curvePower?: number (1.38),
 *   capTop?: boolean (true),
 *   ridgeCollector?: object | null,
 *   ridgeSize?: number (0.18)
 * }
 */
export function pushSolidUpturnedRoof(
  collector,
  cx,
  cz,
  w,
  d,
  eaveY,
  topW,
  topD,
  roofH,
  yaw = 0,
  opts = {}
) {
  if (
    !collector ||
    !Number.isFinite(cx) || !Number.isFinite(cz) ||
    !Number.isFinite(w) || !Number.isFinite(d) ||
    !Number.isFinite(eaveY) || !Number.isFinite(roofH) ||
    w <= 0.1 || d <= 0.1 || roofH <= 0.05
  ) {
    return;
  }

  const sides = Math.max(3, Math.floor(opts.sides ?? 4));
  const cornerLift = Number.isFinite(opts.cornerLift) ? opts.cornerLift : 0.55;
  const cornerFlare = Number.isFinite(opts.cornerFlare) ? opts.cornerFlare : Math.min(0.42, cornerLift * 0.58);
  const thickness = Math.max(0.08, Number.isFinite(opts.thickness) ? opts.thickness : 0.24);
  const curveSteps = Math.max(2, Math.floor(opts.curveSteps ?? 3));
  const edgeSubdiv = Math.max(2, Math.floor(opts.edgeSubdiv ?? 4));
  const curvePower = Number.isFinite(opts.curvePower) ? opts.curvePower : 1.38;
  const capTop = opts.capTop !== false;

  const effTopW = Math.max(0, Number.isFinite(topW) ? topW : 0);
  const effTopD = Math.max(0, Number.isFinite(topD) ? topD : 0);
  const isPointed = effTopW <= 0.06 || effTopD <= 0.06;

  // 生成基础多边形顶点（+Y 俯视 CCW 顺序）
  const baseEaveVerts = [];
  const baseTopVerts = [];
  if (sides === 4) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const thw = isPointed ? 0 : effTopW * 0.5;
    const thd = isPointed ? 0 : effTopD * 0.5;
    baseEaveVerts.push([hw, hd], [hw, -hd], [-hw, -hd], [-hw, hd]);
    baseTopVerts.push([thw, thd], [thw, -thd], [-thw, -thd], [-thw, thd]);
  } else {
    const rx = w * 0.5;
    const rz = d * 0.5;
    const trx = isPointed ? 0 : effTopW * 0.5;
    const trz = isPointed ? 0 : effTopD * 0.5;
    const startAng = sides % 2 === 0 ? Math.PI / sides : -Math.PI * 0.5;
    for (let i = 0; i < sides; i++) {
      // -ang 顺序在 XZ 平面 (+X 东, +Z 南) 为 +Y 俯视 CCW
      const ang = startAng - (i / sides) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      baseEaveVerts.push([ca * rx, sa * rz]);
      baseTopVerts.push([ca * trx, sa * trz]);
    }
  }

  // 沿每条边细分，计算每个采样点的檐口坐标、收口坐标与翘角权重 cw ∈ [0, 1]
  const perimeter = [];
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    const eA = baseEaveVerts[s];
    const eB = baseEaveVerts[sn];
    const tA = baseTopVerts[s];
    const tB = baseTopVerts[sn];
    for (let k = 0; k < edgeSubdiv; k++) {
      const f = k / edgeSubdiv;
      const ex = eA[0] + (eB[0] - eA[0]) * f;
      const ez = eA[1] + (eB[1] - eA[1]) * f;
      const tx = tA[0] + (tB[0] - tA[0]) * f;
      const tz = tA[1] + (tB[1] - tA[1]) * f;
      // 边中点 f=0.5 处 cw=0，角点 f=0/1 处 cw=1，呈柔和飞檐反宇曲线
      const cw = Math.pow(Math.abs(2 * f - 1), 2.15);
      const rLen = Math.hypot(ex, ez) || 1;
      perimeter.push({
        ex,
        ez,
        tx,
        tz,
        cw,
        rx: ex / rLen,
        rz: ez / rLen,
        isCorner: k === 0,
      });
    }
  }

  const totalP = perimeter.length;
  const { pt, dir } = makeYawTransform(cx, cz, yaw);

  // 构造从檐口 (u=0) 到屋顶 (u=1) 的实心上下双层环网
  const topRings = [];
  const botRings = [];
  for (let step = 0; step <= curveSteps; step++) {
    const u = step / curveSteps;
    const sag = Math.pow(u, curvePower);
    const cornerDecay = Math.pow(1 - u, 1.85);
    const tRing = [];
    const bRing = [];

    for (let i = 0; i < totalP; i++) {
      const p = perimeter[i];
      const flare = cornerFlare * p.cw * cornerDecay;
      const lx = p.ex + (p.tx - p.ex) * u + p.rx * flare;
      const lz = p.ez + (p.tz - p.ez) * u + p.rz * flare;
      const lift = cornerLift * p.cw * cornerDecay;
      const yBot = eaveY + roofH * sag + lift;
      const yTop = yBot + thickness;
      tRing.push(pt(lx, yTop, lz));
      bRing.push(pt(lx, yBot, lz));
    }
    topRings.push(tRing);
    botRings.push(bRing);
  }

  // 1) 顶面瓦坡与底面实心吊顶（逐圈缝合，自动计算严格朝外法向提示）
  const apexTop = pt(0, eaveY + roofH + thickness, 0);
  const apexBot = pt(0, eaveY + roofH, 0);

  for (let step = 0; step < curveSteps; step++) {
    const tCurr = topRings[step];
    const tNext = topRings[step + 1];
    const bCurr = botRings[step];
    const bNext = botRings[step + 1];
    const isFinalPointed = isPointed && step === curveSteps - 1;

    for (let i = 0; i < totalP; i++) {
      const j = (i + 1) % totalP;
      const outDir = dir(perimeter[i].rx + perimeter[j].rx, 1.25, perimeter[i].rz + perimeter[j].rz);
      const inDir = dir(-(perimeter[i].rx + perimeter[j].rx), -1.25, -(perimeter[i].rz + perimeter[j].rz));

      if (isFinalPointed) {
        collector.pushTri(tCurr[i], tCurr[j], apexTop, outDir);
        collector.pushTri(bCurr[j], bCurr[i], apexBot, inDir);
      } else {
        collector.pushQuad(tCurr[i], tCurr[j], tNext[j], tNext[i], outDir);
        collector.pushQuad(bCurr[j], bCurr[i], bNext[i], bNext[j], inDir);
      }
    }
  }

  // 2) 外檐口实心立边封口（环绕 u=0 全周）
  const t0 = topRings[0];
  const b0 = botRings[0];
  for (let i = 0; i < totalP; i++) {
    const j = (i + 1) % totalP;
    const eaveOut = dir(perimeter[i].rx + perimeter[j].rx, 0, perimeter[i].rz + perimeter[j].rz);
    collector.pushQuad(b0[i], b0[j], t0[j], t0[i], eaveOut);
    if (opts.eaveLights) {
      const lip = k => [b0[k][0], b0[k][1] + .036, b0[k][2]];
      opts.eaveLights.pushStrut(lip(i), lip(j), .21, .163);
    }
  }

  // 3) 收口顶面与底面封口（非攒尖顶时 100% 封闭，防止重檐之间出现任何空隙）
  if (!isPointed) {
    const tLast = topRings[curveSteps];
    const bLast = botRings[curveSteps];
    if (capTop) {
      const topCenter = pt(0, eaveY + roofH + thickness, 0);
      const botCenter = pt(0, eaveY + roofH, 0);
      for (let i = 0; i < totalP; i++) {
        const j = (i + 1) % totalP;
        collector.pushTri(topCenter, tLast[i], tLast[j], [0, 1, 0]);
        collector.pushTri(botCenter, bLast[j], bLast[i], [0, -1, 0]);
      }
    } else {
      for (let i = 0; i < totalP; i++) {
        const j = (i + 1) % totalP;
        const innerN = dir(-(perimeter[i].rx + perimeter[j].rx), 0, -(perimeter[i].rz + perimeter[j].rz));
        collector.pushQuad(bLast[j], bLast[i], tLast[i], tLast[j], innerN);
      }
    }
  }

  // 可选：自动沿每条飞檐角脊压入白灰实心戗脊与脊端翘饰
  if (opts.ridgeCollector) {
    const rSize = opts.ridgeSize ?? 0.18;
    for (let s = 0; s < sides; s++) {
      const pIdx = s * edgeSubdiv;
      for (let step = 0; step < curveSteps; step++) {
        const pA = topRings[step][pIdx];
        const pB = isPointed && step === curveSteps - 1 ? apexTop : topRings[step + 1][pIdx];
        opts.ridgeCollector.pushStrut(
          [pA[0], pA[1] + rSize * 0.35, pA[2]],
          [pB[0], pB[1] + rSize * 0.35, pB[2]],
          rSize,
          rSize
        );
      }
    }
    if (!isPointed && sides === 4 && effTopW > 0.2 && effTopD > 0.2) {
      const topY = eaveY + roofH + thickness + rSize * 0.4;
      const thw = effTopW * 0.5;
      const thd = effTopD * 0.5;
      const c0 = pt(thw, topY, thd);
      const c1 = pt(thw, topY, -thd);
      const c2 = pt(-thw, topY, -thd);
      const c3 = pt(-thw, topY, thd);
      opts.ridgeCollector.pushStrut(c0, c1, rSize, rSize);
      opts.ridgeCollector.pushStrut(c1, c2, rSize, rSize);
      opts.ridgeCollector.pushStrut(c2, c3, rSize, rSize);
      opts.ridgeCollector.pushStrut(c3, c0, rSize, rSize);
    }
  }
}

/**
 * 构建 100% 实心三叠级马头墙（含青瓦压顶挑檐，桂北/岭南传统封火山墙）。
 * - 沿 p0 -> p1 对称阶梯叠级升高至中央 peakY；
 * - 若传入 opts.tileCollector，则将青瓦压顶独立写入瓦面收集器，实现纯白马头粉墙 + 深青瓦帽双色精雕！
 *
 * @param {object} collector createCollector() 返回值（白墙收集器）
 * @param {[number, number]} p0 起点 [x, z]
 * @param {[number, number]} p1 终点 [x, z]
 * @param {number} baseY 墙基标高
 * @param {number} peakY 中央最高叠顶标高
 * @param {number} [thickness=0.38] 马头墙墙体厚度（米）
 * @param {number} [tiers=3] 叠级层数（默认 3 级：左低-左中-中高-右中-右低）
 * @param {object} [opts={}] {
 *   edgeTopY?: number,
 *   tileCollector?: object | null,
 *   capOverhang?: number (0.14),
 *   capHeight?: number (0.16)
 * }
 */
export function pushSolidMatouqiang(
  collector,
  p0,
  p1,
  baseY,
  peakY,
  thickness = 0.38,
  tiers = 3,
  opts = {}
) {
  if (
    !collector || !p0 || !p1 ||
    !Number.isFinite(p0[0]) || !Number.isFinite(p0[1]) ||
    !Number.isFinite(p1[0]) || !Number.isFinite(p1[1]) ||
    !Number.isFinite(baseY) || !Number.isFinite(peakY)
  ) {
    return;
  }

  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const totalLen = Math.hypot(dx, dz);
  if (totalLen < 0.4 || peakY <= baseY + 0.25) return;

  const ux = dx / totalLen;
  const uz = dz / totalLen;
  const yaw = Math.atan2(-uz, ux);
  const t = Math.max(0.18, Number.isFinite(thickness) ? thickness : 0.38);
  const tierCount = Math.max(1, Math.min(5, Math.floor(tiers ?? 3)));
  const bayCount = tierCount * 2 - 1;
  const bayLen = totalLen / bayCount;

  const edgeTopY = Number.isFinite(opts.edgeTopY)
    ? Math.max(baseY + 0.3, Math.min(peakY - 0.15, opts.edgeTopY))
    : baseY + (peakY - baseY) * 0.56;
  const capOverhang = Number.isFinite(opts.capOverhang) ? opts.capOverhang : 0.14;
  const capHeight = Number.isFinite(opts.capHeight) ? opts.capHeight : 0.16;
  const tileTarget = opts.tileCollector || collector;

  for (let i = 0; i < bayCount; i++) {
    // 距离中央最高叠的级数差
    const distFromCenter = Math.abs(i - (tierCount - 1));
    const frac = tierCount > 1 ? 1 - distFromCenter / (tierCount - 1) : 1;
    const bayTopY = edgeTopY + (peakY - edgeTopY) * frac;
    const bayH = Math.max(0.2, bayTopY - baseY);

    const sMid = (i + 0.5) * bayLen;
    const bx = p0[0] + ux * sMid;
    const bz = p0[1] + uz * sMid;

    // 1) 实心纯白马头墙体（相邻叠微搭接 0.02m 杜绝缝隙）
    collector.pushBox(bx, baseY + bayH * 0.5, bz, bayLen + 0.02, bayH, t, yaw);

    // 2) 叠顶小挑檐托线
    collector.pushBox(
      bx,
      bayTopY - 0.04,
      bz,
      bayLen + capOverhang * 1.1,
      0.08,
      t + capOverhang * 0.9,
      yaw
    );

    // 3) 实心青瓦双坡式压顶帽（挑出墙身，强化桂北/徽派剪影）
    tileTarget.pushBox(
      bx,
      bayTopY + capHeight * 0.42,
      bz,
      bayLen + capOverhang * 2.0,
      capHeight * 0.85,
      t + capOverhang * 1.9,
      yaw
    );
    tileTarget.pushBox(
      bx,
      bayTopY + capHeight * 0.96,
      bz,
      bayLen + capOverhang * 1.6,
      capHeight * 0.42,
      t * 0.62,
      yaw
    );
  }
}

/**
 * 构建 100% 实心传统莲花望柱雕石栏杆（地栿石基 + 浮雕实心栏板 + 宽厚寻杖扶手 + 莲花柱头望柱）。
 * 适用于龙城阁白石台基、蟠龙城台与 501m 百里柳江窑埠亲水岸线（与 Stage-1 白栏杆南北端无缝平接）。
 *
 * @param {object} collector createCollector() 返回值（石材主收集器）
 * @param {Array<[number, number] | [number, number, number]>} pts 2D [[x,z],...] 或 3D [[x,y,z],...] 折线
 * @param {number | ((x:number, z:number)=>number)} [y=0] 基准标高
 * @param {object} [opts={}] {
 *   height?: number (0.94),
 *   postSpacing?: number (2.6),
 *   postWidth?: number (0.24),
 *   railThickness?: number (0.16),
 *   panelThickness?: number (0.10),
 *   plinthHeight?: number (0.16),
 *   closed?: boolean (false),
 *   finialCollector?: object | null,
 *   skipStartPost?: boolean (false),
 *   skipEndPost?: boolean (false)
 * }
 */
export function pushLotusBalustrade(collector, pts, y = 0, opts = {}) {
  if (!collector || !Array.isArray(pts) || pts.length < 2) return;

  const height = Number.isFinite(opts.height) ? opts.height : 0.94;
  const postSpacing = Math.max(0.9, Number.isFinite(opts.postSpacing) ? opts.postSpacing : 2.6);
  const postW = Number.isFinite(opts.postWidth) ? opts.postWidth : 0.24;
  const railT = Number.isFinite(opts.railThickness) ? opts.railThickness : 0.16;
  const panelT = Number.isFinite(opts.panelThickness) ? opts.panelThickness : 0.10;
  const plinthH = Number.isFinite(opts.plinthHeight) ? opts.plinthHeight : 0.16;
  const closed = Boolean(opts.closed);
  const finialTarget = opts.finialCollector || collector;

  const to3D = (pt) => {
    if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return null;
    if (pt.length >= 3 && Number.isFinite(pt[2])) return [pt[0], pt[1], pt[2]];
    const py = typeof y === 'function' ? y(pt[0], pt[1]) : (Number.isFinite(y) ? y : 0);
    return [pt[0], py, pt[1]];
  };

  const path = pts.map(to3D).filter(Boolean);
  if (path.length < 2) return;
  if (closed) path.push(path[0]);

  const emitLotusPost = (px, py, pz, yaw) => {
    // 1) 柱墩基座
    collector.pushBox(px, py + 0.10, pz, postW + 0.08, 0.20, postW + 0.08, yaw);
    // 2) 方形石望柱身
    const shaftH = height + 0.08;
    collector.pushBox(px, py + shaftH * 0.5, pz, postW, shaftH, postW, yaw);
    // 3) 柱顶方帽托台
    const capBaseY = py + shaftH;
    collector.pushBox(px, capBaseY + 0.035, pz, postW + 0.06, 0.07, postW + 0.06, yaw);
    // 4) 立体莲花瓣托杯 + 莲花苞 + 宝珠顶
    const lotusY = capBaseY + 0.07;
    finialTarget.pushCylinder(px, lotusY, pz, postW * 0.28, postW * 0.44, 0.07, 8);
    finialTarget.pushCylinder(px, lotusY + 0.07, pz, postW * 0.44, postW * 0.34, 0.08, 8);
    finialTarget.pushCylinder(px, lotusY + 0.15, pz, postW * 0.34, postW * 0.08, 0.09, 8);
  };

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const horizLen = Math.hypot(dx, dz);
    if (horizLen < 0.1) continue;

    const yaw = Math.atan2(-dz, dx);
    const spans = Math.max(1, Math.round(horizLen / postSpacing));
    const spanLen = horizLen / spans;

    // 逐跨生成地栿石基、实心栏板、浮雕边框与宽厚寻杖扶手
    for (let k = 0; k < spans; k++) {
      const u0 = k / spans;
      const u1 = (k + 1) / spans;
      const uMid = (u0 + u1) * 0.5;
      const mx = a[0] + dx * uMid;
      const my = a[1] + dy * uMid;
      const mz = a[2] + dz * uMid;
      const clearLen = Math.max(0.08, spanLen - postW * 0.72);

      // 底层地栿石条（向下微埋 0.06m 严密咬合地面/压顶石）
      collector.pushBox(mx, my + plinthH * 0.5 - 0.03, mz, spanLen, plinthH + 0.06, panelT + 0.10, yaw);

      // 实心雕花石栏板
      const panelBot = plinthH;
      const panelTop = Math.max(panelBot + 0.12, height - 0.14);
      const panelH = panelTop - panelBot;
      collector.pushBox(mx, my + panelBot + panelH * 0.5, mz, clearLen, panelH, panelT, yaw);

      // 栏板中段立体雕框线（增加白膜与三渲二近景光影层次）
      if (clearLen > 0.6 && panelH > 0.32) {
        collector.pushBox(
          mx,
          my + panelBot + panelH * 0.5,
          mz,
          clearLen - 0.24,
          panelH - 0.18,
          panelT + 0.035,
          yaw
        );
      }

      // 顶层寻杖石扶手
      const topRailH = 0.12;
      collector.pushBox(mx, my + height - topRailH * 0.5, mz, spanLen, topRailH, railT + 0.04, yaw);
    }

    // 沿段均布莲花望柱
    const startIdx = i === 0 ? 0 : 1;
    for (let k = startIdx; k <= spans; k++) {
      if (closed && i === path.length - 2 && k === spans) continue;
      if (opts.skipStartPost && i === 0 && k === 0) continue;
      if (opts.skipEndPost && i === path.length - 2 && k === spans) continue;
      const t = k / spans;
      emitLotusPost(a[0] + dx * t, a[1] + dy * t, a[2] + dz * t, yaw);
    }
  }
}

/**
 * 查询二维点 (x, z) 是否落入任意 Stage-1 窑埠保护道路或镇内主巷净空内。
 * 命中时返回 { id, name, halfWidth, dist }，安全时返回 null。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string> | null} [roadIds=null] 可选限定检查的道路 id 列表
 * @returns {{ id: string, name: string, halfWidth: number, dist: number } | null}
 */
export function checkYaobuProtectedRoad(x, z, extraMargin = 0, roadIds = null) {
  for (let i = 0; i < YAOBU_PROTECTED_ROADS.length; i++) {
    const road = YAOBU_PROTECTED_ROADS[i];
    if (roadIds && !roadIds.includes(road.id)) continue;
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + extraMargin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

/**
 * 布尔便捷守卫：判断二维点 (x, z) 是否侵入窑埠保护道路/主巷净空。
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin=0]
 * @param {Array<string> | null} [roadIds=null]
 * @returns {boolean}
 */
export function isInYaobuProtectedRoad(x, z, extraMargin = 0, roadIds = null) {
  return checkYaobuProtectedRoad(x, z, extraMargin, roadIds) !== null;
}
