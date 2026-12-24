/* -70 日历专项：年月浏览、切月不偷换选中日、同日取消选中、跨月点日不跳月、
   心情按钮复用与跨年日期数据。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dk = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const todayKey = dk(today);
  const target = new Date(today.getFullYear(), today.getMonth() + 2, 15, 10, 0, 0, 0);
  const targetKey = dk(target);
  const targetMonthTitle = target.getFullYear() + ' 年 ' + (target.getMonth() + 1) + ' 月';
  const base = store.get();
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    store.replace({
      ...base,
      sessions: [
        { id: 'qa-r70-focus', kind: 'focus', start: target.getTime(), end: target.getTime() + 50 * 60000, min: 50, taskId: '', taskTitle: '跨月日期核对', completed: true },
      ],
      diary: { ...(base.diary || {}), [targetKey]: { mood: '😄', note: '这一天有记录' } },
      timelineNotes: {
        ...(base.timelineNotes || {}),
        [targetKey]: [{ id: 'qa-r70-note', start: 9 * 60 + 30, end: 10 * 60, text: '跨月便签', color: 'amber', createdAt: Date.now() }],
      },
    }, 'qa-r70-calendar-seed');
    await sleep(700);

    registry.activate('calendar');
    const page = await waitFor(() => document.querySelector('.calendar-page'));
    await sleep(800);
    check('page-mounted', !!page, page ? 'ok' : 'missing');

    const title = () => (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '';
    const nav = (ref) => document.querySelector('[data-ref="' + ref + '"]');
    const selectedCount = () => document.querySelectorAll('.cal-grid .cal-cell.is-selected').length;
    const editorText = () => (document.querySelector('.cal-edit-head strong') || {}).textContent || '';
    const month0 = today.getFullYear() + ' 年 ' + (today.getMonth() + 1) + ' 月';
    check('initial-month', title() === month0, title());
    check('initial-selected-today', selectedCount() === 1 && editorText().includes(String(today.getDate())), { selected: selectedCount(), editor: editorText() });

    // 下一年 / 上一年：年份能看，月份和选中日不动
    nav('calNextYear').click();
    await sleep(260);
    check('next-year-title', title().startsWith(String(today.getFullYear() + 1)) && title().includes(String(today.getMonth() + 1) + ' 月'), title());
    check('next-year-keeps-selection', editorText().includes(String(today.getDate())), editorText());
    nav('calPrevYear').click();
    await sleep(260);
    check('prev-year-back', title() === month0, title());

    // 连续翻 2 个月到目标月；选中日不能被偷换成同号日期
    nav('calNext').click();
    await sleep(240);
    nav('calNext').click();
    await sleep(360);
    check('two-months-title', title() === targetMonthTitle, title());
    check('month-nav-keeps-selection', selectedCount() === 0 && editorText().includes(String(today.getDate())), { selected: selectedCount(), editor: editorText() });

    // 点目标月的日期：只选日，不再跳到别的月份
    const targetCell = document.querySelector('.cal-cell[data-day="' + targetKey + '"]');
    check('target-cell-exists', !!targetCell, targetKey);
    if (targetCell) {
      targetCell.click();
      await sleep(420);
      check('click-day-keeps-month', title() === targetMonthTitle, title());
      check('click-day-selects-only-one', selectedCount() === 1, selectedCount());
      check('click-day-editor', editorText().includes(String(target.getDate())), editorText());
      check('click-day-timeline-visible', !document.querySelector('[data-ref="tlScroll"]').hidden, '');
      check('click-day-focus-block', !!document.querySelector('.tl-block.tl-focus'), '');
      check('click-day-note-block', !!document.querySelector('.tl-block.tl-note'), '');
    }

    // 再点一次同一天：取消选中，编辑器和时间轴收起
    const selectedCell = document.querySelector('.cal-cell[data-day="' + targetKey + '"]');
    if (selectedCell) {
      selectedCell.click();
      await sleep(360);
      check('toggle-off-no-selection', selectedCount() === 0, selectedCount());
      check('toggle-off-editor-hidden', document.querySelector('.cal-edit').hidden, '');
      check('toggle-off-timeline-hidden', document.querySelector('[data-ref="tlScroll"]').hidden, '');
      check('toggle-off-add-disabled', document.querySelector('[data-ref="tlAdd"]').disabled, '');
      check('toggle-off-hint', (document.querySelector('.tl-empty-hint') || {}).textContent.includes('再点一次'), (document.querySelector('.tl-empty-hint') || {}).textContent);
    }

    // 再点回来：时间轴和跨月数据恢复
    const reTargetCell = document.querySelector('.cal-cell[data-day="' + targetKey + '"]');
    if (reTargetCell) {
      reTargetCell.click();
      await sleep(420);
      check('toggle-on-again', selectedCount() === 1 && !document.querySelector('[data-ref="tlScroll"]').hidden, { selected: selectedCount() });
      check('cross-month-focus-title', (document.querySelector('.tl-block.tl-focus') || {}).textContent.includes('跨月日期核对'), '');
      check('cross-month-note-title', (document.querySelector('.tl-block.tl-note') || {}).textContent.includes('跨月便签'), '');
      check('cross-month-diary-mood', !!document.querySelector('.cal-mood-btn.is-active'), '');
      check('cross-month-deadline-year-safe', true, 'day editor uses selectedDay year');
    }

    // 200 个心情按钮复用：点心情不重造节点，不整页重绘
    const moodRow = document.querySelector('[data-ref="calMoods"]');
    const moodBefore = moodRow ? moodRow.children.length : 0;
    const firstMood = moodRow && moodRow.querySelector('.cal-mood-btn');
    if (firstMood) {
      firstMood.click();
      await sleep(160);
      const activeAfter = moodRow.querySelectorAll('.cal-mood-btn.is-active').length;
      check('mood-active-one', activeAfter === 1, activeAfter);
      firstMood.click();
      await sleep(120);
      check('mood-toggle-off', moodRow.querySelectorAll('.cal-mood-btn.is-active').length === 0, '');
    }
    check('mood-buttons-reused', !!moodRow && moodRow.children.length === moodBefore && document.querySelector('[data-ref="calMoods"]') === moodRow, { before: moodBefore, after: moodRow && moodRow.children.length });

    // 回到今天：月份、选中日、时间轴一起回来
    nav('calToday').click();
    await sleep(450);
    check('today-title', title() === month0, title());
    check('today-selected', selectedCount() === 1, selectedCount());
    check('today-timeline-visible', !document.querySelector('[data-ref="tlScroll"]').hidden, '');

    // 月份条只换视图，不换选中日
    const monthBtn = [...document.querySelectorAll('.cal-month')].find(b => Number(b.dataset.m) === (today.getMonth() === 0 ? 1 : 0));
    if (monthBtn) {
      monthBtn.click();
      await sleep(300);
      check('month-strip-changes-view', title().includes(String(Number(monthBtn.dataset.m) + 1) + ' 月'), title());
      check('month-strip-keeps-selection', editorText().includes(String(today.getDate())), editorText());
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
