// 实用功能自测：重复任务生成、手动补记/修正/删除、防休眠 IPC、崩溃恢复口径。
(async () => {
  const R = {};
  const { store, timer, registry, bus } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const key = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  store.replace({}, 'qa-practical-reset');
  await sleep(300);

  const model = await import('app://local/core/model.js');
  const tpl = await import('app://local/core/task-templates.js');

  // 1) 每天模板：当天生成一次，重复调用不重复生成
  const daily = model.makeTemplate({ title: '读 30 页文献', tag: '论文', estPomodoros: 2, repeat: 'daily' });
  store.commit('template:add', (d) => { d.taskTemplates.unshift(daily); });
  const spawn1 = tpl.spawnDueTemplates(store);
  const spawn2 = tpl.spawnDueTemplates(store);
  const dailyTask = store.get().tasks.find(t => t.templateId === daily.id);
  R.daily = {
    spawn1, spawn2,
    taskCount: store.get().tasks.filter(t => t.templateId === daily.id).length,
    task: dailyTask ? { title: dailyTask.title, tag: dailyTask.tag, est: dailyTask.estPomodoros, date: dailyTask.templateDate } : null,
  };

  // 2) 每周模板：非当天不生成，当天生成一次
  const todayDow = new Date().getDay();
  const otherDow = (todayDow + 3) % 7;
  const weeklyOther = model.makeTemplate({ title: '周日复盘', tag: '杂务', repeat: 'weekly', weekday: otherDow });
  const weeklyToday = model.makeTemplate({ title: '每周整理实验记录', tag: '实验', repeat: 'weekly', weekday: todayDow });
  store.commit('template:add', (d) => { d.taskTemplates.push(weeklyOther, weeklyToday); });
  R.weekly = {
    otherSpawn: tpl.spawnDueTemplates(store),
    otherTask: store.get().tasks.some(t => t.templateId === weeklyOther.id),
    todaySpawn: tpl.spawnDueTemplates(store),
    todayTaskCount: store.get().tasks.filter(t => t.templateId === weeklyToday.id).length,
  };

  // 3) 重复任务页面：能显示模板、能新建
  registry.activate('tasks');
  await sleep(300);
  const tplAdd = document.querySelector('[data-ref="tplAdd"]');
  const rowsBefore = document.querySelectorAll('.template-row').length;
  if (tplAdd) tplAdd.click();
  await sleep(150);
  const tplTitle = document.querySelector('[data-ref="tplTitle"]');
  const tplSave = document.querySelector('[data-ref="tplSave"]');
  if (tplTitle && tplSave) {
    tplTitle.value = '背 20 个单词';
    tplSave.click();
  }
  await sleep(300);
  R.templateUi = {
    rowsBefore,
    rowsAfter: document.querySelectorAll('.template-row').length,
    added: store.get().taskTemplates.some(t => t.title === '背 20 个单词'),
    formHidden: !!document.querySelector('[data-ref="templateForm"]') && document.querySelector('[data-ref="templateForm"]').hidden,
  };

  // 4) 专注页：补记 → 修正 → 删除
  registry.activate('pomodoro');
  await sleep(300);
  const addBtn = document.querySelector('[data-ref="manualAdd"]');
  if (addBtn) addBtn.click();
  await sleep(150);
  const setVal = (sel, v) => { const e = document.querySelector(sel); if (e) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } };
  setVal('[data-ref="logTime"]', '09:10');
  setVal('[data-ref="logMin"]', '35');
  const logDone = document.querySelector('[data-ref="logDone"]');
  if (logDone) logDone.checked = true;
  const saveBtn = document.querySelector('[data-ref="logSave"]');
  if (saveBtn) saveBtn.click();
  await sleep(300);
  const manual = store.get().sessions.find(s => s.manual);
  R.manualAdd = {
    sessionCount: store.get().sessions.length,
    exists: !!manual,
    min: manual ? manual.min : null,
    completed: manual ? manual.completed : null,
    sameDay: manual ? key(manual.start) === key(Date.now()) : false,
  };

  if (manual) {
    const editBtn = document.querySelector('.today-log-edit');
    if (editBtn) editBtn.click();
    await sleep(150);
    setVal('[data-ref="logMin"]', '42');
    const save2 = document.querySelector('[data-ref="logSave"]');
    if (save2) save2.click();
    await sleep(300);
    const edited = store.get().sessions.find(s => s.id === manual.id);
    R.manualEdit = { min: edited ? edited.min : null, exists: !!edited };
  }

  // 删除：打开编辑区后点删除，再确认
  const editBtn2 = document.querySelector('.today-log-edit');
  if (editBtn2) editBtn2.click();
  await sleep(150);
  const delBtn = document.querySelector('[data-ref="logDelete"]');
  if (delBtn) delBtn.click();
  await sleep(150);
  const dialogOk = document.querySelector('.dialog .btn-danger');
  if (dialogOk) dialogOk.click();
  await sleep(300);
  R.manualDelete = {
    remaining: store.get().sessions.filter(s => s.manual).length,
  };

  // 5) 防休眠 IPC：开启再关闭
  try {
    const on = await window.ff.setKeepAwake(true);
    const off = await window.ff.setKeepAwake(false);
    R.keepAwake = { on, off };
  } catch (e) {
    R.keepAwake = { error: e.message };
  }

  // 6) 崩溃恢复：关闭一小时，只应恢复已专注的 2 分钟，而不是 1 小时
  const fake = {
    state: {
      settings: { timer: { focusMin: 50, breakMin: 10, longBreakMin: 20, roundsPerLong: 4, autoStartBreak: false, autoStartFocus: false, sound: false, notify: false } },
      tasks: [],
      timerState: {
        status: 'running', mode: 'pomodoro', kind: 'focus', targetMs: 5 * 60000,
        baseMs: 0, savedElapsedMs: 2 * 60000,
        startedAt: Date.now() - 3600000, sessionStartAt: Date.now() - 3600000,
        taskId: null, round: 1,
      },
    },
    get() { return this.state; },
    commit(reason, mut) { mut(this.state); },
    commitSilent(reason, mut) { mut(this.state); },
  };
  const { createTimer } = await import('app://local/core/timer.js');
  const t2 = createTimer({
    store: fake,
    bus: { emit() {} },
    notifier: { notify() {}, trayText() {} },
  });
  t2.restore();
  const s2 = t2.snapshot();
  t2.stopLoop();
  R.restore = {
    status: s2.status,
    elapsedMin: Math.round(s2.elapsedMs / 60000 * 10) / 10,
    remainMin: Math.round(s2.remainMs / 60000 * 10) / 10,
  };

  return R;
})();
