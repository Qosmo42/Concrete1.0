import * as THREE from 'three';
import { getOrCreateCached } from '../../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 广西科技大学（文昌校区）1:1 实景专属 CanvasTexture 图集工厂
 * - 零系统 Emoji，全部严格对照 docs/references/schools/gxust-wenchang/photos/ 实拍照片绘制；
 * - 兼容浏览器与 Node 无头审计环境（无 document 时安全降级为 DataTexture）。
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

function drawGxustCrest(ctx, cx, cy, r, ringColor = '#ffffff', bgColor = '#1b4f82') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = Math.max(2, r * 0.11);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.stroke();

  // 校徽内部抽象书卷与齿轮/山峰线条（纯几何，0 Emoji）
  ctx.fillStyle = ringColor;
  ctx.font = `900 ${Math.round(r * 0.62)}px "Songti SC", "STSong", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('科大', 0, -r * 0.04);
  ctx.font = `700 ${Math.round(r * 0.28)}px Arial, sans-serif`;
  ctx.fillText('1958', 0, r * 0.42);
  ctx.restore();
}

function drawStar(ctx, cx, cy, outerR, innerR, rotRad = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotRad + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * 1024×1024 广西科技大学（文昌校区）实景招牌与铭文总图集
 * 坐标系约定：Canvas 像素 y=0 位于顶部（对应 WebGL UV v=1.0），y=1024 对应 v=0.0。
 *
 * 精确分槽（供 UV 映射常量 GXUST_ATLAS_UV 直接引用）：
 * - westGateVert   : x [0, 192],    y [0, 704]     西大门右墩竖排古铜棕底鎏金「廣西科技大學」（照片 02）
 * - libWestVert    : x [192, 352],  y [0, 704]     图书馆西塔竖排金字「圖 書 館」（照片 07）
 * - southGateWall  : x [352, 1024], y [0, 176]     南大门粉米花岗岩纪念墙金字「廣西科技大學」（照片 03）
 * - libSouthSign   : x [352, 1024], y [176, 336]   图书馆南门黑玻璃门头「[校徽] 廣西科技大學圖書館」（照片 08）
 * - kejiaoRoofSign : x [352, 1024], y [336, 480]   科教中心楼顶大蓝字「[校徽] 廣西科技大學」（照片 03/04）
 * - doorSign       : x [352, 1024], y [480, 624]   第二教学楼互动正门牌匾（按 F 进入）
 * - thirdArchSign  : x [352, 1024], y [624, 704]   第三教学楼拱额题字「第三教学楼」（照片 10）
 * - mottoLeft      : x [0, 288],    y [704, 864]   西门广场左赤砂岩校训石「求真近道」（照片 09）
 * - mottoRight     : x [288, 576],  y [704, 864]   西门广场右赤砂岩校训石「明德致新」（照片 09）
 * - noticeboard    : x [576, 1024], y [704, 1024]  校园公告宣传栏
 * - stadiumSlogan  : x [0, 576],    y [864, 1024]  田径场东侧红底金字标语低墙（照片 12）
 */
export const GXUST_ATLAS_UV = Object.freeze({
  westGateVert:   { u0: 0 / 1024,   u1: 192 / 1024,  v0: 1 - 704 / 1024,  v1: 1 - 0 / 1024 },
  libWestVert:    { u0: 192 / 1024, u1: 352 / 1024,  v0: 1 - 704 / 1024,  v1: 1 - 0 / 1024 },
  southGateWall:  { u0: 352 / 1024, u1: 1024 / 1024, v0: 1 - 176 / 1024,  v1: 1 - 0 / 1024 },
  libSouthSign:   { u0: 352 / 1024, u1: 1024 / 1024, v0: 1 - 336 / 1024,  v1: 1 - 176 / 1024 },
  kejiaoRoofSign: { u0: 352 / 1024, u1: 1024 / 1024, v0: 1 - 480 / 1024,  v1: 1 - 336 / 1024 },
  doorSign:       { u0: 352 / 1024, u1: 1024 / 1024, v0: 1 - 624 / 1024,  v1: 1 - 480 / 1024 },
  thirdArchSign:  { u0: 352 / 1024, u1: 1024 / 1024, v0: 1 - 704 / 1024,  v1: 1 - 624 / 1024 },
  mottoLeft:      { u0: 0 / 1024,   u1: 288 / 1024,  v0: 1 - 864 / 1024,  v1: 1 - 704 / 1024 },
  mottoRight:     { u0: 288 / 1024, u1: 576 / 1024,  v0: 1 - 864 / 1024,  v1: 1 - 704 / 1024 },
  noticeboard:    { u0: 576 / 1024, u1: 1024 / 1024, v0: 1 - 1024 / 1024, v1: 1 - 704 / 1024 },
  stadiumSlogan:  { u0: 0 / 1024,   u1: 576 / 1024,  v0: 1 - 1024 / 1024, v1: 1 - 864 / 1024 },
});

export function getGxustSignageAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'gxustSignageAtlas', () => {
    const c = makeCanvas(1024, 1024);
    if (!c) return makeFallbackTex(94, 59, 36);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(94, 59, 36);

    ctx.fillStyle = '#f2f4f6';
    ctx.fillRect(0, 0, 1024, 1024);

    // -----------------------------------------------------------------------
    // 1. 西大门竖排深古铜棕底鎏金校名牌（照片 02: 廣 西 科 技 大 學）
    // -----------------------------------------------------------------------
    const gWest = ctx.createLinearGradient(0, 0, 192, 704);
    gWest.addColorStop(0, '#684127');
    gWest.addColorStop(0.5, '#593720');
    gWest.addColorStop(1, '#4b2d1a');
    ctx.fillStyle = gWest;
    ctx.fillRect(0, 0, 192, 704);
    ctx.strokeStyle = '#c9a050';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 172, 684);
    ctx.strokeStyle = 'rgba(255,234,175,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 152, 664);

    const westChars = ['廣', '西', '科', '技', '大', '學'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "STKaiti", "Kaiti SC", "STZhongsong", "Songti SC", serif';
    for (let i = 0; i < westChars.length; i++) {
      const cy = 78 + i * 108;
      ctx.fillStyle = 'rgba(30, 14, 5, 0.55)';
      ctx.fillText(westChars[i], 99, cy + 4);
      ctx.fillStyle = '#f4d176';
      ctx.fillText(westChars[i], 96, cy);
    }

    // -----------------------------------------------------------------------
    // 2. 图书馆西塔竖排金字「圖 書 館」（照片 07: 白瓷砖网底 + 金字）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#f1f3f5';
    ctx.fillRect(192, 0, 160, 704);
    ctx.strokeStyle = 'rgba(130, 140, 150, 0.24)';
    ctx.lineWidth = 1.5;
    for (let x = 192; x <= 352; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 704); ctx.stroke();
    }
    for (let y = 0; y <= 704; y += 32) {
      ctx.beginPath(); ctx.moveTo(192, y); ctx.lineTo(352, y); ctx.stroke();
    }
    const libChars = ['圖', '書', '館'];
    ctx.font = '900 86px "STKaiti", "Kaiti SC", "Songti SC", serif';
    for (let i = 0; i < libChars.length; i++) {
      const cy = 152 + i * 195;
      ctx.fillStyle = 'rgba(92, 74, 46, 0.35)';
      ctx.fillText(libChars[i], 275, cy + 4);
      ctx.fillStyle = '#caa254';
      ctx.fillText(libChars[i], 272, cy);
    }

    // -----------------------------------------------------------------------
    // 3. 南大门粉米花岗岩校名墙金字「廣 西 科 技 大 學」（严格对照 verified/gxust_03_south_gate_real.jpg）
    // -----------------------------------------------------------------------
    const gSouth = ctx.createLinearGradient(352, 0, 1024, 176);
    gSouth.addColorStop(0, '#d7b6a2');
    gSouth.addColorStop(0.5, '#cca994');
    gSouth.addColorStop(1, '#c19c87');
    ctx.fillStyle = gSouth;
    ctx.fillRect(352, 0, 672, 176);
    // 细花岗岩颗粒与板材自然拼缝（无虚构花哨金框）
    for (let i = 0; i < 240; i++) {
      const gx = 356 + ((i * 89) % 664);
      const gy = 4 + ((i * 53) % 168);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(90,62,48,0.12)' : 'rgba(255,245,235,0.18)';
      ctx.fillRect(gx, gy, 3, 2);
    }
    ctx.strokeStyle = 'rgba(110,80,62,0.18)';
    ctx.lineWidth = 2;
    for (let x = 352 + 112; x < 1024; x += 112) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 176); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.font = '900 84px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillStyle = 'rgba(72, 42, 12, 0.45)';
    ctx.fillText('廣  西  科  技  大  學', 691, 94, 620);
    ctx.fillStyle = '#e7bf4a';
    ctx.fillText('廣  西  科  技  大  學', 688, 90, 620);

    // -----------------------------------------------------------------------
    // 4. 图书馆南门黑玻璃门头（照片 08: [校徽] 廣西科技大學圖書館）
    // -----------------------------------------------------------------------
    const gLibS = ctx.createLinearGradient(352, 176, 1024, 336);
    gLibS.addColorStop(0, '#13202e');
    gLibS.addColorStop(0.5, '#1d2f44');
    gLibS.addColorStop(1, '#121d2a');
    ctx.fillStyle = gLibS;
    ctx.fillRect(352, 176, 672, 160);
    // 玻璃斜向高光
    ctx.fillStyle = 'rgba(160, 210, 245, 0.10)';
    ctx.beginPath();
    ctx.moveTo(420, 176); ctx.lineTo(540, 176); ctx.lineTo(470, 336); ctx.lineTo(352, 336);
    ctx.closePath(); ctx.fill();
    drawGxustCrest(ctx, 434, 256, 38, '#ffffff', '#1b4f82');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f7fbff';
    ctx.font = '900 50px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('廣西科技大學圖書館', 490, 242, 515);
    ctx.fillStyle = '#b9d6ec';
    ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Guangxi University of Science and Technology Library', 492, 294, 515);

    // -----------------------------------------------------------------------
    // 5. 科教中心楼顶蓝字大标牌（照片 03/04: [校徽] 廣西科技大學）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#143b68';
    ctx.fillRect(352, 336, 672, 144);
    ctx.strokeStyle = '#6db8f4';
    ctx.lineWidth = 4;
    ctx.strokeRect(360, 344, 656, 128);
    drawGxustCrest(ctx, 444, 408, 40, '#e8f6ff', '#2170bc');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8f6ff';
    ctx.font = '900 66px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.fillText('廣 西 科 技 大 學', 748, 396, 510);
    ctx.fillStyle = '#9cd3ff';
    ctx.font = '700 17px Arial, sans-serif';
    ctx.fillText('GUANGXI UNIVERSITY OF SCIENCE AND TECHNOLOGY', 748, 448, 510);

    // -----------------------------------------------------------------------
    // 6. 科教中心互动正门牌匾（按 F 进入教室/广播站/40m 开放天台）
    // -----------------------------------------------------------------------
    const gDoor = ctx.createLinearGradient(352, 480, 1024, 624);
    gDoor.addColorStop(0, '#142030');
    gDoor.addColorStop(0.5, '#1d446e');
    gDoor.addColorStop(1, '#142030');
    ctx.fillStyle = gDoor;
    ctx.fillRect(352, 480, 672, 144);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(360, 488, 12, 128);
    ctx.fillRect(1004, 488, 12, 128);
    ctx.strokeStyle = '#d4a448';
    ctx.lineWidth = 3;
    ctx.strokeRect(380, 488, 616, 128);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('广西科技大学 · 科教中心', 688, 532, 580);
    ctx.fillStyle = '#ccf73a';
    ctx.font = 'bold 23px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('按 F 进入  |  多媒体教室 · 广播站 · 40m 观景天台', 688, 584, 580);

    // -----------------------------------------------------------------------
    // 7. 第三教学楼拱额题字（照片 10: 暖沙米黄石底 + 金字「第三教学楼」）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#dfc6a6';
    ctx.fillRect(352, 624, 672, 80);
    ctx.strokeStyle = '#b49572';
    ctx.lineWidth = 3;
    ctx.strokeRect(358, 630, 660, 68);
    ctx.fillStyle = '#7e5520';
    ctx.font = '900 44px "STZhongsong", "Songti SC", serif';
    ctx.fillText('第 三 教 学 楼', 688, 666);

    // -----------------------------------------------------------------------
    // 8 & 9. 西门升旗广场双赤砂岩校训景石（照片 09: 求真近道 / 明德致新）
    // -----------------------------------------------------------------------
    const drawMottoRock = (x0, text) => {
      const gr = ctx.createLinearGradient(x0, 704, x0 + 288, 864);
      gr.addColorStop(0, '#c07052');
      gr.addColorStop(0.5, '#b26145');
      gr.addColorStop(1, '#9d5138');
      ctx.fillStyle = gr;
      ctx.fillRect(x0, 704, 288, 160);
      for (let i = 0; i < 80; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(65,24,12,0.18)' : 'rgba(255,220,195,0.16)';
        ctx.fillRect(x0 + ((i * 59) % 280), 708 + ((i * 37) % 152), 4, 3);
      }
      ctx.strokeStyle = 'rgba(255,228,175,0.32)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x0 + 12, 716, 264, 136);
      ctx.textAlign = 'center';
      ctx.font = '900 58px "STKaiti", "Kaiti SC", "Songti SC", serif';
      ctx.fillStyle = 'rgba(55, 18, 8, 0.55)';
      ctx.fillText(text, x0 + 146, 788);
      ctx.fillStyle = '#f6d67a';
      ctx.fillText(text, x0 + 144, 785);
    };
    drawMottoRock(0, '求真近道');
    drawMottoRock(288, '明德致新');

    // -----------------------------------------------------------------------
    // 10. 田径场东侧红底金字标语墙（照片 12）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#b9261d';
    ctx.fillRect(0, 864, 576, 160);
    ctx.fillStyle = '#e8ba46';
    ctx.fillRect(0, 864, 576, 10);
    ctx.fillRect(0, 1014, 576, 10);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fce184';
    ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('求真近道  明德致新', 288, 926);
    ctx.fillStyle = '#fff3cf';
    ctx.font = '700 24px "PingFang SC", sans-serif';
    ctx.fillText('广西科技大学 · 东环田径场  团结拼搏  青春无悔', 288, 978, 540);

    // -----------------------------------------------------------------------
    // 11. 校园宣传栏海报（x: 576..1024, y: 704..1024）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#f7f5ef';
    ctx.fillRect(576, 704, 448, 320);
    ctx.fillStyle = '#1b4776';
    ctx.fillRect(584, 712, 432, 54);
    ctx.fillStyle = '#d4a042';
    ctx.fillRect(584, 766, 432, 6);
    drawGxustCrest(ctx, 616, 739, 19, '#ffffff', '#225d9a');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('广西科技大学 · 文昌校区公告栏', 644, 740, 360);

    ctx.fillStyle = '#1d2938';
    ctx.font = 'bold 20px "PingFang SC", sans-serif';
    ctx.fillText('校训：求真近道，明德致新（始建 1958）', 600, 804);
    ctx.fillStyle = '#334155';
    ctx.font = '600 17px "PingFang SC", sans-serif';
    const notes = [
      '• 西大门 — 东环大道标志性波浪白石双墩',
      '• 鹿鸣湖 — 宗元桥 · 鹿鸣亭 · 图书馆白塔',
      '• 第二教学楼 — 按 F 进入多媒体教室与开放天台',
      '• 东环田径场 — 400m 塑胶跑道 · 10片篮球场',
      '• 宗元广场 — 科教中心大楼 · 蓝砖镜面水池',
    ];
    for (let i = 0; i < notes.length; i++) {
      ctx.fillText(notes[i], 600, 844 + i * 32, 405);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 共享五星红旗贴图（384×256）
 */
export function getGxustFlagTexture() {
  return getOrCreateCached(TEX_CACHE, 'gxustFlagTex', () => {
    const c = makeCanvas(384, 256);
    if (!c) return makeFallbackTex(218, 36, 26);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(218, 36, 26);

    const grad = ctx.createLinearGradient(0, 0, 384, 256);
    grad.addColorStop(0, '#df2a12');
    grad.addColorStop(0.55, '#ce210e');
    grad.addColorStop(1, '#b81a0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 384, 256);

    ctx.fillStyle = '#ffde00';
    drawStar(ctx, 64, 64, 31, 12, -Math.PI / 2);
    drawStar(ctx, 124, 28, 10, 4, -0.35);
    drawStar(ctx, 144, 52, 10, 4, 0.15);
    drawStar(ctx, 144, 84, 10, 4, 0.55);
    drawStar(ctx, 124, 108, 10, 4, 0.95);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

/**
 * 宗元广场镜面水池沉静青绿水砖贴图（对照 verified/gxust_05_reflecting_pool_real.jpg）
 */
export function getGxustPoolTileTexture() {
  return getOrCreateCached(TEX_CACHE, 'gxustPoolTileTex', () => {
    const c = makeCanvas(256, 256);
    if (!c) return makeFallbackTex(42, 74, 72);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(42, 74, 72);

    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#274345');
    grad.addColorStop(0.5, '#335558');
    grad.addColorStop(1, '#243c3e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const step = 32;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const d = ((x * 7 + y * 13) % 5) - 2;
        ctx.fillStyle = `rgb(${40 + d * 4}, ${74 + d * 5}, ${76 + d * 5})`;
        ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
      }
    }
    ctx.strokeStyle = 'rgba(138, 178, 176, 0.30)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 256; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 3);
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false });
  });
}

/**
 * 科教中心楼顶通透立体蓝字招牌（透明背景 alphaTest，无深色厚铁盒！对照 verified/gxust_03 & gxust_07）
 */
export function getKejiaoRoofSignTexture() {
  return getOrCreateCached(TEX_CACHE, 'gxustKejiaoRoofSignTex', () => {
    const c = makeCanvas(1024, 224);
    if (!c) return makeFallbackTex(36, 118, 202);
    const ctx = c.getContext('2d');
    if (!ctx) return makeFallbackTex(36, 118, 202);

    ctx.clearRect(0, 0, 1024, 224);

    // 标志性圆形蓝白校徽（无底板，直接悬立楼顶钢架！）
    drawGxustCrest(ctx, 132, 108, 72, '#ffffff', '#1d6ec2');

    // 亮蓝白边「廣西科技大學」大书法字（实拍照片 03/07 屋顶标志特征！）
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 116px "STKaiti", "Kaiti SC", "STZhongsong", serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#edf7ff';
    ctx.strokeText('廣 西 科 技 大 學', 236, 94, 760);
    ctx.fillStyle = '#1868be';
    ctx.fillText('廣 西 科 技 大 學', 236, 94, 760);

    // 下方纤细英文校名
    ctx.font = '700 24px "Helvetica Neue", Arial, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#edf7ff';
    ctx.strokeText('GUANGXI UNIVERSITY OF SCIENCE AND TECHNOLOGY', 240, 178, 752);
    ctx.fillStyle = '#1c6ec4';
    ctx.fillText('GUANGXI UNIVERSITY OF SCIENCE AND TECHNOLOGY', 240, 178, 752);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}
