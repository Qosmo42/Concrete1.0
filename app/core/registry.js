// 模块宿主：插件的注册、开关、挂载、卸载全在这里。
// 加一个功能 = 新建 modules/<id>/index.js + 在 boot.js 的清单里加一行。
// 每个模块拿到的 ctx 会在卸载时自动回收定时器与事件监听，杜绝"越用越卡"。
import { $, el, clear, toast, confirmDialog, promptDialog } from './dom.js';
import { icon } from './icons.js';
import { navBadgeState } from './selectors.js';

export function createRegistry(deps) {
  const { bus, store, timer, notifier } = deps;
  const modules = new Map();       // id -> { def, navEl, lifeScope, keepRoot, keepScope, keepCleanup, viewCleanup }
  const styleKeys = new Set();

  // 侧边栏固定三组：小树林 + 图鉴 / 天气 + 小工具 + 白噪音 / 其余学习与记录页面。
  // 用户可在设置里把任意非核心页面换到另一组；番茄钟始终单独置顶。
  const NAV_GROUPS = [
    { id: 'garden', title: '小树林与图鉴' },
    { id: 'life', title: '天气与放松' },
    { id: 'study', title: '学习与记录' },
  ];
  const DEFAULT_NAV_GROUPS = {
    forest: 'garden', catalog: 'garden',
    weather: 'life', toolkit: 'life', noise: 'life',
  };

  let activeId = null;
  let activeRoot = null;
  let activeViewScope = null;
  let activeViewCleanup = null;
  let activeModuleScope = null;
  let navEl = null;
  const api = {};

  // ---------- 作用域：装载事件/定时器，卸载时统一回收 ----------
  function makeScope() {
    const disposers = [];
    return {
      add(fn) { if (typeof fn === 'function') disposers.push(fn); },
      dispose() {
        while (disposers.length) {
          const d = disposers.pop();
          try { d(); } catch (e) { console.error('[scope] dispose fail', e); }
        }
      },
    };
  }

  function scopeAdd(fn) {
    if (activeViewScope) activeViewScope.add(fn);
    else if (activeModuleScope) activeModuleScope.add(fn);
  }

  function makeCtx(def) {
    const ctx = {
      id: def.id,
      bus,
      store,
      timer,
      notifier,
      registry: api,

      /** 事件监听：自动随作用域回收 */
      on(evt, fn) {
        const off = bus.on(evt, fn);
        scopeAdd(off);
        return off;
      },
      interval(fn, ms) {
        const h = setInterval(fn, ms);
        scopeAdd(() => clearInterval(h));
        return h;
      },
      timeout(fn, ms) {
        const h = setTimeout(fn, ms);
        scopeAdd(() => clearTimeout(h));
        return h;
      },
      listen(node, evt, fn, opts) {
        if (!node) return () => {};
        node.addEventListener(evt, fn, opts);
        const off = () => node.removeEventListener(evt, fn, opts);
        scopeAdd(off);
        return off;
      },

      toast,
      confirm: confirmDialog,
      prompt: promptDialog,
      icon,

      save: (reason, mutator) => store.commit(reason, mutator),

      // 界面选择持久化：只存“上次看到哪儿”，不参与业务数据统计
      ui: {
        get(key, fallback) {
          const u = (store.get().settings && store.get().settings.ui) || {};
          return u[key] === undefined ? fallback : u[key];
        },
        set(patch) {
          if (!patch || typeof patch !== 'object') return;
          store.commit('ui:state', (d) => {
            if (!d.settings.ui) d.settings.ui = {};
            Object.assign(d.settings.ui, patch);
          });
        },
      },

      get data() { return store.get(); },
    };
    return ctx;
  }

  // ---------- 样式 ----------
  function applyStyles(def) {
    for (const href of def.styles || []) {
      if (styleKeys.has(href)) continue;
      styleKeys.add(href);
      document.head.append(el('link', { rel: 'stylesheet', href }));
    }
  }

  // ---------- 注册 ----------
  function register(def) {
    if (!def || !def.id) { console.warn('[registry] 模块缺少 id，已跳过'); return false; }
    if (modules.has(def.id)) { console.warn('[registry] 模块 id 重复：' + def.id); return false; }
    if (typeof def.mount !== 'function') { console.warn('[registry] 模块 ' + def.id + ' 缺少 mount()，已跳过'); return false; }
    modules.set(def.id, {
      def, navEl: null, lifeScope: null,
      keepRoot: null, keepScope: null, keepCleanup: null, viewCleanup: null,
    });
    applyStyles(def);
    return true;
  }

  function isEnabled(id) {
    const entry = modules.get(id);
    if (!entry) return false;
    if (entry.def.canDisable === false) return true;
    const flags = (store.get().settings && store.get().settings.modules) || {};
    return flags[id] !== false;
  }

  function enabledList() {
    return orderedDefs()
      .filter(def => isEnabled(def.id));
  }

  // ---------- 侧边栏分组 ----------
  function navGroupOf(id) {
    const entry = modules.get(id);
    if (!entry || entry.def.footer || id === 'pomodoro') return '';
    const saved = (store.get().settings && store.get().settings.ui && store.get().settings.ui.navGroups) || {};
    const raw = saved[id];
    if (NAV_GROUPS.some(g => g.id === raw)) return raw;
    return DEFAULT_NAV_GROUPS[id] || 'study';
  }

  function navGroupTitle(id) {
    const fallback = NAV_GROUPS.find(g => g.id === id);
    if (!fallback) return '';
    const saved = (store.get().settings && store.get().settings.ui && store.get().settings.ui.navGroupTitles) || {};
    const raw = saved[id];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    return fallback.title;
  }

  function navGroupMeta(id) {
    const group = NAV_GROUPS.find(g => g.id === id);
    return group ? { id: group.id, title: navGroupTitle(group.id) } : null;
  }

  function setNavGroupTitle(id, title) {
    const group = NAV_GROUPS.find(g => g.id === id);
    if (!group) return false;
    const clean = String(title == null ? '' : title).replace(/\s+/g, ' ').trim();
    const clipped = Array.from(clean).slice(0, 12).join('');
    store.commit('ui:navGroupTitles', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      if (!d.settings.ui.navGroupTitles || typeof d.settings.ui.navGroupTitles !== 'object') d.settings.ui.navGroupTitles = {};
      if (!clipped || clipped === group.title) delete d.settings.ui.navGroupTitles[id];
      else d.settings.ui.navGroupTitles[id] = clipped;
    });
    buildNav();
    if (activeId) highlightNav();
    return true;
  }

  function resetNavGroupTitles() {
    store.commit('ui:navGroupTitles', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      d.settings.ui.navGroupTitles = {};
    });
    buildNav();
    if (activeId) highlightNav();
    return true;
  }

  function setNavGroup(id, group) {
    const entry = modules.get(id);
    if (!entry || entry.def.footer || entry.def.canDisable === false) return false;
    const valid = NAV_GROUPS.some(g => g.id === group);
    if (!valid) return false;
    if (navGroupOf(id) === group) return true;
    store.commit('ui:navGroups', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      if (!d.settings.ui.navGroups || typeof d.settings.ui.navGroups !== 'object') d.settings.ui.navGroups = {};
      d.settings.ui.navGroups[id] = group;
    });
    buildNav();
    if (activeId) highlightNav();
    return true;
  }

  function resetNavGroups() {
    store.commit('ui:navGroups', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      d.settings.ui.navGroups = {};
    });
    buildNav();
    if (activeId) highlightNav();
    return true;
  }

  // ---------- 导航顺序 ----------
  // 默认按模块自带 order；用户在设置里排过序后，以 settings.ui.navOrder 为准。
  // 番茄钟是核心入口，始终固定在第一位，任何排序都不能把它挪走。
  function defsByModuleOrder(list) {
    return list.slice().sort((a, b) => (a.order || 50) - (b.order || 50));
  }

  function orderedMainDefs() {
    const main = defsByModuleOrder(Array.from(modules.values()).map(m => m.def).filter(d => !d.footer));
    const fixed = main.filter(d => d.id === 'pomodoro');
    const rest = main.filter(d => d.id !== 'pomodoro');
    const saved = (store.get().settings && store.get().settings.ui && store.get().settings.ui.navOrder) || [];
    const byId = new Map(rest.map(d => [d.id, d]));
    const ordered = [];

    for (const id of saved) {
      const def = byId.get(id);
      if (!def) continue;
      ordered.push(def);
      byId.delete(id);
    }
    // 老用户排过侧边栏顺序时，新模块会被追加到最末；日历是统计页里搬出来的，
    // 首次出现应紧跟在统计后面，而不是掉到小森林后面。
    if (!saved.includes('calendar') && byId.has('calendar')) {
      const statsIndex = ordered.findIndex(d => d.id === 'stats');
      if (statsIndex >= 0) {
        ordered.splice(statsIndex + 1, 0, byId.get('calendar'));
        byId.delete('calendar');
      }
    }
    for (const def of rest) {
      if (!byId.has(def.id)) continue;
      ordered.push(def);
      byId.delete(def.id);
    }
    return fixed.concat(ordered);
  }

  function orderedDefs() {
    const foot = defsByModuleOrder(Array.from(modules.values()).map(m => m.def).filter(d => d.footer));
    return orderedMainDefs().concat(foot);
  }

  // ---------- 导航 ----------
  function buildNav() {
    navEl = $('#nav');
    if (!navEl) return;
    clear(navEl);
    for (const m of modules.values()) m.navEl = null;

    const all = Array.from(modules.values()).map(m => m.def);
    const main = orderedMainDefs();
    const foot = defsByModuleOrder(all.filter(d => d.footer));
    const pomodoro = main.find(d => d.id === 'pomodoro');
    if (pomodoro) addNavButton(pomodoro, navEl);

    for (const group of NAV_GROUPS) {
      const defs = main.filter(d => d.id !== 'pomodoro' && navGroupOf(d.id) === group.id);
      const visible = defs.filter(d => isEnabled(d.id));
      if (!visible.length) continue;
      const box = el('div', { class: 'nav-group', dataset: { navGroup: group.id } }, [
        el('div', { class: 'nav-group-title', text: navGroupTitle(group.id) }),
      ]);
      for (const def of defs) addNavButton(def, box);
      navEl.append(box);
    }

    if (foot.length) {
      navEl.append(el('div', { class: 'nav-sep' }));
      for (const def of foot) addNavButton(def, navEl);
    }
    highlightNav();
    refreshNavBadges();
  }

  function addNavButton(def, host) {
    if (!isEnabled(def.id)) return;
    const dot = el('span', { class: 'nav-dot' + (def.id === 'ddl' ? ' is-ddl' : '') + (def.id === 'calendar' ? ' is-cal' : ''), dataset: { navDot: def.id }, hidden: true });
    const btn = el('button', { class: 'nav-item', dataset: { nav: def.id, baseTitle: def.title }, title: def.title }, [
      el('span', { html: icon(def.icon || 'leaf') }),
      el('span', { class: 'nav-text' }, [el('span', { text: def.title }), dot]),
    ]);
    btn.addEventListener('click', () => activate(def.id));
    (host || navEl).append(btn);
    const entry = modules.get(def.id);
    if (entry) entry.navEl = btn;
  }

  function refreshNavBadges() {
    if (!navEl) return;
    let state = { tasks: false, ddl: false, calendar: false };
    try { state = navBadgeState(store.get()); } catch (e) { /* 数据未就绪时保持无点 */ }
    const apply = (id, on, reason) => {
      const btn = navEl.querySelector('.nav-item[data-nav="' + id + '"]');
      if (!btn) return;
      const dot = btn.querySelector('[data-nav-dot]');
      if (dot) dot.hidden = !on;
      const base = btn.dataset.baseTitle || '';
      btn.title = on ? base + ' · ' + reason : base;
    };
    apply('tasks', state.tasks, '今天还有未完成的任务');
    apply('ddl', state.ddl, '3 天内有倒数日');
    apply('calendar', state.calendar, '今天还有未完成的待办');
  }

  function highlightNav() {
    for (const m of modules.values()) {
      if (!m.navEl) continue;
      const on = m.def.id === activeId;
      m.navEl.classList.toggle('is-active', on);
      if (on) m.navEl.setAttribute('aria-current', 'page');
      else m.navEl.removeAttribute('aria-current');
    }
  }

  // ---------- 挂载 / 卸载 ----------
  function hideForKeepAlive(entry) {
    if (!activeRoot) return;
    // 保活页在“隐藏”前先收到一次事件：没有在播放的内嵌网页可以在这里释放，
    // 避免只是切走页面却把 B 站 / Lofi 的 webview 进程一直留在内存里。
    try { activeRoot.dispatchEvent(new CustomEvent('ff:page-hide')); } catch (e) { /* 忽略 */ }
    try {
      if (document.activeElement && activeRoot.contains(document.activeElement)) document.activeElement.blur();
    } catch (e) { /* 忽略 */ }
    activeRoot.classList.add('page-keepalive');
    activeRoot.setAttribute('aria-hidden', 'true');
    try { activeRoot.inert = true; } catch (e) { /* 老内核忽略 */ }
    entry.keepRoot = activeRoot;
    entry.keepScope = activeViewScope;
    entry.keepCleanup = activeViewCleanup;
    activeRoot = null;
    activeViewScope = null;
    activeViewCleanup = null;
    activeId = null;
  }

  function disposeEntry(id) {
    const entry = modules.get(id);
    if (!entry) return;
    if (entry.keepRoot) {
      try { entry.keepRoot.dispatchEvent(new CustomEvent('ff:page-hide')); } catch (e) { /* 忽略 */ }
    }
    if (entry.keepCleanup) { try { entry.keepCleanup(); } catch (e) { /* 忽略 */ } }
    if (entry.keepScope) { try { entry.keepScope.dispose(); } catch (e) { /* 忽略 */ } }
    if (entry.keepRoot) { try { entry.keepRoot.remove(); } catch (e) { /* 忽略 */ } }
    entry.keepRoot = null;
    entry.keepScope = null;
    entry.keepCleanup = null;
  }

  function unmountActive(force) {
    if (!activeId) return;
    const id = activeId;
    const entry = modules.get(id);
    if (entry && entry.def.keepAlive && !force) {
      hideForKeepAlive(entry);
      return;
    }
    if (activeViewCleanup) {
      try { activeViewCleanup(); } catch (e) { /* 忽略 */ }
      activeViewCleanup = null;
    }
    if (entry && typeof entry.def.unmount === 'function') {
      try { entry.def.unmount(); } catch (e) { console.error('[registry] unmount fail', id, e); }
    }
    if (activeViewScope) { activeViewScope.dispose(); activeViewScope = null; }
    if (activeRoot) { activeRoot.remove(); activeRoot = null; }
    if (entry) {
      entry.keepRoot = null;
      entry.keepScope = null;
      entry.keepCleanup = null;
    }
    activeId = null;
  }

  function activate(id) {
    if (!modules.has(id)) return false;
    if (id === activeId) return true;
    if (!isEnabled(id)) { toast('该模块已关闭，可在「设置」里重新打开'); return false; }

    unmountActive();

    const entry = modules.get(id);
    const def = entry.def;
    const host = $('#page-host');
    if (!host) return false;

    // 背景保活页（白噪音 / Lofi / B 站）：切回来直接复用原 DOM，
    // 内嵌网页和正在播放的音频都不重建。
    if (entry.keepRoot) {
      activeRoot = entry.keepRoot;
      activeViewScope = entry.keepScope;
      activeViewCleanup = entry.keepCleanup;
      entry.keepRoot = null;
      entry.keepScope = null;
      entry.keepCleanup = null;
      activeRoot.classList.remove('page-keepalive');
      activeRoot.removeAttribute('aria-hidden');
      try { activeRoot.inert = false; } catch (e) { /* 老内核忽略 */ }
      try { activeRoot.dispatchEvent(new CustomEvent('ff:page-show')); } catch (e) { /* 忽略 */ }
      if (!activeRoot.isConnected) host.append(activeRoot);
      activeId = id;
      highlightNav();
      try { store.commit('ui:page', (d) => { if (d.settings.ui) d.settings.ui.lastPage = id; }); } catch (e) { /* 忽略 */ }
      if (typeof def.show === 'function') {
        try { def.show(makeCtx(def)); } catch (e) { console.error('[registry] show fail', id, e); }
      }
      bus.emit('module:active', { id });
      return true;
    }

    activeRoot = el('div', { class: 'page-host' });
    host.append(activeRoot);
    activeId = id;
    highlightNav();
    // 记录上次页面；放在 mount 之前，避免新模块收到这条 data 事件重复重绘
    try { store.commit('ui:page', (d) => { if (d.settings.ui) d.settings.ui.lastPage = id; }); } catch (e) { /* 忽略 */ }

    activeViewScope = makeScope();
    activeViewCleanup = null;
    const ctx = makeCtx(def);
    try {
      const cleanup = def.mount(activeRoot, ctx);
      if (typeof cleanup === 'function') activeViewCleanup = cleanup;
    } catch (e) {
      console.error('[registry] mount fail', id, e);
      clear(activeRoot);
      activeRoot.append(el('div', { class: 'page' }, [
        el('div', { class: 'card card-pad' }, [
          el('h3', { class: 'card-title', text: '这个模块加载失败' }),
          el('p', { class: 'card-sub', text: '错误已被隔离，其它功能不受影响。重启应用后再试。' }),
          el('p', { class: 'card-sub', text: String(e && e.message ? e.message : e) }),
        ]),
      ]));
    }
    bus.emit('module:active', { id });
    return true;
  }

  // ---------- 初始化 ----------
  function initEntry(entry) {
    if (!entry || entry.lifeScope || typeof entry.def.init !== 'function') return;
    entry.lifeScope = makeScope();
    activeModuleScope = entry.lifeScope;
    try {
      entry.def.init(makeCtx(entry.def));
    } catch (e) {
      console.error('[registry] init fail', entry.def.id, e);
    }
    activeModuleScope = null;
  }

  function disposeLifeScope(entry) {
    if (!entry || !entry.lifeScope) return;
    try { entry.lifeScope.dispose(); } catch (e) { /* 忽略 */ }
    entry.lifeScope = null;
  }

  function initModules() {
    buildNav();
    for (const entry of modules.values()) {
      // 关闭的插件不初始化：定时器、总线监听和后台轮询从一开始就不启动。
      if (!isEnabled(entry.def.id)) continue;
      initEntry(entry);
    }
  }

  function setEnabled(id, on) {
    const entry = modules.get(id);
    if (!entry) return false;
    if (entry.def.canDisable === false) return false;

    if (on && !isEnabled(id)) {
      store.commit('settings:modules', (d) => { d.settings.modules[id] = true; });
      // 重新打开时才启动该插件的常驻逻辑；关闭期间它没有任何定时器或监听。
      initEntry(entry);
    } else if (!on && isEnabled(id)) {
      store.commit('settings:modules', (d) => { d.settings.modules[id] = false; });
      if (activeId === id) {
        // 激活页强制卸载，不进入 keepAlive 隐藏态，随后再回收模块级作用域。
        unmountActive(true);
        disposeLifeScope(entry);
        const next = enabledList()[0];
        if (next) activate(next.id);
      } else {
        disposeEntry(id);
        disposeLifeScope(entry);
      }
    }
    buildNav();
    if (activeId) highlightNav();
    bus.emit('module:toggle', { id, enabled: on });
    return true;
  }

  function navIds() {
    return orderedMainDefs().map(d => d.id);
  }

  function setNavOrder(ids) {
    const clean = [];
    for (const raw of (Array.isArray(ids) ? ids : [])) {
      const id = typeof raw === 'string' ? raw : '';
      if (!id || id === 'pomodoro' || id === 'settings' || clean.includes(id)) continue;
      const entry = modules.get(id);
      if (!entry || entry.def.footer) continue;
      clean.push(id);
      if (clean.length >= 20) break;
    }
    store.commit('ui:navOrder', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      d.settings.ui.navOrder = clean;
    });
    buildNav();
    if (activeId) highlightNav();
    return clean.slice();
  }

  function resetNavOrder() {
    store.commit('ui:navOrder', (d) => {
      if (!d.settings) d.settings = {};
      if (!d.settings.ui) d.settings.ui = {};
      d.settings.ui.navOrder = [];
    });
    buildNav();
    if (activeId) highlightNav();
    return [];
  }

  function list() {
    return Array.from(modules.values()).map(m => m.def);
  }

  function get(id) {
    const entry = modules.get(id);
    return entry ? entry.def : null;
  }

  /**
   * 让运行时状态跟上存档里的模块开关。
   * 恢复备份、清空数据这类整份替换会改 settings.modules，但不会走 setEnabled，
   * 之前会出现「侧边栏已经显示/隐藏，常驻逻辑却还是旧状态」：被重新打开的模块
   * 计时器与监听要等重启才生效，被关闭的模块仍在后台跑。
   */
  function applyModuleStates() {
    for (const entry of modules.values()) {
      const on = isEnabled(entry.def.id);
      if (!on && activeId === entry.def.id) {
        unmountActive(true); // 强制卸载，不进 keepAlive，避免关闭后还留一层隐藏页
        disposeEntry(entry.def.id);
        disposeLifeScope(entry);
      } else if (!on && entry.lifeScope) {
        disposeEntry(entry.def.id);
        disposeLifeScope(entry);
      } else if (on && !entry.lifeScope) {
        initEntry(entry);
      }
    }
  }

  function refreshNav(preferredId) {
    applyModuleStates();
    buildNav();
    const preferred = preferredId && modules.has(preferredId) && isEnabled(preferredId) ? preferredId : null;
    if (!activeId) {
      const first = preferred || enabledList()[0];
      if (first) activate(typeof first === 'string' ? first : first.id);
    } else if (!isEnabled(activeId)) {
      unmountActive();
      const first = preferred || enabledList()[0];
      if (first) activate(typeof first === 'string' ? first : first.id);
    }
  }

  // 圆点跟着数据走；每分钟补一次，跨过零点时不用等用户操作。
  bus.on('data', refreshNavBadges);
  bus.on('store:ready', refreshNavBadges);
  if (typeof window !== 'undefined') window.setInterval(refreshNavBadges, 60000);

  /** 强制重挂当前页：语言切换后，按语言分支渲染的地方（农历、日期格式等）要重算一次 */
  function remount() {
    if (!activeId) return false;
    const id = activeId;
    unmountActive(true);
    return activate(id);
  }

  Object.assign(api, {
    register, initModules, activate, setEnabled, isEnabled, enabledList,
    list, get, buildNav, refreshNav, navIds, setNavOrder, resetNavOrder,
    navGroupOf, navGroupMeta, navGroupTitle, setNavGroup, resetNavGroups,
    setNavGroupTitle, resetNavGroupTitles, remount,
  });
  // 注意：Object.assign 会把 getter 求值成"当时"的值，必须用 defineProperty 才能保持实时
  Object.defineProperty(api, 'activeId', { get: () => activeId, enumerable: true });

  return api;
}
