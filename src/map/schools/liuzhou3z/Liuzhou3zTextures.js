import * as THREE from 'three';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州市第三中学（三中路 86 号）实景贴图与标牌图集（Liuzhou3zTextures.js）
 *
 * 严格对照 docs/references/schools/liuzhou-3z/verified/01–04 实拍照片生成：
 * - 西大门（三中路 86 号）浅暖灰花岗岩分缝门额 + 立体金色行书「柳 州 三 中」（verified/01–03）
 * - 左圆柱竖牌「柳州市第三中学」、右三阶文化石圆塔三列荣誉字样（广西示范性普通高中 / 广西首批星级特色高中 / 全国足球特色学校）
 * - 左侧文化石荣誉墙 4 块铜质竖匾、校训石「崇德·尚美·自信·立学」、第一教学楼正门铭牌与宣传栏
 * - 0 系统 Emoji，兼容浏览器与无 DOM 的 Node 审计环境。
 */

const TEX_CACHE = new Map();

function makeCanvas(w, h) {
  const surf = createScaledCanvas2D(w, h);
  return surf ? surf.canvas : null;
}

function createPlaceholderTexture(hex) {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 标牌图集 UV 区域表（1024×1024）
 */
export const LIUZHOU3Z_ATLAS_UV = {
  leftColumnPlaque: [0.02, 0.50, 0.16, 0.98], // 左圆柱「柳州市第三中学」竖牌
  towerTitle1: [0.18, 0.50, 0.32, 0.98],      // 广西示范性普通高中
  towerTitle2: [0.34, 0.50, 0.48, 0.98],      // 广西首批星级特色高中
  towerTitle3: [0.50, 0.50, 0.64, 0.98],      // 全国足球特色学校
  honorWall: [0.66, 0.50, 0.98, 0.98],        // 左侧石墙 4 块铜质荣誉牌
  doorPlaque: [0.02, 0.28, 0.52, 0.46],       // 第一教学楼互动入口铭牌
  mottoStone: [0.54, 0.28, 0.98, 0.46],       // 校训石 崇德·尚美·自信·立学
  noticeBoard: [0.02, 0.02, 0.98, 0.24],      // 紫荆花校园宣传栏
};

/**
 * 三中路 86 号正大门浅暖灰花岗岩门额 + 立体金色「柳 州 三 中」（verified/01–03）
 */
export function getLiuzhou3zGateBeamTexture() {
  if (TEX_CACHE.has('gateBeam')) return TEX_CACHE.get('gateBeam');
  const canvas = makeCanvas(1024, 320);
  if (!canvas) {
    const fb = createPlaceholderTexture(0xd8d2c7);
    TEX_CACHE.set('gateBeam', fb);
    return fb;
  }
  const ctx = canvas.getContext('2d');
  // 暖灰白干挂花岗岩门额底色
  const bg = ctx.createLinearGradient(0, 0, 0, 320);
  bg.addColorStop(0, '#e3ded5');
  bg.addColorStop(0.5, '#d9d3c8');
  bg.addColorStop(1, '#c9c2b6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 320);

  // 竖向与横向干挂石材分缝（严格还原 verified/02–03 板块接缝质感）
  ctx.strokeStyle = 'rgba(110, 104, 96, 0.34)';
  ctx.lineWidth = 3;
  for (let x = 64; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, 160);
  ctx.lineTo(1024, 160);
  ctx.stroke();

  // 石材细腻斑点
  for (let i = 0; i < 420; i++) {
    const x = (i * 151) % 1024;
    const y = (i * 89) % 320;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,245,0.16)' : 'rgba(92,86,78,0.10)';
    ctx.fillRect(x, y, 6, 4);
  }

  // 立体金色行书「柳  州  三  中」（宽字距，居中微偏右对应实拍比例）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 152px "STKaiti", "Kaiti SC", "KaiTi", "Songti SC", serif';
  const chars = ['柳', '州', '三', '中'];
  const xs = [180, 400, 625, 845];
  for (let i = 0; i < chars.length; i++) {
    // 浮雕侧投影
    ctx.fillStyle = 'rgba(74, 56, 22, 0.58)';
    ctx.fillText(chars[i], xs[i] + 5, 166 + 6);
    // 金属拉丝金色渐变
    const grad = ctx.createLinearGradient(0, 88, 0, 238);
    grad.addColorStop(0, '#fff2b0');
    grad.addColorStop(0.42, '#e2b640');
    grad.addColorStop(1, '#9d741a');
    ctx.fillStyle = grad;
    ctx.fillText(chars[i], xs[i], 164);
    ctx.strokeStyle = 'rgba(95, 68, 16, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeText(chars[i], xs[i], 164);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 });
  TEX_CACHE.set('gateBeam', tex);
  return tex;
}

/**
 * 校内全部竖牌/塔楼荣誉字/荣誉墙/校训石/宣传栏合集图集（1024×1024）
 */
export function getLiuzhou3zSignageAtlasTexture() {
  if (TEX_CACHE.has('signageAtlas')) return TEX_CACHE.get('signageAtlas');
  const canvas = makeCanvas(1024, 1024);
  if (!canvas) {
    const fb = createPlaceholderTexture(0xd8d2c7);
    TEX_CACHE.set('signageAtlas', fb);
    return fb;
  }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d8d2c7';
  ctx.fillRect(0, 0, 1024, 1024);

  const mapRect = ([u0, v0, u1, v1]) => ({
    x: Math.round(u0 * 1024),
    y: Math.round((1 - v1) * 1024),
    w: Math.round((u1 - u0) * 1024),
    h: Math.round((v1 - v0) * 1024),
  });

  // 1. 左圆柱黑金竖牌「柳州市第三中学」（verified/01–03）
  {
    const r = mapRect(LIUZHOU3Z_ATLAS_UV.leftColumnPlaque);
    ctx.fillStyle = '#dad4c6';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#9a7a32';
    ctx.lineWidth = 6;
    ctx.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
    const chars = Array.from('柳州市第三中学');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 48px "STKaiti", "KaiTi", "Songti SC", serif';
    const step = (r.h - 56) / chars.length;
    chars.forEach((ch, idx) => {
      const cy = r.y + 34 + step * (idx + 0.5);
      ctx.fillStyle = '#26231d';
      ctx.fillText(ch, r.x + r.w * 0.5, cy);
    });
  }

  // 2-4. 右侧三阶文化石圆柱塔楼竖排铜金字（verified/01）
  const drawTowerText = (uv, text) => {
    const r = mapRect(uv);
    // 毛面文化石块底纹
    ctx.fillStyle = '#bfb6a8';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    for (let row = 0; row < 20; row++) {
      const y = r.y + (row * r.h) / 20;
      ctx.fillStyle = row % 2 === 0 ? 'rgba(235,228,216,0.22)' : 'rgba(128,118,104,0.20)';
      ctx.fillRect(r.x, y, r.w, r.h / 20 - 2);
    }
    const chars = Array.from(text);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = Math.min(44, Math.floor((r.h - 40) / chars.length * 0.84));
    ctx.font = `bold ${fs}px "STKaiti", "KaiTi", "Songti SC", serif`;
    const step = (r.h - 36) / chars.length;
    chars.forEach((ch, idx) => {
      const cy = r.y + 20 + step * (idx + 0.5);
      ctx.fillStyle = 'rgba(30, 22, 12, 0.55)';
      ctx.fillText(ch, r.x + r.w * 0.5 + 2, cy + 2);
      ctx.fillStyle = '#c59d34';
      ctx.fillText(ch, r.x + r.w * 0.5, cy);
    });
  };
  drawTowerText(LIUZHOU3Z_ATLAS_UV.towerTitle1, '广西示范性普通高中');
  drawTowerText(LIUZHOU3Z_ATLAS_UV.towerTitle2, '广西首批星级特色高中');
  drawTowerText(LIUZHOU3Z_ATLAS_UV.towerTitle3, '全国足球特色学校');

  // 5. 左侧低矮文化石荣誉墙 4 块竖排铜金荣誉牌（verified/01）
  {
    const r = mapRect(LIUZHOU3Z_ATLAS_UV.honorWall);
    ctx.fillStyle = '#c4bbb0';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const honors = [
      '全国教育先进单位',
      '广西示范普通高中',
      '星级特色示范校',
      '柳州紫荆名校',
    ];
    const pw = (r.w - 40) / 4;
    honors.forEach((str, idx) => {
      const px = r.x + 8 + idx * (pw + 8);
      const py = r.y + 24;
      const ph = r.h - 48;
      const g = ctx.createLinearGradient(px, py, px + pw, py + ph);
      g.addColorStop(0, '#5a4626');
      g.addColorStop(0.5, '#7c6132');
      g.addColorStop(1, '#49371c');
      ctx.fillStyle = g;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#e5c165';
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 26px "STKaiti", "KaiTi", serif';
      ctx.fillStyle = '#f6dc88';
      const chars = Array.from(str);
      const step = (ph - 26) / chars.length;
      chars.forEach((ch, ci) => {
        ctx.fillText(ch, px + pw * 0.5, py + 15 + step * (ci + 0.5));
      });
    });
  }

  // 6. 第一教学楼互动入口铭牌
  {
    const r = mapRect(LIUZHOU3Z_ATLAS_UV.doorPlaque);
    const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    g.addColorStop(0, '#224c85');
    g.addColorStop(1, '#3b73b8');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#f0cc6c';
    ctx.lineWidth = 5;
    ctx.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('柳州三中 · 第一教学楼', r.x + r.w * 0.5, r.y + r.h * 0.38);
    ctx.font = '600 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f5dd95';
    ctx.fillText('按 F 进入多媒体教室 · 广播站 · 露天观景台', r.x + r.w * 0.5, r.y + r.h * 0.72);
  }

  // 7. 校训石「崇德 · 尚美 · 自信 · 立学」
  {
    const r = mapRect(LIUZHOU3Z_ATLAS_UV.mottoStone);
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, '#ded8cd');
    g.addColorStop(1, '#c6beb0');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(110, 102, 92, 0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px "STKaiti", "KaiTi", serif';
    ctx.fillStyle = '#9c2222';
    ctx.fillText('崇德 · 尚美 · 自信 · 立学', r.x + r.w * 0.5, r.y + r.h * 0.44);
    ctx.font = '600 20px "PingFang SC", sans-serif';
    ctx.fillStyle = '#4f463c';
    ctx.fillText('柳州市第三中学校训 · 始建于 1955 年', r.x + r.w * 0.5, r.y + r.h * 0.78);
  }

  // 8. 紫荆花校园宣传栏
  {
    const r = mapRect(LIUZHOU3Z_ATLAS_UV.noticeBoard);
    ctx.fillStyle = '#f7f5f0';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#366cb0';
    ctx.fillRect(r.x, r.y, r.w, 42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 24px "PingFang SC", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('柳州市第三中学 · 紫荆花校园宣传栏 · 广西首批星级特色高中', r.x + r.w * 0.5, r.y + 21);
    const cols = ['三中路紫荆花节', '示范高中光荣榜', '全国足球特色校', '体艺与学科竞赛'];
    const cw = (r.w - 50) / 4;
    cols.forEach((title, idx) => {
      const cx = r.x + 10 + idx * (cw + 10);
      const cy = r.y + 52;
      ctx.fillStyle = idx % 2 === 0 ? '#edf3fa' : '#f7eff4';
      ctx.fillRect(cx, cy, cw, r.h - 64);
      ctx.strokeStyle = '#c4cdd8';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, cw, r.h - 64);
      ctx.fillStyle = idx % 2 === 0 ? '#2b5ea0' : '#a83c72';
      ctx.font = 'bold 22px "PingFang SC", sans-serif';
      ctx.fillText(title, cx + cw * 0.5, cy + 32);
      ctx.fillStyle = '#606c7a';
      ctx.fillRect(cx + 18, cy + 62, cw - 36, 8);
      ctx.fillRect(cx + 18, cy + 82, cw - 52, 8);
      ctx.fillRect(cx + 18, cy + 102, cw - 28, 8);
      ctx.fillRect(cx + 18, cy + 122, cw - 60, 8);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 });
  TEX_CACHE.set('signageAtlas', tex);
  return tex;
}
