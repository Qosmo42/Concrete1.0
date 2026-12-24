import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 柳州华润万象城（Liuzhou MixC）零造假 1:1 实景精雕商业综合体
 * （src/map/landmarks/LiuzhouMixC.js）
 *
 * 严格按 FACT_CHECK_REPORT.md 与 5 张 100% 开业后一手实景图（verified/mixc_01..04 + zoom_liuzhou_mixc_block.jpg）
 * 零镜像、零虚构 1:1 复刻（站在文昌路北侧向南 +Z 望万象城：左 = 东 +X，右 = 西 -X）：
 *
 * 1. 北立面真实东西序列（从西 -X 到东 +X）：
 *    - 西翼（lx ∈ [-118, -77]，面朝万象城时位于右侧）：浅暖米灰横纹石材墙 + 上部巨型矩形 LED 屏「极致万象 · 柳州万象城」
 *      + 紧邻主塔西侧标志性砖红竖向凹槽饰带 + 底层双层通透优衣库/精品大橱窗（UNIQLO / HERE TO CREATE）；
 *    - 西北主入口中庭塔（lx ∈ [-77, -53]，正夹在中塔 #14331 与西塔 #14327 之间！）：
 *      标志性外凸「浅灰绿/青玉色彩釉竖格玻璃方塔」（白天淡绿彩釉，夜间暖金微亮）+ 顶部立体大标「the mixc 萬象城」
 *      + 东侧蓝绿玻璃转角连廊 + 底层暗框大门厅与纤巧悬挑钢玻入口雨棚；
 *    - 影城幕墙湾（lx ∈ [-53, -20]，面朝万象城时位于主塔左侧/东侧！）：
 *      上部浅暖石墙挂「金逸影城 IMAX」+ 中层两层深灰方格玻璃幕墙与亮灯内铺 + 一层星巴克（STARBUCKS COFFEE）；
 *    - 东半段主体（lx ∈ [-20, +84]）：极简大气浅暖米灰水平叠层石材墙 + 顶部贯通醒目「砖红色女儿墙带（#a83b2e）」
 *      + 3 幅竖向品牌大海报（MUJI 等）+ 底层深框商铺；
 *    - 东北角转角体块（lx ∈ [+84, +116]，文昌路×静兰路）：抬高砖红色顶盒 + 转角巨型 LED 大屏 + 沃尔玛铭牌 + 弧形下沉坡道入口。
 * 2. 屋面真实单条流畅曲线水滴形采光玻璃天窗（1:1 复刻 zoom_liuzhou_mixc_block.jpg）。
 * 3. 三座华润中心真实超高层塔楼：
 *    - 东北塔 #14271 华润大厦（96m）：通体深墨绿/暗青黑全玻璃幕墙 + 中上部醒目鲜红「华润大厦」大字；
 *    - 中塔 #14331（88m）与西塔 #14327（82m）：纯白竖向框架肋条 + 深蓝灰玻璃幕墙双子塔。
 * 4. 真实前场空间（MixC_WalkablePlaza）：
 *    - 西北开阔浅灰石铺主广场（X ≈ 3340–3410，直对广西科大南大门）+ 真实「香槟青铜色多组交错曲线钢拱水景喷泉」与黑色弧形水池；
 *    - 东半段紧邻文昌路浓荫乔木绿化带与曲径园路 + 文昌路南侧长条形「天蓝色弧顶 BRT 公交候车廊」。
 * 5. 硬红线：9 个可见 Mesh（<= 16），0 实时动态光源，0 纸片，0 NaN 顶点，完整昼夜自发光联动。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// 实测总图锚点（#14272 主商业裙楼中心与沿文昌路倾角）
const MIXC_CX = 3461.1;
const MIXC_CZ = -1040.5;
const MIXC_ROT_Y = 0.0944;

// ---------------------------------------------------------------------------
// 1. 基础坐标与地面标高辅助工具
// ---------------------------------------------------------------------------

function sampleGroundY(mapCtx, x, z, fallback = -2.2) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const y = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
  }
  return fallback;
}

function localToWorldXZ(cx, cz, rotY, lx, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  return surf ? surf.canvas : null;
}

function makeFallbackTex(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 2. 高清 2048×1024 零造假实景招牌 / 大屏 / 海报 / 橱窗总图集（0 Emoji）
// ---------------------------------------------------------------------------

const MIXC_ATLAS_UV = Object.freeze({
  // y: 0..256
  sageHeroLogo:  { u0: 0 / 2048,    u1: 896 / 2048,  v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  cinemaImax:    { u0: 896 / 2048,  u1: 1472 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  crRedSign:     { u0: 1472 / 2048, u1: 2048 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  // y: 256..640
  westLedScreen: { u0: 0 / 2048,    u1: 832 / 2048,  v0: 1 - 640 / 1024,  v1: 1 - 256 / 1024 },
  neLedScreen:   { u0: 832 / 2048,  u1: 1408 / 2048, v0: 1 - 640 / 1024,  v1: 1 - 256 / 1024 },
  eastPosters:   { u0: 1408 / 2048, u1: 2048 / 2048, v0: 1 - 640 / 1024,  v1: 1 - 256 / 1024 },
  // y: 640..1024
  uniqloRetail:  { u0: 0 / 2048,    u1: 680 / 2048,  v0: 1 - 1024 / 1024, v1: 1 - 640 / 1024 },
  cinemaRetail:  { u0: 680 / 2048,  u1: 1440 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 640 / 1024 },
  canopyHeader:  { u0: 1440 / 2048, u1: 2048 / 2048, v0: 1 - 832 / 1024,  v1: 1 - 640 / 1024 },
  walmartBadge:  { u0: 1440 / 2048, u1: 2048 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
});

function drawMixCWordmark(ctx, cx, cy, scale = 1.0, darkLettering = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  const baseX = -168;
  // "the"（活力珊瑚橙）
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eb4e24';
  ctx.font = '800 34px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('the', baseX - 180, -48);

  // "mi" + "x"（实景白天深炭灰/白边立体字，夜晚发亮白）
  ctx.fillStyle = darkLettering ? '#253336' : '#ffffff';
  ctx.font = '900 108px "Helvetica Neue", "Arial Black", sans-serif';
  ctx.fillText('mi', baseX - 185, 8);
  ctx.fillText('x', baseX - 46, 12);

  // 标志性下沉橙红 "c"
  ctx.fillStyle = '#f25322';
  ctx.font = '900 84px "Helvetica Neue", "Arial Black", sans-serif';
  ctx.fillText('c', baseX + 18, 42);

  // 繁体暖金/深金「萬 象 城」
  ctx.fillStyle = darkLettering ? '#564c34' : '#f7d894';
  ctx.font = '700 68px "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
  ctx.fillText('萬 象 城', baseX + 106, -4);
  ctx.restore();
}

const MIXC_AD_SLOTS = Object.freeze({
  mixc_west_led: Object.freeze([0, 256, 832, 384]),
  mixc_ne_led: Object.freeze([832, 256, 576, 384]),
  mixc_east_posters: Object.freeze([1408, 256, 640, 384]),
});

function drawMixCWestLedDefault(ctx) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 256, 832, 384);
  ctx.clip();
  const gWLed = ctx.createLinearGradient(0, 256, 832, 640);
  gWLed.addColorStop(0, '#5a2d7c');
  gWLed.addColorStop(0.55, '#9d2d6b');
  gWLed.addColorStop(1, '#2a78c2');
  ctx.fillStyle = gWLed;
  ctx.fillRect(0, 256, 832, 384);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(0, 560, 832, 80);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 94px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('极 致 万 象', 416, 390);
  ctx.fillStyle = '#e2f2ff';
  ctx.font = '700 44px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('LIUZHOU MIXC · 潮趣生活主场', 416, 488);
  ctx.fillStyle = '#1c2836';
  ctx.font = '800 42px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('柳 州 万 象 城', 416, 602);
  ctx.restore();
}

function drawMixCNeLedDefault(ctx) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(832, 256, 576, 384);
  ctx.clip();
  const gNe = ctx.createLinearGradient(832, 256, 1408, 640);
  gNe.addColorStop(0, '#1e6e9e');
  gNe.addColorStop(0.5, '#3aa3c8');
  gNe.addColorStop(1, '#e6b87a');
  ctx.fillStyle = gNe;
  ctx.fillRect(832, 256, 576, 384);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
  ctx.fillRect(832, 564, 576, 76);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('万 象 东 广 场', 1120, 392);
  ctx.fillStyle = '#fff5dc';
  ctx.font = '700 34px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('THE MIXC  ·  WENCHANG RD', 1120, 482);
  ctx.fillStyle = '#1e2c3a';
  ctx.font = '800 38px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('柳 州 华 润 万 象 城', 1120, 604);
  ctx.restore();
}

function drawMixCEastPostersDefault(ctx) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(1408, 256, 640, 384);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5d7be';
  ctx.fillRect(1408, 256, 640, 384);
  ctx.fillStyle = '#e8eaed';
  ctx.fillRect(1426, 276, 184, 344);
  ctx.fillStyle = '#252b32';
  ctx.fillRect(1466, 318, 104, 152);
  ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MIXC STYLE', 1518, 530);
  ctx.fillStyle = '#7e1222';
  ctx.fillRect(1636, 276, 184, 344);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MUJI', 1728, 424);
  ctx.font = '600 22px "PingFang SC", sans-serif';
  ctx.fillText('无印良品', 1728, 480);
  ctx.fillStyle = '#d6e6f2';
  ctx.fillRect(1846, 276, 184, 344);
  ctx.fillStyle = '#2f5d84';
  ctx.fillRect(1884, 326, 108, 148);
  ctx.font = '700 24px "PingFang SC", sans-serif';
  ctx.fillText('城市新风尚', 1938, 530);
  ctx.restore();
}

function redrawMixCDefaultSlot(slotId, ctx, texture) {
  if (!ctx || !texture) return false;
  if (slotId === 'mixc_west_led') {
    drawMixCWestLedDefault(ctx);
  } else if (slotId === 'mixc_ne_led') {
    drawMixCNeLedDefault(ctx);
  } else if (slotId === 'mixc_east_posters') {
    drawMixCEastPostersDefault(ctx);
  } else {
    return false;
  }
  texture.needsUpdate = true;
  return true;
}

function getMixCSignageAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouMixCSignageAtlas_v2_faithful', () => {
    const c = makeCanvas(2048, 1024);
    if (!c) return makeFallbackTex(110, 155, 130);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(110, 155, 130);

    ctx.fillStyle = '#e5d7be';
    ctx.fillRect(0, 0, 2048, 1024);

    // -----------------------------------------------------------------------
    // 1. sageHeroLogo (0..896, 0..256): 浅灰绿彩釉玻璃主塔顶标「the mixc 萬象城」（mixc_02）
    // -----------------------------------------------------------------------
    const gSage = ctx.createLinearGradient(0, 0, 0, 256);
    gSage.addColorStop(0, '#78ae91');
    gSage.addColorStop(0.5, '#86bd9f');
    gSage.addColorStop(1, '#75ac8e');
    ctx.fillStyle = gSage;
    ctx.fillRect(0, 0, 896, 256);
    // 彩釉玻璃竖向格网分缝
    ctx.strokeStyle = 'rgba(38, 66, 54, 0.28)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 896; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(896, y); ctx.stroke();
    }
    // 阴影立体轮廓 + 实景配色（深炭灰立体字壳 + 亮白边缘 + 橙红 C + 暖金萬象城）
    drawMixCWordmark(ctx, 456, 132, 1.06, true);
    drawMixCWordmark(ctx, 452, 128, 1.06, false);

    // -----------------------------------------------------------------------
    // 2. cinemaImax (896..1472, 0..256): 暖米洞石墙挂「金逸影城 IMAX」（mixc_02 左侧）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#e5d7be';
    ctx.fillRect(896, 0, 576, 256);
    // 石材横竖分缝
    ctx.strokeStyle = 'rgba(115, 104, 88, 0.25)';
    ctx.lineWidth = 2;
    for (let y = 32; y < 256; y += 44) {
      ctx.beginPath(); ctx.moveTo(896, y); ctx.lineTo(1472, y); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 立体字微影
    ctx.fillStyle = 'rgba(40, 48, 56, 0.35)';
    ctx.font = '800 66px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('金逸影城', 1188, 102);
    ctx.fillStyle = '#f8f8f5';
    ctx.fillText('金逸影城', 1184, 98);
    // 鲜明蓝字 IMAX（1:1 复刻 mixc_02 / mixc_01 右上）
    ctx.fillStyle = '#0e66b8';
    ctx.font = '900 74px "Helvetica Neue", "Arial Black", sans-serif';
    ctx.fillText('I M A X', 1184, 184);

    // -----------------------------------------------------------------------
    // 3. crRedSign (1472..2048, 0..256): 华润大厦墨绿幕墙上的醒目鲜红「华润大厦」（mixc_01 下左）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#18363e';
    ctx.fillRect(1472, 0, 576, 256);
    ctx.strokeStyle = 'rgba(120, 180, 190, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 1472; x <= 2048; x += 36) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 42) {
      ctx.beginPath(); ctx.moveTo(1472, y); ctx.lineTo(2048, y); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e62822';
    ctx.font = '900 108px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('华 润 大 厦', 1760, 128);

    // -----------------------------------------------------------------------
    // 4. westLedScreen (0..832, 256..640): 西翼巨型 LED 屏「极致万象 · 柳州万象城」（mixc_02 右）
    // -----------------------------------------------------------------------
    drawMixCWestLedDefault(ctx);

    // -----------------------------------------------------------------------
    // 5. neLedScreen (832..1408, 256..640): 东北转角 LED 大屏（mixc_01 上左）
    // -----------------------------------------------------------------------
    drawMixCNeLedDefault(ctx);

    // -----------------------------------------------------------------------
    // 6. eastPosters (1408..2048, 256..640): 东半段墙面三联竖向品牌海报（mixc_01 上右 MUJI 等）
    // -----------------------------------------------------------------------
    drawMixCEastPostersDefault(ctx);

    // -----------------------------------------------------------------------
    // 7. uniqloRetail (0..680, 640..1024): 西翼底层双层优衣库/旗舰店橱窗（mixc_02 右下）
    // -----------------------------------------------------------------------
    const gUq = ctx.createLinearGradient(0, 640, 0, 1024);
    gUq.addColorStop(0, '#eef1f4');
    gUq.addColorStop(0.45, '#fff6e4');
    gUq.addColorStop(1, '#e6d3b8');
    ctx.fillStyle = gUq;
    ctx.fillRect(0, 640, 680, 384);
    // 上层灰白文字橱窗（HERE TO CREATE）+ 右侧海报框
    ctx.fillStyle = '#333b42';
    ctx.fillRect(0, 640, 680, 178);
    ctx.fillStyle = '#d8e0e6';
    ctx.fillRect(18, 654, 310, 150);
    ctx.fillStyle = '#283038';
    ctx.textAlign = 'left';
    ctx.font = '800 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('HERE TO', 46, 718);
    ctx.fillText('CREATE', 46, 760);
    ctx.fillStyle = '#2c4c68';
    ctx.fillRect(352, 654, 310, 150);
    // 底层暖白明亮优衣库展陈 + 鲜红 UNIQLO 方标
    ctx.fillStyle = '#fff9ee';
    ctx.fillRect(14, 834, 652, 176);
    ctx.fillStyle = '#d8c5a8';
    for (let x = 60; x < 540; x += 88) ctx.fillRect(x, 906, 36, 94);
    ctx.fillStyle = '#e01e26';
    ctx.fillRect(574, 868, 76, 76);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('UNI', 612, 896);
    ctx.fillText('QLO', 612, 924);

    // -----------------------------------------------------------------------
    // 8. cinemaRetail (680..1440, 640..1024): 影城翼中层彩格商铺 + 底层星巴克（mixc_02 左）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#2a343c';
    ctx.fillRect(680, 640, 760, 384);
    // 上半：彩格餐饮/影城橱窗（红底节庆条 + 亮色格）
    const boxColors = ['#e8d49c', '#74a88e', '#d6c4a4', '#e09888'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = boxColors[i];
      ctx.fillRect(700 + i * 180, 658, 162, 108);
    }
    ctx.fillStyle = '#c83e3b';
    ctx.fillRect(700, 782, 720, 82);
    ctx.fillStyle = '#ffe9c4';
    ctx.textAlign = 'center';
    ctx.font = '800 34px "PingFang SC", sans-serif';
    ctx.fillText('LIUZHOU  MIXC  CINEMA', 1060, 824);
    // 下半右端：标志性星巴克深绿店招 + 温暖咖啡馆内透（紧靠主入口左/东侧！）
    ctx.fillStyle = '#1e2c26';
    ctx.fillRect(1080, 882, 344, 132);
    ctx.fillStyle = '#17543a';
    ctx.fillRect(1088, 888, 328, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 20px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('STARBUCKS COFFEE', 1252, 906);
    const gCaf = ctx.createLinearGradient(1088, 926, 1088, 1012);
    gCaf.addColorStop(0, '#c89252');
    gCaf.addColorStop(1, '#5c422a');
    ctx.fillStyle = gCaf;
    ctx.fillRect(1088, 926, 328, 84);
    // 下半左端：精品服饰玻璃店面
    ctx.fillStyle = '#e8d8c2';
    ctx.fillRect(700, 882, 360, 132);

    // -----------------------------------------------------------------------
    // 9. canopyHeader (1440..2048, 640..832): 主入口玻璃门厅内「the mixc 萬象城」门头
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#243030';
    ctx.fillRect(1440, 640, 608, 192);
    ctx.strokeStyle = '#6ea388';
    ctx.lineWidth = 4;
    ctx.strokeRect(1450, 650, 588, 172);
    drawMixCWordmark(ctx, 1744, 736, 0.72, false);

    // -----------------------------------------------------------------------
    // 10. walmartBadge (1440..2048, 832..1024): 东北翼墙面沃尔玛蓝标（mixc_01 上左）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#e5d7be';
    ctx.fillRect(1440, 832, 608, 192);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1565c0';
    ctx.font = '800 54px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Walmart  沃尔玛', 1744, 930);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 3. 共享几何原型与材质池（含卫星图 1:1 曲线水滴形屋顶采光天窗）
// ---------------------------------------------------------------------------

function buildOrganicSkylightGeos() {
  // 严格对照 zoom_liuzhou_mixc_block.jpg 屋面中央单条流畅双瓣水滴曲线采光天窗（长 ~114m，宽 ~14..26m）
  const makeShape = (scaleW, scaleD) => {
    const s = new THREE.Shape();
    // 局部 XY 平面（后续绕 X 旋转 90° 落入 XZ 屋面，X 沿东西，Y 对应南北）
    s.moveTo(-54 * scaleW, 0);
    s.bezierCurveTo(-40 * scaleW, 13.5 * scaleD, -14 * scaleW, 14.5 * scaleD, 4 * scaleW, 6.2 * scaleD);
    s.bezierCurveTo(22 * scaleW, 0.5 * scaleD, 42 * scaleW, 9.2 * scaleD, 56 * scaleW, 4.5 * scaleD);
    s.bezierCurveTo(60 * scaleW, 1.5 * scaleD, 58 * scaleW, -4.5 * scaleD, 50 * scaleW, -5.8 * scaleD);
    s.bezierCurveTo(32 * scaleW, -8.5 * scaleD, 14 * scaleW, -12.5 * scaleD, -8 * scaleW, -11.5 * scaleD);
    s.bezierCurveTo(-30 * scaleW, -10.5 * scaleD, -48 * scaleW, -6.5 * scaleD, -54 * scaleW, 0);
    return s;
  };

  const baseGeo = new THREE.ExtrudeGeometry(makeShape(1.03, 1.05), {
    depth: 1.05,
    bevelEnabled: false,
    curveSegments: 10,
  });
  baseGeo.rotateX(Math.PI * 0.5);
  baseGeo.computeVertexNormals();

  const glassGeo = new THREE.ExtrudeGeometry(makeShape(0.95, 0.94), {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.18,
    bevelSegments: 1,
    curveSegments: 10,
  });
  glassGeo.rotateX(Math.PI * 0.5);
  glassGeo.computeVertexNormals();

  return { baseGeo, glassGeo };
}

function buildTeardropPoolGeo(scale = 1.0, depth = 0.44) {
  // 严格对照 zoom_liuzhou_mixc_block.jpg 西北广场弧形水滴黑池
  const s = new THREE.Shape();
  s.moveTo(-13.5 * scale, 0);
  s.bezierCurveTo(-11.0 * scale, 4.6 * scale, 3.0 * scale, 4.4 * scale, 13.5 * scale, 0.8 * scale);
  s.bezierCurveTo(14.6 * scale, 0.2 * scale, 14.2 * scale, -1.6 * scale, 12.2 * scale, -2.2 * scale);
  s.bezierCurveTo(2.0 * scale, -4.2 * scale, -10.5 * scale, -4.4 * scale, -13.5 * scale, 0);
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  g.rotateX(Math.PI * 0.5);
  g.computeVertexNormals();
  return g;
}

function getMixCGeos() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhouMixCHeroGeos_v2_faithful', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    const cyl12 = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false);
    const { baseGeo: skylightBase, glassGeo: skylightGlass } = buildOrganicSkylightGeos();
    const poolOuter = buildTeardropPoolGeo(1.0, 0.44);
    const poolWater = buildTeardropPoolGeo(0.92, 0.12);

    // 有机平滑多团树冠（绿+微金秋色层次，杜绝棱角折纸树）
    const crownParts = [];
    const lobeSpecs = [
      [0, 1.35, 0, 2.40, 1.78, 2.30],
      [1.38, 0.72, 0.78, 1.85, 1.44, 1.80],
      [-1.34, 0.78, 0.82, 1.78, 1.40, 1.74],
      [0.86, 0.62, -1.26, 1.74, 1.36, 1.78],
      [-1.16, 0.68, -1.06, 1.76, 1.38, 1.72],
    ];
    for (const [lx, ly, lz, sx, sy, sz] of lobeSpecs) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      g.scale(sx, sy, sz);
      g.translate(lx, ly, lz);
      crownParts.push({ geo: g, color: ly > 1.0 ? 0x568d46 : 0x427538 });
    }
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    const trunkGeo = new THREE.CylinderGeometry(0.19, 0.33, 3.6, 8, 1, false);
    trunkGeo.translate(0, 1.8, 0);

    return {
      box,
      cyl8,
      cyl12,
      skylightBase,
      skylightGlass,
      poolOuter,
      poolWater,
      treeCrownGeo,
      trunkGeo,
    };
  });
}

function getMixCMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouMixCHeroMats_v2_faithful', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.15,
      specThreshold: 0.88,
      rimStrength: 0.22,
      // 北立面背光提暖补偿：防止赛璐璐冷蓝影把暖米洞石压成冷灰，1:1 保留 mixc_02 暖香槟石质感
      shadowLift: new THREE.Color(0.15, 0.13, 0.09),
      indirectShadowTint: new THREE.Color(0.93, 0.90, 0.90),
      clayColor: 0xeae5dc,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'MixCSolidArchVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.08,
      clayColor: 0xe6e0d5,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'MixCWalkablePlazaVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff, // 由顶点色精准呈现淡灰绿主塔 / 墨绿华润大厦 / 深蓝白框双塔 / 天蓝 BRT 顶棚
      opacity: 0.78,
      roughness: 0.10,
      metalness: 0.24,
      envMapIntensity: 1.8,
      side: THREE.DoubleSide,
      clayColor: 0xc2d4de,
      clayOpacity: 0.42,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'MixCCurtainGlassVC';

    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x3b7688,
      emissive: new THREE.Color(0x286e86),
      emissiveIntensity: 0.14,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });
    waterMat.name = 'MixCFountainWaterMat';
    waterMat.userData.skipAnimeOutline = true;

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffb45c),
      emissiveIntensity: 0.28,
      roughness: 0.28,
      metalness: 0.04,
      vertexColors: true,
    });
    emissiveMat.name = 'MixCNightEmissiveVC';
    emissiveMat.userData.skipAnimeOutline = true;

    const signTex = getMixCSignageAtlasTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff2dc),
      emissiveMap: signTex,
      emissiveIntensity: 0.16,
      roughness: 0.46,
      metalness: 0.04,
      side: THREE.FrontSide,
    });
    signMat.name = 'MixCSignageAtlasMat';
    signMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x6d523d, {
      specStrength: 0.04,
      rimStrength: 0.10,
      clayColor: 0xcfc7bb,
    });
    trunkMat.name = 'MixCTreeTrunkMat';

    const crownMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.16,
      clayColor: 0xd9e0d2,
    });
    crownMat.vertexColors = true;
    crownMat.name = 'MixCTreeCrownMat';
    crownMat.userData.skipAnimeOutline = true;

    return {
      solidMat,
      walkableMat,
      glassMat,
      waterMat,
      emissiveMat,
      signMat,
      trunkMat,
      crownMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 4. 轻量级局部坐标系收集器（零越界、零纸片、UV 招牌合批）
// ---------------------------------------------------------------------------

function createLocalCollector(originX, originY, originZ, rotY) {
  const entries = [];
  const baseQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const basePos = new THREE.Vector3(originX, originY, originZ);
  const baseMat = new THREE.Matrix4().compose(basePos, baseQuat, new THREE.Vector3(1, 1, 1));
  const localMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  function add(geo, color, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, keepUv = false) {
    if (
      !Number.isFinite(lx) || !Number.isFinite(ly) || !Number.isFinite(lz) ||
      !(sx > 1e-4 && sy > 1e-4 && sz > 1e-4)
    ) {
      return;
    }
    tmpPos.set(lx, ly, lz);
    tmpEuler.set(rx, ry, rz, 'YXZ');
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(sx, sy, sz);
    localMat.compose(tmpPos, tmpQuat, tmpScale);
    const worldMat = new THREE.Matrix4().multiplyMatrices(baseMat, localMat);
    entries.push({ geo, color, matrix: worldMat, keepUv });
  }

  return {
    entries,
    add,
    box(geos, color, lx, ly, lz, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
      add(geos.box, color, lx, ly, lz, sx, sy, sz, rx, ry, rz, false);
    },
    groundedBox(geos, color, lx, baseLy, lz, sx, h, sz, skirt = 0.72, ry = 0) {
      const totalH = h + skirt;
      if (totalH <= 1e-4) return;
      add(geos.box, color, lx, baseLy - skirt + totalH * 0.5, lz, sx, totalH, sz, 0, ry, 0, false);
    },
    cyl(geos, color, lx, baseLy, lz, r, h, smooth = false, rx = 0, ry = 0, rz = 0) {
      add(smooth ? geos.cyl12 : geos.cyl8, color, lx, baseLy + h * 0.5, lz, r, h, r, rx, ry, rz, false);
    },
    strut(geos, color, pA, pB, thickW, thickH = thickW) {
      const dx = pB[0] - pA[0];
      const dy = pB[1] - pA[1];
      const dz = pB[2] - pA[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const mx = (pA[0] + pB[0]) * 0.5;
      const my = (pA[1] + pB[1]) * 0.5;
      const mz = (pA[2] + pB[2]) * 0.5;
      const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const localM = new THREE.Matrix4().compose(
        new THREE.Vector3(mx, my, mz),
        q,
        new THREE.Vector3(thickW, len, thickH)
      );
      const worldMat = new THREE.Matrix4().multiplyMatrices(baseMat, localM);
      entries.push({ geo: geos.box, color, matrix: worldMat, keepUv: false });
    },
  };
}

function makeAtlasQuad(w, h, slotKey) {
  const uvRect = MIXC_ATLAS_UV[slotKey];
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  uv.setXY(0, uvRect.u0, uvRect.v1);
  uv.setXY(1, uvRect.u1, uvRect.v1);
  uv.setXY(2, uvRect.u0, uvRect.v0);
  uv.setXY(3, uvRect.u1, uvRect.v0);
  uv.needsUpdate = true;
  return g;
}

function mergeSignageEntries(entries) {
  if (!entries.length) return null;
  const posArr = [];
  const normArr = [];
  const uvArr = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nMat = new THREE.Matrix3();

  for (const e of entries) {
    const src = e.geo.index ? e.geo.toNonIndexed() : e.geo;
    const p = src.attributes.position;
    const nm = src.attributes.normal;
    const uv = src.attributes.uv;
    nMat.getNormalMatrix(e.matrix);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(e.matrix);
      n.fromBufferAttribute(nm, i).applyMatrix3(nMat).normalize();
      posArr.push(v.x, v.y, v.z);
      normArr.push(n.x, n.y, n.z);
      uvArr.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (src !== e.geo) src.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  return out;
}

// ---------------------------------------------------------------------------
// 5. 万象城主商业裙楼建造器（严格零镜像，1:1 复刻 mixc_01..04 & zoom_liuzhou_mixc_block）
//    局部坐标系约定：-Z 朝北面向文昌路，-X 朝西（面向万象城时在右侧），+X 朝东（左侧）
// ---------------------------------------------------------------------------

function buildMixCPodium(baseY, geos, buckets) {
  const solid = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const glass = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const glow  = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const sign  = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);

  // 实景建筑色调（严格对齐 mixc_01 / mixc_02 / mixc_03 / mixc_04 开业后实拍，背光北立面提亮暖洞石色）
  const BEIGE_STONE   = 0xe5d7be; // 明亮暖米洞石大墙面主色（北向背光依然呈温润米黄！）
  const BEIGE_LIGHT   = 0xf3e8d4; // 浅米白石材檐口与腰带
  const BEIGE_JOINT   = 0xc9b99e; // 暖灰石材水平/竖向凹缝
  const TERRACOTTA    = 0xb44234; // 标志性东半段连续砖红色女儿墙带 & 东北顶盒 & 绿塔西侧红凹带
  const TERRACOTTA_DK = 0x923226; // 砖红立面竖向棱肋阴影
  const SAGE_GLASS    = 0x7db598; // 西北主入口标志性浅灰绿/青玉色彩釉玻璃塔！
  const SAGE_FRAME    = 0x3b6355; // 浅绿主塔深青绿铝合金框架与雨棚边框
  const TEAL_GLASS    = 0x4b7d88; // 绿塔东侧清透蓝绿玻璃转角连廊（mixc_02）
  const CINEMA_GLASS  = 0x39586a; // 影城湾深青灰幕墙玻璃
  const RETAIL_GLASS  = 0x7ba4ba; // 底层通透商铺橱窗玻璃
  const SLATE_DARK    = 0x263138; // 深炭灰幕墙框、LED 屏背框与底层钢肋
  const PLINTH_DARK   = 0x383e44; // 深灰石材勒脚
  const ROOF_DECK     = 0xa8a49c; // 实景浅暖灰商业屋面
  const LED_AMBER     = 0xff9d42; // 暮色水平暖橙琥珀 LED 灯槽（mixc_04）
  const LED_WARM      = 0xffe4b6; // 底层商铺内透暖白光

  const apronY    = 0.16;  // 广场直入底商平顺地坪
  const retailTop = 9.40;  // 1–2F 底层通透商业橱窗高度
  const roofY     = 25.40; // 主商业裙楼屋面标高

  // -------------------------------------------------------------------------
  // A. 实心商业体核心与基础勒脚（lx ∈ [-118, +116], lz ∈ [-33, +27]）
  // -------------------------------------------------------------------------
  solid.groundedBox(geos, PLINTH_DARK, -1.0, 0, -3.0, 234.0, apronY + 0.04, 60.0, 0.85);
  // 1–2F 实心内退核（留出底商玻璃橱窗景深）
  solid.box(geos, SLATE_DARK, -1.0, apronY + (retailTop - apronY) * 0.5, -2.0, 230.0, retailTop - apronY, 56.0);
  // 3–6F 实心主体核（杜绝任何接缝透空）
  solid.box(geos, BEIGE_STONE, -1.0, retailTop + (roofY - retailTop) * 0.5, -2.5, 232.0, roofY - retailTop, 58.6);
  // 1–2F 顶部连续水平挑檐封口
  solid.box(geos, BEIGE_LIGHT, -1.0, retailTop - 0.26, -3.0, 234.4, 0.52, 60.8);

  // 辅助：在浅暖米灰横纹石材立面上压入规整水平分格线与暮色暖橙 LED 灯槽
  function addBeigeStoneCladding(x0, x1, zFront, yBot, yTop, opts = {}) {
    const w = x1 - x0;
    const cx = (x0 + x1) * 0.5;
    const h = yTop - yBot;
    solid.box(geos, BEIGE_STONE, cx, yBot + h * 0.5, zFront + 0.65, w, h, 1.30);
    // 水平石材叠层横缝（1:1 复刻 mixc_02 / mixc_03 细密横条肌理）
    for (let y = yBot + 2.8; y < yTop - 1.0; y += 3.2) {
      solid.box(geos, BEIGE_JOINT, cx, y, zFront - 0.04, w + 0.08, 0.16, 0.14);
    }
    // 顶部砖红色连续女儿墙带（仅东半段与东北角存在！）
    if (opts.redParapet) {
      const redH = opts.redH || 3.4;
      solid.box(geos, TERRACOTTA, cx, yTop - redH * 0.5 + 0.4, zFront - 0.12, w + 0.2, redH, 1.65);
      // 砖红墙面细腻竖肋（mixc_01 上左/上右细节）
      const nRib = Math.max(4, Math.round(w / 4.2));
      for (let i = 1; i < nRib; i++) {
        const rx = x0 + (i / nRib) * w;
        solid.box(geos, TERRACOTTA_DK, rx, yTop - redH * 0.5 + 0.4, zFront - 0.96, 0.14, redH - 0.2, 0.12);
      }
      solid.box(geos, BEIGE_LIGHT, cx, yTop + 0.52, zFront - 0.12, w + 0.3, 0.34, 1.80);
    } else {
      solid.box(geos, BEIGE_LIGHT, cx, yTop + 0.25, zFront + 0.45, w + 0.2, 0.72, 1.65);
    }
    // 暮色暖橙琥珀色水平 LED 灯槽（mixc_04 标志性夜景细光带）
    for (const ay of opts.amberYs || [14.2, 19.6]) {
      if (ay <= yBot + 0.6 || ay >= yTop - 1.2) continue;
      glow.box(geos, LED_AMBER, cx, ay, zFront - 0.08, w + 0.04, 0.18, 0.12);
    }
  }

  // -------------------------------------------------------------------------
  // B. 北立面区段 1（西翼，lx ∈ [-118, -77]，面朝万象城时位于【右侧】！）
  //    浅暖米灰石墙 + 紧邻主塔西侧砖红竖凹饰带 + 巨型 LED 屏「极致万象」+ 底层优衣库橱窗
  // -------------------------------------------------------------------------
  addBeigeStoneCladding(-118.0, -83.0, -33.6, retailTop, roofY, { redParapet: false, amberYs: [13.6, 18.4] });
  // 紧靠浅绿主塔西侧（右肩）的标志性砖红竖肋凹槽饰带（lx ∈ [-83, -77]，mixc_02 & mixc_03 实拍铁证！）
  solid.box(geos, TERRACOTTA, -80.0, 22.8, -33.2, 6.2, 5.2, 1.4);
  for (let rx = -82.4; rx <= -77.6; rx += 1.2) {
    solid.box(geos, TERRACOTTA_DK, rx, 22.8, -33.94, 0.18, 5.0, 0.16);
  }
  solid.box(geos, BEIGE_STONE, -80.0, 14.8, -33.6, 6.2, 10.8, 1.3);

  // 西翼上部巨型矩形 LED 屏「极致万象 · 柳州万象城」（lx ∈ [-112, -83.5]，y = 17.8..25.6m，1:1 复刻 mixc_02 右上！）
  const wLedCx = -98.0;
  solid.box(geos, SLATE_DARK, wLedCx, 21.8, -34.0, 27.6, 8.2, 1.15);
  solid.box(geos, BEIGE_LIGHT, wLedCx, 26.0, -34.0, 27.9, 0.28, 1.25);
  const qWestLed = makeAtlasQuad(26.2, 7.4, 'westLedScreen');
  qWestLed.rotateY(Math.PI);
  sign.add(qWestLed, 0xffffff, wLedCx, 21.8, -34.64, 1, 1, 1, 0, 0, 0, true);

  // 西翼底层双层通透优衣库/旗舰店大橱窗（lx ∈ [-116, -77]，1:1 复刻 mixc_02 右下！）
  const qUq = makeAtlasQuad(38.0, retailTop - apronY - 0.5, 'uniqloRetail');
  qUq.rotateY(Math.PI);
  sign.add(qUq, 0xffffff, -96.5, apronY + (retailTop - apronY) * 0.5, -31.8, 1, 1, 1, 0, 0, 0, true);
  glass.box(geos, RETAIL_GLASS, -96.5, apronY + (retailTop - apronY) * 0.5, -32.3, 38.6, retailTop - apronY - 0.4, 0.16);
  solid.box(geos, SLATE_DARK, -96.5, apronY + 4.65, -32.42, 38.8, 0.26, 0.30);
  for (let mx = -115.0; mx <= -78.0; mx += 3.7) {
    solid.box(geos, SLATE_DARK, mx, apronY + (retailTop - apronY) * 0.5, -32.42, 0.16, retailTop - apronY - 0.4, 0.30);
  }

  // -------------------------------------------------------------------------
  // C. 北立面区段 2（西北主入口，lx ∈ [-77, -53]，正夹在中塔 #14331 与西塔 #14327 之间！）
  //    标志性外凸「浅灰绿/青玉色彩釉竖格玻璃主塔」+ 「the mixc 萬象城」+ 暗框悬挑大雨棚
  // -------------------------------------------------------------------------
  const atrCx = -65.0;
  const atrW  = 23.6;
  const atrTopY = 32.6;
  const atrFrontZ = -36.8;

  // 主塔内部实心背衬（确保无透空，同时在夜间透出温润绿金背光）
  solid.box(geos, SAGE_FRAME, atrCx, atrTopY * 0.5, -33.8, atrW - 0.8, atrTopY - 0.6, 5.2);
  // 外凸浅灰绿/青玉色彩釉玻璃主幕墙盒（y = 9.4..27.4m，1:1 复刻 mixc_02 & mixc_03！）
  glass.box(geos, SAGE_GLASS, atrCx, 18.4, atrFrontZ, atrW, 18.0, 0.28);
  // 浅绿主塔东西侧壁玻璃包裹（厚实立体方塔）
  glass.box(geos, SAGE_GLASS, atrCx - atrW * 0.5, 20.8, -35.0, 0.26, 22.8, 3.6);
  glass.box(geos, SAGE_GLASS, atrCx + atrW * 0.5, 20.8, -35.0, 0.26, 22.8, 3.6);
  // 浅绿玻璃盒外层 3D 青绿金属格网竖肋 & 横梁（零纸片感，还原 mixc_02 细密格网！）
  for (let gx = atrCx - 11.4; gx <= atrCx + 11.45; gx += 3.8) {
    solid.box(geos, SAGE_FRAME, gx, 18.4, atrFrontZ - 0.14, 0.18, 18.2, 0.26);
  }
  for (const gy of [9.6, 13.8, 18.0, 22.2, 26.8]) {
    solid.box(geos, SAGE_FRAME, atrCx, gy, atrFrontZ - 0.14, atrW + 0.1, 0.20, 0.28);
  }
  // 顶部青绿金属封边檐口
  solid.box(geos, SAGE_FRAME, atrCx, atrTopY + 0.15, -35.2, atrW + 0.4, 0.56, 3.8);

  // 主塔顶部「the mixc 萬象城」高清实景顶标（y = 27.2..32.4m，严贴绿玻璃面上方！）
  solid.box(geos, SAGE_FRAME, atrCx, 29.8, atrFrontZ + 0.40, atrW - 0.4, 5.2, 0.80);
  const qHeroLogo = makeAtlasQuad(atrW - 0.8, 4.9, 'sageHeroLogo');
  qHeroLogo.rotateY(Math.PI);
  sign.add(qHeroLogo, 0xffffff, atrCx, 29.8, atrFrontZ - 0.08, 1, 1, 1, 0, 0, 0, true);
  // 绿塔夜间暖金微亮内透条（低调高级，不覆盖白天浅绿彩釉质感）
  glow.box(geos, LED_WARM, atrCx, 18.4, atrFrontZ + 0.55, atrW - 2.4, 16.5, 0.16);

  // 主入口底层大门厅（y = 0.16..9.4m）+ 「the mixc 萬象城」门头 + 纤巧深青绿悬挑钢玻雨棚
  glow.box(geos, LED_WARM, atrCx, 4.7, -34.2, atrW - 2.0, 8.4, 0.16);
  glass.box(geos, RETAIL_GLASS, atrCx, 4.7, -34.8, atrW - 0.6, 8.9, 0.18);
  for (let dx = atrCx - 11.2; dx <= atrCx + 11.25; dx += 2.8) {
    solid.box(geos, SAGE_FRAME, dx, 4.7, -34.92, 0.16, 9.0, 0.28);
  }
  solid.box(geos, SAGE_FRAME, atrCx, 4.3, -34.92, atrW, 0.24, 0.30);
  // 门厅玻璃上方「the mixc 萬象城」门头招牌（mixc_02 正中雨棚上）
  solid.box(geos, SAGE_FRAME, atrCx, 7.2, -35.15, 11.2, 2.3, 0.34);
  const qCanopy = makeAtlasQuad(10.6, 2.0, 'canopyHeader');
  qCanopy.rotateY(Math.PI);
  sign.add(qCanopy, 0xffffff, atrCx, 7.2, -35.38, 1, 1, 1, 0, 0, 0, true);

  // 纤巧深青绿悬挑钢玻入口雨棚（宽 25m × 悬挑 4.8m，y = 4.55m，1:1 复刻 mixc_02 & mixc_04）
  const canY = 4.55;
  const canZ0 = -35.0;
  const canZ1 = -39.8;
  const canCz = (canZ0 + canZ1) * 0.5;
  const canD = canZ0 - canZ1;
  solid.box(geos, SAGE_FRAME, atrCx, canY, canZ1 + 0.16, 25.4, 0.30, 0.34);
  solid.box(geos, SAGE_FRAME, atrCx - 12.5, canY, canCz, 0.34, 0.30, canD);
  solid.box(geos, SAGE_FRAME, atrCx + 12.5, canY, canCz, 0.34, 0.30, canD);
  glass.box(geos, TEAL_GLASS, atrCx, canY + 0.10, canCz, 24.6, 0.12, canD - 0.4);
  for (let rx = atrCx - 10.5; rx <= atrCx + 10.55; rx += 3.5) {
    solid.box(geos, SAGE_FRAME, rx, canY - 0.04, canCz, 0.14, 0.22, canD - 0.3);
    glow.box(geos, LED_WARM, rx, canY - 0.16, canCz, 0.08, 0.06, canD - 0.8);
  }
  for (const hx of [-9.5, -3.5, 3.5, 9.5]) {
    solid.strut(geos, SAGE_FRAME, [atrCx + hx, canY + 3.4, canZ0 - 0.1], [atrCx + hx, canY + 0.14, canZ1 + 0.35], 0.07, 0.07);
  }

  // 绿塔东侧（面朝万象城时位于绿塔左侧）清透蓝绿玻璃转角连廊（lx ∈ [-53.2, -44.2]，1:1 复刻 mixc_02！）
  glass.box(geos, TEAL_GLASS, -48.7, 14.6, -34.2, 9.0, 26.8, 0.22);
  for (let mx = -52.8; mx <= -44.4; mx += 2.8) {
    solid.box(geos, SLATE_DARK, mx, 14.6, -34.34, 0.16, 27.0, 0.28);
  }
  for (let my = 4.6; my <= 27.8; my += 3.2) {
    solid.box(geos, SLATE_DARK, -48.7, my, -34.34, 9.2, 0.16, 0.28);
  }

  // -------------------------------------------------------------------------
  // D. 北立面区段 3（影城幕墙湾，lx ∈ [-44.2, -18.0]，位于主塔【左侧 / 东侧】！零镜像！）
  //    上部浅米石墙挂「金逸影城 IMAX」+ 中层深灰格网玻璃幕墙 + 底层星巴克（mixc_02 / mixc_04）
  // -------------------------------------------------------------------------
  const cinCx = -31.1;
  const cinW  = 26.2;
  // 上部浅暖石材女儿墙（y = 19.6..25.6m）挂「金逸影城 IMAX」
  solid.box(geos, BEIGE_STONE, cinCx, 22.8, -33.2, cinW, 6.2, 1.5);
  solid.box(geos, BEIGE_LIGHT, cinCx, 26.0, -33.2, cinW + 0.2, 0.50, 1.7);
  glow.box(geos, LED_AMBER,    cinCx, 25.3, -34.0, cinW - 0.4, 0.18, 0.12);
  const qCinema = makeAtlasQuad(16.8, 5.2, 'cinemaImax');
  qCinema.rotateY(Math.PI);
  sign.add(qCinema, 0xffffff, cinCx, 22.6, -34.04, 1, 1, 1, 0, 0, 0, true);

  // 中下层（y = 0.2..19.6m）深灰格网玻璃幕墙 + 内部彩格商铺与底层星巴克（STARBUCKS）
  const qCinRet = makeAtlasQuad(cinW - 0.8, 18.8, 'cinemaRetail');
  qCinRet.rotateY(Math.PI);
  sign.add(qCinRet, 0xffffff, cinCx, 9.8, -33.25, 1, 1, 1, 0, 0, 0, true);
  glass.box(geos, CINEMA_GLASS, cinCx, 9.8, -33.8, cinW - 0.4, 19.2, 0.18);
  for (let mx = -43.8; mx <= -18.2; mx += 3.2) {
    solid.box(geos, SLATE_DARK, mx, 9.8, -33.92, 0.18, 19.4, 0.30);
  }
  for (const my of [4.6, 9.4, 14.4, 19.4]) {
    solid.box(geos, SLATE_DARK, cinCx, my, -33.92, cinW, 0.22, 0.32);
  }

  // -------------------------------------------------------------------------
  // E. 北立面区段 4（东半段极简浅暖米灰石墙 + 标志性连续砖红女儿墙带 + 三联品牌海报，lx ∈ [-18, +84]）
  //    1:1 复刻 mixc_01 上左 & 上右！
  // -------------------------------------------------------------------------
  addBeigeStoneCladding(-18.0, +84.0, -33.6, retailTop, roofY, {
    redParapet: true,
    redH: 3.4,
    amberYs: [14.2, 20.6],
  });
  // 东半段中上部三联竖向品牌海报（MUJI 无印良品等，mixc_01 上右实拍位置！）
  solid.box(geos, SLATE_DARK, 30.0, 16.8, -33.9, 32.8, 10.6, 0.36);
  const qPosters = makeAtlasQuad(31.8, 10.0, 'eastPosters');
  qPosters.rotateY(Math.PI);
  sign.add(qPosters, 0xffffff, 30.0, 16.8, -34.14, 1, 1, 1, 0, 0, 0, true);

  // 东翼靠东北角处「Walmart 沃尔玛」简洁墙标（mixc_01 上左实拍位置！）
  const qWm = makeAtlasQuad(12.6, 4.0, 'walmartBadge');
  qWm.rotateY(Math.PI);
  sign.add(qWm, 0xffffff, 74.0, 19.6, -33.72, 1, 1, 1, 0, 0, 0, true);

  // 东半段底层通透商业橱窗 + 暖灰格栅
  glass.box(geos, RETAIL_GLASS, 33.0, apronY + (retailTop - apronY) * 0.5, -32.4, 100.0, retailTop - apronY - 0.5, 0.16);
  solid.box(geos, SLATE_DARK, 33.0, apronY + 4.65, -32.52, 100.4, 0.26, 0.28);
  for (let mx = -16.0; mx <= 82.0; mx += 7.0) {
    solid.box(geos, SLATE_DARK, mx, apronY + (retailTop - apronY) * 0.5, -32.52, 0.22, retailTop - apronY - 0.4, 0.32);
  }
  glow.box(geos, LED_WARM, 33.0, apronY + 3.2, -31.8, 96.0, 4.6, 0.14);

  // -------------------------------------------------------------------------
  // F. 北立面区段 5（东北角抬高砖红顶盒 + 转角巨型 LED 大屏，lx ∈ [+84, +116]，mixc_01 上左！）
  // -------------------------------------------------------------------------
  const neCx = 100.0;
  // 下部深绿玻璃转角中庭 + 东翼浅暖米灰石墙延伸
  solid.box(geos, SLATE_DARK, neCx, 14.0, -32.2, 32.0, 27.6, 4.6);
  glass.box(geos, TEAL_GLASS, neCx, 12.2, -34.6, 30.8, 22.8, 0.22);
  for (let mx = 85.0; mx <= 115.0; mx += 3.75) {
    solid.box(geos, SLATE_DARK, mx, 12.2, -34.72, 0.18, 23.0, 0.30);
  }
  // 标志性东北角抬高砖红色顶盒（y = 24.4..29.6m，1:1 复刻 mixc_01 上左红顶方盒！）
  solid.box(geos, TERRACOTTA, neCx, 27.0, -33.2, 32.8, 5.2, 5.8);
  solid.box(geos, BEIGE_LIGHT, neCx, 29.7, -33.2, 33.2, 0.36, 6.0);
  // 东北转角上部 LED 商业大屏（mixc_01 上左醒目彩屏！）
  solid.box(geos, SLATE_DARK, neCx - 2.0, 21.0, -34.8, 22.4, 9.6, 0.90);
  const qNeLed = makeAtlasQuad(21.2, 8.8, 'neLedScreen');
  qNeLed.rotateY(Math.PI);
  sign.add(qNeLed, 0xffffff, neCx - 2.0, 21.0, -35.32, 1, 1, 1, 0, 0, 0, true);

  // -------------------------------------------------------------------------
  // G. 西立面（万象路侧）、东立面（静兰路侧）与南立面 360° 干净收口
  // -------------------------------------------------------------------------
  // 西立面（lx = -118.0，浅暖米灰石墙 + 底部玻璃店面，无虚构斜切角！）
  solid.box(geos, BEIGE_STONE, -118.0, 17.5, -2.5, 1.4, 16.0, 56.0);
  solid.box(geos, BEIGE_LIGHT, -118.0, 25.8, -2.5, 1.7, 0.72, 56.6);
  glass.box(geos, RETAIL_GLASS, -117.4, 4.7, -2.5, 0.20, 8.6, 48.0);
  for (let lz = -24; lz <= 20; lz += 6.0) {
    solid.box(geos, SLATE_DARK, -117.55, 4.7, lz, 0.24, 8.8, 0.22);
  }

  // 东立面（lx = +116.0，临静兰路：浅暖米灰石墙 + 顶部砖红女儿墙带 + 底部商业玻璃）
  solid.box(geos, BEIGE_STONE, +116.0, 15.8, -2.5, 1.4, 12.8, 56.0);
  solid.box(geos, TERRACOTTA,  +116.0, 24.0, -2.5, 1.7, 3.6, 56.6);
  glass.box(geos, RETAIL_GLASS, +115.4, 4.7, -2.5, 0.20, 8.6, 48.0);

  // 南立面（lz = +26.8）
  for (const sy of [5.0, 13.6, 19.6]) {
    glass.box(geos, CINEMA_GLASS, -1.0, sy, +26.8, 224.0, 3.0, 0.20);
  }
  for (let sx = -110; sx <= 108; sx += 18.0) {
    solid.box(geos, BEIGE_LIGHT, sx, 13.0, +26.9, 1.0, 24.8, 0.56);
  }

  // -------------------------------------------------------------------------
  // H. 屋面 1:1 卫星图实景：单条流畅曲线水滴形玻璃采光天窗（zoom_liuzhou_mixc_block.jpg）
  // -------------------------------------------------------------------------
  solid.box(geos, ROOF_DECK, -1.0, roofY + 0.08, -2.5, 230.0, 0.24, 57.0);
  // 南西东三面实心女儿墙
  solid.box(geos, BEIGE_LIGHT, -1.0, roofY + 0.65, +26.2, 233.0, 1.25, 0.68);
  solid.box(geos, BEIGE_LIGHT, -117.6, roofY + 0.65, -2.5, 0.68, 1.25, 57.6);
  solid.box(geos, TERRACOTTA,  +115.6, roofY + 0.65, -2.5, 0.68, 1.25, 57.6);

  // 卫星图中央那条极富辨识度的单条流畅双瓣水滴曲线玻璃采光天窗（居中偏东 lx ≈ +10, lz ≈ -3）
  solid.add(geos.skylightBase,  SLATE_DARK, 10.0, roofY + 1.15, -3.5, 1, 1, 1, 0, 0.04, 0, false);
  glass.add(geos.skylightGlass, 0x7ba8be,   10.0, roofY + 1.80, -3.5, 1, 1, 1, 0, 0.04, 0, false);

  // 屋面简洁设备百叶屏（紧贴天窗北/南两侧低矮规整排布，匹配卫星图深灰条块）
  solid.box(geos, 0x5c5b58, -10.0, roofY + 1.25, -18.5, 42.0, 2.2, 10.5);
  solid.box(geos, 0x5c5b58, +42.0, roofY + 1.25, -18.5, 46.0, 2.2, 10.5);

  buckets.podiumSolid.push(...solid.entries);
  buckets.glass.push(...glass.entries);
  buckets.emissive.push(...glow.entries);
  buckets.signage.push(...sign.entries);
}

// ---------------------------------------------------------------------------
// 6. 三座华润中心超高层写字楼/公寓塔楼（1:1 复刻 mixc_01 下 & mixc_03）
//    - #14271 华润大厦：通体深墨绿全玻璃幕墙 + 醒目鲜红「华润大厦」大字
//    - #14331 / #14327：纯白竖向混凝土框肋 + 深蓝灰玻璃幕墙双子塔
// ---------------------------------------------------------------------------

function buildChinaResourcesTowers(baseY, geos, buckets) {
  // 1) 东北塔 #14271 华润大厦（通体深墨绿/暗青黑全玻璃幕墙 + 鲜红「华润大厦」！）
  {
    const t = { cx: 3580.3, cz: -1028.4, w: 45.4, d: 34.8, rotY: 0.0645, h: 96.0 };
    const colS = createLocalCollector(t.cx, baseY, t.cz, t.rotY);
    const colG = createLocalCollector(t.cx, baseY, t.cz, t.rotY);
    const colE = createLocalCollector(t.cx, baseY, t.cz, t.rotY);
    const colSign = createLocalCollector(t.cx, baseY, t.cz, t.rotY);

    const DARK_TEAL_GLASS = 0x163840;
    const DARK_MULLION    = 0x0f2026;
    const TOP_TRIM        = 0x243b42;

    // 实心深墨绿内芯 + 通体深墨绿全玻璃幕墙（含顶部微退台现代塔冠，匹配 mixc_01 下）
    colS.groundedBox(geos, DARK_MULLION, 0, 0, 0, t.w - 1.4, t.h - 0.6, t.d - 1.4, 0.85);
    colG.box(geos, DARK_TEAL_GLASS, 0, t.h * 0.5, 0, t.w - 0.1, t.h - 0.4, t.d - 0.1);

    // 细密深色竖向幕墙明框肋（南北每 4.5m，东西每 4.8m）
    const nX = 10;
    for (let i = 0; i <= nX; i++) {
      const lx = -t.w * 0.5 + (i / nX) * t.w;
      colS.box(geos, DARK_MULLION, lx, t.h * 0.5, -t.d * 0.5 - 0.06, 0.24, t.h, 0.34);
      colS.box(geos, DARK_MULLION, lx, t.h * 0.5, +t.d * 0.5 + 0.06, 0.24, t.h, 0.34);
    }
    const nZ = 7;
    for (let i = 1; i < nZ; i++) {
      const lz = -t.d * 0.5 + (i / nZ) * t.d;
      colS.box(geos, DARK_MULLION, -t.w * 0.5 - 0.06, t.h * 0.5, lz, 0.34, t.h, 0.24);
      colS.box(geos, DARK_MULLION, +t.w * 0.5 + 0.06, t.h * 0.5, lz, 0.34, t.h, 0.24);
    }
    // 顶部女儿墙收口与两层深色水平避难层腰带
    colS.box(geos, TOP_TRIM, 0, t.h - 0.4, 0, t.w + 0.3, 0.85, t.d + 0.3);
    for (const refY of [42.0, 72.0]) {
      colS.box(geos, DARK_MULLION, 0, refY, 0, t.w + 0.15, 1.8, t.d + 0.15);
    }

    // 醒目鲜红「华润大厦」大字（实拍位于中上部 y ≈ 76.5m，南北西三面均醒目可辨！1:1 mixc_01 下左）
    const signY = 76.5;
    // 北面（面向文昌路与广西科大）
    colS.box(geos, DARK_MULLION, 0, signY, -t.d * 0.5 - 0.16, 26.8, 6.8, 0.32);
    const qCrN = makeAtlasQuad(26.0, 6.2, 'crRedSign');
    qCrN.rotateY(Math.PI);
    colSign.add(qCrN, 0xffffff, 0, signY, -t.d * 0.5 - 0.38, 1, 1, 1, 0, 0, 0, true);
    // 东面（面向静兰路）
    colS.box(geos, DARK_MULLION, +t.w * 0.5 + 0.16, signY, 0, 0.32, 6.8, 22.8);
    const qCrE = makeAtlasQuad(22.0, 6.0, 'crRedSign');
    qCrE.rotateY(Math.PI * 0.5);
    colSign.add(qCrE, 0xffffff, +t.w * 0.5 + 0.38, signY, 0, 1, 1, 1, 0, 0, 0, true);
    // 西面（面向城中与西广场）
    colS.box(geos, DARK_MULLION, -t.w * 0.5 - 0.16, signY, 0, 0.32, 6.8, 22.8);
    const qCrW = makeAtlasQuad(22.0, 6.0, 'crRedSign');
    qCrW.rotateY(-Math.PI * 0.5);
    colSign.add(qCrW, 0xffffff, -t.w * 0.5 - 0.38, signY, 0, 1, 1, 1, 0, 0, 0, true);

    // 夜间克制顶缘微光带
    colE.box(geos, 0xa8e0e6, 0, t.h - 0.9, -t.d * 0.5 - 0.12, t.w - 1.0, 0.32, 0.14);

    buckets.towersSolid.push(...colS.entries);
    buckets.glass.push(...colG.entries);
    buckets.emissive.push(...colE.entries);
    buckets.signage.push(...colSign.entries);
  }

  // 2) 中塔 #14331 (88m) & 西塔 #14327 (82m) — 1:1 复刻 mixc_03 纯白竖框 + 深蓝灰玻璃双子塔！
  const whiteTwinTowers = [
    { cx: 3420.5, cz: -1009.1, w: 34.1, d: 27.3, rotY: 0.0676, h: 88.0 },
    { cx: 3317.0, cz: -998.1,  w: 32.9, d: 26.5, rotY: 0.0735, h: 82.0 },
  ];
  const CRISP_WHITE = 0xeef1f3;
  const NAVY_GLASS  = 0x263f58;
  const DARK_CORE   = 0x1e2b38;

  for (const t of whiteTwinTowers) {
    const colS = createLocalCollector(t.cx, baseY, t.cz, t.rotY);
    const colG = createLocalCollector(t.cx, baseY, t.cz, t.rotY);
    const colE = createLocalCollector(t.cx, baseY, t.cz, t.rotY);

    const bodyTop = t.h - 2.6;
    colS.groundedBox(geos, DARK_CORE, 0, 0, 0, t.w - 1.2, bodyTop, t.d - 1.2, 0.85);
    colG.box(geos, NAVY_GLASS, 0, bodyTop * 0.5, 0, t.w - 0.2, bodyTop - 0.8, t.d - 0.2);

    // 四角宽阔洁白实心翼墙（mixc_02 / mixc_03 最具辨识度的纯白转角立柱！）
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        colS.box(geos, CRISP_WHITE, sx * (t.w * 0.5 - 0.9), t.h * 0.5, sz * (t.d * 0.5 - 0.85), 2.1, t.h, 2.0);
      }
    }
    // 密排洁白竖向突出混凝土翅片（单根仅 12 tris，营造极强竖向线条感！）
    const nX = 8;
    for (let i = 1; i < nX; i++) {
      const lx = -t.w * 0.5 + (i / nX) * t.w;
      const thick = (i === 4) ? 0.85 : 0.36;
      colS.box(geos, CRISP_WHITE, lx, t.h * 0.5, -t.d * 0.5 - 0.10, thick, t.h, 0.55);
      colS.box(geos, CRISP_WHITE, lx, t.h * 0.5, +t.d * 0.5 + 0.10, thick, t.h, 0.55);
    }
    const nZ = 6;
    for (let i = 1; i < nZ; i++) {
      const lz = -t.d * 0.5 + (i / nZ) * t.d;
      colS.box(geos, CRISP_WHITE, -t.w * 0.5 - 0.10, t.h * 0.5, lz, 0.55, t.h, 0.38);
      colS.box(geos, CRISP_WHITE, +t.w * 0.5 + 0.10, t.h * 0.5, lz, 0.55, t.h, 0.38);
    }
    // 规律洁白水平层间腰带（每 9.5m 一道）+ 屋顶简洁纯白框架收口
    for (let ly = 26.0; ly < bodyTop; ly += 9.5) {
      colS.box(geos, CRISP_WHITE, 0, ly, 0, t.w + 0.18, 0.42, t.d + 0.18);
    }
    colS.box(geos, CRISP_WHITE, 0, t.h - 0.45, 0, t.w + 0.4, 0.92, t.d + 0.4);
    // 夜间零星居家暖光窗点缀
    for (let wy = 32.0; wy < bodyTop - 6.0; wy += 14.0) {
      colE.box(geos, 0xffe4b8, -t.w * 0.22, wy, -t.d * 0.5 - 0.14, t.w * 0.24, 1.2, 0.10);
      colE.box(geos, 0xffe4b8, +t.w * 0.24, wy + 5.0, -t.d * 0.5 - 0.14, t.w * 0.22, 1.2, 0.10);
    }

    buckets.towersSolid.push(...colS.entries);
    buckets.glass.push(...colG.entries);
    buckets.emissive.push(...colE.entries);
  }
}

// ---------------------------------------------------------------------------
// 7. 真实前场：西北开阔石铺广场 + 香槟铜波浪喷泉 + 东半段浓荫公园带 + 蓝色 BRT 候车廊
// ---------------------------------------------------------------------------

function buildMixCPlazaAndLandscape(baseY, geos, buckets, treeSpots) {
  const walk  = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const solid = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const glass = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const water = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);
  const glow  = createLocalCollector(MIXC_CX, baseY, MIXC_CZ, MIXC_ROT_Y);

  const GRANITE_LIGHT  = 0xd5d6d2; // 开阔西北广场浅灰花岗岩（mixc_02 实拍）
  const GRANITE_MID    = 0xc4c5c0; // 几何石材分格铺带
  const GRANITE_DARK   = 0x7c8082; // 广场收边与路缘
  const BLACK_BASIN    = 0x24292e; // 标志性黑花岗岩水滴形喷泉池壁（mixc_02 & zoom_liuzhou_mixc_block）
  const BRONZE_ARCH    = 0xcbb48a; // 标志性香槟青铜色交错波浪钢拱（提亮暖铜高光，mixc_02 实拍！）
  const PARK_LAWN      = 0x62854b; // 东半段文昌路自然绿化公园草坪
  const PARK_CURB      = 0xc9c5bc; // 园路花池浅石路缘
  const BRT_BLUE       = 0x3b8ec9; // 文昌路标志性天蓝色弧顶 BRT 公交候车廊（mixc_01 上右）
  const BRT_WHITE      = 0xeef2f5; // BRT 候车廊白色钢管立柱与 X 交叉斜撑
  const SLATE_DARK     = 0x2a3238;
  const LED_WARM       = 0xffe4b2;

  const plazaY = 0.08;

  // -------------------------------------------------------------------------
  // A. 全线平顺可行走石铺基底与东北角弧形广场（MixC_WalkablePlaza，零挡道！）
  // -------------------------------------------------------------------------
  // 整体前场可行走石材底板（lx ∈ [-142, +124], lz ∈ [-94, -33]，严格南离文昌路沥青 >= 14m！）
  walk.groundedBox(geos, GRANITE_LIGHT, -9.0, 0, -63.5, 266.0, plazaY, 61.0, 0.72);

  // 西北主入口广场（lx ∈ [-138, -28]，直面广西科大南大门）：大尺度极简浅灰石铺网格
  walk.box(geos, GRANITE_MID, -65.0, plazaY + 0.012, -59.0, 26.0, 0.024, 48.0);
  for (let bx = -132; bx <= -34; bx += 14.0) {
    walk.box(geos, GRANITE_DARK, bx, plazaY + 0.014, -64.0, 0.26, 0.022, 54.0);
  }
  for (let bz = -88; bz <= -40; bz += 12.0) {
    walk.box(geos, GRANITE_DARK, -83.0, plazaY + 0.014, bz, 108.0, 0.022, 0.24);
  }
  // 广场北缘与文昌路人行道齐整石材收边
  walk.box(geos, GRANITE_DARK, -9.0, plazaY + 0.016, -93.4, 266.0, 0.032, 0.9);

  // -------------------------------------------------------------------------
  // B. 标志性「香槟青铜色曲线多拱波浪水景喷泉」（1:1 复刻 mixc_02 & zoom_liuzhou_mixc_block！）
  //    真实坐落于西北开阔主广场（lx = -88, lz = -66 -> 世界 X ≈ 3367, Z ≈ -1098），
  //    正对广西科大南大门！无任何虚构立碑或角标！
  // -------------------------------------------------------------------------
  const fCx = -88.0;
  const fCz = -66.0;
  const fRot = -0.34; // 严格按 zoom_liuzhou_mixc_block.jpg 西北-东南微斜水滴朝向！

  // 黑花岗岩曲线水滴水池底座与静谧微反光水面
  solid.add(geos.poolOuter, BLACK_BASIN, fCx, plazaY + 0.44, fCz, 1, 1, 1, 0, fRot, 0, false);
  water.add(geos.poolWater, 0x3b7688,    fCx, plazaY + 0.46, fCz, 1, 1, 1, 0, fRot, 0, false);

  // 4 组交错起伏的香槟青铜色扁钢波浪弧拱（1:1 复刻 mixc_02 前景交错铜色拱门！）
  const cosF = Math.cos(fRot);
  const sinF = Math.sin(fRot);
  const toFountain = (ux, uz, y) => [
    fCx + ux * cosF + uz * sinF,
    y,
    fCz - ux * sinF + uz * cosF,
  ];
  const archSpecs = [
    { u0: -11.8, u1: -2.6,  vOff: -1.1, peakH: 3.6 },
    { u0: -7.2,  u1: +4.6,  vOff:  0.6, peakH: 5.5 },
    { u0: -1.2,  u1: +9.4,  vOff: -0.9, peakH: 4.5 },
    { u0: +3.8,  u1: +12.4, vOff:  0.7, peakH: 3.1 },
  ];
  for (const ar of archSpecs) {
    const segs = 12;
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const u = ar.u0 + (ar.u1 - ar.u0) * t;
      const v = ar.vOff + Math.sin(t * Math.PI) * 0.55;
      const y = plazaY + 0.36 + Math.sin(t * Math.PI) * ar.peakH;
      const cur = toFountain(u, v, y);
      if (prev) {
        solid.strut(geos, BRONZE_ARCH, prev, cur, 0.34, 0.22);
      }
      // 拱腹晶莹细水柱落入池面
      if (i > 1 && i < segs - 1 && i % 2 === 0) {
        const jH = y - (plazaY + 0.42);
        const jp = toFountain(u, v, plazaY + 0.42 + jH * 0.5);
        water.box(geos, 0x9cd4e6, jp[0], jp[1], jp[2], 0.07, jH, 0.07);
      }
      prev = cur;
    }
  }
  // 池边夜间克制暖光小射灯带
  glow.box(geos, LED_WARM, fCx, plazaY + 0.38, fCz, 18.0, 0.10, 0.14, 0, fRot, 0);

  // -------------------------------------------------------------------------
  // C. 东半段浓荫绿化公园带 + 曲径园路 + 东北下沉坡道入口（1:1 复刻 mixc_01 上左/上右！）
  //    位于 lx ∈ [-26, +116], lz ∈ [-86, -42]
  // -------------------------------------------------------------------------
  const parkIslands = [
    // 主绿化林带岛（中东段浓荫树阵，留出曲径步行通道与中段车行入口）
    { x: -12.0, z: -72.0, w: 22.0, d: 20.0 },
    { x: +20.0, z: -70.0, w: 32.0, d: 24.0 },
    { x: +58.0, z: -70.0, w: 34.0, d: 24.0 },
    { x: +96.0, z: -74.0, w: 24.0, d: 18.0 },
    // 近裙楼南侧带状花坛（与主步道相隔 10m）
    { x: +18.0, z: -47.0, w: 28.0, d: 7.0 },
    { x: +58.0, z: -47.0, w: 28.0, d: 7.0 },
  ];
  for (const isl of parkIslands) {
    // 浅石花池低矮路缘（0.28m）+ 自然绿草坪顶面
    solid.box(geos, PARK_CURB, isl.x, plazaY + 0.14, isl.z, isl.w + 0.7, 0.28, isl.d + 0.7);
    walk.box(geos,  PARK_LAWN, isl.x, plazaY + 0.26, isl.z, isl.w, 0.16, isl.d);
  }

  // 东北角下沉坡道入口矮墙与栏杆（lx ≈ +98, lz ≈ -50，1:1 呼应 mixc_01 上左！）
  solid.box(geos, GRANITE_DARK, 100.0, plazaY + 0.55, -50.5, 22.0, 1.05, 0.45);
  solid.box(geos, GRANITE_DARK, 100.0, plazaY + 0.55, -57.5, 22.0, 1.05, 0.45);
  glass.box(geos, 0x8cb8cc,     100.0, plazaY + 0.85, -50.5, 21.4, 0.72, 0.10);

  // -------------------------------------------------------------------------
  // D. 文昌路南侧长条形「天蓝色弧顶 BRT / 公交候车廊」（1:1 复刻 mixc_01 上右 & zoom_liuzhou_mixc_block！）
  //    位于 lx ∈ [-54, +46], lz = -91.5（紧贴文昌路南人行道，全长 100m，高 3.3m，0 侵占车道！）
  // -------------------------------------------------------------------------
  const brtLen = 100.0;
  const brtCx = -4.0;
  const brtZ = -91.2;
  const brtW = 3.6;
  const brtH = 3.25;
  // 候车岛微抬石材站台
  walk.box(geos, GRANITE_MID, brtCx, plazaY + 0.10, brtZ, brtLen + 2.0, 0.16, brtW + 1.2);
  // 天蓝色透明拱顶雨棚（真实 3D 厚度 + 白色纵向桁架檐梁）
  glass.box(geos, BRT_BLUE,  brtCx, plazaY + brtH, brtZ, brtLen, 0.18, brtW);
  solid.box(geos, BRT_WHITE, brtCx, plazaY + brtH - 0.10, brtZ - brtW * 0.5 + 0.12, brtLen + 0.2, 0.20, 0.22);
  solid.box(geos, BRT_WHITE, brtCx, plazaY + brtH - 0.10, brtZ + brtW * 0.5 - 0.12, brtLen + 0.2, 0.20, 0.22);
  // 白色钢管排柱 + 标志性 X 交叉斜撑（1:1 复刻 mixc_01 上右前景 BRT 站！）
  const bays = 16;
  const bayW = brtLen / bays;
  for (let i = 0; i <= bays; i++) {
    const px = brtCx - brtLen * 0.5 + i * bayW;
    solid.cyl(geos, BRT_WHITE, px, plazaY + 0.14, brtZ + brtW * 0.36, 0.09, brtH - 0.20, false);
    solid.cyl(geos, BRT_WHITE, px, plazaY + 0.14, brtZ - brtW * 0.36, 0.09, brtH - 0.20, false);
    if (i < bays && i % 4 === 1) {
      // 标志性 X 交叉斜撑钢架（mixc_01 上右左下极清晰！）
      const nx = px + bayW;
      solid.strut(geos, BRT_WHITE, [px, plazaY + 0.24, brtZ + brtW * 0.36], [nx, plazaY + brtH - 0.2, brtZ + brtW * 0.36], 0.08, 0.08);
      solid.strut(geos, BRT_WHITE, [nx, plazaY + 0.24, brtZ + brtW * 0.36], [px, plazaY + brtH - 0.2, brtZ + brtW * 0.36], 0.08, 0.08);
    }
    if (i < bays && i % 2 === 0) {
      glow.box(geos, LED_WARM, px + bayW * 0.5, plazaY + brtH - 0.16, brtZ, bayW * 0.55, 0.06, 0.12);
    }
  }

  // -------------------------------------------------------------------------
  // E. 简洁现代广场灯柱（0 动态光源）
  // -------------------------------------------------------------------------
  const lampPts = [
    [-124, -84], [-104, -84], [-64, -84], [-34, -84],
    [0, -56], [38, -56], [76, -56], [112, -62],
  ];
  for (const [lx, lz] of lampPts) {
    solid.cyl(geos, SLATE_DARK, lx, plazaY, lz, 0.11, 4.8, false);
    solid.box(geos, SLATE_DARK, lx, plazaY + 4.85, lz, 1.10, 0.14, 0.20);
    glow.box(geos, LED_WARM,    lx - 0.36, plazaY + 4.74, lz, 0.30, 0.10, 0.16);
    glow.box(geos, LED_WARM,    lx + 0.36, plazaY + 4.74, lz, 0.30, 0.10, 0.16);
  }

  // -------------------------------------------------------------------------
  // F. 46 株有机乔木（重点布局东半段浓荫公园带 + 东北角林荫，完全敞开西北主广场与喷泉视线！）
  // -------------------------------------------------------------------------
  const localTrees = [
    // 东半段主公园林带（1:1 复刻 mixc_01 上右 & zoom_liuzhou_mixc_block 茂密绿带！）
    [-18, -76, 1.10], [-8,  -68, 1.04], [-14, -64, 0.96],
    [8,   -76, 1.15], [16,  -66, 1.08], [24,  -75, 1.12], [32, -65, 1.02], [20, -58, 0.96],
    [44,  -76, 1.14], [52,  -66, 1.06], [62,  -75, 1.12], [70, -64, 1.04], [58, -58, 0.98],
    [86,  -78, 1.10], [94,  -70, 1.04], [104, -76, 1.08], [100, -66, 0.98],
    // 近东半段裙楼花坛点景树
    [10,  -47, 0.94], [26,  -47, 0.98], [50,  -47, 0.96], [66, -47, 1.00],
    // 东北角及静兰路东缘浓荫行道树（mixc_01 上左树列！）
    [118, -82, 1.08], [120, -66, 1.04], [122, -48, 1.10], [122, -30, 1.04], [122, -12, 1.02], [122, +8, 1.00],
    // 东侧文昌路沿街行道树
    [14,  -86, 0.96], [36,  -86, 1.02], [58,  -86, 1.00], [80, -86, 1.04], [106, -86, 1.02],
    // 西侧万象路沿街行道树（西侧边界点缀，绝不遮挡西北主广场、喷泉与绿玻璃塔！）
    [-136, -82, 1.00], [-136, -64, 0.96], [-134, -44, 1.04], [-130, -24, 1.00], [-128, -4, 1.04], [-126, +14, 1.00],
    // 西北广场东侧零星点景树（衔接绿带与开阔石铺广场，匹配 mixc_03）
    [-34, -76, 0.96], [-26, -68, 1.02], [-42, -82, 0.92],
    // 公园内补充微组团树冠，饱满无稀疏感
    [28, -70, 1.00], [48, -72, 1.05], [66, -70, 0.98], [90, -72, 1.02], [-4, -74, 0.98],
  ];
  for (let i = 0; i < localTrees.length; i++) {
    const [lx, lz, sc] = localTrees[i];
    const wPos = localToWorldXZ(MIXC_CX, MIXC_CZ, MIXC_ROT_Y, lx, lz);
    treeSpots.push({ x: wPos.x, y: baseY + plazaY, z: wPos.z, scale: sc, rot: (i * 1.618) % (Math.PI * 2) });
  }

  buckets.walkable.push(...walk.entries);
  buckets.podiumSolid.push(...solid.entries);
  buckets.glass.push(...glass.entries);
  buckets.water.push(...water.entries);
  buckets.emissive.push(...glow.entries);
}

// ---------------------------------------------------------------------------
// 8. 实例化有机乔木构建器（2 个 InstancedMesh Draw Calls）
// ---------------------------------------------------------------------------

function buildMixCInstancedTrees(treeSpots, geos, mats) {
  const count = treeSpots.length;
  const trunks = new THREE.InstancedMesh(geos.trunkGeo, mats.trunkMat, count);
  trunks.name = 'MixC_TreeTrunks';
  trunks.castShadow = false;
  trunks.receiveShadow = true;
  trunks.userData.walkable = false;
  trunks.userData.obstacle = true;

  const canopies = new THREE.InstancedMesh(geos.treeCrownGeo, mats.crownMat, count);
  canopies.name = 'MixC_TreeCanopies';
  canopies.castShadow = false;
  canopies.receiveShadow = true;
  canopies.userData.walkable = false;
  canopies.userData.obstacle = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = treeSpots[i];
    dummy.position.set(t.x, t.y - 0.14, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + 3.25 * t.scale, t.z);
    dummy.rotation.set(0, t.rot * 1.7, 0);
    dummy.scale.set(t.scale * 1.06, t.scale * 1.02, t.scale * 1.06);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 9. 主入口导出：createLiuzhouMixCLayer({ mapCtx } = {})
// ---------------------------------------------------------------------------

export function createLiuzhouMixCLayer({ mapCtx } = {}) {
  const group = new THREE.Group();
  group.name = 'LiuzhouMixCLayer';

  const baseY = sampleGroundY(mapCtx, MIXC_CX, MIXC_CZ, -2.2);
  const geos = getMixCGeos();
  const mats = getMixCMaterials();

  const buckets = {
    podiumSolid: [],
    towersSolid: [],
    glass: [],
    walkable: [],
    water: [],
    emissive: [],
    signage: [],
  };
  const treeSpots = [];

  // 构建 3 大 1:1 零造假实景区块
  buildMixCPodium(baseY, geos, buckets);
  buildChinaResourcesTowers(baseY, geos, buckets);
  buildMixCPlazaAndLandscape(baseY, geos, buckets, treeSpots);

  // 合批生成 7 个静态 Mesh + 2 个 InstancedMesh = 共 9 个可见 Mesh（<= 16 硬预算！）
  const addMerged = (entries, mat, name, opts = {}) => {
    if (!entries.length) return null;
    const geo = mergeWithVertexColors(entries);
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    group.add(mesh);
    return mesh;
  };

  addMerged(buckets.podiumSolid, mats.solidMat,    'MixC_PodiumSolid',   { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.towersSolid, mats.solidMat,    'MixC_TowersSolid',   { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.glass,       mats.glassMat,    'MixC_CurtainGlass',  { castShadow: false, obstacle: true,  walkable: false });
  addMerged(buckets.walkable,    mats.walkableMat, 'MixC_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.water,       mats.waterMat,    'MixC_FountainWater', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive,    mats.emissiveMat, 'MixC_NightEmissive', { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  const signGeo = mergeSignageEntries(buckets.signage);
  if (signGeo) {
    const signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'MixC_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    group.add(signMesh);
  }

  const { trunks, canopies } = buildMixCInstancedTrees(treeSpots, geos, mats);
  group.add(trunks);
  group.add(canopies);

  // 释放临时单面招牌平面原型
  for (const s of buckets.signage) {
    if (s.geo && typeof s.geo.dispose === 'function') s.geo.dispose();
  }

  // -------------------------------------------------------------------------
  // 昼夜柔和自发光联动（0 实时动态光源！白天清爽写实，暮色暖橙灯槽与招牌渐亮）
  // -------------------------------------------------------------------------
  let elapsed = 0;
  function update(dt = 0, nightFactor = 0) {
    const nf = Math.max(0, Math.min(1, Number.isFinite(nightFactor) ? nightFactor : 0));
    elapsed += Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    const pulse = 1.0 + Math.sin(elapsed * 1.4) * 0.03 * nf;

    mats.emissiveMat.emissiveIntensity = (0.14 + nf * 1.45) * pulse;
    mats.signMat.emissiveIntensity     = (0.10 + nf * 0.85) * pulse;
    mats.waterMat.emissiveIntensity    = 0.10 + nf * 0.42;
  }
  update(0, 0);

  // -------------------------------------------------------------------------
  // 精准 NW 主入口实测传送坐标（站立于西北主广场干净石铺地面，正对浅绿主塔与香槟铜喷泉！）
  // -------------------------------------------------------------------------
  const entranceXZ = localToWorldXZ(MIXC_CX, MIXC_CZ, MIXC_ROT_Y, -65.0, -37.5);
  const plazaXZ    = localToWorldXZ(MIXC_CX, MIXC_CZ, MIXC_ROT_Y, -74.0, -68.0);
  const teleportXZ = localToWorldXZ(MIXC_CX, MIXC_CZ, MIXC_ROT_Y, -70.0, -82.0);
  // PlayerController 朝向约定：forward = (sin(yaw), cos(yaw))，精准正对浅绿玻璃「the mixc 萬象城」主入口！
  const teleportYaw = Math.atan2(entranceXZ.x - teleportXZ.x, entranceXZ.z - teleportXZ.z);

  const meta = {
    name: '柳州万象城',
    englishName: 'Liuzhou MixC',
    entrancePos: { x: +entranceXZ.x.toFixed(1), y: +(baseY + 0.16).toFixed(2), z: +entranceXZ.z.toFixed(1) },
    plazaCenter: { x: +plazaXZ.x.toFixed(1), y: +(baseY + 0.08).toFixed(2), z: +plazaXZ.z.toFixed(1) },
    teleportPos: { x: +teleportXZ.x.toFixed(1), y: +(baseY + 0.08).toFixed(2), z: +teleportXZ.z.toFixed(1) },
    teleportYaw: +teleportYaw.toFixed(4),
  };

  const signTex = mats.signMat?.map || null;
  const signCanvas = signTex && signTex.image && typeof signTex.image.getContext === 'function' ? signTex.image : null;
  const adCanvasApi = {
    canvas: signCanvas,
    texture: signTex,
    slots: MIXC_AD_SLOTS,
    redrawDefaultSlot(slotId) {
      if (!signCanvas || !signTex) return false;
      const ctx = signCanvas.getContext('2d');
      if (!ctx) return false;
      return redrawMixCDefaultSlot(slotId, ctx, signTex);
    },
  };
  group.userData.adCanvasApi = adCanvasApi;

  const stats = measureAsset(group);
  return { group, update, meta, stats, adCanvasApi };
}
