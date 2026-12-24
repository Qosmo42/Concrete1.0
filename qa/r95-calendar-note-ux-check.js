/* 2.5.32 专项：待办小点、左侧便签双击新建 / 拖边改时间、编辑器浮层化
   覆盖：月历格子待办小点（含条数徽标）、导航日历小点、便签上下把手、
   双击左侧空白按落点新建便签、拖上把手改开始时间、浮层不推时间轴、Esc 关闭。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  try {
    const ff = window.__ff;
    const { store, registry } = ff;
    const selectors = await import('app://local/core/selectors.js');
    const key = dayKey(new Date());

    store.replace({
      timelineNotes: { [key]: [{ id: 'qa-r95-note', start: 9 * 60, end: 9 * 60 + 45, text: '原来的便签', color: 'sage' }] },
      timelineTodos: {
        [key]: [
          { id: 'qa-r95-a', start: 10 * 60, end: 11 * 60, text: '待办甲', memo: '', done: false, createdAt: 1, updatedAt: 1 },
          { id: 'qa-r95-b', start: 14 * 60, end: 15 * 60, text: '待办乙', memo: '', done: false, createdAt: 2, updatedAt: 2 },
          { id: 'qa-r95-c', start: 12 * 60, end: 12 * 60 + 30, text: '已完成丙', memo: '', done: true, createdAt: 3, updatedAt: 3 },
        ],
      },
    }, 'qa-r95-seed');
    await sleep(500);

    registry.activate('calendar');
    const stage = await waitFor(() => document.querySelector('[data-ref="tlStage"]'), 10000);
    if (!stage) throw new Error('timeline stage missing');
    const main = stage.querySelector('.tl-main');
    const todo = stage.querySelector('[data-ref="tlTodo"]');
    const scroll = document.querySelector('[data-ref="tlScroll"]');
    const editor = document.querySelector('[data-ref="tlEditor"]');
    if (!main || !todo || !scroll || !editor) throw new Error('timeline containers missing');
    await sleep(600);

    // 1) 月历格子：今天有 2 条未完成待办 → 暖色点带数字 2
    const cell = document.querySelector('.cal-cell[data-day="' + key + '"]');
    check('cal-cell-found', !!cell, key);
    const dot = cell && cell.querySelector('.cal-todo-dot');
    check('cal-todo-dot', !!dot, '');
    check('cal-todo-dot-count', !!dot && dot.classList.contains('is-count') && dot.textContent === '2', dot && dot.textContent);
    check('cal-todo-dot-tip', !!dot && /待办：2 条未完成/.test(dot.getAttribute('title') || ''), dot && dot.getAttribute('title'));
    const flags = cell && cell.querySelector('.cal-flags');
    check('cal-flags-wrap', !!flags && flags.children.length === 1, flags && flags.children.length);

    // 2) 导航日历小点：store 写入后应自动亮起
    const navDot = document.querySelector('.nav-dot[data-nav-dot="calendar"]');
    check('nav-cal-dot-exists', !!navDot, '');
    check('nav-cal-dot-visible', !!navDot && !navDot.hidden, navDot && navDot.hidden);
    check('nav-cal-dot-class', !!navDot && navDot.classList.contains('is-cal'), navDot && navDot.className);
    const badge = selectors.navBadgeState(store.get(), key);
    check('selector-calendar-flag', badge.calendar === true, badge);

    // 3) 便签卡已有上下把手
    const noteBlock = main.querySelector('.tl-block.tl-note[data-id="qa-r95-note"]');
    check('note-block-found', !!noteBlock, '');
    check('note-grips', !!noteBlock && !!noteBlock.querySelector('.tl-note-grip.is-top')
      && !!noteBlock.querySelector('.tl-note-grip.is-bottom'), '');

    // 3.1) 单击卡片不再弹编辑窗，只有双击才进编辑
    noteBlock.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(250);
    check('single-click-no-editor', editor.hidden === true, editor.hidden);

    // 3.2) 键盘 Enter 也能打开便签编辑（双击改版后不能丢掉键盘入口）
    noteBlock.focus();
    noteBlock.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await sleep(350);
    check('keyboard-open-note', editor.hidden === false, editor.hidden);
    // 编辑器输入框里的空格不能被时间轴的键盘打开逻辑拦掉，否则标题没法分词
    const titleInput = editor.querySelector('input.tl-text');
    const spaceEv = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    titleInput.dispatchEvent(spaceEv);
    check('editor-space-not-stolen', spaceEv.defaultPrevented === false && editor.hidden === false, spaceEv.defaultPrevented);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(250);
    check('keyboard-esc-close', editor.hidden === true, editor.hidden);

    // 3.3) 双击待办左侧的勾选圈：只算两次点击（净完成态不变），不能顺带弹出编辑窗
    const checkA = todo.querySelector('.tl-todo-check');
    checkA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    await sleep(300);
    check('dblclick-check-no-editor', editor.hidden === true, editor.hidden);

    // 4) 双击左侧空白（16:00）→ 按落点新建便签；编辑器是浮层，不推时间轴
    const hourH = parseFloat(stage.style.height) / 24;
    const mainRect = main.getBoundingClientRect();
    const cardEl = editor.parentElement;
    const cardHBefore = cardEl.getBoundingClientRect().height;
    const scrollHBefore = scroll.offsetHeight;
    const y16 = mainRect.top + 16 * hourH + 2;
    main.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, cancelable: true, clientX: mainRect.left + 40, clientY: y16,
    }));
    const openEditor = await waitFor(() => (editor.hidden ? null : editor), 3000);
    if (!openEditor) throw new Error('note editor did not open on left-lane dblclick');
    const head = editor.querySelector('.tl-editor-head strong')?.textContent || '';
    check('note-editor-open', /16:00–17:00/.test(head), head);
    const pos = window.getComputedStyle(editor).position;
    check('editor-position-absolute', pos === 'absolute', pos);
    const scrollTopAfter = scroll.getBoundingClientRect().top;
    check('editor-no-push', Math.abs(cardEl.getBoundingClientRect().height - cardHBefore) <= 1
      && Math.abs(scroll.offsetHeight - scrollHBefore) <= 1,
    { cardHBefore, cardHAfter: cardEl.getBoundingClientRect().height, scrollHBefore, scrollHAfter: scroll.offsetHeight, scrollTopAfter });
    const editorRect = editor.getBoundingClientRect();
    const cardRect = editor.parentElement.getBoundingClientRect();
    check('editor-inside-card', editorRect.top >= cardRect.top - 1 && editorRect.bottom <= cardRect.bottom + 1,
      { editor: { top: editorRect.top, bottom: editorRect.bottom }, card: { top: cardRect.top, bottom: cardRect.bottom } });

    const textInput = editor.querySelector('input.tl-text');
    const memoInput = editor.querySelector('textarea.tl-memo');
    textInput.value = 'QA 双击新建的便签';
    textInput.dispatchEvent(new Event('input', { bubbles: true }));
    memoInput.value = '落点 16 点';
    memoInput.dispatchEvent(new Event('input', { bubbles: true }));
    [...editor.querySelectorAll('button')].find(b => /保存便签/.test(b.textContent)).click();
    await sleep(500);
    const notes = store.get().timelineNotes[key] || [];
    const made = notes.find(n => n.text === 'QA 双击新建的便签');
    check('note-dblclick-create', !!made, notes.map(n => n.text));
    check('note-dblclick-hour', !!made && made.start === 16 * 60 && made.end === 17 * 60, made && { start: made.start, end: made.end });
    check('note-memo-saved', !!made && made.memo === '落点 16 点', made && made.memo);
    check('note-editor-closed', editor.hidden === true, editor.hidden);

    // 5) 拖便签上把手：开始时间前移 30 分钟，结束时间不动
    const madeBlock = made && main.querySelector('.tl-block.tl-note[data-id="' + made.id + '"]');
    check('note-block-after-save', !!madeBlock, '');
    if (madeBlock) {
      const gripTop = madeBlock.querySelector('.tl-note-grip.is-top');
      const gripRect = gripTop.getBoundingClientRect();
      const startY = gripRect.top + 3;
      const before = { ...made };
      gripTop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientY: startY, pointerId: 1 }));
      await sleep(30);
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: startY - 30 * (hourH / 60), pointerId: 1 }));
      await sleep(30);
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: startY - 30 * (hourH / 60), pointerId: 1 }));
      await sleep(500);
      const after = (store.get().timelineNotes[key] || []).find(n => n.id === made.id);
      check('note-resize-top', !!after && after.start < before.start && after.end === before.end,
        after && { before: { start: before.start, end: before.end }, after: { start: after.start, end: after.end } });
      check('note-resize-min-dur', !!after && after.end - after.start >= 15, after && after.end - after.start);
    }

    // 6) 右侧待办编辑器同样是浮层，Esc 可关
    const todoRect = todo.getBoundingClientRect();
    todo.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, cancelable: true, clientX: todoRect.left + 20, clientY: todoRect.top + 13 * hourH + 4,
    }));
    await waitFor(() => (editor.hidden ? null : editor), 3000);
    const todoPos = window.getComputedStyle(editor).position;
    check('todo-editor-absolute', !editor.hidden && todoPos === 'absolute', { hidden: editor.hidden, pos: todoPos });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(300);
    check('editor-esc-close', editor.hidden === true, editor.hidden);

    // 6.1) 双击已有待办 → 编辑；改颜色为玫瑰，落盘并在卡片上带 tone-rose
    const editTarget = todo.querySelector('.tl-todo-block[data-id="qa-r95-b"]');
    editTarget.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const editEditor = await waitFor(() => (editor.hidden ? null : editor), 3000);
    if (!editEditor) throw new Error('todo editor did not open on block dblclick');
    const editHead = editor.querySelector('.tl-editor-head strong')?.textContent || '';
    check('todo-block-dblclick-edit', /修改这条待办/.test(editHead), editHead);
    const roseBtn = editor.querySelector('.tl-tone[data-color="rose"]');
    check('todo-color-row', !!roseBtn, '');
    if (roseBtn) roseBtn.click();
    await sleep(100);
    [...editor.querySelectorAll('button')].find(b => /保存修改/.test(b.textContent)).click();
    await sleep(500);
    const savedB = (store.get().timelineTodos[key] || []).find(t => t.id === 'qa-r95-b');
    check('todo-color-saved', !!savedB && savedB.color === 'rose', savedB && savedB.color);
    const bBlock = todo.querySelector('[data-id="qa-r95-b"]');
    check('todo-color-class', !!bBlock && bBlock.classList.contains('tone-rose'), bBlock && bBlock.className);

    // 7) 待办全做完：格子小点与导航小点一起消失
    store.replace({
      timelineNotes: { [key]: [{ id: 'qa-r95-note', start: 9 * 60, end: 9 * 60 + 45, text: '原来的便签', color: 'sage' }] },
      timelineTodos: {
        [key]: [
          { id: 'qa-r95-a', start: 10 * 60, end: 11 * 60, text: '待办甲', memo: '', done: true, createdAt: 1, updatedAt: 1 },
          { id: 'qa-r95-b', start: 14 * 60, end: 15 * 60, text: '待办乙', memo: '', done: true, createdAt: 2, updatedAt: 2 },
        ],
      },
    }, 'qa-r95-done');
    await sleep(600);
    const cell2 = document.querySelector('.cal-cell[data-day="' + key + '"]');
    check('cal-todo-dot-gone', !!cell2 && !cell2.querySelector('.cal-todo-dot'), cell2 && cell2.className);
    const navDot2 = document.querySelector('.nav-dot[data-nav-dot="calendar"]');
    check('nav-cal-dot-hidden', !!navDot2 && navDot2.hidden === true, navDot2 && navDot2.hidden);
    const badge2 = selectors.navBadgeState(store.get(), key);
    check('selector-calendar-off', badge2.calendar === false, badge2);

    // 8) 切换页面反复重绘后，「现在时刻」仍然只有一根横线（不再越叠越多）
    for (let i = 0; i < 3; i++) {
      registry.activate('pomodoro');
      await sleep(450);
      registry.activate('calendar');
      await sleep(650);
    }
    const stage3 = document.querySelector('[data-ref="tlStage"]');
    check('now-line-single', !!stage3 && stage3.querySelectorAll('.tl-now').length === 1,
      stage3 && stage3.querySelectorAll('.tl-now').length);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
