import * as THREE from 'three';
import {
  createCollector,
  flushCol,
  buildRailingRun,
  makeLocalFrame,
} from './JinshajiaoKit.js';

/**
 * 阶段 4.6「柳州金沙角」核心标志建筑物：
 * 船形悬挑亲水观景台（JinshajiaoShipViewingDeck）
 *
 * 建筑构型与实景精雕特征：
 * 1. 精准落位于波浪广场西侧轴心 `(325.0, -11.0)`，偏航 `9.5°` 昂首指向柳江与对岸蟠龙山，
 *    艉部退让滨江东路（road#7）中心线 >= 9.24m（距东侧人行道边缘净余 +2.1m，0 侵路 0 碰灯）；
 * 2. 100% 实心封闭双层船壳（含外舷板、内舷墙、压顶护舷条、船底实心基座下埋至 groundY - 1.2m，
 *    彻底杜绝单面透空与底部悬空）；
 * 3. 双侧登台石阶 -> 中间阴凉横向休息平台 -> 中央宽幅仪式大楼梯直达主甲板（deckY = +3.15m），
 *    东西两侧门洞设红黑双色水位标尺刻度牌与结构柱廊；
 * 4. 船艏优雅收尖上翘（sheer 曲线自然抬升 +1.65m），左右舷板开设 4 处真 3D 凹进式圆形舷窗
 *    （外圈金属窗框 + 0.22m 实心窗洞套筒 + 深色玻璃内底），配游轮海洋蓝饰带；
 * 5. 主甲板中央再升一级海青色厚玻璃三角悬挑眺望台（lookoutY = +4.60m），配 6 根不锈钢立柱、
 *    全周多杠船舷护栏、船艏不锈钢旗杆桅杆与斜拉撑；
 * 6. 南舷顺应船身弧线附设阶梯花池台基，自然衔接波浪广场铺装。
 */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

const SHIP_ORIGIN_X = 325.0;
const SHIP_ORIGIN_Z = -11.0;
// 船轴向东南偏东 9.5°（正 U 指向 (cos(9.5°), +sin(9.5°))，与 Three.js rotation.y = -9.5° 一致）
const SHIP_HEADING = (9.5 * Math.PI) / 180;
const SHIP_YAW = -SHIP_HEADING;

const U_STERN = -8.0;
const U_BOW = 30.0;
const HALF_WELL = 3.35;
const HALF_WING = 7.35;
const H_LANDING = 1.75;
const H_DECK = 5.05;
const H_LOOKOUT = 6.50;

function hullHalfWidth(u) {
  if (u <= 12.0) return HALF_WING;
  const t = clamp((u - 12.0) / (U_BOW - 12.0));
  return HALF_WING * (1 - Math.pow(t, 1.48));
}

function hullRakeU(u, h) {
  const t = clamp((u - 12.0) / (U_BOW - 12.0));
  const hFrac = clamp(h / 7.0);
  return u - 5.2 * t * t * (1 - Math.pow(hFrac, 1.8));
}

function hullSheerH(u) {
  return H_DECK + 0.30 + 1.65 * clamp((u - 12.0) / 10.5);
}

/**
 * 构建金沙角船形悬挑观景台模块。
 */
export function createJinshajiaoShipDeck(datums, _mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'JinshajiaoShipDeckModule';

  const shipGroup = new THREE.Group();
  shipGroup.name = 'JinshajiaoShipViewingDeck';
  modGroup.add(shipGroup);

  const baseY = datums.shipBaseY; // -1.90m（广场面）
  const foundY = datums.groundY - 1.20; // -3.40m（深埋基础）
  const foundDrop = baseY - foundY; // 1.50m

  const frame = makeLocalFrame(SHIP_ORIGIN_X, SHIP_ORIGIN_Z, SHIP_YAW);
  const pt = (u, v, h) => frame.pt(u, baseY + h, v);
  const xz = (u, v) => frame.xz(u, v);

  // 材质分阶收集器（全选用 ClayToonMaterials 既有双态材质，clay 纯净白膜 / toon 游轮实景色）
  const hullWhiteCol = createCollector();   // fqTowerWhite：船体暖白主壳与柱廊
  const hullRimCol = createCollector();     // bridgeTowerWhite：高亮压顶护舷与船艏饰檐
  const deckCol = createCollector();        // bridgeConcrete：甲板混凝土与阶梯踏步
  const stoneCol = createCollector();       // fqStoneWarm：基座石材与南侧弧形花池
  const stoneDarkCol = createCollector();   // fqStoneDark：花池压边与地台饰条
  const stripeBlueCol = createCollector();  // fqCanopyBlue：游轮舷侧海洋蓝饰带
  const steelCol = createCollector();       // cbdBubugaoSilver：不锈钢栏杆/支杆/舷窗金属圈/桅杆
  const metalDarkCol = createCollector();   // fqMetalDark：深灰结构件与水位尺暗格
  const glassDeckCol = createCollector();   // myGlassDeck：海青色悬挑三角玻璃眺望台与阶梯
  const portholeCol = createCollector();    // cbdScreenDark：凹进式圆形舷窗深色玻璃内胆
  const gaugeRedCol = createCollector();    // cbdSignRed：水位标尺红格与安全标识
  const goldPlaqueCol = createCollector();  // cbdSignGold：船身铭牌金字浮雕板
  const soilCol = createCollector();        // ybForestDark：南舷花池种植土

  const rectRing = (u0, u1, v0, v1) => [
    xz(u0, v0),
    xz(u1, v0),
    xz(u1, v1),
    xz(u0, v1),
  ];

  // ── 1. 实心地下基础与底层广场接驳石台（严丝合缝深埋至 groundY - 1.2m） ─────────
  stoneCol.pushExtrudedPolygon(
    rectRing(U_STERN - 0.5, 4.2, -HALF_WING - 0.5, HALF_WING + 0.5),
    foundY,
    baseY + 0.04
  );

  // ── 2. 艉部双层廊架、主甲板顶板与底层阴凉门厅 ────────────────────────────────
  // 艉部上层甲板整板（u: -8.0 .. 1.0）
  deckCol.pushExtrudedPolygon(
    rectRing(U_STERN, 1.05, -HALF_WING, HALF_WING),
    baseY + H_DECK - 0.48,
    baseY + H_DECK
  );
  // 艉部挑檐封边白框
  hullRimCol.pushExtrudedPolygon(
    rectRing(U_STERN - 0.08, 1.08, -HALF_WING - 0.08, HALF_WING + 0.08),
    baseY + H_DECK - 0.14,
    baseY + H_DECK + 0.03
  );

  // 中段左右翼甲板（挟持中央大梯井，u: 1.0 .. 9.6）
  for (const side of [-1, 1]) {
    const v0 = side < 0 ? -HALF_WING : HALF_WELL;
    const v1 = side < 0 ? -HALF_WELL : HALF_WING;
    deckCol.pushExtrudedPolygon(
      rectRing(1.0, 9.6, v0, v1),
      baseY + H_DECK - 0.48,
      baseY + H_DECK
    );
    // 梯井侧壁实心白墙（向下延伸至基础顶）
    frame.box(
      hullWhiteCol,
      5.3,
      baseY + (H_DECK - 0.02) * 0.5 - 0.25,
      side * (HALF_WELL + 0.16),
      8.6,
      H_DECK + 0.52,
      0.32
    );
  }

  // 底层结构柱廊（每侧 3 根厚实方柱 + 纵梁 + 横向吊顶次梁）
  for (const side of [-1, 1]) {
    const vEdge = side * (HALF_WING - 0.28);
    for (const uCol of [-7.35, -4.15, 1.85]) {
      frame.box(
        hullWhiteCol,
        uCol,
        baseY + (H_DECK - 0.46) * 0.5 - foundDrop * 0.25,
        vEdge,
        0.54,
        H_DECK - 0.46 + foundDrop * 0.5,
        0.54
      );
      // 柱脚石墩
      frame.box(stoneDarkCol, uCol, baseY + 0.18, vEdge, 0.68, 0.42, 0.68);
    }
    // 外侧门洞上方高横梁
    frame.box(
      hullWhiteCol,
      (U_STERN + 3.2) * 0.5,
      baseY + 3.35 + (H_DECK - 3.35) * 0.5,
      vEdge,
      3.2 - U_STERN,
      H_DECK - 3.35,
      0.34
    );
    // 廊顶横向结构梁肋
    for (const uBeam of [-6.4, -3.1, -0.1]) {
      frame.box(
        hullWhiteCol,
        uBeam,
        baseY + H_DECK - 0.64,
        side * 3.55,
        0.30,
        0.36,
        7.1
      );
    }
    // 船舱底封端实心墙（u = 3.0 两侧封闭前舱）
    frame.box(
      hullWhiteCol,
      3.05,
      baseY + 1.68 - foundDrop * 0.25,
      side * ((HALF_WELL + HALF_WING) * 0.5),
      0.32,
      3.38 + foundDrop * 0.5,
      HALF_WING - HALF_WELL
    );

    // 东侧柱身红黑双色柳江水位标尺刻度（实景细节）
    for (let k = 0; k < 7; k++) {
      const target = k % 2 === 0 ? gaugeRedCol : metalDarkCol;
      frame.box(
        target,
        1.85,
        baseY + 0.42 + k * 0.42,
        vEdge + side * 0.29,
        0.22,
        0.20,
        0.045
      );
    }
  }

  // ── 3. 双侧登台石阶 -> 横向休息平台 -> 中央仪式大踏步直上主甲板 ──────────────────
  // 休息平台实心台座（u: -3.9 .. 1.1, v: -HALF_WELL .. HALF_WELL）
  stoneCol.pushExtrudedPolygon(
    rectRing(-3.9, 1.1, -HALF_WELL, HALF_WELL),
    foundY,
    baseY + H_LANDING
  );

  // 辅助：局部坐标系实心梯段
  function pushLocalFlight(col, u0, v0, du, dv, runLen, halfW, hLo, hHi, steps) {
    const stepL = runLen / steps;
    const rise = (hHi - hLo) / steps;
    for (let i = 0; i < steps; i++) {
      const s0 = i * stepL;
      const s1 = (i + 1) * stepL + 0.015;
      const topH = hLo + (i + 1) * rise;
      const botH = Math.max(-0.35, hLo - 0.15);
      const ring = [
        xz(u0 + s0 * du - (-halfW) * dv, v0 + s0 * dv + (-halfW) * du),
        xz(u0 + s1 * du - (-halfW) * dv, v0 + s1 * dv + (-halfW) * du),
        xz(u0 + s1 * du - halfW * dv, v0 + s1 * dv + halfW * du),
        xz(u0 + s0 * du - halfW * dv, v0 + s0 * dv + halfW * du),
      ];
      col.pushExtrudedPolygon(ring, baseY + botH, baseY + topH);
    }
  }

  // 左右两侧垂直登台阶梯（从地面上至休息平台）
  for (const side of [-1, 1]) {
    pushLocalFlight(
      stoneCol,
      -1.4,
      side * (HALF_WELL + 3.85),
      0,
      -side,
      3.85,
      2.45,
      0.0,
      H_LANDING,
      11
    );
  }
  // 中央仪式大踏步（从休息平台直上主甲板）
  pushLocalFlight(deckCol, 1.0, 0, 1, 0, 8.6, HALF_WELL, H_LANDING, H_DECK, 21);

  // ── 4. 100% 实心双面封闭船体外壳（外舷板 + 内舷墙 + 船艏收尖上翘 + 4 圆形凹窗） ──
  const stations = [3.0, 7.2, 12.0, 16.0, 20.5, 24.2, 26.8, 28.6, U_BOW];

  const sideAt = (u, h, side, inset = 0) => {
    let i = 1;
    while (i + 1 < stations.length && stations[i] < u) i++;
    const a = stations[i - 1];
    const b = stations[i];
    const t = clamp((u - a) / (b - a));
    const ru = hullRakeU(a, h) + (hullRakeU(b, h) - hullRakeU(a, h)) * t;
    const w = hullHalfWidth(a) + (hullHalfWidth(b) - hullHalfWidth(a)) * t;
    const clampedInset = Math.min(inset, Math.max(0, w - 0.04));
    return pt(ru, side * Math.max(0, w - clampedInset), h);
  };

  // 船舱前段实体核心基础（u: 3.0 .. 28.6，从 foundY 至 baseY + H_DECK - 0.25，确保船壳底面 100% 实心落地）
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1];
    const b = stations[i];
    const wA = Math.max(0.18, hullHalfWidth(a) - 0.22);
    const wB = Math.max(0.12, hullHalfWidth(b) - 0.22);
    const uA = hullRakeU(a, 0.2);
    const uB = hullRakeU(b, 0.2);
    const coreRing = [
      xz(uA, -wA),
      xz(uB, -wB),
      xz(uB, wB),
      xz(uA, wA),
    ];
    hullWhiteCol.pushExtrudedPolygon(coreRing, foundY, baseY + H_DECK - 0.28);
  }

  // 左右舷外立面、凹进式圆形舷窗、蓝饰带、护舷压顶与甲板以上内舷墙
  const WALL_THICK = 0.26;
  for (const side of [-1, 1]) {
    const outHint = (uMid) => {
      // 外法线朝 ±V（侧舷）并在船艏略带 +U 分量
      const bowBias = uMid > 12 ? 0.35 : 0;
      return frame.dir(bowBias, 0, side);
    };
    const inHint = (uMid) => {
      const bowBias = uMid > 12 ? -0.35 : 0;
      return frame.dir(bowBias, 0, -side);
    };

    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1];
      const b = stations[i];
      const uMid = (a + b) * 0.5;
      const nOut = outHint(uMid);
      const nIn = inHint(uMid);

      // 每侧开设 2 处真 3D 凹进式圆舷窗（中舷 & 前艏上舷）
      const porthole =
        a === 7.2
          ? { cu: 9.6, ch: 2.15, r: 0.44 }
          : a === 20.5
            ? { cu: 22.35, ch: 4.35, r: 0.40 }
            : null;

      const levels = [-foundDrop, 1.35, 2.95, 3.60, 3.92, 5.15, Infinity];
      for (let t = 1; t < levels.length; t++) {
        const lo = levels[t - 1];
        const hi = levels[t];
        const hTopA = hi === Infinity ? hullSheerH(a) : hi;
        const hTopB = hi === Infinity ? hullSheerH(b) : hi;

        if (!porthole || porthole.ch <= lo + 0.1 || porthole.ch >= hi - 0.1) {
          hullWhiteCol.pushQuad(
            sideAt(a, lo, side, 0),
            sideAt(a, hTopA, side, 0),
            sideAt(b, hTopB, side, 0),
            sideAt(b, lo, side, 0),
            nOut
          );
          continue;
        }

        // 围绕圆舷窗的 20 段外框面板 + 金属圆窗框 + 0.24m 凹进套筒 + 深色圆窗玻璃
        const { cu, ch, r } = porthole;
        const halfU = (b - a) * 0.5;
        const halfH = (hi - lo) * 0.5;
        const segs = 20;
        const ringPt = (j, isOuter, inset, rScale = 1) => {
          const phi = (Math.PI * 2 * j) / segs;
          const cx = Math.cos(phi);
          const cy = Math.sin(phi);
          if (isOuter) {
            const f = Math.max(Math.abs(cx), Math.abs(cy));
            return sideAt(
              (a + b) * 0.5 + (halfU * cx) / f,
              (hi + lo) * 0.5 + (halfH * cy) / f,
              side,
              inset
            );
          }
          return sideAt(cu + r * rScale * cx, ch + r * rScale * cy, side, inset);
        };
        const centerGlass = sideAt(cu, ch, side, 0.24);
        for (let j = 0; j < segs; j++) {
          const o0 = ringPt(j, true, 0);
          const o1 = ringPt(j + 1, true, 0);
          const i0 = ringPt(j, false, 0);
          const i1 = ringPt(j + 1, false, 0);
          const d0 = ringPt(j, false, 0.24);
          const d1 = ringPt(j + 1, false, 0.24);
          // 舷板挖孔外皮
          hullWhiteCol.pushQuad(o0, o1, i1, i0, nOut);
          // 凸出金属舷窗环框
          const f0 = ringPt(j, false, -0.055, 1.15);
          const f1 = ringPt(j + 1, false, -0.055, 1.15);
          const fi0 = ringPt(j, false, -0.055, 0.96);
          const fi1 = ringPt(j + 1, false, -0.055, 0.96);
          steelCol.pushQuad(f0, f1, fi1, fi0, nOut);
          // 0.24m 深凹进窗口内筒壁
          const midPhi = ((j + 0.5) / segs) * Math.PI * 2;
          const sleeveNormal = frame.dir(-Math.cos(midPhi), -Math.sin(midPhi), 0);
          steelCol.pushQuad(i0, i1, d1, d0, sleeveNormal);
          // 深色舷窗玻璃内底
          portholeCol.pushTri(centerGlass, d0, d1, nOut);
        }
      }

      // 游轮海洋蓝水平饰带（实心微凸 0.04m，杜绝 Z-fighting）
      if (b <= 12.2 || a >= 20.4) {
        const sLo = 3.44;
        const sHi = 3.64;
        const p0 = sideAt(a, sLo, side, -0.045);
        const p1 = sideAt(a, sHi, side, -0.045);
        const p2 = sideAt(b, sHi, side, -0.045);
        const p3 = sideAt(b, sLo, side, -0.045);
        const q0 = sideAt(a, sLo, side, 0.01);
        const q1 = sideAt(a, sHi, side, 0.01);
        const q2 = sideAt(b, sHi, side, 0.01);
        const q3 = sideAt(b, sLo, side, 0.01);
        stripeBlueCol.pushQuad(p0, p1, p2, p3, nOut);
        stripeBlueCol.pushQuad(p1, q1, q2, p2, [0, 1, 0]);
        stripeBlueCol.pushQuad(q0, p0, p3, q3, [0, -1, 0]);
      }

      // 舷顶加厚白色挑出护舷压条（实心 3D 截面）
      const rA0 = sideAt(a, hullSheerH(a) - 0.14, side, -0.08);
      const rA1 = sideAt(a, hullSheerH(a), side, -0.08);
      const rB1 = sideAt(b, hullSheerH(b), side, -0.08);
      const rB0 = sideAt(b, hullSheerH(b) - 0.14, side, -0.08);
      const rInA1 = sideAt(a, hullSheerH(a), side, WALL_THICK);
      const rInB1 = sideAt(b, hullSheerH(b), side, WALL_THICK);
      const rInA0 = sideAt(a, hullSheerH(a) - 0.14, side, 0.02);
      const rInB0 = sideAt(b, hullSheerH(b) - 0.14, side, 0.02);
      hullRimCol.pushQuad(rA0, rA1, rB1, rB0, nOut);
      hullRimCol.pushQuad(rA1, rInA1, rInB1, rB1, [0, 1, 0]);
      hullRimCol.pushQuad(rInA0, rA0, rB0, rInB0, [0, -1, 0]);

      // 甲板以上实心内舷墙（u >= 12.0，从主甲板向上封至护舷顶，双面完全封闭！）
      if (a >= 12.0) {
        hullWhiteCol.pushQuad(
          sideAt(a, H_DECK - 0.06, side, WALL_THICK),
          sideAt(b, H_DECK - 0.06, side, WALL_THICK),
          sideAt(b, hullSheerH(b), side, WALL_THICK),
          sideAt(a, hullSheerH(a), side, WALL_THICK),
          nIn
        );
      }
    }

    // 船侧「金沙角观景台」浅金浮雕铭牌（位于中舷平直区）
    frame.box(
      goldPlaqueCol,
      14.0,
      baseY + 4.35,
      side * (hullHalfWidth(14.0) + 0.04),
      3.4,
      0.52,
      0.08
    );
  }

  // 船艏尖端实体三角顶甲板压帽 + 船艏立柱脊骨
  const bowTipH = hullSheerH(U_BOW);
  const bowCapRing = [
    xz(hullRakeU(27.0, bowTipH), -hullHalfWidth(27.0) - 0.05),
    xz(hullRakeU(U_BOW, bowTipH) + 0.18, 0),
    xz(hullRakeU(27.0, bowTipH), hullHalfWidth(27.0) + 0.05),
  ];
  hullRimCol.pushExtrudedPolygon(bowCapRing, baseY + bowTipH - 0.16, baseY + bowTipH + 0.02);

  // 船艏龙骨斜脊（实心管加强船头锐度）
  hullRimCol.pushTube(
    pt(hullRakeU(U_BOW, 0.0), 0, -foundDrop),
    pt(hullRakeU(U_BOW, bowTipH) + 0.12, 0, bowTipH),
    0.16,
    8
  );

  // ── 5. 船体主甲板（u: 9.5 .. 30.0，实心分段封闭板） ───────────────────────────
  const deckStations = [9.5, 12.0, 16.0, 20.5, 24.2, 26.8, 28.6, U_BOW];
  for (let i = 1; i < deckStations.length; i++) {
    const a = deckStations[i - 1];
    const b = deckStations[i];
    const uA = hullRakeU(a, H_DECK);
    const uB = hullRakeU(b, H_DECK);
    const wA = Math.max(0.05, hullHalfWidth(a) - 0.12);
    const wB = Math.max(0.05, hullHalfWidth(b) - 0.12);
    const ring =
      b === U_BOW
        ? [xz(uA, -wA), xz(uB, 0), xz(uA, wA)]
        : [xz(uA, -wA), xz(uB, -wB), xz(uB, wB), xz(uA, wA)];
    deckCol.pushExtrudedPolygon(ring, baseY + H_DECK - 0.30, baseY + H_DECK);
  }

  // ── 6. 船头悬挑海青色厚玻璃三角眺望台（lookoutY = +4.60m）与中央阶梯 ───────────
  pushLocalFlight(glassDeckCol, 11.4, 0, 1, 0, 3.85, 1.62, H_DECK, H_LOOKOUT, 10);

  const lookoutLocal = [
    [15.2, -1.68],
    [19.4, -1.68],
    [22.6, 0.0],
    [19.4, 1.68],
    [15.2, 1.68],
  ];
  const lookoutRing = lookoutLocal.map(([u, v]) => xz(u, v));
  // 下层钢梁托框 + 上层 0.22m 厚半透明海青玻璃甲板
  steelCol.pushExtrudedPolygon(lookoutRing, baseY + H_LOOKOUT - 0.30, baseY + H_LOOKOUT - 0.18);
  glassDeckCol.pushExtrudedPolygon(lookoutRing, baseY + H_LOOKOUT - 0.18, baseY + H_LOOKOUT);

  // 6 根不锈钢立柱支撑悬挑眺望台
  for (const [pu, pv] of [
    [15.5, -1.32],
    [15.5, 1.32],
    [18.8, -1.32],
    [18.8, 1.32],
    [21.2, -0.48],
    [21.2, 0.48],
  ]) {
    frame.cyl(steelCol, pu, baseY + H_DECK - 0.05, pv, 0.095, 0.085, H_LOOKOUT - H_DECK - 0.16, 10);
    // 柱脚法兰盘
    frame.cyl(metalDarkCol, pu, baseY + H_DECK, pv, 0.16, 0.14, 0.08, 10);
  }

  // ── 7. 全周不锈钢船舷栏杆、阶梯护栏与船艏旗杆桅杆 ──────────────────────────────
  const railOpts = {
    height: 1.05,
    bars: 4,
    postSpacing: 1.65,
    railRadius: 0.028,
    topRailRadius: 0.044,
    postRadius: 0.036,
    segments: 6,
  };

  // 艉部后栏杆与两侧甲板直段护栏
  buildRailingRun(
    steelCol,
    [pt(U_STERN + 0.14, -HALF_WING + 0.18, H_DECK), pt(U_STERN + 0.14, HALF_WING - 0.18, H_DECK)],
    0,
    railOpts
  );
  buildRailingRun(
    steelCol,
    [pt(1.05, -HALF_WELL, H_DECK), pt(1.05, HALF_WELL, H_DECK)],
    0,
    railOpts
  );

  for (const side of [-1, 1]) {
    const vEdge = side * (HALF_WING - 0.16);
    // 外缘栏杆（u: -8.0 .. 12.0）
    buildRailingRun(
      steelCol,
      [pt(U_STERN + 0.14, vEdge, H_DECK), pt(12.0, vEdge, H_DECK)],
      0,
      railOpts
    );
    // 中央梯井内缘护栏
    buildRailingRun(
      steelCol,
      [pt(1.05, side * (HALF_WELL + 0.12), H_DECK), pt(9.55, side * (HALF_WELL + 0.12), H_DECK)],
      0,
      railOpts
    );
    // 船艏舷墙顶部加高防翻护栏（u: 12.0 .. 20.5）
    buildRailingRun(
      steelCol,
      [
        pt(hullRakeU(12.0, hullSheerH(12.0)), side * (hullHalfWidth(12.0) - 0.14), hullSheerH(12.0)),
        pt(hullRakeU(16.0, hullSheerH(16.0)), side * (hullHalfWidth(16.0) - 0.14), hullSheerH(16.0)),
        pt(hullRakeU(20.5, hullSheerH(20.5)), side * (hullHalfWidth(20.5) - 0.14), hullSheerH(20.5)),
      ],
      0,
      { ...railOpts, height: 0.62, bars: 2 }
    );
    // 悬挑玻璃眺望台阶梯护栏
    buildRailingRun(
      steelCol,
      [pt(11.4, side * 1.62, H_DECK), pt(15.2, side * 1.62, H_LOOKOUT)],
      0,
      { ...railOpts, height: 1.0, bars: 3 }
    );
  }

  // 悬挑玻璃眺望台全周栏杆
  buildRailingRun(
    steelCol,
    lookoutLocal.map(([u, v]) => pt(u, v, H_LOOKOUT)),
    0,
    { ...railOpts, height: 1.05, bars: 4, postSpacing: 1.35 }
  );

  // 船艏高耸不锈钢旗杆桅杆 + 双斜拉支撑杆 + 顶球饰
  const mastU = hullRakeU(28.5, bowTipH);
  const mastTop = pt(mastU, 0, bowTipH + 2.95);
  const mastBot = pt(mastU, 0, bowTipH - 0.08);
  steelCol.pushTube(mastBot, mastTop, 0.055, 8, { r1: 0.028 });
  goldPlaqueCol.pushCylinder(mastTop[0], mastTop[1], mastTop[2], 0.075, 0.075, 0.10, 8);
  for (const side of [-1, 1]) {
    steelCol.pushTube(
      pt(mastU - 0.95, side * 0.34, bowTipH - 0.04),
      pt(mastU, 0, bowTipH + 1.05),
      0.022,
      6
    );
  }

  // ── 8. 南侧顺应船舷的弧形阶梯石花池（自然咬合波浪广场） ──────────────────────
  const planterStations = [3.5, 7.5, 12.0, 16.0, 20.5, 23.8];
  const planterOuter = [];
  const planterInner = [];
  for (const u of planterStations) {
    const ru = hullRakeU(u, 0.45);
    const w = hullHalfWidth(u);
    planterInner.push(xz(ru, w + 0.05));
    planterOuter.push(xz(ru, w + 2.35));
  }
  const planterRing = [...planterInner, ...planterOuter.reverse()];
  stoneCol.pushExtrudedPolygon(planterRing, foundY, baseY + 0.62);
  stoneDarkCol.pushExtrudedPolygon(planterRing, baseY + 0.62, baseY + 0.72);
  // 内凹种植土层
  const soilInner = [];
  const soilOuter = [];
  for (const u of planterStations) {
    const ru = hullRakeU(u, 0.45);
    const w = hullHalfWidth(u);
    soilInner.push(xz(ru, w + 0.32));
    soilOuter.push(xz(ru, w + 2.02));
  }
  soilCol.pushExtrudedPolygon([...soilInner, ...soilOuter.reverse()], baseY + 0.56, baseY + 0.66);

  // ── 9. 刷新全部网格并挂接建筑折痕描边 ─────────────────────────────────────────
  flushCol(shipGroup, hullWhiteCol, 'fqTowerWhite', materialLib, 'ShipHullWhitePlaster', { edgeAngle: 24 });
  flushCol(shipGroup, hullRimCol, 'bridgeTowerWhite', materialLib, 'ShipGunwaleCopingRim', { edgeAngle: 24 });
  flushCol(shipGroup, deckCol, 'bridgeConcrete', materialLib, 'ShipPromenadeDeckAndStairs', { edgeAngle: 26 });
  flushCol(shipGroup, stoneCol, 'fqStoneWarm', materialLib, 'ShipPlinthAndPlanter', { edgeAngle: 26 });
  flushCol(shipGroup, stoneDarkCol, 'fqStoneDark', materialLib, 'ShipTrimAndCurb', { edgeAngle: 24 });
  flushCol(shipGroup, stripeBlueCol, 'fqCanopyBlue', materialLib, 'ShipNauticalBlueStripe', { edgeAngle: 28 });
  flushCol(shipGroup, steelCol, 'cbdBubugaoSilver', materialLib, 'ShipSteelRailingsAndMast', {
    softEdges: true,
    edgeAngle: 32,
  });
  flushCol(shipGroup, metalDarkCol, 'fqMetalDark', materialLib, 'ShipDarkHardware', { edgeAngle: 28 });
  flushCol(shipGroup, glassDeckCol, 'myGlassDeck', materialLib, 'ShipGlassLookoutDeck', {
    softEdges: true,
    edgeAngle: 28,
  });
  flushCol(shipGroup, portholeCol, 'cbdScreenDark', materialLib, 'ShipPortholeGlazing', { edges: false });
  flushCol(shipGroup, gaugeRedCol, 'cbdSignRed', materialLib, 'ShipWaterGaugeRed', { edges: false });
  flushCol(shipGroup, goldPlaqueCol, 'cbdSignGold', materialLib, 'ShipNamePlaqueGold', { edgeAngle: 24 });
  flushCol(shipGroup, soilCol, 'ybForestDark', materialLib, 'ShipPlanterSoil', { edges: false });

  return modGroup;
}
