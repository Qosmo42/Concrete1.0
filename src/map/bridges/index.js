import * as THREE from 'three';
import { isInsidePlinth } from '../MapBounds.js';
import { createWenhuiBridge } from './WenhuiBridge.js';
import { createLiujiangBridge } from './LiujiangBridge.js';
import { createBaishaBridge } from './BaishaBridge.js';
import { createLiujiangRailBridge } from './LiujiangRailBridge.js';
import { createWenchangBridge } from './WenchangBridge.js';
import { createHongguangBridge } from './HongguangBridge.js';
import { createHuxiBridge } from './HuxiBridge.js';
import { createHudongBridge } from './HudongBridge.js';
import { createGuangyaBridge } from './GuangyaBridge.js';

/**
 * Stage 3 百里柳江 9 座独立精雕跨江大桥总装配层（独立 ES Module + 9 座独立 THREE.Group）
 * - 每座桥梁根据 `geometryData.roads` + `mapCtx.isInRiver` + Stage-1 `roadShared.queryStage3Approach`
 *   实时动态解析两岸江岸交点、双幅总宽、斜交错位延展与精确引道标高（startY / endY），
 *   确保未来底层微调时仍保持 0mm 缝隙、0mm 台阶严丝合缝咬合。
 * - 9 座大桥均作为完全独立的命名子 THREE.Group 挂载，方便后续单独精修、隐藏或替换。
 */

const ROAD_BRIDGE_REGISTRY = [
  {
    name: 'WenhuiBridge',
    label: '文惠桥',
    factory: createWenhuiBridge,
    defaults: {
      startPt: [114.58, 294.07],
      endPt: [218.65, 740.40],
      startY: 4.176,
      endY: 4.176,
      totalAsphaltW: 23.36,
      extendStart: 5.5,
      extendEnd: 5.5,
    },
    minExtend: 5.5,
  },
  {
    name: 'LiujiangBridge',
    label: '柳江大桥',
    factory: createLiujiangBridge,
    defaults: {
      startPt: [-590.38, 529.24],
      endPt: [-601.91, 785.62],
      startY: 4.176,
      endY: 4.176,
      totalAsphaltW: 17.80,
      extendStart: 3.5,
      extendEnd: 3.5,
    },
    minExtend: 3.5,
  },
  {
    name: 'BaishaBridge',
    label: '白沙大桥',
    factory: createBaishaBridge,
    defaults: {
      startPt: [281.98, -3851.63],
      endPt: [727.57, -3855.19],
      startY: 4.176,
      endY: 4.176,
      totalAsphaltW: 23.47,
      extendStart: 4.2,
      extendEnd: 4.2,
    },
    minExtend: 4.2,
  },
  {
    name: 'WenchangBridge',
    label: '文昌大桥',
    factory: createWenchangBridge,
    defaults: {
      startPt: [365.28, -908.20],
      endPt: [946.13, -958.94],
      startY: 4.188,
      endY: 4.188,
      totalAsphaltW: 23.52,
      extendStart: 4.5,
      extendEnd: 4.5,
    },
    minExtend: 4.5,
  },
  {
    name: 'HongguangBridge',
    label: '红光大桥',
    factory: createHongguangBridge,
    defaults: {
      startPt: [-1241.77, 87.44],
      endPt: [-1531.22, 429.62],
      startY: 4.176,
      endY: 6.125,
      totalAsphaltW: 16.11,
      extendStart: 5.5,
      extendEnd: 5.5,
    },
    minExtend: 5.5,
  },
  {
    name: 'HuxiBridge',
    label: '壶西大桥',
    factory: createHuxiBridge,
    defaults: {
      startPt: [-1784.86, -2476.87],
      endPt: [-1441.58, -2476.21],
      startY: 4.188,
      endY: 5.022,
      totalAsphaltW: 20.71,
      extendStart: 3.6,
      extendEnd: 4.2,
    },
    minExtend: 3.6,
  },
  {
    name: 'HudongBridge',
    label: '壶东大桥',
    factory: createHudongBridge,
    defaults: {
      startPt: [150.10, -2395.72],
      endPt: [632.33, -2407.01],
      startY: 4.188,
      endY: 4.188,
      totalAsphaltW: 21.30,
      extendStart: 3.6,
      extendEnd: 3.6,
    },
    minExtend: 3.6,
  },
  {
    name: 'GuangyaBridge',
    label: '广雅大桥',
    factory: createGuangyaBridge,
    exactEnvelope: true,
    defaults: {
      startPt: [-2001.10, -1050.15], // 西岸高架 #386/#671 外包络中心（outerW = 24.74m）
      endPt: [-1457.80, -1052.96],   // 东岸跨溪桥 #384/#661 外包络中心（outerW = 27.25m，彻底消除 +1.51m 偏心）
      startY: 4.176,
      endY: 4.176,
      totalAsphaltW: 23.90,
      startOuterW: 24.74,
      endOuterW: 27.25,
      sidewalkStart: 0,
      sidewalkEnd: 1.35,
      extendStart: 0,
      extendEnd: 0,
    },
    minExtend: 0,
  },
];

const RAIL_BRIDGE_CONFIG = {
  name: 'LiujiangRailBridge',
  label: '柳江铁桥',
  factory: createLiujiangRailBridge,
  defaults: {
    startPt: [-1974.7, -463.75],
    endPt: [-1362.6, -573.73],
    startY: 11.80,
    endY: 11.80,
    totalAsphaltW: 9.8,
    extendStart: 0,
    extendEnd: 0,
  },
};

function clampRoadWidth(rawW, kind) {
  const w = typeof rawW === 'number' && rawW > 1 ? rawW : 6.5;
  if (kind === 'motorway') return Math.max(9.5, Math.min(18, w));
  if (kind === 'primary') return Math.max(8.5, Math.min(20, w));
  if (kind === 'secondary') return Math.max(6.8, Math.min(14, w));
  if (kind === 'residential') return Math.max(4.4, Math.min(9.5, w));
  if (kind === 'service') return Math.max(3.4, Math.min(6.0, w));
  return Math.max(2.2, Math.min(4.0, w));
}

function simpleResample(path, maxStep = 3.0) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.1) continue;
    const steps = Math.max(1, Math.ceil(d / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function findShoreCrossing(dryPt, wetPt, mapCtx) {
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

/**
 * 扫描 geometryData.roads 中所有跨百里柳江主河道（湿长 > 45m）的车行桥段，
 * 使用与 RoadNetworkLayer.buildBridgeHeadApproaches 相同的 3.0m 重采样与 12 步二分找岸算法。
 */
function extractRiverCrossings(geometryData, mapCtx) {
  const roads = (geometryData && geometryData.roads) || [];
  const crossings = [];

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r || !r.bridge || !r.path || r.path.length < 2) continue;
    let anyIn = false;
    for (const [x, z] of r.path) {
      if (isInsidePlinth(x, z, 80)) {
        anyIn = true;
        break;
      }
    }
    if (!anyIn) continue;

    const pts = simpleResample(r.path, 3.0);
    // 找最长连续落水段作为跨江主跨
    let bestWetLen = 0;
    let bestStartIdx = -1;
    let bestEndIdx = -1;
    let curStart = -1;
    let curLen = 0;

    for (let k = 0; k < pts.length; k++) {
      const inRiv = mapCtx.isInRiver(pts[k][0], pts[k][1]);
      if (inRiv) {
        if (curStart < 0) {
          curStart = k;
          curLen = 0;
        } else {
          curLen += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        }
      } else if (curStart >= 0) {
        if (curLen > bestWetLen) {
          bestWetLen = curLen;
          bestStartIdx = curStart;
          bestEndIdx = k - 1;
        }
        curStart = -1;
        curLen = 0;
      }
    }
    if (curStart >= 0 && curLen > bestWetLen) {
      bestWetLen = curLen;
      bestStartIdx = curStart;
      bestEndIdx = pts.length - 1;
    }

    if (bestWetLen <= 45 || bestStartIdx < 0) continue;

    const shore0 =
      bestStartIdx > 0
        ? findShoreCrossing(pts[bestStartIdx - 1], pts[bestStartIdx], mapCtx)
        : pts[0];
    const shore1 =
      bestEndIdx + 1 < pts.length
        ? findShoreCrossing(pts[bestEndIdx + 1], pts[bestEndIdx], mapCtx)
        : pts[pts.length - 1];

    const dx = shore1[0] - shore0[0];
    const dz = shore1[1] - shore0[1];
    const spanLen = Math.hypot(dx, dz);
    if (spanLen < 45) continue;

    crossings.push({
      roadIndex: i,
      name: r.name || '',
      kind: r.kind || 'primary',
      width: clampRoadWidth(r.width, r.kind),
      shore0,
      shore1,
      midX: (shore0[0] + shore1[0]) * 0.5,
      midZ: (shore0[1] + shore1[1]) * 0.5,
      dirX: dx / spanLen,
      dirZ: dz / spanLen,
      spanLen,
    });
  }

  return crossings;
}

/**
 * 为单座道路跨江大桥从 Stage-1 `roadShared.shoreCutPlanes`（垂直桥台切面）+ 实测路网动态求解 0mm 误差对接规格。
 * - 当两岸均匹配到 Stage-1 垂直桥台切面时，直接将 `startPt`/`endPt` 落在切面中心并将 `extendStart = extendEnd = 0`，
 *   与 Stage-1 引道严丝合缝平齐对接（零重叠加宽闪面、零伸出护栏针刺、零双幅中缝空洞、零标高台阶）！
 * - 对广雅大桥等无陆地引道段（直接衔接高架/跨溪桥）的桥梁，同样用外缘居中 `startPt`/`endPt` + `extend = 0` 精确平齐对接。
 */
function resolveRoadBridgeDocking(entry, crossings, roadShared) {
  const def = entry.defaults;
  const defDx = def.endPt[0] - def.startPt[0];
  const defDz = def.endPt[1] - def.startPt[1];
  const defLen = Math.hypot(defDx, defDz) || 1;
  const defDirX = defDx / defLen;
  const defDirZ = defDz / defLen;
  const defMidX = (def.startPt[0] + def.endPt[0]) * 0.5;
  const defMidZ = (def.startPt[1] + def.endPt[1]) * 0.5;

  // 优先匹配 Stage-1 `roadShared.shoreCutPlanes` 精确垂直桥台切面
  const cutPlanes = (roadShared && roadShared.shoreCutPlanes) || [];
  function findCutPlaneNear(targetPt, expectedRiverDirX, expectedRiverDirZ) {
    let best = null;
    let bestD = 32.0;
    for (const cp of cutPlanes) {
      const d = Math.hypot(cp.center[0] - targetPt[0], cp.center[1] - targetPt[1]);
      if (d >= bestD) continue;
      const dot = cp.axisToRiver[0] * expectedRiverDirX + cp.axisToRiver[1] * expectedRiverDirZ;
      if (dot < 0.80) continue;
      bestD = d;
      best = cp;
    }
    return best;
  }

  const planeA = findCutPlaneNear(def.startPt, defDirX, defDirZ);
  const planeB = findCutPlaneNear(def.endPt, -defDirX, -defDirZ);

  if (planeA && planeB) {
    const asphaltW = Number(((planeA.asphaltW + planeB.asphaltW) * 0.5).toFixed(3));
    const startOuterW = Number((planeA.outerW ?? (planeA.asphaltW + 0.90)).toFixed(3));
    const endOuterW = Number((planeB.outerW ?? (planeB.asphaltW + 0.90)).toFixed(3));
    return {
      startPt: [planeA.center[0], planeA.center[1]],
      endPt: [planeB.center[0], planeB.center[1]],
      startY: planeA.y,
      endY: planeB.y,
      totalAsphaltW: asphaltW,
      startOuterW,
      endOuterW,
      sidewalkStart: 0,
      sidewalkEnd: 0,
      extendStart: 0,
      extendEnd: 0,
      dynamicMatched: 2,
      cutPlaneDocked: true,
    };
  }

  // 实测外包络精准对接路径（广雅大桥：西接 Stage-1 高架 #386/#671，东接 Stage-1 跨溪桥 #384/#661）
  if (entry.exactEnvelope) {
    const query = roadShared && typeof roadShared.queryStage3Approach === 'function'
      ? roadShared.queryStage3Approach
      : null;
    const qA = query ? query(def.startPt[0], def.startPt[1], 18) : null;
    const qB = query ? query(def.endPt[0], def.endPt[1], 18) : null;
    return {
      startPt: [def.startPt[0], def.startPt[1]],
      endPt: [def.endPt[0], def.endPt[1]],
      startY: Number((qA && Number.isFinite(qA.y) ? qA.y : def.startY).toFixed(4)),
      endY: Number((qB && Number.isFinite(qB.y) ? qB.y : def.endY).toFixed(4)),
      totalAsphaltW: def.totalAsphaltW,
      startOuterW: def.startOuterW,
      endOuterW: def.endOuterW,
      sidewalkStart: def.sidewalkStart ?? 0,
      sidewalkEnd: def.sidewalkEnd ?? 0,
      extendStart: 0,
      extendEnd: 0,
      dynamicMatched: 2,
      cutPlaneDocked: true,
    };
  }

  // 回退路径（如广雅大桥：两岸直接对接 Stage-1 高架与跨溪桥，无 landRuns）
  const matched = [];
  for (const c of crossings) {
    const midDist = Math.hypot(c.midX - defMidX, c.midZ - defMidZ);
    if (midDist > 60) continue;
    const align = Math.abs(c.dirX * defDirX + c.dirZ * defDirZ);
    if (align < 0.85) continue;

    const d0ToStart = Math.hypot(c.shore0[0] - def.startPt[0], c.shore0[1] - def.startPt[1]);
    const d1ToStart = Math.hypot(c.shore1[0] - def.startPt[0], c.shore1[1] - def.startPt[1]);
    const aPt = d0ToStart <= d1ToStart ? c.shore0 : c.shore1;
    const bPt = d0ToStart <= d1ToStart ? c.shore1 : c.shore0;
    matched.push({ aPt, bPt, width: c.width, roadIndex: c.roadIndex });
  }

  if (matched.length === 0) {
    return { ...def, extendStart: 0, extendEnd: 0, dynamicMatched: 0, cutPlaneDocked: false };
  }

  let sumAx = 0, sumAz = 0, sumBx = 0, sumBz = 0;
  for (const m of matched) {
    sumAx += m.aPt[0];
    sumAz += m.aPt[1];
    sumBx += m.bPt[0];
    sumBz += m.bPt[1];
  }
  const n = matched.length;
  let startPt = [sumAx / n, sumAz / n];
  let endPt = [sumBx / n, sumBz / n];

  const dx = endPt[0] - startPt[0];
  const dz = endPt[1] - startPt[1];
  const spanLen = Math.hypot(dx, dz) || 1;
  const dirX = dx / spanLen;
  const dirZ = dz / spanLen;
  const rightX = -dirZ;
  const rightZ = dirX;

  let minEdgeT = Infinity;
  let maxEdgeT = -Infinity;
  for (const m of matched) {
    const midX = (m.aPt[0] + m.bPt[0]) * 0.5;
    const midZ = (m.aPt[1] + m.bPt[1]) * 0.5;
    const relMidX = midX - (startPt[0] + endPt[0]) * 0.5;
    const relMidZ = midZ - (startPt[1] + endPt[1]) * 0.5;
    const tCenter = relMidX * rightX + relMidZ * rightZ;
    const halfW = m.width * 0.5;
    if (tCenter - halfW < minEdgeT) minEdgeT = tCenter - halfW;
    if (tCenter + halfW > maxEdgeT) maxEdgeT = tCenter + halfW;
  }

  // 外缘对称居中修正（处理非对称双幅宽度）
  if (Number.isFinite(minEdgeT) && Number.isFinite(maxEdgeT) && maxEdgeT > minEdgeT) {
    const tShift = (minEdgeT + maxEdgeT) * 0.5;
    startPt = [startPt[0] + rightX * tShift, startPt[1] + rightZ * tShift];
    endPt = [endPt[0] + rightX * tShift, endPt[1] + rightZ * tShift];
  }

  const computedTotalW =
    Number.isFinite(minEdgeT) && Number.isFinite(maxEdgeT) && maxEdgeT > minEdgeT
      ? maxEdgeT - minEdgeT
      : def.totalAsphaltW;

  const query = roadShared && typeof roadShared.queryStage3Approach === 'function'
    ? roadShared.queryStage3Approach
    : null;

  let startY = planeA ? planeA.y : def.startY;
  let endY = planeB ? planeB.y : def.endY;
  if (query && (!planeA || !planeB)) {
    let sumYA = 0, cntYA = 0;
    let sumYB = 0, cntYB = 0;
    for (const m of matched) {
      const qA = query(m.aPt[0], m.aPt[1], 18);
      if (qA && Number.isFinite(qA.y)) {
        sumYA += qA.y;
        cntYA++;
      }
      const qB = query(m.bPt[0], m.bPt[1], 18);
      if (qB && Number.isFinite(qB.y)) {
        sumYB += qB.y;
        cntYB++;
      }
    }
    if (!planeA && cntYA > 0) startY = sumYA / cntYA;
    if (!planeB && cntYB > 0) endY = sumYB / cntYB;
  }

  if (planeA) startPt = [planeA.center[0], planeA.center[1]];
  if (planeB) endPt = [planeB.center[0], planeB.center[1]];

  return {
    startPt: [Number(startPt[0].toFixed(3)), Number(startPt[1].toFixed(3))],
    endPt: [Number(endPt[0].toFixed(3)), Number(endPt[1].toFixed(3))],
    startY: Number(startY.toFixed(4)),
    endY: Number(endY.toFixed(4)),
    totalAsphaltW: Number(computedTotalW.toFixed(3)),
    extendStart: 0,
    extendEnd: 0,
    dynamicMatched: matched.length,
    cutPlaneDocked: Boolean(planeA || planeB),
  };
}

function resolveRailBridgeDocking(mapCtx) {
  const def = RAIL_BRIDGE_CONFIG.defaults;
  // 校验两端滨江道路高程，确保净空远超 5.5m（标准轨面 +11.80m，梁底净空 ~12.6m）
  let deckY = def.startY;
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const hWestRd = mapCtx.sampleHeight(-1947.1, -468.7);
    const hEastRd = mapCtx.sampleHeight(-1396.0, -567.7);
    const minSafeY = Math.max(hWestRd, hEastRd) + 9.0;
    if (Number.isFinite(minSafeY) && minSafeY > deckY) {
      deckY = Number(minSafeY.toFixed(2));
    }
  }
  return {
    ...def,
    startY: deckY,
    endY: deckY,
    dynamicMatched: 1,
  };
}

function measureBridgeGroup(bridgeGroup, label, docking) {
  let triangles = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let nanVertices = 0;
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();

  bridgeGroup.updateMatrixWorld(true);
  bridgeGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;
    const count = obj.isInstancedMesh ? obj.count : 1;
    const idx = obj.geometry.getIndex();
    const triPerInst = idx ? idx.count / 3 : pos.count / 3;
    triangles += Math.round(triPerInst * count);
    if (obj.isInstancedMesh) instancedMeshes++;
    else meshes++;

    // 抽检顶点有限性（零 NaN 保证）
    const arr = pos.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        nanVertices++;
        break;
      }
    }

    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (obj.isInstancedMesh) {
      if (obj.boundingBox) {
        tmpBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(tmpBox);
      } else if (typeof obj.computeBoundingBox === 'function') {
        obj.computeBoundingBox();
        if (obj.boundingBox) {
          tmpBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
          box.union(tmpBox);
        }
      }
    } else if (obj.geometry.boundingBox) {
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      box.union(tmpBox);
    }
  });

  const dx = docking.endPt[0] - docking.startPt[0];
  const dz = docking.endPt[1] - docking.startPt[1];
  const spanLen = Number(Math.hypot(dx, dz).toFixed(2));

  return {
    name: bridgeGroup.name,
    label,
    spanLen,
    startY: docking.startY,
    endY: docking.endY,
    totalAsphaltW: docking.totalAsphaltW,
    triangles,
    meshes,
    instancedMeshes,
    nanVertices,
    minY: box.isEmpty() ? null : Number(box.min.y.toFixed(2)),
    maxY: box.isEmpty() ? null : Number(box.max.y.toFixed(2)),
  };
}

/**
 * 构建并装配全部 9 座完全独立的百里柳江跨江大桥。
 * @returns {THREE.Group} `'CrossRiverBridgesLayer'`，包含 9 个独立命名子 Group
 */
export function createCrossRiverBridgesLayer(geometryData, mapCtx, roadShared, materialLib) {
  const layerGroup = new THREE.Group();
  layerGroup.name = 'CrossRiverBridgesLayer';

  const crossings = extractRiverCrossings(geometryData, mapCtx);
  const bridgeGroups = {};
  const dockings = {};
  const bridgeStats = [];

  // 1. 构建 8 座城市道路跨江大桥（按既定顺序装配，每座独立 Group）
  const orderedSpecs = [
    ROAD_BRIDGE_REGISTRY[0], // WenhuiBridge
    ROAD_BRIDGE_REGISTRY[1], // LiujiangBridge
    ROAD_BRIDGE_REGISTRY[2], // BaishaBridge
    null,                    // LiujiangRailBridge (inserted right after BaishaBridge)
    ROAD_BRIDGE_REGISTRY[3], // WenchangBridge
    ROAD_BRIDGE_REGISTRY[4], // HongguangBridge
    ROAD_BRIDGE_REGISTRY[5], // HuxiBridge
    ROAD_BRIDGE_REGISTRY[6], // HudongBridge
    ROAD_BRIDGE_REGISTRY[7], // GuangyaBridge
  ];

  let totalTriangles = 0;
  let totalMeshes = 0;
  let totalInstancedMeshes = 0;
  let totalNanVertices = 0;

  for (const entry of orderedSpecs) {
    let name;
    let label;
    let docking;
    let bridgeGroup;

    if (entry === null) {
      name = RAIL_BRIDGE_CONFIG.name;
      label = RAIL_BRIDGE_CONFIG.label;
      docking = resolveRailBridgeDocking(mapCtx);
      bridgeGroup = RAIL_BRIDGE_CONFIG.factory(docking, mapCtx, materialLib);
    } else {
      name = entry.name;
      label = entry.label;
      docking = resolveRoadBridgeDocking(entry, crossings, roadShared);
      bridgeGroup = entry.factory(docking, mapCtx, materialLib);
    }

    bridgeGroup.name = name;
    bridgeGroup.userData.docking = docking;
    layerGroup.add(bridgeGroup);
    bridgeGroups[name] = bridgeGroup;
    dockings[name] = docking;

    const st = measureBridgeGroup(bridgeGroup, label, docking);
    bridgeStats.push(st);
    totalTriangles += st.triangles;
    totalMeshes += st.meshes;
    totalInstancedMeshes += st.instancedMeshes;
    totalNanVertices += st.nanVertices;
  }

  layerGroup.userData.bridges = bridgeGroups;
  layerGroup.userData.dockings = dockings;
  layerGroup.userData.stats = {
    count: bridgeStats.length,
    totalTriangles,
    totalMeshes,
    totalInstancedMeshes,
    totalNanVertices,
    bridges: bridgeStats,
  };

  return layerGroup;
}
