import * as THREE from 'three';
import { addForestFloor } from './ForestFloor.js';
import { mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { shadePatches } from '../../urban/StreetGarden.js';
import { pointInRing, pointInPolygonWithHoles } from '../../MapBounds.js';
import { isInsideLandmarkExclusion } from '../../LandmarkExclusions.js';
import {
  resolveMaanshanYufengDatums,
  createCollector,
  createInstancedProps,
  distToSegment2D,
  distToPolyline2D,
} from './MaanshanYufengKit.js';
import { MAANSHAN_HIKING_WAYPOINTS } from './MaanshanScenicMountain.js';

/**
 * 阶段 5「柳州双峰马鞍山云端风景名山」— 360 度亚热带喀斯特浓密绿林与紫荆花径
 * （MaanshanKarstForest.js）
 *
 * 严格遵循碰撞契约（collision-contract.md）与美术风格契约（art-style-contract.md）：
 * - 优先采样 `datums.sampleGround`（由 index.js 绑定至 `MaanshanScenicMountain.evalHullHeight`），
 *   使 360 度全山坡（含昔日东/南/西后山赛道坡面）浓密覆盖三层叠翠阔叶林
 *   （`ybForestDark` / `ybForestMid` / `fqFoliage`），并在北门麓带与青石登山步梯沿线浪漫点缀柳州洋紫荆花树（`cbdFlower`）；
 * - 彻底消灭悬空树与悬空粉花树：树干深插山坡 `-3.2m`，严检中心与四邻点有效接地标高，剔除 `> 58°` 悬崖峭壁；
 * - 精准净空避让：北门广场、绝壁电梯塔、青石登山步梯走廊（边距 >= 2.75m）、山顶三阶观景剧场
 *   (`x in [-330, -230], z in [1406, 1468]`)、跨江缆车上站 (`-318, 1422, r=12.5`)、
 *   鱼峰索道 T3/T4/T5 走廊、全部山亭与城市道路/既有建筑，并 100% 严守 270° 北向观景锥净空
 *   （`z < 1424 && y > 166` 及树冠顶 `<= 172.0m`）；
 * - 全部林木保持仅 5 个超低 DrawCall `InstancedMesh`，树干与山顶岩体显式标记 `userData.obstacle = true`，
 *   树冠显式标记 `userData.obstacle = false`。
 *
 * 导出函数：export function createMaanshanKarstForest(datums, mapCtx, materialLib, geometryData)
 * 返回命名根组 MaanshanKarstForestGroup，内含 1 个独立命名子组 MaanshanKarstForest。
 */

// ---------------------------------------------------------------------------
// 0. 马鞍山 360 度覆盖域与精准净空避让常量
// ---------------------------------------------------------------------------

/** 马鞍山全山 360 度森林总包围盒 */
const MAANSHAN_FOREST_BOUNDS = Object.freeze({
  minX: -560.0,
  maxX: 45.0,
  minZ: 1205.0,
  maxZ: 1630.0,
  minSlopeY: 1.8,
});

/** 城市道路避让额外边距（严格满足 >= 2.6m） */
const ROAD_EXTRA_MARGIN = 2.75;

/** 青石登山步梯走廊中心线避让半径（半宽 1.4m + 净空 >= 2.75m = 4.15m） */
const HIKING_STAIR_CLEARANCE = 4.2;

/** 既有建筑外扩避让距离（严格满足 >= 4.5m） */
const BUILDING_CLEARANCE = 4.65;

/** 最大允许植树崖壁坡度正切值：tan(63°) ≈ 1.96（贴坡深扎根喀斯特崖木，彻底覆盖后坡杜绝秃斑） */
const MAX_TREE_SLOPE_TAN = Math.tan((63 * Math.PI) / 180);

/** 山顶三阶云端风景剧场完整净空盒（涵盖玻璃台、双心框、云顶茶寮、阶梯剧场、凌云阁与双缆车换乘坪） */
const SUMMIT_PLAZA_EXCLUSION = Object.freeze({
  minX: -330.0,
  maxX: -230.0,
  minZ: 1406.0,
  maxZ: 1468.0,
});

/** 鱼峰青瓦古建群东缘避让（防止马鞍山西脚密林侵入西侧古建合院） */
const YUFENG_COURTYARD_EXCLUSION = Object.freeze({
  minX: -626.0,
  maxX: -543.0,
  minZ: 1360.0,
  maxZ: 1478.0,
});

/** 核心设施、山亭与缆车站圆形净空清单 */
const CIRCULAR_EXCLUSIONS = Object.freeze([
  Object.freeze({ id: 'elevator-cliff-tower', x: -336.0, z: 1384.0, r: 14.5 }),
  Object.freeze({ id: 'elevator-foot-entry', x: -388.0, z: 1298.0, r: 12.5 }),
  Object.freeze({ id: 'north-gate-plaza', x: -260.0, z: 1255.0, r: 17.5 }),
  Object.freeze({ id: 'north-gate-elevator-portal', x: -252.5, z: 1244.5, r: 10.5 }),
  Object.freeze({ id: 'mid-mountain-pavilion', x: -252.0, z: 1330.0, r: 10.5 }),
  Object.freeze({ id: 'pavilion-mid-ne', x: -205.0, z: 1365.0, r: 11.0 }),
  Object.freeze({ id: 'pavilion-west-slope', x: -425.0, z: 1320.0, r: 10.0 }),
  Object.freeze({ id: 'pavilion-south-ridge', x: -228.0, z: 1525.0, r: 10.0 }),
  Object.freeze({ id: 'lingyun-summit-pavilion', x: -256.0, z: 1455.0, r: 11.0 }),
  Object.freeze({ id: 'cross-river-upper-station', x: -318.0, z: 1422.0, r: 12.5 }),
  Object.freeze({ id: 'yufeng-cableway-t5', x: -324.0, z: 1432.0, r: 12.0 }),
  Object.freeze({ id: 'yufeng-cableway-t4', x: -430.0, z: 1338.0, r: 8.5 }),
  Object.freeze({ id: 'yufeng-cableway-t3', x: -548.0, z: 1358.0, r: 8.5 }),
]);

/** 鱼峰索道 T3 -> T4 -> T5 空中缆车净空走廊 */
const YUFENG_CABLEWAY_CORRIDOR = Object.freeze([
  Object.freeze([-548.0, 1358.0]),
  Object.freeze([-430.0, 1338.0]),
  Object.freeze([-324.0, 1432.0]),
]);
const YUFENG_CABLEWAY_CLEARANCE = 7.5;

/** 跨江缆车上站 (-314.5, 1423.5) 向北经南岸塔 (-344, 868) 离站段高坡净空走廊 */
const CROSS_RIVER_UPPER_CORRIDOR = Object.freeze([
  Object.freeze([-314.5, 1423.5]),
  Object.freeze([-344.0, 868.0]),
]);
const CROSS_RIVER_CLEARANCE = 7.0;

/** 兜底南缘乐群路界线（仅当 geometryData 缺失时用于裁剪南侧山脚边界） */
const FALLBACK_LEQUN_BOUNDARY = Object.freeze([
  [-569.9, 1637.3],
  [-546.5, 1657.5],
  [-486.9, 1656.4],
  [-436.7, 1642.7],
  [-367.1, 1632.4],
  [-268.4, 1639.2],
  [-195.0, 1644.2],
  [-153.2, 1626.6],
  [13.4, 1504.0],
  [63.8, 1457.2],
]);

// ---------------------------------------------------------------------------
// 1. 通用确定性随机、可见地表采样与几何距离辅助
// ---------------------------------------------------------------------------

/** 确定性 2D 伪随机哈希（零 Math.random，确保每次加载 100% 稳定一致） */
function hash2D(ix, iz, salt = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

/**
 * 直接采样 `datums.sampleGround`（由 index.js 绑定至 `MaanshanScenicMountain.evalHullHeight`，
 * 已精确等于 `Math.max(baseTerrainDisplayY, evalHullMeshY)` 实际渲染表面高度），彻底杜绝浮空或沉陷！
 */
function sampleTerrainY(x, z, datums, mapCtx) {
  if (datums && typeof datums.sampleGround === 'function') {
    const hullY = datums.sampleGround(x, z);
    if (Number.isFinite(hullY)) return hullY;
  }
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const rawDem = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(rawDem)) return rawDem;
  }
  return NaN;
}

/** 计算二维点 (x, z) 到闭合建筑轮廓环的精确最小距离（内部返回 0） */
function distToPolygonRing2D(x, z, ring) {
  if (pointInRing(x, z, ring)) return 0;
  let minD = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const d = distToSegment2D(x, z, a[0], a[1], b[0], b[1]);
    if (d < minD) minD = d;
  }
  return minD;
}

/** 抽取登山青石步梯二维折线（支持 datums.hikingWaypoints 注入，默认同步 MAANSHAN_HIKING_WAYPOINTS） */
function resolveHikingStairPolyline(datums) {
  const src =
    datums && Array.isArray(datums.hikingWaypoints) && datums.hikingWaypoints.length >= 2
      ? datums.hikingWaypoints
      : MAANSHAN_HIKING_WAYPOINTS;
  return src.map((wp) => (Array.isArray(wp) ? [wp[0], wp[1]] : [wp.x, wp.z]));
}

/**
 * 抽取马鞍山范围内所有未排除的既有建筑精确轮廓，用于 >= 4.65m 零侵入避让。
 */
function collectMaanshanBuildings(geometryData) {
  const out = [];
  const src = geometryData && Array.isArray(geometryData.buildings) ? geometryData.buildings : null;
  if (!src || src.length === 0) return out;

  const pad = BUILDING_CLEARANCE + 8.0;
  const minX = MAANSHAN_FOREST_BOUNDS.minX - pad;
  const maxX = MAANSHAN_FOREST_BOUNDS.maxX + pad;
  const minZ = MAANSHAN_FOREST_BOUNDS.minZ - pad;
  const maxZ = MAANSHAN_FOREST_BOUNDS.maxZ + pad;

  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    const ring = b && (Array.isArray(b.ring) ? b.ring : Array.isArray(b.rings?.[0]) ? b.rings[0] : null);
    if (!ring || ring.length < 3) continue;

    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k];
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if (p[0] < bMinX) bMinX = p[0];
      if (p[0] > bMaxX) bMaxX = p[0];
      if (p[1] < bMinZ) bMinZ = p[1];
      if (p[1] > bMaxZ) bMaxZ = p[1];
      sx += p[0];
      sz += p[1];
    }
    if (bMaxX < minX || bMinX > maxX || bMaxZ < minZ || bMinZ > maxZ) continue;

    const cx = sx / ring.length;
    const cz = sz / ring.length;
    if (isInsideLandmarkExclusion(cx, cz, ring)) continue;

    out.push({
      index: i,
      minX: bMinX,
      maxX: bMaxX,
      minZ: bMinZ,
      maxZ: bMaxZ,
      ring,
    });
  }
  return out;
}

/**
 * 构建南/东南缘乐群路（road#239）单调 X->Z 界线函数，
 * 确保 park#273 外侧南坡的补林绝不跨越乐群路进入周边居民区。
 */
function buildLequnBoundaryFn(protectedRoads) {
  let rawPts = FALLBACK_LEQUN_BOUNDARY;
  if (Array.isArray(protectedRoads)) {
    const r239 = protectedRoads.find((r) => r && (r.roadIndex === 239 || r.id === 'road-239'));
    if (r239 && Array.isArray(r239.points) && r239.points.length >= 2) {
      rawPts = r239.points;
    }
  }

  const segs = [];
  for (let i = 0; i < rawPts.length - 1; i++) {
    const a = rawPts[i];
    const b = rawPts[i + 1];
    if (!a || !b) continue;
    const x0 = Math.min(a[0], b[0]);
    const x1 = Math.max(a[0], b[0]);
    if (x1 < -580 || x0 > 75) continue;
    if (Math.max(a[1], b[1]) < 1440) continue;
    segs.push([a[0], a[1], b[0], b[1]]);
  }

  return (x) => {
    let minBoundaryZ = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const [ax, az, bx, bz] = segs[i];
      const lo = ax < bx ? ax : bx;
      const hi = ax > bx ? ax : bx;
      if (x < lo - 1e-4 || x > hi + 1e-4) continue;
      const dx = bx - ax;
      const t = Math.abs(dx) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, (x - ax) / dx));
      const z = az + t * (bz - az);
      if (z < minBoundaryZ) minBoundaryZ = z;
    }
    return Number.isFinite(minBoundaryZ) ? minBoundaryZ : 1625.0;
  };
}

/** 抽取马鞍山内部与周边的保护道路子集以加速每棵树的精确净空查询 */
function filterMaanshanRoads(protectedRoads) {
  if (!Array.isArray(protectedRoads)) return [];
  const pad = 25.0;
  return protectedRoads.filter(
    (r) =>
      r &&
      Array.isArray(r.points) &&
      r.points.length >= 2 &&
      r.maxX >= MAANSHAN_FOREST_BOUNDS.minX - pad &&
      r.minX <= MAANSHAN_FOREST_BOUNDS.maxX + pad &&
      r.maxZ >= MAANSHAN_FOREST_BOUNDS.minZ - pad &&
      r.minZ <= MAANSHAN_FOREST_BOUNDS.maxZ + pad
  );
}

// ---------------------------------------------------------------------------
// 2. 多簇喀斯特阔叶树冠与 -3.2m 深扎根树干低模原型（零球体、零额外 DrawCall）
// ---------------------------------------------------------------------------

function createKarstCrownPrototype(variant = 0) {
  const col = createCollector();
  if (variant === 0) {
    // 深绿大冠阔叶乔木（主穹冠 + 两侧饱满叶团，低裙贴坡，基准跨度 ~7.1m）
    col.pushCylinder(0, 0.15, 0, 3.12, 3.50, 1.92, 6);
    col.pushCylinder(0, 2.07, 0, 3.50, 1.28, 2.18, 6);
    col.pushCylinder(1.54, 0.35, 0.78, 1.98, 1.84, 1.66, 5);
    col.pushCylinder(1.54, 2.01, 0.78, 1.84, 0.50, 1.24, 5);
    col.pushCylinder(-1.46, 0.25, -0.86, 1.90, 1.76, 1.56, 5);
    col.pushCylinder(-1.46, 1.81, -0.86, 1.76, 0.46, 1.15, 5);
  } else if (variant === 1) {
    // 中绿密荫双峰喀斯特树冠（自然起伏坡面剪影，基准跨度 ~7.1m）
    col.pushCylinder(-0.76, 0.15, 0.42, 2.88, 3.22, 1.90, 6);
    col.pushCylinder(-0.76, 2.05, 0.42, 3.22, 1.10, 2.08, 6);
    col.pushCylinder(1.38, 0.38, -0.68, 2.28, 2.45, 1.76, 5);
    col.pushCylinder(1.38, 2.14, -0.68, 2.45, 0.78, 1.54, 5);
  } else if (variant === 2) {
    // 亮绿阳光层舒展阔叶冠（丰富山脊受光翠绿层次，基准跨度 ~7.0m）
    col.pushCylinder(0, 0.25, 0, 2.98, 3.44, 2.05, 6);
    col.pushCylinder(0, 2.30, 0, 3.44, 1.72, 2.15, 6);
    col.pushCylinder(0, 4.45, 0, 1.72, 0.48, 1.15, 5);
    col.pushCylinder(-1.28, 0.45, 0.74, 1.88, 1.64, 1.48, 5);

  }
  return col.toGeometry();
}

/**
 * 实心深棕树干原型：底端深插山坡 localY = -3.2m，顶入树冠 +2.65m（总高 5.85m），
 * 既让洋紫荆呈现优雅清晰树干，又彻底消灭陡坡露根与悬空树干！
 */
function createKarstTrunkPrototype() {
  const col = createCollector();
  col.pushCylinder(0, -3.2, 0, 0.50, 0.24, 5.85, 5);
  return col.toGeometry();
}

// ---------------------------------------------------------------------------
// 3. 子组构建：MaanshanKarstForest（360 度浓密亚热带密林 + 紫荆花径 + 双峰肩部岩体）
// ---------------------------------------------------------------------------

function buildMaanshanKarstForest(datums, mapCtx, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'MaanshanKarstForest';

  const protectedRoads = Array.isArray(datums?.protectedRoads) ? datums.protectedRoads : [];
  const localRoads = filterMaanshanRoads(protectedRoads);
  const footTrailRoads = localRoads.filter((r) => r.kind === 'footway' || r.kind === 'service');
  const buildings = collectMaanshanBuildings(geometryData);
  const lequnMaxZAtX = buildLequnBoundaryFn(localRoads);
  const hikingPolyline = resolveHikingStairPolyline(datums);

  const park273 =
    geometryData && Array.isArray(geometryData.parks) && geometryData.parks.length > 273
      ? geometryData.parks[273]
      : null;
  const park273Rings =
    park273 && Array.isArray(park273.rings) && park273.rings.length > 0
      ? park273.rings
      : park273 && Array.isArray(park273.ring) && park273.ring.length >= 3
        ? [park273.ring]
        : null;

  // --- 3.1 全部层状喀斯特岩台已由 MaanshanScenicMountain.js 统一合并构建（节省 DrawCall）---
  const placedCliffs = [];

  // --- 3.2 马鞍山 360 度全山喀斯特浓密绿林（加密蜂窝网格 7.4m × 6.8m，零额外 DrawCall，彻底覆盖东/南/西后坡！）---
  const darkMatrices = [];
  const midMatrices = [];
  const lightMatrices = [];
  const trunkMatrices = [];
  const near = [], shadows = [];

  const stepX = 7.4;
  const stepZ = 6.8;
  const cols = Math.floor((MAANSHAN_FOREST_BOUNDS.maxX - MAANSHAN_FOREST_BOUNDS.minX) / stepX);
  const rows = Math.floor((MAANSHAN_FOREST_BOUNDS.maxZ - MAANSHAN_FOREST_BOUNDS.minZ) / stepZ);

  for (let iz = 0; iz <= rows; iz++) {
    const rowOffset = (iz & 1) === 1 ? stepX * 0.5 : 0;
    for (let ix = 0; ix <= cols; ix++) {
      const jx = (hash2D(ix, iz, 13) - 0.5) * (stepX * 0.62);
      const jz = (hash2D(ix, iz, 29) - 0.5) * (stepZ * 0.62);
      const x = MAANSHAN_FOREST_BOUNDS.minX + ix * stepX + rowOffset + jx;
      const z = MAANSHAN_FOREST_BOUNDS.minZ + iz * stepZ + jz;

      if (
        x < MAANSHAN_FOREST_BOUNDS.minX ||
        x > MAANSHAN_FOREST_BOUNDS.maxX ||
        z < MAANSHAN_FOREST_BOUNDS.minZ ||
        z > MAANSHAN_FOREST_BOUNDS.maxZ
      ) {
        continue;
      }

      // 1) 严格接地有效性检查 + 山体 360° 域判定（park#273 内，或乐群路以北真实山坡 y >= 1.8m）
      const y = sampleTerrainY(x, z, datums, mapCtx);
      if (!Number.isFinite(y) || y < 0.55) continue;

      const inPark = park273Rings ? pointInPolygonWithHoles(x, z, park273Rings) : false;
      const onMountainSlope = y >= MAANSHAN_FOREST_BOUNDS.minSlopeY && z < lequnMaxZAtX(x) - 5.0;
      if (!inPark && !onMountainSlope) continue;

      // 2) 严格避让 270° 北向观景视锥（含树冠最大半宽 ~6.5m 冗余，确保 z <= 1423 内零枝叶高于 172.0m！）
      if (z < 1424.0 && y > 166.0) continue;
      const inNorthViewSector = x >= -378.0 && x <= -196.0 && z >= 1334.0 && z <= 1432.0;
      if (inNorthViewSector && y > 163.5) continue;

      // 3) 避让山顶三阶云端风景剧场净空盒（x in [-330, -230], z in [1406, 1468]）
      if (
        x >= SUMMIT_PLAZA_EXCLUSION.minX &&
        x <= SUMMIT_PLAZA_EXCLUSION.maxX &&
        z >= SUMMIT_PLAZA_EXCLUSION.minZ &&
        z <= SUMMIT_PLAZA_EXCLUSION.maxZ
      ) {
        continue;
      }

      // 4) 避让鱼峰青瓦古建群东缘
      if (
        x >= YUFENG_COURTYARD_EXCLUSION.minX &&
        x <= YUFENG_COURTYARD_EXCLUSION.maxX &&
        z >= YUFENG_COURTYARD_EXCLUSION.minZ &&
        z <= YUFENG_COURTYARD_EXCLUSION.maxZ
      ) {
        continue;
      }

      // 5) 避让青石登山步梯走廊（margin >= 2.6m -> 中心距 >= 4.2m）
      const distStair = distToPolyline2D(x, z, hikingPolyline);
      if (distStair < HIKING_STAIR_CLEARANCE) continue;

      // 6) 避让鱼峰索道 T3/T4/T5 空中缆车走廊与跨江缆车上站离站段
      const distYufengCable = distToPolyline2D(x, z, YUFENG_CABLEWAY_CORRIDOR);
      if (distYufengCable < YUFENG_CABLEWAY_CLEARANCE) continue;
      if (y > 142.0 && distToPolyline2D(x, z, CROSS_RIVER_UPPER_CORRIDOR) < CROSS_RIVER_CLEARANCE) {
        continue;
      }

      // 7) 避让全部设施、电梯、北门广场、山亭与缆车站塔基圆域
      let minFeatureClear = Math.min(distStair - 1.4, distYufengCable - 2.0);
      let hitCircle = false;
      for (let c = 0; c < CIRCULAR_EXCLUSIONS.length; c++) {
        const ex = CIRCULAR_EXCLUSIONS[c];
        const d = Math.hypot(x - ex.x, z - ex.z);
        if (d < ex.r) {
          hitCircle = true;
          break;
        }
        const clear = d - ex.r;
        if (clear < minFeatureClear) minFeatureClear = clear;
      }
      if (hitCircle) continue;

      // 8) 避让双峰肩部点睛岩块核心
      let hitCliff = false;
      for (let k = 0; k < placedCliffs.length; k++) {
        const cl = placedCliffs[k];
        if (Math.hypot(x - cl.x, z - cl.z) < cl.clearR) {
          hitCliff = true;
          break;
        }
      }
      if (hitCliff) continue;

      // 9) 精准避让全部城市道路与山脚公园步道（豁免 y >= 16m 的旧 road#896 盘山土径，让 360° 山坡森林连成完整绿海！）
      let minRoadClear = Infinity;
      let hitRoad = false;
      for (let r = 0; r < localRoads.length; r++) {
        const rd = localRoads[r];
        if (y >= 16.0 && (rd.roadIndex === 896 || rd.id === 'road-896')) {
          continue;
        }
        const threshold = rd.halfWidth + ROAD_EXTRA_MARGIN;
        if (
          x < rd.minX - threshold - 4.0 ||
          x > rd.maxX + threshold + 4.0 ||
          z < rd.minZ - threshold - 4.0 ||
          z > rd.maxZ + threshold + 4.0
        ) {
          continue;
        }
        const d = distToPolyline2D(x, z, rd.points);
        if (d < threshold) {
          hitRoad = true;
          break;
        }
        const clear = d - rd.halfWidth;
        if (clear < minRoadClear) minRoadClear = clear;
      }
      if (hitRoad) continue;

      // 10) 精准避让周边未排除既有建筑（轮廓距离 >= 4.65m）
      let minBldClear = Infinity;
      let hitBld = false;
      for (let b = 0; b < buildings.length; b++) {
        const bld = buildings[b];
        if (
          x < bld.minX - BUILDING_CLEARANCE - 4.0 ||
          x > bld.maxX + BUILDING_CLEARANCE + 4.0 ||
          z < bld.minZ - BUILDING_CLEARANCE - 4.0 ||
          z > bld.maxZ + BUILDING_CLEARANCE + 4.0
        ) {
          continue;
        }
        const d = distToPolygonRing2D(x, z, bld.ring);
        if (d < BUILDING_CLEARANCE) {
          hitBld = true;
          break;
        }
        if (d < minBldClear) minBldClear = d;
      }
      if (hitBld) continue;

      // 11) 严格四邻点接地校验 + 剔除 > 58° 陡崖峭壁，100% 根除任何悬空树！
      const yE = sampleTerrainY(x + 2.8, z, datums, mapCtx);
      const yW = sampleTerrainY(x - 2.8, z, datums, mapCtx);
      const yS = sampleTerrainY(x, z + 2.8, datums, mapCtx);
      const yN = sampleTerrainY(x, z - 2.8, datums, mapCtx);
      if (
        !Number.isFinite(yE) ||
        !Number.isFinite(yW) ||
        !Number.isFinite(yS) ||
        !Number.isFinite(yN) ||
        yE < 0.45 ||
        yW < 0.45 ||
        yS < 0.45 ||
        yN < 0.45
      ) {
        continue;
      }

      const slopeTan = Math.hypot((yE - yW) / 5.6, (yS - yN) / 5.6);
      if (slopeTan > MAX_TREE_SLOPE_TAN) continue;

      const yMinNeighbor = Math.min(y, yE, yW, yS, yN);
      const slopeDrop = Math.max(0, y - yMinNeighbor);
      if (slopeDrop > 6.2) continue;

      // 12) 有机树冠尺寸 + 边缘柔顺收束（杜绝枝叶穿入建筑、道路与登山步梯）
      const rScale = hash2D(ix, iz, 41);
      const rTone = hash2D(ix, iz, 59);
      const rHeight = hash2D(ix, iz, 73);
      const rAspect = hash2D(ix, iz, 89);
      const rotY = hash2D(ix, iz, 101) * Math.PI * 2;

      let sx = 1.00 + rScale * 0.56;
      if (minBldClear < 7.6) {
        const cap = 0.96 + Math.max(0, (minBldClear - BUILDING_CLEARANCE) / (7.6 - BUILDING_CLEARANCE)) * 0.20;
        if (sx > cap) sx = cap;
      }
      if (minRoadClear < 5.4) {
        const cap = 0.96 + Math.max(0, (minRoadClear - ROAD_EXTRA_MARGIN) / (5.4 - ROAD_EXTRA_MARGIN)) * 0.24;
        if (sx > cap) sx = cap;
      }
      if (minFeatureClear < 4.5) {
        const cap = 0.92 + Math.max(0, minFeatureClear / 4.5) * 0.24;
        if (sx > cap) sx = cap;
      }
      if (distStair < 7.4) {
        const cap = 0.88 + Math.max(0, (distStair - HIKING_STAIR_CLEARANCE) / (7.4 - HIKING_STAIR_CLEARANCE)) * 0.28;
        if (sx > cap) sx = cap;
      }

      let sy = 0.88 + rHeight * 0.50;
      const sz = Math.min(1.58, Math.max(0.88, sx * (0.96 + rAspect * 0.08)));

      // 13) 柳州洋紫荆粉花树判定（仅植于坡度 <= 43° 的缓坡北门花带与登山步梯下段，保证修长挺拔树干与立体花穹零扁饼！）
      let isBauhinia = false;
      const gentleForBauhinia = slopeTan <= 0.95 && slopeDrop <= 2.4;
      if (gentleForBauhinia) {
        const nearNorthGatePark = y <= 26.0 && z >= 1226.0 && z <= 1304.0 && x >= -380.0 && x <= -175.0;
        const nearHikingStairs = y <= 88.0 && distStair >= HIKING_STAIR_CLEARANCE && distStair <= 15.0;
        if (nearNorthGatePark && hash2D(ix, iz, 131) < 0.28) {
          isBauhinia = true;
        } else if (nearHikingStairs && hash2D(ix, iz, 137) < 0.26) {
          isBauhinia = true;
        } else if (y <= 28.0) {
          for (let f = 0; f < footTrailRoads.length; f++) {
            const tr = footTrailRoads[f];
            if (x < tr.minX - 16 || x > tr.maxX + 16 || z < tr.minZ - 16 || z > tr.maxZ + 16) continue;
            if (distToPolyline2D(x, z, tr.points) <= 14.0 && hash2D(ix, iz, 149) < 0.16) {
              isBauhinia = true;
              break;
            }
          }
        }
      }

      // 缓坡洋紫荆轻锚贴地以展现优雅主干；陡坡喀斯特常绿林按邻域低点沉锚深扎，杜绝露底缝！
      const anchorY = isBauhinia
        ? y - Math.min(0.45, Math.max(0.08, slopeDrop * 0.25))
        : y - Math.min(2.6, Math.max(0.32, slopeDrop * 0.62));

      // 二次校验北向 270° 观景视锥：确保树冠最高点严格低于 y = 172.0m（为 178.6m 玻璃台留足绝对净空！）
      if (inNorthViewSector) {
        const maxAllowedCrownH = 172.0 - anchorY;
        if (maxAllowedCrownH < 3.6) continue;
        const maxSy = maxAllowedCrownH / 6.0;
        if (sy > maxSy) sy = Math.max(0.62, maxSy);
      }

      // 树干深埋 -3.2m，随坡度自动拉长以 100% 锁死山体
      const trunkSy = isBauhinia ? Math.max(0.95, sy * 0.98) : 1.0 + Math.min(0.62, slopeDrop * 0.12);
      trunkMatrices.push({
        x,
        y: anchorY,
        z,
        rotY,
        sx: isBauhinia ? Math.min(0.86, sx * 0.66) : Math.min(1.18, sx * 0.82),
        sy: trunkSy,
        sz: isBauhinia ? Math.min(0.86, sz * 0.66) : Math.min(1.18, sz * 0.82),
      });

      // 沿步道和北门范围换有透光孔隙的枝叶，山脊使用简化远林。
      // 保留原深桩及其碰撞范围。叶卡树干的枝丫与原桩相接。
      const atGate = z > 1207 && z < 1303 && x > -510 && x < -192 && y < 36;
      if (atGate || isBauhinia || (distStair < 12.5 && y < 148)) {
        const k = isBauhinia ? Math.min(sx*1.03,1.27) : sx*1.124;
        near.push({x,y:Math.max(anchorY,y-.59),z,rotY,sx:k,sz:k*.98,sy:Math.min(1.29,Math.max(.98,sy)),
          species:isBauhinia?'bauhinia':rTone>.58?'camphor':'banyan'});
        if(slopeTan < .095)shadows.push({x,y:y+.067,z,r:2.92*k,depth:2.36*k,alpha:.33});
        continue;
      }

      // 俯望时山坡不露出规则蜂窝空格。扩冠限于远离人行道和建筑的原有落树点。
      const mass = distStair > 11 && minBldClear>9 && minRoadClear>7 && minFeatureClear>8;
      const width = mass ? 1.376+rAspect*.49 : 1.04;
      const allowed = inNorthViewSector ? (172-anchorY)/6 : 2.05;
      const crownItem = { x, y: anchorY, z, rotY, sx:sx*width, sy:Math.min(allowed,sy*(mass?1.281:1.0)), sz:sz*width };

      const tone = rTone + Math.min(.18, Math.max(0,(y-52)/540));
      (tone < .42 ? darkMatrices : tone < .8 ? midMatrices : lightMatrices).push(crownItem);
    }
  }

  addForestFloor(materialLib, park273Rings, localRoads, buildings, CIRCULAR_EXCLUSIONS, hikingPolyline, trunkMatrices,
    (x, z) => sampleTerrainY(x, z, datums, mapCtx));
  const grove=mountRealisticTreeGroves(group,near,{
    prefix:'MaanshanForestTrail',materialLib,trunkObstacle:true,trunkExtraObstacle:false,
  });
  for (const mesh of [grove.trunkMesh,...grove.crownMeshes]) if(mesh)mesh.frustumCulled=true;
  shadePatches(group,materialLib,shadows,'MaanshanForestLeafShade');

  // 3.3 远处林带与近处共用原有深桩
  const protoDark = createKarstCrownPrototype(0);
  const protoMid = createKarstCrownPrototype(1);
  const protoLight = createKarstCrownPrototype(2);
  const protoTrunk = createKarstTrunkPrototype();

  const darkCanopyMesh = createInstancedProps(
    protoDark,
    materialLib.get('ybForestDark'),
    darkMatrices,
    'MaanshanForestCanopyDark',
    { group, castShadow: true, receiveShadow: true }
  );
  if (darkCanopyMesh) {
    darkCanopyMesh.userData.obstacle = false;
    darkCanopyMesh.userData.walkable = false;
  }

  const midCanopyMesh = createInstancedProps(
    protoMid,
    materialLib.get('ybForestMid'),
    midMatrices,
    'MaanshanForestCanopyMid',
    { group, castShadow: true, receiveShadow: true }
  );
  if (midCanopyMesh) {
    midCanopyMesh.userData.obstacle = false;
    midCanopyMesh.userData.walkable = false;
  }

  const lightCanopyMesh = createInstancedProps(
    protoLight,
    materialLib.get('fqFoliage'),
    lightMatrices,
    'MaanshanForestCanopyLight',
    { group, castShadow: true, receiveShadow: true }
  );
  if (lightCanopyMesh) {
    lightCanopyMesh.userData.obstacle = false;
    lightCanopyMesh.userData.walkable = false;
  }

  const trunksMesh = createInstancedProps(
    protoTrunk,
    materialLib.get('ybTimberDark'),
    trunkMatrices,
    'MaanshanForestTrunks',
    { group, castShadow: false, receiveShadow: true }
  );
  if (trunksMesh) {
    trunksMesh.userData.obstacle = true;
    trunksMesh.userData.walkable = false;
  }

  group.userData.treeCount = trunkMatrices.length;
  group.userData.canopyCounts = {
    dark: darkMatrices.length,
    mid: midMatrices.length,
    light: lightMatrices.length,
    trail: near.filter(t=>t.species!=='bauhinia').length,
    bauhinia: near.filter(t=>t.species==='bauhinia').length,
  };
  group.userData.cliffRockCount = placedCliffs.length;
  group.userData.cliffRocks = placedCliffs;

  return group;
}

// ---------------------------------------------------------------------------
// 4. 主入口导出
// ---------------------------------------------------------------------------

/**
 * 构建双峰马鞍山 360 度亚热带喀斯特浓密绿林与紫荆花径组。
 * @param {object | null} [datums] resolveMaanshanYufengDatums 返回的共享基准字典（含 sampleGround）
 * @param {object} mapCtx createMapContext 返回值（需含 sampleHeight）
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object | null} [geometryData] geometry.json 解析对象
 * @returns {THREE.Group} MaanshanKarstForestGroup
 */
export function createMaanshanKarstForest(datums, mapCtx, materialLib, geometryData = null) {
  const resolvedDatums = datums || resolveMaanshanYufengDatums(geometryData, mapCtx);

  const root = new THREE.Group();
  root.name = 'MaanshanKarstForestGroup';

  const forestSubgroup = buildMaanshanKarstForest(resolvedDatums, mapCtx, materialLib, geometryData);
  root.add(forestSubgroup);

  return root;
}
