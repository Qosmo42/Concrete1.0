import * as THREE from 'three';
import { createCollector } from './fengqing-port/FengqingKit.js';
import { makeLocalFrame } from './dongmen-gate/DongmenKit.js';
import { pushDougongFrieze, pushTempleColumn } from './xilai-temple/XilaiKit.js';
import { pushLotusBalustrade } from './yaobu-ancient-town/YaobuKit.js';
import {
  emitCleanClassicalRoof,
  buildWenmiaoPlaqueAtlas,
  emitBronzeIncenseBurner,
  emitStoneLantern,
  emitPanchiAndBridges,
  emitLingxingPaifang,
  emitOctagonalWenchangPagoda,
  buildWenmiaoOrganicCanopies,
} from './wenmiao/WenmiaoParts.js';

/**
 * 柳州文庙（LiuzhouWenmiao.js）— 西来古寺 / 东门城楼级精细建模
 * 严格对照 docs/references/全城地标对照/temple-0.webp 与 文庙与工博馆.jpg：
 * - 礼制中轴（Local +Z 朝西南前广场）：
 *   圆形地雕前广场 -> 四柱三间冲天石牌坊「棂星门」 -> 半月形泮池 + 三座弧形白玉拱桥「状元桥」
 *   -> 大成门（「柳州文庙」匾额） -> 东西庑连廊合围主院 -> 汉白玉须弥座 + 月台 + 三路石阶与雕龙御路丹陛
 *   -> 古铜香炉 -> 重檐歇山鎏金琉璃瓦顶「大成殿」（斗拱/椽子/朱红明柱/金色菱花隔扇门窗/「大成殿」匾额）
 *   -> 后院明伦堂、崇圣祠与东西配房
 * - 临江七层八角飞檐文昌塔（锚点 586.0, 450.5）
 * - 平滑柔和多团层古树（零折纸多面体）、石灯笼与夜间暖金自发光（0 动态光源）
 * - 严格遵守 MULTIPLAYER_ASSET_SPEC.md §7.2 红线：visMeshes <= 18, shadows <= 5, lights === 0
 */

const yaw = -0.515;
const axis = makeLocalFrame(608.25, 506.55, yaw);
const UP = [0, 1, 0];

export function createLiuzhouWenmiao(ctx, materials) {
  const root = new THREE.Group();
  root.name = 'LiuzhouWenmiao';
  const base = ctx.sampleHeight(axis.cx, axis.cz) + 0.24;

  // 14 个按材质合批的几何收集器 + 2 个独立专用网格（匾额图集 + 平滑有机树冠）= 16 可见网格（<= 18 红线）
  const floor = createCollector();      // #1  可行走白玉石阶/月台/拱桥面/地雕圈 (walkable=true)
  const paving = createCollector();     // #2  可行走深灰花岗岩庭院与前广场铺装 (walkable=true)
  const stone = createCollector();      // #3  汉白玉须弥座/莲花栏板/牌坊/抱鼓石/灯笼 [Shadow #1]
  const stoneWarm = createCollector();  // #4  暖色雕刻浮雕/御路龙纹/望柱莲花苞/牌坊花板
  const posts = createCollector();      // #5  朱红明柱/合围庑廊/门窗棂/宝塔回廊 [Shadow #2]
  const wood = createCollector();       // #6  深木殿身/椽子/拱窗/古树主干与枝干
  const gold = createCollector();       // #7  大成殿与大成门鎏金琉璃瓦顶/正脊吻兽/菱花隔扇/塔刹 [Shadow #3]
  const greyRoof = createCollector();   // #8  东西庑/明伦堂/崇圣祠/文昌塔七层八角青灰飞檐瓦顶 [Shadow #4]
  const ridge = createCollector();      // #9  青灰瓦顶白灰正脊与八角垂脊
  const plaster = createCollector();    // #10 文昌塔八角白墙与院落合围景墙 [Shadow #5]
  const blue = createCollector();       // #11 殿檐青蓝彩画额枋与格扇背板
  const green = createCollector();      // #12 殿檐翠绿平板枋彩画带
  const water = createCollector();      // #13 半月形泮池水面与水波纹 (skipAnimeOutline)
  const bronze = createCollector();     // #14 古铜三足香炉与礼器铜鼎
  const glow = createCollector();       // #15 石灯笼灯芯/宫灯/檐下夜间暖金光带 (0 动态灯)

  const cols = {
    floor, paving, stone, stoneWarm, posts, wood, gold, greyRoof, ridge, plaster, blue, green, water, bronze, glow,
  };

  // 将 XilaiKit（pushClassicalHallRoof / pushDougongFrieze / pushTempleColumn）的键位统一映射到合批收集器
  const kitBucketMap = {
    ybGold: gold,
    myGlazedOrange: posts,
    dmMingBrick: ridge,
    dmMingBrickDark: greyRoof,
    ybRidgeWhite: ridge,
    ybTimberRed: posts,
    fqPortalAccentRed: posts,
    ybTimberDark: wood,
    ybStoneLight: stone,
    ybStoneWarm: stoneWarm,
    ybPlaqueBlue: blue,
    fqRailingGreen: green,
    ybPlaster: plaster,
    ybWallCream: plaster,
  };
  const kitBuckets = {
    get(key) {
      return kitBucketMap[key] || stone;
    },
  };

  const box = (col, u, h, v, w, t, d) => axis.box(col, u, base + h, v, w, t, d);

  function emitHallRoof(u, v, w, d, eaveH, rise, gilt, ridgeAlong = 'x') {
    const [x, z] = axis.xz(u, v);
    emitCleanClassicalRoof(kitBuckets, x, z, w, d, base + eaveH, rise, yaw, {
      ridgeAlong,
      tileMat: gilt ? 'ybGold' : 'dmMingBrickDark',
      ridgeMat: gilt ? 'ybGold' : 'ybRidgeWhite',
      accentMat: gilt ? 'ybTimberRed' : 'dmMingBrick',
      cornerLift: gilt ? Math.min(1.55, w * 0.034) : Math.min(0.95, w * 0.028),
      cornerFlare: gilt ? 0.56 : 0.36,
      ridgeBeamH: gilt ? 0.42 : 0.26,
      ridgeBeamW: gilt ? 0.30 : 0.22,
      addCornerBeasts: w > 20,
    });
  }

  // -------------------------------------------------------------------------
  // 1. 庭院地面铺装（主院 + 后院 + 圆形地雕前广场，底部深埋防地形缝隙）
  // -------------------------------------------------------------------------
  box(paving, 0, -0.78, 62, 54, 1.76, 126);
  box(paving, 0, -0.78, -46, 51, 1.76, 76);
  box(paving, 0, -0.78, 149, 48, 1.76, 44);
  // 中轴汉白玉御道石板带（顶面 +0.155m，高出庭院铺装 +0.100m 整整 5.5cm 杜绝 Z-fighting）
  box(floor, 0, 0.115, 60, 5.4, 0.08, 46);
  box(floor, 0, 0.115, 100, 5.8, 0.08, 25);
  box(floor, 0, 0.115, 134, 6.2, 0.08, 12);

  // 前广场圆形地雕（中心 v=150，外圈白玉环 + 16 道放射石筋 + 暖色浮雕内环 + 中心地雕圆台，均高于铺装 >= 5cm 零闪烁）
  const medV = 150;
  const pushRing = (target, rIn, rOut, yOff, segs = 40) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      target.pushQuad(
        axis.pt(Math.cos(a0) * rIn, base + yOff, medV + Math.sin(a0) * rIn),
        axis.pt(Math.cos(a1) * rIn, base + yOff, medV + Math.sin(a1) * rIn),
        axis.pt(Math.cos(a1) * rOut, base + yOff, medV + Math.sin(a1) * rOut),
        axis.pt(Math.cos(a0) * rOut, base + yOff, medV + Math.sin(a0) * rOut),
        UP
      );
    }
  };
  pushRing(floor, 11.4, 12.6, 0.155, 44);
  pushRing(stoneWarm, 8.2, 9.0, 0.150, 36);
  pushRing(floor, 3.8, 4.4, 0.160, 28);
  axis.cyl(stoneWarm, 0, base + 0.09, medV, 3.8, 3.8, 0.085, 24);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const midR = 8.0;
    const sx = Math.cos(a) * midR;
    const sz = medV + Math.sin(a) * midR;
    const [wx, wz] = axis.xz(sx, sz);
    floor.pushBox(wx, base + 0.145, wz, 7.2, 0.04, 0.22, yaw - a);
  }

  // -------------------------------------------------------------------------
  // 2. 大成殿（v = 0）：汉白玉须弥座高台 + 月台 + 三路石阶与雕龙御路丹陛
  //    + 重檐歇山鎏金琉璃瓦顶 + 斗拱椽子 + 朱红明柱 + 金色菱花隔扇门窗 + 古铜香炉
  // -------------------------------------------------------------------------
  const mainW = 44.0;
  const mainD = 32.5;
  const plinthH = 4.20;
  const hallH = 6.95;

  // 2.1 汉白玉须弥座高台（三段式须弥座：下基座 + 束腰浮雕 + 挑出压顶 + 可行走顶面）
  box(stone, 0, 0.32, 0, mainW + 1.8, 1.10, mainD + 1.8);
  box(stone, 0, 2.02, 0, mainW + 0.7, 2.55, mainD + 0.7);
  box(stoneWarm, 0, 2.02, 0, mainW + 0.92, 0.56, mainD + 0.92);
  box(stone, 0, 3.72, 0, mainW + 1.45, 0.86, mainD + 1.45);
  box(floor, 0, plinthH - 0.08, 0, mainW + 1.35, 0.18, mainD + 1.35);

  // 前出月台（u ∈ [-12.6, 12.6], v ∈ [16.25, 24.4]，与主台齐平 walkable）
  const ytW = 25.2;
  const ytD = 8.4;
  const ytV = mainD * 0.5 + ytD * 0.5 - 0.15;
  box(stone, 0, 0.32, ytV, ytW + 0.8, 1.10, ytD + 0.6);
  box(stone, 0, 2.02, ytV, ytW, 2.55, ytD);
  box(stoneWarm, 0, 2.02, ytV, ytW + 0.22, 0.56, ytD + 0.22);
  box(stone, 0, 3.72, ytV, ytW + 0.65, 0.86, ytD + 0.55);
  box(floor, 0, plinthH - 0.08, ytV, ytW + 0.55, 0.18, ytD + 0.45);

  // 2.2 汉白玉莲花望柱雕花栏杆（环绕主台东西北三面及月台边界，在三路石阶口留空）
  const railY = base + plinthH;
  const hwP = mainW * 0.5 + 0.38;
  const hdP = mainD * 0.5 + 0.38;
  const ytHalf = ytW * 0.5;
  const ytFrontV = ytV + ytD * 0.5;
  const railRuns = [
    // 主台西/北/东三面与主台前肩
    [axis.xz(-ytHalf, hdP), axis.xz(-hwP, hdP), axis.xz(-hwP, -hdP), axis.xz(hwP, -hdP), axis.xz(hwP, hdP), axis.xz(ytHalf, hdP)],
    // 月台西翼与东翼
    [axis.xz(-ytHalf, hdP), axis.xz(-ytHalf, ytFrontV), axis.xz(-11.0, ytFrontV)],
    [axis.xz(ytHalf, hdP), axis.xz(ytHalf, ytFrontV), axis.xz(11.0, ytFrontV)],
    // 月台前缘两段中间栏杆（隔开中阶与东西侧阶）
    [axis.xz(-7.0, ytFrontV), axis.xz(-5.3, ytFrontV)],
    [axis.xz(5.3, ytFrontV), axis.xz(7.0, ytFrontV)],
  ];
  for (const pts of railRuns) {
    pushLotusBalustrade(stone, pts, railY, {
      height: 0.96, postSpacing: 3.4, postWidth: 0.22, finialCollector: stoneWarm,
    });
  }

  // 2.3 三路汉白玉石阶 + 居中雕龙御路丹陛（v = 24.4 -> 35.4，22 级平顺可行走台阶）
  const stairVTop = ytFrontV;
  const stairVBot = ytFrontV + 11.0;
  const stairSteps = 22;
  const stepRun = (stairVBot - stairVTop) / stairSteps;
  const flights = [
    { u0: -10.9, u1: -7.1 }, // 西侧石阶
    { u0: -5.2, u1: -1.75 }, // 中路左阶
    { u0: 1.75, u1: 5.2 },   // 中路右阶
    { u0: 7.1, u1: 10.9 },   // 东侧石阶
  ];
  for (const fl of flights) {
    const fu = (fl.u0 + fl.u1) * 0.5;
    const fw = fl.u1 - fl.u0;
    for (let i = 0; i < stairSteps; i++) {
      const topH = plinthH * (i + 1) / stairSteps;
      const sv = stairVBot - (i + 0.5) * stepRun;
      box(floor, fu, topH * 0.5, sv, fw, topH, stepRun + 0.04);
    }
  }
  // 居中雕龙御路丹陛（平滑斜坡汉白玉底板 + 暖石云龙阶梯浮雕纹 + 两侧斜石牙子）
  for (let i = 0; i < 12; i++) {
    const t0 = i / 12, t1 = (i + 1) / 12;
    const tm = (t0 + t1) * 0.5;
    const sv = stairVBot - tm * (stairVBot - stairVTop);
    const sh = plinthH * tm;
    box(stone, 0, sh * 0.5 + 0.06, sv, 3.3, sh + 0.12, (stairVBot - stairVTop) / 12 + 0.08);
    // 丹陛云龙浮雕饰块（居中错落龙脊与祥云纹）
    box(stoneWarm, 0, sh + 0.15, sv, 2.35, 0.10, 0.62);
    box(stoneWarm, (i % 2 === 0 ? 0.36 : -0.36), sh + 0.21, sv, 0.95, 0.08, 0.44);
  }
  // 三路石阶斜向莲花望柱石栏（左右外侧 + 中阶与丹陛分隔石牙）
  const stairRailUs = [-10.95, -7.05, -5.25, -1.70, 1.70, 5.25, 7.05, 10.95];
  for (const ru of stairRailUs) {
    const innerCurb = Math.abs(Math.abs(ru) - 1.70) < 0.05;
    const postCount = innerCurb ? 5 : 7;
    for (let j = 0; j < postCount; j++) {
      const t = j / (postCount - 1);
      const pv = stairVBot - t * (stairVBot - stairVTop);
      const py = base + plinthH * t;
      axis.box(stone, ru, py + (innerCurb ? 0.32 : 0.48), pv, 0.22, innerCurb ? 0.64 : 0.96, 0.22);
      axis.cyl(stoneWarm, ru, py + (innerCurb ? 0.64 : 0.96), pv, 0.11, 0.04, 0.22, 8);
    }
    const rH = innerCurb ? 0.56 : 0.86;
    stone.pushTube(
      axis.pt(ru, base + rH, stairVBot),
      axis.pt(ru, base + plinthH + rH, stairVTop),
      0.11, 6
    );
    // 阶梯斜向实心栏板
    const pB0 = axis.pt(ru, base + 0.05, stairVBot);
    const pB1 = axis.pt(ru, base + plinthH + 0.05, stairVTop);
    const pT1 = axis.pt(ru, base + plinthH + rH - 0.10, stairVTop);
    const pT0 = axis.pt(ru, base + rH - 0.10, stairVBot);
    stone.pushQuad(pB0, pB1, pT1, pT0, axis.dir(1, 0, 0));
    stone.pushQuad(pB1, pB0, pT0, pT1, axis.dir(-1, 0, 0));
  }

  // 月台古铜三足主香炉 + 两侧铜鼎
  emitBronzeIncenseBurner(cols, axis, base, 0, plinthH, ytV + 0.4, 1.15);
  emitBronzeIncenseBurner(cols, axis, base, -6.4, plinthH, ytV + 1.0, 0.68);
  emitBronzeIncenseBurner(cols, axis, base, 6.4, plinthH, ytV + 1.0, 0.68);

  // 2.4 大成殿主殿木构、朱红明柱、金色菱花隔扇门窗、斗拱与重檐鎏金屋顶
  const hallFrame = makeLocalFrame(axis.cx, axis.cz, yaw);
  const wallTop = plinthH + hallH;
  // 殿身实心木构核心
  box(wood, 0, plinthH + hallH * 0.48, 0, mainW * 0.78, hallH * 0.96, mainD * 0.68);
  // 殿身四周朱红柱廊（前/后 7 开间 8 柱，东西 5 开间）
  const frontBays = 7;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= frontBays; i++) {
      const cu = (i / frontBays - 0.5) * (mainW - 3.2);
      const cv = side * (mainD * 0.5 - 1.55);
      pushTempleColumn(kitBuckets, hallFrame, cu, base + plinthH, cv, hallH, {
        radius: 0.36, plinthH: 0.48, colMat: 'ybTimberRed',
      });
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 1; j < 5; j++) {
      const cu = side * (mainW * 0.5 - 1.6);
      const cv = (j / 5 - 0.5) * (mainD - 3.1);
      pushTempleColumn(kitBuckets, hallFrame, cu, base + plinthH, cv, hallH, {
        radius: 0.34, plinthH: 0.48, colMat: 'ybTimberRed',
      });
    }
  }
  // 前后殿面金色菱花隔扇门窗（蓝漆衬底 + 朱红裙板与边框 + 鎏金菱花格心）
  for (const sign of [-1, 1]) {
    const dv = sign * (mainD * 0.34 + 0.08);
    for (let k = -3; k <= 3; k++) {
      const uu = k * (mainW * 0.095);
      const bayW = mainW * 0.078;
      // 蓝漆暗底 + 下部朱红实心裙板
      box(blue, uu, plinthH + hallH * 0.48, dv, bayW, hallH * 0.64, 0.18);
      box(posts, uu, plinthH + hallH * 0.18, dv + sign * 0.08, bayW + 0.12, hallH * 0.24, 0.12);
      // 鎏金隔扇门框与细密菱花格条
      for (const f of [-0.46, 0, 0.46]) {
        box(gold, uu + bayW * f, plinthH + hallH * 0.52, dv + sign * 0.11, 0.10, hallH * 0.58, 0.09);
      }
      for (const yh of [0.34, 0.48, 0.62, 0.76]) {
        box(gold, uu, plinthH + hallH * yh, dv + sign * 0.11, bayW, 0.09, 0.09);
      }
      // 菱花交叉金条（上格心）
      const cx0 = uu, cy0 = base + plinthH + hallH * 0.55;
      gold.pushTube(axis.pt(cx0 - bayW * 0.4, cy0 - 0.8, dv + sign * 0.12), axis.pt(cx0 + bayW * 0.4, cy0 + 0.8, dv + sign * 0.12), 0.045, 4);
      gold.pushTube(axis.pt(cx0 + bayW * 0.4, cy0 - 0.8, dv + sign * 0.12), axis.pt(cx0 - bayW * 0.4, cy0 + 0.8, dv + sign * 0.12), 0.045, 4);
    }
  }
  // 东西山墙下段精细立面（汉白玉石基线脚 + 朱红壁柱 + 五间金色菱花格栅高窗，360° 无死角）
  const sideCoreU = mainW * 0.39;
  const sideCoreD = mainD * 0.68;
  for (const sgn of [-1, 1]) {
    const wu = sgn * (sideCoreU + 0.06);
    // 东西山墙汉白玉石基线脚 + 朱红下裙带与檐口横枋
    box(stone, wu + sgn * 0.06, plinthH + 0.36, 0, 0.26, 0.72, sideCoreD + 0.24);
    box(stoneWarm, wu + sgn * 0.08, plinthH + 0.78, 0, 0.20, 0.14, sideCoreD + 0.28);
    box(posts, wu + sgn * 0.04, plinthH + 1.42, 0, 0.14, 1.15, sideCoreD + 0.06);
    box(posts, wu + sgn * 0.06, plinthH + hallH - 0.42, 0, 0.22, 0.48, sideCoreD + 0.16);
    // 6 根朱红山墙壁柱
    for (let j = 0; j <= 5; j++) {
      const pv = (j / 5 - 0.5) * (sideCoreD - 0.5);
      box(posts, wu + sgn * 0.08, plinthH + hallH * 0.50, pv, 0.26, hallH * 0.94, 0.34);
      box(stone, wu + sgn * 0.10, plinthH + 0.38, pv, 0.36, 0.76, 0.48);
    }
    // 5 间山墙蓝底鎏金格栅窗
    for (let j = 0; j < 5; j++) {
      const wv = ((j + 0.5) / 5 - 0.5) * (sideCoreD - 0.5);
      const winD = (sideCoreD - 0.5) / 5 - 0.95;
      const winH = hallH * 0.44;
      const winY = plinthH + hallH * 0.56;
      box(blue, wu + sgn * 0.05, winY, wv, 0.14, winH, winD);
      for (const f of [-0.46, 0, 0.46]) {
        box(gold, wu + sgn * 0.12, winY, wv + winD * f, 0.09, winH, 0.09);
      }
      for (const fh of [-0.46, 0, 0.46]) {
        box(gold, wu + sgn * 0.12, winY + winH * fh, wv, 0.09, 0.09, winD);
      }
      // 菱花斜格
      const cyW = base + winY;
      gold.pushTube(axis.pt(wu + sgn * 0.13, cyW - winH * 0.42, wv - winD * 0.40), axis.pt(wu + sgn * 0.13, cyW + winH * 0.42, wv + winD * 0.40), 0.04, 4);
      gold.pushTube(axis.pt(wu + sgn * 0.13, cyW - winH * 0.42, wv + winD * 0.40), axis.pt(wu + sgn * 0.13, cyW + winH * 0.42, wv - winD * 0.40), 0.04, 4);
    }
  }
  // 下檐斗拱青绿彩画额枋 + 椽子 + 檐下暖金装饰灯带与宫灯
  pushDougongFrieze(kitBuckets, hallFrame, mainW - 2.6, mainD - 2.6, base + wallTop + 0.10, {
    friezeH: 0.78, bracketStep: 1.85, projection: 0.34,
  });
  for (let i = -14; i <= 14; i++) {
    box(wood, i * 1.48, wallTop + 0.02, mainD * 0.5 + 0.18, 0.14, 0.14, 1.45);
    box(wood, i * 1.48, wallTop + 0.02, -(mainD * 0.5 + 0.18), 0.14, 0.14, 1.45);
  }
  // 前廊悬挂 6 盏礼制宫灯 + 下檐暖金暗光条
  for (const lu of [-14.2, -8.5, -2.9, 2.9, 8.5, 14.2]) {
    axis.cyl(glow, lu, base + wallTop - 1.35, mainD * 0.5 - 1.55, 0.24, 0.22, 0.54, 8);
    axis.cyl(posts, lu, base + wallTop - 0.81, mainD * 0.5 - 1.55, 0.26, 0.10, 0.14, 8);
  }
  box(glow, 0, wallTop - 0.08, mainD * 0.5 - 0.4, mainW - 4.0, 0.10, 0.12);

  // 下层重檐鎏金屋顶
  emitHallRoof(0, 0, mainW + 3.6, mainD + 3.6, wallTop, 3.95, true);

  // 上层平座明楼腰墙 + 四面鎏金高窗（南北 + 东西山墙全周精雕）+ 上檐斗拱 + 主顶重檐歇山鎏金琉璃瓦顶
  const upperBot = wallTop + 2.35;
  const upperH = 3.45;
  const upperW = mainW * 0.76;
  const upperD = mainD * 0.68;
  box(posts, 0, upperBot + upperH * 0.5, 0, upperW, upperH, upperD);
  for (const side of [-1, 1]) {
    for (let k = -3; k <= 3; k++) {
      const uu = k * (upperW * 0.122);
      const vv = side * (upperD * 0.5 + 0.06);
      box(blue, uu, upperBot + upperH * 0.52, vv, upperW * 0.092, upperH * 0.52, 0.14);
      box(gold, uu, upperBot + upperH * 0.52, vv + side * 0.09, upperW * 0.092, 0.09, 0.09);
      box(gold, uu, upperBot + upperH * 0.52, vv + side * 0.09, 0.10, upperH * 0.52, 0.09);
    }
    // 上层东西山墙高窗 + 朱红壁柱 + 金色窗台线脚
    const su = side * (upperW * 0.5 + 0.06);
    box(gold, su + side * 0.05, upperBot + 0.32, 0, 0.16, 0.16, upperD + 0.14);
    for (let k = -2; k <= 2; k++) {
      const wv = k * (upperD * 0.175);
      const wd = upperD * 0.135;
      box(blue, su, upperBot + upperH * 0.54, wv, 0.14, upperH * 0.50, wd);
      box(gold, su + side * 0.09, upperBot + upperH * 0.54, wv, 0.09, 0.09, wd);
      box(gold, su + side * 0.09, upperBot + upperH * 0.54, wv, 0.09, upperH * 0.50, 0.09);
      box(wood, su + side * 0.06, upperBot + upperH * 0.52, wv + upperD * 0.088, 0.16, upperH * 0.88, 0.22);
    }
  }
  const upperTop = upperBot + upperH;
  pushDougongFrieze(kitBuckets, hallFrame, upperW + 0.2, upperD + 0.2, base + upperTop + 0.08, {
    friezeH: 0.68, bracketStep: 1.75, projection: 0.30,
  });
  box(glow, 0, upperTop - 0.08, upperD * 0.5 + 0.35, upperW - 2.0, 0.10, 0.12);
  emitHallRoof(0, 0, mainW * 0.92, mainD * 0.87, upperTop, 6.85, true);
  // 「大成殿」匾额木框托板（高悬于上檐正中，面向主庭院 +Z）
  box(gold, 0, upperTop - 0.72, upperD * 0.5 + 0.42, 4.90, 1.82, 0.20);

  // -------------------------------------------------------------------------
  // 3. 东西庑连廊（u = ±25.5, v ∈ [6, 80]，真正合围的灰瓦朱柱连廊）
  // -------------------------------------------------------------------------
  for (const side of [-1, 1]) {
    const cu = side * 25.4;
    const lenV = 74.0;
    const midV = 43.0;
    const cloisterPlinth = 0.46;
    const cloisterH = 3.68;

    // 抬升白玉石廊台（walkable=true）+ 内侧连续踏步
    box(floor, cu, cloisterPlinth * 0.5, midV, 4.8, cloisterPlinth, lenV);
    box(floor, cu - side * 2.65, cloisterPlinth * 0.25, midV, 0.55, cloisterPlinth * 0.5, lenV);
    // 外侧合围实心白墙（高 3.8m）+ 墙顶灰瓦压檐 + 漏窗框
    box(plaster, cu + side * 2.10, cloisterPlinth + cloisterH * 0.5, midV, 0.56, cloisterH, lenV);
    box(posts, cu + side * 1.80, cloisterPlinth + cloisterH - 0.25, midV, 0.24, 0.42, lenV);
    // 内侧庭院朱红廊柱 + 石鼓柱础 + 美人靠矮栏（每 4 间留出通廊入口）
    const nCol = 16;
    const fCloister = makeLocalFrame(axis.xz(cu, midV)[0], axis.xz(cu, midV)[1], yaw);
    for (let i = 0; i <= nCol; i++) {
      const lv = (i / nCol - 0.5) * (lenV - 2.0);
      pushTempleColumn(kitBuckets, fCloister, -side * 1.85, base + cloisterPlinth, lv, cloisterH, {
        radius: 0.20, plinthH: 0.28, colMat: 'ybTimberRed',
      });
      if (i < nCol && i !== 7 && i !== 8) {
        const segMid = lv + (lenV - 2.0) / nCol * 0.5;
        const segLen = (lenV - 2.0) / nCol - 0.42;
        box(posts, cu - side * 1.85, cloisterPlinth + 0.52, midV + segMid, 0.14, 0.62, segLen);
        box(wood, cu - side * 1.85, cloisterPlinth + 0.86, midV + segMid, 0.24, 0.10, segLen);
      }
      // 隔间悬挂暖光廊灯
      if (i % 3 === 1) {
        axis.cyl(glow, cu - side * 1.85, base + cloisterPlinth + cloisterH - 0.85, midV + lv, 0.16, 0.14, 0.34, 6);
      }
    }
    // 廊檐额枋 + 连续青灰飞檐坡屋顶
    box(blue, cu - side * 1.85, cloisterPlinth + cloisterH - 0.22, midV, 0.34, 0.38, lenV);
    emitHallRoof(cu, midV, 6.2, lenV + 2.4, cloisterPlinth + cloisterH, 1.55, false, 'z');
    // 连廊南端与大成门对接的围墙段（合围主院南缘，青瓦压顶）
    box(plaster, side * 19.6, 1.85, 81.2, 11.4, 3.7, 0.58);
    box(greyRoof, side * 19.6, 3.82, 81.2, 12.0, 0.28, 1.15);
    box(ridge, side * 19.6, 4.02, 81.2, 12.1, 0.16, 0.32);
  }

  // -------------------------------------------------------------------------
  // 4. 大成门（v = 82）：鎏金翘角大屋顶 + 「柳州文庙」匾额 + 中央三间通透步行通道
  // -------------------------------------------------------------------------
  const gateV = 82;
  const gateW = 27.6;
  const gateD = 10.6;
  const gatePlinth = 0.42;
  const gateH = 5.15;
  box(floor, 0, gatePlinth * 0.5, gateV, gateW + 1.4, gatePlinth, gateD + 1.6);
  // 前后平顺缓阶（walkable）
  for (const sgn of [-1, 1]) {
    box(floor, 0, gatePlinth * 0.25, gateV + sgn * (gateD * 0.5 + 1.15), 14.8, gatePlinth * 0.5, 0.9);
  }
  const gateFrame = makeLocalFrame(axis.xz(0, gateV)[0], axis.xz(0, gateV)[1], yaw);
  // 左右厢房实心壁面 + 鎏金隔扇窗，中央三间（u ∈ [-7.2, 7.2]）完全敞开通行
  for (const sgn of [-1, 1]) {
    box(wood, sgn * 10.4, gatePlinth + gateH * 0.48, gateV, 5.6, gateH * 0.96, gateD * 0.68);
    box(blue, sgn * 10.4, gatePlinth + gateH * 0.52, gateV + gateD * 0.35, 3.6, gateH * 0.48, 0.16);
    box(gold, sgn * 10.4, gatePlinth + gateH * 0.52, gateV + gateD * 0.37, 3.6, 0.10, 0.10);
    box(gold, sgn * 10.4, gatePlinth + gateH * 0.52, gateV + gateD * 0.37, 0.10, gateH * 0.48, 0.10);
  }
  // 大成门前后两排朱红明柱（5 开间 6 柱）
  for (const sgn of [-1, 1]) {
    for (let i = 0; i <= 5; i++) {
      const cu = (i / 5 - 0.5) * (gateW - 2.6);
      const cv = sgn * (gateD * 0.5 - 1.15);
      pushTempleColumn(kitBuckets, gateFrame, cu, base + gatePlinth, cv, gateH, {
        radius: 0.28, plinthH: 0.36, colMat: 'ybTimberRed',
      });
    }
  }
  pushDougongFrieze(kitBuckets, gateFrame, gateW - 1.8, gateD - 1.8, base + gatePlinth + gateH + 0.08, {
    friezeH: 0.62, bracketStep: 1.75, projection: 0.28,
  });
  emitHallRoof(0, gateV, gateW + 3.2, gateD + 3.2, gatePlinth + gateH, 4.35, true);
  // 「柳州文庙」牌匾金框背板 + 门前两盏宫灯
  box(gold, 0, gatePlinth + gateH - 0.55, gateV + gateD * 0.5 - 0.35, 4.46, 1.62, 0.20);
  for (const lu of [-4.6, 4.6]) {
    axis.cyl(glow, lu, base + gatePlinth + gateH - 1.25, gateV + gateD * 0.5 - 1.15, 0.22, 0.20, 0.48, 8);
  }

  // -------------------------------------------------------------------------
  // 5. 半月形泮池 + 三座弧形白玉拱桥「状元桥」 + 四柱三间冲天石牌坊「棂星门」
  // -------------------------------------------------------------------------
  emitPanchiAndBridges(cols, axis, base);
  emitLingxingPaifang(cols, axis, base, 134);

  // -------------------------------------------------------------------------
  // 6. 后院礼制建筑群：明伦堂（v=-48）、崇圣祠（v=-81）与东西配房（青灰瓦飞檐）
  // -------------------------------------------------------------------------
  function emitRearHall({ v, w, d, h, plinth, double = false }) {
    box(stone, 0, plinth * 0.5 - 0.10, v, w + 1.2, plinth + 0.12, d + 1.2);
    box(floor, 0, plinth - 0.04, v, w + 1.1, 0.12, d + 1.1);
    // 前阶（walkable）
    const steps = Math.max(3, Math.round(plinth / 0.22));
    for (let i = 0; i < steps; i++) {
      const sh = plinth * (i + 1) / steps;
      box(floor, 0, sh * 0.5, v + d * 0.5 + 0.6 + (steps - i) * 0.42, 6.2, sh, 0.46);
    }
    const fH = makeLocalFrame(axis.xz(0, v)[0], axis.xz(0, v)[1], yaw);
    box(wood, 0, plinth + h * 0.48, v, w * 0.78, h * 0.96, d * 0.68);
    const bays = w > 25 ? 7 : 5;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= bays; i++) {
        const cu = (i / bays - 0.5) * (w - 2.6);
        const cv = side * (d * 0.5 - 1.25);
        pushTempleColumn(kitBuckets, fH, cu, base + plinth, cv, h, {
          radius: 0.26, plinthH: 0.34, colMat: 'ybTimberRed',
        });
      }
      for (let k = -2; k <= 2; k++) {
        const uu = k * (w * 0.12);
        const vv = v + side * (d * 0.34 + 0.06);
        box(blue, uu, plinth + h * 0.50, vv, w * 0.09, h * 0.54, 0.16);
        box(posts, uu, plinth + h * 0.50, vv + side * 0.09, w * 0.09, 0.09, 0.09);
        box(posts, uu, plinth + h * 0.50, vv + side * 0.09, 0.09, h * 0.54, 0.09);
      }
    }
    const wTop = plinth + h;
    pushDougongFrieze(kitBuckets, fH, w - 2.0, d - 2.0, base + wTop + 0.06, {
      friezeH: 0.56, bracketStep: 1.8, projection: 0.24,
    });
    emitHallRoof(0, v, w + 3.0, d + 3.0, wTop, double ? 3.2 : 4.2, false);
    if (double) {
      box(posts, 0, wTop + 2.8, v, w * 0.74, 2.6, d * 0.66);
      emitHallRoof(0, v, w * 0.88, d * 0.84, wTop + 4.1, 4.4, false);
    }
  }
  emitRearHall({ v: -48, w: 23, d: 19, h: 5.8, plinth: 0.82, double: true });
  emitRearHall({ v: -81, w: 28, d: 20, h: 6.2, plinth: 1.25, double: false });

  // 后院东西配房 + 后院合围景墙
  for (const side of [-1, 1]) {
    for (const rv of [-64, -36]) {
      const u = side * 22.8;
      box(floor, u, 0.22, rv, 5.2, 0.44, 23.0);
      box(plaster, u, 2.42, rv, 4.4, 4.0, 22.2);
      box(posts, u - side * 2.25, 2.42, rv, 0.16, 3.8, 21.8);
      emitHallRoof(u, rv, 6.4, 24.4, 4.42, 1.85, false, 'z');
    }
    // 后院侧墙与北墙收口
    box(plaster, side * 25.4, 1.85, -52, 0.56, 3.7, 74);
  }
  box(plaster, 0, 1.90, -92.5, 51.4, 3.8, 0.62);
  box(greyRoof, 0, 3.92, -92.5, 52.2, 0.28, 1.18);
  box(ridge, 0, 4.12, -92.5, 52.4, 0.16, 0.34);

  // -------------------------------------------------------------------------
  // 7. 礼制石灯笼阵列（前广场 -> 棂星门 -> 泮池 -> 大成门 -> 大成殿台前）
  // -------------------------------------------------------------------------
  const lanternSpots = [
    [-9.5, 0.08, 145], [9.5, 0.08, 145],
    [-11.5, 0.08, 128], [11.5, 0.08, 128],
    [-9.2, 0.08, 96], [9.2, 0.08, 96],
    [-12.5, 0.08, 56], [12.5, 0.08, 56],
    [-12.2, 0.08, 37], [12.2, 0.08, 37],
  ];
  for (const [lu, ly, lv] of lanternSpots) {
    emitStoneLantern(cols, axis, base, lu, ly, lv, 1.0);
  }

  // -------------------------------------------------------------------------
  // 8. 临江七层八角飞檐文昌塔（锚点 586.0, 450.5）
  // -------------------------------------------------------------------------
  const pagodaFrame = makeLocalFrame(586.0, 450.5, yaw);
  const pagodaY = ctx.sampleHeight(pagodaFrame.cx, pagodaFrame.cz);
  emitOctagonalWenchangPagoda(cols, pagodaFrame, pagodaY, yaw);

  // -------------------------------------------------------------------------
  // 9. 庭院平滑柔和多团层古树（零折纸多面体，主干入 wood 批，树冠单 Mesh + skipAnimeOutline）
  // -------------------------------------------------------------------------
  const treeCoords = [
    [-18.5, 42, 1.05], [18.5, 42, 1.05],
    [-18.5, 64, 1.00], [18.5, 64, 1.00],
    [-18.0, 96, 1.12], [18.5, 96, 1.10],
    [-20.5, 118, 1.08], [20.5, 118, 1.06],
    [-19.5, 146, 1.15], [20.0, 146, 1.12],
    [-16.5, 160, 1.00], [17.0, 160, 1.00],
    [-17.5, -24, 0.96], [17.5, -24, 0.96],
    [-17.5, -62, 0.94], [17.5, -62, 0.94],
  ];
  const treeCrownsMesh = buildWenmiaoOrganicCanopies(treeCoords, ctx, axis, wood, materials);

  // -------------------------------------------------------------------------
  // 10. 合批网格装配（严格控制 visMeshes <= 18, shadows <= 5, lights === 0）
  // -------------------------------------------------------------------------
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x524536,
    roughness: 0.40,
    metalness: 0.56,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffe9be,
    roughness: 0.35,
    metalness: 0.05,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.16,
  });
  if (materials && typeof materials.onModeChange === 'function') {
    const syncCustom = (mode) => {
      if (mode === 'clay') {
        bronzeMat.color.setHex(0x9a9488);
        bronzeMat.metalness = 0.05;
        glowMat.color.setHex(0xe2dcd0);
        glowMat.emissiveIntensity = 0;
      } else {
        bronzeMat.color.setHex(0x524536);
        bronzeMat.metalness = 0.56;
        glowMat.color.setHex(0xffe9be);
      }
      bronzeMat.needsUpdate = true;
      glowMat.needsUpdate = true;
    };
    syncCustom(materials.mode);
    materials.onModeChange(syncCustom);
  }

  const batchSpecs = [
    { name: 'Wenmiao_WalkableStone', col: floor, mat: materials.get('ybStoneLight'), cast: false, walkable: true, obstacle: false },
    { name: 'Wenmiao_PavingDark', col: paving, mat: materials.get('fqStoneDark'), cast: false, walkable: true, obstacle: false },
    { name: 'Wenmiao_MarbleArch', col: stone, mat: materials.get('ybStoneLight'), cast: true, walkable: false, obstacle: true },
    { name: 'Wenmiao_StoneWarm', col: stoneWarm, mat: materials.get('ybStoneWarm'), cast: false, walkable: false, obstacle: false },
    { name: 'Wenmiao_VermilionTimber', col: posts, mat: materials.get('ybTimberRed'), cast: true, walkable: false, obstacle: true },
    { name: 'Wenmiao_DarkWood', col: wood, mat: materials.get('ybTimberDark'), cast: false, walkable: false, obstacle: true },
    { name: 'Wenmiao_GoldRoof', col: gold, mat: materials.get('ybGold'), cast: true, walkable: false, obstacle: false },
    { name: 'Wenmiao_GreyRoof', col: greyRoof, mat: materials.get('dmMingBrickDark'), cast: true, walkable: false, obstacle: false },
    { name: 'Wenmiao_RoofRidge', col: ridge, mat: materials.get('ybRidgeWhite'), cast: false, walkable: false, obstacle: false },
    { name: 'Wenmiao_PlasterWall', col: plaster, mat: materials.get('ybPlaster'), cast: true, walkable: false, obstacle: true },
    { name: 'Wenmiao_DougongBlue', col: blue, mat: materials.get('ybPlaqueBlue'), cast: false, walkable: false, obstacle: false },
    { name: 'Wenmiao_DougongGreen', col: green, mat: materials.get('fqRailingGreen'), cast: false, walkable: false, obstacle: false },
    { name: 'Wenmiao_PanchiWater', col: water, mat: materials.get('cbdPlazaWater'), cast: false, walkable: false, obstacle: false, skipOutline: true },
    { name: 'Wenmiao_BronzeIncense', col: bronze, mat: bronzeMat, cast: false, walkable: false, obstacle: true },
    { name: 'Wenmiao_LanternGlow', col: glow, mat: glowMat, cast: false, walkable: false, obstacle: false, noMerge: true },
  ];

  for (const spec of batchSpecs) {
    if (spec.col.isEmpty()) continue;
    const mesh = new THREE.Mesh(spec.col.toGeometry(), spec.mat);
    mesh.name = spec.name;
    mesh.castShadow = spec.cast;
    mesh.receiveShadow = true;
    mesh.userData.walkable = spec.walkable;
    mesh.userData.obstacle = spec.obstacle;
    if (spec.skipOutline) mesh.userData.skipAnimeOutline = true;
    if (spec.noMerge) mesh.userData.noMerge = true;
    root.add(mesh);
  }

  // 三合一高清蓝底金字匾额图集（大成殿 / 柳州文庙 / 棂星门）
  const { mesh: plaqueMesh, mat: plaqueMat } = buildWenmiaoPlaqueAtlas(axis, base, [
    { band: 0, u: 0, hFromBase: upperTop - 0.72, v: upperD * 0.5 + 0.55, w: 4.65, h: 1.62, facing: 1 },
    { band: 1, u: 0, hFromBase: gatePlinth + gateH - 0.55, v: gateV + gateD * 0.5 - 0.22, w: 4.22, h: 1.44, facing: 1 },
    { band: 2, u: 0, hFromBase: 6.95, v: 134.26, w: 3.56, h: 1.22, facing: 1, doubleSided: true, thickness: 0.52 },
  ], materials);
  root.add(plaqueMesh);
  root.add(treeCrownsMesh);

  // 昼夜灯光联动（0 动态光源，通过暖金自发光点亮石灯笼、宫灯、檐带与文昌塔檐角灯）
  root.userData.setTimeOfDay = (tod) => {
    const isClay = materials && materials.mode === 'clay';
    if (isClay) {
      glowMat.emissiveIntensity = 0;
      plaqueMat.emissiveIntensity = 0;
      return;
    }
    if (tod === 'night') {
      glowMat.emissive.setHex(0xffb648);
      glowMat.emissiveIntensity = 1.85;
      plaqueMat.emissiveIntensity = 0.42;
    } else if (tod === 'sunset') {
      glowMat.emissive.setHex(0xffa43c);
      glowMat.emissiveIntensity = 0.85;
      plaqueMat.emissiveIntensity = 0.24;
    } else {
      glowMat.emissive.setHex(0xffc970);
      glowMat.emissiveIntensity = 0.16;
      plaqueMat.emissiveIntensity = 0.10;
    }
  };

  return root;
}
