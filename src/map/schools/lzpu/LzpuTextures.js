import * as THREE from 'three';
import { getOrCreateCached } from '../../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州职业技术大学（社湾校区 · 社湾路 28 号）1:1 实景专属 CanvasTexture 贴图工厂
 * 严格对照 docs/references/schools/lzpu-a/verified/01–05 全部 5 张社湾实拍照片绘制（零系统 Emoji，严禁官塘元素）。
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
 * 1024×512 社湾校区实景标识总图集
 * Canvas y=0 在顶部（UV v=1.0），y=512 在底部（UV v=0.0）。
 */
export const LZPU_ATLAS_UV = Object.freeze({
  gymVert:    { u0: 0 / 1024,   u1: 160 / 1024,  v0: 1 - 512 / 512, v1: 1 - 0 / 512 },
  libFascia:  { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 128 / 512, v1: 1 - 0 / 512 },
  doorSign:   { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 256 / 512, v1: 1 - 128 / 512 },
  mottoStone: { u0: 160 / 1024, u1: 1024 / 1024, v0: 1 - 384 / 512, v1: 1 - 256 / 512 },
  libStone:   { u0: 160 / 1024, u1: 592 / 1024,  v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
  gateAddr:   { u0: 592 / 1024, u1: 1024 / 1024, v0: 1 - 512 / 512, v1: 1 - 384 / 512 },
});

/**
 * 1) 社湾路 28 号正大门「白色纹理大理石校名景墙」（对照 verified/01_shewan_main_gate_wall_bauhinia.jpg！）
 *    白灰大理石竖向云纹 + 居中浅灰石材条带 + 上下墨绿/深灰细镶边 + 立体大红行书「柳州职业技术大学」+ 左上蓝门牌「28号」
 */
export function getLzpuGateWallTexture() {
  return getOrCreateCached(TEX_CACHE, 'lzpuShewanGateWallTex', () => {
    const c = makeCanvas(1024, 384);
    if (!c) return makeFallbackTex(232, 234, 237);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(232, 234, 237);

    // 浅白大理石底色与柔和天然大理石云纹
    const bg = ctx.createLinearGradient(0, 0, 1024, 384);
    bg.addColorStop(0, '#eef0f2');
    bg.addColorStop(0.5, '#e5e8ec');
    bg.addColorStop(1, '#eaedf0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 384);

    ctx.strokeStyle = 'rgba(155, 165, 175, 0.24)';
    ctx.lineWidth = 3;
    for (let x = 36; x < 1024; x += 68) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 18, 120, x - 20, 250, x + 10, 384);
      ctx.stroke();
    }
    // 大理石干挂分缝细线
    ctx.strokeStyle = 'rgba(130, 140, 148, 0.28)';
    ctx.lineWidth = 1.5;
    for (let x = 128; x < 1024; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 384); ctx.stroke();
    }

    // 居中银灰横条带 + 上下墨绿/深青细镶边（verified/01 核心标志！）
    ctx.fillStyle = '#cfd5dc';
    ctx.fillRect(0, 118, 1024, 152);
    ctx.fillStyle = '#244038';
    ctx.fillRect(0, 112, 1024, 10);
    ctx.fillRect(0, 266, 1024, 10);

    // 左上角蓝色门牌小徽（社湾路 28 号，verified/01 景墙左上角实拍细节！）
    ctx.fillStyle = '#1b64ad';
    ctx.fillRect(18, 76, 78, 30);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('28号', 57, 92);

    // 立体大红色行书「柳州职业技术大学」（2024 升本新牌！）
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 104px "STKaiti", "Kaiti SC", "STXingkai", "Songti SC", serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#6e1414';
    ctx.strokeText('柳州职业技术大学', 515, 198, 940);

    const redGrad = ctx.createLinearGradient(0, 134, 0, 252);
    redGrad.addColorStop(0, '#ec322c');
    redGrad.addColorStop(0.55, '#c81e1c');
    redGrad.addColorStop(1, '#9b1514');
    ctx.fillStyle = redGrad;
    ctx.fillText('柳州职业技术大学', 512, 194, 940);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 2) 社湾校区实景标识总图集
 */
export function getLzpuSignageAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'lzpuShewanSignageAtlas', () => {
    const c = makeCanvas(1024, 512);
    if (!c) return makeFallbackTex(235, 236, 238);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(235, 236, 238);

    ctx.fillStyle = '#eff2f6';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. #14652 体育馆门厅浅灰分缝石板 + 竖排金色大字「体 育 馆」（对照 verified/03！）
    ctx.fillStyle = '#d4d6d8';
    ctx.fillRect(0, 0, 160, 512);
    ctx.strokeStyle = 'rgba(95, 100, 106, 0.35)';
    ctx.lineWidth = 1.5;
    for (let x = 40; x < 160; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    }
    for (let y = 32; y < 512; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(160, y); ctx.stroke();
    }
    ctx.font = '900 92px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    const gymChars = ['体', '育', '馆'];
    for (let i = 0; i < gymChars.length; i++) {
      const cy = 118 + i * 138;
      ctx.fillStyle = 'rgba(72, 54, 18, 0.50)';
      ctx.fillText(gymChars[i], 84, cy + 5);
      ctx.fillStyle = '#dfc154';
      ctx.fillText(gymChars[i], 80, cy);
    }

    // 2. #14691 图书馆楼额「图 书 馆」（浅白石材额枋，对照 verified/05！）
    ctx.fillStyle = '#eceff3';
    ctx.fillRect(160, 0, 864, 128);
    ctx.strokeStyle = '#c4ccd6';
    ctx.lineWidth = 3;
    ctx.strokeRect(164, 4, 856, 120);
    ctx.fillStyle = '#3c4652';
    ctx.font = '900 62px "STZhongsong", "STKaiti", "Songti SC", serif';
    ctx.fillText('图       书       馆', 592, 66, 760);

    // 3. #12334 A区行政教学楼互动正门牌匾（按 F 进入多媒体教室/广播站/天台）
    const gDoor = ctx.createLinearGradient(160, 128, 1024, 256);
    gDoor.addColorStop(0, '#183658');
    gDoor.addColorStop(0.5, '#25588a');
    gDoor.addColorStop(1, '#183658');
    ctx.fillStyle = gDoor;
    ctx.fillRect(160, 128, 864, 128);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(170, 138, 12, 108);
    ctx.fillRect(1002, 138, 12, 108);
    ctx.strokeStyle = '#7fc0f2';
    ctx.lineWidth = 3;
    ctx.strokeRect(190, 138, 804, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('柳州职业技术大学 · A区行政教学楼', 592, 174, 760);
    ctx.fillStyle = '#ccf73a';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 进入  |  多媒体教室 · 校园广播站 · 观景天台', 592, 220, 760);

    // 4. 校训景石（志当高，学当勤，能必强，技必精 — verified 校训！）
    const gMotto = ctx.createLinearGradient(160, 256, 1024, 384);
    gMotto.addColorStop(0, '#d2cbbd');
    gMotto.addColorStop(0.5, '#e0dace');
    gMotto.addColorStop(1, '#c9c1b2');
    ctx.fillStyle = gMotto;
    ctx.fillRect(160, 256, 864, 128);
    ctx.strokeStyle = '#9a221b';
    ctx.lineWidth = 4;
    ctx.strokeRect(172, 268, 840, 104);
    ctx.fillStyle = '#a81e18';
    ctx.font = '900 46px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('志当高 · 学当勤 · 能必强 · 技必精', 592, 310, 800);
    ctx.fillStyle = '#424a52';
    ctx.font = '700 22px "PingFang SC", "Songti SC", serif';
    ctx.fillText('柳州职业技术大学（社湾校区） · 始建 1972 · 2024 升格本科', 592, 354, 780);

    // 5. 图书馆门前黄腊景石「图书馆」（对照 verified/04 右下实拍！）
    const gWax = ctx.createLinearGradient(160, 384, 592, 512);
    gWax.addColorStop(0, '#d6b064');
    gWax.addColorStop(0.5, '#e4c27a');
    gWax.addColorStop(1, '#c49b4e');
    ctx.fillStyle = gWax;
    ctx.fillRect(160, 384, 432, 128);
    ctx.fillStyle = '#4e3418';
    ctx.font = '900 56px "STKaiti", "Kaiti SC", "STXingkai", serif';
    ctx.fillText('图  书  馆', 376, 448, 360);

    // 6. 蓝底门牌「社湾路 28 号 · 柳州职业技术大学」
    ctx.fillStyle = '#185ba0';
    ctx.fillRect(592, 384, 432, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(604, 396, 408, 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('社湾路 28 号', 808, 434, 360);
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('社湾校区 · 公办本科职业大学', 808, 476, 360);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}
