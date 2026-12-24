(async () => {
  document.documentElement.dataset.theme = 'dark';
  const ff = window.__ff;
  const now = Date.now();
  ff.store.replace({
    tasks: [{
      id: 'qa-focus-999',
      title: '复习',
      tag: '论文',
      estPomodoros: 3,
      focusMin: 999,
      roundsPerLong: 4,
      done: false,
      createdAt: now,
      doneAt: null,
      planDate: '2026-11-28',
      note: '',
      templateId: null,
      templateDate: null,
    }],
    taskTemplates: [],
  }, 'qa-task-focus-999');
  await new Promise((r) => setTimeout(r, 600));
  ff.registry.activate('tasks');
  await new Promise((r) => setTimeout(r, 700));
  const edit = document.querySelector('.task-row button[data-act="edit"]');
  edit?.click();
  await new Promise((r) => setTimeout(r, 700));
})()
