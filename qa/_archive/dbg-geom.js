// 量一遍各页的几何，确认有没有"页面底部空白/卡片没撑开"
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { top: Math.round(b.top), h: Math.round(b.height), bottom: Math.round(b.bottom) };
  };
  const out = {};
  const host = document.getElementById('page-host');
  for (const id of ['pomodoro', 'tasks', 'stats', 'weekly', 'ddl', 'forest', 'catalog', 'settings']) {
    registry.activate(id);
    await sleep(320);
    const page = document.querySelector('.page');
    out[id] = {
      host: Math.round(host.clientHeight),
      page: box('.page'),
      scrollH: host.scrollHeight,
      mainCard: box('.pomo-stage, .tasks-grid, .weekly-grid, .set-grid, .settings-grid'),
      last: box('.page > *:last-child'),
    };
  }
  return out;
})();
