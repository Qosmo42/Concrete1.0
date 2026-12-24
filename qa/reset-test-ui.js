(async () => {
  const { store } = window.__ff;
  store.commit('qa-reset-ui', (d) => {
    d.settings.app.theme = 'light';
    d.settings.app.startMinimized = false;
    d.settings.ui.lastPage = 'pomodoro';
    d.settings.ui.taskFilter = 'doing';
    d.settings.ui.taskTag = '全部';
    d.settings.ui.weeklyOffset = 0;
    d.settings.ui.statsBarDays = 7;
    d.settings.ui.statsHeatWeeks = 26;
    d.settings.ui.statsDonutRange = 'month';
    d.settings.ui.statsDonutGroup = 'tag';
    d.settings.ui.statsSlotRange = 'week';
    d.settings.ui.statsTagFilter = '';
    d.settings.ui.statsTaskFilter = '';
    d.settings.ui.taskPlanRange = 'all';
    d.settings.ui.catalogSeason = 'all';
    d.settings.ui.notesOnlyPinned = false;
  });
  await new Promise(r => setTimeout(r, 300));
  return { theme: store.get().settings.app.theme, ui: store.get().settings.ui };
})();
