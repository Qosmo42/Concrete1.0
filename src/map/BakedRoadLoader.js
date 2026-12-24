import { BAKED_WORLD_VERSION } from './BakedWorldSignature.js';
import * as THREE from 'three';
import { assetUrl, originAssetUrl } from '../engine/AssetUrl.js';
import {
  createBakeMaterialResolver,
  decodeLzgBufferAsync,
  fetchAndDecodeLzg,
  instantiateLzgMeshes,
} from '../engine/BakedChunkFormat.js';
import {
  buildRoadUpgradeGroupByKey,
  buildTerrainMeshSampler,
  computeRoadGeometrySignature,
  reconstructRoadSharedFromBake,
} from './layers/RoadNetworkLayer.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 离线预烘焙路网极速加载与 800m 空间流式管理器（BakedRoadLoader）
 *
 * 职责：
 * 1. 启动时并行拉取 `roads-shared.lzg.gz` + `${tier}/roads-core.lzg.gz` + 出生点周边 800m `RoadTile` 瓦片，
 *    将全城路网构网耗时从 4.4–4.9s 降至 ~200–350ms（跳过冗余 DetailTiler 切块）；
 * 2. 100% 还原 live `materialLib` 材质（含精确 polygonOffset 防 Z-fighting）、`B` 键 Clay/Toon 实时切换、
 *    6 天气、`WorldCollision` 可行走道路/引桥与 `MeshObstacleGrid` 护栏/挡墙/灯杆物理碰撞；
 * 3. `CoreAxisRoadUpgradeGroup`（风情港/五星/地王出生片区）启动即刻挂载；河东/柳南/柳北/鱼峰 4 大外围
 *    精雕道路升级片区与外围 800m 路网瓦片在桌面端首帧后静默后台补齐（100% 零损失），在移动端按需流式加载。
 */

const ROAD_VIEW_DIST = Object.freeze({
  RoadCurbs3D: 320,
  RoadEmbankmentWalls: 320,
  RaisedSidewalks3D: 750,
  RoadMarkingsWhite: 320,
  RoadMarkingsYellow: 420,
  MajorRoadCarriageway: Infinity,
  BridgeHeadApproachesDeck: Infinity,
  BridgeHeadApproachesSidewalk: Infinity,
  BridgeHeadApproachParapets: Infinity,
  MinorRoadCarriageway: 1500,
  PedestrianFootways: 600,
  GuardrailBarsInstanced: 380,
  GuardrailPostsInstanced: 380,
  DrainageGratesInstanced: 160,
});

const ROAD_MAT_POLYGON_OFFSETS = Object.freeze([
  ['roadAsphalt', -2, -2],
  ['roadMinorAsphalt', -1, -1],
  ['roadFootway', -1, -1],
  ['roadMarkingWhite', -3, -3],
  ['roadMarkingYellow', -3, -3],
  ['roadGrate', -2, -2],
]);

const GROUND_ROAD_WALKABLE_RE =
  /^(?:MajorRoadCarriageway|MinorRoadCarriageway|RaisedSidewalks3D|PedestrianFootways)(?:$|_)/i;

const VISUAL_ONLY_EVICTABLE_RE =
  /^(?:RoadMarkingsWhite|RoadMarkingsYellow|DrainageGratesInstanced|RoadCurbs3D)(?:$|_)/i;

function applyRoadMaterialPolygonOffsets(materialLib) {
  if (!materialLib || typeof materialLib.get !== 'function') return;
  for (let i = 0; i < ROAD_MAT_POLYGON_OFFSETS.length; i++) {
    const [key, factor, units] = ROAD_MAT_POLYGON_OFFSETS[i];
    try {
      const mat = materialLib.get(key);
      if (mat) {
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = factor;
        mat.polygonOffsetUnits = units;
      }
    } catch {
      // ignore missing optional material
    }
  }
}

function getBaseRoadName(obj) {
  if (!obj) return '';
  if (obj.userData && typeof obj.userData.tileOf === 'string' && obj.userData.tileOf) {
    return obj.userData.tileOf;
  }
  const name = typeof obj.name === 'string' ? obj.name : '';
  const idx = name.indexOf('_Tile_');
  return idx > 0 ? name.slice(0, idx) : name;
}

function distToAabb2D(x, z, minX, minZ, maxX, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function resolveFocusXZ(focus) {
  if (Array.isArray(focus) && focus.length >= 2) {
    const x = Number(focus[0]);
    const z = Number(focus.length >= 3 ? focus[2] : focus[1]);
    if (Number.isFinite(x) && Number.isFinite(z)) return { x, z };
  } else if (focus && typeof focus === 'object') {
    const x = Number(focus.x);
    const z = Number(focus.z);
    if (Number.isFinite(x) && Number.isFinite(z)) return { x, z };
  }
  return { x: -470, z: 452 };
}

function joinUrl(baseUrl, relPath) {
  const b = String(baseUrl || '/public/baked/roads').replace(/\/+$/, '');
  const r = String(relPath || '').replace(/^\/+/, '');
  return `${b}/${r}`;
}

function resolveChunkUrls(baseUrl, relPath) {
  const joined = joinUrl(baseUrl, relPath);
  const primary = assetUrl(joined);
  const fallback = originAssetUrl(joined);
  return {
    primary,
    fallback: fallback && fallback !== primary ? fallback : null,
  };
}

async function fetchJsonWithOriginFallback(baseUrl, relPath) {
  const { primary, fallback } = resolveChunkUrls(baseUrl, relPath);
  try {
    const res = await fetch(primary);
    if (res.ok) return await res.json();
  } catch {
    // fallback below
  }
  if (fallback) {
    try {
      const res2 = await fetch(fallback);
      if (res2.ok) return await res2.json();
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchLzgWithOriginFallback(baseUrl, relPath, opts = undefined) {
  const { primary, fallback } = resolveChunkUrls(baseUrl, relPath);
  try {
    return await fetchAndDecodeLzg(primary, opts);
  } catch (err) {
    if (fallback) {
      return await fetchAndDecodeLzg(fallback, opts);
    }
    throw err;
  }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const maxWorkers = Math.min(Math.max(1, limit), items.length);
  const runners = [];
  for (let w = 0; w < maxWorkers; w++) {
    runners.push(
      (async () => {
        while (cursor < items.length) {
          const i = cursor++;
          results[i] = await worker(items[i], i);
        }
      })()
    );
  }
  await Promise.all(runners);
  return results;
}

function finalizeInstantiatedRoadObjects(objects) {
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (!obj) continue;
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
    const bb = obj.isInstancedMesh ? obj.boundingBox : obj.geometry?.boundingBox;
    if (bb && !bb.isEmpty()) {
      obj.userData.worldBox = bb.clone();
    }
  }
  return objects;
}

function makeListTraverseProxy(list) {
  return {
    updateMatrixWorld() {},
    traverse(fn) {
      for (let i = 0; i < list.length; i++) {
        if (list[i]) fn(list[i]);
      }
    },
  };
}

/**
 * 加载预烘焙全城路网：
 * - 返回挂好 `roadShared` / `crosswalks` / `isOnAsphalt` / `extraObstacleMeshes` / `roadStreamer` 的 `THREE.Group('RoadNetworkLayer')`
 * - 若预烘焙清单缺失、签名不匹配或拉取失败，安全返回 `null`，供 `main.js` 无缝回退至实时构网
 */
export async function loadBakedRoadNetworkLayer({
  geometryData,
  mapCtx,
  materialLib,
  engine = null,
  qualityTier = 'high',
  mobileLite = undefined,
  baseUrl = '/public/baked/roads',
  preloadedManifest = null,
  preloadedShared = null,
  initialFocus = null,
} = {}) {
  const isMob = typeof mobileLite === 'boolean' ? mobileLite : qualityTier === 'mobile';
  const tierKey = isMob ? 'mobile' : 'desktop';

  let manifest = preloadedManifest ? await Promise.resolve(preloadedManifest).catch(() => null) : null;
  if (!manifest) {
    manifest = await fetchJsonWithOriginFallback(baseUrl, 'manifest.json');
    if (!manifest) return null;
  }
  if (!manifest || manifest.version !== BAKED_WORLD_VERSION || !manifest.tiers || !manifest.tiers[tierKey]) {
    return null;
  }

  const expectedSig = computeRoadGeometrySignature(geometryData);
  if (
    manifest.roadCount !== expectedSig.roadCount ||
    manifest.geometryHash !== expectedSig.geometryHash
  ) {
    console.warn(
      '[BakedRoadLoader] Manifest signature mismatch, falling back to runtime road builder:',
      { manifest: { roadCount: manifest.roadCount, geometryHash: manifest.geometryHash }, expectedSig }
    );
    return null;
  }

  const tierSpec = manifest.tiers[tierKey];
  const tileSpecs = Array.isArray(tierSpec.tiles) ? tierSpec.tiles : [];
  const coreFile = tierSpec.coreFile;
  const sharedFile = manifest.sharedFile || 'roads-shared.lzg.gz';
  if (!coreFile) return null;

  const focus = resolveFocusXZ(initialFocus);
  // 注意 distToAabb2D 计算到 800m 瓦片边界的净距离（非中心距）：
  // 移动端 700m 边界距 ≈ 覆盖出生点周边 1,100–1,500m（~9 块，远超移动端 520m 主路面视野，同时将首屏路网下载减半！）
  const initialRadius = isMob ? 700 : 1100;
  const loadRadius = isMob ? 850 : 1650;
  const evictVisualRadius = 1550;
  const upgradeHydrateRadius = 1650;

  let fetchedBytes = 0;

  // 1. 并行解包 roads-shared.lzg.gz + 拉取 roads-core.lzg.gz + 出生圈 800m RoadTile 瓦片
  const sharedPromise = (async () => {
    const rawPre = preloadedShared ? await Promise.resolve(preloadedShared).catch(() => null) : null;
    if (rawPre) {
      if (rawPre.meta && rawPre.meta.shared) return rawPre;
      if (rawPre instanceof ArrayBuffer || ArrayBuffer.isView(rawPre)) {
        fetchedBytes += rawPre.byteLength;
        return decodeLzgBufferAsync(rawPre);
      }
    }
    const { decoded, byteLength } = await fetchLzgWithOriginFallback(baseUrl, sharedFile);
    fetchedBytes += byteLength;
    return decoded;
  })();

  const corePromise = fetchLzgWithOriginFallback(baseUrl, coreFile).then(({ decoded, byteLength }) => {
    fetchedBytes += byteLength;
    return decoded;
  });

  const initialTileSpecs = [];
  for (let i = 0; i < tileSpecs.length; i++) {
    const ts = tileSpecs[i];
    const d = distToAabb2D(focus.x, focus.z, ts.minX, ts.minZ, ts.maxX, ts.maxZ);
    if (d <= initialRadius) {
      initialTileSpecs.push({ spec: ts, dist: d });
    }
  }
  initialTileSpecs.sort((a, b) => a.dist - b.dist);

  const initialTilesPromise = runWithConcurrency(initialTileSpecs, 6, async ({ spec }) => {
    const { decoded, byteLength } = await fetchLzgWithOriginFallback(baseUrl, spec.file);
    fetchedBytes += byteLength;
    return { spec, decoded };
  });

  let sharedDecoded;
  let coreDecoded;
  let initialTilesDecoded;
  try {
    [sharedDecoded, coreDecoded, initialTilesDecoded] = await Promise.all([
      sharedPromise,
      corePromise,
      initialTilesPromise,
    ]);
  } catch (err) {
    console.warn('[BakedRoadLoader] Failed fetching initial road chunks, falling back to runtime:', err);
    return null;
  }

  const sharedData = sharedDecoded?.meta?.shared || null;
  const reconstructed = reconstructRoadSharedFromBake(sharedData);
  if (!reconstructed) return null;

  // 同步实景路网材质 polygonOffset，确保标线与路面零 Z-fighting
  applyRoadMaterialPolygonOffsets(materialLib);
  const resolveMaterial = createBakeMaterialResolver(materialLib);

  const group = new THREE.Group();
  group.name = 'RoadNetworkLayer';
  group.userData.mobileLite = isMob;
  group.userData.isPreTiled = true;
  group.userData.isBakedStreaming = true;

  let linesGroup = null;
  function ensureLinesGroup() {
    if (!linesGroup) {
      linesGroup = new THREE.Group();
      linesGroup.name = 'RoadCurbCreaseLines';
      group.add(linesGroup);
    }
    return linesGroup;
  }

  const bridgeApproachMeshes = [];
  const bridgeApproachParapetMeshes = [];
  const roadEmbankmentMeshes = [];
  const extraObstacleMeshes = [];
  const extraObstacleSet = new Set();
  const pendingDetailCullerMeshes = [];

  function trackExtraObstacle(m) {
    if (!m || extraObstacleSet.has(m)) return;
    extraObstacleSet.add(m);
    extraObstacleMeshes.push(m);
  }

  // 2. 挂载 Core 网格（跨江引桥、路基挡墙、步行道、五星广场铺装、400m 分块护栏与路灯杆）
  const coreObjects = finalizeInstantiatedRoadObjects(
    instantiateLzgMeshes(coreDecoded, resolveMaterial)
  );
  for (let i = 0; i < coreObjects.length; i++) {
    const obj = coreObjects[i];
    const baseName = getBaseRoadName(obj);
    group.add(obj);
    if (obj.isMesh) {
      pendingDetailCullerMeshes.push(obj);
    }
    if (
      obj.userData?.isBridgeApproach === true ||
      baseName === 'BridgeHeadApproachesDeck' ||
      baseName === 'BridgeHeadApproachesSidewalk'
    ) {
      bridgeApproachMeshes.push(obj);
    }
    if (obj.userData?.isBridgeApproachParapet === true || baseName === 'BridgeHeadApproachParapets') {
      bridgeApproachParapetMeshes.push(obj);
    }
    if (obj.userData?.isRoadEmbankment === true || baseName === 'RoadEmbankmentWalls') {
      roadEmbankmentMeshes.push(obj);
    }
    if (obj.userData?.extraObstacle === true) {
      trackExtraObstacle(obj);
    }
  }

  // 3. 瓦片状态表 + 挂载出生圈 800m RoadTile 瓦片
  const tileStates = new Map();
  for (let i = 0; i < tileSpecs.length; i++) {
    const spec = tileSpecs[i];
    tileStates.set(spec.key, {
      spec,
      status: 'unloaded', // 'unloaded' | 'fetching' | 'loaded' | 'visual_evicted'
      walkableMounted: false,
      visualMeshes: [],
      allMeshes: [],
      fetchPromise: null,
    });
  }

  let attachedDetailCuller = null;
  let attachedPerfManager = null;
  let attachedCollision = null;
  let attachedObstacleGrid = null;
  let attachedEngine = engine || null;
  let loadedTileCount = 0;
  let evictedVisualCount = 0;

  function registerRoadMeshesWithDetailCuller(meshes) {
    if (!attachedDetailCuller || !meshes || meshes.length === 0) return;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (!m || !m.isMesh) continue;
      if (m.userData?._detailTilerVisManaged) continue;
      const baseName = getBaseRoadName(m);
      const maxDist = ROAD_VIEW_DIST[baseName] ?? 900;
      attachedDetailCuller.add(m, maxDist, 0, { shadowMaxDist: 220 });
    }
  }

  function mountTileDecoded(state, decoded, isBootMount = false) {
    const rawObjects = finalizeInstantiatedRoadObjects(
      instantiateLzgMeshes(decoded, resolveMaterial)
    );
    const newlyMounted = [];
    const walkableNewlyMounted = [];
    const remountingVisualOnly = state.walkableMounted;

    for (let i = 0; i < rawObjects.length; i++) {
      const obj = rawObjects[i];
      const parentPath = obj.userData?.__lzgParentPath || '';
      if (parentPath) delete obj.userData.__lzgParentPath;
      const baseName = getBaseRoadName(obj);
      const isLine = obj.isLineSegments || parentPath === 'RoadCurbCreaseLines';
      const isVisualOnly = isLine || VISUAL_ONLY_EVICTABLE_RE.test(baseName);

      if (remountingVisualOnly && !isVisualOnly) {
        // 可行走地面网格此前保留在场景与 WorldCollision 中，仅重新挂载被卸载的视觉装饰网格
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
          obj.geometry.dispose();
        }
        continue;
      }

      if (isLine) {
        ensureLinesGroup().add(obj);
      } else {
        group.add(obj);
      }

      newlyMounted.push(obj);
      state.allMeshes.push(obj);
      if (isVisualOnly) {
        state.visualMeshes.push(obj);
      } else if (obj.isMesh && !obj.isInstancedMesh && GROUND_ROAD_WALKABLE_RE.test(baseName)) {
        walkableNewlyMounted.push(obj);
      }

      if (isBootMount && obj.isMesh && !isLine) {
        pendingDetailCullerMeshes.push(obj);
      }
    }

    if (!state.walkableMounted) {
      state.walkableMounted = true;
      loadedTileCount++;
    }
    state.status = 'loaded';
    state.fetchPromise = null;

    if (!isBootMount && newlyMounted.length > 0) {
      const meshOnly = newlyMounted.filter((o) => o && o.isMesh);
      if (attachedDetailCuller && meshOnly.length > 0) {
        registerRoadMeshesWithDetailCuller(meshOnly);
      }
      if (attachedCollision && walkableNewlyMounted.length > 0) {
        attachedCollision.registerWalkableLayer?.(
          makeListTraverseProxy(walkableNewlyMounted),
          'road',
          {
            filter: (o) =>
              Boolean(
                o &&
                  o.isMesh &&
                  !o.isInstancedMesh &&
                  o.userData?.walkable !== false &&
                  GROUND_ROAD_WALKABLE_RE.test(getBaseRoadName(o))
              ),
            forceInclude: true,
            isGroundRoad: true,
          }
        );
      }
      if (attachedEngine && typeof attachedEngine.armStaticCpuBufferRelease === 'function') {
        attachedEngine.armStaticCpuBufferRelease(makeListTraverseProxy(newlyMounted), {
          mode: 'respectUserData',
        });
      }
      if (attachedPerfManager && typeof attachedPerfManager.registerRoadTile === 'function') {
        attachedPerfManager.registerRoadTile(newlyMounted);
      }
    }
    return newlyMounted;
  }

  for (let i = 0; i < initialTilesDecoded.length; i++) {
    const { spec, decoded } = initialTilesDecoded[i];
    const st = tileStates.get(spec.key);
    if (st) mountTileDecoded(st, decoded, true);
  }

  // 4. 挂载完整 roadShared / crosswalks / markingAudit / isOnAsphalt / extraObstacleMeshes
  reconstructed.roadShared.bridgeApproachMeshes = bridgeApproachMeshes;
  reconstructed.roadShared.bridgeApproachParapetMeshes = bridgeApproachParapetMeshes;
  reconstructed.roadShared.roadEmbankmentMeshes = roadEmbankmentMeshes;

  group.userData.roadShared = reconstructed.roadShared;
  group.userData.crosswalks = reconstructed.crosswalks;
  group.userData.markingAudit = reconstructed.markingAudit;
  group.userData.isOnAsphalt = reconstructed.isOnAsphalt;
  group.userData.extraObstacleMeshes = extraObstacleMeshes;

  // 5. 5 大片区精雕道路升级（CoreAxis 启动即刻挂载，其余 4 大片区桌面端后台静默水合 / 移动端按需水合）
  const upgradeZoneMeta = Array.isArray(tierSpec.upgradeZones) ? tierSpec.upgradeZones : [];
  const defaultUpgradeZones = [
    { key: 'coreAxis', groupName: 'CoreAxisRoadUpgradeGroup', bounds: { minX: -900, maxX: 900, minZ: -1200, maxZ: 900 } },
    { key: 'hedong', groupName: 'HedongAxisRoadUpgradeGroup', bounds: { minX: 700, maxX: 3800, minZ: -2000, maxZ: 800 } },
    { key: 'liunan', groupName: 'LiunanRoadUpgradeGroup', bounds: { minX: -2600, maxX: 600, minZ: 400, maxZ: 3200 } },
    { key: 'liubei', groupName: 'LiubeiRoadUpgradeGroup', bounds: { minX: -2400, maxX: 1600, minZ: -3800, maxZ: -600 } },
    { key: 'yufeng', groupName: 'YufengRoadUpgradeGroup', bounds: { minX: -400, maxX: 3600, minZ: 100, maxZ: 3200 } },
  ];
  const upgradeZones = upgradeZoneMeta.length > 0 ? upgradeZoneMeta : defaultUpgradeZones;
  const upgradeDone = new Set();

  // 私有轻量化道路骨架副本，避免 main.js 清理 roadShared.surfaceRoads 后外围道路升级找不到高程
  let upgradeDeckRoads = (reconstructed.roadShared.surfaceRoads || []).map((sr) => ({
    pts: sr.points,
    width: sr.width,
    frames: Array.isArray(sr.yDeck) ? { yDeckArr: sr.yDeck } : null,
    spec: { rank: sr.rank },
  }));
  let cachedTerrainSampler = null;
  function getTerrainSampler() {
    if (!cachedTerrainSampler) {
      cachedTerrainSampler = buildTerrainMeshSampler(mapCtx);
    }
    return cachedTerrainSampler;
  }

  function releaseUpgradeBuildCacheIfComplete() {
    if (upgradeDone.size >= upgradeZones.length) {
      upgradeDeckRoads = null;
      cachedTerrainSampler = null;
    }
  }

  function hydrateUpgradeZoneSync(zoneKey, postBoot = false) {
    if (upgradeDone.has(zoneKey)) return false;
    upgradeDone.add(zoneKey);
    const built = buildRoadUpgradeGroupByKey(zoneKey, {
      group,
      groundRoads: upgradeDeckRoads || [],
      terrainSampler: getTerrainSampler(),
      mapCtx,
      materialLib,
      markingCtx: null,
      footprint: reconstructed.roadShared.groundFootprint || null,
    });
    if (!built || !built.upgradeGroup) {
      releaseUpgradeBuildCacheIfComplete();
      return false;
    }
    const ug = built.upgradeGroup;
    if (Array.isArray(built.extraObstacles)) {
      for (let i = 0; i < built.extraObstacles.length; i++) {
        const m = built.extraObstacles[i];
        if (!m) continue;
        trackExtraObstacle(m);
        if (postBoot && attachedObstacleGrid) {
          if (typeof attachedObstacleGrid.addStaticMesh === 'function') {
            attachedObstacleGrid.addStaticMesh(m);
          } else {
            attachedObstacleGrid.addStaticLayer?.(m);
          }
        }
      }
    }
    if (postBoot) {
      ug.traverse((o) => {
        if (o && o.isMesh && o.userData?.extraObstacle === true) {
          trackExtraObstacle(o);
          if (attachedObstacleGrid) {
            if (typeof attachedObstacleGrid.addStaticMesh === 'function') {
              attachedObstacleGrid.addStaticMesh(o);
            } else {
              attachedObstacleGrid.addStaticLayer?.(o);
            }
          }
        }
      });
      if (attachedCollision && typeof attachedCollision.registerWalkableLayer === 'function') {
        attachedCollision.registerWalkableLayer(ug, 'road', {
          filter: (o) => Boolean(o && o.isMesh && o.userData?.walkable === true),
          forceInclude: true,
        });
      }
      if (attachedEngine && typeof attachedEngine.armStaticCpuBufferRelease === 'function') {
        attachedEngine.armStaticCpuBufferRelease(ug, { mode: 'respectUserData' });
      }
      if (attachedPerfManager && typeof attachedPerfManager.registerHydratedGroup === 'function') {
        attachedPerfManager.registerHydratedGroup(ug, 'roadUpgrade');
      }
    }
    releaseUpgradeBuildCacheIfComplete();
    return true;
  }

  // 启动即刻构建出生片区 CoreAxisRoadUpgradeGroup（风情港/五星/地王，~55ms，含实景龙门架标牌）
  hydrateUpgradeZoneSync('coreAxis', false);

  // 6. 流式调度状态（每帧最多挂载 1 块瓦片，零帧尖峰）
  const activeFetches = new Set();
  const readyMountQueue = [];
  let updateAccum = 0;
  let desktopBgTimer = 0;
  let desktopUpgradeTimer = 0;

  function startTileFetch(state) {
    if (!state || state.status === 'loaded' || state.status === 'fetching') return state?.fetchPromise || null;
    state.status = 'fetching';
    activeFetches.add(state.spec.key);
    const p = fetchLzgWithOriginFallback(baseUrl, state.spec.file)
      .then(({ decoded, byteLength }) => {
        fetchedBytes += byteLength;
        activeFetches.delete(state.spec.key);
        readyMountQueue.push({ state, decoded });
        return state;
      })
      .catch((err) => {
        activeFetches.delete(state.spec.key);
        state.status = state.walkableMounted ? 'visual_evicted' : 'unloaded';
        state.fetchPromise = null;
        console.warn(`[BakedRoadLoader] Failed streaming road tile ${state.spec.key}:`, err);
        return null;
      });
    state.fetchPromise = p;
    return p;
  }

  function flushReadyMounts(maxPerTick = 1) {
    let mounted = 0;
    while (readyMountQueue.length > 0 && mounted < maxPerTick) {
      const next = readyMountQueue.shift();
      if (!next || !next.state || next.state.status === 'loaded') continue;
      mountTileDecoded(next.state, next.decoded, false);
      mounted++;
    }
    if (mounted > 0) {
      if (attachedDetailCuller && attachedEngine?.camera) {
        attachedDetailCuller.update(0, attachedEngine.camera, true);
      }
      if (attachedPerfManager && attachedEngine?.camera && attachedEngine?.controls?.target) {
        attachedPerfManager.forceCull?.(attachedEngine.controls.target, attachedEngine.camera);
      }
    }
    return mounted;
  }

  function evictFarMobileVisualMeshes(fx, fz) {
    if (!isMob) return;
    const evictedObjs = [];
    for (const st of tileStates.values()) {
      if (st.status !== 'loaded' || st.visualMeshes.length === 0) continue;
      const d = distToAabb2D(fx, fz, st.spec.minX, st.spec.minZ, st.spec.maxX, st.spec.maxZ);
      if (d <= evictVisualRadius) continue;
      for (let i = 0; i < st.visualMeshes.length; i++) {
        const m = st.visualMeshes[i];
        if (!m) continue;
        if (m.parent) m.parent.remove(m);
        if (m.geometry && typeof m.geometry.dispose === 'function') {
          m.geometry.dispose();
        }
        evictedObjs.push(m);
      }
      const evictedSet = new Set(st.visualMeshes);
      st.allMeshes = st.allMeshes.filter((o) => !evictedSet.has(o));
      st.visualMeshes = [];
      st.status = 'visual_evicted';
      evictedVisualCount++;
    }
    if (evictedObjs.length > 0) {
      if (attachedDetailCuller && typeof attachedDetailCuller.remove === 'function') {
        attachedDetailCuller.remove(evictedObjs);
      }
      if (attachedPerfManager && typeof attachedPerfManager.unregisterRoadMeshes === 'function') {
        attachedPerfManager.unregisterRoadMeshes(evictedObjs);
      }
    }
  }

  function update(focusPos, dt = 0.016) {
    flushReadyMounts(1);
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0.016;
    updateAccum += safeDt;
    desktopBgTimer += safeDt;
    desktopUpgradeTimer += safeDt;
    if (updateAccum < 0.25) return;
    updateAccum = 0;

    const f = resolveFocusXZ(focusPos);

    // 1) 按距离收集需要加载的近身瓦片
    const nearCandidates = [];
    const desktopBgCandidates = [];
    for (const st of tileStates.values()) {
      if (st.status === 'loaded' || st.status === 'fetching') continue;
      const d = distToAabb2D(f.x, f.z, st.spec.minX, st.spec.minZ, st.spec.maxX, st.spec.maxZ);
      if (d <= loadRadius) {
        nearCandidates.push({ st, d });
      } else if (!isMob && desktopBgTimer >= 0.8) {
        desktopBgCandidates.push({ st, d });
      }
    }

    const maxConcurrent = 2;
    if (nearCandidates.length > 0 && activeFetches.size < maxConcurrent) {
      nearCandidates.sort((a, b) => a.d - b.d);
      for (let i = 0; i < nearCandidates.length && activeFetches.size < maxConcurrent; i++) {
        startTileFetch(nearCandidates[i].st);
      }
    } else if (!isMob && desktopBgCandidates.length > 0 && activeFetches.size < maxConcurrent) {
      desktopBgCandidates.sort((a, b) => a.d - b.d);
      for (let i = 0; i < desktopBgCandidates.length && activeFetches.size < maxConcurrent; i++) {
        startTileFetch(desktopBgCandidates[i].st);
      }
    }

    // 2) 4 大外围 *RoadUpgradeGroup 渐进/按需水合
    if (upgradeDone.size < upgradeZones.length) {
      for (let i = 0; i < upgradeZones.length; i++) {
        const uz = upgradeZones[i];
        if (upgradeDone.has(uz.key)) continue;
        const b = uz.bounds;
        const d = b ? distToAabb2D(f.x, f.z, b.minX, b.minZ, b.maxX, b.maxZ) : Infinity;
        if (d <= upgradeHydrateRadius) {
          hydrateUpgradeZoneSync(uz.key, true);
          break;
        }
        if (!isMob && desktopUpgradeTimer >= 0.35 && readyMountQueue.length === 0) {
          desktopUpgradeTimer = 0;
          hydrateUpgradeZoneSync(uz.key, true);
          break;
        }
      }
    }

    // 3) 移动端远处视觉标线/雨水箅安全回收（绝不碰可行走道路与碰撞障碍）
    if (isMob) {
      evictFarMobileVisualMeshes(f.x, f.z);
    }
  }

  async function ensureRegionLoaded(x, z, radius = 1500) {
    const cx = Number.isFinite(x) ? x : focus.x;
    const cz = Number.isFinite(z) ? z : focus.z;
    const r = Number.isFinite(radius) ? Math.max(0, radius) : 1500;

    // 同步水合该区域内的精雕道路升级片区
    for (let i = 0; i < upgradeZones.length; i++) {
      const uz = upgradeZones[i];
      if (upgradeDone.has(uz.key)) continue;
      const b = uz.bounds;
      if (!b || distToAabb2D(cx, cz, b.minX, b.minZ, b.maxX, b.maxZ) <= r + 200) {
        hydrateUpgradeZoneSync(uz.key, true);
      }
    }

    const targets = [];
    for (const st of tileStates.values()) {
      if (st.status === 'loaded') continue;
      const d = distToAabb2D(cx, cz, st.spec.minX, st.spec.minZ, st.spec.maxX, st.spec.maxZ);
      if (d <= r) targets.push({ st, d });
    }
    targets.sort((a, b) => a.d - b.d);

    await runWithConcurrency(targets, 6, async ({ st }) => {
      if (st.status === 'loaded') return;
      const p = st.status === 'fetching' && st.fetchPromise ? st.fetchPromise : startTileFetch(st);
      if (p) await p;
    });
    flushReadyMounts(Infinity);
  }

  async function ensureAllLoaded() {
    for (let i = 0; i < upgradeZones.length; i++) {
      const uz = upgradeZones[i];
      if (!upgradeDone.has(uz.key)) {
        hydrateUpgradeZoneSync(uz.key, true);
      }
    }
    const targets = [];
    for (const st of tileStates.values()) {
      if (st.status !== 'loaded') targets.push(st);
    }
    await runWithConcurrency(targets, 6, async (st) => {
      if (st.status === 'loaded') return;
      const p = st.status === 'fetching' && st.fetchPromise ? st.fetchPromise : startTileFetch(st);
      if (p) await p;
    });
    flushReadyMounts(Infinity);
  }

  function attachSystems({ detailCuller = null, perfManager = null, collision = null, obstacleGrid = null, engine: eng = null } = {}) {
    if (detailCuller) attachedDetailCuller = detailCuller;
    if (perfManager) attachedPerfManager = perfManager;
    if (collision) attachedCollision = collision;
    if (obstacleGrid) attachedObstacleGrid = obstacleGrid;
    if (eng) attachedEngine = eng;

    if (attachedDetailCuller && pendingDetailCullerMeshes.length > 0) {
      registerRoadMeshesWithDetailCuller(pendingDetailCullerMeshes);
      pendingDetailCullerMeshes.length = 0;
      if (attachedEngine?.camera) {
        attachedDetailCuller.update(0, attachedEngine.camera, true);
      }
    }
  }

  function getStats() {
    let visualEvicted = 0;
    for (const st of tileStates.values()) {
      if (st.status === 'visual_evicted') visualEvicted++;
    }
    return {
      source: 'baked-streaming',
      tier: tierKey,
      totalTiles: tileStates.size,
      loadedTiles: loadedTileCount,
      activeFetches: activeFetches.size,
      queuedMounts: readyMountQueue.length,
      visualEvictedTiles: visualEvicted,
      evictedVisualCount,
      upgradesLoaded: upgradeDone.size,
      upgradesTotal: upgradeZones.length,
      fetchedMB: Number((fetchedBytes / (1024 * 1024)).toFixed(2)),
    };
  }

  group.userData.roadStreamer = {
    attachSystems,
    update,
    ensureRegionLoaded,
    ensureAllLoaded,
    getStats,
  };

  return group;
}
