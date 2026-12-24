// 重复任务勾选专项：模板行上的“今天这一次”能勾、能撤，撤销后番茄钟下拉能重新看到。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const localDate = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  const todayTask = (templateId) => (store.get().tasks || [])
    .find(t => t.templateId === templateId && t.templateDate === localDate());

  registry.activate('tasks');
  await sleep(600);

  const tpl = (store.get().taskTemplates || [])[0];
  const occ0 = tpl ? todayTask(tpl.id) : null;
  const check0 = document.querySelector('.template-row .template-check');
  const meta0 = document.querySelector('.template-row .template-meta');
  R.initial = {
    template: tpl ? tpl.title : null,
    taskCount: store.get().tasks.filter(t => t.templateId === tpl.id).length,
    occurrenceDone: occ0 ? !!occ0.done : null,
    checkExists: !!check0,
    checkChecked: !!check0 && check0.classList.contains('is-on'),
    meta: meta0 ? meta0.textContent : '',
  };
  const dots0 = document.querySelectorAll('.template-row .template-dot');
  R.templateRecent = {
    dots: dots0.length,
    doneDots: document.querySelectorAll('.template-row .template-dot.is-done').length,
    openDots: document.querySelectorAll('.template-row .template-dot.is-open').length,
    label: document.querySelector('.template-recent-label') ? document.querySelector('.template-recent-label').textContent : '',
  };

  // 1) 从“今天已完成”撤销 -> 任务回到进行中，番茄钟下拉重新出现
  if (check0 && occ0) {
    check0.click();
    await sleep(600);
    const occ1 = todayTask(tpl.id);
    const row1 = document.querySelector('.task-row[data-id="' + occ1.id + '"]');
    R.afterUncheck = {
      done: !!occ1.done,
      taskRowVisible: !!row1,
      checkChecked: !!document.querySelector('.template-row .template-check').classList.contains('is-on'),
      templateTaskCount: store.get().tasks.filter(t => t.templateId === tpl.id).length,
    };

    registry.activate('pomodoro');
    await sleep(500);
    const sel = document.querySelector('[data-ref="taskSelect"]');
    const opts = sel ? Array.from(sel.options) : [];
    R.pomodoroAfterUncheck = {
      optionCount: opts.length,
      hasTask: opts.some(o => o.value === occ1.id),
      optionTitles: opts.map(o => o.textContent),
    };

    // 2) 再勾回完成 -> 下拉里消失，但模板行仍可撤销
    registry.activate('tasks');
    await sleep(500);
    const check1 = document.querySelector('.template-row .template-check');
    check1.click();
    await sleep(600);
    const occ2 = todayTask(tpl.id);
    R.afterRecheck = {
      done: !!occ2.done,
      checkChecked: !!document.querySelector('.template-row .template-check').classList.contains('is-on'),
      meta: document.querySelector('.template-row .template-meta').textContent,
      templateTaskCount: store.get().tasks.filter(t => t.templateId === tpl.id).length,
    };

    registry.activate('pomodoro');
    await sleep(500);
    const sel2 = document.querySelector('[data-ref="taskSelect"]');
    R.pomodoroAfterRecheck = {
      hasTask: sel2 ? Array.from(sel2.options).some(o => o.value === occ2.id) : null,
      hint: document.querySelector('[data-ref="taskHint"]').textContent,
    };

    // 2.5) 专注页直接撤销今天已完成的任务，不用回任务页
    const doneList = document.querySelector('[data-ref="doneList"]');
    R.pomodoroDoneList = {
      hidden: doneList ? doneList.hidden : null,
      rows: document.querySelectorAll('.pomo-done-row').length,
      names: Array.from(document.querySelectorAll('.pomo-done-name')).map(n => n.textContent),
      undoButtons: document.querySelectorAll('.pomo-done-undo').length,
    };
    const undoBtn = document.querySelector('.pomo-done-undo');
    if (undoBtn) {
      undoBtn.click();
      await sleep(600);
      const occUndo = todayTask(tpl.id);
      const selUndo = document.querySelector('[data-ref="taskSelect"]');
      R.pomodoroUndo = {
        done: occUndo ? !!occUndo.done : null,
        rows: document.querySelectorAll('.pomo-done-row').length,
        optionHas: selUndo ? Array.from(selUndo.options).some(o => o.value === occUndo.id) : null,
        hint: document.querySelector('[data-ref="taskHint"]').textContent,
      };
    }

    // 3) 今天这一条被删掉后，模板行空框仍可点，点一下补回今天
    registry.activate('tasks');
    await sleep(500);
    store.commit('qa:remove-today', (d) => {
      d.tasks = (d.tasks || []).filter(x => x.templateId !== tpl.id);
    });
    await sleep(500);
    const checkMissing = document.querySelector('.template-row .template-check');
    R.afterDelete = {
      taskCount: store.get().tasks.filter(t => t.templateId === tpl.id).length,
      checkDisabled: !!checkMissing.disabled,
      meta: document.querySelector('.template-row .template-meta').textContent,
    };
    if (checkMissing && !checkMissing.disabled) {
      checkMissing.click();
      await sleep(600);
      const occ3 = todayTask(tpl.id);
      R.afterCreate = {
        taskCount: store.get().tasks.filter(t => t.templateId === tpl.id).length,
        done: occ3 ? !!occ3.done : null,
        checkChecked: !!document.querySelector('.template-row .template-check').classList.contains('is-on'),
        lastSpawnKey: (store.get().taskTemplates || []).find(t => t.id === tpl.id).lastSpawnKey,
        meta: document.querySelector('.template-row .template-meta').textContent,
      };
    }
  }

  return R;
})();
