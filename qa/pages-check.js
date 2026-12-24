/* 十三页渲染回归：确认所有模块都能挂载，新增插件页面不横向溢出。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, pages: [], checks: [], errors: [] };
  try {
    store.replace({}, 'qa-pages-reset');
    // 启动装配是异步的：等首次 restore 页面完成再开始切页，
    // 否则 boot 末尾的 refreshNav 会把测试刚切到的页面顶回上次页面。
    // 300ms 时首次 restore 偶尔还没收尾（天气 / 白噪音 / 设置会被顶回上一页），
    // 留 1800ms 让 store 的首次 restore 与 refreshNav 都稳定下来。
    await waitFor(() => registry.activeId, 15000);
    await sleep(1800);
    const ids = registry.list().map(d => d.id);
    out.ids = ids;

    for (const id of ids) {
      let ret = registry.activate(id);
      await sleep(id === 'weather' ? 5200 : id === 'noise' ? 2800 : 1400);
      // 冷启动时首次 restore 偶尔会把刚切到的页面顶回上一次；若被顶回，重试到稳定为止。
      // 真实无法切换时重试也不会成功，仍会记进 errors。
      for (let i = 0; i < 8 && registry.activeId !== id; i++) {
        ret = registry.activate(id);
        await sleep(300);
      }

      const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
      const root = roots.length ? roots[roots.length - 1] : null;
      const page = root ? root.querySelector('.page') : null;
      const title = page ? ((page.querySelector('h1') || {}).textContent || '').trim() : '';
      const fail = !!(page && page.textContent.includes('这个模块加载失败'));
      const overflow = page ? { x: page.scrollWidth > page.clientWidth + 1, scrollWidth: page.scrollWidth, clientWidth: page.clientWidth } : null;
      const entry = {
        id,
        ret,
        enabled: registry.isEnabled(id),
        active: registry.activeId === id,
        mounted: !!page,
        title,
        fail,
        overflow,
        roots: roots.length,
      };
      out.pages.push(entry);
      if (!entry.active || !entry.mounted || entry.fail || (overflow && overflow.x) || entry.roots !== 1) out.errors.push(entry);
    }

    out.ok = out.errors.length === 0 && out.pages.length === ids.length;
    out.checks.push({
      name: '全部页面挂载且无横向溢出',
      pass: out.ok,
      detail: out.ok ? `${out.pages.length} 页` : out.errors.map(e => e.id + (e.overflow && e.overflow.x ? ':overflow' : ':mount')).join(', '),
    });
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
