import { mountTackleShop, tackleStyles } from './TackleShop.js';
import { aquariumStyles, createTankViewer } from './AquariumViewer.js';
import { createAnglingHud } from './AnglingHud.js';
import { anglingStyles } from './AnglingStyles.js';
import { fisheryBoard, fisheryStyles } from './FisheryBoard.js';
import { hasFish } from '../game/fishing/Fishery.js';
import { collectionStyles, mountFishCollection } from './FishCollectionPanel.js';
/**
 * 网上柳州 · 百里柳江竞技垂钓 UI（FishingUI）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop 轻潮漫画体系）：
 * - 零系统 Emoji：全部图标使用 20x20 统一线性 SVG 或 Canvas 2D 粗炭黑描边彩绘插画（带缓存）
 * - 严格使用 --lz-* Token：云白 #f4f6f9 / 纯白 #ffffff / 炭黑 #14181f 硬描边 / 青柠 #ccf73a 配炭黑字
 * - 严格遵守 Z-Index 注册表：
 *   * 底部溜鱼张力条：var(--lz-z-controls, 40)（底部正中，永不压盖左上小地图与右上资产胶囊）
 *   * 图鉴与钓具工坊 Modal：var(--lz-z-modal, 56)
 *   * 渔获结算盲盒卡：var(--lz-z-result, 57)
 * - 全部动态数字开启 font-variant-numeric: tabular-nums
 */

import {
  createStudioFishModel,
  renderExquisiteFishThumbDataUrl,
} from '../game/ExquisiteFishFactory.js';
import {
  createLiveStudioViewport,
  getCachedStudioThumbnail,
} from './LiveStudioViewport.js';
import {
  captureFish3DThumb, getFish3DThumbCacheKey, getFishStudioBackdropSpec, loadFishThumbnails,
} from './FishThumbnails.js';

const STYLE_ID = 'lz-fishing-ui-style';
const INK = '#14181f';
const THUMB_CACHE = new Map();

const SVG_ICONS = Object.freeze({
  close: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  fish: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10c2.2-3.5 5.6-5 9.2-4.6 2.1.2 3.8 1.7 4.8 4.6-1 2.9-2.7 4.4-4.8 4.6C8.6 15 5.2 13.5 3 10z"/><path d="M3 10L1.4 7.2v5.6L3 10z"/><circle cx="13.2" cy="9.2" r="0.9" fill="currentColor"/></svg>`,
  rod: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16.5L13.5 4.5c1.1-1.3 2.5-.8 2.8.6"/><path d="M16.3 5.1v6.2"/><circle cx="16.3" cy="13.2" r="1.9"/><path d="M6.4 13l1.8 1.5"/></svg>`,
  book: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3.8h9.8a2.2 2.2 0 0 1 2.2 2.2v10.2H6.2A2.2 2.2 0 0 0 4 18V3.8z"/><path d="M4 15.8h12"/><path d="M7.5 7.4h5M7.5 10.4h3.6"/></svg>`,
  spark: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6L10 2.5z"/></svg>`,
  box: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.2L10 3.5l6.5 3.7v6.1L10 17l-6.5-3.7V7.2z"/><path d="M3.5 7.2L10 10.8l6.5-3.6M10 10.8V17"/></svg>`,
  crown: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14.5L4.5 6.5l3.6 3.3L10 5l1.9 4.8 3.6-3.3 1.5 8H3z"/><path d="M4 16.8h12"/></svg>`,
  wave: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.5c1.8-1.6 3.4-1.6 5 0s3.2 1.6 5 0 3.2-1.6 5 0"/><path d="M2.5 13c1.8-1.6 3.4-1.6 5 0s3.2 1.6 5 0 3.2-1.6 5 0"/></svg>`,
  coin: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><path d="M8 7.5l2 2.4 2-2.4M10 9.9v4M7.8 11.4h4.4"/></svg>`,
  pin: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17s5-4.3 5-8.2A5 5 0 0 0 5 8.8C5 12.7 10 17 10 17z"/><circle cx="10" cy="8.8" r="1.8"/></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4.2v6.6"/><circle cx="10" cy="14.6" r="1" fill="currentColor"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.4l3.6 3.6 7.4-7.8"/></svg>`,
  ticket: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.2a1.4 1.4 0 0 1 1.4-1.4h11.2A1.4 1.4 0 0 1 17 6.2v2.1a1.7 1.7 0 0 0 0 3.4v2.1a1.4 1.4 0 0 1-1.4 1.4H4.4A1.4 1.4 0 0 1 3 13.8v-2.1a1.7 1.7 0 0 0 0-3.4V6.2z"/><path d="M12.2 5.2v9.6" stroke-dasharray="2 2.4"/></svg>`,
  lamp: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 12.8a4.6 4.6 0 1 1 6.8 0c-.6.6-1 1.4-1.1 2.2H7.7c-.1-.8-.5-1.6-1.1-2.2z"/><path d="M8.1 17.2h3.8"/><path d="M10 2.2v1.4M3.5 5.2l1.1 1.1M16.5 5.2l-1.1 1.1"/></svg>`,
  radar: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><circle cx="10" cy="10" r="3.8"/><path d="M10 10l4.6-4.6"/><circle cx="10" cy="10" r="1.2" fill="currentColor"/></svg>`,
  orbit: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="10" cy="10" rx="7.4" ry="3.5"/><path d="M13.4 5.2l2.2 1.2-1.2 2.2"/></svg>`,
  sun: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="3.3"/><path d="M10 2.6v1.8M10 15.6v1.8M2.6 10h1.8M15.6 10h1.8M4.8 4.8l1.3 1.3M13.9 13.9l1.3 1.3M15.2 4.8l-1.3 1.3M6.1 13.9l-1.3 1.3"/></svg>`,
  moon: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.6 12.6A6.4 6.4 0 0 1 7.4 4.4a6.6 6.6 0 1 0 8.2 8.2z"/></svg>`,
  tank: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="4.5" width="14.4" height="10.5" rx="2"/><path d="M2.8 8c2.2-1.1 4.6 1.1 7.2 0s5-1.1 7.2 0"/><path d="M5.5 17.2h9"/></svg>`,
  reset: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.5a5.5 5.5 0 1 1 1.4 3.8"/><path d="M4.5 5.5v4h4"/></svg>`,
});

const DEFAULT_TICKET_TIERS = Object.freeze([
  Object.freeze({
    id: 'single',
    name: '单场精钓票',
    price: 15,
    casts: 5,
    vipUnlimited: false,
    badge: '入门首选',
    desc: '含 5 杆精钓，不限时使用，可任选 01–24 号亲水钓位（另 4 处公共钓台与岸边野钓均免费）。',
    perks: Object.freeze(['5 杆实钓额度（脱钩不扣杆）', '01–24 号遮阳亲水钓位随心入座', '称重后选择回收、收藏或放流']),
  }),
  Object.freeze({
    id: 'daypass',
    name: 'VIP 畅钓日卡',
    price: 40,
    casts: 0,
    vipUnlimited: true,
    badge: '精钓尊享',
    desc: '大钓场 24 小时畅钓，仅限当日放养的鱼种。回收上限与单场票相同。',
    perks: Object.freeze(['不限竿数，不消耗单场票', '珍稀鱼和鱼王的咬钩权重 +30%', '渔获增重 12%，以场内余量为限']),
  }),
]);

function getItemThumb(item, unlocked = true, engine = null) {
  const real3d = captureFish3DThumb(engine, item, unlocked);
  if (typeof real3d === 'string' && real3d.startsWith('data:')) {
    return real3d;
  }
  try {
    if (typeof renderExquisiteFishThumbDataUrl === 'function') {
      const dataUrl = renderExquisiteFishThumbDataUrl(item, unlocked);
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
        return dataUrl;
      }
    }
  } catch {
    /* fallback to built-in canvas renderer */
  }
  return renderItemThumbnail(item, unlocked);
}

const RARITY_META = Object.freeze({
  common: { label: '常见河鲜', badgeClass: 'lz-fish-badge-common', topBg: '#dff0f8', botBg: '#c9e6f6', dot: 'rgba(14,116,144,0.28)' },
  rare: { label: '珍稀江产', badgeClass: 'lz-fish-badge-rare', topBg: '#e2faf1', botBg: '#c5f2e1', dot: 'rgba(0,184,148,0.34)' },
  curio: { label: '柳江盲盒', badgeClass: 'lz-fish-badge-curio', topBg: '#fff0dc', botBg: '#ffd9c0', dot: 'rgba(255,77,90,0.30)' },
  boss: { label: '传说鱼王', badgeClass: 'lz-fish-badge-boss', topBg: '#fff4c8', botBg: '#ffd470', dot: 'rgba(245,158,11,0.42)' },
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function exitPointerLockSafe() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

// ============================================================================
// Canvas 2D 粗黑描边日漫风 360x200 (16:9) 渔获/盲盒/钓竿插画渲染器
// ============================================================================

function drawPastelBackdrop(g, w, h, topHex, botHex, accentHex, isBoss = false) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, topHex);
  bg.addColorStop(1, botHex);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  const halo = g.createRadialGradient(w * 0.5, h * 0.46, 14, w * 0.5, h * 0.46, w * 0.46);
  halo.addColorStop(0, isBoss ? 'rgba(255,255,240,0.88)' : 'rgba(255,255,255,0.72)');
  halo.addColorStop(0.65, 'rgba(255,255,255,0.22)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);

  g.strokeStyle = 'rgba(20,24,31,0.04)';
  g.lineWidth = 1;
  for (let x = -20; x < w + 40; x += 26) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x - 28, h);
    g.stroke();
  }

  // 展台椭圆投影
  g.save();
  g.beginPath();
  g.ellipse(w * 0.5, h * 0.84, w * 0.27, h * 0.072, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(20,24,31,0.10)';
  g.fill();
  g.restore();

  // 轻潮波点装饰
  g.fillStyle = accentHex;
  for (const [px, py, r] of [
    [w * 0.14, h * 0.28, 4.5],
    [w * 0.86, h * 0.24, 5.2],
    [w * 0.82, h * 0.72, 3.6],
    [w * 0.19, h * 0.74, 3.2],
  ]) {
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();
  }

  if (isBoss) {
    // 鱼王放射光束
    g.save();
    g.translate(w * 0.5, h * 0.48);
    g.strokeStyle = 'rgba(245,158,11,0.28)';
    g.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * 58, Math.sin(a) * 38);
      g.lineTo(Math.cos(a) * 115, Math.sin(a) * 76);
      g.stroke();
    }
    g.restore();
  }
}

function drawFishArt(g, cx, cy, item) {
  const c = item.colors || ['#4ea8de', '#e0f4ff', '#ccf73a'];
  const bodyCol = c[0] || '#4ea8de';
  const bellyCol = c[1] || '#eef7ff';
  const finCol = c[2] || '#2b6cb0';
  const kind = item.artType || 'carp';

  g.save();
  g.translate(cx, cy - 4);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  if (kind === 'snail') {
    // 螺蛳粉原味田螺王
    g.fillStyle = finCol;
    g.strokeStyle = INK;
    g.lineWidth = 3.2;
    g.beginPath();
    g.ellipse(16, 26, 46, 15, -0.06, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // 螺旋螺壳
    g.fillStyle = bodyCol;
    g.beginPath();
    g.arc(-6, 0, 38, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = bellyCol;
    g.beginPath();
    g.arc(-10, -2, 24, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 2.8;
    g.beginPath();
    g.arc(-12, -2, 12, 0.2, Math.PI * 1.75);
    g.stroke();
    // 触角
    g.beginPath();
    g.moveTo(46, 16);
    g.lineTo(58, -4);
    g.moveTo(38, 15);
    g.lineTo(44, -8);
    g.stroke();
    g.fillStyle = '#ccf73a';
    for (const [ex, ey] of [[58, -5], [44, -9]]) {
      g.beginPath();
      g.arc(ex, ey, 4.2, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.restore();
    return;
  }

  if (kind === 'shrimp') {
    // 柳江透明青虾
    g.strokeStyle = INK;
    g.lineWidth = 3;
    // 长虾须
    g.beginPath();
    g.moveTo(44, -8);
    g.quadraticCurveTo(96, -42, 118, -16);
    g.moveTo(42, -2);
    g.quadraticCurveTo(88, -18, 108, 12);
    g.stroke();
    // 弧形虾身节段
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 === 0 ? bodyCol : bellyCol;
      g.beginPath();
      g.ellipse(-34 + i * 24, 10 - Math.sin(i * 0.85) * 18, 22 - i * 1.5, 16 - i * 1.2, -0.35 + i * 0.2, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // 尾扇
    g.fillStyle = finCol;
    g.beginPath();
    g.moveTo(-54, 16);
    g.lineTo(-82, 2);
    g.lineTo(-76, 30);
    g.closePath();
    g.fill();
    g.stroke();
    // 虾眼
    g.fillStyle = INK;
    g.beginPath();
    g.arc(44, -10, 4.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return;
  }

  if (kind === 'turtle') {
    // 野生柳江甲鱼
    g.strokeStyle = INK;
    g.lineWidth = 3.2;
    // 四肢与伸长脖子
    g.fillStyle = finCol;
    for (const [lx, ly, rot] of [[-40, 22, 0.5], [28, 22, -0.5], [-36, -16, -0.4], [24, -16, 0.4]]) {
      g.beginPath();
      g.ellipse(lx, ly, 16, 9, rot, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.beginPath();
    g.ellipse(58, -4, 24, 10, -0.18, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 椭圆青褐裙边背甲
    g.fillStyle = bellyCol;
    g.beginPath();
    g.ellipse(-4, 4, 56, 36, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = bodyCol;
    g.beginPath();
    g.ellipse(-4, 2, 44, 27, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 眼睛
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(68, -7, 4.8, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(69.5, -7, 2.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return;
  }

  // 标准/细长/鲶鱼/锦鲤等鱼形
  const isLong = kind === 'longfish' || kind === 'eel';
  const isCatfish = kind === 'catfish';
  const isKoi = kind === 'koi' || item.rarity === 'boss';
  const rx = isLong ? 82 : 66;
  const ry = isLong ? 22 : (isCatfish ? 30 : 34);

  // 尾鳍
  g.fillStyle = finCol;
  g.strokeStyle = INK;
  g.lineWidth = 3.2;
  g.beginPath();
  g.moveTo(-rx + 10, 0);
  g.quadraticCurveTo(-rx - 22, -ry * 1.08, -rx - 34, -ry * 0.82);
  g.quadraticCurveTo(-rx - 14, 0, -rx - 34, ry * 0.82);
  g.quadraticCurveTo(-rx - 22, ry * 1.08, -rx + 10, 0);
  g.closePath();
  g.fill();
  g.stroke();

  // 背鳍 & 腹鳍
  g.beginPath();
  g.moveTo(-26, -ry + 5);
  g.quadraticCurveTo(4, -ry - 24, 30, -ry + 6);
  g.closePath();
  g.fill();
  g.stroke();

  g.beginPath();
  g.moveTo(-14, ry - 6);
  g.quadraticCurveTo(-2, ry + 18, 18, ry - 5);
  g.closePath();
  g.fill();
  g.stroke();

  // 主体轮廓
  g.fillStyle = bodyCol;
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // 鱼腹柔光色带
  g.save();
  g.beginPath();
  g.ellipse(0, 0, rx - 1.5, ry - 1.5, 0, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = bellyCol;
  g.beginPath();
  g.ellipse(4, ry * 0.56, rx * 0.92, ry * 0.62, 0, 0, Math.PI * 2);
  g.fill();

  // 斑纹/锦鲤花斑
  if (isKoi) {
    g.fillStyle = finCol;
    for (const [sx, sy, sr] of [[-24, -10, 14], [12, -14, 16], [-2, 6, 11]]) {
      g.beginPath();
      g.ellipse(sx, sy, sr, sr * 0.72, 0.3, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.strokeStyle = 'rgba(20,24,31,0.22)';
    g.lineWidth = 2.4;
    for (let sx = -28; sx <= 16; sx += 14) {
      g.beginPath();
      g.arc(sx, -2, 11, -0.7, 0.7);
      g.stroke();
    }
  }
  g.restore();

  // 重新描主体外框确保锐利
  g.strokeStyle = INK;
  g.lineWidth = 3.2;
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();

  // 腮线 + 胸鳍
  g.beginPath();
  g.arc(rx * 0.42, 0, ry * 0.54, Math.PI * 0.65, Math.PI * 1.35);
  g.stroke();
  g.fillStyle = finCol;
  g.beginPath();
  g.ellipse(16, ry * 0.34, 18, 8.5, 0.35, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // 鲶鱼长胡须
  if (isCatfish) {
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(rx - 4, 4);
    g.quadraticCurveTo(rx + 26, -6, rx + 36, 14);
    g.moveTo(rx - 6, 10);
    g.quadraticCurveTo(rx + 20, 14, rx + 28, 30);
    g.stroke();
  }

  // 鱼眼
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(rx * 0.62, -ry * 0.24, 7.5, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.beginPath();
  g.arc(rx * 0.65, -ry * 0.24, 3.6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(rx * 0.67, -ry * 0.30, 1.4, 0, Math.PI * 2);
  g.fill();

  // 鱼王皇冠标识
  if (item.rarity === 'boss') {
    g.fillStyle = '#ccf73a';
    g.strokeStyle = INK;
    g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(16, -ry - 2);
    g.lineTo(22, -ry - 22);
    g.lineTo(32, -ry - 10);
    g.lineTo(42, -ry - 26);
    g.lineTo(50, -ry - 10);
    g.lineTo(60, -ry - 20);
    g.lineTo(56, -ry - 1);
    g.closePath();
    g.fill();
    g.stroke();
  }

  g.restore();
}

function drawCurioArt(g, cx, cy, item) {
  const id = item.id;
  g.save();
  g.translate(cx, cy);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 3.2;

  if (id === 'curio_bike_bell') {
    // 青苔共享单车车铃
    g.fillStyle = '#5b6675';
    g.beginPath();
    g.roundRect(-14, 18, 28, 22, 6);
    g.fill();
    g.stroke();
    // 铃铛半球壳（蓝青色+青苔）
    g.fillStyle = '#38bdf8';
    g.beginPath();
    g.arc(0, 14, 44, Math.PI, 0);
    g.closePath();
    g.fill();
    g.stroke();
    // 青苔斑
    g.fillStyle = '#4ade80';
    g.beginPath();
    g.ellipse(-18, -6, 15, 9, -0.35, 0, Math.PI * 2);
    g.ellipse(16, -2, 12, 7, 0.25, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 拨锤
    g.fillStyle = '#ccf73a';
    g.beginPath();
    g.roundRect(36, -6, 22, 11, 5);
    g.fill();
    g.stroke();
    // 叮铃声波线
    g.beginPath();
    g.arc(-44, -22, 12, Math.PI * 0.9, Math.PI * 1.45);
    g.stroke();
    g.beginPath();
    g.arc(46, -26, 14, -Math.PI * 0.45, Math.PI * 0.05);
    g.stroke();
  } else if (id === 'curio_nokia_brick') {
    // 泡水诺基亚砖头机
    g.rotate(-0.14);
    g.fillStyle = '#24344d';
    g.beginPath();
    g.roundRect(-34, -56, 68, 112, 16);
    g.fill();
    g.stroke();
    // 银灰边框 + 经典绿屏
    g.fillStyle = '#dce5ef';
    g.beginPath();
    g.roundRect(-25, -44, 50, 40, 8);
    g.fill();
    g.stroke();
    g.fillStyle = '#b9e38c';
    g.fillRect(-19, -38, 38, 28);
    g.strokeRect(-19, -38, 38, 28);
    // 电量两格 + 贪吃蛇线条
    g.fillStyle = INK;
    g.fillRect(8, -34, 8, 5);
    g.fillRect(8, -27, 8, 5);
    g.fillRect(-14, -22, 16, 4);
    g.fillRect(-2, -26, 4, 8);
    // 物理数字按键
    g.fillStyle = '#eef2f7';
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        g.beginPath();
        g.roundRect(-21 + col * 15, 6 + r * 14, 12, 9, 3);
        g.fill();
        g.stroke();
      }
    }
    // 滴落小水珠
    g.fillStyle = '#7dd3fc';
    g.beginPath();
    g.arc(46, -18, 6, 0, Math.PI * 2);
    g.arc(54, 4, 4.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  } else if (id === 'curio_luosifen_pack') {
    // 防水未拆封螺蛳粉
    g.fillStyle = '#ff4d5a';
    g.beginPath();
    g.roundRect(-48, -50, 96, 100, 10);
    g.fill();
    g.stroke();
    // 锯齿封口顶条
    g.fillStyle = '#ccf73a';
    g.fillRect(-48, -50, 96, 15);
    g.strokeRect(-48, -50, 96, 15);
    // 中央白底标牌 + 粉碗简画
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(-36, -24, 72, 62, 8);
    g.fill();
    g.stroke();
    g.fillStyle = '#f59e0b';
    g.beginPath();
    g.arc(0, 14, 22, 0, Math.PI);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#14181f';
    g.font = '900 13px "PingFang SC", sans-serif';
    g.textAlign = 'center';
    g.fillText('柳州螺蛳粉', 0, -6);
  } else if (id === 'curio_dongmen_coin') {
    // 东门旧铜钱
    g.fillStyle = '#d99b38';
    g.beginPath();
    g.arc(0, 0, 48, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#b47a24';
    g.beginPath();
    g.arc(0, 0, 36, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 铜绿氧化点
    g.fillStyle = '#00b894';
    g.beginPath();
    g.arc(-26, -16, 7, 0, Math.PI * 2);
    g.arc(24, 20, 6, 0, Math.PI * 2);
    g.fill();
    // 中央方孔
    g.fillStyle = '#fff0dc';
    g.fillRect(-13, -13, 26, 26);
    g.strokeRect(-13, -13, 26, 26);
  } else if (id === 'curio_drift_bottle') {
    // 神秘柳江漂流瓶
    g.rotate(-0.36);
    // 瓶身
    g.fillStyle = 'rgba(125,211,252,0.75)';
    g.beginPath();
    g.roundRect(-24, -18, 48, 70, 16);
    g.fill();
    g.stroke();
    // 瓶颈
    g.beginPath();
    g.roundRect(-10, -44, 20, 28, 5);
    g.fill();
    g.stroke();
    // 木塞
    g.fillStyle = '#c2854c';
    g.beginPath();
    g.roundRect(-8, -56, 16, 15, 4);
    g.fill();
    g.stroke();
    // 瓶内卷纸条
    g.fillStyle = '#fff8dc';
    g.beginPath();
    g.roundRect(-11, -4, 22, 42, 4);
    g.fill();
    g.stroke();
    g.fillStyle = '#ff4d5a';
    g.fillRect(-11, 14, 22, 6);
    g.strokeRect(-11, 14, 22, 6);
  } else if (id === 'curio_wuling_keychain') {
    // 五菱绝版钥匙扣
    g.fillStyle = '#cbd5e1';
    g.beginPath();
    g.arc(0, -34, 16, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#14181f';
    g.beginPath();
    g.roundRect(-42, -16, 84, 62, 14);
    g.fill();
    g.stroke();
    // 经典五菱五片红色菱形几何徽标
    g.fillStyle = '#ff4d5a';
    const pts = [
      [0, 2, 0], [-16, 10, -0.5], [16, 10, 0.5], [-26, 22, -0.75], [26, 22, 0.75],
    ];
    for (const [px, py, rot] of pts) {
      g.save();
      g.translate(px, py);
      g.rotate(rot);
      g.beginPath();
      g.moveTo(0, -10);
      g.lineTo(8, 0);
      g.lineTo(0, 10);
      g.lineTo(-8, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.fillStyle = '#ccf73a';
    g.font = '900 10px "DM Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('LIUZHOU EDITION', 0, 38);
  } else if (id === 'curio_cassette_tape') {
    // 1998 柳州夜市金曲磁带
    g.fillStyle = '#14181f';
    g.beginPath();
    g.roundRect(-58, -36, 116, 72, 10);
    g.fill();
    g.stroke();
    g.fillStyle = '#ccf73a';
    g.beginPath();
    g.roundRect(-48, -26, 96, 38, 6);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(-34, -12, 68, 16);
    g.strokeRect(-34, -12, 68, 16);
    for (const sx of [-18, 18]) {
      g.fillStyle = '#14181f';
      g.beginPath();
      g.arc(sx, -4, 6, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#5b6675';
    g.beginPath();
    g.roundRect(-34, 18, 68, 14, 4);
    g.fill();
    g.stroke();
  } else if (id === 'curio_yaobu_shard') {
    // 窑埠古窑青釉茶杯
    g.fillStyle = '#52c4a8';
    g.beginPath();
    g.moveTo(-38, -22);
    g.quadraticCurveTo(-34, 34, 0, 36);
    g.quadraticCurveTo(34, 34, 38, -22);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#d8f8ee';
    g.beginPath();
    g.ellipse(0, -22, 38, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 冰裂纹线
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-14, -4);
    g.lineTo(-4, 12);
    g.lineTo(14, 6);
    g.stroke();
  } else {
    // 漂流祈福电子河灯
    g.fillStyle = '#ff8ec4';
    for (const ang of [-0.65, -0.3, 0, 0.3, 0.65]) {
      g.save();
      g.rotate(ang);
      g.beginPath();
      g.ellipse(0, -10, 14, 32, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#00b894';
    g.beginPath();
    g.ellipse(0, 20, 48, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#ccf73a';
    g.beginPath();
    g.arc(0, -4, 12, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}

function renderItemThumbnail(item, unlocked = true) {
  const key = `fish_v1:${item.id}:${unlocked ? '1' : '0'}`;
  if (THUMB_CACHE.has(key)) return THUMB_CACHE.get(key);
  if (typeof document === 'undefined') return '';

  const W = 360;
  const H = 200;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return '';

  const meta = RARITY_META[item.rarity] || RARITY_META.common;
  if (!unlocked) {
    drawPastelBackdrop(g, W, H, '#eef2f7', '#dce4ee', 'rgba(20,24,31,0.12)', false);
    g.save();
    g.translate(W * 0.5, H * 0.5);
    g.fillStyle = '#cbd5e1';
    g.strokeStyle = INK;
    g.lineWidth = 3.2;
    if (item.rarity === 'curio') {
      g.beginPath();
      g.roundRect(-42, -38, 84, 76, 14);
      g.fill();
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(6, 0, 56, 28, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(-46, 0);
      g.lineTo(-76, -24);
      g.lineTo(-76, 24);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.fillStyle = INK;
    g.font = '900 34px "Barlow Condensed", "DM Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 4, 2);
    g.restore();
  } else {
    drawPastelBackdrop(g, W, H, meta.topBg, meta.botBg, meta.dot, item.rarity === 'boss');
    if (item.rarity === 'curio') {
      drawCurioArt(g, W * 0.5, H * 0.5, item);
    } else {
      drawFishArt(g, W * 0.5, H * 0.5, item);
    }
  }

  const url = cv.toDataURL('image/png');
  THUMB_CACHE.set(key, url);
  return url;
}

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.lz-fish-ticket-ov[hidden], .lz-aqua-hud[hidden] { display:none !important }
.lz-fish-codex-ov .lz-btn svg, .lz-fish-codex-ov .lz-close svg { flex-shrink:0 }
@keyframes lz-fish-pop {
  from { opacity: 0; transform: translateX(-50%) translateY(8px) scale(0.985); }
  to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
}

.lz-fish-spot-meta {
  font: 700 12px/1.2 var(--font-ui);
  color: var(--lz-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@keyframes lz-fish-modal-in {
  from { opacity: 0; transform: scale(0.975); }
  to { opacity: 1; transform: scale(1); }
}
.lz-fish-badge-common { background: var(--lz-sky); color: var(--lz-ink); }
.lz-fish-badge-rare { background: var(--lz-jade-bg); color: var(--lz-jade-ink); border-color: var(--lz-jade); }
.lz-fish-badge-curio { background: #fff0e6; color: var(--lz-ink); border-color: var(--lz-coral); }
.lz-fish-badge-boss { background: var(--lz-gold-bg); color: var(--lz-ink); border-color: var(--lz-gold); }

/* 3. 百里柳江图鉴 & 钓具工坊 Modal (z-index: --lz-z-modal = 56) */
.lz-fish-codex-ov {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding: 18px;
}
.lz-fish-codex-ov[hidden] { display: none !important; }
.lz-fish-codex-shell {
  width: min(1160px, calc(100vw - 28px));
  max-height: min(91vh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: lz-fish-modal-in 0.18s var(--lz-ease);
}
.lz-fish-codex-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 18px 9px;
  border-bottom: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-white);
}
.lz-fish-codex-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.lz-fish-codex-title {
  margin: 0;
  font: 900 20px/1.1 var(--font-ui);
  color: var(--lz-ink);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.lz-fish-codex-title svg {
  width: 20px;
  height: 20px;
}
.lz-fish-codex-metrics {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.lz-fish-num {
  font-variant-numeric: tabular-nums;
}

.lz-fish-codex-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 18px;
  border-bottom: 1.5px solid var(--lz-border-soft);
  background: var(--lz-bg);
  flex-wrap: wrap;
}
.lz-fish-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lz-fish-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: var(--lz-r-sm);
  border: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-white);
  color: var(--lz-ink);
  font: 800 13px/1 var(--font-ui);
  white-space: nowrap;
  cursor: pointer;
  box-shadow: var(--lz-shadow-xs);
}
.lz-fish-tab.is-active {
  background: var(--lz-lime);
  color: var(--lz-ink);
  box-shadow: var(--lz-shadow-ink);
}
.lz-fish-tab svg {
  width: 16px;
  height: 16px;
  flex: none;
  display: block;
}

.lz-fish-filters {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.lz-fish-chip {
  padding: 5px 10px;
  border-radius: var(--lz-r-pill);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-white);
  color: var(--lz-ink);
  font: 800 11.5px/1 var(--font-ui);
  white-space: nowrap;
  cursor: pointer;
}
.lz-fish-chip.is-active {
  background: var(--lz-ink);
  color: var(--lz-lime);
}

.lz-fish-codex-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 18px;
}
.lz-fish-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 780px) {
  .lz-fish-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .lz-fish-grid { grid-template-columns: 1fr; }
}

.lz-fish-entry {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: transform 0.14s var(--lz-ease);
}
.lz-fish-entry.is-locked {
  background: var(--lz-surface-soft);
}
.lz-fish-entry-thumb {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--lz-r-sm);
  border: 1.5px solid var(--lz-ink);
  overflow: hidden;
  background: var(--lz-white);
}
.lz-fish-entry-thumb img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.lz-fish-entry-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.lz-fish-entry-name {
  font: 800 14px/1.2 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-entry-desc {
  font: 600 11.5px/1.4 var(--font-ui);
  color: var(--lz-sub);
  min-height: 32px;
}
.lz-fish-entry-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--lz-border-soft);
  font: 800 11.5px/1.2 var(--font-ui);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink);
}

.lz-fish-spots-strip {
  display: grid;
  grid-template-columns: repeat(var(--lz-fish-spots-cols, 5), minmax(0, 1fr));
  gap: 6px;
  padding: 7px 18px 9px;
  border-top: 1.5px solid var(--lz-border-soft);
  background: var(--lz-white);
}
@media (max-width: 768px) {
  .lz-fish-spots-strip {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    padding: 6px 10px 8px;
  }
  .lz-fish-spots-strip::-webkit-scrollbar { display: none; }
  .lz-fish-spot-pill {
    flex: 0 0 auto;
    min-width: 132px;
  }
}
.lz-fish-spot-pill {
  padding: 5px 8px;
  border-radius: var(--lz-r-sm);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-bg);
  font: 700 11px/1.22 var(--font-ui);
  color: var(--lz-ink);
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s var(--lz-ease), background 0.12s ease, box-shadow 0.12s ease;
}
.lz-fish-spot-pill:hover {
  background: var(--lz-lime-soft);
  transform: translateY(-1px);
  box-shadow: var(--lz-shadow-xs);
}
.lz-fish-spot-pill.is-current {
  background: var(--lz-lime);
  box-shadow: var(--lz-shadow-ink);
}
.lz-fish-spot-pill strong {
  display: block;
  font-weight: 800;
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-fish-spot-pill span {
  display: block;
  color: var(--lz-sub);
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-fish-spot-pill-tag {
  display: inline-block;
  margin-top: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--lz-ink);
  background: var(--lz-jade-bg);
  color: var(--lz-jade-ink);
  font: 900 10px/1.15 var(--font-ui);
}
.lz-fish-spot-pill-tag.is-vip {
  background: var(--lz-gold-bg);
  color: var(--lz-ink);
}

/* 5大钓场传送卡片列表 */
.lz-fish-wild-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  margin-bottom: 12px;
  border-radius: var(--lz-r-md);
  border: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-lime-soft);
  color: var(--lz-ink);
  font: 800 12.5px/1.4 var(--font-ui);
}
.lz-fish-wild-banner-l {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.lz-fish-wild-banner svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.lz-fish-spots-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 680px) {
  .lz-fish-spots-grid { grid-template-columns: 1fr; }
}
.lz-fish-spot-card {
  padding: 13px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 9px;
}
.lz-fish-spot-card.is-current {
  background: var(--lz-lime-soft);
  box-shadow: var(--lz-shadow-ink);
}
.lz-fish-spot-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.lz-fish-spot-card-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.lz-fish-spot-card-name {
  margin: 5px 0 2px;
  font: 900 15.5px/1.25 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-spot-card-bonus {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: var(--lz-r-xs);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-surface-soft);
  font: 800 11.5px/1.25 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-spot-card-bonus svg {
  width: 13px;
  height: 13px;
  flex: none;
}
.lz-fish-spot-card-desc {
  margin: 0;
  font: 600 12px/1.45 var(--font-ui);
  color: var(--lz-sub);
}
.lz-fish-spot-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px dashed var(--lz-border-soft);
}
.lz-fish-spot-card-foot .lz-btn {
  padding: 6px 12px;
  font-size: 12px;
}

/* 4. 龙城大钓场购票服务台 Modal (z-index: --lz-z-modal = 56) */
.lz-fish-ticket-ov {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  padding: 18px;
}
.lz-fish-ticket-shell {
  width: min(760px, calc(100vw - 32px));
  max-height: min(88vh, 690px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: lz-fish-modal-in 0.18s var(--lz-ease);
}
.lz-fish-ticket-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-white);
}
.lz-fish-ticket-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: var(--lz-r-xs);
  background: var(--lz-ink);
  color: var(--lz-lime);
  font: 900 10.5px/1.1 var(--font-display);
  letter-spacing: 0.12em;
  margin-bottom: 6px;
}
.lz-fish-ticket-title {
  margin: 0;
  font: 900 clamp(18px, 2.4vw, 22px)/1.18 var(--font-ui);
  color: var(--lz-ink);
  display: flex;
  align-items: center;
  gap: 8px;
}
.lz-fish-ticket-title svg {
  width: 20px;
  height: 20px;
  flex: none;
}
.lz-fish-ticket-metrics {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 9px;
}
.lz-fish-ticket-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.lz-fish-ticket-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--lz-r-md);
  border: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-lime-soft);
  color: var(--lz-ink);
  font: 800 12.5px/1.4 var(--font-ui);
  box-shadow: var(--lz-shadow-xs);
}
.lz-fish-ticket-notice.is-error {
  background: #fff1f2;
  border-color: var(--lz-coral);
  color: #9f1239;
}
.lz-fish-ticket-notice svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.lz-fish-ticket-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
.lz-fish-tier-card { display:flex; align-items:center; gap:5px; justify-content:space-between; background:#fff; border:2px solid var(--lz-ink); padding:10px 12px; border-radius:14px; font-size:14px; font-weight:800 }
.lz-fish-tier-card small { display:block; margin-top:3px; font-size:11px; color:#52626a; font-weight:700 }
.lz-fish-tier-card .lz-btn { padding:10px; white-space:nowrap; min-height:38px }
.lz-fish-ticket-shell .lz-fish-ticket-head { padding:13px 18px }
.lz-fish-ticket-shell .lz-fish-ticket-foot { padding:11px 18px }
.lz-fish-ticket-shell .lz-fish-ticket-body { padding:12px 18px }
@media(max-width:700px) {
 .lz-fish-tier-card { flex-direction:column; align-items:stretch; text-align:center; padding:9px }
 .lz-fish-ticket-grid { gap:6px }
 .lz-fish-ticket-shell .lz-fish-ticket-head, .lz-fish-ticket-shell .lz-fish-ticket-foot, .lz-fish-ticket-shell .lz-fish-ticket-body { padding:10px }
 .lz-fish-ticket-shell .lz-fish-ticket-hint, .lz-fish-ticket-shell .lz-fish-ticket-eyebrow { display:none }
 .lz-fish-ticket-shortcuts .lz-btn { padding:8px 6px; font-size:12px }
}
.lz-fish-ticket-ov .lz-btn svg,
.lz-fish-ticket-ov .lz-close svg {
  width: 16px;
  height: 16px;
  flex: none;
  display: block;
}
.lz-fish-ticket-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 11px 20px 13px;
  border-top: 1.5px solid var(--lz-border-soft);
  background: var(--lz-white);
}
.lz-fish-ticket-hint {
  font: 700 12px/1.3 var(--font-ui);
  color: var(--lz-sub);
}
.lz-fish-ticket-shortcuts {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.lz-fish-sonar-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  padding: 10px 14px;
  border-radius: var(--lz-r-md);
  border: 2px solid var(--lz-ink);
  background: linear-gradient(90deg, #f7fee0 0%, #e6faf4 100%);
  box-shadow: 3px 3px 0 var(--lz-ink);
  font: 800 12.5px/1.35 var(--font-ui);
  color: var(--lz-ink);
}
/* 车库级 3D 活体鱼类图鉴双栏展台布局 */
.lz-fish-codex-body.is-studio {
  padding: 0;
  overflow: hidden;
  display: flex;
  min-height: 0;
}
.lz-fish-studio-layout {
  display: grid;
  grid-template-columns: minmax(340px, 44%) minmax(0, 56%);
  width: 100%;
  height: 100%;
  min-height: 0;
}

.lz-fish-hint-touch { display: none; }
.lz-fish-touch-cta {
  display: none;
  width: 100%;
  margin-top: 8px;
  min-height: 44px;
  padding: 10px 14px;
  border-radius: var(--lz-r-md);
  border: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-lime);
  color: var(--lz-ink);
  font: 900 14px/1.1 var(--font-ui);
  letter-spacing: 0.03em;
  box-shadow: 3px 3px 0 var(--lz-ink);
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
  box-sizing: border-box;
  transition: transform 0.08s ease, background 0.1s ease;
}
.lz-fish-touch-cta.is-bite {
  background: var(--lz-coral);
  color: var(--lz-white);
  animation: lz-fish-pulse 0.35s ease infinite alternate;
}
.lz-fish-touch-cta.is-idle {
  background: var(--lz-surface-soft);
  color: var(--lz-sub);
  box-shadow: none;
}
.lz-fish-touch-cta.is-pressed {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 var(--lz-ink);
  background: var(--lz-lime-hi, #dbff5c);
}
@media (pointer: coarse) {
  .lz-fish-hint-desk { display: none; }
  .lz-fish-hint-touch { display: inline; }
  .lz-fish-touch-cta { display: inline-flex; }
  .lz-fish-ticket-ov .lz-kbd,
  .lz-aqua-hud .lz-kbd { display: none !important; }
}
body.lz-touch-active .lz-fish-hint-desk { display: none; }
body.lz-touch-active .lz-fish-hint-touch { display: inline; }
body.lz-touch-active .lz-fish-touch-cta { display: inline-flex; }
body.lz-touch-active .lz-fish-ticket-ov .lz-kbd,
body.lz-touch-active .lz-aqua-hud .lz-kbd { display: none !important; }
.lz-fish-studio-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 14px;
  background: var(--lz-bg);
  border-right: var(--lz-stroke) solid var(--lz-ink);
  min-height: 0;
  overflow-y: auto;
}
.lz-fish-stage-frame {
  position: relative;
  width: 100%;
  height: clamp(158px, 24vh, 210px);
  aspect-ratio: auto;
  min-height: 158px;
  flex: none;
  border-radius: var(--lz-r-md);
  border: var(--lz-stroke) solid var(--lz-ink);
  box-shadow: var(--lz-shadow-ink);
  overflow: hidden;
  background: linear-gradient(155deg, #dff4fc 0%, #bae8f7 56%, #7fd3ee 100%);
}
.lz-fish-stage-frame.is-dark {
  background: linear-gradient(155deg, #0d1f30 0%, #102b40 60%, #091724 100%);
}
.lz-fish-stage-host {
  position: absolute;
  inset: 0;
  cursor: grab;
}
.lz-fish-stage-host:active { cursor: grabbing; }
.lz-fish-stage-controls {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  z-index: 2;
}
.lz-fish-stage-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: var(--lz-r-pill);
  border: 1.5px solid var(--lz-ink);
  background: rgba(255, 255, 255, 0.92);
  color: var(--lz-ink);
  font: 800 11px/1 var(--font-ui);
  cursor: pointer;
  box-shadow: 1.5px 1.5px 0 var(--lz-ink);
}
.lz-fish-stage-btn:hover { background: var(--lz-lime); }
.lz-fish-stage-hint {
  position: absolute;
  left: 10px;
  bottom: 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: var(--lz-r-pill);
  border: 1.5px solid var(--lz-ink);
  background: rgba(255, 255, 255, 0.86);
  color: var(--lz-ink);
  font: 800 10.5px/1 var(--font-ui);
  pointer-events: none;
  z-index: 2;
}
.lz-fish-spec-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 11px;
  border-radius: var(--lz-r-md);
  border: var(--lz-stroke) solid var(--lz-ink);
  background: var(--lz-white);
  box-shadow: var(--lz-shadow-xs);
}
.lz-fish-spec-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.lz-fish-spec-name {
  margin: 0;
  font: 900 15.5px/1.15 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-spec-badges {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 3px;
}
.lz-fish-spec-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}
.lz-fish-spec-stat {
  padding: 4px 7px;
  border-radius: var(--lz-r-sm);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-bg);
}
.lz-fish-spec-stat span {
  display: block;
  font: 700 10px/1.12 var(--font-ui);
  color: var(--lz-muted);
}
.lz-fish-spec-stat strong {
  display: block;
  margin-top: 1px;
  font: 900 12.5px/1.15 var(--font-display);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lz-fish-spec-desc {
  margin: 0;
  font: 600 11px/1.34 var(--font-ui);
  color: var(--lz-sub);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.lz-fish-spec-habitat {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: var(--lz-r-sm);
  background: var(--lz-surface-soft);
  border: 1px dashed var(--lz-ink);
  font: 700 10.5px/1.24 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-spec-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 1px;
}
.lz-fish-spec-actions .lz-btn {
  flex: 1;
  justify-content: center;
  padding: 7px 10px;
  font-size: 12.5px;
}

.lz-fish-catalog-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px 18px;
  overflow-y: auto;
  min-height: 0;
  background: var(--lz-white);
}
.lz-fish-progress-bar-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--lz-r-md);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-bg);
}
.lz-fish-progress-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 800 12px/1.2 var(--font-ui);
  color: var(--lz-ink);
}
.lz-fish-progress-track {
  height: 10px;
  border-radius: var(--lz-r-pill);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-white);
  overflow: hidden;
}
.lz-fish-progress-fill {
  height: 100%;
  background: var(--lz-lime);
  border-right: 1.5px solid var(--lz-ink);
}
.lz-fish-bounty-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  border-radius: var(--lz-r-sm);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-gold-bg);
  color: var(--lz-ink);
  font: 800 12px/1.25 var(--font-ui);
  flex-wrap: wrap;
}
.lz-fish-catalog-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 1080px) {
  .lz-fish-catalog-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.lz-fish-entry {
  cursor: pointer;
  position: relative;
}
.lz-fish-entry:hover {
  transform: translateY(-2px);
}
.lz-fish-entry.is-selected {
  border-color: var(--lz-ink);
  background: #f6ffe0;
  box-shadow: 0 0 0 2.5px var(--lz-lime), var(--lz-shadow-ink);
}
.lz-fish-entry-thumb {
  position: relative;
}
.lz-fish-thumb-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(120deg, #dff2fa 25%, #f4fbff 50%, #cde8f5 75%);
  background-size: 200% 100%;
  animation: lz-fish-shimmer 1.1s linear infinite;
}
@keyframes lz-fish-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}
.lz-fish-tank-tag {
  position: absolute;
  top: 5px;
  left: 5px;
  padding: 2px 6px;
  border-radius: var(--lz-r-pill);
  border: 1.5px solid var(--lz-ink);
  background: var(--lz-lime);
  color: var(--lz-ink);
  font: 900 10px/1 var(--font-ui);
}

/* 移动端竖屏（<=768px）：置底声明避免被基础规则覆盖，3D 展台+物种卡与下方列表自然顺滑滚动不裁切 */
@media (max-width: 768px) {
  .lz-fish-codex-ov { padding: 6px; }
  .lz-fish-codex-shell {
    width: 100%;
    max-width: 100%;
    max-height: 100%;
    height: 100%;
  }
  .lz-fish-codex-head {
    padding: 8px 10px;
    gap: 8px;
    flex-wrap: nowrap;
    align-items: center;
  }
  .lz-fish-codex-head .lz-close {
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    min-width: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: 50%;
  }
  .lz-fish-codex-title-wrap {
    min-width: 0;
    flex: 1;
    gap: 5px;
  }
  .lz-fish-codex-title { font-size: 15px; }
  .lz-fish-codex-metrics { gap: 5px; }
  .lz-fish-codex-nav {
    padding: 6px 10px;
    gap: 6px;
    flex-direction: column;
    align-items: stretch;
  }
  .lz-fish-tabs {
    width: 100%;
    overflow-x: auto;
    flex-wrap: nowrap;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    padding-bottom: 2px;
  }
  .lz-fish-tabs::-webkit-scrollbar { display: none; }
  .lz-fish-tab {
    flex: 0 0 auto;
    padding: 6px 11px;
    font-size: 12px;
  }
  .lz-fish-filters {
    width: 100%;
    overflow-x: auto;
    flex-wrap: nowrap;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 5px;
  }
  .lz-fish-filters::-webkit-scrollbar { display: none; }
  @media(max-width:490px) {
    .lz-fish-tabs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; padding:1px 3px 4px 0 }
    .lz-fish-tab { justify-content:center; padding:9px 1px; font-size:clamp(10px,3.1vw,13px); gap:4px }
    .lz-fish-tab svg { display:none }
    .lz-fish-codex-metrics { flex-wrap:wrap }
    .lz-fish-codex-metrics .lz-badge { font-size:10px; padding:4px 6px }
  }
  .lz-fish-chip { flex: 0 0 auto; }
  .lz-fish-codex-body { padding: 10px 10px 14px; }
  .lz-fish-codex-body.is-studio {
    padding: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .lz-fish-studio-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: max-content;
    align-content: start;
    height: auto;
  }
  .lz-fish-studio-col {
    border-right: none;
    border-bottom: var(--lz-stroke) solid var(--lz-ink);
    overflow: visible;
    padding: 8px 10px 10px;
  }
  .lz-fish-stage-frame {
    height: 176px;
    min-height: 160px;
  }
  .lz-fish-catalog-col {
    overflow: visible;
    padding: 10px;
  }
}

/* 短屏/横屏（<=560px 高且横屏，覆盖 874×290 / 874×402 / 980×440 / 820×520，零死区；桌面 1440×900 零影响） */
@media (max-height: 560px) and (orientation: landscape) {
  .lz-fish-codex-ov { padding: 6px; }
  .lz-fish-codex-shell {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
  }
  .lz-fish-codex-head {
    padding: 4px 10px;
    gap: 8px;
    flex-wrap: nowrap;
    align-items: center;
  }
  .lz-fish-codex-head .lz-close {
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
    min-width: 32px;
    min-height: 32px;
    padding: 0;
    border-radius: 50%;
  }
  .lz-fish-codex-title-wrap {
    flex-wrap: nowrap;
    min-width: 0;
    flex: 1;
    gap: 8px;
    overflow: hidden;
  }
  .lz-fish-codex-title {
    font-size: 14px;
    white-space: nowrap;
  }
  .lz-fish-codex-metrics {
    flex-wrap: nowrap;
    gap: 5px;
    overflow: hidden;
  }
  .lz-fish-codex-nav {
    padding: 4px 10px;
    gap: 8px;
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .lz-fish-codex-nav::-webkit-scrollbar { display: none; }
  .lz-fish-tabs {
    flex: none;
    flex-wrap: nowrap;
    gap: 5px;
  }
  .lz-fish-tab {
    flex: 0 0 auto;
    padding: 5px 9px;
    font-size: 11.5px;
  }
  .lz-fish-filters {
    flex: none;
    flex-wrap: nowrap;
    gap: 4px;
  }
  .lz-fish-chip {
    flex: 0 0 auto;
    padding: 4px 8px;
    font-size: 11px;
  }
  .lz-fish-codex-body { padding: 8px 10px 10px; }
  .lz-fish-codex-body.is-studio {
    padding: 0;
    overflow: hidden;
  }
  .lz-fish-studio-layout {
    grid-template-columns: minmax(250px, 40%) minmax(0, 1fr);
    height: 100%;
  }
  .lz-fish-studio-col {
    padding: 6px 10px;
    gap: 5px;
    overflow-y: auto;
    border-right: var(--lz-stroke) solid var(--lz-ink);
    border-bottom: none;
  }
  .lz-fish-stage-frame {
    height: clamp(86px, 34%, 122px);
    min-height: 82px;
  }
  .lz-fish-spec-card { padding: 6px 8px; gap: 4px; }
  .lz-fish-spec-name { font-size: 14px; }
  .lz-fish-catalog-col {
    padding: 6px 10px 10px;
    gap: 6px;
    overflow-y: auto;
  }
  .lz-fish-progress-bar-box { padding: 6px 9px; gap: 4px; }
  .lz-fish-bounty-strip { padding: 5px 8px; font-size: 11px; }
  .lz-fish-catalog-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }
  .lz-fish-spots-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .lz-fish-spots-strip {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    padding: 4px 10px;
  }
  .lz-fish-spots-strip::-webkit-scrollbar { display: none; }
  .lz-fish-spot-pill {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 9px;
    white-space: nowrap;
  }
  .lz-fish-spot-pill strong { margin: 0; font-size: 11px; }
  .lz-fish-spot-pill span { display: none; }
  .lz-fish-spot-pill-tag { margin-top: 0; }
  .lz-fish-ticket-ov { padding: 6px; box-sizing: border-box; }
  .lz-fish-ticket-shell { width: 100%; max-width: 100%; height: 100%; max-height: 100%; }
  .lz-fish-ticket-head { padding: 6px 12px; align-items: center; }
  .lz-fish-ticket-eyebrow { display: none; }
  .lz-fish-ticket-title { font-size: 15px; }
  .lz-fish-ticket-metrics { margin-top: 4px; gap: 5px; }
  .lz-fish-ticket-body { padding: 6px 12px; gap: 6px; min-height: 0; overflow-y: auto; }
  .lz-fish-ticket-shell .lz-fish-ticket-head, .lz-fish-ticket-shell .lz-fish-ticket-foot, .lz-fish-ticket-shell .lz-fish-ticket-body { padding:5px 12px }
  .lz-fish-tier-card { padding:6px; font-size:12px; gap:4px; flex-direction:row; align-items:center }
  .lz-fish-tier-card .lz-btn { padding:7px; min-height:34px; font-size:12px }
  .lz-fish-ticket-foot { padding: 5px 12px; gap: 6px; }
  .lz-fish-ticket-hint { display: none; }
  .lz-fish-ticket-shortcuts .lz-btn { padding: 4px 8px; font-size: 11px; }

}
`;
  style.textContent += collectionStyles + anglingStyles + fisheryStyles + aquariumStyles + tackleStyles;
  document.head.appendChild(style);
}

// ============================================================================
// FishingUI 主控制器
// ============================================================================

export function createFishingUI({
  engine = null,
  catalog = [],
  rods = [],
  makeTackleModel = null,
  spots = [],
  ticketTiers = [],
  onBuyPass = null,
  onTeleportSpot = null,
  onContinueCast = null,
  onChooseCatch = null,
  onSteerInputChange = null,
  onCancelFishing = null,
  onUpgradeRod = null,
  onMoveFish = null,
  onBuySonar = null,
  onBuyBait = null,
  onEquipBait = null,
  onReelInputChange = null,
  onOpenCodex = null,
  onCloseCodex = null,
  onCloseTicketModal = null,
  onShowTutorial = null,
  sound = null,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  if (hasDom) ensureStyles();

  let codexOvEl = null;
  let ticketOvEl = null;

  let codexOpen = false;
  let ticketOpen = false;
  let activeTab = 'codex';
  let pendingShortcutTab = null;
  let activeFilter = 'all';
  let selectedFishId = catalog[0]?.id || '';
  let studioDarkMode = null;
  let tackleShop = null;
  let selectedGear = '';
  let fishStudioViewport = null;
  let fishStudioModel = null;
  let fishStudioMountedKey = '';
  let thumbHydrateRaf = 0;
  let thumbRequest = 0;
  let lastSnapshot = null;
  let lastTicketSnapshot = null;
  let ticketNotice = '';
  let ticketNoticeIsError = false;
  let buying = false;

  async function submitPurchase(button, action) {
    if (buying) return null;
    buying = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const label = button.querySelector('span') || button;
    const previous = label.textContent;
    label.textContent = '确认中…';
    try {
      return await action();
    } finally {
      buying = false;
      if (button.isConnected) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        label.textContent = previous;
      }
    }
  }

  function cancelThumbHydration() {
    thumbRequest++;
    if (thumbHydrateRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(thumbHydrateRaf);
    }
    thumbHydrateRaf = 0;
  }

  function disposeFishStudio() {
    tackleShop?.dispose();
    tackleShop = null;
    cancelThumbHydration();
    if (fishStudioViewport) {
      try { fishStudioViewport.dispose?.(); } catch {}
      fishStudioViewport = null;
    } else if (fishStudioModel) {
      try { fishStudioModel.dispose?.(); } catch {}
    }
    fishStudioModel = null;
    fishStudioMountedKey = '';
  }

  async function schedule3DThumbHydration(containerEl) {
    cancelThumbHydration();
    if (!containerEl || !codexOpen) return;
    const request = thumbRequest;
    const active = () => request === thumbRequest && codexOpen && containerEl.isConnected;
    const groups = new Map();
    for (const img of containerEl.querySelectorAll('img[data-fish3d-id]')) {
      const item = catalog.find(c => c.id === img.dataset.fish3dId);
      if (!item) continue;
      const unlocked = img.dataset.fish3dUnlocked === '1';
      const key = getFish3DThumbCacheKey(item, unlocked);
      if (!groups.has(key)) groups.set(key, { key, item, unlocked, imgs: [] });
      groups.get(key).imgs.push(img);
    }
    if (!groups.size) return;
    const pictures = await loadFishThumbnails();
    if (!active()) return;
    const setImage = (group, url) => {
      for (const img of group.imgs) {
        img.src = url;
        img.removeAttribute('data-fish3d-id');
        img.parentElement?.querySelector('.lz-fish-thumb-shimmer')?.remove();
      }
    };
    const missing = [];
    for (const group of groups.values()) {
      const url = pictures.get(group.key) || getCachedStudioThumbnail(group.key);
      if (url) setImage(group, url);
      else missing.push(group);
    }
    // 缓存丢失或新增鱼种时，沿用同一模型和取景补拍。每帧只拍一种，同种多尾复用。
    const step = () => {
      thumbHydrateRaf = 0;
      if (!active()) return;
      const group = missing.shift();
      const url = captureFish3DThumb(engine, group.item, group.unlocked);
      if (url) setImage(group, url);
      if (missing.length) thumbHydrateRaf = requestAnimationFrame(step);
    };
    if (missing.length && engine) thumbHydrateRaf = requestAnimationFrame(step);
  }

  function mountSelectedFishInStudio(stageHostEl, stageFrameEl, selItem, unlocked) {
    if (!stageHostEl || !selItem) return;
    const renderer = engine?.renderer || (engine && typeof engine.render === 'function' ? engine : null);
    const isCurio = selItem.rarity === 'curio' || selItem.artType === 'curio';
    const dark = studioDarkMode ?? (selItem.rarity === 'boss' && unlocked);
    const toggle = stageFrameEl?.querySelector('[data-studio-act="theme"]');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(dark));
      toggle.innerHTML = toggle.hasAttribute('data-short') ? (dark ? '日景' : '夜景') :
        `${dark ? SVG_ICONS.sun : SVG_ICONS.moon}<span>${dark ? '日景水光' : '深海暗夜'}</span>`;
      toggle.onclick = () => {
        sound?.playUiClick?.();
        studioDarkMode = !dark;
        mountSelectedFishInStudio(stageHostEl,stageFrameEl,selItem,unlocked);
      };
    }
    if (stageFrameEl) stageFrameEl.classList.toggle('is-dark', dark);
    if (!renderer) {
      const fbUrl = getItemThumb(selItem, unlocked, null);
      stageHostEl.innerHTML = `<img src="${fbUrl}" alt="${escapeHtml(selItem.name)}" style="width:100%;height:100%;object-fit:cover;display:block" />`;
      return;
    }

    const mountKey = `${selItem.id}:${unlocked ? '1' : '0'}`;
    if (fishStudioViewport && fishStudioMountedKey === mountKey) {
      fishStudioViewport.setDarkBackdrop?.(dark, { immediate: true });
      return;
    }

    const bgSpec = getFishStudioBackdropSpec(selItem, unlocked);

    if (!fishStudioViewport) {
      fishStudioViewport = createLiveStudioViewport({
        engine,
        renderer,
        container: stageHostEl,
        darkBackdrop: dark,
        backgroundColor: bgSpec.backgroundColor,
        darkBackgroundColor: 0x0d2233,
        showPedestal: false,
        autoSpin: true,
        autoSpinSpeed: 0.24,
        minFrameIntervalMs: 28,
        maxWidth: 720,
        maxHeight: 480,
        onTick: (dt) => {
          fishStudioModel?.update?.(dt);
        },
      });
    } else {
      fishStudioViewport.setDarkBackdrop?.(dark, { immediate: true });
    }

    const nextModel = createStudioFishModel(selItem, { unlocked, studioWater: true });
    fishStudioModel = nextModel;
    fishStudioViewport.setModel(nextModel, {
      preset: {
        azimuth: isCurio ? 0.56 : 0.16,
        elevation: isCurio ? 0.22 : 0.14,
        distMul: isCurio ? 1.04 : 0.96,
        targetOffsetRatio: [0, 0.0, 0],
      },
      autoFrame: true,
      groundAlign: false,
      disposePrevious: true,
      ownsModel: true,
      immediate: true,
    });
    fishStudioViewport.resize?.();
    fishStudioViewport.start?.();
    fishStudioMountedKey = mountKey;
  }

  const combat = hasDom ? createAnglingHud({
    icons: SVG_ICONS, esc: escapeHtml,
    onReel: onReelInputChange, onSteer: onSteerInputChange,
    onQuit: onCancelFishing, onContinue: onContinueCast, onChoose: onChooseCatch,
    onOpen: onOpenCodex, onHelp: onShowTutorial,
    mountModel: mountSelectedFishInStudio, unmountModel: disposeFishStudio, unlock: exitPointerLockSafe,
  }) : null;

  function buildCodexDom() {
    if (!hasDom || codexOvEl) return;
    codexOvEl = document.createElement('div');
    codexOvEl.className = 'lz-backdrop lz-fish-codex-ov';
    codexOvEl.setAttribute('data-role', 'fishing-codex-modal');
    codexOvEl.hidden = true;
    codexOvEl.addEventListener('click', (e) => {
      if (e.target === codexOvEl) {
        sound?.playUiClick?.();
        closeCodex();
      }
    });
    document.body.appendChild(codexOvEl);
  }

  function buildTicketDom() {
    if (!hasDom || ticketOvEl) return;
    ticketOvEl = document.createElement('div');
    ticketOvEl.className = 'lz-backdrop lz-fish-ticket-ov';
    ticketOvEl.setAttribute('data-role', 'fishing-ticket-modal');
    ticketOvEl.hidden = true;
    ticketOvEl.addEventListener('click', (e) => {
      if (e.target === ticketOvEl) {
        sound?.playUiClick?.();
        closeTicketModal();
      }
    });
    document.body.appendChild(ticketOvEl);
  }

  function updateFishingHud(state) {
    combat?.update(state);
  }

  function showCatchResult(info) {
    combat?.open(info);
  }

  function hideCatchResult() {
    combat?.close();
  }

  function ticketState(report) {
    return !report ? 'loading' : report.stock.some(hasFish) ? 'open' : 'empty';
  }

  function refreshFishingBoard(report,hotspots,forecast) {
    const refreshTickets = ticketOpen && (ticketState(lastTicketSnapshot?.report) !== ticketState(report)
      || lastTicketSnapshot?.report?.day !== report.day);
    if (lastSnapshot) {
      const current = lastSnapshot.sonarHotspots?.find(h=>h.isHotNow);
      const next = hotspots?.find(h=>h.isHotNow);
      const changed = lastSnapshot.forecastText !== forecast || (lastSnapshot.gear?.hasSonar &&
        (current?.spotId !== next?.spotId || current?.bossId !== next?.bossId || current?.bonusLabel !== next?.bonusLabel));
      Object.assign(lastSnapshot,{report,sonarHotspots:hotspots,forecastText:forecast});
      if (changed && codexOpen && activeTab === 'spots') {
        const y = codexOvEl.querySelector('.lz-fish-codex-body').scrollTop;
        renderCodexContent(lastSnapshot);
        codexOvEl.querySelector('.lz-fish-codex-body').scrollTop = y;
        return;
      }
    }
    if (lastTicketSnapshot) lastTicketSnapshot.report = report;
    if (refreshTickets) {
      ticketNotice = '';
      renderTicketContent(lastTicketSnapshot);
      return;
    }
    const parent = ticketOpen ? ticketOvEl : codexOpen ? codexOvEl : null;
    const node = parent?.querySelector('[data-waterboard]');
    if (node) {
      const y = node.querySelector('.lz-water-ranking')?.scrollTop || 0;
      node.outerHTML = fisheryBoard(report, escapeHtml);
      const ranking = parent.querySelector('.lz-water-ranking');
      if (ranking) ranking.scrollTop = y;
    }
  }

  function extractPassState(snapshot) {
    const rawPass = snapshot?.pass || snapshot?.activePass || snapshot?.fishing?.pass || snapshot?.fishing || {};
    const vipUnlimited = Boolean(rawPass.vipUnlimited || rawPass.isVip || rawPass.unlimited);
    const remainingCasts = Math.max(0, Math.floor(Number(rawPass.remainingCasts ?? rawPass.castsLeft ?? 0) || 0));
    const hasPass = vipUnlimited || remainingCasts > 0;
    const label =
      snapshot?.passLabel ||
      rawPass.label ||
      (vipUnlimited ? 'VIP 畅钓中' : remainingCasts > 0 ? `剩余 ${remainingCasts} 杆` : '未购票');
    return { vipUnlimited, remainingCasts, hasPass, label };
  }

  function renderTicketContent(snapshot) {
    if (!hasDom || !ticketOvEl) return;
    lastTicketSnapshot = snapshot || lastTicketSnapshot || {};
    const snap = lastTicketSnapshot;
    const coinsNum = Number.isFinite(Number(snap?.coins)) ? Number(snap.coins) : 0;
    const coinsText = snap?.coinsFormatted ?? String(Math.round(coinsNum));
    const infiniteCoins = Boolean(snap?.infiniteCoins);
    const passInfo = extractPassState(snap);
    const rodLevel = Math.max(1, Number(snap?.activeRod?.level ?? snap?.fishing?.rodLevel) || 1);
    const tiers =
      Array.isArray(ticketTiers) && ticketTiers.length
        ? ticketTiers
        : Array.isArray(snap?.ticketTiers) && snap.ticketTiers.length
          ? snap.ticketTiers
          : DEFAULT_TICKET_TIERS;

    const passBadgeClass = passInfo.vipUnlimited
      ? 'lz-badge-lime'
      : passInfo.remainingCasts > 0
        ? 'lz-badge-jade'
        : '';

    const availability = ticketState(snap.report);
    const notice = availability === 'empty' ? '今日已钓完，零点换鱼。单场票余次保留，日卡继续计时。' : ticketNotice;
    const noticeHtml = notice
      ? `<div class="lz-fish-ticket-notice ${ticketNoticeIsError ? 'is-error' : ''}">
           ${ticketNoticeIsError ? SVG_ICONS.alert : SVG_ICONS.spark}
           <span>${escapeHtml(notice)}</span>
         </div>`
      : '';

    const cardsHtml = tiers
      .map((tier) => {
        const tierId = String(tier.id || '');
        const isVipTier = Boolean(
          tier.vipUnlimited || tier.unlimited || /daypass|vip/i.test(tierId)
        );
        const price = Math.max(0, Math.round(Number(tier.price ?? tier.cost ?? 0) || 0));
        const casts = Math.max(0, Math.floor(Number(tier.casts ?? 0) || 0));
        const canAfford = infiniteCoins || coinsNum >= price;
        const alreadyVip = isVipTier && passInfo.vipUnlimited;
        const priceLabel = alreadyVip ? '已开通' : (!canAfford ? '余额不足' :
          isVipTier ? '开通' : passInfo.remainingCasts ? '加购' : '购票');
        const label = availability === 'loading' ? '同步中' : availability === 'empty' ? '已停售' : `${priceLabel} · ¥${price}`;
        const desc = isVipTier ? '珍稀与鱼王权重 +30%' : '仅上鱼扣次 · 不限时';
        return `<article class="lz-fish-tier-card">
          <div><b>${isVipTier ? 'VIP 畅钓 · 24 小时' : '单场票 · ' + casts + ' 竿'}</b><small>${desc}</small></div>
          <button type="button" data-buy-tier="${escapeHtml(tierId)}" class="lz-btn ${isVipTier ? 'lz-btn-ghost' : 'lz-btn-primary'}" ${availability !== 'open' || alreadyVip || !canAfford ? 'disabled' : ''}>${label}</button>
        </article>`;
      }).join('');

    ticketOvEl.innerHTML = `
      <div class="lz-shell lz-fish-ticket-shell">
        <header class="lz-fish-ticket-head">
          <div>
            <div class="lz-fish-ticket-eyebrow">${SVG_ICONS.ticket}<span>风情港 · 钓场服务台</span></div>
            <h2 class="lz-fish-ticket-title">${SVG_ICONS.fish}<span>百里柳江 · 龙城大钓场</span></h2>
            <div class="lz-fish-ticket-metrics">
              <span class="lz-badge lz-badge-gold lz-fish-num">${SVG_ICONS.coin}<span>柳币 ¥${escapeHtml(coinsText)}</span></span>
              <span class="lz-badge ${passBadgeClass} lz-fish-num">${passInfo.vipUnlimited ? SVG_ICONS.crown : SVG_ICONS.ticket}<span>${escapeHtml(passInfo.label)}</span></span>
              <span class="lz-badge lz-fish-num">${SVG_ICONS.rod}<span>当前 Lv.${rodLevel} 钓竿</span></span>
            </div>
          </div>
          <button type="button" class="lz-close" data-action="close-ticket" aria-label="关闭">${SVG_ICONS.close}</button>
        </header>
        <div class="lz-fish-ticket-body">
          ${noticeHtml}
          <div class="lz-fish-ticket-grid">${cardsHtml}</div>
          ${fisheryBoard(snap.report, escapeHtml)}
        </div>
        <footer class="lz-fish-ticket-foot">
          <span class="lz-fish-ticket-hint"><span class="lz-fish-hint-desk">到空位按 <kbd class="lz-kbd">F</kbd> 甩杆</span><span class="lz-fish-hint-touch">到空位点「钓鱼」甩杆</span> · 公共钓台免费</span>
          <div class="lz-fish-ticket-shortcuts">
            <button type="button" class="lz-btn lz-btn-ghost" data-ticket-shortcut="spots">${SVG_ICONS.pin}<span>全江 5 钓场</span></button>
            <button type="button" class="lz-btn lz-btn-ghost" data-ticket-shortcut="rods">${SVG_ICONS.rod}<span>钓具工坊</span></button>
            <button type="button" class="lz-btn lz-btn-ghost" data-ticket-shortcut="codex">${SVG_ICONS.book}<span>柳江图鉴</span></button>
          </div>
        </footer>
      </div>
    `;

    ticketOvEl.querySelector('[data-action="close-ticket"]').addEventListener('click', () => {
      sound?.playUiClick?.();
      closeTicketModal();
    });

    ticketOvEl.querySelectorAll('[data-buy-tier]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        sound?.playUiClick?.();
        const res = await submitPurchase(btn, () => onBuyPass?.(btn.dataset.buyTier));
        if (!res || !ticketOpen) return;
        ticketNoticeIsError = !res.ok;
        ticketNotice = res.ok ? '购票成功，前往 01–24 号空钓位即可开钓' : res.error;
        renderTicketContent(res.snapshot || lastTicketSnapshot);
      });
    });

    ticketOvEl.querySelectorAll('[data-ticket-shortcut]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-ticket-shortcut') || 'codex';
        sound?.playUiClick?.();
        closeTicketModal();
        if (typeof onOpenCodex === 'function') {
          pendingShortcutTab = targetTab;
          try {
            onOpenCodex(targetTab);
          } finally {
            pendingShortcutTab = null;
          }
        } else {
          openCodex(lastTicketSnapshot, targetTab);
        }
      });
    });
  }

  function openTicketModal(snapshot, { defaultMessage = '' } = {}) {
    if (!hasDom) return;
    buildTicketDom();
    exitPointerLockSafe();
    if (codexOpen) closeCodex();
    ticketNotice = defaultMessage ? String(defaultMessage) : '';
    ticketNoticeIsError = false;
    ticketOpen = true;
    renderTicketContent(snapshot);
    ticketOvEl.hidden = false;
  }

  function closeTicketModal() {
    if (!ticketOpen) return;
    ticketOpen = false;
    if (ticketOvEl) ticketOvEl.hidden = true;
    onCloseTicketModal?.();
  }

  function refreshTicketModal(snapshot) {
    if (ticketOpen) renderTicketContent(snapshot);
  }

  function isTicketModalOpen() {
    return ticketOpen;
  }

  function renderCodexContent(snapshot, selectId = '') {
    if (!hasDom || !codexOvEl) return;
    lastSnapshot = snapshot;
    const fishingData = snapshot?.fishing || { rodLevel: 1, totalCaught: 0, catalog: {}, bestWeightById: {} };
    const caughtMap = fishingData.catalog || {};
    const bestMap = fishingData.bestWeightById || {};
    const totalCaught = Math.max(0, Number(fishingData.totalCaught) || 0);
    const unlockedCount = catalog.reduce((acc, it) => acc + (caughtMap[it.id] ? 1 : 0), 0);
    const coinsText = snapshot?.coinsFormatted ?? String(Math.round(Number(snapshot?.coins) || 0));
    const counts = {
      all: catalog.length,
      common: catalog.filter((x) => x.rarity === 'common').length,
      rare: catalog.filter((x) => x.rarity === 'rare').length,
      curio: catalog.filter((x) => x.rarity === 'curio').length,
      boss: catalog.filter((x) => x.rarity === 'boss').length,
    };

    const validSpots =
      Array.isArray(snapshot?.spots) && snapshot.spots.length
        ? snapshot.spots
        : Array.isArray(spots)
          ? spots
          : [];
    const activeSpotId = String(snapshot?.activeSpotId || '');
    const totalBays = validSpots.reduce((acc, sp) => acc + (Number(sp?.bayCount) || 6), 0);

    const filterChipsHtml =
      activeTab === 'codex'
        ? [
            ['all', `全部 ${counts.all}`],
            ['common', `常见河鲜 ${counts.common}`],
            ['rare', `珍稀江产 ${counts.rare}`],
            ['curio', `柳江盲盒 ${counts.curio}`],
            ['boss', `传说鱼王 ${counts.boss}`],
          ]
            .map(
              ([id, lbl]) =>
                `<button type="button" class="lz-fish-chip ${activeFilter === id ? 'is-active' : ''}" data-filter="${id}">${lbl}</button>`
            )
            .join('')
        : activeTab === 'spots' ? `<span class="lz-badge lz-badge-lime">${escapeHtml(snapshot?.forecastText || '当前江面风平浪静')}</span>` : '';
    const heading = {codex:'柳江鱼类图鉴', spots:'百里柳江 · 钓况', rods:'柳江钓具工坊', tank:'我的鱼缸与鱼护'}[activeTab];

    function buildFishSpecHtml(selItem, snapObj) {
      const fd = snapObj?.fishing || { catalog: {}, bestWeightById: {} };
      const cMap = fd.catalog || {};
      const bMap = fd.bestWeightById || {};
      const aquaList = Array.isArray(snapObj?.aquariumFish) ? snapObj.aquariumFish : [];
      const aquaCap = Number(snapObj?.aquariumCapacity) || 8;
      const inTank = aquaList.some((f) => f && f.id === selItem.id);
      const cnt = Math.max(0, Number(cMap[selItem.id]) || 0);
      const unlocked = cnt > 0;
      const meta = RARITY_META[selItem.rarity] || RARITY_META.common;
      const bestW = Number(bMap[selItem.id]) || 0;
      const isCurio = selItem.rarity === 'curio';
      const bounty = snapObj?.activeBounty || null;
      const isBountyMatch = Boolean(bounty && bounty.fishId === selItem.id);
      const weightRange = Number.isFinite(selItem.minWeight) && Number.isFinite(selItem.maxWeight)
        ? `${selItem.minWeight.toFixed(1)}–${selItem.maxWeight.toFixed(1)} kg`
        : '--';
      const estLenText = isCurio
        ? '柳江奇趣藏品'
        : Number.isFinite(selItem.maxWeight)
          ? `约 ${Math.max(12, Math.round(Math.pow(selItem.maxWeight, 0.36) * 42))} cm`
          : '标准体长';

      const inTankCount = aquaList.filter(f => f.id === selItem.id).length;
      const inCreelCount = (snapObj.fishCreel || []).filter(f => f.id === selItem.id).length;
      const label = isCurio ? '藏品不可放入鱼缸' : inTankCount + inCreelCount
        ? `管理 · 鱼缸 ${inTankCount} 尾 / 鱼护 ${inCreelCount} 尾` : '上鱼后选「收藏」可养在家中';
      const tankBtnHtml = `<button type="button" class="lz-btn lz-btn-ghost" data-show-tank ${isCurio ? 'disabled' : ''}>${SVG_ICONS.tank}<span>${label}</span></button>`;

      return `
        <div class="lz-fish-spec-head">
          <div>
            <h3 class="lz-fish-spec-name">${escapeHtml(unlocked ? selItem.name : '??? 神秘柳江物种')}</h3>
            <div class="lz-fish-spec-badges">
              <span class="lz-badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
              ${unlocked ? `<span class="lz-badge lz-badge-gold lz-fish-num">估价 ¥${selItem.valueCoins}</span>` : '<span class="lz-badge">待解锁</span>'}
              ${inTank ? '<span class="lz-badge lz-badge-lime">鱼缸展示中</span>' : ''}
              ${isBountyMatch ? `<span class="lz-badge lz-badge-gold">今日悬赏 ×${bounty.mult}</span>` : ''}
            </div>
          </div>
          <span class="lz-badge lz-fish-num">${SVG_ICONS.tank}<span>${aquaList.length}/${aquaCap}</span></span>
        </div>
        <div class="lz-fish-spec-stats">
          <div class="lz-fish-spec-stat">
            <span>个人最重纪录</span>
            <strong>${unlocked && bestW > 0 ? `${bestW.toFixed(2)} kg` : weightRange}</strong>
          </div>
          <div class="lz-fish-spec-stat">
            <span>累计钓获</span>
            <strong>${unlocked ? `×${cnt}` : '未捕获'}</strong>
          </div>
          <div class="lz-fish-spec-stat">
            <span>参考体型</span>
            <strong>${escapeHtml(estLenText)}</strong>
          </div>
        </div>
        <p class="lz-fish-spec-desc">${escapeHtml(unlocked ? selItem.desc : '尚未在百里柳江成功捕获该物种，请根据下方栖息线索前往对应钓台或游艇深水区探索。')}</p>
        <div class="lz-fish-spec-habitat">${SVG_ICONS.pin}<span>栖息线索：${escapeHtml(selItem.spotHint || '百里柳江五大亲水钓台及岸边野钓')}</span></div>
        <div class="lz-fish-spec-actions">${tankBtnHtml}</div>
      `;
    }

    let bodyHtml = '';
    if (activeTab === 'codex') {
      const items = activeFilter === 'all' ? catalog : catalog.filter((x) => x.rarity === activeFilter);
      if (!items.some((x) => x.id === selectedFishId)) {
        const firstUnlocked = items.find((x) => (Number(caughtMap[x.id]) || 0) > 0);
        selectedFishId = (firstUnlocked || items[0] || catalog[0])?.id || '';
      }
      const selItem = catalog.find((x) => x.id === selectedFishId) || items[0] || catalog[0];
      const aquaSet = new Set((Array.isArray(snapshot?.aquariumFish) ? snapshot.aquariumFish : []).map((f) => f?.id));
      const pct = catalog.length ? Math.round((unlockedCount / catalog.length) * 100) : 0;
      const bounty = snapshot?.activeBounty || null;
      const hasRenderer = Boolean(engine?.renderer || (engine && typeof engine.render === 'function'));

      const cardsHtml = items
        .map((it) => {
          const cnt = Math.max(0, Number(caughtMap[it.id]) || 0);
          const unlocked = cnt > 0;
          const meta = RARITY_META[it.rarity] || RARITY_META.common;
          const isSel = it.id === selectedFishId;
          const inTank = aquaSet.has(it.id);
          const bestW = Number(bestMap[it.id]) || 0;
          const footLeft = unlocked
            ? `×${cnt}${bestW > 0 ? ` · ${bestW.toFixed(2)}kg` : ''}`
            : '点击看线索';
          const footRight = unlocked ? `¥${it.valueCoins}` : '未解锁';

          const cacheKey = getFish3DThumbCacheKey(it, unlocked);
          const cached3d = hasRenderer && typeof getCachedStudioThumbnail === 'function' ? getCachedStudioThumbnail(cacheKey) : null;
          const imgHtml = cached3d
            ? `<img src="${cached3d}" alt="${escapeHtml(unlocked ? it.name : '未解锁图鉴')}" />`
            : hasRenderer
              ? `<div class="lz-fish-thumb-shimmer"></div><img data-fish3d-id="${escapeHtml(it.id)}" data-fish3d-unlocked="${unlocked ? '1' : '0'}" alt="${escapeHtml(unlocked ? it.name : '未解锁图鉴')}" />`
              : `<img src="${getItemThumb(it, unlocked, null)}" alt="${escapeHtml(unlocked ? it.name : '未解锁图鉴')}" />`;

          return `
            <article class="lz-card lz-fish-entry ${unlocked ? '' : 'is-locked'} ${isSel ? 'is-selected' : ''}" data-select-fish="${escapeHtml(it.id)}">
              <div class="lz-fish-entry-thumb">
                ${imgHtml}
                ${inTank ? '<span class="lz-fish-tank-tag">在鱼缸</span>' : ''}
              </div>
              <div class="lz-fish-entry-top">
                <span class="lz-fish-entry-name">${escapeHtml(unlocked ? it.name : '??? 神秘江获')}</span>
                <span class="lz-badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
              </div>
              <div class="lz-fish-entry-foot">
                <span>${escapeHtml(footLeft)}</span>
                <span>${escapeHtml(footRight)}</span>
              </div>
            </article>
          `;
        })
        .join('');

      const bountyStripHtml = bounty
        ? `<div class="lz-fish-bounty-strip">
             <span>${SVG_ICONS.spark} 渔协悬赏 · <strong>${escapeHtml(bounty.npc)}</strong> 急求「<strong>${escapeHtml(bounty.fishName)}</strong>」（${escapeHtml(bounty.hint)}）</span>
             <span class="lz-badge lz-badge-lime lz-fish-num">估价 ×${bounty.mult}</span>
           </div>`
        : '';

      bodyHtml = `
        <div class="lz-fish-studio-layout">
          <section class="lz-fish-studio-col">
            <div class="lz-fish-stage-frame" data-el="fishStageFrame">
              <div class="lz-fish-stage-host" data-el="fishStageHost"></div>
              <div class="lz-fish-stage-controls">
                <button type="button" class="lz-fish-stage-btn" data-studio-act="theme">${studioDarkMode ? SVG_ICONS.sun : SVG_ICONS.moon}<span>${studioDarkMode ? '日景水光' : '深海暗夜'}</span></button>
                <button type="button" class="lz-fish-stage-btn" data-studio-act="reset">${SVG_ICONS.reset}<span>重置视角</span></button>
              </div>
              <span class="lz-fish-stage-hint">${SVG_ICONS.orbit}<span class="lz-fish-hint-desk">360° 拖拽赏鱼 · 滚轮缩放</span><span class="lz-fish-hint-touch">单指旋转 · 双指缩放</span></span>
            </div>
            <div class="lz-fish-spec-card" data-el="fishSpecCard">
              ${selItem ? buildFishSpecHtml(selItem, snapshot) : ''}
            </div>
          </section>
          <section class="lz-fish-catalog-col" data-el="fishCatalogCol">
            <div class="lz-fish-progress-bar-box">
              <div class="lz-fish-progress-top">
                <span>百里柳江物种收集度</span>
                <span class="lz-fish-num">${unlockedCount} / ${catalog.length}（${pct}%）</span>
              </div>
              <div class="lz-fish-progress-track"><div class="lz-fish-progress-fill" style="width:${pct}%"></div></div>
            </div>
            ${bountyStripHtml}
            <div class="lz-fish-catalog-grid">${cardsHtml}</div>
          </section>
        </div>
      `;
    } else if (activeTab === 'tank') {
      bodyHtml = '<div class="lz-creel"></div>';
    } else if (activeTab === 'spots') {
      const gearState = snapshot?.gear || { hasSonar: false, baits: {}, activeBaitId: '' };
      const hotspots = Array.isArray(snapshot?.sonarHotspots) ? snapshot.sonarHotspots : [];
      const hotSpot = hotspots.find((h) => h.isHotNow) || hotspots[0] || null;
      const sonarBannerHtml = gearState.hasSonar && hotSpot
        ? `<div class="lz-fish-sonar-banner">
             <span style="display:inline-flex;align-items:center;gap:7px">${SVG_ICONS.radar}<span>声呐锁定 <strong>${escapeHtml(hotSpot.spotName)}</strong> · ${escapeHtml(hotSpot.bossName)}（${escapeHtml(hotSpot.bonusLabel)}）</span></span>
             <button type="button" class="lz-btn lz-btn-primary" style="padding:5px 11px;font-size:12px" data-teleport-spot="${escapeHtml(hotSpot.spotId)}">${SVG_ICONS.pin}<span>前往热点</span></button>
           </div>`
        : `<div class="lz-fish-sonar-banner" style="background:var(--lz-surface-soft);box-shadow:none">
             <span style="display:inline-flex;align-items:center;gap:7px">${SVG_ICONS.radar}<span>装备便携声呐可追踪鱼王，热点随天气和放鱼余量变化。</span></span>
             <button type="button" class="lz-btn lz-btn-ghost" style="padding:5px 11px;font-size:12px" data-tab="rods">前往钓具工坊</button>
           </div>`;
      bodyHtml = `
        ${fisheryBoard(snapshot?.report, escapeHtml)}
        ${sonarBannerHtml}
        <div class="lz-fish-wild-banner">
          <span class="lz-fish-wild-banner-l">${SVG_ICONS.wave}<span>随地亲水野钓已开放：沿百里柳江任意开阔岸边步行靠近水面，<span class="lz-fish-hint-desk">按 <kbd class="lz-kbd">F</kbd></span><span class="lz-fish-hint-touch">点击互动</span> 即可免费支起马扎挥杆！派对游艇船尾更享江心深水鱼王 +30%！</span></span>
          <span class="lz-badge lz-badge-jade lz-fish-num">全江 ${validSpots.length} 钓台 · ${totalBays} 席钓位</span>
        </div>
        <div class="lz-fish-spots-grid">
          ${validSpots
            .map((sp) => {
              const isCurrent = Boolean(activeSpotId && sp.id === activeSpotId);
              const isFree = Boolean(sp.free);
              const bays = Number(sp.bayCount) || 6;
              const isSonarHot = Boolean(gearState.hasSonar && hotSpot && hotSpot.spotId === sp.id);
              return `
                <article class="lz-card lz-fish-spot-card ${isCurrent ? 'is-current' : ''}">
                  <div>
                    <div class="lz-fish-spot-card-top">
                      <div class="lz-fish-spot-card-badges">
                        <span class="lz-badge ${isFree ? 'lz-badge-jade' : 'lz-badge-gold'}">${isFree ? '免费开放' : '大钓场 · 日卡可用'}</span>
                        <span class="lz-badge lz-fish-num">${bays} 席钓位</span>
                        ${isSonarHot ? '<span class="lz-badge lz-badge-lime">声呐锁定 · 鱼王潮汐</span>' : ''}
                        ${isCurrent ? '<span class="lz-badge lz-badge-lime">当前所在</span>' : ''}
                      </div>
                    </div>
                    <h3 class="lz-fish-spot-card-name">${escapeHtml(sp.fullName || sp.name)}</h3>
                    <div class="lz-fish-spot-card-bonus">${SVG_ICONS.spark}<span>${escapeHtml(sp.bonusText || '全天候亲水垂钓')}</span></div>
                    <p class="lz-fish-spot-card-desc" style="margin-top:7px">${escapeHtml(sp.desc || '')}</p>
                  </div>
                  <div class="lz-fish-spot-card-foot">
                    <span class="lz-fish-spot-meta">${escapeHtml(sp.district || '百里柳江亲水岸线')}</span>
                    <button type="button" class="lz-btn lz-btn-primary" data-teleport-spot="${escapeHtml(sp.id)}">
                      ${SVG_ICONS.pin}
                      <span>一键前往</span>
                    </button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
    } else {
      bodyHtml = '<div class="lz-tackle"></div>';
    }

    const spotsStripCols = Math.max(1, Math.min(5, validSpots.length || 1));
    const spotsStripHtml = activeTab !== 'tank' && activeTab !== 'rods' && validSpots.length
      ? `<footer class="lz-fish-spots-strip" style="--lz-fish-spots-cols:${spotsStripCols}">${validSpots
          .map((sp) => {
            const isFree = Boolean(sp.free);
            const isCurrent = Boolean(activeSpotId && sp.id === activeSpotId);
            const bays = Number(sp.bayCount) || 6;
            return `<button type="button" class="lz-fish-spot-pill ${isCurrent ? 'is-current' : ''}" data-teleport-spot="${escapeHtml(sp.id)}" title="点击传送至 ${escapeHtml(sp.fullName || sp.name)}"><strong>${escapeHtml(sp.shortName || sp.name)}</strong><span>${escapeHtml(sp.bonusText || '全天候亲水垂钓')}</span><em class="lz-fish-spot-pill-tag ${isFree ? '' : 'is-vip'}">${isFree ? `免费 · ${bays}席` : `VIP · ${bays}席`}</em></button>`;
          })
          .join('')}</footer>`
      : '';

    // 切换非图鉴页签或重新渲染外壳前，严格释放上一帧 3D 展台资源，确保 +0 geo / +0 tex
    disposeFishStudio();

    codexOvEl.innerHTML = `
      <div class="lz-shell lz-fish-codex-shell" data-panel="${activeTab}">
        <header class="lz-fish-codex-head">
          <div class="lz-fish-codex-title-wrap">
            <h2 class="lz-fish-codex-title">${SVG_ICONS.fish}<span>${heading}</span></h2>
            <div class="lz-fish-codex-metrics">
              <span class="lz-badge lz-badge-lime lz-fish-num">图鉴 ${unlockedCount} / ${catalog.length}</span>
              <span class="lz-badge lz-fish-num">累计钓获 ${totalCaught}</span>
              <span class="lz-badge lz-badge-gold lz-fish-num">柳币 ¥${escapeHtml(coinsText)}</span>
            </div>
          </div>
          <button type="button" class="lz-close" data-action="close-codex" aria-label="关闭">${SVG_ICONS.close}</button>
        </header>
        <div class="lz-fish-codex-nav">
          <div class="lz-fish-tabs">
            <button type="button" class="lz-fish-tab ${activeTab === 'codex' ? 'is-active' : ''}" data-tab="codex">${SVG_ICONS.book}<span>柳江图鉴</span></button>
            <button type="button" class="lz-fish-tab ${activeTab === 'spots' ? 'is-active' : ''}" data-tab="spots">${SVG_ICONS.pin}<span>鱼情与榜单</span></button>
            <button type="button" class="lz-fish-tab ${activeTab === 'rods' ? 'is-active' : ''}" data-tab="rods">${SVG_ICONS.rod}<span>钓具工坊</span></button>
            <button type="button" class="lz-fish-tab ${activeTab === 'tank' ? 'is-active' : ''}" data-tab="tank">${SVG_ICONS.tank}<span>鱼缸与鱼护</span></button>
          </div>
          ${filterChipsHtml ? `<div class="lz-fish-filters">${filterChipsHtml}</div>` : ''}
        </div>
        <div class="lz-fish-codex-body ${activeTab === 'codex' ? 'is-studio' : ''}">${bodyHtml}</div>
        ${spotsStripHtml}
      </div>
    `;

    if (activeTab === 'tank') {
      mountFishCollection(codexOvEl.querySelector('.lz-creel'), snapshot, {
        selectId, move: onMoveFish, onChange: snap => { lastSnapshot = snap; },
        hydrate: schedule3DThumbHydration, escape: escapeHtml,
      });
    }

    // 挂载 360° 实时 3D 活鱼展台 & 分帧渐进渲染真 3D 图鉴缩略图
    if (activeTab === 'codex') {
      const stageHostEl = codexOvEl.querySelector('[data-el="fishStageHost"]');
      const stageFrameEl = codexOvEl.querySelector('[data-el="fishStageFrame"]');
      const specCardEl = codexOvEl.querySelector('[data-el="fishSpecCard"]');
      const catalogColEl = codexOvEl.querySelector('[data-el="fishCatalogCol"]');
      const bindSpecActions = () => {
        specCardEl?.querySelector('[data-show-tank]')?.addEventListener('click', () => {
          activeTab = 'tank';
          renderCodexContent(lastSnapshot, selectedFishId);
        });
      };

      const initialItem = catalog.find((c) => c.id === selectedFishId) || catalog[0];
      if (initialItem) {
        const initUnlocked = (Number(caughtMap[initialItem.id]) || 0) > 0;
        mountSelectedFishInStudio(stageHostEl, stageFrameEl, initialItem, initUnlocked);
        bindSpecActions();
      }
      schedule3DThumbHydration(catalogColEl);

      codexOvEl.querySelectorAll('[data-select-fish]').forEach((card) => {
        card.addEventListener('click', () => {
          const fid = card.getAttribute('data-select-fish');
          if (!fid || fid === selectedFishId) return;
          sound?.playUiClick?.();
          selectedFishId = fid;
          codexOvEl.querySelectorAll('[data-select-fish]').forEach((el) => {
            el.classList.toggle('is-selected', el.getAttribute('data-select-fish') === fid);
          });
          const item = catalog.find((c) => c.id === fid);
          if (!item) return;
          const cMapNow = lastSnapshot?.fishing?.catalog || caughtMap;
          const unlockedNow = (Number(cMapNow[item.id]) || 0) > 0;
          if (specCardEl) {
            specCardEl.innerHTML = buildFishSpecHtml(item, lastSnapshot || snapshot);
            bindSpecActions();
          }
          mountSelectedFishInStudio(stageHostEl, stageFrameEl, item, unlockedNow);
        });
      });

      codexOvEl.querySelector('[data-studio-act="reset"]')?.addEventListener('click', () => {
        sound?.playUiClick?.();
        const item = catalog.find((c) => c.id === selectedFishId);
        const isCurio = item?.rarity === 'curio' || item?.artType === 'curio';
        fishStudioViewport?.setCameraPreset?.({
          azimuth: isCurio ? 0.56 : 0.16,
          elevation: isCurio ? 0.22 : 0.14,
          distMul: isCurio ? 1.04 : 0.96,
          targetOffsetRatio: [0, 0.0, 0],
        });
      });
    }

    codexOvEl.querySelector('[data-action="close-codex"]').addEventListener('click', () => {
      sound?.playUiClick?.();
      closeCodex();
    });

    codexOvEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.playUiClick?.();
        activeTab = btn.getAttribute('data-tab') || 'codex';
        renderCodexContent(lastSnapshot);
      });
    });

    codexOvEl.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.playUiClick?.();
        activeFilter = btn.getAttribute('data-filter') || 'all';
        renderCodexContent(lastSnapshot);
      });
    });

    if (activeTab === 'rods') {
      tackleShop = mountTackleShop({
        root:codexOvEl.querySelector('.lz-tackle'), snapshot, rods, model:makeTackleModel,
        engine, initial:selectedGear, escape:escapeHtml,
        onSelect(item) { selectedGear = item.id; },
        async onAction(btn) {
          sound?.playUiClick?.();
          const res = await submitPurchase(btn, () => {
            const d = btn.dataset;
            if (d.upgradeLevel) return onUpgradeRod?.(+d.upgradeLevel);
            if (d.buySonar !== undefined) return onBuySonar?.();
            if (d.buyBait) return onBuyBait?.(d.buyBait);
            return onEquipBait?.(d.equipBait);
          });
          if (!res?.snapshot || !codexOpen) return;
          const y = codexOvEl.querySelector('.lz-fish-codex-body').scrollTop;
          renderCodexContent(res.snapshot);
          codexOvEl.querySelector('.lz-fish-codex-body').scrollTop = y;
        },
      });
    }

    codexOvEl.querySelectorAll('[data-teleport-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spotId = btn.getAttribute('data-teleport-spot');
        if (!spotId) return;
        sound?.playUiClick?.();
        closeCodex();
        onTeleportSpot?.(spotId);
      });
    });
  }

  function openCodex(snapshot, tab = 'codex') {
    if (!hasDom) return;
    buildCodexDom();
    exitPointerLockSafe();
    if (ticketOpen) closeTicketModal();
    const resolvedTab = pendingShortcutTab || tab;
    pendingShortcutTab = null;
    activeTab = ['rods', 'spots', 'tank'].includes(resolvedTab) ? resolvedTab : 'codex';
    selectedGear = '';
    codexOpen = true;
    codexOvEl.hidden = false;
    renderCodexContent(snapshot);
  }

  function closeCodex() {
    if (!codexOpen) return;
    codexOpen = false;
    disposeFishStudio();
    if (codexOvEl) codexOvEl.hidden = true;
    onCloseCodex?.();
  }

  function isCodexOpen() {
    return codexOpen;
  }

  function isResultOpen() {
    return Boolean(combat?.isOpen());
  }

  function hideAll() {
    updateFishingHud(null);
    hideCatchResult();
    if (codexOpen) closeCodex();
    if (ticketOpen) closeTicketModal();
  }

  function dispose() {
    disposeFishStudio();
    hideAll();
    combat?.dispose();
    codexOvEl?.remove?.();
    ticketOvEl?.remove?.();
    codexOvEl = null;
    ticketOvEl = null;
  }

  return {
    updateFishingHud,
    refreshFishingBoard,
    showCatchResult,
    hideCatchResult,
    openCodex,
    closeCodex,
    refreshCodex: (snapshot) => {
      if (codexOpen) renderCodexContent(snapshot);
    },
    isCodexOpen,
    isResultOpen,
    openTicketModal,
    closeTicketModal,
    refreshTicketModal,
    isTicketModalOpen,
    hideAll,
    dispose,
  };
}

// ============================================================================
// 五套住宅共用同一组赏鱼控件。
export function createAquariumViewerUI(options = {}) {
  if (typeof document !== 'undefined' && document.body) ensureStyles();
  return createTankViewer({ ...options, escape: escapeHtml, icons: SVG_ICONS });
}
