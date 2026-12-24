/* -68 专项：时间轴便签双击写备注 / 心得、便签字号；补记任务在 2.5.26 起改成手写名称，
   这里同时校验「任务字段是输入框、没有已完成任务候选、编辑旧记录预填原名」。 */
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
  const start = today.getTime();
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
        { id: 'qa-r68-focus', kind: 'focus', start, end: start + 50 * 60000, min: 50, taskId: '', taskTitle: '写论文·方法部分', completed: true },
        { id: 'qa-r68-session', kind: 'focus', start: start + 3 * 3600000, end: start + 3 * 3600000 + 10 * 60000, min: 10, taskId: 't2', taskTitle: '背单词', tag: '学习', completed: true, manual: true },
      ],
      tasks: [
        { id: 't1', title: '背单词', tag: '学习', estimate: 1, createdAt: 1, done: true, doneAt: 4 },
        { id: 't2', title: '背单词', tag: '学习', estimate: 1, createdAt: 2, done: true, doneAt: 3 },
        { id: 't3', title: '背单词', tag: '学习', estimate: 1, createdAt: 3, done: true, doneAt: 2 },
        { id: 't4', title: '背单词', tag: '学习', estimate: 1, createdAt: 4, done: true, doneAt: 1 },
        { id: 't5', title: '数学作业', tag: '学习', estimate: 1, createdAt: 5, done: false },
        { id: 't6', title: '阅读文献一篇', tag: '科研', estimate: 1, createdAt: 6, done: false },
      ],
      timelineNotes: {
        ...(base.timelineNotes || {}),
        [todayKey]: [
          { id: 'qa-r68-note', start: 9 * 60 + 30, end: 10 * 60 + 30, text: '整理实验数据，顺手记下两个想法', color: 'amber', createdAt: Date.now() },
          { id: 'qa-r68-note-short', start: 13 * 60, end: 13 * 60 + 15, text: '短便签', memo: '短块也要显示备注', color: 'blue', createdAt: Date.now() },
        ],
      },
    }, 'qa-r68-seed');
    await sleep(700);

    registry.activate('calendar');
    const page = await waitFor(() => document.querySelector('.calendar-page'), 12000);
    await sleep(700);
    check('calendar-page', !!page, '');
    const noteBlock = [...document.querySelectorAll('.tl-stage .tl-block.tl-note')].find(b => (b.textContent || '').includes('整理实验数据'));
    check('note-block', !!noteBlock, '');
    const fontSize = noteBlock ? getComputedStyle(noteBlock.querySelector('.tl-block-title')).fontSize : '';
    check('note-font-larger', parseFloat(fontSize) >= 12.4, fontSize);

    const shortBlock = [...document.querySelectorAll('.tl-stage .tl-block.tl-note')].find(b => (b.textContent || '').includes('短便签'));
    const shortMemo = shortBlock && shortBlock.querySelector('.tl-block-memo');
    check('short-note-block', !!shortBlock && shortBlock.classList.contains('is-short'), shortBlock && shortBlock.className);
    check('short-note-memo-visible', !!shortMemo && shortMemo.textContent.includes('短块也要显示备注')
      && shortMemo.getBoundingClientRect().height > 0, shortMemo && shortMemo.textContent);
    check('short-note-not-clipped', !!shortBlock && shortBlock.scrollHeight <= shortBlock.clientHeight + 1,
      shortBlock && { scrollHeight: shortBlock.scrollHeight, clientHeight: shortBlock.clientHeight });

    if (noteBlock) {
      noteBlock.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await sleep(300);
      const editor = document.querySelector('.tl-editor:not([hidden])');
      const memo = editor && editor.querySelector('.tl-memo');
      check('dblclick-editor-open', !!editor, '');
      check('dblclick-memo-field', !!memo, '');
      check('dblclick-focus-memo', !!memo && document.activeElement === memo, document.activeElement && document.activeElement.className);
      check('memo-height', memo ? parseFloat(getComputedStyle(memo).minHeight) >= 54 : false, memo && getComputedStyle(memo).minHeight);
      if (memo) {
        memo.value = '先按旧方法搭了框架，明天换新参数试试。\n注意温度不要超过 80℃。';
        memo.dispatchEvent(new Event('input', { bubbles: true }));
        editor.querySelector('.tl-editor-actions .btn-primary').click();
        await sleep(500);
        const saved = (store.get().timelineNotes[todayKey] || []).find(n => n.id === 'qa-r68-note');
        check('memo-persisted', !!saved && saved.memo.includes('换新参数') && saved.memo.includes('\n'), saved && saved.memo);
        const block2 = [...document.querySelectorAll('.tl-stage .tl-block.tl-note')].find(b => (b.textContent || '').includes('整理实验数据'));
        check('memo-mark', !!block2 && block2.classList.contains('has-memo'), block2 && block2.className);
        check('memo-tooltip', !!block2 && block2.title.includes('心得：'), block2 && block2.title);
        const memoLine = block2 && block2.querySelector('.tl-block-memo');
        check('memo-visible', !!memoLine && memoLine.textContent.includes('换新参数'), memoLine && memoLine.textContent);
      }
    }

    registry.activate('pomodoro');
    await sleep(800);
    const addBtn = document.querySelector('[data-ref="manualAdd"]');
    check('manual-add-button', !!addBtn, '');
    if (addBtn) addBtn.click();
    await sleep(250);
    const editor = document.querySelector('[data-ref="logEditor"]');
    const nameInput = document.querySelector('[data-ref="logTaskName"]');
    // 2.5.26：补记任务改成手写名称，下拉（含「（已完成）」与同名副本堆叠）已移除
    check('log-task-input', !!nameInput && nameInput.tagName === 'INPUT', nameInput && nameInput.tagName);
    check('log-task-no-options', !!editor && !editor.querySelector('select') && editor.querySelectorAll('option').length === 0,
      editor && { select: editor.querySelectorAll('select').length, option: editor.querySelectorAll('option').length });
    check('log-task-empty-default', !!nameInput && nameInput.value === '', nameInput && nameInput.value);

    const editBtn = document.querySelector('.today-log-row [data-act="log-edit"]');
    if (editBtn) {
      editBtn.click();
      await sleep(250);
      const value = document.querySelector('[data-ref="logTaskName"]').value;
      check('edit-prefills-task-title', value === '背单词', value);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
