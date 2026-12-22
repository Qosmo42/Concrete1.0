/**
 * Frontend controller for Antigravity Pixel Office.
 * Works seamlessly across Standalone Web, Antigravity Sidecar aux_pane, and MCP App surfaces.
 */
import { PixelOfficeRenderer } from './engine/renderer.mjs';

const canvas = document.getElementById('officeCanvas');
const stageWrap = document.getElementById('stageWrap');
const viewModeEl = document.getElementById('viewMode');
const topbarEl = document.querySelector('.topbar');
const collapseBtn = document.getElementById('collapseBtn');
const miniOrbEl = document.getElementById('miniOrb');
const miniOrbDot = document.getElementById('miniOrbDot');
const dragGripEl = document.getElementById('dragGrip');
const popoutWidgetBtn = document.getElementById('popoutWidgetBtn');
const snapTopBtn = document.getElementById('snapTopBtn');
const snapRightBtn = document.getElementById('snapRightBtn');
const pinBtn = document.getElementById('pinBtn');
const widgetCloseBtn = document.getElementById('widgetCloseBtn');
const resizeGripEl = document.getElementById('resizeGrip');
const followBtn = document.getElementById('followBtn');
const privacyBtn = document.getElementById('privacyBtn');
const moodBtn = document.getElementById('moodBtn');
const moodIconEl = document.getElementById('moodIcon');
const moodLblEl = document.getElementById('moodLbl');
const resetCamBtn = document.getElementById('resetCamBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomPctBtn = document.getElementById('zoomPctBtn');
const zoomInBtn = document.getElementById('zoomInBtn');
const liveDot = document.getElementById('liveDot');
const modeBadgesEl = document.getElementById('modeBadges');
const statusToastEl = document.getElementById('statusToast');
const telemetryBarEl = document.getElementById('telemetryBar');
const tokTotalEl = document.getElementById('tokTotal');
const tokSplitEl = document.getElementById('tokSplit');
const cacheGroupEl = document.getElementById('cacheGroup');
const cacheBarFillEl = document.getElementById('cacheBarFill');
const cachePctEl = document.getElementById('cachePct');
const cacheSavedEl = document.getElementById('cacheSaved');

const inspectorEl = document.getElementById('inspector');
const inspAvatar = document.getElementById('inspAvatar');
const inspName = document.getElementById('inspName');
const inspBadge = document.getElementById('inspBadge');
const inspModel = document.getElementById('inspModel');
const inspActivity = document.getElementById('inspActivity');
const inspThinking = document.getElementById('inspThinking');
const inspTokens = document.getElementById('inspTokens');
const inspClose = document.getElementById('inspClose');
const pokeBtn = document.getElementById('pokeBtn');
const openConvBtn = document.getElementById('openConvBtn');
const openFileBtn = document.getElementById('openFileBtn');

const SPRITE_BASE = '/themes/kairosoft-retro/sprites';
const PROPS_BASE = '/themes/kairosoft-retro/props';
const rawSearch = (typeof window.__ANTIGRAVITY_SIDECAR_SEARCH__ === 'string' && window.__ANTIGRAVITY_SIDECAR_SEARCH__) || location.search;
const params = new URLSearchParams(rawSearch);
const isSidecarHost = Boolean(window.sidecar?.fetch || window.sidecar?.ui);
const isWidgetMode = !isSidecarHost && params.get('widget') === '1';
if (isSidecarHost) {
  popoutWidgetBtn?.classList.remove('hidden');
}
let widgetNativeDragEnabled = isWidgetMode;
if (isWidgetMode) {
  document.title = 'Pixel Office Mini';
  document.body.classList.add('widget-mode');
  if (collapseBtn) collapseBtn.title = '缩小成公司图标';
  dragGripEl?.classList.remove('hidden');
  snapTopBtn?.classList.remove('hidden');
  snapRightBtn?.classList.remove('hidden');
  pinBtn?.classList.remove('hidden');
  widgetCloseBtn?.classList.remove('hidden');
  resizeGripEl?.classList.remove('hidden');
  // Adapt controls automatically on macOS/Linux Chromium fallback (zero dead buttons!)
  fetch('/api/widget/capabilities')
    .then((r) => (r.ok ? r.json() : null))
    .then((caps) => {
      if (!caps || caps.nativeFrame) return;
      widgetNativeDragEnabled = false;
      document.body.classList.add('widget-fallback');
      if (collapseBtn) collapseBtn.title = '实时连接状态';
      dragGripEl?.classList.add('hidden');
      snapTopBtn?.classList.add('hidden');
      snapRightBtn?.classList.add('hidden');
      pinBtn?.classList.add('hidden');
      widgetCloseBtn?.classList.add('hidden');
      resizeGripEl?.classList.add('hidden');
    })
    .catch(() => {});
}
const sidecarFetch = (url, init) => (
  window.sidecar?.fetch ? window.sidecar.fetch(url, init) : fetch(url, init)
);

const VALID_VIEW_MODES = new Set(['live_resident', 'live_multi']);
const requestedView = params.get('view');

const uiState = {
  viewMode: VALID_VIEW_MODES.has(requestedView) ? requestedView : 'live_resident',
  followActive: false,
  privacy: false,
  moodIdx: 0,
  moods: [
    { key: 'auto', icon: '☀️', label: ' 昼夜' },
    { key: 'day', icon: '☀️', label: ' 白天' },
    { key: 'sunset', icon: '🌇', label: ' 夕阳' },
    { key: 'night', icon: '🌙', label: ' 深夜' },
  ],
  selectedConvId: (!isSidecarHost && params.get('conversationId')) || '',
  selectedActor: null,
  collapsed: false,
  paused: false,
  pollTimer: 0,
  eventSource: null,
  lastRev: 0,
  lastPolledConv: '',
  resizeRaf: 0,
  refitTimer: 0,
};

viewModeEl.value = uiState.viewMode;

function setStatusError(msg) {
  if (!statusToastEl) return;
  if (!msg) {
    statusToastEl.classList.add('hidden');
    statusToastEl.textContent = '';
  } else {
    statusToastEl.textContent = msg;
    statusToastEl.classList.remove('hidden');
  }
}

const renderer = new PixelOfficeRenderer(canvas, {
  spriteBaseUrl: SPRITE_BASE,
  propsBaseUrl: PROPS_BASE,
  fetchAsset: isSidecarHost ? sidecarFetch : null,
  widgetMode: isWidgetMode,
  onSelectActor: (actor) => renderInspector(actor),
  onZoomChange: (pct) => {
    if (zoomPctBtn) zoomPctBtn.textContent = `${pct}%`;
  },
});

function formatTokens(n) {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

const ROLE_PLAIN_DESC = {
  pair_executor: '研发经理（Orchestrator） · 主 AI 大脑，坐镇电脑桌统筹决策与派单',
  tech_lead: '执行助手（Executor） · 白板前推演、双模型 2 倍速落地与跑命令',
  dev_worker: '全栈开发 · 负责核心代码、构建打包与后端服务',
  designer: '设计师 · 负责改页面、调样式、审图与生图',
  researcher: '资料员 · 负责查源码、翻文档与上网搜资料',
  qa_tester: '测试员 · 负责跑测试与浏览器点测验收',
  pm_monitor: '进度管家 · 负责列任务清单、写方案与排日程',
  mascot_bear: '工作室吉祥物 · 巡场打气，靠近设计师会碰拳',
  office_cat: '机房胖橘猫 · 趴在主机顶打盹，被撸会冒爱心',
};

function renderInspector(actor) {
  uiState.selectedActor = actor;
  if (!actor) {
    inspectorEl.classList.add('hidden');
    return;
  }
  inspectorEl.classList.remove('hidden');
  const spriteName = actor.role === 'office_cat'
    ? (actor.sleeping ? 'office_cat_sleep.png' : 'office_cat_sit.png')
    : actor.role === 'designer' && (actor.workState === 'idle_roam' || actor.workState === 'idle_short')
      ? 'designer_headphones.png'
      : `${actor.role}_idle.png`;
  const avatarUrl = renderer.getAssetUrl(`${SPRITE_BASE}/${spriteName}`);
  if (inspAvatar.dataset.src !== avatarUrl) {
    inspAvatar.dataset.src = avatarUrl;
    inspAvatar.src = avatarUrl;
  }
  inspName.textContent = actor.name || actor.role;
  inspBadge.textContent = actor.badge || actor.role;
  const desc = ROLE_PLAIN_DESC[actor.role];
  inspModel.textContent = actor.isAmbientNpc
    ? (desc || '环境彩蛋 NPC · 永远在线')
    : `${desc ? `${desc} · ` : ''}${actor.model || 'Gemini'}`;
  inspActivity.textContent = `${actor.activity?.icon || '💻'} ${actor.activity?.label || '待命中'}`;

  if (actor.thinking && !uiState.privacy) {
    inspThinking.textContent = `💭 ${actor.thinking}`;
    inspThinking.classList.remove('hidden');
  } else {
    inspThinking.classList.add('hidden');
  }

  if (actor.tokens && !actor.isAmbientNpc) {
    const total = (actor.tokens.input || 0) + (actor.tokens.output || 0);
    inspTokens.textContent = `Steps: ${actor.stepsCount || 0} · Tokens: ${formatTokens(total)} (Cache ${formatTokens(actor.tokens.cacheRead || 0)})`;
  } else if (actor.role === 'office_cat') {
    inspTokens.textContent = actor.moneyCat
      ? `✨ 招财猫附体：缓存命中 ${actor.cacheHitPct}%，已省 ${formatTokens(actor.cacheSavedTokens)} Token！（连点5下试试😼）`
      : '体温：暖烘烘 38.5°C（连点 5 下有惊喜 😼）';
  } else {
    inspTokens.textContent = '彩蛋：靠近设计师碰拳 · 连点 5 下触发洒彩带 🎉';
  }

  // Native Sidecar jump-to-subagent conversation button
  const canJumpConv = Boolean(window.sidecar?.ui?.toggleConversation) && Boolean(actor.conversationId);
  openConvBtn.classList.toggle('hidden', !canJumpConv);

  // Native Sidecar open-edited-file button
  const canOpenFile = Boolean(window.sidecar?.ui?.toggleAuxPane) && Boolean(actor.activity?.targetFile);
  openFileBtn.classList.toggle('hidden', !canOpenFile);
}

function updateHud(snap) {
  const isLive = snap.source === 'live';
  liveDot.classList.toggle('live', isLive);
  setStatusError('');

  // Active mode badges
  modeBadgesEl.textContent = '';
  const badges = [];
  if (snap.activeModes?.orchestrator) badges.push(['Orchestrator', 'orch']);
  if (snap.activeModes?.subagents) badges.push(['Subagents', 'sub']);
  if (snap.activeModes?.swarm) badges.push(['Swarm', 'swm']);
  if (snap.activeModes?.multiSession) badges.push(['Multi-Session', 'sub']);
  for (const [text, cls] of badges) {
    const el = document.createElement('span');
    el.className = `mode-tag ${cls}`;
    el.textContent = text;
    modeBadgesEl.append(el);
  }

  const inp = snap.tokens?.input || 0;
  const cache = snap.tokens?.cacheRead || 0;
  const out = snap.tokens?.output || 0;
  const totalTok = inp + out;
  const cacheDenom = inp + cache;
  const cachePct = cacheDenom > 0 ? Math.min(100, Math.round((cache / cacheDenom) * 100)) : 0;

  if (tokTotalEl) tokTotalEl.textContent = formatTokens(totalTok);
  if (tokSplitEl) tokSplitEl.textContent = `↑${formatTokens(inp)} · ↓${formatTokens(out)}`;
  if (cachePctEl) cachePctEl.textContent = `${cachePct}%`;
  if (cacheBarFillEl) cacheBarFillEl.style.width = `${cachePct}%`;
  if (cacheSavedEl) cacheSavedEl.textContent = `省 ${formatTokens(cache)}`;
  if (cacheGroupEl) {
    cacheGroupEl.classList.toggle('gold', cachePct >= 90);
    cacheGroupEl.classList.toggle('good', cachePct >= 60 && cachePct < 90);
  }
  if (telemetryBarEl) {
    telemetryBarEl.title = `总消耗 ${formatTokens(totalTok)} tok（输入 ${formatTokens(inp)} / 输出 ${formatTokens(out)}）· 缓存命中 ${cachePct}%（已省 ${formatTokens(cache)} tok）`;
  }
  if (miniOrbDot) {
    const actors = snap.actors || [];
    const hasAlert = actors.some((a) => a.workState === 'error' || a.workState === 'asking_boss');
    const hasWorking = actors.some((a) => a.workState === 'working');
    miniOrbDot.classList.toggle('alert', hasAlert);
    miniOrbDot.classList.toggle('working', !hasAlert && hasWorking);
    miniOrbDot.classList.toggle('idle', !hasAlert && !hasWorking);
  }
}

function currentConvId() {
  if (uiState.selectedConvId) {
    return uiState.selectedConvId;
  }
  if (isSidecarHost) {
    return window.sidecar?.conversationId || params.get('conversationId') || '';
  }
  return '';
}

function buildQueryParams() {
  const multi = uiState.viewMode === 'live_multi' ? '1' : '0';
  const conv = currentConvId();
  const qs = new URLSearchParams({
    source: 'live',
    mode: 'resident',
    multiSession: multi,
    privacy: uiState.privacy ? '1' : '0',
  });
  if (isSidecarHost && !uiState.selectedConvId && conv) {
    qs.set('hostConv', '1');
    qs.set('conversationId', conv);
  } else if (conv) {
    qs.set('conversationId', conv);
  }
  return qs;
}

function applySnapshot(snap) {
  if (!snap || snap.unchanged) return;
  if (snap.rev) uiState.lastRev = snap.rev;
  renderer.setSnapshot(snap);
  updateHud(snap);
}

async function pollOffice(force = false) {
  if (uiState.paused) return;
  const conv = currentConvId();
  if (conv !== uiState.lastPolledConv) {
    uiState.lastPolledConv = conv;
    uiState.lastRev = 0;
    force = true;
  }
  const qs = buildQueryParams();
  if (!force && uiState.lastRev > 0) {
    qs.set('rev', String(uiState.lastRev));
  }
  try {
    const res = await sidecarFetch(`/api/office?${qs.toString()}`, { method: 'GET' });
    if (res.ok) applySnapshot(await res.json());
  } catch (err) {
    setStatusError(`等待连接本地像素公司服务 (${err?.message || 'offline'})`);
  }
}

function disconnectTransport() {
  clearInterval(uiState.pollTimer);
  uiState.pollTimer = 0;
  if (uiState.eventSource) {
    try { uiState.eventSource.close(); } catch {}
    uiState.eventSource = null;
  }
}

function connectTransport() {
  disconnectTransport();
  if (uiState.paused) return;
  uiState.lastRev = 0;

  // Prefer true zero-latency Server-Sent Events (SSE) on Standalone HTTP server!
  if (!isSidecarHost && typeof EventSource !== 'undefined') {
    const qs = buildQueryParams();
    const es = new EventSource(`/api/stream?${qs.toString()}`);
    uiState.eventSource = es;
    es.onmessage = (ev) => {
      try { applySnapshot(JSON.parse(ev.data)); } catch {}
    };
    es.onerror = () => {
      // Seamless fallback to ultra-fast rev polling if SSE drops
      if (uiState.eventSource === es) {
        es.close();
        uiState.eventSource = null;
        pollOffice(true);
        uiState.pollTimer = setInterval(() => pollOffice(false), 250);
      }
    };
    return;
  }

  // Antigravity Sidecar mode: ultra-fast 220ms O(1) rev-checked polling (~25ms fs.watch trigger!)
  pollOffice(true);
  uiState.pollTimer = setInterval(() => pollOffice(false), 220);
}

function isStageHidden() {
  if (uiState.collapsed) return true;
  return document.hidden || stageWrap.clientWidth < 10 || stageWrap.clientHeight < 10;
}

// Efficient background processing: pause Canvas & SSE/polling when hidden or collapsed to 0x0 (pre-warmed Sidecar iframe)!
// When collapsed into the floating 58x58 company icon, stop the heavy Canvas loop (0% GPU/CPU) while keeping SSE alive for the live status dot!
function setPaused(paused) {
  if (uiState.collapsed) {
    renderer.stop();
    if (!uiState.eventSource && !uiState.pollTimer && !document.hidden) {
      connectTransport();
    }
    uiState.paused = false;
    return;
  }
  if (uiState.paused === paused) return;
  uiState.paused = paused;
  if (paused) {
    renderer.stop();
    disconnectTransport();
  } else {
    renderer.resize();
    renderer.start();
    connectTransport();
  }
}

function setCollapsed(nextCollapsed) {
  if (!isWidgetMode || !widgetNativeDragEnabled) return;
  const target = Boolean(nextCollapsed);
  if (uiState.collapsed === target) return;
  uiState.collapsed = target;
  document.body.classList.toggle('widget-collapsed', target);
  miniOrbEl?.classList.toggle('hidden', !target);
  if (target) {
    renderer.stop();
    if (uiState.refitTimer) {
      clearTimeout(uiState.refitTimer);
      uiState.refitTimer = 0;
    }
  }
  fetch(`/api/widget/collapse?collapsed=${target ? '1' : '0'}`, { method: 'POST' })
    .catch(() => {})
    .finally(() => {
      if (!target) {
        uiState.paused = false;
        syncVisibilityAndSize();
        renderer.start();
        renderer.resize();
        renderer.needsImmediateRender = true;
        scheduleWidgetRefit(150);
      }
    });
}

function syncVisibilityAndSize() {
  if (uiState.collapsed) {
    renderer.stop();
    return;
  }
  const hidden = isStageHidden();
  if (!hidden && !uiState.resizeRaf) {
    uiState.resizeRaf = requestAnimationFrame(() => {
      uiState.resizeRaf = 0;
      if (!isStageHidden()) {
        renderer.resize();
        renderer.needsImmediateRender = true;
      }
    });
  }
  setPaused(hidden);
}

function scheduleWidgetRefit(delayMs = 100) {
  if (!isWidgetMode || !widgetNativeDragEnabled || uiState.collapsed) return;
  if (uiState.refitTimer) clearTimeout(uiState.refitTimer);
  uiState.refitTimer = setTimeout(() => {
    uiState.refitTimer = 0;
    const dpr = window.devicePixelRatio || 1;
    const vw = Math.round(window.innerWidth * dpr);
    const vh = Math.round(window.innerHeight * dpr);
    if (vw > 100 && vh > 80) {
      fetch(`/api/widget/refit?vw=${vw}&vh=${vh}`, { method: 'POST' }).catch(() => {});
    }
  }, delayMs);
}

document.addEventListener('visibilitychange', syncVisibilityAndSize);
window.addEventListener('resize', () => {
  syncVisibilityAndSize();
  scheduleWidgetRefit(120);
});
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => syncVisibilityAndSize());
  ro.observe(stageWrap);
}

// Controls
viewModeEl.addEventListener('change', () => {
  uiState.viewMode = viewModeEl.value;
  connectTransport();
});

collapseBtn?.addEventListener('click', (e) => {
  if (!isWidgetMode || !widgetNativeDragEnabled) return;
  e.stopPropagation();
  setCollapsed(true);
});

if (miniOrbEl) {
  let orbDown = false;
  let orbDragged = false;
  let orbStartX = 0;
  let orbStartY = 0;
  miniOrbEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    orbDown = true;
    orbDragged = false;
    orbStartX = e.screenX;
    orbStartY = e.screenY;
  });
  miniOrbEl.addEventListener('pointermove', (e) => {
    if (!orbDown || orbDragged) return;
    if (Math.hypot(e.screenX - orbStartX, e.screenY - orbStartY) >= 5) {
      orbDragged = true;
      if (widgetNativeDragEnabled) {
        fetch('/api/widget/drag', { method: 'POST' }).catch(() => {});
      }
    }
  });
  miniOrbEl.addEventListener('pointerup', (e) => {
    if (!orbDown) return;
    const wasDrag = orbDragged || Math.hypot(e.screenX - orbStartX, e.screenY - orbStartY) >= 5;
    orbDown = false;
    orbDragged = false;
    if (!wasDrag) {
      setCollapsed(false);
    }
  });
  miniOrbEl.addEventListener('pointercancel', () => {
    orbDown = false;
    orbDragged = false;
  });
}

popoutWidgetBtn?.addEventListener('click', () => {
  sidecarFetch('/api/widget/toggle', { method: 'POST', body: '{}' }).catch(() => {});
});

snapTopBtn?.addEventListener('click', () => {
  fetch('/api/widget/snap?pos=top-center', { method: 'POST' }).catch(() => {});
});

snapRightBtn?.addEventListener('click', () => {
  fetch('/api/widget/snap?pos=top-right', { method: 'POST' }).catch(() => {});
});

pinBtn?.addEventListener('click', () => {
  const nextPinned = pinBtn.getAttribute('aria-pressed') !== 'true';
  pinBtn.setAttribute('aria-pressed', String(nextPinned));
  fetch(`/api/widget/pin?pinned=${nextPinned ? '1' : '0'}`, { method: 'POST' }).catch(() => {});
});

widgetCloseBtn?.addEventListener('click', () => {
  fetch('/api/widget/close', { method: 'POST' }).catch(() => window.close());
});

if (isWidgetMode) {
  const startWindowDrag = (e) => {
    if (!widgetNativeDragEnabled || e.button !== 0) return;
    e.preventDefault();
    fetch('/api/widget/drag', { method: 'POST' }).catch(() => {});
  };
  topbarEl?.addEventListener('mousedown', (e) => {
    if (!widgetNativeDragEnabled) return;
    if (e.target.closest('button, select, option, input')) return;
    startWindowDrag(e);
  });
  // Also allow Alt + Left-Drag anywhere on the office canvas to move the floating window effortlessly!
  canvas.addEventListener('pointerdown', (e) => {
    if (widgetNativeDragEnabled && e.altKey && e.button === 0) {
      e.stopImmediatePropagation();
      startWindowDrag(e);
    }
  }, { capture: true });
  resizeGripEl?.addEventListener('mousedown', (e) => {
    if (!widgetNativeDragEnabled || e.button !== 0) return;
    e.preventDefault();
    fetch('/api/widget/resize', { method: 'POST' }).catch(() => {});
  });
}

followBtn?.addEventListener('click', () => {
  uiState.followActive = !uiState.followActive;
  followBtn.setAttribute('aria-pressed', String(uiState.followActive));
  renderer.setFollowActive(uiState.followActive);
});

privacyBtn.addEventListener('click', () => {
  uiState.privacy = !uiState.privacy;
  privacyBtn.setAttribute('aria-pressed', String(uiState.privacy));
  privacyBtn.innerHTML = uiState.privacy ? '🔒<span class="btn-lbl"> 脱敏开</span>' : '🔒<span class="btn-lbl"> 隐私</span>';
  if (uiState.selectedActor) renderInspector(uiState.selectedActor);
  connectTransport();
});

moodBtn.addEventListener('click', () => {
  uiState.moodIdx = (uiState.moodIdx + 1) % uiState.moods.length;
  const m = uiState.moods[uiState.moodIdx];
  renderer.timeMoodOverride = m.key;
  renderer.needsImmediateRender = true;
  if (moodIconEl) moodIconEl.textContent = m.icon;
  if (moodLblEl) moodLblEl.textContent = m.label;
});

zoomOutBtn?.addEventListener('click', () => renderer.zoomBy(0.85));
zoomInBtn?.addEventListener('click', () => renderer.zoomBy(1.18));
zoomPctBtn?.addEventListener('click', () => {
  uiState.followActive = false;
  followBtn?.setAttribute('aria-pressed', 'false');
  renderer.setFollowActive(false);
});

resetCamBtn.addEventListener('click', () => {
  uiState.followActive = false;
  followBtn?.setAttribute('aria-pressed', 'false');
  renderer.setFollowActive(false);
});
inspClose.addEventListener('click', () => {
  renderer.selectedId = null;
  renderInspector(null);
});

pokeBtn.addEventListener('click', () => {
  if (uiState.selectedActor) renderer.pokeActor(uiState.selectedActor.id);
});

openConvBtn.addEventListener('click', () => {
  if (uiState.selectedActor?.conversationId && window.sidecar?.ui?.toggleConversation) {
    window.sidecar.ui.toggleConversation(uiState.selectedActor.conversationId);
  }
});

openFileBtn.addEventListener('click', () => {
  const fp = uiState.selectedActor?.activity?.targetFile;
  if (fp && window.sidecar?.ui?.toggleAuxPane) {
    const uri = fp.startsWith('file://') ? fp : `file:///${fp.replace(/\\/g, '/').replace(/^\/+/, '')}`;
    window.sidecar.ui.toggleAuxPane({ tabType: 'fileView', uri });
  }
});

window.addEventListener('error', (ev) => {
  setStatusError(`渲染异常: ${ev?.message || 'unknown'}`);
});
window.addEventListener('unhandledrejection', (ev) => {
  setStatusError(`异步异常: ${ev?.reason?.message || ev?.reason || 'unknown'}`);
});

// Boot! (wrapped in async IIFE so classic non-module Sidecar bundle executes cleanly)
(async function boot() {
  try {
    renderer.resize();
    renderer.resetCamera();
    if (!isStageHidden()) {
      renderer.start();
    } else {
      uiState.paused = true;
    }
    if (!uiState.paused) {
      connectTransport();
    }
    if (isWidgetMode) {
      scheduleWidgetRefit(150);
      setTimeout(() => scheduleWidgetRefit(50), 900);
    }
    await renderer.loadSprites();
    renderer.resize();
  } catch (err) {
    setStatusError(`启动失败: ${err?.message || err}`);
    console.error('[PixelOffice] boot failed:', err);
  }
})();
