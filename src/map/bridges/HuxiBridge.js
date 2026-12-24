import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  GeometryCollector,
  getBridgeMaterial,
  makeCutwaterPolygon,
  makeChamferedRectPolygon,
  buildCablesInstanced,
  buildBridgeDeck,
  buildRiverPier,
  buildShoreAbutmentPylons,
} from './BridgeKit.js';

/**
 * 壶西大桥（HuxiBridge）— 广西首座城市道路独塔双索面斜拉桥（纯白门形独塔 + 青蓝金字塔塔帽）
 * - 桥头/桥尾外缘严格按 startOuterW/endOuterW（22.53m W -> 20.68m E）线性变宽对齐两岸引道外缘（±0.00m），
 *   人行道内嵌于马路外宽内（跨中 1.55m，两岸 14m 平顺收分至 0m），桥头柱严格齐平零外凸！
 * - 纯白直立微收分 H 形门式独塔（s = 0.42L，高 +60m，双腿宽立于 halfTotalAt(sTower)+1.35）+
 *   双面金色“壶西大桥”铭牌 + 深青蓝四角金字塔塔帽 + 48 根扇形斜拉索 + 4 座辅助墩（深埋至 -12.5m）。
 */

const HUXI_DEFAULTS = {
  startPt: [-1784.86, -2476.87],
  endPt: [-1441.58, -2476.21],
  startY: 4.188,
  endY: 5.022,
  totalAsphaltW: 20.71,
  startOuterW: 22.53,
  endOuterW: 20.68,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
};

export function createHuxiBridge(docking, mapCtx, materialLib) {
  const norm = normalizeDocking(docking, HUXI_DEFAULTS);

  const frame = makeBridgeFrame(norm.startPt, norm.endPt, {
    startY: norm.startY,
    endY: norm.endY,
    camber: 1.65,
  });

  const group = new THREE.Group();
  group.name = 'HuxiBridge';

  const parapetWidth = 0.45;
  const sidewalkWidth = 1.55;
  const girderDepth = 2.15;

  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: norm.startOuterW,
    endOuterW: norm.endOuterW,
    parapetWidth,
    sidewalkWidth,
    sidewalkStart: norm.sidewalkStart,
    sidewalkEnd: norm.sidewalkEnd,
    sidewalkTaperLen: 14.0,
  });
  const { halfTotalAt } = widthProfile;

  // 真实壶西大桥主塔位于 s = 0.42 * L，桥面以上塔高 60m，双腿宽立桥面外侧
  const sTower = frame.length * 0.42;
  const towerDeckY = frame.deckY(sTower);
  const towerHeightAboveDeck = 60.0;
  const legBaseY = WATER_Y + 0.5;
  const towerTopY = towerDeckY + towerHeightAboveDeck;
  const legHalfT = halfTotalAt(sTower) + 1.35;

  const towerWhiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const pierMat = getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall');
  const cableMat = getBridgeMaterial(materialLib, 'bridgeCable', 'roadGuardrail');
  const capTealMat = getBridgeMaterial(materialLib, 'bridgeCapTeal', 'bridgePier');
  const goldPlaqueMat = getBridgeMaterial(materialLib, 'bridgeGoldPlaque', 'bridgeArchAccent');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  // 1. 线性变宽纵坡起拱纯白箱梁桥面
  const deckGroup = buildBridgeDeck(frame, materialLib, {
    name: 'HuxiDeck',
    widthProfile,
    medianWidth: 0,
    girderDepth,
    girderMaterial: towerWhiteMat,
    soffitWidth: widthProfile.midOuterW * 0.62,
    wingEdgeThickness: 0.42,
    extendStart: norm.extendStart,
    extendEnd: norm.extendEnd,
    lampMode: 'sides',
    lampSpacing: 24,
    lampHeight: 7.0,
    skipLampFn: (s) => Math.abs(s - sTower) < 12.0,
  });
  group.add(deckGroup);

  // 2. 纯白直立 H 形门式独塔 + 三道水平横梁 + 深青蓝四角金字塔塔帽 + 金色桥名铭牌
  const towerPierCol = new GeometryCollector();
  const towerWhiteCol = new GeometryCollector();
  const capTealCol = new GeometryCollector();
  const plaqueGoldCol = new GeometryCollector();
  const anchorCol = new GeometryCollector();

  const [tcx, , tcz] = frame.toWorld(sTower, 0, 0);
  const capWaterY = WATER_Y + 1.85;

  const subBotRing = makeCutwaterPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    5.4, legHalfT + 3.4, 4.4
  );
  const subTopRing = makeCutwaterPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    4.6, legHalfT + 2.8, 3.6
  );
  towerPierCol.pushPrism(subBotRing, PIER_BASE_Y, subTopRing, capWaterY, true, true);

  const plinthRing = makeCutwaterPolygon(
    tcx, tcz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
    4.0, legHalfT + 2.2, 2.6
  );
  towerPierCol.pushPrism(subTopRing, capWaterY, plinthRing, capWaterY + 0.75, false, true);

  for (const side of [-1, 1]) {
    const tLeg = side * legHalfT;
    const [lx, , lz] = frame.toWorld(sTower, tLeg, 0);

    const footBot = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.75, 2.25, 0.45);
    const footTop = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.35, 1.95, 0.38);
    towerWhiteCol.pushPrism(footBot, legBaseY, footTop, towerDeckY - girderDepth, false, true);

    const legBot = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.35, 1.95, 0.38);
    const legTop = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.65, 1.48, 0.28);
    towerWhiteCol.pushPrism(legBot, towerDeckY - girderDepth - 0.1, legTop, towerTopY, false, true);

    const pilBot = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.05, 2.15, 0.18);
    const pilTop = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.85, 1.68, 0.15);
    towerWhiteCol.pushPrism(pilBot, towerDeckY + 2.0, pilTop, towerTopY - 1.2, true, true);

    const eaveBot = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.72, 1.54, 0.28);
    const eaveTop = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.98, 1.78, 0.32);
    towerWhiteCol.pushPrism(eaveBot, towerTopY - 0.55, eaveTop, towerTopY + 0.25, true, true);

    const pyrBase = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.92, 1.72, 0.18);
    const pyrTip = makeChamferedRectPolygon(lx, lz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.20, 0.20, 0.04);
    capTealCol.pushPrism(pyrBase, towerTopY + 0.22, pyrTip, towerTopY + 4.82, true, true);
  }

  // (a) 桥面下方支承横梁
  const lowerBeamTop = towerDeckY - girderDepth + 0.35;
  const lowerBeamBot = lowerBeamTop - 2.55;
  towerWhiteCol.pushBridgeBox(
    frame, sTower - 2.1, sTower + 2.1, -legHalfT + 0.4, legHalfT - 0.4, lowerBeamBot, lowerBeamTop
  );

  // (b) 车行净空上方下门横梁（+14.5m）+ 双面金色“壶西大桥”桥名铭牌
  const portalYBot = towerDeckY + 14.2;
  const portalYTop = towerDeckY + 17.8;
  towerWhiteCol.pushBridgeBox(
    frame, sTower - 1.65, sTower + 1.65, -legHalfT + 0.3, legHalfT - 0.3, portalYBot, portalYTop
  );
  for (const side of [-1, 1]) {
    const tOut = side * (legHalfT - 0.4);
    const tIn = side * (legHalfT - 2.6);
    towerWhiteCol.pushBridgeBox(
      frame, sTower - 1.45, sTower + 1.45, Math.min(tIn, tOut), Math.max(tIn, tOut), portalYBot - 1.15, portalYBot + 0.08
    );
  }
  for (const dirSign of [-1, 1]) {
    const sFace = sTower + dirSign * 1.66;
    const sOuter = sTower + dirSign * 1.88;
    towerWhiteCol.pushBridgeBox(
      frame, Math.min(sFace, sFace + dirSign * 0.14), Math.max(sFace, sFace + dirSign * 0.14),
      -5.2, 5.2, portalYBot + 0.65, portalYTop - 0.65
    );
    plaqueGoldCol.pushBridgeBox(
      frame, Math.min(sFace + dirSign * 0.06, sOuter), Math.max(sFace + dirSign * 0.06, sOuter),
      -4.65, 4.65, portalYBot + 0.92, portalYTop - 0.92
    );
  }

  // (c) 塔顶上横梁
  const upperBeamBot = towerTopY - 9.8;
  const upperBeamTop = towerTopY - 6.4;
  towerWhiteCol.pushBridgeBox(
    frame, sTower - 1.52, sTower + 1.52, -legHalfT + 0.3, legHalfT - 0.3, upperBeamBot, upperBeamTop
  );
  for (const side of [-1, 1]) {
    const tOut = side * (legHalfT - 0.3);
    const tIn = side * (legHalfT - 2.2);
    towerWhiteCol.pushBridgeBox(
      frame, sTower - 1.32, sTower + 1.32, Math.min(tIn, tOut), Math.max(tIn, tOut), upperBeamBot - 0.95, upperBeamBot + 0.08
    );
  }

  // 3. 不对称双索面扇形斜拉索（桥面锚固点严格按 halfTotalAt(sD) - 0.56 自动内收对齐！）
  const eastPairs = 14;
  const westPairs = 10;
  const cableSegments = [];
  const yCableMin = towerDeckY + 23.5;
  const yCableMax = towerTopY - 2.6;

  const sEastStart = sTower + 16.0;
  const sEastEnd = frame.length - 16.0;
  for (let i = 0; i < eastPairs; i++) {
    const frac = i / (eastPairs - 1);
    const yAnc = yCableMin + frac * (yCableMax - yCableMin);
    const sD = sEastStart + frac * (sEastEnd - sEastStart);
    const yD = frame.deckY(sD) + 0.26;
    const tDeckCable = halfTotalAt(sD) - 0.56;
    const rCable = 0.11 + frac * 0.022;

    for (const side of [-1, 1]) {
      const tP = side * legHalfT;
      const tD = side * tDeckCable;
      cableSegments.push({
        a: frame.toWorld(sTower + 1.25, tP, yAnc),
        b: frame.toWorld(sD, tD, yD),
        radius: rCable,
      });
      anchorCol.pushBridgeBox(
        frame, sTower + 0.8, sTower + 1.85, tP - 0.55, tP + 0.55, yAnc - 0.36, yAnc + 0.36
      );
      anchorCol.pushBridgeBox(
        frame, sD - 0.44, sD + 0.44, tD - 0.30, tD + 0.30, yD - 0.36, yD + 0.52
      );
    }
  }

  const sWestStart = sTower - 16.0;
  const sWestEnd = 16.0;
  for (let i = 0; i < westPairs; i++) {
    const frac = i / (westPairs - 1);
    const yAnc = yCableMin + frac * (yCableMax - yCableMin);
    const sD = sWestStart - frac * (sWestStart - sWestEnd);
    const yD = frame.deckY(sD) + 0.26;
    const tDeckCable = halfTotalAt(sD) - 0.56;
    const rCable = 0.11 + frac * 0.022;

    for (const side of [-1, 1]) {
      const tP = side * legHalfT;
      const tD = side * tDeckCable;
      cableSegments.push({
        a: frame.toWorld(sTower - 1.25, tP, yAnc),
        b: frame.toWorld(sD, tD, yD),
        radius: rCable,
      });
      anchorCol.pushBridgeBox(
        frame, sTower - 1.85, sTower - 0.8, tP - 0.55, tP + 0.55, yAnc - 0.36, yAnc + 0.36
      );
      anchorCol.pushBridgeBox(
        frame, sD - 0.44, sD + 0.44, tD - 0.30, tD + 0.30, yD - 0.36, yD + 0.52
      );
    }
  }

  const pierMesh = towerPierCol.toMesh(pierMat, {
    name: 'HuxiTowerPileCap',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierMesh) group.add(pierMesh);

  const towerMesh = towerWhiteCol.toMesh(towerWhiteMat, {
    name: 'HuxiHFramePylon',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (towerMesh) group.add(towerMesh);

  const capTealMesh = capTealCol.toMesh(capTealMat, {
    name: 'HuxiPyramidalCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 24,
  });
  if (capTealMesh) group.add(capTealMesh);

  const plaqueMesh = plaqueGoldCol.toMesh(goldPlaqueMat, {
    name: 'HuxiGoldNameplate',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 28,
  });
  if (plaqueMesh) group.add(plaqueMesh);

  const anchorMesh = anchorCol.toMesh(concreteMat, {
    name: 'HuxiCableAnchorages',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 30,
  });
  if (anchorMesh) group.add(anchorMesh);

  const cablesMesh = buildCablesInstanced(cableSegments, 0.115, cableMat, 'HuxiStayCables', 6);
  if (cablesMesh) group.add(cablesMesh);

  // 4. 东西边跨 4 座辅助支承桥墩（严格按当地桥宽参数化并深埋至 y = -12.5m）
  const auxFractions = [0.08, 0.24, 0.86, 0.96];
  for (let i = 0; i < auxFractions.length; i++) {
    const sPier = frame.length * auxFractions[i];
    const pier = buildRiverPier(frame, materialLib, {
      name: `HuxiAuxPier_${i + 1}`,
      s: sPier,
      style: 'twinColumn',
      width: widthProfile.totalWidthAt(sPier) * 0.74,
      thickness: 2.8,
      baseY: PIER_BASE_Y,
      girderDepth,
      cutwaterNose: 2.3,
    });
    group.add(pier);
  }

  // 5. 东西两岸桥头收口建筑端柱（严格齐平内收 <= halfTotalAt(s)，0.00m 零外凸！）
  group.add(
    buildShoreAbutmentPylons(frame, materialLib, {
      name: 'HuxiShorePylons',
      widthProfile,
      pylonWidth: 0.64,
      pylonLength: 1.45,
      pylonHeight: 3.2,
      positionsS: [1.4, frame.length - 1.4],
    })
  );

  group.userData = {
    bridgeName: 'HuxiBridge',
    label: '壶西大桥',
    spanLength: frame.length,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    totalWidth: widthProfile.midOuterW,
    towerHeight: towerHeightAboveDeck,
    cableCount: cableSegments.length,
    pierCount: auxFractions.length + 1,
  };

  return group;
}
