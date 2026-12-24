(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const task = (id, title, done, doneAt, extra = {}) => ({
    id, title, tag: extra.tag || '论文', estPomodoros: extra.estPomodoros || 1,
    focusMin: extra.focusMin || 0, roundsPerLong: extra.roundsPerLong || 0,
    done: !!done, createdAt: now - 2 * 86400000, doneAt: doneAt || null,
    note: '', templateId: null, templateDate: null,
  });

  ff.store.commit('qa:task-edit-seed', (d) => {
    d.tasks = [
      task('qa-now', '改论文第三节图表', false, null, { estPomodoros: 3, focusMin: 25, roundsPerLong: 2 }),
      task('qa-today', '补实验数据', true, now),
      task('qa-yesterday', '整理参考文献', true, now - 86400000),
      task('qa-old', '课程作业初稿', true, now - 3 * 86400000),
      task('qa-notime', '旧版完成的任务', true, null),
    ];
    d.taskTemplates = [];
  });
  ff.registry.activate('tasks');
  // 页面首帧渲染有延迟，等任务行真正出现再找编辑按钮
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('.task-row')) break;
    await wait(100);
  }
  await wait(200);

  const editBtn = document.querySelector('.task-row button[data-act="edit"]');
  if (!editBtn) return { ok: false, step: 'edit-button-missing' };
  editBtn.click();
  await wait(80);

  const inputs = Array.from(document.querySelectorAll('.task-edit-dialog input'));
  if (inputs.length < 4) return { ok: false, step: 'edit-inputs-missing', count: inputs.length };
  inputs[0].value = '改论文第三节图表（已改）';
  inputs[1].value = '4';
  inputs[2].value = '1000';
  inputs[3].value = '2';
  document.querySelector('.task-edit-dialog .btn-primary').click();
  await wait(100);
  const limitMsg = (document.querySelector('.task-edit-error') || {}).textContent || '';
  const stayedOpen = !!document.querySelector('.task-edit-dialog');
  inputs[2].value = '999';
  document.querySelector('.task-edit-dialog .btn-primary').click();
  await wait(120);

  const saved = ff.store.get().tasks.find(t => t.id === 'qa-now');
  if (!saved) return { ok: false, step: 'task-missing-after-save' };

  ff.registry.activate('pomodoro');
  ff.timer.setTask('qa-now');
  ff.timer.startFocus({ taskId: 'qa-now' });
  const snap = ff.timer.snapshot();
  const running = { status: snap.status, taskId: snap.taskId, targetMs: snap.targetMs, focusMin: snap.targetMs / 60000 };
  ff.timer.abandon();

  ff.registry.activate('tasks');
  await wait(80);
  const doneBtn = document.querySelector('[data-f="done"]');
  if (doneBtn) doneBtn.click();
  await wait(80);
  const groups = Array.from(document.querySelectorAll('.task-group-label')).map(n => n.textContent);
  const doneRows = Array.from(document.querySelectorAll('.task-row.is-done .task-title')).map(n => n.textContent);

  // 编辑弹窗是全局 DOM：页面被切走时必须一起收起，键盘监听随视图作用域回收。
  const reopen = document.querySelector('.task-row button[data-act="edit"]');
  if (reopen) { reopen.click(); await wait(100); }
  const dialogBeforeSwitch = !!document.querySelector('.task-edit-dialog');
  ff.registry.activate('pomodoro');
  await wait(160);
  const dialogHost = document.getElementById('dialog-host');
  const dialogClosedOnSwitch = !!dialogHost && dialogHost.hidden === true &&
    !dialogHost.querySelector('.task-edit-dialog');

  return {
    ok: !!saved && snap.targetMs === 999 * 60000 && saved.focusMin === 999 &&
      inputs[2].max === '999' && limitMsg.includes('1–999') && stayedOpen &&
      groups[0] === '今天完成' && dialogBeforeSwitch && dialogClosedOnSwitch,
    saved: {
      title: saved.title, tag: saved.tag, estPomodoros: saved.estPomodoros,
      focusMin: saved.focusMin, roundsPerLong: saved.roundsPerLong,
    },
    timer: running,
    limit: { max: inputs[2].max, message: limitMsg, stayedOpen },
    groups,
    doneRows,
    groupCount: groups.length,
    dialog: { beforeSwitch: dialogBeforeSwitch, closedOnSwitch: dialogClosedOnSwitch },
  };
})()
