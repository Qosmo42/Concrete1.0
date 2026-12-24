// 启动装配：按依赖顺序初始化内核，再装载模块。
// 任一步失败都只影响自己，不会把整个应用带崩。
import { createBus } from './bus.js';
import { createStore } from './store.js';
import { createStorage } from './storage.js';
import { createNotifier } from './notify.js';
import { createTimer } from './timer.js';
import { createRegistry } from './registry.js';
import { createFocusMode } from './focus-mode.js';
import { toast, confirmDialog, promptDialog } from './dom.js';
import { icon } from './icons.js';
import { showGuide } from './guide.js';
import { maybeShowDailyGift, drawDailyGift, giftPools, giftClaimState, giftDebug } from './daily-gift.js';
import { startDdlReminder } from './reminders.js';
import { startTaskTemplates, spawnDueTemplates, pruneDoneTemplateTasks } from './task-templates.js';
import { dateKey } from './time.js';
import { todayStats } from './selectors.js';
import { humanDuration } from './time.js';
import { applyTheme, currentTheme } from './theme.js';
import { applyLang, cachedLang } from './i18n.js';
import { installSelectUI } from './select-ui.js';
import { installDateUI } from './date-ui.js';

// 模块清单：新增插件只需在这里加一行
const MODULE_LOADERS = [
  () => import('../modules/pomodoro/index.js'),
  () => import('../modules/tasks/index.js'),
  () => import('../modules/stats/index.js'),
  () => import('../modules/calendar/index.js'),
  () => import('../modules/ddl/index.js'),
  () => import('../modules/forest/index.js'),
  () => import('../modules/catalog/index.js'),
  () => import('../modules/toolkit/index.js'),
  () => import('../modules/weather/index.js'),
  () => import('../modules/notes/index.js'),
  () => import('../modules/whiteboard/index.js'),
  () => import('../modules/noise/index.js'),
  () => import('../modules/settings/index.js'),
];

let lastAppSystemKey = '';

function applyAppSettings(app, force = false) {
  if (!window.ff) return;
  // 系统集成只在真正相关的开关变化时调用；改主题 / 改界面状态不必重写启动项和快捷键
  const key = [!!app.alwaysOnTop, !!app.openAtLogin, !!app.hotkeys].join('|');
  if (!force && key === lastAppSystemKey) return;
  lastAppSystemKey = key;
  try {
    if (typeof window.ff.setAlwaysOnTop === 'function') {
      const r = window.ff.setAlwaysOnTop(!!app.alwaysOnTop);
      if (r && typeof r.catch === 'function') r.catch(() => { lastAppSystemKey = ''; });
    }
    // 开机自启只在打包版里写系统启动项；开发态写了会变成"启动 electron.exe"，是脏数据
    const packaged = typeof window.ff.isPackaged === 'function' ? window.ff.isPackaged() : true;
    if (packaged && typeof window.ff.setOpenAtLogin === 'function') {
      const r = window.ff.setOpenAtLogin(!!app.openAtLogin);
      if (r && typeof r.catch === 'function') r.catch(() => { lastAppSystemKey = ''; });
    }
    if (typeof window.ff.setHotkeys === 'function') {
      const r = window.ff.setHotkeys(!!app.hotkeys);
      if (r && typeof r.catch === 'function') r.catch(() => { lastAppSystemKey = ''; });
    }
  } catch (e) {
    // 系统调用失败时不记住这次签名，下一次设置变更还能再试一次
    lastAppSystemKey = '';
  }
}

function updateFootHint(store) {
  const el = document.getElementById('footHint');
  if (!el) return;
  const stats = todayStats(store.get());
  if (!stats.minutes) {
    el.textContent = '今天还没有开始，慢慢来';
  } else {
    el.textContent = '今日专注 ' + humanDuration(stats.minutes) + ' · ' + stats.count + ' 个番茄';
  }
  const d = dateKey();
  el.title = d;
}

function setupSidebarActions(registry, focusMode, store, bus) {
  const foot = document.querySelector('.sidebar-foot');
  if (!foot || document.getElementById('sidebarFocus')) return;

  const acts = document.createElement('div');
  acts.className = 'sidebar-foot-acts';

  // 全屏：只留图标，文案放 title / aria-label
  const full = document.createElement('button');
  full.id = 'sidebarFull';
  full.type = 'button';
  full.className = 'sidebar-full is-icon';
  full.title = '全屏（Esc 退出）';
  full.setAttribute('aria-label', '全屏');
  full.innerHTML = '<span class="sidebar-full-ico" aria-hidden="true">' + icon('expand') + '</span>';

  const syncFull = () => {
    const on = !!document.fullscreenElement;
    full.classList.toggle('is-on', on);
    full.title = on ? '退出全屏（Esc）' : '全屏（Esc 退出）';
    full.setAttribute('aria-label', on ? '退出全屏' : '全屏');
    full.setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        try { registry.activate('pomodoro'); } catch (e) { /* 页面切换失败也不挡全屏 */ }
        await document.documentElement.requestFullscreen();
      }
    } catch (e) {
      toast('当前系统不支持全屏，或全屏请求被拒绝');
    }
    syncFull();
  });

  // 专注模式：叠一层只留植物、计时和三个按钮的沉浸界面
  const focus = document.createElement('button');
  focus.id = 'sidebarFocus';
  focus.type = 'button';
  focus.className = 'sidebar-full is-icon sidebar-focus';
  focus.title = '专注模式';
  focus.setAttribute('aria-label', '专注模式');
  focus.setAttribute('aria-pressed', 'false');
  focus.innerHTML = '<span class="sidebar-full-ico" aria-hidden="true">' + icon('leaf') + '</span>';
  focus.addEventListener('click', () => { focusMode.open(); });

  // 浅色 / 深色：一键切换，等价于设置页里选一次「浅色 / 深色」（不再保留 auto 语义）
  const themeBtn = document.createElement('button');
  themeBtn.id = 'sidebarTheme';
  themeBtn.type = 'button';
  themeBtn.className = 'sidebar-full is-icon sidebar-theme';
  const syncTheme = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    const label = dark ? '切换到浅色模式' : '切换到深色模式';
    themeBtn.innerHTML = '<span class="sidebar-full-ico" aria-hidden="true">' + icon(dark ? 'sun' : 'moon') + '</span>';
    themeBtn.title = label;
    themeBtn.setAttribute('aria-label', label);
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
  };
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      store.commit('settings:app', (d) => { d.settings.app.theme = next; });
      // 设置页、主进程窗口底色都靠 settings:app 这条广播刷新；commit 只发 data 事件
      if (bus) bus.emit('settings:app');
    } catch (e) { /* 写盘失败也先把界面切过去，下次点还能再试 */ }
    applyTheme(next);
    syncTheme();
    toast(next === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
  });

  acts.append(full, themeBtn, focus);
  // 主题按钮要和设置页、主进程保持一致：设置页改主题后这里也要换图标
  window.__syncSidebarTheme = syncTheme;
  foot.insertBefore(acts, foot.firstChild);
  document.addEventListener('fullscreenchange', syncFull);
  syncFull();
  syncTheme();
  focus.classList.toggle('is-on', focusMode.isOpen());
}

const bootStartedAt = performance.now();

async function boot() {
  const bus = createBus();
  const storage = createStorage();
  const store = createStore({ bus, storage });
  const notifier = createNotifier();
  const timer = createTimer({
    store,
    bus,
    notifier,
    setKeepAwake: (on, mode) => {
      if (!window.ff || typeof window.ff.setKeepAwake !== 'function') return;
      window.ff.setKeepAwake(!!on, mode).catch(() => {});
    },
  });
  const registry = createRegistry({ bus, store, timer, notifier });
  const focusMode = createFocusMode({
    store,
    timer,
    bus,
    toast,
    confirm: confirmDialog,
    registry,
    onOpenChange: (on) => {
      const btn = document.getElementById('sidebarFocus');
      if (!btn) return;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    },
  });

  // 1) 读数据（读失败也继续，用空数据启动）
  // store:error / store:repaired 要在 load 之前挂上，否则读盘阶段的错误提示会漏掉。
  bus.on('store:error', (p) => toast(p && p.message ? p.message : '保存失败'));
  bus.on('store:repaired', () => toast('检测到异常记录，已自动清理'));
  try {
    await store.load();
  } catch (e) {
    console.error('[boot] store load failed', e);
    toast('本地数据读取失败，已用空白数据启动');
  }

  // 渲染路径标记：CSS 只按「硬件合成 / 软件合成」做分层与降级，不改变布局。
  // 先挂 ff:gpu-state 再读 app:info：GPU 落定推送可能正好在 info 的 await 间隙发出，
  // 晚挂监听会把「真实是硬件」的纠正丢掉，整场都停在软件标记。
  let gpuPushed = null;
  const applyGpuState = (payload) => {
    if (!payload) return;
    // 崩溃降级：立刻切软件；探测补到结果：按真实路径纠正一次
    if (payload.fallback) document.documentElement.dataset.render = 'software';
    else if (payload.applied) document.documentElement.dataset.render = payload.applied === 'accelerated' ? 'accelerated' : 'software';
  };
  if (window.ff && typeof window.ff.onGpuState === 'function') {
    window.ff.onGpuState((payload) => {
      gpuPushed = payload;
      applyGpuState(payload);
    });
  }

  // 运行环境：只有开发态 / QA 包才暴露 window.__ff 与自动化切页入口
  let runtimeInfo = null;
  try {
    runtimeInfo = window.ff && typeof window.ff.info === 'function' ? await window.ff.info() : null;
  } catch (e) { /* 忽略 */ }
  if (!gpuPushed && runtimeInfo && runtimeInfo.gpu) {
    document.documentElement.dataset.render =
      runtimeInfo.gpu.applied === 'accelerated' ? 'accelerated' : 'software';
  }
  const qaEnabled = !!(runtimeInfo && runtimeInfo.qaEnabled);
  const qaMode = !!(runtimeInfo && runtimeInfo.qaMode);

  // 2) 装载模块：先并行 import，再按原数组顺序注册
  // 并行省掉 13 次串行往返；注册顺序不变，侧边栏顺序和 CSS 注入顺序都保持稳定。
  const loaded = await Promise.all(MODULE_LOADERS.map((load, i) =>
    Promise.resolve().then(load).catch((e) => {
      console.error('[boot] module load failed #' + i, e && e.stack ? e.stack : e);
      return null;
    })
  ));
  for (const mod of loaded) {
    if (mod && mod.default) registry.register(mod.default);
  }

  // 主题要在页面绘制前应用；缓存只负责首屏不闪白，真实值仍来自 store
  applyTheme(store.get().settings.app.theme);
  // 语言：先按缓存把 <html lang> 定下来，再以存档里的值为准（存档优先，避免缓存和设置打架）
  applyLang(store.get().settings.app.lang || cachedLang());
  installSelectUI();
  installDateUI();

  registry.initModules();
  registry.refreshNav(store.get().settings.ui.lastPage);
  setupSidebarActions(registry, focusMode, store, bus);

  // 2.5) 重复任务：先补齐当天应出现的任务，再恢复计时，任务归属能对上
  try {
    const stopTemplates = startTaskTemplates(store, bus);
    window.addEventListener('beforeunload', () => { try { stopTemplates(); } catch (e) { /* 忽略 */ } });
  } catch (e) {
    console.error('[boot] task templates failed', e);
  }

  // 3) 恢复计时状态（可能触发"关闭期间已完成"的结算）
  try {
    timer.restore();
  } catch (e) {
    console.error('[boot] timer restore failed', e);
  }

  applyAppSettings(store.get().settings.app);

  // 4) 全局副作用
  bus.on('data', () => updateFootHint(store));
  bus.on('settings:app', () => {
    applyAppSettings(store.get().settings.app);
    applyTheme(store.get().settings.app.theme);
    try { if (window.__syncSidebarTheme) window.__syncSidebarTheme(); } catch (e) { /* 忽略 */ }
    const lang = store.get().settings.app.lang || 'zh';
    if (lang !== cachedLang()) {
      applyLang(lang);
      // i18n 会把改过的文本还原/重译，但「按语言判断要不要渲染」的地方（农历、日期格式、
      // 数字量词）不会自己刷新，重挂一次当前页最省事，也不会丢数据。
      try { registry.remount(); } catch (e) { console.error('[boot] remount after lang fail', e); }
    }
    try { timer.refreshKeepAwake(); } catch (e) { /* 忽略 */ }
  });
  updateFootHint(store);

  // 计时状态同步给主进程：状态没变就不发，避免每 15 秒一次无意义 IPC
  if (window.ff && typeof window.ff.setTimerStatus === 'function') {
    let lastKey = '';
    const pushTimerStatus = (s) => {
      const key = s.status + ':' + s.kind;
      if (key === lastKey) return;
      lastKey = key;
      window.ff.setTimerStatus({ status: s.status, kind: s.kind }).catch(() => {});
    };
    bus.on('timer:state', pushTimerStatus);
    bus.on('timer:started', () => pushTimerStatus(timer.snapshot()));
    bus.on('timer:paused', () => pushTimerStatus(timer.snapshot()));
    bus.on('timer:resumed', () => pushTimerStatus(timer.snapshot()));
    bus.on('timer:abandoned', () => pushTimerStatus(timer.snapshot()));
    pushTimerStatus(timer.snapshot());
  }

  // 专注中退出：主进程不再弹 Windows 原生框，改由这里用应用自己的确认框
  if (window.ff && typeof window.ff.onQuitFocusConfirm === 'function') {
    window.ff.onQuitFocusConfirm(async () => {
      let exit = false;
      try {
        exit = await confirmDialog({
          title: '专注还没结束',
          body: '现在退出会中断这次专注吗？\n\n退出后这次专注不会记入统计。想留下记录，可以先回到主界面结束这一轮。',
          okText: '仍要退出',
          cancelText: '继续专注',
          cancelPrimary: true,
          danger: true,
        });
      } catch (err) {
        console.error('[quit] confirm failed', err);
        exit = false;
      }
      if (window.ff && typeof window.ff.quitFocusChoice === 'function') window.ff.quitFocusChoice(exit);
    });
  }
  // 主进程等太久会关闭这个确认框，避免它一直挂在专注页上
  if (window.ff && typeof window.ff.onQuitFocusClose === 'function') {
    window.ff.onQuitFocusClose(() => {
      const host = document.getElementById('dialog-host');
      if (!host || host.hidden) return;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
  }

  // 全局快捷键：只转发给计时器，界面状态由 bus 事件自己刷新
  if (window.ff && typeof window.ff.onHotkey === 'function') {
    window.ff.onHotkey((kind) => {
      try {
        if (kind === 'toggle') timer.toggle();
        else if (kind === 'skip') timer.skipBreak();
      } catch (e) {
        console.error('[hotkey] failed', kind, e);
      }
    });
  }

  // 托盘快捷控制：和全局快捷键走同一套动作，界面由 timer 事件刷新
  if (window.ff && typeof window.ff.onTrayCommand === 'function') {
    window.ff.onTrayCommand((kind) => {
      try {
        if (kind === 'toggle') timer.toggle();
        else if (kind === 'skip') {
          if (timer.snapshot().kind === 'focus') toast('现在在专注，休息还没开始');
          else timer.skipBreak();
        }
      } catch (e) {
        console.error('[tray] command failed', kind, e);
      }
    });
  }

  // 便签小窗：小窗只发指令，真正写入仍走主窗口的 store
  if (window.ff && typeof window.ff.onMiniNotes === 'function') {
    window.ff.onMiniNotes((cmd) => {
      let result = { ok: false, error: '便签指令无效' };
      try {
        if (!cmd || !cmd.op) {
          result = { ok: false, error: '便签指令无效' };
        } else if (cmd.op === 'add') {
          const text = String(cmd.text || '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
          if (!text) {
            result = { ok: false, error: '便签内容为空' };
          } else {
            const now = Date.now();
            const note = {
              id: 'n' + now.toString(36) + Math.random().toString(36).slice(2, 5),
              text,
              pinned: false,
              createdAt: now,
              updatedAt: now,
            };
            const ok = store.commit('note:add', (d) => { d.notes.unshift(note); });
            result = ok ? { ok: true, id: note.id } : { ok: false, error: '写入失败' };
          }
        } else if (cmd.op === 'pin') {
          const id = String(cmd.id || '');
          const exists = (store.get().notes || []).some(x => x.id === id);
          if (!exists) {
            result = { ok: false, error: '便签不存在' };
          } else {
            const ok = store.commit('note:pin', (d) => {
              const n = (d.notes || []).find(x => x.id === id);
              if (!n) return;
              n.pinned = !n.pinned;
              n.updatedAt = Date.now();
            });
            result = ok ? { ok: true } : { ok: false, error: '写入失败' };
          }
        } else if (cmd.op === 'del') {
          const id = String(cmd.id || '');
          const exists = (store.get().notes || []).some(x => x.id === id);
          if (!exists) {
            result = { ok: false, error: '便签不存在' };
          } else {
            const ok = store.commit('note:del', (d) => { d.notes = (d.notes || []).filter(x => x.id !== id); });
            result = ok ? { ok: true } : { ok: false, error: '写入失败' };
          }
        }
      } catch (e) {
        result = { ok: false, error: e && e.message ? e.message : String(e) };
      }
      if (cmd && cmd.requestId && window.ff && typeof window.ff.miniNotesAck === 'function') {
        try { window.ff.miniNotesAck(cmd.requestId, result); } catch (e) { /* 忽略 */ }
      }
    });
  }

  // 倒数日提醒：当天 / 前一天 / 前两天各提醒一次
  startDdlReminder(store, notifier);

  // 首次启动引导：自动化跑测（FF_EVAL / FF_CAPTURE）不弹，避免挡住截图
  (async () => {
      if (qaMode) return;
      try {
        if (store.get().settings.app.notesAutoOpen && window.ff && typeof window.ff.setNotesMini === 'function') {
          window.ff.setNotesMini(true);
        }
      } catch (e) { /* 忽略 */ }
      // 每日礼物和首次引导共用 #dialog-host：引导没看完时先等 onDone，避免两个弹窗互相覆盖
      if (!store.get().settings.app.guideSeen) {
        showGuide({
          onDone: () => {
            store.commit('settings:guide', (d) => { d.settings.app.guideSeen = true; });
            setTimeout(() => maybeShowDailyGift({ store, registry, qa: false }), 120);
          },
        });
        return;
      }
      setTimeout(() => maybeShowDailyGift({ store, registry, qa: false }), 120);
    })();

  // 5) 调试入口：只有开发态 / QA 包才允许外部切换页面用于自动化截图
  if (qaEnabled && window.ff && typeof window.ff.onQaGoto === 'function') {
    window.ff.onQaGoto((id) => { try { registry.activate(id); } catch (e) { console.error(e); } });
  }

  // 兜底：任何未捕获异常都只记录，不弹窗打断
  window.addEventListener('error', (e) => console.error('[window error]', e.message));
  window.addEventListener('unhandledrejection', (e) => console.error('[unhandled]', e.reason));

  // 产品退出前落盘专用：只暴露 flush，不暴露 store / registry / timer
  const flushBridge = () => {
    try { return store.flushNow(); } catch (e) { return false; }
  };
  try {
    Object.defineProperty(window, '__tomaFlush', {
      value: flushBridge, enumerable: false, configurable: false, writable: false,
    });
  } catch (e) { window.__tomaFlush = flushBridge; }

  if (qaEnabled) {
    window.__ff = {
      store, bus, timer, registry, theme: { apply: applyTheme, current: currentTheme },
      focusMode,
      dailyGift: { show: maybeShowDailyGift, draw: drawDailyGift, pools: giftPools, claimState: giftClaimState, debug: giftDebug },
      bootMs: Math.round((performance.now() - bootStartedAt) * 10) / 10,
    };

    // 调试/自测用的额外句柄，只在开发态 / QA 包挂载
    window.__ff.debug = { notifier, confirm: confirmDialog, prompt: promptDialog };
    window.__ff.templates = { spawnDueTemplates, pruneDoneTemplateTasks };
  }
}

boot().catch((e) => {
  console.error('[boot] fatal', e);
  const host = document.getElementById('page-host');
  if (host) {
    host.innerHTML = '<div class="page"><div class="card card-pad"><h3 class="card-title">应用启动失败</h3>'
      + '<p class="card-sub">' + String(e && e.message ? e.message : e) + '</p></div></div>';
  }
});
