// 任务时间分组专项：验证无 planDate 的旧任务按创建日归到逾期、为明天安排、未来日期分组，以及编辑改期。
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (ms) => {
    const d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const now = Date.now();
  const today = key(now);
  const tomorrow = key(now + 86400000);
  const future = key(now + 2 * 86400000);
  const yesterday = key(now - 86400000);
  const out = { ok: false };

  try {
    store.replace({}, 'qa-task-plan-reset');
    await sleep(300);
    store.commit('qa:task-plan-seed', (d) => {
      d.taskTemplates = [];
      d.tasks = [
        { id: 'qa-noplan', title: '旧版没日期的任务', tag: '论文', estPomodoros: 1, done: false, createdAt: now - 3 * 86400000, doneAt: null, note: '' },
        { id: 'qa-today', title: '今天写摘要', tag: '论文', estPomodoros: 2, done: false, createdAt: now, doneAt: null, note: '', planDate: today },
        { id: 'qa-tomorrow', title: '明天改图', tag: '论文', estPomodoros: 2, done: false, createdAt: now, doneAt: null, note: '', planDate: tomorrow },
        { id: 'qa-future', title: '后天补实验', tag: '实验', estPomodoros: 3, done: false, createdAt: now, doneAt: null, note: '', planDate: future },
        { id: 'qa-overdue', title: '逾期整理数据', tag: '实验', estPomodoros: 1, done: false, createdAt: now, doneAt: null, note: '', planDate: yesterday },
        { id: 'qa-done', title: '已完成任务', tag: '杂务', estPomodoros: 1, done: true, createdAt: now, doneAt: now, note: '' },
      ];
    });
    registry.activate('tasks');
    for (let i = 0; i < 40 && !document.querySelector('.task-add'); i++) await sleep(100);
    await sleep(250);

    const doing = document.querySelector('[data-f="doing"]');
    if (doing) { doing.click(); await sleep(250); }

    const groupLabels = () => [...document.querySelectorAll('.task-group-head .task-group-label')].map((e) => e.textContent.trim());
    const planGroupOf = (id) => {
      const row = document.querySelector('.task-row[data-id="' + id + '"]');
      let prev = row ? row.previousElementSibling : null;
      while (prev && !prev.classList.contains('task-plan-head')) prev = prev.previousElementSibling;
      return prev ? prev.dataset.planGroup || '' : '';
    };
    const before = groupLabels();
    out.beforeGroups = before;
    out.todayTaskGroup = planGroupOf('qa-today');
    out.oldTaskPresent = !!document.querySelector('.task-row[data-id="qa-noplan"]');
    out.oldOverduePresent = !!document.querySelector('.task-row[data-id="qa-overdue"]');
    out.doingSummary = (document.querySelector('[data-ref="summary"]') || {}).textContent || '';
    out.planButton = !!document.querySelector('[data-ref="planTomorrow"]');
    out.planButtonText = (document.querySelector('[data-ref="planTomorrow"]') || {}).textContent || '';

    // 未完成归档：过期任务只在「未完成」出现，且按最近过期优先
    const pending = document.querySelector('[data-f="pending"]');
    if (!pending) throw new Error('任务页缺少未完成筛选');
    pending.click();
    await sleep(300);
    out.pendingGroups = groupLabels();
    out.oldTaskGroup = planGroupOf('qa-noplan');
    out.overdueTaskGroup = planGroupOf('qa-overdue');
    out.pendingSummary = (document.querySelector('[data-ref="summary"]') || {}).textContent || '';
    out.pendingHasToday = !!document.querySelector('.task-row[data-id="qa-today"]');
    out.pendingHasDone = !!document.querySelector('.task-row.is-done');
    doing.click();
    await sleep(250);

    const title = document.querySelector('[data-ref="title"]');
    const add = document.querySelector('[data-ref="add"]');
    const planDate = document.querySelector('[data-ref="planDate"]');
    const planTomorrow = document.querySelector('[data-ref="planTomorrow"]');
    if (!title || !add || !planDate || !planTomorrow) throw new Error('任务添加区缺少控件');

    // 为明天安排：按钮应把日期设成明天，再把任务加进去
    title.value = '明天的新任务';
    planTomorrow.click();
    await sleep(80);
    out.tomorrowButton = {
      value: planDate.value,
      active: planTomorrow.classList.contains('is-active'),
      hint: (document.querySelector('[data-ref="planHint"]') || {}).textContent || '',
    };
    add.click();
    await sleep(350);
    const addedTomorrow = store.get().tasks.find((t) => t.title === '明天的新任务');
    out.addedTomorrow = addedTomorrow ? { id: addedTomorrow.id, planDate: addedTomorrow.planDate } : null;

    // 任意未来日期：日期输入框选到后天，任务应落到对应日期分组
    planDate.value = future;
    planDate.dispatchEvent(new Event('input', { bubbles: true }));
    planDate.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(80);
    title.value = '后天的新实验';
    add.click();
    await sleep(350);
    const addedFuture = store.get().tasks.find((t) => t.title === '后天的新实验');
    out.addedFuture = addedFuture ? { id: addedFuture.id, planDate: addedFuture.planDate } : null;

    const afterAdd = groupLabels();
    out.afterAddGroups = afterAdd;

    // 编辑改期：把“今天写摘要”改到明天，分组应随之移动
    const row = document.querySelector('.task-row[data-id="qa-today"]');
    const edit = row ? row.querySelector('[data-act="edit"]') : null;
    if (!edit) throw new Error('今天任务缺少编辑按钮');
    edit.click();
    await sleep(100);
    const editInputs = [...document.querySelectorAll('.task-edit-dialog input')];
    const editDate = editInputs[editInputs.length - 1];
    if (!editDate || editDate.type !== 'date') throw new Error('编辑弹窗缺少安排日期输入');
    editDate.value = tomorrow;
    document.querySelector('.task-edit-dialog .btn-primary').click();
    await sleep(350);
    const edited = store.get().tasks.find((t) => t.id === 'qa-today');
    out.edited = edited ? { planDate: edited.planDate, title: edited.title } : null;
    out.dialogClosed = !document.querySelector('.task-edit-dialog');

    const summary = (document.querySelector('[data-ref="summary"]') || {}).textContent || '';
    out.summary = summary;
    out.groupsAfterEdit = groupLabels();
    out.tomorrowRows = [...document.querySelectorAll('.task-row')]
      .filter((r) => ['qa-today', 'qa-tomorrow', findTomorrowId()].includes(r.dataset.id)).map((r) => r.dataset.id);
    out.todayOldRow = !!document.querySelector('.task-row[data-id="qa-noplan"]');
    out.futureRow = !!document.querySelector('.task-row[data-id="qa-future"]');

    const page = document.querySelector('.tasks-page');
    out.overflow = page ? { x: page.scrollWidth > page.clientWidth + 1, scrollWidth: page.scrollWidth, clientWidth: page.clientWidth } : null;

    const fd = new Date(now + 2 * 86400000);
    const futureLabel = (fd.getMonth() + 1) + ' 月 ' + fd.getDate() + ' 日';
    out.ok = out.planButton && out.planButtonText.indexOf('为明天安排') >= 0
      && out.todayTaskGroup === 'today'
      && !out.oldTaskPresent && !out.oldOverduePresent && !out.todayOldRow
      && out.oldTaskGroup.indexOf('overdue:') === 0 && out.overdueTaskGroup === 'overdue:' + yesterday
      && out.pendingGroups.length >= 2
      && out.pendingSummary.indexOf('未完成') === 0 && !out.pendingHasToday && !out.pendingHasDone
      && out.tomorrowButton.value === tomorrow && out.tomorrowButton.active
      && out.addedTomorrow && out.addedTomorrow.planDate === tomorrow
      && out.addedFuture && out.addedFuture.planDate === future
      && afterAdd.some((x) => x.startsWith('明天')) && afterAdd.some((x) => x.includes(futureLabel))
      && out.edited && out.edited.planDate === tomorrow && out.dialogClosed
      && out.futureRow && out.overflow && !out.overflow.x;

    function findTomorrowId() {
      const t = store.get().tasks.find((x) => x.title === '明天的新任务');
      return t ? t.id : '';
    }
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
