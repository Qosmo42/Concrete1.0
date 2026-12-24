import * as THREE from 'three';
import { createDevCollisionVisualizer } from './DevCollisionVisualizer.js';
import { createDevProfiler } from './DevProfiler.js';
import { getCityMapRenderStats } from '../ui/CityMapRenderer.js';
import { VEHICLE_CATALOG } from '../player/VehicleRegistry.js';
import { WEATHER_ORDER, WEATHER_PRESETS } from '../engine/WorldClockAndWeather.js';
import { PROFILE_STORAGE_KEY } from '../game/PlayerProgressStore.js';

/**
 * 网上柳州 · 一站式开发者调试工作台（DevModeStudio）
 *
 * 架构特性：
 * - 100% 按需动态懒加载，普通玩家线上零下载、零运行开销；
 * - 视觉严格遵循《网上柳州》Anime Neo-Pop 设计规范（ui-tokens.css）：
 *   云白卡片 + 炭黑硬描边 + 漫画硬投影 + 荧光青柠(#ccf73a配炭黑字)，零暗黑毛玻璃、零系统 Emoji；
 * - 人机双友好：所有面板操作均收敛至标准 API（window.__LZ_DEV__），一键导出结构化「AI 诊断快照 JSON」，
 *   让开发者可视化调试与 AI/Playwright 自动化巡检共用同一套底座。
 */

const STYLE_ID = 'lz-dev-studio-style';
const PANEL_ID = 'lz-dev-studio';
const BANNER_ID = 'lz-dev-inspect-banner';

const TABS = [
  { id: 'perf', label: '性能' },
  { id: 'collision', label: '碰撞' },
  { id: 'render', label: '渲染' },
  { id: 'world', label: '世界' },
  { id: 'sandbox', label: '沙盒' },
  { id: 'net', label: '联机' },
];

const LANDMARK_LABELS = {
  fengqingPort: '风情港音乐喷泉',
  diwangWuxing: '地王大厦 · 五星街',
  yaobuAncientTown: '窑埠古镇',
  dongmenGate: '东门城楼',
  maanshanYufeng: '马鞍山 · 鱼峰公园',
  jinshajiao: '金沙角人工沙滩',
  xilaiTemple: '西来古寺',
  shiwuEastGate: '石物东门',
  baishaSailPlaza: '白沙风帆广场',
  qingyunBlock: '青云民生市场',
  wenmiao: '柳州文庙',
  industrialMuseum: '柳州工业博物馆',
  liuzhouMuseum: '柳州博物馆',
  liuzhouCityHall: '柳州市政府广场',
  chengzhongWanda: '城中万达广场',
  liuzhouRailwayStation: '柳州火车站',
  gubuXinshidaiHub: '谷埠国际商城',
  liuzhouLibrary: '柳州图书馆',
  polyPlazaComplex: '保利国际中心',
  liuzhouSportsCenter: '柳州体育中心',
  yufengMarketsHub: '鱼峰商业街区',
  playerApartment: '1802 江景公寓',
};

const CSS = `
#${PANEL_ID} {
  position: fixed;
  top: 12px;
  right: 12px;
  width: 404px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  z-index: 62;
  display: flex;
  flex-direction: column;
  background: var(--lz-bg, #f4f6f9);
  color: var(--lz-ink, #14181f);
  font-family: var(--font-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 12px;
  line-height: 1.4;
  border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-lg, 16px);
  box-shadow: var(--lz-shadow-ink-lg, 5px 5px 0 #14181f);
  overflow: hidden;
  user-select: none;
  box-sizing: border-box;
}
#${PANEL_ID} *, #${PANEL_ID} *::before, #${PANEL_ID} *::after {
  box-sizing: border-box;
}
#${PANEL_ID}[hidden] { display: none !important; }
#${PANEL_ID}.dock-left { right: auto; left: 12px; }
#${PANEL_ID}.collapsed {
  width: auto;
  max-height: none;
  border-radius: var(--lz-r-pill, 999px);
  box-shadow: var(--lz-shadow-ink, 3px 3px 0 #14181f);
}
#${PANEL_ID}.collapsed .lzd-quickbar,
#${PANEL_ID}.collapsed .lzd-tabs,
#${PANEL_ID}.collapsed .lzd-body {
  display: none !important;
}
.lzd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
#${PANEL_ID}.collapsed .lzd-head {
  border-bottom: none;
  padding: 6px 10px;
}
.lzd-brand {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.lzd-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  white-space: nowrap;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  font-family: var(--font-display, "Barlow Condensed", sans-serif);
  font-weight: 900;
  font-size: 11px;
  letter-spacing: 0.08em;
}
.lzd-live-strip {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--lz-lime, #ccf73a);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lzd-head-acts {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.lzd-icon-btn {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.12);
  color: var(--lz-white, #ffffff);
  font-size: 11px;
  font-weight: 700;
  transition: background 0.12s ease, transform 0.1s ease;
}
.lzd-icon-btn:hover { background: rgba(255, 255, 255, 0.24); }
.lzd-icon-btn.danger:hover { background: var(--lz-coral, #ff4d5a); color: #fff; }
.lzd-quickbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2px solid var(--lz-ink, #14181f);
  flex-wrap: wrap;
}
.lzd-btn {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--lz-r-sm, 9px);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  transition: transform 0.08s ease, background 0.12s ease;
}
.lzd-btn:hover { background: var(--lz-surface-hover, #e6ebf2); }
.lzd-btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--lz-ink, #14181f); }
.lzd-btn.primary {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
}
.lzd-btn.primary:hover { background: var(--lz-lime-hi, #dbff5c); }
.lzd-btn.active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
}
.lzd-btn.jade {
  background: var(--lz-jade-bg, #e6faf4);
  color: var(--lz-jade-ink, #0c6b58);
  border-color: var(--lz-jade-ink, #0c6b58);
}
.lzd-btn.coral {
  background: #fff0f1;
  color: #b81d2b;
  border-color: #b81d2b;
}
.lzd-btn.sm {
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
  border-radius: 7px;
  box-shadow: 1.5px 1.5px 0 var(--lz-ink, #14181f);
}
.lzd-tabs {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
  padding: 7px 10px;
  background: var(--lz-surface-soft, #eef2f7);
  border-bottom: 2px solid var(--lz-ink, #14181f);
}
.lzd-tab {
  all: unset;
  cursor: pointer;
  text-align: center;
  height: 28px;
  line-height: 28px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--lz-sub, #5b6675);
  background: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
  transition: all 0.12s ease;
}
.lzd-tab:hover { color: var(--lz-ink, #14181f); border-color: var(--lz-ink, #14181f); }
.lzd-tab.active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}
.lzd-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lzd-pane { display: none; flex-direction: column; gap: 10px; }
.lzd-pane.active { display: flex; }
.lzd-card {
  background: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-md, 12px);
  box-shadow: 2.5px 2.5px 0 rgba(20, 24, 31, 0.16);
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.lzd-card-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-weight: 900;
  font-size: 12px;
  color: var(--lz-ink, #14181f);
  letter-spacing: 0.02em;
}
.lzd-sub {
  font-size: 11px;
  color: var(--lz-sub, #5b6675);
}
.lzd-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.lzd-kpi {
  background: var(--lz-surface-soft, #eef2f7);
  border: 1px solid var(--lz-border-soft, #cbd5e1);
  border-radius: 8px;
  padding: 6px 7px;
}
.lzd-kpi small {
  display: block;
  font-size: 10px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
}
.lzd-kpi b {
  display: block;
  margin-top: 2px;
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--lz-ink, #14181f);
}
.lzd-kpi b.warn { color: #d97706; }
.lzd-kpi b.bad { color: #d92638; }
.lzd-kpi b.good { color: #008a6c; }
.lzd-spark {
  width: 100%;
  height: 58px;
  display: block;
  border-radius: 8px;
  background: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
}
.lzd-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.lzd-row-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.lzd-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 11.5px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
}
.lzd-toggle input { accent-color: var(--lz-ink, #14181f); margin: 0; cursor: pointer; }
.lzd-toggle.checked {
  background: var(--lz-lime-soft, #f7fee0);
  border-color: var(--lz-ink, #14181f);
}
.lzd-input {
  height: 28px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1.5px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  font-family: var(--font-mono, monospace);
  font-size: 11.5px;
  outline: none;
  min-width: 0;
}
.lzd-input:focus { background: var(--lz-lime-soft, #f7fee0); }
.lzd-select {
  height: 28px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1.5px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  font-size: 11.5px;
  font-weight: 700;
  outline: none;
}
.lzd-range-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lzd-range-row input[type="range"] {
  flex: 1;
  accent-color: var(--lz-ink, #14181f);
}
.lzd-mono {
  font-family: var(--font-mono, monospace);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
}
.lzd-kv {
  display: grid;
  grid-template-columns: 94px 1fr;
  gap: 3px 8px;
  font-size: 11px;
  user-select: text;
}
.lzd-kv span:nth-child(odd) {
  color: var(--lz-sub, #5b6675);
  font-weight: 700;
}
.lzd-kv span:nth-child(even) {
  font-family: var(--font-mono, monospace);
  word-break: break-all;
  color: var(--lz-ink, #14181f);
}
.lzd-bar-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lzd-bar-item {
  display: grid;
  grid-template-columns: 112px 1fr 56px;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.lzd-bar-name {
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lzd-bar-track {
  height: 8px;
  border-radius: 999px;
  background: var(--lz-surface-soft, #eef2f7);
  overflow: hidden;
  border: 1px solid var(--lz-border-soft, #cbd5e1);
}
.lzd-bar-fill {
  height: 100%;
  background: var(--lz-jade, #00b894);
  border-radius: 999px;
}
.lzd-bar-fill.warn { background: var(--lz-gold, #f59e0b); }
.lzd-bar-fill.bad { background: var(--lz-coral, #ff4d5a); }
.lzd-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 220px;
  overflow-y: auto;
  padding-right: 2px;
}
.lzd-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  background: var(--lz-surface-soft, #eef2f7);
  border: 1px solid var(--lz-border-soft, #cbd5e1);
}
.lzd-list-item-main {
  min-width: 0;
  flex: 1;
}
.lzd-list-item-title {
  font-weight: 700;
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lzd-list-item-meta {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  color: var(--lz-sub, #5b6675);
}
.lzd-log-box {
  max-height: 200px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  user-select: text;
}
.lzd-log-entry {
  padding: 5px 7px;
  border-radius: 7px;
  border-left: 3px solid var(--lz-ink, #14181f);
  background: var(--lz-surface-soft, #eef2f7);
  font-family: var(--font-mono, monospace);
  font-size: 10.5px;
  word-break: break-word;
}
.lzd-log-entry.error { border-left-color: var(--lz-coral, #ff4d5a); background: #fff2f3; }
.lzd-log-entry.warn { border-left-color: var(--lz-gold, #f59e0b); background: #fffbeb; }
.lzd-pill-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  border: 1px solid var(--lz-ink, #14181f);
  background: var(--lz-white, #ffffff);
}
.lzd-pill-tag.ok { background: var(--lz-jade-bg, #e6faf4); color: var(--lz-jade-ink, #0c6b58); border-color: var(--lz-jade-ink, #0c6b58); }
.lzd-pill-tag.bad { background: #fff0f1; color: #b81d2b; border-color: #b81d2b; }
.lzd-pill-tag.lime { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
#${BANNER_ID} {
  position: fixed;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 63;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: var(--lz-r-pill, 999px);
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  font-family: var(--font-ui, sans-serif);
  font-size: 12px;
  font-weight: 800;
  pointer-events: auto;
}
#${BANNER_ID}[hidden] { display: none !important; }
`;

function formatNum(v, digits = 2) {
  return Number.isFinite(Number(v)) ? Number(Number(v).toFixed(digits)) : null;
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function copyTextSafe(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function formatTimeHHMM(hours) {
  const norm = ((Number(hours) || 0) % 24 + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createDevModeStudio(deps) {
  const {
    engine,
    player,
    collision,
    obstacleGrid,
    perfManager,
    streetStreamer,
    cityLights,
    detailCuller,
    worldClock,
    indoorManager,
    progressStore,
    multiplayer,
    remotePlayers,
    hud,
    otherworld,
    fireworkShow,
    maanshanScenic,
    directorStudio,
    opsManager,
    day1Director,
    landmarks,
    presets,
    schools,
    goHome,
    goToPreset,
    setTimeOfDay,
    setWeather,
    setTimeHours,
    resetLocalWeatherLock,
    setDebugProfilerHook,
    setDevSpeedOverride,
    runBenchmark,
    isLocalHost,
    openModals,
  } = deps;

  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const profiler = createDevProfiler({ engine });
  const visualizer = createDevCollisionVisualizer({
    engine,
    player,
    collision,
    obstacleGrid,
    indoorManager,
  });

  // State
  let isOpen = false;
  let isCollapsed = false;
  let dockLeft = false;
  let activeTab = 'perf';
  let inspectMode = false;
  let globalWireframe = false;
  let noclipActive = false;
  let noclipSpeed = 28;
  let devSpeedMul = 1.0;
  let disposed = false;
  let profileSnapshot = null;
  let lastSnapshotJson = '';
  let lastUiRefreshAt = 0;

  const wireframeSaved = new WeakMap();
  const logRing = [];
  const MAX_LOGS = 120;

  function pushLog(level, msg) {
    logRing.push({
      ts: Date.now(),
      level,
      msg: String(msg || '').slice(0, 600),
    });
    if (logRing.length > MAX_LOGS) {
      logRing.splice(0, logRing.length - MAX_LOGS);
    }
  }

  // Non-destructive console interceptor
  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;
  console.error = function (...args) {
    try {
      pushLog('error', args.map((a) => (a instanceof Error ? `${a.message}` : String(a))).join(' '));
    } catch { /* ignore */ }
    return origConsoleError.apply(console, args);
  };
  console.warn = function (...args) {
    try {
      pushLog('warn', args.map((a) => String(a)).join(' '));
    } catch { /* ignore */ }
    return origConsoleWarn.apply(console, args);
  };

  function toast(msg, ms = 2200) {
    if (hud && typeof hud.toast === 'function') {
      hud.toast(`[DEV] ${msg}`, ms);
    }
  }

  // Build Teleport Catalog lazily
  let teleportCatalog = null;
  function buildTeleportCatalog() {
    if (teleportCatalog) return teleportCatalog;
    const list = [];
    const seen = new Set();
    const pushItem = (item) => {
      const key = `${item.kind}:${item.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push(item);
    };

    // 1. Landmarks
    if (landmarks && typeof landmarks === 'object') {
      const box = new THREE.Box3();
      const center = new THREE.Vector3();
      for (const [key, obj] of Object.entries(landmarks)) {
        if (!obj) continue;
        const tp = obj.userData?.teleportPos || obj.userData?.meta?.teleportPos || obj.userData?.pos || null;
        let x = tp && Number.isFinite(tp.x) ? tp.x : null;
        let z = tp && Number.isFinite(tp.z) ? tp.z : null;
        let y = tp && Number.isFinite(tp.y) ? tp.y : null;
        if (x === null || z === null) {
          try {
            box.setFromObject(obj);
            if (!box.isEmpty()) {
              box.getCenter(center);
              x = center.x;
              z = center.z;
            }
          } catch { /* ignore */ }
        }
        if (Number.isFinite(x) && Number.isFinite(z)) {
          pushItem({
            id: key,
            kind: 'landmark',
            tag: '地标',
            label: LANDMARK_LABELS[key] || obj.userData?.label || key,
            x: formatNum(x, 1),
            y: y !== null ? formatNum(y, 1) : null,
            z: formatNum(z, 1),
          });
        }
      }
    }

    // 2. Indoor zones
    const zones = indoorManager?.listZones?.() || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const b = z.bounds;
      const cx = b && Number.isFinite(b.minX) && Number.isFinite(b.maxX) ? (b.minX + b.maxX) * 0.5 : z.exitSpawnPos?.x;
      const cz = b && Number.isFinite(b.minZ) && Number.isFinite(b.maxZ) ? (b.minZ + b.maxZ) * 0.5 : z.exitSpawnPos?.z;
      pushItem({
        id: z.id,
        kind: 'indoor',
        tag: '室内',
        label: z.name || z.id,
        zoneId: z.id,
        x: Number.isFinite(cx) ? formatNum(cx, 1) : 0,
        y: Number.isFinite(z.floorY) ? formatNum(z.floorY, 1) : null,
        z: Number.isFinite(cz) ? formatNum(cz, 1) : 0,
      });
    }

    // 3. Camera presets
    if (Array.isArray(presets)) {
      for (let i = 0; i < presets.length; i++) {
        const p = presets[i];
        if (!p || !Array.isArray(p.target)) continue;
        pushItem({
          id: p.id,
          kind: 'preset',
          tag: '视角',
          label: p.label || p.id,
          presetId: p.id,
          x: formatNum(p.target[0], 1),
          y: formatNum(p.target[1], 1),
          z: formatNum(p.target[2], 1),
        });
      }
    }

    // 4. Schools
    const schoolList = schools?.getSchools?.() || schools?.schools || [];
    if (Array.isArray(schoolList)) {
      for (let i = 0; i < schoolList.length; i++) {
        const sc = schoolList[i];
        const tp = sc?.teleportPos || sc?.gatePos || sc?.pos;
        if (!tp || !Number.isFinite(tp.x) || !Number.isFinite(tp.z)) continue;
        pushItem({
          id: sc.id || `school-${i}`,
          kind: 'school',
          tag: '校园',
          label: sc.name || sc.id || `校园 ${i + 1}`,
          x: formatNum(tp.x, 1),
          y: Number.isFinite(tp.y) ? formatNum(tp.y, 1) : null,
          z: formatNum(tp.z, 1),
        });
      }
    }

    teleportCatalog = list;
    return list;
  }

  // Global Wireframe toggle
  function setGlobalWireframe(on) {
    const next = Boolean(on);
    if (next === globalWireframe) return globalWireframe;
    globalWireframe = next;
    engine.scene.traverse((obj) => {
      if (!obj.isMesh || obj.userData?.isDebugOverlay) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || typeof m.wireframe !== 'boolean') continue;
        if (next) {
          if (!wireframeSaved.has(m)) wireframeSaved.set(m, m.wireframe);
          m.wireframe = true;
        } else if (wireframeSaved.has(m)) {
          m.wireframe = wireframeSaved.get(m);
        }
      }
    });
    return globalWireframe;
  }

  // Noclip free-fly controller
  const noclipKeys = new Set();
  const _ncFwd = new THREE.Vector3();
  const _ncRight = new THREE.Vector3();
  const _ncUp = new THREE.Vector3(0, 1, 0);
  const _ncMove = new THREE.Vector3();
  let ncYaw = 0;
  let ncPitch = -0.15;
  let ncDragging = false;
  let ncLastX = 0;
  let ncLastY = 0;

  function onNcKeyDown(e) {
    if (!noclipActive) return;
    if (isTextInputFocused()) return;
    noclipKeys.add(e.code);
  }
  function onNcKeyUp(e) {
    noclipKeys.delete(e.code);
  }
  function onNcPointerDown(e) {
    if (!noclipActive || inspectMode) return;
    if (e.target !== engine.renderer.domElement) return;
    ncDragging = true;
    ncLastX = e.clientX;
    ncLastY = e.clientY;
  }
  function onNcPointerMove(e) {
    if (!noclipActive || !ncDragging) return;
    const dx = e.clientX - ncLastX;
    const dy = e.clientY - ncLastY;
    ncLastX = e.clientX;
    ncLastY = e.clientY;
    ncYaw -= dx * 0.0045;
    ncPitch = Math.max(-1.42, Math.min(1.42, ncPitch - dy * 0.0045));
  }
  function onNcPointerUp() {
    ncDragging = false;
  }

  function setNoclip(on) {
    const next = Boolean(on);
    if (next === noclipActive) return noclipActive;
    noclipActive = next;
    noclipKeys.clear();
    ncDragging = false;
    if (next) {
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch { /* ignore */ }
      }
      const dir = new THREE.Vector3();
      engine.camera.getWorldDirection(dir);
      ncYaw = Math.atan2(dir.x, dir.z);
      ncPitch = Math.asin(Math.max(-0.98, Math.min(0.98, dir.y)));
      player?.setMovementLocked?.(true);
      player?.setCameraOverride?.(true);
      if (engine.controls) engine.controls.enabled = false;
      toast('穿墙自由飞行 ON（WASD 移动 · Space/E 上升 · Q/C 下降 · 鼠标拖拽转向）', 3600);
    } else {
      player?.setCameraOverride?.(false);
      player?.setMovementLocked?.(false);
      if (player?.position) {
        const px = player.position.x;
        const pz = player.position.z;
        const py = player.position.y;
        player.teleport?.(px, pz, py, { exact: false });
      }
      toast('穿墙自由飞行 OFF');
    }
    syncControlsUI();
    return noclipActive;
  }

  function updateNoclip(dt) {
    if (!noclipActive) return;
    const spd = noclipSpeed * (noclipKeys.has('ShiftLeft') || noclipKeys.has('ShiftRight') ? 2.6 : 1.0);
    const cosP = Math.cos(ncPitch);
    _ncFwd.set(Math.sin(ncYaw) * cosP, Math.sin(ncPitch), Math.cos(ncYaw) * cosP).normalize();
    _ncRight.crossVectors(_ncFwd, _ncUp).normalize();
    _ncMove.set(0, 0, 0);
    if (noclipKeys.has('KeyW') || noclipKeys.has('ArrowUp')) _ncMove.add(_ncFwd);
    if (noclipKeys.has('KeyS') || noclipKeys.has('ArrowDown')) _ncMove.sub(_ncFwd);
    if (noclipKeys.has('KeyD') || noclipKeys.has('ArrowRight')) _ncMove.add(_ncRight);
    if (noclipKeys.has('KeyA') || noclipKeys.has('ArrowLeft')) _ncMove.sub(_ncRight);
    if (noclipKeys.has('Space') || noclipKeys.has('KeyE')) _ncMove.y += 1;
    if (noclipKeys.has('KeyQ') || noclipKeys.has('KeyC') || noclipKeys.has('ControlLeft')) _ncMove.y -= 1;

    if (_ncMove.lengthSq() > 1e-6) {
      _ncMove.normalize().multiplyScalar(spd * dt);
      if (player?.position) {
        player.position.add(_ncMove);
      }
      engine.camera.position.add(_ncMove);
    }
    if (player?.position) {
      engine.camera.position.set(player.position.x, player.position.y + 1.65, player.position.z);
    }
    const lookX = engine.camera.position.x + _ncFwd.x * 16;
    const lookY = engine.camera.position.y + _ncFwd.y * 16;
    const lookZ = engine.camera.position.z + _ncFwd.z * 16;
    engine.camera.lookAt(lookX, lookY, lookZ);
    engine.controls?.target?.set(lookX, lookY, lookZ);
  }

  function isTextInputFocused() {
    const ae = document.activeElement;
    return Boolean(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable));
  }

  // Click-to-Inspect handler
  const inspectBanner = document.createElement('div');
  inspectBanner.id = BANNER_ID;
  inspectBanner.hidden = true;
  inspectBanner.innerHTML = `
    <span>点选检查模式：点击场景任意 3D 物体查看 Mesh / 碰撞属性</span>
    <button type="button" class="lzd-btn sm" data-stop-inspect>退出 (ESC)</button>
  `;
  document.body.appendChild(inspectBanner);

  function setInspectMode(on) {
    inspectMode = Boolean(on);
    inspectBanner.hidden = !inspectMode;
    const canvas = engine?.renderer?.domElement;
    if (canvas) {
      canvas.style.cursor = inspectMode ? 'crosshair' : '';
    }
    if (inspectMode && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    syncControlsUI();
    return inspectMode;
  }

  inspectBanner.querySelector('[data-stop-inspect]').addEventListener('click', () => setInspectMode(false));

  function onCanvasInspectClick(e) {
    if (!inspectMode || disposed) return;
    const canvas = engine?.renderer?.domElement;
    if (!canvas || e.target !== canvas) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const info = visualizer.inspectRayFromNDC(nx, ny);
    if (info) {
      setTab('collision');
      renderInspectorCard();
      toast(`已选中: ${info.name} [${info.layerName}]`, 2400);
    } else {
      renderInspectorCard();
      toast('未命中有效 3D 网格', 1600);
    }
  }

  function onGlobalKeyDown(e) {
    if (disposed) return;
    if (inspectMode && e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setInspectMode(false);
    }
  }

  window.addEventListener('pointerdown', onCanvasInspectClick, true);
  window.addEventListener('keydown', onGlobalKeyDown, true);
  window.addEventListener('keydown', onNcKeyDown);
  window.addEventListener('keyup', onNcKeyUp);
  window.addEventListener('pointerdown', onNcPointerDown);
  window.addEventListener('pointermove', onNcPointerMove);
  window.addEventListener('pointerup', onNcPointerUp);

  // Layer visibility helpers
  function listLayers() {
    const out = [];
    if (!engine || !engine.layers) return out;
    for (const [name, grp] of engine.layers.entries()) {
      let meshes = 0;
      grp.traverse((o) => {
        if (o.isMesh) meshes += 1;
      });
      out.push({
        name,
        visible: Boolean(grp.visible),
        meshCount: meshes,
      });
    }
    return out;
  }

  function setLayerVisible(name, visible) {
    const grp = engine?.layers?.get(name);
    if (!grp) return false;
    grp.visible = Boolean(visible);
    engine.invalidateShadows?.();
    return true;
  }

  function showAllLayers() {
    if (!engine || !engine.layers) return;
    for (const grp of engine.layers.values()) {
      grp.visible = true;
    }
    engine.invalidateShadows?.();
    renderLayerList();
  }

  // Teleport helper
  function teleportToCoords(x, z, y = null, opts = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (indoorManager?.isIndoors?.() && !opts.keepIndoorZone) {
      indoorManager.exitZone({ skipTeleport: true, silent: true });
    }
    let targetY = Number.isFinite(y) ? y : null;
    if (targetY === null && collision) {
      const w = collision.sampleWalkableY?.(x, z, null);
      const t = collision.sampleTerrainY?.(x, z);
      targetY = w && Number.isFinite(w.y) ? w.y : (Number.isFinite(t) ? t : 0);
    }
    if (player && typeof player.teleport === 'function') {
      player.teleport(x, z, targetY, { exitIndoor: true, ...opts });
      detailCuller?.update?.(0, engine.camera, true);
      perfManager?.forceCull?.(engine.controls.target, engine.camera);
      engine.invalidateShadows?.();
      return true;
    }
    return false;
  }

  function teleportByQuery(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return false;
    const list = buildTeleportCatalog();
    const hit =
      list.find((item) => item.id.toLowerCase() === q) ||
      list.find((item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q));
    if (!hit) return false;
    if (hit.kind === 'indoor' && hit.zoneId && indoorManager?.enterZone) {
      return indoorManager.enterZone(hit.zoneId);
    }
    return teleportToCoords(hit.x, hit.z, hit.y);
  }

  // Profile snapshot / restore
  function saveProfileSnapshot() {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      const profile = progressStore?.getProfile ? JSON.parse(JSON.stringify(progressStore.getProfile())) : null;
      profileSnapshot = {
        savedAt: new Date().toISOString(),
        rawStorage: raw,
        profile,
      };
      toast('已保存当前存档测试快照');
      return true;
    } catch (err) {
      pushLog('error', `saveProfileSnapshot failed: ${err?.message || err}`);
      return false;
    }
  }

  function restoreProfileSnapshot() {
    if (!profileSnapshot) {
      toast('尚未保存测试快照');
      return false;
    }
    try {
      if (typeof profileSnapshot.rawStorage === 'string') {
        localStorage.setItem(PROFILE_STORAGE_KEY, profileSnapshot.rawStorage);
      }
      if (profileSnapshot.profile && typeof progressStore?.hydrateFromServer === 'function') {
        progressStore.hydrateFromServer(profileSnapshot.profile, profileSnapshot.profile.residentNo || '');
      }
      toast('已回滚至测试快照');
      return true;
    } catch (err) {
      pushLog('error', `restoreProfileSnapshot failed: ${err?.message || err}`);
      return false;
    }
  }

  // Comprehensive AI-ready diagnostic snapshot
  function getAiSnapshot() {
    const pos = player?.position || engine.camera.position;
    const px = formatNum(pos?.x ?? 0, 2);
    const py = formatNum(pos?.y ?? 0, 2);
    const pz = formatNum(pos?.z ?? 0, 2);
    const yaw = formatNum(player?.getYaw?.() ?? player?.facingYaw ?? 0, 3);

    const terrainY = collision?.sampleTerrainY ? formatNum(collision.sampleTerrainY(px, pz), 2) : null;
    const walkSample = collision?.sampleWalkableY ? collision.sampleWalkableY(px, pz, py) : null;
    const areaInfo = collision?.getLocationInfo ? collision.getLocationInfo(px, pz) : null;
    const inWater = collision?.isInWater ? Boolean(collision.isInWater(px, pz)) : null;
    const inBldg = collision?.isPointInsideAnyBuilding ? Boolean(collision.isPointInsideAnyBuilding(px, pz)) : null;
    const blockedHere = obstacleGrid?.blockedAt ? Boolean(obstacleGrid.blockedAt(px, pz, 0.32, py + 0.15, py + 1.65)) : null;

    const engStats = engine?.getStats?.() || {};
    const renStats = engine?.getRenderStats?.() || {};
    const shadowPrefs = engine?.getShadowPrefs?.() || null;
    const frameSum = profiler.getFrameSummary();
    const memDiff = profiler.getMemoryDiff();
    const shaderAudit = typeof engine?.auditWebGLPrograms === 'function' ? engine.auditWebGLPrograms() : null;
    const minimapStats = getCityMapRenderStats();
    const hiddenLayers = listLayers().filter((l) => !l.visible).map((l) => l.name);
    const colNear = collision?.getDebugSnapshot ? collision.getDebugSnapshot(px, pz, 28) : null;

    const telemetryErrors = window.__LZ_ERROR_TELEMETRY_HANDLE__?.getRecentErrors?.() || [];
    const mergedLogs = [
      ...telemetryErrors.slice(-10).map((e) => ({ ts: e.ts, level: 'telemetry', msg: `${e.source}: ${e.message}` })),
      ...logRing.slice(-15),
    ].slice(-20);

    const curZone = indoorManager?.getCurrentZone?.() || null;

    return {
      schema: 'liuzhou-online-dev-snapshot-v1',
      capturedAt: new Date().toISOString(),
      buildVersion: (typeof window !== 'undefined' && window.__LZ_BUILD_VERSION__) || 'dev',
      url: typeof location !== 'undefined' ? `${location.pathname}${location.search}` : '',
      viewport: typeof window !== 'undefined' ? { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio } : null,
      player: {
        enabled: Boolean(player?.enabled),
        mode: player?.mode || 'foot',
        pos: { x: px, y: py, z: pz },
        yaw,
        speed: formatNum(player?.speed ?? 0, 2),
        noclip: noclipActive,
        speedMul: devSpeedMul,
        indoors: Boolean(indoorManager?.isIndoors?.()),
        indoorZoneId: curZone ? curZone.id : null,
        activeVehicle: player?.activeVehicle || null,
        activeBikeId: player?.getActiveTwoWheelerId?.() || null,
        debugState: player?.getDebugState?.() || null,
        shelter: player?.getShelterState?.() || null,
      },
      camera: {
        pos: [
          formatNum(engine.camera.position.x, 2),
          formatNum(engine.camera.position.y, 2),
          formatNum(engine.camera.position.z, 2),
        ],
        target: engine.controls?.target
          ? [
              formatNum(engine.controls.target.x, 2),
              formatNum(engine.controls.target.y, 2),
              formatNum(engine.controls.target.z, 2),
            ]
          : null,
        fov: formatNum(engine.camera.fov, 1),
      },
      surface: {
        terrainY,
        walkableY: walkSample && Number.isFinite(walkSample.y) ? formatNum(walkSample.y, 2) : null,
        surfaceType: walkSample?.surfaceType || null,
        hitMeshName: walkSample?.hitMeshName || null,
        inWater,
        inBuilding: inBldg,
        blockedAtPlayer: blockedHere,
        areaInfo,
      },
      world: {
        timeOfDay: engine?.getTimeOfDay?.() || 'day',
        timeHours: worldClock?.getTimeHours ? formatNum(worldClock.getTimeHours(), 2) : null,
        weatherId: worldClock?.getWeather?.()?.id || 'clear',
        otherworldEnabled: Boolean(otherworld?.isEnabled?.()),
        otherworldMix: formatNum(otherworld?.getMix?.() ?? 0, 2),
        qualityTier: perfManager?.getQuality?.() || engStats.qualityTier || 'high',
        materialMode: engine?.materials?.mode || 'toon',
      },
      render: {
        fps: frameSum.fps || Math.round(perfManager?.getTelemetry?.()?.fps || 0),
        low1PctFps: frameSum.low1PctFps || null,
        avgFrameMs: frameSum.avgMs || engStats.avgFrameMs || 0,
        p95FrameMs: frameSum.p95Ms || engStats.p95FrameMs || 0,
        maxFrameMs: frameSum.maxMs || engStats.maxFrameMs || 0,
        worstFrameMs: frameSum.worstFrameMs ?? 0,
        slowFramesOver25ms: frameSum.slowFramesOver25ms ?? 0,
        stale: Boolean(frameSum.stale),
        skipRender: Boolean(engine?.isSkipRender?.()),
        drawCalls: renStats.calls ?? engStats.drawCalls ?? 0,
        triangles: renStats.triangles ?? engStats.triangles ?? 0,
        geometries: renStats.geometries ?? 0,
        textures: renStats.textures ?? 0,
        gpuRenderer: renStats.gpuRenderer ?? engStats.gpuRenderer ?? 'unknown',
        isAppleGpu: Boolean(renStats.isAppleGpu ?? engStats.isAppleGpu),
        appleGpuMsaaBypass: Boolean(renStats.appleGpuMsaaBypass ?? engStats.appleGpuMsaaBypass),
        composerMsaaSamples: renStats.composerMsaaSamples ?? engStats.composerMsaaSamples ?? 0,
        smaaEnabled: Boolean(renStats.smaaEnabled ?? engStats.smaaEnabled),
        smaaActive: Boolean(renStats.smaaActive ?? engStats.smaaActive),
        shadowsEnabled: Boolean(shadowPrefs?.shadowsEnabled ?? renStats.shadowsEnabled ?? engine?.getShadowsEnabled?.()),
        shadowsChosen: Boolean(shadowPrefs?.shadowsChosen ?? renStats.shadowsChosen),
        qualityChosen: Boolean(shadowPrefs?.qualityChosen ?? renStats.qualityChosen),
        shadowMapSize: engStats.shadowMapSize ?? 0,
        animeOutlineActive: Boolean(engStats.animeOutlineActive),
        bloomActive: Boolean(engStats.bloomActive),
        waterReflectionActive: Boolean(engStats.waterReflectionActive),
        wireframe: globalWireframe,
        hiddenLayers,
        frameTimings: engine?.getLastFrameTimings?.() || null,
        minimapStats,
        shaderAudit,
      },
      memoryDiff: memDiff,
      profilerTop: profiler.getSystemReport(12),
      streaming: {
        obstacleGrid: obstacleGrid?.stats || null,
        streetStreamer: streetStreamer?.userData?.stats || null,
        cityLights: cityLights?.stats || null,
        collision: collision?.getStats?.() || null,
      },
      inspectedMesh: visualizer.getInspectedInfo(),
      nearbyColliders: colNear
        ? {
            dynamicOBBCount: colNear.dynamicOBBs.length,
            dynamicCircleCount: colNear.dynamicCircles.length,
            wallSegCount: colNear.walls.length,
            gateCount: colNear.gates.length,
            buildingCount: colNear.buildings.length,
            dynamicOBBs: colNear.dynamicOBBs.slice(0, 8).map((o) => ({
              id: o.id,
              tag: o.tag,
              cx: formatNum(o.cx, 2),
              cz: formatNum(o.cz, 2),
              halfW: formatNum(o.halfW, 2),
              halfL: formatNum(o.halfL, 2),
            })),
          }
        : null,
      multiplayer: {
        connected: Boolean(multiplayer?.isConnected?.()),
        onlineCount: Number(multiplayer?.getOnlineCount?.() || 0),
        rttMs: Number(multiplayer?.getRttMs?.() || 0),
        peerCount: Number(remotePlayers?.getCount?.() || 0),
      },
      recentLogs: mergedLogs,
    };
  }

  // Build DOM Workbench
  const panel = document.createElement('aside');
  panel.id = PANEL_ID;
  panel.hidden = true;
  panel.setAttribute('aria-label', '网上柳州开发者调试工作台');
  panel.innerHTML = `
    <div class="lzd-head">
      <div class="lzd-brand">
        <span class="lzd-badge">DEV MODE</span>
        <span class="lzd-live-strip" data-live-strip>60 FPS · 0 DC · (0, 0, 0)</span>
      </div>
      <div class="lzd-head-acts">
        <button type="button" class="lzd-icon-btn" data-act="dock" title="切换左右停靠">停靠</button>
        <button type="button" class="lzd-icon-btn" data-act="collapse" title="折叠为状态胶囊">收起</button>
        <button type="button" class="lzd-icon-btn danger" data-act="close" title="关闭调试模式 (F9)">关闭</button>
      </div>
    </div>

    <div class="lzd-quickbar">
      <button type="button" class="lzd-btn primary sm" data-act="copy-ai">复制 AI 诊断快照</button>
      <button type="button" class="lzd-btn sm" data-act="toggle-inspect">点选物体</button>
      <button type="button" class="lzd-btn sm" data-act="copy-pos">复制坐标</button>
      <button type="button" class="lzd-btn sm" data-act="noclip">穿墙飞行</button>
    </div>

    <div class="lzd-tabs" role="tablist">
      ${TABS.map((t) => `<button type="button" class="lzd-tab${t.id === activeTab ? ' active' : ''}" data-tab="${t.id}" role="tab">${t.label}</button>`).join('')}
    </div>

    <div class="lzd-body">
      <!-- TAB 1: PERF -->
      <section class="lzd-pane active" data-pane="perf">
        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>帧率与实时渲染遥测</span>
            <span class="lzd-pill-tag lime" data-perf-quality>HIGH</span>
          </div>
          <canvas class="lzd-spark" width="368" height="58" data-spark></canvas>
          <div class="lzd-kpi-grid">
            <div class="lzd-kpi"><small>FPS / 1% LOW</small><b data-kpi="fps">--</b></div>
            <div class="lzd-kpi"><small>AVG / P95 MS</small><b data-kpi="framems">--</b></div>
            <div class="lzd-kpi"><small>DRAW CALLS</small><b data-kpi="calls">--</b></div>
            <div class="lzd-kpi"><small>TRIANGLES</small><b data-kpi="tris">--</b></div>
            <div class="lzd-kpi"><small>GEO / TEX</small><b data-kpi="mem">--</b></div>
            <div class="lzd-kpi"><small>CHUNKS / LIGHT</small><b data-kpi="stream">--</b></div>
          </div>
          <div class="lzd-sub lzd-mono" data-perf-tail>SIM -- · RENDER -- · TAIL -- · &gt;25ms: 0 · WORST --</div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>显存泄漏基线对比</span>
            <div class="lzd-row-wrap">
              <button type="button" class="lzd-btn sm primary" data-act="mem-base">记录基线</button>
              <button type="button" class="lzd-btn sm" data-act="run-bench">跑分巡检</button>
            </div>
          </div>
          <div class="lzd-kv" data-mem-diff>
            <span>基线状态</span><span>未记录（点击「记录基线」后进出室内或小游戏观察增量）</span>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>主循环分系统 CPU 耗时 (ms)</span>
            <div class="lzd-row-wrap">
              <label class="lzd-toggle" style="padding:2px 6px"><input type="checkbox" data-prof-toggle checked /><span>采样</span></label>
              <button type="button" class="lzd-btn sm" data-act="prof-reset">清零</button>
            </div>
          </div>
          <div class="lzd-bar-list" data-prof-bars>
            <div class="lzd-sub">正在采集主循环分模块耗时…</div>
          </div>
        </div>
      </section>

      <!-- TAB 2: COLLISION -->
      <section class="lzd-pane" data-pane="collision">
        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>3D 碰撞透视叠加层</span>
            <button type="button" class="lzd-btn sm" data-act="col-all-off">全部关闭</button>
          </div>
          <div class="lzd-row-wrap">
            <label class="lzd-toggle"><input type="checkbox" data-col="obstacleGrid" /><span>障碍体素格</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-col="dynamicOBB" /><span>动态车辆 OBB</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-col="walls" /><span>2D 围墙/建筑</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-col="indoor" /><span>室内障碍盒</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-col="probe" /><span>脚下高度探针</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-col="xray" /><span>透视穿墙看</span></label>
          </div>
          <div class="lzd-range-row">
            <span class="lzd-sub">扫描半径</span>
            <input type="range" min="12" max="70" step="2" value="26" data-col-radius />
            <span class="lzd-mono" data-col-radius-val>26m</span>
          </div>
          <div class="lzd-sub" data-col-counts>体素: 0 · OBB: 0 · 围墙: 0 · 建筑: 0</div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title"><span>脚下实时物理采样</span></div>
          <div class="lzd-kv" data-surface-kv></div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>射线拾取 Mesh 检查器</span>
            <div class="lzd-row-wrap">
              <button type="button" class="lzd-btn sm primary" data-act="toggle-inspect-2">点选</button>
              <button type="button" class="lzd-btn sm" data-act="inspect-hide">显隐</button>
              <button type="button" class="lzd-btn sm" data-act="inspect-copy">复制</button>
              <button type="button" class="lzd-btn sm" data-act="inspect-clear">清除</button>
            </div>
          </div>
          <div class="lzd-kv" data-inspect-kv>
            <span>提示</span><span>点击上方「点选」后，在 3D 画面上点任意建筑/柱子/栏杆/路面</span>
          </div>
        </div>
      </section>

      <!-- TAB 3: RENDER -->
      <section class="lzd-pane" data-pane="render">
        <div class="lzd-card">
          <div class="lzd-card-title"><span>画质档位与着色模式</span></div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-quality="mobile">省电 Mobile</button>
            <button type="button" class="lzd-btn sm" data-quality="balanced">均衡 Balanced</button>
            <button type="button" class="lzd-btn sm" data-quality="high">高画质 High</button>
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-mat-mode="toon">二次元上色 Toon</button>
            <button type="button" class="lzd-btn sm" data-mat-mode="clay">白膜素描 Clay</button>
            <button type="button" class="lzd-btn sm" data-act="refresh-shadows">重绘阴影</button>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title"><span>管线与后处理开关</span></div>
          <div class="lzd-row-wrap">
            <label class="lzd-toggle"><input type="checkbox" data-ren="outline" /><span>漫画描边 Outline</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-ren="bloom" /><span>泛光 Bloom</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-ren="waterRefl" /><span>柳江倒影</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-ren="shadows" /><span>太阳阴影</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-ren="wireframe" /><span>全场景线框</span></label>
            <label class="lzd-toggle"><input type="checkbox" data-ren="skipRender" /><span>跳过 3D 渲染 (No-Render)</span></label>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>WebGL 管线与着色器审计</span>
            <button type="button" class="lzd-btn sm primary" data-act="shader-audit">执行审计</button>
          </div>
          <div class="lzd-kv" data-shader-audit-kv>
            <span>状态</span><span>点击「执行审计」检查 LINK_STATUS 与 256 片元 Uniform 预算</span>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>场景图层开关（二分定位掉帧）</span>
            <button type="button" class="lzd-btn sm" data-act="layers-all">全部显示</button>
          </div>
          <div class="lzd-list" data-layer-list></div>
        </div>
      </section>

      <!-- TAB 4: WORLD -->
      <section class="lzd-pane" data-pane="world">
        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>时间与昼夜强控</span>
            <span class="lzd-mono" data-world-clock>12:00</span>
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-tod="day">白天</button>
            <button type="button" class="lzd-btn sm" data-tod="sunset">黄昏</button>
            <button type="button" class="lzd-btn sm" data-tod="night">蓝调夜景</button>
            <button type="button" class="lzd-btn sm" data-act="world-unlock-env">恢复自动同步</button>
          </div>
          <div class="lzd-range-row">
            <span class="lzd-sub">时钟</span>
            <input type="range" min="0" max="24" step="0.1" value="12" data-time-slider />
            <span class="lzd-mono" data-time-val>12:00</span>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title"><span>天气切换</span></div>
          <div class="lzd-row-wrap" data-weather-btns>
            ${WEATHER_ORDER.map((id) => `<button type="button" class="lzd-btn sm" data-weather="${id}">${escapeHtml(WEATHER_PRESETS[id]?.label || id)}</button>`).join('')}
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title"><span>里世界 · 烟花盛典 · 导演模式</span></div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-act="toggle-otherworld">开关里世界</button>
            <button type="button" class="lzd-btn sm primary" data-act="preview-firework">触发烟花预览</button>
            <button type="button" class="lzd-btn sm" data-act="toggle-drone">导演自由航拍</button>
          </div>
          <div class="lzd-range-row">
            <span class="lzd-sub">巨鲸相位</span>
            <input type="range" min="0" max="1" step="0.02" value="0" data-whale-slider />
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-act="tp-maanshan-summit">马鞍山山顶</button>
            <button type="button" class="lzd-btn sm" data-act="tp-maanshan-cable">风情港索道</button>
            <button type="button" class="lzd-btn sm" data-act="tp-maanshan-north">马鞍山北门</button>
          </div>
        </div>
      </section>

      <!-- TAB 5: SANDBOX -->
      <section class="lzd-pane" data-pane="sandbox">
        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>精准坐标传送</span>
            <div class="lzd-row-wrap">
              <button type="button" class="lzd-btn sm" data-act="unstuck">脱困</button>
              <button type="button" class="lzd-btn sm" data-act="go-home">回家</button>
            </div>
          </div>
          <div class="lzd-row-wrap">
            <input type="number" step="1" class="lzd-input" style="width:82px" placeholder="X" data-tp-x />
            <input type="number" step="1" class="lzd-input" style="width:82px" placeholder="Z" data-tp-z />
            <input type="number" step="0.5" class="lzd-input" style="width:70px" placeholder="Y(可选)" data-tp-y />
            <button type="button" class="lzd-btn sm primary" data-act="tp-go">传送</button>
          </div>
          <input type="search" class="lzd-input" style="width:100%" placeholder="搜索地标 / 室内空间 / 校园 / 机位预设…" data-tp-search />
          <div class="lzd-list" data-tp-list></div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title"><span>移动速度与载具直刷</span></div>
          <div class="lzd-range-row">
            <span class="lzd-sub">步行倍率</span>
            <input type="range" min="1" max="6" step="0.5" value="1" data-speed-slider />
            <span class="lzd-mono" data-speed-val>1.0x</span>
          </div>
          <div class="lzd-range-row">
            <span class="lzd-sub">飞行速度</span>
            <input type="range" min="8" max="120" step="4" value="28" data-nc-speed-slider />
            <span class="lzd-mono" data-nc-speed-val>28 m/s</span>
          </div>
          <div class="lzd-row-wrap">
            <select class="lzd-select" style="flex:1" data-veh-select>
              ${VEHICLE_CATALOG.map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name || v.id)} (${escapeHtml(v.id)})</option>`).join('')}
            </select>
            <button type="button" class="lzd-btn sm primary" data-act="veh-summon">召唤</button>
            <button type="button" class="lzd-btn sm" data-act="veh-recall">召回</button>
          </div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>经济数值与测试存档快照</span>
            <span class="lzd-pill-tag" data-sandbox-env>${isLocalHost ? 'LOCAL' : 'AUTHOR'}</span>
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-act="add-coins">+10万柳币</button>
            <button type="button" class="lzd-btn sm" data-act="add-xp">+5000 经验</button>
            <button type="button" class="lzd-btn sm" data-act="toggle-unlock-all">全解锁试驾</button>
            <button type="button" class="lzd-btn sm" data-act="toggle-inf-coins">无限金币</button>
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm jade" data-act="snap-save">保存测试快照</button>
            <button type="button" class="lzd-btn sm coral" data-act="snap-restore">回滚快照</button>
          </div>
          <div class="lzd-row-wrap">
            <button type="button" class="lzd-btn sm" data-modal="garage">车库</button>
            <button type="button" class="lzd-btn sm" data-modal="realestate">房产</button>
            <button type="button" class="lzd-btn sm" data-modal="boatdock">游船码头</button>
            <button type="button" class="lzd-btn sm" data-modal="fashion">潮牌店</button>
            <button type="button" class="lzd-btn sm" data-modal="lifestyle">生活中心</button>
          </div>
        </div>
      </section>

      <!-- TAB 6: NET & LOG -->
      <section class="lzd-pane" data-pane="net">
        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>多人联机与运营状态</span>
            <div class="lzd-row-wrap">
              <button type="button" class="lzd-btn sm" data-act="mp-reconnect">重连</button>
              <button type="button" class="lzd-btn sm" data-act="mp-save">立即存档</button>
            </div>
          </div>
          <div class="lzd-kv" data-net-kv></div>
        </div>

        <div class="lzd-card">
          <div class="lzd-card-title">
            <span>运行时报错与警告日志</span>
            <div class="lzd-row-wrap">
              <button type="button" class="lzd-btn sm" data-act="logs-copy">复制日志</button>
              <button type="button" class="lzd-btn sm" data-act="logs-clear">清空</button>
            </div>
          </div>
          <div class="lzd-log-box" data-log-box>
            <div class="lzd-sub">暂无警告或报错</div>
          </div>
        </div>
      </section>
    </div>
  `;

  // Prevent canvas / game keybindings from firing while interacting inside panel
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  panel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  panel.addEventListener('keydown', (e) => {
    if (e.code !== 'F9' && e.code !== 'Escape') {
      e.stopPropagation();
    }
  });
  document.body.appendChild(panel);

  // Cache DOM refs
  const liveStripEl = panel.querySelector('[data-live-strip]');
  const sparkCanvas = panel.querySelector('[data-spark]');
  const sparkCtx = sparkCanvas ? sparkCanvas.getContext('2d') : null;
  const kpiFps = panel.querySelector('[data-kpi="fps"]');
  const kpiFrameMs = panel.querySelector('[data-kpi="framems"]');
  const kpiCalls = panel.querySelector('[data-kpi="calls"]');
  const kpiTris = panel.querySelector('[data-kpi="tris"]');
  const kpiMem = panel.querySelector('[data-kpi="mem"]');
  const kpiStream = panel.querySelector('[data-kpi="stream"]');
  const perfTailEl = panel.querySelector('[data-perf-tail]');
  const perfQualityBadge = panel.querySelector('[data-perf-quality]');
  const memDiffEl = panel.querySelector('[data-mem-diff]');
  const profBarsEl = panel.querySelector('[data-prof-bars]');
  const profToggleInput = panel.querySelector('[data-prof-toggle]');
  const colCountsEl = panel.querySelector('[data-col-counts]');
  const colRadiusInput = panel.querySelector('[data-col-radius]');
  const colRadiusVal = panel.querySelector('[data-col-radius-val]');
  const surfaceKvEl = panel.querySelector('[data-surface-kv]');
  const inspectKvEl = panel.querySelector('[data-inspect-kv]');
  const shaderAuditKvEl = panel.querySelector('[data-shader-audit-kv]');
  const layerListEl = panel.querySelector('[data-layer-list]');
  const worldClockEl = panel.querySelector('[data-world-clock]');
  const timeSlider = panel.querySelector('[data-time-slider]');
  const timeValEl = panel.querySelector('[data-time-val]');
  const whaleSlider = panel.querySelector('[data-whale-slider]');
  const tpXInput = panel.querySelector('[data-tp-x]');
  const tpZInput = panel.querySelector('[data-tp-z]');
  const tpYInput = panel.querySelector('[data-tp-y]');
  const tpSearchInput = panel.querySelector('[data-tp-search]');
  const tpListEl = panel.querySelector('[data-tp-list]');
  const speedSlider = panel.querySelector('[data-speed-slider]');
  const speedValEl = panel.querySelector('[data-speed-val]');
  const ncSpeedSlider = panel.querySelector('[data-nc-speed-slider]');
  const ncSpeedValEl = panel.querySelector('[data-nc-speed-val]');
  const vehSelect = panel.querySelector('[data-veh-select]');
  const netKvEl = panel.querySelector('[data-net-kv]');
  const logBoxEl = panel.querySelector('[data-log-box]');

  function setTab(tabId) {
    const valid = TABS.some((t) => t.id === tabId);
    activeTab = valid ? tabId : 'perf';
    panel.querySelectorAll('.lzd-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
    panel.querySelectorAll('.lzd-pane').forEach((sec) => {
      sec.classList.toggle('active', sec.dataset.pane === activeTab);
    });
    if (activeTab === 'render') {
      renderLayerList();
      renderShaderAuditCard();
    }
    if (activeTab === 'sandbox') renderTeleportList();
    if (activeTab === 'collision') renderInspectorCard();
    if (activeTab === 'net') renderNetAndLogs();
  }

  function renderShaderAuditCard(auditResult = null) {
    if (!shaderAuditKvEl) return;
    const ren = engine?.getRenderStats?.() || {};
    const sp = engine?.getShadowPrefs?.() || null;
    const audit = auditResult || (typeof engine?.auditWebGLPrograms === 'function' ? engine.auditWebGLPrograms() : null);
    const msaaDesc = ren.appleGpuMsaaBypass
      ? `Apple Bypass (MSAA=0, SMAA=${ren.smaaActive ? 'ON' : (ren.smaaEnabled ? 'READY' : 'OFF')})`
      : `MSAA=${ren.composerMsaaSamples ?? 0}x (SMAA=${ren.smaaActive ? 'ON' : 'OFF'})`;
    const shadowDesc = sp
      ? `${sp.shadowsEnabled ? 'ON' : 'OFF'} (shadowsChosen=${sp.shadowsChosen ? 'Y' : 'N'}, qualityChosen=${sp.qualityChosen ? 'Y' : 'N'})`
      : (engine?.getShadowsEnabled?.() ? 'ON' : 'OFF');
    if (!audit) {
      shaderAuditKvEl.innerHTML = `
        <span>GPU / AA</span><span>${escapeHtml(ren.gpuRenderer || 'unknown')} · ${escapeHtml(msaaDesc)}</span>
        <span>阴影偏好</span><span>${escapeHtml(shadowDesc)}</span>
        <span>着色器审计</span><span>当前引擎未暴露 auditWebGLPrograms()</span>
      `;
      return;
    }
    const statusText = audit.ok
      ? `PASS (${audit.totalPrograms} progs, 0 failed)`
      : `FAIL (failedLink=${audit.failedLinkCount}, >256frag=${audit.highUniformPrograms.length})`;
    const highList = audit.highUniformPrograms.length
      ? audit.highUniformPrograms.slice(0, 4).map((p) => `${p.name}(${p.fragUniformVectors}v)`).join(', ')
      : `0 (maxObs=${audit.maxObservedFragUniformVectors ?? 0}v)`;
    shaderAuditKvEl.innerHTML = `
      <span>GPU 渲染器</span><span>${escapeHtml(audit.gpuRenderer || ren.gpuRenderer || 'unknown')}${audit.isAppleGpu ? ' [Apple GPU]' : ''}</span>
      <span>抗锯齿策略</span><span>${escapeHtml(msaaDesc)}</span>
      <span>阴影偏好</span><span>${escapeHtml(shadowDesc)}</span>
      <span>LINK 审计</span><span>${escapeHtml(statusText)}</span>
      <span>片元 Uniform</span><span>${escapeHtml(highList)} · 硬件上限 frag=${audit.maxFragUniformVectors} / vert=${audit.maxVertUniformVectors}</span>
    `;
  }

  function renderLayerList() {
    if (!layerListEl) return;
    const layers = listLayers();
    layerListEl.innerHTML = layers
      .map(
        (l) => `
        <div class="lzd-list-item">
          <label style="display:flex;align-items:center;gap:7px;cursor:pointer;flex:1;min-width:0">
            <input type="checkbox" data-layer-cb="${escapeHtml(l.name)}" ${l.visible ? 'checked' : ''} />
            <span class="lzd-list-item-title">${escapeHtml(l.name)}</span>
          </label>
          <span class="lzd-list-item-meta">${l.meshCount} mesh</span>
        </div>`
      )
      .join('');
    layerListEl.querySelectorAll('[data-layer-cb]').forEach((cb) => {
      cb.addEventListener('change', () => {
        setLayerVisible(cb.dataset.layerCb, cb.checked);
      });
    });
  }

  function renderTeleportList() {
    if (!tpListEl) return;
    const q = String(tpSearchInput?.value || '').trim().toLowerCase();
    const list = buildTeleportCatalog().filter((item) => {
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.tag.toLowerCase().includes(q)
      );
    });
    const shown = list.slice(0, 60);
    if (shown.length === 0) {
      tpListEl.innerHTML = `<div class="lzd-sub" style="padding:6px">无匹配地点</div>`;
      return;
    }
    tpListEl.innerHTML = shown
      .map(
        (item, idx) => `
        <div class="lzd-list-item">
          <div class="lzd-list-item-main">
            <div class="lzd-list-item-title"><span class="lzd-pill-tag" style="margin-right:4px">${escapeHtml(item.tag)}</span>${escapeHtml(item.label)}</div>
            <div class="lzd-list-item-meta">x:${item.x} z:${item.z}${item.y !== null ? ` y:${item.y}` : ''}</div>
          </div>
          <button type="button" class="lzd-btn sm" data-tp-idx="${idx}">前往</button>
        </div>`
      )
      .join('');
    tpListEl.querySelectorAll('[data-tp-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = shown[Number(btn.dataset.tpIdx)];
        if (!item) return;
        if (item.kind === 'indoor' && item.zoneId && indoorManager?.enterZone) {
          indoorManager.enterZone(item.zoneId);
          toast(`已进入室内：${item.label}`);
        } else if (item.kind === 'preset' && item.presetId && goToPreset && !player?.enabled) {
          goToPreset(item.presetId, true);
          toast(`已切换机位：${item.label}`);
        } else {
          teleportToCoords(item.x, item.z, item.y);
          toast(`已传送：${item.label}`);
        }
      });
    });
  }

  function renderInspectorCard() {
    if (!inspectKvEl) return;
    const info = visualizer.getInspectedInfo();
    if (!info) {
      inspectKvEl.innerHTML = `<span>提示</span><span>点击上方「点选」后，在 3D 画面上点任意建筑/柱子/栏杆/路面</span>`;
      return;
    }
    const flags = info.userDataFlags || {};
    inspectKvEl.innerHTML = `
      <span>名称 / 类型</span><span>${escapeHtml(info.name)} (${escapeHtml(info.type)}${info.instanceId !== null ? ` #${info.instanceId}` : ''})</span>
      <span>所属图层</span><span>${escapeHtml(info.layerName)}</span>
      <span>层级路径</span><span>${escapeHtml(info.ancestorPath)}</span>
      <span>命中坐标</span><span>(${info.hitPoint.x}, ${info.hitPoint.y}, ${info.hitPoint.z}) · 距 ${info.distance}m</span>
      <span>面数 / 材质</span><span>${info.triangles.toLocaleString()} tris · ${escapeHtml(info.materialType)}</span>
      <span>包围尺寸</span><span>${info.worldSize ? `${info.worldSize.x} × ${info.worldSize.y} × ${info.worldSize.z} m` : '--'}</span>
      <span>显式标记</span><span>obs=${String(flags.obstacle)} · walk=${String(flags.walkable)} · thin=${String(flags.isThinBarrier)}</span>
      <span>分类判定</span><span>障碍=${info.classifiedAsObstacle ? 'YES' : 'NO'} · 可走=${info.classifiedAsWalkable ? 'YES' : 'NO'} · 命中格阻挡=${info.blockedAtHitPoint ? 'BLOCKED' : 'CLEAR'}</span>
    `;
  }

  function renderSparkline(samples) {
    if (!sparkCtx || !sparkCanvas) return;
    const w = sparkCanvas.width;
    const h = sparkCanvas.height;
    sparkCtx.fillStyle = '#14181f';
    sparkCtx.fillRect(0, 0, w, h);

    // 16.67ms (60fps) & 33.33ms (30fps) reference lines
    const maxScale = 44;
    const y60 = h - (16.67 / maxScale) * h;
    const y30 = h - (33.33 / maxScale) * h;
    sparkCtx.strokeStyle = 'rgba(204,247,58,0.28)';
    sparkCtx.lineWidth = 1;
    sparkCtx.beginPath();
    sparkCtx.moveTo(0, y60);
    sparkCtx.lineTo(w, y60);
    sparkCtx.stroke();
    sparkCtx.strokeStyle = 'rgba(255,77,90,0.34)';
    sparkCtx.beginPath();
    sparkCtx.moveTo(0, y30);
    sparkCtx.lineTo(w, y30);
    sparkCtx.stroke();

    if (!samples || samples.length === 0) return;
    const barW = Math.max(2, w / 120);
    const offsetX = w - samples.length * barW;
    for (let i = 0; i < samples.length; i++) {
      const ms = samples[i];
      const bh = Math.min(h - 2, Math.max(2, (ms / maxScale) * h));
      sparkCtx.fillStyle = ms <= 18 ? '#ccf73a' : ms <= 33 ? '#f59e0b' : '#ff4d5a';
      sparkCtx.fillRect(offsetX + i * barW, h - bh, Math.max(1, barW - 0.8), bh);
    }
  }

  function renderNetAndLogs() {
    if (netKvEl) {
      const connected = Boolean(multiplayer?.isConnected?.());
      const mpStatus = window.__LZ_MP__ || {};
      const opsState = opsManager?.getState?.() || {};
      const featFlags = opsState?.features || {};
      const disabledFeats = Object.keys(featFlags).filter((k) => featFlags[k] === false);
      netKvEl.innerHTML = `
        <span>WS 状态</span><span>${connected ? '已连接 (ONLINE)' : '离线 / 本地单机'} · RTT ${Math.round(multiplayer?.getRttMs?.() || 0)} ms</span>
        <span>在线 / 同屏</span><span>全服 ${multiplayer?.getOnlineCount?.() || 0} 人 · 视野 ${remotePlayers?.getCount?.() || 0} 人</span>
        <span>玩家 ID</span><span>${escapeHtml(mpStatus.selfId || 'local')}</span>
        <span>Day1 进度</span><span>${escapeHtml(JSON.stringify(day1Director?.getState?.()?.activeStageId || 'ready'))}</span>
        <span>运营关闭项</span><span>${disabledFeats.length ? escapeHtml(disabledFeats.join(', ')) : '全部开启'}</span>
      `;
    }
    if (logBoxEl) {
      const tel = window.__LZ_ERROR_TELEMETRY_HANDLE__?.getRecentErrors?.() || [];
      const rows = [
        ...tel.map((e) => ({ ts: e.ts, level: 'error', msg: `[${e.source}] ${e.message}` })),
        ...logRing,
      ].sort((a, b) => b.ts - a.ts).slice(0, 40);
      if (rows.length === 0) {
        logBoxEl.innerHTML = `<div class="lzd-sub">暂无运行时警告或报错</div>`;
      } else {
        logBoxEl.innerHTML = rows
          .map((r) => {
            const t = new Date(r.ts).toTimeString().slice(0, 8);
            return `<div class="lzd-log-entry ${r.level === 'error' ? 'error' : 'warn'}">[${t}] ${escapeHtml(r.msg)}</div>`;
          })
          .join('');
      }
    }
  }

  function syncControlsUI() {
    const colSt = visualizer.getState();
    panel.querySelectorAll('[data-col]').forEach((cb) => {
      const k = cb.dataset.col;
      cb.checked = Boolean(colSt[k]);
      cb.closest('.lzd-toggle')?.classList.toggle('checked', cb.checked);
    });
    if (colRadiusInput) colRadiusInput.value = String(colSt.radius);
    if (colRadiusVal) colRadiusVal.textContent = `${colSt.radius}m`;

    const engStats = engine?.getStats?.() || {};
    const renMap = {
      outline: Boolean(engStats.animeOutlineEnabled),
      bloom: Boolean(engStats.bloomEnabled),
      waterRefl: Boolean(engStats.waterReflectionEnabled),
      shadows: Boolean(engine?.getShadowsEnabled?.()),
      wireframe: globalWireframe,
      skipRender: Boolean(engine?.isSkipRender?.()),
    };
    panel.querySelectorAll('[data-ren]').forEach((cb) => {
      const k = cb.dataset.ren;
      cb.checked = Boolean(renMap[k]);
      cb.closest('.lzd-toggle')?.classList.toggle('checked', cb.checked);
    });

    const curQ = perfManager?.getQuality?.() || engStats.qualityTier || 'high';
    panel.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quality === curQ);
    });
    const curMode = engine?.materials?.mode || 'toon';
    panel.querySelectorAll('[data-mat-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.matMode === curMode);
    });

    panel.querySelector('[data-act="toggle-inspect"]')?.classList.toggle('active', inspectMode);
    panel.querySelector('[data-act="toggle-inspect-2"]')?.classList.toggle('active', inspectMode);
    panel.querySelector('[data-act="noclip"]')?.classList.toggle('active', noclipActive);
    panel.querySelector('[data-act="toggle-unlock-all"]')?.classList.toggle('active', Boolean(progressStore?.isUnlockAllMode?.()));
    panel.querySelector('[data-act="toggle-inf-coins"]')?.classList.toggle('active', Boolean(progressStore?.isInfiniteCoins?.()));
    panel.querySelector('[data-act="toggle-otherworld"]')?.classList.toggle('active', Boolean(otherworld?.isEnabled?.()));
  }

  function refreshLiveUI() {
    if (!isOpen || disposed) return;
    const pos = player?.position || engine.camera.position;
    const px = formatNum(pos?.x ?? 0, 1);
    const py = formatNum(pos?.y ?? 0, 1);
    const pz = formatNum(pos?.z ?? 0, 1);
    const renStats = engine?.getRenderStats?.() || {};
    const frameSum = profiler.getFrameSummary();
    const fps = frameSum.fps || Math.round(perfManager?.getTelemetry?.()?.fps || 0);
    const calls = renStats.calls ?? 0;

    if (liveStripEl) {
      liveStripEl.textContent = `${fps} FPS · ${calls} DC · (${px}, ${py}, ${pz})`;
    }
    if (isCollapsed) return;

    if (activeTab === 'perf') {
      renderSparkline(frameSum.samples);
      if (kpiFps) {
        kpiFps.textContent = `${fps} / ${frameSum.low1PctFps || '--'}`;
        kpiFps.className = fps >= 50 ? 'good' : fps >= 30 ? 'warn' : 'bad';
      }
      if (kpiFrameMs) {
        kpiFrameMs.textContent = `${frameSum.avgMs || '--'} / ${frameSum.p95Ms || '--'}`;
        kpiFrameMs.className = frameSum.avgMs <= 18 ? 'good' : frameSum.avgMs <= 33 ? 'warn' : 'bad';
      }
      if (kpiCalls) {
        kpiCalls.textContent = `${calls}`;
        kpiCalls.className = calls <= 220 ? 'good' : calls <= 400 ? 'warn' : 'bad';
      }
      if (kpiTris) {
        const tris = renStats.triangles ?? 0;
        kpiTris.textContent = tris >= 1e6 ? `${(tris / 1e6).toFixed(2)}M` : `${Math.round(tris / 1e3)}K`;
      }
      if (kpiMem) {
        kpiMem.textContent = `${renStats.geometries ?? 0} / ${renStats.textures ?? 0}`;
      }
      if (kpiStream) {
        const st = streetStreamer?.userData?.stats;
        kpiStream.textContent = `${st?.activeChunkCount ?? 0} / ${cityLights?.stats?.active ?? 0}`;
      }
      if (perfQualityBadge) {
        const qTxt = String(perfManager?.getQuality?.() || 'high').toUpperCase();
        perfQualityBadge.textContent = frameSum.stale ? `${qTxt} · STALE` : (frameSum.skipRender ? `${qTxt} · NO-RENDER` : qTxt);
      }
      if (perfTailEl) {
        const ft = frameSum.lastTimings || engine?.getLastFrameTimings?.() || {};
        const mm = frameSum.minimapStats || getCityMapRenderStats();
        const warmNote = frameSum.warmupRemainingMs > 0 ? ` · WARMUP ${(frameSum.warmupRemainingMs / 1000).toFixed(1)}s` : '';
        perfTailEl.textContent =
          `SIM ${(ft.simMs ?? 0).toFixed(1)}ms · REN ${(ft.renderMs ?? 0).toFixed(1)}ms · TAIL ${(ft.tailMs ?? 0).toFixed(1)}ms · MAP ${(mm.lastRedrawMs ?? 0).toFixed(1)}ms · >25ms:${frameSum.slowFramesOver25ms ?? 0} · WORST ${(frameSum.worstFrameMs ?? 0).toFixed(1)}ms${warmNote}`;
      }
      if (memDiffEl) {
        const md = profiler.getMemoryDiff();
        if (!md.hasBaseline) {
          memDiffEl.innerHTML = `<span>当前显存</span><span>Geo ${md.current.geometries} · Tex ${md.current.textures} · Prog ${md.current.programs}${md.current.jsHeapMB !== null ? ` · JS ${md.current.jsHeapMB}MB` : ''}</span>`;
        } else {
          const fmtDelta = (n) => (n > 0 ? `+${n}` : `${n}`);
          memDiffEl.innerHTML = `
            <span>Geometries</span><span>${md.current.geometries} (Δ ${fmtDelta(md.deltaGeometries)})</span>
            <span>Textures</span><span>${md.current.textures} (Δ ${fmtDelta(md.deltaTextures)})</span>
            <span>Programs</span><span>${md.current.programs} (Δ ${fmtDelta(md.deltaPrograms)})</span>
            ${md.deltaJsHeapMB !== null ? `<span>JS Heap</span><span>${md.current.jsHeapMB}MB (Δ ${fmtDelta(md.deltaJsHeapMB)}MB)</span>` : ''}
          `;
        }
      }
      if (profBarsEl) {
        const rows = profiler.getSystemReport(12);
        if (rows.length === 0) {
          profBarsEl.innerHTML = `<div class="lzd-sub">开启上方「采样」后实时统计各模块耗时</div>`;
        } else {
          const maxMs = Math.max(4, rows[0].avgMs);
          profBarsEl.innerHTML = rows
            .map((r) => {
              const pct = Math.min(100, Math.max(2, (r.avgMs / maxMs) * 100));
              const cls = r.avgMs >= 4.5 ? 'bad' : r.avgMs >= 2.0 ? 'warn' : '';
              return `
                <div class="lzd-bar-item">
                  <span class="lzd-bar-name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</span>
                  <div class="lzd-bar-track"><div class="lzd-bar-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div>
                  <span class="lzd-mono" style="text-align:right">${r.avgMs.toFixed(2)}ms</span>
                </div>`;
            })
            .join('');
        }
      }
    } else if (activeTab === 'collision') {
      const colSt = visualizer.getState();
      if (colCountsEl) {
        colCountsEl.textContent = `体素: ${colSt.voxelStats.count}${colSt.voxelStats.truncated ? '+' : ''} · OBB: ${colSt.counts.obbs} · 圆: ${colSt.counts.circles} · 围墙: ${colSt.counts.walls} · 建筑: ${colSt.counts.buildings}`;
      }
      if (surfaceKvEl) {
        const ty = collision?.sampleTerrainY ? formatNum(collision.sampleTerrainY(px, pz), 2) : null;
        const ws = collision?.sampleWalkableY ? collision.sampleWalkableY(px, pz, py) : null;
        const blocked = obstacleGrid?.blockedAt ? obstacleGrid.blockedAt(px, pz, 0.32, py + 0.15, py + 1.65) : false;
        const inW = collision?.isInWater ? collision.isInWater(px, pz) : false;
        const inB = collision?.isPointInsideAnyBuilding ? collision.isPointInsideAnyBuilding(px, pz) : false;
        const sh = player?.getShelterState?.();
        const zone = indoorManager?.getCurrentZone?.();
        surfaceKvEl.innerHTML = `
          <span>玩家坐标</span><span>(${px}, ${py}, ${pz}) · mode=${escapeHtml(player?.mode || 'foot')}</span>
          <span>地形 / 可走面</span><span>terrainY=${ty ?? '--'} · walkableY=${ws && Number.isFinite(ws.y) ? formatNum(ws.y, 2) : '--'}</span>
          <span>路面类型</span><span>${escapeHtml(ws?.surfaceType || '--')} (${escapeHtml(ws?.hitMeshName || '-')})</span>
          <span>当前阻挡</span><span>obsGrid=${blocked ? 'BLOCKED' : 'CLEAR'} · inBldg=${inB ? 'YES' : 'NO'} · inWater=${inW ? 'YES' : 'NO'}</span>
          <span>室内 / 遮蔽</span><span>${zone ? escapeHtml(zone.id) : '室外'} · 遮雨=${sh?.sheltered ? `${formatNum(sh.shelterHeight, 1)}m` : 'NO'}</span>
        `;
      }
    } else if (activeTab === 'world') {
      const hr = worldClock?.getTimeHours ? worldClock.getTimeHours() : 12;
      if (worldClockEl) worldClockEl.textContent = `${formatTimeHHMM(hr)} · ${worldClock?.getWeather?.()?.label || ''}`;
      if (timeValEl) timeValEl.textContent = formatTimeHHMM(hr);
      if (timeSlider && document.activeElement !== timeSlider) {
        timeSlider.value = String(formatNum(hr, 1) ?? 12);
      }
    } else if (activeTab === 'net') {
      renderNetAndLogs();
    }
  }

  // Event bindings inside panel
  panel.querySelectorAll('.lzd-tab').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'close') {
      close();
    } else if (act === 'collapse') {
      setCollapsed(!isCollapsed);
    } else if (act === 'dock') {
      dockLeft = !dockLeft;
      panel.classList.toggle('dock-left', dockLeft);
    } else if (act === 'copy-ai') {
      const snap = getAiSnapshot();
      lastSnapshotJson = JSON.stringify(snap, null, 2);
      copyTextSafe(lastSnapshotJson).then((ok) => {
        toast(ok ? '已复制 AI 诊断快照 JSON 到剪贴板，可直接粘贴分析' : '快照已生成（请查看 window.__LZ_DEV__.getLastSnapshot()）', 3200);
      });
    } else if (act === 'toggle-inspect' || act === 'toggle-inspect-2') {
      setInspectMode(!inspectMode);
    } else if (act === 'copy-pos') {
      const p = player?.position || engine.camera.position;
      const yaw = formatNum(player?.getYaw?.() ?? 0, 3);
      const txt = JSON.stringify({ x: formatNum(p.x, 2), y: formatNum(p.y, 2), z: formatNum(p.z, 2), yaw });
      copyTextSafe(txt).then(() => toast(`已复制坐标: ${txt}`));
    } else if (act === 'noclip') {
      setNoclip(!noclipActive);
    } else if (act === 'mem-base') {
      profiler.captureMemoryBaseline();
      toast('已记录显存基线，接下来可进出室内/小游戏检测增量');
      refreshLiveUI();
    } else if (act === 'run-bench') {
      if (typeof runBenchmark === 'function') {
        toast('开始运行视角跑分巡检（结果将打印到控制台）');
        void runBenchmark();
      }
    } else if (act === 'prof-reset') {
      profiler.reset();
      toast('耗时统计已清零');
    } else if (act === 'col-all-off') {
      visualizer.setOptions({ obstacleGrid: false, dynamicOBB: false, walls: false, indoor: false, probe: false });
      syncControlsUI();
    } else if (act === 'inspect-hide') {
      const vis = visualizer.toggleInspectedVisibility();
      if (vis !== null) {
        renderInspectorCard();
        toast(vis ? '已恢复显示该物体' : '已隐藏该物体');
      }
    } else if (act === 'inspect-copy') {
      const info = visualizer.getInspectedInfo();
      if (info) {
        copyTextSafe(JSON.stringify(info, null, 2)).then(() => toast('已复制选中 Mesh 诊断信息'));
      }
    } else if (act === 'inspect-clear') {
      visualizer.clearInspection();
      renderInspectorCard();
    } else if (act === 'refresh-shadows') {
      engine.invalidateShadows?.();
      toast('已强制刷新阴影贴图');
    } else if (act === 'shader-audit') {
      const res = engine.auditWebGLPrograms?.() || null;
      renderShaderAuditCard(res);
      if (res) {
        toast(
          res.ok
            ? `着色器审计通过：${res.totalPrograms} 个程序，0 链接失败，最大片元 Uniform ${res.maxObservedFragUniformVectors ?? 0}v`
            : `着色器审计异常：failedLink=${res.failedLinkCount}, >256frag=${res.highUniformPrograms.length}`,
          3200
        );
      }
    } else if (act === 'layers-all') {
      showAllLayers();
      toast('已恢复全部图层可见');
    } else if (act === 'world-unlock-env') {
      resetLocalWeatherLock?.();
      toast('已恢复自动昼夜与天气同步');
    } else if (act === 'toggle-otherworld') {
      otherworld?.toggle?.();
      syncControlsUI();
    } else if (act === 'preview-firework') {
      fireworkShow?.triggerLocalPreview?.();
      toast('已触发烟花盛典本地预览');
    } else if (act === 'toggle-drone') {
      void Promise.resolve(directorStudio?.enableCreatorMode?.('lz86', { silent: true })).then(() => {
        directorStudio?.toggleDrone?.();
      });
    } else if (act === 'tp-maanshan-summit') {
      maanshanScenic?.teleportToSummit?.();
      toast('已传送至马鞍山山顶');
    } else if (act === 'tp-maanshan-cable') {
      maanshanScenic?.teleportToFengqingCableway?.();
      toast('已传送至风情港索道');
    } else if (act === 'tp-maanshan-north') {
      maanshanScenic?.teleportToNorthGate?.();
      toast('已传送至马鞍山北门');
    } else if (act === 'unstuck') {
      player?.unstuck?.();
      toast('已执行脱困');
    } else if (act === 'go-home') {
      goHome?.();
      toast('已返回 1802 公寓');
    } else if (act === 'tp-go') {
      const x = Number(tpXInput?.value);
      const z = Number(tpZInput?.value);
      const yRaw = tpYInput?.value;
      const y = yRaw !== '' && yRaw != null ? Number(yRaw) : null;
      if (Number.isFinite(x) && Number.isFinite(z)) {
        teleportToCoords(x, z, Number.isFinite(y) ? y : null);
        toast(`已传送至 (${x}, ${z})`);
      } else {
        toast('请输入有效的 X 和 Z 坐标');
      }
    } else if (act === 'veh-summon') {
      const vid = vehSelect?.value;
      if (vid && player?.summonVehicle) {
        if (!progressStore?.isUnlockAllMode?.() && !progressStore?.isVehicleUnlocked?.(vid)) {
          progressStore?.setUnlockAll?.(true);
        }
        player.summonVehicle(vid, { bypassUnlock: true });
        toast(`已召唤载具：${vid}`);
        syncControlsUI();
      }
    } else if (act === 'veh-recall') {
      player?.recallAllVehicles?.();
      toast('已召回全部载具');
    } else if (act === 'add-coins') {
      progressStore?.addCoins?.(100000, 'dev_mode');
      toast('已增加 100,000 柳币');
    } else if (act === 'add-xp') {
      progressStore?.addXp?.(5000, 'dev_mode');
      toast('已增加 5,000 经验');
    } else if (act === 'toggle-unlock-all') {
      const next = !progressStore?.isUnlockAllMode?.();
      progressStore?.setUnlockAll?.(next);
      syncControlsUI();
      toast(next ? '已开启全解锁试驾模式（不污染云端存档）' : '已关闭全解锁试驾模式');
    } else if (act === 'toggle-inf-coins') {
      const next = !progressStore?.isInfiniteCoins?.();
      progressStore?.setInfiniteCoins?.(next);
      syncControlsUI();
      toast(next ? '无限金币 ON' : '无限金币 OFF');
    } else if (act === 'snap-save') {
      saveProfileSnapshot();
    } else if (act === 'snap-restore') {
      restoreProfileSnapshot();
    } else if (act === 'mp-reconnect') {
      window.__LZ_MP__?.reconnect?.();
      toast('已触发多人联机重连');
    } else if (act === 'mp-save') {
      progressStore?.flushCloudSave?.();
      toast('已触发云端存档同步');
    } else if (act === 'logs-copy') {
      copyTextSafe(JSON.stringify(getAiSnapshot().recentLogs, null, 2)).then(() => toast('已复制近期日志'));
    } else if (act === 'logs-clear') {
      logRing.length = 0;
      window.__LZ_ERROR_TELEMETRY_HANDLE__?.clearRecentErrors?.();
      renderNetAndLogs();
      toast('日志已清空');
    }

    if (btn.dataset.quality) {
      perfManager?.setQuality?.(btn.dataset.quality, { source: 'dev' });
      syncControlsUI();
      toast(`画质切换为 ${btn.dataset.quality}`);
    } else if (btn.dataset.matMode) {
      engine.materials?.setMode?.(btn.dataset.matMode);
      engine.invalidateShadows?.();
      syncControlsUI();
    } else if (btn.dataset.tod) {
      setTimeOfDay?.(btn.dataset.tod);
      toast(`时段已切换：${btn.dataset.tod}`);
    } else if (btn.dataset.weather) {
      setWeather?.(btn.dataset.weather, { lock: true });
      toast(`天气已锁定：${btn.dataset.weather}`);
    } else if (btn.dataset.modal && openModals) {
      const fn = openModals[btn.dataset.modal];
      if (typeof fn === 'function') fn();
    }
  });

  // Checkbox / range bindings
  profToggleInput?.addEventListener('change', () => {
    const on = Boolean(profToggleInput.checked);
    profiler.setEnabled(on);
    setDebugProfilerHook?.(on ? profiler : null);
    profToggleInput.closest('.lzd-toggle')?.classList.toggle('checked', on);
  });

  panel.querySelectorAll('[data-col]').forEach((cb) => {
    cb.addEventListener('change', () => {
      visualizer.setOptions({ [cb.dataset.col]: cb.checked });
      cb.closest('.lzd-toggle')?.classList.toggle('checked', cb.checked);
    });
  });

  colRadiusInput?.addEventListener('input', () => {
    const r = Number(colRadiusInput.value) || 26;
    if (colRadiusVal) colRadiusVal.textContent = `${r}m`;
    visualizer.setOptions({ radius: r });
  });

  panel.querySelectorAll('[data-ren]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const k = cb.dataset.ren;
      const v = cb.checked;
      if (k === 'outline') engine.setAnimeOutlineEnabled?.(v);
      else if (k === 'bloom') engine.setBloomEnabled?.(v);
      else if (k === 'waterRefl') engine.setWaterReflectionEnabled?.(v);
      else if (k === 'shadows') {
        engine.setShadowsEnabled?.(v, { userChosen: true });
        if (activeTab === 'render') renderShaderAuditCard();
      }
      else if (k === 'wireframe') setGlobalWireframe(v);
      else if (k === 'skipRender') {
        engine.setSkipRender?.(v);
        toast(v ? '已启用 No-Render 探针（跳过 3D 渲染以分离 CPU/HUD 耗时）' : '已恢复 3D 渲染');
      }
      cb.closest('.lzd-toggle')?.classList.toggle('checked', v);
    });
  });

  timeSlider?.addEventListener('input', () => {
    const h = Number(timeSlider.value);
    if (timeValEl) timeValEl.textContent = formatTimeHHMM(h);
    setTimeHours?.(h);
  });

  whaleSlider?.addEventListener('input', () => {
    const u = Number(whaleSlider.value);
    otherworld?.setWhalePhase?.(u);
  });

  tpSearchInput?.addEventListener('input', () => renderTeleportList());

  speedSlider?.addEventListener('input', () => {
    devSpeedMul = Number(speedSlider.value) || 1;
    if (speedValEl) speedValEl.textContent = `${devSpeedMul.toFixed(1)}x`;
    setDevSpeedOverride?.(devSpeedMul);
  });

  ncSpeedSlider?.addEventListener('input', () => {
    noclipSpeed = Number(ncSpeedSlider.value) || 28;
    if (ncSpeedValEl) ncSpeedValEl.textContent = `${noclipSpeed} m/s`;
  });

  // Per-frame tick hook (registered only when DevModeStudio is loaded; lightweight when closed)
  const useAfterRenderHook = typeof engine.onAfterRender === 'function';
  const offTick = engine.onTick((dt) => {
    if (disposed) return;
    if (noclipActive) updateNoclip(dt);
    visualizer.update(false);
    if (!useAfterRenderHook) {
      if (profiler.enabled) profiler.onFrame();
      if (isOpen) {
        const now = performance.now();
        if (now - lastUiRefreshAt >= 260) {
          lastUiRefreshAt = now;
          refreshLiveUI();
        }
      }
    }
  });
  const offAfterRender = useAfterRenderHook
    ? engine.onAfterRender(() => {
        if (disposed) return;
        if (profiler.enabled) profiler.onFrame();
        if (isOpen) {
          const now = performance.now();
          if (now - lastUiRefreshAt >= 260) {
            lastUiRefreshAt = now;
            refreshLiveUI();
          }
        }
      })
    : () => {};

  function setCollapsed(val) {
    isCollapsed = Boolean(val);
    panel.classList.toggle('collapsed', isCollapsed);
    const colBtn = panel.querySelector('[data-act="collapse"]');
    if (colBtn) colBtn.textContent = isCollapsed ? '展开' : '收起';
  }

  function open(tab) {
    if (disposed) return;
    isOpen = true;
    panel.hidden = false;
    setCollapsed(false);
    if (tab) setTab(tab);
    const wantProf = Boolean(profToggleInput?.checked);
    profiler.setEnabled(wantProf);
    setDebugProfilerHook?.(wantProf ? profiler : null);
    syncControlsUI();
    if (activeTab === 'render') {
      renderLayerList();
      renderShaderAuditCard();
    }
    if (activeTab === 'sandbox') renderTeleportList();
    refreshLiveUI();
  }

  function close() {
    isOpen = false;
    panel.hidden = true;
    if (inspectMode) setInspectMode(false);
    if (noclipActive) setNoclip(false);
    profiler.setEnabled(false);
    setDebugProfilerHook?.(null);
  }

  function toggle(tab) {
    if (isOpen) close();
    else open(tab);
    return isOpen;
  }

  function dispose() {
    if (disposed) return;
    close();
    disposed = true;
    setGlobalWireframe(false);
    engine.setSkipRender?.(false);
    setDevSpeedOverride?.(1.0);
    offTick();
    offAfterRender();
    visualizer.dispose();
    profiler.dispose();
    window.removeEventListener('pointerdown', onCanvasInspectClick, true);
    window.removeEventListener('keydown', onGlobalKeyDown, true);
    window.removeEventListener('keydown', onNcKeyDown);
    window.removeEventListener('keyup', onNcKeyUp);
    window.removeEventListener('pointerdown', onNcPointerDown);
    window.removeEventListener('pointermove', onNcPointerMove);
    window.removeEventListener('pointerup', onNcPointerUp);
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    panel.remove();
    inspectBanner.remove();
  }

  const api = {
    get isOpen() { return isOpen; },
    get isCollapsed() { return isCollapsed; },
    get activeTab() { return activeTab; },
    get isNoclip() { return noclipActive; },
    get isInspectMode() { return inspectMode; },
    open,
    close,
    toggle,
    setTab,
    setCollapsed,
    setInspectMode,
    setNoclip,
    setSpeedMultiplier(mul) {
      devSpeedMul = Math.max(0.5, Math.min(8, Number(mul) || 1));
      if (speedSlider) speedSlider.value = String(devSpeedMul);
      if (speedValEl) speedValEl.textContent = `${devSpeedMul.toFixed(1)}x`;
      setDevSpeedOverride?.(devSpeedMul);
      return devSpeedMul;
    },
    setCollisionOverlay: (opts) => {
      const res = visualizer.setOptions(opts);
      syncControlsUI();
      return res;
    },
    getCollisionOverlayState: () => visualizer.getState(),
    inspectAtScreen: (nx, ny) => {
      const info = visualizer.inspectRayFromNDC(nx, ny);
      renderInspectorCard();
      return info;
    },
    clearInspection: () => {
      visualizer.clearInspection();
      renderInspectorCard();
    },
    setLayerVisible: (name, vis) => {
      const ok = setLayerVisible(name, vis);
      if (activeTab === 'render') renderLayerList();
      return ok;
    },
    showAllLayers,
    listLayers,
    setWireframe: (on) => {
      const res = setGlobalWireframe(on);
      syncControlsUI();
      return res;
    },
    setSkipRender: (on) => {
      const res = engine?.setSkipRender?.(on) ?? false;
      syncControlsUI();
      return res;
    },
    isSkipRender: () => Boolean(engine?.isSkipRender?.()),
    setShadowsEnabled: (on, opts = { userChosen: true }) => {
      const res = engine?.setShadowsEnabled?.(on, opts) ?? false;
      syncControlsUI();
      if (activeTab === 'render') renderShaderAuditCard();
      return res;
    },
    getShadowPrefs: () => engine?.getShadowPrefs?.() || null,
    auditWebGLPrograms: () => {
      const res = engine?.auditWebGLPrograms?.() || null;
      if (activeTab === 'render') renderShaderAuditCard(res);
      return res;
    },
    getMinimapRenderStats: () => getCityMapRenderStats(),
    teleport: teleportToCoords,
    teleportTo: teleportByQuery,
    listTeleportTargets: () => buildTeleportCatalog(),
    summonVehicle: (id) => {
      if (!progressStore?.isUnlockAllMode?.() && !progressStore?.isVehicleUnlocked?.(id)) {
        progressStore?.setUnlockAll?.(true);
      }
      return player?.summonVehicle?.(id, { bypassUnlock: true }) ?? false;
    },
    saveProfileSnapshot,
    restoreProfileSnapshot,
    setProfilingEnabled: (on) => {
      const next = profiler.setEnabled(on);
      setDebugProfilerHook?.(next ? profiler : null);
      if (profToggleInput) profToggleInput.checked = next;
      return next;
    },
    getProfilerReport: (limit = 20) => profiler.getSystemReport(limit),
    getFrameSummary: () => profiler.getFrameSummary(),
    captureMemoryBaseline: () => profiler.captureMemoryBaseline(),
    getMemoryDiff: () => profiler.getMemoryDiff(),
    getAiSnapshot,
    getLastSnapshot: () => lastSnapshotJson,
    getLogs: () => logRing.slice(),
    clearLogs: () => {
      logRing.length = 0;
      window.__LZ_ERROR_TELEMETRY_HANDLE__?.clearRecentErrors?.();
    },
    dispose,
  };

  if (typeof window !== 'undefined') {
    window.__LZ_DEV__ = api;
  }

  return api;
}
