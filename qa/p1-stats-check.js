(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = { id: 'qa_p1_stats_task', title: '旧任务名', tag: '论文', done: false, createdAt: now };
  const session = { id: 'qa_p1_stats_s', start: now - 40 * 60000, end: now, min: 40, kind: 'focus', taskId: task.id, taskTitle: task.title, tag: task.tag, completed: true };
  ff.store.replace({ tasks: [task], sessions: [session] }, 'qa-p1-stats');
  await sleep(250);
  ff.registry.activate('stats');
  await sleep(350);
  const tagSel = document.querySelector('[data-ref="filterTag"]');
  const taskSel = document.querySelector('[data-ref="filterTask"]');
  const values = (sel) => sel ? Array.from(sel.options).map(o => o.value) : [];
  const beforeTags = values(tagSel);
  const beforeTasks = values(taskSel);
  if (tagSel) { tagSel.value = '论文'; tagSel.dispatchEvent(new Event('change', { bubbles: true })); }
  await sleep(250);
  const hint = document.querySelector('[data-ref="filterHint"]')?.textContent || '';
  ff.store.commit('qa-p1-stats-rename', (d) => {
    const t = d.tasks.find(x => x.id === task.id);
    if (t) { t.title = '新任务名'; t.tag = '实验'; }
  });
  await sleep(350);
  const afterTags = values(document.querySelector('[data-ref="filterTag"]'));
  const afterTasks = values(document.querySelector('[data-ref="filterTask"]'));
  return {
    beforeTags, beforeTasks, afterTags, afterTasks, hint,
    ok: beforeTags.includes('论文') && beforeTasks.includes('旧任务名')
      && afterTags.includes('论文') && !afterTags.includes('实验')
      && afterTasks.includes('旧任务名') && !afterTasks.includes('新任务名')
      && hint.includes('标签：论文'),
  };
})()
