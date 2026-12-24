/**
 * 萝卜洲 · 巴厘落日俱乐部 Club 2.0 3D 实时 VIP 酒水单与神龙套展台（BarMenuModal.js）
 *
 * 严格遵循 docs/UI_DESIGN_SPEC.md、src/ui/ui-tokens.css、art-style-contract.md 与 craftsmanship-quality-contract.md (§6)：
 * - 极简两页签高燃俱乐部架构：
 *   Tab 1「快饮 & 火焰一口闷」(8 款)：1 秒下单即饮 / 蓝焰 B-52 & 烈焰龙舌兰一口闷实时 3D 火焰动效 + 醉酒冲击力标识
 *   Tab 2「神龙套 · 全场排面」(3 档)：3D 流金香槟塔 / 36 瓶至尊金龙 LED 战车实时 360° 转盘 + 全岛巡游排面一键买单
 * - 100% 复用唯一主引擎 WebGLRenderer（LiveStudioViewport + captureStudioThumbnail，0 第二 WebGLRenderer，0 粗糙 2D 剪贴画，0 系统 Emoji）
 * - Anime Neo-Pop 轻潮画册视觉：云白 #f4f6f9 + 纯白 #ffffff + 炭黑 #14181f 硬描边，电光青柠 #ccf73a 严格配炭黑字，tabular-nums，z-index: var(--lz-z-modal, 56)
 */

import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  BAR_FAST_DRINKS,
  SHENLONG_PACKAGES,
  getCocktailById,
  getShenlongPackageById,
  getTipsyStage,
} from '../game/BarCocktailCatalog.js';
import {
  createCocktail3D,
  createShenlongShowcase3D,
} from '../game/BarGlass3DFactory.js';
import {
  createLiveStudioViewport,
  captureStudioThumbnail,
  getCachedStudioThumbnail,
} from './LiveStudioViewport.js';

const STYLE_ID = 'lz-bar-menu-modal-style-v2';
const STUDIO_DRINK_SCALE = 5.4;

const VENUE_META = Object.freeze({
  main_bar: Object.freeze({
    eyebrow: 'LUOBOZHOU BALI SUNSET CLUB · 360° MAIN BAR',
    title: '萝卜洲 · 360° 落日主吧',
    subtitle: '1 秒火焰一口闷 · 神龙套全岛巡游排面',
  }),
  main_bar_stools: Object.freeze({
    eyebrow: 'LUOBOZHOU BALI SUNSET CLUB · 360° MAIN BAR',
    title: '萝卜洲 · 360° 落日主吧',
    subtitle: '落座吧椅快饮开嗨 · 开启神龙套全场买单',
  }),
  pool_water_bar: Object.freeze({
    eyebrow: 'FINNS BALI INFINITY POOL · SWIM-UP BAR',
    title: '无边泳池 · 蓝宝石水中游吧',
    subtitle: '泡水现点火焰一口闷 · 泳池边高举椰壳与香槟',
  }),
  beach_lounge_bar: Object.freeze({
    eyebrow: 'CORAL BEACH & BONFIRE TERRACE · VIP SERVICE',
    title: '白沙滩 · 电音篝火酒廊',
    subtitle: '微醺热舞与神龙香槟巡游 · 零等待 1 秒上酒',
  }),
});

const GLASS_LABELS = Object.freeze({
  shot: '火焰子弹杯',
  highball: '海波直饮杯',
  hurricane: '热带飓风杯',
  flute: '流金香槟笛杯',
  coconut: '巴厘椰壳杯',
  rocks: '古典威士忌杯',
  martini: '马天尼高脚杯',
});

const DRINK_CAM_PRESETS = Object.freeze({
  hero: Object.freeze({
    azimuth: 0.54,
    elevation: 0.24,
    distMul: 0.96,
    targetOffsetRatio: Object.freeze([0, 0.04, 0]),
    pauseAutoSpin: false,
  }),
  closeup: Object.freeze({
    azimuth: 0.34,
    elevation: 0.38,
    distMul: 0.72,
    targetOffsetRatio: Object.freeze([0, 0.20, 0]),
    pauseAutoSpin: false,
  }),
});

const SHENLONG_CAM_PRESETS = Object.freeze({
  hero: Object.freeze({
    azimuth: 0.48,
    elevation: 0.28,
    distMul: 1.06,
    targetOffsetRatio: Object.freeze([0, 0.02, 0]),
    pauseAutoSpin: false,
  }),
  closeup: Object.freeze({
    azimuth: 0.16,
    elevation: 0.16,
    distMul: 0.76,
    targetOffsetRatio: Object.freeze([0, 0.16, 0]),
    pauseAutoSpin: false,
  }),
});

const SVG = Object.freeze({
  close: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  flame: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.4 2.4c.4 2.6-1.4 4.2-2.6 5.6C6.4 9.5 5.6 11 5.6 12.6a4.4 4.4 0 0 0 8.8 0c0-2.6-1.8-4.7-2.2-7.2-.6 1.2-1.4 1.8-2.2 2 .8-1.4 1-3 .4-5z"/></svg>`,
  crown: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15.2l1.2-8.4 4.2 3.8L10 4.6l1.6 6 4.2-3.8 1.2 8.4H3z"/><path d="M4.2 17.2h11.6"/></svg>`,
  glass: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 3.8h11.2L10 11.2 4.4 3.8z"/><path d="M10 11.2v5.2M6.8 16.4h6.4"/></svg>`,
  coin: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><path d="M7.8 7.4L10 10l2.2-2.6M10 10v4.2M7.6 11.4h4.8"/></svg>`,
  spark: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.7 4.7 4.7 1.7-4.7 1.7L10 15.4l-1.7-4.7-4.7-1.7 4.7-1.7L10 2.6z"/></svg>`,
  bolt: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.6L4.8 11h4.6L8.8 17.4 15.2 9h-4.6L11 2.6z"/></svg>`,
  check: `<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8.2"/></svg>`,
  sun: `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="3.4"/><path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.8 4.8l1.3 1.3M13.9 13.9l1.3 1.3M15.2 4.8l-1.3 1.3M6.1 13.9l-1.3 1.3"/></svg>`,
  moon: `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.6 12.6A6.4 6.4 0 0 1 7.4 4.4a6.6 6.6 0 1 0 8.2 8.2z"/></svg>`,
  camera: `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="5.6" width="14.8" height="10.2" rx="2.1"/><path d="M7 5.6l1.1-2h3.8l1.1 2"/><circle cx="10" cy="10.7" r="2.6"/></svg>`,
  orbit: `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="10" cy="10" rx="7.4" ry="3.4"/><path d="M13.6 5.2l2.2 1.2-1.2 2.2"/></svg>`,
  users: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="7.2" r="2.5"/><path d="M3 16c.5-2.6 2.2-4 4.5-4s4 1.4 4.5 4"/><circle cx="13.8" cy="7.8" r="2"/><path d="M12.5 12c1.8.1 3.5 1.3 4 3.6"/></svg>`,
});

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

/**
 * 构建带巴厘白洞石×香槟黄铜转盘底座的实时 3D 酒杯展台模型（含实时火焰与气泡动画！）
 */
function buildStudioDrinkTurntable(drink) {
  const root = new THREE.Group();
  root.name = `BarFastDrinkStage_${drink.id}`;
  root.userData.obstacle = false; // collision-allow-passthrough: UI 3D studio fast drink showcase

  const ownedGeos = [];
  const ownedMats = [];
  const grad = getAnimeToonGradient('crisp3');

  const plinthH = 0.056;
  const plinthGeo = new THREE.CylinderGeometry(0.50, 0.54, plinthH, 28);
  const plinthMat = new THREE.MeshToonMaterial({ color: 0xf4eee3, gradientMap: grad });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.y = plinthH * 0.5;
  plinthMesh.userData.obstacle = false; // collision-allow-passthrough: studio turntable plinth
  plinthMesh.userData.skipAnimeOutline = true;
  root.add(plinthMesh);
  ownedGeos.push(plinthGeo);
  ownedMats.push(plinthMat);

  const rimGeo = new THREE.TorusGeometry(0.515, 0.012, 8, 32);
  rimGeo.rotateX(Math.PI * 0.5);
  const rimMat = new THREE.MeshToonMaterial({
    color: drink.isFlaming ? 0x38d9ff : 0xdcb66b,
    gradientMap: grad,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.y = plinthH - 0.008;
  rimMesh.userData.obstacle = false; // collision-allow-passthrough: studio turntable trim ring
  rimMesh.userData.skipAnimeOutline = true;
  root.add(rimMesh);
  ownedGeos.push(rimGeo);
  ownedMats.push(rimMat);

  const inst = createCocktail3D(drink, {
    sipsRatio: 1,
    scale: STUDIO_DRINK_SCALE,
    includeCoaster: true,
  });
  inst.group.position.y = plinthH;
  root.add(inst.group);

  root.userData.__studioInst = inst;
  root.userData.dispose = () => {
    try {
      inst.dispose?.();
    } catch {
      /* ignore */
    }
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i].dispose();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i].dispose();
  };
  return root;
}

/**
 * 构建神龙套 3D 实时展台模型（金箔香槟冰皇托盘 / 18瓶星海塔 / 36瓶雕塑金龙战车！）
 */
function buildStudioShenlongTurntable(pkg) {
  const root = new THREE.Group();
  root.name = `BarShenlongStage_${pkg.id}`;
  root.userData.obstacle = false; // collision-allow-passthrough: UI 3D Shenlong VIP showcase

  const inst = createShenlongShowcase3D(pkg.id, { scale: 1 });
  inst.setSparklersActive?.(true);
  root.add(inst.group);

  root.userData.__studioInst = inst;
  root.userData.dispose = () => {
    try {
      inst.dispose?.();
    } catch {
      /* ignore */
    }
  };
  return root;
}

function getDrinkThumbKey(drinkId, night) {
  return `club2_drink_thumb_v1:${drinkId}:${night ? 'night' : 'day'}`;
}

function getShenlongThumbKey(pkgId) {
  return `club2_shenlong_thumb_v1:${pkgId}`;
}

function captureDrink3DThumb(drink, rendererOrEngine, night = false) {
  if (!drink) return null;
  const cacheKey = getDrinkThumbKey(drink.id, night);
  const cached = getCachedStudioThumbnail(cacheKey);
  if (cached) return cached;

  const renderer =
    rendererOrEngine && typeof rendererOrEngine.render === 'function'
      ? rendererOrEngine
      : rendererOrEngine?.renderer || null;
  if (!renderer) return null;

  const useDark = night || Boolean(drink.isFlaming);
  const bgHex = useDark
    ? drink.isFlaming
      ? 0x10192b
      : 0x131b2c
    : Number(drink.drunkDelta) < 0
      ? 0xe8faf2
      : 0xfff5e8;

  const rimHex = drink.isFlaming
    ? Number(drink.flameColor) || 0x38d9ff
    : Number(drink.drunkDelta) < 0
      ? 0xccf73a
      : 0xf5d487;

  return captureStudioThumbnail(
    renderer,
    () =>
      createCocktail3D(drink, {
        sipsRatio: 1,
        scale: STUDIO_DRINK_SCALE,
        includeCoaster: true,
      }),
    {
      cacheKey,
      width: 240,
      height: 176,
      backgroundColor: bgHex,
      darkBackdrop: useDark,
      rimColor: rimHex,
      azimuth: 0.52,
      elevation: 0.24,
      fov: 27,
      distMul: drink.glassType === 'hurricane' ? 1.06 : 1.0,
      fillRatio: 1.54,
      targetOffsetRatio: [0, 0.03, 0],
      groundAlign: true,
      groundShadow: true,
      disposeModel: true,
      tickDt: 0.42,
      quality: 0.88,
    }
  );
}

function captureShenlong3DThumb(pkg, rendererOrEngine) {
  if (!pkg) return null;
  const cacheKey = getShenlongThumbKey(pkg.id);
  const cached = getCachedStudioThumbnail(cacheKey);
  if (cached) return cached;

  const renderer =
    rendererOrEngine && typeof rendererOrEngine.render === 'function'
      ? rendererOrEngine
      : rendererOrEngine?.renderer || null;
  if (!renderer) return null;

  return captureStudioThumbnail(
    renderer,
    () => {
      const inst = createShenlongShowcase3D(pkg.id, { scale: 1 });
      inst.setSparklersActive?.(true);
      return inst;
    },
    {
      cacheKey,
      width: 300,
      height: 200,
      backgroundColor: 0x101727,
      darkBackdrop: true,
      rimColor: pkg.tier === 3 ? 0xccf73a : pkg.tier === 2 ? 0x38e8df : 0xf5c451,
      azimuth: 0.46,
      elevation: pkg.tier === 3 ? 0.22 : 0.30,
      fov: 28,
      distMul: pkg.tier === 3 ? 1.04 : 1.02,
      fillRatio: 1.56,
      targetOffsetRatio: [0, 0.02, 0],
      groundAlign: true,
      groundShadow: true,
      disposeModel: true,
      tickDt: 0.36,
      quality: 0.90,
    }
  );
}

function buildFlavorBarHtml(label, value, toneCls) {
  const v = Math.max(1, Math.min(5, Math.round(Number(value) || 1)));
  let pips = '';
  for (let i = 1; i <= 5; i++) {
    pips += `<span class="lz-bm2-pip ${i <= v ? `is-on ${toneCls}` : ''}"></span>`;
  }
  return `
    <div class="lz-bm2-flavor-row">
      <span class="lz-bm2-flavor-lbl">${label}</span>
      <div class="lz-bm2-pips">${pips}</div>
      <span class="lz-bm2-flavor-val lz-bm2-num">${v}/5</span>
    </div>
  `;
}

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .lz-bm2-ov {
      position: fixed;
      inset: 0;
      z-index: var(--lz-z-modal, 56);
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      padding: clamp(10px, 2vh, 20px) clamp(10px, 2vw, 22px);
      background: var(--lz-backdrop, rgba(16, 22, 32, 0.44));
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
      color: var(--lz-ink, #14181f);
      user-select: none;
    }
    .lz-bm2-ov[hidden] { display: none !important; }
    .lz-bm2-num { font-variant-numeric: tabular-nums; }

    .lz-bm2-shell {
      width: min(1160px, 96vw);
      height: min(760px, calc(100dvh - 24px));
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: lzBm2Pop 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
    }
    @keyframes lzBm2Pop {
      from { opacity: 0; transform: scale(0.985) translateY(6px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }

    /* 1. 顶栏 */
    .lz-bm2-head {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 18px;
      background: var(--lz-white, #ffffff);
      border-bottom: 2px solid var(--lz-ink, #14181f);
    }
    .lz-bm2-head-left { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
    .lz-bm2-head-ico {
      width: 42px; height: 42px; flex: none;
      border-radius: 12px; display: grid; place-items: center;
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: 2px solid var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
    }
    .lz-bm2-eyebrow {
      font: 900 10.5px/1 var(--font-display, sans-serif);
      letter-spacing: 0.12em;
      color: var(--lz-jade-ink, #0c6b58);
      text-transform: uppercase;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .lz-bm2-title-row { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin-top: 3px; }
    .lz-bm2-title { margin: 0; font: 900 20px/1.12 var(--font-ui, sans-serif); color: var(--lz-ink, #14181f); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lz-bm2-sub { font: 700 12px/1.2 var(--font-ui, sans-serif); color: var(--lz-sub, #5b6675); }
    .lz-bm2-head-pills { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; justify-content: flex-end; flex: none; }
    .lz-bm2-pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 6px 11px; border-radius: 999px;
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 900 12px/1 var(--font-ui, sans-serif);
      box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
      white-space: nowrap;
    }
    .lz-bm2-pill.is-gold { background: var(--lz-gold-bg, #fff8e6); }
    .lz-bm2-pill.is-gold svg { color: var(--lz-gold, #f59e0b); }
    .lz-bm2-pill.is-drunk { cursor: pointer; background: #fff4ec; border-color: var(--lz-ink, #14181f); }
    .lz-bm2-pill.is-drunk:hover { background: var(--lz-lime, #ccf73a); }
    .lz-bm2-dot { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--lz-ink, #14181f); flex: none; }

    /* 2. 双 Tab 导航条 */
    .lz-bm2-tabs {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 18px;
      background: var(--lz-surface-soft, #eef2f7);
      border-bottom: 2px solid var(--lz-ink, #14181f);
    }
    .lz-bm2-tab-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .lz-bm2-tab {
      display: inline-flex; align-items: center; gap: 7px;
      padding: 8px 16px; border-radius: 999px;
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 900 13px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      transition: transform 0.12s var(--lz-ease), background 0.12s ease, box-shadow 0.12s ease;
    }
    .lz-bm2-tab:hover { background: var(--lz-surface-hover, #e6ebf2); }
    .lz-bm2-tab.is-active {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
    }
    .lz-bm2-tab.is-shenlong.is-active {
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      box-shadow: 3px 3px 0 #f5b83d;
    }
    .lz-bm2-tab-cnt {
      padding: 2px 7px; border-radius: 999px;
      background: rgba(20, 24, 31, 0.12);
      font: 900 10.5px/1 var(--font-display, sans-serif);
    }
    .lz-bm2-tab.is-shenlong.is-active .lz-bm2-tab-cnt {
      background: rgba(204, 247, 58, 0.22);
      color: var(--lz-lime, #ccf73a);
    }
    .lz-bm2-tab-hint {
      font: 800 11.5px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      white-space: nowrap;
    }

    /* 3. 主体双栏 */
    .lz-bm2-body {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(0, 1.08fr) minmax(375px, 0.94fr);
      gap: 14px;
      padding: 14px 18px;
      background: var(--lz-bg, #f4f6f9);
      overflow: hidden;
    }

    /* 左栏列表 */
    .lz-bm2-left { min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
    .lz-bm2-grid {
      flex: 1; min-height: 0; overflow-y: auto;
      padding: 2px 4px 10px 2px;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: max-content;
      gap: 10px;
      -webkit-overflow-scrolling: touch;
    }
    .lz-bm2-grid.is-shenlong-list {
      grid-template-columns: minmax(0, 1fr);
      gap: 11px;
    }

    /* 快饮 3D 卡片 */
    .lz-bm2-card {
      position: relative;
      display: flex; flex-direction: column; text-align: left;
      padding: 0; border-radius: 14px;
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.12);
      cursor: pointer; overflow: hidden;
      transition: transform 0.12s var(--lz-ease), box-shadow 0.12s var(--lz-ease);
    }
    .lz-bm2-card:hover { transform: translateY(-2px); box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.22); }
    .lz-bm2-card.is-selected {
      background: var(--lz-lime-soft, #f7fee0);
      box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
      outline: 2px solid var(--lz-lime, #ccf73a);
      outline-offset: -4px;
    }
    .lz-bm2-media {
      position: relative; width: 100%; aspect-ratio: 4 / 3;
      background: #eef2f7;
      border-bottom: 1.5px solid rgba(20, 24, 31, 0.12);
      overflow: hidden; display: grid; place-items: center;
    }
    .lz-bm2-media.is-dark { background: #10192b; }
    .lz-bm2-thumb { width: 100%; height: 100%; object-fit: cover; display: block; }
    .lz-bm2-ph {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
      width: 100%; height: 100%;
      color: var(--lz-sub, #5b6675); font: 800 11px/1.2 var(--font-ui, sans-serif);
    }
    .lz-bm2-media.is-dark .lz-bm2-ph { color: #b8c9e0; }
    .lz-bm2-card-badges {
      position: absolute; top: 7px; left: 7px; right: 7px;
      display: flex; align-items: center; justify-content: space-between; gap: 4px;
      pointer-events: none;
    }
    .lz-bm2-kick {
      display: inline-flex; align-items: center; gap: 3px;
      padding: 3px 7px; border-radius: 7px;
      border: 1.5px solid var(--lz-ink, #14181f);
      font: 900 10.5px/1 var(--font-ui, sans-serif);
      white-space: nowrap;
      box-shadow: 1.5px 1.5px 0 rgba(20, 24, 31, 0.18);
    }
    .lz-bm2-kick.is-flame { background: #14181f; color: #38e8ff; border-color: #38e8ff; }
    .lz-bm2-kick.is-strong { background: #ff4d5a; color: #ffffff; }
    .lz-bm2-kick.is-mid { background: var(--lz-gold-bg, #fff8e6); color: var(--lz-ink, #14181f); }
    .lz-bm2-kick.is-sober { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
    .lz-bm2-sip-tag {
      padding: 3px 6px; border-radius: 6px;
      border: 1.5px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      font: 900 10px/1 var(--font-ui, sans-serif);
    }
    .lz-bm2-card-info { padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 4px; }
    .lz-bm2-card-name { font: 900 14px/1.18 var(--font-ui, sans-serif); color: var(--lz-ink, #14181f); }
    .lz-bm2-card-en { font: 700 10px/1.1 var(--font-display, sans-serif); letter-spacing: 0.04em; color: var(--lz-muted, #677384); }
    .lz-bm2-card-foot { margin-top: 3px; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .lz-bm2-price { font: 900 15.5px/1 var(--font-display, sans-serif); color: var(--lz-ink, #14181f); }

    /* 神龙套 3 档横幅 VIP 卡片 */
    .lz-bm2-sl-card {
      display: grid;
      grid-template-columns: 168px minmax(0, 1fr);
      border-radius: 16px;
      border: 2.2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.16);
      cursor: pointer; text-align: left; padding: 0; overflow: hidden;
      transition: transform 0.13s var(--lz-ease), box-shadow 0.13s var(--lz-ease);
    }
    .lz-bm2-sl-card:hover { transform: translateY(-2px); box-shadow: 5px 5px 0 rgba(20, 24, 31, 0.24); }
    .lz-bm2-sl-card.is-selected {
      background: #fffdf2;
      box-shadow: 5px 5px 0 var(--lz-ink, #14181f);
      outline: 2.5px solid #f5b83d;
      outline-offset: -4px;
    }
    .lz-bm2-sl-media {
      position: relative;
      height: 100%; min-height: 132px;
      background: #101727;
      border-right: 2px solid var(--lz-ink, #14181f);
      display: grid; place-items: center; overflow: hidden;
    }
    .lz-bm2-sl-info { padding: 11px 13px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-width: 0; }
    .lz-bm2-sl-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .lz-bm2-sl-tier {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 3px 8px; border-radius: 6px;
      border: 1.5px solid var(--lz-ink, #14181f);
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      font: 900 10.5px/1 var(--font-ui, sans-serif);
    }
    .lz-bm2-sl-name { font: 900 15.5px/1.18 var(--font-ui, sans-serif); color: var(--lz-ink, #14181f); margin-top: 2px; }
    .lz-bm2-sl-sub { font: 700 11.5px/1.32 var(--font-ui, sans-serif); color: var(--lz-sub, #5b6675); }
    .lz-bm2-sl-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .lz-bm2-sl-chip {
      padding: 3px 7px; border-radius: 6px;
      border: 1.5px solid rgba(20, 24, 31, 0.22);
      background: var(--lz-gold-bg, #fff8e6);
      font: 800 10.5px/1 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }

    /* 右栏实时 3D 展台 + 档案与买单 */
    .lz-bm2-right { min-height: 0; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
    .lz-bm2-vp-card {
      position: relative;
      flex: 0 0 278px;
      width: 100%;
      border-radius: 16px;
      border: 2.2px solid var(--lz-ink, #14181f);
      background: radial-gradient(ellipse 78% 65% at 50% 30%, #ffffff, #e6eef7);
      box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.15);
      overflow: hidden;
    }
    .lz-bm2-vp-card.is-night {
      background: radial-gradient(ellipse 78% 68% at 50% 35%, #1d2a45, #0e1524);
    }
    .lz-bm2-vp-mount { width: 100%; height: 100%; position: relative; cursor: grab; touch-action: none; }
    .lz-bm2-vp-mount:active { cursor: grabbing; }
    .lz-bm2-vp-mount canvas { width: 100% !important; height: 100% !important; display: block; }
    .lz-bm2-vp-fallback {
      width: 100%; height: 100%; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 6px;
      color: var(--lz-sub, #5b6675); font: 800 12.5px/1.3 var(--font-ui, sans-serif);
    }
    .lz-bm2-vp-top-left {
      position: absolute; top: 9px; left: 9px;
      display: flex; align-items: center; gap: 5px; flex-wrap: wrap; max-width: 60%;
      pointer-events: none; z-index: 2;
    }
    .lz-bm2-vp-controls {
      position: absolute; top: 9px; right: 9px;
      display: flex; align-items: center; gap: 5px; z-index: 2;
    }
    .lz-bm2-vp-btn {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 5px 9px; border-radius: 999px;
      border: 1.8px solid var(--lz-ink, #14181f);
      background: rgba(255, 255, 255, 0.94);
      color: var(--lz-ink, #14181f);
      font: 800 11px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.16);
    }
    .lz-bm2-vp-btn.is-active { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
    .lz-bm2-vp-hint {
      position: absolute; left: 9px; bottom: 8px;
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 9px; border-radius: 999px;
      background: rgba(255, 255, 255, 0.90);
      border: 1.5px solid var(--lz-ink, #14181f);
      color: var(--lz-ink, #14181f);
      font: 800 10.5px/1 var(--font-ui, sans-serif);
      pointer-events: none; z-index: 2;
    }

    /* 详情档案 */
    .lz-bm2-detail {
      flex: 1; min-height: 0;
      display: flex; flex-direction: column;
      background: var(--lz-white, #ffffff);
      border: 2px solid var(--lz-ink, #14181f);
      border-radius: 16px;
      box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.12);
      overflow: hidden;
    }
    .lz-bm2-detail-scroll {
      flex: 1; min-height: 0; overflow-y: auto;
      padding: 12px 14px 10px;
      display: flex; flex-direction: column; gap: 9px;
      -webkit-overflow-scrolling: touch;
    }
    .lz-bm2-d-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
    .lz-bm2-d-name { margin: 0; font: 900 19px/1.15 var(--font-ui, sans-serif); color: var(--lz-ink, #14181f); }
    .lz-bm2-d-en { margin-top: 2px; font: 800 10.5px/1.1 var(--font-display, sans-serif); letter-spacing: 0.08em; color: var(--lz-muted, #677384); text-transform: uppercase; }
    .lz-bm2-d-price {
      flex: none; padding: 5px 11px; border-radius: 10px;
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-gold-bg, #fff8e6);
      font: 900 18px/1 var(--font-display, sans-serif);
      color: var(--lz-ink, #14181f);
      box-shadow: 2.5px 2.5px 0 var(--lz-ink, #14181f);
    }
    .lz-bm2-meta-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .lz-bm2-meta-chip {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 8px; border-radius: 7px;
      border: 1.5px solid rgba(20, 24, 31, 0.22);
      background: var(--lz-surface-soft, #eef2f7);
      font: 800 11px/1 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }

    .lz-bm2-flavors {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 12px; padding: 8px 10px; border-radius: 11px;
      background: var(--lz-bg, #f4f6f9);
      border: 1.5px solid rgba(20, 24, 31, 0.14);
    }
    .lz-bm2-flavor-row { display: flex; align-items: center; gap: 6px; }
    .lz-bm2-flavor-lbl { width: 38px; flex: none; font: 800 11px/1 var(--font-ui, sans-serif); color: var(--lz-sub, #5b6675); }
    .lz-bm2-pips { flex: 1; display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; }
    .lz-bm2-pip { height: 7px; border-radius: 3px; background: rgba(20, 24, 31, 0.10); border: 1px solid rgba(20, 24, 31, 0.18); }
    .lz-bm2-pip.is-on { border-color: var(--lz-ink, #14181f); }
    .lz-bm2-pip.is-on.tone-sweet { background: #f59e0b; }
    .lz-bm2-pip.is-on.tone-sour { background: #ccf73a; }
    .lz-bm2-pip.is-on.tone-strong { background: #ff4d5a; }
    .lz-bm2-pip.is-on.tone-fresh { background: #00b894; }
    .lz-bm2-flavor-val { width: 22px; flex: none; text-align: right; font: 900 10.5px/1 var(--font-display, sans-serif); }

    .lz-bm2-story { margin: 0; font: 700 12.5px/1.46 var(--font-ui, sans-serif); color: var(--lz-ink, #14181f); }

    /* 神龙套特权清单 */
    .lz-bm2-perks {
      list-style: none; margin: 0; padding: 9px 11px;
      border-radius: 12px; border: 2px solid var(--lz-ink, #14181f);
      background: #fffbeb;
      display: flex; flex-direction: column; gap: 6px;
      box-shadow: 2.5px 2.5px 0 rgba(20, 24, 31, 0.12);
    }
    .lz-bm2-perks li {
      display: flex; align-items: flex-start; gap: 7px;
      font: 800 12px/1.38 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-bm2-perk-ico {
      width: 18px; height: 18px; flex: none; margin-top: 1px;
      border-radius: 5px; display: grid; place-items: center;
      background: var(--lz-lime, #ccf73a);
      border: 1.5px solid var(--lz-ink, #14181f);
      color: var(--lz-ink, #14181f);
    }

    .lz-bm2-cta-bar {
      flex: none; padding: 10px 14px 12px;
      border-top: 2px solid rgba(20, 24, 31, 0.12);
      background: var(--lz-white, #ffffff);
      display: flex; flex-direction: column; gap: 7px;
    }
    .lz-bm2-notice {
      padding: 6px 10px; border-radius: 9px;
      border: 1.8px solid var(--lz-ink, #14181f);
      background: var(--lz-lime-soft, #f7fee0);
      color: var(--lz-ink, #14181f);
      font: 800 11.5px/1.35 var(--font-ui, sans-serif);
    }
    .lz-bm2-notice.is-error { background: #fff1f2; border-color: var(--lz-coral, #ff4d5a); color: #9f1239; }
    .lz-bm2-notice[hidden] { display: none; }
    .lz-bm2-cta-btn {
      width: 100%; padding: 12px 16px;
      font: 900 14.5px/1.1 var(--font-ui, sans-serif);
    }
    .lz-bm2-cta-btn.is-shenlong-cta {
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
    }

    /* 移动端竖屏 (390×844) */
    @media (max-width: 820px) {
      .lz-bm2-ov { padding: 6px; }
      .lz-bm2-shell { width: 100%; height: calc(100dvh - 12px); max-height: calc(100dvh - 12px); border-radius: 16px; }
      .lz-bm2-head {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        padding: 9px 12px;
        gap: 6px 8px;
      }
      .lz-bm2-head-left { grid-column: 1; grid-row: 1; min-width: 0; gap: 8px; }
      .lz-bm2-head .lz-close { grid-column: 2; grid-row: 1; width: 32px; height: 32px; flex: none; }
      .lz-bm2-head-pills { grid-column: 1 / -1; grid-row: 2; justify-content: flex-start; gap: 6px; }
      .lz-bm2-head-ico { width: 32px; height: 32px; border-radius: 9px; }
      .lz-bm2-eyebrow, .lz-bm2-sub, .lz-bm2-tab-hint { display: none; }
      .lz-bm2-title-row { margin-top: 0; flex-wrap: nowrap; }
      .lz-bm2-title { font-size: 15.5px; }
      .lz-bm2-pill { padding: 4px 8px; font-size: 11px; }
      .lz-bm2-tabs { padding: 7px 10px; }
      .lz-bm2-tab { padding: 6px 11px; font-size: 12px; }
      .lz-bm2-body {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        padding: 8px 10px 10px; gap: 8px;
        overflow-y: auto;
      }
      .lz-bm2-right { order: -1; overflow: visible; flex: none; }
      .lz-bm2-vp-card { flex: 0 0 206px; height: 206px; }
      .lz-bm2-vp-top-left { top: 7px; left: 7px; max-width: calc(100% - 14px); }
      .lz-bm2-vp-controls { top: auto; bottom: 7px; right: 7px; gap: 4px; }
      .lz-bm2-vp-btn { padding: 4px 8px; font-size: 10.5px; }
      .lz-bm2-vp-hint { display: none; }
      .lz-bm2-detail { overflow: visible; }
      .lz-bm2-detail-scroll { overflow: visible; padding: 10px 12px 8px; gap: 7px; }
      .lz-bm2-left { overflow: visible; min-height: 210px; }
      .lz-bm2-grid { overflow: visible; gap: 8px; }
      .lz-bm2-sl-card { grid-template-columns: 118px minmax(0, 1fr); }
      .lz-bm2-sl-media { min-height: 110px; }
    }

    /* 短横屏 (<=560px) */
    @media (max-height: 560px) and (orientation: landscape) {
      .lz-bm2-ov { padding: 5px; }
      .lz-bm2-shell { width: 100%; height: 100%; max-height: 100%; border-radius: 14px; }
      .lz-bm2-head { padding: 6px 12px; }
      .lz-bm2-head-ico { width: 32px; height: 32px; }
      .lz-bm2-eyebrow, .lz-bm2-sub, .lz-bm2-tab-hint, .lz-bm2-vp-hint { display: none; }
      .lz-bm2-title { font-size: 15px; }
      .lz-bm2-tabs { padding: 5px 12px; }
      .lz-bm2-tab { padding: 5px 10px; font-size: 11.5px; }
      .lz-bm2-body {
        grid-template-columns: minmax(0, 1.05fr) minmax(310px, 0.95fr);
        grid-template-rows: minmax(0, 1fr);
        padding: 7px 10px 8px; gap: 8px; overflow: hidden;
      }
      .lz-bm2-right { order: 0; overflow: hidden; gap: 6px; }
      .lz-bm2-vp-card { flex: 0 0 138px; height: 138px; }
      .lz-bm2-detail { flex: 1; min-height: 0; overflow: hidden; }
      .lz-bm2-detail-scroll { padding: 8px 10px 6px; overflow-y: auto; }
      .lz-bm2-left { overflow: hidden; }
      .lz-bm2-grid { overflow-y: auto; }
      .lz-bm2-cta-bar { padding: 7px 10px 8px; }
      .lz-bm2-cta-btn { padding: 8px 12px; font-size: 13px; }
    }
  `;
  document.head.appendChild(st);
}

/**
 * 创建 Club 2.0 2-Tab 3D 酒水与神龙套 VIP 弹窗
 */
export function createBarMenuModal({
  engine = null,
  renderer = null,
  progressStore = null,
  sound = null,
  hud = null,
  getBarState = null,
  onOrderDrink = null,
  onLaunchShenlong = null,
  onOpenChange = null,
  onClose = null,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  if (hasDom) ensureStyles();

  let engineRef = engine;
  let rendererRef = renderer;
  let openState = false;
  let busySubmit = false;

  let currentVenueId = 'main_bar';
  let currentVenueName = '';
  let activeTab = 'fast'; // 'fast' | 'shenlong'
  let selectedDrinkId = BAR_FAST_DRINKS[0]?.id || 'b52_flaming_shot';
  let selectedPkgId = SHENLONG_PACKAGES[2]?.id || 'liujiang_dragon_36';
  let nightPreview = true; // 俱乐部默认夜场棚拍让蓝焰 B-52 与神龙金车极致耀眼！
  let activeCamPreset = 'hero';
  let noticeMsg = '';
  let noticeErr = false;

  let localBarState = {
    tastedIds: [],
    tipsy: 0,
    drunkLevel: 0,
    coins: null,
    activeShenlong: null,
  };

  let studioViewport = null;
  let vpMountEl = null;
  let loadedStudioKey = '';
  let studioElapsed = 0;

  let thumbQueue = [];
  let thumbRafId = 0;
  let thumbToken = 0;

  let ovEl = null;
  let eyebrowEl = null;
  let titleEl = null;
  let subEl = null;
  let headMetricsEl = null;
  let tabGroupEl = null;
  let tabHintEl = null;
  let gridEl = null;
  let vpCardEl = null;
  let vpTopLeftEl = null;
  let vpControlsEl = null;
  let detailScrollEl = null;
  let noticeEl = null;
  let ctaBtnEl = null;

  function resolveRenderer() {
    return rendererRef || engineRef?.renderer || null;
  }

  function pullState() {
    const ext = typeof getBarState === 'function' ? getBarState() : null;
    if (ext && typeof ext === 'object') {
      if (Array.isArray(ext.tastedIds)) localBarState.tastedIds = ext.tastedIds;
      const drunk = Number.isFinite(Number(ext.drunkLevel))
        ? Number(ext.drunkLevel)
        : Number.isFinite(Number(ext.tipsy))
          ? Number(ext.tipsy)
          : localBarState.drunkLevel;
      localBarState.drunkLevel = drunk;
      localBarState.tipsy = drunk;
      if (Number.isFinite(Number(ext.coins))) localBarState.coins = Number(ext.coins);
      if (ext.activeShenlong !== undefined) localBarState.activeShenlong = ext.activeShenlong;
    }
    return localBarState;
  }

  function getCoins() {
    if (progressStore?.isInfiniteCoins?.()) return 999999999;
    const sc = Number(progressStore?.getCoins?.());
    if (Number.isFinite(sc)) return sc;
    return Number(localBarState.coins) || 0;
  }

  function formatCoins() {
    if (progressStore?.isInfiniteCoins?.()) return '∞';
    return getCoins().toLocaleString();
  }

  function cancelThumbQueue() {
    thumbToken++;
    thumbQueue = [];
    if (thumbRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(thumbRafId);
    }
    thumbRafId = 0;
  }

  function pumpThumbs(token) {
    if (token !== thumbToken || !openState || !gridEl) {
      thumbRafId = 0;
      return;
    }
    const r = resolveRenderer();
    if (!r || thumbQueue.length === 0) {
      thumbRafId = 0;
      return;
    }
    const batch = 2;
    for (let k = 0; k < batch && thumbQueue.length > 0; k++) {
      const task = thumbQueue.shift();
      const url =
        task.kind === 'shenlong'
          ? captureShenlong3DThumb(task.item, r)
          : captureDrink3DThumb(task.item, r, nightPreview);
      if (url && gridEl) {
        const slot = gridEl.querySelector(`[data-bm2-media="${task.kind}:${task.item.id}"]`);
        if (slot) {
          let img = slot.querySelector('img.lz-bm2-thumb');
          if (!img) {
            const ph = slot.querySelector('.lz-bm2-ph');
            if (ph) ph.remove();
            img = document.createElement('img');
            img.className = 'lz-bm2-thumb';
            img.alt = task.item.name;
            slot.insertBefore(img, slot.firstChild);
          }
          img.src = url;
        }
      }
    }
    if (thumbQueue.length > 0 && typeof requestAnimationFrame === 'function') {
      thumbRafId = requestAnimationFrame(() => pumpThumbs(token));
    } else {
      thumbRafId = 0;
    }
  }

  function scheduleThumbs() {
    cancelThumbQueue();
    const r = resolveRenderer();
    if (!r || !openState) return;
    const tasks = [];
    if (activeTab === 'shenlong') {
      for (const pkg of SHENLONG_PACKAGES) {
        if (!getCachedStudioThumbnail(getShenlongThumbKey(pkg.id))) {
          tasks.push({ kind: 'shenlong', item: pkg });
        }
      }
    } else {
      for (const d of BAR_FAST_DRINKS) {
        if (!getCachedStudioThumbnail(getDrinkThumbKey(d.id, nightPreview))) {
          tasks.push({ kind: 'fast', item: d });
        }
      }
    }
    if (tasks.length === 0) return;
    thumbQueue = tasks;
    pumpThumbs(thumbToken);
  }

  function ensureViewport() {
    if (!hasDom) return null;
    if (!vpMountEl) {
      vpMountEl = document.createElement('div');
      vpMountEl.className = 'lz-bm2-vp-mount';
    }
    const r = resolveRenderer();
    if (!r) return null;
    if (!studioViewport || studioViewport.isDisposed) {
      studioViewport = createLiveStudioViewport({
        renderer: r,
        engine: engineRef,
        container: vpMountEl,
        maxWidth: 840,
        maxHeight: 560,
        maxDpr: 1.25,
        fov: 27,
        darkBackdrop: true,
        backgroundColor: 0xecf2f8,
        darkBackgroundColor: 0x101829,
        showPedestal: true,
        autoSpin: true,
        autoSpinSpeed: 0.36,
        initialPreset: DRINK_CAM_PRESETS.hero,
        autoStart: false,
        onTick: (dt, model) => {
          const step = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
          studioElapsed += step;
          model?.userData?.__studioInst?.update?.(step, studioElapsed);
        },
      });
      loadedStudioKey = '';
    }
    return studioViewport;
  }

  function syncStudioModel({ force = false, immediate = false } = {}) {
    if (!vpCardEl) return;
    const isShenlong = activeTab === 'shenlong';
    const item = isShenlong
      ? getShenlongPackageById(selectedPkgId) || SHENLONG_PACKAGES[0]
      : getCocktailById(selectedDrinkId) || BAR_FAST_DRINKS[0];
    if (!item) return;

    const useDark = isShenlong ? true : nightPreview || Boolean(item.isFlaming);
    vpCardEl.classList.toggle('is-night', useDark);
    const vp = ensureViewport();

    if (vp) {
      if (vpMountEl.parentNode !== vpCardEl) {
        vpCardEl.insertBefore(vpMountEl, vpCardEl.firstChild);
      }
      const fb = vpCardEl.querySelector('.lz-bm2-vp-fallback');
      if (fb) fb.remove();

      const key = `${activeTab}:${item.id}`;
      if (force || loadedStudioKey !== key) {
        studioElapsed = 0;
        const model = isShenlong
          ? buildStudioShenlongTurntable(item)
          : buildStudioDrinkTurntable(item);
        const presets = isShenlong ? SHENLONG_CAM_PRESETS : DRINK_CAM_PRESETS;
        vp.setModel(model, {
          autoFrame: true,
          disposePrevious: true,
          ownsModel: true,
          sanitize: true,
          keepAdditive: true,
          groundAlign: true,
          preset: presets[activeCamPreset] || presets.hero,
          immediate: Boolean(immediate),
        });
        loadedStudioKey = key;
      }
      vp.setDarkBackdrop(useDark, { immediate: Boolean(immediate) });
      vp.setVisible(openState);
      if (openState) {
        vp.resize();
        vp.start();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            if (openState && studioViewport && !studioViewport.isDisposed) {
              studioViewport.resize();
            }
          });
        }
      } else {
        vp.stop();
      }
    } else {
      let fb = vpCardEl.querySelector('.lz-bm2-vp-fallback');
      if (!fb) {
        fb = document.createElement('div');
        fb.className = 'lz-bm2-vp-fallback';
        vpCardEl.insertBefore(fb, vpCardEl.firstChild);
      }
      fb.innerHTML = `${isShenlong ? SVG.crown : SVG.flame}<span>${escapeHtml(item.name)} · 3D 实时展台</span>`;
    }
  }

  function ensureOverlay() {
    if (!hasDom || ovEl) return;
    ovEl = document.createElement('div');
    ovEl.className = 'lz-bm2-ov';
    ovEl.setAttribute('data-role', 'bar-menu-modal');
    ovEl.hidden = true;
    ovEl.innerHTML = `
      <div class="lz-shell lz-bm2-shell" role="dialog" aria-modal="true" aria-label="萝卜洲俱乐部酒水与神龙套">
        <header class="lz-bm2-head">
          <div class="lz-bm2-head-left">
            <div class="lz-bm2-head-ico">${SVG.flame}</div>
            <div style="min-width:0;flex:1">
              <div class="lz-bm2-eyebrow" data-bm2-eyebrow></div>
              <div class="lz-bm2-title-row">
                <h2 class="lz-bm2-title" data-bm2-title></h2>
                <span class="lz-bm2-sub" data-bm2-sub></span>
              </div>
            </div>
          </div>
          <div class="lz-bm2-head-pills" data-bm2-head-metrics></div>
          <button type="button" class="lz-close" data-bm2-close aria-label="关闭">${SVG.close}</button>
        </header>

        <div class="lz-bm2-tabs">
          <div class="lz-bm2-tab-group" data-bm2-tab-group role="tablist"></div>
          <span class="lz-bm2-tab-hint" data-bm2-tab-hint></span>
        </div>

        <div class="lz-bm2-body">
          <section class="lz-bm2-left">
            <div class="lz-bm2-grid" data-bm2-grid></div>
          </section>

          <aside class="lz-bm2-right">
            <div class="lz-bm2-vp-card is-night" data-bm2-vp-card>
              <div class="lz-bm2-vp-top-left" data-bm2-vp-top-left></div>
              <div class="lz-bm2-vp-controls" data-bm2-vp-controls></div>
              <div class="lz-bm2-vp-hint">${SVG.orbit}<span>拖拽 360° 赏 3D 实景 · 滚轮缩放</span></div>
            </div>

            <div class="lz-bm2-detail">
              <div class="lz-bm2-detail-scroll" data-bm2-detail-scroll></div>
              <div class="lz-bm2-cta-bar">
                <div class="lz-bm2-notice" data-bm2-notice hidden></div>
                <button type="button" class="lz-btn lz-btn-primary lz-bm2-cta-btn" data-bm2-cta-btn></button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    eyebrowEl = ovEl.querySelector('[data-bm2-eyebrow]');
    titleEl = ovEl.querySelector('[data-bm2-title]');
    subEl = ovEl.querySelector('[data-bm2-sub]');
    headMetricsEl = ovEl.querySelector('[data-bm2-head-metrics]');
    tabGroupEl = ovEl.querySelector('[data-bm2-tab-group]');
    tabHintEl = ovEl.querySelector('[data-bm2-tab-hint]');
    gridEl = ovEl.querySelector('[data-bm2-grid]');
    vpCardEl = ovEl.querySelector('[data-bm2-vp-card]');
    vpTopLeftEl = ovEl.querySelector('[data-bm2-vp-top-left]');
    vpControlsEl = ovEl.querySelector('[data-bm2-vp-controls]');
    detailScrollEl = ovEl.querySelector('[data-bm2-detail-scroll]');
    noticeEl = ovEl.querySelector('[data-bm2-notice]');
    ctaBtnEl = ovEl.querySelector('[data-bm2-cta-btn]');

    ovEl.addEventListener('click', (e) => {
      if (e.target === ovEl) {
        sound?.playUiClick?.();
        close();
      }
    });
    ovEl.querySelectorAll('[data-bm2-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound?.playUiClick?.();
        close();
      });
    });
    ctaBtnEl.addEventListener('click', () => {
      handlePrimaryAction();
    });

    document.body.appendChild(ovEl);
  }

  async function handlePrimaryAction() {
    if (busySubmit) return;
    const coins = getCoins();

    if (activeTab === 'shenlong') {
      const pkg = getShenlongPackageById(selectedPkgId) || SHENLONG_PACKAGES[0];
      if (!pkg) return;
      if (coins < pkg.price) {
        noticeMsg = `柳币不足，开启「${pkg.name}」需要 ¥${pkg.price.toLocaleString()}`;
        noticeErr = true;
        renderDetail();
        return;
      }
      sound?.playUiClick?.();
      busySubmit = true;
      noticeMsg = `正在呼叫神龙巡游车队进场「${pkg.name}」…`;
      noticeErr = false;
      renderDetail();

      try {
        let res = null;
        if (typeof onLaunchShenlong === 'function') {
          res = await onLaunchShenlong({ packageId: pkg.id, venueId: currentVenueId });
        } else if (typeof fetch === 'function') {
          const resp = await fetch('/api/bar/shenlong', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ packageId: pkg.id }),
          });
          res = await resp.json().catch(() => ({ ok: false, error: '神龙套响应解析失败' }));
          if (!resp.ok && res && res.ok !== false) res.ok = false;
        }
        if (res && res.ok) {
          if (Number.isFinite(Number(res.coins))) localBarState.coins = Number(res.coins);
          busySubmit = false;
          hud?.showToast?.(`神龙套「${pkg.name}」已开启！全岛激光聚焦，全员免费抢香槟！`);
          close();
          return;
        }
        noticeMsg = res?.error || '开启神龙套失败，请稍后重试';
        noticeErr = true;
      } catch (err) {
        noticeMsg = err?.message || '网络异常，开启神龙套失败';
        noticeErr = true;
      } finally {
        busySubmit = false;
        if (openState) render({ syncModel: false });
      }
      return;
    }

    // Tab 1: 快饮 & 火焰一口闷
    const drink = getCocktailById(selectedDrinkId) || BAR_FAST_DRINKS[0];
    if (!drink) return;
    if (coins < drink.price) {
      noticeMsg = `柳币不足，需要 ¥${drink.price.toLocaleString()}`;
      noticeErr = true;
      renderDetail();
      return;
    }
    sound?.playUiClick?.();
    busySubmit = true;
    noticeMsg = drink.isFlaming ? `正在点燃「${drink.name}」…` : `正在上酒「${drink.name}」…`;
    noticeErr = false;
    renderDetail();

    try {
      let res = null;
      if (typeof onOrderDrink === 'function') {
        res = await onOrderDrink({ drinkId: drink.id, venueId: currentVenueId });
      } else if (typeof fetch === 'function') {
        const resp = await fetch('/api/bar/order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ drinkId: drink.id, venueId: currentVenueId }),
        });
        res = await resp.json().catch(() => ({ ok: false, error: '下单响应解析失败' }));
        if (!resp.ok && res && res.ok !== false) res.ok = false;
      }
      if (res && res.ok) {
        if (Array.isArray(res.tastedIds)) localBarState.tastedIds = res.tastedIds;
        if (Number.isFinite(Number(res.coins))) localBarState.coins = Number(res.coins);
        busySubmit = false;
        hud?.showToast?.(
          drink.sips === 1
            ? `已点「${drink.name}」 · 按 [R] 一口闷直接起飞！`
            : `已点「${drink.name}」 · 按 [R] 痛饮 / [G] 干杯 / [Z] 热舞`
        );
        close();
        return;
      }
      noticeMsg = res?.error || '下单失败，请稍后重试';
      noticeErr = true;
    } catch (err) {
      noticeMsg = err?.message || '网络异常，下单失败';
      noticeErr = true;
    } finally {
      busySubmit = false;
      if (openState) render({ syncModel: false });
    }
  }

  function renderHeader(state) {
    const meta = VENUE_META[currentVenueId] || VENUE_META.main_bar;
    eyebrowEl.textContent = meta.eyebrow;
    titleEl.textContent = currentVenueName || meta.title;
    subEl.textContent = meta.subtitle;

    const drunk = Math.max(0, Math.min(100, Math.round(Number(state.drunkLevel) || 0)));
    const st = getTipsyStage(drunk);

    headMetricsEl.innerHTML = `
      <button type="button" class="lz-bm2-pill is-drunk lz-bm2-num" data-bm2-sober-jump title="点击快速选蜂蜜醒酒水">
        <span class="lz-bm2-dot" style="background:${escapeHtml(st.color)}"></span>
        <span>${escapeHtml(st.label)} ${drunk}%</span>
      </button>
      <span class="lz-bm2-pill is-gold lz-bm2-num" data-bm2-coins>
        ${SVG.coin}<span>¥${escapeHtml(formatCoins())}</span>
      </span>
    `;

    headMetricsEl.querySelector('[data-bm2-sober-jump]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      activeTab = 'fast';
      selectedDrinkId = 'honey_lemon_sober';
      noticeMsg = '';
      noticeErr = false;
      render({ syncModel: true, immediateModel: false });
    });
  }

  function renderTabs() {
    tabGroupEl.innerHTML = `
      <button type="button" role="tab" aria-selected="${activeTab === 'fast'}" class="lz-bm2-tab ${activeTab === 'fast' ? 'is-active' : ''}" data-bm2-tab="fast">
        ${SVG.flame}<span>快饮 &amp; 火焰一口闷</span><span class="lz-bm2-tab-cnt lz-bm2-num">${BAR_FAST_DRINKS.length}</span>
      </button>
      <button type="button" role="tab" aria-selected="${activeTab === 'shenlong'}" class="lz-bm2-tab is-shenlong ${activeTab === 'shenlong' ? 'is-active' : ''}" data-bm2-tab="shenlong">
        ${SVG.crown}<span>神龙套 · 全场排面</span><span class="lz-bm2-tab-cnt lz-bm2-num">${SHENLONG_PACKAGES.length}</span>
      </button>
    `;
    tabHintEl.textContent =
      activeTab === 'shenlong'
        ? '开套瞬间全岛激光聚焦 · 巡游车队进场 · 全员免费领香槟'
        : '1 秒下单直接上酒 · 喝到 55%+ 触发 S 弯晃走 & 爆笑醉话';

    tabGroupEl.querySelectorAll('[data-bm2-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-bm2-tab');
        if (!nextTab || nextTab === activeTab) return;
        sound?.playUiClick?.();
        activeTab = nextTab;
        activeCamPreset = 'hero';
        noticeMsg = '';
        noticeErr = false;
        render({ syncModel: true, immediateModel: false });
      });
    });
  }

  function renderList(state) {
    const prevScroll = gridEl ? gridEl.scrollTop : 0;
    const isShenlong = activeTab === 'shenlong';
    gridEl.classList.toggle('is-shenlong-list', isShenlong);

    if (isShenlong) {
      gridEl.innerHTML = SHENLONG_PACKAGES.map((pkg) => {
        const sel = pkg.id === selectedPkgId;
        const cached = getCachedStudioThumbnail(getShenlongThumbKey(pkg.id));
        const mediaHtml = cached
          ? `<img class="lz-bm2-thumb" src="${cached}" alt="${escapeHtml(pkg.name)}" />`
          : `<div class="lz-bm2-ph">${SVG.crown}<span>3D 展台拍摄中…</span></div>`;
        return `
          <button type="button" class="lz-bm2-sl-card ${sel ? 'is-selected' : ''}" data-bm2-pkg="${escapeHtml(pkg.id)}">
            <div class="lz-bm2-sl-media" data-bm2-media="shenlong:${escapeHtml(pkg.id)}">${mediaHtml}</div>
            <div class="lz-bm2-sl-info">
              <div>
                <div class="lz-bm2-sl-top">
                  <span class="lz-bm2-sl-tier">${SVG.crown}<span>TIER ${pkg.tier} · ${escapeHtml(pkg.badge)}</span></span>
                  <span class="lz-bm2-price lz-bm2-num">¥${pkg.price.toLocaleString()}</span>
                </div>
                <div class="lz-bm2-sl-name">${escapeHtml(pkg.name)}</div>
                <div class="lz-bm2-sl-sub">${escapeHtml(pkg.bannerSubtitle)}</div>
              </div>
              <div class="lz-bm2-sl-meta">
                <span class="lz-bm2-sl-chip lz-bm2-num">${pkg.bottleCount} 瓶黑桃金箔</span>
                <span class="lz-bm2-sl-chip lz-bm2-num">全员免费领 ${pkg.freeFlutes} 杯</span>
                <span class="lz-bm2-sl-chip lz-bm2-num">${pkg.paradeDurationSec}s 全岛巡游</span>
              </div>
            </div>
          </button>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-bm2-pkg]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-bm2-pkg');
          if (!id || id === selectedPkgId) return;
          sound?.playUiClick?.();
          selectedPkgId = id;
          noticeMsg = '';
          noticeErr = false;
          gridEl.querySelectorAll('.lz-bm2-sl-card').forEach((c) => {
            c.classList.toggle('is-selected', c.getAttribute('data-bm2-pkg') === selectedPkgId);
          });
          renderDetail();
          syncStudioModel({ force: true, immediate: false });
        });
      });
    } else {
      const tastedSet = new Set(state.tastedIds || []);
      gridEl.innerHTML = BAR_FAST_DRINKS.map((drink) => {
        const sel = drink.id === selectedDrinkId;
        const tasted = tastedSet.has(drink.id);
        const cached = getCachedStudioThumbnail(getDrinkThumbKey(drink.id, nightPreview));
        const isDark = nightPreview || Boolean(drink.isFlaming);
        const isSober = Number(drink.drunkDelta) < 0;
        const kickCls = drink.isFlaming
          ? 'is-flame'
          : isSober
            ? 'is-sober'
            : Number(drink.drunkDelta) >= 28
              ? 'is-strong'
              : 'is-mid';

        const mediaHtml = cached
          ? `<img class="lz-bm2-thumb" src="${cached}" alt="${escapeHtml(drink.name)}" />`
          : `<div class="lz-bm2-ph">${drink.isFlaming ? SVG.flame : SVG.glass}<span>${escapeHtml(GLASS_LABELS[drink.glassType] || '3D 酒杯')}</span></div>`;

        return `
          <button type="button" class="lz-bm2-card ${sel ? 'is-selected' : ''}" data-bm2-drink="${escapeHtml(drink.id)}">
            <div class="lz-bm2-media ${isDark ? 'is-dark' : ''}" data-bm2-media="fast:${escapeHtml(drink.id)}">
              ${mediaHtml}
              <div class="lz-bm2-card-badges">
                <span class="lz-bm2-kick ${kickCls} lz-bm2-num">${drink.isFlaming ? SVG.flame : ''}${escapeHtml(drink.kickLabel || `+${drink.drunkDelta}%`)}</span>
                <span class="lz-bm2-sip-tag lz-bm2-num">${drink.sips === 1 ? '一口闷' : `${drink.sips}口`}</span>
              </div>
            </div>
            <div class="lz-bm2-card-info">
              <div class="lz-bm2-card-name">${escapeHtml(drink.name)}</div>
              <div class="lz-bm2-card-en">${escapeHtml(drink.enName)}</div>
              <div class="lz-bm2-card-foot">
                <span class="lz-bm2-price lz-bm2-num">¥${drink.price.toLocaleString()}</span>
                <span class="lz-badge ${tasted ? 'lz-badge-jade' : ''}" style="font-size:10px;padding:2px 6px">
                  ${tasted ? `${SVG.check} 尝过` : `${drink.abv}°`}
                </span>
              </div>
            </div>
          </button>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-bm2-drink]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-bm2-drink');
          if (!id || id === selectedDrinkId) return;
          sound?.playUiClick?.();
          selectedDrinkId = id;
          noticeMsg = '';
          noticeErr = false;
          gridEl.querySelectorAll('.lz-bm2-card').forEach((c) => {
            c.classList.toggle('is-selected', c.getAttribute('data-bm2-drink') === selectedDrinkId);
          });
          renderDetail();
          syncStudioModel({ force: true, immediate: false });
        });
      });
    }

    scheduleThumbs();
    if (gridEl && prevScroll > 0) gridEl.scrollTop = prevScroll;
  }

  function renderDetail() {
    const isShenlong = activeTab === 'shenlong';
    const coins = getCoins();

    vpControlsEl.innerHTML = `
      <button type="button" class="lz-bm2-vp-btn ${activeCamPreset === 'hero' ? 'is-active' : ''}" data-bm2-cam="hero">
        ${SVG.camera}<span>全景</span>
      </button>
      <button type="button" class="lz-bm2-vp-btn ${activeCamPreset === 'closeup' ? 'is-active' : ''}" data-bm2-cam="closeup">
        ${SVG.spark}<span>特写</span>
      </button>
      ${
        !isShenlong
          ? `<button type="button" class="lz-bm2-vp-btn ${nightPreview ? 'is-active' : ''}" data-bm2-night>
               ${nightPreview ? SVG.sun : SVG.moon}<span>${nightPreview ? '日间' : '夜场'}</span>
             </button>`
          : ''
      }
    `;
    vpControlsEl.querySelectorAll('[data-bm2-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextCam = btn.getAttribute('data-bm2-cam') || 'hero';
        if (nextCam === activeCamPreset) return;
        sound?.playUiClick?.();
        activeCamPreset = nextCam;
        const presets = isShenlong ? SHENLONG_CAM_PRESETS : DRINK_CAM_PRESETS;
        studioViewport?.setPreset?.(presets[activeCamPreset] || presets.hero, { immediate: false });
        renderDetail();
      });
    });
    vpControlsEl.querySelector('[data-bm2-night]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      nightPreview = !nightPreview;
      render({ syncModel: true, immediateModel: false });
    });

    if (isShenlong) {
      const pkg = getShenlongPackageById(selectedPkgId) || SHENLONG_PACKAGES[0];
      if (!pkg) return;
      const canAfford = coins >= pkg.price;

      vpTopLeftEl.innerHTML = `
        <span class="lz-badge lz-badge-lime">${SVG.crown}<span>${escapeHtml(pkg.badge)}</span></span>
        <span class="lz-badge lz-badge-gold lz-bm2-num">${pkg.bottleCount} 瓶黑桃金箔</span>
      `;

      detailScrollEl.innerHTML = `
        <div class="lz-bm2-d-head">
          <div style="min-width:0">
            <h3 class="lz-bm2-d-name">${escapeHtml(pkg.name)}</h3>
            <div class="lz-bm2-d-en">${escapeHtml(pkg.enName)}</div>
          </div>
          <span class="lz-bm2-d-price lz-bm2-num">¥${pkg.price.toLocaleString()}</span>
        </div>

        <div class="lz-bm2-meta-row">
          <span class="lz-bm2-meta-chip lz-bm2-num">${SVG.spark}<span>巡游 ${pkg.paradeDurationSec}s</span></span>
          <span class="lz-bm2-meta-chip lz-bm2-num">${SVG.users}<span>全员免费领 ${pkg.freeFlutes} 杯香槟</span></span>
          <span class="lz-bm2-meta-chip">${SVG.bolt}<span>全岛灯光聚焦</span></span>
        </div>

        <p class="lz-bm2-story">${escapeHtml(pkg.bannerSubtitle)}</p>

        <ul class="lz-bm2-perks">
          ${(pkg.perks || [])
            .map(
              (perk) => `
                <li>
                  <span class="lz-bm2-perk-ico">${SVG.check}</span>
                  <span>${escapeHtml(perk)}</span>
                </li>
              `
            )
            .join('')}
        </ul>
      `;

      if (noticeMsg) {
        noticeEl.hidden = false;
        noticeEl.className = `lz-bm2-notice ${noticeErr ? 'is-error' : ''}`;
        noticeEl.textContent = noticeMsg;
      } else {
        noticeEl.hidden = true;
      }

      if (busySubmit) {
        ctaBtnEl.disabled = true;
        ctaBtnEl.className = 'lz-btn lz-btn-primary lz-bm2-cta-btn is-shenlong-cta';
        ctaBtnEl.innerHTML = `${SVG.crown}<span>巡游车队集结进场中…</span>`;
      } else if (!canAfford) {
        ctaBtnEl.disabled = true;
        ctaBtnEl.className = 'lz-btn lz-btn-ghost lz-bm2-cta-btn';
        ctaBtnEl.innerHTML = `${SVG.coin}<span class="lz-bm2-num">柳币不足 · 需 ¥${pkg.price.toLocaleString()}</span>`;
      } else {
        ctaBtnEl.disabled = false;
        ctaBtnEl.className = 'lz-btn lz-btn-primary lz-bm2-cta-btn is-shenlong-cta';
        ctaBtnEl.innerHTML = `${SVG.crown}<span class="lz-bm2-num">开启神龙套 · 全场买单！ ¥${pkg.price.toLocaleString()}</span>`;
      }
      return;
    }

    // Tab 1: 快饮 & 火焰一口闷
    const drink = getCocktailById(selectedDrinkId) || BAR_FAST_DRINKS[0];
    if (!drink) return;
    const canAfford = coins >= drink.price;
    const isSober = Number(drink.drunkDelta) < 0;
    const kickCls = drink.isFlaming
      ? 'is-flame'
      : isSober
        ? 'is-sober'
        : Number(drink.drunkDelta) >= 28
          ? 'is-strong'
          : 'is-mid';

    vpTopLeftEl.innerHTML = `
      <span class="lz-badge ${drink.isFlaming ? 'lz-badge-coral' : isSober ? 'lz-badge-lime' : ''}">
        ${escapeHtml(drink.tag || GLASS_LABELS[drink.glassType] || '快饮')}
      </span>
      <span class="lz-badge">${escapeHtml(GLASS_LABELS[drink.glassType] || drink.glassType)}</span>
    `;

    detailScrollEl.innerHTML = `
      <div class="lz-bm2-d-head">
        <div style="min-width:0">
          <h3 class="lz-bm2-d-name">${escapeHtml(drink.name)}</h3>
          <div class="lz-bm2-d-en">${escapeHtml(drink.enName)}</div>
        </div>
        <span class="lz-bm2-d-price lz-bm2-num">¥${drink.price.toLocaleString()}</span>
      </div>

      <div class="lz-bm2-meta-row">
        <span class="lz-bm2-kick ${kickCls} lz-bm2-num">${drink.isFlaming ? SVG.flame : ''}${escapeHtml(drink.kickLabel || `醉酒 +${drink.drunkDelta}%`)}</span>
        <span class="lz-bm2-meta-chip lz-bm2-num">${drink.abv}° ABV</span>
        <span class="lz-bm2-meta-chip lz-bm2-num">${drink.sips === 1 ? '1 秒一口闷' : `${drink.sips} 口痛饮`}</span>
      </div>

      <div class="lz-bm2-flavors" aria-label="风味参数">
        ${buildFlavorBarHtml('甜度', drink.flavor?.sweet, 'tone-sweet')}
        ${buildFlavorBarHtml('酸度', drink.flavor?.sour, 'tone-sour')}
        ${buildFlavorBarHtml('劲道', drink.flavor?.strong, 'tone-strong')}
        ${buildFlavorBarHtml('清爽', drink.flavor?.fresh, 'tone-fresh')}
      </div>

      <p class="lz-bm2-story">${escapeHtml(drink.tastingNote)}</p>
    `;

    if (noticeMsg) {
      noticeEl.hidden = false;
      noticeEl.className = `lz-bm2-notice ${noticeErr ? 'is-error' : ''}`;
      noticeEl.textContent = noticeMsg;
    } else {
      noticeEl.hidden = true;
    }

    if (busySubmit) {
      ctaBtnEl.disabled = true;
      ctaBtnEl.className = 'lz-btn lz-btn-primary lz-bm2-cta-btn';
      ctaBtnEl.innerHTML = `${SVG.flame}<span>正在极速上酒…</span>`;
    } else if (!canAfford) {
      ctaBtnEl.disabled = true;
      ctaBtnEl.className = 'lz-btn lz-btn-ghost lz-bm2-cta-btn';
      ctaBtnEl.innerHTML = `${SVG.coin}<span class="lz-bm2-num">柳币不足 · 需 ¥${drink.price.toLocaleString()}</span>`;
    } else {
      ctaBtnEl.disabled = false;
      ctaBtnEl.className = 'lz-btn lz-btn-primary lz-bm2-cta-btn';
      const label = drink.isFlaming
        ? `点这杯火焰一口闷 · ¥${drink.price.toLocaleString()}`
        : isSober
          ? `来一杯一口秒醒 · ¥${drink.price.toLocaleString()}`
          : `1 秒点这杯 · ¥${drink.price.toLocaleString()}`;
      ctaBtnEl.innerHTML = `${drink.isFlaming ? SVG.flame : SVG.glass}<span class="lz-bm2-num">${label}</span>`;
    }
  }

  function render({ syncModel = true, immediateModel = false } = {}) {
    if (!ovEl || !openState) return;
    const state = pullState();
    renderHeader(state);
    renderTabs();
    renderList(state);
    renderDetail();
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

  function setBarState(nextState) {
    if (!nextState || typeof nextState !== 'object') return;
    if (Array.isArray(nextState.tastedIds)) localBarState.tastedIds = nextState.tastedIds;
    if (Number.isFinite(Number(nextState.drunkLevel))) {
      localBarState.drunkLevel = Number(nextState.drunkLevel);
      localBarState.tipsy = localBarState.drunkLevel;
    } else if (Number.isFinite(Number(nextState.tipsy))) {
      localBarState.drunkLevel = Number(nextState.tipsy);
      localBarState.tipsy = localBarState.drunkLevel;
    }
    if (Number.isFinite(Number(nextState.coins))) localBarState.coins = Number(nextState.coins);
    if (nextState.activeShenlong !== undefined) localBarState.activeShenlong = nextState.activeShenlong;
    if (openState) render({ syncModel: false });
  }

  function open(opts = {}) {
    if (!hasDom) return false;
    ensureOverlay();
    exitPointerLockSafe();

    if (typeof opts === 'string' && opts.trim()) {
      currentVenueId = opts.trim();
      currentVenueName = '';
    } else if (opts && typeof opts === 'object') {
      if (opts.venueId) currentVenueId = String(opts.venueId);
      currentVenueName = opts.venueName ? String(opts.venueName) : '';
      if (opts.tab === 'shenlong' || opts.tab === 'fast') {
        activeTab = opts.tab;
      }
      if (opts.drinkId && getCocktailById(opts.drinkId)) {
        selectedDrinkId = opts.drinkId;
        activeTab = 'fast';
      }
      if (opts.packageId && getShenlongPackageById(opts.packageId)) {
        selectedPkgId = opts.packageId;
        activeTab = 'shenlong';
      }
      if (opts.barState) setBarState(opts.barState);
    }

    busySubmit = false;
    noticeMsg = '';
    noticeErr = false;
    openState = true;
    ovEl.hidden = false;
    render({ syncModel: true, immediateModel: true });
    onOpenChange?.(true);
    return true;
  }

  function close() {
    if (!openState) return;
    openState = false;
    busySubmit = false;
    cancelThumbQueue();
    if (ovEl) ovEl.hidden = true;
    if (studioViewport) {
      studioViewport.setVisible(false);
      studioViewport.stop();
    }
    onOpenChange?.(false);
    onClose?.();
  }

  function refresh(nextState = null) {
    if (nextState) setBarState(nextState);
    else if (openState) render({ syncModel: false });
  }

  function setEngine(nextEngine) {
    engineRef = nextEngine || null;
    if (openState) syncStudioModel({ force: true, immediate: true });
  }

  function dispose() {
    close();
    cancelThumbQueue();
    if (studioViewport) {
      studioViewport.dispose();
      studioViewport = null;
    }
    loadedStudioKey = '';
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
    }
    ovEl?.remove?.();
    ovEl = null;
    vpMountEl = null;
  }

  return {
    open,
    close,
    refresh,
    setBarState,
    setEngine,
    isOpen: () => openState,
    getActiveTab: () => activeTab,
    getSelectedDrinkId: () => selectedDrinkId,
    getSelectedPackageId: () => selectedPkgId,
    getStudioViewport: () => studioViewport,
    dispose,
  };
}

export default createBarMenuModal;
