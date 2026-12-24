/* 2.5.40 专项：全应用原生 input[type=date] 统一为应用内日历
   覆盖：任务页 / 任务编辑 / 倒数日 / 补记 / 周报内嵌日期的包装、宽度、
   选择写回与 input+change 事件、min/max、清除、程序改值、键盘、月视图、
   弹窗内 Esc 只收日历不关弹窗、动态新增与移除。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 7000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(70);
    }
    return null;
  };
  const pad2 = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const todayKey = () => keyOf(new Date());
  const addKey = (key, delta) => {
    const p = key.split('-').map(Number);
    return keyOf(new Date(p[0], p[1] - 1, p[2] + delta, 12));
  };
  const wrapOf = (input) => input && input.parentElement;
  const btnOf = (input) => wrapOf(input) && wrapOf(input).querySelector('.ui-date-btn');
  const isWrapped = (input) => {
    const wrap = wrapOf(input);
    return !!(input && input.classList.contains('ui-native-date') && wrap &&
      wrap.classList.contains('ui-date') && wrap.querySelector('.ui-date-btn'));
  };
  const panel = () => document.getElementById('ui-date-panel');
  const panelOpen = () => panel() && panel().hidden === false;
  const openBy = async (input) => {
    if (panelOpen()) return true;
    btnOf(input).click();
    return waitFor(panelOpen, 2500);
  };
  const day = (key) => panel() && panel().querySelector('.ui-date-day[data-key="' + key + '"]');
  const selectedLabel = (input) => btnOf(input).querySelector('.ui-date-label').textContent.trim();

  try {
    const ff = window.__ff;
    const { store, registry } = ff;
    const original = JSON.parse(JSON.stringify(store.get()));
    const now = Date.now();
    const seed = JSON.parse(JSON.stringify(store.get()));
    seed.tasks = [
      {
        id: 'qa_date_task', title: '日期选择测试', tag: '其他', estPomodoros: 1, done: false,
        createdAt: now, doneAt: null, note: '', planDate: addKey(todayKey(), -3),
      },
    ];
    seed.sessions = [];
    seed.deadlines = [];
    // 2.5.41 起过期任务归档到「未完成」；这条例子的安排日在 3 天前，先把视图切到未完成
    if (!seed.settings.ui) seed.settings.ui = {};
    seed.settings.ui.taskFilter = 'pending';
    seed.settings.ui.taskTag = '全部';
    store.replace(seed, 'qa-r137-date-ui');

    // 1) 任务页：添加任务的日期框包装、尺寸、程序改值
    registry.activate('tasks');
    const tasksPage = await waitFor(() => document.querySelector('.tasks-page'));
    if (!tasksPage) throw new Error('tasks page missing');
    await sleep(650);
    const plan = tasksPage.querySelector('[data-ref="planDate"]');
    check('tasks-plan-wrapped', isWrapped(plan), plan && plan.className);
    check('tasks-native-hidden', plan && getComputedStyle(plan).opacity === '0' && plan.tabIndex === -1,
      plan && { opacity: getComputedStyle(plan).opacity, tab: plan.tabIndex });
    const planWrap = wrapOf(plan);
    check('tasks-plan-width', planWrap && Math.abs(planWrap.getBoundingClientRect().width - 132) <= 1,
      planWrap && planWrap.getBoundingClientRect().width);
    check('tasks-plan-height', planWrap && Math.abs(planWrap.getBoundingClientRect().height - 28) <= 1,
      planWrap && planWrap.getBoundingClientRect().height);
    check('tasks-btn-visible', btnOf(plan).getBoundingClientRect().height >= 26, btnOf(plan).getBoundingClientRect().height);

    const target2 = addKey(todayKey(), 2);
    plan.value = target2;
    await sleep(120);
    check('programmatic-value-sync', selectedLabel(plan) === target2, selectedLabel(plan));

    // 2) 打开日历、min 之前的日期禁用、选择写回并派发 input/change
    let inputCount = 0;
    let changeCount = 0;
    plan.addEventListener('input', () => { inputCount += 1; });
    plan.addEventListener('change', () => { changeCount += 1; });
    const opened = await openBy(plan);
    check('panel-open-on-click', opened);
    check('panel-role-dialog', panel() && panel().getAttribute('role') === 'dialog', panel() && panel().getAttribute('role'));
    check('panel-has-grid', panel() && panel().querySelectorAll('.ui-date-day').length === 42,
      panel() && panel().querySelectorAll('.ui-date-day').length);
    const yesterday = addKey(todayKey(), -1);
    check('min-before-disabled', yesterday && day(yesterday) && day(yesterday).disabled === true,
      yesterday && day(yesterday) && { disabled: day(yesterday).disabled });
    const pick = addKey(todayKey(), 4);
    const pickDay = day(pick);
    check('target-day-enabled', !!pickDay && !pickDay.disabled, pick);
    if (pickDay) pickDay.click();
    await sleep(220);
    check('value-written', plan.value === pick, plan.value);
    check('label-written', selectedLabel(plan) === pick, selectedLabel(plan));
    check('input-event-fired', inputCount >= 1, inputCount);
    check('change-event-fired', changeCount >= 1, changeCount);
    check('panel-closed-after-pick', panel().hidden === true, panel().hidden);
    check('focus-back-to-button', document.activeElement === btnOf(plan), document.activeElement && document.activeElement.className);

    // 3) 键盘：方向键移动、Enter 选中、Esc 收起并回焦
    await openBy(plan);
    await sleep(120);
    const focusDay = document.activeElement;
    check('open-focuses-day', !!focusDay && focusDay.classList.contains('ui-date-day'),
      focusDay && focusDay.className);
    if (focusDay && focusDay.classList.contains('ui-date-day')) {
      focusDay.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await sleep(180);
      const moved = document.activeElement && document.activeElement.dataset.key;
      check('arrow-moves-day', moved === addKey(pick, 1), { moved, want: addKey(pick, 1) });
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sleep(240);
      check('enter-picks-day', plan.value === addKey(pick, 1), plan.value);
      check('enter-closes', panel().hidden === true);
    } else {
      check('arrow-moves-day', false, 'no focused day');
      check('enter-picks-day', false, 'no focused day');
      check('enter-closes', false, 'no focused day');
    }

    // 4) 点外部收起
    await openBy(plan);
    check('outside-before', panel().hidden === false);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(160);
    check('outside-closes', panel().hidden === true);

    // 5) 任务编辑弹窗：Esc 只收日历，不关弹窗；选日期不保存也能正常回写
    document.querySelector('[data-ref="filter"] [data-f="pending"]').click();
    await sleep(320);
    const row = document.querySelector('.task-row[data-id="qa_date_task"]');
    const editBtn = row && row.querySelector('[data-act="edit"]');
    check('task-edit-entry', !!editBtn);
    if (editBtn) {
      editBtn.click();
      const dialog = await waitFor(() => document.querySelector('.task-edit-form'));
      await sleep(300);
      const editDate = dialog && dialog.querySelector('input[type="date"]');
      check('task-edit-date-wrapped', isWrapped(editDate), editDate && editDate.className);
      check('task-edit-date-height', wrapOf(editDate) && Math.abs(wrapOf(editDate).getBoundingClientRect().height - 38) <= 1,
        wrapOf(editDate) && wrapOf(editDate).getBoundingClientRect().height);
      await openBy(editDate);
      await sleep(90);
      check('dialog-date-open', panel().hidden === false);
      check('old-plan-value-kept', editDate.value === addKey(todayKey(), -3), editDate.value);
      const nowKey = todayKey();
      const nowParts = nowKey.split('-').map(Number);
      const titleText = panel().querySelector('.ui-date-title').textContent.trim();
      check('old-plan-opens-at-today-month', titleText === nowParts[0] + '年' + nowParts[1] + '月', titleText);
      check('old-plan-focus-valid',
        document.activeElement.classList.contains('ui-date-day') && document.activeElement.disabled === false,
        document.activeElement && { key: document.activeElement.dataset.key, disabled: document.activeElement.disabled });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(180);
      check('dialog-date-esc-closes-picker', panel().hidden === true);
      check('dialog-still-open-after-esc', !!document.querySelector('.task-edit-form'));
      check('dialog-date-esc-refocus', document.activeElement === btnOf(editDate),
        document.activeElement && document.activeElement.className);

      const editPick = addKey(todayKey(), 8);
      await openBy(editDate);
      const editDay = day(editPick);
      check('edit-target-enabled', !!editDay && !editDay.disabled, editPick);
      if (editDay) editDay.click();
      await sleep(220);
      check('edit-value-written', editDate.value === editPick, editDate.value);
      check('edit-dialog-stays-after-pick', !!document.querySelector('.task-edit-form'));
      const cancel = document.querySelector('.task-edit-form').parentNode.querySelector('button.btn-ghost');
      if (cancel) cancel.click();
      await sleep(180);
      check('edit-dialog-closed', !document.querySelector('.task-edit-form'));
    } else {
      check('task-edit-date-wrapped', false, 'no edit button');
    }

    // 6) 倒数日：开始 / 结束日期都包装，结束日期保持 148px
    registry.activate('ddl');
    const ddlPage = await waitFor(() => document.querySelector('.ddl-page'));
    if (!ddlPage) throw new Error('ddl page missing');
    await sleep(500);
    const ddlStart = ddlPage.querySelector('[data-ref="date"]');
    const ddlEnd = ddlPage.querySelector('[data-ref="endDate"]');
    check('ddl-start-wrapped', isWrapped(ddlStart));
    check('ddl-end-wrapped', isWrapped(ddlEnd));
    const ddlStartWrap = wrapOf(ddlStart);
    check('ddl-start-width', ddlStartWrap && Math.abs(ddlStartWrap.getBoundingClientRect().width - 138) <= 1,
      ddlStartWrap && ddlStartWrap.getBoundingClientRect().width);
    await openBy(ddlStart);
    const ddlPick = addKey(todayKey(), 3);
    const ddlDay = day(ddlPick);
    check('ddl-target-enabled', !!ddlDay && !ddlDay.disabled, ddlPick);
    if (ddlDay) ddlDay.click();
    await sleep(220);
    check('ddl-value-written', ddlStart.value === ddlPick, ddlStart.value);
    const range = ddlPage.querySelector('[data-ref="range"]');
    range.checked = true;
    range.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    check('ddl-range-row-visible', !ddlPage.querySelector('[data-ref="rangeRow"]').hidden);
    const ddlEndWrap = wrapOf(ddlEnd);
    check('ddl-end-width', ddlEndWrap && Math.abs(ddlEndWrap.getBoundingClientRect().width - 148) <= 1,
      ddlEndWrap && ddlEndWrap.getBoundingClientRect().width);
    await openBy(ddlEnd);
    const ddlEndPick = addKey(todayKey(), 10);
    const ddlEndDay = day(ddlEndPick);
    check('ddl-end-target-enabled', !!ddlEndDay && !ddlEndDay.disabled, ddlEndPick);
    if (ddlEndDay) ddlEndDay.click();
    await sleep(220);
    check('ddl-end-value-written', ddlEnd.value === ddlEndPick, ddlEnd.value);
    range.checked = false;
    range.dispatchEvent(new Event('change', { bubbles: true }));

    // 7) 补记：100px 日期框，max=今天，明天禁用
    registry.activate('pomodoro');
    await waitFor(() => document.querySelector('[data-ref="manualAdd"]'));
    await sleep(450);
    const manualAdd = document.querySelector('[data-ref="manualAdd"]');
    manualAdd.click();
    await sleep(350);
    const logDate = document.querySelector('[data-ref="logDate"]');
    check('log-date-wrapped', isWrapped(logDate), logDate && logDate.className);
    const logWrap = wrapOf(logDate);
    check('log-date-width', logWrap && Math.abs(logWrap.getBoundingClientRect().width - 100) <= 1,
      logWrap && logWrap.getBoundingClientRect().width);
    await openBy(logDate);
    const tomorrow = addKey(todayKey(), 1);
    const tomorrowDay = day(tomorrow);
    check('log-max-tomorrow-disabled', tomorrowDay && tomorrowDay.disabled === true,
      tomorrowDay && { disabled: tomorrowDay.disabled });
    check('log-today-enabled', day(todayKey()) && !day(todayKey()).disabled);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(160);
    check('log-esc-closes', panel().hidden === true);

    // 8) 统计页内嵌阶段回顾的隐藏日期框也已包装（不强制可见）
    registry.activate('stats');
    await waitFor(() => document.querySelector('.stats-page'));
    await sleep(650);
    const wkDates = Array.from(document.querySelectorAll('.wk-date'));
    check('weekly-date-count', wkDates.length === 2, wkDates.length);
    check('weekly-dates-wrapped', wkDates.length === 2 && wkDates.every(isWrapped),
      wkDates.map((x) => isWrapped(x)));

    // 9) 月视图：点标题进入月份选择，选月份回到日期网格，不改写 value
    const mv = document.createElement('input');
    mv.type = 'date';
    mv.className = 'input qa-mv-date';
    mv.value = todayKey();
    mv.style.cssText = 'position:fixed;left:16px;top:16px;width:180px;z-index:1;';
    document.body.append(mv);
    await sleep(280);
    check('month-view-input-wrapped', isWrapped(mv));
    await openBy(mv);
    await sleep(120);
    const titleBtn = panel().querySelector('.ui-date-title');
    check('month-view-title-button', !!titleBtn && titleBtn.tagName === 'BUTTON',
      titleBtn && titleBtn.tagName + ' ' + titleBtn.className);
    if (titleBtn && titleBtn.tagName === 'BUTTON') {
      const before = mv.value;
      titleBtn.click();
      await sleep(160);
      const monthBtns = panel().querySelectorAll('.ui-date-month');
      check('month-view-12-months', monthBtns.length === 12, monthBtns.length);
      check('month-view-value-unchanged', mv.value === before, mv.value);
      const nextMonthBtn = Array.from(monthBtns).find((b) => !b.disabled && !b.classList.contains('is-selected'));
      if (nextMonthBtn) nextMonthBtn.click();
      await sleep(180);
      check('month-view-back-to-grid', panel().querySelectorAll('.ui-date-day').length === 42,
        panel().querySelectorAll('.ui-date-day').length);
      check('month-view-still-no-value-change', mv.value === before, mv.value);
    } else {
      check('month-view-12-months', false, 'no title button');
      check('month-view-back-to-grid', false, 'no title button');
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await sleep(120);
    mv.remove();
    await sleep(180);

    // 10) 动态新增：程序改值、清除、required 无清除、min/max、禁用、移除清理
    const dyn = document.createElement('input');
    dyn.type = 'date';
    dyn.className = 'input qa-dyn-date';
    dyn.id = 'qa-dyn-date';
    dyn.value = todayKey();
    document.body.append(dyn);
    await sleep(300);
    check('dynamic-wrapped', isWrapped(dyn), dyn.className);
    dyn.value = addKey(todayKey(), 6);
    await sleep(120);
    check('dynamic-value-sync', selectedLabel(dyn) === addKey(todayKey(), 6), selectedLabel(dyn));

    await openBy(dyn);
    const clearBtn = panel().querySelector('.ui-date-action.is-ghost');
    check('dynamic-clear-present', !!clearBtn && !clearBtn.disabled);
    if (clearBtn) clearBtn.click();
    await sleep(180);
    check('clear-value-empty', dyn.value === '', dyn.value);
    check('clear-label-empty', selectedLabel(dyn) === '选择日期', selectedLabel(dyn));

    dyn.required = true;
    await sleep(160);
    await openBy(dyn);
    check('required-no-clear', !panel().querySelector('.ui-date-action.is-ghost'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    dyn.required = false;

    const dynMin = document.createElement('input');
    dynMin.type = 'date';
    dynMin.className = 'input qa-dyn-date';
    dynMin.min = todayKey();
    dynMin.max = addKey(todayKey(), 2);
    dynMin.value = todayKey();
    document.body.append(dynMin);
    await sleep(280);
    check('bounded-wrapped', isWrapped(dynMin));
    await openBy(dynMin);
    const beforeMin = addKey(todayKey(), -1);
    const afterMax = addKey(todayKey(), 3);
    check('dynamic-min-disabled', day(beforeMin) && day(beforeMin).disabled === true,
      beforeMin && day(beforeMin) && { disabled: day(beforeMin).disabled });
    check('dynamic-max-disabled', day(afterMax) && day(afterMax).disabled === true,
      afterMax && day(afterMax) && { disabled: day(afterMax).disabled });
    check('dynamic-inside-enabled', day(todayKey()) && !day(todayKey()).disabled);
    if (day(addKey(todayKey(), 1))) day(addKey(todayKey(), 1)).click();
    await sleep(180);
    check('dynamic-bounded-value', dynMin.value === addKey(todayKey(), 1), dynMin.value);

    dynMin.disabled = true;
    await sleep(180);
    check('dynamic-disabled-button', btnOf(dynMin).disabled === true);
    check('dynamic-disabled-class', wrapOf(dynMin).classList.contains('is-disabled'), wrapOf(dynMin).className);

    dyn.remove();
    dynMin.remove();
    await sleep(220);
    check('dynamic-removed-clean', !document.getElementById('qa-dyn-date') && !document.querySelector('.qa-dyn-date'));

    // 11) 键盘打开与 Esc 回焦
    const kb = document.createElement('input');
    kb.type = 'date';
    kb.className = 'input qa-kb-date';
    kb.value = todayKey();
    kb.style.cssText = 'position:fixed;left:20px;top:20px;width:180px;z-index:1;';
    document.body.append(kb);
    await sleep(260);
    check('keyboard-focus-redirect', (() => { kb.focus(); return document.activeElement === btnOf(kb); })(),
      document.activeElement && document.activeElement.className);
    const kbBtn = btnOf(kb);
    let kbKeyEvents = 0;
    kbBtn.addEventListener('keydown', () => { kbKeyEvents += 1; });
    kbBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await sleep(230);
    check('keyboard-event-delivered', kbKeyEvents === 1, kbKeyEvents);
    check('keyboard-opens', panel().hidden === false, {
      btnConnected: kbBtn.isConnected, btnDisabled: kbBtn.disabled,
      active: document.activeElement && document.activeElement.className,
      panelHidden: panel() ? panel().hidden : null, wrapClass: wrapOf(kb).className,
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(160);
    check('keyboard-esc-closes', panel().hidden === true);
    check('keyboard-esc-refocus', document.activeElement === btnOf(kb), document.activeElement && document.activeElement.className);
    kb.remove();
    await sleep(160);

    out.ok = out.checks.every((c) => c.pass);
    store.replace(original, 'qa-r137-restore');
  } catch (e) {
    out.errors.push({ name: 'exception', detail: e && e.stack ? e.stack : String(e) });
    out.ok = false;
  }
  return out;
})();
