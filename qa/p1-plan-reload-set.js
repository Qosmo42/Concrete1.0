(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = { id: 'qa_p1_reload_task', title: '跨重启任务', tag: '论文', estPomodoros: 2, focusMin: 25, done: false, createdAt: now };
  const session = { id: 'qa_p1_reload_s', start: now - 25 * 60000, end: now, min: 25, kind: 'focus', taskId: task.id, taskTitle: task.title, tag: task.tag, completed: true };
  ff.store.replace({ tasks: [task], sessions: [session] }, 'qa-p1-reload-set');
  await sleep(250);
  ff.registry.activate('tasks');
  await sleep(300);
  const btn = document.querySelector('[data-ref="planRange"] button[data-r="week"]');
  if (btn) btn.click();
  await sleep(300);
  return {
    stored: ff.store.get().settings.ui.taskPlanRange,
    text: document.querySelector('.task-row .task-plan-val')?.textContent || '',
    ok: ff.store.get().settings.ui.taskPlanRange === 'week',
  };
})()
