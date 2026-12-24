(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = (id, title, done, doneAt) => ({
    id, title, tag: '论文', estPomodoros: 1, focusMin: 0, roundsPerLong: 0,
    done: !!done, createdAt: now - 5 * 86400000, doneAt: doneAt || null,
    note: '', templateId: null, templateDate: null,
  });

  ff.store.commit('qa:archive-actions-seed', (d) => {
    d.tasks = [
      task('qa-doing-a', '正在写的结果部分', false),
      task('qa-doing-b', '待补的实验记录', false),
      task('qa-done-today', '今天完成的图表', true, now - 3600000),
      task('qa-done-yesterday', '昨天完成的初稿', true, now - 86400000),
      task('qa-done-old', '三天前完成的作业', true, now - 3 * 86400000),
    ];
    d.settings.ui.taskFilter = 'done';
    d.settings.ui.taskTag = '__all__';
    d.settings.ui.taskPlanRange = 'all';
    d.taskTemplates = [];
  });

  ff.registry.activate('tasks');
  await wait(400);
  document.querySelector('[data-ref="filter"] button[data-f="done"]')?.click();
  await wait(250);

  const doneRows = Array.from(document.querySelectorAll('.task-row.is-done'));
  const groups = Array.from(document.querySelectorAll('.task-group-label')).map(n => n.textContent);
  const titles = doneRows.map(n => n.querySelector('.task-title')?.textContent || '');
  const doneMoveButtons = document.querySelectorAll('.task-row.is-done .task-move').length;

  document.querySelector('[data-ref="filter"] button[data-f="all"]')?.click();
  await wait(250);
  const doingMoveButtons = document.querySelectorAll('.task-row:not(.is-done) .task-move').length;
  const doneAtLabels = Array.from(document.querySelectorAll('.task-row.is-done .task-done-at')).map(n => n.textContent);

  return {
    ok: doneRows.length === 3
      && groups[0] === '今天完成'
      && groups[1] === '昨天完成'
      && doneMoveButtons === 0
      && doingMoveButtons === 4
      && titles[0] === '今天完成的图表'
      && titles[1] === '昨天完成的初稿'
      && doneAtLabels.length === 3,
    doneRows: doneRows.length,
    groups,
    titles,
    doneAtLabels,
    doneMoveButtons,
    doingMoveButtons,
  };
})()
