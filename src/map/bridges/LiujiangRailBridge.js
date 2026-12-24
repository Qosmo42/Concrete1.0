import * as THREE from 'three';
import {
  PIER_BASE_Y,
  WATER_Y,
  normalizeDocking,
  makeBridgeFrame,
  getBridgeMaterial,
  GeometryCollector,
  makeChamferedRectPolygon,
  buildStrutsInstanced,
  buildCablesInstanced,
} from './BridgeKit.js';

/**
 * 柳江铁桥（LiujiangRailBridge）— 1941/1950 湘桂铁路历史 12 跨铆接钢桁架单线大桥（独立 ES Module + 独立 THREE.Group）
 * 严格还原柳江铁桥历史工程与实测 OSM 42347053 几何特征：
 * - 精确实测起止点 `[-1974.7, -463.75]` -> `[-1362.6, -573.73]`（全长 621.90m，水平轨面 deckY = +11.80m）
 * - 12 跨全等【真 3D 开放式梯形下承钢桁架】（trussHalf = 3.85m，桁高 8.65m，每跨 8 节间、斜端柱、竖杆、
 *   Warren/Pratt 交错斜腹杆、桥门架斜撑、顶部横向风撑与 X 平联、底部横梁与双轨纵梁 — 100% 镂空无方盒子！）
 * - 13 座历史【收分椭圆破冰石砌桥墩】（深埋至 y = -12.5m 扩大水下墩脚 -> 16 边形优雅收分椭圆石砌墩身 ->
 *   悬挑混凝土支承线脚檐口 -> 石砌墩帽 -> 铸钢摇轴支座），两侧实体收分石砌桥台严格退让于西堤路（s=28m）与
 *   滨江西路（s=588m）外侧（西台 0..14m，东台 608..622m，钢桁架净空 ~12.6m 高空跨过沿江道路！）
 * - 真实单线 1.435m 标准轨距钢轨 + 密排枕木（每 0.85m 一根）+ 两侧连续外挑检修钢便道与低矮护栏
 */

const RAIL_DEFAULTS = {
  startPt: [-1974.7, -463.75], // West bank (west of Xidi Rd)
  endPt: [-1362.6, -573.73],   // East bank (east of Binjiang West Rd)
  startY: 11.80,
  endY: 11.80,
  totalAsphaltW: 7.7,
  extendStart: 0,
  extendEnd: 0,
};

export function createLiujiangRailBridge(docking, mapCtx, materialLib) {
  const d = normalizeDocking(docking, RAIL_DEFAULTS);
  const deckY = Number.isFinite(d.startY) ? d.startY : 11.80;
  const frame = makeBridgeFrame(d.startPt, d.endPt, {
    startY: deckY,
    endY: deckY,
    camber: 0,
  });

  const group = new THREE.Group();
  group.name = 'LiujiangRailBridge';

  const L = frame.length; // ~621.90m
  // 严格把实体石砌桥台与首末墩位退让在西堤路 (s=28m) 与滨江西路 (s=588m) 外侧！
  const sTrussStart = 14.5;
  const sTrussEnd = L - 14.5; // ~607.4m
  const numSpans = 12;
  const spanStep = (sTrussEnd - sTrussStart) / numSpans; // ~49.41m / 跨

  // 真实 1941/1950 湘桂线历史单线钢桁架精确断面比例（trussHalf = 3.85m, height = 8.65m）
  const tTruss = 3.85;
  const yBotChord = deckY - 0.52;
  const yFloorBeam = deckY - 0.78;
  const trussHeight = 8.65;
  const yTopChord = deckY + trussHeight;
  const pierCapTopY = deckY - 1.62; // 留出铸钢摇轴支座精确高度

  const trussCol = new GeometryCollector();
  const railSteelCol = new GeometryCollector();
  const trackBedCol = new GeometryCollector();
  const catwalkDeckCol = new GeometryCollector();
  const catwalkRailCol = new GeometryCollector();
  const pierFootCol = new GeometryCollector();
  const pierShaftCol = new GeometryCollector();
  const pierCapCol = new GeometryCollector();
  const bearingCol = new GeometryCollector();

  const sleeperSegments = [];
  const catwalkPostSegments = [];
  const lampPoleSegments = [];
  const lampHeadSegments = [];

  // 1. 12 跨全等【真 3D 镂空梯形下承式铆接钢桁架】
  const baysPerSpan = 8;
  const spanGap = 0.26;

  for (let sp = 0; sp < numSpans; sp++) {
    const s0 = sTrussStart + sp * spanStep + spanGap;
    const s1 = sTrussStart + (sp + 1) * spanStep - spanGap;
    const bayLen = (s1 - s0) / baysPerSpan;

    // 1a. 左右两片主桁（下弦、上弦、斜端柱、竖杆、交错 Warren/Pratt 斜腹杆）
    for (const side of [-1, 1]) {
      const t = side * tTruss;

      // 下弦重型钢梁（全跨 8 节间）
      for (let b = 0; b < baysPerSpan; b++) {
        const sa = s0 + b * bayLen;
        const sb = s0 + (b + 1) * bayLen;
        trussCol.pushStrut(
          frame.toWorld(sa, t, yBotChord),
          frame.toWorld(sb, t, yBotChord),
          0.50, 0.72
        );
      }

      // 上弦重型钢梁（节间 1..7）
      for (let b = 1; b < baysPerSpan - 1; b++) {
        const sa = s0 + b * bayLen;
        const sb = s0 + (b + 1) * bayLen;
        trussCol.pushStrut(
          frame.toWorld(sa, t, yTopChord),
          frame.toWorld(sb, t, yTopChord),
          0.48, 0.54
        );
      }

      // 两端斜端柱（经典梯形铁路钢桁架标志轮廓）
      trussCol.pushStrut(
        frame.toWorld(s0, t, yBotChord),
        frame.toWorld(s0 + bayLen, t, yTopChord),
        0.46, 0.56
      );
      trussCol.pushStrut(
        frame.toWorld(s1, t, yBotChord),
        frame.toWorld(s1 - bayLen, t, yTopChord),
        0.46, 0.56
      );

      // 内部竖杆与交错 Warren/Pratt 斜腹杆
      for (let b = 1; b <= baysPerSpan - 1; b++) {
        const sNode = s0 + b * bayLen;
        trussCol.pushStrut(
          frame.toWorld(sNode, t, yBotChord),
          frame.toWorld(sNode, t, yTopChord),
          0.28, 0.30
        );
        if (b < baysPerSpan - 1) {
          const sNext = s0 + (b + 1) * bayLen;
          const upDiag = b % 2 === 0;
          trussCol.pushStrut(
            frame.toWorld(sNode, t, upDiag ? yBotChord : yTopChord),
            frame.toWorld(sNext, t, upDiag ? yTopChord : yBotChord),
            0.30, 0.32
          );
          // 跨中中央节间双向交叉斜撑（历史湘桂桥特征）
          if (b === 4) {
            trussCol.pushStrut(
              frame.toWorld(sNode, t, yTopChord),
              frame.toWorld(sNext, t, yBotChord),
              0.24, 0.24
            );
          }
        }
      }
    }

    // 1b. 顶部横向风撑 + 顶部 X 形平联 + 两端桥门架八字斜撑
    for (let b = 1; b <= baysPerSpan - 1; b++) {
      const sNode = s0 + b * bayLen;
      trussCol.pushStrut(
        frame.toWorld(sNode, -tTruss, yTopChord),
        frame.toWorld(sNode, tTruss, yTopChord),
        0.34, 0.34
      );
      for (const side of [-1, 1]) {
        trussCol.pushStrut(
          frame.toWorld(sNode, side * tTruss, yTopChord - 1.75),
          frame.toWorld(sNode, side * (tTruss - 1.6), yTopChord),
          0.20, 0.20
        );
      }
      if (b < baysPerSpan - 1) {
        const sNext = s0 + (b + 1) * bayLen;
        trussCol.pushStrut(
          frame.toWorld(sNode, -tTruss, yTopChord),
          frame.toWorld(sNext, tTruss, yTopChord),
          0.20, 0.20
        );
        trussCol.pushStrut(
          frame.toWorld(sNode, tTruss, yTopChord),
          frame.toWorld(sNext, -tTruss, yTopChord),
          0.20, 0.20
        );
      }
    }

    // 两端桥门架（Portal Frame）
    for (const endCfg of [
      { sFoot: s0, sTop: s0 + bayLen },
      { sFoot: s1, sTop: s1 - bayLen },
    ]) {
      const fracHi = 0.96;
      const fracLo = 0.72;
      const sHi = endCfg.sFoot + (endCfg.sTop - endCfg.sFoot) * fracHi;
      const yHi = yBotChord + (yTopChord - yBotChord) * fracHi;
      const sLo = endCfg.sFoot + (endCfg.sTop - endCfg.sFoot) * fracLo;
      const yLo = yBotChord + (yTopChord - yBotChord) * fracLo;

      trussCol.pushStrut(frame.toWorld(sHi, -tTruss, yHi), frame.toWorld(sHi, tTruss, yHi), 0.32, 0.32);
      trussCol.pushStrut(frame.toWorld(sLo, -tTruss, yLo), frame.toWorld(sLo, tTruss, yLo), 0.28, 0.28);
      trussCol.pushStrut(frame.toWorld(sLo, -tTruss * 0.72, yLo), frame.toWorld(sHi, 0, yHi), 0.20, 0.20);
      trussCol.pushStrut(frame.toWorld(sLo, tTruss * 0.72, yLo), frame.toWorld(sHi, 0, yHi), 0.20, 0.20);
    }

    // 1c. 底部桥面横梁 + 单线两根主纵梁 + 底部风撑 + 两侧检修便道三角托臂
    for (let b = 0; b <= baysPerSpan; b++) {
      const sNode = s0 + b * bayLen;
      trussCol.pushStrut(
        frame.toWorld(sNode, -tTruss - 0.15, yFloorBeam),
        frame.toWorld(sNode, tTruss + 0.15, yFloorBeam),
        0.38, 0.56
      );
      // 两侧连续外挑 1.05m 检修钢便道三角牛腿
      for (const side of [-1, 1]) {
        trussCol.pushStrut(
          frame.toWorld(sNode, side * tTruss, yFloorBeam + 0.32),
          frame.toWorld(sNode, side * (tTruss + 1.15), yFloorBeam + 0.32),
          0.18, 0.22
        );
        trussCol.pushStrut(
          frame.toWorld(sNode, side * tTruss, yFloorBeam - 0.65),
          frame.toWorld(sNode, side * (tTruss + 1.05), yFloorBeam + 0.28),
          0.16, 0.18
        );
      }
      if (b < baysPerSpan) {
        const sNext = s0 + (b + 1) * bayLen;
        trussCol.pushStrut(
          frame.toWorld(sNode, -tTruss, yFloorBeam),
          frame.toWorld(sNext, tTruss, yFloorBeam),
          0.18, 0.18
        );
        trussCol.pushStrut(
          frame.toWorld(sNode, tTruss, yFloorBeam),
          frame.toWorld(sNext, -tTruss, yFloorBeam),
          0.18, 0.18
        );
      }
    }

    // 单线双钢轨承托纵梁（t = ±1.18m）
    for (const tStr of [-1.18, 1.18]) {
      trussCol.pushStrut(
        frame.toWorld(s0, tStr, deckY - 0.50),
        frame.toWorld(s1, tStr, deckY - 0.50),
        0.28, 0.42
      );
    }

    // 1d. 每跨两端 4 个铸钢摇轴支座（精准坐落于椭圆石砌墩帽之上）
    for (const sEnd of [s0 + 0.22, s1 - 0.22]) {
      for (const side of [-1, 1]) {
        const [bx, , bz] = frame.toWorld(sEnd, side * tTruss, 0);
        const brBot = makeChamferedRectPolygon(
          bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
          0.62, 0.58, 0.12
        );
        const brTop = makeChamferedRectPolygon(
          bx, bz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
          0.46, 0.44, 0.08
        );
        bearingCol.pushPrism(brBot, pierCapTopY - 0.05, brTop, yBotChord - 0.22, true, true);
      }
    }

    // 1e. 复古铁路桥灯（每跨中点与 1/4 点，沿人行/检修侧桁架立柱安装）
    const sLamp = s0 + (s1 - s0) * 0.5;
    const tL = tTruss + 0.35;
    const baseLY = deckY - 0.1;
    const topLY = baseLY + 4.8;
    lampPoleSegments.push({
      a: frame.toWorld(sLamp, tL, baseLY),
      b: frame.toWorld(sLamp, tL, topLY),
      radius: 0.075,
    });
    lampPoleSegments.push({
      a: frame.toWorld(sLamp, tL, topLY - 0.15),
      b: frame.toWorld(sLamp, tL + 0.85, topLY + 0.12),
      radius: 0.05,
    });
    lampHeadSegments.push({
      a: frame.toWorld(sLamp, tL + 0.72, topLY + 0.10),
      b: frame.toWorld(sLamp, tL + 1.08, topLY + 0.10),
      width: 0.24,
      depth: 0.14,
    });
  }

  // 2. 13 座历史【收分椭圆破冰石砌桥墩】（k = 0..12，全 16 边形优雅流线收分 + 扩大水下墩脚 + 悬挑线脚墩帽！）
  function makeEllipticalRing(cx, cz, along, across, segs = 16) {
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const ds = Math.cos(ang) * along;
      const dt = Math.sin(ang) * across;
      pts.push([cx + frame.dirX * ds + frame.rightX * dt, cz + frame.dirZ * ds + frame.rightZ * dt]);
    }
    return pts;
  }

  for (let k = 0; k <= numSpans; k++) {
    const sPier = sTrussStart + k * spanStep;
    const [cx, , cz] = frame.toWorld(sPier, 0, 0);

    // 2a. 深埋扩大椭圆墩脚（y = -12.5m 严格低于河床 -10.5m -> 水面以上 WATER_Y + 1.4m）
    const footTopY = WATER_Y + 1.4;
    const ringBed = makeEllipticalRing(cx, cz, 2.15, 5.45);
    const ringFootTop = makeEllipticalRing(cx, cz, 1.98, 5.25);
    pierFootCol.pushPrism(ringBed, PIER_BASE_Y, ringFootTop, footTopY, true, true);

    // 2b. 优雅收分椭圆石砌主墩身（Battered Elliptical Masonry Shaft）
    const neckY = pierCapTopY - 0.85;
    const ringShaftBot = makeEllipticalRing(cx, cz, 1.88, 5.10);
    const ringNeck = makeEllipticalRing(cx, cz, 1.48, 4.78);
    pierShaftCol.pushPrism(ringShaftBot, footTopY - 0.05, ringNeck, neckY, false, true);

    // 2c. 悬挑过渡线脚与平顶石砌支承墩帽（Overhanging Bearing Shelf & Cap）
    const shelfY = pierCapTopY - 0.58;
    const ringShelf = makeEllipticalRing(cx, cz, 1.80, 5.08);
    pierCapCol.pushPrism(ringNeck, neckY - 0.03, ringShelf, shelfY, false, true);
    pierCapCol.pushPrism(ringShelf, shelfY - 0.02, ringShelf, pierCapTopY, false, true);
  }

  // 3. 东西两端历史实体收分石砌桥台（严格退让于西堤路 s=28m 与滨江西路 s=588m 外侧！）
  const abutmentSpecs = [
    { sA: 0.0, sB: sTrussStart - 0.6 },
    { sA: sTrussEnd + 0.6, sB: L },
  ];
  for (const ab of abutmentSpecs) {
    const sMid = (ab.sA + ab.sB) * 0.5;
    const halfS = (ab.sB - ab.sA) * 0.5;
    const [ax, , az] = frame.toWorld(sMid, 0, 0);

    const botRing = makeChamferedRectPolygon(
      ax, az, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      halfS + 0.85, 6.2, 0.45
    );
    const topRing = makeChamferedRectPolygon(
      ax, az, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      halfS, 5.15, 0.35
    );
    pierFootCol.pushPrism(botRing, PIER_BASE_Y, topRing, pierCapTopY - 0.25, true, true);

    const capRing = makeChamferedRectPolygon(
      ax, az, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ,
      halfS + 0.30, 5.45, 0.35
    );
    pierCapCol.pushPrism(topRing, pierCapTopY - 0.30, capRing, deckY - 0.28, true, true);

    // 桥台胸墙
    for (const side of [-1, 1]) {
      const tW0 = side > 0 ? 4.75 : -5.35;
      const tW1 = side > 0 ? 5.35 : -4.75;
      pierCapCol.pushBridgeBox(frame, ab.sA, ab.sB, tW0, tW1, deckY - 0.28, deckY + 0.88);
    }
  }

  // 4. 真实单线 1.435m 标准轨距双钢轨 + 密排枕木（每 0.85m 一根，贯通全桥 621.9m）
  const halfGauge = 0.7175;
  const railBottomY = deckY - 0.08;
  const railTopY = deckY + 0.12;
  const railSegs = 24;
  for (const side of [-1, 1]) {
    const tRail = side * halfGauge;
    for (let i = 0; i < railSegs; i++) {
      const ra = (L * i) / railSegs;
      const rb = (L * (i + 1)) / railSegs;
      railSteelCol.pushBridgeBox(frame, ra, rb, tRail - 0.065, tRail + 0.065, railBottomY, railTopY);
    }
  }

  const sleeperSpacing = 0.85;
  const sleeperY = deckY - 0.18;
  for (let s = 0.6; s <= L - 0.6; s += sleeperSpacing) {
    sleeperSegments.push({
      a: frame.toWorld(s, -1.34, sleeperY),
      b: frame.toWorld(s, 1.34, sleeperY),
      width: 0.23,
      depth: 0.18,
    });
  }

  // 4b. 连续可行走轨道枕木下道床/检修钢格栅甲板（无缝衔接两侧检修步道，消除轨间落水空洞）
  const trackBedHalfT = tTruss + 0.18;
  const trackBedSegs = 40;
  for (let i = 0; i < trackBedSegs; i++) {
    const ba = (L * i) / trackBedSegs;
    const bb = (L * (i + 1)) / trackBedSegs;
    trackBedCol.pushBridgeBox(frame, ba, bb, -trackBedHalfT, trackBedHalfT, sleeperY - 0.10, sleeperY + 0.06);
  }

  // 5. 两侧连续外挑检修钢便道 + 纤细低护栏（严格还原柳江铁桥两侧对称外挑检修步道）
  const walkY = deckY - 0.22;
  const walkSegs = 40;
  const walkSpan = sTrussEnd - sTrussStart;

  for (const side of [-1, 1]) {
    const tIn = side > 0 ? tTruss + 0.16 : -(tTruss + 1.12);
    const tOut = side > 0 ? tTruss + 1.12 : -(tTruss + 0.16);
    for (let i = 0; i < walkSegs; i++) {
      const wa = sTrussStart + (walkSpan * i) / walkSegs;
      const wb = sTrussStart + (walkSpan * (i + 1)) / walkSegs;
      catwalkDeckCol.pushBridgeBox(frame, wa, wb, tIn, tOut, walkY - 0.14, walkY + 0.04);
    }

    const tRail = side * (tTruss + 1.06);
    const hTop = walkY + 1.08;
    const hMid = walkY + 0.56;
    for (let i = 0; i < walkSegs; i++) {
      const wa = sTrussStart + (walkSpan * i) / walkSegs;
      const wb = sTrussStart + (walkSpan * (i + 1)) / walkSegs;
      catwalkRailCol.pushStrut(frame.toWorld(wa, tRail, hTop), frame.toWorld(wb, tRail, hTop), 0.08, 0.07);
      catwalkRailCol.pushStrut(frame.toWorld(wa, tRail, hMid), frame.toWorld(wb, tRail, hMid), 0.055, 0.055);
    }

    const postStep = 2.6;
    const nPosts = Math.floor(walkSpan / postStep);
    for (let i = 0; i <= nPosts; i++) {
      const s = sTrussStart + (walkSpan * i) / nPosts;
      catwalkPostSegments.push({
        a: frame.toWorld(s, tRail, walkY + 0.02),
        b: frame.toWorld(s, tRail, hTop + 0.02),
        width: 0.065,
        depth: 0.065,
      });
    }
  }

  // 6. 组装所有网格（支持 Clay / Toon 一键切换 + 建筑折痕描边）
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');
  const trussMat = getBridgeMaterial(materialLib, 'bridgeSteelTruss', 'roadLampPole');
  const cableMat = getBridgeMaterial(materialLib, 'bridgeCable', 'roadGrate');
  const pierMat = getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const railingMat = getBridgeMaterial(materialLib, 'bridgeRailing', 'roadGuardrail');

  const trussMesh = trussCol.toMesh(trussMat, {
    name: 'LiujiangRailOpenSteelTrusses',
    outlineMaterial: outlineMat,
    outlineAngle: 28,
  });
  if (trussMesh) group.add(trussMesh);

  const bearingMesh = bearingCol.toMesh(cableMat, {
    name: 'LiujiangRailSteelBearings',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 28,
  });
  if (bearingMesh) group.add(bearingMesh);

  const railsMesh = railSteelCol.toMesh(cableMat, {
    name: 'LiujiangRailSingleTrack',
    castShadow: false,
    receiveShadow: true,
  });
  if (railsMesh) group.add(railsMesh);

  const trackBedMesh = trackBedCol.toMesh(pierMat, {
    name: 'LiujiangRailTrackBed',
    castShadow: false,
    receiveShadow: true,
  });
  if (trackBedMesh) {
    trackBedMesh.userData.walkable = true;
    trackBedMesh.userData.obstacle = false;
    group.add(trackBedMesh);
  }

  const sleepersInst = buildStrutsInstanced(sleeperSegments, 0.23, 0.18, pierMat, 'LiujiangRailSleepers');
  if (sleepersInst) group.add(sleepersInst);

  const catwalkMesh = catwalkDeckCol.toMesh(pierMat, {
    name: 'LiujiangRailInspectionWalkways',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 30,
  });
  if (catwalkMesh) group.add(catwalkMesh);

  const catwalkRailMesh = catwalkRailCol.toMesh(railingMat, { name: 'LiujiangRailCatwalkHandrails' });
  if (catwalkRailMesh) group.add(catwalkRailMesh);

  const catwalkPostsInst = buildStrutsInstanced(catwalkPostSegments, 0.065, 0.065, railingMat, 'LiujiangRailCatwalkPosts');
  if (catwalkPostsInst) group.add(catwalkPostsInst);

  const pierFootMesh = pierFootCol.toMesh(pierMat, {
    name: 'LiujiangRailEllipticalPierFootingsAndAbutments',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierFootMesh) group.add(pierFootMesh);

  const pierShaftMesh = pierShaftCol.toMesh(concreteMat, {
    name: 'LiujiangRailEllipticalPierShafts',
    outlineMaterial: outlineSoftMat,
    outlineAngle: 30,
  });
  if (pierShaftMesh) group.add(pierShaftMesh);

  const pierCapMesh = pierCapCol.toMesh(getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'bridgeConcrete'), {
    name: 'LiujiangRailPierBearingCaps',
    outlineMaterial: outlineMat,
    outlineAngle: 26,
  });
  if (pierCapMesh) group.add(pierCapMesh);

  const lampPolesInst = buildCablesInstanced(
    lampPoleSegments,
    0.075,
    getBridgeMaterial(materialLib, 'roadLampPole'),
    'LiujiangRailLampPoles',
    6
  );
  if (lampPolesInst) group.add(lampPolesInst);

  const lampHeadsInst = buildStrutsInstanced(
    lampHeadSegments,
    0.24,
    0.14,
    getBridgeMaterial(materialLib, 'roadLampHead'),
    'LiujiangRailLampHeads'
  );
  if (lampHeadsInst) group.add(lampHeadsInst);

  group.userData = {
    bridgeId: 'LiujiangRailBridge',
    spanLength: L,
    trussSpans: numSpans,
    pierCount: numSpans + 1,
    deckY,
    sleeperCount: sleeperSegments.length,
  };

  return group;
}
