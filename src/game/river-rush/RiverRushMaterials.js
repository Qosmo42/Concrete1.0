import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeMetalMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import { PALETTE } from './RiverRushConfig.js';

/**
 * 《男生女生向前冲 × 百里柳江水上超级冲关》专属赛璐璐材质与程序化纹理库 (v3)
 *
 * 彻底修复旧版“材质串桶”问题：
 *   1. pvcGlossMat     — 饱满高光 PVC 充气气囊（柔和圆润热合缝 + 湿润赛璐璐高光）
 *   2. rubberDeckMat   — 清爽运动防滑 EVA 橡胶垫（细密软圆点，绝无生硬铁皮花纹）
 *   3. steelTrussMat   — 工业镀锌金属桁架与塔体
 *   4. porcelainBowlMat— 巨型柳州螺蛳粉青花瓷碗 & 红油汤面程序化贴图
 *   5. hydroWaterfallMat — 多层流动瀑布泡沫 GLSL Shader（用于 Stage 4 水滑梯 + Stage 5 终极瀑布英雄墙）
 *   6. searchlightConeMat — 低矮柔和赛事/拍钟庆祝舞台光束（平时完全关闭，开赛与夺冠短时亮起）
 */

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  } catch {
    return null;
  }
}

function makeFallbackTexture(rgba = [235, 240, 248, 255]) {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 1. 饱满高光 PVC 充气气囊贴图 (512x512)
// ---------------------------------------------------------------------------
function createPvcInflatableTextures() {
  const albedoCanvas = makeCanvas(512, 512);
  const bumpCanvas = makeCanvas(512, 512);
  if (!albedoCanvas || !bumpCanvas) {
    return {
      albedo: makeFallbackTexture([248, 251, 255, 255]),
      bump: makeFallbackTexture([128, 128, 128, 255]),
    };
  }
  const actx = albedoCanvas.getContext('2d');
  const bctx = bumpCanvas.getContext('2d');

  actx.fillStyle = '#fcfdff';
  actx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#b4b4b4';
  bctx.fillRect(0, 0, 512, 512);

  // 6 条宽大饱满充气枕状弧面（减少细碎条纹感，强化饱满充气 Q 弹体量）
  const ribs = 6;
  const step = 512 / ribs;
  for (let i = 0; i < ribs; i++) {
    const y0 = i * step;
    const ag = actx.createLinearGradient(0, y0, 0, y0 + step);
    ag.addColorStop(0.0, '#e3edf8');
    ag.addColorStop(0.16, '#ffffff');
    ag.addColorStop(0.50, '#f9fbff');
    ag.addColorStop(0.84, '#f1f6fc');
    ag.addColorStop(1.0, '#dde7f4');
    actx.fillStyle = ag;
    actx.fillRect(0, y0, 512, step);

    actx.fillStyle = 'rgba(71,85,105,0.16)';
    actx.fillRect(0, y0, 512, 2);

    const bg = bctx.createLinearGradient(0, y0, 0, y0 + step);
    bg.addColorStop(0.0, '#3a3a3a');
    bg.addColorStop(0.20, '#e2e2e2');
    bg.addColorStop(0.50, '#ffffff');
    bg.addColorStop(0.80, '#e2e2e2');
    bg.addColorStop(1.0, '#3a3a3a');
    bctx.fillStyle = bg;
    bctx.fillRect(0, y0, 512, step);
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(1.5, 1.5);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.5, 1.5);
  bump.needsUpdate = true;

  return { albedo, bump };
}

// ---------------------------------------------------------------------------
// 2. 清爽水上乐园运动防滑 EVA 橡胶地垫贴图 (256x256)
// ---------------------------------------------------------------------------
function createSportEvaDeckTexture() {
  const c = makeCanvas(256, 256);
  if (!c) return makeFallbackTexture([235, 242, 250, 255]);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f3f7fc';
  ctx.fillRect(0, 0, 256, 256);

  // 柔和运动地胶分格线
  ctx.strokeStyle = 'rgba(100,116,139,0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 252);

  // 细密柔和的防滑小圆点（完全告别生硬铁皮感）
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(x - 1, y - 1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(148,163,184,0.22)';
      ctx.beginPath();
      ctx.arc(x + 1, y + 1, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 3. 巨型柳州螺蛳粉大碗汤面贴图 (512x512 极坐标旋涡红油高汤 + 米粉 + 青花碗边)
// ---------------------------------------------------------------------------
function createLuosifenBowlTopTexture() {
  const c = makeCanvas(512, 512);
  if (!c) return makeFallbackTexture([249, 115, 22, 255]);
  const ctx = c.getContext('2d');

  // 陶瓷碗口白底
  ctx.fillStyle = '#fefce8';
  ctx.fillRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;

  // 浓郁红油螺蛳高汤底色
  const broth = ctx.createRadialGradient(cx, cy, 24, cx, cy, 232);
  broth.addColorStop(0.0, '#fb923c');
  broth.addColorStop(0.55, '#ea580c');
  broth.addColorStop(0.88, '#dc2626');
  broth.addColorStop(1.0, '#991b1b');
  ctx.fillStyle = broth;
  ctx.beginPath();
  ctx.arc(cx, cy, 236, 0, Math.PI * 2);
  ctx.fill();

  // 漩涡米粉曲线（强化旋转速度读图！）
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm++) {
    const a0 = (arm / 6) * Math.PI * 2;
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(255,247,237,0.88)' : 'rgba(254,240,138,0.82)';
    ctx.lineWidth = arm % 2 === 0 ? 13 : 9;
    ctx.beginPath();
    for (let s = 0; s <= 32; s++) {
      const u = s / 32;
      const r = 34 + u * 182;
      const a = a0 + u * 2.15;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 葱花绿点 + 红油亮珠 + 金黄花生米
  for (let i = 0; i < 48; i++) {
    const a = i * 2.39996;
    const r = 42 + ((i * 37) % 175);
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i % 3 === 0) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (i % 3 === 1) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.ellipse(px, py, 9, 5.5, a, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 外圈经典蓝白青花碗沿 + 醒目箭头引导
  ctx.strokeStyle = '#fefce8';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(cx, cy, 240, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  // 中央螺蛳粉大碗金色轴心徽章
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('嗦', cx, cy + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 4. 逆浪加速跑步机履带贴图 (512x256, UV X 滚动)
// ---------------------------------------------------------------------------
function createRunwayBeltTexture() {
  const c = makeCanvas(512, 256);
  if (!c) return makeFallbackTexture([30, 41, 59, 255]);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#182438';
  ctx.fillRect(0, 0, 512, 256);

  // 运动橡胶横棱
  for (let x = 0; x < 512; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? '#23334d' : '#141e2e';
    ctx.fillRect(x, 0, 7, 256);
  }

  // 两侧高亮活力紫荆粉/柠檬黄跑道边线
  ctx.fillStyle = '#ffd426';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 240, 512, 16);
  ctx.fillStyle = '#111827';
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 0, 14, 16);
    ctx.fillRect(x + 16, 240, 14, 16);
  }

  // 中央海浪逆向珊瑚红双箭头
  for (let x = 36; x < 512; x += 128) {
    ctx.strokeStyle = '#ff4757';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 48, 48);
    ctx.lineTo(x, 128);
    ctx.lineTo(x + 48, 208);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x + 78, 72);
    ctx.lineTo(x + 38, 128);
    ctx.lineTo(x + 78, 184);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 5. 爆辣糖果湿滑大滚筒贴图 (512x256，中央嵌入醒目五菱青柠防滑环)
// ---------------------------------------------------------------------------
function createCandyRollerTexture() {
  const c = makeCanvas(512, 256);
  if (!c) return makeFallbackTexture([255, 71, 87, 255]);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#fff5f7';
  ctx.fillRect(0, 0, 512, 256);

  const stripeW = 64;
  for (let i = -8; i < 16; i++) {
    const x0 = i * stripeW;
    ctx.fillStyle = i % 2 === 0 ? '#ff385c' : '#fff8f0';
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + stripeW, 0);
    ctx.lineTo(x0 + stripeW + 170, 256);
    ctx.lineTo(x0 + 170, 256);
    ctx.closePath();
    ctx.fill();

    if (i % 2 === 0) {
      ctx.strokeStyle = '#ffd426';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x0 + stripeW, 0);
      ctx.lineTo(x0 + stripeW + 170, 256);
      ctx.stroke();
    }
  }

  // 中央醒目五菱青柠防滑握把环（V 中段）
  const yTop = 96;
  const bandH = 64;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, yTop - 6, 512, bandH + 12);
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(0, yTop, 512, bandH);
  ctx.fillStyle = 'rgba(15,23,42,0.34)';
  for (let x = 8; x < 512; x += 26) {
    ctx.fillRect(x, yTop + 10, 12, 16);
    ctx.fillRect(x + 13, yTop + 38, 12, 16);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 6. 综艺主舞台招牌 & 警示横幅图集 (1024x512)
// ---------------------------------------------------------------------------
export const ATLAS_UV = Object.freeze({
  hazard: Object.freeze([0.01, 0.51, 0.49, 0.99]),
  title: Object.freeze([0.51, 0.51, 0.99, 0.99]),
  slideHint: Object.freeze([0.01, 0.01, 0.49, 0.49]),
  sponsor: Object.freeze([0.51, 0.01, 0.99, 0.49]),
});

function createHazardAndSponsorAtlas() {
  const c = makeCanvas(1024, 512);
  if (!c) return makeFallbackTexture([250, 204, 21, 255]);
  const ctx = c.getContext('2d');

  // TL: 工业黑黄警示斜纹
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#111827';
  for (let x = -256; x < 768; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 288, 256);
    ctx.lineTo(x + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // TR: 男生女生向前冲 · 百里柳江水上超级冲关
  ctx.save();
  ctx.beginPath();
  ctx.rect(512, 0, 512, 256);
  ctx.clip();
  const g1 = ctx.createLinearGradient(512, 0, 1024, 256);
  g1.addColorStop(0, '#0ea5e9');
  g1.addColorStop(0.5, '#ec4899');
  g1.addColorStop(1, '#f97316');
  ctx.fillStyle = g1;
  ctx.fillRect(512, 0, 512, 256);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 10;
  ctx.strokeRect(522, 10, 492, 236);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('男生女生向前冲', 768, 96);
  ctx.fillStyle = '#ccf73a';
  ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('百里柳江水上嘉年华 · 赢双门大冰箱', 768, 174);
  ctx.restore();

  // BL: 低头滑铲 C
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 256, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 256, 512, 256);
  ctx.fillStyle = '#111827';
  ctx.fillRect(14, 270, 484, 228);
  ctx.strokeStyle = '#ff4757';
  ctx.lineWidth = 8;
  ctx.strokeRect(24, 280, 464, 208);
  ctx.fillStyle = '#ccf73a';
  ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('低头滑铲 C', 256, 366);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('▼ SLIDE UNDER ▼', 256, 444);
  ctx.restore();

  // BR: 柳州主题综艺横幅
  ctx.save();
  ctx.beginPath();
  ctx.rect(512, 256, 512, 256);
  ctx.clip();
  const g2 = ctx.createLinearGradient(512, 256, 1024, 512);
  g2.addColorStop(0, '#0f172a');
  g2.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = g2;
  ctx.fillRect(512, 256, 512, 256);
  ctx.strokeStyle = '#ccf73a';
  ctx.lineWidth = 8;
  ctx.strokeRect(522, 266, 492, 236);
  ctx.fillStyle = '#ffd426';
  ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('风情港水上大舞台 · 全民搬冰箱', 768, 344);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('单人狂飙 · 好友同场开冲', 768, 424);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 7. 事件驱动超大点阵直播 LED 屏 (768x192)
// ---------------------------------------------------------------------------
let activeRiverRushMaterials = null;

export function getActiveRiverRushMaterials() {
  return activeRiverRushMaterials;
}

export function setRiverRushIdleSponsorBanner(banner = null) {
  return activeRiverRushMaterials?.setIdleSponsorBanner?.(banner) ?? false;
}

function createLiveLedDotMatrix() {
  const c = makeCanvas(768, 192);
  if (!c) {
    return {
      tex: makeFallbackTexture([16, 24, 40, 255]),
      canvas: null,
      updateLedScreen: () => {},
      setIdleSponsorBanner: () => false,
      renderIdleSponsorNow: () => false,
    };
  }
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  let lastKey = '';
  let idleSponsorBanner = null;
  let lastCall = {
    line1: '男生女生向前冲 · LIVE',
    line2: '踩发光集结圈开冲 · 单人/好友同场赢双门大冰箱',
    accent: '#ccf73a',
    isIdle: true,
  };

  function drawStandardLed(line1, line2, accent, badgeText = 'LIVE', badgeColor = '#ef4444') {
    const bg = ctx.createLinearGradient(0, 0, 768, 192);
    bg.addColorStop(0, '#091024');
    bg.addColorStop(0.5, '#121d3a');
    bg.addColorStop(1, '#0b1429');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 768, 192);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 756, 180);

    // 左侧台标 / 冠名标
    ctx.fillStyle = badgeColor;
    ctx.fillRect(24, 24, 92, 38);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(badgeText).slice(0, 6), 70, 44);

    // 主大标题
    ctx.fillStyle = accent;
    ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(line1).slice(0, 18), 416, 72);

    // 副标题 / 实时战况播报
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(String(line2).slice(0, 28), 384, 142);

    // 柔和点阵网纹
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < 192; y += 6) ctx.fillRect(0, y, 768, 1);

    tex.needsUpdate = true;
  }

  function renderIdleSponsorNow() {
    if (!lastCall.isIdle || !idleSponsorBanner) return false;
    if (typeof idleSponsorBanner === 'function') {
      ctx.save();
      try {
        idleSponsorBanner(ctx, 768, 192);
      } catch (err) {
        console.warn('[RiverRushMaterials] idleSponsorBanner draw error:', err);
      }
      ctx.restore();
      tex.needsUpdate = true;
      return true;
    }
    if (typeof idleSponsorBanner === 'object') {
      if (typeof idleSponsorBanner.draw === 'function') {
        ctx.save();
        try {
          idleSponsorBanner.draw(ctx, 768, 192);
        } catch (err) {
          console.warn('[RiverRushMaterials] idleSponsorBanner.draw error:', err);
        }
        ctx.restore();
        tex.needsUpdate = true;
        return true;
      }
      drawStandardLed(
        idleSponsorBanner.headline || idleSponsorBanner.title || '柳江水上竞速冠名展播',
        idleSponsorBanner.subtitle || '踩发光集结圈开冲 · 赢 1802 双门大冰箱',
        idleSponsorBanner.accent || idleSponsorBanner.accentColor || '#ccf73a',
        idleSponsorBanner.badge || '冠名',
        idleSponsorBanner.badgeColor || '#00b894'
      );
      return true;
    }
    return false;
  }

  function updateLedScreen(
    line1 = '男生女生向前冲 · LIVE',
    line2 = '踩发光集结圈开冲 · 单人/好友同场赢双门大冰箱',
    accent = '#ccf73a',
    opts = null
  ) {
    const isIdle =
      opts && typeof opts.isIdle === 'boolean'
        ? opts.isIdle
        : line1 === '男生女生向前冲 · 开放游乐场' ||
          (line1 === '男生女生向前冲 · LIVE' && line2 === '踩发光集结圈开冲 · 单人/好友同场赢双门大冰箱');

    lastCall = { line1, line2, accent, isIdle };

    if (isIdle && idleSponsorBanner) {
      lastKey = '__IDLE_SPONSOR__';
      renderIdleSponsorNow();
      return;
    }

    const key = `${line1}|${line2}|${accent}`;
    if (key === lastKey) return;
    lastKey = key;
    drawStandardLed(line1, line2, accent);
  }

  function setIdleSponsorBanner(banner = null) {
    idleSponsorBanner = banner || null;
    lastKey = '';
    if (lastCall.isIdle) {
      if (idleSponsorBanner) {
        renderIdleSponsorNow();
      } else {
        drawStandardLed(lastCall.line1, lastCall.line2, lastCall.accent);
      }
    }
    return true;
  }

  updateLedScreen();
  return { tex, canvas: c, updateLedScreen, setIdleSponsorBanner, renderIdleSponsorNow };
}

// ---------------------------------------------------------------------------
// 8. 多层流动瀑布泡沫 GLSL Shader（Stage 4 水上过山车 & Stage 5 终极瀑布英雄墙）
// ---------------------------------------------------------------------------
function createHydroWaterfallMaterial() {
  const uTime = { value: 0.0 };
  const uAlpha = { value: 0.86 };
  const uSurge = { value: 1.0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime, uAlpha, uSurge },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uSurge;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        if (uAlpha <= 0.02) discard;
        // 双层错速奔涌白浪条纹（沿 vUv.y 高速倾泻）
        float speed = mix(1.4, 3.8, uSurge);
        vec2 uv1 = vec2(vUv.x * 7.5, vUv.y * 3.5 + uTime * speed);
        vec2 uv2 = vec2(vUv.x * 13.0 + 1.7, vUv.y * 6.0 + uTime * (speed * 1.45));
        float n1 = noise(uv1);
        float n2 = noise(uv2);
        float streak = smoothstep(0.42, 0.85, n1 * 0.65 + n2 * 0.45);
        float crest = smoothstep(0.68, 0.94, n1 * 0.5 + n2 * 0.65);

        // 边缘柔和羽化 + 顶部/底部泡沫加厚
        float edgeX = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float capFoam = smoothstep(0.18, 0.0, vUv.y) + smoothstep(0.84, 1.0, vUv.y);
        vec3 waterCol = mix(vec3(0.10, 0.68, 0.96), vec3(0.58, 0.92, 1.0), streak);
        vec3 finalCol = mix(waterCol, vec3(1.0, 1.0, 1.0), clamp(crest * 0.88 + capFoam * 0.55, 0.0, 1.0));
        float a = clamp((0.36 + streak * 0.42 + crest * 0.32 + capFoam * 0.25) * edgeX * uAlpha, 0.0, 0.94);
        if (a <= 0.02) discard;
        gl_FragColor = vec4(finalCol, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

// ---------------------------------------------------------------------------
// 9. HDR 霓虹跑马灯 ShaderMaterial (toneMapped: false 驱动 Bloom)
// ---------------------------------------------------------------------------
function createHdrChaseLedMaterial(materialLib) {
  const uTime = { value: 0.0 };
  const uNightGlow = { value: 0.0 };
  const uShowIntensity = { value: 0.0 };
  const uClayMix = { value: materialLib?.mode === 'clay' ? 1.0 : 0.0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime, uNightGlow, uShowIntensity, uClayMix },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      void main() {
        vColor = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightGlow;
      uniform float uShowIntensity;
      uniform float uClayMix;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      void main() {
        if (uClayMix > 0.5) {
          gl_FragColor = vec4(0.92, 0.90, 0.86, 1.0);
          return;
        }
        float wave = 0.52 + 0.48 * sin(vWorldPos.x * 0.42 + vWorldPos.z * 0.28 - uTime * 5.2);
        float pulse = smoothstep(0.28, 0.98, wave);
        float nightBoost = mix(1.26, 1.72, uShowIntensity);
        float dayBoost = mix(0.95, nightBoost, uNightGlow);
        vec3 col = vColor * mix(0.76, 1.14, pulse) * dayBoost;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

// ---------------------------------------------------------------------------
// 10. 赛事/拍钟庆祝低矮柔和舞台光束 ShaderMaterial（平时彻底关闭，绝不抢占江面夜景！）
// ---------------------------------------------------------------------------
function createSearchlightConeMaterial() {
  const uNightGlow = { value: 0.0 };
  const uShowIntensity = { value: 0.0 };
  const uTime = { value: 0.0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uNightGlow, uShowIntensity, uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vInstCol;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstCol = instanceColor;
        #else
          vInstCol = vec3(0.45, 0.85, 1.0);
        #endif
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        vec4 worldView = modelViewMatrix * mvPos;
        vec3 viewVec = -worldView.xyz;
        float viewLen = length(viewVec);
        vViewDir = viewLen > 1e-4 ? viewVec / viewLen : vec3(0.0, 0.0, 1.0);
        mat3 nMat = normalMatrix;
        #ifdef USE_INSTANCING
          nMat = mat3(modelViewMatrix * instanceMatrix);
        #endif
        vec3 normVec = nMat * normal;
        float normLen = length(normVec);
        vNormalV = normLen > 1e-4 ? normVec / normLen : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * worldView;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNightGlow;
      uniform float uShowIntensity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vInstCol;
      void main() {
        if (uShowIntensity < 0.01) discard;
        float nLen = length(vNormalV);
        vec3 n = nLen > 1e-4 ? vNormalV / nLen : vec3(0.0, 0.0, 1.0);
        float vLen = length(vViewDir);
        vec3 vd = vLen > 1e-4 ? vViewDir / vLen : vec3(0.0, 0.0, 1.0);
        float fresnel = pow(max(1e-4, abs(dot(n, vd))), 1.55);
        float topFade = smoothstep(1.0, 0.12, vUv.y);
        float axial = smoothstep(0.0, 0.10, vUv.y) * topFade * topFade;
        float shimmer = 0.90 + 0.10 * sin(uTime * 2.4 + vUv.y * 7.0);
        float alpha = clamp(fresnel * axial * shimmer * uNightGlow * uShowIntensity * 0.30, 0.0, 0.36);
        if (!(alpha >= 0.004)) discard;
        gl_FragColor = vec4(vInstCol * 1.08, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
  mat.userData.skipAnimeOutline = true;
  return mat;
}

// ---------------------------------------------------------------------------
// 主工厂：createRiverRushMaterials(materialLib)
// ---------------------------------------------------------------------------
export function createRiverRushMaterials(materialLib = null) {
  const unsubs = [];

  const mkToon = (color, opts = {}) => {
    const mat =
      materialLib && typeof materialLib.createAnimeToonMaterial === 'function'
        ? materialLib.createAnimeToonMaterial(color, opts)
        : createAnimeToonMaterial(color, opts);
    if (opts.vertexColors) {
      const syncVColor = (mode) => {
        mat.vertexColors = mode !== 'clay';
        mat.needsUpdate = true;
      };
      syncVColor(materialLib?.mode || 'toon');
      if (materialLib && typeof materialLib.onModeChange === 'function') {
        unsubs.push(materialLib.onModeChange(syncVColor));
      }
    }
    return mat;
  };

  const mkMetal = (color, opts = {}) => {
    const mat =
      materialLib && typeof materialLib.createAnimeMetalMaterial === 'function'
        ? materialLib.createAnimeMetalMaterial(color, opts)
        : createAnimeMetalMaterial(color, opts);
    if (opts.vertexColors) {
      const syncVColor = (mode) => {
        mat.vertexColors = mode !== 'clay';
        mat.needsUpdate = true;
      };
      syncVColor(materialLib?.mode || 'toon');
      if (materialLib && typeof materialLib.onModeChange === 'function') {
        unsubs.push(materialLib.onModeChange(syncVColor));
      }
    }
    return mat;
  };

  const mkGlass = (opts = {}) =>
    materialLib && typeof materialLib.createAnimeGlassMaterial === 'function'
      ? materialLib.createAnimeGlassMaterial(opts)
      : createAnimeGlassMaterial(opts);

  const pvc = createPvcInflatableTextures();
  const evaDeckTex = createSportEvaDeckTexture();
  const luosifenBowlTex = createLuosifenBowlTopTexture();
  const runwayBeltTex = createRunwayBeltTexture();
  const candyRollerTex = createCandyRollerTexture();
  const sponsorAtlasTex = createHazardAndSponsorAtlas();
  const led = createLiveLedDotMatrix();

  const textures = {
    pvcAlbedo: pvc.albedo,
    pvcBump: pvc.bump,
    evaDeck: evaDeckTex,
    luosifenBowl: luosifenBowlTex,
    runwayBelt: runwayBeltTex,
    candyRoller: candyRollerTex,
    hazardAndSponsorAtlas: sponsorAtlasTex,
    liveLedDotMatrix: led.tex,
  };

  // 彻底分桶的高质感赛璐璐材质（夜间微自发光提亮，杜绝夜景一片死黑！）
  const pvcGlossMat = mkToon(0xffffff, {
    map: pvc.albedo,
    bumpMap: pvc.bump,
    bumpScale: 0.022,
    specStrength: 0.42,
    specThreshold: 0.82,
    rimStrength: 0.36,
    emissive: 0x26354d,
    emissiveIntensity: 0.04,
    nightEmissiveIntensity: 0.38,
    clayColor: 0xebe6dc,
    vertexColors: true,
  });

  const rubberDeckMat = mkToon(0xffffff, {
    map: evaDeckTex,
    specStrength: 0.18,
    rimStrength: 0.22,
    emissive: 0x1e2c42,
    emissiveIntensity: 0.03,
    nightEmissiveIntensity: 0.34,
    clayColor: 0xe6e1d7,
    vertexColors: true,
  });

  const steelTrussMat = mkMetal(0xffffff, {
    roughness: 0.28,
    emissive: 0x1e293b,
    emissiveIntensity: 0.02,
    nightEmissiveIntensity: 0.28,
    clayColor: 0xc9c4bb,
    vertexColors: true,
  });

  const bronzeBellMat = mkMetal(PALETTE.bronzeGold, {
    roughness: 0.18,
    emissive: 0x925400,
    emissiveIntensity: 0.24,
    nightEmissiveIntensity: 0.85,
    clayColor: 0xd6cfc2,
  });

  const luosifenBowlMat = mkToon(0xffffff, {
    map: luosifenBowlTex,
    specStrength: 0.10,
    specThreshold: 0.94,
    rimStrength: 0.18,
    emissive: 0x3b1f0b,
    emissiveIntensity: 0.06,
    nightEmissiveIntensity: 0.44,
    clayColor: 0xe8e2d8,
  });

  const runwayBeltMat = mkToon(0xffffff, {
    map: runwayBeltTex,
    specStrength: 0.14,
    rimStrength: 0.16,
    emissive: 0x172033,
    emissiveIntensity: 0.04,
    nightEmissiveIntensity: 0.45,
    clayColor: 0xd5d0c7,
  });

  const candyRollerMat = mkToon(0xffffff, {
    map: candyRollerTex,
    specStrength: 0.56,
    specThreshold: 0.82,
    rimStrength: 0.38,
    emissive: 0x3a101b,
    emissiveIntensity: 0.04,
    nightEmissiveIntensity: 0.42,
    clayColor: 0xe5e0d7,
  });

  const sponsorMat = mkToon(0xffffff, {
    map: sponsorAtlasTex,
    emissive: 0x2a2f44,
    emissiveIntensity: 0.14,
    nightEmissiveIntensity: 0.85,
    side: THREE.DoubleSide,
    clayColor: 0xeae5dc,
  });
  sponsorMat.userData.skipAnimeOutline = true;

  const ledScreenMat = new THREE.MeshBasicMaterial({
    map: led.tex,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  ledScreenMat.userData.skipAnimeOutline = true;

  const hdrChaseLedMat = createHdrChaseLedMaterial(materialLib);
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    unsubs.push(
      materialLib.onModeChange((mode) => {
        hdrChaseLedMat.uniforms.uClayMix.value = mode === 'clay' ? 1.0 : 0.0;
      })
    );
  }

  const searchlightConeMat = createSearchlightConeMaterial();
  const hydroWaterfallMat = createHydroWaterfallMaterial();
  const hydroSlideWaterMat = createHydroWaterfallMaterial();
  hydroSlideWaterMat.uniforms.uSurge.value = 0.85;
  hydroSlideWaterMat.uniforms.uAlpha.value = 0.72;

  const fridgeGlassMat = mkGlass({
    color: 0xc2f2ff,
    opacity: 0.32,
    roughness: 0.04,
    metalness: 0.12,
  });

  const slideGlassMat = mkGlass({
    color: 0x38bdf8,
    opacity: 0.38,
    roughness: 0.06,
    metalness: 0.06,
  });

  const crowdMat = mkToon(0xffffff, {
    specStrength: 0.12,
    rimStrength: 0.28,
    emissive: 0x334155,
    emissiveIntensity: 0.05,
    nightEmissiveIntensity: 0.62,
    clayColor: 0xe2ddd4,
    vertexColors: true,
  });

  const glowstickMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  glowstickMat.userData.skipAnimeOutline = true;

  const pbGhostMat = new THREE.MeshBasicMaterial({
    color: PALETTE.wulingLime,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  pbGhostMat.userData.skipAnimeOutline = true;

  // 发光红激光预警线（Stage 2 弹簧拳套瞄准）
  const laserWarnMat = new THREE.MeshBasicMaterial({
    color: 0xff2244,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  laserWarnMat.userData.skipAnimeOutline = true;

  // 起点多人发光集结圈材质
  const rallyRingMat = new THREE.MeshBasicMaterial({
    color: PALETTE.wulingLime,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  rallyRingMat.userData.skipAnimeOutline = true;

  const mats = {
    pvcGlossMat,
    rubberDeckMat,
    steelTrussMat,
    // 兼容别名
    pvcVColor: pvcGlossMat,
    deckVColor: rubberDeckMat,
    metalVColor: steelTrussMat,
    bronzeBellMat,
    luosifenBowlMat,
    runwayBeltMat,
    candyRollerMat,
    sponsorMat,
    ledScreenMat,
    hdrChaseLedMat,
    searchlightConeMat,
    hydroWaterfallMat,
    hydroSlideWaterMat,
    fridgeGlassMat,
    slideGlassMat,
    crowdMat,
    glowstickMat,
    pbGhostMat,
    laserWarnMat,
    rallyRingMat,
  };

  let currentNightGlow = 0.0;
  let currentShowIntensity = 0.0;

  function setTimeOfDay(tod, nightGlow) {
    const ng = Number.isFinite(nightGlow)
      ? Math.max(0, Math.min(1, nightGlow))
      : tod === 'night'
        ? 1.0
        : tod === 'sunset'
          ? 0.58
          : 0.0;
    currentNightGlow = ng;
    hdrChaseLedMat.uniforms.uNightGlow.value = ng;
    searchlightConeMat.uniforms.uNightGlow.value = ng;
  }

  function setShowIntensity(intensity) {
    const clamped = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.0;
    currentShowIntensity = clamped;
    hdrChaseLedMat.uniforms.uShowIntensity.value = clamped;
    searchlightConeMat.uniforms.uShowIntensity.value = clamped;
  }

  function update(dt, t, isFarSleep = false) {
    const safeDt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    const safeT = Number.isFinite(t) ? t : 0;
    hdrChaseLedMat.uniforms.uTime.value = safeT;
    searchlightConeMat.uniforms.uTime.value = safeT;
    hydroWaterfallMat.uniforms.uTime.value = safeT;
    hydroSlideWaterMat.uniforms.uTime.value = safeT;
    if (!isFarSleep) {
      runwayBeltTex.offset.x = (runwayBeltTex.offset.x + safeDt * 1.45) % 1;
    }
  }

  function dispose() {
    if (activeRiverRushMaterials === api) {
      activeRiverRushMaterials = null;
    }
    for (const fn of unsubs) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
    unsubs.length = 0;
    const seen = new Set();
    for (const m of Object.values(mats)) {
      if (m && !seen.has(m)) {
        seen.add(m);
        m.dispose?.();
      }
    }
    for (const tx of Object.values(textures)) tx?.dispose?.();
  }

  const api = {
    mats,
    textures,
    updateLedScreen: led.updateLedScreen,
    setIdleSponsorBanner: led.setIdleSponsorBanner,
    renderIdleSponsorNow: led.renderIdleSponsorNow,
    setTimeOfDay,
    setShowIntensity,
    getNightGlow: () => currentNightGlow,
    getShowIntensity: () => currentShowIntensity,
    update,
    dispose,
  };
  activeRiverRushMaterials = api;
  return api;
}
