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
  buildCablesInstanced,
  buildStrutsInstanced,
  buildBridgeDeck,
} from './BridgeKit.js';

/**
 * 红光大桥（HongguangBridge）— 广西首座现代地锚式双塔钢箱梁悬索桥（独立 ES Module + 独立 THREE.Group）
 * 建筑特征与桥头严丝合缝对齐：
 * - 桥头/桥尾外缘严格按 startOuterW/endOuterW（17.82m N -> 16.19m S）线性变宽对齐两岸引道外缘（±0.00m），
 *   人行道内嵌于马路外宽内（跨中 1.30m，两岸 14m 平顺收分至 0m）！
 * - 两端背索散索锚碇整体收至桥下及外护栏带以内（<= halfTotalAt(s)），确保 s=0 与 s=L 桥头路面 0.00m 零外凸！
 * - 两座纯白【拱门式实体塔冠主塔】（s = 0.20L & 0.80L，高 +58m，下方大圆弧拱门洞 + 朱红桥名饰带）
 * - 标志性【朱红大垂度抛物线主缆】（bridgeArchAccent）+ 密排【纯白垂直悬索吊杆】+ 索夹与翼缘托臂
 */

const HONGGUANG_DEFAULTS = {
  startPt: [-1241.77, 87.44], // North bank
  endPt: [-1531.22, 429.62],  // South bank
  startY: 4.176,
  endY: 6.125,
  totalAsphaltW: 16.11,
  startOuterW: 17.82,
  endOuterW: 16.19,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
};

export function createHongguangBridge(docking, mapCtx, materialLib) {
  const d = normalizeDocking(docking, HONGGUANG_DEFAULTS);
  const frame = makeBridgeFrame(d.startPt, d.endPt, {
    startY: d.startY,
    endY: d.endY,
    camber: 1.65,
  });

  const group = new THREE.Group();
  group.name = 'HongguangBridge';

  const L = frame.length;
  const parapetWidth = 0.45;
  const sidewalkWidth = 1.30;
  const girderDepth = 2.30;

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

  // 双塔站位与比例（塔腿紧贴桥侧，背索在两岸平稳内收于 halfTotalAt(s) 以内实现零外凸！）
  const sTowerN = L * 0.20;
  const sTowerS = L * 0.80;
  const htTowerN = halfTotalAt(sTowerN);
  const htTowerS = halfTotalAt(sTowerS);
  const tBaseLegN = htTowerN + 0.90;
  const tTopLegN = htTowerN + 0.35;
  const tBaseLegS = htTowerS + 0.90;
  const tTopLegS = htTowerS + 0.35;

  const towerHAboveDeck = 58.0;
  const towerTopN = frame.deckY(sTowerN) + towerHAboveDeck;
  const towerTopS = frame.deckY(sTowerS) + towerHAboveDeck;

  // 两端背索锚点落于桥台切面内侧，外缘严格 <= halfTotalAt(s) - 0.02（0.00m 零外凸！）
  const sAnchN = 0.85;
  const sAnchS = L - 0.85;
  const tAnchN = halfTotalAt(sAnchN) - 0.45;
  const tAnchS = halfTotalAt(sAnchS) - 0.45;
  const yAnchN = frame.deckY(sAnchN) + 1.05;
  const yAnchS = frame.deckY(sAnchS) + 1.05;
  const yMidCable = frame.deckY(L * 0.5) + 6.2;

  // 1. 线性变宽流线型钢箱加劲梁桥面
  const deck = buildBridgeDeck(frame, materialLib, {
    name: 'HongguangDeck',
    widthProfile,
    girderDepth,
    wingEdgeThickness: 0.52,
    soffitWidth: Math.max(9.5, widthProfile.midOuterW - 4.8),
    extendStart: d.extendStart,
    extendEnd: d.extendEnd,
    lampMode: 'sides',
    lampSpacing: 26,
    lampHeight: 7.4,
    skipLampFn: (s) => Math.abs(s - sTowerN) < 12 || Math.abs(s - sTowerS) < 12,
  });
  group.add(deck);

  // 2. 主缆三维轨迹函数（纵断面抛物线 + 横断面在边跨平滑内收对齐桥头护栏外缘！）
  function cableY(s) {
    const saddleOffset = 0.85;
    if (s <= sTowerN) {
      const u = Math.max(0, Math.min(1, (s - sAnchN) / (sTowerN - sAnchN)));
      return yAnchN + (towerTopN + saddleOffset - yAnchN) * Math.pow(u, 1.24);
    }
    if (s >= sTowerS) {
      const u = Math.max(0, Math.min(1, (sAnchS - s) / (sAnchS - sTowerS)));
      return yAnchS + (towerTopS + saddleOffset - yAnchS) * Math.pow(u, 1.24);
    }
    const u = (s - sTowerN) / (sTowerS - sTowerN);
    const chordY = (towerTopN + saddleOffset) * (1 - u) + (towerTopS + saddleOffset) * u;
    const midChord = (towerTopN + towerTopS) * 0.5 + saddleOffset;
    const sag = Math.max(22, midChord - yMidCable);
    return chordY - sag * 4 * u * (1 - u);
  }

  function cableT(s) {
    if (s <= sTowerN) {
      const u = Math.max(0, Math.min(1, (s - sAnchN) / (sTowerN - sAnchN)));
      return tAnchN + (tTopLegN - tAnchN) * u;
    }
    if (s >= sTowerS) {
      const u = Math.max(0, Math.min(1, (s - sTowerS) / (sAnchS - sTowerS)));
      return tTopLegS + (tAnchS - tTopLegS) * u;
    }
    const u = (s - sTowerN) / (sTowerS - sTowerN);
    return tTopLegN + (tTopLegS - tTopLegN) * u;
  }

  // 3. 南北两座标志性【纯白拱门实体塔冠主塔】（含半圆拱门洞 + 朱红桥名带 + 破冰承台）
  const pierBaseCol = new GeometryCollector();
  const concreteCol = new GeometryCollector();
  const towerWhiteCol = new GeometryCollector();
  const crimsonAccentCol = new GeometryCollector();
  const saddleCol = new GeometryCollector();

  const towerSpecs = [
    { s: sTowerN, topY: towerTopN, tBaseLeg: tBaseLegN, tTopLeg: tTopLegN },
    { s: sTowerS, topY: towerTopS, tBaseLeg: tBaseLegS, tTopLeg: tTopLegS },
  ];

  for (const tw of towerSpecs) {
    const { s, topY, tBaseLeg, tTopLeg } = tw;
    const dY = frame.deckY(s);
    const [cx, , cz] = frame.toWorld(s, 0, 0);
    const capWaterY = WATER_Y + 2.0;
    const plinthTopY = WATER_Y + 3.0;

    // 3a. 宽大整体式水下破冰承台（深埋至 -12.5m）
    const pileHalfS = 4.6;
    const pileHalfT = tBaseLeg + 3.2;
    const pileBot = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      pileHalfS + 0.6, pileHalfT + 0.5, 4.0
    );
    const pileTop = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      pileHalfS, pileHalfT, 3.4
    );
    pierBaseCol.pushPrism(pileBot, PIER_BASE_Y, pileTop, capWaterY, true, true);

    const stepTop = makeCutwaterPolygon(
      cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      pileHalfS - 0.45, pileHalfT - 0.45, 2.8
    );
    pierBaseCol.pushPrism(pileTop, capWaterY, stepTop, plinthTopY, false, true);

    // 3b. 左右两根微内收纯白倒角主塔柱
    for (const side of [-1, 1]) {
      const [bx, , bz] = frame.toWorld(s, side * tBaseLeg, 0);
      const [tx, , tz] = frame.toWorld(s, side * tTopLeg, 0);

      const pedBot = makeChamferedRectPolygon(
        bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        2.50, 1.85, 0.40
      );
      const pedTop = makeChamferedRectPolygon(
        bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        2.15, 1.58, 0.34
      );
      concreteCol.pushPrism(pedBot, plinthTopY - 0.05, pedTop, dY - 0.55, true, true);

      const legTopRing = makeChamferedRectPolygon(
        tx, tz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.62, 1.34, 0.28
      );
      towerWhiteCol.pushPrism(pedTop, dY - 0.60, legTopRing, topY, false, true);

      const crownBot = makeChamferedRectPolygon(
        tx, tz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.88, 1.54, 0.30
      );
      const crownTop = makeChamferedRectPolygon(
        tx, tz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.74, 1.42, 0.28
      );
      towerWhiteCol.pushPrism(crownBot, topY - 1.15, crownTop, topY + 0.12, true, true);

      const sadBot = makeChamferedRectPolygon(
        tx, tz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.60, 0.88, 0.22
      );
      const sadTop = makeChamferedRectPolygon(
        tx, tz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.15, 0.68, 0.18
      );
      saddleCol.pushPrism(sadBot, topY + 0.08, sadTop, topY + 1.55, true, true);
    }

    // 3c. 下横梁（桥下托举钢箱加劲梁）
    const lowerBeamTop = dY - girderDepth + 0.28;
    const lowerBeamBot = lowerBeamTop - 2.35;
    concreteCol.pushBridgeBox(frame, s - 1.55, s + 1.55, -tBaseLeg, tBaseLeg, lowerBeamBot, lowerBeamTop);

    // 3d. 标志性【实体纯白圆弧拱门塔冠】（半圆大拱门洞 + 顶檐压顶）
    const archSpringY = dY + 38.0;
    const archRise = 13.4;
    const headerTopY = dY + 56.8;
    const halfSHeader = 1.25;
    const archHalfSpan = tTopLeg - 0.82;
    const archSegs = 20;

    for (let k = 0; k < archSegs; k++) {
      const a0 = (k / archSegs) * Math.PI;
      const a1 = ((k + 1) / archSegs) * Math.PI;
      const t0 = -Math.cos(a0) * archHalfSpan;
      const y0 = archSpringY + Math.sin(a0) * archRise;
      const t1 = -Math.cos(a1) * archHalfSpan;
      const y1 = archSpringY + Math.sin(a1) * archRise;

      const f00 = frame.toWorld(s + halfSHeader, t0, y0);
      const f10 = frame.toWorld(s + halfSHeader, t1, y1);
      const f11 = frame.toWorld(s + halfSHeader, t1, headerTopY);
      const f01 = frame.toWorld(s + halfSHeader, t0, headerTopY);
      towerWhiteCol.pushQuadOriented(f00, f10, f11, f01, frame.dirX, 0, frame.dirZ);

      const b00 = frame.toWorld(s - halfSHeader, t0, y0);
      const b10 = frame.toWorld(s - halfSHeader, t1, y1);
      const b11 = frame.toWorld(s - halfSHeader, t1, headerTopY);
      const b01 = frame.toWorld(s - halfSHeader, t0, headerTopY);
      towerWhiteCol.pushQuadOriented(b10, b00, b01, b11, -frame.dirX, 0, -frame.dirZ);

      towerWhiteCol.pushUpQuad(b01, b11, f11, f01);

      const midA = (a0 + a1) * 0.5;
      const inT = Math.cos(midA);
      const inY = -Math.sin(midA);
      concreteCol.pushQuadOriented(
        b00, f00, f10, b10,
        frame.rightX * inT, inY, frame.rightZ * inT
      );
    }

    towerWhiteCol.pushBridgeBox(
      frame,
      s - halfSHeader - 0.24,
      s + halfSHeader + 0.24,
      -tTopLeg - 0.12,
      tTopLeg + 0.12,
      headerTopY - 0.35,
      headerTopY + 0.42
    );

    // 3e. 朱红“红光大桥”桥名牌匾饰带
    const plaqueHalfT = archHalfSpan * 0.62;
    const plaqueY0 = dY + 53.15;
    const plaqueY1 = dY + 54.65;
    crimsonAccentCol.pushBridgeBox(
      frame,
      s + halfSHeader - 0.02,
      s + halfSHeader + 0.16,
      -plaqueHalfT,
      plaqueHalfT,
      plaqueY0,
      plaqueY1
    );
    crimsonAccentCol.pushBridgeBox(
      frame,
      s - halfSHeader - 0.16,
      s - halfSHeader + 0.02,
      -plaqueHalfT,
      plaqueHalfT,
      plaqueY0,
      plaqueY1
    );
  }

  // 4. 南北岸桥下重力式锚碇 + 桥面齐平散索端座（严格收在 <= halfTotalAt(s) 以内，s=0/L 零外凸！）
  const anchorSpecs = [
    { sCenter: 2.2, sEdge: sAnchN, yTop: yAnchN + 0.55 },
    { sCenter: L - 2.2, sEdge: sAnchS, yTop: yAnchS + 0.55 },
  ];
  for (const anc of anchorSpecs) {
    const ht = halfTotalAt(anc.sCenter);
    const [ax, , az] = frame.toWorld(anc.sCenter, 0, 0);
    // 桥下重力锚碇墩台（严格位于箱梁底板下方，横向 <= ht - 0.15，绝不外凸！）
    const abutBot = makeChamferedRectPolygon(
      ax, az, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      2.1, ht - 0.15, 0.35
    );
    const abutTop = makeChamferedRectPolygon(
      ax, az, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      1.9, ht - 0.25, 0.30
    );
    pierBaseCol.pushPrism(abutBot, PIER_BASE_Y, abutTop, frame.deckY(anc.sCenter) - girderDepth + 0.25, true, true);

    // 桥面护栏带内的紧凑纯白锚固端帽（外表面严格齐平 ±halfTotalAt(s)，宽 0.66m）
    const htEnd = halfTotalAt(anc.sEdge);
    const capHalfW = 0.33;
    for (const side of [-1, 1]) {
      const tCenter = side * (htEnd - capHalfW);
      const [bx, , bz] = frame.toWorld(anc.sEdge + (anc.sEdge < L * 0.5 ? 0.55 : -0.55), tCenter, 0);
      const capBot = makeChamferedRectPolygon(
        bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        1.15, capHalfW, 0.12
      );
      const capTop = makeChamferedRectPolygon(
        bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
        0.92, capHalfW * 0.90, 0.10
      );
      towerWhiteCol.pushPrism(capBot, frame.deckY(anc.sEdge) - 0.35, capTop, anc.yTop + 0.45, true, true);
    }
  }

  // 5. 标志性【朱红双幅大垂度抛物线主缆】
  const mainCableMat = getBridgeMaterial(materialLib, 'bridgeArchAccent', 'bridgeCable');
  const suspenderWhiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'bridgeCable');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');

  const spanConfigs = [
    { name: 'NorthBackstay', s0: sAnchN, s1: sTowerN, segs: 22 },
    { name: 'MainSpan', s0: sTowerN, s1: sTowerS, segs: 56 },
    { name: 'SouthBackstay', s0: sTowerS, s1: sAnchS, segs: 22 },
  ];

  for (const side of [-1, 1]) {
    for (const sp of spanConfigs) {
      const pts = [];
      for (let i = 0; i <= sp.segs; i++) {
        const u = i / sp.segs;
        const s = sp.s0 + (sp.s1 - sp.s0) * u;
        pts.push(frame.toWorld(s, side * cableT(s), cableY(s)));
      }
      const cableMesh = buildBoxTubeAlongPoints(pts, 0.80, 0.80, mainCableMat, {
        name: `HongguangMainCable_${side > 0 ? 'R' : 'L'}_${sp.name}`,
        sides: 8,
        upHint: [0, 1, 0],
        capEnds: true,
      });
      if (cableMesh) group.add(cableMesh);
    }
  }

  // 6. 密排【纯白垂直悬索吊杆】+ 主缆索夹 + 桥面锚固牛腿（严格跟随 cableT(s) 与 halfTotalAt(s)）
  const hangerSegments = [];
  const clampSegments = [];
  const bracketSegments = [];
  const hangerSpacing = 9.0;

  const hangerRanges = [
    [sAnchN + 11.0, sTowerN - 6.0],
    [sTowerN + 7.0, sTowerS - 7.0],
    [sTowerS + 6.0, sAnchS - 11.0],
  ];

  for (const [rs0, rs1] of hangerRanges) {
    const count = Math.max(2, Math.round((rs1 - rs0) / hangerSpacing));
    for (let i = 0; i <= count; i++) {
      const s = rs0 + ((rs1 - rs0) * i) / count;
      const cY = cableY(s);
      const dY = frame.deckY(s);
      if (cY - dY < 1.35) continue;

      const tC = cableT(s);
      const ht = halfTotalAt(s);
      for (const side of [-1, 1]) {
        const tPos = side * tC;
        const tEdge = side * (ht - 0.15);
        hangerSegments.push({
          a: frame.toWorld(s, tPos, dY - 0.40),
          b: frame.toWorld(s, tPos, cY),
          radius: 0.105,
        });
        clampSegments.push({
          a: frame.toWorld(s - 0.52, tPos, cY),
          b: frame.toWorld(s + 0.52, tPos, cY),
          width: 0.98,
          depth: 0.98,
        });
        if (tC > ht - 0.10) {
          bracketSegments.push({
            a: frame.toWorld(s, tEdge, dY - 0.48),
            b: frame.toWorld(s, tPos + side * 0.20, dY - 0.48),
            width: 0.40,
            depth: 0.44,
          });
        }
      }
    }
  }

  const hangersInst = buildCablesInstanced(hangerSegments, 0.105, suspenderWhiteMat, 'HongguangSuspenders', 6);
  if (hangersInst) group.add(hangersInst);

  const clampsInst = buildStrutsInstanced(clampSegments, 0.98, 0.98, suspenderWhiteMat, 'HongguangCableClamps');
  if (clampsInst) group.add(clampsInst);

  const bracketsInst = buildStrutsInstanced(
    bracketSegments,
    0.40,
    0.44,
    getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb'),
    'HongguangHangerBrackets'
  );
  if (bracketsInst) group.add(bracketsInst);

  // 7. 组装主塔、承台、拱门与朱红桥名带网格
  const pierMesh = pierBaseCol.toMesh(getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall'), {
    name: 'HongguangTowerPileCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierMesh) group.add(pierMesh);

  const concreteMesh = concreteCol.toMesh(getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb'), {
    name: 'HongguangTowerPedestalsAndSoffits',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (concreteMesh) group.add(concreteMesh);

  const towerMesh = towerWhiteCol.toMesh(suspenderWhiteMat, {
    name: 'HongguangArchedPortalTowers',
    outlineMaterial: outlineMat,
    outlineAngle: 24,
  });
  if (towerMesh) group.add(towerMesh);

  const plaqueMesh = crimsonAccentCol.toMesh(mainCableMat, {
    name: 'HongguangRedNameplates',
    outlineMaterial: outlineMat,
    outlineAngle: 28,
  });
  if (plaqueMesh) group.add(plaqueMesh);

  const saddleMesh = saddleCol.toMesh(getBridgeMaterial(materialLib, 'bridgeSteelTruss', 'roadLampPole'), {
    name: 'HongguangCableSaddles',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (saddleMesh) group.add(saddleMesh);

  group.userData = {
    bridgeId: 'HongguangBridge',
    spanLength: L,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    totalWidth: widthProfile.midOuterW,
    towerCount: 2,
    suspenderCount: hangerSegments.length,
  };

  return group;
}
