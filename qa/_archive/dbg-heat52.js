// 切到「近一年」核对热力图：列数、格高、月份标签密度、是否横向溢出
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  registry.activate('stats');
  await sleep(400);
  const btn = document.querySelector('.heat-card .seg button[data-w="52"]');
  if (!btn) return { err: 'no 52 button' };
  btn.click();
  await sleep(300);
  const g = document.querySelector('.heat-grid');
  const cells = g.querySelectorAll('.heat-cell');
  const b = cells[0].getBoundingClientRect();
  const months = [...document.querySelectorAll('.heat-month')].map((e) => e.textContent);
  const today = document.querySelector('.heat-cell.is-today');
  const tb = today.getBoundingClientRect();
  const body = document.querySelector('.heat-body').getBoundingClientRect();
  return {
    cols: Math.round(cells.length / 7),
    cell: { w: Math.round(b.width), h: Math.round(b.height) },
    gridH: Math.round(g.getBoundingClientRect().height),
    active: [...document.querySelectorAll('.heat-card .seg button')].map((x) => `${x.textContent}:${x.classList.contains('is-active')}`),
    monthLabels: months.filter(Boolean),
    monthOverflow: months.reduce((n, t) => n + t.length, 0),
    todayInside: tb.y > body.y && tb.x > body.x && tb.right < body.right && tb.bottom < body.bottom,
    todayBox: { x: Math.round(tb.x), y: Math.round(tb.y), w: Math.round(tb.width), h: Math.round(tb.height) },
    sumText: document.querySelector('[data-ref="heatSum"]').textContent,
    overflowX: document.querySelector('.stats-page').scrollWidth > document.querySelector('.stats-page').clientWidth,
  };
})();
