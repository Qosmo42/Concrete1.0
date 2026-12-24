import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  GeometryCollector,
  getBridgeMaterial,
  makeStadiumPolygon,
  buildArchRib,
  buildStrutsMerged,
  buildStrutsInstanced,
  buildCablesInstanced,
  buildBridgeDeck,
  buildRiverPier,
  buildShoreAbutmentPylons,
} from './BridgeKit.js';

/**
 * 壶东大桥（HudongBridge）— 柳州北段东河道标志性：五跨暖米色上承式开腹混凝土连拱桥
 * - 桥头/桥尾外缘严格按 startOuterW/endOuterW（21.51m W -> 22.89m E）线性变宽对齐两岸引道外缘（±0.00m），
 *   人行道内嵌于马路外宽内（跨中 1.55m，两岸 14m 平顺收分至 0m），陶红护栏严格沿 halfTotalAt(s) 走线！
 * - 五跨挺拔通透暖米色开腹双主拱肋（tRib = 7.2m 适配 22.2m 箱梁，拱矢高 7.4~8.8m）+ 6 座圆端破冰墩 +
 *   中置青蓝双臂路灯（bridgeCapTeal）+ 齐平零外凸桥头石柱。
 */

const HUDONG_DEFAULTS = {
  startPt: [150.10, -2395.72],
  endPt: [632.33, -2407.01],
  startY: 4.188,
  endY: 4.188,
  totalAsphaltW: 21.30,
  startOuterW: 21.51,
  endOuterW: 22.89,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
};

export function createHudongBridge(docking, mapCtx, materialLib) {
  const norm = normalizeDocking(docking, HUDONG_DEFAULTS);

  const frame = makeBridgeFrame(norm.startPt, norm.endPt, {
    startY: norm.startY,
    endY: norm.endY,
    camber: 2.90,
  });

  const group = new THREE.Group();
  group.name = 'HudongBridge';

  const parapetWidth = 0.45;
  const sidewalkWidth = 1.55;
  const medianWidth = 0.85;
  const girderDepth = 1.42;
  const deckOverlapLift = 0.002;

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

  const creamMat = getBridgeMaterial(materialLib, 'bridgeCream', 'bridgeConcrete');
  const railRedMat = getBridgeMaterial(materialLib, 'bridgeRailRed', 'bridgeRailing');
  const lampBlueMat = getBridgeMaterial(materialLib, 'bridgeCapTeal', 'roadLampPole');
  const lampHeadMat = getBridgeMaterial(materialLib, 'roadLampHead', 'bridgeTowerWhite');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  // 1. 线性变宽暖米色箱梁底盘 + 严格沿 halfTotalAt(s) 走线的标志性陶红色护栏！
  const deckGroup = buildBridgeDeck(frame, materialLib, {
    name: 'HudongDeck',
    widthProfile,
    medianWidth,
    girderDepth,
    deckOverlapLift,
    girderMaterial: creamMat,
    railingMaterial: railRedMat,
    soffitWidth: widthProfile.midOuterW * 0.72,
    wingEdgeThickness: 0.42,
    extendStart: norm.extendStart,
    extendEnd: norm.extendEnd,
    railings: true,
    lamps: false,
  });
  group.add(deckGroup);

  // 2. 壶东标志性中置青蓝双臂路灯（bridgeCapTeal 蓝灰灯杆与优雅双挑臂 + 纯白双灯头）
  const lampPoles = [];
  const lampHeads = [];
  const lampSpacing = 24.0;
  const lampHeight = 7.4;
  const lampCount = Math.max(4, Math.floor((frame.length - 20) / lampSpacing));
  const lampStart = (frame.length - (lampCount - 1) * lampSpacing) * 0.5;
  for (let i = 0; i < lampCount; i++) {
    const s = lampStart + i * lampSpacing;
    const y = frame.deckY(s) + deckOverlapLift + 0.34;
    const topY = y + lampHeight;
    lampPoles.push({
      a: frame.toWorld(s, 0, y),
      b: frame.toWorld(s, 0, topY),
      radius: 0.13,
    });
    for (const side of [-1, 1]) {
      lampPoles.push({
        a: frame.toWorld(s, 0, topY - 0.35),
        b: frame.toWorld(s, side * 1.95, topY + 0.22),
        radius: 0.08,
      });
      lampHeads.push({
        a: frame.toWorld(s, side * 1.68, topY + 0.18),
        b: frame.toWorld(s, side * 2.38, topY + 0.18),
        width: 0.42,
        depth: 0.20,
      });
    }
  }
  const lampPoleInst = buildCablesInstanced(lampPoles, 0.12, lampBlueMat, 'HudongCentralBlueLampPoles', 6);
  if (lampPoleInst) group.add(lampPoleInst);
  const lampHeadInst = buildStrutsInstanced(lampHeads, 0.42, 0.20, lampHeadMat, 'HudongCentralLampHeads');
  if (lampHeadInst) group.add(lampHeadInst);

  // 3. 6 座圆端破冰河中拱墩（拱肋中心距微调为 tRib = 7.2m，完美适配 ~22.2m 箱梁底宽！）
  const pierFractions = [0.03, 0.218, 0.406, 0.594, 0.782, 0.97];
  const pierS = pierFractions.map((u) => frame.length * u);
  const archSpringY = WATER_Y + 1.55;
  const pierSeatTopY = WATER_Y + 2.45;
  const tRib = 7.2;

  const skewbackCol = new GeometryCollector();
  const spandrelCol = new GeometryCollector();

  for (let i = 0; i < pierS.length; i++) {
    const sp = pierS[i];
    const wHere = widthProfile.totalWidthAt(sp);
    const htHere = wHere * 0.5;
    const deckYHere = frame.deckY(sp);
    const soffitY = deckYHere - girderDepth + 0.22;

    const riverPier = buildRiverPier(frame, materialLib, {
      name: `HudongRiverPier_${i + 1}`,
      s: sp,
      style: 'stadium',
      width: wHere * 0.84,
      thickness: 4.6,
      baseY: PIER_BASE_Y,
      topY: pierSeatTopY,
      pileCapTopY: WATER_Y + 1.15,
      cutwaterNose: 3.2,
    });
    group.add(riverPier);

    const [px, , pz] = frame.toWorld(sp, 0, 0);
    const seatBot = makeStadiumPolygon(
      px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      2.9, wHere * 0.45, 12
    );
    const seatTop = makeStadiumPolygon(
      px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      2.5, wHere * 0.43, 12
    );
    skewbackCol.pushPrism(seatBot, pierSeatTopY - 0.15, seatTop, pierSeatTopY + 0.95, false, true);

    // 墩顶双排架立柱（严格内收于箱梁底宽以内）
    const colTs = [-tRib - 1.6, -tRib + 1.6, tRib - 1.6, tRib + 1.6];
    for (const tc of colTs) {
      spandrelCol.pushBridgeBox(
        frame, sp - 0.85, sp + 0.85, tc - 0.60, tc + 0.60, pierSeatTopY + 0.75, soffitY
      );
    }
    spandrelCol.pushBridgeBox(
      frame, sp - 1.20, sp + 1.20, -htHere + 1.1, htHere - 1.1, soffitY - 1.15, soffitY + 0.12
    );
    // 仅在 4 座江心内部主墩设微挑壁柱节奏（两端岸边墩保持 0.00m 齐平！）
    if (i > 0 && i < pierS.length - 1) {
      for (const side of [-1, 1]) {
        const tIn = side * (htHere - 0.10);
        const tOut = side * (htHere + 0.55);
        skewbackCol.pushBridgeBox(
          frame, sp - 2.1, sp + 2.1, Math.min(tIn, tOut), Math.max(tIn, tOut),
          deckYHere - 0.75, deckYHere + 0.26
        );
      }
    }
  }

  // 4. 五跨连续暖米色开腹双主拱肋 + 每跨 9 对拱上立柱 + 拱肋横系梁
  const archGroup = new THREE.Group();
  archGroup.name = 'HudongFiveOpenArches';
  const bracingSegments = [];

  for (let spanIdx = 0; spanIdx < 5; spanIdx++) {
    const sA = pierS[spanIdx];
    const sB = pierS[spanIdx + 1];
    const clearOff = 2.05;
    const sStart = sA + clearOff;
    const sEnd = sB - clearOff;
    const spanL = sEnd - sStart;
    const sMid = (sStart + sEnd) * 0.5;

    const crownY = frame.deckY(sMid) - girderDepth - 0.38;
    const rise = Math.max(6.8, crownY - archSpringY);
    const archYFn = (u) => archSpringY + rise * 4 * u * (1 - u);

    for (const side of [-1, 1]) {
      const ribMesh = buildArchRib(frame, materialLib, {
        name: `HudongArchRib_S${spanIdx + 1}_${side < 0 ? 'N' : 'S'}`,
        sStart: sStart - 0.75,
        sEnd: sEnd + 0.75,
        tOffset: side * tRib,
        yFn: (u) => archYFn(u),
        ribWidth: 2.35,
        ribHeightFn: (u) => {
          const xi = Math.abs(2 * u - 1);
          return 1.35 + 0.70 * xi * xi;
        },
        segments: 34,
        sides: 'chamfer',
        material: creamMat,
        outline: true,
        outlineAngle: 26,
      });
      if (ribMesh) archGroup.add(ribMesh);
    }

    for (const side of [-1, 1]) {
      spandrelCol.pushBridgeBox(
        frame, sMid - 3.0, sMid + 3.0, side * tRib - 1.15, side * tRib + 1.15,
        crownY - 0.35, frame.deckY(sMid) - girderDepth + 0.20
      );
    }

    for (let k = 1; k <= 9; k++) {
      if (k === 5) continue;
      const u = k / 10;
      const sCol = sStart + spanL * u;
      const yArch = archYFn(u);
      const yDeckBot = frame.deckY(sCol) - girderDepth + 0.22;
      if (yDeckBot - yArch < 0.55) continue;

      for (const side of [-1, 1]) {
        const tc = side * tRib;
        spandrelCol.pushBridgeBox(
          frame, sCol - 0.44, sCol + 0.44, tc - 0.76, tc + 0.76, yArch - 0.35, yDeckBot
        );
      }
      const capH = Math.min(0.80, Math.max(0.42, (yDeckBot - yArch) * 0.35));
      const capHalfT = Math.min(tRib + 2.4, halfTotalAt(sCol) - 1.2);
      spandrelCol.pushBridgeBox(
        frame, sCol - 0.48, sCol + 0.48, -capHalfT, capHalfT, yDeckBot - capH, yDeckBot + 0.06
      );
      if (yDeckBot - yArch > 4.0) {
        const midTieY = yArch + (yDeckBot - yArch) * 0.48;
        bracingSegments.push({
          a: frame.toWorld(sCol, -tRib, midTieY),
          b: frame.toWorld(sCol, tRib, midTieY),
          width: 0.56,
          depth: 0.60,
        });
      }
    }

    for (const u of [0.16, 0.28, 0.72, 0.84]) {
      const sBrc = sStart + spanL * u;
      const yBrc = archYFn(u);
      bracingSegments.push({
        a: frame.toWorld(sBrc, -tRib + 0.9, yBrc),
        b: frame.toWorld(sBrc, tRib - 0.9, yBrc),
        width: 0.78,
        depth: 0.70,
      });
    }
  }
  group.add(archGroup);

  const skewbackMesh = skewbackCol.toMesh(creamMat, {
    name: 'HudongPierCapsAndSkewbacks',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (skewbackMesh) group.add(skewbackMesh);

  const spandrelMesh = spandrelCol.toMesh(concreteMat, {
    name: 'HudongSpandrelColumns',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 28,
  });
  if (spandrelMesh) group.add(spandrelMesh);

  const bracingMesh = buildStrutsMerged(bracingSegments, 0.78, 0.70, creamMat, {
    name: 'HudongArchCrossBracing',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 28,
  });
  if (bracingMesh) group.add(bracingMesh);

  // 5. 两岸桥头端柱（严格齐平内收 <= halfTotalAt(s)，0.00m 零外凸！）
  group.add(
    buildShoreAbutmentPylons(frame, materialLib, {
      name: 'HudongShorePylons',
      widthProfile,
      pylonWidth: 0.64,
      pylonLength: 1.45,
      pylonHeight: 3.2,
      positionsS: [1.4, frame.length - 1.4],
    })
  );

  group.userData = {
    bridgeName: 'HudongBridge',
    label: '壶东大桥',
    spanLength: frame.length,
    startOuterW: widthProfile.startOuterW,
    endOuterW: widthProfile.endOuterW,
    totalWidth: widthProfile.midOuterW,
    archSpans: 5,
    pierCount: pierS.length,
  };

  return group;
}
