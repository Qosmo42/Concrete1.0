/* 2.5.41 专项：任务「未完成」归档 + 已完成按月折叠
   覆盖：进行中只留今天/未来、过期归档到未完成、最近过期优先；
   完成月份默认折叠/展开、本月筛选、搜索强制展开、状态记忆；
   全部口径、批量撤销入口、过期任务完成/撤销的往返。 */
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
      await sleep(80);
    }
    return null;
  };
  const pad2 = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const addKey = (key, delta) => {
    const p = key.split('-').map(Number);
    return keyOf(new Date(p[0], p[1] - 1, p[2] + delta, 12));
  };
  const monthKey = (offset) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + offset);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  };
  const at = (key) => new Date(key + 'T12:00:00').getTime();

  try {
    const { store, registry } = window.__ff;
    const nowMs = Date.now();
    const today = keyOf(new Date());
    const yesterday = addKey(today, -1);
    const tomorrow = addKey(today, 1);
    const future = addKey(today, 3);
    const threeAgo = addKey(today, -3);
    const twentyAgo = addKey(today, -20);
    const noPlanCreated = nowMs - 4 * 86400000;
    const thisMonth = today.slice(0, 7);
    const prevMonth = monthKey(-1);
    const prev2Month = monthKey(-2);

    const task = (id, title, extra) => Object.assign({
      id, title, tag: '论文', estPomodoros: 1, focusMin: 0, roundsPerLong: 0,
      done: false, createdAt: nowMs, doneAt: null, note: '',
      templateId: null, templateDate: null,
    }, extra || {});

    const seed = JSON.parse(JSON.stringify(store.get()));
    seed.tasks = [
      task('active-today', '今天写摘要', { planDate: today }),
      task('active-tomorrow', '明天改图', { planDate: tomorrow }),
      task('active-future', '三天后补实验', { planDate: future }),
      task('overdue-yesterday', '昨天没整理的实验结果', { planDate: yesterday, createdAt: nowMs - 2 * 86400000 }),
      task('overdue-3', '三天前没写完的讨论', { planDate: threeAgo }),
      task('no-plan', '四天前创建但没填日期', { createdAt: noPlanCreated }),
      task('overdue-old', '二十天前搁置的附录', { planDate: twentyAgo }),
      task('done-today', '今天完成的图表', { done: true, doneAt: nowMs - 3600000 }),
      task('done-yesterday', '昨天完成的初稿', { done: true, doneAt: at(yesterday) }),
      task('done-this-month-early', '本月早些时候完成的摘要', { done: true, doneAt: at(thisMonth + '-02') }),
      task('done-prev-month', '上月完成的旧稿', { done: true, doneAt: at(prevMonth + '-05') }),
      task('done-prev2-month', '两月前完成的实验记录', { done: true, doneAt: at(prev2Month + '-08') }),
      task('done-unknown', '更早但没记完成时间', { done: true, doneAt: null }),
    ];
    seed.sessions = [];
    seed.deadlines = [];
    seed.taskTemplates = [];
    seed.settings.ui.taskFilter = 'doing';
    seed.settings.ui.taskTag = '全部';
    seed.settings.ui.taskDoneRange = 'all';
    seed.settings.ui.taskDoneMonthOpen = {};
    store.replace(seed, 'qa-r138-task-archive');
    registry.activate('tasks');
    if (!await waitFor(() => document.querySelector('.tasks-page'))) throw new Error('任务页未挂载');
    await sleep(450);

    const buttons = [...document.querySelectorAll('[data-ref="filter"] button[data-f]')];
    const labels = buttons.map((b) => b.textContent.trim());
    check('four-filters', labels.join('|') === '进行中|未完成|已完成|全部', labels);
    const clickFilter = async (f) => {
      const btn = document.querySelector('[data-ref="filter"] button[data-f="' + f + '"]');
      if (!btn) throw new Error('缺少筛选：' + f);
      btn.click();
      await sleep(320);
    };
    const ids = () => [...document.querySelectorAll('.task-row')].map((r) => r.dataset.id);
    const groups = () => [...document.querySelectorAll('.task-plan-head')].map((h) => h.dataset.planGroup || '');
    const monthHeads = () => [...document.querySelectorAll('.task-month-head')].map((h) => ({
      month: h.dataset.month,
      open: h.classList.contains('is-open'),
      expanded: h.getAttribute('aria-expanded'),
      disabled: h.disabled,
    }));
    const summary = () => (document.querySelector('[data-ref="summary"]') || {}).textContent || '';

    // 进行中：今天 + 明天 + 未来，过期不进
    await clickFilter('doing');
    const doingIds = ids();
    check('doing-three', doingIds.length === 3, doingIds);
    check('doing-active-only', doingIds.join('|') === 'active-today|active-tomorrow|active-future', doingIds);
    check('doing-no-overdue', !doingIds.includes('overdue-yesterday') && !doingIds.includes('no-plan'), doingIds);
    check('doing-groups', groups().join('|') === 'today|tomorrow|date:' + future, groups());
    check('doing-summary-pending', summary().includes('未完成 4 个'), summary());

    // 未完成：四条约会过期任务，最近过期优先
    await clickFilter('pending');
    check('pending-filter-persisted', store.get().settings.ui.taskFilter === 'pending',
      store.get().settings.ui.taskFilter);
    const pendingIds = ids();
    check('pending-four', pendingIds.length === 4, pendingIds);
    check('pending-order', pendingIds.join('|') === 'overdue-yesterday|overdue-3|no-plan|overdue-old', pendingIds);
    check('pending-no-active', !pendingIds.includes('active-today') && !pendingIds.includes('active-tomorrow'), pendingIds);
    check('pending-no-done', !document.querySelector('.task-row.is-done'), pendingIds);
    check('pending-first-group', groups()[0] === 'overdue:' + yesterday, groups());
    check('pending-summary', summary().startsWith('未完成 4 个'), summary());

    // 已完成：按月分组，当前月展开，旧月折叠
    await clickFilter('done');
    const heads = monthHeads();
    check('done-four-months', heads.length === 4, heads);
    check('done-current-open', heads[0] && heads[0].month === thisMonth && heads[0].open, heads[0]);
    const currentBody = document.querySelector('.task-month[data-month="' + thisMonth + '"] .task-month-body');
    check('done-current-rows', currentBody && currentBody.querySelectorAll('.task-row').length === 3,
      currentBody && currentBody.querySelectorAll('.task-row').length);
    const prevHead = document.querySelector('.task-month-head[data-month="' + prevMonth + '"]');
    const prevBody = document.querySelector('.task-month[data-month="' + prevMonth + '"] .task-month-body');
    check('done-prev-collapsed', prevHead && prevHead.getAttribute('aria-expanded') === 'false', prevHead && prevHead.getAttribute('aria-expanded'));
    check('done-prev-body-hidden', prevBody && prevBody.hidden, prevBody && prevBody.hidden);
    check('done-prev-row-absent', !document.querySelector('.task-row[data-id="done-prev-month"]'), true);
    check('done-unknown-month', heads.some((h) => h.month === 'unknown'), heads);

    // 展开上月：行进入 DOM，状态落盘；再收起
    prevHead.click();
    await sleep(320);
    check('prev-expanded', !!document.querySelector('.task-row[data-id="done-prev-month"]'), ids());
    check('prev-expanded-state', store.get().settings.ui.taskDoneMonthOpen[prevMonth] === true,
      store.get().settings.ui.taskDoneMonthOpen);
    document.querySelector('.task-month-head[data-month="' + prevMonth + '"]').click();
    await sleep(320);
    check('prev-collapsed-again', !document.querySelector('.task-row[data-id="done-prev-month"]'), ids());
    check('prev-collapsed-state', store.get().settings.ui.taskDoneMonthOpen[prevMonth] === false,
      store.get().settings.ui.taskDoneMonthOpen);

    // 本月筛选：只留当前月，并自动展开
    const range = document.querySelector('[data-ref="doneRange"]');
    range.value = 'month';
    range.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(350);
    const monthOnlyHeads = monthHeads();
    check('month-filter-persisted', store.get().settings.ui.taskDoneRange === 'month',
      store.get().settings.ui.taskDoneRange);
    check('month-filter-one-group', monthOnlyHeads.length === 1 && monthOnlyHeads[0].month === thisMonth, monthOnlyHeads);
    check('month-filter-auto-open', monthOnlyHeads[0] && monthOnlyHeads[0].open && monthOnlyHeads[0].disabled, monthOnlyHeads[0]);
    check('month-filter-three-rows', ids().length === 3, ids());

    // 搜索：强制展开旧月份，结果不被折叠藏住
    range.value = 'all';
    range.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    const search = document.querySelector('[data-ref="search"]');
    search.value = '上月完成的旧稿';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(350);
    check('search-shows-old-row', !!document.querySelector('.task-row[data-id="done-prev-month"]'), ids());
    const searchHead = document.querySelector('.task-month-head[data-month="' + prevMonth + '"]');
    check('search-head-disabled', searchHead && searchHead.disabled, searchHead && searchHead.disabled);
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(300);

    // 全部：口径完整；批量撤销按可见完成数
    await clickFilter('all');
    check('all-summary', summary().includes('共 13 个') && summary().includes('进行中 3') && summary().includes('未完成 4') && summary().includes('已完成 6'), summary());
    check('all-has-plan-and-month', document.querySelectorAll('.task-plan-head').length >= 3 && document.querySelectorAll('.task-month-head').length === 4,
      { plan: document.querySelectorAll('.task-plan-head').length, month: document.querySelectorAll('.task-month-head').length });
    check('all-collapsed-old-hidden', !document.querySelector('.task-row[data-id="done-prev-month"]'), true);
    await clickFilter('done');
    const undo = document.querySelector('[data-ref="doneUndo"]');
    check('undo-count', undo && !undo.disabled && undo.textContent.includes('6'), undo && undo.textContent);

    // 过期任务完成 → 已完成；撤销 → 回未完成
    await clickFilter('pending');
    document.querySelector('.task-row[data-id="overdue-yesterday"] .check').click();
    await sleep(380);
    check('overdue-completes', store.get().tasks.find((t) => t.id === 'overdue-yesterday').done === true, true);
    check('overdue-leaves-pending', ids().length === 3 && !ids().includes('overdue-yesterday'), ids());
    await clickFilter('done');
    const doneRow = document.querySelector('.task-row[data-id="overdue-yesterday"]');
    check('completed-enters-current-month', !!doneRow, ids());
    doneRow.querySelector('.check').click();
    await sleep(380);
    check('unchecked-from-done', store.get().tasks.find((t) => t.id === 'overdue-yesterday').done === false, true);
    await clickFilter('pending');
    check('unchecked-returns-pending', !!document.querySelector('.task-row[data-id="overdue-yesterday"]'), ids());

    // 四个视图无横向溢出
    const page = document.querySelector('.tasks-page');
    for (const f of ['doing', 'pending', 'done', 'all']) {
      await clickFilter(f);
      check('no-overflow-' + f, page && page.scrollWidth <= page.clientWidth + 1,
        page && { scrollWidth: page.scrollWidth, clientWidth: page.clientWidth });
    }
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  out.ok = out.checks.every((c) => c.pass);
  return out;
})()
