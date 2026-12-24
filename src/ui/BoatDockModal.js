/**
 * 网上柳州（LIUZHOU ONLINE）· 「百里柳江私家船坞」实时 3D 交互展台（BoatDockModal）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop 轻潮漫画体系）：
 * - 实时 3D 交互展台（LiveStudioViewport）：复用主引擎 WebGLRenderer（0 第二 WebGLRenderer），
 *   360° 鼠标/触控旋转 + 滚轮缩放 + 预设机位切换 + 昼/夜灯光切换 + 模拟柳江轻波起伏动效
 * - 支持独立弹窗模式（码头按 F `open(dock)`）与嵌入式容器模式（`mountIntoContainer(hostEl)` /
 *   `unmountFromContainer()` 供「柳州生活中心 (B)」Tab 4 直接挂载，切换页签立即停帧释放 GPU）
 * - 0 系统 Emoji：全量使用 20×20 线性 SVG；#ccf73a 荧光青柠严格配 #14181f 炭黑字
 * - Z-Index 严格使用 var(--lz-z-modal, 56)，动态数值开启 tabular-nums
 */

import {
  WATERCRAFT_CATALOG,
  PRIVATE_BOAT_DOCKS,
  createWatercraftPreviewModel,
} from '../game/WatercraftSystem.js';
import {
  createLiveStudioViewport,
  captureStudioThumbnail,
} from './LiveStudioViewport.js';

const STYLE_ID = 'lz-boat-dock-modal-style-v2';
const THUMB_CACHE = new Map();
const INK = '#14181f';

const SVG = Object.freeze({
  close: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  anchor: `<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="4.8" r="1.8"/><path d="M10 6.6V17M6.5 9.2h7M4.2 12.6A5.8 5.8 0 0 0 15.8 12.6"/><path d="M3.5 13.5l.7-1.1 1.2.6M16.5 13.5l-.7-1.1-1.2.6"/></svg>`,
  wave: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.5c1.8-1.6 3.4-1.6 5 0s3.2 1.6 5 0 3.2-1.6 5 0"/><path d="M2.5 13.2c1.8-1.6 3.4-1.6 5 0s3.2 1.6 5 0 3.2-1.6 5 0"/></svg>`,
  coin: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><path d="M8 7.6l2 2.4 2-2.4M10 10v4M7.8 11.4h4.4"/></svg>`,
  pin: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17s5-4.3 5-8.2A5 5 0 0 0 5 8.8C5 12.7 10 17 10 17z"/><circle cx="10" cy="8.8" r="1.8"/></svg>`,
  users: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="7" r="2.4"/><circle cx="13.5" cy="7.5" r="2"/><path d="M3 16c.5-2.6 2.2-4 4.5-4s4 1.4 4.5 4M11.8 12.6c.6-.2 1.2-.3 1.9-.3 1.8 0 3.2 1.2 3.7 3.7"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.4l3.6 3.6 7.4-7.8"/></svg>`,
  sail: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13.5h12l-1.6 3H5.6L4 13.5z"/><path d="M10 13.5V4l5.2 7.2H10"/></svg>`,
  camera: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5.5" width="15" height="10.5" rx="2.2"/><path d="M7 5.5l1.2-2h3.6l1.2 2"/><circle cx="10" cy="10.8" r="2.7"/></svg>`,
  moon: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.6 12.6A6.4 6.4 0 0 1 7.4 4.4a6.6 6.6 0 1 0 8.2 8.2z"/></svg>`,
  sun: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="3.4"/><path d="M10 2.6v1.8M10 15.6v1.8M2.6 10h1.8M15.6 10h1.8M4.8 4.8l1.3 1.3M13.9 13.9l1.3 1.3M15.2 4.8l-1.3 1.3M6.1 13.9l-1.3 1.3"/></svg>`,
  orbit: `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="10" cy="10" rx="7.5" ry="3.6"/><path d="M13.5 5.2l2.2 1.2-1.2 2.2"/></svg>`,
});

const CAMERA_VIEWS = Object.freeze([
  { id: 'hero_34', label: '3/4 全景', preset: 'hero_34' },
  { id: 'rear_34', label: '船尾派对区', preset: 'rear_34' },
  { id: 'top_angle', label: '俯瞰甲板', preset: 'top_angle' },
]);

function resolveCraftCameraPreset(craftId, camViewId) {
  const isGrand = craftId === 'party_yacht' || craftId === 'yaobu_huafang';
  if (!isGrand) return camViewId || 'hero_34';
  if (camViewId === 'rear_34') {
    return { azimuth: -2.42, elevation: 0.32, distMul: craftId === 'party_yacht' ? 1.06 : 1.04 };
  }
  if (camViewId === 'top_angle') {
    return { azimuth: 0.72, elevation: 0.68, distMul: craftId === 'party_yacht' ? 1.14 : 1.10 };
  }
  return { azimuth: 0.68, elevation: 0.25, distMul: craftId === 'party_yacht' ? 1.02 : 1.00 };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function captureWatercraft3DThumb(craft, engineOrRenderer, night = false) {
  const renderer =
    engineOrRenderer?.renderer ||
    (engineOrRenderer && typeof engineOrRenderer.render === 'function' ? engineOrRenderer : null);
  if (!renderer || typeof captureStudioThumbnail !== 'function') return null;
  const preset = resolveCraftCameraPreset(craft.id, 'hero_34');
  const bgByCraft = {
    efoil_board: 0xe6f8e2,
    jet_ski: 0xffe8ec,
    yaobu_huafang: 0xfff3d6,
    party_yacht: 0xdff3fa,
  };
  const cacheKey = `wc3d_thumb_v2:${craft.id}:${night ? 'night' : 'day'}`;
  try {
    return captureStudioThumbnail(
      renderer,
      () => createWatercraftPreviewModel(craft.id, { nightMix: night ? 1.0 : 0.16 }),
      {
        cacheKey,
        width: 280,
        height: 150,
        backgroundColor: night ? 0x101c2d : (bgByCraft[craft.id] || 0xeaf0f6),
        darkBackdrop: Boolean(night),
        azimuth: Number.isFinite(preset?.azimuth) ? preset.azimuth : 0.66,
        elevation: Number.isFinite(preset?.elevation) ? preset.elevation : 0.24,
        fov: 28,
        distMul: Number.isFinite(preset?.distMul) ? preset.distMul : 1.04,
        fillRatio: 1.52,
        groundAlign: true,
        groundShadow: true,
        disposeModel: true,
        quality: 0.88,
      }
    );
  } catch {
    return null;
  }
}

// 无 WebGLRenderer 时的降级 2D Neo-Pop 船艇缩略图（WebGL 可用时优先使用真 3D 棚拍缩略图）
function renderWatercraftMiniThumb(craft) {
  const key = `wc_mini_thumb_v2:${craft.id}`;
  if (THUMB_CACHE.has(key)) return THUMB_CACHE.get(key);
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return '';

  const W = 240;
  const H = 120;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return '';

  const themes = {
    efoil_board: ['#e8f8e0', '#cbf1d4', '#ccf73a'],
    jet_ski: ['#ffe6e8', '#ffd2d9', '#ff4d5a'],
    yaobu_huafang: ['#fff4d8', '#ffe1ad', '#f59e0b'],
    party_yacht: ['#dff4fa', '#bfe8f5', '#00b894'],
  };
  const [topHex, botHex, accentHex] = themes[craft.id] || themes.efoil_board;

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, botHex);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  g.fillStyle = 'rgba(56, 189, 248, 0.20)';
  g.fillRect(0, H * 0.68, W, H * 0.32);

  g.save();
  g.translate(W * 0.5, H * 0.56);
  g.scale(0.64, 0.64);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 3.6;

  if (craft.id === 'efoil_board') {
    g.fillStyle = '#1f2937';
    g.fillRect(-10, -2, 16, 44);
    g.strokeRect(-10, -2, 16, 44);
    g.fillStyle = '#ccf73a';
    g.fillRect(-56, 36, 112, 11);
    g.strokeRect(-56, 36, 112, 11);
    g.fillStyle = '#181e28';
    g.beginPath();
    g.moveTo(-98, -6);
    g.quadraticCurveTo(0, -18, 108, -14);
    g.lineTo(94, 4);
    g.lineTo(-92, 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#ccf73a';
    g.fillRect(-62, -11, 116, 8);
    g.strokeRect(-62, -11, 116, 8);
  } else if (craft.id === 'jet_ski') {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(-108, 22);
    g.lineTo(78, 22);
    g.quadraticCurveTo(116, 12, 112, -4);
    g.lineTo(38, -28);
    g.lineTo(-36, -12);
    g.lineTo(-98, -2);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#ff4d5a';
    g.beginPath();
    g.moveTo(-96, 10);
    g.lineTo(86, 4);
    g.lineTo(72, 18);
    g.lineTo(-102, 18);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#181e28';
    g.fillRect(-68, -20, 74, 18);
    g.strokeRect(-68, -20, 74, 18);
    g.fillStyle = '#ccf73a';
    g.fillRect(18, -42, 26, 14);
    g.strokeRect(18, -42, 26, 14);
  } else if (craft.id === 'yaobu_huafang') {
    g.fillStyle = '#5c2c22';
    g.beginPath();
    g.moveTo(-116, 14);
    g.lineTo(-98, 36);
    g.lineTo(96, 36);
    g.lineTo(122, 6);
    g.lineTo(94, 12);
    g.lineTo(-98, 12);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#9e2a26';
    for (const px of [-68, -18, 32, 74]) {
      g.fillRect(px, -36, 9, 48);
      g.strokeRect(px, -36, 9, 48);
    }
    g.fillStyle = '#e4b23c';
    g.beginPath();
    g.moveTo(-106, -34);
    g.quadraticCurveTo(4, -58, 106, -34);
    g.lineTo(88, -56);
    g.lineTo(-82, -56);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#ff9f43';
    for (const lx of [-80, 0, 82]) {
      g.beginPath();
      g.arc(lx, -22, 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  } else {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(-124, 12);
    g.lineTo(-116, 36);
    g.lineTo(98, 36);
    g.lineTo(132, 6);
    g.lineTo(84, 4);
    g.lineTo(-124, 12);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#2d5872';
    g.beginPath();
    g.moveTo(-88, 6);
    g.lineTo(-82, -22);
    g.lineTo(54, -22);
    g.lineTo(78, 5);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(-74, -44, 114, 22);
    g.strokeRect(-74, -44, 114, 22);
    g.fillStyle = '#ccf73a';
    g.fillRect(-78, -24, 126, 6);
    g.strokeRect(-78, -24, 126, 6);
    g.fillStyle = '#181e28';
    g.beginPath();
    g.moveTo(-58, -44);
    g.lineTo(-32, -62);
    g.lineTo(42, -62);
    g.lineTo(52, -44);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();

  g.fillStyle = accentHex;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(16, 16, 6, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  const url = cv.toDataURL('image/png');
  THUMB_CACHE.set(key, url);
  return url;
}

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .lz-bd-ov {
      position: fixed;
      inset: 0;
      z-index: var(--lz-z-modal, 56);
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      padding: 16px;
      background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      font-family: var(--font-ui, sans-serif);
    }
    .lz-bd-ov[hidden] { display: none; }
    .lz-bd-shell {
      width: min(96vw, 1060px);
      max-height: min(92vh, calc(100dvh - 16px));
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .lz-bd-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px 12px;
      background: var(--lz-white, #ffffff);
      border-bottom: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
    }
    .lz-bd-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: 900 11px/1 var(--font-display, sans-serif);
      letter-spacing: 0.08em;
      color: var(--lz-jade-ink, #0c6b58);
      text-transform: uppercase;
    }
    .lz-bd-title {
      margin: 4px 0 0;
      display: flex;
      align-items: center;
      gap: 8px;
      font: 900 20px/1.15 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-metrics {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .lz-bd-num { font-variant-numeric: tabular-nums; }

    /* 内容根容器（独立弹窗与嵌入式生活中心 Tab 4 100% 复用） */
    .lz-bd-root {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      background: var(--lz-bg, #f4f6f9);
      font-family: var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-root.is-embedded {
      background: transparent;
    }
    .lz-bd-dock-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px 16px;
      background: var(--lz-surface-soft, #eef2f7);
      border-bottom: 1.5px solid var(--lz-border-soft, #cbd5e1);
      flex: none;
    }
    .lz-bd-root.is-embedded .lz-bd-dock-bar {
      border-radius: var(--lz-r-md, 12px);
      border: 2px solid var(--lz-ink, #14181f);
      margin-bottom: 12px;
      background: var(--lz-white, #ffffff);
    }
    .lz-bd-dock-pills {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .lz-bd-dock-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 11px;
      border-radius: var(--lz-r-pill, 999px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 800 12px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      transition: transform 0.1s ease, background 0.12s ease;
    }
    .lz-bd-dock-pill:hover { background: var(--lz-surface-hover, #e6ebf2); }
    .lz-bd-dock-pill.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
    }

    .lz-bd-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 10px 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lz-bd-root.is-embedded .lz-bd-body {
      padding: 0;
      overflow: visible;
    }

    .lz-bd-notice {
      padding: 9px 13px;
      border-radius: var(--lz-r-md, 12px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-lime-soft, #f7fee0);
      font: 800 12.5px/1.4 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-notice.is-error {
      background: #fff1f2;
      border-color: var(--lz-coral, #ff4d5a);
      color: #9f1239;
    }

    /* 双栏主展厅：左实时 3D 转盘 + 4 槽位切换条，右船艇档案与操作 */
    .lz-bd-stage-layout {
      display: grid;
      grid-template-columns: minmax(0, 1.34fr) minmax(300px, 0.92fr);
      gap: 14px;
      align-items: stretch;
    }
    @media (max-width: 768px) and (orientation: portrait) {
      .lz-bd-stage-layout { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    }
    @media (max-height: 520px) and (orientation: landscape) {
      .lz-bd-ov { padding: 6px 10px; }
      .lz-bd-shell { max-height: calc(100dvh - 12px); }
      .lz-bd-head { padding: 7px 14px 6px; gap: 8px; align-items: center; }
      .lz-bd-eyebrow { display: none; }
      .lz-bd-title { margin: 0; font-size: 15px; }
      .lz-bd-metrics { margin-top: 3px; gap: 5px; }
      .lz-bd-dock-bar { padding: 5px 12px; gap: 6px; }
      .lz-bd-dock-pill { padding: 4px 8px; font-size: 11px; }
      .lz-bd-body { padding: 7px 12px 9px; gap: 6px; }
      .lz-bd-stage-layout {
        grid-template-columns: minmax(0, 1.15fr) minmax(240px, 0.95fr);
        gap: 10px;
      }
      .lz-bd-viewport-card,
      .lz-bd-root.is-embedded .lz-bd-viewport-card {
        height: clamp(134px, 44dvh, 210px);
        min-height: 134px;
      }
    }

    .lz-bd-stage-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .lz-bd-viewport-card {
      position: relative;
      height: clamp(216px, 34vh, 320px);
      min-height: 216px;
      border-radius: var(--lz-r-lg, 16px);
      border: 2.5px solid var(--lz-ink, #14181f);
      background: #e9eef5;
      box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
      overflow: hidden;
    }
    .lz-bd-root.is-embedded .lz-bd-viewport-card {
      height: clamp(216px, 34vh, 300px);
      min-height: 216px;
    }
    .lz-bd-viewport-card.is-night {
      background: #101522;
    }
    .lz-bd-vp-mount {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .lz-bd-vp-fallback {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .lz-bd-vp-top-left {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 3;
      display: flex;
      align-items: center;
      gap: 6px;
      pointer-events: none;
    }
    .lz-bd-vp-controls {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 3;
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .lz-bd-vp-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 9px;
      border-radius: var(--lz-r-pill, 999px);
      border: 2px solid var(--lz-ink, #14181f);
      background: rgba(255, 255, 255, 0.92);
      color: var(--lz-ink, #14181f);
      font: 800 11px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.2);
    }
    .lz-bd-vp-btn:hover { background: var(--lz-white, #ffffff); transform: translateY(-1px); }
    .lz-bd-vp-btn.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-vp-hint {
      position: absolute;
      left: 10px;
      bottom: 10px;
      z-index: 3;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-radius: var(--lz-r-pill, 999px);
      border: 1.5px solid rgba(20, 24, 31, 0.85);
      background: rgba(255, 255, 255, 0.88);
      color: var(--lz-ink, #14181f);
      font: 800 11px/1 var(--font-ui, sans-serif);
      pointer-events: none;
    }

    /* 4 款船艇快速切换条 */
    .lz-bd-switcher {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 640px) {
      .lz-bd-switcher { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .lz-bd-slot {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px 6px;
      border-radius: var(--lz-r-md, 12px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      cursor: pointer;
      text-align: left;
      transition: transform 0.1s ease, box-shadow 0.1s ease;
    }
    .lz-bd-slot:hover { transform: translateY(-1px); background: var(--lz-surface-hover, #eef2f7); }
    .lz-bd-slot.is-selected {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
    }
    .lz-bd-slot-img {
      width: 100%;
      aspect-ratio: 2 / 1;
      border-radius: 7px;
      border: 1.5px solid var(--lz-ink, #14181f);
      overflow: hidden;
      background: #dff0f8;
    }
    .lz-bd-slot-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .lz-bd-slot-name {
      font: 900 12px/1.2 var(--font-ui, sans-serif);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lz-bd-slot-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font: 800 11px/1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-slot-own {
      padding: 2px 5px;
      border-radius: 999px;
      background: var(--lz-jade-bg, #e6faf4);
      color: var(--lz-jade-ink, #0c6b58);
      border: 1px solid var(--lz-jade-ink, #0c6b58);
      font: 800 9.5px/1 var(--font-ui, sans-serif);
    }

    /* 右侧详情档案卡 */
    .lz-bd-detail-card {
      padding: 11px 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      background: var(--lz-white, #ffffff);
      border: 2.5px solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-lg, 16px);
      box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
    }
    .lz-bd-detail-card.is-luxury {
      background: linear-gradient(180deg, #f3fdf9 0%, #ffffff 42%);
    }
    .lz-bd-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .lz-bd-card-name {
      margin: 5px 0 0;
      font: 900 19px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-price {
      padding: 6px 11px;
      border-radius: var(--lz-r-sm, 9px);
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      font: 900 20px/1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      flex: none;
    }
    .lz-bd-specs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .lz-bd-spec {
      padding: 7px 8px;
      border-radius: var(--lz-r-sm, 9px);
      background: var(--lz-surface-soft, #eef2f7);
      border: 1.5px solid var(--lz-border-soft, #cbd5e1);
      text-align: center;
    }
    .lz-bd-spec small {
      display: block;
      font: 800 10.5px/1.1 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }
    .lz-bd-spec b {
      display: block;
      margin-top: 3px;
      font: 900 13.5px/1.1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-desc {
      margin: 0;
      font: 600 12px/1.42 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }
    .lz-bd-perks {
      margin: 0;
      padding: 7px 10px;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
      border-radius: var(--lz-r-md, 12px);
      background: var(--lz-bg, #f4f6f9);
      border: 1.5px solid var(--lz-border-soft, #cbd5e1);
    }
    .lz-bd-perks li {
      display: flex;
      align-items: center;
      gap: 6px;
      font: 700 11.5px/1.3 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bd-perks svg { flex: none; color: var(--lz-jade-ink, #0c6b58); }
    .lz-bd-dock-note {
      padding: 6px 9px;
      border-radius: var(--lz-r-sm, 9px);
      background: var(--lz-jade-bg, #e6faf4);
      border: 1.5px solid var(--lz-jade-ink, #0c6b58);
      font: 700 11px/1.35 var(--font-ui, sans-serif);
      color: var(--lz-jade-ink, #0c6b58);
    }
    .lz-bd-card-acts {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
    }
    .lz-bd-card-acts .lz-btn { flex: 1; min-width: 100px; justify-content: center; padding: 8px 10px; }

    .lz-bd-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 8px 18px;
      background: var(--lz-white, #ffffff);
      border-top: 1.5px solid var(--lz-border-soft, #cbd5e1);
      flex: none;
    }
    .lz-bd-foot-hint {
      font: 700 12px/1.3 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
    }

    .lz-bd-hint-touch { display: none; }
    @media (pointer: coarse) {
      .lz-bd-hint-desk { display: none; }
      .lz-bd-hint-touch { display: inline; }
    }
    body.lz-touch-active .lz-bd-hint-desk { display: none; }
    body.lz-touch-active .lz-bd-hint-touch { display: inline; }

    /* 竖屏手机（<=768px）：紧致单行横滑码头条 + 相机视角条下置彻底消除左上黄色徽章压盖 */
    @media (max-width: 768px) {
      .lz-bd-ov { padding: 6px; }
      .lz-bd-shell { width: 100%; max-width: 100%; max-height: 100%; height: 100%; }
      .lz-bd-head { padding: 8px 10px; gap: 8px; align-items: center; }
      .lz-bd-head .lz-close { flex: 0 0 34px; width: 34px; height: 34px; min-width: 34px; padding: 0; }
      .lz-bd-eyebrow { display: none; }
      .lz-bd-title { margin-top: 0; font-size: 16px; }
      .lz-bd-metrics { margin-top: 4px; gap: 5px; }
      .lz-bd-root.is-embedded { padding: 8px 10px 14px; }
      .lz-bd-dock-bar,
      .lz-bd-root.is-embedded .lz-bd-dock-bar {
        flex-wrap: nowrap;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        padding: 6px 8px;
        gap: 6px;
        margin-bottom: 8px;
      }
      .lz-bd-dock-bar::-webkit-scrollbar { display: none; }
      .lz-bd-dock-pills { flex-wrap: nowrap; flex: none; gap: 5px; }
      .lz-bd-dock-pill,
      .lz-bd-dock-bar .lz-btn {
        flex: 0 0 auto;
        white-space: nowrap;
        padding: 5px 9px;
        font-size: 11.5px;
      }
      .lz-bd-body { padding: 8px 10px 12px; gap: 8px; }
      .lz-bd-viewport-card,
      .lz-bd-root.is-embedded .lz-bd-viewport-card {
        height: 224px;
        min-height: 210px;
      }
      .lz-bd-vp-top-left {
        top: 8px;
        left: 8px;
        max-width: calc(100% - 16px);
      }
      .lz-bd-vp-controls {
        top: auto;
        bottom: 8px;
        left: 8px;
        right: 8px;
        justify-content: flex-start;
        flex-wrap: nowrap;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        gap: 4px;
      }
      .lz-bd-vp-controls::-webkit-scrollbar { display: none; }
      .lz-bd-vp-btn {
        flex: 0 0 auto;
        white-space: nowrap;
        padding: 4px 8px;
        font-size: 10.5px;
      }
      .lz-bd-vp-hint {
        left: 8px;
        bottom: 38px;
        padding: 3px 8px;
        font-size: 10px;
      }
      .lz-bd-detail-card { padding: 10px 12px; }
      .lz-bd-foot { padding: 6px 10px; }
    }

    /* 短屏/横屏（<=560px 高且横屏，覆盖 874×290 / 874×402 / 980×440 / 820×520，零死区；桌面 1440×900 零影响） */
    @media (max-height: 560px) and (orientation: landscape) {
      .lz-bd-ov { padding: 5px; }
      .lz-bd-shell { width: 100%; max-width: 100%; height: 100%; max-height: 100%; }
      .lz-bd-head { padding: 5px 10px; gap: 8px; align-items: center; }
      .lz-bd-head .lz-close { flex: 0 0 32px; width: 32px; height: 32px; min-width: 32px; padding: 0; }
      .lz-bd-eyebrow { display: none; }
      .lz-bd-title { margin-top: 0; font-size: 14.5px; }
      .lz-bd-metrics { margin-top: 3px; gap: 5px; }
      .lz-bd-root,
      .lz-bd-root.is-embedded {
        height: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .lz-bd-root.is-embedded { padding: 6px 10px 8px; }
      .lz-bd-dock-bar,
      .lz-bd-root.is-embedded .lz-bd-dock-bar {
        flex-wrap: nowrap;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        padding: 4px 8px;
        gap: 6px;
        margin-bottom: 6px;
      }
      .lz-bd-dock-bar::-webkit-scrollbar { display: none; }
      .lz-bd-dock-pills { flex-wrap: nowrap; flex: none; gap: 5px; }
      .lz-bd-dock-pill,
      .lz-bd-dock-bar .lz-btn {
        flex: 0 0 auto;
        white-space: nowrap;
        padding: 4px 8px;
        font-size: 11px;
      }
      .lz-bd-body,
      .lz-bd-root.is-embedded .lz-bd-body {
        flex: 1;
        min-height: 0;
        overflow: hidden;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .lz-bd-root:not(.is-embedded) .lz-bd-body {
        padding: 6px 10px 8px;
      }
      .lz-bd-stage-layout {
        flex: 1;
        min-height: 0;
        overflow: hidden;
        grid-template-columns: minmax(0, 1.15fr) minmax(260px, 0.95fr);
        gap: 8px;
      }
      .lz-bd-stage-col {
        min-height: 0;
        overflow: hidden;
        gap: 6px;
      }
      .lz-bd-viewport-card,
      .lz-bd-root.is-embedded .lz-bd-viewport-card {
        flex: 1 1 84px;
        height: auto;
        min-height: 76px;
      }
      .lz-bd-vp-top-left {
        top: 6px;
        left: 6px;
        max-width: calc(100% - 12px);
      }
      .lz-bd-vp-controls {
        top: auto;
        bottom: 6px;
        left: 6px;
        right: 6px;
        justify-content: flex-start;
        flex-wrap: nowrap;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        gap: 4px;
      }
      .lz-bd-vp-controls::-webkit-scrollbar { display: none; }
      .lz-bd-vp-btn {
        flex: 0 0 auto;
        white-space: nowrap;
        padding: 3px 7px;
        font-size: 10px;
      }
      .lz-bd-vp-hint { display: none; }
      .lz-bd-switcher {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 5px;
        flex: none;
      }
      .lz-bd-slot { padding: 4px 5px; gap: 3px; border-radius: 9px; }
      .lz-bd-slot-img { aspect-ratio: 5 / 2; }
      .lz-bd-slot-name { font-size: 10.5px; }
      .lz-bd-slot-meta { font-size: 10px; }
      .lz-bd-detail-card {
        min-height: 0;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        justify-content: flex-start;
        padding: 8px 10px;
        gap: 6px;
      }
      .lz-bd-card-name { font-size: 15.5px; margin-top: 2px; }
      .lz-bd-price { font-size: 16px; padding: 4px 8px; }
      .lz-bd-specs { gap: 5px; }
      .lz-bd-spec { padding: 4px 6px; }
      .lz-bd-spec b { font-size: 12px; }
      .lz-bd-desc { font-size: 11px; line-height: 1.35; }
      .lz-bd-perks { padding: 5px 8px; gap: 3px; }
      .lz-bd-perks li { font-size: 10.5px; }
      .lz-bd-foot { display: none; }
    }
  `;
  document.head.appendChild(st);
}

export function createBoatDockModal({
  engine = null,
  renderer = null,
  watercraftSystem = null,
  progressStore = null,
  sound = null,
  hud = null,
  onInviteFriends = null,
  onClose = null,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  if (hasDom) ensureStyles();

  let engineRef = engine;
  let rendererRef = renderer;

  let ovEl = null;
  let embeddedHostEl = null;
  let embeddedCloseCb = null;
  let openState = false;
  let embeddedActive = false;

  let selectedDockId = PRIVATE_BOAT_DOCKS[0].id;
  let selectedCraftId = WATERCRAFT_CATALOG[WATERCRAFT_CATALOG.length - 1]?.id || 'party_yacht';
  let activeCamViewId = 'hero_34';
  let nightPreview = false;
  let noticeMsg = '';
  let noticeErr = false;

  // 持久化实时 3D 展台（跨重绘保持同一 WebGLRenderTarget，绝不反复销毁重建）
  let studioViewport = null;
  let vpMountEl = null;
  let loadedStudioCraftId = '';
  let bobClock = 0;

  // 内容根 DOM 引用
  let contentRootEl = null;
  let dockBarEl = null;
  let noticeEl = null;
  let vpCardEl = null;
  let vpTopLeftEl = null;
  let vpControlsEl = null;
  let switcherEl = null;
  let detailEl = null;
  let standaloneMetricsEl = null;

  function resolveRenderer() {
    return rendererRef || engineRef?.renderer || null;
  }

  function getCoins() {
    if (progressStore?.isInfiniteCoins?.()) return 999999999;
    return Number(progressStore?.getCoins?.()) || 0;
  }

  function formatCoins() {
    if (progressStore?.isInfiniteCoins?.()) return '∞';
    return getCoins().toLocaleString();
  }

  function isViewActive() {
    return openState || embeddedActive;
  }

  function ensureViewportReady() {
    if (!hasDom) return null;
    if (!vpMountEl) {
      vpMountEl = document.createElement('div');
      vpMountEl.className = 'lz-bd-vp-mount';
    }
    const r = resolveRenderer();
    if (!r) return null;
    if (!studioViewport || studioViewport.isDisposed) {
      studioViewport = createLiveStudioViewport({
        renderer: r,
        engine: engineRef,
        container: vpMountEl,
        width: 560,
        height: 356,
        maxWidth: 780,
        maxHeight: 520,
        maxDpr: 1.25,
        fov: 28,
        darkBackdrop: nightPreview,
        showPedestal: true,
        autoSpin: true,
        autoSpinSpeed: 0.24,
        initialPreset: activeCamViewId,
        autoStart: false,
        onTick: (dt, model) => {
          if (!model) return;
          bobClock += Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
          if (!Number.isFinite(model.userData.__bdBaseY)) {
            model.userData.__bdBaseY = model.position.y;
          }
          const cid = model.userData.previewCraftId || selectedCraftId;
          const heaveAmp = cid === 'party_yacht' ? 0.055 : cid === 'yaobu_huafang' ? 0.048 : 0.032;
          const rollAmp = cid === 'efoil_board' || cid === 'jet_ski' ? 0.028 : 0.014;
          const pitchAmp = cid === 'party_yacht' ? 0.012 : 0.018;
          model.position.y = model.userData.__bdBaseY + Math.sin(bobClock * 2.05) * heaveAmp;
          model.rotation.x = Math.sin(bobClock * 1.55) * pitchAmp;
          model.rotation.z = Math.cos(bobClock * 1.32) * rollAmp;
        },
      });
      loadedStudioCraftId = '';
    }
    return studioViewport;
  }

  function syncStudioModel({ force = false, immediate = false } = {}) {
    if (!vpCardEl) return;
    const craft = WATERCRAFT_CATALOG.find((c) => c.id === selectedCraftId) || WATERCRAFT_CATALOG[0];
    const vp = ensureViewportReady();

    if (vp) {
      // 确保持久化 vpMountEl 挂在当前 vpCardEl 内
      if (vpMountEl.parentNode !== vpCardEl) {
        vpCardEl.insertBefore(vpMountEl, vpCardEl.firstChild);
      }
      const existingFallback = vpCardEl.querySelector('.lz-bd-vp-fallback');
      if (existingFallback) existingFallback.remove();

      if (force || loadedStudioCraftId !== craft.id) {
        bobClock = 0;
        const model = createWatercraftPreviewModel(craft.id, { nightMix: nightPreview ? 1.0 : 0.14 });
        vp.setModel(model, {
          autoFrame: true,
          disposePrevious: true,
          ownsModel: true,
          sanitize: true,
          keepAdditive: true,
          groundAlign: true,
          preset: resolveCraftCameraPreset(craft.id, activeCamViewId),
          immediate: Boolean(immediate),
        });
        loadedStudioCraftId = craft.id;
      }
      const curModel = vp.getModel?.();
      curModel?.userData?.setNightMix?.(nightPreview ? 1.0 : 0.14);
      vp.setDarkBackdrop(nightPreview, { immediate: Boolean(immediate) });
      vp.setVisible(isViewActive());
      if (isViewActive()) {
        vp.resize();
        vp.start();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            if (isViewActive() && studioViewport && !studioViewport.isDisposed) {
              studioViewport.resize();
            }
          });
        }
      } else {
        vp.stop();
      }
    } else {
      // 无 WebGLRenderer 时的清晰 2D 降级展台
      let fb = vpCardEl.querySelector('.lz-bd-vp-fallback');
      if (!fb) {
        fb = document.createElement('img');
        fb.className = 'lz-bd-vp-fallback';
        vpCardEl.insertBefore(fb, vpCardEl.firstChild);
      }
      fb.src = renderWatercraftMiniThumb(craft);
      fb.alt = craft.name;
    }
  }

  function ensureContentRoot() {
    if (!hasDom || contentRootEl) return;
    contentRootEl = document.createElement('div');
    contentRootEl.className = 'lz-bd-root';
    contentRootEl.innerHTML = `
      <div class="lz-bd-dock-bar" data-bd-dock-bar></div>
      <div class="lz-bd-body">
        <div class="lz-bd-notice" data-bd-notice hidden></div>
        <div class="lz-bd-stage-layout">
          <div class="lz-bd-stage-col">
            <div class="lz-bd-viewport-card" data-bd-vp-card>
              <div class="lz-bd-vp-top-left" data-bd-vp-top-left></div>
              <div class="lz-bd-vp-controls" data-bd-vp-controls></div>
              <div class="lz-bd-vp-hint">${SVG.orbit}<span class="lz-bd-hint-desk">左键拖拽 360° 赏船 · 滚轮缩放 · 双击复位</span><span class="lz-bd-hint-touch">单指旋转赏船 · 双指缩放 · 双击复位</span></div>
            </div>
            <div class="lz-bd-switcher" data-bd-switcher></div>
          </div>
          <aside class="lz-bd-detail-card" data-bd-detail></aside>
        </div>
      </div>
    `;
    dockBarEl = contentRootEl.querySelector('[data-bd-dock-bar]');
    noticeEl = contentRootEl.querySelector('[data-bd-notice]');
    vpCardEl = contentRootEl.querySelector('[data-bd-vp-card]');
    vpTopLeftEl = contentRootEl.querySelector('[data-bd-vp-top-left]');
    vpControlsEl = contentRootEl.querySelector('[data-bd-vp-controls]');
    switcherEl = contentRootEl.querySelector('[data-bd-switcher]');
    detailEl = contentRootEl.querySelector('[data-bd-detail]');
  }

  function ensureStandaloneOverlay() {
    if (!hasDom || ovEl) return;
    ovEl = document.createElement('div');
    ovEl.className = 'lz-bd-ov';
    ovEl.setAttribute('data-role', 'boat-dock-modal');
    ovEl.hidden = true;
    ovEl.innerHTML = `
      <div class="lz-shell lz-bd-shell">
        <header class="lz-bd-head">
          <div>
            <div class="lz-bd-eyebrow">${SVG.anchor}<span>BAILI LIUJIANG · PRIVATE MARINA &amp; YACHT CLUB</span></div>
            <h2 class="lz-bd-title">${SVG.wave}<span>百里柳江私家船坞</span></h2>
            <div class="lz-bd-metrics" data-bd-standalone-metrics></div>
          </div>
          <button type="button" class="lz-close" data-bd-close aria-label="关闭">${SVG.close}</button>
        </header>
        <div style="flex:1;min-height:0;display:flex;flex-direction:column" data-bd-standalone-host></div>
        <footer class="lz-bd-foot">
          <span class="lz-bd-foot-hint">全江 3 大私家码头互通停泊 · 派对游艇船尾自带江心深水鱼王钓位 (+30% 传说鱼王概率)</span>
          <button type="button" class="lz-btn lz-btn-ghost" data-bd-close>关闭船坞</button>
        </footer>
      </div>
    `;
    standaloneMetricsEl = ovEl.querySelector('[data-bd-standalone-metrics]');
    ovEl.addEventListener('click', (e) => {
      if (e.target === ovEl) {
        sound?.playUiClick?.();
        close();
      }
    });
    ovEl.querySelectorAll('[data-bd-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.playUiClick?.();
        close();
      });
    });
    document.body.appendChild(ovEl);
  }

  function closeActiveSurface() {
    if (openState) {
      close();
    } else if (embeddedActive) {
      if (typeof embeddedCloseCb === 'function') {
        embeddedCloseCb();
      } else {
        onClose?.();
      }
    }
  }

  function renderContent({ syncModel = true, immediateModel = false } = {}) {
    if (!contentRootEl) return;
    const state = watercraftSystem?.getState?.() || {
      owned: [],
      activeCraftId: '',
      riding: false,
      partyOpen: false,
      docks: PRIVATE_BOAT_DOCKS,
      catalog: WATERCRAFT_CATALOG,
    };
    const docks = state.docks?.length ? state.docks : PRIVATE_BOAT_DOCKS;
    const catalog = state.catalog?.length ? state.catalog : WATERCRAFT_CATALOG;
    const ownedSet = new Set(state.owned || []);
    const unlockAll = Boolean(progressStore?.isUnlockAll?.());
    const coins = getCoins();
    const curDock = docks.find((d) => d.id === selectedDockId) || docks[0];
    const craft = catalog.find((c) => c.id === selectedCraftId) || catalog[0];
    selectedCraftId = craft.id;

    // 1. 独立弹窗顶部指标
    if (standaloneMetricsEl && openState) {
      standaloneMetricsEl.innerHTML = `
        <span class="lz-badge lz-badge-gold lz-bd-num">${SVG.coin}<span>柳币 ¥${escapeHtml(formatCoins())}</span></span>
        <span class="lz-badge lz-badge-lime lz-bd-num">${SVG.sail}<span>已拥有 ${ownedSet.size} / ${catalog.length} 艘</span></span>
        <span class="lz-badge lz-badge-jade">${SVG.pin}<span>当前船坞：${escapeHtml(curDock.shortName)}</span></span>
      `;
    }

    // 2. 顶部 3 码头切换条
    const dockPillsHtml = docks
      .map(
        (d) => `
          <button type="button" class="lz-bd-dock-pill ${d.id === curDock.id ? 'is-active' : ''}" data-bd-dock="${escapeHtml(d.id)}">
            ${SVG.pin}<span>${escapeHtml(d.shortName)}</span>
          </button>
        `
      )
      .join('');
    dockBarEl.innerHTML = `
      <div class="lz-bd-dock-pills">${dockPillsHtml}</div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button type="button" class="lz-btn lz-btn-ghost" data-bd-tp="${escapeHtml(curDock.id)}">${SVG.pin}<span>传送到此码头</span></button>
        ${
          state.activeCraftId
            ? `<button type="button" class="lz-btn lz-btn-ghost" data-bd-recall><span>收回在江船艇</span></button>`
            : ''
        }
      </div>
    `;

    // 3. 提示条
    if (noticeMsg) {
      noticeEl.hidden = false;
      noticeEl.className = `lz-bd-notice ${noticeErr ? 'is-error' : ''}`;
      noticeEl.textContent = noticeMsg;
    } else {
      noticeEl.hidden = true;
    }

    // 4. 实时 3D 展台覆盖角标与机位/昼夜切换按钮
    const owned = unlockAll || ownedSet.has(craft.id);
    const isActive = state.activeCraftId === craft.id;
    const isYacht = craft.id === 'party_yacht';
    const canInviteBoat = Boolean(craft.hasAutopilot || craft.id === 'party_yacht' || craft.id === 'yaobu_huafang');
    vpCardEl.classList.toggle('is-night', nightPreview);

    vpTopLeftEl.innerHTML = `
      <span class="lz-badge ${owned ? 'lz-badge-jade' : isYacht ? 'lz-badge-gold' : 'lz-badge-lime'}">${escapeHtml(owned ? '已入私家船坞' : craft.badge)}</span>
      ${isActive ? `<span class="lz-badge lz-badge-lime">当前在江启航中</span>` : ''}
    `;

    vpControlsEl.innerHTML = `
      ${CAMERA_VIEWS.map(
        (v) => `
          <button type="button" class="lz-bd-vp-btn ${activeCamViewId === v.id ? 'is-active' : ''}" data-bd-cam="${v.id}">
            ${SVG.camera}<span>${v.label}</span>
          </button>
        `
      ).join('')}
      <button type="button" class="lz-bd-vp-btn ${nightPreview ? 'is-active' : ''}" data-bd-night>
        ${nightPreview ? SVG.sun : SVG.moon}<span>${nightPreview ? '日间展厅' : '夜景灯光'}</span>
      </button>
    `;

    // 5. 4 艘船艇切换槽位条（优先使用真 3D 棚拍缩略图，零假 2D 矢量插画！）
    const activeRenderer = rendererRef || engineRef?.renderer || engineRef || null;
    switcherEl.innerHTML = catalog
      .map((item) => {
        const itemOwned = unlockAll || ownedSet.has(item.id);
        const sel = item.id === craft.id;
        const mini = captureWatercraft3DThumb(item, activeRenderer, nightPreview) || renderWatercraftMiniThumb(item);
        return `
          <button type="button" class="lz-bd-slot ${sel ? 'is-selected' : ''}" data-bd-select="${escapeHtml(item.id)}">
            <div class="lz-bd-slot-img"><img src="${mini}" alt="${escapeHtml(item.shortName)}" /></div>
            <div class="lz-bd-slot-name">${escapeHtml(item.shortName)}</div>
            <div class="lz-bd-slot-meta">
              <span>¥${item.price.toLocaleString()}</span>
              ${itemOwned ? `<span class="lz-bd-slot-own">已有</span>` : ''}
            </div>
          </button>
        `;
      })
      .join('');

    // 6. 右侧所选船艇档案与操作按钮
    const canAfford = coins >= craft.price;
    const knots = Math.round(craft.maxSpeed * 1.94384);
    const dimLabel = `${Number(craft.length || 0).toFixed(1)}m × ${Number(craft.width || 0).toFixed(1)}m`;
    const featureLabel = isYacht
      ? '船长巡航 · 鱼王+30%'
      : craft.id === 'jet_ski'
        ? '水漂涡轮 · 竞速强艇'
        : craft.id === 'yaobu_huafang'
          ? '舵师巡航 · 鱼王+15%'
          : '凌波水翼';
    const raceBestSec = Number(progressStore?.getWaterRaceState?.()?.bestTimeSec) || 0;

    let actionBtns = '';
    if (owned) {
      actionBtns = `
        <button type="button" class="lz-btn lz-btn-primary" data-bd-summon="${escapeHtml(craft.id)}">
          ${SVG.sail}<span>${isActive ? '重新启航' : '下水启航'}</span>
        </button>
        <button type="button" class="lz-btn lz-btn-ghost" data-bd-race="${escapeHtml(craft.id)}">
          ${SVG.wave}<span>穿环竞速</span>
        </button>
        ${
          canInviteBoat
            ? `<button type="button" class="lz-btn lz-btn-ghost" data-bd-invite="${escapeHtml(craft.id)}">${SVG.users}<span>邀友登船</span></button>`
            : ''
        }
      `;
    } else {
      actionBtns = `
        <button type="button" class="lz-btn ${canAfford ? 'lz-btn-primary' : 'lz-btn-ghost'}" data-bd-buy="${escapeHtml(craft.id)}" ${canAfford ? '' : 'disabled'}>
          ${SVG.coin}<span>${canAfford ? `购置入坞 · ¥${craft.price.toLocaleString()}` : `柳币不足 · 需 ¥${craft.price.toLocaleString()}`}</span>
        </button>
      `;
    }

    detailEl.className = `lz-bd-detail-card ${isYacht ? 'is-luxury' : ''}`;
    detailEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px">
        <div class="lz-bd-card-top">
          <div>
            <span class="lz-badge ${owned ? 'lz-badge-jade' : isYacht ? 'lz-badge-gold' : 'lz-badge-lime'}">${escapeHtml(craft.badge)}</span>
            <h3 class="lz-bd-card-name">${escapeHtml(craft.name)}</h3>
          </div>
          <span class="lz-bd-price">¥${craft.price.toLocaleString()}</span>
        </div>

        <div class="lz-bd-specs">
          <div class="lz-bd-spec"><small>船体尺码</small><b>${dimLabel}</b></div>
          <div class="lz-bd-spec"><small>航速 / 核载</small><b>${knots} 节 · ${craft.seats} 人</b></div>
          <div class="lz-bd-spec"><small>专属特权</small><b>${featureLabel}</b></div>
        </div>

        <p class="lz-bd-desc">${escapeHtml(craft.desc)}</p>

        <ul class="lz-bd-perks">
          ${(craft.perks || []).map((p) => `<li>${SVG.check}<span>${escapeHtml(p)}</span></li>`).join('')}
        </ul>

        <div class="lz-bd-dock-note">
          启航码头：<strong>${escapeHtml(curDock.shortName)}</strong> · ${escapeHtml(curDock.desc)}${raceBestSec > 0 ? ` · 穿环最佳 <strong>${raceBestSec.toFixed(2)}s</strong>` : ''}
        </div>
      </div>

      <div class="lz-bd-card-acts">${actionBtns}</div>
    `;

    // 绑定事件
    dockBarEl.querySelectorAll('[data-bd-dock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.playUiClick?.();
        selectedDockId = btn.getAttribute('data-bd-dock') || selectedDockId;
        noticeMsg = '';
        renderContent({ syncModel: false });
      });
    });

    dockBarEl.querySelector('[data-bd-tp]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      closeActiveSurface();
      watercraftSystem?.teleportToDock?.(curDock.id);
    });

    dockBarEl.querySelector('[data-bd-recall]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      watercraftSystem?.recallWatercraft?.();
      noticeMsg = '已收回停泊在江面的私家船艇。';
      noticeErr = false;
      renderContent({ syncModel: false });
    });

    vpControlsEl.querySelectorAll('[data-bd-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const camId = btn.getAttribute('data-bd-cam');
        const found = CAMERA_VIEWS.find((v) => v.id === camId);
        if (!found) return;
        sound?.playUiClick?.();
        activeCamViewId = found.id;
        studioViewport?.setCameraPreset?.(resolveCraftCameraPreset(craft.id, found.preset), { immediate: false });
        renderContent({ syncModel: false });
      });
    });

    vpControlsEl.querySelector('[data-bd-night]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      nightPreview = !nightPreview;
      studioViewport?.setDarkBackdrop?.(nightPreview, { immediate: false });
      studioViewport?.getModel?.()?.userData?.setNightMix?.(nightPreview ? 1.0 : 0.14);
      renderContent({ syncModel: false });
    });

    switcherEl.querySelectorAll('[data-bd-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.getAttribute('data-bd-select');
        if (!nextId || nextId === selectedCraftId) return;
        sound?.playUiClick?.();
        selectedCraftId = nextId;
        noticeMsg = '';
        renderContent({ syncModel: true, immediateModel: false });
      });
    });

    detailEl.querySelector('[data-bd-buy]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      const res = watercraftSystem?.buyWatercraft?.(craft.id);
      if (res?.ok) {
        noticeMsg = `成功购入「${res.def?.name || craft.name}」！点击「下水启航」即可立即驾船畅游百里柳江！`;
        noticeErr = false;
      } else {
        noticeMsg = res?.error || '柳币不足或购买失败';
        noticeErr = true;
      }
      renderContent({ syncModel: false });
    });

    detailEl.querySelector('[data-bd-summon]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      const res = watercraftSystem?.summonAndBoard?.(craft.id, curDock.id);
      if (res?.ok) {
        closeActiveSurface();
      } else {
        noticeMsg = res?.error || '启航失败';
        noticeErr = true;
        renderContent({ syncModel: false });
      }
    });

    detailEl.querySelector('[data-bd-race]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      const res = watercraftSystem?.summonAndBoard?.(craft.id, curDock.id);
      if (res?.ok) {
        closeActiveSurface();
        watercraftSystem?.startWaterRingRace?.();
      } else {
        noticeMsg = res?.error || '启航失败';
        noticeErr = true;
        renderContent({ syncModel: false });
      }
    });

    detailEl.querySelector('[data-bd-invite]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      if (state.activeCraftId !== craft.id) {
        const sum = watercraftSystem?.summonAndBoard?.(craft.id, curDock.id);
        if (!sum?.ok) {
          noticeMsg = sum?.error || '请先启航派对游艇';
          noticeErr = true;
          renderContent({ syncModel: false });
          return;
        }
      }
      const payload = watercraftSystem?.inviteFriendsToYacht?.('', { openFriendsPanel: false });
      if (payload) {
        onInviteFriends?.(payload);
        closeActiveSurface();
      }
    });

    if (syncModel) {
      syncStudioModel({ immediate: immediateModel });
    }
  }

  function onKeyDown(e) {
    if (!openState) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      sound?.playUiClick?.();
      close();
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
  }

  /**
   * 独立弹窗打开（码头 F 交互专用）
   */
  function open(dockOrId = null) {
    if (!hasDom) return false;
    if (embeddedActive) unmountFromContainer();
    ensureStandaloneOverlay();
    ensureContentRoot();
    exitPointerLockSafe();

    if (dockOrId && typeof dockOrId === 'object' && dockOrId.id) {
      selectedDockId = dockOrId.id;
    } else if (typeof dockOrId === 'string' && dockOrId.trim()) {
      selectedDockId = dockOrId.trim();
    }

    const activeId = watercraftSystem?.getState?.()?.activeCraftId;
    if (activeId && WATERCRAFT_CATALOG.some((c) => c.id === activeId)) {
      selectedCraftId = activeId;
    }

    const host = ovEl.querySelector('[data-bd-standalone-host]');
    contentRootEl.classList.remove('is-embedded');
    if (host && contentRootEl.parentNode !== host) {
      host.innerHTML = '';
      host.appendChild(contentRootEl);
    }

    noticeMsg = '';
    noticeErr = false;
    openState = true;
    ovEl.hidden = false;
    renderContent({ syncModel: true, immediateModel: true });
    return true;
  }

  function close() {
    if (!openState) return;
    openState = false;
    if (ovEl) ovEl.hidden = true;
    if (!embeddedActive && studioViewport) {
      studioViewport.setVisible(false);
      studioViewport.stop();
    }
    onClose?.();
  }

  /**
   * 嵌入式挂载接口（供 LifestyleHubModal「柳州生活中心 B」Tab 4「私家船坞」调用）
   */
  function mountIntoContainer(hostEl, { dockId = null, craftId = null, onRequestClose = null } = {}) {
    if (!hasDom || !hostEl) return false;
    if (openState) close();
    ensureContentRoot();

    if (dockId && PRIVATE_BOAT_DOCKS.some((d) => d.id === dockId)) {
      selectedDockId = dockId;
    }
    const activeId = craftId || watercraftSystem?.getState?.()?.activeCraftId;
    if (activeId && WATERCRAFT_CATALOG.some((c) => c.id === activeId)) {
      selectedCraftId = activeId;
    }

    embeddedHostEl = hostEl;
    embeddedCloseCb = typeof onRequestClose === 'function' ? onRequestClose : null;
    embeddedActive = true;
    noticeMsg = '';
    noticeErr = false;

    contentRootEl.classList.add('is-embedded');
    hostEl.innerHTML = '';
    hostEl.appendChild(contentRootEl);

    renderContent({ syncModel: true, immediateModel: true });
    return true;
  }

  /**
   * 卸载嵌入式容器并立即暂停 3D 展台渲染循环（保护 GPU 零空转）
   */
  function unmountFromContainer() {
    if (!embeddedActive) return;
    embeddedActive = false;
    embeddedCloseCb = null;
    if (studioViewport && !openState) {
      studioViewport.setVisible(false);
      studioViewport.stop();
    }
    if (contentRootEl && embeddedHostEl && contentRootEl.parentNode === embeddedHostEl) {
      embeddedHostEl.removeChild(contentRootEl);
    }
    embeddedHostEl = null;
  }

  function setEngine(nextEngine) {
    engineRef = nextEngine || null;
    if (isViewActive()) {
      syncStudioModel({ force: true, immediate: true });
    }
  }

  function dispose() {
    close();
    unmountFromContainer();
    if (studioViewport) {
      studioViewport.dispose();
      studioViewport = null;
    }
    loadedStudioCraftId = '';
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
    }
    ovEl?.remove?.();
    ovEl = null;
    contentRootEl?.remove?.();
    contentRootEl = null;
    vpMountEl = null;
  }

  return {
    open,
    close,
    mountIntoContainer,
    unmountFromContainer,
    setEngine,
    refresh: () => {
      if (isViewActive()) renderContent({ syncModel: false });
    },
    isOpen: () => openState,
    isMounted: () => embeddedActive,
    getStudioViewport: () => studioViewport,
    dispose,
  };
}
