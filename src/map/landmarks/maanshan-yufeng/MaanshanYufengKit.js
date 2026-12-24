import { PLINTH_BOUNDS, clipPolygonToRect } from '../../MapBounds.js';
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
  makeLocalFrame,
  pushBatteredBrickBox,
} from '../dongmen-gate/DongmenKit.js';

/**
 * 阶段 4.5「马鞍山 × 鱼峰山精雕（马鞍山竖井电梯与悬挑玻璃观景台 × 盘山道古亭 × 歌仙广场与小龙潭双红亭 × 立鱼峰绝壁与索道）」
 * Clean-Slate 共享基准、小龙潭实测水域环、全域保护道路守卫与 100% 实心多面喀斯特岩块工具库（MaanshanYufengKit.js）
 *
 * - 坐标系与 public/data/geometry.json 完全一致（+X 东，+Z 南，+Y 上，单位：米）。
 * - 完整 re-export YaobuKit / DongmenKit 全部实心 3D 原语；
 * - 提供与 TerrainAndRiverLayer.js L649-654 100% 一致的小龙潭水面高程解析器 `resolveMaanshanYufengDatums`；
 * - 动态抽取 `X ∈ [-1050, 50], Z ∈ [1180, 1720]` 内全部 Stage-1 道路（含马鞍山盘山道 road#896、鱼峰路、屏山大道、乐群路、柳石路、公园园路）；
 * - 提供 100% 实心封闭多面喀斯特石灰岩岩块/峰柱/礁石底座原语 `pushKarstRock`。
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
  makeLocalFrame,
  pushBatteredBrickBox,
};

/** 鱼峰山公园小龙潭精确 26 顶点水域岸线环（实测 geometry.json `waters[7].rings[0]`） */
export const XIAOLONGTAN_RING = Object.freeze([
  Object.freeze([-730.2, 1466.4]),
  Object.freeze([-728.0, 1446.1]),
  Object.freeze([-722.6, 1435.4]),
  Object.freeze([-718.2, 1433.0]),
  Object.freeze([-712.8, 1433.0]),
  Object.freeze([-707.3, 1437.7]),
  Object.freeze([-699.7, 1437.7]),
  Object.freeze([-697.6, 1435.4]),
  Object.freeze([-692.1, 1422.2]),
  Object.freeze([-687.8, 1417.4]),
  Object.freeze([-676.9, 1410.3]),
  Object.freeze([-672.5, 1409.1]),
  Object.freeze([-654.0, 1410.2]),
  Object.freeze([-648.6, 1413.8]),
  Object.freeze([-641.0, 1425.8]),
  Object.freeze([-639.9, 1440.1]),
  Object.freeze([-641.0, 1449.7]),
  Object.freeze([-647.5, 1462.8]),
  Object.freeze([-652.9, 1467.6]),
  Object.freeze([-661.6, 1472.4]),
  Object.freeze([-690.8, 1483.6]),
  Object.freeze([-715.0, 1495.1]),
  Object.freeze([-719.3, 1495.1]),
  Object.freeze([-723.7, 1493.9]),
  Object.freeze([-728.0, 1487.9]),
  Object.freeze([-730.2, 1479.6]),
]);

/** 马鞍山 × 鱼峰山保护道路抽取包围盒 */
export const MY_PROTECTED_ROAD_BOUNDS = Object.freeze({
  minX: -1050,
  maxX: 50,
  minZ: 1180,
  maxZ: 1720,
});

/** 默认基准快照（与 public/data/geometry.json 实测一致，仅作无 mapCtx 时兜底） */
export const MAANSHAN_YUFENG_DEFAULT_DATUMS = Object.freeze({
  xiaolongtanWaterY: -0.44000125,
  xiaolongtanRimY: -0.20000125,
  xiaolongtanWalkY: -0.08000125,
  gexianPlazaY: -0.40,
  maanshanPeakPos: Object.freeze([-280, 1440]),
  maanshanPeakY: 177.8,
  liyufengPeakPos: Object.freeze([-800, 1480]),
  liyufengBaseY: 29.6,
  waterY: -5.0,
});

function computeRoadHalfWidth(width, kind) {
  const w = Number.isFinite(width) && width > 0 ? width : 4.0;
  const baseHalf = w * 0.5;
  switch (kind) {
    case 'motorway':
    case 'primary':
      return baseHalf + 1.8;
    case 'secondary':
      return baseHalf + 1.4;
    case 'residential':
      return baseHalf + 1.0;
    case 'service':
      return baseHalf + 0.6;
    case 'footway':
      return baseHalf + 0.45;
    default:
      return baseHalf + 0.8;
  }
}

function finalizeRoadEntry(id, roadIndex, name, kind, width, rawPoints) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const points = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const x = p[0];
    const z = p[1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    points.push(Object.freeze([x, z]));
  }
  return Object.freeze({
    id,
    roadIndex,
    name: name || `road#${roadIndex}`,
    kind: kind || 'unknown',
    roadWidth: Number.isFinite(width) ? width : 4.0,
    halfWidth: computeRoadHalfWidth(width, kind),
    minX,
    maxX,
    minZ,
    maxZ,
    points: Object.freeze(points),
  });
}

/**
 * 静态兜底核心保护道路列表（含马鞍山盘山道 road#896、鱼峰路、屏山大道、乐群路、柳石路）。
 * 正式构建请使用 `buildMyProtectedRoads(geometryData)` 或 `datums.protectedRoads` 以涵盖包围盒内全部 61 条实测道路。
 */
export const MY_PROTECTED_ROADS = Object.freeze([
  finalizeRoadEntry('road-896', 896, '马鞍山盘山道（road#896）', 'footway', 2.8, [
    [-422.9, 1257.2], [-418.3, 1283.3], [-429.7, 1290.6], [-446.0, 1298.3],
    [-500.2, 1312.1], [-515.7, 1321.4], [-521.4, 1340.4], [-517.3, 1355.7],
    [-491.4, 1386.4], [-488.7, 1394.9], [-472.7, 1387.3], [-450.6, 1392.2],
    [-449.0, 1401.4], [-436.8, 1402.5], [-430.8, 1423.2], [-431.3, 1439.2],
    [-413.9, 1444.7], [-386.7, 1459.9], [-368.2, 1464.5], [-354.3, 1477.9],
    [-345.6, 1475.1], [-341.5, 1461.8], [-337.4, 1453.9], [-320.6, 1468.1],
    [-308.6, 1470.0], [-277.9, 1464.8], [-255.0, 1453.4], [-246.8, 1442.8],
    [-263.7, 1439.8], [-268.9, 1441.9], [-285.7, 1438.4], [-314.3, 1444.7],
    [-329.0, 1438.9], [-324.9, 1419.1], [-320.0, 1406.6], [-305.9, 1394.9],
    [-302.3, 1385.6], [-285.5, 1376.4], [-258.3, 1370.7], [-239.2, 1356.8],
    [-221.3, 1339.4], [-260.2, 1324.1], [-259.1, 1317.6], [-246.0, 1312.4],
    [-242.5, 1302.3], [-230.5, 1291.2], [-223.7, 1281.9], [-237.6, 1285.2],
    [-248.2, 1283.0], [-238.7, 1276.0], [-210.4, 1274.3], [-200.3, 1269.4],
    [-196.5, 1265.3], [-199.5, 1247.9], [-195.2, 1234.0],
  ]),
  finalizeRoadEntry('road-5', 5, '鱼峰路（road#5）', 'secondary', 7.3, [
    [-881.7, 1502.6], [-865.9, 1453.6], [-850.6, 1425.9],
    [-829.8, 1400.8], [-796.9, 1379.5], [-764.3, 1360.6],
  ]),
  finalizeRoadEntry('road-67', 67, '鱼峰路（road#67）', 'secondary', 10.6, [
    [-764.3, 1360.6], [-753.3, 1354.2], [-747.5, 1347.4],
    [-740.6, 1333.7], [-704.7, 1227.7],
  ]),
  finalizeRoadEntry('road-1326', 1326, '鱼峰路（road#1326）', 'secondary', 7.3, [
    [-714.6, 1226.0], [-729.7, 1277.8], [-751.2, 1343.7], [-759.7, 1352.4],
    [-797.6, 1373.7], [-831.8, 1396.3], [-855.8, 1423.5], [-871.4, 1453.4],
    [-877.4, 1473.7], [-881.7, 1502.6],
  ]),
  finalizeRoadEntry('road-52', 52, '屏山大道（road#52）', 'primary', 7.3, [
    [-457.9, 1208.6], [-204.1, 1187.5],
  ]),
  finalizeRoadEntry('road-1915', 1915, '屏山大道（road#1915）', 'primary', 7.3, [
    [-205.4, 1174.1], [-419.1, 1190.0], [-519.4, 1196.1],
    [-590.5, 1202.3], [-664.6, 1205.9],
  ]),
  finalizeRoadEntry('road-239', 239, '乐群路（road#239）', 'residential', 6.0, [
    [-782.2, 1591.6], [-782.0, 1583.2], [-775.7, 1569.7], [-746.7, 1548.4],
    [-642.8, 1495.7], [-569.9, 1637.3], [-546.5, 1657.5], [-533.5, 1660.2],
    [-516.9, 1660.2], [-486.9, 1656.4], [-436.7, 1642.7], [-391.9, 1635.2],
    [-367.1, 1632.4], [-339.9, 1633.2], [-268.4, 1639.2], [-231.5, 1644.2],
    [-195.0, 1644.2], [-153.2, 1626.6], [13.4, 1504.0], [63.8, 1457.2],
    [120.7, 1400.1], [167.0, 1344.2], [179.5, 1324.6],
  ]),
  finalizeRoadEntry('road-1150', 1150, '柳石路（road#1150）', 'secondary', 7.3, [
    [-782.2, 1591.6], [-764.1, 1617.8], [-749.7, 1632.3], [-727.1, 1662.4],
    [-606.3, 1888.2], [-520.2, 2045.0], [-461.1, 2156.9], [-443.2, 2185.6],
  ]),
]);

let _cachedDynamicRoads = null;

/**
 * 动态从 `geometryData.roads` 抽取所有落入或穿过 `X ∈ [-1050, 50], Z ∈ [1180, 1720]` 的全部 Stage-1 道路，
 * 用于对马鞍山盘山道 `road#896`、鱼峰路、屏山大道、乐群路、柳石路及公园全部园路执行 0 侵入保护。
 *
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {{ minX: number, maxX: number, minZ: number, maxZ: number }} [bounds=MY_PROTECTED_ROAD_BOUNDS]
 * @returns {ReadonlyArray<{
 *   id: string,
 *   roadIndex: number,
 *   name: string,
 *   kind: string,
 *   roadWidth: number,
 *   halfWidth: number,
 *   minX: number,
 *   maxX: number,
 *   minZ: number,
 *   maxZ: number,
 *   points: ReadonlyArray<Readonly<[number, number]>>
 * }>}
 */
export function buildMyProtectedRoads(geometryData, bounds = MY_PROTECTED_ROAD_BOUNDS) {
  const srcRoads = geometryData && Array.isArray(geometryData.roads) ? geometryData.roads : null;
  if (!srcRoads || srcRoads.length === 0) {
    return MY_PROTECTED_ROADS;
  }

  const minX = Number.isFinite(bounds?.minX) ? bounds.minX : MY_PROTECTED_ROAD_BOUNDS.minX;
  const maxX = Number.isFinite(bounds?.maxX) ? bounds.maxX : MY_PROTECTED_ROAD_BOUNDS.maxX;
  const minZ = Number.isFinite(bounds?.minZ) ? bounds.minZ : MY_PROTECTED_ROAD_BOUNDS.minZ;
  const maxZ = Number.isFinite(bounds?.maxZ) ? bounds.maxZ : MY_PROTECTED_ROAD_BOUNDS.maxZ;

  const out = [];
  for (let idx = 0; idx < srcRoads.length; idx++) {
    const r = srcRoads[idx];
    const pts = r && (Array.isArray(r.path) ? r.path : Array.isArray(r.points) ? r.points : null);
    if (!pts || pts.length < 2) continue;

    let intersects = false;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if (p[0] >= minX && p[0] <= maxX && p[1] >= minZ && p[1] <= maxZ) {
        intersects = true;
        break;
      }
      if (i > 0) {
        const prev = pts[i - 1];
        if (prev && Number.isFinite(prev[0]) && Number.isFinite(prev[1])) {
          if (
            Math.max(prev[0], p[0]) >= minX &&
            Math.min(prev[0], p[0]) <= maxX &&
            Math.max(prev[1], p[1]) >= minZ &&
            Math.min(prev[1], p[1]) <= maxZ
          ) {
            intersects = true;
            break;
          }
        }
      }
    }
    if (!intersects) continue;

    const label = r.name ? `${r.name}（road#${idx}）` : `road#${idx}`;
    const entry = finalizeRoadEntry(`road-${idx}`, idx, label, r.kind, r.width, pts);
    if (entry.points.length >= 2) {
      out.push(entry);
    }
  }

  const frozen = Object.freeze(out.length > 0 ? out : MY_PROTECTED_ROADS);
  if (bounds === MY_PROTECTED_ROAD_BOUNDS) {
    _cachedDynamicRoads = frozen;
  }
  return frozen;
}

/**
 * 查询二维点 (x, z) 是否落入马鞍山 × 鱼峰山保护道路净空内。
 * 命中时返回 `{ id, roadIndex, name, kind, halfWidth, dist }`，安全时返回 `null`。
 *
 * 兼容两种调用形式：
 * - `checkMyProtectedRoad(x, z, roads, extraMargin = 0, excludeIds = [])`
 * - `checkMyProtectedRoad(x, z, extraMargin)`（自动使用动态缓存道路或静态兜底道路）
 *
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {Array | number | null} [roads] `buildMyProtectedRoads` 返回数组（可省略）
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string|number> | Set<string|number>} [excludeIds=[]] 例外豁免的道路 id 或 roadIndex
 */
export function checkMyProtectedRoad(x, z, roads = null, extraMargin = 0, excludeIds = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;

  let roadList = roads;
  let margin = extraMargin;
  let excludes = excludeIds;

  if (typeof roads === 'number') {
    excludes = Array.isArray(extraMargin) || extraMargin instanceof Set ? extraMargin : [];
    margin = roads;
    roadList = _cachedDynamicRoads || MY_PROTECTED_ROADS;
  } else if (!Array.isArray(roadList)) {
    roadList = _cachedDynamicRoads || MY_PROTECTED_ROADS;
  }

  const effMargin = Number.isFinite(margin) ? margin : 0;
  const hasExclude =
    excludes instanceof Set
      ? excludes.size > 0
      : Array.isArray(excludes) && excludes.length > 0;

  for (let i = 0; i < roadList.length; i++) {
    const road = roadList[i];
    if (!road || !road.points || road.points.length < 2) continue;

    if (hasExclude) {
      const excluded =
        excludes instanceof Set
          ? excludes.has(road.id) || excludes.has(road.roadIndex)
          : excludes.includes(road.id) || excludes.includes(road.roadIndex);
      if (excluded) continue;
    }

    const threshold = road.halfWidth + effMargin;
    if (threshold <= 0) continue;

    // 快速 AABB 剪枝
    if (
      Number.isFinite(road.minX) &&
      (x < road.minX - threshold ||
        x > road.maxX + threshold ||
        z < road.minZ - threshold ||
        z > road.maxZ + threshold)
    ) {
      continue;
    }

    const dist = distToPolyline2D(x, z, road.points);
    if (dist < threshold) {
      return {
        id: road.id,
        roadIndex: road.roadIndex,
        name: road.name,
        kind: road.kind,
        halfWidth: road.halfWidth,
        dist,
      };
    }
  }

  return null;
}

/**
 * 布尔便捷守卫：判断二维点 (x, z) 是否侵入马鞍山 × 鱼峰山保护道路净空。
 * @param {number} x 世界 X
 * @param {number} z 世界 Z
 * @param {Array | number | null} [roads] `buildMyProtectedRoads` 返回数组（可省略）
 * @param {number} [extraMargin=0] 额外安全外扩距离（米）
 * @param {Array<string|number> | Set<string|number>} [excludeIds=[]] 例外豁免的道路 id 或 roadIndex
 * @returns {boolean}
 */
export function isInMyProtectedRoad(x, z, roads = null, extraMargin = 0, excludeIds = []) {
  return checkMyProtectedRoad(x, z, roads, extraMargin, excludeIds) !== null;
}

/**
 * 动态读取地形与水系上下文，生成马鞍山 × 鱼峰山 4 大子区 100% 同步的统一标高与保护路网字典。
 * - `xiaolongtanWaterY` 严格复用 `TerrainAndRiverLayer.js` L649-654 完全一致的算法：
 *   对 `waters[7]` 裁切环全部边缘点采样地形取最小高程 `minEdgeH`，再取 `Math.max(w.level, minEdgeH + 0.06)`。
 *
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 */
export function resolveMaanshanYufengDatums(geometryData, mapCtx) {
  const sampleGround = (x, z, fallback = -0.5) => {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return fallback;
  };

  const sampleNormal = (x, z, eps = 10) => {
    if (mapCtx && typeof mapCtx.sampleNormal === 'function') {
      return mapCtx.sampleNormal(x, z, eps);
    }
    return [0, 1, 0];
  };

  const bounds = (mapCtx && mapCtx.bounds) || PLINTH_BOUNDS;
  const w7 =
    geometryData && Array.isArray(geometryData.waters) && geometryData.waters.length > 7
      ? geometryData.waters[7]
      : null;
  const rawRing =
    w7 && w7.rings && w7.rings[0] && w7.rings[0].length >= 3 ? w7.rings[0] : XIAOLONGTAN_RING;
  const clippedRing = clipPolygonToRect(rawRing, bounds);

  // 与 TerrainAndRiverLayer.js L649-654 100% 一致的小龙潭池面高程计算
  let minEdgeH = Infinity;
  for (const [px, pz] of clippedRing) {
    const h = sampleGround(px, pz);
    if (h < minEdgeH) minEdgeH = h;
  }
  if (!Number.isFinite(minEdgeH)) {
    minEdgeH = -0.5;
  }
  const wLevel = w7 && typeof w7.level === 'number' ? w7.level : -1;
  const xiaolongtanWaterY =
    typeof wLevel === 'number' ? Math.max(wLevel, minEdgeH + 0.06) : minEdgeH + 0.06;

  const xiaolongtanRimY = xiaolongtanWaterY + 0.24;
  const xiaolongtanWalkY = xiaolongtanWaterY + 0.36;
  const gexianPlazaY = -0.40;

  const maanshanPeakPos = [-280, 1440];
  const maanshanPeakY = sampleGround(
    maanshanPeakPos[0],
    maanshanPeakPos[1],
    MAANSHAN_YUFENG_DEFAULT_DATUMS.maanshanPeakY
  );

  const liyufengPeakPos = [-800, 1480];
  const liyufengBaseY = sampleGround(
    liyufengPeakPos[0],
    liyufengPeakPos[1],
    MAANSHAN_YUFENG_DEFAULT_DATUMS.liyufengBaseY
  );

  const waterY =
    mapCtx && Number.isFinite(mapCtx.waterY)
      ? mapCtx.waterY
      : MAANSHAN_YUFENG_DEFAULT_DATUMS.waterY;

  const protectedRoads = buildMyProtectedRoads(geometryData);

  return {
    xiaolongtanWaterY,
    xiaolongtanRimY,
    xiaolongtanWalkY,
    xiaolongtanMinEdgeH: minEdgeH,
    xiaolongtanRing: clippedRing,
    gexianPlazaY,
    maanshanPeakPos,
    maanshanPeakY,
    liyufengPeakPos,
    liyufengBaseY,
    waterY,
    protectedRoads,
    sampleGround,
    sampleNormal,
    sampleRingElevationRange: (ring) => sampleRingElevationRange(ring, mapCtx),
    checkProtectedRoad: (x, z, extraMargin = 0, excludeIds = []) =>
      checkMyProtectedRoad(x, z, protectedRoads, extraMargin, excludeIds),
    isInProtectedRoad: (x, z, extraMargin = 0, excludeIds = []) =>
      isInMyProtectedRoad(x, z, protectedRoads, extraMargin, excludeIds),
  };
}

function createSeededRandom(seed = 1) {
  let s = (Math.floor(Math.abs(Number.isFinite(seed) ? seed : 1) * 100003) ^ 0x9e3779b9) >>> 0;
  if (s === 0) s = 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 构建 100% 实心水密、全朝外法线的多面喀斯特石灰岩岩块/孤峰柱/礁石底座原语。
 * - 适用于马鞍山山顶怪石、立鱼峰绝壁峰柱、小龙潭刘三姐像礁石底座；
 * - 底部在 `y = baseY` 处完全封口贴地（零底面透空），侧面按沉积层理与多面棱脊分段收束，
 *   顶部依 `opts.topFlatness` 自动在陡峭剑锋（默认 `0.16`）与平顶礁石台座（如 `0.65~0.85`）之间平滑过渡；
 * - 严格 CCW 拓扑绕序保证所有侧面、顶盖与底盖法线 100% 朝外，零背面剔除透空与零 NaN。
 *
 * @param {object} collector createCollector() 返回值
 * @param {number} cx 岩块底部中心 X
 * @param {number} baseY 岩块底面标高 Y（平底完全封闭）
 * @param {number} cz 岩块底部中心 Z
 * @param {number} rx 沿局部 X 基准半径（米）
 * @param {number} ry 岩块净高（米）
 * @param {number} rz 沿局部 Z 基准半径（米）
 * @param {number} [seed=1] 确定性形态随机种子
 * @param {object} [opts={}] {
 *   slices?: number (9),          // 周向多面棱数
 *   stacks?: number (5),          // 垂向沉积层阶数
 *   jaggedness?: number (0.24),   // 喀斯特棱脊凹凸幅度 [0..0.42]
 *   topFlatness?: number (0.16),  // 顶部平坦度（0=陡峭喀斯特尖峰，0.7=雕像平顶礁石台）
 *   strata?: number (0.12),       // 石灰岩水平层理阶梯感 [0..0.24]
 *   lean?: number (0.10),         // 上部天然微倾偏移比例 [0..0.28]
 *   yaw?: number                  // 可选绕 Y 轴偏航角（弧度）
 * }
 */
export function pushKarstRock(collector, cx, baseY, cz, rx, ry, rz, seed = 1, opts = {}) {
  if (
    !collector ||
    !Number.isFinite(cx) ||
    !Number.isFinite(baseY) ||
    !Number.isFinite(cz) ||
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    !Number.isFinite(rz) ||
    rx <= 0.02 ||
    ry <= 0.02 ||
    rz <= 0.02
  ) {
    return;
  }

  const rand = createSeededRandom(seed);
  const slices = Math.max(5, Math.min(24, Math.floor(opts.slices ?? 9)));
  const stacks = Math.max(3, Math.min(12, Math.floor(opts.stacks ?? 5)));
  const jaggedness = Math.max(0, Math.min(0.42, Number.isFinite(opts.jaggedness) ? opts.jaggedness : 0.24));
  const topFlatness = Math.max(0, Math.min(0.92, Number.isFinite(opts.topFlatness) ? opts.topFlatness : 0.16));
  const strata = Math.max(0, Math.min(0.24, Number.isFinite(opts.strata) ? opts.strata : 0.12));
  const lean = Math.max(0, Math.min(0.28, Number.isFinite(opts.lean) ? opts.lean : 0.10));
  const yaw = Number.isFinite(opts.yaw) ? opts.yaw : rand() * Math.PI * 2;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toWorld = (lx, ly, lz) => [
    cx + lx * cosY + lz * sinY,
    ly,
    cz - lx * sinY + lz * cosY,
  ];

  // 随机谐波相位与喀斯特斜向偏移，使每块岩石轮廓独立且极具地质节理感
  const phase2 = rand() * Math.PI * 2;
  const phase3 = rand() * Math.PI * 2;
  const phase5 = rand() * Math.PI * 2;
  const leanAngle = rand() * Math.PI * 2;
  const leanMaxX = Math.cos(leanAngle) * rx * lean;
  const leanMaxZ = Math.sin(leanAngle) * rz * lean;
  const ridgeTiltAngle = rand() * Math.PI * 2;

  // 为每条纵向棱分配轻微不等角间距，避免机械对称圆锥感
  const rawAngleWeights = [];
  let sumW = 0;
  for (let i = 0; i < slices; i++) {
    const w = 0.78 + rand() * 0.44;
    rawAngleWeights.push(w);
    sumW += w;
  }
  const thetas = [];
  let accAngle = 0;
  for (let i = 0; i < slices; i++) {
    // 负角递增在 Three.js (+X 东, +Z 南) 为 +Y 俯视严格 CCW
    thetas.push(-accAngle);
    accAngle += (rawAngleWeights[i] / sumW) * Math.PI * 2;
  }

  // 每层水平沉积层理微阶缩放与每点微小随机抖动
  const stackStrataScale = [];
  for (let s = 0; s <= stacks; s++) {
    if (s === 0) {
      stackStrataScale.push(1.0);
    } else if (s === stacks) {
      stackStrataScale.push(1.0);
    } else {
      // 模拟石灰岩水平沉积岩层微突/微凹
      const stepWave = Math.sin(s * 2.35 + phase3) * strata;
      stackStrataScale.push(1.0 + stepWave);
    }
  }

  // 逐层构建闭合多边形环（共 stacks + 1 层）
  const rings = [];
  for (let s = 0; s <= stacks; s++) {
    const v = s / stacks;
    // 轮廓包络：底部厚实扎根，中段陡直微收，顶部依 topFlatness 收为尖脊或宽平礁台
    const domeProfile = Math.pow(Math.max(0.03, 1 - Math.pow(v, 1.95)), 0.46);
    const pedestalProfile = 1.0 - v * (0.28 + (1 - topFlatness) * 0.22);
    let rProfile = domeProfile * (1 - topFlatness) + pedestalProfile * topFlatness;
    if (s === 0) {
      rProfile = 1.0;
    } else if (s === stacks) {
      rProfile = Math.max(0.16, topFlatness * 0.78 + (1 - topFlatness) * 0.22);
    }

    const offsetX = leanMaxX * Math.pow(v, 1.35);
    const offsetZ = leanMaxZ * Math.pow(v, 1.35);
    const layerYBase =
      s === 0
        ? baseY
        : s === stacks
          ? baseY + ry * (topFlatness >= 0.45 ? 1.0 : 0.87 + topFlatness * 0.22)
          : baseY + ry * Math.pow(v, 0.96);

    const ring = [];
    for (let i = 0; i < slices; i++) {
      const th = thetas[i];
      // 纵向喀斯特溶蚀凹槽与棱脊谐波
      const flute =
        0.50 * Math.cos(2 * th + phase2) +
        0.32 * Math.cos(3 * th + phase3 + v * 0.9) +
        0.18 * Math.cos(5 * th + phase5 - v * 0.7);
      const localNoise = (rand() - 0.5) * 0.36;
      const radialScale = Math.max(
        0.48,
        (1.0 + (flute * 0.72 + localNoise * 0.28) * jaggedness) * stackStrataScale[s]
      );

      const lx = offsetX + Math.cos(th) * rx * rProfile * radialScale;
      const lz = offsetZ + Math.sin(th) * rz * rProfile * radialScale;

      let ly = layerYBase;
      if (s > 0 && s < stacks) {
        const yJitter = (rand() - 0.5) * (ry / stacks) * 0.26 * (1 - topFlatness * 0.5);
        ly = Math.max(baseY + ry * 0.05, Math.min(baseY + ry * 0.95, layerYBase + yJitter));
      } else if (s === stacks && topFlatness < 0.45) {
        // 陡峭峰顶环随主脊方位略微倾斜起伏，呈现天然刀削岩冠
        const tilt = Math.cos(th - ridgeTiltAngle) * ry * 0.065 * (1 - topFlatness);
        ly = Math.max(baseY + ry * 0.72, Math.min(baseY + ry * 0.985, layerYBase + tilt));
      }

      ring.push(toWorld(lx, ly, lz));
    }
    rings.push(ring);
  }

  // 1) 侧面多面棱墙（严格 CCW 绕序，交替对角剖分增强喀斯特折面立体感）
  for (let s = 0; s < stacks; s++) {
    const rBot = rings[s];
    const rTop = rings[s + 1];
    for (let i = 0; i < slices; i++) {
      const j = (i + 1) % slices;
      const a = rBot[i];
      const b = rBot[j];
      const c = rTop[j];
      const d = rTop[i];
      if (((s + i) & 1) === 0) {
        collector.pushTri(a, b, c);
        collector.pushTri(a, c, d);
      } else {
        collector.pushTri(a, b, d);
        collector.pushTri(b, c, d);
      }
    }
  }

  // 2) 顶面实心封盖（朝 +Y）
  const topRing = rings[stacks];
  const topApex = toWorld(leanMaxX, baseY + ry, leanMaxZ);
  for (let i = 0; i < slices; i++) {
    const j = (i + 1) % slices;
    collector.pushTri(topApex, topRing[i], topRing[j]);
  }

  // 3) 底面实心封盖（严格位于 baseY，朝 -Y，彻底杜绝仰视穿底）
  const botRing = rings[0];
  const botCenter = toWorld(0, baseY, 0);
  for (let i = 0; i < slices; i++) {
    const j = (i + 1) % slices;
    collector.pushTri(botCenter, botRing[j], botRing[i], [0, -1, 0]);
  }
}
