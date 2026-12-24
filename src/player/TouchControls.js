/**
 * 网上柳州 · 原生移动端多点触控适配层 (src/player/TouchControls.js)
 *
 * 设计原则（零侵入 Pointer Events 适配层）：
 * - 优先看主指针与触点数。触点数缺失的触屏浏览器用触摸事件、悬停能力与精细指针再判断。
 *   支持 URL 覆盖 `?touch=1` / `?touch=0` 以及本地持久化设置 `touchControls: 'auto' | 'on' | 'off'`。
 * - 桌面未启用时完全隐藏 (`hidden`)，0 事件监听、0 每帧 DOM 写入。
 * - 单层多点 Pointer Events 严格按 pointerId 隔离：左半浮动摇杆 + 右半视角拖拽 + 右下三语义动作键互不抢占。
 * - 严格遵循《网上柳州》UI 设计规范（纯线性 20x20 SVG，0 系统 Emoji，0 深色毛玻璃，位于所有 Modal 之下，遇弹窗自动礼让隐藏）。
 */

const PREF_STORAGE_KEY = 'lz_touch_controls_pref_v1';
const STICK_DEADZONE = 0.12;
const STICK_SPRINT_THRESHOLD = 0.85;
const CONTEXT_POLL_INTERVAL = 0.1;

const TC_SVG = {
  chevronN: `<svg class="lz-tc-arr-n" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5L10 8l4.5 4.5"/></svg>`,
  chevronS: `<svg class="lz-tc-arr-s" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 7.5L10 12l4.5-4.5"/></svg>`,
  chevronW: `<svg class="lz-tc-arr-w" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 5.5L8 10l4.5 4.5"/></svg>`,
  chevronE: `<svg class="lz-tc-arr-e" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 5.5L12 10l-4.5 4.5"/></svg>`,
  jump: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.5V4.5"/><path d="M5.5 9L10 4.5 14.5 9"/><path d="M5 17h10"/></svg>`,
  sprint: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.6L4.8 11h4.6l-.8 6.4L15.2 9h-4.6l.6-6.4z"/></svg>`,
  interact: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.2v6.6"/><circle cx="10" cy="13.2" r="3.6"/><path d="M4.2 8.2a6.4 6.4 0 0 1 11.6 0"/></svg>`,
  emote: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.2 11.8a3.2 3.2 0 0 0 5.6 0"/><circle cx="7.6" cy="8.4" r="0.9" fill="currentColor" stroke="none"/><circle cx="12.4" cy="8.4" r="0.9" fill="currentColor" stroke="none"/></svg>`,
  gas: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 16V4"/><path d="M5.2 8.8L10 4l4.8 4.8"/><path d="M6.4 14.2L10 10.6l3.6 3.6"/></svg>`,
  brake: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="4.5" width="11" height="11" rx="2.2"/><path d="M7.5 10h5"/></svg>`,
  drift: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15.5c1.6-4.2 4.4-6.4 9.5-6.8"/><path d="M10.8 5.2l3.8 3.4-3.4 3.8"/><path d="M3.2 11.5h3.2"/></svg>`,
  horn: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.2h2.8l7.4-3.6v10.8L6 11.8H3.2a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1z"/><path d="M15.8 7.5a3.6 3.6 0 0 1 0 5"/></svg>`,
  crouch: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4.5v10.5"/><path d="M5.5 10.5L10 15l4.5-4.5"/><path d="M5 17.2h10"/></svg>`,
  nitro: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M11.6 2.4L4.6 11h4.6l-.8 6.6L15.4 9h-4.6l.8-6.6z"/></svg>`,
  lights: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.2a4.8 4.8 0 0 1 0 9.6H6.2a1.4 1.4 0 0 1-1.4-1.4V6.6a1.4 1.4 0 0 1 1.4-1.4h3.3z"/><path d="M14.2 6.8l2.6-1.1M14.8 10h3M14.2 13.2l2.6 1.1"/></svg>`,
  hazards: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.2L2.6 16h14.8L10 3.2z"/><path d="M10 7.6l-3.4 5.8h6.8L10 7.6z"/></svg>`,
  seat: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.2v7.2a1.8 1.8 0 0 0 1.8 1.8h6.4"/><path d="M14.2 13.2l1.6 3.6M6 13.2l-1 3.6M8.5 8.5h4.8"/></svg>`,
  flag: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 3.2v13.6"/><path d="M4.5 4h10.8l-2.2 3.8 2.2 3.8H4.5"/></svg>`,
  stow: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="8.2" width="13.6" height="8" rx="1.6"/><path d="M10 3.2v7.2M7.2 7.6L10 10.4l2.8-2.8"/></svg>`,
  map: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.2l4.7-1.7 4.6 1.7L17 3.5v11.3l-4.7 1.7-4.6-1.7L3 16.5V5.2z"/><path d="M7.7 3.5v11.3M12.3 5.2v11.3"/></svg>`,
  view: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 10s2.9-4.8 7.8-4.8S17.8 10 17.8 10s-2.9 4.8-7.8 4.8S2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.3"/></svg>`,
  garage: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.4L10 3.2l7.5 5.2v8.2h-2.1v-5.6H4.6v5.6H2.5V8.4z"/><path d="M6.4 13.6h7.2l-.7-1.9H7.1l-.7 1.9zM6.4 13.6v2.2M13.6 13.6v2.2"/></svg>`,
  fullscreen: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5V3.5h4M16.5 7.5V3.5h-4M3.5 12.5v4h4M16.5 12.5v4h-4"/></svg>`,
  fullscreenExit: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 3.5v4h-4M12.5 3.5v4h4M7.5 16.5v-4h-4M12.5 16.5v-4h4"/></svg>`,
  rotate: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="6" width="13" height="8" rx="1.8"/><path d="M13.8 10h.1"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
};

const IOS_FULLSCREEN_TOAST =
  'iPhone 请点浏览器「分享 → 添加到主屏幕」实现真全屏（夸克可在底部菜单切全屏）';

function isDocumentFullscreen() {
  if (typeof document === 'undefined') return false;
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function isIOSLikeClient() {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  const pts = Number(navigator.maxTouchPoints || 0);
  return /iPhone|iPod|iPad/i.test(ua) || (/Macintosh/i.test(ua) && pts > 1);
}

export function isPrimaryTouchDevice(view = globalThis.window) {
  if (!view?.matchMedia?.('(pointer: coarse)').matches) return false;
  if (Number(view.navigator?.maxTouchPoints) > 0) return true;
  // 部分 WebKit 容器能接收多点手势，却把触点数报为 0。
  // 只有同时支持触摸、没有精细指针也不能悬停时才启用，以免覆盖键鼠界面。
  return 'ontouchstart' in view && typeof view.TouchEvent === 'function' &&
    view.matchMedia('(hover: none)').matches && !view.matchMedia('(any-pointer: fine)').matches;
}

function parseUrlTouchOverride(urlParams) {
  let params = urlParams;
  if (!params && typeof window !== 'undefined') {
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      params = null;
    }
  }
  const raw = String(params?.get?.('touch') || '').trim().toLowerCase();
  if (raw === '1' || raw === 'on' || raw === 'true') return 'on';
  if (raw === '0' || raw === 'off' || raw === 'false') return 'off';
  return null;
}

function loadSavedPreference() {
  try {
    const raw = String(localStorage.getItem(PREF_STORAGE_KEY) || '').trim().toLowerCase();
    if (raw === 'auto' || raw === 'on' || raw === 'off') return raw;
  } catch {
    /* ignore */
  }
  return 'auto';
}

function savePreference(pref) {
  try {
    localStorage.setItem(PREF_STORAGE_KEY, pref);
  } catch {
    /* ignore */
  }
}

function shortenInteractLabel(rawLabel, fallback = '互动') {
  const txt = String(rawLabel || '').trim();
  if (!txt) return fallback;
  // Furniture labels include a place name. Keep the action legible on the
  // narrow button even when the place itself contains e.g. "云轨".
  if (/^(坐下|起身|躺下)(?:\s|·|$)/.test(txt)) return txt.slice(0, 2);
  if (txt.includes('高脚椅') && txt.startsWith('落座')) return '坐下';
  if (txt.endsWith('入座摇骰')) return '摇骰';
  if (txt.startsWith('八号球房')) return txt.endsWith('观战') ? '观战' : txt.endsWith('加入对战') ? '加入对战' : '打台球';
  if (txt.startsWith('创作者主机')) return '用电脑';
  if (txt === '查看房主名片') return '看名片';
  if (txt === '查看居民证') return '居民证';
  if (txt.includes('电梯上山')) return '上山';
  if (txt.includes('电梯下山')) return '下山';
  if (txt.includes('乘电梯回到')) return '回家';
  if (txt.includes('领券')) return '领券';
  if (/下车|下小摩托|离车/.test(txt)) return '下车';
  if (/上岸|离船|返坞/.test(txt)) return '上岸';
  if (/上车|驾驶/.test(txt)) return '上车';
  if (/骑行|骑\s/.test(txt)) return '骑行';
  if (/扶起|扶车/.test(txt)) return '扶车';
  if (/进门|进入|回家|进店|进楼/.test(txt)) return '进入';
  if (/出门|离开|退出/.test(txt)) return '出门';
  if (/打卡|咔嚓|合影/.test(txt)) return '打卡';
  if (/云轨|乘车|进站|检票/.test(txt)) return '乘轨';
  if (txt.includes('正在跨江驶来')) return '候船';
  if (/登船|出航|船坞/.test(txt)) return '登船';
  if (/摆摊|出餐|上餐/.test(txt)) return '摆摊';
  if (/钓鱼|垂钓/.test(txt)) return '钓鱼';
  if (/投篮|套圈|五子棋|暗棋/.test(txt)) return '开玩';
  if (/冰箱|黑胶|赏鱼/.test(txt)) return '互动';
  if (/打招呼|打听|对话|聊天/.test(txt)) return '对话';
  if (/报名|冲冲冲/.test(txt)) return '报名';
  if (/优惠|逛店|商店/.test(txt)) return '逛店';
  const clean = txt.replace(/[·（(].*$/, '').trim();
  return clean.length > 4 ? clean.slice(0, 4) : clean || fallback;
}

function rectToObj(el) {
  if (!el || el.hidden || typeof el.getBoundingClientRect !== 'function') return null;
  const cs = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' ? window.getComputedStyle(el) : null;
  if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return null;
  return {
    x: Math.round(r.left),
    y: Math.round(r.top),
    width: Math.round(r.width),
    height: Math.round(r.height),
    left: Math.round(r.left),
    top: Math.round(r.top),
    right: Math.round(r.right),
    bottom: Math.round(r.bottom),
  };
}

function rectsOverlap(a, b, pad = 1) {
  if (!a || !b) return false;
  return a.left < b.right - pad && a.right > b.left + pad && a.top < b.bottom - pad && a.bottom > b.top + pad;
}

export function createTouchControls({
  player,
  getInteractContext = null,
  onToggleMap = null,
  onToggleView = null,
  onToggleGarage = null,
  onToggleEmote = null,
  onStartDriftChallenge = null,
  getVehicleUtilityState = null,
  getWatercraftState = null,
  getMonorailState = null,
  isBlocked = null,
  onPreferenceChange = null,
  onToast = null,
  sound = null,
  urlParams = null,
} = {}) {
  let disposed = false;
  let urlOverride = parseUrlTouchOverride(urlParams);
  let prefMode = loadSavedPreference();
  let active = false;
  let yielded = false;
  let controlMode = 'foot';
  let portraitHintDismissed = false;
  let fullscreenAttempted = false;
  let wasFullscreen = isDocumentFullscreen();
  let localToastTimer = 0;
  let contextTimer = 0;

  let currentInteract = {
    available: false,
    label: '互动',
    source: null,
    execute: null,
    isVehicleExit: false,
  };

  const stick = {
    pointerId: null,
    originX: 0,
    originY: 0,
    restX: 0,
    restY: 0,
    maxR: 46,
    dx: 0,
    dy: 0,
    x: 0,
    y: 0,
    rawMag: 0,
    sprint: false,
    active: false,
    floating: false,
  };

  const look = {
    pointerId: null,
    lastX: 0,
    lastY: 0,
    active: false,
  };

  // 多点按住键映射：pointerId -> { btnName, keyCode, el }
  const heldPointers = new Map();
  // 每类语义键当前被几个手指按住：keyCode -> count
  const heldKeyCounts = new Map();
  // 外部载具/甲板漫步合成方向键跟踪，确保退出/松杆时彻底释放
  const extDirKeys = { KeyW: false, KeyS: false, KeyA: false, KeyD: false, ShiftLeft: false };
  // 防 pointerdown + click 双触发去重表
  const lastTapAt = new Map();
  // 按下即触发的键可能当场打开对话框，浏览器会把同一次松手的 click 送给新遮罩。
  // 只消耗这一次物理点击。下一次按下和键盘、无障碍触发的 click 都照常处理。
  let usedPointer = null;
  function newPress(event) {
    if (event.isPrimary !== false) usedPointer = null;
  }
  function consumeReleasedPress(event) {
    if (usedPointer === null || !event.isTrusted || !event.detail) return;
    if (event.pointerId != null && event.pointerId >= 0 && event.pointerId !== usedPointer) return;
    usedPointer = null;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }

  // DOM 缓存：避免每帧重复写入相同 transform / textContent / className
  const domCache = {
    yielded: null,
    controlMode: '',
    stickTransform: '',
    knobTransform: '',
    stickActive: false,
    stickSprint: false,
    portraitVisible: null,
    interactSig: '',
    viewLocked: null,
    viewFirst: null,
    fullscreenOn: null,
    driftLabel: '',
    sprintLit: false,
    crouchSig: '',
    vehUtilSig: '',
  };

  // ---------- 创建轻潮漫画风触控 DOM ----------
  const root = document.createElement('div');
  root.id = 'lz-touch-controls';
  root.hidden = true;
  root.dataset.tcMode = 'foot';
  root.innerHTML = `
    <div id="lz-touch-stage">
      <div class="lz-tc-left-zone" data-touch-left-zone="1">
        <div id="lz-touch-stick" class="lz-tc-stick" data-touch-stick="1" aria-label="移动摇杆">
          <div class="lz-tc-stick-ring"></div>
          <div class="lz-tc-stick-arrows">
            ${TC_SVG.chevronN}${TC_SVG.chevronS}${TC_SVG.chevronW}${TC_SVG.chevronE}
          </div>
          <span class="lz-tc-stick-badge">冲刺</span>
          <div class="lz-tc-knob" data-touch-knob="1"></div>
        </div>
      </div>
      <div id="lz-touch-look" class="lz-tc-look-zone" data-touch-look="1" aria-label="视角旋转区"></div>
    </div>

    <div id="lz-touch-hud">
      <div id="lz-touch-portrait-hint" class="lz-tc-portrait-hint" data-touch-portrait-hint hidden role="status">
        <span class="lz-tc-ph-ico">${TC_SVG.rotate}</span>
        <span>横屏游玩视野更佳</span>
        <button type="button" class="lz-tc-ph-close" data-touch-dismiss-portrait aria-label="关闭横屏提示">${TC_SVG.close}</button>
      </div>

      <div id="lz-touch-toggles" class="lz-tc-toggles" data-touch-toggles>
        <button type="button" class="lz-tc-pill" data-touch-btn="map" aria-label="打开全城地图">${TC_SVG.map}<span>地图</span></button>
        <button type="button" class="lz-tc-pill" data-touch-btn="view" aria-label="切换视角">${TC_SVG.view}<span data-touch-view-lbl>视角</span></button>
        <button type="button" class="lz-tc-pill" data-touch-btn="garage" aria-label="打开车库">${TC_SVG.garage}<span>车库</span></button>
        <button type="button" class="lz-tc-pill" data-touch-btn="fullscreen" aria-label="切换全屏" aria-pressed="false"><span class="lz-tc-pill-ico" data-touch-fs-ico>${TC_SVG.fullscreen}</span><span data-touch-fs-lbl>全屏</span></button>
      </div>
      <div id="lz-touch-toast" class="lz-tc-toast" data-touch-toast hidden role="status" aria-live="polite"></div>

      <div id="lz-touch-veh-bar" class="lz-tc-veh-bar" data-touch-veh-bar hidden>
        <button type="button" class="lz-tc-vpill nitro" data-touch-btn="nitro" aria-label="氮气加速">${TC_SVG.nitro}<span>氮气</span></button>
        <button type="button" class="lz-tc-vpill" data-touch-btn="lights" hidden aria-label="开关车灯">${TC_SVG.lights}<span data-touch-lights-lbl>车灯</span></button>
        <button type="button" class="lz-tc-vpill" data-touch-btn="hazards" hidden aria-label="开关双闪">${TC_SVG.hazards}<span>双闪</span></button>
        <button type="button" class="lz-tc-vpill" data-touch-btn="seat" hidden aria-label="车内换座">${TC_SVG.seat}<span>换座</span></button>
        <button type="button" class="lz-tc-vpill drift-cta" data-touch-btn="driftChallenge" hidden aria-label="开启漂移挑战">${TC_SVG.flag}<span>漂移赛</span></button>
        <button type="button" class="lz-tc-vpill stow-cta" data-touch-btn="stowMoto" hidden aria-label="收回小摩托">${TC_SVG.stow}<span>收小摩托</span></button>
      </div>

      <div id="lz-touch-actions" class="lz-tc-actions" data-touch-actions>
        <button type="button" class="lz-tc-btn" data-touch-btn="jump" aria-label="跳跃">${TC_SVG.jump}<span class="lz-tc-btn-lbl">跳跃</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="sprint" aria-label="冲刺">${TC_SVG.sprint}<span class="lz-tc-btn-lbl">冲刺</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="crouch" aria-label="蹲伏滑铲扑跃">${TC_SVG.crouch}<span class="lz-tc-btn-lbl" data-touch-crouch-lbl>蹲伏</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="interact" aria-label="场景交互">${TC_SVG.interact}<span class="lz-tc-btn-lbl" data-touch-interact-lbl>互动</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="vehicle" hidden aria-label="操作车辆"><span class="lz-tc-btn-lbl"></span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="emote" aria-label="表情动作">${TC_SVG.emote}<span class="lz-tc-btn-lbl">动作</span></button>

        <button type="button" class="lz-tc-btn" data-touch-btn="gas" hidden aria-label="油门前进">${TC_SVG.gas}<span class="lz-tc-btn-lbl">油门</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="brake" hidden aria-label="刹车倒车">${TC_SVG.brake}<span class="lz-tc-btn-lbl">刹车</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="drift" hidden aria-label="漂移手刹">${TC_SVG.drift}<span class="lz-tc-btn-lbl" data-touch-drift-lbl>漂移</span></button>
        <button type="button" class="lz-tc-btn" data-touch-btn="horn" hidden aria-label="鸣笛">${TC_SVG.horn}<span class="lz-tc-btn-lbl">喇叭</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const leftZoneEl = root.querySelector('[data-touch-left-zone]');
  const stickEl = root.querySelector('[data-touch-stick]');
  const knobEl = root.querySelector('[data-touch-knob]');
  const lookZoneEl = root.querySelector('[data-touch-look]');
  const portraitHintEl = root.querySelector('[data-touch-portrait-hint]');
  const togglesEl = root.querySelector('[data-touch-toggles]');
  const vehBarEl = root.querySelector('[data-touch-veh-bar]');
  const actionsEl = root.querySelector('[data-touch-actions]');

  const btnEls = {
    jump: root.querySelector('[data-touch-btn="jump"]'),
    sprint: root.querySelector('[data-touch-btn="sprint"]'),
    crouch: root.querySelector('[data-touch-btn="crouch"]'),
    interact: root.querySelector('[data-touch-btn="interact"]'),
    vehicle: root.querySelector('[data-touch-btn="vehicle"]'),
    emote: root.querySelector('[data-touch-btn="emote"]'),
    gas: root.querySelector('[data-touch-btn="gas"]'),
    brake: root.querySelector('[data-touch-btn="brake"]'),
    drift: root.querySelector('[data-touch-btn="drift"]'),
    horn: root.querySelector('[data-touch-btn="horn"]'),
    nitro: root.querySelector('[data-touch-btn="nitro"]'),
    lights: root.querySelector('[data-touch-btn="lights"]'),
    hazards: root.querySelector('[data-touch-btn="hazards"]'),
    seat: root.querySelector('[data-touch-btn="seat"]'),
    driftChallenge: root.querySelector('[data-touch-btn="driftChallenge"]'),
    stowMoto: root.querySelector('[data-touch-btn="stowMoto"]'),
    map: root.querySelector('[data-touch-btn="map"]'),
    view: root.querySelector('[data-touch-btn="view"]'),
    garage: root.querySelector('[data-touch-btn="garage"]'),
    fullscreen: root.querySelector('[data-touch-btn="fullscreen"]'),
  };
  const interactLblEl = root.querySelector('[data-touch-interact-lbl]');
  const crouchLblEl = root.querySelector('[data-touch-crouch-lbl]');
  const lightsLblEl = root.querySelector('[data-touch-lights-lbl]');
  const driftLblEl = root.querySelector('[data-touch-drift-lbl]');
  const viewLblEl = root.querySelector('[data-touch-view-lbl]');
  const fsIcoEl = root.querySelector('[data-touch-fs-ico]');
  const fsLblEl = root.querySelector('[data-touch-fs-lbl]');
  const localToastEl = root.querySelector('[data-touch-toast]');

  // ---------- 辅助：全屏与横屏温和尝试 + 手动全屏切换（含 iPhone WKWebView 优雅引导） ----------
  function showFullscreenFallbackToast() {
    if (typeof onToast === 'function') {
      onToast(IOS_FULLSCREEN_TOAST, 4200);
      return;
    }
    if (!localToastEl) return;
    localToastEl.textContent = IOS_FULLSCREEN_TOAST;
    localToastEl.hidden = false;
    if (localToastTimer) clearTimeout(localToastTimer);
    localToastTimer = setTimeout(() => {
      localToastTimer = 0;
      if (localToastEl) localToastEl.hidden = true;
    }, 4200);
  }

  function tryLockLandscapeSilent() {
    try {
      if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.lock === 'function') {
        const p = screen.orientation.lock('landscape');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      /* 不支持锁定横屏时静默跳过 */
    }
  }

  function syncFullscreenButton(force = false) {
    const on = isDocumentFullscreen();
    if (!force && domCache.fullscreenOn === on) return on;
    domCache.fullscreenOn = on;
    if (btnEls.fullscreen) {
      btnEls.fullscreen.classList.toggle('is-active', on);
      btnEls.fullscreen.setAttribute('aria-pressed', on ? 'true' : 'false');
      btnEls.fullscreen.setAttribute('aria-label', on ? '退出全屏' : '切换全屏');
    }
    if (fsIcoEl) fsIcoEl.innerHTML = on ? TC_SVG.fullscreenExit : TC_SVG.fullscreen;
    if (fsLblEl) fsLblEl.textContent = on ? '退出' : '全屏';
    return on;
  }

  function onFullscreenChange() {
    const on = syncFullscreenButton(true);
    if (wasFullscreen && !on) {
      // 退出全屏后重置自动尝试锁，且绝不影响手动点击全屏按钮
      fullscreenAttempted = false;
    }
    wasFullscreen = on;
    syncPortraitHint();
  }

  function maybeRequestMobileFullscreen(e) {
    if (fullscreenAttempted || !active || disposed || isDocumentFullscreen()) return;
    if (!e || e.pointerType !== 'touch') return;
    if (urlOverride === 'on' && !isPrimaryTouchDevice()) return;
    fullscreenAttempted = true;
    try {
      const docEl = document.documentElement;
      const reqFn = docEl && (docEl.requestFullscreen || docEl.webkitRequestFullscreen);
      if (typeof reqFn === 'function' && document.fullscreenEnabled !== false) {
        const p = reqFn === docEl.requestFullscreen ? reqFn.call(docEl, { navigationUI: 'hide' }) : reqFn.call(docEl);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      /* iOS Safari / 微信 / 夸克内置浏览器不支持全屏 API 时静默跳过 */
    }
    tryLockLandscapeSilent();
  }

  function toggleFullscreen() {
    if (typeof document === 'undefined' || disposed) return false;
    if (isDocumentFullscreen()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exitFn !== 'function') return false;
      try {
        const res = exitFn.call(document);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        /* ignore */
      }
      syncFullscreenButton(true);
      return true;
    }
    const docEl = document.documentElement;
    const reqFn = docEl && (docEl.requestFullscreen || docEl.webkitRequestFullscreen);
    if (document.fullscreenEnabled === false || typeof reqFn !== 'function') {
      showFullscreenFallbackToast();
      return false;
    }
    try {
      const res = reqFn === docEl.requestFullscreen ? reqFn.call(docEl, { navigationUI: 'hide' }) : reqFn.call(docEl);
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            wasFullscreen = true;
            syncFullscreenButton(true);
            tryLockLandscapeSilent();
          })
          .catch(() => {
            showFullscreenFallbackToast();
          });
      } else {
        setTimeout(() => {
          const entered = syncFullscreenButton(true);
          if (entered) {
            wasFullscreen = true;
            tryLockLandscapeSilent();
          } else if (isIOSLikeClient()) {
            showFullscreenFallbackToast();
          }
        }, 180);
      }
      return true;
    } catch {
      showFullscreenFallbackToast();
      return false;
    }
  }

  // ---------- 辅助：合成按键计数与安全释放 ----------
  function pressHeldKey(code) {
    if (!code) return;
    const prev = heldKeyCounts.get(code) || 0;
    heldKeyCounts.set(code, prev + 1);
    if (prev === 0) {
      player?.setTouchKey?.(code, true);
    }
  }

  function releaseHeldKey(code) {
    if (!code) return;
    const prev = heldKeyCounts.get(code) || 0;
    if (prev <= 1) {
      heldKeyCounts.delete(code);
      player?.setTouchKey?.(code, false);
    } else {
      heldKeyCounts.set(code, prev - 1);
    }
  }

  function setExtDirKey(code, want) {
    const next = Boolean(want);
    if (extDirKeys[code] === next) return;
    extDirKeys[code] = next;
    if (next) pressHeldKey(code);
    else releaseHeldKey(code);
  }

  function releaseAllExtDirKeys() {
    setExtDirKey('KeyW', false);
    setExtDirKey('KeyS', false);
    setExtDirKey('KeyA', false);
    setExtDirKey('KeyD', false);
    setExtDirKey('ShiftLeft', false);
  }

  function isSprintBtnHeld() {
    for (const info of heldPointers.values()) {
      if (info.btnName === 'sprint') return true;
    }
    return false;
  }

  // ---------- 控制模式判定与摇杆输出映射 ----------
  function computeControlMode() {
    const wc = getWatercraftState?.() || null;
    if (wc?.piloting || wc?.riding) {
      if (wc.guestBoarded || (wc.walkableDeck && wc.autopilot)) {
        return 'foot';
      }
      return 'watercraft';
    }
    if (player?.mode === 'drive') return 'drive';
    if (player?.mode === 'ride') return 'ride';
    const mr = getMonorailState?.() || null;
    if (mr?.riding) return 'monorail';
    return 'foot';
  }

  function applyStickToPlayer() {
    if (!active || yielded || disposed) return;
    const sprintHeld = isSprintBtnHeld();
    const wantSprint = stick.sprint || sprintHeld;
    if (domCache.sprintLit !== wantSprint) {
      domCache.sprintLit = wantSprint;
      btnEls.sprint?.classList.toggle('is-active', wantSprint);
    }

    if (controlMode === 'drive' || controlMode === 'ride') {
      releaseAllExtDirKeys();
      player?.setTouchMove?.(0, 0, false);
      // PlayerController 转向符号：+1 = 左转 (KeyA), -1 = 右转 (KeyD)
      player?.setTouchSteer?.(stick.active ? -stick.x : 0);
      return;
    }

    if (controlMode === 'watercraft') {
      player?.setTouchMove?.(0, 0, false);
      player?.setTouchSteer?.(0);
      setExtDirKey('KeyA', stick.active && stick.x < -0.22);
      setExtDirKey('KeyD', stick.active && stick.x > 0.22);
      setExtDirKey('KeyW', false);
      setExtDirKey('KeyS', false);
      setExtDirKey('ShiftLeft', false);
      return;
    }

    if (controlMode === 'monorail' || player?.isExternalRiding) {
      player?.setTouchMove?.(0, 0, false);
      player?.setTouchSteer?.(0);
      setExtDirKey('KeyW', stick.active && stick.y > 0.24);
      setExtDirKey('KeyS', stick.active && stick.y < -0.24);
      setExtDirKey('KeyD', stick.active && stick.x > 0.24);
      setExtDirKey('KeyA', stick.active && stick.x < -0.24);
      setExtDirKey('ShiftLeft', stick.active && wantSprint);
      return;
    }

    // 常规室外/室内 360° 模拟摇杆步行
    releaseAllExtDirKeys();
    player?.setTouchSteer?.(0);
    player?.setTouchMove?.(stick.active ? stick.x : 0, stick.active ? stick.y : 0, stick.active && wantSprint);
  }

  function updateStickVisual() {
    const stickTf = stick.floating
      ? `translate3d(${stick.dx.toFixed(1)}px, ${stick.dy.toFixed(1)}px, 0)`
      : '';
    if (domCache.stickTransform !== stickTf) {
      domCache.stickTransform = stickTf;
      stickEl.style.transform = stickTf;
    }
    const knobX = stick.active ? stick.x * stick.maxR : 0;
    const knobY = stick.active ? -stick.y * stick.maxR : 0;
    const knobTf =
      Math.abs(knobX) > 0.2 || Math.abs(knobY) > 0.2
        ? `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`
        : '';
    if (domCache.knobTransform !== knobTf) {
      domCache.knobTransform = knobTf;
      knobEl.style.transform = knobTf;
    }
    if (domCache.stickActive !== stick.active) {
      domCache.stickActive = stick.active;
      stickEl.classList.toggle('is-active', stick.active);
    }
    const showSprint = Boolean(stick.active && stick.sprint && (controlMode === 'foot' || controlMode === 'monorail'));
    if (domCache.stickSprint !== showSprint) {
      domCache.stickSprint = showSprint;
      stickEl.classList.toggle('is-sprint', showSprint);
    }
  }

  function updateStickVectorFromClient(clientX, clientY) {
    const dx = clientX - stick.originX;
    const dy = clientY - stick.originY;
    const dist = Math.hypot(dx, dy);
    const maxR = Math.max(24, stick.maxR);
    const rawMag = Math.min(1, dist / maxR);
    stick.rawMag = rawMag;
    if (rawMag <= STICK_DEADZONE || dist < 1e-4) {
      stick.x = 0;
      stick.y = 0;
      stick.sprint = false;
    } else {
      const scaled = (rawMag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
      stick.x = (dx / dist) * scaled;
      stick.y = (-dy / dist) * scaled;
      stick.sprint = (controlMode === 'foot' || controlMode === 'monorail') && rawMag >= STICK_SPRINT_THRESHOLD;
    }
    updateStickVisual();
    applyStickToPlayer();
  }

  function resetStick() {
    stick.pointerId = null;
    stick.dx = 0;
    stick.dy = 0;
    stick.x = 0;
    stick.y = 0;
    stick.rawMag = 0;
    stick.sprint = false;
    stick.active = false;
    stick.floating = false;
    updateStickVisual();
    applyStickToPlayer();
  }

  function releaseAllInputs() {
    stick.pointerId = null;
    stick.dx = 0;
    stick.dy = 0;
    stick.x = 0;
    stick.y = 0;
    stick.rawMag = 0;
    stick.sprint = false;
    stick.active = false;
    stick.floating = false;
    look.pointerId = null;
    look.active = false;

    for (const info of heldPointers.values()) {
      info.el?.classList.remove('is-pressed');
    }
    heldPointers.clear();
    heldKeyCounts.clear();
    extDirKeys.KeyW = false;
    extDirKeys.KeyS = false;
    extDirKeys.KeyA = false;
    extDirKeys.KeyD = false;
    extDirKeys.ShiftLeft = false;

    updateStickVisual();
    if (domCache.sprintLit) {
      domCache.sprintLit = false;
      btnEls.sprint?.classList.remove('is-active');
    }
    player?.resetTouchInputs?.();
  }

  // ---------- 指针事件处理（严格按 pointerId 分离多指状态） ----------
  function onLeftZonePointerDown(e) {
    if (!active || yielded || disposed) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (stick.pointerId !== null) return;
    if (e.cancelable) e.preventDefault();
    maybeRequestMobileFullscreen(e);

    const rect = stickEl.getBoundingClientRect();
    const restCx = rect.left + rect.width * 0.5;
    const restCy = rect.top + rect.height * 0.5;
    const radius = Math.max(36, rect.width * 0.5);
    stick.maxR = Math.max(30, rect.width * 0.42);
    stick.restX = restCx;
    stick.restY = restCy;

    const distFromRest = Math.hypot(e.clientX - restCx, e.clientY - restCy);
    if (distFromRest <= radius * 1.35) {
      // 点击/按住静息摇杆内圈：锚定静息圆心，响应即时且兼容中心起拖
      stick.originX = restCx;
      stick.originY = restCy;
      stick.dx = 0;
      stick.dy = 0;
      stick.floating = false;
    } else {
      // 点击左侧空白区：浮动生成摇杆至拇指落点（避开左上小地图安全边界）
      const vw = window.innerWidth || 844;
      const vh = window.innerHeight || 390;
      const minX = radius + 12;
      const maxX = Math.max(minX, vw * 0.46 - radius);
      const minY = Math.max(108 + radius, vh * 0.34);
      const maxY = Math.max(minY, vh - radius - 12);
      const clampedX = Math.max(minX, Math.min(maxX, e.clientX));
      const clampedY = Math.max(minY, Math.min(maxY, e.clientY));
      stick.originX = clampedX;
      stick.originY = clampedY;
      stick.dx = clampedX - restCx;
      stick.dy = clampedY - restCy;
      stick.floating = true;
    }

    stick.pointerId = e.pointerId;
    stick.active = true;
    try {
      leftZoneEl.setPointerCapture?.(e.pointerId);
    } catch {
      /* 合成 PointerEvent 无原生 active pointer，走 window 级监听兜底 */
    }
    updateStickVectorFromClient(e.clientX, e.clientY);
  }

  function onLookZonePointerDown(e) {
    if (!active || yielded || disposed) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (look.pointerId !== null) return;
    if (e.cancelable) e.preventDefault();
    maybeRequestMobileFullscreen(e);

    look.pointerId = e.pointerId;
    look.lastX = e.clientX;
    look.lastY = e.clientY;
    look.active = true;
    try {
      lookZoneEl.setPointerCapture?.(e.pointerId);
    } catch {
      /* 合成 PointerEvent 走 window 监听兜底 */
    }
  }

  function onWindowPointerMove(e) {
    if (!active || yielded || disposed) return;
    if (stick.pointerId !== null && e.pointerId === stick.pointerId) {
      if (e.cancelable) e.preventDefault();
      updateStickVectorFromClient(e.clientX, e.clientY);
      return;
    }
    if (look.pointerId !== null && e.pointerId === look.pointerId) {
      if (e.cancelable) e.preventDefault();
      const dx = e.clientX - look.lastX;
      const dy = e.clientY - look.lastY;
      look.lastX = e.clientX;
      look.lastY = e.clientY;
      player?.applyTouchLookDelta?.(dx, dy);
    }
  }

  function onWindowPointerUp(e) {
    if (!active || disposed) return;
    if (stick.pointerId !== null && e.pointerId === stick.pointerId) {
      try {
        leftZoneEl.releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      resetStick();
    }
    if (look.pointerId !== null && e.pointerId === look.pointerId) {
      try {
        lookZoneEl.releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      look.pointerId = null;
      look.active = false;
    }
    const held = heldPointers.get(e.pointerId);
    if (held) {
      heldPointers.delete(e.pointerId);
      held.el?.classList.remove('is-pressed');
      if (held.keyCode) releaseHeldKey(held.keyCode);
      if (held.btnName === 'sprint') applyStickToPlayer();
    }
  }

  // ---------- 三语义按钮交互（Held Level / One-Frame Edge / Latched Toggle） ----------
  const HELD_BUTTON_KEY_MAP = {
    jump: 'Space',
    sprint: 'ShiftLeft',
    crouch: 'KeyC',
    nitro: 'ShiftLeft',
    gas: 'KeyW',
    brake: 'KeyS',
    drift: 'Space',
  };

  function dispatchSyntheticKey(code) {
    if (typeof window === 'undefined' || !code) return;
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
    } catch {
      /* ignore */
    }
  }

  function fireEdgeOrToggleAction(btnName) {
    if (!active || yielded || disposed) return false;
    if (btnName === 'vehicle') {
      if (controlMode !== 'foot' || !player?.getTouchVehicleContext?.()?.action) return false;
      sound?.playUiClick?.();
      return Boolean(player.triggerTouchVehicleAction?.());
    }
    if (btnName === 'interact') {
      sound?.playUiClick?.();
      if (currentInteract.source === 'vehicle-exit' || currentInteract.source === 'vehicle-enter') {
        return Boolean(player?.triggerTouchVehicleAction?.());
      }
      if (currentInteract.source === 'watercraft-exit' || currentInteract.source === 'monorail-exit') {
        if (typeof currentInteract.execute === 'function') return Boolean(currentInteract.execute());
        dispatchSyntheticKey('KeyF');
        return true;
      }
      if (typeof currentInteract.execute === 'function') {
        return Boolean(currentInteract.execute());
      }
      const fallbackVeh = player?.triggerTouchVehicleAction?.();
      if (fallbackVeh) return true;
      dispatchSyntheticKey('KeyF');
      return true;
    }
    if (btnName === 'horn') {
      if (controlMode === 'watercraft') {
        if (player?.isExternalRiding && typeof player?.setTouchKey === 'function') {
          player.setTouchKey('KeyH', true);
          player.setTouchKey('KeyH', false);
        } else {
          dispatchSyntheticKey('KeyH');
        }
        return true;
      }
      player?.horn?.();
      return true;
    }
    if (btnName === 'lights') {
      sound?.playUiClick?.();
      player?.toggleHeadlights?.();
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'hazards') {
      sound?.playUiClick?.();
      player?.toggleHazards?.();
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'seat') {
      sound?.playUiClick?.();
      if (typeof player?.cycleCarSeat === 'function') player.cycleCarSeat();
      else player?.switchSeat?.();
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'driftChallenge') {
      sound?.playUiClick?.();
      if (typeof onStartDriftChallenge === 'function') onStartDriftChallenge();
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'stowMoto') {
      sound?.playUiClick?.();
      player?.triggerParkedAccessory?.();
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'emote') {
      sound?.playUiClick?.();
      if (typeof onToggleEmote === 'function') onToggleEmote();
      else dispatchSyntheticKey('Tab');
      syncYieldedState();
      return true;
    }
    if (btnName === 'map') {
      sound?.playUiClick?.();
      if (typeof onToggleMap === 'function') onToggleMap();
      else dispatchSyntheticKey('KeyM');
      syncYieldedState();
      return true;
    }
    if (btnName === 'view') {
      if (player?.isViewLocked) return false;
      sound?.playUiClick?.();
      if (player?.isExternalRiding && typeof player?.setTouchKey === 'function') {
        player.setTouchKey('KeyV', true);
        player.setTouchKey('KeyV', false);
      } else if (typeof onToggleView === 'function') onToggleView();
      else if (player?.setView) player.setView(player.view === 'first' ? 'third' : 'first');
      else dispatchSyntheticKey('KeyV');
      syncDynamicButtons(true);
      return true;
    }
    if (btnName === 'garage') {
      sound?.playUiClick?.();
      if (typeof onToggleGarage === 'function') onToggleGarage();
      else dispatchSyntheticKey('KeyU');
      syncYieldedState();
      return true;
    }
    if (btnName === 'fullscreen') {
      sound?.playUiClick?.();
      toggleFullscreen();
      return true;
    }
    return false;
  }

  function onHudPointerDown(e) {
    if (!active || yielded || disposed) return;
    if (e.target.closest('[data-touch-dismiss-portrait]')) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      lastTapAt.set('dismiss-portrait', performance.now());
      portraitHintDismissed = true;
      sound?.playUiClick?.();
      syncPortraitHint();
      return;
    }
    const btn = e.target.closest('[data-touch-btn]');
    if (!btn || btn.hidden || btn.disabled) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    maybeRequestMobileFullscreen(e);

    const btnName = btn.dataset.touchBtn;
    const heldCode = HELD_BUTTON_KEY_MAP[btnName];
    if (heldCode) {
      if (heldPointers.has(e.pointerId)) return;
      heldPointers.set(e.pointerId, { btnName, keyCode: heldCode, el: btn });
      btn.classList.add('is-pressed');
      pressHeldKey(heldCode);
      if (btnName === 'sprint') applyStickToPlayer();
      try {
        btn.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      return;
    }

    // One-Frame Edge Trigger / Latched Toggle：按下即响应（零 300ms 延迟，防 click 重复触发）
    if (e.isPrimary !== false) usedPointer = e.pointerId;
    lastTapAt.set(btnName, performance.now());
    btn.classList.add('is-pressed');
    setTimeout(() => btn.classList.remove('is-pressed'), 130);
    fireEdgeOrToggleAction(btnName);
  }

  function onHudClick(e) {
    if (!active || yielded || disposed) return;
    const now = performance.now();
    if (e.target.closest('[data-touch-dismiss-portrait]')) {
      if (now - (lastTapAt.get('dismiss-portrait') || 0) < 400) return;
      e.stopPropagation();
      portraitHintDismissed = true;
      sound?.playUiClick?.();
      syncPortraitHint();
      return;
    }
    const btn = e.target.closest('[data-touch-btn]');
    if (!btn || btn.hidden || btn.disabled) return;
    const btnName = btn.dataset.touchBtn;
    if (HELD_BUTTON_KEY_MAP[btnName]) return;
    if (now - (lastTapAt.get(btnName) || 0) < 400) return;
    e.stopPropagation();
    fireEdgeOrToggleAction(btnName);
  }

  function onWindowBlur() {
    if (active) releaseAllInputs();
  }

  function onViewportResize() {
    if (!active || disposed) return;
    syncPortraitHint();
  }

  function onStickDirectPointerDown(e) {
    e.stopPropagation();
    onLeftZonePointerDown(e);
  }

  // ---------- 监听动态挂载/卸载（桌面未启用时 0 监听器！） ----------
  let listenersAttached = false;
  function attachListeners() {
    if (listenersAttached || disposed) return;
    listenersAttached = true;
    stickEl.addEventListener('pointerdown', onStickDirectPointerDown, { passive: false });
    leftZoneEl.addEventListener('pointerdown', onLeftZonePointerDown, { passive: false });
    lookZoneEl.addEventListener('pointerdown', onLookZonePointerDown, { passive: false });
    root.querySelector('#lz-touch-hud')?.addEventListener('pointerdown', onHudPointerDown, { passive: false });
    root.querySelector('#lz-touch-hud')?.addEventListener('click', onHudClick);
    window.addEventListener('pointerdown', newPress, true);
    window.addEventListener('click', consumeReleasedPress, true);
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', onViewportResize, { passive: true });
    window.addEventListener('orientationchange', onViewportResize, { passive: true });
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  }

  function detachListeners() {
    if (!listenersAttached) return;
    listenersAttached = false;
    stickEl.removeEventListener('pointerdown', onStickDirectPointerDown);
    leftZoneEl.removeEventListener('pointerdown', onLeftZonePointerDown);
    lookZoneEl.removeEventListener('pointerdown', onLookZonePointerDown);
    root.querySelector('#lz-touch-hud')?.removeEventListener('pointerdown', onHudPointerDown);
    root.querySelector('#lz-touch-hud')?.removeEventListener('click', onHudClick);
    window.removeEventListener('pointerdown', newPress, true);
    window.removeEventListener('click', consumeReleasedPress, true);
    usedPointer = null;
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerUp);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onViewportResize);
    window.removeEventListener('orientationchange', onViewportResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
  }

  // ---------- 状态同步（全量缓存，状态未变 0 DOM 写入） ----------
  function syncPortraitHint() {
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const showHint = Boolean(active && !yielded && isPortrait && !portraitHintDismissed);
    if (domCache.portraitVisible !== showHint) {
      domCache.portraitVisible = showHint;
      if (portraitHintEl) portraitHintEl.hidden = !showHint;
      document.body?.classList.toggle('lz-touch-portrait-hint', showHint);
    }
  }

  function syncYieldedState() {
    if (!active || disposed) return;
    const wantYield = Boolean(typeof isBlocked === 'function' ? isBlocked() : false);
    if (domCache.yielded !== wantYield) {
      domCache.yielded = wantYield;
      yielded = wantYield;
      if (wantYield) {
        releaseAllInputs();
      }
      root.classList.toggle('is-yielded', wantYield);
      root.setAttribute('aria-hidden', wantYield ? 'true' : 'false');
      syncPortraitHint();
    }
  }

  function syncControlModeUI(nextMode) {
    if (domCache.controlMode === nextMode) return;
    domCache.controlMode = nextMode;
    controlMode = nextMode;
    root.dataset.tcMode = nextMode;

    const inVeh = nextMode === 'drive' || nextMode === 'ride' || nextMode === 'watercraft';
    if (btnEls.jump) btnEls.jump.hidden = inVeh;
    if (btnEls.sprint) btnEls.sprint.hidden = inVeh;
    if (btnEls.crouch) btnEls.crouch.hidden = inVeh;
    if (btnEls.emote) btnEls.emote.hidden = inVeh;
    if (btnEls.gas) btnEls.gas.hidden = !inVeh;
    if (btnEls.brake) btnEls.brake.hidden = !inVeh;
    if (btnEls.drift) btnEls.drift.hidden = !inVeh;
    if (btnEls.horn) btnEls.horn.hidden = !inVeh;
    if (vehBarEl) vehBarEl.hidden = !inVeh;
    document.body?.classList.toggle('lz-touch-in-vehicle', inVeh);

    const driftTxt = nextMode === 'ride' ? '翘头' : nextMode === 'watercraft' ? '水漂' : '漂移';
    if (domCache.driftLabel !== driftTxt) {
      domCache.driftLabel = driftTxt;
      if (driftLblEl) driftLblEl.textContent = driftTxt;
    }

    // 切换载具/步行模式时刷新摇杆输出映射，确保旧模式键位不残留
    applyStickToPlayer();
  }

  function syncDynamicButtons(force = false) {
    const viewLocked = Boolean(player?.isViewLocked);
    if (force || domCache.viewLocked !== viewLocked) {
      domCache.viewLocked = viewLocked;
      if (btnEls.view) {
        btnEls.view.hidden = viewLocked;
        btnEls.view.disabled = viewLocked;
      }
    }
    const isFirst = player?.view === 'first';
    if (force || domCache.viewFirst !== isFirst) {
      domCache.viewFirst = isFirst;
      btnEls.view?.classList.toggle('is-active', isFirst);
      if (viewLblEl) viewLblEl.textContent = isFirst ? '第一' : '视角';
    }

    // 步行蹲伏 / 奔跑滑铲 / 空中扑跃 (KeyC) 动态文案同步
    const utilSt = typeof getVehicleUtilityState === 'function' ? getVehicleUtilityState() : null;
    if (controlMode === 'foot' || controlMode === 'monorail') {
      const airborne = Boolean(utilSt?.isAirborne);
      const sprinting = Boolean(utilSt?.isSprinting || stick.sprint || isSprintBtnHeld());
      const crouching = Boolean(utilSt?.isCrouching ?? player?.crouching);
      const swim = player?.isSwimming?.() ? player.getSwimState?.() : null;
      const crouchLbl = swim?.canDive ? '下潜' : airborne ? '扑跃' : sprinting ? '滑铲' : '蹲伏';
      const active = swim?.canDive ? swim.dive > .08 : !airborne && crouching;
      const cSig = `${crouchLbl}|${airborne ? 1 : 0}|${active ? 1 : 0}`;
      if (force || domCache.crouchSig !== cSig) {
        domCache.crouchSig = cSig;
        if (crouchLblEl) crouchLblEl.textContent = crouchLbl;
        btnEls.crouch?.classList.toggle('is-lit', airborne);
        btnEls.crouch?.classList.toggle('is-active', active);
        btnEls.crouch?.setAttribute('aria-label', swim?.canDive ? '按住下潜' : '蹲伏滑铲扑跃');
      }
    }

    // 载具实用工具条（氮气 / 车灯跳灯 / 双闪 / 换座 / 漂移赛 / 收回小摩托）
    const inRoadVeh = controlMode === 'drive' || controlMode === 'ride';
    const inAnyVeh = inRoadVeh || controlMode === 'watercraft';
    if (vehBarEl) {
      const showLights = inRoadVeh;
      const showHazards = inRoadVeh;
      const showSeat = Boolean(controlMode === 'drive' && utilSt?.canSwitchSeat);
      const showDrift = Boolean(controlMode === 'drive' && utilSt?.canDriftChallenge);
      const showStow = Boolean(controlMode === 'ride' && utilSt?.canStowMotocompo);
      const lightsOn = Boolean(utilSt?.headlightsOn);
      const hazardsOn = Boolean(utilSt?.hazardsOn);
      const lightsLbl = utilSt?.isAE86 ? '跳灯' : '车灯';
      const vSig = `${inAnyVeh ? 1 : 0}|${showLights ? 1 : 0}|${showHazards ? 1 : 0}|${showSeat ? 1 : 0}|${showDrift ? 1 : 0}|${showStow ? 1 : 0}|${lightsOn ? 1 : 0}|${hazardsOn ? 1 : 0}|${lightsLbl}`;
      if (force || domCache.vehUtilSig !== vSig) {
        domCache.vehUtilSig = vSig;
        vehBarEl.hidden = !inAnyVeh;
        if (btnEls.lights) {
          btnEls.lights.hidden = !showLights;
          btnEls.lights.classList.toggle('is-active', lightsOn);
        }
        if (lightsLblEl) lightsLblEl.textContent = lightsLbl;
        if (btnEls.hazards) {
          btnEls.hazards.hidden = !showHazards;
          btnEls.hazards.classList.toggle('is-hazard', hazardsOn);
        }
        if (btnEls.seat) btnEls.seat.hidden = !showSeat;
        if (btnEls.driftChallenge) btnEls.driftChallenge.hidden = !showDrift;
        if (btnEls.stowMoto) btnEls.stowMoto.hidden = !showStow;
      }
    }

    // 上下文交互键（下车 / 上岸 / 上车 / 骑行 / 进屋 / NPC 对话 / 逛店 / 乘轨）
    let nextAvail = false;
    let nextLabel = '互动';
    let nextSource = null;
    let nextExec = null;
    let nextVehExit = false;
    let vehicleLabel = '';

    if (controlMode === 'drive' || controlMode === 'ride') {
      nextAvail = true;
      nextLabel = '下车';
      nextSource = 'vehicle-exit';
      nextVehExit = true;
    } else if (controlMode === 'watercraft') {
      const wc = getWatercraftState?.() || null;
      nextAvail = true;
      nextLabel = '上岸';
      nextSource = 'watercraft-exit';
      nextExec = typeof wc?.disembark === 'function' ? () => Boolean(wc.disembark()) : null;
      nextVehExit = true;
    } else if (controlMode === 'monorail') {
      const mr = getMonorailState?.() || null;
      nextAvail = true;
      nextLabel = mr?.seatAction || (mr?.docked ? '下车' : '靠站下');
      nextSource = 'monorail-exit';
      nextExec = typeof mr?.exit === 'function' ? () => Boolean(mr.exit()) : null;
      nextVehExit = false;
    } else {
      const worldCtx = typeof getInteractContext === 'function' ? getInteractContext() : null;
      const vehCtx = player?.getTouchVehicleContext?.() || null;
      // 防止售罄摆摊车的「大卖补货/热情吆喝」8m 范围永久屏蔽车尾收摊或驾驶室上车
      const stallMasksVeh = Boolean(
        worldCtx &&
          worldCtx.id === 'stall' &&
          vehCtx &&
          (vehCtx.action === 'accessory' || vehCtx.action === 'mount')
      );
      if (worldCtx && worldCtx.available && !stallMasksVeh) {
        nextAvail = true;
        nextLabel = shortenInteractLabel(worldCtx.label, '互动');
        // 桌面 E 与 F 各自可用。在小区门口、商户和 NPC 旁也给骑车保留一个可触达的入口。
        if (vehCtx?.action && !vehCtx.inVehicle) vehicleLabel = shortenInteractLabel(vehCtx.label, '上车');
        nextSource = 'world';
        nextExec = typeof worldCtx.execute === 'function' ? worldCtx.execute : null;
      } else if (vehCtx && vehCtx.action) {
        nextAvail = true;
        nextLabel = shortenInteractLabel(vehCtx.label, '上车');
        nextSource = 'vehicle-enter';
      }
    }

    currentInteract = {
      available: nextAvail,
      label: nextLabel,
      source: nextSource,
      execute: nextExec,
      isVehicleExit: nextVehExit,
    };

    const sig = `${nextAvail ? 1 : 0}|${nextVehExit ? 1 : 0}|${nextLabel}|${vehicleLabel}`;
    if (force || domCache.interactSig !== sig) {
      domCache.interactSig = sig;
      if (btnEls.interact) {
        btnEls.interact.classList.toggle('is-lit', nextAvail && !nextVehExit);
        btnEls.interact.classList.toggle('is-vehicle-exit', nextVehExit);
      }
      if (interactLblEl) interactLblEl.textContent = nextLabel;
      btnEls.vehicle.hidden = !vehicleLabel;
      if (vehicleLabel) {
        btnEls.vehicle.querySelector('span').textContent = vehicleLabel;
        btnEls.vehicle.setAttribute('aria-label', vehicleLabel);
      }
    }
  }

  function resolveShouldActivate() {
    if (urlOverride === 'on') return true;
    if (urlOverride === 'off') return false;
    if (prefMode === 'on') return true;
    if (prefMode === 'off') return false;
    return isPrimaryTouchDevice();
  }

  function applyActivation(nextActive) {
    const want = Boolean(nextActive) && !disposed;
    if (want === active) {
      if (active) {
        syncYieldedState();
        syncPortraitHint();
      }
      return active;
    }
    active = want;
    if (active) {
      root.hidden = false;
      document.body?.classList.add('lz-touch-active');
      attachListeners();
      domCache.yielded = null;
      domCache.controlMode = '';
      domCache.portraitVisible = null;
      syncYieldedState();
      syncControlModeUI(computeControlMode());
      syncDynamicButtons(true);
      syncFullscreenButton(true);
      syncPortraitHint();
    } else {
      releaseAllInputs();
      detachListeners();
      root.hidden = true;
      root.classList.remove('is-yielded');
      document.body?.classList.remove('lz-touch-active', 'lz-touch-portrait-hint', 'lz-touch-in-vehicle');
      domCache.yielded = null;
      domCache.portraitVisible = false;
    }
    return active;
  }

  // 监听媒体查询变化（例如外接/断开平板键盘或 DevTools 切换移动端模拟）
  let pointerMql = null;
  const onPointerMediaChange = () => {
    if (prefMode === 'auto' && !urlOverride) {
      applyActivation(resolveShouldActivate());
    }
  };
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      pointerMql = window.matchMedia('(pointer: coarse)');
      if (typeof pointerMql.addEventListener === 'function') {
        pointerMql.addEventListener('change', onPointerMediaChange);
      } else if (typeof pointerMql.addListener === 'function') {
        pointerMql.addListener(onPointerMediaChange);
      }
    } catch {
      pointerMql = null;
    }
  }

  // 初始激活判定
  applyActivation(resolveShouldActivate());

  // ---------- 每帧更新（未启用时 1 行早退，0 DOM 写入） ----------
  function update(dt = 0.016) {
    if (!active || disposed) return;
    syncYieldedState();
    if (yielded) return;

    const nextMode = computeControlMode();
    if (nextMode !== controlMode) {
      syncControlModeUI(nextMode);
      syncDynamicButtons(true);
      contextTimer = CONTEXT_POLL_INTERVAL;
      return;
    }

    contextTimer -= Math.max(0, Number(dt) || 0);
    if (contextTimer <= 0) {
      contextTimer = CONTEXT_POLL_INTERVAL;
      syncDynamicButtons(false);
      syncPortraitHint();
    }
  }

  function setPreference(nextPref) {
    const norm = String(nextPref || 'auto').trim().toLowerCase();
    const valid = norm === 'on' || norm === 'off' ? norm : 'auto';
    prefMode = valid;
    urlOverride = null;
    savePreference(valid);
    applyActivation(resolveShouldActivate());
    onPreferenceChange?.(valid);
    return valid;
  }

  function setEnabled(val) {
    if (val === 'auto' || val === 'on' || val === 'off') {
      return setPreference(val);
    }
    urlOverride = val ? 'on' : 'off';
    return applyActivation(Boolean(val));
  }

  function getLayoutRects() {
    const buttons = {};
    for (const [k, el] of Object.entries(btnEls)) {
      const r = rectToObj(el);
      if (r) buttons[k] = r;
    }
    const joystick = rectToObj(stickEl);
    const actions = rectToObj(actionsEl);
    const toggles = rectToObj(togglesEl);
    const portraitHint = rectToObj(portraitHintEl);
    const minimap = rectToObj(document.querySelector('#lz-hud .neo-tl'));
    const topRight = rectToObj(document.querySelector('#lz-hud .neo-tr-row'));
    const speedometer = rectToObj(document.querySelector('#speedometer.show'));
    const mpTopRight = rectToObj(document.querySelector('#lz-mp-hud .lz-mp-top-right'));
    const promptStack = rectToObj(document.querySelector('#lz-prompt-stack'));
    const day1Card = rectToObj(document.querySelector('#lz-day1-card'));
    const subtitle = rectToObj(document.querySelector('#lz-day1-subtitle.show'));
    const tip = rectToObj(document.querySelector('#interact-tip.show'));
    const vehicleBar = rectToObj(vehBarEl);
    const ribbon = rectToObj(document.querySelector('#lz-day1-ribbon.show'));
    const toast = rectToObj(document.querySelector('#lz-hud .lz-toast:not(.out)'));

    const pairs = [
      ['day1Card', day1Card, 'tip', tip],
      ['day1Card', day1Card, 'promptStack', promptStack],
      ['day1Card', day1Card, 'subtitle', subtitle],
      ['day1Card', day1Card, 'vehicleBar', vehicleBar],
      ['subtitle', subtitle, 'speedometer', speedometer],
      ['subtitle', subtitle, 'promptStack', promptStack],
      ['subtitle', subtitle, 'vehicleBar', vehicleBar],
      ['subtitle', subtitle, 'tip', tip],
      ['vehicleBar', vehicleBar, 'speedometer', speedometer],
      ['tip', tip, 'promptStack', promptStack],
      ['joystick', joystick, 'tip', tip],
      ['joystick', joystick, 'minimap', minimap],
      ['joystick', joystick, 'topRight', topRight],
      ['joystick', joystick, 'actions', actions],
      ['joystick', joystick, 'speedometer', speedometer],
      ['joystick', joystick, 'mpTopRight', mpTopRight],
      ['joystick', joystick, 'promptStack', promptStack],
      ['joystick', joystick, 'day1Card', day1Card],
      ['actions', actions, 'topRight', topRight],
      ['actions', actions, 'toggles', toggles],
      ['actions', actions, 'speedometer', speedometer],
      ['actions', actions, 'mpTopRight', mpTopRight],
      ['actions', actions, 'promptStack', promptStack],
      ['actions', actions, 'day1Card', day1Card],
      ['toggles', toggles, 'topRight', topRight],
      ['toggles', toggles, 'minimap', minimap],
      ['toggles', toggles, 'mpTopRight', mpTopRight],
      ['toggles', toggles, 'day1Card', day1Card],
      ['portraitHint', portraitHint, 'minimap', minimap],
      ['portraitHint', portraitHint, 'topRight', topRight],
      ['portraitHint', portraitHint, 'toggles', toggles],
      ['portraitHint', portraitHint, 'mpTopRight', mpTopRight],
      ['minimap', minimap, 'topRight', topRight],
      ['minimap', minimap, 'mpTopRight', mpTopRight],
      ['minimap', minimap, 'day1Card', day1Card],
      ['topRight', topRight, 'mpTopRight', mpTopRight],
    ];
    for (const [message, bounds] of Object.entries({ toast, ribbon })) {
      for (const [item, area] of Object.entries({ day1Card, mpTopRight, toggles, minimap, topRight })) {
        pairs.push([message, bounds, item, area]);
      }
    }
    const overlaps = [];
    for (let i = 0; i < pairs.length; i++) {
      const [na, ra, nb, rb] = pairs[i];
      if (rectsOverlap(ra, rb, 1)) {
        overlaps.push(`${na}<->${nb}`);
      }
    }
    const btnEntries = Object.entries(buttons);
    for (let i = 0; i < btnEntries.length; i++) {
      const [name, button] = btnEntries[i];
      for (const [key, rect] of Object.entries({ subtitle, tip, promptStack, speedometer, toast, ribbon })) {
        if (rectsOverlap(button, rect)) overlaps.push(`btn:${name}<->${key}`);
      }
      for (let j = i + 1; j < btnEntries.length; j++) {
        if (rectsOverlap(btnEntries[i][1], btnEntries[j][1], 1)) {
          overlaps.push(`btn:${btnEntries[i][0]}<->btn:${btnEntries[j][0]}`);
        }
      }
    }

    return {
      viewport: {
        width: typeof window !== 'undefined' ? window.innerWidth : 0,
        height: typeof window !== 'undefined' ? window.innerHeight : 0,
      },
      active,
      yielded,
      joystick,
      actions,
      toggles,
      portraitHint,
      buttons,
      hud: { minimap, topRight, speedometer, mpTopRight, promptStack, day1Card, subtitle, tip, vehicleBar, ribbon, toast },
      overlaps,
    };
  }

  function getState() {
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    return {
      active,
      yielded,
      controlMode: active ? controlMode : 'off',
      prefMode,
      urlOverride,
      isPrimaryTouch: isPrimaryTouchDevice(),
      isPortrait,
      portraitHintVisible: Boolean(domCache.portraitVisible),
      portraitHintDismissed,
      fullscreen: isDocumentFullscreen(),
      viewLocked: Boolean(player?.isViewLocked),
      inVehicle: controlMode === 'drive' || controlMode === 'ride' || controlMode === 'watercraft',
      interactAvailable: Boolean(currentInteract.available),
      interactLabel: currentInteract.label,
      stick: {
        active: stick.active,
        x: Number(stick.x.toFixed(3)),
        y: Number(stick.y.toFixed(3)),
        sprint: stick.sprint,
      },
      look: {
        active: look.active,
      },
      heldKeys: Array.from(heldKeyCounts.keys()),
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (localToastTimer) {
      clearTimeout(localToastTimer);
      localToastTimer = 0;
    }
    releaseAllInputs();
    detachListeners();
    if (pointerMql) {
      try {
        if (typeof pointerMql.removeEventListener === 'function') {
          pointerMql.removeEventListener('change', onPointerMediaChange);
        } else if (typeof pointerMql.removeListener === 'function') {
          pointerMql.removeListener(onPointerMediaChange);
        }
      } catch {
        /* ignore */
      }
      pointerMql = null;
    }
    document.body?.classList.remove('lz-touch-active', 'lz-touch-portrait-hint', 'lz-touch-in-vehicle');
    root.remove();
  }

  return {
    update,
    dispose,
    isActive: () => active,
    isYielded: () => yielded,
    getMode: () => (active ? controlMode : 'off'),
    getPreference: () => prefMode,
    setPreference,
    setEnabled,
    dismissPortraitHint: () => {
      portraitHintDismissed = true;
      syncPortraitHint();
    },
    toggleFullscreen,
    getLayoutRects,
    getState,
    element: root,
  };
}
