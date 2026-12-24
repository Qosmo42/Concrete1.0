/* -67 日历独立页 + 时间轴专项：统计页不再有月历；日历页有月历、专注块、便签块，
   并验证添加 / 修改 / 删除便签与写入本地数据。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const dk = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const todayKey = dk(today);
  const s1 = today.getTime();
  const s2 = today.getTime() + 3 * 3600000;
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
        { id: 'qa-cal-focus-1', kind: 'focus', start: s1, end: s1 + 50 * 60000, min: 50, taskId: '', taskTitle: '写论文·方法部分', completed: true },
        { id: 'qa-cal-focus-2', kind: 'focus', start: s2, end: s2 + 25 * 60000, min: 25, taskId: '', taskTitle: '整理实验数据', completed: false },
      ],
      diary: { ...(base.diary || {}), [todayKey]: { mood: '🙂', note: '今天把时间块排了一遍' } },
      timelineNotes: {
        ...(base.timelineNotes || {}),
        [todayKey]: [
          { id: 'qa-note-1', start: 9 * 60 + 30, end: 11 * 60, text: '整理实验数据，顺手记下两个想法', color: 'amber', createdAt: Date.now() },
          { id: 'qa-note-2', start: 15 * 60, end: 15 * 60 + 50, text: '和导师讨论下一步实验', color: 'blue', createdAt: Date.now() },
        ],
      },
    }, 'qa-calendar-seed');
    await sleep(700);

    // 统计页只保留统计，月历应该已经搬走
    registry.activate('stats');
    await sleep(900);
    check('stats-calendar-removed', !document.querySelector('.stats-page .cal-grid'), '');

    // 日历页
    registry.activate('calendar');
    const page = await waitFor(() => document.querySelector('.calendar-page'), 12000);
    await sleep(900);
    check('calendar-page-mounted', !!page, page ? 'ok' : 'missing');
    check('calendar-grid', !!document.querySelector('.calendar-page .cal-grid'), '');
    check('calendar-month-title', (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '', '');
    check('calendar-day-editor', !!document.querySelector('.cal-edit:not([hidden])'), '');
    check('calendar-nav-label', ((document.querySelector('.calendar-page .page-head h1') || {}).textContent || '').trim() === '日历', '');

    const focusBlocks = document.querySelectorAll('.tl-stage .tl-block.tl-focus');
    const noteBlocks = document.querySelectorAll('.tl-stage .tl-block.tl-note');
    check('timeline-focus-blocks', focusBlocks.length === 2, { count: focusBlocks.length });
    check('timeline-note-blocks', noteBlocks.length === 2, { count: noteBlocks.length });
    check('timeline-focus-title', (focusBlocks[0] && focusBlocks[0].textContent || '').includes('写论文'), focusBlocks[0] && focusBlocks[0].textContent);
    check('timeline-note-title', (noteBlocks[0] && noteBlocks[0].textContent || '').includes('整理实验数据'), noteBlocks[0] && noteBlocks[0].textContent);
    check('timeline-now-line', !!document.querySelector('.tl-stage .tl-now'), '');

    // 添加一条新便签：12:10–13:00
    document.querySelector('[data-ref="tlAdd"]').click();
    await sleep(220);
    const editor = document.querySelector('.tl-editor:not([hidden])');
    check('timeline-editor-open', !!editor, '');
    if (editor) {
      const inputs = editor.querySelectorAll('input.tl-time');
      const text = editor.querySelector('input.tl-text');
      inputs[0].value = '12:10';
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      inputs[1].value = '13:00';
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      text.value = '午饭后复盘时间轴';
      text.dispatchEvent(new Event('input', { bubbles: true }));
      editor.querySelector('.tl-editor-actions .btn-primary').click();
      await sleep(500);
    }
    const afterAdd = document.querySelectorAll('.tl-stage .tl-block.tl-note');
    check('timeline-note-added', afterAdd.length === 3, { count: afterAdd.length });
    check('timeline-note-persisted-add', ((store.get().timelineNotes[todayKey] || []).length) === 3, store.get().timelineNotes[todayKey]);

    // 点新便签 -> 修改
    const newBlock = [...document.querySelectorAll('.tl-stage .tl-block.tl-note')].find(b => (b.textContent || '').includes('午饭后'));
    check('timeline-new-block', !!newBlock, '');
    if (newBlock) {
      newBlock.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await sleep(220);
      const ed = document.querySelector('.tl-editor:not([hidden])');
      const text = ed && ed.querySelector('input.tl-text');
      if (text) {
        text.value = '午饭后复盘时间轴（已改）';
        text.dispatchEvent(new Event('input', { bubbles: true }));
        ed.querySelector('.tl-editor-actions .btn-primary').click();
        await sleep(400);
      }
      check('timeline-note-edited', (document.querySelector('.tl-stage') || {}).textContent.includes('午饭后复盘时间轴（已改）'), '');
      check('timeline-note-persisted-edit', ((store.get().timelineNotes[todayKey] || []).find(n => n.text.includes('午饭后')) || {}).text || '', '');
    }

    // 再点开 -> 删除刚加的这条，恢复 2 条
    const editedBlock = [...document.querySelectorAll('.tl-stage .tl-block.tl-note')].find(b => (b.textContent || '').includes('午饭后'));
    if (editedBlock) {
      editedBlock.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await sleep(200);
      const ed = document.querySelector('.tl-editor:not([hidden])');
      const del = ed && ed.querySelector('.btn-danger');
      if (del) {
        del.click();
        await sleep(450);
      }
    }
    const afterDelete = document.querySelectorAll('.tl-stage .tl-block.tl-note');
    check('timeline-note-deleted', afterDelete.length === 2, { count: afterDelete.length });
    check('timeline-note-persisted-delete', ((store.get().timelineNotes[todayKey] || []).length) === 2, store.get().timelineNotes[todayKey]);

    // 切到另一天：时间轴应该清空，且不再显示今天便签
    const cells = [...document.querySelectorAll('.cal-grid .cal-cell[data-day]')];
    const other = cells.find(c => c.dataset.day !== todayKey);
    if (other) {
      other.click();
      await sleep(500);
      check('timeline-switch-day', !document.querySelector('.tl-stage .tl-block'), other.dataset.day);
      const cellToday = document.querySelector('.cal-cell[data-day="' + todayKey + '"]');
      if (cellToday) cellToday.click();
      await sleep(400);
    }
    check('calendar-back-today', !!document.querySelector('.tl-block.tl-focus'), '');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
