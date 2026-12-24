import { buildCrosswalkSpatialIndex, packRoadCrosswalks, restoreRoadCrosswalks } from './CrosswalkIndex.js';
import { createRoadBuckets, createRoadMeshWriter, FINAL_SURFACE_UV } from './RoadSurfaceMesh.js';
import { worldChecksum } from '../BakedWorldSignature.js';
import { buildRoadFootprintIndex } from './RoadFootprintIndex.js';
import { createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';
import { isWenchangApproach } from './WenchangUnderpass.js';
import * as THREE from 'three';
import { addBayviewCrossing } from '../transit/BayviewAccess.js';
import { PLINTH_BOUNDS, isInsidePlinth } from '../MapBounds.js';
import { getLandmarkExclusionZone } from '../LandmarkExclusions.js';
import { splitMeshIntoTiles, splitInstancedIntoTiles } from '../../engine/DetailTiler.js';
import { encodeLzgMeshes, tagMaterialsForBake } from '../../engine/BakedChunkFormat.js';
import {
  getCoreAxisSyntheticRoads,
  getCoreAxisRoadProfile,
  isWenchangWestParallelSlipSegment,
  shouldSuppressCoreAxisCrosswalk,
  getCoreAxisBridgeRampSpan,
  emitCoreAxisSegmentMarkings,
  buildCoreAxisRoadUpgrades,
} from './CoreAxisRoadUpgrade.js';
import {
  getHedongRoadProfile,
  shouldSuppressHedongCrosswalk,
  emitHedongSegmentMarkings,
  buildHedongAxisRoadUpgrades,
} from './HedongAxisRoadUpgrade.js';
import {
  getLiunanRoadProfile,
  shouldSuppressLiunanCrosswalk,
  emitLiunanSegmentMarkings,
  buildLiunanRoadUpgrades,
} from './LiunanRoadUpgrade.js';
import {
  getLiubeiRoadProfile,
  shouldSuppressLiubeiCrosswalk,
  emitLiubeiSegmentMarkings,
  buildLiubeiRoadUpgrades,
} from './LiubeiRoadUpgrade.js';
import {
  getYufengRoadProfile,
  shouldSuppressYufengCrosswalk,
  emitYufengSegmentMarkings,
  buildYufengRoadUpgrades,
} from './YufengRoadUpgrade.js';

/**
 * 阶段 1.4（全城 CAD 级精修版）：真正立体的全城道路系统（独立 ES Module + 独立 THREE.Group）
 * 核心几何保证（彻底杜绝全图任何角落的乱窜、穿插、切路、蘑菇头）：
 *  1. 全城机动车道胶囊空间索引（RoadFootprintIndex）：任意人行道、路缘石、步行道、标线、路灯、护栏、格栅
 *     在生成前均执行精确 2D 距离裁剪，绝不侵入任何其他机动车道；
 *  2. 取消粗糙八边形路口补丁，改用与车行道严格等宽的平顺圆角接头 + 统一微层级高程，T/X/Y 路口严丝合缝；
 *  3. 路口与平行双幅车道附近自动加密至 1.8m 采样，人行道动态收窄并在裁切端点自动封闭石质端面；
 *  4. 步行道（footway）遇机动车道自动精准截断于路缘外侧，绝不横穿切入机动车道；
 *  5. 斑马线与停止线严格经全宽度净空校验后才落位，所有纵线在停止线前精准断开；
 *  6. 仅保留真实长跨高架立交（>=65m）并避让底层路网布墩，短涵洞与公园人行桥平滑并入地面路网。
 */

// 阶段 4.1 风情港上层大平台/停车楼/浮雕门楼下穿覆盖区（柳江路 X∈[-564,-290]），跳过地面高杆路灯防戳穿露台板面
const FENGQING_COVER_ROAD_POLY = [
  [-284.3, 433.3],
  [-312.7, 437.9],
  [-350.1, 443.3],
  [-446.3, 454.4],
  [-520.0, 464.3],
  [-535.4, 466.1],
  [-566.0, 469.7],
];

function isUnderFengqingCover(x, z) {
  if (x < -564 || x > -290 || z < 420 || z > 480) return false;
  let minSq = Infinity;
  for (let k = 0; k < FENGQING_COVER_ROAD_POLY.length - 1; k++) {
    const ax = FENGQING_COVER_ROAD_POLY[k][0];
    const az = FENGQING_COVER_ROAD_POLY[k][1];
    const bx = FENGQING_COVER_ROAD_POLY[k + 1][0];
    const bz = FENGQING_COVER_ROAD_POLY[k + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < minSq) minSq = dSq;
  }
  return minSq < 12 * 12;
}

/**
 * 阶段 4 滨江地标前场/亲水入口步行衔接区（跳过临江路缘白色防撞护栏，避免隔断庙前广场、放生台、码头、
 * 沙滩与滨江大台阶的步行人流与视觉通廊）。
 */
function isInWaterfrontLandmarkFrontage(x, z) {
  // 1) 西来古寺山门与半圆放生台滨江西路前场（含南北过渡余裕，消除残段）
  if (x >= -1415 && x <= -1290 && z >= -245 && z <= -120) return true;
  // 2) 东门城楼、东门古码头与东台滨江公园滨江东路前场
  if (x >= -50 && x <= 145 && z >= 235 && z <= 380) return true;
  // 3) 金沙角同心圆入口广场、波浪广场与人工沙滩滨江东路前场
  if (x >= 235 && x <= 470 && z >= -170 && z <= 170) return true;
  // 4) 市委东门滨江景观长廊与 4 处入口大石阶滨江东路前场
  if (x >= 195 && x <= 285 && z >= -1575 && z <= -1360) return true;
  // 5) 风情港滨江前场（防御性覆写）
  if (x >= -585 && x <= -155 && z >= 420 && z <= 555) return true;
  // 6) 窑埠古镇滨江前场（防御性覆写）
  if (x >= 875 && x <= 1045 && z >= -690 && z <= -185) return true;
  // 7) 白沙白帆广场滨江前场（防御性覆写）
  if (x >= 650 && x <= 810 && z >= -3820 && z <= -3580) return true;
  return false;
}

export const ROAD_SPECS = {
  motorway: {
    rank: 5,
    deckLift: 0.186,
    curbH: 0.16,
    curbW: 0.22,
    sidewalkW: 1.8,
    hasSidewalk: true,
    doubleYellow: true,
    edgeLines: true,
    laneDashes: true,
    grates: true,
    lamps: true,
    asphaltMat: 'roadAsphalt',
  },
  primary: {
    rank: 4,
    deckLift: 0.184,
    curbH: 0.16,
    curbW: 0.22,
    sidewalkW: 2.5,
    hasSidewalk: true,
    doubleYellow: true,
    edgeLines: true,
    laneDashes: true,
    grates: true,
    lamps: true,
    asphaltMat: 'roadAsphalt',
  },
  secondary: {
    rank: 3,
    deckLift: 0.182,
    curbH: 0.16,
    curbW: 0.22,
    sidewalkW: 1.9,
    hasSidewalk: true,
    doubleYellow: true,
    edgeLines: false,
    laneDashes: true,
    grates: true,
    lamps: true,
    asphaltMat: 'roadAsphalt',
  },
  residential: {
    rank: 2,
    deckLift: 0.180,
    curbH: 0.16,
    curbW: 0.22,
    sidewalkW: 1.2,
    hasSidewalk: true,
    doubleYellow: false,
    edgeLines: false,
    laneDashes: false,
    grates: false,
    lamps: false,
    asphaltMat: 'roadAsphalt',
  },
  service: {
    rank: 1,
    deckLift: 0.178,
    curbH: 0.16,
    curbW: 0.22,
    sidewalkW: 0.9,
    hasSidewalk: true,
    doubleYellow: false,
    edgeLines: false,
    laneDashes: false,
    grates: false,
    lamps: false,
    asphaltMat: 'roadAsphalt',
  },
  footway: {
    rank: 0,
    deckLift: 0.118,
    curbH: 0.025,
    curbW: 0.10,
    sidewalkW: 0,
    hasSidewalk: false,
    doubleYellow: false,
    edgeLines: false,
    laneDashes: false,
    grates: false,
    lamps: false,
    asphaltMat: 'roadFootway',
  },
};

function isInsideCraftedSchoolRoadExclusion(x, z, isShewanRd = false) {
  if (isShewanRd) {
    // 社湾路（OSM 将校内山谷大道误标为二级公路直穿柳职大社湾校区大门墙）：
    // 保留西北门外社湾路主干道（距门外 >= 10.5m）与东南校外段，彻底裁除切穿白大理石校名墙与山谷校园段
    const outDistFromGate = (x - 2857.0) * -0.592 + (z - 1345.3) * -0.806;
    if (outDistFromGate <= 10.5 && x >= 2815 && x <= 3590 && z >= 1315 && z <= 2010) {
      return true;
    }
  }
  const zHit = getLandmarkExclusionZone(x, z);
  if (!zHit) return false;
  if (zHit.id === 'liutie-yizhong') {
    // 完整保留北侧城站路主干道（Z <= 1402），彻底裁除侵入北大门入校前坪、拱洞及校内的斜向支路车道、白线与马路牙子
    return z >= 1412.0;
  }
  if (zHit.isCraftedSchool) {
    return true;
  }
  return false;
}

function clipRunOutsideCraftedSchools(run, road) {
  if (!run || run.length < 2) return [];
  const isShewanRd = Boolean(road.name && String(road.name).includes('社湾'));
  // 完整保留市政主次干道（城站路、东环大道、文昌路、学院路、康顺路等），仅裁除侵入精雕校园内部的无名/支路车道与路缘石（及穿入柳职大社湾校区的社湾路校内段）
  const isMinorOrUnnamed =
    !road.name ||
    road.kind === 'residential' ||
    road.kind === 'service' ||
    road.kind === 'footway' ||
    isShewanRd;
  if (!isMinorOrUnnamed) return [run];

  const outRuns = [];
  let cur = [];
  for (let i = 0; i + 1 < run.length; i++) {
    const a = run[i];
    const b = run[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(segLen / 1.5));
    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / steps;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      const blocked = isInsideCraftedSchoolRoadExclusion(px, pz, isShewanRd);
      if (!blocked) {
        if (cur.length === 0 || Math.hypot(px - cur[cur.length - 1][0], pz - cur[cur.length - 1][1]) >= 0.35) {
          cur.push([px, pz]);
        }
      } else if (cur.length >= 2) {
        outRuns.push(cur);
        cur = [];
      } else {
        cur = [];
      }
    }
  }
  if (cur.length >= 2) outRuns.push(cur);
  return outRuns;
}

export function createRoadNetworkLayer(geometryData, mapCtx, materialLib, opts = {}) {
  const gen = createRoadNetworkGenerator(geometryData, mapCtx, materialLib, opts);
  let step = gen.next();
  while (!step.done) {
    step = gen.next();
  }
  return step.value;
}

export async function createRoadNetworkLayerAsync(
  geometryData,
  mapCtx,
  materialLib,
  { yieldIfNeeded = null, onProgress = null, qualityTier = null, mobileLite = undefined, onLayout = null, plan = null, resumeLayout = null } = {}
) {
  const gen = createRoadNetworkGenerator(geometryData, mapCtx, materialLib, {
    qualityTier,
    mobileLite,
    onLayout,
    plan,
    resumeLayout,
  });
  let step = gen.next();
  while (!step.done) {
    if (onProgress && step.value && typeof step.value === 'object') {
      onProgress(step.value);
    }
    if (typeof yieldIfNeeded === 'function') {
      await yieldIfNeeded();
    }
    step = gen.next();
  }
  return step.value;
}

function createFastMapCtx(mapCtx) {
  if (!mapCtx || typeof mapCtx.isInRiver !== 'function' || typeof mapCtx.distanceToRiverShore !== 'function') {
    return mapCtx;
  }
  const CELL = 8;
  const INV_CELL = 1 / CELL;
  const minX = PLINTH_BOUNDS.minX + 100;
  const maxX = PLINTH_BOUNDS.maxX - 100;
  const minZ = PLINTH_BOUNDS.minZ + 100;
  const maxZ = PLINTH_BOUNDS.maxZ - 100;
  const cols = Math.ceil((maxX - minX) * INV_CELL);
  const rows = Math.ceil((maxZ - minZ) * INV_CELL);
  const cache = new Uint8Array(cols * rows); // 0=unknown, 1=allDry, 2=allWet, 3=boundary
  const origIsInRiver = mapCtx.isInRiver;
  const origDistShore = mapCtx.distanceToRiverShore;

  function fastIsInRiver(x, z) {
    if (x < minX || x >= maxX || z < minZ || z >= maxZ) {
      return origIsInRiver(x, z);
    }
    const ix = Math.floor((x - minX) * INV_CELL);
    const iz = Math.floor((z - minZ) * INV_CELL);
    const idx = iz * cols + ix;
    let st = cache[idx];
    if (st === 1) return false;
    if (st === 2) return true;
    if (st === 3) return origIsInRiver(x, z);
    // 8m 单元格半对角线为 5.657m；仅当中心到全部河岸线 > 6.2m 时整格恒干/恒湿（100% 数学精确）
    const cx = minX + (ix + 0.5) * CELL;
    const cz = minZ + (iz + 0.5) * CELL;
    if (origDistShore(cx, cz, 6.4) > 6.2) {
      st = origIsInRiver(cx, cz) ? 2 : 1;
      cache[idx] = st;
      return st === 2;
    }
    cache[idx] = 3;
    return origIsInRiver(x, z);
  }

  const wrapped = Object.create(mapCtx);
  wrapped.isInRiver = fastIsInRiver;
  return wrapped;
}

// 路面数学和挤出只依赖地形与路网。同步、分帧、后台三条路径共用这一份代码。
// 材质、地区精修、灯光与场景对象统一在主线程装配。
function* prepareGroundRoadLayout(geometryData, mapCtx) {
  const syntheticCoreRoads = getCoreAxisSyntheticRoads();
  const rawRoads = syntheticCoreRoads.length > 0
    ? [...(geometryData.roads || []), ...syntheticCoreRoads]
    : (geometryData.roads || []);
  const groundRoads = [];
  const riverBridgeApproaches = [];
  const viaductCandidates = [];
  const creekBridges = [];
  const stage3Endpoints = [];

  // 0. 预收集所有非桥梁地面车行道的起止端点，用于精准识别“两端直连地面的浅地下通道/涵洞短桥”
  //    （例如飞鹅路穿过地下人行通道的 43m~59m 短跨，不应抬成 +5.2m 悬空断头，应顺滑并入地面道路！）
  const rawGroundEndpoints = [];
  for (let i = 0; i < rawRoads.length; i++) {
    const r = rawRoads[i];
    if (!r.path || r.path.length < 2 || r.bridge || r.kind === 'footway') continue;
    rawGroundEndpoints.push(r.path[0], r.path[r.path.length - 1]);
  }
  const groundEndGrid = buildRawEndGrid(rawGroundEndpoints, 12);

  // 1. 路网清洗与精确分类：
  //    - 主百里柳江跨江桥（跨水长度 > 45m）：仅建桥头引道衔接台，主桥体留给阶段 3 独立精雕；
  //    - 竹鹅溪等小支流跨溪小桥（0 < 跨水长度 <= 45m）：移交 ViaductAndCreekBridgeLayer 完整贯通；
  //    - 陆地浅地下通道/短涵洞（layer===1、长度<68m、两端均直连地面道路端点）：顺滑并入地面道路，彻底杜绝半空断头！
  //    - 真正的多层立交与长跨高架（含 L2/L3 全部短连接跨）：移交 ViaductAndCreekBridgeLayer 真多层精雕。
  let nextRoadId = 1;
  for (let i = 0; i < rawRoads.length; i++) {
    const r = rawRoads[i];
    if (!r.path || r.path.length < 2) continue;
    const spec = ROAD_SPECS[r.kind] || ROAD_SPECS.residential;

    let anyIn = false;
    for (const [x, z] of r.path) {
      if (isInsidePlinth(x, z, 80)) {
        anyIn = true;
        break;
      }
    }
    if (!anyIn) continue;

    const rawLen = polylineLength(r.path);
    if (rawLen < 4.0) continue;

    if (r.bridge) {
      const wetLen = measureWetLength(r.path, mapCtx);
      if (wetLen > 45) {
        riverBridgeApproaches.push({ road: r, spec, id: nextRoadId++ });
        stage3Endpoints.push(
          { x: r.path[0][0], z: r.path[0][1] },
          { x: r.path[r.path.length - 1][0], z: r.path[r.path.length - 1][1] }
        );
        continue;
      }
      if (wetLen > 0) {
        creekBridges.push({ road: r, spec, id: nextRoadId++ });
        continue;
      }

      const layerNum = Number(r.layer || 1);
      const startTouchesGround = groundEndGrid.hasNear(r.path[0][0], r.path[0][1], 3.0);
      const endTouchesGround = groundEndGrid.hasNear(
        r.path[r.path.length - 1][0],
        r.path[r.path.length - 1][1],
        3.0
      );
      const isShallowUnderpassSlab =
        layerNum === 1 && rawLen < 68 && startTouchesGround && endTouchesGround;

      // 真正的高架/立交：排除仅跨地下人行通道的地面短段，保留所有 L2/L3 及真实立交匝道
      const isNamedInterchange = Boolean(r.name && (r.name.includes('立交') || r.name.includes('桥') || r.name.includes('潭中')));
      if (
        spec.rank >= 1 &&
        !isShallowUnderpassSlab &&
        (layerNum >= 2 || rawLen >= 22 || isNamedInterchange)
      ) {
        viaductCandidates.push({ road: r, spec, id: nextRoadId++ });
        continue;
      }
    }

    const rawDryRuns = clipPolylineToDryPlinth(r.path, mapCtx);
    const clippedRuns = [];
    for (const dryRun of rawDryRuns) {
      const subRuns = clipRunOutsideCraftedSchools(dryRun, r);
      for (const sr of subRuns) clippedRuns.push(sr);
    }
    for (const run of clippedRuns) {
      if (run.length < 2) continue;
      if (polylineLength(run) < 4.5) continue;
      // Keep the stable road id for the custom-built approach, including its place in
      // deterministic street furniture placement on the rest of the map.
      const id = nextRoadId++;
      if (isWenchangApproach(r)) continue;
      const coreProfile =
        getCoreAxisRoadProfile(r) ||
        getHedongRoadProfile(r) ||
        getLiunanRoadProfile(r) ||
        getLiubeiRoadProfile(r) ||
        getYufengRoadProfile(r);
      const clampedW =
        coreProfile && Number.isFinite(coreProfile.width)
          ? coreProfile.width
          : clampRoadWidth(r.width, r.kind);
      const beveledRun = bevelSharpCorners(run, clampedW * 0.5);
      groundRoads.push({
        id,
        kind: r.kind,
        name: r.name || '',
        width: clampedW,
        spec,
        path: beveledRun,
        isTunnel: Boolean(r.tunnel),
        isBridge: Boolean(r.bridge),
        layer: Number(r.layer || 0),
        coreProfile,
      });
    }
    if ((i & 63) === 63) yield { phase: 'classify', ratio: (i + 1) / Math.max(1, rawRoads.length) };
  }
  yield { phase: 'classify_done', ratio: 1 };

  // 1.2 清洗孤立短断头 GIS 支路毛刺（无路名、长度 < 22m、且至少有一端悬空未连接其他车行道的 service / residential 残桩）
  const cleanupStats = {
    removedDeadEndStubs: 0,
    crushedUnderRampSegs: 0,
    droppedFootwayFragments: 0,
    keptFootways: 0,
    junctionCornerFillets: 0,
  };
  {
    const stubCheckRoads = groundRoads.filter((r) => r.spec.rank >= 1 && r.path && r.path.length >= 2);
    const stubIndex = buildRoadFootprintIndex(stubCheckRoads, 1);
    const keepRoads = [];
    for (let i = 0; i < groundRoads.length; i++) {
      const r = groundRoads[i];
      if (
        (r.kind === 'service' || r.kind === 'residential') &&
        (!r.name || !r.name.trim()) &&
        !r.isBridge &&
        !r.isTunnel
      ) {
        const len = polylineLength(r.path);
        if (len < 22.0) {
          const p0 = r.path[0];
          const p1 = r.path[r.path.length - 1];
          const c0 = stubIndex.clearanceToOther(p0[0], p0[1], r.id, -999, 1, 10, 2);
          const c1 = stubIndex.clearanceToOther(p1[0], p1[1], r.id, -999, 1, 10, 2);
          if (c0 > 3.5 || c1 > 3.5) {
            cleanupStats.removedDeadEndStubs++;
            continue;
          }
        }
      }
      keepRoads.push(r);
    }
    groundRoads.length = 0;
    for (let i = 0; i < keepRoads.length; i++) groundRoads.push(keepRoads[i]);
  }

  // 1.5 构建精确 TerrainSurfaceMesh 三角面高程采样器（与 TerrainAndRiverLayer 完全一致的网格对角线 + partial 岸线三角网）
  const terrainSampler = buildTerrainMeshSampler(mapCtx);
  yield { phase: 'terrain_sampler' };

  // 2. 首轮建立全城机动车道粗索引，用于识别交叉区与地形坡度变化并进行自适应精细加密
  const coarseFootprint = buildRoadFootprintIndex(groundRoads, 1, false);
  yield { phase: 'coarse_footprint' };

  for (let ri = 0; ri < groundRoads.length; ri++) {
    const road = groundRoads[ri];
    road.pts = adaptiveResamplePolyline(road, coarseFootprint, terrainSampler);
    if ((ri & 31) === 31) yield { phase: 'resample', ratio: (ri + 1) / Math.max(1, groundRoads.length) };
  }

  // 3. 基于加密后的真实顶点重建高精度全城机动车道空间裁剪网（RoadFootprintIndex）及人行步道保护索引
  const footprint = buildRoadFootprintIndex(groundRoads, 1);
  yield { phase: 'footprint' };

  // 3.5 预计算每条道路的精确高程骨架（严格高于全部局部地形三角面 + 平地公园层，供斑马线与路面挤出完全共享）
  for (let ri = 0; ri < groundRoads.length; ri++) {
    const road = groundRoads[ri];
    if (!road.pts || road.pts.length < 2) continue;
    const microBias = ((road.id % 17) - 8) * 0.0012;
    const halfW = road.width * 0.5;
    const totalW = halfW + road.spec.curbW + (road.spec.hasSidewalk ? road.spec.sidewalkW : 0);
    road.microBias = microBias;
    road.frames = computeRibbonFrames(
      road.pts,
      halfW,
      totalW,
      road.spec.deckLift + microBias,
      terrainSampler,
      mapCtx
    );
    if ((ri & 31) === 31) yield { phase: 'frames', ratio: (ri + 1) / Math.max(1, groundRoads.length) };
  }

  // 3.55 全城地面交叉口共享标高顺平：消除坡地/临江交叉口相交道路间的高差台阶与四角人行道垂直断崖（向路口外 16m 平滑渐变）
  harmonizeGroundJunctionDeckHeights(groundRoads, footprint);
  yield { phase: 'harmonize_junctions' };

  // 3.6 支路汇入主次干道高程顺平：确保低等级支路/小路在汇入主次干道处绝不高于主路形成浅色盖面，且不低于坡地地形
  harmonizeMinorRoadDeckHeights(groundRoads, terrainSampler);
  yield { phase: 'harmonize_minor' };

  // 4. 精确段对段（Segment-Segment）+ T字端点检测全城真实交叉口
  const junctions = detectTrueJunctions(groundRoads, footprint, mapCtx);
  yield { phase: 'junctions' };

  return {
    groundRoads, viaductCandidates, creekBridges, riverBridgeApproaches, stage3Endpoints,
    junctions, cleanupStats, terrainSampler, footprint,
  };
}

function* planGroundRoads(geometryData, mapCtx, isMobileLite, onLayout, resumeLayout) {
  // 已拿到布局却未收到路面时，复用中心线、路口、高程和桥梁使用的净空索引。
  // 从生成引桥三角形开始恢复，避免重做全城分级、重采样和路口顺平。
  const {
    groundRoads, viaductCandidates, creekBridges, riverBridgeApproaches, stage3Endpoints,
    junctions, cleanupStats, terrainSampler, footprint,
  } = resumeLayout
    ? { ...resumeLayout, terrainSampler: buildTerrainMeshSampler(mapCtx) }
    : yield* prepareGroundRoadLayout(geometryData, mapCtx);

  const buckets = createRoadBuckets();

  const instances = {
    grates: [],
    guardrailPosts: [],
    guardrailBars: [],
    lampPoles: [],
    lampArms: [],
    lampHeads: [],
  };

  // 5.5 先生成阶段 3 主跨江大桥桥头引道衔接台（平顺世界高程 + 双幅垂直齐平切面 + 中间无空洞无内护栏针刺 + 净空 >= 5.10m），
  //     并把含延展坡道的完整引道轮廓同步纳入高架投影索引，防止延伸坡道段内冒出路灯或斑马线！
  const { queryStage3Approach, approachRuns, shoreCutPlanes, shoreFallbackEnds } = buildBridgeHeadApproaches(
    riverBridgeApproaches,
    viaductCandidates,
    creekBridges,
    groundRoads,
    footprint,
    terrainSampler,
    mapCtx,
    buckets
  );
  // 建筑避让在桥头坡道确定后即可计算，无须等待路面挤出与五片区的标线。
  if (!resumeLayout) {
    onLayout?.({
      groundRoads, viaductCandidates, creekBridges, approachRuns, riverBridgeApproaches,
      stage3Endpoints, shoreCutPlanes, shoreFallbackEnds, junctions, cleanupStats: { ...cleanupStats },
    });
  }
  yield { phase: 'bridge_approaches' };

  // 6. 计算并校验全城所有合法斑马线与停止线（严格全宽净空，避开延伸桥头引道落坡段，先占位供纵线精准断开）
  const placedCrosswalks = buildValidatedCrosswalks(
    groundRoads,
    junctions,
    footprint,
    mapCtx,
    buckets,
    queryStage3Approach
  );
  const crosswalkIndex = buildCrosswalkSpatialIndex(placedCrosswalks, 24);
  const markingCtx = createRoadMarkingContext({
    footprint,
    crosswalkIndex,
    mapCtx,
    queryStage3Approach,
  });
  yield { phase: 'crosswalks' };

  // 6.5 预构建全城全部上跨桥梁/高架/跨溪桥/跨江引道（含平滑延展落坡段）投影索引，严禁底层路灯穿桥或桥下杂乱小支路人行道块凸出
  const elevatedProxyRoads = [];
  let elevIdx = 300000;
  for (const list of [viaductCandidates, creekBridges, riverBridgeApproaches]) {
    for (const item of list || []) {
      if (!item.road || !item.road.path || item.road.path.length < 2) continue;
      elevatedProxyRoads.push({
        id: elevIdx++,
        spec: item.spec,
        width: clampRoadWidth(item.road.width, item.road.kind) + 1.4,
        pts: item.road.path,
      });
    }
  }
  for (const run of approachRuns) {
    if (!run.pts || run.pts.length < 2) continue;
    elevatedProxyRoads.push({
      id: elevIdx++,
      spec: ROAD_SPECS.primary,
      width: run.halfW * 2 + 1.4,
      pts: run.pts,
    });
  }
  const viaductFootprint = buildRoadFootprintIndex(elevatedProxyRoads, 1, false);

  // 6.8 预先规划全城路口圆角人行道倒角及其精确切点裁剪表（使直路人行道精准止于圆弧切点 T_A/T_B，零断层、零重影、零突兀方角）
  const { fillets: plannedFillets, trimsByRoadSide } = planJunctionCornerFillets(
    groundRoads,
    junctions,
    footprint,
    queryStage3Approach
  );
  yield { phase: 'fillets_plan' };

  // 7. 逐条生成真 3D 立体路基（含等宽圆角接头与坡面实心路肩裙边）、平滑收窄人行道、无冲突标线与街道构件
  for (let ri = 0; ri < groundRoads.length; ri++) {
    const road = groundRoads[ri];
    if (!road.pts || road.pts.length < 2) continue;
    const microBias = road.microBias ?? ((road.id % 17) - 8) * 0.0012;
    if (road.spec.rank === 0) {
      extrudeTrimmedFootway(
        road,
        microBias,
        mapCtx,
        terrainSampler,
        footprint,
        buckets,
        queryStage3Approach,
        cleanupStats
      );
    } else {
      extrudeTrimmedVehicleRoad(
        road,
        microBias,
        mapCtx,
        terrainSampler,
        footprint,
        viaductFootprint,
        crosswalkIndex,
        buckets,
        instances,
        queryStage3Approach,
        cleanupStats,
        trimsByRoadSide,
        markingCtx,
        isMobileLite
      );
    }
    if ((ri & 15) === 15) yield { phase: 'extrude', ratio: (ri + 1) / Math.max(1, groundRoads.length) };
  }

  // 7.5 生成水密连续圆角街角倒角（含外扩沥青转角衬底 + 8 段圆弧路缘 + 与两侧人行道外缘 0mm 对齐的完整街角铺装）
  cleanupStats.junctionCornerFillets = emitJunctionCornerFillets(
    plannedFillets,
    terrainSampler,
    buckets,
    isMobileLite
  );
  yield { phase: 'fillets_emit' };

  return {
    data: {
      groundRoads, viaductCandidates, creekBridges, stage3Endpoints, cleanupStats, junctions,
      buckets, instances, approachRuns, shoreCutPlanes, shoreFallbackEnds, placedCrosswalks, elevatedProxyRoads,
    },
    local: { terrainSampler, footprint, queryStage3Approach, crosswalkIndex, markingCtx, viaductFootprint },
  };
}

// 后台不传采样闭包和临时空间索引。保留原始双精度坐标和交通标线的登记顺序。
export function buildRoadPlan(geometryData, mapCtx, mobileLite, onLayout, onProgress) {
  const steps = planGroundRoads(geometryData, createFastMapCtx(mapCtx), mobileLite, onLayout);
  let step = steps.next();
  while (!step.done) {
    onProgress?.(step.value);
    step = steps.next();
  }
  const { data, local: { markingCtx } } = step.value;
  data.markings = { arrows: markingCtx.emittedArrows, stats: markingCtx.stats };
  return data;
}

// 桥梁只依赖已确定的中心线、地面道路净空和桥台切面，不依赖逐三角形的路面。
export function prepareBridgeQueries(layout) {
  const { groundRoads, viaductCandidates, creekBridges, stage3Endpoints, shoreCutPlanes } = layout;
  const endpoints = [];
  for (const road of groundRoads) {
    if (road.spec.rank < 1 || !road.path || road.path.length < 2) continue;
    endpoints.push(road.path[0], road.path[road.path.length - 1]);
  }
  return {
    viaductCandidates, creekBridges, stage3Endpoints, shoreCutPlanes,
    groundEndGrid: buildRawEndGrid(endpoints, 12),
    groundFootprint: buildRoadFootprintIndex(groundRoads, 1),
    queryStage3Approach: createStage3ApproachQuery(layout.approachRuns, layout.shoreFallbackEnds),
  };
}

function restoreRoadQueries(data, mapCtx) {
  const footprint = data.bridgeQueries?.groundFootprint || buildRoadFootprintIndex(data.groundRoads, 1);
  const crosswalkIndex = buildCrosswalkSpatialIndex(data.placedCrosswalks, 24);
  const queryStage3Approach = data.bridgeQueries?.queryStage3Approach || createStage3ApproachQuery(data.approachRuns, data.shoreFallbackEnds);
  return {
    terrainSampler: buildTerrainMeshSampler(mapCtx),
    footprint, crosswalkIndex, queryStage3Approach,
    markingCtx: createRoadMarkingContext({ footprint, crosswalkIndex, mapCtx, queryStage3Approach }, data.markings),
    viaductFootprint: buildRoadFootprintIndex(data.elevatedProxyRoads, 1, false),
  };
}

function* createRoadNetworkGenerator(geometryData, mapCtx, materialLib, opts = {}) {
  const isMobileLite =
    typeof opts?.mobileLite === 'boolean' ? opts.mobileLite : opts?.qualityTier === 'mobile';
  mapCtx = createFastMapCtx(mapCtx);
  const group = new THREE.Group();
  group.name = 'RoadNetworkLayer';
  group.userData.mobileLite = isMobileLite;

  const plan = opts.plan;
  const { data, local } = plan
    ? { data: plan, local: restoreRoadQueries(plan, mapCtx) }
    : yield* planGroundRoads(geometryData, mapCtx, isMobileLite, opts.onLayout, opts.resumeLayout);
  if (plan) group.userData.builtInWorker = true;
  const {
    groundRoads, viaductCandidates, creekBridges, stage3Endpoints, cleanupStats, junctions,
    buckets, instances, approachRuns, shoreCutPlanes, shoreFallbackEnds, placedCrosswalks, elevatedProxyRoads,
  } = data;
  const { terrainSampler, footprint, queryStage3Approach, crosswalkIndex, markingCtx, viaductFootprint } = local;
  const footwayOnlyRoads = groundRoads.filter((r) => r.spec.rank === 0 && r.pts && r.pts.length >= 2);
  const footwayFootprint = buildRoadFootprintIndex(footwayOnlyRoads, 0, false);
  if (plan) yield { phase: 'fillets_emit' };

  // 7.8 城中核心轴（Option A）与河东/柳南/柳北/鱼峰实景路网精修（共享 markingCtx 与全城 footprint 防占道守卫）
  // 五片区使用同一份道路中心线。索引随本次构建释放，不在换图后复用旧路网。
  const upgrade = {
    group, groundRoads, terrainSampler, mapCtx, buckets, materialLib, markingCtx, footprint,
    roadGuard: createRoadUpgradeClearanceGuard(footprint, groundRoads),
  };
  const coreAxisUpgrade = buildCoreAxisRoadUpgrades(upgrade);
  yield { phase: 'core_axis_upgrade' };
  const hedongAxisUpgrade = buildHedongAxisRoadUpgrades(upgrade);
  yield { phase: 'hedong_axis_upgrade' };
  const liunanRoadUpgrade = buildLiunanRoadUpgrades(upgrade);
  yield { phase: 'liunan_road_upgrade' };
  const liubeiRoadUpgrade = buildLiubeiRoadUpgrades(upgrade);
  yield { phase: 'liubei_road_upgrade' };
  const yufengRoadUpgrade = buildYufengRoadUpgrades(upgrade);
  yield { phase: 'yufeng_road_upgrade' };
  for (const ugName of [
    'CoreAxisRoadUpgradeGroup',
    'HedongAxisRoadUpgradeGroup',
    'LiunanRoadUpgradeGroup',
    'LiubeiRoadUpgradeGroup',
    'YufengRoadUpgradeGroup',
  ]) {
    optimizeRoadUpgradeSubtree(group.getObjectByName(ugName));
  }
  // 7.9 全城斑马线上游自动国标箭头 (↑ / ↰↑) 与人行横道菱形预告标线 (◇)：
  //     在全部 5 大片区手动箭头/斑马线登记至 markingCtx 之后执行，严格按 coreProfile 真实机动车道中心落位并全局去重！
  emitChineseCrosswalkApproachMarkings(
    placedCrosswalks,
    crosswalkIndex,
    footprint,
    mapCtx,
    buckets,
    queryStage3Approach,
    markingCtx
  );
  yield { phase: 'crosswalk_approach_markings' };

  // 9. 装配全部独立网格与实例构件（紧凑四边形索引 + Int8 硬件归一化法线 + 按材质按需 UV：零视觉损失，CPU/GPU 内存暴降 ~61%）
  const addBucketMesh = createRoadMeshWriter(group, materialLib);

  function applyRoadSurfaceFlags(mesh, polyFactor = 0, polyUnits = 0) {
    if (!mesh) return null;
    mesh.userData.skipAnimeOutline = true;
    if (polyFactor !== 0 && mesh.material) {
      mesh.material.polygonOffset = true;
      mesh.material.polygonOffsetFactor = polyFactor;
      mesh.material.polygonOffsetUnits = polyUnits;
    }
    return mesh;
  }

  // WorldCollision 懒加载 buildWalkableTriIndex 会读取四大地表路面与引桥面 position/index，严格保持 'attrsOnly'
  applyRoadSurfaceFlags(addBucketMesh(buckets.majorAsphalt, 'roadAsphalt', 'MajorRoadCarriageway', false, 0.16, 0, 'attrsOnly'), -2, -2);
  applyRoadSurfaceFlags(addBucketMesh(buckets.minorAsphalt, 'roadMinorAsphalt', 'MinorRoadCarriageway', false, 0.18, 0, 'attrsOnly'), -1, -1);
  yield { phase: 'meshes_asphalt' };
  applyRoadSurfaceFlags(addBucketMesh(buckets.footway, 'roadFootway', 'PedestrianFootways', false, 0.32, 0, 'attrsOnly'), -1, -1);
  const wuxingGreyMesh = addBucketMesh(buckets.wuxingGrey, 'fqPortalMasonry', 'WuxingGreyGraniteBands', false, 0.25, 0, 'attrsOnly');
  const wuxingStoneMesh = addBucketMesh(buckets.wuxingStone, 'cbdPlazaWarm', 'WuxingPedestrianStone', false, 0.25, 0, 'attrsOnly');
  const wuxingBandMesh = addBucketMesh(buckets.wuxingBand, 'cbdPlazaLight', 'WuxingPavingBands', false, 0.25, 0, 'attrsOnly');
  for (const wm of [wuxingGreyMesh, wuxingStoneMesh, wuxingBandMesh]) {
    if (!wm) continue;
    wm.userData.walkable = true;
    wm.userData.obstacle = false;
  }
  applyRoadSurfaceFlags(addBucketMesh(buckets.sidewalk, 'roadSidewalk', 'RaisedSidewalks3D', true, FINAL_SURFACE_UV.sidewalk, 0, 'attrsOnly'), 0, 0);
  yield { phase: 'meshes_sidewalk' };
  if (isMobileLite) {
    buckets.curb.clear();
  } else {
    applyRoadSurfaceFlags(addBucketMesh(buckets.curb, 'roadCurb', 'RoadCurbs3D', true, FINAL_SURFACE_UV.curb, 0, 'fullStatic'), 0, 0);
  }
  yield { phase: 'meshes_markings' };
  applyRoadSurfaceFlags(addBucketMesh(buckets.markingWhite, 'roadMarkingWhite', 'RoadMarkingsWhite', false, 0.25, 1, 'fullStatic'), -3, -3);
  applyRoadSurfaceFlags(addBucketMesh(buckets.markingYellow, 'roadMarkingYellow', 'RoadMarkingsYellow', false, 0.25, 1, 'fullStatic'), -3, -3);
  const grateManholeMesh = applyRoadSurfaceFlags(
    addBucketMesh(buckets.gratesAndManholes, 'roadGrate', 'DrainageGratesInstanced', false, 0.5, 1, 'fullStatic'),
    -2,
    -2
  );
  if (grateManholeMesh) {
    grateManholeMesh.userData.obstacle = false; // collision-allow-passthrough: flat flush road drainage grates and cast-iron manhole covers
  }
  yield { phase: 'meshes_markings' };

  const bridgeApproachMeshes = [];
  const bridgeApproachDeckMesh = addBucketMesh(
    buckets.bridgeApproachDeck,
    'roadAsphalt',
    'BridgeHeadApproachesDeck',
    false,
    0.16,
    0,
    'attrsOnly'
  );
  if (bridgeApproachDeckMesh) {
    bridgeApproachDeckMesh.userData.walkable = true;
    bridgeApproachDeckMesh.userData.obstacle = false;
    bridgeApproachDeckMesh.userData.surfaceType = 'bridge';
    bridgeApproachDeckMesh.userData.isBridgeApproach = true;
    bridgeApproachMeshes.push(bridgeApproachDeckMesh);
  }
  const bridgeApproachSidewalkMesh = addBucketMesh(
    buckets.bridgeApproachSidewalk,
    'roadSidewalk',
    'BridgeHeadApproachesSidewalk',
    true,
    0.35,
    0,
    'attrsOnly'
  );
  if (bridgeApproachSidewalkMesh) {
    bridgeApproachSidewalkMesh.userData.walkable = true;
    bridgeApproachSidewalkMesh.userData.obstacle = false;
    bridgeApproachSidewalkMesh.userData.surfaceType = 'bridge';
    bridgeApproachSidewalkMesh.userData.isBridgeApproach = true;
    bridgeApproachMeshes.push(bridgeApproachSidewalkMesh);
  }

  const bridgeApproachParapetMeshes = [];
  const bridgeApproachParapetMesh = addBucketMesh(
    buckets.bridgeApproachParapet,
    'roadCurb',
    'BridgeHeadApproachParapets',
    true,
    0.40,
    0,
    'attrsOnly'
  );
  if (bridgeApproachParapetMesh) {
    bridgeApproachParapetMesh.userData.walkable = false;
    bridgeApproachParapetMesh.userData.obstacle = true;
    bridgeApproachParapetMesh.userData.isBridgeApproachParapet = true;
    bridgeApproachParapetMeshes.push(bridgeApproachParapetMesh);
  }

  const roadEmbankmentMeshes = [];
  const roadEmbankmentMesh = addBucketMesh(
    buckets.roadEmbankment,
    'roadCurb',
    'RoadEmbankmentWalls',
    true,
    0.40,
    0,
    'attrsOnly'
  );
  if (roadEmbankmentMesh) {
    roadEmbankmentMesh.userData.walkable = false;
    roadEmbankmentMesh.userData.obstacle = true;
    roadEmbankmentMesh.userData.isRoadEmbankment = true;
    roadEmbankmentMesh.userData.skipAnimeOutline = true;
    roadEmbankmentMeshes.push(roadEmbankmentMesh);
  }

  if (isMobileLite) {
    buckets.curbOutlines = [];
  } else if (buckets.curbOutlines.length > 0) {
    // 按 400m 空间瓦片拆分路缘描边线（替代全城 6.4km 单块 LineSegments），支持视锥与远距安全裁剪（零视觉变化）
    const arr = buckets.curbOutlines;
    const tileSize = 400;
    const invTile = 1 / tileSize;
    const tileBuckets = new Map();
    for (let i = 0; i + 5 < arr.length; i += 6) {
      const x0 = arr[i], y0 = arr[i + 1], z0 = arr[i + 2];
      const x1 = arr[i + 3], y1 = arr[i + 4], z1 = arr[i + 5];
      const tx = Math.floor((x0 + x1) * 0.5 * invTile);
      const tz = Math.floor((z0 + z1) * 0.5 * invTile);
      const ikey = (tx + 32768) * 65536 + (tz + 32768);
      let bk = tileBuckets.get(ikey);
      if (!bk) {
        bk = {
          tx, tz,
          pts: [],
          minX: Infinity, minY: Infinity, minZ: Infinity,
          maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
        };
        tileBuckets.set(ikey, bk);
      }
      bk.pts.push(x0, y0, z0, x1, y1, z1);
      if (x0 < bk.minX) bk.minX = x0;
      if (x0 > bk.maxX) bk.maxX = x0;
      if (x1 < bk.minX) bk.minX = x1;
      if (x1 > bk.maxX) bk.maxX = x1;
      if (y0 < bk.minY) bk.minY = y0;
      if (y0 > bk.maxY) bk.maxY = y0;
      if (y1 < bk.minY) bk.minY = y1;
      if (y1 > bk.maxY) bk.maxY = y1;
      if (z0 < bk.minZ) bk.minZ = z0;
      if (z0 > bk.maxZ) bk.maxZ = z0;
      if (z1 < bk.minZ) bk.minZ = z1;
      if (z1 > bk.maxZ) bk.maxZ = z1;
    }
    buckets.curbOutlines = [];
    const lineMat = materialLib.get('outlineSoft');
    const linesGroup = new THREE.Group();
    linesGroup.name = 'RoadCurbCreaseLines';
    for (const bk of tileBuckets.values()) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pts, 3));
      const box = new THREE.Box3(
        new THREE.Vector3(bk.minX, bk.minY, bk.minZ),
        new THREE.Vector3(bk.maxX, bk.maxY, bk.maxZ)
      );
      lineGeo.boundingBox = box;
      lineGeo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const tileLines = new THREE.LineSegments(lineGeo, lineMat);
      tileLines.name = `RoadCurbCreaseLines_Tile_${bk.tx}_${bk.tz}`;
      tileLines.matrixAutoUpdate = false;
      tileLines.userData.skipAnimeOutline = true;
      tileLines.userData.obstacle = false;
      tileLines.userData.isRoadCurbCreaseTile = true;
      tileLines.userData.cpuReleaseMode = 'fullStatic';
      tileLines.userData.worldBox = box;
      linesGroup.add(tileLines);
    }
    group.add(linesGroup);
  }

  addStreetFurnitureInstances(group, instances, materialLib);
  yield { phase: 'meshes_furniture' };

  // 收集所有最终地面车行道端点与干净地面道路折线（严格过滤跨江桥、高架、隧道、落水段与步行小道），
  // 供 ViaductAndCreekBridgeLayer、CrossRiverBridgesLayer 与全城动态流式 StreetChunkStreamer 精准沿路缘铺设资产
  const finalGroundEndpoints = [];
  const surfaceRoads = [];
  for (const gr of groundRoads) {
    if (gr.spec.rank < 1 || !gr.path || gr.path.length < 2) continue;
    finalGroundEndpoints.push(gr.path[0], gr.path[gr.path.length - 1]);

    if (gr.isTunnel || gr.isBridge || gr.layer > 0) continue;
    const pts = gr.pts && gr.pts.length >= 2 ? gr.pts : gr.path;
    if (pts.length < 2) continue;

    // 按非落水、非风情港下穿顶盖切分成干净的露天地面车行道折线
    let runPts = [];
    let runY = [];
    let runNx = [];
    let runNz = [];
    const yArr = gr.frames ? gr.frames.yDeckArr : null;
    const nxArr = gr.frames ? gr.frames.nxArr : null;
    const nzArr = gr.frames ? gr.frames.nzArr : null;

    const flushRun = () => {
      if (runPts.length >= 2 && polylineLength(runPts) >= 12.0) {
        surfaceRoads.push({
          id: gr.id,
          name: gr.name || '',
          kind: gr.kind,
          rank: gr.spec.rank,
          width: gr.width,
          curbW: gr.spec.curbW,
          curbH: gr.spec.curbH,
          sidewalkW: gr.spec.hasSidewalk ? gr.spec.sidewalkW : 0,
          hasSidewalk: Boolean(gr.spec.hasSidewalk),
          deckLift: gr.spec.deckLift,
          points: runPts,
          yDeck: runY.length === runPts.length ? runY : null,
          nx: runNx.length === runPts.length ? runNx : null,
          nz: runNz.length === runPts.length ? runNz : null,
        });
      }
      runPts = [];
      runY = [];
      runNx = [];
      runNz = [];
    };

    for (let pi = 0; pi < pts.length; pi++) {
      const px = pts[pi][0];
      const pz = pts[pi][1];
      const blocked =
        !Number.isFinite(px) ||
        !Number.isFinite(pz) ||
        !isInsidePlinth(px, pz, -4) ||
        mapCtx.isInRiver(px, pz) ||
        isUnderFengqingCover(px, pz);
      if (blocked) {
        flushRun();
        continue;
      }
      runPts.push([px, pz]);
      if (yArr && pi < yArr.length) runY.push(yArr[pi]);
      if (nxArr && pi < nxArr.length) runNx.push(nxArr[pi]);
      if (nzArr && pi < nzArr.length) runNz.push(nzArr[pi]);
    }
    flushRun();
  }

  // 导出道路护栏、路灯杆与城中核心轴实景竖向设施作为 extraObstacleMeshes（DetailTiler 会继承 userData.extraObstacle 至切片）
  const extraObstacleMeshes = [];
  for (let i = 0; i < group.children.length; i++) {
    const ch = group.children[i];
    if (ch && ch.userData && ch.userData.extraObstacle) {
      extraObstacleMeshes.push(ch);
    }
  }
  if (coreAxisUpgrade && Array.isArray(coreAxisUpgrade.extraObstacles)) {
    for (const m of coreAxisUpgrade.extraObstacles) {
      if (m && !extraObstacleMeshes.includes(m)) extraObstacleMeshes.push(m);
    }
  }
  if (hedongAxisUpgrade && Array.isArray(hedongAxisUpgrade.extraObstacles)) {
    for (const m of hedongAxisUpgrade.extraObstacles) {
      if (m && !extraObstacleMeshes.includes(m)) extraObstacleMeshes.push(m);
    }
  }
  if (liunanRoadUpgrade && Array.isArray(liunanRoadUpgrade.extraObstacles)) {
    for (const m of liunanRoadUpgrade.extraObstacles) {
      if (m && !extraObstacleMeshes.includes(m)) extraObstacleMeshes.push(m);
    }
  }
  if (liubeiRoadUpgrade && Array.isArray(liubeiRoadUpgrade.extraObstacles)) {
    for (const m of liubeiRoadUpgrade.extraObstacles) {
      if (m && !extraObstacleMeshes.includes(m)) extraObstacleMeshes.push(m);
    }
  }
  if (yufengRoadUpgrade && Array.isArray(yufengRoadUpgrade.extraObstacles)) {
    for (const m of yufengRoadUpgrade.extraObstacles) {
      if (m && !extraObstacleMeshes.includes(m)) extraObstacleMeshes.push(m);
    }
  }
  group.userData.extraObstacleMeshes = extraObstacleMeshes;

  // 离线烘焙器可选抓取拓扑快照（正常运行时不触发，零开销）
  if (opts?._collectBakeMeta === true) {
    const r2 = (v) => Math.round(v * 100) / 100;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const footprintRoads = [];
    for (let i = 0; i < groundRoads.length; i++) {
      const gr = groundRoads[i];
      if (!gr || !gr.spec || gr.spec.rank < 1) continue;
      const pts = gr.pts && gr.pts.length >= 2 ? gr.pts : gr.path;
      if (!pts || pts.length < 2) continue;
      footprintRoads.push({
        id: gr.id,
        rank: gr.spec.rank,
        width: r2(gr.width),
        pts: pts.map((p) => [r2(p[0]), r2(p[1])]),
      });
    }
    const bakedElevatedProxyRoads = elevatedProxyRoads.map((er) => ({
      id: er.id,
      rank: er.spec?.rank ?? 1,
      width: r2(er.width),
      pts: (er.pts || []).map((p) => [r2(p[0]), r2(p[1])]),
    }));
    group.userData._bakeSharedMeta = {
      footprintRoads,
      elevatedProxyRoads: bakedElevatedProxyRoads,
      finalGroundEndpoints: finalGroundEndpoints.map((p) => [r2(p[0]), r2(p[1])]),
      shoreFallbackEnds: (shoreFallbackEnds || []).map((ep) => ({
        x: r2(ep.x),
        z: r2(ep.z),
        y: r3(ep.y),
        clearance: r3(ep.clearance),
      })),
    };
  }

  // 释放构网阶段的临时大数组与过渡索引，避免长期驻留移动端 JS 堆
  footprint?.releaseFastGrid?.();
  groundRoads.length = 0;
  for (let i = 0; i < placedCrosswalks.length; i++) {
    if (placedCrosswalks[i] && placedCrosswalks[i].road) {
      delete placedCrosswalks[i].road;
    }
  }

  // 挂载斑马线几何元数据、全城标线审计数据与机动车道柏油占地快速判定函数（供 NpcSystem 严格禁入车行道与斑马线过街）
  group.userData.crosswalks = placedCrosswalks;
  group.userData.markingAudit = {
    stats: markingCtx.stats,
    arrows: isMobileLite ? [] : markingCtx.emittedArrows,
    crosswalkBoxes: crosswalkIndex.items,
  };
  group.userData.isOnAsphalt = (x, z, margin = 0.25) => footprint.isInsideAny(x, z, margin, 1);

  // 挂载共享只读拓扑上下文供独立的 ViaductAndCreekBridgeLayer、CrossRiverBridgesLayer 与 StreetChunkStreamer 使用
  group.userData.roadShared = {
    groundFootprint: footprint,
    footwayFootprint,
    groundEndGrid: plan?.bridgeQueries?.groundEndGrid || buildRawEndGrid(finalGroundEndpoints, 12),
    surfaceRoads,
    junctions: junctions.map((j) => ({
      x: j.x,
      z: j.z,
      y: j.y,
      maxRank: j.maxRank,
      maxW: j.maxW,
    })),
    crosswalkIndex,
    viaductFootprint,
    viaductCandidates,
    creekBridges,
    stage3Endpoints,
    queryStage3Approach,
    roadCleanupStats: cleanupStats,
    approachRuns,
    shoreCutPlanes,
    bridgeApproachMeshes,
    bridgeApproachParapetMeshes,
    roadEmbankmentMeshes,
    isUnderFengqingCover,
    isInWaterfrontLandmarkFrontage,
  };

  return group;
}

function buildRawEndGrid(pts, cellSize = 12) {
  const grid = new Map();
  for (const p of pts) {
    const key = `${Math.floor(p[0] / cellSize)},${Math.floor(p[1] / cellSize)}`;
    let list = grid.get(key);
    if (!list) {
      list = [];
      grid.set(key, list);
    }
    list.push(p);
  }
  return {
    hasNear(x, z, radius = 3.0) {
      const gx = Math.floor(x / cellSize);
      const gz = Math.floor(z / cellSize);
      const rSq = radius * radius;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (const p of list) {
            const ddx = p[0] - x;
            const ddz = p[1] - z;
            if (ddx * ddx + ddz * ddz <= rSq) return true;
          }
        }
      }
      return false;
    },
  };
}

/**
 * 全城双向道路机动车道分道线与车道中心单一真理（Single Source of Truth）：
 * 统一供 RoadNetworkLayer.js 通用标线、5 大片区 *RoadUpgrade.js 与 emitChineseCrosswalkApproachMarkings 使用，
 * 保证每条车道虚线、非机动车道实线与导向箭头/菱形预告标线 100% 几何对齐、零压线！
 * @param {object} road
 * @param {number} roadSide +1 或 -1（沿 road 的右手侧法向 (rx, rz) 符号）
 */
export function computeTwoWayLaneLayout(road, roadSide = 1) {
  const halfW = (road.width || 8) * 0.5;
  const p = road.coreProfile || null;
  let innerPad = 0.28;
  let outerPad = 0.34;
  let bikeLineOff = null;
  let lanesPerDir = 1;

  if (p && !p.oneWay) {
    if (p.isHedong) {
      lanesPerDir = Math.max(1, Math.min(4, p.lanesPerDir || (halfW >= 5.2 ? 2 : 1)));
      if (p.outerBikeLineBoth && halfW >= 5.2) {
        outerPad = 1.95;
        bikeLineOff = halfW - outerPad;
      }
    } else if (p.isLiunan || p.isLiubei || p.isYufeng) {
      const hasDashes = halfW >= 4.8;
      lanesPerDir = p.lanesPerDir || (hasDashes ? Math.max(2, Math.round((p.lanes || 4) / 2)) : 1);
    } else {
      // CoreAxisRoadUpgrade 双向大道（解放北路南段 / 友谊路 r#215 / 五一路 / 滨江东路 / 八一路等）
      innerPad = road.name === '五一路' ? 0.88 : halfW >= 8.5 ? 0.55 : 0.32;
      const hasBike =
        halfW >= 3.4 &&
        (Boolean(p.outerBikeLineBoth) || p.outerBikeLineSide === roadSide);
      if (hasBike) {
        const inset = Math.min(2.15, Math.max(1.55, halfW * 0.22));
        outerPad = inset;
        bikeLineOff = halfW - inset;
      } else {
        outerPad = 0.38;
      }
      lanesPerDir = Math.max(1, Math.min(4, p.lanesPerDir || 2));
    }
  } else {
    // 通用全城双向道路
    const isWide = (road.width || 0) >= 9.4 && Boolean(road.spec?.laneDashes);
    lanesPerDir = isWide ? 2 : 1;
    innerPad = road.spec?.doubleYellow && (road.width || 0) >= 6.8 ? 0.28 : 0.16;
    outerPad = road.spec?.edgeLines && halfW >= 4.0 ? 0.34 : 0.22;
  }

  const motorSpan = Math.max(1.6, halfW - innerPad - outerPad);
  while (lanesPerDir > 1 && motorSpan / lanesPerDir < 1.85) {
    lanesPerDir--;
  }
  const laneW = motorSpan / lanesPerDir;
  const dividerOffs = [];
  for (let li = 1; li < lanesPerDir; li++) {
    dividerOffs.push(innerPad + li * laneW);
  }
  const centerOffs = [];
  for (let li = 0; li < lanesPerDir; li++) {
    centerOffs.push(innerPad + (li + 0.5) * laneW);
  }
  return {
    lanesPerDir,
    innerPad,
    outerPad,
    motorSpan,
    laneW,
    dividerOffs,
    centerOffs,
    bikeLineOff,
  };
}

/**
 * 全城 AI 动态车流单源真相车道规格解析器（resolveRoadTrafficLaneSpec）：
 * 严格复用与路面标线完全一致的 5 大片区 get*RoadProfile、emit*SegmentMarkings 与 computeTwoWayLaneLayout 公式，
 * 为每一条道路返回 1:1 对齐实际所绘白/黄实虚线的车道中心、公交专用道/外侧道、非机动车道中心、分道线偏移及单向通行方向。
 *
 * 坐标系约定：
 * - 单向路 (`oneWay: true`)：所有偏移量均定义在路段原始折线右手系 `(rx0, rz0) = (-fz0, fx0)` 下（与 `emit*SegmentMarkings` 完全同号）。
 * - 双向路 (`oneWay: false`)：`motorLanes`/`busLanes`/`ebikeLanes` 为 `dir=+1` 行驶方向右侧正偏移；
 *   `motorLanesNeg`/`busLanesNeg`/`ebikeLanesNeg` 为 `dir=-1` 行驶方向右侧正偏移（支持单侧非机动车道等非对称双向路）；
 *   `dividerOffsets` 始终为原始折线右手系下的有符号标线坐标（含中线与双侧虚线/非机动实线）。
 */
export function resolveRoadTrafficLaneSpec(rawRoad) {
  const kind = rawRoad?.kind || 'secondary';
  const spec = ROAD_SPECS[kind] || ROAD_SPECS.secondary;
  const isBridge = Boolean(rawRoad?.bridge || rawRoad?.isBridge);
  const path = rawRoad?.path || rawRoad?.points || rawRoad?.pts || null;
  const roadForProfile = rawRoad?.path ? rawRoad : { ...rawRoad, path };

  const coreProfile = isBridge
    ? null
    : rawRoad?.coreProfile ||
      getCoreAxisRoadProfile(roadForProfile) ||
      getHedongRoadProfile(roadForProfile) ||
      getLiunanRoadProfile(roadForProfile) ||
      getLiubeiRoadProfile(roadForProfile) ||
      getYufengRoadProfile(roadForProfile) ||
      null;

  const width =
    coreProfile && Number.isFinite(coreProfile.width)
      ? coreProfile.width
      : clampRoadWidth(rawRoad?.width, kind);
  const halfW = width * 0.5;

  const BUS_HALF_W = 1.24;
  const CAR_HALF_W = 0.88;
  const EBIKE_HALF_W = 0.42;

  const isOffsetClearOf = (off, halfVehW, dividers, curbMargin = 0.10, divMargin = 0.02) => {
    if (Math.abs(off) + halfVehW > halfW - curbMargin) return false;
    for (let i = 0; i < dividers.length; i++) {
      if (Math.abs(off - dividers[i]) < halfVehW + divMargin) return false;
    }
    return true;
  };

  // 0) 桥梁 / 立交高架：保留经 91/91 专项验证的高架安全车道偏移，与多层高架连续标高曲线解耦
  if (isBridge) {
    const motorOff = Math.max(0.85, Math.min(1.65, halfW * 0.36));
    const ebikeOff = Math.max(1.45, Math.min(2.55, halfW * 0.62));
    return {
      width,
      halfW,
      oneWay: true,
      oneWayDir: 1,
      bikeOnly: false,
      motorLanes: [motorOff],
      motorLanesNeg: [motorOff],
      busLanes: halfW >= 3.2 ? [motorOff] : [],
      busLanesNeg: halfW >= 3.2 ? [motorOff] : [],
      ebikeLanes: [ebikeOff],
      ebikeLanesNeg: [ebikeOff],
      dividerOffsets: [],
      profileZone: 'bridge',
    };
  }

  // 1) 河东专属红陶非机动绿道（如 r#537 / r#1224）：严禁机动车与公交驶入，仅限电动自行车顺行
  if (coreProfile?.isTerracottaBikeway) {
    const bOff = Math.max(0.55, Math.min(1.2, halfW * 0.5));
    return {
      width,
      halfW,
      oneWay: Boolean(coreProfile.oneWay),
      oneWayDir: 1,
      bikeOnly: true,
      motorLanes: [],
      motorLanesNeg: [],
      busLanes: [],
      busLanesNeg: [],
      ebikeLanes: [bOff],
      ebikeLanesNeg: [bOff],
      dividerOffsets: [0],
      profileZone: 'hedong',
    };
  }

  // 2) 单向分幅干道（严格 1:1 对齐 5 大片区 emit*SegmentMarkings 标线公式）
  if (coreProfile?.oneWay) {
    const dividerOffsets = [];
    const motorLanes = [];
    let ebikeLanes = [];
    let profileZone = 'core';

    if (coreProfile.isYufeng && coreProfile.hasOuterBikeLane) {
      // 屏山大道 3+1 机非实线护栏分隔（YufengRoadUpgrade.js:567-575）
      profileZone = 'yufeng';
      const innerEdge = -(halfW - 0.42);
      const outerEdge = halfW - 0.22;
      const bikeDiv = 2.65;
      dividerOffsets.push(-2.45, 0.10, bikeDiv);
      motorLanes.push(
        (innerEdge + -2.45) * 0.5,
        (-2.45 + 0.10) * 0.5,
        (0.10 + bikeDiv) * 0.5
      );
      ebikeLanes = [(bikeDiv + outerEdge) * 0.5];
    } else if (coreProfile.isHedong) {
      // 河东中轴单向 2..4 车道 + 外侧黄色公交专用道（HedongAxisRoadUpgrade.js:454-468）
      profileZone = 'hedong';
      const lanes = Math.max(1, Math.min(4, coreProfile.lanes || 3));
      const usableHalf = halfW - 0.32;
      const laneW = (usableHalf * 2) / lanes;
      for (let li = 1; li < lanes; li++) {
        dividerOffsets.push(usableHalf * (-1 + (2 * li) / lanes));
      }
      for (let li = 0; li < lanes; li++) {
        motorLanes.push(-usableHalf + (li + 0.5) * laneW);
      }
    } else if (coreProfile.isLiunan || coreProfile.isLiubei || coreProfile.isYufeng) {
      // 柳南 / 柳北 / 鱼峰标准单向多车道（emitLiunan / emitLiubei / emitYufeng）
      profileZone = coreProfile.isLiunan ? 'liunan' : coreProfile.isLiubei ? 'liubei' : 'yufeng';
      const lanes = Math.max(2, coreProfile.lanes || 3);
      const bias = coreProfile.laneBiasOuter || 0;
      const usablePad = coreProfile.isLiunan ? 0.72 : coreProfile.isLiubei ? 0.68 : 0.64;
      const minUsable = coreProfile.isLiunan ? 4.6 : 4.4;
      const edgeSkip = coreProfile.isLiunan ? 0.55 : coreProfile.isLiubei ? 0.50 : 0.48;
      const usableW = Math.max(minUsable, halfW * 2 - usablePad);
      const startOff = -usableW * 0.5 + bias;
      const laneW = usableW / lanes;
      for (let k = 1; k < lanes; k++) {
        const off = startOff + k * laneW;
        if (Math.abs(off) >= halfW - edgeSkip) continue;
        dividerOffsets.push(off);
      }
      for (let k = 0; k < lanes; k++) {
        // 以相邻分道线/路缘实界的中点作为精确车道中心（兼顾 bias 偏置后最外车道边缘对齐）
        const leftBound = k === 0 ? Math.max(-(halfW - 0.32), startOff) : startOff + k * laneW;
        const rightBound = k === lanes - 1 ? Math.min(halfW - 0.24, startOff + usableW) : startOff + (k + 1) * laneW;
        motorLanes.push((leftBound + rightBound) * 0.5);
      }
    } else {
      // 城中核心轴 CoreAxisRoadUpgrade（广场路 / 解放北路北段 / 三中路 / 湾塘路等，L597-627）
      profileZone = 'core';
      const lanes = Math.max(1, Math.min(4, coreProfile.lanes || 2));
      const hasNegBike = halfW >= 3.4 && (coreProfile.outerBikeLineSide === -1 || Boolean(coreProfile.outerBikeLineBoth));
      const hasPosBike = halfW >= 3.4 && (coreProfile.outerBikeLineSide === 1 || Boolean(coreProfile.outerBikeLineBoth));
      const bikeInset = Math.min(2.15, Math.max(1.55, halfW * 0.22));
      const minOff = -(halfW - (hasNegBike ? bikeInset : 0.35));
      const maxOff = halfW - (hasPosBike ? bikeInset : 0.35);
      const span = Math.max(2.0, maxOff - minOff);
      const laneW = span / lanes;
      if (hasNegBike) dividerOffsets.push(-(halfW - bikeInset));
      for (let li = 1; li < lanes; li++) {
        dividerOffsets.push(minOff + li * laneW);
      }
      if (hasPosBike) dividerOffsets.push(halfW - bikeInset);
      for (let li = 0; li < lanes; li++) {
        motorLanes.push(minOff + (li + 0.5) * laneW);
      }
      if (hasPosBike) {
        ebikeLanes.push(((halfW - bikeInset) + (halfW - 0.24)) * 0.5);
      } else if (hasNegBike) {
        ebikeLanes.push((-(halfW - bikeInset) - (halfW - 0.24)) * 0.5);
      }
    }

    dividerOffsets.sort((a, b) => a - b);

    // 过滤极端窄道越界项，确保所有机动车车道均满足 0 压线 0 蹭路缘
    const safeMotorLanes = motorLanes.filter((off) => isOffsetClearOf(off, CAR_HALF_W, dividerOffsets, 0.14, 0.02));
    const finalMotorLanes =
      safeMotorLanes.length > 0
        ? safeMotorLanes
        : motorLanes.length > 0
          ? [motorLanes[Math.floor(motorLanes.length * 0.5)]]
          : [0];

    // 公交车优先分配最右侧/公交专用机动车道，并严格校验 2.48m 车身不压虚线不蹭路缘
    const busCandidates = [];
    if (finalMotorLanes.length > 0) {
      busCandidates.push(finalMotorLanes[finalMotorLanes.length - 1]);
      if (!coreProfile.hasBusLane && finalMotorLanes.length >= 3) {
        busCandidates.push(finalMotorLanes[finalMotorLanes.length - 2]);
      }
    }
    const busLanes = busCandidates.filter((off) => isOffsetClearOf(off, BUS_HALF_W, dividerOffsets, 0.12, 0.01));

    // 无独立非机动车道标线的单向干道：电动自行车靠最右侧路缘安全内缩通行，严避一切分道虚线与路缘
    if (ebikeLanes.length === 0) {
      const lastDiv = dividerOffsets.length > 0 ? dividerOffsets[dividerOffsets.length - 1] : -halfW;
      const rightPref = halfW - 0.85;
      const eOff = Math.min(halfW - 0.58, Math.max(lastDiv + EBIKE_HALF_W + 0.14, rightPref));
      if (isOffsetClearOf(eOff, EBIKE_HALF_W, dividerOffsets, 0.10, 0.02)) {
        ebikeLanes = [eOff];
      } else {
        ebikeLanes = [finalMotorLanes[finalMotorLanes.length - 1]];
      }
    }

    return {
      width,
      halfW,
      oneWay: true,
      oneWayDir: 1,
      bikeOnly: false,
      motorLanes: finalMotorLanes,
      motorLanesNeg: finalMotorLanes,
      busLanes,
      busLanesNeg: busLanes,
      ebikeLanes,
      ebikeLanesNeg: ebikeLanes,
      dividerOffsets,
      profileZone,
    };
  }

  // 3) 双向道路（含 5 大片区升级双向干道 + 全城通用主次干道，直接复用 computeTwoWayLaneLayout 单源真相！）
  const syntheticRoad = {
    name: rawRoad?.name || '',
    kind,
    width,
    spec,
    coreProfile,
  };
  const layoutPos = computeTwoWayLaneLayout(syntheticRoad, 1);
  const layoutNeg = computeTwoWayLaneLayout(syntheticRoad, -1);

  const dividerOffsets = [];
  const hasDoubleYellow = coreProfile
    ? !coreProfile.suppressDoubleYellow
    : Boolean(spec.doubleYellow && width >= 6.8);
  if (hasDoubleYellow) {
    const dy = coreProfile && !coreProfile.isHedong && !coreProfile.isLiunan && !coreProfile.isLiubei && !coreProfile.isYufeng ? 0.15 : 0.14;
    dividerOffsets.push(-dy, dy);
  } else if (spec.rank >= 2 && width >= 6.0) {
    dividerOffsets.push(0);
  }
  for (const dOff of layoutPos.dividerOffs) dividerOffsets.push(dOff);
  if (layoutPos.bikeLineOff != null) dividerOffsets.push(layoutPos.bikeLineOff);
  for (const dOff of layoutNeg.dividerOffs) dividerOffsets.push(-dOff);
  if (layoutNeg.bikeLineOff != null) dividerOffsets.push(-layoutNeg.bikeLineOff);
  dividerOffsets.sort((a, b) => a - b);

  const buildSideLanes = (layout, sideSign) => {
    const sideDivs = [];
    if (hasDoubleYellow) {
      sideDivs.push(coreProfile && !coreProfile.isHedong && !coreProfile.isLiunan && !coreProfile.isLiubei && !coreProfile.isYufeng ? 0.15 : 0.14);
    } else if (spec.rank >= 2 && width >= 6.0) {
      sideDivs.push(0);
    }
    for (const dOff of layout.dividerOffs) sideDivs.push(dOff);
    if (layout.bikeLineOff != null) sideDivs.push(layout.bikeLineOff);

    const motor = layout.centerOffs.filter((off) => isOffsetClearOf(off, CAR_HALF_W, sideDivs, 0.14, 0.02));
    const finalMotor =
      motor.length > 0
        ? motor
        : layout.centerOffs.length > 0
          ? [layout.centerOffs[layout.centerOffs.length - 1]]
          : [Math.max(1.25, halfW * 0.5)];

    // 公交车靠最外侧机动车道，严格检验不压双黄线/分道虚线且不蹭路缘
    const outerMotor = finalMotor[finalMotor.length - 1];
    const bus = [];
    if (isOffsetClearOf(outerMotor, BUS_HALF_W, sideDivs, 0.12, 0.01)) {
      bus.push(outerMotor);
    } else if (finalMotor.length >= 2 && isOffsetClearOf(finalMotor[0], BUS_HALF_W, sideDivs, 0.12, 0.01)) {
      bus.push(finalMotor[0]);
    }

    let ebike;
    if (layout.bikeLineOff != null) {
      const bCenter = (layout.bikeLineOff + (halfW - 0.24)) * 0.5;
      ebike = [bCenter];
    } else {
      const lastDiv = sideDivs.length > 0 ? Math.max(...sideDivs) : layout.innerPad;
      const rightPref = halfW - 0.85;
      const eOff = Math.min(halfW - 0.58, Math.max(lastDiv + EBIKE_HALF_W + 0.14, rightPref));
      ebike = [isOffsetClearOf(eOff, EBIKE_HALF_W, sideDivs, 0.10, 0.02) ? eOff : outerMotor];
    }
    return { motor: finalMotor, bus, ebike, sideSign };
  };

  const posRes = buildSideLanes(layoutPos, 1);
  const negRes = buildSideLanes(layoutNeg, -1);
  const profileZone = !coreProfile
    ? 'generic'
    : coreProfile.isHedong
      ? 'hedong'
      : coreProfile.isLiunan
        ? 'liunan'
        : coreProfile.isLiubei
          ? 'liubei'
          : coreProfile.isYufeng
            ? 'yufeng'
            : 'core';

  return {
    width,
    halfW,
    oneWay: false,
    oneWayDir: 1,
    bikeOnly: false,
    motorLanes: posRes.motor,
    motorLanesNeg: negRes.motor,
    busLanes: posRes.bus,
    busLanesNeg: negRes.bus,
    ebikeLanes: posRes.ebike,
    ebikeLanesNeg: negRes.ebike,
    dividerOffsets,
    profileZone,
  };
}

/**
 * 全城标线净空裁切与箭头/菱形全局空间去重上下文（RoadMarkingContext）：
 * - emitSafeStrip: 逐条标线校验起/中/终点偏移后真实世界坐标，严禁斜切交叉口、斑马线或邻道，临界段自动 4 细分精准齐平止线；
 * - tryPlaceArrow: 5 点全轮廓 footprint 校验 + 斑马线 OBB 校验 + 沥青边界内收校验 + 全局 arrowIndex 零重叠去重！
 */
function createRoadMarkingContext({ footprint, crosswalkIndex, mapCtx, queryStage3Approach }, saved = null) {
  const arrowCell = 14;
  const arrowGrid = new Map();
  const emittedArrows = [];
  const stats = {
    stripsEmitted: 0,
    stripsSubdivided: 0,
    stripsRejected: 0,
    arrowsPlaced: 0,
    arrowsRejectedFootprint: 0,
    arrowsRejectedCrosswalk: 0,
    arrowsRejectedAsphalt: 0,
    arrowsRejectedDedup: 0,
    diamondsPlaced: 0,
  };

  function registerArrowEntry(entry) {
    emittedArrows.push(entry);
    const gx = Math.floor(entry.x / arrowCell);
    const gz = Math.floor(entry.z / arrowCell);
    const ikey = (gx + 32768) * 65536 + (gz + 32768);
    let list = arrowGrid.get(ikey);
    if (!list) {
      list = [];
      arrowGrid.set(ikey, list);
    }
    list.push(entry);
    if (entry.kind === 'diamond') stats.diamondsPlaced++;
    else stats.arrowsPlaced++;
  }

  if (saved) {
    for (const arrow of saved.arrows) registerArrowEntry(arrow);
    Object.assign(stats, saved.stats);
  }

  function hasArrowConflict(x, z, fx, fz, rx, rz, roadId, kind) {
    const gx = Math.floor(x / arrowCell);
    const gz = Math.floor(z / arrowCell);
    for (let dx = -1; dx <= 1; dx++) {
      const rowBase = (gx + dx + 32768) * 65536;
      for (let dz = -1; dz <= 1; dz++) {
        const list = arrowGrid.get(rowBase + (gz + dz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const ex = list[k];
          const ddx = x - ex.x;
          const ddz = z - ex.z;
          const distSq = ddx * ddx + ddz * ddz;
          const sameRoad = roadId >= 0 && ex.roadId >= 0 && roadId === ex.roadId;
          if (!sameRoad) {
            // 不同道路（交叉/合流/分叉/手动vs自动）严禁 4.4m 内叠放
            if (distSq < 4.4 * 4.4) return true;
          } else {
            if (distSq < 1.85 * 1.85) return true;
            const along = Math.abs(ddx * fx + ddz * fz);
            const across = Math.abs(ddx * rx + ddz * rz);
            if (across < 1.60) {
              const minAlong = kind === ex.kind ? 8.2 : 5.6;
              if (along < minAlong) return true;
            }
          }
        }
      }
    }
    return false;
  }

  function tryPlaceArrow({
    x,
    z,
    fx,
    fz,
    rx = null,
    rz = null,
    roadId = -1,
    segIdx = -999,
    kind = 'arrow',
    halfLen = 2.65,
    halfW = 1.05,
    otherMargin = 1.10,
    flankMargin = 0.65,
    cwMargin = 0.55,
    requireOnAsphalt = true,
    isElevated = false,
    laneW = 0,
    latOff = 0,
    source = 'auto',
  }) {
    const fLen = Math.hypot(fx, fz) || 1;
    const uFx = fx / fLen;
    const uFz = fz / fLen;
    const uRx = rx !== null ? rx : -uFz;
    const uRz = rz !== null ? rz : uFx;

    const tipX = x + uFx * halfLen;
    const tipZ = z + uFz * halfLen;
    const tailX = x - uFx * halfLen;
    const tailZ = z - uFz * halfLen;
    const leftX = x - uRx * halfW;
    const leftZ = z - uRz * halfW;
    const rightX = x + uRx * halfW;
    const rightZ = z + uRz * halfW;

    const checkPts = [
      [x, z, otherMargin, -0.32],
      [tipX, tipZ, otherMargin, -0.25],
      [tailX, tailZ, otherMargin, -0.25],
      [leftX, leftZ, flankMargin, -0.15],
      [rightX, rightZ, flankMargin, -0.15],
    ];

    if (!isElevated) {
      for (let i = 0; i < checkPts.length; i++) {
        const [px, pz, fpMargin, asphaltMargin] = checkPts[i];
        if (mapCtx && mapCtx.isInRiver(px, pz)) {
          stats.arrowsRejectedFootprint++;
          return false;
        }
        if (crosswalkIndex && crosswalkIndex.isInBox(px, pz, cwMargin, 0.35)) {
          stats.arrowsRejectedCrosswalk++;
          return false;
        }
        if (footprint && footprint.isInsideOther(px, pz, roadId, -999, fpMargin, 1)) {
          stats.arrowsRejectedFootprint++;
          return false;
        }
        if (requireOnAsphalt && footprint && !footprint.isInsideAny(px, pz, asphaltMargin, 1)) {
          stats.arrowsRejectedAsphalt++;
          return false;
        }
      }
      if (queryStage3Approach) {
        const s3Hit = queryStage3Approach(x, z, 3.0);
        if (s3Hit && s3Hit.clearance > 0.15 && s3Hit.clearance < 3.2) {
          stats.arrowsRejectedFootprint++;
          return false;
        }
      }
    }

    if (hasArrowConflict(x, z, uFx, uFz, uRx, uRz, roadId, kind)) {
      stats.arrowsRejectedDedup++;
      return false;
    }

    registerArrowEntry({
      x,
      z,
      fx: uFx,
      fz: uFz,
      rx: uRx,
      rz: uRz,
      roadId,
      kind,
      halfLen,
      halfW,
      laneW,
      latOff,
      source,
      isElevated,
    });
    return true;
  }

  function emitSafeStrip(
    bucket,
    road,
    segIdx,
    a,
    b,
    rx0,
    rz0,
    rx1,
    rz1,
    yA,
    yB,
    off,
    stripWidth,
    opts = null
  ) {
    const otherMargin = opts?.otherMargin ?? 0.52;
    const cwPadU = opts?.cwPadU ?? 0.45;
    const cwPadV = opts?.cwPadV ?? 0.28;
    const roadId = road ? road.id : -1;

    const isPtClear = (t) => {
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      const rx = rx0 + (rx1 - rx0) * t;
      const rz = rz0 + (rz1 - rz0) * t;
      const x = px + rx * off;
      const z = pz + rz * off;
      if (mapCtx && mapCtx.isInRiver(x, z)) return false;
      if (crosswalkIndex && crosswalkIndex.isInBox(x, z, cwPadU, cwPadV)) return false;
      if (footprint && footprint.isInsideOther(x, z, roadId, t > 0.75 ? segIdx + 1 : segIdx, otherMargin, 1)) {
        return false;
      }
      return true;
    };

    const c0 = isPtClear(0);
    const cm = isPtClear(0.5);
    const c1 = isPtClear(1);

    if (c0 && cm && c1) {
      pushStrip(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, stripWidth);
      stats.stripsEmitted++;
      return true;
    }
    if (!c0 && !cm && !c1) {
      stats.stripsRejected++;
      return false;
    }

    // 临界跨路口/跨斑马线段：4 细分精准在止线/路口边齐平截断，零斜穿、零大缺口
    const SUBS = 4;
    let emitted = false;
    for (let s = 0; s < SUBS; s++) {
      const t0 = s / SUBS;
      const t1 = (s + 1) / SUBS;
      const tm = (t0 + t1) * 0.5;
      if (!isPtClear(t0) || !isPtClear(tm) || !isPtClear(t1)) continue;
      const sa = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const sb = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const srx0 = rx0 + (rx1 - rx0) * t0;
      const srz0 = rz0 + (rz1 - rz0) * t0;
      const srx1 = rx0 + (rx1 - rx0) * t1;
      const srz1 = rz0 + (rz1 - rz0) * t1;
      const sya = yA + (yB - yA) * t0;
      const syb = yA + (yB - yA) * t1;
      pushStrip(bucket, sa, sb, srx0, srz0, srx1, srz1, sya, syb, off, stripWidth);
      stats.stripsSubdivided++;
      emitted = true;
    }
    if (!emitted) stats.stripsRejected++;
    return emitted;
  }

  function isLineSpanClearOfCrosswalks(ax, az, bx, bz, cwPadU = 0.45, cwPadV = 0.28) {
    if (!crosswalkIndex) return true;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    return (
      !crosswalkIndex.isInBox(ax, az, cwPadU, cwPadV) &&
      !crosswalkIndex.isInBox(mx, mz, cwPadU, cwPadV) &&
      !crosswalkIndex.isInBox(bx, bz, cwPadU, cwPadV)
    );
  }

  return {
    footprint,
    crosswalkIndex,
    mapCtx,
    queryStage3Approach,
    emittedArrows,
    stats,
    computeTwoWayLaneLayout,
    tryPlaceArrow,
    emitSafeStrip,
    isLineSpanClearOfCrosswalks,
  };
}

function buildPointSpatialIndex(items, cellSize = 20) {
  const grid = new Map();
  for (const item of items) {
    const gx = Math.floor(item.x / cellSize);
    const gz = Math.floor(item.z / cellSize);
    const ikey = (gx + 32768) * 65536 + (gz + 32768);
    let list = grid.get(ikey);
    if (!list) {
      list = [];
      grid.set(ikey, list);
    }
    list.push(item);
  }
  return {
    isNear(x, z, extraMargin = 0) {
      const gx = Math.floor(x / cellSize);
      const gz = Math.floor(z / cellSize);
      for (let dx = -1; dx <= 1; dx++) {
        const rowBase = (gx + dx + 32768) * 65536;
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(rowBase + (gz + dz + 32768));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const it = list[k];
            const r = (it.radius || 3.0) + extraMargin;
            const ddx = x - it.x;
            const ddz = z - it.z;
            if (ddx * ddx + ddz * ddz < r * r) return true;
          }
        }
      }
      return false;
    },
  };
}

/**
 * 急弯圆角倒角预处理（保护起止端点不动，彻底消除 >70° 急弯人行道反折与自穿插！）
 */
function bevelSharpCorners(path, halfW) {
  if (!path || path.length < 3) return path;
  const out = [path[0]];
  const maxBevel = Math.max(2.2, Math.min(8.5, halfW * 1.15));

  for (let i = 1; i + 1 < path.length; i++) {
    const a = out[out.length - 1];
    const b = path[i];
    const c = path[i + 1];
    const dx0 = b[0] - a[0], dz0 = b[1] - a[1];
    const dx1 = c[0] - b[0], dz1 = c[1] - b[1];
    const l0 = Math.hypot(dx0, dz0);
    const l1 = Math.hypot(dx1, dz1);
    if (l0 < 0.3 || l1 < 0.3) {
      out.push(b);
      continue;
    }
    const cosA = (dx0 * dx1 + dz0 * dz1) / (l0 * l1);
    if (cosA < 0.35) {
      // 急弯：用 3 点平滑二次贝塞尔圆角替代尖折点
      const d = Math.min(l0 * 0.40, l1 * 0.40, maxBevel);
      if (d >= 0.6) {
        const p0x = b[0] - (dx0 / l0) * d;
        const p0z = b[1] - (dz0 / l0) * d;
        const p1x = b[0] + (dx1 / l1) * d;
        const p1z = b[1] + (dz1 / l1) * d;
        const pmx = 0.25 * p0x + 0.5 * b[0] + 0.25 * p1x;
        const pmz = 0.25 * p0z + 0.5 * b[1] + 0.25 * p1z;
        out.push([p0x, p0z], [pmx, pmz], [p1x, p1z]);
        continue;
      }
    }
    out.push(b);
  }
  out.push(path[path.length - 1]);
  return out;
}

/**
 * 自适应加密道路多段线：靠近其他车行道按 1.8m 加密，起伏坡地或跨 40m 地形格按 <=3.5m 加密，
 * 确保路面严格紧贴地形三角面零穿模，且交叉口人行道端面厘米级整齐！
 */
function adaptiveResamplePolyline(road, coarseFootprint, terrainSampler) {
  const path = road.path;
  const out = [path[0]];
  const isFoot = road.spec.rank === 0;
  const openStep = isFoot ? 4.0 : road.spec.rank >= 3 ? 5.2 : 6.0;
  const slopeStep = isFoot ? 2.5 : 3.2;
  const fineStep = isFoot ? 1.5 : 1.8;

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist < 0.2) continue;

    // 检查段内是否靠近其他机动车道
    const checkCount = Math.max(2, Math.ceil(dist / 12));
    let nearConflict = false;
    for (let c = 0; c <= checkCount; c++) {
      const t = c / checkCount;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      if (coarseFootprint.hasAnyOtherRoadNearby(px, pz, road.id, isFoot ? 14 : 18)) {
        nearConflict = true;
        break;
      }
    }

    let step = nearConflict ? fineStep : openStep;
    if (!nearConflict && terrainSampler) {
      const hA = terrainSampler.sampleMax(a[0], a[1]);
      const hB = terrainSampler.sampleMax(b[0], b[1]);
      const hM = terrainSampler.sampleMax((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5);
      const slopeDelta = Math.abs(hB - hA);
      const ridgeDelta = Math.abs(hM - (hA + hB) * 0.5);
      if (slopeDelta > 0.22 || ridgeDelta > 0.03) {
        step = Math.min(step, slopeStep);
      }
    }

    const steps = Math.max(1, Math.ceil(dist / step));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/**
 * 4. 真实交叉口检测：同时捕捉“共享端点/T字口”与“中段十字交叉（Segment-Segment Intersection）”
 */
function detectTrueJunctions(roads, footprint, mapCtx) {
  const rawPts = [];

  // A) 段对段几何相交检测（覆盖全城 rank >= 1 全部车行道）
  const { segments, grid } = footprint;
  const checkedPairs = new Set();

  for (const list of grid.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      const idA = list[i];
      const sA = segments[idA];
      if (sA.rank < 1) continue;
      for (let j = i + 1; j < list.length; j++) {
        const idB = list[j];
        const sB = segments[idB];
        if (sB.rank < 1 || sA.roadId === sB.roadId) continue;

        // 快速 AABB 排斥（含 segmentIntersection2D 的 2% 端头容差）
        const padA = sA.len * 0.025 + 0.05;
        const padB = sB.len * 0.025 + 0.05;
        const pad = padA > padB ? padA : padB;
        if (
          sA.aMaxX + pad < sB.aMinX ||
          sB.aMaxX + pad < sA.aMinX ||
          sA.aMaxZ + pad < sB.aMinZ ||
          sB.aMaxZ + pad < sA.aMinZ
        ) {
          continue;
        }

        const pairKey = idA < idB ? idA * 1048576 + idB : idB * 1048576 + idA;
        if (checkedPairs.has(pairKey)) continue;
        checkedPairs.add(pairKey);

        const hit = segmentIntersection2D(sA.ax, sA.az, sA.bx, sA.bz, sB.ax, sB.az, sB.bx, sB.bz);
        if (hit) {
          rawPts.push({
            x: hit[0],
            z: hit[1],
            maxRank: Math.max(sA.rank, sB.rank),
            maxW: Math.max(sA.halfW, sB.halfW) * 2,
          });
        }
      }
    }
  }

  // B) 端点靠近另一条机动车道（捕捉含 service / residential 在内的全部 T 字丁字路口）
  for (const road of roads) {
    if (road.spec.rank < 1 || !road.pts || road.pts.length < 2) continue;
    for (const endPt of [road.pts[0], road.pts[road.pts.length - 1]]) {
      const clr = footprint.clearanceToOther(endPt[0], endPt[1], road.id, -999, 1, 10);
      if (clr < 2.2) {
        rawPts.push({
          x: endPt[0],
          z: endPt[1],
          maxRank: road.spec.rank >= 2 ? Math.max(road.spec.rank, 3) : 2,
          maxW: road.width,
        });
      }
    }
  }

  // C) 12m 聚类合并，去重为规范路口中心点
  const clusterCell = 24;
  const cGrid = new Map();
  const junctions = [];

  for (const p of rawPts) {
    const gx = Math.floor(p.x / clusterCell);
    const gz = Math.floor(p.z / clusterCell);
    let merged = false;
    for (let dx = -1; dx <= 1 && !merged; dx++) {
      for (let dz = -1; dz <= 1 && !merged; dz++) {
        const list = cGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const ex of list) {
          if (Math.hypot(ex.x - p.x, ex.z - p.z) < 12.5) {
            ex.sumX += p.x;
            ex.sumZ += p.z;
            ex.count++;
            ex.x = ex.sumX / ex.count;
            ex.z = ex.sumZ / ex.count;
            ex.maxRank = Math.max(ex.maxRank, p.maxRank);
            ex.maxW = Math.max(ex.maxW, p.maxW);
            merged = true;
            break;
          }
        }
      }
    }
    if (!merged) {
      const j = {
        x: p.x,
        z: p.z,
        sumX: p.x,
        sumZ: p.z,
        count: 1,
        y: mapCtx.sampleHeight(p.x, p.z),
        maxRank: p.maxRank,
        maxW: p.maxW,
      };
      junctions.push(j);
      const key = `${gx},${gz}`;
      if (!cGrid.has(key)) cGrid.set(key, []);
      cGrid.get(key).push(j);
    }
  }

  return junctions;
}

/**
 * 5. 全宽度净空校验斑马线 & 停止线生成器（绝不重叠、绝不斜插其他路口、绝不出界）
 */
function buildValidatedCrosswalks(roads, junctions, footprint, mapCtx, buckets, queryStage3Approach = null) {
  const placed = [];
  const jGrid = buildPointSpatialIndex(
    junctions.map((j) => ({ ...j, radius: 14 })),
    28
  );

  // 为快速查找路口，建整数键栅格；并建已落位斑马线空间栅格避免 O(N^2) 全局扫描
  const cell = 28;
  const grid = new Map();
  for (const j of junctions) {
    if (j.maxRank < 3) continue;
    const key = (Math.floor(j.x / cell) + 32768) * 65536 + (Math.floor(j.z / cell) + 32768);
    let list = grid.get(key);
    if (!list) {
      list = [];
      grid.set(key, list);
    }
    list.push(j);
  }
  const placedCell = 16;
  const placedGrid = new Map();
  const hasGlobalPlacedClose = (cx, cz) => {
    const gx = Math.floor(cx / placedCell);
    const gz = Math.floor(cz / placedCell);
    for (let dx = -1; dx <= 1; dx++) {
      const rowBase = (gx + dx + 32768) * 65536;
      for (let dz = -1; dz <= 1; dz++) {
        const list = placedGrid.get(rowBase + (gz + dz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const ex = list[k];
          const ddx = ex.x - cx;
          const ddz = ex.z - cz;
          if (ddx * ddx + ddz * ddz < 13.5 * 13.5) return true;
        }
      }
    }
    return false;
  };

  for (const road of roads) {
    if (road.spec.rank < 3 || road.width < 6.6) continue;
    const pts = road.pts;
    if (!pts || pts.length < 4) continue;
    const halfW = road.width * 0.5;
    const roadCrosswalks = [];

    // 遍历道路点，寻找落入主次干道交叉口中心的索引
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (!jGrid.isNear(px, pz, 2)) continue;

      // 找到最近的合法路口中心
      const gx = Math.floor(px / cell);
      const gz = Math.floor(pz / cell);
      let nearestJ = null;
      let bestD = 9.0;
      for (let dx = -1; dx <= 1; dx++) {
        const rowBase = (gx + dx + 32768) * 65536;
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(rowBase + (gz + dz + 32768));
          if (!list) continue;
          for (const j of list) {
            const d = Math.hypot(px - j.x, pz - j.z);
            if (d < bestD) {
              bestD = d;
              nearestJ = j;
            }
          }
        }
      }
      if (!nearestJ) continue;

      // 从该索引沿前、后两个方向沿道路实际折线行进，找到恰好完全脱离其他车行道的第一个安全位置！
      for (const stepDir of [-1, 1]) {
        let walked = 0;
        let idx = i;
        while (idx + stepDir >= 0 && idx + stepDir < pts.length && walked < 26) {
          const cur = pts[idx];
          const nxt = pts[idx + stepDir];
          const segL = Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
          walked += segL;
          idx += stepDir;
          if (walked < 4.5 || segL < 0.2) continue;

          // 确保前进方向与后退方向都平直（不在急弯上放斑马线）
          if (idx <= 0 || idx >= pts.length - 1) break;
          const prevP = pts[idx - stepDir];
          const nextP = pts[idx + stepDir];
          const ux0 = (pts[idx][0] - prevP[0]) / (Math.hypot(pts[idx][0] - prevP[0], pts[idx][1] - prevP[1]) || 1);
          const uz0 = (pts[idx][1] - prevP[1]) / (Math.hypot(pts[idx][0] - prevP[0], pts[idx][1] - prevP[1]) || 1);
          const ux1 = (nextP[0] - pts[idx][0]) / (Math.hypot(nextP[0] - pts[idx][0], nextP[1] - pts[idx][1]) || 1);
          const uz1 = (nextP[1] - pts[idx][1]) / (Math.hypot(nextP[1] - pts[idx][1], nextP[0] - pts[idx][0]) || 1);
          if (ux0 * ux1 + uz0 * uz1 < 0.94) continue;

          const cx = pts[idx][0];
          const cz = pts[idx][1];
          if (
            shouldSuppressCoreAxisCrosswalk(cx, cz) ||
            shouldSuppressHedongCrosswalk(cx, cz) ||
            shouldSuppressLiunanCrosswalk(cx, cz) ||
            shouldSuppressLiubeiCrosswalk(cx, cz) ||
            shouldSuppressYufengCrosswalk(cx, cz)
          ) {
            continue;
          }
          const ux = ux0;
          const uz = uz0;
          const rx = -uz;
          const rz = ux;

          if (queryStage3Approach) {
            const s3Hit = queryStage3Approach(cx, cz, halfW + 2.0);
            if (s3Hit && s3Hit.clearance > 0.15 && s3Hit.clearance < 3.2) continue;
          }

          // 校验整个斑马线 + 停止线矩形是否 100% 脱离任何其他机动车道
          const zebraLen = 3.0;
          const stopOff = zebraLen * 0.5 + 1.05;
          const testOffsets = [
            [-zebraLen * 0.55, -halfW + 0.3],
            [-zebraLen * 0.55, 0],
            [-zebraLen * 0.55, halfW - 0.3],
            [0, -halfW + 0.3],
            [0, 0],
            [0, halfW - 0.3],
            [stopOff + 0.25, -halfW + 0.3],
            [stopOff + 0.25, 0],
            [stopOff + 0.25, halfW - 0.3],
          ];

          let allClear = true;
          for (const [du, dr] of testOffsets) {
            const tx = cx + ux * du + rx * dr;
            const tz = cz + uz * du + rz * dr;
            if (mapCtx.isInRiver(tx, tz) || footprint.isInsideOther(tx, tz, road.id, idx, 0.75, 1)) {
              allClear = false;
              break;
            }
          }
          if (!allClear) continue;

          // 检查同条路上 28m 内无重复斑马线
          let tooClose = false;
          for (const ex of roadCrosswalks) {
            if (Math.hypot(ex.x - cx, ex.z - cz) < 28) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) break;

          // 检查全图 13.5m 内无重叠斑马线（防止分叉口叠放双斑马线）
          if (hasGlobalPlacedClose(cx, cz)) break;

          // 全部检验通过：绘制高精斑马线 + 停止线（使用与路面完全一致的高程，杜绝坡道埋线）！
          const yDeckAtIdx =
            road.frames && road.frames.yDeckArr
              ? road.frames.yDeckArr[idx]
              : mapCtx.sampleHeight(cx, cz) + road.spec.deckLift;
          const yDeckNext =
            road.frames && road.frames.yDeckArr && idx + stepDir >= 0 && idx + stepDir < pts.length
              ? road.frames.yDeckArr[idx + stepDir]
              : yDeckAtIdx;
          const yDeckPrev =
            road.frames && road.frames.yDeckArr && idx - stepDir >= 0 && idx - stepDir < pts.length
              ? road.frames.yDeckArr[idx - stepDir]
              : yDeckAtIdx;
          const yMark = Math.max(yDeckAtIdx, (yDeckPrev + yDeckAtIdx + yDeckNext) / 3) + 0.032;
          const stripeW = 0.42;
          const stripePitch = 0.84;
          const spanHalf = halfW - 0.5;
          for (let off = -spanHalf + stripeW * 0.5; off <= spanHalf - stripeW * 0.5; off += stripePitch) {
            pushOrientedRect(
              buckets.markingWhite,
              cx + rx * off, yMark, cz + rz * off,
              ux, uz, zebraLen,
              rx, rz, stripeW
            );
          }

          const stopX = cx + ux * stopOff;
          const stopZ = cz + uz * stopOff;
          let yStopDeck = yDeckAtIdx;
          if (road.frames && road.frames.yDeckArr) {
            // 沿道路前向插值停止线处真实路面高程
            let bestY = yDeckAtIdx;
            let bestDist = Math.hypot(pts[idx][0] - stopX, pts[idx][1] - stopZ);
            for (let k = Math.max(0, idx - 3); k <= Math.min(pts.length - 1, idx + 3); k++) {
              const dk = Math.hypot(pts[k][0] - stopX, pts[k][1] - stopZ);
              if (dk < bestDist) {
                bestDist = dk;
                bestY = road.frames.yDeckArr[k];
              }
            }
            yStopDeck = Math.max(bestY, mapCtx.sampleHeight(stopX, stopZ) + road.spec.deckLift);
          } else {
            yStopDeck = mapCtx.sampleHeight(stopX, stopZ) + road.spec.deckLift;
          }
          const yStop = yStopDeck + 0.032;
          pushOrientedRect(
            buckets.markingWhite,
            stopX, yStop, stopZ,
            ux, uz, 0.36,
            rx, rz, road.width - 0.8
          );

          const cw = {
            x: cx,
            z: cz,
            ux,
            uz,
            rx,
            rz,
            halfW,
            roadWidth: road.width,
            radius: zebraLen * 0.65 + 1.4,
            road,
            ptIdx: idx,
            stepDir,
          };
          roadCrosswalks.push(cw);
          placed.push(cw);
          const pKey = (Math.floor(cx / placedCell) + 32768) * 65536 + (Math.floor(cz / placedCell) + 32768);
          let pList = placedGrid.get(pKey);
          if (!pList) {
            pList = [];
            placedGrid.set(pKey, pList);
          }
          pList.push(cw);
          break;
        }
      }
    }
  }

  addBayviewCrossing(roads, placed, footprint, buckets.markingWhite, pushOrientedRect);
  return placed;
}

/**
 * 在主次干道斑马线上游精准写入中国国标白色地面标线（合并至 buckets.markingWhite，+0 Draw Calls）：
 * - 上游 10–16m：直行箭头 (↑) 与直行+左转组合箭头 (↰↑)，严格对齐 coreProfile 真实机动车道中心（绝不压非机动车道实线或车道虚线）；
 * - 上游 18–25m：人行横道菱形预告标线 (◇)；
 * - 全部经过 markingCtx.tryPlaceArrow 5 点全轮廓校验 + 斑马线 OBB 校验 + 全局箭头去重！
 */
function emitChineseCrosswalkApproachMarkings(
  placedCrosswalks,
  crosswalkIndex,
  footprint,
  mapCtx,
  buckets,
  queryStage3Approach = null,
  markingCtx = null
) {
  if (!placedCrosswalks || placedCrosswalks.length === 0) return;

  for (let ci = 0; ci < placedCrosswalks.length; ci++) {
    const cw = placedCrosswalks[ci];
    const road = cw.road;
    if (!road || !road.pts || road.pts.length < 4 || road.spec.rank < 3 || road.width < 6.8) {
      if (cw) delete cw.road;
      continue;
    }
    // 城中/河东/柳南/柳北/鱼峰单向分幅大道由各 *RoadUpgrade 模块精准绘制单向多车道转向箭头，禁止通用双向逻辑画出反向箭头！
    if (road.coreProfile?.oneWay || road.coreProfile?.suppressDefaultArrows) {
      delete cw.road;
      continue;
    }
    const pts = road.pts;
    const halfW = road.width * 0.5;
    const stepDir = cw.stepDir;
    // (ux0, uz0) 远离路口，来车朝向 (-ux0, -uz0)，其右手侧法向为 -stepDir * (road canonical rx, rz)
    const roadSide = -stepDir;
    const layout = computeTwoWayLaneLayout(road, roadSide);
    const laneOffsets = layout.centerOffs;
    const laneW = layout.laneW;
    // 按真实车道宽度动态缩放箭头与菱形，保证任何窄车道（2.1–2.5m）内标线均留足左右净空、绝不压黄线或虚线！
    const arrowScale = Math.max(0.66, Math.min(1.0, (laneW - 0.30) / 2.52));
    const diamondScale = Math.max(0.68, Math.min(1.0, (laneW - 0.30) / 2.45));

    let curIdx = cw.ptIdx;
    let walked = 0;
    let placedArrow = false;
    let placedDiamond = false;

    while (curIdx + stepDir >= 1 && curIdx + stepDir < pts.length - 1 && walked < 27.5) {
      const pA = pts[curIdx];
      const pB = pts[curIdx + stepDir];
      const segL = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
      walked += segL;
      curIdx += stepDir;
      if (segL < 0.15) continue;

      const wantArrow = !placedArrow && walked >= 10.6 && walked <= 16.8;
      const wantDiamond = !placedDiamond && walked >= 18.8 && walked <= 26.2;
      if (!wantArrow && !wantDiamond) continue;

      const prevP = pts[curIdx - stepDir];
      const nextP = pts[curIdx + stepDir];
      const len0 = Math.hypot(pts[curIdx][0] - prevP[0], pts[curIdx][1] - prevP[1]) || 1;
      const ux0 = (pts[curIdx][0] - prevP[0]) / len0;
      const uz0 = (pts[curIdx][1] - prevP[1]) / len0;
      const len1 = Math.hypot(nextP[0] - pts[curIdx][0], nextP[1] - pts[curIdx][1]) || 1;
      const ux1 = (nextP[0] - pts[curIdx][0]) / len1;
      const uz1 = (nextP[1] - pts[curIdx][1]) / len1;
      if (ux0 * ux1 + uz0 * uz1 < 0.95) continue;

      const cx = pts[curIdx][0];
      const cz = pts[curIdx][1];
      // (ux0, uz0) 远离路口，因此来车驶向路口的朝向为 (-ux0, -uz0)，其右手侧法向为 (uz0, -ux0)
      const fx = -ux0;
      const fz = -uz0;
      const rightX = uz0;
      const rightZ = -ux0;

      if (mapCtx.isInRiver(cx, cz)) continue;
      if (queryStage3Approach) {
        const s3Hit = queryStage3Approach(cx, cz, halfW + 1.5);
        if (s3Hit && s3Hit.clearance > 0.15 && s3Hit.clearance < 3.2) continue;
      }

      const yDeck =
        road.frames && road.frames.yDeckArr
          ? road.frames.yDeckArr[curIdx]
          : mapCtx.sampleHeight(cx, cz) + road.spec.deckLift;
      const yMark = yDeck + 0.032;

      if (wantArrow) {
        let emittedAny = false;
        for (let li = 0; li < laneOffsets.length; li++) {
          const off = laneOffsets[li];
          const lx = cx + rightX * off;
          const lz = cz + rightZ * off;
          const isComboLeft = laneOffsets.length >= 2 ? li === 0 : ((road.id + ci) % 3 === 0);
          const halfLen = 2.55 * arrowScale;
          const halfWArrow = (isComboLeft ? 1.06 : 0.65) * arrowScale;
          if (
            markingCtx &&
            !markingCtx.tryPlaceArrow({
              x: lx,
              z: lz,
              fx,
              fz,
              rx: rightX,
              rz: rightZ,
              roadId: road.id,
              segIdx: curIdx,
              kind: 'arrow',
              halfLen,
              halfW: halfWArrow,
              otherMargin: 1.15,
              flankMargin: 0.70,
              cwMargin: 0.65,
              requireOnAsphalt: true,
              laneW,
              latOff: off,
              source: 'auto_approach',
            })
          ) {
            continue;
          }
          pushChineseLaneArrow(buckets.markingWhite, lx, yMark, lz, fx, fz, rightX, rightZ, isComboLeft, arrowScale);
          emittedAny = true;
        }
        if (emittedAny) placedArrow = true;
      } else if (wantDiamond) {
        let emittedAny = false;
        for (let li = 0; li < laneOffsets.length; li++) {
          const off = laneOffsets[li];
          const lx = cx + rightX * off;
          const lz = cz + rightZ * off;
          const halfLen = 1.95 * diamondScale;
          const halfWDia = 0.78 * diamondScale;
          if (
            markingCtx &&
            !markingCtx.tryPlaceArrow({
              x: lx,
              z: lz,
              fx,
              fz,
              rx: rightX,
              rz: rightZ,
              roadId: road.id,
              segIdx: curIdx,
              kind: 'diamond',
              halfLen,
              halfW: halfWDia,
              otherMargin: 1.10,
              flankMargin: 0.65,
              cwMargin: 0.65,
              requireOnAsphalt: true,
              laneW,
              latOff: off,
              source: 'auto_diamond',
            })
          ) {
            continue;
          }
          pushPedestrianDiamond(buckets.markingWhite, lx, yMark, lz, fx, fz, rightX, rightZ, diamondScale);
          emittedAny = true;
        }
        if (emittedAny) placedDiamond = true;
      }

      if (placedArrow && placedDiamond) break;
    }
    delete cw.road;
  }
}

// 街面航拍 03 00:11 可见通长灰石横带。按世界坐标切分原路面，路段接缝处续纹。
function paveWuxingConcourse(face, buckets) {
  const station = p => p[2]+p[0]*.16;
  function clip(poly,limit,sign) {
    const result=[];
    for (let i=0;i<poly.length;i++) {
      const a=poly[i], b=poly[(i+1)%poly.length];
      const da=(station(a)-limit)*sign, db=(station(b)-limit)*sign;
      if (da>=0) result.push(a);
      if ((da>0 && db<0) || (da<0 && db>0)) {
        const t=da/(da-db);
        result.push(a.map((v,j)=>v+(b[j]-v)*t));
      }
    }
    return result;
  }
  const stations=face.map(station), pitch=8.4;
  for(let d=Math.floor(Math.min(...stations)/pitch)*pitch;d<Math.max(...stations);d+=pitch) {
    for(const [lo,hi,bucket] of [[d,d+2.15,buckets.wuxingGrey],[d+2.15,d+pitch,buckets.wuxingStone]]) {
      const ring=clip(clip(face,lo,1),hi,-1);
      for(let i=1;i+1<ring.length;i++){
        const [a,b,c]=[ring[0],ring[i],ring[i+1]];
        const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
        if(Math.abs(up)>1e-7) bucket.push(...a,...(up>0?b:c),...(up>0?c:b));
      }
    }
  }
}

/**
 * 6. 精确裁剪的步行道（Footway）：遇到任何机动车道（含路缘缓冲区）立即干净截断，绝不横切穿插！
 */
function isCrushedUnderLowRamp(queryStage3Approach, x, z, extraMargin = 1.8) {
  if (!queryStage3Approach) return false;
  const hit = queryStage3Approach(x, z, 24);
  if (!hit) return false;
  return (
    hit.clearance >= 0.45 &&
    hit.clearance < 4.55 &&
    hit.dist <= (hit.halfW || 7.2) + extraMargin
  );
}

/**
 * 7.5 路口真·连续圆角人行道倒角规划器（预先计算全城所有有效街角圆弧及切点 T_A/T_B，
 * 使直路人行道在切点处精准收口，并与 8 段圆弧路缘 + 完整外扩沥青转角 + 0mm 齐平街角铺装严丝合缝咬合！）
 */
function planJunctionCornerFillets(
  groundRoads,
  junctions,
  footprint,
  queryStage3Approach
) {
  const fillets = [];
  const trimsByRoadSide = new Map();
  if (!junctions || junctions.length === 0 || !footprint) {
    return { fillets, trimsByRoadSide };
  }

  const roadById = new Map();
  for (let i = 0; i < groundRoads.length; i++) {
    roadById.set(groundRoads[i].id, groundRoads[i]);
  }

  const addTrim = (roadId, side, trim) => {
    const key = `${roadId}:${side}`;
    let list = trimsByRoadSide.get(key);
    if (!list) {
      list = [];
      trimsByRoadSide.set(key, list);
    }
    list.push(trim);
  };

  const { segments, grid, cellSize } = footprint;
  const MIN_ANGLE = (38 * Math.PI) / 180;
  const MAX_ANGLE = (152 * Math.PI) / 180;

  for (let jIdx = 0; jIdx < junctions.length; jIdx++) {
    const j = junctions[jIdx];
    if (!j || (j.maxRank || 0) < 2) continue;
    if (isCrushedUnderLowRamp(queryStage3Approach, j.x, j.z, 3.0)) continue;

    // 收集从路口 (j.x, j.z) 向外辐射的有效车行道臂（覆盖 rank >= 1 全车行道，并精确采样各自已顺平的真实路面高程 yDeck）
    const rawArms = [];
    const cMinX = Math.floor((j.x - 16) / cellSize);
    const cMaxX = Math.floor((j.x + 16) / cellSize);
    const cMinZ = Math.floor((j.z - 16) / cellSize);
    const cMaxZ = Math.floor((j.z + 16) / cellSize);
    const seenSeg = new Set();

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const list = grid.get(`${cx},${cz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const sIdx = list[k];
          if (seenSeg.has(sIdx)) continue;
          seenSeg.add(sIdx);
          const seg = segments[sIdx];
          if (!seg || seg.rank < 1) continue;
          const road = roadById.get(seg.roadId);
          if (!road || !road.spec?.hasSidewalk || !road.frames?.yDeckArr) continue;
          if (road.coreProfile?.suppressSidewalkSides?.length === 2) continue;

          const dx = seg.bx - seg.ax;
          const dz = seg.bz - seg.az;
          const l2 = dx * dx + dz * dz;
          if (l2 < 0.25) continue;
          const len = Math.sqrt(l2);
          const t = ((j.x - seg.ax) * dx + (j.z - seg.az) * dz) / l2;
          const tc = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = seg.ax + dx * tc;
          const pz = seg.az + dz * tc;
          const d = Math.hypot(j.x - px, j.z - pz);
          if (d > seg.halfW + 3.5) continue;

          const yArr = road.frames.yDeckArr;
          const yA = yArr[seg.segIdx] ?? 0.18;
          const yB = yArr[Math.min(yArr.length - 1, seg.segIdx + 1)] ?? yA;
          const armY = yA + (yB - yA) * tc;

          const ux = dx / len;
          const uz = dz / len;
          const segRx = -uz;
          const segRz = ux;

          // 计算沿该条道路从投影点 (px, pz) 向起/止两端延伸的真实剩余弧长，杜绝 T 字口终点向对侧冒出“幽灵第 4 臂”！
          let remBack = tc * len;
          for (let bi = seg.segIdx - 1; bi >= 0 && remBack < 12.0; bi--) {
            remBack += Math.hypot(
              road.pts[bi + 1][0] - road.pts[bi][0],
              road.pts[bi + 1][1] - road.pts[bi][1]
            );
          }
          let remFwd = (1 - tc) * len;
          const lastSeg = (road.pts?.length || 2) - 2;
          for (let fi = seg.segIdx + 1; fi <= lastSeg && remFwd < 12.0; fi++) {
            remFwd += Math.hypot(
              road.pts[fi + 1][0] - road.pts[fi][0],
              road.pts[fi + 1][1] - road.pts[fi][1]
            );
          }
          const minArmReach = Math.max(7.0, (j.maxW || 8) * 0.5 + 2.5);

          if (remBack >= minArmReach) {
            rawArms.push({
              ux: -ux,
              uz: -uz,
              segRx,
              segRz,
              px,
              pz,
              yDeck: armY,
              angle: Math.atan2(-uz, -ux),
              halfW: seg.halfW,
              curbW: road.spec.curbW,
              curbH: road.spec.curbH,
              swW: road.spec.sidewalkW,
              roadId: seg.roadId,
              rank: seg.rank,
            });
          }
          if (remFwd >= minArmReach) {
            rawArms.push({
              ux,
              uz,
              segRx,
              segRz,
              px,
              pz,
              yDeck: armY,
              angle: Math.atan2(uz, ux),
              halfW: seg.halfW,
              curbW: road.spec.curbW,
              curbH: road.spec.curbH,
              swW: road.spec.sidewalkW,
              roadId: seg.roadId,
              rank: seg.rank,
            });
          }
        }
      }
    }

    if (rawArms.length < 2) continue;
    rawArms.sort((a, b) => a.angle - b.angle);

    // 去重共线/近共线臂（保留更宽或更靠近路口中心的一条）
    const arms = [];
    for (let i = 0; i < rawArms.length; i++) {
      const a = rawArms[i];
      if (arms.length === 0) {
        arms.push(a);
        continue;
      }
      const prev = arms[arms.length - 1];
      if (a.angle - prev.angle < 0.30) {
        if (a.halfW > prev.halfW + 0.1 || (Math.abs(a.halfW - prev.halfW) <= 0.1 && a.rank > prev.rank)) {
          arms[arms.length - 1] = a;
        }
      } else {
        arms.push(a);
      }
    }
    if (arms.length >= 2 && arms[0].angle + Math.PI * 2 - arms[arms.length - 1].angle < 0.30) {
      if (arms[arms.length - 1].halfW > arms[0].halfW + 0.1) arms[0] = arms[arms.length - 1];
      arms.pop();
    }
    if (arms.length < 2) continue;

    for (let i = 0; i < arms.length; i++) {
      const armA = arms[i];
      const armB = arms[(i + 1) % arms.length];
      let theta = armB.angle - armA.angle;
      if (theta <= 0) theta += Math.PI * 2;
      if (theta < MIN_ANGLE || theta > MAX_ANGLE) continue;

      // 指向两臂夹角内侧的单位法向量
      const nAx = -armA.uz, nAz = armA.ux;
      const nBx = armB.uz, nBz = -armB.ux;

      // 各自真实路缘外线（基于各自路段真实投影点 px, pz 偏移 halfW）的精确交点 V
      const pAx = armA.px + nAx * armA.halfW;
      const pAz = armA.pz + nAz * armA.halfW;
      const pBx = armB.px + nBx * armB.halfW;
      const pBz = armB.pz + nBz * armB.halfW;

      const det = armA.ux * armB.uz - armA.uz * armB.ux;
      if (Math.abs(det) < 0.15) continue;
      const rhsX = pBx - pAx;
      const rhsZ = pBz - pAz;
      const tA = (rhsX * armB.uz - rhsZ * armB.ux) / det;
      const tB = (rhsX * armA.uz - rhsZ * armA.ux) / det;
      if (tA < -3.0 || tB < -3.0) continue;

      const vx = pAx + armA.ux * tA;
      const vz = pAz + armA.uz * tA;
      if (Math.hypot(vx - j.x, vz - j.z) > 22.0) continue;

      const curbW = 0.22;
      const swA = armA.swW;
      const swB = armB.swW;
      const minRForSw = Math.max(2.6, Math.max(swA, swB) + curbW + 0.28);
      const tanHalf = Math.tan(theta * 0.5);
      const R = THREE.MathUtils.clamp(Math.max(minRForSw, Math.min(3.8, 3.2 * tanHalf)), minRForSw, 4.2);
      const dTan = R / Math.max(0.28, tanHalf);
      if (dTan > 9.5) continue;

      const taX = vx + armA.ux * dTan;
      const taZ = vz + armA.uz * dTan;
      const tbX = vx + armB.ux * dTan;
      const tbZ = vz + armB.uz * dTan;

      const cX = taX + nAx * R;
      const cZ = taZ + nAz * R;
      if (isCrushedUnderLowRamp(queryStage3Approach, cX, cZ, 1.5)) continue;
      if (isCrushedUnderLowRamp(queryStage3Approach, vx, vz, 1.0)) continue;

      // 圆弧起点角与终点角（绕 C 顺短弧从 T_A 扫至 T_B，O(1) 角度规整防异常浮点死循环）
      const angA = Math.atan2(taZ - cZ, taX - cX);
      const angB = Math.atan2(tbZ - cZ, tbX - cX);
      const rawDiff = angB - angA;
      if (!Number.isFinite(rawDiff)) continue;
      const TAU = Math.PI * 2;
      const dAng = (((rawDiff + Math.PI) % TAU) + TAU) % TAU - Math.PI;
      if (Math.abs(dAng) < 0.25 || Math.abs(dAng) > Math.PI * 0.92) continue;

      const midAng = angA + dAng * 0.5;
      const midArcX = cX + Math.cos(midAng) * R;
      const midArcZ = cZ + Math.sin(midAng) * R;

      // 仅排除除 armA / armB 之外的第三条车行道干涉（绝不因自身邻近被误杀！）
      if (footprint.clearanceToOther(midArcX, midArcZ, armA.roadId, -999, 1, 10, 6, armB.roadId) < 0.15) continue;
      if (footprint.clearanceToOther(cX, cZ, armA.roadId, -999, 1, 10, 6, armB.roadId) < 0.20) continue;

      // 若两臂高程差过大（立体跨层立交），不强拼圆角
      if (Math.abs(armA.yDeck - armB.yDeck) > 0.65) continue;
      const yDeck = Math.max(armA.yDeck, armB.yDeck);

      const sideA = nAx * armA.segRx + nAz * armA.segRz >= 0 ? 1 : -1;
      const sideB = nBx * armB.segRx + nBz * armB.segRz >= 0 ? 1 : -1;

      fillets.push({
        vx, vz,
        taX, taZ,
        tbX, tbZ,
        cX, cZ,
        R,
        angA,
        dAng,
        yDeck,
        curbH: 0.16,
        curbW,
        swA,
        swB,
        uAx: armA.ux, uAz: armA.uz,
        uBx: armB.ux, uBz: armB.uz,
        nAx, nAz,
        nBx, nBz,
      });

      addTrim(armA.roadId, sideA, {
        vx, vz,
        tx: taX, tz: taZ,
        ux: armA.ux, uz: armA.uz,
        nX: nAx, nZ: nAz,
        dTan,
        halfW: armA.halfW,
        otherHalfW: armB.halfW,
        swW: swA,
        yDeck,
      });
      addTrim(armB.roadId, sideB, {
        vx, vz,
        tx: tbX, tz: tbZ,
        ux: armB.ux, uz: armB.uz,
        nX: nBx, nZ: nBz,
        dTan,
        halfW: armB.halfW,
        otherHalfW: armA.halfW,
        swW: swB,
        yDeck,
      });
    }
  }

  return { fillets, trimsByRoadSide };
}

/**
 * 7.5b 生成水密连续圆角街角倒角网格：
 *   ① 沥青外扩转角三角衬底（紧贴圆弧路缘外侧，零裸露底板缝隙）
 *   ② 8 段平滑圆弧路缘石（高 0.16m、宽 0.22m）+ 连续外弧描边
 *   ③ 实心直角外缘街角人行道铺装（沿 O_A -> O_V -> O_B 齐平封满外侧广场边，零圆环缺口、与两侧直路人行道 0mm 对齐！）
 */
function emitJunctionCornerFillets(fillets, terrainSampler, buckets, isMobileLite = false) {
  if (!fillets || fillets.length === 0) return 0;
  const ARC_SEGS = 8;

  for (let f = 0; f < fillets.length; f++) {
    const fl = fillets[f];
    const {
      vx, vz, taX, taZ, tbX, tbZ, cX, cZ, R, angA, dAng, yDeck, curbH, curbW, swA, swB,
      uAx, uAz, uBx, uBz, nAx, nAz, nBx, nBz,
    } = fl;
    const yTop = yDeck + curbH;
    const yAsp = yDeck - 0.002;
    const rIn = Math.max(0.45, R - curbW);

    // 两侧直路人行道在切点 T_A / T_B 处的精确外角点 O_A / O_B
    const oAx = taX + nAx * (curbW + swA);
    const oAz = taZ + nAz * (curbW + swA);
    const oBx = tbX + nBx * (curbW + swB);
    const oBz = tbZ + nBz * (curbW + swB);

    // 计算两条直路人行道外缘线的精确交点 O_V，使街角外缘笔直齐整接入广场/建筑边（无半圆凹槽！）
    let ovX = cX;
    let ovZ = cZ;
    const detO = uAx * uBz - uAz * uBx;
    if (Math.abs(detO) > 0.15) {
      const rhsX = oBx - oAx;
      const rhsZ = oBz - oAz;
      const sA = (rhsX * uBz - rhsZ * uBx) / detO;
      const candX = oAx + uAx * sA;
      const candZ = oAz + uAz * sA;
      const midAng = angA + dAng * 0.5;
      const midDx = Math.cos(midAng), midDz = Math.sin(midAng);
      // 校验 O_V 严格位于内圆弧背侧（不会越过弧面突入马路），且距圆心距离合理
      const projMid = (candX - cX) * midDx + (candZ - cZ) * midDz;
      const distC = Math.hypot(candX - cX, candZ - cZ);
      if (projMid <= rIn - 0.25 && distC <= R * 2.1) {
        ovX = candX;
        ovZ = candZ;
      }
    }

    const iAx = cX + Math.cos(angA) * rIn;
    const iAz = cZ + Math.sin(angA) * rIn;
    const iBx = cX + Math.cos(angA + dAng) * rIn;
    const iBz = cZ + Math.sin(angA + dAng) * rIn;

    // 封满两侧直路人行道端面 [I_A, O_A] 与 [I_B, O_B] 到实心外角 O_V 的三角
    pushUpQuad(buckets.sidewalk, ovX, yTop, ovZ, oAx, yTop, oAz, iAx, yTop, iAz, ovX, yTop, ovZ);
    pushUpQuad(buckets.sidewalk, ovX, yTop, ovZ, iBx, yTop, iBz, oBx, yTop, oBz, ovX, yTop, ovZ);

    for (let s = 0; s < ARC_SEGS; s++) {
      const t0 = s / ARC_SEGS;
      const t1 = (s + 1) / ARC_SEGS;
      const a0 = angA + dAng * t0;
      const a1 = angA + dAng * t1;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const ox0 = cX + c0 * R, oz0 = cZ + s0 * R;
      const ox1 = cX + c1 * R, oz1 = cZ + s1 * R;
      const ix0 = cX + c0 * rIn, iz0 = cZ + s0 * rIn;
      const ix1 = cX + c1 * rIn, iz1 = cZ + s1 * rIn;

      // ① 外扩沥青转角衬底（严格填平 V 与圆弧路缘之间的三角空档）
      pushUpQuad(
        buckets.majorAsphalt,
        vx, yAsp, vz,
        ox0, yAsp, oz0,
        ox1, yAsp, oz1,
        vx, yAsp, vz
      );

      if (!isMobileLite) {
        // ② 弧形路缘石立面（朝向马路外侧法线 (c0, s0)）
        pushSideQuad(
          buckets.curb,
          ox0, yDeck, oz0,
          ox1, yDeck, oz1,
          ox1, yTop, oz1,
          ox0, yTop, oz0,
          c0, s0
        );

        // ③ 弧形路缘石顶面（宽 0.22m）
        pushUpQuad(
          buckets.curb,
          ox0, yTop, oz0,
          ix0, yTop, iz0,
          ix1, yTop, iz1,
          ox1, yTop, oz1
        );

        // ④ 实心扇形街角人行道（从外角 O_V 完整铺满至圆弧路缘内侧 I_0..I_8）
        pushUpQuad(
          buckets.sidewalk,
          ovX, yTop, ovZ,
          ix0, yTop, iz0,
          ix1, yTop, iz1,
          ovX, yTop, ovZ
        );

        // ⑤ 连续圆顺的弧形路缘外描边
        buckets.curbOutlines.push(ox0, yTop + 0.015, oz0, ox1, yTop + 0.015, oz1);
      } else {
        // 移动端零缝扩展街角人行道至圆弧外缘，跳过独立路缘石与折痕线节省 ~190MB 内存
        pushUpQuad(
          buckets.sidewalk,
          ovX, yTop, ovZ,
          ox0, yTop, oz0,
          ox1, yTop, oz1,
          ovX, yTop, ovZ
        );
      }
    }

    if (!isMobileLite) {
      // ⑥ 笔直齐整的外缘贴地收口裙边（沿 O_A -> O_V -> O_B 坐实广场/地形，零悬浮缝）
      const skOA = terrainSampler ? Math.min(yDeck - 0.12, terrainSampler.sample(oAx, oAz) - 0.35) : yDeck - 0.25;
      const skOV = terrainSampler ? Math.min(yDeck - 0.12, terrainSampler.sample(ovX, ovZ) - 0.35) : yDeck - 0.25;
      const skOB = terrainSampler ? Math.min(yDeck - 0.12, terrainSampler.sample(oBx, oBz) - 0.35) : yDeck - 0.25;
      pushSideQuad(buckets.curb, oAx, yTop, oAz, ovX, yTop, ovZ, ovX, skOV, ovZ, oAx, skOA, oAz, nAx, nAz);
      pushSideQuad(buckets.curb, ovX, yTop, ovZ, oBx, yTop, oBz, oBx, skOB, oBz, ovX, skOV, ovZ, nBx, nBz);
    }
  }

  return fillets.length;
}

function extrudeTrimmedFootway(
  road,
  microBias,
  mapCtx,
  terrainSampler,
  footprint,
  buckets,
  queryStage3Approach = null,
  cleanupStats = null
) {
  // 跳过地下商业街/过街地道等地下通道（绝不将地下通道挤出成地面人行道上的凸起异形水泥块）
  if (road.name && /(地下街|地下通道|人行地道|过街地道)/.test(road.name)) {
    return;
  }

  const pts = road.pts;
  const spec = road.spec;
  const halfW = road.width * 0.5;
  const curbW = spec.curbW;
  const deckLift = spec.deckLift + microBias;
  const nPts = pts.length;

  const { nxArr, nzArr, yDeckArr } =
    road.frames || computeRibbonFrames(pts, halfW, halfW + curbW, deckLift, terrainSampler, mapCtx);

  const isWuxingName = ['解放南路', '五星街', '中山中路'].includes(road.name);
  let hasWuxingSeg = false;

  // 彻底消灭贴在白砖人行道/广场上的锯齿重影 OSM footway 纸条：
  // 除五星主街精雕石材外，距任意机动车道 <= 6.5m 或被低净空引桥压盖的段一律裁除，残留 < 28m 碎片直接丢弃
  const validSegs = [];
  let totalValidLen = 0;

  for (let i = 0; i + 1 < nPts; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.15) continue;

    const rx0 = nxArr[i], rz0 = nzArr[i];
    const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const midRx = (rx0 + rx1) * 0.5;
    const midRz = (rz0 + rz1) * 0.5;

    const isWuxingSeg =
      isWuxingName && midX > -550 && midX < -285 && midZ > -315 && midZ < 363;

    const testPts = [
      [a[0], a[1]],
      [midX, midZ],
      [b[0], b[1]],
      [midX - midRx * halfW, midZ - midRz * halfW],
      [midX + midRx * halfW, midZ + midRz * halfW],
    ];
    let blocked = false;
    for (const [tx, tz] of testPts) {
      // 马鞍山精雕喀斯特山体与秋名山赛道区内禁止旧地形步行道漂浮穿山（保留北侧屏山大道 z <= 1222）
      if (tz > 1222 && Math.hypot((tx + 270) / 234, (tz - 1415) / 204) < 1.0) {
        blocked = true;
        break;
      }
      if (isCrushedUnderLowRamp(queryStage3Approach, tx, tz, 1.8)) {
        blocked = true;
        break;
      }
      if (isWuxingSeg) {
        if (
          footprint.isInsideOther(tx, tz, road.id, -999, 0.55, 1) ||
          footprint.isInsideOther(tx, tz, road.id, -999, 2.35, 3)
        ) {
          blocked = true;
          break;
        }
      } else {
        if (footprint.isInsideOther(tx, tz, road.id, -999, 6.5, 1)) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    if (isWuxingSeg) hasWuxingSeg = true;
    validSegs.push(i);
    totalValidLen += segLen;
  }

  const minKeepLen = hasWuxingSeg ? 14.0 : 28.0;
  if (totalValidLen < minKeepLen) {
    if (cleanupStats) cleanupStats.droppedFootwayFragments++;
    return;
  }
  if (cleanupStats && !hasWuxingSeg) cleanupStats.keptFootways++;

  for (let s = 0; s < validSegs.length; s++) {
    const i = validSegs[s];
    const a = pts[i];
    const b = pts[i + 1];
    const rx0 = nxArr[i], rz0 = nzArr[i];
    const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];

    const ya = yDeckArr[i];
    const yb = yDeckArr[i + 1];

    // 五星主街齐平石材铺装，以原始路网中轴和裁切后的高度为准。
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const isWuxing =
      isWuxingName && midX > -550 && midX < -285 && midZ > -315 && midZ < 363;
    if (isWuxing) {
      if (road.name === '解放南路' && midZ >= 0) {
        const w = 8.4, pavingLift = 0.045;
        paveWuxingConcourse([
          [a[0] - rx0 * w, ya + pavingLift, a[1] - rz0 * w], [a[0] + rx0 * w, ya + pavingLift, a[1] + rz0 * w],
          [b[0] + rx1 * w, yb + pavingLift, b[1] + rz1 * w], [b[0] - rx1 * w, yb + pavingLift, b[1] - rz1 * w]
        ], buckets);
        continue;
      }
      const width = road.name === '五星街' ? (midZ > 85 ? 7.8 : 4.4) : 6.8;
      for (const [left, right, stone] of [
        [-width, -width + 0.35, buckets.wuxingBand], [-width + 0.35, width - 0.35, buckets.wuxingStone],
        [width - 0.35, width, buckets.wuxingBand],
      ]) {
        const l = (side) => [a[0] + rx0 * side, ya, a[1] + rz0 * side];
        const r = (side) => [b[0] + rx1 * side, yb, b[1] + rz1 * side];
        pushUpQuad(stone, ...l(left), ...l(right), ...r(right), ...r(left));
      }
      continue;
    }

    // 公园独立绿地步径主面（齐平绿地，不再强挤双侧微凸 curb 细条，避免重影闪边）
    pushUpQuad(
      buckets.footway,
      a[0] - rx0 * halfW, ya, a[1] - rz0 * halfW,
      a[0] + rx0 * halfW, ya, a[1] + rz0 * halfW,
      b[0] + rx1 * halfW, yb, b[1] + rz1 * halfW,
      b[0] - rx1 * halfW, yb, b[1] - rz1 * halfW
    );
  }
}

/**
 * 7. 精确裁剪的机动车道立体挤出：
 *    - 沥青路面带与车宽完全等径的平顺圆角接头（彻底消灭八边形蘑菇头！）
 *    - 路缘石与抬高人行道逐段检测内外缘净空与急弯防反折，经前/后向坡度限幅连续平滑收窄（零突兀台阶、零侵入车道）！
 *    - 无侧人行道的高坡路段自动加设实心路基侧裙，彻底消除陡坡悬空边！
 *    - 车道标线、排水格栅、护栏、路灯全部受净空索引严格约束，零越界、零穿插！
 */
function extrudeTrimmedVehicleRoad(
  road,
  microBias,
  mapCtx,
  terrainSampler,
  footprint,
  viaductFootprint,
  crosswalkIndex,
  buckets,
  instances,
  queryStage3Approach = null,
  cleanupStats = null,
  trimsByRoadSide = null,
  markingCtx = null,
  isMobileLite = false
) {
  const pts = road.pts;
  const spec = road.spec;
  const width = road.width;
  const halfW = width * 0.5;
  const curbW = spec.curbW;
  const maxSwW = spec.hasSidewalk ? spec.sidewalkW : 0;
  // 判定路缘和端盖只读 0.4 米内的净空。人行道使用自身最大宽度加圆角补缝余量。
  // 净空上界不超过 3 米时，可在道路索引的中心格内精确完成查询。
  const curbSearch = 3;
  const sidewalkSearch = Math.min(10, Math.max(3, maxSwW + curbW + 1));
  const deckLift = spec.deckLift + microBias;
  const nPts = pts.length;

  const asphaltBucket =
    spec.asphaltMat === 'roadAsphalt' ? buckets.majorAsphalt : buckets.minorAsphalt;

  const { nxArr, nzArr, yDeckArr, ySkirtLArr, ySkirtRArr } =
    road.frames ||
    computeRibbonFrames(pts, halfW, halfW + curbW + maxSwW, deckLift, terrainSampler, mapCtx);

  // 7.1 为弯折点和端点添加与路宽严格相等的贴地平顺圆角接头（半径 = halfW，支路落入主干道内部时不叠加凸盘）
  for (let i = 0; i < nPts; i++) {
    let needCap = i === 0 || i === nPts - 1;
    if (!needCap) {
      const dx0 = pts[i][0] - pts[i - 1][0];
      const dz0 = pts[i][1] - pts[i - 1][1];
      const dx1 = pts[i + 1][0] - pts[i][0];
      const dz1 = pts[i + 1][1] - pts[i][1];
      const l0 = Math.hypot(dx0, dz0) || 1;
      const l1 = Math.hypot(dx1, dz1) || 1;
      const cosA = (dx0 * dx1 + dz0 * dz1) / (l0 * l1);
      if (cosA < 0.965) needCap = true;
    }
    if (needCap) {
      if (isCrushedUnderLowRamp(queryStage3Approach, pts[i][0], pts[i][1], 1.8)) {
        continue;
      }
      if (
        spec.rank <= 2 &&
        footprint.clearanceToOther(pts[i][0], pts[i][1], road.id, i, 3, curbSearch, 2) < 0.35
      ) {
        continue;
      }
      pushConformingDisk(
        asphaltBucket,
        pts[i][0],
        yDeckArr[i],
        pts[i][1],
        halfW,
        12,
        deckLift + 0.008,
        terrainSampler
      );
    }
  }

  // 7.2 预判定左右两侧每段人行道是否安全可生成：先按路口圆角切点精确裁剪 [t0, t1]，再测净空与连续平滑收窄！
  const segCount = nPts - 1;
  const sideValid = {
    '-1': new Array(segCount).fill(null),
    '1': new Array(segCount).fill(null),
  };
  const prevInnerClr = {
    '-1': { idx: -1, x: NaN, z: NaN, clr: 0 },
    '1': { idx: -1, x: NaN, z: NaN, clr: 0 },
  };

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.15) continue;
    const midXSeg = (a[0] + b[0]) * 0.5;
    const midZSeg = (a[1] + b[1]) * 0.5;
    if (
      isCrushedUnderLowRamp(queryStage3Approach, a[0], a[1], 1.8) ||
      isCrushedUnderLowRamp(queryStage3Approach, midXSeg, midZSeg, 1.8) ||
      isCrushedUnderLowRamp(queryStage3Approach, b[0], b[1], 1.8)
    ) {
      continue;
    }
    const segDx = (b[0] - a[0]) / segLen;
    const segDz = (b[1] - a[1]) / segLen;
    const rx0 = nxArr[i], rz0 = nzArr[i];
    const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
    const yaBase = yDeckArr[i];
    const ybBase = yDeckArr[i + 1];

    for (const side of [-1, 1]) {
      if (road.coreProfile?.suppressSidewalkSides?.includes(side)) continue;
      const sideKey = String(side);
      const innerOff = side * halfW;
      const axIn0 = a[0] + rx0 * innerOff;
      const azIn0 = a[1] + rz0 * innerOff;
      const bxIn0 = b[0] + rx1 * innerOff;
      const bzIn0 = b[1] + rz1 * innerOff;
      const mxIn0 = (axIn0 + bxIn0) * 0.5;
      const mzIn0 = (azIn0 + bzIn0) * 0.5;

      // 防内弯蝴蝶结反折：内路缘边必须顺道路前进方向
      if ((bxIn0 - axIn0) * segDx + (bzIn0 - azIn0) * segDz <= 0.10 * segLen) continue;

      // 优先按预规划的路口圆角切点 [t0, t1] 精准裁切，使直路人行道严丝合缝止于切点 T，绝不伸出方角或留出空缺！
      let t0 = 0;
      let t1 = 1;
      let trimStart = null;
      let trimEnd = null;
      let insideFillet = false;
      const trims = trimsByRoadSide ? trimsByRoadSide.get(`${road.id}:${sideKey}`) : null;
      if (trims && trims.length > 0) {
        for (let trIdx = 0; trIdx < trims.length; trIdx++) {
          const tr = trims[trIdx];
          const pMid = Math.abs((mxIn0 - tr.vx) * tr.nX + (mzIn0 - tr.vz) * tr.nZ);
          if (pMid > 2.4) continue;
          const sA = (axIn0 - tr.vx) * tr.ux + (azIn0 - tr.vz) * tr.uz;
          const sB = (bxIn0 - tr.vx) * tr.ux + (bzIn0 - tr.vz) * tr.uz;
          if (Math.max(sA, sB) < -tr.otherHalfW - 4.5) continue;
          if (Math.min(sA, sB) >= tr.dTan - 0.02) continue;

          if (sA <= tr.dTan + 0.02 && sB <= tr.dTan + 0.02) {
            insideFillet = true;
            break;
          }
          const ds = sB - sA;
          if (Math.abs(ds) < 1e-4) continue;
          const frac = (tr.dTan - sA) / ds;
          if (ds > 0) {
            // 沿道路从路口向外离开：截去 [0, frac)，起点严密吸附至切点 T
            if (frac > t0) {
              t0 = frac;
              trimStart = tr;
            }
          } else {
            // 沿道路向路口逼近：截去 (frac, 1]，终点严密吸附至切点 T
            if (frac < t1) {
              t1 = frac;
              trimEnd = tr;
            }
          }
        }
      }
      if (insideFillet || t1 - t0 < 0.03) continue;

      // 计算经切点裁切后的实际有效段起止点与法线
      const caX = a[0] + (b[0] - a[0]) * t0;
      const caZ = a[1] + (b[1] - a[1]) * t0;
      const cbX = a[0] + (b[0] - a[0]) * t1;
      const cbZ = a[1] + (b[1] - a[1]) * t1;
      let rxa = rx0 + (rx1 - rx0) * t0;
      let rza = rz0 + (rz1 - rz0) * t0;
      const rla = Math.hypot(rxa, rza) || 1;
      rxa /= rla; rza /= rla;
      let rxb = rx0 + (rx1 - rx0) * t1;
      let rzb = rz0 + (rz1 - rz0) * t1;
      const rlb = Math.hypot(rxb, rzb) || 1;
      rxb /= rlb; rzb /= rlb;

      const axIn = trimStart ? trimStart.tx : caX + rxa * innerOff;
      const azIn = trimStart ? trimStart.tz : caZ + rza * innerOff;
      const bxIn = trimEnd ? trimEnd.tx : cbX + rxb * innerOff;
      const bzIn = trimEnd ? trimEnd.tz : cbZ + rzb * innerOff;
      const mxIn = (axIn + bxIn) * 0.5;
      const mzIn = (azIn + bzIn) * 0.5;
      const effLen = segLen * (t1 - t0);

      const curbTopA = (trimStart ? trimStart.yDeck : yaBase + (ybBase - yaBase) * t0) + spec.curbH;
      const curbTopB = (trimEnd ? trimEnd.yDeck : yaBase + (ybBase - yaBase) * t1) + spec.curbH;

      const pCache = prevInnerClr[sideKey];
      const clrA =
        pCache.idx === i && pCache.x === axIn && pCache.z === azIn
          ? pCache.clr
          : footprint.clearanceToOther(axIn, azIn, road.id, i, 1, sidewalkSearch, 2);
      const clrM = footprint.clearanceToOther(mxIn, mzIn, road.id, i, 1, sidewalkSearch, 2);
      const clrB = footprint.clearanceToOther(bxIn, bzIn, road.id, i + 1, 1, sidewalkSearch, 2);
      pCache.idx = i + 1;
      pCache.x = bxIn;
      pCache.z = bzIn;
      pCache.clr = clrB;
      const minClr = Math.min(clrA, clrM, clrB);

      const outDirAx = trimStart ? trimStart.nX : side * rxa;
      const outDirAz = trimStart ? trimStart.nZ : side * rza;
      const outDirBx = trimEnd ? trimEnd.nX : side * rxb;
      const outDirBz = trimEnd ? trimEnd.nZ : side * rzb;

      const axCurb = axIn + outDirAx * (curbW + 0.16);
      const azCurb = azIn + outDirAz * (curbW + 0.16);
      const bxCurb = bxIn + outDirBx * (curbW + 0.16);
      const bzCurb = bzIn + outDirBz * (curbW + 0.16);
      if ((bxCurb - axCurb) * segDx + (bzCurb - azCurb) * segDz <= 0.05 * effLen) continue;

      // 到同一组沥青边界的净空减少量不超过采样点位移。法向量已经归一化，
      // 故可由内缘净空给外缘保守下界；临界处和圆角仍用原位置精确查询。
      const trimmed = trimStart || trimEnd;
      const minimum = trimmed ? -0.05 : 0.20;
      if (trimmed ? clrM < -0.05 : minClr < curbW + 0.25) continue;
      if (trimmed || clrM < curbW + 0.16 + minimum + 0.001) {
        const clrOutM = footprint.clearanceToOther(
          (axCurb + bxCurb) * 0.5,
          (azCurb + bzCurb) * 0.5,
          road.id, i, 1, curbSearch, 2
        );
        if (clrOutM < minimum) continue;
      }

      let safeSwA = trimStart ? trimStart.swW : Math.min(maxSwW, Math.max(0, clrA - curbW - 0.26));
      let safeSwB = trimEnd ? trimEnd.swW : Math.min(maxSwW, Math.max(0, clrB - curbW - 0.26));
      // 当两条平行道路间残留窄人行道夹缝（< 0.85m）时，微扩 +0.35m 在统一 y + 0.16m 平齐无缝咬合，消除细裂沟！
      const gapThresh = maxSwW + curbW + 0.85;
      if (!trimStart && maxSwW > 0.5 && clrA > maxSwW + curbW + 0.05 && clrA < gapThresh) {
        safeSwA = Math.min(maxSwW + 0.35, Math.max(safeSwA, clrA - curbW - 0.10));
      }
      if (!trimEnd && maxSwW > 0.5 && clrB > maxSwW + curbW + 0.05 && clrB < gapThresh) {
        safeSwB = Math.min(maxSwW + 0.35, Math.max(safeSwB, clrB - curbW - 0.10));
      }
      if (!trimStart && !trimEnd) {
        const safeSwCapM = Math.max(0, clrM - curbW - 0.26);
        safeSwA = Math.min(safeSwA, safeSwCapM + effLen * 0.25 + 0.35);
        safeSwB = Math.min(safeSwB, safeSwCapM + effLen * 0.25 + 0.35);
      }

      // 外缘实测防侵入 + 防弯内自反折 + 防陡峭山坡崖壁切入人行道（切点吸附端保持严密等宽）
      for (let iter = 0; iter < 2; iter++) {
        const prevSwA = safeSwA;
        const prevSwB = safeSwB;
        const aOx = axIn + outDirAx * (curbW + safeSwA);
        const aOz = azIn + outDirAz * (curbW + safeSwA);
        const bOx = bxIn + outDirBx * (curbW + safeSwB);
        const bOz = bzIn + outDirBz * (curbW + safeSwB);
        const mOx = (aOx + bOx) * 0.5, mOz = (aOz + bOz) * 0.5;

        const outFwd = (bOx - aOx) * segDx + (bOz - aOz) * segDz;
        if (outFwd <= 0.12 * effLen && !trimStart && !trimEnd) {
          safeSwA *= 0.45;
          safeSwB *= 0.45;
          if (safeSwA < 0.15 && safeSwB < 0.15) {
            safeSwA = 0;
            safeSwB = 0;
            break;
          }
          continue;
        }
        if (!trimStart) {
          if (clrA < curbW + prevSwA + 0.221) {
            const ocA = footprint.clearanceToOther(aOx, aOz, road.id, i, 1, curbSearch, 2);
            if (ocA < 0.22) safeSwA = Math.max(0, safeSwA - (0.24 - ocA));
          }
          if (terrainSampler && terrainSampler.sample(aOx, aOz) > curbTopA - 0.03) safeSwA *= 0.4;
        }
        if (!trimEnd) {
          if (clrB < curbW + prevSwB + 0.221) {
            const ocB = footprint.clearanceToOther(bOx, bOz, road.id, i + 1, 1, curbSearch, 2);
            if (ocB < 0.22) safeSwB = Math.max(0, safeSwB - (0.24 - ocB));
          }
          if (terrainSampler && terrainSampler.sample(bOx, bOz) > curbTopB - 0.03) safeSwB *= 0.4;
        }
        if (!trimmed && clrM < curbW + (prevSwA + prevSwB) * 0.5 + 0.221) {
          const ocM = footprint.clearanceToOther(mOx, mOz, road.id, i, 1, curbSearch, 2);
          if (ocM < 0.22) {
            const trimDelta = 0.24 - ocM;
            safeSwA = Math.max(0, safeSwA - trimDelta);
            safeSwB = Math.max(0, safeSwB - trimDelta);
          }
        }
        if (safeSwA === prevSwA && safeSwB === prevSwB) break;
      }

      sideValid[sideKey][i] = {
        segLen: effLen,
        swA: safeSwA,
        swB: safeSwB,
        t0,
        t1,
        trimStart,
        trimEnd,
      };
    }
  }

  // 清除孤立碎石岛片段（保留直连圆角切点的短街段），并保证绝不生成“只有裸路缘石却无背后人行道”的残桩！
  for (const sideKey of ['-1', '1']) {
    const arr = sideValid[sideKey];
    let runStart = -1;
    let runLen = 0;
    let runTouchesFillet = false;
    for (let i = 0; i <= segCount; i++) {
      if (i < segCount && arr[i]) {
        if (runStart < 0) runStart = i;
        runLen += arr[i].segLen;
        if (arr[i].trimStart || arr[i].trimEnd) runTouchesFillet = true;
      } else {
        if (runStart >= 0) {
          const minRunLen = runTouchesFillet ? 1.8 : 5.2;
          if (runLen < minRunLen) {
            for (let k = runStart; k < i; k++) arr[k] = null;
          } else {
            const runEnd = i;
            const vCount = runEnd - runStart + 1;
            const swV = new Float64Array(vCount);
            swV[0] = arr[runStart].swA;
            swV[vCount - 1] = arr[runEnd - 1].swB;
            for (let v = 1; v < vCount - 1; v++) {
              swV[v] = Math.min(arr[runStart + v - 1].swB, arr[runStart + v].swA);
            }
            const maxSlope = 0.24;
            for (let v = 1; v < vCount; v++) {
              const sL = arr[runStart + v - 1].segLen;
              const cap = swV[v - 1] + Math.min(0.42, sL * maxSlope);
              if (swV[v] > cap) swV[v] = cap;
            }
            for (let v = vCount - 2; v >= 0; v--) {
              const sL = arr[runStart + v].segLen;
              const cap = swV[v + 1] + Math.min(0.42, sL * maxSlope);
              if (swV[v] > cap) swV[v] = cap;
            }
            // 锁定圆角切点处的人行道宽度与圆角完全 0mm 对齐
            if (arr[runStart].trimStart) swV[0] = arr[runStart].trimStart.swW;
            if (arr[runEnd - 1].trimEnd) swV[vCount - 1] = arr[runEnd - 1].trimEnd.swW;

            for (let k = runStart; k < runEnd; k++) {
              const aW = arr[k].trimStart ? arr[k].trimStart.swW : swV[k - runStart];
              const bW = arr[k].trimEnd ? arr[k].trimEnd.swW : swV[k - runStart + 1];
              // 杜绝裸露灰路缘残桩：双端均 < 0.45m 整段裁除；只要保留就保证双端背后均有实心人行道（>= 0.45m）！
              if (aW < 0.45 && bW < 0.45) {
                arr[k] = null;
              } else {
                arr[k].swA = Math.max(0.45, aW);
                arr[k].swB = Math.max(0.45, bW);
              }
            }
          }
        }
        runStart = -1;
        runLen = 0;
        runTouchesFillet = false;
      }
    }
    // 支路二次清除非圆角孤立短段
    if (spec.rank <= 2) {
      let s2 = -1, l2 = 0, tf2 = false;
      for (let i = 0; i <= segCount; i++) {
        if (i < segCount && arr[i]) {
          if (s2 < 0) s2 = i;
          l2 += arr[i].segLen;
          if (arr[i].trimStart || arr[i].trimEnd) tf2 = true;
        } else {
          if (s2 >= 0 && l2 < (tf2 ? 1.8 : 5.2)) {
            for (let k = s2; k < i; k++) arr[k] = null;
          }
          s2 = -1;
          l2 = 0;
          tf2 = false;
        }
      }
    }
  }

  let distAccum = 0;
  let grateAccum = 6;
  let manholeAccum = 14 + (road.id % 13);
  let lampAccum = 14;
  let railAccum = 0;
  const dummy = new THREE.Object3D();

  const isWideMultiLane = width >= 9.4 && spec.laneDashes;
  const hasDoubleYellow = spec.doubleYellow && width >= 6.8;
  const markLift = 0.028;
  const prevSideState = { '-1': null, '1': null };
  let roadTotalLen = 0;
  for (let i = 0; i < segCount; i++) {
    roadTotalLen += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  const isTinyInteriorConnector = roadTotalLen < 20.0 && !road.coreProfile?.isSyntheticCoreAxis;

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 0.15) continue;
    const segDx = (b[0] - a[0]) / segLen;
    const segDz = (b[1] - a[1]) / segLen;
    const midXSeg = (a[0] + b[0]) * 0.5;
    const midZSeg = (a[1] + b[1]) * 0.5;
    if (
      isCrushedUnderLowRamp(queryStage3Approach, a[0], a[1], 1.8) ||
      isCrushedUnderLowRamp(queryStage3Approach, midXSeg, midZSeg, 1.8) ||
      isCrushedUnderLowRamp(queryStage3Approach, b[0], b[1], 1.8)
    ) {
      for (const sideKey of ['-1', '1']) {
        if (prevSideState[sideKey]) {
          if (!isMobileLite) {
            capSidewalkEnd(buckets.curb, prevSideState[sideKey], segDx, segDz);
          }
          prevSideState[sideKey] = null;
        }
      }
      if (cleanupStats) cleanupStats.crushedUnderRampSegs++;
      distAccum += segLen;
      continue;
    }

    const rx0 = nxArr[i], rz0 = nzArr[i];
    const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
    const ya = yDeckArr[i];
    const yb = yDeckArr[i + 1];
    const curbTopA = ya + spec.curbH;
    const curbTopB = yb + spec.curbH;

    // 7.3 机动车道沥青主面（低等级支路或被更高等级宽路完全覆盖的重迭段略过，杜绝共面闪烁与双标线）
    const higherRank = Math.max(3, spec.rank + 1);
    const skipBuriedMinor =
      spec.rank <= 3 &&
      footprint.clearanceToOther(a[0], a[1], road.id, i, higherRank, curbSearch, 2) < -0.10 &&
      footprint.clearanceToOther((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, road.id, i, higherRank, curbSearch, 2) < -0.10 &&
      footprint.clearanceToOther(b[0], b[1], road.id, i + 1, higherRank, curbSearch, 2) < -0.10;
    if (!skipBuriedMinor) {
      pushUpQuad(
        asphaltBucket,
        a[0] - rx0 * halfW, ya, a[1] - rz0 * halfW,
        a[0] + rx0 * halfW, ya, a[1] + rz0 * halfW,
        b[0] + rx1 * halfW, yb, b[1] + rz1 * halfW,
        b[0] - rx1 * halfW, yb, b[1] - rz1 * halfW
      );
    }

    const emittedSide = { '-1': false, '1': false };

    // 7.4 左右两侧路缘石 + 抬高立体人行道（切点无缝吸附圆角倒角，杜绝裸露灰路缘残桩！）
    for (const side of [-1, 1]) {
      if (road.coreProfile?.suppressSidewalkSides?.includes(side)) continue;
      const sideKey = String(side);
      const innerOff = side * halfW;
      const axInFull = a[0] + rx0 * innerOff;
      const azInFull = a[1] + rz0 * innerOff;
      const bxInFull = b[0] + rx1 * innerOff;
      const bzInFull = b[1] + rz1 * innerOff;
      const skirtAFull = side < 0 ? ySkirtLArr[i] : ySkirtRArr[i];
      const skirtBFull = side < 0 ? ySkirtLArr[i + 1] : ySkirtRArr[i + 1];

      const info = sideValid[sideKey][i];
      const sampleRaw = terrainSampler ? terrainSampler.sample : mapCtx.sampleHeight;
      if (!info) {
        if (prevSideState[sideKey]) {
          const st = prevSideState[sideKey];
          const tCap = sampleRaw(st.outX, st.outZ);
          const capHigh =
            st.yTop - tCap > 0.48 &&
            footprint.clearanceToOther(st.outX, st.outZ, road.id, -999, 1, curbSearch, 2) > 0.4;
          if (capHigh || !isMobileLite) {
            capSidewalkEnd(capHigh ? buckets.roadEmbankment : buckets.curb, st, segDx, segDz);
          }
          prevSideState[sideKey] = null;
        }
        // 仅在真正的高坡路基（高于周边地形 > 0.34m）补齐实心路基裙边；平地路口（deckLift = 0.18m）绝不冒出裸露灰路缘残条！
        const mxIn = (axInFull + bxInFull) * 0.5;
        const mzIn = (azInFull + bzInFull) * 0.5;
        if (
          (bxInFull - axInFull) * segDx + (bzInFull - azInFull) * segDz > 0.05 * segLen &&
          footprint.clearanceToOther(mxIn, mzIn, road.id, i, 1, curbSearch, 2) > 0.25
        ) {
          const tEdgeA = Math.min(
            sampleRaw(axInFull, azInFull),
            sampleRaw(axInFull + side * rx0 * 0.8, azInFull + side * rz0 * 0.8)
          );
          const tEdgeB = Math.min(
            sampleRaw(bxInFull, bzInFull),
            sampleRaw(bxInFull + side * rx1 * 0.8, bzInFull + side * rz1 * 0.8)
          );
          if (ya - tEdgeA > 0.34 || yb - tEdgeB > 0.34) {
            const skEdgeA = Math.min(skirtAFull, tEdgeA - 0.95);
            const skEdgeB = Math.min(skirtBFull, tEdgeB - 0.95);
            const isHighEmbankment = ya - tEdgeA > 0.48 || yb - tEdgeB > 0.48;
            if (isHighEmbankment || !isMobileLite) {
              pushSideQuad(
                isHighEmbankment ? buckets.roadEmbankment : buckets.curb,
                axInFull, ya, azInFull,
                bxInFull, yb, bzInFull,
                bxInFull, skEdgeB, bzInFull,
                axInFull, skEdgeA, azInFull,
                side * rx0, side * rz0
              );
            }
          }
        }
        continue;
      }

      const { swA, swB, t0 = 0, t1 = 1, trimStart = null, trimEnd = null } = info;
      const caX = a[0] + (b[0] - a[0]) * t0;
      const caZ = a[1] + (b[1] - a[1]) * t0;
      const cbX = a[0] + (b[0] - a[0]) * t1;
      const cbZ = a[1] + (b[1] - a[1]) * t1;

      let rxa = rx0 + (rx1 - rx0) * t0;
      let rza = rz0 + (rz1 - rz0) * t0;
      const rla = Math.hypot(rxa, rza) || 1;
      rxa /= rla; rza /= rla;
      let rxb = rx0 + (rx1 - rx0) * t1;
      let rzb = rz0 + (rz1 - rz0) * t1;
      const rlb = Math.hypot(rxb, rzb) || 1;
      rxb /= rlb; rzb /= rlb;

      const outDirAx = trimStart ? trimStart.nX : side * rxa;
      const outDirAz = trimStart ? trimStart.nZ : side * rza;
      const outDirBx = trimEnd ? trimEnd.nX : side * rxb;
      const outDirBz = trimEnd ? trimEnd.nZ : side * rzb;

      const axIn = trimStart ? trimStart.tx : caX + rxa * innerOff;
      const azIn = trimStart ? trimStart.tz : caZ + rza * innerOff;
      const bxIn = trimEnd ? trimEnd.tx : cbX + rxb * innerOff;
      const bzIn = trimEnd ? trimEnd.tz : cbZ + rzb * innerOff;

      const yaEff = trimStart ? trimStart.yDeck : ya + (yb - ya) * t0;
      const ybEff = trimEnd ? trimEnd.yDeck : ya + (yb - ya) * t1;
      const curbTopAEff = yaEff + spec.curbH;
      const curbTopBEff = ybEff + spec.curbH;
      const skirtA = skirtAFull + (skirtBFull - skirtAFull) * t0;
      const skirtB = skirtAFull + (skirtBFull - skirtAFull) * t1;

      const curbOutAx = axIn + outDirAx * curbW;
      const curbOutAz = azIn + outDirAz * curbW;
      const curbOutBx = bxIn + outDirBx * curbW;
      const curbOutBz = bzIn + outDirBz * curbW;

      const swOutAx = axIn + outDirAx * (curbW + swA);
      const swOutAz = azIn + outDirAz * (curbW + swA);
      const swOutBx = bxIn + outDirBx * (curbW + swB);
      const swOutBz = bzIn + outDirBz * (curbW + swB);

      if (!prevSideState[sideKey] && !trimStart) {
        const tCapStart = sampleRaw(swOutAx, swOutAz);
        const capStartHigh =
          curbTopAEff - tCapStart > 0.48 &&
          footprint.clearanceToOther(swOutAx, swOutAz, road.id, -999, 1, curbSearch, 2) > 0.4;
        if (capStartHigh || !isMobileLite) {
          capSidewalkEnd(
            capStartHigh ? buckets.roadEmbankment : buckets.curb,
            {
              inX: axIn, inZ: azIn,
              outX: swOutAx, outZ: swOutAz,
              yBotIn: yaEff, yBotOut: skirtA, yTop: curbTopAEff,
            },
            -segDx, -segDz
          );
        }
      }

      if (!isMobileLite) {
        pushSideQuad(
          buckets.curb,
          axIn, yaEff, azIn,
          bxIn, ybEff, bzIn,
          bxIn, curbTopBEff, bzIn,
          axIn, curbTopAEff, azIn,
          -outDirAx, -outDirAz
        );
        pushUpQuad(
          buckets.curb,
          axIn, curbTopAEff, azIn,
          curbOutAx, curbTopAEff, curbOutAz,
          curbOutBx, curbTopBEff, curbOutBz,
          bxIn, curbTopBEff, bzIn
        );

        if (spec.rank >= 2) {
          buckets.curbOutlines.push(axIn, curbTopAEff + 0.015, azIn, bxIn, curbTopBEff + 0.015, bzIn);
        }

        pushUpQuad(
          buckets.sidewalk,
          curbOutAx, curbTopAEff, curbOutAz,
          swOutAx, curbTopAEff, swOutAz,
          swOutBx, curbTopBEff, swOutBz,
          curbOutBx, curbTopBEff, curbOutBz
        );
      } else {
        // 移动端省略独立 RoadCurbs3D（省 184MB 内存），人行道内缘无缝贴齐机动车道边缘（零 22cm 缝隙）
        pushUpQuad(
          buckets.sidewalk,
          axIn, curbTopAEff, azIn,
          swOutAx, curbTopAEff, swOutAz,
          swOutBx, curbTopBEff, swOutBz,
          bxIn, curbTopBEff, bzIn
        );
      }

      const tOutA = Math.min(
        sampleRaw(swOutAx, swOutAz),
        sampleRaw(swOutAx + outDirAx * 0.8, swOutAz + outDirAz * 0.8)
      );
      const tOutB = Math.min(
        sampleRaw(swOutBx, swOutBz),
        sampleRaw(swOutBx + outDirBx * 0.8, swOutBz + outDirBz * 0.8)
      );
      const isHighEmbankment = curbTopAEff - tOutA > 0.48 || curbTopBEff - tOutB > 0.48;
      if (isHighEmbankment || !isMobileLite) {
        pushSideQuad(
          isHighEmbankment ? buckets.roadEmbankment : buckets.curb,
          swOutAx, curbTopAEff, swOutAz,
          swOutBx, curbTopBEff, swOutBz,
          swOutBx, skirtB, swOutBz,
          swOutAx, skirtA, swOutAz,
          outDirAx, outDirAz
        );
      }

      emittedSide[sideKey] = true;
      // 若本段终点正好严密接入圆角切点 T，不设 prevSideState，避免在平滑圆角接缝处多出竖向封口墙！
      prevSideState[sideKey] = trimEnd
        ? null
        : {
            inX: bxIn, inZ: bzIn,
            outX: swOutBx, outZ: swOutBz,
            yBotIn: ybEff, yBotOut: skirtB, yTop: curbTopBEff,
          };
    }

    // 7.5 车道标线（逐条标线严格校验偏移后的起/中/终点净空与斑马线 OBB，临界段自动 4 细分齐平止线，杜绝斜切交叉口与斑马线！）
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const markingSafe =
      !crosswalkIndex.isInBox(a[0], a[1], 0.45, 0.25) &&
      !crosswalkIndex.isInBox(midX, midZ, 0.45, 0.25) &&
      !crosswalkIndex.isInBox(b[0], b[1], 0.45, 0.25) &&
      !footprint.isInsideOther(a[0], a[1], road.id, i, 0.55, 1) &&
      !footprint.isInsideOther(midX, midZ, road.id, i, 0.55, 1) &&
      !footprint.isInsideOther(b[0], b[1], road.id, i + 1, 0.55, 1);

    // 只要整段未完全落入其他路口中心，逐条标线均经 emitSafeStrip 在真实偏移位置精确裁切（T 字口对侧边线不断，临斑马线/交叉口齐平收口！）
    // 路口内部极短接驳段（< 20m）不画中线与虚线，彻底消除大型复杂路口中央冒出 1m 孤立双黄线残点！
    const handledByCoreAxis =
      isTinyInteriorConnector
        ? true
        : road.coreProfile &&
          (road.coreProfile.isHedong
            ? emitHedongSegmentMarkings
            : road.coreProfile.isLiunan
              ? emitLiunanSegmentMarkings
              : road.coreProfile.isLiubei
                ? emitLiubeiSegmentMarkings
                : road.coreProfile.isYufeng
                  ? emitYufengSegmentMarkings
                  : emitCoreAxisSegmentMarkings)({
            road,
            profile: road.coreProfile,
            a,
            b,
            rx0,
            rz0,
            rx1,
            rz1,
            ya,
            yb,
            halfW,
            distAccum,
            markLift,
            emittedSide,
            footprint,
            crosswalkIndex,
            markingCtx,
            segIdx: i,
            buckets,
          });

    if (!handledByCoreAxis) {
      const yA = ya + markLift;
      const yB = yb + markLift;
      const emitLine = (bucket, off, w, opts) => {
        if (markingCtx) {
          markingCtx.emitSafeStrip(bucket, road, i, a, b, rx0, rz0, rx1, rz1, yA, yB, off, w, opts);
        } else if (markingSafe) {
          pushStrip(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, w);
        }
      };

      if (hasDoubleYellow) {
        for (const off of [-0.14, 0.14]) {
          emitLine(buckets.markingYellow, off, 0.11, { otherMargin: 0.55 });
        }
      } else if (spec.rank === 2 && width >= 6.0) {
        if (Math.floor(distAccum / 4.5) % 2 === 0) {
          emitLine(buckets.markingWhite, 0, 0.10, { otherMargin: 0.55 });
        }
      }

      if (spec.edgeLines && halfW >= 4.0) {
        for (const side of [-1, 1]) {
          if (!emittedSide[String(side)]) continue;
          emitLine(buckets.markingWhite, side * (halfW - 0.25), 0.10, { otherMargin: 0.52 });
        }
      }

      if (isWideMultiLane) {
        const phase = distAccum % 9.5;
        if (phase < 4.0) {
          for (const side of [-1, 1]) {
            const layout = computeTwoWayLaneLayout(road, side);
            for (const dOff of layout.dividerOffs) {
              emitLine(buckets.markingWhite, side * dOff, 0.11, { otherMargin: 0.55 });
            }
          }
        }
      }
    }

    // 7.6 街道高精细部构件（严格仅立于已真实生成的安全人行道/路缘之上，且绝不穿透上方高架桥！）
    if (spec.rank >= 3) {
      const midY = (ya + yb) * 0.5;
      const midCurbTop = (curbTopA + curbTopB) * 0.5;
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const midRx = (rx0 + rx1) * 0.5;
      const midRz = (rz0 + rz1) * 0.5;

      grateAccum += segLen;
      if (spec.grates && grateAccum >= 28 && !crosswalkIndex.isNear(midX, midZ, 2.5)) {
        grateAccum %= 28;
        const fLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const fux = (b[0] - a[0]) / fLen;
        const fuz = (b[1] - a[1]) / fLen;
        for (const side of [-1, 1]) {
          if (!emittedSide[String(side)]) continue;
          const gx = midX + midRx * side * (halfW - 0.26);
          const gz = midZ + midRz * side * (halfW - 0.26);
          if (footprint.isInsideOther(gx, gz, road.id, i, 0.8, 1)) continue;
          pushOrientedRect(buckets.gratesAndManholes, gx, midY + 0.022, gz, fux, fuz, 0.78, midRx, midRz, 0.42);
        }
      }

      // 城市道路铸铁圆形井盖（主次干道每 ~34m 落位，平贴路面 y = deckY + 0.015，合批至 gratesAndManholes，+0 Draw Calls）
      manholeAccum += segLen;
      if (spec.grates && manholeAccum >= 34 && !crosswalkIndex.isNear(midX, midZ, 3.2)) {
        manholeAccum %= 34;
        const laneSide = ((road.id + Math.floor(distAccum / 34)) & 1) === 0 ? 1 : -1;
        const laneOff = laneSide * Math.min(halfW * 0.44, 2.25);
        const mx = midX + midRx * laneOff;
        const mz = midZ + midRz * laneOff;
        if (!footprint.isInsideOther(mx, mz, road.id, i, 1.2, 1) && !mapCtx.isInRiver(mx, mz)) {
          pushFlatCircularManhole(buckets.gratesAndManholes, mx, midY + 0.015, mz, 0.39);
        }
      }

      railAccum += segLen;
      if (markingSafe && railAccum >= 4.2 && !crosswalkIndex.isNear(midX, midZ, 4.5)) {
        railAccum %= 4.2;
        if (
          !road.coreProfile?.suppressDefaultCenterGuardrail &&
          spec.rank >= 4 &&
          width >= 12.8 &&
          !footprint.isInsideOther(midX, midZ, road.id, i, 2.2, 1)
        ) {
          addGuardrailUnit(instances, dummy, midX, midY, midZ, yaw, 3.8);
        } else if (
          mapCtx.distanceToRiverShore(midX, midZ, 34) < 30 &&
          !isInWaterfrontLandmarkFrontage(midX, midZ)
        ) {
          const side =
            mapCtx.distanceToRiverShore(midX + midRx * 6, midZ + midRz * 6, 38) <
            mapCtx.distanceToRiverShore(midX - midRx * 6, midZ - midRz * 6, 38)
              ? 1
              : -1;
          if (emittedSide[String(side)]) {
            const off = side * (halfW + curbW + 0.22);
            const rxp = midX + midRx * off;
            const rzp = midZ + midRz * off;
            if (
              !footprint.isInsideOther(rxp, rzp, road.id, i, 1.5, 1) &&
              !isInWaterfrontLandmarkFrontage(rxp, rzp)
            ) {
              addGuardrailUnit(instances, dummy, rxp, midCurbTop, rzp, yaw, 3.8);
            }
          }
        }
      }

      // 地面道路统一由 StreetChunkStreamer 渲染精致 5.65m 复古动漫路灯，避免出现双套违和路灯；
      // 仅在跨桥引道/抬升路段（isBridge || layer >= 1）保留原有道路路灯照明！
      const emitElevatedLamp = Boolean(road.isBridge || road.layer >= 1);
      lampAccum += segLen;
      if (emitElevatedLamp && spec.lamps && lampAccum >= 44 && !crosswalkIndex.isNear(midX, midZ, 5.0)) {
        lampAccum %= 44;
        const side = Math.floor(distAccum / 44) % 2 === 0 ? 1 : -1;
        if (emittedSide[String(side)]) {
          const off = side * (halfW + curbW + 0.55);
          const lx = midX + midRx * off;
          const lz = midZ + midRz * off;
          const headX = lx - side * midRx * 1.55;
          const headZ = lz - side * midRz * 1.55;
          const groundAtLamp = terrainSampler ? terrainSampler.sample(lx, lz) : mapCtx.sampleHeight(lx, lz);
          if (
            !footprint.isInsideOther(lx, lz, road.id, i, 2.0, 1) &&
            !viaductFootprint.isInsideOther(lx, lz, -1, -999, 3.0, 1) &&
            !viaductFootprint.isInsideOther(headX, headZ, -1, -999, 2.2, 1) &&
            !isUnderFengqingCover(lx, lz) &&
            !isUnderFengqingCover(headX, headZ) &&
            groundAtLamp <= midCurbTop + 0.18 &&
            !mapCtx.isInRiver(lx, lz)
          ) {
            const armYaw = Math.atan2(-side * midRx, -side * midRz);

            dummy.position.set(lx, midCurbTop + 3.4, lz);
            dummy.rotation.set(0, armYaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            instances.lampPoles.push(dummy.matrix.clone());

            dummy.position.set(lx - side * midRx * 0.85, midCurbTop + 6.72, lz - side * midRz * 0.85);
            dummy.rotation.set(0, armYaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            instances.lampArms.push(dummy.matrix.clone());

            dummy.position.set(lx - side * midRx * 1.55, midCurbTop + 6.66, lz - side * midRz * 1.55);
            dummy.rotation.set(0, armYaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            instances.lampHeads.push(dummy.matrix.clone());
          }
        }
      }
    }

    distAccum += segLen;
  }

  const lastA = pts[nPts - 2];
  const lastB = pts[nPts - 1];
  const lLen = Math.hypot(lastB[0] - lastA[0], lastB[1] - lastA[1]) || 1;
  const sampleRawEnd = terrainSampler ? terrainSampler.sample : mapCtx.sampleHeight;
  for (const sideKey of ['-1', '1']) {
    if (prevSideState[sideKey]) {
      const st = prevSideState[sideKey];
      const tCapEnd = sampleRawEnd(st.outX, st.outZ);
      const capEndHigh =
        st.yTop - tCapEnd > 0.48 &&
        footprint.clearanceToOther(st.outX, st.outZ, road.id, -999, 1, curbSearch, 2) > 0.4;
      if (capEndHigh || !isMobileLite) {
        capSidewalkEnd(
          capEndHigh ? buckets.roadEmbankment : buckets.curb,
          st,
          (lastB[0] - lastA[0]) / lLen,
          (lastB[1] - lastA[1]) / lLen
        );
      }
    }
  }
}

function capSidewalkEnd(curbBucket, st, dirX, dirZ) {
  const yBotIn = st.yBotIn ?? st.yBot;
  const yBotOut = st.yBotOut ?? st.yBot;
  pushSideQuad(
    curbBucket,
    st.inX, yBotIn, st.inZ,
    st.outX, yBotOut, st.outZ,
    st.outX, st.yTop, st.outZ,
    st.inX, st.yTop, st.inZ,
    dirX, dirZ
  );
}

/**
 * 精确 TerrainSurfaceMesh 分片线性三角面高程采样器（与 TerrainAndRiverLayer 100% 同步对角线与 partial 岸线三角网）
 */
export function buildTerrainMeshSampler(mapCtx) {
  const { terrain, submergedSet } = mapCtx;
  const { minX, minZ, step, nx, nz } = terrain;
  const invStep = 1 / step;
  const cellsX = nx - 1;
  const cellsZ = nz - 1;
  const B = PLINTH_BOUNDS;

  // 预计算全部格点坐标与角点高程（替代热循环内每次 sample() 重复调 4 次 mapCtx.sampleHeight，100% 数值等价）
  const xCoords = new Float64Array(nx);
  const zCoords = new Float64Array(nz);
  for (let ix = 0; ix < nx; ix++) {
    xCoords[ix] = Math.max(B.minX, Math.min(B.maxX, minX + ix * step));
  }
  for (let iz = 0; iz < nz; iz++) {
    zCoords[iz] = Math.max(B.minZ, Math.min(B.maxZ, minZ + iz * step));
  }
  const invSpanX = new Float64Array(cellsX);
  const invSpanZ = new Float64Array(cellsZ);
  for (let ix = 0; ix < cellsX; ix++) {
    const dx = xCoords[ix + 1] - xCoords[ix];
    invSpanX[ix] = dx !== 0 ? 1 / dx : 1;
  }
  for (let iz = 0; iz < cellsZ; iz++) {
    const dz = zCoords[iz + 1] - zCoords[iz];
    invSpanZ[iz] = dz !== 0 ? 1 / dz : 1;
  }
  const cornerH = new Float64Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const cz = zCoords[iz];
    const row = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      cornerH[row + ix] = mapCtx.sampleHeight(xCoords[ix], cz);
    }
  }

  const partialTris = new Map();
  if (terrain.shore && terrain.shore.partial) {
    for (const [cellIdx, coords] of terrain.shore.partial) {
      const tris = [];
      for (let i = 0; i < coords.length; i += 6) {
        const ax = coords[i], az = coords[i + 1];
        const bx = coords[i + 2], bz = coords[i + 3];
        const cx = coords[i + 4], cz = coords[i + 5];
        const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(det) < 1e-6) continue;
        tris.push({
          ax, az, ya: mapCtx.sampleHeight(ax, az),
          bx, bz, yb: mapCtx.sampleHeight(bx, bz),
          cx, cz, yc: mapCtx.sampleHeight(cx, cz),
          invDet: 1 / det,
        });
      }
      if (tris.length > 0) partialTris.set(cellIdx, tris);
    }
  }

  function sample(x, z) {
    let ix = Math.floor((x - minX) * invStep);
    if (ix < 0) ix = 0;
    else if (ix >= cellsX) ix = cellsX - 1;
    let iz = Math.floor((z - minZ) * invStep);
    if (iz < 0) iz = 0;
    else if (iz >= cellsZ) iz = cellsZ - 1;
    const cellIdx = iz * cellsX + ix;
    if (submergedSet[cellIdx] === 1) return mapCtx.sampleHeight(x, z);

    const pList = partialTris.get(cellIdx);
    if (pList) {
      let bestY = -Infinity;
      for (let k = 0; k < pList.length; k++) {
        const t = pList[k];
        const w0 = ((t.bz - t.cz) * (x - t.cx) + (t.cx - t.bx) * (z - t.cz)) * t.invDet;
        const w1 = ((t.cz - t.az) * (x - t.cx) + (t.ax - t.cx) * (z - t.cz)) * t.invDet;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.002 && w1 >= -0.002 && w2 >= -0.002) {
          const y = w0 * t.ya + w1 * t.yb + w2 * t.yc;
          if (y > bestY) bestY = y;
        }
      }
      if (bestY > -1e8) return bestY;
    }

    const row0 = iz * nx + ix;
    const h00 = cornerH[row0];
    const h10 = cornerH[row0 + 1];
    const h01 = cornerH[row0 + nx];
    const h11 = cornerH[row0 + nx + 1];
    let u = (x - xCoords[ix]) * invSpanX[ix];
    if (u < 0) u = 0;
    else if (u > 1) u = 1;
    let v = (z - zCoords[iz]) * invSpanZ[iz];
    if (v < 0) v = 0;
    else if (v > 1) v = 1;

    if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
      if (v >= u) return h00 + (h01 - h00) * v + (h11 - h01) * u;
      return h00 + (h10 - h00) * u + (h11 - h10) * v;
    } else {
      if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
      return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
    }
  }

  function sampleMax(x, z) {
    const tH = sample(x, z);
    const bH = mapCtx.sampleHeight(x, z);
    return tH > bH ? tH : bH;
  }

  return { sample, sampleMax };
}

/**
 * 全城地面车行道交叉口共享标高顺平：
 * - 坡地/临江路段上，横向道路因横断面采样上坡侧地形而高于纵向道路（例如曙光中路 × 立新路高差 0.42m），
 *   造成路口路面钻穿与四角人行道垂直断崖。
 * - 自动扫描全城所有地面车行道（rank >= 1）的十字交叉、T 字丁字口与共线变宽接头，将同一交叉口内
 *   所有相交道路平滑抬升对齐至统一共享标高（仅保留毫米级 rank/microBias 防沥青 Z-fighting），
 *   并在路口外沿道路弧长 16m 范围内按三次平滑曲线（smoothstep）柔和过渡回自然贴地标高。
 */
function harmonizeGroundJunctionDeckHeights(groundRoads, footprint) {
  if (!groundRoads || groundRoads.length === 0 || !footprint) return;

  const roadById = new Map();
  const arcLengthsById = new Map();
  for (const road of groundRoads) {
    if (road.spec.rank < 1 || !road.pts || road.pts.length < 2 || !road.frames) continue;
    roadById.set(road.id, road);
    const pts = road.pts;
    const arc = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      arc[i] = arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    arcLengthsById.set(road.id, arc);
  }

  // 1) 收集全城所有地面车行道（rank >= 1）的段对段交叉点与端点汇入点
  const rawContacts = [];
  const { segments, grid, fastGrid } = footprint;
  const checkedPairs = new Set();

  for (const list of grid.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      const idA = list[i];
      const sA = segments[idA];
      if (sA.rank < 1) continue;
      for (let j = i + 1; j < list.length; j++) {
        const idB = list[j];
        const sB = segments[idB];
        if (sB.rank < 1 || sA.roadId === sB.roadId) continue;

        const padA = sA.len * 0.025 + 0.05;
        const padB = sB.len * 0.025 + 0.05;
        const pad = padA > padB ? padA : padB;
        if (
          sA.aMaxX + pad < sB.aMinX ||
          sB.aMaxX + pad < sA.aMinX ||
          sA.aMaxZ + pad < sB.aMinZ ||
          sB.aMaxZ + pad < sA.aMinZ
        ) {
          continue;
        }

        const pairKey = idA < idB ? idA * 1048576 + idB : idB * 1048576 + idA;
        if (checkedPairs.has(pairKey)) continue;
        checkedPairs.add(pairKey);

        const hit = segmentIntersection2D(sA.ax, sA.az, sA.bx, sA.bz, sB.ax, sB.az, sB.bx, sB.bz);
        if (hit) {
          rawContacts.push({
            x: hit[0],
            z: hit[1],
            maxHalfW: Math.max(sA.halfW, sB.halfW),
            roadIds: [sA.roadId, sB.roadId],
          });
        }
      }
    }
  }

  // T 字口与共线变宽接头（端点落在另一条车行道包络 2.2m 内）
  for (const road of roadById.values()) {
    const pts = road.pts;
    const endIndices = [0, pts.length - 1];
    for (const eIdx of endIndices) {
      const ex = pts[eIdx][0];
      const ez = pts[eIdx][1];
      const gx = Math.floor(ex / footprint.cellSize);
      const gz = Math.floor(ez / footprint.cellSize);
      for (let dx = -1; dx <= 1; dx++) {
        const rowBase = (gx + dx + 32768) * 65536;
        for (let dz = -1; dz <= 1; dz++) {
          const list = fastGrid ? fastGrid.get(rowBase + (gz + dz + 32768)) : grid.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const seg = segments[list[k]];
            if (seg.rank < 1 || seg.roadId === road.id) continue;
            const maxR = seg.halfW + 2.2;
            if (ex < seg.aMinX - maxR || ex > seg.aMaxX + maxR || ez < seg.aMinZ - maxR || ez > seg.aMaxZ + maxR) {
              continue;
            }
            const l2 = seg.l2;
            let t = l2 > 1e-8 ? ((ex - seg.ax) * seg.dx + (ez - seg.az) * seg.dz) / l2 : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const px = seg.ax + t * seg.dx;
            const pz = seg.az + t * seg.dz;
            const ddx = ex - px;
            const ddz = ez - pz;
            if (ddx * ddx + ddz * ddz <= maxR * maxR) {
              rawContacts.push({
                x: (ex + px) * 0.5,
                z: (ez + pz) * 0.5,
                maxHalfW: Math.max(road.width * 0.5, seg.halfW),
                roadIds: [road.id, seg.roadId],
              });
            }
          }
        }
      }
    }
  }

  if (rawContacts.length === 0) return;

  // 2) 聚类相邻接触点为统一交叉口节点（半径 8.5m，保证双幅分离车道不互相误吸）
  const clusterCell = 20;
  const cGrid = new Map();
  const clusters = [];

  for (const c of rawContacts) {
    const gx = Math.floor(c.x / clusterCell);
    const gz = Math.floor(c.z / clusterCell);
    let target = null;
    for (let dx = -1; dx <= 1 && !target; dx++) {
      for (let dz = -1; dz <= 1 && !target; dz++) {
        const list = cGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const cl of list) {
          if (Math.hypot(cl.x - c.x, cl.z - c.z) < 8.5) {
            target = cl;
            break;
          }
        }
      }
    }
    if (target) {
      target.sumX += c.x;
      target.sumZ += c.z;
      target.count++;
      target.x = target.sumX / target.count;
      target.z = target.sumZ / target.count;
      if (c.maxHalfW > target.maxHalfW) target.maxHalfW = c.maxHalfW;
      for (const rid of c.roadIds) target.roadIdSet.add(rid);
    } else {
      const cl = {
        x: c.x,
        z: c.z,
        sumX: c.x,
        sumZ: c.z,
        count: 1,
        maxHalfW: c.maxHalfW,
        roadIdSet: new Set(c.roadIds),
      };
      clusters.push(cl);
      const key = `${gx},${gz}`;
      let list = cGrid.get(key);
      if (!list) {
        list = [];
        cGrid.set(key, list);
      }
      list.push(cl);
    }
  }

  // 3) 两轮收敛：每处交叉口取参与道路中的最高合理地面标高（仅向上顺平，绝不把高侧路面压入山体地形！）
  const BLEND_LEN = 16.0;
  const MAX_GROUND_GAP = 1.8;

  for (let pass = 0; pass < 2; pass++) {
    const desiredByRoad = new Map();

    for (const cl of clusters) {
      if (cl.roadIdSet.size < 2) continue;

      // 找出每条参与道路距交叉口中心最近的顶点索引与当前标高
      const participants = [];
      let maxBaseY = -Infinity;

      for (const rid of cl.roadIdSet) {
        const road = roadById.get(rid);
        if (!road) continue;
        const pts = road.pts;
        const yArr = road.frames.yDeckArr;
        let bestIdx = -1;
        let bestDistSq = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const dSq = (pts[i][0] - cl.x) ** 2 + (pts[i][1] - cl.z) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
        const maxSearchR = cl.maxHalfW + road.width * 0.5 + 4.5;
        if (bestIdx < 0 || bestDistSq > maxSearchR * maxSearchR) continue;

        const orderBias = (road.spec.rank - 3) * 0.005 + (road.microBias ?? 0);
        const baseY = yArr[bestIdx] - orderBias;
        participants.push({ road, bestIdx, baseY, orderBias });
        if (baseY > maxBaseY) maxBaseY = baseY;
      }

      if (participants.length < 2 || !Number.isFinite(maxBaseY)) continue;

      // 过滤掉异常深层立体下穿（与最高路面相差超过 1.8m 的不强拉）
      const valid = participants.filter((p) => maxBaseY - p.baseY <= MAX_GROUND_GAP);
      if (valid.length < 2) continue;

      let minBaseY = Infinity;
      for (const p of valid) {
        if (p.baseY < minBaseY) minBaseY = p.baseY;
      }
      // 已经足够齐平（<= 1.5cm）则无需扰动
      if (maxBaseY - minBaseY <= 0.015) continue;

      for (const p of valid) {
        const { road, bestIdx, orderBias } = p;
        const pts = road.pts;
        const yArr = road.frames.yDeckArr;
        const arc = arcLengthsById.get(road.id);
        const targetY = maxBaseY + orderBias;
        const flatHalfLen = Math.max(cl.maxHalfW + 1.5, road.width * 0.5 + 1.2);
        const totalReach = flatHalfLen + BLEND_LEN;
        const sCenter = arc[bestIdx];

        let desired = desiredByRoad.get(road.id);
        if (!desired) {
          desired = Float64Array.from(yArr);
          desiredByRoad.set(road.id, desired);
        }

        for (let k = 0; k < pts.length; k++) {
          const distAlong = Math.abs(arc[k] - sCenter);
          if (distAlong > totalReach) continue;
          let w = 1.0;
          if (distAlong > flatHalfLen) {
            const u = (distAlong - flatHalfLen) / BLEND_LEN;
            w = 1.0 - u * u * (3 - 2 * u);
          }
          const cand = yArr[k] + (targetY - yArr[k]) * w;
          if (cand > desired[k]) {
            desired[k] = cand;
          }
        }
      }
    }

    for (const [rid, desired] of desiredByRoad.entries()) {
      const road = roadById.get(rid);
      if (!road) continue;
      const yArr = road.frames.yDeckArr;
      for (let i = 0; i < yArr.length; i++) {
        if (desired[i] > yArr[i]) {
          yArr[i] = desired[i];
        }
      }
    }
  }
}

function harmonizeMinorRoadDeckHeights(groundRoads, terrainSampler = null) {
  const cellSize = 24;
  const invCell = 1 / cellSize;
  const grid = new Map();
  const segs = [];

  for (const road of groundRoads) {
    if (road.spec.rank < 3 || !road.pts || !road.frames) continue;
    const pts = road.pts;
    const yArr = road.frames.yDeckArr;
    const halfW = road.width * 0.5;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      const sdx = bx - ax, sdz = bz - az;
      const l2 = sdx * sdx + sdz * sdz;
      const id = segs.length;
      const aMinX = ax < bx ? ax : bx;
      const aMaxX = ax > bx ? ax : bx;
      const aMinZ = az < bz ? az : bz;
      const aMaxZ = az > bz ? az : bz;
      segs.push({
        ax, az, sdx, sdz,
        invL2: l2 > 1e-8 ? 1 / l2 : 0,
        ya: yArr[i], dy: yArr[i + 1] - yArr[i],
        halfW, aMinX, aMaxX, aMinZ, aMaxZ,
      });
      const gx0 = Math.floor((aMinX - halfW - 6) * invCell);
      const gx1 = Math.floor((aMaxX + halfW + 6) * invCell);
      const gz0 = Math.floor((aMinZ - halfW - 6) * invCell);
      const gz1 = Math.floor((aMaxZ + halfW + 6) * invCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const ikey = rowBase + (gz + 32768);
          let list = grid.get(ikey);
          if (!list) {
            list = [];
            grid.set(ikey, list);
          }
          list.push(id);
        }
      }
    }
  }
  if (segs.length === 0) return;

  for (const road of groundRoads) {
    if (road.spec.rank > 2 || !road.pts || !road.frames) continue;
    const pts = road.pts;
    const yArr = road.frames.yDeckArr;
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], z = pts[i][1];
      const gx = Math.floor(x * invCell);
      const gz = Math.floor(z * invCell);
      // 每段已按 halfW + 6 写入所有覆盖格，bestClr 初始为 6.0，故单格查表即 100% 精确！
      const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
      if (!list) continue;
      let bestClr = 6.0;
      let bestMajorY = null;
      for (let k = 0; k < list.length; k++) {
        const s = segs[list[k]];
        const bound = s.halfW + bestClr;
        if (bound > 0 && (x < s.aMinX - bound || x > s.aMaxX + bound || z < s.aMinZ - bound || z > s.aMaxZ + bound)) {
          continue;
        }
        let t = s.invL2 > 0 ? ((x - s.ax) * s.sdx + (z - s.az) * s.sdz) * s.invL2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ddx = x - (s.ax + t * s.sdx);
        const ddz = z - (s.az + t * s.sdz);
        const dSq = ddx * ddx + ddz * ddz;
        if (bound > 0 && dSq >= bound * bound) continue;
        const clr = Math.sqrt(dSq) - s.halfW;
        if (clr < bestClr) {
          bestClr = clr;
          bestMajorY = s.ya + s.dy * t;
        }
      }
      if (bestMajorY !== null && bestClr < 4.5) {
        const minTerrainSafe = terrainSampler ? terrainSampler.sampleMax(x, z) + 0.045 : -Infinity;
        const targetCap = Math.max(bestMajorY - 0.004, minTerrainSafe);
        if (yArr[i] > targetCap) {
          if (bestClr <= 0.35) {
            yArr[i] = targetCap;
          } else {
            const u = (bestClr - 0.35) / 4.15;
            const blend = u * u * (3 - 2 * u);
            yArr[i] = targetCap + (yArr[i] - targetCap) * blend;
          }
        }
      }
    }
  }
}

function computeRibbonFrames(pts, halfW, totalSampleW, deckLift, terrainSampler, mapCtx) {
  const nPts = pts.length;
  const nxArr = new Float64Array(nPts);
  const nzArr = new Float64Array(nPts);
  const yDeckArr = new Float64Array(nPts);
  const ySkirtLArr = new Float64Array(nPts);
  const ySkirtRArr = new Float64Array(nPts);

  const sampleH = terrainSampler ? terrainSampler.sampleMax : mapCtx.sampleHeight;
  const sampleRaw = terrainSampler ? terrainSampler.sample : mapCtx.sampleHeight;
  const checkHalf = halfW + 0.55;

  for (let i = 0; i < nPts; i++) {
    let tx = 0;
    let tz = 0;
    let prevL = 0;
    let nextL = 0;
    let pdx = 0, pdz = 0, ndx = 0, ndz = 0;
    if (i > 0) {
      pdx = pts[i][0] - pts[i - 1][0];
      pdz = pts[i][1] - pts[i - 1][1];
      prevL = Math.hypot(pdx, pdz);
      if (prevL > 1e-6) {
        tx += pdx / prevL;
        tz += pdz / prevL;
      }
    }
    if (i + 1 < nPts) {
      ndx = pts[i + 1][0] - pts[i][0];
      ndz = pts[i + 1][1] - pts[i][1];
      nextL = Math.hypot(ndx, ndz);
      if (nextL > 1e-6) {
        tx += ndx / nextL;
        tz += ndz / nextL;
      }
    }
    let tl = Math.hypot(tx, tz);
    if (tl < 0.15) {
      // 防止近 180° 折返导致法线坍缩飞点
      if (nextL >= prevL && nextL > 1e-6) {
        tx = ndx / nextL;
        tz = ndz / nextL;
      } else if (prevL > 1e-6) {
        tx = pdx / prevL;
        tz = pdz / prevL;
      } else {
        tx = 1;
        tz = 0;
      }
      tl = 1;
    }
    tx /= tl;
    tz /= tl;
    const rx = -tz;
    const rz = tx;
    nxArr[i] = rx;
    nzArr[i] = rz;

    // 横向 5 点精确采样实际 TerrainSurfaceMesh 三角面高程，保证全路宽严密位于地形之上！
    const [px, pz] = pts[i];
    let maxH = sampleH(px, pz);
    for (const frac of [-1, -0.5, 0.5, 1]) {
      const h = sampleH(px + rx * checkHalf * frac, pz + rz * checkHalf * frac);
      if (h > maxH) maxH = h;
    }
    yDeckArr[i] = maxH + deckLift;
  }

  // 两轮段内中点/四分点弦高校验：彻底消灭跨 40m 地形屋脊/对角线折棱时三角形顶穿路面的微破面！
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i + 1 < nPts; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const rx0 = nxArr[i], rz0 = nzArr[i];
      const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
      for (const t of [0.25, 0.5, 0.75]) {
        const cx = a[0] + (b[0] - a[0]) * t;
        const cz = a[1] + (b[1] - a[1]) * t;
        const rxt = rx0 + (rx1 - rx0) * t;
        const rzt = rz0 + (rz1 - rz0) * t;
        let maxSegH = -Infinity;
        for (const s of [-1, 0, 1]) {
          const h = sampleH(cx + rxt * checkHalf * s, cz + rzt * checkHalf * s);
          if (h > maxSegH) maxSegH = h;
        }
        const needed = maxSegH + deckLift + 0.012;
        const interp = yDeckArr[i] * (1 - t) + yDeckArr[i + 1] * t;
        if (needed > interp) {
          const lift = needed - interp;
          yDeckArr[i] += lift;
          yDeckArr[i + 1] += lift;
        }
      }
    }
  }

  // 计算扎实深插地形的左右侧裙底高程（覆盖外缘人行道全宽，杜绝陡坡悬空）
  for (let i = 0; i < nPts; i++) {
    const [px, pz] = pts[i];
    const rx = nxArr[i];
    const rz = nzArr[i];
    const hEdgeL = sampleRaw(px - rx * halfW, pz - rz * halfW);
    const hOutL = sampleRaw(px - rx * totalSampleW, pz - rz * totalSampleW);
    const hEdgeR = sampleRaw(px + rx * halfW, pz + rz * halfW);
    const hOutR = sampleRaw(px + rx * totalSampleW, pz + rz * totalSampleW);
    ySkirtLArr[i] = Math.min(hEdgeL, hOutL, yDeckArr[i]) - 1.25;
    ySkirtRArr[i] = Math.min(hEdgeR, hOutR, yDeckArr[i]) - 1.25;
  }

  return { nxArr, nzArr, yDeckArr, ySkirtLArr, ySkirtRArr };
}

function addGuardrailUnit(instances, dummy, x, baseY, z, yaw, span) {
  dummy.position.set(x, baseY + 0.44, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  instances.guardrailPosts.push(dummy.matrix.clone());

  for (const h of [0.76, 0.42]) {
    dummy.position.set(x, baseY + h, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, span);
    dummy.updateMatrix();
    instances.guardrailBars.push(dummy.matrix.clone());
  }
}

/**
 * 8. 跨江桥梁桥头引道平滑衔接台：
 *    - 统一提升至 +6.2m 桥面净高（扣除 0.95m 梁厚后净空 >= 5.25m >= 5.0m，与 Viaduct L1=+6.2m 无缝同步）；
 *    - 逐段扫描所有被跨越的地面车行道与沿江亲水步道（rank >= 0），全程保持 >= 5.10m 净空直至完全跨过最远被交路后才平顺落坡至 0m；
 *    - 严禁挡墙/桥台落入任何车行道或亲水步道；长跨悬空段自动在安全净空位补齐混凝土桥墩，桥底面严格朝下 (-Y) 不剔除。
 * 返回 queryStage3Approach(x, z, maxDist) 供 ViaductAndCreekBridgeLayer 做 0m 误差对接！
 */
function buildBridgeHeadApproaches(
  approaches,
  viaductCandidates,
  creekBridges,
  groundRoads,
  footprint,
  terrainSampler,
  mapCtx,
  buckets
) {
  const STAGE3_CLEARANCE = 6.2;
  const BEAM_DEPTH = 0.88;
  const MIN_SOFFIT_HEADROOM = 5.10;
  const MIN_RAMP_RUN = 68;

  function findShoreCrossing(dryPt, wetPt) {
    let ax = dryPt[0], az = dryPt[1];
    let bx = wetPt[0], bz = wetPt[1];
    for (let k = 0; k < 12; k++) {
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (mapCtx.isInRiver(mx, mz)) {
        bx = mx;
        bz = mz;
      } else {
        ax = mx;
        az = mz;
      }
    }
    return [ax, az];
  }

  // 构建覆盖全城地面车行道 + 沿江亲水步行道（rank >= 0）的 3D 高程空间索引
  const gCell = 24;
  const gGrid = new Map();
  const gSegs = [];
  for (const road of groundRoads || []) {
    if (!road.pts || road.pts.length < 2 || !road.frames) continue;
    const pts = road.pts;
    const yArr = road.frames.yDeckArr;
    const hw = road.width * 0.5;
    const pStart = pts[0];
    const pEnd = pts[pts.length - 1];
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) continue;
      const id = gSegs.length;
      gSegs.push({
        ax, az, bx, bz,
        ya: yArr[i], yb: yArr[i + 1],
        halfW: hw,
        rank: road.spec.rank,
        dirX: (bx - ax) / len,
        dirZ: (bz - az) / len,
        rStartX: pStart[0], rStartZ: pStart[1],
        rEndX: pEnd[0], rEndZ: pEnd[1],
      });
      const pad = hw + 8;
      const gx0 = Math.floor((Math.min(ax, bx) - pad) / gCell);
      const gx1 = Math.floor((Math.max(ax, bx) + pad) / gCell);
      const gz0 = Math.floor((Math.min(az, bz) - pad) / gCell);
      const gz1 = Math.floor((Math.max(az, bz) + pad) / gCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          let list = gGrid.get(k);
          if (!list) {
            list = [];
            gGrid.set(k, list);
          }
          list.push(id);
        }
      }
    }
  }

  function queryCrossedGround(x, z, bHalfW, bDirX, bDirZ, landX, landZ, sToLand) {
    const gx = Math.floor(x / gCell);
    const gz = Math.floor(z / gCell);
    let crossed = false;
    let maxDeckY = -Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = gGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const s = gSegs[list[k]];
          const sdx = s.bx - s.ax, sdz = s.bz - s.az;
          const l2 = sdx * sdx + sdz * sdz;
          let t = l2 > 1e-8 ? ((x - s.ax) * sdx + (z - s.az) * sdz) / l2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const d = Math.hypot(x - (s.ax + t * sdx), z - (s.az + t * sdz));
          const extraPad = s.rank >= 1 ? 2.6 : 1.8;
          if (d >= bHalfW + s.halfW + extraPad) continue;

          // 排除陆侧起落端点处顺向衔接的平交地面延伸道路（仅针对横穿桥下的横向/斜交路与亲水步道）
          if (isWenchangWestParallelSlipSegment(s, bDirX, bDirZ, x, z)) continue;
          if (sToLand < 14) {
            const align = Math.abs(s.dirX * bDirX + s.dirZ * bDirZ);
            const endAtLand =
              Math.hypot(s.rStartX - landX, s.rStartZ - landZ) < 6.0 ||
              Math.hypot(s.rEndX - landX, s.rEndZ - landZ) < 6.0;
            if (align > 0.72 || endAtLand) continue;
          }

          crossed = true;
          const deckY = s.ya + (s.yb - s.ya) * t;
          if (deckY > maxDeckY) maxDeckY = deckY;
        }
      }
    }
    return crossed ? maxDeckY : null;
  }

  function hasAnyGroundNear(x, z, radius) {
    const gx = Math.floor(x / gCell);
    const gz = Math.floor(z / gCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = gGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const s = gSegs[list[k]];
          const d = distPointToSegment(x, z, s.ax, s.az, s.bx, s.bz);
          if (d < s.halfW + radius) return true;
        }
      }
    }
    return false;
  }

  // 收集全部高架与跨溪桥端点，用于判定桥头引道陆侧端是否直接接入高架/跨溪桥
  const elevatedEndPts = [];
  for (const item of viaductCandidates || []) {
    const p = item.road && item.road.path;
    if (p && p.length >= 2) {
      elevatedEndPts.push(p[0], p[p.length - 1]);
    }
  }
  for (const item of creekBridges || []) {
    const p = item.road && item.road.path;
    if (p && p.length >= 2) {
      elevatedEndPts.push(p[0], p[p.length - 1]);
    }
  }
  const elevatedEndGrid = buildRawEndGrid(elevatedEndPts, 14);
  const sampleH = terrainSampler ? terrainSampler.sampleMax : mapCtx.sampleHeight;
  const builtRuns = [];

  // 辅助：当跨江桥头引道越过沿江路后剩余落坡长度不足 MIN_RAMP_RUN（如文惠桥南/北、壶西东 #28）时，
  // 自动沿陆侧顺向衔接地面路（dot > 0.78）平滑延展落坡，彻底杜绝 40° 跳台式急降，且提前 6m 止于下游路口前！
  function extendAlongContinuationRoad(landPt, dirX, dirZ, neededExtra) {
    if (neededExtra <= 2) return [];
    let bestRoad = null;
    let bestPts = null;
    let bestScore = -1;

    for (const gr of groundRoads || []) {
      if (gr.spec.rank < 2 || !gr.pts || gr.pts.length < 2) continue;
      const p0 = gr.pts[0];
      const p1 = gr.pts[gr.pts.length - 1];
      const d0 = Math.hypot(p0[0] - landPt[0], p0[1] - landPt[1]);
      const d1 = Math.hypot(p1[0] - landPt[0], p1[1] - landPt[1]);
      if (d0 >= 4.0 && d1 >= 4.0) continue;
      const ordered = d0 <= d1 ? gr.pts : [...gr.pts].reverse();
      const sdx = ordered[1][0] - ordered[0][0];
      const sdz = ordered[1][1] - ordered[0][1];
      const sl = Math.hypot(sdx, sdz) || 1;
      const dot = (sdx / sl) * dirX + (sdz / sl) * dirZ;
      if (dot < 0.78) continue;
      const score = dot * 10 + gr.spec.rank;
      if (score > bestScore) {
        bestScore = score;
        bestRoad = gr;
        bestPts = ordered;
      }
    }
    if (!bestRoad || !bestPts) return [];

    // 沿顺向延伸路采样，遇到下游非顺向横向交叉路口前 6m 或道路末端前 5m 即止
    const totalContLen = polylineLength(bestPts);
    const maxSafeDist = Math.min(neededExtra, Math.max(0, totalContLen - 5.5));
    if (maxSafeDist < 4.0) return [];

    const extra = [];
    let walked = 0;
    for (let i = 1; i < bestPts.length && walked < maxSafeDist; i++) {
      const a = bestPts[i - 1];
      const b = bestPts[i];
      const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segL < 0.1) continue;
      const steps = Math.max(1, Math.ceil(segL / 3.0));
      let hitJunction = false;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const px = a[0] + (b[0] - a[0]) * t;
        const pz = a[1] + (b[1] - a[1]) * t;
        const stepD = segL / steps;
        if (walked + stepD > maxSafeDist) {
          const rem = maxSafeDist - walked;
          const frac = rem / segL;
          const tPrev = (s - 1) / steps;
          extra.push([a[0] + (b[0] - a[0]) * (tPrev + frac), a[1] + (b[1] - a[1]) * (tPrev + frac)]);
          walked = maxSafeDist;
          break;
        }
        walked += stepD;
        // 离开起点 10m 后检测是否遇到下游横向交叉路（预留 6m 止步）
        if (walked > 10 && footprint && footprint.clearanceToOther(px, pz, bestRoad.id, -999, 2, 10, 6) < 2.2) {
          // 回退约 2 个点（6m）停在路口前
          if (extra.length > 2) extra.splice(extra.length - 2);
          hitJunction = true;
          break;
        }
        extra.push([px, pz]);
      }
      if (hitJunction) break;
    }
    return extra;
  }

  // 辅助：将陆地引道折线沿垂直切面 dot(p - origin, axis) >= 0 齐平裁切，使双幅引道严丝合缝止于同一垂直桥台线！
  function clipRunToPerpPlane(pts, originX, originZ, axisX, axisZ) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const f = (p[0] - originX) * axisX + (p[1] - originZ) * axisZ;
      if (f >= 0) {
        if (out.length === 0 && i > 0) {
          const prev = pts[i - 1];
          const fPrev = (prev[0] - originX) * axisX + (prev[1] - originZ) * axisZ;
          const denom = f - fPrev;
          if (Math.abs(denom) > 1e-6) {
            const t = Math.max(0, Math.min(1, -fPrev / denom));
            const cx = prev[0] + (p[0] - prev[0]) * t;
            const cz = prev[1] + (p[1] - prev[1]) * t;
            if (Math.hypot(cx - p[0], cz - p[1]) > 0.08) {
              out.push([cx, cz]);
            }
          }
        }
        out.push(p);
      }
    }
    return out.length >= 2 ? out : pts;
  }

  // 辅助：查询点 (x, z) 在伙伴引道折线上的最近投影（用于消除内侧护栏、防双幅重叠闪面、封闭中间空洞）
  function projectOntoRun(x, z, partnerItem) {
    const pts = partnerItem.run;
    const yArr = partnerItem.yArr;
    const cArr = partnerItem.clearArr;
    const nxArr = partnerItem.nxArr;
    const nzArr = partnerItem.nzArr;
    let bestD = Infinity;
    let bestRes = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 1e-8 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = ax + t * dx;
      const pz = az + t * dz;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) {
        bestD = d;
        const nX = nxArr[i] + (nxArr[i + 1] - nxArr[i]) * t;
        const nZ = nzArr[i] + (nzArr[i + 1] - nzArr[i]) * t;
        const nL = Math.hypot(nX, nZ) || 1;
        let pastEnd = false;
        if (i === pts.length - 2 && t >= 0.999) {
          const segLen = Math.sqrt(l2) || 1;
          const alongPast = ((x - bx) * dx + (z - bz) * dz) / segLen;
          if (alongPast > 2.0) pastEnd = true;
        }
        bestRes = {
          dist: d,
          x: px,
          z: pz,
          y: yArr[i] + (yArr[i + 1] - yArr[i]) * t,
          clear: cArr[i] + (cArr[i + 1] - cArr[i]) * t,
          nx: nX / nL,
          nz: nZ / nL,
          segIdx: i,
          segT: t,
          pastEnd,
        };
      }
    }
    return bestRes;
  }

  // Pass 1: 收集全部跨江桥头陆地引道段（统一标准化方向：run[0]=江岸端 -> run[last]=陆侧端）
  const rawRunItems = [];
  for (let aIdx = 0; aIdx < approaches.length; aIdx++) {
    const { road, spec } = approaches[aIdx];
    const pts = simpleResample(road.path, 3.0);
    const width = clampRoadWidth(road.width, road.kind);
    const halfW = width * 0.5;

    const landRuns = [];
    let current = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const inRiv = mapCtx.isInRiver(p[0], p[1]);
      if (!inRiv) {
        if (current.length === 0 && i > 0 && mapCtx.isInRiver(pts[i - 1][0], pts[i - 1][1])) {
          current.push(findShoreCrossing(p, pts[i - 1]));
        }
        current.push(p);
      } else {
        if (current.length > 0) {
          current.push(findShoreCrossing(pts[i - 1], p));
          if (current.length >= 2) landRuns.push(current);
          current = [];
        }
      }
    }
    if (current.length >= 2) landRuns.push(current);

    for (let run of landRuns) {
      if (run.length < 2) continue;
      const dShoreStart = mapCtx.distanceToRiverShore(run[0][0], run[0][1], 80);
      const dShoreEnd = mapCtx.distanceToRiverShore(run[run.length - 1][0], run[run.length - 1][1], 80);
      if (dShoreStart > dShoreEnd) run = [...run].reverse();
      if (polylineLength(run) < 0.25) continue;

      const sampleIdx = Math.min(5, run.length - 1);
      const ldx = run[sampleIdx][0] - run[0][0];
      const ldz = run[sampleIdx][1] - run[0][1];
      const ll = Math.hypot(ldx, ldz) || 1;
      rawRunItems.push({
        aIdx,
        road,
        spec,
        width,
        halfW,
        run,
        shorePt: run[0],
        landDirX: ldx / ll,
        landDirZ: ldz / ll,
        partner: null,
        isPrimaryInPair: false,
        innerSide: 0,
        cutAxisX: null,
        cutAxisZ: null,
      });
    }
  }

  // Pass 1.5: 自动配对同岸双幅跨江引道，沿严格垂直于桥轴的统一桥台切面齐平裁切，彻底消除斜交错位与 4 道伸出护栏针刺！
  const shorePairs = [];
  const usedItems = new Set();
  for (let i = 0; i < rawRunItems.length; i++) {
    if (usedItems.has(i)) continue;
    const itemA = rawRunItems[i];
    let bestJ = -1;
    let bestD = 28.0;
    for (let j = i + 1; j < rawRunItems.length; j++) {
      if (usedItems.has(j)) continue;
      const itemB = rawRunItems[j];
      if (itemA.aIdx === itemB.aIdx) continue;
      const dot = itemA.landDirX * itemB.landDirX + itemA.landDirZ * itemB.landDirZ;
      if (dot < 0.85) continue;
      const d = Math.hypot(itemA.shorePt[0] - itemB.shorePt[0], itemA.shorePt[1] - itemB.shorePt[1]);
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestJ >= 0) {
      usedItems.add(i);
      usedItems.add(bestJ);
      const itemB = rawRunItems[bestJ];
      let ax = itemA.landDirX + itemB.landDirX;
      let az = itemA.landDirZ + itemB.landDirZ;
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;

      const midX = (itemA.shorePt[0] + itemB.shorePt[0]) * 0.5;
      const midZ = (itemA.shorePt[1] + itemB.shorePt[1]) * 0.5;
      const dA = (itemA.shorePt[0] - midX) * ax + (itemA.shorePt[1] - midZ) * az;
      const dB = (itemB.shorePt[0] - midX) * ax + (itemB.shorePt[1] - midZ) * az;

      const lenA = polylineLength(itemA.run);
      const lenB = polylineLength(itemB.run);
      // 切面向陆侧微推 1.5m（保证双幅都已稳落干地），同时保留 >= 8m 陆侧引道避免截断短引道
      const maxTrimA = Math.max(0, lenA - 8.0);
      const maxTrimB = Math.max(0, lenB - 8.0);
      const desiredCut = Math.max(dA, dB) + 1.5;
      const sCut = Math.min(desiredCut, dA + maxTrimA, dB + maxTrimB);
      const cutOriginX = midX + ax * sCut;
      const cutOriginZ = midZ + az * sCut;

      itemA.run = clipRunToPerpPlane(itemA.run, cutOriginX, cutOriginZ, ax, az);
      itemB.run = clipRunToPerpPlane(itemB.run, cutOriginX, cutOriginZ, ax, az);
      itemA.shorePt = itemA.run[0];
      itemB.shorePt = itemB.run[0];
      itemA.cutAxisX = ax;
      itemA.cutAxisZ = az;
      itemB.cutAxisX = ax;
      itemB.cutAxisZ = az;
      itemA.partner = itemB;
      itemB.partner = itemA;
      itemA.isPrimaryInPair = true;
      itemB.isPrimaryInPair = false;

      shorePairs.push({ itemA, itemB, cutOriginX, cutOriginZ, axisX: ax, axisZ: az });
    }
  }

  // Pass 2: 计算每条引道的延展坡道、法向与纵断面高程骨架
  function computeItemProfile(item, forcedPlateauY = null, forcedRampStart = null, forcedRampEnd = null) {
    let run = item.run;
    let nRun = run.length;
    const halfW = item.halfW;
    const spec = item.spec;

    if (!item._extended) {
      const origLandPt = run[nRun - 1];
      const origTotalLen = polylineLength(run);
      const dShoreLand = mapCtx.distanceToRiverShore(origLandPt[0], origLandPt[1], 80);
      const landTouchesElevated =
        elevatedEndGrid.hasNear(origLandPt[0], origLandPt[1], 4.5) || dShoreLand < 18;

      let maxCrossS = 0;
      let maxCrossReqY = -1e9;
      let sAcc = 0;
      for (let i = 0; i < nRun; i++) {
        if (i > 0) sAcc += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
        const prev = run[Math.max(0, i - 1)];
        const next = run[Math.min(nRun - 1, i + 1)];
        const tdx = next[0] - prev[0], tdz = next[1] - prev[1];
        const tl = Math.hypot(tdx, tdz) || 1;
        const sToLand = origTotalLen - sAcc;
        const crossedY = queryCrossedGround(
          run[i][0], run[i][1],
          halfW,
          tdx / tl, tdz / tl,
          origLandPt[0], origLandPt[1],
          sToLand
        );
        if (crossedY !== null) {
          if (sAcc > maxCrossS) maxCrossS = sAcc;
          const reqY = crossedY + BEAM_DEPTH + MIN_SOFFIT_HEADROOM;
          if (reqY > maxCrossReqY) maxCrossReqY = reqY;
        }
      }

      const rampStartS = !landTouchesElevated && maxCrossS > 0 ? maxCrossS + 1.5 : 0;
      if (!landTouchesElevated) {
        const remainLen = origTotalLen - rampStartS;
        if (remainLen < MIN_RAMP_RUN) {
          const prevP = run[nRun - 2];
          const ldx = origLandPt[0] - prevP[0];
          const ldz = origLandPt[1] - prevP[1];
          const ll = Math.hypot(ldx, ldz) || 1;
          const extraPts = extendAlongContinuationRoad(
            origLandPt,
            ldx / ll,
            ldz / ll,
            MIN_RAMP_RUN - remainLen
          );
          if (extraPts.length > 0) {
            run = [...run, ...extraPts];
            nRun = run.length;
          }
        }
      }

      const cumLen = new Float64Array(nRun);
      for (let i = 1; i < nRun; i++) {
        cumLen[i] = cumLen[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
      }

      const nxArr = new Float64Array(nRun);
      const nzArr = new Float64Array(nRun);
      const baseHArr = new Float64Array(nRun);

      for (let i = 0; i < nRun; i++) {
        let tx = 0, tz = 0;
        if (i === 0 && item.cutAxisX !== null) {
          // 切面端法向严格贴齐垂直桥台切面，确保路面端边与 Stage-3 伸缩缝 0mm 误差重合！
          tx = item.cutAxisX;
          tz = item.cutAxisZ;
        } else {
          if (i > 0) {
            const dx = run[i][0] - run[i - 1][0], dz = run[i][1] - run[i - 1][1];
            const l = Math.hypot(dx, dz) || 1;
            tx += dx / l; tz += dz / l;
          }
          if (i + 1 < nRun) {
            const dx = run[i + 1][0] - run[i][0], dz = run[i + 1][1] - run[i][1];
            const l = Math.hypot(dx, dz) || 1;
            tx += dx / l; tz += dz / l;
          }
        }
        const tl = Math.hypot(tx, tz) || 1;
        nxArr[i] = -tz / tl;
        nzArr[i] = tx / tl;
        baseHArr[i] = sampleH(run[i][0], run[i][1]);
      }

      const shoreWorldY = baseHArr[0] + spec.deckLift + STAGE3_CLEARANCE;
      item.run = run;
      item.nRun = nRun;
      item.cumLen = cumLen;
      item.totalRunLen = cumLen[nRun - 1];
      item.nxArr = nxArr;
      item.nzArr = nzArr;
      item.baseHArr = baseHArr;
      item.landTouchesElevated = landTouchesElevated;
      item.rawPlateauY = Math.max(shoreWorldY, maxCrossReqY);
      item.rawRampStartS = rampStartS;
      item._extended = true;
    }

    const plateauY = forcedPlateauY !== null ? forcedPlateauY : item.rawPlateauY;
    const rampStartS = forcedRampStart !== null ? forcedRampStart : item.rawRampStartS;
    const totalRunLen = item.totalRunLen;
    const cumLen = item.cumLen;
    const baseHArr = item.baseHArr;
    const nxArr = item.nxArr;
    const nzArr = item.nzArr;
    const yArr = new Float64Array(item.nRun);
    const clearArr = new Float64Array(item.nRun);

    const rampSpan = getCoreAxisBridgeRampSpan(item.shorePt);
    const rampEndS =
      forcedRampEnd !== null
        ? Math.min(totalRunLen, forcedRampEnd)
        : Math.min(totalRunLen, rampStartS + rampSpan);
    let rampEndIdx = item.nRun - 1;
    for (let i = 0; i < item.nRun; i++) {
      if (cumLen[i] >= rampEndS) {
        rampEndIdx = i;
        break;
      }
    }
    const endWorldY = baseHArr[rampEndIdx] + spec.deckLift;

    if (item.landTouchesElevated) {
      const landElevY = Math.max(plateauY, baseHArr[item.nRun - 1] + spec.deckLift + STAGE3_CLEARANCE);
      const flatY = Math.abs(plateauY - landElevY) < 1.8 ? Math.max(plateauY, landElevY) : null;
      for (let i = 0; i < item.nRun; i++) {
        const u = totalRunLen > 0.1 ? cumLen[i] / totalRunLen : 0;
        const targetY = flatY !== null ? flatY : plateauY + (landElevY - plateauY) * u;
        yArr[i] = Math.max(targetY, baseHArr[i] + spec.deckLift + 4.8);
        clearArr[i] = Math.max(0, yArr[i] - baseHArr[i] - spec.deckLift);
      }
    } else {
      const effRampStart = Math.min(rampStartS, Math.max(0, totalRunLen - 8));
      const effRampEnd =
        forcedRampEnd !== null
          ? Math.min(totalRunLen, Math.max(effRampStart + 8, forcedRampEnd))
          : Math.min(totalRunLen, effRampStart + rampSpan);
      for (let i = 0; i < item.nRun; i++) {
        const s = cumLen[i];
        let worldY;
        if (s <= effRampStart) {
          worldY = plateauY;
        } else if (s >= effRampEnd) {
          worldY = baseHArr[i] + spec.deckLift;
        } else {
          const u = (s - effRampStart) / Math.max(1, effRampEnd - effRampStart);
          const sm = u * u * (3 - 2 * u);
          worldY = plateauY * (1 - sm) + endWorldY * sm;
        }
        let minDeckY = baseHArr[i] + spec.deckLift;
        if (worldY - minDeckY < 1.2) {
          const [px, pz] = item.run[i];
          const hL = sampleH(px - nxArr[i] * halfW, pz - nzArr[i] * halfW);
          const hR = sampleH(px + nxArr[i] * halfW, pz + nzArr[i] * halfW);
          minDeckY = Math.max(baseHArr[i], hL, hR) + spec.deckLift;
        }
        yArr[i] = Math.max(worldY, minDeckY);
        clearArr[i] = Math.max(0, yArr[i] - baseHArr[i] - spec.deckLift);
      }
    }

    item.plateauY = plateauY;
    item.yArr = yArr;
    item.clearArr = clearArr;
  }

  for (const item of rawRunItems) {
    computeItemProfile(item);
  }

  // Pass 2.5: 同步双幅桥头标高与落坡纵断面并输出精确 `shoreCutPlanes`（让双幅在切面与整段降坡中 0.000m 完全齐平，彻底消除左右幅落差与三角缺口！）
  const shoreCutPlanes = [];
  for (const pair of shorePairs) {
    const { itemA, itemB, cutOriginX, cutOriginZ, axisX, axisZ } = pair;
    const sharedPlateauY = Math.max(itemA.rawPlateauY, itemB.rawPlateauY, itemA.yArr[0], itemB.yArr[0]);
    let sharedRampStart = Math.max(itemA.rawRampStartS, itemB.rawRampStartS);
    let sharedRampEnd = null;
    if (!itemA.landTouchesElevated && !itemB.landTouchesElevated) {
      const minPairLen = Math.min(itemA.totalRunLen, itemB.totalRunLen);
      const pairRampSpan = Math.max(
        getCoreAxisBridgeRampSpan(itemA.shorePt),
        getCoreAxisBridgeRampSpan(itemB.shorePt)
      );
      sharedRampStart = Math.min(sharedRampStart, Math.max(0, minPairLen - 20));
      sharedRampEnd = Math.min(minPairLen, sharedRampStart + pairRampSpan);
    }
    computeItemProfile(itemA, sharedPlateauY, sharedRampStart, sharedRampEnd);
    computeItemProfile(itemB, sharedPlateauY, sharedRampStart, sharedRampEnd);

    // 确定各自面向伙伴的内侧符号（-1 或 +1），后续彻底关闭内侧 0.68m 护栏墙！
    const vxAB = itemB.run[0][0] - itemA.run[0][0];
    const vzAB = itemB.run[0][1] - itemA.run[0][1];
    itemA.innerSide = vxAB * itemA.nxArr[0] + vzAB * itemA.nzArr[0] >= 0 ? 1 : -1;
    itemB.innerSide = (-vxAB) * itemB.nxArr[0] + (-vzAB) * itemB.nzArr[0] >= 0 ? 1 : -1;

    // 计算精确外缘到外缘的中心点与总沥青宽，供 Stage-3 index.js 直接对齐！
    const rightX = -axisZ;
    const rightZ = axisX;
    const tA = (itemA.run[0][0] - cutOriginX) * rightX + (itemA.run[0][1] - cutOriginZ) * rightZ;
    const tB = (itemB.run[0][0] - cutOriginX) * rightX + (itemB.run[0][1] - cutOriginZ) * rightZ;
    const tMin = Math.min(tA - itemA.halfW, tB - itemB.halfW);
    const tMax = Math.max(tA + itemA.halfW, tB + itemB.halfW);
    const tCenter = (tMin + tMax) * 0.5;
    const centerX = cutOriginX + rightX * tCenter;
    const centerZ = cutOriginZ + rightZ * tCenter;
    const abutmentY = (itemA.yArr[0] + itemB.yArr[0]) * 0.5;

    shoreCutPlanes.push({
      center: [Number(centerX.toFixed(3)), Number(centerZ.toFixed(3))],
      axisToRiver: [Number((-axisX).toFixed(5)), Number((-axisZ).toFixed(5))],
      asphaltW: Number((tMax - tMin).toFixed(3)),
      outerW: Number((tMax - tMin + 0.90).toFixed(3)),
      y: Number(abutmentY.toFixed(4)),
    });
  }

  // 辅助：按引桥离地净高平滑收口护栏高度（高架段保持 0.68m 全高防撞，落坡接近地面路网时平滑收至路缘高度并贴地消隐，彻底消除半空断头护栏）
  function computeParapetHeight(clear) {
    if (clear >= 0.95) return 0.68;
    if (clear <= 0.08) return 0.0;
    const t = (clear - 0.08) / (0.95 - 0.08);
    const sm = t * t * (3 - 2 * t);
    return 0.14 + 0.54 * sm;
  }

  // Pass 3: 逐条挤出引道网格（关闭双幅内侧护栏针刺、裁去重叠加宽内缘、并用等高沥青+实心底板严密封闭双幅中间空洞！）
  for (const item of rawRunItems) {
    const { run, nRun, yArr, clearArr, baseHArr, nxArr, nzArr, halfW, partner, innerSide } = item;
    const runEntry = { pts: run, yArr, clearArr, halfW, leftEdgeW: null, rightEdgeW: null };
    builtRuns.push(runEntry);

    // 预计算每个站点的伙伴投影与内侧有效半宽（当双幅重叠时自动收至精确中线，杜绝左/右幅沥青闪面！）
    const partnerProjs = new Array(nRun);
    const leftEdgeW = new Float64Array(nRun);
    const rightEdgeW = new Float64Array(nRun);
    runEntry.leftEdgeW = leftEdgeW;
    runEntry.rightEdgeW = rightEdgeW;
    for (let i = 0; i < nRun; i++) {
      leftEdgeW[i] = halfW;
      rightEdgeW[i] = halfW;
      if (partner) {
        const proj = i === 0
          ? {
              dist: Math.hypot(partner.run[0][0] - run[0][0], partner.run[0][1] - run[0][1]),
              x: partner.run[0][0],
              z: partner.run[0][1],
              y: partner.yArr[0],
              clear: partner.clearArr[0],
              nx: partner.nxArr[0],
              nz: partner.nzArr[0],
              pastEnd: false,
            }
          : projectOntoRun(run[i][0], run[i][1], partner);
        partnerProjs[i] = proj;
        if (proj && !proj.pastEnd && proj.dist < 22.0 && Math.abs(yArr[i] - proj.y) < 0.65) {
          const sumHalf = halfW + partner.halfW;
          if (proj.dist < sumHalf) {
            const effInner = Math.max(0.5, proj.dist * (halfW / sumHalf));
            if (innerSide < 0) leftEdgeW[i] = effInner;
            else rightEdgeW[i] = effInner;
          }
        }
      }
    }

    let pierAccum = 14;
    let markDistAccum = 0;
    let prevFilledCenter = false;
    let lastFillData = null;
    const prevWallState = { '-1': null, '1': null };

    for (let i = 0; i + 1 < nRun; i++) {
      const a = run[i];
      const b = run[i + 1];
      if (!isInsidePlinth(a[0], a[1], -2) && !isInsidePlinth(b[0], b[1], -2)) continue;

      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const segStartMarkDist = markDistAccum;
      markDistAccum += len;

      const rx0 = nxArr[i], rz0 = nzArr[i];
      const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
      const ya = yArr[i], yb = yArr[i + 1];
      const deckBottomA = ya - BEAM_DEPTH;
      const deckBottomB = yb - BEAM_DEPTH;
      const clearA = clearArr[i];
      const clearB = clearArr[i + 1];
      const clearMid = (clearA + clearB) * 0.5;

      const distA = mapCtx.distanceToRiverShore(a[0], a[1], 80);
      const distB = mapCtx.distanceToRiverShore(b[0], b[1], 80);
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;

      const lw0 = leftEdgeW[i], rw0 = rightEdgeW[i];
      const lw1 = leftEdgeW[i + 1], rw1 = rightEdgeW[i + 1];
      const p0 = partnerProjs[i];
      const p1 = partnerProjs[i + 1];
      const heightMatched =
        Boolean(p0 && p1) &&
        Math.abs(ya - p0.y) < 0.65 &&
        Math.abs(yb - p1.y) < 0.65;
      const pairedSeg = Boolean(
        partner &&
        p0 && p1 &&
        !p0.pastEnd && !p1.pastEnd &&
        p0.dist < 22.0 && p1.dist < 22.0 &&
        heightMatched
      );
      const suppressLeftWall = pairedSeg && innerSide < 0;
      const suppressRightWall = pairedSeg && innerSide > 0;
      const hWallA = computeParapetHeight(clearA);
      const hWallB = computeParapetHeight(clearB);
      const hasWallSeg = hWallA > 0.02 || hWallB > 0.02 || clearMid > 0.08;
      const soffitL0 = suppressLeftWall || !hasWallSeg ? lw0 : lw0 + 0.45;
      const soffitR0 = suppressRightWall || !hasWallSeg ? rw0 : rw0 + 0.45;
      const soffitL1 = suppressLeftWall || !hasWallSeg ? lw1 : lw1 + 0.45;
      const soffitR1 = suppressRightWall || !hasWallSeg ? rw1 : rw1 + 0.45;

      // 桥面沥青顶面（独立写入 bridgeApproachDeck 供 WorldCollision 直接注册为 'bridge' 可行走面，不与 majorAsphalt 重复渲染）
      pushUpQuad(
        buckets.bridgeApproachDeck,
        a[0] - rx0 * lw0, ya, a[1] - rz0 * lw0,
        a[0] + rx0 * rw0, ya, a[1] + rz0 * rw0,
        b[0] + rx1 * rw1, yb, b[1] + rz1 * rw1,
        b[0] - rx1 * lw1, yb, b[1] - rz1 * lw1
      );
      // 桥底面（严格朝下 -Y，确保街景仰视穿行桥下时梁底实体不透空；完全贴地段无需地下底板）
      if (clearMid > 0.08) {
        pushDownQuad(
          buckets.curb,
          a[0] - rx0 * soffitL0, deckBottomA, a[1] - rz0 * soffitL0,
          a[0] + rx0 * soffitR0, deckBottomA, a[1] + rz0 * soffitR0,
          b[0] + rx1 * soffitR1, deckBottomB, b[1] + rz1 * soffitR1,
          b[0] - rx1 * soffitL1, deckBottomB, b[1] - rz1 * soffitL1
        );
      }

      // 仅在配对主幅（isPrimaryInPair）上铺设等高一体式中央连接桥面 + 实心底板，延续至落坡贴地（clearMid > 0.03），彻底消灭桥头与落坡三角缺口！
      let filledThisSeg = false;
      if (item.isPrimaryInPair && pairedSeg && clearMid > 0.03) {
        const gap0 = p0.dist - (halfW + partner.halfW);
        const gap1 = p1.dist - (halfW + partner.halfW);
        if (gap0 > 0.02 || gap1 > 0.02) {
          const aInX0 = a[0] + rx0 * innerSide * (innerSide < 0 ? lw0 : rw0);
          const aInZ0 = a[1] + rz0 * innerSide * (innerSide < 0 ? lw0 : rw0);
          const aInX1 = b[0] + rx1 * innerSide * (innerSide < 0 ? lw1 : rw1);
          const aInZ1 = b[1] + rz1 * innerSide * (innerSide < 0 ? lw1 : rw1);

          const pInSide = partner.innerSide;
          const pEffW0 = p0.dist < halfW + partner.halfW
            ? Math.max(0.5, p0.dist * (partner.halfW / (halfW + partner.halfW)))
            : partner.halfW;
          const pEffW1 = p1.dist < halfW + partner.halfW
            ? Math.max(0.5, p1.dist * (partner.halfW / (halfW + partner.halfW)))
            : partner.halfW;

          const bInX0 = p0.x + p0.nx * pInSide * pEffW0;
          const bInZ0 = p0.z + p0.nz * pInSide * pEffW0;
          const bInX1 = p1.x + p1.nx * pInSide * pEffW1;
          const bInZ1 = p1.z + p1.nz * pInSide * pEffW1;

          const pBot0 = p0.y - BEAM_DEPTH;
          const pBot1 = p1.y - BEAM_DEPTH;

          pushUpQuad(
            buckets.bridgeApproachDeck,
            aInX0, ya, aInZ0,
            bInX0, p0.y, bInZ0,
            bInX1, p1.y, bInZ1,
            aInX1, yb, aInZ1
          );
          if (clearMid > 0.08) {
            pushDownQuad(
              buckets.curb,
              aInX0, deckBottomA, aInZ0,
              bInX0, pBot0, bInZ0,
              bInX1, pBot1, bInZ1,
              aInX1, deckBottomB, aInZ1
            );
          }
          // 江岸垂直桥台切面处封闭中央梁底端面（ strictly <= y - 0.02 ）
          if (i === 0) {
            pushSideQuad(
              buckets.curb,
              aInX0, ya - 0.02, aInZ0,
              bInX0, p0.y - 0.02, bInZ0,
              bInX0, pBot0, bInZ0,
              aInX0, deckBottomA, aInZ0,
              -dx / len, -dz / len
            );
          }
          filledThisSeg = true;
          lastFillData = { aInX1, aInZ1, yb, deckBottomB, bInX1, bInZ1, py1: p1.y, pBot1, clearB, dX: dx / len, dZ: dz / len };
        }
      }
      if (prevFilledCenter && !filledThisSeg && lastFillData) {
        // 中央桥面结束处封口（落坡至地面或双幅分离处，贴地段直接接地封实）
        const f = lastFillData;
        const botEndA = f.clearB < 1.85 ? Math.min(f.deckBottomB, sampleH(f.aInX1, f.aInZ1) - 0.6) : f.deckBottomB;
        const botEndB = f.clearB < 1.85 ? Math.min(f.pBot1, sampleH(f.bInX1, f.bInZ1) - 0.6) : f.pBot1;
        pushSideQuad(
          buckets.curb,
          f.aInX1, f.yb - 0.02, f.aInZ1,
          f.bInX1, f.py1 - 0.02, f.bInZ1,
          f.bInX1, botEndB, f.bInZ1,
          f.aInX1, botEndA, f.aInZ1,
          f.dX, f.dZ
        );
        lastFillData = null;
      }
      prevFilledCenter = filledThisSeg;

      // 补全跨江引道车道标线（双黄中线 + 两侧白实边线 + 白色虚线分道线，严格延展至 s=0 切面与主桥无缝连贯！）
      const APPROACH_MARK_LIFT = 0.032;
      if (pairedSeg && item.isPrimaryInPair) {
        const outSideA = -innerSide;
        const outSideB = -partner.innerSide;
        const wOutA0 = outSideA < 0 ? lw0 : rw0;
        const wOutA1 = outSideA < 0 ? lw1 : rw1;
        const eA0x = a[0] + rx0 * outSideA * wOutA0;
        const eA0z = a[1] + rz0 * outSideA * wOutA0;
        const eA1x = b[0] + rx1 * outSideA * wOutA1;
        const eA1z = b[1] + rz1 * outSideA * wOutA1;

        const eB0x = p0.x + p0.nx * outSideB * partner.halfW;
        const eB0z = p0.z + p0.nz * outSideB * partner.halfW;
        const eB1x = p1.x + p1.nx * outSideB * partner.halfW;
        const eB1z = p1.z + p1.nz * outSideB * partner.halfW;

        const c0 = [(eA0x + eB0x) * 0.5, (eA0z + eB0z) * 0.5];
        const c1 = [(eA1x + eB1x) * 0.5, (eA1z + eB1z) * 0.5];
        const spanW0 = Math.hypot(eB0x - eA0x, eB0z - eA0z);
        const spanW1 = Math.hypot(eB1x - eA1x, eB1z - eA1z);
        if (spanW0 > 4.0 && spanW1 > 4.0) {
          const ux0 = (eB0x - eA0x) / spanW0, uz0 = (eB0z - eA0z) / spanW0;
          const ux1 = (eB1x - eA1x) / spanW1, uz1 = (eB1z - eA1z) / spanW1;
          const my0 = (ya + p0.y) * 0.5 + APPROACH_MARK_LIFT;
          const my1 = (yb + p1.y) * 0.5 + APPROACH_MARK_LIFT;
          const halfU0 = spanW0 * 0.5;
          const halfU1 = spanW1 * 0.5;

          // 中央双黄实线
          for (const off of [-0.14, 0.14]) {
            pushStrip(buckets.markingYellow, c0, c1, ux0, uz0, ux1, uz1, my0, my1, off, 0.11);
          }
          // 两侧白实边线（距外缘 0.30m）
          for (const side of [-1, 1]) {
            const o0 = side * (halfU0 - 0.30);
            const o1 = side * (halfU1 - 0.30);
            const pEdge0 = [c0[0] + ux0 * o0, c0[1] + uz0 * o0];
            const pEdge1 = [c1[0] + ux1 * o1, c1[1] + uz1 * o1];
            pushStrip(buckets.markingWhite, pEdge0, pEdge1, ux0, uz0, ux1, uz1, my0, my1, 0, 0.11);
          }
          // 白色虚线分道线（4.0m 实 / 5.5m 空，与主桥对齐）
          if (segStartMarkDist % 9.5 < 4.0) {
            const avgHalfU = (halfU0 + halfU1) * 0.5;
            const lanesPerDir = Math.max(2, Math.min(3, Math.round((avgHalfU - 0.4) / 3.5)));
            for (const side of [-1, 1]) {
              for (let lIdx = 1; lIdx < lanesPerDir; lIdx++) {
                const frac = lIdx / lanesPerDir;
                const d0 = side * (0.28 + (halfU0 - 0.62) * frac);
                const d1 = side * (0.28 + (halfU1 - 0.62) * frac);
                const pL0 = [c0[0] + ux0 * d0, c0[1] + uz0 * d0];
                const pL1 = [c1[0] + ux1 * d1, c1[1] + uz1 * d1];
                pushStrip(buckets.markingWhite, pL0, pL1, ux0, uz0, ux1, uz1, my0, my1, 0, 0.11);
              }
            }
          }
        }
      } else if (!pairedSeg) {
        const my0 = ya + APPROACH_MARK_LIFT;
        const my1 = yb + APPROACH_MARK_LIFT;
        for (const side of [-1, 1]) {
          const w0 = side < 0 ? lw0 : rw0;
          const w1 = side < 0 ? lw1 : rw1;
          const pE0 = [a[0] + rx0 * side * (w0 - 0.28), a[1] + rz0 * side * (w0 - 0.28)];
          const pE1 = [b[0] + rx1 * side * (w1 - 0.28), b[1] + rz1 * side * (w1 - 0.28)];
          pushStrip(buckets.markingWhite, pE0, pE1, rx0, rz0, rx1, rz1, my0, my1, 0, 0.10);
        }
        if (segStartMarkDist % 9.5 < 4.0 && halfW >= 3.4) {
          pushStrip(buckets.markingWhite, a, b, rx0, rz0, rx1, rz1, my0, my1, 0, 0.11);
        }
      }

      // 引桥两侧混凝土防撞护栏墙与低落坡挡土侧壁独立写入 buckets.bridgeApproachParapet（接入 obstacleGrid 实体防穿墙！）
      // 低落坡段（clear < 1.85m）侧壁直接接地封实，杜绝悬空薄片边；贴地收口段护栏高度平滑渐消并自动封闭所有起止端面
      for (const side of [-1, 1]) {
        const suppressWall = (side < 0 && suppressLeftWall) || (side > 0 && suppressRightWall);
        const drawWall = !suppressWall && hasWallSeg;
        if (!drawWall) {
          const prev = prevWallState[side];
          if (prev) {
            pushSideQuad(
              buckets.bridgeApproachParapet,
              prev.ix, prev.topY, prev.iz,
              prev.ox, prev.topY, prev.oz,
              prev.ox, prev.botY, prev.oz,
              prev.ix, prev.botY, prev.iz,
              prev.dX, prev.dZ
            );
            prevWallState[side] = null;
          }
          continue;
        }

        const w0 = side < 0 ? lw0 : rw0;
        const w1 = side < 0 ? lw1 : rw1;
        const inner0 = side * w0;
        const outer0 = side * (w0 + 0.45);
        const inner1 = side * w1;
        const outer1 = side * (w1 + 0.45);
        const botA = clearA < 4.45 ? Math.min(deckBottomA, baseHArr[i] - 1.0) : deckBottomA;
        const botB = clearB < 4.45 ? Math.min(deckBottomB, baseHArr[i + 1] - 1.0) : deckBottomB;

        const ix0 = a[0] + rx0 * inner0, iz0 = a[1] + rz0 * inner0;
        const ox0 = a[0] + rx0 * outer0, oz0 = a[1] + rz0 * outer0;
        const ix1 = b[0] + rx1 * inner1, iz1 = b[1] + rz1 * inner1;
        const ox1 = b[0] + rx1 * outer1, oz1 = b[1] + rz1 * outer1;

        pushUpQuad(
          buckets.bridgeApproachParapet,
          ix0, ya + hWallA, iz0,
          ox0, ya + hWallA, oz0,
          ox1, yb + hWallB, oz1,
          ix1, yb + hWallB, iz1
        );
        pushSideQuad(
          buckets.bridgeApproachParapet,
          ox0, ya + hWallA, oz0,
          ox1, yb + hWallB, oz1,
          ox1, botB, oz1,
          ox0, botA, oz0,
          side * rx0, side * rz0
        );
        if (hWallA > 0.01 || hWallB > 0.01) {
          pushSideQuad(
            buckets.bridgeApproachParapet,
            ix0, ya, iz0,
            ix1, yb, iz1,
            ix1, yb + hWallB, iz1,
            ix0, ya + hWallA, iz0,
            -side * rx0, -side * rz0
          );
        }
        // 在护栏起点（含江岸桥台切面 i === 0 与双幅分离起点）封闭 0.45m 宽起始端面
        if (!prevWallState[side]) {
          pushSideQuad(
            buckets.bridgeApproachParapet,
            ix0, ya + hWallA, iz0,
            ox0, ya + hWallA, oz0,
            ox0, botA, oz0,
            ix0, botA, iz0,
            -dx / len, -dz / len
          );
        }
        prevWallState[side] = {
          ix: ix1,
          iz: iz1,
          ox: ox1,
          oz: oz1,
          topY: yb + hWallB,
          botY: botB,
          dX: dx / len,
          dZ: dz / len,
        };
      }

      // 在 clear < 4.45m 与 >= 4.45m 过渡断面处补封横跨桥宽的实心混凝土端墙（deckBottom -> baseH - 1.0m），彻底封闭引桥斜坡底部黑洞！
      if ((clearA < 4.45) !== (clearB < 4.45)) {
        const useB = clearB < 4.45;
        const px = useB ? b[0] : a[0];
        const pz = useB ? b[1] : a[1];
        const prx = useB ? rx1 : rx0;
        const prz = useB ? rz1 : rz0;
        const sL = useB ? soffitL1 : soffitL0;
        const sR = useB ? soffitR1 : soffitR0;
        const topW = useB ? deckBottomB + 0.05 : deckBottomA + 0.05;
        const botW = (useB ? baseHArr[i + 1] : baseHArr[i]) - 1.0;
        if (topW > botW + 0.1) {
          const nSign = useB ? -1 : 1;
          pushSideQuad(
            buckets.bridgeApproachParapet,
            px - prx * sL, topW, pz - prz * sL,
            px + prx * sR, topW, pz + prz * sR,
            px + prx * sR, botW, pz + prz * sR,
            px - prx * sL, botW, pz - prz * sL,
            (nSign * dx) / len, (nSign * dz) / len
          );
        }
      }

      // 高架引道段每 28m 在完全避开地面车行道与亲水步道的净空处补齐规整桥墩柱，杜绝百米悬臂感（同步写入 bridgeApproachParapet 参与实体碰撞）
      pierAccum += len;
      if (pierAccum >= 28 && clearMid > 2.4 && !hasAnyGroundNear(midX, midZ, 2.8)) {
        pierAccum %= 28;
        const pierTopY = (deckBottomA + deckBottomB) * 0.5 + 0.05;
        const pierBotY = sampleH(midX, midZ) - 1.0;
        if (pierTopY > pierBotY + 1.0) {
          const mrX = (rx0 + rx1) * 0.5;
          const mrZ = (rz0 + rz1) * 0.5;
          const dX = dx / len;
          const dZ = dz / len;
          const pHalfW = Math.min(2.2, halfW * 0.42);
          const pHalfL = 0.65;
          const c0x = midX - mrX * pHalfW - dX * pHalfL, c0z = midZ - mrZ * pHalfW - dZ * pHalfL;
          const c1x = midX + mrX * pHalfW - dX * pHalfL, c1z = midZ + mrZ * pHalfW - dZ * pHalfL;
          const c2x = midX + mrX * pHalfW + dX * pHalfL, c2z = midZ + mrZ * pHalfW + dZ * pHalfL;
          const c3x = midX - mrX * pHalfW + dX * pHalfL, c3z = midZ - mrZ * pHalfW + dZ * pHalfL;
          pushSideQuad(buckets.bridgeApproachParapet, c0x, pierTopY, c0z, c1x, pierTopY, c1z, c1x, pierBotY, c1z, c0x, pierBotY, c0z, -dX, -dZ);
          pushSideQuad(buckets.bridgeApproachParapet, c1x, pierTopY, c1z, c2x, pierTopY, c2z, c2x, pierBotY, c2z, c1x, pierBotY, c1z, mrX, mrZ);
          pushSideQuad(buckets.bridgeApproachParapet, c2x, pierTopY, c2z, c3x, pierTopY, c3z, c3x, pierBotY, c3z, c2x, pierBotY, c2z, dX, dZ);
          pushSideQuad(buckets.bridgeApproachParapet, c3x, pierTopY, c3z, c0x, pierTopY, c0z, c0x, pierBotY, c0z, c3x, pierBotY, c3z, -mrX, -mrZ);
        }
      }

      // 江岸桥头与高架落坡末端封闭梁底以下截面（yb - 0.02 / ya - 0.02），不跨车道凸出挡墙，确保路面零阻挡对接且无悬空开口断面！
      if (i === nRun - 2 && (distB < 3.0 || clearB > 0.15)) {
        const shoreBlocked = hasAnyGroundNear(b[0], b[1], halfW + 6.5);
        const botEnd = clearB < 4.45 ? Math.min(deckBottomB, baseHArr[i + 1] - 1.0) : (shoreBlocked ? deckBottomB : sampleH(b[0], b[1]) - 1.5);
        pushSideQuad(
          buckets.curb,
          b[0] - rx1 * soffitL1, yb - 0.02, b[1] - rz1 * soffitL1,
          b[0] + rx1 * soffitR1, yb - 0.02, b[1] + rz1 * soffitR1,
          b[0] + rx1 * soffitR1, botEnd, b[1] + rz1 * soffitR1,
          b[0] - rx1 * soffitL1, botEnd, b[1] - rz1 * soffitL1,
          dx / len, dz / len
        );
      }
      if (i === 0 && (distA < 12.0 || item.cutAxisX !== null)) {
        const shoreBlocked = hasAnyGroundNear(a[0], a[1], halfW + 6.5);
        const botEnd = shoreBlocked ? deckBottomA : sampleH(a[0], a[1]) - 1.5;
        pushSideQuad(
          buckets.curb,
          a[0] - rx0 * soffitL0, ya - 0.02, a[1] - rz0 * soffitL0,
          a[0] + rx0 * soffitR0, ya - 0.02, a[1] + rz0 * soffitR0,
          a[0] + rx0 * soffitR0, botEnd, a[1] + rz0 * soffitR0,
          a[0] - rx0 * soffitL0, botEnd, a[1] - rz0 * soffitL0,
          -dx / len, -dz / len
        );
      }
    }
    // 封闭引道末端尚未收口的左右护栏断面，杜绝悬空空壳断面
    for (const side of [-1, 1]) {
      const prev = prevWallState[side];
      if (prev) {
        pushSideQuad(
          buckets.bridgeApproachParapet,
          prev.ix, prev.topY, prev.iz,
          prev.ox, prev.topY, prev.oz,
          prev.ox, prev.botY, prev.oz,
          prev.ix, prev.botY, prev.iz,
          prev.dX, prev.dZ
        );
      }
    }
    if (prevFilledCenter && lastFillData) {
      const f = lastFillData;
      const botEndA = f.clearB < 4.45 ? Math.min(f.deckBottomB, sampleH(f.aInX1, f.aInZ1) - 1.0) : f.deckBottomB;
      const botEndB = f.clearB < 4.45 ? Math.min(f.pBot1, sampleH(f.bInX1, f.bInZ1) - 1.0) : f.pBot1;
      pushSideQuad(
        buckets.curb,
        f.aInX1, f.yb - 0.02, f.aInZ1,
        f.bInX1, f.py1 - 0.02, f.bInZ1,
        f.bInX1, botEndB, f.bInZ1,
        f.aInX1, botEndA, f.aInZ1,
        f.dX, f.dZ
      );
    }
  }

  // 同时记录所有跨江桥起止端（包括像广雅大桥这样端点紧贴江岸线无陆地引道段的桥梁）供 queryStage3Approach 精准返回 +6.2m
  const shoreFallbackEnds = [];
  for (const { road, spec } of approaches) {
    if (!road.path || road.path.length < 2) continue;
    for (const ep of [road.path[0], road.path[road.path.length - 1]]) {
      const h = Math.max(sampleH(ep[0], ep[1]), PLINTH_BOUNDS.waterY + 2.75);
      shoreFallbackEnds.push({
        x: ep[0],
        z: ep[1],
        y: h + spec.deckLift + STAGE3_CLEARANCE,
        clearance: STAGE3_CLEARANCE,
      });
    }
  }

  const queryStage3Approach = createStage3ApproachQuery(builtRuns, shoreFallbackEnds);
  return { queryStage3Approach, approachRuns: builtRuns, shoreCutPlanes, shoreFallbackEnds };
}

function createStage3ApproachQuery(builtRuns, shoreFallbackEnds) {
  // 空间栅格索引所有跨江桥引道段与桥端兜底点，避免全城路网生成时 O(N*M) 线性扫描（100% 等价几何结果）
  const S3_CELL = 32;
  const s3Segs = [];
  const s3Grid = new Map();
  for (let rIdx = 0; rIdx < (builtRuns || []).length; rIdx++) {
    const run = builtRuns[rIdx];
    const pts = run.pts;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const hw0 = run.leftEdgeW ? Math.max(run.leftEdgeW[i], run.rightEdgeW[i]) : (run.halfW || 7.2);
      const hw1 = run.leftEdgeW ? Math.max(run.leftEdgeW[i + 1], run.rightEdgeW[i + 1]) : (run.halfW || 7.2);
      const segIdx = s3Segs.length;
      const minX = ax < bx ? ax : bx;
      const maxX = ax > bx ? ax : bx;
      const minZ = az < bz ? az : bz;
      const maxZ = az > bz ? az : bz;
      s3Segs.push({
        ax, az, dx, dz, l2,
        minX, maxX, minZ, maxZ,
        y0: run.yArr[i],
        dy: run.yArr[i + 1] - run.yArr[i],
        c0: run.clearArr[i],
        dc: run.clearArr[i + 1] - run.clearArr[i],
        hw0,
        dhw: hw1 - hw0,
      });
      const gx0 = Math.floor(minX / S3_CELL);
      const gx1 = Math.floor(maxX / S3_CELL);
      const gz0 = Math.floor(minZ / S3_CELL);
      const gz1 = Math.floor(maxZ / S3_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const ikey = rowBase + (gz + 32768);
          let list = s3Grid.get(ikey);
          if (!list) {
            list = [];
            s3Grid.set(ikey, list);
          }
          list.push(segIdx);
        }
      }
    }
  }
  const s3Visited = new Uint32Array(s3Segs.length);
  let s3Stamp = 1;

  const fbGrid = new Map();
  let s3MinGx = Infinity, s3MaxGx = -Infinity;
  let s3MinGz = Infinity, s3MaxGz = -Infinity;
  for (let i = 0; i < s3Segs.length; i++) {
    const seg = s3Segs[i];
    const gx0 = Math.floor(seg.minX / S3_CELL);
    const gx1 = Math.floor(seg.maxX / S3_CELL);
    const gz0 = Math.floor(seg.minZ / S3_CELL);
    const gz1 = Math.floor(seg.maxZ / S3_CELL);
    if (gx0 < s3MinGx) s3MinGx = gx0;
    if (gx1 > s3MaxGx) s3MaxGx = gx1;
    if (gz0 < s3MinGz) s3MinGz = gz0;
    if (gz1 > s3MaxGz) s3MaxGz = gz1;
  }
  for (let k = 0; k < (shoreFallbackEnds || []).length; k++) {
    const ep = shoreFallbackEnds[k];
    const gx = Math.floor(ep.x / S3_CELL);
    const gz = Math.floor(ep.z / S3_CELL);
    if (gx < s3MinGx) s3MinGx = gx;
    if (gx > s3MaxGx) s3MaxGx = gx;
    if (gz < s3MinGz) s3MinGz = gz;
    if (gz > s3MaxGz) s3MaxGz = gz;
    const ikey = (gx + 32768) * 65536 + (gz + 32768);
    let list = fbGrid.get(ikey);
    if (!list) {
      list = [];
      fbGrid.set(ikey, list);
    }
    list.push(ep);
  }

  // 稠密占位掩码（含 1 格邻域扩张）：98% 远离跨江桥引道的路段调用在 2ns 内直接返回 null，免除百万次 Map 查表
  let s3Occ = null;
  let s3OccMinGx = 0, s3OccMinGz = 0, s3OccCols = 0, s3OccRows = 0;
  if (Number.isFinite(s3MinGx)) {
    s3OccMinGx = s3MinGx - 1;
    s3OccMinGz = s3MinGz - 1;
    s3OccCols = s3MaxGx - s3MinGx + 3;
    s3OccRows = s3MaxGz - s3MinGz + 3;
    if (s3OccCols * s3OccRows > 0 && s3OccCols * s3OccRows <= 250000) {
      s3Occ = new Uint8Array(s3OccCols * s3OccRows);
      const markRing = (gx, gz) => {
        const cx = gx - s3OccMinGx;
        const cz = gz - s3OccMinGz;
        for (let dx = -1; dx <= 1; dx++) {
          const rx = cx + dx;
          if (rx < 0 || rx >= s3OccCols) continue;
          const base = rx * s3OccRows;
          for (let dz = -1; dz <= 1; dz++) {
            const rz = cz + dz;
            if (rz >= 0 && rz < s3OccRows) s3Occ[base + rz] = 1;
          }
        }
      };
      for (let i = 0; i < s3Segs.length; i++) {
        const seg = s3Segs[i];
        const gx0 = Math.floor(seg.minX / S3_CELL);
        const gx1 = Math.floor(seg.maxX / S3_CELL);
        const gz0 = Math.floor(seg.minZ / S3_CELL);
        const gz1 = Math.floor(seg.maxZ / S3_CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) markRing(gx, gz);
        }
      }
      for (let k = 0; k < (shoreFallbackEnds || []).length; k++) {
        const ep = shoreFallbackEnds[k];
        markRing(Math.floor(ep.x / S3_CELL), Math.floor(ep.z / S3_CELL));
      }
    }
  }

  return function queryStage3Approach(x, z, maxDist = 14) {
    if (s3Occ && maxDist <= S3_CELL) {
      const ogx = Math.floor(x / S3_CELL) - s3OccMinGx;
      const ogz = Math.floor(z / S3_CELL) - s3OccMinGz;
      if (ogx < 0 || ogx >= s3OccCols || ogz < 0 || ogz >= s3OccRows) return null;
      if (s3Occ[ogx * s3OccRows + ogz] === 0) return null;
    }
    let bestSeg = null;
    let bestT = 0;
    let bestPx = 0;
    let bestPz = 0;
    let bestD = maxDist;
    let bestDSq = maxDist * maxDist;

    s3Stamp++;
    if (s3Stamp === 0xffffffff) {
      s3Visited.fill(0);
      s3Stamp = 1;
    }
    const stamp = s3Stamp;

    const gx0 = Math.floor((x - maxDist) / S3_CELL);
    const gx1 = Math.floor((x + maxDist) / S3_CELL);
    const gz0 = Math.floor((z - maxDist) / S3_CELL);
    const gz1 = Math.floor((z + maxDist) / S3_CELL);

    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = s3Grid.get(rowBase + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (s3Visited[idx] === stamp) continue;
          s3Visited[idx] = stamp;
          const seg = s3Segs[idx];
          if (x < seg.minX - bestD || x > seg.maxX + bestD || z < seg.minZ - bestD || z > seg.maxZ + bestD) {
            continue;
          }
          const l2 = seg.l2;
          let t = l2 > 1e-8 ? ((x - seg.ax) * seg.dx + (z - seg.az) * seg.dz) / l2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = seg.ax + t * seg.dx;
          const pz = seg.az + t * seg.dz;
          const ddx = x - px;
          const ddz = z - pz;
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            bestD = Math.sqrt(dSq);
            bestSeg = seg;
            bestT = t;
            bestPx = px;
            bestPz = pz;
          }
        }
      }
    }

    if (bestSeg) {
      return {
        y: bestSeg.y0 + bestSeg.dy * bestT,
        clearance: bestSeg.c0 + bestSeg.dc * bestT,
        halfW: bestSeg.hw0 + bestSeg.dhw * bestT,
        dist: bestD,
        px: bestPx,
        pz: bestPz,
      };
    }

    let bestEp = null;
    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = fbGrid.get(rowBase + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const ep = list[k];
          const ddx = x - ep.x;
          const ddz = z - ep.z;
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            bestD = Math.sqrt(dSq);
            bestEp = ep;
          }
        }
      }
    }
    if (bestEp) {
      return {
        y: bestEp.y,
        clearance: bestEp.clearance,
        halfW: bestEp.halfW || 7.2,
        dist: bestD,
        px: bestEp.x,
        pz: bestEp.z,
      };
    }
    return null;
  };
}

function pushDownQuad(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny <= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}

/**
 * 9. 预处理长跨立交高架折线（2.2m 精细加密，支持互通匝道护栏精确裁剪与端头等高连续衔接）
 */
function prepareViaductPolylines(viaducts, mapCtx) {
  const prepared = [];
  let vid = 100000;
  for (const { road, spec } of viaducts) {
    const clippedRuns = clipPolylineToDryPlinth(road.path, mapCtx);
    const width = clampRoadWidth(road.width, road.kind);
    for (const run of clippedRuns) {
      if (polylineLength(run) < 25) continue;
      const pts = simpleResample(run, 2.4);
      if (pts.length < 2) continue;
      prepared.push({
        id: vid++,
        spec,
        width,
        path: run,
        pts,
      });
    }
  }
  return prepared;
}

/**
 * 9.2 长跨城区立交高架桥（>=65m，如飞鹅立交、潭中立交、龙屯立交）：
 *    - 互通匝道相接端保持等高（+5.2m）顺滑汇入，仅落地端平顺起坡；
 *    - 护栏逐 2.4m 段用 viaductFootprint 精确裁剪，匝道汇流区绝不互相切穿！
 *    - 桥墩严格避开底层任何车行道！
 */
function buildLandViaducts(preparedViaducts, mapCtx, groundFootprint, viaductFootprint, materialLib) {
  if (preparedViaducts.length === 0) return null;
  const subGroup = new THREE.Group();
  subGroup.name = 'UrbanLandViaducts';

  const deckPos = [];
  const parapetPos = [];
  const markPos = [];
  const pierMatrices = [];
  const dummy = new THREE.Object3D();

  for (const v of preparedViaducts) {
    const pts = v.pts;
    const spec = v.spec;
    const halfW = v.width * 0.5;
    const nPts = pts.length;
    const microBias = ((v.id % 5) - 2) * 0.004;

    const cumLen = [0];
    for (let i = 1; i < nPts; i++) {
      cumLen.push(cumLen[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const totalLen = cumLen[cumLen.length - 1];
    const maxClearance = 5.2;
    const rampLen = Math.min(46, totalLen * 0.28);

    // 检测起止端点是否直接连向另一段高架或靠近江岸大桥（若相连则保持高架等高，不在半空强行掉头落地！）
    const startConnectedToViaduct =
      viaductFootprint.clearanceToOther(pts[0][0], pts[0][1], v.id, -999, 1, 12) < 4.5 ||
      mapCtx.distanceToRiverShore(pts[0][0], pts[0][1], 36) < 28;
    const endConnectedToViaduct =
      viaductFootprint.clearanceToOther(pts[nPts - 1][0], pts[nPts - 1][1], v.id, -999, 1, 12) < 4.5 ||
      mapCtx.distanceToRiverShore(pts[nPts - 1][0], pts[nPts - 1][1], 36) < 28;

    const rampFactor = (s) => {
      let fStart = 1.0;
      let fEnd = 1.0;
      if (!startConnectedToViaduct) {
        const t = Math.max(0, Math.min(1, s / Math.max(1, rampLen)));
        fStart = t * t * (3 - 2 * t);
      }
      if (!endConnectedToViaduct) {
        const t = Math.max(0, Math.min(1, (totalLen - s) / Math.max(1, rampLen)));
        fEnd = t * t * (3 - 2 * t);
      }
      return Math.min(fStart, fEnd);
    };

    // 预计算平滑法线与高程
    const nxArr = new Float64Array(nPts);
    const nzArr = new Float64Array(nPts);
    const yArr = new Float64Array(nPts);
    const hGroundArr = new Float64Array(nPts);
    for (let i = 0; i < nPts; i++) {
      let tx = 0, tz = 0;
      if (i > 0) {
        const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
        const l = Math.hypot(dx, dz) || 1;
        tx += dx / l; tz += dz / l;
      }
      if (i + 1 < nPts) {
        const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
        const l = Math.hypot(dx, dz) || 1;
        tx += dx / l; tz += dz / l;
      }
      const tl = Math.hypot(tx, tz) || 1;
      nxArr[i] = -tz / tl;
      nzArr[i] = tx / tl;
      hGroundArr[i] = mapCtx.sampleHeight(pts[i][0], pts[i][1]);
      yArr[i] = hGroundArr[i] + spec.deckLift + rampFactor(cumLen[i]) * maxClearance + microBias;
    }

    // 弯折与互通接点加与桥宽等径的平顺圆角衔接盘
    for (let i = 0; i < nPts; i++) {
      if (i === 0 || i === nPts - 1) {
        pushDisk(deckPos, pts[i][0], yArr[i], pts[i][1], halfW, 10);
      }
    }

    // 预判定左右护栏哪些段无穿插，并剔除 < 5m 碎护栏片
    const segCount = nPts - 1;
    const wallOk = { '-1': new Uint8Array(segCount), '1': new Uint8Array(segCount) };
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const rx0 = nxArr[i], rz0 = nzArr[i];
      const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
      for (const side of [-1, 1]) {
        const off = side * (halfW + 0.22);
        const ax = a[0] + rx0 * off, az = a[1] + rz0 * off;
        const bx = b[0] + rx1 * off, bz = b[1] + rz1 * off;
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const clr = Math.min(
          viaductFootprint.clearanceToOther(ax, az, v.id, i, 1, 10),
          viaductFootprint.clearanceToOther(mx, mz, v.id, i, 1, 10),
          viaductFootprint.clearanceToOther(bx, bz, v.id, i + 1, 1, 10)
        );
        if (clr >= 0.45) wallOk[String(side)][i] = 1;
      }
    }
    for (const sideKey of ['-1', '1']) {
      const arr = wallOk[sideKey];
      let start = -1, len = 0;
      for (let i = 0; i <= segCount; i++) {
        if (i < segCount && arr[i]) {
          if (start < 0) start = i;
          len += cumLen[i + 1] - cumLen[i];
        } else {
          if (start >= 0 && len < 7.5) {
            for (let k = start; k < i; k++) arr[k] = 0;
          }
          start = -1;
          len = 0;
        }
      }
    }

    let pierAccum = 16;
    const beamThick = 1.05;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = cumLen[i + 1] - cumLen[i];
      if (segLen < 0.15) continue;
      const rx0 = nxArr[i], rz0 = nzArr[i];
      const rx1 = nxArr[i + 1], rz1 = nzArr[i + 1];
      const ya = yArr[i], yb = yArr[i + 1];

      // 高架桥面
      pushUpQuad(
        deckPos,
        a[0] - rx0 * halfW, ya, a[1] - rz0 * halfW,
        a[0] + rx0 * halfW, ya, a[1] + rz0 * halfW,
        b[0] + rx1 * halfW, yb, b[1] + rz1 * halfW,
        b[0] - rx1 * halfW, yb, b[1] - rz1 * halfW
      );
      // 实体箱梁底板
      pushUpQuad(
        parapetPos,
        a[0] + rx0 * halfW, ya - beamThick, a[1] + rz0 * halfW,
        a[0] - rx0 * halfW, ya - beamThick, a[1] - rz0 * halfW,
        b[0] - rx1 * halfW, yb - beamThick, b[1] - rz1 * halfW,
        b[0] + rx1 * halfW, yb - beamThick, b[1] + rz1 * halfW
      );

      // 桥面标线（在匝道汇流重叠区自动断开）
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (
        Math.floor(cumLen[i] / 9) % 2 === 0 &&
        !viaductFootprint.isInsideOther(midX, midZ, v.id, i, 0.5, 1)
      ) {
        pushStrip(markPos, a, b, rx0, rz0, rx1, rz1, ya + 0.025, yb + 0.025, 0, 0.12);
      }

      // 两侧经净空裁剪的混凝土防撞护栏（汇流处绝不切穿邻近匝道！）
      for (const side of [-1, 1]) {
        if (!wallOk[String(side)][i]) continue;
        const inner = side * halfW;
        const outer = side * (halfW + 0.42);
        const pH = 0.80;
        pushUpQuad(
          parapetPos,
          a[0] + rx0 * inner, ya + pH, a[1] + rz0 * inner,
          a[0] + rx0 * outer, ya + pH, a[1] + rz0 * outer,
          b[0] + rx1 * outer, yb + pH, b[1] + rz1 * outer,
          b[0] + rx1 * inner, yb + pH, b[1] + rz1 * inner
        );
        pushSideQuad(
          parapetPos,
          a[0] + rx0 * outer, ya + pH, a[1] + rz0 * outer,
          b[0] + rx1 * outer, yb + pH, b[1] + rz1 * outer,
          b[0] + rx1 * outer, yb - beamThick, b[1] + rz1 * outer,
          a[0] + rx0 * outer, ya - beamThick, a[1] + rz0 * outer,
          side * rx0, side * rz0
        );
        pushSideQuad(
          parapetPos,
          a[0] + rx0 * inner, ya, a[1] + rz0 * inner,
          b[0] + rx1 * inner, yb, b[1] + rz1 * inner,
          b[0] + rx1 * inner, yb + pH, b[1] + rz1 * inner,
          a[0] + rx0 * inner, ya + pH, a[1] + rz0 * inner,
          -side * rx0, -side * rz0
        );
      }

      // 高架桥圆柱桥墩（严格避开底层任何地面道路）
      pierAccum += segLen;
      const midClear = ((ya - hGroundArr[i]) + (yb - hGroundArr[i + 1])) * 0.5;
      if (pierAccum >= 28 && midClear > 2.6) {
        if (!groundFootprint.isInsideOther(midX, midZ, -1, -999, 2.2, 1)) {
          pierAccum %= 28;
          const midGround = (hGroundArr[i] + hGroundArr[i + 1]) * 0.5;
          const pierH = midClear - beamThick + 0.9;
          dummy.position.set(midX, midGround + pierH * 0.5 - 0.5, midZ);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, pierH, 1);
          dummy.updateMatrix();
          pierMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  function addM(pos, matKey, cast = true) {
    if (pos.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, materialLib.get(matKey));
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    subGroup.add(mesh);
  }
  addM(deckPos, 'roadAsphalt', true);
  addM(parapetPos, 'embankmentCoping', true);
  addM(markPos, 'roadMarkingWhite', false);

  if (pierMatrices.length > 0) {
    const pierGeo = new THREE.CylinderGeometry(0.62, 0.72, 1, 12);
    const pierInst = new THREE.InstancedMesh(pierGeo, materialLib.get('roadCurb'), pierMatrices.length);
    pierInst.castShadow = true;
    pierInst.receiveShadow = true;
    for (let i = 0; i < pierMatrices.length; i++) pierInst.setMatrixAt(i, pierMatrices[i]);
    pierInst.instanceMatrix.needsUpdate = true;
    subGroup.add(pierInst);
  }

  return subGroup;
}

function addStreetFurnitureInstances(group, instances, materialLib) {
  function makeInstanced(geo, matKey, matrices, name, castShadow = true, opts = null) {
    if (matrices.length === 0) return null;
    const packed = matrices instanceof Float32Array;
    const inst = new THREE.InstancedMesh(geo, materialLib.get(matKey), packed ? matrices.length / 16 : matrices.length);
    inst.name = name;
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    if (opts) {
      if (typeof opts.obstacle === 'boolean') inst.userData.obstacle = opts.obstacle;
      if (typeof opts.walkable === 'boolean') inst.userData.walkable = opts.walkable;
      if (opts.isThinBarrier) inst.userData.isThinBarrier = true;
      if (opts.extraObstacle) inst.userData.extraObstacle = true;
    }
    if (packed) inst.instanceMatrix.array.set(matrices);
    else for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    return inst;
  }

  // DrainageGratesInstanced 已合批至 buckets.gratesAndManholes（含雨水篦子 + 道路圆形铸铁井盖，+0 Draw Calls）
  if (instances.grates.length > 0) {
    makeInstanced(new THREE.BoxGeometry(0.42, 0.04, 0.78), 'roadGrate', instances.grates, 'DrainageGratesFallback', false, { obstacle: false });
  }
  makeInstanced(new THREE.BoxGeometry(0.09, 0.88, 0.09), 'roadGuardrail', instances.guardrailPosts, 'GuardrailPostsInstanced', true, { obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true });
  makeInstanced(new THREE.BoxGeometry(0.06, 0.08, 1.0), 'roadGuardrail', instances.guardrailBars, 'GuardrailBarsInstanced', true, { obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true });
  makeInstanced(new THREE.CylinderGeometry(0.07, 0.12, 6.8, 7), 'roadLampPole', instances.lampPoles, 'StreetLampPolesInstanced', true, { obstacle: true, walkable: false, extraObstacle: true });
  makeInstanced(new THREE.BoxGeometry(0.08, 0.08, 1.7), 'roadLampPole', instances.lampArms, 'StreetLampArmsInstanced', true, { obstacle: false });
  makeInstanced(new THREE.BoxGeometry(0.24, 0.11, 0.52), 'roadLampHead', instances.lampHeads, 'StreetLampHeadsInstanced', false, { obstacle: false });
}

/* ============================================================================
 * 几何基础工具
 * ============================================================================ */

function measureWetLength(path, mapCtx) {
  let wet = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.1) continue;
    const steps = Math.max(2, Math.ceil(len / 8));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      if (mapCtx.isInRiver(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) {
        wet += len / steps;
      }
    }
  }
  return wet;
}

export function clampRoadWidth(rawW, kind) {
  const w = typeof rawW === 'number' && rawW > 1 ? rawW : 6.5;
  if (kind === 'motorway') return Math.max(9.5, Math.min(18, w));
  if (kind === 'primary') return Math.max(8.5, Math.min(20, w));
  if (kind === 'secondary') return Math.max(6.8, Math.min(14, w));
  if (kind === 'residential') return Math.max(4.4, Math.min(9.5, w));
  if (kind === 'service') return Math.max(3.4, Math.min(6.0, w));
  return Math.max(2.2, Math.min(4.0, w));
}

export function polylineLength(path) {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  }
  return len;
}

export function simpleResample(path, maxStep) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist < 0.2) continue;
    const steps = Math.max(1, Math.ceil(dist / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function clipSegmentToRect(x0, z0, x1, z1, minX, maxX, minZ, maxZ) {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const checks = [
    [-dx, x0 - minX],
    [dx, maxX - x0],
    [-dz, z0 - minZ],
    [dz, maxZ - z0],
  ];
  for (let k = 0; k < 4; k++) {
    const p = checks[k][0];
    const q = checks[k][1];
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  if (t1 < t0) return null;
  return [
    [x0 + t0 * dx, z0 + t0 * dz],
    [x0 + t1 * dx, z0 + t1 * dz],
    t0,
    t1,
  ];
}

function bisectDryShore(dryPt, wetPt, mapCtx) {
  let ax = dryPt[0], az = dryPt[1];
  let bx = wetPt[0], bz = wetPt[1];
  for (let k = 0; k < 12; k++) {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    if (mapCtx.isInRiver(mx, mz)) {
      bx = mx;
      bz = mz;
    } else {
      ax = mx;
      az = mz;
    }
  }
  return [ax, az];
}

export function clipPolylineToDryPlinth(path, mapCtx) {
  if (!path || path.length < 2) return [];
  const B = PLINTH_BOUNDS;
  const minX = B.minX + 1.0;
  const maxX = B.maxX - 1.0;
  const minZ = B.minZ + 1.0;
  const maxZ = B.maxZ - 1.0;

  // 第一阶段：用 Liang-Barsky 精确求线段与收藏底座边框交点（彻底修复 104 条地面道路 + 5 条高架在边界前提前悬空截断）
  const rectRuns = [];
  let curRect = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const clipped = clipSegmentToRect(a[0], a[1], b[0], b[1], minX, maxX, minZ, maxZ);
    if (!clipped) {
      if (curRect.length >= 2) rectRuns.push(curRect);
      curRect = [];
      continue;
    }
    const [pA, pB, t0, t1] = clipped;
    if (curRect.length === 0) {
      curRect.push(pA);
    } else {
      const last = curRect[curRect.length - 1];
      if (Math.hypot(last[0] - pA[0], last[1] - pA[1]) > 0.25) {
        if (curRect.length >= 2) rectRuns.push(curRect);
        curRect = [pA];
      }
    }
    if (Math.hypot(pB[0] - pA[0], pB[1] - pA[1]) > 0.08) {
      curRect.push(pB);
    }
    if (t1 < 1 - 1e-6) {
      if (curRect.length >= 2) rectRuns.push(curRect);
      curRect = [];
    }
  }
  if (curRect.length >= 2) rectRuns.push(curRect);

  // 第二阶段：沿每个底座内段做精确江岸二分裁切（无跳点、无入水溢出）
  const dryRuns = [];
  for (const run of rectRuns) {
    let cur = [];
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i];
      const b = run[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 0.08) continue;
      const steps = Math.max(1, Math.ceil(segLen / 6.0));
      let prevPt = a;
      let prevWet = mapCtx.isInRiver(a[0], a[1]);
      if (!prevWet) {
        if (cur.length === 0) cur.push(prevPt);
        else {
          const last = cur[cur.length - 1];
          if (Math.hypot(last[0] - prevPt[0], last[1] - prevPt[1]) > 0.08) cur.push(prevPt);
        }
      }
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const wet = mapCtx.isInRiver(pt[0], pt[1]);
        if (!prevWet && !wet) {
          if (s === steps) {
            const last = cur[cur.length - 1];
            if (!last || Math.hypot(last[0] - pt[0], last[1] - pt[1]) > 0.08) cur.push(pt);
          }
        } else if (!prevWet && wet) {
          const shore = bisectDryShore(prevPt, pt, mapCtx);
          const last = cur[cur.length - 1];
          if (!last || Math.hypot(last[0] - shore[0], last[1] - shore[1]) > 0.08) cur.push(shore);
          if (cur.length >= 2) dryRuns.push(cur);
          cur = [];
        } else if (prevWet && !wet) {
          const shore = bisectDryShore(pt, prevPt, mapCtx);
          cur = [shore];
          if (s === steps && Math.hypot(pt[0] - shore[0], pt[1] - shore[1]) > 0.08) cur.push(pt);
        }
        prevPt = pt;
        prevWet = wet;
      }
    }
    if (cur.length >= 2) dryRuns.push(cur);
  }
  return dryRuns;
}

export function distPointToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 1e-8 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function segmentIntersection2D(x1, z1, x2, z2, x3, z3, x4, z4) {
  const denom = (x1 - x2) * (z3 - z4) - (z1 - z2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((x1 - x3) * (z3 - z4) - (z1 - z3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (z1 - z3) - (z1 - z2) * (x1 - x3)) / denom;
  if (t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02) {
    return [x1 + t * (x2 - x1), z1 + t * (z2 - z1)];
  }
  return null;
}

export function pushDisk(positions, cx, y, cz, radius, segments = 12) {
  for (let s = 0; s < segments; s++) {
    const a0 = (s / segments) * Math.PI * 2;
    const a1 = ((s + 1) / segments) * Math.PI * 2;
    positions.push(
      cx, y, cz,
      cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius,
      cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius
    );
  }
}

function pushConformingDisk(positions, cx, yCenter, cz, radius, segments, deckLift, terrainSampler) {
  if (!terrainSampler) {
    pushDisk(positions, cx, yCenter, cz, radius, segments);
    return;
  }
  const ringX = new Float64Array(segments);
  const ringZ = new Float64Array(segments);
  const ringY = new Float64Array(segments);
  let yc = Math.max(yCenter, terrainSampler.sampleMax(cx, cz) + deckLift);
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const vx = cx + Math.cos(a) * radius;
    const vz = cz + Math.sin(a) * radius;
    const mx = (cx + vx) * 0.5;
    const mz = (cz + vz) * 0.5;
    ringX[s] = vx;
    ringZ[s] = vz;
    ringY[s] = Math.max(yCenter, terrainSampler.sampleMax(vx, vz) + deckLift);
    const yMidNeed = terrainSampler.sampleMax(mx, mz) + deckLift;
    const yMidCur = (yc + ringY[s]) * 0.5;
    if (yMidNeed > yMidCur) {
      const lift = yMidNeed - yMidCur;
      yc += lift;
      ringY[s] += lift;
    }
  }
  for (let s = 0; s < segments; s++) {
    const s1 = (s + 1) % segments;
    positions.push(
      cx, yc, cz,
      ringX[s1], ringY[s1], ringZ[s1],
      ringX[s], ringY[s], ringZ[s]
    );
  }
}

export function pushStrip(positions, a, b, rx0, rz0, rx1, rz1, ya, yb, centerOffset, stripWidth) {
  const hw = stripWidth * 0.5;
  const o0 = centerOffset - hw;
  const o1 = centerOffset + hw;
  pushUpQuad(
    positions,
    a[0] + rx0 * o0, ya, a[1] + rz0 * o0,
    a[0] + rx0 * o1, ya, a[1] + rz0 * o1,
    b[0] + rx1 * o1, yb, b[1] + rz1 * o1,
    b[0] + rx1 * o0, yb, b[1] + rz1 * o0
  );
}

function pushOrientedRect(positions, cx, y, cz, ux, uz, lenU, rx, rz, lenR) {
  const hu = lenU * 0.5;
  const hr = lenR * 0.5;
  pushUpQuad(
    positions,
    cx - ux * hu - rx * hr, y, cz - uz * hu - rz * hr,
    cx - ux * hu + rx * hr, y, cz - uz * hu + rz * hr,
    cx + ux * hu + rx * hr, y, cz + uz * hu + rz * hr,
    cx + ux * hu - rx * hr, y, cz + uz * hu - rz * hr
  );
}

function pushUpTri(positions, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
  }
}

function pushChineseLaneArrow(positions, cx, y, cz, fx, fz, rightX, rightZ, isComboLeft = false, scale = 1.0) {
  const s = scale;
  // 直行+左转组合箭头主干略微右偏 +0.20*s，使整幅箭头左右重心居中于车道中心，绝不越过左侧双黄线！
  const stemLat = isComboLeft ? 0.20 * s : 0;
  const sx = cx + rightX * stemLat;
  const sz = cz + rightZ * stemLat;
  // 直行箭头主干（总长约 4.2m * s，符合 GB 5768.3 醒目比例）
  pushOrientedRect(positions, sx - fx * 0.45 * s, y, sz - fz * 0.45 * s, fx, fz, 2.95 * s, rightX, rightZ, 0.24 * s);
  // 直行尖锐三角形箭头
  const baseX = sx + fx * 0.96 * s;
  const baseZ = sz + fz * 0.96 * s;
  const tipX = sx + fx * 2.24 * s;
  const tipZ = sz + fz * 2.24 * s;
  pushUpTri(
    positions,
    baseX - rightX * 0.44 * s, y, baseZ - rightZ * 0.44 * s,
    baseX + rightX * 0.44 * s, y, baseZ + rightZ * 0.44 * s,
    tipX, y, tipZ
  );

  if (isComboLeft) {
    // 左侧转向支臂 + 左侧三角形箭头（左端仅伸至 cx - 1.06*s，宽裕留白于车道内部）
    const armCx = sx + fx * 0.16 * s - rightX * 0.42 * s;
    const armCz = sz + fz * 0.16 * s - rightZ * 0.42 * s;
    pushOrientedRect(positions, armCx, y, armCz, -rightX, -rightZ, 0.74 * s, fx, fz, 0.22 * s);
    const lBaseX = sx + fx * 0.16 * s - rightX * 0.76 * s;
    const lBaseZ = sz + fz * 0.16 * s - rightZ * 0.76 * s;
    const lTipX = sx + fx * 0.16 * s - rightX * 1.26 * s;
    const lTipZ = sz + fz * 0.16 * s - rightZ * 1.26 * s;
    pushUpTri(
      positions,
      lBaseX - fx * 0.34 * s, y, lBaseZ - fz * 0.34 * s,
      lBaseX + fx * 0.34 * s, y, lBaseZ + fz * 0.34 * s,
      lTipX, y, lTipZ
    );
  }
}

function pushPedestrianDiamond(positions, cx, y, cz, fx, fz, rightX, rightZ, scale = 1.0) {
  // 国标人行横道菱形预告标线 (◇)：外菱 3.5m × 1.36m（按车道宽动态缩放）
  const L = 1.75 * scale;
  const W = 0.68 * scale;
  const Li = 1.28 * scale;
  const Wi = 0.44 * scale;
  const oTop = [cx + fx * L, cz + fz * L];
  const oBot = [cx - fx * L, cz - fz * L];
  const oR = [cx + rightX * W, cz + rightZ * W];
  const oL = [cx - rightX * W, cz - rightZ * W];
  const iTop = [cx + fx * Li, cz + fz * Li];
  const iBot = [cx - fx * Li, cz - fz * Li];
  const iR = [cx + rightX * Wi, cz + rightZ * Wi];
  const iL = [cx - rightX * Wi, cz - rightZ * Wi];
  pushUpQuad(positions, oTop[0], y, oTop[1], oR[0], y, oR[1], iR[0], y, iR[1], iTop[0], y, iTop[1]);
  pushUpQuad(positions, oR[0], y, oR[1], oBot[0], y, oBot[1], iBot[0], y, iBot[1], iR[0], y, iR[1]);
  pushUpQuad(positions, oBot[0], y, oBot[1], oL[0], y, oL[1], iL[0], y, iL[1], iBot[0], y, iBot[1]);
  pushUpQuad(positions, oL[0], y, oL[1], oTop[0], y, oTop[1], iTop[0], y, iTop[1], iL[0], y, iL[1]);
}

function pushFlatCircularManhole(positions, cx, y, cz, radius = 0.39) {
  // 10 边形平贴铸铁圆形井盖（仅 10 个顶面三角，极低开销）
  const segs = 10;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2;
    const a1 = ((s + 1) / segs) * Math.PI * 2;
    pushUpTri(
      positions,
      cx, y, cz,
      cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius,
      cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius
    );
  }
}

export function pushUpQuad(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}

export function pushSideQuad(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, tnx, tnz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy;
  const nz = ux * vy - uy * vx;
  if (nx * tnx + nz * tnz >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}

/* ============================================================================
 * 阶段 2 Web 升级：离线预烘焙道路区块（LZG1）、拓扑快速恢复与按需升级片区构建
 * ============================================================================ */

export function optimizeRoadUpgradeSubtree(rootObj) {
  if (!rootObj || typeof rootObj.traverse !== 'function') return;
  const quantizedGeos = new Set();
  rootObj.traverse((node) => {
    if (!node || !node.isMesh || !node.geometry) return;
    const geo = node.geometry;
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    if (!quantizedGeos.has(geo)) {
      quantizedGeos.add(geo);
      const norm = geo.attributes && geo.attributes.normal;
      if (norm && norm.array instanceof Float32Array && norm.itemSize === 3) {
        const src = norm.array;
        const q = new Int8Array(src.length);
        for (let k = 0; k < src.length; k++) {
          const v = Math.round(src[k] * 127);
          q[k] = v > 127 ? 127 : v < -127 ? -127 : v;
        }
        geo.setAttribute('normal', new THREE.Int8BufferAttribute(q, 3, true));
      }
      const hasTex = Boolean(
        mat &&
          (mat.map ||
            mat.normalMap ||
            mat.bumpMap ||
            mat.roughnessMap ||
            mat.metalnessMap ||
            mat.emissiveMap ||
            mat.alphaMap)
      );
      if (!hasTex && geo.attributes && geo.attributes.uv) {
        geo.deleteAttribute('uv');
      }
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingSphere) geo.computeBoundingSphere();
    }
    const ud = node.userData || (node.userData = {});
    const isCollidable =
      ud.obstacle === true ||
      ud.walkable === true ||
      ud.extraObstacle === true ||
      ud.isThinBarrier === true;
    if (!ud.cpuReleaseMode) {
      ud.cpuReleaseMode = isCollidable ? 'attrsOnly' : 'fullStatic';
    }
  });
}

const ROAD_UPGRADE_BUILDERS = Object.freeze({
  coreAxis: { groupName: 'CoreAxisRoadUpgradeGroup', build: buildCoreAxisRoadUpgrades },
  hedong: { groupName: 'HedongAxisRoadUpgradeGroup', build: buildHedongAxisRoadUpgrades },
  liunan: { groupName: 'LiunanRoadUpgradeGroup', build: buildLiunanRoadUpgrades },
  liubei: { groupName: 'LiubeiRoadUpgradeGroup', build: buildLiubeiRoadUpgrades },
  yufeng: { groupName: 'YufengRoadUpgradeGroup', build: buildYufengRoadUpgrades },
});

export function buildRoadUpgradeGroupByKey(
  zoneKey,
  { group, groundRoads, terrainSampler, mapCtx, materialLib, markingCtx = null, footprint = null }
) {
  const entry = ROAD_UPGRADE_BUILDERS[zoneKey];
  if (!entry || !group || !materialLib) return null;
  const existing = group.getObjectByName(entry.groupName);
  if (existing) {
    return { groupName: entry.groupName, upgradeGroup: existing, extraObstacles: [], alreadyBuilt: true };
  }
  const dummyBuckets = {
    majorAsphalt: [],
    minorAsphalt: [],
    footway: [],
    wuxingStone: [],
    wuxingGrey: [],
    wuxingBand: [],
    sidewalk: [],
    curb: [],
    roadEmbankment: [],
    markingWhite: [],
    markingYellow: [],
    gratesAndManholes: [],
    curbOutlines: [],
    bridgeApproachDeck: [],
    bridgeApproachSidewalk: [],
    bridgeApproachParapet: [],
  };
  const res = entry.build({
    group,
    groundRoads: groundRoads || [],
    terrainSampler: terrainSampler || null,
    mapCtx,
    buckets: dummyBuckets,
    materialLib,
    markingCtx,
    footprint,
  });
  const upgradeGroup = group.getObjectByName(entry.groupName) || null;
  if (upgradeGroup) {
    optimizeRoadUpgradeSubtree(upgradeGroup);
  }
  return {
    groupName: entry.groupName,
    upgradeGroup,
    extraObstacles: Array.isArray(res?.extraObstacles) ? res.extraObstacles : [],
    alreadyBuilt: false,
  };
}

/**
 * 计算全城道路几何数据签名（用于 BakedRoadLoader 校验预烘焙文件是否与当前 geometry.json 匹配）
 */
export function computeRoadGeometrySignature(geometryData) {
  return { roadCount: geometryData?.roads?.length || 0, geometryHash: worldChecksum(geometryData) };
}

/**
 * 轻量级纯拓扑计算（不生成任何 3D 道路网格与 5 大片区精雕升级）：
 * 供无预烘焙拓扑时的独立兜底或离线审计使用。
 */
export function computeRoadSharedOnly(geometryData, mapCtx) {
  const fastCtx = createFastMapCtx(mapCtx);
  const syntheticCoreRoads = getCoreAxisSyntheticRoads();
  const rawRoads =
    syntheticCoreRoads.length > 0
      ? [...(geometryData.roads || []), ...syntheticCoreRoads]
      : geometryData.roads || [];
  const groundRoads = [];
  const riverBridgeApproaches = [];
  const viaductCandidates = [];
  const creekBridges = [];
  const stage3Endpoints = [];

  const rawGroundEndpoints = [];
  for (let i = 0; i < rawRoads.length; i++) {
    const r = rawRoads[i];
    if (!r.path || r.path.length < 2 || r.bridge || r.kind === 'footway') continue;
    rawGroundEndpoints.push(r.path[0], r.path[r.path.length - 1]);
  }
  const groundEndGridRaw = buildRawEndGrid(rawGroundEndpoints, 12);

  let nextRoadId = 1;
  for (let i = 0; i < rawRoads.length; i++) {
    const r = rawRoads[i];
    if (!r.path || r.path.length < 2) continue;
    const spec = ROAD_SPECS[r.kind] || ROAD_SPECS.residential;
    let anyIn = false;
    for (const [x, z] of r.path) {
      if (isInsidePlinth(x, z, 80)) {
        anyIn = true;
        break;
      }
    }
    if (!anyIn) continue;
    const rawLen = polylineLength(r.path);
    if (rawLen < 4.0) continue;

    if (r.bridge) {
      const wetLen = measureWetLength(r.path, fastCtx);
      if (wetLen > 45) {
        riverBridgeApproaches.push({ road: r, spec, id: nextRoadId++ });
        stage3Endpoints.push(
          { x: r.path[0][0], z: r.path[0][1] },
          { x: r.path[r.path.length - 1][0], z: r.path[r.path.length - 1][1] }
        );
        continue;
      }
      if (wetLen > 0) {
        creekBridges.push({ road: r, spec, id: nextRoadId++ });
        continue;
      }
      const layerNum = Number(r.layer || 1);
      const startTouchesGround = groundEndGridRaw.hasNear(r.path[0][0], r.path[0][1], 3.0);
      const endTouchesGround = groundEndGridRaw.hasNear(
        r.path[r.path.length - 1][0],
        r.path[r.path.length - 1][1],
        3.0
      );
      const isShallowUnderpassSlab =
        layerNum === 1 && rawLen < 68 && startTouchesGround && endTouchesGround;
      const isNamedInterchange = Boolean(
        r.name && (r.name.includes('立交') || r.name.includes('桥') || r.name.includes('潭中'))
      );
      if (
        spec.rank >= 1 &&
        !isShallowUnderpassSlab &&
        (layerNum >= 2 || rawLen >= 22 || isNamedInterchange)
      ) {
        viaductCandidates.push({ road: r, spec, id: nextRoadId++ });
        continue;
      }
    }

    const rawDryRuns = clipPolylineToDryPlinth(r.path, fastCtx);
    const clippedRuns = [];
    for (const dryRun of rawDryRuns) {
      const subRuns = clipRunOutsideCraftedSchools(dryRun, r);
      for (const sr of subRuns) clippedRuns.push(sr);
    }
    for (const run of clippedRuns) {
      if (run.length < 2 || polylineLength(run) < 4.5) continue;
      const id = nextRoadId++;
      if (isWenchangApproach(r)) continue;
      const coreProfile =
        getCoreAxisRoadProfile(r) ||
        getHedongRoadProfile(r) ||
        getLiunanRoadProfile(r) ||
        getLiubeiRoadProfile(r) ||
        getYufengRoadProfile(r);
      const clampedW =
        coreProfile && Number.isFinite(coreProfile.width)
          ? coreProfile.width
          : clampRoadWidth(r.width, r.kind);
      const beveledRun = bevelSharpCorners(run, clampedW * 0.5);
      groundRoads.push({
        id,
        kind: r.kind,
        name: r.name || '',
        width: clampedW,
        spec,
        path: beveledRun,
        isTunnel: Boolean(r.tunnel),
        isBridge: Boolean(r.bridge),
        layer: Number(r.layer || 0),
        coreProfile,
      });
    }
  }

  const cleanupStats = {
    removedDeadEndStubs: 0,
    crushedUnderRampSegs: 0,
    droppedFootwayFragments: 0,
    keptFootways: 0,
    junctionCornerFillets: 0,
  };
  {
    const stubCheckRoads = groundRoads.filter((r) => r.spec.rank >= 1 && r.path && r.path.length >= 2);
    const stubIndex = buildRoadFootprintIndex(stubCheckRoads, 1);
    const keepRoads = [];
    for (let i = 0; i < groundRoads.length; i++) {
      const r = groundRoads[i];
      if (
        (r.kind === 'service' || r.kind === 'residential') &&
        (!r.name || !r.name.trim()) &&
        !r.isBridge &&
        !r.isTunnel
      ) {
        if (polylineLength(r.path) < 22.0) {
          const p0 = r.path[0];
          const p1 = r.path[r.path.length - 1];
          const c0 = stubIndex.clearanceToOther(p0[0], p0[1], r.id, -999, 1, 10, 2);
          const c1 = stubIndex.clearanceToOther(p1[0], p1[1], r.id, -999, 1, 10, 2);
          if (c0 > 3.5 || c1 > 3.5) {
            cleanupStats.removedDeadEndStubs++;
            continue;
          }
        }
      }
      keepRoads.push(r);
    }
    groundRoads.length = 0;
    for (let i = 0; i < keepRoads.length; i++) groundRoads.push(keepRoads[i]);
  }

  const terrainSampler = buildTerrainMeshSampler(fastCtx);
  const coarseFootprint = buildRoadFootprintIndex(groundRoads, 1, false);
  for (let ri = 0; ri < groundRoads.length; ri++) {
    groundRoads[ri].pts = adaptiveResamplePolyline(groundRoads[ri], coarseFootprint, terrainSampler);
  }
  const footprint = buildRoadFootprintIndex(groundRoads, 1);

  for (let ri = 0; ri < groundRoads.length; ri++) {
    const road = groundRoads[ri];
    if (!road.pts || road.pts.length < 2) continue;
    const microBias = ((road.id % 5) - 2) * 0.0012;
    const halfW = road.width * 0.5;
    const totalW = halfW + road.spec.curbW + (road.spec.hasSidewalk ? road.spec.sidewalkW : 0);
    road.microBias = microBias;
    road.frames = computeRibbonFrames(
      road.pts,
      halfW,
      totalW,
      road.spec.deckLift + microBias,
      terrainSampler,
      fastCtx
    );
  }
  harmonizeGroundJunctionDeckHeights(groundRoads, footprint);
  harmonizeMinorRoadDeckHeights(groundRoads);
  const junctions = detectTrueJunctions(groundRoads, footprint, fastCtx);

  const discardBuckets = {
    majorAsphalt: [],
    minorAsphalt: [],
    footway: [],
    wuxingStone: [],
    wuxingGrey: [],
    wuxingBand: [],
    sidewalk: [],
    curb: [],
    roadEmbankment: [],
    markingWhite: [],
    markingYellow: [],
    gratesAndManholes: [],
    curbOutlines: [],
    bridgeApproachDeck: [],
    bridgeApproachSidewalk: [],
    bridgeApproachParapet: [],
  };
  const { queryStage3Approach, approachRuns, shoreCutPlanes, shoreFallbackEnds } = buildBridgeHeadApproaches(
    riverBridgeApproaches,
    viaductCandidates,
    creekBridges,
    groundRoads,
    footprint,
    terrainSampler,
    fastCtx,
    discardBuckets
  );
  const placedCrosswalks = buildValidatedCrosswalks(
    groundRoads,
    junctions,
    footprint,
    fastCtx,
    discardBuckets,
    queryStage3Approach
  );
  const crosswalkIndex = buildCrosswalkSpatialIndex(placedCrosswalks, 24);

  const elevatedProxyRoads = [];
  let elevIdx = 300000;
  for (const list of [viaductCandidates, creekBridges, riverBridgeApproaches]) {
    for (const item of list || []) {
      if (!item.road || !item.road.path || item.road.path.length < 2) continue;
      elevatedProxyRoads.push({
        id: elevIdx++,
        spec: item.spec,
        width: clampRoadWidth(item.road.width, item.road.kind) + 1.4,
        pts: item.road.path,
      });
    }
  }
  for (const run of approachRuns) {
    if (!run.pts || run.pts.length < 2) continue;
    elevatedProxyRoads.push({
      id: elevIdx++,
      spec: ROAD_SPECS.primary,
      width: run.halfW * 2 + 1.4,
      pts: run.pts,
    });
  }
  const viaductFootprint = buildRoadFootprintIndex(elevatedProxyRoads, 1, false);

  const finalGroundEndpoints = [];
  const surfaceRoads = [];
  for (const gr of groundRoads) {
    if (gr.spec.rank < 1 || !gr.path || gr.path.length < 2) continue;
    finalGroundEndpoints.push(gr.path[0], gr.path[gr.path.length - 1]);
    if (gr.isTunnel || gr.isBridge || gr.layer > 0) continue;
    const pts = gr.pts && gr.pts.length >= 2 ? gr.pts : gr.path;
    if (pts.length < 2) continue;
    let runPts = [];
    let runY = [];
    let runNx = [];
    let runNz = [];
    const yArr = gr.frames ? gr.frames.yDeckArr : null;
    const nxArr = gr.frames ? gr.frames.nxArr : null;
    const nzArr = gr.frames ? gr.frames.nzArr : null;
    const flushRun = () => {
      if (runPts.length >= 2 && polylineLength(runPts) >= 12.0) {
        surfaceRoads.push({
          id: gr.id,
          name: gr.name || '',
          kind: gr.kind,
          rank: gr.spec.rank,
          width: gr.width,
          curbW: gr.spec.curbW,
          curbH: gr.spec.curbH,
          sidewalkW: gr.spec.hasSidewalk ? gr.spec.sidewalkW : 0,
          hasSidewalk: Boolean(gr.spec.hasSidewalk),
          deckLift: gr.spec.deckLift,
          points: runPts,
          yDeck: runY.length === runPts.length ? runY : null,
          nx: runNx.length === runPts.length ? runNx : null,
          nz: runNz.length === runPts.length ? runNz : null,
        });
      }
      runPts = [];
      runY = [];
      runNx = [];
      runNz = [];
    };
    for (let pi = 0; pi < pts.length; pi++) {
      const px = pts[pi][0];
      const pz = pts[pi][1];
      const blocked =
        !Number.isFinite(px) ||
        !Number.isFinite(pz) ||
        !isInsidePlinth(px, pz, -4) ||
        fastCtx.isInRiver(px, pz) ||
        isUnderFengqingCover(px, pz);
      if (blocked) {
        flushRun();
        continue;
      }
      runPts.push([px, pz]);
      if (yArr && pi < yArr.length) runY.push(yArr[pi]);
      if (nxArr && pi < nxArr.length) runNx.push(nxArr[pi]);
      if (nzArr && pi < nzArr.length) runNz.push(nzArr[pi]);
    }
    flushRun();
  }

  footprint?.releaseFastGrid?.();
  coarseFootprint?.releaseFastGrid?.();
  for (let i = 0; i < placedCrosswalks.length; i++) {
    if (placedCrosswalks[i] && placedCrosswalks[i].road) {
      delete placedCrosswalks[i].road;
    }
  }

  const footwayOnlyRoads2 = groundRoads.filter((r) => r.spec.rank === 0 && r.pts && r.pts.length >= 2);
  const footwayFootprint2 = buildRoadFootprintIndex(footwayOnlyRoads2, 0, false);

  const roadShared = {
    groundFootprint: footprint,
    footwayFootprint: footwayFootprint2,
    groundEndGrid: buildRawEndGrid(finalGroundEndpoints, 12),
    surfaceRoads,
    junctions: junctions.map((j) => ({
      x: j.x,
      z: j.z,
      y: j.y,
      maxRank: j.maxRank,
      maxW: j.maxW,
    })),
    crosswalkIndex,
    viaductFootprint,
    viaductCandidates,
    creekBridges,
    stage3Endpoints,
    queryStage3Approach,
    roadCleanupStats: cleanupStats,
    approachRuns,
    shoreCutPlanes,
    bridgeApproachMeshes: [],
    bridgeApproachParapetMeshes: [],
    roadEmbankmentMeshes: [],
    isUnderFengqingCover,
    isInWaterfrontLandmarkFrontage,
  };

  return {
    roadShared,
    crosswalks: placedCrosswalks,
    markingAudit: {
      stats: null,
      arrows: [],
      crosswalkBoxes: crosswalkIndex.items,
    },
    isOnAsphalt: (x, z, margin = 0.25) => footprint.isInsideAny(x, z, margin, 1),
    shoreFallbackEnds,
  };
}

/**
 * 从预烘焙的 roads-shared.lzg.gz 毫秒级恢复 100% 等价的 roadShared / crosswalks / isOnAsphalt（~60-90ms）
 */
export function reconstructRoadSharedFromBake(bakedShared) {
  const crossings = restoreRoadCrosswalks(bakedShared);
  if (!crossings) return null;

  const footprintRoads = (bakedShared.footprintRoads || []).map((r) => ({
    id: r.id,
    spec: { rank: r.rank },
    width: r.width,
    pts: r.pts,
  }));
  const footprint = buildRoadFootprintIndex(footprintRoads, 1, true);
  footprint?.releaseFastGrid?.();

  const elevProxyRoads = (bakedShared.elevatedProxyRoads || []).map((r) => ({
    id: r.id,
    spec: { rank: r.rank },
    width: r.width,
    pts: r.pts,
  }));
  const viaductFootprint = buildRoadFootprintIndex(elevProxyRoads, 1, false);

  const { crosswalks, crosswalkIndex } = crossings;
  const groundEndGrid = buildRawEndGrid(bakedShared.finalGroundEndpoints || [], 12);
  const approachRuns = Array.isArray(bakedShared.approachRuns) ? bakedShared.approachRuns : [];
  const shoreFallbackEnds = Array.isArray(bakedShared.shoreFallbackEnds) ? bakedShared.shoreFallbackEnds : [];
  const queryStage3Approach = createStage3ApproachQuery(approachRuns, shoreFallbackEnds);

  const footwayRoads = (bakedShared.footwayRoads || []).map((r) => ({
    id: r.id,
    spec: { rank: 0 },
    width: r.width,
    pts: r.pts,
  }));
  const footwayFootprint = buildRoadFootprintIndex(footwayRoads, 0, false);

  const roadShared = {
    groundFootprint: footprint,
    footwayFootprint,
    groundEndGrid,
    surfaceRoads: Array.isArray(bakedShared.surfaceRoads) ? bakedShared.surfaceRoads : [],
    junctions: Array.isArray(bakedShared.junctions) ? bakedShared.junctions : [],
    crosswalkIndex,
    viaductFootprint,
    viaductCandidates: Array.isArray(bakedShared.viaductCandidates) ? bakedShared.viaductCandidates : [],
    creekBridges: Array.isArray(bakedShared.creekBridges) ? bakedShared.creekBridges : [],
    stage3Endpoints: Array.isArray(bakedShared.stage3Endpoints) ? bakedShared.stage3Endpoints : [],
    queryStage3Approach,
    roadCleanupStats: bakedShared.roadCleanupStats || null,
    approachRuns,
    shoreCutPlanes: Array.isArray(bakedShared.shoreCutPlanes) ? bakedShared.shoreCutPlanes : [],
    bridgeApproachMeshes: [],
    bridgeApproachParapetMeshes: [],
    roadEmbankmentMeshes: [],
    isUnderFengqingCover,
    isInWaterfrontLandmarkFrontage,
  };

  return {
    roadShared,
    crosswalks,
    markingAudit: {
      stats: bakedShared.markingAuditStats || null,
      arrows: [],
      crosswalkBoxes: crosswalkIndex.items,
    },
    isOnAsphalt: (x, z, margin = 0.25) => footprint.isInsideAny(x, z, margin, 1),
  };
}

/**
 * 紧缩 DetailTiler 400m 分块网格（剔除共享父顶点缓冲中未引用的顶点，自动降级为 Uint16 索引，
 * 并执行 2 的幂次亚毫米量化：XZ 3.9mm / Y 0.48mm，零视觉差异、零 Z-fighting、gzip 压缩率提升 ~25%）
 */
function compactRoadTileObject(obj) {
  if (!obj) return null;
  if (obj.isInstancedMesh) {
    if (!obj.boundingBox && typeof obj.computeBoundingBox === 'function') obj.computeBoundingBox();
    if (!obj.boundingSphere && typeof obj.computeBoundingSphere === 'function') obj.computeBoundingSphere();
    return obj;
  }
  const g = obj.geometry;
  if (!g || !g.attributes || !g.attributes.position) return obj;

  if (obj.isLineSegments) {
    const posSrc = g.attributes.position.array;
    const newPos = new Float32Array(posSrc.length);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posSrc.length; i += 3) {
      const x = Math.round(posSrc[i] * 256) / 256;
      const y = Math.round(posSrc[i + 1] * 2048) / 2048;
      const z = Math.round(posSrc[i + 2] * 256) / 256;
      newPos[i] = x;
      newPos[i + 1] = y;
      newPos[i + 2] = z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const newGeo = new THREE.BufferGeometry();
    newGeo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
    if (Number.isFinite(minX)) {
      newGeo.boundingBox = new THREE.Box3(
        new THREE.Vector3(minX, minY, minZ),
        new THREE.Vector3(maxX, maxY, maxZ)
      );
      newGeo.boundingSphere = newGeo.boundingBox.getBoundingSphere(new THREE.Sphere());
    }
    const outLine = new THREE.LineSegments(newGeo, obj.material);
    outLine.name = obj.name;
    outLine.renderOrder = obj.renderOrder;
    outLine.matrixAutoUpdate = false;
    outLine.userData = { ...(obj.userData || {}) };
    return outLine;
  }

  const posAttr = g.attributes.position;
  const posArr = posAttr.array;
  const normAttr = g.attributes.normal || null;
  const normArr = normAttr ? normAttr.array : null;
  const normIsInt8 = normArr instanceof Int8Array;
  const uvAttr = g.attributes.uv || null;
  const uvArr = uvAttr ? uvAttr.array : null;
  const idxAttr = g.index || null;

  if (!idxAttr || !idxAttr.array) {
    return obj;
  }
  const srcIdx = idxAttr.array;
  const remap = new Map();
  let nextV = 0;
  const remappedIdx = new Uint32Array(srcIdx.length);
  for (let i = 0; i < srcIdx.length; i++) {
    const oldV = srcIdx[i];
    let nv = remap.get(oldV);
    if (nv === undefined) {
      nv = nextV++;
      remap.set(oldV, nv);
    }
    remappedIdx[i] = nv;
  }

  const newPos = new Float32Array(nextV * 3);
  const newNorm = normArr ? (normIsInt8 ? new Int8Array(nextV * 3) : new Float32Array(nextV * 3)) : null;
  const newUv = uvArr ? new Float32Array(nextV * 2) : null;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const [oldV, nv] of remap.entries()) {
    const o3 = oldV * 3;
    const n3 = nv * 3;
    const x = Math.round(posArr[o3] * 256) / 256;
    const y = Math.round(posArr[o3 + 1] * 2048) / 2048;
    const z = Math.round(posArr[o3 + 2] * 256) / 256;
    newPos[n3] = x;
    newPos[n3 + 1] = y;
    newPos[n3 + 2] = z;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (newNorm) {
      newNorm[n3] = normArr[o3];
      newNorm[n3 + 1] = normArr[o3 + 1];
      newNorm[n3 + 2] = normArr[o3 + 2];
    }
    if (newUv) {
      const o2 = oldV * 2;
      const n2 = nv * 2;
      newUv[n2] = uvArr[o2];
      newUv[n2 + 1] = uvArr[o2 + 1];
    }
  }

  const finalIdx = nextV <= 65535 ? new Uint16Array(remappedIdx) : remappedIdx;
  const newGeo = new THREE.BufferGeometry();
  newGeo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  if (newNorm) {
    newGeo.setAttribute(
      'normal',
      normIsInt8 ? new THREE.Int8BufferAttribute(newNorm, 3, true) : new THREE.BufferAttribute(newNorm, 3)
    );
  }
  if (newUv) {
    newGeo.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
  }
  newGeo.setIndex(new THREE.BufferAttribute(finalIdx, 1));
  if (Number.isFinite(minX)) {
    newGeo.boundingBox = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX, maxY, maxZ)
    );
    newGeo.boundingSphere = newGeo.boundingBox.getBoundingSphere(new THREE.Sphere());
  }

  const outMesh = new THREE.Mesh(newGeo, obj.material);
  outMesh.name = obj.name;
  outMesh.castShadow = obj.castShadow;
  outMesh.receiveShadow = obj.receiveShadow;
  outMesh.renderOrder = obj.renderOrder;
  outMesh.position.copy(obj.position);
  outMesh.quaternion.copy(obj.quaternion);
  outMesh.scale.copy(obj.scale);
  outMesh.updateMatrix();
  outMesh.matrixAutoUpdate = false;
  outMesh.raycast = obj.raycast;
  outMesh.userData = { ...(obj.userData || {}) };
  if (newGeo.boundingBox) outMesh.userData.worldBox = newGeo.boundingBox.clone();
  return outMesh;
}

const ROAD_CORE_BASE_NAMES = new Set([
  'BridgeHeadApproachesDeck',
  'BridgeHeadApproachesSidewalk',
  'BridgeHeadApproachParapets',
  'RoadEmbankmentWalls',
  'PedestrianFootways',
  'WuxingGreyGraniteBands',
  'WuxingPedestrianStone',
  'WuxingPavingBands',
  'GuardrailPostsInstanced',
  'GuardrailBarsInstanced',
  'StreetLampPolesInstanced',
  'StreetLampArmsInstanced',
  'StreetLampHeadsInstanced',
  'DrainageGratesFallback',
]);

const ROAD_UPGRADE_GROUP_KEY_LIST = [
  ['coreAxis', 'CoreAxisRoadUpgradeGroup'],
  ['hedong', 'HedongAxisRoadUpgradeGroup'],
  ['liunan', 'LiunanRoadUpgradeGroup'],
  ['liubei', 'LiubeiRoadUpgradeGroup'],
  ['yufeng', 'YufengRoadUpgradeGroup'],
];

/**
 * 离线烘焙全城路网二进制分块（供 scripts/bake-world-chunks.mjs 调用）：
 * - `${tierKey}/roads-core.lzg.gz`：全城跨江引桥、路基挡墙、步行道、护栏、路灯（Frame-0 全城 100% 物理与障碍一致）
 * - `${tierKey}/RoadTile_tx_tz.lzg.gz`：800m 空间流式瓦片（含 400m 紧缩分块主次干道、人行道、标线、雨水箅与桌面路缘/折痕线）
 * - `roads-shared.lzg.gz`：精确拓扑快照（含 surfaceRoads / groundFootprint / viaductFootprint / crosswalks / approachRuns / shoreCutPlanes）
 */
export function bakeRoadChunks(
  geometryData,
  mapCtx,
  materialLib,
  { qualityTier = 'high', mobileLite = false, materialKeyMap = null, includeShared = true } = {}
) {
  const isMob = typeof mobileLite === 'boolean' ? mobileLite : qualityTier === 'mobile';
  const tierKey = isMob ? 'mobile' : 'desktop';
  const matKeyMap = materialKeyMap || tagMaterialsForBake(materialLib);
  const signature = computeRoadGeometrySignature(geometryData);

  const group = createRoadNetworkLayer(geometryData, mapCtx, materialLib, {
    qualityTier: isMob ? 'mobile' : 'high',
    mobileLite: isMob,
    _collectBakeMeta: Boolean(includeShared),
  });

  // 抓取 5 大片区精雕道路升级的真实世界包围盒，供运行时按需/后台水合使用
  const upgradeZones = [];
  for (let i = 0; i < ROAD_UPGRADE_GROUP_KEY_LIST.length; i++) {
    const [zKey, gName] = ROAD_UPGRADE_GROUP_KEY_LIST[i];
    const ug = group.getObjectByName(gName);
    const b = ug?.userData?.zoneCullBounds || null;
    if (b && Number.isFinite(b.minX) && Number.isFinite(b.maxX)) {
      upgradeZones.push({
        key: zKey,
        groupName: gName,
        bounds: { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ },
      });
    } else if (ug) {
      ug.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(ug);
      if (!box.isEmpty()) {
        upgradeZones.push({
          key: zKey,
          groupName: gName,
          bounds: {
            minX: Math.floor(box.min.x),
            maxX: Math.ceil(box.max.x),
            minZ: Math.floor(box.min.z),
            maxZ: Math.ceil(box.max.z),
          },
        });
      }
    }
  }

  const coreObjects = [];
  const tileSize = 800;
  const invTile = 1 / tileSize;
  const tileBuckets = new Map();

  const pushToTileBucket = (obj, parentPath = '') => {
    const bb =
      obj.userData?.worldBox ||
      (obj.isInstancedMesh ? obj.boundingBox : obj.geometry?.boundingBox) ||
      null;
    const cx = bb ? (bb.min.x + bb.max.x) * 0.5 : 0;
    const cz = bb ? (bb.min.z + bb.max.z) * 0.5 : 0;
    const tx = Math.floor(cx * invTile);
    const tz = Math.floor(cz * invTile);
    const key = `${tx}_${tz}`;
    let bk = tileBuckets.get(key);
    if (!bk) {
      bk = {
        key,
        tx,
        tz,
        items: [],
        minX: Infinity,
        minZ: Infinity,
        maxX: -Infinity,
        maxZ: -Infinity,
      };
      tileBuckets.set(key, bk);
    }
    bk.items.push({ obj, parentPath });
    if (bb) {
      if (bb.min.x < bk.minX) bk.minX = bb.min.x;
      if (bb.max.x > bk.maxX) bk.maxX = bb.max.x;
      if (bb.min.z < bk.minZ) bk.minZ = bb.min.z;
      if (bb.max.z > bk.maxZ) bk.maxZ = bb.max.z;
    }
  };

  for (const child of [...group.children]) {
    if (!child) continue;
    const cname = child.name || '';
    // 5 大片区 *RoadUpgradeGroup 含实景中文龙门架 CanvasTexture 标牌与树冠材质，运行时轻量按需/后台水合，不进二进制大包
    if (/RoadUpgradeGroup$/.test(cname)) continue;

    if (cname === 'RoadCurbCreaseLines' && Array.isArray(child.children)) {
      for (let k = 0; k < child.children.length; k++) {
        const lineObj = child.children[k];
        if (!lineObj || !lineObj.isLineSegments || !lineObj.geometry) continue;
        const compacted = compactRoadTileObject(lineObj);
        if (compacted) pushToTileBucket(compacted, 'RoadCurbCreaseLines');
      }
      continue;
    }

    if (!child.isMesh) continue;
    const isCore = ROAD_CORE_BASE_NAMES.has(cname);
    const isMarking = cname.startsWith('RoadMarkings');
    const tiled = child.isInstancedMesh
      ? splitInstancedIntoTiles(child, 400)
      : splitMeshIntoTiles(child, 400);

    for (let k = 0; k < tiled.length; k++) {
      const t = tiled[k];
      if (!t) continue;
      if (!t.userData) t.userData = {};
      if (!t.userData.tileOf) t.userData.tileOf = cname;
      if (isMarking) t.userData.skipAnimeOutline = true;
      const compacted = compactRoadTileObject(t);
      if (!compacted) continue;
      if (isCore) {
        coreObjects.push(compacted);
      } else {
        pushToTileBucket(compacted, '');
      }
    }
  }

  const files = [];
  const coreFile = `${tierKey}/roads-core.lzg.gz`;
  const coreBytes = encodeLzgMeshes(
    coreObjects,
    { kind: 'roads-core', tier: tierKey, signature },
    { materialKeyMap: matKeyMap, materialLib, preserveParentPath: false }
  );
  files.push({
    relPath: coreFile,
    bytes: coreBytes,
    meta: { kind: 'roads-core', tier: tierKey, meshCount: coreObjects.length },
  });

  const manifestTiles = [];
  let totalTileRawBytes = 0;
  let totalTileMeshes = 0;
  const sortedBuckets = [...tileBuckets.values()].sort((a, b) => a.tx - b.tx || a.tz - b.tz);
  for (let i = 0; i < sortedBuckets.length; i++) {
    const bk = sortedBuckets[i];
    const relPath = `${tierKey}/RoadTile_${bk.tx}_${bk.tz}.lzg.gz`;
    const bytes = encodeLzgMeshes(
      bk.items,
      { kind: 'road-tile', tier: tierKey, tx: bk.tx, tz: bk.tz },
      { materialKeyMap: matKeyMap, materialLib, preserveParentPath: true }
    );
    files.push({
      relPath,
      bytes,
      meta: { kind: 'road-tile', tier: tierKey, tx: bk.tx, tz: bk.tz, meshCount: bk.items.length },
    });
    const minX = Number.isFinite(bk.minX) ? Math.round(bk.minX * 10) / 10 : bk.tx * tileSize;
    const maxX = Number.isFinite(bk.maxX) ? Math.round(bk.maxX * 10) / 10 : (bk.tx + 1) * tileSize;
    const minZ = Number.isFinite(bk.minZ) ? Math.round(bk.minZ * 10) / 10 : bk.tz * tileSize;
    const maxZ = Number.isFinite(bk.maxZ) ? Math.round(bk.maxZ * 10) / 10 : (bk.tz + 1) * tileSize;
    manifestTiles.push({
      key: bk.key,
      tx: bk.tx,
      tz: bk.tz,
      file: relPath,
      cx: Math.round((minX + maxX) * 5) / 10,
      cz: Math.round((minZ + maxZ) * 5) / 10,
      minX,
      minZ,
      maxX,
      maxZ,
      meshCount: bk.items.length,
      rawBytes: bytes.byteLength,
    });
    totalTileRawBytes += bytes.byteLength;
    totalTileMeshes += bk.items.length;
  }

  const sharedFile = 'roads-shared.lzg.gz';
  if (includeShared && group.userData._bakeSharedMeta) {
    const rs = group.userData.roadShared;
    const bm = group.userData._bakeSharedMeta;
    const r2 = (v) => Math.round(v * 100) / 100;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const sharedPayload = {
      surfaceRoads: (rs.surfaceRoads || []).map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        rank: r.rank,
        width: r2(r.width),
        curbW: r3(r.curbW),
        curbH: r3(r.curbH),
        sidewalkW: r2(r.sidewalkW),
        hasSidewalk: r.hasSidewalk,
        deckLift: r3(r.deckLift),
        points: (r.points || []).map((p) => [r2(p[0]), r2(p[1])]),
        yDeck: Array.isArray(r.yDeck) ? r.yDeck.map(r3) : null,
        nx: Array.isArray(r.nx) ? r.nx.map(r3) : null,
        nz: Array.isArray(r.nz) ? r.nz.map(r3) : null,
      })),
      footprintRoads: bm.footprintRoads,
      elevatedProxyRoads: bm.elevatedProxyRoads,
      finalGroundEndpoints: bm.finalGroundEndpoints,
      shoreFallbackEnds: bm.shoreFallbackEnds,
      junctions: (rs.junctions || []).map((j) => ({
        x: r2(j.x),
        z: r2(j.z),
        y: r3(j.y),
        maxRank: j.maxRank,
        maxW: r2(j.maxW),
      })),
      ...packRoadCrosswalks(group.userData.crosswalks, rs.crosswalkIndex),
      viaductCandidates: rs.viaductCandidates || [],
      creekBridges: rs.creekBridges || [],
      stage3Endpoints: rs.stage3Endpoints || [],
      approachRuns: (rs.approachRuns || []).map((run) => ({
        ...run,
        pts: (run.pts || []).map((p) => [r2(p[0]), r2(p[1])]),
        yArr: Array.isArray(run.yArr) ? run.yArr.map(r3) : run.yArr,
        clearArr: Array.isArray(run.clearArr) ? run.clearArr.map(r3) : run.clearArr,
        leftEdgeW: Array.isArray(run.leftEdgeW) ? run.leftEdgeW.map(r2) : run.leftEdgeW,
        rightEdgeW: Array.isArray(run.rightEdgeW) ? run.rightEdgeW.map(r2) : run.rightEdgeW,
      })),
      shoreCutPlanes: rs.shoreCutPlanes || [],
      roadCleanupStats: rs.roadCleanupStats || null,
      markingAuditStats: group.userData.markingAudit?.stats || null,
    };
    const sharedBytes = encodeLzgMeshes([], {
      kind: 'roads-shared',
      signature,
      shared: sharedPayload,
    });
    files.push({
      relPath: sharedFile,
      bytes: sharedBytes,
      meta: { kind: 'roads-shared', surfaceRoadCount: sharedPayload.surfaceRoads.length },
    });
  }

  return {
    tierKey,
    signature,
    sharedFile,
    files,
    manifestTier: {
      coreFile,
      tileSize,
      tiles: manifestTiles,
      upgradeZones,
      stats: {
        coreMeshes: coreObjects.length,
        coreRawBytes: coreBytes.byteLength,
        tileCount: manifestTiles.length,
        tileMeshes: totalTileMeshes,
        tileRawBytes: totalTileRawBytes,
      },
    },
  };
}
