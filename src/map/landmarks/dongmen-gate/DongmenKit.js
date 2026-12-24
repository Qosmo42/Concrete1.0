import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  pushSolidWall,
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushSolidMatouqiang,
  pushLotusBalustrade,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
} from '../yaobu-ancient-town/YaobuKit.js';

/**
 * 阶段 4.4「柳州东门城楼 × 明代古城墙 × 东门古码头与东台滨江公园」
 * Clean-Slate 共享基准、保护道路校验器与 100% 实心明代青砖城台/城墙几何工具库（DongmenKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 完整 re-export YaobuKit / CbdKit / FengqingKit 全部实心 3D 原语；
 * - 提供东门专属实测标高字典、6 条周边 Stage-1 保护道路净空校验、局部坐标系构造器，
 *   以及带顶部微收分与水平砖缝浮雕线的 100% 实心明代青砖城台/城墙原语 `pushBatteredBrickBox`。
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
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushSolidMatouqiang,
  pushLotusBalustrade,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
};

/** 柳州东门区域默认基准标高快照（与 geometry.json / TerrainAndRiverLayer 实测 100% 一致） */
export const DONGMEN_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.20,
  plazaY: -2.00,
  gateBaseY: -2.02,
  waterY: -5.00,
  quayY: -1.94,
  riverBedY: -10.5,
});

/**
 * 柳州东门城楼及古城墙周边 6 条 Stage-1 实测保护道路中心折线（严禁城墙/景观构件侵入净空）。
 */
export const DONGMEN_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'binjiang-east-road',
    name: '滨江东路（road#7）',
    roadIndex: 7,
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([153.9, 232.7]),
      Object.freeze([133.1, 248.7]),
      Object.freeze([88.7, 278.9]),
      Object.freeze([49.2, 311.1]),
      Object.freeze([-12.9, 355.0]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-road-east',
    name: '文惠路东幅（road#492）',
    roadIndex: 492,
    halfWidth: 4.5,
    points: Object.freeze([
      Object.freeze([105.7, 219.3]),
      Object.freeze([76.2, 85.4]),
    ]),
  }),
  Object.freeze({
    id: 'wenhui-road-west',
    name: '文惠路西幅（road#543）',
    roadIndex: 543,
    halfWidth: 4.5,
    points: Object.freeze([
      Object.freeze([64.2, 103.5]),
      Object.freeze([90.8, 228.8]),
    ]),
  }),
  Object.freeze({
    id: 'shuguang-east-main',
    name: '曙光东路主道（road#103）',
    roadIndex: 103,
    halfWidth: 5.5,
    points: Object.freeze([
      Object.freeze([20.9, 255.6]),
      Object.freeze([-48.2, 292.3]),
      Object.freeze([-107.4, 316.8]),
    ]),
  }),
  Object.freeze({
    id: 'shuguang-east-walk',
    name: '曙光东路东门穿行步道（road#1377）',
    roadIndex: 1377,
    halfWidth: 1.9,
    points: Object.freeze([
      Object.freeze([83.0, 193.2]),
      Object.freeze([43.4, 218.0]),
      Object.freeze([42.1, 237.6]),
      Object.freeze([20.9, 255.6]),
    ]),
  }),
  Object.freeze({
    id: 'luochi-east-lane',
    name: '罗池东巷（road#250）',
    roadIndex: 250,
    halfWidth: 2.6,
    points: Object.freeze([
      Object.freeze([-131.9, 232.2]),
      Object.freeze([-44.4, 214.5]),
      Object.freeze([5.6, 203.1]),
      Object.freeze([-5.8, 172.8]),
      Object.freeze([-24.8, 145.1]),
      Object.freeze([-42.5, 91.2]),
    ]),
  }),
]);

/**
 * 逐点采样东门片区地形标高（自动兜底 -2.20m）。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {object} mapCtx createMapContext 返回值
 * @param {number} [fallback=-2.20]
 * @returns {number}
 */
export function sampleDongmenGroundY(x, z, mapCtx, fallback = DONGMEN_DEFAULT_DATUMS.groundY) {
  return sampleCbdGroundY(x, z, mapCtx, fallback);
}

/**
 * 动态读取地形上下文，生成柳州东门城楼、明代古城墙、东门古码头与东台滨江公园 100% 同步的统一标高字典。
 * @param {object} mapCtx createMapContext 返回值
 * @returns {{
 *   groundY: number,
 *   plazaY: number,
 *   gateBaseY: number,
 *   waterY: number,
 *   quayY: number,
 *   quayBaseY: number,
 *   riverBedY: number,
 *   sampleGround: (x: number, z: number) => number,
 *   sampleRingElevationRange: (ring: Array<[number, number]>) => { minY: number, maxY: number, avgY: number, count: number }
 * }}
 */
export function resolveDongmenDatums(mapCtx) {
  const sampleGround = (x, z) => sampleDongmenGroundY(x, z, mapCtx, DONGMEN_DEFAULT_DATUMS.groundY);
  const groundY = sampleGround(68.0, 222.0);
  const r4 = (v) => Math.round(v * 10000) / 10000;
  // 东门广场花岗岩铺装顶面：高于自然地坪 +0.20m = -2.00m
  const plazaY = r4(groundY + 0.20);
  // 东门城台砖座基准面：-2.02m（城台底脚下埋至 groundY - 0.80m 杜绝任何悬空）
  const gateBaseY = r4(groundY + 0.18);
  // 东门古码头滨江护岸漫步道顶面：与 Stage-1 压顶齐平 -1.94m
  const quayY = r4(groundY + 0.26);
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : DONGMEN_DEFAULT_DATUMS.waterY;
  const quayBaseY = r4(waterY - 0.8);
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : DONGMEN_DEFAULT_DATUMS.riverBedY;

  return {
    groundY,
    plazaY,
    gateBaseY,
    waterY,
    quayY,
    quayBaseY,
    riverBedY,
    sampleGround,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 查询二维点 (x, z) 是否落入东门周边 6 条 Stage-1 保护道路净空内。
 * 命中时返回 { id, name, halfWidth, dist }，安全时返回 null。
 *
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string> | Set<string>} [excludeIds=[]] 例外豁免的道路 id 集合
 * @returns {{ id: string, name: string, halfWidth: number, dist: number } | null}
 */
export function checkDongmenProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const margin = Number.isFinite(extraMargin) ? extraMargin : 0;
  const hasExclude =
    excludeIds instanceof Set
      ? excludeIds.size > 0
      : Array.isArray(excludeIds) && excludeIds.length > 0;

  for (let i = 0; i < DONGMEN_PROTECTED_ROADS.length; i++) {
    const road = DONGMEN_PROTECTED_ROADS[i];
    if (hasExclude) {
      const excluded =
        excludeIds instanceof Set ? excludeIds.has(road.id) : excludeIds.includes(road.id);
      if (excluded) continue;
    }
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + margin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

/**
 * 布尔便捷守卫：判断二维点 (x, z) 是否侵入东门周边保护道路净空。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string> | Set<string>} [excludeIds=[]] 例外豁免的道路 id 集合
 * @returns {boolean}
 */
export function isInDongmenProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  return checkDongmenProtectedRoad(x, z, extraMargin, excludeIds) !== null;
}

/**
 * 构造绕 Y 轴旋转 yaw（与 Three.js rotation.y 与 collector.pushBox 完全同约定）的局部坐标系辅助对象。
 * - 局部 +X -> (cosY, 0, -sinY)
 * - 局部 +Z -> (sinY, 0, cosY)
 *
 * @param {number} cx 局部原点世界 X
 * @param {number} cz 局部原点世界 Z
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 */
export function makeLocalFrame(cx, cz, yaw = 0) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const pt = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    ly,
    cz - lx * sinY + lz * cosY,
  ];

  const xz = (lx, lz) => [
    cx + lx * cosY + lz * sinY,
    cz - lx * sinY + lz * cosY,
  ];

  const dir = (lx, ly, lz) => [
    lx * cosY + lz * sinY,
    ly,
    -lx * sinY + lz * cosY,
  ];

  const toLocal = (wx, wz) => {
    const dx = wx - cx;
    const dz = wz - cz;
    return [dx * cosY - dz * sinY, dx * sinY + dz * cosY];
  };

  const box = (collector, lx, cy, lz, sx, sy, sz, localYaw = 0) => {
    if (!collector) return;
    const [wx, wz] = xz(lx, lz);
    collector.pushBox(wx, cy, wz, sx, sy, sz, yaw + localYaw);
  };

  const cyl = (collector, lx, y0, lz, rBot, rTop, h, segs = 12) => {
    if (!collector) return;
    const [wx, wz] = xz(lx, lz);
    collector.pushCylinder(wx, y0, wz, rBot, rTop, h, segs);
  };

  return {
    cx,
    cz,
    yaw,
    cosY,
    sinY,
    ux: cosY,
    uz: -sinY,
    vx: sinY,
    vz: cosY,
    pt,
    xz,
    dir,
    toLocal,
    box,
    cyl,
  };
}

/**
 * 构建 100% 实心封闭、带顶部微收分（四面斜坡棱台）与水平明代青砖砌筑浮雕线的城台/城墙体块原语。
 * - 所有 6 面均强制朝外法线，杜绝任何仰视/穿行背面透空；
 * - 水平砖缝浮雕腰带严格按城墙收分斜率贴面微凸（零 Z-fighting），可单独传入 `opts.courseCollector`
 *   （如 `dmMingBrickDark` 收集器）以在白膜与三渲二双态下自然形成古砖风化分层层次。
 *
 * @param {object} collector createCollector() 返回值（青砖主墙收集器）
 * @param {number} cx 中心世界 X
 * @param {number} baseY 底部标高 Y
 * @param {number} cz 中心世界 Z
 * @param {number} bottomW 底部全宽（沿局部 X，米）
 * @param {number} bottomD 底部全深（沿局部 Z，米）
 * @param {number} height 体块总高度（米）
 * @param {number} [yaw=0] 绕 Y 轴偏航角（弧度）
 * @param {object} [opts={}] {
 *   batter?: number,             // 单边收分水平内缩量（米），默认按高度约 5.5% 自动收分
 *   batterX?: number,            // 沿局部 X 单边收分（米）
 *   batterZ?: number,            // 沿局部 Z 单边收分（米）
 *   topW?: number,               // 直接指定顶部全宽（优先级高于 batterX）
 *   topD?: number,               // 直接指定顶部全深（优先级高于 batterZ）
 *   addCourses?: boolean (true), // 是否压入水平砖缝/青砖收分腰带浮雕线
 *   courseCollector?: object | null, // 水平腰带目标收集器（默认回落至 collector）
 *   courseSpacing?: number (1.25),   // 水平浮雕腰带垂向间距（米）
 *   courseHeight?: number (0.11),    // 单条水平腰带高度（米）
 *   courseOutset?: number (0.045),   // 水平腰带相对墙面的微凸厚度（米）
 *   addBasePlinth?: boolean (false), // 是否在底部附加加厚条石须弥基座
 *   plinthCollector?: object | null,
 *   plinthHeight?: number (0.45),
 *   plinthOutset?: number (0.10),
 *   addCoping?: boolean (false),     // 是否在顶沿附加挑出青砖/条石压顶线
 *   copingCollector?: object | null,
 *   copingHeight?: number (0.20),
 *   copingOutset?: number (0.08)
 * }
 */
export function pushBatteredBrickBox(
  collector,
  cx,
  baseY,
  cz,
  bottomW,
  bottomD,
  height,
  yaw = 0,
  opts = {}
) {
  if (
    !collector ||
    !Number.isFinite(cx) ||
    !Number.isFinite(baseY) ||
    !Number.isFinite(cz) ||
    !Number.isFinite(bottomW) ||
    !Number.isFinite(bottomD) ||
    !Number.isFinite(height) ||
    bottomW <= 0.05 ||
    bottomD <= 0.05 ||
    height <= 0.05
  ) {
    return;
  }

  const defaultBatter = Math.min(bottomW * 0.12, bottomD * 0.12, height * 0.055);
  const batter = Number.isFinite(opts.batter) ? Math.max(0, opts.batter) : defaultBatter;
  const batterX = Number.isFinite(opts.batterX) ? Math.max(0, opts.batterX) : batter;
  const batterZ = Number.isFinite(opts.batterZ) ? Math.max(0, opts.batterZ) : batter;

  const topW = Number.isFinite(opts.topW)
    ? Math.max(0.08, opts.topW)
    : Math.max(0.08, bottomW - batterX * 2);
  const topD = Number.isFinite(opts.topD)
    ? Math.max(0.08, opts.topD)
    : Math.max(0.08, bottomD - batterZ * 2);

  const frame = makeLocalFrame(cx, cz, yaw);

  const emitFrustum = (target, y0, y1, w0, d0, w1, d1) => {
    const h = y1 - y0;
    if (!target || h <= 1e-4 || w0 <= 1e-4 || d0 <= 1e-4 || w1 <= 1e-4 || d1 <= 1e-4) return;
    const hbw = w0 * 0.5;
    const hbd = d0 * 0.5;
    const htw = w1 * 0.5;
    const htd = d1 * 0.5;

    const b00 = frame.pt(-hbw, y0, -hbd);
    const b10 = frame.pt(hbw, y0, -hbd);
    const b11 = frame.pt(hbw, y0, hbd);
    const b01 = frame.pt(-hbw, y0, hbd);

    const t00 = frame.pt(-htw, y1, -htd);
    const t10 = frame.pt(htw, y1, -htd);
    const t11 = frame.pt(htw, y1, htd);
    const t01 = frame.pt(-htw, y1, htd);

    const slopeDz = hbd - htd;
    const slopeDx = hbw - htw;

    // 顶面 (+Y) 与底面 (-Y)
    target.pushQuad(t00, t01, t11, t10, [0, 1, 0]);
    target.pushQuad(b00, b10, b11, b01, [0, -1, 0]);

    // 四周收分斜墙（严格朝外法向）
    target.pushQuad(b01, b11, t11, t01, frame.dir(0, slopeDz, h));
    target.pushQuad(b10, b00, t00, t10, frame.dir(0, slopeDz, -h));
    target.pushQuad(b11, b10, t10, t11, frame.dir(h, slopeDx, 0));
    target.pushQuad(b00, b01, t01, t00, frame.dir(-h, slopeDx, 0));
  };

  // 1) 主体 100% 实心收分明代青砖棱台
  emitFrustum(collector, baseY, baseY + height, bottomW, bottomD, topW, topD);

  const widthAt = (y) => {
    const t = Math.max(0, Math.min(1, (y - baseY) / height));
    return bottomW + (topW - bottomW) * t;
  };
  const depthAt = (y) => {
    const t = Math.max(0, Math.min(1, (y - baseY) / height));
    return bottomD + (topD - bottomD) * t;
  };

  const courseTarget = opts.courseCollector || opts.trimCollector || collector;

  // 2) 水平砖缝/青砖腰带浮雕线（沿收分面严格贴面微凸，杜绝 Z-fighting）
  const addCourses = opts.addCourses !== false;
  if (addCourses && height >= 1.5) {
    const spacing = Math.max(0.45, Number.isFinite(opts.courseSpacing) ? opts.courseSpacing : 1.25);
    const courseH = Math.max(0.05, Number.isFinite(opts.courseHeight) ? opts.courseHeight : 0.11);
    const outset = Math.max(0.02, Number.isFinite(opts.courseOutset) ? opts.courseOutset : 0.045);
    const topMargin = opts.addCoping ? Math.max(0.32, (opts.copingHeight ?? 0.20) + 0.15) : 0.26;
    const startOffset = opts.addBasePlinth ? Math.max(spacing, (opts.plinthHeight ?? 0.45) + 0.45) : spacing;

    for (let dy = startOffset; dy + courseH <= height - topMargin; dy += spacing) {
      const y0 = baseY + dy;
      const y1 = y0 + courseH;
      emitFrustum(
        courseTarget,
        y0,
        y1,
        widthAt(y0) + outset * 2,
        depthAt(y0) + outset * 2,
        widthAt(y1) + outset * 2,
        depthAt(y1) + outset * 2
      );
    }
  }

  // 3) 可选底部加厚条石基脚
  if (opts.addBasePlinth) {
    const plinthTarget = opts.plinthCollector || courseTarget;
    const pH = Math.min(height * 0.45, Math.max(0.12, opts.plinthHeight ?? 0.45));
    const pOut = Math.max(0.03, opts.plinthOutset ?? 0.10);
    emitFrustum(
      plinthTarget,
      baseY,
      baseY + pH,
      widthAt(baseY) + pOut * 2,
      depthAt(baseY) + pOut * 2,
      widthAt(baseY + pH) + pOut * 1.4,
      depthAt(baseY + pH) + pOut * 1.4
    );
  }

  // 4) 可选顶沿青砖/条石挑出压顶线
  if (opts.addCoping) {
    const copingTarget = opts.copingCollector || courseTarget;
    const cH = Math.min(height * 0.35, Math.max(0.08, opts.copingHeight ?? 0.20));
    const cOut = Math.max(0.03, opts.copingOutset ?? 0.08);
    const y0 = baseY + height - cH;
    const y1 = baseY + height;
    emitFrustum(
      copingTarget,
      y0,
      y1,
      widthAt(y0) + cOut * 2,
      depthAt(y0) + cOut * 2,
      topW + cOut * 2,
      topD + cOut * 2
    );
  }
}
