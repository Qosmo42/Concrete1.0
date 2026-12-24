// 八项自测：每日目标、拆段、预计数提示、备份列表、八周周报、月历回到今天、年度倒数日、小窗字号。
// 拆段部分故意跑满 2 分钟，验证「切换点各落一笔」而不是整段重复。
(async () => {
  const R = {};
  const { store, timer, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const model = await import('app://local/core/model.js');
  const time = await import('app://local/core/time.js');

  store.replace({}, 'qa-eight-reset');
  await sleep(400);

  // 1) 默认值与年度日期规则
  const def = model.defaultData();
  R.model = {
    dailyGoal: def.settings.timer.dailyGoal,
    splitMs: model.normalizeData({ timerState: {} }).data.timerState.splitMs,
    annualDeadline: model.makeDeadline({ title: '生日', date: '2024-02-29', annual: true }).annual,
    leapIn2026: time.annualKeyInYear('2024-02-29', 2026),
    nextFrom2026: time.deadlineOccurrence('2020-02-29', true, '2026-11-11'),
  };

  // 2) 备份列表：立即备份后能列出、能读回，且最多 7 条
  const bnow = await window.ff.backupNow();
  await sleep(500);
  const blist = await window.ff.backupList();
  const first = blist && blist.files && blist.files[0];
  const bread = first ? await window.ff.backupRead(first.name) : null;
  R.backup = {
    ok: !!(blist && blist.ok),
    count: blist && blist.files ? blist.files.length : -1,
    atMost7: !!(blist && blist.files && blist.files.length <= 7),
    firstKind: first && first.kind,
    readOk: !!(bread && bread.ok),
    readHasSessions: !!(bread && bread.text && bread.text.includes('"sessions"')),
    badName: (await window.ff.backupRead('../store.json')).ok,
  };

  // 3) 设置页备份面板能展开并渲染行
  registry.activate('settings');
  await sleep(350);
  const toggle = document.querySelector('[data-ref="backupToggle"]');
  if (toggle) toggle.click();
  await sleep(500);
  const bpanel = document.querySelector('[data-ref="backupList"]');
  R.backupUi = {
    hasToggle: !!toggle,
    open: !!(bpanel && !bpanel.hidden),
    items: bpanel ? bpanel.querySelectorAll('.backup-item').length : -1,
    hasRestore: !!(bpanel && bpanel.querySelector('.backup-item button')),
  };

  // 4) 专注页每日目标数字框
  registry.activate('pomodoro');
  await sleep(350);
  const goalField = Array.from(document.querySelectorAll('.field'))
    .find(f => (f.querySelector('label') || {}).textContent === '每日目标（个）');
  const goalInput = goalField ? goalField.querySelector('input') : null;
  if (goalInput) {
    goalInput.value = '6';
    goalInput.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
  }
  R.dailyGoal = {
    hasField: !!goalInput,
    value: goalInput ? Number(goalInput.value) : null,
    saved: store.get().settings.timer.dailyGoal,
    shownToday: (document.querySelector('[data-ref="todayCount"]') || {}).textContent || '',
  };

  // 5) 周报：八档，选到第 8 周时文案跟着变
  registry.activate('weekly');
  await sleep(400);
  const wr = document.querySelector('[data-ref="range"]');
  R.weekly = {
    isSelect: wr ? wr.tagName === 'SELECT' : false,
    options: wr ? wr.options.length : -1,
    first: wr && wr.options[0] ? wr.options[0].textContent : '',
    last: wr && wr.options[wr.options.length - 1] ? wr.options[wr.options.length - 1].textContent : '',
  };
  if (wr) {
    wr.value = String(wr.options.length - 1);
    wr.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(300);
    R.weekly.label = (document.querySelector('.wk-big-label') || {}).textContent || '';
    R.weekly.range = (document.querySelector('[data-ref="rangeLabel"]') || {}).textContent || '';
  }

  // 6) 统计月历：12 个月份按钮、有记录月份圆点、回到今天
  registry.activate('stats');
  await sleep(400);
  const months = document.querySelector('[data-ref="calMonths"]');
  R.calendar = {
    months: months ? months.querySelectorAll('button').length : -1,
    dots: months ? months.querySelectorAll('button.has-data').length : -1,
  };
  const prev = document.querySelector('[data-ref="calPrev"]');
  if (prev) { prev.click(); await sleep(250); }
  const beforeToday = (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '';
  const todayBtn = document.querySelector('[data-ref="calToday"]');
  if (todayBtn) { todayBtn.click(); await sleep(300); }
  R.calendar.beforeToday = beforeToday;
  R.calendar.afterToday = (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '';
  R.calendar.todaySelected = !!document.querySelector('.cal-cell.is-selected.is-today');

  // 7) 倒数日：勾选每年重复后，2 月 29 日按平年 2 月 28 日显示
  registry.activate('ddl');
  await sleep(400);
  const addTitle = document.querySelector('[data-ref="title"]');
  const addDate = document.querySelector('[data-ref="date"]');
  const addAnnual = document.querySelector('[data-ref="annual"]');
  if (addTitle) addTitle.value = '每年测试';
  if (addDate) addDate.value = '2024-02-29';
  if (addAnnual) addAnnual.checked = true;
  const addBtn = document.querySelector('[data-ref="add"]');
  if (addBtn) addBtn.click();
  await sleep(350);
  const savedDdl = store.get().deadlines.find(x => x.title === '每年测试');
  R.deadline = {
    saved: !!savedDdl,
    annual: !!(savedDdl && savedDdl.annual),
    meta: (document.querySelector('.ddl-row .ddl-meta') || {}).textContent || '',
    hasTag: !!document.querySelector('.ddl-annual-tag'),
    toggleBtn: !!document.querySelector('.ddl-row [data-act="annual"]'),
  };
  const annualBtn = document.querySelector('.ddl-row [data-act="annual"]');
  if (annualBtn) { annualBtn.click(); await sleep(300); }
  R.deadline.afterToggle = !!(store.get().deadlines.find(x => x.title === '每年测试') || {}).annual;

  // 8) 小窗字号：写入后能读回，再归位
  const font0 = await window.ff.notesUiGet();
  const fontSet = await window.ff.notesUiSet({ fontScale: 1.1 });
  const font1 = await window.ff.notesUiGet();
  await window.ff.notesUiSet({ fontScale: 1 });
  R.notes = {
    initial: font0 && font0.fontScale,
    afterSet: font1 && font1.fontScale,
    setOk: !!(fontSet && fontSet.ok),
  };

  // 9) 拆段：2 分钟专注，第 61 秒切任务；两段各记 1 分钟
  const oldTask = model.makeTask({ title: '拆段前', tag: '论文' });
  const newTask = model.makeTask({ title: '拆段后', tag: '论文' });
  store.commit('qa-eight-tasks', (d) => { d.tasks.unshift(oldTask, newTask); });
  timer.startFocus({ minutes: 2, taskId: oldTask.id });
  await sleep(61000);
  const split = timer.setTask(newTask.id);
  await sleep(61000);
  const sessions = store.get().sessions.filter(s => s.kind === 'focus');
  R.split = {
    splitMinutes: split && split.splitMinutes,
    count: sessions.length,
    first: sessions[0] && { min: sessions[0].min, completed: sessions[0].completed, taskId: sessions[0].taskId },
    second: sessions[1] && { min: sessions[1].min, completed: sessions[1].completed, taskId: sessions[1].taskId },
    oldId: oldTask.id,
    newId: newTask.id,
  };

  return R;
})();
