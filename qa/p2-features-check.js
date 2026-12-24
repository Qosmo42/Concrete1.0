(async () => {
  const ff = window.__ff;
  const sel = await import('app://local/core/selectors.js');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const out = {};

  // 当前周：周一 / 周二 / 周三 / 今天，构造“2 天达标、最长连续 2 天”的数据
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const today = now.getDate();
  const mondayOffset = -((now.getDay() + 6) % 7);
  const at = (offset, h = 10, min = 0) => new Date(y, m, today + offset, h, min).getTime();

  const t1 = 'qa-p2-t1';
  const t2 = 'qa-p2-t2';
  const t3 = 'qa-p2-t3';

  ff.store.commit('qa:p2-seed', (d) => {
    d.tasks = [
      { id: t1, title: '改论文第三节', tag: '论文', estPomodoros: 2, focusMin: 50, roundsPerLong: 4, done: false, createdAt: Date.now(), doneAt: null, note: '', templateId: null, templateDate: null },
      { id: t2, title: '跑对比实验', tag: '实验', estPomodoros: 1, focusMin: 0, roundsPerLong: 0, done: true, createdAt: Date.now() - 86400000, doneAt: Date.now(), note: '', templateId: null, templateDate: null },
      { id: t3, title: '整理组会记录', tag: '杂务', estPomodoros: 0, focusMin: 0, roundsPerLong: 0, done: false, createdAt: Date.now(), doneAt: null, note: '', templateId: null, templateDate: null },
    ];
    const s = (start, min, taskId, title, completed = true, kind = 'focus') => ({
      id: 'qa-p2-s-' + start + '-' + min + '-' + (taskId || 'none') + '-' + kind,
      start, end: start + min * 60000, min, mode: 'pomodoro', kind,
      taskId: taskId || null, taskTitle: title || '', completed, manual: false,
    });
    d.sessions = [
      s(at(mondayOffset, 9), 60, t1, '改论文第三节'),
      s(at(mondayOffset + 1, 9), 30, t2, '跑对比实验'),
      s(at(mondayOffset + 2, 9), 50, t1, '改论文第三节'),
      s(at(mondayOffset + 2, 11), 10, null, ''),
      s(at(0, 9), 50, t1, '改论文第三节'),
      s(at(0, 11), 30, t2, '跑对比实验'),
      s(at(0, 14), 10, null, '', false, 'break'),
    ];
    d.settings.timer.dailyGoal = 2;
    d.settings.ui.lastPage = 'tasks';
    d.settings.ui.taskFilter = 'all';
    d.settings.ui.taskTag = '全部';
    d.settings.ui.weeklyOffset = 0;
    d.settings.ui.statsTagFilter = '';
    d.settings.ui.statsTaskFilter = '';
    d.settings.app.startMinimized = false;
  });
  await wait(120);

  // ---------- 1) 任务预计 / 实际 ----------
  ff.registry.activate('tasks');
  await wait(220);
  // 测试夹具重置：任务模块的 filter / activeTag / query 是 mount 时的局部状态，
  // 复用 qa/test-data 时可能沿用上一专项的筛选态；这里从 UI 强制回「全部 + 全部标签 + 空搜索」，
  // 不再依赖模块重新 mount，避免出现 rows:1 的假失败。
  const resetFilter = document.querySelector('[data-ref="filter"] button[data-f="all"]');
  if (resetFilter) { resetFilter.click(); await wait(180); }
  const resetTag = document.querySelector('[data-ref="tagFilter"] button[data-tag="全部"]');
  if (resetTag) { resetTag.click(); await wait(180); }
  const resetSearch = document.querySelector('[data-ref="search"]');
  if (resetSearch) {
    resetSearch.value = '';
    resetSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(180);
  }
  out.taskViewReset = { filter: !!resetFilter, tag: !!resetTag, search: !!resetSearch };
  const row = (id) => document.querySelector('.task-row[data-id="' + id + '"]');
  const planOf = (id) => {
    const r = row(id);
    return r ? {
      text: r.querySelector('.task-plan-val')?.textContent || '',
      over: !!r.querySelector('.task-plan.is-over'),
      width: r.querySelector('.task-plan-fill')?.style.width || '',
      chips: r.querySelector('.task-meta')?.textContent || '',
    } : null;
  };
  out.taskPlan = {
    t1: planOf(t1),
    t2: planOf(t2),
    t3: planOf(t3),
    rows: document.querySelectorAll('.task-row').length,
  };

  // ---------- 2) 统计全局筛选 ----------
  ff.registry.activate('stats');
  await wait(220);
  const todayEl = document.querySelector('[data-ref="today"]');
  const countEl = document.querySelector('[data-ref="count"]');
  const tagSel = document.querySelector('[data-ref="filterTag"]');
  const taskSel = document.querySelector('[data-ref="filterTask"]');
  const clearBtn = document.querySelector('[data-ref="filterClear"]');
  const hint = document.querySelector('[data-ref="filterHint"]');
  const cards = () => ({ today: todayEl.textContent, count: countEl.textContent });
  const before = cards();

  tagSel.value = '论文';
  tagSel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(160);
  const byTag = cards();

  taskSel.value = '跑对比实验';
  taskSel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(160);
  const combined = cards();

  clearBtn.click();
  await wait(160);
  const cleared = cards();

  out.statsFilter = {
    before,
    byTag,
    combined,
    cleared,
    tagValue: tagSel.value,
    taskValue: taskSel.value,
    tagOptions: tagSel.options.length,
    taskOptions: taskSel.options.length,
    hint: hint.textContent,
    stored: {
      tag: ff.store.get().settings.ui.statsTagFilter,
      task: ff.store.get().settings.ui.statsTaskFilter,
    },
    donutTitle: document.querySelector('[data-ref="donutTitle"]')?.textContent || '',
    calCells: document.querySelectorAll('.cal-grid .cal-cell').length,
  };

  // 单独点一次标签，检查是否写回；再清掉，避免污染后面的周报测试
  tagSel.value = '实验';
  tagSel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(140);
  out.statsFilter.persistAfterSelect = ff.store.get().settings.ui.statsTagFilter;
  clearBtn.click();
  await wait(140);
  out.statsFilter.persistAfterClear = ff.store.get().settings.ui.statsTagFilter;

  // 目标达成 / 连续达标随“今天”变化，期望值从同一份数据现算，避免跨日期写死
  const expectedWeek = sel.weekReport(ff.store.get(), 0);

  // ---------- 3) 周报每日目标 / 连续达标 ----------
  ff.registry.activate('weekly');
  await wait(220);
  const metricMap = {};
  for (const item of document.querySelectorAll('.wk-metric')) {
    metricMap[item.querySelector('.wk-metric-label')?.textContent || '?'] = item.querySelector('.wk-metric-val')?.textContent || '';
  }
  out.weeklyGoal = {
    metrics: metricMap,
    summary: document.querySelector('[data-ref="summary"]')?.textContent || '',
    metricsCount: document.querySelectorAll('.wk-metric').length,
    overflowX: document.querySelector('.weekly-page')?.scrollWidth > document.querySelector('.weekly-page')?.clientWidth,
  };

  // ---------- 4) 启动最小化设置写回 ----------
  ff.registry.activate('settings');
  await wait(220);
  const label = [...document.querySelectorAll('.set-label')].find(x => x.textContent === '启动时最小化到托盘');
  const toggle = label ? label.closest('.set-row')?.querySelector('input[type="checkbox"]') : null;
  out.startMinimized = { hasRow: !!label, hasToggle: !!toggle };
  if (toggle) {
    toggle.click();
    await wait(180);
    out.startMinimized.on = ff.store.get().settings.app.startMinimized;
    toggle.click();
    await wait(180);
    out.startMinimized.off = ff.store.get().settings.app.startMinimized;
  }

  out.ok = !!out.taskPlan.t1
    && out.taskPlan.t1.text.includes('实际 2 小时 40 分 / 预计 1 小时 40 分')
    && out.taskPlan.t1.over === true
    && out.taskPlan.t2.text.includes('实际 1 小时 / 预计 50 分钟')
    && out.taskPlan.t2.over === true
    && !out.taskPlan.t3?.text
    && out.statsFilter.before.today === '80'
    && out.statsFilter.byTag.today === '50'
    && out.statsFilter.combined.today === '0'
    && out.statsFilter.cleared.today === '80'
    && out.statsFilter.persistAfterSelect === '实验'
    && out.statsFilter.persistAfterClear === ''
    && out.weeklyGoal.metrics['目标达成'] === expectedWeek.goalMetDays + '/' + expectedWeek.goalDays + ' 天'
    && out.weeklyGoal.metrics['连续达标'] === expectedWeek.goalStreak + ' 天'
    && out.startMinimized.hasRow
    && out.startMinimized.on === true
    && out.startMinimized.off === false;
  return out;
})()
