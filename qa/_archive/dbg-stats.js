// 量统计页几何：卡片与热力图格子的真实尺寸
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  registry.activate('stats');
  for (let i = 0; i < 30 && !document.querySelector('.heat-grid'); i++) await sleep(100);
  const rect = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const cell = document.querySelector('.heat-cell:not(.is-blank)');
  const cb = cell ? cell.getBoundingClientRect() : null;
  const today = document.querySelector('.heat-cell.is-today');
  const tb = today ? today.getBoundingClientRect() : null;
  return {
    page: rect('.stats-page'),
    statsCards: rect('.stat-cards'),
    chartCard: rect('.chart-card'),
    bars: rect('.bars'),
    heatCard: rect('.heat-card'),
    heatBody: rect('.heat-body'),
    heatMain: rect('.heat-main'),
    heatGrid: rect('.heat-grid'),
    heatMonths: rect('.heat-months'),
    cols: document.querySelectorAll('.heat-grid .heat-cell').length,
    cellSize: cb ? { w: Math.round(cb.width), h: Math.round(cb.height) } : null,
    cellRadius: cell ? getComputedStyle(cell).borderRadius : null,
    todayRect: tb ? { x: Math.round(tb.x), y: Math.round(tb.y), w: Math.round(tb.width), h: Math.round(tb.height) } : null,
    todayShadow: today ? getComputedStyle(today).boxShadow : null,
    heatDaysBox: rect('.heat-days'),
    dayLabels: [...document.querySelectorAll('.heat-day')].map((e) => {
      const b = e.getBoundingClientRect();
      return { t: e.textContent, cy: Math.round(b.y + b.height / 2) };
    }),
    cellRows: [0, 1, 2, 3, 4, 5, 6].map((r) => {
      const c = document.querySelectorAll('.heat-grid .heat-cell')[r];
      if (!c) return null;
      const b = c.getBoundingClientRect();
      return { cy: Math.round(b.y + b.height / 2), h: Math.round(b.height) };
    }),
    directOverflowX: document.querySelector('.stats-page') ? document.querySelector('.stats-page').scrollWidth > document.querySelector('.stats-page').clientWidth : null,
    hostScroll: (() => { const h = document.getElementById('page-host'); return h ? { scroll: h.scrollHeight, client: h.clientHeight } : null; })(),
  };
})();
