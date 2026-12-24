import { BAKED_WORLD_VERSION, worldChecksum } from './BakedWorldSignature.js';
import { ROOF_SETS } from './urban/OldTownPlan.js';
import * as THREE from 'three';
import { assetUrl, originAssetUrl } from '../engine/AssetUrl.js';
import {
  createBakeMaterialResolver,
  decodeLzgBufferAsync,
  fetchAndDecodeLzg,
  instantiateLzgMeshes,
} from '../engine/BakedChunkFormat.js';
import {
  setShopSignTimeOfDay,
  setShopSignAtmosphere,
  setShopSignPbrMix,
} from './layers/ShopSignAtlas.js';
import {
  setShopWindowTimeOfDay,
  setShopWindowAtmosphere,
  setShopWindowPbrMix,
} from './layers/ShopWindowMaterial.js';
import {
  setUpperWindowTimeOfDay,
  setUpperWindowAtmosphere,
  setUpperWindowPbrMix,
} from './layers/WindowInteriorMaterial.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 离线预烘焙建筑流式加载与移动端卸载引擎（BakedBuildingStreamer）
 *
 * - 第 0 帧即挂载全城 7.4km `FarLOD` 天际线，零空白、零卡顿；
 * - 启动阶段仅并行预拉取玩家出生点周边 `1200m`（移动端 ~7–9 块）/ `2000m`（桌面端 ~16–20 块）精细瓦片；
 * - 漫游过程每 0.25s 增量流式拉取进入范围的瓦片（最大并发 2、每帧最多挂载 1 块，零掉帧尖峰）；
 * - 移动端独占内存卸载：离开玩家 `1950m` 以上的精细瓦片自动注销并 `geometry.dispose()`（保留 `FarLOD`），
 *   彻底封顶手机端建筑 VRAM / JS 堆占用；桌面端永不卸载细节瓦片，100% 零画质损失；
 * - 完整恢复 `mapCtx.renderedBuildingIndices`（WorldCollision 1:1 零空气墙）与 `mapCtx.renderedBuildingsForNightLights`
 *   （LiuzhouNightLightsLayer 1:1 屋顶轮廓灯），并无缝接入 B 键 Clay/Toon、昼夜与 6 天气系统。
 */

export const BAKED_BUILDINGS_VERSION = BAKED_WORLD_VERSION;

const DEFAULT_FOCUS = Object.freeze({ x: -213, z: 451 });
const BOOT_PRELOAD_CONCURRENCY = 6;
const STREAM_MAX_INFLIGHT = 2;
const STREAM_POLL_SEC = 0.25;
const STREAM_JUMP_DIST_SQ = 120 * 120;

const MOBILE_INITIAL_RADIUS = 1200;
const DESKTOP_INITIAL_RADIUS = 1650;
const MOBILE_LOAD_RADIUS = 850; // AABB 边缘距 850m ≈ 瓦片中心距 1250m（稳定覆盖 ~9 块 3×3 瓦片，远超 640m FarLOD 切换线）
const DESKTOP_LOAD_RADIUS = 2200;
const MOBILE_EVICT_RADIUS = 1550; // AABB 边缘距 1550m ≈ 瓦片中心距 1950m，保留 700m 滞回防抖动
const MOBILE_NEAR_LOD_RADIUS = 640;
const DESKTOP_NEAR_LOD_RADIUS = 1250;

function joinUrl(base, rel) {
  const b = String(base || '').replace(/\/+$/, '');
  const r = String(rel || '').replace(/^\/+/, '');
  return `${b}/${r}`;
}

function aabbDist2D(x, z, minX, maxX, minZ, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function expandRenderedBuildingIndices(manifest) {
  const {renderedBuildingRuns:runs,geometrySig:{rawBuildingCount:limit,renderedBuildings:count}}=manifest;
  if (!Array.isArray(runs) || runs.length%2 || runs.length>limit*2) return null;
  const set = new Set();
  let next=0;
  for (let i = 0; i < runs.length; i += 2) {
    const start = runs[i], len = runs[i+1];
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(len) ||
        start<next || len<1 || start+len>limit) return null;
    next=start+len;
    for(let id=start;id<next;id++)set.add(id);
  }
  return set.size===count && count>0 ? set : null;
}

function restoreNightLightsList(manifest, geometryData) {
  const rawBuildings = geometryData && Array.isArray(geometryData.buildings) ? geometryData.buildings : null;
  const compact = Array.isArray(manifest.nightLights) ? manifest.nightLights : [];
  const out = new Array(compact.length);
  let write = 0;
  for (let i = 0; i < compact.length; i++) {
    const row = compact[i];
    if (!Array.isArray(row) || row.length < 6) continue;
    const id = row[0];
    const ring = Array.isArray(row[6]) && row[6].length >= 3
      ? row[6]
      : (rawBuildings && rawBuildings[id] && Array.isArray(rawBuildings[id].ring) ? rawBuildings[id].ring : null);
    if (!ring || ring.length < 3) continue;
    out[write++] = {
      id,
      ring,
      cx: row[1],
      cz: row[2],
      height: row[3],
      baseY: row[4],
      roofY: row[5],
      area: row[7],
      cls: row[8],
      district: row[9],
    };
  }
  out.length = write;
  return out;
}

async function fetchLzgWithFallback(relUrl) {
  const primaryUrl = assetUrl(relUrl);
  const fallbackUrl = originAssetUrl(relUrl);
  try {
    return await fetchAndDecodeLzg(primaryUrl);
  } catch (err) {
    if (fallbackUrl && fallbackUrl !== primaryUrl) {
      return fetchAndDecodeLzg(fallbackUrl);
    }
    throw err;
  }
}

async function resolvePreloadedJson(preloaded, relUrl) {
  if (preloaded) {
    const resolved = await preloaded;
    if (resolved && typeof resolved === 'object' && !ArrayBuffer.isView(resolved) && !(resolved instanceof ArrayBuffer)) {
      return resolved;
    }
  }
  const primaryUrl = assetUrl(relUrl);
  const fallbackUrl = originAssetUrl(relUrl);
  const urls = fallbackUrl && fallbackUrl !== primaryUrl ? [primaryUrl, fallbackUrl] : [primaryUrl];
  for (let i = 0; i < urls.length; i++) {
    try {
      const res = await fetch(urls[i]);
      if (res && res.ok) return res.json();
    } catch {
      // try origin fallback if available
    }
  }
  return null;
}

async function resolvePreloadedLzg(preloaded, relUrl) {
  if (preloaded) {
    const resolved = await preloaded;
    if (resolved) {
      if (resolved.decoded && Array.isArray(resolved.decoded.meshes)) {
        return resolved;
      }
      if (resolved instanceof ArrayBuffer || ArrayBuffer.isView(resolved)) {
        const decoded = await decodeLzgBufferAsync(resolved);
        return { decoded, byteLength: resolved.byteLength };
      }
    }
  }
  return fetchLzgWithFallback(relUrl);
}

export async function createBakedBuildingStreamer({
  geometryData = null,
  mapCtx = null,
  materialLib = null,
  engine = null,
  perfManager = null,
  qualityTier = 'high',
  mobileLite = false,
  baseUrl = '/public/baked/buildings',
  preloadedManifest = null,
  preloadedFarLod = null,
  initialFocus = null,
} = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let currentQualityTier = typeof qualityTier === 'string' && qualityTier ? qualityTier : (mobileLite ? 'mobile' : 'high');
  let isMobileTier = Boolean(mobileLite || currentQualityTier === 'mobile');
  const tierKey = isMobileTier ? 'mobile' : 'desktop';

  let manifest = null;
  try {
    manifest = await resolvePreloadedJson(preloadedManifest, joinUrl(baseUrl, 'manifest.json'));
  } catch (err) {
    console.warn('[BakedBuildingStreamer] manifest fetch failed, falling back to runtime:', err?.message || err);
    return null;
  }

  if (!manifest || manifest.version !== BAKED_BUILDINGS_VERSION) {
    console.warn('[BakedBuildingStreamer] invalid or mismatched manifest version, falling back to runtime');
    return null;
  }

  const effectiveGeoData = geometryData || mapCtx?.geometryData || null;
  const actual = worldChecksum(effectiveGeoData);
  if (!actual || manifest.geometrySig?.checksum !== actual ||
      effectiveGeoData.buildings?.length !== manifest.geometrySig.rawBuildingCount ||
      !Array.isArray(manifest.balconies?.[tierKey])) {
    console.warn('[BakedBuildingStreamer] 地图或阳台数据不一致，已切回实时建楼');
    return null;
  }

  const tileEntries = manifest.tiles && Array.isArray(manifest.tiles[tierKey]) ? manifest.tiles[tierKey] : null;
  if (!tileEntries || tileEntries.length === 0) {
    console.warn(`[BakedBuildingStreamer] no tiles for tier "${tierKey}", falling back to runtime`);
    return null;
  }

  let decodedBytes = 0;
  let wireGzBytes = 0;
  let farLodRes = null;
  try {
    const farLodFile = manifest.farLodFile || 'farlod.lzg.gz';
    farLodRes = await resolvePreloadedLzg(preloadedFarLod, joinUrl(baseUrl, farLodFile));
    decodedBytes += farLodRes.byteLength || 0;
    wireGzBytes += Number.isFinite(manifest.farLodGzBytes) ? manifest.farLodGzBytes : (farLodRes.byteLength || 0);
  } catch (err) {
    console.warn('[BakedBuildingStreamer] farlod fetch failed, falling back to runtime:', err?.message || err);
    return null;
  }

  const resolveMaterial = createBakeMaterialResolver(materialLib);

  const group = new THREE.Group();
  group.name = 'ProceduralBuildingsLayer';
  group.userData.isBakedStreaming = true;
  group.userData.isPreTiled = true;
  group.userData.mobileLite = isMobileTier;

  // 1) 恢复 WorldCollision 1:1 建筑索引与 LiuzhouNightLightsLayer 屋顶轮廓灯清单
  const renderedBuildingIndices = expandRenderedBuildingIndices(manifest);
  // 记录本图层的数量。后续独立街区会向全城碰撞集合追加自己的楼栋。
  if(!renderedBuildingIndices){
    console.warn('[BakedBuildingStreamer] 建筑索引与清单不一致，已切回实时建楼');
    return null;
  }
  const layerBuildingCount=renderedBuildingIndices.size;
  const renderedBuildingsForNightLights = restoreNightLightsList(manifest, effectiveGeoData);
  if (mapCtx) {
    ROOF_SETS.set(mapCtx,new Map(manifest.balconies[tierKey]));
    mapCtx.renderedBuildingIndices = renderedBuildingIndices;
    mapCtx.renderedBuildingsForNightLights = renderedBuildingsForNightLights;
  }
  group.userData.renderedBuildingIndices = renderedBuildingIndices;

  // 2) 第 0 帧即实例化全城 7.4km FarLOD 天际线
  const farLodMeshes = instantiateLzgMeshes(farLodRes.decoded, resolveMaterial);
  // 仅给远景包切换材质，共用原来的顶点、法线与索引。
  const distantMaterial = materialLib?.materials?.buildingFarVC;
  const farLodByKey = new Map();
  for (let i = 0; i < farLodMeshes.length; i++) {
    const m = farLodMeshes[i];
    if (distantMaterial) m.material = distantMaterial;
    const key =
      m.userData?.buildingTileKey ||
      (typeof m.name === 'string' ? m.name.replace(/^BuildingTile_/, '').replace(/_FarLOD$/, '') : '');
    if (key) farLodByKey.set(key, m);
  }

  const tileRecords = [];
  const tileByKey = new Map();
  let farLodMounted = 0;

  for (let i = 0; i < tileEntries.length; i++) {
    const meta = tileEntries[i];
    const tileGroup = new THREE.Group();
    tileGroup.name = `BuildingTile_${meta.key}`;
    tileGroup.userData = {
      isBuildingTile: true,
      isBakedTile: true,
      buildingTileKey: meta.key,
      tx: meta.tx,
      tz: meta.tz,
      buildingCount: meta.buildingCount || 0,
    };

    const farLodMesh = farLodByKey.get(meta.key) || null;
    if (farLodMesh) {
      farLodMesh.visible = true;
      farLodMesh.castShadow = false;
      farLodMesh.receiveShadow = true;
      farLodMesh.userData.farLod = true;
      farLodMesh.userData.isBuildingFarLod = true;
      farLodMesh.userData.isBuildingNearDetail = false;
      farLodMesh.userData.obstacle = false;
      farLodMesh.userData.cpuReleaseMode = 'fullStatic';
      tileGroup.add(farLodMesh);
      farLodMounted++;
    }

    group.add(tileGroup);

    const rec = {
      key: meta.key,
      tx: meta.tx,
      tz: meta.tz,
      minX: meta.minX,
      maxX: meta.maxX,
      minZ: meta.minZ,
      maxZ: meta.maxZ,
      cx: meta.cx,
      cz: meta.cz,
      file: meta.file,
      gzBytes: Number.isFinite(meta.gzBytes) ? meta.gzBytes : 0,
      buildingCount: meta.buildingCount || 0,
      group: tileGroup,
      farLodMesh,
      detailMeshes: [],
      state: 'unloaded', // 'unloaded' | 'fetching' | 'queued' | 'loaded' | 'error'
      pendingDecoded: null,
      fetchPromise: null,
      lastDist: Infinity,
    };
    tileRecords.push(rec);
    tileByKey.set(meta.key, rec);
  }

  if (engine && typeof engine.armStaticCpuBufferRelease === 'function') {
    engine.armStaticCpuBufferRelease(group, { mode: 'fullStatic' });
  }

  // 运行时流式状态
  let activePerfManager = perfManager || null;
  let loadedTilesCount = 0;
  let evictedCount = 0;
  let inflightCount = 0;
  const mountQueue = [];
  let disposed = false;
  let pollAccum = 0;
  let lastFocusX = Number.isFinite(initialFocus?.x) ? initialFocus.x : DEFAULT_FOCUS.x;
  let lastFocusZ = Number.isFinite(initialFocus?.z) ? initialFocus.z : DEFAULT_FOCUS.z;
  let pinTargetX = NaN;
  let pinTargetZ = NaN;
  let pinRadius = 0;
  let pinUntilMs = 0;

  function mountDecodedTile(rec, decoded, fx, fz) {
    if (disposed || !decoded) return false;
    if (rec.state === 'loaded') return true;

    const meshes = instantiateLzgMeshes(decoded, resolveMaterial);
    const dist = aabbDist2D(fx, fz, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
    const nearLodDist = isMobileTier ? MOBILE_NEAR_LOD_RADIUS : DESKTOP_NEAR_LOD_RADIUS;
    const showNearInitially = dist <= nearLodDist;

    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m.userData?.isBuildingFarLod || /_FarLOD$/.test(m.name || '')) {
        m.geometry?.dispose?.();
        continue;
      }
      m.userData.isBuildingNearDetail = true;
      m.userData.isBuildingFarLod = false;
      m.userData.isBuildingTilePart = true;
      m.userData.buildingTileKey = rec.key;
      m.userData.cpuReleaseMode = 'fullStatic';
      if (/_(SignText|VerticalSigns|RooftopSigns)$/.test(m.name || '')) {
        m.userData.skipAnimeOutline = true;
      }
      if (m.isLineSegments && isMobileTier) {
        m.visible = false;
      } else {
        m.visible = showNearInitially;
      }
      rec.group.add(m);
      rec.detailMeshes.push(m);
    }

    if (rec.farLodMesh) {
      rec.farLodMesh.visible = !showNearInitially;
    }

    rec.state = 'loaded';
    rec.pendingDecoded = null;
    loadedTilesCount++;
    rec.group.updateMatrixWorld(true);

    if (engine && typeof engine.armStaticCpuBufferRelease === 'function') {
      engine.armStaticCpuBufferRelease(rec.group, { mode: 'fullStatic' });
    }
    if (activePerfManager && typeof activePerfManager.registerBuildingTile === 'function') {
      activePerfManager.registerBuildingTile(rec.group);
    }
    return true;
  }

  function evictTileDetail(rec) {
    if (rec.state !== 'loaded') return false;
    if (activePerfManager && typeof activePerfManager.unregisterBuildingTileDetail === 'function') {
      activePerfManager.unregisterBuildingTileDetail(rec.group);
    }
    for (let i = 0; i < rec.detailMeshes.length; i++) {
      const m = rec.detailMeshes[i];
      if (m.parent) m.parent.remove(m);
      // 仅释放独占几何缓冲，绝不销毁共享 materialLib / ShopSignAtlas / WindowInterior 材质
      if (m.geometry && typeof m.geometry.dispose === 'function') {
        m.geometry.dispose();
      }
    }
    rec.detailMeshes.length = 0;
    if (rec.farLodMesh) {
      rec.farLodMesh.visible = true;
    }
    rec.state = 'unloaded';
    rec.pendingDecoded = null;
    loadedTilesCount = Math.max(0, loadedTilesCount - 1);
    evictedCount++;
    return true;
  }

  function startTileFetch(rec, immediateMount = false) {
    if (disposed) return Promise.resolve(false);
    if (rec.state === 'loaded') return Promise.resolve(true);
    if (rec.fetchPromise) return rec.fetchPromise;

    rec.state = 'fetching';
    inflightCount++;
    const relUrl = joinUrl(baseUrl, rec.file);
    const p = fetchLzgWithFallback(relUrl)
      .then(({ decoded, byteLength }) => {
        decodedBytes += byteLength || 0;
        wireGzBytes += rec.gzBytes || byteLength || 0;
        if (disposed) return false;
        if (immediateMount) {
          return mountDecodedTile(rec, decoded, lastFocusX, lastFocusZ);
        }
        rec.pendingDecoded = decoded;
        rec.state = 'queued';
        mountQueue.push(rec);
        return true;
      })
      .catch((err) => {
        console.warn(`[BakedBuildingStreamer] tile fetch failed (${rec.key}):`, err?.message || err);
        if (rec.state === 'fetching') rec.state = 'unloaded';
        return false;
      })
      .finally(() => {
        inflightCount = Math.max(0, inflightCount - 1);
        rec.fetchPromise = null;
      });
    rec.fetchPromise = p;
    return p;
  }

  async function runWithConcurrency(records, concurrency, fn) {
    let cursor = 0;
    const workers = [];
    const n = Math.min(concurrency, records.length);
    for (let w = 0; w < n; w++) {
      workers.push(
        (async () => {
          while (cursor < records.length && !disposed) {
            const idx = cursor++;
            await fn(records[idx]);
          }
        })()
      );
    }
    await Promise.all(workers);
  }

  // 3) 启动阶段仅按瓦片中心距预加载出生点周边精细瓦片（移动端 <= 1200m ~7 块 3×3；桌面端 <= 1650m ~12-16 块，外围由 update 后台流式补全）
  const initialRadius = isMobileTier ? MOBILE_INITIAL_RADIUS : DESKTOP_INITIAL_RADIUS;
  const bootTargets = [];
  for (let i = 0; i < tileRecords.length; i++) {
    const rec = tileRecords[i];
    const centerDist = Math.hypot(rec.cx - lastFocusX, rec.cz - lastFocusZ);
    rec.lastDist = aabbDist2D(lastFocusX, lastFocusZ, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
    if (centerDist <= initialRadius) bootTargets.push(rec);
  }
  bootTargets.sort((a, b) => a.lastDist - b.lastDist);

  await runWithConcurrency(bootTargets, BOOT_PRELOAD_CONCURRENCY, (rec) => startTileFetch(rec, true));

  // 4) 绑定昼夜、氛围与白模切换钩子（与 ProceduralBuildingsLayer 100% 一致）
  group.userData.setTimeOfDay = (tod) => {
    setShopSignTimeOfDay(tod);
    setShopWindowTimeOfDay(tod);
    setUpperWindowTimeOfDay(tod);
  };
  group.userData.setAtmosphere = (atmo) => {
    setShopSignAtmosphere(atmo);
    setShopWindowAtmosphere(atmo);
    setUpperWindowAtmosphere(atmo);
  };
  group.userData.setPbrMix = (mix) => {
    setShopSignPbrMix(mix);
    setShopWindowPbrMix(mix);
    setUpperWindowPbrMix(mix);
  };

  const initMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));

  function getStats() {
    return {
      source: 'baked-streaming',
      tierKey,
      qualityTier: currentQualityTier,
      isMobileTier,
      totalTiles: tileRecords.length,
      loadedTiles: loadedTilesCount,
      inflightCount,
      queuedMounts: mountQueue.length,
      evictedCount,
      farLodMounted,
      fetchedMB: Number((wireGzBytes / (1024 * 1024)).toFixed(2)),
      decodedMB: Number((decodedBytes / (1024 * 1024)).toFixed(2)),
      initMs,
      totalRaw: manifest.geometrySig?.rawBuildingCount || 0,
      renderedBuildings: layerBuildingCount,
      renderedBuildingIndexCount: layerBuildingCount,
      tileCount: tileRecords.length,
      tileSize: manifest.tileSize || 800,
      mobileLite: isMobileTier,
    };
  }

  group.userData.stats = getStats();

  function attachPerfManager(pm) {
    activePerfManager = pm || null;
  }

  function setQualityTier(tier) {
    const norm = typeof tier === 'string' && tier ? tier : 'high';
    currentQualityTier = norm;
    isMobileTier = norm === 'mobile';
    group.userData.mobileLite = isMobileTier;
  }

  function update(focusPos, dt = 0.016) {
    if (disposed) return;

    const fx = Number.isFinite(focusPos?.x) ? focusPos.x : lastFocusX;
    const fz = Number.isFinite(focusPos?.z) ? focusPos.z : lastFocusZ;

    // 每帧最多挂载 1 块已解码瓦片，避免单帧上传峰值
    if (mountQueue.length > 0) {
      const rec = mountQueue.shift();
      if (rec && rec.state === 'queued' && rec.pendingDecoded) {
        const d = aabbDist2D(fx, fz, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
        if (isMobileTier && d > MOBILE_EVICT_RADIUS) {
          rec.pendingDecoded = null;
          rec.state = 'unloaded';
        } else {
          mountDecodedTile(rec, rec.pendingDecoded, fx, fz);
        }
      }
    }

    const jumpedSq = (fx - lastFocusX) * (fx - lastFocusX) + (fz - lastFocusZ) * (fz - lastFocusZ);
    pollAccum += Number.isFinite(dt) ? Math.max(0, dt) : 0.016;
    if (pollAccum < STREAM_POLL_SEC && jumpedSq < STREAM_JUMP_DIST_SQ) {
      return;
    }
    pollAccum = 0;
    lastFocusX = fx;
    lastFocusZ = fz;

    const loadRadius = isMobileTier ? MOBILE_LOAD_RADIUS : DESKTOP_LOAD_RADIUS;
    let bestCandidate = null;
    let bestCandidateDist = Infinity;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const hasPin = nowMs < pinUntilMs && Number.isFinite(pinTargetX) && Number.isFinite(pinTargetZ);

    for (let i = 0; i < tileRecords.length; i++) {
      const rec = tileRecords[i];
      const d = aabbDist2D(fx, fz, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
      rec.lastDist = d;

      // 移动端独占：超过卸载半径自动释放精细瓦片 VRAM/RAM（保留 FarLOD 天际线，避开瞬移预热保护区）
      if (isMobileTier && rec.state === 'loaded' && d > MOBILE_EVICT_RADIUS) {
        const pinned = hasPin && aabbDist2D(pinTargetX, pinTargetZ, rec.minX, rec.maxX, rec.minZ, rec.maxZ) <= pinRadius;
        if (!pinned) {
          evictTileDetail(rec);
          continue;
        }
      }

      if (rec.state === 'unloaded' && d <= loadRadius && d < bestCandidateDist) {
        bestCandidateDist = d;
        bestCandidate = rec;
      }
    }

    if (bestCandidate && inflightCount < STREAM_MAX_INFLIGHT) {
      void startTileFetch(bestCandidate, false);
    }

    group.userData.stats = getStats();
  }

  /**
   * 同步确保指定区域内（或全城 radius=Infinity）的精细建筑瓦片加载完成（供地图瞬移、预设跳转与自动化测试调用）
   */
  async function ensureRegionLoaded(x, z, radius = 1400) {
    if (disposed) return getStats();
    const fx = Number.isFinite(x) ? x : lastFocusX;
    const fz = Number.isFinite(z) ? z : lastFocusZ;
    lastFocusX = fx;
    lastFocusZ = fz;
    pinTargetX = fx;
    pinTargetZ = fz;
    pinRadius = Math.max(radius, isMobileTier ? MOBILE_LOAD_RADIUS : DESKTOP_LOAD_RADIUS);
    pinUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1800;

    // 先处理已排队的挂载（且在移动端先卸载远离新瞬移点的旧瓦片，防止内存叠加峰值）
    if (isMobileTier) {
      for (let i = 0; i < tileRecords.length; i++) {
        const rec = tileRecords[i];
        const d = aabbDist2D(fx, fz, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
        if (rec.state === 'loaded' && d > MOBILE_EVICT_RADIUS) {
          evictTileDetail(rec);
        }
      }
    }

    const targets = [];
    for (let i = 0; i < tileRecords.length; i++) {
      const rec = tileRecords[i];
      const d = aabbDist2D(fx, fz, rec.minX, rec.maxX, rec.minZ, rec.maxZ);
      rec.lastDist = d;
      if (d <= radius && rec.state !== 'loaded') {
        targets.push(rec);
      }
    }
    targets.sort((a, b) => a.lastDist - b.lastDist);

    // 先立刻挂载已在 mountQueue 中的目标瓦片
    for (let i = 0; i < targets.length; i++) {
      const rec = targets[i];
      if (rec.state === 'queued' && rec.pendingDecoded) {
        const qIdx = mountQueue.indexOf(rec);
        if (qIdx >= 0) mountQueue.splice(qIdx, 1);
        mountDecodedTile(rec, rec.pendingDecoded, fx, fz);
      }
    }

    const needFetch = targets.filter((rec) => rec.state !== 'loaded');
    if (needFetch.length > 0) {
      await runWithConcurrency(needFetch, BOOT_PRELOAD_CONCURRENCY, async (rec) => {
        if (rec.fetchPromise) {
          await rec.fetchPromise;
          if (rec.state === 'queued' && rec.pendingDecoded) {
            const qIdx = mountQueue.indexOf(rec);
            if (qIdx >= 0) mountQueue.splice(qIdx, 1);
            mountDecodedTile(rec, rec.pendingDecoded, fx, fz);
          }
          return;
        }
        await startTileFetch(rec, true);
      });
    }

    // 刷新一次 PerformanceManager 裁剪态确保新挂载瓦片立即可见
    if (activePerfManager && typeof activePerfManager.forceCull === 'function') {
      activePerfManager.forceCull(engine?.controls?.target || { x: fx, y: 0, z: fz }, engine?.camera || null);
    }

    const st = getStats();
    group.userData.stats = st;
    return st;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    mountQueue.length = 0;
    for (let i = 0; i < tileRecords.length; i++) {
      const rec = tileRecords[i];
      for (let j = 0; j < rec.detailMeshes.length; j++) {
        rec.detailMeshes[j].geometry?.dispose?.();
      }
      rec.detailMeshes.length = 0;
      rec.farLodMesh?.geometry?.dispose?.();
      rec.pendingDecoded = null;
    }
  }

  const api = {
    group,
    update,
    attachPerfManager,
    ensureRegionLoaded,
    setQualityTier,
    getStats,
    dispose,
  };
  group.userData.streamer = api;
  return api;
}
