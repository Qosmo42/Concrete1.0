(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = { id: 'qa_p1_timer_task', title: '计时任务', tag: '实验', done: false, createdAt: now };
  ff.store.replace({ tasks: [task], sessions: [] }, 'qa-p1-timer');
  await sleep(250);
  ff.timer.startFocus({ minutes: 1, taskId: task.id });
  await sleep(64000);
  try { ff.timer.abandon('qa-timeout'); } catch (e) { /* 已自然结束 */ }
  await sleep(600);
  const sessions = ff.store.get().sessions || [];
  const recorded = sessions.find(s => s.taskId === task.id);
  return {
    recorded: !!recorded,
    min: recorded ? recorded.min : null,
    title: recorded ? recorded.taskTitle : null,
    tag: recorded ? recorded.tag : null,
    completed: recorded ? recorded.completed : null,
    ok: !!recorded && recorded.taskTitle === '计时任务' && recorded.tag === '实验',
  };
})()
