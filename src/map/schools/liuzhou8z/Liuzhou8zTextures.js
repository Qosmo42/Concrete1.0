import * as THREE from 'three';
import { getOrCreateCached } from '../../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州市第八中学（本部 · 屏山大道 385 号）1:1 实景专属 CanvasTexture 贴图工厂
 * 严格对照 docs/references/schools/liuzhou-8z/verified/01–05 实拍照片绘制（零系统 Emoji）。
 */

const TEX_CACHE = new Map();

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

/**
 * 1024×512 柳州市第八中学实景标识总图集
 * Canvas y=0 在顶部（UV v=1.0），y=512 在底部（UV v=0.0）。
 */
export const LIUZHOU8Z_ATLAS_UV = Object.freeze({
  secondTeachVert: { u0: 0 / 1024,   u1: 160 / 1024,  v0: 1 - 512 / 512, v1: 1 - 0 / 512 },
  doorSign:        { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 144 / 512, v1: 1 - 0 / 512 },
  officeSign:      { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 256 / 512, v1: 1 - 144 / 512 },
  mottoStone:      { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 384 / 512, v1: 1 - 256 / 512 },
  gateAddress:     { u0: 160 / 1024, u1: 592 / 1024,  v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
  gateBanner:      { u0: 592 / 1024, u1: 1024 / 1024, v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
});

/**
 * 1) #11951 第一教学楼屋顶镂空大红立体字「柳 州 八 中」+ 左侧圆形金绿校徽（alphaTest，对照 verified/01, 02, 03！）
 */
export function getLiuzhou8zRoofSignTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhou8zRoofSignTex', () => {
    const c = makeCanvas(1024, 224);
    if (!c) return makeFallbackTex(204, 46, 46);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(204, 46, 46);

    ctx.clearRect(0, 0, 1024, 224);

    // 左侧圆形校徽（金绿双环，对照 verified/02 & 03！）
    const cx = 112;
    const cy = 112;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.fillStyle = '#c89e2e';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#366844';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.fillStyle = '#f4d36a';
    ctx.fill();

    ctx.fillStyle = '#255233';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 54px "STZhongsong", "Songti SC", serif';
    ctx.fillText('八', cx, cy + 3);

    // 右侧四字镂空立体大红字「柳 州 八 中」
    ctx.font = '900 138px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.lineJoin = 'round';
    const chars = ['柳', '州', '八', '中'];
    const xs = [310, 515, 720, 915];
    for (let i = 0; i < chars.length; i++) {
      // 深红立体背厚边
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#6c1212';
      ctx.strokeText(chars[i], xs[i] + 3, 120);
      // 鲜艳正红填充
      const g = ctx.createLinearGradient(0, 44, 0, 184);
      g.addColorStop(0, '#ef3c34');
      g.addColorStop(0.55, '#cb2420');
      g.addColorStop(1, '#a01816');
      ctx.fillStyle = g;
      ctx.fillText(chars[i], xs[i], 116);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 2) 柳州市第八中学实景标识总图集（第二教学楼竖字、互动正门牌匾、办公综合楼白底字、校训石、屏山大道 385 号门牌）
 */
export function getLiuzhou8zSignageAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhou8zSignageAtlas', () => {
    const c = makeCanvas(1024, 512);
    if (!c) return makeFallbackTex(235, 232, 224);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(235, 232, 224);

    ctx.fillStyle = '#eff2f5';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. #11949「第二教学楼」亮金黄底竖排黑字（对照 verified/04 左侧亮黄百叶框！）
    ctx.fillStyle = '#e5a624';
    ctx.fillRect(0, 0, 160, 512);
    ctx.strokeStyle = '#c88b12';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 152, 504);
    ctx.font = '900 72px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    const d2Chars = ['第', '二', '教', '学', '楼'];
    for (let i = 0; i < d2Chars.length; i++) {
      const cy = 62 + i * 96;
      ctx.fillStyle = 'rgba(255, 240, 190, 0.35)';
      ctx.fillText(d2Chars[i], 82, cy + 3);
      ctx.fillStyle = '#2d2418';
      ctx.fillText(d2Chars[i], 80, cy);
    }

    // 2. #11951 第一教学楼互动正门牌匾（按 F 进入教室/广播站/天台）
    const gDoor = ctx.createLinearGradient(160, 0, 1024, 144);
    gDoor.addColorStop(0, '#1c3450');
    gDoor.addColorStop(0.5, '#29507a');
    gDoor.addColorStop(1, '#1c3450');
    ctx.fillStyle = gDoor;
    ctx.fillRect(160, 0, 864, 144);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(170, 10, 12, 124);
    ctx.fillRect(1002, 10, 12, 124);
    ctx.strokeStyle = '#e6b850';
    ctx.lineWidth = 3;
    ctx.strokeRect(190, 10, 804, 124);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('柳州市第八中学 · 第一教学楼', 592, 54, 760);
    ctx.fillStyle = '#ccf73a';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 进入  |  多媒体教室 · 校园广播站 · 观景天台', 592, 104, 760);

    // 3. #11862「办公综合楼」白弧廊檐口牌匾（对照 verified/04 & 05！）
    ctx.fillStyle = '#edf1f6';
    ctx.fillRect(160, 144, 864, 112);
    ctx.fillStyle = '#33404e';
    ctx.font = '900 54px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('办   公   综   合   楼', 592, 200, 760);

    // 4. 校训景石（求真笃学，知行合一）
    const gMotto = ctx.createLinearGradient(160, 256, 1024, 384);
    gMotto.addColorStop(0, '#cfc8bc');
    gMotto.addColorStop(0.5, '#ddd7cc');
    gMotto.addColorStop(1, '#c5beb2');
    ctx.fillStyle = gMotto;
    ctx.fillRect(160, 256, 864, 128);
    ctx.strokeStyle = '#8b241c';
    ctx.lineWidth = 4;
    ctx.strokeRect(174, 268, 836, 104);
    ctx.fillStyle = '#9e1f18';
    ctx.font = '900 56px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('求 真 笃 学   ·   知 行 合 一', 592, 312, 790);
    ctx.fillStyle = '#4c463e';
    ctx.font = '700 22px "PingFang SC", "Songti SC", serif';
    ctx.fillText('柳 州 市 第 八 中 学  ·  始 建 于 1963 年', 592, 356, 760);

    // 5. 蓝底白字「屏山大道 385 号」门牌
    ctx.fillStyle = '#185ba0';
    ctx.fillRect(160, 384, 432, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(172, 396, 408, 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('屏山大道 385 号', 376, 448, 370);

    // 6. 大门右侧红白公告牌 / 柳州八中南门牌（对照 verified/01 门卫室旁红牌！）
    ctx.fillStyle = '#b9261e';
    ctx.fillRect(592, 384, 432, 128);
    ctx.strokeStyle = '#f6d67a';
    ctx.lineWidth = 5;
    ctx.strokeRect(604, 396, 408, 104);
    ctx.fillStyle = '#fff5d4';
    ctx.font = '900 42px "STZhongsong", "Songti SC", serif';
    ctx.fillText('柳 州 市 第 八 中 学', 808, 434, 380);
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('广西示范性初级中学 · 本部', 808, 476, 380);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}
