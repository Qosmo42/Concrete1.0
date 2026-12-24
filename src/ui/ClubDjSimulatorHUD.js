/**
 * 萝卜洲 · 巴厘落日俱乐部 2.1 — Pioneer CDJ-3000 × DJM-A9 实景双碟打碟模拟器（ClubDjSimulatorHUD.js）
 *
 * - 真正可交互的专业双碟打碟控制台，底部贴边悬浮，完整保留上半屏实时观赏 3D DJ 化身、12 道激光、6 座喷火冷烟花与 24 位热舞人群！
 * - 核心硬件组件：
 *   1) 顶部 60FPS 双碟叠层滚动彩色波形示波器（Deck A 青蓝 + Deck B 珊瑚红 + 节拍栅格 + Loop 括弧 + 居中红游标）+ 现场热度仪（Crowd Hype 0-100%）
 *   2) 左右双碟机（DECK A / DECK B）：6 曲目快速选歌、可拖拽搓碟的 2D 金属纹理黑胶转盘（实时旋转+LED 光圈+真实搓碟音效）、
 *      PLAY/PAUSE、CUE、一键 SYNC 对拍、±12% 变速滑块、Loop Roll（1/2 | 1 | 2 | 4 | OFF）
 *   3) 中央 DJM-A9 混音台：双通道 3 段旋转 Kill EQ 旋钮（HI/MID/LO，竖拖微调+双击归零）、发光 Color Filter（LPF <-> HPF）、
 *      双 8 段实时跳动 LED VU 电平表 + 通道音量推子、恒功率水平 Crossfader、4 主效果器（ECHO/STUTTER/REVERB/RISER）与 8 枚 RGB 发光采样垫（[1]-[8]）
 * - 支持桌面 1440×900 完整三栏工作台、一键「精简观演」折叠模式，以及移动端 390×844 四页签触控打碟模式（0 横向溢出，0 系统 Emoji）！
 */

import {
  CLUB_MUSIC_TRACKS,
  DJ_SAMPLER_PADS,
  DJ_FX_MODES,
} from '../game/BarCocktailCatalog.js';

const STYLE_ID = 'lz-club-dj-simulator-hud-css-v1';
const LOOP_OPTIONS = Object.freeze([
  { beats: 0.5, label: '1/2' },
  { beats: 1, label: '1' },
  { beats: 2, label: '2' },
  { beats: 4, label: '4' },
  { beats: 0, label: 'OFF' },
]);

const SVG = Object.freeze({
  disc: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="2.2"/></svg>`,
  play: `<svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor"><path d="M6 4.2l10.2 5.8L6 15.8V4.2Z"/></svg>`,
  pause: `<svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor"><rect x="5" y="4.2" width="3.6" height="11.6" rx="1"/><rect x="11.4" y="4.2" width="3.6" height="11.6" rx="1"/></svg>`,
  volOn: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l4-3.5v11L7 12H4V8Z"/><path d="M14 7.5a3.8 3.8 0 0 1 0 5"/><path d="M16.2 5.5a6.6 6.6 0 0 1 0 9"/></svg>`,
  volOff: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l4-3.5v11L7 12H4V8Z"/><path d="M14 8l4 4M18 8l-4 4"/></svg>`,
  collapse: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l5 5 5-5"/></svg>`,
  expand: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5-5 5 5"/></svg>`,
  exit: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 6.5L16 10l-3.5 3.5"/><path d="M8 10h8"/><path d="M10 4.5H5.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H10"/></svg>`,
  flame: `<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.6c1.8 2.4 4.3 4.6 4.3 8.1a4.8 4.8 0 1 1-9.6 0c0-1.9.8-3.6 2-4.9.3 1.4 1.1 2.2 2 2.4-.4-1.8.2-3.9 1.3-5.6Z"/></svg>`,
});

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .lz-djsim-root {
      position: fixed;
      left: 50%;
      bottom: 10px;
      transform: translateX(-50%);
      z-index: var(--lz-z-modal, 56);
      width: min(1168px, calc(100vw - 20px));
      display: none;
      flex-direction: column;
      background: linear-gradient(180deg, #1a202c 0%, #10141c 100%);
      color: #f4f7fb;
      border: 2.5px solid #0b0e14;
      border-radius: 18px;
      box-shadow: 0 14px 36px rgba(5, 8, 15, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.10) inset;
      font-family: var(--font-ui, "DM Sans", "PingFang SC", "Noto Sans SC", sans-serif);
      user-select: none;
      overflow: hidden;
      pointer-events: auto;
    }
    .lz-djsim-root.is-open {
      display: flex;
    }

    /* 顶部双波形遥测与现场热度横幅 */
    .lz-djsim-top {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      padding: 8px 12px;
      background: linear-gradient(180deg, #222938 0%, #161b26 100%);
      border-bottom: 1.5px solid rgba(255, 255, 255, 0.10);
    }
    .lz-djsim-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .lz-djsim-brand-ico {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: var(--lz-lime, #ccf73a);
      color: #14181f;
      border: 2px solid #0b0e14;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lz-djsim-brand-txt {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .lz-djsim-title {
      font-size: 12.5px;
      font-weight: 900;
      letter-spacing: 0.04em;
      color: #ffffff;
      white-space: nowrap;
    }
    .lz-djsim-meta-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10.5px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      color: #94a3b8;
    }
    .lz-djsim-bpm-pill {
      padding: 1px 6px;
      border-radius: 5px;
      background: #0d1118;
      border: 1px solid rgba(56, 242, 255, 0.45);
      color: #38f2ff;
      font-weight: 900;
    }
    .lz-djsim-hype-wrap {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: #ffd859;
    }
    .lz-djsim-hype-bar {
      display: inline-block;
      width: 68px;
      height: 7px;
      border-radius: 999px;
      background: #0d1118;
      border: 1px solid rgba(255, 255, 255, 0.16);
      overflow: hidden;
    }
    .lz-djsim-hype-fill {
      display: block;
      height: 100%;
      width: 38%;
      background: linear-gradient(90deg, #38f2ff 0%, #ccf73a 55%, #ff6b6b 100%);
      transition: width 0.12s linear;
    }

    /* 双碟叠层 60FPS 滚动波形画布 */
    .lz-djsim-wave-box {
      position: relative;
      height: 54px;
      border-radius: 9px;
      background: #090d14;
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      overflow: hidden;
    }
    .lz-djsim-wave-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
    .lz-djsim-wave-tag {
      position: absolute;
      left: 6px;
      font-size: 9px;
      font-weight: 900;
      letter-spacing: 0.05em;
      pointer-events: none;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
    }
    .lz-djsim-wave-tag.is-a { top: 3px; color: #38f2ff; }
    .lz-djsim-wave-tag.is-b { bottom: 3px; color: #ff7b7b; }

    .lz-djsim-top-acts {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .lz-djsim-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      background: #232b3b;
      color: #f4f7fb;
      font: 900 11.5px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.09s ease, background 0.12s ease, border-color 0.12s ease;
    }
    .lz-djsim-btn:hover { background: #2d374b; border-color: rgba(255, 255, 255, 0.34); }
    .lz-djsim-btn:active { transform: translateY(1px); }
    .lz-djsim-btn.is-lime { background: var(--lz-lime, #ccf73a); color: #14181f; border-color: #0b0e14; }
    .lz-djsim-btn.is-cyan { background: #103344; color: #38f2ff; border-color: #38f2ff; }
    .lz-djsim-btn.is-coral { background: #3e1923; color: #ff7b7b; border-color: #ff6b6b; }
    .lz-djsim-btn.is-active-lime { background: var(--lz-lime, #ccf73a); color: #14181f; border-color: #ccf73a; box-shadow: 0 0 10px rgba(204, 247, 58, 0.45); }
    .lz-djsim-btn.is-danger { background: #3c1722; color: #ff8599; border-color: #ff4d6d; }
    .lz-djsim-kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 15px;
      height: 15px;
      padding: 0 3px;
      border-radius: 3px;
      background: rgba(0, 0, 0, 0.55);
      color: #e2e8f0;
      font: 900 9.5px/1 var(--font-mono, monospace);
    }
    .lz-djsim-btn.is-lime .lz-djsim-kbd,
    .lz-djsim-btn.is-active-lime .lz-djsim-kbd {
      background: #14181f;
      color: #ccf73a;
    }

    /* 精简观演条（仅折叠时显示） */
    .lz-djsim-compact-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      background: #121722;
    }
    .lz-djsim-root.is-compact .lz-djsim-compact-bar { display: flex; }
    .lz-djsim-root.is-compact .lz-djsim-chassis,
    .lz-djsim-root.is-compact .lz-djsim-mob-tabs { display: none !important; }

    /* 移动端四页签导航（桌面隐藏） */
    .lz-djsim-mob-tabs {
      display: none;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 4px;
      padding: 6px 8px 0;
      background: #111620;
    }
    .lz-djsim-mob-tab {
      padding: 6px 4px;
      border-radius: 7px 7px 0 0;
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      border-bottom: none;
      background: #1a2130;
      color: #94a3b8;
      font: 900 11px/1 var(--font-ui, sans-serif);
      cursor: pointer;
    }
    .lz-djsim-mob-tab.is-active {
      background: #242d40;
      color: var(--lz-lime, #ccf73a);
      border-color: rgba(204, 247, 58, 0.45);
    }

    /* 专业三栏硬件机箱（DECK A | DJM-A9 MIXER | DECK B） */
    .lz-djsim-chassis {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(350px, 1.18fr) minmax(0, 1fr);
      gap: 8px;
      padding: 9px 10px 10px;
      background: radial-gradient(ellipse 90% 100% at 50% 0%, #1c2332 0%, #0f131b 100%);
    }

    .lz-djsim-deck {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 8px 9px;
      border-radius: 12px;
      background: linear-gradient(180deg, #1b2230 0%, #131822 100%);
      border: 1.5px solid rgba(255, 255, 255, 0.12);
      min-width: 0;
    }
    .lz-djsim-deck.is-a { border-top: 2.5px solid #38f2ff; }
    .lz-djsim-deck.is-b { border-top: 2.5px solid #ff6b6b; }

    .lz-djsim-deck-head {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .lz-djsim-deck-tag {
      padding: 3px 7px;
      border-radius: 6px;
      font-size: 10.5px;
      font-weight: 900;
      letter-spacing: 0.05em;
      flex-shrink: 0;
    }
    .lz-djsim-deck.is-a .lz-djsim-deck-tag { background: #38f2ff; color: #0c131c; }
    .lz-djsim-deck.is-b .lz-djsim-deck-tag { background: #ff6b6b; color: #0c131c; }

    .lz-djsim-track-sel {
      flex: 1 1 auto;
      min-width: 0;
      height: 26px;
      padding: 0 7px;
      border-radius: 6px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      background: #0d121a;
      color: #ffffff;
      font: 800 11.5px/1 var(--font-ui, sans-serif);
      cursor: pointer;
    }
    .lz-djsim-deck-bpm {
      font-size: 11px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      color: #cbd5e1;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* 黑胶转盘 + 竖向变速滑块区 */
    .lz-djsim-platter-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .lz-djsim-jog-wrap {
      position: relative;
      width: 118px;
      height: 118px;
      margin: 0 auto;
      flex-shrink: 0;
      touch-action: none;
      cursor: grab;
    }
    .lz-djsim-jog-wrap:active { cursor: grabbing; }
    .lz-djsim-jog-canvas {
      display: block;
      width: 118px;
      height: 118px;
    }
    .lz-djsim-jog-hint {
      position: absolute;
      left: 50%;
      bottom: -2px;
      transform: translateX(-50%);
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(11, 14, 20, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.18);
      font-size: 9px;
      font-weight: 800;
      color: #cbd5e1;
      white-space: nowrap;
      pointer-events: none;
    }

    .lz-djsim-tempo-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      width: 50px;
      flex-shrink: 0;
    }
    .lz-djsim-tempo-lbl {
      font-size: 9.5px;
      font-weight: 900;
      color: #94a3b8;
      font-variant-numeric: tabular-nums;
    }
    .lz-djsim-vrange {
      writing-mode: vertical-lr;
      direction: rtl;
      width: 24px;
      height: 86px;
      accent-color: #ccf73a;
      cursor: pointer;
    }

    /* 播控条 & Loop Roll */
    .lz-djsim-transport {
      display: grid;
      grid-template-columns: 1.35fr 0.85fr 0.95fr;
      gap: 5px;
    }
    .lz-djsim-loops {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 4px;
    }
    .lz-djsim-loop-btn {
      padding: 5px 2px;
      border-radius: 6px;
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      background: #111620;
      color: #94a3b8;
      font: 900 10px/1 var(--font-mono, monospace);
      cursor: pointer;
    }
    .lz-djsim-loop-btn.is-on {
      background: #f59e0b;
      color: #14181f;
      border-color: #ffd859;
      box-shadow: 0 0 8px rgba(245, 158, 11, 0.45);
    }

    /* 中央 DJM-A9 混音台与 8 枚 RGB 采样垫 */
    .lz-djsim-mixer {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 8px 10px;
      border-radius: 12px;
      background: linear-gradient(180deg, #171d29 0%, #0f131c 100%);
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      min-width: 0;
    }
    .lz-djsim-mixer-top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 70px minmax(0, 1fr);
      gap: 6px;
      align-items: stretch;
    }
    .lz-djsim-eq-strip {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      padding: 6px 4px;
      border-radius: 9px;
      background: rgba(9, 13, 20, 0.62);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .lz-djsim-eq-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 5px 8px;
      justify-items: center;
    }
    .lz-djsim-knob-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      touch-action: none;
      cursor: ns-resize;
    }
    .lz-djsim-knob {
      position: relative;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: radial-gradient(circle at 32% 28%, #3c4658 0%, #1b2230 62%, #0e121a 100%);
      border: 2px solid #475569;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.65);
    }
    .lz-djsim-knob.is-filter {
      border-color: #f59e0b;
      box-shadow: 0 0 8px rgba(245, 158, 11, 0.30);
    }
    .lz-djsim-knob-ptr {
      position: absolute;
      left: 50%;
      top: 3px;
      width: 3px;
      height: 11px;
      margin-left: -1.5px;
      border-radius: 2px;
      background: #ffffff;
      transform-origin: 50% 13px;
    }
    .lz-djsim-knob.is-filter .lz-djsim-knob-ptr { background: #ffd859; }
    .lz-djsim-knob-lbl {
      font-size: 9px;
      font-weight: 900;
      letter-spacing: 0.04em;
      color: #94a3b8;
    }

    /* 中央双通道推子 + 双 8 段 LED VU 表 */
    .lz-djsim-vu-center {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 6px 4px;
      border-radius: 9px;
      background: #090d14;
      border: 1px solid rgba(255, 255, 255, 0.10);
    }
    .lz-djsim-fader-mini {
      writing-mode: vertical-lr;
      direction: rtl;
      width: 18px;
      height: 82px;
      accent-color: #38f2ff;
      cursor: pointer;
    }
    .lz-djsim-fader-mini.is-b { accent-color: #ff6b6b; }
    .lz-djsim-vu-col {
      display: flex;
      flex-direction: column-reverse;
      gap: 2.5px;
      height: 80px;
      justify-content: space-between;
    }
    .lz-djsim-vu-led {
      width: 7px;
      height: 7px;
      border-radius: 2px;
      background: #1c2432;
      transition: background 0.05s linear;
    }
    .lz-djsim-vu-led.is-lit-green { background: #22c55e; box-shadow: 0 0 5px rgba(34, 197, 94, 0.65); }
    .lz-djsim-vu-led.is-lit-amber { background: #f59e0b; box-shadow: 0 0 5px rgba(245, 158, 11, 0.7); }
    .lz-djsim-vu-led.is-lit-red { background: #ff4d6d; box-shadow: 0 0 6px rgba(255, 77, 109, 0.85); }

    /* 水平 Crossfader */
    .lz-djsim-xf-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 9px;
      border-radius: 8px;
      background: #0b0f17;
      border: 1px solid rgba(255, 255, 255, 0.10);
    }
    .lz-djsim-xf-lbl {
      font-size: 10.5px;
      font-weight: 900;
      width: 16px;
      text-align: center;
    }
    .lz-djsim-xf-lbl.is-a { color: #38f2ff; }
    .lz-djsim-xf-lbl.is-b { color: #ff6b6b; }
    .lz-djsim-xf-range {
      flex: 1 1 auto;
      accent-color: #ccf73a;
      cursor: pointer;
    }

    /* 4 主效果器与 8 枚采样垫容器（避免内联 style 覆盖移动端 MIX 页签隐藏规则） */
    .lz-djsim-pads-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    /* 4 主效果器条 */
    .lz-djsim-fx-row {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
    }
    .lz-djsim-fx-btn {
      padding: 5px 4px;
      border-radius: 7px;
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      background: #141a26;
      color: #cbd5e1;
      font: 900 10px/1 var(--font-ui, sans-serif);
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lz-djsim-fx-btn.is-on {
      background: var(--fx-col, #38f2ff);
      color: #0c121b;
      border-color: #ffffff;
      box-shadow: 0 0 10px var(--fx-col, #38f2ff);
    }

    /* 8 枚 RGB 发光表演采样垫 */
    .lz-djsim-pads-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
    }
    .lz-djsim-pad {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      padding: 6px 4px;
      min-height: 36px;
      border-radius: 8px;
      border: 1.8px solid var(--pad-col, #38f2ff);
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(12, 16, 25, 0.92) 100%);
      color: #ffffff;
      font: 900 10.5px/1.1 var(--font-ui, sans-serif);
      cursor: pointer;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5), 0 0 8px rgba(0, 0, 0, 0.35);
      transition: transform 0.07s ease, background 0.08s ease, box-shadow 0.08s ease;
    }
    .lz-djsim-pad:hover {
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(20, 26, 38, 0.92) 100%);
    }
    .lz-djsim-pad.is-hit {
      transform: scale(0.95);
      background: var(--pad-col, #ccf73a);
      color: #14181f;
      box-shadow: 0 0 16px var(--pad-col, #ccf73a);
    }
    .lz-djsim-pad-key {
      position: absolute;
      top: 2px;
      left: 4px;
      font: 900 8.5px/1 var(--font-mono, monospace);
      opacity: 0.72;
    }

    /* 移动端 390×844 紧凑分 tab 触控打碟模式（0 横向溢出，上半屏清晰观演！） */
    @media (max-width: 820px) {
      .lz-djsim-root {
        bottom: 6px;
        width: calc(100vw - 12px);
        border-radius: 14px;
      }
      .lz-djsim-top {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px;
        padding: 6px 8px;
      }
      .lz-djsim-brand {
        grid-column: 1 / 2;
      }
      .lz-djsim-top-acts {
        grid-column: 2 / 3;
      }
      .lz-djsim-wave-box {
        grid-column: 1 / 3;
        height: 40px;
      }
      .lz-djsim-title { font-size: 11px; }
      .lz-djsim-hype-bar { width: 44px; }
      .lz-djsim-kbd { display: none; }
      .lz-djsim-mob-tabs { display: grid; }
      .lz-djsim-chassis {
        grid-template-columns: minmax(0, 1fr);
        padding: 7px 8px 8px;
        max-height: 238px;
        overflow-y: auto;
      }
      .lz-djsim-root[data-mob-tab="A"] .lz-djsim-deck.is-b,
      .lz-djsim-root[data-mob-tab="A"] .lz-djsim-mixer,
      .lz-djsim-root[data-mob-tab="B"] .lz-djsim-deck.is-a,
      .lz-djsim-root[data-mob-tab="B"] .lz-djsim-mixer,
      .lz-djsim-root[data-mob-tab="MIX"] .lz-djsim-deck,
      .lz-djsim-root[data-mob-tab="MIX"] .lz-djsim-pads-wrap,
      .lz-djsim-root[data-mob-tab="PADS"] .lz-djsim-deck,
      .lz-djsim-root[data-mob-tab="PADS"] .lz-djsim-mixer-top,
      .lz-djsim-root[data-mob-tab="PADS"] .lz-djsim-xf-row {
        display: none;
      }
      .lz-djsim-jog-wrap,
      .lz-djsim-jog-canvas {
        width: 96px;
        height: 96px;
      }
      .lz-djsim-pad {
        min-height: 42px;
        font-size: 11px;
      }
    }
  `;
  document.head.appendChild(st);
}

/**
 * 绘制单个可旋转高精黑胶转盘（金属防滑外圈 + 发光青/珊瑚 LED 环 + 唱片纹路 + 旋转游标针）
 */
function drawJogWheel(ctx, size, angle, accentHex, playing, kickPulse, bpm) {
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // 1) 外圈金属滚花盘边
  ctx.beginPath();
  ctx.arc(half, half, half - 3, 0, Math.PI * 2);
  ctx.fillStyle = '#0c1017';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#334155';
  ctx.stroke();

  // 2) LED 发光节拍光环
  ctx.beginPath();
  ctx.arc(half, half, half - 8, 0, Math.PI * 2);
  ctx.lineWidth = playing ? 3 + kickPulse * 2.5 : 2;
  ctx.strokeStyle = playing ? accentHex : 'rgba(148, 163, 184, 0.35)';
  ctx.stroke();

  // 3) 黑胶纹理与随 angle 旋转的高光条
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(angle);

  ctx.beginPath();
  ctx.arc(0, 0, half - 12, 0, Math.PI * 2);
  ctx.fillStyle = '#141923';
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let r = 18; r < half - 14; r += 5) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 粗白转速指针（搓碟旋转肉眼一清二楚！）
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(0, -(half - 13));
  ctx.stroke();

  // 对侧辅助点
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(0, half - 19, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4) 中央 CDJ 液晶小圆屏（固定正立，显示实时 BPM）
  ctx.beginPath();
  ctx.arc(half, half, 19, 0, Math.PI * 2);
  ctx.fillStyle = '#090c12';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = playing ? accentHex : '#475569';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 10px "DM Sans", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(Number(bpm || 128).toFixed(0), half, half - 2);
  ctx.fillStyle = playing ? accentHex : '#94a3b8';
  ctx.font = '800 7.5px "DM Sans", sans-serif';
  ctx.fillText(playing ? 'LIVE' : 'CUE', half, half + 8);
}

/**
 * 绘制 60FPS 双碟叠层彩色滚动波形（Deck A 上半青蓝 / Deck B 下半珊瑚红 + 节拍栅格 + 居中红游标）
 */
function drawStackedWaveforms(ctx, w, h, waveA, waveB, beatState) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, w, h);

  const midY = Math.floor(h * 0.5);
  // 中央分隔线
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(0, midY, w, 1);

  const renderLane = (wave, yTop, laneH, mainHex, hiHex) => {
    if (!wave || !Array.isArray(wave.samples) || wave.samples.length === 0) return;
    const samples = wave.samples;
    const n = samples.length;
    const stepW = w / n;
    const barW = Math.max(1.5, stepW - 1);
    const baseY = yTop + laneH - 2;

    // 若开启 Loop Roll，高亮中心循环括弧区
    if (wave.loopBeats > 0) {
      const loopW = clamp((wave.loopBeats / 8) * w, 24, w * 0.65);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fillRect(w * 0.5 - loopW * 0.5, yTop, loopW, laneH);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(w * 0.5 - loopW * 0.5, yTop, 2, laneH);
      ctx.fillRect(w * 0.5 + loopW * 0.5 - 2, yTop, 2, laneH);
    }

    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const x = i * stepW;
      if (s.isBar) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
        ctx.fillRect(x, yTop, 1.5, laneH);
      } else if (s.isBeat) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(x, yTop, 1, laneH);
      }
      const barH = Math.max(2, s.amp * (laneH - 5));
      ctx.fillStyle = s.high > 0.68 ? hiHex : mainHex;
      ctx.globalAlpha = wave.playing ? 0.92 : 0.38;
      ctx.fillRect(x, baseY - barH, barW, barH);
    }
    ctx.globalAlpha = 1;
  };

  renderLane(waveA, 1, midY - 2, '#22d3ee', '#ccf73a');
  renderLane(waveB, midY + 1, h - midY - 2, '#ff6b6b', '#ffd859');

  // 居中发光红游标（Drop 时脉动闪烁）
  const kick = Number(beatState?.kickPulse) || 0;
  ctx.fillStyle = beatState?.isDropping ? '#ccf73a' : '#ff3b5c';
  ctx.fillRect(Math.floor(w * 0.5) - 1, 0, 2.5, h);
  if (kick > 0.35) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(kick * 0.35).toFixed(2)})`;
    ctx.fillRect(Math.floor(w * 0.5) - 3, 0, 6, h);
  }
}

/**
 * 创建真实可玩双碟打碟模拟器 HUD
 */
export function createClubDjSimulatorHUD({
  musicEngine = null,
  onTrackChange = null,
  onMixerChange = null,
  onPadHit = null,
  onScratch = null,
  onExitDj = null,
  onOpenChange = null,
} = {}) {
  const hasDom = typeof document !== 'undefined' && Boolean(document.body);
  if (!hasDom) {
    return {
      open() {},
      close() {},
      isOpen: () => false,
      setCompact() {},
      syncFromEngine() {},
      setDjInfo() {},
      getElement: () => null,
      dispose() {},
    };
  }

  ensureStyles();

  const tracks = Array.isArray(CLUB_MUSIC_TRACKS) && CLUB_MUSIC_TRACKS.length > 0
    ? CLUB_MUSIC_TRACKS
    : (musicEngine?.getTracks?.() || []);
  const pads = Array.isArray(DJ_SAMPLER_PADS) && DJ_SAMPLER_PADS.length > 0
    ? DJ_SAMPLER_PADS
    : [];
  const fxModes = Array.isArray(DJ_FX_MODES) && DJ_FX_MODES.length > 0
    ? DJ_FX_MODES
    : [];

  const trackOptionsHtml = tracks
    .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.shortTitle || t.title)} · ${t.bpm} BPM (${escapeHtml(t.musicalKey || 'Am')})</option>`)
    .join('');

  const buildDeckHtml = (deckId) => {
    const lower = deckId.toLowerCase();
    const playKey = deckId === 'A' ? 'Q' : 'W';
    const accentCls = deckId === 'A' ? 'is-cyan' : 'is-coral';
    return `
      <div class="lz-djsim-deck is-${lower}" data-deck-panel="${deckId}">
        <div class="lz-djsim-deck-head">
          <span class="lz-djsim-deck-tag">DECK ${deckId}</span>
          <select class="lz-djsim-track-sel" data-track-sel="${deckId}" aria-label="选择 Deck ${deckId} 曲目">${trackOptionsHtml}</select>
          <span class="lz-djsim-deck-bpm" data-deck-bpm="${deckId}">128.0</span>
        </div>
        <div class="lz-djsim-platter-row">
          <div class="lz-djsim-jog-wrap" data-jog="${deckId}">
            <canvas class="lz-djsim-jog-canvas" width="118" height="118" data-jog-canvas="${deckId}"></canvas>
            <span class="lz-djsim-jog-hint">拖拽搓碟</span>
          </div>
          <div class="lz-djsim-tempo-col">
            <span class="lz-djsim-tempo-lbl">PITCH</span>
            <input type="range" class="lz-djsim-vrange" min="0.88" max="1.12" step="0.005" value="1" data-tempo="${deckId}" title="双击恢复原速" />
            <span class="lz-djsim-tempo-lbl" data-tempo-val="${deckId}">0.0%</span>
          </div>
        </div>
        <div class="lz-djsim-transport">
          <button type="button" class="lz-djsim-btn ${accentCls}" data-act="play" data-deck="${deckId}">
            <span class="lz-djsim-kbd">${playKey}</span><span data-play-ico="${deckId}">${SVG.play}</span><span data-play-lbl="${deckId}">PLAY</span>
          </button>
          <button type="button" class="lz-djsim-btn" data-act="cue" data-deck="${deckId}">CUE</button>
          <button type="button" class="lz-djsim-btn" data-act="sync" data-deck="${deckId}">SYNC</button>
        </div>
        <div class="lz-djsim-loops">
          ${LOOP_OPTIONS.map(
            (lp) => `<button type="button" class="lz-djsim-loop-btn" data-loop-deck="${deckId}" data-loop-beats="${lp.beats}">${lp.label}</button>`
          ).join('')}
        </div>
      </div>
    `;
  };

  const buildEqStripHtml = (deckId) => `
    <div class="lz-djsim-eq-strip">
      <div class="lz-djsim-eq-grid">
        <div class="lz-djsim-knob-cell" data-knob-deck="${deckId}" data-knob-param="high" title="上下拖拽调节高频 · 双击归零">
          <div class="lz-djsim-knob"><div class="lz-djsim-knob-ptr" data-ptr="${deckId}:high"></div></div>
          <span class="lz-djsim-knob-lbl">HI</span>
        </div>
        <div class="lz-djsim-knob-cell" data-knob-deck="${deckId}" data-knob-param="mid" title="上下拖拽调节中频 · 双击归零">
          <div class="lz-djsim-knob"><div class="lz-djsim-knob-ptr" data-ptr="${deckId}:mid"></div></div>
          <span class="lz-djsim-knob-lbl">MID</span>
        </div>
        <div class="lz-djsim-knob-cell" data-knob-deck="${deckId}" data-knob-param="low" title="上下拖拽调节低频（拉底杀贝斯）· 双击归零">
          <div class="lz-djsim-knob"><div class="lz-djsim-knob-ptr" data-ptr="${deckId}:low"></div></div>
          <span class="lz-djsim-knob-lbl">LO</span>
        </div>
        <div class="lz-djsim-knob-cell" data-knob-deck="${deckId}" data-knob-param="filter" title="左低通 LPF / 右高通 HPF · 双击归零">
          <div class="lz-djsim-knob is-filter"><div class="lz-djsim-knob-ptr" data-ptr="${deckId}:filter"></div></div>
          <span class="lz-djsim-knob-lbl">FILTER</span>
        </div>
      </div>
    </div>
  `;

  const buildVuColHtml = (deckId) =>
    `<div class="lz-djsim-vu-col" data-vu="${deckId}">${Array.from({ length: 8 }, (_, i) => `<span class="lz-djsim-vu-led" data-vu-idx="${i}"></span>`).join('')}</div>`;

  const rootEl = document.createElement('div');
  rootEl.id = 'lz-club-dj-simulator';
  rootEl.className = 'lz-djsim-root';
  rootEl.setAttribute('data-mob-tab', 'A');
  rootEl.innerHTML = `
    <div class="lz-djsim-top">
      <div class="lz-djsim-brand">
        <span class="lz-djsim-brand-ico">${SVG.disc}</span>
        <div class="lz-djsim-brand-txt">
          <div class="lz-djsim-title" data-el="dj-title">SAVAYA DJ 打碟台 · 双碟混音</div>
          <div class="lz-djsim-meta-row">
            <span class="lz-djsim-bpm-pill" data-el="master-bpm">128.0 BPM</span>
            <span class="lz-djsim-hype-wrap">
              ${SVG.flame}<span>热度</span>
              <span class="lz-djsim-hype-bar"><span class="lz-djsim-hype-fill" data-el="hype-fill"></span></span>
              <span data-el="hype-val">38%</span>
            </span>
          </div>
        </div>
      </div>

      <div class="lz-djsim-wave-box">
        <canvas class="lz-djsim-wave-canvas" width="460" height="54" data-el="wave-canvas"></canvas>
        <span class="lz-djsim-wave-tag is-a">DECK A</span>
        <span class="lz-djsim-wave-tag is-b">DECK B</span>
      </div>

      <div class="lz-djsim-top-acts">
        <button type="button" class="lz-djsim-btn" data-act="toggle-compact" title="切换专业全盘/精简观演">
          <span data-el="compact-ico">${SVG.collapse}</span><span data-el="compact-lbl">精简观演</span>
        </button>
        <button type="button" class="lz-djsim-btn" data-act="toggle-mute" aria-label="静音切换">
          <span data-el="mute-ico">${SVG.volOn}</span>
        </button>
        <button type="button" class="lz-djsim-btn is-danger" data-act="exit-dj">
          <span class="lz-djsim-kbd">E</span>${SVG.exit}<span>下台</span>
        </button>
      </div>
    </div>

    <div class="lz-djsim-compact-bar">
      <div style="display:flex;align-items:center;gap:6px;">
        <button type="button" class="lz-djsim-btn is-cyan" data-act="play" data-deck="A">A 播放/停</button>
        <button type="button" class="lz-djsim-btn is-coral" data-act="play" data-deck="B">B 播放/停</button>
      </div>
      <div class="lz-djsim-xf-row" style="flex:1;max-width:260px;">
        <span class="lz-djsim-xf-lbl is-a">A</span>
        <input type="range" class="lz-djsim-xf-range" min="-1" max="1" step="0.02" value="0" data-crossfader="compact" />
        <span class="lz-djsim-xf-lbl is-b">B</span>
      </div>
      <button type="button" class="lz-djsim-btn is-lime" data-pad-hit="mega_drop">
        <span class="lz-djsim-kbd">Space</span><span>蓄力炸场 DROP</span>
      </button>
    </div>

    <div class="lz-djsim-mob-tabs">
      <button type="button" class="lz-djsim-mob-tab is-active" data-mob-switch="A">DECK A</button>
      <button type="button" class="lz-djsim-mob-tab" data-mob-switch="MIX">混音台</button>
      <button type="button" class="lz-djsim-mob-tab" data-mob-switch="B">DECK B</button>
      <button type="button" class="lz-djsim-mob-tab" data-mob-switch="PADS">采样垫 1-8</button>
    </div>

    <div class="lz-djsim-chassis">
      ${buildDeckHtml('A')}

      <div class="lz-djsim-mixer">
        <div class="lz-djsim-mixer-top">
          ${buildEqStripHtml('A')}
          <div class="lz-djsim-vu-center">
            <input type="range" class="lz-djsim-fader-mini is-a" min="0" max="1" step="0.02" value="0.92" data-vol="A" title="Deck A 音量推子" />
            ${buildVuColHtml('A')}
            ${buildVuColHtml('B')}
            <input type="range" class="lz-djsim-fader-mini is-b" min="0" max="1" step="0.02" value="0.92" data-vol="B" title="Deck B 音量推子" />
          </div>
          ${buildEqStripHtml('B')}
        </div>

        <div class="lz-djsim-xf-row" title="双击回归中央等功率混音位">
          <span class="lz-djsim-xf-lbl is-a">A</span>
          <input type="range" class="lz-djsim-xf-range" min="-1" max="1" step="0.02" value="0" data-crossfader="main" aria-label="Crossfader" />
          <span class="lz-djsim-xf-lbl is-b">B</span>
        </div>

        <div class="lz-djsim-pads-wrap">
          <div class="lz-djsim-fx-row">
            ${fxModes
              .map(
                (fx) => `<button type="button" class="lz-djsim-fx-btn" style="--fx-col:${escapeHtml(fx.color || '#38f2ff')}" data-fx-mode="${escapeHtml(fx.id)}" title="${escapeHtml(fx.desc || fx.label)}">${escapeHtml(fx.shortLabel || fx.label)}</button>`
              )
              .join('')}
          </div>
          <div class="lz-djsim-pads-grid">
            ${pads
              .map(
                (p) => `<button type="button" class="lz-djsim-pad" style="--pad-col:${escapeHtml(p.color || '#38f2ff')}" data-pad-hit="${escapeHtml(p.id)}" title="${escapeHtml(p.label)}">
                  <span class="lz-djsim-pad-key">${escapeHtml(p.key)}</span>
                  <span>${escapeHtml(p.shortLabel || p.label)}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      ${buildDeckHtml('B')}
    </div>
  `;
  document.body.appendChild(rootEl);

  // DOM 缓存句柄
  const titleEl = rootEl.querySelector('[data-el="dj-title"]');
  const masterBpmEl = rootEl.querySelector('[data-el="master-bpm"]');
  const hypeFillEl = rootEl.querySelector('[data-el="hype-fill"]');
  const hypeValEl = rootEl.querySelector('[data-el="hype-val"]');
  const waveCanvas = rootEl.querySelector('[data-el="wave-canvas"]');
  const waveCtx = waveCanvas?.getContext?.('2d') || null;
  const compactIcoEl = rootEl.querySelector('[data-el="compact-ico"]');
  const compactLblEl = rootEl.querySelector('[data-el="compact-lbl"]');
  const muteIcoEl = rootEl.querySelector('[data-el="mute-ico"]');

  const jogCanvasA = rootEl.querySelector('[data-jog-canvas="A"]');
  const jogCtxA = jogCanvasA?.getContext?.('2d') || null;
  const jogCanvasB = rootEl.querySelector('[data-jog-canvas="B"]');
  const jogCtxB = jogCanvasB?.getContext?.('2d') || null;

  const vuCols = {
    A: Array.from(rootEl.querySelectorAll('[data-vu="A"] .lz-djsim-vu-led')),
    B: Array.from(rootEl.querySelectorAll('[data-vu="B"] .lz-djsim-vu-led')),
  };

  let openFlag = false;
  let compactFlag = false;
  let disposed = false;
  let rafId = 0;
  let lastMixerEmitMs = 0;
  let activeKnobDrag = null;
  let activeJogDrag = null;

  function emitMixerThrottled(force = false) {
    if (typeof onMixerChange !== 'function' || !musicEngine) return;
    const now = Date.now();
    if (!force && now - lastMixerEmitMs < 140) return;
    lastMixerEmitMs = now;
    onMixerChange(musicEngine.getMixerSnapshot());
  }

  function updateKnobPointer(deckId, param, value) {
    const ptr = rootEl.querySelector(`[data-ptr="${deckId}:${param}"]`);
    if (!ptr) return;
    const deg = clamp(Number(value) || 0, -1, 1) * 135;
    ptr.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  function updateVuMeter(deckId, level) {
    const leds = vuCols[deckId];
    if (!leds) return;
    const litCount = Math.round(clamp(Number(level) || 0, 0, 1) * leds.length);
    for (let i = 0; i < leds.length; i++) {
      const el = leds[i];
      const on = i < litCount;
      el.classList.toggle('is-lit-green', on && i < 5);
      el.classList.toggle('is-lit-amber', on && i >= 5 && i < 7);
      el.classList.toggle('is-lit-red', on && i >= 7);
    }
  }

  function syncFromEngine() {
    if (!musicEngine) return;
    const snap = musicEngine.getMixerSnapshot();
    for (const [id, d] of [['A', snap.deckA], ['B', snap.deckB]]) {
      const sel = rootEl.querySelector(`[data-track-sel="${id}"]`);
      if (sel && sel.value !== d.trackId) sel.value = d.trackId;
      const bpmEl = rootEl.querySelector(`[data-deck-bpm="${id}"]`);
      if (bpmEl) bpmEl.textContent = `${d.effectiveBpm.toFixed(1)}`;
      const tempoInp = rootEl.querySelector(`[data-tempo="${id}"]`);
      if (tempoInp) tempoInp.value = String(d.tempoRate);
      const tempoValEl = rootEl.querySelector(`[data-tempo-val="${id}"]`);
      if (tempoValEl) {
        const pct = (d.tempoRate - 1) * 100;
        tempoValEl.textContent = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
      }
      const playIco = rootEl.querySelector(`[data-play-ico="${id}"]`);
      const playLbl = rootEl.querySelector(`[data-play-lbl="${id}"]`);
      rootEl.querySelectorAll(`[data-act="play"][data-deck="${id}"]`).forEach((btn) => {
        btn.classList.toggle('is-active-lime', d.playing);
      });
      if (playIco) playIco.innerHTML = d.playing ? SVG.pause : SVG.play;
      if (playLbl) playLbl.textContent = d.playing ? 'LIVE' : 'PLAY';

      updateKnobPointer(id, 'high', d.eqHigh);
      updateKnobPointer(id, 'mid', d.eqMid);
      updateKnobPointer(id, 'low', d.eqLow);
      updateKnobPointer(id, 'filter', d.filter);

      const volInp = rootEl.querySelector(`[data-vol="${id}"]`);
      if (volInp) volInp.value = String(d.volume);

      rootEl.querySelectorAll(`[data-loop-deck="${id}"]`).forEach((btn) => {
        const b = Number(btn.getAttribute('data-loop-beats')) || 0;
        btn.classList.toggle('is-on', b > 0 && Math.abs(b - d.loopBeats) < 0.01);
      });
    }

    rootEl.querySelectorAll('[data-crossfader]').forEach((el) => {
      el.value = String(snap.crossfader);
    });

    rootEl.querySelectorAll('[data-fx-mode]').forEach((btn) => {
      const m = btn.getAttribute('data-fx-mode');
      btn.classList.toggle('is-on', Boolean(snap.fxState?.[m]));
    });

    if (muteIcoEl) {
      muteIcoEl.innerHTML = musicEngine.isMuted() ? SVG.volOff : SVG.volOn;
    }
  }

  function firePad(padId) {
    if (!padId) return;
    musicEngine?.unlockAudio?.();
    const padObj = pads.find((p) => p.id === padId) || { id: padId, label: padId };
    musicEngine?.triggerPad?.(padId);
    const btn = rootEl.querySelector(`[data-pad-hit="${padId}"]`);
    if (btn) {
      btn.classList.add('is-hit');
      setTimeout(() => btn.classList.remove('is-hit'), 160);
    }
    onPadHit?.(padId, padObj);
    emitMixerThrottled(true);
  }

  // ---------- 60FPS 实时波形、黑胶转盘与 VU 表刷新循环 ----------
  function renderLoop() {
    rafId = 0;
    if (!openFlag || disposed) return;
    if (musicEngine) {
      const bs = musicEngine.getBeatState();
      const waveA = musicEngine.getDeckWaveformSamples('A', 92);
      const waveB = musicEngine.getDeckWaveformSamples('B', 92);

      if (masterBpmEl) masterBpmEl.textContent = `${Number(bs.bpm || 128).toFixed(1)} BPM`;
      const hypePct = clamp(Math.round(Number(bs.hype) || 0), 0, 100);
      if (hypeFillEl) hypeFillEl.style.width = `${hypePct}%`;
      if (hypeValEl) hypeValEl.textContent = `${hypePct}%`;

      if (waveCtx && waveCanvas) {
        const rect = waveCanvas.getBoundingClientRect();
        const wantW = Math.max(180, Math.min(720, Math.round(rect.width || 460)));
        const wantH = Math.max(36, Math.min(80, Math.round(rect.height || 54)));
        if (waveCanvas.width !== wantW || waveCanvas.height !== wantH) {
          waveCanvas.width = wantW;
          waveCanvas.height = wantH;
        }
        drawStackedWaveforms(waveCtx, waveCanvas.width, waveCanvas.height, waveA, waveB, bs);
      }

      if (!compactFlag) {
        if (jogCtxA && jogCanvasA) {
          drawJogWheel(jogCtxA, jogCanvasA.width, waveA.platterAngle, '#38f2ff', waveA.playing, bs.kickPulse, waveA.effectiveBpm);
        }
        if (jogCtxB && jogCanvasB) {
          drawJogWheel(jogCtxB, jogCanvasB.width, waveB.platterAngle, '#ff6b6b', waveB.playing, bs.kickPulse, waveB.effectiveBpm);
        }
        updateVuMeter('A', waveA.meter);
        updateVuMeter('B', waveB.meter);
      }
    }
    if (openFlag && !disposed && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(renderLoop);
    }
  }

  // ---------- 指针拖拽交互（旋钮竖拖 + 黑胶转盘圆周搓碟） ----------
  const onPointerDown = (e) => {
    const knobCell = e.target?.closest?.('[data-knob-deck]');
    if (knobCell && musicEngine) {
      e.preventDefault();
      musicEngine.unlockAudio?.();
      const deckId = knobCell.getAttribute('data-knob-deck');
      const param = knobCell.getAttribute('data-knob-param');
      const snap = musicEngine.getMixerSnapshot();
      const d = deckId === 'B' ? snap.deckB : snap.deckA;
      const startVal = param === 'high' ? d.eqHigh : param === 'mid' ? d.eqMid : param === 'low' ? d.eqLow : d.filter;
      activeKnobDrag = { deckId, param, startY: e.clientY, startVal };
      return;
    }

    const jogEl = e.target?.closest?.('[data-jog]');
    if (jogEl && musicEngine) {
      e.preventDefault();
      musicEngine.unlockAudio?.();
      const deckId = jogEl.getAttribute('data-jog');
      const rect = jogEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const lastAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
      activeJogDrag = { deckId, cx, cy, lastAngle, lastMs: performance.now() };
    }
  };

  const onPointerMove = (e) => {
    if (activeKnobDrag && musicEngine) {
      const dy = activeKnobDrag.startY - e.clientY;
      const nextVal = clamp(activeKnobDrag.startVal + dy / 56, -1, 1);
      if (activeKnobDrag.param === 'filter') {
        musicEngine.setDeckFilter(activeKnobDrag.deckId, nextVal);
      } else {
        musicEngine.setDeckEq(activeKnobDrag.deckId, activeKnobDrag.param, nextVal);
      }
      updateKnobPointer(activeKnobDrag.deckId, activeKnobDrag.param, nextVal);
      emitMixerThrottled(false);
      return;
    }

    if (activeJogDrag && musicEngine) {
      const now = performance.now();
      const dt = Math.max(0.008, (now - activeJogDrag.lastMs) / 1000);
      const ang = Math.atan2(e.clientY - activeJogDrag.cy, e.clientX - activeJogDrag.cx);
      let dAng = ang - activeJogDrag.lastAngle;
      if (dAng > Math.PI) dAng -= Math.PI * 2;
      if (dAng < -Math.PI) dAng += Math.PI * 2;
      activeJogDrag.lastAngle = ang;
      activeJogDrag.lastMs = now;
      const vel = clamp((dAng / dt) * 0.25, -3.5, 3.5);
      if (Math.abs(vel) > 0.08) {
        musicEngine.scratchDeck(activeJogDrag.deckId, vel);
        onScratch?.(activeJogDrag.deckId, vel);
      }
    }
  };

  const onPointerUp = () => {
    if (activeKnobDrag) {
      emitMixerThrottled(true);
      activeKnobDrag = null;
    }
    if (activeJogDrag) {
      emitMixerThrottled(true);
      activeJogDrag = null;
    }
  };

  const onDblClick = (e) => {
    if (!musicEngine) return;
    const knobCell = e.target?.closest?.('[data-knob-deck]');
    if (knobCell) {
      const deckId = knobCell.getAttribute('data-knob-deck');
      const param = knobCell.getAttribute('data-knob-param');
      if (param === 'filter') musicEngine.setDeckFilter(deckId, 0);
      else musicEngine.setDeckEq(deckId, param, 0);
      updateKnobPointer(deckId, param, 0);
      emitMixerThrottled(true);
      return;
    }
    const xf = e.target?.closest?.('[data-crossfader]');
    if (xf) {
      musicEngine.setCrossfader(0);
      syncFromEngine();
      emitMixerThrottled(true);
      return;
    }
    const tempo = e.target?.closest?.('[data-tempo]');
    if (tempo) {
      const deckId = tempo.getAttribute('data-tempo');
      musicEngine.setDeckTempo(deckId, 1.0);
      syncFromEngine();
      emitMixerThrottled(true);
    }
  };

  const onClick = (e) => {
    const mobBtn = e.target?.closest?.('[data-mob-switch]');
    if (mobBtn) {
      const tab = mobBtn.getAttribute('data-mob-switch');
      rootEl.setAttribute('data-mob-tab', tab);
      rootEl.querySelectorAll('[data-mob-switch]').forEach((b) => b.classList.toggle('is-active', b === mobBtn));
      return;
    }

    const padBtn = e.target?.closest?.('[data-pad-hit]');
    if (padBtn) {
      firePad(padBtn.getAttribute('data-pad-hit'));
      return;
    }

    const fxBtn = e.target?.closest?.('[data-fx-mode]');
    if (fxBtn && musicEngine) {
      musicEngine.unlockAudio?.();
      const mode = fxBtn.getAttribute('data-fx-mode');
      musicEngine.setMasterFx(mode);
      syncFromEngine();
      emitMixerThrottled(true);
      return;
    }

    const loopBtn = e.target?.closest?.('[data-loop-deck]');
    if (loopBtn && musicEngine) {
      musicEngine.unlockAudio?.();
      const deckId = loopBtn.getAttribute('data-loop-deck');
      const beats = Number(loopBtn.getAttribute('data-loop-beats')) || 0;
      musicEngine.setDeckLoop(deckId, beats);
      syncFromEngine();
      emitMixerThrottled(true);
      return;
    }

    const actBtn = e.target?.closest?.('[data-act]');
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-act');
    const deckId = actBtn.getAttribute('data-deck') || 'A';

    if (act === 'play' && musicEngine) {
      musicEngine.unlockAudio?.();
      musicEngine.toggleDeckPlay(deckId);
      syncFromEngine();
      emitMixerThrottled(true);
    } else if (act === 'cue' && musicEngine) {
      musicEngine.unlockAudio?.();
      musicEngine.cueDeck(deckId);
      syncFromEngine();
      emitMixerThrottled(true);
    } else if (act === 'sync' && musicEngine) {
      musicEngine.unlockAudio?.();
      musicEngine.syncDeck(deckId);
      syncFromEngine();
      emitMixerThrottled(true);
    } else if (act === 'toggle-compact') {
      setCompact(!compactFlag);
    } else if (act === 'toggle-mute' && musicEngine) {
      musicEngine.toggleMuted();
      syncFromEngine();
    } else if (act === 'exit-dj') {
      onExitDj?.();
    }
  };

  const onInputOrChange = (e) => {
    if (!musicEngine) return;
    const t = e.target;
    if (!t) return;

    if (t.hasAttribute('data-track-sel')) {
      const deckId = t.getAttribute('data-track-sel');
      const trackId = t.value;
      musicEngine.unlockAudio?.();
      musicEngine.loadDeckTrack(deckId, trackId);
      syncFromEngine();
      onTrackChange?.(deckId, trackId);
      emitMixerThrottled(true);
    } else if (t.hasAttribute('data-tempo')) {
      const deckId = t.getAttribute('data-tempo');
      musicEngine.setDeckTempo(deckId, Number(t.value));
      syncFromEngine();
      emitMixerThrottled(false);
    } else if (t.hasAttribute('data-vol')) {
      const deckId = t.getAttribute('data-vol');
      musicEngine.setDeckVolume(deckId, Number(t.value));
      emitMixerThrottled(false);
    } else if (t.hasAttribute('data-crossfader')) {
      musicEngine.setCrossfader(Number(t.value));
      rootEl.querySelectorAll('[data-crossfader]').forEach((el) => {
        if (el !== t) el.value = t.value;
      });
      emitMixerThrottled(false);
    }
  };

  const onKeyDown = (e) => {
    if (!openFlag) return;
    const tag = String(e.target?.tagName || '').toLowerCase();
    const isTextEntry =
      tag === 'textarea' ||
      tag === 'select' ||
      (tag === 'input' && String(e.target?.type || '').toLowerCase() !== 'range');
    if (isTextEntry) return;

    if (e.code === 'Escape' || e.code === 'KeyE') {
      e.preventDefault();
      e.stopPropagation();
      onExitDj?.();
      return;
    }
    if (e.code === 'KeyQ' && musicEngine) {
      e.preventDefault();
      e.stopPropagation();
      musicEngine.unlockAudio?.();
      musicEngine.toggleDeckPlay('A');
      syncFromEngine();
      emitMixerThrottled(true);
      return;
    }
    if (e.code === 'KeyW' && musicEngine) {
      e.preventDefault();
      e.stopPropagation();
      musicEngine.unlockAudio?.();
      musicEngine.toggleDeckPlay('B');
      syncFromEngine();
      emitMixerThrottled(true);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      firePad('mega_drop');
      return;
    }
    // 1..8 直接触发 8 枚 RGB 发光采样垫！
    if (e.code && e.code.startsWith('Digit')) {
      const idx = Number(e.code.slice(5)) - 1;
      if (idx >= 0 && idx < pads.length) {
        e.preventDefault();
        e.stopPropagation();
        firePad(pads[idx].id);
      }
    }
  };

  rootEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  rootEl.addEventListener('dblclick', onDblClick);
  rootEl.addEventListener('click', onClick);
  rootEl.addEventListener('input', onInputOrChange);
  rootEl.addEventListener('change', onInputOrChange);

  function setCompact(flag) {
    compactFlag = Boolean(flag);
    rootEl.classList.toggle('is-compact', compactFlag);
    if (compactIcoEl) compactIcoEl.innerHTML = compactFlag ? SVG.expand : SVG.collapse;
    if (compactLblEl) compactLblEl.textContent = compactFlag ? '专业全盘' : '精简观演';
  }

  function setDjInfo({ djNick = '' } = {}) {
    if (titleEl) {
      titleEl.textContent = djNick ? `SAVAYA DJ 打碟台 · ${String(djNick).slice(0, 12)}` : 'SAVAYA DJ 打碟台 · 双碟混音';
    }
  }

  function open({ djNick = '', compact = false } = {}) {
    if (disposed) return;
    setDjInfo({ djNick });
    setCompact(compact);
    openFlag = true;
    rootEl.classList.add('is-open');
    window.addEventListener('keydown', onKeyDown, true);
    musicEngine?.setForceFullGain?.(true);
    syncFromEngine();
    if (!rafId && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(renderLoop);
    }
    onOpenChange?.(true);
  }

  function close() {
    if (!openFlag) return;
    openFlag = false;
    activeKnobDrag = null;
    activeJogDrag = null;
    if (rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = 0;
    window.removeEventListener('keydown', onKeyDown, true);
    rootEl.classList.remove('is-open');
    musicEngine?.setForceFullGain?.(false);
    onOpenChange?.(false);
  }

  function dispose() {
    if (disposed) return;
    close();
    disposed = true;
    rootEl.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    rootEl.removeEventListener('dblclick', onDblClick);
    rootEl.removeEventListener('click', onClick);
    rootEl.removeEventListener('input', onInputOrChange);
    rootEl.removeEventListener('change', onInputOrChange);
    rootEl.remove();
  }

  return {
    open,
    close,
    isOpen: () => openFlag,
    setCompact,
    syncFromEngine,
    setDjInfo,
    getElement: () => rootEl,
    dispose,
  };
}

export default createClubDjSimulatorHUD;
