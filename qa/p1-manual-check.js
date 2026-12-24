(async () => {
  // 补记的「任务」已从下拉改成手写名称：这里验证「手写一个与未完成任务同名的名字」
  // 仍然沿用该任务的 id 与标签，任务页累计口径不变。
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = { id: 'qa_p1_manual_task', title: '补记任务', tag: '论文', done: false, createdAt: now };
  ff.store.replace({ tasks: [task], sessions: [] }, 'qa-p1-manual');
  await sleep(250);
  ff.registry.activate('pomodoro');
  await sleep(300);
  const add = document.querySelector('[data-ref="manualAdd"]');
  if (add) add.click();
  await sleep(200);
  const min = document.querySelector('[data-ref="logMin"]');
  const taskName = document.querySelector('[data-ref="logTaskName"]');
  const save = document.querySelector('[data-ref="logSave"]');
  if (min) min.value = '5';
  if (taskName) taskName.value = '补记任务';
  if (save) save.click();
  await sleep(350);
  const sessions = ff.store.get().sessions || [];
  const added = sessions.find(s => s.manual && s.taskId === task.id);
  return {
    added: !!added,
    min: added ? added.min : null,
    title: added ? added.taskTitle : null,
    tag: added ? added.tag : null,
    ok: !!added && added.taskTitle === '补记任务' && added.tag === '论文' && added.min === 5,
  };
})()
