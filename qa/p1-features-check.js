(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const model = await import('app://local/core/model.js');
  const sel = await import('app://local/core/selectors.js');
  const now = Date.now();
  const task = {
    id: 'qa_p1_task',
    title: '旧标题',
    tag: '论文',
    estPomodoros: 2,
    focusMin: 25,
    done: false,
    createdAt: now - 3 * 86400000,
  };
  const weekSession = {
    id: 'qa_p1_week',
    start: now - 30 * 60000,
    end: now,
    min: 30,
    kind: 'focus',
    taskId: task.id,
    taskTitle: task.title,
    completed: true,
  };
  const oldSession = {
    id: 'qa_p1_old',
    start: now - 10 * 86400000,
    end: now - 10 * 86400000 + 50 * 60000,
    min: 50,
    kind: 'focus',
    taskId: task.id,
    taskTitle: task.title,
    completed: true,
  };

  ff.store.replace({ tasks: [task], sessions: [weekSession, oldSession] }, 'qa-p1-snapshot');
  await sleep(200);
  const loaded = ff.store.get();
  const loadedSessions = loaded.sessions;
  const migrated = loadedSessions.every(s => s.tag === '论文');

  // makeSession 接受快照字段，供计时器和手动补记写入
  const made = model.makeSession({
    start: now - 60000, end: now, min: 1, taskId: task.id,
    taskTitle: '旧标题', tag: '论文', manual: true,
  });

  ff.store.commit('qa-p1-rename', (d) => {
    const t = d.tasks.find(x => x.id === task.id);
    if (t) { t.title = '新标题'; t.tag = '实验'; }
  });
  const renamed = ff.store.get();
  const tagAfterRename = sel.tagStats(renamed, now - 30 * 86400000, now + 1);
  const taskAfterRename = sel.taskStats(renamed, now - 30 * 86400000, now + 1);
  const weekAfterRename = sel.weekReport(renamed, 0);
  const tagKept = tagAfterRename.tags.some(x => x.tag === '论文' && x.min === 80);
  const taskKept = taskAfterRename.tasks.some(x => x.task === '旧标题' && x.min === 80);
  const weekTagKept = weekAfterRename.tags.some(x => x.tag === '论文');
  const weekTaskKept = weekAfterRename.tasks.some(x => x.title === '旧标题');

  // 任务页：本周 / 全部切换
  ff.registry.activate('tasks');
  await sleep(250);
  const allText = document.querySelector('.task-row .task-plan-val')?.textContent || '';
  const allStored = ff.store.get().settings.ui.taskPlanRange;
  const weekBtn = document.querySelector('[data-ref="planRange"] button[data-r="week"]');
  const allBtn = document.querySelector('[data-ref="planRange"] button[data-r="all"]');
  if (weekBtn) weekBtn.click();
  await sleep(250);
  const weekText = document.querySelector('.task-row .task-plan-val')?.textContent || '';
  const weekStored = ff.store.get().settings.ui.taskPlanRange;
  const weekActive = weekBtn ? weekBtn.classList.contains('is-active') : false;
  const allInactive = allBtn ? !allBtn.classList.contains('is-active') : false;

  // 按范围直接算分钟，确认 30 / 80 的口径
  const win = new Date();
  win.setHours(0, 0, 0, 0);
  win.setDate(win.getDate() - ((win.getDay() + 6) % 7));
  const weekMinutes = sel.taskMinutes(renamed, task.id, '旧标题', win.getTime(), now);
  const allMinutes = sel.taskMinutes(renamed, task.id, '旧标题');

  // 删除任务后，历史仍按快照归集
  ff.store.commit('qa-p1-delete', (d) => { d.tasks = []; });
  const deleted = ff.store.get();
  const tagAfterDelete = sel.tagStats(deleted, now - 30 * 86400000, now + 1);
  const taskAfterDelete = sel.taskStats(deleted, now - 30 * 86400000, now + 1);
  const tagSurvivesDelete = tagAfterDelete.tags.some(x => x.tag === '论文');
  const taskSurvivesDelete = taskAfterDelete.tasks.some(x => x.task === '旧标题');

  return {
    migrated,
    madeTag: made.tag,
    tagKept,
    taskKept,
    weekTagKept,
    weekTaskKept,
    allText,
    weekText,
    allStored,
    weekStored,
    weekActive,
    allInactive,
    weekMinutes,
    allMinutes,
    tagSurvivesDelete,
    taskSurvivesDelete,
    ok: migrated
      && made.tag === '论文'
      && tagKept && taskKept && weekTagKept && weekTaskKept
      && allText.includes('实际 1 小时 20 分') && allText.includes('超出 60%')
      && weekText.includes('本周实际 30 分钟') && weekText.includes('60%')
      && allStored === 'all' && weekStored === 'week' && weekActive && allInactive
      && weekMinutes === 30 && allMinutes === 80
      && tagSurvivesDelete && taskSurvivesDelete,
  };
})()
