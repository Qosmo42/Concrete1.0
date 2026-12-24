// P1/P2 自测：模板编辑、补记选日期、重复任务结转/清理、15 秒补存、任务搜索与手动排序、屏幕常亮模式。
(async () => {
  const R = {};
  const { store, timer, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const dk = (offset = 0) => {
    const d = new Date(Date.now() - offset * 86400000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const localDate = (ts) => {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const model = await import('app://local/core/model.js');
  const tplMod = await import('app://local/core/task-templates.js');

  store.replace({}, 'qa-p1p2-reset');
  await sleep(300);

  // 1) 未完成的重复任务：跨天后结转同一条，而不是又生成一条
  const tpl = model.makeTemplate({ title: '读文献', tag: '论文', estPomodoros: 2, repeat: 'daily' });
  const old = model.makeTask({ title: '读文献', tag: '论文', estPomodoros: 2, templateId: tpl.id, templateDate: dk(1) });
  store.commit('qa-seed', (d) => {
    d.taskTemplates.unshift(tpl);
    d.tasks.unshift(old);
    d.taskTemplates[0].lastSpawnKey = '';
  });
  const spawn1 = tplMod.spawnDueTemplates(store);
  const afterCarry = store.get();
  R.carry = {
    spawn: spawn1,
    count: afterCarry.tasks.filter(t => t.templateId === tpl.id).length,
    sameId: afterCarry.tasks.some(t => t.id === old.id),
    date: afterCarry.tasks.find(t => t.id === old.id)?.templateDate,
    expectedDate: dk(0),
  };

  // 2) 模板编辑：改标题后今天已生成的任务同步改名，且不重复生成
  registry.activate('tasks');
  await sleep(300);
  const editBtn = document.querySelector('.template-edit');
  if (editBtn) editBtn.click();
  await sleep(150);
  const tplTitle = document.querySelector('[data-ref="tplTitle"]');
  const tplSave = document.querySelector('[data-ref="tplSave"]');
  if (tplTitle) tplTitle.value = '读 50 页文献';
  if (tplSave) tplSave.click();
  await sleep(300);
  R.editTemplate = {
    templateTitle: store.get().taskTemplates[0]?.title,
    taskTitle: store.get().tasks.find(t => t.templateId === tpl.id)?.title,
    count: store.get().tasks.filter(t => t.templateId === tpl.id).length,
    formHidden: !!document.querySelector('[data-ref="templateForm"]')?.hidden,
  };

  // 3) 清理 7 天前已完成的重复任务：入口可见，确认后删除，统计不动
  const doneOld = model.makeTask({ title: '旧任务', tag: '论文', templateId: tpl.id, templateDate: dk(9) });
  doneOld.done = true;
  doneOld.doneAt = Date.now() - 8 * 86400000;
  store.commit('qa-old-done', (d) => { d.tasks.push(doneOld); });
  await sleep(200);
  const cleanBtn = document.querySelector('[data-ref="tplClean"]');
  const cleanVisible = !!cleanBtn && !cleanBtn.hidden;
  if (cleanBtn) cleanBtn.click();
  await sleep(150);
  const cleanOk = document.querySelector('.dialog .btn-danger');
  if (cleanOk) cleanOk.click();
  await sleep(300);
  R.clean = {
    visible: cleanVisible,
    removed: !store.get().tasks.some(t => t.id === doneOld.id),
    remainingTpl: store.get().tasks.filter(t => t.templateId === tpl.id).length,
  };

  // 4) 补记：可以填 3 天前，统计按那天的 start 计算
  registry.activate('pomodoro');
  await sleep(300);
  const addBtn = document.querySelector('[data-ref="manualAdd"]');
  if (addBtn) addBtn.click();
  await sleep(150);
  const setVal = (sel, v) => {
    const el = document.querySelector(sel);
    if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  setVal('[data-ref="logDate"]', dk(3));
  setVal('[data-ref="logTime"]', '09:10');
  setVal('[data-ref="logMin"]', '20');
  const doneBox = document.querySelector('[data-ref="logDone"]');
  if (doneBox) doneBox.checked = true;
  const saveBtn = document.querySelector('[data-ref="logSave"]');
  if (saveBtn) saveBtn.click();
  await sleep(300);
  const manual = store.get().sessions.find(s => s.manual);
  R.backfillPast = {
    exists: !!manual,
    date: manual ? localDate(manual.start) : '',
    expected: dk(3),
    min: manual ? manual.min : null,
    isPast: manual ? localDate(manual.start) === dk(3) : false,
  };

  // 5) 任务搜索 + 手动排序
  store.replace({}, 'qa-tasks-order-reset');
  await sleep(300);
  const tA = model.makeTask({ title: 'Alpha', tag: '论文' });
  const tB = model.makeTask({ title: 'Beta', tag: '实验' });
  const tC = model.makeTask({ title: 'Gamma', tag: '杂务' });
  store.commit('qa-tasks-add', (d) => { d.tasks.unshift(tC, tB, tA); });
  registry.activate('tasks');
  await sleep(300);
  const search = document.querySelector('[data-ref="search"]');
  if (search) {
    search.value = 'Beta';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(200);
  }
  const searchRows = [...document.querySelectorAll('.task-row .task-title')].map(x => x.textContent);
  if (search) {
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(200);
  }
  const rowIdsBefore = [...document.querySelectorAll('.task-row')].map(x => x.dataset.id);
  const firstMove = document.querySelector('.task-row .task-move[data-act="down"]');
  if (firstMove) firstMove.click();
  await sleep(250);
  const rowIdsAfter = [...document.querySelectorAll('.task-row')].map(x => x.dataset.id);
  R.taskUi = {
    searchRows,
    orderBefore: rowIdsBefore,
    orderAfter: rowIdsAfter,
    firstOrderChanged: rowIdsAfter[0] === rowIdsBefore[1] && rowIdsAfter[1] === rowIdsBefore[0],
  };

  // 6) 屏幕常亮：display 模式能开能关，主进程应记录 prevent-display-sleep
  try {
    const on = await window.ff.setKeepAwake(true, 'display');
    const off = await window.ff.setKeepAwake(false);
    R.keepDisplay = { on, off };
  } catch (e) { R.keepDisplay = { error: e.message }; }

  // 7) 计时状态同步给主进程（退出确认用）
  try {
    const set = await window.ff.setTimerStatus({ status: 'running', kind: 'focus' });
    await window.ff.setTimerStatus({ status: 'idle', kind: 'focus' });
    R.timerStatus = { ok: !!(set && set.ok) };
  } catch (e) { R.timerStatus = { error: e.message }; }

  // 8) 15 秒补存：跑 16 秒后 savedElapsedMs 应该超过 15 秒
  timer.startFocus({ minutes: 1 });
  await sleep(16200);
  const saved = Number(store.get().timerState?.savedElapsedMs || 0);
  R.autosave = { saved, over15s: saved >= 15000 };
  timer.abandon('qa');
  await sleep(300);

  // 9) 退出前强制落盘接口存在
  R.flush = { exists: typeof timer.flush === 'function', status: timer.snapshot().status };

  return R;
})();
