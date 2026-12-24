import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
} from '../fengqing-port/FengqingKit.js';

/**
 * 阶段 4.2「城中 CBD 核心地标群（地王大厦 × 步步高广场 × 人民广场 × 五星商业步行街）」
 * Clean-Slate 共享基准与实心封闭建筑几何工具库（CbdKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 统一 re-export FengqingKit 核心工具，并提供 CBD 专属标高、坡地高程采样、切角八角体、
 *   强制实心封闭墙体、立体五角星及 6 条 Stage-1 保护道路净空避让辅助。
 */

export {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
};

/** CBD 区域默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 一致） */
export const CBD_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.2,
  sqY: -2.04,
  parkY: -2.155,
  waterY: -5.0,
  riverBedY: -10.5,
});

/**
 * 城中 CBD 周边 6 条 Stage-1 现成道路保护折线（严禁任何地标体块、铺装、花箱或栏杆侵入）。
 * 每条记录给出 id、中文名、半宽净空 halfWidth（含路缘安全余量）与实测中心折线 points。
 */
export const CBD_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'guangchang-road-north-west',
    name: '广场路（北幅西段）',
    halfWidth: 8.6,
    points: Object.freeze([
      Object.freeze([-752.3, -743.3]),
      Object.freeze([-703.7, -744.6]),
      Object.freeze([-672.4, -744.4]),
      Object.freeze([-582.6, -745.4]),
    ]),
  }),
  Object.freeze({
    id: 'guangchang-road-north-east',
    name: '广场路（北幅东段）',
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([-582.6, -745.4]),
      Object.freeze([-530.1, -746.3]),
      Object.freeze([-414.7, -746.1]),
      Object.freeze([-368.0, -741.7]),
      Object.freeze([-329.3, -740.5]),
    ]),
  }),
  Object.freeze({
    id: 'guangchang-road-south',
    name: '广场路（南幅）',
    halfWidth: 5.2,
    points: Object.freeze([
      Object.freeze([-751.4, -718.3]),
      Object.freeze([-710.1, -721.7]),
      Object.freeze([-578.0, -718.4]),
      Object.freeze([-530.3, -717.6]),
      Object.freeze([-462.8, -717.0]),
      Object.freeze([-410.8, -717.7]),
      Object.freeze([-365.8, -724.3]),
      Object.freeze([-334.0, -725.2]),
    ]),
  }),
  Object.freeze({
    id: 'wuyi-road',
    name: '五一路',
    halfWidth: 7.2,
    points: Object.freeze([
      Object.freeze([-717.0, -325.4]),
      Object.freeze([-703.1, -323.1]),
      Object.freeze([-639.6, -324.5]),
      Object.freeze([-557.2, -324.3]),
      Object.freeze([-547.5, -324.3]),
      Object.freeze([-464.5, -324.7]),
      Object.freeze([-382.9, -324.4]),
      Object.freeze([-364.2, -325.8]),
      Object.freeze([-353.1, -329.3]),
      Object.freeze([-341.3, -336.7]),
    ]),
  }),
  Object.freeze({
    id: 'guangchang-east-passage',
    name: '广场东通道',
    halfWidth: 3.0,
    points: Object.freeze([
      Object.freeze([-464.5, -324.7]),
      Object.freeze([-461.5, -528.4]),
      Object.freeze([-462.5, -619.2]),
      Object.freeze([-462.8, -717.0]),
    ]),
  }),
  Object.freeze({
    id: 'guangchang-west-passage',
    name: '广场西通道',
    halfWidth: 2.8,
    points: Object.freeze([
      Object.freeze([-639.6, -324.5]),
      Object.freeze([-640.8, -383.6]),
      Object.freeze([-640.5, -516.4]),
      Object.freeze([-643.6, -522.9]),
      Object.freeze([-650.9, -528.4]),
      Object.freeze([-751.6, -529.3]),
    ]),
  }),
  Object.freeze({
    id: 'jiefang-south-road',
    name: '解放南路（步行主轴）',
    halfWidth: 3.2,
    points: Object.freeze([
      Object.freeze([-382.9, -324.4]),
      Object.freeze([-365.9, -315.4]),
      Object.freeze([-360.0, -299.6]),
      Object.freeze([-358.3, -288.5]),
      Object.freeze([-361.9, -277.8]),
      Object.freeze([-374.3, -255.2]),
      Object.freeze([-403.4, -204.0]),
    ]),
  }),
  Object.freeze({
    id: 'jiefang-south-east-branch',
    name: '解放南路（东北支线）',
    halfWidth: 2.5,
    points: Object.freeze([
      Object.freeze([-361.9, -277.8]),
      Object.freeze([-341.4, -300.2]),
      Object.freeze([-317.4, -320.4]),
    ]),
  }),
  Object.freeze({
    id: 'jinyu-lane-north',
    name: '金鱼巷（北支）',
    halfWidth: 3.5,
    points: Object.freeze([
      Object.freeze([-374.3, -255.2]),
      Object.freeze([-354.0, -232.3]),
      Object.freeze([-265.6, -196.7]),
      Object.freeze([-274.7, -165.2]),
    ]),
  }),
  Object.freeze({
    id: 'jinyu-lane-south',
    name: '金鱼巷（南支）',
    halfWidth: 3.5,
    points: Object.freeze([
      Object.freeze([-403.4, -204.0]),
      Object.freeze([-381.6, -191.7]),
      Object.freeze([-331.5, -174.1]),
      Object.freeze([-274.7, -165.2]),
    ]),
  }),
]);

/**
 * 逐点采样地形标高（自动兜底 fallback = -2.20m）。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {object} mapCtx createMapContext 返回值
 * @param {number} [fallback=-2.2] 兜底标高
 * @returns {number}
 */
export function sampleCbdGroundY(x, z, mapCtx, fallback = CBD_DEFAULT_DATUMS.groundY) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const v = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(v)) return v;
  }
  return fallback;
}

/**
 * 动态读取地形上下文，生成城中 CBD 4 大子区 100% 同步的统一标高与采样辅助字典。
 * @param {object} mapCtx createMapContext 返回值
 * @returns {{
 *   groundY: number,
 *   sqY: number,
 *   parkY: number,
 *   waterY: number,
 *   riverBedY: number,
 *   sampleGround: (x: number, z: number) => number,
 *   sampleRingElevationRange: (ring: Array<[number, number]>) => { minY: number, maxY: number, avgY: number, count: number }
 * }}
 */
export function resolveCbdDatums(mapCtx) {
  const sampleGround = (x, z) => sampleCbdGroundY(x, z, mapCtx, CBD_DEFAULT_DATUMS.groundY);

  // 地王 / 步步高 / 人民广场位于冲积平地基准（-2.20m）
  const groundY = sampleGround(-551.0, -574.0);
  // 人民广场 park#272 在 Stage-1 TerrainAndRiverLayer 中抬升 +0.045m 至 -2.155m
  const parkY = groundY + 0.045;
  // 人民广场底层实心花岗岩台面整体落在 groundY + 0.16m = -2.04m（比 parkY 高 11.5cm，杜绝 Z-fighting）
  const sqY = groundY + 0.16;
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : CBD_DEFAULT_DATUMS.waterY;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : CBD_DEFAULT_DATUMS.riverBedY;

  return {
    groundY,
    sqY,
    parkY,
    waterY,
    riverBedY,
    sampleGround,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 采样二维多边形轮廓（含全部顶点、边中点与质心）的地形高程范围。
 * 专供五星商业步行街 2.8m 南北坡地逐栋定标：每栋建筑实心基座必须深埋至 minY - 1.2m 以下！
 * @param {Array<[number, number]>} ring 二维轮廓点集 [[x, z], ...]
 * @param {object} mapCtx createMapContext 返回值
 * @returns {{ minY: number, maxY: number, avgY: number, count: number }}
 */
export function sampleRingElevationRange(ring, mapCtx) {
  if (!Array.isArray(ring) || ring.length === 0) {
    const g = CBD_DEFAULT_DATUMS.groundY;
    return { minY: g, maxY: g, avgY: g, count: 0 };
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let sumY = 0;
  let count = 0;
  let sumX = 0;
  let sumZ = 0;
  let validVerts = 0;

  const pushSample = (x, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const y = sampleCbdGroundY(x, z, mapCtx, CBD_DEFAULT_DATUMS.groundY);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumY += y;
    count++;
  };

  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    if (!a || !Number.isFinite(a[0]) || !Number.isFinite(a[1])) continue;
    sumX += a[0];
    sumZ += a[1];
    validVerts++;
    pushSample(a[0], a[1]);

    // 同时采样相邻边中点，避免长边跨坡时漏掉局部低洼或凸起
    const b = ring[(i + 1) % n];
    if (b && Number.isFinite(b[0]) && Number.isFinite(b[1])) {
      pushSample((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5);
    }
  }

  if (validVerts > 0) {
    pushSample(sumX / validVerts, sumZ / validVerts);
  }

  if (count === 0) {
    const g = CBD_DEFAULT_DATUMS.groundY;
    return { minY: g, maxY: g, avgY: g, count: 0 };
  }

  return {
    minY,
    maxY,
    avgY: sumY / count,
    count,
  };
}

/**
 * 便捷别名：直接返回轮廓最低地表高程 minY。
 * @param {Array<[number, number]>} ring
 * @param {object} mapCtx
 * @returns {number}
 */
export function sampleRingMinGroundY(ring, mapCtx) {
  return sampleRingElevationRange(ring, mapCtx).minY;
}

/**
 * 生成中心在 (cx, cz)、宽 w (沿局部 X)、深 d (沿局部 Z)、四角等切角 cut、绕 Y 轴旋转 yaw 的二维轮廓环。
 * 返回严格 +Y 俯视 CCW 绕序的 8 点（cut > 0）或 4 点（cut = 0）轮廓，可直接配合 pushPrism / pushExtrudedPolygon 使用。
 * @param {number} cx 中心 X
 * @param {number} cz 中心 Z
 * @param {number} w 宽度（沿局部 X）
 * @param {number} d 深度（沿局部 Z）
 * @param {number} cut 四角切角尺寸（米，自动安全钳位至 min(w,d)*0.48）
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度，与 pushBox 约定一致）
 * @returns {Array<[number, number]>}
 */
export function makeChamferedRing(cx, cz, w, d, cut = 0, yaw = 0) {
  if (
    !Number.isFinite(cx) || !Number.isFinite(cz) ||
    !Number.isFinite(w) || !Number.isFinite(d) ||
    w <= 1e-4 || d <= 1e-4
  ) {
    return [];
  }
  const hx = w * 0.5;
  const hz = d * 0.5;
  const c = Math.max(0, Math.min(Number.isFinite(cut) ? cut : 0, Math.min(w, d) * 0.48));
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // 与 FengqingKit.pushBox 一致：x' = cx + lx*cosY + lz*sinY, z' = cz - lx*sinY + lz*cosY
  const toWorld = (lx, lz) => [
    cx + lx * cosY + lz * sinY,
    cz - lx * sinY + lz * cosY,
  ];

  // +Y 俯视 CCW（signedAreaXZ < 0）顶点顺序
  const local =
    c > 1e-4
      ? [
          [hx - c, hz],
          [hx, hz - c],
          [hx, -hz + c],
          [hx - c, -hz],
          [-hx + c, -hz],
          [-hx, -hz + c],
          [-hx, hz - c],
          [-hx + c, hz],
        ]
      : [
          [hx, hz],
          [hx, -hz],
          [-hx, -hz],
          [-hx, hz],
        ];

  return ensureCCW(local.map(([lx, lz]) => toWorld(lx, lz)));
}

/**
 * 一键构建实心封闭八角切角棱柱体（适用于地王八角切角塔身、切角裙房与五星商厦）。
 * @param {object} collector createCollector() 返回值
 * @param {number} cx 中心 X
 * @param {number} cz 中心 Z
 * @param {number} w 宽度（沿局部 X）
 * @param {number} d 深度（沿局部 Z）
 * @param {number} cut 四角切角尺寸（米）
 * @param {number} y0 底部标高
 * @param {number} y1 顶部标高
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 * @param {object} [opts={}] 透传给 pushExtrudedPolygon 的选项（如 capTop/capBottom/holes）
 */
export function pushChamferedBlock(collector, cx, cz, w, d, cut, y0, y1, yaw = 0, opts = {}) {
  if (!collector || !Number.isFinite(y0) || !Number.isFinite(y1)) return;
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  if (hi - lo <= 1e-4) return;
  const ring = makeChamferedRing(cx, cz, w, d, cut, yaw);
  if (ring.length < 3) return;
  collector.pushExtrudedPolygon(ring, lo, hi, opts);
}

/**
 * 在两点 p0=[x0,z0] 与 p1=[x1,z1] 之间构建强制实心封闭 6 面墙体（杜绝任何单面纸片墙！）。
 * 墙厚自动沿垂直方向对称展开，高度为 [min(y0,y1), max(y0,y1)]。
 * @param {object} collector createCollector() 返回值
 * @param {[number, number]} p0 起点二维坐标 [x, z]
 * @param {[number, number]} p1 终点二维坐标 [x, z]
 * @param {number} y0 底部标高
 * @param {number} y1 顶部标高
 * @param {number} thickness 墙体厚度（米，最小强制 0.04m 防退化纸片）
 * @param {object} [opts={}] 可选 { extendStart?: number, extendEnd?: number }
 */
export function pushSolidWall(collector, p0, p1, y0, y1, thickness, opts = {}) {
  if (
    !collector || !p0 || !p1 ||
    !Number.isFinite(p0[0]) || !Number.isFinite(p0[1]) ||
    !Number.isFinite(p1[0]) || !Number.isFinite(p1[1]) ||
    !Number.isFinite(y0) || !Number.isFinite(y1)
  ) {
    return;
  }
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  const height = hi - lo;
  if (height <= 1e-4) return;

  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  const rawLen = Math.hypot(dx, dz);
  if (rawLen <= 1e-4) return;

  const ux = dx / rawLen;
  const uz = dz / rawLen;
  const extS = Number.isFinite(opts.extendStart) ? opts.extendStart : 0;
  const extE = Number.isFinite(opts.extendEnd) ? opts.extendEnd : 0;
  const len = rawLen + extS + extE;
  if (len <= 1e-4) return;

  const t = Math.max(0.04, Number.isFinite(thickness) ? thickness : 0.24);
  const sx = p0[0] - ux * extS;
  const sz = p0[1] - uz * extS;
  const cx = sx + ux * (len * 0.5);
  const cz = sz + uz * (len * 0.5);
  const cy = (lo + hi) * 0.5;
  // 使 pushBox 局部 +X 对齐 (ux, uz)：cos(yaw) = ux, -sin(yaw) = uz => yaw = atan2(-uz, ux)
  const yaw = Math.atan2(-uz, ux);

  collector.pushBox(cx, cy, cz, len, height, t, yaw);
}

/**
 * 构建 100% 实心封闭 3D 立体五角星（用于五星美食街牌坊 5 颗立体金星与城市雕塑饰件）。
 * 默认星体立于局部 XY 平面（顶尖朝 +Y），沿局部 Z 挤出厚度 depth，再绕 Y 轴旋转 yaw。
 * @param {object} collector createCollector() 返回值
 * @param {number} cx 中心 X
 * @param {number} cy 中心 Y
 * @param {number} cz 中心 Z
 * @param {number} outerR 外角半径（米）
 * @param {number} innerR 内凹半径（米，缺省自动取 outerR * 0.382 黄金比例）
 * @param {number} depth 星体挤出厚度（米）
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 * @param {object} [opts={}] 可选 { points?: number (5) }
 */
export function pushStar3D(collector, cx, cy, cz, outerR, innerR, depth, yaw = 0, opts = {}) {
  if (
    !collector ||
    !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz) ||
    !Number.isFinite(outerR) || outerR <= 1e-4 ||
    !Number.isFinite(depth) || depth <= 1e-4
  ) {
    return;
  }
  const spikes = Math.max(3, Math.floor(opts.points ?? 5));
  const rOut = outerR;
  const rIn = Number.isFinite(innerR) && innerR > 1e-4 ? Math.min(innerR, rOut * 0.92) : rOut * 0.381966;
  const hz = depth * 0.5;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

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

  // 在局部 XY 平面按逆时针生成 2*spikes 个星形顶点（顶部角指向 +Y）
  const totalVerts = spikes * 2;
  const localXY = [];
  for (let i = 0; i < totalVerts; i++) {
    const ang = Math.PI * 0.5 + (i / totalVerts) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut : rIn;
    localXY.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }

  const frontCenter = pt(0, 0, hz);
  const backCenter = pt(0, 0, -hz);
  const frontNormal = dir(0, 0, 1);
  const backNormal = dir(0, 0, -1);

  const frontRing = localXY.map(([lx, ly]) => pt(lx, ly, hz));
  const backRing = localXY.map(([lx, ly]) => pt(lx, ly, -hz));

  for (let i = 0; i < totalVerts; i++) {
    const j = (i + 1) % totalVerts;
    // 前面（+Z 局部法线）与背面（-Z 局部法线）
    collector.pushTri(frontCenter, frontRing[i], frontRing[j], frontNormal);
    collector.pushTri(backCenter, backRing[j], backRing[i], backNormal);

    // 侧壁外法线：局部 XY 逆时针边向量 (ex, ey) 与 +Z 叉乘得到外法线 (ey, -ex, 0)
    const ex = localXY[j][0] - localXY[i][0];
    const ey = localXY[j][1] - localXY[i][1];
    const sideNormal = dir(ey, -ex, 0);
    collector.pushQuad(backRing[i], backRing[j], frontRing[j], frontRing[i], sideNormal);
  }
}

/**
 * 计算二维点 (px, pz) 到二维线段 (ax, az)-(bx, bz) 的最短欧氏距离（米）。
 * @param {number} px
 * @param {number} pz
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @returns {number}
 */
export function distToSegment2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = ax + t * dx;
  const qz = az + t * dz;
  return Math.hypot(px - qx, pz - qz);
}

/**
 * 计算二维点 (px, pz) 到任意二维折线的最短欧氏距离（米）。
 * @param {number} px
 * @param {number} pz
 * @param {Array<[number, number]>} polyline
 * @returns {number}
 */
export function distToPolyline2D(px, pz, polyline) {
  if (!Array.isArray(polyline) || polyline.length === 0) return Infinity;
  if (polyline.length === 1) return Math.hypot(px - polyline[0][0], pz - polyline[0][1]);
  let minD = Infinity;
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const d = distToSegment2D(px, pz, a[0], a[1], b[0], b[1]);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * 查询二维点 (x, z) 是否落入任意 Stage-1 CBD 保护道路净空内。
 * 命中时返回命中的道路对象 { id, name, halfWidth, dist }，安全时返回 null。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string> | null} [roadIds=null] 可选限定检查的道路 id 列表
 * @returns {{ id: string, name: string, halfWidth: number, dist: number } | null}
 */
export function checkCbdProtectedRoad(x, z, extraMargin = 0, roadIds = null) {
  for (let i = 0; i < CBD_PROTECTED_ROADS.length; i++) {
    const road = CBD_PROTECTED_ROADS[i];
    if (roadIds && !roadIds.includes(road.id)) continue;
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + extraMargin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

/**
 * 布尔便捷守卫：判断二维点 (x, z) 是否侵入 CBD 保护道路净空。
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin=0]
 * @param {Array<string> | null} [roadIds=null]
 * @returns {boolean}
 */
export function isInCbdProtectedRoad(x, z, extraMargin = 0, roadIds = null) {
  return checkCbdProtectedRoad(x, z, extraMargin, roadIds) !== null;
}
