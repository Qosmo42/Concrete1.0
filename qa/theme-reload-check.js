(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(200);
  return {
    ok: document.documentElement.dataset.theme === 'dark'
      && ff.store.get().settings.app.theme === 'dark'
      && ff.registry.activeId === 'settings'
      && ff.store.get().settings.ui.taskFilter === 'done'
      && ff.store.get().settings.ui.taskTag === '实验'
      && ff.store.get().settings.ui.weeklyOffset === 1
      && ff.store.get().settings.ui.statsHeatWeeks === 52
      && ff.store.get().settings.ui.catalogSeason === 'spring'
      && ff.store.get().settings.ui.notesOnlyPinned === true,
    theme: document.documentElement.dataset.theme,
    storedTheme: ff.store.get().settings.app.theme,
    activeId: ff.registry.activeId,
    ui: ff.store.get().settings.ui,
    lastPage: ff.store.get().settings.ui.lastPage,
  };
})()
