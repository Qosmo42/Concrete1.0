import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  getBridgeMaterial,
  GeometryCollector,
  makeCutwaterPolygon,
  makeChamferedRectPolygon,
  buildCablesInstanced,
  buildStrutsInstanced,
  buildBridgeDeck,
  buildShoreAbutmentPylons,
} from './BridgeKit.js';

/**
 * 文昌大桥（WenchangBridge）— 柳州城市中轴线现代变截面预应力连续箱梁桥（独立 ES Module + 独立 THREE.Group）
 * 建筑特征与桥头严丝合缝对齐：
 * - 桥头/桥尾外缘严格按 startOuterW/endOuterW 线性变宽对齐两岸引道外缘（±0.00m 零错台），
 *   人行道内嵌于马路外宽内并在两岸 14m 平顺收分至 0m，纯白饰带直挂箱梁外腹板（零外凸）！
 * - 6 座水中破冰墩构成 5 跨宏阔【深抛物线变截面连续箱梁】（墩顶深 6.0m -> 跨中纤薄 1.65m，+2.6m 起拱）
 * - 依据友谊路至文昌路航拍和正射影像，主跨两侧为连续直线桥缘，人行道内侧各设一条非机动车道。
 */

const WENCHANG_DEFAULTS = {
  startPt: [365.28, -908.20], // West bank
  endPt: [946.13, -958.94],   // East bank
  startY: 4.188,
  endY: 4.188,
  totalAsphaltW: 23.52,
  startOuterW: 24.90,
  endOuterW: 23.89,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
};

export function createWenchangBridge(docking, mapCtx, materialLib) {
  const d = normalizeDocking(docking, WENCHANG_DEFAULTS);
  const frame = makeBridgeFrame(d.startPt, d.endPt, {
    startY: d.startY,
    endY: d.endY,
    camber: 2.60,
  });

  const group = new THREE.Group();
  group.name = 'WenchangBridge';

  const L = frame.length;
  const parapetWidth = 0.45;
  const sidewalkWidth = 2.05;
  const curbHeight = 0.24;
  const parapetBaseH = 0.44; // 0.24 + 0.44 = 0.68m，与 Stage-1 及 BridgeKit 护栏顶面齐平
  const railingTopH = 1.15;
  const deckOverlapLift = 0.002;

  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: d.startOuterW,
    endOuterW: d.endOuterW,
    parapetWidth,
    sidewalkWidth,
    sidewalkStart: d.sidewalkStart,
    sidewalkEnd: d.sidewalkEnd,
    sidewalkTaperLen: 24,
    midOuterW: 29.5,
  });
  const { halfTotalAt } = widthProfile;

  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const whiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');

  // 6 座水中桥墩（5 跨宽阔抛物线变截面主航道连续箱梁）
  const pierFractions = [0.09, 0.255, 0.415, 0.58, 0.74, 0.905];
  const pierStations = pierFractions.map((u) => L * u);
  // 深抛物线变截面箱梁深度函数（墩顶深 6.0m -> 跨中纤薄 1.65m）
  function girderDepthFn(s) {
    if (s <= 0 || s >= L) return 2.15;
    let best = 1.65;
    for (let i = 0; i < pierStations.length; i++) {
      const ps = pierStations[i];
      const halfInfluence = i === 0 || i === pierStations.length - 1 ? 36 : 48;
      const dist = Math.abs(s - ps);
      if (dist < halfInfluence) {
        const f = 1 - dist / halfInfluence;
        const peak = i === 0 || i === pierStations.length - 1 ? 4.35 : 6.0;
        best = Math.max(best, 1.65 + (peak - 1.65) * f * f);
      }
    }
    return best;
  }

  // 1. 线性变宽连续箱梁主桥面（纯白 fasciaMaterial 严格齐平 <= halfTotalAt(s)，0mm 外凸！）
  const deck = buildBridgeDeck(frame, materialLib, {
    name: 'WenchangDeck',
    widthProfile,
    medianWidth: 0,
    cycleLaneWidth: 2.15,
    curbHeight,
    parapetBaseH,
    railingTopH,
    deckOverlapLift,
    girderDepthFn,
    soffitWidth: widthProfile.midOuterW * 0.58,
    wingEdgeThickness: 0.56,
    fasciaMaterial: whiteMat,
    segments: Math.ceil(L / 4.0),
    extendStart: d.extendStart,
    extendEnd: d.extendEnd,
    lamps: false,
  });
  group.add(deck);

  const concreteCol = new GeometryCollector();
  const pierCol = new GeometryCollector();
  const lampPoles = [];
  const lampHeads = [];

  // 2. 翼缘底部节奏悬臂斜肋（严格内收于 halfTotalAt(s) - 0.35 以内）
  const ribSpacing = 12.0;
  const ribCount = Math.floor((L - 20) / ribSpacing);
  for (let i = 0; i <= ribCount; i++) {
    const s = 10 + (i * (L - 20)) / Math.max(1, ribCount);
    const ht = halfTotalAt(s);
    const soffitHalfW = Math.max(3.6, ht * 0.58);
    const y = frame.deckY(s) + deckOverlapLift;
    const depth = girderDepthFn(s);
    const ribHalfS = 0.22;
    for (const side of [-1, 1]) {
      const tIn = side * (soffitHalfW + 0.30);
      const tOut = side * (ht - 0.35);
      const yTop = y - 0.52;
      const yBotIn = y - Math.min(depth * 0.68, 2.25);
      const yBotOut = y - 0.80;

      const a0 = frame.toWorld(s - ribHalfS, tIn, yTop);
      const b0 = frame.toWorld(s - ribHalfS, tOut, yTop);
      const c0 = frame.toWorld(s - ribHalfS, tOut, yBotOut);
      const d0 = frame.toWorld(s - ribHalfS, tIn, yBotIn);

      const a1 = frame.toWorld(s + ribHalfS, tIn, yTop);
      const b1 = frame.toWorld(s + ribHalfS, tOut, yTop);
      const c1 = frame.toWorld(s + ribHalfS, tOut, yBotOut);
      const d1 = frame.toWorld(s + ribHalfS, tIn, yBotIn);

      concreteCol.pushQuadOriented(a0, b0, c0, d0, -frame.dirX, 0, -frame.dirZ);
      concreteCol.pushQuadOriented(a1, d1, c1, b1, frame.dirX, 0, frame.dirZ);
      concreteCol.pushDownQuad(d0, c0, c1, d1);
      concreteCol.pushQuadOriented(b0, b1, c1, c0, side * frame.rightX, 0, side * frame.rightZ);
    }
  }

  // 3. 6 座水中主墩（参数化适配 halfTotalAt(ps)，严格深埋至 y = -12.5m）
  for (let pIdx = 0; pIdx < pierStations.length; pIdx++) {
    const ps = pierStations[pIdx];
    const isEndPier = pIdx === 0 || pIdx === pierStations.length - 1;
    const ht = halfTotalAt(ps);
    const yDeck = frame.deckY(ps) + deckOverlapLift;
    const gDepth = girderDepthFn(ps);
    const pierTopY = yDeck - gDepth + 0.45;
    const capWaterY = WATER_Y + 1.55;
    const plinthTopY = WATER_Y + 2.25;
    const [cx, , cz] = frame.toWorld(ps, 0, 0);

    // 3a. 宽大破冰尖端水下承台
    const pBot = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      isEndPier ? 3.2 : 3.9, ht * (isEndPier ? 0.84 : 0.90), isEndPier ? 3.0 : 3.6
    );
    const pTop = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      isEndPier ? 2.7 : 3.3, ht * (isEndPier ? 0.78 : 0.84), isEndPier ? 2.5 : 3.0
    );
    pierCol.pushPrism(pBot, PIER_BASE_Y, pTop, capWaterY, true, true);

    const pStep = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      isEndPier ? 2.3 : 2.8, ht * (isEndPier ? 0.73 : 0.79), isEndPier ? 2.0 : 2.4
    );
    pierCol.pushPrism(pTop, capWaterY, pStep, plinthTopY, false, true);

    // 3b. 雕塑感双圆角主墩柱 + 喇叭形外扩墩帽
    const capitalSplitY = Math.max(plinthTopY + 0.6, pierTopY - 2.2);
    const colOffset = ht * 0.46;
    for (const side of [-1, 1]) {
      const [colX, , colZ] = frame.toWorld(ps, side * colOffset, 0);
      const shaftBot = makeRoundedPolygon(colX, colZ, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.1, 2.45);
      const shaftMid = makeRoundedPolygon(colX, colZ, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.8, 2.10);
      concreteCol.pushPrism(shaftBot, plinthTopY - 0.05, shaftMid, capitalSplitY, false, true);

      const flareTop = makeRoundedPolygon(colX, colZ, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.8, 3.25);
      concreteCol.pushPrism(shaftMid, capitalSplitY - 0.05, flareTop, pierTopY, false, true);
    }

    const capBeamBot = makeChamferedRectPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      2.35, ht * 0.74, 0.60
    );
    const capBeamTop = makeChamferedRectPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      2.80, ht * 0.82, 0.70
    );
    concreteCol.pushPrism(capBeamBot, capitalSplitY + 0.25, capBeamTop, pierTopY + 0.15, true, true);
  }

  // 5. 双侧纯白流线现代桥梁路灯（严格跟随 halfTotalAt(s)）
  const lampSpacing = 26;
  const lampHeight = 7.4;
  const lampCount = Math.max(4, Math.floor((L - 28) / lampSpacing));
  const lampStart = (L - (lampCount - 1) * lampSpacing) * 0.5;
  for (let i = 0; i < lampCount; i++) {
    const s = lampStart + i * lampSpacing;
    const tLampSide = halfTotalAt(s) - parapetWidth - 0.25;
    const baseY = frame.deckY(s) + deckOverlapLift + curbHeight;
    const topY = baseY + lampHeight;
    for (const side of [-1, 1]) {
      lampPoles.push({
        a: frame.toWorld(s, side * tLampSide, baseY),
        b: frame.toWorld(s, side * tLampSide, topY),
        radius: 0.11,
      });
      lampPoles.push({
        a: frame.toWorld(s, side * tLampSide, topY - 0.28),
        b: frame.toWorld(s, side * (tLampSide - 1.75), topY + 0.28),
        radius: 0.07,
      });
      lampHeads.push({
        a: frame.toWorld(s, side * (tLampSide - 1.55), topY + 0.24),
        b: frame.toWorld(s, side * (tLampSide - 2.25), topY + 0.24),
        width: 0.42,
        depth: 0.18,
      });
    }
  }

  // 6. 东西桥头收口柱标（严格齐平内收 <= halfTotalAt(s)，0.00m 零外凸！）
  const shorePylons = buildShoreAbutmentPylons(frame, materialLib, {
    name: 'WenchangShorePylons',
    widthProfile,
    pylonWidth: 0.64,
    pylonLength: 1.45,
    pylonHeight: 3.3,
    positionsS: [1.2, L - 1.2],
  });
  group.add(shorePylons);

  // 7. 组装所有网格
  const pierMesh = pierCol.toMesh(getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall'), {
    name: 'WenchangPileCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierMesh) group.add(pierMesh);

  const concreteMesh = concreteCol.toMesh(getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb'), {
    name: 'WenchangPiersBalconiesAndRibs',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (concreteMesh) group.add(concreteMesh);

  const lampPolesInst = buildCablesInstanced(lampPoles, 0.11, whiteMat, 'WenchangWhiteLampPoles', 6);
  if (lampPolesInst) group.add(lampPolesInst);

  const lampHeadsInst = buildStrutsInstanced(
    lampHeads,
    0.44,
    0.20,
    getBridgeMaterial(materialLib, 'roadLampHead'),
    'WenchangLampHeads'
  );
  if (lampHeadsInst) group.add(lampHeadsInst);

  group.userData = {
    bridgeId: 'WenchangBridge',
    spanLength: L,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    totalWidth: widthProfile.midOuterW,
    pierCount: pierStations.length,
    balconyCount: 0,
    cycleLaneWidth: 2.15,
  };

  return group;
}

function makeRoundedPolygon(cx, cz, dirX, dirZ, rightX, rightZ, radS, radT) {
  const pts = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.PI / n;
    const s = Math.cos(ang) * radS;
    const t = Math.sin(ang) * radT;
    pts.push([cx + dirX * s + rightX * t, cz + dirZ * s + rightZ * t]);
  }
  return pts;
}
