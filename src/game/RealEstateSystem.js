import { swimStart, swimStep } from './fishing/AquariumSchool.js';
import { fishSignature } from './fishing/FishCollection.js';
import * as THREE from 'three';
import { addSeat, addBed, addBench, dropRestSpots } from '../map/RestSpots.js';
import { REST_STOOL, REST_RECLINE } from '../net/NetSyncFlags.js';
import { placeKeepsake } from '../map/urban/PaperBoat.js';
import { guestEntry } from './GuestEntry.js';
import { hasLetterKeepsake } from './CityNotes.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  PROPERTIES_CATALOG,
  HOME_THEMES,
  AQUARIUM_TIERS,
  HOME_FURNITURE_CATALOG,
  LIMITED_DECOR_CATALOG,
  getPropertyDef,
} from './EconomyCatalog.js';
import {
  buildMergedByMaterial,
  getOrCreateCached,
  markShared,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import {
  createExquisiteCatchActor,
  resolveAquariumFishItem,
} from './ExquisiteFishFactory.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../map/MapTextureUtils.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 柳州置业、地标豪宅 1802 级精装室内与微缩 3D 沙盘系统（RealEstateSystem.js）
 *
 * 统一管理全城 5 大房产：
 *   1. apt_1802              — 柳江湾景公寓 1802 室（免费，委托 PlayerApartmentBuilding）
 *   2. qingyun_studio        — 青云老街 · 骑楼复古 Studio（¥18,800，红砖拱窗 + 岭南花砖玄关 + 暖橡木地板 + 复古吊扇 + 黑胶书架 + 阳台绿植）
 *   3. yaobu_duplex          — 窑埠古镇 · 临江双层复式民宿（¥38,800，挑空坡顶木梁 + 折返实木楼梯 + 阁楼栏杆 + 雕花格栅屏风 + 宫灯 + 临江功夫茶席）
 *   4. diwang_72f            — 地王 303m · 云端 72F 天际大平层（¥78,000，270° 钛黑幕墙 + 鱼肚白大理石 + 鸡尾酒岛台高脚凳 + 云朵 U 型沙发 + 黄铜观星望远镜 + 双环吊灯）
 *   5. fengqing_yacht_cabin  — 百里柳江 · 泊岸私家游艇舱（¥128,000，弧形实木奶油舱壁 + 嵌缝柚木甲板 + 黄铜舷窗 + 推拉观景玻璃门 + 露天藤编甲板与香槟冰桶）
 *
 * 额外导出：
 * - createPropertyPreviewModel(propertyId, { themeId })：面向 LiveStudioViewport 的 5 套剖面 3D 建筑微缩沙盘
 *
 * 工程铁律：
 * - 全部室内与微缩沙盘采用共享缓存合批几何（buildMergedByMaterial + markShared），0 动态 PointLight / SpotLight
 * - 全部实心墙体、家具、楼梯、吧台、展台标记 obstacle = true（薄护栏加 isThinBarrier = true），roomBounds.obstacles 与几何 1:1 对齐
 * - 全部出生点、门洞与交互点零重叠，统一接入 IndoorZoneManager 强制第一人称与室外入口传送门
 */

const MAX_PARTY_GUESTS = 16;
const LOCAL_GUESTBOOK_KEY = 'lz_property_guestbook_v1';

// =========================================================================
// 地王 72F 黄铜高空观星望远镜 & 3 大地标豪宅全景凭栏观景模式（0 动态光 · 0 系统 Emoji · 纯 SVG）
// =========================================================================

const TELESCOPE_STYLE_ID = 'lz-residence-telescope-style';

const TELESCOPE_ZOOM_OPTICAL = Object.freeze([
  Object.freeze({ mult: 1, fov: 58.0 }),
  Object.freeze({ mult: 2, fov: 31.0 }),
  Object.freeze({ mult: 4, fov: 16.0 }),
  Object.freeze({ mult: 8, fov: 8.4 }),
  Object.freeze({ mult: 12, fov: 5.8 }),
]);

const TELESCOPE_ZOOM_LOOKOUT = Object.freeze([
  Object.freeze({ mult: 1, fov: 58.0 }),
  Object.freeze({ mult: 2, fov: 31.0 }),
  Object.freeze({ mult: 4, fov: 16.0 }),
]);

const TELESCOPE_LANDMARKS = Object.freeze([
  Object.freeze({ id: 'wenhui', name: '文惠桥', tag: '跨江双红拱', x: 166.6, y: 18.0, z: 517.2 }),
  Object.freeze({ id: 'maanshan', name: '马鞍山竖屏观景台', tag: '178.6m 云端', x: -290.0, y: 178.6, z: 1424.0 }),
  Object.freeze({ id: 'yaobu', name: '窑埠古镇龙城阁', tag: '临江飞檐古阁', x: 1131.1, y: 24.0, z: -336.7 }),
  Object.freeze({ id: 'dongmen', name: '东门城楼', tag: '明代古城楼', x: 43.1, y: 12.0, z: 213.4 }),
  Object.freeze({ id: 'fountain', name: '风情港音乐喷泉', tag: '282m 江心水舞', x: -263.5, y: 10.0, z: 535.0 }),
  Object.freeze({ id: 'wuxing', name: '五星步行街', tag: '龙城繁华核心', x: -392.0, y: 14.0, z: 141.0 }),
  Object.freeze({ id: 'mixc', name: '河东万象城', tag: '河东潮奢地标', x: 3461.1, y: 45.0, z: -1040.5 }),
  Object.freeze({ id: 'wenmiao', name: '柳州文庙', tag: '琉璃红墙圣地', x: 602.3, y: 18.0, z: 528.9 }),
  Object.freeze({ id: 'railway', name: '柳州火车站', tag: '广西铁路枢纽', x: -2899.4, y: 18.0, z: 579.7 }),
  Object.freeze({ id: 'diwang', name: '地王国际财富中心', tag: '303m 柳州之巅', x: -501.0, y: 165.0, z: -814.5 }),
  Object.freeze({ id: 'panlong', name: '蟠龙山双塔', tag: '临江古塔群', x: 956.0, y: 72.0, z: 118.0 }),
  Object.freeze({ id: 'qingyun', name: '青云民生市场', tag: '百年早市烟火', x: -772.7, y: 8.0, z: 184.5 }),
  Object.freeze({ id: 'wenchang', name: '文昌大桥', tag: '东岸跨江动脉', x: 655.7, y: 18.0, z: -933.6 }),
  Object.freeze({ id: 'museum', name: '柳州工业博物馆', tag: '工业摇篮记忆', x: 1294.5, y: 18.0, z: -810.6 }),
]);

const TELESCOPE_BLOCKED_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract',
  'Space', 'KeyF', 'Escape',
  'KeyP', 'KeyB', 'KeyG', 'KeyM', 'KeyV', 'KeyC', 'KeyJ', 'KeyK', 'KeyO', 'KeyZ', 'KeyU', 'KeyT', 'KeyY', 'Tab',
]);

const TELESCOPE_PAN_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

const TELESCOPE_ICON = Object.freeze({
  scope: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6.8"/><circle cx="10" cy="10" r="2.2"/><path d="M10 1.8v2.6M10 15.6v2.6M1.8 10h2.6M15.6 10h2.6"/></svg>`,
  eye: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 10s3-5.2 7.8-5.2S17.8 10 17.8 10s-3 5.2-7.8 5.2S2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.4"/></svg>`,
  camera: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.2A1.8 1.8 0 0 1 4.8 5.4h1.7l1.1-1.6h4.8l1.1 1.6h1.7A1.8 1.8 0 0 1 17 7.2v7.6a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 14.8V7.2z"/><circle cx="10" cy="10.8" r="2.8"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6"/></svg>`,
  target: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h3M13 4h3v3M16 13v3h-3M7 16H4v-3"/><circle cx="10" cy="10" r="2.1"/></svg>`,
  minus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 10h10"/></svg>`,
  plus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 5v10M5 10h10"/></svg>`,
});

const TELESCOPE_CSS = `
/* 望远镜 / 凭栏观景期间隐藏常规 HUD 杂项并保留 Toast 提示置顶可见 */
body.lz-telescope-active #lz-hud { z-index: 46 !important; pointer-events: none !important; }
body.lz-telescope-active #lz-hud > :not(.lz-toasts) { display: none !important; }
body.lz-telescope-active #lz-hud .lz-toasts { top: 82px !important; z-index: 46 !important; }
body.lz-telescope-active #lz-mp-hud,
body.lz-telescope-active #lz-day1-card,
body.lz-telescope-active #lz-interact-prompt,
body.lz-telescope-active #interact-tip { display: none !important; }

#lz-telescope-hud {
  position: fixed;
  inset: 0;
  z-index: 43;
  pointer-events: none;
  touch-action: none;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  user-select: none;
  overflow: hidden;
}
#lz-telescope-hud[hidden] { display: none !important; }

/* 光学望远镜圆形双筒遮罩（仅 optical 模式显示） */
.lz-tele-vignette {
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
}
#lz-telescope-hud.is-optical .lz-tele-vignette {
  opacity: 1;
}
.lz-tele-vignette svg {
  width: 100%;
  height: 100%;
  display: block;
}

/* 凭栏赏景轻潮四角框（仅 lookout 模式显示） */
.lz-tele-corners {
  position: fixed;
  inset: 0;
  pointer-events: none;
  display: none;
}
#lz-telescope-hud.is-lookout .lz-tele-corners {
  display: block;
}
.lz-tele-corner {
  position: fixed;
  width: 28px;
  height: 28px;
  border-color: var(--lz-lime, #ccf73a);
  border-style: solid;
  border-width: 0;
  filter: drop-shadow(1.5px 1.5px 0 #14181f);
}
.lz-tele-corner.tl { top: 20px; left: 20px; border-top-width: 3px; border-left-width: 3px; }
.lz-tele-corner.tr { top: 20px; right: 20px; border-top-width: 3px; border-right-width: 3px; }
.lz-tele-corner.bl { bottom: 108px; left: 20px; border-bottom-width: 3px; border-left-width: 3px; }
.lz-tele-corner.br { bottom: 108px; right: 20px; border-bottom-width: 3px; border-right-width: 3px; }

/* 中心精密光学分划准星 */
.lz-tele-reticle {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 220px;
  height: 220px;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.lz-tele-reticle svg {
  width: 100%;
  height: 100%;
  display: block;
}
.lz-tele-lock-brackets {
  opacity: 0.28;
  transition: opacity 0.14s ease, transform 0.16s ease;
  transform-origin: 110px 110px;
}
#lz-telescope-hud.has-lock .lz-tele-lock-brackets {
  opacity: 1;
}

/* 顶部方位罗盘与光学遥测条 */
.lz-tele-top {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 13px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.96);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
  max-width: calc(100vw - 24px);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.lz-tele-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 12px/1.1 var(--font-ui);
}
.lz-tele-mode-pill svg { width: 14px; height: 14px; flex: none; display: block; }
.lz-tele-compass-wrap {
  position: relative;
  width: 210px;
  height: 28px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  flex: none;
}
@media (max-width: 720px) {
  .lz-tele-compass-wrap { width: 132px; }
}
.lz-tele-compass-track {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  will-change: transform;
}
.lz-tele-ctick {
  position: absolute;
  top: 0;
  bottom: 0;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 3px;
  font: 800 9.5px/1 var(--font-mono, monospace);
  color: rgba(244, 246, 249, 0.62);
}
.lz-tele-ctick.is-cardinal {
  color: var(--lz-lime, #ccf73a);
  font-weight: 900;
  font-size: 10.5px;
}
.lz-tele-ctick::after {
  content: "";
  width: 1.5px;
  height: 5px;
  margin-top: 2px;
  background: currentColor;
}
.lz-tele-ctick.is-cardinal::after {
  height: 7px;
  width: 2px;
}
.lz-tele-compass-lubber {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 6px solid var(--lz-coral, #ff4d5a);
  z-index: 2;
}
.lz-tele-heading {
  font: 900 12px/1 var(--font-mono, monospace);
  color: var(--lz-ink, #14181f);
  min-width: 68px;
  text-align: center;
}
.lz-tele-sep {
  width: 1.5px;
  height: 15px;
  background: var(--lz-border-soft, #cbd5e1);
}
.lz-tele-alt {
  font: 800 11.5px/1 var(--font-mono, monospace);
  color: var(--lz-sub, #5b6675);
}
.lz-tele-zoom-readout {
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 12px/1 var(--font-display, var(--font-ui));
  letter-spacing: 0.04em;
}

/* 中心地标实时锁定徽章 */
.lz-tele-lock-chip {
  position: fixed;
  top: calc(50% + 56px);
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 13px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: transform 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
}
.lz-tele-lock-chip.is-locked {
  background: #ffffff;
  box-shadow: 4px 4px 0 var(--lz-lime, #ccf73a);
}
.lz-tele-lock-ico {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  flex: none;
  display: grid;
  place-items: center;
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lz-tele-lock-chip.is-locked .lz-tele-lock-ico {
  background: var(--lz-lime, #ccf73a);
}
.lz-tele-lock-ico svg { width: 14px; height: 14px; display: block; }
.lz-tele-lock-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.lz-tele-lock-name {
  font: 900 13.5px/1.15 var(--font-ui);
  color: var(--lz-ink, #14181f);
}
.lz-tele-lock-sub {
  font: 700 10.5px/1.15 var(--font-ui);
  color: var(--lz-sub, #5b6675);
}
.lz-tele-lock-dist {
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 12.5px/1 var(--font-mono, monospace);
}

/* 视野内可点击快速追踪地标微标 */
.lz-tele-pips {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.lz-tele-pip {
  all: unset;
  box-sizing: border-box;
  position: fixed;
  top: 0;
  left: 0;
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.25);
  font: 800 10.5px/1.1 var(--font-ui);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  will-change: transform;
  transition: background 0.12s ease;
}
.lz-tele-pip:hover {
  background: var(--lz-lime, #ccf73a);
}
.lz-tele-pip[hidden] { display: none !important; }
.lz-tele-pip-dot {
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
  background: var(--lz-lime, #ccf73a);
  border: 1.5px solid var(--lz-ink, #14181f);
  flex: none;
}
.lz-tele-pip-dist {
  font: 700 10px/1 var(--font-mono, monospace);
  color: var(--lz-sub, #5b6675);
}

/* 底部倍率 / 快门 / 退出控制坞 */
.lz-tele-bottom {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  max-width: calc(100vw - 20px);
}
.lz-tele-dock {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.96);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
  flex-wrap: wrap;
  justify-content: center;
}
.lz-tele-zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lz-tele-zbtn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  padding: 5px 9px;
  border-radius: 7px;
  font: 900 12px/1 var(--font-mono, monospace);
  color: var(--lz-sub, #5b6675);
  border: 1.5px solid transparent;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}
.lz-tele-zbtn:hover {
  color: var(--lz-ink, #14181f);
  background: #ffffff;
}
.lz-tele-zbtn.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 1.5px 1.5px 0 var(--lz-ink, #14181f);
}
.lz-tele-zstep {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  background: #ffffff;
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lz-tele-zstep:hover {
  background: var(--lz-lime-soft, #f7fee0);
}
.lz-tele-zstep svg { width: 13px; height: 13px; display: block; }
.lz-tele-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 10px;
  border: 2px solid var(--lz-ink, #14181f);
  font: 900 12.5px/1 var(--font-ui);
  white-space: nowrap;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}
.lz-tele-btn svg { width: 15px; height: 15px; flex: none; display: block; }
.lz-tele-btn.primary {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  box-shadow: 2.5px 2.5px 0 var(--lz-ink, #14181f);
}
.lz-tele-btn.primary:hover {
  background: var(--lz-lime-hi, #dbff5c);
  transform: translate(-1px, -1px);
  box-shadow: 3.5px 3.5px 0 var(--lz-ink, #14181f);
}
.lz-tele-btn.ghost {
  background: #ffffff;
  color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.16);
}
.lz-tele-btn.ghost:hover {
  background: var(--lz-surface-soft, #eef2f7);
}
.lz-tele-hint {
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(20, 24, 31, 0.92);
  color: #ffffff;
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 700 11px/1.2 var(--font-ui);
  letter-spacing: 0.01em;
  text-align: center;
}
.lz-tele-hint strong {
  color: var(--lz-lime, #ccf73a);
  font-weight: 900;
}

/* 快门闪白反馈层 */
.lz-tele-flash {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: #ffffff;
  opacity: 0;
  transition: opacity 0.2s ease-out;
  z-index: 44;
}
.lz-tele-flash.is-flashing {
  opacity: 0.72;
  transition: none;
}
body.lz-touch-active .lz-tele-hint,
body.lz-touch-active .lz-tele-kbd {
  display: none !important;
}
@media (max-height: 520px) {
  .lz-tele-top {
    top: max(6px, env(safe-area-inset-top, 0px));
    padding: 4px 10px;
    gap: 6px;
    font-size: 11px;
  }
  .lz-tele-mode-pill { padding: 2px 8px; font-size: 10.5px; }
  .lz-tele-compass-wrap { width: 120px; height: 22px; }
  .lz-tele-heading { min-width: 56px; font-size: 10.5px; }
  .lz-tele-alt { font-size: 10.5px; }
  .lz-tele-zoom-readout { padding: 2px 6px; font-size: 10.5px; }
  .lz-tele-reticle { width: 132px; height: 132px; }
  .lz-tele-lock-chip {
    top: 44px;
    padding: 4px 9px;
    gap: 6px;
    border-radius: 10px;
  }
  .lz-tele-lock-ico { width: 20px; height: 20px; }
  .lz-tele-lock-name { font-size: 11.5px; }
  .lz-tele-lock-sub { font-size: 9.5px; }
  .lz-tele-lock-dist { padding: 3px 6px; font-size: 11px; }
  .lz-tele-corner.tl, .lz-tele-corner.tr { top: 8px; width: 18px; height: 18px; }
  .lz-tele-corner.bl, .lz-tele-corner.br { bottom: 62px; width: 18px; height: 18px; }
  .lz-tele-bottom { bottom: max(8px, env(safe-area-inset-bottom, 0px)); gap: 4px; }
  .lz-tele-dock { padding: 4px 8px; gap: 6px; border-radius: 11px; }
  .lz-tele-zbtn { padding: 4px 7px; font-size: 11px; }
  .lz-tele-zstep { width: 24px; height: 24px; }
  .lz-tele-btn { padding: 5px 10px; font-size: 11px; }
  .lz-tele-hint { display: none !important; }
}
@media (max-width: 560px) {
  .lz-tele-top {
    top: max(8px, env(safe-area-inset-top, 0px));
    padding: 4px 8px;
    gap: 5px;
    max-width: calc(100vw - 14px);
    overflow: hidden;
  }
  .lz-tele-mode-pill { padding: 2px 7px; font-size: 10px; max-width: 124px; overflow: hidden; text-overflow: ellipsis; }
  .lz-tele-compass-wrap { width: 88px; height: 22px; }
  .lz-tele-heading { min-width: 48px; font-size: 10px; }
  .lz-tele-alt,
  .lz-tele-sep-alt { display: none; }
  .lz-tele-zoom-readout { padding: 2px 6px; font-size: 10px; }
  .lz-tele-bottom { bottom: max(12px, env(safe-area-inset-bottom, 0px)); max-width: calc(100vw - 16px); }
  .lz-tele-dock { padding: 6px 8px; gap: 5px; }
  .lz-tele-zbtn { padding: 4px 7px; font-size: 11px; }
  .lz-tele-btn { padding: 6px 10px; font-size: 11.5px; }
}
`;

function ensureTelescopeStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(TELESCOPE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = TELESCOPE_STYLE_ID;
  style.textContent = TELESCOPE_CSS;
  document.head.appendChild(style);
}

function escapeTelescopeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeAngleNear(angle, ref = 0) {
  let a = Number(angle) || 0;
  while (a - ref > Math.PI) a -= Math.PI * 2;
  while (a - ref < -Math.PI) a += Math.PI * 2;
  return a;
}

function formatBearingCompass(bearingDeg) {
  const b = ((Math.round(bearingDeg) % 360) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(b / 45) % 8;
  return `${String(b).padStart(3, '0')}° ${dirs[idx]}`;
}

function formatTelescopeDistance(meters) {
  const d = Math.max(0, Math.round(Number(meters) || 0));
  return `${d.toLocaleString()} m`;
}

function buildCompassTapeHtml() {
  const pxPerDeg = 2.4;
  const labels = {
    0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
    180: 'S', 225: 'SW', 270: 'W', 315: 'NW',
  };
  let html = '';
  for (let deg = -180; deg <= 540; deg += 15) {
    const norm = ((deg % 360) + 360) % 360;
    const card = labels[norm];
    const isCard = Boolean(card);
    const txt = card || (norm % 30 === 0 ? String(norm) : '');
    html += `<span class="lz-tele-ctick${isCard ? ' is-cardinal' : ''}" style="left:${(deg * pxPerDeg).toFixed(1)}px">${txt}</span>`;
  }
  return html;
}

function createTelescopeVignetteSvg() {
  return `
    <svg viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <mask id="lz-tele-ap-mask">
          <rect width="1280" height="720" fill="#ffffff"/>
          <ellipse cx="640" cy="360" rx="528" ry="304" fill="#000000"/>
        </mask>
        <radialGradient id="lz-tele-edge-grad" cx="50%" cy="50%" r="50%">
          <stop offset="82%" stop-color="rgba(14,18,26,0)"/>
          <stop offset="96%" stop-color="rgba(14,18,26,0.46)"/>
          <stop offset="100%" stop-color="rgba(14,18,26,0.88)"/>
        </radialGradient>
      </defs>
      <rect width="1280" height="720" fill="rgba(14,18,26,0.88)" mask="url(#lz-tele-ap-mask)"/>
      <ellipse cx="640" cy="360" rx="528" ry="304" fill="url(#lz-tele-edge-grad)"/>
      <ellipse cx="640" cy="360" rx="528" ry="304" fill="none" stroke="#d59f54" stroke-width="4" opacity="0.92"/>
      <ellipse cx="640" cy="360" rx="520" ry="297" fill="none" stroke="#ccf73a" stroke-width="1.4" stroke-dasharray="10 14" opacity="0.55"/>
    </svg>
  `;
}

function createTelescopeReticleSvg() {
  return `
    <svg viewBox="0 0 220 220" fill="none" aria-hidden="true">
      <circle cx="110" cy="110" r="34" stroke="rgba(255,255,255,0.68)" stroke-width="1.4" stroke-dasharray="4 4"/>
      <line x1="18" y1="110" x2="88" y2="110" stroke="#14181f" stroke-width="3" opacity="0.55"/>
      <line x1="132" y1="110" x2="202" y2="110" stroke="#14181f" stroke-width="3" opacity="0.55"/>
      <line x1="110" y1="18" x2="110" y2="88" stroke="#14181f" stroke-width="3" opacity="0.55"/>
      <line x1="110" y1="132" x2="110" y2="202" stroke="#14181f" stroke-width="3" opacity="0.55"/>
      <line x1="18" y1="110" x2="88" y2="110" stroke="#ffffff" stroke-width="1.35"/>
      <line x1="132" y1="110" x2="202" y2="110" stroke="#ffffff" stroke-width="1.35"/>
      <line x1="110" y1="18" x2="110" y2="88" stroke="#ffffff" stroke-width="1.35"/>
      <line x1="110" y1="132" x2="110" y2="202" stroke="#ffffff" stroke-width="1.35"/>
      <line x1="56" y1="106" x2="56" y2="114" stroke="#ffffff" stroke-width="1.2"/>
      <line x1="72" y1="107" x2="72" y2="113" stroke="#ffffff" stroke-width="1.2"/>
      <line x1="148" y1="107" x2="148" y2="113" stroke="#ffffff" stroke-width="1.2"/>
      <line x1="164" y1="106" x2="164" y2="114" stroke="#ffffff" stroke-width="1.2"/>
      <line x1="106" y1="56" x2="114" y2="56" stroke="#ffffff" stroke-width="1.2"/>
      <line x1="106" y1="164" x2="114" y2="164" stroke="#ffffff" stroke-width="1.2"/>
      <circle cx="110" cy="110" r="2.2" fill="#ccf73a" stroke="#14181f" stroke-width="1.2"/>
      <g class="lz-tele-lock-brackets">
        <path d="M74 88V74H88M132 74H146V88M146 132V146H132M88 146H74V132" stroke="#14181f" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M74 88V74H88M132 74H146V88M146 132V146H132M88 146H74V132" stroke="#ccf73a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </svg>
  `;
}

const RESIDENCE_WORLD_SPECS = Object.freeze({
  apt_1802: Object.freeze({
    id: 'apt_1802',
    zoneId: 'player-apartment',
    portalPos: Object.freeze([-56.0, -1.94, 356.3]),
    exitSpawnPos: Object.freeze([-56.0, -2.18, 358.2]),
    exitSpawnYaw: 0,
    viewDesc: '55.9m 东门高空江景落地窗',
  }),
  qingyun_studio: Object.freeze({
    id: 'qingyun_studio',
    zoneId: 'prop-qingyun_studio',
    portalPos: Object.freeze([-855.4, -2.18, 225.2]),
    exitSpawnPos: Object.freeze([-855.4, -2.18, 227.6]),
    exitSpawnYaw: 0,
    roomCenter: Object.freeze([-855.4, 14.5, 217.1]), // max(portalY, roomGroundY) + 14.2 = 14.5m（高于青云骑楼最高屋脊 12.13m 足足 +2.37m，零穿模！）
    roomW: 8.8,
    roomD: 6.8,
    roomH: 3.15,
    lookTarget: Object.freeze([-858.0, 4.0, 250.0]),
    viewDesc: '红砖拱窗高阁俯瞰青云早市红灯笼骑楼屋脊与老街',
  }),
  yaobu_duplex: Object.freeze({
    id: 'yaobu_duplex',
    zoneId: 'prop-yaobu_duplex',
    portalPos: Object.freeze([1045.0, -2.18, -502.0]),
    exitSpawnPos: Object.freeze([1041.8, -2.18, -502.0]),
    exitSpawnYaw: -Math.PI * 0.5,
    roomCenter: Object.freeze([1045.0, 14.3, -496.0]), // groundY(-2.2) + 16.5 = 14.3m
    roomW: 10.8,
    roomD: 8.2,
    roomH: 5.5,
    lookTarget: Object.freeze([1131.1, 22.0, -336.7]), // 直望龙城阁与文昌桥
    viewDesc: '双层挑空飞檐复式直望龙城阁与百里柳江',
  }),
  diwang_72f: Object.freeze({
    id: 'diwang_72f',
    zoneId: 'prop-diwang_72f',
    portalPos: Object.freeze([-501.0, -1.72, -780.0]), // 地王南侧花岗岩前广场（开阔无柱净空入口）
    exitSpawnPos: Object.freeze([-501.0, -1.72, -777.0]),
    exitSpawnYaw: 0,
    roomCenter: Object.freeze([-501.0, 266.0, -790.2]), // 266m 云端 72F 观景大平层（距地王南幕墙外棱 -797.29 足足 +2.19m 净空，0 穿模 270° 无遮挡）
    roomW: 13.2,
    roomD: 9.6,
    roomH: 3.7,
    lookTarget: Object.freeze([-320.0, 40.0, 320.0]), // 俯瞰人民广场、五星街、柳江九桥与马鞍山
    viewDesc: '266m 云端 270° 环幕俯瞰全城与九桥天际线',
  }),
  fengqing_yacht_cabin: Object.freeze({
    id: 'fengqing_yacht_cabin',
    zoneId: 'prop-fengqing_yacht_cabin',
    portalPos: Object.freeze([-365.0, -1.99, 498.5]), // 风情港亲水驳岸步道（陆地安全点）
    exitSpawnPos: Object.freeze([-365.0, -1.99, 495.5]),
    exitSpawnYaw: Math.PI,
    roomCenter: Object.freeze([-365.0, -3.55, 521.5]), // waterY(-5.0) + 1.45m 浮动于风情港与音乐喷泉之间水面
    roomW: 12.0,
    roomD: 7.8,
    roomH: 3.6,
    lookTarget: Object.freeze([-310.0, 8.0, 560.0]), // 正对风情港音乐喷泉与江心烟花阵地
    viewDesc: '风情港泊岸浮动游艇客厅 + 露天藤编甲板直面音乐喷泉与烟花秀',
  }),
});

const THEME_TINT_MAP = Object.freeze({
  native_oak: Object.freeze({
    wall: 0xffffff,
    solid: 0xffffff,
    fillColorDay: 0xfff8ee,
    fillColorNight: 0xffe8c8,
    fillDay: 0.46,
    fillNight: 0.94,
    lampEmissive: 0xffe4ad,
    accent: 0x00b894,
  }),
  cream_french: Object.freeze({
    wall: 0xfffaf2,
    solid: 0xfdf6ec,
    fillColorDay: 0xfff6ee,
    fillColorNight: 0xffe6d2,
    fillDay: 0.50,
    fillNight: 0.98,
    lampEmissive: 0xffedd0,
    accent: 0xf472b6,
  }),
  industrial_loft: Object.freeze({
    wall: 0xb2bac4,
    solid: 0xcbc1b6,
    fillColorDay: 0xfff1dc,
    fillColorNight: 0xffd7a3,
    fillDay: 0.48,
    fillNight: 0.96,
    lampEmissive: 0xffc478,
    accent: 0xf59e0b,
  }),
  bamboo_tea: Object.freeze({
    wall: 0xf7f0dd,
    solid: 0xe6ecd9,
    fillColorDay: 0xfff8e4,
    fillColorNight: 0xffe5b8,
    fillDay: 0.48,
    fillNight: 0.96,
    lampEmissive: 0xffe49e,
    accent: 0x65a30d,
  }),
  cyber_esports: Object.freeze({
    wall: 0x7a8ca8,
    solid: 0xb6c4da,
    fillColorDay: 0xe2f7ff,
    fillColorNight: 0xc6eeff,
    fillDay: 0.50,
    fillNight: 0.94,
    lampEmissive: 0xccf73a,
    accent: 0xccf73a,
  }),
});

/**
 * 0 动态光源室内柔和建筑漫反射补光着色器（与 1802 室共用编译缓存，确保全部地标豪宅昼夜明亮立体、绝不发黑）
 */
function injectWarmIndoorLighting(material, uniforms) {
  material.customProgramCacheKey = () => 'lz_indoor_warm_fill_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIndoorFillColor = uniforms.uIndoorFillColor;
    shader.uniforms.uIndoorFillStrength = uniforms.uIndoorFillStrength;
    shader.uniforms.uIndoorFloorY = uniforms.uIndoorFloorY;
    shader.uniforms.uIndoorRoomH = uniforms.uIndoorRoomH;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vIndoorWorldNormal;
varying vec3 vIndoorWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 lzIndoorWp = modelMatrix * vec4( transformed, 1.0 );
vIndoorWorldPos = lzIndoorWp.xyz;
vIndoorWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uIndoorFillColor;
uniform float uIndoorFillStrength;
uniform float uIndoorFloorY;
uniform float uIndoorRoomH;
varying vec3 vIndoorWorldNormal;
varying vec3 vIndoorWorldPos;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
vec3 lzN = normalize( vIndoorWorldNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );
float lzUp = clamp( lzN.y * 0.5 + 0.5, 0.0, 1.0 );
float lzCeil = smoothstep( -0.15, -0.92, lzN.y );
float lzSide = 0.08 * abs( lzN.x ) + 0.05 * lzN.z;
float lzSculpt = clamp( 0.64 + 0.34 * lzUp + 0.18 * lzCeil + lzSide, 0.44, 1.18 );
float lzH = clamp( ( vIndoorWorldPos.y - uIndoorFloorY ) / max( 1.0, uIndoorRoomH ), 0.0, 1.0 );
float lzHeightLift = mix( 0.88, 1.10, smoothstep( 0.0, 0.85, lzH ) );
totalEmissiveRadiance += diffuseColor.rgb * uIndoorFillColor * ( uIndoorFillStrength * lzSculpt * lzHeightLift );`
      );
  };
  material.needsUpdate = true;
  return material;
}

const _floorTexCache = new Map();
const _artTexCache = new Map();
const _interiorProtoCache = new Map();
const _dioramaProtoCache = new Map();
const _beaconGeoCache = new Map();

let _activeDioramaCount = 0;
let _activeInteriorCount = 0;

function disposeCachedGpuEntry(val, seen = new Set()) {
  if (!val || typeof val !== 'object' || seen.has(val)) return;
  seen.add(val);
  if (val.isBufferGeometry || val.isTexture) {
    if (typeof val.dispose === 'function') {
      try {
        val.dispose();
      } catch {
        /* ignore */
      }
    }
    return;
  }
  if (val instanceof Map) {
    for (const v of val.values()) disposeCachedGpuEntry(v, seen);
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) disposeCachedGpuEntry(val[i], seen);
    return;
  }
  for (const v of Object.values(val)) {
    if (v && typeof v === 'object') disposeCachedGpuEntry(v, seen);
  }
}

function clearGpuCacheMap(map) {
  if (!map || map.size === 0) return;
  const seen = new Set();
  for (const v of map.values()) disposeCachedGpuEntry(v, seen);
  map.clear();
}

function pruneUnusedRealEstateCaches() {
  if (_activeDioramaCount <= 0 && _dioramaProtoCache.size > 0) {
    clearGpuCacheMap(_dioramaProtoCache);
  }
  if (_activeInteriorCount <= 0) {
    if (_interiorProtoCache.size > 0) clearGpuCacheMap(_interiorProtoCache);
    if (_artTexCache.size > 0) clearGpuCacheMap(_artTexCache);
  }
  if (_activeDioramaCount <= 0 && _activeInteriorCount <= 0 && _floorTexCache.size > 0) {
    clearGpuCacheMap(_floorTexCache);
  }
}

function sampleGroundHeight(mapCtx, x, z, fallbackY = -2.18) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const h = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(h)) return h;
  }
  if (mapCtx && typeof mapCtx.sampleGroundY === 'function') {
    const h = mapCtx.sampleGroundY(x, z);
    if (Number.isFinite(h)) return h;
  }
  return fallbackY;
}

function makeFallbackTex(r, g, b) {
  const data = new Uint8Array([r, g, b, 255]);
  const t = new THREE.DataTexture(data, 1, 1);
  t.needsUpdate = true;
  return markShared(t);
}

/**
 * 1802 级高频程序化地面贴图（全共享缓存）
 */
function makeFloorTexture(styleKey) {
  return getOrCreateCached(_floorTexCache, `${styleKey}_v2`, () => {
    const surf = createScaledCanvas2D(512, 512);
    if (!surf) return makeFallbackTex(205, 178, 146);
    const { canvas, ctx } = surf;

    if (styleKey === 'qingyun_oak') {
      // 青云骑楼：人字拼暖橡木实木地板（1802 同级纤维细节）
      ctx.fillStyle = '#bc8f61';
      ctx.fillRect(0, 0, 512, 512);
      const tones = ['#ca9d70', '#c09164', '#cfa478', '#b68759', '#c5986a', '#d3aa7f'];
      const colW = 64;
      const rowH = 32;
      let idx = 0;
      for (let col = -1; col <= 8; col++) {
        const dir = col % 2 === 0 ? 1 : -1;
        const x0 = col * colW;
        for (let row = -2; row <= 18; row++) {
          const y0 = row * rowH;
          const tone = tones[(idx * 7 + col * 3 + row * 5 + 99) % tones.length];
          idx++;
          ctx.save();
          ctx.beginPath();
          if (dir === 1) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + colW, y0 + rowH);
            ctx.lineTo(x0 + colW, y0 + rowH * 2);
            ctx.lineTo(x0, y0 + rowH);
          } else {
            ctx.moveTo(x0, y0 + rowH);
            ctx.lineTo(x0 + colW, y0);
            ctx.lineTo(x0 + colW, y0 + rowH);
            ctx.lineTo(x0, y0 + rowH * 2);
          }
          ctx.closePath();
          ctx.fillStyle = tone;
          ctx.fill();
          ctx.clip();
          ctx.strokeStyle = 'rgba(92, 58, 28, 0.14)';
          ctx.lineWidth = 1.2;
          for (let g = 0; g < 5; g++) {
            const gy = y0 + g * 9 - 4;
            ctx.beginPath();
            if (dir === 1) {
              ctx.moveTo(x0 - 4, gy);
              ctx.lineTo(x0 + colW + 4, gy + rowH);
            } else {
              ctx.moveTo(x0 - 4, gy + rowH);
              ctx.lineTo(x0 + colW + 4, gy);
            }
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(72, 46, 22, 0.34)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (styleKey === 'qingyun_mosaic') {
      // 青云玄关：岭南复古青绿红砖几何马赛克花砖
      ctx.fillStyle = '#efe7d7';
      ctx.fillRect(0, 0, 512, 512);
      const cell = 64;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const x = c * cell;
          const y = r * cell;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f4ede0' : '#e6dcc8';
          ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
          ctx.strokeStyle = 'rgba(45, 98, 83, 0.36)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 6, y + 6, cell - 12, cell - 12);
          // 岭南菱花四叶中心纹
          const mx = x + cell * 0.5;
          const my = y + cell * 0.5;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#2d6253' : '#b85a43';
          ctx.beginPath();
          ctx.moveTo(mx, my - 15);
          ctx.lineTo(mx + 15, my);
          ctx.lineTo(mx, my + 15);
          ctx.lineTo(mx - 15, my);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f4ede0';
          ctx.beginPath();
          ctx.arc(mx, my, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (styleKey === 'yaobu_timber') {
      // 窑埠复式：温润新中式宽幅胡桃实木拼板（带天然木节与细腻顺纹）
      ctx.fillStyle = '#8b6344';
      ctx.fillRect(0, 0, 512, 512);
      const tones = ['#976d4d', '#865f40', '#a17755', '#7c5639', '#8f6647'];
      const plankH = 32;
      for (let r = 0; r < 16; r++) {
        const y = r * plankH;
        const offset = (r % 3) * 165;
        ctx.fillStyle = tones[r % tones.length];
        ctx.fillRect(0, y + 1, 512, plankH - 2);
        // 细木纤维
        ctx.strokeStyle = 'rgba(46, 26, 14, 0.16)';
        ctx.lineWidth = 1.1;
        for (let g = 0; g < 4; g++) {
          ctx.beginPath();
          ctx.moveTo(0, y + 5 + g * 7);
          ctx.bezierCurveTo(170, y + 3 + g * 7, 340, y + 8 + g * 7, 512, y + 5 + g * 7);
          ctx.stroke();
        }
        // 板间暗缝与端接缝
        ctx.fillStyle = 'rgba(38, 22, 12, 0.45)';
        ctx.fillRect(0, y, 512, 2);
        ctx.fillRect((offset + 80) % 512, y, 2, plankH);
      }
    } else if (styleKey === 'diwang_calacatta') {
      // 地王 72F：高光鱼肚白卡拉卡塔（Calacatta）鎏金矿脉大理石大板
      ctx.fillStyle = '#f3efe8';
      ctx.fillRect(0, 0, 512, 512);
      const tile = 256;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const x = c * tile;
          const y = r * tile;
          const grad = ctx.createLinearGradient(x, y, x + tile, y + tile);
          grad.addColorStop(0, (r + c) % 2 === 0 ? '#f7f4ee' : '#f1ece4');
          grad.addColorStop(1, (r + c) % 2 === 0 ? '#ece6dc' : '#f5f1ea');
          ctx.fillStyle = grad;
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
      // 柔和冷灰宽脉
      for (let i = 0; i < 6; i++) {
        const sy = i * 92 + 18;
        ctx.strokeStyle = 'rgba(136, 142, 152, 0.22)';
        ctx.lineWidth = 8 + (i % 3) * 4;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.bezierCurveTo(140, sy - 26, 330, sy + 42, 512, sy - 14);
        ctx.stroke();
        // 精致香槟金细矿脉
        ctx.strokeStyle = 'rgba(202, 166, 98, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, sy + 4);
        ctx.bezierCurveTo(150, sy - 20, 340, sy + 46, 512, sy - 10);
        ctx.stroke();
      }
      // 大板极细拼缝
      ctx.strokeStyle = 'rgba(160, 154, 144, 0.36)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 254, 254);
      ctx.strokeRect(257, 1, 254, 254);
      ctx.strokeRect(1, 257, 254, 254);
      ctx.strokeRect(257, 257, 254, 254);
    } else {
      // 风情港游艇舱：经典游艇缅甸柚木 + 乌黑海事防水嵌缝条 + 微黄铜钉点
      ctx.fillStyle = '#c18e58';
      ctx.fillRect(0, 0, 512, 512);
      const planks = ['#c99660', '#be8a54', '#d09f6a', '#b6814c'];
      const colW = 512 / 12;
      for (let c = 0; c < 12; c++) {
        const x = c * colW;
        ctx.fillStyle = planks[c % planks.length];
        ctx.fillRect(x + 3, 0, colW - 3, 512);
        // 细腻柚木直纹
        ctx.strokeStyle = 'rgba(92, 56, 24, 0.16)';
        ctx.lineWidth = 1;
        for (let g = 1; g <= 3; g++) {
          ctx.beginPath();
          ctx.moveTo(x + 3 + g * 9, 0);
          ctx.lineTo(x + 3 + g * 9, 512);
          ctx.stroke();
        }
        // 深炭黑橡胶海事嵌缝条
        ctx.fillStyle = '#1f232a';
        ctx.fillRect(x, 0, 3.2, 512);
        // 端部横向嵌缝 + 铜栓钉
        const jy = ((c * 137) % 380) + 64;
        ctx.fillRect(x, jy, colW, 2.5);
        ctx.fillStyle = '#d4b472';
        ctx.beginPath();
        ctx.arc(x + colW * 0.5, jy - 8, 2.2, 0, Math.PI * 2);
        ctx.arc(x + colW * 0.5, jy + 10, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (styleKey === 'qingyun_mosaic') {
      tex.repeat.set(1.5, 1.1);
    } else if (styleKey === 'diwang_calacatta') {
      tex.repeat.set(4.0, 3.0);
    } else {
      tex.repeat.set(3.6, 2.8);
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 }));
  });
}

/**
 * 定制地标装饰挂画 CanvasTexture（零外部图床依赖，全共享缓存）
 */
function makeWallArtTexture(artKey) {
  return getOrCreateCached(_artTexCache, `art_${artKey}_v1`, () => {
    const surf = createScaledCanvas2D(384, 256);
    if (!surf) return makeFallbackTex(235, 224, 205);
    const { canvas, ctx } = surf;

    if (artKey === 'qingyun_street') {
      // 青云老街骑楼版画
      ctx.fillStyle = '#f8f0df';
      ctx.fillRect(0, 0, 384, 256);
      const sky = ctx.createLinearGradient(0, 0, 0, 170);
      sky.addColorStop(0, '#f5c78e');
      sky.addColorStop(1, '#fae7c8');
      ctx.fillStyle = sky;
      ctx.fillRect(16, 16, 352, 224);
      ctx.fillStyle = '#b95a42';
      ctx.fillRect(46, 86, 292, 134);
      ctx.fillStyle = '#f8f0df';
      for (let i = 0; i < 4; i++) {
        const ax = 76 + i * 68;
        ctx.beginPath();
        ctx.arc(ax + 20, 152, 22, Math.PI, 0);
        ctx.lineTo(ax + 42, 220);
        ctx.lineTo(ax - 2, 220);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#d93829';
        ctx.beginPath();
        ctx.arc(ax + 20, 146, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8f0df';
      }
      ctx.fillStyle = '#2d6253';
      ctx.fillRect(46, 74, 292, 16);
      ctx.fillStyle = '#f8f0df';
      ctx.font = 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('青云老街 · 骑楼晨烟', 192, 54);
    } else if (artKey === 'yaobu_ink') {
      // 窑埠水墨喀斯特峰林 + 龙城阁意象
      ctx.fillStyle = '#f2ead8';
      ctx.fillRect(0, 0, 384, 256);
      ctx.fillStyle = 'rgba(54, 74, 70, 0.25)';
      ctx.beginPath();
      ctx.moveTo(16, 195);
      ctx.quadraticCurveTo(92, 62, 165, 168);
      ctx.quadraticCurveTo(232, 48, 302, 156);
      ctx.quadraticCurveTo(340, 110, 368, 195);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(34, 52, 50, 0.52)';
      ctx.beginPath();
      ctx.moveTo(16, 214);
      ctx.quadraticCurveTo(120, 108, 212, 186);
      ctx.quadraticCurveTo(290, 96, 368, 214);
      ctx.closePath();
      ctx.fill();
      // 暖红印章
      ctx.fillStyle = '#c43e2d';
      ctx.fillRect(322, 34, 26, 26);
      ctx.fillStyle = '#f2ead8';
      ctx.font = 'bold 14px "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText('柳', 335, 52);
      // 淡墨江波
      ctx.strokeStyle = 'rgba(45, 98, 83, 0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(48 + i * 26, 224 + i * 7);
        ctx.lineTo(310 - i * 32, 224 + i * 7);
        ctx.stroke();
      }
    } else if (artKey === 'diwang_gold') {
      // 地王云端：现代极简黑金几何抽象画
      ctx.fillStyle = '#f7f4ee';
      ctx.fillRect(0, 0, 384, 256);
      ctx.fillStyle = '#1d2430';
      ctx.fillRect(28, 28, 146, 200);
      ctx.fillStyle = '#d4af63';
      ctx.beginPath();
      ctx.arc(224, 128, 68, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1d2430';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(88, 196);
      ctx.lineTo(344, 58);
      ctx.stroke();
      ctx.fillStyle = '#ccf73a';
      ctx.fillRect(306, 174, 44, 44);
    } else {
      // 风情港游艇：百里柳江复古海图
      ctx.fillStyle = '#f3ede0';
      ctx.fillRect(0, 0, 384, 256);
      ctx.strokeStyle = '#1f3654';
      ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, 356, 228);
      // 柳江 U 形大弯
      ctx.strokeStyle = '#2d8da6';
      ctx.lineWidth = 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(46, 62);
      ctx.bezierCurveTo(100, 210, 284, 210, 338, 62);
      ctx.stroke();
      // 罗盘玫瑰
      ctx.strokeStyle = '#b48a46';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(192, 92, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(192, 56);
      ctx.lineTo(192, 128);
      ctx.moveTo(156, 92);
      ctx.lineTo(228, 92);
      ctx.stroke();
      ctx.fillStyle = '#1f3654';
      ctx.font = 'bold 14px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LIUJIANG YACHT CLUB · N24°19\'', 192, 226);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 }));
  });
}

function createPlaceholderPhotoTex(label, sub, bgHex) {
  return getOrCreateCached(_artTexCache, `photo_placeholder_${label}`, () => {
    const surf = createScaledCanvas2D(384, 240);
    if (!surf) return makeFallbackTex(220, 232, 242);
    const { canvas, ctx } = surf;
    const g = ctx.createLinearGradient(0, 0, 0, 240);
    g.addColorStop(0, bgHex);
    g.addColorStop(0.72, '#d8ece6');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 384, 240);
    ctx.fillStyle = '#264653';
    ctx.beginPath();
    ctx.moveTo(0, 178);
    ctx.quadraticCurveTo(95, 92, 196, 148);
    ctx.quadraticCurveTo(290, 88, 384, 152);
    ctx.lineTo(384, 186);
    ctx.lineTo(0, 186);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 182, 384, 58);
    ctx.fillStyle = '#14181f';
    ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(label, 14, 206);
    ctx.fillStyle = '#5b6675';
    ctx.font = '600 12px "PingFang SC", sans-serif';
    ctx.fillText(sub, 14, 227);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true }));
  });
}

// =========================================================================
// 1802 级建筑与软装构造原语
// =========================================================================

function pushBox(entries, matKey, w, h, d, x, y, z, color, rot = null) {
  entries.push({
    geo: new THREE.BoxGeometry(w, h, d),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

function pushCushion(entries, matKey, w, h, d, radius, x, y, z, color, rot = null) {
  const safeR = Math.min(radius, w * 0.42, h * 0.42, d * 0.42);
  entries.push({
    geo: new RoundedBoxGeometry(w, h, d, 1, safeR),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

function pushCyl(entries, matKey, rt, rb, h, segs, x, y, z, color, rot = null) {
  entries.push({
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

function pushTorus(entries, matKey, radius, tube, radSegs, tubSegs, x, y, z, color, rot = null) {
  entries.push({
    geo: new THREE.TorusGeometry(radius, tube, radSegs, tubSegs),
    matKey,
    pos: [x, y, z],
    rot: rot || undefined,
    color,
    disposeSource: true,
  });
}

/**
 * 1802 同款连续波浪褶皱垂坠布帘（置于 soft 非阻挡合批桶中）
 */
function pushCurtain(entries, matKey, centerX, centerZ, width, yBot, yTop, color, axis = 'z', faceSign = 1) {
  const positions = [];
  const indices = [];
  const folds = 20;
  for (let i = 0; i <= folds; i++) {
    const u = i / folds - 0.5;
    const wave = Math.cos((i * Math.PI) / 2);
    if (axis === 'z') {
      positions.push(
        centerX + u * width,
        yBot + wave * 0.016,
        centerZ + faceSign * wave * 0.075,
        centerX + u * width * 0.86,
        yTop,
        centerZ + faceSign * wave * 0.048,
      );
    } else {
      positions.push(
        centerX + faceSign * wave * 0.075,
        yBot + wave * 0.016,
        centerZ + u * width,
        centerX + faceSign * wave * 0.048,
        yTop,
        centerZ + u * width * 0.86,
      );
    }
    if (i < folds) {
      indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  entries.push({ geo, matKey, pos: [0, 0, 0], color, disposeSource: true });
}

/**
 * 1802 同款编织地毯 + 双条滚边（置于 soft 非阻挡合批桶中，支持 1F/2F 任意楼层高度 yBase）
 */
function pushWovenRug(entries, lx, lz, w, d, baseCol, borderCol, stripeCol, yBase = 0) {
  pushBox(entries, 'soft', w, 0.022, d, lx, yBase + 0.012, lz, baseCol);
  pushBox(entries, 'soft', w - 0.16, 0.008, 0.04, lx, yBase + 0.026, lz - d * 0.5 + 0.14, borderCol);
  pushBox(entries, 'soft', w - 0.16, 0.008, 0.04, lx, yBase + 0.026, lz + d * 0.5 - 0.14, borderCol);
  pushBox(entries, 'soft', 0.04, 0.008, d - 0.16, lx - w * 0.5 + 0.14, yBase + 0.026, lz, borderCol);
  pushBox(entries, 'soft', 0.04, 0.008, d - 0.16, lx + w * 0.5 - 0.14, yBase + 0.026, lz, borderCol);
  if (stripeCol != null) {
    pushBox(entries, 'soft', w - 0.36, 0.006, 0.022, lx, yBase + 0.027, lz - d * 0.5 + 0.24, stripeCol);
    pushBox(entries, 'soft', w - 0.36, 0.006, 0.022, lx, yBase + 0.027, lz + d * 0.5 - 0.24, stripeCol);
  }
}

/**
 * 1802 同款雕塑感室内盆栽（陶盆/釉盆 + 多枝茎 + 八面体舒展叶片）
 */
function pushPottedPlant(entries, matKey, lx, yBase, lz, potCol, leafA, leafB, scale = 1.0) {
  const s = scale;
  pushCyl(entries, matKey, 0.22 * s, 0.16 * s, 0.46 * s, 12, lx, yBase + 0.23 * s, lz, potCol);
  pushCyl(entries, matKey, 0.20 * s, 0.20 * s, 0.03 * s, 12, lx, yBase + 0.45 * s, lz, 0x3b2c22);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.38;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const stemH = (0.42 + (i % 3) * 0.18) * s;
    pushCyl(
      entries,
      matKey,
      0.011 * s,
      0.015 * s,
      stemH,
      5,
      lx + dx * 0.09 * s,
      yBase + 0.42 * s + stemH * 0.46,
      lz + dz * 0.09 * s,
      leafB,
      [dz * 0.24, 0, -dx * 0.24],
    );
    entries.push({
      geo: new THREE.OctahedronGeometry(0.22 * s),
      matKey,
      pos: [lx + dx * 0.20 * s, yBase + 0.46 * s + stemH * 0.94, lz + dz * 0.20 * s],
      scale: [1, 0.26, 0.58],
      rot: [0.14, -angle, 0.22],
      color: i % 2 === 0 ? leafA : leafB,
      disposeSource: true,
    });
  }
}

/**
 * 精工功夫茶具套组（黑檀茶盘 + 青瓷茶壶 + 4 盏品茗杯 + 茶叶罐）
 */
function pushPorcelainTeaSet(entries, matKey, lx, yTop, lz, glazeCol = 0xdbe9e2) {
  pushBox(entries, matKey, 0.66, 0.035, 0.42, lx, yTop + 0.018, lz, 0x3a261c);
  // 瓷壶身 + 盖钮 + 壶嘴
  pushCyl(entries, matKey, 0.052, 0.068, 0.095, 12, lx - 0.12, yTop + 0.082, lz - 0.03, glazeCol);
  pushCyl(entries, matKey, 0.016, 0.018, 0.022, 8, lx - 0.12, yTop + 0.138, lz - 0.03, 0xb88f4c);
  pushCyl(entries, matKey, 0.011, 0.016, 0.075, 6, lx - 0.055, yTop + 0.09, lz - 0.03, glazeCol, [0, 0, -0.95]);
  // 4 盏小瓷杯
  for (const [dx, dz] of [
    [0.06, -0.08],
    [0.18, -0.08],
    [0.06, 0.08],
    [0.18, 0.08],
  ]) {
    pushCyl(entries, matKey, 0.026, 0.018, 0.038, 10, lx + dx, yTop + 0.052, lz + dz, 0xf8f3e8);
  }
  // 茶叶罐
  pushCyl(entries, matKey, 0.044, 0.046, 0.11, 10, lx - 0.24, yTop + 0.088, lz + 0.09, 0x2c6e5f);
  pushCyl(entries, matKey, 0.046, 0.046, 0.02, 10, lx - 0.24, yTop + 0.148, lz + 0.09, 0xd4b064);
}

/**
 * 游艇 / 云端香槟冰桶 + 香槟瓶 + 双高脚杯
 */
function pushChampagneBucket(entries, matKey, lx, yTop, lz) {
  // 镀金冰桶
  pushCyl(entries, matKey, 0.115, 0.082, 0.22, 14, lx, yTop + 0.11, lz, 0xd9b86c);
  pushCyl(entries, matKey, 0.105, 0.105, 0.02, 12, lx, yTop + 0.215, lz, 0xe8f4fb);
  // 倾斜香槟瓶
  pushCyl(entries, matKey, 0.034, 0.040, 0.22, 10, lx + 0.02, yTop + 0.24, lz, 0x1d4d38, [0, 0, -0.22]);
  pushCyl(entries, matKey, 0.014, 0.024, 0.11, 8, lx + 0.045, yTop + 0.37, lz, 0xd9b86c, [0, 0, -0.22]);
  // 2 支香槟笛杯
  for (const dx of [0.19, 0.28]) {
    pushCyl(entries, matKey, 0.024, 0.026, 0.01, 8, lx + dx, yTop + 0.005, lz + 0.04, 0xd9b86c);
    pushCyl(entries, matKey, 0.005, 0.005, 0.10, 6, lx + dx, yTop + 0.055, lz + 0.04, 0xe4eef6);
    pushCyl(entries, matKey, 0.024, 0.015, 0.11, 10, lx + dx, yTop + 0.145, lz + 0.04, 0xf6ebd0);
  }
}

// =========================================================================
// 全房产 1:1 共享精装家具 / 生态水族箱 / 11 件典藏摆件 / 荣誉奖杯 / 车模墙 / 居民铭牌
// =========================================================================

const RESIDENCE_TRANSITION_META = Object.freeze({
  apt_1802: Object.freeze({
    propertyId: 'apt_1802',
    name: '柳江湾景公寓 1802 室',
    shortLabel: '1802 江景公寓',
    floorFrom: '1F',
    floorMid: '6F',
    floorNear: '12F',
    floorTo: '18F',
    statusInit: '正在直达 1802 室 · 江景落地窗已就绪',
    statusMid: '观光电梯上行中 · 俯瞰文惠桥',
    statusNear: '正在打开 1802 室入户门',
    statusDone: '已抵达 1802 室 · 欢迎入住',
    welcomeToast: '欢迎回到 柳江湾景公寓 1802 室',
  }),
  qingyun_studio: Object.freeze({
    propertyId: 'qingyun_studio',
    name: '青云老街 · 骑楼复古 Studio',
    shortLabel: '青云骑楼 Studio',
    floorFrom: '老街',
    floorMid: '骑楼',
    floorNear: '3F',
    floorTo: '青云高阁',
    statusInit: '正在前往青云老街 · 骑楼复古 Studio',
    statusMid: '穿过青云早市红灯笼骑楼长廊',
    statusNear: '推开复古墨绿百叶木门',
    statusDone: '已抵达青云骑楼 · 欢迎回家',
    welcomeToast: '欢迎回到 青云老街 · 骑楼复古 Studio',
  }),
  yaobu_duplex: Object.freeze({
    propertyId: 'yaobu_duplex',
    name: '窑埠古镇 · 临江双层复式民宿',
    shortLabel: '窑埠临江复式',
    floorFrom: '古镇',
    floorMid: '檐廊',
    floorNear: '1F/2F',
    floorTo: '飞檐复式',
    statusInit: '正在前往窑埠古镇 · 飞檐复式',
    statusMid: '漫步窑埠青瓦飞檐与临江回廊',
    statusNear: '正在开启双开中式雕花入户门',
    statusDone: '已抵达窑埠临江复式 · 欢迎回家',
    welcomeToast: '欢迎回到 窑埠古镇 · 临江双层复式民宿',
  }),
  diwang_72f: Object.freeze({
    propertyId: 'diwang_72f',
    name: '地王 303m · 云端 72F 天际大平层',
    shortLabel: '地王 72F 云端',
    floorFrom: '1F',
    floorMid: '36F',
    floorNear: '62F',
    floorTo: '72F',
    statusInit: '专属高速梯直达 72F · 266m 云端大平层',
    statusMid: '高速电梯破云攀升 · 俯瞰人民广场与柳江九桥',
    statusNear: '正在开启 72F 香槟金私梯双开门',
    statusDone: '已抵达 72F · 266m 云端大平层 · 欢迎回家',
    welcomeToast: '欢迎回到 地王 303m · 云端 72F 天际大平层',
  }),
  fengqing_yacht_cabin: Object.freeze({
    propertyId: 'fengqing_yacht_cabin',
    name: '百里柳江 · 泊岸私家游艇舱',
    shortLabel: '风情港游艇舱',
    floorFrom: '码头',
    floorMid: '舷梯',
    floorNear: '主甲板',
    floorTo: '游艇舱',
    statusInit: '正在登船前往风情港泊位 · 私家游艇舱',
    statusMid: '沿风情港亲水驳岸踏上私人柚木舷梯',
    statusNear: '正在开启游艇沙龙舷梯门',
    statusDone: '已登临风情港泊位 · 私家游艇舱 · 欢迎归航',
    welcomeToast: '欢迎回到 百里柳江 · 泊岸私家游艇舱',
  }),
});

const RESIDENCE_AQUARIUM_LIGHT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'daylight',
    label: '日光澄澈',
    topHex: '#92f5ea',
    midHex: '#157c80',
    botHex: '#07353d',
    bloomRgba: 'rgba(224, 255, 248, 0.64)',
    mistRgba: 'rgba(186, 252, 244, 0.36)',
    ledColor: 0xf0fffb,
    surfaceColor: 0xbafaf0,
    trimColor: 0xccf73a,
    kickColor: 0xffdea6,
  }),
  Object.freeze({
    id: 'bauhinia',
    label: '紫荆霓虹',
    topHex: '#ff9ad0',
    midHex: '#5a2d7a',
    botHex: '#190b34',
    bloomRgba: 'rgba(255, 198, 234, 0.60)',
    mistRgba: 'rgba(244, 150, 210, 0.34)',
    ledColor: 0xffd6ee,
    surfaceColor: 0xf7b2dc,
    trimColor: 0xf472b6,
    kickColor: 0xf472b6,
  }),
  Object.freeze({
    id: 'nightblue',
    label: '柳江夜蓝',
    topHex: '#46baf0',
    midHex: '#0e427c',
    botHex: '#041736',
    bloomRgba: 'rgba(166, 232, 255, 0.58)',
    mistRgba: 'rgba(128, 214, 255, 0.34)',
    ledColor: 0xb8eaff,
    surfaceColor: 0x90deff,
    trimColor: 0x38bdf8,
    kickColor: 0x8ad8ff,
  }),
]);

const RESIDENCE_AQUARIUM_TIERS = Object.freeze({
  tank_8: Object.freeze({ id: 'tank_8', slots: 8, scaleX: 0.84, tankScaleY: 0.90, halfW: 0.65, swimHalfX: 0.50 }),
  tank_12: Object.freeze({ id: 'tank_12', slots: 12, scaleX: 0.96, tankScaleY: 1.00, halfW: 0.74, swimHalfX: 0.58 }),
  tank_18: Object.freeze({ id: 'tank_18', slots: 18, scaleX: 1.08, tankScaleY: 1.10, halfW: 0.83, swimHalfX: 0.66 }),
  tank_24: Object.freeze({ id: 'tank_24', slots: 24, scaleX: 1.20, tankScaleY: 1.20, halfW: 0.92, swimHalfX: 0.74 }),
});

function normalizeResidenceAquariumTier(tierIdOrSlots) {
  if (typeof tierIdOrSlots === 'number') {
    if (tierIdOrSlots >= 24) return 'tank_24';
    if (tierIdOrSlots >= 18) return 'tank_18';
    if (tierIdOrSlots >= 12) return 'tank_12';
    return 'tank_8';
  }
  const s = String(tierIdOrSlots || '').trim().toLowerCase();
  if (s === 'tank_24' || s === '24') return 'tank_24';
  if (s === 'tank_18' || s === '18') return 'tank_18';
  if (s === 'tank_12' || s === '12') return 'tank_12';
  return 'tank_8';
}

const RESIDENCE_DECOR_KEYS = Object.freeze([
  'decor_wuling_model',
  'decor_bauhinia_vase',
  'decor_vinyl_player',
  'decor_champion_fridge',
  'trophy_river_bell',
  'decor_rush_wuling_trophy',
  'decor_firework_globe',
  'decor_wenhui_lamp',
  'decor_countach_gold_statue',
  'decor_longcheng_dragon',
  'decor_bauhinia_crystal',
]);

const TABLETOP_DECOR_SLOTS = Object.freeze([
  // Top tier (y = 0.935m, eye-level showcase)
  Object.freeze({ id: 'decor_vinyl_player', x: -0.62, y: 0.935, z: 0.0 }),
  Object.freeze({ id: 'decor_wenhui_lamp', x: -0.30, y: 0.935, z: 0.0 }),
  Object.freeze({ id: 'decor_bauhinia_crystal', x: 0.0, y: 0.935, z: 0.0 }),
  Object.freeze({ id: 'decor_firework_globe', x: 0.30, y: 0.935, z: 0.0 }),
  Object.freeze({ id: 'decor_bauhinia_vase', x: 0.62, y: 0.935, z: 0.0 }),
  // Lower gallery tier (y = 0.565m)
  Object.freeze({ id: 'decor_wuling_model', x: -0.62, y: 0.565, z: 0.0 }),
  Object.freeze({ id: 'decor_rush_wuling_trophy', x: -0.30, y: 0.565, z: 0.0 }),
  Object.freeze({ id: 'decor_countach_gold_statue', x: 0.0, y: 0.565, z: 0.0 }),
  Object.freeze({ id: 'decor_longcheng_dragon', x: 0.30, y: 0.565, z: 0.0 }),
  Object.freeze({ id: 'trophy_river_bell', x: 0.62, y: 0.565, z: 0.0 }),
]);

const RESIDENCE_MINI_CAR_PALETTE = Object.freeze({
  countach: Object.freeze({ body: 0xffd12a, cabin: 0x1e2530, trim: 0xff4d5a, sport: true }),
  nvision74: Object.freeze({ body: 0xd0d8e4, cabin: 0x18202b, trim: 0xff4d5a, sport: true }),
  ae86: Object.freeze({ body: 0xf8f8f5, cabin: 0x1b1e24, trim: 0x14181f, sport: true }),
  rx7: Object.freeze({ body: 0xf97316, cabin: 0x1a1e25, trim: 0xfef08a, sport: true }),
  r34: Object.freeze({ body: 0x2563eb, cabin: 0x181e28, trim: 0xccf73a, sport: true }),
  gtr: Object.freeze({ body: 0x2563eb, cabin: 0x181e28, trim: 0xccf73a, sport: true }),
  silvershuttle: Object.freeze({ body: 0xdbe4ef, cabin: 0x1a222d, trim: 0x38bdf8, sport: true }),
  kaneda: Object.freeze({ body: 0xd92d36, cabin: 0x1c212b, trim: 0xccf73a, sport: true }),
  ninjah2: Object.freeze({ body: 0x1c242b, cabin: 0x10b981, trim: 0xccf73a, sport: true }),
  fatboy: Object.freeze({ body: 0x2b323d, cabin: 0xd4b26a, trim: 0xc8ccd4, sport: false }),
  cb400: Object.freeze({ body: 0xd8323c, cabin: 0xf8fafc, trim: 0xd8b464, sport: false }),
  citymoto: Object.freeze({ body: 0x387c70, cabin: 0x232931, trim: 0xf4dfaf, sport: false }),
  miniev: Object.freeze({ body: 0xf2aec4, cabin: 0xf8f6ef, trim: 0x3ec47b, sport: false }),
  e100: Object.freeze({ body: 0x38bdf8, cabin: 0xf4f6f9, trim: 0xccf73a, sport: false }),
  baojune100: Object.freeze({ body: 0x38bdf8, cabin: 0xf4f6f9, trim: 0xccf73a, sport: false }),
  nightvan: Object.freeze({ body: 0xf59e0b, cabin: 0x222933, trim: 0xff4d5a, sport: false }),
  flowertruck: Object.freeze({ body: 0xf472b6, cabin: 0xfff5f8, trim: 0x00b894, sport: false }),
  yepcamp: Object.freeze({ body: 0x4d7c5c, cabin: 0xf4efe2, trim: 0xf59e0b, sport: false }),
  vespa: Object.freeze({ body: 0xa8c6a6, cabin: 0x6e472d, trim: 0xf4dfaf, sport: false }),
  supercub: Object.freeze({ body: 0x4e8ca8, cabin: 0xf4efe2, trim: 0xd59f54, sport: false }),
  ninebot: Object.freeze({ body: 0xf4f6f9, cabin: 0x14181f, trim: 0xccf73a, sport: false }),
  porsche911: Object.freeze({ body: 0xe63946, cabin: 0x1c212b, trim: 0xf1faee, sport: true }),
  supra: Object.freeze({ body: 0x10b981, cabin: 0x182026, trim: 0xccf73a, sport: true }),
  civic: Object.freeze({ body: 0xf4f6f9, cabin: 0x1e2430, trim: 0xef4444, sport: true }),
});

// 零每帧 GC 游鱼与微泡复用暂存向量
const _resAqDummy = new THREE.Object3D();

function shortestAngleDiffRad(from, to) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function makeAquariumBackdropTexture(preset) {
  return getOrCreateCached(_artTexCache, `res_aq_bg_${preset.id}_v1`, () => {
    const surf = createScaledCanvas2D(512, 256);
    if (!surf) return makeFallbackTex(20, 120, 128);
    const { canvas, ctx: g } = surf;
    const bg = g.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#eefefb');
    bg.addColorStop(0.12, preset.topHex);
    bg.addColorStop(0.46, preset.midHex);
    bg.addColorStop(0.84, preset.botHex);
    bg.addColorStop(1, '#04141b');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 256);

    const bloom = g.createRadialGradient(256, 10, 20, 256, 54, 285);
    bloom.addColorStop(0, preset.bloomRgba);
    bloom.addColorStop(0.45, preset.mistRgba);
    bloom.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = bloom;
    g.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 6; i++) {
      const rx = 56 + i * 80;
      const spread = 16 + (i % 3) * 9;
      const beam = g.createLinearGradient(rx, 0, rx - 30, 220);
      beam.addColorStop(0, `rgba(255,255,255,${0.14 + (i % 2) * 0.05})`);
      beam.addColorStop(0.6, 'rgba(225,255,250,0.04)');
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(rx - spread * 0.5, 0);
      g.lineTo(rx + spread * 0.8, 0);
      g.lineTo(rx - spread * 0.2 - 20, 224);
      g.lineTo(rx - spread * 1.4 - 24, 224);
      g.closePath();
      g.fill();
    }

    // 远景柳江青龙石山影轮廓
    g.fillStyle = 'rgba(4, 26, 32, 0.24)';
    g.beginPath();
    g.moveTo(0, 256);
    g.lineTo(0, 148);
    g.bezierCurveTo(64, 118, 132, 134, 192, 184);
    g.bezierCurveTo(238, 212, 286, 212, 332, 178);
    g.bezierCurveTo(392, 132, 456, 118, 512, 148);
    g.lineTo(512, 256);
    g.closePath();
    g.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true, anisotropy: 4 }));
  });
}

function makeEsportsScreenTexture(variant = 'radar') {
  return getOrCreateCached(_artTexCache, `res_esports_scr_${variant}_v1`, () => {
    const surf = createScaledCanvas2D(384, 240);
    if (!surf) return makeFallbackTex(22, 32, 48);
    const { canvas, ctx } = surf;
    const bg = ctx.createLinearGradient(0, 0, 384, 240);
    bg.addColorStop(0, '#0f1622');
    bg.addColorStop(1, '#192638');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 384, 240);
    ctx.fillStyle = '#141c2a';
    ctx.fillRect(0, 0, 384, 30);
    ctx.fillStyle = '#ccf73a';
    ctx.fillRect(10, 9, 12, 12);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (variant === 'radar') {
      ctx.fillText('网上柳州 · 3D 城建全景遥测', 30, 15);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 40, 224, 186);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(32, 72);
      ctx.bezierCurveTo(64, 198, 182, 198, 214, 72);
      ctx.stroke();
      ctx.strokeStyle = '#9ef3ff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ccf73a';
      ctx.font = 'bold 11px "Inter", monospace';
      ctx.fillText('LIUJIANG LIVE', 252, 62);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 22px "Inter", sans-serif';
      ctx.fillText('60 FPS', 252, 98);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px "PingFang SC", sans-serif';
      ctx.fillText('九桥水系畅通', 252, 136);
      ctx.fillText('全城联机同步', 252, 160);
    } else {
      ctx.fillText('龙城高定工作站 · 音频与画质面板', 30, 15);
      for (let i = 0; i < 14; i++) {
        const bh = 28 + ((i * 37 + 19) % 108);
        ctx.fillStyle = i % 3 === 0 ? '#ccf73a' : i % 3 === 1 ? '#38bdf8' : '#f472b6';
        ctx.fillRect(20 + i * 24, 210 - bh, 15, bh);
      }
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px "Inter", monospace';
      ctx.fillText('STUDIO MIXER · ONLINE', 20, 56);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true }));
  });
}

function makeChampionFridgePlaqueTexture() {
  return getOrCreateCached(_artTexCache, 'res_champion_fridge_plaque_v1', () => {
    const surf = createScaledCanvas2D(256, 112);
    if (!surf) return makeFallbackTex(232, 185, 72);
    const { canvas, ctx } = surf;
    const grad = ctx.createLinearGradient(0, 0, 256, 112);
    grad.addColorStop(0, '#f7d66b');
    grad.addColorStop(0.5, '#e4ae34');
    grad.addColorStop(1, '#f4cf5c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 112);
    ctx.strokeStyle = '#7a4d08';
    ctx.lineWidth = 5;
    ctx.strokeRect(5, 5, 246, 102);
    ctx.fillStyle = '#3b1d04';
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('柳江冲冲冲冠军', 128, 44);
    ctx.font = 'bold 13px "Inter", sans-serif';
    ctx.fillStyle = '#5c3108';
    ctx.fillText('CHAMPION EDITION · LIUZHOU', 128, 82);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(optimizeStaticCanvasTexture(tex, { keepCanvas: true }));
  });
}

function createResidentPlaqueTexture({ name = '柳州市民', residentNo = '', propertyName = '柳州雅居', isVisiting = false } = {}) {
  const surf = createScaledCanvas2D(512, 312);
  if (!surf) return makeFallbackTex(34, 48, 52);
  const { canvas, ctx } = surf;

  // 典雅深翡翠曜石建筑铭牌底色（Vintage Ghibli × Liuzhou 配色，0 系统 Emoji）
  const bg = ctx.createLinearGradient(0, 0, 512, 312);
  bg.addColorStop(0, '#182427');
  bg.addColorStop(0.55, '#213635');
  bg.addColorStop(1, '#141e21');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 312);

  // 拉丝鎏金双线边框与四角铆饰
  ctx.strokeStyle = '#d59f54';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 492, 292);
  ctx.strokeStyle = 'rgba(244, 223, 175, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 20, 472, 272);

  // 顶部青玉标题带
  ctx.fillStyle = isVisiting ? '#28574f' : '#387c70';
  ctx.fillRect(24, 24, 464, 46);
  ctx.fillStyle = '#f4dfaf';
  ctx.font = 'bold 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isVisiting ? '网上柳州 · 好友豪宅做客铭牌' : '网上柳州 · 市民安居认证铭牌', 40, 47);

  ctx.fillStyle = '#ccf73a';
  ctx.font = 'bold 13px "Inter", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('LIUZHOU ONLINE', 472, 47);

  // 右下微缩喀斯特峰林波纹装饰
  ctx.fillStyle = 'rgba(168, 198, 166, 0.12)';
  ctx.beginPath();
  ctx.moveTo(260, 286);
  ctx.quadraticCurveTo(320, 196, 378, 250);
  ctx.quadraticCurveTo(432, 180, 488, 286);
  ctx.closePath();
  ctx.fill();

  // 房产名
  const cleanProp = String(propertyName || '柳州雅居').trim().slice(0, 22);
  ctx.fillStyle = '#f4dfaf';
  ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(cleanProp, 40, 108);

  // 细分割金线
  ctx.fillStyle = 'rgba(213, 159, 84, 0.55)';
  ctx.fillRect(40, 128, 432, 2);

  // 房主姓名（大号高对比）
  const cleanName = String(name || '柳州市民').trim().slice(0, 18) || '柳州市民';
  ctx.fillStyle = '#a8c6a6';
  ctx.font = '600 15px "PingFang SC", sans-serif';
  ctx.fillText(isVisiting ? '宅邸主人 / HOST' : '业主姓名 / RESIDENT', 40, 158);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(cleanName, 40, 200);

  // 居民编号胶囊
  const cleanNo = String(residentNo || '').trim() || 'LZ-CITIZEN';
  ctx.fillStyle = 'rgba(213, 159, 84, 0.18)';
  ctx.fillRect(40, 232, 270, 38);
  ctx.strokeStyle = 'rgba(213, 159, 84, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(40, 232, 270, 38);
  ctx.fillStyle = '#f4dfaf';
  ctx.font = 'bold 17px "Inter", "PingFang SC", monospace';
  ctx.fillText(`NO. ${cleanNo}`, 54, 252);

  // 右下认证印记
  ctx.fillStyle = isVisiting ? '#f59e0b' : '#ccf73a';
  ctx.font = 'bold 14px "PingFang SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(isVisiting ? '房主实景同步' : '已认证主宅', 468, 252);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getAquariumProtoGeos() {
  return getOrCreateCached(_interiorProtoCache, 'res_shared_aquarium_v1', () => {
    // 1) 胡桃木竖棱底柜 + 米白洞石台面（基准宽 1.50m × 深 0.40m × 高 0.66m，正面朝 +Z）
    const cabEntries = [];
    const plinthCol = 0x1b2028;
    const walDeep = 0x4f3222;
    const walMid = 0x623f2b;
    const fluteA = 0x744d36;
    const fluteB = 0x82573e;
    const brass = 0xd59f54;
    const stone = 0xe8dfd0;
    pushBox(cabEntries, 'solid', 1.40, 0.052, 0.34, 0, 0.026, 0, plinthCol);
    pushBox(cabEntries, 'solid', 1.50, 0.568, 0.396, 0, 0.336, 0, walMid);
    for (let dIdx = 0; dIdx < 3; dIdx++) {
      const dx = (dIdx - 1) * 0.486;
      pushBox(cabEntries, 'solid', 0.466, 0.518, 0.016, dx, 0.336, 0.200, walDeep);
      for (let f = 0; f < 6; f++) {
        pushBox(cabEntries, 'solid', 0.048, 0.468, 0.012, dx - 0.185 + f * 0.074, 0.320, 0.210, f % 2 === 0 ? fluteA : fluteB);
      }
      pushBox(cabEntries, 'solid', 0.40, 0.016, 0.014, dx, 0.580, 0.210, brass);
    }
    pushBox(cabEntries, 'solid', 1.52, 0.032, 0.416, 0, 0.636, 0, stone);
    pushBox(cabEntries, 'solid', 1.48, 0.012, 0.388, 0, 0.658, 0, plinthCol);

    // 2) ADA 水景底床 + 青龙山石 + 沉木 + 水草丛（基准宽 1.44m × 深 0.36m）
    const scapeEntries = [];
    pushBox(scapeEntries, 'solid', 0.50, 0.042, 0.34, -0.46, 0.688, 0, 0x342a22);
    pushBox(scapeEntries, 'solid', 0.44, 0.032, 0.34, 0, 0.682, 0, 0xe7d9bc);
    pushBox(scapeEntries, 'solid', 0.50, 0.042, 0.34, 0.46, 0.688, 0, 0x342a22);
    // 雕塑棱面青龙石群（OctahedronGeometry 非圆球）
    const rocks = [
      [-0.44, 0.80, -0.05, 0.14, 0.22, 0.11, 0x4b5b64, 0.25],
      [-0.28, 0.75, 0.03, 0.09, 0.12, 0.08, 0x5f707a, -0.18],
      [0.42, 0.81, -0.04, 0.15, 0.24, 0.11, 0x45555e, -0.22],
      [0.25, 0.74, 0.04, 0.09, 0.11, 0.08, 0x677882, 0.14],
    ];
    for (const [rx, ry, rz, sx, sy, sz, col, rzRot] of rocks) {
      scapeEntries.push({
        geo: new THREE.OctahedronGeometry(1, 0),
        matKey: 'solid',
        pos: [rx, ry, rz],
        scale: [sx, sy, sz],
        rot: [0.1, rx * 2.1, rzRot],
        color: col,
        disposeSource: true,
      });
    }
    // 沉木枝干
    pushCyl(scapeEntries, 'solid', 0.014, 0.024, 0.46, 7, -0.34, 0.90, -0.04, 0x5c3e2a, [0.14, 0.2, -0.72]);
    pushCyl(scapeEntries, 'solid', 0.012, 0.022, 0.42, 7, 0.32, 0.88, -0.03, 0x523624, [-0.12, -0.18, 0.68]);
    // 翠绿水草叶片束
    const plantXs = [-0.58, -0.50, -0.36, 0.36, 0.48, 0.58];
    for (let i = 0; i < plantXs.length; i++) {
      const px = plantXs[i];
      for (let b = 0; b < 4; b++) {
        const h = 0.20 + ((i + b) % 3) * 0.07;
        pushBox(
          scapeEntries,
          'solid',
          0.018,
          h,
          0.008,
          px + (b - 1.5) * 0.024,
          0.70 + h * 0.5,
          -0.08 + (b % 2) * 0.06,
          b % 2 === 0 ? 0x2f855a : 0x48bb78,
          [0.08, b * 0.5, (b - 1.5) * 0.09]
        );
      }
    }

    // 3) 超白玻璃三面缸壁 + 绿晶棱线（基准 y = 0.664..1.344，高 0.68m）
    const glassEntries = [
      { matKey: 'glass', geo: new THREE.PlaneGeometry(1.48, 0.68), pos: [0, 1.004, 0.194], disposeSource: true },
      { matKey: 'glass', geo: new THREE.PlaneGeometry(0.388, 0.68), pos: [-0.74, 1.004, 0], rot: [0, -Math.PI * 0.5, 0], disposeSource: true },
      { matKey: 'glass', geo: new THREE.PlaneGeometry(0.388, 0.68), pos: [0.74, 1.004, 0], rot: [0, Math.PI * 0.5, 0], disposeSource: true },
    ];
    const glintEntries = [
      { matKey: 'glint', geo: new THREE.PlaneGeometry(0.010, 0.68), pos: [-0.735, 1.004, 0.196], disposeSource: true },
      { matKey: 'glint', geo: new THREE.PlaneGeometry(0.010, 0.68), pos: [0.735, 1.004, 0.196], disposeSource: true },
      { matKey: 'glint', geo: new THREE.PlaneGeometry(1.484, 0.010), pos: [0, 1.342, 0.196], disposeSource: true },
      { matKey: 'glint', geo: new THREE.PlaneGeometry(0.388, 0.010), pos: [-0.741, 1.342, 0], rot: [0, -Math.PI * 0.5, 0], disposeSource: true },
      { matKey: 'glint', geo: new THREE.PlaneGeometry(0.388, 0.010), pos: [0.741, 1.342, 0], rot: [0, Math.PI * 0.5, 0], disposeSource: true },
    ];

    // 4) 纤薄铝合金悬浮灯盘 & 单侧夹缸支架
    const hoodEntries = [];
    pushBox(hoodEntries, 'solid', 1.44, 0.026, 0.14, 0, 0.078, 0, 0x262d36);
    pushBox(hoodEntries, 'solid', 1.46, 0.008, 0.014, 0, 0.078, 0.072, brass);

    const armEntries = [];
    pushBox(armEntries, 'solid', 0.016, 0.095, 0.022, 0, 0.036, 0, 0x333c48);
    pushBox(armEntries, 'solid', 0.026, 0.024, 0.044, 0, -0.006, 0, 0x1e242c);

    const cabMerged = buildMergedByMaterial(cabEntries).get('solid');
    const scapeMerged = buildMergedByMaterial(scapeEntries).get('solid');
    const glassMerged = buildMergedByMaterial(glassEntries).get('glass');
    const glintMerged = buildMergedByMaterial(glintEntries).get('glint');
    const hoodMerged = buildMergedByMaterial(hoodEntries).get('solid');
    const armMerged = buildMergedByMaterial(armEntries).get('solid');

    return {
      cabinet: markShared(cabMerged),
      scape: markShared(scapeMerged),
      glass: markShared(glassMerged),
      glint: markShared(glintMerged),
      hood: markShared(hoodMerged),
      arm: markShared(armMerged),
    };
  });
}

function getLuxuryFurnitureProtoGeos(furnId) {
  return getOrCreateCached(_interiorProtoCache, `res_shared_furn_${furnId}_v1`, () => {
    const entries = [];
    if (furnId === 'furn_beanbag') {
      entries.push({ geo: new THREE.SphereGeometry(0.39, 12, 9), matKey: 'solid', pos: [0, 0.22, 0], scale: [1.04, 0.62, 1.06], color: 0xf6f0e2, disposeSource: true });
      entries.push({ geo: new THREE.SphereGeometry(0.30, 10, 7), matKey: 'solid', pos: [0, 0.44, -0.16], scale: [1.0, 0.84, 0.72], color: 0xede4d0, disposeSource: true });
      pushCushion(entries, 'solid', 0.28, 0.14, 0.12, 0.04, 0.04, 0.41, -0.04, 0xccf73a, [-0.24, 0.18, 0.08]);
    } else if (furnId === 'furn_coffee_bar') {
      // 正面朝 +Z，宽 0.86m × 深 0.44m
      const wal = 0x5c3824;
      const oak = 0x9c6e46;
      const brass = 0xd59f54;
      const steel = 0xd4dde6;
      const matte = 0x1e242d;
      pushBox(entries, 'solid', 0.80, 0.06, 0.38, 0, 0.03, -0.01, 0x181c24);
      pushBox(entries, 'solid', 0.84, 0.78, 0.42, 0, 0.45, 0, wal);
      for (let i = 0; i < 10; i++) {
        pushBox(entries, 'solid', 0.044, 0.56, 0.018, -0.36 + i * 0.08, 0.36, 0.214, oak);
      }
      pushBox(entries, 'solid', 0.016, 0.14, 0.016, -0.05, 0.56, 0.226, brass);
      pushBox(entries, 'solid', 0.016, 0.14, 0.016, 0.05, 0.56, 0.226, brass);
      pushBox(entries, 'solid', 0.88, 0.046, 0.45, 0, 0.863, 0.005, 0xf5efe2);
      // 意式半自动咖啡机（正面朝 +Z）
      const emY = 0.886;
      pushCushion(entries, 'solid', 0.28, 0.28, 0.22, 0.02, -0.17, emY + 0.15, -0.05, matte);
      pushCushion(entries, 'solid', 0.26, 0.10, 0.14, 0.014, -0.17, emY + 0.24, 0.06, steel);
      pushBox(entries, 'solid', 0.24, 0.034, 0.14, -0.17, emY + 0.017, 0.06, steel);
      pushCyl(entries, 'solid', 0.032, 0.030, 0.052, 12, -0.17, emY + 0.17, 0.08, steel);
      pushCyl(entries, 'solid', 0.010, 0.013, 0.105, 8, -0.15, emY + 0.135, 0.145, wal, [Math.PI * 0.5, 0, -0.22]);
      pushCyl(entries, 'solid', 0.024, 0.024, 0.014, 12, -0.17, emY + 0.242, 0.132, 0xffffff, [Math.PI * 0.5, 0, 0]);
      pushCyl(entries, 'solid', 0.030, 0.024, 0.056, 10, -0.17, emY + 0.062, 0.075, 0x387c70);
      // 磨豆机 + 手冲鹅颈壶
      pushCyl(entries, 'solid', 0.050, 0.058, 0.15, 10, 0.12, emY + 0.075, -0.02, matte);
      pushCyl(entries, 'solid', 0.064, 0.038, 0.075, 10, 0.12, emY + 0.185, -0.02, 0x3b2214);
      pushCyl(entries, 'solid', 0.042, 0.054, 0.11, 12, 0.30, emY + 0.055, 0.02, 0xc87444);
      pushCyl(entries, 'solid', 0.030, 0.024, 0.045, 10, -0.22, emY + 0.31, -0.04, 0xfaf7f0);
      pushCyl(entries, 'solid', 0.030, 0.024, 0.045, 10, -0.11, emY + 0.31, -0.04, 0xfaf7f0);
    } else if (furnId === 'furn_esports_desk') {
      // 正面（面向玩家）朝 +Z，宽 1.12m × 深 0.56m
      const wal = 0x4b3324;
      const dark = 0x1b212b;
      const steel = 0x2c3442;
      const lime = 0xccf73a;
      const cyan = 0x38bdf8;
      // 桌腿 + 桌面 + 桌垫
      for (const lx of [-0.50, 0.50]) {
        pushBox(entries, 'solid', 0.055, 0.74, 0.48, lx, 0.37, -0.03, dark);
        pushBox(entries, 'solid', 0.07, 0.03, 0.52, lx, 0.015, -0.03, steel);
      }
      pushBox(entries, 'solid', 1.04, 0.05, 0.05, 0, 0.68, -0.22, dark);
      pushBox(entries, 'solid', 1.12, 0.042, 0.56, 0, 0.755, -0.02, wal);
      pushBox(entries, 'solid', 0.62, 0.008, 0.28, -0.08, 0.78, 0.08, dark);
      // 机械键盘 + 鼠标 + 监听音箱
      pushBox(entries, 'solid', 0.34, 0.018, 0.12, -0.14, 0.793, 0.08, 0x272f3d);
      pushCushion(entries, 'solid', 0.058, 0.024, 0.092, 0.01, 0.14, 0.794, 0.09, 0x222936);
      // 双显示支架与双显示器背壳（屏幕面板另外挂载）
      pushBox(entries, 'solid', 0.18, 0.018, 0.14, -0.08, 0.785, -0.18, dark);
      pushCyl(entries, 'solid', 0.018, 0.020, 0.32, 8, -0.08, 0.94, -0.19, steel);
      pushBox(entries, 'solid', 0.46, 0.28, 0.024, -0.28, 1.06, -0.14, dark, [0, 0.16, 0]);
      pushBox(entries, 'solid', 0.46, 0.28, 0.024, 0.14, 1.06, -0.14, dark, [0, -0.16, 0]);
      // 右侧海景房机箱（x = +0.44, z = -0.04）
      pushBox(entries, 'solid', 0.18, 0.34, 0.34, 0.44, 0.945, -0.04, dark);
      // 发光灯条（独立 glow 桶，0 动态光源）
      pushBox(entries, 'glowCyan', 0.34, 0.008, 0.010, -0.14, 0.786, 0.145, cyan);
      pushBox(entries, 'glowLime', 0.010, 0.24, 0.012, 0.35, 0.945, 0.11, lime);
      pushBox(entries, 'glowCyan', 0.010, 0.24, 0.012, 0.35, 0.945, -0.04, cyan);
      pushBox(entries, 'glowLime', 1.06, 0.012, 0.012, 0, 0.732, -0.295, lime);
      // 紧凑人体工学电竞椅（收在桌前 z = +0.16）
      pushCyl(entries, 'solid', 0.022, 0.026, 0.38, 8, -0.08, 0.20, 0.18, steel);
      pushCyl(entries, 'solid', 0.22, 0.24, 0.032, 10, -0.08, 0.02, 0.18, dark);
      pushCushion(entries, 'solid', 0.44, 0.08, 0.42, 0.03, -0.08, 0.42, 0.16, dark);
      pushCushion(entries, 'solid', 0.42, 0.54, 0.08, 0.03, -0.08, 0.72, 0.34, dark);
      pushBox(entries, 'glowLime', 0.30, 0.024, 0.014, -0.08, 0.90, 0.295, lime);
    } else if (furnId === 'furn_trophy_cabinet') {
      // 正面朝 +Z，宽 0.78m × 深 0.34m × 高 2.12m
      const wal = 0x674331;
      const oak = 0xa97b53;
      const ivory = 0xf4ede0;
      const brass = 0xd59f54;
      const plinth = 0x1e242e;
      pushBox(entries, 'solid', 0.72, 0.06, 0.28, 0, 0.03, -0.01, plinth);
      pushBox(entries, 'solid', 0.76, 0.68, 0.32, 0, 0.40, 0, wal);
      for (let i = 0; i < 9; i++) {
        pushBox(entries, 'solid', 0.044, 0.56, 0.016, -0.32 + i * 0.08, 0.40, 0.166, oak);
      }
      pushBox(entries, 'solid', 0.014, 0.16, 0.016, -0.04, 0.46, 0.178, brass);
      pushBox(entries, 'solid', 0.014, 0.16, 0.016, 0.04, 0.46, 0.178, brass);
      pushBox(entries, 'solid', 0.78, 0.036, 0.34, 0, 0.758, 0.005, oak);
      // 上层四面展柜 + 明亮画廊米白内背板
      pushBox(entries, 'solid', 0.76, 1.34, 0.034, 0, 1.445, -0.143, wal);
      pushBox(entries, 'solid', 0.70, 1.28, 0.014, 0, 1.445, -0.118, ivory);
      for (const sx of [-0.363, 0.363]) {
        pushBox(entries, 'solid', 0.034, 1.34, 0.32, sx, 1.445, 0, wal);
      }
      pushBox(entries, 'solid', 0.78, 0.042, 0.34, 0, 2.115, 0.005, wal);
      pushBox(entries, 'solid', 0.76, 0.016, 0.014, 0, 2.115, 0.176, brass);
      // 黄铜层板托条
      for (const sy of [1.20, 1.64]) {
        pushBox(entries, 'solid', 0.70, 0.022, 0.26, 0, sy, 0.0, oak);
        pushBox(entries, 'solid', 0.70, 0.014, 0.014, 0, sy, 0.132, brass);
      }
      // 3 条内置暖白灯带
      for (const ly of [2.085, 1.622, 1.182]) {
        pushBox(entries, 'glowWarm', 0.68, 0.012, 0.016, 0, ly, 0.115, 0xffefc8);
      }
    } else if (furnId === 'furn_car_model_wall') {
      // 正面朝 +Z，宽 1.10m × 深 0.26m，落地带纤细支撑脚 + 三层展示架
      const dark = 0x1c222c;
      const slate = 0x2c3442;
      const wal = 0x5c3c28;
      // 落地底座与双立柱
      pushBox(entries, 'solid', 1.08, 0.04, 0.24, 0, 0.02, 0, dark);
      for (const sx of [-0.52, 0.52]) {
        pushBox(entries, 'solid', 0.035, 2.12, 0.24, sx, 1.08, 0, dark);
      }
      pushBox(entries, 'solid', 1.06, 1.34, 0.036, 0, 1.46, -0.10, dark);
      pushBox(entries, 'solid', 1.10, 0.038, 0.26, 0, 0.78, 0, wal);
      for (const sy of [1.10, 1.44, 1.78]) {
        pushBox(entries, 'solid', 1.04, 0.024, 0.23, 0, sy, 0.005, slate);
        pushBox(entries, 'glowWarm', 1.00, 0.010, 0.016, 0, sy + 0.315, 0.085, 0xfff0cc);
      }
      pushBox(entries, 'solid', 1.10, 0.042, 0.26, 0, 2.14, 0, dark);
      pushBox(entries, 'glowLime', 1.04, 0.016, 0.014, 0, 2.11, 0.125, 0xccf73a);
    } else if (furnId === 'furn_photo_wall') {
      // 装裱于 2 联照片墙外围的博物馆胡桃木+鎏金双联画框与顶照画廊灯管（正面朝 +Z）
      const wal = 0x4b3121;
      const brass = 0xd59f54;
      for (const dx of [-0.575, 0.575]) {
        pushBox(entries, 'solid', 1.06, 0.045, 0.038, dx, 0.33, -0.012, wal);
        pushBox(entries, 'solid', 1.06, 0.045, 0.038, dx, -0.33, -0.012, wal);
        pushBox(entries, 'solid', 0.045, 0.70, 0.038, dx - 0.51, 0, -0.012, wal);
        pushBox(entries, 'solid', 0.045, 0.70, 0.038, dx + 0.51, 0, -0.012, wal);
        pushBox(entries, 'solid', 1.00, 0.014, 0.042, dx, 0.305, -0.006, brass);
        pushBox(entries, 'solid', 1.00, 0.014, 0.042, dx, -0.305, -0.006, brass);
      }
      // 顶部画廊射灯条（0 动态光）
      pushBox(entries, 'solid', 1.88, 0.024, 0.04, 0, 0.44, 0.04, brass);
      pushBox(entries, 'glowWarm', 1.80, 0.014, 0.022, 0, 0.425, 0.048, 0xffe8b6);
    }
    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });
}

function getCollectibleConsoleProtoGeos() {
  return getOrCreateCached(_interiorProtoCache, 'res_shared_collectible_console_v1', () => {
    // 典藏双层开放展示边柜（正面朝 +Z，宽 1.66m × 深 0.34m × 高 0.935m，中层 y = 0.565m，顶层 y = 0.935m）
    const entries = [];
    const wal = 0x5c3a26;
    const oak = 0xa87c52;
    const brass = 0xd59f54;
    const plinth = 0x1c222b;
    pushBox(entries, 'solid', 1.56, 0.055, 0.28, 0, 0.0275, 0, plinth);
    pushBox(entries, 'solid', 1.62, 0.48, 0.32, 0, 0.295, 0, wal);
    for (let i = 0; i < 16; i++) {
      pushBox(entries, 'solid', 0.055, 0.40, 0.016, -0.75 + i * 0.10, 0.295, 0.165, oak);
    }
    pushBox(entries, 'solid', 1.66, 0.032, 0.34, 0, 0.549, 0, oak);
    // 开放中层展示区立柱与米白画廊背板（y = 0.565..0.905）
    pushBox(entries, 'solid', 1.60, 0.35, 0.024, 0, 0.74, -0.15, 0xf3ece0);
    for (const sx of [-0.79, 0.79]) {
      pushBox(entries, 'solid', 0.036, 0.36, 0.32, sx, 0.74, 0, wal);
    }
    pushBox(entries, 'solid', 1.66, 0.036, 0.34, 0, 0.918, 0, oak);
    pushBox(entries, 'solid', 1.64, 0.012, 0.014, 0, 0.918, 0.172, brass);
    pushBox(entries, 'glowWarm', 1.54, 0.012, 0.016, 0, 0.896, 0.11, 0xffecc0);
    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });
}

function getCollectibleItemProtoGeos(decorId) {
  return getOrCreateCached(_interiorProtoCache, `res_shared_decor_${decorId}_v1`, () => {
    const entries = [];
    if (decorId === 'decor_wuling_model') {
      pushBox(entries, 'solid', 0.28, 0.022, 0.18, 0, 0.011, 0, 0x181c24);
      pushBox(entries, 'solid', 0.10, 0.012, 0.010, 0, 0.012, 0.092, 0xd8b464);
      pushBox(entries, 'solid', 0.20, 0.060, 0.10, 0, 0.062, 0, 0xf2aec4);
      pushBox(entries, 'solid', 0.145, 0.048, 0.094, -0.01, 0.112, 0, 0x2b3644);
      pushBox(entries, 'solid', 0.150, 0.012, 0.098, -0.01, 0.138, 0, 0xf8f6ef);
      pushBox(entries, 'solid', 0.012, 0.012, 0.016, 0.102, 0.068, 0, 0xe84a4a);
      for (const wx of [-0.064, 0.064]) {
        for (const wz of [-0.048, 0.048]) {
          pushCyl(entries, 'solid', 0.021, 0.021, 0.014, 10, wx, 0.042, wz, 0x1d222a, [Math.PI * 0.5, 0, 0]);
        }
      }
      pushBox(entries, 'acrylic', 0.26, 0.155, 0.16, 0, 0.10, 0, 0xeaf6ff);
    } else if (decorId === 'decor_bauhinia_vase') {
      pushCyl(entries, 'solid', 0.046, 0.038, 0.024, 12, 0, 0.012, 0, 0x629e8e);
      pushCyl(entries, 'solid', 0.068, 0.046, 0.10, 12, 0, 0.072, 0, 0x7bc0ae);
      pushCyl(entries, 'solid', 0.036, 0.068, 0.072, 12, 0, 0.155, 0, 0x8ad0be);
      pushCyl(entries, 'solid', 0.026, 0.034, 0.088, 12, 0, 0.232, 0, 0x9cd8c8);
      for (const [dx, dz, rz] of [[0.016, 0.01, -0.24], [-0.024, -0.014, 0.28], [0, 0.02, 0.06]]) {
        pushCyl(entries, 'solid', 0.004, 0.006, 0.16, 6, dx, 0.33, dz, 0x5c4030, [0.12, 0, rz]);
      }
      const petals = [
        [0.052, 0.40, 0.02, 0xff9bc5],
        [-0.055, 0.39, -0.02, 0xff8ab9],
        [0.012, 0.43, 0.04, 0xffd2e5],
        [-0.022, 0.42, 0.01, 0xfff0f6],
        [0.036, 0.36, -0.03, 0xffa8cc],
      ];
      for (const [bx, by, bz, col] of petals) {
        entries.push({
          geo: new THREE.OctahedronGeometry(0.034, 0),
          matKey: 'solid',
          pos: [bx, by, bz],
          scale: [1.1, 0.7, 1.0],
          color: col,
          disposeSource: true,
        });
      }
    } else if (decorId === 'decor_vinyl_player') {
      // 底座（旋转碟片和摆动唱臂放在单独子桶）
      pushBox(entries, 'solid', 0.29, 0.052, 0.25, 0, 0.034, 0, 0x6b442e);
      pushBox(entries, 'solid', 0.265, 0.008, 0.225, 0, 0.064, 0, 0x262c34);
      pushCyl(entries, 'solid', 0.013, 0.013, 0.014, 10, -0.10, 0.072, 0.09, 0xd59f54);
      pushCyl(entries, 'solid', 0.020, 0.022, 0.020, 10, 0.095, 0.076, -0.082, 0xcfd6de);
      // 碟片桶
      pushCyl(entries, 'disc', 0.098, 0.100, 0.007, 18, 0, 0.004, 0, 0x151820);
      pushCyl(entries, 'disc', 0.036, 0.036, 0.009, 12, 0, 0.005, 0, 0xe85a3c);
      pushBox(entries, 'disc', 0.018, 0.004, 0.006, 0.016, 0.010, 0, 0xfff2d6);
      // 唱臂桶
      pushCyl(entries, 'arm', 0.004, 0.004, 0.155, 6, 0, 0, 0.076, 0xd8dfe8, [Math.PI * 0.5, 0, 0]);
      pushBox(entries, 'arm', 0.015, 0.010, 0.026, -0.004, -0.003, 0.156, 0x1d222a, [0, 0.22, 0]);
    } else if (decorId === 'decor_champion_fridge') {
      // 双门冠军大冰箱（正面朝 +Z，宽 0.82m × 深 0.58m × 高 1.80m）
      const pearlWhite = 0xf6f8fb;
      const silver = 0xe1e7ee;
      const chrome = 0xd2dae4;
      const darkTrim = 0x262d38;
      const crimson = 0xd8212b;
      const crimsonDark = 0xb01822;
      const gold = 0xe8b948;
      pushBox(entries, 'solid', 0.80, 1.74, 0.54, 0, 0.90, -0.02, pearlWhite);
      pushBox(entries, 'solid', 0.386, 1.70, 0.05, -0.202, 0.90, 0.268, silver);
      pushBox(entries, 'solid', 0.386, 1.70, 0.05, 0.202, 0.90, 0.268, silver);
      pushBox(entries, 'solid', 0.016, 1.68, 0.036, 0, 0.90, 0.266, darkTrim);
      for (const hx of [-0.044, 0.044]) {
        pushCyl(entries, 'solid', 0.011, 0.011, 0.68, 8, hx, 1.08, 0.315, chrome);
      }
      // 冰水饮水机凹槽
      pushBox(entries, 'solid', 0.17, 0.25, 0.020, -0.21, 1.08, 0.292, darkTrim);
      pushBox(entries, 'glowCyan', 0.14, 0.022, 0.008, -0.21, 1.24, 0.298, 0x3ef2ff);
      // 大红绸缎十字丝带 + 蝴蝶结 + 金色铭牌底托
      pushBox(entries, 'solid', 0.080, 1.75, 0.014, 0, 0.90, 0.298, crimson);
      pushBox(entries, 'solid', 0.82, 0.080, 0.014, 0, 1.28, 0.300, crimson);
      pushBox(entries, 'solid', 0.086, 0.086, 0.048, 0, 1.28, 0.324, crimsonDark);
      for (const side of [-1, 1]) {
        pushBox(entries, 'solid', 0.19, 0.11, 0.044, side * 0.12, 1.30, 0.324, crimson, [0, side * -0.22, side * 0.22]);
        pushBox(entries, 'solid', 0.064, 0.24, 0.016, side * 0.075, 1.13, 0.314, crimson, [0, 0, side * -0.24]);
      }
      pushBox(entries, 'solid', 0.28, 0.13, 0.014, 0.205, 1.50, 0.298, gold);
    } else if (decorId === 'trophy_river_bell') {
      pushBox(entries, 'solid', 0.23, 0.028, 0.16, 0, 0.014, 0, 0x3b2618);
      pushBox(entries, 'solid', 0.12, 0.014, 0.010, 0, 0.014, 0.082, 0xf2c94c);
      for (const sx of [-0.084, 0.084]) {
        pushCyl(entries, 'solid', 0.011, 0.012, 0.23, 8, sx, 0.142, 0, 0xd8212b);
      }
      pushBox(entries, 'solid', 0.21, 0.020, 0.028, 0, 0.262, 0, 0xf2c94c);
      pushCyl(entries, 'solid', 0.028, 0.050, 0.10, 12, 0, 0.172, 0, 0xf5c842);
      pushCyl(entries, 'solid', 0.050, 0.064, 0.028, 12, 0, 0.110, 0, 0xe8b024);
    } else if (decorId === 'decor_rush_wuling_trophy') {
      pushBox(entries, 'solid', 0.28, 0.024, 0.18, 0, 0.012, 0, 0x14181f);
      pushBox(entries, 'solid', 0.25, 0.012, 0.15, 0, 0.030, 0, 0xccf73a);
      pushBox(entries, 'solid', 0.20, 0.058, 0.10, 0, 0.078, 0, 0x2563eb);
      pushBox(entries, 'solid', 0.14, 0.044, 0.094, -0.01, 0.126, 0, 0x1e293b);
      pushBox(entries, 'solid', 0.145, 0.012, 0.096, -0.01, 0.152, 0, 0xccf73a);
      pushBox(entries, 'solid', 0.028, 0.008, 0.108, -0.098, 0.148, 0, 0xff4d5a);
      pushBox(entries, 'acrylic', 0.26, 0.16, 0.16, 0, 0.115, 0, 0xeaf6ff);
    } else if (decorId === 'decor_firework_globe') {
      pushCyl(entries, 'solid', 0.092, 0.106, 0.032, 14, 0, 0.016, 0, 0x14181f);
      pushCyl(entries, 'solid', 0.084, 0.090, 0.012, 14, 0, 0.038, 0, 0xf5c842);
      pushBox(entries, 'solid', 0.10, 0.009, 0.020, 0, 0.062, 0, 0xe8edf5);
      pushBox(entries, 'solid', 0.038, 0.022, 0.012, -0.024, 0.076, 0, 0xd8323c);
      pushBox(entries, 'solid', 0.038, 0.022, 0.012, 0.024, 0.076, 0, 0xd8323c);
      entries.push({ geo: new THREE.OctahedronGeometry(0.024, 0), matKey: 'glowWarm', pos: [-0.016, 0.132, 0], color: 0xffdf78, disposeSource: true });
      entries.push({ geo: new THREE.OctahedronGeometry(0.018, 0), matKey: 'glowPink', pos: [0.024, 0.120, 0.010], color: 0xff8ec4, disposeSource: true });
      entries.push({ geo: new THREE.SphereGeometry(0.086, 14, 10), matKey: 'acrylic', pos: [0, 0.116, 0], color: 0xeaf6ff, disposeSource: true });
    } else if (decorId === 'decor_wenhui_lamp') {
      pushBox(entries, 'solid', 0.28, 0.026, 0.12, 0, 0.013, 0, 0x1a1f28);
      pushBox(entries, 'solid', 0.25, 0.010, 0.088, 0, 0.032, 0, 0x226875);
      pushBox(entries, 'solid', 0.24, 0.012, 0.038, 0, 0.076, 0, 0xe8edf5);
      for (const archX of [-0.052, 0.052]) {
        const archCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(archX - 0.048, 0.078, 0),
          new THREE.Vector3(archX, 0.160, 0),
          new THREE.Vector3(archX + 0.048, 0.078, 0),
        ]);
        entries.push({ geo: new THREE.TubeGeometry(archCurve, 10, 0.007, 6, false), matKey: 'solid', pos: [0, 0, 0.014], color: 0xd92d36, disposeSource: true });
        entries.push({ geo: new THREE.TubeGeometry(archCurve, 10, 0.007, 6, false), matKey: 'solid', pos: [0, 0, -0.014], color: 0xd92d36, disposeSource: true });
      }
      pushBox(entries, 'glowWarm', 0.23, 0.030, 0.014, 0, 0.056, 0.018, 0xffd166);
    } else if (decorId === 'decor_countach_gold_statue') {
      const goldBright = 0xf4c84c;
      const goldDeep = 0xc99628;
      pushBox(entries, 'solid', 0.27, 0.028, 0.15, 0, 0.014, 0, 0x161a22);
      pushBox(entries, 'solid', 0.21, 0.036, 0.10, 0, 0.054, 0, goldBright);
      pushBox(entries, 'solid', 0.10, 0.028, 0.088, -0.008, 0.084, 0, goldDeep, [0, 0, -0.18]);
      for (const side of [-1, 1]) {
        pushBox(entries, 'solid', 0.090, 0.038, 0.012, 0.016, 0.108, side * 0.054, goldBright, [side * -0.45, 0, 0.52]);
      }
      pushBox(entries, 'solid', 0.032, 0.008, 0.108, -0.092, 0.112, 0, goldBright);
    } else if (decorId === 'decor_longcheng_dragon') {
      const bronze = 0x8f6b43;
      const bronzeHi = 0xc79d5a;
      const roofDark = 0x4b3b2c;
      pushBox(entries, 'solid', 0.22, 0.028, 0.18, 0, 0.014, 0, 0x3b2218);
      pushBox(entries, 'solid', 0.16, 0.024, 0.13, 0, 0.040, 0, bronzeHi);
      const tiers = [
        { y: 0.076, w: 0.12, d: 0.10, h: 0.048, rw: 0.175, rd: 0.148 },
        { y: 0.142, w: 0.096, d: 0.082, h: 0.044, rw: 0.146, rd: 0.124 },
        { y: 0.202, w: 0.074, d: 0.064, h: 0.040, rw: 0.120, rd: 0.100 },
      ];
      for (const t of tiers) {
        pushBox(entries, 'solid', t.w, t.h, t.d, 0, t.y, 0, bronze);
        pushBox(entries, 'solid', t.rw, 0.014, t.rd, 0, t.y + t.h * 0.5 + 0.006, 0, roofDark);
      }
      entries.push({ geo: new THREE.ConeGeometry(0.060, 0.046, 4), matKey: 'solid', pos: [0, 0.252, 0], rot: [0, Math.PI * 0.25, 0], color: roofDark, disposeSource: true });
      pushCyl(entries, 'solid', 0.005, 0.012, 0.036, 8, 0, 0.288, 0, 0xf5c842);
    } else if (decorId === 'decor_bauhinia_crystal') {
      pushCyl(entries, 'solid', 0.086, 0.100, 0.032, 8, 0, 0.016, 0, 0x14181f);
      pushCyl(entries, 'solid', 0.078, 0.084, 0.010, 8, 0, 0.038, 0, 0xf5c842);
      pushCyl(entries, 'solid', 0.007, 0.010, 0.08, 6, 0, 0.082, 0, 0x6b4a34);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        entries.push({
          geo: new THREE.SphereGeometry(0.024, 7, 5),
          matKey: 'solid',
          pos: [Math.cos(ang) * 0.032, 0.132, Math.sin(ang) * 0.032],
          scale: [1.25, 0.45, 0.9],
          rot: [0.22, -ang, 0.28],
          color: i % 2 === 0 ? 0xff7bb5 : 0xffb3d6,
          disposeSource: true,
        });
      }
      entries.push({ geo: new THREE.CylinderGeometry(0.004, 0.050, 0.21, 6), matKey: 'crystal', pos: [0, 0.148, 0], disposeSource: true });
      entries.push({ geo: new THREE.CylinderGeometry(0.004, 0.028, 0.135, 6), matKey: 'crystal', pos: [-0.042, 0.104, 0.02], rot: [0.2, 0, 0.30], disposeSource: true });
      entries.push({ geo: new THREE.CylinderGeometry(0.004, 0.026, 0.125, 6), matKey: 'crystal', pos: [0.044, 0.098, -0.018], rot: [-0.18, 0, -0.32], disposeSource: true });
    }
    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });
}

function buildResidenceMiniCarWallGeo(vehicleIds = []) {
  const list = (Array.isArray(vehicleIds) && vehicleIds.length > 0 ? vehicleIds : ['ninebot']).slice(0, 9);
  const entries = [];
  const shelfYs = [1.80, 1.46, 1.12];
  const slotXs = [-0.33, 0, 0.33];
  for (let i = 0; i < list.length; i++) {
    const vid = String(list[i] || '').toLowerCase();
    const pal = RESIDENCE_MINI_CAR_PALETTE[vid] || { body: 0xccf73a, cabin: 0x14181f, trim: 0xf59e0b, sport: true };
    const row = Math.floor(i / 3);
    const col = i % 3;
    const sy = shelfYs[row];
    const sx = slotXs[col];
    // 微缩展台 + 1:18 车模（沿 X 摆放，正面朝 +Z）
    pushBox(entries, 'solid', 0.24, 0.014, 0.14, sx, sy + 0.007, 0.015, 0x161b24);
    pushBox(entries, 'solid', 0.08, 0.008, 0.010, sx, sy + 0.008, 0.088, 0xd8b464);
    pushBox(entries, 'solid', 0.195, 0.030, 0.092, sx, sy + 0.032, 0.015, pal.body);
    pushBox(entries, 'solid', 0.10, 0.026, 0.076, sx - 0.008, sy + 0.058, 0.015, pal.cabin);
    pushBox(entries, 'solid', 0.008, 0.010, 0.070, sx + 0.098, sy + 0.036, 0.015, 0xfff8dc);
    pushBox(entries, 'solid', 0.008, 0.009, 0.072, sx - 0.098, sy + 0.038, 0.015, 0xe83838);
    if (pal.sport) {
      pushBox(entries, 'solid', 0.022, 0.007, 0.094, sx - 0.088, sy + 0.066, 0.015, pal.trim);
    }
    for (const wx of [-0.056, 0.056]) {
      for (const wz of [-0.044, 0.044]) {
        pushCyl(entries, 'solid', 0.015, 0.015, 0.012, 8, sx + wx, sy + 0.022, 0.015 + wz, 0x181c24, [Math.PI * 0.5, 0, 0]);
      }
    }
  }
  return buildMergedByMaterial(entries).get('solid') || null;
}

function buildResidenceTrophyCupsGeo(stats = {}) {
  const entries = [];
  const gold = 0xf5c542;
  const champGold = 0xffd55a;
  const silver = 0xdce5ee;
  const limeGold = 0xc9ee42;
  const jade = 0x10b981;
  const roseGold = 0xf294b4;
  const satinPewter = 0x8a95a5;
  const marbleBase = 0x1c222d;
  const brassPlaque = 0xd59f54;

  const cupProfile = [
    new THREE.Vector2(0.032, 0.000),
    new THREE.Vector2(0.030, 0.010),
    new THREE.Vector2(0.012, 0.024),
    new THREE.Vector2(0.009, 0.048),
    new THREE.Vector2(0.016, 0.062),
    new THREE.Vector2(0.010, 0.074),
    new THREE.Vector2(0.022, 0.095),
    new THREE.Vector2(0.042, 0.135),
    new THREE.Vector2(0.048, 0.180),
    new THREE.Vector2(0.052, 0.190),
    new THREE.Vector2(0.040, 0.190),
    new THREE.Vector2(0.034, 0.145),
    new THREE.Vector2(0.000, 0.120),
  ];

  const slots = [
    { y: 1.655, x: -0.21, col: champGold, sc: 1.04, unlocked: true },
    { y: 1.655, x: 0.0, col: limeGold, sc: 1.10, unlocked: (stats.netWorthTier || 1) >= 2 },
    { y: 1.655, x: 0.21, col: jade, sc: 1.00, unlocked: (stats.fishCount || 0) >= 1 },
    { y: 1.215, x: -0.21, col: gold, sc: 1.02, unlocked: (stats.rushWins || 0) >= 1 },
    { y: 1.215, x: 0.0, col: silver, sc: 1.06, unlocked: (stats.driftBest || 0) >= 1 },
    { y: 1.215, x: 0.21, col: roseGold, sc: 0.98, unlocked: (stats.generosityTotal || 0) >= 300 },
  ];
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const tint = s.unlocked ? s.col : satinPewter;
    pushBox(entries, 'solid', 0.096, 0.024, 0.096, s.x, s.y + 0.012, 0.01, marbleBase);
    pushBox(entries, 'solid', 0.052, 0.014, 0.008, s.x, s.y + 0.013, 0.058, brassPlaque);
    entries.push({
      geo: new THREE.LatheGeometry(cupProfile, 12),
      matKey: 'solid',
      pos: [s.x, s.y + 0.024, 0.01],
      scale: [s.sc, s.sc, s.sc],
      color: tint,
      disposeSource: true,
    });
    entries.push({
      geo: new THREE.OctahedronGeometry(0.015 * s.sc, 0),
      matKey: 'solid',
      pos: [s.x, s.y + 0.024 + 0.205 * s.sc, 0.01],
      color: s.unlocked ? 0xfff0b0 : brassPlaque,
      disposeSource: true,
    });
  }
  // 底层展台（y = 0.776）：精装画册 + 黄铜装饰球
  pushBox(entries, 'solid', 0.19, 0.032, 0.14, -0.18, 0.792, 0.01, 0x2d6253);
  pushBox(entries, 'solid', 0.17, 0.026, 0.12, -0.18, 0.821, 0.01, 0xf3ece0);
  entries.push({ geo: new THREE.SphereGeometry(0.038, 10, 8), matKey: 'solid', pos: [-0.18, 0.872, 0.01], color: brassPlaque, disposeSource: true });
  pushBox(entries, 'solid', 0.26, 0.022, 0.11, 0.14, 0.788, 0.01, marbleBase);
  pushBox(entries, 'solid', 0.22, 0.010, 0.04, 0.14, 0.842, 0.01, 0xf2f4f8);
  pushBox(entries, 'solid', 0.08, 0.042, 0.018, 0.09, 0.866, 0.01, 0xd92d36);
  pushBox(entries, 'solid', 0.08, 0.042, 0.018, 0.19, 0.866, 0.01, 0xd92d36);
  return buildMergedByMaterial(entries).get('solid') || null;
}

function makeOrientedObstacle(cx, cz, lx, lz, w, d, rotY, tag, yMin = null, yMax = null) {
  const rotated90 = Math.abs(Math.sin(rotY || 0)) > 0.5;
  const spanX = rotated90 ? d : w;
  const spanZ = rotated90 ? w : d;
  const entry = {
    minX: cx + lx - spanX * 0.5,
    maxX: cx + lx + spanX * 0.5,
    minZ: cz + lz - spanZ * 0.5,
    maxZ: cz + lz + spanZ * 0.5,
    tag,
    label: tag,
  };
  if (Number.isFinite(yMin)) entry.yMin = yMin;
  if (Number.isFinite(yMax)) entry.yMax = yMax;
  return entry;
}

function computeResidenceTrophySig(stats = {}) {
  return [
    (Number(stats?.netWorthTier) || 1) >= 2 ? '1' : '0',
    (Number(stats?.fishCount) || 0) >= 1 ? '1' : '0',
    (Number(stats?.rushWins) || 0) >= 1 ? '1' : '0',
    (Number(stats?.driftBest) || 0) >= 1 ? '1' : '0',
    (Number(stats?.generosityTotal) || 0) >= 300 ? '1' : '0',
    stats?.letterBoat===true?'1':'0',
  ].join('');
}

/**
 * 轻量纯 JS 布局与碰撞计算（0 网格 / 0 贴图 / ~0.02ms，供启动时秒级注册 IndoorZoneManager 与传送门）
 */
function buildLandmarkResidenceLayout(propId, spec) {
  const [cx, y0, cz] = spec.roomCenter;
  const W = spec.roomW;
  const D = spec.roomD;
  const H = spec.roomH;
  const hw = W * 0.5;
  const hd = D * 0.5;

  const obstacles = [];
  const stairs = [];
  const upperFloors = [];
  const block = (lx, lz, bw, bd, tag, yMin = null, yMax = null) => {
    const entry = {
      minX: cx + lx - bw * 0.5,
      maxX: cx + lx + bw * 0.5,
      minZ: cz + lz - bd * 0.5,
      maxZ: cz + lz + bd * 0.5,
      tag,
      label: tag,
    };
    if (Number.isFinite(yMin)) entry.yMin = yMin;
    if (Number.isFinite(yMax)) entry.yMax = yMax;
    obstacles.push(entry);
  };
  const pt = (lx, lz, ly = 0) => [cx + lx, y0 + ly, cz + lz];

  let entrySpawnPos;
  let entrySpawnYaw = 0;
  let exitInteractPos;
  let viewInteractPos;
  let loftViewInteractPos = null;
  let guestbookInteractPos;
  let photoWallAnchor;
  let wallArtSpec = null;
  let floorStyleKey = 'qingyun_oak';
  let extraFoyerMat = null;
  let upperTimberRects = null;
  let furnitureAnchors = {};
  let showcaseSlots = null;

  if (propId === 'qingyun_studio') {
    floorStyleKey = 'qingyun_oak';
    entrySpawnPos = pt(hw - 1.15, -hd + 1.08);
    entrySpawnYaw = 0;
    exitInteractPos = pt(hw - 1.15, -hd + 0.66);
    viewInteractPos = pt(0.25, hd - 1.05);
    guestbookInteractPos = pt(2.35, -hd + 1.05);
    furnitureAnchors = {
      coffeePos: pt(-2.15, -hd + 1.55),
      sofaPos: pt(-1.82, 0.45),
      vinylPos: pt(hw - 1.12, 0.72),
    };
    photoWallAnchor = { pos: [cx + 0.65, y0 + 2.16, cz - hd + 0.13], rotY: 0 };
    wallArtSpec = {
      key: 'qingyun_street',
      pos: [-hw + 0.12, 1.82, 0.45],
      rotY: Math.PI * 0.5,
      w: 1.24,
      h: 0.82,
    };
    extraFoyerMat = {
      styleKey: 'qingyun_mosaic',
      x: hw - 1.25,
      z: -hd + 0.96,
      w: 2.25,
      d: 1.65,
    };
    showcaseSlots = {
      aquarium: { lx: 0.65, lz: -3.04, rotY: 0 },
      plaque: { lx: 2.18, ly: 1.64, lz: -hd + 0.13, rotY: 0 },
      collectorConsole: { lx: -4.13, lz: 0.45, rotY: Math.PI * 0.5 },
      fridge: { lx: 3.94, lz: 2.08, rotY: -Math.PI * 0.5 },
      furniture: {
        furn_beanbag: { lx: -2.35, lz: 2.38, rotY: 0.35 },
        furn_coffee_bar: { lx: -4.08, lz: -1.35, rotY: Math.PI * 0.5 },
        furn_esports_desk: { lx: 1.90, lz: 2.46, rotY: Math.PI },
        furn_trophy_cabinet: { lx: 4.08, lz: -0.68, rotY: -Math.PI * 0.5 },
        furn_car_model_wall: { lx: -4.16, lz: 1.92, rotY: Math.PI * 0.5 },
      },
    };
    block(-2.65, 0.45, 1.04, 2.24, 'qy_sofa');
    block(-1.15, 0.45, 0.98, 0.98, 'qy_table');
    block(-2.15, -hd + 0.68, 2.48, 1.08, 'qy_bar_and_stools');
    block(hw - 0.38, 0.72, 0.58, 1.86, 'qy_vinyl_console');
    block(hw - 0.34, -1.65, 0.46, 0.98, 'qy_entry_bench');
    block(-hw + 0.65, hd - 0.62, 0.50, 0.50, 'qy_plant_l');
    block(hw - 0.65, hd - 0.62, 0.50, 0.50, 'qy_plant_r');
  } else if (propId === 'yaobu_duplex') {
    const LOFT_Y = 2.64;
    const deckY = y0 + LOFT_Y;
    floorStyleKey = 'yaobu_timber';
    entrySpawnPos = pt(3.35, -hd + 1.18);
    entrySpawnYaw = 0;
    exitInteractPos = pt(3.35, -hd + 0.72);
    viewInteractPos = pt(hw - 1.15, 0.55);
    loftViewInteractPos = pt(3.45, -1.35, LOFT_Y);
    guestbookInteractPos = pt(2.45, -hd + 2.05);
    furnitureAnchors = {
      teaPos: pt(0.55, 1.55, 0),
      bedPos: pt(0.55, -1.48, LOFT_Y),
      deskPos: pt(3.52, -2.55, LOFT_Y),
    };
    photoWallAnchor = { pos: [cx + 0.52, y0 + 1.82, cz - hd + 0.15], rotY: 0 };
    wallArtSpec = {
      key: 'yaobu_ink',
      pos: [0.20, 1.98, hd - 0.13],
      rotY: Math.PI,
      w: 1.48,
      h: 0.96,
    };
    upperTimberRects = [
      { x: -4.44, z: -2.90, w: 1.56, d: 2.24, y: LOFT_Y + 0.002 },
      { x: 0.78, z: -2.31, w: 8.88, d: 3.42, y: LOFT_Y + 0.002 },
    ];
    stairs.push({
      minX: cx - 5.10,
      maxX: cx - 3.64,
      minZ: cz - 1.78,
      maxZ: cz + 1.30,
      axis: 'z',
      startCoord: cz + 1.30,
      endCoord: cz - 1.78,
      startY: y0,
      endY: deckY,
      label: 'yb_staircase',
    });
    upperFloors.push(
      {
        minX: cx - 5.20,
        maxX: cx - 3.60,
        minZ: cz - 4.02,
        maxZ: cz - 1.74,
        y: deckY,
        thickness: 0.16,
        label: 'yb_loft_landing',
      },
      {
        minX: cx - 3.66,
        maxX: cx + 5.22,
        minZ: cz - 4.02,
        maxZ: cz - 0.60,
        y: deckY,
        thickness: 0.16,
        label: 'yb_loft_main',
      }
    );
    const y1Min = y0;
    const y1Max = y0 + 2.48;
    const y2Min = deckY - 0.12;
    const y2Max = deckY + 1.96;
    showcaseSlots = {
      aquarium: { lx: -2.88, lz: 3.72, rotY: Math.PI, yMin: y1Min, yMax: y1Max },
      plaque: { lx: 4.61, ly: 1.62, lz: -hd + 0.14, rotY: 0 },
      collectorConsole: { lx: 0.52, lz: -3.76, rotY: 0, yMin: y1Min, yMax: y1Max },
      fridge: { lx: -4.64, lz: 2.12, rotY: Math.PI * 0.5, yMin: y1Min, yMax: y1Max },
      furniture: {
        furn_beanbag: { lx: 3.45, lz: 2.10, rotY: -0.6, yMin: y1Min, yMax: y1Max },
        furn_coffee_bar: { lx: 4.80, lz: -1.35, rotY: -Math.PI * 0.5, yMin: y1Min, yMax: y1Max },
        furn_esports_desk: { lx: 3.08, lz: 3.56, rotY: Math.PI, yMin: y1Min, yMax: y1Max },
        furn_trophy_cabinet: { lx: 4.86, lz: -2.55, rotY: -Math.PI * 0.5, yMin: y1Min, yMax: y1Max },
        furn_car_model_wall: { lx: 1.42, lz: -2.55, rotY: -Math.PI * 0.5, yMin: y1Min, yMax: y1Max },
      },
    };
    block(-3.60, -0.23, 0.14, 3.06, 'yb_stair_east_rail', y1Min, deckY + 1.50);
    block(-4.43, -2.90, 1.50, 2.24, 'yb_understair_cabinet', y1Min, y0 + 1.85);
    block(1.68, -2.55, 0.18, 1.38, 'yb_lattice_screen', y1Min, y1Max);
    block(-1.60, -hd + 0.42, 2.04, 0.50, 'yb_curio_shelf', y1Min, y0 + 2.42);
    block(0.55, 0.55, 2.36, 1.20, 'yb_tea_table', y1Min, y0 + 1.20);
    block(0.20, hd - 0.82, 3.34, 1.12, 'yb_daybed', y1Min, y0 + 1.40);
    block(-hw + 0.82, hd - 0.85, 0.56, 0.56, 'yb_plant_l', y1Min, y0 + 2.00);
    block(hw - 0.82, hd - 0.85, 0.56, 0.56, 'yb_plant_r', y1Min, y0 + 2.00);
    block(0.78, -0.66, 8.88, 0.16, 'yb_loft_rail_south', y2Min, y2Max);
    block(-4.40, -3.76, 1.06, 0.42, 'yb_loft_landing_console', y2Min, y2Max);
    block(-2.40, -3.68, 1.54, 0.60, 'yb_loft_wardrobe', y2Min, y2Max);
    block(0.55, -2.96, 2.24, 2.04, 'yb_loft_bed', y2Min, y2Max);
    block(-0.88, -3.66, 0.52, 0.48, 'yb_loft_nightstand_l', y2Min, y2Max);
    block(1.98, -3.66, 0.52, 0.48, 'yb_loft_nightstand_r', y2Min, y2Max);
    block(4.56, -2.90, 0.68, 1.48, 'yb_loft_reading_desk', y2Min, y2Max);
    block(3.88, -2.90, 0.52, 0.52, 'yb_loft_reading_chair', y2Min, y2Max);
    block(4.66, -3.78, 0.42, 0.42, 'yb_loft_plant', y2Min, y2Max);
  } else if (propId === 'diwang_72f') {
    floorStyleKey = 'diwang_calacatta';
    entrySpawnPos = pt(4.65, -hd + 1.25);
    entrySpawnYaw = 0;
    exitInteractPos = pt(4.65, -hd + 0.75);
    viewInteractPos = pt(0.50, hd - 1.05);
    guestbookInteractPos = pt(2.90, -hd + 1.45);
    furnitureAnchors = {
      barPos: pt(-3.65, -0.35),
      sofaPos: pt(-0.35, 1.40),
      telescopePos: pt(2.62, hd - 1.02),
    };
    photoWallAnchor = { pos: [cx + 1.15, y0 + 2.24, cz - hd + 0.16], rotY: 0 };
    wallArtSpec = {
      key: 'diwang_gold',
      pos: [-1.05, 1.98, -hd + 0.16],
      rotY: 0,
      w: 1.16,
      h: 0.78,
    };
    showcaseSlots = {
      aquarium: { lx: 1.15, lz: -4.42, rotY: 0 },
      plaque: { lx: 3.44, ly: 1.66, lz: -hd + 0.16, rotY: 0 },
      collectorConsole: { lx: -0.82, lz: -4.44, rotY: 0 },
      fridge: { lx: -5.82, lz: -3.10, rotY: Math.PI * 0.5 },
      furniture: {
        furn_beanbag: { lx: -3.85, lz: 3.55, rotY: 0.5 },
        furn_coffee_bar: { lx: 5.95, lz: -2.85, rotY: -Math.PI * 0.5 },
        furn_esports_desk: { lx: -5.60, lz: 1.65, rotY: Math.PI * 0.5 },
        furn_trophy_cabinet: { lx: 2.48, lz: -4.44, rotY: 0 },
        furn_car_model_wall: { lx: 6.02, lz: 0.15, rotY: -Math.PI * 0.5 },
      },
    };
    block(-0.35, 0.65, 4.40, 1.04, 'dw_sofa_main');
    block(-2.08, 1.85, 1.00, 1.46, 'dw_sofa_l');
    block(1.38, 1.85, 1.00, 1.46, 'dw_sofa_r');
    block(-0.35, 2.05, 1.78, 1.10, 'dw_table');
    block(-3.65, -1.45, 3.56, 1.36, 'dw_bar_and_stools');
    block(-3.65, -hd + 0.42, 3.88, 0.52, 'dw_wine_wall');
    block(4.95, 2.15, 1.50, 1.04, 'dw_car_plinth');
    block(3.25, hd - 0.92, 0.62, 0.62, 'dw_telescope');
    block(-hw + 0.95, hd - 0.95, 0.62, 0.62, 'dw_plant_l');
    block(hw - 0.95, -1.65, 0.60, 0.60, 'dw_plant_r');
  } else {
    floorStyleKey = 'yacht_teak';
    entrySpawnPos = pt(0.05, 1.95);
    entrySpawnYaw = 0;
    exitInteractPos = pt(4.15, -hd + 0.75);
    viewInteractPos = pt(0.05, 2.85);
    guestbookInteractPos = pt(2.90, -1.85);
    furnitureAnchors = {
      jacuzziPos: pt(0.88, 2.38),
      champagnePos: pt(-1.18, 2.55),
      sofaPos: pt(-1.95, -0.82),
    };
    photoWallAnchor = { pos: [cx - 2.35, y0 + 2.02, cz - hd + 0.16], rotY: 0 };
    wallArtSpec = {
      key: 'yacht_chart',
      pos: [1.05, 1.88, -hd + 0.16],
      rotY: 0,
      w: 1.24,
      h: 0.82,
    };
    showcaseSlots = {
      aquarium: { lx: 5.44, lz: -0.85, rotY: -Math.PI * 0.5 },
      plaque: { lx: 5.25, ly: 1.62, lz: -hd + 0.17, rotY: 0 },
      collectorConsole: { lx: -2.35, lz: -3.55, rotY: 0 },
      fridge: { lx: -5.35, lz: -2.88, rotY: Math.PI * 0.5 },
      furniture: {
        furn_beanbag: { lx: 1.70, lz: -0.55, rotY: -0.4 },
        furn_coffee_bar: { lx: -5.38, lz: -0.15, rotY: Math.PI * 0.5 },
        furn_esports_desk: { lx: 3.55, lz: 0.24, rotY: Math.PI },
        furn_trophy_cabinet: { lx: -4.25, lz: -3.54, rotY: 0 },
        furn_car_model_wall: { lx: -5.50, lz: -1.65, rotY: Math.PI * 0.5 },
      },
    };
    block(-2.35, -1.55, 3.74, 1.06, 'yc_sofa');
    block(-3.98, -0.78, 0.94, 0.82, 'yc_sofa_chaise');
    block(-2.10, -0.25, 1.70, 0.92, 'yc_table');
    block(1.05, -hd + 1.02, 2.82, 0.88, 'yc_helm_bar');
    block(-4.05, 0.85, 3.36, 0.16, 'yc_glass_wing_l');
    block(4.05, 0.85, 3.36, 0.16, 'yc_glass_wing_r');
    block(-3.45, 2.45, 1.10, 1.96, 'yc_lounger_l');
    block(3.95, 2.45, 1.10, 1.96, 'yc_lounger_r');
    block(1.95, 2.38, 1.72, 1.72, 'yc_jacuzzi_spa');
    block(-1.95, 2.55, 0.72, 0.72, 'yc_champagne_side');
    block(-5.15, 1.55, 0.56, 0.56, 'yc_plant_l');
    block(5.15, 1.55, 0.56, 0.56, 'yc_plant_r');
  }

  // 注册常驻生态水族箱碰撞包络（随 setAquariumTier 实时原地更新 minX/maxX/minZ/maxZ）
  const aqSlot = showcaseSlots.aquarium;
  const aqDefTier = RESIDENCE_AQUARIUM_TIERS.tank_8;
  const aquariumObstacle = makeOrientedObstacle(
    cx,
    cz,
    aqSlot.lx,
    aqSlot.lz,
    aqDefTier.halfW * 2,
    0.44,
    aqSlot.rotY,
    `aquarium_${propId}`,
    aqSlot.yMin ?? null,
    aqSlot.yMax ?? null
  );
  obstacles.push(aquariumObstacle);

  const aqFx = Math.sin(aqSlot.rotY || 0);
  const aqFz = Math.cos(aqSlot.rotY || 0);
  const aquariumPos = pt(aqSlot.lx, aqSlot.lz, 0);
  const aquariumInteractPos = new THREE.Vector3(
    cx + aqSlot.lx + aqFx * 0.95,
    y0,
    cz + aqSlot.lz + aqFz * 0.95
  );

  const frSlot = showcaseSlots.fridge;
  const frFx = Math.sin(frSlot.rotY || 0);
  const frFz = Math.cos(frSlot.rotY || 0);
  const fridgeInteractPos = pt(frSlot.lx + frFx * 0.92, frSlot.lz + frFz * 0.92, 0);

  const ccSlot = showcaseSlots.collectorConsole;
  const ccFx = Math.sin(ccSlot.rotY || 0);
  const ccFz = Math.cos(ccSlot.rotY || 0);
  const ccRx = Math.cos(ccSlot.rotY || 0);
  const ccRz = -Math.sin(ccSlot.rotY || 0);
  const vinylInteractPos = pt(
    ccSlot.lx + ccRx * -0.62 + ccFx * 0.56,
    ccSlot.lz + ccRz * -0.62 + ccFz * 0.56,
    0
  );

  const roomBounds = {
    minX: cx - hw + 0.42,
    maxX: cx + hw - 0.42,
    minY: y0,
    maxY: y0 + H - 0.25,
    ceilingY: y0 + H - 0.25,
    minZ: cz - hd + 0.42,
    maxZ: cz + hd - 0.45,
    obstacles,
    ...(stairs.length > 0 ? { stairs } : {}),
    ...(upperFloors.length > 0 ? { upperFloors } : {}),
  };

  return {
    id: propId,
    zoneId: spec.zoneId,
    roomBounds,
    entrySpawnPos,
    entrySpawnYaw,
    exitInteractPos,
    viewInteractPos,
    loftViewInteractPos,
    guestbookInteractPos,
    aquariumPos,
    aquariumInteractPos,
    aquariumObstacle,
    fridgeInteractPos,
    vinylInteractPos,
    showcaseSlots,
    furnitureAnchors,
    photoWallAnchor,
    wallArtSpec,
    floorStyleKey,
    extraFoyerMat,
    upperTimberRects,
    lookTarget: spec.lookTarget,
  };
}

/**
 * 构建 4 套地标豪宅的 1802 级精装缓存合批 3D 室内空间（按需懒加载，首次进入时才建几何与贴图）
 * （0 动态光源、严格碰撞注册、支持 5 套主题色调与实景照片墙）
 */
function buildLandmarkResidenceInterior(propId, spec, precomputedLayout = null) {
  const [cx, y0, cz] = spec.roomCenter;
  const W = spec.roomW;
  const D = spec.roomD;
  const H = spec.roomH;
  const hw = W * 0.5;
  const hd = D * 0.5;

  const layout = precomputedLayout || buildLandmarkResidenceLayout(propId, spec);
  const {
    roomBounds,
    entrySpawnPos,
    entrySpawnYaw,
    exitInteractPos,
    viewInteractPos,
    loftViewInteractPos,
    guestbookInteractPos,
    aquariumPos,
    aquariumInteractPos,
    aquariumObstacle,
    fridgeInteractPos,
    vinylInteractPos,
    showcaseSlots,
    furnitureAnchors,
    photoWallAnchor,
    wallArtSpec,
    floorStyleKey,
    extraFoyerMat,
    upperTimberRects,
  } = layout;

  // 缓存该房产的静态合批 BufferGeometry（wall / solid / thin / lamp / soft / glass）
  const cachedGeos = getOrCreateCached(_interiorProtoCache, `res_geo_${propId}_craft_v7`, () => {
    const entries = [];
    const wall = (lx, ly, lz, w, h, d, col, rot = null) => pushBox(entries, 'wall', w, h, d, lx, ly, lz, col, rot);
    const furn = (lx, ly, lz, w, h, d, col, rot = null) => pushBox(entries, 'solid', w, h, d, lx, ly, lz, col, rot);
    const cush = (lx, ly, lz, w, h, d, r, col, rot = null) => pushCushion(entries, 'solid', w, h, d, r, lx, ly, lz, col, rot);
    const furnCyl = (lx, ly, lz, rt, rb, h, segs, col, rot = null) => pushCyl(entries, 'solid', rt, rb, h, segs, lx, ly, lz, col, rot);
    const rail = (lx, ly, lz, w, h, d, col, rot = null) => pushBox(entries, 'thin', w, h, d, lx, ly, lz, col, rot);
    const lamp = (lx, ly, lz, w, h, d, col, rot = null) => pushBox(entries, 'lamp', w, h, d, lx, ly, lz, col, rot);
    const lampCyl = (lx, ly, lz, rt, rb, h, segs, col, rot = null) => pushCyl(entries, 'lamp', rt, rb, h, segs, lx, ly, lz, col, rot);
    const soft = (lx, ly, lz, w, h, d, col, rot = null) => pushBox(entries, 'soft', w, h, d, lx, ly, lz, col, rot);
    const softCyl = (lx, ly, lz, rt, rb, h, segs, col, rot = null) => pushCyl(entries, 'soft', rt, rb, h, segs, lx, ly, lz, col, rot);
    const glass = (lx, ly, lz, w, h, d, col = 0xdff2fa, rot = null) => pushBox(entries, 'glass', w, h, d, lx, ly, lz, col, rot);

    if (propId === 'qingyun_studio') {
      // ================================================================
      // 1. 青云老街 · 骑楼复古 Studio（红砖拱窗 + 岭南花砖玄关 + 暖橡木地板 + 黄铜吊扇 + 黑胶唱片架）
      // ================================================================
      const brick = 0xb55740;
      const brickLight = 0xc96c52;
      const plaster = 0xf4ecdd;
      const sage = 0x2d6253;
      const sageLight = 0x457d6c;
      const oak = 0x9b6d47;
      const walnut = 0x5c3c27;
      const brass = 0xd2ac5e;
      const iron = 0x262d35;
      const cream = 0xf8f2e4;

      // 四周建筑围护 + 踢脚线 + 天花嵌入式灯槽吊顶
      wall(0, H * 0.5, -hd, W, H, 0.16, plaster);
      wall(0, 0.62, -hd + 0.10, W - 0.16, 1.24, 0.05, brick); // 北墙红砖半墙护裙
      wall(0, 1.25, -hd + 0.11, W - 0.16, 0.05, 0.08, oak);
      wall(-hw, H * 0.5, 0, 0.16, H, D, plaster);
      wall(hw, H * 0.5, 0, 0.16, H, D, plaster);
      // 东西墙木踢脚线 & 顶角线
      for (const sx of [-1, 1]) {
        furn(sx * (hw - 0.10), 0.06, 0, 0.04, 0.12, D - 0.2, oak);
        soft(sx * (hw - 0.11), H - 0.10, 0, 0.06, 0.08, D - 0.2, cream);
      }
      wall(0, H + 0.07, 0, W, 0.14, D, cream);
      // 嵌入式天花反光灯槽（0 动态光源）
      wall(0, H - 0.10, -hd + 0.34, W - 0.3, 0.16, 0.52, cream);
      wall(0, H - 0.10, hd - 0.34, W - 0.3, 0.16, 0.52, cream);
      lamp(0, H - 0.14, -hd + 0.56, W - 0.9, 0.03, 0.04, 0xffe4b2);
      lamp(0, H - 0.14, hd - 0.56, W - 0.9, 0.03, 0.04, 0xffe4b2);

      // 南向（+Z）三开间岭南红砖圆拱骑楼窗墙 + 墨绿窗棂 + 玻璃 + 垂坠亚麻窗帘
      wall(0, H - 0.22, hd - 0.12, W, 0.44, 0.26, brick);
      const archPiers = [-hw + 0.18, -1.5, 1.5, hw - 0.18];
      for (const px of archPiers) {
        wall(px, H * 0.5, hd - 0.12, 0.32, H, 0.26, brick);
        furn(px, 2.26, hd - 0.12, 0.38, 0.08, 0.30, cream); // 柱头石膏线脚
      }
      // 三道连续弧形砖砌拱券（每拱 7 块拱石）
      const archCenters = [-2.91, 0.0, 2.91];
      const archSpans = [2.42, 2.68, 2.42];
      for (let a = 0; a < 3; a++) {
        const acx = archCenters[a];
        const rad = archSpans[a] * 0.5;
        const springY = 2.26;
        for (let k = 0; k <= 6; k++) {
          const ang = (k / 6) * Math.PI;
          const vx = acx + Math.cos(ang) * rad * 0.94;
          const vy = springY + Math.sin(ang) * 0.52;
          wall(vx, vy, hd - 0.12, 0.42, 0.15, 0.26, k % 2 === 0 ? brick : brickLight, [0, 0, ang - Math.PI * 0.5]);
        }
        // 复古墨绿木窗棂横梃 + 上部玻璃
        furn(acx, 2.24, hd - 0.12, archSpans[a] - 0.1, 0.055, 0.07, sage);
        glass(acx, 2.52, hd - 0.12, archSpans[a] - 0.18, 0.52, 0.02, 0xe8f4f8);
      }
      // 东西两侧窗边飘逸亚麻垂帘（soft 非阻挡）
      pushCurtain(entries, 'soft', -hw + 0.68, hd - 0.36, 0.88, 0.06, H - 0.22, 0xe6d7be, 'z', -1);
      pushCurtain(entries, 'soft', hw - 0.68, hd - 0.36, 0.88, 0.06, H - 0.22, 0xe6d7be, 'z', -1);

      // 南侧复古锻铁几何栏杆（isThinBarrier）
      rail(0, 0.96, hd - 0.12, W - 0.36, 0.06, 0.08, iron);
      rail(0, 0.14, hd - 0.12, W - 0.36, 0.04, 0.05, iron);
      rail(0, 0.55, hd - 0.12, W - 0.36, 0.035, 0.04, brass);
      for (let i = -9; i <= 9; i++) {
        rail(i * 0.44, 0.55, hd - 0.12, 0.03, 0.88, 0.03, iron);
      }

      // 复古黄铜四叶吊扇（悬于 y = 2.66m，soft 非阻挡）
      softCyl(0, H - 0.18, 0.25, 0.025, 0.025, 0.34, 8, brass);
      softCyl(0, 2.74, 0.25, 0.13, 0.13, 0.09, 14, brass);
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + 0.35;
        soft(
          Math.cos(ang) * 0.46,
          2.74,
          0.25 + Math.sin(ang) * 0.46,
          0.66,
          0.02,
          0.16,
          walnut,
          [0.08, -ang, 0],
        );
      }
      lampCyl(0, 2.62, 0.25, 0.14, 0.10, 0.15, 14, 0xffe8ba);

      // 北墙入户复古墨绿百叶木门（x = hw - 1.15 = 3.25）+ 门套 + 黄铜门把手
      furn(hw - 1.15, 1.16, -hd + 0.12, 1.18, 2.32, 0.10, walnut);
      furn(hw - 1.15, 1.13, -hd + 0.17, 1.02, 2.20, 0.05, sage);
      for (let i = 0; i < 6; i++) {
        furn(hw - 1.15, 0.42 + i * 0.26, -hd + 0.20, 0.72, 0.12, 0.025, sageLight);
      }
      furn(hw - 1.52, 1.04, -hd + 0.22, 0.14, 0.038, 0.06, brass);
      // 东墙玄关换鞋凳 + 衣帽挂钩
      furn(hw - 0.34, 0.40, -1.65, 0.42, 0.08, 0.94, oak);
      cush(hw - 0.34, 0.47, -1.65, 0.38, 0.08, 0.88, 0.03, 0xd9c5a6);
      for (const dz of [-0.36, 0.36]) {
        furn(hw - 0.34, 0.20, -1.65 + dz, 0.36, 0.38, 0.05, walnut);
      }

      // 客厅地毯 + 多件式胡桃木奶油皮复古双人沙发 + 抱枕 + 圆润茶几咖啡套组
      pushWovenRug(entries, -1.85, 0.45, 3.15, 2.65, 0xdfd0b6, 0xb55740, 0x2d6253);
      const sx = -2.65;
      const sz = 0.45;
      furn(sx, 0.17, sz, 0.96, 0.16, 2.18, walnut);
      for (const dz of [-0.48, 0.48]) {
        cush(sx + 0.06, 0.39, sz + dz, 0.84, 0.22, 0.94, 0.075, 0xc98a5b);
        cush(sx - 0.32, 0.72, sz + dz, 0.22, 0.56, 0.94, 0.08, 0xb87648, [0, 0, 0.09]);
      }
      for (const side of [-1, 1]) {
        cush(sx, 0.48, sz + side * 1.02, 0.92, 0.44, 0.16, 0.06, walnut);
      }
      cush(sx - 0.12, 0.65, sz - 0.62, 0.16, 0.34, 0.36, 0.06, sageLight, [0, 0.22, 0.14]);
      cush(sx - 0.12, 0.65, sz + 0.58, 0.16, 0.34, 0.36, 0.06, cream, [0, -0.20, 0.14]);

      // 复古胡桃黄铜茶几 + 手冲咖啡壶与精装书
      const tx = -1.15;
      const tz = 0.45;
      furnCyl(tx, 0.38, tz, 0.46, 0.44, 0.055, 20, oak);
      for (const [dx, dz] of [
        [-0.24, -0.24],
        [0.24, -0.24],
        [-0.24, 0.24],
        [0.24, 0.24],
      ]) {
        furnCyl(tx + dx, 0.18, tz + dz, 0.018, 0.015, 0.36, 8, brass);
      }
      furn(tx - 0.12, 0.43, tz - 0.06, 0.24, 0.04, 0.18, sage, [0, 0.24, 0]);
      furnCyl(tx + 0.12, 0.48, tz + 0.08, 0.055, 0.072, 0.14, 12, cream);
      furnCyl(tx + 0.04, 0.445, tz + 0.20, 0.032, 0.028, 0.068, 10, brick);

      // 北西侧：岭南复古早餐手冲咖啡岛台 + 意式咖啡机 + 2 张高脚凳 + 吊灯
      const bx = -2.15;
      const bz = -hd + 0.58;
      furn(bx, 0.47, bz, 2.36, 0.94, 0.66, sage);
      for (let i = 0; i < 9; i++) {
        furn(bx - 1.04 + i * 0.26, 0.48, bz + 0.34, 0.05, 0.78, 0.03, sageLight);
      }
      furn(bx, 0.97, bz, 2.44, 0.065, 0.74, cream);
      // 精工复古 E61 意式咖啡机（圆角哑黑机身 + 镀铬冲煮头与实木手柄 + 指针压力表 + 蒸汽棒 + 接水滤栅 + 磨豆机豆仓）
      const qEmX = bx - 0.58;
      const qEmY = 1.002;
      const qEmZ = bz - 0.04;
      cush(qEmX, qEmY + 0.16, qEmZ - 0.04, 0.34, 0.30, 0.24, 0.022, iron);
      cush(qEmX, qEmY + 0.255, qEmZ + 0.08, 0.32, 0.10, 0.14, 0.014, 0xd4dde6);
      furn(qEmX, qEmY + 0.02, qEmZ + 0.08, 0.30, 0.036, 0.14, 0xd4dde6);
      furnCyl(qEmX, qEmY + 0.18, qEmZ + 0.10, 0.034, 0.032, 0.056, 12, 0xd4dde6);
      furnCyl(qEmX + 0.02, qEmY + 0.145, qEmZ + 0.17, 0.011, 0.014, 0.11, 8, walnut, [Math.PI * 0.5, 0, -0.2]);
      furnCyl(qEmX, qEmY + 0.258, qEmZ + 0.152, 0.026, 0.026, 0.014, 12, 0xffffff, [Math.PI * 0.5, 0, 0]);
      furnCyl(qEmX - 0.095, qEmY + 0.16, qEmZ + 0.115, 0.006, 0.006, 0.12, 6, 0xd4dde6, [0.35, 0, 0.18]);
      furnCyl(qEmX - 0.08, qEmY + 0.33, qEmZ - 0.03, 0.032, 0.024, 0.046, 10, cream);
      furnCyl(qEmX + 0.05, qEmY + 0.33, qEmZ - 0.03, 0.032, 0.024, 0.046, 10, cream);
      // 磨豆机与手冲壶
      furnCyl(bx + 0.05, qEmY + 0.08, bz, 0.052, 0.060, 0.16, 10, iron);
      furnCyl(bx + 0.05, qEmY + 0.20, bz, 0.068, 0.040, 0.085, 10, 0x3b2214);
      furnCyl(bx + 0.42, qEmY + 0.075, bz, 0.055, 0.068, 0.15, 12, brass);
      furn(bx, 2.08, -hd + 0.26, 2.24, 0.06, 0.34, oak);
      lamp(bx, 2.03, -hd + 0.28, 2.10, 0.025, 0.035, 0xffe8ba);
      for (const sdx of [-0.55, 0.55]) {
        furnCyl(bx + sdx, 0.34, bz + 0.66, 0.025, 0.028, 0.66, 8, iron);
        furnCyl(bx + sdx, 0.68, bz + 0.66, 0.17, 0.16, 0.06, 14, oak);
      }
      // 天花嵌入式暖白 LED 筒灯圆盘（0 动态光源）
      for (const [dlx, dlz] of [[-2.4, -1.5], [0.8, -1.5], [2.8, -1.5], [-2.2, 1.8], [2.2, 1.8]]) {
        softCyl(dlx, H - 0.008, dlz, 0.09, 0.09, 0.015, 12, iron);
        lampCyl(dlx, H - 0.018, dlz, 0.072, 0.072, 0.010, 12, 0xfff0cc);
      }

      // 东墙：胡桃木黑胶唱片机边柜 + 书架 + 音箱
      const rx = hw - 0.38;
      const rz = 0.72;
      furn(rx, 0.44, rz, 0.48, 0.88, 1.76, walnut);
      furn(rx, 0.90, rz, 0.52, 0.05, 1.82, oak);
      // 黑胶唱机与黑胶唱片
      furn(rx, 0.97, rz - 0.08, 0.36, 0.09, 0.46, iron);
      furnCyl(rx, 1.025, rz - 0.08, 0.15, 0.15, 0.015, 16, 0x16191f);
      furnCyl(rx, 1.035, rz - 0.08, 0.045, 0.045, 0.016, 10, brick);
      // 复古木质双书架音箱
      for (const dz of [-0.62, 0.58]) {
        furn(rx, 1.12, rz + dz, 0.26, 0.38, 0.24, walnut);
        furnCyl(rx - 0.135, 1.08, rz + dz, 0.075, 0.075, 0.015, 12, iron, [0, 0, Math.PI * 0.5]);
      }
      // 上层两层展示唱片隔板 + 彩色唱片封套
      for (const sy of [1.56, 1.98]) {
        furn(rx + 0.04, sy, rz, 0.34, 0.04, 1.66, oak);
        for (let k = 0; k < 5; k++) {
          const cols = [brick, sage, brass, 0x3b6ea5, 0xd47d4a];
          furn(rx + 0.06, sy + 0.17, rz - 0.60 + k * 0.29, 0.04, 0.30, 0.24, cols[k % cols.length]);
        }
      }
      lamp(rx + 0.10, 1.52, rz, 0.03, 0.025, 1.54, 0xffe4b0);

      // 阳台两角陶盆绿植
      pushPottedPlant(entries, 'solid', -hw + 0.65, 0, hd - 0.62, brick, sageLight, sage, 0.92);
      pushPottedPlant(entries, 'solid', hw - 0.65, 0, hd - 0.62, brick, sageLight, sage, 0.92);
    } else if (propId === 'yaobu_duplex') {
      // ================================================================
      // 2. 窑埠古镇 · 临江双层复式民宿（5.5m 挑空坡顶木梁 + 11 级可通行实木楼梯 + 敞开楼梯井 + 2F 精品临江主卧套房 + 1F 精工格栅博古柜 + 宫灯 + 功夫茶席）
      // ================================================================
      const cream = 0xf4eee0;
      const ivory = 0xf7f2e7;
      const timber = 0x5c3926;
      const walnut = 0x452a1b;
      const oak = 0x996d49;
      const oakWarm = 0xb5865a;
      const slate = 0x3a434c;
      const jade = 0x2e6f60;
      const jadeSoft = 0x6b9487;
      const gold = 0xdcb464;
      const clay = 0xc26e52;
      const LOFT_Y = 2.64; // 二层完成面标高（一层净高 2.48m，二层梁下净高 2.62m >= 2.30m）
      const LOFT_FRONT_Z = -0.60; // 阁楼南沿，确保 2F 床尾前 1.20m 宽敞漫步走廊

      // 南北双层挑空墙体 + 1F/2F 木踢脚线
      wall(0, H * 0.5, -hd, W, H, 0.18, cream);
      wall(0, H * 0.5, hd, W, H, 0.18, cream);
      furn(0, 0.07, -hd + 0.11, W - 0.2, 0.14, 0.05, timber);
      furn(0, 0.07, hd - 0.11, W - 0.2, 0.14, 0.05, timber);
      furn(0, LOFT_Y + 0.065, -hd + 0.11, W - 0.2, 0.13, 0.04, timber); // 二层北墙实木踢脚线

      // 挑空人字木桁架天花板（5.50m 顶，横梁底 5.26m，二层头顶净高足足 2.62m！）+ 暖白筒灯 + 暗藏灯槽（0 动态光源）
      wall(0, H + 0.08, 0, W, 0.16, D, walnut);
      for (const bx of [-3.6, -1.2, 1.2, 3.6]) {
        wall(bx, H - 0.12, 0, 0.20, 0.24, D - 0.2, timber);
      }
      wall(0, H - 0.22, 0.72, W - 0.3, 0.22, 0.22, walnut); // 挑空中庭主脊木梁（位于客厅上方，不压二层头顶）
      lamp(0, H - 0.14, -hd + 0.42, W - 0.9, 0.04, 0.05, 0xffe4aa);
      lamp(0, H - 0.14, hd - 0.42, W - 0.9, 0.04, 0.05, 0xffe4aa);
      // 二层天花嵌入式暖白洗墙筒灯阵列（让二层卧室与阅读区昼夜都明亮通透！）
      for (const dlx of [-4.2, -2.2, 0.55, 3.2, 4.4]) {
        softCyl(dlx, H - 0.008, -2.35, 0.095, 0.095, 0.015, 12, walnut);
        lampCyl(dlx, H - 0.018, -2.35, 0.076, 0.076, 0.010, 12, 0xfff1ce);
      }

      // 东西双面通高落地古建木构巨窗（东望龙城阁、西望百里柳江）+ 二层无遮挡观景窗框 + 玻璃 + 丝绸长帘
      for (const side of [-1, 1]) {
        const wx = side * (hw - 0.14);
        wall(wx, H - 0.26, 0, 0.26, 0.52, D, timber);
        for (const sz of [-hd + 0.20, -1.65, 1.65, hd - 0.20]) {
          wall(wx, H * 0.5, sz, 0.26, H, 0.26, timber);
        }
        // 中式横棂严格对齐 2F 楼板边（2.56m）与顶窗楣（4.94m），绝不挡 2F 站立视线（4.22m）！
        furn(wx, 2.56, 0, 0.12, 0.14, D - 0.4, walnut);
        furn(wx, 4.94, 0, 0.10, 0.08, D - 0.4, walnut);
        glass(wx, 2.65, 0, 0.03, 4.55, D - 0.5, 0xe8f5f3);
        // 1F 低护栏（isThinBarrier）
        rail(wx, 0.96, 0, 0.09, 0.07, D - 0.4, timber);
        rail(wx, 0.14, 0, 0.06, 0.05, D - 0.4, timber);
        for (let i = -7; i <= 7; i++) {
          rail(wx, 0.55, i * 0.48, 0.04, 0.84, 0.04, slate);
        }
        // 2F 靠窗轻盈安全护栏（腰高 0.92m，仅覆盖 2F 楼板段，观江零遮挡！）
        const rStart = -hd + 0.24;
        const rEnd = side > 0 ? LOFT_FRONT_Z : -1.78;
        const rMid = (rStart + rEnd) * 0.5;
        const rLen = rEnd - rStart;
        rail(wx - side * 0.04, LOFT_Y + 0.92, rMid, 0.07, 0.06, rLen, timber);
        rail(wx - side * 0.04, LOFT_Y + 0.50, rMid, 0.035, 0.035, rLen, gold);
        for (let rz = rStart + 0.24; rz <= rEnd - 0.12; rz += 0.46) {
          rail(wx - side * 0.04, LOFT_Y + 0.46, rz, 0.035, 0.90, 0.035, slate);
        }
        // 丝绸垂坠长帘收在南北窗角（soft 非阻挡）
        pushCurtain(entries, 'soft', wx - side * 0.28, -hd + 0.88, 0.92, 0.08, H - 0.42, 0xe5d8c0, 'x', -side);
        pushCurtain(entries, 'soft', wx - side * 0.28, hd - 0.88, 0.92, 0.08, H - 0.42, 0xe5d8c0, 'x', -side);
      }

      // ================================================================
      // 二层 L 形挑空复式楼板（严格在楼梯井 x ∈ [-5.22, -3.66], z ∈ [-1.78, -0.60] 敞开切口，绝不穿板撞头！）
      // ================================================================
      // 1) 西北角二层上梯平台（x ∈ [-5.22, -3.66], z ∈ [-4.02, -1.78], 顶面 y = LOFT_Y - 0.020，与二层木地板保持 22mm 零 Z-fighting 安全间距！）
      wall(-4.44, LOFT_Y - 0.095, -2.90, 1.56, 0.15, 2.24, timber);
      // 2) 主体二层阁楼套房楼板（x ∈ [-3.66, +5.22], z ∈ [-4.02, -0.60], 顶面 y = LOFT_Y - 0.020）
      wall(0.78, LOFT_Y - 0.095, -2.31, 8.88, 0.15, 3.42, timber);
      // 楼板南沿装饰木檐线 + 暗藏暖白灯槽 + 4 枚阁楼底面暖白筒灯（照亮 1F 玄关与博古柜）
      furn(0.78, LOFT_Y - 0.08, LOFT_FRONT_Z + 0.02, 8.88, 0.18, 0.06, walnut);
      lamp(0.78, LOFT_Y - 0.18, LOFT_FRONT_Z - 0.06, 8.40, 0.03, 0.04, 0xffe1a2);
      for (const dlx of [-2.4, -0.4, 1.4, 3.4]) {
        softCyl(dlx, LOFT_Y - 0.165, -2.30, 0.088, 0.088, 0.014, 12, walnut);
        lampCyl(dlx, LOFT_Y - 0.175, -2.30, 0.070, 0.070, 0.010, 12, 0xfff0cc);
      }

      // 二层全包围防坠护栏（除楼梯井入口 x ∈ [-5.06, -3.66] @ z = -1.78 外，全部临空边加装新中式木金栏杆！）
      const railTopY = LOFT_Y + 0.94;
      const railMidY = LOFT_Y + 0.50;
      const railBotY = LOFT_Y + 0.08;
      // 1) 主南向挑空护栏（x = -3.60 .. +5.14, z = -0.66）
      rail(0.77, railTopY, LOFT_FRONT_Z - 0.06, 8.76, 0.08, 0.09, timber);
      rail(0.77, railMidY, LOFT_FRONT_Z - 0.06, 8.76, 0.04, 0.04, gold);
      rail(0.77, railBotY, LOFT_FRONT_Z - 0.06, 8.76, 0.05, 0.06, walnut);
      for (let rx = -3.40; rx <= 5.05; rx += 0.42) {
        rail(rx, LOFT_Y + 0.49, LOFT_FRONT_Z - 0.06, 0.035, 0.86, 0.035, timber);
      }
      // 2) 楼梯井东侧转角护栏（x = -3.60, z = -1.78 .. -0.66，与楼梯斜扶手和主南栏杆精准合拢！）
      rail(-3.60, railTopY, -1.22, 0.09, 0.08, 1.16, timber);
      rail(-3.60, railMidY, -1.22, 0.04, 0.04, 1.16, gold);
      rail(-3.60, railBotY, -1.22, 0.06, 0.05, 1.16, walnut);
      for (const rz of [-1.52, -1.22, -0.92]) {
        rail(-3.60, LOFT_Y + 0.49, rz, 0.035, 0.86, 0.035, timber);
      }
      // 二层栏杆两枚黄铜顶饰实木将军柱（楼梯口转角 & 南廊转角）
      for (const pz of [-1.78, LOFT_FRONT_Z - 0.06]) {
        rail(-3.60, LOFT_Y + 0.50, pz, 0.11, 1.02, 0.11, walnut);
        furn(-3.60, LOFT_Y + 1.03, pz, 0.13, 0.04, 0.13, gold);
      }

      // ================================================================
      // 西侧 11 级宽幅可通行实木直跑楼梯（x ∈ [-5.06, -3.68]，z: +1.30 -> -1.78，y: 0 -> 2.64m）
      // ================================================================
      const stX = -4.37;
      const stW = 1.38;
      const stCount = 11;
      const stRise = LOFT_Y / stCount; // 0.24m
      const stRun = 0.28; // 总水平进深 3.08m (+1.30 -> -1.78)
      for (let s = 0; s < stCount; s++) {
        const topY = (s + 1) * stRise;
        const sz = 1.30 - (s + 0.5) * stRun;
        // 厚实暖橡木踏板（soft 非阻挡：由 roomBounds.stairs 精确平滑托举高度，绝不卡脚！）
        soft(stX, topY - 0.028, sz, stW, 0.056, stRun + 0.03, oakWarm);
        // 实木胡桃满砌踢板（封实每级踏步下方与侧面，与楼梯下储物柜严丝合缝）
        soft(stX, topY * 0.5 - 0.028, sz, stW - 0.06, Math.max(0.06, topY - 0.056), stRun, timber);
        // 隔级暗藏踏步前缘微暖引导灯带（0 动态光源）
        if (s % 2 === 0) {
          lamp(stX, topY - 0.058, sz + stRun * 0.46, stW - 0.28, 0.014, 0.014, 0xffe4a8);
        }
        // 东侧扶手竖杆（x = -3.60）
        rail(-3.60, topY + 0.46, sz, 0.036, 0.92, 0.036, timber);
      }
      // 楼梯两侧倾斜胡桃木承重斜梁（Three.js 右手定则 R_x(+theta): +Z 向下、-Z 向上，严格匹配 2.64 / 3.08！）
      const stairPitch = Math.atan2(LOFT_Y, stCount * stRun);
      const stairLen = Math.hypot(LOFT_Y, stCount * stRun);
      soft(-5.04, LOFT_Y * 0.5 - 0.08, -0.24, 0.07, 0.22, stairLen, walnut, [stairPitch, 0, 0]);
      rail(-3.62, LOFT_Y * 0.5 - 0.08, -0.24, 0.09, 0.24, stairLen, walnut, [stairPitch, 0, 0]);
      // 底部实木将军柱 + 精确衔接底柱(y=1.00,z=+1.30)至二层转角柱(y=3.60,z=-1.78)的斜扶手（零错位！）
      rail(-3.60, 0.51, 1.30, 0.11, 1.02, 0.11, walnut);
      furn(-3.60, 1.04, 1.30, 0.13, 0.04, 0.13, gold);
      const railPitch = Math.atan2(LOFT_Y + 0.96 - 1.00, 3.08);
      const railLen = Math.hypot(LOFT_Y + 0.96 - 1.00, 3.08);
      rail(-3.60, (1.00 + LOFT_Y + 0.96) * 0.5, -0.24, 0.08, 0.07, railLen + 0.04, timber, [railPitch, 0, 0]);

      // 1F 楼梯平台下方嵌入式胡桃格栅储物壁柜 + 32cm 实凹发光禅意花艺壁龛（x ∈ [-5.17, -3.69], z ∈ [-4.01, -1.79], y = 0..2.48）
      furn(-4.43, 0.63, -2.90, 1.48, 1.26, 2.22, walnut); // 下段格栅储物底柜
      for (let i = 0; i < 8; i++) {
        furn(-3.67, 0.62, -3.80 + i * 0.25, 0.025, 1.06, 0.16, oak); // 面向客厅的竖向格栅收纳门板
      }
      furn(-3.65, 0.72, -2.94, 0.024, 0.22, 0.022, gold);
      furn(-3.65, 0.72, -2.84, 0.024, 0.22, 0.022, gold);
      furn(-4.42, 1.28, -2.90, 1.50, 0.04, 2.22, oakWarm); // 壁龛暖橡展台面
      // 上段实凹壁龛框架（后墙退至 -4.03，两侧立柱 + 顶楣合围出宽敞开放展龛！）
      furn(-4.60, 1.89, -2.90, 1.14, 1.18, 2.22, walnut);
      furn(-4.02, 1.78, -2.90, 0.02, 0.96, 1.24, ivory); // 明亮米白壁龛内衬背板
      furn(-3.86, 1.89, -3.765, 0.34, 1.18, 0.49, walnut); // 北侧边框柱
      furn(-3.86, 1.89, -2.035, 0.34, 1.18, 0.49, walnut); // 南侧边框柱
      furn(-3.86, 2.37, -2.90, 0.34, 0.22, 1.26, walnut); // 顶楣收口
      lamp(-3.76, 2.24, -2.90, 0.024, 0.024, 1.16, 0xffe4aa); // 壁龛顶藏暖白灯带
      furnCyl(-3.84, 1.47, -3.14, 0.052, 0.082, 0.32, 12, jadeSoft); // 青瓷花瓶
      furnCyl(-3.84, 1.66, -3.14, 0.024, 0.036, 0.08, 10, jadeSoft);
      furnCyl(-3.84, 1.43, -2.66, 0.072, 0.050, 0.24, 12, clay); // 陶红瓜棱瓶

      // ================================================================
      // 二层精品临江主卧套房 & 观景阅读茶室（y = LOFT_Y = 2.64m，近看精致细腻！）
      // ================================================================
      // A) 西北上梯平台迎宾艺术矮几 + 暖光宣纸宫灯台灯（z = -3.76，留出 1.78m 宽敞上梯回转空间！）
      furn(-4.40, LOFT_Y + 0.38, -3.76, 1.00, 0.76, 0.36, walnut);
      furn(-4.40, LOFT_Y + 0.775, -3.76, 1.04, 0.04, 0.40, oakWarm);
      furnCyl(-4.62, LOFT_Y + 0.83, -3.76, 0.065, 0.08, 0.09, 10, timber);
      lampCyl(-4.62, LOFT_Y + 1.00, -3.76, 0.095, 0.095, 0.26, 10, 0xffe5a8);
      furnCyl(-4.14, LOFT_Y + 0.90, -3.76, 0.055, 0.072, 0.22, 10, jadeSoft);

      // B) 二层精装胡桃格栅衣柜（x = -2.40, z = -3.68，与左侧平台及右侧床头柜流畅衔接）
      const wdX = -2.40;
      const wdZ = -3.68;
      furn(wdX, LOFT_Y + 1.02, wdZ, 1.48, 2.04, 0.54, walnut);
      for (let i = 0; i < 10; i++) {
        furn(wdX - 0.62 + i * 0.138, LOFT_Y + 1.04, wdZ + 0.28, 0.085, 1.84, 0.026, oak);
      }
      furn(wdX - 0.05, LOFT_Y + 1.08, wdZ + 0.305, 0.022, 0.34, 0.024, gold);
      furn(wdX + 0.05, LOFT_Y + 1.08, wdZ + 0.305, 0.022, 0.34, 0.024, gold);
      furn(wdX, LOFT_Y + 2.06, wdZ, 1.54, 0.05, 0.58, timber);

      // C) 二层主卧编织地毯 + 宋式实木低床架 + 多层棉麻被褥抱枕 + 双床头柜与暖光瓷灯
      const bedX = 0.55;
      pushWovenRug(entries, bedX, -2.72, 3.44, 2.48, 0xe8dfd0, 0x5c3926, 0x2e6f60, LOFT_Y);
      // 格栅实木高床头靠背 + 鎏金镶条
      furn(bedX, LOFT_Y + 0.62, -3.90, 2.26, 1.24, 0.10, walnut);
      for (let i = 0; i < 13; i++) {
        furn(bedX - 1.02 + i * 0.17, LOFT_Y + 0.66, -3.84, 0.085, 1.04, 0.028, oakWarm);
      }
      furn(bedX, LOFT_Y + 1.22, -3.85, 2.28, 0.035, 0.12, gold);
      // 低姿胡桃木悬浮平台床架
      furn(bedX, LOFT_Y + 0.16, -2.92, 2.20, 0.28, 2.02, walnut);
      // 丰满乳白席梦思床垫 + 分层折叠青绿棉麻盖被 + 床尾织锦搭毯
      cush(bedX, LOFT_Y + 0.42, -2.92, 2.04, 0.24, 1.90, 0.08, ivory);
      cush(bedX, LOFT_Y + 0.51, -2.66, 2.08, 0.16, 1.38, 0.075, 0xeae2d2);
      cush(bedX, LOFT_Y + 0.55, -2.22, 2.10, 0.10, 0.46, 0.045, jadeSoft);
      // 4 枚叠放柔软靠枕（2 枚大素白羽绒枕 + 2 枚青瓷绿/陶红小抱枕）
      for (const px of [-0.50, 0.50]) {
        cush(bedX + px, LOFT_Y + 0.68, -3.60, 0.78, 0.34, 0.22, 0.085, 0xfbf7ee, [-0.22, 0, 0]);
        cush(bedX + px * 0.88, LOFT_Y + 0.62, -3.40, 0.52, 0.28, 0.16, 0.065, px < 0 ? jade : clay, [-0.28, px * 0.18, 0]);
      }
      // 左右对称胡桃木床头柜 + 暖光釉面陶瓷台灯（0 动态光源）
      for (const nsX of [-0.88, 1.98]) {
        furn(nsX, LOFT_Y + 0.25, -3.66, 0.46, 0.46, 0.42, walnut);
        furn(nsX, LOFT_Y + 0.495, -3.66, 0.50, 0.036, 0.46, oakWarm);
        furn(nsX, LOFT_Y + 0.34, -3.44, 0.14, 0.02, 0.02, gold);
        furnCyl(nsX, LOFT_Y + 0.59, -3.66, 0.055, 0.072, 0.15, 12, jadeSoft);
        lampCyl(nsX, LOFT_Y + 0.77, -3.66, 0.088, 0.125, 0.20, 12, 0xffe8b6);
      }

      // D) 二层东窗临江榻榻米茶书区（紧邻通高东窗，直眺龙城阁与百里柳江！）
      pushWovenRug(entries, 4.18, -2.86, 1.88, 2.18, 0xdccfba, 0x2e6f60, 0xdcb464, LOFT_Y);
      // 临窗胡桃木书案（x = +4.56, z = -2.90）+ 暖光黄铜阅读台灯 + 精装书与青瓷杯
      furn(4.56, LOFT_Y + 0.71, -2.90, 0.64, 0.05, 1.44, oakWarm);
      for (const dz of [-0.62, 0.62]) {
        furn(4.56, LOFT_Y + 0.35, -2.90 + dz, 0.56, 0.70, 0.06, walnut);
      }
      furn(4.56, LOFT_Y + 0.76, -2.56, 0.24, 0.038, 0.18, jade, [0, 0.16, 0]);
      furnCyl(4.50, LOFT_Y + 0.77, -2.94, 0.034, 0.026, 0.065, 10, ivory);
      furnCyl(4.58, LOFT_Y + 0.77, -3.32, 0.065, 0.075, 0.025, 12, gold);
      furnCyl(4.58, LOFT_Y + 0.96, -3.32, 0.012, 0.012, 0.36, 8, gold);
      lampCyl(4.54, LOFT_Y + 1.12, -3.32, 0.085, 0.115, 0.16, 12, 0xffe6b2);
      // 实木圈椅/休闲读书椅（面朝东窗 +X）
      furn(3.88, LOFT_Y + 0.44, -2.90, 0.48, 0.06, 0.48, walnut);
      cush(3.88, LOFT_Y + 0.49, -2.90, 0.44, 0.07, 0.44, 0.025, ivory);
      furn(3.66, LOFT_Y + 0.70, -2.90, 0.06, 0.46, 0.48, timber);
      for (const [cxOff, czOff] of [[-0.20, -0.20], [0.20, -0.20], [-0.20, 0.20], [0.20, 0.20]]) {
        furn(3.88 + cxOff, LOFT_Y + 0.21, -2.90 + czOff, 0.04, 0.42, 0.04, walnut);
      }
      // 二层东窗北角雅致青瓷盆景
      pushPottedPlant(entries, 'solid', 4.66, LOFT_Y, -3.78, slate, jadeSoft, jade, 0.62);

      // ================================================================
      // 一层入户、精工博古茶具柜、功夫茶席、罗汉床与三盏中庭重檐宫灯
      // ================================================================
      // 北墙入户双开中式雕花门（x = 3.35，净高 2.40m 齐平二层楼板底）
      furn(3.35, 1.20, -hd + 0.14, 1.54, 2.40, 0.12, walnut);
      furn(3.35, 1.16, -hd + 0.20, 1.38, 2.26, 0.05, timber);
      furn(3.22, 1.10, -hd + 0.24, 0.04, 0.36, 0.04, gold);
      furn(3.48, 1.10, -hd + 0.24, 0.04, 0.36, 0.04, gold);

      // 中式镂空雕花格栅屏风（玄关雅隔，x = 1.68, z = -2.55，顶齐二层楼板底 2.46m）
      const scX = 1.68;
      const scZ = -2.55;
      furn(scX, 1.23, scZ - 0.62, 0.08, 2.46, 0.08, walnut);
      furn(scX, 1.23, scZ + 0.62, 0.08, 2.46, 0.08, walnut);
      furn(scX, 2.43, scZ, 0.08, 0.08, 1.30, walnut);
      furn(scX, 0.22, scZ, 0.09, 0.44, 1.30, timber);
      for (let i = -3; i <= 3; i++) {
        furn(scX, 1.42, scZ + i * 0.17, 0.035, 1.96, 0.035, timber);
      }
      for (let j = 0; j < 4; j++) {
        furn(scX, 0.70 + j * 0.46, scZ, 0.035, 0.035, 1.20, gold);
      }

      // 升级 1F 北墙宋式精工格栅博古茶具陈列柜（x = -1.60, z = -hd + 0.40，彻底告别生硬深棕实心方块！）
      const bgX = -1.60;
      const bgZ = -hd + 0.40;
      // 1) 下层暖胡桃格栅储物底柜（y = 0..0.80m，炭黑踢脚 + 四扇竖格栅门 + 黄铜拉手 + 暖橡台面）
      furn(bgX, 0.03, bgZ - 0.02, 1.88, 0.06, 0.36, slate);
      furn(bgX, 0.41, bgZ, 1.96, 0.70, 0.40, walnut);
      for (let i = 0; i < 16; i++) {
        furn(bgX - 0.88 + i * 0.117, 0.41, bgZ + 0.21, 0.068, 0.60, 0.024, oakWarm);
      }
      for (const hx of [-0.52, -0.44, 0.44, 0.52]) {
        furn(bgX + hx, 0.48, bgZ + 0.23, 0.018, 0.18, 0.020, gold);
      }
      furn(bgX, 0.78, bgZ + 0.01, 2.02, 0.044, 0.44, oakWarm);
      // 2) 上层通透镂空三层陈列博古架（薄背板 + 明亮米白亚麻内衬 + 宋式错落隔断 + 3 条内置暖白灯带！）
      furn(bgX, 1.59, bgZ - 0.18, 1.96, 1.58, 0.04, walnut); // 背面结构板
      furn(bgX, 1.59, bgZ - 0.15, 1.86, 1.48, 0.02, ivory); // 明亮米白画廊内衬板
      for (const sx of [-0.955, 0.955]) {
        furn(bgX + sx, 1.59, bgZ, 0.05, 1.58, 0.40, walnut); // 左右胡桃侧立板
      }
      furn(bgX, 2.38, bgZ + 0.01, 2.02, 0.055, 0.44, walnut); // 冠饰顶板
      furn(bgX, 2.38, bgZ + 0.235, 1.96, 0.018, 0.014, gold); // 冠檐黄铜镶条
      // 2 层悬挑暖胡桃展板 + 宋式错落竖向隔板 + 3 条顶藏暖光灯带
      for (const sy of [1.32, 1.84]) {
        furn(bgX, sy, bgZ + 0.02, 1.88, 0.042, 0.36, timber);
        furn(bgX, sy, bgZ + 0.205, 1.88, 0.016, 0.012, gold);
      }
      furn(bgX - 0.32, 1.06, bgZ + 0.02, 0.036, 0.50, 0.34, timber);
      furn(bgX + 0.34, 1.58, bgZ + 0.02, 0.036, 0.50, 0.34, timber);
      furn(bgX - 0.18, 2.10, bgZ + 0.02, 0.036, 0.50, 0.34, timber);
      for (const ly of [2.34, 1.81, 1.29]) {
        lamp(bgX, ly, bgZ + 0.14, 1.80, 0.018, 0.022, 0xffe5ae);
      }
      // 3) 展龛内高清立体茶罐、宋瓷瓶、精装书册与黄铜摆件（全部稳坐于明亮米白内衬前方！）
      // 下层展台（y = 0.802）：青瓷长颈花瓶 + 2 枚柳州老茶罐（配黄铜盖）+ 乌木茶托
      furnCyl(bgX - 0.64, 0.96, bgZ + 0.04, 0.042, 0.074, 0.30, 12, jadeSoft);
      furnCyl(bgX - 0.64, 1.13, bgZ + 0.04, 0.024, 0.034, 0.08, 10, jadeSoft);
      for (const [tx, col] of [[0.02, jade], [0.22, clay]]) {
        furnCyl(bgX + tx, 0.89, bgZ + 0.04, 0.056, 0.058, 0.17, 12, col);
        furnCyl(bgX + tx, 0.985, bgZ + 0.04, 0.060, 0.060, 0.024, 12, gold);
      }
      furn(bgX + 0.64, 0.825, bgZ + 0.04, 0.32, 0.04, 0.22, walnut);
      furnCyl(bgX + 0.64, 0.91, bgZ + 0.04, 0.062, 0.075, 0.13, 12, ivory);
      // 中层展台（y = 1.341）：精装书册横竖叠放 + 黄铜装饰球 + 青瓷香炉
      furn(bgX - 0.62, 1.365, bgZ + 0.04, 0.28, 0.042, 0.20, jade);
      furn(bgX - 0.60, 1.404, bgZ + 0.04, 0.25, 0.036, 0.18, ivory);
      furn(bgX - 0.62, 1.438, bgZ + 0.04, 0.22, 0.032, 0.16, clay);
      entries.push({ geo: new THREE.SphereGeometry(0.058, 12, 10), matKey: 'solid', pos: [bgX - 0.62, 1.512, bgZ + 0.04], color: gold, disposeSource: true });
      for (let b = 0; b < 5; b++) {
        const bCols = [walnut, jade, clay, slate, oakWarm];
        furn(bgX - 0.12 + b * 0.058, 1.48, bgZ + 0.04, 0.042, 0.26, 0.20, bCols[b]);
      }
      furnCyl(bgX + 0.64, 1.45, bgZ + 0.04, 0.082, 0.062, 0.20, 12, 0xe8dfd0);
      // 顶层展台（y = 1.861）：陶红葫芦瓶 + 素白玉壶春瓶 + 雅致迷你盆栽
      furnCyl(bgX - 0.56, 1.98, bgZ + 0.04, 0.078, 0.058, 0.22, 12, clay);
      furnCyl(bgX - 0.56, 2.13, bgZ + 0.04, 0.045, 0.052, 0.12, 10, clay);
      furnCyl(bgX + 0.16, 2.02, bgZ + 0.04, 0.048, 0.076, 0.30, 12, ivory);
      pushPottedPlant(entries, 'solid', bgX + 0.64, 1.862, bgZ + 0.04, slate, jadeSoft, jade, 0.30);

      // 中央临江禅意功夫茶席（编织竹席毯 + 实木原边长茶案 + 完整青瓷功夫茶具 + 4 枚圆蒲团）
      const tcX = 0.55;
      const tcZ = 0.55;
      pushWovenRug(entries, tcX, tcZ, 3.85, 2.75, 0xd9cbb0, 0x5c3926, 0x2e6f60);
      furn(tcX, 0.44, tcZ, 2.30, 0.08, 1.12, timber);
      furn(tcX, 0.49, tcZ, 1.96, 0.025, 0.88, slate);
      for (const lx of [-0.92, 0.92]) {
        furn(tcX + lx, 0.22, tcZ, 0.10, 0.44, 0.94, walnut);
      }
      pushPorcelainTeaSet(entries, 'solid', tcX + 0.12, 0.50, tcZ, 0xd8eae2);
      // 茶案西端小盆景
      pushPottedPlant(entries, 'solid', tcX - 0.78, 0.49, tcZ, 0x3b444c, jadeSoft, jade, 0.38);
      // 4 枚圆润蒲团坐垫
      for (const [dx, dz] of [
        [-0.56, -0.90],
        [0.56, -0.90],
        [-0.56, 0.90],
        [0.56, 0.90],
      ]) {
        cush(tcX + dx, 0.09, tcZ + dz, 0.56, 0.15, 0.56, 0.065, jade);
      }

      // 南墙新中式罗汉床沙发（木雕围栏 + 厚软垫 + 抱枕 + 圆滚枕）
      const dbX = 0.2;
      const dbZ = hd - 0.82;
      furn(dbX, 0.20, dbZ, 3.28, 0.36, 1.06, walnut);
      cush(dbX, 0.48, dbZ + 0.03, 3.04, 0.22, 0.94, 0.08, 0xebe2ce);
      furn(dbX, 0.76, dbZ + 0.48, 3.28, 0.72, 0.10, timber);
      for (const side of [-1, 1]) {
        furn(dbX + side * 1.58, 0.62, dbZ, 0.10, 0.54, 1.06, timber);
        furnCyl(dbX + side * 1.38, 0.66, dbZ + 0.04, 0.11, 0.11, 0.74, 12, clay, [Math.PI * 0.5, 0, 0]);
      }
      for (const dx of [-0.88, 0, 0.88]) {
        cush(dbX + dx, 0.74, dbZ + 0.28, 0.76, 0.44, 0.18, 0.075, dx === 0 ? jadeSoft : 0xe3d6bc, [0.14, 0, 0]);
      }

      // 挑空中庭三盏重檐中式暖光宫灯（垂挂于客厅正上方 z = 0.65，从 2F 凭栏平望极具诗意！0 动态光源）
      for (const lx of [-1.75, 0.25, 2.25]) {
        softCyl(lx, H - 0.65, 0.65, 0.012, 0.012, 1.25, 6, walnut);
        softCyl(lx, 4.24, 0.65, 0.26, 0.34, 0.08, 6, timber); // 宫灯檐顶
        lampCyl(lx, 3.96, 0.65, 0.24, 0.24, 0.48, 6, 0xffe09c); // 暖光宣纸灯芯
        softCyl(lx, 3.68, 0.65, 0.28, 0.20, 0.07, 6, timber); // 宫灯底座
        softCyl(lx, 3.52, 0.65, 0.025, 0.045, 0.22, 6, clay); // 垂坠红穗
      }

      // 东南与西南角高雅青瓷竹林盆栽
      pushPottedPlant(entries, 'solid', -hw + 0.82, 0, hd - 0.85, slate, jadeSoft, jade, 1.05);
      pushPottedPlant(entries, 'solid', hw - 0.82, 0, hd - 0.85, slate, jadeSoft, jade, 1.05);
    } else if (propId === 'diwang_72f') {
      // ================================================================
      // 3. 地王 303m · 云端 72F 天际大平层（270° 钛黑玻璃幕墙 + 鱼肚白大理石 + 鸡尾酒岛台高脚凳 + 云朵 U 沙发 + 观星望远镜 + 双环吊灯）
      // ================================================================
      const titanium = 0x1b202b;
      const slate = 0x2c3444;
      const walnut = 0x4b3527;
      const brass = 0xd9b563;
      const marble = 0xf4f0e8;
      const ivory = 0xf7f3eb;
      const charcoal = 0x272e3a;
      const emerald = 0x1e6b5c;
      const lime = 0xccf73a;

      // 北侧建筑实墙（贴合地王 303m 塔体）：中央大理石画墙 + 两侧深胡桃木竖向格栅护墙板 + 鎏金嵌条
      wall(0, H * 0.5, -hd, W, H, 0.20, marble);
      wall(0, H + 0.08, 0, W, 0.16, D, 0xf2eee6);
      // 两侧胡桃木格栅背景
      for (let i = 0; i < 12; i++) {
        furn(-hw + 0.35 + i * 0.22, H * 0.5, -hd + 0.13, 0.09, H - 0.24, 0.05, walnut);
      }
      for (let i = 0; i < 8; i++) {
        furn(2.25 + i * 0.22, H * 0.5, -hd + 0.13, 0.09, H - 0.24, 0.05, walnut);
      }
      furn(-0.45, H * 0.5, -hd + 0.12, 0.04, H - 0.2, 0.04, brass);
      furn(2.05, H * 0.5, -hd + 0.12, 0.04, H - 0.2, 0.04, brass);

      // 270° 极窄钛黑幕墙立柱 + 上檐 + 低石材窗台（isThinBarrier）+ 通透玻璃
      wall(0, H - 0.16, hd - 0.10, W, 0.32, 0.22, titanium);
      for (const sx of [-hw + 0.14, -3.3, 0.0, 3.3, hw - 0.14]) {
        wall(sx, H * 0.5, hd - 0.10, 0.14, H, 0.16, titanium);
      }
      glass(0, H * 0.5, hd - 0.10, W - 0.36, H - 0.5, 0.025, 0xe8f3fa);
      rail(0, 0.15, hd - 0.10, W - 0.24, 0.30, 0.18, marble);
      for (const side of [-1, 1]) {
        const wx = side * (hw - 0.10);
        wall(wx, H - 0.16, 0, 0.22, 0.32, D, titanium);
        for (const sz of [-1.6, 1.6]) {
          wall(wx, H * 0.5, sz, 0.16, H, 0.14, titanium);
        }
        glass(wx, H * 0.5, 0, 0.025, H - 0.5, D - 0.36, 0xe8f3fa);
        rail(wx, 0.15, 0, 0.18, 0.30, D - 0.24, marble);
      }
      // 北角雕塑感柔光纱帘（不遮挡 270° 环幕视野）
      pushCurtain(entries, 'soft', -hw + 0.32, -hd + 0.92, 0.96, 0.08, H - 0.26, 0xf2ece0, 'x', 1);
      pushCurtain(entries, 'soft', hw - 0.32, -hd + 0.92, 0.96, 0.08, H - 0.26, 0xf2ece0, 'x', -1);

      // 私人天际高速电梯双开香槟金入户门（x = 4.65）
      furn(4.65, 1.24, -hd + 0.13, 1.66, 2.48, 0.10, titanium);
      furn(4.26, 1.20, -hd + 0.18, 0.72, 2.36, 0.04, brass);
      furn(5.04, 1.20, -hd + 0.18, 0.72, 2.36, 0.04, brass);
      lamp(4.65, 2.52, -hd + 0.19, 0.42, 0.07, 0.025, lime); // 72F 门楣灯显

      // 雕塑感悬空双环流金吊灯（0 动态光源，位于云朵沙发正上方）
      const chX = -0.35;
      const chZ = 1.65;
      pushTorus(entries, 'lamp', 1.15, 0.036, 8, 28, chX, H - 0.44, chZ, 0xffe7b6, [Math.PI * 0.5, 0, 0]);
      pushTorus(entries, 'soft', 1.19, 0.018, 6, 28, chX, H - 0.44, chZ, brass, [Math.PI * 0.5, 0, 0]);
      pushTorus(entries, 'lamp', 0.68, 0.032, 8, 24, chX, H - 0.64, chZ, 0xfff0cc, [Math.PI * 0.5, 0.12, 0]);
      pushTorus(entries, 'soft', 0.71, 0.016, 6, 24, chX, H - 0.64, chZ, brass, [Math.PI * 0.5, 0.12, 0]);
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + 0.4;
        softCyl(chX + Math.cos(ang) * 1.15, H - 0.22, chZ + Math.sin(ang) * 1.15, 0.006, 0.006, 0.44, 5, titanium);
      }
      // 天花隐藏式香槟金 + 青柠细灯槽 + 嵌入式洗墙筒灯阵列（0 动态光源）
      lamp(0, H - 0.04, -hd + 0.52, W - 1.2, 0.03, 0.04, 0xffe4ad);
      lamp(0, H - 0.04, hd - 0.52, W - 1.2, 0.03, 0.04, lime);
      for (const [dlx, dlz] of [[-4.2, -2.4], [-1.6, -2.4], [1.4, -2.4], [4.4, -2.4], [-4.4, 2.4], [4.4, 2.4]]) {
        softCyl(dlx, H - 0.008, dlz, 0.095, 0.095, 0.016, 12, titanium);
        lampCyl(dlx, H - 0.018, dlz, 0.076, 0.076, 0.010, 12, 0xfff2d2);
      }

      // 中央奢华 U 型羊羔绒云朵模块沙发群 + 编织羊毛地毯 + 双层大理石黄铜茶几
      pushWovenRug(entries, chX, 1.75, 5.55, 3.65, 0xe8e1d5, 0xcab07b, 0x2c3444);
      // 沙发后主段（z = 0.65, w = 4.4）
      furn(chX, 0.12, 0.65, 4.32, 0.14, 0.96, titanium);
      for (const dx of [-1.42, -0.47, 0.47, 1.42]) {
        cush(chX + dx, 0.34, 0.69, 0.93, 0.28, 0.88, 0.10, ivory);
        cush(chX + dx, 0.68, 0.28, 0.93, 0.50, 0.24, 0.09, 0xefe9dd, [-0.10, 0, 0]);
      }
      // 沙发左右合围贵妃翼（lx = -2.08 和 +1.38, lz = 1.85）
      for (const [wx, sideSign] of [
        [-2.08, -1],
        [1.38, 1],
      ]) {
        furn(wx, 0.12, 1.85, 0.94, 0.14, 1.42, titanium);
        cush(wx, 0.34, 1.85, 0.92, 0.28, 1.40, 0.10, ivory);
        cush(wx + sideSign * 0.38, 0.64, 1.85, 0.22, 0.42, 1.38, 0.085, 0xefe9dd);
      }
      // 5 枚跳色高定抱枕（翡翠绿、暖金、炭黑）
      cush(-1.62, 0.62, 0.56, 0.38, 0.36, 0.16, 0.06, emerald, [-0.18, 0.26, 0]);
      cush(0.92, 0.62, 0.56, 0.38, 0.36, 0.16, 0.06, brass, [-0.18, -0.24, 0]);
      cush(-0.35, 0.62, 0.54, 0.42, 0.34, 0.16, 0.06, charcoal, [-0.16, 0.04, 0]);
      cush(-1.82, 0.58, 1.82, 0.16, 0.34, 0.38, 0.06, brass, [0, 0.12, 0.16]);
      cush(1.12, 0.58, 1.82, 0.16, 0.34, 0.38, 0.06, emerald, [0, -0.12, -0.16]);

      // 双层鱼肚白大理石 + 黄铜底座茶几（lx = -0.35, lz = 2.05，各层净空衔接零 Z-fighting）
      furn(chX, 0.16, 2.05, 1.48, 0.32, 0.84, charcoal);
      cush(chX, 0.39, 2.05, 1.72, 0.08, 1.04, 0.03, marble);
      furn(chX, 0.338, 2.05, 1.66, 0.024, 0.98, brass);
      furn(chX - 0.38, 0.45, 2.02, 0.32, 0.045, 0.24, titanium, [0, 0.18, 0]);
      furn(chX - 0.36, 0.485, 2.02, 0.26, 0.03, 0.20, ivory, [0, 0.10, 0]);
      furnCyl(chX + 0.32, 0.48, 2.08, 0.16, 0.09, 0.11, 16, brass);

      // 北西侧：整块鱼肚白瀑布大理石鸡尾酒岛台 + 3 张黄铜皮质高脚吧凳 + 背光酒墙
      const barX = -3.65;
      const barZ = -1.65;
      furn(barX, 0.50, barZ, 3.32, 1.00, 0.82, walnut);
      for (let i = 0; i < 13; i++) {
        furn(barX - 1.50 + i * 0.25, 0.50, barZ + 0.42, 0.06, 0.90, 0.03, brass);
      }
      furn(barX, 1.03, barZ, 3.46, 0.075, 0.90, marble);
      furn(barX - 1.70, 0.52, barZ, 0.075, 1.04, 0.90, marble); // 瀑布落石边
      furn(barX + 1.70, 0.52, barZ, 0.075, 1.04, 0.90, marble);
      pushChampagneBucket(entries, 'solid', barX - 0.85, 1.07, barZ);
      furnCyl(barX + 0.65, 1.18, barZ, 0.045, 0.038, 0.22, 10, 0xdbe4ee); // 调酒雪克壶
      // 3 张黄铜真皮吧台高脚凳
      for (const dx of [-1.05, 0, 1.05]) {
        const stz = barZ + 0.72;
        furnCyl(barX + dx, 0.36, stz, 0.022, 0.028, 0.70, 8, brass);
        furnCyl(barX + dx, 0.04, stz, 0.18, 0.19, 0.04, 14, titanium);
        cush(barX + dx, 0.74, stz, 0.38, 0.10, 0.38, 0.04, emerald);
        cush(barX + dx, 0.90, stz + 0.16, 0.38, 0.24, 0.09, 0.035, emerald);
      }
      // 北墙背光威士忌与香槟藏酒墙
      const wwZ = -hd + 0.40;
      furn(barX, 1.48, wwZ, 3.80, 2.72, 0.44, titanium);
      for (let s = 0; s < 4; s++) {
        const sy = 0.72 + s * 0.52;
        furn(barX, sy, wwZ + 0.06, 3.60, 0.04, 0.34, brass);
        lamp(barX, sy - 0.03, wwZ + 0.20, 3.46, 0.02, 0.02, 0xffe1a0);
        for (let b = 0; b < 7; b++) {
          const bCols = [0x1c4f3a, 0x8f4c1c, 0x4b1d28, 0x26486b, 0xc79538];
          furnCyl(barX - 1.44 + b * 0.48, sy + 0.15, wwZ + 0.08, 0.038, 0.042, 0.26, 8, bCols[(s + b) % bCols.length]);
        }
      }

      // 东南角：黄铜高空观星望远镜（三脚架 + 镜筒瞄准九桥马鞍山）+ 1:18 超跑典藏展台
      const telX = 3.25;
      const telZ = hd - 0.92;
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + 0.3;
        furnCyl(
          telX + Math.cos(ang) * 0.20,
          0.60,
          telZ + Math.sin(ang) * 0.20,
          0.018,
          0.022,
          1.26,
          8,
          walnut,
          [Math.sin(ang) * 0.28, 0, -Math.cos(ang) * 0.28],
        );
      }
      furnCyl(telX, 1.24, telZ, 0.055, 0.055, 0.14, 12, brass);
      furnCyl(telX, 1.38, telZ, 0.068, 0.048, 0.88, 14, brass, [Math.PI * 0.46, 0.18, 0]);
      furnCyl(telX - 0.08, 1.41, telZ + 0.42, 0.076, 0.070, 0.12, 14, titanium, [Math.PI * 0.46, 0.18, 0]);
      // 典藏超跑展台 + 金色楔形微缩车模
      const plX = 4.95;
      const plZ = 2.15;
      furn(plX, 0.46, plZ, 1.38, 0.92, 0.92, titanium);
      furn(plX, 0.94, plZ, 1.44, 0.045, 0.98, marble);
      lamp(plX, 0.97, plZ, 1.32, 0.02, 0.86, lime);
      furn(plX, 1.07, plZ, 0.72, 0.14, 0.34, brass); // 黄金超跑车模剪影
      furn(plX - 0.06, 1.16, plZ, 0.36, 0.10, 0.28, titanium, [0, 0, -0.14]);
      glass(plX, 1.24, plZ, 1.12, 0.52, 0.68, 0xeef8ff);

      // 两株高端法式琴叶榕雕塑盆栽
      pushPottedPlant(entries, 'solid', -hw + 0.95, 0, hd - 0.95, ivory, 0x3b7a62, emerald, 1.15);
      pushPottedPlant(entries, 'solid', hw - 0.95, 0, -1.65, ivory, 0x3b7a62, emerald, 1.10);
    } else {
      // ================================================================
      // 4. 百里柳江 · 泊岸私家游艇舱（弧形实木奶油舱壁 + 嵌缝柚木 + 黄铜舷窗 + 推拉观景玻璃门 + 露天藤编甲板与香槟冰桶）
      // ================================================================
      const hullWhite = 0xf5f7fb;
      const cream = 0xf6f0e2;
      const navy = 0x162b46;
      const mahogany = 0x6e3f24;
      const teak = 0xa47141;
      const brass = 0xdcb864;
      const chrome = 0xdbe3ed;
      const rattan = 0xc9a374;
      const cyan = 0x38bdf8;
      const lime = 0xccf73a;

      // 游艇水线船体外壳（顶面严格降至 y = -0.060m，与 y = 0.000m 柚木甲板保持 60mm 净距彻底杜绝 Z-fighting！外沿裙边严丝合缝零悬空）
      soft(0, -0.81, 0, W + 0.36, 1.50, D + 0.24, hullWhite); // 主船体上舷白壳（y ∈ [-1.56, -0.06]）
      soft(0, -0.03, hd + 0.06, W + 0.36, 0.06, 0.12, hullWhite); // 船尾外沿白舷收口条（仅在 z > hd 外部，不与甲板重叠）
      soft(0, -1.48, 0, W - 0.30, 0.36, D - 0.20, navy); // 水线深蓝防污船底
      soft(0, -0.14, 0, W + 0.44, 0.08, D + 0.30, brass); // 船舷一周香槟金防撞护舷条
      // 流线阶梯收窄船艏甲板（z = -3.9 .. -6.2，柚木甲板严格叠于白壳之上无穿插）
      soft(0, -0.49, -hd - 0.62, W - 1.4, 1.02, 1.24, hullWhite);
      soft(0, 0.055, -hd - 0.62, W - 1.8, 0.07, 1.20, teak);
      soft(0, -0.52, -hd - 1.68, W - 4.4, 0.96, 0.96, hullWhite);
      soft(0, 0.00, -hd - 1.68, W - 4.8, 0.08, 0.92, teak);
      // 船尾亲水柚木游泳登船平台（z = +3.9 .. +4.75）
      soft(0, -0.32, hd + 0.44, W - 0.8, 0.22, 0.88, hullWhite);
      soft(0, -0.185, hd + 0.44, W - 1.0, 0.05, 0.82, teak);

      // 北侧游艇沙龙主舱（z = -hd 到 +0.85）+ 弧形收肩木质奶油天花与两侧弧形舷壁（底沿下探至 -0.06 密封船舷！）
      wall(0, (H - 0.06) * 0.5, -hd, W, H + 0.06, 0.18, mahogany);
      furn(0, H * 0.5, -hd + 0.11, W - 0.6, H - 0.36, 0.04, cream);
      // 游艇顶棚流线弧形收顶（仅覆盖室内沙龙，南侧露天甲板完全露天直赏烟花！）
      wall(0, H + 0.06, -1.52, W - 0.9, 0.14, 4.78, hullWhite);
      // 左右弧形舱壁折面（下部游艇深蓝/红木底沿下探至 -0.06 严密包覆船壳，中部奶油皮革，上部内倾弧肩）
      for (const side of [-1, 1]) {
        const sx = side * (hw - 0.14);
        // 全长船舷矮墙 + 实木扶手檐
        wall(sx, 0.49, 0, 0.24, 1.10, D, navy);
        wall(sx, 1.08, 0, 0.30, 0.08, D, teak);
        // 沙龙区上部曲面船壁 + 内倾弧肩
        wall(sx, 2.20, -1.52, 0.22, 2.20, 4.76, cream);
        wall(sx - side * 0.24, H - 0.18, -1.52, 0.56, 0.22, 4.76, hullWhite, [0, 0, side * 0.44]);
        // 室内实木装饰肋骨拱条
        for (const rz of [-3.1, -1.5, 0.1]) {
          furn(sx - side * 0.13, 2.18, rz, 0.08, 2.16, 0.14, mahogany);
        }
        // 标志性圆形黄铜游艇舷窗（左 3 枚、右 2 枚）
        const portZs = side === -1 ? [-2.7, -1.4, -0.1] : [-2.3, -0.6];
        for (const pz of portZs) {
          pushTorus(entries, 'solid', 0.34, 0.048, 8, 20, sx - side * 0.13, 1.98, pz, brass, [0, Math.PI * 0.5, 0]);
          glass(sx - side * 0.13, 1.98, pz, 0.04, 0.58, 0.58, 0x89d4f2);
        }
      }

      // 沙龙与露天甲板分界：宽幅全景推拉玻璃门（z = 0.85，中央 4.6m 敞开通道！）
      const doorZ = 0.85;
      wall(0, H - 0.18, doorZ, W - 0.6, 0.36, 0.18, hullWhite);
      for (const side of [-1, 1]) {
        // 两侧固定玻璃门扇 + 钛黑阳极铝合金框
        furn(side * 4.05, 1.66, doorZ, 0.08, 3.16, 0.10, navy);
        furn(side * 2.35, 1.66, doorZ, 0.08, 3.16, 0.10, navy);
        glass(side * 4.05, 1.66, doorZ, 3.30, 3.06, 0.03, 0xdbf1fa);
        // 轻薄海风纱帘收在两侧门柱旁
        pushCurtain(entries, 'soft', side * 5.25, doorZ - 0.22, 0.78, 0.08, H - 0.38, 0xf8f3e8, 'z', -1);
      }

      // 船尾露天观景甲板不锈钢玻璃安全护栏（isThinBarrier，零遮挡欣赏喷泉与烟花！）
      rail(0, 0.98, hd - 0.10, W - 0.44, 0.055, 0.065, chrome);
      rail(0, 0.50, hd - 0.10, W - 0.44, 0.035, 0.04, chrome);
      for (let i = -9; i <= 9; i++) {
        rail(i * 0.62, 0.50, hd - 0.10, 0.035, 0.96, 0.035, chrome);
      }
      glass(0, 0.52, hd - 0.10, W - 0.56, 0.82, 0.02, 0xcbeeff);

      // 游艇冰蓝 + 暖金 + 青柠氛围灯槽 + 沙龙游艇嵌入式镀铬筒灯（0 动态光源）
      lamp(0, H - 0.04, -1.52, W - 1.8, 0.035, 0.05, cyan);
      lamp(0, H - 0.06, doorZ - 0.08, W - 1.2, 0.04, 0.05, 0xffe4b2);
      lamp(0, 0.12, hd - 0.16, W - 0.7, 0.035, 0.04, lime);
      for (const [dlx, dlz] of [[-3.4, -2.2], [-1.2, -2.2], [1.4, -2.2], [3.8, -2.2], [-2.2, -0.4], [2.2, -0.4]]) {
        softCyl(dlx, H - 0.008, dlz, 0.088, 0.088, 0.014, 12, chrome);
        lampCyl(dlx, H - 0.018, dlz, 0.070, 0.070, 0.010, 12, 0xfff2d2);
      }

      // 登船舷梯门（北墙右侧 x = 4.15）
      furn(4.15, 1.15, -hd + 0.13, 1.42, 2.30, 0.09, navy);
      furn(4.15, 1.13, -hd + 0.18, 1.24, 2.14, 0.04, hullWhite);
      furn(3.68, 1.06, -hd + 0.22, 0.16, 0.04, 0.06, brass);

      // 室内沙龙：弧感 L 型奶油真皮游艇沙发 + 海军蓝滚边抱枕 + 红木香槟茶几
      pushWovenRug(entries, -2.25, -0.85, 4.10, 2.55, 0xeae5da, 0x162b46, 0x38bdf8);
      furn(-2.35, 0.18, -1.55, 3.66, 0.24, 0.98, mahogany);
      for (const dx of [-1.18, 0, 1.18]) {
        cush(-2.35 + dx, 0.42, -1.52, 1.16, 0.24, 0.88, 0.085, cream);
        cush(-2.35 + dx, 0.74, -1.90, 1.16, 0.46, 0.22, 0.08, 0xfaf5eb, [-0.10, 0, 0]);
      }
      cush(-3.98, 0.46, -0.78, 0.88, 0.30, 0.76, 0.08, cream); // L 型左贵妃位
      cush(-3.38, 0.68, -1.62, 0.36, 0.34, 0.15, 0.055, navy, [-0.18, 0.22, 0]);
      cush(-1.32, 0.68, -1.62, 0.36, 0.34, 0.15, 0.055, cyan, [-0.18, -0.22, 0]);

      // 红木香槟茶几 + 香槟冰桶双杯
      furn(-2.10, 0.24, -0.25, 1.56, 0.40, 0.80, mahogany);
      cush(-2.10, 0.46, -0.25, 1.64, 0.055, 0.86, 0.025, cream);
      pushChampagneBucket(entries, 'solid', -2.28, 0.49, -0.25);

      // 游艇海事驾驶台 & 鸡尾酒吧台（北中右 x = 1.05, z = -hd + 1.02）
      const hmX = 1.05;
      const hmZ = -hd + 1.02;
      furn(hmX, 0.50, hmZ, 2.66, 1.00, 0.76, navy);
      furn(hmX, 1.03, hmZ, 2.76, 0.065, 0.84, hullWhite);
      furn(hmX, 0.52, hmZ + 0.40, 2.52, 0.04, 0.04, brass);
      // 船舵黄铜方向盘 + 双海事雷达发光屏
      pushTorus(entries, 'solid', 0.20, 0.024, 8, 16, hmX + 0.72, 1.24, hmZ + 0.16, brass, [0.42, 0, 0]);
      lamp(hmX - 0.42, 1.22, hmZ - 0.12, 0.56, 0.26, 0.04, cyan, [-0.35, 0, 0]);
      lamp(hmX + 0.18, 1.22, hmZ - 0.12, 0.44, 0.26, 0.04, lime, [-0.35, 0, 0]);

      // 露天船尾甲板：双组藤编户外日光躺椅 + 矮藤编香槟边几 + 精雕柚木恒温按摩浴缸（LatheGeometry + 扶手阶梯）+ 海岸棕榈盆栽
      for (const lx of [-3.45, 3.95]) {
        const lz = 2.45;
        furn(lx, 0.17, lz, 1.04, 0.24, 1.90, rattan);
        cush(lx, 0.34, lz + 0.08, 0.96, 0.14, 1.72, 0.05, cream);
        cush(lx, 0.58, lz - 0.62, 0.94, 0.48, 0.16, 0.055, cream, [0.46, 0, 0]);
        cush(lx, 0.66, lz - 0.46, 0.54, 0.24, 0.14, 0.05, navy, [0.46, 0, 0]);
      }
      // 露天甲板香槟冰桶藤编边几（左侧躺椅旁）
      furn(-1.95, 0.22, 2.55, 0.62, 0.42, 0.62, rattan);
      furn(-1.95, 0.44, 2.55, 0.66, 0.04, 0.66, teak);
      pushChampagneBucket(entries, 'solid', -2.04, 0.46, 2.55);

      // 精雕柚木滚边船尾露天恒温按摩浴缸（x = 1.95, z = 2.38，LatheGeometry 车削弧壁 + 人体工学环坐池胆 + 弧形登池阶梯 + 不锈钢扶手 + 发光灯环）
      {
        const jx = 1.95;
        const jz = 2.38;
        // 1) 车削柚木外围桶身与宽幅圆角压顶边檐
        const tubOuterProfile = [
          new THREE.Vector2(0.74, 0.00),
          new THREE.Vector2(0.75, 0.06),
          new THREE.Vector2(0.80, 0.12),
          new THREE.Vector2(0.82, 0.68),
          new THREE.Vector2(0.84, 0.74),
          new THREE.Vector2(0.81, 0.78),
          new THREE.Vector2(0.71, 0.78),
          new THREE.Vector2(0.69, 0.73),
        ];
        entries.push({
          geo: new THREE.LatheGeometry(tubOuterProfile, 24),
          matKey: 'solid',
          pos: [jx, 0, jz],
          color: teak,
          disposeSource: true,
        });
        // 2) 内部珍珠白亚克力人体工学泡汤坐阶内胆
        const tubInnerProfile = [
          new THREE.Vector2(0.69, 0.74),
          new THREE.Vector2(0.67, 0.44),
          new THREE.Vector2(0.49, 0.41),
          new THREE.Vector2(0.47, 0.14),
          new THREE.Vector2(0.01, 0.14),
        ];
        entries.push({
          geo: new THREE.LatheGeometry(tubInnerProfile, 22),
          matKey: 'solid',
          pos: [jx, 0, jz],
          color: 0xf0f8fb,
          disposeSource: true,
        });
        // 3) 桶壁 16 道精工深胡桃木纵条围板 + 底部内退阴影踢脚圈
        for (let s = 0; s < 16; s++) {
          const ang = (s / 16) * Math.PI * 2;
          furn(
            jx + Math.cos(ang) * 0.812,
            0.39,
            jz + Math.sin(ang) * 0.812,
            0.030,
            0.58,
            0.072,
            mahogany,
            [0, -ang, 0]
          );
        }
        // 4) 池壁西侧两级防滑柚木登池踏阶 + 镜面镀铬安全扶手弯管（TubeGeometry）+ 控温旋钮面板
        cush(jx - 0.90, 0.11, jz, 0.24, 0.18, 0.66, 0.03, teak);
        cush(jx - 0.81, 0.28, jz, 0.22, 0.18, 0.56, 0.03, mahogany);
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.78, 0.76, -0.26),
          new THREE.Vector3(-0.78, 1.06, -0.24),
          new THREE.Vector3(-0.62, 1.12, -0.20),
          new THREE.Vector3(-0.52, 0.76, -0.18),
        ]);
        entries.push({
          geo: new THREE.TubeGeometry(railCurve, 12, 0.014, 7, false),
          matKey: 'solid',
          pos: [jx, 0, jz],
          color: chrome,
          disposeSource: true,
        });
        furn(jx - 0.74, 0.79, jz + 0.22, 0.10, 0.024, 0.18, navy);
        furnCyl(jx - 0.74, 0.806, jz + 0.18, 0.018, 0.018, 0.012, 8, brass);
        // 5) 池内水位沿一圈冰蓝氛围灯环（0 动态光源）
        pushTorus(entries, 'lamp', 0.68, 0.016, 6, 24, jx, 0.665, jz, cyan, [Math.PI * 0.5, 0, 0]);
      }

      // 甲板两侧海岸棕榈盆栽
      pushPottedPlant(entries, 'solid', -5.15, 0, 1.55, hullWhite, 0x3b8c6e, 0x1e5c48, 0.96);
      pushPottedPlant(entries, 'solid', 5.15, 0, 1.55, hullWhite, 0x3b8c6e, 0x1e5c48, 0.96);
    }

    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });

  const group = new THREE.Group();
  group.name = `ResidenceInterior_${propId}`;
  group.position.set(cx, y0, cz);
  group.visible = false;
  // Cached geometry is shared across visits. Anchors belong to this instance
  // so leaving or changing hosts also removes its seats.
  const home = { zone: spec.zoneId };
  const tall = { ...home, rest: REST_STOOL, range: 1.1 };
  if (propId === 'qingyun_studio') {
    addSeat(group, hw - 0.34, 0.51, -1.65, -Math.PI / 2, '换鞋凳', { ...home, range: 1.05 });
    for (const s of [-1, 1]) {
      addSeat(group, -2.48, 0.5, 0.45 + s * 0.48, Math.PI / 2, '复古皮沙发', {
        ...home,
        trigger: 'qy-sofa',
        range: 1.86,
      });
      addSeat(group, -2.15 + s * 0.55, 0.71, -hd + 1.24, Math.PI, '咖啡吧椅', tall);
    }
  } else if (propId === 'yaobu_duplex') {
    for (const s of [-1, 1]) {
      addBed(group, 0.55 + s * 0.5, 2.64 + 0.59, -2.92, 0, '临江主卧', { ...home, trigger: 'yb-bed' });
      for (const t of [-1, 1]) {
        addSeat(group, 0.55 + s * 0.56, 0.165, 0.55 + t * 0.9, t > 0 ? Math.PI : 0, '茶席蒲团', {
          ...home,
          trigger: 'yb-tea',
          range: 1.09,
        });
      }
    }
    addBench(group, 0.2, 0.59, hd - 0.96, Math.PI, 2.79, '罗汉床', { ...home, count: 3 });
  } else if (propId === 'diwang_72f') {
    const sofa = { ...home, trigger: 'dw-sofa', range: 1.87 };
    for (const dx of [-1.42, -0.47, 0.47, 1.42]) addSeat(group, -0.35 + dx, 0.48, 0.811, 0, '云朵沙发', sofa);
    for (const side of [-1, 1]) addSeat(group, -0.35 + 1.61 * side, 0.48, 1.85, (-side * Math.PI) / 2, '贵妃椅', sofa);
    for (const dx of [-1.05, 0, 1.05]) addSeat(group, -3.65 + dx, 0.79, -0.95, Math.PI, '岛台高脚椅', tall);
  } else if (propId === 'fengqing_yacht_cabin') {
    for (const dx of [-1.18, 0, 1.18])
      addSeat(group, -2.35 + dx, 0.54, -1.36, 0, '游艇沙发', { ...home, trigger: 'yc-sofa', range: 1.8 });
    for (const x of [-3.45, 3.95]) addBed(group, x, 0.41, 2.52, 0, '甲板躺椅', { ...home, rest: REST_RECLINE });
  }
  let interiorDisposed = false;
  _activeInteriorCount++;

  // 0 动态光源建筑级柔和补光 Uniform（昼夜与 5 套主题平滑驱动，彻底告别夜间昏暗）
  const indoorFillUniforms = {
    uIndoorFillColor: { value: new THREE.Color(0xfff8ee) },
    uIndoorFillStrength: { value: 0.46 },
    uIndoorFloorY: { value: y0 },
    uIndoorRoomH: { value: H },
  };
  const wallMat = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      side: THREE.DoubleSide,
    }),
    indoorFillUniforms
  );
  const solidMat = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    indoorFillUniforms
  );
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.36,
    emissive: new THREE.Color(0xffe4ad),
    emissiveIntensity: 0.82,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe6f4fb,
    vertexColors: true,
    transparent: true,
    opacity: 0.18,
    roughness: 0.12,
    metalness: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  if (cachedGeos.has('wall')) {
    const m = new THREE.Mesh(cachedGeos.get('wall'), wallMat);
    m.name = `Residence_${propId}_Walls`;
    m.userData.obstacle = true;
    m.receiveShadow = true;
    group.add(m);
  }
  if (cachedGeos.has('solid')) {
    const m = new THREE.Mesh(cachedGeos.get('solid'), solidMat);
    m.name = `Residence_${propId}_Furniture`;
    m.userData.obstacle = true;
    m.receiveShadow = true;
    group.add(m);
  }
  if (cachedGeos.has('thin')) {
    const m = new THREE.Mesh(cachedGeos.get('thin'), solidMat);
    m.name = `Residence_${propId}_Railings`;
    m.userData.obstacle = true;
    m.userData.isThinBarrier = true;
    group.add(m);
  }
  if (cachedGeos.has('soft')) {
    const m = new THREE.Mesh(cachedGeos.get('soft'), solidMat);
    m.name = `Residence_${propId}_SoftDecor`;
    m.userData.obstacle = false; // collision-allow-passthrough: interior woven rugs curtains and overhead decor
    m.receiveShadow = true;
    group.add(m);
  }
  if (cachedGeos.has('lamp')) {
    const m = new THREE.Mesh(cachedGeos.get('lamp'), lampMat);
    m.name = `Residence_${propId}_WarmLamps`;
    m.userData.obstacle = false; // collision-allow-passthrough: emissive interior lamp shade and light cove
    m.userData.skipAnimeOutline = true;
    group.add(m);
  }
  if (cachedGeos.has('glass')) {
    const m = new THREE.Mesh(cachedGeos.get('glass'), glassMat);
    m.name = `Residence_${propId}_Glazing`;
    m.userData.obstacle = false; // collision-allow-passthrough: interior glazing pane
    m.userData.skipAnimeOutline = true;
    group.add(m);
  }

  // 主地板（walkable = true, obstacle = false）
  const floorTex = makeFloorTexture(floorStyleKey);
  const floorMat = injectWarmIndoorLighting(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: propId === 'diwang_72f' ? 0.38 : 0.76,
      metalness: propId === 'diwang_72f' ? 0.08 : 0.0,
    }),
    indoorFillUniforms
  );
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floorMesh.name = `Residence_${propId}_Floor`;
  floorMesh.rotation.x = -Math.PI * 0.5;
  floorMesh.receiveShadow = true;
  floorMesh.userData.walkable = true;
  floorMesh.userData.obstacle = false; // collision-allow-passthrough: walkable interior floor slab
  group.add(floorMesh);

  // 复式二层精装木地板铺装片（walkable = true, obstacle = false，按面积等比缩放 UV 让木纹宽窄与一楼完全一致！）
  if (Array.isArray(upperTimberRects) && upperTimberRects.length > 0) {
    for (let i = 0; i < upperTimberRects.length; i++) {
      const r = upperTimberRects[i];
      const upperGeo = new THREE.PlaneGeometry(r.w, r.d);
      const uvAttr = upperGeo.attributes.uv;
      if (uvAttr) {
        const sx = r.w / W;
        const sy = r.d / D;
        for (let vi = 0; vi < uvAttr.count; vi++) {
          uvAttr.setXY(vi, uvAttr.getX(vi) * sx, uvAttr.getY(vi) * sy);
        }
        uvAttr.needsUpdate = true;
      }
      const upperMesh = new THREE.Mesh(upperGeo, floorMat);
      upperMesh.name = `Residence_${propId}_LoftFloor_${i}`;
      upperMesh.rotation.x = -Math.PI * 0.5;
      upperMesh.position.set(r.x, r.y, r.z);
      upperMesh.receiveShadow = true;
      upperMesh.userData.walkable = true;
      upperMesh.userData.obstacle = false; // collision-allow-passthrough: walkable 2F loft timber floor
      group.add(upperMesh);
    }
  }

  // 青云骑楼专属：入户岭南几何陶瓷马赛克花砖玄关垫
  let extraFloorMat = null;
  if (extraFoyerMat) {
    const mTex = makeFloorTexture(extraFoyerMat.styleKey);
    extraFloorMat = injectWarmIndoorLighting(
      new THREE.MeshStandardMaterial({
        map: mTex,
        color: 0xffffff,
        roughness: 0.62,
      }),
      indoorFillUniforms
    );
    const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(extraFoyerMat.w, extraFoyerMat.d), extraFloorMat);
    matMesh.name = `Residence_${propId}_FoyerMosaic`;
    matMesh.rotation.x = -Math.PI * 0.5;
    matMesh.position.set(extraFoyerMat.x, 0.016, extraFoyerMat.z);
    matMesh.receiveShadow = true;
    matMesh.userData.walkable = true;
    matMesh.userData.obstacle = false; // collision-allow-passthrough: flush mosaic entry flooring
    group.add(matMesh);
  }

  // 定制主题框画
  let artMat = null;
  if (wallArtSpec) {
    const artTex = makeWallArtTexture(wallArtSpec.key);
    artMat = new THREE.MeshStandardMaterial({
      map: artTex,
      emissive: 0xffffff,
      emissiveMap: artTex,
      emissiveIntensity: 0.14,
      roughness: 0.64,
    });
    const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(wallArtSpec.w, wallArtSpec.h), artMat);
    artPlane.name = `Residence_${propId}_Artwork`;
    artPlane.position.set(wallArtSpec.pos[0], wallArtSpec.pos[1], wallArtSpec.pos[2]);
    artPlane.rotation.y = wallArtSpec.rotY;
    artPlane.userData.obstacle = false; // collision-allow-passthrough: framed interior artwork canvas
    group.add(artPlane);
  }

  // 2 联实景明信片照片墙（自动同步玩家保存的柳州航拍大片）
  const photoSlots = [];
  const defPhotoTex = createPlaceholderPhotoTex('网上柳州 · 实景照片墙', '使用航拍无人机拍摄后可一键装裱', '#4a90b8');
  for (let i = 0; i < 2; i++) {
    const dx = (i - 0.5) * 1.15;
    const mat = new THREE.MeshStandardMaterial({
      map: defPhotoTex,
      emissive: 0xffffff,
      emissiveMap: defPhotoTex,
      emissiveIntensity: 0.16,
      roughness: 0.65,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.60), mat);
    plane.name = `Residence_${propId}_Photo_${i}`;
    plane.position.set(photoWallAnchor.pos[0] - cx + dx, photoWallAnchor.pos[1] - y0, photoWallAnchor.pos[2] - cz);
    plane.rotation.y = photoWallAnchor.rotY;
    plane.userData.obstacle = false; // collision-allow-passthrough: interior photo wall canvas
    group.add(plane);
    photoSlots.push({ mat, defaultTex: defPhotoTex, customTex: null, lastUrl: '' });
  }

  // =========================================================================
  // 全房产 1:1 共享系统：动态碰撞管理 + 生态水族箱 + 6 件精装家具 + 11 件典藏摆件 + 荣誉奖杯 + 车模墙 + 业主铭牌
  // =========================================================================
  const dynamicObstacles = roomBounds.obstacles;
  function syncDynamicObstacle(obs, active) {
    if (!obs || !Array.isArray(dynamicObstacles)) return;
    const idx = dynamicObstacles.indexOf(obs);
    if (active && idx === -1) dynamicObstacles.push(obs);
    else if (!active && idx !== -1) dynamicObstacles.splice(idx, 1);
  }

  const ownedMaterialsToDispose = [];
  const glowCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const glowLimeMat = new THREE.MeshBasicMaterial({ color: 0xccf73a });
  const glowWarmMat = new THREE.MeshBasicMaterial({ color: 0xffecc0 });
  const glowPinkMat = new THREE.MeshBasicMaterial({ color: 0xff8ec4 });
  const acrylicMat = new THREE.MeshStandardMaterial({
    // style-allow-pbr: architectural interior display case acrylic
    color: 0xeaf6ff,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    // style-allow-pbr: interior translucent crystal collectible
    color: 0xffd6ec,
    emissive: new THREE.Color(0xf472b6),
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  ownedMaterialsToDispose.push(glowCyanMat, glowLimeMat, glowWarmMat, glowPinkMat, acrylicMat, crystalMat);

  // ---------- A) 柳江生态水族箱（支持 tank_8/12/18/24 档位扩容、3 档灯光预设、活体游鱼、投喂与沉浸观鱼机位） ----------
  const aqSlot = showcaseSlots.aquarium;
  const aqProto = getAquariumProtoGeos();
  const aquariumGroup = new THREE.Group();
  aquariumGroup.name = `Residence_${propId}_LivingAquarium`;
  aquariumGroup.position.set(aqSlot.lx, 0, aqSlot.lz);
  aquariumGroup.rotation.y = aqSlot.rotY || 0;
  group.add(aquariumGroup);

  const aqCabMesh = new THREE.Mesh(aqProto.cabinet, solidMat);
  aqCabMesh.name = `Residence_${propId}_AquariumCabinet`;
  aqCabMesh.userData.obstacle = true;
  aqCabMesh.receiveShadow = true;
  aquariumGroup.add(aqCabMesh);

  const aqScapeMesh = new THREE.Mesh(aqProto.scape, solidMat);
  aqScapeMesh.name = `Residence_${propId}_AquariumScape`;
  aqScapeMesh.userData.obstacle = false; // collision-allow-passthrough: interior aquarium aquascape
  aqScapeMesh.userData.skipAnimeOutline = true;
  aqScapeMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqScapeMesh);

  const aqGlassMat = new THREE.MeshStandardMaterial({
    // style-allow-pbr: interior aquarium opti-white glass
    color: 0xdcfaf8,
    roughness: 0.05,
    metalness: 0.12,
    transparent: true,
    opacity: 0.10,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aqGlintMat = new THREE.MeshBasicMaterial({
    color: 0xd8fff8,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aqBackdropTextures = RESIDENCE_AQUARIUM_LIGHT_PRESETS.map((p) => makeAquariumBackdropTexture(p));
  const aqBackdropMat = new THREE.MeshBasicMaterial({
    map: aqBackdropTextures[0],
    side: THREE.DoubleSide,
  });
  const aqSurfaceMat = new THREE.MeshBasicMaterial({
    color: RESIDENCE_AQUARIUM_LIGHT_PRESETS[0].surfaceColor,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aqLedDiffuserMat = new THREE.MeshBasicMaterial({ color: RESIDENCE_AQUARIUM_LIGHT_PRESETS[0].ledColor });
  const aqTrimGlowMat = new THREE.MeshBasicMaterial({ color: RESIDENCE_AQUARIUM_LIGHT_PRESETS[0].trimColor });
  const aqKickGlowMat = new THREE.MeshBasicMaterial({ color: RESIDENCE_AQUARIUM_LIGHT_PRESETS[0].kickColor });
  ownedMaterialsToDispose.push(
    aqGlassMat,
    aqGlintMat,
    aqBackdropMat,
    aqSurfaceMat,
    aqLedDiffuserMat,
    aqTrimGlowMat,
    aqKickGlowMat
  );

  const aqGlassMesh = new THREE.Mesh(aqProto.glass, aqGlassMat);
  aqGlassMesh.name = `Residence_${propId}_AquariumGlass`;
  aqGlassMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium glass panel
  aqGlassMesh.userData.skipAnimeOutline = true;
  aqGlassMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqGlassMesh);

  const aqGlintMesh = new THREE.Mesh(aqProto.glint, aqGlintMat);
  aqGlintMesh.name = `Residence_${propId}_AquariumGlint`;
  aqGlintMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium glass rim glint
  aqGlintMesh.userData.skipAnimeOutline = true;
  aqGlintMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqGlintMesh);

  const aqBackdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.66), aqBackdropMat);
  aqBackdropMesh.name = `Residence_${propId}_AquariumBackdrop`;
  aqBackdropMesh.position.set(0, 1.004, -0.188);
  aqBackdropMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium backlit film
  aqBackdropMesh.userData.skipAnimeOutline = true;
  aqBackdropMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqBackdropMesh);

  const aqSurfaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.37), aqSurfaceMat);
  aqSurfaceMesh.name = `Residence_${propId}_AquariumSurface`;
  aqSurfaceMesh.position.set(0, 1.315, 0);
  aqSurfaceMesh.rotation.x = -Math.PI * 0.5;
  aqSurfaceMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium water surface
  aqSurfaceMesh.userData.skipAnimeOutline = true;
  aqSurfaceMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqSurfaceMesh);

  const aqKickGlowMesh = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.014, 0.016), aqKickGlowMat);
  aqKickGlowMesh.name = `Residence_${propId}_AquariumKickGlow`;
  aqKickGlowMesh.position.set(0, 0.044, 0.172);
  aqKickGlowMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium plinth accent glow
  aqKickGlowMesh.userData.skipAnimeOutline = true;
  aquariumGroup.add(aqKickGlowMesh);

  // 悬浮灯架（随扩容档位平滑缩放与抬升）
  const aqHoodGroup = new THREE.Group();
  aqHoodGroup.position.set(0, 1.344, 0);
  aquariumGroup.add(aqHoodGroup);

  const aqPendantBarGroup = new THREE.Group();
  aqHoodGroup.add(aqPendantBarGroup);
  const aqHoodBarMesh = new THREE.Mesh(aqProto.hood, solidMat);
  aqHoodBarMesh.userData.obstacle = false; // collision-allow-passthrough: overhead aquarium light bar
  aqHoodBarMesh.userData.skipAnimeOutline = true;
  aqPendantBarGroup.add(aqHoodBarMesh);

  const aqLedStrip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.010, 0.075), aqLedDiffuserMat);
  aqLedStrip.position.set(0, 0.062, 0);
  aqLedStrip.userData.obstacle = false; // collision-allow-passthrough: aquarium led emitter
  aqLedStrip.userData.skipAnimeOutline = true;
  aqPendantBarGroup.add(aqLedStrip);

  const aqTrimBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.008, 0.012), aqTrimGlowMat);
  aqTrimBar.position.set(0, 0.092, 0.066);
  aqTrimBar.userData.obstacle = false; // collision-allow-passthrough: aquarium led trim
  aqTrimBar.userData.skipAnimeOutline = true;
  aqPendantBarGroup.add(aqTrimBar);

  const aqMountArmLeft = new THREE.Mesh(aqProto.arm, solidMat);
  aqMountArmLeft.position.set(-0.74, 0, 0);
  aqMountArmLeft.userData.obstacle = false; // collision-allow-passthrough: aquarium light arm
  aqMountArmLeft.userData.skipAnimeOutline = true;
  const aqMountArmRight = new THREE.Mesh(aqProto.arm, solidMat);
  aqMountArmRight.position.set(0.74, 0, 0);
  aqMountArmRight.userData.obstacle = false; // collision-allow-passthrough: aquarium light arm
  aqMountArmRight.userData.skipAnimeOutline = true;
  aqHoodGroup.add(aqMountArmLeft, aqMountArmRight);

  // 18 颗晶莹上升微泡 + 10 粒浮水黄金鱼食（0 动态光源）
  const RES_BUBBLE_COUNT = 18;
  const aqBubbleGeo = getOrCreateCached(_interiorProtoCache, 'res_aq_bubble_geo_v1', () => markShared(new THREE.SphereGeometry(0.0068, 6, 5)));
  const aqBubbleMat = new THREE.MeshBasicMaterial({ color: 0xf2feff, transparent: true, opacity: 0.68, depthWrite: false });
  ownedMaterialsToDispose.push(aqBubbleMat);
  const aqBubblesMesh = new THREE.InstancedMesh(aqBubbleGeo, aqBubbleMat, RES_BUBBLE_COUNT);
  aqBubblesMesh.name = `Residence_${propId}_AquariumBubbles`;
  aqBubblesMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium rising bubbles
  aqBubblesMesh.userData.skipAnimeOutline = true;
  aqBubblesMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqBubblesMesh);

  const RES_MAX_PELLETS = 10;
  const aqPelletGeo = getOrCreateCached(_interiorProtoCache, 'res_aq_pellet_geo_v1', () => markShared(new THREE.SphereGeometry(0.009, 6, 5)));
  const aqPelletMat = new THREE.MeshBasicMaterial({ color: 0xf7c948 });
  ownedMaterialsToDispose.push(aqPelletMat);
  const aqPelletsMesh = new THREE.InstancedMesh(aqPelletGeo, aqPelletMat, RES_MAX_PELLETS);
  aqPelletsMesh.name = `Residence_${propId}_AquariumPellets`;
  aqPelletsMesh.visible = false;
  aqPelletsMesh.userData.obstacle = false; // collision-allow-passthrough: aquarium fish food pellets
  aqPelletsMesh.userData.skipAnimeOutline = true;
  aqPelletsMesh.userData.skipPlanarReflection = true;
  aquariumGroup.add(aqPelletsMesh);

  const aqFoodPellets = [];
  for (let i = 0; i < RES_MAX_PELLETS; i++) {
    aqFoodPellets.push({ active: false, x: 0, y: 1.25, z: 0, age: 0, life: 6.0, sinkDelay: 0.85, driftPhase: i * 1.2 });
  }
  let aqActivePelletCount = 0;

  const aquariumFishRoot = new THREE.Group();
  aquariumFishRoot.name = `Residence_${propId}_AquariumFishSwarm`;
  aquariumGroup.add(aquariumFishRoot);

  let aqLightPresetIdx = 0;
  let currentAquariumTier = 'tank_8';
  let appliedAquariumTier = '';
  let maxAquariumFish = RESIDENCE_AQUARIUM_TIERS.tank_8.slots;
  let aqSwimHalfX = RESIDENCE_AQUARIUM_TIERS.tank_8.swimHalfX;
  let aqSwimMaxY = 1.142;
  let curAqGlassTopY = 0.664 + 0.68 * RESIDENCE_AQUARIUM_TIERS.tank_8.tankScaleY;
  let aqTime = 0;

  let rawProvidedFishList = [];
  let syncedAquariumFish = [];
  let pendingFishSignature = '';
  let syncedFishSignature = '';
  let aquariumFishDirty = false;
  const activeFishAgents = [];

  function computeResFishScale(resolved) {
    const w = Number(resolved.weightKg);
    const crowdScale = maxAquariumFish >= 18 ? 0.82 : maxAquariumFish >= 12 ? 0.88 : 0.94;
    if (resolved.artType === 'shrimp' || resolved.artType === 'snail' || resolved.artType === 'turtle' || resolved.rarity === 'curio') {
      return (resolved.artType === 'turtle' ? 0.32 : 0.34) * crowdScale;
    }
    const bonus = Number.isFinite(w) && w > 0 ? Math.min(0.055, Math.sqrt(w) * 0.024) : 0.02;
    return THREE.MathUtils.clamp(0.25 + bonus, 0.24, 0.34) * crowdScale;
  }

  function clearActiveFishAgents() {
    while (activeFishAgents.length > 0) {
      const ag = activeFishAgents.pop();
      if (ag?.actor?.group?.parent) ag.actor.group.parent.remove(ag.actor.group);
      try {
        ag?.actor?.dispose?.();
      } catch {
        /* ignore */
      }
    }
  }

  function rebuildAquariumFishActors() {
    if (!aquariumFishDirty && pendingFishSignature === syncedFishSignature) return;
    aquariumFishDirty = false;
    syncedFishSignature = pendingFishSignature;
    clearActiveFishAgents();

    for (let i = 0; i < syncedAquariumFish.length; i++) {
      const raw = syncedAquariumFish[i];
      if (!raw) continue;
      const resolved = resolveAquariumFishItem(raw);
      const scale = computeResFishScale(resolved);
      const actor = createExquisiteCatchActor(resolved, { mode: 'aquarium', scale });
      actor.group.name = `Residence_${propId}_AquariumFish_${i}_${resolved.id}`;
      // 同种鱼可以同时入缸，保留这尾鱼的独立编号供场景交互识别。
      actor.group.userData.catchId = raw.catchId;
      actor.group.rotation.order = 'YZX';
      actor.group.traverse((o) => {
        o.userData.obstacle = false; // collision-allow-passthrough: aquarium swimming fish
        o.userData.walkable = false;
        if (o.isMesh) {
          o.userData.skipAnimeOutline = true;
          o.userData.skipPlanarReflection = true;
        }
      });
      aquariumFishRoot.add(actor.group);

      const isBottom = resolved.artType === 'snail';
      const isSlow = resolved.artType === 'turtle' || resolved.artType === 'snail' || resolved.rarity === 'curio';
      const start = swimStart(i, syncedAquariumFish.length, aqSwimHalfX, 0.80, aqSwimMaxY);
      const startY = isBottom ? 0.75 : start.y;
      const initDir = start.dir;
      const cruiseSpeed = isBottom ? 0.042 : isSlow ? 0.12 : resolved.rarity === 'boss' ? 0.20 : 0.22 + (i % 3) * 0.03;

      const agent = {
        slot: i,
        data: raw,
        resolved,
        artType: resolved.artType || 'carp',
        actor,
        pos: new THREE.Vector3(start.x, startY, start.z),
        vel: new THREE.Vector3(initDir * cruiseSpeed, 0, 0.01),
        target: new THREE.Vector3(-initDir * Math.min(0.48, aqSwimHalfX * 0.7), startY, start.z),
        preferredY: startY,
        cruiseSpeed,
        yaw: initDir > 0 ? 0 : Math.PI,
        pitch: 0,
        roll: 0,
        retargetTimer: 0,
        excitement: 0,
      };
      actor.group.position.copy(agent.pos);
      actor.group.rotation.set(0, agent.yaw, 0);
      activeFishAgents.push(agent);
    }
  }

  function syncAquariumFish(fishList = []) {
    rawProvidedFishList = Array.isArray(fishList) ? fishList.slice() : [];
    const list = rawProvidedFishList.slice(0, maxAquariumFish);
    const sig = fishSignature(currentAquariumTier, list);
    if (sig === pendingFishSignature && (!group.visible || !aquariumFishDirty)) {
      return syncedAquariumFish.length;
    }
    syncedAquariumFish = list.map((f) => (f && typeof f === 'object' ? { ...f } : f));
    pendingFishSignature = sig;
    aquariumFishDirty = true;
    if (group.visible) {
      rebuildAquariumFishActors();
      updateInteriorFx(0.016);
    }
    return syncedAquariumFish.length;
  }

  function getAquariumFish() {
    return syncedAquariumFish.map((f) => (f && typeof f === 'object' ? { ...f } : f));
  }

  function applyAquariumLightPreset(idx) {
    aqLightPresetIdx =
      ((idx % RESIDENCE_AQUARIUM_LIGHT_PRESETS.length) + RESIDENCE_AQUARIUM_LIGHT_PRESETS.length) %
      RESIDENCE_AQUARIUM_LIGHT_PRESETS.length;
    const p = RESIDENCE_AQUARIUM_LIGHT_PRESETS[aqLightPresetIdx];
    aqBackdropMat.map = aqBackdropTextures[aqLightPresetIdx];
    aqBackdropMat.needsUpdate = true;
    aqLedDiffuserMat.color.setHex(p.ledColor);
    aqSurfaceMat.color.setHex(p.surfaceColor);
    aqTrimGlowMat.color.setHex(p.trimColor);
    aqKickGlowMat.color.setHex(p.kickColor);
    return { id: p.id, label: p.label };
  }

  function cycleAquariumLight() {
    return applyAquariumLightPreset(aqLightPresetIdx + 1);
  }

  function getAquariumLightPreset() {
    const p = RESIDENCE_AQUARIUM_LIGHT_PRESETS[aqLightPresetIdx];
    return { id: p.id, label: p.label };
  }

  function feedAquariumFish() {
    if (aquariumFishDirty) rebuildAquariumFishActors();
    aqActivePelletCount = RES_MAX_PELLETS;
    aqPelletsMesh.visible = true;
    const spanX = Math.max(0.38, aqSwimHalfX - 0.05);
    const surfY = curAqGlassTopY - 0.042;
    for (let i = 0; i < RES_MAX_PELLETS; i++) {
      const p = aqFoodPellets[i];
      const frac = i / Math.max(1, RES_MAX_PELLETS - 1);
      const jitter = Math.sin(aqTime * 6.8 + i * 2.2);
      p.active = true;
      p.x = THREE.MathUtils.clamp(-spanX + frac * spanX * 2 + jitter * 0.05, -spanX, spanX);
      p.y = surfY + Math.cos(i * 1.9) * 0.009;
      p.z = THREE.MathUtils.clamp(-0.03 + Math.sin(i * 2.5 + aqTime) * 0.08, -0.08, 0.09);
      p.age = 0;
      p.life = 5.8 + (i % 4) * 0.45;
      p.sinkDelay = 0.72 + (i % 4) * 0.25;
      p.driftPhase = i * 1.31 + aqTime;
    }
    for (let i = 0; i < activeFishAgents.length; i++) {
      activeFishAgents[i].excitement = 1.0;
    }
    if (group.visible) updateInteriorFx(0.016);
    return { ok: true, pellets: RES_MAX_PELLETS, fishCount: activeFishAgents.length };
  }

  function getAquariumViewCamera() {
    const fx = Math.sin(aqSlot.rotY || 0);
    const fz = Math.cos(aqSlot.rotY || 0);
    const wx = cx + aqSlot.lx;
    const wz = cz + aqSlot.lz;
    return {
      pos: new THREE.Vector3(wx + fx * 1.42, y0 + 1.08, wz + fz * 1.42),
      lookAt: new THREE.Vector3(wx, y0 + (0.77 + aqSwimMaxY) / 2, wz),
      halfWidth: aqSwimHalfX + 0.21,
      fov: 36 + maxAquariumFish * 0.58,
    };
  }

  function setAquariumTier(tierIdOrSlots) {
    const tid = normalizeResidenceAquariumTier(tierIdOrSlots);
    const tSpec = RESIDENCE_AQUARIUM_TIERS[tid] || RESIDENCE_AQUARIUM_TIERS.tank_8;
    if (tid === appliedAquariumTier) return { tierId: tid, slots: tSpec.slots };
    appliedAquariumTier = tid;
    currentAquariumTier = tid;
    maxAquariumFish = tSpec.slots;
    aqSwimHalfX = tSpec.swimHalfX;

    const glassTopY = 0.664 + 0.68 * tSpec.tankScaleY;
    curAqGlassTopY = glassTopY;
    aqSwimMaxY = glassTopY - 0.028 - 0.106;
    aqCabMesh.scale.set(tSpec.scaleX, 1, 1);
    aqKickGlowMesh.scale.set(tSpec.scaleX, 1, 1);
    aqScapeMesh.scale.set(tSpec.scaleX, 1, 1);
    aqGlassMesh.scale.set(tSpec.scaleX, tSpec.tankScaleY, 1);
    aqGlassMesh.position.y = (1 - tSpec.tankScaleY) * 0.664;
    aqGlintMesh.scale.set(tSpec.scaleX, tSpec.tankScaleY, 1);
    aqGlintMesh.position.y = (1 - tSpec.tankScaleY) * 0.664;
    aqBackdropMesh.scale.set(tSpec.scaleX, tSpec.tankScaleY, 1);
    aqBackdropMesh.position.y = 0.664 + (1.004 - 0.664) * tSpec.tankScaleY;
    aqSurfaceMesh.scale.set(tSpec.scaleX, 1, 1);
    aqSurfaceMesh.position.y = glassTopY - 0.028;
    aqHoodGroup.position.y = glassTopY;
    aqPendantBarGroup.scale.set(tSpec.scaleX, 1, 1);
    aqMountArmLeft.position.x = -0.74 * tSpec.scaleX;
    aqMountArmRight.position.x = 0.74 * tSpec.scaleX;

    // 同步更新 roomBounds.obstacles 中的鱼缸碰撞箱
    if (aquariumObstacle) {
      const updated = makeOrientedObstacle(
        cx,
        cz,
        aqSlot.lx,
        aqSlot.lz,
        tSpec.halfW * 2,
        0.44,
        aqSlot.rotY,
        aquariumObstacle.tag,
        aqSlot.yMin ?? null,
        aqSlot.yMax ?? null
      );
      aquariumObstacle.minX = updated.minX;
      aquariumObstacle.maxX = updated.maxX;
      aquariumObstacle.minZ = updated.minZ;
      aquariumObstacle.maxZ = updated.maxZ;
    }

    if (rawProvidedFishList.length > 0) {
      syncAquariumFish(rawProvidedFishList);
    }
    group.userData.appliedAquariumTier = tid;
    return { tierId: tid, slots: tSpec.slots };
  }
  setAquariumTier('tank_8');

  // ---------- B) 6 件全房产共享精装家具库（全部显式 obstacle = true + 动态 roomBounds.obstacles 同步） ----------
  const furnSlots = showcaseSlots.furniture;
  const furnitureGroups = Object.create(null);
  const furnitureObstacles = Object.create(null);

  function addFurnitureMergedParts(targetGroup, protoMap, namePrefix, { isObstacle = true, isThin = false } = {}) {
    if (protoMap.has('solid')) {
      const m = new THREE.Mesh(protoMap.get('solid'), solidMat);
      m.name = `${namePrefix}_Body`;
      m.userData.obstacle = isObstacle;
      if (isThin) m.userData.isThinBarrier = true;
      m.receiveShadow = true;
      targetGroup.add(m);
    }
    if (protoMap.has('glowCyan')) {
      const m = new THREE.Mesh(protoMap.get('glowCyan'), glowCyanMat);
      m.userData.obstacle = false; // collision-allow-passthrough: furniture accent led
      m.userData.skipAnimeOutline = true;
      targetGroup.add(m);
    }
    if (protoMap.has('glowLime')) {
      const m = new THREE.Mesh(protoMap.get('glowLime'), glowLimeMat);
      m.userData.obstacle = false; // collision-allow-passthrough: furniture accent led
      m.userData.skipAnimeOutline = true;
      targetGroup.add(m);
    }
    if (protoMap.has('glowWarm')) {
      const m = new THREE.Mesh(protoMap.get('glowWarm'), glowWarmMat);
      m.userData.obstacle = false; // collision-allow-passthrough: furniture warm light bar
      m.userData.skipAnimeOutline = true;
      targetGroup.add(m);
    }
  }

  // 1) furn_beanbag
  {
    const sl = furnSlots.furn_beanbag;
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_Beanbag`;
    g.position.set(sl.lx, 0, sl.lz);
    g.rotation.y = sl.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_beanbag'), g.name, { isObstacle: true, isThin: true });
    group.add(g);
    furnitureGroups.furn_beanbag = g;
    addSeat(g,0,.418,.118,0,'懒人沙发',home);
    furnitureObstacles.furn_beanbag = makeOrientedObstacle(cx, cz, sl.lx, sl.lz, 0.76, 0.76, sl.rotY, `furn_beanbag_${propId}`, sl.yMin ?? null, sl.yMax ?? null);
  }

  // 2) furn_photo_wall（围绕实景照片墙的博物馆鎏金画框 + 暖光画廊条）
  {
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_PhotoWall`;
    g.position.set(photoWallAnchor.pos[0] - cx, photoWallAnchor.pos[1] - y0, photoWallAnchor.pos[2] - cz);
    g.rotation.y = photoWallAnchor.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_photo_wall'), g.name, { isObstacle: false });
    group.add(g);
    furnitureGroups.furn_photo_wall = g;
  }

  // 3) furn_coffee_bar
  {
    const sl = furnSlots.furn_coffee_bar;
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_CoffeeBar`;
    g.position.set(sl.lx, 0, sl.lz);
    g.rotation.y = sl.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_coffee_bar'), g.name, { isObstacle: true });
    group.add(g);
    furnitureGroups.furn_coffee_bar = g;
    furnitureObstacles.furn_coffee_bar = makeOrientedObstacle(cx, cz, sl.lx, sl.lz, 0.86, 0.44, sl.rotY, `furn_coffee_bar_${propId}`, sl.yMin ?? null, sl.yMax ?? null);
  }

  // 4) furn_esports_desk（双屏霓虹电竞桌 + Canvas2D 城建数据双屏）
  const esportsScreenMats = [];
  {
    const sl = furnSlots.furn_esports_desk;
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_EsportsDesk`;
    g.position.set(sl.lx, 0, sl.lz);
    g.rotation.y = sl.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_esports_desk'), g.name, { isObstacle: true });
    const scrRadarTex = makeEsportsScreenTexture('radar');
    const scrStudioTex = makeEsportsScreenTexture('studio');
    const scrMatL = new THREE.MeshBasicMaterial({ map: scrRadarTex });
    const scrMatR = new THREE.MeshBasicMaterial({ map: scrStudioTex });
    ownedMaterialsToDispose.push(scrMatL, scrMatR);
    esportsScreenMats.push(scrMatL, scrMatR);
    const scrL = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.25), scrMatL);
    scrL.position.set(-0.28 + Math.sin(0.16) * 0.015, 1.06, -0.14 + Math.cos(0.16) * 0.015);
    scrL.rotation.y = 0.16;
    scrL.userData.obstacle = false; // collision-allow-passthrough: esports monitor screen
    scrL.userData.skipAnimeOutline = true;
    const scrR = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.25), scrMatR);
    scrR.position.set(0.14 + Math.sin(-0.16) * 0.015, 1.06, -0.14 + Math.cos(-0.16) * 0.015);
    scrR.rotation.y = -0.16;
    scrR.userData.obstacle = false; // collision-allow-passthrough: esports monitor screen
    scrR.userData.skipAnimeOutline = true;
    g.add(scrL, scrR);
    group.add(g);
    furnitureGroups.furn_esports_desk = g;
    furnitureObstacles.furn_esports_desk = makeOrientedObstacle(cx, cz, sl.lx, sl.lz, 1.12, 0.62, sl.rotY, `furn_esports_desk_${propId}`, sl.yMin ?? null, sl.yMax ?? null);
  }

  // 5) furn_trophy_cabinet（荣耀奖杯展柜 + 动态 6 座排行榜奖杯）
  let trophyItemsMesh = null;
  let trophyStatsState = { netWorthTier: 1, fishCount: 0, rushWins: 0, driftBest: 0, generosityTotal: 0 };
  let lastTrophySig = computeResidenceTrophySig(trophyStatsState);
  let trophyDirty = true;
  {
    const sl = furnSlots.furn_trophy_cabinet;
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_TrophyCabinet`;
    g.position.set(sl.lx, 0, sl.lz);
    g.rotation.y = sl.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_trophy_cabinet'), g.name, { isObstacle: true });
    const glassDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.28), acrylicMat);
    glassDoor.position.set(0, 1.445, 0.164);
    glassDoor.userData.obstacle = false; // collision-allow-passthrough: flush cabinet glass door
    glassDoor.userData.skipAnimeOutline = true;
    g.add(glassDoor);
    group.add(g);
    furnitureGroups.furn_trophy_cabinet = g;
    furnitureObstacles.furn_trophy_cabinet = makeOrientedObstacle(cx, cz, sl.lx, sl.lz, 0.78, 0.36, sl.rotY, `furn_trophy_cabinet_${propId}`, sl.yMin ?? null, sl.yMax ?? null);
  }

  function rebuildTrophyCabinetItems() {
    if (trophyItemsMesh) {
      if (trophyItemsMesh.parent) trophyItemsMesh.parent.remove(trophyItemsMesh);
      trophyItemsMesh.geometry?.dispose?.();
      trophyItemsMesh = null;
    }
    const geo = buildResidenceTrophyCupsGeo(trophyStatsState);
    if (geo) {
      const m = new THREE.Mesh(geo, solidMat);
      m.name = `Residence_${propId}_TrophyCups`;
      m.userData.obstacle = false; // collision-allow-passthrough: trophy inside cabinet
      trophyItemsMesh = m;
      furnitureGroups.furn_trophy_cabinet.add(m);
    }
  }

  function setTrophyStats(stats = {}) {
    showBoat(stats?.letterBoat);
    const nextStats = { ...trophyStatsState, ...(stats && typeof stats === 'object' ? stats : {}) };
    const sig = computeResidenceTrophySig(nextStats);
    trophyStatsState = nextStats;
    group.userData.appliedTrophyStats = { ...trophyStatsState };
    if (sig === lastTrophySig && (!group.visible || !trophyDirty)) return;
    lastTrophySig = sig;
    trophyDirty = true;
    if (group.visible && furnitureGroups.furn_trophy_cabinet?.visible) {
      trophyDirty = false;
      rebuildTrophyCabinetItems();
    }
  }

  // 6) furn_car_model_wall（1:18 超跑车模展墙 + 自动联动已购载具）
  let carWallModelsMesh = null;
  let ownedVehicleIdsForWall = ['ninebot'];
  let lastCarWallSig = 'ninebot';
  let carWallDirty = true;
  {
    const sl = furnSlots.furn_car_model_wall;
    const g = new THREE.Group();
    g.name = `Residence_${propId}_Furn_CarModelWall`;
    g.position.set(sl.lx, 0, sl.lz);
    g.rotation.y = sl.rotY || 0;
    g.visible = false;
    addFurnitureMergedParts(g, getLuxuryFurnitureProtoGeos('furn_car_model_wall'), g.name, { isObstacle: true, isThin: true });
    group.add(g);
    furnitureGroups.furn_car_model_wall = g;
    furnitureObstacles.furn_car_model_wall = makeOrientedObstacle(cx, cz, sl.lx, sl.lz, 1.10, 0.28, sl.rotY, `furn_car_model_wall_${propId}`, sl.yMin ?? null, sl.yMax ?? null);
  }

  function rebuildCarWallModels() {
    if (carWallModelsMesh) {
      if (carWallModelsMesh.parent) carWallModelsMesh.parent.remove(carWallModelsMesh);
      carWallModelsMesh.geometry?.dispose?.();
      carWallModelsMesh = null;
    }
    const geo = buildResidenceMiniCarWallGeo(ownedVehicleIdsForWall);
    if (geo) {
      const m = new THREE.Mesh(geo, solidMat);
      m.name = `Residence_${propId}_CarWallModels`;
      m.userData.obstacle = false; // collision-allow-passthrough: miniature car inside shelf
      carWallModelsMesh = m;
      furnitureGroups.furn_car_model_wall.add(m);
    }
  }

  function setOwnedVehicles(vehicleIds = []) {
    const clean = Array.isArray(vehicleIds) ? Array.from(new Set(vehicleIds.filter(Boolean))) : [];
    const nextList = clean.length > 0 ? clean : ['ninebot'];
    const sig = nextList.slice(0, 9).join('|');
    if (sig === lastCarWallSig && (!group.visible || !carWallDirty)) {
      return ownedVehicleIdsForWall.length;
    }
    ownedVehicleIdsForWall = nextList;
    lastCarWallSig = sig;
    carWallDirty = true;
    if (group.visible && furnitureGroups.furn_car_model_wall?.visible) {
      carWallDirty = false;
      rebuildCarWallModels();
    }
    return ownedVehicleIdsForWall.length;
  }

  const ownedFurnitureSet = new Set();
  let lastOwnedFurnitureSig = '';
  function setOwnedFurniture(ownedIds = []) {
    const nextList = [];
    if (ownedIds instanceof Set) {
      for (const id of ownedIds) nextList.push(String(id));
    } else if (Array.isArray(ownedIds)) {
      for (const id of ownedIds) nextList.push(String(id));
    }
    const uniqueSorted = Array.from(new Set(nextList)).sort();
    const sig = uniqueSorted.join('|');
    if (sig === lastOwnedFurnitureSig) return uniqueSorted;
    lastOwnedFurnitureSig = sig;
    ownedFurnitureSet.clear();
    for (let i = 0; i < uniqueSorted.length; i++) ownedFurnitureSet.add(uniqueSorted[i]);

    for (const key of Object.keys(furnitureGroups)) {
      const active = ownedFurnitureSet.has(key);
      furnitureGroups[key].visible = active;
      if (furnitureObstacles[key]) {
        syncDynamicObstacle(furnitureObstacles[key], active);
      }
    }
    if (group.visible) {
      if (ownedFurnitureSet.has('furn_car_model_wall') && carWallDirty) {
        carWallDirty = false;
        rebuildCarWallModels();
      }
      if (ownedFurnitureSet.has('furn_trophy_cabinet') && trophyDirty) {
        trophyDirty = false;
        rebuildTrophyCabinetItems();
      }
    }
    return uniqueSorted;
  }

  // ---------- C) 11 件典藏摆件 + 双层典藏展示边柜 + 冠军双门大冰箱 + 动态黑胶唱机 ----------
  const ccSlot = showcaseSlots.collectorConsole;
  const collectorConsoleGroup = new THREE.Group();
  collectorConsoleGroup.name = `Residence_${propId}_CollectorConsole`;
  collectorConsoleGroup.position.set(ccSlot.lx, 0, ccSlot.lz);
  collectorConsoleGroup.rotation.y = ccSlot.rotY || 0;
  collectorConsoleGroup.visible = false;
  addFurnitureMergedParts(collectorConsoleGroup, getCollectibleConsoleProtoGeos(), collectorConsoleGroup.name, { isObstacle: true });
  group.add(collectorConsoleGroup);
  const collectorConsoleObstacle = makeOrientedObstacle(
    cx,
    cz,
    ccSlot.lx,
    ccSlot.lz,
    1.66,
    0.34,
    ccSlot.rotY,
    `collector_console_${propId}`,
    ccSlot.yMin ?? null,
    ccSlot.yMax ?? null
  );

  const decorItemGroups = Object.create(null);
  let vinylDiscMesh = null;
  let vinylTonearmPivot = null;
  let vinylPlaying = false;
  let vinylTonearmAngle = 0;
  let vinylPhase = 0;

  for (let i = 0; i < TABLETOP_DECOR_SLOTS.length; i++) {
    const slotDef = TABLETOP_DECOR_SLOTS[i];
    const protoMap = getCollectibleItemProtoGeos(slotDef.id);
    const itemGroup = new THREE.Group();
    itemGroup.name = `Residence_${propId}_Decor_${slotDef.id}`;
    itemGroup.position.set(slotDef.x, slotDef.y, slotDef.z);
    itemGroup.visible = false;

    if (protoMap.has('solid')) {
      const m = new THREE.Mesh(protoMap.get('solid'), solidMat);
      m.userData.obstacle = false; // collision-allow-passthrough: tabletop collectible on console obstacle
      m.userData.skipAnimeOutline = true;
      itemGroup.add(m);
    }
    if (protoMap.has('acrylic')) {
      const m = new THREE.Mesh(protoMap.get('acrylic'), acrylicMat);
      m.userData.obstacle = false; // collision-allow-passthrough: collectible acrylic cover
      m.userData.skipAnimeOutline = true;
      itemGroup.add(m);
    }
    if (protoMap.has('crystal')) {
      const m = new THREE.Mesh(protoMap.get('crystal'), crystalMat);
      m.userData.obstacle = false; // collision-allow-passthrough: collectible crystal shards
      m.userData.skipAnimeOutline = true;
      itemGroup.add(m);
    }
    if (protoMap.has('glowWarm')) {
      const m = new THREE.Mesh(protoMap.get('glowWarm'), glowWarmMat);
      m.userData.obstacle = false; // collision-allow-passthrough: collectible accent glow
      m.userData.skipAnimeOutline = true;
      itemGroup.add(m);
    }
    if (protoMap.has('glowPink')) {
      const m = new THREE.Mesh(protoMap.get('glowPink'), glowPinkMat);
      m.userData.obstacle = false; // collision-allow-passthrough: collectible accent glow
      m.userData.skipAnimeOutline = true;
      itemGroup.add(m);
    }
    if (slotDef.id === 'decor_vinyl_player') {
      if (protoMap.has('disc')) {
        vinylDiscMesh = new THREE.Mesh(protoMap.get('disc'), solidMat);
        vinylDiscMesh.position.set(-0.016, 0.068, 0.008);
        vinylDiscMesh.userData.obstacle = false; // collision-allow-passthrough: vinyl turntable disc
        vinylDiscMesh.userData.skipAnimeOutline = true;
        itemGroup.add(vinylDiscMesh);
      }
      if (protoMap.has('arm')) {
        vinylTonearmPivot = new THREE.Group();
        vinylTonearmPivot.position.set(0.095, 0.088, -0.082);
        const armMesh = new THREE.Mesh(protoMap.get('arm'), solidMat);
        armMesh.userData.obstacle = false; // collision-allow-passthrough: vinyl tonearm
        armMesh.userData.skipAnimeOutline = true;
        vinylTonearmPivot.add(armMesh);
        itemGroup.add(vinylTonearmPivot);
      }
    }

    collectorConsoleGroup.add(itemGroup);
    decorItemGroups[slotDef.id] = itemGroup;
  }

  // 独立落地：《柳江冲冲冲》双门冠军大冰箱（obstacle = true + 动态碰撞注册）
  const frSlot = showcaseSlots.fridge;
  const fridgeGroup = new THREE.Group();
  fridgeGroup.name = `Residence_${propId}_Decor_ChampionFridge`;
  fridgeGroup.position.set(frSlot.lx, 0, frSlot.lz);
  fridgeGroup.rotation.y = frSlot.rotY || 0;
  fridgeGroup.visible = false;
  {
    const fProto = getCollectibleItemProtoGeos('decor_champion_fridge');
    addFurnitureMergedParts(fridgeGroup, fProto, fridgeGroup.name, { isObstacle: true });
    const fPlaqueMat = new THREE.MeshBasicMaterial({ map: makeChampionFridgePlaqueTexture() });
    ownedMaterialsToDispose.push(fPlaqueMat);
    const fPlaque = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.115), fPlaqueMat);
    fPlaque.position.set(0.205, 1.50, 0.307);
    fPlaque.userData.obstacle = false; // collision-allow-passthrough: champion fridge plaque
    fPlaque.userData.skipAnimeOutline = true;
    fridgeGroup.add(fPlaque);
  }
  group.add(fridgeGroup);
  decorItemGroups.decor_champion_fridge = fridgeGroup;
  const fridgeObstacle = makeOrientedObstacle(
    cx,
    cz,
    frSlot.lx,
    frSlot.lz,
    0.82,
    0.58,
    frSlot.rotY,
    `decor_champion_fridge_${propId}`,
    frSlot.yMin ?? null,
    frSlot.yMax ?? null
  );

  const ownedDecorSet = new Set();
  let lastOwnedDecorSig = '';
  function setOwnedDecor(ownedIds) {
    const nextSet = new Set();
    if (ownedIds instanceof Set) {
      for (const id of ownedIds) nextSet.add(String(id));
    } else if (Array.isArray(ownedIds)) {
      for (const id of ownedIds) nextSet.add(String(id));
    } else if (ownedIds && typeof ownedIds === 'object') {
      for (const [k, v] of Object.entries(ownedIds)) {
        if (Number(v) > 0 || v === true) nextSet.add(String(k));
      }
    }
    let sig = '';
    for (let i = 0; i < RESIDENCE_DECOR_KEYS.length; i++) {
      sig += nextSet.has(RESIDENCE_DECOR_KEYS[i]) ? '1' : '0';
    }
    if (sig === lastOwnedDecorSig) return;
    lastOwnedDecorSig = sig;
    ownedDecorSet.clear();
    for (const k of nextSet) ownedDecorSet.add(k);

    let anyTabletop = false;
    for (let i = 0; i < TABLETOP_DECOR_SLOTS.length; i++) {
      const id = TABLETOP_DECOR_SLOTS[i].id;
      const on = ownedDecorSet.has(id);
      if (decorItemGroups[id]) decorItemGroups[id].visible = on;
      if (on) anyTabletop = true;
    }
    collectorConsoleGroup.visible = anyTabletop;
    syncDynamicObstacle(collectorConsoleObstacle, anyTabletop);

    const hasFridge = ownedDecorSet.has('decor_champion_fridge');
    fridgeGroup.visible = hasFridge;
    syncDynamicObstacle(fridgeObstacle, hasFridge);
  }

  function hasOwnedDecor(decorId) {
    return ownedDecorSet.has(String(decorId || ''));
  }

  function setVinylPlaying(on) {
    vinylPlaying = Boolean(on);
    return vinylPlaying;
  }

  // ---------- D) 业主 / 做客房主市民认证铭牌（玄关墙面 Canvas2D 高清铭牌） ----------
  const plqSlot = showcaseSlots.plaque;
  const plaqueGroup = new THREE.Group();
  plaqueGroup.name = `Residence_${propId}_ResidentPlaque`;
  plaqueGroup.position.set(plqSlot.lx, plqSlot.ly, plqSlot.lz);
  plaqueGroup.rotation.y = plqSlot.rotY || 0;
  group.add(plaqueGroup);
  const showBoat=placeKeepsake(plaqueGroup,solidMat,{x:0,y:.225,z:.058});

  const plaqueFrameGeo = getOrCreateCached(_interiorProtoCache, 'res_plaque_frame_v1', () => {
    const fEntries = [];
    pushBox(fEntries, 'solid', 0.72, 0.45, 0.028, 0, 0, -0.008, 0x4b3121);
    pushBox(fEntries, 'solid', 0.70, 0.43, 0.032, 0, 0, -0.006, 0xd59f54);
    return markShared(buildMergedByMaterial(fEntries).get('solid'));
  });
  const plaqueFrameMesh = new THREE.Mesh(plaqueFrameGeo, solidMat);
  plaqueFrameMesh.userData.obstacle = false; // collision-allow-passthrough: wall mounted resident plaque frame
  plaqueGroup.add(plaqueFrameMesh);

  let plaqueCustomTex = createResidentPlaqueTexture({
    name: '柳州市民',
    residentNo: 'LZ-CITIZEN',
    propertyName: getPropertyDef(propId)?.name || propId,
    isVisiting: false,
  });
  const plaqueMat = new THREE.MeshStandardMaterial({
    // style-allow-pbr: wall mounted illuminated resident plaque
    map: plaqueCustomTex,
    emissive: 0xffffff,
    emissiveMap: plaqueCustomTex,
    emissiveIntensity: 0.55,
    roughness: 0.48,
  });
  ownedMaterialsToDispose.push(plaqueMat);
  const plaqueFace = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.40), plaqueMat);
  plaqueFace.name = `Residence_${propId}_ResidentPlaqueFace`;
  plaqueFace.position.set(0, 0, 0.012);
  plaqueFace.userData.obstacle = false; // collision-allow-passthrough: wall mounted resident plaque face
  plaqueFace.userData.skipAnimeOutline = true;
  plaqueFace.userData.plaqueState = {
    name: '柳州市民',
    residentNo: 'LZ-CITIZEN',
    propertyName: getPropertyDef(propId)?.name || propId,
    isVisiting: false,
  };
  plaqueGroup.add(plaqueFace);

  let lastPlaqueSig = '';
  function setResidentPlaque({ name = '柳州市民', residentNo = '', propertyName = '', isVisiting = false } = {}) {
    const cleanName = String(name || '柳州市民').trim().slice(0, 24) || '柳州市民';
    const cleanNo = String(residentNo || '').trim().slice(0, 24);
    const cleanProp = String(propertyName || getPropertyDef(propId)?.name || propId).trim().slice(0, 28);
    const visitFlag = isVisiting ? '1' : '0';
    const sig = `${cleanName}|${cleanNo}|${cleanProp}|${visitFlag}`;
    plaqueFace.userData.plaqueState = {
      name: cleanName,
      residentNo: cleanNo,
      propertyName: cleanProp,
      isVisiting: Boolean(isVisiting),
    };
    if (sig === lastPlaqueSig) return;
    lastPlaqueSig = sig;
    const nextTex = createResidentPlaqueTexture({
      name: cleanName,
      residentNo: cleanNo,
      propertyName: cleanProp,
      isVisiting: Boolean(isVisiting),
    });
    if (plaqueCustomTex && !plaqueCustomTex.userData?.shared) {
      plaqueCustomTex.dispose();
    }
    plaqueCustomTex = nextTex;
    plaqueMat.map = nextTex;
    plaqueMat.emissiveMap = nextTex;
    plaqueMat.needsUpdate = true;
  }

  let currentTheme = 'native_oak';
  let appliedTheme = '';
  let nightFactor = 0;
  const _dayFill = new THREE.Color();
  const _nightFill = new THREE.Color();
  function syncThemeLighting() {
    const t = THEME_TINT_MAP[currentTheme] || THEME_TINT_MAP.native_oak;
    wallMat.color.setHex(t.wall);
    solidMat.color.setHex(t.solid);
    _dayFill.setHex(t.fillColorDay);
    _nightFill.setHex(t.fillColorNight);
    indoorFillUniforms.uIndoorFillColor.value.copy(_dayFill).lerp(_nightFill, nightFactor);
    indoorFillUniforms.uIndoorFillStrength.value = t.fillDay + (t.fillNight - t.fillDay) * nightFactor;
    lampMat.emissive.setHex(t.lampEmissive);
    lampMat.emissiveIntensity = 0.72 + 0.92 * nightFactor;
    if (artMat) artMat.emissiveIntensity = 0.36 + 0.44 * nightFactor;
    plaqueMat.emissiveIntensity = 0.52 + 0.36 * nightFactor;
    for (let i = 0; i < photoSlots.length; i++) {
      photoSlots[i].mat.emissiveIntensity = 0.36 + 0.44 * nightFactor;
    }
  }

  function setTheme(themeId) {
    const key = THEME_TINT_MAP[themeId] ? themeId : 'native_oak';
    group.userData.appliedTheme = key;
    if (key === appliedTheme) return;
    appliedTheme = key;
    currentTheme = key;
    syncThemeLighting();
  }

  function setTimeOfDay(nf) {
    const next = THREE.MathUtils.clamp(Number(nf) || 0, 0, 1);
    if (Math.abs(next - nightFactor) < 1e-4 && appliedTheme) return;
    nightFactor = next;
    syncThemeLighting();
  }

  function setSavedPhotos(photos = []) {
    const list = Array.isArray(photos) ? photos.filter((p) => p && typeof p.dataUrl === 'string') : [];
    for (let i = 0; i < photoSlots.length; i++) {
      const slot = photoSlots[i];
      const url = list[i]?.dataUrl || '';
      if (url === slot.lastUrl) continue;
      slot.lastUrl = url;
      if (!url) {
        if (slot.customTex) {
          slot.customTex.dispose();
          slot.customTex = null;
        }
        slot.mat.map = slot.defaultTex;
        slot.mat.emissiveMap = slot.defaultTex;
        slot.mat.needsUpdate = true;
        continue;
      }
      if (typeof Image === 'undefined') continue;
      const img = new Image();
      img.onload = () => {
        if (interiorDisposed) return;
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        if (slot.customTex) slot.customTex.dispose();
        slot.customTex = tex;
        slot.mat.map = tex;
        slot.mat.emissiveMap = tex;
        slot.mat.needsUpdate = true;
      };
      img.src = url;
    }
  }

  // 游艇露天按摩浴缸专属：发光温润碧蓝水面 + 20 颗动态冒泡/水汽粒子（0 动态光源，skipAnimeOutline & skipPlanarReflection）
  let jacuzziWaterMat = null;
  let jacuzziWaterMesh = null;
  let jacuzziFxMat = null;
  let jacuzziFxMesh = null;
  let jacuzziTime = 0;
  let jacuzziSurgeTimer = 0;
  const _jacDummy = new THREE.Object3D();
  const JACUZZI_FX_COUNT = 20;
  if (propId === 'fengqing_yacht_cabin') {
    const jx = 1.95;
    const jz = 2.38;
    jacuzziWaterMat = new THREE.MeshStandardMaterial({
      color: 0x4de6ee,
      emissive: new THREE.Color(0x1db8cc),
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.84,
    });
    const waterGeo = new THREE.CircleGeometry(0.685, 28);
    waterGeo.rotateX(-Math.PI * 0.5);
    jacuzziWaterMesh = new THREE.Mesh(waterGeo, jacuzziWaterMat);
    jacuzziWaterMesh.name = 'Residence_fengqing_yacht_cabin_JacuzziWater';
    jacuzziWaterMesh.position.set(jx, 0.655, jz);
    jacuzziWaterMesh.userData.obstacle = false; // collision-allow-passthrough: jacuzzi warm water surface
    jacuzziWaterMesh.userData.walkable = false;
    jacuzziWaterMesh.userData.skipAnimeOutline = true;
    jacuzziWaterMesh.userData.skipPlanarReflection = true;
    group.add(jacuzziWaterMesh);

    const fxGeo = getOrCreateCached(_interiorProtoCache, 'res_jacuzzi_fx_geo_v1', () =>
      markShared(new THREE.SphereGeometry(0.030, 6, 5))
    );
    jacuzziFxMat = new THREE.MeshBasicMaterial({
      color: 0xeaffff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    jacuzziFxMesh = new THREE.InstancedMesh(fxGeo, jacuzziFxMat, JACUZZI_FX_COUNT);
    jacuzziFxMesh.name = 'Residence_fengqing_yacht_cabin_JacuzziBubblesSteam';
    jacuzziFxMesh.castShadow = false;
    jacuzziFxMesh.receiveShadow = false;
    jacuzziFxMesh.userData.obstacle = false; // collision-allow-passthrough: jacuzzi bubble and steam vfx
    jacuzziFxMesh.userData.walkable = false;
    jacuzziFxMesh.userData.skipAnimeOutline = true;
    jacuzziFxMesh.userData.skipPlanarReflection = true;
    group.add(jacuzziFxMesh);
  }

  function updateAquariumFx(safeDt) {
    aqTime += safeDt;
    const minY = 0.72;
    const spanY = Math.max(0.42, curAqGlassTopY - 0.04 - minY);
    for (let i = 0; i < RES_BUBBLE_COUNT; i++) {
      const colSign = i % 2 === 0 ? -1 : 1;
      const frac = (aqTime * (0.28 + (i % 4) * 0.07) + i * 0.13) % 1;
      const bx = colSign * (aqSwimHalfX * 0.76) + Math.sin(aqTime * 2.2 + i * 1.7) * 0.035;
      const by = minY + frac * spanY;
      const bz = -0.08 + ((i % 3) - 1) * 0.04;
      const sc = 0.6 + Math.sin(frac * Math.PI) * 0.75;
      _resAqDummy.position.set(bx, by, bz);
      _resAqDummy.rotation.set(0, 0, 0);
      _resAqDummy.scale.setScalar(sc);
      _resAqDummy.updateMatrix();
      aqBubblesMesh.setMatrixAt(i, _resAqDummy.matrix);
    }
    aqBubblesMesh.instanceMatrix.needsUpdate = true;

    if (aqActivePelletCount > 0) {
      let alive = 0;
      const pelletSurfY = curAqGlassTopY - 0.042;
      for (let i = 0; i < RES_MAX_PELLETS; i++) {
        const p = aqFoodPellets[i];
        if (!p.active) {
          _resAqDummy.position.set(0, -10, 0);
          _resAqDummy.scale.setScalar(0.0001);
          _resAqDummy.updateMatrix();
          aqPelletsMesh.setMatrixAt(i, _resAqDummy.matrix);
          continue;
        }
        p.age += safeDt;
        if (p.age >= p.life) {
          p.active = false;
          _resAqDummy.position.set(0, -10, 0);
          _resAqDummy.scale.setScalar(0.0001);
          _resAqDummy.updateMatrix();
          aqPelletsMesh.setMatrixAt(i, _resAqDummy.matrix);
          continue;
        }
        alive++;
        if (p.age < p.sinkDelay) {
          p.y = pelletSurfY + Math.sin(aqTime * 5.0 + p.driftPhase) * 0.008;
        } else {
          p.y = Math.max(0.75, p.y - safeDt * 0.048);
          p.x = THREE.MathUtils.clamp(p.x + Math.sin(aqTime * 1.8 + p.driftPhase) * safeDt * 0.022, -aqSwimHalfX, aqSwimHalfX);
        }
        const fadeOut = p.age > p.life - 0.6 ? Math.max(0.05, (p.life - p.age) / 0.6) : 1;
        _resAqDummy.position.set(p.x, p.y, p.z);
        _resAqDummy.rotation.set(0, aqTime * 2 + i, 0);
        _resAqDummy.scale.setScalar(fadeOut);
        _resAqDummy.updateMatrix();
        aqPelletsMesh.setMatrixAt(i, _resAqDummy.matrix);
      }
      aqActivePelletCount = alive;
      aqPelletsMesh.visible = alive > 0;
      aqPelletsMesh.instanceMatrix.needsUpdate = true;
    }

    const fishCount = activeFishAgents.length;
    for (let i = 0; i < fishCount; i++) {
      const ag = activeFishAgents[i];
      const isBottom = ag.artType === 'snail';
      let chasePellet = null;
      if (aqActivePelletCount > 0 && !isBottom && ag.resolved.rarity !== 'curio') {
        let bestDistSq = Infinity;
        for (let pi = 0; pi < RES_MAX_PELLETS; pi++) {
          const p = aqFoodPellets[pi];
          if (!p.active) continue;
          const dx = p.x - ag.pos.x;
          const dy = p.y - ag.pos.y;
          const dz = p.z - ag.pos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            chasePellet = p;
          }
        }
        if (chasePellet && bestDistSq < 0.008) {
          chasePellet.active = false;
          ag.excitement = 1.0;
          ag.retargetTimer = 0;
          chasePellet = null;
        }
      }

      swimStep(activeFishAgents, i, safeDt, chasePellet, aqSwimHalfX, 0.80, aqSwimMaxY);

      // 鱼头沿着速度的切线转向，保留转弯时的自然倾斜。
      const horizSpeed = Math.hypot(ag.vel.x, ag.vel.z);
      const targetYaw = horizSpeed > 0.008 ? Math.atan2(-ag.vel.z, ag.vel.x) : ag.yaw;
      const yawDiff = shortestAngleDiffRad(ag.yaw, targetYaw);
      ag.yaw += yawDiff * Math.min(1, safeDt * (chasePellet ? 7.5 : 4.2));
      const targetPitch = isBottom
        ? 0
        : THREE.MathUtils.clamp(Math.atan2(ag.vel.y, Math.max(0.06, horizSpeed)), -0.30, 0.32);
      ag.pitch += (targetPitch - ag.pitch) * Math.min(1, safeDt * 5.0);
      const targetRoll = isBottom ? 0 : THREE.MathUtils.clamp(-yawDiff * 0.30, -0.22, 0.22);
      ag.roll += (targetRoll - ag.roll) * Math.min(1, safeDt * 4.5);

      ag.actor.group.position.copy(ag.pos);
      if (ag.resolved.rarity === 'curio') {
        ag.actor.group.rotation.set(0, Math.sin(aqTime * 0.9 + i) * 0.35, 0);
      } else {
        ag.actor.group.rotation.set(ag.roll, ag.yaw, ag.pitch);
      }
      const normSwim = THREE.MathUtils.clamp(ag.vel.length() / Math.max(0.05, ag.cruiseSpeed), 0.45, 2.2);
      ag.actor.update(safeDt, { swimSpeed: normSwim, excited: ag.excitement, flop: 0 });
    }
  }

  function updateInteriorFx(dt) {
    if (!group.visible) return;
    const safeDt = Math.min(0.08, Math.max(0.001, Number(dt) || 0.016));

    // 1) 生态水族箱活体鱼群与气泡/投喂动画（0 每帧分配）
    updateAquariumFx(safeDt);

    // 2) 黑胶唱片机旋转与唱臂律动
    if (decorItemGroups.decor_vinyl_player?.visible) {
      if (vinylPlaying && vinylDiscMesh) {
        vinylDiscMesh.rotation.y -= safeDt * 1.95;
        vinylPhase += safeDt * 3.2;
      }
      const targetArm = vinylPlaying ? 0.36 + Math.sin(vinylPhase) * 0.015 : 0.0;
      vinylTonearmAngle += (targetArm - vinylTonearmAngle) * Math.min(1, safeDt * 6);
      if (vinylTonearmPivot) vinylTonearmPivot.rotation.y = vinylTonearmAngle;
    }

    // 3) 游艇露天按摩浴缸水面与水汽泡泡
    if (!jacuzziFxMesh) return;
    jacuzziTime += safeDt;
    if (jacuzziSurgeTimer > 0) {
      jacuzziSurgeTimer = Math.max(0, jacuzziSurgeTimer - safeDt);
    }
    const boost = jacuzziSurgeTimer > 0 ? 1.0 : 0.0;
    const jx = 1.95;
    const jz = 2.38;
    if (jacuzziWaterMat && jacuzziWaterMesh) {
      jacuzziWaterMat.emissiveIntensity = 0.42 + boost * 0.24 + Math.sin(jacuzziTime * 2.6) * 0.08;
      jacuzziWaterMesh.position.y = 0.655 + Math.sin(jacuzziTime * 3.1) * 0.004;
    }
    jacuzziFxMat.opacity = 0.42 + boost * 0.24;
    for (let i = 0; i < JACUZZI_FX_COUNT; i++) {
      const isSteam = i >= 12;
      const ang = i * 1.618 * Math.PI * 2 + jacuzziTime * (isSteam ? 0.35 : 0.9);
      const rad = (isSteam ? 0.14 + (i % 4) * 0.11 : 0.18 + (i % 5) * 0.095);
      const rate = (isSteam ? 0.34 : 0.68) * (1 + boost * 0.55);
      const frac = (jacuzziTime * rate + i * 0.17) % 1;
      const bx = jx + Math.cos(ang) * rad + (isSteam ? Math.sin(jacuzziTime * 2.0 + i) * 0.04 : 0);
      const bz = jz + Math.sin(ang) * rad + (isSteam ? Math.cos(jacuzziTime * 1.8 + i) * 0.04 : 0);
      const by = isSteam
        ? 0.68 + frac * (0.48 + boost * 0.24)
        : 0.645 + Math.sin(frac * Math.PI) * (0.055 + boost * 0.04);
      const sc = isSteam
        ? (0.75 + Math.sin(frac * Math.PI) * (1.25 + boost * 0.65)) * (1 - frac * 0.25)
        : (0.45 + Math.sin(frac * Math.PI) * (0.75 + boost * 0.45));
      _jacDummy.position.set(bx, by, bz);
      _jacDummy.rotation.set(0, jacuzziTime + i, 0);
      _jacDummy.scale.setScalar(Math.max(0.05, sc));
      _jacDummy.updateMatrix();
      jacuzziFxMesh.setMatrixAt(i, _jacDummy.matrix);
    }
    jacuzziFxMesh.instanceMatrix.needsUpdate = true;
  }

  function triggerJacuzziSurge(durationSec = 20) {
    jacuzziSurgeTimer = Math.max(jacuzziSurgeTimer, Number(durationSec) || 20);
    if (group.visible) updateInteriorFx(0.016);
  }

  function flushDeferredShowcaseRebuilds() {
    if (carWallDirty && furnitureGroups.furn_car_model_wall?.visible) {
      carWallDirty = false;
      rebuildCarWallModels();
    }
    if (trophyDirty && furnitureGroups.furn_trophy_cabinet?.visible) {
      trophyDirty = false;
      rebuildTrophyCabinetItems();
    }
    if (aquariumFishDirty) {
      rebuildAquariumFishActors();
    }
  }

  function dispose() {
    if (interiorDisposed) return;
    interiorDisposed = true;
    dropRestSpots(group);
    dropRestSpots(furnitureGroups.furn_beanbag);
    clearActiveFishAgents();
    if (carWallModelsMesh) {
      carWallModelsMesh.geometry?.dispose?.();
      carWallModelsMesh = null;
    }
    if (trophyItemsMesh) {
      trophyItemsMesh.geometry?.dispose?.();
      trophyItemsMesh = null;
    }
    if (plaqueCustomTex && !plaqueCustomTex.userData?.shared) {
      plaqueCustomTex.dispose();
      plaqueCustomTex = null;
    }
    aqBubblesMesh.dispose();
    aqPelletsMesh.dispose();
    for (const m of ownedMaterialsToDispose) m.dispose();
    ownedMaterialsToDispose.length = 0;
    for (const s of photoSlots) {
      if (s.customTex) {
        s.customTex.dispose();
        s.customTex = null;
      }
      s.mat.dispose();
    }
    if (artMat) artMat.dispose();
    if (extraFloorMat) extraFloorMat.dispose();
    if (jacuzziWaterMat) jacuzziWaterMat.dispose();
    if (jacuzziFxMat) jacuzziFxMat.dispose();
    if (jacuzziFxMesh) jacuzziFxMesh.dispose();
    wallMat.dispose();
    solidMat.dispose();
    lampMat.dispose();
    glassMat.dispose();
    floorMat.dispose();
    safeDisposeInstance(group, { removeFromParent: true });
    _activeInteriorCount = Math.max(0, _activeInteriorCount - 1);
    pruneUnusedRealEstateCaches();
  }

  return {
    id: propId,
    zoneId: spec.zoneId,
    group,
    roomBounds,
    entrySpawnPos,
    entrySpawnYaw,
    exitInteractPos,
    viewInteractPos,
    loftViewInteractPos,
    guestbookInteractPos,
    aquariumPos,
    aquariumInteractPos,
    fridgeInteractPos,
    vinylInteractPos,
    furnitureAnchors,
    lookTarget: spec.lookTarget,
    setVisible(on) {
      group.visible = Boolean(on);
      if (group.visible) {
        flushDeferredShowcaseRebuilds();
        updateInteriorFx(0.016);
      }
    },
    setTheme,
    setTimeOfDay,
    setSavedPhotos,
    setAquariumTier,
    getAquariumCapacity: () => maxAquariumFish,
    syncAquariumFish,
    getAquariumFish,
    getAquariumActor: (i) => activeFishAgents[i]?.actor.group || null,
    feedAquariumFish,
    cycleAquariumLight,
    getAquariumLightPreset,
    getAquariumViewCamera,
    setOwnedFurniture,
    setOwnedVehicles,
    setTrophyStats,
    setOwnedDecor,
    hasOwnedDecor,
    setVinylPlaying,
    isVinylPlaying: () => vinylPlaying,
    setResidentPlaque,
    update: updateInteriorFx,
    triggerJacuzziSurge,
    dispose,
  };
}

// =========================================================================
// 面向 LiveStudioViewport 的 5 大房产剖面 3D 微缩建筑沙盘工厂
// =========================================================================

function getDioramaPrototypeGeos(propId) {
  return getOrCreateCached(_dioramaProtoCache, `diorama_${propId}_v1`, () => {
    const entries = [];
    const wall = (x, y, z, w, h, d, col, rot = null) => pushBox(entries, 'wall', w, h, d, x, y, z, col, rot);
    const solid = (x, y, z, w, h, d, col, rot = null) => pushBox(entries, 'solid', w, h, d, x, y, z, col, rot);
    const cush = (x, y, z, w, h, d, r, col, rot = null) => pushCushion(entries, 'solid', w, h, d, r, x, y, z, col, rot);
    const cyl = (x, y, z, rt, rb, h, segs, col, rot = null) => pushCyl(entries, 'solid', rt, rb, h, segs, x, y, z, col, rot);
    const glow = (x, y, z, w, h, d, col, rot = null) => pushBox(entries, 'glow', w, h, d, x, y, z, col, rot);
    const glass = (x, y, z, w, h, d, col, rot = null) => pushBox(entries, 'glass', w, h, d, x, y, z, col, rot);

    if (propId === 'apt_1802') {
      // 1802 江景公寓剖面沙盘：原木地板 + 卧室隔断 + 24 槽整墙荧光蓝生态鱼缸 + 沙发茶几 + 江景落地窗
      solid(0, 0.04, 0, 1.56, 0.08, 1.18, 0x262d38); // 展台建筑底座
      wall(0, 0.36, -0.53, 1.48, 0.56, 0.06, 0xf2ead9); // 北实墙
      wall(-0.71, 0.36, 0, 0.06, 0.56, 1.12, 0xf2ead9); // 西实墙
      wall(-0.18, 0.34, -0.18, 0.045, 0.52, 0.68, 0xeae0cc); // 卧室隔墙
      // 卧室床榻与枕头
      solid(-0.46, 0.13, 0.14, 0.36, 0.08, 0.44, 0x754f3c);
      cush(-0.46, 0.19, 0.14, 0.34, 0.07, 0.42, 0.025, 0xf5efe0);
      cush(-0.46, 0.24, -0.01, 0.28, 0.05, 0.10, 0.02, 0xc68063);
      // 1802 整墙生态鱼缸（发光冰蓝水体 + 3 条金鱼剪影）
      solid(0.28, 0.24, -0.44, 0.72, 0.30, 0.12, 0x1e2834);
      glow(0.28, 0.28, -0.42, 0.66, 0.20, 0.06, 0x38d9e8);
      for (const [fx, fy] of [
        [0.12, 0.30],
        [0.30, 0.26],
        [0.46, 0.31],
      ]) {
        solid(fx, fy, -0.38, 0.06, 0.025, 0.02, 0xf59e0b);
      }
      // 客厅地毯 + 绿色布艺沙发 + 圆形茶几 + 绿植
      solid(0.26, 0.09, 0.12, 0.74, 0.016, 0.56, 0xdfd0b4);
      cush(0.24, 0.15, -0.06, 0.52, 0.10, 0.18, 0.03, 0x89a38c);
      cush(0.24, 0.23, -0.13, 0.52, 0.12, 0.06, 0.025, 0x6f8b76);
      cyl(0.24, 0.13, 0.18, 0.12, 0.11, 0.06, 12, 0xb8865c);
      cyl(0.60, 0.14, 0.36, 0.055, 0.042, 0.11, 10, 0xc68063);
      cyl(0.60, 0.26, 0.36, 0.09, 0.03, 0.14, 7, 0x3b7a62);
      // 南侧 1802 江景落地窗框 + 青柠高光檐口
      solid(0, 0.13, 0.53, 1.48, 0.09, 0.06, 0xc2ab8e);
      for (const sx of [-0.68, -0.18, 0.32, 0.68]) {
        solid(sx, 0.37, 0.53, 0.028, 0.48, 0.035, 0x3b444d);
      }
      glass(0, 0.37, 0.53, 1.38, 0.44, 0.015, 0xd8f1fb);
      glow(0.28, 0.60, -0.49, 1.36, 0.022, 0.025, 0xccf73a);
    } else if (propId === 'qingyun_studio') {
      // 青云骑楼 Studio 剖面沙盘：红砖底座 + 三连红砖拱窗骑楼 + 复古红灯笼 + 墨绿吧台 + 棕色皮沙发 + 阳台铁栏
      const brick = 0xb55740;
      const sage = 0x2d6253;
      solid(0, 0.04, 0, 1.50, 0.08, 1.16, 0x5c372a);
      wall(0, 0.36, -0.52, 1.44, 0.56, 0.06, 0xf3ebdb);
      wall(0, 0.20, -0.48, 1.40, 0.24, 0.03, brick);
      wall(-0.69, 0.36, 0, 0.06, 0.56, 1.08, 0xf3ebdb);
      // 标志性红砖三连骑楼柱 + 拱眉 + 3 盏红灯笼
      wall(0, 0.58, 0.50, 1.44, 0.12, 0.08, brick);
      for (const px of [-0.68, -0.22, 0.22, 0.68]) {
        wall(px, 0.34, 0.50, 0.08, 0.52, 0.08, brick);
      }
      for (const lx of [-0.45, 0, 0.45]) {
        glow(lx, 0.48, 0.54, 0.075, 0.085, 0.075, 0xff4d42);
      }
      // 锻铁前栏杆
      solid(0, 0.24, 0.50, 1.38, 0.02, 0.025, 0x262d35);
      for (let i = -6; i <= 6; i++) {
        solid(i * 0.10, 0.16, 0.50, 0.012, 0.16, 0.012, 0x262d35);
      }
      // 复古墨绿咖啡吧台 + 皮沙发 + 黑胶柜 + 花砖玄关
      solid(-0.34, 0.17, -0.34, 0.54, 0.18, 0.18, sage);
      solid(-0.34, 0.27, -0.34, 0.56, 0.025, 0.20, 0xf8f2e4);
      cush(-0.38, 0.16, 0.14, 0.22, 0.12, 0.46, 0.035, 0xc98a5b);
      cyl(-0.10, 0.14, 0.14, 0.10, 0.10, 0.06, 12, 0x9b6d47);
      solid(0.56, 0.20, 0.16, 0.14, 0.24, 0.40, 0x5c3c27);
      solid(0.42, 0.09, -0.30, 0.42, 0.015, 0.34, 0x2d6253); // 花砖玄关色块
      glow(0, 0.56, -0.46, 1.24, 0.02, 0.02, 0xffe0a4);
    } else if (propId === 'yaobu_duplex') {
      // 窑埠古镇双层复式剖面沙盘：双层挑空 + 飞檐翘角屋顶 + 折返木楼梯 + 阁楼栏杆 + 功夫茶台 + 3 盏宫灯
      const timber = 0x5c3926;
      const slate = 0x2b3440;
      const gold = 0xdcb464;
      solid(0, 0.04, 0, 1.54, 0.08, 1.20, 0x3b281d);
      wall(0, 0.46, -0.54, 1.48, 0.76, 0.06, 0xf3ecdc);
      wall(-0.71, 0.46, 0, 0.06, 0.76, 1.12, 0xf3ecdc);
      // 窑埠标志性深青瓦飞檐翘角屋面（位于北墙与西墙顶部）
      solid(0, 0.88, -0.34, 1.66, 0.08, 0.58, slate, [0.22, 0, 0]);
      solid(0, 0.94, -0.56, 1.72, 0.045, 0.08, gold); // 鎏金脊线
      solid(-0.84, 0.90, -0.34, 0.16, 0.05, 0.56, slate, [0.22, 0, -0.28]); // 飞檐翘角
      solid(0.84, 0.90, -0.34, 0.16, 0.05, 0.56, slate, [0.22, 0, 0.28]);
      // 二层挑空阁楼板 + 木栏杆 + 折返楼梯
      wall(0, 0.48, -0.32, 1.40, 0.045, 0.44, timber);
      solid(0, 0.60, -0.11, 1.38, 0.025, 0.025, timber);
      for (let i = -6; i <= 6; i++) {
        solid(i * 0.10, 0.54, -0.11, 0.015, 0.12, 0.015, gold);
      }
      for (let s = 0; s < 6; s++) {
        solid(-0.56, 0.13 + s * 0.06, 0.18 - s * 0.08, 0.20, 0.05, 0.08, 0x996d49);
      }
      // 中央实木茶案 + 蒲团 + 罗汉床 + 3 盏发光宫灯
      solid(0.10, 0.14, 0.10, 0.48, 0.08, 0.26, timber);
      cush(0.10, 0.12, 0.36, 0.58, 0.10, 0.20, 0.03, 0xebe2ce);
      for (const lx of [-0.28, 0.10, 0.48]) {
        glow(lx, 0.64, 0.12, 0.08, 0.11, 0.08, 0xffdf94);
      }
      // 东侧观景木柱与护栏
      for (const sz of [-0.46, 0.02, 0.48]) {
        wall(0.68, 0.42, sz, 0.06, 0.68, 0.06, timber);
      }
      solid(0.68, 0.24, 0, 0.03, 0.03, 1.02, timber);
    } else if (propId === 'diwang_72f') {
      // 地王 72F 云端大平层剖面沙盘：黑金云端底座 + 鱼肚白地台 + 270° 极窄钛黑幕墙 + U 型云朵沙发 + 鸡尾酒岛台 + 望远镜 + 双环吊灯
      const titanium = 0x1b202b;
      const brass = 0xd9b563;
      const ivory = 0xf7f3eb;
      const lime = 0xccf73a;
      solid(0, 0.06, 0, 1.62, 0.12, 1.24, titanium);
      glow(0, 0.125, 0.61, 1.56, 0.02, 0.02, lime); // 云端青柠天际灯带
      wall(0, 0.42, -0.56, 1.54, 0.60, 0.06, 0xf2eee6);
      // 270° 幕墙钛黑立柱与上框
      wall(0, 0.70, 0.56, 1.54, 0.05, 0.05, titanium);
      for (const sx of [-0.74, -0.25, 0.25, 0.74]) {
        wall(sx, 0.42, 0.56, 0.035, 0.58, 0.035, titanium);
      }
      wall(-0.74, 0.70, 0, 0.05, 0.05, 1.14, titanium);
      wall(0.74, 0.70, 0, 0.05, 0.05, 1.14, titanium);
      glass(0, 0.42, 0.56, 1.46, 0.52, 0.015, 0xdff1fc);
      glass(0.74, 0.42, 0, 0.015, 0.52, 1.08, 0xdff1fc);
      // U 型云朵沙发 + 大理石茶几
      cush(-0.04, 0.19, 0.02, 0.68, 0.11, 0.18, 0.035, ivory);
      cush(-0.30, 0.19, 0.22, 0.18, 0.11, 0.26, 0.035, ivory);
      cush(0.22, 0.19, 0.22, 0.18, 0.11, 0.26, 0.035, ivory);
      solid(-0.04, 0.17, 0.24, 0.28, 0.07, 0.18, 0x262e3a);
      // 西北瀑布大理石鸡尾酒岛台 + 3 把翠绿高脚凳 + 背光酒墙
      solid(-0.42, 0.22, -0.26, 0.46, 0.16, 0.16, ivory);
      for (const dx of [-0.14, 0, 0.14]) {
        cyl(-0.42 + dx, 0.19, -0.12, 0.035, 0.035, 0.12, 8, 0x1e6b5c);
      }
      solid(-0.42, 0.34, -0.48, 0.52, 0.42, 0.08, titanium);
      glow(-0.42, 0.38, -0.43, 0.46, 0.03, 0.02, 0xffe09c);
      // 东南角黄铜望远镜 + 黄金超跑展台
      cyl(0.46, 0.24, 0.38, 0.018, 0.022, 0.24, 8, brass);
      cyl(0.46, 0.36, 0.38, 0.026, 0.02, 0.18, 8, brass, [Math.PI * 0.44, 0.2, 0]);
      solid(0.54, 0.20, 0.08, 0.22, 0.16, 0.16, titanium);
      solid(0.54, 0.30, 0.08, 0.14, 0.05, 0.07, brass);
      // 悬浮双环流金吊灯
      pushTorus(entries, 'glow', 0.22, 0.014, 6, 20, -0.04, 0.60, 0.18, 0xffe6b0, [Math.PI * 0.5, 0, 0]);
      pushTorus(entries, 'glow', 0.13, 0.012, 6, 16, -0.04, 0.54, 0.18, 0xfff2d2, [Math.PI * 0.5, 0.1, 0]);
    } else {
      // 风情港泊岸游艇舱剖面沙盘：翡翠柳江波浪底座 + 流线白蓝游艇船体 + 剖面弧顶沙龙 + 黄铜舷窗 + 露天双藤编躺椅
      const hullWhite = 0xf6f8fc;
      const navy = 0x162b46;
      const teak = 0xa87544;
      const brass = 0xdcb864;
      const cyan = 0x38bdf8;
      // 柳江碧波水上底座
      glass(0, 0.04, 0, 1.72, 0.08, 1.24, 0x2db8c8);
      glow(0, 0.085, 0, 1.56, 0.014, 1.06, cyan);
      // 流线双层船体（左尖艇艏、右宽敞露天尾甲板）
      solid(0.06, 0.15, 0, 1.38, 0.16, 0.88, navy);
      cush(-0.62, 0.16, 0, 0.36, 0.15, 0.64, 0.07, hullWhite); // 游艇流线船艏
      solid(0.06, 0.24, 0, 1.34, 0.03, 0.84, teak); // 柚木大甲板
      // 船舷两侧黄铜圆形舷窗
      for (const px of [-0.36, -0.06, 0.24]) {
        pushTorus(entries, 'solid', 0.042, 0.010, 6, 12, px, 0.16, 0.445, brass);
      }
      // 前半段剖面弧形游艇沙龙（仅保留北壁与部分流线飞桥顶，南侧敞开露出内部真皮沙发与驾驶台！）
      wall(-0.22, 0.44, -0.38, 0.78, 0.38, 0.06, hullWhite);
      wall(-0.22, 0.64, -0.10, 0.84, 0.055, 0.64, hullWhite);
      glow(-0.22, 0.61, 0.20, 0.78, 0.022, 0.025, cyan);
      // 沙龙内奶油真皮沙发 + 驾驶台
      cush(-0.34, 0.31, -0.18, 0.42, 0.10, 0.18, 0.03, 0xf6f0e2);
      solid(0.02, 0.34, -0.22, 0.20, 0.16, 0.16, navy);
      // 船尾露天甲板双藤编日光躺椅 + 香槟桶 + 船尾不锈钢栏杆
      for (const lz of [-0.22, 0.22]) {
        solid(0.44, 0.28, lz, 0.32, 0.05, 0.18, 0xc9a374);
        cush(0.44, 0.32, lz, 0.28, 0.04, 0.16, 0.015, 0xf6f0e2);
      }
      cyl(0.44, 0.32, 0, 0.032, 0.024, 0.08, 8, brass); // 露天香槟冰桶
      solid(0.72, 0.36, 0, 0.02, 0.02, 0.82, 0xdbe3ed);
      glow(0.72, 0.26, 0, 0.02, 0.02, 0.80, 0xccf73a);
    }

    const merged = buildMergedByMaterial(entries);
    for (const g of merged.values()) markShared(g);
    return merged;
  });
}

/**
 * 构建 5 大房产的 3D 剖面微缩沙盘模型（供 LiveStudioViewport 实时 360° 交互预览与主题实时换装）
 *
 * @param {string} propertyId - apt_1802 | qingyun_studio | yaobu_duplex | diwang_72f | fengqing_yacht_cabin
 * @param {object} [opts]
 * @param {string} [opts.themeId='native_oak']
 * @returns {{ group: THREE.Group, propertyId: string, setTheme: (tid: string) => void, update: (dt: number) => void, dispose: () => void }}
 */
export function createPropertyPreviewModel(propertyId = 'apt_1802', { themeId = 'native_oak' } = {}) {
  const pid = RESIDENCE_WORLD_SPECS[propertyId] ? propertyId : 'apt_1802';
  _activeDioramaCount++;
  let modelDisposed = false;
  const geos = getDioramaPrototypeGeos(pid);

  const root = new THREE.Group();
  root.name = `PropertyDiorama_${pid}`;
  const pivot = new THREE.Group();
  pivot.name = `PropertyDioramaPivot_${pid}`;
  root.add(pivot);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    side: THREE.DoubleSide,
    emissive: 0x2d241b,
    emissiveIntensity: 0.16,
  });
  const solidMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
    emissive: 0x241d15,
    emissiveIntensity: 0.12,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdff4fc,
    vertexColors: true,
    transparent: true,
    opacity: 0.34,
    roughness: 0.12,
    metalness: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  if (geos.has('wall')) {
    const m = new THREE.Mesh(geos.get('wall'), wallMat);
    m.userData.obstacle = false; // collision-allow-passthrough: studio diorama preview
    pivot.add(m);
  }
  if (geos.has('solid')) {
    const m = new THREE.Mesh(geos.get('solid'), solidMat);
    m.userData.obstacle = false; // collision-allow-passthrough: studio diorama preview
    pivot.add(m);
  }
  if (geos.has('glow')) {
    const m = new THREE.Mesh(geos.get('glow'), glowMat);
    m.userData.obstacle = false; // collision-allow-passthrough: studio diorama preview
    m.userData.skipAnimeOutline = true;
    pivot.add(m);
  }
  if (geos.has('glass')) {
    const m = new THREE.Mesh(geos.get('glass'), glassMat);
    m.userData.obstacle = false; // collision-allow-passthrough: studio diorama preview
    m.userData.skipAnimeOutline = true;
    pivot.add(m);
  }

  // 沙盘内置高精度木质/大理石地板片（响应主题色）
  const floorStyle =
    pid === 'diwang_72f'
      ? 'diwang_calacatta'
      : pid === 'yaobu_duplex'
        ? 'yaobu_timber'
        : pid === 'fengqing_yacht_cabin'
          ? 'yacht_teak'
          : 'qingyun_oak';
  const floorTex = makeFloorTexture(floorStyle);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: 0xffffff,
    roughness: pid === 'diwang_72f' ? 0.35 : 0.72,
    emissive: 0x3a2e22,
    emissiveIntensity: 0.10,
  });
  if (pid !== 'fengqing_yacht_cabin') {
    const fw = pid === 'diwang_72f' ? 1.52 : 1.44;
    const fd = pid === 'diwang_72f' ? 1.14 : 1.08;
    const fy = pid === 'diwang_72f' ? 0.125 : 0.084;
    const floorGeo = getOrCreateCached(_dioramaProtoCache, `diorama_floor_${pid}_v1`, () => {
      const g = new THREE.PlaneGeometry(fw, fd);
      g.rotateX(-Math.PI * 0.5);
      return markShared(g);
    });
    const floorM = new THREE.Mesh(floorGeo, floorMat);
    floorM.position.y = fy;
    floorM.userData.obstacle = false; // collision-allow-passthrough: studio diorama preview
    pivot.add(floorM);
  }

  let currentThemeId = 'native_oak';
  function setTheme(nextThemeId) {
    const key = THEME_TINT_MAP[nextThemeId] ? nextThemeId : 'native_oak';
    currentThemeId = key;
    const t = THEME_TINT_MAP[key];
    wallMat.color.setHex(t.wall);
    wallMat.emissive.setHex(t.fillColorDay);
    wallMat.emissiveIntensity = 0.14;
    solidMat.color.setHex(t.solid);
    solidMat.emissive.setHex(t.fillColorDay);
    solidMat.emissiveIntensity = 0.10;
    floorMat.color.setHex(t.wall);
    floorMat.emissive.setHex(t.fillColorDay);
    floorMat.emissiveIntensity = 0.12;
  }
  setTheme(themeId);

  let animTime = 0;
  function update(dt) {
    animTime += Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
    if (pid === 'fengqing_yacht_cabin') {
      // 游艇沙盘轻微水波摇曳
      pivot.position.y = Math.sin(animTime * 1.9) * 0.012;
      pivot.rotation.z = Math.sin(animTime * 1.35) * 0.014;
    } else if (pid === 'diwang_72f') {
      // 云端 72F 轻盈悬浮感
      pivot.position.y = Math.sin(animTime * 1.4) * 0.008;
    }
  }

  function dispose() {
    if (modelDisposed) return;
    modelDisposed = true;
    wallMat.dispose();
    solidMat.dispose();
    glowMat.dispose();
    glassMat.dispose();
    floorMat.dispose();
    if (root.parent) root.parent.remove(root);
    _activeDioramaCount = Math.max(0, _activeDioramaCount - 1);
    pruneUnusedRealEstateCaches();
  }

  return {
    group: root,
    propertyId: pid,
    get themeId() {
      return currentThemeId;
    },
    setTheme,
    update,
    dispose,
  };
}

function createEntryBeaconMesh(x, y, z, accentHex = 0xccf73a) {
  const ringGeo = getOrCreateCached(_beaconGeoCache, 'ring_v1', () => {
    const g = new THREE.RingGeometry(0.62, 0.86, 24);
    g.rotateX(-Math.PI * 0.5);
    return markShared(g);
  });
  const colGeo = getOrCreateCached(_beaconGeoCache, 'halo_v1', () => {
    const g = new THREE.CylinderGeometry(0.68, 0.78, 0.45, 20, 1, true);
    return markShared(g);
  });

  const grp = new THREE.Group();
  grp.name = 'ResidenceEntryBeacon';
  grp.position.set(x, y + 0.04, z);
  grp.userData.obstacle = false; // collision-allow-passthrough: residence entry beacon
  grp.userData.walkable = false;

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.userData.obstacle = false; // collision-allow-passthrough: residence entry beacon
  ringMesh.userData.walkable = false;
  ringMesh.userData.skipAnimeOutline = true;
  grp.add(ringMesh);

  const haloMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(colGeo, haloMat);
  haloMesh.position.y = 0.24;
  haloMesh.userData.obstacle = false; // collision-allow-passthrough: residence entry beacon
  haloMesh.userData.walkable = false;
  haloMesh.userData.skipAnimeOutline = true;
  grp.add(haloMesh);

  return { group: grp, ringMesh, haloMesh, ringMat, haloMat };
}

function readLocalGuestbook() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_GUESTBOOK_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeLocalGuestbook(map) {
  try {
    localStorage.setItem(LOCAL_GUESTBOOK_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/**
 * 创建全城 5 大房产与好友串门派对管理器
 */
export function createRealEstateSystem({
  scene = null,
  engine = null,
  mapCtx = null,
  player = null,
  indoorManager = null,
  playerApartment = null,
  progressStore = null,
  authClient = null,
  multiplayer = null,
  worldClock = null,
  remotePlayers = null,
  sound = null,
  onToast = null,
  onOpenRealEstateModal = null,
  onOpenAquariumView = null,
  onTriggerChampionFridge = null,
  onToggleVinyl = null,
} = {}) {
  const hostScene = scene || engine?.scene || null;
  const rootGroup = new THREE.Group();
  rootGroup.name = 'RealEstateSystemRoot';
  rootGroup.userData.isDynamicOutlineRoot = true;
  if (hostScene) hostScene.add(rootGroup);

  const interiors = new Map(); // propId -> built interior (4 new landmark residences)
  const beacons = [];
  const listeners = new Set();

  let currentPropertyId = '';
  let visitingSession = null; // { hostUserId, hostNick, propertyId, propertyName, visitToken }
  let visitTokenSeq = 0;
  let isTransitioningVisit = false;
  let partyState = {
    open: false,
    propertyId: 'apt_1802',
    title: '欢迎来做客打卡！',
    maxGuests: MAX_PARTY_GUESTS,
    guests: [],
  };
  let activeHomeBuff = {
    id: '',
    speedMult: 1,
    luckMult: 1,
    expiresAt: 0,
    label: '',
  };
  const furnitureCooldowns = new Map();
  let qingyunVinylPlaying = false;
  let disposed = false;

  function resolveLocalUserId() {
    const authUid = authClient?.getUser?.()?.id;
    if (authUid) return String(authUid).trim();
    const prof = progressStore?.getProfile?.();
    if (prof?.userId) return String(prof.userId).trim();
    return 'self';
  }

  function resolveZonePropertyId(zoneId = '') {
    const zid = String(zoneId || '').trim();
    if (!zid) return '';
    if (zid === 'player-apartment') return 'apt_1802';
    for (const [pid, spec] of Object.entries(RESIDENCE_WORLD_SPECS)) {
      if (spec && spec.zoneId === zid) return pid;
    }
    return '';
  }

  function getActiveHomeKey() {
    const pid = currentPropertyId || resolveZonePropertyId(indoorManager?.getCurrentZone?.()?.id || '');
    if (!pid) return '';
    if (visitingSession) {
      const hostUid = String(visitingSession.hostUserId || 'host').trim() || 'host';
      const vpid = String(visitingSession.propertyId || pid).trim();
      return `${hostUid}:${vpid}`;
    }
    return `${resolveLocalUserId()}:${pid}`;
  }

  function getPrimaryPropertyId() {
    const raw = String(progressStore?.getPropertiesState?.()?.primaryId || 'apt_1802').trim();
    return RESIDENCE_WORLD_SPECS[raw] ? raw : 'apt_1802';
  }

  function getPrimaryPropertyDef() {
    return getPropertyDef(getPrimaryPropertyId());
  }

  function getActivePropertyId() {
    return currentPropertyId || '';
  }

  function getResidenceTransitionMeta(propertyId = '') {
    const raw = String(propertyId || '').trim() || getPrimaryPropertyId() || 'apt_1802';
    const pid = RESIDENCE_TRANSITION_META[raw] ? raw : 'apt_1802';
    const base = RESIDENCE_TRANSITION_META[pid] || RESIDENCE_TRANSITION_META.apt_1802;
    const def = getPropertyDef(pid);
    return {
      ...base,
      propertyId: pid,
      name: def?.name || base.name,
      shortLabel: def?.shortLabel || base.shortLabel,
    };
  }

  function getLocalOwnerIdentity() {
    const prof = progressStore?.getProfile?.() || {};
    const user = authClient?.getUser?.() || null;
    const ownerNick = String(prof.name || user?.nickname || user?.username || '柳州市民').trim().slice(0, 24) || '柳州市民';
    const ownerResidentNo = String(user?.residentNo || prof.idCard?.residentNo || '').trim() || 'LZ-0001802';
    return { ownerNick, ownerResidentNo };
  }

  function buildLocalDecorState() {
    const prof = progressStore?.getProfile?.() || {};
    const inv = prof.inventory && typeof prof.inventory === 'object' ? prof.inventory : {};
    const unlockAll = Boolean(progressStore?.isUnlockAllMode?.() || progressStore?.isUnlockAll?.());
    const ownedDecor = [];
    for (const [itemId, qty] of Object.entries(inv)) {
      if (Number(qty) > 0 || qty === true) ownedDecor.push(itemId);
    }
    const decorInv = { ...inv };
    if (unlockAll) {
      for (const item of LIMITED_DECOR_CATALOG) {
        if (!ownedDecor.includes(item.id)) ownedDecor.push(item.id);
        decorInv[item.id] = Math.max(1, Number(decorInv[item.id]) || 0);
      }
    }
    let decorSig = unlockAll ? 'ALL:' : 'INV:';
    for (let i = 0; i < RESIDENCE_DECOR_KEYS.length; i++) {
      const k = RESIDENCE_DECOR_KEYS[i];
      decorSig += Number(decorInv[k]) > 0 || decorInv[k] === true ? '1' : '0';
    }
    return { ownedDecor, decorInv, decorSig };
  }

  function buildLocalTrophyPayload() {
    const nw = progressStore?.getNetWorthSummary?.();
    const social = progressStore?.getSocialStats?.() || {};
    const prof = progressStore?.getProfile?.() || {};
    const payload = {
      netWorthTier: Number(nw?.tierIndex ?? 1) + 1,
      fishCount: Number(progressStore?.getDistinctFishCount?.() || 0),
      rushWins: Number(prof.riverRushBestCount || prof.ordersCompleted || 0),
      driftBest: Number(progressStore?.getSpeedTrapCount?.() || 0),
      generosityTotal: Number(social.generosityTotal || 0),
      letterBoat: hasLetterKeepsake(prof.cityNotes),
    };
    return { payload, sig: computeResidenceTrophySig(payload) };
  }

  function buildOwnPropertySnapshot(pid = 'apt_1802') {
    const cleanPid = String(pid || 'apt_1802').trim() || 'apt_1802';
    const propsState = progressStore?.getPropertiesState?.() || {};
    const { ownerNick, ownerResidentNo } = getLocalOwnerIdentity();
    const { ownedDecor } = buildLocalDecorState();
    const { payload: trophyStats } = buildLocalTrophyPayload();
    return {
      propertyId: cleanPid,
      ownerNick,
      ownerResidentNo,
      theme: propsState.themeByProperty?.[cleanPid] || propsState.themeByProperty?.apt_1802 || 'native_oak',
      aquariumTier: propsState.aquariumTier || 'tank_8',
      ownedFurniture: Array.isArray(propsState.ownedFurniture) ? [...propsState.ownedFurniture] : [],
      ownedDecor,
      ownedVehicles: Array.isArray(progressStore?.getOwnedVehicleIds?.()) ? [...progressStore.getOwnedVehicleIds()] : ['ninebot'],
      aquariumFish: Array.isArray(progressStore?.getAquariumFish?.()) ? progressStore.getAquariumFish().slice(0, 24) : [],
      savedPhotos: Array.isArray(progressStore?.getSavedPhotos?.()) ? progressStore.getSavedPhotos().slice(0, 6) : [],
      trophyStats,
    };
  }

  let lastPushedHomeSnapSig = '';
  function pushOwnHomeStateToNet(pid = currentPropertyId, { force = false } = {}) {
    if (visitingSession || !multiplayer?.sendHomeStateSync) return false;
    const cleanPid = String(pid || currentPropertyId || '').trim();
    if (!cleanPid) return false;
    const hk = `${resolveLocalUserId()}:${cleanPid}`;
    const snap = buildOwnPropertySnapshot(cleanPid);
    const sig = [
      hk,
      snap.ownerNick,
      snap.ownerResidentNo,
      snap.theme,
      snap.aquariumTier,
      snap.ownedFurniture.join(','),
      snap.ownedDecor.join(','),
      snap.ownedVehicles.slice(0, 9).join(','),
      fishSignature(snap.aquariumTier, snap.aquariumFish),
      snap.savedPhotos.length,
      computeResidenceTrophySig(snap.trophyStats),
    ].join('|');
    if (!force && sig === lastPushedHomeSnapSig) return false;
    lastPushedHomeSnapSig = sig;
    return Boolean(multiplayer.sendHomeStateSync(hk, snap));
  }

  function syncHomeRoomPresence(pid = currentPropertyId) {
    const activePid = String(pid || '').trim();
    const homeKey = activePid ? getActiveHomeKey() : '';
    remotePlayers?.setIndoorsHidden?.(Boolean(activePid), homeKey);
    multiplayer?.setHomeKey?.(homeKey || null, Boolean(activePid));
    if (activePid && !visitingSession) {
      pushOwnHomeStateToNet(activePid, { force: true });
    }
    return homeKey;
  }

  function applyHomeBuff({ id = '', speedMult = 1, luckMult = 1, durationSec = 300, label = '' } = {}) {
    activeHomeBuff = {
      id: String(id || 'home_buff'),
      speedMult: Math.max(1, Number(speedMult) || 1),
      luckMult: Math.max(1, Number(luckMult) || 1),
      expiresAt: Date.now() + Math.max(10, Number(durationSec) || 300) * 1000,
      label: String(label || ''),
    };
    emitChange('home_buff');
    return getActiveHomeBuff();
  }

  function getActiveHomeBuff() {
    const now = Date.now();
    let bestSpeed = 1;
    let bestLuck = 1;
    let remainingSec = 0;
    let label = '';

    if (activeHomeBuff.id && activeHomeBuff.expiresAt > now) {
      bestSpeed = activeHomeBuff.speedMult;
      bestLuck = activeHomeBuff.luckMult;
      remainingSec = Math.max(0, Math.ceil((activeHomeBuff.expiresAt - now) / 1000));
      label = activeHomeBuff.label;
    }

    const apt = playerApartment?.userData?.apartment || playerApartment?.userData || null;
    const aptBuff = typeof apt?.getFurnitureBuffState === 'function' ? apt.getFurnitureBuffState() : null;
    if (aptBuff && aptBuff.remainingSec > 0) {
      if (aptBuff.speedMult > bestSpeed) bestSpeed = aptBuff.speedMult;
      if (aptBuff.luckMult > bestLuck) bestLuck = aptBuff.luckMult;
      if (aptBuff.remainingSec > remainingSec || !label) {
        remainingSec = Math.max(remainingSec, aptBuff.remainingSec);
        if (!label || aptBuff.luckMult >= bestLuck) label = aptBuff.label || label;
      }
    }

    return {
      speedMult: bestSpeed,
      luckMult: bestLuck,
      remainingSec,
      label,
    };
  }

  function checkFurnitureCooldown(actionId, cooldownMs = 60_000) {
    const now = Date.now();
    const until = Number(furnitureCooldowns.get(actionId) || 0);
    if (until > now) {
      return { ok: false, remainingSec: Math.max(1, Math.ceil((until - now) / 1000)) };
    }
    furnitureCooldowns.set(actionId, now + cooldownMs);
    return { ok: true, remainingSec: Math.round(cooldownMs / 1000) };
  }

  function buildEstateFurnitureInteractions(pid, layout, catDef) {
    const fa = layout.furnitureAnchors || {};
    const list = [];

    if (pid === 'qingyun_studio') {
      if (fa.coffeePos) {
        list.push({
          id: 'qy-coffee',
          label: '现萃 E61 手冲咖啡 · 5 分钟移速+8% 幸运+6%',
          key: 'F',
          pos: fa.coffeePos,
          radius: 1.85,
          onTrigger: () => {
            const cd = checkFurnitureCooldown('qy-coffee', 60_000);
            if (!cd.ok) {
              onToast?.(`意式咖啡机正在回压预热，请 ${cd.remainingSec} 秒后再冲煮`, 2000);
              return;
            }
            applyHomeBuff({
              id: 'qy_coffee',
              speedMult: 1.08,
              luckMult: 1.06,
              durationSec: 300,
              label: '青云现萃浓缩 · 移速+8% 幸运+6%',
            });
            sound?.playUiClick?.();
            onToast?.('青云骑楼手冲浓缩现萃完成！获得 5 分钟移速 +8% / 幸运 +6%！', 2800);
          },
        });
      }
      if (fa.sofaPos) {
        list.push({
          id: 'qy-sofa',
          label: '复古皮沙发小憩 · 欣赏青云红砖拱窗',
          key: 'F',
          pos: fa.sofaPos,
          radius: 1.85,
          onTrigger: () => {
            if (getActiveHomeBuff().remainingSec <= 0) {
              applyHomeBuff({
                id: 'qy_sofa',
                speedMult: 1.03,
                luckMult: 1.04,
                durationSec: 240,
                label: '骑楼午后小憩 · 幸运+4%',
              });
            }
            sound?.playUiClick?.();
            onToast?.('靠进焦糖复古皮沙发小憩片刻，老街烟火气透过红砖拱窗漫进来', 2600);
          },
        });
      }
      if (fa.vinylPos) {
        list.push({
          id: 'qy-vinyl',
          label: '复古黑胶唱机 · 切换青云 Lo-Fi 律动',
          key: 'F',
          pos: fa.vinylPos,
          radius: 1.75,
          onTrigger: () => {
            qingyunVinylPlaying = !qingyunVinylPlaying;
            interiors.get('qingyun_studio')?.setVinylPlaying?.(qingyunVinylPlaying);
            sound?.playUiClick?.();
            if (typeof onToggleVinyl === 'function') {
              onToggleVinyl({ propertyId: 'qingyun_studio', playing: qingyunVinylPlaying });
            }
            if (qingyunVinylPlaying && getActiveHomeBuff().remainingSec <= 0) {
              applyHomeBuff({
                id: 'qy_vinyl',
                speedMult: 1.02,
                luckMult: 1.05,
                durationSec: 240,
                label: '青云黑胶律动 · 幸运+5%',
              });
            }
            onToast?.(
              qingyunVinylPlaying
                ? '唱针轻落黑胶碟面，青云老街 Lo-Fi 爵士缓缓流淌（幸运 +5%）'
                : '已轻抬唱臂暂停黑胶播放',
              2500
            );
          },
        });
      }
    } else if (pid === 'yaobu_duplex') {
      if (fa.teaPos) {
        list.push({
          id: 'yb-tea',
          label: '临江功夫茶席 · 斟茶品茗 (幸运+10% 移速+5%)',
          key: 'F',
          pos: fa.teaPos,
          radius: 1.95,
          onTrigger: () => {
            const cd = checkFurnitureCooldown('yb-tea', 60_000);
            if (!cd.ok) {
              onToast?.(`紫砂壶尚在温润醒茶，请 ${cd.remainingSec} 秒后再斟下一盏`, 2000);
              return;
            }
            applyHomeBuff({
              id: 'yb_tea',
              speedMult: 1.05,
              luckMult: 1.10,
              durationSec: 300,
              label: '窑埠功夫清茶 · 幸运+10% 移速+5%',
            });
            sound?.playUiClick?.();
            onToast?.('临江斟上一盏三江春茶，清冽回甘！获得 5 分钟幸运 +10% / 移速 +5%！', 2800);
          },
        });
      }
      if (fa.bedPos) {
        list.push({
          id: 'yb-bed',
          label: '二层临江主卧舒眠 · 恢复元气状态',
          key: 'F',
          pos: fa.bedPos,
          radius: 1.65,
          onTrigger: () => {
            applyHomeBuff({
              id: 'yb_bed',
              speedMult: 1.06,
              luckMult: 1.06,
              durationSec: 300,
              label: '古镇高阁舒眠 · 移速+6% 幸运+6%',
            });
            sound?.playUiClick?.();
            onToast?.('在窑埠复式二层主卧舒眠片刻，枕柳江风声醒来元气满满！', 2600);
          },
        });
      }
      if (fa.deskPos) {
        list.push({
          id: 'yb-desk',
          label: '二层东窗茶书案 · 临江翻阅龙城手札',
          key: 'F',
          pos: fa.deskPos,
          radius: 1.65,
          onTrigger: () => {
            applyHomeBuff({
              id: 'yb_desk',
              speedMult: 1.04,
              luckMult: 1.08,
              durationSec: 300,
              label: '龙城阁读书心静 · 幸运+8%',
            });
            sound?.playUiClick?.();
            onToast?.('在二层东窗案前展卷观江，龙城阁飞檐倒映案头，获得 5 分钟幸运 +8%！', 2700);
          },
        });
      }
    } else if (pid === 'diwang_72f') {
      if (fa.barPos) {
        list.push({
          id: 'dw-bar',
          label: '云端大理石鸡尾酒岛台 · 特调紫荆气泡 (移速+10% 幸运+8%)',
          key: 'F',
          pos: fa.barPos,
          radius: 2.05,
          onTrigger: () => {
            const cd = checkFurnitureCooldown('dw-bar', 60_000);
            if (!cd.ok) {
              onToast?.(`雪克壶冰雾未散，请 ${cd.remainingSec} 秒后再调下一杯云端特饮`, 2000);
              return;
            }
            applyHomeBuff({
              id: 'dw_bar',
              speedMult: 1.10,
              luckMult: 1.08,
              durationSec: 300,
              label: '72F 紫荆气泡特调 · 移速+10% 幸运+8%',
            });
            sound?.playUiClick?.();
            onToast?.('地王 72F 云端特调紫荆气泡完成！获得 5 分钟移速 +10% / 幸运 +8%！', 2800);
          },
        });
      }
      if (fa.sofaPos) {
        list.push({
          id: 'dw-sofa',
          label: '云朵 U 型沙发 · 270° 环幕云端休憩',
          key: 'F',
          pos: fa.sofaPos,
          radius: 1.95,
          onTrigger: () => {
            if (getActiveHomeBuff().remainingSec <= 0) {
              applyHomeBuff({
                id: 'dw_sofa',
                speedMult: 1.04,
                luckMult: 1.06,
                durationSec: 240,
                label: '云端天际休憩 · 幸运+6%',
              });
            }
            sound?.playUiClick?.();
            onToast?.('陷进羊羔绒云朵 U 型沙发，海拔 268m 俯瞰柳江九桥车水马龙', 2600);
          },
        });
      }
      if (fa.telescopePos) {
        list.push({
          id: 'dw-telescope',
          label: '黄铜高空观星望远镜 · 1×–12× 瞭望柳州天际线',
          key: 'F',
          pos: fa.telescopePos,
          radius: 1.85,
          onTrigger: () => {
            enterTelescopeMode('diwang_72f', { variant: 'optical' });
          },
        });
      }
    } else if (pid === 'fengqing_yacht_cabin') {
      if (fa.jacuzziPos) {
        list.push({
          id: 'yc-jacuzzi',
          label: '柚木恒温按摩浴缸 · 泡汤听浪 (幸运+12% 移速+6%)',
          key: 'F',
          pos: fa.jacuzziPos,
          radius: 1.95,
          onTrigger: () => {
            const built = interiors.get('fengqing_yacht_cabin');
            built?.triggerJacuzziSurge?.(22);
            const cd = checkFurnitureCooldown('yc-jacuzzi', 60_000);
            if (!cd.ok) {
              sound?.playUiClick?.();
              onToast?.(`按摩水柱已增强翻涌！增益刷新还需 ${cd.remainingSec} 秒`, 2200);
              return;
            }
            applyHomeBuff({
              id: 'yc_jacuzzi',
              speedMult: 1.06,
              luckMult: 1.12,
              durationSec: 300,
              label: '游艇恒温 SPA · 幸运+12% 移速+6%',
            });
            sound?.playUiClick?.();
            onToast?.('柚木恒温按摩浴缸水泡翻涌、热雾缭绕！获得 5 分钟顶级幸运 +12% / 移速 +6%！', 3000);
          },
        });
      }
      if (fa.champagnePos) {
        list.push({
          id: 'yc-champagne',
          label: '露天甲板冰镇香槟 · 派对祝酒 (幸运+10%)',
          key: 'F',
          pos: fa.champagnePos,
          radius: 1.85,
          onTrigger: () => {
            const cd = checkFurnitureCooldown('yc-champagne', 60_000);
            if (!cd.ok) {
              onToast?.(`香槟冰桶正在降温起泡，请 ${cd.remainingSec} 秒后再开启下一瓶`, 2000);
              return;
            }
            applyHomeBuff({
              id: 'yc_champagne',
              speedMult: 1.05,
              luckMult: 1.10,
              durationSec: 300,
              label: '柳江游艇香槟祝酒 · 幸运+10% 移速+5%',
            });
            sound?.playUiClick?.();
            onToast?.('甲板开启冰镇香槟面向柳江喷泉干杯！获得 5 分钟幸运 +10% / 移速 +5%！', 2800);
          },
        });
      }
      if (fa.sofaPos) {
        list.push({
          id: 'yc-sofa',
          label: '游艇沙龙真皮沙发 · 临江惬意休憩',
          key: 'F',
          pos: fa.sofaPos,
          radius: 1.90,
          onTrigger: () => {
            if (getActiveHomeBuff().remainingSec <= 0) {
              applyHomeBuff({
                id: 'yc_sofa',
                speedMult: 1.04,
                luckMult: 1.06,
                durationSec: 240,
                label: '游艇沙龙小憩 · 幸运+6%',
              });
            }
            sound?.playUiClick?.();
            onToast?.(`${catDef?.shortLabel || '私家游艇'}沙龙奶油真皮沙发柔软舒适，江风拂面而过`, 2500);
          },
        });
      }
    }

    return list;
  }

  function emitChange(reason = 'update') {
    const snap = getSnapshot();
    for (const fn of listeners) {
      try {
        fn(snap, reason);
      } catch (err) {
        console.warn('[RealEstateSystem] listener error:', err);
      }
    }
  }

  function resolveApiBase() {
    const base = typeof authClient?.getApiBase === 'function' ? authClient.getApiBase() : '';
    return typeof base === 'string' ? base.replace(/\/+$/, '') : '';
  }

  function getAuthToken() {
    return typeof authClient?.getToken === 'function' ? String(authClient.getToken() || '').trim() : '';
  }

  function isAuthed() {
    return Boolean(getAuthToken() && (typeof authClient?.isLoggedIn === 'function' ? authClient.isLoggedIn() : true));
  }

  async function apiJson(path, { method = 'GET', body } = {}) {
    if (!isAuthed() || typeof globalThis.fetch !== 'function') {
      return { ok: false, offline: true, error: '离线模式' };
    }
    const headers = { Authorization: `Bearer ${getAuthToken()}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const res = await globalThis.fetch(`${resolveApiBase()}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => null);
      return {
        ok: Boolean(res.ok && data && data.ok !== false),
        status: res.status,
        data,
        error: data?.error || (res.ok ? '' : '请求失败'),
      };
    } catch {
      return { ok: false, offline: true, error: '网络请求异常' };
    }
  }

  // ---------- 1) 启动秒级注册 4 套新地标房产布局/碰撞/传送门，3D 室内网格与贴图全部按需懒构建 ----------
  const propertyMeta = new Map();
  let lastNightFactor = 0;

  function evictPropertyInterior(propId) {
    const pid = String(propId || '').trim();
    const built = interiors.get(pid);
    if (!built) return;
    interiors.delete(pid);
    for (const mapObj of [
      syncCache.estateThemes,
      syncCache.estateAqTier,
      syncCache.estateFurn,
      syncCache.estateDecor,
      syncCache.estateVeh,
      syncCache.estatePhotos,
      syncCache.estateTrophies,
      syncCache.estateFish,
      syncCache.estatePlaque,
    ]) {
      if (mapObj && pid in mapObj) delete mapObj[pid];
    }
    try {
      built.dispose();
    } catch {
      /* ignore */
    }
  }

  function ensurePropertyBuilt(propId) {
    const pid = String(propId || '').trim();
    if (interiors.has(pid)) return interiors.get(pid);
    const meta = propertyMeta.get(pid);
    if (!meta) return null;
    const built = buildLandmarkResidenceInterior(pid, meta.resolvedSpec, meta.layout);
    interiors.set(pid, built);
    rootGroup.add(built.group);
    built.setTimeOfDay(lastNightFactor);
    // 若正在做客该房产，绝不用本地存档覆盖房主快照（由 applyHostSnapshotToResidence 立即灌注）
    if (!(visitingSession && visitingSession.propertyId === pid)) {
      hydrateBuiltInteriorFromLocalStore(pid, built);
    }
    return built;
  }

  function findPropertyByPosition(x, y, z) {
    const px = Number(x);
    const py = Number(y);
    const pz = Number(z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    for (const [pid, meta] of propertyMeta.entries()) {
      const b = meta?.layout?.roomBounds;
      if (!b) continue;
      if (px < b.minX - 0.5 || px > b.maxX + 0.5) continue;
      if (pz < b.minZ - 0.5 || pz > b.maxZ + 0.5) continue;
      if (Number.isFinite(py)) {
        const minY = Number.isFinite(b.minY) ? b.minY - 1.5 : -Infinity;
        const maxY = Number.isFinite(b.maxY) ? b.maxY + 1.5 : Infinity;
        if (py < minY || py > maxY) continue;
      }
      return pid;
    }
    return null;
  }

  function getActiveAquariumHandle() {
    if (!currentPropertyId || currentPropertyId === 'apt_1802') return null;
    const built = interiors.get(currentPropertyId);
    if (!built) return null;
    return {
      propertyId: currentPropertyId,
      aquariumPos: built.aquariumPos,
      aquariumInteractPos: built.aquariumInteractPos,
      getAquariumViewCamera: built.getAquariumViewCamera,
      getAquariumFish: built.getAquariumFish,
      getAquariumActor: built.getAquariumActor,
      getAquariumCapacity: built.getAquariumCapacity,
      feedAquariumFish: built.feedAquariumFish,
      cycleAquariumLight: built.cycleAquariumLight,
      getAquariumLightPreset: built.getAquariumLightPreset,
    };
  }

  const newPropIds = ['qingyun_studio', 'yaobu_duplex', 'diwang_72f', 'fengqing_yacht_cabin'];
  for (const pid of newPropIds) {
    const baseSpec = RESIDENCE_WORLD_SPECS[pid];
    const catDef = getPropertyDef(pid);
    if (!baseSpec || !catDef) continue;

    // 采样真实地形高度校准室外入口与非云端室内高度
    const groundY = sampleGroundHeight(mapCtx, baseSpec.portalPos[0], baseSpec.portalPos[2], baseSpec.portalPos[1]);
    const portalPos = [baseSpec.portalPos[0], groundY, baseSpec.portalPos[2]];
    const exitSpawnPos = [
      baseSpec.exitSpawnPos[0],
      sampleGroundHeight(mapCtx, baseSpec.exitSpawnPos[0], baseSpec.exitSpawnPos[2], groundY),
      baseSpec.exitSpawnPos[2],
    ];
    let roomY = baseSpec.roomCenter[1];
    if (pid === 'qingyun_studio') {
      const roomGroundY = sampleGroundHeight(mapCtx, baseSpec.roomCenter[0], baseSpec.roomCenter[2], groundY);
      roomY = Math.max(groundY, roomGroundY) + 14.6;
    } else if (pid === 'yaobu_duplex') {
      roomY = groundY + 16.5;
    } else if (pid === 'fengqing_yacht_cabin') {
      const waterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : -5.0;
      roomY = waterY + 1.45;
    }

    const resolvedSpec = {
      ...baseSpec,
      portalPos,
      exitSpawnPos,
      roomCenter: [baseSpec.roomCenter[0], roomY, baseSpec.roomCenter[2]],
    };

    const layout = buildLandmarkResidenceLayout(pid, resolvedSpec);
    propertyMeta.set(pid, { resolvedSpec, catDef, layout });

    // 室外非障碍发光入户地标环
    const accentColor = pid === 'diwang_72f' ? 0xf59e0b : pid === 'fengqing_yacht_cabin' ? 0x38bdf8 : 0xccf73a;
    const beacon = createEntryBeaconMesh(portalPos[0], portalPos[1], portalPos[2], accentColor);
    rootGroup.add(beacon.group);
    beacons.push(beacon);

    if (indoorManager && typeof indoorManager.registerZone === 'function') {
      const isOpenDeckYacht = pid === 'fengqing_yacht_cabin';
      indoorManager.registerZone({
        id: layout.zoneId,
        name: catDef.name,
        bounds: layout.roomBounds,
        floorY: layout.roomBounds.minY,
        exitSpawnPos: resolvedSpec.exitSpawnPos,
        exitSpawnYaw: resolvedSpec.exitSpawnYaw,
        fov: pid === 'diwang_72f' ? 74 : 70,
        maxWalkSpeed: 2.55,
        forceFirstPerson: !isOpenDeckYacht,
        muffleAudio: !isOpenDeckYacht,
        showIndoorBadge: !isOpenDeckYacht,
        defaultView: isOpenDeckYacht ? 'third' : 'first',
        onEnter: () => {
          const built = ensurePropertyBuilt(pid);
          built?.setVisible(true);
          currentPropertyId = pid;
          worldClock?.setIndoorView?.(!isOpenDeckYacht);
          syncHomeRoomPresence(pid);
        },
        onExit: () => {
          if (currentPropertyId === pid) currentPropertyId = '';
          if (isTransitioningVisit) {
            evictPropertyInterior(pid);
            return;
          }
          evictPropertyInterior(pid);
          worldClock?.setIndoorView?.(false);
          const wasVisiting = Boolean(visitingSession);
          visitingSession = null;
          syncHomeRoomPresence('');
          if (wasVisiting) {
            resetSyncCache();
            syncFromStore();
            emitChange('visit_exit');
          }
        },
        interactions: [
          ...buildEstateFurnitureInteractions(pid, layout, catDef),
          {
            id: `${pid}-aquarium`,
            label: '沉浸赏鱼 · 柳江生态水族箱',
            key: 'F',
            pos: layout.aquariumInteractPos,
            radius: 1.95,
            onTrigger: () => {
              if (typeof onOpenAquariumView === 'function') {
                onOpenAquariumView();
              } else {
                const built = interiors.get(pid);
                built?.feedAquariumFish?.();
                sound?.playUiClick?.();
                onToast?.('已投喂浮水鱼食 · 柳江生态鱼群欢快游来！', 2200);
              }
            },
          },
          {
            id: `${pid}-champion-fridge`,
            label: '冠军双门大冰箱 · 领取冰爽补给',
            key: 'F',
            pos: layout.fridgeInteractPos,
            radius: 1.45,
            onTrigger: () => {
              const built = interiors.get(pid);
              const ownedFridge = Boolean(built?.hasOwnedDecor?.('decor_champion_fridge'));
              if (!ownedFridge) {
                sound?.playUiClick?.();
                onToast?.(
                  visitingSession
                    ? '该位置为冠军大冰箱专属陈列位（房主暂未摆放）'
                    : '通关《柳江冲冲冲》即可赢取冠军双门大冰箱并同步摆放入全部房产！',
                  2600
                );
                return;
              }
              if (typeof onTriggerChampionFridge === 'function') {
                onTriggerChampionFridge({ propertyId: pid, visiting: Boolean(visitingSession) });
                return;
              }
              const cd = checkFurnitureCooldown(`${pid}-fridge`, 120_000);
              if (!cd.ok) {
                onToast?.(`冠军冰箱正在极速制冷，请 ${cd.remainingSec} 秒后再取冰饮`, 2000);
                return;
              }
              applyHomeBuff({
                id: 'champion_fridge_drink',
                speedMult: 1.10,
                luckMult: 1.10,
                durationSec: 300,
                label: '冠军冰饮补给 · 移速+10% 幸运+10%',
              });
              sound?.playUiClick?.();
              onToast?.('从冠军大冰箱畅饮冰镇柳州特调！获得 5 分钟移速 +10% / 幸运 +10%！', 2800);
            },
          },
          {
            id: `${pid}-vinyl-player`,
            label: '复古黑胶唱机 · 切换室内氛围黑胶',
            key: 'F',
            pos: layout.vinylInteractPos,
            radius: 1.50,
            onTrigger: () => {
              const built = interiors.get(pid);
              const ownedVinyl = Boolean(built?.hasOwnedDecor?.('decor_vinyl_player'));
              if (!ownedVinyl) {
                sound?.playUiClick?.();
                onToast?.(
                  visitingSession
                    ? '该位置为复古黑胶唱机展位（房主暂未摆放）'
                    : '购置「胡桃木复古黑胶唱机」后即可在全部房产畅听黑胶律动！',
                  2600
                );
                return;
              }
              const nextPlaying = !built.isVinylPlaying?.();
              built.setVinylPlaying?.(nextPlaying);
              sound?.playUiClick?.();
              if (typeof onToggleVinyl === 'function') {
                onToggleVinyl({ propertyId: pid, playing: nextPlaying });
              } else {
                if (nextPlaying && getActiveHomeBuff().remainingSec <= 0) {
                  applyHomeBuff({
                    id: 'vinyl_groove',
                    speedMult: 1.03,
                    luckMult: 1.06,
                    durationSec: 240,
                    label: '复古黑胶律动 · 幸运+6%',
                  });
                }
                onToast?.(
                  nextPlaying ? '唱针轻落黑胶唱片，室内爵士律动缓缓流淌' : '已轻抬唱臂暂停黑胶播放',
                  2200
                );
              }
            },
          },
          {
            id: `${pid}-view`,
            label: `凭栏赏景 · ${baseSpec.viewDesc}`,
            key: 'F',
            pos: layout.viewInteractPos,
            radius: 2.3,
            onTrigger: () => {
              enterTelescopeMode(pid, { variant: 'lookout' });
            },
          },
          ...(layout.loftViewInteractPos
            ? [
                {
                  id: `${pid}-loft-view`,
                  label: '二层阁楼凭栏 · 俯瞰龙城阁与百里柳江',
                  key: 'F',
                  pos: layout.loftViewInteractPos,
                  radius: 2.0,
                  onTrigger: () => {
                    enterTelescopeMode(pid, { variant: 'lookout', vantage: 'loft' });
                  },
                },
              ]
            : []),
          {
            id: `${pid}-guestbook`,
            label: '豪华度点赞 / 房产精装管理',
            key: 'F',
            pos: layout.guestbookInteractPos,
            radius: 2.0,
            onTrigger: () => {
              if (visitingSession) {
                void sendLuxuryLike(visitingSession.hostUserId, visitingSession.propertyId, '太豪华了，打卡留念！');
              } else if (typeof onOpenRealEstateModal === 'function') {
                onOpenRealEstateModal({ tab: 'decor', propertyId: pid });
              } else {
                onToast?.(`${catDef.name} · 可在「安居与置业」面板切换主题与开放派对`, 2400);
              }
            },
          },
          {
            id: `${pid}-exit`,
            label: '离开房产回到街头',
            key: 'F',
            pos: layout.exitInteractPos,
            radius: 1.65,
            onTrigger: () => {
              const ok = indoorManager.exitZone({
                spawnPos: resolvedSpec.exitSpawnPos,
                spawnYaw: resolvedSpec.exitSpawnYaw,
              });
              if (ok) {
                sound?.playDoorToggle?.();
                onToast?.(`已离开 ${catDef.shortLabel}`, 1800);
              }
            },
          },
        ],
      });

      indoorManager.registerOutdoorPortal({
        id: `portal-${pid}`,
        label: `进入 ${catDef.name}`,
        key: 'F',
        pos: portalPos,
        radius: 3.1,
        onTrigger: () => {
          const st = progressStore?.getPropertiesState?.();
          const owned = Boolean(st?.owned?.includes(pid) || progressStore?.isUnlockAll?.());
          if (owned) {
            teleportToHome(pid);
          } else {
            sound?.playUiClick?.();
            if (typeof onOpenRealEstateModal === 'function') {
              onOpenRealEstateModal({ tab: 'properties', propertyId: pid });
            }
            onToast?.(`${catDef.name}（¥${catDef.price.toLocaleString()}）待置业，打开安居中心即可购房！`, 3000);
          }
        },
      });
    }
  }

  // ---------- 2) 同步 1802 与全部已构建地标房产的外观（全量签名 Diff 守卫，金币/订单心跳 0.00ms 无卡顿！） ----------
  const syncCache = {
    theme1802: '',
    aqTier: '',
    furnSig: '',
    vehSig: '',
    photoSig: '',
    decorSig: '',
    trophySig: '',
    fishSig: '',
    estateThemes: Object.create(null),
    estateAqTier: Object.create(null),
    estateFurn: Object.create(null),
    estateDecor: Object.create(null),
    estateVeh: Object.create(null),
    estatePhotos: Object.create(null),
    estateTrophies: Object.create(null),
    estateFish: Object.create(null),
    estatePlaque: Object.create(null),
  };

  function resetSyncCache() {
    syncCache.theme1802 = '';
    syncCache.aqTier = '';
    syncCache.furnSig = '';
    syncCache.vehSig = '';
    syncCache.photoSig = '';
    syncCache.decorSig = '';
    syncCache.trophySig = '';
    syncCache.fishSig = '';
    for (const mapObj of [
      syncCache.estateThemes,
      syncCache.estateAqTier,
      syncCache.estateFurn,
      syncCache.estateDecor,
      syncCache.estateVeh,
      syncCache.estatePhotos,
      syncCache.estateTrophies,
      syncCache.estateFish,
      syncCache.estatePlaque,
    ]) {
      for (const k of Object.keys(mapObj)) delete mapObj[k];
    }
  }

  function computePhotosSig(list) {
    if (!Array.isArray(list) || list.length === 0) return '0';
    let s = String(list.length);
    const n = Math.min(3, list.length);
    for (let i = 0; i < n; i++) {
      const u = typeof list[i]?.dataUrl === 'string' ? list[i].dataUrl : '';
      s += `|${u.length}:${u.slice(0, 24)}:${u.slice(-12)}`;
    }
    return s;
  }

  function readLocalResidenceSyncBundle() {
    const propsState = progressStore?.getPropertiesState?.() || {
      owned: ['apt_1802'],
      primaryId: 'apt_1802',
      themeByProperty: { apt_1802: 'native_oak' },
      aquariumTier: 'tank_8',
      ownedFurniture: [],
      openForVisit: false,
      luxuryLikes: 0,
    };
    const savedPhotos = progressStore?.getSavedPhotos?.() || [];
    const photoSig = computePhotosSig(savedPhotos);
    const aqTier = propsState.aquariumTier || 'tank_8';
    const ownedFurn = Array.isArray(propsState.ownedFurniture) ? propsState.ownedFurniture : [];
    const furnSig = ownedFurn.join('|');
    const ownedVehicles = progressStore?.getOwnedVehicleIds?.() || ['ninebot'];
    const vehSig = Array.isArray(ownedVehicles) ? ownedVehicles.slice(0, 9).join('|') : 'ninebot';
    const { decorInv, decorSig } = buildLocalDecorState();
    const { payload: trophyPayload, sig: trophySig } = buildLocalTrophyPayload();
    const aqFish = progressStore?.getAquariumFish?.() || [];
    const fishSig = fishSignature(aqTier, aqFish);
    const { ownerNick, ownerResidentNo } = getLocalOwnerIdentity();
    return {
      propsState,
      savedPhotos,
      photoSig,
      aqTier,
      ownedFurn,
      furnSig,
      ownedVehicles,
      vehSig,
      decorInv,
      decorSig,
      trophyPayload,
      trophySig,
      aqFish,
      fishSig,
      ownerNick,
      ownerResidentNo,
    };
  }

  function applyLocalBundleToBuiltInterior(pid, built, bundle) {
    if (!built || !bundle) return;
    const themeId = bundle.propsState.themeByProperty?.[pid] || 'native_oak';
    if (syncCache.estateThemes[pid] !== themeId) {
      syncCache.estateThemes[pid] = themeId;
      built.setTheme(themeId);
    }
    if (syncCache.estateAqTier[pid] !== bundle.aqTier) {
      syncCache.estateAqTier[pid] = bundle.aqTier;
      built.setAquariumTier?.(bundle.aqTier);
    }
    if (syncCache.estateFurn[pid] !== bundle.furnSig) {
      syncCache.estateFurn[pid] = bundle.furnSig;
      built.setOwnedFurniture?.(bundle.ownedFurn);
    }
    if (syncCache.estateDecor[pid] !== bundle.decorSig) {
      syncCache.estateDecor[pid] = bundle.decorSig;
      built.setOwnedDecor?.(bundle.decorInv);
    }
    if (syncCache.estateVeh[pid] !== bundle.vehSig) {
      syncCache.estateVeh[pid] = bundle.vehSig;
      built.setOwnedVehicles?.(bundle.ownedVehicles);
    }
    if (syncCache.estatePhotos[pid] !== bundle.photoSig) {
      syncCache.estatePhotos[pid] = bundle.photoSig;
      built.setSavedPhotos?.(bundle.savedPhotos);
    }
    if (syncCache.estateTrophies[pid] !== bundle.trophySig) {
      syncCache.estateTrophies[pid] = bundle.trophySig;
      built.setTrophyStats?.(bundle.trophyPayload);
    }
    if (syncCache.estateFish[pid] !== bundle.fishSig) {
      syncCache.estateFish[pid] = bundle.fishSig;
      built.syncAquariumFish?.(bundle.aqFish);
    }
    const def = getPropertyDef(pid);
    const plaqueSig = `${bundle.ownerNick}|${bundle.ownerResidentNo}|${def?.name || pid}|0`;
    if (syncCache.estatePlaque[pid] !== plaqueSig) {
      syncCache.estatePlaque[pid] = plaqueSig;
      built.setResidentPlaque?.({
        name: bundle.ownerNick,
        residentNo: bundle.ownerResidentNo,
        propertyName: def?.name || pid,
        isVisiting: false,
      });
    }
  }

  function hydrateBuiltInteriorFromLocalStore(pid, built) {
    if (!progressStore || !built) return;
    // 清除该房产旧缓存，强制完整灌注本地存档全部 9 项状态
    delete syncCache.estateThemes[pid];
    delete syncCache.estateAqTier[pid];
    delete syncCache.estateFurn[pid];
    delete syncCache.estateDecor[pid];
    delete syncCache.estateVeh[pid];
    delete syncCache.estatePhotos[pid];
    delete syncCache.estateTrophies[pid];
    delete syncCache.estateFish[pid];
    delete syncCache.estatePlaque[pid];
    const bundle = readLocalResidenceSyncBundle();
    applyLocalBundleToBuiltInterior(pid, built, bundle);
  }

  function syncFromStore() {
    if (!progressStore) return;
    const bundle = readLocalResidenceSyncBundle();
    const { propsState } = bundle;

    partyState.open = Boolean(propsState.openForVisit);
    partyState.propertyId = propsState.primaryId || 'apt_1802';

    // 如果正在做客好友房产，跳过覆盖当前展示
    if (visitingSession) return;

    const apt = playerApartment?.userData?.apartment || playerApartment?.userData || null;
    if (apt) {
      const theme1802 = propsState.themeByProperty?.apt_1802 || 'native_oak';
      if (theme1802 !== syncCache.theme1802) {
        syncCache.theme1802 = theme1802;
        apt.setTheme?.(theme1802);
      }
      if (bundle.aqTier !== syncCache.aqTier) {
        syncCache.aqTier = bundle.aqTier;
        apt.setAquariumTier?.(bundle.aqTier);
      }
      if (bundle.furnSig !== syncCache.furnSig) {
        syncCache.furnSig = bundle.furnSig;
        apt.setOwnedFurniture?.(bundle.ownedFurn);
      }
      if (bundle.vehSig !== syncCache.vehSig) {
        syncCache.vehSig = bundle.vehSig;
        apt.setOwnedVehicles?.(bundle.ownedVehicles);
      }
      if (bundle.photoSig !== syncCache.photoSig) {
        syncCache.photoSig = bundle.photoSig;
        apt.setSavedPhotos?.(bundle.savedPhotos);
      }
      if (typeof apt.setOwnedDecor === 'function' && bundle.decorSig !== syncCache.decorSig) {
        syncCache.decorSig = bundle.decorSig;
        apt.setOwnedDecor(bundle.decorInv);
      }
      if (bundle.trophySig !== syncCache.trophySig) {
        syncCache.trophySig = bundle.trophySig;
        apt.setTrophyStats?.(bundle.trophyPayload);
      }
      if (bundle.fishSig !== syncCache.fishSig) {
        syncCache.fishSig = bundle.fishSig;
        apt.syncAquariumFish?.(bundle.aqFish);
      }
    }

    for (const [pid, built] of interiors.entries()) {
      applyLocalBundleToBuiltInterior(pid, built, bundle);
    }
    if (currentPropertyId && !visitingSession) {
      pushOwnHomeStateToNet(currentPropertyId, { force: false });
    }
  }

  // ---------- 3) 房产购买、主宅切换、回家传送 & 好友串门派对 API ----------
  async function buyProperty(propertyId) {
    const pid = String(propertyId || '').trim();
    const def = getPropertyDef(pid);
    if (!def) return { ok: false, error: '未找到该房产' };

    const isAuthorInfinite = Boolean(progressStore?.isInfiniteCoins?.() || progressStore?.isUnlockAll?.());

    if (isAuthed() && def.price > 0) {
      const token = getAuthToken();
      const saved = await progressStore?.flushPendingCloudSave?.();
      if (token !== getAuthToken() || saved?.ok === false) {
        return { ok: false, error: '进度尚未保存，本次未购入房产，请稍后重试' };
      }
      const res = await apiJson('/api/properties/buy', { method: 'POST', body: { propertyId: pid } });
      if (token !== getAuthToken()) return { ok: false, error: '游戏会话已切换' };
      if (res.ok && res.data) {
        const srvCoins = res.data.coins;
        if (Number.isFinite(srvCoins)) {
          progressStore?.applyServerCoinSync?.(srvCoins, res.data.saveRevision);
        }
        const localRes = progressStore?.buyProperty?.(pid, { charge: false }) || { ok: true };
        syncFromStore();
        emitChange('buy_property');
        return { ok: true, property: def, coins: progressStore?.getCoins?.(), serverValidated: true, ...localRes };
      }
      // 409：服务端已持有该房产但本地尚未同步 -> 直接无扣费补全本地持有态
      if (res.status === 409) {
        const localRes = progressStore?.buyProperty?.(pid, { charge: false }) || { ok: true };
        syncFromStore();
        emitChange('buy_property');
        return {
          ok: true,
          alreadyOwned: true,
          property: def,
          coins: progressStore?.getCoins?.(),
          serverValidated: true,
          ...localRes,
        };
      }
      // 离线、旧版服务 404/405/501、或作者无限币账号服务端校验未放行时，平滑回退本地 progressStore（自动同步 /api/profile/save）
      const canFallbackLocal = Boolean(
        res.offline || res.status === 404 || res.status === 405 || res.status === 501 || isAuthorInfinite
      );
      if (!canFallbackLocal) {
        return { ok: false, error: res.error || '购房失败，请检查余额' };
      }
    }

    const localRes = progressStore?.buyProperty?.(pid, { charge: true });
    if (!localRes || !localRes.ok) {
      return { ok: false, error: localRes?.error || '柳币不足或购房失败' };
    }
    syncFromStore();
    emitChange('buy_property');
    return localRes;
  }

  function setPrimaryProperty(propertyId) {
    const res = progressStore?.setPrimaryProperty?.(propertyId);
    if (res?.ok) {
      partyState.propertyId = res.primaryId;
      syncFromStore();
      if (currentPropertyId && !visitingSession) {
        pushOwnHomeStateToNet(currentPropertyId, { force: true });
        multiplayer?.setHomeKey?.(getActiveHomeKey() || null, true);
      }
      if (typeof multiplayer?.sendHomeSync === 'function') {
        multiplayer.sendHomeSync(getActiveHomeKey() || null, Boolean(currentPropertyId));
      }
      multiplayer?.sendSaveNow?.();
      emitChange('primary_property');
    }
    return res || { ok: false, error: '操作失败' };
  }

  function getZoneIdForProperty(propertyId) {
    const pid = String(propertyId || '').trim() || 'apt_1802';
    return RESIDENCE_WORLD_SPECS[pid]?.zoneId || 'player-apartment';
  }

  function normalizeSpawnPosOpt(raw) {
    if (!raw) return null;
    if (Array.isArray(raw) && raw.length >= 3) {
      const x = Number(raw[0]);
      const y = Number(raw[1]);
      const z = Number(raw[2]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return [x, y, z];
      return null;
    }
    if (typeof raw === 'object') {
      const x = Number(raw.x);
      const y = Number(raw.y);
      const z = Number(raw.z);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return [x, y, z];
    }
    return null;
  }

  function teleportToHome(propertyId = '', opts = {}) {
    const safeOpts = opts && typeof opts === 'object' ? opts : {};
    const wakeUp = Boolean(safeOpts.wakeUp);
    const silent = Boolean(safeOpts.silent);
    const customSpawnPos = normalizeSpawnPosOpt(safeOpts.spawnPos);
    const customSpawnYaw = safeOpts.spawnYaw !== null && safeOpts.spawnYaw !== undefined && Number.isFinite(Number(safeOpts.spawnYaw))
      ? Number(safeOpts.spawnYaw)
      : null;

    const propsState = progressStore?.getPropertiesState?.();
    const pid = String(propertyId || '').trim() || propsState?.primaryId || 'apt_1802';
    const def = getPropertyDef(pid);
    if (!def) return { ok: false, propertyId: pid, spawnPos: null, spawnYaw: null, def: null, error: '未找到目标房产' };

    const owned = Boolean(
      pid === 'apt_1802' ||
        propsState?.owned?.includes(pid) ||
        progressStore?.isUnlockAllMode?.() ||
        progressStore?.isUnlockAll?.()
    );
    if (!owned) {
      if (!silent) onToast?.(`尚未购置「${def.name}」`, 2400);
      return { ok: false, propertyId: pid, spawnPos: null, spawnYaw: null, def, error: '尚未购置该房产' };
    }

    if (telescopeActive) {
      exitTelescopeMode({ silent: true });
    }
    if (visitingSession) {
      visitingSession = null;
      resetSyncCache();
    }
    syncFromStore();

    if (!indoorManager || typeof indoorManager.enterZone !== 'function') {
      return { ok: false, propertyId: pid, spawnPos: null, spawnYaw: null, def, error: '室内系统未就绪' };
    }

    if (pid === 'apt_1802') {
      const apt = playerApartment?.userData?.apartment || null;
      const usedSpawnPos = customSpawnPos || (wakeUp ? apt?.bedSpawnPos : apt?.entrySpawnPos) || apt?.entrySpawnPos || null;
      const usedSpawnYaw = customSpawnYaw ?? (wakeUp ? apt?.bedSpawnYaw : apt?.entrySpawnYaw) ?? 0.03;
      const ok = indoorManager.enterZone('player-apartment', {
        spawnPos: usedSpawnPos,
        spawnYaw: usedSpawnYaw,
      });
      if (ok) {
        currentPropertyId = 'apt_1802';
        syncHomeRoomPresence('apt_1802');
        if (!silent) {
          sound?.playUiClick?.();
          onToast?.('欢迎回到 柳江湾景公寓 1802 室', 2200);
        }
        emitChange('enter_home');
      }
      return { ok: Boolean(ok), propertyId: pid, spawnPos: usedSpawnPos, spawnYaw: usedSpawnYaw, def };
    }

    const built = ensurePropertyBuilt(pid);
    if (!built) return { ok: false, propertyId: pid, spawnPos: null, spawnYaw: null, def, error: '房产室内未加载' };
    const usedSpawnPos = customSpawnPos || built.entrySpawnPos;
    const usedSpawnYaw = customSpawnYaw ?? built.entrySpawnYaw;
    const ok = indoorManager.enterZone(built.zoneId, {
      spawnPos: usedSpawnPos,
      spawnYaw: usedSpawnYaw,
    });
    if (ok) {
      currentPropertyId = pid;
      syncHomeRoomPresence(pid);
      if (!silent) {
        sound?.playUiClick?.();
        onToast?.(`欢迎回到 ${def.name}`, 2400);
      }
      emitChange('enter_home');
    }
    return { ok: Boolean(ok), propertyId: pid, spawnPos: usedSpawnPos, spawnYaw: usedSpawnYaw, def };
  }

  function applyHostSnapshotToResidence(pid, snapshot = {}, { isInitialFallback = false } = {}) {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const data = snapshot.property && typeof snapshot.property === 'object' ? { ...snapshot, ...snapshot.property } : snapshot;
    const theme = String(data.theme || data.themeId || 'native_oak').trim() || 'native_oak';
    const aqTier = data.aquariumTier || 'tank_8';
    const furn = Array.isArray(data.ownedFurniture) ? data.ownedFurniture : null;
    const decor = data.ownedDecor !== undefined && data.ownedDecor !== null ? data.ownedDecor : null;
    const veh = Array.isArray(data.ownedVehicles) ? data.ownedVehicles : null;
    const fish = Array.isArray(data.aquariumFish) ? data.aquariumFish : null;
    const photos = Array.isArray(data.savedPhotos) ? data.savedPhotos : null;
    const trophies = data.trophyStats && typeof data.trophyStats === 'object' ? data.trophyStats : null;
    const emptyTrophies = { netWorthTier: 1, fishCount: 0, rushWins: 0, driftBest: 0, generosityTotal: 0 };

    if (pid === 'apt_1802') {
      const apt = playerApartment?.userData?.apartment || playerApartment?.userData || null;
      if (!apt) return false;
      apt.setTheme?.(theme);
      apt.setAquariumTier?.(aqTier);
      if (furn !== null) apt.setOwnedFurniture?.(furn);
      else if (isInitialFallback) apt.setOwnedFurniture?.([]);
      if (decor !== null) apt.setOwnedDecor?.(decor);
      else if (isInitialFallback) apt.setOwnedDecor?.([]);
      if (veh !== null) apt.setOwnedVehicles?.(veh);
      else if (isInitialFallback) apt.setOwnedVehicles?.(['ninebot']);
      if (photos !== null) apt.setSavedPhotos?.(photos);
      else if (isInitialFallback) apt.setSavedPhotos?.([]);
      if (fish !== null) apt.syncAquariumFish?.(fish);
      else if (isInitialFallback) apt.syncAquariumFish?.([]);
      if (trophies !== null) apt.setTrophyStats?.(trophies);
      else if (isInitialFallback) apt.setTrophyStats?.(emptyTrophies);
      return true;
    }

    const built = ensurePropertyBuilt(pid);
    if (!built) return false;
    syncCache.estateThemes[pid] = theme;
    built.setTheme(theme);

    syncCache.estateAqTier[pid] = aqTier;
    built.setAquariumTier?.(aqTier);

    if (furn !== null) {
      syncCache.estateFurn[pid] = furn.join('|');
      built.setOwnedFurniture?.(furn);
    } else if (isInitialFallback) {
      syncCache.estateFurn[pid] = '';
      built.setOwnedFurniture?.([]);
    }

    if (decor !== null) {
      syncCache.estateDecor[pid] = 'HOST';
      built.setOwnedDecor?.(decor);
    } else if (isInitialFallback) {
      syncCache.estateDecor[pid] = 'HOST_EMPTY';
      built.setOwnedDecor?.([]);
    }

    if (veh !== null) {
      syncCache.estateVeh[pid] = veh.slice(0, 9).join('|');
      built.setOwnedVehicles?.(veh);
    } else if (isInitialFallback) {
      syncCache.estateVeh[pid] = 'ninebot';
      built.setOwnedVehicles?.(['ninebot']);
    }

    if (photos !== null) {
      syncCache.estatePhotos[pid] = computePhotosSig(photos);
      built.setSavedPhotos?.(photos);
    } else if (isInitialFallback) {
      syncCache.estatePhotos[pid] = '0';
      built.setSavedPhotos?.([]);
    }

    if (fish !== null) {
      syncCache.estateFish[pid] = fishSignature(aqTier, fish);
      built.syncAquariumFish?.(fish);
    } else if (isInitialFallback) {
      syncCache.estateFish[pid] = `${aqTier}|0`;
      built.syncAquariumFish?.([]);
    }

    if (trophies !== null) {
      syncCache.estateTrophies[pid] = computeResidenceTrophySig(trophies);
      built.setTrophyStats?.(trophies);
    } else if (isInitialFallback) {
      syncCache.estateTrophies[pid] = computeResidenceTrophySig(emptyTrophies);
      built.setTrophyStats?.(emptyTrophies);
    }

    const def = getPropertyDef(pid);
    const hostName = String(data.ownerNick || visitingSession?.hostNick || '柳州好友').trim().slice(0, 24) || '柳州好友';
    const hostResNo = String(data.ownerResidentNo || visitingSession?.hostResidentNo || '').trim();
    const plaqueSig = `${hostName}|${hostResNo}|${def?.name || pid}|1`;
    syncCache.estatePlaque[pid] = plaqueSig;
    built.setResidentPlaque?.({
      name: hostName,
      residentNo: hostResNo,
      propertyName: def?.name || pid,
      isVisiting: true,
    });
    return true;
  }

  function applyRemoteHomeStateUpdate(homeKey = '', snapshot = null) {
    if (!visitingSession || !snapshot || typeof snapshot !== 'object') return false;
    const activeHk = getActiveHomeKey();
    if (!activeHk || String(homeKey || '').trim() !== activeHk) return false;
    const pid = visitingSession.propertyId || currentPropertyId || 'apt_1802';
    const nextNick = snapshot.ownerNick || snapshot.property?.ownerNick || '';
    const nextResNo = snapshot.ownerResidentNo || snapshot.property?.ownerResidentNo || '';
    if (nextNick) {
      visitingSession.hostNick = String(nextNick).trim().slice(0, 24);
    }
    if (nextResNo) {
      visitingSession.hostResidentNo = String(nextResNo).trim();
    }
    const applied = applyHostSnapshotToResidence(pid, snapshot);
    if (applied) {
      visitingSession.hasLiveSnapshot = true;
      emitChange('visit_snapshot_synced');
    }
    return applied;
  }

  async function fetchHostPropertySnapshot(hostUserId = '', propertyId = 'apt_1802') {
    const uid = String(hostUserId || '').trim();
    const pid = getPropertyDef(propertyId) ? propertyId : 'apt_1802';
    if (!uid) return { ok: false, error: '缺少房主 ID' };
    const res = await apiJson(`/api/properties/${encodeURIComponent(uid)}/${encodeURIComponent(pid)}`);
    if (!res.ok || !res.data) {
      return { ok: false, offline: Boolean(res.offline), error: res.error || '拉取房主装修快照失败' };
    }
    const raw = res.data.property && typeof res.data.property === 'object' ? { ...res.data, ...res.data.property } : res.data;
    return { ok: true, property: raw };
  }

  function visitFriendHome({
    hostUserId = '',
    hostNick = '柳州好友',
    hostResidentNo = '',
    ownerResidentNo = '',
    propertyId = 'apt_1802',
    themeId = 'native_oak',
    aquariumTier = 'tank_8',
    ownedFurniture = null,
    ownedDecor = null,
    ownedVehicles = null,
    savedPhotos = null,
    aquariumFish = null,
    trophyStats = null,
    snapshot = null,
  } = {}) {
    const pid = getPropertyDef(propertyId) ? propertyId : 'apt_1802';
    const def = getPropertyDef(pid);
    if (!indoorManager || typeof indoorManager.enterZone !== 'function') {
      return { ok: false, error: '室内系统未就绪' };
    }

    if (telescopeActive) {
      exitTelescopeMode({ silent: true });
    }
    const snapObj = snapshot && typeof snapshot === 'object' ? snapshot : null;
    const token = ++visitTokenSeq;
    const cleanHostUid = String(hostUserId || '').trim();
    const resolvedHostNick = String(snapObj?.ownerNick || hostNick || '柳州好友').trim().slice(0, 24);
    const resolvedHostResNo = String(snapObj?.ownerResidentNo || hostResidentNo || ownerResidentNo || '').trim();
    visitingSession = {
      hostUserId: cleanHostUid,
      hostNick: resolvedHostNick,
      hostResidentNo: resolvedHostResNo,
      propertyId: pid,
      propertyName: def?.name || '柳江湾景公寓 1802 室',
      enteredAt: Date.now(),
      visitToken: token,
    };

    const landing = interior => guestEntry(interior, `${cleanHostUid}:${pid}`,
      remotePlayers?.getPeers?.(),resolveLocalUserId());
    const fallbackSnapshot = {
      ownerNick: resolvedHostNick,
      ownerResidentNo: resolvedHostResNo,
      theme: snapObj?.theme || themeId || 'native_oak',
      aquariumTier: snapObj?.aquariumTier || aquariumTier || 'tank_8',
      ownedFurniture: snapObj?.ownedFurniture ?? ownedFurniture,
      ownedDecor: snapObj?.ownedDecor ?? ownedDecor,
      ownedVehicles: snapObj?.ownedVehicles ?? ownedVehicles,
      savedPhotos: snapObj?.savedPhotos ?? savedPhotos,
      aquariumFish: snapObj?.aquariumFish ?? aquariumFish,
      trophyStats: snapObj?.trophyStats ?? trophyStats,
    };

    if (pid === 'apt_1802') {
      const apt = playerApartment?.userData?.apartment || null;
      applyHostSnapshotToResidence('apt_1802', fallbackSnapshot, { isInitialFallback: true });
      let ok = false;
      isTransitioningVisit = true;
      try {
        ok = indoorManager.enterZone('player-apartment', {
          spawnPos: landing(apt),
          spawnYaw: apt?.entrySpawnYaw ?? 0.03,
        });
      } finally {
        isTransitioningVisit = false;
      }
      if (ok) {
        currentPropertyId = 'apt_1802';
        syncHomeRoomPresence('apt_1802');
        sound?.playUiClick?.();
        onToast?.(`已传送做客「${visitingSession.hostNick}」的 ${visitingSession.propertyName}`, 3200);
        emitChange('visit_enter');
        if (cleanHostUid) {
          void fetchHostPropertySnapshot(cleanHostUid, 'apt_1802').then((res) => {
            if (disposed || !res.ok || !visitingSession || visitingSession.visitToken !== token || visitingSession.hasLiveSnapshot) return;
            applyHostSnapshotToResidence('apt_1802', res.property);
            if (res.property?.ownerNick) {
              visitingSession.hostNick = String(res.property.ownerNick).trim().slice(0, 24);
            }
            if (res.property?.ownerResidentNo) {
              visitingSession.hostResidentNo = String(res.property.ownerResidentNo).trim();
            }
            emitChange('visit_snapshot_synced');
          });
        }
      } else {
        visitingSession = null;
      }
      return { ok: Boolean(ok), session: visitingSession ? { ...visitingSession } : null, homeKey: getActiveHomeKey() };
    }

    const built = ensurePropertyBuilt(pid);
    if (!built) {
      visitingSession = null;
      return { ok: false, error: '目标房产室内未加载' };
    }
    applyHostSnapshotToResidence(pid, fallbackSnapshot, { isInitialFallback: true });
    let ok = false;
    isTransitioningVisit = true;
    try {
      ok = indoorManager.enterZone(built.zoneId, {
        spawnPos: landing(built),
        spawnYaw: built.entrySpawnYaw,
      });
    } finally {
      isTransitioningVisit = false;
    }
    if (ok) {
      currentPropertyId = pid;
      syncHomeRoomPresence(pid);
      sound?.playUiClick?.();
      onToast?.(`已传送做客「${visitingSession.hostNick}」的 ${visitingSession.propertyName}`, 3200);
      emitChange('visit_enter');
      if (cleanHostUid) {
        void fetchHostPropertySnapshot(cleanHostUid, pid).then((res) => {
          if (disposed || !res.ok || !visitingSession || visitingSession.visitToken !== token || visitingSession.hasLiveSnapshot) return;
          if (res.property?.ownerNick) {
            visitingSession.hostNick = String(res.property.ownerNick).trim().slice(0, 24);
          }
          if (res.property?.ownerResidentNo) {
            visitingSession.hostResidentNo = String(res.property.ownerResidentNo).trim();
          }
          applyHostSnapshotToResidence(pid, res.property);
          emitChange('visit_snapshot_synced');
        });
      }
    } else {
      visitingSession = null;
    }
    return { ok: Boolean(ok), session: visitingSession ? { ...visitingSession } : null, homeKey: getActiveHomeKey() };
  }

  function setPartyOpen(open, { propertyId = '', title = '' } = {}) {
    const propsState = progressStore?.getPropertiesState?.();
    const pid = String(propertyId || '').trim() || propsState?.primaryId || 'apt_1802';
    partyState.open = Boolean(open);
    partyState.propertyId = pid;
    if (typeof title === 'string' && title.trim()) {
      partyState.title = title.trim().slice(0, 32);
    }
    progressStore?.setPropertyOpenForVisit?.(partyState.open);
    emitChange('party_toggle');
    return getPartyState();
  }

  async function sendPartyInvite({ targetUserId = '', propertyId = '', mode = 'home', x = null, y = null, z = null } = {}) {
    const propsState = progressStore?.getPropertiesState?.();
    const pid = String(propertyId || '').trim() || propsState?.primaryId || 'apt_1802';
    const def = getPropertyDef(pid);
    if (mode === 'home' && !partyState.open) {
      setPartyOpen(true, { propertyId: pid });
    }
    const liveSnapshot = mode === 'home' ? buildOwnPropertySnapshot(pid) : null;
    const payload = {
      targetUserId: String(targetUserId || '').trim() || undefined,
      propertyId: pid,
      propertyName: def?.name || '柳江湾景公寓 1802 室',
      mode: mode === 'yacht' ? 'yacht' : 'home',
      themeId: propsState?.themeByProperty?.[pid] || 'native_oak',
      aquariumTier: propsState?.aquariumTier || 'tank_8',
      ...(liveSnapshot ? { snapshot: liveSnapshot } : {}),
      ...(Number.isFinite(x) ? { x, y: Number(y) || 0, z: Number(z) || 0 } : {}),
    };
    if (mode === 'home') {
      pushOwnHomeStateToNet(pid, { force: true });
      multiplayer?.sendSaveNow?.();
    }
    if (typeof multiplayer?.sendPartyInvite === 'function') {
      multiplayer.sendPartyInvite(payload);
    }
    const res = await apiJson('/api/properties/party-invite', { method: 'POST', body: payload });
    if (res.ok) return { ok: true, server: true, payload };
    return { ok: true, local: true, payload };
  }

  async function fetchGuestbook(ownerId = '', propertyId = '') {
    const propsState = progressStore?.getPropertiesState?.();
    const pid = String(propertyId || '').trim() || propsState?.primaryId || 'apt_1802';
    const uid = String(ownerId || authClient?.getUser?.()?.id || 'self').trim();
    const res = await apiJson(`/api/properties/${encodeURIComponent(uid)}/${encodeURIComponent(pid)}/guestbook`);
    if (res.ok && res.data) {
      return {
        ok: true,
        likes: Number(res.data.likes ?? res.data.luxuryLikes ?? 0) || 0,
        entries: Array.isArray(res.data.entries || res.data.guestbook) ? (res.data.entries || res.data.guestbook) : [],
      };
    }
    const localMap = readLocalGuestbook();
    const bucket = localMap[`${uid}:${pid}`] || { likes: Number(propsState?.luxuryLikes || 0), entries: [] };
    return { ok: true, likes: bucket.likes || 0, entries: Array.isArray(bucket.entries) ? bucket.entries : [] };
  }

  async function sendLuxuryLike(ownerId = '', propertyId = '', message = '') {
    const propsState = progressStore?.getPropertiesState?.();
    const pid = String(propertyId || '').trim() || propsState?.primaryId || 'apt_1802';
    const uid = String(ownerId || authClient?.getUser?.()?.id || 'self').trim();
    const cleanMsg = String(message || '').trim().slice(0, 120);
    const res = await apiJson(`/api/properties/${encodeURIComponent(uid)}/${encodeURIComponent(pid)}/like`, {
      method: 'POST',
      body: { message: cleanMsg },
    });
    if (res.ok && res.data) {
      sound?.playUiClick?.();
      onToast?.(cleanMsg ? '已点赞房屋豪华度并留下访客留言！' : '已为好友豪宅点亮豪华度赞！', 2400);
      emitChange('guestbook_update');
      return { ok: true, likes: Number(res.data.likes ?? 0) || 1 };
    }
    const localMap = readLocalGuestbook();
    const key = `${uid}:${pid}`;
    const bucket = localMap[key] || { likes: Number(propsState?.luxuryLikes || 0), entries: [] };
    bucket.likes = (Number(bucket.likes) || 0) + 1;
    if (cleanMsg) {
      const nick = progressStore?.getDisplayName?.() || '柳州市民';
      bucket.entries = [{ id: `gb_${Date.now()}`, fromNick: nick, message: cleanMsg, createdAt: Date.now() }, ...(bucket.entries || [])].slice(0, 30);
    }
    localMap[key] = bucket;
    writeLocalGuestbook(localMap);
    sound?.playUiClick?.();
    onToast?.(cleanMsg ? '已记录豪华度点赞与访客留言！' : '已为房产点亮豪华度赞！', 2200);
    emitChange('guestbook_update');
    return { ok: true, local: true, likes: bucket.likes };
  }

  function getPartyState() {
    return {
      ...partyState,
      guests: Array.isArray(partyState.guests) ? [...partyState.guests] : [],
    };
  }

  function getSnapshot() {
    return {
      currentPropertyId,
      visitingSession: visitingSession ? { ...visitingSession } : null,
      partyState: getPartyState(),
      properties: progressStore?.getPropertiesState?.() || null,
    };
  }

  function computeNightFactor(tod) {
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      if (tod >= 0 && tod <= 1) return tod;
      const h = ((tod % 24) + 24) % 24;
      if (h >= 19.5 || h <= 5.5) return 1.0;
      if (h > 17.5 && h < 19.5) return (h - 17.5) / 2.0;
      if (h > 5.5 && h < 7.5) return 1.0 - (h - 5.5) / 2.0;
      return 0.0;
    }
    if (tod && typeof tod === 'object') {
      if (Number.isFinite(tod.nightFactor)) return THREE.MathUtils.clamp(tod.nightFactor, 0, 1);
      if (Number.isFinite(tod.hour)) return computeNightFactor(tod.hour);
    }
    return 0.0;
  }

  function setTimeOfDay(tod) {
    const nf = computeNightFactor(tod);
    lastNightFactor = nf;
    for (const built of interiors.values()) {
      built.setTimeOfDay(nf);
    }
  }

  // ---------- 4) 地王 72F 黄铜观星望远镜 & 凭栏观景交互控制器 ----------
  const _teleLook = new THREE.Vector3();
  const _teleProj = new THREE.Vector3();
  const teleKeys = new Set();
  const TELE_MAX_PIPS = 6;

  let telescopeActive = false;
  let telescopeState = null;
  let teleHudEl = null;
  let teleFlashEl = null;
  let teleModeBadgeEl = null;
  let teleCompassTrackEl = null;
  let teleHeadingEl = null;
  let teleAltEl = null;
  let teleZoomReadoutEl = null;
  let teleLockChipEl = null;
  let teleLockNameEl = null;
  let teleLockSubEl = null;
  let teleLockDistEl = null;
  let teleZoomBtnsWrapEl = null;
  let telePipButtons = [];
  let teleListenersBound = false;
  let teleDragging = false;
  let teleActivePointerId = null;
  let teleLastPtrX = 0;
  let teleLastPtrY = 0;
  let teleLastWheelAt = 0;
  let teleFlashTimer = null;

  function safeExitTelescopePointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
  }

  function resolveTelescopeConfig(propertyId = 'diwang_72f', opts = {}) {
    const rawId = String(propertyId || currentPropertyId || 'diwang_72f').trim();
    const pid = RESIDENCE_WORLD_SPECS[rawId] && rawId !== 'apt_1802' ? rawId : 'diwang_72f';
    const meta = propertyMeta.get(pid);
    const spec = meta?.resolvedSpec || RESIDENCE_WORLD_SPECS[pid] || RESIDENCE_WORLD_SPECS.diwang_72f;
    const catDef = meta?.catDef || getPropertyDef(pid);
    const [cx, y0, cz] = spec.roomCenter;
    const hw = (spec.roomW || 10) * 0.5;
    const hd = (spec.roomD || 8) * 0.5;
    const vantage = String(opts?.vantage || '').trim().toLowerCase();
    const variant =
      opts?.variant === 'lookout' || opts?.mode === 'lookout'
        ? 'lookout'
        : opts?.variant === 'optical' || opts?.mode === 'optical'
          ? 'optical'
          : pid === 'diwang_72f'
            ? 'optical'
            : 'lookout';

    let eyePos;
    let initTarget;
    let centerYaw = 0;
    let minYaw = -1.65;
    let maxYaw = 1.65;
    let minPitch = -0.72;
    let maxPitch = 0.28;
    let modeTitle = '';
    let districtLabel = catDef?.district || '百里柳江';

    if (pid === 'diwang_72f') {
      // 地王 72F 西南角幕墙外净空（267.5m 高空，0 幕墙与立柱遮挡，200° 横扫河东万象城至柳州火车站）
      eyePos = new THREE.Vector3(cx - 2.4, y0 + 1.50, cz + hd + 1.15);
      initTarget = { x: 166.6, y: 18.0, z: 517.2 }; // 初始直指文惠桥，同时将五星街、风情港、东门、马鞍山尽收眼底
      centerYaw = 0;
      minYaw = -1.72;
      maxYaw = 1.82;
      minPitch = -0.72;
      maxPitch = 0.28;
      modeTitle = variant === 'optical' ? '地王 72F · 黄铜观星望远镜' : '地王 72F · 270° 云端观景台';
      districtLabel = '地王 72F 云端';
    } else if (pid === 'qingyun_studio') {
      eyePos = new THREE.Vector3(cx + 0.25, y0 + 1.65, cz + hd + 0.95);
      initTarget = { x: -263.5, y: 10.0, z: 535.0 }; // 俯瞰青云骑楼屋脊远眺风情港与马鞍山
      centerYaw = 0;
      minYaw = -1.55;
      maxYaw = 1.55;
      minPitch = -0.68;
      maxPitch = 0.28;
      modeTitle = '青云骑楼 · 拱窗凭栏赏景';
      districtLabel = '青云老街';
    } else if (pid === 'yaobu_duplex') {
      const isLoft = vantage === 'loft';
      const eyeY = isLoft ? y0 + 2.64 + 1.68 : y0 + 1.68;
      const eyeZ = isLoft ? cz - 1.35 : cz + 0.55;
      eyePos = new THREE.Vector3(cx + hw + 1.05, eyeY, eyeZ);
      initTarget = { x: 1131.1, y: 24.0, z: -336.7 }; // 东望窑埠古镇龙城阁与蟠龙双塔
      centerYaw = Math.PI * 0.5;
      minYaw = -0.15;
      maxYaw = Math.PI + 0.15;
      minPitch = -0.68;
      maxPitch = 0.28;
      modeTitle = isLoft ? '窑埠复式 2F · 阁楼临江赏景' : '窑埠复式 · 飞檐临江赏景';
      districtLabel = '窑埠古镇';
    } else {
      // fengqing_yacht_cabin
      eyePos = new THREE.Vector3(cx + 0.05, y0 + 1.75, cz + hd + 0.95);
      initTarget = { x: -263.5, y: 10.0, z: 535.0 }; // 正对风情港音乐喷泉与马鞍山云端
      centerYaw = 0;
      minYaw = -1.75;
      maxYaw = 1.75;
      minPitch = -0.55;
      maxPitch = 0.36;
      modeTitle = '风情港私家游艇 · 船尾凭栏赏景';
      districtLabel = '风情港江畔';
    }

    const zoomPresets = variant === 'optical' ? TELESCOPE_ZOOM_OPTICAL : TELESCOPE_ZOOM_LOOKOUT;
    const dx = initTarget.x - eyePos.x;
    const dy = initTarget.y - eyePos.y;
    const dz = initTarget.z - eyePos.z;
    const hDist = Math.max(0.001, Math.hypot(dx, dz));
    const initYaw = THREE.MathUtils.clamp(normalizeAngleNear(Math.atan2(dx, dz), centerYaw), minYaw, maxYaw);
    const initPitch = THREE.MathUtils.clamp(Math.atan2(dy, hDist), minPitch, maxPitch);

    return {
      propertyId: pid,
      variant,
      vantage,
      modeTitle,
      districtLabel,
      shortLabel: catDef?.shortLabel || pid,
      eyePos,
      centerYaw,
      minYaw,
      maxYaw,
      minPitch,
      maxPitch,
      initYaw,
      initPitch,
      zoomPresets,
    };
  }

  function ensureTelescopeHudDom() {
    if (typeof document === 'undefined') return null;
    ensureTelescopeStyles();
    if (teleHudEl) return teleHudEl;

    teleHudEl = document.createElement('div');
    teleHudEl.id = 'lz-telescope-hud';
    teleHudEl.hidden = true;
    teleHudEl.innerHTML = `
      <div class="lz-tele-vignette" aria-hidden="true">${createTelescopeVignetteSvg()}</div>
      <div class="lz-tele-corners" aria-hidden="true">
        <span class="lz-tele-corner tl"></span>
        <span class="lz-tele-corner tr"></span>
        <span class="lz-tele-corner bl"></span>
        <span class="lz-tele-corner br"></span>
      </div>
      <div class="lz-tele-reticle" aria-hidden="true">${createTelescopeReticleSvg()}</div>
      <div class="lz-tele-pips" data-tele-pips></div>
      <div class="lz-tele-top">
        <span class="lz-tele-mode-pill" data-tele-mode-badge>${TELESCOPE_ICON.scope}<span>地王 72F · 黄铜观星望远镜</span></span>
        <div class="lz-tele-compass-wrap" aria-hidden="true">
          <div class="lz-tele-compass-lubber"></div>
          <div class="lz-tele-compass-track" data-tele-compass-track>${buildCompassTapeHtml()}</div>
        </div>
        <span class="lz-tele-heading" data-tele-heading>153° SE</span>
        <span class="lz-tele-sep lz-tele-sep-alt"></span>
        <span class="lz-tele-alt" data-tele-alt>ALT 267.5m</span>
        <span class="lz-tele-zoom-readout" data-tele-zoom-readout>1× · 58°</span>
      </div>
      <div class="lz-tele-lock-chip" data-tele-lock-chip>
        <span class="lz-tele-lock-ico">${TELESCOPE_ICON.target}</span>
        <div class="lz-tele-lock-info">
          <span class="lz-tele-lock-name" data-tele-lock-name>扫描柳州天际线</span>
          <span class="lz-tele-lock-sub" data-tele-lock-sub>拖动瞄准地标</span>
        </div>
        <span class="lz-tele-lock-dist" data-tele-lock-dist>-- m</span>
      </div>
      <div class="lz-tele-bottom">
        <div class="lz-tele-dock">
          <div class="lz-tele-zoom-group" data-tele-zoom-group></div>
          <span class="lz-tele-sep"></span>
          <button type="button" class="lz-tele-btn primary" data-tele-snap>${TELESCOPE_ICON.camera}<span>拍明信片<span class="lz-tele-kbd"> (Space)</span></span></button>
          <button type="button" class="lz-tele-btn ghost" data-tele-exit>${TELESCOPE_ICON.close}<span>退出<span class="lz-tele-kbd"> (Esc / F)</span></span></button>
        </div>
        <div class="lz-tele-hint"><strong>拖拽 / WASD / 方向键</strong> 环视俯瞰 · <strong>滚轮 / Q E / +-</strong> 光学变焦 · <strong>Space</strong> 拍照装裱回家 · <strong>Esc / F</strong> 退出</div>
      </div>
      <div class="lz-tele-flash" data-tele-flash></div>
    `;
    document.body.appendChild(teleHudEl);

    teleFlashEl = teleHudEl.querySelector('[data-tele-flash]');
    teleModeBadgeEl = teleHudEl.querySelector('[data-tele-mode-badge]');
    teleCompassTrackEl = teleHudEl.querySelector('[data-tele-compass-track]');
    teleHeadingEl = teleHudEl.querySelector('[data-tele-heading]');
    teleAltEl = teleHudEl.querySelector('[data-tele-alt]');
    teleZoomReadoutEl = teleHudEl.querySelector('[data-tele-zoom-readout]');
    teleLockChipEl = teleHudEl.querySelector('[data-tele-lock-chip]');
    teleLockNameEl = teleHudEl.querySelector('[data-tele-lock-name]');
    teleLockSubEl = teleHudEl.querySelector('[data-tele-lock-sub]');
    teleLockDistEl = teleHudEl.querySelector('[data-tele-lock-dist]');
    teleZoomBtnsWrapEl = teleHudEl.querySelector('[data-tele-zoom-group]');

    const pipsWrap = teleHudEl.querySelector('[data-tele-pips]');
    telePipButtons = [];
    for (let i = 0; i < TELE_MAX_PIPS; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lz-tele-pip';
      btn.hidden = true;
      btn.innerHTML = `<span class="lz-tele-pip-dot"></span><span data-pip-name></span><span class="lz-tele-pip-dist" data-pip-dist></span>`;
      pipsWrap?.appendChild(btn);
      telePipButtons.push({
        el: btn,
        nameEl: btn.querySelector('[data-pip-name]'),
        distEl: btn.querySelector('[data-pip-dist]'),
        landmarkId: '',
      });
    }

    teleHudEl.addEventListener('click', (e) => {
      const zBtn = e.target.closest('[data-tele-zoom-idx]');
      if (zBtn) {
        const idx = Number(zBtn.getAttribute('data-tele-zoom-idx'));
        if (Number.isFinite(idx)) setTelescopeZoomByIndex(idx);
        return;
      }
      const stepBtn = e.target.closest('[data-tele-zoom-step]');
      if (stepBtn) {
        const delta = Number(stepBtn.getAttribute('data-tele-zoom-step')) || 0;
        if (delta) stepTelescopeZoom(delta);
        return;
      }
      if (e.target.closest('[data-tele-snap]')) {
        captureTelescopePostcard();
        return;
      }
      if (e.target.closest('[data-tele-exit]')) {
        exitTelescopeMode();
        return;
      }
      const pipBtn = e.target.closest('.lz-tele-pip');
      if (pipBtn && pipBtn.dataset.landmarkId) {
        slewToLandmark(pipBtn.dataset.landmarkId);
      }
    });

    return teleHudEl;
  }

  function renderTelescopeZoomButtons() {
    if (!teleZoomBtnsWrapEl || !telescopeState) return;
    const presets = telescopeState.zoomPresets;
    const activeIdx = telescopeState.zoomIndex;
    const pillsHtml = presets
      .map(
        (p, idx) =>
          `<button type="button" class="lz-tele-zbtn${idx === activeIdx ? ' is-active' : ''}" data-tele-zoom-idx="${idx}">${p.mult}×</button>`
      )
      .join('');
    teleZoomBtnsWrapEl.innerHTML = `
      <button type="button" class="lz-tele-zstep" data-tele-zoom-step="-1" title="缩小倍率 (Q / -)">${TELESCOPE_ICON.minus}</button>
      ${pillsHtml}
      <button type="button" class="lz-tele-zstep" data-tele-zoom-step="1" title="放大倍率 (E / +)">${TELESCOPE_ICON.plus}</button>
    `;
  }

  function syncTelescopeZoomButtonsActive() {
    if (!teleZoomBtnsWrapEl || !telescopeState) return;
    const btns = teleZoomBtnsWrapEl.querySelectorAll('[data-tele-zoom-idx]');
    btns.forEach((btn) => {
      const idx = Number(btn.getAttribute('data-tele-zoom-idx'));
      btn.classList.toggle('is-active', idx === telescopeState.zoomIndex);
    });
  }

  function setTelescopeZoomByIndex(idx, { immediate = false, silent = false } = {}) {
    if (!telescopeActive || !telescopeState) return false;
    const presets = telescopeState.zoomPresets;
    const clamped = THREE.MathUtils.clamp(Math.floor(Number(idx) || 0), 0, presets.length - 1);
    const changed = clamped !== telescopeState.zoomIndex;
    telescopeState.zoomIndex = clamped;
    telescopeState.targetFov = presets[clamped].fov;
    if (immediate) {
      telescopeState.fov = telescopeState.targetFov;
      if (engine?.camera) {
        engine.camera.fov = telescopeState.fov;
        engine.camera.updateProjectionMatrix();
      }
    }
    syncTelescopeZoomButtonsActive();
    if (changed && !silent) {
      sound?.playUiClick?.();
    }
    return true;
  }

  function setTelescopeZoom(multOrIndex, opts = {}) {
    if (!telescopeActive || !telescopeState) return false;
    const presets = telescopeState.zoomPresets;
    const val = Number(multOrIndex);
    if (!Number.isFinite(val)) return false;
    const byMult = presets.findIndex((p) => p.mult === val);
    if (byMult >= 0) return setTelescopeZoomByIndex(byMult, opts);
    return setTelescopeZoomByIndex(val, opts);
  }

  function stepTelescopeZoom(delta) {
    if (!telescopeActive || !telescopeState) return false;
    return setTelescopeZoomByIndex(telescopeState.zoomIndex + (delta >= 0 ? 1 : -1));
  }

  function slewToLandmark(landmarkId) {
    if (!telescopeActive || !telescopeState) return false;
    const lm = TELESCOPE_LANDMARKS.find((item) => item.id === landmarkId);
    if (!lm) return false;
    const dx = lm.x - telescopeState.eyePos.x;
    const dy = lm.y - telescopeState.eyePos.y;
    const dz = lm.z - telescopeState.eyePos.z;
    const hDist = Math.max(0.001, Math.hypot(dx, dz));
    const rawYaw = normalizeAngleNear(Math.atan2(dx, dz), telescopeState.centerYaw);
    telescopeState.targetYaw = THREE.MathUtils.clamp(rawYaw, telescopeState.minYaw, telescopeState.maxYaw);
    telescopeState.targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, hDist), telescopeState.minPitch, telescopeState.maxPitch);
    sound?.playUiClick?.();
    return true;
  }

  function applyTelescopeCameraPose() {
    if (!telescopeState || !engine?.camera) return;
    const { eyePos, yaw, pitch, fov } = telescopeState;
    const cp = Math.cos(pitch);
    const fx = Math.sin(yaw) * cp;
    const fy = Math.sin(pitch);
    const fz = Math.cos(yaw) * cp;

    _teleLook.set(eyePos.x + fx * 160, eyePos.y + fy * 160, eyePos.z + fz * 160);
    engine.camera.position.copy(eyePos);
    engine.camera.lookAt(_teleLook);
    if (engine.controls?.target) {
      engine.controls.target.copy(_teleLook);
    }
    if (Math.abs(engine.camera.fov - fov) > 0.02) {
      engine.camera.fov = fov;
      engine.camera.updateProjectionMatrix();
    }
    if (engine.viewmodelPass && engine.viewmodelPass.enabled) {
      engine.viewmodelPass.enabled = false;
    }
  }

  function refreshTelescopeHudOverlay() {
    if (!telescopeActive || !telescopeState || !teleHudEl) return;
    const { eyePos, yaw, pitch, fov, zoomPresets, zoomIndex } = telescopeState;
    const cp = Math.cos(pitch);
    const fx = Math.sin(yaw) * cp;
    const fy = Math.sin(pitch);
    const fz = Math.cos(yaw) * cp;

    // 1) 顶部罗盘与倍率读数
    const bearingDeg = ((Math.atan2(fx, -fz) * 180) / Math.PI + 360) % 360;
    telescopeState.bearingDeg = bearingDeg;
    if (teleCompassTrackEl) {
      teleCompassTrackEl.style.transform = `translate3d(${(-bearingDeg * 2.4).toFixed(1)}px, 0, 0)`;
    }
    if (teleHeadingEl) {
      teleHeadingEl.textContent = formatBearingCompass(bearingDeg);
    }
    if (teleAltEl) {
      teleAltEl.textContent = `ALT ${eyePos.y.toFixed(1)}m`;
    }
    const mult = zoomPresets[zoomIndex]?.mult || 1;
    if (teleZoomReadoutEl) {
      teleZoomReadoutEl.textContent = `${mult}× · ${fov.toFixed(fov < 10 ? 1 : 0)}°`;
    }

    // 2) 柳州地标实景锁定锥判定 + 视野内微标投影
    const coneDeg = THREE.MathUtils.clamp(fov * 0.22, 2.6, 11.5);
    let locked = null;
    let lockedAng = Infinity;
    let closestScan = null;
    let closestScanAng = Infinity;
    const visibleCands = [];

    const vw = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;
    const isOptical = telescopeState.variant === 'optical';
    if (engine?.camera) {
      engine.camera.updateMatrixWorld();
    }

    for (let i = 0; i < TELESCOPE_LANDMARKS.length; i++) {
      const lm = TELESCOPE_LANDMARKS[i];
      const dx = lm.x - eyePos.x;
      const dy = lm.y - eyePos.y;
      const dz = lm.z - eyePos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 75) continue;

      const dot = (dx * fx + dy * fy + dz * fz) / dist;
      const angDeg = Math.acos(THREE.MathUtils.clamp(dot, -1, 1)) * (180 / Math.PI);

      // 仅对在可转角范围内的地标计算锁定/扫描引导
      const lmYaw = normalizeAngleNear(Math.atan2(dx, dz), telescopeState.centerYaw);
      const inSweep = lmYaw >= telescopeState.minYaw - 0.25 && lmYaw <= telescopeState.maxYaw + 0.25;

      if (angDeg <= coneDeg && angDeg < lockedAng) {
        lockedAng = angDeg;
        locked = { ...lm, distanceM: Math.round(dist), angDeg: Number(angDeg.toFixed(2)) };
      }
      if (inSweep && angDeg < closestScanAng) {
        closestScanAng = angDeg;
        closestScan = { ...lm, distanceM: Math.round(dist), lmYaw };
      }

      if (engine?.camera && dot > 0.34) {
        _teleProj.set(lm.x, lm.y, lm.z).project(engine.camera);
        if (_teleProj.z > -1 && _teleProj.z < 1) {
          const sx = (_teleProj.x * 0.5 + 0.5) * vw;
          const sy = (-_teleProj.y * 0.5 + 0.5) * vh;
          const nx = sx / vw;
          const ny = sy / vh;
          const inSafeRect = nx > 0.14 && nx < 0.86 && ny > 0.17 && ny < 0.78;
          const inLens = !isOptical || Math.hypot((nx - 0.5) / 0.40, (ny - 0.5) / 0.40) <= 0.94;
          const clearCenter = Math.hypot(sx - vw * 0.5, sy - vh * 0.5) > 84;
          if (inSafeRect && inLens && clearCenter) {
            visibleCands.push({ lm, dist: Math.round(dist), sx, sy, angDeg });
          }
        }
      }
    }

    telescopeState.lockedLandmark = locked;
    teleHudEl.classList.toggle('has-lock', Boolean(locked));
    if (teleLockChipEl) {
      teleLockChipEl.classList.toggle('is-locked', Boolean(locked));
    }
    if (locked) {
      if (teleLockNameEl) teleLockNameEl.textContent = locked.name;
      if (teleLockSubEl) teleLockSubEl.textContent = `目标已锁定 · ${locked.tag}`;
      if (teleLockDistEl) teleLockDistEl.textContent = formatTelescopeDistance(locked.distanceM);
    } else if (closestScan) {
      const yawDiff = closestScan.lmYaw - yaw;
      const dirHint = Math.abs(yawDiff) < 0.08 ? '微调俯仰' : yawDiff > 0 ? '向左平移' : '向右平移';
      if (teleLockNameEl) teleLockNameEl.textContent = `自由扫描 · 附近：${closestScan.name}`;
      if (teleLockSubEl) teleLockSubEl.textContent = `${dirHint}可锁定该地标`;
      if (teleLockDistEl) teleLockDistEl.textContent = formatTelescopeDistance(closestScan.distanceM);
    } else {
      if (teleLockNameEl) teleLockNameEl.textContent = '柳州全景天际线';
      if (teleLockSubEl) {
        const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
        teleLockSubEl.textContent = isTouchUi ? '单指拖动环视 · 双指捏合变焦' : '拖动或按 WASD 自由环视';
      }
      if (teleLockDistEl) teleLockDistEl.textContent = '-- m';
    }

    // 3) 渲染视野内非重叠地标微标（最多 6 个，点击即可丝滑自动转向）
    visibleCands.sort((a, b) => a.angDeg - b.angDeg);
    const placed = [];
    for (let i = 0; i < visibleCands.length && placed.length < TELE_MAX_PIPS; i++) {
      const c = visibleCands[i];
      if (locked && c.lm.id === locked.id) continue;
      let overlaps = false;
      for (let j = 0; j < placed.length; j++) {
        if (Math.abs(placed[j].sx - c.sx) < 128 && Math.abs(placed[j].sy - c.sy) < 30) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) placed.push(c);
    }
    for (let i = 0; i < telePipButtons.length; i++) {
      const slot = telePipButtons[i];
      const item = placed[i];
      if (!item) {
        if (!slot.el.hidden) slot.el.hidden = true;
        continue;
      }
      if (slot.landmarkId !== item.lm.id) {
        slot.landmarkId = item.lm.id;
        slot.el.dataset.landmarkId = item.lm.id;
        if (slot.nameEl) slot.nameEl.textContent = item.lm.name;
      }
      if (slot.distEl) slot.distEl.textContent = formatTelescopeDistance(item.dist);
      slot.el.style.transform = `translate3d(${Math.round(item.sx)}px, ${Math.round(item.sy)}px, 0) translate(-50%, -50%)`;
      if (slot.el.hidden) slot.el.hidden = false;
    }
  }

  function captureClean16x9DataUrl() {
    const dom = engine?.renderer?.domElement;
    if (!dom) return '';
    try {
      engine?.renderOnce?.({ forceReflection: false, forceShadow: false });
    } catch {
      /* ignore */
    }
    try {
      const srcW = dom.width || dom.clientWidth || 1280;
      const srcH = dom.height || dom.clientHeight || 720;
      if (typeof document !== 'undefined' && srcW > 0 && srcH > 0) {
        const outW = 640;
        const outH = 360;
        const c = document.createElement('canvas');
        c.width = outW;
        c.height = outH;
        const ctx = c.getContext('2d');
        if (ctx) {
          const srcRatio = srcW / srcH;
          const dstRatio = outW / outH;
          let sx = 0;
          let sy = 0;
          let sw = srcW;
          let sh = srcH;
          if (srcRatio > dstRatio) {
            sw = srcH * dstRatio;
            sx = (srcW - sw) * 0.5;
          } else {
            sh = srcW / dstRatio;
            sy = (srcH - sh) * 0.5;
          }
          ctx.drawImage(dom, sx, sy, sw, sh, 0, 0, outW, outH);
          const jpg = c.toDataURL('image/jpeg', 0.86);
          if (jpg && jpg.startsWith('data:image/')) return jpg;
        }
      }
    } catch {
      /* fallback below */
    }
    if (typeof engine?.captureCanvasDataUrl === 'function') {
      return engine.captureCanvasDataUrl('image/jpeg', 0.86) || engine.captureCanvasDataUrl('image/png') || '';
    }
    if (typeof dom.toDataURL === 'function') {
      try {
        return dom.toDataURL('image/jpeg', 0.86);
      } catch {
        return '';
      }
    }
    return '';
  }

  function captureTelescopePostcard() {
    if (!telescopeActive || !telescopeState || disposed) return { ok: false, error: '未处于望远镜观景模式' };
    const st = telescopeState;
    const wasHudHidden = teleHudEl ? teleHudEl.hidden : true;
    let dataUrl = '';
    try {
      if (teleHudEl) teleHudEl.hidden = true;
      dataUrl = captureClean16x9DataUrl();
    } finally {
      if (teleHudEl) teleHudEl.hidden = wasHudHidden;
    }

    if (teleFlashEl) {
      teleFlashEl.classList.add('is-flashing');
      if (teleFlashTimer) clearTimeout(teleFlashTimer);
      teleFlashTimer = setTimeout(() => {
        teleFlashTimer = null;
        teleFlashEl?.classList.remove('is-flashing');
      }, 65);
    }

    if (typeof sound?.playCameraShutter === 'function') {
      sound.playCameraShutter();
    } else {
      sound?.playUiClick?.();
    }

    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      onToast?.('明信片截取失败，请稍后重试', 2200);
      return { ok: false, error: '截图失败' };
    }

    const locked = st.lockedLandmark;
    const zoomMult = st.zoomPresets[st.zoomIndex]?.mult || 1;
    const title = locked
      ? `${st.shortLabel} · ${locked.name} ${zoomMult}×`
      : `${st.shortLabel} · 柳州天际线 ${zoomMult}×`;
    const district = locked ? locked.name : st.districtLabel;
    const entry = {
      id: `scope_${st.propertyId}_${Date.now()}`,
      title: title.slice(0, 32),
      district: String(district || '百里柳江').slice(0, 24),
      dataUrl,
      createdAt: Date.now(),
      takenAt: Date.now(),
    };

    let saved = false;
    if (typeof progressStore?.addSavedPhoto === 'function') {
      const res = progressStore.addSavedPhoto(entry);
      saved = res?.ok !== false;
    } else if (typeof progressStore?.saveScenicPhoto === 'function') {
      const res = progressStore.saveScenicPhoto(entry);
      saved = res?.ok !== false;
    }

    if (saved) {
      syncFromStore();
      const pushPid = currentPropertyId || st.propertyId;
      if (pushPid && !visitingSession) {
        pushOwnHomeStateToNet(pushPid, { force: true });
      }
      onToast?.(
        locked
          ? `已定格「${title}」（${formatTelescopeDistance(locked.distanceM)}），自动装裱至全城 5 套房产照片墙！`
          : `已定格「${title}」，自动装裱至全城 5 套房产照片墙！`,
        3200
      );
    } else {
      onToast?.(`已拍摄「${title}」`, 2400);
    }
    return { ok: true, saved, photo: entry };
  }

  function isTargetInsideTeleControls(target) {
    if (!target || !teleHudEl) return false;
    return Boolean(
      target.closest?.('.lz-tele-top') ||
      target.closest?.('.lz-tele-bottom') ||
      target.closest?.('.lz-tele-pip')
    );
  }

  const onTeleKeyDown = (e) => {
    if (!telescopeActive || !telescopeState) return;
    if (TELESCOPE_BLOCKED_CODES.has(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    if (e.code === 'Escape') {
      exitTelescopeMode();
      return;
    }
    if (e.code === 'KeyF') {
      if (e.repeat) return;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - telescopeState.enteredAtMs < 200) return;
      exitTelescopeMode();
      return;
    }
    if (e.code === 'Space') {
      if (!e.repeat) captureTelescopePostcard();
      return;
    }
    if (e.code === 'KeyE' || e.code === 'Equal' || e.code === 'NumpadAdd' || e.key === '+' || e.key === '=') {
      if (!e.repeat) stepTelescopeZoom(1);
      return;
    }
    if (e.code === 'KeyQ' || e.code === 'Minus' || e.code === 'NumpadSubtract' || e.key === '-' || e.key === '_') {
      if (!e.repeat) stepTelescopeZoom(-1);
      return;
    }
    if (TELESCOPE_PAN_CODES.has(e.code)) {
      teleKeys.add(e.code);
    }
  };

  const onTeleKeyUp = (e) => {
    teleKeys.delete(e.code);
  };

  const onTeleMouseDownGuard = (e) => {
    if (!telescopeActive) return;
    if (isTargetInsideTeleControls(e.target)) return;
    if (e.button === 0 || e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      safeExitTelescopePointerLock();
    }
  };

  const teleTouches = new Map();
  let telePinchAnchorDist = 0;

  const onTelePointerDown = (e) => {
    if (!telescopeActive) return;
    if (isTargetInsideTeleControls(e.target)) return;
    if (e.pointerType === 'touch') {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      safeExitTelescopePointerLock();
      teleTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (teleTouches.size === 2) {
        const pts = Array.from(teleTouches.values());
        telePinchAnchorDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      } else {
        telePinchAnchorDist = 0;
      }
      return;
    }
    if (e.button === 0 || e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      safeExitTelescopePointerLock();
      teleDragging = true;
      teleActivePointerId = e.pointerId;
      teleLastPtrX = e.clientX;
      teleLastPtrY = e.clientY;
    }
  };

  const onTelePointerMove = (e) => {
    if (!telescopeActive || !telescopeState) return;
    const fovScale = THREE.MathUtils.clamp(telescopeState.fov / 58, 0.085, 1.2);
    const sens = 0.0034 * fovScale;
    if (e.pointerType === 'touch' && teleTouches.has(e.pointerId)) {
      if (e.cancelable) e.preventDefault();
      const prev = teleTouches.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (teleTouches.size === 1) {
        telescopeState.targetYaw = THREE.MathUtils.clamp(
          telescopeState.targetYaw - dx * sens * 1.15,
          telescopeState.minYaw,
          telescopeState.maxYaw
        );
        telescopeState.targetPitch = THREE.MathUtils.clamp(
          telescopeState.targetPitch - dy * sens * 1.15,
          telescopeState.minPitch,
          telescopeState.maxPitch
        );
      } else if (teleTouches.size >= 2) {
        const pts = Array.from(teleTouches.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (telePinchAnchorDist > 16 && dist > 16) {
          const scale = dist / telePinchAnchorDist;
          if (scale >= 1.18) {
            stepTelescopeZoom(1);
            telePinchAnchorDist = dist;
          } else if (scale <= 0.84) {
            stepTelescopeZoom(-1);
            telePinchAnchorDist = dist;
          }
        } else {
          telePinchAnchorDist = dist;
        }
      }
      return;
    }
    const isPointerLocked = typeof document !== 'undefined' && Boolean(document.pointerLockElement);
    if (isPointerLocked) {
      const mx = Number(e.movementX) || 0;
      const my = Number(e.movementY) || 0;
      if (mx !== 0 || my !== 0) {
        telescopeState.targetYaw = THREE.MathUtils.clamp(
          telescopeState.targetYaw - mx * sens,
          telescopeState.minYaw,
          telescopeState.maxYaw
        );
        telescopeState.targetPitch = THREE.MathUtils.clamp(
          telescopeState.targetPitch - my * sens,
          telescopeState.minPitch,
          telescopeState.maxPitch
        );
      }
      return;
    }
    if (!teleDragging) return;
    if (teleActivePointerId !== null && e.pointerId !== teleActivePointerId) return;
    const dx = e.clientX - teleLastPtrX;
    const dy = e.clientY - teleLastPtrY;
    teleLastPtrX = e.clientX;
    teleLastPtrY = e.clientY;
    telescopeState.targetYaw = THREE.MathUtils.clamp(
      telescopeState.targetYaw - dx * sens,
      telescopeState.minYaw,
      telescopeState.maxYaw
    );
    telescopeState.targetPitch = THREE.MathUtils.clamp(
      telescopeState.targetPitch - dy * sens,
      telescopeState.minPitch,
      telescopeState.maxPitch
    );
  };

  const onTelePointerUp = (e) => {
    if (teleTouches.has(e.pointerId)) {
      teleTouches.delete(e.pointerId);
      if (teleTouches.size < 2) {
        telePinchAnchorDist = 0;
      } else {
        const pts = Array.from(teleTouches.values());
        telePinchAnchorDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    }
    if (teleActivePointerId === null || e.pointerId === teleActivePointerId) {
      teleDragging = false;
      teleActivePointerId = null;
    }
  };

  const onTeleWheel = (e) => {
    if (!telescopeActive || !telescopeState) return;
    e.preventDefault();
    e.stopPropagation();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - teleLastWheelAt < 85) return;
    teleLastWheelAt = now;
    if (e.deltaY < 0) stepTelescopeZoom(1);
    else if (e.deltaY > 0) stepTelescopeZoom(-1);
  };

  const onTeleContextMenu = (e) => {
    if (telescopeActive) e.preventDefault();
  };

  const onTeleBlur = () => {
    teleKeys.clear();
    teleDragging = false;
    teleActivePointerId = null;
    teleTouches.clear();
    telePinchAnchorDist = 0;
  };

  function setTelescopeListenersBound(on) {
    if (typeof window === 'undefined') return;
    const want = Boolean(on);
    if (want === teleListenersBound) return;
    teleListenersBound = want;
    if (want) {
      window.addEventListener('keydown', onTeleKeyDown, true);
      window.addEventListener('keyup', onTeleKeyUp);
      window.addEventListener('mousedown', onTeleMouseDownGuard, true);
      window.addEventListener('pointerdown', onTelePointerDown, true);
      window.addEventListener('pointermove', onTelePointerMove, { passive: false });
      window.addEventListener('pointerup', onTelePointerUp);
      window.addEventListener('pointercancel', onTelePointerUp);
      window.addEventListener('wheel', onTeleWheel, { passive: false, capture: true });
      window.addEventListener('contextmenu', onTeleContextMenu);
      window.addEventListener('blur', onTeleBlur);
    } else {
      teleTouches.clear();
      telePinchAnchorDist = 0;
      window.removeEventListener('keydown', onTeleKeyDown, true);
      window.removeEventListener('keyup', onTeleKeyUp);
      window.removeEventListener('mousedown', onTeleMouseDownGuard, true);
      window.removeEventListener('pointerdown', onTelePointerDown, true);
      window.removeEventListener('pointermove', onTelePointerMove);
      window.removeEventListener('pointerup', onTelePointerUp);
      window.removeEventListener('pointercancel', onTelePointerUp);
      window.removeEventListener('wheel', onTeleWheel, { capture: true });
      window.removeEventListener('contextmenu', onTeleContextMenu);
      window.removeEventListener('blur', onTeleBlur);
    }
  }

  function enterTelescopeMode(propertyId = 'diwang_72f', opts = {}) {
    if (disposed || !engine?.camera) return false;
    if (telescopeActive) {
      exitTelescopeMode({ silent: true });
    }
    const cfg = resolveTelescopeConfig(propertyId, opts);
    const savedFov = Number(engine.camera.fov) || 62;
    const savedCamPos = engine.camera.position ? engine.camera.position.clone() : null;
    const savedCamQuat = engine.camera.quaternion ? engine.camera.quaternion.clone() : null;
    const savedControlsTarget = engine.controls?.target ? engine.controls.target.clone() : null;
    const savedViewmodelEnabled = engine.viewmodelPass ? Boolean(engine.viewmodelPass.enabled) : null;
    const initZoomIdx = Number.isFinite(Number(opts?.zoomIndex))
      ? THREE.MathUtils.clamp(Math.floor(Number(opts.zoomIndex)), 0, cfg.zoomPresets.length - 1)
      : Number.isFinite(Number(opts?.zoom))
        ? Math.max(0, cfg.zoomPresets.findIndex((p) => p.mult === Number(opts.zoom)))
        : 0;
    const initFov = cfg.zoomPresets[initZoomIdx].fov;

    telescopeState = {
      ...cfg,
      yaw: cfg.initYaw,
      targetYaw: cfg.initYaw,
      pitch: cfg.initPitch,
      targetPitch: cfg.initPitch,
      zoomIndex: initZoomIdx,
      fov: initFov,
      targetFov: initFov,
      bearingDeg: 0,
      lockedLandmark: null,
      savedFov,
      savedCamPos,
      savedCamQuat,
      savedControlsTarget,
      savedViewmodelEnabled,
      enteredAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    telescopeActive = true;
    teleKeys.clear();
    teleDragging = false;
    teleActivePointerId = null;

    safeExitTelescopePointerLock();
    player?.setCameraOverride?.(true);
    player?.setMovementLocked?.(true);
    player?.setInputLocked?.(true);
    if (engine) engine._flight = null;
    if (engine?.viewmodelPass) engine.viewmodelPass.enabled = false;
    sound?.setIndoorMuffle?.(false);

    const hudNode = ensureTelescopeHudDom();
    if (hudNode) {
      hudNode.classList.toggle('is-optical', cfg.variant === 'optical');
      hudNode.classList.toggle('is-lookout', cfg.variant !== 'optical');
      if (teleModeBadgeEl) {
        const ico = cfg.variant === 'optical' ? TELESCOPE_ICON.scope : TELESCOPE_ICON.eye;
        teleModeBadgeEl.innerHTML = `${ico}<span>${escapeTelescopeHtml(cfg.modeTitle)}</span>`;
      }
      renderTelescopeZoomButtons();
      hudNode.hidden = false;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.add('lz-telescope-active');
    }

    setTelescopeListenersBound(true);
    applyTelescopeCameraPose();
    engine.invalidateShadows?.();
    refreshTelescopeHudOverlay();

    if (!opts?.silent) {
      sound?.playUiClick?.();
      onToast?.(
        cfg.variant === 'optical'
          ? '已开启 72F 黄铜观星望远镜 · 滚轮/QE 1×–12× 变焦，Space 拍照装裱回家'
          : `${cfg.modeTitle} · 拖拽/WASD 环视，滚轮/QE 变焦，Space 拍明信片装裱回家`,
        3000
      );
    }
    emitChange('telescope_enter');
    return true;
  }

  function exitTelescopeMode({ silent = false } = {}) {
    if (!telescopeActive) return false;
    const prev = telescopeState;
    try {
      setTelescopeListenersBound(false);
      teleKeys.clear();
      teleDragging = false;
      teleActivePointerId = null;
      if (teleFlashTimer) {
        clearTimeout(teleFlashTimer);
        teleFlashTimer = null;
      }
      if (teleFlashEl) teleFlashEl.classList.remove('is-flashing');
      if (teleHudEl) teleHudEl.hidden = true;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('lz-telescope-active');
      }
      if (engine?.camera) {
        if (prev?.savedCamPos) engine.camera.position.copy(prev.savedCamPos);
        if (prev?.savedCamQuat) engine.camera.quaternion.copy(prev.savedCamQuat);
        if (Number.isFinite(prev?.savedFov)) {
          engine.camera.fov = prev.savedFov;
          engine.camera.updateProjectionMatrix();
        }
      }
      if (engine?.controls?.target && prev?.savedControlsTarget) {
        engine.controls.target.copy(prev.savedControlsTarget);
      }
      if (engine?.viewmodelPass && prev?.savedViewmodelEnabled !== null && prev?.savedViewmodelEnabled !== undefined) {
        engine.viewmodelPass.enabled = prev.savedViewmodelEnabled;
      }
      if (!silent) {
        sound?.playUiClick?.();
      }
    } finally {
      telescopeActive = false;
      telescopeState = null;
      setTelescopeListenersBound(false);
      teleKeys.clear();
      teleDragging = false;
      teleActivePointerId = null;
      if (teleHudEl) teleHudEl.hidden = true;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('lz-telescope-active');
      }
      const curZone = indoorManager?.getCurrentZone?.() || null;
      try {
        sound?.setIndoorMuffle?.(Boolean(curZone?.muffleAudio));
      } catch {
        /* ignore */
      }
      try {
        player?.setMovementLocked?.(false);
      } catch {
        /* ignore */
      }
      try {
        player?.setCameraOverride?.(false);
      } catch {
        /* ignore */
      }
      try {
        player?.setInputLocked?.(false);
      } catch {
        /* ignore */
      }
    }
    emitChange('telescope_exit');
    return true;
  }

  function isTelescopeActive() {
    return Boolean(telescopeActive);
  }

  function getTelescopeState() {
    if (!telescopeActive || !telescopeState) {
      return { active: false };
    }
    return {
      active: true,
      propertyId: telescopeState.propertyId,
      variant: telescopeState.variant,
      vantage: telescopeState.vantage,
      zoom: telescopeState.zoomPresets[telescopeState.zoomIndex]?.mult || 1,
      zoomIndex: telescopeState.zoomIndex,
      zoomLevels: telescopeState.zoomPresets.map((p) => p.mult),
      fov: Number(telescopeState.fov.toFixed(2)),
      targetFov: telescopeState.targetFov,
      yaw: Number(telescopeState.yaw.toFixed(4)),
      pitch: Number(telescopeState.pitch.toFixed(4)),
      bearingDeg: Number((telescopeState.bearingDeg || 0).toFixed(1)),
      camPos: {
        x: Number(telescopeState.eyePos.x.toFixed(2)),
        y: Number(telescopeState.eyePos.y.toFixed(2)),
        z: Number(telescopeState.eyePos.z.toFixed(2)),
      },
      lockedLandmark: telescopeState.lockedLandmark ? { ...telescopeState.lockedLandmark } : null,
    };
  }

  function updateTelescope(safeDt) {
    if (!telescopeActive || !telescopeState) return;
    const fovScale = THREE.MathUtils.clamp(telescopeState.fov / 58, 0.085, 1.2);
    const keyPanSpeed = 1.05 * fovScale;
    const keyTiltSpeed = 0.78 * fovScale;

    let yawInput = 0;
    let pitchInput = 0;
    if (teleKeys.has('KeyA') || teleKeys.has('ArrowLeft')) yawInput += 1;
    if (teleKeys.has('KeyD') || teleKeys.has('ArrowRight')) yawInput -= 1;
    if (teleKeys.has('KeyW') || teleKeys.has('ArrowUp')) pitchInput += 1;
    if (teleKeys.has('KeyS') || teleKeys.has('ArrowDown')) pitchInput -= 1;

    if (yawInput !== 0) {
      telescopeState.targetYaw = THREE.MathUtils.clamp(
        telescopeState.targetYaw + yawInput * keyPanSpeed * safeDt,
        telescopeState.minYaw,
        telescopeState.maxYaw
      );
    }
    if (pitchInput !== 0) {
      telescopeState.targetPitch = THREE.MathUtils.clamp(
        telescopeState.targetPitch + pitchInput * keyTiltSpeed * safeDt,
        telescopeState.minPitch,
        telescopeState.maxPitch
      );
    }

    const damp = 1 - Math.exp(-safeDt * 12.0);
    telescopeState.yaw += (telescopeState.targetYaw - telescopeState.yaw) * damp;
    telescopeState.pitch += (telescopeState.targetPitch - telescopeState.pitch) * damp;
    telescopeState.fov += (telescopeState.targetFov - telescopeState.fov) * damp;
    if (Math.abs(telescopeState.targetFov - telescopeState.fov) < 0.02) {
      telescopeState.fov = telescopeState.targetFov;
    }

    applyTelescopeCameraPose();
    refreshTelescopeHudOverlay();
  }

  let pulseT = 0;
  let yachtWarmCheckAccum = 0;
  function update(dt) {
    if (disposed) return;
    const safeDt = Math.min(0.08, Math.max(0.001, Number(dt) || 0.016));
    if (telescopeActive) {
      updateTelescope(safeDt);
    }
    pulseT += safeDt;
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      const wave = 0.88 + 0.14 * Math.sin(pulseT * 2.4 + i * 1.4);
      b.ringMesh.scale.setScalar(wave);
      b.haloMat.opacity = 0.16 + 0.09 * Math.sin(pulseT * 2.4 + i * 1.4);
    }
    // 仅驱动当前正在身处且可见的地标房产室内动态特效（水族箱活体游鱼/气泡、黑胶唱片机、游艇恒温浴缸）
    if (currentPropertyId && currentPropertyId !== 'apt_1802') {
      const activeBuilt = interiors.get(currentPropertyId);
      if (activeBuilt?.group?.visible && typeof activeBuilt.update === 'function') {
        activeBuilt.update(safeDt);
      }
    }
    // 玩家步行靠近风情港泊岸游艇 55m 内时平滑预热构建，远离 > 110m 且未在游艇内时立即回收显存
    if (player?.getPosition) {
      yachtWarmCheckAccum += safeDt;
      if (yachtWarmCheckAccum >= 0.5) {
        yachtWarmCheckAccum = 0;
        const p = player.getPosition();
        if (p) {
          const px = Array.isArray(p) ? p[0] : p.x;
          const pz = Array.isArray(p) ? p[2] : p.z;
          const ySpec = RESIDENCE_WORLD_SPECS.fengqing_yacht_cabin;
          if (Number.isFinite(px) && Number.isFinite(pz)) {
            const distYacht = Math.hypot(px - ySpec.roomCenter[0], pz - ySpec.roomCenter[2]);
            if (!interiors.has('fengqing_yacht_cabin') && distYacht <= 55) {
              ensurePropertyBuilt('fengqing_yacht_cabin');
            } else if (
              interiors.has('fengqing_yacht_cabin') &&
              currentPropertyId !== 'fengqing_yacht_cabin' &&
              distYacht > 110
            ) {
              evictPropertyInterior('fengqing_yacht_cabin');
            }
          }
        }
      }
    }
  }

  let unsubStore = null;
  if (typeof progressStore?.onChange === 'function') {
    unsubStore = progressStore.onChange(() => {
      syncFromStore();
    });
  }

  let unsubZone = null;
  if (typeof indoorManager?.onZoneChange === 'function') {
    unsubZone = indoorManager.onZoneChange((ev) => {
      if (!ev?.indoors) {
        if (telescopeActive) exitTelescopeMode({ silent: true });
        if (isTransitioningVisit) return;
        const wasVisiting = Boolean(visitingSession);
        visitingSession = null;
        currentPropertyId = '';
        syncHomeRoomPresence('');
        if (wasVisiting) {
          resetSyncCache();
          syncFromStore();
          emitChange('visit_exit');
        }
      } else if (ev?.zone?.id === 'player-apartment') {
        currentPropertyId = 'apt_1802';
        if (interiors.has('fengqing_yacht_cabin')) {
          evictPropertyInterior('fengqing_yacht_cabin');
        }
        syncHomeRoomPresence('apt_1802');
      }
    });
  }

  syncFromStore();

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function dispose() {
    if (disposed) return;
    if (telescopeActive) {
      exitTelescopeMode({ silent: true });
    }
    if (teleHudEl) {
      teleHudEl.remove();
      teleHudEl = null;
    }
    disposed = true;
    unsubStore?.();
    unsubZone?.();
    listeners.clear();
    for (const built of interiors.values()) built.dispose();
    interiors.clear();
    for (const b of beacons) {
      b.ringMat.dispose();
      b.haloMat.dispose();
      safeDisposeInstance(b.group, { removeFromParent: true });
    }
    beacons.length = 0;
    clearGpuCacheMap(_beaconGeoCache);
    pruneUnusedRealEstateCaches();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    root: rootGroup,
    RESIDENCE_WORLD_SPECS,
    PROPERTIES_CATALOG,
    HOME_THEMES,
    AQUARIUM_TIERS,
    HOME_FURNITURE_CATALOG,
    LIMITED_DECOR_CATALOG,
    createPropertyPreviewModel,
    getResidences: () => PROPERTIES_CATALOG,
    getResidenceSpec: (id) => RESIDENCE_WORLD_SPECS[id] || null,
    getPrimaryPropertyId,
    getPrimaryPropertyDef,
    getActivePropertyId,
    getResidenceTransitionMeta,
    findPropertyByPosition,
    getActiveAquariumHandle,
    getZoneIdForProperty,
    getCurrentPropertyId: () => currentPropertyId,
    getActiveHomeKey,
    getActiveHomeBuff,
    applyHomeBuff,
    fetchHostPropertySnapshot,
    getVisitingSession: () => (visitingSession ? { ...visitingSession } : null),
    getPartyState,
    getSnapshot,
    ensurePropertyBuilt,
    syncFromStore,
    buyProperty,
    buyEstate: buyProperty,
    setPrimaryProperty,
    teleportToHome,
    visitFriendHome,
    applyRemoteHomeStateUpdate,
    buildOwnPropertySnapshot,
    pushOwnHomeStateToNet,
    setPartyOpen,
    sendPartyInvite,
    fetchGuestbook,
    sendLuxuryLike,
    setTimeOfDay,
    isTelescopeActive,
    enterTelescopeMode,
    exitTelescopeMode,
    getTelescopeState,
    setTelescopeZoom,
    captureTelescopePostcard,
    update,
    onChange,
    dispose,
  };
}
