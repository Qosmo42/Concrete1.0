import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  GeometryCollector,
  getBridgeMaterial,
  makeChamferedRectPolygon,
  buildBoxTubeAlongPoints,
  buildCablesInstanced,
  buildBridgeDeck,
  buildRiverPier,
  buildShoreAbutmentPylons,
} from './BridgeKit.js';

/**
 * 白沙大桥（BaishaBridge）— “柳州之门” 世界最大反对称空间异形扭曲反U形独塔斜拉桥
 * - 实测过江基准（Stage-3 Docking Atlas #45 & Shore Width Alignment #70/#71）：
 *   West (281.98, -3851.63) -> East (727.57, -3855.19)，跨江长 ~445.60m，
 *   两岸引道高程 startY = endY = 4.176m，
 *   桥头/桥尾外缘严格对齐引道总外宽：startOuterW = 24.49m (W) -> endOuterW = 24.24m (E)，
 *   人行道内嵌于外缘内并从两端 0m 平滑渐变至跨中 1.75m，端柱零外凸，双黄中线无缝连贯。
 * - 真实建筑精雕蓝图（Blueprint #56）：
 *   1. 主塔坐落于主航道偏东 s = 0.60 * L，矗立于宽阔外露纯白梯形混凝土江中大承台
 *      （顺桥 21m × 横桥 44m，承台底座深埋至 y = -12.5m）；
 *   2. 标志性 ~100m 宽幅空间扭曲反 U 纯白雕塑主塔：
 *      横跨整座桥面（t = ±19.4m -> 0，完全在桥外侧零干涉），同时双塔脚沿桥轴西南-东北对角错位
 *      （sOffset = cos(u*π)*8.2 + 9.0*sin(u*π)^1.3），从任意侧面与正面均呈现开阔优雅的“柳州之门”拱洞；
 *   3. 主塔上半腹标志性纯白悬弧内连环（下垂微笑连系拱，位于斜拉索扇面正下方）；
 *   4. 双索面 20 对共 80 根空间扇形斜拉索（精准锚固于 halfTotalAt(s) - 0.65）+ 锚箱 + 3 座边跨双柱辅助墩。
 */

const BAISHA_DEFAULTS = {
  startPt: [281.98, -3851.63],
  endPt: [727.57, -3855.19],
  startY: 4.176,
  endY: 4.176,
  totalAsphaltW: 23.47,
  startOuterW: 24.49,
  endOuterW: 24.24,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
};

/**
 * 构建白沙大桥独立 THREE.Group（'BaishaBridge'）
 */
export function createBaishaBridge(docking, mapCtx, materialLib) {
  const norm = normalizeDocking(docking, BAISHA_DEFAULTS);

  const frame = makeBridgeFrame(norm.startPt, norm.endPt, {
    startY: norm.startY,
    endY: norm.endY,
    camber: 2.55,
  });

  const group = new THREE.Group();
  group.name = 'BaishaBridge';

  const parapetWidth = 0.45;
  const sidewalkWidth = 1.75;
  const girderDepth = 2.45;

  // 外缘线性变宽对齐两岸实测马路总外宽，人行道内嵌于外缘内并从两岸 0m 平滑过渡至跨中 1.75m
  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: norm.startOuterW,
    endOuterW: norm.endOuterW,
    parapetWidth,
    sidewalkWidth,
    sidewalkStart: norm.sidewalkStart,
    sidewalkEnd: norm.sidewalkEnd,
    sidewalkTaperLen: 14.0,
  });
  const halfTotalAt = widthProfile.halfTotalAt;
  const midOuterW = widthProfile.midOuterW;

  // 真实白沙大桥主塔位于偏东侧主航道（s = 0.60 * L）
  const sTower = frame.length * 0.60;
  const towerDeckY = frame.deckY(sTower);
  const towerHalfTotal = halfTotalAt(sTower);
  const towerHeightAboveDeck = 100.0;
  const legBaseY = WATER_Y + 4.4; // -0.6m，深嵌外露纯白梯形江中承台顶面（+0.25m）
  const towerTopY = towerDeckY + towerHeightAboveDeck;

  const towerWhiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const pierMat = getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall');
  const cableMat = getBridgeMaterial(materialLib, 'bridgeCable', 'roadGuardrail');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  // 1. 纯白流线钢箱梁桥面（严格按 startOuterW/endOuterW 线性变宽对齐马路外缘，零大耳朵、零 Z-fighting）
  const deckGroup = buildBridgeDeck(frame, materialLib, {
    name: 'BaishaDeck',
    widthProfile,
    medianWidth: 0, // 双黄中线无缝承接 Stage-1 引道双黄中线，桥头零突兀分隔岛断头
    girderDepth,
    soffitWidth: midOuterW * 0.56,
    wingEdgeThickness: 0.42,
    extendStart: norm.extendStart,
    extendEnd: norm.extendEnd,
    girderMaterial: towerWhiteMat,
    lampMode: 'sides',
    lampPoleMaterial: towerWhiteMat,
    lampSpacing: 26,
    lampHeight: 7.2,
    skipLampFn: (s) => Math.abs(s - sTower) < 16.0,
  });
  group.add(deckGroup);

  // 2. “柳州之门”宽幅空间扭曲反 U 白色主塔求值函数
  // u ∈ [0, 1]：0 = 北塔脚 (-t), 0.5 = 反 U 拱冠 (t=0), 1 = 南塔脚 (+t)
  // 双塔脚横跨桥面外侧（±19.4m，远大于 halfTotalAt(sTower) ≈ 12.17m，彻底零干涉！）
  function evalPylonCenter(u) {
    const ang = u * Math.PI;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);
    const y = legBaseY + (towerTopY - legBaseY) * Math.pow(sinA, 0.86);
    const t = -cosA * (19.4 - 1.8 * sinA);
    const sOffset = cosA * 8.2 + 9.0 * Math.pow(sinA, 1.3);
    return {
      s: sTower + sOffset,
      t,
      y,
      world: frame.toWorld(sTower + sOffset, t, y),
    };
  }

  const pylonSegs = 72;
  const pylonPoints = [];
  for (let i = 0; i <= pylonSegs; i++) {
    pylonPoints.push(evalPylonCenter(i / pylonSegs).world);
  }

  const pylonMesh = buildBoxTubeAlongPoints(
    pylonPoints,
    (u) => 5.6 - 1.8 * Math.sin(u * Math.PI), // 横向塔厚：5.6m -> 3.8m
    (u) => 6.4 - 2.0 * Math.sin(u * Math.PI), // 顺桥纵深：6.4m -> 4.4m
    towerWhiteMat,
    {
      name: 'BaishaInvertedUPylon',
      sides: 'chamfer',
      upHint: [frame.dirX, 0, frame.dirZ],
      twistFn: (u) => 0.48 * Math.cos(u * Math.PI),
      capEnds: true,
      outlineMaterial: outlineMat,
      outlineAngle: 26,
    }
  );
  if (pylonMesh) group.add(pylonMesh);

  // 3. 标志性纯白悬弧内连环（微笑下垂连系拱，横跨左右塔肢于斜拉索扇面正下方）
  const collarSegs = 28;
  const collarPoints = [];
  const pCollarN = evalPylonCenter(0.23);
  const pCollarS = evalPylonCenter(0.77);
  for (let i = 0; i <= collarSegs; i++) {
    const f = i / collarSegs;
    const sag = 4 * f * (1 - f);
    const sC = pCollarN.s + (pCollarS.s - pCollarN.s) * f + 1.8 * sag;
    const tC = pCollarN.t + (pCollarS.t - pCollarN.t) * f;
    const yC = pCollarN.y + (pCollarS.y - pCollarN.y) * f - 8.2 * sag;
    collarPoints.push(frame.toWorld(sC, tC, yC));
  }
  const collarMesh = buildBoxTubeAlongPoints(
    collarPoints,
    (f) => 1.55 - 0.30 * 4 * f * (1 - f),
    (f) => 1.75 - 0.35 * 4 * f * (1 - f),
    towerWhiteMat,
    {
      name: 'BaishaInnerCollarRing',
      sides: 8,
      upHint: [0, 1, 0],
      capEnds: true,
      outlineMaterial: outlineMat,
      outlineAngle: 28,
    }
  );
  if (collarMesh) group.add(collarMesh);

  // 4. 外露纯白梯形江中巨型承台（宽阔托举斜交双塔脚，底座深埋至 y = -12.5m）+ 下横梁
  const caissonSubCol = new GeometryCollector();
  const caissonWhiteCol = new GeometryCollector();
  const anchorBoxCol = new GeometryCollector();

  const [tcx, , tcz] = frame.toWorld(sTower, 0, 0);
  const caissonWaterStepY = WATER_Y + 0.65; // -4.35m
  const caissonTopY = WATER_Y + 5.25; // +0.25m

  // 水下深埋基础座（-12.5m -> 水面线以上 0.65m）
  const subBotRing = makeChamferedRectPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    12.4, 24.0, 3.2
  );
  const subTopRing = makeChamferedRectPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    11.6, 23.0, 2.8
  );
  caissonSubCol.pushPrism(subBotRing, PIER_BASE_Y, subTopRing, caissonWaterStepY, true, true);

  // 外露纯白收分梯形承台本体（完整包络 sTower ± 8.2m 与 t = ±19.4m 双塔脚）
  const whiteBotRing = makeChamferedRectPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    11.4, 22.8, 2.7
  );
  const whiteTopRing = makeChamferedRectPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    10.4, 21.4, 2.4
  );
  caissonWhiteCol.pushPrism(whiteBotRing, caissonWaterStepY - 0.08, whiteTopRing, caissonTopY, false, true);

  // 主塔处箱梁支撑墩柱与下横梁（按 towerHalfTotal 精确内收对齐箱梁底面）
  const soffitAtTower = towerDeckY - girderDepth + 0.35;
  for (const side of [-1, 1]) {
    const [px, , pz] = frame.toWorld(sTower, side * (towerHalfTotal * 0.48), 0);
    const supBot = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.6, 2.0, 0.42);
    const supTop = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.3, 1.8, 0.38);
    caissonWhiteCol.pushPrism(supBot, caissonTopY - 0.1, supTop, soffitAtTower, false, true);
  }
  caissonWhiteCol.pushBridgeBox(
    frame,
    sTower - 2.5,
    sTower + 2.5,
    -towerHalfTotal * 0.72,
    towerHalfTotal * 0.72,
    soffitAtTower - 1.5,
    soffitAtTower
  );

  // 5. 20 对共 80 根空间扇形斜拉索（精确锚固于 halfTotalAt(s) - 0.65，严禁超出桥面外缘）
  const pairsPerSide = 20;
  const cableSegments = [];

  const sWestMin = 24.0;
  const sWestMax = sTower - 22.0;
  const sEastMin = sTower + 22.0;
  const sEastMax = frame.length - 20.0;

  for (let i = 0; i < pairsPerSide; i++) {
    const frac = i / (pairsPerSide - 1);
    const uN = 0.24 + frac * 0.23; // 北弧面 [0.24..0.47]
    const uS = 0.76 - frac * 0.23; // 南弧面 [0.76..0.53]
    const pN = evalPylonCenter(uN);
    const pS = evalPylonCenter(uS);

    const sW = sWestMax - frac * (sWestMax - sWestMin);
    const sE = sEastMin + frac * (sEastMax - sEastMin);
    const yW = frame.deckY(sW) + 0.28;
    const yE = frame.deckY(sE) + 0.28;
    const tDeckW = halfTotalAt(sW) - 0.65;
    const tDeckE = halfTotalAt(sE) - 0.65;

    // 塔体锚固块
    for (const pA of [pN, pS]) {
      anchorBoxCol.pushBridgeBox(
        frame,
        pA.s - 1.15,
        pA.s + 1.15,
        pA.t - 0.85,
        pA.t + 0.85,
        pA.y - 0.45,
        pA.y + 0.45
      );
    }

    const rCable = 0.11 + frac * 0.024;
    cableSegments.push(
      { a: frame.toWorld(pN.s - 0.7, pN.t, pN.y), b: frame.toWorld(sW, -tDeckW, yW), radius: rCable },
      { a: frame.toWorld(pS.s - 0.7, pS.t, pS.y), b: frame.toWorld(sW, tDeckW, yW), radius: rCable },
      { a: frame.toWorld(pN.s + 0.7, pN.t, pN.y), b: frame.toWorld(sE, -tDeckE, yE), radius: rCable },
      { a: frame.toWorld(pS.s + 0.7, pS.t, pS.y), b: frame.toWorld(sE, tDeckE, yE), radius: rCable }
    );

    // 桥面边沿锚固箱（严格内收 <= halfTotalAt(s) - 0.33，绝不外凸）
    for (const [sAnc, yAnc, tDeck] of [
      [sW, yW, tDeckW],
      [sE, yE, tDeckE],
    ]) {
      for (const side of [-1, 1]) {
        const tc = side * tDeck;
        anchorBoxCol.pushBridgeBox(
          frame,
          sAnc - 0.46,
          sAnc + 0.46,
          tc - 0.32,
          tc + 0.32,
          yAnc - 0.40,
          yAnc + 0.56
        );
      }
    }
  }

  const subMesh = caissonSubCol.toMesh(pierMat, {
    name: 'BaishaCaissonSubmerged',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (subMesh) group.add(subMesh);

  const whiteCaissonMesh = caissonWhiteCol.toMesh(towerWhiteMat, {
    name: 'BaishaCaissonTrapezoid',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (whiteCaissonMesh) group.add(whiteCaissonMesh);

  const anchorMesh = anchorBoxCol.toMesh(concreteMat, {
    name: 'BaishaCableAnchorages',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 30,
  });
  if (anchorMesh) group.add(anchorMesh);

  const cablesMesh = buildCablesInstanced(cableSegments, 0.12, cableMat, 'BaishaStayCables', 6);
  if (cablesMesh) group.add(cablesMesh);

  // 6. 3 座边跨辅助墩（u = 0.06, 0.22, 0.92，宽度随 totalWidthAt(sPier) 适配，深埋至 y = -12.5m）
  const auxFractions = [0.06, 0.22, 0.92];
  for (let i = 0; i < auxFractions.length; i++) {
    const sPier = frame.length * auxFractions[i];
    const pier = buildRiverPier(frame, materialLib, {
      name: `BaishaAuxPier_${i + 1}`,
      s: sPier,
      style: 'twinColumn',
      width: widthProfile.totalWidthAt(sPier) * 0.72,
      thickness: 3.0,
      baseY: PIER_BASE_Y,
      girderDepth,
      cutwaterNose: 2.4,
    });
    group.add(pier);
  }

  // 7. 两岸桥头齐平端柱（严格内收 <= halfTotalAt(s)，0.00m 零外凸）
  group.add(
    buildShoreAbutmentPylons(frame, materialLib, {
      name: 'BaishaShorePylons',
      widthProfile,
      pylonWidth: 0.62,
      pylonLength: 1.45,
      pylonHeight: 2.85,
      positionsS: [1.2, frame.length - 1.2],
    })
  );

  group.userData = {
    bridgeName: 'BaishaBridge',
    label: '白沙大桥',
    spanLength: frame.length,
    totalWidth: midOuterW,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    towerHeight: towerHeightAboveDeck,
    cableCount: cableSegments.length,
    pierCount: auxFractions.length + 1,
  };

  return group;
}
