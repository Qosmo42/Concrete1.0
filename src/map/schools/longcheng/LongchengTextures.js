import * as THREE from 'three';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

/**
 * 柳州市龙城中学（本部 · 东台路 44 号）实景贴图与标牌图集（LongchengTextures.js）
 *
 * 严格对照 docs/references/schools/longcheng-ms/verified/01–04 实拍照片生成：
 * - 主大门朱红花岗岩斜墙立体金字「龙城中学」（verified/01）
 * - 主教学楼外廊三层红色标语、LED 欢迎屏、「主教学楼」黑字牌匾（verified/02）
 * - 西南教学楼山墙竖排红字「以人为本，全面提升教师素质，促进学生全面发展」（verified/03–04）
 * - 校训石「团结、诚实、勤奋、求实」、宣传栏与教学楼入口牌匾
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
 * u0, v0 为左下角，u1, v1 为右上角（Three.js UV 坐标系）
 */
export const LONGCHENG_ATLAS_UV = {
  sloganTop: [0.02, 0.88, 0.98, 0.98],        // 爱祖国 严守纪 讲文明 图进取
  sloganMid: [0.02, 0.76, 0.98, 0.86],        // 爱生 勤恳 钻研 善教
  sloganLow: [0.02, 0.64, 0.98, 0.74],        // 尊师 刻苦 踏实 创新
  ledBanner: [0.02, 0.52, 0.98, 0.62],        // 底层架空层红色 LED 滚动屏
  mainBuildingSign: [0.02, 0.39, 0.44, 0.50], // 主教学楼 黑字牌匾
  doorPlaque: [0.46, 0.39, 0.98, 0.50],       // 教学楼互动入口铭牌
  philosophyGable: [0.02, 0.02, 0.44, 0.37],  // 山墙竖排办学理念红字
  mottoStone: [0.46, 0.20, 0.98, 0.37],       // 校训石 团结·诚实·勤奋·求实
  noticeBoard: [0.46, 0.02, 0.98, 0.18],      // 校园宣传栏
};

/**
 * 东台路 44 号正大门朱红石材斜墙金字「龙城中学」（verified/01）
 */
export function getLongchengGateSignTexture() {
  if (TEX_CACHE.has('gateSign')) return TEX_CACHE.get('gateSign');
  const canvas = makeCanvas(1024, 384);
  if (!canvas) {
    const fb = createPlaceholderTexture(0xc42828);
    TEX_CACHE.set('gateSign', fb);
    return fb;
  }
  const ctx = canvas.getContext('2d');
  // 暖阳朱红抛光花岗岩底色
  const bg = ctx.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0, '#cf302e');
  bg.addColorStop(0.5, '#c22626');
  bg.addColorStop(1, '#a91e20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 384);

  // 细腻花岗岩矿物微粒
  for (let i = 0; i < 480; i++) {
    const x = (i * 173) % 1024;
    const y = (i * 97) % 384;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,215,195,0.08)' : 'rgba(65,10,12,0.10)';
    ctx.fillRect(x, y, 5, 3);
  }

  // 细金内框线
  ctx.strokeStyle = 'rgba(246, 212, 114, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 988, 348);

  // 立体金色行书「龙 城 中 学」
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = ['龙', '城', '中', '学'];
  const xs = [190, 405, 620, 835];
  ctx.font = 'bold 164px "STKaiti", "Kaiti SC", "KaiTi", "Songti SC", "PingFang SC", serif';
  for (let i = 0; i < chars.length; i++) {
    // 金属浮雕暗影
    ctx.fillStyle = 'rgba(72, 16, 12, 0.65)';
    ctx.fillText(chars[i], xs[i] + 5, 198 + 6);
    // 高光金字
    const grad = ctx.createLinearGradient(0, 115, 0, 275);
    grad.addColorStop(0, '#fff4bf');
    grad.addColorStop(0.45, '#f4cd58');
    grad.addColorStop(1, '#c99322');
    ctx.fillStyle = grad;
    ctx.fillText(chars[i], xs[i], 196);
    ctx.strokeStyle = 'rgba(130, 82, 12, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeText(chars[i], xs[i], 196);
  }

  // 底部极细建校年份小字
  ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = 'rgba(255, 232, 168, 0.82)';
  ctx.fillText('LIUZHOU LONGCHENG MIDDLE SCHOOL · EST. 1935', 512, 326);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 });
  TEX_CACHE.set('gateSign', tex);
  return tex;
}

/**
 * 校内全部实拍标牌/标语/山墙理念字/校训石合集图集（1024×1024）
 */
export function getLongchengSignageAtlasTexture() {
  if (TEX_CACHE.has('signageAtlas')) return TEX_CACHE.get('signageAtlas');
  const canvas = makeCanvas(1024, 1024);
  if (!canvas) {
    const fb = createPlaceholderTexture(0xf2f4f7);
    TEX_CACHE.set('signageAtlas', fb);
    return fb;
  }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 0, 1024, 1024);

  const mapRect = ([u0, v0, u1, v1]) => ({
    x: Math.round(u0 * 1024),
    y: Math.round((1 - v1) * 1024),
    w: Math.round((u1 - u0) * 1024),
    h: Math.round((v1 - v0) * 1024),
  });

  // 1-3: 主教学楼外廊三道红色标语（verified/02）
  const drawSloganStrip = (uv, phrases) => {
    const r = mapRect(uv);
    ctx.fillStyle = '#f4f6f9';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    // 细白瓷砖格缝
    ctx.strokeStyle = 'rgba(180, 188, 198, 0.30)';
    ctx.lineWidth = 1;
    for (let gx = r.x; gx <= r.x + r.w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, r.y);
      ctx.lineTo(gx, r.y + r.h);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px "STKaiti", "KaiTi", "PingFang SC", serif';
    const step = r.w / phrases.length;
    phrases.forEach((txt, idx) => {
      const cx = r.x + step * (idx + 0.5);
      const cy = r.y + r.h * 0.52;
      ctx.fillStyle = 'rgba(90, 16, 16, 0.22)';
      ctx.fillText(txt, cx + 2, cy + 2);
      ctx.fillStyle = '#b42222';
      ctx.fillText(txt, cx, cy);
    });
  };

  drawSloganStrip(LONGCHENG_ATLAS_UV.sloganTop, ['爱 祖 国', '严 守 纪', '讲 文 明', '图 进 取']);
  drawSloganStrip(LONGCHENG_ATLAS_UV.sloganMid, ['爱 生', '勤 恳', '钻 研', '善 教']);
  drawSloganStrip(LONGCHENG_ATLAS_UV.sloganLow, ['尊 师', '刻 苦', '踏 实', '创 新']);

  // 4: 架空层红色 LED 电子屏（verified/02）
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.ledBanner);
    ctx.fillStyle = '#1b1d21';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#3a3f47';
    ctx.lineWidth = 4;
    ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ff4338';
    ctx.fillText('柳州市龙城中学 · 团结 诚实 勤奋 求实 · 欢迎来到主教学楼', r.x + r.w * 0.5, r.y + r.h * 0.52);
  }

  // 5: 左翼二层「主教学楼」黑字白底牌匾（verified/02）
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.mainBuildingSign);
    ctx.fillStyle = '#f3f5f8';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#c8ced6';
    ctx.lineWidth = 3;
    ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px "STKaiti", "KaiTi", "Songti SC", serif';
    ctx.fillStyle = '#242930';
    ctx.fillText('主 教 学 楼', r.x + r.w * 0.5, r.y + r.h * 0.52);
  }

  // 6: 教学楼一层互动正门铭牌
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.doorPlaque);
    const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    g.addColorStop(0, '#9e2124');
    g.addColorStop(1, '#c63230');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#f2cf70';
    ctx.lineWidth = 5;
    ctx.strokeRect(r.x + 5, r.y + 5, r.w - 10, r.h - 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fff5d1';
    ctx.fillText('龙城中学 · 主教学楼', r.x + r.w * 0.5, r.y + r.h * 0.38);
    ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f6df9b';
    ctx.fillText('按 F 进入多媒体教室 · 广播站 · 露天观景台', r.x + r.w * 0.5, r.y + r.h * 0.72);
  }

  // 7: 西南教学楼高大山墙竖排红色办学理念字（verified/03 & 04）
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.philosophyGable);
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    // 竖排四列，自右向左（严格还原实拍排版）
    const cols = [
      '以人为本，',
      '全面提升教师素质，',
      '促进学生全面',
      '发展。',
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "STKaiti", "KaiTi", "Songti SC", serif';
    const colXs = [r.x + r.w * 0.78, r.x + r.w * 0.58, r.x + r.w * 0.38, r.x + r.w * 0.18];
    const startYs = [r.y + 110, r.y + 58, r.y + 72, r.y + 108];
    cols.forEach((colStr, ci) => {
      const chars = Array.from(colStr);
      chars.forEach((ch, ri) => {
        const py = startYs[ci] + ri * 36;
        ctx.fillStyle = 'rgba(95, 20, 20, 0.18)';
        ctx.fillText(ch, colXs[ci] + 1.5, py + 1.5);
        ctx.fillStyle = '#b12828';
        ctx.fillText(ch, colXs[ci], py);
      });
    });
  }

  // 8: 校训石牌面
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.mottoStone);
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, '#dad3c6');
    g.addColorStop(1, '#c3b9a8');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(130, 118, 102, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 50px "STKaiti", "KaiTi", "Songti SC", serif';
    ctx.fillStyle = '#aa2020';
    ctx.fillText('团结 · 诚实 · 勤奋 · 求实', r.x + r.w * 0.5, r.y + r.h * 0.44);
    ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#5c4b3c';
    ctx.fillText('柳州市龙城中学校训 · 始建于 1935 年', r.x + r.w * 0.5, r.y + r.h * 0.78);
  }

  // 9: 校园宣传栏（4 格风采）
  {
    const r = mapRect(LONGCHENG_ATLAS_UV.noticeBoard);
    ctx.fillStyle = '#f8f6f0';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#b82c2c';
    ctx.fillRect(r.x, r.y, r.w, 34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px "PingFang SC", sans-serif';
    ctx.fillStyle = '#fff5d4';
    ctx.fillText('龙城中学校园宣传栏 · 东门文脉 · 青春风采', r.x + r.w * 0.5, r.y + 17);
    const cards = ['名师风采', '光荣榜', '社团活动', '东台记忆'];
    const cw = (r.w - 30) / 4;
    cards.forEach((title, idx) => {
      const cx = r.x + 6 + idx * (cw + 6);
      const cy = r.y + 42;
      ctx.fillStyle = idx % 2 === 0 ? '#eef2f7' : '#f7efe8';
      ctx.fillRect(cx, cy, cw, r.h - 50);
      ctx.strokeStyle = '#c6ccd4';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, cw, r.h - 50);
      ctx.fillStyle = '#b82c2c';
      ctx.font = 'bold 18px "PingFang SC", sans-serif';
      ctx.fillText(title, cx + cw * 0.5, cy + 24);
      ctx.fillStyle = '#5c6670';
      ctx.fillRect(cx + 12, cy + 44, cw - 24, 6);
      ctx.fillRect(cx + 12, cy + 58, cw - 34, 6);
      ctx.fillRect(cx + 12, cy + 72, cw - 20, 6);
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
