import * as THREE from 'three';
import { addBench } from '../../RestSpots.js';
import {
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  ensureCCW,
  sampleBaishaShore,
  sampleBaishaBandX,
  makeYawTransform,
  pushThickDoubleCurvedShell,
} from './BaishaPlazaKit.js';

/**
 * 阶段 4.6 模块 B：白沙滨江亲水观景大挑台、阶梯看台与南侧亲水游船码头
 * 包含 2 个独立命名子 THREE.Group：
 * 1. `CantileveredViewingDeckAndAmphitheater`：
 *    位于西带（柳江岸线与观光路 road#429 之间，z = -3746 .. -3690），正对白帆中央雕塑前庭：
 *    - 弧形抬升滨江上层广场 + 5 级亲水花岗岩大看台（配实木坐条与双侧登台大石阶）；
 *    - 标志性多折面「悬挑观江大挑台」（向柳江江面悬挑 ~11m，实心混凝土斜腹梁 + V形桥墩深埋至河床 -10.5m，
 *      包覆式岸端实心墩台杜绝 Stage-1 驳岸栏杆刺穿，台面配透明厚玻璃护栏与双片白色张拉遮阳帆翼）；
 *    - 北侧低水位亲水栈台（对应 ArcGIS 航拍图白帆中段伸入江面的亲水小码头）。
 * 2. `SouthWaterfrontQuayAndBoats`：
 *    位于南段东岸（z = -3674 .. -3596），对照 ArcGIS 航拍左下角实景亲水长码头与停泊游艇/海事艇：
 *    - 双阶实心石砌亲水码头（深埋至河床 -10.5m）+ 上下步梯 + 系船柱 + 护栏；
 *    - 临江浮动游船栈桥与连接跳板；
 *    - 2 艘 100% 实心多构件建筑级江面游船/巡逻艇雕塑静泊于柳江水面（waterY = -5.0m）。
 */

/**
 * 构建一艘 100% 实心多构件建筑级游船/游艇（停泊于 waterY = -5.0m，船底吃水至 waterY - 1.1m）。
 */
function pushArchitecturalBoat(cols, cfg) {
  const { cx, cz, waterY, length = 22.0, beam = 5.2, yaw = 0, isLarge = true } = cfg;
  const { pt } = makeYawTransform(cx, cz, yaw);

  const hl = length * 0.5;
  const hb = beam * 0.5;
  const hullBotY = waterY - 1.05;
  const deckY = waterY + (isLarge ? 1.35 : 0.95);

  // 1. 实心尖艏流线船体（底层收窄、甲板宽展，8 点船形轮廓）
  const bowZ = -hl;
  const sternZ = hl;
  const makeHullRing = (scaleW, scaleL) => {
    const w = hb * scaleW;
    const f = hl * scaleL;
    return ensureCCW([
      [0, -f],
      [w * 0.72, -f * 0.52],
      [w, -f * 0.08],
      [w * 0.96, f * 0.72],
      [w * 0.78, f],
      [-w * 0.78, f],
      [-w * 0.96, f * 0.72],
      [-w, -f * 0.08],
      [-w * 0.72, -f * 0.52],
    ].map(([lx, lz]) => {
      const p = pt(lx, 0, lz);
      return [p[0], p[2]];
    }));
  };

  const botRing = makeHullRing(0.68, 0.86);
  const topRing = makeHullRing(1.0, 1.0);
  cols.white.pushPrism(botRing, hullBotY, topRing, deckY);

  // 水线舷侧浅蓝灰装饰腰线带（实心包边）
  const trimRingA = makeHullRing(0.95, 0.96);
  const trimRingB = makeHullRing(1.02, 1.005);
  cols.accent.pushPrism(trimRingA, waterY + 0.15, trimRingB, waterY + 0.55);

  // 2. 船体甲板木质步道 + 船首护舷墙
  const deckInset = makeHullRing(0.86, 0.90);
  cols.wood.pushExtrudedPolygon(deckInset, deckY - 0.04, deckY + 0.08);

  // 3. 阶梯式主客舱与驾驶台（白色上层建筑 + 深色驾驶窗带 + 遮阳顶篷）
  const cabinLen = length * (isLarge ? 0.54 : 0.46);
  const cabinWid = beam * 0.72;
  const cabinH = isLarge ? 2.15 : 1.65;
  const cabinZ = hl * 0.10;
  const cabCenter = pt(0, deckY + cabinH * 0.5, cabinZ);
  cols.white.pushBox(cabCenter[0], cabCenter[1], cabCenter[2], cabinWid, cabinH, cabinLen, yaw);

  // 客舱深色环绕全景玻璃窗带
  const winCenter = pt(0, deckY + cabinH * 0.56, cabinZ - 0.15);
  cols.glass.pushBox(winCenter[0], winCenter[1], winCenter[2], cabinWid + 0.12, cabinH * 0.48, cabinLen * 0.84, yaw);

  // 二层飞桥驾驶室（大型游船专属）
  if (isLarge) {
    const flyLen = cabinLen * 0.56;
    const flyWid = cabinWid * 0.80;
    const flyH = 1.45;
    const flyY = deckY + cabinH;
    const flyC = pt(0, flyY + flyH * 0.5, cabinZ - cabinLen * 0.06);
    cols.white.pushBox(flyC[0], flyC[1], flyC[2], flyWid, flyH, flyLen, yaw);
    cols.glass.pushBox(flyC[0], flyC[1] + 0.12, flyC[2] - 0.18, flyWid + 0.10, flyH * 0.52, flyLen * 0.72, yaw);
    // 顶部白色飞桥挑檐 + 雷达桅杆
    const roofC = pt(0, flyY + flyH + 0.12, cabinZ + 0.4);
    cols.white.pushBox(roofC[0], roofC[1], roofC[2], flyWid + 0.6, 0.18, flyLen + 1.4, yaw);
    const mastBase = pt(0, flyY + flyH + 0.18, cabinZ - 0.8);
    const mastTop = pt(0, flyY + flyH + 2.6, cabinZ + 0.4);
    cols.steel.pushTube(mastBase, mastTop, 0.09, 6, { r1: 0.05 });
    const radarL = pt(-0.85, flyY + flyH + 2.0, cabinZ + 0.1);
    const radarR = pt(0.85, flyY + flyH + 2.0, cabinZ + 0.1);
    cols.steel.pushTube(radarL, radarR, 0.05, 6);
  } else {
    // 游艇流线白色顶盖 + 斜桅
    const roofC = pt(0, deckY + cabinH + 0.12, cabinZ + 0.35);
    cols.white.pushBox(roofC[0], roofC[1], roofC[2], cabinWid + 0.35, 0.18, cabinLen + 0.75, yaw);
    const mastBase = pt(0, deckY + cabinH + 0.15, cabinZ - 0.4);
    const mastTop = pt(0, deckY + cabinH + 1.85, cabinZ + 0.5);
    cols.steel.pushTube(mastBase, mastTop, 0.07, 6);
  }

  // 船首甲板护栏
  const bowRail = [
    pt(-hb * 0.84, deckY + 0.04, -hl * 0.25),
    pt(-hb * 0.58, deckY + 0.04, -hl * 0.68),
    pt(0, deckY + 0.04, bowZ + 0.55),
    pt(hb * 0.58, deckY + 0.04, -hl * 0.68),
    pt(hb * 0.84, deckY + 0.04, -hl * 0.25),
  ];
  buildRailingRun(cols.steel, bowRail, 0, {
    height: 0.72,
    bars: 2,
    postSpacing: 1.9,
    railRadius: 0.025,
    topRailRadius: 0.032,
    postRadius: 0.026,
  });

  // 船尾防撞护舷
  const sternMid = pt(0, deckY - 0.18, sternZ - 0.08);
  cols.steel.pushBox(sternMid[0], sternMid[1], sternMid[2], beam * 0.76, 0.24, 0.18, yaw);
}

export function createBaishaWaterfrontTerrace(datums, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'BaishaWaterfrontTerraceModule';

  const { groundY, plazaY, lowerQuayY, pontoonY, waterY, foundationY, riverBedY } = datums;

  // =========================================================================
  // 子 Group 1：中央悬挑观江大挑台与亲水阶梯看台（CantileveredViewingDeckAndAmphitheater）
  // =========================================================================
  const deckGroup = new THREE.Group();
  deckGroup.name = 'CantileveredViewingDeckAndAmphitheater';

  const deckCols = {
    stoneLight: createCollector(),
    stoneWarm: createCollector(),
    stoneDark: createCollector(),
    white: createCollector(),
    concrete: createCollector(),
    wood: createCollector(),
    glass: createCollector(),
    railing: createCollector(),
    steel: createCollector(),
  };

  // 中央观江带锚点：z = -3718，精确贴合岸线法向（朝江面西偏北）
  const centerZ = -3718.0;
  const shoreMid = sampleBaishaShore(centerZ);
  const bandMid = sampleBaishaBandX(centerZ);
  // 局部坐标：+Z 沿岸线朝南，+X 沿岸线朝陆 (+东)，-X 朝柳江河心
  const tf = makeYawTransform(shoreMid.x, shoreMid.z, shoreMid.yaw);
  const toXZ = (lx, lz) => {
    const p = tf.pt(lx, 0, lz);
    return [p[0], p[2]];
  };

  // 1. 陆侧阶梯观景大广场（严格停在观光路西缘以外 >= 5.8m，此处陆侧宽约 65m）
  const maxLandX = Math.min(54.0, bandMid.westBandMaxX - shoreMid.x - 1.5);
  const upperDeckY = plazaY + 0.36; // -1.60m
  const cantDeckY = groundY + 1.58; // -0.62m（完全包覆并高出 Stage-1 驳岸栏杆 -0.94m，零穿刺！）
  const cantSlabBotY = cantDeckY - 0.56;

  // 底层宽阔亲水前广场石板（南北边缘严格对齐世界 Z = -3748 与 -3689，与南北滨江草坪零缝零重叠衔接！）
  const bN = sampleBaishaBandX(-3748);
  const bS = sampleBaishaBandX(-3689);
  const baseCourtRing = ensureCCW([
    [bN.shoreX + 2.8, -3748.0],
    [bN.westBandMaxX - 0.6, -3748.0],
    [bS.westBandMaxX - 0.6, -3689.0],
    [bS.shoreX + 2.8, -3689.0],
  ]);
  deckCols.stoneWarm.pushExtrudedPolygon(baseCourtRing, foundationY, plazaY + 0.06);

  // 2. 四级弧折面「亲水阶梯看台」自陆侧广场逐级升至观江大挑台，同时向江侧形成阶梯坐席
  const tierCount = 4;
  for (let i = 0; i < tierCount; i++) {
    const f0 = i / tierCount;
    const f1 = (i + 1) / tierCount;
    const xOuter = Math.min(44.0, maxLandX - 6.0) - f0 * 15.0;
    const xInner = 1.5;
    const zHalf = 20.5 - f0 * 3.4;
    const yTop = plazaY + 0.06 + (cantDeckY - (plazaY + 0.06)) * f1;
    const yBot = plazaY - 0.35;
    const tierRing = ensureCCW([
      toXZ(xInner, -zHalf),
      toXZ(xOuter, -zHalf * 0.86),
      toXZ(xOuter, zHalf * 0.86),
      toXZ(xInner, zHalf),
    ]);
    deckCols.stoneLight.pushExtrudedPolygon(tierRing, yBot, yTop);

    // 每级看台东侧边缘嵌实木休憩长坐条（在中央 11m 登台主石阶两侧干净断开，绝不横穿踏步！）
    if (i < tierCount - 1) {
      const benchX = xOuter - 0.55;
      const stairHalfClear = 6.35;
      const outerWing = zHalf * 0.80;
      if (outerWing > stairHalfClear + 1.2) {
        const wingLen = outerWing - stairHalfClear;
        const wingMid = (stairHalfClear + outerWing) * 0.5;
        for (const side of [-1, 1]) {
          const bCenter = tf.pt(benchX, yTop + 0.06, side * wingMid);
          const seat = tf.pt(benchX + 0.24, yTop + 0.12, side * wingMid);
          addBench(deckGroup, ...seat, shoreMid.yaw + Math.PI / 2, wingLen - 0.25, '白沙阶梯看台');
          deckCols.wood.pushBox(bCenter[0], bCenter[1], bCenter[2], 0.82, 0.12, wingLen, shoreMid.yaw);
        }
      }
    }
  }

  // 中央宽幅花岗岩登台主石阶（从东侧迎宾广场直上悬挑观江挑台，宽 11m）
  const tierMaxOuter = Math.min(44.0, maxLandX - 6.0);
  const stairStart = toXZ(tierMaxOuter + 2.0, 0);
  const stairEnd = toXZ(tierMaxOuter - 17.0, 0);
  buildStairFlight(deckCols.stoneLight, {
    start: stairStart,
    end: stairEnd,
    y0: plazaY + 0.06,
    y1: cantDeckY,
    width: 11.0,
    stepCount: 8,
    solidBase: true,
    baseY: plazaY - 0.4,
    cheekWidth: 0.48,
    cheekHeight: 0.24,
  });

  // 3. 标志性船艏折面「悬挑观江大挑台」（lx ∈ [-12.5, +11.0], lz ∈ [-14.5, +14.5]）
  // 岸边实心承台基座（完全包覆岸线 lx ∈ [-2.5, +6.5]，深埋至河床 -10.5m，彻底杜绝 Stage-1 驳岸栏杆穿帮！）
  const abutRing = ensureCCW([
    toXZ(-2.5, -14.2),
    toXZ(6.5, -15.5),
    toXZ(6.5, 15.5),
    toXZ(-2.5, 14.2),
  ]);
  deckCols.concrete.pushExtrudedPolygon(abutRing, riverBedY, cantSlabBotY + 0.06);

  // 悬挑大挑台收分变截面流线台板（船艏状梯形出挑，出挑净距 ~10m 凌空江面之上！）
  const deckTopRing = ensureCCW([
    toXZ(-12.5, -7.8),
    toXZ(-8.5, -13.2),
    toXZ(8.5, -14.8),
    toXZ(8.5, 14.8),
    toXZ(-8.5, 13.2),
    toXZ(-12.5, 7.8),
  ]);
  const deckBotRing = ensureCCW([
    toXZ(-11.4, -7.0),
    toXZ(-7.8, -12.2),
    toXZ(8.2, -14.2),
    toXZ(8.2, 14.2),
    toXZ(-7.8, 12.2),
    toXZ(-11.4, 7.0),
  ]);
  deckCols.white.pushPrism(deckBotRing, cantSlabBotY, deckTopRing, cantDeckY);

  // 挑台顶面温润柚木观江甲板内嵌铺装（微抬 +0.05m 零闪面）
  const deckWoodRing = ensureCCW([
    toXZ(-11.4, -6.9),
    toXZ(-7.8, -12.0),
    toXZ(7.4, -13.6),
    toXZ(7.4, 13.6),
    toXZ(-7.8, 12.0),
    toXZ(-11.4, 6.9),
  ]);
  deckCols.wood.pushExtrudedPolygon(deckWoodRing, cantDeckY - 0.04, cantDeckY + 0.05);

  // 4. 挑台下方 3 组雕塑感白色 V 形斜撑巨墩（从河床 -10.5m 拔水而起托举悬挑甲板！）
  for (const lzPier of [-8.0, 0.0, 8.0]) {
    const pBase = tf.pt(-4.8, riverBedY, lzPier);
    const pWater = tf.pt(-4.8, waterY + 0.55, lzPier);
    // 水下深埋实心桩基承台
    deckCols.concrete.pushCylinder(pBase[0], riverBedY, pBase[2], 1.45, 1.25, pWater[1] - riverBedY, 10);
    // V形前倾与后倾白色混凝土斜臂
    const pHeadFront = tf.pt(-9.2, cantSlabBotY + 0.14, lzPier);
    const pHeadBack = tf.pt(-2.2, cantSlabBotY + 0.14, lzPier);
    deckCols.white.pushStrut(pWater, pHeadFront, 0.85, 1.05);
    deckCols.white.pushStrut(pWater, pHeadBack, 0.85, 1.05);
  }

  // 5. 挑台三面临江通透玻璃 + 白色金属扶手护栏
  const cantRailPts2D = [
    toXZ(8.2, -14.4),
    toXZ(-8.2, -12.8),
    toXZ(-12.1, -7.5),
    toXZ(-12.1, 7.5),
    toXZ(-8.2, 12.8),
    toXZ(8.2, 14.4),
  ];
  buildRailingRun(deckCols.railing, cantRailPts2D, cantDeckY + 0.05, {
    height: 1.15,
    bars: 2,
    postSpacing: 2.6,
    railRadius: 0.032,
    topRailRadius: 0.052,
    postRadius: 0.042,
  });

  // 护栏之间嵌入式半透明安全厚玻璃板（实心 0.06m 厚度，双面可视！）
  for (let i = 0; i < cantRailPts2D.length - 1; i++) {
    const a = cantRailPts2D[i];
    const b = cantRailPts2D[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.3) continue;
    const yaw = Math.atan2(dx, dz);
    deckCols.glass.pushBox(
      (a[0] + b[0]) * 0.5,
      cantDeckY + 0.62,
      (a[1] + b[1]) * 0.5,
      0.06,
      0.86,
      len - 0.18,
      yaw
    );
  }

  // 6. 观江挑台两侧成对轻盈「白色微弧遮阳帆翼」（与东侧七叶大白帆遥相呼应！）
  for (const side of [-1, 1]) {
    const evalFin = (u, v) => {
      const lx = 5.5 - u * 11.5; // 向江面舒展
      const hw = 2.6 * Math.max(0.08, Math.sin(u * Math.PI));
      const lz = side * (9.2 + (v - 0.5) * hw * 2);
      const ly = cantDeckY + 3.4 + u * 2.1 + Math.sin(u * Math.PI) * 0.65 - (v - 0.5) * (v - 0.5) * 0.5;
      return tf.pt(lx, ly, lz);
    };
    pushThickDoubleCurvedShell(deckCols.white, evalFin, 12, 6, 0.22);

    // 每片帆翼下方 2 根倾斜白色钢立柱
    for (const uCol of [0.22, 0.72]) {
      const pTop = evalFin(uCol, 0.5);
      const pFoot = tf.pt(5.5 - uCol * 9.5, cantDeckY + 0.02, side * 9.2);
      deckCols.steel.pushTube(pFoot, [pTop[0], pTop[1] - 0.08, pTop[2]], 0.13, 8);
    }
  }

  // 7. 挑台紧北侧亲水低水位观江小码头（对应 ArcGIS 航拍白帆中段西侧伸出江面的小栈台！）
  const jettyZ0 = -23.5;
  const jettyZ1 = -14.8;
  const jettyRing = ensureCCW([
    toXZ(-10.5, jettyZ0),
    toXZ(1.5, jettyZ0),
    toXZ(1.5, jettyZ1),
    toXZ(-10.5, jettyZ1),
  ]);
  deckCols.stoneDark.pushExtrudedPolygon(jettyRing, riverBedY, lowerQuayY);
  const jettyCapRing = ensureCCW([
    toXZ(-10.7, jettyZ0 - 0.15),
    toXZ(1.6, jettyZ0 - 0.15),
    toXZ(1.6, jettyZ1 + 0.15),
    toXZ(-10.7, jettyZ1 + 0.15),
  ]);
  deckCols.stoneLight.pushExtrudedPolygon(jettyCapRing, lowerQuayY - 0.08, lowerQuayY + 0.14);

  // 连接上层广场与北侧低水码头的临江石阶
  buildStairFlight(deckCols.stoneLight, {
    start: toXZ(5.5, -20.5),
    end: toXZ(-1.5, -20.5),
    y0: upperDeckY - 0.15,
    y1: lowerQuayY + 0.14,
    width: 4.8,
    stepCount: 10,
    solidBase: true,
    baseY: waterY - 0.8,
    cheekWidth: 0.36,
    cheekHeight: 0.22,
  });

  addMeshWithEdges(
    deckGroup,
    deckCols.stoneLight.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'AmphitheaterStoneLight', edgeAngle: 24 }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.stoneWarm.toGeometry(),
    materialLib.get('fqStoneWarm'),
    materialLib,
    { name: 'AmphitheaterForecourtWarm', edgeAngle: 24, softEdges: true }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.stoneDark.toGeometry(),
    materialLib.get('embankmentWall'),
    materialLib,
    { name: 'JettySubmergedMasonry', edgeAngle: 24 }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.white.toGeometry(),
    materialLib.get('bridgeTowerWhite'),
    materialLib,
    { name: 'CantileveredDeckAndSailFins', edgeAngle: 24 }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.concrete.toGeometry(),
    materialLib.get('bridgePier'),
    materialLib,
    { name: 'CantileveredDeckAbutmentAndPiers', edgeAngle: 26 }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.wood.toGeometry(),
    materialLib.get('fqWood'),
    materialLib,
    { name: 'ViewingDeckTimberInlay', edgeAngle: 26, softEdges: true }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.railing.toGeometry(),
    materialLib.get('bridgeRailing'),
    materialLib,
    { name: 'ViewingDeckRailings', edgeAngle: 30, softEdges: true }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.steel.toGeometry(),
    materialLib.get('fqMetalDark'),
    materialLib,
    { name: 'ViewingDeckFinStruts', edgeAngle: 30, softEdges: true }
  );
  addMeshWithEdges(
    deckGroup,
    deckCols.glass.toGeometry(),
    materialLib.get('myGlassDeck'),
    materialLib,
    { name: 'ViewingDeckGlassBalustrade', edges: false, castShadow: false }
  );

  modGroup.add(deckGroup);

  // =========================================================================
  // 子 Group 2：南侧亲水石砌长码头与江面游船（SouthWaterfrontQuayAndBoats）
  // =========================================================================
  const quayGroup = new THREE.Group();
  quayGroup.name = 'SouthWaterfrontQuayAndBoats';

  const quayCols = {
    masonry: createCollector(),
    coping: createCollector(),
    walk: createCollector(),
    wood: createCollector(),
    white: createCollector(),
    accent: createCollector(),
    glass: createCollector(),
    steel: createCollector(),
  };

  // 南侧码头严格沿东岸实测岸线铺展：z = -3674 .. -3596（长度 78m，对照 ArcGIS 左下白色长码头）
  const quayZs = [-3674, -3655, -3635, -3615, -3596];
  const lowWaterEdge = [];
  const lowLandEdge = [];
  const upWaterEdge = [];
  const upLandEdge = [];

  for (const z of quayZs) {
    const sh = sampleBaishaShore(z);
    // 低水位停泊码头面（向外伸出江面 7.2m，陆侧咬入岸线 +1.5m）
    lowWaterEdge.push([sh.x + sh.normalWaterX * 7.2, sh.z + sh.normalWaterZ * 7.2]);
    lowLandEdge.push([sh.x + sh.normalLandX * 1.5, sh.z + sh.normalLandZ * 1.5]);
    // 上层观江石砌防洪步道（高出 Stage-1 驳岸压顶 +0.26m，宽 6.2m，严格远离观光路！）
    upWaterEdge.push([sh.x + sh.normalLandX * 0.4, sh.z + sh.normalLandZ * 0.4]);
    upLandEdge.push([sh.x + sh.normalLandX * 6.8, sh.z + sh.normalLandZ * 6.8]);
  }

  const lowerQuayRing = ensureCCW([...lowWaterEdge, ...lowLandEdge.slice().reverse()]);
  quayCols.masonry.pushExtrudedPolygon(lowerQuayRing, riverBedY, lowerQuayY - 0.14);
  quayCols.coping.pushExtrudedPolygon(lowerQuayRing, lowerQuayY - 0.16, lowerQuayY);

  const upperWalkRing = ensureCCW([...upWaterEdge, ...upLandEdge.slice().reverse()]);
  quayCols.masonry.pushExtrudedPolygon(upperWalkRing, foundationY, plazaY + 0.16);
  quayCols.walk.pushExtrudedPolygon(upperWalkRing, plazaY + 0.14, plazaY + 0.28);

  // 上下码头之间 2 座宽大花岗岩下江石阶
  for (const sz of [-3656, -3616]) {
    const sh = sampleBaishaShore(sz);
    buildStairFlight(quayCols.coping, {
      start: [sh.x + sh.normalLandX * 2.2, sh.z + sh.normalLandZ * 2.2],
      end: [sh.x + sh.normalWaterX * 3.8, sh.z + sh.normalWaterZ * 3.8],
      y0: plazaY + 0.28,
      y1: lowerQuayY,
      width: 5.2,
      stepCount: 9,
      solidBase: true,
      baseY: waterY - 1.0,
      cheekWidth: 0.34,
      cheekHeight: 0.20,
    });
  }

  // 上层亲水步道临江栏杆（在两处石阶口自动断开，不挡通行）
  const shN = sampleBaishaShore(-3673);
  const shMid1 = sampleBaishaShore(-3660);
  const shMid2 = sampleBaishaShore(-3652);
  const shMid3 = sampleBaishaShore(-3620);
  const shMid4 = sampleBaishaShore(-3612);
  const shS = sampleBaishaShore(-3597);
  const ptOnEdge = (sh) => [sh.x + sh.normalLandX * 0.75, sh.z + sh.normalLandZ * 0.75];
  for (const run of [
    [ptOnEdge(shN), ptOnEdge(shMid1)],
    [ptOnEdge(shMid2), ptOnEdge(shMid3)],
    [ptOnEdge(shMid4), ptOnEdge(shS)],
  ]) {
    buildRailingRun(quayCols.steel, run, plazaY + 0.28, {
      height: 1.05,
      bars: 3,
      postSpacing: 2.6,
      railRadius: 0.028,
      topRailRadius: 0.044,
      postRadius: 0.036,
    });
  }

  // 低码头临水铸铁系船柱（每隔 10m 一座）
  for (let z = -3670; z <= -3600; z += 10) {
    const sh = sampleBaishaShore(z);
    const bx = sh.x + sh.normalWaterX * 6.4;
    const bz = sh.z + sh.normalWaterZ * 6.4;
    quayCols.steel.pushCylinder(bx, lowerQuayY - 0.02, bz, 0.24, 0.20, 0.42, 8);
    quayCols.steel.pushCylinder(bx, lowerQuayY + 0.38, bz, 0.28, 0.26, 0.10, 8);
  }

  // 浮动游船木栈桥（位于码头中北段 z = -3664 .. -3640，深入江面 13m，对照 ArcGIS 浮桥）
  const ponSh = sampleBaishaShore(-3652);
  const ponTf = makeYawTransform(ponSh.x + ponSh.normalWaterX * 11.2, ponSh.z + ponSh.normalWaterZ * 11.2, ponSh.yaw);
  const ponCenter = ponTf.pt(0, (pontoonY + waterY - 0.65) * 0.5, 0);
  quayCols.white.pushBox(ponCenter[0], ponCenter[1], ponCenter[2], 4.2, pontoonY - (waterY - 0.65), 22.0, ponSh.yaw);
  quayCols.wood.pushBox(ponCenter[0], pontoonY + 0.05, ponCenter[2], 3.8, 0.10, 21.4, ponSh.yaw);

  // 连接码头与浮桥的斜坡引桥跳板（带双侧栏杆）
  const gangA = [ponSh.x + ponSh.normalWaterX * 6.8, lowerQuayY - 0.05, ponSh.z + ponSh.normalWaterZ * 6.8];
  const gangB = [ponSh.x + ponSh.normalWaterX * 9.5, pontoonY + 0.06, ponSh.z + ponSh.normalWaterZ * 9.5];
  quayCols.steel.pushStrut(gangA, gangB, 2.2, 0.20);
  for (const sOff of [-1.0, 1.0]) {
    const rA = [gangA[0] + ponSh.tangentSouthX * sOff, gangA[1] + 0.95, gangA[2] + ponSh.tangentSouthZ * sOff];
    const rB = [gangB[0] + ponSh.tangentSouthX * sOff, gangB[1] + 0.95, gangB[2] + ponSh.tangentSouthZ * sOff];
    quayCols.steel.pushTube(rA, rB, 0.04, 6);
  }

  // 2 艘静泊于码头外侧江面的建筑级游船/游艇（位置与朝向精准匹配 ArcGIS 航拍图左下两艘船！）
  const boat1Sh = sampleBaishaShore(-3652);
  pushArchitecturalBoat(quayCols, {
    cx: boat1Sh.x + boat1Sh.normalWaterX * 16.8,
    cz: boat1Sh.z + boat1Sh.normalWaterZ * 16.8,
    waterY,
    length: 23.0,
    beam: 5.4,
    yaw: boat1Sh.yaw,
    isLarge: true,
  });

  const boat2Sh = sampleBaishaShore(-3612);
  pushArchitecturalBoat(quayCols, {
    cx: boat2Sh.x + boat2Sh.normalWaterX * 12.6,
    cz: boat2Sh.z + boat2Sh.normalWaterZ * 12.6,
    waterY,
    length: 15.5,
    beam: 4.1,
    yaw: boat2Sh.yaw + 0.05,
    isLarge: false,
  });

  addMeshWithEdges(
    quayGroup,
    quayCols.masonry.toGeometry(),
    materialLib.get('embankmentWall'),
    materialLib,
    { name: 'SouthQuaySubstructure', edgeAngle: 24 }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.coping.toGeometry(),
    materialLib.get('embankmentCoping'),
    materialLib,
    { name: 'SouthQuayDeckAndStairs', edgeAngle: 24 }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.walk.toGeometry(),
    materialLib.get('fqStoneLight'),
    materialLib,
    { name: 'SouthQuayUpperPromenade', edgeAngle: 24 }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.wood.toGeometry(),
    materialLib.get('fqWood'),
    materialLib,
    { name: 'PontoonAndBoatDecks', edgeAngle: 26, softEdges: true }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.white.toGeometry(),
    materialLib.get('bridgeTowerWhite'),
    materialLib,
    { name: 'MooredBoatsAndPontoonWhite', edgeAngle: 24 }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.accent.toGeometry(),
    materialLib.get('fqCanopyBlue'),
    materialLib,
    { name: 'MooredBoatHullTrim', edgeAngle: 26, softEdges: true }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.glass.toGeometry(),
    materialLib.get('fqTowerGlass'),
    materialLib,
    { name: 'MooredBoatCabinsGlass', edgeAngle: 26, softEdges: true }
  );
  addMeshWithEdges(
    quayGroup,
    quayCols.steel.toGeometry(),
    materialLib.get('fqMetalDark'),
    materialLib,
    { name: 'SouthQuayRailingsBollardsAndMasts', edgeAngle: 30, softEdges: true }
  );

  modGroup.add(quayGroup);
  return modGroup;
}
