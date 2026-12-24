/* 2.5.36 专项：日历时间轴「新建待办」按钮
   覆盖：按钮紧挨「添加便签」右侧、未选日期时同步禁用、
   点击直接打开新建待办编辑器并按默认时间落盘。 */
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
    const key = dayKey(new Date());

    store.replace({ timelineTodos: {}, timelineNotes: {} }, 'qa-r99-seed');
    await sleep(400);
    registry.activate('calendar');
    const add = await waitFor(() => document.querySelector('[data-ref="tlAdd"]'), 10000);
    const addTodo = await waitFor(() => document.querySelector('[data-ref="tlAddTodo"]'), 10000);
    const editor = document.querySelector('[data-ref="tlEditor"]');
    const todoLane = document.querySelector('[data-ref="tlTodo"]');
    if (!add || !addTodo || !editor || !todoLane) throw new Error('timeline add controls missing');

    // 0) 确保今天处于选中状态
    const dayLabel = document.querySelector('[data-ref="tlDay"]')?.textContent || '';
    if (dayLabel === '未选择日期') {
      const cell = document.querySelector('.cal-cell[data-day="' + key + '"]');
      if (!cell) throw new Error('today cell missing');
      cell.click();
      await sleep(400);
    }

    check('add-todo-button-exists', !!addTodo, '');
    check('add-todo-next-to-note', add.nextElementSibling === addTodo, addTodo.previousElementSibling && addTodo.previousElementSibling.getAttribute('data-ref'));
    check('add-todo-label', /新建待办/.test(addTodo.textContent || ''), addTodo.textContent);
    check('add-todo-enabled', addTodo.disabled === false, addTodo.disabled);

    // 1) 点击按钮 → 直接打开新建待办浮层
    addTodo.click();
    const opened = await waitFor(() => (editor.hidden ? null : editor), 3000);
    if (!opened) throw new Error('todo editor did not open from button');
    const head = editor.querySelector('.tl-editor-head strong')?.textContent || '';
    check('add-todo-editor-open', /新建待办/.test(head), head);
    check('add-todo-editor-floating', window.getComputedStyle(editor).position === 'absolute', window.getComputedStyle(editor).position);

    // 2) 填标题 / 备注并保存
    const textInput = editor.querySelector('input.tl-text');
    const memoInput = editor.querySelector('textarea.tl-memo');
    textInput.value = 'QA 按钮新建待办';
    textInput.dispatchEvent(new Event('input', { bubbles: true }));
    memoInput.value = '从按钮进来';
    memoInput.dispatchEvent(new Event('input', { bubbles: true }));
    [...editor.querySelectorAll('button')].find(b => /保存待办/.test(b.textContent)).click();
    await sleep(500);
    const made = (store.get().timelineTodos[key] || []).find(t => t.text === 'QA 按钮新建待办');
    check('add-todo-saved', !!made, (store.get().timelineTodos[key] || []).map(t => t.text));
    check('add-todo-memo', !!made && made.memo === '从按钮进来', made && made.memo);
    check('add-todo-default-slot', !!made && made.end > made.start, made && { start: made.start, end: made.end });
    check('add-todo-card-rendered', !!todoLane.querySelector('.tl-todo-block[data-id="' + (made && made.id) + '"]'), '');
    check('add-todo-editor-closed', editor.hidden === true, editor.hidden);

    // 3) 取消选中日期后，两个新建按钮一起禁用
    const selectedCell = document.querySelector('.cal-cell.is-selected[data-day="' + key + '"]');
    if (selectedCell) {
      selectedCell.click();
      await sleep(400);
      check('add-todo-disabled-no-day', addTodo.disabled === true && add.disabled === true, { note: add.disabled, todo: addTodo.disabled });
      selectedCell.click();
      await sleep(300);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
