#!/usr/bin/env node
/**
 * 网上柳州（LIUZHOU ONLINE）· 离线预烘焙二进制区块构建脚本（npm run bake:chunks）
 *
 * 输出目录（严格位于 upgrade-v2/public/baked/）：
 *   public/baked/buildings/
 *     manifest.json
 *     farlod.lzg.gz
 *     desktop/BuildingTile_<tx>_<tz>.lzg.gz
 *     mobile/BuildingTile_<tx>_<tz>.lzg.gz
 *   public/baked/roads/
 *     manifest.json
 *     desktop/*.lzg.gz
 *     mobile/*.lzg.gz
 *
 * 用法：
 *   npm run bake:chunks
 *   node scripts/bake-world-chunks.mjs --buildings-only
 *   node scripts/bake-world-chunks.mjs --roads-only
 */

import { markPlazaAccess } from '../src/map/street/StreetClearance.js';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { worldChecksum } from '../src/map/BakedWorldSignature.js';
import { ROOF_SETS } from '../src/map/urban/OldTownPlan.js';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { createMapContext } from '../src/map/MapBounds.js';
import {
  BUILDING_TILE_SIZE,
  createProceduralBuildingsLayer,
} from '../src/map/layers/ProceduralBuildingsLayer.js';
import * as RoadNetworkMod from '../src/map/layers/RoadNetworkLayer.js';
import {
  encodeLzgMeshes,
  tagMaterialsForBake,
} from '../src/engine/BakedChunkFormat.js';
import { BAKED_BUILDINGS_VERSION } from '../src/map/BakedBuildingStreamer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const BAKED_DIR = path.join(PUBLIC_DIR, 'baked');
const BUILDINGS_OUT_DIR = path.join(BAKED_DIR, 'buildings');
const ROADS_OUT_DIR = path.join(BAKED_DIR, 'roads');

const SPAWN_X = -213;
const SPAWN_Z = 451;

const args = new Set(process.argv.slice(2));
const buildingsOnly = args.has('--buildings-only');
const roadsOnly = args.has('--roads-only');
const doBuildings = !roadsOnly;
const doRoads = !buildingsOnly;

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function aabbDist2D(x, z, minX, maxX, minZ, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function writeGzipFile(absPath, rawBytes) {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const gz = zlib.gzipSync(rawBytes, { level: 6 });
  fs.writeFileSync(absPath, gz);
  return { rawBytes: rawBytes.byteLength, gzBytes: gz.byteLength };
}

/**
 * 零 Canvas 像素开销的轻量级离线 materialLib（100% 映射 materialLib.get(key) 并标注 bakeMatKey）
 */
function createHeadlessBakeMaterialLib() {
  const materials = Object.create(null);
  const lib = {
    mode: 'toon',
    qualityTier: 'high',
    materials,
    get(key) {
      if (!materials[key]) {
        const isLine = /outline/i.test(key);
        const m = isLine ? new THREE.LineBasicMaterial() : new THREE.MeshBasicMaterial();
        m.name = key;
        m.userData.bakeMatKey = key;
        materials[key] = m;
      }
      return materials[key];
    },
    onModeChange() {
      return () => {};
    },
  };
  return lib;
}

function installMinimalCanvasStub() {
  if (typeof globalThis.document !== 'undefined') return () => {};
  const noopGrad = { addColorStop() {} };
  const fakeCtx = new Proxy(
    {
      fillStyle: '#fff',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      globalAlpha: 1,
      measureText: (txt) => ({ width: String(txt || '').length * 10 }),
      createLinearGradient: () => noopGrad,
      createRadialGradient: () => noopGrad,
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, (w | 0) * (h | 0) * 4)) }),
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => {};
      },
    }
  );
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext: () => fakeCtx,
        };
      }
      return { style: {} };
    },
  };
  return () => {
    delete globalThis.document;
  };
}

function encodeIndexRuns(indexSet) {
  const sorted = Array.from(indexSet).sort((a, b) => a - b);
  const runs = [];
  let i = 0;
  while (i < sorted.length) {
    const start = sorted[i];
    let len = 1;
    while (i + len < sorted.length && sorted[i + len] === start + len) {
      len++;
    }
    runs.push(start, len);
    i += len;
  }
  return runs;
}

function ringsEqual(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i][0] - b[i][0]) > 0.02 || Math.abs(a[i][1] - b[i][1]) > 0.02) return false;
  }
  return true;
}

function packNightLights(renderedList, rawBuildings) {
  const out = [];
  if (!Array.isArray(renderedList)) return out;
  for (let i = 0; i < renderedList.length; i++) {
    const rb = renderedList[i];
    if (!rb || !Array.isArray(rb.ring) || rb.ring.length < 3) continue;
    if (!Number.isFinite(rb.height)) continue;
    const raw = rawBuildings && rawBuildings[rb.id];
    const row = [
      rb.id,
      round2(rb.cx),
      round2(rb.cz),
      round2(rb.height),
      round2(rb.baseY),
      round2(rb.roofY),
    ];
    if (!raw || !ringsEqual(rb.ring, raw.ring)) {
      row.push(rb.ring.map((p) => [round2(p[0]), round2(p[1])]));
    }
    if(row.length===6)row.push(null);
    row.push(rb.area,rb.cls,rb.district);
    out.push(row);
  }
  return out;
}

function countMeshTriangles(meshes) {
  let tris = 0;
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (!m.isMesh || !m.geometry?.attributes?.position) continue;
    const g = m.geometry;
    tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  }
  return Math.round(tris);
}

function computeTileBounds(tileGroup, fallbackTx, fallbackTz) {
  const box = new THREE.Box3();
  for (let i = 0; i < tileGroup.children.length; i++) {
    const ch = tileGroup.children[i];
    const g = ch.geometry;
    if (!g) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.boundingBox && !g.boundingBox.isEmpty()) {
      box.union(g.boundingBox);
    }
  }
  if (box.isEmpty()) {
    const minX = fallbackTx * BUILDING_TILE_SIZE;
    const minZ = fallbackTz * BUILDING_TILE_SIZE;
    return {
      minX,
      maxX: minX + BUILDING_TILE_SIZE,
      minZ,
      maxZ: minZ + BUILDING_TILE_SIZE,
      cx: minX + BUILDING_TILE_SIZE * 0.5,
      cz: minZ + BUILDING_TILE_SIZE * 0.5,
    };
  }
  return {
    minX: round2(box.min.x),
    maxX: round2(box.max.x),
    minY: round2(box.min.y),
    maxY: round2(box.max.y),
    minZ: round2(box.min.z),
    maxZ: round2(box.max.z),
    cx: round2((box.min.x + box.max.x) * 0.5),
    cz: round2((box.min.z + box.max.z) * 0.5),
  };
}

function disposeGroupGeometries(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry && typeof o.geometry.dispose === 'function') {
      o.geometry.dispose();
    }
  });
}

async function computeRoadShared(geometryData, mapCtx, materialLib) {
  // 必须通过完整 createRoadNetworkLayer 获取 100% 含 5 大片区精雕升级的精确 roadShared，
  // 确保烘焙产出的 renderedBuildingIndices 与运行时 WorldCollision 1:1 零误差！
  const restoreDoc = installMinimalCanvasStub();
  try {
    const roadGroup = RoadNetworkMod.createRoadNetworkLayer(geometryData, mapCtx, materialLib, {
      qualityTier: 'high',
      mobileLite: false,
    });
    const shared = roadGroup?.userData?.roadShared;
    disposeGroupGeometries(roadGroup);
    return shared;
  } finally {
    restoreDoc();
  }
}

function bakeBuildings(geometryData, mapCtx, roadShared, materialLib, materialKeyMap, geoChecksum) {
  const t0 = performance.now();
  ensureCleanDir(BUILDINGS_OUT_DIR);
  fs.mkdirSync(path.join(BUILDINGS_OUT_DIR, 'desktop'), { recursive: true });
  fs.mkdirSync(path.join(BUILDINGS_OUT_DIR, 'mobile'), { recursive: true });

  console.log('\n[Bake:Buildings] Building desktop procedural tiles...');
  const desktopGroup = createProceduralBuildingsLayer(geometryData, mapCtx, roadShared, materialLib, {
    baked: true,
    qualityTier: 'high',
    mobileLite: false,
  });

  const renderedBuildingRuns = encodeIndexRuns(mapCtx.renderedBuildingIndices || new Set());
  const balconies={desktop:Array.from(ROOF_SETS.get(mapCtx)||[])};
  const nightLights = packNightLights(mapCtx.renderedBuildingsForNightLights, geometryData.buildings);
  const renderedBuildingsCount = desktopGroup.userData?.stats?.renderedBuildings || (mapCtx.renderedBuildingIndices?.size || 0);

  const farLodMeshes = [];
  const desktopTileMeta = [];
  let desktopRawTotal = 0;
  let desktopGzTotal = 0;
  let desktopSpawnGz = 0;
  let desktopSpawnTiles = 0;

  for (let i = 0; i < desktopGroup.children.length; i++) {
    const tg = desktopGroup.children[i];
    if (!tg || !/^BuildingTile_/.test(tg.name || '')) continue;
    const tx = tg.userData.tx;
    const tz = tg.userData.tz;
    const key = `${tx}_${tz}`;
    const bounds = computeTileBounds(tg, tx, tz);

    const detailMeshes = [];
    for (let j = 0; j < tg.children.length; j++) {
      const ch = tg.children[j];
      if (!ch.isMesh && !ch.isLineSegments) continue;
      ch.userData.buildingTileKey = key;
      if (ch.userData.isBuildingFarLod || /_FarLOD$/.test(ch.name || '')) {
        ch.visible = true;
        ch.userData.isBuildingFarLod = true;
        ch.userData.farLod = true;
        farLodMeshes.push(ch);
      } else {
        ch.userData.isBuildingTilePart = true;
        detailMeshes.push(ch);
      }
    }

    const relFile = `desktop/BuildingTile_${key}.lzg.gz`;
    const qSpan = Math.max(bounds.maxX - bounds.minX, (bounds.maxY ?? 200) - (bounds.minY ?? -20), bounds.maxZ - bounds.minZ, 1);
    const quantizeBounds = Number.isFinite(bounds.minY) ? { minX: bounds.minX, minY: bounds.minY, minZ: bounds.minZ, span: qSpan } : null;
    const raw = encodeLzgMeshes(detailMeshes, { tier: 'desktop', tileKey: key, tx, tz }, { materialKeyMap, quantizePosition: true, quantizeBounds });
    const { rawBytes, gzBytes } = writeGzipFile(path.join(BUILDINGS_OUT_DIR, relFile), raw);
    desktopRawTotal += rawBytes;
    desktopGzTotal += gzBytes;

    const spawnCenterDist = Math.hypot(bounds.cx - SPAWN_X, bounds.cz - SPAWN_Z);
    if (spawnCenterDist <= 1650) {
      desktopSpawnGz += gzBytes;
      desktopSpawnTiles++;
    }

    desktopTileMeta.push({
      key,
      tx,
      tz,
      ...bounds,
      buildingCount: tg.userData.buildingCount || 0,
      file: relFile,
      rawBytes,
      gzBytes,
      triangles: countMeshTriangles(detailMeshes),
    });
  }

  // 编码全城共享 FarLOD 天际线文件（第 0 帧即拉取挂载）
  const farLodRaw = encodeLzgMeshes(farLodMeshes, { kind: 'buildings-farlod', tileCount: farLodMeshes.length }, { materialKeyMap, quantizePosition: true });
  const farLodSize = writeGzipFile(path.join(BUILDINGS_OUT_DIR, 'farlod.lzg.gz'), farLodRaw);
  disposeGroupGeometries(desktopGroup);

  console.log('[Bake:Buildings] Building mobile procedural tiles...');
  const mobileGroup = createProceduralBuildingsLayer(geometryData, mapCtx, roadShared, materialLib, {
    baked: true,
    qualityTier: 'mobile',
    mobileLite: true,
  });

  balconies.mobile=Array.from(ROOF_SETS.get(mapCtx)||[]);
  const mobileTileMeta = [];
  let mobileRawTotal = 0;
  let mobileGzTotal = 0;
  let mobileSpawnGz = 0;
  let mobileSpawnTiles = 0;

  for (let i = 0; i < mobileGroup.children.length; i++) {
    const tg = mobileGroup.children[i];
    if (!tg || !/^BuildingTile_/.test(tg.name || '')) continue;
    const tx = tg.userData.tx;
    const tz = tg.userData.tz;
    const key = `${tx}_${tz}`;
    const bounds = computeTileBounds(tg, tx, tz);

    const detailMeshes = [];
    for (let j = 0; j < tg.children.length; j++) {
      const ch = tg.children[j];
      if (!ch.isMesh && !ch.isLineSegments) continue;
      if (ch.userData.isBuildingFarLod || /_FarLOD$/.test(ch.name || '')) continue;
      ch.userData.buildingTileKey = key;
      ch.userData.isBuildingTilePart = true;
      detailMeshes.push(ch);
    }

    const relFile = `mobile/BuildingTile_${key}.lzg.gz`;
    const qSpan = Math.max(bounds.maxX - bounds.minX, (bounds.maxY ?? 200) - (bounds.minY ?? -20), bounds.maxZ - bounds.minZ, 1);
    const quantizeBounds = Number.isFinite(bounds.minY) ? { minX: bounds.minX, minY: bounds.minY, minZ: bounds.minZ, span: qSpan } : null;
    const raw = encodeLzgMeshes(detailMeshes, { tier: 'mobile', tileKey: key, tx, tz }, { materialKeyMap, quantizePosition: true, quantizeBounds });
    const { rawBytes, gzBytes } = writeGzipFile(path.join(BUILDINGS_OUT_DIR, relFile), raw);
    mobileRawTotal += rawBytes;
    mobileGzTotal += gzBytes;

    const spawnCenterDist = Math.hypot(bounds.cx - SPAWN_X, bounds.cz - SPAWN_Z);
    if (spawnCenterDist <= 1200) {
      mobileSpawnGz += gzBytes;
      mobileSpawnTiles++;
    }

    mobileTileMeta.push({
      key,
      tx,
      tz,
      ...bounds,
      buildingCount: tg.userData.buildingCount || 0,
      file: relFile,
      rawBytes,
      gzBytes,
      triangles: countMeshTriangles(detailMeshes),
    });
  }
  disposeGroupGeometries(mobileGroup);

  const manifest = {
    version: BAKED_BUILDINGS_VERSION,
    tileSize: BUILDING_TILE_SIZE,
    geometrySig: {
      rawBuildingCount: Array.isArray(geometryData.buildings) ? geometryData.buildings.length : 0,
      renderedBuildings: renderedBuildingsCount,
      checksum: geoChecksum,
    },
    farLodFile: 'farlod.lzg.gz',
    farLodRawBytes: farLodSize.rawBytes,
    farLodGzBytes: farLodSize.gzBytes,
    renderedBuildingRuns,
    nightLights,
    balconies,
    tiles: {
      desktop: desktopTileMeta,
      mobile: mobileTileMeta,
    },
  };

  const manifestPath = path.join(BUILDINGS_OUT_DIR, 'manifest.json');
  const manifestJson = JSON.stringify(manifest);
  fs.writeFileSync(manifestPath, manifestJson);
  const manifestGzBytes = zlib.gzipSync(Buffer.from(manifestJson), { level: 6 }).byteLength;

  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[Bake:Buildings] Done in ${elapsedSec}s\n` +
    `  manifest.json : ${fmtKB(manifestJson.length)} raw / ${fmtKB(manifestGzBytes)} gz (nightLights=${nightLights.length}, idxRuns=${renderedBuildingRuns.length / 2})\n` +
    `  farlod.lzg.gz : ${fmtMB(farLodSize.rawBytes)} raw / ${fmtKB(farLodSize.gzBytes)} gz (${farLodMeshes.length} tiles)\n` +
    `  desktop tiles : ${desktopTileMeta.length} files, ${fmtMB(desktopRawTotal)} raw / ${fmtMB(desktopGzTotal)} gz | spawn 1650m (${desktopSpawnTiles} tiles): ${fmtMB(desktopSpawnGz + farLodSize.gzBytes)}\n` +
    `  mobile tiles  : ${mobileTileMeta.length} files, ${fmtMB(mobileRawTotal)} raw / ${fmtMB(mobileGzTotal)} gz | spawn 1200m (${mobileSpawnTiles} tiles): ${fmtMB(mobileSpawnGz + farLodSize.gzBytes)}`
  );
}

async function resolveRoadBakerFn() {
  if (typeof RoadNetworkMod.bakeRoadChunks === 'function') {
    return RoadNetworkMod.bakeRoadChunks;
  }
  const loaderPath = path.join(ROOT_DIR, 'src/map/BakedRoadLoader.js');
  if (fs.existsSync(loaderPath)) {
    const loaderMod = await import('../src/map/BakedRoadLoader.js');
    if (typeof loaderMod.bakeRoadChunks === 'function') {
      return loaderMod.bakeRoadChunks;
    }
  }
  return null;
}

async function bakeRoads(geometryData, mapCtx, materialLib, materialKeyMap, geoChecksum) {
  const bakeRoadChunksFn = await resolveRoadBakerFn();
  if (!bakeRoadChunksFn) {
    console.log('\n[Bake:Roads] Skipped (bakeRoadChunks hook not exported yet — run again once RoadNetworkLayer/BakedRoadLoader exports it).');
    return;
  }

  const t0 = performance.now();
  ensureCleanDir(ROADS_OUT_DIR);
  const restoreDoc = installMinimalCanvasStub();
  try {
    const tiers = [
      { key: 'desktop', qualityTier: 'high', mobileLite: false },
      { key: 'mobile', qualityTier: 'mobile', mobileLite: true },
    ];
    const manifestTiers = {};
    const writtenRelPaths = new Set();
    let totalFiles = 0;
    let totalRaw = 0;
    let totalGz = 0;
    let roadSignature = null;
    let sharedFile = null;
    let extraMeta = {};

    for (const tier of tiers) {
      console.log(`\n[Bake:Roads] Baking ${tier.key} road chunks...`);
      const res = await bakeRoadChunksFn(geometryData, mapCtx, materialLib, {
        qualityTier: tier.qualityTier,
        mobileLite: tier.mobileLite,
        materialKeyMap,
        encodeLzgMeshes,
        includeShared: tier.key === 'desktop',
      });

      if (res?.signature && !roadSignature) roadSignature = res.signature;
      if (res?.sharedFile && !sharedFile) sharedFile = res.sharedFile;

      const sizeByRelPath = new Map();
      let tierRaw = 0;
      let tierGz = 0;

      if (res && Array.isArray(res.files)) {
        for (const f of res.files) {
          const relPath = String(f.relPath || `${tier.key}/${f.name || 'roads'}.lzg.gz`).replace(/^\/+/, '');
          const absOut = path.join(ROADS_OUT_DIR, relPath);
          let sizes;
          if (!writtenRelPaths.has(relPath)) {
            sizes = writeGzipFile(absOut, f.bytes);
            writtenRelPaths.add(relPath);
            totalFiles++;
            totalRaw += sizes.rawBytes;
            totalGz += sizes.gzBytes;
          } else {
            const st = fs.statSync(absOut);
            sizes = { rawBytes: f.bytes.byteLength, gzBytes: st.size };
          }
          sizeByRelPath.set(relPath, sizes);
          tierRaw += sizes.rawBytes;
          tierGz += sizes.gzBytes;
        }
      }

      if (res && res.manifestTier && typeof res.manifestTier === 'object') {
        // 同步回填每个 tile 的实际 gzip 字节数便于遥测统计
        if (Array.isArray(res.manifestTier.tiles)) {
          for (const t of res.manifestTier.tiles) {
            const rel = String(t.file || '').replace(/^\/+/, '');
            const sz = sizeByRelPath.get(rel);
            if (sz) {
              t.rawBytes = sz.rawBytes;
              t.gzBytes = sz.gzBytes;
            }
          }
        }
        manifestTiers[tier.key] = { ...res.manifestTier, rawBytes: tierRaw, gzBytes: tierGz };
      } else {
        manifestTiers[tier.key] = { files: [...sizeByRelPath.entries()].map(([file, sz]) => ({ file, ...sz })), rawBytes: tierRaw, gzBytes: tierGz };
      }
      if (res && res.extraManifest && typeof res.extraManifest === 'object') {
        Object.assign(extraMeta, res.extraManifest);
      }
      console.log(`  ${tier.key} roads: ${sizeByRelPath.size} files, ${fmtMB(tierRaw)} raw / ${fmtMB(tierGz)} gz`);
    }

    const roadManifest = {
      version: BAKED_BUILDINGS_VERSION,
      ...(roadSignature || {
        roadCount: Array.isArray(geometryData.roads) ? geometryData.roads.length : 0,
        geometryHash: geoChecksum,
      }),
      ...(sharedFile ? { sharedFile } : {}),
      ...extraMeta,
      tiers: manifestTiers,
    };
    const manifestPath = path.join(ROADS_OUT_DIR, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(roadManifest));
    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
    console.log(`[Bake:Roads] Done in ${elapsedSec}s (${totalFiles} files, ${fmtMB(totalRaw)} raw / ${fmtMB(totalGz)} gz)`);
  } finally {
    restoreDoc();
  }
}

async function main() {
  const tStart = performance.now();
  const geoPath = path.join(PUBLIC_DIR, 'data', 'geometry.json');
  console.log(`[Bake] Reading ${geoPath}...`);
  const geoRawText = fs.readFileSync(geoPath, 'utf8');
  const geometryData = JSON.parse(geoRawText);
  markPlazaAccess(geometryData.roads);
  const geoChecksum = worldChecksum(geometryData);

  const mapCtx = createMapContext(geometryData);
  const materialLib = createHeadlessBakeMaterialLib();
  const materialKeyMap = tagMaterialsForBake(materialLib);

  if (doBuildings) {
    const roadShared = await computeRoadShared(geometryData, mapCtx, materialLib);
    bakeBuildings(geometryData, mapCtx, roadShared, materialLib, materialKeyMap, geoChecksum);
  }

  if (doRoads) {
    await bakeRoads(geometryData, mapCtx, materialLib, materialKeyMap, geoChecksum);
  }

  console.log(`\n[Bake] All done in ${((performance.now() - tStart) / 1000).toFixed(2)}s (checksum=${geoChecksum})`);
}

main().catch((err) => {
  console.error('[Bake] FAILED:', err);
  process.exit(1);
});
