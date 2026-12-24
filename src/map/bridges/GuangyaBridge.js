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
  buildBoxTubeAlongPoints,
  buildArchRib,
  buildCablesInstanced,
  buildStrutsMerged,
  buildStrutsInstanced,
  buildBridgeDeck,
  buildShoreAbutmentPylons,
} from './BridgeKit.js';

/**
 * 广雅大桥（GuangyaBridge）— 柳州标志性“海鸥展翅”双孔中承式钢箱系杆拱桥（独立 ES Module + 独立 THREE.Group）
 * 严格还原真实广雅大桥建筑形态 + 东西岸精确外宽对接：
 * - 西岸对齐高架 #386/#671（startPt = [-2001.10, -1050.15], startOuterW = 24.74m, sidewalkStart = 0），
 *   东岸纠偏 +1.51m 对齐跨溪桥 #384/#661（endPt = [-1457.80, -1052.96], endOuterW = 27.25m, sidewalkEnd = 1.35m）！
 * - 橘红桥面外沿饰带（bridgeOrangeTrim）通过 BridgeKit `fasciaMaterial` 严密贴合箱梁外腹板（<= halfTotalAt(s)，零外凸）！
 * - 3 座江心大三角 V 形刚构主墩 + 2 跨纯白外倾海鸥双拱 + 拱顶风撑 + 64 根纯白吊杆 + 侧半拱翼 + 白杆青蓝灯头。
 */

const GUANGYA_DEFAULTS = {
  startPt: [-2001.10, -1050.15], // West bank (#386/#671 viaducts)
  endPt: [-1457.80, -1052.96],   // East bank (#384/#661 creek bridges, eccentricity fixed!)
  startY: 4.176,
  endY: 4.176,
  totalAsphaltW: 23.90,
  startOuterW: 24.74,
  endOuterW: 27.25,
  sidewalkStart: 0,
  sidewalkEnd: 1.35,
  extendStart: 0,
  extendEnd: 0,
};

export function createGuangyaBridge(docking, mapCtx, materialLib) {
  const d = normalizeDocking(docking, GUANGYA_DEFAULTS);
  const frame = makeBridgeFrame(d.startPt, d.endPt, {
    startY: d.startY,
    endY: d.endY,
    camber: 1.95,
  });

  const group = new THREE.Group();
  group.name = 'GuangyaBridge';

  const L = frame.length;
  const parapetWidth = 0.45;
  const sidewalkWidth = 1.65;
  const girderDepth = 2.25;
  const curbHeight = 0.24;
  const deckOverlapLift = 0.002;

  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: d.startOuterW,
    endOuterW: d.endOuterW,
    parapetWidth,
    sidewalkWidth,
    sidewalkStart: d.sidewalkStart,
    sidewalkEnd: d.sidewalkEnd,
    sidewalkTaperLen: 14.0,
  });
  const { halfTotalAt } = widthProfile;

  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const whiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const pierMat = getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall');
  const orangeTrimMat = getBridgeMaterial(materialLib, 'bridgeOrangeTrim', 'bridgeConcrete');
  const tealCapMat = getBridgeMaterial(materialLib, 'bridgeCapTeal', 'roadLampHead');

  // 3 座标志性三角 V 形刚构主墩节点（63m + 2×210m + 63m）
  const knotFractions = [0.075, 0.50, 0.925];
  const knots = knotFractions.map((u) => L * u);

  // 1. 线性变宽六车道钢箱主桥面（橘红 fasciaMaterial 严格齐平 <= halfTotalAt(s)，零外凸！）
  const deck = buildBridgeDeck(frame, materialLib, {
    name: 'GuangyaDeck',
    widthProfile,
    girderDepth,
    deckOverlapLift,
    wingEdgeThickness: 0.62,
    fasciaMaterial: orangeTrimMat,
    soffitWidth: Math.max(13.5, widthProfile.midOuterW - 6.8),
    extendStart: d.extendStart,
    extendEnd: d.extendEnd,
    lamps: false,
  });
  group.add(deck);

  const pierCol = new GeometryCollector();
  const concreteCol = new GeometryCollector();
  const windBraceSegments = [];
  const hangerSegments = [];
  const hangerSocketSegments = [];
  const lampPoles = [];
  const lampHeads = [];

  // 2. 3 座江心【大三角 V 形刚构主墩】（参数化严格跟随 halfTotalAt(sk)，深埋至 y = -12.5m）
  const vReachS = 17.5;

  for (let kIdx = 0; kIdx < knots.length; kIdx++) {
    const sk = knots[kIdx];
    const ht = halfTotalAt(sk);
    const tVFoot = ht - 3.6;
    const tVTop = ht - 0.55;
    const [kx, , kz] = frame.toWorld(sk, 0, 0);
    const yDeck = frame.deckY(sk);
    const capWaterY = WATER_Y + 1.85;
    const pedTopY = WATER_Y + 2.85;

    // 2a. 宽大破冰尖端水下承台
    const pBot = makeCutwaterPolygon(
      kx, kz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      5.0, ht + 0.9, 4.2
    );
    const pTop = makeCutwaterPolygon(
      kx, kz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      4.4, ht + 0.3, 3.4
    );
    pierCol.pushPrism(pBot, PIER_BASE_Y, pTop, capWaterY, true, true);

    const stepTop = makeCutwaterPolygon(
      kx, kz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      3.8, ht - 0.4, 2.6
    );
    pierCol.pushPrism(pTop, capWaterY, stepTop, pedTopY, false, true);

    for (const side of [-1, 1]) {
      const [fx, , fz] = frame.toWorld(sk, side * tVFoot, 0);
      const seatBot = makeChamferedRectPolygon(
        fx, fz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        3.2, 2.3, 0.42
      );
      const seatTop = makeChamferedRectPolygon(
        fx, fz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        2.7, 1.9, 0.38
      );
      concreteCol.pushPrism(seatBot, pedTopY - 0.1, seatTop, pedTopY + 1.35, true, true);
    }
    concreteCol.pushBridgeBox(
      frame, sk - 1.8, sk + 1.8, -tVFoot, tVFoot, pedTopY - 0.05, pedTopY + 1.25
    );

    // 2b. 标志性【纯白大三角 V 形钢箱斜腿】
    for (const side of [-1, 1]) {
      for (const dir of [-1, 1]) {
        const sTip = sk + dir * vReachS;
        const htTip = halfTotalAt(sTip);
        const tTip = htTip - 0.55;
        const yTip = frame.deckY(sTip) - 0.65;
        const vPts = [
          frame.toWorld(sk + dir * 1.1, side * tVFoot, pedTopY + 0.75),
          frame.toWorld(sk + dir * (vReachS * 0.52), side * (tVFoot + (tTip - tVFoot) * 0.54), (pedTopY + 0.75 + yTip) * 0.5),
          frame.toWorld(sTip, side * tTip, yTip),
        ];
        const vLegMesh = buildBoxTubeAlongPoints(
          vPts,
          (u) => 2.35 - 0.35 * u,
          (u) => 3.35 - 0.55 * u,
          whiteMat,
          {
            name: `GuangyaVLeg_${kIdx}_${side > 0 ? 'R' : 'L'}_${dir > 0 ? 'E' : 'W'}`,
            sides: 'chamfer',
            upHint: [0, 1, 0],
            capEnds: true,
            outlineMaterial: outlineMat,
            outlineAngle: 26,
          }
        );
        if (vLegMesh) group.add(vLegMesh);
      }

      concreteCol.pushBridgeBox(
        frame, sk - 2.4, sk + 2.4, side * tVFoot - 1.3, side * tVFoot + 1.3,
        yDeck - girderDepth - 0.9, yDeck - girderDepth + 0.35
      );
    }
    concreteCol.pushBridgeBox(
      frame, sk - 1.9, sk + 1.9, -tVFoot, tVFoot, yDeck - girderDepth - 1.1, yDeck - girderDepth + 0.28
    );
  }

  // 3. 2 跨宏伟【纯白“海鸥展翅”双肋外倾钢箱主拱】+ 拱顶横向风撑 + 密排纯白垂直吊杆
  const archRise = 34.5;
  const tArchFlare = 2.5;

  for (let sp = 0; sp < 2; sp++) {
    const sA = knots[sp];
    const sB = knots[sp + 1];
    const spanLen = sB - sA;

    const archPoint = (side, u) => {
      const s = sA + spanLen * u;
      const arc = 4 * u * (1 - u);
      const t = side * (halfTotalAt(s) - 0.55 + tArchFlare * arc);
      const y = frame.deckY(s) - 0.85 + archRise * arc;
      return { s, t, y, world: frame.toWorld(s, t, y) };
    };

    for (const side of [-1, 1]) {
      const rib = buildArchRib(frame, materialLib, {
        name: `GuangyaArchRib_${sp + 1}_${side > 0 ? 'R' : 'L'}`,
        sStart: sA,
        sEnd: sB,
        tOffsetFn: (u, s) => side * (halfTotalAt(s) - 0.55 + tArchFlare * 4 * u * (1 - u)),
        yFn: (u, s) => frame.deckY(s) - 0.85 + archRise * 4 * u * (1 - u),
        ribWidth: 1.85,
        ribHeightFn: (u) => 3.35 - 0.90 * Math.sin(u * Math.PI),
        segments: 48,
        sides: 'chamfer',
        material: whiteMat,
        outline: true,
        outlineAngle: 26,
      });
      if (rib) group.add(rib);

      const nHangers = 19;
      for (let i = 2; i <= nHangers - 2; i++) {
        const u = i / nHangers;
        const ap = archPoint(side, u);
        const yDeck = frame.deckY(ap.s);
        if (ap.y - yDeck < 2.2) continue;

        const tDeck = side * (halfTotalAt(ap.s) - 0.28);
        hangerSegments.push({
          a: frame.toWorld(ap.s, tDeck, yDeck - 0.25),
          b: [ap.world[0], ap.world[1] - 0.7, ap.world[2]],
          radius: 0.145,
        });
        hangerSocketSegments.push({
          a: frame.toWorld(ap.s, tDeck, yDeck - 0.35),
          b: frame.toWorld(ap.s, tDeck, yDeck + 0.85),
          width: 0.42,
          depth: 0.42,
        });
      }
    }

    const braceUs = [0.25, 0.375, 0.50, 0.625, 0.75];
    for (let b = 0; b < braceUs.length; b++) {
      const u = braceUs[b];
      const pL = archPoint(-1, u).world;
      const pR = archPoint(1, u).world;
      windBraceSegments.push({ a: pL, b: pR, width: 0.76, depth: 0.70 });

      if (b < braceUs.length - 1) {
        const uNext = braceUs[b + 1];
        const pLNext = archPoint(-1, uNext).world;
        const pRNext = archPoint(1, uNext).world;
        const pMid = [
          (pL[0] + pR[0] + pLNext[0] + pRNext[0]) * 0.25,
          (pL[1] + pR[1] + pLNext[1] + pRNext[1]) * 0.25,
          (pL[2] + pR[2] + pLNext[2] + pRNext[2]) * 0.25,
        ];
        windBraceSegments.push({ a: pL, b: pMid, width: 0.40, depth: 0.40 });
        windBraceSegments.push({ a: pR, b: pMid, width: 0.40, depth: 0.40 });
        windBraceSegments.push({ a: pLNext, b: pMid, width: 0.40, depth: 0.40 });
        windBraceSegments.push({ a: pRNext, b: pMid, width: 0.40, depth: 0.40 });
      }
    }
  }

  // 4. 东西边跨悬挑侧半拱（严格内收于 halfTotalAt(s) - 1.25 以下，岸端 s=0/L 零外凸！）
  const sideWingSpecs = [
    { sFrom: knots[0], sTo: 2.5 },
    { sFrom: knots[2], sTo: L - 2.5 },
  ];
  for (const sw of sideWingSpecs) {
    const htFrom = halfTotalAt(sw.sFrom);
    const tFootFrom = htFrom - 3.6;
    const tTopTo = halfTotalAt(sw.sTo) - 1.65;
    for (const side of [-1, 1]) {
      const pts = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const s = sw.sFrom + (sw.sTo - sw.sFrom) * u;
        const yStart = WATER_Y + 3.4;
        const yEnd = frame.deckY(sw.sTo) - 1.55;
        const y = yStart + (yEnd - yStart) * Math.pow(u, 0.62);
        const t = side * (tFootFrom + (tTopTo - tFootFrom) * u);
        pts.push(frame.toWorld(s, t, y));
      }
      const wingMesh = buildBoxTubeAlongPoints(pts, 1.75, 2.25, whiteMat, {
        name: `GuangyaSideHalfArch_${sw.sTo < L * 0.5 ? 'W' : 'E'}_${side > 0 ? 'R' : 'L'}`,
        sides: 'chamfer',
        upHint: [0, 1, 0],
        capEnds: true,
        outlineMaterial: outlineMat,
        outlineAngle: 26,
      });
      if (wingMesh) group.add(wingMesh);
    }
  }

  // 5. 双侧纯白路灯杆 + 青蓝灯头（严格跟随 halfTotalAt(s)）
  const lampSpacing = 28;
  const lampHeight = 7.2;
  const lampCount = Math.max(4, Math.floor((L - 28) / lampSpacing));
  const lampStart = (L - (lampCount - 1) * lampSpacing) * 0.5;

  for (let i = 0; i < lampCount; i++) {
    const s = lampStart + i * lampSpacing;
    const tLamp = halfTotalAt(s) - parapetWidth - 0.28;
    const baseY = frame.deckY(s) + deckOverlapLift + curbHeight;
    const topY = baseY + lampHeight;
    for (const side of [-1, 1]) {
      lampPoles.push({
        a: frame.toWorld(s, side * tLamp, baseY),
        b: frame.toWorld(s, side * tLamp, topY),
        radius: 0.11,
      });
      lampPoles.push({
        a: frame.toWorld(s, side * tLamp, topY - 0.25),
        b: frame.toWorld(s, side * (tLamp - 1.7), topY + 0.30),
        radius: 0.07,
      });
      lampHeads.push({
        a: frame.toWorld(s, side * (tLamp - 1.45), topY + 0.26),
        b: frame.toWorld(s, side * (tLamp - 2.25), topY + 0.26),
        width: 0.52,
        depth: 0.22,
      });
    }
  }

  // 6. 东西桥头收口柱标（严格齐平内收 <= halfTotalAt(s)，0.00m 零外凸！）
  const shorePylons = buildShoreAbutmentPylons(frame, materialLib, {
    name: 'GuangyaShorePylons',
    widthProfile,
    pylonWidth: 0.64,
    pylonLength: 1.45,
    pylonHeight: 3.1,
    positionsS: [1.2, L - 1.2],
  });
  group.add(shorePylons);

  // 7. 组装所有子网格
  const pierMesh = pierCol.toMesh(pierMat, {
    name: 'GuangyaVPierPileCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierMesh) group.add(pierMesh);

  const concreteMesh = concreteCol.toMesh(concreteMat, {
    name: 'GuangyaVPierSeatsAndBeams',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (concreteMesh) group.add(concreteMesh);

  const windBraceMesh = buildStrutsMerged(windBraceSegments, 0.72, 0.72, whiteMat, {
    name: 'GuangyaArchWindBraces',
    outlineMaterial: outlineMat,
    outlineAngle: 28,
  });
  if (windBraceMesh) group.add(windBraceMesh);

  const hangersInst = buildCablesInstanced(hangerSegments, 0.145, whiteMat, 'GuangyaSuspenders', 6);
  if (hangersInst) group.add(hangersInst);

  const socketsInst = buildStrutsInstanced(hangerSocketSegments, 0.42, 0.42, whiteMat, 'GuangyaHangerSockets');
  if (socketsInst) group.add(socketsInst);

  const lampPolesInst = buildCablesInstanced(lampPoles, 0.11, whiteMat, 'GuangyaLampPoles', 6);
  if (lampPolesInst) group.add(lampPolesInst);

  const lampHeadsInst = buildStrutsInstanced(lampHeads, 0.52, 0.22, tealCapMat, 'GuangyaLampHeadsTeal');
  if (lampHeadsInst) group.add(lampHeadsInst);

  group.userData = {
    bridgeId: 'GuangyaBridge',
    spanLength: L,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    totalWidth: widthProfile.midOuterW,
    archSpans: 2,
    vPiers: knots.length,
    suspenderCount: hangerSegments.length,
  };

  return group;
}
