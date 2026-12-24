/* 按钮与页面切换性能审计：记录同步挂载耗时、常用“新建/增加”按钮点击耗时。
   仅用于开发态诊断，不写入产品。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, pages: [], clicks: [], longTasks: [], errors: [] };
  const long = [];
  let obs = null;
  try {
    if (window.PerformanceObserver) {
      obs = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) long.push(Math.round(e.duration));
      });
      obs.observe({ entryTypes: ['longtask'] });
    }
  } catch (e) { /* 忽略 */ }

  const now = () => performance.now();
  const measure = (fn) => {
    const t0 = now();
    let ret;
    try { ret = fn(); } catch (e) { out.errors.push(String(e && e.message ? e.message : e)); }
    const t1 = now();
    return { ms: Math.round((t1 - t0) * 10) / 10, ret };
  };

  try {
    store.replace({}, 'qa-button-perf-reset');
    await sleep(1400);

    const ids = registry.list().map(d => d.id);
    for (const id of ids) {
      const m = measure(() => registry.activate(id));
      await sleep(id === 'weather' ? 3600 : id === 'noise' ? 1600 : 900);
      const active = registry.activeId;
      const root = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
      out.pages.push({
        id,
        syncMs: m.ms,
        active,
        mounted: !!(root && root.querySelector('.page')),
        nodes: root ? root.querySelectorAll('*').length : 0,
      });
    }

    // 常用“新建 / 增加”按钮：空表单点击只测校验与焦点，不产生数据。
    const clickIn = (pageId, selector, label) => {
      registry.activate(pageId);
      const root = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
      if (!root) { out.errors.push(pageId + ' no root'); return; }
      const btn = root.querySelector(selector);
      if (!btn) { out.errors.push(pageId + ' no ' + selector); return; }
      const m = measure(() => btn.click());
      out.clicks.push({ page: pageId, label, ms: m.ms });
    };

    clickIn('tasks', '[data-ref="add"]', '任务-添加空表单');
    clickIn('notes', '[data-ref="add"]', '便签-存下来空表单');
    clickIn('ddl', '[data-ref="add"]', '倒数日-添加空表单');
    clickIn('settings', '.tag-add-row .btn-primary', '设置-添加空标签');
    clickIn('whiteboard', '.wb-add-step', '白板-新建流程卡');
    clickIn('whiteboard', '.wb-add-idea', '白板-新建灵感卡');
    clickIn('whiteboard', '.wb-tab-add', '白板-新建白板');

    // 小工具塔罗入口与图鉴卡片打开属于“跳转新页面 / 选择页”类。
    clickIn('toolkit', '.tarot-open-btn', '小工具-塔罗入口');
    await sleep(300);
    const tarotClose = document.querySelector('.tarot-close');
    if (tarotClose) tarotClose.click();
    await sleep(120);
    clickIn('catalog', '.cat-card', '图鉴-打开卡片');
    await sleep(200);
    const detailClose = document.querySelector('.detail-close');
    if (detailClose) detailClose.click();

    out.longTasks = long;
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  } finally {
    if (obs) { try { obs.disconnect(); } catch (e) { /* 忽略 */ } }
  }
  return out;
})()
