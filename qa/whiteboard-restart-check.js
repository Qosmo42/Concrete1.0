/* 白板重启存档验收：不重置数据，只读上一轮 QA 落盘的 settings.ui / tools.whiteboard。
   运行方式：FF_EVAL=qa/whiteboard-restart-check.js FF_LOG=qa/whiteboard-restart.log electron . --dev --hidden */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const ui = store.get().settings.ui || {};
  const boards = (store.get().tools.whiteboard || {}).boards || [];
  registry.activate('whiteboard');
  await sleep(650);
  const page = document.querySelector('#page-host > .page-host:not(.page-keepalive) .page');
  if (!page || !page.classList.contains('wb-page')) {
    return { ok: false, error: 'whiteboard page not mounted', lastPage: ui.lastPage };
  }
  const active = page.querySelector('.wb-tab.is-active');
  const zoom = page.querySelector('.wb-zoom-label');
  const filter = page.querySelector('.wb-filter-select');
  const grid = page.querySelector('.wb-grid-toggle');
  const cards = page.querySelectorAll('.wb-node').length;
  const activeTitle = active ? active.textContent.trim() : '';
  return {
    ok: !!active && !!zoom,
    lastPage: ui.lastPage,
    activeBoard: ui.whiteboardBoard,
    activeTitle,
    zoom: zoom ? zoom.textContent : '',
    savedViews: ui.whiteboardViews || {},
    filter: filter ? filter.value : '',
    savedFilter: ui.whiteboardFilter,
    gridOn: !!(grid && grid.classList.contains('is-on')),
    savedGrid: ui.whiteboardGrid,
    cards,
    boardCount: boards.length,
  };
})()
