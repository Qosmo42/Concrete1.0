import { pointInRing } from '../map/MapBounds.js';
import { isInsideLandmarkExclusion } from '../map/LandmarkExclusions.js';

/**
 * 露天空地探测（OpenSpaceMapper）—— 100% 纯 CPU 空间栅格探测（零 GPU 渲染 / 零 readPixels 管线停顿）
 *
 * 按 2m/格在纯 CPU 上基于地形高度、江面/内湖水体、路网与高架足迹（roadShared）、
 * 建筑轮廓（collision / guard / geometryData / renderedBuildingsForNightLights）、
 * 小区围墙及精雕地标排斥区生成空地净距图，彻底消除原正交双遍渲染 + 同步 Float32 readPixels 造成的百毫秒掉帧。
 *
 * 返回结构完全兼容 StreetChunkStreamer 既有接口：
 * { x0, z0, n, res, size, margin, clearAt(x, z), surfYAt(x, z), isOpen(x, z), distToCover(x, z) }
 */

const BLDG_CELL = 40;
const POND_CELL = 40;
// 采样空地时绝不触发 MeshObstacleGrid.ensureChunkReady 同步光栅化，防止进块冻帧
const OBSTACLE_QUERY_OPTS = Object.freeze({ allowSyncFlush: false });

function cellKey(gx, gz) {
  return ((gx + 16384) << 15) | (gz + 16384);
}

function buildRingSpatialIndex(rings, cellSize) {
  const entries = [];
  const grid = new Map();
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (!Array.isArray(ring) || ring.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k];
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    if (!Number.isFinite(minX)) continue;
    const id = entries.length;
    entries.push({ ring, minX, maxX, minZ, maxZ });
    const gx0 = Math.floor((minX - 1) / cellSize);
    const gx1 = Math.floor((maxX + 1) / cellSize);
    const gz0 = Math.floor((minZ - 1) / cellSize);
    const gz1 = Math.floor((maxZ + 1) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = cellKey(gx, gz);
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(id);
      }
    }
  }
  return { entries, grid, cellSize };
}

function queryRingSpatialIndex(index, x, z, pad = 0) {
  if (!index || index.entries.length === 0) return false;
  const list = index.grid.get(cellKey(Math.floor(x / index.cellSize), Math.floor(z / index.cellSize)));
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const e = index.entries[list[i]];
    if (x < e.minX - pad || x > e.maxX + pad || z < e.minZ - pad || z > e.maxZ + pad) continue;
    if (pointInRing(x, z, e.ring)) return true;
  }
  return false;
}

export function createOpenSpaceMapper({
  engine = null,
  mapCtx = null,
  coverLayers = null,
  roadLayers = null,
  waterY = -5,
  geometryData = null,
  roadShared = null,
  collision = null,
  obstacleGrid = null,
} = {}) {
  const RES = 2.0;
  const MARGIN = 6;
  const effectiveWaterY =
    mapCtx && Number.isFinite(mapCtx.waterY)
      ? mapCtx.waterY
      : Number.isFinite(waterY)
        ? waterY
        : -5;

  let activeCollision = collision || null;
  let activeObstacleGrid = obstacleGrid || null;
  let cachedRoadShared = roadShared || null;
  let localBldgIndex = null;
  let localBldgIndexBuilt = false;
  let localPondIndex = null;
  let localPondIndexBuilt = false;

  // 保留参数引用避免 lint 警告
  void coverLayers;
  void roadLayers;

  function resolveRoadShared() {
    if (cachedRoadShared) return cachedRoadShared;
    const roadLayer = engine && engine.layers && typeof engine.layers.get === 'function'
      ? engine.layers.get('RoadNetworkLayer')
      : null;
    if (roadLayer && roadLayer.userData && roadLayer.userData.roadShared) {
      cachedRoadShared = roadLayer.userData.roadShared;
    }
    return cachedRoadShared;
  }

  function ensureLocalBuildingIndex() {
    if (localBldgIndexBuilt) return localBldgIndex;
    localBldgIndexBuilt = true;
    const rings = [];
    const rawBuildings = geometryData && Array.isArray(geometryData.buildings) ? geometryData.buildings : null;
    const renderedIdx = mapCtx && mapCtx.renderedBuildingIndices instanceof Set ? mapCtx.renderedBuildingIndices : null;
    if (rawBuildings && rawBuildings.length > 0) {
      for (let i = 0; i < rawBuildings.length; i++) {
        if (renderedIdx && !renderedIdx.has(i)) continue;
        const b = rawBuildings[i];
        if (b && Array.isArray(b.ring) && b.ring.length >= 3) rings.push(b.ring);
      }
    } else if (mapCtx && Array.isArray(mapCtx.renderedBuildingsForNightLights)) {
      const list = mapCtx.renderedBuildingsForNightLights;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b && Array.isArray(b.ring) && b.ring.length >= 3) rings.push(b.ring);
      }
    }
    if (rings.length > 0) {
      localBldgIndex = buildRingSpatialIndex(rings, BLDG_CELL);
    }
    return localBldgIndex;
  }

  function ensureLocalPondIndex() {
    if (localPondIndexBuilt) return localPondIndex;
    localPondIndexBuilt = true;
    const rawWaters = geometryData && Array.isArray(geometryData.waters) ? geometryData.waters : null;
    if (rawWaters && rawWaters.length > 1) {
      const rings = [];
      for (let i = 1; i < rawWaters.length; i++) {
        const w = rawWaters[i];
        if (w && w.rings && Array.isArray(w.rings[0]) && w.rings[0].length >= 3) {
          rings.push(w.rings[0]);
        }
      }
      if (rings.length > 0) {
        localPondIndex = buildRingSpatialIndex(rings, POND_CELL);
      }
    }
    return localPondIndex;
  }

  function setCollision(nextCollision, nextObstacleGrid = null) {
    if (nextCollision) activeCollision = nextCollision;
    if (nextObstacleGrid) activeObstacleGrid = nextObstacleGrid;
  }

  /** 生成 [x0, x0+size] × [z0, z0+size] 区域的空地图（外扩 MARGIN 便于算边缘净距，纯 CPU 2m 栅格） */
  function sample(x0In, z0In, sizeIn, guard = null) {
    const x0 = x0In - MARGIN;
    const z0 = z0In - MARGIN;
    const size = sizeIn + MARGIN * 2;
    const n = Math.max(1, Math.round(size / RES));
    const total = n * n;

    const rs = resolveRoadShared();
    const groundFootprint = rs && rs.groundFootprint && typeof rs.groundFootprint.clearanceToOther === 'function'
      ? rs.groundFootprint
      : null;
    const viaductFootprint = rs && rs.viaductFootprint && typeof rs.viaductFootprint.clearanceToOther === 'function'
      ? rs.viaductFootprint
      : null;

    const hasSampleHeight = Boolean(mapCtx && typeof mapCtx.sampleHeight === 'function');
    const hasIsInRiver = Boolean(mapCtx && typeof mapCtx.isInRiver === 'function');
    const hasCollisionBuilding = Boolean(activeCollision && typeof activeCollision.isPointInsideAnyBuilding === 'function');
    const hasCollisionWall = Boolean(activeCollision && typeof activeCollision.isPointBlockedByWallSegs === 'function');
    const hasCollisionWater = Boolean(activeCollision && typeof activeCollision.isInWater === 'function');
    const hasGuardBuilding = Boolean(guard && typeof guard.isBuildingFree === 'function');
    const hasGuardWater = Boolean(guard && typeof guard.isInWater === 'function');
    const hasGuardLandmark = Boolean(guard && typeof guard.isInLandmark === 'function');
    const hasGuardElev = Boolean(!viaductFootprint && guard && typeof guard.elevatedClearance === 'function');
    const hasGuardRoad = Boolean(!groundFootprint && guard && typeof guard.roadClearance === 'function');
    const hasObstacleGrid = Boolean(activeObstacleGrid && typeof activeObstacleGrid.blockedAt === 'function');

    const bldgIdx = (!hasGuardBuilding && !hasCollisionBuilding) ? ensureLocalBuildingIndex() : null;
    const pondIdx = (!hasGuardWater && !hasCollisionWater) ? ensureLocalPondIndex() : null;

    const covered = new Uint8Array(total);
    const surfY = new Float32Array(total);

    for (let r = 0; r < n; r++) {
      const z = z0 + (r + 0.5) * RES;
      const rowOff = r * n;
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + 0.5) * RES;
        const k = rowOff + i;
        const ty = hasSampleHeight ? mapCtx.sampleHeight(x, z) : 0;
        const groundY = Number.isFinite(ty) ? ty : 0;

        let cov = 0;
        const y = groundY;

        // 1) 水域与低洼江滩（优先尊重 guard.isInWater / activeCollision.isInWater，避免对同一格重复调用 2-3 次 isInRiver）
        if (groundY < effectiveWaterY + 0.8) {
          cov = 1;
        } else if (hasGuardWater) {
          if (guard.isInWater(x, z)) cov = 1;
        } else if (hasCollisionWater) {
          if (activeCollision.isInWater(x, z)) cov = 1;
        } else if (
          (hasIsInRiver && mapCtx.isInRiver(x, z)) ||
          (pondIdx && queryRingSpatialIndex(pondIdx, x, z, 0))
        ) {
          cov = 1;
        }

        // 2) 地面路网 / 高架桥 / 跨溪桥引道（避免 groundFootprint/viaductFootprint 与 guard 重复检查）
        if (!cov) {
          if (groundFootprint) {
            if (groundFootprint.clearanceToOther(x, z, -1, -999, 1, 2.5) <= 0.45) cov = 1;
          } else if (hasGuardRoad && guard.roadClearance(x, z, 3.0) <= 0.45) {
            cov = 1;
          }
        }
        if (!cov) {
          if (viaductFootprint) {
            if (viaductFootprint.clearanceToOther(x, z, -1, -999, 1, 2.5) <= 0.45) cov = 1;
          } else if (hasGuardElev && guard.elevatedClearance(x, z) < 2.2) {
            cov = 1;
          }
        }

        // 3) 建筑轮廓与小区/学校围墙（优先尊重调用方传入的 guard.isBuildingFree）
        if (!cov) {
          if (hasGuardBuilding) {
            if (!guard.isBuildingFree(x, z, 0.35)) cov = 1;
          } else if (hasCollisionBuilding) {
            if (activeCollision.isPointInsideAnyBuilding(x, z, 0.35)) cov = 1;
          } else if (bldgIdx && queryRingSpatialIndex(bldgIdx, x, z, 0.35)) {
            cov = 1;
          }
        }
        if (!cov && hasCollisionWall && activeCollision.isPointBlockedByWallSegs(x, z, 0.4, groundY)) {
          cov = 1;
        }

        // 4) 精雕地标排斥区（避免流式随机道具穿插地标建筑/台阶/平台）
        if (!cov && (hasGuardLandmark ? guard.isInLandmark(x, z) : isInsideLandmarkExclusion(x, z))) {
          cov = 1;
        }

        // 5) 非阻塞 3D 障碍网格补充判定：仅查已就绪静态/动态块，绝不触发 ensureChunkReady 同步刷块
        if (!cov && hasObstacleGrid) {
          if (activeObstacleGrid.blockedAt(x, z, 0.65, groundY + 0.35, groundY + 3.5, OBSTACLE_QUERY_OPTS)) {
            cov = 1;
          }
        }

        covered[k] = cov;
        surfY[k] = y;
      }
    }

    // 两遍倒角距离变换：每格到最近覆盖格的距离（米）
    const INF = 1e6;
    const clear = new Float32Array(total);
    for (let k = 0; k < total; k++) clear[k] = covered[k] ? 0 : INF;
    const D1 = RES;
    const D2 = RES * 1.4142;
    for (let r = 0; r < n; r++) {
      const rowOff = r * n;
      for (let i = 0; i < n; i++) {
        const k = rowOff + i;
        let v = clear[k];
        if (i > 0) {
          const vl = clear[k - 1] + D1;
          if (vl < v) v = vl;
        }
        if (r > 0) {
          const vu = clear[k - n] + D1;
          if (vu < v) v = vu;
          if (i > 0) {
            const vul = clear[k - n - 1] + D2;
            if (vul < v) v = vul;
          }
          if (i < n - 1) {
            const vur = clear[k - n + 1] + D2;
            if (vur < v) v = vur;
          }
        }
        clear[k] = v;
      }
    }
    for (let r = n - 1; r >= 0; r--) {
      const rowOff = r * n;
      for (let i = n - 1; i >= 0; i--) {
        const k = rowOff + i;
        let v = clear[k];
        if (i < n - 1) {
          const vr = clear[k + 1] + D1;
          if (vr < v) v = vr;
        }
        if (r < n - 1) {
          const vd = clear[k + n] + D1;
          if (vd < v) v = vd;
          if (i < n - 1) {
            const vdr = clear[k + n + 1] + D2;
            if (vdr < v) v = vdr;
          }
          if (i > 0) {
            const vdl = clear[k + n - 1] + D2;
            if (vdl < v) v = vdl;
          }
        }
        clear[k] = v;
      }
    }

    function clearAt(x, z) {
      const i = Math.floor((x - x0) / RES);
      const r = Math.floor((z - z0) / RES);
      if (i < 0 || r < 0 || i >= n || r >= n) return 0;
      return clear[r * n + i];
    }

    function surfYAt(x, z) {
      const i = Math.floor((x - x0) / RES);
      const r = Math.floor((z - z0) / RES);
      if (i < 0 || r < 0 || i >= n || r >= n) return NaN;
      return surfY[r * n + i];
    }

    function isOpen(x, z) {
      const i = Math.floor((x - x0) / RES);
      const r = Math.floor((z - z0) / RES);
      if (i < 0 || r < 0 || i >= n || r >= n) return false;
      return covered[r * n + i] === 0;
    }

    return {
      x0,
      z0,
      n,
      size,
      res: RES,
      margin: MARGIN,
      clearAt,
      surfYAt,
      isOpen,
      distToCover: clearAt,
    };
  }

  return {
    sample,
    setCollision,
    dispose() {
      localBldgIndex = null;
      localPondIndex = null;
    },
  };
}
