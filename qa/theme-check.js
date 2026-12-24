(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const result = {};

  // 造两条任务，保证筛选有可点的内容
  ff.store.commit('qa:theme-seed', (d) => {
    d.tasks = [
      { id: 'qa-theme-1', title: '核对主题持久化', tag: '论文', estPomodoros: 1, focusMin: 0, roundsPerLong: 0, done: false, createdAt: Date.now(), doneAt: null, note: '', templateId: null, templateDate: null },
      { id: 'qa-theme-2', title: '深色截图验收', tag: '实验', estPomodoros: 1, focusMin: 0, roundsPerLong: 0, done: true, createdAt: Date.now() - 86400000, doneAt: Date.now(), note: '', templateId: null, templateDate: null },
    ];
    d.settings.ui.taskFilter = 'doing';
    d.settings.ui.taskTag = '全部';
    d.settings.ui.lastPage = 'tasks';
  });

  // 1) 主题 API + 持久化字段
  const dark = ff.theme.apply('dark');
  result.themeApply = { resolved: dark, attr: document.documentElement.dataset.theme };
  result.themeStored = ff.store.get().settings.app.theme;

  // 2) 设置页三档按钮可点，保存后 store 与 html 同步
  ff.registry.activate('settings');
  await wait(120);
  const darkBtn = document.querySelector('.seg-theme button[data-theme="dark"]');
  result.settingsThemeButton = !!darkBtn;
  if (darkBtn) darkBtn.click();
  await wait(80);
  result.settingsThemeAfterClick = {
    attr: document.documentElement.dataset.theme,
    stored: ff.store.get().settings.app.theme,
    active: darkBtn.classList.contains('is-active'),
  };

  // 3) 任务筛选/标签保存，切页再回来仍然保留
  ff.registry.activate('tasks');
  await wait(120);
  const doneBtn = document.querySelector('.seg button[data-f="done"]');
  if (doneBtn) doneBtn.click();
  await wait(80);
  const tagChip = document.querySelector('.tag-filter button.chip-sm[data-tag="实验"]');
  if (tagChip) tagChip.click();
  await wait(80);
  result.taskUiSaved = {
    filter: ff.store.get().settings.ui.taskFilter,
    tag: ff.store.get().settings.ui.taskTag,
    rows: document.querySelectorAll('.task-row').length,
  };

  ff.registry.activate('stats');
  await wait(100);
  ff.registry.activate('tasks');
  await wait(120);
  result.taskUiAfterReturn = {
    activeFilter: ff.store.get().settings.ui.taskFilter,
    activeTag: ff.store.get().settings.ui.taskTag,
    filterButton: document.querySelector('.seg button[data-f="' + ff.store.get().settings.ui.taskFilter + '"]')?.classList.contains('is-active') || false,
    tagButton: !!document.querySelector('.tag-filter button.chip-sm[data-tag="' + ff.store.get().settings.ui.taskTag + '"]'),
    rows: document.querySelectorAll('.task-row').length,
  };

  // 4) 其他常用选择：周报周次 / 统计范围 / 图鉴季节 / 便签只看置顶
  ff.registry.activate('weekly');
  await wait(100);
  const weekSelect = document.querySelector('.wk-range');
  if (weekSelect) {
    weekSelect.value = '1';
    weekSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await wait(60);
  result.weeklyOffset = ff.store.get().settings.ui.weeklyOffset;

  ff.registry.activate('stats');
  await wait(100);
  const heat52 = document.querySelector('.seg button[data-w="52"]');
  if (heat52) heat52.click();
  await wait(60);
  result.statsHeatWeeks = ff.store.get().settings.ui.statsHeatWeeks;

  ff.registry.activate('catalog');
  await wait(100);
  const seasonTab = document.querySelector('[data-season="spring"]');
  if (seasonTab) seasonTab.click();
  await wait(60);
  result.catalogSeason = ff.store.get().settings.ui.catalogSeason;

  ff.registry.activate('notes');
  await wait(100);
  const pinnedBtn = document.querySelector('.note-filter button[data-f="pinned"]');
  if (pinnedBtn) pinnedBtn.click();
  await wait(60);
  result.notesOnlyPinned = ff.store.get().settings.ui.notesOnlyPinned;

  // 5) 最后停在设置页，验证 lastPage 写入
  ff.registry.activate('settings');
  await wait(60);
  result.lastPage = ff.store.get().settings.ui.lastPage;
  result.activeId = ff.registry.activeId;
  result.themeMode = ff.theme.current();
  result.ok = result.themeApply.attr === 'dark'
    && result.settingsThemeAfterClick.attr === 'dark'
    && result.taskUiSaved.filter === 'done'
    && result.taskUiSaved.tag === '实验'
    && result.weeklyOffset === 1
    && result.statsHeatWeeks === 52
    && result.catalogSeason === 'spring'
    && result.notesOnlyPinned === true
    && result.lastPage === 'settings';
  return result;
})()
