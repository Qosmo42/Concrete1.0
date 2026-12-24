/**
 * 网上柳州（LIUZHOU ONLINE）· 柳州安居与萌宠伙伴 Live 3D 交互展厅（RealEstateModal.js）
 *
 * 视觉严格遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop）：
 * - 云白 #f4f6f9 外壳 + 纯白 #ffffff 内容卡 + 2px–2.5px 炭黑 #14181f 硬描边与零弥散硬偏移投影
 * - 电光青柠 #ccf73a 主 CTA 严格配炭黑字，全部数值启用 font-variant-numeric: tabular-nums
 * - z-index 严格使用 var(--lz-z-modal, 56)，全文件零系统 Emoji，所有图标采用 20x20 线性手写 SVG
 * - 复用 LiveStudioViewport.js 单 WebGLRenderer 实时 360° 交互展台（0 第二个 WebGLRenderer）
 * - 支持独立弹窗（open / close）与 LifestyleHubModal 双页签嵌入式挂载：
 *     - mountPropertiesInto(hostEl, opts?) — 「柳州安居」3D 沙盘展厅 + 地标置业 + 精装巨缸 + 城市典藏摆件 + 派对照片墙
 *     - mountPetsInto(hostEl, opts?)       — 「萌宠伙伴」3D 手办展台 + 4 款柳州萌宠 + 潮流配饰实时试戴
 *     - unmountEmbedded()                  — 立即停止并释放离屏展台，0 后台 GPU 开销
 */

import * as THREE from 'three';
import {
  PROPERTIES_CATALOG,
  HOME_THEMES,
  AQUARIUM_TIERS,
  HOME_FURNITURE_CATALOG,
  LIMITED_DECOR_CATALOG,
  PETS_CATALOG,
  PET_ACCESSORIES,
  getPropertyDef,
  getAquariumMaxSlots,
} from '../game/EconomyCatalog.js';
import { createPropertyPreviewModel } from '../game/RealEstateSystem.js';
import { createPetPreviewModel } from '../player/CompanionPetSystem.js';
import {
  createLiveStudioViewport,
  captureStudioThumbnail,
  getCachedStudioThumbnail,
} from './LiveStudioViewport.js';

const STYLE_ID = 'lz-realestate-modal-style';

const ICON = Object.freeze({
  home: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.4L10 3.6l7 5.8"/><path d="M5 8.2v7.8h10V8.2"/><path d="M8.4 16v-4.2h3.2V16"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.9 4.8 4.9 1.8-4.9 1.8L10 15.8l-1.9-4.8-4.9-1.8 4.9-1.8L10 2.6z"/></svg>`,
  fish: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 10c2.2-3.4 6.2-4.6 10.2-2.6 1.2.6 2.2 1.5 3.2 2.6-1 1.1-2 2-3.2 2.6-4 2-8 .8-10.2-2.6z"/><path d="M3.2 10L1.8 7.6v4.8L3.2 10z"/><circle cx="12.6" cy="9.4" r=".9" fill="currentColor" stroke="none"/></svg>`,
  users: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.4" cy="7.2" r="2.7"/><path d="M2.8 15.8c.5-2.6 2.3-4.1 4.6-4.1s4.1 1.5 4.6 4.1"/><circle cx="13.8" cy="7.8" r="2.1"/><path d="M12.5 11.8c1.9.1 3.7 1.3 4.3 3.7"/></svg>`,
  paw: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.2" cy="7.4" r="1.4"/><circle cx="10" cy="5.8" r="1.5"/><circle cx="13.8" cy="7.4" r="1.4"/><path d="M6.4 14.8c0-2.4 1.6-4.2 3.6-4.2s3.6 1.8 3.6 4.2c0 1.2-.9 1.8-2 1.8H8.4c-1.1 0-2-.6-2-1.8z"/></svg>`,
  gem: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 7.2L6.8 3.8h6.4l2.6 3.4-5.8 9.2-5.8-9.2z"/><path d="M4.2 7.2h11.6M10 16.4L7.4 7.2l2.6-3.4 2.6 3.4-2.6 9.2z"/></svg>`,
  camera: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.2A1.8 1.8 0 0 1 4.8 5.4h1.7l1.1-1.6h4.8l1.1 1.6h1.7A1.8 1.8 0 0 1 17 7.2v7.6a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 14.8V7.2z"/><circle cx="10" cy="10.8" r="2.7"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6"/></svg>`,
  teleport: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.8L4.8 11h4.8l-.8 6.2 6.4-8.2h-4.8l.8-6.2z"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8.2"/></svg>`,
  heart: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 16.4s-6.2-3.9-6.2-8.2A3.6 3.6 0 0 1 10 5.7a3.6 3.6 0 0 1 6.2 2.5c0 4.3-6.2 8.2-6.2 8.2z"/></svg>`,
  trash: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 5.6h12.4M7.6 5.6V4.1a1 1 0 0 1 1-1h2.8a1 1 0 0 1 1 1v1.5M5.6 5.6l.8 10.2a1.4 1.4 0 0 0 1.4 1.3h4.4a1.4 1.4 0 0 0 1.4-1.3l.8-10.2"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.6 6.8L10 10l2.4-3.2M7.2 10.6h5.6M7.2 12.8h5.6M10 10v4.4"/></svg>`,
  moon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.6 12.4A6.2 6.2 0 0 1 7.6 4.4a6.4 6.4 0 1 0 8 8z"/></svg>`,
  orbit: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="10" cy="10" rx="7.2" ry="3.4"/><path d="M10 3v14"/></svg>`,
});

const CSS = `
#lz-realestate-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding: 14px;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
}
#lz-realestate-overlay[hidden] { display: none !important; }
.re-shell {
  position: relative;
  z-index: 1;
  width: min(1120px, calc(100vw - 24px));
  height: min(740px, calc(100vh - 28px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: rePopIn 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}
@keyframes rePopIn {
  from { opacity: 0; transform: scale(0.985) translateY(6px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.re-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.re-head-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.re-head-ico {
  width: 40px; height: 40px; flex: none;
  border-radius: 11px;
  display: grid; place-items: center;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.re-head-ico svg { width: 21px; height: 21px; }
.re-eyebrow {
  font: 900 10px/1 var(--font-display, sans-serif);
  letter-spacing: 0.14em;
  color: var(--lz-sub, #5b6675);
}
.re-title { font-size: 19px; font-weight: 900; line-height: 1.15; margin-top: 2px; }
.re-head-right { display: flex; align-items: center; gap: 10px; flex: none; }
.re-coin-pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--lz-gold-bg, #fff8e6);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
  font: 900 13.5px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
}
.re-coin-pill svg { width: 16px; height: 16px; color: var(--lz-gold, #f59e0b); }
.re-close svg { width: 17px; height: 17px; }

.re-standalone-tabs {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.re-standalone-host {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 可复用的双栏 Live 3D 工作区（独立弹窗与 LifestyleHubModal 嵌入式共用） */
.re-workspace {
  flex: 1;
  min-height: 0;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: minmax(320px, 385px) minmax(0, 1fr);
  gap: 14px;
  padding: 14px 16px;
  box-sizing: border-box;
  overflow: hidden;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  background: var(--lz-surface, #f4f6f9);
}
.re-hint-touch,
.re-dir-mob { display: none; }
@media (pointer: coarse) {
  .re-hint-desk { display: none; }
  .re-hint-touch { display: inline; }
}
body.lz-touch-active .re-hint-desk { display: none; }
body.lz-touch-active .re-hint-touch { display: inline; }

/* 左侧：实时 3D 互动展台列 */
.re-stage-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}
.re-stage-card {
  flex: 1;
  min-height: 290px;
  display: flex;
  flex-direction: column;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 14px);
  box-shadow: var(--lz-shadow-sm, 3px 3px 0 rgba(20, 24, 31, 0.16));
  overflow: hidden;
}
.re-stage-bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.re-stage-title-wrap { min-width: 0; }
.re-stage-kicker {
  font: 900 10px/1 var(--font-display, sans-serif);
  letter-spacing: 0.1em;
  color: var(--lz-sub, #5b6675);
}
.re-stage-name {
  font-size: 14.5px;
  font-weight: 900;
  line-height: 1.2;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.re-stage-tools { display: flex; align-items: center; gap: 5px; flex: none; }
.re-tool-pill {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border-radius: 999px;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  font: 800 11px/1 var(--font-ui);
  white-space: nowrap;
}
.re-tool-pill svg { width: 12px; height: 12px; }
.re-tool-pill.is-active {
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
}

.re-viewport-wrap {
  position: relative;
  flex: 1;
  min-height: 230px;
  background: #e9eef5;
  overflow: hidden;
}
.re-viewport-mount {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.re-viewport-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px;
  text-align: center;
  color: var(--lz-sub, #5b6675);
  font-size: 12px;
  font-weight: 700;
}
.re-viewport-fallback[hidden] { display: none !important; }
.re-viewport-hint {
  position: absolute;
  left: 10px;
  top: 9px;
  z-index: 2;
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 800 10.5px/1 var(--font-ui);
  color: var(--lz-ink, #14181f);
}
.re-viewport-hint svg { width: 12px; height: 12px; }

.re-stage-preset-row {
  position: absolute;
  right: 10px;
  bottom: 9px;
  z-index: 2;
  display: flex;
  gap: 4px;
}

.re-stage-foot {
  flex: none;
  padding: 11px 12px;
  background: var(--lz-white, #ffffff);
  border-top: 2px solid var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.re-stat-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.re-stat-pill {
  padding: 6px 8px;
  border-radius: 9px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid var(--lz-ink, #14181f);
  text-align: center;
}
.re-stat-k {
  font-size: 10px;
  font-weight: 800;
  color: var(--lz-sub, #5b6675);
}
.re-stat-v {
  font: 900 13px/1.2 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.re-stage-desc {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--lz-sub, #5b6675);
}
.re-stage-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

/* 右侧：目录与交互控制列 */
.re-right-col {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
}
.re-subtabs {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.re-subtabs[hidden] { display: none !important; }
.re-feedback {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--lz-r-sm, 9px);
  border: 2px solid var(--lz-ink, #14181f);
  font: 800 12px/1.35 var(--font-ui);
  color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.re-feedback[hidden] { display: none !important; }
.re-feedback.ok { background: var(--lz-lime, #ccf73a); }
.re-feedback.error { background: var(--lz-coral-bg, #ffe9ec); border-color: var(--lz-coral, #ff4d5a); color: #9f1239; box-shadow: 2px 2px 0 var(--lz-coral, #ff4d5a); }
.re-feedback svg { width: 15px; height: 15px; flex: none; }
.re-tab {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--lz-r-sm, 9px);
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-sub, #5b6675);
  font: 800 12.5px/1 var(--font-ui);
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}
.re-tab svg { width: 15px; height: 15px; }
.re-tab:hover { background: var(--lz-surface-hover, #e6ebf2); color: var(--lz-ink, #14181f); }
.re-tab.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}

.re-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.re-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.re-sec-title {
  font-size: 14px;
  font-weight: 900;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.re-sec-title svg { width: 16px; height: 16px; }
.re-sec-sub {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
  font-variant-numeric: tabular-nums;
}

/* 房产 / 萌宠选择卡片 */
.re-list-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: 10px;
}
.re-select-card {
  padding: 11px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  cursor: pointer;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 13px);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}
.re-select-card:hover {
  transform: translateY(-1px);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.re-select-card.is-selected {
  background: #f9ffe6;
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
}
.re-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.re-card-name { font-size: 14px; font-weight: 900; line-height: 1.25; }
.re-card-sub {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--lz-sub, #5b6675);
}
.re-meta-line {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 11px;
  font-weight: 800;
  color: var(--lz-sub, #5b6675);
  font-variant-numeric: tabular-nums;
}
.re-foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 3px;
  flex-wrap: wrap;
}
.re-price {
  font: 900 15.5px/1 var(--font-display, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
}
.re-price.is-free { color: var(--lz-jade-ink, #0c6b58); }
.re-btn-row { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.re-sm-btn { padding: 6px 10px; font-size: 11.5px; }
.re-sm-btn svg { width: 13px; height: 13px; }

/* 主题 / 鱼缸 / 家具 / 典藏摆件 */
.re-theme-scope-card {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.re-theme-scope-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.re-theme-scope-label {
  font-size: 12.5px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.re-theme-scope-label svg { width: 15px; height: 15px; }
.re-theme-scope-hint {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--lz-sub, #5b6675);
}
.re-chip-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.re-prop-chip {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  font: 800 11.5px/1 var(--font-ui);
  transition: background 0.12s ease, box-shadow 0.12s ease, transform 0.12s ease;
}
.re-prop-chip:hover {
  background: var(--lz-white, #ffffff);
  transform: translateY(-1px);
}
.re-prop-chip.is-active {
  background: var(--lz-lime, #ccf73a);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.re-prop-chip-tag {
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 9.5px/1.1 var(--font-ui);
}

.re-theme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 9px;
}
.re-item-card {
  padding: 10px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.re-item-card.is-preview {
  background: #f9ffe6;
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
}
.re-swatches {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  height: 24px;
  border-radius: 6px;
  overflow: hidden;
  border: 2px solid var(--lz-ink, #14181f);
  cursor: pointer;
}
.re-aq-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
  gap: 9px;
}
.re-furn-grid [data-from-wish] {
  background:var(--lz-lime-soft,#f7fee0);
  outline:2px solid var(--lz-ink,#14181f);
  outline-offset:-2px;
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}
.re-furn-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 9px;
}

/* 派对与照片墙 */
.re-panel {
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: var(--lz-shadow-xs, 2px 2px 0 rgba(20, 24, 31, 0.14));
}
.re-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 2px solid var(--lz-ink, #14181f);
}
.re-inline-form { display: flex; gap: 7px; }
.re-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 10px;
  border-radius: 9px;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  font: 700 12.5px/1 var(--font-ui);
}
.re-gb-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 150px;
  overflow-y: auto;
}
.re-gb-item {
  padding: 7px 10px;
  border-radius: 9px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid rgba(20, 24, 31, 0.18);
  font-size: 12px;
  line-height: 1.4;
}
.re-gb-author { font-weight: 900; margin-right: 6px; }
.re-photo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}
.re-photo-item {
  border-radius: 10px;
  overflow: hidden;
  border: 2px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
}
.re-photo-item img {
  width: 100%;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  display: block;
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.re-photo-meta {
  padding: 5px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  font-size: 11px;
  font-weight: 800;
}

/* 萌宠色标 & 3D 棚拍缩略图框 */
.re-thumb-box {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  min-height: 92px;
  border-radius: 10px;
  border: 2px solid var(--lz-ink, #14181f);
  background: linear-gradient(145deg, #f2f6fa 0%, #e4ecf4 100%);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.re-thumb-box.is-compact {
  aspect-ratio: 16 / 10;
  min-height: 76px;
}
.re-thumb-box.is-dark {
  background: linear-gradient(145deg, #162033 0%, #0d1320 100%);
}
.re-thumb-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.re-thumb-ph {
  width: 100%;
  height: 100%;
  background: linear-gradient(110deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 70%);
  background-size: 220% 100%;
  animation: reThumbShimmer 1.2s linear infinite;
}
@keyframes reThumbShimmer {
  from { background-position: 160% 0; }
  to { background-position: -60% 0; }
}
.re-thumb-pill {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 10px/1.1 var(--font-ui);
  pointer-events: none;
}
.re-pet-top { display: flex; align-items: center; gap: 9px; }
.re-pet-dot {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 2px solid var(--lz-ink, #14181f);
  display: grid;
  place-items: center;
  flex: none;
  color: var(--lz-ink, #14181f);
}
.re-pet-dot svg { width: 17px; height: 17px; }

/* 移动端竖屏（<=768px）：置底声明避免被基础规则覆盖，3D 沙盘与底部操作完整不裁切、子页签单行横滑 */
@media (max-width: 768px) {
  #lz-realestate-overlay { padding: 6px; }
  .re-shell {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
  }
  .re-head { padding: 8px 10px; gap: 8px; }
  .re-head-ico { width: 30px; height: 30px; border-radius: 8px; }
  .re-eyebrow { display: none; }
  .re-title { font-size: 15px; margin-top: 0; }
  .re-dir-desk { display: none; }
  .re-dir-mob { display: inline; }
  .re-workspace {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: max-content;
    align-content: start;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 8px 10px 14px;
    gap: 10px;
  }
  .re-stage-col {
    flex: none;
    height: auto;
    overflow: visible;
  }
  .re-stage-card {
    flex: none;
    min-height: 0;
    height: auto;
  }
  .re-viewport-wrap {
    flex: none;
    height: 176px;
    min-height: 176px;
  }
  .re-stage-foot { padding: 8px 10px; gap: 7px; }
  .re-right-col { overflow: visible; gap: 8px; height: auto; }
  .re-subtabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    padding-bottom: 2px;
  }
  .re-subtabs::-webkit-scrollbar { display: none; }
  .re-tab {
    flex: 0 0 auto;
    height: 32px;
    padding: 0 11px;
    font-size: 12px;
    white-space: nowrap;
  }
  .re-scroll { overflow: visible; padding-right: 0; }
}

/* 短屏/横屏（<=560px 高且横屏，覆盖 874×290 / 874×402 / 980×440 / 820×520，零死区；桌面 1440×900 零影响） */
@media (max-height: 560px) and (orientation: landscape) {
  #lz-realestate-overlay { padding: 5px; }
  .re-shell {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
  }
  .re-head { padding: 5px 10px; gap: 8px; }
  .re-head-ico { width: 26px; height: 26px; border-radius: 7px; }
  .re-eyebrow { display: none; }
  .re-title { font-size: 14px; margin-top: 0; }
  .re-standalone-tabs { padding: 4px 10px; gap: 6px; }
  .re-workspace {
    grid-template-columns: minmax(250px, 40%) minmax(0, 1fr);
    gap: 8px;
    padding: 6px 10px;
    overflow: hidden;
    height: 100%;
    min-height: 0;
  }
  .re-stage-col {
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    gap: 6px;
  }
  .re-stage-card {
    flex: none;
    min-height: 0;
    height: auto;
  }
  .re-stage-bar { padding: 5px 8px; gap: 6px; }
  .re-stage-kicker { display: none; }
  .re-stage-name { font-size: 13px; margin-top: 0; }
  .re-viewport-wrap {
    flex: none;
    min-height: 88px;
    height: clamp(92px, 34%, 136px);
  }
  .re-viewport-hint {
    left: 6px;
    top: 6px;
    padding: 3px 7px;
    font-size: 9.5px;
  }
  .re-stage-preset-row { right: 6px; bottom: 6px; }
  .re-stage-foot { padding: 6px 8px; gap: 5px; }
  .re-stat-pill { padding: 4px 6px; }
  .re-stat-v { font-size: 11.5px; }
  .re-stage-desc {
    font-size: 10.5px;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .re-right-col {
    min-height: 0;
    overflow: hidden;
    gap: 6px;
  }
  .re-subtabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 5px;
  }
  .re-subtabs::-webkit-scrollbar { display: none; }
  .re-tab {
    flex: 0 0 auto;
    height: 28px;
    padding: 0 10px;
    font-size: 11.5px;
    white-space: nowrap;
  }
  .re-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    gap: 8px;
  }
  .re-list-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }
  .re-select-card { padding: 7px 9px; gap: 4px; }
  .re-thumb-box {
    aspect-ratio: 16 / 10;
    min-height: 74px;
    max-height: 102px;
  }
  .re-card-name { font-size: 12.5px; }
  .re-card-sub {
    font-size: 10.5px;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .re-price { font-size: 13.5px; }
  .re-sm-btn { padding: 4px 8px; font-size: 11px; }
}
`;

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPrice(price) {
  const n = Math.max(0, Math.floor(Number(price) || 0));
  return n === 0 ? '免费赠送' : `¥${n.toLocaleString()}`;
}

function exitPointerLockSafe() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

/**
 * 创建「柳州安居与萌宠伙伴」Live 3D 交互展厅面板
 * 同时支持独立弹窗（open / close）与 LifestyleHubModal 嵌入式页签挂载：
 * - mountPropertiesInto(hostEl, opts?)
 * - mountPetsInto(hostEl, opts?)
 * - unmountEmbedded()
 */
export function createRealEstateModal({
  engine = null,
  renderer = null,
  progressStore = null,
  realEstateSystem = null,
  companionPetSystem = null,
  aerialDroneSystem = null,
  sound = null,
  onOpenChange = null,
  onOpenFriendsForInvite = null,
  onOpenAerialDrone = null,
  onToast = null,
} = {}) {
  ensureStyle();

  // 状态机
  let viewMode = 'properties'; // 'properties' | 'pets'
  let propSubTab = 'properties'; // 'properties' | 'decor' | 'party'
  let selectedPropertyId = 'apt_1802';
  let previewThemeOverride = ''; // 鼠标/点击试装未购主题
  let selectedPetId = 'pet_orange_cat';
  let previewAccOverride = ''; // 试戴萌宠配饰
  let studioDarkBackdrop = false;
  let studioCameraPreset = 'top_angle';

  let opened = false; // 独立弹窗开关态
  let embeddedHost = null; // 嵌入式宿主容器（LifestyleHubModal body）
  let embeddedOnCloseHost = null;
  let disposed = false;
  let busyKey = '';
  let feedbackState = null; // { type: 'ok'|'error', text: string }
  let feedbackTimer = null;
  let guestbookCache = { likes: 0, entries: [], loadedFor: '' };

  // 持久 Live 3D 展台状态（仅在面板打开或嵌入时活跃，关闭/切页立即 dispose 0 GPU 开销）
  let liveStudio = null;
  let studioPreviewInst = null;
  let studioLoadedKey = ''; // e.g. 'prop:apt_1802' 或 'pet:pet_orange_cat'

  // ---------- 1) 独立弹窗外壳 DOM ----------
  const root = document.createElement('div');
  root.id = 'lz-realestate-overlay';
  root.hidden = true;
  root.innerHTML = `
    <div class="lz-backdrop" data-re-close></div>
    <div class="lz-modal re-shell" role="dialog" aria-modal="true" aria-label="柳州安居与萌宠伙伴">
      <header class="re-head">
        <div class="re-head-left">
          <div class="re-head-ico">${ICON.home}</div>
          <div>
            <div class="re-eyebrow">LIUZHOU LIVING &amp; COMPANIONS · LIVE 3D</div>
            <div class="re-title">柳州安居 · 置业精装与萌宠伙伴</div>
          </div>
        </div>
        <div class="re-head-right">
          <div class="re-coin-pill">${ICON.coin}<span data-re-coins>¥0</span></div>
          <button type="button" class="lz-close re-close" data-re-close aria-label="关闭">${ICON.close}</button>
        </div>
      </header>
      <nav class="re-standalone-tabs" role="tablist">
        <button type="button" class="re-tab is-active" data-re-mode="properties">${ICON.home}<span>柳州安居与精装</span></button>
        <button type="button" class="re-tab" data-re-mode="pets">${ICON.paw}<span>3D 萌宠伙伴</span></button>
      </nav>
      <div class="re-standalone-host" data-re-standalone-host></div>
    </div>
  `;
  if (typeof document !== 'undefined' && document.body) {
    document.body.appendChild(root);
  }
  const coinsEl = root.querySelector('[data-re-coins]');
  const standaloneHost = root.querySelector('[data-re-standalone-host]');

  // ---------- 2) 可复用双栏 Live 3D 工作区 DOM（可挂载在 standaloneHost 或 LifestyleHubModal hostEl） ----------
  const workspaceEl = document.createElement('div');
  workspaceEl.className = 're-workspace';
  workspaceEl.innerHTML = `
    <aside class="re-stage-col">
      <div class="re-stage-card">
        <div class="re-stage-bar">
          <div class="re-stage-title-wrap">
            <div class="re-stage-kicker" data-re-stage-kicker>3D 剖面建筑沙盘</div>
            <div class="re-stage-name" data-re-stage-name>柳江湾景公寓 1802 室</div>
          </div>
          <div class="re-stage-tools">
            <button type="button" class="re-tool-pill" data-re-toggle-dark title="切换展厅灯光氛围">
              ${ICON.moon}<span>暗棚</span>
            </button>
          </div>
        </div>
        <div class="re-viewport-wrap">
          <div class="re-viewport-mount" data-re-viewport-mount></div>
          <div class="re-viewport-fallback" data-re-viewport-fallback hidden>
            <span>3D 实时展台等待渲染器就绪</span>
          </div>
          <div class="re-viewport-hint">${ICON.orbit}<span class="re-hint-desk">拖拽 360° 旋转 · 滚轮缩放 · 双击复位</span><span class="re-hint-touch">单指旋转 · 双指缩放 · 双击复位</span></div>
          <div class="re-stage-preset-row" data-re-preset-row></div>
        </div>
        <div class="re-stage-foot" data-re-stage-foot></div>
      </div>
    </aside>
    <section class="re-right-col">
      <div class="re-subtabs" data-re-subtabs></div>
      <div class="re-feedback" data-re-feedback hidden></div>
      <div class="re-scroll" data-re-scroll></div>
    </section>
  `;
  const stageKickerEl = workspaceEl.querySelector('[data-re-stage-kicker]');
  const stageNameEl = workspaceEl.querySelector('[data-re-stage-name]');
  const darkBtnEl = workspaceEl.querySelector('[data-re-toggle-dark]');
  const viewportMountEl = workspaceEl.querySelector('[data-re-viewport-mount]');
  const viewportFallbackEl = workspaceEl.querySelector('[data-re-viewport-fallback]');
  const presetRowEl = workspaceEl.querySelector('[data-re-preset-row]');
  const stageFootEl = workspaceEl.querySelector('[data-re-stage-foot]');
  const subtabsEl = workspaceEl.querySelector('[data-re-subtabs]');
  const feedbackEl = workspaceEl.querySelector('[data-re-feedback]');
  const scrollEl = workspaceEl.querySelector('[data-re-scroll]');

  function renderFeedbackBar() {
    if (!feedbackEl) return;
    if (!feedbackState || !feedbackState.text) {
      feedbackEl.hidden = true;
      feedbackEl.className = 're-feedback';
      feedbackEl.innerHTML = '';
      return;
    }
    feedbackEl.hidden = false;
    feedbackEl.className = `re-feedback ${feedbackState.type === 'error' ? 'error' : 'ok'}`;
    feedbackEl.innerHTML = `${feedbackState.type === 'error' ? ICON.spark : ICON.check}<span>${escapeHtml(feedbackState.text)}</span>`;
  }

  function showInlineFeedback(type, text, durationMs = 4500) {
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    feedbackState = text ? { type: type === 'error' ? 'error' : 'ok', text: String(text) } : null;
    renderFeedbackBar();
    if (feedbackState && durationMs > 0) {
      feedbackTimer = setTimeout(() => {
        feedbackTimer = null;
        feedbackState = null;
        renderFeedbackBar();
      }, durationMs);
    }
  }

  // ---------- 3) 数据读取辅助 ----------
  function isUnlockAll() {
    return Boolean(progressStore?.isUnlockAll?.());
  }

  function getPropsState() {
    return (
      progressStore?.getPropertiesState?.() || {
        owned: ['apt_1802'],
        primaryId: 'apt_1802',
        themeByProperty: { apt_1802: 'native_oak' },
        ownedThemes: ['native_oak'],
        aquariumTier: 'tank_8',
        ownedAquariums: ['tank_8'],
        ownedFurniture: [],
        openForVisit: false,
        luxuryLikes: 0,
      }
    );
  }

  function getPetsState() {
    return (
      progressStore?.getPetsState?.() || {
        owned: [],
        activePetId: '',
        accessory: 'none',
        ownedAccessories: ['none'],
        customNames: {},
      }
    );
  }

  function getOwnedPropertyIds(props = getPropsState()) {
    if (isUnlockAll()) return PROPERTIES_CATALOG.map((p) => p.id);
    const list = Array.isArray(props?.owned) ? props.owned : ['apt_1802'];
    return list.includes('apt_1802') ? list : ['apt_1802', ...list];
  }

  function resolveInitialSelectedPropertyId(opts = {}) {
    const props = getPropsState();
    const ownedProps = getOwnedPropertyIds(props);
    if (typeof opts?.propertyId === 'string' && getPropertyDef(opts.propertyId)) {
      return opts.propertyId;
    }
    const activePid = !realEstateSystem?.getVisitingSession?.()
      ? String(realEstateSystem?.getActivePropertyId?.() || '').trim()
      : '';
    if (activePid && getPropertyDef(activePid) && ownedProps.includes(activePid)) {
      return activePid;
    }
    const primaryPid = String(realEstateSystem?.getPrimaryPropertyId?.() || props.primaryId || 'apt_1802').trim();
    return getPropertyDef(primaryPid) ? primaryPid : 'apt_1802';
  }

  function isDecorOwned(decorId) {
    if (isUnlockAll()) return true;
    if (typeof progressStore?.getInventoryCount === 'function') {
      return progressStore.getInventoryCount(decorId) > 0;
    }
    const inv = progressStore?.getProfile?.()?.inventory;
    return Boolean(inv && Number(inv[decorId]) > 0);
  }

  function getActiveRenderer() {
    return renderer || engine?.renderer || null;
  }

  function closeHostOrSelf() {
    if (embeddedHost) {
      embeddedOnCloseHost?.();
    } else if (opened) {
      close();
    }
  }

  async function refreshGuestbook(propId) {
    if (!realEstateSystem?.fetchGuestbook) return;
    const res = await realEstateSystem.fetchGuestbook('', propId);
    if (res?.ok && !disposed) {
      guestbookCache = {
        likes: Number(res.likes || 0),
        entries: Array.isArray(res.entries) ? res.entries : [],
        loadedFor: propId,
      };
      if (isActiveSurface() && viewMode === 'properties' && propSubTab === 'party') {
        renderRightPane();
      }
    }
  }

  function isActiveSurface() {
    return Boolean(!disposed && (opened || embeddedHost));
  }

  // ---------- 4) LiveStudioViewport 生命周期管理（0 后台残留） ----------
  function disposeStudioPreview() {
    if (liveStudio) {
      liveStudio.clearModel({ dispose: false });
    }
    if (studioPreviewInst) {
      try {
        studioPreviewInst.dispose?.();
      } catch {
        /* ignore */
      }
      studioPreviewInst = null;
    }
    studioLoadedKey = '';
  }

  function destroyLiveStudio() {
    disposeStudioPreview();
    if (liveStudio) {
      try {
        liveStudio.dispose();
      } catch {
        /* ignore */
      }
      liveStudio = null;
    }
    if (viewportMountEl) viewportMountEl.innerHTML = '';
  }

  function ensureLiveStudio() {
    if (!isActiveSurface()) return null;
    const activeRenderer = getActiveRenderer();
    if (!activeRenderer) {
      if (viewportFallbackEl) viewportFallbackEl.hidden = false;
      return null;
    }
    if (viewportFallbackEl) viewportFallbackEl.hidden = true;
    if (liveStudio) {
      liveStudio.setVisible(true);
      liveStudio.resize();
      return liveStudio;
    }
    liveStudio = createLiveStudioViewport({
      renderer: activeRenderer,
      engine,
      container: viewportMountEl,
      materials: engine?.materials || null,
      maxWidth: 680,
      maxHeight: 540,
      maxDpr: 1.25,
      fov: 28,
      darkBackdrop: studioDarkBackdrop,
      showPedestal: true,
      autoSpin: true,
      autoSpinSpeed: 0.30,
      initialPreset: viewMode === 'pets' ? 'closeup' : 'top_angle',
      onTick: (dt) => {
        studioPreviewInst?.update?.(dt);
      },
      autoStart: true,
    });
    return liveStudio;
  }

  function syncStudioModel() {
    const studio = ensureLiveStudio();
    if (!studio) return;

    if (viewMode === 'properties') {
      const props = getPropsState();
      const pid = getPropertyDef(selectedPropertyId) ? selectedPropertyId : 'apt_1802';
      const themeId = previewThemeOverride || props.themeByProperty?.[pid] || 'native_oak';
      const targetKey = `prop:${pid}`;

      if (studioLoadedKey !== targetKey || !studioPreviewInst) {
        disposeStudioPreview();
        studioPreviewInst = createPropertyPreviewModel(pid, { themeId });
        studioLoadedKey = targetKey;
        studioCameraPreset = studioCameraPreset === 'hero_34' ? 'hero_34' : 'top_angle';
        studio.setModel(studioPreviewInst.group, {
          autoFrame: true,
          disposePrevious: false,
          ownsModel: false,
          groundAlign: true,
          preset: studioCameraPreset,
          immediate: false,
        });
      } else {
        studioPreviewInst.setTheme?.(themeId);
        studio.requestRender();
      }
    } else {
      const pets = getPetsState();
      const pid = PETS_CATALOG.some((p) => p.id === selectedPetId) ? selectedPetId : 'pet_orange_cat';
      const accId = previewAccOverride || pets.accessory || 'none';
      const targetKey = `pet:${pid}`;

      if (studioLoadedKey !== targetKey || !studioPreviewInst) {
        disposeStudioPreview();
        studioPreviewInst = createPetPreviewModel(pid, { accessoryId: accId });
        studioLoadedKey = targetKey;
        studioCameraPreset = studioCameraPreset === 'front' ? 'front' : 'closeup';
        studio.setModel(studioPreviewInst.group, {
          autoFrame: true,
          disposePrevious: false,
          ownsModel: false,
          groundAlign: true,
          preset: studioCameraPreset,
          immediate: false,
        });
      } else {
        studioPreviewInst.setAppearance?.(pid, accId);
        studio.requestRender();
      }
    }
  }

  // ---------- 5) 左侧展台信息栏 & 预设机位渲染 ----------
  function renderStageChrome() {
    if (darkBtnEl) {
      darkBtnEl.classList.toggle('is-active', studioDarkBackdrop);
      darkBtnEl.innerHTML = `${ICON.moon}<span>${studioDarkBackdrop ? '晴光' : '暗棚'}</span>`;
    }

    if (viewMode === 'properties') {
      const props = getPropsState();
      const unlockAll = isUnlockAll();
      const def = getPropertyDef(selectedPropertyId) || PROPERTIES_CATALOG[0];
      const owned = props.owned.includes(def.id) || def.price <= 0 || unlockAll;
      const isPrimary = props.primaryId === def.id;
      const busy = busyKey === `buy_prop:${def.id}`;
      const activeThemeId = previewThemeOverride || props.themeByProperty?.[def.id] || 'native_oak';
      const themeDef = HOME_THEMES.find((t) => t.id === activeThemeId) || HOME_THEMES[0];

      if (stageKickerEl) stageKickerEl.textContent = `${def.district} · 3D 剖面建筑沙盘`;
      if (stageNameEl) stageNameEl.textContent = def.name;
      if (presetRowEl) {
        presetRowEl.innerHTML = `
          <button type="button" class="re-tool-pill${studioCameraPreset === 'top_angle' ? ' is-active' : ''}" data-re-cam-preset="top_angle">俯瞰</button>
          <button type="button" class="re-tool-pill${studioCameraPreset === 'hero_34' ? ' is-active' : ''}" data-re-cam-preset="hero_34">3/4 视点</button>
        `;
      }
      if (stageFootEl) {
        stageFootEl.innerHTML = `
          <div class="re-stat-strip">
            <div class="re-stat-pill">
              <div class="re-stat-k">套内面积</div>
              <div class="re-stat-v">${def.areaSqm} ㎡</div>
            </div>
            <div class="re-stat-pill">
              <div class="re-stat-k">观景标高</div>
              <div class="re-stat-v">${def.elevY > 0 ? `${def.elevY}m` : '滨江泊岸'}</div>
            </div>
            <div class="re-stat-pill">
              <div class="re-stat-k">当前主题</div>
              <div class="re-stat-v">${escapeHtml(themeDef.name.slice(0, 6))}</div>
            </div>
          </div>
          <div class="re-stage-desc">${escapeHtml(def.desc)}</div>
          <div class="re-stage-cta">
            <span class="re-price${def.price <= 0 ? ' is-free' : ''}">${formatPrice(def.price)}</span>
            <div class="re-btn-row">
              ${
                owned
                  ? `
                    ${
                      !isPrimary
                        ? `<button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-set-primary="${def.id}">设为主宅</button>`
                        : `<span class="lz-badge lz-badge-lime">当前主宅</span>`
                    }
                    <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-tp-home="${def.id}">
                      ${ICON.teleport}<span>一键回家</span>
                    </button>
                  `
                  : `
                    <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-buy-prop="${def.id}" ${busy ? 'disabled' : ''}>
                      <span>${busy ? '办理中…' : '立即置业'}</span>
                    </button>
                  `
              }
            </div>
          </div>
        `;
      }
    } else {
      const pets = getPetsState();
      const unlockAll = isUnlockAll();
      const petDef = PETS_CATALOG.find((p) => p.id === selectedPetId) || PETS_CATALOG[0];
      const owned = pets.owned.includes(petDef.id) || unlockAll;
      const active = pets.activePetId === petDef.id;
      const customName = pets.customNames?.[petDef.id] || petDef.shortLabel;
      const accId = previewAccOverride || pets.accessory || 'none';
      const accDef = PET_ACCESSORIES.find((a) => a.id === accId) || PET_ACCESSORIES[0];

      if (stageKickerEl) stageKickerEl.textContent = '盲盒手办级 3D 萌宠展台';
      if (stageNameEl) stageNameEl.textContent = petDef.name;
      if (presetRowEl) {
        presetRowEl.innerHTML = `
          <button type="button" class="re-tool-pill${studioCameraPreset === 'closeup' ? ' is-active' : ''}" data-re-cam-preset="closeup">特写</button>
          <button type="button" class="re-tool-pill${studioCameraPreset === 'front' ? ' is-active' : ''}" data-re-cam-preset="front">正面</button>
          <button type="button" class="re-tool-pill" data-re-pet-preview-happy>${ICON.heart}<span>跃起</span></button>
        `;
      }
      if (stageFootEl) {
        stageFootEl.innerHTML = `
          <div class="re-stat-strip">
            <div class="re-stat-pill">
              <div class="re-stat-k">专属昵称</div>
              <div class="re-stat-v">${escapeHtml(customName)}</div>
            </div>
            <div class="re-stat-pill">
              <div class="re-stat-k">当前配饰</div>
              <div class="re-stat-v">${escapeHtml(accDef.name.slice(0, 6))}</div>
            </div>
            <div class="re-stat-pill">
              <div class="re-stat-k">随行状态</div>
              <div class="re-stat-v">${active ? '贴身随行中' : owned ? '在宠包待命' : '待领养'}</div>
            </div>
          </div>
          <div class="re-stage-desc">${escapeHtml(petDef.desc)}</div>
          <div class="re-stage-cta">
            <span class="re-price">${formatPrice(petDef.price)}</span>
            <div class="re-btn-row">
              ${
                owned
                  ? active
                    ? `
                      <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-pet-pat-world>${ICON.heart}<span>互动摸摸</span></button>
                      <button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-pet-equip="">收回宠包</button>
                    `
                    : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-pet-equip="${petDef.id}">召唤随行</button>`
                  : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-pet-buy="${petDef.id}">领养萌宠</button>`
              }
            </div>
          </div>
        `;
      }
    }
  }

  // ---------- 6) 卡片真 3D 离屏棚拍缩略图队列（零假插画、零 GPU 泄漏） ----------
  let reThumbQueue = [];
  let reThumbQueuedSet = new Set();
  let reThumbRafId = 0;
  let reThumbEpoch = 0;
  let rePendingThumbs = [];

  function cancelReThumbQueue() {
    if (reThumbRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(reThumbRafId);
    }
    reThumbRafId = 0;
    reThumbQueue.length = 0;
    reThumbQueuedSet.clear();
  }

  function tagStudioPart(mesh) {
    mesh.userData.obstacle = false; // collision-allow-passthrough: offscreen estate thumb sculpture
    return mesh;
  }

  function buildAquariumThumbModel(slots = 8) {
    const grp = new THREE.Group();
    const scaleW = slots >= 24 ? 1.65 : slots >= 18 ? 1.42 : slots >= 12 ? 1.2 : 1.0;
    const w = 1.25 * scaleW;
    const h = 0.68;
    const d = 0.48;

    // 凹槽胡桃木设计师柜体 + 温暖岩板底座
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x6b472d, roughness: 0.52, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a64a, roughness: 0.25, metalness: 0.78 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xb7ecff,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.34,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x22a6c9,
      roughness: 0.14,
      metalness: 0.06,
      transparent: true,
      opacity: 0.48,
    });

    const cabinet = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w, 0.56, d), cabMat));
    cabinet.position.y = 0.28;
    grp.add(cabinet);
    // 胡桃木立面竖棱装饰条
    const fluteCount = Math.max(6, Math.round(w * 9));
    for (let i = 0; i < fluteCount; i++) {
      const fx = -w * 0.46 + (i / (fluteCount - 1)) * w * 0.92;
      const rib = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.48, 6), cabMat));
      rib.position.set(fx, 0.29, d * 0.5 + 0.006);
      grp.add(rib);
    }
    // 顶部金属拉手条
    const pull = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.024, 0.025), brassMat));
    pull.position.set(0, 0.54, d * 0.5 + 0.012);
    grp.add(pull);

    // 超白无边玻璃缸体 + 澄澈水体
    const water = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.06, d - 0.05), waterMat));
    water.position.y = 0.58 + (h - 0.06) * 0.5;
    grp.add(water);
    const glass = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat));
    glass.position.y = 0.56 + h * 0.5;
    grp.add(glass);

    // 悬臂铝合金 LED 吊灯架（CatmullRomCurve3 管臂）
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xd9c5a0, roughness: 0.28, metalness: 0.72 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xf4ffd4 });
    for (const side of [-1, 1]) {
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (w * 0.46), 0.56 + h - 0.02, -d * 0.34),
        new THREE.Vector3(side * (w * 0.46), 0.56 + h + 0.22, -d * 0.34),
        new THREE.Vector3(side * (w * 0.42), 0.56 + h + 0.24, 0.0),
      ]);
      grp.add(tagStudioPart(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 12, 0.014, 7, false), aluMat)));
    }
    const ledBar = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.032, 0.09), aluMat));
    ledBar.position.set(0, 0.56 + h + 0.24, 0);
    grp.add(ledBar);
    const ledStrip = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.012, 0.05), ledMat));
    ledStrip.position.set(0, 0.56 + h + 0.222, 0);
    grp.add(ledStrip);

    // 有机雕塑沉木与青龙石水草造景（TubeGeometry 弯曲根枝 + 削面晶石）
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.78 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x576473, roughness: 0.82 });
    const plantMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 });
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.32, 0.62, 0.05),
      new THREE.Vector3(-w * 0.1, 0.82, -0.02),
      new THREE.Vector3(w * 0.12, 0.96, 0.04),
      new THREE.Vector3(w * 0.28, 1.06, -0.04),
    ]);
    grp.add(tagStudioPart(new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 16, 0.036, 7, false), woodMat)));

    for (let r = 0; r < 3; r++) {
      const rock = tagStudioPart(new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + (r === 1 ? 0.04 : 0), 0), rockMat));
      rock.scale.set(1.2, 1.5, 0.85);
      rock.position.set((-0.26 + r * 0.26) * w, 0.69, -0.06 + (r % 2) * 0.08);
      rock.rotation.set(0.2 * r, 0.7 * r, 0.18 * (r - 1));
      grp.add(rock);
    }
    for (let p = 0; p < 6; p++) {
      const tuft = tagStudioPart(new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 6), plantMat));
      tuft.position.set((-0.38 + p * 0.15) * w, 0.72, -0.1 + (p % 2) * 0.14);
      tuft.rotation.z = (p % 2 === 0 ? 1 : -1) * 0.16;
      grp.add(tuft);
    }

    // 缸内彩色观赏鱼群剪影（Lathe / Ellipsoid 纺锤鱼身）
    const fishColors = [0xff6b35, 0xfbbf24, 0xf472b6, 0x38bdf8, 0xccf73a];
    const fishCount = slots >= 24 ? 7 : slots >= 18 ? 5 : slots >= 12 ? 4 : 3;
    for (let f = 0; f < fishCount; f++) {
      const fMat = new THREE.MeshStandardMaterial({ color: fishColors[f % fishColors.length], roughness: 0.35 });
      const fish = tagStudioPart(new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), fMat));
      fish.scale.set(1.75, 0.82, 0.45);
      fish.position.set((-0.34 + (f / Math.max(1, fishCount - 1)) * 0.68) * w, 0.86 + (f % 3) * 0.11, (f % 2 === 0 ? 0.06 : -0.05));
      grp.add(fish);
    }
    return grp;
  }

  function buildSculptedShowcaseItem(kind, id) {
    const grp = new THREE.Group();
    const walnut = new THREE.MeshStandardMaterial({ color: 0x6f4b2f, roughness: 0.5 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.22, metalness: 0.82 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.42, metalness: 0.25 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.55 });
    const lime = new THREE.MeshBasicMaterial({ color: 0xccf73a });

    if (id === 'decor_firework_globe') {
      const basePts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.36, 0), new THREE.Vector2(0.32, 0.14), new THREE.Vector2(0.28, 0.18), new THREE.Vector2(0, 0.18)];
      grp.add(tagStudioPart(new THREE.Mesh(new THREE.LatheGeometry(basePts, 24), walnut)));
      const dome = tagStudioPart(new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 18), new THREE.MeshStandardMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.1 })));
      dome.position.y = 0.52;
      grp.add(dome);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        const arc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.36, 0),
          new THREE.Vector3(Math.cos(ang) * 0.14, 0.64, Math.sin(ang) * 0.14),
          new THREE.Vector3(Math.cos(ang) * 0.26, 0.52, Math.sin(ang) * 0.26),
        ]);
        grp.add(tagStudioPart(new THREE.Mesh(new THREE.TubeGeometry(arc, 12, 0.014, 6, false), brass)));
      }
      const core = tagStudioPart(new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), lime));
      core.position.y = 0.64;
      grp.add(core);
      return grp;
    }

    if (id === 'decor_wenhui_lamp') {
      const plinth = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.50, 0.09, 28), walnut));
      plinth.position.y = 0.045;
      grp.add(plinth);
      const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.38 });
      for (const zOff of [-0.14, 0.14]) {
        const arch = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.36, 0.1, zOff),
          new THREE.Vector3(-0.16, 0.44, zOff),
          new THREE.Vector3(0.0, 0.54, zOff),
          new THREE.Vector3(0.16, 0.44, zOff),
          new THREE.Vector3(0.36, 0.1, zOff),
        ]);
        grp.add(tagStudioPart(new THREE.Mesh(new THREE.TubeGeometry(arch, 20, 0.028, 8, false), redMat)));
      }
      const deck = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.26), cream));
      deck.position.y = 0.22;
      grp.add(deck);
      const glow = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.018, 24), new THREE.MeshBasicMaterial({ color: 0xfde68a })));
      glow.position.y = 0.10;
      grp.add(glow);
      return grp;
    }

    if (id === 'decor_countach_gold_statue') {
      const base = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.10, 0.62), walnut));
      base.position.y = 0.05;
      grp.add(base);
      const shape = new THREE.Shape();
      shape.moveTo(-0.48, 0);
      shape.lineTo(0.48, 0);
      shape.lineTo(0.44, 0.11);
      shape.lineTo(0.14, 0.24);
      shape.lineTo(-0.22, 0.25);
      shape.lineTo(-0.46, 0.16);
      shape.closePath();
      const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
      bodyGeo.translate(0, 0.12, -0.18);
      grp.add(tagStudioPart(new THREE.Mesh(bodyGeo, brass)));
      // 标志性剪刀门上扬翼片
      for (const s of [-1, 1]) {
        const door = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.022, 0.18), brass));
        door.position.set(0.02, 0.42, s * 0.26);
        door.rotation.set(s * 0.55, 0, -0.45);
        grp.add(door);
      }
      return grp;
    }

    if (id === 'decor_longcheng_dragon') {
      const bronze = new THREE.MeshStandardMaterial({ color: 0xb47b34, roughness: 0.34, metalness: 0.72 });
      const base = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 8), walnut));
      base.position.y = 0.07;
      grp.add(base);
      for (let tier = 0; tier < 3; tier++) {
        const y0 = 0.14 + tier * 0.26;
        const r = 0.34 - tier * 0.07;
        const body = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.78, 0.18, 8), bronze));
        body.position.y = y0 + 0.09;
        grp.add(body);
        const eavePts = [new THREE.Vector2(r * 0.65, 0.09), new THREE.Vector2(r * 1.18, 0.02), new THREE.Vector2(r * 1.24, 0.06), new THREE.Vector2(r * 0.55, 0.12)];
        const eave = tagStudioPart(new THREE.Mesh(new THREE.LatheGeometry(eavePts, 8), bronze));
        eave.position.y = y0 + 0.14;
        grp.add(eave);
      }
      const spire = tagStudioPart(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 8), brass));
      spire.position.y = 1.06;
      grp.add(spire);
      return grp;
    }

    if (id === 'furn_beanbag') {
      const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0.04), new THREE.Vector2(0.50, 0.24), new THREE.Vector2(0.40, 0.48), new THREE.Vector2(0.22, 0.56), new THREE.Vector2(0, 0.44)];
      const bag = tagStudioPart(new THREE.Mesh(new THREE.LatheGeometry(pts, 24), cream));
      bag.scale.set(1.08, 1.0, 1.15);
      grp.add(bag);
      const pillow = tagStudioPart(new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.7 })));
      pillow.scale.set(1.25, 0.72, 0.65);
      pillow.position.set(0, 0.42, -0.14);
      grp.add(pillow);
      return grp;
    }

    if (id === 'furn_coffee_bar') {
      const counter = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.58, 0.54), walnut));
      counter.position.y = 0.29;
      grp.add(counter);
      const top = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.58), cream));
      top.position.y = 0.605;
      grp.add(top);
      const chrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.14, metalness: 0.88 });
      const mach = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.34), chrome));
      mach.position.set(-0.18, 0.82, -0.02);
      grp.add(mach);
      const head = tagStudioPart(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 14), chrome));
      head.position.set(-0.18, 0.80, 0.18);
      grp.add(head);
      const cupPts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0), new THREE.Vector2(0.075, 0.11), new THREE.Vector2(0.06, 0.11)];
      const cup = tagStudioPart(new THREE.Mesh(new THREE.LatheGeometry(cupPts, 16), new THREE.MeshStandardMaterial({ color: 0x00b894, roughness: 0.25 })));
      cup.position.set(0.28, 0.63, 0.06);
      grp.add(cup);
      return grp;
    }

    if (id === 'furn_esports_desk') {
      const desk = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.66), ink));
      desk.position.y = 0.56;
      grp.add(desk);
      for (const sx of [-0.62, 0.62]) {
        const leg = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.52), ink));
        leg.position.set(sx, 0.28, 0);
        grp.add(leg);
      }
      const scrMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (const s of [-1, 1]) {
        const mon = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.03), ink));
        mon.position.set(s * 0.30, 0.86, -0.14);
        mon.rotation.y = -s * 0.22;
        grp.add(mon);
        const scr = tagStudioPart(new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.28), scrMat));
        scr.position.set(s * 0.30, 0.86, -0.122);
        scr.rotation.y = -s * 0.22;
        grp.add(scr);
      }
      const strip = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.02, 0.025), lime));
      strip.position.set(0, 0.56, 0.335);
      grp.add(strip);
      return grp;
    }

    if (id === 'furn_trophy_cabinet' || id === 'furn_car_model_wall') {
      const back = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.05, 0.10), walnut));
      back.position.set(0, 0.56, -0.16);
      grp.add(back);
      const shelfColors = [0xf59e0b, 0x00b894, 0xf472b6];
      for (let row = 0; row < 2; row++) {
        const sy = 0.30 + row * 0.42;
        const shelf = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.035, 0.30), cream));
        shelf.position.set(0, sy, -0.02);
        grp.add(shelf);
        for (let col = 0; col < 3; col++) {
          const cx = -0.36 + col * 0.36;
          if (id === 'furn_trophy_cabinet') {
            const cupPts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.08, 0), new THREE.Vector2(0.03, 0.08), new THREE.Vector2(0.09, 0.22), new THREE.Vector2(0.06, 0.22)];
            const cup = tagStudioPart(new THREE.Mesh(new THREE.LatheGeometry(cupPts, 14), brass));
            cup.position.set(cx, sy + 0.02, 0.0);
            grp.add(cup);
          } else {
            const cMat = new THREE.MeshStandardMaterial({ color: shelfColors[(row * 3 + col) % 3], roughness: 0.22, metalness: 0.45 });
            const mini = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.12), cMat));
            mini.position.set(cx, sy + 0.065, 0.0);
            mini.rotation.y = 0.24;
            grp.add(mini);
          }
        }
      }
      return grp;
    }

    // furn_photo_wall 或兜底艺术画廊架
    const rail = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 0.06), walnut));
    rail.position.set(0, 0.16, -0.08);
    grp.add(rail);
    const artCols = [0x38bdf8, 0xf472b6, 0xccf73a];
    for (let i = 0; i < 3; i++) {
      const fx = -0.44 + i * 0.44;
      const frame = tagStudioPart(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.04), ink));
      frame.position.set(fx, 0.48 + (i === 1 ? 0.08 : 0), -0.06);
      grp.add(frame);
      const art = tagStudioPart(new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.38), new THREE.MeshBasicMaterial({ color: artCols[i] })));
      art.position.set(fx, 0.48 + (i === 1 ? 0.08 : 0), -0.036);
      grp.add(art);
    }
    return grp;
  }

  function renderReThumbNow(spec) {
    const r = getActiveRenderer();
    if (!spec || !r) return null;
    const hit = getCachedStudioThumbnail(spec.cacheKey);
    if (hit) return hit;

    const engArg = engine || { renderer: r, materials: engine?.materials };
    if (spec.kind === 'property') {
      return captureStudioThumbnail(
        engArg,
        () => createPropertyPreviewModel(spec.propertyId, { themeId: spec.themeId }),
        {
          cacheKey: spec.cacheKey,
          width: 268,
          height: 152,
          backgroundColor: 0xe9eef5,
          azimuth: 0.72,
          elevation: 0.38,
          distMul: 0.96,
        }
      );
    }
    if (spec.kind === 'theme') {
      return captureStudioThumbnail(
        engArg,
        () => createPropertyPreviewModel(spec.propertyId, { themeId: spec.themeId }),
        {
          cacheKey: spec.cacheKey,
          width: 210,
          height: 120,
          backgroundColor: 0xe9eef5,
          azimuth: 0.68,
          elevation: 0.36,
          distMul: 0.94,
        }
      );
    }
    if (spec.kind === 'pet') {
      return captureStudioThumbnail(
        engArg,
        () => createPetPreviewModel(spec.petId, { accessoryId: spec.accessoryId }),
        {
          cacheKey: spec.cacheKey,
          width: 256,
          height: 152,
          backgroundColor: 0xeaf1f7,
          azimuth: 0.52,
          elevation: 0.18,
          distMul: 0.92,
          tickDt: 0.18,
        }
      );
    }
    if (spec.kind === 'aquarium') {
      return captureStudioThumbnail(engArg, () => buildAquariumThumbModel(spec.slots), {
        cacheKey: spec.cacheKey,
        width: 224,
        height: 132,
        backgroundColor: 0xe8f2f8,
        azimuth: 0.44,
        elevation: 0.18,
        distMul: 0.96,
      });
    }
    return captureStudioThumbnail(engArg, () => buildSculptedShowcaseItem(spec.kind, spec.itemId), {
      cacheKey: spec.cacheKey,
      width: 224,
      height: 132,
      backgroundColor: spec.dark ? 0x101827 : 0xeaf0f6,
      darkBackdrop: Boolean(spec.dark),
      azimuth: 0.56,
      elevation: 0.24,
      distMul: 0.95,
    });
  }

  function drainReThumbQueue() {
    reThumbRafId = 0;
    if (!isActiveSurface() || reThumbQueue.length === 0) {
      reThumbQueue.length = 0;
      reThumbQueuedSet.clear();
      return;
    }
    const epoch = reThumbEpoch;
    const spec = reThumbQueue.shift();
    if (!spec) return;
    reThumbQueuedSet.delete(spec.cacheKey);
    const dataUrl = renderReThumbNow(spec);
    if (dataUrl && epoch === reThumbEpoch && isActiveSurface()) {
      const box = scrollEl?.querySelector(
        `[data-re-thumb-key="${CSS.escape ? CSS.escape(spec.cacheKey) : spec.cacheKey}"]`
      );
      if (box) {
        const pill = box.querySelector('.re-thumb-pill');
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = spec.alt || '';
        img.draggable = false;
        img.decoding = 'async';
        if (pill) box.replaceChildren(img, pill);
        else box.replaceChildren(img);
      }
    }
    if (isActiveSurface() && reThumbQueue.length > 0 && typeof requestAnimationFrame === 'function') {
      reThumbRafId = requestAnimationFrame(drainReThumbQueue);
    }
  }

  function enqueueReThumb(spec) {
    if (!spec || !isActiveSurface() || !getActiveRenderer()) return;
    if (reThumbQueuedSet.has(spec.cacheKey)) return;
    reThumbQueuedSet.add(spec.cacheKey);
    reThumbQueue.push(spec);
    if (!reThumbRafId && typeof requestAnimationFrame === 'function') {
      reThumbRafId = requestAnimationFrame(drainReThumbQueue);
    }
  }

  function renderReThumbHtml(spec, { compact = false, dark = false, pillText = '' } = {}) {
    const hit = spec ? getCachedStudioThumbnail(spec.cacheKey) : null;
    if (spec && !hit) rePendingThumbs.push(spec);
    return `
      <div class="re-thumb-box${compact ? ' is-compact' : ''}${dark ? ' is-dark' : ''}" data-re-thumb-key="${escapeHtml(spec?.cacheKey || '')}">
        ${
          hit
            ? `<img src="${escapeHtml(hit)}" alt="${escapeHtml(spec?.alt || '')}" draggable="false" decoding="async" />`
            : `<div class="re-thumb-ph"></div>`
        }
        ${pillText ? `<span class="re-thumb-pill">${escapeHtml(pillText)}</span>` : ''}
      </div>
    `;
  }

  // ---------- 6B) 右侧内容区渲染 ----------
  function renderPropertiesSubtab(props) {
    const unlockAll = isUnlockAll();
    const ownedCount = unlockAll ? PROPERTIES_CATALOG.length : props.owned.length;
    return `
      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.home}<span>全城 5 大地标房产（点击卡片切换<span class="re-dir-desk">左侧</span><span class="re-dir-mob">上方</span> 3D 沙盘）</span></div>
        <div class="re-sec-sub">已置业 ${ownedCount} / ${PROPERTIES_CATALOG.length} 套</div>
      </div>
      <div class="re-list-grid">
        ${PROPERTIES_CATALOG.map((p) => {
          const owned = props.owned.includes(p.id) || p.price <= 0 || unlockAll;
          const isPrimary = props.primaryId === p.id;
          const isSelected = selectedPropertyId === p.id;
          const busy = busyKey === `buy_prop:${p.id}`;
          const themeId = props.themeByProperty?.[p.id] || 'native_oak';
          const thumbHtml = renderReThumbHtml(
            {
              cacheKey: `re:prop:${p.id}:${themeId}`,
              kind: 'property',
              propertyId: p.id,
              themeId,
              alt: p.name,
            },
            { pillText: `${p.district} · ${p.areaSqm}㎡` }
          );
          return `
            <article class="re-select-card${isSelected ? ' is-selected' : ''}" data-re-select-prop="${p.id}">
              ${thumbHtml}
              <div class="re-card-top">
                <div>
                  <div class="re-card-name">${escapeHtml(p.name)}</div>
                  <div class="re-meta-line" style="margin-top:3px">
                    <span>${escapeHtml(p.district)}</span>
                    <span>${p.areaSqm}㎡</span>
                    <span>${p.elevY > 0 ? `海拔 ${p.elevY}m` : '滨江泊岸'}</span>
                  </div>
                </div>
                ${
                  isPrimary
                    ? `<span class="lz-badge lz-badge-lime">主宅</span>`
                    : owned
                      ? `<span class="lz-badge lz-badge-jade">已购置</span>`
                      : `<span class="lz-badge">可置业</span>`
                }
              </div>
              <div class="re-card-sub">${escapeHtml(p.desc)}</div>
              <div class="re-foot-row">
                <span class="re-price${p.price <= 0 ? ' is-free' : ''}">${formatPrice(p.price)}</span>
                <div class="re-btn-row">
                  ${
                    owned
                      ? `
                        ${
                          !isPrimary
                            ? `<button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-set-primary="${p.id}">设为主宅</button>`
                            : ''
                        }
                        <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-tp-home="${p.id}">
                          ${ICON.teleport}<span>回家</span>
                        </button>
                      `
                      : `
                        <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-buy-prop="${p.id}" ${busy ? 'disabled' : ''}>
                          <span>${busy ? '办理中…' : '立即置业'}</span>
                        </button>
                      `
                  }
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderDecorSubtab(props) {
    const unlockAll = isUnlockAll();
    const ownedProps = getOwnedPropertyIds(props);
    const activePid = !realEstateSystem?.getVisitingSession?.()
      ? String(realEstateSystem?.getActivePropertyId?.() || '').trim()
      : '';
    const targetPropId = ownedProps.includes(selectedPropertyId)
      ? selectedPropertyId
      : activePid && ownedProps.includes(activePid)
        ? activePid
        : props.primaryId || 'apt_1802';
    const targetPropDef = getPropertyDef(targetPropId) || PROPERTIES_CATALOG[0];
    const activeTheme = props.themeByProperty?.[targetPropId] || 'native_oak';
    const fishCount = (progressStore?.getAquariumFish?.() || []).length;
    const aqCap = getAquariumMaxSlots(props.aquariumTier);
    const ownedVehiclesCount = (progressStore?.getOwnedVehicleIds?.() || ['ninebot']).length;
    const ownedDecorCount = LIMITED_DECOR_CATALOG.filter((d) => isDecorOwned(d.id)).length;

    return `
      <div class="re-theme-scope-card" data-re-theme-scope>
        <div class="re-theme-scope-top">
          <div class="re-theme-scope-label">${ICON.home}<span>当前主题装修目标房产</span></div>
          <span class="lz-badge lz-badge-lime">${escapeHtml(targetPropDef.shortLabel)}</span>
        </div>
        <div class="re-chip-row" role="tablist" aria-label="切换主题装修目标房产">
          ${ownedProps
            .map((pid) => {
              const def = getPropertyDef(pid);
              if (!def) return '';
              const isPrimaryChip = pid === (props.primaryId || 'apt_1802');
              const isHereChip = Boolean(activePid && pid === activePid);
              const chipTag = isPrimaryChip ? '主宅' : isHereChip ? '当前' : '';
              return `<button type="button" class="re-prop-chip${pid === targetPropId ? ' is-active' : ''}" data-re-decor-prop="${pid}"><span>${escapeHtml(def.shortLabel)}</span>${chipTag ? `<span class="re-prop-chip-tag">${chipTag}</span>` : ''}</button>`;
            })
            .join('')}
        </div>
        <div class="re-theme-scope-hint">精装主题按每套房产独立配置；下方城市典藏摆件、生态鱼缸、精装家具与照片墙购置一次即同步至全部已购房产。</div>
      </div>

      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.spark}<span>全屋精装主题 · ${escapeHtml(targetPropDef.shortLabel)}（点击色板实时预览 3D 沙盘）</span></div>
        <div class="re-sec-sub">独立生效于当前所选房产</div>
      </div>
      <div class="re-theme-grid">
        ${HOME_THEMES.map((t) => {
          const owned = props.ownedThemes.includes(t.id) || t.price <= 0 || unlockAll;
          const equipped = activeTheme === t.id;
          const previewing = (previewThemeOverride || activeTheme) === t.id;
          const themeThumb = renderReThumbHtml(
            {
              cacheKey: `re:theme:${targetPropId}:${t.id}`,
              kind: 'theme',
              propertyId: targetPropId,
              themeId: t.id,
              alt: t.name,
            },
            { compact: true }
          );
          return `
            <div class="re-item-card${previewing ? ' is-preview' : ''}">
              <div data-re-preview-theme="${t.id}" style="cursor:pointer" title="点击在左侧 3D 沙盘预览该风格">
                ${themeThumb}
              </div>
              <div class="re-swatches" data-re-preview-theme="${t.id}" title="点击在左侧 3D 沙盘预览该风格">
                <span style="background:${t.wallHex}"></span>
                <span style="background:${t.floorHex}"></span>
                <span style="background:${t.accentHex}"></span>
              </div>
              <div class="re-card-name">${escapeHtml(t.name)}</div>
              <div class="re-foot-row">
                <span class="re-price${t.price <= 0 ? ' is-free' : ''}">${formatPrice(t.price)}</span>
                <button type="button" class="lz-btn ${equipped ? 'lz-btn-ink' : owned ? 'lz-btn-ghost' : 'lz-btn-primary'} re-sm-btn" data-re-theme="${t.id}" ${equipped ? 'disabled' : ''}>
                  ${equipped ? `${ICON.check}<span>使用中</span>` : owned ? '应用' : '购置'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.gem}<span>城市典藏摆件（全房产同步 3D 实景陈列）</span></div>
        <div class="re-sec-sub">已收藏 ${ownedDecorCount} / ${LIMITED_DECOR_CATALOG.length} 件 · 1:1 计入总身价 2.0</div>
      </div>
      <div class="re-furn-grid">
        ${LIMITED_DECOR_CATALOG.map((item) => {
          const owned = isDecorOwned(item.id);
          const decorThumb = renderReThumbHtml(
            {
              cacheKey: `re:decor:${item.id}`,
              kind: 'decor',
              itemId: item.id,
              dark: item.id === 'decor_firework_globe',
              alt: item.name,
            },
            { compact: true, dark: item.id === 'decor_firework_globe', pillText: item.exclusiveTag || '城市典藏' }
          );
          return `
            <div class="re-item-card">
              ${decorThumb}
              <div class="re-card-top">
                <span class="re-card-name">${escapeHtml(item.name)}</span>
                <span class="lz-badge lz-badge-gold">${escapeHtml(item.exclusiveTag || '城市典藏')}</span>
              </div>
              <div class="re-card-sub">${escapeHtml(item.desc)}</div>
              <div class="re-foot-row">
                <span class="re-price">${formatPrice(item.price)}</span>
                ${
                  owned
                    ? `<span class="lz-badge lz-badge-jade">${ICON.check}<span>已陈列于全部房产</span></span>`
                    : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-buy-decor="${item.id}">典藏购置</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.fish}<span>生态鱼缸扩容（全房产同步生效 · 8 → 12 → 18 → 24 槽）</span></div>
        <div class="re-sec-sub">当前活鱼展示：${fishCount} / ${aqCap} 条</div>
      </div>
      <div class="re-aq-grid">
        ${AQUARIUM_TIERS.map((aq) => {
          const owned = props.ownedAquariums.includes(aq.id) || aq.price <= 0 || unlockAll;
          const active = props.aquariumTier === aq.id;
          const aqThumb = renderReThumbHtml(
            {
              cacheKey: `re:aq:${aq.id}`,
              kind: 'aquarium',
              slots: aq.slots,
              alt: aq.name,
            },
            { compact: true, pillText: `ADA 超白缸 · ${aq.slots} 槽` }
          );
          return `
            <div class="re-item-card">
              ${aqThumb}
              <div class="re-card-top">
                <span class="re-card-name">${escapeHtml(aq.name)}</span>
                <span class="lz-badge${active ? ' lz-badge-lime' : ''}">${aq.slots} 槽位</span>
              </div>
              <div class="re-card-sub">同时展示 ${aq.slots} 条百里柳江珍稀鱼王与河鲜。</div>
              <div class="re-foot-row">
                <span class="re-price${aq.price <= 0 ? ' is-free' : ''}">${formatPrice(aq.price)}</span>
                <button type="button" class="lz-btn ${active ? 'lz-btn-ink' : owned ? 'lz-btn-ghost' : 'lz-btn-primary'} re-sm-btn" data-re-aq="${aq.id}" ${active || fishCount > aq.slots ? 'disabled' : ''}>
                  ${active ? '当前规格' : fishCount > aq.slots ? `先移出 ${fishCount - aq.slots} 尾` : owned ? '切换使用' : '立即扩容'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.home}<span>全房产精装家具与荣誉展墙（买一次全屋共享）</span></div>
        <div class="re-sec-sub">已拥有 ${props.ownedFurniture.length}/${HOME_FURNITURE_CATALOG.length} 件</div>
      </div>
      <div class="re-furn-grid">
        ${HOME_FURNITURE_CATALOG.map((f) => {
          const owned = props.ownedFurniture.includes(f.id) || unlockAll;
          const extraNote =
            f.id === 'furn_car_model_wall'
              ? `（车库 ${ownedVehiclesCount} 台载具自动同步上墙）`
              : '';
          const furnThumb = renderReThumbHtml(
            {
              cacheKey: `re:furn:${f.id}`,
              kind: 'furniture',
              itemId: f.id,
              alt: f.name,
            },
            { compact: true, pillText: `豪华度 +${f.luxury}` }
          );
          return `
            <div class="re-item-card" data-re-furniture-card="${f.id}">
              ${furnThumb}
              <div class="re-card-top">
                <span class="re-card-name">${escapeHtml(f.name)}</span>
                <span class="lz-badge lz-badge-gold">豪华度 +${f.luxury}</span>
              </div>
              <div class="re-card-sub">${escapeHtml(f.desc)}${escapeHtml(extraNote)}</div>
              <div class="re-foot-row">
                <span class="re-price">${formatPrice(f.price)}</span>
                ${
                  owned
                    ? `<span class="lz-badge lz-badge-jade">${ICON.check}<span>已陈列于全部房产</span></span>`
                    : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-furn="${f.id}">购置摆放</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderPartySubtab(props) {
    const primaryDef = getPropertyDef(props.primaryId) || PROPERTIES_CATALOG[0];
    const party = realEstateSystem?.getPartyState?.() || { open: props.openForVisit, maxGuests: 16, guests: [] };
    const photos = progressStore?.getSavedPhotos?.() || [];
    const likes = Math.max(Number(props.luxuryLikes || 0), Number(guestbookCache.likes || 0));

    return `
      <section class="re-panel">
        <div class="re-sec-head">
          <div class="re-sec-title">${ICON.users}<span>好友串门派对（最多 16 人同房打卡）</span></div>
          <span class="lz-badge${party.open ? ' lz-badge-jade' : ''}">${party.open ? '派对开放中' : '私密模式'}</span>
        </div>
        <div class="re-switch-row">
          <div>
            <div class="re-card-name">开放「${escapeHtml(primaryDef.shortLabel)}」供好友做客</div>
            <div class="re-card-sub">开启后，好友可在「我的柳州好友」一键传送进入你的专属室内空间。</div>
          </div>
          <button type="button" class="lz-btn ${party.open ? 'lz-btn-danger' : 'lz-btn-primary'} re-sm-btn" data-re-toggle-party>
            ${party.open ? '关闭派对' : '开启派对'}
          </button>
        </div>
        <div class="re-btn-row">
          <button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-invite-friends>
            ${ICON.users}<span>通过好友面板发邀请卡</span>
          </button>
          <button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-tp-home="${primaryDef.id}">
            ${ICON.teleport}<span>回到我的主宅</span>
          </button>
        </div>
        <div class="re-sec-head" style="margin-top:2px">
          <div class="re-sec-title">${ICON.heart}<span>豪华度点赞 (${likes}) &amp; 访客留言簿</span></div>
          <button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-self-like>点亮豪华度</button>
        </div>
        <form class="re-inline-form" data-re-gb-form>
          <input type="text" class="re-input" data-re-gb-input maxlength="80" placeholder="写一句房主欢迎语或派对打卡留言…" />
          <button type="submit" class="lz-btn lz-btn-ink re-sm-btn">留言</button>
        </form>
        <div class="re-gb-list">
          ${
            guestbookCache.entries.length === 0
              ? `<div class="re-card-sub">暂无访客留言，快邀请同城好友来家里做客打卡吧！</div>`
              : guestbookCache.entries
                  .map(
                    (g) => `
                      <div class="re-gb-item">
                        <span class="re-gb-author">${escapeHtml(g.fromNick || g.nick || '柳州市民')}</span>
                        <span>${escapeHtml(g.message || g.text || '')}</span>
                      </div>
                    `,
                  )
                  .join('')
          }
        </div>
      </section>

      <section class="re-panel">
        <div class="re-sec-head">
          <div class="re-sec-title">${ICON.camera}<span>客厅实景照片墙 (${photos.length}/12)</span></div>
          ${
            onOpenAerialDrone || aerialDroneSystem?.handlePhotoButton
              ? `<button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-goto-photo>${ICON.camera}<span>前往航拍 (P)</span></button>`
              : `<span class="re-sec-sub">按 P 键呼出无人机航拍装裱</span>`
          }
        </div>
        <div class="re-card-sub">使用 P 键航拍模式拍下的柳州高清明信片，将自动同步渲染于主宅及全部已购房产的 3D 实景画框中。</div>
        ${
          photos.length === 0
            ? `<div class="re-gb-item">还没有装裱的航拍明信片。随时按 P 键或点击主界面右上角「航拍」即可拍大片上墙！</div>`
            : `
              <div class="re-photo-grid">
                ${photos
                  .map(
                    (ph) => `
                      <div class="re-photo-item">
                        <img src="${escapeHtml(ph.dataUrl)}" alt="${escapeHtml(ph.title || '柳州航拍')}" />
                        <div class="re-photo-meta">
                          <span>${escapeHtml(ph.district || ph.title || '百里柳江')}</span>
                          <button type="button" class="lz-btn lz-btn-ghost" style="padding:4px 6px" data-re-del-photo="${escapeHtml(ph.id)}" title="从照片墙撤下">${ICON.trash}</button>
                        </div>
                      </div>
                    `,
                  )
                  .join('')}
              </div>
            `
        }
      </section>
    `;
  }

  function renderPetsPane() {
    const unlockAll = isUnlockAll();
    const pets = getPetsState();
    const activeAcc = pets.accessory || 'none';
    const previewAcc = previewAccOverride || activeAcc;
    const selectedOwned = pets.owned.includes(selectedPetId) || unlockAll;
    const selectedDef = PETS_CATALOG.find((p) => p.id === selectedPetId) || PETS_CATALOG[0];
    const selectedCustomName = pets.customNames?.[selectedPetId] || selectedDef.shortLabel;

    return `
      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.paw}<span>随身 3D 萌宠伙伴（点击任意卡片旋转欣赏 3D 手办）</span></div>
        <div class="re-sec-sub">已领养 ${pets.owned.length} / ${PETS_CATALOG.length} 只 · 开车自动坐副驾</div>
      </div>
      <div class="re-list-grid">
        ${PETS_CATALOG.map((pet) => {
          const owned = pets.owned.includes(pet.id) || unlockAll;
          const active = pets.activePetId === pet.id;
          const isSelected = selectedPetId === pet.id;
          const customName = pets.customNames?.[pet.id] || pet.shortLabel;
          const bond = progressStore?.getPetBond?.(pet.id) || null;
          const bondPill = bond && Number(bond.level) > 0
            ? `默契 Lv.${bond.level} · 心情 ${Math.round(Number(bond.mood ?? 80))}%`
            : `昵称 · ${customName}`;
          const petThumb = renderReThumbHtml(
            {
              cacheKey: `re:pet:${pet.id}:${active ? activeAcc : 'none'}`,
              kind: 'pet',
              petId: pet.id,
              accessoryId: active ? activeAcc : 'none',
              alt: pet.name,
            },
            { pillText: bondPill }
          );
          return `
            <article class="re-select-card${isSelected ? ' is-selected' : ''}" data-re-select-pet="${pet.id}">
              ${petThumb}
              <div class="re-card-top">
                <div>
                  <div class="re-card-name">${escapeHtml(pet.name)}</div>
                  <div class="re-card-sub">昵称：${escapeHtml(customName)}</div>
                </div>
                ${
                  active
                    ? `<span class="lz-badge lz-badge-lime">随行中</span>`
                    : owned
                      ? `<span class="lz-badge lz-badge-jade">已领养</span>`
                      : `<span class="lz-badge">待领养</span>`
                }
              </div>
              <div class="re-card-sub">${escapeHtml(pet.desc)}</div>
              <div class="re-foot-row">
                <span class="re-price">${formatPrice(pet.price)}</span>
                <div class="re-btn-row">
                  ${
                    owned
                      ? active
                        ? `<button type="button" class="lz-btn lz-btn-ghost re-sm-btn" data-re-pet-equip="">收回</button>`
                        : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-pet-equip="${pet.id}">召唤随行</button>`
                      : `<button type="button" class="lz-btn lz-btn-primary re-sm-btn" data-re-pet-buy="${pet.id}">领养</button>`
                  }
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>

      ${
        selectedOwned
          ? `
            <div class="re-panel">
              <div class="re-sec-head">
                <div class="re-sec-title">${ICON.spark}<span>自定义萌宠昵称（头顶浮牌实时更新）</span></div>
                <span class="re-sec-sub">${escapeHtml(selectedDef.name)}</span>
              </div>
              <form class="re-inline-form" data-re-pet-rename-form="${selectedDef.id}">
                <input type="text" class="re-input" maxlength="12" value="${escapeHtml(selectedCustomName)}" placeholder="输入专属昵称（最多 12 字）…" />
                <button type="submit" class="lz-btn lz-btn-ink re-sm-btn">保存昵称</button>
              </form>
            </div>
          `
          : ''
      }

      <div class="re-sec-head">
        <div class="re-sec-title">${ICON.spark}<span>萌宠潮流配饰（点击试戴，实时呈现于<span class="re-dir-desk">左侧</span><span class="re-dir-mob">上方</span> 3D 手办）</span></div>
        <div class="re-sec-sub">穿戴后全城同步可见</div>
      </div>
      <div class="re-theme-grid">
        ${PET_ACCESSORIES.map((acc) => {
          const owned = pets.ownedAccessories.includes(acc.id) || acc.price <= 0 || unlockAll;
          const equipped = activeAcc === acc.id;
          const previewing = previewAcc === acc.id;
          return `
            <div class="re-item-card${previewing ? ' is-preview' : ''}" data-re-preview-acc="${acc.id}" style="cursor:pointer">
              <div class="re-card-top">
                <span class="re-card-name">${escapeHtml(acc.name)}</span>
                ${
                  equipped
                    ? `<span class="lz-badge lz-badge-lime">已佩戴</span>`
                    : previewing && !owned
                      ? `<span class="lz-badge lz-badge-gold">试戴中</span>`
                      : ''
                }
              </div>
              <div class="re-foot-row">
                <span class="re-price${acc.price <= 0 ? ' is-free' : ''}">${acc.price <= 0 ? '免费' : formatPrice(acc.price)}</span>
                <button type="button" class="lz-btn ${equipped ? 'lz-btn-ink' : owned ? 'lz-btn-ghost' : 'lz-btn-primary'} re-sm-btn" data-re-pet-acc="${acc.id}" ${equipped ? 'disabled' : ''}>
                  ${equipped ? '使用中' : owned ? '佩戴' : '购置佩戴'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderRightPane() {
    if (!isActiveSurface()) return;
    reThumbEpoch++;
    cancelReThumbQueue();
    rePendingThumbs = [];
    if (viewMode === 'properties') {
      const props = getPropsState();
      if (subtabsEl) {
        subtabsEl.hidden = false;
        subtabsEl.innerHTML = `
          <button type="button" class="re-tab${propSubTab === 'properties' ? ' is-active' : ''}" data-re-subtab="properties">${ICON.home}<span>地标置业 (5)</span></button>
          <button type="button" class="re-tab${propSubTab === 'decor' ? ' is-active' : ''}" data-re-subtab="decor">${ICON.spark}<span>精装与典藏</span></button>
          <button type="button" class="re-tab${propSubTab === 'party' ? ' is-active' : ''}" data-re-subtab="party">${ICON.users}<span>派对与照片墙</span></button>
        `;
      }
      if (scrollEl) {
        if (propSubTab === 'properties') {
          scrollEl.innerHTML = renderPropertiesSubtab(props);
        } else if (propSubTab === 'decor') {
          scrollEl.innerHTML = renderDecorSubtab(props);
        } else {
          scrollEl.innerHTML = renderPartySubtab(props);
          if (guestbookCache.loadedFor !== props.primaryId) {
            void refreshGuestbook(props.primaryId);
          }
        }
      }
    } else {
      if (subtabsEl) {
        subtabsEl.hidden = true;
        subtabsEl.innerHTML = '';
      }
      if (scrollEl) {
        scrollEl.innerHTML = renderPetsPane();
      }
    }
    for (let i = 0; i < rePendingThumbs.length; i++) {
      enqueueReThumb(rePendingThumbs[i]);
    }
  }

  function render() {
    if (!isActiveSurface()) return;
    const coins = Number(progressStore?.getCoins?.() ?? 0);
    const isInf = Boolean(progressStore?.isInfiniteCoins?.());
    if (coinsEl) coinsEl.textContent = isInf ? '无限柳币' : `¥${Math.floor(coins).toLocaleString()}`;

    root.querySelectorAll('[data-re-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.reMode === viewMode);
    });

    renderStageChrome();
    renderFeedbackBar();
    renderRightPane();
    syncStudioModel();
  }

  // ---------- 7) 独立弹窗 & LifestyleHubModal 嵌入式挂载接口 ----------
  function mountWorkspaceInto(targetEl) {
    if (!targetEl) return;
    if (workspaceEl.parentNode !== targetEl) {
      targetEl.innerHTML = '';
      targetEl.appendChild(workspaceEl);
    }
  }

  function mountPropertiesInto(hostEl, opts = {}) {
    if (disposed || !hostEl) return;
    // 与独立弹窗互斥
    if (opened) {
      opened = false;
      root.hidden = true;
      onOpenChange?.(false);
    }
    embeddedHost = hostEl;
    embeddedOnCloseHost = typeof opts.onCloseHost === 'function' ? opts.onCloseHost : null;
    viewMode = 'properties';
    previewThemeOverride = '';
    if (['properties', 'decor', 'party'].includes(opts.initialSubTab || opts.subTab)) {
      propSubTab = opts.initialSubTab || opts.subTab;
    } else {
      propSubTab = 'properties';
    }
    selectedPropertyId = resolveInitialSelectedPropertyId(opts);
    studioCameraPreset = 'top_angle';
    mountWorkspaceInto(hostEl);
    render();
    if (propSubTab === 'properties' && selectedPropertyId === opts.propertyId) {
      scrollEl?.querySelector('[data-re-select-prop].is-selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    if (propSubTab === 'decor' && HOME_FURNITURE_CATALOG.some(f => f.id === opts.furnitureId)) {
      const item=scrollEl?.querySelector('[data-re-furniture-card="'+opts.furnitureId+'"]');
      if (item) {
        item.dataset.fromWish='';
        item.scrollIntoView({ block:'center', inline:'nearest' });
      }
    }
  }

  function mountPetsInto(hostEl, opts = {}) {
    if (disposed || !hostEl) return;
    if (opened) {
      opened = false;
      root.hidden = true;
      onOpenChange?.(false);
    }
    embeddedHost = hostEl;
    embeddedOnCloseHost = typeof opts.onCloseHost === 'function' ? opts.onCloseHost : null;
    viewMode = 'pets';
    previewAccOverride = '';
    const pets = getPetsState();
    if (typeof opts.petId === 'string' && PETS_CATALOG.some((p) => p.id === opts.petId)) {
      selectedPetId = opts.petId;
    } else if (pets.activePetId && PETS_CATALOG.some((p) => p.id === pets.activePetId)) {
      selectedPetId = pets.activePetId;
    }
    studioCameraPreset = 'closeup';
    mountWorkspaceInto(hostEl);
    render();
    if (selectedPetId === opts.petId) {
      scrollEl?.querySelector('[data-re-select-pet].is-selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }

  function unmountEmbedded() {
    if (!embeddedHost) return;
    cancelReThumbQueue();
    destroyLiveStudio();
    if (workspaceEl.parentNode === embeddedHost) {
      embeddedHost.removeChild(workspaceEl);
    }
    embeddedHost = null;
    embeddedOnCloseHost = null;
    previewThemeOverride = '';
    previewAccOverride = '';
  }

  function open(opts = {}) {
    if (disposed) return;
    if (embeddedHost) unmountEmbedded();

    if (opts && typeof opts === 'object') {
      const t = String(opts.tab || '');
      if (t === 'pets' || t === 'companions') {
        viewMode = 'pets';
        studioCameraPreset = 'closeup';
      } else if (['properties', 'decor', 'party'].includes(t)) {
        viewMode = 'properties';
        propSubTab = t;
        studioCameraPreset = 'top_angle';
      }
      if (typeof opts.petId === 'string' && PETS_CATALOG.some((p) => p.id === opts.petId)) {
        selectedPetId = opts.petId;
      }
    }
    selectedPropertyId = resolveInitialSelectedPropertyId(opts);

    const wasOpen = opened;
    opened = true;
    root.hidden = false;
    mountWorkspaceInto(standaloneHost);
    exitPointerLockSafe();
    if (!wasOpen) {
      sound?.playUiClick?.();
      onOpenChange?.(true);
    }
    render();
  }

  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    cancelReThumbQueue();
    destroyLiveStudio();
    previewThemeOverride = '';
    previewAccOverride = '';
    onOpenChange?.(false);
  }

  function toggle(opts = {}) {
    if (opened) close();
    else open(opts);
  }

  // ---------- 8) 独立壳层事件（关闭 & 顶部模式切换） ----------
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-re-close]')) {
      sound?.playUiClick?.();
      close();
      return;
    }
    const modeBtn = e.target.closest('[data-re-mode]');
    if (modeBtn) {
      const next = modeBtn.dataset.reMode === 'pets' ? 'pets' : 'properties';
      if (next !== viewMode) {
        sound?.playUiClick?.();
        viewMode = next;
        previewThemeOverride = '';
        previewAccOverride = '';
        studioCameraPreset = viewMode === 'pets' ? 'closeup' : 'top_angle';
        render();
      }
    }
  });

  // ---------- 9) 工作区事件（独立弹窗与嵌入式 100% 共用） ----------
  workspaceEl.addEventListener('click', async (e) => {
    // 暗棚 / 晴光切换
    if (e.target.closest('[data-re-toggle-dark]')) {
      studioDarkBackdrop = !studioDarkBackdrop;
      liveStudio?.setDarkBackdrop?.(studioDarkBackdrop);
      sound?.playUiClick?.();
      renderStageChrome();
      return;
    }

    // 展台相机预设切换
    const camBtn = e.target.closest('[data-re-cam-preset]');
    if (camBtn) {
      const preset = camBtn.dataset.reCamPreset;
      studioCameraPreset = preset;
      liveStudio?.setCameraPreset?.(preset, { immediate: false });
      sound?.playUiClick?.();
      renderStageChrome();
      return;
    }

    // 展台内 3D 萌宠跃起互动预览
    if (e.target.closest('[data-re-pet-preview-happy]')) {
      studioPreviewInst?.triggerHappy?.();
      sound?.playUiClick?.();
      return;
    }

    // 安居子页签切换（地标置业 / 精装与典藏 / 派对与照片墙）
    const subtabBtn = e.target.closest('[data-re-subtab]');
    if (subtabBtn) {
      sound?.playUiClick?.();
      propSubTab = subtabBtn.dataset.reSubtab;
      previewThemeOverride = '';
      if (propSubTab === 'decor') {
        const ownedProps = getOwnedPropertyIds();
        if (!ownedProps.includes(selectedPropertyId)) {
          selectedPropertyId = resolveInitialSelectedPropertyId();
        }
      }
      render();
      return;
    }

    // 购房 CTA
    const buyPropBtn = e.target.closest('[data-re-buy-prop]');
    if (buyPropBtn && !busyKey) {
      e.stopPropagation();
      const pid = buyPropBtn.dataset.reBuyProp;
      selectedPropertyId = pid;
      busyKey = `buy_prop:${pid}`;
      showInlineFeedback('ok', '', 0);
      render();
      let res = null;
      try {
        res = realEstateSystem?.buyProperty
          ? await realEstateSystem.buyProperty(pid)
          : progressStore?.buyProperty?.(pid);
      } catch (err) {
        res = { ok: false, error: err?.message || '购房请求异常，请稍后重试' };
      } finally {
        busyKey = '';
      }
      if (disposed) return;
      if (res?.ok) {
        sound?.playUiClick?.();
        const def = getPropertyDef(pid);
        const msg = `恭喜置业「${def?.name || pid}」！可随时设为主宅或一键回家`;
        showInlineFeedback('ok', msg, 4500);
        onToast?.(msg, 3200);
      } else {
        const errMsg = res?.error || '柳币不足，先去赚点柳币吧';
        showInlineFeedback('error', errMsg, 5200);
        onToast?.(errMsg, 3200);
      }
      render();
      return;
    }

    // 设为主宅
    const primaryBtn = e.target.closest('[data-re-set-primary]');
    if (primaryBtn) {
      e.stopPropagation();
      const pid = primaryBtn.dataset.reSetPrimary;
      const res = realEstateSystem?.setPrimaryProperty
        ? realEstateSystem.setPrimaryProperty(pid)
        : progressStore?.setPrimaryProperty?.(pid);
      if (res?.ok) {
        selectedPropertyId = pid;
        sound?.playUiClick?.();
        const def = getPropertyDef(pid);
        const msg = `已将「${def?.name || pid}」设为默认主宅，下次登录与一键回家将直达这里`;
        showInlineFeedback('ok', msg, 4200);
        onToast?.(msg, 3200);
      } else if (res?.error) {
        showInlineFeedback('error', res.error, 3600);
        onToast?.(res.error, 2600);
      }
      render();
      return;
    }

    // 一键回家传送
    const tpBtn = e.target.closest('[data-re-tp-home]');
    if (tpBtn) {
      e.stopPropagation();
      const pid = tpBtn.dataset.reTpHome;
      closeHostOrSelf();
      realEstateSystem?.teleportToHome?.(pid);
      return;
    }

    // 选择房产卡片 -> 实时切换左侧 3D 剖面沙盘
    const selectPropCard = e.target.closest('[data-re-select-prop]');
    if (selectPropCard) {
      const pid = selectPropCard.dataset.reSelectProp;
      if (pid && pid !== selectedPropertyId) {
        selectedPropertyId = pid;
        previewThemeOverride = '';
        sound?.playUiClick?.();
        render();
      }
      return;
    }

    // 精装页签选择目标房产
    const decPropBtn = e.target.closest('[data-re-decor-prop]');
    if (decPropBtn) {
      sound?.playUiClick?.();
      selectedPropertyId = decPropBtn.dataset.reDecorProp;
      previewThemeOverride = '';
      render();
      return;
    }

    // 点击主题色板试看效果（不花钱即刻预览 3D 沙盘变色）
    const prevThemeEl = e.target.closest('[data-re-preview-theme]');
    if (prevThemeEl) {
      previewThemeOverride = prevThemeEl.dataset.rePreviewTheme;
      sound?.playUiClick?.();
      render();
      return;
    }

    // 购买 / 应用全屋主题
    const themeBtn = e.target.closest('[data-re-theme]');
    if (themeBtn) {
      const tid = themeBtn.dataset.reTheme;
      const props = getPropsState();
      const ownedProps = isUnlockAll() ? PROPERTIES_CATALOG.map((p) => p.id) : props.owned;
      const targetProp = ownedProps.includes(selectedPropertyId) ? selectedPropertyId : props.primaryId || 'apt_1802';
      const targetDef = getPropertyDef(targetProp);
      const res = progressStore?.buyOrEquipHomeTheme?.(tid, targetProp);
      if (res?.ok) {
        previewThemeOverride = '';
        sound?.playUiClick?.();
        realEstateSystem?.syncFromStore?.();
        const msg = `已为「${targetDef?.shortLabel || targetProp}」应用「${res.theme?.name || tid}」装修主题`;
        showInlineFeedback('ok', msg, 3200);
        onToast?.(msg, 2200);
      } else {
        const errMsg = res?.error || '柳币不足';
        showInlineFeedback('error', errMsg, 3600);
        onToast?.(errMsg, 2200);
      }
      render();
      return;
    }

    // 购买「城市典藏摆件」（LIMITED_DECOR_CATALOG -> 同步全房产 3D 实景陈列）
    const decorBuyBtn = e.target.closest('[data-re-buy-decor]');
    if (decorBuyBtn) {
      const did = decorBuyBtn.dataset.reBuyDecor;
      const item = LIMITED_DECOR_CATALOG.find((x) => x.id === did);
      if (!item) return;
      if (isDecorOwned(did)) {
        const msg = `已典藏「${item.name}」并同步陈列于主宅及全部房产`;
        showInlineFeedback('ok', msg, 2600);
        onToast?.(msg, 2000);
        return;
      }
      const res = progressStore?.buyItem?.(item.id, item.price, 1);
      if (res?.ok) {
        sound?.playUiClick?.();
        realEstateSystem?.syncFromStore?.();
        const msg = `已典藏「${item.name}」并同步陈列于主宅及全部房产`;
        showInlineFeedback('ok', msg, 3600);
        onToast?.(msg, 3000);
      } else {
        const errMsg = res?.error || '柳币不足';
        showInlineFeedback('error', errMsg, 3600);
        onToast?.(errMsg, 2400);
      }
      render();
      return;
    }

    // 全房产生态鱼缸扩容
    const aqBtn = e.target.closest('[data-re-aq]');
    if (aqBtn) {
      const aid = aqBtn.dataset.reAq;
      const res = progressStore?.upgradeAquariumTier?.(aid);
      if (res?.ok) {
        sound?.playUiClick?.();
        realEstateSystem?.syncFromStore?.();
        const msg = `生态鱼缸已升级为「${res.tier?.name || aid}」（全房产同步生效）`;
        showInlineFeedback('ok', msg, 3200);
        onToast?.(msg, 2600);
      } else {
        const errMsg = res?.error || '柳币不足';
        showInlineFeedback('error', errMsg, 3600);
        onToast?.(errMsg, 2200);
      }
      render();
      return;
    }

    // 全房产精装家具购置
    const furnBtn = e.target.closest('[data-re-furn]');
    if (furnBtn) {
      const fid = furnBtn.dataset.reFurn;
      const res = progressStore?.buyHomeFurniture?.(fid);
      if (res?.ok) {
        sound?.playUiClick?.();
        realEstateSystem?.syncFromStore?.();
        const msg = `已购置「${res.furniture?.name || fid}」，已实时摆放入主宅及全部已购房产！`;
        showInlineFeedback('ok', msg, 3200);
        onToast?.(msg, 2600);
      } else {
        const errMsg = res?.error || '柳币不足';
        showInlineFeedback('error', errMsg, 3600);
        onToast?.(errMsg, 2200);
      }
      render();
      return;
    }

    // 派对开关
    if (e.target.closest('[data-re-toggle-party]')) {
      const props = getPropsState();
      const next = !props.openForVisit;
      realEstateSystem?.setPartyOpen?.(next, { propertyId: props.primaryId });
      sound?.playUiClick?.();
      onToast?.(next ? '已开放好友串门派对（最多 16 人）！' : '已关闭串门派对，切换为私密模式', 2400);
      render();
      return;
    }

    // 邀请好友做客
    if (e.target.closest('[data-re-invite-friends]')) {
      const props = getPropsState();
      if (!props.openForVisit) {
        realEstateSystem?.setPartyOpen?.(true, { propertyId: props.primaryId });
      }
      sound?.playUiClick?.();
      if (typeof onOpenFriendsForInvite === 'function') {
        closeHostOrSelf();
        onOpenFriendsForInvite({ propertyId: props.primaryId });
      } else {
        void realEstateSystem?.sendPartyInvite?.({ propertyId: props.primaryId, mode: 'home' });
        onToast?.('已向同城在线好友广播「来我家做客」邀请！', 2600);
      }
      return;
    }

    // 豪华度点赞
    if (e.target.closest('[data-re-self-like]')) {
      const props = getPropsState();
      await realEstateSystem?.sendLuxuryLike?.('', props.primaryId, '');
      await refreshGuestbook(props.primaryId);
      render();
      return;
    }

    // 跳转航拍（委托 P 键航拍流程，不在本面板卖无人机）
    if (e.target.closest('[data-re-goto-photo]')) {
      sound?.playUiClick?.();
      closeHostOrSelf();
      if (typeof onOpenAerialDrone === 'function') {
        onOpenAerialDrone();
      } else {
        aerialDroneSystem?.handlePhotoButton?.();
      }
      return;
    }

    // 撤下照片墙照片
    const delPhotoBtn = e.target.closest('[data-re-del-photo]');
    if (delPhotoBtn) {
      const pid = delPhotoBtn.dataset.reDelPhoto;
      progressStore?.deleteScenicPhoto?.(pid);
      realEstateSystem?.syncFromStore?.();
      sound?.playUiClick?.();
      render();
      return;
    }

    // 领养萌宠
    const petBuyBtn = e.target.closest('[data-re-pet-buy]');
    if (petBuyBtn) {
      e.stopPropagation();
      const pid = petBuyBtn.dataset.rePetBuy;
      selectedPetId = pid;
      const res = progressStore?.buyPet?.(pid);
      if (res?.ok) {
        sound?.playUiClick?.();
        companionPetSystem?.syncFromStore?.();
        studioPreviewInst?.triggerHappy?.();
        const msg = `已领养「${res.pet?.name || pid}」，现已乖巧跟随在你身旁！`;
        showInlineFeedback('ok', msg, 3200);
        onToast?.(msg, 2600);
      } else {
        const errMsg = res?.error || '柳币不足';
        showInlineFeedback('error', errMsg, 3600);
        onToast?.(errMsg, 2200);
      }
      render();
      return;
    }

    // 召唤 / 收回萌宠
    const petEqBtn = e.target.closest('[data-re-pet-equip]');
    if (petEqBtn) {
      e.stopPropagation();
      const pid = petEqBtn.dataset.rePetEquip;
      if (pid) selectedPetId = pid;
      progressStore?.setActivePet?.(pid);
      companionPetSystem?.syncFromStore?.();
      sound?.playUiClick?.();
      if (pid) studioPreviewInst?.triggerHappy?.();
      onToast?.(pid ? '萌宠已出来随行！' : '萌宠已收进随行宠包', 1800);
      render();
      return;
    }

    // 在游戏世界中互动摸摸
    if (e.target.closest('[data-re-pet-pat-world]')) {
      e.stopPropagation();
      closeHostOrSelf();
      companionPetSystem?.interactPet?.();
      return;
    }

    // 选择萌宠卡片 -> 实时切换左侧 3D 手办
    const selectPetCard = e.target.closest('[data-re-select-pet]');
    if (selectPetCard) {
      const pid = selectPetCard.dataset.reSelectPet;
      if (pid && pid !== selectedPetId) {
        selectedPetId = pid;
        sound?.playUiClick?.();
        render();
      }
      return;
    }

    // 购买 / 佩戴萌宠配饰
    const accBtn = e.target.closest('[data-re-pet-acc]');
    if (accBtn) {
      e.stopPropagation();
      const aid = accBtn.dataset.rePetAcc;
      const res = progressStore?.buyOrEquipPetAccessory?.(aid);
      if (res?.ok) {
        previewAccOverride = '';
        sound?.playUiClick?.();
        companionPetSystem?.syncFromStore?.();
        studioPreviewInst?.triggerHappy?.();
        onToast?.(`已为萌宠佩戴「${res.accessory?.name || aid}」`, 2000);
      } else {
        onToast?.(res?.error || '柳币不足', 2200);
      }
      render();
      return;
    }

    // 点击配饰卡试戴到左侧 3D 萌宠手办上
    const prevAccCard = e.target.closest('[data-re-preview-acc]');
    if (prevAccCard) {
      const aid = prevAccCard.dataset.rePreviewAcc;
      previewAccOverride = aid;
      sound?.playUiClick?.();
      render();
    }
  });

  workspaceEl.addEventListener('submit', async (e) => {
    const gbForm = e.target.closest('[data-re-gb-form]');
    if (gbForm) {
      e.preventDefault();
      const input = gbForm.querySelector('[data-re-gb-input]');
      const msg = input?.value?.trim() || '';
      if (!msg) return;
      const props = getPropsState();
      await realEstateSystem?.sendLuxuryLike?.('', props.primaryId, msg);
      if (input) input.value = '';
      await refreshGuestbook(props.primaryId);
      render();
      return;
    }

    const renameForm = e.target.closest('[data-re-pet-rename-form]');
    if (renameForm) {
      e.preventDefault();
      const pid = renameForm.dataset.rePetRenameForm;
      const input = renameForm.querySelector('input');
      const name = input?.value?.trim() || '';
      if (!pid || !name) return;
      progressStore?.renamePet?.(pid, name);
      companionPetSystem?.syncFromStore?.();
      sound?.playUiClick?.();
      onToast?.(`萌宠新昵称「${name}」已生效`, 2000);
      render();
    }
  });

  const onWindowKeyDown = (e) => {
    if (!opened) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      sound?.playUiClick?.();
      close();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onWindowKeyDown, { capture: true });
  }

  const unsubStore =
    typeof progressStore?.onChange === 'function'
      ? progressStore.onChange(() => {
          if (isActiveSurface()) render();
        })
      : null;

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    feedbackState = null;
    unmountEmbedded();
    close();
    unsubStore?.();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onWindowKeyDown, { capture: true });
    }
    root.remove();
  }

  return {
    open,
    close,
    toggle,
    render,
    mountPropertiesInto,
    mountPetsInto,
    unmountEmbedded,
    unmountFromContainer: unmountEmbedded,
    get isOpen() {
      return opened;
    },
    get isEmbedded() {
      return Boolean(embeddedHost);
    },
    dispose,
  };
}
