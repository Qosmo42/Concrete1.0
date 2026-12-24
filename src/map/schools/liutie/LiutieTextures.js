import * as THREE from 'three';
import { getOrCreateCached } from '../../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州铁一中学（城站校区）1:1 实景专属 CanvasTexture 贴图工厂
 * 严格对照 docs/references/schools/liutie-yizhong/verified/01–10 实拍照片绘制（零系统 Emoji）。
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
 * 1024×512 柳州铁一中学（城站校区）实景标识总图集
 * 坐标系约定：Canvas y=0 位于顶部（UV v=1.0），y=512 位于底部（UV v=0.0）。
 */
export const LIUTIE_ATLAS_UV = Object.freeze({
  teachingVert: { u0: 0 / 1024,   u1: 160 / 1024,  v0: 1 - 512 / 512, v1: 1 - 0 / 512 },
  officeVert:   { u0: 160 / 1024, u1: 320 / 1024,  v0: 1 - 512 / 512, v1: 1 - 0 / 512 },
  doorSign:     { u0: 320 / 1024, u1: 1024 / 1024, v0: 1 - 160 / 512, v1: 1 - 0 / 512 },
  redHeritage:  { u0: 320 / 1024, u1: 1024 / 1024, v0: 1 - 288 / 512, v1: 1 - 160 / 512 },
  mottoBanner:  { u0: 320 / 1024, u1: 1024 / 1024, v0: 1 - 384 / 512, v1: 1 - 288 / 512 },
  gateAddress:  { u0: 320 / 1024, u1: 672 / 1024,  v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
  honorPlaque:  { u0: 672 / 1024, u1: 1024 / 1024, v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
});

/**
 * 北正大门（城站路 391 号）透明镂空金色行书「柳州铁一中」（alphaTest，悬于黑色钢桁架前，对照 verified/01, 04, 05！）
 */
export function getLiutieGateSignTexture() {
  return getOrCreateCached(TEX_CACHE, 'liutieMainGateSignTex', () => {
    const c = makeCanvas(768, 192);
    if (!c) return makeFallbackTex(226, 185, 75);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(226, 185, 75);

    ctx.clearRect(0, 0, 768, 192);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 116px "STKaiti", "Kaiti SC", "STXingkai", "Songti SC", serif';
    ctx.lineJoin = 'round';

    // 深古铜立体厚边阴影
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#5a3d10';
    ctx.strokeText('柳 州 铁 一 中', 387, 102, 720);

    // 亮金色立体反光填充
    const g = ctx.createLinearGradient(0, 28, 0, 162);
    g.addColorStop(0, '#fff2b2');
    g.addColorStop(0.45, '#e8be4a');
    g.addColorStop(1, '#c69324');
    ctx.fillStyle = g;
    ctx.fillText('柳 州 铁 一 中', 384, 98, 720);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

export function getLiutieSignageAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liutieSignageAtlas', () => {
    const c = makeCanvas(1024, 512);
    if (!c) return makeFallbackTex(230, 223, 211);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(230, 223, 211);

    ctx.fillStyle = '#eef0f2';
    ctx.fillRect(0, 0, 1024, 512);

    // 1. #3405 经典教学楼竖排金字「教 学 楼」（蓝玻璃底，对照 verified/09）
    const gT = ctx.createLinearGradient(0, 0, 160, 512);
    gT.addColorStop(0, '#1e5b86');
    gT.addColorStop(0.5, '#2772a3');
    gT.addColorStop(1, '#184b70');
    ctx.fillStyle = gT;
    ctx.fillRect(0, 0, 160, 512);
    ctx.strokeStyle = 'rgba(215, 240, 255, 0.28)';
    ctx.lineWidth = 2;
    for (let y = 32; y < 512; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(160, y); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 92px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    const tChars = ['教', '学', '楼'];
    for (let i = 0; i < tChars.length; i++) {
      const cy = 116 + i * 140;
      ctx.fillStyle = 'rgba(18, 28, 42, 0.55)';
      ctx.fillText(tChars[i], 83, cy + 4);
      ctx.fillStyle = '#f2cc64';
      ctx.fillText(tChars[i], 80, cy);
    }

    // 2. #3387 办公楼竖排金字「办 公 楼」（白瓷砖底，对照 verified/06）
    ctx.fillStyle = '#eff1f4';
    ctx.fillRect(160, 0, 160, 512);
    ctx.strokeStyle = 'rgba(140, 150, 160, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y <= 512; y += 32) {
      ctx.beginPath(); ctx.moveTo(160, y); ctx.lineTo(320, y); ctx.stroke();
    }
    const oChars = ['办', '公', '楼'];
    for (let i = 0; i < oChars.length; i++) {
      const cy = 116 + i * 140;
      ctx.fillStyle = 'rgba(85, 62, 24, 0.38)';
      ctx.fillText(oChars[i], 243, cy + 4);
      ctx.fillStyle = '#cfa03a';
      ctx.fillText(oChars[i], 240, cy);
    }

    // 3. #3390 南侧综合教学楼互动正门牌匾（按 F 进入高三(1)班/广播站/天台）
    const gDoor = ctx.createLinearGradient(320, 0, 1024, 160);
    gDoor.addColorStop(0, '#172638');
    gDoor.addColorStop(0.5, '#214870');
    gDoor.addColorStop(1, '#172638');
    ctx.fillStyle = gDoor;
    ctx.fillRect(320, 0, 704, 160);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(328, 10, 12, 140);
    ctx.fillRect(1004, 10, 12, 140);
    ctx.strokeStyle = '#e2b94b';
    ctx.lineWidth = 3;
    ctx.strokeRect(348, 10, 648, 140);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('柳州铁一中学 · 综合教学楼', 672, 58, 610);
    ctx.fillStyle = '#ccf73a';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 进入  |  高三(1)班 · 广播站 · 观景天台', 672, 114, 610);

    // 4. 铁一红色精神园牌匾（1950s 红砖平房中排 #15195）
    const gRed = ctx.createLinearGradient(320, 160, 1024, 288);
    gRed.addColorStop(0, '#8c221a');
    gRed.addColorStop(0.5, '#a82b22');
    gRed.addColorStop(1, '#841e16');
    ctx.fillStyle = gRed;
    ctx.fillRect(320, 160, 704, 128);
    ctx.strokeStyle = '#e8c468';
    ctx.lineWidth = 4;
    ctx.strokeRect(330, 170, 684, 108);
    ctx.fillStyle = '#fce08b';
    ctx.font = '900 44px "STZhongsong", "Songti SC", serif';
    ctx.fillText('铁 一 红 色 精 神 园', 672, 206, 630);
    ctx.fillStyle = '#fff0c4';
    ctx.font = '600 22px "PingFang SC", "Songti SC", serif';
    ctx.fillText('立德 · 启智 · 明道 · 笃行   |   始建 1946 · 1950s 历史红砖馆群', 672, 254, 630);

    // 5. #3405 外廊校风标语（文明 · 友爱 · 勤奋 · 求真，对照 verified/09）
    ctx.fillStyle = '#f3f5f7';
    ctx.fillRect(320, 288, 704, 96);
    ctx.strokeStyle = '#c8d2dc';
    ctx.lineWidth = 3;
    ctx.strokeRect(324, 292, 696, 88);
    ctx.fillStyle = '#b6261e';
    ctx.font = '900 50px "STKaiti", "Kaiti SC", "Songti SC", serif';
    ctx.fillText('文 明    友 爱    勤 奋    求 真', 672, 338, 650);

    // 6. 蓝底白字「城站路 391 号」门牌（对照 verified/03）
    ctx.fillStyle = '#185ba0';
    ctx.fillRect(320, 384, 352, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(330, 394, 332, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('城站路 391 号', 496, 448, 300);

    // 7. 深棕荣誉铜牌（广西示范性普通高中，对照 verified/01）
    ctx.fillStyle = '#4e3422';
    ctx.fillRect(672, 384, 352, 128);
    ctx.strokeStyle = '#d4aa4c';
    ctx.lineWidth = 5;
    ctx.strokeRect(682, 394, 332, 108);
    ctx.fillStyle = '#f2d37a';
    ctx.font = '900 30px "STZhongsong", "Songti SC", serif';
    ctx.fillText('广西示范性普通高中', 848, 434, 310);
    ctx.font = '700 22px "Songti SC", serif';
    ctx.fillText('柳州铁一中学（1946）', 848, 476, 310);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}
