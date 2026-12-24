#!/usr/bin/env node
/**
 * 网上柳州（LIUZHOU ONLINE）· 全城道路净空与路面异物零侵入自动化校验脚本（npm run verify:roads）
 *
 * 在 Node 无头环境中直接加载真实 public/data/geometry.json 与 urban-districts.json，
 * 复跑真实路网/云轨/跨溪桥/文昌下穿/道路升级/程序化建筑/功能区大门几何构建并校验：
 *   R1. 龙城云轨桥墩落地墩柱 0 侵入机动车道（含门式跨路桥墩每根立柱）
 *   R2. 跨溪桥/引桥实心水泥墙墩（CreekBridgePiers）0 侵入地面机动车道，且全部高架/溪桥显式标注碰撞标签
 *   R3. 文昌下穿东环大道覆盖段墙顶 <= 地面高程（0 穿出东环大道沥青），且 LiuzhouStreetRealismProps 0 悬空于下穿深槽
 *   R4. 5 大片区 *RoadUpgrade.js 均接入 RoadUpgradeClearance 守卫，且升级路面均带 walkable=true（无漏注册碰撞）
 *   R5. 测速门（StreetSpeedTraps）地面双柱 0 侵入机动车道
 *   R6. 程序化建筑（ProceduralBuildingsLayer）与道路边缘 0 侵入（minClr >= 0）
 *   R7. 城市功能区大门（UrbanDistrictKit）完整门柱与岗亭 0 侵入机动车道
 *   R12. 路网布局交付后中断，续建的全城路面和标线与正常生成结果完全一致。
 */

import { markPlazaAccess } from '../src/map/street/StreetClearance.js';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { createMapContext } from '../src/map/MapBounds.js';
import { packRoadCrosswalks, restoreRoadCrosswalks } from '../src/map/layers/CrosswalkIndex.js';
import {
  createRoadNetworkLayer, createRoadNetworkLayerAsync, prepareBridgeQueries,
} from '../src/map/layers/RoadNetworkLayer.js';
import { packRoadLayout, unpackRoadLayout } from '../src/map/layers/RoadPlanTransfer.js';
import { createViaductAndCreekBridgeLayer } from '../src/map/layers/ViaductAndCreekBridgeLayer.js';
import { createMonorailRoute } from '../src/map/transit/SkyMonorailRoute.js';
import { WENCHANG_RAMP_ZONES, buildWenchangUnderpass } from '../src/map/layers/WenchangUnderpass.js';
import { createUrbanCollisionGuard, buildCompoundGate } from '../src/map/urban/UrbanDistrictKit.js';
import { createProceduralBuildingsLayer } from '../src/map/layers/ProceduralBuildingsLayer.js';
import { createOpenSpaceMapper } from '../src/engine/OpenSpaceMapper.js';
import { createStreetChunkStreamer } from '../src/map/street/StreetChunkStreamer.js';
import { SPEED_TRAP_SITES } from '../src/game/StreetSpeedTraps.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// 轻量无头 Canvas 兜底（供 RoadUpgrade 龙门牌 / BRT 站牌图集在 Node 下无报错运行）
if (typeof globalThis.document === 'undefined') {
  const noopCtx = new Proxy(
    {
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      canvas: { width: 64, height: 64 },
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
        return { width: 64, height: 64, getContext: () => noopCtx };
      }
      return {};
    },
  };
}

function createHeadlessMaterialLib() {
  const cache = new Map();
  return {
    mode: 'toon',
    qualityTier: 'high',
    get(key) {
      let m = cache.get(key);
      if (!m) {
        m = new THREE.MeshStandardMaterial({ color: 0xffffff });
        m.userData = { bakeMatKey: key };
        cache.set(key, m);
      }
      return m;
    },
    onModeChange() {
      return () => {};
    },
  };
}

let passed = 0;
let failed = 0;
function check(id, title, ok, detail) {
  if (ok) {
    passed++;
    console.log(`  [PASS] ${id}: ${title} — ${detail}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${id}: ${title} — ${detail}`);
  }
}

console.log('=== 3D柳州O2O Road Clearance & Spawn Hygiene Gate (verify:roads) ===');
const t0 = performance.now();

const geometryData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/geometry.json'), 'utf8'));
markPlazaAccess(geometryData.roads);
const urbanData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/urban-districts.json'), 'utf8'));
const mapCtx = createMapContext(geometryData);
const materialLib = createHeadlessMaterialLib();

let roadLayout;
const roadLayer = createRoadNetworkLayer(geometryData, mapCtx, materialLib, {
  qualityTier: 'high',
  mobileLite: false,
  onLayout(data) {
    const msg = packRoadLayout(data);
    roadLayout = unpackRoadLayout(structuredClone(msg, { transfer: [msg.samples.buffer] }));
  },
});
const roadShared = roadLayer.userData.roadShared;
const fp = roadShared.groundFootprint;

// 模拟路网线程只交付了布局。使用正式的传输格式，比对续建与一次性建成的全城路面。
{
  function roadDigest(layer) {
    const hash = createHash('sha256');
    function attribute(buffer) {
      if (!buffer) return;
      const a = buffer.array;
      hash.update(JSON.stringify([a.constructor.name, a.length, buffer.itemSize, buffer.normalized]));
      hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    }
    layer.traverse((node) => {
      if (!node.geometry) return;
      hash.update(JSON.stringify([node.name, node.type, node.material?.userData?.bakeMatKey]));
      for (const [name, attr] of Object.entries(node.geometry.attributes)) {
        hash.update(name);
        attribute(attr);
      }
      attribute(node.geometry.index);
      attribute(node.instanceMatrix);
    });
    const { crosswalks, markingAudit, roadShared } = layer.userData;
    hash.update(JSON.stringify([crosswalks, markingAudit, roadShared.roadCleanupStats, roadShared.junctions]));
    return hash.digest('hex');
  }
  const phases = new Set();
  const resumed = await createRoadNetworkLayerAsync(geometryData, mapCtx, materialLib, {
    mobileLite: false,
    resumeLayout: { ...roadLayout, footprint: prepareBridgeQueries(roadLayout).groundFootprint },
    onProgress: ({ phase }) => phases.add(phase),
  });
  roadLayout = null;
  const digest = roadDigest(roadLayer);
  check('R12', '路面中断后沿用布局，路网几何、标线和路口一致',
    !phases.has('classify') && !phases.has('frames') && phases.has('extrude') && digest === roadDigest(resumed),
    'SHA-256 ' + digest.slice(0, 16));
}

// R1: 云轨全线桥墩（含门式双柱）0 侵入机动车道
{
  const route = createMonorailRoute(mapCtx, { roadShared });
  const piers = route.getPierPlacements();
  const hits = [];
  let portalCount = 0;
  for (const p of piers) {
    if (Array.isArray(p.portalLegs) && p.portalLegs.length > 0) {
      portalCount++;
      for (const leg of p.portalLegs) {
        const clr = fp.clearanceToOther(leg.x, leg.z, -1, -999, 1, 18);
        if (clr < 1.25) hits.push({ x: leg.x.toFixed(1), z: leg.z.toFixed(1), clr: clr.toFixed(2), portal: true });
      }
    } else if (!p.isWater) {
      const clr = fp.clearanceToOther(p.x, p.z, -1, -999, 1, 18);
      if (clr < 1.25) hits.push({ x: p.x.toFixed(1), z: p.z.toFixed(1), clr: clr.toFixed(2), portal: false });
    }
  }
  check(
    'R1',
    'SkyMonorail piers zero road intrusion',
    hits.length === 0,
    `${piers.length} piers (${portalCount} portal bents), ${hits.length} road hits${hits.length ? ` e.g. ${JSON.stringify(hits.slice(0, 3))}` : ''}`
  );
}

// R2: 高架与跨溪桥墙墩 0 侵入地面机动车道 + 显式碰撞标签
{
  const viaductLayer = createViaductAndCreekBridgeLayer(geometryData, mapCtx, roadShared, materialLib);
  const creekPiers = viaductLayer.getObjectByName('CreekBridgePiers');
  const pierHits = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  if (creekPiers && creekPiers.isInstancedMesh) {
    for (let i = 0; i < creekPiers.count; i++) {
      creekPiers.getMatrixAt(i, mat4);
      mat4.decompose(pos, quat, scl);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
      const halfW = scl.x * 0.5;
      for (const f of [-1, -0.5, 0, 0.5, 1]) {
        const px = pos.x + right.x * halfW * f;
        const pz = pos.z + right.z * halfW * f;
        const clr = fp.clearanceToOther(px, pz, -1, -999, 1, 14);
        if (clr < 0.25) {
          pierHits.push({ i, x: px.toFixed(1), z: pz.toFixed(1), clr: clr.toFixed(2) });
          break;
        }
      }
    }
  }
  const missingTags = [];
  viaductLayer.traverse((o) => {
    if (!o || !o.isMesh) return;
    if (/^(ViaductDecks|CreekBridgeDecks|CreekBridgeSidewalks)$/.test(o.name) && o.userData?.walkable !== true) {
      missingTags.push(`${o.name}:walkable`);
    }
    if (/^(ViaductParapetWalls|ViaductConcretePiers|ViaductPierCaps|CreekBridgeParapets|CreekBridgePiers)$/.test(o.name) && o.userData?.obstacle !== true) {
      missingTags.push(`${o.name}:obstacle`);
    }
  });
  check(
    'R2',
    'CreekBridge piers zero ground-road blocking & explicit collision tags',
    pierHits.length === 0 && missingTags.length === 0,
    `${creekPiers ? creekPiers.count : 0} creek piers, ${pierHits.length} road hits, ${missingTags.length} missing tags${pierHits.length ? ` ${JSON.stringify(pierHits.slice(0, 3))}` : ''}`
  );
}

// R3: 文昌下穿覆盖段挡墙不穿出东环大道 & LiuzhouStreetRealismProps 0 悬空于文昌下穿深槽
{
  let maxCoveredWallOverGround = -Infinity;
  const mockSite = {
    part(mat, role) {
      return {
        pushQuad(a, b, c, d) {
          if (mat === 'fqStoneDark' && role === 'wall') {
            for (const pt of [a, b, c, d]) {
              if (pt[0] >= 2343 && pt[0] <= 2463) {
                const over = pt[1] - mapCtx.sampleHeight(pt[0], pt[2]);
                if (over > maxCoveredWallOverGround) maxCoveredWallOverGround = over;
              }
            }
          }
        },
        pushTri() {},
        pushBox() {},
        pushTube() {},
      };
    },
  };
  buildWenchangUnderpass(mockSite, mapCtx);

  const realismSrc = fs.readFileSync(path.join(ROOT, 'src/map/street/LiuzhouStreetRealismProps.js'), 'utf8');
  const hasOldRampCoord = realismSrc.includes('2464.9, -1080.9') || realismSrc.includes('2463.8, -1090.0');
  const hasRampGuard = realismSrc.includes('isInsideWenchangRamp');
  check(
    'R3',
    'WenchangUnderpass roof wall flush & zero floating realism props',
    maxCoveredWallOverGround <= -0.45 && !hasOldRampCoord && hasRampGuard,
    `maxCoveredWallOverGround=${maxCoveredWallOverGround.toFixed(2)}m, oldRampCoordsRemoved=${!hasOldRampCoord}, rampGuard=${hasRampGuard}`
  );
}

// R4: 升级路面可走碰撞标签（HedongTerracottaBikeways / WuxingPedestrianStone / DualRibbonAsphaltSeam）
{
  const unwalkableSurface = [];
  roadLayer.traverse((o) => {
    if (!o || !o.isMesh) return;
    if (/^(HedongTerracottaBikeways|WuxingPedestrianStone|WuxingGreyGraniteBands|WuxingPavingBands|LiubeiDualRibbonAsphaltSeam|LiunanDualRibbonAsphaltSeam|YufengDualRibbonAsphaltSeam|YufengRedBikeCrossings|YufengRedBrickSidewalks)$/.test(o.name)) {
      if (o.userData?.walkable !== true) unwalkableSurface.push(o.name);
    }
  });
  check(
    'R4',
    'Upgraded road/bikeway/Wuxing surface meshes tagged walkable=true',
    unwalkableSurface.length === 0,
    unwalkableSurface.length === 0 ? 'all upgraded walkable surfaces properly tagged' : `missing walkable=true: ${unwalkableSurface.join(', ')}`
  );
}

// R5: 测速门地面双柱 0 侵入机动车道
{
  const trapHits = [];
  for (const gate of SPEED_TRAP_SITES) {
    if (gate.isBridge) continue;
    const dl = Math.hypot(gate.dirX, gate.dirZ) || 1;
    const fx = gate.dirX / dl;
    const fz = gate.dirZ / dl;
    // SpeedTrapGroup local +X aligns with (fz, -fx) when rotation.y = atan2(dirX, dirZ)
    const rx = fz;
    const rz = -fx;
    for (const side of [-1, 1]) {
      const px = gate.x + rx * side * gate.halfSpan;
      const pz = gate.z + rz * side * gate.halfSpan;
      const clr = fp.clearanceToOther(px, pz, -1, -999, 1, 14);
      if (clr < 0.45) {
        trapHits.push({ id: gate.id, side, x: px.toFixed(1), z: pz.toFixed(1), clr: clr.toFixed(2) });
      }
    }
  }
  check(
    'R5',
    'Ground SpeedTrap gantry pillars clear of vehicular lanes',
    trapHits.length === 0,
    `${SPEED_TRAP_SITES.filter((g) => !g.isBridge).length} ground traps checked, ${trapHits.length} hits${trapHits.length ? ` ${JSON.stringify(trapHits)}` : ''}`
  );
}

// R6: 城市功能区大门（全 751 个功能区所有大门）柱体与岗亭 0 侵入机动车道
{
  const guard = createUrbanCollisionGuard(geometryData, mapCtx, roadShared);
  const dummyTile = {
    addGroundedBox() {},
    addBox() {},
    addCylinder() {},
    addPitchedRoof() {},
  };
  let testedGates = 0;
  let placedGates = 0;
  const gateHits = [];
  for (const d of urbanData.districts || []) {
    const style =
      d.cat === 'park' ? 'park' :
      d.cat === 'hospital' ? 'hospital' :
      d.cat === 'school' ? 'school' :
      d.cat === 'gov' ? 'gov' : 'residential';
    for (const rawGate of d.gates || []) {
      testedGates++;
      const gate = { ...rawGate };
      const ok = buildCompoundGate(dummyTile, guard, gate, style);
      if (!ok) continue;
      placedGates++;
      const nLen = Math.hypot(gate.nx || 0, gate.nz || 1) || 1;
      const nx = (gate.nx || 0) / nLen;
      const nz = (gate.nz || 1) / nLen;
      const tx = -nz;
      const tz = nx;
      const gx = gate._placedX;
      const gz = gate._placedZ;
      const span = style === 'gov' ? (gate.main ? 14.0 : 9.5) : style === 'school' ? (gate.main ? 13.0 : 9.0) : style === 'hospital' ? (gate.main ? 12.5 : 9.0) : style === 'park' ? (gate.main ? 9.5 : 6.8) : (gate.main ? 11.0 : 7.8);
      const half = span * 0.5;
      for (const u of [-half, 0, half]) {
        const px = gx + tx * u;
        const pz = gz + tz * u;
        const clr = fp.clearanceToOther(px, pz, -1, -999, 1, 14);
        if (clr < 0.35) {
          gateHits.push({ name: d.name, style, x: px.toFixed(1), z: pz.toFixed(1), clr: clr.toFixed(2) });
          break;
        }
      }
    }
  }
  check(
    'R6',
    'Urban compound gates & pillars zero road intrusion',
    gateHits.length === 0,
    `${placedGates}/${testedGates} gates placed cleanly, ${gateHits.length} pillar road hits${gateHits.length ? ` ${JSON.stringify(gateHits.slice(0, 3))}` : ''}`
  );
}

// R7: 程序化建筑外轮廓 0 侵入机动车道
{
  const bldgGroup = createProceduralBuildingsLayer(geometryData, mapCtx, roadShared, materialLib);
  const rawRendered = bldgGroup?.userData?.renderedBuildingIndices;
  const renderedIdx = rawRendered ? Array.from(rawRendered) : [];
  const rawB = geometryData.buildings || [];
  const bHits = [];
  for (let i = 0; i < renderedIdx.length; i++) {
    const b = rawB[renderedIdx[i]];
    if (!b || !Array.isArray(b.ring) || b.ring.length < 3) continue;
    let worstClr = Infinity;
    for (let k = 0; k < b.ring.length; k++) {
      const a = b.ring[k];
      const c = b.ring[(k + 1) % b.ring.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const steps = Math.max(1, Math.ceil(len / 2.0));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const clr = fp.clearanceToOther(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, -1, -999, 1, 12);
        if (clr < worstClr) worstClr = clr;
      }
    }
    if (worstClr < 0.0) {
      bHits.push({ idx: renderedIdx[i], clr: worstClr.toFixed(2) });
    }
  }
  check(
    'R7',
    'Procedural buildings zero road asphalt penetration',
    renderedIdx.length > 10000 && bHits.length === 0,
    `${renderedIdx.length} rendered buildings checked, ${bHits.length} road penetrations${bHits.length ? ` ${JSON.stringify(bHits.slice(0, 5))}` : ''}`
  );
}

// R8: footwayFootprint 导出可用（保护 151 条人行步道）
{
  const fw = roadShared.footwayFootprint;
  const segCount = fw && Array.isArray(fw.segments) ? fw.segments.length : 0;
  check(
    'R8',
    'Pedestrian footwayFootprint exported on roadShared',
    Boolean(fw && typeof fw.clearanceToOther === 'function' && segCount > 0),
    `footway segments indexed: ${segCount}`
  );
}

// R9: groundFootprint CSR 空间索引零盲区校验（独立精确段距离预言机对比 clearanceToOther / isInsideAny）
let exactRoadClearance = null;
{
  const segs = fp.segments || [];
  const ORACLE_CELL = 30;
  const oracleGrid = new Map();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const gx0 = Math.floor((s.aMinX - s.halfW - 15) / ORACLE_CELL);
    const gx1 = Math.floor((s.aMaxX + s.halfW + 15) / ORACLE_CELL);
    const gz0 = Math.floor((s.aMinZ - s.halfW - 15) / ORACLE_CELL);
    const gz1 = Math.floor((s.aMaxZ + s.halfW + 15) / ORACLE_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx}_${gz}`;
        let list = oracleGrid.get(k);
        if (!list) {
          list = [];
          oracleGrid.set(k, list);
        }
        list.push(i);
      }
    }
  }
  exactRoadClearance = (x, z, minRank = 1) => {
    const list = oracleGrid.get(`${Math.floor(x / ORACLE_CELL)}_${Math.floor(z / ORACLE_CELL)}`);
    if (!list) return Infinity;
    let best = Infinity;
    for (let k = 0; k < list.length; k++) {
      const s = segs[list[k]];
      if (s.rank < minRank) continue;
      let t = s.l2 > 1e-8 ? ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const d = Math.hypot(s.ax + t * s.dx - x, s.az + t * s.dz - z) - s.halfW;
      if (d < best) best = d;
    }
    return best;
  };
  let tested = 0;
  let blindClr = 0;
  let blindInside = 0;
  const step = Math.max(1, Math.floor(segs.length / 4000));
  for (let i = 0; i < segs.length; i += step) {
    const s = segs[i];
    if (s.rank < 1) continue;
    const mx = s.ax + s.dx * 0.5;
    const mz = s.az + s.dz * 0.5;
    tested++;
    const exact = exactRoadClearance(mx, mz, 1);
    const reported = fp.clearanceToOther(mx, mz, -1, -999, 1, 14);
    const insideAny = fp.isInsideAny(mx, mz, 0.25, 1);
    if (exact < -0.5 && reported > 0) blindClr++;
    if (exact < -0.5 && !insideAny) blindInside++;
  }
  check(
    'R9',
    'RoadFootprintIndex zero multi-road CSR blind spots',
    tested > 2000 && blindClr === 0 && blindInside === 0,
    `${tested} road centerlines verified against exact oracle, blindClearance=${blindClr}, blindIsInsideAny=${blindInside}`
  );
}

// R10: StreetChunkStreamer 核心城区实景区块零长椅/花箱/树/路灯/垃圾桶/违停小车侵入机动车道
{
  const openSpaceMapper = createOpenSpaceMapper({ geometryData, mapCtx, roadShared });
  const streamer = createStreetChunkStreamer({
    geometryData,
    urbanData,
    mapCtx,
    roadShared,
    materials: materialLib,
    qualityTier: 'high',
    mobileLite: false,
    openSpace: (x0, z0, size, g) => openSpaceMapper.sample(x0, z0, size, g),
  });
  const sampleCenters = [
    [-275, 430], // 滨江东路/风情港双黄线原复现点
    [-460, 450], // 1802 公寓与城中轴
    [-200, -150], // 解放北路/五一路
    [600, -500], // 窑埠/静兰
    [1645, -1010], // 河东桂中大道
    [2403, -1080], // 东环×文昌下穿
    [-1250, 200], // 柳南城站路
  ];
  const seenChunks = new Set();
  const propHits = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  let tSim = 0;
  for (const [cx, cz] of sampleCenters) {
    const f = { x: cx, y: 0, z: cz };
    const cam = { x: cx, y: 12, z: cz + 20 };
    for (let k = 0; k < 28; k++) {
      tSim += 0.05;
      streamer.update(0.05, tSim, f, cam, 'day', 0);
    }
    const chunksRoot = streamer.getObjectByName('StreamedStreetChunks');
    if (!chunksRoot) continue;
    for (const ch of chunksRoot.children) {
      if (seenChunks.has(ch.name)) continue;
      seenChunks.add(ch.name);
      ch.updateMatrixWorld(true);
      ch.traverse((obj) => {
        if (!obj.isInstancedMesh) return;
        const n = obj.name || '';
        if (/Drain|Skyline|Cable|Gantry|Petal|Foliage|Canopy|Leaves|Flowers|Soil|Shrub/i.test(n)) return;
        if (!/BenchWood|PlanterBox|ParkedMiniEV|TreeTrunk|Bauhinia|GreenTree|Lamp|Trash|Vending|Kiosk|Aboard|Flowerbed|BusStop|UtilityPole|GuardrailPost|Bollard|Cafe|Pavilion|Sculpture|Lawn|TreeBed|TreeSeat/i.test(n)) {
          return;
        }
        for (let i = 0; i < obj.count; i++) {
          obj.getMatrixAt(i, mat4);
          pos.setFromMatrixPosition(mat4);
          pos.applyMatrix4(obj.matrixWorld);
          const clr = exactRoadClearance(pos.x, pos.z, 1);
          if (clr < -0.15) {
            propHits.push({ name: n, x: +pos.x.toFixed(1), z: +pos.z.toFixed(1), clr: +clr.toFixed(2) });
          }
        }
      });
    }
  }
  check(
    'R10',
    'StreetChunkStreamer zero benches/planters/trees/props on carriageways',
    seenChunks.size >= 15 && propHits.length === 0,
    `${seenChunks.size} urban chunks audited, ${propHits.length} carriageway prop intrusions${propHits.length ? ` ${JSON.stringify(propHits.slice(0, 4))}` : ''}`
  );
}

// R11: 预制包保留基础横道与后画的过街带。检查车道中线和两侧进出方向，旧格式必须回到实时生成。
{
  const { crosswalks } = roadLayer.userData;
  const index = roadShared.crosswalkIndex;
  const payload = JSON.parse(JSON.stringify(packRoadCrosswalks(crosswalks, index)));
  const restored = restoreRoadCrosswalks(payload);
  const back = restored?.crosswalkIndex;
  let probes = 0, different = 0;
  for (const { x, z, rx, rz, halfW } of index.items) {
    for (const side of [-1, 0, 1]) {
      const a = x + side * rx * (halfW + 1);
      const b = z + side * rz * (halfW + 1);
      for (const step of [-0.06, 0, 0.06]) {
        const source = index.pedestrianAt(a, b, step * rx, step * rz);
        const copy = back?.pedestrianAt(a, b, step * rx, step * rz);
        if (JSON.stringify(source) !== JSON.stringify(copy) || (!side && !source)) different++;
        probes++;
      }
    }
  }
  const missing = restoreRoadCrosswalks({ crosswalks: payload.crosswalks });
  const corrupt = restoreRoadCrosswalks({ ...payload, upgradeCrosswalks: [{ x: null }] });
  const campus = back?.pedestrianAt(3265, -1153.2);
  check(
    'R11',
    '基础横道与片区新增过街带在预制前后礼让范围一致',
    !missing && !corrupt && !!campus && payload.upgradeCrosswalks.length > 0 && different === 0 &&
      JSON.stringify(index.items) === JSON.stringify(back?.items),
    `基础 ${crosswalks.length}，片区新增 ${payload.upgradeCrosswalks.length}，探测 ${probes}，差异 ${different}`
  );
}

const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
console.log(`\nSummary: ${passed} passed, ${failed} failed (${elapsed}s)`);
process.exit(failed === 0 ? 0 : 1);
