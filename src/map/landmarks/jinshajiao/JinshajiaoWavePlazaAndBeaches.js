import { addBed } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createCollector,
  flushCol,
  buildRailingRun,
  sampleJinshajiaoShore,
  sampleShoreXAtZ,
  sampleBinjiangRoadXAtZ,
  isInJinshajiaoProtectedRoad,
  pushSolidSectionStrip,
  pushSolidPathRibbon,
} from './JinshajiaoKit.js';

/**
 * 阶段 4.6「柳州金沙角」波浪广场、阶梯看台、南北双人工亲水沙滩与北侧木栈桥码头
 * 包含两个独立命名子 Group：
 * 1. `JinshajiaoWavePlaza`：
 *    - 宽阔花岗岩波浪广场台基（z: -37 .. +41，东起实测岸线内侧 -0.35m、西至滨江东路安全线外，
 *      实心深埋至 groundY - 1.2m，杜绝任何 Z-fighting 与悬空）；
 *    - 4 条贯穿全场的标志性 S 形深色花岗岩波浪铺装带（高度精确微凸 +0.04m 实心立体条带，
 *      100% 复刻 ArcGIS 正射航拍图 `arcgis-11-jinshajiao.jpg`）；
 *    - 广场西弧 4 级阶梯式弧形观江大看台与 4 座椭圆形立体棕榈花池；
 *    - 临江外挑观景石阶亲水平台与 4 座离岸江面漂浮戏水/观景浮台（严格对应航拍图江面 4 处浮台）。
 * 2. `JinshajiaoArtificialBeaches`：
 *    - 南侧弯月形人工金色沙滩（弧长 s = 74..170，长 ~96m、宽 ~20m，含 5 级弧形花岗岩观沙坐阶、
 *      干沙缓坡、湿沙潮间带、水下深埋至 -7.6m 的弧形挡沙石堰、安全防撞系船墩、木栈步道与遮阳伞亭）；
 *    - 北侧弯月形人工金色沙滩（弧长 s = 258..326，长 ~68m、宽 ~16m，同精度实心构造）；
 *    - 北端亲水木栈桥码头（弧长 s = 335..341，长 16.5m 挑入柳江，12 根实心桩基直插河床 -10.2m）。
 */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

function ellipseRing(cx, cz, rx, rz, rot, count = 28) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const ring = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const lx = rx * Math.cos(a);
    const lz = rz * Math.sin(a);
    ring.push([cx + lx * c - lz * s, cz + lx * s + lz * c]);
  }
  return ring;
}

/** 查询波浪广场在任意世界 Z 处的东西安全边界 [xWest, xEast] */
function wavePlazaSpanAtZ(z) {
  const shoreX = sampleShoreXAtZ(z);
  const roadX = sampleBinjiangRoadXAtZ(z);
  if (shoreX === null || roadX === null) return null;
  // 西界严格退让滨江东路中心线 >= 9.6m（留足车行道 5m + 人行道 2.1m + 绿带过渡 2.5m）
  // 且在南半段自然收弧贴合树林边界（复刻 ArcGIS 弧形广场西缘）
  const arcBulge = z > 4 ? Math.pow(clamp((z - 4) / 36), 1.35) * 14.0 : 0;
  const xWest = roadX + 10.2 + arcBulge;
  // 东界紧贴 Stage-1 驳岸压顶内侧 -0.45m（绝不碰 Stage-1 护栏 d=+0.17m）
  const xEast = shoreX - 0.45;
  if (xEast <= xWest + 6.0) return null;
  return [xWest, xEast];
}

/**
 * 构建单个弯月形人工沙滩（南滩 / 北滩共用统一建筑级实心构造器）。
 */
function buildCrescentSandBeach(group, cols, datums, cfg) {
  const {
    sStart,
    sEnd,
    maxSandWidth,
    stepWidth,
    stepTiers,
    umbrellaCount,
    hasLifeguardDeck,
  } = cfg;
  const {
    stoneLightCol,
    stoneDarkCol,
    weirCol,
    drySandCol,
    wetSandCol,
    woodCol,
    canopyWhiteCol,
    canopyBlueCol,
    canopyAmberCol,
    steelCol,
  } = cols;

  const totalS = sEnd - sStart;
  const segCount = Math.max(20, Math.round(totalS / 3.2));
  const yBot = datums.beachFoundationY; // -7.60m（深埋水下 2.6m）
  const yCop = datums.stage1CopY;       // -1.94m
  const yTopSand = datums.beachTopY;    // -3.42m
  const yWetSand = datums.beachWetY;    // -4.55m
  const yWaterline = datums.beachWaterlineY; // -4.92m
  const ySubmerged = datums.waterY - 0.45;   // -5.45m

  // 采样整条弯月岸线截面参数
  const samples = [];
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const s = sStart + totalS * u;
    const sh = sampleJinshajiaoShore(s);
    // 光滑弯月包络（首尾自然收拢，腹地舒展）
    const env = Math.pow(Math.sin(u * Math.PI), 0.72);
    const outPt = (d, y) => [sh.x + sh.nx * d, y, sh.z + sh.nz * d];
    samples.push({ u, s, sh, env, outPt });
  }

  // 1) 紧贴驳岸外侧（d = +0.58m 起，完全避开 d = +0.17m 的 Stage-1 护栏）的 5 级弧形花岗岩观沙坐阶
  const dStart = 0.58;
  for (let tier = 0; tier < stepTiers; tier++) {
    const t0 = tier / stepTiers;
    const t1 = (tier + 1) / stepTiers;
    const tierY = yCop - 0.06 - ((yCop - 0.06 - yTopSand) * (tier + 0.5)) / stepTiers;
    const secs = samples.map((sp) => {
      const localW = 0.65 + stepWidth * sp.env;
      const d0 = dStart + localW * t0;
      const d1 = dStart + localW * t1 + 0.06;
      return {
        inner: sp.outPt(d0, tierY),
        outer: sp.outPt(d1, tierY),
        yBot,
        outN: [sp.sh.nx, sp.sh.nz],
      };
    });
    pushSolidSectionStrip(tier % 2 === 0 ? stoneLightCol : stoneDarkCol, secs);
  }

  // 2) 干沙主滩（ybWallCream，从观沙坐阶脚缓坡下延至湿沙带）
  const drySecs = samples.map((sp) => {
    const dIn = dStart + 0.55 + stepWidth * sp.env;
    const dOut = dIn + 1.2 + maxSandWidth * 0.72 * sp.env;
    const yIn = yTopSand + 0.05 * sp.env;
    const yOut = yWetSand;
    return {
      inner: sp.outPt(dIn, yIn),
      outer: sp.outPt(dOut, yOut),
      yBot,
      outN: [sp.sh.nx, sp.sh.nz],
    };
  });
  pushSolidSectionStrip(drySandCol, drySecs);

  // 3) 湿沙亲水潮间带（cbdWuxingOchre，轻缓入水至 waterY + 0.08m 再没入水下）
  const wetSecs = samples.map((sp) => {
    const dDryOut = dStart + 0.55 + stepWidth * sp.env + 1.2 + maxSandWidth * 0.72 * sp.env;
    const dWetOut = dDryOut + 0.75 + maxSandWidth * 0.28 * sp.env;
    return {
      inner: sp.outPt(dDryOut - 0.08, yWetSand + 0.01),
      outer: sp.outPt(dWetOut, yWaterline),
      yBot,
      outN: [sp.sh.nx, sp.sh.nz],
    };
  });
  pushSolidSectionStrip(wetSandCol, wetSecs);

  // 4) 弧形低矮石砌挡沙护堰墙（水下实心基座直落 -7.60m，堰顶高出水面 +0.34m，防止江水冲刷金沙）
  const weirSecs = samples.map((sp) => {
    const dOuter = dStart + 0.55 + stepWidth * sp.env + 1.95 + maxSandWidth * sp.env;
    const yWeirTop = datums.waterY + 0.34 - 0.14 * (1 - sp.env);
    return {
      inner: sp.outPt(dOuter - 0.15, yWeirTop),
      outer: sp.outPt(dOuter + 0.85, yWeirTop - 0.04),
      yBot,
      outN: [sp.sh.nx, sp.sh.nz],
    };
  });
  pushSolidSectionStrip(weirCol, weirSecs);

  // 水下护脚斜坡肩（平滑过渡入江水）
  const toeSecs = samples.map((sp) => {
    const dOuter = dStart + 0.55 + stepWidth * sp.env + 1.95 + maxSandWidth * sp.env + 0.80;
    return {
      inner: sp.outPt(dOuter, ySubmerged),
      outer: sp.outPt(dOuter + 1.8, ySubmerged - 0.65),
      yBot,
      outN: [sp.sh.nx, sp.sh.nz],
    };
  });
  pushSolidSectionStrip(weirCol, toeSecs);

  // 沿挡沙石堰均布圆柱安全石墩/系船柱
  const bollardCount = Math.max(5, Math.floor(totalS / 12));
  for (let k = 1; k < bollardCount; k++) {
    const u = k / bollardCount;
    const sp = samples[Math.min(samples.length - 1, Math.round(u * segCount))];
    const dBoll = dStart + 0.55 + stepWidth * sp.env + 1.95 + maxSandWidth * sp.env + 0.35;
    const [bx, , bz] = sp.outPt(dBoll, 0);
    const yWeirTop = datums.waterY + 0.34 - 0.14 * (1 - sp.env);
    stoneLightCol.pushCylinder(bx, yWeirTop - 0.15, bz, 0.20, 0.17, 0.72, 8);
    steelCol.pushCylinder(bx, yWeirTop + 0.55, bz, 0.19, 0.12, 0.08, 8);
  }

  // 5) 2 条实木防烫木栈入沙步道（由观沙阶梯垂直接入沙滩腹地）
  for (const uFrac of [0.30, 0.70]) {
    const sp = samples[Math.round(uFrac * segCount)];
    const d0 = dStart + 0.55 + stepWidth * sp.env;
    const d1 = d0 + maxSandWidth * 0.52 * sp.env;
    const y0 = yTopSand + 0.08;
    const y1 = yTopSand + (yWetSand - yTopSand) * 0.66 + 0.08;
    const yaw = Math.atan2(-sp.sh.nz, sp.sh.nx);
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const f = (k + 0.5) / steps;
      const d = d0 + (d1 - d0) * f;
      const y = y0 + (y1 - y0) * f;
      const [wx, , wz] = sp.outPt(d, y);
      woodCol.pushBox(wx, y - 0.10, wz, (d1 - d0) / steps + 0.06, 0.24, 2.2, yaw);
    }
  }

  // 6) 实心建筑感沙滩遮阳伞亭（双态：白膜呈现精致八角几何折伞，三渲二呈现蓝/白/暖橙度假海滨风情）
  const canopyCols = [canopyWhiteCol, canopyBlueCol, canopyAmberCol];
  for (let k = 0; k < umbrellaCount; k++) {
    const u = 0.18 + (0.64 * k) / Math.max(1, umbrellaCount - 1);
    const sp = samples[Math.round(u * segCount)];
    const dIn = dStart + 0.55 + stepWidth * sp.env;
    const dUmb = dIn + (1.6 + maxSandWidth * 0.36 * sp.env);
    const sandY = yTopSand + (yWetSand - yTopSand) * 0.42;
    const [ux, , uz] = sp.outPt(dUmb, sandY);
    // 伞座石墩（埋入沙中 0.35m）
    stoneDarkCol.pushCylinder(ux, sandY - 0.35, uz, 0.42, 0.36, 0.46, 8);
    // 不锈钢立柱
    steelCol.pushCylinder(ux, sandY + 0.08, uz, 0.055, 0.048, 2.65, 8);
    // 实心厚壁八角折伞顶（下缘厚边 + 伞面锥体 + 顶帽）
    const cCol = canopyCols[k % canopyCols.length];
    cCol.pushCylinder(ux, sandY + 2.48, uz, 1.95, 1.88, 0.10, 8);
    cCol.pushCylinder(ux, sandY + 2.58, uz, 1.88, 0.12, 0.56, 8);
    steelCol.pushCylinder(ux, sandY + 3.12, uz, 0.12, 0.04, 0.14, 8);
    // 伞下双张沙滩木躺椅
    const yaw = Math.atan2(-sp.sh.nz, sp.sh.nx);
    for (const side of [-0.72, 0.72]) {
      const lx = ux + sp.sh.tx * side;
      const lz = uz + sp.sh.tz * side;
      addBed(group, lx, sandY + 0.27, lz, yaw + Math.PI / 2, '沙滩躺椅');
      woodCol.pushBox(lx, sandY + 0.20, lz, 1.68, 0.14, 0.56, yaw);
      woodCol.pushBox(lx - sp.sh.nx * 0.55, sandY + 0.38, lz - sp.sh.nz * 0.55, 0.58, 0.12, 0.54, yaw);
    }
  }

  // 7) 可选亲水救生/冲淋实木小平台（仅南大沙滩设 1 处）
  if (hasLifeguardDeck) {
    const sp = samples[Math.round(0.50 * segCount)];
    const dDeck = dStart + 0.55 + stepWidth * sp.env + 1.6;
    const [dx, , dz] = sp.outPt(dDeck, yTopSand);
    const yaw = Math.atan2(-sp.sh.nz, sp.sh.nx);
    woodCol.pushBox(dx, yTopSand + 0.12, dz, 3.6, 0.68, 4.4, yaw);
    // 4 根木亭柱 + 坡顶遮阳棚
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const [ox, oz] of [[-1.5, -1.9], [1.5, -1.9], [1.5, 1.9], [-1.5, 1.9]]) {
      const px = dx + ox * cosY + oz * sinY;
      const pz = dz - ox * sinY + oz * cosY;
      steelCol.pushCylinder(px, yTopSand + 0.42, pz, 0.075, 0.075, 2.75, 8);
    }
    canopyWhiteCol.pushBox(dx, yTopSand + 3.24, dz, 4.2, 0.18, 5.0, yaw);
  }
}

/**
 * 构建北端亲水木栈桥观景码头（精确对应 ArcGIS 航拍图右上角伸入柳江的矩形栈桥码头）。
 */
function buildNorthWoodenJetty(cols, datums) {
  const { stoneLightCol, stoneDarkCol, woodCol, steelCol, canopyWhiteCol } = cols;
  const sh = sampleJinshajiaoShore(338.0); // z ≈ -106.5，北滩正北侧
  const yaw = Math.atan2(-sh.nz, sh.nx);
  const deckY = datums.jettyDeckY; // -4.15m（高于水面 +0.85m）
  const pileBotY = datums.riverBedY + 0.30; // -10.20m（直插河床，绝不悬空）
  const copY = datums.stage1CopY; // -1.94m

  const pt = (dOut, sAlong, y) => [
    sh.x + sh.nx * dOut + sh.tx * sAlong,
    y,
    sh.z + sh.nz * dOut + sh.tz * sAlong,
  ];

  // 1) 岸侧石砌桥头墩（紧贴驳岸外侧 d = 0.60..2.80m）
  const abutPos = pt(1.70, 0, (copY + pileBotY) * 0.5);
  stoneDarkCol.pushBox(abutPos[0], abutPos[1], abutPos[2], 2.2, copY - pileBotY, 4.2, yaw);
  const capPos = pt(1.70, 0, copY + 0.04);
  stoneLightCol.pushBox(capPos[0], capPos[1], capPos[2], 2.4, 0.18, 4.5, yaw);

  // 2) 斜坡踏步引桥（d = 2.6 .. 8.8m，由 copY = -1.94m 降至 jettyDeckY = -4.15m）
  const rampSteps = 12;
  for (let i = 0; i < rampSteps; i++) {
    const f = (i + 0.5) / rampSteps;
    const d = 2.65 + 6.15 * f;
    const y = copY + (deckY - copY) * f;
    const p = pt(d, 0, y - 0.14);
    woodCol.pushBox(p[0], p[1], p[2], 6.15 / rampSteps + 0.06, 0.28, 3.2, yaw);
  }
  // 引桥两侧钢扶手
  for (const sSide of [-1.52, 1.52]) {
    buildRailingRun(
      steelCol,
      [pt(2.65, sSide, copY + 0.05), pt(8.8, sSide, deckY + 0.05)],
      0,
      { height: 0.96, bars: 3, postSpacing: 1.8 }
    );
  }

  // 3) 主亲水木栈桥与 T 形观江平台（d = 8.6 .. 17.8m，宽 7.4m）
  const bridgeMid = pt(10.8, 0, deckY - 0.16);
  woodCol.pushBox(bridgeMid[0], bridgeMid[1], bridgeMid[2], 4.4, 0.32, 3.6, yaw);
  const headMid = pt(15.2, 0, deckY - 0.18);
  woodCol.pushBox(headMid[0], headMid[1], headMid[2], 4.8, 0.36, 7.6, yaw);
  // 白色防撞边梁
  const headTrim = pt(17.68, 0, deckY - 0.18);
  canopyWhiteCol.pushBox(headTrim[0], headTrim[1], headTrim[2], 0.22, 0.42, 7.75, yaw);

  // 4) 12 根深埋至河床的混凝土/钢圆桩基
  const pileCoords = [
    [4.6, -1.4], [4.6, 1.4],
    [7.8, -1.4], [7.8, 1.4],
    [10.8, -1.6], [10.8, 1.6],
    [13.4, -3.3], [13.4, 0.0], [13.4, 3.3],
    [17.1, -3.3], [17.1, 0.0], [17.1, 3.3],
  ];
  for (const [d, sAlong] of pileCoords) {
    const pTopY = d < 8.8 ? copY + (deckY - copY) * clamp((d - 2.65) / 6.15) - 0.20 : deckY - 0.24;
    const p = pt(d, sAlong, pileBotY);
    stoneDarkCol.pushCylinder(p[0], pileBotY, p[2], 0.24, 0.22, pTopY - pileBotY, 8);
  }

  // 5) 平台护栏与 4 个游艇系船双柱
  for (const sSide of [-3.65, 3.65]) {
    buildRailingRun(
      steelCol,
      [pt(12.9, sSide, deckY), pt(17.4, sSide, deckY)],
      0,
      { height: 0.96, bars: 3, postSpacing: 1.6 }
    );
    const bPos = pt(17.2, sSide * 0.85, deckY);
    steelCol.pushCylinder(bPos[0], bPos[1], bPos[2], 0.14, 0.12, 0.48, 8);
  }
}

/**
 * 构建金沙角波浪广场与南北人工沙滩模块。
 */
export function createJinshajiaoWavePlazaAndBeaches(datums, _mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'JinshajiaoWavePlazaAndBeachesModule';

  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'JinshajiaoWavePlaza';
  modGroup.add(plazaGroup);

  const beachGroup = new THREE.Group();
  beachGroup.name = 'JinshajiaoArtificialBeaches';
  modGroup.add(beachGroup);

  const plazaY = datums.plazaY; // -1.90m
  const foundY = datums.groundY - 1.25; // -3.45m
  const waterY = datums.waterY; // -5.00m

  // ── A. 波浪广场（JinshajiaoWavePlaza） ───────────────────────────────────────
  const plazaLightCol = createCollector();  // cbdPlazaLight：波浪广场浅色花岗岩底面
  const plazaWaveCol = createCollector();   // fqStoneDark：4 道标志性深灰花岗岩 S 波浪带
  const plazaWarmCol = createCollector();   // fqStoneWarm：弧形阶梯看台、花池台座
  const plazaTrimCol = createCollector();   // ybGreyBrick：压顶饰边与分隔线
  const soilCol = createCollector();        // ybForestDark：花池种植土
  const woodCol = createCollector();        // fqWood：观江座椅木板与江面浮台木甲板
  const raftWhiteCol = createCollector();   // fqCanopyWhite：江面浮台白边框
  const raftBlueCol = createCollector();    // fqCanopyBlue：江面浮台蓝浮筒
  const raftRedCol = createCollector();     // cbdSignRed：江面浮台红浮标
  const raftAmberCol = createCollector();   // fqCanopyAmber：江面浮台暖橙标识
  const steelCol = createCollector();       // cbdBubugaoSilver：栏杆与系缆柱

  // 1) 主花岗岩广场实体台基（按 Z 每 4m 分片精确贴合弧形西界与实测东岸线）
  const zRows = [];
  for (let z = -37; z <= 41; z += 4) zRows.push(z);
  const westEdge = [];
  const eastEdge = [];
  for (const z of zRows) {
    const span = wavePlazaSpanAtZ(z);
    if (!span) continue;
    westEdge.push([span[0], z]);
    eastEdge.push([span[1], z]);
  }
  if (westEdge.length >= 2) {
    const plazaRing = [...westEdge, ...eastEdge.reverse()];
    plazaLightCol.pushExtrudedPolygon(plazaRing, foundY, plazaY);
  }

  // 2) 纵向放射/条纹石材肌理嵌条（复刻航拍图中清晰可见的等距浅灰铺装条纹）
  for (let stripeX = 326; stripeX <= 412; stripeX += 5.5) {
    const pts = [];
    for (let z = -34; z <= 38; z += 4) {
      const span = wavePlazaSpanAtZ(z);
      if (!span) continue;
      if (stripeX > span[0] + 2.2 && stripeX < span[1] - 1.8) {
        pts.push([stripeX, z]);
      }
    }
    if (pts.length >= 2) {
      pushSolidPathRibbon(plazaWarmCol, pts, 0.24, plazaY - 0.04, plazaY + 0.018);
    }
  }

  // 3) 4 条贯穿波浪广场的标志性 S 形深色花岗岩大波浪铺装带（精雕 3D 实体凸起 4cm，杜绝闪面）
  for (const [baseZ, amp, phase, halfW] of [
    [-25.0, 5.8, 0.2, 2.25],
    [-6.5, 7.2, 1.3, 2.55],
    [12.5, 6.8, 2.1, 2.55],
    [29.0, 5.0, 0.7, 2.10],
  ]) {
    const wavePts = [];
    for (let x = 316; x <= 416; x += 2.2) {
      const z = baseZ + amp * Math.sin(((x - 322) / 46) * Math.PI * 2 + phase);
      const span = wavePlazaSpanAtZ(z);
      if (span && x > span[0] + 2.6 && x < span[1] - 2.0 && !isInJinshajiaoProtectedRoad(x, z, 2.0)) {
        wavePts.push([x, z]);
      } else if (wavePts.length >= 2) {
        pushSolidPathRibbon(plazaWaveCol, wavePts, halfW, plazaY - 0.06, plazaY + 0.038);
        wavePts.length = 0;
      } else {
        wavePts.length = 0;
      }
    }
    if (wavePts.length >= 2) {
      pushSolidPathRibbon(plazaWaveCol, wavePts, halfW, plazaY - 0.06, plazaY + 0.038);
    }
  }

  // 4) 广场西弧 4 级阶梯式弧形观江大看台（背靠西侧绿带，面向波浪广场与柳江，z: +2 .. +38）
  const amphiSegs = 16;
  for (let tier = 0; tier < 4; tier++) {
    const tierTopY = plazaY + (tier + 1) * 0.36;
    const tierPts = [];
    for (let i = 0; i <= amphiSegs; i++) {
      const u = i / amphiSegs;
      const z = 3.0 + u * 35.0;
      const span = wavePlazaSpanAtZ(z);
      if (!span) continue;
      // 逐级向西退台 1.05m，始终严守 road#7 净空
      const x = span[0] + 3.8 - tier * 1.05;
      if (!isInJinshajiaoProtectedRoad(x, z, 1.5)) {
        tierPts.push([x, z]);
      }
    }
    if (tierPts.length >= 2) {
      pushSolidPathRibbon(
        tier % 2 === 0 ? plazaWarmCol : plazaLightCol,
        tierPts,
        0.58,
        foundY,
        tierTopY
      );
      // 最上层附加木质观江长座面
      if (tier === 1 || tier === 3) {
        pushSolidPathRibbon(woodCol, tierPts, 0.34, tierTopY - 0.02, tierTopY + 0.07);
      }
    }
  }

  // 5) 4 座椭圆形立体棕榈花池（精确落位于波浪广场南北两翼，避开船形观景台）
  const planters = [
    { cx: 317.5, cz: 20.5, rx: 4.6, rz: 11.2, rot: -0.24 },
    { cx: 344.5, cz: 23.0, rx: 4.2, rz: 10.5, rot: 0.48 },
    { cx: 363.5, cz: 35.0, rx: 2.1, rz: 4.4, rot: -0.62 },
    { cx: 368.0, cz: -24.5, rx: 3.4, rz: 7.4, rot: 0.52 },
  ];
  for (const pl of planters) {
    const outer = ellipseRing(pl.cx, pl.cz, pl.rx, pl.rz, pl.rot, 24);
    const inner = ellipseRing(pl.cx, pl.cz, Math.max(0.5, pl.rx - 0.32), Math.max(0.5, pl.rz - 0.32), pl.rot, 24);
    plazaWarmCol.pushExtrudedPolygon(outer, foundY, plazaY + 0.44);
    plazaTrimCol.pushExtrudedPolygon(outer, plazaY + 0.44, plazaY + 0.54);
    soilCol.pushExtrudedPolygon(inner, plazaY + 0.38, plazaY + 0.50);
  }

  // 6) 波浪广场临江下沉亲水观江阶梯石台（位于岸线外侧 d = +0.58 .. +4.35m，无缝衔接南北双沙滩观沙坐阶，杜绝任何缺口！）
  const waterStepTiers = 4;
  const waveShoreSamples = [];
  const waveSStart = 169.2;
  const waveSEnd = 258.8;
  const waveSegs = 28;
  for (let i = 0; i <= waveSegs; i++) {
    const s = waveSStart + (waveSEnd - waveSStart) * (i / waveSegs);
    waveShoreSamples.push(sampleJinshajiaoShore(s));
  }
  for (let tier = 0; tier < waterStepTiers; tier++) {
    const t0 = tier / waterStepTiers;
    const t1 = (tier + 1) / waterStepTiers;
    const d0 = 0.58 + t0 * 3.72;
    const d1 = 0.58 + t1 * 3.72 + 0.08;
    const yTop = datums.stage1CopY - 0.10 - tier * 0.48;
    const secs = waveShoreSamples.map((sh) => ({
      inner: [sh.x + sh.nx * d0, yTop, sh.z + sh.nz * d0],
      outer: [sh.x + sh.nx * d1, yTop, sh.z + sh.nz * d1],
      yBot: datums.beachFoundationY,
      outN: [sh.nx, sh.nz],
    }));
    pushSolidSectionStrip(tier % 2 === 0 ? plazaLightCol : plazaWarmCol, secs);
  }

  // 南北接驳过渡石墩端墙（s=170.0 与 s=258.0，清晰收口沙滩弯月与波浪广场亲水石阶交接点）
  for (const sJoint of [170.0, 258.0]) {
    const sh = sampleJinshajiaoShore(sJoint);
    const yaw = Math.atan2(-sh.nz, sh.nx);
    const px = sh.x + sh.nx * 2.55;
    const pz = sh.z + sh.nz * 2.55;
    const pierTop = datums.stage1CopY - 0.06;
    const pierBot = datums.beachFoundationY;
    plazaWarmCol.pushBox(px, (pierTop + pierBot) * 0.5, pz, 4.15, pierTop - pierBot, 1.35, yaw);
    plazaTrimCol.pushBox(px, pierTop + 0.05, pz, 4.30, 0.14, 1.50, yaw);
  }

  // 7) 4 座江面漂浮戏水/安全标志浮台（严格对应 ArcGIS 航拍图波浪广场与沙滩外开阔江面的 4 个方浮台，全数远离沙滩堰墙 >= 18m！）
  const riverRafts = [
    { s: 138, dist: 46, accent: raftRedCol },   // 南沙滩外开阔江面（远避 24m 宽南沙滩）
    { s: 186, dist: 34, accent: raftRedCol },   // 波浪广场南外
    { s: 222, dist: 35, accent: raftBlueCol },  // 波浪广场中外
    { s: 266, dist: 38, accent: raftAmberCol }, // 北沙滩外开阔江面
  ];
  for (const rf of riverRafts) {
    const sh = sampleJinshajiaoShore(rf.s);
    const rx = sh.x + sh.nx * rf.dist;
    const rz = sh.z + sh.nz * rf.dist;
    const yaw = Math.atan2(-sh.nz, sh.nx);
    // 实心吃水浮箱（深入水下 -0.68m，高出水面 +0.32m）
    raftWhiteCol.pushBox(rx, waterY - 0.18, rz, 4.4, 1.0, 4.4, yaw);
    // 顶部色彩标识方块与防腐木甲板
    rf.accent.pushBox(rx, waterY + 0.35, rz, 3.6, 0.10, 3.6, yaw);
    woodCol.pushBox(rx, waterY + 0.41, rz, 2.4, 0.06, 2.4, yaw);
    // 四角低矮安全护柱
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const [ox, oz] of [[-1.95, -1.95], [1.95, -1.95], [1.95, 1.95], [-1.95, 1.95]]) {
      steelCol.pushCylinder(rx + ox * c + oz * s, waterY + 0.30, rz - ox * s + oz * c, 0.07, 0.06, 0.65, 6);
    }
  }

  // 刷新波浪广场网格
  flushCol(plazaGroup, plazaLightCol, 'cbdPlazaLight', materialLib, 'WavePlazaGraniteSlab', { edgeAngle: 28 });
  flushCol(plazaGroup, plazaWaveCol, 'fqStoneDark', materialLib, 'WavePlazaSinusoidalRibbons', { edgeAngle: 28 });
  flushCol(plazaGroup, plazaWarmCol, 'fqStoneWarm', materialLib, 'WavePlazaAmphitheaterAndPlanters', { edgeAngle: 26 });
  flushCol(plazaGroup, plazaTrimCol, 'ybGreyBrick', materialLib, 'WavePlazaPlanterCurbs', { edgeAngle: 24 });
  flushCol(plazaGroup, soilCol, 'ybForestDark', materialLib, 'WavePlazaPlanterSoil', { edges: false });
  flushCol(plazaGroup, woodCol, 'fqWood', materialLib, 'WavePlazaTimberSeatingAndRaftDeck', { edgeAngle: 26 });
  flushCol(plazaGroup, raftWhiteCol, 'fqCanopyWhite', materialLib, 'RiverFloatingRaftPontoons', { edgeAngle: 24 });
  flushCol(plazaGroup, raftBlueCol, 'fqCanopyBlue', materialLib, 'RiverFloatingRaftBlueAccent', { edgeAngle: 28 });
  flushCol(plazaGroup, raftRedCol, 'cbdSignRed', materialLib, 'RiverFloatingRaftRedAccent', { edgeAngle: 28 });
  flushCol(plazaGroup, raftAmberCol, 'fqCanopyAmber', materialLib, 'RiverFloatingRaftAmberAccent', { edgeAngle: 28 });
  flushCol(plazaGroup, steelCol, 'cbdBubugaoSilver', materialLib, 'WavePlazaSteelPosts', {
    softEdges: true,
    edgeAngle: 32,
  });

  // ── B. 南北双人工亲水沙滩与北侧木栈桥码头（JinshajiaoArtificialBeaches） ──────
  const bCols = {
    stoneLightCol: createCollector(), // fqStoneLight：观沙阶梯浅色层与系船墩
    stoneDarkCol: createCollector(),  // fqStoneDark：观沙阶梯深色层、桥头墩与桩基
    weirCol: createCollector(),       // embankmentWall：水下弧形挡沙石堰与护脚
    drySandCol: createCollector(),    // ybWallCream：金色干沙缓坡
    wetSandCol: createCollector(),    // cbdWuxingOchre：湿沙潮间带
    woodCol: createCollector(),       // fqWood：木栈道、北侧木栈桥与沙滩躺椅
    canopyWhiteCol: createCollector(),// fqCanopyWhite：白遮阳伞与救生亭顶
    canopyBlueCol: createCollector(), // fqCanopyBlue：海蓝遮阳伞
    canopyAmberCol: createCollector(),// fqCanopyAmber：暖橙遮阳伞
    steelCol: createCollector(),      // cbdBubugaoSilver：不锈钢伞杆与栈桥护栏
  };

  // 1) 南侧弯月形人工沙滩（s: 74 .. 170，长 ~96m）
  buildCrescentSandBeach(beachGroup, bCols, datums, {
    sStart: 74.0,
    sEnd: 170.0,
    maxSandWidth: 18.5,
    stepWidth: 3.6,
    stepTiers: 5,
    umbrellaCount: 6,
    hasLifeguardDeck: true,
  });

  // 2) 北侧弯月形人工沙滩（s: 258 .. 326，长 ~68m）
  buildCrescentSandBeach(beachGroup, bCols, datums, {
    sStart: 258.0,
    sEnd: 326.0,
    maxSandWidth: 14.8,
    stepWidth: 3.0,
    stepTiers: 4,
    umbrellaCount: 4,
    hasLifeguardDeck: false,
  });

  // 3) 北端亲水木栈桥观景码头（s ≈ 338，对应 ArcGIS 航拍图右上角栈桥）
  buildNorthWoodenJetty(bCols, datums);

  // 刷新双沙滩与北木栈桥网格
  flushCol(beachGroup, bCols.stoneLightCol, 'fqStoneLight', materialLib, 'BeachesGraniteStepsLight', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.stoneDarkCol, 'fqStoneDark', materialLib, 'BeachesGraniteStepsDarkAndPilings', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.weirCol, 'embankmentWall', materialLib, 'BeachesSandRetainingWeirWall', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.drySandCol, 'ybWallCream', materialLib, 'BeachesDryGoldenSand', {
    softEdges: true,
    edgeAngle: 35,
  });
  flushCol(beachGroup, bCols.wetSandCol, 'cbdWuxingOchre', materialLib, 'BeachesWetForeshoreSand', {
    softEdges: true,
    edgeAngle: 35,
  });
  flushCol(beachGroup, bCols.woodCol, 'fqWood', materialLib, 'BeachesBoardwalksAndNorthJetty', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.canopyWhiteCol, 'fqCanopyWhite', materialLib, 'BeachesWhiteParasolsAndCabana', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.canopyBlueCol, 'fqCanopyBlue', materialLib, 'BeachesBlueParasols', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.canopyAmberCol, 'fqCanopyAmber', materialLib, 'BeachesAmberParasols', { edgeAngle: 26 });
  flushCol(beachGroup, bCols.steelCol, 'cbdBubugaoSilver', materialLib, 'BeachesSteelPolesAndJettyRailings', {
    softEdges: true,
    edgeAngle: 32,
  });

  return modGroup;
}
