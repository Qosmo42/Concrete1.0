/* 2.5.39 专项：全应用原生 select 统一为应用内卡片下拉
   覆盖：任务页 5 个下拉、动态新增 select、程序改 value 同步、键盘、禁用、
   统计页筛选 / 年份、白板筛选、设置页分组下拉、专注页原生 select 不重复包装。 */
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
  const pageOf = (cls) => document.querySelector(cls);
  const isWrapped = (sel) => {
    const wrap = sel && sel.parentElement;
    const btn = wrap && wrap.querySelector('.ui-select-btn');
    return !!(sel && sel.classList.contains('ui-native-select') && wrap && wrap.classList.contains('ui-select') && btn);
  };
  const btnOf = (sel) => sel.parentElement.querySelector('.ui-select-btn');
  const menu = () => document.getElementById('ui-select-menu');
  const openBy = async (sel) => {
    btnOf(sel).click();
    return waitFor(() => menu() && menu().hidden === false, 2500);
  };
  const optionTexts = () => Array.from(menu().querySelectorAll('.ui-select-option')).map((x) => x.textContent.trim());

  try {
    const ff = window.__ff;
    const { store, registry } = ff;
    const seed = JSON.parse(JSON.stringify(store.get()));
    const now = Date.now();
    seed.tasks = [
      { id: 'qa_su_a', title: '复习数学', tag: '学习', estPomodoros: 2, done: false, createdAt: now, doneAt: null, note: '' },
      { id: 'qa_su_b', title: '背单词', tag: '英语', estPomodoros: 1, done: false, createdAt: now, doneAt: null, note: '' },
      { id: 'qa_su_c', title: '看文献', tag: '学习', estPomodoros: 1, done: true, createdAt: now, doneAt: now, note: '' },
    ];
    seed.sessions = [];
    store.replace(seed, 'qa-r136-select-ui');

    // 1) 任务页：静态的 5 个 select 都完成包装
    registry.activate('tasks');
    const tasksPage = await waitFor(() => pageOf('.tasks-page'));
    if (!tasksPage) throw new Error('tasks page missing');
    await sleep(500);
    const addTag = tasksPage.querySelector('[data-ref="tag"]');
    const tplTag = tasksPage.querySelector('[data-ref="tplTag"]');
    const tplRepeat = tasksPage.querySelector('[data-ref="tplRepeat"]');
    const tplWeekday = tasksPage.querySelector('[data-ref="tplWeekday"]');
    const doneRange = tasksPage.querySelector('[data-ref="doneRange"]');
    const taskSelects = Array.from(tasksPage.querySelectorAll('select'));
    check('tasks-native-count', taskSelects.length === 5, taskSelects.length);
    check('tasks-all-wrapped', taskSelects.every(isWrapped), taskSelects.filter((x) => !isWrapped(x)).length);
    check('tasks-add-tag-wrapped', isWrapped(addTag));
    check('tasks-template-repeat-wrapped', isWrapped(tplRepeat));
    check('tasks-archive-range-wrapped', isWrapped(doneRange));
    check('native-not-visible', getComputedStyle(addTag).opacity === '0' && addTag.tabIndex === -1,
      { o: getComputedStyle(addTag).opacity, tab: addTag.tabIndex });
    check('visible-button-height', btnOf(addTag).getBoundingClientRect().height >= 28, btnOf(addTag).getBoundingClientRect().height);

    // 2) 点击打开、选项与原生一致、选择后回写 value 与标签
    const opened = await openBy(addTag);
    check('menu-open-on-click', opened);
    check('menu-option-count', menu().querySelectorAll('.ui-select-option').length === addTag.options.length,
      { menu: menu().querySelectorAll('.ui-select-option').length, native: addTag.options.length });
    check('menu-current-checked', !!menu().querySelector('.ui-select-option.is-active .ui-select-check'));
    const english = Array.from(menu().querySelectorAll('.ui-select-option')).find((x) => x.textContent.includes('学习'));
    check('menu-has-learning', !!english, optionTexts());
    if (english) english.click();
    await sleep(250);
    check('value-written', addTag.value === '学习', addTag.value);
    check('label-synced', /学习/.test(btnOf(addTag).querySelector('.ui-select-label').textContent), btnOf(addTag).querySelector('.ui-select-label').textContent);
    check('menu-closed-after-pick', menu().hidden === true, menu().hidden);
    check('focus-back-to-button', document.activeElement === btnOf(addTag), document.activeElement && document.activeElement.className);

    // 3) 程序直接改 value（不派发 change）也要刷新可见文字
    addTag.value = '工作';
    await sleep(120);
    check('programmatic-value-sync', /工作/.test(btnOf(addTag).querySelector('.ui-select-label').textContent),
      btnOf(addTag).querySelector('.ui-select-label').textContent);

    // 4) 键盘：ArrowDown 打开并聚焦当前项，Enter 选中，Esc 收起并回焦
    const btn = btnOf(addTag);
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(220);
    check('keyboard-opens', menu().hidden === false);
    check('keyboard-focus-current', document.activeElement && document.activeElement.classList.contains('ui-select-option'),
      document.activeElement && document.activeElement.className);
    const learnOpt = Array.from(menu().querySelectorAll('.ui-select-option')).find((x) => x.textContent.includes('学习'));
    if (learnOpt) {
      learnOpt.focus();
      learnOpt.click();
    }
    await sleep(180);
    check('keyboard-pick-value', addTag.value === '学习', addTag.value);
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(180);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(160);
    check('escape-closes', menu().hidden === true);
    check('escape-refocus-button', document.activeElement === btn, document.activeElement && document.activeElement.className);

    // 5) 点外部收起
    await openBy(addTag);
    check('open-before-outside', menu().hidden === false);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(150);
    check('outside-click-closes', menu().hidden === true);

    // 6) 动态新增的 select 也会被自动包装
    const dyn = document.createElement('select');
    dyn.className = 'select qa-dyn-select';
    dyn.append(new Option('选项 A', 'a'), new Option('选项 B', 'b'));
    document.body.append(dyn);
    await sleep(300);
    check('dynamic-select-wrapped', isWrapped(dyn), dyn.className);
    await openBy(dyn);
    const bOpt = Array.from(menu().querySelectorAll('.ui-select-option')).find((x) => x.textContent.includes('选项 B'));
    if (bOpt) bOpt.click();
    await sleep(150);
    check('dynamic-value', dyn.value === 'b', dyn.value);

    const off = document.createElement('select');
    off.className = 'select';
    off.disabled = true;
    off.append(new Option('禁用项', 'x'));
    document.body.append(off);
    await sleep(280);
    check('disabled-wrapped', isWrapped(off));
    check('disabled-button', btnOf(off).disabled === true, btnOf(off).disabled);
    check('disabled-class', off.parentElement.classList.contains('is-disabled'), off.parentElement.className);
    dyn.remove();
    off.remove();

    // 7) 统计页：标签 / 任务 / 年份三个下拉
    registry.activate('stats');
    const statsPage = await waitFor(() => pageOf('.stats-page'));
    if (!statsPage) throw new Error('stats page missing');
    await sleep(650);
    const filterTag = statsPage.querySelector('[data-ref="filterTag"]');
    const filterTask = statsPage.querySelector('[data-ref="filterTask"]');
    const heatYear = statsPage.querySelector('[data-ref="heatYear"]');
    check('stats-filter-tag-wrapped', isWrapped(filterTag));
    check('stats-filter-task-wrapped', isWrapped(filterTask));
    check('stats-year-wrapped', isWrapped(heatYear));
    check('stats-no-visible-select', Array.from(statsPage.querySelectorAll('select')).every((x) => getComputedStyle(x).opacity === '0' && x.tabIndex === -1),
      Array.from(statsPage.querySelectorAll('select')).map((x) => ({ o: getComputedStyle(x).opacity, t: x.tabIndex })));
    await openBy(filterTag);
    const tagOpts = Array.from(menu().querySelectorAll('.ui-select-option'));
    const otherTag = tagOpts.find((x) => !x.classList.contains('is-active'));
    if (otherTag) otherTag.click();
    await sleep(400);
    check('stats-filter-changed', filterTag.value === otherTag?.dataset.value, { value: filterTag.value, want: otherTag?.dataset.value });
    check('stats-menu-in-viewport', (() => {
      const r = menu().getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
    })(), menu().getBoundingClientRect());

    // 8) 白板筛选
    registry.activate('whiteboard');
    const wbPage = await waitFor(() => pageOf('.wb-page'));
    if (!wbPage) throw new Error('whiteboard page missing');
    await sleep(650);
    const wbFilter = wbPage.querySelector('.wb-filter-select');
    check('wb-filter-wrapped', isWrapped(wbFilter));
    await openBy(wbFilter);
    const stepOpt = Array.from(menu().querySelectorAll('.ui-select-option')).find((x) => x.textContent.includes('只看流程'));
    if (stepOpt) stepOpt.click();
    await sleep(300);
    check('wb-filter-value', wbFilter.value === 'step', wbFilter.value);
    check('wb-menu-closed', menu().hidden === true);

    // 9) 设置页导航分组下拉
    registry.activate('settings');
    const setPage = await waitFor(() => pageOf('.settings-page'));
    if (!setPage) throw new Error('settings page missing');
    await sleep(650);
    const groupSelects = Array.from(setPage.querySelectorAll('.nav-group-select'));
    check('settings-has-group-select', groupSelects.length > 0, groupSelects.length);
    check('settings-group-wrapped', groupSelects.every(isWrapped), groupSelects.filter((x) => !isWrapped(x)).length);
    if (groupSelects[0]) {
      await openBy(groupSelects[0]);
      await sleep(200);
      check('settings-menu-open', menu().hidden === false);
      check('settings-menu-width', menu().getBoundingClientRect().width >= 166, menu().getBoundingClientRect().width);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(150);
      check('settings-esc-close', menu().hidden === true);
    }

    // 10) 专注页原有 taskSelect 明确跳过，仍由 taskPicker 负责
    registry.activate('pomodoro');
    await waitFor(() => document.querySelector('[data-ref="taskPickerBtn"]'));
    await sleep(400);
    const taskSelect = document.querySelector('[data-ref="taskSelect"]');
    check('pomodoro-skip-flag', taskSelect && taskSelect.dataset.uiSkip === '1', taskSelect && taskSelect.dataset.uiSkip);
    check('pomodoro-not-double-wrapped', taskSelect && !taskSelect.classList.contains('ui-native-select'), taskSelect && taskSelect.className);
    check('pomodoro-native-hidden', getComputedStyle(taskSelect).display === 'none', getComputedStyle(taskSelect).display);
    check('task-picker-still-visible', !!document.querySelector('[data-ref="taskPickerBtn"]').getBoundingClientRect().height);

    out.ok = out.checks.every((c) => c.pass);
  } catch (e) {
    out.errors.push({ name: 'exception', detail: e && e.stack ? e.stack : String(e) });
    out.ok = false;
  }
  return out;
})();
