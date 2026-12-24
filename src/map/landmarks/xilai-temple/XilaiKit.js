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
  pushSolidGableRoof,
  pushSolidUpturnedRoof,
  pushSolidMatouqiang,
  pushLotusBalustrade,
  pushBatteredBrickBox,
  makeLocalFrame,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
} from '../dongmen-gate/DongmenKit.js';

/**
 * 阶段 4.6「柳州西来古寺 × 临江悬挑半圆放生台」
 * Clean-Slate 共享基准、西岸线与滨江西路采样器、道路净空校验器及 100% 实心古建几何工具库（XilaiKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 完整 re-export DongmenKit / YaobuKit / CbdKit / FengqingKit 全部 100% 实心 3D 原语；
 * - 提供西来古寺实测标高字典、柳江西岸精确折线采样、滨江西路/临江巷/临江步道保护净空校验，
 *   以及古寺重檐歇山屋顶、斗拱彩画额枋、柱础圆柱廊、雕石狮子、实心椭圆球体等高精古典建筑原语。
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
  pushBatteredBrickBox,
  makeLocalFrame,
  sampleRingElevationRange,
  sampleCbdGroundY,
  distToSegment2D,
  distToPolyline2D,
};

/** 西来古寺片区默认基准标高快照（与 geometry.json / TerrainAndRiverLayer / RoadNetworkLayer 实测 100% 一致） */
export const XILAI_DEFAULT_DATUMS = Object.freeze({
  groundY: -2.20,
  waterY: -5.00,
  riverBedY: -10.50,
  roadAsphaltY: -2.024, // secondary deckLift = 0.176
  roadSidewalkY: -1.844, // secondary deckLift + curbH = 0.176 + 0.18
  stage1CopY: -1.94, // TerrainAndRiverLayer coping top = groundY + 0.26
  deckY: -1.84, // 半圆放生台顶面（与滨江西路西人行道齐平，高于 Stage-1 压顶 +0.10m 零闪面）
  deckFoundY: -7.40, // 放生台水下挡墙与墩柱深埋标高（低于水面 waterY = -5.0m 达 2.4m，绝不悬空）
  plazaY: -1.96, // 寺前滨江礼仪台阶过渡地坪
  courtY: -1.16, // 西来古寺大院抬升青石台面（高于路面 ~0.86m，需经牌坊前石阶登临）
  templeFoundY: -3.10, // 寺庙建筑实心基础下埋标高（深入自然地坪下 0.90m 杜绝任何缝隙）
});

/**
 * 柳江西岸西来古寺段实测岸线折线（waters[0].rings[0][29..33]，按 Z 从北向南严格单调递增）。
 * 其中 [31] (-1363.6,-233.5) -> [32] (-1346.2,-154.7) 为西来古寺与半圆放生台正前方主岸线段（偏航 +12.45°）。
 */
export const XILAI_SHORE_POLY = Object.freeze([
  Object.freeze([-1370.2, -400.8]),
  Object.freeze([-1372.3, -313.6]),
  Object.freeze([-1363.6, -233.5]),
  Object.freeze([-1346.2, -154.7]),
  Object.freeze([-1287.4, 5.4]),
]);

/** 西来古寺周边 Stage-1 实测保护道路中心折线（严禁任何建筑、围墙、花池、树干侵入车行道与人行道净空） */
export const XILAI_PROTECTED_ROADS = Object.freeze([
  Object.freeze({
    id: 'binjiang-west-road',
    name: '滨江西路（road#203，宽 10m + 双侧路缘人行道共 14.24m）',
    roadIndex: 203,
    asphaltHalfWidth: 5.0,
    halfWidth: 7.25,
    points: Object.freeze([
      Object.freeze([-1249.5, 22.5]),
      Object.freeze([-1295.9, -64.4]),
      Object.freeze([-1308.9, -96.6]),
      Object.freeze([-1328.4, -134.4]),
      Object.freeze([-1333.2, -151.4]),
      Object.freeze([-1349.6, -220.6]),
      Object.freeze([-1354.5, -253.0]),
      Object.freeze([-1356.7, -299.8]),
      Object.freeze([-1356.9, -365.1]),
    ]),
  }),
  Object.freeze({
    id: 'xilai-south-footway',
    name: '西来古寺南侧滨江亲水步道（road#1779）',
    roadIndex: 1779,
    asphaltHalfWidth: 1.4,
    halfWidth: 2.0,
    points: Object.freeze([
      Object.freeze([-1342.1, -148.9]),
      Object.freeze([-1306.4, -57.9]),
      Object.freeze([-1291.4, -12.6]),
    ]),
  }),
  Object.freeze({
    id: 'linjiang-lane',
    name: '临江巷（road#206）',
    roadIndex: 206,
    asphaltHalfWidth: 3.0,
    halfWidth: 4.5,
    points: Object.freeze([
      Object.freeze([-1308.9, -96.6]),
      Object.freeze([-1251.7, -121.9]),
      Object.freeze([-1213.6, -140.4]),
      Object.freeze([-1190.2, -142.0]),
    ]),
  }),
]);

/** 排斥区紧邻且由 ProceduralBuildingsLayer 渲染的周边既有建筑外接框（严禁重叠穿模） */
export const XILAI_NEIGHBOR_BUILDINGS = Object.freeze([
  Object.freeze({ id: 'b7038', minX: -1338.5, maxX: -1312.5, minZ: -259.2, maxZ: -244.0 }),
  Object.freeze({ id: 'b7034', minX: -1275.8, maxX: -1245.5, minZ: -220.2, maxZ: -195.5 }),
  Object.freeze({ id: 'b7185', minX: -1284.4, maxX: -1270.4, minZ: -248.6, maxZ: -226.2 }),
  Object.freeze({ id: 'b7186', minX: -1270.0, maxX: -1253.2, minZ: -142.4, maxZ: -125.0 }),
]);

/** 半圆放生台与寺庙核心布局几何锚点（严格对标 ArcGIS 正射航拍 arcgis-12-xilai-temple.jpg） */
export const XILAI_ANCHORS = Object.freeze({
  /** 放生台半圆圆心（精确落在实测岸线 z=-182.0 处） */
  deckCenterX: -1352.23,
  deckCenterZ: -182.0,
  deckRadius: 29.5,
  /** 与西岸岸线严格平行的偏航角（+12.45° = 0.2173 rad） */
  shoreYaw: 0.2173,
  /** 西来古寺山门牌坊中心（稳居滨江西路东侧人行道外，净空安全） */
  gateCenterX: -1329.8,
  gateCenterZ: -183.5,
  /** 与滨江西路及 b#7190 主殿严格平行的寺庙中轴偏航角（+13.18° = 0.230 rad） */
  templeYaw: 0.230,
});

/**
 * 逐点采样西来古寺片区地形标高（自动兜底 -2.20m）。
 */
export function sampleXilaiGroundY(x, z, mapCtx, fallback = XILAI_DEFAULT_DATUMS.groundY) {
  return sampleCbdGroundY(x, z, mapCtx, fallback);
}

/**
 * 动态读取地形上下文，生成西来古寺全部子模块 100% 同步的统一标高字典。
 */
export function resolveXilaiDatums(mapCtx) {
  const sampleGround = (x, z) => sampleXilaiGroundY(x, z, mapCtx, XILAI_DEFAULT_DATUMS.groundY);
  const groundY = sampleGround(-1318.0, -184.0);
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : XILAI_DEFAULT_DATUMS.waterY;
  const riverBedY =
    mapCtx && mapCtx.bounds && Number.isFinite(mapCtx.bounds.riverBedY)
      ? mapCtx.bounds.riverBedY
      : XILAI_DEFAULT_DATUMS.riverBedY;

  const roadAsphaltY = r4(groundY + 0.176);
  const roadSidewalkY = r4(groundY + 0.356);
  const stage1CopY = r4(groundY + 0.26);
  const deckY = r4(groundY + 0.36); // -1.84m，与滨江西路人行道齐平且高于 Stage-1 压顶 +0.10m
  const deckFoundY = r4(Math.min(waterY - 2.4, -7.4));
  const plazaY = r4(groundY + 0.24); // -1.96m，寺前礼仪石坪
  const courtY = r4(groundY + 1.04); // -1.16m，抬升青石寺院台基
  const templeFoundY = r4(groundY - 0.90);

  return {
    groundY,
    waterY,
    riverBedY,
    roadAsphaltY,
    roadSidewalkY,
    stage1CopY,
    deckY,
    deckFoundY,
    plazaY,
    courtY,
    templeFoundY,
    sampleGround,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
  };
}

/**
 * 按世界坐标 Z 精确采样柳江西岸西来古寺段岸线点位、朝陆地 (+东) 法向、朝江面 (-西) 法向与朝南 (+Z) 切向。
 */
export function sampleXilaiShore(z) {
  const poly = XILAI_SHORE_POLY;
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
  // 西岸岸线自北向南行进 (+Z)，陆地在东 (+X)，江面在西 (-X)
  const normalLandX = tangentSouthZ;
  const normalLandZ = -tangentSouthX;
  const normalWaterX = -normalLandX;
  const normalWaterZ = -normalLandZ;
  const yaw = Math.atan2(tangentSouthX, tangentSouthZ);

  return {
    x,
    z,
    tangentSouthX,
    tangentSouthZ,
    normalLandX,
    normalLandZ,
    normalWaterX,
    normalWaterZ,
    yaw,
  };
}

/**
 * 按世界坐标 Z 采样滨江西路中心线 X 与方向角。
 */
export function sampleBinjiangRoad(z) {
  const pts = XILAI_PROTECTED_ROADS[0].points;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if ((z >= a[1] && z <= b[1]) || (z >= b[1] && z <= a[1])) {
      const dz = b[1] - a[1];
      const t = Math.abs(dz) > 1e-6 ? (z - a[1]) / dz : 0;
      const x = a[0] + (b[0] - a[0]) * t;
      // 统一朝南 (+Z) 向量
      const sDx = dz >= 0 ? b[0] - a[0] : a[0] - b[0];
      const sDz = Math.abs(dz);
      return { x, z, yaw: Math.atan2(sDx, sDz) };
    }
  }
  return { x: -1340.45, z, yaw: 0.2327 };
}

/**
 * 查询二维点 (x, z) 是否落入西来古寺周边 Stage-1 保护道路净空内。
 */
export function checkXilaiProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const margin = Number.isFinite(extraMargin) ? extraMargin : 0;
  const hasExclude = Array.isArray(excludeIds) && excludeIds.length > 0;
  for (let i = 0; i < XILAI_PROTECTED_ROADS.length; i++) {
    const road = XILAI_PROTECTED_ROADS[i];
    if (hasExclude && excludeIds.includes(road.id)) continue;
    const dist = distToPolyline2D(x, z, road.points);
    if (dist < road.halfWidth + margin) {
      return { id: road.id, name: road.name, halfWidth: road.halfWidth, dist };
    }
  }
  return null;
}

/**
 * 布尔便捷守卫：判断二维点 (x, z) 是否侵入西来古寺保护道路净空。
 */
export function isInXilaiProtectedRoad(x, z, extraMargin = 0, excludeIds = []) {
  return checkXilaiProtectedRoad(x, z, extraMargin, excludeIds) !== null;
}

/**
 * 判断二维点 (x, z) 是否与排斥区外的周边程序化建筑重叠。
 */
export function isNearNeighborBuilding(x, z, margin = 1.2) {
  for (let i = 0; i < XILAI_NEIGHBOR_BUILDINGS.length; i++) {
    const b = XILAI_NEIGHBOR_BUILDINGS[i];
    if (
      x >= b.minX - margin &&
      x <= b.maxX + margin &&
      z >= b.minZ - margin &&
      z <= b.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 多材质几何收集器桶（按材质名分桶，统一刷写带锐利折痕描边的独立网格）。
 */
export function createMaterialBuckets() {
  const map = new Map();
  return {
    get(key) {
      let col = map.get(key);
      if (!col) {
        col = createCollector();
        map.set(key, col);
      }
      return col;
    },
    flushToGroup(group, materialLib, prefix, optsByMat = {}) {
      for (const [key, col] of map.entries()) {
        if (col.isEmpty()) continue;
        const geo = col.toGeometry();
        if (!geo) continue;
        const mat = materialLib.get(key);
        const overrides = optsByMat[key] || {};
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: `${prefix}_${key}`,
          edgeAngle: 24,
          ...overrides,
        });
      }
    },
  };
}

/**
 * 100% 实心多面体椭球原语（用于古榕茂密云团树冠、灯笼、宝顶葫芦与石狮造型）。
 */
export function pushFacetedEllipsoid(collector, cx, cy, cz, rx, ry, rz, lonSegs = 10, latSegs = 5) {
  if (!collector || rx <= 1e-4 || ry <= 1e-4 || rz <= 1e-4) return;
  const rings = [];
  for (let lat = 1; lat < latSegs; lat++) {
    const phi = (lat / latSegs) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const ring = [];
    for (let lon = 0; lon < lonSegs; lon++) {
      const theta = (lon / lonSegs) * Math.PI * 2;
      ring.push([
        cx + rx * sinP * Math.cos(theta),
        cy + ry * cosP,
        cz + rz * sinP * Math.sin(theta),
      ]);
    }
    rings.push(ring);
  }
  const north = [cx, cy + ry, cz];
  const south = [cx, cy - ry, cz];

  // Top cap
  const topRing = rings[0];
  for (let i = 0; i < lonSegs; i++) {
    const j = (i + 1) % lonSegs;
    const mid = [
      (north[0] + topRing[i][0] + topRing[j][0]) / 3 - cx,
      (north[1] + topRing[i][1] + topRing[j][1]) / 3 - cy,
      (north[2] + topRing[i][2] + topRing[j][2]) / 3 - cz,
    ];
    collector.pushTri(north, topRing[j], topRing[i], mid);
  }
  // Middle bands
  for (let r = 0; r < rings.length - 1; r++) {
    const curr = rings[r];
    const next = rings[r + 1];
    for (let i = 0; i < lonSegs; i++) {
      const j = (i + 1) % lonSegs;
      const mid = [
        (curr[i][0] + curr[j][0] + next[i][0] + next[j][0]) * 0.25 - cx,
        (curr[i][1] + curr[j][1] + next[i][1] + next[j][1]) * 0.25 - cy,
        (curr[i][2] + curr[j][2] + next[i][2] + next[j][2]) * 0.25 - cz,
      ];
      collector.pushQuad(curr[i], curr[j], next[j], next[i], mid);
    }
  }
  // Bottom cap
  const botRing = rings[rings.length - 1];
  for (let i = 0; i < lonSegs; i++) {
    const j = (i + 1) % lonSegs;
    const mid = [
      (south[0] + botRing[i][0] + botRing[j][0]) / 3 - cx,
      (south[1] + botRing[i][1] + botRing[j][1]) / 3 - cy,
      (south[2] + botRing[i][2] + botRing[j][2]) / 3 - cz,
    ];
    collector.pushTri(south, botRing[i], botRing[j], mid);
  }
}

/**
 * 100% 实心中式重檐/单檐歇山飞檐琉璃瓦屋顶（含正脊、双鸱吻、垂脊戗脊与四角小脊兽）。
 * - 局部 +X 为进深方向（殿堂前后轴），局部 +Z 为面阔方向（屋脊沿局部 Z 轴延展，正立面朝 -X 面向柳江！）。
 *   可通过 opts.ridgeAlong='x' 切换为屋脊沿局部 X 轴。
 */
export function pushClassicalHallRoof(buckets, cx, cz, eaveW, eaveD, eaveY, roofH, yaw = 0, opts = {}) {
  const tileKey = opts.tileMat || 'myGlazedOrange';
  const ridgeKey = opts.ridgeMat || 'ybGold';
  const accentKey = opts.accentMat || 'dmRidgeRed';
  const gableKey = opts.gableMat || 'ybWallCream';
  const tileCol = buckets.get(tileKey);
  const ridgeCol = buckets.get(ridgeKey);
  const accentCol = buckets.get(accentKey);
  const gableCol = buckets.get(gableKey);

  const ridgeAlongZ = opts.ridgeAlong !== 'x';
  const cornerLift = Number.isFinite(opts.cornerLift) ? opts.cornerLift : 0.72;
  const cornerFlare = Number.isFinite(opts.cornerFlare) ? opts.cornerFlare : 0.45;
  const thickness = Number.isFinite(opts.thickness) ? opts.thickness : 0.24;

  // 收口形成歇山正脊顶平台
  const topW = ridgeAlongZ ? Math.max(0.45, eaveW * 0.14) : Math.max(1.2, eaveW * 0.56);
  const topD = ridgeAlongZ ? Math.max(1.2, eaveD * 0.58) : Math.max(0.45, eaveD * 0.14);

  // 1) 主体 100% 实心双面翘角飞檐瓦顶
  pushSolidUpturnedRoof(tileCol, cx, cz, eaveW, eaveD, eaveY, topW, topD, roofH, yaw, {
    cornerLift,
    cornerFlare,
    thickness,
    sides: 4,
    curveSteps: 4,
    edgeSubdiv: 4,
    curvePower: 1.42,
    capTop: true,
    ridgeCollector: ridgeCol,
    ridgeSize: opts.ridgeSize ?? 0.22,
  });

  const F = makeLocalFrame(cx, cz, yaw);
  const ridgeTopY = eaveY + roofH + thickness;
  const rBeamH = opts.ridgeBeamH ?? 0.42;
  const rBeamW = opts.ridgeBeamW ?? 0.30;

  // 2) 歇山山花小立面封板（在屋脊两端强化歇山顶轮廓）
  const gableH = roofH * 0.42;
  if (ridgeAlongZ) {
    F.box(gableCol, 0, ridgeTopY - gableH * 0.52, 0, topW * 0.85, gableH * 0.72, topD * 0.92);
    // 实心金脊正梁
    F.box(ridgeCol, 0, ridgeTopY + rBeamH * 0.5, 0, rBeamW, rBeamH, topD + 0.55);
    F.box(accentCol, 0, ridgeTopY + rBeamH + 0.08, 0, rBeamW * 0.65, 0.16, topD + 0.35);
    // 两端立体大鸱吻（Chiwen 龙尾脊饰）
    const chiwenZ = topD * 0.5 + 0.12;
    for (const sgn of [-1, 1]) {
      F.box(ridgeCol, 0, ridgeTopY + rBeamH + 0.34, sgn * chiwenZ, 0.36, 0.72, 0.52);
      F.box(accentCol, 0, ridgeTopY + rBeamH + 0.72, sgn * (chiwenZ + 0.14), 0.24, 0.32, 0.36);
      F.box(ridgeCol, 0, ridgeTopY + rBeamH + 0.90, sgn * (chiwenZ - 0.06), 0.18, 0.24, 0.26);
    }
    // 正脊中央火焰宝珠
    F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.14, 0, 0.24, 0.18, 0.22, 8);
    F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.36, 0, 0.20, 0.03, 0.44, 8);
  } else {
    F.box(gableCol, 0, ridgeTopY - gableH * 0.52, 0, topW * 0.92, gableH * 0.72, topD * 0.85);
    F.box(ridgeCol, 0, ridgeTopY + rBeamH * 0.5, 0, topW + 0.55, rBeamH, rBeamW);
    F.box(accentCol, 0, ridgeTopY + rBeamH + 0.08, 0, topW + 0.35, 0.16, rBeamW * 0.65);
    const chiwenX = topW * 0.5 + 0.12;
    for (const sgn of [-1, 1]) {
      F.box(ridgeCol, sgn * chiwenX, ridgeTopY + rBeamH + 0.34, 0, 0.52, 0.72, 0.36);
      F.box(accentCol, sgn * (chiwenX + 0.14), ridgeTopY + rBeamH + 0.72, 0, 0.36, 0.32, 0.24);
      F.box(ridgeCol, sgn * (chiwenX - 0.06), ridgeTopY + rBeamH + 0.90, 0, 0.26, 0.24, 0.18);
    }
    F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.14, 0, 0.24, 0.18, 0.22, 8);
    F.cyl(ridgeCol, 0, ridgeTopY + rBeamH + 0.36, 0, 0.20, 0.03, 0.44, 8);
  }

  // 3) 四角飞檐翘端小脊兽（仙人走兽点缀）
  if (opts.addCornerBeasts !== false) {
    const cX = eaveW * 0.5 + cornerFlare * 0.72;
    const cZ = eaveD * 0.5 + cornerFlare * 0.72;
    const cY = eaveY + cornerLift + thickness + 0.12;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        F.box(ridgeCol, sx * cX * 0.96, cY + 0.12, sz * cZ * 0.96, 0.20, 0.28, 0.20);
        F.box(ridgeCol, sx * cX * 0.89, cY + 0.26, sz * cZ * 0.89, 0.15, 0.22, 0.15);
      }
    }
  }
}

/**
 * 在殿堂/长廊屋檐下方压入 100% 实心青绿彩画额枋与一圈立体斗拱托架（Dougong Frieze）。
 */
export function pushDougongFrieze(buckets, frame, w, d, topY, opts = {}) {
  const blueCol = buckets.get(opts.blueMat || 'ybPlaqueBlue');
  const greenCol = buckets.get(opts.greenMat || 'fqRailingGreen');
  const redCol = buckets.get(opts.redMat || 'fqPortalAccentRed');
  const goldCol = buckets.get(opts.goldMat || 'ybGold');

  const friezeH = opts.friezeH ?? 0.56;
  const bracketStep = opts.bracketStep ?? 1.65;
  const proj = opts.projection ?? 0.26;

  // 1) 蓝底额枋主梁 + 绿底平板枋 + 顶部挑檐桁
  frame.box(blueCol, 0, topY - friezeH * 0.65, 0, w + 0.16, friezeH * 0.52, d + 0.16);
  frame.box(greenCol, 0, topY - friezeH * 0.24, 0, w + 0.34, friezeH * 0.34, d + 0.34);
  frame.box(redCol, 0, topY - 0.05, 0, w + 0.52, 0.14, d + 0.52);

  // 2) 四周等距立体斗拱（每朵由坐斗 + 翘昂 + 拱帽三件实心体构成）
  const emitBracket = (lx, lz, nx, nz) => {
    const by = topY - friezeH * 0.30;
    frame.box(redCol, lx + nx * proj * 0.35, by, lz + nz * proj * 0.35, 0.22, 0.22, 0.22);
    frame.box(goldCol, lx + nx * proj * 0.72, by + 0.14, lz + nz * proj * 0.72, 0.28, 0.14, 0.28);
  };

  const hw = w * 0.5;
  const hd = d * 0.5;
  const nZ = Math.max(2, Math.floor(d / bracketStep));
  for (let i = 0; i <= nZ; i++) {
    const lz = -hd + 0.5 + (i / nZ) * Math.max(0.2, d - 1.0);
    emitBracket(-hw, lz, -1, 0);
    emitBracket(hw, lz, 1, 0);
  }
  const nX = Math.max(2, Math.floor(w / bracketStep));
  for (let i = 1; i < nX; i++) {
    const lx = -hw + (i / nX) * w;
    emitBracket(lx, -hd, 0, -1);
    emitBracket(lx, hd, 0, 1);
  }
}

/**
 * 100% 实心圆柱（含方形/八角石柱础 + 朱红柱身 + 柱头箍环）。
 */
export function pushTempleColumn(buckets, frame, lx, baseY, lz, height, opts = {}) {
  const stoneCol = buckets.get(opts.baseMat || 'ybStoneLight');
  const colCol = buckets.get(opts.colMat || 'fqPortalAccentRed');
  const goldCol = buckets.get(opts.ringMat || 'ybGold');
  const r = opts.radius ?? 0.22;
  const plinthH = opts.plinthH ?? 0.32;

  // 方形地栿石 + 八角柱础鼓墩
  frame.box(stoneCol, lx, baseY + plinthH * 0.32, lz, r * 2.9, plinthH * 0.64, r * 2.9);
  frame.cyl(stoneCol, lx, baseY + plinthH * 0.62, lz, r * 1.38, r * 1.15, plinthH * 0.45, 8);
  // 圆柱主体（略带传统收分）
  const shaftY0 = baseY + plinthH * 0.95;
  const shaftH = Math.max(0.3, height - plinthH * 0.95);
  frame.cyl(colCol, lx, shaftY0, lz, r, r * 0.92, shaftH, 10);
  // 顶部金色/彩绘柱箍
  if (opts.goldCollar !== false) {
    frame.cyl(goldCol, lx, baseY + height - 0.26, lz, r * 1.08, r * 1.08, 0.14, 10);
  }
}

/**
 * 100% 实心传统石狮雕像（三层须弥座 + 蹲狮躯干、前足、鬃毛狮头与绣球）。
 */
export function pushStoneLion(buckets, frame, lx, baseY, lz, facingDirX = -1, scale = 1.0) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const s = scale;
  const dir = facingDirX >= 0 ? 1 : -1;

  // 1) 三级须弥座石墩
  frame.box(stoneWarm, lx, baseY + 0.14 * s, lz, 1.38 * s, 0.28 * s, 1.08 * s);
  frame.box(stoneLight, lx, baseY + 0.56 * s, lz, 1.12 * s, 0.60 * s, 0.86 * s);
  frame.box(stoneLight, lx, baseY + 0.94 * s, lz, 1.24 * s, 0.18 * s, 0.96 * s);

  const y0 = baseY + 1.03 * s;
  // 2) 蹲踞后躯与雄健胸膛
  frame.box(stoneLight, lx - dir * 0.16 * s, y0 + 0.28 * s, lz, 0.56 * s, 0.54 * s, 0.54 * s);
  frame.box(stoneLight, lx + dir * 0.14 * s, y0 + 0.44 * s, lz, 0.48 * s, 0.68 * s, 0.56 * s);
  // 前立双腿
  for (const sz of [-0.17, 0.17]) {
    frame.cyl(stoneLight, lx + dir * 0.34 * s, y0, lz + sz * s, 0.11 * s, 0.09 * s, 0.58 * s, 7);
  }
  // 3) 昂首狮头 + 卷毛鬣鬃 + 足下绣球
  const [hx, hz] = frame.xz(lx + dir * 0.24 * s, lz);
  pushFacetedEllipsoid(stoneLight, hx, y0 + 0.92 * s, hz, 0.28 * s, 0.27 * s, 0.28 * s, 8, 5);
  frame.box(stoneLight, lx + dir * 0.42 * s, y0 + 0.86 * s, lz, 0.20 * s, 0.18 * s, 0.24 * s);
  const [bx, bz] = frame.xz(lx + dir * 0.40 * s, lz + 0.18 * s);
  pushFacetedEllipsoid(stoneWarm, bx, y0 + 0.14 * s, bz, 0.14 * s, 0.14 * s, 0.14 * s, 7, 4);
}
