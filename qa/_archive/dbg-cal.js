(async () => {
  const { registry } = window.__ff;
  registry.activate('stats');
  await new Promise(r => setTimeout(r, 500));
  const cell = document.querySelector('.cal-cell:not(.is-blank)');
  const grid = document.querySelector('.cal-grid');
  const card = document.querySelector('.cal-card');
  const cs = cell ? getComputedStyle(cell) : null;
  const gr = grid.getBoundingClientRect();
  const r = cell.getBoundingClientRect();
  return {
    cellH: Math.round(r.height), cellW: Math.round(r.width),
    gridH: Math.round(gr.height),
    rows: getComputedStyle(grid).gridTemplateRows,
    minH: cs ? cs.minHeight : null,
    padding: cs ? cs.padding : null,
    display: cs ? cs.display : null,
    alignContent: cs ? cs.alignContent : null,
    pageH: document.querySelector('.cal-card').getBoundingClientRect().height,
    hostScroll: document.getElementById('page-host').scrollHeight,
  };
})();