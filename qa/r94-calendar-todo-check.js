/* 2.5.31 专项：日历时间轴右侧「待办」列
   覆盖：3:1 分栏几何、待办卡渲染与完成态、双击空白新建、标题/备注落盘、
   拖动上下把手改时间、勾选切换、模型归一化与每日 24 条上限。 */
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
  const clock = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);

  try {
    const ff = window.__ff;
    const { store, registry } = ff;
    const model = await import('app://local/core/model.js');
    const key = dayKey(new Date());

    store.replace({
      timelineNotes: { [key]: [{ id: 'qa-r94-note', start: 9 * 60, end: 9 * 60 + 40, text: '旁边的便签', color: 'sage' }] },
      timelineTodos: {
        [key]: [
          { id: 'qa-r94-a', start: 10 * 60, end: 11 * 60, text: '写完方法部分第一稿', memo: '先出一版草稿', done: false, createdAt: 1, updatedAt: 1 },
          { id: 'qa-r94-b', start: 12 * 60, end: 12 * 60 + 40, text: '整理参考文献', memo: '', done: true, createdAt: 2, updatedAt: 2 },
        ],
      },
    }, 'qa-r94-seed');
    await sleep(400);

    registry.activate('calendar');
    const stage = await waitFor(() => document.querySelector('[data-ref="tlStage"]'), 10000);
    if (!stage) throw new Error('timeline stage missing');
    const main = stage.querySelector('.tl-main');
    const todo = stage.querySelector('[data-ref="tlTodo"]');
    const grid = stage.querySelector('[data-ref="tlGrid"]');
    if (!main || !todo || !grid) throw new Error('lane containers missing');
    await sleep(600);

    // 1) 分栏几何：右侧 1/3，左侧 2/3
    const stageW = stage.getBoundingClientRect().width;
    const mainW = main.getBoundingClientRect().width;
    const todoW = todo.getBoundingClientRect().width;
    check('lane-split-main', Math.abs(mainW / stageW - 0.6667) < 0.02, { stageW, mainW });
    check('lane-split-todo', Math.abs(todoW / stageW - 0.3333) < 0.02, { stageW, todoW });
    check('lane-gap', Math.abs((mainW + todoW) - stageW) <= 2, { mainW, todoW, stageW });

    // 2) 便签仍在左列，待办全在右列
    const noteInMain = !!main.querySelector('.tl-block.tl-note');
    const todoBlocks = [...todo.querySelectorAll('.tl-todo-block')];
    check('note-in-main', noteInMain, '');
    check('todo-count', todoBlocks.length === 2, todoBlocks.length);
    check('todo-not-in-main', !main.querySelector('.tl-todo-block'), '');
    check('todo-titles', todoBlocks.map(b => b.querySelector('.tl-block-title')?.textContent).join('|')
      === '写完方法部分第一稿|整理参考文献', todoBlocks.map(b => b.querySelector('.tl-block-title')?.textContent));
    check('todo-done-class', todoBlocks.filter(b => b.classList.contains('is-done')).length === 1, '');
    check('todo-meta', todoBlocks[0].querySelector('.tl-block-meta')?.textContent === '10:00–11:00',
      todoBlocks[0].querySelector('.tl-block-meta')?.textContent);
    check('todo-memo', /先出一版草稿/.test(todoBlocks[0].textContent), todoBlocks[0].textContent.trim());
    check('todo-empty-hidden', !todo.querySelector('.tl-todo-empty'), '');

    // 3) 勾选切换完成态，且不打开编辑面板
    const checkEl = todoBlocks[0].querySelector('.tl-todo-check');
    checkEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(500);
    const savedA = (store.get().timelineTodos[key] || []).find(t => t.id === 'qa-r94-a');
    const editorHiddenAfterCheck = document.querySelector('[data-ref="tlEditor"]').hidden;
    check('todo-check-toggles', !!savedA && savedA.done === true, savedA && savedA.done);
    check('todo-check-no-editor', editorHiddenAfterCheck === true, editorHiddenAfterCheck);
    check('todo-done-render', !!todo.querySelector('.tl-todo-block.is-done[data-id="qa-r94-a"]'), '');

    // 4) 双击右侧空白处 → 新建待办，标题与备注落盘
    const laneRect = todo.getBoundingClientRect();
    const hourH = parseFloat(stage.style.height) / 24;
    const yFor13 = laneRect.top + 13 * hourH + 4;
    todo.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: laneRect.left + 20, clientY: yFor13 }));
    const editor = await waitFor(() => {
      const el = document.querySelector('[data-ref="tlEditor"]');
      return el && !el.hidden ? el : null;
    }, 3000);
    if (!editor) throw new Error('todo editor did not open on dblclick');
    const head = editor.querySelector('.tl-editor-head strong')?.textContent || '';
    check('todo-editor-open', /新建待办/.test(head), head);
    const titleInput = editor.querySelector('input.tl-text');
    const memoInput = editor.querySelector('textarea.tl-memo');
    check('todo-editor-fields', !!titleInput && !!memoInput && !!editor.querySelector('input.tl-done-box'), '');
    titleInput.value = 'QA 双击新建的待办';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    memoInput.value = '这段是备注';
    memoInput.dispatchEvent(new Event('input', { bubbles: true }));
    const saveBtn = [...editor.querySelectorAll('button')].find(b => /保存待办/.test(b.textContent));
    saveBtn.click();
    await sleep(500);
    const list = store.get().timelineTodos[key] || [];
    const made = list.find(t => t.text === 'QA 双击新建的待办');
    check('todo-dblclick-create', !!made, list.map(t => t.text));
    check('todo-dblclick-hour', !!made && made.start === 13 * 60 && made.end === 14 * 60, made && { start: made.start, end: made.end });
    check('todo-memo-saved', !!made && made.memo === '这段是备注', made && made.memo);
    check('todo-editor-closed', document.querySelector('[data-ref="tlEditor"]').hidden === true, '');
    check('todo-block-after-save', !!todo.querySelector('.tl-todo-block[data-id="' + made.id + '"]'), '');

    // 5) 拖动上把手：开始时间向前 30 分钟，结束时间不动
    const newBlock = todo.querySelector('.tl-todo-block[data-id="qa-r94-a"]');
    const gripTop = newBlock.querySelector('.tl-todo-grip.is-top');
    const gripRect = gripTop.getBoundingClientRect();
    const startY = gripRect.top + 3;
    const before = { ...(store.get().timelineTodos[key] || []).find(t => t.id === 'qa-r94-a') };
    gripTop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientY: startY, pointerId: 1 }));
    await sleep(30);
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: startY - 30 * (hourH / 60), pointerId: 1 }));
    await sleep(30);
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: startY - 30 * (hourH / 60), pointerId: 1 }));
    await sleep(500);
    const after = (store.get().timelineTodos[key] || []).find(t => t.id === 'qa-r94-a');
    check('todo-resize-top', !!after && after.start < before.start && after.end === before.end,
      after && { before, after: { start: after.start, end: after.end } });
    check('todo-resize-min-dur', !!after && after.end - after.start >= 15, after && after.end - after.start);

    // 6) 模型归一化：坏数据丢弃、done 保留、每日上限 24
    const norm = model.normalizeData({
      timelineTodos: {
        [key]: [
          { id: 'ok', start: 600, end: 660, text: '正常待办', memo: '备注', done: true },
          { id: 'bad-time', start: 700, end: 700, text: '结束等于开始' },
          { id: 'bad-text', start: 720, end: 780, text: '   ' },
        ],
      },
    }).data;
    const kept = norm.timelineTodos[key] || [];
    check('norm-keeps-valid', kept.length === 1 && kept[0].id === 'ok' && kept[0].done === true, kept.map(t => t.id));
    const many = [];
    for (let i = 0; i < 30; i++) many.push({ id: 'x' + i, start: 60 + i * 30, end: 80 + i * 30, text: 't' + i, createdAt: i + 1, updatedAt: i + 1 });
    const capped = model.normalizeData({ timelineTodos: { [key]: many } }).data.timelineTodos[key] || [];
    check('norm-cap-24', capped.length === 24, capped.length);
    check('norm-cap-keeps-newest', !capped.some(t => t.id === 'x0') && capped.some(t => t.id === 'x29'), capped.map(t => t.id).slice(0, 3));

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
