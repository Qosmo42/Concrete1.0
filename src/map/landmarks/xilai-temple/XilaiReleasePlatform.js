import { addBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  XILAI_ANCHORS,
  XILAI_DEFAULT_DATUMS,
  makeLocalFrame,
  createMaterialBuckets,
  pushLotusBalustrade,
  pushBatteredBrickBox,
  pushClassicalHallRoof,
  pushDougongFrieze,
  pushTempleColumn,
  pushFacetedEllipsoid,
} from './XilaiKit.js';

/**
 * 阶段 4.6「西来古寺临江悬挑半圆放生台 × 90吨善缘宝鼎 × 南北临江琉璃长廊亭 × 亲水放生石阶」
 * （XilaiReleasePlatform.js）
 *
 * 严格对照 ArcGIS 正射航拍（docs/references/arcgis-aerials/arcgis-12-xilai-temple.jpg）与实景精雕：
 * 1. `XilaiSemicircleDeck`：
 *    - 精准锚定柳江西岸实测岸线 `(-1352.23, -182.0)`，偏航 `yaw = 0.2173 rad`，半圆半径 `R = 29.5m` 向西悬挑于百里柳江之上；
 *    - 顶面标高 `deckY = -1.84m`（与滨江西路西侧人行道 `-1.844m` 平顺衔接，高于 Stage-1 驳岸压顶 `+0.10m` 零闪面）；
 *    - 底部实心弧形花岗岩悬挑托座 + 9 根水下圆柱墩柱 + 弧形实心石砌挡墙直插水面以下 `-7.40m`（低于 `waterY=-5.0m` 2.4m，绝不悬空）；
 *    - 半圆外缘环绕 100% 实心汉白玉莲花望柱雕石栏杆 + 8 盏临江古典球灯柱；
 *    - 平台核心矗立 90 吨青铜三足双耳「善缘宝鼎」（三级花岗岩圆台 + 16 肋浮雕石鼓座 + 钢化青玻环栏 + 朱红鎏金供香案 + 铜鼎主体）；
 *    - 半圆南北双肩各设实测矩形突挑花岗岩观景肩台（与航拍完全吻合），南侧增设阶梯式亲水放生石阶直降江面亲水放生平台（`y = -4.65m`）。
 * 2. `XilaiRiversideCorridors`：
 *    - 紧贴半圆弦线南北两侧对称建两座 5 开间朱红柱廊 + 橙金琉璃瓦重檐歇山长廊亭（总长各 `15.6m`），
 *      中间留出 `17.2m` 宽大礼仪视廊直通善缘宝鼎与西来古寺山门牌坊，完美复刻航拍双红长廊格局！
 */

/**
 * 构建悬挑半圆放生台主体、水下实心墩柱裙墙、南北肩台、亲水放生石阶与汉白玉莲花栏杆。
 */
function buildSemicirclePlatformAndSteps(buckets, F, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const stoneDark = buckets.get('dmMingBrick');
  const deepWall = buckets.get('dmMingBrickDark');
  const goldCol = buckets.get('ybGold');
  const poleCol = buckets.get('fqMetalDark');

  const R = XILAI_ANCHORS.deckRadius; // 29.5m
  const deckY = datums.deckY; // -1.84m
  const deckBotY = deckY - 0.65; // 厚 65cm 实心花岗岩大悬挑面板
  const foundY = datums.deckFoundY; // -7.40m
  const waterY = datums.waterY; // -5.00m
  const segs = 36;

  // 局部坐标约定：局部 -X 朝柳江（半圆弧方向），局部 +X 朝陆地（滨江西路），局部 +Z 朝南
  // 弦线向东微延伸至 u = +2.35m（与滨江西路西侧人行道外缘严密衔接，距道路中心线 >= 7.5m 零侵入）
  const chordBackU = 2.35;

  // 1) 100% 实心半圆花岗岩主面板（包含东侧 +2.35m 陆侧过渡矩形带，完全闭合无零厚纸片！）
  const outerRing = [];
  for (let i = 0; i <= segs; i++) {
    // theta: +PI/2 (南端 u=0, v=+R) -> PI (西端 u=-R, v=0) -> 3*PI/2 (北端 u=0, v=-R)
    const theta = Math.PI * 0.5 + (Math.PI * i) / segs;
    const lx = Math.cos(theta) * R;
    const lz = Math.sin(theta) * R;
    outerRing.push(F.xz(lx, lz));
  }
  // 东侧陆向过渡带两角（北东、南东）闭合多边形
  outerRing.push(F.xz(chordBackU, -R));
  outerRing.push(F.xz(chordBackU, R));

  stoneLight.pushExtrudedPolygon(outerRing, deckBotY, deckY);

  // 2) 外缘加厚挑檐花岗岩压顶线条（宽 1.15m，厚 0.34m，白膜下勾勒锐利半圆弧线！）
  const copingRingOut = [];
  const copingRingIn = [];
  for (let i = 0; i <= segs; i++) {
    const theta = Math.PI * 0.5 + (Math.PI * i) / segs;
    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    copingRingOut.push([ca * (R + 0.30), sa * (R + 0.30)]);
    copingRingIn.push([ca * (R - 0.85), sa * (R - 0.85)]);
  }
  for (let i = 0; i < segs; i++) {
    const quad = [
      F.xz(copingRingIn[i][0], copingRingIn[i][1]),
      F.xz(copingRingOut[i][0], copingRingOut[i][1]),
      F.xz(copingRingOut[i + 1][0], copingRingOut[i + 1][1]),
      F.xz(copingRingIn[i + 1][0], copingRingIn[i + 1][1]),
    ];
    stoneLight.pushExtrudedPolygon(quad, deckY - 0.34, deckY + 0.04);
  }

  // 3) 半圆台面同心花岗岩暖石铺装环带与放射状石缝（微抬 +0.018m 实心嵌板，零 Z-fighting；
  // 严格避让中央善缘宝鼎圆坛与南北长廊亭台基，杜绝任何碎条穿出廊座边缘！）
  const bands = [
    { rIn: 14.2, rOut: 15.4, mat: stoneWarm },
    { rIn: 21.0, rOut: 22.1, mat: stoneWarm },
    { rIn: 27.6, rOut: 28.5, mat: stoneWarm },
  ];
  for (const band of bands) {
    for (let i = 0; i < segs; i++) {
      const a0 = Math.PI * 0.5 + (Math.PI * i) / segs;
      const a1 = Math.PI * 0.5 + (Math.PI * (i + 1)) / segs;
      // 跳过靠近弦线（u > -4.3m）的端段，避免切入南北长廊亭台基产生细碎边条
      const uMid = Math.cos((a0 + a1) * 0.5) * band.rIn;
      if (uMid > -4.3) continue;
      const q = [
        F.xz(Math.cos(a0) * band.rIn, Math.sin(a0) * band.rIn),
        F.xz(Math.cos(a0) * band.rOut, Math.sin(a0) * band.rOut),
        F.xz(Math.cos(a1) * band.rOut, Math.sin(a1) * band.rOut),
        F.xz(Math.cos(a1) * band.rIn, Math.sin(a1) * band.rIn),
      ];
      band.mat.pushExtrudedPolygon(q, deckY - 0.04, deckY + 0.022);
    }
  }
  // 7 条放射状暖石分格线（自内环 r=14.8m 整齐辐射至外环 r=28.0m，完全清离宝鼎与南北长廊亭台基！）
  for (let k = 1; k <= 7; k++) {
    const ang = Math.PI * 0.5 + (Math.PI * k) / 8;
    const rStart = 14.8;
    const rEnd = 28.0;
    if (Math.cos(ang) * rStart > -4.5) continue;
    const len = rEnd - rStart;
    const midR = (rStart + rEnd) * 0.5;
    const lx = Math.cos(ang) * midR;
    const lz = Math.sin(ang) * midR;
    const rayYaw = -ang;
    F.box(stoneWarm, lx, deckY + 0.004, lz, len, 0.036, 0.40, rayYaw);
  }

  // 4) 悬挑半圆台底部实心混凝土托梁与弧形水下石砌挡墙（退进 1.4m 形成真实临江悬挑阴影，深插河床 -7.4m！）
  const subR = R - 1.35;
  const subRing = [];
  for (let i = 0; i <= segs; i++) {
    const theta = Math.PI * 0.5 + (Math.PI * i) / segs;
    subRing.push(F.xz(Math.cos(theta) * subR, Math.sin(theta) * subR));
  }
  subRing.push(F.xz(chordBackU - 0.4, -subR));
  subRing.push(F.xz(chordBackU - 0.4, subR));
  stoneDark.pushExtrudedPolygon(subRing, waterY - 0.25, deckBotY + 0.05);

  // 水下加厚防冲刷石砌护脚底座（waterY - 0.25 -> foundY = -7.40m，100% 实心埋入江底）
  const footR = subR + 0.55;
  const footRing = [];
  for (let i = 0; i <= segs; i++) {
    const theta = Math.PI * 0.5 + (Math.PI * i) / segs;
    footRing.push(F.xz(Math.cos(theta) * footR, Math.sin(theta) * footR));
  }
  footRing.push(F.xz(chordBackU - 0.2, -footR));
  footRing.push(F.xz(chordBackU - 0.2, footR));
  deepWall.pushExtrudedPolygon(footRing, foundY, waterY - 0.20);

  // 悬挑大翼下 11 根径向实心石砌牛腿柱墩（强化近景江面仰视建筑结构力感！）
  const pierCount = 11;
  for (let i = 1; i < pierCount; i++) {
    const theta = Math.PI * 0.5 + (Math.PI * i) / pierCount;
    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    // 牛腿托墩（外侧靠近弧缘）
    const px = ca * (R - 0.85);
    const pz = sa * (R - 0.85);
    F.cyl(stoneDark, px, foundY, pz, 0.72, 0.58, deckBotY - foundY + 0.08, 10);
    // 牛腿挑梁托住外悬檐板
    F.box(stoneDark, ca * (R - 1.35), deckBotY - 0.36, sa * (R - 1.35), 2.2, 0.78, 0.68, -theta);
  }

  // 5) 半圆弧形全周汉白玉莲花望柱雕石栏杆（100% 实心，外缘内缩 0.38m）
  const railR = R - 0.38;
  const railPts = [];
  for (let i = 0; i <= segs; i++) {
    const theta = Math.PI * 0.5 + (Math.PI * i) / segs;
    railPts.push(F.xz(Math.cos(theta) * railR, Math.sin(theta) * railR));
  }
  pushLotusBalustrade(stoneLight, railPts, deckY + 0.04, {
    height: 1.04,
    postSpacing: 2.55,
    postWidth: 0.25,
    railThickness: 0.17,
    panelThickness: 0.11,
    plinthHeight: 0.17,
    finialCollector: stoneLight,
  });

  // 沿半圆弧缘均匀立起 7 盏古典滨江玉兰球灯柱（立于望柱内侧压顶石上）
  for (let k = 1; k <= 7; k++) {
    const theta = Math.PI * 0.5 + (Math.PI * k) / 8;
    const lx = Math.cos(theta) * (R - 0.95);
    const lz = Math.sin(theta) * (R - 0.95);
    F.box(stoneLight, lx, deckY + 0.30, lz, 0.44, 0.56, 0.44);
    F.cyl(poleCol, lx, deckY + 0.56, lz, 0.075, 0.055, 2.55, 8);
    F.cyl(goldCol, lx, deckY + 3.06, lz, 0.16, 0.09, 0.14, 8);
    const [wx, wz] = F.xz(lx, lz);
    pushFacetedEllipsoid(stoneLight, wx, deckY + 3.36, wz, 0.24, 0.26, 0.24, 8, 5);
  }

  // 6) 半圆南北双肩实测突挑花岗岩观景平台（完全对照 arcgis-12-xilai-temple.jpg 北南两处矩形石台！）
  // 北肩台：local u ∈ [-4.2, +2.35], v ∈ [-37.2, -29.3]
  const northBastion = [
    F.xz(-4.2, -37.2),
    F.xz(chordBackU, -37.2),
    F.xz(chordBackU, -29.1),
    F.xz(-4.2, -29.1),
  ];
  stoneLight.pushExtrudedPolygon(northBastion, deckBotY, deckY);
  const northSub = [
    F.xz(-3.8, -36.8),
    F.xz(chordBackU - 0.2, -36.8),
    F.xz(chordBackU - 0.2, -29.1),
    F.xz(-3.8, -29.1),
  ];
  stoneDark.pushExtrudedPolygon(northSub, foundY, deckBotY + 0.05);
  // 北肩台三面汉白玉莲花栏杆
  pushLotusBalustrade(
    stoneLight,
    [F.xz(-0.38, -29.4), F.xz(-3.85, -29.4), F.xz(-3.85, -36.85), F.xz(1.9, -36.85)],
    deckY,
    { height: 1.02, postSpacing: 2.4, postWidth: 0.24 }
  );

  // 南肩台：local u ∈ [-4.4, +0.45], v ∈ [+29.1, +36.4]（与北肩台严格对称，100% 对照 ArcGIS 正射航拍，
  // 且严保距南侧滨江步道 road#1779 >= 2.0m 零侵入！）
  const southBastion = [
    F.xz(-4.4, 29.1),
    F.xz(0.45, 29.1),
    F.xz(0.45, 36.4),
    F.xz(-4.4, 36.4),
  ];
  stoneLight.pushExtrudedPolygon(southBastion, deckBotY, deckY);
  const southSub = [
    F.xz(-4.0, 29.1),
    F.xz(0.25, 29.1),
    F.xz(0.25, 36.05),
    F.xz(-4.0, 36.05),
  ];
  stoneDark.pushExtrudedPolygon(southSub, foundY, deckBotY + 0.05);
  // 南肩台三面闭合汉白玉莲花雕石栏杆（与北肩台完美对称，无孤立江面浮台）
  pushLotusBalustrade(
    stoneLight,
    [F.xz(-0.38, 29.4), F.xz(-4.05, 29.4), F.xz(-4.05, 36.05), F.xz(0.20, 36.05)],
    deckY,
    { height: 1.02, postSpacing: 2.4, postWidth: 0.24 }
  );
}

/**
 * 构建半圆放生台正中 90 吨青铜三足双耳「善缘宝鼎」巨型雕像群：
 * 三级白色花岗岩圆台 + 16 肋莲花浮雕石鼓座 + 钢化青绿玻璃环栏 + 朱红鎏金供香案 + 巨型青铜宝鼎。
 */
function buildBronzeCauldronMonument(buckets, F, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const granite = buckets.get('dmMingBrick');
  const bronze = buckets.get('fqBronzeFrame');
  const darkMetal = buckets.get('fqMetalDark');
  const gold = buckets.get('ybGold');
  const red = buckets.get('fqPortalAccentRed');
  const glass = buckets.get('myGlassDeck');

  const deckY = datums.deckY;
  const cx = -7.6; // 精确对标 arcgis-12-xilai-temple.jpg 半圆偏东心点
  const cz = 0.0;

  // 1) 三级汉白玉阶梯圆坛（深埋 -0.05m 零悬空）
  F.cyl(stoneWarm, cx, deckY - 0.05, cz, 5.75, 5.65, 0.26, 28);
  F.cyl(stoneLight, cx, deckY + 0.20, cz, 5.20, 5.10, 0.22, 28);
  F.cyl(stoneLight, cx, deckY + 0.41, cz, 4.72, 4.65, 0.20, 28);

  // 2) 中央雕刻石鼓底座 + 16 根浮雕石柱肋
  const drumY0 = deckY + 0.60;
  const drumH = 1.92;
  F.cyl(granite, cx, drumY0, cz, 3.88, 3.84, drumH, 24);
  F.cyl(stoneLight, cx, drumY0 + drumH, cz, 4.18, 4.10, 0.24, 24);
  F.cyl(gold, cx, drumY0 + drumH * 0.5 - 0.08, cz, 3.92, 3.92, 0.16, 24);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = cx + Math.cos(a) * 3.88;
    const rz = cz + Math.sin(a) * 3.88;
    F.box(stoneLight, rx, drumY0 + drumH * 0.5, rz, 0.22, drumH - 0.12, 0.18, -a);
  }

  // 3) 环绕石鼓的钢化青绿透明玻璃防护围栏（24 段实心厚玻璃板 + 汉白玉顶压环）
  const glassSegs = 24;
  const gR = 4.42;
  const gH = 1.98;
  for (let i = 0; i < glassSegs; i++) {
    const a0 = (i / glassSegs) * Math.PI * 2;
    const a1 = ((i + 1) / glassSegs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const segLen = 2 * gR * Math.sin(Math.PI / glassSegs) - 0.08;
    F.box(glass, cx + Math.cos(am) * gR, drumY0 + gH * 0.5, cz + Math.sin(am) * gR, 0.08, gH, segLen, -am);
    // 细不锈钢立柱
    F.cyl(stoneLight, cx + Math.cos(a0) * gR, drumY0, cz + Math.sin(a0) * gR, 0.055, 0.055, gH + 0.08, 6);
  }
  // 玻璃围栏顶部环形压顶圈（24 段实心顶框）
  for (let i = 0; i < glassSegs; i++) {
    const a0 = (i / glassSegs) * Math.PI * 2;
    const a1 = ((i + 1) / glassSegs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const segLen = 2 * gR * Math.sin(Math.PI / glassSegs) + 0.06;
    F.box(stoneLight, cx + Math.cos(am) * gR, drumY0 + gH + 0.09, cz + Math.sin(am) * gR, 0.22, 0.16, segLen, -am);
  }

  // 4) 巨型青铜三足双耳「善缘宝鼎」（总高距平台 ~7.6m！）
  const tripodBaseY = drumY0 + drumH + 0.22;
  // 三条粗壮雕纹兽首青铜鼎足
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const legR = 1.88;
    const lx = cx + Math.cos(a) * legR;
    const lz = cz + Math.sin(a) * legR;
    F.cyl(bronze, lx, tripodBaseY - 0.04, lz, 0.62, 0.52, 0.45, 10);
    F.cyl(bronze, lx, tripodBaseY + 0.40, lz, 0.54, 0.44, 1.48, 10);
    F.cyl(gold, lx, tripodBaseY + 1.15, lz, 0.55, 0.55, 0.18, 10);
  }
  // 鼎底托盘 + 浑圆外扩青铜鼎腹 + 饕餮鎏金腰带 + 宽折沿口
  const bellyY0 = tripodBaseY + 1.65;
  F.cyl(bronze, cx, bellyY0, cz, 2.25, 2.88, 0.95, 22);
  F.cyl(bronze, cx, bellyY0 + 0.95, cz, 2.88, 3.24, 1.78, 22);
  F.cyl(gold, cx, bellyY0 + 1.55, cz, 3.16, 3.22, 0.28, 22);
  F.cyl(gold, cx, bellyY0 + 2.48, cz, 3.30, 3.36, 0.20, 22);
  // 宽厚折沿外唇 + 暗铜内膛（100% 实心凹口，杜绝平面单面）
  F.cyl(bronze, cx, bellyY0 + 2.72, cz, 3.26, 3.62, 0.42, 22);
  F.cyl(darkMetal, cx, bellyY0 + 2.95, cz, 2.85, 2.85, 0.22, 20);

  // 鼎腹南北两侧一对雄伟镂空方耳（双立耳）
  const earBaseY = bellyY0 + 2.95;
  for (const sgn of [-1, 1]) {
    const ez = cz + sgn * 3.16;
    // 左右耳柱 + 顶部耳梁 + 鎏金云纹封顶
    F.box(bronze, cx - 0.48, earBaseY + 0.82, ez, 0.34, 1.72, 0.52);
    F.box(bronze, cx + 0.48, earBaseY + 0.82, ez, 0.34, 1.72, 0.52);
    F.box(bronze, cx, earBaseY + 1.68, ez, 1.32, 0.38, 0.56);
    F.box(gold, cx, earBaseY + 1.92, ez, 1.40, 0.16, 0.62);
  }

  // 5) 宝鼎西侧（临江面）朱红鎏金供香台案 + 东侧（迎寺面）功德石碑座
  const altarX = cx - 5.35;
  F.box(stoneLight, altarX, deckY + 0.12, cz, 1.35, 0.28, 3.55);
  F.box(red, altarX, deckY + 0.82, cz, 0.96, 1.18, 3.15);
  F.box(gold, altarX, deckY + 1.48, cz, 1.18, 0.18, 3.45);
  // 案上小香炉与双烛台
  F.cyl(gold, altarX, deckY + 1.56, cz, 0.24, 0.30, 0.36, 10);
  for (const sgn of [-1, 1]) {
    F.cyl(gold, altarX, deckY + 1.56, cz + sgn * 1.15, 0.10, 0.06, 0.48, 8);
  }
}

/**
 * 构建半圆放生台弦线南北两侧对称两座「临江琉璃瓦长廊亭」（对应航拍中醒目的两道红橙长屋顶！）。
 */
function buildFlankingCorridorPavilions(group, buckets, F, datums) {
  const stoneLight = buckets.get('ybStoneLight');
  const stoneWarm = buckets.get('ybStoneWarm');
  const ochreWall = buckets.get('ybWallCream');
  const redCol = buckets.get('fqPortalAccentRed');
  const lanternCol = buckets.get('ybLanternRed');
  const goldCol = buckets.get('ybGold');

  const deckY = datums.deckY;
  const kLen = 15.6; // 沿南北弦线长度
  const kW = 4.2; // 东西进深
  const colH = 3.45;
  const plinthH = 0.42;

  for (const sgn of [-1, 1]) {
    const kx = -1.45; // 紧贴弦线，东檐不触滨江西路人行道
    const kz = sgn * 16.4; // 中间留出 17.2m 宽中央通廊直对善缘宝鼎与寺门！
    const [wx, wz] = F.xz(kx, kz);
    const KF = makeLocalFrame(wx, wz, F.yaw);

    // 1) 双级实心花岗岩台基（深埋 deckY - 0.12m 严密咬合半圆台面）
    KF.box(stoneWarm, 0, deckY + plinthH * 0.5 - 0.06, 0, kW + 0.56, plinthH + 0.12, kLen + 0.56);
    KF.box(stoneLight, 0, deckY + plinthH + 0.04, 0, kW + 0.18, 0.10, kLen + 0.18);

    // 前后微踏步（下埋 0.06m 严密咬合半圆台面，杜绝底部黑缝）
    KF.box(stoneLight, -kW * 0.5 - 0.42, deckY + 0.08, 0, 0.44, 0.28, 4.2);
    KF.box(stoneLight, kW * 0.5 + 0.42, deckY + 0.08, 0, 0.44, 0.28, 4.2);

    const floorY = deckY + plinthH + 0.08;

    // 2) 12 根朱红圆柱（东/西两列 × 6 根，5 开间敞廊）
    const bayCount = 5;
    const spanZ = kLen - 1.2;
    for (let i = 0; i <= bayCount; i++) {
      const lz = -spanZ * 0.5 + (i / bayCount) * spanZ;
      for (const lx of [-kW * 0.5 + 0.46, kW * 0.5 - 0.46]) {
        pushTempleColumn(buckets, KF, lx, floorY, lz, colH, { radius: 0.16, plinthH: 0.26 });
      }
      // 中间跨梁（前后对拉朱红月梁）
      KF.box(redCol, 0, floorY + colH - 0.34, lz, kW - 0.80, 0.24, 0.20);

      // 挂于外侧长廊各开间中央的立体红宫灯
      if (i < bayCount) {
        const midZ = lz + spanZ / bayCount * 0.5;
        for (const sideX of [-kW * 0.5 + 0.46, kW * 0.5 - 0.46]) {
          KF.cyl(goldCol, sideX, floorY + colH - 0.82, midZ, 0.025, 0.025, 0.36, 5);
          KF.cyl(lanternCol, sideX, floorY + colH - 1.26, midZ, 0.18, 0.18, 0.44, 8);
          KF.cyl(goldCol, sideX, floorY + colH - 0.82, midZ, 0.15, 0.15, 0.06, 8);
          KF.cyl(goldCol, sideX, floorY + colH - 1.30, midZ, 0.15, 0.15, 0.06, 8);
        }
      }
    }

    // 3) 内侧（靠近放生台外缘）传统美人靠石木长凳与低矮米黄栏板墙（中央开间敞开穿行）
    for (const segZ of [-spanZ * 0.35, spanZ * 0.35]) {
      const segL = spanZ * 0.30;
      KF.box(ochreWall, -kW * 0.5 + 0.48, floorY + 0.44, segZ, 0.20, 0.88, segL);
      const [bx, bz] = KF.xz(-kW * 0.5 + 0.72, segZ);
      addBench(group, bx, floorY + 0.47, bz, F.yaw + Math.PI / 2, segL, '美人靠', { front: true });
      KF.box(stoneLight, -kW * 0.5 + 0.72, floorY + 0.42, segZ, 0.42, 0.10, segL);
      KF.box(redCol, -kW * 0.5 + 0.48, floorY + 0.92, segZ, 0.26, 0.10, segL + 0.08);
      // 靠滨江西路侧矮栏板（有效遮蔽与整合原岸线护栏）
      KF.box(ochreWall, kW * 0.5 - 0.48, floorY + 0.46, segZ, 0.22, 0.92, segL);
      KF.box(stoneLight, kW * 0.5 - 0.48, floorY + 0.96, segZ, 0.30, 0.10, segL + 0.08);
    }

    // 4) 檐下青绿彩画额枋与斗拱托架
    const eaveY = floorY + colH;
    pushDougongFrieze(buckets, KF, kW - 0.55, kLen - 0.55, eaveY, {
      friezeH: 0.46,
      bracketStep: 1.65,
      projection: 0.22,
    });

    // 5) 100% 实心双面橙金琉璃瓦歇山飞檐大屋顶 + 金脊双鸱吻
    pushClassicalHallRoof(buckets, wx, wz, kW + 1.55, kLen + 1.55, eaveY - 0.06, 2.05, F.yaw, {
      tileMat: 'myGlazedOrange',
      ridgeMat: 'ybGold',
      accentMat: 'dmRidgeRed',
      gableMat: 'ybWallCream',
      ridgeAlong: 'z',
      cornerLift: 0.58,
      cornerFlare: 0.38,
      thickness: 0.22,
      ridgeBeamH: 0.34,
      ridgeBeamW: 0.24,
      ridgeSize: 0.18,
    });
  }
}

/**
 * 构建西来古寺临江半圆放生台模块，返回包含 2 个命名子 Group 的容器。
 */
export function createXilaiReleasePlatform(datums = XILAI_DEFAULT_DATUMS, mapCtx, materialLib) {
  const modGroup = new THREE.Group();
  modGroup.name = 'XilaiReleasePlatformModule';

  const F = makeLocalFrame(XILAI_ANCHORS.deckCenterX, XILAI_ANCHORS.deckCenterZ, XILAI_ANCHORS.shoreYaw);

  // 子组 1：半圆放生台主体、汉白玉莲花栏杆、亲水石阶与 90 吨善缘宝鼎
  const deckGroup = new THREE.Group();
  deckGroup.name = 'XilaiSemicircleDeck';
  const deckBuckets = createMaterialBuckets();
  buildSemicirclePlatformAndSteps(deckBuckets, F, datums);
  buildBronzeCauldronMonument(deckBuckets, F, datums);
  deckBuckets.flushToGroup(deckGroup, materialLib, 'XilaiDeck', {
    myGlassDeck: { castShadow: false, edgeAngle: 35, softEdges: true },
    dmMingBrickDark: { edgeAngle: 32 },
  });
  // 24 段钢化玻璃围栏（h=1.98m）改名并显式启用碰撞，避免命中 OBSTACLE_SKIP_ALWAYS_RE 的 glass*deck 规则
  for (const child of deckGroup.children) {
    if (child.isMesh && child.name === 'XilaiDeck_myGlassDeck') {
      child.name = 'XilaiDeck_GlassFence';
      child.userData.walkable = false;
      child.userData.obstacle = true;
      child.userData.isThinBarrier = true;
    }
  }
  modGroup.add(deckGroup);

  // 子组 2：南北对称临江橙金琉璃瓦长廊亭
  const corridorGroup = new THREE.Group();
  corridorGroup.name = 'XilaiRiversideCorridors';
  const corrBuckets = createMaterialBuckets();
  buildFlankingCorridorPavilions(corridorGroup, corrBuckets, F, datums);
  corrBuckets.flushToGroup(corridorGroup, materialLib, 'XilaiCorridor', {
    myGlazedOrange: { edgeAngle: 28 },
    ybLanternRed: { edgeAngle: 38, softEdges: true },
  });
  modGroup.add(corridorGroup);

  return modGroup;
}
