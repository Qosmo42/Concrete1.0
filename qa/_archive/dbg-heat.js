// 探针：只量热力图几何，确认挂载是否正常、今天格是否完整在卡内
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  window.__ff.registry.activate('stats');
  await sleep(400);
  const grid = document.querySelector('.heat-grid');
  const card = document.querySelector('.heat-card');
  const today = document.querySelector('.heat-cell.is-today');
  const r = (n) => (n ? n.getBoundingClientRect() : null);
  const g = r(grid), c = r(card), t = r(today);
  return {
    cells: document.querySelectorAll('.heat-grid .heat-cell').length,
    months: document.querySelectorAll('.heat-months .heat-month').length,
    days: document.querySelectorAll('.heat-days .heat-day').length,
    sum: (document.querySelector('[data-ref="heatSum"]') || {}).textContent || '',
    gridW: g ? Math.round(g.width) : 0,
    cardW: c ? Math.round(c.width) : 0,
    cell: t ? [Math.round(t.width), Math.round(t.height)] : null,
    todayInside: !!(t && c && t.left >= c.left && t.right <= c.right && t.top >= c.top && t.bottom <= c.bottom),
    where: t && c ? [Math.round(t.top - c.top), Math.round(c.bottom - t.bottom)] : null,
  };
})();
