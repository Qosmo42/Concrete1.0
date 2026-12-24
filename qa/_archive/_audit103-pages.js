/* R103 审计：任务 / 便签 / 白板 / 周报 / 倒计日 五个模块的「数据→渲染→交互」一致性 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = ff.store;
  const { registry } = ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const base = () => JSON.parse(JSON.stringify(store.get()));

  const go = async (id, sel) => {
    for (let i = 0; i < 40; i++) {
      registry.activate(id);
      await sleep(250);
      if (document.querySelector('#page-host > .page-host:not(.page-keepalive) ' + sel)) break;
    }
    await sleep(350);
    return document.querySelector('#page-host > .page-host:not(.page-keepalive)');
  };
  const host = () => document.querySelector('#page-host > .page-host:not(.page-keepalive)');
  const text = (sel) => {
    const n = host() && host().querySelector(sel);
    return n ? (n.textContent || '').trim() : '';
  };
  const count = (sel) => (host() ? host().querySelectorAll(sel).length : 0);

  try {
    const today = new Date();
    const dayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const now = Date.now();

    const mkTask = (id, title, done, planDate) => ({
      id, title, tag: '论文', est: 2, done,
      // 完成时间要落在“今天”：凌晨跑时 now-1h 已经算昨天，改成今天 0 点后 1 分钟
      doneAt: done ? Math.max(now - 3600000, new Date().setHours(0, 0, 0, 0) + 60000) : 0,
      createdAt: now - 7200000, planDate, note: '', taskId: id,
    });

    store.replace({
      ...base(),
      tasks: [
        mkTask('t1', '改论文第三节', false, dayKey),
        mkTask('t2', '跑实验对比', false, dayKey),
        mkTask('t3', '整理参考文献', true, dayKey),
      ],
      notes: [
        { id: 'n1', text: '第一条便签', pinned: false, createdAt: now - 86400000, updatedAt: now - 86400000, color: '' },
        { id: 'n2', text: '置顶便签', pinned: true, createdAt: now - 3600000, updatedAt: now - 3600000, color: '' },
      ],
      deadlines: [
        { id: 'd1', title: '投稿截止', date: dayKey, endDate: '', note: '', annual: false, createdAt: now },
        { id: 'd2', title: '组会', date: dayKey, endDate: '', note: '', annual: false, createdAt: now - 1000 },
      ],
      sessions: [
        { id: 's1', kind: 'focus', start: now - 3600000, end: now - 1800000, min: 30, completed: true, taskId: 't1', taskTitle: '改论文第三节', tag: '论文' },
        { id: 's2', kind: 'focus', start: now - 7200000, end: now - 5400000, min: 30, completed: true, taskId: 't2', taskTitle: '跑实验对比', tag: '论文' },
      ],
      whiteboard: { boards: [], activeId: '' },
    }, 'qa103-pages');

    // ---- 任务 ----
    await go('tasks', '.task-row');
    check('tasks-rows-doing-2', count('.task-row') === 2, count('.task-row'));
    check('tasks-done-hidden-in-doing', count('.task-row.is-done') === 0, count('.task-row.is-done'));
    const sum = text('[data-ref="summary"]');
    check('tasks-summary-doing2', /进行中 2 个/.test(sum), sum);
    check('tasks-summary-done-today-1', /今日完成 1 个/.test(sum), sum);
    // 搜索过滤
    const search = host().querySelector('[data-ref="search"]');
    search.value = '实验';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(400);
    check('tasks-search-filter', count('.task-row') === 1, count('.task-row'));
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(300);

    // 勾选完成：第三行（未完成的一条）→ 完成数 +1
    const rows = [...host().querySelectorAll('.task-row')];
    const target = rows.find((r) => !r.classList.contains('is-done'));
    const box = target && target.querySelector('button.check, .check');
    if (box) {
      box.click();
      await sleep(400);
      const after = store.get().tasks.filter((t) => t.done).length;
      check('tasks-toggle-done', after === 2, after);
    } else {
      check('tasks-toggle-done', false, '找不到勾选框');
    }

    // 真实输入路径：填标题 → 点添加 → 列表里出现
    const addInput = host().querySelector('.add-title, [data-ref="title"]');
    addInput.value = '审计新增任务';
    addInput.dispatchEvent(new Event('input', { bubbles: true }));
    host().querySelector('[data-ref="add"]').click();
    await sleep(600);
    const added = store.get().tasks.find((t) => t.title === '审计新增任务');
    check('tasks-add-ui', !!added && !added.done, store.get().tasks.length);
    check('tasks-add-row-visible', [...host().querySelectorAll('.task-row')].some((r) => (r.textContent || '').includes('审计新增任务')), count('.task-row'));

    // 编辑按钮要能打开编辑弹窗
    const newRow = [...host().querySelectorAll('.task-row')].find((r) => (r.textContent || '').includes('审计新增任务'));
    const editBtn = newRow && newRow.querySelector('[data-act="edit"]');
    if (editBtn) {
      editBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await sleep(500);
      const dlg = document.querySelector('#dialog-host .dialog, #dialog-host [role="dialog"], #dialog-host .task-dialog');
      check('tasks-edit-dialog', !!dlg && !dlg.hidden, !!dlg);
      const close = dlg && dlg.querySelector('.dialog-close, [data-act="close"], .btn-ghost');
      if (close) close.click();
      await sleep(300);
    } else {
      check('tasks-edit-dialog', false, '找不到编辑按钮');
    }

    // ---- 便签 ----
    await go('notes', '.note-card');
    check('notes-cards-2', count('.note-card') === 2, count('.note-card'));
    check('notes-kpi-total-2', text('[data-ref="kpiTotal"]') === '2', text('[data-ref="kpiTotal"]'));
    check('notes-kpi-pinned-1', text('[data-ref="kpiPinned"]') === '1', text('[data-ref="kpiPinned"]'));
    check('notes-pinned-first', (host().querySelector('.note-card') || {}).classList?.contains('is-pinned'), count('.note-card.is-pinned'));

    // 空内容不保存；有内容才入列
    const noteInput = host().querySelector('[data-ref="input"]');
    const noteAdd = host().querySelector('[data-ref="add"]');
    noteInput.value = '   ';
    noteInput.dispatchEvent(new Event('input', { bubbles: true }));
    noteAdd.click();
    await sleep(350);
    check('notes-empty-rejected', store.get().notes.length === 2, store.get().notes.length);
    noteInput.value = '审计便签一条';
    noteInput.dispatchEvent(new Event('input', { bubbles: true }));
    noteAdd.click();
    await sleep(500);
    check('notes-add-ok', store.get().notes.length === 3 && store.get().notes[0].text === '审计便签一条', store.get().notes.length);
    check('notes-add-card', count('.note-card') === 3, count('.note-card'));
    check('notes-kpi-total-3', text('[data-ref="kpiTotal"]') === '3', text('[data-ref="kpiTotal"]'));

    // ---- 白板：没有画布时应自动兜底一张 ----
    await go('whiteboard', '.wb-board-tabs');
    await sleep(700);
    const tabs = count('.wb-board-tabs .wb-tab:not(.wb-tab-add)');
    check('wb-fallback-board', tabs >= 1, tabs);

    // ---- 周报 ----
    await go('weekly', '.wk-bars');
    const bars = count('.wk-bars > *');
    check('wk-bars-7', bars === 7, bars);
    const wkSummary = host().textContent || '';
    check('wk-summary-has-hour', /1 小时|60 分钟|1\.0 小时/.test(wkSummary), (wkSummary.match(/本周[^。]{0,30}/) || [''])[0]);

    // ---- 倒计日 ----
    await go('ddl', '.ddl-row');
    check('ddl-rows-2', count('.ddl-row') === 2, count('.ddl-row'));

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: String((e && e.stack) || e) });
    out.ok = false;
  }
  return out;
})()
