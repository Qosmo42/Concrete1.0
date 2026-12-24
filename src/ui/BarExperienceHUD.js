/**
 * 萝卜洲 · 巴厘落日俱乐部 2.0 — 俱乐部全景 HUD & DJ 打碟台控制台（BarExperienceHUD.js）
 *
 * 视觉规范：100% 遵循 docs/UI_DESIGN_SPEC.md 与 src/ui/ui-tokens.css（Anime Neo-Pop 轻潮漫画感）
 * - 零系统 Emoji（全部统一 15×15 / 18×18 线性矢量 SVG 图标）
 * - 零遮挡定位：自动动态测量 .lz-mp-nearby / .lz-shuttle-pill / #interact-tip / .lz-mp-ride-bar，
 *   始终浮于所有底部交互条之上 10px，1440×900 与 390×844 零裁切、零重叠！
 * - 四大模块：
 *   1. 底部俱乐部快饮/微醺/热舞/节拍律动胶囊（[R] 一口闷/喝、[G] 干杯、[Z] 放飞热舞、[X] 放下、[E] 起身 + 音乐静音与实时 EQ）
 *   2. 底部非阻塞 Savaya 水晶立方 DJ 打碟控制台（4 曲风切换 + [1] 蓄力炸场 DROP / [2] 喷火冷烟花 / [3] 激光全开 / [4] 气喇叭 / [E] 下台）
 *   3. 顶部全岛「神龙套 · 至尊排面」流金庆典横幅（自动淡出）
 *   4. 100% 醉酒断片「无边泳池火烈鸟醒来」梦幻转场遮罩
 */

import {
  TIPSY_STAGES as CATALOG_TIPSY_STAGES,
  getTipsyStage as getCatalogTipsyStage,
} from '../game/BarCocktailCatalog.js';
import { escapeHtml } from './SafeDom.js';

const DEFAULT_CLUB_TRACKS = Object.freeze([
  Object.freeze({ id: 'sunset_tropical', shortName: '热带落日', name: '巴厘落日 Tropical House', bpm: 118 }),
  Object.freeze({ id: 'savaya_edm', shortName: 'Savaya 电音', name: 'Savaya 主舞台电音', bpm: 128 }),
  Object.freeze({ id: 'midnight_afro', shortName: '深夜 Afro', name: '深夜律动 Afro House', bpm: 122 }),
  Object.freeze({ id: 'cantopop_funk', shortName: '港乐 Funk', name: '复古港乐 Funk Remix', bpm: 115 }),
]);

const DRUNK_UI_THEME = Object.freeze([
  Object.freeze({ label: '清醒', en: 'SOBER', bg: '#e6faf4', ink: '#0c6b58', bar: '#10b981' }),
  Object.freeze({ label: '上头微醺', en: 'TIPSY', bg: '#f7fee0', ink: '#365314', bar: '#84cc16' }),
  Object.freeze({ label: '彻底喝嗨', en: 'WILD', bg: '#fff3e0', ink: '#9a3412', bar: '#f97316' }),
  Object.freeze({ label: '断片边缘', en: 'WASTED', bg: '#ffe4e8', ink: '#9f1239', bar: '#f43f5e' }),
  Object.freeze({ label: '火烈鸟醒酒', en: 'BLACKOUT', bg: '#fdf2f8', ink: '#831843', bar: '#ec4899' }),
]);

export const TIPSY_STAGES = Object.freeze(
  (Array.isArray(CATALOG_TIPSY_STAGES) && CATALOG_TIPSY_STAGES.length >= 5
    ? CATALOG_TIPSY_STAGES
    : [
        { stage: 0, min: 0, max: 24, name: '清醒' },
        { stage: 1, min: 25, max: 54, name: '上头微醺' },
        { stage: 2, min: 55, max: 84, name: '彻底喝嗨' },
        { stage: 3, min: 85, max: 99, name: '断片边缘' },
        { stage: 4, min: 100, max: 100, name: '火烈鸟醒酒' },
      ]
  ).map((st, idx) =>
    Object.freeze({
      ...st,
      ...(DRUNK_UI_THEME[idx] || DRUNK_UI_THEME[0]),
    })
  )
);

export function getTipsyStage(drunkLevel = 0) {
  const lv = Math.max(0, Math.min(100, Number(drunkLevel) || 0));
  if (typeof getCatalogTipsyStage === 'function') {
    const base = getCatalogTipsyStage(lv);
    if (base && TIPSY_STAGES[base.stage]) return TIPSY_STAGES[base.stage];
  }
  if (lv >= 100) return TIPSY_STAGES[4];
  if (lv >= 85) return TIPSY_STAGES[3];
  if (lv >= 55) return TIPSY_STAGES[2];
  if (lv >= 25) return TIPSY_STAGES[1];
  return TIPSY_STAGES[0];
}

const SVG_ICONS = Object.freeze({
  cocktail: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3h12l-6 7-6-7Z"/><path d="M10 10v7"/><path d="M7 17h6"/><path d="M13 3l2-1.5"/></svg>`,
  flame: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.8 2.4c.5 2.4-1.3 3.8-1.3 5.5 0 1 .7 1.7 1.6 1.7 1.2 0 2-1.2 2-2.6 1.8 1.5 2.8 3.6 2.8 5.7a5.9 5.9 0 1 1-11.8 0c0-3.3 2.5-5.7 6.7-10.3Z"/></svg>`,
  toast: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5l4.2 1.2-1.8 5.2-3.4-1L3.5 5Z"/><path d="M16.5 5l-4.2 1.2 1.8 5.2 3.4-1L16.5 5Z"/><path d="M4.2 11l-1.2 4.5M15.8 11l1.2 4.5"/><path d="M10 2v2.2"/></svg>`,
  dance: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="4.2" r="1.7"/><path d="M5.5 8.2L10 7.2l4.5 1.8"/><path d="M10 7.2v4.6l-2.8 4.4M10 11.8l3.2 4.4"/></svg>`,
  drop: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4v8.5"/><path d="M6.8 9.8L10 13l3.2-3.2"/><path d="M4.5 16.2h11"/></svg>`,
  seat: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 10h8"/><path d="M7.5 10l-1 6.5M12.5 10l1 6.5"/><path d="M7 5.5h6v4.5H7z"/></svg>`,
  volumeOn: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5h3.2L10.8 4v12l-4.1-3.5H3.5z"/><path d="M13.8 7.2a4.2 4.2 0 0 1 0 5.6"/><path d="M16 5a7.2 7.2 0 0 1 0 10"/></svg>`,
  volumeOff: `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5h3.2L10.8 4v12l-4.1-3.5H3.5z"/><path d="M14 7.5l4 5M18 7.5l-4 5"/></svg>`,
  crown: `<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 14.5L4.2 6l4 3.8L10 4.5l1.8 5.3 4-3.8 1.7 8.5z"/><path d="M3.2 17h13.6"/></svg>`,
  dj: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11.5v-1a6.5 6.5 0 0 1 13 0v1"/><rect x="2.5" y="10.5" width="3" height="5.5" rx="1.2"/><rect x="14.5" y="10.5" width="3" height="5.5" rx="1.2"/></svg>`,
  bolt: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.5L4.5 11h5l-.8 6.5 6.8-8.5h-5z"/></svg>`,
  laser: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v14M3 10h14M5 5l10 10M15 5L5 15"/></svg>`,
  horn: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5v-3l9.5-3.5v10L3 11.5z"/><path d="M15.2 7.5a3.5 3.5 0 0 1 0 5"/><path d="M5.5 12.2l1.2 3.8"/></svg>`,
  exit: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 6.5L16 10l-3.5 3.5"/><path d="M8 10h8"/><path d="M10 4.5H5.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H10"/></svg>`,
});

const STYLE_ID = 'lz-bar-experience-hud-v2-css';

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    /* 1. 温柔落日醉意视觉滤镜（纯 pointer-events:none，不眩晕） */
    .lz-bar-tipsy-vignette {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 18;
      opacity: 0;
      transition: opacity 0.55s ease;
      background:
        radial-gradient(ellipse 75% 68% at 50% 50%, transparent 50%, rgba(255, 162, 82, 0.36) 84%, rgba(244, 63, 94, 0.52) 100%);
    }
    .lz-bar-tipsy-vignette.is-dreamy {
      animation: lz-bar-tipsy-breathe 4.6s ease-in-out infinite;
    }
    @keyframes lz-bar-tipsy-breathe {
      0%, 100% { filter: saturate(1.08); }
      50% { filter: saturate(1.26); }
    }

    /* 2. 全岛神龙套至尊排面庆典横幅（顶部居中，自动淡出，绝不遮挡 HUD 主操作） */
    .lz-bar-shenlong-banner {
      position: fixed;
      top: 72px;
      left: 50%;
      transform: translateX(-50%) translateY(-16px) scale(0.96);
      z-index: 44;
      display: flex;
      align-items: center;
      gap: 12px;
      max-width: min(620px, calc(100vw - 24px));
      padding: 10px 18px;
      border-radius: 18px;
      background: linear-gradient(135deg, #181c24 0%, #262118 58%, #3b2d12 100%);
      color: #fff8e6;
      border: 2.5px solid #f59e0b;
      box-shadow: 0 12px 32px rgba(20, 24, 31, 0.42), 4px 4px 0 #14181f;
      pointer-events: none;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.2, 0.85, 0.25, 1), visibility 0.28s;
      font-family: var(--font-ui, "DM Sans", "PingFang SC", "Noto Sans SC", sans-serif);
    }
    .lz-bar-shenlong-banner.is-show {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0) scale(1);
    }
    .lz-bar-shenlong-crest {
      width: 38px;
      height: 38px;
      flex: 0 0 auto;
      border-radius: 12px;
      background: linear-gradient(135deg, #fde047, #f59e0b);
      color: #14181f;
      border: 2px solid #14181f;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 2px 2px 0 #14181f;
    }
    .lz-bar-shenlong-copy {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .lz-bar-shenlong-kicker {
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #fcd34d;
    }
    .lz-bar-shenlong-title {
      font-size: 14px;
      font-weight: 900;
      line-height: 1.25;
      color: #ffffff;
    }
    .lz-bar-shenlong-sub {
      font-size: 11.5px;
      font-weight: 700;
      color: #fde68a;
    }

    /* 3. 100% 醉酒断片「无边泳池火烈鸟醒来」梦幻转场 */
    .lz-bar-blackout-overlay {
      position: fixed;
      inset: 0;
      z-index: 95;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background: radial-gradient(circle at 50% 45%, rgba(255, 122, 152, 0.92), rgba(24, 18, 34, 0.97));
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.65s ease, visibility 0.65s ease;
      font-family: var(--font-ui, "DM Sans", "PingFang SC", "Noto Sans SC", sans-serif);
    }
    .lz-bar-blackout-overlay.is-active {
      opacity: 1;
      visibility: visible;
    }
    .lz-bar-blackout-card {
      max-width: 420px;
      padding: 20px 26px;
      border-radius: 22px;
      background: rgba(255, 250, 244, 0.96);
      color: #14181f;
      border: 2.5px solid #14181f;
      box-shadow: 6px 6px 0 #14181f;
      text-align: center;
    }
    .lz-bar-blackout-tag {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      background: #ffe4e8;
      color: #9f1239;
      border: 1.5px solid #14181f;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.06em;
      margin-bottom: 8px;
    }
    .lz-bar-blackout-title {
      font-size: 20px;
      font-weight: 900;
      line-height: 1.25;
      margin-bottom: 6px;
    }
    .lz-bar-blackout-sub {
      font-size: 13px;
      font-weight: 700;
      color: #475569;
    }

    /* 4. 底部居中主容器（自动避让 .lz-mp-nearby / .lz-shuttle-pill / #interact-tip / .lz-mp-ride-bar） */
    .lz-bar-hud-stack {
      position: fixed;
      bottom: var(--lz-bar-bottom, 64px);
      left: 50%;
      transform: translateX(-50%);
      z-index: var(--lz-z-race-hud, 36);
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      width: min(610px, calc(100vw - 20px));
      max-width: calc(100vw - 20px);
      box-sizing: border-box;
      pointer-events: none;
      user-select: none;
      transition: bottom 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
      font-family: var(--font-ui, "DM Sans", "PingFang SC", "Noto Sans SC", sans-serif);
    }
    .lz-bar-hud-stack.is-visible {
      display: flex;
    }
    .lz-bar-hud-stack.is-above-nearby {
      --lz-bar-bottom: 128px;
    }
    .lz-bar-hud-stack.is-above-shuttle {
      --lz-bar-bottom: 158px;
    }
    .lz-bar-hud-stack.is-above-both {
      --lz-bar-bottom: 204px;
    }

    /* 干杯成功金光轻提示条 */
    .lz-bar-cheers-banner {
      display: none;
      align-items: center;
      gap: 7px;
      padding: 5px 14px;
      border-radius: 999px;
      background: #fff8e6;
      color: #14181f;
      border: 2px solid #14181f;
      box-shadow: 3px 3px 0 #f59e0b;
      font-size: 12px;
      font-weight: 900;
    }
    .lz-bar-cheers-banner.is-show {
      display: inline-flex;
    }

    /* 实时 5 柱音乐节拍 EQ（纯 transform scaleY，0 布局回流） */
    .lz-bar-eq {
      display: inline-flex;
      align-items: flex-end;
      gap: 2.5px;
      height: 15px;
      padding: 0 2px;
    }
    .lz-bar-eq-bar {
      width: 3px;
      height: 14px;
      border-radius: 2px;
      background: #0d9488;
      transform-origin: bottom center;
      transform: scaleY(0.26);
      transition: transform 0.06s linear, background-color 0.12s ease;
    }
    .lz-bar-eq.is-dropping .lz-bar-eq-bar {
      background: #f43f5e;
    }
    .lz-bar-eq.is-muted .lz-bar-eq-bar {
      background: #94a3b8;
      transform: scaleY(0.18) !important;
    }

    /* 5. 底部俱乐部主胶囊（快饮/火焰一口闷 + 醉酒仪 + 热舞 + 节拍/静音） */
    .lz-bar-pill {
      pointer-events: auto;
      display: none;
      flex-direction: column;
      gap: 7px;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      padding: 9px 13px;
      border-radius: 20px;
      background: rgba(255, 255, 255, 0.94);
      color: #14181f;
      border: 2px solid #14181f;
      box-shadow: 4px 4px 0 #14181f;
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    }
    .lz-bar-pill.is-show {
      display: flex;
    }
    .lz-bar-pill-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .lz-bar-drink-head {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .lz-bar-drink-icon {
      width: 28px;
      height: 28px;
      flex: 0 0 auto;
      border-radius: 9px;
      background: #ccf73a;
      color: #14181f;
      border: 2px solid #14181f;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .lz-bar-drink-icon.is-flaming {
      background: linear-gradient(135deg, #38bdf8, #fb923c);
      color: #ffffff;
    }
    .lz-bar-drink-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
      gap: 2px;
    }
    .lz-bar-drink-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .lz-bar-drink-name {
      font-size: 13px;
      font-weight: 900;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 190px;
    }
    .lz-bar-tag {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 900;
      border: 1.5px solid #14181f;
      white-space: nowrap;
    }
    .lz-bar-tag-flame {
      background: #fff1e6;
      color: #c2410c;
    }
    .lz-bar-tag-gold {
      background: #fef3c7;
      color: #92400e;
    }
    .lz-bar-sips-row {
      display: flex;
      align-items: center;
      gap: 3.5px;
    }
    .lz-bar-sip-pip {
      width: 15px;
      height: 5px;
      border-radius: 999px;
      background: #e2e8f0;
      border: 1.2px solid #14181f;
      transition: background 0.16s ease;
    }
    .lz-bar-sip-pip.is-full {
      background: #f59e0b;
    }
    .lz-bar-sip-pip.is-flame {
      background: #38bdf8;
    }
    .lz-bar-sip-text {
      font-size: 10.5px;
      font-weight: 800;
      color: #475569;
      margin-left: 3px;
    }

    /* 醉酒仪 + 音乐小胶囊 */
    .lz-bar-right-meters {
      display: flex;
      align-items: center;
      gap: 7px;
      flex: 0 0 auto;
    }
    .lz-bar-drunk-box {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1.5px solid #14181f;
    }
    .lz-bar-drunk-stage {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 900;
      border: 1.5px solid #14181f;
      white-space: nowrap;
    }
    .lz-bar-drunk-track {
      width: 56px;
      height: 7px;
      border-radius: 999px;
      background: #e2e8f0;
      border: 1.2px solid #14181f;
      overflow: hidden;
    }
    .lz-bar-drunk-fill {
      height: 100%;
      width: 0%;
      border-radius: 999px;
      transition: width 0.25s ease, background-color 0.25s ease;
    }
    .lz-bar-drunk-pct {
      font-size: 11px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      min-width: 28px;
      text-align: right;
    }

    .lz-bar-music-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 9px;
      border-radius: 999px;
      background: #ffffff;
      color: #14181f;
      border: 1.8px solid #14181f;
      box-shadow: 2px 2px 0 #14181f;
      font-size: 11px;
      font-weight: 900;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.1s ease;
    }
    .lz-bar-music-btn:hover {
      background: #f1f5f9;
    }
    .lz-bar-music-btn:active {
      transform: translate(1px, 1px);
    }

    /* 底部操作按键排（自动换行，390px 移动端零裁切） */
    .lz-bar-pill-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      max-width: 100%;
      box-sizing: border-box;
    }
    .lz-bar-action-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      max-width: 100%;
    }
    .lz-bar-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 10px;
      border-radius: 999px;
      background: #ffffff;
      color: #14181f;
      border: 1.8px solid #14181f;
      box-shadow: 2px 2px 0 #14181f;
      font-size: 11.5px;
      font-weight: 900;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.1s ease, background 0.12s ease;
    }
    .lz-bar-chip:hover {
      background: #f8fafc;
    }
    .lz-bar-chip:active {
      transform: translate(1px, 1px);
    }
    .lz-bar-chip-primary {
      background: #ccf73a;
    }
    .lz-bar-chip-primary:hover {
      background: #d8ff4f;
    }
    .lz-bar-chip-flame {
      background: linear-gradient(135deg, #38bdf8, #fb923c);
      color: #ffffff;
    }
    .lz-bar-chip-flame:hover {
      filter: brightness(1.06);
    }
    .lz-bar-chip-gold {
      background: #fff3c4;
    }
    .lz-bar-chip-active {
      background: #14181f;
      color: #ccf73a;
    }
    .lz-bar-chip-active:hover {
      background: #1e293b;
    }
    .lz-bar-kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: 5px;
      background: rgba(20, 24, 31, 0.12);
      font-size: 10px;
      font-weight: 900;
      line-height: 1;
    }
    .lz-bar-chip-flame .lz-bar-kbd,
    .lz-bar-chip-active .lz-bar-kbd {
      background: rgba(255, 255, 255, 0.22);
    }
    .lz-bar-seat-mobile {
      display: none;
    }

    /* 6. Savaya 水晶立方非阻塞 DJ 打碟控制台 */
    .lz-bar-dj-deck {
      pointer-events: auto;
      display: none;
      flex-direction: column;
      gap: 8px;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      padding: 11px 14px;
      border-radius: 22px;
      background: rgba(17, 22, 32, 0.94);
      color: #f8fafc;
      border: 2.5px solid #2dd4bf;
      box-shadow: 0 14px 34px rgba(0, 0, 0, 0.44), 4px 4px 0 #14181f;
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
    }
    .lz-bar-dj-deck.is-show {
      display: flex;
    }
    .lz-bar-dj-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .lz-bar-dj-brand {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .lz-bar-dj-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 999px;
      background: #2dd4bf;
      color: #0f172a;
      border: 1.5px solid #0f172a;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.04em;
    }
    .lz-bar-dj-bpm {
      font-size: 11.5px;
      font-weight: 800;
      color: #99f6e4;
      font-variant-numeric: tabular-nums;
    }
    .lz-bar-dj-tracks {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .lz-bar-dj-track-btn {
      flex: 1 1 auto;
      min-width: 92px;
      padding: 6px 10px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border: 1.6px solid rgba(255, 255, 255, 0.22);
      font-size: 11.5px;
      font-weight: 800;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.12s ease;
    }
    .lz-bar-dj-track-btn:hover {
      background: rgba(255, 255, 255, 0.16);
    }
    .lz-bar-dj-track-btn.is-active {
      background: #ccf73a;
      color: #14181f;
      border-color: #14181f;
      box-shadow: 2px 2px 0 #2dd4bf;
    }
    .lz-bar-dj-pads {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 7px;
    }
    .lz-bar-dj-pad {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 8px 6px;
      border-radius: 13px;
      border: 2px solid #0f172a;
      box-shadow: 2px 2px 0 #0f172a;
      font-size: 11.5px;
      font-weight: 900;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.08s ease, filter 0.12s ease;
    }
    .lz-bar-dj-pad:active {
      transform: translate(1px, 1px);
    }
    .lz-bar-dj-pad-drop {
      background: linear-gradient(135deg, #ccf73a, #4ade80);
      color: #14181f;
    }
    .lz-bar-dj-pad-drop.is-live {
      background: linear-gradient(135deg, #fb7185, #f59e0b);
      color: #ffffff;
    }
    .lz-bar-dj-pad-pyro {
      background: linear-gradient(135deg, #fbbf24, #f97316);
      color: #14181f;
    }
    .lz-bar-dj-pad-laser {
      background: linear-gradient(135deg, #38bdf8, #2dd4bf);
      color: #0f172a;
    }
    .lz-bar-dj-pad-horn {
      background: linear-gradient(135deg, #f472b6, #a78bfa);
      color: #ffffff;
    }
    .lz-bar-dj-exit {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      color: #f8fafc;
      border: 1.5px solid rgba(255, 255, 255, 0.35);
      font-size: 11px;
      font-weight: 900;
      cursor: pointer;
    }
    .lz-bar-dj-exit:hover {
      background: rgba(244, 63, 94, 0.28);
      border-color: #fb7185;
    }

    @media (max-width: 640px) {
      .lz-bar-hud-stack {
        bottom: var(--lz-bar-bottom, 108px);
        width: calc(100vw - 18px);
        max-width: calc(100vw - 18px);
      }
      .lz-bar-hud-stack.is-above-nearby {
        --lz-bar-bottom: 174px;
      }
      .lz-bar-hud-stack.is-above-shuttle {
        --lz-bar-bottom: 196px;
      }
      .lz-bar-hud-stack.is-above-both {
        --lz-bar-bottom: 244px;
      }
      .lz-bar-pill {
        padding: 8px 10px;
        border-radius: 16px;
      }
      .lz-bar-drunk-track {
        width: 38px;
      }
      .lz-bar-chip {
        padding: 5px 8px;
        font-size: 11px;
      }
      .lz-bar-seat-desktop {
        display: none;
      }
      .lz-bar-seat-mobile {
        display: inline;
      }
      .lz-bar-dj-pads {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .lz-bar-shenlong-banner {
        top: 64px;
        padding: 8px 12px;
      }
      .lz-bar-shenlong-title {
        font-size: 12.5px;
      }
    }
    body.lz-touch-active .lz-bar-seat-desktop {
      display: none;
    }
    body.lz-touch-active .lz-bar-seat-mobile {
      display: inline;
    }
  `;
  document.head.appendChild(st);
}

function makeEqHtml(extraCls = '') {
  return `<span class="lz-bar-eq ${extraCls}" aria-hidden="true">${[0, 1, 2, 3, 4]
    .map((i) => `<span class="lz-bar-eq-bar" data-eq-idx="${i}"></span>`)
    .join('')}</span>`;
}

export function createBarExperienceHUD({
  onSip,
  onToast,
  onDrop,
  onToggleDance,
  onStandUp,
  onToggleMute,
  onDjSelectTrack,
  onDjFx,
  onDjExit,
  onOpenMenu,
} = {}) {
  if (typeof document === 'undefined') {
    return {
      update() {},
      pulseBeat() {},
      showCheersBanner() {},
      showShenlongBanner() {},
      playBlackoutWakeup(opts) {
        opts?.onPeakTeleport?.();
        opts?.onComplete?.();
      },
      setSuppressed() {},
      dispose() {},
    };
  }

  ensureStyles();

  // 1. 落日醉意暖霞遮罩
  const vignette = document.createElement('div');
  vignette.className = 'lz-bar-tipsy-vignette';
  document.body.appendChild(vignette);

  // 2. 全岛神龙套至尊排面庆典横幅
  const shenlongBanner = document.createElement('div');
  shenlongBanner.className = 'lz-bar-shenlong-banner';
  shenlongBanner.id = 'lz-bar-shenlong-banner';
  shenlongBanner.innerHTML = `
    <span class="lz-bar-shenlong-crest">${SVG_ICONS.crown}</span>
    <div class="lz-bar-shenlong-copy">
      <div class="lz-bar-shenlong-kicker">LUOBOZHOU VIP PARADE · 神龙套排面</div>
      <div class="lz-bar-shenlong-title" data-sl-title></div>
      <div class="lz-bar-shenlong-sub" data-sl-sub>前往香槟塔按 [F] 免费领取流金香槟</div>
    </div>
  `;
  document.body.appendChild(shenlongBanner);
  const slTitleEl = shenlongBanner.querySelector('[data-sl-title]');
  const slSubEl = shenlongBanner.querySelector('[data-sl-sub]');

  // 3. 100% 醉酒断片「无边泳池火烈鸟醒来」转场层
  const blackoutOverlay = document.createElement('div');
  blackoutOverlay.className = 'lz-bar-blackout-overlay';
  blackoutOverlay.id = 'lz-bar-blackout-overlay';
  blackoutOverlay.innerHTML = `
    <div class="lz-bar-blackout-card">
      <div class="lz-bar-blackout-tag">BLACKOUT · 100% 彻底喝嗨</div>
      <div class="lz-bar-blackout-title" data-bo-title>喝断片了... 世界天旋地转</div>
      <div class="lz-bar-blackout-sub" data-bo-sub>迷迷糊糊好像抱着粉色火烈鸟掉进了巴厘无边泳池...</div>
    </div>
  `;
  document.body.appendChild(blackoutOverlay);

  // 4. 底部居中主堆叠区（干杯横幅 + 俱乐部主胶囊 / DJ 打碟控制台）
  const stack = document.createElement('div');
  stack.className = 'lz-bar-hud-stack';
  stack.id = 'lz-bar-experience-hud';
  stack.innerHTML = `
    <div class="lz-bar-cheers-banner" data-cheers-banner>
      ${SVG_ICONS.toast}
      <span data-cheers-text>干杯！</span>
    </div>

    <div class="lz-bar-pill" data-club-pill>
      <div class="lz-bar-pill-top">
        <div class="lz-bar-drink-head">
          <span class="lz-bar-drink-icon" data-drink-icon>${SVG_ICONS.cocktail}</span>
          <div class="lz-bar-drink-meta">
            <div class="lz-bar-drink-title-row">
              <span class="lz-bar-drink-name" data-drink-name>紫荆舞池</span>
              <span class="lz-bar-tag lz-bar-tag-flame" data-flame-tag style="display:none">${SVG_ICONS.flame} 火焰一口闷</span>
              <span class="lz-bar-tag lz-bar-tag-gold" data-gold-tag style="display:none">${SVG_ICONS.crown} 神龙蹭酒</span>
            </div>
            <div class="lz-bar-sips-row" data-sips-row style="display:none"></div>
          </div>
        </div>

        <div class="lz-bar-right-meters">
          <div class="lz-bar-drunk-box" title="醉酒度（满 100% 将断片在无边泳池火烈鸟旁醒来）">
            <span class="lz-bar-drunk-stage" data-drunk-stage>清醒</span>
            <span class="lz-bar-drunk-track"><span class="lz-bar-drunk-fill" data-drunk-fill></span></span>
            <span class="lz-bar-drunk-pct" data-drunk-pct>0%</span>
          </div>
          <button type="button" class="lz-bar-music-btn" data-act="mute" title="开关萝卜洲电音">
            ${makeEqHtml('lz-eq-main')}
            <span data-mute-icon>${SVG_ICONS.volumeOn}</span>
            <span data-track-short>落日电音</span>
          </button>
        </div>
      </div>

      <div class="lz-bar-pill-actions" data-pill-actions>
        <div class="lz-bar-action-group">
          <button type="button" class="lz-bar-chip lz-bar-chip-primary" data-act="sip" style="display:none">
            <span class="lz-bar-kbd">R</span>
            <span data-sip-label>喝一口</span>
          </button>
          <button type="button" class="lz-bar-chip lz-bar-chip-gold" data-act="toast" style="display:none">
            <span class="lz-bar-kbd">G</span>
            <span>干杯</span>
          </button>
          <button type="button" class="lz-bar-chip" data-act="dance">
            <span class="lz-bar-kbd">Z</span>
            <span data-dance-label>放飞热舞</span>
          </button>
          <button type="button" class="lz-bar-chip" data-act="drop" style="display:none">
            <span class="lz-bar-kbd">X</span>
            <span>放下</span>
          </button>
        </div>
        <div class="lz-bar-action-group">
          <button type="button" class="lz-bar-chip" data-act="menu" style="display:none">
            ${SVG_ICONS.cocktail}
            <span>点酒<span class="lz-bar-seat-desktop">/神龙套</span></span>
          </button>
          <button type="button" class="lz-bar-chip" data-act="stand" style="display:none">
            <span class="lz-bar-kbd">E</span>
            <span class="lz-bar-seat-desktop">吧椅 · 起身</span>
            <span class="lz-bar-seat-mobile">起身</span>
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(stack);

  const cheersBanner = stack.querySelector('[data-cheers-banner]');
  const cheersText = stack.querySelector('[data-cheers-text]');
  const clubPill = stack.querySelector('[data-club-pill]');
  const drinkIcon = stack.querySelector('[data-drink-icon]');
  const drinkNameEl = stack.querySelector('[data-drink-name]');
  const flameTagEl = stack.querySelector('[data-flame-tag]');
  const goldTagEl = stack.querySelector('[data-gold-tag]');
  const sipsRowEl = stack.querySelector('[data-sips-row]');
  const drunkStageEl = stack.querySelector('[data-drunk-stage]');
  const drunkFillEl = stack.querySelector('[data-drunk-fill]');
  const drunkPctEl = stack.querySelector('[data-drunk-pct]');
  const muteIconEl = stack.querySelector('[data-mute-icon]');
  const trackShortEl = stack.querySelector('[data-track-short]');
  const sipBtn = stack.querySelector('[data-act="sip"]');
  const sipLabelEl = stack.querySelector('[data-sip-label]');
  const toastBtn = stack.querySelector('[data-act="toast"]');
  const danceBtn = stack.querySelector('[data-act="dance"]');
  const danceLabelEl = stack.querySelector('[data-dance-label]');
  const dropBtn = stack.querySelector('[data-act="drop"]');
  const menuBtn = stack.querySelector('[data-act="menu"]');
  const standBtn = stack.querySelector('[data-act="stand"]');
  const eqWrappers = Array.from(stack.querySelectorAll('.lz-bar-eq'));
  const eqBars = Array.from(stack.querySelectorAll('.lz-bar-eq-bar'));

  let suppressed = false;
  let visibleFlag = false;
  let cheersTimer = null;
  let shenlongTimer = null;
  let clearanceTimer = null;
  let blackoutTimers = [];
  let renderedTracksKey = '';
  let lastState = null;

  function isElVisible(el) {
    if (!el || el.hidden || el.hasAttribute('hidden')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  function syncBottomClearance() {
    if (!visibleFlag) return;
    const vh = window.innerHeight || 900;
    const touch = document.body.classList.contains('lz-touch-active');
    const isMobile = (window.innerWidth || 1280) <= 640;
    const nearbyEl = document.querySelector('.lz-mp-nearby');
    const shuttleEl = document.querySelector('.lz-shuttle-pill');
    const tipEl = document.getElementById('interact-tip');
    const rideBarEl = document.querySelector('.lz-mp-ride-bar');

    const nearbyOpen = isElVisible(nearbyEl);
    const shuttleOpen = Boolean(shuttleEl && shuttleEl.classList.contains('is-open') && isElVisible(shuttleEl));
    stack.classList.toggle('is-above-nearby', nearbyOpen && !shuttleOpen);
    stack.classList.toggle('is-above-shuttle', shuttleOpen && !nearbyOpen);
    stack.classList.toggle('is-above-both', nearbyOpen && shuttleOpen);

    let minBottom = isMobile ? 108 : 64;
    if (nearbyOpen && shuttleOpen) minBottom = isMobile ? 244 : 204;
    else if (shuttleOpen) minBottom = isMobile ? 196 : 158;
    else if (nearbyOpen) minBottom = isMobile ? 174 : 128;

    // 触屏夜场操作位于两手拇指之间。只为底边的好友条和乘车条让位。
    if (touch) minBottom = 10;
    const obstacles = touch ? [nearbyEl, rideBarEl] : [nearbyEl, shuttleEl, tipEl, rideBarEl];
    for (let i = 0; i < obstacles.length; i++) {
      const el = obstacles[i];
      if (!isElVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      // 仅避让位于屏幕下半部的底部居中条
      if (rect.top > vh * 0.45 && rect.bottom <= vh + 20) {
        const needed = Math.ceil(vh - rect.top + 10);
        if (needed > minBottom && needed < vh * 0.56) {
          minBottom = needed;
        }
      }
    }
    stack.style.setProperty('--lz-bar-bottom', `${minBottom}px`);
  }

  function startClearanceMonitor() {
    if (clearanceTimer !== null) return;
    clearanceTimer = window.setInterval(syncBottomClearance, 220);
  }

  function stopClearanceMonitor() {
    if (clearanceTimer !== null) {
      window.clearInterval(clearanceTimer);
      clearanceTimer = null;
    }
  }

  function renderTrackButtons(tracks, activeTrackId) {
    const list = Array.isArray(tracks) && tracks.length ? tracks : DEFAULT_CLUB_TRACKS;
    const key = list.map((t) => `${t.id}:${t.shortName || t.name}`).join('|');
    if (key !== renderedTracksKey) {
      renderedTracksKey = key;
      djTracksEl.innerHTML = list
        .map(
          (t) =>
            `<button type="button" class="lz-bar-dj-track-btn" data-track-id="${escapeHtml(t.id)}">${escapeHtml(
              t.shortName || t.name || t.id
            )} · ${Number(t.bpm) || 120}</button>`
        )
        .join('');
    }
    const btns = djTracksEl.querySelectorAll('.lz-bar-dj-track-btn');
    for (let i = 0; i < btns.length; i++) {
      const b = btns[i];
      b.classList.toggle('is-active', b.getAttribute('data-track-id') === activeTrackId);
    }
  }

  stack.addEventListener('click', (ev) => {
    const trackBtn = ev.target?.closest?.('[data-track-id]');
    if (trackBtn) {
      ev.stopPropagation();
      const tid = trackBtn.getAttribute('data-track-id');
      if (tid) onDjSelectTrack?.(tid);
      return;
    }
    const fxBtn = ev.target?.closest?.('[data-dj-fx]');
    if (fxBtn) {
      ev.stopPropagation();
      const fx = fxBtn.getAttribute('data-dj-fx');
      if (fx) onDjFx?.(fx);
      return;
    }
    const actBtn = ev.target?.closest?.('[data-act]');
    if (!actBtn) return;
    ev.stopPropagation();
    const act = actBtn.getAttribute('data-act');
    if (act === 'sip') onSip?.();
    else if (act === 'toast') onToast?.();
    else if (act === 'drop') onDrop?.();
    else if (act === 'dance') onToggleDance?.();
    else if (act === 'stand') onStandUp?.();
    else if (act === 'mute') onToggleMute?.();
    else if (act === 'dj-exit') onDjExit?.();
    else if (act === 'menu') onOpenMenu?.();
  });

  function update(state = {}) {
    lastState = state;
    const drunk = Math.max(0, Math.min(100, Number(state.drunkLevel ?? state.tipsyLevel) || 0));
    const stage = getTipsyStage(drunk);
    const held = state.heldDrink || null;
    const sipsLeft = Math.max(0, Math.floor(Number(state.sipsLeft) || 0));
    const sipsMax = Math.max(1, Math.floor(Number(state.sipsMax ?? held?.sips) || 3));
    const djActive = Boolean(state.djActive);
    const isSeated = Boolean(state.isSeated);
    const clubDance = Boolean(state.clubDanceActive);
    const onIsland = Boolean(state.onIsland);
    const muted = Boolean(state.musicMuted);
    const tracks = Array.isArray(state.tracks) && state.tracks.length ? state.tracks : DEFAULT_CLUB_TRACKS;
    const activeTrackId = String(state.trackId || tracks[0].id);
    const activeTrack = tracks.find((t) => t.id === activeTrackId) || tracks[0];

    // 暖霞滤镜随醉酒度自然过渡（25% 起淡入，不遮视线）
    const vigOpacity = drunk >= 25 ? Math.min(0.68, ((drunk - 20) / 80) * 0.68) : 0;
    vignette.style.opacity = suppressed ? '0' : vigOpacity.toFixed(3);
    vignette.classList.toggle('is-dreamy', drunk >= 55 && !suppressed);

    // 当 ClubDjSimulatorHUD（双碟打碟模拟器）激活时，完整让位隐藏底部酒水胶囊，确保 0 重叠！
    const shouldShow = !suppressed && !djActive && (Boolean(held) || drunk >= 1 || isSeated || clubDance || onIsland);
    visibleFlag = shouldShow;
    stack.classList.toggle('is-visible', shouldShow);
    if (shouldShow) {
      startClearanceMonitor();
    } else {
      stopClearanceMonitor();
      return;
    }

    // 同步静音图标与 EQ 静音态
    const volSvg = muted ? SVG_ICONS.volumeOff : SVG_ICONS.volumeOn;
    muteIconEl.innerHTML = volSvg;
    muteIconEl.parentElement.setAttribute('aria-label', muted ? '开启夜场音乐' : '静音夜场音乐');
    for (let i = 0; i < eqWrappers.length; i++) {
      eqWrappers[i].classList.toggle('is-muted', muted);
    }

    clubPill.classList.add('is-show');
    clubPill.classList.toggle('has-drink', Boolean(held));
    clubPill.classList.toggle('is-tipsy', drunk >= 1);

    // 更新持酒区 / 岛上默认态
    const isFlaming = Boolean(held?.isFlaming);
    const isGoldFlute = Boolean(held?.id === 'shenlong_gold_flute');
    drinkIcon.classList.toggle('is-flaming', isFlaming);
    drinkIcon.innerHTML = isFlaming ? SVG_ICONS.flame : isGoldFlute ? SVG_ICONS.crown : SVG_ICONS.cocktail;
    flameTagEl.style.display = isFlaming ? 'inline-flex' : 'none';
    goldTagEl.style.display = isGoldFlute ? 'inline-flex' : 'none';

    if (held) {
      drinkNameEl.textContent = held.name || '特调快饮';
      sipsRowEl.style.display = 'flex';
      const pips = [];
      for (let i = 0; i < sipsMax; i++) {
        const full = i < sipsLeft;
        pips.push(`<span class="lz-bar-sip-pip ${full ? (isFlaming ? 'is-flame' : 'is-full') : ''}"></span>`);
      }
      const sipHint = isFlaming || sipsMax === 1 ? '一口闷' : `${sipsLeft}/${sipsMax} 口`;
      sipsRowEl.innerHTML = `${pips.join('')}<span class="lz-bar-sip-text">${sipHint}</span>`;
    } else {
      const liveDj = state.liveDjNick ? `DJ ${state.liveDjNick}` : '紫荆舞池';
      drinkNameEl.textContent = isSeated ? '360° 落日吧台 · 已落座' : liveDj;
      sipsRowEl.style.display = 'none';
    }

    // 醉酒仪
    drunkStageEl.textContent = stage.name || stage.label || '清醒';
    drunkStageEl.style.background = stage.bg || '#e6faf4';
    drunkStageEl.style.color = stage.ink || '#0c6b58';
    drunkFillEl.style.width = `${Math.round(drunk)}%`;
    drunkFillEl.style.backgroundColor = stage.bar || '#10b981';
    drunkPctEl.textContent = `${Math.round(drunk)}%`;

    trackShortEl.textContent = muted
      ? '已静音'
      : activeTrack?.shortTitle || activeTrack?.shortName || activeTrack?.title || '落日电音';

    // 动作按钮可见性
    const hasDrink = Boolean(held && sipsLeft > 0);
    sipBtn.style.display = hasDrink ? 'inline-flex' : 'none';
    sipBtn.className = `lz-bar-chip ${isFlaming ? 'lz-bar-chip-flame' : 'lz-bar-chip-primary'}`;
    sipLabelEl.textContent = isFlaming ? '火焰一口闷' : sipsMax === 1 ? '一口秒醒' : '喝一口';

    toastBtn.style.display = hasDrink ? 'inline-flex' : 'none';
    dropBtn.style.display = held ? 'inline-flex' : 'none';

    danceBtn.classList.toggle('lz-bar-chip-active', clubDance);
    danceLabelEl.textContent = clubDance ? '热舞中' : document.body.classList.contains('lz-touch-active') ? '热舞' : '放飞热舞';

    menuBtn.style.display = !held && (isSeated || onIsland) ? 'inline-flex' : 'none';
    standBtn.style.display = isSeated ? 'inline-flex' : 'none';

    syncBottomClearance();
  }

  function pulseBeat(beatState) {
    if (!visibleFlag || suppressed || !beatState) return;
    const kick = Math.max(0, Math.min(1, Number(beatState.kickPulse) || 0));
    const drop = Math.max(0, Math.min(1, Number(beatState.dropIntensity) || 0));
    const phase = Number(beatState.beatPhase) || 0;
    const isDropping = Boolean(beatState.isDropping || drop > 0.35);
    for (let i = 0; i < eqWrappers.length; i++) {
      eqWrappers[i].classList.toggle('is-dropping', isDropping);
    }
    for (let i = 0; i < eqBars.length; i++) {
      const idx = i % 5;
      const wave = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2 + idx * 1.15);
      const h = Math.max(0.18, Math.min(1, 0.22 + kick * 0.58 + wave * (0.22 + drop * 0.28)));
      eqBars[i].style.transform = `scaleY(${h.toFixed(3)})`;
    }
  }

  function showCheersBanner(text, ms = 2600) {
    if (!text) return;
    cheersText.textContent = String(text);
    cheersBanner.classList.add('is-show');
    if (cheersTimer) window.clearTimeout(cheersTimer);
    cheersTimer = window.setTimeout(() => {
      cheersBanner.classList.remove('is-show');
      cheersTimer = null;
    }, Math.max(900, Number(ms) || 2600));
  }

  function showShenlongBanner({ hostNick = '龙城大老板', packageName = '至尊神龙套', bottleCount = 36, durationMs = 7500 } = {}) {
    slTitleEl.textContent = `${hostNick} 豪掷「${packageName}」（${bottleCount} 瓶）！全场灯光聚焦！`;
    slSubEl.textContent = '神龙巡游车队正驶入舞池 · 前往香槟塔按 [F] 免费领取流金香槟';
    shenlongBanner.classList.add('is-show');
    if (shenlongTimer) window.clearTimeout(shenlongTimer);
    shenlongTimer = window.setTimeout(() => {
      shenlongBanner.classList.remove('is-show');
      shenlongTimer = null;
    }, Math.max(2500, Number(durationMs) || 7500));
  }

  function playBlackoutWakeup({ onPeakTeleport, onComplete } = {}) {
    for (let i = 0; i < blackoutTimers.length; i++) window.clearTimeout(blackoutTimers[i]);
    blackoutTimers = [];
    blackoutOverlay.classList.add('is-active');
    blackoutTimers.push(
      window.setTimeout(() => {
        try {
          onPeakTeleport?.();
        } catch (err) {
          console.warn('[BarExperienceHUD] blackout teleport error:', err);
        }
      }, 950)
    );
    blackoutTimers.push(
      window.setTimeout(() => {
        blackoutOverlay.classList.remove('is-active');
        try {
          onComplete?.();
        } catch (err) {
          console.warn('[BarExperienceHUD] blackout complete error:', err);
        }
      }, 2200)
    );
  }

  function setSuppressed(hidden) {
    suppressed = Boolean(hidden);
    if (lastState) update(lastState);
    else if (suppressed) {
      stack.classList.remove('is-visible');
      vignette.style.opacity = '0';
      stopClearanceMonitor();
    }
  }

  function dispose() {
    stopClearanceMonitor();
    if (cheersTimer) window.clearTimeout(cheersTimer);
    if (shenlongTimer) window.clearTimeout(shenlongTimer);
    for (let i = 0; i < blackoutTimers.length; i++) window.clearTimeout(blackoutTimers[i]);
    blackoutTimers = [];
    vignette.remove();
    shenlongBanner.remove();
    blackoutOverlay.remove();
    stack.remove();
  }

  return {
    update,
    pulseBeat,
    showCheersBanner,
    showShenlongBanner,
    playBlackoutWakeup,
    setSuppressed,
    dispose,
  };
}
