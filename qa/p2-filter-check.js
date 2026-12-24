(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.store.commit('qa:filter-seed', (d) => {
    d.settings.ui.statsTagFilter = '论文';
    d.settings.ui.statsTaskFilter = '';
  });
  ff.registry.activate('stats');
  await wait(220);
  const tagSel = document.querySelector('[data-ref="filterTag"]');
  const taskSel = document.querySelector('[data-ref="filterTask"]');
  return {
    storedTag: ff.store.get().settings.ui.statsTagFilter,
    storedTask: ff.store.get().settings.ui.statsTaskFilter,
    tagValue: tagSel ? tagSel.value : null,
    taskValue: taskSel ? taskSel.value : null,
    hint: document.querySelector('[data-ref="filterHint"]')?.textContent || '',
    ok: ff.store.get().settings.ui.statsTagFilter === '论文'
      && tagSel && tagSel.value === '论文'
      && ff.store.get().settings.ui.statsTaskFilter === ''
      && taskSel && taskSel.value === '',
  };
})()
