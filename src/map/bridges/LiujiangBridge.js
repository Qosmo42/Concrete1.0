import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  GeometryCollector,
  getBridgeMaterial,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  makeChamferedRectPolygon,
  buildBridgeDeck,
  buildRiverPier,
  buildCablesInstanced,
  buildStrutsInstanced,
} from './BridgeKit.js';

/**
 * 柳州柳江大桥（LiujiangBridge）— 1968 年林元培大师设计四跨预应力混凝土 T 型悬臂加挂梁大桥
 * 严格对齐两岸马路外缘（startOuterW / endOuterW 线性变宽 + 跨中 1.45m 内收人行道两端平滑收零，0.00m 零大耳朵）：
 * 1. 四跨变截面抛物线深加腋 T 构箱梁（u = 0.25, 0.50, 0.75，墩顶深 5.80m 收薄至跨中挂梁 1.50m）；
 * 2. 3 座实心八角倒角横江刀片独体墩（承台深埋 y = -12.5m）；
 * 3. 双侧均布复古双球郁金香艺术灯柱（端头收分区自动避让）；
 * 4. 河墩上方雅致浅挑观景台（随 halfTotalAt(s) 同步）+ 1968 年代感南北桥头石砌纪念柱（外侧面严格齐平 halfTotalAt(s) 零外凸）；
 * 5. 北桥头东侧（面向风情港，-t 侧）观景挑台与折跑下江人行石梯，与桥头 s=0 切面保持清晰建筑间距。
 */

const LIUJIANG_DEFAULTS = {
  startPt: [-590.38, 529.24],
  endPt: [-601.91, 785.62],
  startY: 4.176,
  endY: 4.176,
  totalAsphaltW: 17.80,
  startOuterW: 18.34,
  endOuterW: 19.07,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
  camber: 1.60,
};

export function createLiujiangBridge(docking, mapCtx, materialLib) {
  const spec = normalizeDocking(docking, LIUJIANG_DEFAULTS);
  const frame = makeBridgeFrame(spec.startPt, spec.endPt, {
    startY: spec.startY,
    endY: spec.endY,
    camber: spec.camber,
  });

  const group = new THREE.Group();
  group.name = 'LiujiangBridge';

  const L = frame.length;
  const parapetWidth = 0.45;
  const sidewalkMid = 1.45;
  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: spec.startOuterW,
    endOuterW: spec.endOuterW,
    sidewalkWidth: sidewalkMid,
    sidewalkStart: spec.sidewalkStart,
    sidewalkEnd: spec.sidewalkEnd,
    parapetWidth,
    sidewalkTaperLen: 14,
  });
  const { halfTotalAt, halfParapetCenterAt } = widthProfile;

  // 3 座主河墩落位 u = 0.25, 0.50, 0.75
  const pierSList = [L * 0.25, L * 0.50, L * 0.75];
  const bayHalfS = 4.2;

  // 北桥头东侧（面向风情港，side = -1）人行接梯开口区间（避开 s = 0..3.5 桥头对齐拼接区与端柱！）
  const stairOpenS0 = 4.0;
  const stairOpenS1 = 9.4;

  // 1968 林元培 T 构大跨深加腋抛物线梁高函数：墩顶 5.80m -> 跨中挂梁 1.50m
  const haunchRadius = 31.5;
  function girderDepthFn(s) {
    let minD = Infinity;
    for (let i = 0; i < pierSList.length; i++) {
      const d = Math.abs(s - pierSList[i]);
      if (d < minD) minD = d;
    }
    if (minD >= haunchRadius) return 1.50;
    const u = 1 - minD / haunchRadius;
    return 1.50 + 4.30 * Math.pow(u, 2.05);
  }

  function skipRailingFn(s, side) {
    for (let i = 0; i < pierSList.length; i++) {
      if (Math.abs(s - pierSList[i]) < bayHalfS - 0.15) return true;
    }
    if (side === -1 && s >= stairOpenS0 && s <= stairOpenS1) return true;
    return false;
  }

  // 1. 深加腋变截面悬臂箱梁桥面（s=0/L 严格齐平两岸马路外缘 0.00m！）
  const deckGroup = buildBridgeDeck(frame, materialLib, {
    name: 'LiujiangTFrameDeck',
    widthProfile,
    medianWidth: 0,
    extendStart: spec.extendStart,
    extendEnd: spec.extendEnd,
    girderDepthFn,
    wingEdgeThickness: 0.68,
    soffitWidth: widthProfile.midOuterW * 0.58,
    skipRailingFn,
    lamps: false,
    segments: 96,
  });
  group.add(deckGroup);

  // 2. 3 座实心八角倒角横江刀片独体墩（宽按实测箱梁宽自适应，承台深埋 y = -12.5m）
  for (let i = 0; i < pierSList.length; i++) {
    const ps = pierSList[i];
    const pier = buildRiverPier(frame, materialLib, {
      name: `LiujiangBladePier_${i + 1}`,
      s: ps,
      style: 'blade',
      width: Math.max(12.5, widthProfile.totalWidthAt(ps) - 2.6),
      thickness: 4.1,
      girderDepth: girderDepthFn(ps) - 0.25,
      pileCapTopY: WATER_Y + 1.35,
      cutwaterNose: 2.8,
      baseY: PIER_BASE_Y,
    });
    group.add(pier);
  }

  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const towerWhiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  const sidewalkMat = getBridgeMaterial(materialLib, 'roadSidewalk');
  const curbMat = getBridgeMaterial(materialLib, 'roadCurb');
  const railingMat = getBridgeMaterial(materialLib, 'bridgeRailing', 'roadGuardrail');
  const lampPoleMat = getBridgeMaterial(materialLib, 'roadLampPole');
  const lampHeadMat = getBridgeMaterial(materialLib, 'roadLampHead');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  // 3. 标志性双球郁金香复古路灯柱（避让两端 16m 人行道收分区，精准站立人行道内）
  const vintageLampPoles = [];
  const vintageLampGlobes = [];
  const lampStep = 26.0;
  const lampMargin = 16.0;
  const usableLampLen = Math.max(0, L - 2 * lampMargin);
  const nLamps = Math.max(4, Math.floor(usableLampLen / lampStep) + 1);
  const lampStart = lampMargin + (usableLampLen - (nLamps - 1) * lampStep) * 0.5;

  for (let i = 0; i < nLamps; i++) {
    const s = lampStart + i * lampStep;
    const y = frame.deckY(s) + 0.002 + 0.24;
    const ht = halfTotalAt(s);
    for (const side of [-1, 1]) {
      const tEdge = side * (ht - parapetWidth - 0.26);
      const foot = frame.toWorld(s, tEdge, y);
      const top = frame.toWorld(s, tEdge, y + 6.4);
      const armTip = frame.toWorld(s, tEdge - side * 1.35, y + 7.25);

      vintageLampPoles.push(
        { a: foot, b: top, radius: 0.11 },
        { a: top, b: armTip, radius: 0.075 }
      );
      vintageLampGlobes.push(
        { a: [top[0], top[1] - 0.05, top[2]], b: [top[0], top[1] + 0.45, top[2]], radius: 0.22 },
        { a: [armTip[0], armTip[1] - 0.05, armTip[2]], b: [armTip[0], armTip[1] + 0.45, armTip[2]], radius: 0.22 }
      );
    }
  }

  // 4. 河墩上方雅致浅挑观景平台（+1.15m 精细挑出，严格随 halfTotalAt(ps) 同步）
  const bayConcreteCol = new GeometryCollector();
  const bayWalkCol = new GeometryCollector();
  const bayRailCol = new GeometryCollector();
  const bayPostSegs = [];

  const bayOut = 1.15;
  const bayOuterHalfS = 2.8;

  for (const ps of pierSList) {
    const y = frame.deckY(ps) + 0.002;
    const swY = y + 0.24;
    const htA = halfTotalAt(ps - bayHalfS);
    const htB = halfTotalAt(ps + bayHalfS);
    const htMid = halfTotalAt(ps);
    for (const side of [-1, 1]) {
      const tInA = side * (htA - parapetWidth);
      const tInB = side * (htB - parapetWidth);
      const tEdgeA = side * htA;
      const tEdgeB = side * htB;
      const tOut = side * (htMid + bayOut);

      const p0 = frame.toWorld(ps - bayHalfS, tInA, swY);
      const p1 = frame.toWorld(ps + bayHalfS, tInB, swY);
      const p2 = frame.toWorld(ps + bayOuterHalfS, tOut, swY);
      const p3 = frame.toWorld(ps - bayOuterHalfS, tOut, swY);
      bayWalkCol.pushUpQuad(p0, p1, p2, p3);

      const botRing = [
        [frame.toWorld(ps - bayHalfS, tEdgeA - side * 0.35, 0)[0], frame.toWorld(ps - bayHalfS, tEdgeA - side * 0.35, 0)[2]],
        [frame.toWorld(ps + bayHalfS, tEdgeB - side * 0.35, 0)[0], frame.toWorld(ps + bayHalfS, tEdgeB - side * 0.35, 0)[2]],
        [frame.toWorld(ps + bayOuterHalfS * 0.72, side * (htMid + 0.35), 0)[0], frame.toWorld(ps + bayOuterHalfS * 0.72, side * (htMid + 0.35), 0)[2]],
        [frame.toWorld(ps - bayOuterHalfS * 0.72, side * (htMid + 0.35), 0)[0], frame.toWorld(ps - bayOuterHalfS * 0.72, side * (htMid + 0.35), 0)[2]],
      ];
      const topRing = [
        [p0[0], p0[2]],
        [p1[0], p1[2]],
        [p2[0], p2[2]],
        [p3[0], p3[2]],
      ];
      bayConcreteCol.pushPrism(botRing, y - 1.55, topRing, swY - 0.02, true, false);

      const railPts = [
        frame.toWorld(ps - bayHalfS, side * halfParapetCenterAt(ps - bayHalfS), swY),
        frame.toWorld(ps - bayOuterHalfS, tOut - side * 0.16, swY),
        frame.toWorld(ps + bayOuterHalfS, tOut - side * 0.16, swY),
        frame.toWorld(ps + bayHalfS, side * halfParapetCenterAt(ps + bayHalfS), swY),
      ];
      for (let k = 0; k < 3; k++) {
        const a = railPts[k];
        const b = railPts[k + 1];
        bayRailCol.pushStrut([a[0], a[1] + 0.22, a[2]], [b[0], b[1] + 0.22, b[2]], 0.22, 0.42);
        bayRailCol.pushStrut([a[0], a[1] + 1.14, a[2]], [b[0], b[1] + 1.14, b[2]], 0.14, 0.11);
        bayRailCol.pushStrut([a[0], a[1] + 0.78, a[2]], [b[0], b[1] + 0.78, b[2]], 0.08, 0.06);
        const steps = 3;
        for (let m = 0; m <= steps; m++) {
          const u = m / steps;
          const x = a[0] + (b[0] - a[0]) * u;
          const z = a[2] + (b[2] - a[2]) * u;
          const isCorner = m === 0 || m === steps;
          bayPostSegs.push({
            a: [x, swY + 0.40, z],
            b: [x, swY + 1.18 + (isCorner ? 0.08 : 0), z],
            width: isCorner ? 0.20 : 0.08,
            depth: isCorner ? 0.20 : 0.08,
          });
        }
      }
    }
  }

  // 5. 1968 年代感南北桥头石砌纪念柱（按 #71 要求置于 s = 1.2 / L - 1.2，外表面严格齐平 halfTotalAt(s) 零外凸！）
  const pylonBodyCol = new GeometryCollector();
  const pylonAccentCol = new GeometryCollector();
  const pylonHalfT = 0.31; // 总宽 0.62m，外侧面精确落在 ±halfTotalAt(s)
  for (const sPylon of [1.2, L - 1.2]) {
    const y = frame.deckY(sPylon);
    const ht = halfTotalAt(sPylon);
    for (const side of [-1, 1]) {
      const tPylon = side * (ht - pylonHalfT);
      const [px, , pz] = frame.toWorld(sPylon, tPylon, 0);

      const r0 = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.85, pylonHalfT, 0.12);
      const r1 = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.76, pylonHalfT * 0.92, 0.10);
      pylonBodyCol.pushPrism(r0, y - 0.55, r1, y + 1.35, true, true);

      const r2 = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.68, pylonHalfT * 0.84, 0.10);
      pylonBodyCol.pushPrism(r1, y + 1.30, r2, y + 3.25, false, true);

      // 檐帽横向严格 <= pylonHalfT，仅沿桥轴 ±s 微挑，绝不外凸出 halfTotalAt(s)
      const rCap = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.86, pylonHalfT, 0.12);
      pylonAccentCol.pushPrism(r2, y + 3.20, rCap, y + 3.55, true, true);
      const rFinial = makeChamferedRectPolygon(px, pz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.44, pylonHalfT * 0.72, 0.08);
      pylonAccentCol.pushPrism(rCap, y + 3.55, rFinial, y + 3.92, false, true);
    }
  }

  // 6. 北桥头东侧（面向风情港，side = -1）观景挑台与折跑下江人行石梯
  //    挑台挂接于 s ∈ [4.0, 9.4]（清晰退让 s=0 切面与 s=1.2 端柱），再向北侧风情港陆地广场折跑落地！
  const stairWalkCol = new GeometryCollector();
  const stairConcreteCol = new GeometryCollector();
  const stairRailCol = new GeometryCollector();
  const stairPostSegs = [];
  {
    const topY = frame.deckY((stairOpenS0 + stairOpenS1) * 0.5) + 0.002 + 0.24;
    const htStair = halfTotalAt((stairOpenS0 + stairOpenS1) * 0.5);
    const tDeckEdge = -htStair;
    const landingW = 3.0;
    const tLandOut = tDeckEdge - landingW;

    const [landEndX, , landEndZ] = frame.toWorld(-20.5, tLandOut - 1.2, 0);
    const sampledGround =
      mapCtx && typeof mapCtx.sampleHeight === 'function'
        ? mapCtx.sampleHeight(landEndX, landEndZ)
        : -2.0;
    const botY = Math.max(WATER_Y + 2.5, Math.min(topY - 2.2, sampledGround + 0.08));
    const midY = (topY + botY) * 0.5;

    // 上段观景挑台（挂接于 s ∈ [4.0, 9.4]，完全避开 s = 0 桥头切面！）
    stairWalkCol.pushUpQuad(
      frame.toWorld(stairOpenS0, tDeckEdge + parapetWidth, topY),
      frame.toWorld(stairOpenS1, tDeckEdge + parapetWidth, topY),
      frame.toWorld(stairOpenS1, tLandOut, topY),
      frame.toWorld(stairOpenS0, tLandOut, topY)
    );
    stairConcreteCol.pushBridgeBox(frame, stairOpenS0, stairOpenS1, tLandOut, tDeckEdge + 0.2, topY - 0.55, topY - 0.01);

    // 梯段外移 1.4m 东侧独立运行（t ∈ [tLandOut - 2.4, tLandOut + 0.2]），与 s = 0 桥头护栏保持清晰净距
    const tRunIn = tDeckEdge - 0.9;
    const tRunOut = tLandOut - 0.9;
    // 挑台向东微拓接梯口
    stairWalkCol.pushBridgeBox(frame, stairOpenS0, stairOpenS0 + 3.2, tRunOut, tLandOut + 0.1, topY - 0.52, topY);

    const sMidA = -7.5;
    const sMidB = -10.8;
    const sBotEnd = -21.5;
    const nSteps1 = 16;
    for (let i = 0; i < nSteps1; i++) {
      const u0 = i / nSteps1;
      const u1 = (i + 1) / nSteps1;
      const sa = stairOpenS0 + (sMidA - stairOpenS0) * u0;
      const sb = stairOpenS0 + (sMidA - stairOpenS0) * u1;
      const stepY = topY + (midY - topY) * u1;
      stairWalkCol.pushBridgeBox(frame, sb, sa, tRunOut + 0.12, tRunIn - 0.12, stepY - 0.42, stepY);
    }
    for (const tSide of [tRunOut + 0.08, tRunIn - 0.08]) {
      stairConcreteCol.pushStrut(
        frame.toWorld(stairOpenS0, tSide, topY - 0.25),
        frame.toWorld(sMidA, tSide, midY - 0.25),
        0.24,
        0.55
      );
      stairRailCol.pushStrut(
        frame.toWorld(stairOpenS0, tSide, topY + 1.08),
        frame.toWorld(sMidA, tSide, midY + 1.08),
        0.12,
        0.10
      );
    }

    stairWalkCol.pushBridgeBox(frame, sMidB, sMidA, tRunOut, tRunIn, midY - 0.48, midY);

    const nSteps2 = 16;
    for (let i = 0; i < nSteps2; i++) {
      const u0 = i / nSteps2;
      const u1 = (i + 1) / nSteps2;
      const sa = sMidB + (sBotEnd - sMidB) * u0;
      const sb = sMidB + (sBotEnd - sMidB) * u1;
      const stepY = midY + (botY - midY) * u1;
      stairWalkCol.pushBridgeBox(frame, sb, sa, tRunOut + 0.12, tRunIn - 0.12, stepY - 0.42, stepY);
    }
    for (const tSide of [tRunOut + 0.08, tRunIn - 0.08]) {
      stairConcreteCol.pushStrut(
        frame.toWorld(sMidB, tSide, midY - 0.25),
        frame.toWorld(sBotEnd, tSide, botY - 0.25),
        0.24,
        0.55
      );
      stairRailCol.pushStrut(
        frame.toWorld(sMidB, tSide, midY + 1.08),
        frame.toWorld(sBotEnd, tSide, botY + 1.08),
        0.12,
        0.10
      );
    }

    stairConcreteCol.pushBridgeBox(frame, sBotEnd - 1.6, sBotEnd + 0.4, tRunOut, tRunIn, botY - 1.5, botY);

    // 陆地支承方柱深扎地表以下，挑台前端用混凝土斜撑牛腿回撑至河岸陆地柱
    for (const [sCol, yTopCol] of [
      [-1.5, (topY + midY) * 0.52 - 0.25],
      [sMidA - 0.5, midY - 0.4],
      [sMidB + 0.5, midY - 0.4],
    ]) {
      for (const tCol of [tRunOut + 0.35, tRunIn - 0.35]) {
        const [cx, , cz] = frame.toWorld(sCol, tCol, 0);
        const inRiv = mapCtx && typeof mapCtx.isInRiver === 'function' && mapCtx.isInRiver(cx, cz);
        const groundH =
          mapCtx && typeof mapCtx.sampleHeight === 'function'
            ? mapCtx.sampleHeight(cx, cz)
            : -2.2;
        const colBaseY = inRiv ? PIER_BASE_Y : groundH - 2.2;
        stairConcreteCol.pushBridgeBox(frame, sCol - 0.26, sCol + 0.26, tCol - 0.26, tCol + 0.26, colBaseY, yTopCol);
      }
    }
    // 挑台斜撑牛腿回撑至桥箱梁腹板（严禁落细柱入水！）
    for (const sBrace of [stairOpenS0 + 1.0, stairOpenS1 - 1.0]) {
      stairConcreteCol.pushStrut(
        frame.toWorld(sBrace, tDeckEdge + 0.9, topY - 2.1),
        frame.toWorld(sBrace, tLandOut + 0.35, topY - 0.35),
        0.38,
        0.44
      );
    }

    stairRailCol.pushStrut(
      frame.toWorld(stairOpenS0 + 3.2, tLandOut + 0.08, topY + 1.08),
      frame.toWorld(stairOpenS1, tLandOut + 0.08, topY + 1.08),
      0.12,
      0.10
    );
    stairRailCol.pushStrut(
      frame.toWorld(stairOpenS1, tLandOut + 0.08, topY + 1.08),
      frame.toWorld(stairOpenS1, tDeckEdge + 0.22, topY + 1.08),
      0.12,
      0.10
    );
    for (let sP = stairOpenS0 + 3.2; sP <= stairOpenS1 + 0.01; sP += 2.0) {
      stairPostSegs.push({
        a: frame.toWorld(sP, tLandOut + 0.08, topY),
        b: frame.toWorld(sP, tLandOut + 0.08, topY + 1.1),
        width: 0.09,
        depth: 0.09,
      });
    }
  }

  const addMesh = (col, mat, name, outline = outlineMat) => {
    const m = col.toMesh(mat, { name, outlineMaterial: outline, outlineAngle: 26 });
    if (m) group.add(m);
  };

  const lampPolesInst = buildCablesInstanced(vintageLampPoles, 0.10, lampPoleMat, 'LiujiangVintageLampPoles', 6);
  if (lampPolesInst) group.add(lampPolesInst);
  const lampGlobesInst = buildCablesInstanced(vintageLampGlobes, 0.22, lampHeadMat, 'LiujiangVintageLampGlobes', 8);
  if (lampGlobesInst) group.add(lampGlobesInst);

  addMesh(bayConcreteCol, concreteMat, 'LiujiangViewingPulloutCorbels');
  addMesh(bayWalkCol, sidewalkMat, 'LiujiangViewingPulloutWalks', null);
  addMesh(bayRailCol, railingMat, 'LiujiangViewingPulloutRails', null);
  const bayPostsInst = buildStrutsInstanced(bayPostSegs, 0.09, 0.09, railingMat, 'LiujiangViewingPulloutPosts');
  if (bayPostsInst) group.add(bayPostsInst);

  addMesh(pylonBodyCol, concreteMat, 'LiujiangBridgeheadPylons');
  addMesh(pylonAccentCol, towerWhiteMat, 'LiujiangBridgeheadPylonCaps');

  addMesh(stairWalkCol, sidewalkMat, 'LiujiangFengqingStairSteps', outlineSoftMat);
  addMesh(stairConcreteCol, curbMat, 'LiujiangFengqingStairStructure');
  addMesh(stairRailCol, railingMat, 'LiujiangFengqingStairRails', null);
  const stairPostsInst = buildStrutsInstanced(stairPostSegs, 0.09, 0.09, railingMat, 'LiujiangFengqingStairPosts');
  if (stairPostsInst) group.add(stairPostsInst);

  group.userData = {
    bridgeId: 'LiujiangBridge',
    spanLength: L,
    startOuterW: spec.startOuterW,
    endOuterW: spec.endOuterW,
    totalWidth: widthProfile.midOuterW,
    spans: 4,
    maxHaunchDepth: 5.8,
    startY: spec.startY,
    endY: spec.endY,
  };
  return group;
}
