import * as THREE from 'three';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import {
  PIER_BASE_Y,
  WATER_Y,
  GeometryCollector,
  getBridgeMaterial,
  normalizeDocking,
  makeBridgeFrame,
  makeDeckWidthProfile,
  makeStadiumPolygon,
  makeChamferedRectPolygon,
  buildBridgeDeck,
  buildBoxTubeAlongPoints,
  buildCablesInstanced,
  buildStrutsInstanced,
} from './BridgeKit.js';

/**
 * 柳州文惠桥（WenhuiBridge）— 真实三孔中承式双虹钢管混凝土拱桥（2013 并建姊妹桥形成四拱肋“双虹”）
 * 严格对齐两岸马路外缘（startOuterW / endOuterW 线性变宽 + 跨中 1.65m 内收人行道两端平滑收零，0.00m 零大耳朵）：
 * 1. 全江段 4 座圆端流线实心河墩（u = 0.08, 0.35, 0.65, 0.92，承台深埋 y = -12.5m）托起 3 座连续中承式彩虹拱跨；
 *    北跨矢高 +20.8m、中主跨最高 +24.8m、南跨 +21.8m，相邻拱肋在共用墩拱座内交汇成锐利 V 形拱脚；
 * 2. 每跨 4 根并排圆形朱红钢管混凝土拱肋（r = 0.62m，12 棱顺滑圆管，`bridgeArchAccent`）：
 *    外肋 `outerRibT = halfTotalAt(s) - 1.45` 稳落外侧人行道/防撞带不占车道，内肋 `innerRibT = 0.95` 坐于中央分隔岛；
 * 3. 纯白钢管横联 + 拱门 V 形斜风撑与南北门架“文惠桥”高架铭牌；
 * 4. 密排竖向白色圆管吊杆 + 桥面锚固套环；
 * 5. 外侧墩墙双圆孔镂空混凝土腹板 + 桥下 X 形斜拉系杆 + 6 道纵向混凝土纵梁与横隔梁；
 * 6. 弧顶圆徽观江花栏 + 内侧车行护栏 + 交替高杆弯臂车行道灯与低杆双球人行观江灯，严格内收于 halfTotalAt(s) 以内！
 */

const WENHUI_DEFAULTS = {
  startPt: [114.58, 294.07],
  endPt: [218.65, 740.40],
  startY: 4.176,
  endY: 4.176,
  totalAsphaltW: 23.36,
  startOuterW: 24.73,
  endOuterW: 23.78,
  sidewalkStart: 0,
  sidewalkEnd: 0,
  extendStart: 0,
  extendEnd: 0,
  camber: 1.55,
};

function pushTwinAperturePierWeb(col, frame, sPier, tCenter, yBottom, yTop) {
  const halfLen = 1.60;
  const halfThick = 0.36;
  const yMid = (yBottom + yTop) * 0.5;
  const segs = 24;

  const pt = (ds, y, sideT) => frame.toWorld(sPier + ds, tCenter + sideT * halfThick, y);

  for (const [lo, hi] of [
    [yBottom, yMid],
    [yMid, yTop],
  ]) {
    const hHalf = (hi - lo) * 0.5;
    if (hHalf < 0.6) continue;
    const cy = (lo + hi) * 0.5;
    const rx = Math.min(1.06, halfLen * 0.66, hHalf * 0.72);
    const ry = Math.min(1.06, hHalf * 0.72);

    const ringPt = (i, isHole, sideT) => {
      const ang = (i / segs) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      if (isHole) {
        return pt(dx * rx, cy + dy * ry, sideT);
      }
      const rEdge = Math.min(
        halfLen / Math.max(1e-6, Math.abs(dx)),
        hHalf / Math.max(1e-6, Math.abs(dy))
      );
      return pt(dx * rEdge, cy + dy * rEdge, sideT);
    };

    for (let i = 0; i < segs; i++) {
      const inext = (i + 1) % segs;
      for (const sideT of [-1, 1]) {
        col.pushQuadOriented(
          ringPt(i, false, sideT),
          ringPt(inext, false, sideT),
          ringPt(inext, true, sideT),
          ringPt(i, true, sideT),
          sideT * frame.rightX,
          0,
          sideT * frame.rightZ
        );
      }
      const angMid = ((i + 0.5) / segs) * Math.PI * 2;
      const inNx = -Math.cos(angMid) * frame.dirX;
      const inNy = -Math.sin(angMid);
      const inNz = -Math.cos(angMid) * frame.dirZ;
      col.pushQuadOriented(
        ringPt(i, true, -1),
        ringPt(inext, true, -1),
        ringPt(inext, true, 1),
        ringPt(i, true, 1),
        inNx,
        inNy,
        inNz
      );
      const outNx = Math.cos(angMid) * frame.dirX;
      const outNy = Math.sin(angMid);
      const outNz = Math.cos(angMid) * frame.dirZ;
      col.pushQuadOriented(
        ringPt(i, false, 1),
        ringPt(inext, false, 1),
        ringPt(inext, false, -1),
        ringPt(i, false, -1),
        outNx,
        outNy,
        outNz
      );
    }
  }
}

function createWenhuiPlaqueMaterial(materialLib) {
  const surf = createScaledCanvas2D(768, 216);
  if (!surf) {
    return getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  }
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#f2eee6';
  ctx.fillRect(0, 0, 768, 216);
  ctx.strokeStyle = '#5a5046';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 748, 196);
  ctx.strokeStyle = '#8b7e70';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 724, 172);
  ctx.fillStyle = '#2b2520';
  ctx.font = 'bold 126px "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ['文', '惠', '桥'].forEach((ch, idx) => {
    ctx.fillText(ch, 176 + idx * 208, 112);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.72,
    metalness: 0.04,
  });
}

export function createWenhuiBridge(docking, mapCtx, materialLib) {
  const spec = normalizeDocking(docking, WENHUI_DEFAULTS);
  const frame = makeBridgeFrame(spec.startPt, spec.endPt, {
    startY: spec.startY,
    endY: spec.endY,
    camber: spec.camber,
  });

  const group = new THREE.Group();
  group.name = 'WenhuiBridge';

  const L = frame.length;
  const parapetWidth = 0.45;
  const sidewalkMid = 1.65;
  const widthProfile = makeDeckWidthProfile(frame, {
    startOuterW: spec.startOuterW,
    endOuterW: spec.endOuterW,
    sidewalkWidth: sidewalkMid,
    sidewalkStart: spec.sidewalkStart,
    sidewalkEnd: spec.sidewalkEnd,
    parapetWidth,
    sidewalkTaperLen: 14,
  });
  const { halfTotalAt, halfAsphaltAt, halfParapetCenterAt } = widthProfile;

  // 4 道并排红拱肋横坐标（严格按 #71：外肋 halfTotalAt(s) - 1.45 稳落外侧人行道/防撞带，内肋 0.95）
  const outerRibTAt = (s) => halfTotalAt(s) - 1.45;
  const innerRibT = 0.95;
  const ribRadius = 0.62;

  // 4 座河墩站位与 3 座连续彩虹拱跨
  const pierUs = [0.08, 0.35, 0.65, 0.92];
  const pierSs = pierUs.map((u) => u * L);
  const spanCrowns = [20.8, 24.8, 21.8];
  const ySpring = WATER_Y + 1.85;

  const spans = spanCrowns.map((crownAboveDeck, idx) => {
    const sStart = pierSs[idx] + 0.95;
    const sEnd = pierSs[idx + 1] - 0.95;
    const sMid = (sStart + sEnd) * 0.5;
    const peakY = frame.deckY(sMid) + crownAboveDeck;
    const rise = peakY - ySpring;
    const archY = (f) => ySpring + rise * 4 * f * (1 - f);
    return { idx, sStart, sEnd, sMid, peakY, rise, archY };
  });

  const archAccentMat = getBridgeMaterial(materialLib, 'bridgeArchAccent', 'buildingPrimary');
  const towerWhiteMat = getBridgeMaterial(materialLib, 'bridgeTowerWhite', 'buildingPrimary');
  const concreteMat = getBridgeMaterial(materialLib, 'bridgeConcrete', 'roadCurb');
  const pierMat = getBridgeMaterial(materialLib, 'bridgePier', 'embankmentWall');
  const cableMat = getBridgeMaterial(materialLib, 'bridgeCable', 'roadLampPole');
  const railingMat = getBridgeMaterial(materialLib, 'bridgeRailing', 'roadGuardrail');
  const lampPoleMat = getBridgeMaterial(materialLib, 'roadLampPole');
  const lampHeadMat = getBridgeMaterial(materialLib, 'roadLampHead');
  const outlineMat = getBridgeMaterial(materialLib, 'outlineLine');
  const outlineSoftMat = getBridgeMaterial(materialLib, 'outlineSoft');

  // 1. 线性变宽 + 内收人行道桥面体系（s=0/L 严格齐平两岸马路外缘 0.00m！）
  const deckGroup = buildBridgeDeck(frame, materialLib, {
    name: 'WenhuiDeckBase',
    widthProfile,
    medianWidth: 0,
    extendStart: spec.extendStart,
    extendEnd: spec.extendEnd,
    girderDepth: 1.90,
    wingEdgeThickness: 0.44,
    soffitWidth: widthProfile.midOuterW * 0.72,
    railings: false,
    lamps: false,
    markings: true,
    segments: 88,
  });
  group.add(deckGroup);

  // 2. 渐宽倒角中央拱肋分隔岛（两端收尖于桥内 s=10..L-10，绝不与桥头平交标线冲突）+ 跨中内侧防撞护栏
  const medianCol = new GeometryCollector();
  const innerGuardCol = new GeometryCollector();
  const sMin = -spec.extendStart;
  const sMax = L + spec.extendEnd;

  const medStart = 10.0;
  const medEnd = L - 10.0;
  function medianHalfW(s) {
    if (s <= medStart || s >= medEnd) return 0;
    const fadeStart = Math.max(0, Math.min(1, (s - medStart) / 10));
    const fadeEnd = Math.max(0, Math.min(1, (medEnd - s) / 10));
    const nose = Math.min(fadeStart, fadeEnd);
    const archZone = Math.max(
      0,
      Math.min(1, (s - (pierSs[0] - 12)) / 14, ((pierSs[3] + 12) - s) / 14)
    );
    return nose * (0.48 + (1.52 - 0.48) * archZone);
  }

  const medianRings = [];
  const nMedSeg = 80;
  for (let i = 0; i <= nMedSeg; i++) {
    const s = medStart + ((medEnd - medStart) * i) / nMedSeg;
    const hw = Math.max(0.06, medianHalfW(s));
    const y = frame.deckY(s) + 0.002;
    const h = 0.12 + 0.40 * Math.min(1, hw / 1.52);
    const bev = Math.min(0.12, hw * 0.35);
    medianRings.push([
      frame.toWorld(s, -hw, y - 0.02),
      frame.toWorld(s, -hw, y + h - bev),
      frame.toWorld(s, -hw + bev, y + h),
      frame.toWorld(s, hw - bev, y + h),
      frame.toWorld(s, hw, y + h - bev),
      frame.toWorld(s, hw, y - 0.02),
    ]);
  }
  medianCol.pushSweptRings(medianRings, true);

  // 车行道内侧防撞栏杆（仅在人行道完全展开区段布设，随 halfAsphaltAt(s) 平滑贴边）
  const innerGuardPostSegs = [];
  const guardStart = 15.0;
  const guardEnd = L - 15.0;
  const nGuardSeg = 68;
  for (const side of [-1, 1]) {
    for (let i = 0; i < nGuardSeg; i++) {
      const s0 = guardStart + ((guardEnd - guardStart) * i) / nGuardSeg;
      const s1 = guardStart + ((guardEnd - guardStart) * (i + 1)) / nGuardSeg;
      const y0 = frame.deckY(s0) + 0.002;
      const y1 = frame.deckY(s1) + 0.002;
      const t0 = side * (halfAsphaltAt(s0) + 0.08);
      const t1 = side * (halfAsphaltAt(s1) + 0.08);
      innerGuardCol.pushStrut(
        frame.toWorld(s0, t0, y0 + 0.78),
        frame.toWorld(s1, t1, y1 + 0.78),
        0.14,
        0.18
      );
      if (i % 2 === 0) {
        innerGuardPostSegs.push({
          a: frame.toWorld(s0, t0, y0 + 0.22),
          b: frame.toWorld(s0, t0, y0 + 0.80),
          width: 0.10,
          depth: 0.10,
        });
      }
    }
  }

  // 3. 4 座圆端实心河墩 + 4 拱座推力块 + 双圆孔镂空外墩腹墙 + 桥下 X 形斜拉系杆 + 6 纵梁底构
  const pierPlinthCol = new GeometryCollector();
  const pierBodyCol = new GeometryCollector();
  const underDeckBraces = [];

  for (let i = 0; i < pierSs.length; i++) {
    const sPier = pierSs[i];
    const [cx, , cz] = frame.toWorld(sPier, 0, 0);
    const dy = frame.deckY(sPier);
    const ht = halfTotalAt(sPier);
    const outerT = outerRibTAt(sPier);

    // 3a. 圆端流线实心水下承台（严格深埋至 PIER_BASE_Y = -12.5m）
    const baseBotRing = makeStadiumPolygon(cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.85, outerT + 1.65, 14);
    const baseTopRing = makeStadiumPolygon(cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.65, outerT + 1.45, 14);
    pierPlinthCol.pushPrism(baseBotRing, PIER_BASE_Y, baseTopRing, ySpring - 0.35, true, true);

    // 3b. 4 座倒角混凝土拱座
    for (const side of [-1, 1]) {
      for (const tRib of [side * innerRibT, side * outerT]) {
        const [sx, , sz] = frame.toWorld(sPier, tRib, 0);
        const shoeBot = makeChamferedRectPolygon(sx, sz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.35, 0.92, 0.25);
        const shoeTop = makeChamferedRectPolygon(sx, sz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 2.15, 0.84, 0.22);
        pierBodyCol.pushPrism(shoeBot, ySpring - 0.55, shoeTop, ySpring + 0.88, true, true);
      }

      // 3c. 内侧双立柱
      const [colX, , colZ] = frame.toWorld(sPier, side * (ht * 0.48), 0);
      const colRing = makeChamferedRectPolygon(colX, colZ, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 0.98, 0.88, 0.22);
      pierBodyCol.pushPrism(colRing, ySpring - 0.45, colRing, dy - 1.85, true, true);

      // 3d. 双圆孔镂空外墩腹墙
      pushTwinAperturePierWeb(
        pierBodyCol,
        frame,
        sPier,
        side * (ht - 1.85),
        ySpring + 0.15,
        dy - 1.90
      );

      // 3e. 桥下 X 形白色交叉斜撑管
      underDeckBraces.push({
        a: frame.toWorld(sPier, side * (outerT - 0.45), ySpring + 0.55),
        b: frame.toWorld(sPier, -side * (outerT - 0.45), dy - 2.05),
        radius: 0.18,
      });
    }

    // 3f. 墩顶横向大盖梁
    const capBot = makeChamferedRectPolygon(cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.18, ht - 1.4, 0.32);
    const capTop = makeChamferedRectPolygon(cx, cz, frame.dirX, frame.dirZ, frame.rightX, frame.rightZ, 1.30, ht - 1.0, 0.32);
    pierPlinthCol.pushPrism(capBot, dy - 2.05, capTop, dy - 1.10, true, true);
  }

  // 3g. 跨中桥底 6 道纵向混凝土纵梁与横隔梁（按 halfTotalAt(s) 比例同步缩放）
  const underBeamCol = new GeometryCollector();
  const stringerFracs = [-0.84, -0.50, -0.16, 0.16, 0.50, 0.84];
  const nUnderSeg = 48;
  for (let i = 0; i < nUnderSeg; i++) {
    const s0 = pierSs[0] + ((pierSs[3] - pierSs[0]) * i) / nUnderSeg;
    const s1 = pierSs[0] + ((pierSs[3] - pierSs[0]) * (i + 1)) / nUnderSeg;
    const y0 = frame.deckY(s0) - 1.55;
    const y1 = frame.deckY(s1) - 1.55;
    const ht0 = halfTotalAt(s0);
    const ht1 = halfTotalAt(s1);
    for (const frac of stringerFracs) {
      underBeamCol.pushStrut(
        frame.toWorld(s0, frac * ht0, y0),
        frame.toWorld(s1, frac * ht1, y1),
        0.36,
        0.62
      );
    }
    if (i % 3 === 0) {
      underBeamCol.pushStrut(
        frame.toWorld(s0, -ht0 + 0.7, y0 + 0.05),
        frame.toWorld(s0, ht0 - 0.7, y0 + 0.05),
        0.32,
        0.46
      );
    }
  }

  // 4. 三跨 × 四道并排朱红圆形钢管混凝土拱肋 + 白色横向风撑 + 拱门 V 形斜风撑 + 密排垂直吊杆
  const whiteBraceTubes = [];
  const hangerTubes = [];
  const collarCol = new GeometryCollector();

  for (const span of spans) {
    const spanLen = span.sEnd - span.sStart;
    const ribPt = (f, side, isOuter) => {
      const s = span.sStart + spanLen * f;
      const tVal = side * (isOuter ? outerRibTAt(s) : innerRibT);
      return frame.toWorld(s, tVal, span.archY(f));
    };

    for (const side of [-1, 1]) {
      for (const [isOuter, tag] of [
        [true, 'Outer'],
        [false, 'Inner'],
      ]) {
        const pts = [];
        const segs = 44;
        for (let k = 0; k <= segs; k++) {
          pts.push(ribPt(k / segs, side, isOuter));
        }
        const ribMesh = buildBoxTubeAlongPoints(pts, ribRadius * 2, ribRadius * 2, archAccentMat, {
          name: `WenhuiRib_S${span.idx + 1}_${side < 0 ? 'L' : 'R'}_${tag}`,
          sides: 12,
          upHint: [0, 1, 0],
          capEnds: true,
          outlineMaterial: outlineMat,
          outlineAngle: 32,
        });
        if (ribMesh) group.add(ribMesh);

        for (let j = 1; j < 14; j++) {
          const f = j / 14;
          const s = span.sStart + spanLen * f;
          const tVal = side * (isOuter ? outerRibTAt(s) : innerRibT);
          const topP = ribPt(f, side, isOuter);
          const deckY = frame.deckY(s) + 0.002;
          if (topP[1] > deckY + ribRadius + 0.45) {
            hangerTubes.push({
              a: frame.toWorld(s, tVal, deckY + 0.08),
              b: [topP[0], topP[1] - 0.12, topP[2]],
              radius: 0.09,
            });
            collarCol.pushBridgeBox(frame, s - 0.28, s + 0.28, tVal - 0.24, tVal + 0.24, deckY - 0.05, deckY + 0.50);
          }
        }
      }

      // 拱门两端经典 V 形白色斜风撑
      for (const isNorthEntry of [true, false]) {
        const fFoot = isNorthEntry ? 0.125 : 0.875;
        const fTie = isNorthEntry ? 2 / 12 : 10 / 12;
        const sTie = span.sStart + spanLen * fTie;
        const tMidPair = side * ((outerRibTAt(sTie) + innerRibT) * 0.5);
        const apex = frame.toWorld(sTie, tMidPair, span.archY(fTie));
        whiteBraceTubes.push(
          { a: ribPt(fFoot, side, true), b: apex, radius: 0.24 },
          { a: ribPt(fFoot, side, false), b: apex, radius: 0.24 }
        );
      }

      // 顶部 9 道横向白色圆管风撑
      for (let j = 2; j <= 10; j++) {
        const f = j / 12;
        whiteBraceTubes.push({
          a: ribPt(f, side, true),
          b: ribPt(f, side, false),
          radius: j === 2 || j === 10 ? 0.32 : 0.26,
        });
      }
    }

    // 姊妹双幅中央顶部短联管
    for (const f of [2 / 12, 6 / 12, 10 / 12]) {
      whiteBraceTubes.push({
        a: ribPt(f, -1, false),
        b: ribPt(f, 1, false),
        radius: 0.22,
      });
    }
  }

  // 5. 南北入口双幅车道门架正上方“文惠桥”高架铭牌（居中于内外红拱肋净空内、坐落白色横联管上方，零遮挡穿插）
  const plaqueMat = createWenhuiPlaqueMaterial(materialLib);
  const plaqueBoardH = 1.65;
  const plaqueBoardD = 0.24;
  const plaqueLiftY = 1.24; // 铭牌中心相对白色横联管中心抬升量（底边高于 r=0.32 横联管顶面 9.5cm）
  const plaqueForwardOffset = 0.28; // 沿入桥迎面方向微偏，避开横联管与 V 形斜风撑正面
  const plaquePostGeom = new THREE.BoxGeometry(0.14, 0.56, 0.14);
  const plaqueArmGeom = new THREE.BoxGeometry(0.14, 0.12, 0.40);
  const plaquePortals = [
    { span: spans[0], f: 2 / 12, entryDir: -1, tag: 'North' },
    { span: spans[2], f: 10 / 12, entryDir: 1, tag: 'South' },
  ];
  for (const { span, f, entryDir, tag } of plaquePortals) {
    const sTie = span.sStart + (span.sEnd - span.sStart) * f;
    const sPlaque = sTie + entryDir * plaqueForwardOffset;
    const outerT = outerRibTAt(sTie);
    const ribSpan = outerT - innerRibT;
    // 严格保证左右距内外朱红拱肋外表面（r = 0.62m）均留出 > 1.25m 净空
    const boardW = Math.min(6.0, ribSpan * 0.60);
    const cy = span.archY(f) + plaqueLiftY;
    const boardGeom = new THREE.BoxGeometry(boardW, plaqueBoardH, plaqueBoardD);
    const boardMats = [
      towerWhiteMat,
      towerWhiteMat,
      towerWhiteMat,
      towerWhiteMat,
      plaqueMat,
      plaqueMat,
    ];

    for (const side of [-1, 1]) {
      const tMid = side * (outerT + innerRibT) * 0.5;
      const plaqueGroup = new THREE.Group();
      plaqueGroup.name = `WenhuiNameplate${tag}_${side < 0 ? 'L' : 'R'}`;
      const [wx, , wz] = frame.toWorld(sPlaque, tMid, cy);
      plaqueGroup.position.set(wx, cy, wz);
      // 局部 +Z 始终朝向入桥迎面方向（entryDir），BoxGeometry +Z/-Z 两面 UV 均为正向左到右可读
      plaqueGroup.rotation.y = frame.yaw + (entryDir < 0 ? Math.PI : 0);

      const boardMesh = new THREE.Mesh(boardGeom, boardMats);
      boardMesh.name = `${plaqueGroup.name}_Board`;
      boardMesh.castShadow = true;
      plaqueGroup.add(boardMesh);

      // 两根白色钢立柱支座 + 托臂，稳稳坐落于下方白色横联管中心（局部 z = -plaqueForwardOffset）
      for (const sx of [-boardW * 0.30, boardW * 0.30]) {
        const post = new THREE.Mesh(plaquePostGeom, towerWhiteMat);
        post.position.set(sx, -1.00, -plaqueForwardOffset);
        post.castShadow = true;
        plaqueGroup.add(post);

        const arm = new THREE.Mesh(plaqueArmGeom, towerWhiteMat);
        arm.position.set(sx, -plaqueBoardH * 0.5 - 0.02, -plaqueForwardOffset * 0.5);
        arm.castShadow = true;
        plaqueGroup.add(arm);
      }

      group.add(plaqueGroup);
    }
  }

  // 6. 文惠桥标志性外侧弧顶圆徽观江花栏（严格沿 halfParapetCenterAt(s) 走线，外表面 <= halfTotalAt(s) 零外凸！）
  const outerRailBarCol = new GeometryCollector();
  const outerPostSegs = [];
  const crownRingsCol = new GeometryCollector();
  const bayLen = 3.0;
  const nBays = Math.max(8, Math.round((sMax - sMin) / bayLen));

  for (const side of [-1, 1]) {
    for (let i = 0; i < nBays; i++) {
      const s0 = sMin + ((sMax - sMin) * i) / nBays;
      const s1 = sMin + ((sMax - sMin) * (i + 1)) / nBays;
      const sMid = (s0 + s1) * 0.5;
      const y0 = frame.deckY(s0) + 0.002 + 0.24;
      const y1 = frame.deckY(s1) + 0.002 + 0.24;
      const yMid = frame.deckY(sMid) + 0.002 + 0.24;
      const t0 = side * halfParapetCenterAt(s0);
      const t1 = side * halfParapetCenterAt(s1);
      const tMid = side * halfParapetCenterAt(sMid);

      // 上扶手 + 次横杆（坐于 0.68m 护栏底座之上，严丝合缝）
      outerRailBarCol.pushStrut(frame.toWorld(s0, t0, y0 + 1.12), frame.toWorld(s1, t1, y1 + 1.12), 0.11, 0.10);
      outerRailBarCol.pushStrut(frame.toWorld(s0, t0, y0 + 0.88), frame.toWorld(s1, t1, y1 + 0.88), 0.07, 0.07);

      const sPostA = sMid - 0.24;
      const sPostB = sMid + 0.24;
      const tPostA = side * halfParapetCenterAt(sPostA);
      const tPostB = side * halfParapetCenterAt(sPostB);
      outerPostSegs.push(
        { a: frame.toWorld(sPostA, tPostA, yMid + 0.42), b: frame.toWorld(sPostA, tPostA, yMid + 1.14), width: 0.085, depth: 0.085 },
        { a: frame.toWorld(sPostB, tPostB, yMid + 0.42), b: frame.toWorld(sPostB, tPostB, yMid + 1.14), width: 0.085, depth: 0.085 }
      );
      const rCrown = 0.24;
      for (let c = 0; c < 5; c++) {
        const a0 = (Math.PI * c) / 5;
        const a1 = (Math.PI * (c + 1)) / 5;
        crownRingsCol.pushStrut(
          frame.toWorld(sMid + Math.cos(a0) * rCrown, tMid, yMid + 1.12 + Math.sin(a0) * rCrown),
          frame.toWorld(sMid + Math.cos(a1) * rCrown, tMid, yMid + 1.12 + Math.sin(a1) * rCrown),
          0.075,
          0.075
        );
      }
      for (const fP of [0.16, 0.84]) {
        const sP = s0 + (s1 - s0) * fP;
        const yP = y0 + (y1 - y0) * fP;
        const tP = side * halfParapetCenterAt(sP);
        outerPostSegs.push({
          a: frame.toWorld(sP, tP, yP + 0.42),
          b: frame.toWorld(sP, tP, yP + 0.90),
          width: 0.048,
          depth: 0.048,
        });
      }
    }
  }

  // 7. 交替布设高杆弯臂车行道灯（7.4m）+ 低杆双球人行观江灯（3.85m），严格避让端头收分区
  const lampPoles = [];
  const lampHeads = [];
  const lampStep = 18.0;
  const lampMargin = 18.0;
  const usableLampLen = Math.max(0, L - 2 * lampMargin);
  const nLamps = Math.max(2, Math.floor(usableLampLen / lampStep) + 1);
  const lampStart = lampMargin + (usableLampLen - (nLamps - 1) * lampStep) * 0.5;

  for (let i = 0; i < nLamps; i++) {
    const s = lampStart + i * lampStep;
    const y = frame.deckY(s) + 0.002 + 0.24;
    const isTallRoadLamp = i % 2 === 0;
    const ht = halfTotalAt(s);
    const ha = halfAsphaltAt(s);
    for (const side of [-1, 1]) {
      if (isTallRoadLamp) {
        const tLamp = side * (ha + 0.16);
        const topY = y + 7.4;
        lampPoles.push(
          { a: frame.toWorld(s, tLamp, y), b: frame.toWorld(s, tLamp, topY), radius: 0.105 },
          { a: frame.toWorld(s, tLamp, topY - 0.15), b: frame.toWorld(s, tLamp - side * 1.85, topY + 0.42), radius: 0.068 }
        );
        lampHeads.push({
          a: frame.toWorld(s, tLamp - side * 1.60, topY + 0.42),
          b: frame.toWorld(s, tLamp - side * 2.25, topY + 0.42),
          width: 0.34,
          depth: 0.16,
        });
      } else {
        const tPed = side * (ht - parapetWidth - 0.24);
        const topY = y + 3.85;
        lampPoles.push({ a: frame.toWorld(s, tPed, y), b: frame.toWorld(s, tPed, topY), radius: 0.08 });
        for (const ds of [-0.44, 0.44]) {
          lampPoles.push({
            a: frame.toWorld(s, tPed, topY - 0.15),
            b: frame.toWorld(s + ds, tPed, topY + 0.22),
            radius: 0.042,
          });
          lampHeads.push({
            a: frame.toWorld(s + ds, tPed, topY + 0.18),
            b: frame.toWorld(s + ds, tPed, topY + 0.50),
            width: 0.30,
            depth: 0.30,
          });
        }
      }
    }
  }

  const addMesh = (col, mat, name, outline = outlineMat, angle = 26) => {
    const m = col.toMesh(mat, { name, outlineMaterial: outline, outlineAngle: angle });
    if (m) group.add(m);
  };

  addMesh(medianCol, concreteMat, 'WenhuiCentralArchMedian', outlineSoftMat, 28);
  addMesh(innerGuardCol, railingMat, 'WenhuiInnerTrafficBarrier', null);
  const innerPostsInst = buildStrutsInstanced(innerGuardPostSegs, 0.10, 0.10, railingMat, 'WenhuiInnerBarrierPosts');
  if (innerPostsInst) group.add(innerPostsInst);

  addMesh(pierPlinthCol, pierMat, 'WenhuiRiverPierPlinths', outlineMat, 26);
  addMesh(pierBodyCol, concreteMat, 'WenhuiPierWebsAndShoes', outlineMat, 26);
  addMesh(underBeamCol, concreteMat, 'WenhuiUnderDeckBeams', outlineSoftMat, 30);

  const underBraceInst = buildCablesInstanced(underDeckBraces, 0.18, towerWhiteMat, 'WenhuiUnderDeckXBraces', 8);
  if (underBraceInst) group.add(underBraceInst);

  const whiteBraceInst = buildCablesInstanced(whiteBraceTubes, 0.26, towerWhiteMat, 'WenhuiArchCrossBracing', 8);
  if (whiteBraceInst) group.add(whiteBraceInst);

  const hangerInst = buildCablesInstanced(hangerTubes, 0.09, cableMat, 'WenhuiSuspenderHangers', 6);
  if (hangerInst) group.add(hangerInst);

  addMesh(collarCol, archAccentMat, 'WenhuiHangerCollars', outlineSoftMat, 28);
  addMesh(outerRailBarCol, railingMat, 'WenhuiOuterRailingBars', null);
  addMesh(crownRingsCol, getBridgeMaterial(materialLib, 'bridgeGoldPlaque', 'bridgeRailing'), 'WenhuiRailingMedallionCrowns', null);

  const outerPostsInst = buildStrutsInstanced(outerPostSegs, 0.07, 0.07, railingMat, 'WenhuiOuterRailingPosts');
  if (outerPostsInst) group.add(outerPostsInst);

  const lampPoleInst = buildCablesInstanced(lampPoles, 0.095, lampPoleMat, 'WenhuiBridgeLampPoles', 6);
  if (lampPoleInst) group.add(lampPoleInst);
  const lampHeadInst = buildStrutsInstanced(lampHeads, 0.30, 0.20, lampHeadMat, 'WenhuiBridgeLampHeads');
  if (lampHeadInst) group.add(lampHeadInst);

  group.userData = {
    bridgeId: 'WenhuiBridge',
    spanLength: L,
    startOuterW: spec.startOuterW,
    endOuterW: spec.endOuterW,
    totalWidth: widthProfile.midOuterW,
    archSpans: 3,
    archRibsPerSpan: 4,
    startY: spec.startY,
    endY: spec.endY,
  };
  return group;
}
