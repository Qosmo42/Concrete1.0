(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.store.commit('qa:p2-filter-set', (d) => {
    d.settings.ui.statsTagFilter = '论文';
    d.settings.ui.statsTaskFilter = '';
  });
  await wait(180);
  return {
    tag: ff.store.get().settings.ui.statsTagFilter,
    task: ff.store.get().settings.ui.statsTaskFilter,
  };
})()
